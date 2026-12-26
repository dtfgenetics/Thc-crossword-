import { computeLayoutMetrics, normalizeAnswer, sortWords } from './format.js';
import { seededRandom } from './random.js';
import { selectEntries } from './selectEntries.js';
import { generateLocalLayout } from './localLayout.js';
import { generatePublicLayout } from './publicLayout.js';
import { validatePuzzle } from './validate.js';
import { parseIsoWeek } from './week.js';
import { parseDailyDate } from './date.js';

export function buildWeeklyPuzzle({ bank, themes = [], week, themeId = 'grow-room-basics', max = 28, attempts = 200, generatedAt, preventLeaks = true }) {
  parseIsoWeek(week);
  return buildPuzzle({
    bank,
    themes,
    id: week,
    fields: { week },
    puzzleType: 'weekly',
    title: `THC Weekly Crossword — ${week}`,
    themeId,
    max,
    attempts,
    generatedAt,
    preventLeaks
  });
}

export function buildDailyPuzzle({ bank, themes = [], date, themeId = 'grow-room-basics', max = 20, attempts = 240, generatedAt, preventLeaks = true }) {
  parseDailyDate(date);
  return buildPuzzle({
    bank,
    themes,
    id: date,
    fields: { date },
    puzzleType: 'daily',
    title: `THC Daily Crossword — ${date}`,
    themeId,
    max,
    attempts,
    generatedAt,
    preventLeaks
  });
}

function buildPuzzle({ bank, themes, id, fields, puzzleType, title, themeId, max, attempts, generatedAt, preventLeaks }) {
  const theme = findTheme(themes, themeId);
  let best = null;
  let bestScore = -Infinity;

  for (let index = 0; index < attempts; index++) {
    const random = seededRandom(`${puzzleType}:${id}:${theme?.id || 'default'}:${index}`);
    const selected = selectEntries({ bank, theme, max, random, preventLeaks });
    const picked = selected.map(toGridEntry).filter((entry) => entry.answer.length >= 3);
    if (picked.length < 3) continue;
    const candidates = [generatePublicLayout(picked), generateLocalLayout(picked, random)].filter((candidate) => isValidCandidate(candidate, { preventLeaks }));
    for (const candidate of candidates) {
      const candidateScore = scoreLayout(candidate);
      if (!best || candidateScore > bestScore) {
        best = candidate;
        bestScore = candidateScore;
      }
    }
  }

  if (!best) throw new Error(`Unable to generate a ${puzzleType} puzzle for ${id}. Add more approved clues or lower theme constraints.`);

  const orderedWords = sortWords(best.words);
  const clues = {
    across: orderedWords.filter((word) => word.orientation === 'across'),
    down: orderedWords.filter((word) => word.orientation === 'down')
  };
  const metrics = computeLayoutMetrics({ ...best, words: orderedWords });
  const themeLabel = theme?.name || 'Mixed Theme';
  const puzzle = {
    id,
    ...fields,
    puzzleType,
    title,
    subtitle: `${themeLabel}: grow terms, breeding language, DTF flavor, and culture clues.`,
    status: 'published',
    theme: theme ? { id: theme.id, name: theme.name, description: theme.description } : null,
    adultUseNotice: 'Cannabis-themed parody and education content for adults 21+ where legal.',
    generatedAt: generatedAt || new Date().toISOString(),
    source: { generator: best.source, publicCode: 'crossword-layout-generator is used when available; local fallback is included.' },
    grid: best.grid,
    rows: best.rows,
    cols: best.cols,
    words: orderedWords,
    clues,
    stats: {
      submittedCount: best.submittedCount,
      placedCount: best.placedCount,
      score: bestScore,
      crossings: metrics.crossings,
      openCells: metrics.openCells,
      fillRatio: metrics.fillRatio,
      aspectRatio: metrics.aspectRatio,
      leakCount: 0
    }
  };

  const errors = validatePuzzle(puzzle, {
    minPlacedRatio: 0.55,
    checkClueOrder: true,
    checkClueParity: true,
    checkCrossClueLeaks: preventLeaks
  });
  if (errors.length) throw new Error(errors.join('\n'));
  return puzzle;
}

export function findTheme(themes, id) {
  return themes.find((theme) => theme.id === id) || themes[0] || null;
}

export function scoreLayout(layout) {
  const metrics = computeLayoutMetrics(layout);
  // Prioritize placed word count first, then crossings & density, while penalizing bloated or overly wide grids.
  const widePenalty = Math.max(0, metrics.aspectRatio - 1.15) * 40;
  return Math.round(
    layout.placedCount * 1000
    + metrics.crossings * 22
    + metrics.fillRatio * 120
    - metrics.area * 0.9
    - widePenalty
  );
}

export function toGridEntry(entry) {
  return { ...entry, answer: normalizeAnswer(entry.answer), displayAnswer: entry.answer };
}

function isValidCandidate(candidate, { preventLeaks = true } = {}) {
  if (!candidate || !candidate.words?.length || !candidate.grid?.length) return false;
  const tempPuzzle = {
    id: 'candidate',
    grid: candidate.grid,
    rows: candidate.rows,
    cols: candidate.cols,
    words: candidate.words,
    stats: { submittedCount: candidate.submittedCount, placedCount: candidate.placedCount }
  };
  return validatePuzzle(tempPuzzle, {
    minPlacedRatio: 0.55,
    checkClueOrder: true,
    checkCrossClueLeaks: preventLeaks
  }).length === 0;
}
