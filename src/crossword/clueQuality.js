import { normalizeAnswer } from './format.js';

export const CLUE_DIFFICULTIES = Object.freeze(['easy', 'medium', 'hard', 'expert']);
export const MAX_RECOMMENDED_CLUE_LENGTH = 100;
export const TARGET_MIN_APPROVED_BANK = 300;
export const TARGET_PREFERRED_BANK = 500;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function clueSearchText(clue) {
  return String(clue || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function phrasePattern(phrase) {
  const cleaned = clueSearchText(phrase);
  if (!cleaned) return null;
  return new RegExp(`(?:^| )${escapeRegex(cleaned)}(?: |$)`);
}

function normalizedWordForms(answer) {
  const raw = String(answer || '');
  const forms = new Set();
  const spaced = clueSearchText(raw);
  if (spaced.length >= 4) forms.add(spaced);
  const compact = normalizeAnswer(raw);
  if (compact.length >= 4) forms.add(compact);
  return [...forms];
}

/**
 * Returns true if `clue` contains `candidateAnswer` as a whole word or phrase
 * (case-insensitive, matching both spaced multi-word answers and compact forms).
 */
export function doesClueLeakAnswer(clue, candidateAnswer) {
  const text = clueSearchText(clue);
  if (!text) return false;
  for (const form of normalizedWordForms(candidateAnswer)) {
    const pattern = phrasePattern(form);
    if (pattern && pattern.test(text)) return true;
  }
  return false;
}

/**
 * Checks whether an entry's clue leaks its own answer (full phrase) or one of
 * its significant constituent words (>= 4 letters for multi-word answers).
 */
export function detectSelfAnswerLeak(entry) {
  const answer = String(entry?.displayAnswer || entry?.answer || '');
  const clue = String(entry?.clue || '');
  if (!answer || !clue) return { full: false, partial: null };

  if (doesClueLeakAnswer(clue, answer)) {
    return { full: true, partial: answer };
  }

  const text = clueSearchText(clue);
  const rawParts = clueSearchText(answer).split(' ').filter(Boolean);
  if (rawParts.length > 1) {
    const parts = rawParts.filter((part) => part.length >= 4);
    for (const part of parts) {
      const pattern = phrasePattern(part);
      if (pattern && pattern.test(text)) {
        return { full: false, partial: part };
      }
    }
  }

  return { full: false, partial: null };
}

/**
 * Finds all cross-clue verbatim answer leaks within a list of puzzle words or
 * clue-bank entries.
 */
export function findCrossClueLeaks(words) {
  const items = Array.isArray(words) ? words : [];
  const leaks = [];
  for (let i = 0; i < items.length; i += 1) {
    const source = items[i];
    const sourceNorm = normalizeAnswer(source?.answer);
    const sourceClue = String(source?.clue || '');
    if (!sourceClue) continue;
    for (let j = 0; j < items.length; j += 1) {
      if (i === j) continue;
      const target = items[j];
      const targetNorm = normalizeAnswer(target?.answer);
      if (!targetNorm || targetNorm.length < 4 || targetNorm === sourceNorm) continue;
      const targetLabel = target?.displayAnswer || target?.answer;
      if (doesClueLeakAnswer(sourceClue, targetLabel)) {
        leaks.push({
          sourceAnswer: source?.displayAnswer || source?.answer || '',
          sourcePosition: source?.position ?? null,
          sourceOrientation: source?.orientation ?? null,
          leakedAnswer: targetLabel,
          clue: sourceClue
        });
      }
    }
  }
  return leaks;
}

/**
 * Returns true if either entry's clue leaks the other entry's answer.
 */
export function entriesHaveClueConflict(a, b) {
  if (!a || !b) return false;
  const normA = normalizeAnswer(a.answer);
  const normB = normalizeAnswer(b.answer);
  if (!normA || !normB || normA === normB) return false;
  const labelA = a.displayAnswer || a.answer;
  const labelB = b.displayAnswer || b.answer;
  return doesClueLeakAnswer(a.clue, labelB) || doesClueLeakAnswer(b.clue, labelA);
}

/**
 * Audits a clue bank against docs/CLUE_STYLE_GUIDE.md criteria.
 */
export function auditClueBankQuality(entries) {
  const approved = (Array.isArray(entries) ? entries : []).filter((entry) => entry?.approved !== false);
  const validDiffs = new Set(CLUE_DIFFICULTIES);
  const difficultyCounts = { easy: 0, medium: 0, hard: 0, expert: 0, other: 0 };
  const invalidDifficulties = [];
  const missingCategories = [];
  const selfFullLeaks = [];
  const selfPartialLeaks = [];
  const overLengthClues = [];
  let minLength = approved.length ? Infinity : 0;
  let maxLength = 0;
  let totalLength = 0;

  for (const entry of approved) {
    const clue = String(entry?.clue || '').trim();
    const len = clue.length;
    if (len < minLength) minLength = len;
    if (len > maxLength) maxLength = len;
    totalLength += len;
    if (len > MAX_RECOMMENDED_CLUE_LENGTH) {
      overLengthClues.push({ answer: entry.answer, length: len, clue });
    }

    const diff = String(entry?.difficulty || '').toLowerCase();
    if (validDiffs.has(diff)) difficultyCounts[diff] += 1;
    else {
      difficultyCounts.other += 1;
      invalidDifficulties.push({ answer: entry.answer, difficulty: entry?.difficulty ?? null });
    }

    if (!entry?.category || !String(entry.category).trim()) {
      missingCategories.push(entry.answer);
    }

    const selfLeak = detectSelfAnswerLeak(entry);
    if (selfLeak.full) selfFullLeaks.push({ answer: entry.answer, matched: selfLeak.partial, clue });
    else if (selfLeak.partial) selfPartialLeaks.push({ answer: entry.answer, matched: selfLeak.partial, clue });
  }

  const crossClueLeaks = findCrossClueLeaks(approved);
  const uniqueAnswers = new Set(approved.map((entry) => normalizeAnswer(entry.answer)).filter(Boolean)).size;

  return {
    approvedCount: approved.length,
    uniqueAnswers,
    targetMinBank: TARGET_MIN_APPROVED_BANK,
    targetPreferredBank: TARGET_PREFERRED_BANK,
    remainingToMinTarget: Math.max(0, TARGET_MIN_APPROVED_BANK - uniqueAnswers),
    difficultyCounts,
    invalidDifficulties,
    missingCategories,
    clueLength: {
      min: minLength === Infinity ? 0 : minLength,
      avg: approved.length ? Math.round((totalLength / approved.length) * 10) / 10 : 0,
      max: maxLength,
      overRecommendedMax: overLengthClues
    },
    selfFullLeaks,
    selfPartialLeaks,
    crossClueLeaks
  };
}
