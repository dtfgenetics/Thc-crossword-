import { BLACK, normalizeAnswer, sortWords } from './format.js';
import { progressStats } from './progress.js';
import { SAVE_SCHEMA_VERSION } from './storage.js';

export const SNAPSHOT_SCHEMA_VERSION = 1;
export const SNAPSHOT_GLOBAL_KEY = '__THC_CROSSWORD_STATE__';

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return value;
}

function cellKey(x, y) {
  return `${x},${y}`;
}

function wordLength(word) {
  const answer = normalizeAnswer(word?.answer);
  return answer.length || Number(word?.length) || 0;
}

function buildStartsAndMembership(puzzle) {
  const starts = new Map();
  const across = new Map();
  const down = new Map();
  for (const word of puzzle?.words || []) {
    const length = wordLength(word);
    starts.set(cellKey(word.startx, word.starty), word.position);
    for (let i = 0; i < length; i += 1) {
      const x = word.startx + (word.orientation === 'across' ? i : 0);
      const y = word.starty + (word.orientation === 'down' ? i : 0);
      (word.orientation === 'across' ? across : down).set(cellKey(x, y), word);
    }
  }
  return { starts, across, down };
}

function activeWordFor(meta, active) {
  if (!active) return null;
  const k = cellKey(active.x, active.y);
  return active.orientation === 'down'
    ? meta.down.get(k) || meta.across.get(k) || null
    : meta.across.get(k) || meta.down.get(k) || null;
}

function activeWordCells(word) {
  const set = new Set();
  if (!word) return set;
  const length = wordLength(word);
  for (let i = 0; i < length; i += 1) {
    const x = word.startx + (word.orientation === 'across' ? i : 0);
    const y = word.starty + (word.orientation === 'down' ? i : 0);
    set.add(cellKey(x, y));
  }
  return set;
}

function summarizeClueList(words, letters, activeWord) {
  return sortWords(words || []).map((word) => {
    const length = wordLength(word);
    let filledCount = 0;
    for (let i = 0; i < length; i += 1) {
      const x = word.startx + (word.orientation === 'across' ? i : 0);
      const y = word.starty + (word.orientation === 'down' ? i : 0);
      const value = String(letters?.[cellKey(x, y)] || '').toUpperCase().replace(/[^A-Z]/g, '');
      if (value) filledCount += 1;
    }
    const isActive = Boolean(activeWord)
      && activeWord.position === word.position
      && activeWord.orientation === word.orientation
      && activeWord.startx === word.startx
      && activeWord.starty === word.starty;
    return {
      position: word.position,
      orientation: word.orientation,
      clue: String(word.clue || ''),
      length,
      startx: word.startx,
      starty: word.starty,
      filledCount,
      complete: length > 0 && filledCount === length,
      isActive
    };
  });
}

/**
 * Builds a versioned, deeply frozen, read-only structured state snapshot for
 * autonomous playtest observability. Intentionally omits every hidden answer
 * string and unrevealed grid solution letter.
 */
export function buildCrosswordSnapshot({
  puzzle,
  letters = {},
  active = null,
  checking = false,
  session = null,
  archiveCount = 0
} = {}) {
  const rows = Number(puzzle?.rows) || puzzle?.grid?.length || 0;
  const cols = Number(puzzle?.cols) || puzzle?.grid?.[0]?.length || 0;
  const meta = buildStartsAndMembership(puzzle);
  const currentWord = activeWordFor(meta, active);
  const highlightedCells = activeWordCells(currentWord);
  const stats = puzzle?.grid?.length ? progressStats(puzzle, letters) : {
    total: 0,
    filled: 0,
    correct: 0,
    percentFilled: 0,
    percentCorrect: 0,
    solved: false
  };

  let incorrectCount = 0;
  const grid = [];
  for (let y = 1; y <= rows; y += 1) {
    const rowOut = [];
    for (let x = 1; x <= cols; x += 1) {
      const solution = puzzle?.grid?.[y - 1]?.[x - 1] ?? BLACK;
      const isBlocked = solution === BLACK;
      if (isBlocked) {
        rowOut.push({ row: y, col: x, isBlocked: true });
        continue;
      }
      const k = cellKey(x, y);
      const rawValue = String(letters?.[k] || '').toUpperCase().replace(/[^A-Z]/g, '').slice(-1);
      const isActive = Boolean(active && active.x === x && active.y === y);
      let checkStatus = rawValue ? 'unchecked' : 'empty';
      if (checking && rawValue) {
        if (rawValue === solution) checkStatus = 'correct';
        else {
          checkStatus = 'incorrect';
          incorrectCount += 1;
        }
      }
      rowOut.push({
        row: y,
        col: x,
        isBlocked: false,
        clueNumber: meta.starts.get(k) ?? null,
        hasEntry: Boolean(rawValue),
        value: rawValue || null,
        isActive,
        inActiveWord: highlightedCells.has(k),
        checkStatus
      });
    }
    grid.push(rowOut);
  }

  const acrossWords = puzzle?.clues?.across || [];
  const downWords = puzzle?.clues?.down || [];

  const progress = {
    filled: stats.filled,
    total: stats.total,
    percentFilled: stats.percentFilled,
    solved: stats.solved,
    checking: Boolean(checking)
  };
  if (checking) {
    progress.correctCount = stats.correct;
    progress.incorrectCount = incorrectCount;
  }

  const snapshot = {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    saveVersion: SAVE_SCHEMA_VERSION,
    gameId: 'crossword',
    readOnly: true,
    lifecycle: session?.lifecycle || (stats.solved || session?.completed ? 'complete' : session?.paused ? 'paused' : session?.started ? 'playing' : 'ready'),
    puzzle: {
      id: puzzle?.id || null,
      title: puzzle?.title || null,
      date: puzzle?.date || null,
      week: puzzle?.week || null,
      themeId: puzzle?.theme?.id || null,
      themeName: puzzle?.theme?.name || null,
      rows,
      cols,
      totalOpenCells: stats.total,
      totalWords: acrossWords.length + downWords.length,
      acrossCount: acrossWords.length,
      downCount: downWords.length
    },
    active: active ? {
      x: active.x,
      y: active.y,
      orientation: currentWord?.orientation || active.orientation || 'across',
      clueNumber: currentWord?.position ?? null,
      clueLength: currentWord ? wordLength(currentWord) : 0
    } : null,
    progress,
    clues: {
      across: summarizeClueList(acrossWords, letters, currentWord),
      down: summarizeClueList(downWords, letters, currentWord)
    },
    grid,
    session: session ? {
      started: Boolean(session.started),
      paused: Boolean(session.paused),
      completed: Boolean(session.completed),
      forfeited: Boolean(session.forfeited),
      elapsedSeconds: Number(session.elapsedSeconds) || 0,
      score: Number(session.score) || 0,
      hints: Number(session.hints) || 0,
      checks: Number(session.checks) || 0,
      mistakeCount: Number(session.mistakeCount) || 0
    } : null,
    archiveCount: Number(archiveCount) || 0
  };

  return deepFreeze(snapshot);
}
