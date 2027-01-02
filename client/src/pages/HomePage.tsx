import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Keyboard, MapPin, Play } from 'lucide-react';
import ExploreGameArtwork from '../components/ExploreGameArtwork';
import AtlasLinkWalkthroughDemo from '../components/AtlasLinkWalkthroughDemo';
import GameWalkthroughDemo from '../components/GameWalkthroughDemo';
import { useDailyDate } from '../hooks/useDailyClock';
import { useAuthStore } from '../stores/authStore';
import { useCountryGameStore } from '../stores/gameStore';
import { isPrerenderCapture } from '../lib/pageMetadata';
import { primaryGames } from '../lib/gameCatalog';
import { MAP_QUIZ_CATALOG } from '../lib/mapQuizCatalog';
import { MAP_QUIZ_PATHS } from '../lib/mapGameMode';

const MODE_SUMMARIES: Record<string, { tag: string; summary: string; stripe: string; badge?: string }> = {
  '/game': {
    tag: '10 Q · 3 guesses',
    summary: 'Ask yes/no questions to find today’s country.',
    stripe: 'border-l-[#2a5942] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#2a5942]',
  },
  '/flagdle': {
    tag: '12 guesses',
    summary: 'Guess the country as its flag reveals.',
    stripe: 'border-l-[#a84436] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#a84436]',
  },
  '/flag-shades': {
    tag: 'Grayscale',
    summary: 'Identify the flag without color.',
    stripe: 'border-l-[#355c7d] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#355c7d]',
  },
  '/atlas-link': {
    tag: '8 clicks',
    badge: 'New',
    summary: 'Click countries to uncover shared links to today’s target.',
    stripe: 'border-l-[#9a6b2f] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#9a6b2f]',
  },
  '/world-plates': {
    tag: 'Daily plate',
    summary: 'Identify today’s country from its license plate.',
    stripe: 'border-l-[#9a6b2f] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#9a6b2f]',
  },
};

function readAtlasLinkProgress(date: string): 'new' | 'started' | 'finished' {
  try {
    const saved = JSON.parse(localStorage.getItem(`atlas_link_daily_${date}`) ?? 'null');
    if (saved?.isGameOver) return 'finished';
    return saved?.records?.length ? 'started' : 'new';
  } catch {
    return 'new';
  }
}

interface HomeMapTile {
  key: string;
  name: string;
  path: string;
  countryCode: string;
  countLabel: string;
  hasTypeMode: boolean;
}

const HERO_DEMOS = [
  { id: 'countrydle', name: 'Countrydle', Demo: GameWalkthroughDemo, activeColor: 'bg-app-accent text-app-canvas' },
  { id: 'atlas', name: 'Atlas Link', Demo: AtlasLinkWalkthroughDemo, activeColor: 'bg-[#8a5f28] text-white' },
] as const;

const CITY_TILES: HomeMapTile[] = MAP_QUIZ_CATALOG
  .filter((entry) => entry.category === 'city')
  .map((entry) => ({
    key: entry.scope,
    name: entry.shortName,
    path: entry.path,
    countryCode: entry.countryCode,
    countLabel: `${entry.entityCount} areas`,
    hasTypeMode: true,
  }));

const REGION_TILES: HomeMapTile[] = MAP_QUIZ_CATALOG
  .filter((entry) => entry.category === 'region')
  .flatMap((entry): HomeMapTile[] => {
    const isPolandVoivodeships = entry.scope === 'poland_voivodeships';
    const tile: HomeMapTile = {
      key: entry.scope,
      name: isPolandVoivodeships ? 'Poland · Voivodeships' : entry.shortName,
      path: entry.path,
      countryCode: entry.countryCode,
      countLabel: `${entry.entityCount} areas`,
      hasTypeMode: true,
    };
    if (isPolandVoivodeships) {
      return [
        tile,
        {
          key: 'powiat_map_quiz',
          name: 'Poland · Powiats',
          path: MAP_QUIZ_PATHS.powiaty,
          countryCode: 'pl',
          countLabel: '380 areas',
          hasTypeMode: false,
        },
      ];
    }
    return [tile];
  });

