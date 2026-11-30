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

  let levelTimer = 0;
  let moveCount = 0;
  let playerScore = 1000;
  let playerHealth = 3;

  const TILE_SIZE = 40;
  const COLS = 20;
  const ROWS = 15;

  const levelsData = [
    {
      name: "1 - The Ancient Corridor",
      map: [
        [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
        [0,2,1,5,1,0,1,1,6,1,1,1,1,0,1,7,1,1,3,0],
        [0,1,0,0,1,0,1,0,0,0,0,0,1,0,1,0,0,0,1,0],
        [0,1,0,4,1,1,1,1,4,0,4,1,1,1,1,4,0,1,1,0],
        [0,6,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,5,0],
        [0,1,1,1,7,1,1,1,1,0,1,1,1,1,6,1,1,1,1,0],
        [0,0,0,1,0,0,0,0,1,0,1,0,0,0,0,1,0,0,0,0],
        [0,4,1,1,1,4,0,1,5,1,1,1,0,4,1,1,1,4,1,0],
        [0,0,0,1,0,0,0,0,1,0,1,0,0,0,0,1,0,0,0,0],
        [0,1,1,1,1,6,1,1,1,0,1,1,7,1,1,1,1,1,1,0],
        [0,1,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,1,0],
        [0,1,1,4,1,1,1,1,4,0,4,1,1,1,1,4,1,5,1,0],
        [0,5,0,0,1,0,1,0,0,0,0,0,1,0,1,0,0,0,1,0],
        [0,1,1,1,1,0,1,1,1,7,1,1,1,0,1,1,1,1,1,0],
        [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]
      ]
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

  const SPAWN_X = 60;
  const SPAWN_Y = 60;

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

  function updatePlayer(dt) {
    if (!gameStarted || isPaused) return;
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

        if (!isExplored) {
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
          ctx.fillStyle = `rgba(229, 195, 126, 0.6)`;
          ctx.beginPath(); ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, TILE_SIZE / 3, 0, Math.PI * 2); ctx.fill();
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
  const closeBtns = document.querySelectorAll('.close-btn');

  playBtn.addEventListener('click', () => {
    startMenu.style.opacity = '0';
    setTimeout(() => {
      startMenu.classList.add('hidden');
      gameStarted = true;
    }, 500);
  });

  pauseBtn.addEventListener('click', () => { isPaused = true; pauseMenu.classList.remove('hidden'); });
  resumeBtn.addEventListener('click', () => { isPaused = false; pauseMenu.classList.add('hidden'); });
  instructionBtn.addEventListener('click', () => { instructionPanel.classList.remove('hidden'); });
  settingBtn.addEventListener('click', () => { settingPanel.classList.remove('hidden'); });
  creditsBtn.addEventListener('click', () => { creditsPanel.classList.remove('hidden'); });

  closeBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      const targetId = e.target.getAttribute('data-target');
      document.getElementById(targetId).classList.add('hidden');
      if (targetId === 'pause-menu') {
        isPaused = false;
        gameStarted = false;
        startMenu.classList.remove('hidden');
      }
    });
  });
})();