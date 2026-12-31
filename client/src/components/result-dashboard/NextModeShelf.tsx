import { useMemo } from 'react';
import { ArrowRight, Compass, Swords } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useDailyClock } from '../../hooks/useDailyClock';
import { MAP_QUIZ_PATHS, parseMapGameMode } from '../../lib/mapGameMode';
import { CITY_MAP_QUIZ_CATALOG, REGION_MAP_QUIZ_CATALOG } from '../../lib/mapQuizCatalog';
import { hasDailyPlay } from '../../lib/dailyPlay';

interface NextModeShelfProps {
  currentPath: string;
  duelMode?: string;
  variant?: 'shelf' | 'result';
}

type RecommendationGroup = 'featured-daily' | 'other-daily' | 'repeatable';
type ProgressStorageKind = 'game' | 'marker' | 'flag-shades' | 'border-hop' | 'atlas-link';

export interface DailyModeCard {
  path: string;
  name: string;
  tag: string;
  accent: string;
  group: RecommendationGroup;
  playedMode?: string;
  progress?: ProgressStorageKind;
  storageKey?: (today: string) => string;
}

// Featured daily progression: Countrydle, Flagdle, Flag Shades, map-click quizzes, coats of arms, London Boroughs, Border Hop.
export const DAILY_MODE_POOL: DailyModeCard[] = [
  {
    path: '/game',
    name: 'Countrydle',
    tag: '10 questions · World',
    accent: 'border-t-app-accent',
    group: 'featured-daily',
    playedMode: 'country',
    progress: 'game',
    storageKey: (d) => `guess_game_country_${d}`,
  },
  {
    path: '/flagdle',
    name: 'Flagdle',
    tag: '12 tile flag reveal',
    accent: 'border-t-[#a84436]',
    group: 'featured-daily',
    playedMode: 'flagdle',
    progress: 'game',
    storageKey: (d) => `guess_game_flagdle_${d}`,
  },
  {
    path: MAP_QUIZ_PATHS.powiaty,
    name: 'Powiat Map Quiz',
    tag: 'Daily · 10 powiats',
    accent: 'border-t-app-accent',
    group: 'featured-daily',
    progress: 'marker',
    storageKey: (d) => `map_quiz_powiaty_${d}`,
  },
  {
    path: MAP_QUIZ_PATHS.us_states,
    name: 'US State Map Quiz',
    tag: 'Daily · 10 map picks',
    accent: 'border-t-[#355c7d]',
    group: 'featured-daily',
    progress: 'marker',
    storageKey: (d) => `map_quiz_us_states_${d}`,
  },
  {
    path: '/herby-powiatow',
    name: 'County Coats of Arms',
    tag: 'Daily Polish heraldry',
    accent: 'border-t-[#9a6b2f]',
    group: 'featured-daily',
    playedMode: 'county_coats',
  },
  {
    path: '/flag-shades',
    name: 'Flag Shades',
    tag: 'Grayscale challenge',
    accent: 'border-t-[#9a6b2f]',
    group: 'featured-daily',
    progress: 'flag-shades',
    storageKey: (d) => `flag_shades_daily_${d}`,
  },
  {
    path: '/map-quiz/england-counties',
    name: 'English Counties Map Quiz',
    tag: 'Daily · 10 map picks',
    accent: 'border-t-[#a84436]',
    group: 'featured-daily',
    progress: 'marker',
    storageKey: (d) => `map_quiz_england_counties_daily_${d}`,
  },
  {
    path: '/map-quiz/london-boroughs',
    name: 'London Boroughs Map Quiz',
    tag: 'Daily · 10 map picks',
    accent: 'border-t-[#9a6b2f]',
    group: 'featured-daily',
    progress: 'marker',
    storageKey: (d) => `map_quiz_london_boroughs_daily_${d}`,
  },
  {
    path: '/map-border-hop?mode=powiaty',
    name: 'Map Border Hop · Powiaty',
    tag: 'Daily Polish border chain',
    accent: 'border-t-[#355c7d]',
    group: 'featured-daily',
    playedMode: 'map_border_hop:powiaty',
    progress: 'border-hop',
    storageKey: (d) => `map_border_hop_powiaty_${d}`,
  },
  {
    path: '/map-border-hop?mode=us_states',
    name: 'Map Border Hop · US States',
    tag: 'Daily US border chain',
    accent: 'border-t-[#355c7d]',
    group: 'featured-daily',
    playedMode: 'map_border_hop:us_states',
    progress: 'border-hop',
    storageKey: (d) => `map_border_hop_us_states_${d}`,
  },
  {
    path: '/atlas-link',
    name: 'Atlas Link',
    tag: '8 clicks · World',
    accent: 'border-t-[#9a6b2f]',
    group: 'featured-daily',
    progress: 'atlas-link',
    storageKey: (d) => `atlas_link_daily_${d}`,
  },
  {
    path: '/countydle',
    name: 'Countydle',
    tag: '8 questions · England',
    accent: 'border-t-[#355c7d]',
    playedMode: 'countydle',
    group: 'other-daily',
    progress: 'game',
    storageKey: (d) => `guess_game_countydle_${d}`,
  },
  {
    path: '/us-states',
    name: 'US Statedle',
    tag: '8 questions · 50 states',
    accent: 'border-t-[#355c7d]',
    playedMode: 'us_states',
    group: 'other-daily',
    progress: 'game',
    storageKey: (d) => `guess_game_us_states_${d}`,
  },
  {
    path: '/wojewodztwa',
    name: 'Województwodle',
    tag: '5 questions · Poland',
    accent: 'border-t-[#a84436]',
    playedMode: 'wojewodztwa',
    group: 'other-daily',
    progress: 'game',
    storageKey: (d) => `guess_game_wojewodztwa_${d}`,
  },
  {
    path: '/europe',
    name: 'Europedle',
    tag: '8 questions · Europe',
    accent: 'border-t-app-accent',
    playedMode: 'europe',
    group: 'other-daily',
    progress: 'game',
    storageKey: (d) => `guess_game_europe_${d}`,
  },
  ...[...REGION_MAP_QUIZ_CATALOG, ...CITY_MAP_QUIZ_CATALOG].map((city): DailyModeCard => ({
    path: city.path,
    name: city.title,
    tag: city.shelfTag,
    accent: city.shelfAccent,
    group: 'other-daily',
    progress: 'marker',
    storageKey: (d) => `map_quiz_${city.scope}_daily_${d}`,
  })),
  {
    path: '/border-hop',
    name: 'Border Hop',
    tag: 'Shortest land route',
    accent: 'border-t-[#355c7d]',
    group: 'repeatable',
  },
  {
    path: '/quiz-herbow',
    name: 'Coats of Arms Quiz',
    tag: 'Full Polish heraldry quiz',
    accent: 'border-t-[#9a6b2f]',
    group: 'repeatable',
  },
  {
    path: '/quiz-flag-powiatow',
    name: 'County Flags Quiz',
    tag: 'Full Polish county flags quiz',
    accent: 'border-t-[#a84436]',
    group: 'repeatable',
  },
  {
    path: '/quiz-tablic',
    name: 'License Plates Quiz',
    tag: 'Fill 380 Polish counties',
    accent: 'border-t-app-accent',
    group: 'repeatable',
  },
];

