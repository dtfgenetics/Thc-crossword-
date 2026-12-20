import { isValidIsoWeek } from './week.js';
import { isValidDailyDate } from './date.js';

export function classifyPuzzleId(value) {
  const id = String(value || '').trim();
  if (isValidDailyDate(id)) return { id, type: 'daily' };
  if (isValidIsoWeek(id)) return { id, type: 'weekly' };
  return null;
}

export function safePuzzleId(value) {
  return classifyPuzzleId(value)?.id || null;
}

function puzzleRoot() {
  return import.meta.env.MODE === 'scoped' ? `${import.meta.env.BASE_URL}puzzles` : '/puzzles';
}

export function puzzleArchivePath() {
  return `${puzzleRoot()}/index.json`;
}

export function puzzleJsonPath(id) {
  const puzzle = classifyPuzzleId(id);
  if (puzzle?.type === 'daily') return `${puzzleRoot()}/daily/${encodeURIComponent(puzzle.id)}.json`;
  if (puzzle?.type === 'weekly') return `${puzzleRoot()}/${encodeURIComponent(puzzle.id)}.json`;
  return `${puzzleRoot()}/current.json`;
}

export function puzzleExportBase(id) {
  const puzzle = classifyPuzzleId(id);
  if (puzzle?.type === 'daily') return `${puzzleRoot()}/daily/${encodeURIComponent(puzzle.id)}`;
  if (puzzle?.type === 'weekly') return `${puzzleRoot()}/${encodeURIComponent(puzzle.id)}`;
  return null;
}
