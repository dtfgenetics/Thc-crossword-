#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  auditPrintableCrossword,
  renderAnswerKeySheetHtml,
  renderPrintablePacketHtml,
  renderPuzzleSheetHtml
} from '../src/crossword/printable.js';

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

function findChromium() {
  for (const candidate of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']) {
    try {
      execFileSync('test', ['-x', candidate]);
      return candidate;
    } catch {
      // continue
    }
  }
  return null;
}

function hasCommand(cmd) {
  try {
    execFileSync('which', [cmd], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const inputPath = path.resolve(arg('input', 'public/puzzles/current.json'));
const outDir = path.resolve(arg('out', 'dist-printable'));
const renderPdf = !hasFlag('html-only');
const dpi = Number(arg('dpi', '200')) || 200;

const puzzle = JSON.parse(await fs.readFile(inputPath, 'utf8'));
const slug = String(arg('name', puzzle.id || 'crossword')).replace(/[^a-zA-Z0-9._-]/g, '-');

const puzzleHtml = renderPuzzleSheetHtml(puzzle);
const answerKeyHtml = renderAnswerKeySheetHtml(puzzle);
const packetHtml = renderPrintablePacketHtml(puzzle);

const qa = auditPrintableCrossword(puzzle, puzzleHtml, answerKeyHtml);
if (!qa.ok) {
  console.error(`Printable QA FAILED for ${inputPath}:`);
  for (const err of qa.errors) console.error(`- ${err}`);
  process.exit(1);
}

await fs.mkdir(outDir, { recursive: true });
const puzzleHtmlPath = path.join(outDir, `${slug}-puzzle.html`);
const keyHtmlPath = path.join(outDir, `${slug}-answer-key.html`);
const packetHtmlPath = path.join(outDir, `${slug}-packet.html`);
const qaJsonPath = path.join(outDir, `${slug}-qa.json`);

await Promise.all([
  fs.writeFile(puzzleHtmlPath, puzzleHtml),
  fs.writeFile(keyHtmlPath, answerKeyHtml),
  fs.writeFile(packetHtmlPath, packetHtml),
  fs.writeFile(qaJsonPath, JSON.stringify({ input: inputPath, ...qa }, null, 2))
]);

console.log(`Printable QA PASSED for ${slug}: ${qa.stats.wordCount} words (${qa.stats.acrossCount}A/${qa.stats.downCount}D), ${qa.stats.openCells} cells, ${qa.stats.crossings} crossings.`);

if (renderPdf) {
  const chromium = findChromium();
  if (!chromium) {
    console.log('Chromium not found; saved verified HTML and QA report only.');
    process.exit(0);
  }
  const renderOne = (htmlFile, pdfFile) => {
    execFileSync(chromium, [
      '--headless',
      '--no-sandbox',
      '--disable-gpu',
      '--no-pdf-header-footer',
      `--print-to-pdf=${pdfFile}`,
      `file://${htmlFile}`
    ], { stdio: 'pipe' });
  };
  const puzzlePdf = path.join(outDir, `${slug}-puzzle.pdf`);
  const keyPdf = path.join(outDir, `${slug}-answer-key.pdf`);
  const packetPdf = path.join(outDir, `${slug}-packet.pdf`);
  renderOne(puzzleHtmlPath, puzzlePdf);
  renderOne(keyHtmlPath, keyPdf);
  renderOne(packetHtmlPath, packetPdf);
  console.log(`Rendered PDFs: ${puzzlePdf}, ${keyPdf}, ${packetPdf}`);

  if (hasCommand('pdftoppm')) {
    const puzzlePngPrefix = path.join(outDir, `${slug}-puzzle`);
    const keyPngPrefix = path.join(outDir, `${slug}-answer-key`);
    execFileSync('pdftoppm', ['-png', '-r', String(dpi), '-singlefile', puzzlePdf, puzzlePngPrefix]);
    execFileSync('pdftoppm', ['-png', '-r', String(dpi), '-singlefile', keyPdf, keyPngPrefix]);
    console.log(`Rendered PNGs (${dpi} DPI): ${puzzlePngPrefix}.png, ${keyPngPrefix}.png`);
  }
}
