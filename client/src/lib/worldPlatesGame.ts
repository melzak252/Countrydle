import { WORLD_PLATES_CATALOG, type WorldPlateCountry } from './worldPlatesCatalog';
import { getPlateRegion, type PlateGeoMeta } from './worldPlatesHints';

export const WORLD_PLATES_MAX_GUESSES = 5;
export const WORLD_PLATES_DAILY_STORAGE_KEY = 'world_plates_daily_v2';
export const WORLD_PLATES_STATS_STORAGE_KEY = 'world_plates_stats_v2';

export type PlateMode = 'daily' | 'endless';

export interface PlateGuessRecord {
  code: string;
  name: string;
  region: PlateGeoMeta['region'];
  correct: boolean;
  sameRegion: boolean;
}

export interface PlateDailyState {
  date: string;
  targetCode: string;
  guesses: PlateGuessRecord[];
  hintsUsed: number;
  isGameOver: boolean;
  won: boolean;
}

export interface PlateStats {
  dailyPlayed: number;
  dailyWon: number;
  dailyStreak: number;
  dailyMaxStreak: number;
  lastDailyDate: string | null;
  endlessStreak: number;
  endlessMaxStreak: number;
  endlessSolved: number;
}

export const EMPTY_PLATE_STATS: PlateStats = {
  dailyPlayed: 0,
  dailyWon: 0,
  dailyStreak: 0,
  dailyMaxStreak: 0,
  lastDailyDate: null,
  endlessStreak: 0,
  endlessMaxStreak: 0,
  endlessSolved: 0,
};

export function utcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getDailyPlateCountry(dateKey = utcDateKey()): WorldPlateCountry {
  const index = hashSeed(`countrydle:world-plates:${dateKey}`) % WORLD_PLATES_CATALOG.length;
  return WORLD_PLATES_CATALOG[index];
}

export function pickEndlessPlateCountry(excludeCodes: Set<string>): WorldPlateCountry {
  const available = WORLD_PLATES_CATALOG.filter((c) => !excludeCodes.has(c.code));
  const candidates = available.length > 0 ? available : WORLD_PLATES_CATALOG;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function normalizeCountrySearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function searchPlateCountries(query: string, excludedCodes: Set<string>, limit = 8): WorldPlateCountry[] {
  const q = normalizeCountrySearch(query);
  const eligible = WORLD_PLATES_CATALOG.filter((c) => !excludedCodes.has(c.code));
  if (!q) {
    return [...eligible].sort((a, b) => a.name.localeCompare(b.name)).slice(0, limit);
  }

  const scored: { country: WorldPlateCountry; rank: number }[] = [];
  for (const country of eligible) {
    const names = [country.name, ...(country.aliases ?? [])].map(normalizeCountrySearch);
    let best = Infinity;
    for (const n of names) {
      if (n === q) best = Math.min(best, 0);
      else if (n.startsWith(q)) best = Math.min(best, 1);
      else if (n.split(/[\s-]+/).some((part) => part.startsWith(q))) best = Math.min(best, 2);
      else if (n.includes(q)) best = Math.min(best, 3);
    }
    if (best < Infinity) scored.push({ country, rank: best });
  }
  scored.sort((a, b) => a.rank - b.rank || a.country.name.length - b.country.name.length || a.country.name.localeCompare(b.country.name));
  return scored.slice(0, limit).map((item) => item.country);
}

export function loadPlateStats(): PlateStats {
  try {
    const raw = localStorage.getItem(WORLD_PLATES_STATS_STORAGE_KEY);
    if (!raw) return { ...EMPTY_PLATE_STATS };
    return { ...EMPTY_PLATE_STATS, ...(JSON.parse(raw) as Partial<PlateStats>) };
  } catch {
    return { ...EMPTY_PLATE_STATS };
  }
}

export function savePlateStats(stats: PlateStats): void {
  try {
    localStorage.setItem(WORLD_PLATES_STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadDailyPlateState(dateKey = utcDateKey()): PlateDailyState | null {
  try {
    const raw = localStorage.getItem(WORLD_PLATES_DAILY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PlateDailyState;
    if (parsed.date !== dateKey) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveDailyPlateState(state: PlateDailyState): void {
  try {
    localStorage.setItem(WORLD_PLATES_DAILY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export function makePlateGuessRecord(guess: WorldPlateCountry, target: WorldPlateCountry): PlateGuessRecord {
  const guessRegion = getPlateRegion(guess);
  const targetRegion = getPlateRegion(target);
  return {
    code: guess.code,
    name: guess.name,
    region: guessRegion,
    correct: guess.code === target.code,
    sameRegion: guessRegion === targetRegion,
  };
}

export function buildPlateShareText(
  mode: PlateMode,
  dateKey: string,
  won: boolean,
  guesses: PlateGuessRecord[],
  hintsUsed: number,
): string {
  const score = won ? `${guesses.length}/${WORLD_PLATES_MAX_GUESSES}` : `X/${WORLD_PLATES_MAX_GUESSES}`;
  const rows = guesses.map((g) => (g.correct ? '🟩' : g.sameRegion ? '🟨' : '⬛')).join('');
  const hintSuffix = hintsUsed > 0 ? ` · ${hintsUsed} hint${hintsUsed === 1 ? '' : 's'}` : '';
  const label = mode === 'daily' ? `Daily ${dateKey}` : 'Endless';
  return `Countrydle World Plates · ${label}\n${score}${hintSuffix}\n${rows}\nhttps://countrydle.online/world-plates`;
}
