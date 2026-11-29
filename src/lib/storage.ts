import type { OvertimeEntry } from '@/types';
import type { LanguageMode } from '@/lib/parse';

const STORAGE_KEY = 'shiftlog.entries.v1';
const LANGUAGE_KEY = 'shiftlog.lang.v1';

export function loadEntries(): OvertimeEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is OvertimeEntry =>
        typeof e?.id === 'string' &&
        typeof e?.workedAt === 'string' &&
        typeof e?.task === 'string' &&
        typeof e?.hours === 'number' &&
        Number.isFinite(e.hours)
    );
  } catch {
    return [];
  }
}

export function saveEntries(entries: OvertimeEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // storage unavailable (private mode); app still works in-session
  }
}

export function loadLanguage(): LanguageMode {
  try {
    const raw = localStorage.getItem(LANGUAGE_KEY);
    return raw === 'hinglish' || raw === 'english' ? raw : 'auto';
  } catch {
    return 'auto';
  }
}

export function saveLanguage(mode: LanguageMode): void {
  try {
    localStorage.setItem(LANGUAGE_KEY, mode);
  } catch {
    // storage unavailable; language resets to auto on reload
  }
}
