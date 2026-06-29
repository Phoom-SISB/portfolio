// ===== Constants =====
const GRID_SIZE = 4;
const MAX_TOTAL_MOVES = 100;

// ===== Sound Engine =====
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;
let soundEnabled = true;

function ensureAudio() {
  if (!audioCtx) audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function playSlideSound() {
  if (!soundEnabled) return;
  try {
    ensureAudio();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(200, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(80, audioCtx.currentTime + 0.06);
    gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.06);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + 0.06);
  } catch (e) { /* */ }
}

function playMergeSound(value) {
  if (!soundEnabled) return;
  try {
    ensureAudio();
    const baseFreq = 260 + Math.log2(value) * 110;
    const now = audioCtx.currentTime;
    [1, 1.5].forEach((mult, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * mult, now);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.1, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25 + i * 0.06);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now + i * 0.05);
      osc.stop(now + 0.35);
    });
    if (value >= 128) {
      const osc2 = audioCtx.createOscillator();
      const gain2 = audioCtx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(baseFreq * 2, now);
      gain2.gain.setValueAtTime(0.06, now + 0.1);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc2.connect(gain2).connect(audioCtx.destination);
      osc2.start(now + 0.1);
      osc2.stop(now + 0.4);
    }
  } catch (e) { /* */ }
}

function playResultSound(won) {
  if (!soundEnabled) return;
  try {
    ensureAudio();
    const now = audioCtx.currentTime;
    if (won) {
      [523, 659, 784, 1047].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0, now + i * 0.15);
        gain.gain.linearRampToValueAtTime(0.12, now + i * 0.15 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.15 + 0.35);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now + i * 0.15);
        osc.stop(now + i * 0.15 + 0.4);
      });
    } else {
      [300, 250, 200, 150].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.08, now + i * 0.2);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.2 + 0.25);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now + i * 0.2);
        osc.stop(now + i * 0.2 + 0.3);
      });
    }
  } catch (e) { /* */ }
}

// ===== Player Factory =====
function createPlayer(id, name, controlsStr) {
  return {
    id,
    name,
    controlsStr,
    grid: [],
    score: 0,
    highestMerge: 0,
    moves: 0,
    gameOver: false,
    isMoving: false,

    timeSpent: 0,
    timerInterval: null,

    // DOM refs — set during init
    boardEl: null,
    tileContainer: null,
    effectsContainer: null,
    overlayEl: null,
    gameContainerEl: null,
    highestDisplay: null,
    scoreDisplay: null,
    movesDisplay: null,
    timeDisplay: null,
  };
}

// ===== Game State =====
const p1 = createPlayer(1, 'Player 1', 'W A S D');
const p2 = createPlayer(2, 'Player 2', '↑ ← ↓ →');
let totalMoves = 0;
let gameEnded = false;
let currentPlayer = null; // set during init

// ===== DOM Init =====
function initDOM(player) {
  const prefix = `p${player.id}`;
  player.boardEl = document.getElementById(`${prefix}-board`);
  player.tileContainer = document.getElementById(`${prefix}-tiles`);
  player.effectsContainer = document.getElementById(`${prefix}-effects`);
  player.gameContainerEl = document.getElementById(`${prefix}-game-container`);
  player.overlayEl = document.getElementById(`${prefix}-overlay`);
  player.highestDisplay = document.getElementById(`${prefix}-highest`);
  player.scoreDisplay = document.getElementById(`${prefix}-score`);
  player.movesDisplay = document.getElementById(`${prefix}-moves`);
  player.timeDisplay = document.getElementById(`${prefix}-time`);
}

const totalMovesDisplay = document.getElementById('total-moves');
const resultOverlay = document.getElementById('result-overlay');
const resultTitle = document.getElementById('result-title');
const resultP1Val = document.getElementById('result-p1-val');
const resultP2Val = document.getElementById('result-p2-val');
const resultStats = document.getElementById('result-stats');
const resultBtn = document.getElementById('result-btn');
const progressFill = document.getElementById('progress-fill');
const ambientContainer = document.getElementById('ambient-particles');
const newGameBtn = document.getElementById('new-game-btn');
const muteBtn = document.getElementById('mute-btn');

