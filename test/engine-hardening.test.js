import { describe, expect, it } from 'vitest';
import {
  auditClueBankQuality,
  detectSelfAnswerLeak,
  doesClueLeakAnswer,
  entriesHaveClueConflict,
  findCrossClueLeaks
} from '../src/crossword/clueQuality.js';
import {
  computeLayoutMetrics,
  countGridCrossings,
  renumberAndSortWords,
  trimGridBounds
} from '../src/crossword/format.js';
import { selectEntries } from '../src/crossword/selectEntries.js';
import { buildDailyPuzzle, scoreLayout } from '../src/crossword/generatePuzzle.js';
import { generatePublicLayout } from '../src/crossword/publicLayout.js';
import { generateLocalLayout } from '../src/crossword/localLayout.js';
import { validateClueBankStyle, validatePuzzle } from '../src/crossword/validate.js';
import { exportExolve, exportIpuz } from '../src/crossword/exporters.js';
import {
  SAVE_SCHEMA_VERSION,
  loadStoredLetters,
  sanitizeLettersMap,
  saveStoredLetters
} from '../src/crossword/storage.js';
import {
  createGameSession,
  elapsedSeconds,
  finishGameSession,
  isSessionPaused,
  pauseGameSession,
  resumeGameSession,
  scoreGameSession,
  startGameSession
} from '../src/crossword/gameSession.js';
import { buildCrosswordSnapshot } from '../src/crossword/stateSnapshot.js';

describe('clue quality & cross-clue leak prevention', () => {
  it('detects whole-word single and multi-word answer leaks case-insensitively', () => {
    expect(doesClueLeakAnswer('Pigment tied to flowering growth', 'FLOWERING')).toBe(true);
    expect(doesClueLeakAnswer('Cross involving Blue Mango genetics', 'Blue Mango')).toBe(true);
    expect(doesClueLeakAnswer('Short suffix ending in ing', 'RING')).toBe(false);
    expect(doesClueLeakAnswer('Unrelated terpene profile', 'ROSIN')).toBe(false);
  });

  it('distinguishes full vs partial self-answer leaks', () => {
    expect(detectSelfAnswerLeak({ answer: 'Rosin', clue: 'Solventless rosin extract' }).full).toBe(true);
    const partial = detectSelfAnswerLeak({ answer: 'Fan Leaf', clue: 'Large leaf acting like a solar panel' });
    expect(partial.full).toBe(false);
    expect(partial.partial).toBe('LEAF');
    expect(detectSelfAnswerLeak({ answer: 'Trichome', clue: 'Tiny resin gland covering flowers' })).toEqual({ full: false, partial: null });
  });

  it('finds pairwise cross-clue leaks across words', () => {
    const leaks = findCrossClueLeaks([
      { answer: 'ROSIN', clue: 'Solventless extract pressed from hash', position: 1, orientation: 'across' },
      { answer: 'HASH', clue: 'Concentrated resin glands', position: 2, orientation: 'down' }
    ]);
    expect(leaks).toHaveLength(1);
    expect(leaks[0].sourceAnswer).toBe('ROSIN');
    expect(leaks[0].leakedAnswer).toBe('HASH');
    expect(entriesHaveClueConflict(
      { answer: 'ROSIN', clue: 'Pressed from hash' },
      { answer: 'HASH', clue: 'Concentrated glands' }
    )).toBe(true);
  });

  it('prevents mutually leaking entries from being co-selected by default', () => {
    const bank = [
      { answer: 'ROSIN', clue: 'Solventless extract pressed from hash', category: 'Extracts', difficulty: 'easy' },
      { answer: 'HASH', clue: 'Sieved resin glands', category: 'Extracts', difficulty: 'easy' },
      { answer: 'KIEF', clue: 'Powdery collector dust', category: 'Extracts', difficulty: 'easy' }
    ];
    const selected = selectEntries({ bank, theme: { preferredCategories: ['Extracts'] }, max: 3, random: () => 0 });
    expect(findCrossClueLeaks(selected)).toEqual([]);
    expect(selected.length).toBe(2);

    const unfiltered = selectEntries({ bank, theme: { preferredCategories: ['Extracts'] }, max: 3, random: () => 0, preventLeaks: false });
    expect(unfiltered.length).toBe(3);
  });

  it('audits style-guide criteria and warnings cleanly', () => {
    const { report, warnings } = validateClueBankStyle([
      { answer: 'Cola', clue: 'Main upper floral cluster', category: 'Cultivation', difficulty: 'easy' },
      { answer: 'Seed', clue: 'Tiny seed with a very long clue '.repeat(5), category: '', difficulty: 'impossible' }
    ]);
    expect(report.approvedCount).toBe(2);
    expect(report.invalidDifficulties).toHaveLength(1);
    expect(report.missingCategories).toEqual(['Seed']);
    expect(report.selfFullLeaks).toHaveLength(1);
    expect(report.clueLength.overRecommendedMax).toHaveLength(1);
    expect(warnings.length).toBeGreaterThanOrEqual(4);
    expect(auditClueBankQuality([]).targetMinBank).toBe(300);
  });
});

