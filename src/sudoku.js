/**
 * Core Sudoku engine: puzzle generation, unique-solution solver,
 * and human-technique logical grader (Easy -> Expert).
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
    clues: 32,
    baseScore: 1600,
    multiplier: 1.6,
    parSeconds: 420,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    clues: 26,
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

const TIER_RANK = { easy: 1, medium: 2, hard: 3, expert: 4 };

// Precompute all 27 units (9 rows, 9 cols, 9 boxes) and peer lists for fast logical solving
const UNITS = [];
for (let r = 0; r < 9; r++) {
  UNITS.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
}
for (let c = 0; c < 9; c++) {
  UNITS.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
}
for (let br = 0; br < 3; br++) {
  for (let bc = 0; bc < 3; bc++) {
    const box = [];
    for (let i = 0; i < 9; i++) {
      box.push((br * 3 + Math.floor(i / 3)) * 9 + (bc * 3 + (i % 3)));
    }
    UNITS.push(box);
  }
}

const PEERS = Array.from({ length: 81 }, (_, idx) => {
  const row = Math.floor(idx / 9);
  const col = idx % 9;
  const br = Math.floor(row / 3) * 3;
  const bc = Math.floor(col / 3) * 3;
  const set = new Set();
  for (let i = 0; i < 9; i++) {
    set.add(row * 9 + i);
    set.add(i * 9 + col);
    set.add((br + Math.floor(i / 3)) * 9 + (bc + (i % 3)));
  }
  set.delete(idx);
  return Array.from(set);
});

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getCandidatesMask(board, idx) {
  let used = 0;
  for (const p of PEERS[idx]) {
    const v = board[p];
    if (v) used |= 1 << v;
  }
  return (~used) & 0x3fe;
}

function popcount(mask) {
  let c = 0;
  while (mask) {
    mask &= mask - 1;
    c++;
  }
  return c;
}

export function maskToDigits(mask) {
  const digits = [];
  for (let d = 1; d <= 9; d++) {
    if (mask & (1 << d)) digits.push(d);
  }
  return digits;
}

/**
 * Solve board using MRV backtracking.
 * Returns { count, solution } with count capped at `limit`.
 */
