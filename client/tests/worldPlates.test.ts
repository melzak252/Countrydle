import { describe, expect, test } from 'bun:test';
import { WORLD_PLATES_CATALOG } from '../src/lib/worldPlatesCatalog';
import { WORLD_PLATES_GEO_META, getPlateRegion } from '../src/lib/worldPlatesHints';
import {
  buildPlateShareText,
  getDailyPlateCountry,
  makePlateGuessRecord,
  pickEndlessPlateCountry,
  searchPlateCountries,
} from '../src/lib/worldPlatesGame';

describe('worldPlatesCatalog & hints', () => {
  test('every country has unique code, valid dimensions, and full geo metadata', () => {
    expect(WORLD_PLATES_CATALOG.length).toBeGreaterThanOrEqual(60);
    const codes = new Set<string>();
    const regions = new Set<string>();
    for (const c of WORLD_PLATES_CATALOG) {
      expect(codes.has(c.code)).toBe(false);
      codes.add(c.code);
      const meta = WORLD_PLATES_GEO_META[c.code];
      expect(meta).toBeDefined();
      expect(meta.subregion.length).toBeGreaterThan(2);
      expect(meta.plateTrivia.length).toBeGreaterThan(10);
      // Trivia hint must not leak the exact country name
      expect(meta.plateTrivia.toLowerCase()).not.toContain(c.name.toLowerCase());
      regions.add(getPlateRegion(c));
      expect(c.front.widthMm).toBeGreaterThan(100);
      expect(c.rear.widthMm).toBeGreaterThan(100);
    }
    expect(regions.has('North America')).toBe(true);
    expect(regions.has('South America')).toBe(true);
    expect(regions.has('Europe')).toBe(true);
    expect(regions.has('Asia')).toBe(true);
    expect(regions.has('Africa')).toBe(true);
    expect(regions.has('Oceania')).toBe(true);
  });
});

describe('worldPlatesGame', () => {
  test('getDailyPlateCountry is deterministic per UTC date', () => {
    expect(getDailyPlateCountry('2026-12-26').code).toBe(getDailyPlateCountry('2026-12-26').code);
  });

  test('searchPlateCountries handles aliases, diacritics, alphabetical default, and exclusions', () => {
    expect(searchPlateCountries('uk', new Set())[0]?.code).toBe('GB');
    expect(searchPlateCountries('turkiye', new Set())[0]?.code).toBe('TR');
    expect(searchPlateCountries('pol', new Set())[0]?.code).toBe('PL');
    expect(searchPlateCountries('pol', new Set(['PL'])).some((c) => c.code === 'PL')).toBe(false);
    const defaults = searchPlateCountries('', new Set(), 5).map((c) => c.name);
    expect(defaults).toEqual([...defaults].sort((a, b) => a.localeCompare(b)));
  });

  test('pickEndlessPlateCountry avoids excluded codes', () => {
    const lastIdx = WORLD_PLATES_CATALOG.length - 1;
    const exclude = new Set(WORLD_PLATES_CATALOG.slice(0, lastIdx).map((c) => c.code));
    expect(pickEndlessPlateCountry(exclude).code).toBe(WORLD_PLATES_CATALOG[lastIdx].code);
  });

  test('makePlateGuessRecord splits North and South America cleanly', () => {
    const mx = WORLD_PLATES_CATALOG.find((c) => c.code === 'MX')!;
    const br = WORLD_PLATES_CATALOG.find((c) => c.code === 'BR')!;
    const ar = WORLD_PLATES_CATALOG.find((c) => c.code === 'AR')!;
    const mxVsBr = makePlateGuessRecord(mx, br);
    const arVsBr = makePlateGuessRecord(ar, br);
    expect(mxVsBr.region).toBe('North America');
    expect(mxVsBr.sameRegion).toBe(false);
    expect(arVsBr.region).toBe('South America');
    expect(arVsBr.sameRegion).toBe(true);
  });

  test('buildPlateShareText formats score, hints, and emoji feedback', () => {
    const text = buildPlateShareText(
      'daily',
      '2026-12-26',
      true,
      [
        { code: 'DE', name: 'Germany', region: 'Europe', correct: false, sameRegion: true },
        { code: 'PL', name: 'Poland', region: 'Europe', correct: true, sameRegion: true },
      ],
      1,
    );
    expect(text).toContain('2/5 · 1 hint');
    expect(text).toContain('🟨🟩');
    expect(text).toContain('/world-plates');
  });
});
