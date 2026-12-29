import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import {
  ChevronDown,
  ChevronUp,
  Coins,
  Compass,
  Copy,
  Flag,
  Globe,
  Landmark,
  Languages,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trophy,
  Waves,
  X,
} from 'lucide-react';
import { ControlledMapBox } from '../components/MapBox';
import { useDailyDate } from '../hooks/useDailyClock';
import { useIsMobile } from '../hooks/useMediaQuery';
import { atlasLinkService } from '../services/api';
import type { MapMarkerColor } from '../stores/gameStore';
import type {
  AtlasLinkCategory,
  AtlasLinkCategorySlot,
  AtlasLinkCountryOption,
  AtlasLinkGuessRecord,
  AtlasLinkHeat,
  AtlasLinkMode,
  AtlasLinkRarity,
  AtlasLinkTargetCountry,
} from '../types';

interface StoredDailyState {
  token: string;
  seed: string;
  date: string;
  maxClicks: number;
  records: AtlasLinkGuessRecord[];
  categories: AtlasLinkCategorySlot[];
  flagClueUsed: boolean;
  isGameOver: boolean;
  won: boolean;
  points: number;
  targetCountry: AtlasLinkTargetCountry | null;
  startedAt: number;
}

const DEFAULT_CATEGORIES: AtlasLinkCategorySlot[] = [
  { id: 'region', title: 'Region', clues: [], rarity: null, locked: false },
  { id: 'language', title: 'Language', clues: [], rarity: null, locked: false },
  { id: 'religion', title: 'Religion', clues: [], rarity: null, locked: false },
  { id: 'water', title: 'Water', clues: [], rarity: null, locked: false },
  { id: 'history', title: 'History / Org', clues: [], rarity: null, locked: false },
  { id: 'currency', title: 'Currency / Gov', clues: [], rarity: null, locked: false },
  { id: 'flag', title: 'Flag', clues: [], rarity: null, locked: false },
  { id: 'geo', title: 'Border / Dir', clues: [], rarity: null, locked: false },
];

const CATEGORY_ICONS: Record<AtlasLinkCategory, typeof Globe> = {
  region: Globe,
  language: Languages,
  religion: Sparkles,
  water: Waves,
  history: Landmark,
  currency: Coins,
  flag: Flag,
  geo: Compass,
};

