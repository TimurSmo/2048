(function () {
  'use strict';

  const GRID_SIZE = 4;
  const STORAGE_BEST = '2048_best_v1';
  const WIN_VALUE = 2048;
  const SPAWN_WEIGHTS = [0.9, 0.1];
  const SPAWN_VALUES  = [2, 4];

  const PALETTE = {
    bg:        '#0e0e12',
    grid:      '#16161d',
    cell:      '#1e1e28',
    border:    '#2a2a38',
    text:      '#e8e6f0',
    muted:     '#5a5870',
    tile: {
      2:    { bg: '#2a2440', fg: '#c8b8ff' },
      4:    { bg: '#312855', fg: '#d4c8ff' },
      8:    { bg: '#4a2070', fg: '#e8d8ff' },
      16:   { bg: '#6a1a8a', fg: '#f0e0ff' },
      32:   { bg: '#8b1a6a', fg: '#ffd8ee' },
      64:   { bg: '#b0184a', fg: '#ffc0d0' },
      128:  { bg: '#c8520a', fg: '#fff0c0' },
      256:  { bg: '#d4780a', fg: '#fff4c0' },
      512:  { bg: '#d49c0a', fg: '#fff8d0' },
      1024: { bg: '#c8b200', fg: '#fffce0' },
      2048: { bg: '#f5c842', fg: '#0e0e12' },
    },
    tileFallback: { bg: '#f5c842', fg: '#0e0e12' },
  };

  const ease = {
    outCubic:  t => 1 - Math.pow(1 - t, 3),
    outBack:   t => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
    outElastic:t => t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1,
    inOutQuad: t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
  };

  function lerp(a, b, t) { return a + (b - a) * t; }

  class Tile {
    constructor(row, col, value) {
      this.id    = Tile._nextId++;
      this.value = value;
      this.row   = row;
      this.col   = col;
      this.prevRow = row;
      this.prevCol = col;
      this.merged  = false;
      this.isNew   = true;
      this.isMerge = false;
      this.renderX = col;
      this.renderY = row;
      this.scale   = 0;
      this.spawnT  = 0;
      this.mergeT  = 0;
      this.moveT   = 1;
    }
  }
  Tile._nextId = 1;

  function createGrid() {
    return Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));
  }

  function cloneGrid(grid) {
    return grid.map(row => [...row]);
  }

  function emptyCells(grid) {
    const cells = [];
    for (let r = 0; r < GRID_SIZE; r++)
      for (let c = 0; c < GRID_SIZE; c++)
        if (!grid[r][c]) cells.push([r, c]);
    return cells;
  }

  function spawnTile(grid, tiles) {
    const empty = emptyCells(grid);
    if (!empty.length) return false;
    const [r, c] = empty[Math.floor(Math.random() * empty.length)];
    const value  = Math.random() < SPAWN_WEIGHTS[0] ? SPAWN_VALUES[0] : SPAWN_VALUES[1];
    const tile   = new Tile(r, c, value);
    grid[r][c]   = tile;
    tiles.push(tile);
    return true;
  }

  function compressRow(row) {
    return row.filter(t => t !== null);
  }

  function mergeRow(row) {
    const merged = [];
    let i = 0;
    let scoreGain = 0;
    while (i < row.length) {
      if (i + 1 < row.length && row[i].value === row[i + 1].value) {
        const newVal  = row[i].value * 2;
        const winner  = row[i];
        const loser   = row[i + 1];
        winner.value  = newVal;
        winner.merged = true;
        winner.isMerge= true;
        loser.merged  = true;
        loser._absorbedBy = winner;
        merged.push(winner);
        scoreGain += newVal;
        i += 2;
      } else {
        merged.push(row[i]);
        i++;
      }
    }
    return { merged, scoreGain };
  }

  function slideRowLeft(row) {
    let compressed   = compressRow(row);
    const { merged, scoreGain } = mergeRow(compressed);
    while (merged.length < GRID_SIZE) merged.push(null);
    return { result: merged, scoreGain };
  }

  function moveLeft(grid) {
    let changed = false, scoreGain = 0;
    for (let r = 0; r < GRID_SIZE; r++) {
      const { result, scoreGain: sg } = slideRowLeft(grid[r]);
      for (let c = 0; c < GRID_SIZE; c++) {
        if (grid[r][c] !== result[c]) changed = true;
        grid[r][c] = result[c];
        if (result[c]) { result[c].row = r; result[c].col = c; }
      }
      scoreGain += sg;
    }
    return { changed, scoreGain };
  }

  function rotateGrid90(grid) {
    const n = GRID_SIZE;
    const out = createGrid();
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        out[c][n - 1 - r] = grid[r][c];
    return out;
  }

  function rotateGrid270(grid) {
    return rotateGrid90(rotateGrid90(rotateGrid90(grid)));
  }

  function flipGridH(grid) {
    return grid.map(row => [...row].reverse());
  }

  function applyMove(grid, direction) {
    let g = grid;
    let preRotate = 0, postRotate = 0;
    if (direction === 'right')  { g = flipGridH(g); preRotate = 0; }
    if (direction === 'up')     { g = rotateGrid270(g); }
    if (direction === 'down')   { g = rotateGrid90(g); }

    const { changed, scoreGain } = moveLeft(g);

    if (direction === 'right')  g = flipGridH(g);
    if (direction === 'up')     g = rotateGrid90(g);
    if (direction === 'down')   g = rotateGrid270(g);

    for (let r = 0; r < GRID_SIZE; r++)
      for (let c = 0; c < GRID_SIZE; c++)
        if (g[r][c]) { g[r][c].row = r; g[r][c].col = c; }

    return { grid: g, changed, scoreGain };
  }

  function hasValidMoves(grid) {
    for (let r = 0; r < GRID_SIZE; r++)
      for (let c = 0; c < GRID_SIZE; c++) {
        if (!grid[r][c]) return true;
        const v = grid[r][c].value;
        if (c + 1 < GRID_SIZE && grid[r][c + 1] && grid[r][c + 1].value === v) return true;
        if (r + 1 < GRID_SIZE && grid[r + 1] && grid[r + 1][c] && grid[r + 1][c].value === v) return true;
      }
    return false;
  }

  function hasTileWithValue(grid, val) {
    for (let r = 0; r < GRID_SIZE; r++)
      for (let c = 0; c < GRID_SIZE; c++)
        if (grid[r][c] && grid[r][c].value >= val) return true;
    return false;
  }

  class ScoreSystem {
    constructor() {
      this.current  = 0;
      this.best     = parseInt(localStorage.getItem(STORAGE_BEST) || '0', 10);
      this.delta    = 0;
      this.displayScore = 0;
      this.displayVelocity = 0;
    }

    add(points) {
      this.current += points;
      this.delta    = points;
      if (this.current > this.best) {
        this.best = this.current;
        localStorage.setItem(STORAGE_BEST, String(this.best));
      }
    }

    reset() {
      this.current  = 0;
      this.delta    = 0;
      this.displayScore = 0;
      this.displayVelocity = 0;
    }

    update(dt) {
      const diff = this.current - this.displayScore;
      if (Math.abs(diff) < 0.5) { this.displayScore = this.current; return; }
      this.displayScore += diff * Math.min(1, dt * 12);
    }
  }

  class AnimationSystem {
    constructor() {
      this.moveSpeed   = 12;
      this.spawnSpeed  = 10;
      this.mergeSpeed  = 14;
      this.shakeT      = 0;
      this.shakeAmp    = 0;
    }

    triggerShake(amp) {
      this.shakeT   = 1;
      this.shakeAmp = amp;
    }

    update(tiles, dt) {
      if (this.shakeT > 0) this.shakeT = Math.max(0, this.shakeT - dt * 6);

      for (const tile of tiles) {
        if (tile.isNew) {
          tile.spawnT = Math.min(1, tile.spawnT + dt * this.spawnSpeed);
          tile.scale  = ease.outElastic(tile.spawnT);
          if (tile.spawnT >= 1) tile.isNew = false;
        } else {
          tile.scale = 1;
        }

        if (tile.isMerge) {
          tile.mergeT = Math.min(1, tile.mergeT + dt * this.mergeSpeed);
          if (tile.mergeT < 0.5) {
            tile.scale = 1 + ease.outCubic(tile.mergeT * 2) * 0.22;
          } else {
            tile.scale = 1 + (1 - ease.outCubic((tile.mergeT - 0.5) * 2)) * 0.22;
          }
          if (tile.mergeT >= 1) { tile.isMerge = false; tile.mergeT = 0; tile.scale = 1; }
        }

        tile.moveT  = Math.min(1, tile.moveT + dt * this.moveSpeed);
        const t     = ease.outCubic(tile.moveT);
        tile.renderX = lerp(tile.renderX, tile.col, t);
        tile.renderY = lerp(tile.renderY, tile.row, t);
      }
    }

    get shakeOffset() {
      if (this.shakeT <= 0) return { x: 0, y: 0 };
      const decay = ease.outCubic(this.shakeT);
      const angle = this.shakeT * 47;
      return {
        x: Math.sin(angle) * this.shakeAmp * decay,
        y: Math.cos(angle * 0.7) * this.shakeAmp * decay * 0.5,
      };
    }

    isMoving(tiles) {
      return tiles.some(t => t.moveT < 1 || t.isNew || t.isMerge);
    }
  }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx    = canvas.getContext('2d');
      this.dpr    = Math.min(window.devicePixelRatio || 1, 3);
      this._fontCache = {};
      this._setupFonts();
    }

    _setupFonts() {
      this._fontDisplay = "'Syne', sans-serif";
      this._fontMono    = "'DM Mono', monospace";
    }

    resize() {
      const shell = this.canvas.parentElement;
      const rect  = shell.getBoundingClientRect();
      const size  = Math.min(rect.width, rect.height);
      this.logicalSize = size;
      this.canvas.style.width  = size + 'px';
      this.canvas.style.height = size + 'px';
      this.canvas.width  = Math.round(size * this.dpr);
      this.canvas.height = Math.round(size * this.dpr);
      this.ctx.scale(this.dpr, this.dpr);
      this.size = size;
      this._computeLayout();
    }

    _computeLayout() {
      const s     = this.size;
      this.pad    = s * 0.04;
      this.gap    = s * 0.025;
      const avail = s - this.pad * 2 - this.gap * (GRID_SIZE - 1);
      this.cell   = avail / GRID_SIZE;
    }

    cellPos(col, row) {
      const x = this.pad + col * (this.cell + this.gap) + this.cell / 2;
      const y = this.pad + row * (this.cell + this.gap) + this.cell / 2;
      return { x, y };
    }

    renderPos(tile) {
      return this.cellPos(tile.renderX, tile.renderY);
    }

    _roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.arcTo(x + w, y, x + w, y + r, r);
      ctx.lineTo(x + w, y + h - r);
      ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
      ctx.lineTo(x + r, y + h);
      ctx.arcTo(x, y + h, x, y + h - r, r);
      ctx.lineTo(x, y + r);
      ctx.arcTo(x, y, x + r, y, r);
      ctx.closePath();
    }

    _tileFontSize(value) {
      const s = this.cell;
      if (value < 100)   return s * 0.42;
      if (value < 1000)  return s * 0.35;
      if (value < 10000) return s * 0.285;
      return s * 0.24;
    }

    draw(tiles, shakeOffset) {
      const ctx  = this.ctx;
      const s    = this.size;
      const r    = s * 0.045;

      ctx.save();
      ctx.translate(shakeOffset.x, shakeOffset.y);

      ctx.clearRect(-shakeOffset.x - 2, -shakeOffset.y - 2, s + 4, s + 4);

      ctx.fillStyle = PALETTE.grid;
      this._roundRect(ctx, 0, 0, s, s, r);
      ctx.fill();

      const cellR = this.cell * 0.15;
      for (let row = 0; row < GRID_SIZE; row++) {
        for (let col = 0; col < GRID_SIZE; col++) {
          const x = this.pad + col * (this.cell + this.gap);
          const y = this.pad + row * (this.cell + this.gap);
          ctx.fillStyle = PALETTE.cell;
          this._roundRect(ctx, x, y, this.cell, this.cell, cellR);
          ctx.fill();
        }
      }

      const sorted = [...tiles].sort((a, b) => {
        const aScore = (a.merged ? 1 : 0) + (a.isMerge ? 2 : 0);
        const bScore = (b.merged ? 1 : 0) + (b.isMerge ? 2 : 0);
        return aScore - bScore;
      });

      for (const tile of sorted) {
        this._drawTile(ctx, tile);
      }

      ctx.restore();
    }

    _drawTile(ctx, tile) {
      const { x, y } = this.renderPos(tile);
      const sc   = tile.scale;
      const half = this.cell / 2;
      const r    = this.cell * 0.15;
      const colors = PALETTE.tile[tile.value] || PALETTE.tileFallback;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sc, sc);

      const hw = half;
      const hh = half;

      if (tile.value >= 512) {
        ctx.shadowColor = colors.bg;
        ctx.shadowBlur  = this.cell * 0.35;
      }

      ctx.fillStyle = colors.bg;
      this._roundRect(ctx, -hw, -hh, this.cell, this.cell, r);
      ctx.fill();
      ctx.shadowBlur = 0;

      if (tile.value >= 128) {
        const grd = ctx.createRadialGradient(0, -hh * 0.3, 0, 0, 0, hw * 1.1);
        grd.addColorStop(0, 'rgba(255,255,255,0.12)');
        grd.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grd;
        this._roundRect(ctx, -hw, -hh, this.cell, this.cell, r);
        ctx.fill();
      }

      const fs = this._tileFontSize(tile.value);
      ctx.font         = `700 ${fs}px ${this._fontDisplay}`;
      ctx.fillStyle    = colors.fg;
      ctx.textAlign    = 'center';
      ctx.textBaseline = 'middle';

      if (tile.value === 2048) {
        ctx.shadowColor = colors.fg;
        ctx.shadowBlur  = fs * 0.6;
      }

      ctx.fillText(String(tile.value), 0, fs * 0.04);
      ctx.shadowBlur = 0;

      ctx.restore();
    }
  }

  class InputHandler {
    constructor(canvas, onSwipe, onKey) {
      this._touchStart = null;
      this._minSwipe   = 30;
      this._bound = false;

      window.addEventListener('keydown', e => {
        const map = {
          ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
          KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down',
        };
        if (map[e.code]) {
          e.preventDefault();
          onKey(map[e.code]);
        }
      });

      canvas.addEventListener('touchstart', e => {
        if (e.touches.length !== 1) return;
        this._touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }, { passive: true });

      canvas.addEventListener('touchend', e => {
        if (!this._touchStart || e.changedTouches.length !== 1) return;
        const dx = e.changedTouches[0].clientX - this._touchStart.x;
        const dy = e.changedTouches[0].clientY - this._touchStart.y;
        const ax = Math.abs(dx), ay = Math.abs(dy);
        if (Math.max(ax, ay) < this._minSwipe) return;
        const dir = ax > ay ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        onSwipe(dir);
        this._touchStart = null;
      }, { passive: true });

      canvas.addEventListener('touchcancel', () => { this._touchStart = null; }, { passive: true });
    }
  }

  class Game {
    constructor() {
      this.canvas   = document.getElementById('game-canvas');
      this.renderer = new Renderer(this.canvas);
      this.score    = new ScoreSystem();
      this.anim     = new AnimationSystem();
      this.input    = new InputHandler(this.canvas, d => this._handleMove(d), d => this._handleMove(d));
      this.grid     = null;
      this.tiles    = [];
      this.wonShown = false;
      this.over     = false;
      this.locked   = false;
      this._lastTime  = null;
      this._pendingDelta = 0;

      this._scoreDisplay = document.getElementById('score-display');
      this._bestDisplay  = document.getElementById('best-display');
      this._scoreDelta   = document.getElementById('score-delta');

      document.getElementById('btn-new').addEventListener('click', () => this.newGame());
      document.getElementById('btn-continue').addEventListener('click', () => this._hideOverlay('overlay-win'));
      document.getElementById('btn-restart-win').addEventListener('click', () => this.newGame());
      document.getElementById('btn-restart-over').addEventListener('click', () => this.newGame());

      window.addEventListener('resize', () => this._onResize());
      this._onResize();
      this.newGame();
      this._tick = this._tick.bind(this);
      requestAnimationFrame(this._tick);
    }

    _onResize() {
      this.renderer.resize();
    }

    newGame() {
      this.grid     = createGrid();
      this.tiles    = [];
      this.wonShown = false;
      this.over     = false;
      this.locked   = false;
      this.score.reset();
      spawnTile(this.grid, this.tiles);
      spawnTile(this.grid, this.tiles);
      this.tiles.forEach(t => { t.spawnT = 0; t.scale = 0; t.isNew = true; });
      this._hideOverlay('overlay-win');
      this._hideOverlay('overlay-over');
      this._updateScoreUI();
    }

    _handleMove(direction) {
      if (this.locked || this.over || this.anim.isMoving(this.tiles)) return;

      for (const tile of this.tiles) {
        tile.prevRow = tile.row;
        tile.prevCol = tile.col;
        tile.merged  = false;
        tile.isMerge = false;
        tile._absorbedBy = null;
      }

      const { grid, changed, scoreGain } = applyMove(this.grid, direction);
      if (!changed) return;

      this.grid = grid;

      const absorbed = this.tiles.filter(t => t._absorbedBy);
      for (const t of absorbed) {
        t.row = t._absorbedBy.row;
        t.col = t._absorbedBy.col;
      }

      for (const tile of this.tiles) {
        tile.renderX = tile.prevCol;
        tile.renderY = tile.prevRow;
        tile.moveT   = 0;
      }

      this.tiles = this.tiles.filter(t => !t.merged || (t.merged && !t._absorbedBy));

      if (scoreGain > 0) {
        this.score.add(scoreGain);
        this._pendingDelta = scoreGain;
        if (scoreGain >= 512) this.anim.triggerShake(scoreGain >= 2048 ? 12 : 6);
      }

      const spawned = spawnTile(this.grid, this.tiles);

      if (!this.wonShown && hasTileWithValue(this.grid, WIN_VALUE)) {
        this.wonShown = true;
        setTimeout(() => this._showOverlay('overlay-win'), 300);
      } else if (!hasValidMoves(this.grid)) {
        this.over = true;
        setTimeout(() => this._showGameOver(), 400);
      }
    }

    _showGameOver() {
      const el = document.getElementById('gameover-score-text');
      el.textContent = `You scored ${this.score.current.toLocaleString()}. No moves remaining.`;
      this._showOverlay('overlay-over');
    }

    _showOverlay(id) {
      const el = document.getElementById(id);
      el.classList.remove('hidden');
    }

    _hideOverlay(id) {
      const el = document.getElementById(id);
      el.classList.add('hidden');
    }

    _updateScoreUI() {
      const v = Math.round(this.score.displayScore);
      this._scoreDisplay.textContent = v.toLocaleString();
      this._bestDisplay.textContent  = this.score.best.toLocaleString();

      if (this._pendingDelta > 0) {
        const d  = this._scoreDelta;
        const clone = d.cloneNode(true);
        clone.textContent = '+' + this._pendingDelta.toLocaleString();
        clone.classList.remove('hidden');
        d.parentNode.replaceChild(clone, d);
        this._scoreDelta = clone;
        this._pendingDelta = 0;
        void clone.offsetWidth;
        clone.style.animation = 'none';
        void clone.offsetWidth;
        clone.style.animation = '';
      }
    }

    _tick(now) {
      requestAnimationFrame(this._tick);
      const dt = this._lastTime ? Math.min((now - this._lastTime) / 1000, 0.05) : 0.016;
      this._lastTime = now;

      this.anim.update(this.tiles, dt);
      this.score.update(dt);
      this._updateScoreUI();

      const shake = this.anim.shakeOffset;
      this.renderer.draw(this.tiles, shake);
    }
  }

  document.fonts.ready.then(() => {
    new Game();
  });

})();
