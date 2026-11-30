(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const WIDTH = 800;
  const HEIGHT = 600;

  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  let time = 0;
  let gameStarted = false;

  // Golden Menu Particles System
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

    // Render Golden Menu Particles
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
    drawBackground();
    drawFog();
    drawParticles();
    drawVignette();

    if (gameStarted) {
      ctx.save();
      ctx.fillStyle = 'rgba(229, 195, 126, 0.85)';
      ctx.font = 'bold 14px Cinzel, Georgia, serif';
      ctx.fillText('SECTOR 01 // MAPPING ACTIVE', 24, 34);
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
  // PHASE 2: MENU BUTTON CONTROLS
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