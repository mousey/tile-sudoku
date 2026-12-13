/**
 * Core Sudoku engine: puzzle generation, unique-solution solver, and hint logic.
 * Works 100% offline in the browser and in Node.js for testing.
 */

export const DIFFICULTIES = {
  easy: {
    id: 'easy',
    label: 'Easy',
    clues: 40,
    baseScore: 1000,
    multiplier: 1.0,
    parSeconds: 240,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    clues: 33,
    baseScore: 1600,
    multiplier: 1.6,
    parSeconds: 420,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    clues: 27,
    baseScore: 2400,
    multiplier: 2.4,
    parSeconds: 660,
  },
  expert: {
    id: 'expert',
    label: 'Expert',
    clues: 23,
    baseScore: 3400,
    multiplier: 3.4,
    parSeconds: 900,
  },
};

/**
 * Shuffle an array in-place using Fisher-Yates.
 */
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Get bitmask of valid digits (1..9) for cell `idx` on `board` (length 81, 0 = empty).
 */
export function getCandidatesMask(board, idx) {
  const row = Math.floor(idx / 9);
  const col = idx % 9;
  const boxRow = Math.floor(row / 3) * 3;
  const boxCol = Math.floor(col / 3) * 3;

  let used = 0;
  for (let i = 0; i < 9; i++) {
    const rVal = board[row * 9 + i];
    if (rVal) used |= 1 << rVal;

    const cVal = board[i * 9 + col];
    if (cVal) used |= 1 << cVal;

    const bVal = board[(boxRow + Math.floor(i / 3)) * 9 + (boxCol + (i % 3))];
    if (bVal) used |= 1 << bVal;
  }

  return (~used) & 0x3fe; // bits 1..9
}

/**
 * Count set bits in a 9-bit mask.
 */
function popcount(mask) {
  let c = 0;
  while (mask) {
    mask &= mask - 1;
    c++;
  }
  return c;
}

/**
 * Extract digits 1..9 from a bitmask.
 */
export function maskToDigits(mask) {
  const digits = [];
  for (let d = 1; d <= 9; d++) {
    if (mask & (1 << d)) digits.push(d);
  }
  return digits;
}

/**
 * Solve board using MRV (Minimum Remaining Values) heuristic.
 * Returns { count, solution } where count is capped at `limit` (default 2 to check uniqueness).
 */
export function solveBoard(board, { limit = 2, randomize = false } = {}) {
  const work = board.slice();
  let count = 0;
  let firstSolution = null;

  function backtrack() {
    if (count >= limit) return;

    // Find empty cell with fewest candidates (MRV)
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (work[i] !== 0) continue;
      const mask = getCandidatesMask(work, i);
      const c = popcount(mask);
      if (c === 0) return; // dead end
      if (c < bestCount) {
        bestCount = c;
        bestIdx = i;
        bestMask = mask;
        if (c === 1) break;
      }
    }

    if (bestIdx === -1) {
      count++;
      if (!firstSolution) {
        firstSolution = work.slice();
      }
      return;
    }

    const digits = maskToDigits(bestMask);
    if (randomize) shuffle(digits);

    for (const d of digits) {
      work[bestIdx] = d;
      backtrack();
      if (count >= limit) break;
    }
    work[bestIdx] = 0;
  }

  backtrack();
  return { count, solution: firstSolution };
}

/**
 * Generate a complete, valid 9x9 Sudoku solution.
 */
export function generateSolvedBoard() {
  const empty = new Array(81).fill(0);
  const { solution } = solveBoard(empty, { limit: 1, randomize: true });
  return solution;
}

/**
 * Generate a Sudoku puzzle with a guaranteed unique solution for the given difficulty.
 * Returns { puzzle: number[], solution: number[], difficulty: string }.
 */
export function generatePuzzle(difficultyId = 'easy') {
  const config = DIFFICULTIES[difficultyId] || DIFFICULTIES.easy;
  const solution = generateSolvedBoard();
  const puzzle = solution.slice();

  // Symmetric or random cell removal while preserving uniqueness
  const indices = shuffle(Array.from({ length: 81 }, (_, i) => i));
  let remaining = 81;

  for (const idx of indices) {
    if (remaining <= config.clues) break;
    const backup = puzzle[idx];
    puzzle[idx] = 0;

    const { count } = solveBoard(puzzle, { limit: 2, randomize: false });
    if (count !== 1) {
      puzzle[idx] = backup;
    } else {
      remaining--;
    }
  }

  return {
    puzzle,
    solution,
    difficulty: config.id,
  };
}

/**
 * Check if placing `value` at `idx` conflicts with any existing cell in the same row, col, or 3x3 box.
 */
export function hasConflict(board, idx, value) {
  if (!value) return false;
  const row = Math.floor(idx / 9);
  const col = idx % 9;
  const boxRow = Math.floor(row / 3) * 3;
  const boxCol = Math.floor(col / 3) * 3;

  for (let i = 0; i < 9; i++) {
    const rIdx = row * 9 + i;
    if (rIdx !== idx && board[rIdx] === value) return true;

    const cIdx = i * 9 + col;
    if (cIdx !== idx && board[cIdx] === value) return true;

    const bIdx = (boxRow + Math.floor(i / 3)) * 9 + (boxCol + (i % 3));
    if (bIdx !== idx && board[bIdx] === value) return true;
  }
  return false;
}

/**
 * Check if the board is completely and validly filled.
 */
export function isBoardSolved(board, solution) {
  for (let i = 0; i < 81; i++) {
    if (board[i] !== solution[i]) return false;
  }
  return true;
}

/**
 * Count how many times each digit 1..9 appears on the board.
 * Returns an object { 1: count, ..., 9: count }.
 */
export function countDigits(board) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };
  for (let i = 0; i < 81; i++) {
    const v = board[i];
    if (v >= 1 && v <= 9) {
      counts[v]++;
    }
  }
  return counts;
}
