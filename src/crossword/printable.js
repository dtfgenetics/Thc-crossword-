import { BLACK, normalizeAnswer, sortWords } from './format.js';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  }[char]));
}

function cellKey(x, y) {
  return `${x},${y}`;
}

export function trimGridBounds(puzzle) {
  const rows = puzzle?.grid?.length || 0;
  const cols = puzzle?.grid?.[0]?.length || 0;
  let minX = cols;
  let maxX = -1;
  let minY = rows;
  let maxY = -1;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (puzzle.grid[y][x] !== BLACK) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    return { offsetX: 0, offsetY: 0, rows, cols };
  }
  return {
    offsetX: minX,
    offsetY: minY,
    rows: maxY - minY + 1,
    cols: maxX - minX + 1
  };
}

function getAllWords(puzzle) {
  if (Array.isArray(puzzle?.words) && puzzle.words.length) return puzzle.words;
  return [...(puzzle?.clues?.across || []), ...(puzzle?.clues?.down || [])];
}

function buildNumberMap(words) {
  const starts = new Map();
  for (const word of words) {
    const k = cellKey(word.startx, word.starty);
    if (!starts.has(k)) starts.set(k, word.position);
  }
  return starts;
}

function buildBrandMarkSvg() {
  return `<svg class="brand-mark" viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
    <rect x="1.5" y="1.5" width="37" height="37" rx="8" fill="#eef4ec" stroke="#1f4d32" stroke-width="2.5"/>
    <path d="M20 7c-2.5 5-4 8.5-4 12.2 0 2.5 1.2 4.3 4 5.8 2.8-1.5 4-3.3 4-5.8C24 15.5 22.5 12 20 7Z" fill="#1f4d32"/>
    <path d="M20 25c-4.5-3.5-8.5-4-11-3 1.5 3.6 4.8 6.2 11 6.2s9.5-2.6 11-6.2c-2.5-1-6.5-.5-11 3Z" fill="#2f6b47"/>
    <line x1="20" y1="25" x2="20" y2="33" stroke="#1f4d32" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`;
}

function computeCellPx(trimmedRows, trimmedCols, { maxWidthPx, maxHeightPx, minPx = 22, maxPx = 46 } = {}) {
  const byWidth = Math.floor(maxWidthPx / Math.max(1, trimmedCols));
  const byHeight = Math.floor(maxHeightPx / Math.max(1, trimmedRows));
  return Math.max(minPx, Math.min(maxPx, byWidth, byHeight));
}

function renderGridHtml(puzzle, { filled = false, bounds, cellPx, kind }) {
  const words = getAllWords(puzzle);
  const starts = buildNumberMap(words);
  const numFontPx = Math.max(6.5, Number((cellPx * (filled ? 0.26 : 0.3)).toFixed(1)));
  const letterFontPx = Math.max(10, Math.round(cellPx * 0.54));
  const rowsHtml = [];

  for (let y = bounds.offsetY; y < bounds.offsetY + bounds.rows; y += 1) {
    const cellsHtml = [];
    for (let x = bounds.offsetX; x < bounds.offsetX + bounds.cols; x += 1) {
      const value = puzzle.grid[y]?.[x] ?? BLACK;
      const gx = x + 1;
      const gy = y + 1;
      if (value === BLACK) {
        cellsHtml.push(`<td class="cell-block" data-x="${gx}" data-y="${gy}" aria-hidden="true"></td>`);
      } else {
        const number = starts.get(cellKey(gx, gy));
        const numSpan = number != null
          ? `<span class="cell-num" data-clue-num="${number}">${number}</span>`
          : '';
        const letterSpan = filled
          ? `<span class="cell-letter">${escapeHtml(value)}</span>`
          : '';
        cellsHtml.push(
          `<td class="cell-open" data-x="${gx}" data-y="${gy}">${numSpan}${letterSpan}</td>`
        );
      }
    }
    rowsHtml.push(`<tr>${cellsHtml.join('')}</tr>`);
  }

  return `<table class="cw-grid cw-grid-${kind}" data-grid-kind="${kind}" style="--cell-px:${cellPx}px;--num-px:${numFontPx}px;--letter-px:${letterFontPx}px;" role="grid" aria-label="${filled ? 'Crossword answer key grid' : 'Crossword puzzle grid'}">
    <tbody>${rowsHtml.join('\n')}</tbody>
  </table>`;
}

