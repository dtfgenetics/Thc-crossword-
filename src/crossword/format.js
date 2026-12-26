export const BLACK = '.';

export function normalizeAnswer(answer) {
  return String(answer || '')
    .replace(/&/g, 'AND')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase();
}

export function clueLength(answer) {
  return normalizeAnswer(answer).length;
}

export function groupWords(words) {
  return {
    across: words.filter((word) => word.orientation === 'across'),
    down: words.filter((word) => word.orientation === 'down')
  };
}

export function sortWords(words) {
  return [...words].sort((a, b) => a.position - b.position || a.orientation.localeCompare(b.orientation));
}

export function renumberAndSortWords(words) {
  const starts = [...new Set((words || []).map((word) => `${word.starty}:${word.startx}`))]
    .map((key) => key.split(':').map(Number))
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const numbers = new Map(starts.map(([y, x], index) => [`${y}:${x}`, index + 1]));
  for (const word of words || []) {
    word.position = numbers.get(`${word.starty}:${word.startx}`);
  }
  words.sort((a, b) => a.position - b.position || a.orientation.localeCompare(b.orientation));
  return words;
}

export function trimGridBounds(grid, words, { pad = 0 } = {}) {
  const rows = grid?.length || 0;
  const cols = grid?.[0]?.length || 0;
  if (!rows || !cols) return { grid: [], rows: 0, cols: 0, words: [] };

  let minX = cols;
  let maxX = -1;
  let minY = rows;
  let maxY = -1;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (grid[y][x] !== BLACK && grid[y][x] !== '') {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return { grid: [], rows: 0, cols: 0, words: [] };

  const padAmount = Math.max(0, Number(pad) || 0);
  minX = Math.max(0, minX - padAmount);
  minY = Math.max(0, minY - padAmount);
  maxX = Math.min(cols - 1, maxX + padAmount);
  maxY = Math.min(rows - 1, maxY + padAmount);

  const trimmedGrid = [];
  for (let y = minY; y <= maxY; y += 1) {
    trimmedGrid.push(grid[y].slice(minX, maxX + 1).map((value) => value || BLACK));
  }
  const shiftedWords = (words || []).map((word) => ({
    ...word,
    startx: word.startx - minX,
    starty: word.starty - minY
  }));
  renumberAndSortWords(shiftedWords);
  return {
    grid: trimmedGrid,
    rows: trimmedGrid.length,
    cols: trimmedGrid[0].length,
    words: shiftedWords
  };
}

export function countGridCrossings(words) {
  const across = new Set();
  const down = new Set();
  for (const word of words || []) {
    const answer = normalizeAnswer(word?.answer);
    const length = answer.length || Number(word?.length) || 0;
    for (let i = 0; i < length; i += 1) {
      const x = word.startx + (word.orientation === 'across' ? i : 0);
      const y = word.starty + (word.orientation === 'down' ? i : 0);
      (word.orientation === 'across' ? across : down).add(`${x},${y}`);
    }
  }
  let crossings = 0;
  for (const cell of across) {
    if (down.has(cell)) crossings += 1;
  }
  return crossings;
}

export function computeLayoutMetrics(layout) {
  const rows = Number(layout?.rows) || layout?.grid?.length || 0;
  const cols = Number(layout?.cols) || layout?.grid?.[0]?.length || 0;
  const area = rows * cols;
  const openCells = (layout?.grid || []).flat().filter((cell) => cell && cell !== BLACK).length;
  const crossings = countGridCrossings(layout?.words || []);
  const fillRatio = area > 0 ? Math.round((openCells / area) * 1000) / 1000 : 0;
  const aspectRatio = rows > 0 ? Math.round((cols / rows) * 100) / 100 : 1;
  return { rows, cols, area, openCells, fillRatio, crossings, aspectRatio };
}

export function puzzleSlug(week) {
  return String(week || '').trim().toUpperCase().replace(/[^0-9A-Z-]/g, '');
}