function normalizeLookup(value: string): string {
  return value
    .trim()
    .replace(/[łŁ]/g, 'L')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function heatToMarkerColor(heat: AtlasLinkHeat): MapMarkerColor {
  switch (heat) {
    case 'win':
    case 'border':
      return 'green';
    case 'rare':
      return 'orange';
    case 'medium':
    case 'broad':
      return 'blue';
    case 'dry':
      return 'red';
  }
}

function heatToEmoji(heat: AtlasLinkHeat): string {
  switch (heat) {
    case 'win':
      return '🎯';
    case 'border':
      return '🟩';
    case 'rare':
      return '🟧';
    case 'medium':
    case 'broad':
      return '🟦';
    case 'dry':
      return '🧭';
  }
}

function rarityBadgeClass(rarity: AtlasLinkRarity | null | undefined): string {
  switch (rarity) {
    case 'border':
      return 'border-[#2a5942]/40 bg-[#2a5942]/12 text-[#2a5942] dark:text-[#6ebd92]';
    case 'rare':
      return 'border-[#9a6b2f]/45 bg-[#9a6b2f]/12 text-[#8c5d20] dark:text-[#e2b068]';
    case 'uncommon':
      return 'border-[#355c7d]/40 bg-[#355c7d]/12 text-[#2c4e6b] dark:text-[#86b6de]';
    case 'common':
      return 'border-app-border/30 bg-app-surface-raised text-app-text-secondary';
    case 'fallback':
      return 'border-[#a84436]/40 bg-[#a84436]/10 text-[#9c3b2e] dark:text-[#ea8a7c]';
    default:
      return 'border-app-border/20 bg-transparent text-app-text-muted';
  }
}

function slotTopBorderClass(rarity: AtlasLinkRarity | null | undefined): string {
  switch (rarity) {
    case 'border':
      return 'border-t-[3px] border-t-[#2a5942] border-app-border/30 bg-app-surface/95';
    case 'rare':
      return 'border-t-[3px] border-t-[#b88232] border-app-border/30 bg-app-surface/95';
    case 'uncommon':
      return 'border-t-[3px] border-t-[#355c7d] border-app-border/30 bg-app-surface/95';
    case 'common':
      return 'border-t-[3px] border-t-app-text-muted/70 border-app-border/30 bg-app-surface/95';
    case 'fallback':
      return 'border-t-[3px] border-t-[#a84436] border-app-border/30 bg-app-surface/95';
    default:
      return 'border-app-border/25 bg-app-surface/85';
  }
}

function tierBadgeLabel(record: AtlasLinkGuessRecord): string {
  if (record.correct) return 'FOUND';
  const clue = record.clue;
  if (!clue) return 'CONCEDED';
  if (clue.tier === 'border') return 'BORDER';
  if (clue.tier === 'flag') return 'FLAG 1/1';
  if (clue.tier === 'compass') return 'COMPASS';
  if (clue.rarity === 'rare') {
    return clue.shared_count ? `RARE · ${clue.shared_count}` : 'RARE';
  }
  if (clue.rarity === 'uncommon') {
    return clue.shared_count ? `UNCOMMON · ${clue.shared_count}` : 'UNCOMMON';
  }
  return clue.shared_count ? `COMMON · ${clue.shared_count}` : 'COMMON';
}

function dailyStorageKey(dateStr: string): string {
  return `atlas_link_daily_${dateStr}`;
}

function readStoredDaily(dateStr: string): StoredDailyState | null {
  try {
    const raw = window.localStorage.getItem(dailyStorageKey(dateStr));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDailyState;
    if (!parsed?.token || !Array.isArray(parsed.records) || !Array.isArray(parsed.categories)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredDaily(state: StoredDailyState): void {
  try {
    window.localStorage.setItem(dailyStorageKey(state.date), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export default function AtlasLinkPage() {
  const today = useDailyDate();
  const isMobile = useIsMobile();
  const [mode, setMode] = useState<AtlasLinkMode>('daily');
  const [token, setToken] = useState('');
  const [seed, setSeed] = useState('');
  const [sessionDate, setSessionDate] = useState(today);
  const [maxClicks, setMaxClicks] = useState(10);
  const [countries, setCountries] = useState<AtlasLinkCountryOption[]>([]);
  const [records, setRecords] = useState<AtlasLinkGuessRecord[]>([]);
  const [categories, setCategories] = useState<AtlasLinkCategorySlot[]>(DEFAULT_CATEGORIES);
  const [flagClueUsed, setFlagClueUsed] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);
  const [won, setWon] = useState(false);
  const [points, setPoints] = useState(0);
  const [targetCountry, setTargetCountry] = useState<AtlasLinkTargetCountry | null>(null);
  const [isResultDismissed, setIsResultDismissed] = useState(false);
  const [isPanelOpen, setIsPanelOpen] = useState(() => !isMobile);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const startedAtRef = useRef<number>(Date.now());
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const logContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIsPanelOpen(!isMobile);
  }, [isMobile]);

  const loadSession = useCallback(async (nextMode: AtlasLinkMode, forceFresh = false) => {
    setLoading(true);
    setError(null);
    setSearchQuery('');
    setSearchOpen(false);
    setIsResultDismissed(false);
    try {
      const session = await atlasLinkService.getSession(nextMode);
      setMode(nextMode);
      setToken(session.token);
      setSeed(session.seed);
      setSessionDate(session.date);
      setMaxClicks(session.max_clicks);
      setCountries(session.countries);

      if (nextMode === 'daily' && !forceFresh) {
        const saved = readStoredDaily(session.date);
        if (saved && saved.seed === session.seed) {
          setToken(saved.token || session.token);
          setRecords(saved.records);
          setCategories(saved.categories.length ? saved.categories : session.categories);
          setFlagClueUsed(Boolean(saved.flagClueUsed));
          setIsGameOver(Boolean(saved.isGameOver));
          setWon(Boolean(saved.won));
          setPoints(saved.points || 0);
          setTargetCountry(saved.targetCountry || null);
          startedAtRef.current = saved.startedAt || Date.now();
          return;
        }
      }

      setRecords([]);
      setCategories(session.categories);
      setFlagClueUsed(false);
      setIsGameOver(false);
      setWon(false);
      setPoints(0);
      setTargetCountry(null);
      startedAtRef.current = Date.now();
    } catch {
      setError('Could not start Atlas Link right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSession('daily');
  }, [loadSession]);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Scroll newest clue into view when panel is open
  useEffect(() => {
    if (isPanelOpen && logContainerRef.current) {
      logContainerRef.current.scrollTop = 0;
    }
  }, [records.length, isPanelOpen]);

  const persistDaily = useCallback(
    (patch: Partial<StoredDailyState>) => {
      if (mode !== 'daily') return;
      writeStoredDaily({
        token,
        seed,
        date: sessionDate,
        maxClicks,
        records,
        categories,
        flagClueUsed,
        isGameOver,
        won,
        points,
        targetCountry,
        startedAt: startedAtRef.current,
        ...patch,
      });
    },
    [
      categories,
      flagClueUsed,
      isGameOver,
      maxClicks,
      mode,
      points,
      records,
      seed,
      sessionDate,
      targetCountry,
      token,
      won,
    ],
  );

  const guessedNormalized = useMemo(
    () => new Set(records.map((r) => normalizeLookup(r.country_name))),
    [records],
  );

  const handleGuess = useCallback(
    async (rawCountryName: string) => {
      const cleaned = rawCountryName.trim();
      if (!cleaned || !token || isGameOver || submitting || loading) return;

      const norm = normalizeLookup(cleaned);
      if (guessedNormalized.has(norm)) {
        toast('Already checked that country.', { icon: 'ℹ️' });
        return;
      }

      setSubmitting(true);
      setSearchOpen(false);
      setSearchQuery('');
      try {
        const elapsedSeconds = Math.max(
          0,
          Math.round((Date.now() - startedAtRef.current) / 1000),
        );
        const response = await atlasLinkService.submitGuess({
          token,
          guess: cleaned,
          previous_guesses: records.map((r) => r.country_name),
          elapsed_seconds: elapsedSeconds,
        });
        const nextRecords = [...records, response.record];
        setRecords(nextRecords);
        setCategories(response.categories);
        setFlagClueUsed(response.flag_clue_used);
        setIsGameOver(response.is_game_over);
        setWon(response.won);
        setPoints(response.points);
        setTargetCountry(response.target_country);
        if (response.is_game_over) setIsResultDismissed(false);

        persistDaily({
          records: nextRecords,
          categories: response.categories,
          flagClueUsed: response.flag_clue_used,
          isGameOver: response.is_game_over,
          won: response.won,
          points: response.points,
          targetCountry: response.target_country,
        });

        if (response.won) {
          toast.success(`Found ${response.record.country_name} in ${response.click_number}/${maxClicks}!`);
        } else if (response.is_game_over && response.target_country) {
          toast.error(`Out of clicks — it was ${response.target_country.name}.`);
        }
      } catch (err: unknown) {
        const detail =
          (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
          'Could not check that country.';
        toast.error(detail);
      } finally {
        setSubmitting(false);
      }
    },
    [guessedNormalized, isGameOver, loading, maxClicks, persistDaily, records, submitting, token],
  );

  const handleGiveUp = useCallback(async () => {
    if (!token || isGameOver || submitting || loading) return;
    setSubmitting(true);
    try {
      const elapsedSeconds = Math.max(
        0,
        Math.round((Date.now() - startedAtRef.current) / 1000),
      );
      const response = await atlasLinkService.giveUp({
        token,
        previous_guesses: records.map((r) => r.country_name),
        elapsed_seconds: elapsedSeconds,
      });
      setCategories(response.categories);
      setFlagClueUsed(response.flag_clue_used);
      setIsGameOver(true);
      setWon(false);
      setPoints(0);
      setTargetCountry(response.target_country);
      setIsResultDismissed(false);

      persistDaily({
        categories: response.categories,
        flagClueUsed: response.flag_clue_used,
        isGameOver: true,
        won: false,
        points: 0,
        targetCountry: response.target_country,
      });
    } catch {
      toast.error('Could not reveal the answer right now.');
    } finally {
      setSubmitting(false);
    }
  }, [isGameOver, loading, persistDaily, records, submitting, token]);

  const handleShare = useCallback(async () => {
    const label = mode === 'daily' ? sessionDate : `Endless (${seed})`;
    const score = won ? `${records.length}/${maxClicks}` : `X/${maxClicks}`;
    const trail = records.map((r) => heatToEmoji(r.heat)).join('');
    const text = `Atlas Link ${label} · ${score}\n${trail}\nhttps://countrydle.online/atlas-link`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Result copied to clipboard.');
    } catch {
      toast.error('Could not copy result.');
    }
  }, [maxClicks, mode, records, seed, sessionDate, won]);

  const filteredCountries = useMemo(() => {
    const q = normalizeLookup(searchQuery);
    if (!q) return countries.filter((c) => !guessedNormalized.has(normalizeLookup(c.name))).slice(0, 8);
    return countries
      .filter((c) => !guessedNormalized.has(normalizeLookup(c.name)))
      .filter((c) => normalizeLookup(c.name).includes(q))
      .sort((a, b) => {
        const aStarts = normalizeLookup(a.name).startsWith(q) ? 0 : 1;
        const bStarts = normalizeLookup(b.name).startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 8);
  }, [countries, guessedNormalized, searchQuery]);

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (filteredCountries.length > 0) {
      void handleGuess(filteredCountries[0].name);
    } else if (searchQuery.trim()) {
      void handleGuess(searchQuery.trim());
    }
  };

  // Color clicked countries on the map by clue heat
  const entityMarkings = useMemo(() => {
    const markings: Record<string, MapMarkerColor> = {};
    for (const rec of records) {
      const upper = rec.country_name.toUpperCase();
      markings[upper] = heatToMarkerColor(rec.heat);
      if (rec.country_name === 'United States') {
        markings['UNITED STATES OF AMERICA'] = heatToMarkerColor(rec.heat);
      } else if (rec.country_name === 'Czech Republic') {
        markings['CZECHIA'] = heatToMarkerColor(rec.heat);
      } else if (rec.country_name === 'Serbia') {
        markings['REPUBLIC OF SERBIA'] = heatToMarkerColor(rec.heat);
      } else if (rec.country_name === 'Tanzania') {
        markings['UNITED REPUBLIC OF TANZANIA'] = heatToMarkerColor(rec.heat);
      } else if (rec.country_name === 'Bahamas') {
        markings['THE BAHAMAS'] = heatToMarkerColor(rec.heat);
      } else if (rec.country_name === 'East Timor') {
        markings['TIMOR-LESTE'] = heatToMarkerColor(rec.heat);
      }
    }
    return markings;
  }, [records]);

  const mapInteraction = useMemo(
    () => ({
      entityMarkings,
      activeMarkerColor: 'blue' as MapMarkerColor,
      setActiveMarkerColor: () => {},
      // Submitting is triggered via onCountryClick; keep manual click handler as a no-op
      handleEntityMapClick: () => {},
      clearMapMarkings: () => {},
      isGameOver,
    }),
    [entityMarkings, isGameOver],
  );

  const eligibleMapCountries = useMemo(
    () =>
      countries.flatMap((c) => {
        const extra: Array<{ name: string }> = [];
        if (c.name === 'United States') extra.push({ name: 'United States of America' });
        if (c.name === 'Czech Republic') extra.push({ name: 'Czechia' });
        if (c.name === 'Serbia') extra.push({ name: 'Republic of Serbia' });
        if (c.name === 'Tanzania') extra.push({ name: 'United Republic of Tanzania' });
        if (c.name === 'Bahamas') extra.push({ name: 'The Bahamas' });
        if (c.name === 'East Timor') extra.push({ name: 'Timor-Leste' });
        return [{ name: c.name }, ...extra];
      }),
    [countries],
  );

  const latestRecord = records.length > 0 ? records[records.length - 1] : null;
  const clicksUsed = records.length;
  const clicksRemaining = Math.max(0, maxClicks - clicksUsed);
  const showResultModal = isGameOver && Boolean(targetCountry) && !isResultDismissed;

  return (
    <div className="relative flex-1 min-h-0 h-full w-full overflow-hidden bg-app-canvas font-sans select-none">
      {/* 1. Full-Screen Map / 3D Globe */}
      <div className="game-map-layer absolute inset-0 z-0 w-full max-md:!top-[6.25rem]">
        <ControlledMapBox
          key={seed || mode}
          eligibleCountries={eligibleMapCountries}
          correctCountryName={isGameOver ? targetCountry?.name : undefined}
          interaction={mapInteraction}
          onCountryClick={(name) => void handleGuess(name)}
          hideMarkerControls
          className="h-full w-full rounded-none border-0 shadow-none"
        />
      </div>

      {/* 2. Top Floating Status HUD Bar (matches /game) */}
      <div className="game-status-bar pointer-events-none absolute inset-x-0 top-0 z-[1150] w-full md:inset-x-auto md:left-1/2 md:top-3 md:z-[1000] md:w-auto md:-translate-x-1/2 md:px-2 md:max-w-[calc(100vw-2rem)]">
        <div className="pointer-events-auto flex h-11 w-full items-stretch divide-x divide-app-border/15 border-b border-app-border/20 bg-app-surface/95 text-xs text-app-text shadow-sm backdrop-blur-md md:h-9 md:w-auto md:rounded-sm md:border md:border-app-border/25">
          {/* Title */}
          <div className="flex items-center gap-1.5 px-2.5 md:px-3">
            <span className="h-1.5 w-1.5 rounded-full bg-[#2a5942] dark:bg-[#6ebd92] shrink-0" />
            <span className="font-serif text-sm font-semibold tracking-tight text-app-text whitespace-nowrap">
              Atlas Link.
            </span>
          </div>

          {/* Daily / Endless switch */}
          <div role="group" aria-label="Game mode" className="flex items-stretch">
            <button
              type="button"
              onClick={() => void loadSession('daily')}
              className={`px-2 text-[11px] font-semibold transition-colors cursor-pointer sm:px-2.5 ${
                mode === 'daily'
                  ? 'bg-[#2a5942] text-white'
                  : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
              }`}
            >
              Daily
            </button>
            <button
              type="button"
              onClick={() => void loadSession('endless', true)}
              className={`border-l border-app-border/15 px-2 text-[11px] font-semibold transition-colors cursor-pointer sm:px-2.5 ${
                mode === 'endless'
                  ? 'bg-[#2a5942] text-white'
                  : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
              }`}
            >
              Endless
            </button>
          </div>

          {/* Clicks Counter + 10 pips */}
          <div
            className="flex flex-1 items-center justify-center gap-2 px-2.5 font-mono md:flex-none md:px-3"
            aria-label={`Clicks used: ${clicksUsed} of ${maxClicks}`}
          >
            <span className="font-semibold text-app-text">
              {clicksUsed}
              <span className="text-[10px] text-app-text-muted">/{maxClicks}</span>
            </span>
            <div className="hidden items-center gap-1 sm:flex" aria-hidden="true">
              {Array.from({ length: maxClicks }).map((_, idx) => {
                const rec = records[idx];
                const bg = rec
                  ? rec.heat === 'win' || rec.heat === 'border'
                    ? 'bg-[#2a5942]'
                    : rec.heat === 'rare'
                      ? 'bg-[#b88232]'
                      : rec.heat === 'dry'
                        ? 'bg-[#a84436]'
                        : 'bg-[#355c7d]'
                  : 'bg-app-border/25';
                return <span key={idx} className={`h-2 w-2 ${bg}`} />;
              })}
            </div>
          </div>

          {/* Give up / New / Result */}
          {!isGameOver && !loading && (
            <button
              type="button"
              onClick={() => void handleGiveUp()}
              disabled={submitting}
              className="px-2.5 text-[11px] font-medium text-app-text-secondary transition-colors hover:bg-app-surface-muted hover:text-[#a84436] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Give up
            </button>
          )}
          {mode === 'endless' && (
            <button
              type="button"
              onClick={() => void loadSession('endless', true)}
              disabled={loading || submitting}
              title="Start new endless round"
              className="flex items-center gap-1 px-2.5 text-[11px] font-medium text-app-text transition-colors hover:bg-app-surface-muted disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw size={11} aria-hidden="true" />
              <span className="hidden sm:inline">New</span>
            </button>
          )}
          {isGameOver && (
            <button
              type="button"
              onClick={() => setIsResultDismissed(false)}
              className="flex items-center gap-1 bg-[#2a5942]/12 px-2.5 text-[11px] font-semibold text-[#2a5942] dark:text-[#6ebd92] transition-colors hover:bg-[#2a5942]/20 cursor-pointer whitespace-nowrap"
            >
              <Trophy size={12} aria-hidden="true" />
              <span>Result</span>
            </button>
          )}
        </div>
      </div>

      {/* 3. Top Floating Case File Category Strip (8 categories over the map) */}
      <section
        aria-label="Case file clues"
        className="pointer-events-none absolute inset-x-0 top-11 z-[1100] bg-app-canvas/85 px-2 py-1.5 backdrop-blur-sm md:top-14 md:left-1/2 md:right-auto md:w-[min(calc(100vw-2rem),1040px)] md:-translate-x-1/2 md:bg-transparent md:px-0 md:py-0 md:backdrop-blur-none"
      >
        <div className="pointer-events-auto flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:grid md:grid-cols-8 md:gap-1.5 md:overflow-visible">
          {categories.map((slot) => {
            const Icon = CATEGORY_ICONS[slot.id] || Compass;
            const hasClues = slot.clues.length > 0;
            return (
              <div
                key={slot.id}
                data-category-slot={slot.id}
                className={`flex min-w-[104px] shrink-0 flex-col justify-between overflow-hidden rounded-sm border px-2.5 py-1.5 shadow-sm backdrop-blur-md transition-colors md:min-w-0 md:shrink ${slotTopBorderClass(slot.rarity)}`}
              >
                <div className="flex min-w-0 items-center justify-between gap-1">
                  <div className="flex min-w-0 items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.06em] text-app-text-secondary">
                    <Icon size={10} aria-hidden="true" className="shrink-0" />
                    <span className="truncate">{slot.title}</span>
                  </div>
                  {slot.id === 'flag' && slot.locked && (
                    <span
                      title="Only 1 simple flag clue allowed per game"
                      className="flex shrink-0 items-center gap-0.5 border border-[#9a6b2f]/40 bg-[#9a6b2f]/10 px-0.5 text-[8px] font-semibold text-[#8c5d20] dark:text-[#e2b068]"
                    >
                      <Lock size={7} aria-hidden="true" />
                      1/1
                    </span>
                  )}
                </div>
                {hasClues ? (
                  <div className="mt-0.5 flex flex-wrap gap-x-1 gap-y-0.5">
                    {slot.clues.map((clueText) => (
                      <span
                        key={clueText}
                        className="text-[10px] font-semibold leading-tight text-app-text"
                      >
                        {clueText}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="mt-0.5 font-mono text-[10px] text-app-text-muted/60">—</span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Error Toast Banner (floating center) */}
      {error && (
        <div className="pointer-events-auto absolute left-1/2 top-28 z-[1200] flex -translate-x-1/2 items-center gap-3 rounded-sm border border-[#a84436]/45 bg-app-surface/95 px-4 py-2.5 text-xs text-[#9c3b2e] dark:text-[#ea8a7c] shadow-lg backdrop-blur-md">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadSession(mode, true)}
            className="flex items-center gap-1 border border-current px-2 py-1 text-[11px] font-semibold cursor-pointer"
          >
            <RotateCcw size={11} aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {/* 4. Floating Bottom-Left Detective Panel (Case Log + Dropup Search, like /game Notebook) */}
      <div
        className={`pointer-events-none ${
          isPanelOpen
            ? 'fixed inset-x-0 bottom-0 z-[1120] md:absolute md:inset-x-auto md:left-4 md:bottom-4 md:z-[1050] md:w-[23.5rem]'
            : 'fixed inset-x-0 bottom-0 z-[1120] pb-[env(safe-area-inset-bottom)] md:absolute md:inset-x-auto md:left-4 md:bottom-4 md:z-[1050] md:w-auto md:max-w-[calc(100vw-2rem)] md:pb-0'
        }`}
      >
        {!isPanelOpen ? (
          <div className="pointer-events-auto flex items-center gap-2 border-t border-app-border/20 bg-app-surface/95 px-2.5 py-2 shadow-lg backdrop-blur-md md:rounded-sm md:border md:border-app-border/25 md:px-2 md:py-1.5">
            {latestRecord ? (
              <div className="flex min-w-0 flex-1 items-center gap-2">
                {latestRecord.iso2 && (
                  <img
                    src={`https://flagcdn.com/w40/${latestRecord.iso2}.png`}
                    alt=""
                    className="h-4 w-6 shrink-0 border border-app-border/20 object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-app-text">
                      {latestRecord.country_name}
                    </span>
                    <span
                      className={`shrink-0 border px-1 py-0.5 text-[9px] font-semibold uppercase leading-none ${
                        latestRecord.correct
                          ? 'border-[#2a5942]/45 bg-[#2a5942]/15 text-[#2a5942] dark:text-[#6ebd92]'
                          : rarityBadgeClass(latestRecord.clue?.rarity)
                      }`}
                    >
                      {tierBadgeLabel(latestRecord)}
                    </span>
                  </div>
                  <p className="truncate text-[11px] text-app-text-secondary">
                    {latestRecord.correct ? 'Target found!' : latestRecord.clue?.label}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-app-text-secondary">
                <MapPin size={13} className="shrink-0 text-[#2a5942] dark:text-[#6ebd92]" aria-hidden="true" />
                <span className="truncate">Tap a country or search…</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsPanelOpen(true)}
              aria-label="Open Case Log and search"
              className="flex shrink-0 items-center gap-1.5 rounded-sm border border-app-border/25 bg-app-surface-raised px-2.5 py-2 font-mono text-[11px] font-semibold text-app-text hover:bg-app-surface-muted cursor-pointer"
            >
              <Search size={12} className="text-[#2a5942] dark:text-[#6ebd92]" aria-hidden="true" />
              <span>Log</span>
              <span className="text-app-text-muted">
                {clicksUsed}/{maxClicks}
              </span>
              <ChevronUp size={13} className="text-app-text-muted" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div
            onWheel={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto flex max-h-[65vh] flex-col overflow-visible border-t border-app-border/25 bg-app-surface/95 shadow-xl backdrop-blur-md pb-[env(safe-area-inset-bottom)] md:max-h-[46vh] md:rounded-sm md:border md:border-app-border/25 md:pb-0"
          >
            {/* Panel Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-app-border/15 bg-app-surface-raised/80 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-app-text">
                  Case Log ({clicksUsed}/{maxClicks})
                </span>
                <div className="hidden items-center gap-1.5 text-[10px] text-app-text-muted sm:flex" aria-hidden="true">
                  <span className="h-2 w-2 bg-[#2a5942]" title="Border / Match" />
                  <span className="h-2 w-2 bg-[#b88232]" title="Rare (<=12)" />
                  <span className="h-2 w-2 bg-[#355c7d]" title="Medium / Broad" />
                  <span className="h-2 w-2 bg-[#a84436]" title="Compass Fallback" />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPanelOpen(false)}
                aria-label="Hide Case Log"
                className="flex items-center gap-1 rounded-sm px-1.5 py-1 text-[11px] font-medium text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text cursor-pointer"
              >
                <span>Map</span>
                <ChevronDown size={13} aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Clue Stream (latest on top) */}
            <div
              ref={logContainerRef}
              aria-live="polite"
              className="flex-1 min-h-[110px] overflow-y-auto p-2.5 custom-scrollbar overscroll-contain"
            >
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-5 text-xs text-app-text-secondary">
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  Loading today’s Atlas Link…
                </div>
              ) : records.length === 0 ? (
                <div className="px-2 py-4 text-center text-xs leading-relaxed text-app-text-secondary">
                  <p className="font-semibold text-app-text">Every click reveals a new link</p>
                  <p className="mt-1 text-[11px] text-app-text-muted">
                    Tap any country on the globe or search below. Clues run from borders & core facts down to at most 1 simple flag clue, then compass direction.
                  </p>
                </div>
              ) : (
                <ol className="flex flex-col gap-1.5">
                  {[...records].reverse().map((rec, idx) => (
                    <li
                      key={rec.click_number}
                      className={`border px-2.5 py-1.5 transition-colors ${
                        idx === 0
                          ? 'border-app-border/35 bg-app-surface-raised shadow-sm'
                          : 'border-app-border/20 bg-app-surface-raised/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="font-mono text-[10px] font-semibold text-app-text-muted">
                            #{rec.click_number}
                          </span>
                          {rec.iso2 && (
                            <img
                              src={`https://flagcdn.com/w40/${rec.iso2}.png`}
                              alt=""
                              className="h-3.5 w-5 shrink-0 border border-app-border/20 object-cover"
                            />
                          )}
                          <span className="truncate text-xs font-semibold text-app-text">
                            {rec.country_name}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.04em] ${
                            rec.correct
                              ? 'border-[#2a5942]/45 bg-[#2a5942]/15 text-[#2a5942] dark:text-[#6ebd92]'
                              : rarityBadgeClass(rec.clue?.rarity)
                          }`}
                        >
                          {tierBadgeLabel(rec)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-app-text-secondary">
                        {rec.correct
                          ? `Target found in ${rec.click_number} of ${maxClicks} clicks!`
                          : rec.clue?.label}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {/* Bottom Docked Search Input (Dropup!) or Game Over Footer */}
            {!isGameOver ? (
              <div ref={searchContainerRef} className="relative shrink-0 border-t border-app-border/15 bg-app-surface-raised/70 p-2">
                {searchOpen && filteredCountries.length > 0 && (
                  <ul
                    role="listbox"
                    aria-label="Matching countries"
                    className="absolute bottom-full left-2 right-2 z-[1250] mb-1 max-h-52 overflow-y-auto rounded-sm border border-app-border/35 bg-app-surface shadow-xl"
                  >
                    {filteredCountries.map((country) => (
                      <li key={country.name} role="option" aria-selected={false}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            void handleGuess(country.name);
                          }}
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-app-text transition-colors hover:bg-app-surface-muted cursor-pointer"
                        >
                          {country.iso2 && (
                            <img
                              src={`https://flagcdn.com/w40/${country.iso2}.png`}
                              alt=""
                              className="h-3.5 w-5 border border-app-border/20 object-cover"
                            />
                          )}
                          <span>{country.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <form onSubmit={handleSearchSubmit} className="flex">
                  <div className="relative flex-1">
                    <Search
                      size={13}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-app-text-muted"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onFocus={() => setSearchOpen(true)}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setSearchOpen(true);
                      }}
                      disabled={isGameOver || loading || submitting}
                      placeholder={`Search country (${clicksRemaining} left)…`}
                      aria-label="Search country to check"
                      autoComplete="off"
                      className="h-9 w-full border border-app-border/30 bg-app-surface pl-8 pr-2 text-xs text-app-text placeholder:text-app-text-muted focus:border-[#2a5942] focus:outline-none disabled:opacity-60"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isGameOver || loading || submitting || !searchQuery.trim()}
                    className="flex h-9 items-center gap-1 border border-l-0 border-app-border/30 bg-[#2a5942] px-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-white transition-colors hover:bg-[#224836] disabled:bg-app-surface-muted disabled:text-app-text-muted cursor-pointer"
                  >
                    {submitting ? <Loader2 size={12} className="animate-spin" /> : 'Check'}
                  </button>
                </form>
              </div>
            ) : (
              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-app-border/15 bg-app-surface-raised px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <Trophy
                    size={15}
                    className={won ? 'shrink-0 text-[#2a5942] dark:text-[#6ebd92]' : 'shrink-0 text-[#a84436] dark:text-[#ea8a7c]'}
                    aria-hidden="true"
                  />
                  <span className="truncate font-mono text-xs font-semibold text-app-text">
                    {won ? `Solved · +${points} pts` : `Target: ${targetCountry?.name || '—'}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsResultDismissed(false)}
                  className="shrink-0 rounded-sm bg-[#2a5942] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-white hover:bg-[#224836] cursor-pointer"
                >
                  View Result
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 5. Dismissible Game-Over Dossier Modal */}
      {showResultModal && targetCountry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Atlas Link round result"
          className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setIsResultDismissed(true)}
        >
          <div
            className="w-full max-w-lg rounded-sm border border-app-border/35 bg-app-surface p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                {targetCountry.iso2 && (
                  <img
                    src={`https://flagcdn.com/w80/${targetCountry.iso2}.png`}
                    alt={`Flag of ${targetCountry.name}`}
                    className="mt-0.5 h-11 w-16 border border-app-border/30 object-cover"
                  />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Trophy
                      size={16}
                      aria-hidden="true"
                      className={won ? 'text-[#2a5942] dark:text-[#6ebd92]' : 'text-[#a84436] dark:text-[#ea8a7c]'}
                    />
                    <h2 className="font-serif text-xl font-semibold text-app-text">
                      {won
                        ? `Solved in ${clicksUsed}/${maxClicks}: ${targetCountry.name}`
                        : `Target was ${targetCountry.name}`}
                    </h2>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    {targetCountry.official_name &&
                      targetCountry.official_name !== targetCountry.name && (
                        <p className="text-xs text-app-text-secondary">{targetCountry.official_name}</p>
                      )}
                    {won && (
                      <span className="border border-[#2a5942]/40 bg-[#2a5942]/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#2a5942] dark:text-[#6ebd92]">
                        +{points} pts
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsResultDismissed(true)}
                aria-label="Close result card"
                className="p-1 text-app-text-muted hover:bg-app-surface-muted hover:text-app-text cursor-pointer"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {records.length > 0 && (
              <div className="mt-3 flex items-center gap-2 border-y border-app-border/15 py-2 font-mono text-xs text-app-text-secondary">
                <span>Trail:</span>
                <span className="tracking-wider">{records.map((r) => heatToEmoji(r.heat)).join('')}</span>
              </div>
            )}

            {Object.keys(targetCountry.summary_facts).length > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {Object.entries(targetCountry.summary_facts).map(([section, values]) => (
                  <div key={section} className="border border-app-border/20 bg-app-surface-raised/60 px-2.5 py-2">
                    <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-app-text-muted">
                      {section}
                    </div>
                    <div className="mt-0.5 text-xs text-app-text">{values.join(', ')}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsResultDismissed(true)}
                className="border border-app-border/35 bg-app-surface px-3 py-2 text-xs font-semibold text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text cursor-pointer"
              >
                View Map
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                className="flex items-center gap-1.5 border border-app-border/35 bg-app-surface px-3 py-2 text-xs font-semibold text-app-text hover:bg-app-surface-muted cursor-pointer"
              >
                <Copy size={13} aria-hidden="true" />
                Share
              </button>
              <button
                type="button"
                onClick={() => void loadSession('endless', true)}
                className="flex items-center gap-1.5 bg-[#2a5942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#224836] cursor-pointer"
              >
                <RefreshCw size={13} aria-hidden="true" />
                Play Endless
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