function renderClueColumnsHtml(puzzle, { includeAnswers = false, clueFontPt = 10.5 } = {}) {
  const across = sortWords(puzzle?.clues?.across || []);
  const down = sortWords(puzzle?.clues?.down || []);
  const renderList = (items, direction) => items.map((word) => {
    const answerNorm = normalizeAnswer(word.answer);
    const display = includeAnswers
      ? `<span class="ak-answer">${escapeHtml(word.displayAnswer || word.answer)}</span> <span class="ak-clue">(${answerNorm.length}) — ${escapeHtml(word.clue)}</span>`
      : `<span class="clue-text">${escapeHtml(word.clue)}</span> <span class="clue-len">(${answerNorm.length})</span>`;
    return `<li data-dir="${direction}" data-num="${word.position}" data-len="${answerNorm.length}"><strong class="clue-num">${word.position}.</strong> ${display}</li>`;
  }).join('\n');

  return `<section class="clue-columns${includeAnswers ? ' answer-list' : ''}" style="--clue-pt:${clueFontPt}pt;">
    <div class="clue-col">
      <h2>Across <span>(${across.length})</span></h2>
      <ol class="clue-list" data-clue-list="across">${renderList(across, 'across')}</ol>
    </div>
    <div class="clue-col">
      <h2>Down <span>(${down.length})</span></h2>
      <ol class="clue-list" data-clue-list="down">${renderList(down, 'down')}</ol>
    </div>
  </section>`;
}

function estimateClueFontPt(wordCount, { answerKey = false, availableHeightPx = 300 } = {}) {
  const perCol = Math.ceil(Math.max(1, wordCount) / 2);
  if (answerKey) {
    if (perCol <= 8) return 9.6;
    if (perCol <= 11) return 8.8;
    if (perCol <= 15) return 8.2;
    return 7.6;
  }
  const budgetRatio = availableHeightPx / Math.max(1, perCol);
  if (budgetRatio >= 42) return 11.2;
  if (budgetRatio >= 34) return 10.2;
  if (budgetRatio >= 28) return 9.4;
  if (budgetRatio >= 23) return 8.9;
  return 8.4;
}

const PRINT_STYLES = `
@page {
  size: letter portrait;
  margin: 0.35in;
}
* {
  box-sizing: border-box;
}
html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #142219;
  font-family: "Liberation Sans", "Inter", "Helvetica Neue", Arial, sans-serif;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.sheet {
  width: 7.8in;
  min-height: 10.3in;
  max-height: 10.3in;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  padding: 2px 0;
  overflow: hidden;
  page-break-after: always;
  break-after: page;
}
.sheet:last-child {
  page-break-after: auto;
  break-after: auto;
}
.masthead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  border-bottom: 3px solid #1f4d32;
  padding-bottom: 7px;
}
.brand-lockup {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.brand-eyebrow {
  margin: 0;
  font-size: 7.6pt;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #1f4d32;
}
.brand-title {
  margin: 1px 0 0;
  font-size: 17pt;
  line-height: 1.05;
  font-weight: 900;
  letter-spacing: -0.02em;
  color: #112117;
}
.masthead-right {
  text-align: right;
  flex-shrink: 0;
}
.issue-badge {
  display: inline-block;
  padding: 3px 9px;
  border: 1.8px solid #1f4d32;
  border-radius: 999px;
  background: #edf5ef;
  color: #1f4d32;
  font-size: 8.2pt;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.issue-badge.key-badge {
  background: #1f4d32;
  color: #ffffff;
}
.issue-meta {
  margin: 3px 0 0;
  font-size: 8.5pt;
  font-weight: 700;
  color: #365240;
}
.solver-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 5px 10px;
  border: 1px solid #b9cbbd;
  border-radius: 6px;
  background: #f6faf6;
  font-size: 8.6pt;
  color: #213729;
}
.solver-strip strong {
  color: #143622;
}
.solver-line {
  display: inline-block;
  width: 118px;
  border-bottom: 1.2px solid #516b5a;
  margin-left: 4px;
  transform: translateY(-2px);
}
.grid-stage {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 4px 0 2px;
  min-height: 0;
}
.cw-grid {
  border-collapse: collapse;
  border: 2.5px solid #142219;
  table-layout: fixed;
}
.cw-grid td {
  width: var(--cell-px);
  height: var(--cell-px);
  padding: 0;
  position: relative;
  border: 1.2px solid #2c3e32;
  vertical-align: middle;
  text-align: center;
}
.cw-grid td.cell-open {
  background: #ffffff;
}
/* Ink-friendly hatched blocked cells: crisp visual contrast without solid dark ink fill */
.cw-grid td.cell-block {
  background-color: #eef2ee;
  background-image: repeating-linear-gradient(
    -45deg,
    #eef2ee 0,
    #eef2ee 3px,
    #ced8cf 3px,
    #ced8cf 4.5px
  );
  border-color: #8ea192;
}
.cell-num {
  position: absolute;
  top: 1px;
  left: 2px;
  font-size: var(--num-px);
  line-height: 1;
  font-weight: 900;
  color: #142219;
}
.cell-letter {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding-top: 5px;
  font-size: var(--letter-px);
  font-weight: 900;
  color: #0e2417;
  line-height: 1;
}
.clue-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  border-top: 2px solid #1f4d32;
  padding-top: 6px;
  flex-shrink: 0;
}
.clue-col h2 {
  margin: 0 0 4px;
  font-size: 10.2pt;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: #1f4d32;
  border-bottom: 1.5px solid #cbd9ce;
  padding-bottom: 2px;
}
.clue-col h2 span {
  font-size: 9pt;
  font-weight: 700;
  color: #4f6b58;
}
.clue-list {
  list-style: none;
  margin: 0;
  padding: 0;
  font-size: var(--clue-pt);
  line-height: 1.2;
}
.clue-list li {
  margin: 0 0 2.8px;
  break-inside: avoid;
}
.clue-num {
  color: #102418;
  font-weight: 900;
}
.clue-len {
  color: #4a6252;
  font-size: 0.88em;
  font-weight: 700;
  white-space: nowrap;
}
.ak-answer {
  font-weight: 900;
  letter-spacing: 0.03em;
  color: #143622;
}
.ak-clue {
  color: #2f4335;
  font-size: 0.92em;
}
.sheet-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  border-top: 1.5px solid #b9cbbd;
  padding-top: 5px;
  font-size: 7.8pt;
  color: #3d5646;
  font-weight: 700;
  flex-shrink: 0;
}
.sheet-footer strong {
  color: #1f4d32;
}
`;

