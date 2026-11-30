(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const WIDTH = 800;
  const HEIGHT = 600;

  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  let time = 0;
  let gameStarted = false;
  let isPaused = false;
  let screenShake = 0;
  let warningMessage = "";
  let warningTimer = 0;
  let levelComplete = false;

  let levelTimer = 0;
  let moveCount = 0;
  let playerScore = 1000;
  let playerHealth = 3;

  const TILE_SIZE = 40;
  const COLS = 20;
  const ROWS = 15;

  function createAwakeningMap() {
    const map = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    const safePath = [
      [5, 5, 2], [5, 6, 1], [5, 7, 1], [5, 8, 1], [5, 9, 1],
      [6, 9, 1], [7, 9, 1], [7, 10, 1], [7, 11, 1], [7, 12, 1], [7, 13, 3]
    ];
    safePath.forEach(([row, col, tile]) => { map[row][col] = tile; });
    map[6][7] = 5;
    map[6][11] = 6;
    return map;
  }

  const levelsData = [
    {
      name: "1 - The Awakening",
      difficulty: "EASY",
      map: createAwakeningMap()
    }
  ];

  let currentLevelIndex = 0;
  let exploredGrid = [];
  let mappedStatusGrid = [];
  let mappingAnimations = [];
  let activatedTrapsGrid = [];
  let plannedRoute = [];
  let isDrawingRoute = false;

  const clearBtnRect = { x: WIDTH - 135, y: 12, w: 118, h: 26 };

  function initGrids() {
    exploredGrid = [];
    mappedStatusGrid = [];
    mappingAnimations = [];
    activatedTrapsGrid = [];
    plannedRoute = [];

    for (let r = 0; r < ROWS; r++) {
      let expRow = [], statusRow = [], animRow = [], trigRow = [];
      for (let c = 0; c < COLS; c++) {
        expRow.push(0);
        statusRow.push(0);
        animRow.push(0);
        trigRow.push(0);
      }
      exploredGrid.push(expRow);
      mappedStatusGrid.push(statusRow);
      mappingAnimations.push(animRow);
      activatedTrapsGrid.push(trigRow);
    }
  }
  initGrids();

  const SPAWN_X = 220;
  const SPAWN_Y = 220;

  const player = {
    x: SPAWN_X,
    y: SPAWN_Y,
    radius: 13,
    speed: 2.6,
    dx: 0,
    dy: 0,
    facing: 'DOWN',
    isMoving: false,
    animTimer: 0,
    visionRadius: 3.5,
    mappingRange: 2.3
  };

  function revealStartingArea() {
    const startCol = Math.floor(SPAWN_X / TILE_SIZE);
    const startRow = Math.floor(SPAWN_Y / TILE_SIZE);
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (Math.hypot(col - startCol, row - startRow) <= player.visionRadius) {
          exploredGrid[row][col] = 1;
        }
      }
    }
  }
  revealStartingArea();

  const tutorialSteps = [
    {
      title: "Welcome, Explorer",
      text: "This is a small beginner ruin. Find the glowing exit and avoid the hidden danger tiles. You can dismiss this guide at any time."
    },
    {
      title: "Movement",
      text: "Move through the ruins with W, A, S, D or the Arrow Keys. The starting chamber is safe, so take a moment to get comfortable."
    },
    {
      title: "Explore",
      text: "Walk into the dim passages to reveal nearby tiles. Unexplored areas stay hidden until you get close."
    },
    {
      title: "Map and Scan",
      text: "Press SPACE to scan nearby tiles, or left-click a nearby tile. Green marks safe ground; red warns you about a detected danger."
    },
    {
      title: "Mark a Safe Route",
      text: "Right-click and drag across walkable tiles to mark your route. Shift-click also adds a tile. Press C or use Clear Route to erase it."
    },
    {
      title: "Reach the Exit",
      text: "Follow the passage east, turn south, then head east to the clearly marked EXIT. Step onto it to complete Level 1."
    }
  ];

  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.key.toLowerCase()] = true;
    if (e.code === 'Space' && gameStarted && !isPaused) {
      triggerTileMapping();
      e.preventDefault();
    }
    if (e.key.toLowerCase() === 'c' && gameStarted && !isPaused) {
      clearPlannedRoute();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function getCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = WIDTH / canvas.clientWidth;
    const scaleY = HEIGHT / canvas.clientHeight;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  }

  canvas.addEventListener('mousedown', (e) => {
    if (!gameStarted || isPaused) return;
    const pos = getCanvasCoords(e);

    if (pos.x >= clearBtnRect.x && pos.x <= clearBtnRect.x + clearBtnRect.w &&
        pos.y >= clearBtnRect.y && pos.y <= clearBtnRect.y + clearBtnRect.h) {
      clearPlannedRoute();
      return;
    }

    const targetCol = Math.floor(pos.x / TILE_SIZE);
    const targetRow = Math.floor(pos.y / TILE_SIZE);

    if (e.button === 2 || e.shiftKey) {
      isDrawingRoute = true;
      toggleRouteTile(targetRow, targetCol);
    } else if (e.button === 0) {
      const pCol = Math.floor(player.x / TILE_SIZE);
      const pRow = Math.floor(player.y / TILE_SIZE);
      const dist = Math.sqrt((targetCol - pCol) ** 2 + (targetRow - pRow) ** 2);
      if (dist <= player.mappingRange) {
        inspectAndMapTile(targetRow, targetCol);
      }
    }
  });

  canvas.addEventListener('mousemove', (e) => {
    if (!gameStarted || isPaused || !isDrawingRoute) return;
    const pos = getCanvasCoords(e);
    addRouteTile(Math.floor(pos.y / TILE_SIZE), Math.floor(pos.x / TILE_SIZE));
  });

  window.addEventListener('mouseup', () => { isDrawingRoute = false; });

  function toggleRouteTile(row, col) {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return;
    const map = levelsData[currentLevelIndex].map;
    if (map[row][col] === 0 || map[row][col] === 4) {
      triggerWarning("CANNOT ROUTE THROUGH WALLS!");
      return;
    }
    const idx = plannedRoute.findIndex(pt => pt.row === row && pt.col === col);
    if (idx !== -1) plannedRoute.splice(idx, 1);
    else plannedRoute.push({ row, col });
  }

  function addRouteTile(row, col) {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return;
    const map = levelsData[currentLevelIndex].map;
    if (map[row][col] === 0 || map[row][col] === 4) return;
    if (!plannedRoute.some(pt => pt.row === row && pt.col === col)) {
      plannedRoute.push({ row, col });
    }
  }

  function clearPlannedRoute() {
    plannedRoute = [];
    triggerWarning("PLANNED ROUTE CLEARED");
  }

  function evaluateRouteStatus() {
    const map = levelsData[currentLevelIndex].map;
    let reachesExit = false, passesKnownDanger = false;
    for (let pt of plannedRoute) {
      if (map[pt.row][pt.col] === 3) reachesExit = true;
      if (mappedStatusGrid[pt.row][pt.col] === 2 || activatedTrapsGrid[pt.row][pt.col] === 1) {
        passesKnownDanger = true;
      }
    }
    return { reachesExit, passesKnownDanger };
  }

  function isDangerousTileType(tile) { return tile === 5 || tile === 6 || tile === 7; }

  function triggerTileMapping() {
    const pCol = Math.floor(player.x / TILE_SIZE);
    const pRow = Math.floor(player.y / TILE_SIZE);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (Math.sqrt((c - pCol) ** 2 + (r - pRow) ** 2) <= player.mappingRange) {
          inspectAndMapTile(r, c);
        }
      }
    }
  }

  function inspectAndMapTile(row, col) {
    if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
      const tile = levelsData[currentLevelIndex].map[row][col];
      if (tile === 0 || tile === 4) return;
      if (isDangerousTileType(tile)) {
        mappedStatusGrid[row][col] = 2;
        mappingAnimations[row][col] = 1.0;
        triggerWarning("DANGER DETECTED AHEAD!");
      } else {
        mappedStatusGrid[row][col] = 1;
        mappingAnimations[row][col] = 1.0;
      }
    }
  }

  function triggerWarning(msg) {
    warningMessage = msg;
    warningTimer = 2.2;
  }

  function isSolidTile(row, col) {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return true;
    const tile = levelsData[currentLevelIndex].map[row][col];
    return tile === 0 || tile === 4;
  }

  function checkPlayerCollision(nx, ny) {
    const r = player.radius - 3;
    const points = [{x: nx-r, y: ny-r}, {x: nx+r, y: ny-r}, {x: nx-r, y: ny+r}, {x: nx+r, y: ny+r}];
    for (let p of points) {
      if (isSolidTile(Math.floor(p.y / TILE_SIZE), Math.floor(p.x / TILE_SIZE))) return true;
    }
    return false;
  }

  function checkTrapActivation() {
    const pCol = Math.floor(player.x / TILE_SIZE);
    const pRow = Math.floor(player.y / TILE_SIZE);
    const tile = levelsData[currentLevelIndex].map[pRow][pCol];
    if (isDangerousTileType(tile)) {
      mappedStatusGrid[pRow][pCol] = 2;
      activatedTrapsGrid[pRow][pCol] = 1;
      mappingAnimations[pRow][pCol] = 1.0;
      screenShake = 15;
      playerHealth = Math.max(0, playerHealth - 1);
      playerScore = Math.max(0, playerScore - 150);
      triggerWarning("TRAP TRIGGERED! HEALTH -1");
      player.x = SPAWN_X;
      player.y = SPAWN_Y;
    }
  }

  function completeLevel() {
    levelComplete = true;
    isPaused = true;
    document.getElementById('level-complete-panel').classList.remove('hidden');
  }

  function updatePlayer(dt) {
    if (!gameStarted || isPaused || levelComplete) return;
    if (screenShake > 0) screenShake -= 1;
    if (warningTimer > 0) warningTimer -= dt;
    levelTimer += dt;

    player.dx = 0; player.dy = 0; player.isMoving = false;
    let moved = false;
    if (keys['w'] || keys['arrowup']) { player.dy = -player.speed; player.facing = 'UP'; moved = true; }
    if (keys['s'] || keys['arrowdown']) { player.dy = player.speed; player.facing = 'DOWN'; moved = true; }
    if (keys['a'] || keys['arrowleft']) { player.dx = -player.speed; player.facing = 'LEFT'; moved = true; }
    if (keys['d'] || keys['arrowright']) { player.dx = player.speed; player.facing = 'RIGHT'; moved = true; }

    if (moved) {
      player.isMoving = true;
      let prevX = player.x, prevY = player.y;
      if (!checkPlayerCollision(player.x + player.dx, player.y)) player.x += player.dx;
      if (!checkPlayerCollision(player.x, player.y + player.dy)) player.y += player.dy;
      if (player.x !== prevX || player.y !== prevY) moveCount++;
      player.animTimer += 0.15;
    }

    checkTrapActivation();

    const pCol = Math.floor(player.x / TILE_SIZE);
    const pRow = Math.floor(player.y / TILE_SIZE);
    if (levelsData[currentLevelIndex].map[pRow][pCol] === 3) {
      completeLevel();
      return;
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (Math.sqrt((c - pCol) ** 2 + (r - pRow) ** 2) <= player.visionRadius) exploredGrid[r][c] = 1;
      }
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (mappingAnimations[r][c] > 0) {
          mappingAnimations[r][c] -= 0.03;
          if (mappingAnimations[r][c] < 0) mappingAnimations[r][c] = 0;
        }
      }
    }
  }

  function getHUDStats() {
    let totalWalkable = 0, exploredWalkable = 0, dangersDiscovered = 0, totalDangers = 0;
    const map = levelsData[currentLevelIndex].map;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (map[r][c] !== 0) {
          totalWalkable++;
          if (exploredGrid[r][c] === 1) exploredWalkable++;
        }
        if (isDangerousTileType(map[r][c])) {
          totalDangers++;
          if (mappedStatusGrid[r][c] === 2) dangersDiscovered++;
        }
      }
    }
    const percent = totalWalkable > 0 ? Math.round((exploredWalkable / totalWalkable) * 100) : 0;
    return { percent, dangersDiscovered, totalDangers };
  }

  function updateHUDDOM() {
    const hudPanel = document.getElementById('game-hud');
    const objBanner = document.getElementById('objective-banner');
    if (!gameStarted || isPaused) {
      if (hudPanel) hudPanel.classList.add('hidden');
      if (objBanner) objBanner.classList.add('hidden');
      return;
    }
    if (hudPanel) hudPanel.classList.remove('hidden');
    if (objBanner) objBanner.classList.remove('hidden');

    const stats = getHUDStats();
    const mins = String(Math.floor(levelTimer / 60)).padStart(2, '0');
    const secs = String(Math.floor(levelTimer % 60)).padStart(2, '0');

    document.getElementById('hud-level').textContent = levelsData[currentLevelIndex].name;
    document.getElementById('hud-difficulty').textContent = levelsData[currentLevelIndex].difficulty;
    document.getElementById('hud-timer').textContent = `${mins}:${secs}`;
    document.getElementById('hud-moves').textContent = moveCount;
    document.getElementById('hud-score').textContent = playerScore;
    document.getElementById('hud-health').textContent = '❤'.repeat(playerHealth) || '💀';
    document.getElementById('hud-mapped').textContent = `${stats.percent}%`;
    
    const statusEl = document.getElementById('hud-status');
    if (stats.dangersDiscovered > 0) {
      statusEl.textContent = "CAUTION: TRAPS FOUND";
      statusEl.className = "hud-val danger";
    } else {
      statusEl.textContent = "SECURE";
      statusEl.className = "hud-val secure";
    }
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, '#1a2018'); sky.addColorStop(.48, '#62654f');
    sky.addColorStop(.49, '#31372b'); sky.addColorStop(1, '#10130f');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  function drawPlayer() {
    ctx.save();
    ctx.translate(player.x, player.y);
    let bounce = player.isMoving ? Math.sin(player.animTimer * 2) * 2 : 0;
    
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath(); ctx.ellipse(0, player.radius - 2, 10, 5, 0, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#b99a64';
    ctx.beginPath(); ctx.roundRect(-9, -10 + bounce, 18, 20, 4); ctx.fill();
    ctx.strokeStyle = '#ffdf73'; ctx.lineWidth = 1; ctx.stroke();

    ctx.fillStyle = '#e5c37e';
    ctx.beginPath(); ctx.arc(0, -12 + bounce, 8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawPlannedRoute() {
    if (plannedRoute.length === 0) return;
    ctx.save();
    const status = evaluateRouteStatus();
    plannedRoute.forEach((pt) => {
      const x = pt.col * TILE_SIZE, y = pt.row * TILE_SIZE;
      const isDanger = mappedStatusGrid[pt.row][pt.col] === 2 || activatedTrapsGrid[pt.row][pt.col] === 1;
      ctx.fillStyle = isDanger ? 'rgba(231, 76, 60, 0.4)' : 'rgba(0, 210, 255, 0.25)';
      ctx.fillRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
      ctx.strokeStyle = isDanger ? '#ff4d4d' : '#00e5ff';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
    });

    if (plannedRoute.length > 1) {
      ctx.beginPath();
      ctx.strokeStyle = status.passesKnownDanger ? 'rgba(255, 77, 77, 0.85)' : 'rgba(0, 229, 255, 0.85)';
      ctx.lineWidth = 3; ctx.setLineDash([5, 5]);
      plannedRoute.forEach((pt, idx) => {
        const cx = pt.col * TILE_SIZE + TILE_SIZE / 2;
        const cy = pt.row * TILE_SIZE + TILE_SIZE / 2;
        if (idx === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
      });
      ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawGameArena() {
    ctx.save();
    if (screenShake > 0) {
      ctx.translate((Math.random() - 0.5) * screenShake, (Math.random() - 0.5) * screenShake);
    }
    ctx.fillStyle = '#050705'; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const map = levelsData[currentLevelIndex].map;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const tile = map[r][c];
        const x = c * TILE_SIZE, y = r * TILE_SIZE;
        const isExplored = exploredGrid[r][c] === 1;
        const mapStatus = mappedStatusGrid[r][c];
        const animPulse = mappingAnimations[r][c];

        const distToPlayer = Math.sqrt((c - player.x / TILE_SIZE) ** 2 + (r - player.y / TILE_SIZE) ** 2);
        const inVision = distToPlayer <= player.visionRadius;

        if (!isExplored && tile !== 3) {
          ctx.fillStyle = '#040504'; ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          continue;
        }

        if (tile === 0) {
          ctx.fillStyle = inVision ? '#151914' : '#0d100e';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = '#1a2218'; ctx.lineWidth = 1; ctx.strokeRect(x, y, TILE_SIZE, TILE_SIZE);
        } else if (tile === 1 || tile === 2 || isDangerousTileType(tile)) {
          ctx.fillStyle = inVision ? ((r + c) % 2 === 0 ? '#1b2018' : '#171c15') : '#111410';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = 'rgba(185, 154, 100, 0.06)'; ctx.strokeRect(x, y, TILE_SIZE, TILE_SIZE);
        } else if (tile === 3) {
          ctx.fillStyle = '#1b2018'; ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = 'rgba(229, 195, 126, 0.78)';
          ctx.fillRect(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10);
          ctx.strokeStyle = '#ffdf73';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10);
          ctx.fillStyle = '#10140f';
          ctx.font = 'bold 8px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('EXIT', x + TILE_SIZE / 2, y + 23);
          ctx.textAlign = 'start';
        } else if (tile === 4) {
          ctx.fillStyle = inVision ? '#1b2018' : '#121610'; ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = inVision ? '#2c3528' : '#1a2118'; ctx.fillRect(x + 8, y + 8, TILE_SIZE - 16, TILE_SIZE - 16);
        }

        if (mapStatus === 1) {
          ctx.fillStyle = 'rgba(46, 204, 113, 0.25)'; ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = '#2ecc71'; ctx.lineWidth = 1.5; ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.fillStyle = '#2ecc71'; ctx.font = 'bold 12px Inter, sans-serif'; ctx.fillText('✓', x + 6, y + 16);
        }

        if (mapStatus === 2 || activatedTrapsGrid[r][c] === 1) {
          ctx.fillStyle = 'rgba(231, 76, 60, 0.35)'; ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = '#e74c3c'; ctx.lineWidth = 2; ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.fillStyle = '#ff4d4d'; ctx.font = 'bold 13px Inter, sans-serif'; ctx.fillText('!', x + 6, y + 16);
        }

        if (animPulse > 0) {
          ctx.strokeStyle = mapStatus === 2 ? `rgba(231, 76, 60, ${animPulse})` : `rgba(46, 204, 113, ${animPulse})`;
          ctx.lineWidth = 3;
          ctx.strokeRect(x - (1 - animPulse) * 8, y - (1 - animPulse) * 8, TILE_SIZE + (1 - animPulse) * 16, TILE_SIZE + (1 - animPulse) * 16);
        }

        if (!inVision) {
          ctx.fillStyle = 'rgba(5, 7, 5, 0.55)'; ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    drawPlannedRoute();
    drawPlayer();

    if (plannedRoute.length > 0) {
      ctx.fillStyle = 'rgba(16, 20, 15, 0.9)';
      ctx.fillRect(clearBtnRect.x, clearBtnRect.y, clearBtnRect.w, clearBtnRect.h);
      ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 1.5;
      ctx.strokeRect(clearBtnRect.x, clearBtnRect.y, clearBtnRect.w, clearBtnRect.h);
      ctx.fillStyle = '#00e5ff'; ctx.font = 'bold 11px Cinzel, Georgia, serif';
      ctx.fillText('CLEAR ROUTE [C]', clearBtnRect.x + 11, clearBtnRect.y + 17);
    }

    if (warningTimer > 0) {
      ctx.fillStyle = '#ffdf73'; ctx.font = 'bold 13px Inter, sans-serif';
      ctx.fillText(`⚡ ${warningMessage}`, 18, HEIGHT - 18);
    }

    ctx.restore();
  }

  function render(delta) {
    const dt = delta * 0.001;
    time += dt;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    if (!gameStarted) {
      drawBackground();
    } else {
      updatePlayer(dt);
      drawGameArena();
      updateHUDDOM();
    }
  }

  let previous = 0;
  function gameLoop(timestamp) {
    const delta = timestamp - previous;
    previous = timestamp;
    render(delta);
    requestAnimationFrame(gameLoop);
  }
  requestAnimationFrame(gameLoop);

  // Menu Controls
  const startMenu = document.getElementById('start-menu');
  const pauseMenu = document.getElementById('pause-menu');
  const playBtn = document.getElementById('play-btn');
  const pauseBtn = document.getElementById('pause-btn');
  const resumeBtn = document.getElementById('resume-btn');
  const instructionBtn = document.getElementById('instruction-btn');
  const settingBtn = document.getElementById('setting-btn');
  const creditsBtn = document.getElementById('credits-btn');

  const instructionPanel = document.getElementById('instruction-panel');
  const settingPanel = document.getElementById('setting-panel');
  const creditsPanel = document.getElementById('credits-panel');
  const tutorialPanel = document.getElementById('tutorial-panel');
  const tutorialStepLabel = document.getElementById('tutorial-step');
  const tutorialTitle = document.getElementById('tutorial-title');
  const tutorialText = document.getElementById('tutorial-text');
  const tutorialBackBtn = document.getElementById('tutorial-back-btn');
  const tutorialNextBtn = document.getElementById('tutorial-next-btn');
  const tutorialSkipBtn = document.getElementById('tutorial-skip-btn');
  const completePanel = document.getElementById('level-complete-panel');
  const closeBtns = document.querySelectorAll('.close-btn[data-target]');
  let tutorialIndex = 0;

  function clearPressedKeys() {
    Object.keys(keys).forEach(key => { keys[key] = false; });
  }

  function resetLevel() {
    gameStarted = false;
    isPaused = false;
    levelComplete = false;
    levelTimer = 0;
    moveCount = 0;
    playerScore = 1000;
    playerHealth = 3;
    screenShake = 0;
    warningMessage = "";
    warningTimer = 0;
    player.x = SPAWN_X;
    player.y = SPAWN_Y;
    isDrawingRoute = false;
    tutorialIndex = 0;
    clearPressedKeys();
    initGrids();
    revealStartingArea();
    tutorialPanel.classList.add('hidden');
    completePanel.classList.add('hidden');
    pauseMenu.classList.add('hidden');
    instructionPanel.classList.add('hidden');
    settingPanel.classList.add('hidden');
    creditsPanel.classList.add('hidden');
  }

  function renderTutorialStep() {
    const step = tutorialSteps[tutorialIndex];
    tutorialStepLabel.textContent = `STEP ${tutorialIndex + 1} OF ${tutorialSteps.length}`;
    tutorialTitle.textContent = step.title;
    tutorialText.textContent = step.text;
    tutorialBackBtn.disabled = tutorialIndex === 0;
    tutorialNextBtn.textContent = tutorialIndex === tutorialSteps.length - 1 ? "Start Exploring" : "Next";
  }

  function dismissTutorial() {
    tutorialPanel.classList.add('hidden');
    isPaused = false;
    clearPressedKeys();
  }

  function startGame(withMenuTransition) {
    resetLevel();
    startMenu.style.opacity = withMenuTransition ? '0' : '1';
    const showGame = () => {
      startMenu.classList.add('hidden');
      gameStarted = true;
      isPaused = true;
      renderTutorialStep();
      tutorialPanel.classList.remove('hidden');
    };

    if (withMenuTransition) {
      window.setTimeout(showGame, 500);
    } else {
      showGame();
    }
  }

  function returnToMenu() {
    resetLevel();
    startMenu.style.opacity = '1';
    startMenu.classList.remove('hidden');
  }

  playBtn.addEventListener('click', () => { startGame(true); });

  pauseBtn.addEventListener('click', () => {
    isPaused = true;
    clearPressedKeys();
    pauseMenu.classList.remove('hidden');
  });
  resumeBtn.addEventListener('click', () => {
    isPaused = false;
    clearPressedKeys();
    pauseMenu.classList.add('hidden');
  });
  instructionBtn.addEventListener('click', () => { instructionPanel.classList.remove('hidden'); });
  settingBtn.addEventListener('click', () => { settingPanel.classList.remove('hidden'); });
  creditsBtn.addEventListener('click', () => { creditsPanel.classList.remove('hidden'); });

  tutorialBackBtn.addEventListener('click', () => {
    if (tutorialIndex > 0) {
      tutorialIndex--;
      renderTutorialStep();
    }
  });
  tutorialNextBtn.addEventListener('click', () => {
    if (tutorialIndex < tutorialSteps.length - 1) {
      tutorialIndex++;
      renderTutorialStep();
    } else {
      dismissTutorial();
    }
  });
  tutorialSkipBtn.addEventListener('click', dismissTutorial);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !tutorialPanel.classList.contains('hidden')) {
      dismissTutorial();
    }
  });

  closeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      document.getElementById(targetId).classList.add('hidden');
      if (targetId === 'pause-menu') {
        returnToMenu();
      }
    });
  });

  document.getElementById('replay-btn').addEventListener('click', () => { startGame(false); });
  document.getElementById('complete-menu-btn').addEventListener('click', returnToMenu);
})();