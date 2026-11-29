import type { ParsedDraft } from '@/types';

export type LanguageMode = 'auto' | 'hinglish' | 'english';

export const LANGUAGE_OPTIONS: Array<{ id: LanguageMode; label: string; hint: string }> = [
  { id: 'auto', label: 'Auto-Detect', hint: 'Hinglish / English mix' },
  { id: 'hinglish', label: 'Hinglish', hint: 'Hindi phrases + English tech terms' },
  { id: 'english', label: 'English', hint: 'Plain English notes' },
];

const UNIT_RE = '(?:hours?|hrs?|hr|h|ghant[ae]s?|ghante|ghanta)';

const HINGLISH_WORD_HOURS: Record<string, number> = {
  aadha: 0.5, aadhaa: 0.5, sava: 0.25, dedh: 1.5, dhai: 2.5,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5,
  chhe: 6, cheh: 6, saat: 7, aath: 8, nau: 9, das: 10, dus: 10,
};

const ENGLISH_WORD_HOURS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, half: 0.5, quarter: 0.25,
};

const HINGLISH_DATES = [
  { re: /\baaj\b/i, offsetDays: 0 },
  { re: /\bkal\b/i, offsetDays: -1 },
  { re: /\bparso\b/i, offsetDays: -2 },
];

const ENGLISH_DATES = [
  { re: /\btoday\b/i, offsetDays: 0 },
  { re: /\byesterday\b/i, offsetDays: -1 },
  { re: /\bday before yesterday\b/i, offsetDays: -2 },
];

export const TECH_TERMS = [
  'payroll', 'appraisal', 'invoice', 'report', 'presentation', 'dashboard',
  'deployment', 'audit', 'reconciliation', 'timesheet', 'compliance',
  'migration', 'database', 'server', 'client', 'meeting', 'email', 'excel',
  'data', 'documentation', 'analytics', 'testing', 'code', 'review', 'sheet',
];

const HINGLISH_MARKERS = [
  'aaj', 'kal', 'parso', 'baith', 'kar', 'kiya', 'liya', 'diya', 'bhi', 'aur',
  'mein', 'ghanta', 'ghante', 'banaya', 'tha', 'hai', 'sab', 'taraf', 'se',
  'ka', 'ki', 'ke',
];

const ENGLISH_MARKERS = [
  'the', 'and', 'for', 'with', 'completed', 'finished', 'worked', 'extra',
  'overtime', 'submitted', 'prepared', 'sent', 'stayed', 'today', 'yesterday',
];

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function detectLanguageMix(text: string): { languages: string[]; techTerms: string[] } {
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const wordSet = new Set(words);
  const hasHindi = HINGLISH_MARKERS.some((m) => wordSet.has(m));
  const hasEnglish =
    ENGLISH_MARKERS.some((m) => wordSet.has(m)) || TECH_TERMS.some((t) => wordSet.has(t));

  const languages: string[] = [];
  if (hasHindi) languages.push('Hindi');
  if (hasEnglish || (!hasHindi && words.length > 0)) languages.push('English');
  if (languages.length === 0) languages.push('English');

  const techTerms = TECH_TERMS.filter((t) => new RegExp(`\\b${escapeRe(t)}s?\\b`, 'i').test(text));
  return { languages, techTerms };
}

function resolveHours(raw: string, pool: Record<string, number>): number | null {
  const numeric = parseFloat(raw);
  if (!Number.isNaN(numeric)) return numeric;
  return pool[raw.toLowerCase().trim()] ?? null;
}

export function parseNote(text: string, mode: LanguageMode = 'auto'): ParsedDraft {
  const now = new Date();
  let task = text.trim();
  let hours: number | null = null;

  const dateSets = mode === 'english' ? [ENGLISH_DATES] : [HINGLISH_DATES, ENGLISH_DATES];
  for (const set of dateSets) {
    let matched = false;
    for (const { re, offsetDays } of set) {
      if (re.test(task)) {
        now.setDate(now.getDate() + offsetDays);
        task = task.replace(re, '');
        matched = true;
        break;
      }
    }
    if (matched) break;
  }

  const pool =
    mode === 'english' ? ENGLISH_WORD_HOURS : { ...HINGLISH_WORD_HOURS, ...ENGLISH_WORD_HOURS };
  const wordAlts = Object.keys(pool).join('|');
  const HOUR_PATTERNS: RegExp[] = [
    new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${UNIT_RE}\\b`, 'i'),
    new RegExp(`(${wordAlts})\\s*${UNIT_RE}\\b`, 'i'),
    new RegExp(`(${UNIT_RE})\\s*(\\d+(?:\\.\\d+)?)\\b`, 'i'),
    new RegExp(`(${UNIT_RE})\\s+(${wordAlts})\\b`, 'i'),
  ];

  for (const re of HOUR_PATTERNS) {
    const match = task.match(re);
    if (!match) continue;
    const candidate = resolveHours(match[2] ?? match[1], pool);
    if (candidate !== null && candidate > 0) {
      hours = candidate;
      task = task.replace(re, ' ');
      break;
    }
  }

  task = task
    .replace(/\b(extra|overtime|ot)\b/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.])/g, '$1')
    .trim();
  if (task.length > 0) {
    task = task.charAt(0).toUpperCase() + task.slice(1);
  }

  return {
    workedAt: now.toISOString(),
    task: task || text.trim(),
    hours: hours !== null ? String(hours) : '',
  };
}

export function toDateTimeLocal(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
