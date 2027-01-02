import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Car,
  Compass,
  Flag,
  HelpCircle,
  Keyboard,
  MapPin,
  Play,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import ExploreGameArtwork from './ExploreGameArtwork';
import {
  assetUrl,
  regionalSymbolLabels,
  regionalSymbolPath,
} from '../services/api';
import { useAvailableRegionalGames, type CatalogGeography } from '../lib/gameCatalog';
import {
  CITY_MAP_QUIZ_CATALOG,
  MAP_QUIZ_CATALOG,
  REGION_MAP_QUIZ_CATALOG,
  type MapQuizCatalogEntry,
} from '../lib/mapQuizCatalog';
import { MAP_QUIZ_PATHS } from '../lib/mapGameMode';

export type ExploreThemeId = 'questions' | 'maps' | 'flags' | 'plates' | 'borders';

export interface ExploreArtworkSpec {
  name: string;
  path: string;
  geography: CatalogGeography;
  artworkUrl?: string;
  artworkFallbackUrl?: string;
  artworkUrls?: readonly string[];
}

export interface ExploreHubTile {
  id: ExploreThemeId | 'duels';
  to: string;
  title: string;
  eyebrow: string;
  badge: string;
  accent: string;
  description: string;
  tags: readonly string[];
  artwork: ExploreArtworkSpec;
  cta: string;
  icon: typeof HelpCircle;
}

const WORLD_FLAG_SAMPLES = [
  'https://flagcdn.com/w320/jp.png',
  'https://flagcdn.com/w320/br.png',
  'https://flagcdn.com/w320/za.png',
  'https://flagcdn.com/w320/se.png',
] as const;

const COUNTY_FLAG_ARTWORK_URL = assetUrl(
  '/powiatdle/flags/thumbnails/1?v=bed7cd48ef9547b227dd942429cee042ef10e7279d5cf367a3640857ab9770e3',
);
const COUNTY_FLAG_ARTWORK_FALLBACK_URL =
  'https://upload.wikimedia.org/wikipedia/commons/8/82/POL_Bia%C5%82a_Podlaska_flag.svg';

const EXPLORE_HUB_TILES: readonly ExploreHubTile[] = [
  {
    id: 'questions',
    to: '/explore/questions',
    title: 'Question Games',
    eyebrow: '01 · Deduction',
    badge: '11 modes',
    accent: 'border-t-[#2a5942]',
    description: 'Countrydle yes-or-no deduction and Atlas Link shared-trait detective maps across the world and regions.',
    tags: ['World', 'Atlas Link', 'Continents', 'Regions'],
    artwork: { name: 'Question games', path: '/explore/questions', geography: 'worldwide' },
    cta: 'Open Question Games',
    icon: HelpCircle,
  },
  {
    id: 'maps',
    to: '/explore/maps',
    title: 'Map Quizzes',
    eyebrow: '02 · Map Pinpoint',
    badge: '39 maps',
    description: 'Locate regions, counties, and city districts on blank maps by clicking or typing.',
    accent: 'border-t-[#355c7d]',
    tags: ['18 Regions', '21 World Cities', 'Click & Type'],
    artwork: { name: 'Powiat Map Quiz', path: MAP_QUIZ_PATHS.powiaty, geography: 'poland' },
    cta: 'Browse 39 Maps',
    icon: MapPin,
  },
  {
    id: 'flags',
    to: '/explore/flags',
    title: 'Flags & Coats of Arms',
    eyebrow: '03 · Visual Symbols',
    badge: 'Flags & Heraldry',
    accent: 'border-t-[#a84436]',
    description: 'National flags, grayscale shades, and daily or full grid regional heraldry quizzes.',
    tags: ['Flagdle', 'Flag Shades', '380 Coats', 'Regional Flags'],
    artwork: { name: 'Flagdle', path: '/flagdle', geography: 'worldwide', artworkUrls: WORLD_FLAG_SAMPLES },
    cta: 'Open Flags & Heraldry',
    icon: Flag,
  },
  {
    id: 'plates',
    to: '/explore/plates',
    title: 'License Plates',
    eyebrow: '04 · License Plates',
    badge: '3 modes',
    accent: 'border-t-[#9a6b2f]',
    description: 'Masked world plate deduction across 76 jurisdictions, timed grid quiz, and Polish county plates.',
    tags: ['76 World Plates', 'Grid Quiz', 'Poland 380'],
    artwork: { name: 'World License Plates', path: '/world-plates', geography: 'worldwide' },
    cta: 'Open License Plates',
    icon: Car,
  },
  {
    id: 'borders',
    to: '/explore/borders',
    title: 'Border Games',
    eyebrow: '05 · Border Chains',
    badge: '5 maps',
    accent: 'border-t-[#4a6b5d]',
    description: 'Bridge two places step by step across shared land borders by typing or clicking maps.',
    tags: ['Countries', 'Powiaty', 'US States', 'Text & Map'],
    artwork: { name: 'Border Hop', path: '/border-hop', geography: 'worldwide' },
    cta: 'Open Border Games',
    icon: Compass,
  },
  {
    id: 'duels',
    to: '/friends',
    title: 'Friend Duels',
    eyebrow: '06 · 1v1 Multiplayer',
    badge: 'Live 1v1',
    accent: 'border-t-[#7c4d3a]',
    description: "Share an invite link, each choose a secret place, and race to deduce your opponent's choice.",
    tags: ['Invite Link', 'Secret Pick', 'Head-to-Head'],
    artwork: { name: 'Friend Duels', path: '/friends', geography: 'worldwide' },
    cta: 'Start a Duel',
    icon: Users,
  },
];

const THEME_SWITCHER_ITEMS: ReadonlyArray<{ id: ExploreThemeId | 'duels'; label: string; to: string }> = [
  { id: 'questions', label: 'Questions', to: '/explore/questions' },
  { id: 'maps', label: 'Map Quizzes', to: '/explore/maps' },
  { id: 'flags', label: 'Flags & Coats', to: '/explore/flags' },
  { id: 'plates', label: 'License Plates', to: '/explore/plates' },
  { id: 'borders', label: 'Border Games', to: '/explore/borders' },
  { id: 'duels', label: 'Duels', to: '/friends' },
];