export function solveBoard(board, { limit = 2, randomize = false } = {}) {
  const work = board.slice();
  let count = 0;
  let firstSolution = null;

  function backtrack() {
    if (count >= limit) return;

    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (work[i] !== 0) continue;
      const mask = getCandidatesMask(work, i);
      const c = popcount(mask);
      if (c === 0) return;
      if (c < bestCount) {
        bestCount = c;
        bestIdx = i;
        bestMask = mask;
        if (c === 1) break;
      }
    }

    if (bestIdx === -1) {
      count++;
      if (!firstSolution) firstSolution = work.slice();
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
 * Grade a puzzle by applying human-style logical solving techniques in order of difficulty:
 * - easy: Naked Singles, Hidden Singles
 * - medium: Locked Candidates (Pointing / Claiming), Naked Pairs
 * - hard: Hidden Pairs, Naked Triples, X-Wing
 * - expert: Requires techniques beyond Hard (Swordfish, XY-Wing, Chains, etc.)
 *
 * Returns { tier: 'easy'|'medium'|'hard'|'expert', solvedLogically: boolean, maxTechnique: string }.
 */
export function gradePuzzle(puzzle) {
  const board = puzzle.slice();
  const cands = new Array(81).fill(0);
  for (let i = 0; i < 81; i++) {
    if (board[i] === 0) {
      cands[i] = getCandidatesMask(board, i);
    }
  }

  let maxTier = 1;
  let maxTechnique = 'Naked Single';

  const recordTier = (tier, name) => {
    if (tier > maxTier) {
      maxTier = tier;
      maxTechnique = name;
    }
  };

  const placeDigit = (idx, digit) => {
    board[idx] = digit;
    cands[idx] = 0;
    const bit = ~(1 << digit);
    for (const p of PEERS[idx]) {
      cands[p] &= bit;
    }
  };

  // Tier 1: Naked Singles & Hidden Singles
  const applySingles = () => {
    for (let i = 0; i < 81; i++) {
      if (board[i] === 0 && popcount(cands[i]) === 1) {
        const d = maskToDigits(cands[i])[0];
        placeDigit(i, d);
        return true;
      }
    }
    for (const unit of UNITS) {
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << d;
        let target = -1;
        let count = 0;
        for (const idx of unit) {
          if (board[idx] === 0 && (cands[idx] & bit)) {
            target = idx;
            count++;
            if (count > 1) break;
          }
        }
        if (count === 1) {
          placeDigit(target, d);
          recordTier(1, 'Hidden Single');
          return true;
        }
      }
    }
    return false;
  };

  // Tier 2: Locked Candidates (Pointing & Claiming) + Naked Pairs
  const applyLockedCandidates = () => {
    let changed = false;
    // Pointing: inside each box (units 18..26), check if digit is confined to one row or col
    for (let b = 18; b < 27; b++) {
      const box = UNITS[b];
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << d;
        let rows = 0;
        let cols = 0;
        let count = 0;
        for (const idx of box) {
          if (board[idx] === 0 && (cands[idx] & bit)) {
            rows |= 1 << Math.floor(idx / 9);
            cols |= 1 << (idx % 9);
            count++;
          }
        }
        if (count >= 2) {
          if (popcount(rows) === 1) {
            const r = Math.log2(rows);
            for (const idx of UNITS[r]) {
              if (!box.includes(idx) && (cands[idx] & bit)) {
                cands[idx] &= ~bit;
                changed = true;
              }
            }
          }
          if (popcount(cols) === 1) {
            const c = Math.log2(cols);
            for (const idx of UNITS[9 + c]) {
              if (!box.includes(idx) && (cands[idx] & bit)) {
                cands[idx] &= ~bit;
                changed = true;
              }
            }
          }
        }
      }
    }
    // Claiming: inside each row/col (units 0..17), check if digit is confined to one box
    for (let u = 0; u < 18; u++) {
      const line = UNITS[u];
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << d;
        let boxes = 0;
        let count = 0;
        for (const idx of line) {
          if (board[idx] === 0 && (cands[idx] & bit)) {
            const boxId = Math.floor(Math.floor(idx / 9) / 3) * 3 + Math.floor((idx % 9) / 3);
            boxes |= 1 << boxId;
            count++;
          }
        }
        if (count >= 2 && popcount(boxes) === 1) {
          const boxId = Math.log2(boxes);
          for (const idx of UNITS[18 + boxId]) {
            if (!line.includes(idx) && (cands[idx] & bit)) {
              cands[idx] &= ~bit;
              changed = true;
            }
          }
        }
      }
    }
    if (changed) recordTier(2, 'Locked Candidates');
    return changed;
  };

  const applyNakedPairs = () => {
    let changed = false;
    for (const unit of UNITS) {
      const pairs = new Map();
      for (const idx of unit) {
        if (board[idx] === 0 && popcount(cands[idx]) === 2) {
          const m = cands[idx];
          if (!pairs.has(m)) pairs.set(m, []);
          pairs.get(m).push(idx);
        }
      }
      for (const [mask, cells] of pairs.entries()) {
        if (cells.length === 2) {
          for (const idx of unit) {
            if (board[idx] === 0 && !cells.includes(idx) && (cands[idx] & mask)) {
              cands[idx] &= ~mask;
              changed = true;
            }
          }
        }
      }
    }
    if (changed) recordTier(2, 'Naked Pair');
    return changed;
  };

  // Tier 3: Hidden Pairs, Naked Triples, X-Wing
  const applyHiddenPairs = () => {
    let changed = false;
    for (const unit of UNITS) {
      const digitCells = Array.from({ length: 10 }, () => []);
      for (const idx of unit) {
        if (board[idx] !== 0) continue;
        for (let d = 1; d <= 9; d++) {
          if (cands[idx] & (1 << d)) digitCells[d].push(idx);
        }
      }
      for (let d1 = 1; d1 <= 8; d1++) {
        if (digitCells[d1].length !== 2) continue;
        for (let d2 = d1 + 1; d2 <= 9; d2++) {
          if (
            digitCells[d2].length === 2 &&
            digitCells[d1][0] === digitCells[d2][0] &&
            digitCells[d1][1] === digitCells[d2][1]
          ) {
            const pairMask = (1 << d1) | (1 << d2);
            for (const idx of digitCells[d1]) {
              if ((cands[idx] & ~pairMask) !== 0) {
                cands[idx] &= pairMask;
                changed = true;
              }
            }
          }
        }
      }
    }
    if (changed) recordTier(3, 'Hidden Pair');
    return changed;
  };

  const applyNakedTriples = () => {
    let changed = false;
    for (const unit of UNITS) {
      const candidates = unit.filter(
        (idx) => board[idx] === 0 && popcount(cands[idx]) >= 2 && popcount(cands[idx]) <= 3
      );
      if (candidates.length < 3) continue;
      for (let a = 0; a < candidates.length - 2; a++) {
        for (let b = a + 1; b < candidates.length - 1; b++) {
          for (let c = b + 1; c < candidates.length; c++) {
            const union = cands[candidates[a]] | cands[candidates[b]] | cands[candidates[c]];
            if (popcount(union) === 3) {
              const tripleSet = new Set([candidates[a], candidates[b], candidates[c]]);
              for (const idx of unit) {
                if (board[idx] === 0 && !tripleSet.has(idx) && (cands[idx] & union)) {
                  cands[idx] &= ~union;
                  changed = true;
                }
              }
            }
          }
        }
      }
    }
    if (changed) recordTier(3, 'Naked Triple');
    return changed;
  };

  const applyXWing = () => {
    let changed = false;
    for (let d = 1; d <= 9; d++) {
      const bit = 1 << d;
      // Row-based X-Wing
      const rowCols = [];
      for (let r = 0; r < 9; r++) {
        const cols = [];
        for (let c = 0; c < 9; c++) {
          const idx = r * 9 + c;
          if (board[idx] === 0 && (cands[idx] & bit)) cols.push(c);
        }
        if (cols.length === 2) rowCols.push({ r, c1: cols[0], c2: cols[1] });
      }
      for (let i = 0; i < rowCols.length - 1; i++) {
        for (let j = i + 1; j < rowCols.length; j++) {
          if (rowCols[i].c1 === rowCols[j].c1 && rowCols[i].c2 === rowCols[j].c2) {
            for (let r = 0; r < 9; r++) {
              if (r === rowCols[i].r || r === rowCols[j].r) continue;
              for (const c of [rowCols[i].c1, rowCols[i].c2]) {
                const idx = r * 9 + c;
                if (board[idx] === 0 && (cands[idx] & bit)) {
                  cands[idx] &= ~bit;
                  changed = true;
                }
              }
            }
          }
        }
      }
    }
    if (changed) recordTier(3, 'X-Wing');
    return changed;
  };

  while (true) {
    if (applySingles()) continue;
    if (applyLockedCandidates()) continue;
    if (applyNakedPairs()) continue;
    if (applyHiddenPairs()) continue;
    if (applyNakedTriples()) continue;
    if (applyXWing()) continue;
    break;
  }

  const solvedLogically = board.every((v) => v !== 0);
  if (!solvedLogically) {
    recordTier(4, 'Advanced / Chains');
  }

  const tierName =
    maxTier === 1 ? 'easy' : maxTier === 2 ? 'medium' : maxTier === 3 ? 'hard' : 'expert';

  return { tier: tierName, solvedLogically, maxTechnique };
}