export default function HomePage() {
  const location = useLocation();
  const today = useDailyDate();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const authLoading = useAuthStore((state) => state.isLoading);
  const { gameState, dailyDate, isGuest, isLoading, error, fetchGameState } = useCountryGameStore();
  const [newMapCategory, setNewMapCategory] = useState<'city' | 'region'>('city');
  const [demo, setDemo] = useState<(typeof HERO_DEMOS)[number]['id']>('countrydle');
  const capture = isPrerenderCapture();

  useEffect(() => {
    if (!capture && !authLoading && !isAuthenticated) void fetchGameState();
  }, [capture, authLoading, isAuthenticated, today, fetchGameState]);

  useEffect(() => {
    if (location.hash === '#maps') {
      document.getElementById('maps')?.scrollIntoView();
      document.getElementById('maps-heading')?.focus({ preventScroll: true });
    } else if (location.hash === '#new-maps') {
      document.getElementById('new-maps')?.scrollIntoView();
      document.getElementById('new-maps-heading')?.focus({ preventScroll: true });
    }
  }, [location.hash, location.key]);

  const guest = !capture && !authLoading && !isAuthenticated;
  const currentGuestState = guest && isGuest && dailyDate === today && !isLoading && !error
    ? gameState
    : null;
  const hasStarted = currentGuestState && (currentGuestState.questions_asked > 0 || currentGuestState.guesses_made > 0);

  // Atlas Link keeps daily progress in localStorage for guests and accounts alike.
  const atlasProgress = capture ? 'new' : readAtlasLinkProgress(today);
  const atlasLabel = {
    new: 'Play Atlas Link',
    started: 'Continue Atlas Link',
    finished: 'View Atlas Link result',
  }[atlasProgress];

  const countrydleLabel = currentGuestState?.is_game_over
    ? 'View Countrydle result'
    : hasStarted
      ? 'Continue Countrydle'
      : 'Play Countrydle';

  const progressNote = currentGuestState?.is_game_over
    ? 'Today’s Countrydle is complete.'
    : hasStarted
      ? `Countrydle: ${currentGuestState.remaining_questions} questions and ${currentGuestState.remaining_guesses} guesses left today.`
      : null;

  const mainGames = [
    { path: '/game', label: countrydleLabel, color: 'bg-app-accent text-app-canvas hover:bg-app-accent-hover' },
    { path: '/atlas-link', label: atlasLabel, color: 'bg-[#8a5f28] text-white hover:bg-[#74501f]' },
  ];

  const activeTiles = newMapCategory === 'city' ? CITY_TILES : REGION_TILES;

  return (
    <div className="mx-auto min-w-0 max-w-6xl space-y-10 pb-10 text-app-text md:space-y-12 md:pb-14">
      {/* Hero */}
      <section aria-labelledby="home-heading" className="grid min-w-0 grid-cols-1 items-center gap-7 border-b border-app-border py-6 text-center sm:py-8 lg:grid-cols-[0.92fr_1.08fr] lg:gap-10 lg:py-9">
        <div className="min-w-0">
          <h1 id="home-heading" className="font-serif text-[2.5rem] font-semibold leading-[1.04] tracking-tight text-app-text sm:text-5xl md:text-[3.5rem] lg:text-[4rem] xl:text-[4.5rem]">
            Countrydle<span className="text-app-accent">.</span>
          </h1>
          <p className="mt-2.5 font-serif text-lg font-medium text-app-accent sm:text-xl lg:text-[1.2rem] xl:text-[1.35rem]">
            Two daily ways to find the hidden country.
          </p>

          <div className="mx-auto mt-7 grid w-full max-w-[440px] grid-cols-1 gap-3 sm:mt-8">
            {mainGames.map((game) => (
              <Link
                key={game.path}
                to={game.path}
                className={`flex min-h-[58px] w-full items-center justify-center gap-1.5 rounded-sm px-3 py-4 text-base font-semibold shadow-[0_2px_10px_rgba(85,75,57,0.2)] transition-all hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-app-focus lg:min-h-[66px] lg:text-lg ${game.color}`}
              >
                {game.label}
                <ArrowRight size={17} className="shrink-0" aria-hidden="true" />
              </Link>
            ))}
          </div>

          {progressNote && (
            <p role="status" className="mx-auto mt-4 max-w-md text-xs tabular-nums text-app-text-muted">
              {progressNote}
            </p>
          )}
        </div>

        <div className="mx-auto w-full max-w-[540px] lg:max-w-none">
          <div role="group" aria-label="Demo shown" className="mx-auto mb-2.5 flex w-fit gap-0.5 rounded-sm border border-app-border bg-app-surface-muted p-0.5">
            {HERO_DEMOS.map(({ id, name, activeColor }) => (
              <button
                key={id}
                type="button"
                aria-pressed={demo === id}
                onClick={() => setDemo(id)}
                className={`cursor-pointer rounded-sm px-3 py-1.5 text-xs font-semibold transition-colors ${
                  demo === id ? activeColor : 'text-app-text-secondary hover:text-app-text'
                }`}
              >
                {name}
              </button>
            ))}
          </div>
          {/* Both demos stay mounted in one cell, so switching cross-fades without reloading a globe. */}
          <div className="grid grid-cols-1">
            {HERO_DEMOS.map(({ id, Demo }, index) => {
              const active = demo === id;
              if (capture && !active) return null;
              return (
                <div
                  key={id}
                  inert={!active}
                  className={`col-start-1 row-start-1 min-w-0 transition-opacity duration-700 motion-reduce:transition-none ${active ? 'opacity-100' : 'opacity-0'}`}
                >
                  <Demo bare active={active} onLoopEnd={() => setDemo(HERO_DEMOS[(index + 1) % HERO_DEMOS.length].id)} />
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Featured Puzzles */}
      <section id="maps" aria-labelledby="maps-heading" className="scroll-mt-24 space-y-5 border-b border-app-border pb-8 md:pb-10">
        <div className="text-center md:text-left">
          <h2 id="maps-heading" tabIndex={-1} className="font-serif text-2xl font-semibold tracking-tight text-app-text sm:text-3xl">
            Featured puzzles
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          {primaryGames.map((game) => {
            const meta = MODE_SUMMARIES[game.path] ?? {
              tag: 'Daily puzzle',
              summary: 'Test your geography knowledge.',
              stripe: 'border-l-app-accent md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-app-accent',
            };
            return (
              <Link
                key={game.path}
                to={game.path}
                className={`group relative flex h-full flex-row items-center gap-3.5 overflow-hidden rounded-sm border border-app-border border-l-[3px] ${meta.stripe} bg-app-surface p-3 text-app-text shadow-[1px_3px_10px_rgba(85,75,57,0.08)] transition-all duration-200 hover:-translate-y-0.5 hover:border-app-accent hover:bg-app-surface-raised hover:shadow-[2px_8px_20px_rgba(85,75,57,0.14)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus md:flex-col md:items-stretch md:gap-0 md:p-0`}
              >
                <div className="flex shrink-0 items-center justify-center md:w-full md:border-b md:border-app-border/50 md:bg-app-surface-muted/55 md:py-5">
                  <ExploreGameArtwork
                    game={game}
                    eager
                    className="h-[72px] w-[72px] rounded-[2px] md:h-28 md:w-28 md:shadow-[0_2px_8px_rgba(85,75,57,0.12)]"
                  />
                </div>
                <div className="flex min-w-0 flex-1 flex-col md:p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {meta.badge && (
                        <span className="inline-flex shrink-0 items-center rounded-sm bg-[#2a5942] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-white">
                          {meta.badge}
                        </span>
                      )}
                      <span className="inline-flex w-fit rounded-sm border border-app-border/40 bg-app-surface-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-app-accent tabular-nums">
                        {meta.tag}
                      </span>
                    </div>
                    <Play size={13} className="shrink-0 text-app-accent transition-transform group-hover:translate-x-0.5 md:hidden" aria-hidden="true" />
                  </div>
                  <h3 className="mt-1.5 font-serif text-lg font-semibold leading-snug text-app-text md:mt-2.5">{game.name}</h3>
                  <p className="mt-0.5 line-clamp-2 flex-1 text-xs leading-5 text-app-text-secondary md:mt-1 md:line-clamp-none">{meta.summary}</p>
                  <span className="mt-3 hidden items-center justify-between border-t border-app-border/60 pt-2.5 text-xs font-semibold text-app-accent md:inline-flex">
                    <span>Play</span>
                    <Play size={12} className="transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>

        <div className="flex justify-center pt-1">
          <Link
            to="/explore"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-sm border border-app-border bg-app-surface px-6 py-2.5 text-sm font-semibold text-app-text transition-colors hover:border-app-accent hover:bg-app-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-app-focus sm:min-h-11 sm:w-auto"
          >
            <span>Explore more modes</span>
            <ArrowRight size={16} className="shrink-0 text-app-accent" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Cities & Country Regions */}
      <section id="new-maps" aria-labelledby="new-maps-heading" className="scroll-mt-24 space-y-5">
        <div className="flex flex-col gap-3 text-center md:flex-row md:items-center md:justify-between md:text-left">
          <h2 id="new-maps-heading" tabIndex={-1} className="font-serif text-2xl font-semibold tracking-tight text-app-text sm:text-3xl">
            Cities &amp; Regions
          </h2>

          <div
            role="tablist"
            aria-label="Map quiz categories"
            className="inline-flex shrink-0 items-center self-center rounded-sm border border-app-border bg-app-surface-muted p-0.5 md:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={newMapCategory === 'city'}
              onClick={() => setNewMapCategory('city')}
              className={`cursor-pointer rounded-sm px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                newMapCategory === 'city'
                  ? 'bg-app-surface text-app-accent shadow-sm'
                  : 'text-app-text-secondary hover:text-app-text'
              }`}
            >
              World Cities ({CITY_TILES.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={newMapCategory === 'region'}
              onClick={() => setNewMapCategory('region')}
              className={`cursor-pointer rounded-sm px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                newMapCategory === 'region'
                  ? 'bg-app-surface text-app-accent shadow-sm'
                  : 'text-app-text-secondary hover:text-app-text'
              }`}
            >
              Country Regions ({REGION_TILES.length})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 lg:grid-cols-4">
          {activeTiles.map((tile) => (
            <article
              key={tile.key}
              className="group relative flex flex-col overflow-hidden rounded-sm border border-app-border bg-app-surface p-3 shadow-[1px_2px_8px_rgba(85,75,57,0.06)] transition-all duration-200 hover:-translate-y-0.5 hover:border-app-accent hover:shadow-[2px_6px_16px_rgba(85,75,57,0.12)] sm:p-3.5"
            >
              <img
                src={`https://flagcdn.com/w160/${tile.countryCode}.png`}
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                className="pointer-events-none absolute inset-0 h-full w-full scale-[1.05] object-cover object-center opacity-[0.28] blur-[6px] transition-opacity duration-300 group-hover:opacity-[0.38] dark:opacity-[0.30] dark:group-hover:opacity-[0.40]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-br from-app-surface/75 via-app-surface/55 to-app-surface/35"
              />

              <div className="relative z-10 flex flex-1 flex-col">
                <div className="mb-3 flex flex-col gap-1.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <img
                      src={`https://flagcdn.com/w40/${tile.countryCode}.png`}
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                      decoding="async"
                      className="h-3.5 w-auto shrink-0 rounded-[1px] shadow-[0_0_0_1px_rgba(0,0,0,0.14)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.2)]"
                    />
                    <h3 className="min-w-0 font-serif text-[14px] font-semibold leading-snug text-app-text sm:text-[15px]">
                      {tile.name}
                    </h3>
                  </div>
                  <span className="w-fit shrink-0 rounded-sm border border-app-border/40 bg-app-surface/95 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-app-text-secondary sm:px-2">
                    {tile.countLabel}
                  </span>
                </div>

                <div className="mt-auto flex items-center gap-1.5 border-t border-app-border/50 pt-2.5 text-xs font-semibold sm:gap-2">
                  <Link
                    to={tile.path}
                    className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-sm border border-app-accent/35 bg-app-surface/95 px-2.5 py-1.5 text-app-accent transition-colors hover:bg-app-accent hover:text-app-canvas"
                  >
                    <MapPin size={12} className="shrink-0" aria-hidden="true" />
                    <span className="truncate">Map</span>
                  </Link>
                  {tile.hasTypeMode && (
                    <Link
                      to={`${tile.path}/type`}
                      className="inline-flex shrink-0 items-center justify-center gap-1 rounded-sm border border-app-border/70 bg-app-surface/95 px-2.5 py-1.5 text-app-text transition-colors hover:border-app-accent hover:bg-app-surface"
                    >
                      <Keyboard size={12} className="shrink-0" aria-hidden="true" />
                      <span>Type</span>
                    </Link>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