// ===== Grid Logic =====
function initGrid(grid) {
  for (let r = 0; r < GRID_SIZE; r++) {
    grid[r] = [];
    for (let c = 0; c < GRID_SIZE; c++) grid[r][c] = 0;
  }
}

function getEmptyCells(grid) {
  const empty = [];
  for (let r = 0; r < GRID_SIZE; r++)
    for (let c = 0; c < GRID_SIZE; c++)
      if (grid[r][c] === 0) empty.push({ r, c });
  return empty;
}

function addRandomTile(grid) {
  const empty = getEmptyCells(grid);
  if (empty.length === 0) return null;
  const cell = empty[Math.floor(Math.random() * empty.length)];
  grid[cell.r][cell.c] = Math.random() < 0.9 ? 2 : 4;
  return cell;
}

function slideRow(row) {
  const filtered = row.filter(v => v !== 0);
  const merged = [];
  const mergeIndices = [];
  let mergedScore = 0;
  let i = 0;
  while (i < filtered.length) {
    if (i + 1 < filtered.length && filtered[i] === filtered[i + 1]) {
      const val = filtered[i] * 2;
      merged.push(val);
      mergedScore += val;
      mergeIndices.push(merged.length - 1);
      i += 2;
    } else {
      merged.push(filtered[i]);
      i += 1;
    }
  }
  while (merged.length < GRID_SIZE) merged.push(0);
  return { result: merged, score: mergedScore, mergeIndices };
}

function moveGrid(grid, direction) {
  let newGrid, totalScore, allMergeCells;
  let moved = false;
  const clone = grid.map(r => [...r]);

  const process = (rows) => {
    let ts = 0;
    const mc = [];
    const nr = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      const { result, score: rs, mergeIndices } = slideRow(rows[r]);
      nr.push(result);
      ts += rs;
      mergeIndices.forEach(c => mc.push(`${r},${c}`));
      if (result.join(',') !== rows[r].join(',')) moved = true;
    }
    return { newRows: nr, score: ts, mergeCells: mc };
  };

  switch (direction) {
    case 'left': {
      const r = process(grid);
      newGrid = r.newRows; totalScore = r.score; allMergeCells = r.mergeCells;
      break;
    }
    case 'right': {
      const reversed = grid.map(r => [...r].reverse());
      const r = process(reversed);
      newGrid = r.newRows.map(rr => rr.reverse());
      // remap merge indices
      allMergeCells = [];
      r.mergeCells.forEach(cell => {
        const [rr, cc] = cell.split(',').map(Number);
        allMergeCells.push(`${rr},${GRID_SIZE - 1 - cc}`);
      });
      totalScore = r.score;
      break;
    }
    case 'up': {
      const transposed = grid[0].map((_, c) => grid.map(r => r[c]));
      const r = process(transposed);
      newGrid = r.newRows[0].map((_, c) => r.newRows.map(row => row[c]));
      allMergeCells = [];
      r.mergeCells.forEach(cell => {
        const [rr, cc] = cell.split(',').map(Number);
        // transposed[rr][cc] = original[cc][rr] → merge at original (cc, rr)
        allMergeCells.push(`${cc},${rr}`);
      });
      totalScore = r.score;
      break;
    }
    case 'down': {
      const transposed = grid[0].map((_, c) => grid.map(r => r[c]));
      const reversed = transposed.map(r => [...r].reverse());
      const r = process(reversed);
      const unRev = r.newRows.map(rr => rr.reverse());
      newGrid = unRev[0].map((_, c) => unRev.map(row => row[c]));
      allMergeCells = [];
      r.mergeCells.forEach(cell => {
        const [rr, cc] = cell.split(',').map(Number);
        // reversed[rr][cc] = transposed[rr][GRID_SIZE-1-cc] = original[GRID_SIZE-1-cc][rr]
        // → merge at original (GRID_SIZE-1-cc, rr)
        allMergeCells.push(`${GRID_SIZE - 1 - cc},${rr}`);
      });
      totalScore = r.score;
      break;
    }
  }

  if (moved) {
    for (let r = 0; r < GRID_SIZE; r++)
      for (let c = 0; c < GRID_SIZE; c++)
        grid[r][c] = newGrid[r][c];
    return { moved: true, score: totalScore, mergeCells: allMergeCells, oldGrid: clone };
  }
  return { moved: false };
}

