import { createRequire } from 'node:module';
import { BLACK, normalizeAnswer, trimGridBounds } from './format.js';

const require = createRequire(import.meta.url);

export function generatePublicLayout(words) {
  try {
    if (!words.length) return null;
    const clg = require('crossword-layout-generator');
    const layout = clg.generateLayout(words.map((word) => ({ answer: word.answer, clue: word.clue })));
    if (!layout?.result?.length || !layout?.table?.length) return null;
    const byAnswer = new Map(words.map((entry) => [normalizeAnswer(entry.answer), entry]));
    const placed = layout.result
      .filter((word) => word.orientation !== 'none')
      .map((word) => {
        const match = byAnswer.get(normalizeAnswer(word.answer));
        if (!match) return null;
        return { ...match, startx: Number(word.startx), starty: Number(word.starty), orientation: word.orientation, position: Number(word.position) };
      })
      .filter((word) => word && word.answer && Number.isFinite(word.startx) && Number.isFinite(word.starty));
    if (!placed.length) return null;
    const rawGrid = normalizePublicTable(layout.table);
    const trimmed = trimGridBounds(rawGrid, placed, { pad: 0 });
    if (!trimmed.rows || !trimmed.cols) return null;
    return {
      grid: trimmed.grid,
      rows: trimmed.rows,
      cols: trimmed.cols,
      words: trimmed.words,
      submittedCount: words.length,
      placedCount: trimmed.words.length,
      source: 'crossword-layout-generator'
    };
  } catch {
    return null;
  }
}

function normalizePublicTable(table) {
  return table.map((row) => Array.from(row).map((value) => normalizeAnswer(value)[0] || BLACK));
}
