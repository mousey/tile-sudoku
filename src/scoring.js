/**
 * Scoring engine for Sudoku puzzles.
 * Rewards higher difficulty and faster solve times, while penalizing mistakes and hints.
 */

import { DIFFICULTIES } from './sudoku.js';

/**
 * Compute the final or live score for a puzzle.
 *
 * Design goals:
 * - Quick solve on Hard/Expert always scores higher than a slow solve on Easy.
 * - Faster solve on the same difficulty yields a higher score.
 * - Mistakes and hints reduce the score modestly without ever dropping below a floor.
 *
 * @param {object} params
 * @param {string} params.difficulty - 'easy' | 'medium' | 'hard' | 'expert'
 * @param {number} params.elapsedSeconds - Active solving time in seconds
 * @param {number} [params.mistakes=0] - Number of wrong entries made
 * @param {number} [params.hints=0] - Number of hints used
 * @param {number} [params.correctCells=81] - Number of correctly filled cells (for live score)
 * @param {number} [params.totalEmptyCells=45] - Initial empty cells count
 * @returns {number} Integer score >= 0
 */
export function calculateScore({
  difficulty = 'easy',
  elapsedSeconds = 0,
  mistakes = 0,
  hints = 0,
  correctCells = null,
  totalEmptyCells = null,
}) {
  const config = DIFFICULTIES[difficulty] || DIFFICULTIES.easy;
  const safeTime = Math.max(1, Math.floor(elapsedSeconds));

  // Speed factor: ranges from 1.5x (instant) down to 0.45x (very slow)
  // Using smooth rational decay anchored at parSeconds (1.0x at parSeconds)
  const par = config.parSeconds;
  const speedRatio = par / (par + Math.max(0, safeTime - par * 0.35));
  const speedMultiplier = Math.max(0.45, Math.min(1.5, 0.45 + 1.05 * speedRatio));

  // Raw potential score for full completion
  const rawFullScore = config.baseScore * speedMultiplier;

  // Penalties scaled by difficulty so mistakes matter fairly
  const mistakePenalty = mistakes * Math.round(90 * config.multiplier);
  const hintPenalty = hints * Math.round(140 * config.multiplier);

  let completionRatio = 1;
  if (
    typeof correctCells === 'number' &&
    typeof totalEmptyCells === 'number' &&
    totalEmptyCells > 0
  ) {
    completionRatio = Math.max(0, Math.min(1, correctCells / totalEmptyCells));
  }

  const floor = Math.round(config.baseScore * 0.25 * completionRatio);
  const computed = Math.round(rawFullScore * completionRatio) - mistakePenalty - hintPenalty;

  return Math.max(completionRatio === 0 ? 0 : floor, computed);
}

/**
 * Format seconds as MM:SS or H:MM:SS.
 */
export function formatTime(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const mm = String(mins).padStart(hours > 0 ? 2 : 1, '0');
  const ss = String(secs).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}
