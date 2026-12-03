(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const WIDTH = 1000;
  const HEIGHT = 720;
  const PROGRESS_STORAGE_KEY = 'ruinsMappingProgressV1';
  const DIFFICULTY_PRESETS = {
    explorer: { label: 'EXPLORER', hearts: 5 },
    standard: { label: 'STANDARD', hearts: 3 },
    veteran: { label: 'VETERAN', hearts: 2 }
  };
  const ACHIEVEMENTS = [
    'first-escape',
    'cartographer',
    'steady-hand',
    'lantern-bearer',
    'temple-escaped'
  ];

  let storageWarningShown = false;
  function readStoredValue(key) {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      if (!storageWarningShown) {
        console.warn('Local storage is unavailable; saved settings and progress may not persist.', error);
        storageWarningShown = true;
      }
      return null;
    }
  }

  function writeStoredValue(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (error) {
      if (!storageWarningShown) {
        console.warn('Could not save game data to local storage.', error);
        storageWarningShown = true;
      }
      return false;
    }
  }

  function removeStoredValue(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch (error) {
      if (!storageWarningShown) {
        console.warn('Could not clear saved game data from local storage.', error);
        storageWarningShown = true;
      }
      return false;
    }
  }

  function readStoredBoolean(key, fallback) {
    const stored = readStoredValue(key);
    return stored === null ? fallback : stored === 'true';
  }

  function readStoredVolume(key, fallback) {
    const rawValue = readStoredValue(key);
    if (rawValue === null) return fallback;
    const stored = Number(rawValue);
    return Number.isFinite(stored) ? Math.min(100, Math.max(0, stored)) : fallback;
  }

  const storedDifficulty = readStoredValue('ruinsMappingDifficulty');
  let difficultyMode = Object.prototype.hasOwnProperty.call(DIFFICULTY_PRESETS, storedDifficulty)
    ? storedDifficulty
    : 'standard';
  let musicVolume = readStoredVolume('ruinsMappingMusicVolume', 55);
  let effectsVolume = readStoredVolume('ruinsMappingEffectsVolume', 65);
  let touchControlsEnabled = readStoredBoolean(
    'ruinsMappingTouchControls',
    window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false
  );

  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  let time = 0;
  let hudRefreshTimer = 0;
  let gameStarted = false;
  let isPaused = false;
  let screenShake = 0;
  let particles = [];
  let discoveryAnimations = [];
  let walkDustTimer = 0;
  let sceneTransitionTimer = 0;
  let victoryEffectTimer = 0;
  let warningMessage = "";
  let warningTimer = 0;
  let levelComplete = false;
  let audioContext = null;
  let masterGain = null;
  let musicGain = null;
  let effectsGain = null;
  let audioResumePending = false;
  let musicEnabled = readStoredBoolean('ruinsMappingMusicEnabled', true);
  let soundEffectsEnabled = readStoredBoolean('ruinsMappingEffectsEnabled', true);
  let musicTimer = null;
  let musicNoteIndex = 0;
  let activeAudioVoices = 0;
  let lastSoundTimes = Object.create(null);
  let lastAudioTileRow = 2;
  let lastAudioTileCol = 2;

  let levelTimer = 0;
  let moveCount = 0;
  let totalTravelDistance = 0;
  let playerScore = 1000;
  let expeditionScore = 0;
  let playerHealth = DIFFICULTY_PRESETS[difficultyMode].hearts;
  let maxPlayerHealth = DIFFICULTY_PRESETS[difficultyMode].hearts;
  let activeDifficultyMode = difficultyMode;
  let progressSaveTimer = 0;
  let finalEscapeActive = false;
  let finalEscapeElapsed = 0;
  let finalEscapeStats = null;

  const TILE_SIZE = 40;
  const COLS = WIDTH / TILE_SIZE;
  const ROWS = HEIGHT / TILE_SIZE;
  const MAX_PARTICLES = 120;
  const prefersReducedMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MOVING_HAZARD_STEP_SECONDS = 2.4;
  const MOVING_HAZARD_WARNING_SECONDS = 0.9;
  const MOVING_HAZARD_ANIMATION_SECONDS = 0.3;
  const DEFAULT_VISION_RADIUS = 3.5;
  const DARK_RUINS_VISION_RADIUS = 2.2;
  const DARK_RUINS_LANTERN_VISION_RADIUS = 4;
  const DARK_RUINS_SCAN_RADIUS = 5;
  const PRESSURE_PLATES = [{ row: 2, col: 7 }, { row: 10, col: 12 }];
  const PRESSURE_SWITCH = { row: 6, col: 10 };
  const PRESSURE_DOOR = { row: 10, col: 15 };
  const COLLAPSE_LEVEL_INDEX = 7;
  const HAZARD_STORM_LEVEL_INDEX = 8;
  const FINAL_ESCAPE_LEVEL_INDEX = 9;
  const COLLAPSE_TILE_DELAY_SECONDS = 1.8;
  const DEFAULT_COLLAPSE_TILE_DELAY_SECONDS = 1.25;
  const HAZARD_STORM_PRESSURE_PLATES = [{ row: 2, col: 8 }, { row: 14, col: 12 }];
  const HAZARD_STORM_SWITCH = { row: 6, col: 12 };
  const HAZARD_STORM_DOOR = { row: 10, col: 17 };
  const HAZARD_STORM_CLUE = { row: 2, col: 4 };
  const FINAL_ESCAPE_PRESSURE_PLATES = [{ row: 2, col: 7 }, { row: 14, col: 12 }];
  const FINAL_ESCAPE_SWITCH = { row: 6, col: 12 };
  const FINAL_ESCAPE_DOOR = { row: 10, col: 14 };
  const FINAL_ESCAPE_CLUE = { row: 2, col: 4 };
  const FINAL_ESCAPE_START = { row: 2, col: 2 };
  const FINAL_ESCAPE_EXIT = { row: 14, col: 22 };
  const FINAL_ESCAPE_SEQUENCE_SECONDS = 4.2;

  function isPressurePuzzleLevel() {
    return currentLevelIndex === 6 ||
      currentLevelIndex === HAZARD_STORM_LEVEL_INDEX ||
      currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX;
  }

  function getActivePressurePlates() {
    if (currentLevelIndex === HAZARD_STORM_LEVEL_INDEX) return HAZARD_STORM_PRESSURE_PLATES;
    if (currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX) return FINAL_ESCAPE_PRESSURE_PLATES;
    return PRESSURE_PLATES;
  }

  function getActivePressureSwitch() {
    if (currentLevelIndex === HAZARD_STORM_LEVEL_INDEX) return HAZARD_STORM_SWITCH;
    if (currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX) return FINAL_ESCAPE_SWITCH;
    return PRESSURE_SWITCH;
  }

  function getActivePressureDoor() {
    if (currentLevelIndex === HAZARD_STORM_LEVEL_INDEX) return HAZARD_STORM_DOOR;
    if (currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX) return FINAL_ESCAPE_DOOR;
    return PRESSURE_DOOR;
  }

  function createBrokenFloorMap(levelVariant) {
    const map = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    const corridors = [
      [2, 2, 2, 9], [2, 9, 7, 9], [7, 5, 7, 15],
      [4, 5, 7, 5], [4, 3, 4, 5], [2, 3, 4, 3],
      [4, 9, 4, 15], [4, 15, 12, 15], [7, 12, 7, 15],
      [7, 12, 12, 12], [12, 12, 12, 22], [9, 15, 9, 19],
      [9, 19, 12, 19], [10, 17, 10, 19]
    ];
    corridors.forEach(([r1, c1, r2, c2]) => {
      const rowStep = Math.sign(r2 - r1);
      const colStep = Math.sign(c2 - c1);
      let row = r1;
      let col = c1;
      while (true) {
        map[row][col] = 1;
        if (row === r2 && col === c2) break;
        row += rowStep;
        col += colStep;
      }
    });

    map[2][2] = 2;
    map[12][22] = 3;
    const cracks = levelVariant === 0
      ? [[2, 6], [4, 4], [7, 10], [9, 17], [12, 17]]
      : [[2, 7], [4, 12], [7, 6], [9, 18], [12, 20]];
    cracks.forEach(([row, col]) => { map[row][col] = 8; });
    if (levelVariant === 0) {
      map[4][10] = 5;
      map[7][14] = 6;
      map[10][18] = 7;
    } else {
      map[2][8] = 5;
      map[7][13] = 6;
      map[12][14] = 7;
    }
    return map;
  }

  function createHiddenTrapsMap() {
    const map = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    const corridors = [
      [2, 2, 2, 22], [7, 2, 7, 22], [12, 2, 12, 22],
      [2, 2, 12, 2], [2, 6, 12, 6], [2, 10, 12, 10],
      [2, 14, 12, 14], [2, 18, 12, 18], [2, 22, 12, 22]
    ];
    corridors.forEach(([r1, c1, r2, c2]) => {
      const rowStep = Math.sign(r2 - r1);
      const colStep = Math.sign(c2 - c1);
      let row = r1;
      let col = c1;
      while (true) {
        map[row][col] = 1;
        if (row === r2 && col === c2) break;
        row += rowStep;
        col += colStep;
      }
    });
    map[2][2] = 2;
    map[12][22] = 3;
    return map;
  }

  function shuffle(items) {
    for (let index = items.length - 1; index > 0; index--) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
    }
    return items;
  }

  function hasMultipleSafeRoutes(map, start = { row: 2, col: 2 }, exit = { row: 12, col: 22 }) {
    const visited = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    visited[start.row][start.col] = true;
    let routeCount = 0;

    function search(row, col) {
      if (row === exit.row && col === exit.col) {
        routeCount++;
        return;
      }
      for (const [nextRow, nextCol] of [[row - 1, col], [row + 1, col], [row, col - 1], [row, col + 1]]) {
        if (nextRow < 0 || nextRow >= ROWS || nextCol < 0 || nextCol >= COLS ||
            visited[nextRow][nextCol] || map[nextRow][nextCol] === 0 ||
            map[nextRow][nextCol] === 4 || map[nextRow][nextCol] === 9) continue;
        visited[nextRow][nextCol] = true;
        search(nextRow, nextCol);
        visited[nextRow][nextCol] = false;
        if (routeCount >= 2) return;
      }
    }
    search(start.row, start.col);
    return routeCount >= 2;
  }

  function createLostMazeMap() {
    const map = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    const mazeRows = 8;
    const mazeCols = 12;
    const visited = Array.from({ length: mazeRows }, () => Array(mazeCols).fill(false));
    const stack = [{ row: 0, col: 0 }];
    const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const tileForCell = (row, col) => ({ row: 2 + row * 2, col: 2 + col * 2 });
    const start = { row: 2, col: 2 };
    const exit = { row: 16, col: 24 };
    visited[0][0] = true;
    map[start.row][start.col] = 1;

    while (stack.length > 0) {
      const current = stack[stack.length - 1];
      const neighbors = shuffle(directions.slice()).filter(([rowStep, colStep]) => {
        const row = current.row + rowStep;
        const col = current.col + colStep;
        return row >= 0 && row < mazeRows && col >= 0 && col < mazeCols && !visited[row][col];
      });
      if (neighbors.length === 0) {
        stack.pop();
        continue;
      }

      const [rowStep, colStep] = neighbors[0];
      const next = { row: current.row + rowStep, col: current.col + colStep };
      const currentTile = tileForCell(current.row, current.col);
      const nextTile = tileForCell(next.row, next.col);
      map[currentTile.row + rowStep][currentTile.col + colStep] = 1;
      map[nextTile.row][nextTile.col] = 1;
      visited[next.row][next.col] = true;
      stack.push(next);
    }

    map[start.row][start.col] = 2;
    map[exit.row][exit.col] = 3;
    const shortcuts = [];
    for (let row = 0; row < mazeRows; row++) {
      for (let col = 0; col < mazeCols; col++) {
        const tile = tileForCell(row, col);
        if (col + 1 < mazeCols && map[tile.row][tile.col + 1] === 0) {
          shortcuts.push({ row: tile.row, col: tile.col + 1 });
        }
        if (row + 1 < mazeRows && map[tile.row + 1][tile.col] === 0) {
          shortcuts.push({ row: tile.row + 1, col: tile.col });
        }
      }
    }
    shuffle(shortcuts);
    let shortcutsOpened = 0;
    for (const { row, col } of shortcuts) {
      map[row][col] = 10;
      shortcutsOpened++;
      if (shortcutsOpened >= 8 && hasMultipleSafeRoutes(map, start, exit)) break;
    }

    map[start.row][start.col] = 2;
    map[exit.row][exit.col] = 3;
    if (!hasMultipleSafeRoutes(map, start, exit)) {
      throw new Error('Generated Lost Maze has no valid route from its entrance to the exit.');
    }
    return map;
  }

  function createMovingDangerMap() {
    const map = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    const corridors = [
      [2, 2, 2, 22], [7, 2, 7, 22], [12, 2, 12, 22],
      [2, 2, 12, 2], [2, 7, 12, 7], [2, 12, 12, 12],
      [2, 17, 12, 17], [2, 22, 12, 22]
    ];
    corridors.forEach(([r1, c1, r2, c2]) => {
      const rowStep = Math.sign(r2 - r1);
      const colStep = Math.sign(c2 - c1);
      let row = r1;
      let col = c1;
      while (true) {
        map[row][col] = 1;
        if (row === r2 && col === c2) break;
        row += rowStep;
        col += colStep;
      }
    });
    map[2][2] = 2;
    map[12][22] = 3;
    if (!hasMultipleSafeRoutes(map)) {
      throw new Error('Generated Moving Danger level has no multiple safe routes.');
    }
    return map;
  }

  function createDarkRuinsMap() {
    const map = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    const corridors = [
      [2, 2, 2, 8], [2, 12, 2, 22],
      [6, 2, 6, 22],
      [10, 2, 10, 12], [10, 17, 10, 22],
      [14, 2, 14, 22],
      [2, 2, 14, 2], [2, 7, 10, 7], [2, 12, 14, 12],
      [6, 17, 14, 17], [2, 22, 14, 22]
    ];
    corridors.forEach(([r1, c1, r2, c2]) => {
      const rowStep = Math.sign(r2 - r1);
      const colStep = Math.sign(c2 - c1);
      let row = r1;
      let col = c1;
      while (true) {
        map[row][col] = 1;
        if (row === r2 && col === c2) break;
        row += rowStep;
        col += colStep;
      }
    });

    [[4, 7], [8, 17]].forEach(([row, col]) => { map[row][col] = 10; });
    map[6][7] = 11;
    map[2][2] = 2;
    map[14][22] = 3;
    if (!hasMultipleSafeRoutes(map, { row: 2, col: 2 }, { row: 14, col: 22 })) {
      throw new Error('Generated Dark Ruins level has no multiple safe routes.');
    }
    return map;
  }

  function createPressurePlatesMap() {
    const map = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    const corridors = [
      [2, 2, 2, 12], [6, 2, 6, 12], [10, 2, 10, 14],
      [10, 16, 10, 22], [14, 16, 14, 22],
      [2, 2, 10, 2], [2, 7, 10, 7], [2, 12, 10, 12],
      [6, 10, 10, 10], [10, 22, 14, 22]
    ];
    corridors.forEach(([r1, c1, r2, c2]) => {
      const rowStep = Math.sign(r2 - r1);
      const colStep = Math.sign(c2 - c1);
      let row = r1;
      let col = c1;
      while (true) {
        map[row][col] = 1;
        if (row === r2 && col === c2) break;
        row += rowStep;
        col += colStep;
      }
    });

    map[2][4] = 16;
    PRESSURE_PLATES.forEach(({ row, col }) => { map[row][col] = 12; });
    map[PRESSURE_SWITCH.row][PRESSURE_SWITCH.col] = 14;
    map[PRESSURE_DOOR.row][PRESSURE_DOOR.col] = 13;
    map[6][4] = 15;
    map[2][2] = 2;
    map[14][22] = 3;
    if (!hasMultipleSafeRoutes(map, { row: 2, col: 2 }, { row: 14, col: 22 })) {
      throw new Error('Generated Pressure Plates level has no valid route to its exit.');
    }
    return map;
  }

  function createCollapseMap() {
    const map = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    const corridors = [
      [2, 2, 2, 22], [6, 2, 6, 22], [10, 2, 10, 22], [14, 2, 14, 22],
      [2, 2, 14, 2], [2, 7, 14, 7], [2, 12, 14, 12],
      [2, 17, 14, 17], [2, 22, 14, 22]
    ];
    corridors.forEach(([r1, c1, r2, c2]) => {
      const rowStep = Math.sign(r2 - r1);
      const colStep = Math.sign(c2 - c1);
      let row = r1;
      let col = c1;
      while (true) {
        map[row][col] = 8;
        if (row === r2 && col === c2) break;
        row += rowStep;
        col += colStep;
      }
    });

    [[2, 12], [6, 7], [6, 17], [10, 7], [10, 17], [14, 12]]
      .forEach(([row, col]) => { map[row][col] = 1; });
    map[2][2] = 2;
    map[14][22] = 3;
    if (!hasMultipleSafeRoutes(map, { row: 2, col: 2 }, { row: 14, col: 22 })) {
      throw new Error('Generated Collapse level has no multiple safe routes to its exit.');
    }
    return map;
  }

  function createHazardStormMap() {
    const map = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    const corridors = [
      [2, 2, 2, 16], [6, 2, 6, 16], [10, 2, 10, 16], [14, 2, 14, 16],
      [2, 2, 14, 2], [2, 7, 14, 7], [2, 12, 14, 12], [2, 16, 14, 16],
      [2, 18, 2, 22], [6, 18, 6, 22], [10, 18, 10, 22], [14, 18, 14, 22],
      [2, 18, 14, 18], [2, 22, 14, 22]
    ];
    corridors.forEach(([r1, c1, r2, c2]) => {
      const rowStep = Math.sign(r2 - r1);
      const colStep = Math.sign(c2 - c1);
      let row = r1;
      let col = c1;
      while (true) {
        map[row][col] = 1;
        if (row === r2 && col === c2) break;
        row += rowStep;
        col += colStep;
      }
    });

    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (map[row][col] === 1) map[row][col] = 8;
      }
    }

    [[6, 7], [10, 7], [14, 18]].forEach(([row, col]) => { map[row][col] = 1; });
    createHazardStormPatrols().forEach(patrol => {
      patrol.route.forEach(({ row, col }) => { map[row][col] = 1; });
    });
    [[2, 10], [10, 4], [14, 14], [6, 20]].forEach(([row, col]) => { map[row][col] = 9; });
    [[2, 3], [6, 9], [10, 13], [14, 9], [6, 19], [10, 21]]
      .forEach(([row, col]) => { map[row][col] = 8; });
    HAZARD_STORM_PRESSURE_PLATES.forEach(({ row, col }) => { map[row][col] = 12; });
    map[HAZARD_STORM_SWITCH.row][HAZARD_STORM_SWITCH.col] = 14;
    map[HAZARD_STORM_DOOR.row][HAZARD_STORM_DOOR.col] = 13;
    map[HAZARD_STORM_CLUE.row][HAZARD_STORM_CLUE.col] = 16;
    map[2][2] = 2;
    map[14][22] = 3;
    if (!hasMultipleSafeRoutes(map, { row: 2, col: 2 }, { row: 14, col: 22 })) {
      throw new Error('Generated Hazard Storm has no multiple safe routes to its exit.');
    }
    return map;
  }

  function createFinalEscapeMap() {
    const map = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    const corridors = [
      [2, 2, 2, 12], [6, 2, 6, 12], [10, 2, 10, 12], [14, 2, 14, 12],
      [2, 2, 14, 2], [2, 7, 14, 7], [2, 12, 14, 12],
      [10, 12, 10, 17],
      [6, 17, 6, 22], [10, 17, 10, 22], [14, 17, 14, 22],
      [6, 17, 14, 17], [6, 22, 14, 22]
    ];
    corridors.forEach(([r1, c1, r2, c2]) => {
      const rowStep = Math.sign(r2 - r1);
      const colStep = Math.sign(c2 - c1);
      let row = r1;
      let col = c1;
      while (true) {
        map[row][col] = 1;
        if (row === r2 && col === c2) break;
        row += rowStep;
        col += colStep;
      }
    });

    [[2, 3], [2, 9], [6, 4], [6, 11], [10, 5], [10, 9], [14, 4], [14, 9], [6, 21], [10, 19], [14, 20]]
      .forEach(([row, col]) => { map[row][col] = 8; });
    [[2, 5], [6, 9], [10, 3], [14, 5], [6, 19], [10, 20], [14, 19]]
      .forEach(([row, col]) => { map[row][col] = 9; });
    createFinalEscapePatrols().forEach(patrol => {
      patrol.route.forEach(({ row, col }) => { map[row][col] = 1; });
    });

    FINAL_ESCAPE_PRESSURE_PLATES.forEach(({ row, col }) => { map[row][col] = 12; });
    map[FINAL_ESCAPE_SWITCH.row][FINAL_ESCAPE_SWITCH.col] = 14;
    map[FINAL_ESCAPE_DOOR.row][FINAL_ESCAPE_DOOR.col] = 13;
    map[FINAL_ESCAPE_CLUE.row][FINAL_ESCAPE_CLUE.col] = 16;
    map[FINAL_ESCAPE_START.row][FINAL_ESCAPE_START.col] = 2;
    map[FINAL_ESCAPE_EXIT.row][FINAL_ESCAPE_EXIT.col] = 3;
    if (!hasMultipleSafeRoutes(map, FINAL_ESCAPE_START, FINAL_ESCAPE_EXIT)) {
      throw new Error('Generated Final Escape has no multiple safe routes to its exit.');
    }
    return map;
  }

  function createLinePath(row1, col1, row2, col2) {
    const path = [];
    const rowStep = Math.sign(row2 - row1);
    const colStep = Math.sign(col2 - col1);
    let row = row1;
    let col = col1;
    while (true) {
      path.push({ row, col });
      if (row === row2 && col === col2) return path;
      row += rowStep;
      col += colStep;
    }
  }

  function createPatrol(path, initialDelay) {
    const route = path.concat(path.slice(1, -1).reverse());
    return {
      route,
      routeIndex: 0,
      secondsUntilMove: initialDelay,
      warningShown: false,
      previousPosition: route[0],
      animationRemaining: 0
    };
  }

  function createMovingHazards() {
    return [
      createPatrol(createLinePath(7, 4, 7, 10), 2.2),
      createPatrol(createLinePath(3, 12, 11, 12), 2.75),
      createPatrol(createLinePath(12, 7, 12, 17), 3.3)
    ];
  }

  function createHazardStormPatrols() {
    return [
      createPatrol(createLinePath(6, 3, 6, 6), 1.6),
      createPatrol(createLinePath(2, 19, 2, 21), 2.1),
      createPatrol(createLinePath(6, 22, 10, 22), 2.6)
    ];
  }

  function createFinalEscapePatrols() {
    return [
      createPatrol(createLinePath(6, 3, 6, 6), 1.7),
      createPatrol(createLinePath(6, 18, 6, 20), 2.1),
      createPatrol(createLinePath(14, 18, 14, 20), 2.5),
      createPatrol(createLinePath(7, 22, 11, 22), 2.9)
    ];
  }

  const lastSpikeTrapLayouts = [];

  function addRandomSpikeTraps(map, levelIndex) {
    const candidates = [];
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (map[row][col] === 1) candidates.push({ row, col });
      }
    }

    for (let attempt = 0; attempt < 10; attempt++) {
      shuffle(candidates);

      const placed = [];
      for (const { row, col } of candidates) {
        map[row][col] = 9;
        if (hasMultipleSafeRoutes(map)) {
          placed.push({ row, col });
          if (placed.length === 4) break;
        } else {
          map[row][col] = 1;
        }
      }

      const layout = placed.map(({ row, col }) => `${row},${col}`).sort().join('|');
      if (placed.length === 4 && layout !== lastSpikeTrapLayouts[levelIndex]) {
        lastSpikeTrapLayouts[levelIndex] = layout;
        return;
      }
      placed.forEach(({ row, col }) => { map[row][col] = 1; });
    }
    throw new Error(`Unable to create a new spike-trap layout with multiple safe routes for level ${levelIndex + 1}.`);
  }

  const levelsData = [
    {
      name: "1 - The Broken Floor",
      difficulty: "NORMAL",
      map: createBrokenFloorMap(0)
    },
    {
      name: "2 - The Sunken Atrium",
      difficulty: "HARD",
      map: createBrokenFloorMap(1)
    },
    {
      name: "3 - Hidden Traps",
      difficulty: "NORMAL",
      map: createHiddenTrapsMap()
    },
    {
      name: "4 - The Lost Maze",
      difficulty: "NORMAL",
      map: createLostMazeMap()
    },
    {
      name: "5 - Moving Danger",
      difficulty: "NORMAL TO HARD",
      map: createMovingDangerMap()
    },
    {
      name: "6 - Dark Ruins",
      difficulty: "HARD",
      map: createDarkRuinsMap()
    },
    {
      name: "7 - Pressure Plates",
      difficulty: "HARD",
      map: createPressurePlatesMap()
    },
    {
      name: "8 - Collapse",
      difficulty: "HARD",
      map: createCollapseMap()
    },
    {
      name: "9 - Hazard Storm",
      difficulty: "VERY HARD",
      map: createHazardStormMap()
    },
    {
      name: "10 - The Final Escape",
      difficulty: "FINAL CHALLENGE",
      map: createFinalEscapeMap()
    }
  ];

  let currentLevelIndex = 0;
  let level2Unlocked = readStoredBoolean('ruinsMappingLevel2Unlocked', false);
  let level3Unlocked = readStoredBoolean('ruinsMappingLevel3Unlocked', false);
  let level4Unlocked = readStoredBoolean('ruinsMappingLevel4Unlocked', false);
  let level5Unlocked = readStoredBoolean('ruinsMappingLevel5Unlocked', false);
  let level6Unlocked = readStoredBoolean('ruinsMappingLevel6Unlocked', false);
  let level7Unlocked = readStoredBoolean('ruinsMappingLevel7Unlocked', false);
  let level8Unlocked = readStoredBoolean('ruinsMappingLevel8Unlocked', false);
  let level9Unlocked = readStoredBoolean('ruinsMappingLevel9Unlocked', false);
  let finalRewardsUnlocked = readStoredBoolean('ruinsMappingFinalRewardsUnlocked', false);
  let level10Unlocked = readStoredBoolean('ruinsMappingLevel10Unlocked', false) || finalRewardsUnlocked;
  let exploredGrid = [];
  let mappedStatusGrid = [];
  let mappingAnimations = [];
  let activatedTrapsGrid = [];
  let trapAnimationGrid = [];
  let movingHazards = [];
  let movingHazardCooldown = 0;
  let darkRuinsLanternCollected = false;
  let pressurePuzzleClueMapped = false;
  let pressurePlatesMapped = [false, false];
  let pressurePlatesActivated = [false, false];
  let pressureSwitchActivated = false;
  let pressureDoorOpen = false;
  let pressureDoorOpening = 0;
  let pressureHazardTriggered = false;
  let pressureHazardAnimation = 0;
  let collapseStatesGrid = [];
  let collapseTimersGrid = [];
  let collapseEffects = [];
  let plannedRoute = [];
  let isDrawingRoute = false;

  const clearBtnRect = { x: WIDTH - 135, y: 12, w: 118, h: 26 };

  function initGrids() {
    exploredGrid = [];
    mappedStatusGrid = [];
    mappingAnimations = [];
    activatedTrapsGrid = [];
    trapAnimationGrid = [];
    collapseStatesGrid = [];
    collapseTimersGrid = [];
    collapseEffects = [];
    discoveryAnimations = [];
    plannedRoute = [];

    for (let r = 0; r < ROWS; r++) {
      let expRow = [], statusRow = [], animRow = [], trigRow = [], trapAnimRow = [], collapseRow = [], timerRow = [], discoveryRow = [];
      for (let c = 0; c < COLS; c++) {
        expRow.push(0);
        statusRow.push(0);
        animRow.push(0);
        trigRow.push(0);
        trapAnimRow.push(0);
        collapseRow.push(0);
        timerRow.push(0);
        discoveryRow.push(0);
      }
      exploredGrid.push(expRow);
      mappedStatusGrid.push(statusRow);
      mappingAnimations.push(animRow);
      activatedTrapsGrid.push(trigRow);
      trapAnimationGrid.push(trapAnimRow);
      collapseStatesGrid.push(collapseRow);
      collapseTimersGrid.push(timerRow);
      discoveryAnimations.push(discoveryRow);
    }
  }
  initGrids();

  const SPAWN_X = 100;
  const SPAWN_Y = 100;

  const player = {
    x: SPAWN_X,
    y: SPAWN_Y,
    radius: 13,
    speed: 156,
    dx: 0,
    dy: 0,
    facing: 'DOWN',
    isMoving: false,
    animTimer: 0,
    visionRadius: DEFAULT_VISION_RADIUS,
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

  function spawnParticle(x, y, color, velocityX, velocityY, lifetime, size, gravity) {
    if (prefersReducedMotion || particles.length >= MAX_PARTICLES) return;
    particles.push({
      x,
      y,
      vx: velocityX,
      vy: velocityY,
      life: lifetime,
      maxLife: lifetime,
      size,
      color,
      gravity: gravity || 0
    });
  }

  function spawnParticleBurst(x, y, color, count, speed) {
    if (prefersReducedMotion) return;
    for (let i = 0; i < count && particles.length < MAX_PARTICLES; i++) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = speed * (0.45 + Math.random() * 0.55);
      spawnParticle(
        x,
        y,
        color,
        Math.cos(angle) * velocity,
        Math.sin(angle) * velocity,
        0.35 + Math.random() * 0.35,
        1.5 + Math.random() * 2,
        12
      );
    }
  }

  function exploreTile(row, col, animate) {
    if (exploredGrid[row][col] === 1) return;
    exploredGrid[row][col] = 1;
    if (!animate) return;

    discoveryAnimations[row][col] = 0.55;
    const tile = levelsData[currentLevelIndex].map[row][col];
    const color = isRiskyTileType(tile) ? '#ff9a68' : '#b8a4ed';
    const centerX = col * TILE_SIZE + TILE_SIZE / 2;
    const centerY = row * TILE_SIZE + TILE_SIZE / 2;
    spawnParticle(centerX, centerY, color, 0, -15, 0.48, 2, 0);
  }

  function updateVisualEffects(dt) {
    screenShake = Math.max(0, screenShake - dt * 45);
    sceneTransitionTimer = Math.max(0, sceneTransitionTimer - dt);
    victoryEffectTimer = Math.max(0, victoryEffectTimer - dt);

    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        discoveryAnimations[row][col] = Math.max(0, discoveryAnimations[row][col] - dt);
      }
    }

    let activeParticles = 0;
    for (let index = 0; index < particles.length; index++) {
      const particle = particles[index];
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += particle.gravity * dt;
      if (particle.life > 0) particles[activeParticles++] = particle;
    }
    particles.length = activeParticles;

    if (gameStarted && !isPaused && !levelComplete && player.isMoving) {
      walkDustTimer -= dt;
      if (walkDustTimer <= 0) {
        walkDustTimer = 0.12;
        const trailingX = player.x - player.dx / player.speed * 4;
        const trailingY = player.y - player.dy / player.speed * 4 + 9;
        spawnParticle(trailingX, trailingY, 'rgba(190, 174, 143, 0.72)',
          (Math.random() - 0.5) * 12, -8 - Math.random() * 8, 0.35, 2, -8);
      }
    } else {
      walkDustTimer = 0;
    }
  }

  function drawParticles() {
    particles.forEach(particle => {
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function triggerVictoryEffect() {
    victoryEffectTimer = 1.4;
    spawnParticleBurst(player.x, player.y, '#f4d28d', 34, 72);
    spawnParticleBurst(player.x, player.y, '#b8a4ed', 18, 48);
  }

  function drawSceneTransition() {
    if (sceneTransitionTimer <= 0) return;
    ctx.save();
    ctx.globalAlpha = Math.min(0.9, sceneTransitionTimer / 0.65);
    ctx.fillStyle = '#050705';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.restore();
  }

  revealStartingArea();

  const tutorialSteps = [
    {
      title: "Welcome, Explorer",
      text: "Explore the ruin, map nearby tiles to reveal hidden spike traps, and choose a safe route to the exit."
    },
    {
      title: "Movement",
      text: "Move through the moss-covered ruin with W, A, S, D or the Arrow Keys. Several corridors lead toward the exit."
    },
    {
      title: "Explore",
      text: "Walk into the dim passages to reveal nearby tiles. Most of the expanded map starts unknown."
    },
    {
      title: "Map and Scan",
      text: "Press SPACE to scan nearby tiles, or left-click a nearby tile. Scanning reveals hidden spike traps and unstable cracked tiles before you step on them."
    },
    {
      title: "Mark a Safe Route",
      text: "Right-click and drag across walkable tiles to mark your route. Spike traps move each time you restart, so explore and scan before choosing one of the safe routes."
    },
    {
      title: "Reach the Exit",
      text: "Mark a route that avoids traps and unstable floors, then find the glowing exit to complete the level."
    }
  ];

  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.key.toLowerCase()] = true;
    if (e.code === 'Space' && gameStarted && !isPaused) {
      triggerTileMapping();
      e.preventDefault();
    }
    if (e.key.toLowerCase() === 'e' && gameStarted && !isPaused && !e.repeat) {
      interactWithPressureSwitch();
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
    if (isSolidTile(row, col)) {
      triggerWarning("CANNOT ROUTE THROUGH WALLS!");
      return;
    }
    const idx = plannedRoute.findIndex(pt => pt.row === row && pt.col === col);
    if (idx !== -1) plannedRoute.splice(idx, 1);
    else plannedRoute.push({ row, col });
  }

  function addRouteTile(row, col) {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return;
    if (isSolidTile(row, col)) return;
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
      if (mappedStatusGrid[pt.row][pt.col] === 2 || activatedTrapsGrid[pt.row][pt.col] === 1 ||
          collapseStatesGrid[pt.row][pt.col] === 2 ||
          isMovingHazardThreatAt(pt.row, pt.col)) {
        passesKnownDanger = true;
      }
    }
    return { reachesExit, passesKnownDanger };
  }

  function isDangerousTileType(tile) { return tile === 5 || tile === 6 || tile === 7 || tile === 9; }
  function isSpikeTrap(tile) { return tile === 9; }
  function isRiskyTileType(tile) { return isDangerousTileType(tile) || tile === 8 || tile === 15; }

  function triggerTileMapping() {
    const pCol = Math.floor(player.x / TILE_SIZE);
    const pRow = Math.floor(player.y / TILE_SIZE);
    const scanRadius = currentLevelIndex === 5 || currentLevelIndex === HAZARD_STORM_LEVEL_INDEX
      ? DARK_RUINS_SCAN_RADIUS
      : player.mappingRange;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (Math.sqrt((c - pCol) ** 2 + (r - pRow) ** 2) <= scanRadius) {
          if (currentLevelIndex === 5 || currentLevelIndex === HAZARD_STORM_LEVEL_INDEX) {
            exploreTile(r, c, true);
          }
          inspectAndMapTile(r, c);
        }
      }
    }
  }

  function inspectAndMapTile(row, col) {
    if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
      const tile = levelsData[currentLevelIndex].map[row][col];
      if (tile === 0 || tile === 4) return;
      if (mappedStatusGrid[row][col] === 0) {
        playSoundEffect(isRiskyTileType(tile) ? 'danger' : 'mapping');
      }
      if (tile === 16 && isPressurePuzzleLevel()) {
        pressurePuzzleClueMapped = true;
        mappedStatusGrid[row][col] = 1;
        mappingAnimations[row][col] = 1.0;
        triggerWarning(currentLevelIndex === HAZARD_STORM_LEVEL_INDEX
          ? "STORM RUNE MAPPED: MAP AND PRESS BOTH PLATES"
          : currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX
            ? "TEMPLE RUNE MAPPED: PRESS BOTH ALTAR PLATES"
            : "RUNE CLUE: MAP AND PRESS BOTH PLATES, THEN PRESS E AT THE SWITCH");
        return;
      }
      if (tile === 12 && isPressurePuzzleLevel()) {
        const plateIndex = getActivePressurePlates().findIndex(plate => plate.row === row && plate.col === col);
        if (plateIndex !== -1) pressurePlatesMapped[plateIndex] = true;
        mappedStatusGrid[row][col] = 1;
        mappingAnimations[row][col] = 1.0;
        triggerWarning(currentLevelIndex === HAZARD_STORM_LEVEL_INDEX
          ? "STORM PLATE MAPPED"
          : currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX
            ? "ALTAR PLATE MAPPED"
            : "PRESSURE PLATE MAPPED");
        return;
      }
      if (tile === 13 && isPressurePuzzleLevel()) {
        mappedStatusGrid[row][col] = 1;
        mappingAnimations[row][col] = 1.0;
        triggerWarning(currentLevelIndex === HAZARD_STORM_LEVEL_INDEX
          ? "STORM GATE MAPPED - POWER THE PLATES"
          : currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX
            ? "TEMPLE SEAL MAPPED - ACTIVATE BOTH ALTAR PLATES"
            : "LOCKED DOOR MAPPED - FIND THE SWITCH");
        return;
      }
      if (tile === 14 && isPressurePuzzleLevel()) {
        mappedStatusGrid[row][col] = 1;
        mappingAnimations[row][col] = 1.0;
        triggerWarning(currentLevelIndex === HAZARD_STORM_LEVEL_INDEX
          ? "STORM SWITCH MAPPED - PRESS E TO USE"
          : currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX
            ? "TEMPLE MECHANISM MAPPED - PRESS E TO USE"
            : "ANCIENT SWITCH MAPPED - PRESS E TO USE");
        return;
      }
      if (tile === 10) {
        mappedStatusGrid[row][col] = 1;
        mappingAnimations[row][col] = 1.0;
        triggerWarning("HIDDEN SHORTCUT MAPPED!");
        return;
      }
      if (isRiskyTileType(tile)) {
        mappedStatusGrid[row][col] = 2;
        mappingAnimations[row][col] = 1.0;
        triggerWarning(isSpikeTrap(tile) ? "HIDDEN SPIKE TRAP MAPPED - PLAN AROUND IT!" :
          tile === 8 ? "UNSTABLE CRACKED TILE DETECTED!" : "DANGER DETECTED AHEAD!");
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

  function updateAudioLevels() {
    const musicLevel = Number(document.getElementById('music-volume').value) / 100;
    const effectsLevel = Number(document.getElementById('effects-volume').value) / 100;
    const now = audioContext ? audioContext.currentTime : 0;
    const ramp = 0.04;
    const musicValue = document.getElementById('music-volume-value');
    const effectsValue = document.getElementById('effects-volume-value');
    musicValue.value = `${Math.round(musicLevel * 100)}%`;
    musicValue.textContent = `${Math.round(musicLevel * 100)}%`;
    effectsValue.value = `${Math.round(effectsLevel * 100)}%`;
    effectsValue.textContent = `${Math.round(effectsLevel * 100)}%`;
    if (!audioContext) return;

    masterGain.gain.setTargetAtTime(0.55, now, ramp);
    musicGain.gain.setTargetAtTime(musicEnabled ? musicLevel * 0.2 : 0, now, ramp);
    effectsGain.gain.setTargetAtTime(soundEffectsEnabled ? effectsLevel * 0.38 : 0, now, ramp);
    if (!musicEnabled || musicLevel === 0) stopMusicLoop();
    else if (musicEnabled && audioContext.state === 'running') startMusicLoop();
  }

  function scheduleTone(frequency, endFrequency, duration, volume, waveform, output, delay, attackTime, releaseTime) {
    if (!audioContext || audioContext.state !== 'running' || !output || activeAudioVoices >= 5) return;

    const startAt = audioContext.currentTime + (delay || 0);
    const oscillator = audioContext.createOscillator();
    const envelope = audioContext.createGain();
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    if (endFrequency > 0 && endFrequency !== frequency) {
      oscillator.frequency.exponentialRampToValueAtTime(endFrequency, startAt + duration);
    }
    envelope.gain.setValueAtTime(0.0001, startAt);
    const attack = Math.min(attackTime || 0.015, duration / 4);
    envelope.gain.linearRampToValueAtTime(volume, startAt + attack);
    if (releaseTime) {
      const release = Math.min(releaseTime, duration - attack);
      envelope.gain.setValueAtTime(volume, startAt + duration - release);
      envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    } else {
      envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    }
    oscillator.connect(envelope);
    envelope.connect(output);
    activeAudioVoices++;
    oscillator.onended = () => { activeAudioVoices = Math.max(0, activeAudioVoices - 1); };
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.01);
  }

  const soundProfiles = {
    button: { cooldown: 0.06, notes: [[620, 480, 0.055, 0.2, 'sine', 0]] },
    walk: { cooldown: 0.26, notes: [[125, 82, 0.065, 0.24, 'triangle', 0]] },
    mapping: { cooldown: 0.18, notes: [[520, 730, 0.16, 0.22, 'sine', 0]] },
    safe: { cooldown: 0.65, notes: [[440, 590, 0.18, 0.2, 'sine', 0]] },
    danger: { cooldown: 0.45, notes: [[310, 205, 0.2, 0.24, 'triangle', 0]] },
    trap: { cooldown: 0.5, notes: [[170, 58, 0.34, 0.34, 'sine', 0], [115, 72, 0.2, 0.18, 'triangle', 0.045]] },
    collapse: { cooldown: 0.35, notes: [[105, 42, 0.4, 0.3, 'sine', 0]] },
    hazardWarning: { cooldown: 0.8, notes: [[540, 420, 0.13, 0.18, 'sine', 0]] },
    complete: { cooldown: 0.5, notes: [[392, 392, 0.24, 0.19, 'sine', 0], [523, 523, 0.24, 0.2, 'sine', 0.14], [659, 659, 0.3, 0.22, 'sine', 0.28]] },
    victory: { cooldown: 1.2, notes: [[523, 523, 0.24, 0.2, 'sine', 0], [659, 659, 0.24, 0.22, 'sine', 0.14], [784, 784, 0.28, 0.24, 'sine', 0.28], [988, 988, 0.42, 0.26, 'sine', 0.42]] },
    gameOver: { cooldown: 1, notes: [[330, 330, 0.22, 0.22, 'triangle', 0], [247, 247, 0.25, 0.2, 'triangle', 0.18], [165, 165, 0.42, 0.18, 'triangle', 0.38]] }
  };

  function playSoundEffect(name) {
    if (!soundEffectsEnabled || !audioContext || !effectsGain || audioContext.state !== 'running') return;
    const profile = soundProfiles[name];
    if (!profile) return;
    const now = audioContext.currentTime;
    const lastPlayed = lastSoundTimes[name] === undefined ? -Infinity : lastSoundTimes[name];
    if (now - lastPlayed < profile.cooldown) return;
    lastSoundTimes[name] = now;
    profile.notes.forEach(([frequency, endFrequency, duration, volume, waveform, delay]) => {
      scheduleTone(frequency, endFrequency, duration, volume, waveform, effectsGain, delay);
    });
  }

  const ambientMelody = [
    440, 523.25, 659.25, 587.33,
    392, 440, 523.25, 493.88,
    349.23, 440, 523.25, 440,
    329.63, 415.3, 493.88, 659.25
  ];
  const ambientChords = [
    [110, 130.81],
    [87.31, 110],
    [130.81, 164.81],
    [82.41, 103.83]
  ];

  function stopMusicLoop() {
    if (musicTimer !== null) {
      window.clearTimeout(musicTimer);
      musicTimer = null;
    }
  }

  function startMusicLoop() {
    if (!musicEnabled || !audioContext || audioContext.state !== 'running' ||
        Number(document.getElementById('music-volume').value) === 0 || musicTimer !== null) return;

    const step = musicNoteIndex;
    const frequency = ambientMelody[step];
    scheduleTone(frequency, frequency * 1.004, 0.46, 0.41, 'triangle', musicGain, 0, 0.02, 0.2);
    if (step % 4 === 0) {
      const [bass, harmony] = ambientChords[Math.floor(step / 4) % ambientChords.length];
      scheduleTone(bass, bass, 2.45, 0.15, 'sine', musicGain, 0, 0.28, 0.68);
      scheduleTone(harmony, harmony, 2.45, 0.11, 'sine', musicGain, 0, 0.34, 0.72);
    }
    musicNoteIndex = (musicNoteIndex + 1) % ambientMelody.length;
    musicTimer = window.setTimeout(() => {
      musicTimer = null;
      startMusicLoop();
    }, 620);
  }

  function setMusicEnabled(enabled) {
    musicEnabled = enabled;
    writeStoredValue('ruinsMappingMusicEnabled', String(enabled));
    if (enabled) initializeAudio();
    else {
      stopMusicLoop();
      updateAudioLevels();
    }
  }

  function setSoundEffectsEnabled(enabled) {
    soundEffectsEnabled = enabled;
    writeStoredValue('ruinsMappingEffectsEnabled', String(enabled));
    if (enabled) initializeAudio();
    else updateAudioLevels();
  }

  function updateTouchControls() {
    touchControlsToggle.checked = touchControlsEnabled;
    document.body.classList.toggle('touch-controls-enabled', touchControlsEnabled);
    const controlsVisible = touchControlsEnabled && gameStarted && !isPaused &&
      !levelComplete && tutorialPanel.classList.contains('hidden');
    touchControls.classList.toggle('hidden', !controlsVisible);
  }

  function updateDifficultyMenuLabel() {
    if (menuSubtitle) {
      menuSubtitle.textContent =
        `LEVEL 1 · THE BROKEN FLOOR · ${DIFFICULTY_PRESETS[difficultyMode].label}`;
    }
  }

  function applySettingsToUI() {
    musicVolumeControl.value = String(musicVolume);
    effectsVolumeControl.value = String(effectsVolume);
    musicToggle.checked = musicEnabled;
    soundToggle.checked = soundEffectsEnabled;
    difficultySelect.value = difficultyMode;
    touchControlsToggle.checked = touchControlsEnabled;
    updateTouchControls();
    updateDifficultyMenuLabel();
    updateAudioLevels();
  }

  function updateCollapsingTiles(dt) {
    const pCol = Math.floor(player.x / TILE_SIZE);
    const pRow = Math.floor(player.y / TILE_SIZE);
    const currentMap = levelsData[currentLevelIndex].map;
    if (currentMap[pRow][pCol] === 8 && collapseStatesGrid[pRow][pCol] === 0) {
      collapseStatesGrid[pRow][pCol] = 1;
      collapseTimersGrid[pRow][pCol] = currentLevelIndex === COLLAPSE_LEVEL_INDEX ||
        currentLevelIndex === HAZARD_STORM_LEVEL_INDEX ||
        currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX
        ? COLLAPSE_TILE_DELAY_SECONDS
        : DEFAULT_COLLAPSE_TILE_DELAY_SECONDS;
      mappedStatusGrid[pRow][pCol] = 2;
      triggerWarning(currentLevelIndex === COLLAPSE_LEVEL_INDEX ||
        currentLevelIndex === HAZARD_STORM_LEVEL_INDEX ||
        currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX
        ? `FLOOR CRACKING! ${COLLAPSE_TILE_DELAY_SECONDS.toFixed(1)}s TO FALL`
        : "CRACKING FLOOR! MOVE NOW!");
    }

    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (collapseStatesGrid[row][col] !== 1) continue;
        collapseTimersGrid[row][col] -= dt;
        if (collapseTimersGrid[row][col] > 0) continue;

        collapseStatesGrid[row][col] = 2;
        collapseEffects.push({ row, col, timer: 0.8 });
        spawnParticleBurst(col * TILE_SIZE + TILE_SIZE / 2, row * TILE_SIZE + TILE_SIZE / 2, '#c1a17f', 14, 58);
        screenShake = 12;
        playSoundEffect('collapse');
        triggerWarning("FLOOR COLLAPSED!");
        if (pRow === row && pCol === col) {
          playerHealth = Math.max(0, playerHealth - 1);
          playerScore = Math.max(0, playerScore - 150);
          player.x = SPAWN_X;
          player.y = SPAWN_Y;
          triggerWarning("FLOOR COLLAPSED! HEALTH -1");
          if (playerHealth === 0) showGameOver();
        }
      }
    }

    collapseEffects = collapseEffects.filter(effect => {
      effect.timer -= dt;
      return effect.timer > 0;
    });
  }

  function isSolidTile(row, col) {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return true;
    const tile = levelsData[currentLevelIndex].map[row][col];
    return tile === 0 || tile === 4 ||
      (tile === 10 && mappedStatusGrid[row][col] === 0) ||
      (tile === 13 && isPressurePuzzleLevel() && !pressureDoorOpen) ||
      (tile === 8 && collapseStatesGrid[row][col] === 2);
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
    if (isDangerousTileType(tile) && activatedTrapsGrid[pRow][pCol] === 0) {
      mappedStatusGrid[pRow][pCol] = 2;
      activatedTrapsGrid[pRow][pCol] = 1;
      mappingAnimations[pRow][pCol] = 1.0;
      trapAnimationGrid[pRow][pCol] = 0.65;
      spawnParticleBurst(player.x, player.y, '#ff805d', 12, 54);
      playSoundEffect('trap');
      screenShake = 15;
      playerHealth = Math.max(0, playerHealth - 1);
      playerScore = Math.max(0, playerScore - 150);
      triggerWarning(isSpikeTrap(tile) ? "SPIKE TRAP SPRUNG! HEALTH -1" : "TRAP TRIGGERED! HEALTH -1");
      if (playerHealth === 0) showGameOver();
    }
  }

  function getPressurePlateIndex(row, col) {
    return getActivePressurePlates().findIndex(plate => plate.row === row && plate.col === col);
  }

  function isPressureSwitchReady() {
    return pressurePuzzleClueMapped &&
      pressurePlatesMapped.every(Boolean) &&
      pressurePlatesActivated.every(Boolean);
  }

  function updatePressurePuzzleTiles(row, col) {
    if (!isPressurePuzzleLevel()) return;
    const plateIndex = getPressurePlateIndex(row, col);
    if (plateIndex !== -1 && !pressurePlatesActivated[plateIndex]) {
      pressurePlatesActivated[plateIndex] = true;
      spawnParticleBurst(col * TILE_SIZE + TILE_SIZE / 2, row * TILE_SIZE + TILE_SIZE / 2, '#d6c092', 8, 34);
      const pressedCount = pressurePlatesActivated.filter(Boolean).length;
      triggerWarning(`PRESSURE PLATE ${plateIndex + 1} PRESSED (${pressedCount}/2)`);
    }

    if (levelsData[currentLevelIndex].map[row][col] !== 15 || pressureHazardTriggered) return;
    pressureHazardTriggered = true;
    pressureHazardAnimation = 0.8;
    activatedTrapsGrid[row][col] = 1;
    spawnParticleBurst(col * TILE_SIZE + TILE_SIZE / 2, row * TILE_SIZE + TILE_SIZE / 2, '#ff805d', 14, 58);
    screenShake = 12;
    playerHealth = Math.max(0, playerHealth - 1);
    playerScore = Math.max(0, playerScore - 180);
    playSoundEffect('trap');
    triggerWarning("BOMB TRAP TRIGGERED! HEALTH -1");
    if (playerHealth === 0) showGameOver();
  }

  function interactWithPressureSwitch() {
    if (!isPressurePuzzleLevel()) return;
    const row = Math.floor(player.y / TILE_SIZE);
    const col = Math.floor(player.x / TILE_SIZE);
    const pressureSwitch = getActivePressureSwitch();
    const pressureDoor = getActivePressureDoor();
    if (Math.hypot(row - pressureSwitch.row, col - pressureSwitch.col) > 1.5) return;
    if (pressureDoorOpen) {
      triggerWarning("THE EAST DOOR IS ALREADY OPEN");
      return;
    }
    if (!pressurePuzzleClueMapped) {
      triggerWarning("MAP THE RUNE CLUE BEFORE USING THE SWITCH");
      return;
    }
    if (!pressurePlatesMapped.every(Boolean)) {
      triggerWarning("MAP BOTH PRESSURE PLATES FIRST");
      return;
    }
    if (!pressurePlatesActivated.every(Boolean)) {
      triggerWarning("SWITCH UNPOWERED - PRESS BOTH PLATES");
      return;
    }

    pressureSwitchActivated = true;
    pressureDoorOpen = true;
    pressureDoorOpening = 0.8;
    spawnParticleBurst(
      pressureSwitch.col * TILE_SIZE + TILE_SIZE / 2,
      pressureSwitch.row * TILE_SIZE + TILE_SIZE / 2,
      '#c9b2f6',
      18,
      46
    );
    mappingAnimations[pressureDoor.row][pressureDoor.col] = 1;
    mappedStatusGrid[pressureDoor.row][pressureDoor.col] = 1;
    screenShake = 5;
    triggerWarning(currentLevelIndex === HAZARD_STORM_LEVEL_INDEX
      ? "STORM SWITCH ONLINE - GATE OPEN"
      : currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX
        ? "TEMPLE SEAL BROKEN - FINAL GATE OPEN"
        : "SWITCH ACTIVATED - EAST DOOR OPEN");
  }

  function updateMovingHazards(dt) {
    if (currentLevelIndex !== 4 &&
        currentLevelIndex !== HAZARD_STORM_LEVEL_INDEX &&
        currentLevelIndex !== FINAL_ESCAPE_LEVEL_INDEX) return;
    movingHazardCooldown = Math.max(0, movingHazardCooldown - dt);

    movingHazards.forEach(hazard => {
      hazard.secondsUntilMove -= dt;
      hazard.animationRemaining = Math.max(0, hazard.animationRemaining - dt);
      if (hazard.secondsUntilMove <= 0) {
        hazard.previousPosition = hazard.route[hazard.routeIndex];
        hazard.routeIndex = (hazard.routeIndex + 1) % hazard.route.length;
        const destination = hazard.route[hazard.routeIndex];
        if (exploredGrid[destination.row][destination.col] === 1) {
          spawnParticleBurst(
            destination.col * TILE_SIZE + TILE_SIZE / 2,
            destination.row * TILE_SIZE + TILE_SIZE / 2,
            '#ff9a68',
            4,
            24
          );
        }
        hazard.secondsUntilMove += MOVING_HAZARD_STEP_SECONDS;
        hazard.warningShown = false;
        hazard.animationRemaining = MOVING_HAZARD_ANIMATION_SECONDS;
      }
      if (hazard.secondsUntilMove <= MOVING_HAZARD_WARNING_SECONDS && !hazard.warningShown) {
        hazard.warningShown = true;
        playSoundEffect('hazardWarning');
        triggerWarning("PATROL WARNING: HAZARD MOVES TO THE HIGHLIGHTED TILE");
      }
    });
  }

  function checkMovingHazardCollision() {
    if ((currentLevelIndex !== 4 &&
        currentLevelIndex !== HAZARD_STORM_LEVEL_INDEX &&
        currentLevelIndex !== FINAL_ESCAPE_LEVEL_INDEX) ||
        movingHazardCooldown > 0) return;
    const row = Math.floor(player.y / TILE_SIZE);
    const col = Math.floor(player.x / TILE_SIZE);
    const collision = movingHazards.some(hazard => {
      const position = hazard.route[hazard.routeIndex];
      return position.row === row && position.col === col;
    });
    if (!collision) return;

    movingHazardCooldown = 1.4;
    screenShake = 9;
    playerHealth = Math.max(0, playerHealth - 1);
    playerScore = Math.max(0, playerScore - 120);
    playSoundEffect('trap');
    triggerWarning("MOVING HAZARD HIT! MOVE TO A CLEAR TILE");
    if (playerHealth === 0) showGameOver();
  }

  function showGameOver() {
    playSoundEffect('gameOver');
    levelComplete = true;
    isPaused = true;
    updateTouchControls();
    finalEscapeActive = false;
    removeStoredValue(PROGRESS_STORAGE_KEY);
    refreshContinueButton();
    document.getElementById('completion-score-summary').classList.add('hidden');
    document.getElementById('final-victory-summary').classList.add('hidden');
    document.getElementById('complete-step').textContent = "EXPEDITION OVER";
    completeTitle.textContent = "Expedition Over";
    completeCopy.textContent = "Your health is depleted. Replay the level or return to the main menu.";
    continueLevel2Btn.classList.add('hidden');
    continueLevel3Btn.classList.add('hidden');
    continueLevel4Btn.classList.add('hidden');
    continueLevel5Btn.classList.add('hidden');
    continueLevel6Btn.classList.add('hidden');
    continueLevel7Btn.classList.add('hidden');
    continueLevel8Btn.classList.add('hidden');
    continueLevel9Btn.classList.add('hidden');
    continueLevel10Btn.classList.add('hidden');
    completePanel.classList.remove('hidden');
  }

  function getFinalRouteEfficiency() {
    const map = levelsData[FINAL_ESCAPE_LEVEL_INDEX].map;
    function tileDistance(start, destination) {
      const distances = Array.from({ length: ROWS }, () => Array(COLS).fill(-1));
      const queue = [start];
      distances[start.row][start.col] = 0;
      for (let index = 0; index < queue.length; index++) {
        const current = queue[index];
        if (current.row === destination.row && current.col === destination.col) {
          return distances[current.row][current.col];
        }
        for (const [row, col] of [
          [current.row - 1, current.col],
          [current.row + 1, current.col],
          [current.row, current.col - 1],
          [current.row, current.col + 1]
        ]) {
          if (row < 0 || row >= ROWS || col < 0 || col >= COLS ||
              distances[row][col] !== -1 || map[row][col] === 0 ||
              map[row][col] === 4 || map[row][col] === 9) continue;
          distances[row][col] = distances[current.row][current.col] + 1;
          queue.push({ row, col });
        }
      }
      return Infinity;
    }

    const [firstPlate, secondPlate] = FINAL_ESCAPE_PRESSURE_PLATES;
    const routeOne = tileDistance(FINAL_ESCAPE_START, firstPlate) +
      tileDistance(firstPlate, secondPlate) +
      tileDistance(secondPlate, FINAL_ESCAPE_SWITCH) +
      tileDistance(FINAL_ESCAPE_SWITCH, FINAL_ESCAPE_EXIT);
    const routeTwo = tileDistance(FINAL_ESCAPE_START, secondPlate) +
      tileDistance(secondPlate, firstPlate) +
      tileDistance(firstPlate, FINAL_ESCAPE_SWITCH) +
      tileDistance(FINAL_ESCAPE_SWITCH, FINAL_ESCAPE_EXIT);
    const shortestDistance = Math.min(routeOne, routeTwo);
    if (!Number.isFinite(shortestDistance) || totalTravelDistance <= 0) return 0;
    return Math.min(100, Math.round((shortestDistance * TILE_SIZE / totalTravelDistance) * 100));
  }

  function formatCompletionTime(seconds) {
    const wholeSeconds = Math.floor(seconds);
    const mins = String(Math.floor(wholeSeconds / 60)).padStart(2, '0');
    const secs = String(wholeSeconds % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  }

  function unlockFinalRewards() {
    level2Unlocked = true;
    level3Unlocked = true;
    level4Unlocked = true;
    level5Unlocked = true;
    level6Unlocked = true;
    level7Unlocked = true;
    level8Unlocked = true;
    level9Unlocked = true;
    level10Unlocked = true;
    for (let level = 2; level <= 10; level++) {
      writeStoredValue(`ruinsMappingLevel${level}Unlocked`, 'true');
    }
    writeStoredValue('ruinsMappingFinalRewardsUnlocked', 'true');
    writeStoredValue('ruinsMappingRewardEternalCartographer', 'true');
    writeStoredValue('ruinsMappingRewardTempleCrown', 'true');
    unlockAchievement('temple-escaped');
    updateLevelUnlockUI();
  }

  function showFinalVictory() {
    if (!finalEscapeStats) return;
    playSoundEffect('victory');
    document.getElementById('complete-step').textContent = "FINAL ESCAPE COMPLETE";
    completeTitle.textContent = "THE FINAL ESCAPE";
    completeCopy.textContent = "Congratulations, explorer! You escaped the ancient temple and completed the expedition.";
    document.getElementById('final-total-score').textContent = finalEscapeStats.totalScore;
    document.getElementById('final-completion-time').textContent = finalEscapeStats.completionTime;
    document.getElementById('final-mapping-percent').textContent = `${finalEscapeStats.mappingPercent}%`;
    document.getElementById('final-route-efficiency').textContent = `${finalEscapeStats.routeEfficiency}%`;
    document.getElementById('final-stars-earned').textContent =
      `${'★'.repeat(finalEscapeStats.stars)}${'☆'.repeat(3 - finalEscapeStats.stars)} (${finalEscapeStats.stars}/3)`;
    document.getElementById('final-victory-summary').classList.remove('hidden');
    continueLevel2Btn.classList.add('hidden');
    continueLevel3Btn.classList.add('hidden');
    continueLevel4Btn.classList.add('hidden');
    continueLevel5Btn.classList.add('hidden');
    continueLevel6Btn.classList.add('hidden');
    continueLevel7Btn.classList.add('hidden');
    continueLevel8Btn.classList.add('hidden');
    continueLevel9Btn.classList.add('hidden');
    continueLevel10Btn.classList.add('hidden');
    completePanel.classList.remove('hidden');
  }

  function drawFinalEscapeSequence() {
    const progress = Math.min(1, finalEscapeElapsed / FINAL_ESCAPE_SEQUENCE_SECONDS);
    const exitX = FINAL_ESCAPE_EXIT.col * TILE_SIZE + TILE_SIZE / 2;
    const exitY = FINAL_ESCAPE_EXIT.row * TILE_SIZE + TILE_SIZE / 2;
    ctx.save();
    const shake = (1 - progress) * 5;
    ctx.translate(Math.sin(time * 42) * shake, Math.cos(time * 37) * shake);
    ctx.fillStyle = `rgba(9, 6, 3, ${0.08 + progress * 0.38})`;
    ctx.fillRect(-10, -10, WIDTH + 20, HEIGHT + 20);

    const portalRadius = 30 + progress * 270;
    const portal = ctx.createRadialGradient(exitX, exitY, 8, exitX, exitY, portalRadius);
    portal.addColorStop(0, `rgba(255, 242, 190, ${0.9 - progress * 0.25})`);
    portal.addColorStop(0.35, `rgba(242, 184, 90, ${0.72 - progress * 0.3})`);
    portal.addColorStop(1, 'rgba(242, 184, 90, 0)');
    ctx.fillStyle = portal;
    ctx.beginPath();
    ctx.arc(exitX, exitY, portalRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(248, 198, 112, ${(1 - progress) * 0.7})`;
    ctx.lineWidth = 3;
    for (let ray = 0; ray < 12; ray++) {
      const angle = ray * Math.PI / 6 + time * 0.25;
      ctx.beginPath();
      ctx.moveTo(exitX + Math.cos(angle) * 28, exitY + Math.sin(angle) * 28);
      ctx.lineTo(exitX + Math.cos(angle) * (80 + progress * 500), exitY + Math.sin(angle) * (80 + progress * 500));
      ctx.stroke();
    }

    const message = progress < 0.3 ? "THE TEMPLE SHUDDERS" :
      progress < 0.68 ? "THE FINAL GATE IS OPEN" : "RUN, EXPLORER!";
    ctx.textAlign = 'center';
    ctx.font = '700 30px Cinzel, Georgia, serif';
    ctx.fillStyle = `rgba(255, 225, 160, ${Math.min(1, 0.45 + progress)})`;
    ctx.shadowColor = '#e2a853';
    ctx.shadowBlur = 22;
    ctx.fillText(message, WIDTH / 2, HEIGHT / 2 - 20);
    ctx.shadowBlur = 0;
    ctx.font = '600 13px Inter, sans-serif';
    ctx.fillStyle = 'rgba(245, 232, 204, 0.9)';
    ctx.fillText("ESCAPING THE ANCIENT TEMPLE", WIDTH / 2, HEIGHT / 2 + 14);
    ctx.restore();
  }

  function completeLevel() {
    if (levelComplete) return;
    document.getElementById('final-victory-summary').classList.add('hidden');
    const stats = getHUDStats();
    const result = calculateLevelScore(stats);
    playerScore = result.totalScore;
    expeditionScore += playerScore;
    const record = saveLevelRecord(currentLevelIndex, result);
    renderCompletionSummary(result, record);
    unlockAchievement('first-escape');
    if (stats.totalWalkable > 0 && stats.exploredWalkable === stats.totalWalkable) {
      unlockAchievement('cartographer');
    }
    if (playerHealth === maxPlayerHealth) unlockAchievement('steady-hand');
    if (result.optionalRewardFound) unlockAchievement('lantern-bearer');
    removeStoredValue(PROGRESS_STORAGE_KEY);
    refreshContinueButton();
    if (currentLevelIndex === 0 && !level2Unlocked) {
      level2Unlocked = true;
      writeStoredValue('ruinsMappingLevel2Unlocked', 'true');
      updateLevelUnlockUI();
    }
    if (currentLevelIndex === 1 && !level3Unlocked) {
      level3Unlocked = true;
      writeStoredValue('ruinsMappingLevel3Unlocked', 'true');
      updateLevelUnlockUI();
    }
    if (currentLevelIndex === 2 && !level4Unlocked) {
      level4Unlocked = true;
      writeStoredValue('ruinsMappingLevel4Unlocked', 'true');
      updateLevelUnlockUI();
    }
    if (currentLevelIndex === 3 && !level5Unlocked) {
      level5Unlocked = true;
      writeStoredValue('ruinsMappingLevel5Unlocked', 'true');
      updateLevelUnlockUI();
    }
    if (currentLevelIndex === 4 && !level6Unlocked) {
      level6Unlocked = true;
      writeStoredValue('ruinsMappingLevel6Unlocked', 'true');
      updateLevelUnlockUI();
    }
    if (currentLevelIndex === 5 && !level7Unlocked) {
      level7Unlocked = true;
      writeStoredValue('ruinsMappingLevel7Unlocked', 'true');
      updateLevelUnlockUI();
    }
    if (currentLevelIndex === 6 && !level8Unlocked) {
      level8Unlocked = true;
      writeStoredValue('ruinsMappingLevel8Unlocked', 'true');
      updateLevelUnlockUI();
    }
    if (currentLevelIndex === COLLAPSE_LEVEL_INDEX && !level9Unlocked) {
      level9Unlocked = true;
      writeStoredValue('ruinsMappingLevel9Unlocked', 'true');
      updateLevelUnlockUI();
    }
    if (currentLevelIndex === HAZARD_STORM_LEVEL_INDEX && !level10Unlocked) {
      level10Unlocked = true;
      writeStoredValue('ruinsMappingLevel10Unlocked', 'true');
      updateLevelUnlockUI();
    }
    if (currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX) {
      unlockFinalRewards();
      const bestStars = Math.max(Number(readStoredValue('ruinsMappingFinalStars')) || 0, result.stars);
      writeStoredValue('ruinsMappingFinalStars', String(bestStars));
      finalEscapeStats = {
        totalScore: expeditionScore,
        completionTime: formatCompletionTime(levelTimer),
        mappingPercent: stats.percent,
        routeEfficiency: result.routeEfficiency,
        stars: result.stars
      };
      finalEscapeActive = true;
      finalEscapeElapsed = 0;
      triggerVictoryEffect();
      playSoundEffect('complete');
      levelComplete = true;
      isPaused = true;
      updateTouchControls();
      screenShake = 0;
      document.getElementById('final-victory-summary').classList.add('hidden');
      return;
    }
    levelComplete = true;
    isPaused = true;
    updateTouchControls();
    playSoundEffect('complete');
    document.getElementById('complete-step').textContent = "EXPEDITION COMPLETE";
    completeTitle.textContent = levelsData[currentLevelIndex].name;
    completeCopy.textContent = currentLevelIndex === 0
      ? "Level 2 is unlocked. Continue your expedition in the Sunken Atrium."
      : currentLevelIndex === 1
        ? "Level 3 is unlocked. Enter Hidden Traps and map a safe route to the exit."
        : currentLevelIndex === 2
          ? "Level 4 is unlocked. Enter the Lost Maze and find the distant exit."
          : currentLevelIndex === 3
            ? "Level 5 is unlocked. Learn the patrol patterns and adapt your route through Moving Danger."
            : currentLevelIndex === 4
              ? "Level 6 is unlocked. Enter Dark Ruins, map beyond your light, and search for the optional lantern."
              : currentLevelIndex === 5
                ? "Level 7 is unlocked. Map the runes, press both plates, and use the switch to open the route."
                : currentLevelIndex === 6
                  ? "Level 8 is unlocked. Cross the collapsing causeways, watch the countdowns, and reach the exit."
                  : currentLevelIndex === COLLAPSE_LEVEL_INDEX
                    ? "Level 9 is unlocked. Combine your mapping skills to survive the Hazard Storm."
                    : currentLevelIndex === HAZARD_STORM_LEVEL_INDEX
                      ? "Level 10 is unlocked. Enter the ancient temple for the Final Escape."
                      : "You survived the Hazard Storm. Well done, explorer!";
    continueLevel2Btn.classList.toggle('hidden', currentLevelIndex !== 0);
    continueLevel3Btn.classList.toggle('hidden', currentLevelIndex !== 1);
    continueLevel4Btn.classList.toggle('hidden', currentLevelIndex !== 2);
    continueLevel5Btn.classList.toggle('hidden', currentLevelIndex !== 3);
    continueLevel6Btn.classList.toggle('hidden', currentLevelIndex !== 4);
    continueLevel7Btn.classList.toggle('hidden', currentLevelIndex !== 5);
    continueLevel8Btn.classList.toggle('hidden', currentLevelIndex !== 6);
    continueLevel9Btn.classList.toggle('hidden', currentLevelIndex !== COLLAPSE_LEVEL_INDEX);
    continueLevel10Btn.classList.toggle('hidden', currentLevelIndex !== HAZARD_STORM_LEVEL_INDEX);
    triggerVictoryEffect();
    completePanel.classList.remove('hidden');
  }

  function updatePlayer(dt) {
    if (!gameStarted || isPaused || levelComplete) return;
    if (warningTimer > 0) warningTimer -= dt;
    pressureDoorOpening = Math.max(0, pressureDoorOpening - dt);
    pressureHazardAnimation = Math.max(0, pressureHazardAnimation - dt);
    levelTimer += dt;
    progressSaveTimer += dt;
    if (progressSaveTimer >= 3) {
      saveProgress();
      progressSaveTimer = 0;
    }

    player.dx = 0; player.dy = 0; player.isMoving = false;
    let moved = false;
    let inputX = 0;
    let inputY = 0;
    if (keys['w'] || keys['arrowup']) { inputY -= 1; player.facing = 'UP'; moved = true; }
    if (keys['s'] || keys['arrowdown']) { inputY += 1; player.facing = 'DOWN'; moved = true; }
    if (keys['a'] || keys['arrowleft']) { inputX -= 1; player.facing = 'LEFT'; moved = true; }
    if (keys['d'] || keys['arrowright']) { inputX += 1; player.facing = 'RIGHT'; moved = true; }

    if (moved) {
      const inputLength = Math.hypot(inputX, inputY);
      player.dx = inputX / inputLength * player.speed;
      player.dy = inputY / inputLength * player.speed;
      player.isMoving = true;
      let prevX = player.x, prevY = player.y;
      const stepX = player.dx * dt;
      const stepY = player.dy * dt;
      if (!checkPlayerCollision(player.x + stepX, player.y)) player.x += stepX;
      if (!checkPlayerCollision(player.x, player.y + stepY)) player.y += stepY;
      const distanceMoved = Math.hypot(player.x - prevX, player.y - prevY);
      player.isMoving = distanceMoved > 0;
      if (distanceMoved > 0) {
        playSoundEffect('walk');
        totalTravelDistance += distanceMoved;
        const audioRow = Math.floor(player.y / TILE_SIZE);
        const audioCol = Math.floor(player.x / TILE_SIZE);
        if (audioRow !== Math.floor(prevY / TILE_SIZE) ||
            audioCol !== Math.floor(prevX / TILE_SIZE)) moveCount++;
        if (audioRow !== lastAudioTileRow || audioCol !== lastAudioTileCol) {
          lastAudioTileRow = audioRow;
          lastAudioTileCol = audioCol;
          const enteredTile = levelsData[currentLevelIndex].map[audioRow][audioCol];
          if (enteredTile === 1 || enteredTile === 2) playSoundEffect('safe');
        }
      }
    }

    checkTrapActivation();
    if (levelComplete) return;
    updateMovingHazards(dt);
    checkMovingHazardCollision();
    if (levelComplete) return;
    updateCollapsingTiles(dt);
    if (levelComplete) return;

    const pCol = Math.floor(player.x / TILE_SIZE);
    const pRow = Math.floor(player.y / TILE_SIZE);
    updatePressurePuzzleTiles(pRow, pCol);
    if (levelComplete) return;
    if (currentLevelIndex === 5 && levelsData[currentLevelIndex].map[pRow][pCol] === 11 &&
        !darkRuinsLanternCollected) {
      darkRuinsLanternCollected = true;
      player.visionRadius = DARK_RUINS_LANTERN_VISION_RADIUS;
      spawnParticleBurst(player.x, player.y, '#ffcf83', 18, 48);
      levelsData[currentLevelIndex].map[pRow][pCol] = 1;
      triggerWarning("ANCIENT LANTERN FOUND - LIGHT RADIUS INCREASED");
    }
    if (levelsData[currentLevelIndex].map[pRow][pCol] === 10 && mappedStatusGrid[pRow][pCol] === 0) {
      inspectAndMapTile(pRow, pCol);
    }
    if (levelsData[currentLevelIndex].map[pRow][pCol] === 3) {
      completeLevel();
      return;
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (Math.sqrt((c - pCol) ** 2 + (r - pRow) ** 2) <= player.visionRadius) {
          exploreTile(r, c, true);
        }
      }
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (mappingAnimations[r][c] > 0) {
          mappingAnimations[r][c] -= 0.03;
          if (mappingAnimations[r][c] < 0) mappingAnimations[r][c] = 0;
        }
        if (trapAnimationGrid[r][c] > 0) {
          trapAnimationGrid[r][c] = Math.max(0, trapAnimationGrid[r][c] - dt);
        }
      }
    }
  }

  function getHUDStats() {
    let totalWalkable = 0, exploredWalkable = 0, dangersDiscovered = 0, totalDangers = 0;
    let totalCollapseTiles = 0, collapsedTiles = 0, activeCollapseSeconds = Infinity;
    let totalSpikeTraps = 0, mappedSpikeTraps = 0;
    let totalSafeTiles = 0, mappedSafeTiles = 0;
    const map = levelsData[currentLevelIndex].map;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const tile = map[r][c];
        if (tile !== 0 && tile !== 4) {
          totalWalkable++;
          if (exploredGrid[r][c] === 1) exploredWalkable++;
        }
        if (isRiskyTileType(tile)) {
          totalDangers++;
          if (mappedStatusGrid[r][c] === 2) dangersDiscovered++;
        }
        if (tile !== 0 && tile !== 4 && !isRiskyTileType(tile)) {
          totalSafeTiles++;
          if (mappedStatusGrid[r][c] === 1) mappedSafeTiles++;
        }
        if (tile === 8) {
          totalCollapseTiles++;
          if (collapseStatesGrid[r][c] === 2) collapsedTiles++;
          if (collapseStatesGrid[r][c] === 1) {
            activeCollapseSeconds = Math.min(activeCollapseSeconds, collapseTimersGrid[r][c]);
          }
        }
        if (isSpikeTrap(tile)) {
          totalSpikeTraps++;
          if (mappedStatusGrid[r][c] === 2 || activatedTrapsGrid[r][c] === 1) mappedSpikeTraps++;
        }
      }
    }
    const percent = totalWalkable > 0 ? Math.round((exploredWalkable / totalWalkable) * 100) : 0;
    const safeMappingPercent = totalSafeTiles > 0
      ? Math.round((mappedSafeTiles / totalSafeTiles) * 100)
      : 0;
    return {
      percent,
      exploredWalkable,
      totalWalkable,
      safeMappingPercent,
      mappedSafeTiles,
      totalSafeTiles,
      dangersDiscovered,
      totalDangers,
      totalCollapseTiles,
      collapsedTiles,
      activeCollapseSeconds,
      totalSpikeTraps,
      mappedSpikeTraps
    };
  }

  const LEVEL_SCORE_POINTS = {
    completion: 300,
    safeMapping: 240,
    exploration: 200,
    route: 200,
    moves: 120,
    time: 120,
    health: 180,
    optionalReward: 100
  };

  function getOptimalRouteMoves() {
    const map = levelsData[currentLevelIndex].map;
    const start = { row: 2, col: 2 };
    let exit = null;
    for (let row = 0; row < ROWS && !exit; row++) {
      for (let col = 0; col < COLS; col++) {
        if (map[row][col] === 3) {
          exit = { row, col };
          break;
        }
      }
    }
    if (!exit) return Infinity;

    function distanceBetween(source, destination) {
      const distances = Array.from({ length: ROWS }, () => Array(COLS).fill(-1));
      const queue = [source];
      distances[source.row][source.col] = 0;
      for (let index = 0; index < queue.length; index++) {
        const current = queue[index];
        if (current.row === destination.row && current.col === destination.col) {
          return distances[current.row][current.col];
        }
        for (const [row, col] of [
          [current.row - 1, current.col],
          [current.row + 1, current.col],
          [current.row, current.col - 1],
          [current.row, current.col + 1]
        ]) {
          if (row < 0 || row >= ROWS || col < 0 || col >= COLS ||
              distances[row][col] !== -1 || map[row][col] === 0 || map[row][col] === 4 ||
              (map[row][col] === 8 && collapseStatesGrid[row][col] === 2)) continue;
          distances[row][col] = distances[current.row][current.col] + 1;
          queue.push({ row, col });
        }
      }
      return Infinity;
    }

    if (!isPressurePuzzleLevel()) return distanceBetween(start, exit);
    const [firstPlate, secondPlate] = getActivePressurePlates();
    const pressureSwitch = getActivePressureSwitch();
    const routeOne = distanceBetween(start, firstPlate) +
      distanceBetween(firstPlate, secondPlate) +
      distanceBetween(secondPlate, pressureSwitch) +
      distanceBetween(pressureSwitch, exit);
    const routeTwo = distanceBetween(start, secondPlate) +
      distanceBetween(secondPlate, firstPlate) +
      distanceBetween(firstPlate, pressureSwitch) +
      distanceBetween(pressureSwitch, exit);
    return Math.min(routeOne, routeTwo);
  }

  function getStarsForScore(pointsEarned, pointsAvailable) {
    const ratio = pointsAvailable > 0 ? pointsEarned / pointsAvailable : 0;
    return ratio >= 0.75 ? 3 : ratio >= 0.48 ? 2 : 1;
  }

  function calculateLevelScore(stats) {
    const optimalMoves = getOptimalRouteMoves();
    const routeEfficiency = currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX
      ? getFinalRouteEfficiency()
      : Number.isFinite(optimalMoves) && optimalMoves > 0
        ? Math.min(100, Math.round(
          (optimalMoves * TILE_SIZE / Math.max(optimalMoves * TILE_SIZE, totalTravelDistance)) * 100
        ))
        : 0;
    const parSeconds = Number.isFinite(optimalMoves)
      ? Math.max(45, optimalMoves * 1.5)
      : 90;
    const moveRatio = Number.isFinite(optimalMoves) && optimalMoves > 0
      ? Math.min(1, optimalMoves / Math.max(optimalMoves, moveCount))
      : 0;
    const bonuses = {
      completion: LEVEL_SCORE_POINTS.completion,
      safeMapping: Math.round(stats.safeMappingPercent * LEVEL_SCORE_POINTS.safeMapping / 100),
      exploration: Math.round(stats.percent * LEVEL_SCORE_POINTS.exploration / 100),
      route: Math.round(routeEfficiency * LEVEL_SCORE_POINTS.route / 100),
      moves: Math.round(moveRatio * LEVEL_SCORE_POINTS.moves),
      time: Math.round(Math.max(0, 1 - levelTimer / (parSeconds * 2)) * LEVEL_SCORE_POINTS.time),
      health: Math.round(playerHealth * (LEVEL_SCORE_POINTS.health / maxPlayerHealth)),
      optionalReward: darkRuinsLanternCollected ? LEVEL_SCORE_POINTS.optionalReward : 0
    };
    const awardedPoints = Object.values(bonuses).reduce((total, points) => total + points, 0);
    const pointsAvailable = LEVEL_SCORE_POINTS.completion +
      LEVEL_SCORE_POINTS.safeMapping +
      LEVEL_SCORE_POINTS.exploration +
      LEVEL_SCORE_POINTS.route +
      LEVEL_SCORE_POINTS.moves +
      LEVEL_SCORE_POINTS.time +
      LEVEL_SCORE_POINTS.health +
      (currentLevelIndex === 5 ? LEVEL_SCORE_POINTS.optionalReward : 0);
    return {
      bonuses,
      awardedPoints,
      totalScore: Math.max(0, playerScore) + awardedPoints,
      stars: getStarsForScore(awardedPoints, pointsAvailable),
      pointsAvailable,
      optimalMoves,
      routeEfficiency,
      parSeconds,
      moves: moveCount,
      time: levelTimer,
      health: playerHealth,
      maxHealth: maxPlayerHealth,
      explorationPercent: stats.percent,
      safeMappingPercent: stats.safeMappingPercent,
      mappedSafeTiles: stats.mappedSafeTiles,
      totalSafeTiles: stats.totalSafeTiles,
      optionalRewardFound: darkRuinsLanternCollected
    };
  }

  function saveLevelRecord(levelIndex, result) {
    const prefix = `ruinsMappingLevel${levelIndex + 1}`;
    try {
      function readNumber(suffix, fallback) {
        const stored = localStorage.getItem(`${prefix}${suffix}`);
        if (stored === null) return fallback;
        const value = Number(stored);
        return Number.isFinite(value) && value >= 0 ? value : fallback;
      }

      const record = {
        bestScore: Math.max(readNumber('BestScore', 0), result.totalScore),
        bestTime: Math.min(readNumber('BestTime', Infinity), result.time),
        bestStars: Math.max(readNumber('BestStars', 0), result.stars),
        runs: readNumber('Runs', 0) + 1,
        bestMapping: Math.max(readNumber('BestMapping', 0), result.explorationPercent),
        bestSafeMapping: Math.max(readNumber('BestSafeMapping', 0), result.safeMappingPercent),
        bestRouteEfficiency: Math.max(readNumber('BestRouteEfficiency', 0), result.routeEfficiency),
        bestMoves: Math.min(readNumber('BestMoves', Infinity), result.moves)
      };
      Object.keys(record).forEach(key => {
        const suffix = key.charAt(0).toUpperCase() + key.slice(1);
        localStorage.setItem(`${prefix}${suffix}`, String(record[key]));
      });
      return record;
    } catch (error) {
      console.warn('Could not save this level result; gameplay will continue.', error);
      return {
        bestScore: result.totalScore,
        bestTime: result.time,
        bestStars: result.stars,
        runs: 1,
        bestMapping: result.explorationPercent,
        bestSafeMapping: result.safeMappingPercent,
        bestRouteEfficiency: result.routeEfficiency,
        bestMoves: result.moves
      };
    }
  }

  function renderCompletionSummary(result, record) {
    document.getElementById('completion-score').textContent = result.totalScore.toLocaleString();
    const stars = document.getElementById('completion-stars');
    stars.textContent = `${'★'.repeat(result.stars)}${'☆'.repeat(3 - result.stars)}`;
    stars.setAttribute('aria-label', `${result.stars} out of 3 stars`);
    stars.classList.toggle('earned', result.stars > 0);
    document.getElementById('completion-best-score').textContent = record.bestScore.toLocaleString();
    const bestStars = document.getElementById('completion-best-stars');
    bestStars.textContent = `${'★'.repeat(record.bestStars)}${'☆'.repeat(3 - record.bestStars)}`;
    bestStars.setAttribute('aria-label', `${record.bestStars} out of 3 best stars`);
    document.getElementById('completion-best-time').textContent = formatCompletionTime(record.bestTime);
    document.getElementById('completion-runs').textContent = record.runs;
    document.getElementById('completion-exploration').textContent = `${result.explorationPercent}%`;
    document.getElementById('completion-safe-mapping').textContent =
      `${result.safeMappingPercent}% (${result.mappedSafeTiles}/${result.totalSafeTiles})`;
    document.getElementById('completion-route-efficiency').textContent = `${result.routeEfficiency}%`;
    document.getElementById('completion-moves').textContent = `${result.moves} / ${record.bestMoves}`;
    document.getElementById('completion-time-health').textContent =
      `${formatCompletionTime(result.time)} / ${result.health} of ${result.maxHealth} ❤`;
    document.getElementById('completion-reward').textContent =
      `+${result.awardedPoints.toLocaleString()} points · ${result.stars} star${result.stars === 1 ? '' : 's'}` +
      (result.optionalRewardFound ? ' · Ancient Lantern bonus +100' : '');
    document.querySelector('.score-rules').open = false;
    document.getElementById('completion-score-summary').classList.remove('hidden');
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
    document.getElementById('hud-difficulty').textContent = DIFFICULTY_PRESETS[activeDifficultyMode].label;
    document.getElementById('hud-timer').textContent = `${mins}:${secs}`;
    document.getElementById('hud-moves').textContent = moveCount;
    document.getElementById('hud-score').textContent = playerScore;
    document.getElementById('hud-health').textContent = '❤'.repeat(playerHealth) || '💀';
    document.getElementById('hud-mapped').textContent = `${stats.percent}%`;
    
    const statusEl = document.getElementById('hud-status');
    if (currentLevelIndex === 4) {
      statusEl.textContent = "PATROLS ACTIVE";
      statusEl.className = "hud-val danger";
    } else if (currentLevelIndex === 5) {
      statusEl.textContent = darkRuinsLanternCollected ? "LANTERN LIT" : "LIGHT LIMITED";
      statusEl.className = darkRuinsLanternCollected ? "hud-val secure" : "hud-val danger";
    } else if (currentLevelIndex === 6) {
      const pressedCount = pressurePlatesActivated.filter(Boolean).length;
      statusEl.textContent = pressureDoorOpen ? "DOOR OPEN" :
        isPressureSwitchReady() ? "SWITCH READY" : `PLATES ${pressedCount}/2`;
      statusEl.className = pressureDoorOpen || isPressureSwitchReady() ? "hud-val secure" : "hud-val danger";
    } else if (currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX) {
      statusEl.textContent = pressureDoorOpen ? "FINAL GATE OPEN" : "TEMPLE SEALED";
      statusEl.className = pressureDoorOpen ? "hud-val secure" : "hud-val danger";
    } else if (currentLevelIndex === COLLAPSE_LEVEL_INDEX) {
      statusEl.textContent = Number.isFinite(stats.activeCollapseSeconds)
        ? `FALLING IN ${Math.max(0, stats.activeCollapseSeconds).toFixed(1)}s`
        : `TILES DOWN ${stats.collapsedTiles}/${stats.totalCollapseTiles}`;
      statusEl.className = Number.isFinite(stats.activeCollapseSeconds) ? "hud-val danger" : "hud-val secure";
    } else if (currentLevelIndex === HAZARD_STORM_LEVEL_INDEX) {
      statusEl.textContent = pressureDoorOpen ? "GATE OPEN" : "STORM ACTIVE";
      statusEl.className = "hud-val danger";
    } else if (stats.dangersDiscovered > 0) {
      statusEl.textContent = "CAUTION: FLOOR RISKS";
      statusEl.className = "hud-val danger";
    } else {
      statusEl.textContent = "SECURE";
      statusEl.className = "hud-val secure";
    }

    if (currentLevelIndex === HAZARD_STORM_LEVEL_INDEX) {
      const nearestPatrol = movingHazards.reduce((nearest, hazard) =>
        !nearest || hazard.secondsUntilMove < nearest.secondsUntilMove ? hazard : nearest, null);
      let patrolWarning = "NO PATROL DATA";
      let patrolUrgent = false;
      if (nearestPatrol) {
        const current = nearestPatrol.route[nearestPatrol.routeIndex];
        const next = nearestPatrol.route[(nearestPatrol.routeIndex + 1) % nearestPatrol.route.length];
        const direction = next.row < current.row ? "NORTH" :
          next.row > current.row ? "SOUTH" :
            next.col < current.col ? "WEST" : "EAST";
        patrolWarning = `PATROL ${direction} IN ${Math.max(0, nearestPatrol.secondsUntilMove).toFixed(1)}s`;
        patrolUrgent = nearestPatrol.secondsUntilMove <= MOVING_HAZARD_WARNING_SECONDS;
      }
      const floorWarning = Number.isFinite(stats.activeCollapseSeconds)
        ? `FLOOR FALLING IN ${Math.max(0, stats.activeCollapseSeconds).toFixed(1)}s`
        : `FLOORS DOWN ${stats.collapsedTiles}/${stats.totalCollapseTiles}`;
      const plateCount = pressurePlatesActivated.filter(Boolean).length;
      stormWarningEl.textContent = [
        patrolWarning,
        floorWarning,
        `SPIKES MAPPED ${stats.mappedSpikeTraps}/${stats.totalSpikeTraps}`,
        `PLATES ${plateCount}/2`,
        pressureDoorOpen ? "GATE OPEN" : "GATE LOCKED",
        `HEALTH ${playerHealth}/3`
      ].join("  |  ");
      stormWarningEl.classList.remove('hidden');
      stormWarningEl.classList.toggle(
        'urgent',
        patrolUrgent || stats.activeCollapseSeconds <= 0.7 || playerHealth <= 1
      );
    } else {
      stormWarningEl.classList.add('hidden');
      stormWarningEl.classList.remove('urgent');
    }
  }

  function drawBackground() {
    const lostMaze = currentLevelIndex === 3;
    const darkRuins = currentLevelIndex === 5 || currentLevelIndex === HAZARD_STORM_LEVEL_INDEX;
    const collapseLevel = currentLevelIndex === COLLAPSE_LEVEL_INDEX;
    const finalEscape = currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX;
    const cavern = ctx.createRadialGradient(WIDTH * 0.52, HEIGHT * 0.38, 40, WIDTH * 0.5, HEIGHT * 0.5, HEIGHT);
    cavern.addColorStop(0, darkRuins ? '#29263d' : lostMaze ? '#4a3f51' : finalEscape ? '#66502f' : collapseLevel ? '#5b4335' : '#40594b');
    cavern.addColorStop(0.52, darkRuins ? '#11111e' : lostMaze ? '#211c2a' : finalEscape ? '#2b2114' : collapseLevel ? '#241811' : '#172b25');
    cavern.addColorStop(1, darkRuins ? '#03030a' : lostMaze ? '#09070d' : finalEscape ? '#080604' : collapseLevel ? '#080605' : '#070d0c');
    ctx.fillStyle = cavern;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.fillStyle = darkRuins
      ? 'rgba(142, 128, 181, 0.1)'
      : lostMaze ? 'rgba(151, 119, 164, 0.14)'
        : finalEscape ? 'rgba(218, 164, 83, 0.14)'
          : collapseLevel ? 'rgba(189, 121, 76, 0.12)' : 'rgba(95, 135, 104, 0.16)';
    for (let i = 0; i < 10; i++) {
      const x = (i * 127 + 31) % WIDTH;
      const y = (i * 83 + 17) % HEIGHT;
      ctx.beginPath();
      ctx.ellipse(x, y, 42 + (i % 3) * 12, 16 + (i % 4) * 5, i * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayer() {
    ctx.save();
    ctx.translate(player.x, player.y);
    const gait = player.isMoving ? Math.sin(player.animTimer * 1.5) : 0;
    const bounce = player.isMoving ? Math.abs(gait) * 1.5 : Math.sin(player.animTimer) * 0.65;
    const footSwing = gait * 3;
    const faceX = player.facing === 'LEFT' ? -3 : player.facing === 'RIGHT' ? 3 : 0;
    const faceY = player.facing === 'UP' ? -3 : player.facing === 'DOWN' ? 3 : 0;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, player.radius - 2, 10 - bounce, 5 - bounce * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#58432f';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, 5 + bounce);
    ctx.lineTo(-5 - footSwing, 11 + bounce);
    ctx.moveTo(4, 5 + bounce);
    ctx.lineTo(5 + footSwing, 11 + bounce);
    ctx.stroke();

    ctx.fillStyle = '#b99a64';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(-9, -10 - bounce, 18, 20, 4);
    else ctx.rect(-9, -10 - bounce, 18, 20);
    ctx.fill();
    ctx.strokeStyle = '#ffdf73'; ctx.lineWidth = 1; ctx.stroke();

    ctx.strokeStyle = '#806440';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-8, -5 - bounce);
    ctx.lineTo(-11 - gait * 2, 2 - bounce);
    ctx.moveTo(8, -5 - bounce);
    ctx.lineTo(11 + gait * 2, 2 - bounce);
    ctx.stroke();

    ctx.fillStyle = '#e5c37e';
    ctx.beginPath(); ctx.arc(0, -12 - bounce, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#30251b';
    ctx.beginPath();
    ctx.arc(faceX, -12 - bounce + faceY, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function isMovingHazardThreatAt(row, col) {
    return (currentLevelIndex === 4 ||
      currentLevelIndex === HAZARD_STORM_LEVEL_INDEX ||
      currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX) &&
      movingHazards.some(hazard => {
      const current = hazard.route[hazard.routeIndex];
      const next = hazard.route[(hazard.routeIndex + 1) % hazard.route.length];
      return (current.row === row && current.col === col) ||
        (hazard.secondsUntilMove <= MOVING_HAZARD_WARNING_SECONDS &&
          next.row === row && next.col === col);
    });
  }

  function drawPlannedRoute() {
    if (plannedRoute.length === 0) return;
    ctx.save();
    const status = evaluateRouteStatus();
    plannedRoute.forEach((pt) => {
      const x = pt.col * TILE_SIZE, y = pt.row * TILE_SIZE;
      if (collapseStatesGrid[pt.row][pt.col] === 2) return;
      const isDanger = mappedStatusGrid[pt.row][pt.col] === 2 ||
        activatedTrapsGrid[pt.row][pt.col] === 1 ||
        levelsData[currentLevelIndex].map[pt.row][pt.col] === 8 ||
        isMovingHazardThreatAt(pt.row, pt.col);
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

  function drawMovingHazards() {
    if (currentLevelIndex !== 4 &&
        currentLevelIndex !== HAZARD_STORM_LEVEL_INDEX &&
        currentLevelIndex !== FINAL_ESCAPE_LEVEL_INDEX) return;

    movingHazards.forEach(hazard => {
      const current = hazard.route[hazard.routeIndex];
      const next = hazard.route[(hazard.routeIndex + 1) % hazard.route.length];
      if (exploredGrid[current.row][current.col] === 1) {
        const progress = 1 - hazard.animationRemaining / MOVING_HAZARD_ANIMATION_SECONDS;
        const from = hazard.previousPosition;
        const centerX = (from.col + (current.col - from.col) * progress) * TILE_SIZE + TILE_SIZE / 2;
        const centerY = (from.row + (current.row - from.row) * progress) * TILE_SIZE + TILE_SIZE / 2;
        const pulse = 0.8 + Math.sin(time * 7) * 0.15;
        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.rotate(time * 2.4);
        ctx.fillStyle = `rgba(218, 61, 48, ${pulse})`;
        ctx.strokeStyle = '#ffb36b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        for (let spike = 0; spike < 4; spike++) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(-4, -10);
          ctx.lineTo(0, -19);
          ctx.lineTo(4, -10);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      if (hazard.secondsUntilMove <= MOVING_HAZARD_WARNING_SECONDS &&
          exploredGrid[next.row][next.col] === 1) {
        const warningPulse = 0.55 + Math.sin(time * 12) * 0.3;
        const x = next.col * TILE_SIZE;
        const y = next.row * TILE_SIZE;
        ctx.fillStyle = `rgba(255, 183, 74, ${warningPulse * 0.28})`;
        ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.strokeStyle = `rgba(255, 183, 74, ${warningPulse})`;
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6);
        ctx.fillStyle = '#ffe1a3';
        ctx.font = 'bold 14px Inter, sans-serif';
        ctx.fillText('!', x + 7, y + 17);
      }
    });
  }

  function drawDarkRuinsLight() {
    if (currentLevelIndex !== 5 && currentLevelIndex !== HAZARD_STORM_LEVEL_INDEX) return;
    const radius = player.visionRadius * TILE_SIZE;
    const flicker = 0.9 + Math.sin(time * 8) * 0.05 + Math.sin(time * 13) * 0.025;
    const light = ctx.createRadialGradient(player.x, player.y, 4, player.x, player.y, radius);
    light.addColorStop(0, `rgba(255, 190, 126, ${0.22 * flicker})`);
    light.addColorStop(0.55, `rgba(177, 139, 199, ${0.1 * flicker})`);
    light.addColorStop(1, 'rgba(75, 58, 112, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(player.x, player.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawGameArena() {
    ctx.save();
    if (screenShake > 0) {
      ctx.translate(
        Math.sin(time * 73) * screenShake * 0.35,
        Math.cos(time * 61) * screenShake * 0.28
      );
    }
    const darkRuins = currentLevelIndex === 5 || currentLevelIndex === HAZARD_STORM_LEVEL_INDEX;
    const collapseLevel = currentLevelIndex === COLLAPSE_LEVEL_INDEX;
    const finalEscape = currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX;
    ctx.fillStyle = darkRuins ? '#03030a' : finalEscape ? '#100b06' : collapseLevel ? '#100a08' : '#07100d';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const map = levelsData[currentLevelIndex].map;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const tile = map[r][c];
        const x = c * TILE_SIZE, y = r * TILE_SIZE;
        const isExplored = exploredGrid[r][c] === 1;
        const mapStatus = mappedStatusGrid[r][c];
        const animPulse = mappingAnimations[r][c];
        const collapseState = collapseStatesGrid[r][c];

        const distToPlayer = Math.sqrt((c - player.x / TILE_SIZE) ** 2 + (r - player.y / TILE_SIZE) ** 2);
        const inVision = distToPlayer <= player.visionRadius;

        if (!isExplored && (tile !== 3 || darkRuins)) {
          ctx.fillStyle = darkRuins ? '#020208' : '#050b09';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          continue;
        }

        if (tile === 8 && collapseState === 2) {
          ctx.fillStyle = '#18251f';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = '#030706';
          ctx.beginPath();
          ctx.ellipse(x + TILE_SIZE / 2, y + TILE_SIZE / 2, 15, 13, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#5b4336';
          ctx.lineWidth = 2;
          ctx.stroke();
          if (!inVision) {
            ctx.fillStyle = 'rgba(5, 7, 5, 0.55)';
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          }
          continue;
        }

        if (tile === 0 || (tile === 10 && mapStatus === 0)) {
          const lostMaze = currentLevelIndex === 3;
          ctx.fillStyle = darkRuins
            ? (inVision ? '#211f31' : '#0b0b16')
            : lostMaze
              ? (inVision ? '#292431' : '#17141d')
              : finalEscape
                ? (inVision ? '#392b1b' : '#1c150c')
                : collapseLevel
                ? (inVision ? '#34251d' : '#1c1410')
                : (inVision ? '#14211c' : '#0c1411');
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = darkRuins ? '#3d3852' : lostMaze ? '#484151' : finalEscape ? '#70552e' : collapseLevel ? '#4a3428' : '#1b3027';
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, TILE_SIZE, TILE_SIZE);
          if (finalEscape) {
            ctx.strokeStyle = 'rgba(230, 190, 119, 0.2)';
            ctx.strokeRect(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10);
            if ((r + c) % 4 === 0) {
              ctx.fillStyle = 'rgba(235, 190, 112, 0.35)';
              ctx.beginPath();
              ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, 2, 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (darkRuins) {
            ctx.strokeStyle = 'rgba(165, 151, 196, 0.14)';
            ctx.beginPath();
            ctx.moveTo(x + 4, y + 10);
            ctx.lineTo(x + TILE_SIZE - 4, y + 10);
            ctx.moveTo(x + 10, y + 11);
            ctx.lineTo(x + 10, y + TILE_SIZE - 4);
            ctx.stroke();
            if ((r + c) % 3 === 0) {
              ctx.fillStyle = 'rgba(203, 184, 137, 0.2)';
              ctx.fillRect(x + 27, y + 25, 3, 3);
            }
          } else if (lostMaze) {
            ctx.strokeStyle = 'rgba(177, 154, 185, 0.22)';
            ctx.beginPath();
            ctx.moveTo(x + 3, y + 13);
            ctx.lineTo(x + TILE_SIZE - 3, y + 13);
            ctx.moveTo(x + 11, y + 14);
            ctx.lineTo(x + 11, y + TILE_SIZE - 3);
            ctx.stroke();
            ctx.fillStyle = 'rgba(207, 183, 145, 0.28)';
            ctx.fillRect(x + 27, y + 25, 3, 3);
          }
        } else if (tile === 1 || tile === 2 || isDangerousTileType(tile)) {
          ctx.fillStyle = darkRuins
            ? (inVision ? ((r + c) % 2 === 0 ? '#302d42' : '#29263a') : '#100f1b')
            : currentLevelIndex === 3
              ? (inVision ? ((r + c) % 2 === 0 ? '#393541' : '#302d38') : '#211f27')
              : finalEscape
                ? (inVision ? ((r + c) % 2 === 0 ? '#55432b' : '#4a3924') : '#2a2014')
                : collapseLevel
                ? (inVision ? ((r + c) % 2 === 0 ? '#45342a' : '#3b2b22') : '#241a15')
                : (inVision ? ((r + c) % 2 === 0 ? '#263a30' : '#20332a') : '#18241e');
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = darkRuins
            ? 'rgba(174, 160, 205, 0.18)'
            : currentLevelIndex === 3
              ? 'rgba(180, 161, 185, 0.17)'
              : finalEscape ? 'rgba(238, 198, 123, 0.22)'
                : collapseLevel ? 'rgba(211, 157, 118, 0.2)' : 'rgba(131, 171, 137, 0.16)';
          ctx.strokeRect(x, y, TILE_SIZE, TILE_SIZE);
        } else if (tile === 12) {
          const plateIndex = getPressurePlateIndex(r, c);
          const pressed = plateIndex !== -1 && pressurePlatesActivated[plateIndex];
          ctx.fillStyle = pressed ? '#343b32' : '#2c2b33';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = pressed ? 'rgba(116, 211, 144, 0.22)' : 'rgba(225, 175, 94, 0.16)';
          ctx.fillRect(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10);
          ctx.strokeStyle = pressed ? '#8be0a4' : '#b99a64';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 6, y + 6, TILE_SIZE - 12, TILE_SIZE - 12);
          ctx.fillStyle = pressed ? '#b5f0c3' : '#e1c28a';
          ctx.font = 'bold 13px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(pressed ? 'PRESSED' : 'P', x + TILE_SIZE / 2, y + 24);
          ctx.textAlign = 'start';
        } else if (tile === 13) {
          ctx.fillStyle = pressureDoorOpen ? '#252434' : '#29232f';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = pressureDoorOpen ? '#8be0a4' : '#d27a67';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 4, y + 3, TILE_SIZE - 8, TILE_SIZE - 6);
          if (pressureDoorOpen) {
            const opening = Math.min(10, (1 - pressureDoorOpening / 0.8) * 10);
            ctx.fillStyle = '#655344';
            ctx.fillRect(x + 7 - opening, y + 5, 7, TILE_SIZE - 10);
            ctx.fillRect(x + TILE_SIZE - 14 + opening, y + 5, 7, TILE_SIZE - 10);
          } else {
            ctx.fillStyle = '#594857';
            ctx.fillRect(x + 9, y + 5, TILE_SIZE - 18, TILE_SIZE - 10);
            ctx.strokeStyle = '#e0b37b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x + 13, y + 7);
            ctx.lineTo(x + 13, y + TILE_SIZE - 7);
            ctx.moveTo(x + 20, y + 7);
            ctx.lineTo(x + 20, y + TILE_SIZE - 7);
            ctx.moveTo(x + 27, y + 7);
            ctx.lineTo(x + 27, y + TILE_SIZE - 7);
            ctx.stroke();
            ctx.fillStyle = '#f2c578';
            ctx.beginPath();
            ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (tile === 14) {
          const switchReady = isPressureSwitchReady();
          ctx.fillStyle = switchReady ? '#343b32' : '#292632';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = switchReady ? '#8be0a4' : '#d8ad71';
          ctx.beginPath();
          ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2 + 5, 9, Math.PI, 0);
          ctx.fill();
          ctx.strokeStyle = '#dfc28b';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(x + TILE_SIZE / 2, y + TILE_SIZE / 2 + 3);
          ctx.lineTo(x + TILE_SIZE / 2 + (pressureSwitchActivated ? 7 : -4), y + TILE_SIZE / 2 - 9);
          ctx.stroke();
        } else if (tile === 15) {
          ctx.fillStyle = inVision ? '#343039' : '#18141d';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          if (mapStatus === 2 || activatedTrapsGrid[r][c] === 1) {
            const pulse = pressureHazardAnimation > 0
              ? 0.65 + Math.sin(time * 22) * 0.25
              : 0.75;
            ctx.save();
            ctx.translate(x + TILE_SIZE / 2, y + TILE_SIZE / 2);
            ctx.fillStyle = `rgba(218, 73, 56, ${pulse})`;
            ctx.strokeStyle = '#f0bd83';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, 9, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(2, -8);
            ctx.lineTo(7, -13);
            ctx.stroke();
            if (pressureHazardAnimation > 0) {
              ctx.strokeStyle = `rgba(255, 180, 94, ${pulse})`;
              ctx.beginPath();
              ctx.arc(0, 0, 13 + (0.8 - pressureHazardAnimation) * 15, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.restore();
          }
        } else if (tile === 16) {
          ctx.fillStyle = '#302b3a';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = '#c8ad83';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 6, y + 6, TILE_SIZE - 12, TILE_SIZE - 12);
          ctx.fillStyle = '#e2c58d';
          ctx.font = 'bold 16px Cinzel, Georgia, serif';
          ctx.textAlign = 'center';
          ctx.fillText(pressurePuzzleClueMapped ? 'R' : '?', x + TILE_SIZE / 2, y + 25);
          ctx.textAlign = 'start';
          const runePulse = 0.45 + Math.sin(time * 2.8) * 0.18;
          ctx.strokeStyle = `rgba(185, 164, 237, ${runePulse})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, 13 + Math.sin(time * 2.8) * 2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = `rgba(224, 207, 255, ${runePulse})`;
          for (let mote = 0; mote < 3; mote++) {
            const angle = time * 1.4 + mote * Math.PI * 2 / 3;
            ctx.beginPath();
            ctx.arc(
              x + TILE_SIZE / 2 + Math.cos(angle) * 16,
              y + TILE_SIZE / 2 + Math.sin(angle) * 16,
              1.5,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
        } else if (tile === 11) {
          ctx.fillStyle = inVision ? '#2d293b' : '#151321';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          const flame = 0.75 + Math.sin(time * 9) * 0.18;
          const centerX = x + TILE_SIZE / 2;
          const centerY = y + TILE_SIZE / 2;
          const glow = ctx.createRadialGradient(centerX, centerY, 2, centerX, centerY, 20);
          glow.addColorStop(0, `rgba(255, 193, 110, ${0.7 * flame})`);
          glow.addColorStop(1, 'rgba(255, 145, 62, 0)');
          ctx.fillStyle = glow;
          ctx.fillRect(x - 5, y - 5, TILE_SIZE + 10, TILE_SIZE + 10);
          ctx.fillStyle = '#d6a86e';
          ctx.fillRect(centerX - 6, centerY - 5, 12, 12);
          ctx.fillStyle = '#ffe4a3';
          ctx.beginPath();
          ctx.ellipse(centerX, centerY - 8, 3, 5 + flame, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === 10) {
          ctx.fillStyle = inVision ? '#45404c' : '#302c36';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = '#a18caa';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6);
          ctx.fillStyle = 'rgba(193, 169, 208, 0.42)';
          ctx.beginPath();
          ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, 4 + Math.sin(time * 3) * 1.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === 8) {
          ctx.fillStyle = collapseLevel
            ? (inVision ? '#4a382c' : '#2c211a')
            : finalEscape
              ? (inVision ? '#6b4c29' : '#2e2112')
              : inVision ? '#343d32' : '#202a24';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          const crackPulse = collapseState === 1 ? 2 + Math.sin(time * 16) * 0.6 : 2;
          ctx.strokeStyle = collapseState === 1 ? '#ffb17a' : '#6f5845';
          ctx.lineWidth = crackPulse;
          ctx.beginPath();
          ctx.moveTo(x + 7, y + 6);
          ctx.lineTo(x + 18, y + 17);
          ctx.lineTo(x + 13, y + 26);
          ctx.lineTo(x + 24, y + 34);
          ctx.moveTo(x + 18, y + 17);
          ctx.lineTo(x + 31, y + 10);
          ctx.moveTo(x + 13, y + 26);
          ctx.lineTo(x + 5, y + 34);
          ctx.stroke();
          if (collapseState === 1) {
            const warningPulse = 0.45 + Math.sin(time * 16) * 0.3;
            ctx.fillStyle = `rgba(255, 104, 61, ${warningPulse})`;
            ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
            ctx.strokeStyle = '#ff714d';
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          }
          if ((currentLevelIndex === COLLAPSE_LEVEL_INDEX ||
              currentLevelIndex === HAZARD_STORM_LEVEL_INDEX ||
              currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX) &&
              collapseState === 1) {
            ctx.fillStyle = 'rgba(24, 14, 11, 0.82)';
            ctx.fillRect(x + 4, y + 2, TILE_SIZE - 8, 13);
            ctx.fillStyle = '#ffe0bd';
            ctx.font = 'bold 9px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(`${Math.max(0, collapseTimersGrid[r][c]).toFixed(1)}s`, x + TILE_SIZE / 2, y + 12);
            ctx.textAlign = 'start';
          }
        } else if (tile === 3) {
          ctx.fillStyle = darkRuins ? '#302d42' : finalEscape ? '#574322' : currentLevelIndex === 3 ? '#393541' : '#263a30';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          const exitGlow = ctx.createRadialGradient(
            x + TILE_SIZE / 2, y + TILE_SIZE / 2, 2,
            x + TILE_SIZE / 2, y + TILE_SIZE / 2, 28
          );
          exitGlow.addColorStop(0, `rgba(255, 215, 136, ${0.22 + Math.sin(time * 3.2) * 0.06})`);
          exitGlow.addColorStop(1, 'rgba(255, 193, 110, 0)');
          ctx.fillStyle = exitGlow;
          ctx.fillRect(x - 4, y - 4, TILE_SIZE + 8, TILE_SIZE + 8);
          ctx.fillStyle = finalEscape
            ? `rgba(255, 213, 128, ${0.72 + Math.sin(time * 4) * 0.18})`
            : darkRuins
            ? `rgba(255, 195, 117, ${0.62 + Math.sin(time * 3) * 0.12})`
            : 'rgba(229, 195, 126, 0.78)';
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
          ctx.fillStyle = inVision ? '#263a30' : '#18241e'; ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = inVision ? '#395443' : '#26382d'; ctx.fillRect(x + 8, y + 8, TILE_SIZE - 16, TILE_SIZE - 16);
        }

        const discovery = discoveryAnimations[r][c];
        if (discovery > 0) {
          const progress = 1 - discovery / 0.55;
          ctx.save();
          ctx.globalAlpha = discovery / 0.55;
          ctx.strokeStyle = isRiskyTileType(tile) ? '#ff9a68' : '#c5b2f3';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, 4 + progress * 19, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        if (mapStatus === 1 && (tile === 1 || tile === 2)) {
          const safePulse = 0.035 + (Math.sin(time * 2.2 + r + c) + 1) * 0.025;
          ctx.fillStyle = `rgba(126, 222, 164, ${safePulse})`;
          ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = `rgba(151, 238, 183, ${safePulse * 5})`;
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6);
        }

        if (isSpikeTrap(tile) && (mapStatus === 2 || activatedTrapsGrid[r][c] === 1)) {
          const animation = trapAnimationGrid[r][c];
          const rise = animation > 0 ? 1 - animation / 0.65 : 0;
          ctx.save();
          ctx.translate(x, y);
          ctx.fillStyle = activatedTrapsGrid[r][c] === 1 && animation === 0 ? '#657064' : '#d95b43';
          ctx.strokeStyle = '#281b18';
          ctx.lineWidth = 1;
          for (let spike = 0; spike < 3; spike++) {
            const centerX = 9 + spike * 11;
            const height = 4 + rise * 14;
            ctx.beginPath();
            ctx.moveTo(centerX - 4, 29);
            ctx.lineTo(centerX, 29 - height);
            ctx.lineTo(centerX + 4, 29);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }

        if (mapStatus === 1) {
          ctx.fillStyle = 'rgba(46, 204, 113, 0.25)'; ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = '#2ecc71'; ctx.lineWidth = 1.5; ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.fillStyle = '#2ecc71'; ctx.font = 'bold 12px Inter, sans-serif'; ctx.fillText('✓', x + 6, y + 16);
        }

        if (mapStatus === 2 || activatedTrapsGrid[r][c] === 1) {
          const dangerPulse = 0.22 + (Math.sin(time * 6 + r + c) + 1) * 0.07;
          ctx.fillStyle = `rgba(231, 76, 60, ${dangerPulse})`; ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = `rgba(255, 113, 91, ${0.55 + dangerPulse})`; ctx.lineWidth = 2; ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.fillStyle = '#ff4d4d'; ctx.font = 'bold 13px Inter, sans-serif'; ctx.fillText('!', x + 6, y + 16);
        }

        if (animPulse > 0) {
          ctx.strokeStyle = mapStatus === 2 ? `rgba(231, 76, 60, ${animPulse})` : `rgba(46, 204, 113, ${animPulse})`;
          ctx.lineWidth = 3;
          ctx.strokeRect(x - (1 - animPulse) * 8, y - (1 - animPulse) * 8, TILE_SIZE + (1 - animPulse) * 16, TILE_SIZE + (1 - animPulse) * 16);
        }

        if (darkRuins) {
          const fogAlpha = inVision ? 0.12 : tile === 3 ? 0.42 : 0.88;
          ctx.fillStyle = `rgba(3, 3, 12, ${fogAlpha})`;
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        } else if (!inVision) {
          ctx.fillStyle = 'rgba(5, 7, 5, 0.55)'; ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    collapseEffects.forEach(effect => {
      const progress = 1 - effect.timer / 0.8;
      const cx = effect.col * TILE_SIZE + TILE_SIZE / 2;
      const cy = effect.row * TILE_SIZE + TILE_SIZE / 2;
      ctx.save();
      ctx.globalAlpha = effect.timer / 0.8;
      ctx.fillStyle = '#9b8064';
      ctx.beginPath();
      ctx.ellipse(cx, cy - progress * 12, 9 + progress * 25, 4 + progress * 11, 0, 0, Math.PI * 2);
      ctx.fill();
      if (currentLevelIndex === COLLAPSE_LEVEL_INDEX ||
          currentLevelIndex === HAZARD_STORM_LEVEL_INDEX ||
          currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX) {
        ctx.fillStyle = '#b99b78';
        for (let shard = 0; shard < 4; shard++) {
          const angle = shard * Math.PI / 2 + Math.PI / 4;
          const distance = 7 + progress * 17;
          ctx.fillRect(
            cx + Math.cos(angle) * distance - 3,
            cy + Math.sin(angle) * distance + progress * 22,
            6,
            6
          );
        }
      } else {
        ctx.strokeStyle = '#d1ae7e';
        ctx.lineWidth = 2;
        for (let shard = 0; shard < 4; shard++) {
          const angle = shard * Math.PI / 2 + Math.PI / 4;
          const distance = 6 + progress * 18;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance);
          ctx.lineTo(cx + Math.cos(angle) * (distance + 5), cy + Math.sin(angle) * (distance + 5) - progress * 8);
          ctx.stroke();
        }
      }
      ctx.restore();
    });

    drawParticles();
    drawDarkRuinsLight();
    drawPlannedRoute();
    drawMovingHazards();
    drawPlayer();

    if (victoryEffectTimer > 0) {
      const progress = 1 - victoryEffectTimer / 1.4;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.strokeStyle = '#f4d28d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(player.x, player.y, 12 + progress * 92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#b8a4ed';
      ctx.beginPath();
      ctx.arc(player.x, player.y, 20 + progress * 68, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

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
    const dt = Math.min(delta * 0.001, 0.05);
    time += dt;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    if (!gameStarted) {
      drawBackground();
    } else {
      if (finalEscapeActive) {
        finalEscapeElapsed += dt;
        if (finalEscapeElapsed >= FINAL_ESCAPE_SEQUENCE_SECONDS) {
          finalEscapeActive = false;
          showFinalVictory();
        }
      }
      updatePlayer(dt);
      player.animTimer += dt * (player.isMoving && !isPaused ? 12 : 2);
      drawGameArena();
      if (finalEscapeActive) drawFinalEscapeSequence();
      hudRefreshTimer -= dt;
      if (hudRefreshTimer <= 0) {
        updateHUDDOM();
        hudRefreshTimer = 0.1;
      }
    }
    updateVisualEffects(dt);
    drawSceneTransition();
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
  const continueBtn = document.getElementById('continue-btn');
  const pauseBtn = document.getElementById('pause-btn');
  const resumeBtn = document.getElementById('resume-btn');
  const pauseSaveBtn = document.getElementById('pause-save-btn');
  const pauseRestartBtn = document.getElementById('pause-restart-btn');
  const pauseSettingsBtn = document.getElementById('pause-settings-btn');
  const instructionBtn = document.getElementById('instruction-btn');
  const settingBtn = document.getElementById('setting-btn');
  const achievementsBtn = document.getElementById('achievements-btn');
  const creditsBtn = document.getElementById('credits-btn');

  const instructionPanel = document.getElementById('instruction-panel');
  const settingPanel = document.getElementById('setting-panel');
  const achievementsPanel = document.getElementById('achievements-panel');
  const creditsPanel = document.getElementById('credits-panel');
  const musicVolumeControl = document.getElementById('music-volume');
  const effectsVolumeControl = document.getElementById('effects-volume');
  const musicToggle = document.getElementById('music-toggle');
  const soundToggle = document.getElementById('sound-toggle');
  const difficultySelect = document.getElementById('difficulty-select');
  const touchControlsToggle = document.getElementById('touch-controls-toggle');
  const touchControls = document.getElementById('touch-controls');
  const pauseSaveStatus = document.getElementById('pause-save-status');
  const tutorialPanel = document.getElementById('tutorial-panel');
  const tutorialStepLabel = document.getElementById('tutorial-step');
  const tutorialTitle = document.getElementById('tutorial-title');
  const tutorialText = document.getElementById('tutorial-text');
  const tutorialBackBtn = document.getElementById('tutorial-back-btn');
  const tutorialNextBtn = document.getElementById('tutorial-next-btn');
  const tutorialSkipBtn = document.getElementById('tutorial-skip-btn');
  const completePanel = document.getElementById('level-complete-panel');
  const completeTitle = document.getElementById('complete-title');
  const completeCopy = document.getElementById('complete-copy');
  const continueLevel2Btn = document.getElementById('continue-level2-btn');
  const continueLevel3Btn = document.getElementById('continue-level3-btn');
  const continueLevel4Btn = document.getElementById('continue-level4-btn');
  const continueLevel5Btn = document.getElementById('continue-level5-btn');
  const continueLevel6Btn = document.getElementById('continue-level6-btn');
  const continueLevel7Btn = document.getElementById('continue-level7-btn');
  const continueLevel8Btn = document.getElementById('continue-level8-btn');
  const continueLevel9Btn = document.getElementById('continue-level9-btn');
  const continueLevel10Btn = document.getElementById('continue-level10-btn');
  const level2Btn = document.getElementById('level2-btn');
  const level3Btn = document.getElementById('level3-btn');
  const level4Btn = document.getElementById('level4-btn');
  const level5Btn = document.getElementById('level5-btn');
  const level6Btn = document.getElementById('level6-btn');
  const level7Btn = document.getElementById('level7-btn');
  const level8Btn = document.getElementById('level8-btn');
  const level9Btn = document.getElementById('level9-btn');
  const level10Btn = document.getElementById('level10-btn');
  const stormWarningEl = document.getElementById('hud-storm-warning');
  const menuSubtitle = document.querySelector('.game-subtitle');
  const closeBtns = document.querySelectorAll('.close-btn[data-target]');
  let tutorialIndex = 0;

  function initializeAudio() {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor || (!musicEnabled && !soundEffectsEnabled) ||
        (musicVolume === 0 && effectsVolume === 0)) return;
    if (!audioContext) {
      try {
        audioContext = new AudioContextConstructor();
        masterGain = audioContext.createGain();
        musicGain = audioContext.createGain();
        effectsGain = audioContext.createGain();
        musicGain.connect(masterGain);
        effectsGain.connect(masterGain);
        masterGain.connect(audioContext.destination);
      } catch (error) {
        audioContext = null;
        masterGain = null;
        musicGain = null;
        effectsGain = null;
        console.warn('Web Audio could not be initialized; continuing without sound.', error);
        return;
      }
    }

    updateAudioLevels();
    if (audioContext.state !== 'running' && !audioResumePending) {
      audioResumePending = true;
      audioContext.resume()
        .then(() => {
          audioResumePending = false;
          updateAudioLevels();
          if (musicEnabled) startMusicLoop();
        })
        .catch(error => {
          audioResumePending = false;
          console.warn('Web Audio resume was blocked; the game remains playable without sound.', error);
        });
    } else if (musicEnabled) {
      startMusicLoop();
    }
  }

  function updateLevelUnlockUI() {
    level2Btn.disabled = !level2Unlocked;
    level2Btn.textContent = level2Unlocked ? "Level 2 · The Sunken Atrium" : "Level 2 · Locked";
    level3Btn.disabled = !level3Unlocked;
    level3Btn.textContent = level3Unlocked ? "Level 3 · Hidden Traps" : "Level 3 · Locked";
    level4Btn.disabled = !level4Unlocked;
    level4Btn.textContent = level4Unlocked ? "Level 4 · The Lost Maze" : "Level 4 · Locked";
    level5Btn.disabled = !level5Unlocked;
    level5Btn.textContent = level5Unlocked ? "Level 5 · Moving Danger" : "Level 5 · Locked";
    level6Btn.disabled = !level6Unlocked;
    level6Btn.textContent = level6Unlocked ? "Level 6 · Dark Ruins" : "Level 6 · Locked";
    level7Btn.disabled = !level7Unlocked;
    level7Btn.textContent = level7Unlocked ? "Level 7 · Pressure Plates" : "Level 7 · Locked";
    level8Btn.disabled = !level8Unlocked;
    level8Btn.textContent = level8Unlocked ? "Level 8 · Collapse" : "Level 8 · Locked";
    level9Btn.disabled = !level9Unlocked;
    level9Btn.textContent = level9Unlocked ? "Level 9 · Hazard Storm" : "Level 9 · Locked";
    level10Btn.disabled = !level10Unlocked;
    level10Btn.textContent = level10Unlocked ? "Level 10 · The Final Escape" : "Level 10 · Locked";
  }
  updateLevelUnlockUI();
  applySettingsToUI();
  refreshContinueButton();
  renderAchievements();

  function clearPressedKeys() {
    Object.keys(keys).forEach(key => { keys[key] = false; });
  }

  function isValidGrid(grid, maximum) {
    return Array.isArray(grid) && grid.length === ROWS &&
      grid.every(row => Array.isArray(row) && row.length === COLS &&
        row.every(value => Number.isInteger(value) && value >= 0 && value <= maximum));
  }

  function isValidPosition(position) {
    return position && Number.isInteger(position.row) && Number.isInteger(position.col) &&
      position.row >= 0 && position.row < ROWS && position.col >= 0 && position.col < COLS;
  }

  function isValidProgressSnapshot(snapshot) {
    if (!snapshot || snapshot.version !== 1 ||
        !Number.isInteger(snapshot.levelIndex) || snapshot.levelIndex < 0 ||
        snapshot.levelIndex >= levelsData.length ||
        !Object.prototype.hasOwnProperty.call(DIFFICULTY_PRESETS, snapshot.difficulty) ||
        snapshot.maxHealth !== DIFFICULTY_PRESETS[snapshot.difficulty].hearts ||
        !Number.isFinite(snapshot.playerX) || !Number.isFinite(snapshot.playerY) ||
        snapshot.playerX < 0 || snapshot.playerX > WIDTH ||
        snapshot.playerY < 0 || snapshot.playerY > HEIGHT ||
        !Number.isFinite(snapshot.levelTimer) || snapshot.levelTimer < 0 ||
        !Number.isInteger(snapshot.moveCount) || snapshot.moveCount < 0 ||
        !Number.isFinite(snapshot.totalTravelDistance) || snapshot.totalTravelDistance < 0 ||
        !Number.isFinite(snapshot.playerScore) ||
        !Number.isFinite(snapshot.expeditionScore) ||
        !Number.isInteger(snapshot.playerHealth) || snapshot.playerHealth < 1 ||
        snapshot.playerHealth > snapshot.maxHealth ||
        !Number.isFinite(snapshot.playerVisionRadius) || snapshot.playerVisionRadius <= 0 ||
        !Number.isFinite(snapshot.movingHazardCooldown) || snapshot.movingHazardCooldown < 0 ||
        !Number.isFinite(snapshot.pressureDoorOpening) || snapshot.pressureDoorOpening < 0 ||
        !isValidGrid(snapshot.map, 16) ||
        !isValidGrid(snapshot.exploredGrid, 1) ||
        !isValidGrid(snapshot.mappedStatusGrid, 2) ||
        !isValidGrid(snapshot.activatedTrapsGrid, 1) ||
        !isValidGrid(snapshot.collapseStatesGrid, 2) ||
        !Array.isArray(snapshot.collapseTimersGrid) ||
        snapshot.collapseTimersGrid.length !== ROWS ||
        !snapshot.collapseTimersGrid.every(row => Array.isArray(row) && row.length === COLS &&
          row.every(Number.isFinite)) ||
        !Array.isArray(snapshot.pressurePlatesMapped) || snapshot.pressurePlatesMapped.length !== 2 ||
        !snapshot.pressurePlatesMapped.every(value => typeof value === 'boolean') ||
        !Array.isArray(snapshot.pressurePlatesActivated) || snapshot.pressurePlatesActivated.length !== 2 ||
        !snapshot.pressurePlatesActivated.every(value => typeof value === 'boolean') ||
        !Array.isArray(snapshot.plannedRoute) ||
        !snapshot.plannedRoute.every(isValidPosition) ||
        !Array.isArray(snapshot.movingHazards) ||
        !snapshot.movingHazards.every(hazard => hazard &&
          Array.isArray(hazard.route) && hazard.route.length > 0 &&
          hazard.route.every(isValidPosition) &&
          Number.isInteger(hazard.routeIndex) && hazard.routeIndex >= 0 &&
          hazard.routeIndex < hazard.route.length &&
          Number.isFinite(hazard.secondsUntilMove) &&
          Number.isFinite(hazard.animationRemaining) &&
          hazard.previousPosition && isValidPosition(hazard.previousPosition))) return false;
    return true;
  }

  function readProgressSnapshot() {
    const stored = readStoredValue(PROGRESS_STORAGE_KEY);
    if (!stored) return null;
    let snapshot;
    try {
      snapshot = JSON.parse(stored);
    } catch (error) {
      console.warn('Saved progress could not be read and will be discarded.', error);
      removeStoredValue(PROGRESS_STORAGE_KEY);
      return null;
    }
    if (!isValidProgressSnapshot(snapshot)) {
      console.warn('Saved progress is invalid and will be discarded.');
      removeStoredValue(PROGRESS_STORAGE_KEY);
      return null;
    }
    return snapshot;
  }

  function saveProgress() {
    if (!gameStarted || levelComplete) return false;
    const snapshot = {
      version: 1,
      levelIndex: currentLevelIndex,
      difficulty: activeDifficultyMode,
      maxHealth: maxPlayerHealth,
      map: levelsData[currentLevelIndex].map.map(row => row.slice()),
      exploredGrid: exploredGrid.map(row => row.slice()),
      mappedStatusGrid: mappedStatusGrid.map(row => row.slice()),
      activatedTrapsGrid: activatedTrapsGrid.map(row => row.slice()),
      collapseStatesGrid: collapseStatesGrid.map(row => row.slice()),
      collapseTimersGrid: collapseTimersGrid.map(row => row.slice()),
      movingHazards: movingHazards.map(hazard => ({
        route: hazard.route.map(position => ({ row: position.row, col: position.col })),
        routeIndex: hazard.routeIndex,
        secondsUntilMove: hazard.secondsUntilMove,
        warningShown: hazard.warningShown,
        previousPosition: { row: hazard.previousPosition.row, col: hazard.previousPosition.col },
        animationRemaining: hazard.animationRemaining
      })),
      movingHazardCooldown,
      darkRuinsLanternCollected,
      pressurePuzzleClueMapped,
      pressurePlatesMapped: pressurePlatesMapped.slice(),
      pressurePlatesActivated: pressurePlatesActivated.slice(),
      pressureSwitchActivated,
      pressureDoorOpen,
      pressureDoorOpening,
      pressureHazardTriggered,
      playerX: player.x,
      playerY: player.y,
      playerVisionRadius: player.visionRadius,
      levelTimer,
      moveCount,
      totalTravelDistance,
      playerScore,
      playerHealth,
      expeditionScore,
      plannedRoute: plannedRoute.map(position => ({ row: position.row, col: position.col }))
    };
    try {
      if (!writeStoredValue(PROGRESS_STORAGE_KEY, JSON.stringify(snapshot))) return false;
      if (continueBtn) continueBtn.classList.remove('hidden');
      return true;
    } catch (error) {
      if (!storageWarningShown) {
        console.warn('Could not serialize the current game progress.', error);
        storageWarningShown = true;
      }
      return false;
    }
  }

  function restoreProgress(snapshot) {
    resetLevel(snapshot.levelIndex);
    activeDifficultyMode = snapshot.difficulty;
    maxPlayerHealth = snapshot.maxHealth;
    levelsData[currentLevelIndex].map = snapshot.map.map(row => row.slice());
    exploredGrid = snapshot.exploredGrid.map(row => row.slice());
    mappedStatusGrid = snapshot.mappedStatusGrid.map(row => row.slice());
    activatedTrapsGrid = snapshot.activatedTrapsGrid.map(row => row.slice());
    collapseStatesGrid = snapshot.collapseStatesGrid.map(row => row.slice());
    collapseTimersGrid = snapshot.collapseTimersGrid.map(row => row.slice());
    movingHazards = snapshot.movingHazards.map(hazard => ({
      route: hazard.route.map(position => ({ row: position.row, col: position.col })),
      routeIndex: hazard.routeIndex,
      secondsUntilMove: hazard.secondsUntilMove,
      warningShown: hazard.warningShown,
      previousPosition: { row: hazard.previousPosition.row, col: hazard.previousPosition.col },
      animationRemaining: hazard.animationRemaining
    }));
    movingHazardCooldown = snapshot.movingHazardCooldown;
    darkRuinsLanternCollected = snapshot.darkRuinsLanternCollected === true;
    pressurePuzzleClueMapped = snapshot.pressurePuzzleClueMapped === true;
    pressurePlatesMapped = snapshot.pressurePlatesMapped.slice();
    pressurePlatesActivated = snapshot.pressurePlatesActivated.slice();
    pressureSwitchActivated = snapshot.pressureSwitchActivated === true;
    pressureDoorOpen = snapshot.pressureDoorOpen === true;
    pressureDoorOpening = snapshot.pressureDoorOpening;
    pressureHazardTriggered = snapshot.pressureHazardTriggered === true;
    player.x = snapshot.playerX;
    player.y = snapshot.playerY;
    player.visionRadius = snapshot.playerVisionRadius;
    player.dx = 0;
    player.dy = 0;
    player.isMoving = false;
    levelTimer = snapshot.levelTimer;
    moveCount = snapshot.moveCount;
    totalTravelDistance = snapshot.totalTravelDistance;
    playerScore = snapshot.playerScore;
    playerHealth = snapshot.playerHealth;
    expeditionScore = snapshot.expeditionScore;
    plannedRoute = snapshot.plannedRoute.map(position => ({ row: position.row, col: position.col }));
    lastAudioTileRow = Math.floor(player.y / TILE_SIZE);
    lastAudioTileCol = Math.floor(player.x / TILE_SIZE);
    progressSaveTimer = 0;
    levelComplete = false;
    gameStarted = true;
    isPaused = false;
    updateTouchControls();
    startMenu.classList.add('hidden');
    startMenu.style.opacity = '0';
    pauseMenu.classList.add('hidden');
    tutorialPanel.classList.add('hidden');
    sceneTransitionTimer = 0.65;
    clearPressedKeys();
    initializeAudio();
    updateHUDDOM();
  }

  function refreshContinueButton() {
    if (continueBtn) continueBtn.classList.toggle('hidden', !readProgressSnapshot());
  }

  function getSavedAchievements() {
    const stored = readStoredValue('ruinsMappingAchievements');
    if (!stored) return [];
    try {
      const saved = JSON.parse(stored);
      if (!Array.isArray(saved)) throw new Error('Saved achievements are not a list.');
      return saved.filter(id => ACHIEVEMENTS.includes(id));
    } catch (error) {
      console.warn('Saved achievements could not be read; starting a new achievement list.', error);
      removeStoredValue('ruinsMappingAchievements');
      return [];
    }
  }

  function renderAchievements() {
    const saved = getSavedAchievements();
    document.querySelectorAll('[data-achievement]').forEach(item => {
      const unlocked = saved.includes(item.dataset.achievement);
      item.classList.toggle('unlocked', unlocked);
      item.setAttribute('aria-label', `${item.querySelector('strong').textContent}: ${unlocked ? 'unlocked' : 'locked'}`);
    });
  }

  function unlockAchievement(achievement) {
    const saved = getSavedAchievements();
    if (!ACHIEVEMENTS.includes(achievement) || saved.includes(achievement)) return;
    saved.push(achievement);
    writeStoredValue('ruinsMappingAchievements', JSON.stringify(saved));
    renderAchievements();
  }

  function resetLevel(levelIndex) {
    currentLevelIndex = levelIndex;
    levelsData[currentLevelIndex].map = currentLevelIndex === 2
      ? createHiddenTrapsMap()
      : currentLevelIndex === 3
        ? createLostMazeMap()
        : currentLevelIndex === 4
          ? createMovingDangerMap()
          : currentLevelIndex === 5
            ? createDarkRuinsMap()
            : currentLevelIndex === 6
              ? createPressurePlatesMap()
              : currentLevelIndex === COLLAPSE_LEVEL_INDEX
                ? createCollapseMap()
                : currentLevelIndex === HAZARD_STORM_LEVEL_INDEX
                  ? createHazardStormMap()
                  : currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX
                    ? createFinalEscapeMap()
                    : createBrokenFloorMap(currentLevelIndex);
    if (currentLevelIndex < 3) addRandomSpikeTraps(levelsData[currentLevelIndex].map, currentLevelIndex);
    movingHazards = currentLevelIndex === 4
      ? createMovingHazards()
      : currentLevelIndex === HAZARD_STORM_LEVEL_INDEX
        ? createHazardStormPatrols()
        : currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX
          ? createFinalEscapePatrols()
          : [];
    movingHazardCooldown = 0;
    darkRuinsLanternCollected = false;
    pressurePuzzleClueMapped = false;
    pressurePlatesMapped = [false, false];
    pressurePlatesActivated = [false, false];
    pressureSwitchActivated = false;
    pressureDoorOpen = false;
    pressureDoorOpening = 0;
    pressureHazardTriggered = false;
    pressureHazardAnimation = 0;
    gameStarted = false;
    isPaused = false;
    levelComplete = false;
    updateTouchControls();
    levelTimer = 0;
    moveCount = 0;
    totalTravelDistance = 0;
    playerScore = 1000;
    activeDifficultyMode = difficultyMode;
    maxPlayerHealth = DIFFICULTY_PRESETS[activeDifficultyMode].hearts;
    playerHealth = maxPlayerHealth;
    progressSaveTimer = 0;
    finalEscapeActive = false;
    finalEscapeElapsed = 0;
    finalEscapeStats = null;
    screenShake = 0;
    particles = [];
    walkDustTimer = 0;
    sceneTransitionTimer = 0;
    victoryEffectTimer = 0;
    warningMessage = "";
    warningTimer = 0;
    player.x = SPAWN_X;
    player.y = SPAWN_Y;
    player.dx = 0;
    player.dy = 0;
    hudRefreshTimer = 0;
    player.isMoving = false;
    lastAudioTileRow = Math.floor(player.y / TILE_SIZE);
    lastAudioTileCol = Math.floor(player.x / TILE_SIZE);
    player.visionRadius = levelIndex === 5 || levelIndex === HAZARD_STORM_LEVEL_INDEX
      ? DARK_RUINS_VISION_RADIUS
      : DEFAULT_VISION_RADIUS;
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
    achievementsPanel.classList.add('hidden');
    creditsPanel.classList.add('hidden');
    continueLevel2Btn.classList.add('hidden');
    continueLevel3Btn.classList.add('hidden');
    continueLevel4Btn.classList.add('hidden');
    continueLevel5Btn.classList.add('hidden');
    continueLevel6Btn.classList.add('hidden');
    continueLevel7Btn.classList.add('hidden');
    continueLevel8Btn.classList.add('hidden');
    continueLevel9Btn.classList.add('hidden');
    continueLevel10Btn.classList.add('hidden');
    document.getElementById('completion-score-summary').classList.add('hidden');
    document.getElementById('final-victory-summary').classList.add('hidden');
    document.getElementById('objective-text').textContent = currentLevelIndex === 3
      ? "Map the ancient maze, uncover hidden shortcuts, and reach the exit far from the entrance."
      : currentLevelIndex === 4
        ? "Watch the patrols, follow their warnings, and time your route to the exit."
        : currentLevelIndex === 5
          ? "Map beyond your light, discover hidden passages, and find the exit. An optional lantern increases your light radius."
          : currentLevelIndex === 6
            ? "Map the rune clue and both pressure plates, press them, then use E at the switch to open the locked door."
            : currentLevelIndex === COLLAPSE_LEVEL_INDEX
              ? "Cross the collapsing causeways, watch each floor's countdown, and reach the exit before your routes disappear."
              : currentLevelIndex === HAZARD_STORM_LEVEL_INDEX
                ? "Map the maze in the dark, track fixed patrols, avoid hidden spikes, cross collapsing floors, and activate both plates to open the exit gate."
                : currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX
                  ? "Escape the ancient temple: map its chambers, avoid patrols and traps, activate both altar plates, open the final seal, and reach the exit before the floors collapse."
                  : "Explore and map the ruin, watch for hidden spike traps and unstable floors, then reach the glowing exit.";
  }

  function renderTutorialStep() {
    const step = tutorialSteps[tutorialIndex];
    const lostMazeTutorial = [
      "Explore the Lost Maze, where ancient walls hide dead ends and shortcuts. The exit lies far from your entrance.",
      "Move with W, A, S, D or the Arrow Keys. Ancient walls block movement.",
      "Explore the passages to reveal nearby tiles and use the map to keep your bearings.",
      "Press SPACE or left-click nearby tiles to map them. Mapping reveals hidden shortcuts in the ancient walls.",
      "Right-click and drag across walkable tiles to mark your route. Explore dead ends carefully; shortcuts connect distant passages.",
      "Navigate the mapped maze and reach the glowing exit at the far end."
    ];
    const movingDangerTutorial = [
      "Moving hazards patrol fixed loops. Watch their warning markers and find a safe route to the exit.",
      "Move with W, A, S, D or the Arrow Keys. Contact with a patrol costs health.",
      "Explore the passages; active patrols are visible when nearby.",
      "The highlighted tile shows where a patrol will move next. Its route repeats in the same order.",
      "Each patrol flashes before moving. Wait for a safe opening or use another corridor.",
      "Remember the patrol cycles and adapt your route to reach the exit."
    ];
    const darkRuinsTutorial = [
      "The Dark Ruins are nearly lightless. Your lantern reveals only a small area around you.",
      "Move with W, A, S, D or the Arrow Keys. As you travel, the light reveals nearby corridors.",
      "Press SPACE to map a broad area beyond your light. Mapped areas remain on your map but stay dim outside your light radius.",
      "Mapping can reveal hidden passages. Explore carefully; several routes lead through the ruins.",
      "Find the ancient lantern on the floor to increase your light radius. It is optional; the exit is reachable without it.",
      "Use your light and map to navigate the unknown corridors and discover the exit."
    ];
    const pressurePlatesTutorial = [
      "The eastern exit is sealed. Read the rune clue, activate both pressure plates, then use the switch to open the door.",
      "Move with W, A, S, D or the Arrow Keys. Pressure plates stay activated once stepped on.",
      "Press SPACE or left-click nearby tiles to map clues, plates, switches, doors, and triggered hazards.",
      "Map the rune clue and both plate sigils. Step on both plates; either order works.",
      "Stand near the ancient switch and press E. When the door opens, cross it to reach the exit.",
      "A mapped bomb trap is marked as dangerous. Avoid it or lose health when it triggers."
    ];
    const collapseTutorial = [
      "The old causeways are crumbling. Reach the distant exit before the routes collapse behind you.",
      "Move with W, A, S, D or the Arrow Keys. Cracked tiles begin falling as soon as you step on them.",
      "Watch the countdown on each cracking tile and in the HUD. Move off before it reaches zero.",
      "Fallen tiles become pits and stay gone. Safe stone landings and several loops give you alternate routes.",
      "Map the corridors with SPACE, choose a path ahead, and keep moving across the ruins.",
      "If a tile starts cracking beneath you, leave immediately and follow a remaining route to the exit."
    ];
    const hazardStormTutorial = [
      "The Hazard Storm combines dark maze corridors, hidden spikes, collapsing floors, patrols, and a sealed exit gate.",
      "Move with W, A, S, D or the Arrow Keys. Press SPACE to reveal a broad area beyond your limited light.",
      "Patrols follow fixed loops. Their next tile flashes before they move; the warning strip shows direction and time.",
      "Map the rune, both pressure plates, and hidden spikes. Step on both plates, then press E by the switch to open the gate.",
      "Cracked floors collapse 1.8 seconds after you step on them. Safe landings and several routes let you adapt.",
      "Use the HUD warning strip to track patrols, floor timers, mapped spikes, plates, and health. The hazards are fixed and learnable."
    ];
    const finalEscapeTutorial = [
      "The ancient temple is collapsing. Reach the final exit through four connected chambers while its patrols and hidden traps guard the way.",
      "Move with W, A, S, D or the Arrow Keys. Map the chambers with SPACE to reveal traps, cracked floors, the rune, and altar plates.",
      "The sentinels follow predictable loops and show a warning before each move. Watch their marked next tile and time your crossing.",
      "Map the rune and both altar plates, step on each plate, then stand beside the temple mechanism and press E to open the sealed gate.",
      "Cracked floors collapse 1.8 seconds after you step on them. Safe loops provide alternate ways around hazards and fallen tiles.",
      "Reach the glowing exit to trigger the final escape sequence. Your victory screen records score, time, mapping, route efficiency, and stars."
    ];
    tutorialStepLabel.textContent = `STEP ${tutorialIndex + 1} OF ${tutorialSteps.length}`;
    tutorialTitle.textContent = step.title;
    tutorialText.textContent = currentLevelIndex === 3
      ? lostMazeTutorial[tutorialIndex]
      : currentLevelIndex === 4
        ? movingDangerTutorial[tutorialIndex]
        : currentLevelIndex === 5
          ? darkRuinsTutorial[tutorialIndex]
          : currentLevelIndex === 6
            ? pressurePlatesTutorial[tutorialIndex]
            : currentLevelIndex === COLLAPSE_LEVEL_INDEX
              ? collapseTutorial[tutorialIndex]
              : currentLevelIndex === HAZARD_STORM_LEVEL_INDEX
                ? hazardStormTutorial[tutorialIndex]
                : currentLevelIndex === FINAL_ESCAPE_LEVEL_INDEX
                  ? finalEscapeTutorial[tutorialIndex]
                  : step.text;
    tutorialBackBtn.disabled = tutorialIndex === 0;
    tutorialNextBtn.textContent = tutorialIndex === tutorialSteps.length - 1 ? "Start Exploring" : "Next";
  }

  function dismissTutorial() {
    tutorialPanel.classList.add('hidden');
    isPaused = false;
    updateTouchControls();
    clearPressedKeys();
  }

  function startGame(withMenuTransition, levelIndex) {
    if (withMenuTransition) {
      expeditionScore = 0;
      removeStoredValue(PROGRESS_STORAGE_KEY);
      refreshContinueButton();
    }
    resetLevel(levelIndex);
    initializeAudio();
    startMenu.style.opacity = withMenuTransition ? '0' : '1';
    const showGame = () => {
      startMenu.classList.add('hidden');
      gameStarted = true;
      isPaused = true;
      sceneTransitionTimer = 0.65;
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
    if (gameStarted && !levelComplete) saveProgress();
    else removeStoredValue(PROGRESS_STORAGE_KEY);
    resetLevel(0);
    sceneTransitionTimer = 0.45;
    startMenu.style.opacity = '1';
    startMenu.classList.remove('hidden');
    updateLevelUnlockUI();
    refreshContinueButton();
  }

  playBtn.addEventListener('click', () => { startGame(true, 0); });
  continueBtn.addEventListener('click', () => {
    const snapshot = readProgressSnapshot();
    if (snapshot) restoreProgress(snapshot);
    else refreshContinueButton();
  });
  level2Btn.addEventListener('click', () => {
    if (level2Unlocked) startGame(true, 1);
  });
  level3Btn.addEventListener('click', () => {
    if (level3Unlocked) startGame(true, 2);
  });
  level4Btn.addEventListener('click', () => {
    if (level4Unlocked) startGame(true, 3);
  });
  level5Btn.addEventListener('click', () => {
    if (level5Unlocked) startGame(true, 4);
  });
  level6Btn.addEventListener('click', () => {
    if (level6Unlocked) startGame(true, 5);
  });
  level7Btn.addEventListener('click', () => {
    if (level7Unlocked) startGame(true, 6);
  });
  level8Btn.addEventListener('click', () => {
    if (level8Unlocked) startGame(true, COLLAPSE_LEVEL_INDEX);
  });
  level9Btn.addEventListener('click', () => {
    if (level9Unlocked) startGame(true, HAZARD_STORM_LEVEL_INDEX);
  });
  level10Btn.addEventListener('click', () => {
    if (level10Unlocked) startGame(true, FINAL_ESCAPE_LEVEL_INDEX);
  });
  continueLevel2Btn.addEventListener('click', () => { startGame(false, 1); });
  continueLevel3Btn.addEventListener('click', () => { startGame(false, 2); });
  continueLevel4Btn.addEventListener('click', () => { startGame(false, 3); });
  continueLevel5Btn.addEventListener('click', () => { startGame(false, 4); });
  continueLevel6Btn.addEventListener('click', () => { startGame(false, 5); });
  continueLevel7Btn.addEventListener('click', () => { startGame(false, 6); });
  continueLevel8Btn.addEventListener('click', () => { startGame(false, COLLAPSE_LEVEL_INDEX); });
  continueLevel9Btn.addEventListener('click', () => { startGame(false, HAZARD_STORM_LEVEL_INDEX); });
  continueLevel10Btn.addEventListener('click', () => { startGame(false, FINAL_ESCAPE_LEVEL_INDEX); });

  pauseBtn.addEventListener('click', () => {
    isPaused = true;
    clearPressedKeys();
    updateTouchControls();
    saveProgress();
    pauseSaveStatus.textContent = '';
    pauseMenu.classList.remove('hidden');
  });
  resumeBtn.addEventListener('click', () => {
    isPaused = false;
    updateTouchControls();
    clearPressedKeys();
    pauseMenu.classList.add('hidden');
  });
  instructionBtn.addEventListener('click', () => { instructionPanel.classList.remove('hidden'); });
  settingBtn.addEventListener('click', () => { settingPanel.classList.remove('hidden'); });
  achievementsBtn.addEventListener('click', () => {
    renderAchievements();
    achievementsPanel.classList.remove('hidden');
  });
  creditsBtn.addEventListener('click', () => { creditsPanel.classList.remove('hidden'); });

  musicVolumeControl.addEventListener('input', () => {
    musicVolume = Number(musicVolumeControl.value);
    writeStoredValue('ruinsMappingMusicVolume', String(musicVolume));
    updateAudioLevels();
    if (musicVolume > 0 && musicEnabled) initializeAudio();
  });
  effectsVolumeControl.addEventListener('input', () => {
    effectsVolume = Number(effectsVolumeControl.value);
    writeStoredValue('ruinsMappingEffectsVolume', String(effectsVolume));
    updateAudioLevels();
    if (effectsVolume > 0 && soundEffectsEnabled) initializeAudio();
  });
  musicToggle.addEventListener('change', event => {
    setMusicEnabled(event.currentTarget.checked);
  });
  soundToggle.addEventListener('change', event => {
    setSoundEffectsEnabled(event.currentTarget.checked);
  });
  difficultySelect.addEventListener('change', () => {
    if (!Object.prototype.hasOwnProperty.call(DIFFICULTY_PRESETS, difficultySelect.value)) return;
    difficultyMode = difficultySelect.value;
    writeStoredValue('ruinsMappingDifficulty', difficultyMode);
    updateDifficultyMenuLabel();
  });
  touchControlsToggle.addEventListener('change', () => {
    touchControlsEnabled = touchControlsToggle.checked;
    writeStoredValue('ruinsMappingTouchControls', String(touchControlsEnabled));
    updateTouchControls();
  });
  pauseSaveBtn.addEventListener('click', () => {
    pauseSaveStatus.textContent = saveProgress()
      ? 'Progress saved. Choose Continue Game from the main menu to resume.'
      : 'Unable to save progress in this browser.';
  });
  pauseRestartBtn.addEventListener('click', () => {
    removeStoredValue(PROGRESS_STORAGE_KEY);
    refreshContinueButton();
    startGame(false, currentLevelIndex);
  });
  pauseSettingsBtn.addEventListener('click', () => {
    settingPanel.classList.remove('hidden');
  });

  touchControls.querySelectorAll('.touch-key').forEach(button => {
    const key = button.dataset.key;
    const releaseKey = () => { keys[key] = false; };
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      keys[key] = true;
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('pointerup', releaseKey);
    button.addEventListener('pointercancel', releaseKey);
    button.addEventListener('lostpointercapture', releaseKey);
  });
  document.getElementById('touch-scan-btn').addEventListener('click', () => {
    if (gameStarted && !isPaused) triggerTileMapping();
  });
  document.getElementById('touch-use-btn').addEventListener('click', () => {
    if (gameStarted && !isPaused) interactWithPressureSwitch();
  });
  document.getElementById('touch-pause-btn').addEventListener('click', () => {
    if (gameStarted && !isPaused) pauseBtn.click();
  });
  window.addEventListener('blur', clearPressedKeys);
  window.addEventListener('pagehide', () => {
    if (gameStarted && !levelComplete) saveProgress();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && gameStarted && !levelComplete) saveProgress();
  });
  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    if (!event.target.closest('button:not(:disabled)')) return;
    initializeAudio();
    playSoundEffect('button');
  });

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
    if (event.key !== 'Escape') return;
    if (!tutorialPanel.classList.contains('hidden')) dismissTutorial();
    else if (!settingPanel.classList.contains('hidden')) settingPanel.classList.add('hidden');
    else if (!achievementsPanel.classList.contains('hidden')) achievementsPanel.classList.add('hidden');
    else if (!instructionPanel.classList.contains('hidden')) instructionPanel.classList.add('hidden');
    else if (!creditsPanel.classList.contains('hidden')) creditsPanel.classList.add('hidden');
    else if (!pauseMenu.classList.contains('hidden')) resumeBtn.click();
    else if (gameStarted && !isPaused) pauseBtn.click();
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

  document.getElementById('replay-btn').addEventListener('click', () => {
    expeditionScore = 0;
    startGame(false, currentLevelIndex);
  });
  document.getElementById('complete-menu-btn').addEventListener('click', returnToMenu);

})();