describe('grid trimming, shared numbering & layout scoring', () => {
  it('trims outer black margins and renumbers in standard top-to-bottom left-to-right order', () => {
    const grid = [
      ['.', '.', '.', '.', '.'],
      ['.', 'C', 'O', 'L', 'A'],
      ['.', 'U', '.', '.', '.'],
      ['.', 'R', '.', '.', '.'],
      ['.', 'E', '.', '.', '.']
    ];
    const words = [
      { answer: 'CURE', clue: 'Slow jar rest', startx: 2, starty: 2, orientation: 'down', position: 9 },
      { answer: 'COLA', clue: 'Main cluster', startx: 2, starty: 2, orientation: 'across', position: 4 }
    ];
    const trimmed = trimGridBounds(grid, words, { pad: 0 });
    expect(trimmed.rows).toBe(4);
    expect(trimmed.cols).toBe(4);
    expect(trimmed.words.map((w) => [w.position, w.orientation, w.startx, w.starty])).toEqual([
      [1, 'across', 1, 1],
      [1, 'down', 1, 1]
    ]);
    expect(countGridCrossings(trimmed.words)).toBe(1);
    expect(renumberAndSortWords([{ startx: 3, starty: 1, orientation: 'down', position: 1 }, { startx: 1, starty: 1, orientation: 'across', position: 9 }]).map((w) => w.position)).toEqual([1, 2]);
  });

  it('produces trimmed, deterministically numbered layouts from public and local engines', () => {
    const words = [
      { answer: 'COLA', clue: 'Main cluster' },
      { answer: 'CLONE', clue: 'Genetic cutting' },
      { answer: 'NODE', clue: 'Branch junction' },
      { answer: 'ROSIN', clue: 'Pressed extract' },
      { answer: 'SEED', clue: 'Starting kernel' }
    ];
    const pub = generatePublicLayout(words);
    const local = generateLocalLayout(words, () => 0.25);
    for (const layout of [pub, local]) {
      expect(layout).not.toBeNull();
      // First row and last row must contain at least one open letter (no dead padding ring)
      expect(layout.grid[0].some((c) => c !== '.')).toBe(true);
      expect(layout.grid[layout.grid.length - 1].some((c) => c !== '.')).toBe(true);
      const positions = layout.words.map((w) => w.position);
      expect(positions.every((p, i) => i === 0 || p >= positions[i - 1])).toBe(true);
    }
    // Local layout is guaranteed connected; publicLayout islands are filtered by generatePuzzle.isValidCandidate()
    const localErrors = validatePuzzle(
      { id: 't', grid: local.grid, rows: local.rows, cols: local.cols, words: local.words, stats: { submittedCount: words.length, placedCount: local.placedCount } },
      { minPlacedRatio: 0.4, checkClueOrder: true }
    );
    expect(localErrors).toEqual([]);
    const pubOrderErrors = validatePuzzle(
      { id: 't', grid: pub.grid, rows: pub.rows, cols: pub.cols, words: pub.words, stats: { submittedCount: words.length, placedCount: pub.placedCount } },
      { minPlacedRatio: 0.4, checkClueOrder: true }
    ).filter((msg) => !msg.includes('disconnected islands'));
    expect(pubOrderErrors).toEqual([]);
  });

  it('scores denser, more compact layouts higher at the same placed word count', () => {
    const compact = {
      placedCount: 2,
      rows: 4,
      cols: 4,
      grid: [
        ['C', 'O', 'L', 'A'],
        ['U', '.', '.', '.'],
        ['R', '.', '.', '.'],
        ['E', '.', '.', '.']
      ],
      words: [
        { answer: 'COLA', startx: 1, starty: 1, orientation: 'across' },
        { answer: 'CURE', startx: 1, starty: 1, orientation: 'down' }
      ]
    };
    const wide = {
      placedCount: 2,
      rows: 3,
      cols: 12,
      grid: Array.from({ length: 3 }, () => Array.from({ length: 12 }, () => '.')),
      words: [
        { answer: 'COLA', startx: 1, starty: 1, orientation: 'across' },
        { answer: 'CURE', startx: 8, starty: 1, orientation: 'across' }
      ]
    };
    expect(computeLayoutMetrics(compact).crossings).toBe(1);
    expect(scoreLayout(compact)).toBeGreaterThan(scoreLayout(wide));
  });

  it('builds leak-free, strictly validated daily puzzles with deterministic generatedAt and engine metrics', () => {
    const bank = [
      { answer: 'COLA', clue: 'Main upper flower cluster', category: 'Cultivation', difficulty: 'easy' },
      { answer: 'CLONE', clue: 'Cutting that copies a parent', category: 'Cultivation', difficulty: 'easy' },
      { answer: 'NODE', clue: 'Branch emergence point', category: 'Plant Anatomy', difficulty: 'easy' },
      { answer: 'ROSIN', clue: 'Heat-pressed extract made from kief', category: 'Extracts', difficulty: 'easy' },
      { answer: 'KIEF', clue: 'Dry resin glands collected under a screen', category: 'Extracts', difficulty: 'easy' },
      { answer: 'SEED', clue: 'Starting vessel for new runs', category: 'Seeds', difficulty: 'easy' },
      { answer: 'TERPENE', clue: 'Aromatic compound shaping bouquet', category: 'Plant Science', difficulty: 'medium' }
    ];
    const themes = [{ id: 't', name: 'Test', description: 'T', preferredCategories: ['Cultivation', 'Extracts', 'Seeds', 'Plant Anatomy', 'Plant Science'] }];
    const puzzle = buildDailyPuzzle({ bank, themes, date: '2026-12-26', themeId: 't', max: 7, attempts: 20, generatedAt: '2026-12-26T00:00:00.000Z' });
    expect(puzzle.generatedAt).toBe('2026-12-26T00:00:00.000Z');
    expect(puzzle.stats.leakCount).toBe(0);
    expect(puzzle.stats.crossings).toBeGreaterThan(0);
    expect(puzzle.stats.fillRatio).toBeGreaterThan(0);
    expect(validatePuzzle(puzzle, { minPlacedRatio: 0.55, checkClueOrder: true, checkClueParity: true, checkCrossClueLeaks: true })).toEqual([]);
  });
});