export function generateSolvedBoard() {
  const empty = new Array(81).fill(0);
  const { solution } = solveBoard(empty, { limit: 1, randomize: true });
  return solution;
}

/**
 * Build a single unique-solution puzzle down to `targetClues`.
 */
function buildCandidatePuzzle(targetClues) {
  const solution = generateSolvedBoard();
  const puzzle = solution.slice();
  const indices = shuffle(Array.from({ length: 81 }, (_, i) => i));
  let remaining = 81;

  for (const idx of indices) {
    if (remaining <= targetClues) break;
    const backup = puzzle[idx];
    puzzle[idx] = 0;
    const { count } = solveBoard(puzzle, { limit: 2, randomize: false });
    if (count !== 1) {
      puzzle[idx] = backup;
    } else {
      remaining--;
    }
  }

  return { puzzle, solution };
}

/**
 * Generate a Sudoku puzzle calibrated by human-solving technique tier.
 */
export function generatePuzzle(difficultyId = 'easy') {
  const config = DIFFICULTIES[difficultyId] || DIFFICULTIES.easy;
  const targetRank = TIER_RANK[config.id];

  let bestMatch = null;
  let bestDiff = 99;
  const maxAttempts = config.id === 'easy' ? 10 : 35;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const { puzzle, solution } = buildCandidatePuzzle(config.clues);
    const grade = gradePuzzle(puzzle);
    const rank = TIER_RANK[grade.tier];

    if (rank === targetRank) {
      return {
        puzzle,
        solution,
        difficulty: config.id,
        technique: grade.maxTechnique,
      };
    }

    const diff = Math.abs(rank - targetRank);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestMatch = { puzzle, solution, technique: grade.maxTechnique };
    }
  }

  return {
    puzzle: bestMatch.puzzle,
    solution: bestMatch.solution,
    difficulty: config.id,
    technique: bestMatch.technique,
  };
}

export function hasConflict(board, idx, value) {
  if (!value) return false;
  for (const p of PEERS[idx]) {
    if (board[p] === value) return true;
  }
  return false;
}

export function isBoardSolved(board, solution) {
  for (let i = 0; i < 81; i++) {
    if (board[i] !== solution[i]) return false;
  }
  return true;
}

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
