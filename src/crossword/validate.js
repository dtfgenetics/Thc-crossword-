import { BLACK, normalizeAnswer } from './format.js';
import { CLUE_DIFFICULTIES, auditClueBankQuality, findCrossClueLeaks } from './clueQuality.js';

export function validateClueBank(entries) {
  const errors = [];
  const seen = new Set();
  entries.forEach((entry, index) => {
    const answer = normalizeAnswer(entry.answer);
    if (!answer) errors.push(`Entry ${index + 1} is missing a usable answer.`);
    if (!entry.clue || String(entry.clue).trim().length < 8) errors.push(`Entry ${index + 1} has a weak or missing clue.`);
    if (seen.has(answer)) errors.push(`Duplicate answer: ${entry.answer}`);
    seen.add(answer);
    if (answer.length < 3) errors.push(`Answer too short: ${entry.answer}`);
  });
  return errors;
}

export function validateClueBankStyle(entries) {
  const report = auditClueBankQuality(entries);
  const warnings = [];
  for (const item of report.invalidDifficulties) {
    warnings.push(`Invalid difficulty for ${item.answer}: ${item.difficulty} (expected ${CLUE_DIFFICULTIES.join('|')}).`);
  }
  for (const answer of report.missingCategories) {
    warnings.push(`Missing category for ${answer}.`);
  }
  for (const leak of report.selfFullLeaks) {
    warnings.push(`Self-answer leak in clue for ${leak.answer}: "${leak.clue}"`);
  }
  for (const leak of report.clueLength.overRecommendedMax) {
    warnings.push(`Clue exceeds 100 chars (${leak.length}) for ${leak.answer}.`);
  }
  return { report, warnings };
}

export function validatePuzzle(puzzle, options = {}) {
  const minPlacedRatio = options.minPlacedRatio ?? 0.6;
  const checkClueOrder = Boolean(options.checkClueOrder);
  const checkClueParity = Boolean(options.checkClueParity);
  const checkCrossClueLeaks = Boolean(options.checkCrossClueLeaks);
  const errors = [];
  if (!puzzle?.grid?.length) errors.push('Puzzle is missing grid.');
  if (!puzzle?.words?.length) errors.push('Puzzle is missing placed words.');
  if (puzzle?.rows && puzzle.grid?.length !== puzzle.rows) errors.push('Grid row count does not match puzzle rows.');
  if (puzzle?.cols && puzzle.grid?.some((row) => row.length !== puzzle.cols)) errors.push('Grid column count does not match puzzle cols.');
  if (puzzle?.stats?.submittedCount && puzzle.stats.placedCount / puzzle.stats.submittedCount < minPlacedRatio) {
    errors.push(`Only ${puzzle.stats.placedCount}/${puzzle.stats.submittedCount} entries were placed.`);
  }
  const seen = new Set();
  const cluedCells = new Set();
  const positionStart = new Map();
  const positionOrientation = new Set();
  for (const word of puzzle.words || []) {
    const answer = normalizeAnswer(word.answer);
    if (seen.has(answer)) errors.push(`Duplicate placed answer: ${word.answer}`);
    seen.add(answer);
    if (!['across', 'down'].includes(word.orientation)) errors.push(`Bad direction for ${word.answer}.`);
    if (!Number.isInteger(word.startx) || !Number.isInteger(word.starty)) {
      errors.push(`Invalid start coordinates for ${word.answer}.`);
    }
    if (Number.isFinite(word.position)) {
      const startKey = `${word.startx},${word.starty}`;
      if (positionStart.has(word.position) && positionStart.get(word.position) !== startKey) {
        errors.push(`Clue number ${word.position} maps to multiple start squares.`);
      } else {
        positionStart.set(word.position, startKey);
      }
      const dirKey = `${word.position}:${word.orientation}`;
      if (positionOrientation.has(dirKey)) {
        errors.push(`Duplicate clue number ${word.position} in direction ${word.orientation}.`);
      }
      positionOrientation.add(dirKey);
    }
    for (let i = 0; i < answer.length; i++) {
      const x = word.startx - 1 + (word.orientation === 'across' ? i : 0);
      const y = word.starty - 1 + (word.orientation === 'down' ? i : 0);
      const gridLetter = puzzle.grid?.[y]?.[x];
      if (gridLetter !== answer[i]) errors.push(`Grid mismatch for ${word.answer} at letter ${i + 1}.`);
      cluedCells.add(`${x},${y}`);
    }
  }
  for (let y = 0; y < (puzzle.grid || []).length; y++) {
    for (let x = 0; x < puzzle.grid[y].length; x++) {
      if (puzzle.grid[y][x] !== BLACK && !cluedCells.has(`${x},${y}`)) errors.push(`Filled cell without clue at row ${y + 1}, col ${x + 1}.`);
    }
  }
  const filled = countFilledCells(puzzle.grid || []);
  if (filled > 0 && !isConnected(puzzle.grid)) errors.push('Grid contains disconnected islands.');

  if (checkClueParity && puzzle?.clues) {
    const wordCount = (puzzle.words || []).length;
    const clueCount = (puzzle.clues.across?.length || 0) + (puzzle.clues.down?.length || 0);
    if (clueCount !== wordCount) {
      errors.push(`Clue list count (${clueCount}) does not match placed words (${wordCount}).`);
    }
  }

  if (checkClueOrder) {
    const lists = puzzle?.clues ? [puzzle.clues.across || [], puzzle.clues.down || []] : [
      (puzzle.words || []).filter((word) => word.orientation === 'across'),
      (puzzle.words || []).filter((word) => word.orientation === 'down')
    ];
    for (const [idx, list] of lists.entries()) {
      for (let i = 1; i < list.length; i += 1) {
        if (list[i].position < list[i - 1].position) {
          errors.push(`Unsorted ${idx === 0 ? 'across' : 'down'} clues at position ${list[i].position} after ${list[i - 1].position}.`);
          break;
        }
      }
    }
  }

  if (checkCrossClueLeaks) {
    const leaks = findCrossClueLeaks(puzzle.words || []);
    for (const leak of leaks) {
      errors.push(`Cross-clue answer leak: clue for ${leak.sourceAnswer} contains answer ${leak.leakedAnswer}.`);
    }
  }

  return errors;
}

export function countFilledCells(grid) {
  return grid.flat().filter((cell) => cell && cell !== BLACK).length;
}

export function isConnected(grid) {
  const cells = [];
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] !== BLACK) cells.push([x, y]);
    }
  }
  if (cells.length <= 1) return true;
  const start = cells[0];
  const seen = new Set([start.join(',')]);
  const queue = [start];
  while (queue.length) {
    const [x, y] = queue.shift();
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (grid[ny]?.[nx] && grid[ny][nx] !== BLACK) {
        const key = `${nx},${ny}`;
        if (!seen.has(key)) { seen.add(key); queue.push([nx, ny]); }
      }
    }
  }
  return seen.size === cells.length;
}
