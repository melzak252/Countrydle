import type { MapQuizEntity } from '../types';

export interface MapQuizTypingIndex {
  entities: MapQuizEntity[];
  entitiesById: Map<number, MapQuizEntity>;
  keyToEntityIds: Map<string, number[]>;
  allKeys: Array<{ key: string; entityId: number }>;
}

export type MapQuizTypingMatch =
  | { status: 'matched'; entity: MapQuizEntity }
  | { status: 'already_solved'; entity: MapQuizEntity }
  | { status: 'ambiguous_prefix' }
  | { status: 'no_match' };

const SPECIAL_LATIN_FOLDS: Record<string, string> = {
  ł: 'l',
  ø: 'o',
  ß: 'ss',
  đ: 'd',
  ð: 'd',
  ı: 'i',
  æ: 'ae',
  œ: 'oe',
  þ: 'th',
};

const UMLAUT_DIGRAPH_FOLDS: Record<string, string> = {
  ä: 'ae',
  ö: 'oe',
  ü: 'ue',
};

const ADMIN_NOISE_WORDS = new Set([
  'voivodeship',
  'wojewodztwo',
  'prefecture',
  'oblast',
  'kraj',
  'bezirk',
  'arrondissement',
  'district',
  'region',
  'canton',
  'province',
  'osiedle',
  'dzielnica',
  'rione',
  'autonomous',
  'community',
  'municipality',
  'judetul',
  'judet',
  'county',
  'municipiul',
]);

export function foldLatin(raw: string): string {
  let out = raw.toLowerCase();
  let folded = '';
  for (const ch of out) {
    folded += SPECIAL_LATIN_FOLDS[ch] ?? ch;
  }
  out = folded
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[-–—_.,/()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

function foldGermanUmlauts(raw: string): string {
  let out = '';
  for (const ch of raw.toLowerCase()) {
    out += UMLAUT_DIGRAPH_FOLDS[ch] ?? ch;
  }
  return foldLatin(out);
}

export function expandLatinVariants(raw: string): string[] {
  const variants = new Set<string>();
  const add = (candidate: string) => {
    const cleaned = candidate.replace(/\s+/g, ' ').trim();
    if (cleaned) variants.add(cleaned);
  };

  // Preserve apostrophe as space too (e.g. "Sant'Angelo" -> "sant angelo" AND "santangelo")
  const spaceApostrophe = raw.replace(/['’`]/g, ' ');
  for (const baseForm of [raw, spaceApostrophe]) {
    const base = foldLatin(baseForm);
    const umlaut = foldGermanUmlauts(baseForm);
    add(base);
    add(umlaut);

    for (const form of [base, umlaut]) {
      if (form.startsWith('st ')) add(`saint ${form.slice(3)}`);
      if (form.startsWith('saint ')) add(`st ${form.slice(6)}`);

      const words = form.split(' ');
      const stripped = words.filter((w) => !ADMIN_NOISE_WORDS.has(w)).join(' ').trim();
      if (stripped && stripped !== form && stripped.length >= 2) {
        add(stripped);
      }
    }
  }

  return Array.from(variants);
}

export function buildTypingIndex(entities: MapQuizEntity[]): MapQuizTypingIndex {
  const entitiesById = new Map<number, MapQuizEntity>();
  const keyToEntityIds = new Map<string, number[]>();
  const allKeys: Array<{ key: string; entityId: number }> = [];
  const seenPairs = new Set<string>();

  for (const entity of entities) {
    entitiesById.set(entity.id, entity);
    const candidates = [entity.name, ...(entity.aliases ?? [])];
    for (const cand of candidates) {
      for (const variant of expandLatinVariants(cand)) {
        const pairKey = `${entity.id}:${variant}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        const list = keyToEntityIds.get(variant) ?? [];
        list.push(entity.id);
        keyToEntityIds.set(variant, list);
        allKeys.push({ key: variant, entityId: entity.id });
      }
    }
  }

  return { entities, entitiesById, keyToEntityIds, allKeys };
}

export function matchTypingInput(
  rawInput: string,
  index: MapQuizTypingIndex,
  solvedIds: ReadonlySet<number>,
  options: { allowPrefixMatch: boolean },
): MapQuizTypingMatch {
  const queries = expandLatinVariants(rawInput);
  if (queries.length === 0) return { status: 'no_match' };

  let matchedSolvedEntity: MapQuizEntity | null = null;
  let sawPrefixConflict = false;

  for (const query of queries) {
    const candidateIds = index.keyToEntityIds.get(query);
    if (!candidateIds || candidateIds.length === 0) continue;

    const unsolvedIds = candidateIds.filter((id) => !solvedIds.has(id));
    if (unsolvedIds.length === 0) {
      if (!matchedSolvedEntity) {
        matchedSolvedEntity = index.entitiesById.get(candidateIds[0]) ?? null;
      }
      continue;
    }

    const targetId = unsolvedIds[0];
    if (!options.allowPrefixMatch) {
      // Wait for user to finish typing or press Enter if another unsolved entity starts with this exact prefix
      const otherEntityHasLongerKey = index.allKeys.some(
        ({ key, entityId }) =>
          entityId !== targetId &&
          !solvedIds.has(entityId) &&
          key.length > query.length &&
          key.startsWith(query),
      );
      if (otherEntityHasLongerKey) {
        sawPrefixConflict = true;
        continue;
      }
    }

    const entity = index.entitiesById.get(targetId);
    if (entity) return { status: 'matched', entity };
  }

  if (sawPrefixConflict) return { status: 'ambiguous_prefix' };
  if (matchedSolvedEntity) return { status: 'already_solved', entity: matchedSolvedEntity };
  return { status: 'no_match' };
}

export function formatQuizDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
