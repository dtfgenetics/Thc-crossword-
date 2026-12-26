#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  auditPrintableCrossword,
  renderAnswerKeySheetHtml,
  renderPuzzleSheetHtml
} from '../src/crossword/printable.js';

const targets = process.argv.slice(2);
const files = targets.length
  ? targets.map((file) => path.resolve(file))
  : [path.resolve('public/puzzles/current.json')];

let failed = 0;
for (const file of files) {
  const puzzle = JSON.parse(await fs.readFile(file, 'utf8'));
  const puzzleHtml = renderPuzzleSheetHtml(puzzle);
  const answerKeyHtml = renderAnswerKeySheetHtml(puzzle);
  const qa = auditPrintableCrossword(puzzle, puzzleHtml, answerKeyHtml);
  const label = path.relative(process.cwd(), file);
  if (!qa.ok) {
    failed += 1;
    console.error(`${label}: FAIL`);
    for (const err of qa.errors) console.error(`  - ${err}`);
  } else {
    console.log(`${label}: OK (${qa.stats.wordCount} words, ${qa.stats.gridNumbersRendered} numbers, ${qa.stats.crossings} crossings, ${qa.stats.answerKeyCellsVerified} key cells)`);
  }
}

if (failed > 0) process.exit(1);
