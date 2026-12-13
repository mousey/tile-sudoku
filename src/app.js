import {
  DIFFICULTIES,
  generatePuzzle,
  hasConflict,
  isBoardSolved,
  countDigits,
} from './sudoku.js';
import { calculateScore, formatTime } from './scoring.js';

const STORAGE_KEY_GAME = 'tilesudoku_current_game_v1';
const STORAGE_KEY_STATS = 'tilesudoku_stats_v1';
const STORAGE_KEY_SETTINGS = 'tilesudoku_settings_v1';

const DEFAULT_SETTINGS = {
  highlightErrors: true,
  autoNotes: true,
  haptics: true,
  theme: 'light',
};

function createEmptyStats() {
  return {
    easy: { won: 0, bestScore: 0, bestTime: null },
    medium: { won: 0, bestScore: 0, bestTime: null },
    hard: { won: 0, bestScore: 0, bestTime: null },
    expert: { won: 0, bestScore: 0, bestTime: null },
  };
}

class SudokuApp {
  constructor() {
    this.settings = this.loadJSON(STORAGE_KEY_SETTINGS, DEFAULT_SETTINGS);
    this.stats = this.loadJSON(STORAGE_KEY_STATS, createEmptyStats());
    this.game = this.loadJSON(STORAGE_KEY_GAME, null);

    this.selectedIdx = null;
    this.notesMode = false;
    this.paused = false;
    this.timerId = null;

    this.cacheDOM();
    this.applyTheme();
    this.syncSettingsUI();
    this.buildBoardDOM();
    this.buildNumberPadDOM();
    this.bindEvents();

    if (!this.game || !Array.isArray(this.game.board) || this.game.board.length !== 81) {
      this.startNewGame('easy');
    } else {
      this.renderAll();
    }

    this.startTimer();
    this.registerServiceWorker();
  }

  cacheDOM() {
    this.boardEl = document.getElementById('sudoku-board');
    this.numberPadEl = document.getElementById('number-pad');
    this.statDifficultyEl = document.getElementById('stat-difficulty');
    this.statMistakesEl = document.getElementById('stat-mistakes');
    this.statScoreEl = document.getElementById('stat-score');
    this.statTimeEl = document.getElementById('stat-time');
    this.pauseOverlayEl = document.getElementById('pause-overlay');
    this.iconPauseEl = document.getElementById('icon-pause');
    this.iconPlayEl = document.getElementById('icon-play');
    this.notesBadgeEl = document.getElementById('notes-badge');
    this.btnNotesEl = document.getElementById('btn-notes');
    this.iconMoonEl = document.getElementById('icon-moon');
    this.iconSunEl = document.getElementById('icon-sun');
    this.optHighlightErrors = document.getElementById('opt-highlight-errors');
    this.optAutoNotes = document.getElementById('opt-auto-notes');
    this.optHaptics = document.getElementById('opt-haptics');
    this.offlineLabelEl = document.getElementById('offline-label');
  }

  loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? { ...fallback, ...JSON.parse(raw) } : structuredClone(fallback);
    } catch {
      return structuredClone(fallback);
    }
  }

  saveGame() {
    try {
      localStorage.setItem(STORAGE_KEY_GAME, JSON.stringify(this.game));
    } catch {
      // Ignore storage quota errors
    }
  }

  saveStats() {
    try {
      localStorage.setItem(STORAGE_KEY_STATS, JSON.stringify(this.stats));
    } catch {
      // Ignore storage quota errors
    }
  }

  saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota errors
    }
  }

  vibrate(ms = 10) {
    if (this.settings.haptics && navigator.vibrate) {
      navigator.vibrate(ms);
    }
  }

  buildBoardDOM() {
    this.boardEl.innerHTML = '';
    this.cellEls = [];

    for (let i = 0; i < 81; i++) {
      const row = Math.floor(i / 9);
      const col = i % 9;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cell';
      cell.dataset.idx = String(i);
      cell.dataset.row = String(row);
      cell.dataset.col = String(col);
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', `Row ${row + 1} Column ${col + 1}`);
      cell.addEventListener('click', () => this.selectCell(i));
      this.boardEl.appendChild(cell);
      this.cellEls.push(cell);
    }
  }

  buildNumberPadDOM() {
    this.numberPadEl.innerHTML = '';
    this.tileEls = {};
    this.tileCountEls = {};

    for (let d = 1; d <= 9; d++) {
      const slot = document.createElement('div');
      slot.className = 'tile-slot';

      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'mahjong-tile';
      tile.textContent = String(d);
      tile.setAttribute('aria-label', `Enter ${d}`);
      tile.addEventListener('click', () => this.handleNumberInput(d));

      const countEl = document.createElement('div');
      countEl.className = 'tile-count';
      countEl.textContent = '0/9';

      slot.appendChild(tile);
      slot.appendChild(countEl);
      this.numberPadEl.appendChild(slot);

      this.tileEls[d] = tile;
      this.tileCountEls[d] = countEl;
    }
  }

  bindEvents() {
    document.getElementById('btn-new-game').addEventListener('click', () => {
      this.openModal('modal-new-game');
    });

    document.querySelectorAll('.diff-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const diff = btn.dataset.difficulty;
        this.closeModal('modal-new-game');
        this.startNewGame(diff);
      });
    });

    document.getElementById('btn-pause').addEventListener('click', () => this.togglePause());
    document.getElementById('btn-resume').addEventListener('click', () => this.setPaused(false));

    document.getElementById('btn-undo').addEventListener('click', () => this.undo());
    document.getElementById('btn-erase').addEventListener('click', () => this.eraseSelected());
    document.getElementById('btn-notes').addEventListener('click', () => this.toggleNotesMode());
    document.getElementById('btn-hint').addEventListener('click', () => this.useHint());

    document.getElementById('btn-theme').addEventListener('click', () => {
      this.settings.theme = this.settings.theme === 'dark' ? 'light' : 'dark';
      this.saveSettings();
      this.applyTheme();
    });

    document.getElementById('btn-stats').addEventListener('click', () => {
      this.renderStatsModal();
      this.openModal('modal-stats');
    });

    document.getElementById('btn-settings').addEventListener('click', () => {
      this.openModal('modal-settings');
    });

    document.getElementById('btn-victory-new').addEventListener('click', () => {
      this.closeModal('modal-victory');
      this.openModal('modal-new-game');
    });

    document.getElementById('btn-reset-stats').addEventListener('click', () => {
      this.stats = createEmptyStats();
      this.saveStats();
      this.renderStatsModal();
    });

    document.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', () => this.closeModal(el.dataset.closeModal));
    });

    this.optHighlightErrors.addEventListener('change', () => {
      this.settings.highlightErrors = this.optHighlightErrors.checked;
      this.saveSettings();
      this.renderBoard();
    });

    this.optAutoNotes.addEventListener('change', () => {
      this.settings.autoNotes = this.optAutoNotes.checked;
      this.saveSettings();
    });

    this.optHaptics.addEventListener('change', () => {
      this.settings.haptics = this.optHaptics.checked;
      this.saveSettings();
    });

    // Keyboard support for desktop testing & hardware keyboards
    document.addEventListener('keydown', (e) => {
      if (this.paused || this.game.completed) return;
      if (e.key >= '1' && e.key <= '9') {
        this.handleNumberInput(Number(e.key));
      } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        this.eraseSelected();
      } else if (e.key.toLowerCase() === 'n') {
        this.toggleNotesMode();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        this.undo();
      } else if (this.selectedIdx !== null) {
        const row = Math.floor(this.selectedIdx / 9);
        const col = this.selectedIdx % 9;
        if (e.key === 'ArrowUp') this.selectCell(((row + 8) % 9) * 9 + col);
        if (e.key === 'ArrowDown') this.selectCell(((row + 1) % 9) * 9 + col);
        if (e.key === 'ArrowLeft') this.selectCell(row * 9 + ((col + 8) % 9));
        if (e.key === 'ArrowRight') this.selectCell(row * 9 + ((col + 1) % 9));
      }
    });

    // Pause timer automatically when app goes to background
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.saveGame();
      }
    });

    window.addEventListener('pagehide', () => this.saveGame());

    window.addEventListener('online', () => this.updateOnlineLabel());
    window.addEventListener('offline', () => this.updateOnlineLabel());
  }

  startNewGame(difficultyId = 'easy') {
    const { puzzle, solution, difficulty } = generatePuzzle(difficultyId);
    const totalEmptyCells = puzzle.filter((v) => v === 0).length;

    this.game = {
      difficulty,
      puzzle,
      solution,
      board: puzzle.slice(),
      notes: new Array(81).fill(0), // 9-bit bitmask per cell
      elapsedSeconds: 0,
      mistakes: 0,
      hints: 0,
      hintedCells: [],
      totalEmptyCells,
      history: [],
      completed: false,
      finalScore: null,
    };

    this.selectedIdx = null;
    this.notesMode = false;
    this.paused = false;
    this.saveGame();
    this.renderAll();
  }

  selectCell(idx) {
    if (this.paused) return;
    this.vibrate(6);
    this.selectedIdx = idx;
    this.renderBoard();
    this.renderNumberPad();
  }

  pushHistory() {
    this.game.history.push({
      board: this.game.board.slice(),
      notes: this.game.notes.slice(),
    });
    if (this.game.history.length > 60) {
      this.game.history.shift();
    }
  }

  handleNumberInput(digit) {
    if (this.paused || this.game.completed || this.selectedIdx === null) return;
    const idx = this.selectedIdx;

    // Cannot overwrite given clues
    if (this.game.puzzle[idx] !== 0) return;

    this.vibrate(10);

    if (this.notesMode) {
      // Notes only apply to empty cells
      if (this.game.board[idx] !== 0) return;
      this.pushHistory();
      this.game.notes[idx] ^= 1 << digit;
      this.saveGame();
      this.renderBoard();
      return;
    }

    // Normal entry or update
    if (this.game.board[idx] === digit) return;

    this.pushHistory();
    this.game.board[idx] = digit;
    this.game.notes[idx] = 0;

    // Check mistake
    const isWrong = digit !== this.game.solution[idx];
    if (isWrong) {
      this.game.mistakes++;
    } else if (this.settings.autoNotes) {
      this.clearPeerNotes(idx, digit);
    }

    this.saveGame();
    this.renderAll();

    if (isBoardSolved(this.game.board, this.game.solution)) {
      this.handleVictory();
    }
  }

  clearPeerNotes(idx, digit) {
    const row = Math.floor(idx / 9);
    const col = idx % 9;
    const boxRow = Math.floor(row / 3) * 3;
    const boxCol = Math.floor(col / 3) * 3;
    const bit = ~(1 << digit);

    for (let i = 0; i < 9; i++) {
      this.game.notes[row * 9 + i] &= bit;
      this.game.notes[i * 9 + col] &= bit;
      this.game.notes[(boxRow + Math.floor(i / 3)) * 9 + (boxCol + (i % 3))] &= bit;
    }
  }

  eraseSelected() {
    if (this.paused || this.game.completed || this.selectedIdx === null) return;
    const idx = this.selectedIdx;
    if (this.game.puzzle[idx] !== 0) return;
    if (this.game.board[idx] === 0 && this.game.notes[idx] === 0) return;

    this.vibrate(8);
    this.pushHistory();
    this.game.board[idx] = 0;
    this.game.notes[idx] = 0;
    this.saveGame();
    this.renderAll();
  }

  undo() {
    if (this.paused || this.game.completed || this.game.history.length === 0) return;
    this.vibrate(8);
    const prev = this.game.history.pop();
    this.game.board = prev.board;
    this.game.notes = prev.notes;
    this.saveGame();
    this.renderAll();
  }

  toggleNotesMode() {
    this.vibrate(8);
    this.notesMode = !this.notesMode;
    this.renderActionBar();
  }

  useHint() {
    if (this.paused || this.game.completed) return;

    const unsolved = [];
    for (let i = 0; i < 81; i++) {
      if (this.game.board[i] !== this.game.solution[i]) {
        unsolved.push(i);
      }
    }
    if (unsolved.length === 0) return;

    // Use selected cell only if it is currently unsolved; otherwise pick a random unsolved cell
    let targetIdx =
      this.selectedIdx !== null &&
      this.game.board[this.selectedIdx] !== this.game.solution[this.selectedIdx]
        ? this.selectedIdx
        : unsolved[Math.floor(Math.random() * unsolved.length)];

    this.vibrate(15);
    this.pushHistory();
    const correctDigit = this.game.solution[targetIdx];
    this.game.board[targetIdx] = correctDigit;
    this.game.notes[targetIdx] = 0;
    this.game.hints++;
    if (!Array.isArray(this.game.hintedCells)) {
      this.game.hintedCells = [];
    }
    if (!this.game.hintedCells.includes(targetIdx)) {
      this.game.hintedCells.push(targetIdx);
    }
    this.selectedIdx = targetIdx;

    if (this.settings.autoNotes) {
      this.clearPeerNotes(targetIdx, correctDigit);
    }

    this.saveGame();
    this.renderAll();

    if (isBoardSolved(this.game.board, this.game.solution)) {
      this.handleVictory();
    }
  }

  togglePause() {
    this.setPaused(!this.paused);
  }

  setPaused(val) {
    if (this.game.completed) return;
    this.paused = val;
    this.pauseOverlayEl.classList.toggle('hidden', !this.paused);
    this.pauseOverlayEl.setAttribute('aria-hidden', String(!this.paused));
    this.iconPauseEl.classList.toggle('hidden', this.paused);
    this.iconPlayEl.classList.toggle('hidden', !this.paused);
  }

  startTimer() {
    if (this.timerId) clearInterval(this.timerId);
    this.timerId = setInterval(() => {
      if (
        !this.paused &&
        !this.game.completed &&
        document.visibilityState === 'visible' &&
        !this.hasOpenModal()
      ) {
        this.game.elapsedSeconds++;
        this.renderStatsStrip();
        if (this.game.elapsedSeconds % 5 === 0) {
          this.saveGame();
        }
      }
    }, 1000);
  }

  hasOpenModal() {
    return Array.from(document.querySelectorAll('.modal')).some(
      (m) => !m.classList.contains('hidden')
    );
  }

  getUserSolvedCount() {
    const hinted = new Set(this.game.hintedCells || []);
    let correctCells = 0;
    for (let i = 0; i < 81; i++) {
      if (
        this.game.puzzle[i] === 0 &&
        this.game.board[i] === this.game.solution[i] &&
        !hinted.has(i)
      ) {
        correctCells++;
      }
    }
    return correctCells;
  }

  getLiveScore() {
    if (this.game.completed && typeof this.game.finalScore === 'number') {
      return this.game.finalScore;
    }
    return calculateScore({
      difficulty: this.game.difficulty,
      elapsedSeconds: this.game.elapsedSeconds,
      mistakes: this.game.mistakes,
      hints: this.game.hints,
      correctCells: this.getUserSolvedCount(),
      totalEmptyCells: this.game.totalEmptyCells,
    });
  }

  handleVictory() {
    this.game.completed = true;
    const finalScore = calculateScore({
      difficulty: this.game.difficulty,
      elapsedSeconds: this.game.elapsedSeconds,
      mistakes: this.game.mistakes,
      hints: this.game.hints,
      correctCells: this.getUserSolvedCount(),
      totalEmptyCells: this.game.totalEmptyCells,
    });
    this.game.finalScore = finalScore;
    this.saveGame();

    const diffStats = this.stats[this.game.difficulty] || { won: 0, bestScore: 0, bestTime: null };
    const isNewBest = finalScore > diffStats.bestScore;
    diffStats.won++;
    if (isNewBest) diffStats.bestScore = finalScore;
    if (diffStats.bestTime === null || this.game.elapsedSeconds < diffStats.bestTime) {
      diffStats.bestTime = this.game.elapsedSeconds;
    }
    this.stats[this.game.difficulty] = diffStats;
    this.saveStats();

    document.getElementById('victory-score').textContent = finalScore.toLocaleString();
    document.getElementById('victory-diff').textContent = DIFFICULTIES[this.game.difficulty].label;
    document.getElementById('victory-time').textContent = formatTime(this.game.elapsedSeconds);
    document.getElementById('victory-mistakes').textContent = String(this.game.mistakes);
    document.getElementById('victory-hints').textContent = String(this.game.hints);
    document.getElementById('victory-best-badge').classList.toggle('hidden', !isNewBest);

    this.renderStatsStrip();
    this.openModal('modal-victory');
  }

  renderAll() {
    this.renderStatsStrip();
    this.renderBoard();
    this.renderActionBar();
    this.renderNumberPad();
  }

  renderStatsStrip() {
    const diffCfg = DIFFICULTIES[this.game.difficulty] || DIFFICULTIES.easy;
    this.statDifficultyEl.textContent = diffCfg.label;
    this.statMistakesEl.textContent = String(this.game.mistakes);
    this.statScoreEl.textContent = this.getLiveScore().toLocaleString();
    this.statTimeEl.textContent = formatTime(this.game.elapsedSeconds);
  }

  renderActionBar() {
    this.btnNotesEl.classList.toggle('is-active', this.notesMode);
    this.btnNotesEl.setAttribute('aria-pressed', String(this.notesMode));
    this.notesBadgeEl.textContent = this.notesMode ? 'ON' : 'OFF';
    this.notesBadgeEl.classList.toggle('is-on', this.notesMode);
  }

  renderBoard() {
    const selectedVal =
      this.selectedIdx !== null ? this.game.board[this.selectedIdx] : 0;
    const selRow = this.selectedIdx !== null ? Math.floor(this.selectedIdx / 9) : -1;
    const selCol = this.selectedIdx !== null ? this.selectedIdx % 9 : -1;
    const selBoxRow = Math.floor(selRow / 3);
    const selBoxCol = Math.floor(selCol / 3);

    for (let i = 0; i < 81; i++) {
      const cellEl = this.cellEls[i];
      const val = this.game.board[i];
      const isGiven = this.game.puzzle[i] !== 0;
      const row = Math.floor(i / 9);
      const col = i % 9;
      const isPeer =
        this.selectedIdx !== null &&
        i !== this.selectedIdx &&
        (row === selRow ||
          col === selCol ||
          (Math.floor(row / 3) === selBoxRow && Math.floor(col / 3) === selBoxCol));

      const isSameNumber =
        selectedVal !== 0 && val === selectedVal && i !== this.selectedIdx;

      const isError =
        this.settings.highlightErrors &&
        !isGiven &&
        val !== 0 &&
        (val !== this.game.solution[i] || hasConflict(this.game.board, i, val));

      cellEl.className = 'cell';
      if (isGiven) cellEl.classList.add('is-given');
      else if (val !== 0) cellEl.classList.add('is-user');

      if (isPeer) cellEl.classList.add('is-peer');
      if (isSameNumber) cellEl.classList.add('is-same-number');
      if (i === this.selectedIdx) cellEl.classList.add('is-selected');
      if (isError) cellEl.classList.add('is-error');

      if (val !== 0) {
        cellEl.textContent = String(val);
      } else {
        const mask = this.game.notes[i];
        if (mask) {
          const grid = document.createElement('div');
          grid.className = 'notes-grid';
          for (let d = 1; d <= 9; d++) {
            const span = document.createElement('span');
            span.className = 'note-num';
            if (mask & (1 << d)) {
              span.textContent = String(d);
              if (selectedVal === d) {
                span.classList.add('is-highlighted-note');
              }
            }
            grid.appendChild(span);
          }
          cellEl.innerHTML = '';
          cellEl.appendChild(grid);
        } else {
          cellEl.textContent = '';
        }
      }
    }
  }

  renderNumberPad() {
    const counts = countDigits(this.game.board);
    const activeDigit =
      this.selectedIdx !== null ? this.game.board[this.selectedIdx] : 0;

    for (let d = 1; d <= 9; d++) {
      const count = counts[d];
      const complete = count >= 9;
      const tile = this.tileEls[d];
      const countEl = this.tileCountEls[d];

      tile.classList.toggle('is-complete', complete);
      tile.classList.toggle('is-active-digit', activeDigit === d);
      countEl.textContent = `${count}/9`;
      countEl.classList.toggle('is-complete', complete);
    }
  }

  renderStatsModal() {
    const container = document.getElementById('stats-content');
    container.innerHTML = `
      <div class="stats-row header">
        <span>Difficulty</span>
        <span>Solved</span>
        <span>Best Score</span>
        <span>Best Time</span>
      </div>
    `;

    for (const [id, cfg] of Object.entries(DIFFICULTIES)) {
      const s = this.stats[id] || { won: 0, bestScore: 0, bestTime: null };
      const row = document.createElement('div');
      row.className = 'stats-row';
      row.innerHTML = `
        <strong>${cfg.label}</strong>
        <span>${s.won}</span>
        <span>${s.bestScore ? s.bestScore.toLocaleString() : '—'}</span>
        <span>${s.bestTime !== null ? formatTime(s.bestTime) : '—'}</span>
      `;
      container.appendChild(row);
    }
  }

  applyTheme() {
    const isDark = this.settings.theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    this.iconMoonEl.classList.toggle('hidden', isDark);
    this.iconSunEl.classList.toggle('hidden', !isDark);
  }

  syncSettingsUI() {
    this.optHighlightErrors.checked = this.settings.highlightErrors;
    this.optAutoNotes.checked = this.settings.autoNotes;
    this.optHaptics.checked = this.settings.haptics;
    this.updateOnlineLabel();
  }

  updateOnlineLabel() {
    if (!window.isSecureContext) {
      this.offlineLabelEl.textContent = 'Serve over HTTPS (or localhost) to install offline';
      return;
    }
    this.offlineLabelEl.textContent = navigator.onLine
      ? 'Online & cached for offline play'
      : 'Playing offline (all features active)';
  }

  openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Service worker registration failed (e.g., non-HTTPS local file)
      });
    }
  }
}

new SudokuApp();
