(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const WIDTH = 800;
  const HEIGHT = 600;

  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  let time = 0;
  let gameStarted = false;

  // ==========================================
  // PHASE 3, 4 & 5: MAP, PLAYER & COLLISION CONFIG
  // ==========================================
  const TILE_SIZE = 40; // 20 cols x 15 rows = 800x600
  const COLS = 20;
  const ROWS = 15;

  // Legend: 0 = Wall/Obstacle, 1 = Stone Floor/Pathway, 2 = Start Area, 3 = Exit Portal, 4 = Decorative Pillar
  const levelsData = [
    // Level 1 Map Configuration
    [
      [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
      [0,2,1,1,1,0,1,1,1,1,1,1,1,0,1,1,1,1,3,0],
      [0,1,0,0,1,0,1,0,0,0,0,0,1,0,1,0,0,0,1,0],
      [0,1,0,4,1,1,1,1,4,0,4,1,1,1,1,4,0,1,1,0],
      [0,1,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,1,0],
      [0,1,1,1,1,1,1,1,1,0,1,1,1,1,1,1,1,1,1,0],
      [0,0,0,1,0,0,0,0,1,0,1,0,0,0,0,1,0,0,0,0],
      [0,4,1,1,1,4,0,1,1,1,1,1,0,4,1,1,1,4,1,0],
      [0,0,0,1,0,0,0,0,1,0,1,0,0,0,0,1,0,0,0,0],
      [0,1,1,1,1,1,1,1,1,0,1,1,1,1,1,1,1,1,1,0],
      [0,1,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,1,0],
      [0,1,1,4,1,1,1,1,4,0,4,1,1,1,1,4,1,1,1,0],
      [0,1,0,0,1,0,1,0,0,0,0,0,1,0,1,0,0,0,1,0],
      [0,1,1,1,1,0,1,1,1,1,1,1,1,0,1,1,1,1,1,0],
      [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]
    ]
  ];

  let currentLevelIndex = 0;

  // Player Object Configuration
  const player = {
    x: 60, // Spawn position inside starting area
    y: 60,
    radius: 13,
    speed: 2.6,
    dx: 0,
    dy: 0,
    facing: 'DOWN',
    isMoving: false,
    animTimer: 0
  };

  // Keyboard Tracking
  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.key.toLowerCase()] = true;
  });
  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  // ==========================================
  // PHASE 5: REUSABLE COLLISION FUNCTIONS
  // ==========================================
  
  // Check if a specific grid coordinate contains a solid wall/obstacle
  function isSolidTile(row, col) {
    const map = levelsData[currentLevelIndex];
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return true; // Out of bounds is solid
    const tile = map[row][col];
    // 0 = Wall, 4 = Decorative Pillar (Both act as solid obstacles)
    return tile === 0 || tile === 4;
  }

  // Comprehensive bounding box collision detection against environment
  function checkPlayerCollision(nx, ny) {
    const r = player.radius - 3; // Slight padding for smooth corner movement
    const boundingPoints = [
      { x: nx - r, y: ny - r }, // Top-Left
      { x: nx + r, y: ny - r }, // Top-Right
      { x: nx - r, y: ny + r }, // Bottom-Left
      { x: nx + r, y: ny + r }  // Bottom-Right
    ];

    for (let p of boundingPoints) {
      const tileCol = Math.floor(p.x / TILE_SIZE);
      const tileRow = Math.floor(p.y / TILE_SIZE);
      if (isSolidTile(tileRow, tileCol)) {
        return true; // Collision detected
      }
    }
    return false; // Path is clear
  }

  // Update Player position with smooth sliding collision response
  function updatePlayer() {
    if (!gameStarted) return;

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

    // Separate Axis Collision Handling for smooth wall sliding
    if (!checkPlayerCollision(player.x + player.dx, player.y)) {
      player.x += player.dx;
    }
    if (!checkPlayerCollision(player.x, player.y + player.dy)) {
      player.y += player.dy;
    }

    if (player.isMoving) {
      player.animTimer += 0.15;
    }
  }

  // Golden Menu Particles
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
    
    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, player.radius - 2, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body
    ctx.fillStyle = '#b99a64';
    ctx.beginPath();
    ctx.roundRect(-9, -10 + bounce, 18, 20, 4);
    ctx.fill();
    ctx.strokeStyle = '#ffdf73';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Head
    ctx.fillStyle = '#e5c37e';
    ctx.beginPath();
    ctx.arc(0, -12 + bounce, 8, 0, Math.PI * 2);
    ctx.fill();

    // Eyes / Direction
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

  function drawGameArena() {
    ctx.fillStyle = '#0b0d0a';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const map = levelsData[currentLevelIndex];

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const tile = map[r][c];
        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;

        if (tile === 0) {
          ctx.fillStyle = '#151914';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = '#232a21';
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, TILE_SIZE, TILE_SIZE);

          ctx.fillStyle = '#0f120e';
          ctx.fillRect(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10);
        } 
        else if (tile === 1 || tile === 2) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#1b2018' : '#171c15';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

          ctx.strokeStyle = 'rgba(185, 154, 100, 0.08)';
          ctx.strokeRect(x, y, TILE_SIZE, TILE_SIZE);

          if (tile === 2) {
            ctx.fillStyle = 'rgba(185, 154, 100, 0.15)';
            ctx.fillRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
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
          ctx.fillStyle = '#1b2018';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

          ctx.fillStyle = '#2c3528';
          ctx.fillRect(x + 8, y + 8, TILE_SIZE - 16, TILE_SIZE - 16);
          ctx.strokeStyle = '#b99a64';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 8, y + 8, TILE_SIZE - 16, TILE_SIZE - 16);
        }
      }
    }

    drawPlayer();

    const arenaVignette = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, 150, WIDTH / 2, HEIGHT / 2, 450);
    arenaVignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    arenaVignette.addColorStop(1, 'rgba(0, 0, 0, 0.7)');
    ctx.fillStyle = arenaVignette;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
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
    time += delta * 0.001;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    if (!gameStarted) {
      drawBackground();
      drawFog();
      drawParticles();
      drawVignette();
    } else {
      updatePlayer();
      drawGameArena();
      drawParticles();

      // UI HUD Header inside Canvas
      ctx.save();
      ctx.fillStyle = 'rgba(229, 195, 126, 0.9)';
      ctx.font = 'bold 13px Cinzel, Georgia, serif';
      ctx.fillText(`SECTOR 01 // MAPPING ACTIVE`, 20, 30);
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