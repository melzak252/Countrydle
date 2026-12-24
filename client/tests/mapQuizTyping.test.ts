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

    // Shorter exact match wins immediately (e.g. "1" before "11", "Baja California" before "Baja California Sur");
    // once the shorter entity is solved, typing the longer name sails past it cleanly.
    expect(matchTypingInput('1', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 10 },
    });
    solved.add(10);
    expect(matchTypingInput('11', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 11 },
    });

    expect(matchTypingInput('baja california', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 12 },
    });
    solved.add(12);
    expect(matchTypingInput('baja california', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'already_solved',
      entity: { id: 12 },
    });
    expect(matchTypingInput('baja california sur', index, solved, { allowPrefixMatch: false })).toMatchObject({
      status: 'matched',
      entity: { id: 13 },
    });
    expect(matchTypingInput('baja california', index, solved, { allowPrefixMatch: true })).toMatchObject({
      status: 'already_solved',
      entity: { id: 12 },
    });
  });

  test('shorter-first prefix matching works across Germany and other colliding region quizzes', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const dataRoot = path.resolve(import.meta.dir, '../../server/map_quiz/data');

    const cases: Array<{ scope: string; shortQuery: string; shortName: string; longQuery: string; longName: string }> = [
      { scope: 'germany_states', shortQuery: 'Sachsen', shortName: 'Sachsen', longQuery: 'Sachsen-Anhalt', longName: 'Sachsen-Anhalt' },
      { scope: 'germany_states', shortQuery: 'Saxony', shortName: 'Sachsen', longQuery: 'Saxony-Anhalt', longName: 'Sachsen-Anhalt' },
      { scope: 'germany_states', shortQuery: 'Saksonia', shortName: 'Sachsen', longQuery: 'Saksonia-Anhalt', longName: 'Sachsen-Anhalt' },
      { scope: 'brazil_states', shortQuery: 'Mato Grosso', shortName: 'Mato Grosso', longQuery: 'Mato Grosso do Sul', longName: 'Mato Grosso do Sul' },
      { scope: 'brazil_states', shortQuery: 'Para', shortName: 'Pará', longQuery: 'Parana', longName: 'Paraná' },
      { scope: 'mexico_states', shortQuery: 'Baja California', shortName: 'Baja California', longQuery: 'Baja California Sur', longName: 'Baja California Sur' },
      { scope: 'krakow_districts', shortQuery: 'Podgorze', shortName: 'Podgórze', longQuery: 'Podgorze Duchackie', longName: 'Podgórze Duchackie' },
      { scope: 'lublin_districts', shortQuery: 'Slawin', shortName: 'Sławin', longQuery: 'Slawinek', longName: 'Sławinek' },
      { scope: 'poznan_districts', shortQuery: 'Piatkowo', shortName: 'Piątkowo', longQuery: 'Piatkowo Polnoc', longName: 'Piątkowo Północ' },
      { scope: 'gdansk_districts', shortQuery: 'Orunia', shortName: 'Orunia–Św. Wojciech–Lipce', longQuery: 'Orunia Gorna', longName: 'Orunia Górna–Gdańsk Południe' },
      { scope: 'seoul_districts', shortQuery: 'Jung', shortName: 'Jung', longQuery: 'Jungnang', longName: 'Jungnang' },
      { scope: 'sf_neighborhoods', shortQuery: 'Presidio', shortName: 'Presidio', longQuery: 'Presidio Heights', longName: 'Presidio Heights' },
      { scope: 'budapest_districts', shortQuery: 'XVII', shortName: 'XVII. Rákosmente', longQuery: 'XVIII', longName: 'XVIII. Pestszentlőrinc' },
    ];

    for (const c of cases) {
      const payload = JSON.parse(fs.readFileSync(path.join(dataRoot, `${c.scope}.json`), 'utf8'));
      const index = buildTypingIndex(payload.entities as MapQuizEntity[]);
      const solved = new Set<number>();

      // Shorter name matches immediately on live typing
      const shortMatch = matchTypingInput(c.shortQuery, index, solved, { allowPrefixMatch: false });
      expect(shortMatch).toMatchObject({ status: 'matched', entity: { name: c.shortName } });
      if (shortMatch.status !== 'matched') continue;
      solved.add(shortMatch.entity.id);

      // While typing the prefix of the longer name, the already-solved shorter entity does not block progress
      expect(matchTypingInput(c.shortQuery, index, solved, { allowPrefixMatch: false })).toMatchObject({
        status: 'already_solved',
        entity: { name: c.shortName },
      });

      // Completing the longer name matches the longer entity immediately
      expect(matchTypingInput(c.longQuery, index, solved, { allowPrefixMatch: false })).toMatchObject({
        status: 'matched',
        entity: { name: c.longName },
      });
    }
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