function hasEmptyCells(grid) { return getEmptyCells(grid).length > 0; }

function canMergeAny(grid) {
  for (let r = 0; r < GRID_SIZE; r++)
    for (let c = 0; c < GRID_SIZE; c++) {
      const v = grid[r][c];
      if (c < GRID_SIZE - 1 && grid[r][c + 1] === v) return true;
      if (r < GRID_SIZE - 1 && grid[r + 1][c] === v) return true;
    }
  return false;
}

function isPlayerGameOver(grid) { return !hasEmptyCells(grid) && !canMergeAny(grid); }

// ===== Rendering =====
function getLayoutMetrics(boardEl) {
  const rect = boardEl.getBoundingClientRect();
  const gap = 8;
  const tilePixelSize = (rect.width - gap * (GRID_SIZE - 1)) / GRID_SIZE;
  const gapPct = (gap / rect.width) * 100;
  const tileSizePct = (tilePixelSize / rect.width) * 100;
  return { tilePixelSize, gapPct, tileSizePct };
}

function gridToPercent(r, c, metrics) {
  const step = metrics.tileSizePct + metrics.gapPct;
  return { left: c * step, top: r * step, size: metrics.tileSizePct };
}

function cellOffset(fromR, fromC, toR, toC, metrics) {
  const step = metrics.tilePixelSize + 8;
  return { dx: (toC - fromC) * step, dy: (toR - fromR) * step };
}

function getTileClass(value) {
  if (value === 0) return '';
  let cls = '';
  if (value <= 2048) cls = `tile-${value}`;
  else cls = 'tile-super';
  // Rainbow shimmer for high values
  if (value >= 512) cls += ' rainbow';
  return cls;
}

function getFontSize(value, tilePx) {
  const len = String(value).length;
  if (len <= 2) return tilePx * 0.45;
  if (len === 3) return tilePx * 0.38;
  if (len === 4) return tilePx * 0.30;
  return tilePx * 0.24;
}

function extractTilePositions(grid) {
  const tiles = [];
  for (let r = 0; r < GRID_SIZE; r++)
    for (let c = 0; c < GRID_SIZE; c++)
      if (grid[r][c] !== 0) tiles.push({ r, c, value: grid[r][c] });
  return tiles;
}