describe('exporters, versioned storage & Page Visibility session pause', () => {
  it('exports sorted clues and attribution metadata in IPUZ and single-line safe Exolve', () => {
    const puzzle = {
      id: 'exp-1',
      title: 'Line 1\nLine 2',
      subtitle: 'Sub',
      adultUseNotice: 'Adults 21+.',
      rows: 2,
      cols: 4,
      grid: [['C', 'O', 'L', 'A'], ['.', '.', '.', '.']],
      words: [{ answer: 'COLA', clue: 'Top\ncluster', startx: 1, starty: 1, position: 1, orientation: 'across' }],
      clues: {
        across: [
          { answer: 'COLA', clue: 'Later clue', startx: 1, starty: 1, position: 5, orientation: 'across' },
          { answer: 'KIEF', clue: 'Earlier\nclue', startx: 1, starty: 1, position: 2, orientation: 'across' }
        ],
        down: []
      }
    };
    const ipuz = JSON.parse(exportIpuz(puzzle));
    expect(ipuz.author).toBe('THC — Teaching Healthy Cultivation');
    expect(ipuz.publisher).toBe('DTFSeeds');
    expect(ipuz.clues.Across.map(([n]) => n)).toEqual([2, 5]);
    const exolve = exportExolve(puzzle);
    expect(exolve).toContain('exolve-title: Line 1 Line 2');
    expect(exolve).toContain('2. Earlier clue (4)');
  });

  it('migrates legacy flat letter maps and writes/sanitizes v1 envelopes', () => {
    expect(sanitizeLettersMap({ '1,2': 'ab', bad: 'C', '3,4': '9', '5,6': 'z' })).toEqual({ '1,2': 'B', '5,6': 'Z' });
    expect(loadStoredLetters({ getItem: () => '{"1,1":"a","bad":"X"}' }, 'k')).toEqual({ '1,1': 'A' });
    expect(loadStoredLetters({ getItem: () => '{"version":1,"updatedAt":1,"letters":{"2,3":"k","4,4":"!"}}' }, 'k')).toEqual({ '2,3': 'K' });

    let saved = '';
    saveStoredLetters({ setItem: (_k, v) => { saved = v; } }, 'k', { '2,3': 's', nope: 'Q' }, { versioned: true, updatedAt: 42 });
    expect(JSON.parse(saved)).toEqual({ version: SAVE_SCHEMA_VERSION, updatedAt: 42, letters: { '2,3': 'S' } });
  });

  it('pauses and resumes elapsed timer without penalizing background tab time', () => {
    let session = startGameSession(createGameSession('2026-12-26'), 1000);
    expect(elapsedSeconds(session, 11000)).toBe(10);

    session = pauseGameSession(session, 11000);
    expect(isSessionPaused(session)).toBe(true);
    // 60 seconds pass while tab is hidden
    expect(elapsedSeconds(session, 71000)).toBe(10);

    session = resumeGameSession(session, 71000);
    expect(isSessionPaused(session)).toBe(false);
    expect(elapsedSeconds(session, 81000)).toBe(20);
    expect(scoreGameSession(session, elapsedSeconds(session, 81000))).toBe(996);

    const finished = finishGameSession(pauseGameSession(session, 81000), 101000);
    expect(finished.pausedAt).toBeNull();
    expect(elapsedSeconds(finished)).toBe(20);
  });

  it('surfaces saveVersion, lifecycle, and paused state in read-only state snapshot', () => {
    const snap = buildCrosswordSnapshot({
      puzzle: {
        id: 'snap-1',
        title: 'Test',
        rows: 1,
        cols: 4,
        grid: [['C', 'O', 'L', 'A']],
        words: [{ answer: 'COLA', clue: 'Main cluster', startx: 1, starty: 1, position: 1, orientation: 'across' }],
        clues: { across: [{ answer: 'COLA', clue: 'Main cluster', startx: 1, starty: 1, position: 1, orientation: 'across' }], down: [] }
      },
      session: { started: true, paused: true, completed: false, forfeited: false, elapsedSeconds: 12, score: 998, hints: 0, checks: 0, mistakeCount: 0 }
    });
    expect(snap.saveVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(snap.lifecycle).toBe('paused');
    expect(snap.session.paused).toBe(true);
    expect(JSON.stringify(snap)).not.toContain('COLA');
  });
});