function renderFooter(puzzle, label) {
  return `<footer class="sheet-footer">
    <span><strong>THC — Teaching Healthy Cultivation</strong> • DTF Genetics • dtfseeds.com</span>
    <span>${escapeHtml(label)} • ${escapeHtml(puzzle.id || '')} • Adults 21+ Educational Content</span>
  </footer>`;
}

function renderMasthead(puzzle, { isAnswerKey = false } = {}) {
  const themeLabel = puzzle?.theme?.name || 'Cannabis Cultivation';
  const dateLabel = puzzle?.date || puzzle?.week || puzzle?.id || '';
  return `<header class="masthead">
    <div class="brand-lockup">
      ${buildBrandMarkSvg()}
      <div>
        <p class="brand-eyebrow">THC — Teaching Healthy Cultivation</p>
        <h1 class="brand-title">${escapeHtml(puzzle?.title || 'THC Daily Crossword')}</h1>
      </div>
    </div>
    <div class="masthead-right">
      <span class="issue-badge${isAnswerKey ? ' key-badge' : ''}">${isAnswerKey ? 'Answer Key' : 'Large-Print Puzzle'}</span>
      <p class="issue-meta">${escapeHtml(themeLabel)}${dateLabel ? ` • ${escapeHtml(dateLabel)}` : ''}</p>
    </div>
  </header>`;
}

export function renderPuzzleSheetHtml(puzzle, { standalone = true } = {}) {
  const bounds = trimGridBounds(puzzle);
  const words = getAllWords(puzzle);
  // 7.8in width = 749px at 96dpi; 10.3in height = 989px at 96dpi.
  // Budget: ~132px masthead+strip+footer+gaps, ~300-405px clues, remaining for grid.
  const clueLinesPerCol = Math.max(
    (puzzle?.clues?.across || []).length,
    (puzzle?.clues?.down || []).length,
    Math.ceil(words.length / 2)
  );
  const clueReservePx = Math.min(420, Math.max(220, clueLinesPerCol * 30 + 36));
  const maxGridHeightPx = Math.max(300, 828 - clueReservePx);
  const cellPx = computeCellPx(bounds.rows, bounds.cols, {
    maxWidthPx: 734,
    maxHeightPx: maxGridHeightPx,
    minPx: 18,
    maxPx: 44
  });
  const clueFontPt = estimateClueFontPt(words.length, {
    answerKey: false,
    availableHeightPx: clueReservePx - 28
  });

  const body = `<article class="sheet" data-sheet="puzzle">
    <div>
      ${renderMasthead(puzzle, { isAnswerKey: false })}
      <div class="solver-strip">
        <span><strong>Name:</strong><span class="solver-line"></span></span>
        <span><strong>${words.length} clues</strong> • ${bounds.cols}×${bounds.rows} grid • Fill one letter per square</span>
        <span><strong>Score:</strong> _____ / ${words.length}</span>
      </div>
    </div>
    <div class="grid-stage">
      ${renderGridHtml(puzzle, { filled: false, bounds, cellPx, kind: 'puzzle' })}
    </div>
    ${renderClueColumnsHtml(puzzle, { includeAnswers: false, clueFontPt })}
    ${renderFooter(puzzle, 'Worksheet')}
  </article>`;

  if (!standalone) return body;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(puzzle?.title || 'THC Crossword')} — Printable Worksheet</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>${body}</body>
