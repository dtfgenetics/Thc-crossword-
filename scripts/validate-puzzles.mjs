#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { validatePuzzle } from '../src/crossword/validate.js';
import { findCrossClueLeaks } from '../src/crossword/clueQuality.js';

const strict = process.argv.includes('--strict');
const puzzleDir = path.resolve('public/puzzles');
const dailyDir = path.join(puzzleDir, 'daily');
const rootFiles = await fs.readdir(puzzleDir).catch(() => []);
const dailyFiles = await fs.readdir(dailyDir).catch(() => []);

const puzzleFiles = [
  ...rootFiles
    .filter((file) => /^\d{4}-W\d{2}\.json$/.test(file) || file === 'current.json')
    .map((file) => ({ label: file, filePath: path.join(puzzleDir, file) })),
  ...dailyFiles
    .filter((file) => /^\d{4}-\d{2}-\d{2}\.json$/.test(file) || file === 'current.json')
    .map((file) => ({ label: `daily/${file}`, filePath: path.join(dailyDir, file) }))
];

let failures = 0;
let legacyLeakFiles = 0;
let legacyUnsortedFiles = 0;
let totalLegacyLeaks = 0;

for (const file of puzzleFiles) {
  const puzzle = JSON.parse(await fs.readFile(file.filePath, 'utf8'));
  const errors = validatePuzzle(puzzle, {
    minPlacedRatio: 0.55,
    checkClueParity: strict,
    checkClueOrder: strict,
    checkCrossClueLeaks: strict
  });
  if (errors.length) {
    failures++;
    console.error(`${file.label}:`);
    for (const error of errors) console.error(`  - ${error}`);
  } else {
    const leaks = findCrossClueLeaks(puzzle.words || []);
    const orderErrors = validatePuzzle(puzzle, { minPlacedRatio: 0.55, checkClueOrder: true });
    if (leaks.length) {
      legacyLeakFiles++;
      totalLegacyLeaks += leaks.length;
    }
    if (orderErrors.length) legacyUnsortedFiles++;
    console.log(`${file.label}: OK`);
  }
}

if (!puzzleFiles.length) {
  console.error('No puzzle JSON files found.');
  process.exit(1);
}

if (failures) process.exit(1);
console.log(`Validated ${puzzleFiles.length} puzzle file(s).`);
if (!strict && (legacyLeakFiles || legacyUnsortedFiles)) {
  console.log(`Legacy advisory: ${legacyLeakFiles} file(s) contain cross-clue answer leaks (${totalLegacyLeaks} total); ${legacyUnsortedFiles} file(s) have unsorted clue arrays. Re-run with --strict to enforce on all files.`);
}
