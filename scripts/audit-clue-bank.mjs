#!/usr/bin/env node
import fs from 'node:fs/promises';
import { validateClueBank } from '../src/crossword/validate.js';
import { normalizeAnswer } from '../src/crossword/format.js';
import { auditClueBankQuality } from '../src/crossword/clueQuality.js';
import { loadClueBank } from './load-clue-bank.mjs';

const bank = await loadClueBank();
const themes = JSON.parse(await fs.readFile('content/themes.json', 'utf8'));
const errors = validateClueBank(bank);
const approved = bank.filter((entry) => entry.approved !== false);
const quality = auditClueBankQuality(bank);
const categories = new Map();
for (const entry of approved) {
  const category = entry.category || 'Uncategorized';
  categories.set(category, (categories.get(category) || 0) + 1);
}

const uniqueAnswers = new Set();
for (const entry of approved) {
  const answer = normalizeAnswer(entry.answer);
  if (uniqueAnswers.has(answer)) errors.push(`Duplicate approved answer after normalization: ${entry.answer}`);
  uniqueAnswers.add(answer);
}

for (const theme of themes) {
  for (const category of theme.preferredCategories || []) {
    const count = categories.get(category) || 0;
    if (count === 0) errors.push(`Theme ${theme.id} references empty category: ${category}`);
  }
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}

console.log(`Approved clue entries: ${approved.length}`);
console.log(`Unique answers: ${uniqueAnswers.size}`);
console.log(`Themes: ${themes.length}`);
console.log('Categories:');
for (const [category, count] of [...categories.entries()].sort()) {
  console.log(`- ${category}: ${count}`);
}
console.log(`Style guide bank target: ${quality.uniqueAnswers}/${quality.targetMinBank} min (${quality.targetPreferredBank} preferred; ${quality.remainingToMinTarget} needed for min)`);
console.log(`Difficulty balance: easy=${quality.difficultyCounts.easy}, medium=${quality.difficultyCounts.medium}, hard=${quality.difficultyCounts.hard}, expert=${quality.difficultyCounts.expert}, other=${quality.difficultyCounts.other}`);
console.log(`Clue length chars: min=${quality.clueLength.min}, avg=${quality.clueLength.avg}, max=${quality.clueLength.max}, over100=${quality.clueLength.overRecommendedMax.length}`);
console.log(`Self-leaks: full=${quality.selfFullLeaks.length}, partial=${quality.selfPartialLeaks.length}`);
console.log(`Pairwise cross-clue leak pairs in bank: ${quality.crossClueLeaks.length}`);
if (quality.invalidDifficulties.length) {
  console.log(`Warning: invalid difficulty values: ${quality.invalidDifficulties.map((i) => i.answer).join(', ')}`);
}
if (quality.missingCategories.length) {
  console.log(`Warning: missing categories: ${quality.missingCategories.join(', ')}`);
}
if (process.argv.includes('--strict')) {
  const strictIssues = [
    ...quality.invalidDifficulties.map((i) => `Invalid difficulty: ${i.answer}`),
    ...quality.missingCategories.map((a) => `Missing category: ${a}`),
    ...quality.selfFullLeaks.map((l) => `Full self-leak: ${l.answer}`),
    ...quality.clueLength.overRecommendedMax.map((c) => `Over 100 chars: ${c.answer} (${c.length})`)
  ];
  if (strictIssues.length) {
    console.error('Strict clue bank audit failed:\n' + strictIssues.join('\n'));
    process.exit(1);
  }
}
