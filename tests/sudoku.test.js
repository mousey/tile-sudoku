import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIFFICULTIES,
  generatePuzzle,
  gradePuzzle,
  solveBoard,
  hasConflict,
  isBoardSolved,
  countDigits,
} from '../src/sudoku.js';
import { calculateScore, formatTime } from '../src/scoring.js';

test('generatePuzzle produces valid unique-solution puzzles across all difficulties', () => {
  for (const diff of Object.keys(DIFFICULTIES)) {
    const { puzzle, solution, difficulty, technique } = generatePuzzle(diff);
    assert.equal(difficulty, diff);
    assert.ok(typeof technique === 'string' && technique.length > 0);
    const graded = gradePuzzle(puzzle);
    assert.ok(['easy', 'medium', 'hard', 'expert'].includes(graded.tier));
    assert.equal(puzzle.length, 81);
    assert.equal(solution.length, 81);

    // Every non-zero clue matches solution
    let clues = 0;
    for (let i = 0; i < 81; i++) {
      if (puzzle[i] !== 0) {
        clues++;
        assert.equal(puzzle[i], solution[i]);
      }
      assert.equal(hasConflict(solution, i, solution[i]), false);
    }

    assert.ok(clues >= DIFFICULTIES[diff].clues, `Expected >= ${DIFFICULTIES[diff].clues} clues for ${diff}, got ${clues}`);

    // Must have unique solution
    const solved = solveBoard(puzzle, { limit: 2 });
    assert.equal(solved.count, 1, `Expected unique solution for ${diff}`);
    assert.equal(isBoardSolved(solved.solution, solution), true);
  }
});

test('countDigits accurately counts digits 1..9', () => {
  const board = new Array(81).fill(0);
  board[0] = 5;
  board[1] = 5;
  board[10] = 9;
  const counts = countDigits(board);
  assert.equal(counts[5], 2);
  assert.equal(counts[9], 1);
  assert.equal(counts[1], 0);
});

test('calculateScore rewards higher difficulty and faster solve times', () => {
  const fastHard = calculateScore({ difficulty: 'hard', elapsedSeconds: 180 });
  const slowHard = calculateScore({ difficulty: 'hard', elapsedSeconds: 1200 });
  const fastEasy = calculateScore({ difficulty: 'easy', elapsedSeconds: 90 });
  const slowEasy = calculateScore({ difficulty: 'easy', elapsedSeconds: 900 });

  assert.ok(fastHard > slowHard, `fastHard (${fastHard}) > slowHard (${slowHard})`);
  assert.ok(fastEasy > slowEasy, `fastEasy (${fastEasy}) > slowEasy (${slowEasy})`);
  assert.ok(fastHard > slowEasy, `fastHard (${fastHard}) > slowEasy (${slowEasy})`);
  assert.ok(fastHard > fastEasy, `fastHard (${fastHard}) > fastEasy (${fastEasy})`);
});

test('calculateScore applies mistake and hint penalties fairly', () => {
  const clean = calculateScore({ difficulty: 'medium', elapsedSeconds: 300, mistakes: 0, hints: 0 });
  const withMistakes = calculateScore({ difficulty: 'medium', elapsedSeconds: 300, mistakes: 2, hints: 0 });
  const withHints = calculateScore({ difficulty: 'medium', elapsedSeconds: 300, mistakes: 0, hints: 2 });

  assert.ok(clean > withMistakes);
  assert.ok(clean > withHints);
});

test('formatTime formats seconds properly', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(65), '1:05');
  assert.equal(formatTime(3661), '1:01:01');
});