</html>`;
}

export function renderAnswerKeySheetHtml(puzzle, { standalone = true } = {}) {
  const bounds = trimGridBounds(puzzle);
  const words = getAllWords(puzzle);
  const clueLinesPerCol = Math.max(
    (puzzle?.clues?.across || []).length,
    (puzzle?.clues?.down || []).length,
    Math.ceil(words.length / 2)
  );
  const clueReservePx = Math.min(440, Math.max(240, clueLinesPerCol * 32 + 36));
  const maxGridHeightPx = Math.max(290, 846 - clueReservePx);
  const cellPx = computeCellPx(bounds.rows, bounds.cols, {
    maxWidthPx: 720,
    maxHeightPx: maxGridHeightPx,
    minPx: 18,
    maxPx: 42
  });
  const clueFontPt = estimateClueFontPt(words.length, {
    answerKey: true,
    availableHeightPx: clueReservePx - 28
  });

  const body = `<article class="sheet" data-sheet="answer-key">
    ${renderMasthead(puzzle, { isAnswerKey: true })}
    <div class="grid-stage">
      ${renderGridHtml(puzzle, { filled: true, bounds, cellPx, kind: 'answer-key' })}
    </div>
    ${renderClueColumnsHtml(puzzle, { includeAnswers: true, clueFontPt })}
    ${renderFooter(puzzle, 'Answer Key')}
  </article>`;

  if (!standalone) return body;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(puzzle?.title || 'THC Crossword')} — Answer Key</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>${body}</body>
</html>`;
}

export function renderPrintablePacketHtml(puzzle) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(puzzle?.title || 'THC Crossword')} — Printable Packet</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
  ${renderPuzzleSheetHtml(puzzle, { standalone: false })}
  ${renderAnswerKeySheetHtml(puzzle, { standalone: false })}
