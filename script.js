(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const WIDTH = 800;
  const HEIGHT = 600;

  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  let time = 0;
  let gameStarted = false;
  let screenShake = 0;
  let warningMessage = "";
  let warningTimer = 0;

  // ==========================================
  // PHASE 3 - 9: TILE MAP, TRAPS & ROUTE SYSTEM
  // ==========================================
  const TILE_SIZE = 40; // 20 cols x 15 rows = 800x600
  const COLS = 20;
  const ROWS = 15;

  // Legend:
  // 0 = Wall, 1 = Safe Floor, 2 = Start, 3 = Exit, 4 = Pillar
  // 5 = Spike Trap, 6 = Collapsing Tile, 7 = Cracked Floor Trap
  const levelsData = [
    [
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
  ];

  let currentLevelIndex = 0;

  let exploredGrid = [];
  // 0 = Unmapped, 1 = Safe (Green), 2 = Danger (Red)
  let mappedStatusGrid = [];
  let mappingAnimations = [];
  let activatedTrapsGrid = [];

  // ==========================================
  // PHASE 9: SAFE-ROUTE MARKING STATE
  // ==========================================
  let plannedRoute = []; // Array of {row, col} objects
  let isDrawingRoute = false;

  // Clear Route Button UI Coordinates inside Canvas
  const clearBtnRect = { x: WIDTH - 135, y: 12, w: 118, h: 26 };

  function initGrids() {
    exploredGrid = [];
    mappedStatusGrid = [];
    mappingAnimations = [];
    activatedTrapsGrid = [];
    plannedRoute = [];

    for (let r = 0; r < ROWS; r++) {
      let expRow = [];
      let statusRow = [];
      let animRow = [];
      let trigRow = [];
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

    if (e.code === 'Space' && gameStarted) {
      triggerTileMapping();
      e.preventDefault();
    }

    // 'C' key to clear planned route
    if (e.key.toLowerCase() === 'c' && gameStarted) {
      clearPlannedRoute();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  // Prevent browser context menu on right-click inside canvas so right-click can draw routes
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });

  function getCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = WIDTH / canvas.clientWidth;
    const scaleY = HEIGHT / canvas.clientHeight;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  }

  // Mouse Down: Handle Clear Button, Left-Click Scan, Right-Click/Shift-Click Route Marking
  canvas.addEventListener('mousedown', (e) => {
    if (!gameStarted) return;
    const pos = getCanvasCoords(e);

    // Check Clear Route Button Click
    if (
      pos.x >= clearBtnRect.x &&
      pos.x <= clearBtnRect.x + clearBtnRect.w &&
      pos.y >= clearBtnRect.y &&
      pos.y <= clearBtnRect.y + clearBtnRect.h
    ) {
      clearPlannedRoute();
      return;
    }

    const targetCol = Math.floor(pos.x / TILE_SIZE);
    const targetRow = Math.floor(pos.y / TILE_SIZE);

    // Right Click (button === 2) or Shift + Left Click -> Toggle/Draw Route
    if (e.button === 2 || e.shiftKey) {
      isDrawingRoute = true;
      toggleRouteTile(targetRow, targetCol);
    } else if (e.button === 0) {
      // Left Click -> Inspect/Map nearby tile
      const pCol = Math.floor(player.x / TILE_SIZE);
      const pRow = Math.floor(player.y / TILE_SIZE);
      const dist = Math.sqrt((targetCol - pCol) ** 2 + (targetRow - pRow) ** 2);
      if (dist <= player.mappingRange) {
        inspectAndMapTile(targetRow, targetCol);
      }
    }
  });

  // Allow dragging mouse while holding right-click / shift to draw continuous routes
  canvas.addEventListener('mousemove', (e) => {
    if (!gameStarted || !isDrawingRoute) return;
    const pos = getCanvasCoords(e);
    const targetCol = Math.floor(pos.x / TILE_SIZE);
    const targetRow = Math.floor(pos.y / TILE_SIZE);
    addRouteTile(targetRow, targetCol);
  });

  window.addEventListener('mouseup', () => {
    isDrawingRoute = false;
  });

  // ==========================================
  // ROUTE MANAGEMENT & VALIDATION FUNCTIONS
  // ==========================================
  function toggleRouteTile(row, col) {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return;
    const map = levelsData[currentLevelIndex];
    const tile = map[row][col];

    // Cannot mark walls or pillars in route
    if (tile === 0 || tile === 4) {
      triggerWarning("CANNOT ROUTE THROUGH WALLS!");
      return;
    }

    const existingIndex = plannedRoute.findIndex(pt => pt.row === row && pt.col === col);
    if (existingIndex !== -1) {
      // Remove tile if already marked
      plannedRoute.splice(existingIndex, 1);
    } else {
      plannedRoute.push({ row, col });
      evaluateRouteFeedback();
    }
  }

  function addRouteTile(row, col) {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return;
    const map = levelsData[currentLevelIndex];
    const tile = map[row][col];
    if (tile === 0 || tile === 4) return;

    const exists = plannedRoute.some(pt => pt.row === row && pt.col === col);
    if (!exists) {
      plannedRoute.push({ row, col });
      evaluateRouteFeedback();
    }
  }

  function clearPlannedRoute() {
    plannedRoute = [];
    triggerWarning("PLANNED ROUTE CLEARED");
  }

  function evaluateRouteStatus() {
    const map = levelsData[currentLevelIndex];
    let reachesExit = false;
    let passesKnownDanger = false;

    for (let pt of plannedRoute) {
      const tile = map[pt.row][pt.col];
      if (tile === 3) {
        reachesExit = true;
      }
      // Check if tile is a known danger (mapped red or triggered)
      if (mappedStatusGrid[pt.row][pt.col] === 2 || activatedTrapsGrid[pt.row][pt.col] === 1) {
        passesKnownDanger = true;
      }
    }

    return { reachesExit, passesKnownDanger };
  }

  function evaluateRouteFeedback() {
    const status = evaluateRouteStatus();
    if (status.passesKnownDanger) {
      triggerWarning("WARNING: ROUTE CROSSES KNOWN DANGER!");
    } else if (status.reachesExit) {
      triggerWarning("SUCCESS: ROUTE REACHES EXIT!");
    }
  }

  function isDangerousTileType(tile) {
    return tile === 5 || tile === 6 || tile === 7;
  }

  function triggerTileMapping() {
    const pCol = Math.floor(player.x / TILE_SIZE);
    const pRow = Math.floor(player.y / TILE_SIZE);
    const range = player.mappingRange;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const dist = Math.sqrt((c - pCol) ** 2 + (r - pRow) ** 2);
        if (dist <= range) {
          inspectAndMapTile(r, c);
        }
      }
    }
  }

  function inspectAndMapTile(row, col) {
    if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
      const map = levelsData[currentLevelIndex];
      const tile = map[row][col];

      if (tile === 0 || tile === 4) return;

      if (isDangerousTileType(tile)) {
        mappedStatusGrid[row][col] = 2; // Danger (Red)
        mappingAnimations[row][col] = 1.0;
        triggerWarning("DANGER DETECTED AHEAD!");
      } else {
        mappedStatusGrid[row][col] = 1; // Safe (Green)
        mappingAnimations[row][col] = 1.0;
      }
    }
  }

  function triggerWarning(msg) {
    warningMessage = msg;
    warningTimer = 2.2;
  }

  function isSolidTile(row, col) {
    const map = levelsData[currentLevelIndex];
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return true;
    const tile = map[row][col];
    return tile === 0 || tile === 4;
  }

  function checkPlayerCollision(nx, ny) {
    const r = player.radius - 3;
    const boundingPoints = [
      { x: nx - r, y: ny - r },
      { x: nx + r, y: ny - r },
      { x: nx - r, y: ny + r },
      { x: nx + r, y: ny + r }
    ];

    for (let p of boundingPoints) {
      const tileCol = Math.floor(p.x / TILE_SIZE);
      const tileRow = Math.floor(p.y / TILE_SIZE);
      if (isSolidTile(tileRow, tileCol)) return true;
    }
    return false;
  }

  function checkTrapActivation() {
    const pCol = Math.floor(player.x / TILE_SIZE);
    const pRow = Math.floor(player.y / TILE_SIZE);
    const map = levelsData[currentLevelIndex];

    if (pRow >= 0 && pRow < ROWS && pCol >= 0 && pCol < COLS) {
      const tile = map[pRow][pCol];
      if (isDangerousTileType(tile)) {
        mappedStatusGrid[pRow][pCol] = 2;
        activatedTrapsGrid[pRow][pCol] = 1;
        mappingAnimations[pRow][pCol] = 1.0;
        screenShake = 15;

        let trapName = "TRAP";
        if (tile === 5) trapName = "SPIKE TRAP";
        if (tile === 6) trapName = "COLLAPSING FLOOR";
        if (tile === 7) trapName = "CRACKED FLOOR";

        triggerWarning(`${trapName} TRIGGERED! RETURNING TO START...`);

        player.x = SPAWN_X;
        player.y = SPAWN_Y;
      }
    }
  }

  function updatePlayer(dt) {
    if (!gameStarted) return;

    if (screenShake > 0) screenShake -= 1;
    if (warningTimer > 0) warningTimer -= dt;

    player.dx = 0;
    player.dy = 0;
    player.isMoving = false;

    if (keys['w'] || keys['arrowup']) {
      player.dy = -player.speed;
      player.facing = 'UP';
      player.isMoving = true;
    }
    if (keys['s'] || keys['arrowdown']) {
      player.dy = player.speed;
      player.facing = 'DOWN';
      player.isMoving = true;
    }
    if (keys['a'] || keys['arrowleft']) {
      player.dx = -player.speed;
      player.facing = 'LEFT';
      player.isMoving = true;
    }
    if (keys['d'] || keys['arrowright']) {
      player.dx = player.speed;
      player.facing = 'RIGHT';
      player.isMoving = true;
    }

    if (!checkPlayerCollision(player.x + player.dx, player.y)) {
      player.x += player.dx;
    }
    if (!checkPlayerCollision(player.x, player.y + player.dy)) {
      player.y += player.dy;
    }

    if (player.isMoving) {
      player.animTimer += 0.15;
    }

    checkTrapActivation();

    const pCol = Math.floor(player.x / TILE_SIZE);
    const pRow = Math.floor(player.y / TILE_SIZE);
    const vRadius = player.visionRadius;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const dist = Math.sqrt((c - pCol) ** 2 + (r - pRow) ** 2);
        if (dist <= vRadius) {
          exploredGrid[r][c] = 1;
        }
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
    let totalWalkable = 0;
    let exploredWalkable = 0;
    let dangersDiscovered = 0;
    let totalDangers = 0;
    const map = levelsData[currentLevelIndex];

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const tile = map[r][c];
        if (tile !== 0) {
          totalWalkable++;
          if (exploredGrid[r][c] === 1) exploredWalkable++;
        }
        if (isDangerousTileType(tile)) {
          totalDangers++;
          if (mappedStatusGrid[r][c] === 2) dangersDiscovered++;
        }
      }
    }
    const percent = totalWalkable > 0 ? Math.round((exploredWalkable / totalWalkable) * 100) : 0;
    return { percent, dangersDiscovered, totalDangers };
  }

  const menuParticles = [];
  for (let i = 0; i < 45; i++) {
    menuParticles.push({
      x: Math.random() * WIDTH,
      y: Math.random() * HEIGHT,
      radius: Math.random() * 2 + 0.8,
      color: Math.random() > 0.4 ? 'rgba(229, 195, 126, 0.65)' : 'rgba(185, 154, 100, 0.4)',
      speedY: -(Math.random() * 0.45 + 0.15),
      speedX: (Math.random() - 0.5) * 0.25
    });
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, '#1a2018');
    sky.addColorStop(.48, '#62654f');
    sky.addColorStop(.49, '#31372b');
    sky.addColorStop(1, '#10130f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow = ctx.createRadialGradient(400, 260, 20, 400, 260, 330);
    glow.addColorStop(0, 'rgba(207, 190, 137, .18)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, 520);

    ctx.fillStyle = '#171b15';
    ctx.beginPath();
    ctx.moveTo(0, 370);
    ctx.lineTo(0, 280);
    ctx.lineTo(85, 245);
    ctx.lineTo(150, 290);
    ctx.lineTo(230, 220);
    ctx.lineTo(300, 280);
    ctx.lineTo(390, 235);
    ctx.lineTo(480, 290);
    ctx.lineTo(560, 215);
    ctx.lineTo(650, 275);
    ctx.lineTo(720, 235);
    ctx.lineTo(800, 280);
    ctx.lineTo(800, 370);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#23281f';
    ctx.beginPath();
    ctx.moveTo(0, 365);
    ctx.quadraticCurveTo(180, 325, 390, 365);
    ctx.quadraticCurveTo(590, 410, 800, 340);
    ctx.lineTo(800, 600);
    ctx.lineTo(0, 600);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0d100d';
    ctx.fillRect(0, 390, WIDTH, 210);

    for (let i = 0; i < 9; i++) {
      const x = i * 105 - 20;
      ctx.fillStyle = i % 2 ? '#171c15' : '#11150f';
      ctx.fillRect(x, 344 - (i % 3) * 12, 38, 250);
      ctx.fillRect(x - 18, 331 - (i % 3) * 12, 74, 22);
    }

    ctx.fillStyle = '#25291f';
    ctx.fillRect(282, 230, 236, 280);
    ctx.fillRect(255, 210, 290, 38);
    ctx.fillRect(270, 198, 260, 16);

    ctx.fillStyle = '#171b15';
    ctx.fillRect(353, 300, 94, 210);

    ctx.fillStyle = '#080a08';
    ctx.beginPath();
    ctx.moveTo(370, 510);
    ctx.lineTo(370, 354);
    ctx.quadraticCurveTo(400, 305, 430, 354);
    ctx.lineTo(430, 510);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(180, 171, 130, .12)';
    ctx.lineWidth = 2;
    for (let y = 260; y < 500; y += 34) {
      ctx.beginPath();
      ctx.moveTo(282, y);
      ctx.lineTo(518, y);
      ctx.stroke();
    }
  }

  function drawPlayer() {
    ctx.save();
    ctx.translate(player.x, player.y);

    let bounce = player.isMoving ? Math.sin(player.animTimer * 2) * 2 : 0;
    
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, player.radius - 2, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#b99a64';
    ctx.beginPath();
    ctx.roundRect(-9, -10 + bounce, 18, 20, 4);
    ctx.fill();
    ctx.strokeStyle = '#ffdf73';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#e5c37e';
    ctx.beginPath();
    ctx.arc(0, -12 + bounce, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#080a09';
    let eyeOffsetX = 0;
    let eyeOffsetY = -12 + bounce;
    if (player.facing === 'UP') eyeOffsetY -= 3;
    if (player.facing === 'DOWN') { eyeOffsetY += 2; eyeOffsetX = 3; }
    if (player.facing === 'LEFT') eyeOffsetX = -3;
    if (player.facing === 'RIGHT') eyeOffsetX = 3;

    ctx.fillRect(eyeOffsetX - 2, eyeOffsetY - 1, 4, 3);

    ctx.restore();
  }

  function drawPlannedRoute() {
    if (plannedRoute.length === 0) return;

    ctx.save();
    const status = evaluateRouteStatus();

    // Draw individual blue/cyan route tile markers
    plannedRoute.forEach((pt, index) => {
      const x = pt.col * TILE_SIZE;
      const y = pt.row * TILE_SIZE;
      const isDangerTile = mappedStatusGrid[pt.row][pt.col] === 2 || activatedTrapsGrid[pt.row][pt.col] === 1;

      // Cyan fill for route tile
      ctx.fillStyle = isDangerTile ? 'rgba(231, 76, 60, 0.4)' : 'rgba(0, 210, 255, 0.25)';
      ctx.fillRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);

      ctx.strokeStyle = isDangerTile ? '#ff4d4d' : '#00e5ff';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);

      // Waypoint node dot
      ctx.fillStyle = isDangerTile ? '#ff4d4d' : '#00e5ff';
      ctx.beginPath();
      ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, 4, 0, Math.PI * 2);
      ctx.fill();
    });

    // Draw connecting cyan path line between sequential waypoints
    if (plannedRoute.length > 1) {
      ctx.beginPath();
      ctx.strokeStyle = status.passesKnownDanger ? 'rgba(255, 77, 77, 0.85)' : 'rgba(0, 229, 255, 0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 5]);

      plannedRoute.forEach((pt, idx) => {
        const cx = pt.col * TILE_SIZE + TILE_SIZE / 2;
        const cy = pt.row * TILE_SIZE + TILE_SIZE / 2;
        if (idx === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  function drawGameArena() {
    ctx.save();
    if (screenShake > 0) {
      const dx = (Math.random() - 0.5) * screenShake;
      const dy = (Math.random() - 0.5) * screenShake;
      ctx.translate(dx, dy);
    }

    ctx.fillStyle = '#050705';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const map = levelsData[currentLevelIndex];

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const tile = map[r][c];
        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;
        const isExplored = exploredGrid[r][c] === 1;
        const mapStatus = mappedStatusGrid[r][c];
        const animPulse = mappingAnimations[r][c];
        const isTriggered = activatedTrapsGrid[r][c] === 1;

        const pCol = player.x / TILE_SIZE;
        const pRow = player.y / TILE_SIZE;
        const distToPlayer = Math.sqrt((c - pCol) ** 2 + (r - pRow) ** 2);
        const inVision = distToPlayer <= player.visionRadius;

        if (!isExplored) {
          ctx.fillStyle = '#040504';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          continue;
        }

        if (tile === 0) {
          ctx.fillStyle = inVision ? '#151914' : '#0d100e';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = '#1a2218';
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, TILE_SIZE, TILE_SIZE);

          ctx.fillStyle = inVision ? '#0f120e' : '#090b0a';
          ctx.fillRect(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10);
        } 
        else if (tile === 1 || tile === 2 || isDangerousTileType(tile)) {
          ctx.fillStyle = inVision ? ((r + c) % 2 === 0 ? '#1b2018' : '#171c15') : '#111410';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

          ctx.strokeStyle = 'rgba(185, 154, 100, 0.06)';
          ctx.strokeRect(x, y, TILE_SIZE, TILE_SIZE);

          if (tile === 2) {
            ctx.fillStyle = 'rgba(185, 154, 100, 0.15)';
            ctx.fillRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
          }

          if (tile === 7 && inVision) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
            ctx.beginPath();
            ctx.moveTo(x + 10, y + 10);
            ctx.lineTo(x + 22, y + 20);
            ctx.lineTo(x + 16, y + 32);
            ctx.stroke();
          }
        } 
        else if (tile === 3) {
          ctx.fillStyle = '#1b2018';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

          let portalPulse = (Math.sin(time * 4) + 1) / 2;
          ctx.fillStyle = `rgba(229, 195, 126, ${0.3 + portalPulse * 0.4})`;
          ctx.beginPath();
          ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, TILE_SIZE / 3, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#ffdf73';
          ctx.lineWidth = 2;
          ctx.stroke();
        } 
        else if (tile === 4) {
          ctx.fillStyle = inVision ? '#1b2018' : '#121610';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

          ctx.fillStyle = inVision ? '#2c3528' : '#1a2118';
          ctx.fillRect(x + 8, y + 8, TILE_SIZE - 16, TILE_SIZE - 16);
          ctx.strokeStyle = '#b99a64';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 8, y + 8, TILE_SIZE - 16, TILE_SIZE - 16);
        }

        // Safe Tile Marking (Green)
        if (mapStatus === 1) {
          ctx.fillStyle = 'rgba(46, 204, 113, 0.25)';
          ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = '#2ecc71';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);

          ctx.fillStyle = '#2ecc71';
          ctx.font = 'bold 12px Inter, sans-serif';
          ctx.fillText('✓', x + 6, y + 16);
        }

        // Dangerous Tile Marking (Red)
        if (mapStatus === 2 || isTriggered) {
          ctx.fillStyle = 'rgba(231, 76, 60, 0.35)';
          ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = '#e74c3c';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);

          if (tile === 5) {
            ctx.fillStyle = '#ff6b6b';
            ctx.beginPath();
            ctx.moveTo(x + 12, y + 28);
            ctx.lineTo(x + 16, y + 14);
            ctx.lineTo(x + 20, y + 28);
            ctx.moveTo(x + 22, y + 28);
            ctx.lineTo(x + 26, y + 14);
            ctx.lineTo(x + 30, y + 28);
            ctx.fill();
          } else if (tile === 6) {
            ctx.fillStyle = '#080404';
            ctx.fillRect(x + 8, y + 8, TILE_SIZE - 16, TILE_SIZE - 16);
          } else if (tile === 7) {
            ctx.strokeStyle = '#ff6b6b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x + 8, y + 8);
            ctx.lineTo(x + 20, y + 20);
            ctx.lineTo(x + 32, y + 12);
            ctx.moveTo(x + 20, y + 20);
            ctx.lineTo(x + 14, y + 32);
            ctx.stroke();
          }

          ctx.fillStyle = '#ff4d4d';
          ctx.font = 'bold 13px Inter, sans-serif';
          ctx.fillText('!', x + 6, y + 16);
        }

        if (animPulse > 0) {
          ctx.strokeStyle = mapStatus === 2 ? `rgba(231, 76, 60, ${animPulse})` : `rgba(46, 204, 113, ${animPulse})`;
          ctx.lineWidth = 3;
          ctx.strokeRect(x - (1 - animPulse) * 8, y - (1 - animPulse) * 8, TILE_SIZE + (1 - animPulse) * 16, TILE_SIZE + (1 - animPulse) * 16);
        }

        if (!inVision) {
          ctx.fillStyle = 'rgba(5, 7, 5, 0.55)';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    // Render Safe-Route Markings (Phase 9)
    drawPlannedRoute();

    drawPlayer();

    const arenaVignette = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, 150, WIDTH / 2, HEIGHT / 2, 450);
    arenaVignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    arenaVignette.addColorStop(1, 'rgba(0, 0, 0, 0.75)');
    ctx.fillStyle = arenaVignette;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.restore();
  }

  function drawFog() {
    ctx.save();
    ctx.globalAlpha = .075;
    ctx.fillStyle = '#d7dabd';
    for (let i = 0; i < 5; i++) {
      const x = ((time * (5 + i) + i * 180) % 980) - 180;
      ctx.beginPath();
      ctx.ellipse(x, 430 + i * 18, 150, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    for (let i = 0; i < 34; i++) {
      const x = (i * 97 + time * (8 + i % 4)) % WIDTH;
      const y = 100 + ((i * 53 - time * (3 + i % 3)) % 400 + 400) % 400;
      ctx.globalAlpha = .12 + (i % 5) * .025;
      ctx.fillStyle = '#d8cf9f';
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    if (!gameStarted) {
      menuParticles.forEach(p => {
        p.y += p.speedY;
        p.x += p.speedX;
        if (p.y < 0) {
          p.y = HEIGHT;
          p.x = Math.random() * WIDTH;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      });
    }
    ctx.restore();
  }

  function drawVignette() {
    const vignette = ctx.createRadialGradient(400, 300, 220, 400, 300, 540);
    vignette.addColorStop(.58, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, .72)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.fillStyle = 'rgba(220, 210, 169, .025)';
    for (let y = 0; y < HEIGHT; y += 4) ctx.fillRect(0, y, WIDTH, 1);
  }

  function render(delta) {
    const dt = delta * 0.001;
    time += dt;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    if (!gameStarted) {
      drawBackground();
      drawFog();
      drawParticles();
      drawVignette();
    } else {
      updatePlayer(dt);
      drawGameArena();
      drawParticles();

      // HUD Information
      const stats = getHUDStats();
      const routeStatus = evaluateRouteStatus();

      ctx.save();
      ctx.fillStyle = 'rgba(229, 195, 126, 0.95)';
      ctx.font = 'bold 12px Cinzel, Georgia, serif';
      ctx.fillText(`MAPPED: ${stats.percent}%  |  TRAPS: ${stats.dangersDiscovered}/${stats.totalDangers}  |  [SPACE] SCAN  |  [RIGHT-CLICK] ROUTE`, 18, 28);

      // Route Status Feedback
      if (plannedRoute.length > 0) {
        if (routeStatus.passesKnownDanger) {
          ctx.fillStyle = '#ff4d4d';
          ctx.fillText(`ROUTE STATUS: UNSAFE (DANGER IN PATH)`, 18, 50);
        } else if (routeStatus.reachesExit) {
          ctx.fillStyle = '#2ecc71';
          ctx.fillText(`ROUTE STATUS: PATH TO EXIT VERIFIED!`, 18, 50);
        } else {
          ctx.fillStyle = '#00e5ff';
          ctx.fillText(`ROUTE STATUS: ${plannedRoute.length} TILES MARKED`, 18, 50);
        }
      }

      // Warning Alert Banner
      if (warningTimer > 0) {
        ctx.fillStyle = '#ffdf73';
        ctx.font = 'bold 13px Inter, sans-serif';
        ctx.fillText(`⚡ ${warningMessage}`, 18, 72);
      }

      // Draw Clear Route Button in Top Right of Canvas
      ctx.fillStyle = 'rgba(16, 20, 15, 0.9)';
      ctx.fillRect(clearBtnRect.x, clearBtnRect.y, clearBtnRect.w, clearBtnRect.h);
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(clearBtnRect.x, clearBtnRect.y, clearBtnRect.w, clearBtnRect.h);

      ctx.fillStyle = '#00e5ff';
      ctx.font = 'bold 11px Cinzel, Georgia, serif';
      ctx.fillText('CLEAR ROUTE [C]', clearBtnRect.x + 11, clearBtnRect.y + 17);

      ctx.restore();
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

  // =========================================
  // MENU BUTTON CONTROLS & TRANSITION
  // =========================================
  const startMenu = document.getElementById('start-menu');
  const playBtn = document.getElementById('play-btn');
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

  instructionBtn.addEventListener('click', () => {
    instructionPanel.classList.remove('hidden');
  });

  settingBtn.addEventListener('click', () => {
    settingPanel.classList.remove('hidden');
  });

  creditsBtn.addEventListener('click', () => {
    creditsPanel.classList.remove('hidden');
  });

  closeBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      const targetId = e.target.getAttribute('data-target');
      document.getElementById(targetId).classList.add('hidden');
    });
  });
})();