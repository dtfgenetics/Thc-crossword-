import { BLACK, renumberAndSortWords, trimGridBounds } from './format.js';
import { shuffle } from './random.js';

export function generateLocalLayout(words, random = Math.random) {
  if (!words.length) return null;
  const size = 41;
  const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => ''));
  const ordered = shuffle(words, random).sort((a, b) => b.answer.length - a.answer.length);
  const placed = [];
  let position = 1;
  const first = ordered[0];
  placed.push(placeWord(grid, first, 20 - Math.floor(first.answer.length / 2), 20, 'across', position++));

  for (const word of ordered.slice(1)) {
    const placement = bestPlacement(grid, placed, word);
    if (placement) placed.push(placeWord(grid, word, placement.x, placement.y, placement.direction, position++));
  }

  return cropGrid(grid, placed, words.length);
}

export function bestPlacement(grid, placed, word) {
  let best = null;
  const currentBounds = placedBounds(placed);
  for (const existing of placed) {
    for (let i = 0; i < word.answer.length; i++) {
      for (let j = 0; j < existing.answer.length; j++) {
        if (word.answer[i] !== existing.answer[j]) continue;
        const direction = existing.orientation === 'across' ? 'down' : 'across';
        const x = existing.startx - 1 + (existing.orientation === 'across' ? j : 0) - (direction === 'across' ? i : 0);
        const y = existing.starty - 1 + (existing.orientation === 'down' ? j : 0) - (direction === 'down' ? i : 0);
        const candidate = canPlace(grid, word.answer, x, y, direction);
        if (!candidate) continue;
        const compactness = placementCompactness(currentBounds, x, y, direction, word.answer.length);
        if (
          !best
          || candidate.crossings > best.crossings
          || (candidate.crossings === best.crossings && compactness < best.compactness)
        ) {
          best = { x, y, direction, crossings: candidate.crossings, compactness };
        }
      }
    }
  }
  return best;
}

function placedBounds(placed) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const word of placed) {
    const dx = word.orientation === 'across' ? 1 : 0;
    const dy = word.orientation === 'down' ? 1 : 0;
    const x0 = word.startx - 1;
    const y0 = word.starty - 1;
    const x1 = x0 + dx * (word.answer.length - 1);
    const y1 = y0 + dy * (word.answer.length - 1);
    if (x0 < minX) minX = x0;
    if (y0 < minY) minY = y0;
    if (x1 > maxX) maxX = x1;
    if (y1 > maxY) maxY = y1;
  }
  return { minX, minY, maxX, maxY };
}

function placementCompactness(bounds, x, y, direction, length) {
  const dx = direction === 'across' ? 1 : 0;
  const dy = direction === 'down' ? 1 : 0;
  const minX = Math.min(bounds.minX, x);
  const minY = Math.min(bounds.minY, y);
  const maxX = Math.max(bounds.maxX, x + dx * (length - 1));
  const maxY = Math.max(bounds.maxY, y + dy * (length - 1));
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  // Prefer compact area and slightly favor square/portrait shapes over wide banners.
  return width * height + Math.max(0, width - height) * 4;
}

export function canPlace(grid, answer, x, y, direction) {
  const dx = direction === 'across' ? 1 : 0;
  const dy = direction === 'down' ? 1 : 0;
  if (cell(grid, x - dx, y - dy)) return false;
  if (cell(grid, x + dx * answer.length, y + dy * answer.length)) return false;
  let crossings = 0;
  for (let i = 0; i < answer.length; i++) {
    const cx = x + dx * i;
    const cy = y + dy * i;
    const existing = cell(grid, cx, cy);
    if (existing === null || (existing && existing !== answer[i])) return false;
    if (existing === answer[i]) crossings++;
    if (!existing && direction === 'across' && (cell(grid, cx, cy - 1) || cell(grid, cx, cy + 1))) return false;
    if (!existing && direction === 'down' && (cell(grid, cx - 1, cy) || cell(grid, cx + 1, cy))) return false;
  }
  return { crossings };
}

export function placeWord(grid, word, x, y, orientation, position) {
  const dx = orientation === 'across' ? 1 : 0;
  const dy = orientation === 'down' ? 1 : 0;
  for (let i = 0; i < word.answer.length; i++) grid[y + dy * i][x + dx * i] = word.answer[i];
  return { ...word, startx: x + 1, starty: y + 1, orientation, position };
}

export function cropGrid(grid, placed, submittedCount) {
  if (!placed.length) return null;
  const trimmed = trimGridBounds(grid, placed, { pad: 0 });
  if (!trimmed.rows || !trimmed.cols) return null;
  return {
    grid: trimmed.grid,
    rows: trimmed.rows,
    cols: trimmed.cols,
    words: trimmed.words,
    submittedCount,
    placedCount: trimmed.words.length,
    source: 'local-layout-engine'
  };
}

export function renumberWords(words) {
  return renumberAndSortWords(words);
}

function cell(grid, x, y) {
  if (x < 0 || y < 0 || y >= grid.length || x >= grid[0].length) return null;
  return grid[y][x];
}
