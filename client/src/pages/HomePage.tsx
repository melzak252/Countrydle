import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, BookOpen, Compass, Keyboard, MapPin, MessageSquare, Play, Sparkles, Users } from 'lucide-react';
import ExploreGameArtwork from '../components/ExploreGameArtwork';
import GuestProgress from '../components/GuestProgress';
import { useDailyDate } from '../hooks/useDailyClock';
import { useAuthStore } from '../stores/authStore';
import { useCountryGameStore } from '../stores/gameStore';
import { isPrerenderCapture } from '../lib/pageMetadata';
import { primaryGames, type CatalogGeography } from '../lib/gameCatalog';
import { MAP_QUIZ_CATALOG } from '../lib/mapQuizCatalog';
import { MAP_QUIZ_PATHS } from '../lib/mapGameMode';

const SpinningGlobe = lazy(() => import('../components/SpinningGlobe'));

const primaryByPath = new Map(primaryGames.map((game) => [game.path, game]));
const featuredGame = (path: string, name: string, geography: CatalogGeography) =>
  primaryByPath.get(path) ?? { path, name, geography };

const FEATURED_GAMES = [
  featuredGame('/game', 'Countrydle', 'worldwide'),
  featuredGame('/flagdle', 'Flagdle', 'worldwide'),
  featuredGame('/flag-shades', 'Flag Shades', 'worldwide'),
  featuredGame(MAP_QUIZ_PATHS.powiaty, 'Powiat Map Quiz', 'poland'),
];

const MODE_SUMMARIES: Record<string, { tag: string; summary: string; stripe: string }> = {
  '/game': { tag: '10 Q · 3 guesses', summary: 'Ask yes-or-no questions to uncover today’s secret country.', stripe: 'border-l-[#2a5942] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#2a5942]' },
  '/world-challenge': { tag: 'Random & daily rules', summary: 'Deduce a secret country with rotating bans like No Continents or No Neighbors.', stripe: 'border-l-[#a84436] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#a84436]' },
  '/flagdle': { tag: '12 tile guesses', summary: 'Identify the country as its national flag is uncovered.', stripe: 'border-l-[#a84436] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#a84436]' },
  '/flag-shades': { tag: 'Grayscale', summary: 'Recognize the flag from proportions and luminance alone.', stripe: 'border-l-[#355c7d] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#355c7d]' },
  '/us-states': { tag: '8 questions · 3 guesses', summary: 'Deduce today’s hidden US state on the map.', stripe: 'border-l-[#9a6b2f] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#9a6b2f]' },
  [MAP_QUIZ_PATHS.powiaty]: { tag: 'Daily · 10 powiats', summary: 'Click each named Polish county directly on the map.', stripe: 'border-l-[#2a5942] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#2a5942]' },
  [MAP_QUIZ_PATHS.us_states]: { tag: 'Daily · 10 states', summary: 'Click each named US state directly on the interactive map.', stripe: 'border-l-[#355c7d] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#355c7d]' },
  '/herby-powiatow': { tag: 'Daily heraldry', summary: 'Deduce today’s Polish county from its verified coat of arms.', stripe: 'border-l-[#9a6b2f] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#9a6b2f]' },
  '/quiz-herbow': { tag: 'All 380 counties', summary: 'Identify every Polish county coat of arms in a full visual grid quiz.', stripe: 'border-l-[#a84436] md:border-l md:border-l-app-border md:border-t-[3px] md:border-t-[#a84436]' },
};

const QUICK_OTHER_MODES: { path: string; name: string; tag: string; geography: CatalogGeography }[] = [
  { path: '/world-challenge', name: 'World Challenge', tag: 'Daily & random rules', geography: 'worldwide' },
  { path: '/map-quiz/england-counties', name: 'English Counties Map Quiz', tag: 'Click English counties', geography: 'uk' },
  { path: '/map-quiz/london-boroughs', name: 'London Boroughs Map Quiz', tag: 'Click London boroughs', geography: 'uk' },
  { path: '/map-border-hop?mode=powiaty', name: 'Map Border Hop · Powiaty', tag: 'Polish county chains', geography: 'poland' },
  { path: '/wojewodztwa', name: 'Województwodle', tag: '16 Polish regions', geography: 'poland' },
  { path: '/border-hop', name: 'Border Hop', tag: 'Follow land borders', geography: 'worldwide' },
  { path: '/flagi-powiatow', name: 'County Flags', tag: 'Daily Polish flags', geography: 'poland' },
];