</body>
</html>`;
}

/**
 * Runs the 6 automated QA checks required by Issue #2 against a canonical
 * puzzle object and its rendered printable puzzle/answer-key HTML.
 */
export function auditPrintableCrossword(puzzle, puzzleHtml, answerKeyHtml) {
  const errors = [];
  const warnings = [];
  const words = getAllWords(puzzle);
  const rows = puzzle?.grid?.length || 0;
  const cols = puzzle?.grid?.[0]?.length || 0;

  if (!rows || !cols || !words.length) {
    return { ok: false, errors: ['Puzzle missing grid or words.'], warnings, stats: {} };
  }

  // 1. Check duplicate clue numbers (same direction OR distinct starting cells sharing a number).
  const dirNums = { across: new Set(), down: new Set() };
  const numberToStart = new Map();
  const startToNumber = new Map();
  for (const word of words) {
    const dir = word.orientation;
    if (!['across', 'down'].includes(dir)) {
      errors.push(`Invalid orientation "${dir}" for answer "${word.answer}".`);
      continue;
    }
    if (dirNums[dir].has(word.position)) {
      errors.push(`Duplicate clue number ${word.position} in ${dir}.`);
    }
    dirNums[dir].add(word.position);

    const startKey = cellKey(word.startx, word.starty);
    if (numberToStart.has(word.position) && numberToStart.get(word.position) !== startKey) {
      errors.push(`Clue number ${word.position} assigned to two different starting cells (${numberToStart.get(word.position)} and ${startKey}).`);
    }
    if (startToNumber.has(startKey) && startToNumber.get(startKey) !== word.position) {
      errors.push(`Starting cell ${startKey} assigned two different clue numbers (${startToNumber.get(startKey)} and ${word.position}).`);
    }
    numberToStart.set(word.position, startKey);
    startToNumber.set(startKey, word.position);
  }

  // 2 & 3. Check every answer fits the grid and every crossing letter matches.
  const placedLetters = new Map();
  let crossingCount = 0;
  for (const word of words) {
    const ans = normalizeAnswer(word.answer);
    for (let i = 0; i < ans.length; i += 1) {
      const gx = word.startx + (word.orientation === 'across' ? i : 0);
      const gy = word.starty + (word.orientation === 'down' ? i : 0);
      if (gx < 1 || gx > cols || gy < 1 || gy > rows) {
        errors.push(`Answer "${ans}" (#${word.position} ${word.orientation}) extends outside ${cols}x${rows} grid at (${gx},${gy}).`);
        continue;
      }
      const gridChar = puzzle.grid[gy - 1]?.[gx - 1];
      if (!gridChar || gridChar === BLACK) {
        errors.push(`Answer "${ans}" (#${word.position} ${word.orientation}) lands on blocked cell at (${gx},${gy}).`);
        continue;
      }
      if (gridChar !== ans[i]) {
        errors.push(`Grid letter mismatch for "${ans}" at (${gx},${gy}): expected ${ans[i]}, found ${gridChar}.`);
      }
      const ck = cellKey(gx, gy);
      if (placedLetters.has(ck)) {
        crossingCount += 1;
        if (placedLetters.get(ck) !== ans[i]) {
          errors.push(`Crossing letter mismatch at (${gx},${gy}): ${placedLetters.get(ck)} vs ${ans[i]}.`);
        }
      } else {
        placedLetters.set(ck, ans[i]);
      }
    }
  }

  // 4. Every clue number exists in the rendered puzzle grid AND clue list.
  const puzzleGridNums = new Set(
    [...String(puzzleHtml || '').matchAll(/data-clue-num="(\d+)"/g)].map((m) => Number(m[1]))
  );
  for (const word of words) {
    if (!puzzleGridNums.has(word.position)) {
      errors.push(`Clue number ${word.position} missing from rendered puzzle grid.`);
    }
    const clueMarker = `data-dir="${word.orientation}" data-num="${word.position}"`;
    if (!String(puzzleHtml || '').includes(clueMarker)) {
      errors.push(`Clue #${word.position} ${word.orientation} missing from rendered puzzle clue list.`);
    }
  }

  // 5. No answer appears accidentally on the puzzle page.
  if (/class="cell-letter"/.test(String(puzzleHtml || ''))) {
    errors.push('Puzzle page contains filled grid letters (.cell-letter).');
  }
  const visibleClueTexts = [...String(puzzleHtml || '').matchAll(/<span class="clue-text">([\s\S]*?)<\/span>/g)]
    .map((m) => m[1].replace(/<[^>]+>/g, '').toUpperCase().replace(/[^A-Z]/g, ' '));
  for (const word of words) {
    const ans = normalizeAnswer(word.answer);
    if (ans.length < 4) continue;
    const regex = new RegExp(`\\b${ans}\\b`);
    for (const clueText of visibleClueTexts) {
      if (regex.test(clueText)) {
        errors.push(`Answer "${ans}" leaks verbatim inside puzzle clue text.`);
        break;
      }
    }
  }

  // 6. Answer key matches the puzzle (both filled grid letters AND Across/Down answer list).
  const keyGridCells = new Map();
  for (const m of String(answerKeyHtml || '').matchAll(/<td class="cell-open" data-x="(\d+)" data-y="(\d+)"[^>]*>[\s\S]*?<span class="cell-letter">([A-Z])<\/span>/g)) {
    keyGridCells.set(cellKey(Number(m[1]), Number(m[2])), m[3]);
  }
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const ch = puzzle.grid[y][x];
      if (ch === BLACK) continue;
      const got = keyGridCells.get(cellKey(x + 1, y + 1));
      if (got !== ch) {
        errors.push(`Answer key grid mismatch at (${x + 1},${y + 1}): expected ${ch}, found ${got || 'missing'}.`);
      }
    }
  }
  for (const word of words) {
    const expectedNorm = normalizeAnswer(word.answer);
    const re = new RegExp(
      `data-dir="${word.orientation}" data-num="${word.position}"[\\s\\S]*?<span class="ak-answer">([\\s\\S]*?)<\\/span>`
    );
    const match = String(answerKeyHtml || '').match(re);
    const foundNorm = match ? normalizeAnswer(match[1]) : '';
    if (foundNorm !== expectedNorm) {
      errors.push(`Answer key list mismatch for #${word.position} ${word.orientation}: expected ${expectedNorm}, found ${foundNorm || 'missing'}.`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      rows,
      cols,
      wordCount: words.length,
      acrossCount: words.filter((w) => w.orientation === 'across').length,
      downCount: words.filter((w) => w.orientation === 'down').length,
      openCells: placedLetters.size,
      crossings: crossingCount,
      gridNumbersRendered: puzzleGridNums.size,
      answerKeyCellsVerified: keyGridCells.size
    }
  };
}