function getModeIdentity(routePath: string): string {
  const url = new URL(routePath, 'https://countrydle.online');
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  if (pathname === '/map-border-hop') {
    return `${pathname}?mode=${parseMapGameMode(url.searchParams.get('mode'))}`;
  }
  return pathname;
}

function hasGameProgress(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const root = payload as Record<string, unknown>;
  const state =
    root.state && typeof root.state === 'object'
      ? (root.state as Record<string, unknown>)
      : root;
  const answeredQuestion =
    Array.isArray(root.questions) &&
    root.questions.some((question: unknown) => {
      if (!question || typeof question !== 'object') return false;
      const answered = question as Record<string, unknown>;
      return answered.valid === true && typeof answered.answer === 'boolean';
    });
  const hasGuesses = Array.isArray(root.guesses) && root.guesses.length > 0;

  return (
    state.is_game_over === true ||
    (typeof state.questions_asked === 'number' && state.questions_asked > 0) ||
    (typeof state.guesses_made === 'number' && state.guesses_made > 0) ||
    answeredQuestion ||
    hasGuesses
  );
}

function isModePlayedToday(card: DailyModeCard, today: string): boolean {
  if (card.playedMode && hasDailyPlay(card.playedMode, today)) return true;
  if (!card.storageKey || !card.progress || typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(card.storageKey(today));
    if (!raw) return false;
    if (card.progress === 'marker') return raw === '1';

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (card.progress === 'game') return hasGameProgress(parsed);
    if (card.progress === 'flag-shades') {
      return (
        parsed.isGameOver === true ||
        parsed.colorHintUsed === true ||
        (Array.isArray(parsed.guesses) && parsed.guesses.length > 0)
      );
    }
    if (card.progress === 'border-hop') {
      return (
        (Array.isArray(parsed.path) && parsed.path.length > 1) ||
        (parsed.verification !== null && parsed.verification !== undefined)
      );
    }
    if (card.progress === 'atlas-link') {
      return (
        parsed.isGameOver === true ||
        (Array.isArray(parsed.records) && parsed.records.length > 0)
      );
    }
  } catch {
    return false;
  }
  return false;
}

