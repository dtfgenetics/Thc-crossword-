import { normalizeAnswer } from './format.js';
import { entriesHaveClueConflict } from './clueQuality.js';

export function selectEntries({ bank, theme, max = 28, random = Math.random, preventLeaks = true }) {
  const seen = new Set();
  const approved = [];

  for (const entry of bank.filter((item) => item.approved !== false)) {
    const normalizedAnswer = normalizeAnswer(entry.answer);
    if (normalizedAnswer.length < 3 || seen.has(normalizedAnswer)) continue;
    seen.add(normalizedAnswer);
    approved.push({ ...entry, normalizedAnswer });
  }

  const preferred = new Set(theme?.preferredCategories || []);
  const scored = approved.map((entry) => ({
    entry,
    score: (preferred.has(entry.category) ? 100 : 0) + difficultyWeight(entry.difficulty) + random()
  }));

  const ordered = scored
    .sort((a, b) => b.score - a.score || a.entry.normalizedAnswer.localeCompare(b.entry.normalizedAnswer));

  if (!preventLeaks) {
    return ordered.slice(0, max).map((item) => item.entry);
  }

  const selected = [];
  for (const item of ordered) {
    if (selected.length >= max) break;
    const conflicts = selected.some((existing) => entriesHaveClueConflict(existing, item.entry));
    if (conflicts) continue;
    selected.push(item.entry);
  }
  return selected;
}

export function difficultyWeight(difficulty) {
  const value = String(difficulty || '').toLowerCase();
  if (value === 'easy') return 8;
  if (value === 'medium') return 6;
  if (value === 'hard') return 4;
  if (value === 'expert') return 2;
  return 1;
}