function findMatch(value, toR, toC, pool, used) {
  let best = null, bestDist = Infinity;
  for (let i = 0; i < pool.length; i++) {
    if (used.has(i)) continue;
    const t = pool[i];
    if (t.value !== value) continue;
    const d = Math.abs(t.r - toR) + Math.abs(t.c - toC);
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return best;
}

function renderPlayerGrid(player, mergeCells = [], oldGrid = null) {
  const metrics = getLayoutMetrics(player.boardEl);
  const { tileSizePct, tilePixelSize } = metrics;
  const grid = player.grid;

  const oldTiles = oldGrid ? extractTilePositions(oldGrid) : [];
  const usedOld = new Set();
  const tileData = [];

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const value = grid[r][c];
      if (value === 0) continue;
      const pos = gridToPercent(r, c, metrics);
      const isMerge = mergeCells.includes(`${r},${c}`);
      let slideOffset = null;
      if (oldGrid) {
        const matchIdx = findMatch(value, r, c, oldTiles, usedOld);
        if (matchIdx !== null) {
          usedOld.add(matchIdx);
          const ot = oldTiles[matchIdx];
          if (ot.r !== r || ot.c !== c)
            slideOffset = cellOffset(ot.r, ot.c, r, c, metrics);
        }
      }
      tileData.push({ r, c, value, left: pos.left, top: pos.top, size: pos.size, isMerge, slideOffset });
    }
  }

  player.tileContainer.innerHTML = '';

  for (const td of tileData) {
    const tile = document.createElement('div');
    tile.className = `tile ${getTileClass(td.value)}`;
    tile.textContent = td.value;
    tile.style.cssText = `
      left: ${td.left}%;
      top: ${td.top}%;
      width: ${td.size}%;
      height: ${td.size}%;
      font-size: ${getFontSize(td.value, tilePixelSize)}px;
    `;
    if (td.slideOffset) {
      tile.style.transform = `translate(${-td.slideOffset.dx}px, ${-td.slideOffset.dy}px)`;
      tile.style.transition = 'none';
      tile.style.animation = 'none';
    }
    if (td.isMerge) tile.classList.add('merged');
    // Rainbow gradient for high-value tiles
    if (td.value >= 512) {
      const bgColor = getComputedStyle(tile).backgroundColor || '#edc850';
      tile.style.background = `linear-gradient(135deg, ${bgColor}, #fff8e1, ${bgColor}, #ffeaa7, ${bgColor})`;
      tile.style.backgroundSize = '400% 400%';
    }
    player.tileContainer.appendChild(tile);
  }

  if (tileData.some(td => td.slideOffset)) {
    void player.tileContainer.offsetHeight;
    const tiles = player.tileContainer.children;
    let idx = 0;
    for (const td of tileData) {
      if (td.slideOffset) {
        tiles[idx].style.transition = 'transform 0.12s ease';
        tiles[idx].style.transform = 'translate(0, 0)';
        tiles[idx].style.animation = '';
      }
      idx++;
    }
  }
}

// ===== Visual Effects =====
function getTileColor(value) {
  const map = {
    2: ['#eee4da'], 4: ['#ede0c8'],
    8: ['#f2b179','#f5a677'], 16: ['#f59563','#f3844f'],
    32: ['#f67c5f','#f46745'], 64: ['#f65e3b','#f44336'],
    128: ['#edcf72','#edc850','#edc22e'],
    256: ['#edcc61','#edc22e','#e9b82a'],
    512: ['#edc850','#e9b82a','#d4a017'],
    1024: ['#edc53f','#d4a017','#c8960e'],
    2048: ['#edc22e','#d4a017','#c8960e','#ffd700'],
  };
  if (value <= 2048) return map[value] || ['#776e65'];
  return ['#3c3a32','#555555','#777777'];
}

function spawnParticles(player, r, c, value) {
  const metrics = getLayoutMetrics(player.boardEl);
  const pos = gridToPercent(r, c, metrics);
  const rect = player.boardEl.getBoundingClientRect();
  const cx = (pos.left + pos.size / 2) / 100 * rect.width;
  const cy = (pos.top + pos.size / 2) / 100 * rect.height;
  const count = Math.min(8, 4 + Math.floor(value / 64));
  const colors = getTileColor(value);

  for (let i = 0; i < count; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
    const dist = 20 + Math.random() * 30;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    const sz = 3 + Math.random() * 4;
    p.style.cssText = `
      left: ${cx}px; top: ${cy}px;
      width: ${sz}px; height: ${sz}px;
      background: ${colors[Math.floor(Math.random() * colors.length)]};
      border-radius: ${Math.random() > 0.5 ? '50%' : '2px'};
      --dx: ${dx}px; --dy: ${dy}px;
      animation: particleBurst ${0.35 + Math.random() * 0.25}s ease-out forwards;
    `;
    player.effectsContainer.appendChild(p);
    setTimeout(() => p.remove(), 700);
  }
}

function spawnRipple(player, r, c) {
  const metrics = getLayoutMetrics(player.boardEl);
  const pos = gridToPercent(r, c, metrics);
  const rect = player.boardEl.getBoundingClientRect();
  const cx = (pos.left + pos.size / 2) / 100 * rect.width;
  const cy = (pos.top + pos.size / 2) / 100 * rect.height;

  const ripple = document.createElement('div');
  ripple.className = 'spawn-ripple';
  ripple.style.cssText = `left: ${cx}px; top: ${cy}px;`;
  player.effectsContainer.appendChild(ripple);
  setTimeout(() => ripple.remove(), 600);
}