const HOW_IT_WORKS = [
  { step: '01', title: 'Ask', text: 'Start broad: continent, coastline, borders, or population. Every question gets a verified yes or no.' },
  { step: '02', title: 'Narrow', text: 'Mark off ruled-out places right on the map as your picture sharpens.' },
  { step: '03', title: 'Guess', text: 'Lock in your answer within 3 guesses. A new puzzle arrives daily at 00:00 UTC.' },
];

const NEW_CITY_MAPS = MAP_QUIZ_CATALOG.filter((entry) => entry.category === 'city');
const NEW_REGION_MAPS = MAP_QUIZ_CATALOG.filter((entry) => entry.category === 'region');
const NEW_MAPS_TOTAL = NEW_CITY_MAPS.length + NEW_REGION_MAPS.length;

export default function HomePage() {
  const location = useLocation();
  const today = useDailyDate();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const authLoading = useAuthStore((state) => state.isLoading);
  const { gameState, dailyDate, isGuest, isLoading, error, fetchGameState } = useCountryGameStore();
  const [newMapCategory, setNewMapCategory] = useState<'city' | 'region'>('city');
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
  const checkingProgress = !capture && (authLoading || (guest && (isLoading || (!error && !currentGuestState))));

  const playLabel = currentGuestState?.is_game_over
    ? 'View today’s result'
    : hasStarted
      ? 'Continue today’s country'
      : 'Play today’s country';

  const progressNote = guest && error
    ? 'We couldn’t check your progress. Open the puzzle to try again.'
    : checkingProgress
      ? 'Checking today’s progress…'
      : currentGuestState?.is_game_over
        ? 'Today’s puzzle is complete. Your result is ready.'
        : hasStarted
          ? `${currentGuestState.remaining_questions} questions and ${currentGuestState.remaining_guesses} guesses remaining today.`
          : null;

  return (
    <div className="mx-auto min-w-0 max-w-6xl space-y-8 pb-8 text-app-text md:space-y-12 md:pb-12">
      {/* Hero */}
      <section aria-labelledby="home-heading" className="grid min-w-0 items-center gap-5 border-b border-app-border pb-7 text-center md:grid-cols-[1.15fr_1fr] md:gap-12 md:pb-10 md:text-left">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
            <div className="inline-flex items-center gap-1.5 rounded-sm border border-app-border/70 bg-app-surface-muted/70 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-app-accent sm:text-[11px] sm:tracking-[0.16em]">
              <Compass size={13} aria-hidden="true" />
              <span>Daily puzzle · 00:00 UTC</span>
            </div>
            <a
              href="#new-maps"
              className="inline-flex items-center gap-1.5 rounded-sm border border-app-accent/40 bg-app-accent/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-app-accent transition-colors hover:bg-app-accent/15 sm:text-[11px]"
            >
              <Sparkles size={12} aria-hidden="true" />
              <span>New · {NEW_MAPS_TOTAL} city &amp; region maps</span>
              <ArrowRight size={12} aria-hidden="true" />
            </a>
          </div>

          <h1 id="home-heading" className="mt-4 font-serif text-[2.35rem] font-semibold leading-[1.06] tracking-tight text-app-text sm:text-5xl lg:text-[3.25rem]">
            Countrydle.
            <span className="mt-1 block text-app-accent">One hidden country.</span>
          </h1>

          <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-app-text-secondary sm:mt-4 sm:max-w-lg sm:text-lg md:mx-0">
            Deduce today’s secret country using yes-or-no questions and an interactive map. 10 questions, 3 guesses, no account needed.
          </p>

          <div className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:flex-row sm:flex-wrap sm:items-center md:justify-start">
            <Link
              to="/game"
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-sm bg-app-accent px-6 py-3 text-sm font-semibold text-app-canvas shadow-[0_2px_8px_rgba(85,75,57,0.18)] transition-all hover:-translate-y-0.5 hover:bg-app-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-app-focus sm:w-auto"
            >
              <span>{playLabel}</span>
              <ArrowRight size={17} className="shrink-0" aria-hidden="true" />
            </Link>
            <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center sm:gap-3">
              <Link
                to="/friends"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-sm border border-app-border bg-app-surface px-4 py-2.5 text-sm font-semibold text-app-text transition-colors hover:border-app-accent hover:bg-app-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-app-focus sm:min-h-12 sm:px-5 sm:py-3"
              >
                <Users size={16} className="shrink-0 text-app-accent" aria-hidden="true" />
                <span>Duel a friend</span>
              </Link>
              <Link
                to="/contact"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-sm border border-app-border bg-app-surface px-4 py-2.5 text-sm font-semibold text-app-text transition-colors hover:border-app-accent hover:bg-app-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-app-focus sm:min-h-12 sm:px-5 sm:py-3"
              >
                <MessageSquare size={16} className="shrink-0 text-app-accent" aria-hidden="true" />
                <span>Suggestions</span>
              </Link>
            </div>
          </div>

          {progressNote && (
            <p role="status" className="mx-auto mt-3 max-w-lg font-mono text-xs leading-relaxed text-app-text-muted md:mx-0">
              {progressNote}
            </p>
          )}
        </div>

        <div className="relative mx-auto flex w-full max-w-[196px] items-center justify-center sm:max-w-[260px] md:max-w-[380px]">
          <div className="relative z-10 w-full">
            {!capture && (
              <Suspense fallback={<div className="aspect-[10/9] w-full" aria-hidden="true" />}>
                <SpinningGlobe size={380} />
              </Suspense>
            )}
          </div>
        </div>
      </section>

      {/* Featured Daily Modes */}
      <section id="maps" aria-labelledby="maps-heading" className="scroll-mt-24 space-y-4 border-b border-app-border pb-8 md:space-y-5 md:pb-10">
        <div className="flex flex-col gap-1 text-center md:flex-row md:items-end md:justify-between md:text-left">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-app-accent">Daily challenges</p>
            <h2 id="maps-heading" tabIndex={-1} className="mt-1 font-serif text-2xl font-semibold tracking-tight text-app-text sm:text-3xl">
              Featured puzzles
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          {FEATURED_GAMES.map((game) => {
            const meta = MODE_SUMMARIES[game.path] ?? { tag: 'Daily puzzle', summary: 'Test your geography knowledge.', stripe: 'border-l-app-accent md:border-l md:border-t-[3px] md:border-t-app-accent' };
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
                    className="h-[76px] w-[76px] rounded-[2px] md:h-28 md:w-28 md:shadow-[0_2px_8px_rgba(85,75,57,0.12)]"
                  />
                </div>
                <div className="flex min-w-0 flex-1 flex-col md:p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex w-fit rounded-sm border border-app-border/40 bg-app-surface-muted px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.08em] text-app-accent sm:px-2 sm:text-[10px]">
                      {meta.tag}
                    </span>
                    <Play size={13} className="shrink-0 text-app-accent transition-transform group-hover:translate-x-0.5 md:hidden" aria-hidden="true" />
                  </div>
                  <h3 className="mt-1.5 font-serif text-lg font-semibold leading-snug text-app-text md:mt-2.5">{game.name}</h3>
                  <p className="mt-0.5 line-clamp-2 flex-1 text-xs leading-5 text-app-text-secondary md:mt-1.5 md:line-clamp-none">{meta.summary}</p>
                  <span className="mt-3 hidden items-center justify-between border-t border-app-border/60 pt-2.5 text-xs font-semibold text-app-accent md:inline-flex">
                    <span>Play</span>
                    <Play size={12} className="transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Compact secondary quick-links (hidden on mobile per user preference) */}
        <div className="hidden flex-wrap items-center gap-2 pt-1 md:flex">
          <span className="mr-1 font-mono text-[11px] uppercase tracking-wider text-app-text-muted">Also popular:</span>
          {QUICK_OTHER_MODES.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className="inline-flex items-center gap-2 rounded-sm border border-app-border bg-app-surface px-3 py-1.5 text-xs font-medium text-app-text transition-colors hover:border-app-accent hover:bg-app-surface-muted"
            >
              <span>{item.name}</span>
              <span className="font-mono text-[10px] text-app-text-muted">· {item.tag}</span>
            </Link>
          ))}
        </div>
        <div className="flex justify-center pt-1">
          <Link
            to="/explore"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-sm bg-app-accent px-6 py-2.5 text-sm font-semibold text-app-canvas shadow-[0_2px_8px_rgba(85,75,57,0.18)] transition-all hover:-translate-y-0.5 hover:bg-app-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-app-focus sm:min-h-12 sm:w-auto sm:py-3"
          >
            <span>Explore more modes</span>
            <ArrowRight size={17} className="shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* New City & Country Region Map Quizzes Showcase */}
      <section id="new-maps" aria-labelledby="new-maps-heading" className="scroll-mt-24 space-y-4 border-b border-app-border pb-8 md:space-y-5 md:pb-10">
        <div className="flex flex-col gap-3 text-center md:flex-row md:items-end md:justify-between md:text-left">
          <div>
            <p className="inline-flex items-center justify-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-app-accent md:justify-start">
              <Sparkles size={12} aria-hidden="true" />
              <span>New maps</span>
            </p>
            <h2 id="new-maps-heading" tabIndex={-1} className="mt-1 font-serif text-2xl font-semibold tracking-tight text-app-text sm:text-3xl">
              {NEW_MAPS_TOTAL} new city &amp; region map quizzes
            </h2>
            <p className="mx-auto mt-1 max-w-2xl text-xs leading-5 text-app-text-secondary sm:text-sm md:mx-0">
              Locate districts, boroughs, states, and prefectures on label-free street or satellite maps — click directly or switch to Type mode in English or local names.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="New map quiz categories"
            className="inline-flex shrink-0 items-center self-center rounded-sm border border-app-border bg-app-surface-muted p-0.5 md:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={newMapCategory === 'city'}
              onClick={() => setNewMapCategory('city')}
              className={`rounded-sm px-3 py-1.5 font-mono text-[11px] font-semibold transition-colors cursor-pointer sm:text-xs ${
                newMapCategory === 'city'
                  ? 'bg-app-surface text-app-accent shadow-sm'
                  : 'text-app-text-secondary hover:text-app-text'
              }`}
            >
              World Cities ({NEW_CITY_MAPS.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={newMapCategory === 'region'}
              onClick={() => setNewMapCategory('region')}
              className={`rounded-sm px-3 py-1.5 font-mono text-[11px] font-semibold transition-colors cursor-pointer sm:text-xs ${
                newMapCategory === 'region'
                  ? 'bg-app-surface text-app-accent shadow-sm'
                  : 'text-app-text-secondary hover:text-app-text'
              }`}
            >
              Country Regions ({NEW_REGION_MAPS.length})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 lg:grid-cols-4">
          {(newMapCategory === 'city' ? NEW_CITY_MAPS : NEW_REGION_MAPS).map((entry) => (
            <article
              key={entry.scope}
              className={`flex flex-col rounded-sm border border-app-border border-t-2 ${entry.shelfAccent} bg-app-surface p-2.5 shadow-[1px_2px_8px_rgba(85,75,57,0.06)] sm:p-3.5`}
            >
              <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
                <h3 className="font-serif text-[14px] font-semibold leading-snug text-app-text sm:text-base">
                  {entry.shortName}
                </h3>
                <span className="w-fit shrink-0 rounded-sm bg-app-surface-muted px-1.5 py-0.5 font-mono text-[9.5px] text-app-accent sm:px-2 sm:text-[10px]">
                  {entry.entityCount} areas
                </span>
              </div>
              <p className="mt-1 line-clamp-1 flex-1 text-[10.5px] leading-4 text-app-text-muted sm:line-clamp-none sm:text-[11px]">
                {entry.acceptedLanguages}
              </p>
              <div className="mt-2.5 flex items-center gap-1.5 border-t border-app-border/50 pt-2 text-[11px] font-semibold sm:mt-3 sm:gap-2 sm:pt-2.5 sm:text-xs">
                <Link
                  to={entry.path}
                  className="inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-sm bg-app-accent/10 px-2 py-1.5 text-app-accent transition-colors hover:bg-app-accent/20 sm:gap-1.5 sm:px-2.5"
                >
                  <MapPin size={11} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">Map</span>
                </Link>
                <Link
                  to={`${entry.path}/type`}
                  className="inline-flex shrink-0 items-center justify-center gap-1 rounded-sm border border-app-border px-2 py-1.5 text-app-text-secondary transition-colors hover:border-app-accent hover:text-app-text sm:px-2.5"
                >
                  <Keyboard size={11} className="shrink-0" aria-hidden="true" />
                  <span>Type</span>
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* How It Works — Clean 3-step strip */}
      <section aria-labelledby="how-heading" className="border-b border-app-border pb-8 md:pb-10">
        <div className="mb-4 flex flex-col items-center justify-between gap-1 text-center md:mb-5 md:flex-row md:items-baseline md:text-left">
          <h2 id="how-heading" className="font-serif text-2xl font-semibold tracking-tight text-app-text">
            How it works
          </h2>
          <Link to="/how-it-works" className="text-xs font-semibold text-app-accent underline decoration-app-border underline-offset-4 hover:text-app-accent-hover">
            Full guide &amp; deduction tips
          </Link>
        </div>
        <ol className="grid gap-4 md:grid-cols-3">
          {HOW_IT_WORKS.map((item) => (
            <li key={item.step} className="rounded-sm border border-app-border bg-app-surface p-4">
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono text-xs font-bold text-app-accent">{item.step}</span>
                <h3 className="font-serif text-lg font-semibold text-app-text">{item.title}</h3>
              </div>
              <p className="mt-2 text-sm leading-6 text-app-text-secondary">{item.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Progress & Blog */}
      <div className={`grid gap-5 ${guest ? 'lg:grid-cols-[1.2fr_1fr]' : 'grid-cols-1'}`}>
        {guest && <GuestProgress gameType="country" today={today} />}
        <Link
          to="/blog"
          className="group flex flex-col justify-between rounded-sm border border-app-border bg-app-surface p-5 transition-all hover:-translate-y-0.5 hover:border-app-accent hover:bg-app-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-app-focus"
        >
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-app-accent">
                <BookOpen size={14} aria-hidden="true" />
                <span>Field Notes &amp; Recaps</span>
              </span>
              <ArrowRight size={16} className="text-app-accent transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 font-serif text-xl font-semibold text-app-text">
              Discover the stories behind the places
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-app-text-secondary">
              Daily puzzle debriefs, player deduction stats, and geography facts from past Countrydle targets.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-app-accent">
            <span>Read the blog</span>
            <ArrowRight size={13} aria-hidden="true" />
          </span>
        </Link>
      </div>

      {/* Editorial Overview & Geography Guides */}
      <section aria-labelledby="editorial-overview-heading" className="space-y-6 border-t border-app-border pt-10">
        <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-app-accent">Why Countrydle Works Differently</p>
            <h2 id="editorial-overview-heading" className="font-serif text-2xl font-semibold tracking-tight text-app-text">
              Deductive geography backed by structured facts, not click-and-hope guessing
            </h2>
            <p className="text-sm leading-6 text-app-text-secondary">
              Most daily map games ask you to click a country and follow hot-or-cold distance circles until you stumble on the answer. Countrydle turns the puzzle into a structured geography conversation: you ask yes-or-no questions in English or Polish about continents, marine coastlines, shared international borders, major rivers, driving sides, flag emblems, or population thresholds, and the engine checks your question deterministically against local SQLite geography catalogs before falling back to retrieved article passages when a topic falls outside fixed tables.
            </p>
            <p className="text-sm leading-6 text-app-text-secondary">
              Beyond the worldwide 195-country daily puzzle, the platform includes dedicated atlases for Europe, Asia, Africa, and the Americas; all 50 US states with Census regions and watershed boundaries; Poland’s 16 voivodeships and 380 counties (including vehicle registration prefixes and verified municipal coats of arms); and English counties and London boroughs. Every game mode stays free to play in your browser with local guest progress, optional accounts for daily streaks, and live turn-based friend duels.
            </p>
            <div className="flex flex-wrap gap-4 pt-1 text-xs font-semibold">
              <Link to="/guides" className="text-app-accent underline underline-offset-4 hover:text-app-accent-hover">
                Browse all Geography Guides &rarr;
              </Link>
              <Link to="/how-it-works" className="text-app-accent underline underline-offset-4 hover:text-app-accent-hover">
                How question verification works &rarr;
              </Link>
              <Link to="/about" className="text-app-accent underline underline-offset-4 hover:text-app-accent-hover">
                About &amp; data sources &rarr;
              </Link>
            </div>
          </div>

          <div className="space-y-3 rounded-sm border border-app-border bg-app-surface p-5">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-app-accent">Featured Strategy Essays</p>
            <ul className="divide-y divide-app-border/60 text-sm">
              <li className="pb-3">
                <Link to="/guides/optimal-binary-split-world-geography" className="font-serif font-semibold text-app-text hover:text-app-accent">
                  Information Theory in World Geography: Partitioning 195 Countries in 10 Questions
                </Link>
                <p className="mt-1 text-xs leading-5 text-app-text-secondary">
                  Which opening splits actually bisect the catalog and how to treat your 3 guesses as distance triangulation.
                </p>
              </li>
              <li className="py-3">
                <Link to="/guides/tricky-geography-edge-cases" className="font-serif font-semibold text-app-text hover:text-app-accent">
                  Landlocked Seas, Transcontinental Borders &amp; Enclaves
                </Link>
                <p className="mt-1 text-xs leading-5 text-app-text-secondary">
                  Why Caspian littoral states remain landlocked, why France borders Brazil, and how split islands behave.
                </p>
              </li>
              <li className="pt-3">
                <Link to="/guides/polish-powiat-heraldry-guide" className="font-serif font-semibold text-app-text hover:text-app-accent">
                  Reading Polish Powiat Coats of Arms &amp; Regional Traditions
                </Link>
                <p className="mt-1 text-xs leading-5 text-app-text-secondary">
                  Decode Silesian eagles, Pomeranian griffins, and 2- vs. 3-letter registration prefixes across 380 counties.
                </p>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
