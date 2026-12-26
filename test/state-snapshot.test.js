import { describe, expect, it } from 'vitest';
import {
  SNAPSHOT_GLOBAL_KEY,
  SNAPSHOT_SCHEMA_VERSION,
  buildCrosswordSnapshot
} from '../src/crossword/stateSnapshot.js';

const SAMPLE_PUZZLE = {
  id: '2026-12-25',
  title: 'THC Daily Crossword',
  date: '2026-12-25',
  theme: { id: 'dtf-genetics', name: 'DTF Genetics' },
  rows: 4,
  cols: 4,
  grid: [
    ['C', 'O', 'L', 'A'],
    ['U', '.', 'E', '.'],
    ['R', '.', 'A', '.'],
    ['E', '.', 'F', '.']
  ],
  words: [
    { position: 1, orientation: 'across', startx: 1, starty: 1, clue: 'Main terminal cluster of buds', answer: 'COLA' },
    { position: 1, orientation: 'down', startx: 1, starty: 1, clue: 'Post-dry aging process', answer: 'CURE' },
    { position: 2, orientation: 'down', startx: 3, starty: 1, clue: 'Solar panel of the canopy', answer: 'LEAF' }
  ],
  clues: {
    across: [
      { position: 1, orientation: 'across', startx: 1, starty: 1, clue: 'Main terminal cluster of buds', answer: 'COLA' }
    ],
    down: [
      { position: 2, orientation: 'down', startx: 3, starty: 1, clue: 'Solar panel of the canopy', answer: 'LEAF' },
      { position: 1, orientation: 'down', startx: 1, starty: 1, clue: 'Post-dry aging process', answer: 'CURE' }
    ]
  }
};

describe('crossword read-only state snapshot', () => {
  it('returns a versioned deeply frozen snapshot with sorted clues and zero leaked answers', () => {
    const snap = buildCrosswordSnapshot({
      puzzle: SAMPLE_PUZZLE,
      letters: { '1,1': 'C', '2,1': 'X' },
      active: { x: 1, y: 1, orientation: 'across' },
      checking: false,
      session: {
        started: true,
        completed: false,
        forfeited: false,
        elapsedSeconds: 42,
        score: 985,
        hints: 1,
        checks: 0,
        mistakeCount: 0
      },
      archiveCount: 85
    });

    expect(SNAPSHOT_GLOBAL_KEY).toBe('__THC_CROSSWORD_STATE__');
    expect(snap.schemaVersion).toBe(SNAPSHOT_SCHEMA_VERSION);
    expect(snap.gameId).toBe('crossword');
    expect(snap.readOnly).toBe(true);
    expect(Object.isFrozen(snap)).toBe(true);
    expect(Object.isFrozen(snap.grid)).toBe(true);
    expect(Object.isFrozen(snap.grid[0][0])).toBe(true);
    expect(Object.isFrozen(snap.clues.down)).toBe(true);

    // Numerically sorted clues
    expect(snap.clues.down.map((c) => c.position)).toEqual([1, 2]);
    expect(snap.clues.across[0].filledCount).toBe(2);
    expect(snap.clues.across[0].isActive).toBe(true);

    // No answer leakage anywhere in serialized JSON
    const json = JSON.stringify(snap);
    expect(json).not.toContain('COLA');
    expect(json).not.toContain('CURE');
    expect(json).not.toContain('LEAF');
    expect(json).not.toContain('"solution"');
    expect(json).not.toContain('"answer"');

    // Empty/unfilled cell exposes null value, not underlying solution letter
    expect(snap.grid[0][2].value).toBeNull();
    expect(snap.grid[0][2].hasEntry).toBe(false);
    expect(snap.grid[0][2].checkStatus).toBe('empty');

    // Non-checking mode omits correctness leak
    expect(snap.grid[0][1].checkStatus).toBe('unchecked');
    expect(snap.progress.correctCount).toBeUndefined();
    expect(snap.progress.incorrectCount).toBeUndefined();

    // Session metrics preserved cleanly
    expect(snap.session).toEqual({
      started: true,
      paused: false,
      completed: false,
      forfeited: false,
      elapsedSeconds: 42,
      score: 985,
      hints: 1,
      checks: 0,
      mistakeCount: 0
    });
    expect(snap.lifecycle).toBe('playing');
    expect(snap.saveVersion).toBe(1);
    expect(snap.archiveCount).toBe(85);
  });

  it('reports correct/incorrect check statuses when checking mode is active without leaking answers', () => {
    const snap = buildCrosswordSnapshot({
      puzzle: SAMPLE_PUZZLE,
      letters: { '1,1': 'C', '2,1': 'Z' },
      active: { x: 2, y: 1, orientation: 'across' },
      checking: true
    });

    expect(snap.grid[0][0].checkStatus).toBe('correct');
    expect(snap.grid[0][1].checkStatus).toBe('incorrect');
    expect(snap.grid[0][2].checkStatus).toBe('empty');
    expect(snap.progress.correctCount).toBe(1);
    expect(snap.progress.incorrectCount).toBe(1);
    expect(JSON.stringify(snap)).not.toContain('COLA');
  });
});