function showComboText(player, r, c, value) {
  const metrics = getLayoutMetrics(player.boardEl);
  const pos = gridToPercent(r, c, metrics);
  const rect = player.boardEl.getBoundingClientRect();
  const cx = (pos.left + pos.size / 2) / 100 * rect.width;
  const cy = (pos.top + pos.size / 2) / 100 * rect.height;

  let tier, text;
  if (value >= 1024) { tier = 'legendary'; text = 'LEGENDARY!'; }
  else if (value >= 256) { tier = 'incredible'; text = 'Incredible!'; }
  else if (value >= 64) { tier = 'amazing'; text = 'Amazing!'; }
  else if (value >= 16) { tier = 'nice'; text = 'Nice!'; }
  else return;

  const el = document.createElement('div');
  el.className = `combo-text ${tier}`;
  el.textContent = text;
  el.style.cssText = `left: ${cx}px; top: ${cy}px; transform: translate(-50%, -50%);`;
  player.effectsContainer.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

function showScorePopup(player, r, c, points) {
  const metrics = getLayoutMetrics(player.boardEl);
  const pos = gridToPercent(r, c, metrics);
  const rect = player.boardEl.getBoundingClientRect();
  const popup = document.createElement('div');
  popup.className = 'score-popup';
  if (points >= 128) popup.classList.add('high');
  if (points >= 1024) popup.classList.add('super');
  popup.textContent = `+${points.toLocaleString()}`;
  const x = (pos.left + pos.size / 2) / 100 * rect.width;
  const y = (pos.top + pos.size / 2) / 100 * rect.height;
  popup.style.cssText = `left: ${x}px; top: ${y}px; transform: translate(-50%, -50%);`;
  player.effectsContainer.appendChild(popup);
  setTimeout(() => popup.remove(), 850);
}

function shakePlayerBoard(player, value) {
  if (value < 128) return;
  const el = player.gameContainerEl;
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
  setTimeout(() => el.classList.remove('shake'), 400);
}

function updateTurnIndicator() {
  [p1, p2].forEach(p => {
    const isActive = p === currentPlayer;
    p.gameContainerEl.classList.toggle('active-turn', isActive);
    p.gameContainerEl.classList.toggle('inactive-turn', !isActive);
  });

  // Flash effect on the active player's board
  if (currentPlayer && !currentPlayer.gameOver) {
    currentPlayer.gameContainerEl.classList.remove('turn-flash');
    void currentPlayer.gameContainerEl.offsetWidth;
    currentPlayer.gameContainerEl.classList.add('turn-flash');
    setTimeout(() => currentPlayer.gameContainerEl.classList.remove('turn-flash'), 500);
  }
}

function formatTime(secs) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function startPlayerTimer(player) {
  if (player.timerInterval) return;
  player.timerInterval = setInterval(() => {
    player.timeSpent++;
    player.timeDisplay.textContent = formatTime(player.timeSpent);
  }, 1000);
}

function stopPlayerTimer(player) {
  if (player.timerInterval) {
    clearInterval(player.timerInterval);
    player.timerInterval = null;
  }
}

function switchTurn() {
  // Stop current player's timer
  stopPlayerTimer(currentPlayer);

  // Switch to the other player
  const next = currentPlayer === p1 ? p2 : p1;
  currentPlayer = next;

  // If the next player is stuck, skip to the other one
  if (next.gameOver) {
    const other = next === p1 ? p2 : p1;
    if (!other.gameOver) {
      currentPlayer = other;
    }
    // If both are stuck, the game end check will handle it
  }

  // Start current player's timer
  if (!currentPlayer.gameOver) {
    startPlayerTimer(currentPlayer);
  }

  updateTurnIndicator();
}

function updatePlayerStats(player) {
  player.highestDisplay.textContent = player.highestMerge.toLocaleString();
  player.scoreDisplay.textContent = player.score.toLocaleString();
  player.movesDisplay.textContent = player.moves;
  player.timeDisplay.textContent = formatTime(player.timeSpent);

  [player.highestDisplay, player.scoreDisplay].forEach(el => {
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  });
}

function updateTotalMoves() {
  totalMovesDisplay.textContent = `${totalMoves} / ${MAX_TOTAL_MOVES}`;
  totalMovesDisplay.classList.remove('pop');
  void totalMovesDisplay.offsetWidth;
  totalMovesDisplay.classList.add('pop');
  progressFill.style.width = `${(totalMoves / MAX_TOTAL_MOVES) * 100}%`;
}

// ===== Game Flow =====
function handlePlayerMove(player, direction) {
  if (gameEnded || player.gameOver || player.isMoving) return;

  const result = moveGrid(player.grid, direction);
  if (!result.moved) return;

  // Play slide sound
  playSlideSound();

  // Update score and track highest merge
  const mergeValue = result.mergeCells.reduce((max, cell) => {
    const [r, c] = cell.split(',').map(Number);
    const val = player.grid[r][c];
    if (val > max) return val;
    return max;
  }, 0);

  if (mergeValue > 0) {
    player.score += result.score;
    if (mergeValue > player.highestMerge) player.highestMerge = mergeValue;

    // Effects for each merge
    result.mergeCells.forEach(cell => {
      const [r, c] = cell.split(',').map(Number);
      const val = player.grid[r][c];
      playMergeSound(val);
      spawnParticles(player, r, c, val);
      showScorePopup(player, r, c, val);
      showComboText(player, r, c, val);
      shakePlayerBoard(player, val);
    });
  }

  player.moves++;
  totalMoves++;
  player.isMoving = true;

  // Spawn new tile (track position for ripple)
  const newTilePos = addRandomTile(player.grid);

  // Render
  renderPlayerGrid(player, result.mergeCells, result.oldGrid);

  // Spawn ripple at new tile position
  if (newTilePos) spawnRipple(player, newTilePos.r, newTilePos.c);
  updatePlayerStats(player);
  updateTotalMoves();

  // Check if this player is stuck
  const stuck = isPlayerGameOver(player.grid);
  if (stuck) {
    player.gameOver = true;
    player.overlayEl.classList.remove('hidden');
  }

  // Check game end
  player.isMoving = false;
  checkGameEnd();

  // Switch turn to the other player
  if (!gameEnded) {
    switchTurn();
  }
}

function checkGameEnd() {
  if (gameEnded) return;

  const ended = totalMoves >= MAX_TOTAL_MOVES || (p1.gameOver && p2.gameOver);
  if (!ended) return;

  gameEnded = true;

  // Stop both timers
  stopPlayerTimer(p1);
  stopPlayerTimer(p2);

  // Determine winner: highest merge wins, time is tiebreaker
  const p1Best = p1.highestMerge;
  const p2Best = p2.highestMerge;
  let title, isWin;

  if (p1Best > p2Best) {
    title = '🏆 Player 1 Wins!';
    isWin = true;
  } else if (p2Best > p1Best) {
    title = '🏆 Player 2 Wins!';
    isWin = true;
  } else {
    // Tiebreaker: shorter time wins
    if (p1.timeSpent < p2.timeSpent) {
      title = '🏆 Player 1 Wins! (faster)';
      isWin = true;
    } else if (p2.timeSpent < p1.timeSpent) {
      title = '🏆 Player 2 Wins! (faster)';
      isWin = true;
    } else {
      title = "It's a Tie! 🤝";
      isWin = false;
    }
  }

  playResultSound(isWin);
  resultTitle.textContent = title;
  resultP1Val.textContent = `${p1Best.toLocaleString()} · ${formatTime(p1.timeSpent)}`;
  resultP2Val.textContent = `${p2Best.toLocaleString()} · ${formatTime(p2.timeSpent)}`;
  resultStats.textContent = `${totalMoves} total moves · ${p1.moves} by P1 · ${p2.moves} by P2`;
  resultOverlay.classList.remove('hidden');

  // Confetti!
  spawnConfetti();
}

// ===== Init =====
function initGame() {
  // Reset state
  [p1, p2].forEach(p => {
    initGrid(p.grid);
    p.score = 0;
    p.highestMerge = 0;
    p.moves = 0;
    p.timeSpent = 0;
    p.gameOver = false;
    p.isMoving = false;
    stopPlayerTimer(p);
    p.overlayEl.classList.add('hidden');
  });
  totalMoves = 0;
  gameEnded = false;
  currentPlayer = p1;
  resultOverlay.classList.add('hidden');

  // Start P1's timer
  startPlayerTimer(p1);

  // Spawn initial tiles
  addRandomTile(p1.grid);
  addRandomTile(p1.grid);
  addRandomTile(p2.grid);
  addRandomTile(p2.grid);

  // Render both boards
  renderPlayerGrid(p1);
  renderPlayerGrid(p2);
  updatePlayerStats(p1);
  updatePlayerStats(p2);
  updateTotalMoves();
  updateTurnIndicator();
}

function startNewGame() {
  // Clean up confetti
  document.querySelectorAll('.confetti-container').forEach(el => el.remove());
  initGame();
}

function spawnConfetti() {
  const container = document.createElement('div');
  container.className = 'confetti-container';
  document.body.appendChild(container);

  const colors = ['#e74c3c','#3498db','#2ecc71','#f39c12','#9b59b6','#1abc9c','#e67e22','#e91e63'];
  const shapes = ['50%','2px','0'];

  for (let i = 0; i < 80; i++) {
    const c = document.createElement('div');
    c.className = 'confetti';
    const left = Math.random() * 100;
    const color = colors[Math.floor(Math.random() * colors.length)];
    const size = 6 + Math.random() * 8;
    const dur = 1.5 + Math.random() * 2;
    const delay = Math.random() * 1.5;
    const spin = (Math.random() * 720 - 360) + 'deg';
    const shape = shapes[Math.floor(Math.random() * shapes.length)];
    c.style.cssText = `
      left: ${left}%;
      width: ${size}px; height: ${size}px;
      background: ${color};
      border-radius: ${shape};
      --fall-dur: ${dur}s;
      --delay: ${delay}s;
      --spin: ${spin};
    `;
    container.appendChild(c);
  }

  // Auto-cleanup
  setTimeout(() => container.remove(), 5000);
}

function spawnAmbientParticles() {
  const colors = ['#e74c3c','#3498db','#2ecc71','#f39c12','#9b59b6'];
  for (let i = 0; i < 15; i++) {
    const p = document.createElement('div');
    p.className = 'ambient-particle';
    const size = 4 + Math.random() * 8;
    p.style.cssText = `
      left: ${Math.random() * 100}%;
      top: ${Math.random() * 100}%;
      width: ${size}px; height: ${size}px;
      background: ${colors[Math.floor(Math.random() * colors.length)]};
      --dur: ${6 + Math.random() * 8}s;
      --delay: ${Math.random() * 5}s;
    `;
    ambientContainer.appendChild(p);
  }
}

// ===== Event Listeners =====
document.addEventListener('keydown', (e) => {
  if (gameEnded || !currentPlayer) return;

  const isP1 = currentPlayer === p1;
  const map = isP1
    ? { w: 'up', a: 'left', s: 'down', d: 'right' }
    : { ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right' };

  const dir = isP1 ? map[e.key.toLowerCase()] : map[e.key];
  if (dir) {
    e.preventDefault();
    handlePlayerMove(currentPlayer, dir);
  }
});

// Buttons
newGameBtn.addEventListener('click', startNewGame);
resultBtn.addEventListener('click', startNewGame);

muteBtn.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  muteBtn.textContent = soundEnabled ? '🔊 Sound' : '🔇 Muted';
});

// ===== Start =====
document.querySelectorAll('.score-value').forEach(el => {
  el.style.transition = 'none';
});

initDOM(p1);
initDOM(p2);
spawnAmbientParticles();
initGame();
