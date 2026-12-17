const PLAYED_DAYS_KEY = 'countrydle_played_days_v1';
const RATE_US_STATE_KEY = 'countrydle_rate_us_v1';
const RESULT_DATE_SUFFIX_RE = /(\d{4}-\d{2}-\d{2})$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export type RatePromptState = 'ready' | 'submitted' | 'dismissed' | 'snoozed';

interface StoredRateUsState {
  status: 'submitted' | 'dismissed' | 'snoozed';
  rating?: number;
  until?: number;
}

function isIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

export function recordPlayedDay(date: string): void {
  if (!isIsoDate(date)) return;
  try {
    const raw = window.localStorage.getItem(PLAYED_DAYS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const existing: string[] = Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && isIsoDate(item))
      : [];
    if (existing.includes(date)) return;
    const next = [...existing, date].sort();
    window.localStorage.setItem(PLAYED_DAYS_KEY, JSON.stringify(next));
  } catch {
    // Storage may be unavailable in restricted contexts.
  }
}

export function getLocalPlayedDaysCount(): number {
  const days = new Set<string>();
  try {
    const storage = window.localStorage;
    const raw = storage.getItem(PLAYED_DAYS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string' && isIsoDate(item)) {
            days.add(item);
          }
        }
      }
    }
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key) continue;
      if (!key.startsWith('countrydle_guest_result_v1_') && !key.startsWith('guess_game_')) {
        continue;
      }
      const match = RESULT_DATE_SUFFIX_RE.exec(key);
      if (match && isIsoDate(match[1])) {
        days.add(match[1]);
      }
    }
  } catch {
    return days.size;
  }
  return days.size;
}

export function getRatePromptState(now: number = Date.now()): RatePromptState {
  try {
    const raw = window.localStorage.getItem(RATE_US_STATE_KEY);
    if (!raw) return 'ready';
    const parsed = JSON.parse(raw) as Partial<StoredRateUsState>;
    if (parsed.status === 'submitted') return 'submitted';
    if (parsed.status === 'dismissed') return 'dismissed';
    if (parsed.status === 'snoozed') {
      if (typeof parsed.until === 'number' && parsed.until > now) {
        return 'snoozed';
      }
      return 'ready';
    }
    return 'ready';
  } catch {
    return 'ready';
  }
}

export function markRateSubmitted(rating: number): void {
  try {
    const payload: StoredRateUsState = { status: 'submitted', rating };
    window.localStorage.setItem(RATE_US_STATE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors.
  }
}

export function snoozeRatePrompt(days = 14, now: number = Date.now()): void {
  try {
    const payload: StoredRateUsState = {
      status: 'snoozed',
      until: now + days * DAY_MS,
    };
    window.localStorage.setItem(RATE_US_STATE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors.
  }
}

export function dismissRatePrompt(): void {
  try {
    const payload: StoredRateUsState = { status: 'dismissed' };
    window.localStorage.setItem(RATE_US_STATE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors.
  }
}
