export const SAVE_SCHEMA_VERSION = 1;

const CELL_KEY_PATTERN = /^\d+,\d+$/;

export function sanitizeLettersMap(raw) {
  const clean = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
  for (const [key, value] of Object.entries(raw)) {
    if (!CELL_KEY_PATTERN.test(key)) continue;
    const letter = String(value || '').toUpperCase().replace(/[^A-Z]/g, '').slice(-1);
    if (letter) clean[key] = letter;
  }
  return clean;
}

export function unwrapStoredLetters(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  if (typeof parsed.version === 'number' && parsed.letters && typeof parsed.letters === 'object' && !Array.isArray(parsed.letters)) {
    return sanitizeLettersMap(parsed.letters);
  }
  return sanitizeLettersMap(parsed);
}

export function loadStoredLetters(storage, storageKey) {
  try {
    const raw = storage?.getItem?.(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return unwrapStoredLetters(parsed);
  } catch {
    return {};
  }
}

export function saveStoredLetters(storage, storageKey, letters, options = {}) {
  try {
    const clean = sanitizeLettersMap(letters);
    const payload = options.versioned
      ? {
        version: SAVE_SCHEMA_VERSION,
        updatedAt: typeof options.updatedAt === 'number' ? options.updatedAt : Date.now(),
        letters: clean
      }
      : clean;
    storage?.setItem?.(storageKey, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}
