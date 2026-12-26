import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  auditPrintableCrossword,
  renderAnswerKeySheetHtml,
  renderPrintablePacketHtml,
  renderPuzzleSheetHtml,
  trimGridBounds
} from '../src/crossword/printable.js';

const MINI_PUZZLE = {
  id: '2026-12-26-qa',
  title: 'Cannabis Cultivation QA',
  date: '2026-12-26',
  theme: { id: 'cultivation', name: 'Cultivation Basics' },
  rows: 6,
  cols: 6,
  grid: [
    ['.', '.', '.', '.', '.', '.'],
    ['.', 'C', 'O', 'L', 'A', '.'],
    ['.', 'U', '.', 'E', '.', '.'],
    ['.', 'R', '.', 'A', '.', '.'],
    ['.', 'E', '.', 'F', '.', '.'],
    ['.', '.', '.', '.', '.', '.']
  ],
  words: [
    { position: 1, orientation: 'across', startx: 2, starty: 2, clue: 'Top bud cluster on a branch', answer: 'COLA' },
    { position: 1, orientation: 'down', startx: 2, starty: 2, clue: 'Slow jar aging after drying', answer: 'CURE' },
    { position: 2, orientation: 'down', startx: 4, starty: 2, clue: 'Canopy solar panel', answer: 'LEAF' }
  ],
  clues: {
    across: [
      { position: 1, orientation: 'across', startx: 2, starty: 2, clue: 'Top bud cluster on a branch', answer: 'COLA' }
    ],
    down: [
      { position: 2, orientation: 'down', startx: 4, starty: 2, clue: 'Canopy solar panel', answer: 'LEAF' },
      { position: 1, orientation: 'down', startx: 2, starty: 2, clue: 'Slow jar aging after drying', answer: 'CURE' }
    ]
  }
};

describe('printable large-print worksheet and 6-point QA', () => {
  it('trims outer all-black margins to reduce dead whitespace', () => {
    expect(trimGridBounds(MINI_PUZZLE)).toEqual({
      offsetX: 1,
      offsetY: 1,
      rows: 4,
      cols: 4
    });
  });

  it('passes all 6 QA checks and includes THC branding and ink-friendly blocked squares', () => {
    const puzzleHtml = renderPuzzleSheetHtml(MINI_PUZZLE);
    const keyHtml = renderAnswerKeySheetHtml(MINI_PUZZLE);
    const packetHtml = renderPrintablePacketHtml(MINI_PUZZLE);

    expect(puzzleHtml).toContain('THC — Teaching Healthy Cultivation');
    expect(puzzleHtml).toContain('size: letter portrait');
    expect(puzzleHtml).toContain('repeating-linear-gradient');
    expect(puzzleHtml).not.toContain('class="cell-letter"');
    expect(keyHtml).toContain('Answer Key');
    expect(keyHtml).toContain('class="cell-letter"');
    expect(packetHtml).toContain('data-sheet="puzzle"');
    expect(packetHtml).toContain('data-sheet="answer-key"');

    const qa = auditPrintableCrossword(MINI_PUZZLE, puzzleHtml, keyHtml);
    expect(qa.ok).toBe(true);
    expect(qa.errors).toEqual([]);
    expect(qa.stats.wordCount).toBe(3);
    expect(qa.stats.crossings).toBe(2);
    expect(qa.stats.answerKeyCellsVerified).toBe(10);
  });

  it('verifies structural QA on published daily puzzle 2026-12-25.json and flags its cross-clue answer leaks', async () => {
    const filePath = path.resolve('public/puzzles/daily/2026-12-25.json');
    const puzzle = JSON.parse(await fs.readFile(filePath, 'utf8'));
    const puzzleHtml = renderPuzzleSheetHtml(puzzle);
    const keyHtml = renderAnswerKeySheetHtml(puzzle);
    const qa = auditPrintableCrossword(puzzle, puzzleHtml, keyHtml);
    expect(qa.ok).toBe(false);
    expect(qa.errors).toHaveLength(4);
    expect(qa.errors.every((msg) => msg.includes('leaks verbatim inside puzzle clue text'))).toBe(true);
    expect(qa.stats.wordCount).toBe(puzzle.words.length);
    expect(qa.stats.gridNumbersRendered).toBe(new Set(puzzle.words.map((w) => w.position)).size);
    expect(qa.stats.answerKeyCellsVerified).toBe(qa.stats.openCells);
  });

  it('catches duplicate numbers, mismatched crossings, missing numbers, leaked answers, and key mismatches', () => {
    const validPuzzleHtml = renderPuzzleSheetHtml(MINI_PUZZLE);
    const validKeyHtml = renderAnswerKeySheetHtml(MINI_PUZZLE);

    // 1. Duplicate clue number in same direction
    const dupPuzzle = structuredClone(MINI_PUZZLE);
    dupPuzzle.words[2].position = 1;
    expect(auditPrintableCrossword(dupPuzzle, validPuzzleHtml, validKeyHtml).errors.some((e) => e.includes('Duplicate clue number'))).toBe(true);

    // 2. Mismatched grid letter / crossing
    const mismatchPuzzle = structuredClone(MINI_PUZZLE);
    mismatchPuzzle.grid[1][1] = 'X';
    expect(auditPrintableCrossword(mismatchPuzzle, validPuzzleHtml, validKeyHtml).errors.some((e) => e.includes('Grid letter mismatch'))).toBe(true);

    // 3. Missing clue number in rendered puzzle grid
    const missingNumHtml = validPuzzleHtml.replace('data-clue-num="2"', 'data-clue-num="99"');
    expect(auditPrintableCrossword(MINI_PUZZLE, missingNumHtml, validKeyHtml).errors.some((e) => e.includes('missing from rendered puzzle grid'))).toBe(true);

    // 4. Accidental answer leak inside puzzle clue text
    const leakedHtml = validPuzzleHtml.replace('Top bud cluster on a branch', 'Main COLA cluster');
    expect(auditPrintableCrossword(MINI_PUZZLE, leakedHtml, validKeyHtml).errors.some((e) => e.includes('leaks verbatim'))).toBe(true);

    // 5. Answer key mismatch
    const badKeyHtml = validKeyHtml.replace('<span class="ak-answer">LEAF</span>', '<span class="ak-answer">STEM</span>');
    expect(auditPrintableCrossword(MINI_PUZZLE, validPuzzleHtml, badKeyHtml).errors.some((e) => e.includes('Answer key list mismatch'))).toBe(true);
  });
});
