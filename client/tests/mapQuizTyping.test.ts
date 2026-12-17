import { describe, expect, test } from 'bun:test';
import {
  buildTypingIndex,
  expandLatinVariants,
  foldLatin,
  formatQuizDuration,
  matchTypingInput,
} from '../src/lib/mapQuizTyping';
import type { MapQuizEntity } from '../src/types';

describe('mapQuizTyping', () => {
  test('foldLatin normalizes diacritics, Polish ł, Turkish ı/ğ/ş, and German ß', () => {
    expect(foldLatin('Śródmieście')).toBe('srodmiescie');
    expect(foldLatin('Łódzkie')).toBe('lodzkie');
    expect(foldLatin('Warmińsko-Mazurskie')).toBe('warminsko mazurskie');
    expect(foldLatin('İstanbul, Ağrı, Şırnak')).toBe('istanbul agri sirnak');
    expect(foldLatin('Baden-Württemberg')).toBe('baden wurttemberg');
    expect(foldLatin('Weißenburg')).toBe('weissenburg');
    expect(foldLatin("Provence-Alpes-Côte d'Azur")).toBe('provence alpes cote dazur');
  });

  test('expandLatinVariants preserves apostrophe spaces, umlaut digraphs, and strips admin noise', () => {
    expect(expandLatinVariants('Thüringen')).toContain('thueringen');
    expect(expandLatinVariants('Thüringen')).toContain('thuringen');
    expect(expandLatinVariants('Bavaria')).toContain('bavaria');
    expect(expandLatinVariants("Valle d'Aosta")).toContain('valle d aosta');
    expect(expandLatinVariants('Osaka Prefecture')).toContain('osaka');
    expect(expandLatinVariants('St. Gallen')).toContain('saint gallen');
  });

  test('matchTypingInput supports multilingual aliases across Latin, Polish, English, Japanese, and numbers', () => {
    const entities: MapQuizEntity[] = [
      { id: 1, name: 'Łódzkie', aliases: ['Łódź', 'Lodz Voivodeship'] },
      { id: 2, name: 'Île-de-France', aliases: ['Ile de France', 'Region Parisienne'] },
      { id: 3, name: 'Baden-Württemberg', aliases: ['Badenia-Wirtembergia', 'Baden-Wuerttemberg'] },
      { id: 4, name: 'Lombardy', aliases: ['Lombardia'] },
      { id: 5, name: 'Catalonia', aliases: ['Cataluña', 'Catalunya', 'Katalonia'] },
      { id: 6, name: 'Lviv', aliases: ['Львів', 'Lwów', 'Lviv Oblast'] },
      { id: 7, name: 'Şanlıurfa', aliases: ['Sanliurfa', 'Urfa'] },
      { id: 8, name: 'Hokkaido', aliases: ['Hokkaidō', '北海道'] },
      { id: 9, name: 'Zurich', aliases: ['Zürich', 'Zurych'] },
      { id: 10, name: '1st Arrondissement', aliases: ['1', 'I', 'Louvre'] },
      { id: 11, name: '11th Arrondissement', aliases: ['11', 'XI', 'Popincourt'] },
      { id: 12, name: 'Baja California', aliases: ['BC'] },
      { id: 13, name: 'Baja California Sur', aliases: ['BCS'] },
    ];

    const index = buildTypingIndex(entities);
    const solved = new Set<number>();

    // Plain ASCII & umlaut digraphs
    expect(matchTypingInput('lodzkie', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 1 },
    });
    expect(matchTypingInput('ile-de-france', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 2 },
    });
    expect(matchTypingInput('Baden-Wuerttemberg', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 3 },
    });
    // Polish & native aliases
    expect(matchTypingInput('Lombardia', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 4 },
    });
    expect(matchTypingInput('Katalonia', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 5 },
    });
    expect(matchTypingInput('lwow', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 6 },
    });
    expect(matchTypingInput('Sanliurfa', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 7 },
    });
    expect(matchTypingInput('北海道', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 8 },
    });
    expect(matchTypingInput('Zurych', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 9 },
    });

    // Prefix guard: typing "1" live waits because "11" starts with "1", but Enter submits "1"
    expect(matchTypingInput('1', index, solved, { allowPrefixMatch: false })).toEqual({
      status: 'ambiguous_prefix',
    });
    expect(matchTypingInput('1', index, solved, { allowPrefixMatch: true })).toMatchObject({
      status: 'matched',
      entity: { id: 10 },
    });

    // Prefix guard: "baja california" waits live because "baja california sur" is unsolved; once Sur is solved, it matches immediately
    expect(matchTypingInput('baja california', index, solved, { allowPrefixMatch: false })).toEqual({
      status: 'ambiguous_prefix',
    });
    solved.add(13);
    expect(matchTypingInput('baja california', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 12 },
    });

    // Already solved check on Enter submit
    solved.add(12);
    expect(matchTypingInput('baja california', index, solved, { allowPrefixMatch: true })).toMatchObject({
      status: 'already_solved',
      entity: { id: 12 },
    });
  });

  test('formatQuizDuration formats mm:ss', () => {
    expect(formatQuizDuration(0)).toBe('00:00');
    expect(formatQuizDuration(65)).toBe('01:05');
    expect(formatQuizDuration(612)).toBe('10:12');
  });

  test('Romania, Gdansk, Poznan, Lublin, and Silesia entity catalogs have zero alias collisions and match folded inputs', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const dataRoot = path.resolve(import.meta.dir, '../../server/map_quiz/data');

    const cases: Array<{ scope: string; queries: Array<[string, string]> }> = [
      {
        scope: 'romania_counties',
        queries: [
          ['brasov', 'Brașov'],
          ['arges', 'Argeș'],
          ['bistrita nasaud', 'Bistrița-Năsăud'],
          ['bucharest', 'Bucharest'],
          ['bukareszt', 'Bucharest'],
          ['judetul timis', 'Timiș'],
          ['municipiul bucuresti', 'Bucharest'],
        ],
      },
      {
        scope: 'gdansk_districts',
        queries: [
          ['siodmy dwor', 'VII Dwór'],
          ['orunia', 'Orunia–Św. Wojciech–Lipce'],
          ['zabianka', 'Żabianka–Wejhera–Jelitkowo–Tysiąclecia'],
          ['morena', 'Piecki–Migowo'],
        ],
      },
      {
        scope: 'poznan_districts',
        queries: [
          ['lazarz', 'Św. Łazarz'],
          ['ostrow tumski', 'Ostrów Tumski-Śródka-Zawady-Komandoria'],
          ['debiec', 'Zielony Dębiec'],
        ],
      },
      {
        scope: 'lublin_districts',
        queries: [
          ['srodmiescie', 'Śródmieście'],
          ['za cukrownia', 'Za Cukrownią'],
          ['hajdow', 'Hajdów-Zadębie'],
        ],
      },
      {
        scope: 'silesia_cities',
        queries: [
          ['swietochlowice', 'Świętochłowice'],
          ['dabrowa gornicza', 'Dąbrowa Górnicza'],
          ['siemianowice', 'Siemianowice Śląskie'],
          ['piekary', 'Piekary Śląskie'],
        ],
      },
    ];

    for (const { scope, queries } of cases) {
      const payload = JSON.parse(fs.readFileSync(path.join(dataRoot, `${scope}.json`), 'utf8')) as {
        entities: MapQuizEntity[];
      };
      const index = buildTypingIndex(payload.entities);
      for (const [key, ids] of index.keyToEntityIds.entries()) {
        expect({ scope, key, count: ids.length }).toEqual({ scope, key, count: 1 });
      }
      const solved = new Set<number>();
      for (const [q, expectedName] of queries) {
        const res = matchTypingInput(q, index, solved, { allowPrefixMatch: true });
        expect(res).toMatchObject({ status: 'matched', entity: { name: expectedName } });
      }
    }
  });
});