export function getNextDailyGames(
  currentPath: string,
  today: string,
  limit = 3,
): DailyModeCard[] {
  const currentIdentity = getModeIdentity(currentPath);
  const unplayedFeatured: DailyModeCard[] = [];
  const unplayedOther: DailyModeCard[] = [];
  const repeatable: DailyModeCard[] = [];
  const playedFeatured: DailyModeCard[] = [];
  const playedOther: DailyModeCard[] = [];

  for (const card of DAILY_MODE_POOL) {
    if (getModeIdentity(card.path) === currentIdentity) continue;
    if (card.group === 'repeatable') {
      repeatable.push(card);
    } else if (isModePlayedToday(card, today)) {
      (card.group === 'featured-daily' ? playedFeatured : playedOther).push(card);
    } else {
      (card.group === 'featured-daily' ? unplayedFeatured : unplayedOther).push(card);
    }
  }

  return [
    ...unplayedFeatured,
    ...unplayedOther,
    ...repeatable,
    ...playedFeatured,
    ...playedOther,
  ].slice(0, Math.max(0, limit));
}

export default function NextModeShelf({
  currentPath,
  duelMode,
  variant = 'shelf',
}: NextModeShelfProps) {
  const { today } = useDailyClock();

  const suggestions = useMemo(
    () => getNextDailyGames(currentPath, today, variant === 'result' ? 3 : 4),
    [currentPath, today, variant],
  );

  const resolvedDuelMode =
    duelMode ||
    (currentPath === '/powiaty'
      ? 'powiatdle'
      : currentPath === '/wojewodztwa'
      ? 'wojewodztwodle'
      : currentPath === '/us-states'
      ? 'us_statedle'
      : 'countrydle');

  if (variant === 'result') {
    return (
      <section aria-label="Next daily games" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass size={15} className="text-app-accent shrink-0" aria-hidden="true" />
            <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-app-text">
              Next daily
            </h3>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to={`/friends?mode=${encodeURIComponent(resolvedDuelMode)}`}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#9a6b2f]/40 bg-[#9a6b2f]/10 px-3 py-1 text-xs font-semibold text-[#c68f42] hover:bg-[#9a6b2f]/20 transition-colors"
            >
              <Swords size={12} className="text-[#c68f42] shrink-0" aria-hidden="true" />
              <span>1v1 Duel</span>
            </Link>
            <Link
              to="/#maps"
              className="font-mono text-[11px] font-medium text-app-text-secondary underline decoration-app-border underline-offset-4 hover:text-app-accent transition-colors"
            >
              All modes
            </Link>
          </div>
        </div>

        <ul
          aria-label="Daily game suggestions"
          className="grid grid-cols-1 gap-2 md:grid-cols-3"
        >
          {suggestions.map((item, index) => (
            <li key={item.path} className={index === 0 ? '' : 'hidden md:block'}>
              <Link
                to={item.path}
                className={`group flex h-full items-center justify-between gap-2 rounded-sm border border-app-border/80 border-t-2 ${item.accent} bg-app-surface px-3.5 py-2.5 hover:border-app-accent hover:bg-app-surface-muted/70 transition-colors`}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-serif font-semibold text-app-text group-hover:text-app-accent transition-colors">
                    {item.name}
                  </p>
                  <p className="truncate font-mono text-[10px] text-app-text-muted mt-0.5">
                    {item.tag}
                  </p>
                </div>
                <ArrowRight
                  size={14}
                  className="shrink-0 text-app-text-muted group-hover:translate-x-0.5 group-hover:text-app-accent transition-all"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section
      aria-label="Recommended other modes"
      className="rounded-md border border-app-border bg-app-surface p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Compass size={15} className="text-app-accent shrink-0" aria-hidden="true" />
          <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-app-text">
            Recommended Other Modes
          </h3>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to={`/friends?mode=${encodeURIComponent(resolvedDuelMode)}`}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[#9a6b2f]/40 bg-[#9a6b2f]/10 px-3 py-1 text-xs font-semibold text-[#c68f42] hover:bg-[#9a6b2f]/20 transition-colors"
          >
            <Swords size={12} className="text-[#c68f42] shrink-0" aria-hidden="true" />
            <span>1v1 Duel</span>
          </Link>

          <Link
            to="/#maps"
            className="font-mono text-[11px] font-medium text-app-text-secondary underline decoration-app-border underline-offset-4 hover:text-app-accent transition-colors"
          >
            All modes
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {suggestions.map((item) => (
          <Link
            key={item.path}
            to={item.path}
            className={`group flex items-center justify-between gap-2 rounded-sm border border-app-border/80 border-t-2 ${item.accent} bg-app-canvas px-3.5 py-2.5 hover:border-app-accent hover:bg-app-surface-muted/70 transition-colors`}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-serif font-semibold text-app-text group-hover:text-app-accent transition-colors">
                {item.name}
              </p>
              <p className="truncate font-mono text-[10px] text-app-text-muted mt-0.5">
                {item.tag}
              </p>
            </div>
            <ArrowRight
              size={14}
              className="shrink-0 text-app-text-muted group-hover:translate-x-0.5 group-hover:text-app-accent transition-all"
              aria-hidden="true"
            />
          </Link>
        ))}
      </div>
    </section>
  );
}