type MapRegionFilterId = 'all' | 'poland' | 'europe' | 'uk' | 'united-states' | 'asia' | 'americas';
type MapScopeFilterId = 'all' | 'regions' | 'cities';

const MAP_REGION_FILTERS: ReadonlyArray<{ id: MapRegionFilterId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'poland', label: 'Poland' },
  { id: 'europe', label: 'Europe' },
  { id: 'uk', label: 'UK' },
  { id: 'united-states', label: 'United States' },
  { id: 'asia', label: 'Asia' },
  { id: 'americas', label: 'Americas' },
];

function foldText(str: string): string {
  return str
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function pluralizeEntityLabel(label: string): string {
  const lower = label.toLowerCase();
  if (lower === 'osiedle') return 'osiedla';
  if (lower === 'rione') return 'rioni';
  if (lower.endsWith('y')) return `${lower.slice(0, -1)}ies`;
  return `${lower}s`;
}

function regionsForGeography(geo: CatalogGeography): MapRegionFilterId[] {
  if (geo === 'poland') return ['poland', 'europe'];
  if (geo === 'uk') return ['uk', 'europe'];
  if (geo === 'europe') return ['europe'];
  if (geo === 'united-states') return ['united-states'];
  if (geo === 'asia') return ['asia'];
  if (geo === 'americas') return ['americas'];
  return ['all'];
}

function regionLabelForGeography(geo: CatalogGeography): string {
  switch (geo) {
    case 'poland': return 'Poland';
    case 'uk': return 'UK';
    case 'europe': return 'Europe';
    case 'united-states': return 'United States';
    case 'asia': return 'Asia';
    case 'americas': return 'Americas';
    default: return 'Worldwide';
  }
}

interface QuestionModeItem {
  path: string;
  name: string;
  scope: string;
  rules: string;
  description: string;
  geography: CatalogGeography;
  beta?: boolean;
}

const WORLD_QUESTION_MODES: readonly QuestionModeItem[] = [
  {
    path: '/game',
    name: 'Countrydle',
    scope: 'Worldwide · 195 countries',
    rules: '10 Q · 3 guesses',
    description: 'Ask yes-or-no questions to uncover today’s hidden world country on the interactive map.',
    geography: 'worldwide',
  },
  {
    path: '/atlas-link',
    name: 'Atlas Link',
    scope: 'Worldwide · 195 countries',
    rules: '8 clicks · Shared links',
    description: 'Click countries on the map to uncover their sharpest shared link with the hidden target.',
    geography: 'worldwide',
  },
  {
    path: '/world-challenge',
    name: 'World Challenge',
    scope: 'Worldwide · 195 countries',
    rules: 'Daily & random rule bans',
    description: 'Deduce a secret country under rotating bans like No Continents, No Neighbors, or Chaos Roulette.',
    geography: 'worldwide',
  },
];

const CONTINENT_QUESTION_MODES: readonly QuestionModeItem[] = [
  { path: '/europe', name: 'Europedle', scope: '44 countries', rules: '8 Q · 3 guesses', description: 'Focus strictly on European nations.', geography: 'continents' },
  { path: '/asia', name: 'Asiadle', scope: '48 countries', rules: '8 Q · 3 guesses', description: 'Deduce a country across Asia.', geography: 'continents' },
  { path: '/africa', name: 'Africadle', scope: '54 nations', rules: '8 Q · 3 guesses', description: 'Narrow down all 54 African nations.', geography: 'continents' },
  { path: '/americas', name: 'Americadle', scope: '35 nations', rules: '8 Q · 3 guesses', description: 'North, Central, and South America.', geography: 'continents' },
];

const REGIONAL_QUESTION_MODES: readonly QuestionModeItem[] = [
  { path: '/us-states', name: 'US Statedle', scope: '50 states', rules: '8 Q · 3 guesses', description: 'Identify the secret US state.', geography: 'united-states' },
  { path: '/wojewodztwa', name: 'Województwodle', scope: '16 voivodeships', rules: '5 Q · 2 guesses', description: 'Fast daily Polish region puzzle.', geography: 'poland' },
  { path: '/powiaty', name: 'Powiatdle', scope: '380 counties', rules: '15 Q · 3 guesses', description: 'Deep Polish county deduction.', geography: 'poland', beta: true },
  { path: '/countydle', name: 'Countydle', scope: '48 English counties', rules: 'Yes / No deduction', description: 'Ceremonial counties of England.', geography: 'uk' },
];

interface MapQuizCardItem {
  id: string;
  subGroup: 'regions' | 'cities';
  name: string;
  title: string;
  path: string;
  typePath?: string;
  regionLabel: string;
  regions: MapRegionFilterId[];
  countBadge: string;
  languages: string;
  geography: CatalogGeography;
  searchTokens: string;
}

function entryToMapQuizCard(entry: MapQuizCatalogEntry, subGroup: 'regions' | 'cities'): MapQuizCardItem {
  const regionLabel = regionLabelForGeography(entry.geography);
  const regions = regionsForGeography(entry.geography);
  return {
    id: entry.scope,
    subGroup,
    name: entry.shortName,
    title: entry.title,
    path: entry.path,
    typePath: `${entry.path}/type`,
    regionLabel,
    regions,
    countBadge: `${entry.entityCount} ${pluralizeEntityLabel(entry.entityLabel)}`,
    languages: entry.acceptedLanguages,
    geography: entry.geography,
    searchTokens: `${entry.shortName} ${entry.title} ${entry.slug} ${entry.entityLabel} ${regionLabel} ${regions.join(' ')} ${entry.acceptedLanguages}`,
  };
}

const ALL_MAP_QUIZ_ITEMS: readonly MapQuizCardItem[] = [
  {
    id: 'powiaty',
    subGroup: 'regions',
    name: 'Powiaty',
    title: 'Powiat Map Quiz',
    path: MAP_QUIZ_PATHS.powiaty,
    regionLabel: 'Poland',
    regions: ['poland', 'europe'],
    countBadge: '380 counties',
    languages: 'Daily · 10 powiats · click the map',
    geography: 'poland',
    searchTokens: 'powiaty powiat map quiz poland polish counties click',
  },
  {
    id: 'us_states',
    subGroup: 'regions',
    name: 'US States',
    title: 'US State Map Quiz',
    path: MAP_QUIZ_PATHS.us_states,
    regionLabel: 'United States',
    regions: ['united-states'],
    countBadge: '50 states',
    languages: 'Daily · 10 states · one attempt per UTC day',
    geography: 'united-states',
    searchTokens: 'us states map quiz united states usa america click',
  },
  ...MAP_QUIZ_CATALOG.filter((e) => e.scope === 'england_counties').map((e) => entryToMapQuizCard(e, 'regions')),
  ...REGION_MAP_QUIZ_CATALOG.map((e) => entryToMapQuizCard(e, 'regions')),
  ...MAP_QUIZ_CATALOG.filter((e) => e.scope === 'london_boroughs').map((e) => entryToMapQuizCard(e, 'cities')),
  ...CITY_MAP_QUIZ_CATALOG.map((e) => entryToMapQuizCard(e, 'cities')),
];

interface PairedSymbolItem {
  id: string;
  name: string;
  dailyPath: string;
  quizPath: string;
  region: 'Poland' | 'United Kingdom';
  countBadge: string;
  description: string;
  artwork: ExploreArtworkSpec;
}

const STATIC_POLAND_SYMBOL_PAIRS: readonly PairedSymbolItem[] = [
  {
    id: 'powiat-coats',
    name: 'Polish County Coats of Arms',
    dailyPath: '/herby-powiatow',
    quizPath: '/quiz-herbow',
    region: 'Poland',
    countBadge: '380 coats',
    description: 'Herby powiatów: identify the county by its shield with distance and plate hints.',
    artwork: { name: 'Polish County Coats of Arms', path: '/herby-powiatow', geography: 'poland' },
  },
  {
    id: 'powiat-flags',
    name: 'Polish County Flags',
    dailyPath: '/flagi-powiatow',
    quizPath: '/quiz-flag-powiatow',
    region: 'Poland',
    countBadge: 'County flags',
    description: 'Flagi powiatów: match verified county flags in daily rounds or the full grid quiz.',
    artwork: {
      name: 'Polish County Flags',
      path: '/flagi-powiatow',
      geography: 'poland',
      artworkUrl: COUNTY_FLAG_ARTWORK_URL,
      artworkFallbackUrl: COUNTY_FLAG_ARTWORK_FALLBACK_URL,
    },
  },
];

const WORLD_PLATE_MODES = [
  {
    path: '/world-plates',
    name: 'World License Plates',
    badge: 'Daily + Endless',
    summary: '5 guesses · country IDs masked on front and rear plates across 76 jurisdictions.',
    cta: 'Play World Plates',
  },
  {
    path: '/world-plates/quiz',
    name: 'World Plates Quiz',
    badge: 'Grid Quiz',
    summary: 'Timed JetPunk-style challenge: identify all 76 world plates in one view.',
    cta: 'Start Grid Quiz',
  },
] as const;

const TEXT_BORDER_HOP_MODES = [
  {
    path: '/border-hop',
    name: 'World Countries',
    badge: 'Worldwide',
    summary: 'Type neighboring countries to connect start and target across land borders.',
    geography: 'worldwide' as CatalogGeography,
  },
  {
    path: '/border-hop?mode=powiaty',
    name: 'Polish Counties (Powiaty)',
    badge: '380 counties',
    summary: 'Chain neighboring Polish counties by typing their names step by step.',
    geography: 'poland' as CatalogGeography,
  },
  {
    path: '/border-hop?mode=us_states',
    name: 'US States',
    badge: '50 states',
    summary: 'Bridge two US states by typing bordering states along a valid route.',
    geography: 'united-states' as CatalogGeography,
  },
] as const;

const MAP_BORDER_HOP_MODES = [
  {
    path: '/map-border-hop?mode=powiaty',
    name: 'Polish Counties (Powiaty)',
    badge: '380 counties',
    summary: 'Click adjacent counties directly on the blank map to build your border chain.',
    geography: 'poland' as CatalogGeography,
  },
  {
    path: '/map-border-hop?mode=us_states',
    name: 'US States',
    badge: '50 states',
    summary: 'Click bordering US states on the interactive map to reach the destination.',
    geography: 'united-states' as CatalogGeography,
  },
] as const;

function ThemeTopBar({
  activeTheme,
  title,
  eyebrow,
  description,
  countBadge,
  accentClass,
  icon: Icon,
}: {
  activeTheme: ExploreThemeId;
  title: string;
  eyebrow: string;
  description: string;
  countBadge: string;
  accentClass: string;
  icon: typeof HelpCircle;
}) {
  return (
    <header className="space-y-4 border-b border-app-border pb-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link
          to="/explore"
          className="inline-flex w-fit items-center gap-1.5 rounded-sm border border-app-border bg-app-surface px-3 py-1.5 text-xs font-semibold text-app-text transition-colors hover:border-app-accent hover:text-app-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>All Modes</span>
        </Link>

        <nav aria-label="Switch game theme" className="flex flex-wrap items-center gap-1.5">
          {THEME_SWITCHER_ITEMS.map((item) => {
            const isActive = item.id === activeTheme;
            return (
              <Link
                key={item.id}
                to={item.to}
                aria-current={isActive ? 'page' : undefined}
                className={`rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus ${
                  isActive
                    ? 'border-app-accent bg-app-accent text-app-on-accent'
                    : 'border-app-border bg-app-surface text-app-text-secondary hover:border-app-accent hover:text-app-text'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className={`flex flex-col gap-3 rounded-sm border border-app-border border-t-[3px] ${accentClass} bg-app-surface p-5 sm:flex-row sm:items-end sm:justify-between`}>
        <div className="flex min-w-0 items-start gap-3.5">
          <span
            aria-hidden="true"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-sm border border-app-border bg-app-surface-muted text-app-accent"
          >
            <Icon size={20} />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-app-accent">{eyebrow}</p>
            <h1 className="mt-1 font-serif text-3xl font-semibold leading-tight tracking-tight text-app-text sm:text-4xl">
              {title}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-6 text-app-text-secondary">{description}</p>
          </div>
        </div>
        <span className="w-fit shrink-0 rounded-sm border border-app-border bg-app-surface-muted px-3 py-1.5 font-mono text-xs font-semibold text-app-accent">
          {countBadge}
        </span>
      </div>
    </header>
  );
}

function QuestionsThemeView() {
  return (
    <div data-theme-view="questions" className="space-y-8">
      <ThemeTopBar
        activeTheme="questions"
        title="Question Games"
        eyebrow="01 · Yes / No Deduction"
        description="Ask yes-or-no questions to narrow down a secret country, continent nation, US state, Polish region, or English county."
        countBadge="11 modes"
        accentClass="border-t-[#2a5942]"
        icon={HelpCircle}
      />

      {/* World Spotlight */}
      <section aria-labelledby="questions-world-heading" className="space-y-3.5">
        <div className="flex items-baseline justify-between gap-2 border-b border-app-border/70 pb-2">
          <h2 id="questions-world-heading" className="font-serif text-2xl font-semibold text-app-text">
            World Spotlight
          </h2>
          <span className="font-mono text-xs text-app-text-muted">3 modes</span>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {WORLD_QUESTION_MODES.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className="group flex h-full items-center gap-4 rounded-sm border border-app-border border-l-[3px] border-l-[#2a5942] bg-app-surface p-4 text-app-text shadow-[1px_3px_10px_rgba(85,75,57,0.08)] transition-all hover:-translate-y-0.5 hover:border-app-accent hover:bg-app-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
            >
              <ExploreGameArtwork
                game={{ name: item.name, path: item.path, geography: item.geography }}
                eager
                className="h-24 w-24"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                  <span className="rounded-sm bg-app-surface-muted px-2 py-0.5 text-app-accent">{item.rules}</span>
                  <span className="text-app-text-muted">{item.scope}</span>
                </div>
                <h3 data-game-title className="mt-1.5 font-serif text-xl font-semibold text-app-text group-hover:text-app-accent">
                  {item.name}
                </h3>
                <p data-game-descriptor className="mt-1 text-xs leading-5 text-app-text-secondary">
                  {item.description}
                </p>
                <span className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-app-accent">
                  <span>Play</span>
                  <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Continents */}
      <section aria-labelledby="questions-continents-heading" className="space-y-3.5">
        <div className="flex items-baseline justify-between gap-2 border-b border-app-border/70 pb-2">
          <h2 id="questions-continents-heading" className="font-serif text-2xl font-semibold text-app-text">
            Continents
          </h2>
          <span className="font-mono text-xs text-app-text-muted">4 regions</span>
        </div>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {CONTINENT_QUESTION_MODES.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className="group flex h-full flex-col rounded-sm border border-app-border bg-app-surface p-4 text-app-text transition-all hover:-translate-y-0.5 hover:border-app-accent hover:bg-app-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
            >
              <div className="flex justify-center pb-3">
                <ExploreGameArtwork
                  game={{ name: item.name, path: item.path, geography: item.geography }}
                  eager
                  className="h-28 w-28"
                />
              </div>
              <div className="flex flex-1 flex-col border-t border-app-border/50 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px]">
                  <span className="rounded-sm bg-app-surface-muted px-1.5 py-0.5 text-app-accent">{item.rules}</span>
                  <span className="text-app-text-muted">{item.scope}</span>
                </div>
                <h3 data-game-title className="mt-2 font-serif text-lg font-semibold text-app-text group-hover:text-app-accent">
                  {item.name}
                </h3>
                <p data-game-descriptor className="mt-1 flex-1 text-xs leading-5 text-app-text-secondary">
                  {item.description}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Countries & Regions */}
      <section aria-labelledby="questions-regions-heading" className="space-y-3.5">
        <div className="flex items-baseline justify-between gap-2 border-b border-app-border/70 pb-2">
          <h2 id="questions-regions-heading" className="font-serif text-2xl font-semibold text-app-text">
            Countries &amp; Regions
          </h2>
          <span className="font-mono text-xs text-app-text-muted">4 maps</span>
        </div>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {REGIONAL_QUESTION_MODES.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className="group flex h-full flex-col rounded-sm border border-app-border bg-app-surface p-4 text-app-text transition-all hover:-translate-y-0.5 hover:border-app-accent hover:bg-app-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
            >
              <div className="flex justify-center pb-3">
                <ExploreGameArtwork
                  game={{ name: item.name, path: item.path, geography: item.geography }}
                  eager
                  className="h-28 w-28"
                />
              </div>
              <div className="flex flex-1 flex-col border-t border-app-border/50 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px]">
                  <span className="rounded-sm bg-app-surface-muted px-1.5 py-0.5 text-app-accent">{item.rules}</span>
                  <span className="text-app-text-muted">{item.scope}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <h3 data-game-title className="font-serif text-lg font-semibold text-app-text group-hover:text-app-accent">
                    {item.name}
                  </h3>
                  {item.beta && (
                    <span className="rounded-sm border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                      Beta
                    </span>
                  )}
                </div>
                <p data-game-descriptor className="mt-1 flex-1 text-xs leading-5 text-app-text-secondary">
                  {item.description}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function MapQuizzesThemeView() {
  const [scopeFilter, setScopeFilter] = useState<MapScopeFilterId>('all');
  const [regionFilter, setRegionFilter] = useState<MapRegionFilterId>('all');
  const [query, setQuery] = useState('');

  const foldedQuery = useMemo(() => foldText(query.trim()), [query]);

  const filteredItems = useMemo(() => {
    return ALL_MAP_QUIZ_ITEMS.filter((item) => {
      if (scopeFilter !== 'all' && item.subGroup !== scopeFilter) return false;
      if (regionFilter !== 'all' && !item.regions.includes(regionFilter)) return false;
      if (!foldedQuery) return true;
      return foldText(`${item.name} ${item.title} ${item.countBadge} ${item.regionLabel} ${item.languages} ${item.searchTokens}`).includes(foldedQuery);
    });
  }, [scopeFilter, regionFilter, foldedQuery]);

  const regionItems = useMemo(() => filteredItems.filter((i) => i.subGroup === 'regions'), [filteredItems]);
  const cityItems = useMemo(() => filteredItems.filter((i) => i.subGroup === 'cities'), [filteredItems]);
  const totalRegions = ALL_MAP_QUIZ_ITEMS.filter((i) => i.subGroup === 'regions').length;
  const totalCities = ALL_MAP_QUIZ_ITEMS.filter((i) => i.subGroup === 'cities').length;
  const hasFilters = scopeFilter !== 'all' || regionFilter !== 'all' || Boolean(foldedQuery);

  const renderCard = (item: MapQuizCardItem) => (
    <article
      key={item.id}
      className="flex h-full min-w-0 flex-col rounded-sm border border-app-border bg-app-surface p-3.5 text-app-text shadow-[1px_2px_8px_rgba(85,75,57,0.06)] transition-colors hover:border-app-accent/70"
    >
      <Link
        to={item.path}
        className="group flex min-w-0 flex-1 items-center gap-3.5 rounded-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
      >
        <ExploreGameArtwork
          game={{ name: item.title, path: item.path, geography: item.geography }}
          className="h-20 w-20"
        />
        <div className="min-w-0 flex-1">
          <h3 data-game-title className="font-serif text-lg font-semibold leading-snug text-app-text group-hover:text-app-accent">
            {item.name}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
            <span className="rounded-sm bg-app-surface-muted px-1.5 py-0.5 text-app-text-muted">{item.regionLabel}</span>
            <span className="rounded-sm bg-app-surface-muted px-1.5 py-0.5 text-app-accent">{item.countBadge}</span>
          </div>
          <p data-game-descriptor className="mt-1.5 line-clamp-2 text-xs leading-4 text-app-text-secondary">
            {item.languages}
          </p>
        </div>
      </Link>
      <div className="mt-3 flex items-center gap-2 border-t border-app-border/50 pt-2.5 text-xs font-semibold">
        <Link
          to={item.path}
          className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-sm bg-app-accent/12 px-2.5 py-1.5 text-app-accent transition-colors hover:bg-app-accent/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
        >
          <MapPin size={13} className="shrink-0" aria-hidden="true" />
          <span>Click Map</span>
        </Link>
        {item.typePath && (
          <Link
            to={item.typePath}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm border border-app-border px-3 py-1.5 text-app-text-secondary transition-colors hover:border-app-accent hover:text-app-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
          >
            <Keyboard size={13} className="shrink-0" aria-hidden="true" />
            <span>Type</span>
          </Link>
        )}
      </div>
    </article>
  );

  return (
    <div data-theme-view="maps" className="space-y-6">
      <ThemeTopBar
        activeTheme="maps"
        title="Map Quizzes"
        eyebrow="02 · Interactive Maps"
        description="Locate regions, counties, and world city districts on label-free maps. Switch between Click Map and Type mode on most quizzes."
        countBadge={`${ALL_MAP_QUIZ_ITEMS.length} maps`}
        accentClass="border-t-[#355c7d]"
        icon={MapPin}
      />

      {/* Dedicated Map Finder Bar */}
      <div className="space-y-3 rounded-sm border border-app-border bg-app-surface p-3.5 shadow-xs">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div role="tablist" aria-label="Map quiz scope" className="inline-flex flex-wrap gap-1 rounded-sm border border-app-border bg-app-surface-muted p-0.5">
            {(
              [
                { id: 'all', label: `All Maps (${ALL_MAP_QUIZ_ITEMS.length})` },
                { id: 'regions', label: `Countries & Regions (${totalRegions})` },
                { id: 'cities', label: `World Cities (${totalCities})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={scopeFilter === tab.id}
                onClick={() => setScopeFilter(tab.id)}
                className={`rounded-sm px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  scopeFilter === tab.id
                    ? 'bg-app-surface text-app-accent shadow-xs'
                    : 'text-app-text-secondary hover:text-app-text'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-0 flex-1 md:max-w-xs">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted" />
            <input
              id="map-quiz-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search city, country, or region..."
              aria-label="Search map quizzes"
              className="w-full rounded-sm border border-app-border bg-app-surface-raised py-2 pl-9 pr-8 text-sm text-app-text placeholder:text-app-text-muted focus:border-app-focus focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear map search"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-app-text-muted hover:text-app-text cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-app-border/50 pt-2.5">
          <div role="group" aria-label="Filter maps by region" className="flex flex-wrap items-center gap-1.5">
            {MAP_REGION_FILTERS.map((reg) => (
              <button
                key={reg.id}
                type="button"
                aria-pressed={regionFilter === reg.id}
                onClick={() => setRegionFilter(reg.id)}
                className={`rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  regionFilter === reg.id
                    ? 'border-app-accent bg-app-accent text-app-on-accent'
                    : 'border-app-border bg-app-surface-muted/70 text-app-text-secondary hover:border-app-accent hover:text-app-text'
                }`}
              >
                {reg.label}
              </button>
            ))}
          </div>

          {hasFilters && (
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono text-app-text-muted">
                Showing {filteredItems.length} of {ALL_MAP_QUIZ_ITEMS.length}
              </span>
              <button
                type="button"
                onClick={() => {
                  setScopeFilter('all');
                  setRegionFilter('all');
                  setQuery('');
                }}
                className="rounded-sm border border-app-border bg-app-surface-muted px-2 py-0.5 font-semibold text-app-accent hover:border-app-accent cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Results */}
      <div id="map-quiz-results" className="space-y-8">
        {filteredItems.length === 0 ? (
          <div className="rounded-sm border border-app-border bg-app-surface px-6 py-10 text-center">
            <p className="font-serif text-xl font-semibold text-app-text">No map quizzes match your search</p>
            <p className="mt-1.5 text-sm text-app-text-secondary">Try a different city or country name, or reset the active filters.</p>
            <button
              type="button"
              onClick={() => {
                setScopeFilter('all');
                setRegionFilter('all');
                setQuery('');
              }}
              className="mt-4 rounded-sm bg-app-accent px-4 py-2 text-sm font-semibold text-app-on-accent hover:bg-app-accent-hover cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <>
            {regionItems.length > 0 && (
              <section aria-labelledby="maps-regions-heading" className="space-y-3.5">
                <div className="flex items-baseline justify-between gap-2 border-b border-app-border/70 pb-2">
                  <h2 id="maps-regions-heading" className="font-serif text-2xl font-semibold text-app-text">
                    Countries &amp; Regions
                  </h2>
                  <span className="font-mono text-xs text-app-text-muted">{regionItems.length} maps</span>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {regionItems.map(renderCard)}
                </div>
              </section>
            )}

            {cityItems.length > 0 && (
              <section aria-labelledby="maps-cities-heading" className="space-y-3.5">
                <div className="flex items-baseline justify-between gap-2 border-b border-app-border/70 pb-2">
                  <h2 id="maps-cities-heading" className="font-serif text-2xl font-semibold text-app-text">
                    World Cities &amp; Districts
                  </h2>
                  <span className="font-mono text-xs text-app-text-muted">{cityItems.length} maps</span>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {cityItems.map(renderCard)}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function FlagsHeraldryThemeView() {
  const availableRegionalGames = useAvailableRegionalGames();

  const dynamicPairs = useMemo<PairedSymbolItem[]>(() => {
    return availableRegionalGames.map(({ scope, flags, count, artworkUrl }) => {
      const path = regionalSymbolPath(scope, flags);
      const label = `${regionalSymbolLabels[scope]} ${flags ? 'Flags' : 'Coats of Arms'}`;
      const isPoland = scope === 'voivodeships';
      return {
        id: `${scope}-${flags ? 'flag' : 'coat'}`,
        name: label,
        dailyPath: path,
        quizPath: `${path}/quiz`,
        region: isPoland ? 'Poland' : 'United Kingdom',
        countBadge: `${count} ${flags ? 'flags' : 'coats'}`,
        description: `Play today’s ${flags ? 'flag' : 'coat of arms'} challenge or identify all ${count} in the full grid quiz.`,
        artwork: {
          name: label,
          path,
          geography: isPoland ? 'poland' : 'uk',
          artworkUrl,
        },
      };
    });
  }, [availableRegionalGames]);

  const polandPairs = useMemo(
    () => [...STATIC_POLAND_SYMBOL_PAIRS, ...dynamicPairs.filter((p) => p.region === 'Poland')],
    [dynamicPairs],
  );
  const ukPairs = useMemo(() => dynamicPairs.filter((p) => p.region === 'United Kingdom'), [dynamicPairs]);

  const renderPairCard = (item: PairedSymbolItem) => (
    <article
      key={item.id}
      className="flex h-full flex-col rounded-sm border border-app-border bg-app-surface p-4 text-app-text shadow-[1px_2px_8px_rgba(85,75,57,0.06)] transition-colors hover:border-app-accent/70"
    >
      <Link
        to={item.dailyPath}
        className="group flex flex-1 items-center gap-4 rounded-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
      >
        <ExploreGameArtwork game={item.artwork} className="h-24 w-24" />
        <div className="min-w-0 flex-1">
          <span className="inline-block rounded-sm bg-app-surface-muted px-2 py-0.5 font-mono text-[10px] text-app-accent">
            {item.countBadge}
          </span>
          <h3 data-game-title className="mt-1.5 font-serif text-lg font-semibold leading-snug text-app-text group-hover:text-app-accent">
            {item.name}
          </h3>
          <p data-game-descriptor className="mt-1 text-xs leading-5 text-app-text-secondary">
            {item.description}
          </p>
        </div>
      </Link>
      <div className="mt-3.5 flex items-center gap-2 border-t border-app-border/50 pt-3 text-xs font-semibold">
        <Link
          to={item.dailyPath}
          className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-sm bg-app-accent/12 px-3 py-2 text-app-accent transition-colors hover:bg-app-accent/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
        >
          <Play size={13} className="shrink-0" aria-hidden="true" />
          <span>Play Daily</span>
        </Link>
        <Link
          to={item.quizPath}
          className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-sm border border-app-border px-3 py-2 text-app-text-secondary transition-colors hover:border-app-accent hover:text-app-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
        >
          <Shield size={13} className="shrink-0" aria-hidden="true" />
          <span>Full Grid Quiz</span>
        </Link>
      </div>
    </article>
  );

  return (
    <div data-theme-view="flags" className="space-y-8">
      <ThemeTopBar
        activeTheme="flags"
        title="Flags & Coats of Arms"
        eyebrow="03 · Visual Symbols"
        description="Identify national flags from progressive tiles or grayscale shades, and explore paired Daily and Full Grid Quiz modes for regional heraldry."
        countBadge={`${2 + polandPairs.length + ukPairs.length} sets`}
        accentClass="border-t-[#a84436]"
        icon={Flag}
      />

      {/* World Flags */}
      <section aria-labelledby="flags-world-heading" className="space-y-3.5">
        <div className="flex items-baseline justify-between gap-2 border-b border-app-border/70 pb-2">
          <h2 id="flags-world-heading" className="font-serif text-2xl font-semibold text-app-text">
            World Flags
          </h2>
          <span className="font-mono text-xs text-app-text-muted">2 games</span>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Link
            to="/flagdle"
            className="group flex h-full items-center gap-4 rounded-sm border border-app-border border-l-[3px] border-l-[#a84436] bg-app-surface p-4 text-app-text shadow-[1px_3px_10px_rgba(85,75,57,0.08)] transition-all hover:-translate-y-0.5 hover:border-app-accent hover:bg-app-surface-raised"
          >
            <ExploreGameArtwork
              game={{ name: 'Flagdle', path: '/flagdle', geography: 'worldwide', artworkUrls: WORLD_FLAG_SAMPLES }}
              eager
              className="h-28 w-28"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                <span className="rounded-sm bg-app-surface-muted px-2 py-0.5 text-app-accent">12 tile guesses</span>
                <span className="text-app-text-muted">195 national flags</span>
              </div>
              <h3 data-game-title className="mt-1.5 font-serif text-xl font-semibold text-app-text group-hover:text-app-accent">
                Flagdle
              </h3>
              <p data-game-descriptor className="mt-1 text-xs leading-5 text-app-text-secondary">
                Reveal today’s hidden national flag tile by tile and ask unlimited helper questions.
              </p>
              <span className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-app-accent">
                <span>Play Flagdle</span>
                <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </div>
          </Link>

          <Link
            to="/flag-shades"
            className="group flex h-full items-center gap-4 rounded-sm border border-app-border border-l-[3px] border-l-[#355c7d] bg-app-surface p-4 text-app-text shadow-[1px_3px_10px_rgba(85,75,57,0.08)] transition-all hover:-translate-y-0.5 hover:border-app-accent hover:bg-app-surface-raised"
          >
            <ExploreGameArtwork
              game={{ name: 'Flag Shades', path: '/flag-shades', geography: 'worldwide', artworkUrls: WORLD_FLAG_SAMPLES }}
              eager
              className="h-28 w-28"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                <span className="rounded-sm bg-app-surface-muted px-2 py-0.5 text-app-accent">Grayscale challenge</span>
                <span className="text-app-text-muted">195 national flags</span>
              </div>
              <h3 data-game-title className="mt-1.5 font-serif text-xl font-semibold text-app-text group-hover:text-app-accent">
                Flag Shades
              </h3>
              <p data-game-descriptor className="mt-1 text-xs leading-5 text-app-text-secondary">
                Recognize the flag from geometry and brightness alone. Unlock a single color hint after 3 guesses.
              </p>
              <span className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-app-accent">
                <span>Play Flag Shades</span>
                <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </div>
          </Link>
        </div>
      </section>

      {/* Regional: Poland */}
      <section aria-labelledby="flags-poland-heading" className="space-y-3.5">
        <div className="flex items-baseline justify-between gap-2 border-b border-app-border/70 pb-2">
          <h2 id="flags-poland-heading" className="font-serif text-2xl font-semibold text-app-text">
            Poland · Coats of Arms &amp; Flags
          </h2>
          <span className="font-mono text-xs text-app-text-muted">{polandPairs.length} sets</span>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {polandPairs.map(renderPairCard)}
        </div>
      </section>

      {/* Regional: United Kingdom (loaded dynamically) */}
      {ukPairs.length > 0 && (
        <section aria-labelledby="flags-uk-heading" className="space-y-3.5">
          <div className="flex items-baseline justify-between gap-2 border-b border-app-border/70 pb-2">
            <h2 id="flags-uk-heading" className="font-serif text-2xl font-semibold text-app-text">
              United Kingdom · Coats of Arms &amp; Flags
            </h2>
            <span className="font-mono text-xs text-app-text-muted">{ukPairs.length} sets</span>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {ukPairs.map(renderPairCard)}
          </div>
        </section>
      )}
    </div>
  );
}

function LicensePlatesThemeView() {
  return (
    <div data-theme-view="plates" className="space-y-8">
      <ThemeTopBar
        activeTheme="plates"
        title="License Plates"
        eyebrow="04 · License Plates"
        description="Test your eye for real-world fonts, dimensions, bands, and seals across 76 world jurisdictions or tackle all 380 Polish registration prefixes."
        countBadge="3 modes"
        accentClass="border-t-[#9a6b2f]"
        icon={Car}
      />

      <section aria-labelledby="plates-world-heading" className="space-y-3.5">
        <div className="flex items-baseline justify-between gap-2 border-b border-app-border/70 pb-2">
          <h2 id="plates-world-heading" className="font-serif text-2xl font-semibold text-app-text">
            World License Plates (76 countries &amp; territories)
          </h2>
          <span className="font-mono text-xs text-app-text-muted">3 modes</span>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {WORLD_PLATE_MODES.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className="group flex h-full flex-col rounded-sm border border-app-border border-t-[3px] border-t-[#9a6b2f] bg-app-surface p-5 text-app-text shadow-[1px_3px_10px_rgba(85,75,57,0.08)] transition-all hover:-translate-y-0.5 hover:border-app-accent hover:bg-app-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
            >
              <div className="flex justify-center pb-4">
                <ExploreGameArtwork
                  game={{ name: item.name, path: item.path, geography: 'worldwide' }}
                  eager
                  className="h-24 w-24"
                />
              </div>
              <div className="flex flex-1 flex-col border-t border-app-border/50 pt-3.5">
                <span className="w-fit rounded-sm bg-app-surface-muted px-2 py-0.5 font-mono text-[10px] text-app-accent">
                  {item.badge}
                </span>
                <h3 data-game-title className="mt-2 font-serif text-xl font-semibold text-app-text group-hover:text-app-accent">
                  {item.name}
                </h3>
                <p data-game-descriptor className="mt-1.5 flex-1 text-xs leading-5 text-app-text-secondary">
                  {item.summary}
                </p>
                <span className="mt-4 inline-flex items-center justify-between border-t border-app-border/50 pt-2.5 text-xs font-semibold text-app-accent">
                  <span>{item.cta}</span>
                  <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="plates-regional-heading" className="space-y-3.5">
        <div className="flex items-baseline justify-between gap-2 border-b border-app-border/70 pb-2">
          <h2 id="plates-regional-heading" className="font-serif text-2xl font-semibold text-app-text">
            Regional Plates
          </h2>
          <span className="font-mono text-xs text-app-text-muted">Poland · 380 prefixes</span>
        </div>
        <Link
          to="/quiz-tablic"
          className="group flex flex-col items-start gap-4 rounded-sm border border-app-border border-l-[3px] border-l-[#9a6b2f] bg-app-surface p-5 text-app-text shadow-[1px_3px_10px_rgba(85,75,57,0.08)] transition-all hover:-translate-y-0.5 hover:border-app-accent hover:bg-app-surface-raised sm:flex-row sm:items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
        >
          <ExploreGameArtwork
            game={{ name: 'Polish License Plates Quiz', path: '/quiz-tablic', geography: 'poland' }}
            eager
            className="h-24 w-24"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
              <span className="rounded-sm bg-app-surface-muted px-2 py-0.5 text-app-accent">380 county prefixes</span>
              <span className="text-app-text-muted">Poland</span>
            </div>
            <h3 data-game-title className="mt-1.5 font-serif text-2xl font-semibold text-app-text group-hover:text-app-accent">
              Polish License Plates Quiz
            </h3>
            <p data-game-descriptor className="mt-1 max-w-2xl text-sm leading-6 text-app-text-secondary">
              Fill all 380 Polish counties on the map by typing their 2- or 3-letter vehicle registration plate codes (Quiz Tablic Rejestracyjnych).
            </p>
            <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-app-accent">
              <span>Play Polish Plates Quiz</span>
              <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </div>
        </Link>
      </section>
    </div>
  );
}

function BorderGamesThemeView() {
  return (
    <div data-theme-view="borders" className="space-y-8">
      <ThemeTopBar
        activeTheme="borders"
        title="Border Games"
        eyebrow="05 · Border Chains"
        description="Connect two locations step by step across shared land borders. Type neighbor names or click adjacent regions straight on the map."
        countBadge="5 maps"
        accentClass="border-t-[#4a6b5d]"
        icon={Compass}
      />

      <section aria-labelledby="borders-text-heading" className="space-y-3.5">
        <div className="flex items-baseline justify-between gap-2 border-b border-app-border/70 pb-2">
          <h2 id="borders-text-heading" className="font-serif text-2xl font-semibold text-app-text">
            Text Border Hop
          </h2>
          <span className="font-mono text-xs text-app-text-muted">3 maps</span>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {TEXT_BORDER_HOP_MODES.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className="group flex h-full flex-col rounded-sm border border-app-border border-t-[3px] border-t-[#4a6b5d] bg-app-surface p-5 text-app-text shadow-[1px_3px_10px_rgba(85,75,57,0.08)] transition-all hover:-translate-y-0.5 hover:border-app-accent hover:bg-app-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
            >
              <div className="flex justify-center pb-4">
                <ExploreGameArtwork
                  game={{ name: item.name, path: item.path, geography: item.geography }}
                  eager
                  className="h-24 w-24"
                />
              </div>
              <div className="flex flex-1 flex-col border-t border-app-border/50 pt-3.5">
                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                  <span className="rounded-sm bg-app-surface-muted px-2 py-0.5 text-app-accent">{item.badge}</span>
                  <span className="text-app-text-muted">Type chain</span>
                </div>
                <h3 data-game-title className="mt-2 font-serif text-xl font-semibold text-app-text group-hover:text-app-accent">
                  {item.name}
                </h3>
                <p data-game-descriptor className="mt-1 flex-1 text-xs leading-5 text-app-text-secondary">
                  {item.summary}
                </p>
                <span className="mt-4 inline-flex items-center justify-between border-t border-app-border/50 pt-2.5 text-xs font-semibold text-app-accent">
                  <span>Play Border Hop</span>
                  <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="borders-map-heading" className="space-y-3.5">
        <div className="flex items-baseline justify-between gap-2 border-b border-app-border/70 pb-2">
          <h2 id="borders-map-heading" className="font-serif text-2xl font-semibold text-app-text">
            Interactive Map Border Hop
          </h2>
          <span className="font-mono text-xs text-app-text-muted">2 maps</span>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {MAP_BORDER_HOP_MODES.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className="group flex h-full items-center gap-4 rounded-sm border border-app-border border-l-[3px] border-l-[#4a6b5d] bg-app-surface p-5 text-app-text shadow-[1px_3px_10px_rgba(85,75,57,0.08)] transition-all hover:-translate-y-0.5 hover:border-app-accent hover:bg-app-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
            >
              <ExploreGameArtwork
                game={{ name: item.name, path: item.path, geography: item.geography }}
                eager
                className="h-24 w-24"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                  <span className="rounded-sm bg-app-surface-muted px-2 py-0.5 text-app-accent">{item.badge}</span>
                  <span className="text-app-text-muted">Click map chain</span>
                </div>
                <h3 data-game-title className="mt-1.5 font-serif text-xl font-semibold text-app-text group-hover:text-app-accent">
                  {item.name}
                </h3>
                <p data-game-descriptor className="mt-1 text-xs leading-5 text-app-text-secondary">
                  {item.summary}
                </p>
                <span className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-app-accent">
                  <span>Play Map Border Hop</span>
                  <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

export function ExploreThemeHubGrid() {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {EXPLORE_HUB_TILES.map((tile) => {
        const Icon = tile.icon;
        return (
          <Link
            key={tile.id}
            to={tile.to}
            data-theme-tile={tile.id}
            className={`group flex h-full min-w-0 flex-col overflow-hidden rounded-sm border border-app-border border-t-[3px] ${tile.accent} bg-app-surface text-app-text shadow-[1px_3px_12px_rgba(85,75,57,0.08)] transition-all duration-200 hover:-translate-y-0.5 hover:border-app-accent hover:bg-app-surface-raised hover:shadow-[2px_10px_24px_rgba(85,75,57,0.14)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus`}
          >
            <div className="flex w-full items-center justify-center border-b border-app-border/50 bg-app-surface-muted/55 py-6">
              <ExploreGameArtwork
                game={tile.artwork}
                featured
                eager
                className="h-28 w-28 shadow-[0_2px_10px_rgba(85,75,57,0.14)] sm:h-32 sm:w-32"
              />
            </div>

            <div className="flex flex-1 flex-col p-5">
              <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                <span className="inline-flex items-center gap-1.5 uppercase tracking-[0.14em] text-app-accent">
                  <Icon size={12} aria-hidden="true" />
                  <span>{tile.eyebrow}</span>
                </span>
                <span className="shrink-0 rounded-sm bg-app-surface-muted px-2 py-0.5 text-app-text-secondary">
                  {tile.badge}
                </span>
              </div>

              <h3 data-game-title className="mt-2.5 font-serif text-2xl font-semibold leading-tight text-app-text group-hover:text-app-accent">
                {tile.title}
              </h3>
              <p data-game-descriptor className="mt-2 flex-1 text-sm leading-6 text-app-text-secondary">
                {tile.description}
              </p>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {tile.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-sm border border-app-border/60 bg-app-surface-muted/70 px-2 py-0.5 font-mono text-[10px] text-app-text-muted"
                  >
                    {tag}
                  </span>
                ))}
              </div>

              <span className="mt-5 flex items-center justify-between border-t border-app-border/60 pt-3 text-xs font-semibold text-app-accent">
                <span>{tile.cta}</span>
                <ArrowRight size={14} className="transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
              </span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export function ExploreThemeView({ theme }: { theme: ExploreThemeId }) {
  switch (theme) {
    case 'questions':
      return <QuestionsThemeView />;
    case 'maps':
      return <MapQuizzesThemeView />;
    case 'flags':
      return <FlagsHeraldryThemeView />;
    case 'plates':
      return <LicensePlatesThemeView />;
    case 'borders':
      return <BorderGamesThemeView />;
  }
}
