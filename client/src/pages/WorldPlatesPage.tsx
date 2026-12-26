import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  BookOpen,
  Check,
  X,
  HelpCircle,
  Lightbulb,
  Share2,
  RefreshCw,
  Globe,
  Grid2x2,
  Trophy,
  Flame,
  EyeOff,
  ArrowRight,
  Search,
  MapPin,
  Hash,
  Car,
  Lock,
} from 'lucide-react';
import LicensePlateTemplate from '../components/LicensePlateTemplate';
import {
  WORLD_PLATES_BY_CODE,
  WORLD_PLATES_CATALOG,
  type WorldPlateCountry,
} from '../lib/worldPlatesCatalog';
import { WORLD_PLATES_GEO_META, getPlateRegion } from '../lib/worldPlatesHints';
import { getPlateFontInfo } from '../lib/worldPlatesFonts';
import {
  WORLD_PLATES_MAX_GUESSES,
  buildPlateShareText,
  getDailyPlateCountry,
  loadDailyPlateState,
  loadPlateStats,
  makePlateGuessRecord,
  pickEndlessPlateCountry,
  saveDailyPlateState,
  savePlateStats,
  searchPlateCountries,
  utcDateKey,
  type PlateGuessRecord,
  type PlateMode,
  type PlateStats,
} from '../lib/worldPlatesGame';

const GUIDE_KEY = 'world_plates_guide_seen';

export default function WorldPlatesPage() {
  const todayKey = useMemo(() => utcDateKey(), []);
  const dailyCountry = useMemo(() => getDailyPlateCountry(todayKey), [todayKey]);

  const [mode, setMode] = useState<PlateMode>('daily');
  const [stats, setStats] = useState<PlateStats>(() => loadPlateStats());

  // Daily state
  const [dailyState, setDailyState] = useState(() => {
    const saved = loadDailyPlateState(todayKey);
    if (saved && WORLD_PLATES_BY_CODE[saved.targetCode]) return saved;
    return {
      date: todayKey,
      targetCode: dailyCountry.code,
      guesses: [] as PlateGuessRecord[],
      hintsUsed: 0,
      isGameOver: false,
      won: false,
    };
  });

  // Endless state
  const seenEndlessRef = useRef<Set<string>>(new Set());
  const [endlessTarget, setEndlessTarget] = useState<WorldPlateCountry>(() =>
    pickEndlessPlateCountry(new Set()),
  );
  useEffect(() => {
    seenEndlessRef.current.add(endlessTarget.code);
  }, [endlessTarget.code]);

  const [endlessGuesses, setEndlessGuesses] = useState<PlateGuessRecord[]>([]);
  const [endlessHintsUsed, setEndlessHintsUsed] = useState(0);
  const [endlessGameOver, setEndlessGameOver] = useState(false);
  const [endlessWon, setEndlessWon] = useState(false);

  // Input / UI state
  const [query, setQuery] = useState('');
  const [selectedCountry, setSelectedCountry] = useState<WorldPlateCountry | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const [showGuide, setShowGuide] = useState(() => {
    try {
      return localStorage.getItem(GUIDE_KEY) !== 'true';
    } catch {
      return false;
    }
  });

  const [endlessRound, setEndlessRound] = useState(0);
  const [mxVariantOffset, setMxVariantOffset] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const target = mode === 'daily' ? dailyCountry : endlessTarget;
  const targetRegion = getPlateRegion(target);
  const targetMeta = WORLD_PLATES_GEO_META[target.code];
  const targetFontInfo = getPlateFontInfo(target.code, target.rear.fontStyle ?? target.front.fontStyle ?? 'din');
  const mxBaseSeed = useMemo(() => {
    const key = mode === 'daily' ? todayKey : `${target.code}-${endlessRound}`;
    let h = 0;
    for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0;
    return h % 6;
  }, [mode, todayKey, target.code, endlessRound]);
  const mxVariant = (mxBaseSeed + mxVariantOffset) % 6;
  const guesses = mode === 'daily' ? dailyState.guesses : endlessGuesses;
  const hintsUsed = mode === 'daily' ? dailyState.hintsUsed : endlessHintsUsed;
  const isGameOver = mode === 'daily' ? dailyState.isGameOver : endlessGameOver;
  const won = mode === 'daily' ? dailyState.won : endlessWon;

  const guessedCodes = useMemo(() => new Set(guesses.map((g) => g.code)), [guesses]);
  const suggestions = useMemo(
    () => searchPlateCountries(query, guessedCodes, 8),
    [query, guessedCodes],
  );

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const persistStats = (next: PlateStats) => {
    setStats(next);
    savePlateStats(next);
  };

  const closeGuide = () => {
    setShowGuide(false);
    try {
      localStorage.setItem(GUIDE_KEY, 'true');
    } catch {
      // ignore
    }
  };

  const switchMode = (nextMode: PlateMode) => {
    setMode(nextMode);
    setQuery('');
    setSelectedCountry(null);
    setShowDropdown(false);
    setCopied(false);
  };

  const startNextEndless = () => {
    const next = pickEndlessPlateCountry(seenEndlessRef.current);
    if (seenEndlessRef.current.size >= WORLD_PLATES_CATALOG.length - 1) {
      seenEndlessRef.current.clear();
    }
    seenEndlessRef.current.add(next.code);
    setEndlessTarget(next);
    setEndlessRound((r) => r + 1);
    setEndlessGuesses([]);
    setEndlessHintsUsed(0);
    setEndlessGameOver(false);
    setEndlessWon(false);
    setQuery('');
    setSelectedCountry(null);
    setShowDropdown(false);
    setCopied(false);
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  const revealNextHint = () => {
    if (isGameOver || hintsUsed >= 3) return;
    if (mode === 'daily') {
      const updated = { ...dailyState, hintsUsed: dailyState.hintsUsed + 1 };
      setDailyState(updated);
      saveDailyPlateState(updated);
    } else {
      setEndlessHintsUsed((h) => Math.min(3, h + 1));
    }
  };

  const submitGuess = (chosen?: WorldPlateCountry) => {
    if (isGameOver) return;
    const country = chosen ?? selectedCountry ?? (suggestions.length > 0 ? suggestions[highlightedIndex] ?? suggestions[0] : null);
    if (!country) {
      toast.error('Select a country or territory from the list.');
      return;
    }
    if (guessedCodes.has(country.code)) {
      toast.error(`You already guessed ${country.name}.`);
      return;
    }

    const record = makePlateGuessRecord(country, target);
    const correct = record.correct;
    const nextGuesses = [...guesses, record];
    const finished = correct || nextGuesses.length >= WORLD_PLATES_MAX_GUESSES;

    if (mode === 'daily') {
      const updated = {
        ...dailyState,
        guesses: nextGuesses,
        isGameOver: finished,
        won: correct,
      };
      setDailyState(updated);
      saveDailyPlateState(updated);

      if (finished && stats.lastDailyDate !== todayKey) {
        const yesterday = utcDateKey(new Date(Date.now() - 86400000));
        const nextStreak = correct ? (stats.lastDailyDate === yesterday ? stats.dailyStreak + 1 : 1) : 0;
        persistStats({
          ...stats,
          dailyPlayed: stats.dailyPlayed + 1,
          dailyWon: stats.dailyWon + (correct ? 1 : 0),
          dailyStreak: nextStreak,
          dailyMaxStreak: Math.max(stats.dailyMaxStreak, nextStreak),
          lastDailyDate: todayKey,
        });
      }
    } else {
      setEndlessGuesses(nextGuesses);
      setEndlessGameOver(finished);
      setEndlessWon(correct);
      if (finished) {
        const nextStreak = correct ? stats.endlessStreak + 1 : 0;
        persistStats({
          ...stats,
          endlessSolved: stats.endlessSolved + (correct ? 1 : 0),
          endlessStreak: nextStreak,
          endlessMaxStreak: Math.max(stats.endlessMaxStreak, nextStreak),
        });
      }
    }

    setQuery('');
    setSelectedCountry(null);
    setShowDropdown(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setShowDropdown(true);
      setHighlightedIndex((i) => Math.min(suggestions.length - 1, i + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((i) => Math.max(0, i - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      submitGuess();
    } else if (event.key === 'Escape') {
      setShowDropdown(false);
    }
  };

  const handleShare = async () => {
    const text = buildPlateShareText(mode, todayKey, won, guesses, hintsUsed);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success('Result copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy result.');
    }
  };

  const maxWidthMm = Math.max(target.front.widthMm, target.rear.widthMm);
  const continentUnlocked = !isGameOver && !won && guesses.length >= 2;
  const reversedGuesses = useMemo(
    () => guesses.map((guess, idx) => ({ guess, number: idx + 1 })).reverse(),
    [guesses],
  );
  const hintItems = [
    {
      key: 'subregion',
      label: 'Subregion',
      Icon: MapPin,
      value: targetMeta?.subregion ?? targetRegion,
      pills: null as string[] | null,
    },
    {
      key: 'clue',
      label: 'Plate System Clue',
      Icon: Hash,
      value: targetMeta?.plateTrivia ?? target.hintClue,
      pills: null as string[] | null,
    },
    {
      key: 'traffic',
      label: targetMeta?.isTerritory ? 'Traffic & City' : 'Traffic & Capital',
      Icon: Car,
      value: targetMeta
        ? `Drives on the ${targetMeta.drivingSide} · ${targetMeta.isTerritory ? 'Main city' : 'Capital'} starts with "${targetMeta.capitalInitial}"`
        : targetRegion,
      pills: targetMeta
        ? [
            `Drives ${targetMeta.drivingSide}`,
            `${targetMeta.isTerritory ? 'City' : 'Capital'}: ${targetMeta.capitalInitial}…`,
          ]
        : null,
    },
  ];

  return (
    <div className="mx-auto w-full max-w-4xl px-3 py-5 sm:px-6 sm:py-8">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-app-border/40 pb-4">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-app-accent">
            <Globe size={13} aria-hidden="true" />
            <span>{WORLD_PLATES_CATALOG.length} Countries & Territories</span>
          </div>
          <h1 className="mt-1 font-serif text-2xl sm:text-3xl font-bold tracking-tight text-app-text">
            World License Plates
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-app-text-secondary">
            Country IDs, flags, and seals are masked. Guess from the template alone.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          <Link
            to="/world-plates/atlas"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-sm border border-app-border/60 bg-app-surface px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-app-text-secondary hover:border-app-accent/50 hover:text-app-accent transition-colors"
          >
            <BookOpen size={13} />
            All Plates
          </Link>
          <Link
            to="/world-plates/quiz"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-sm border border-app-border/60 bg-app-surface px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-app-text-secondary hover:border-app-accent/50 hover:text-app-accent transition-colors"
          >
            <Grid2x2 size={13} />
            Quiz All {WORLD_PLATES_CATALOG.length}
          </Link>
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-sm border border-app-border/60 bg-app-surface px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-app-text-secondary hover:bg-app-surface-muted transition-colors cursor-pointer"
          >
            <HelpCircle size={13} />
            How to play
          </button>
        </div>
      </div>

      {/* Mode & Stats Bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex rounded-sm border border-app-border/60 bg-app-surface-muted p-0.5" role="tablist" aria-label="Game mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'daily'}
            onClick={() => switchMode('daily')}
            className={`min-h-9 rounded-sm px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
              mode === 'daily' ? 'bg-app-accent text-white shadow-xs' : 'text-app-text-secondary hover:text-app-text'
            }`}
          >
            Daily
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'endless'}
            onClick={() => switchMode('endless')}
            className={`min-h-9 rounded-sm px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
              mode === 'endless' ? 'bg-app-accent text-white shadow-xs' : 'text-app-text-secondary hover:text-app-text'
            }`}
          >
            Endless
          </button>
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] text-app-text-secondary">
          <span className="inline-flex items-center gap-1 rounded-sm border border-app-border/50 bg-app-surface px-2.5 py-1.5">
            <Flame size={12} className="text-amber-600" aria-hidden="true" />
            <span className="tabular-nums font-semibold text-app-text">
              {mode === 'daily' ? stats.dailyStreak : stats.endlessStreak}
            </span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-sm border border-app-border/50 bg-app-surface px-2.5 py-1.5">
            <Trophy size={12} className="text-app-accent" aria-hidden="true" />
            <span className="tabular-nums font-semibold text-app-text">
              {mode === 'daily' ? stats.dailyMaxStreak : stats.endlessMaxStreak}
            </span>
            <span className="hidden sm:inline text-app-text-muted">best</span>
          </span>
        </div>
      </div>

      {/* Main Plate Showcase Card */}
      <section className="mt-4 rounded-sm border border-app-border/70 bg-app-surface-raised p-3 sm:p-4 shadow-sm">
        <div className="rounded-sm border border-[#4e5761] bg-[#646e78] px-4 py-5 sm:px-6 sm:py-6 shadow-inner">
          <div className="flex flex-col items-center gap-5 md:flex-row md:items-center md:justify-center md:gap-6">
            <LicensePlateTemplate
              template={target.front}
              sideLabel="Front"
              countryCode={target.code}
              maxWidthMm={maxWidthMm}
              revealed={isGameOver}
              revealedCountryId={target.revealedCountryId}
              sampleFormat={target.sampleFormat}
              mxVariant={mxVariant}
            />
            <div className="hidden md:block h-24 w-px bg-white/20 shrink-0" aria-hidden="true" />
            <LicensePlateTemplate
              template={target.rear}
              sideLabel="Rear"
              countryCode={target.code}
              maxWidthMm={maxWidthMm}
              revealed={isGameOver}
              revealedCountryId={target.revealedCountryId}
              sampleFormat={target.sampleFormat}
              mxVariant={mxVariant}
            />
          </div>
        </div>

        {/* Masking Legend */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-1 min-h-[28px] font-mono text-[10px] uppercase tracking-[0.12em] text-app-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <EyeOff size={12} aria-hidden="true" />
            <span>Hatched = masked ID, flag, or seal</span>
          </span>
          <span className="tabular-nums text-app-text-secondary">
            {isGameOver ? `Solved: ${won ? `${guesses.length}/${WORLD_PLATES_MAX_GUESSES}` : `X/${WORLD_PLATES_MAX_GUESSES}`}` : `Guesses: ${guesses.length}/${WORLD_PLATES_MAX_GUESSES}`}
          </span>
          {target.code === 'MX' && (
            <button
              type="button"
              onClick={() => setMxVariantOffset((n) => (n + 1) % 6)}
              className="inline-flex items-center rounded-sm border border-app-border/60 bg-app-surface px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-app-text-secondary hover:text-app-text cursor-pointer"
            >
              State theme {mxVariant + 1}/6
            </button>
          )}
          <span
            data-testid="font-status-badge"
            title={
              targetFontInfo.status === 'exact'
                ? 'Open-source recreation matching the official typeface.'
                : 'Official plate font is restricted; closest open-source approximation shown.'
            }
            className={`inline-flex items-center rounded-sm border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${
              targetFontInfo.status === 'exact'
                ? 'border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                : 'border-app-border/60 bg-app-surface text-app-text-secondary'
            }`}
          >
            {targetFontInfo.status === 'exact' ? 'Font: Exact' : 'Font: Approx.'}
          </span>
          {continentUnlocked && (
            <span
              data-testid="continent-bonus"
              className="inline-flex items-center gap-1 rounded-sm border border-app-accent/35 bg-app-accent/10 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-app-accent"
            >
              <Globe size={11} aria-hidden="true" />
              Continent: {targetRegion}
            </span>
          )}
        </div>
      </section>

      {/* Post-Round Result Reveal Banner */}
      {isGameOver && (
        <section
          aria-live="polite"
          className={`mt-4 rounded-sm border p-4 sm:p-5 ${
            won
              ? 'border-emerald-600/40 bg-emerald-500/10'
              : 'border-rose-600/40 bg-rose-500/10'
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                {won ? (
                  <Check size={18} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
                ) : (
                  <X size={18} className="text-rose-700 dark:text-rose-400 shrink-0" />
                )}
                <h2 className="font-serif text-xl font-bold text-app-text">
                  {won ? `Correct: ${target.name}` : target.name}
                </h2>
                <span className="rounded-sm border border-app-border/50 bg-app-surface px-2 py-0.5 font-mono text-[11px] font-bold text-app-text">
                  {target.revealedCountryId}
                </span>
              </div>
              <p className="mt-1.5 text-sm text-app-text-secondary">{target.plateNote}</p>
              <p className="mt-1 font-mono text-[11px] text-app-text-muted">
                {targetRegion} · Format: <span className="text-app-text font-semibold">{target.sampleFormat}</span>
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-app-text-muted">
                Typeface: <span className="text-app-text-secondary font-semibold">{targetFontInfo.officialName}</span>{' '}
                ({targetFontInfo.status === 'exact' ? `exact via ${targetFontInfo.renderedWith}` : `approx. via ${targetFontInfo.renderedWith}`})
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleShare()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-sm border border-app-border/60 bg-app-surface px-3.5 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-app-text hover:bg-app-surface-muted transition-colors cursor-pointer"
              >
                {copied ? <Check size={14} /> : <Share2 size={14} />}
                {copied ? 'Copied' : 'Share'}
              </button>
              {mode === 'endless' ? (
                <button
                  type="button"
                  onClick={startNextEndless}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-sm bg-app-accent px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-wider text-white hover:bg-app-accent-hover transition-colors cursor-pointer"
                >
                  <RefreshCw size={14} />
                  Next plate
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('endless')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-sm bg-app-accent px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-wider text-white hover:bg-app-accent-hover transition-colors cursor-pointer"
                >
                  Play Endless
                  <ArrowRight size={14} />
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Input + Hints Area */}
      <div className="mt-4 grid gap-4 md:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          {!isGameOver && (
            <div ref={dropdownRef} className="relative flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted" aria-hidden="true" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onFocus={() => {
                    if (query.trim().length > 0) setShowDropdown(true);
                  }}
                  onClick={() => setShowDropdown(true)}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setSelectedCountry(null);
                    setHighlightedIndex(0);
                    setShowDropdown(true);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder="Type a country or territory…"
                  aria-label="Guess the country or territory"
                  autoComplete="off"
                  spellCheck={false}
                  className="min-h-11 w-full rounded-sm border border-app-border/70 bg-app-surface pl-9 pr-3 py-2 text-base sm:text-sm text-app-text placeholder:text-app-text-muted focus:border-app-focus focus:outline-none focus:ring-1 focus:ring-app-focus/40"
                />
                {showDropdown && suggestions.length > 0 && (
                  <ul
                    role="listbox"
                    aria-label="Country suggestions"
                    className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-sm border border-app-border/70 bg-app-surface-raised shadow-xl divide-y divide-app-border/20"
                  >
                    {suggestions.map((country, idx) => (
                      <li key={country.code}>
                        <button
                          type="button"
                          onMouseDown={(event) => {
                            event.preventDefault();
                            setSelectedCountry(country);
                            setQuery(country.name);
                            submitGuess(country);
                          }}
                          className={`flex min-h-10 w-full items-center justify-between px-3 py-2 text-left text-sm cursor-pointer transition-colors ${
                            idx === highlightedIndex
                              ? 'bg-app-accent/12 text-app-text font-semibold'
                              : 'text-app-text hover:bg-app-surface-muted'
                          }`}
                        >
                          <span>{country.name}</span>
                          <span className="font-mono text-[10px] uppercase tracking-wider text-app-text-muted">
                            {getPlateRegion(country)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                type="button"
                onClick={() => submitGuess()}
                className="min-h-11 shrink-0 rounded-sm bg-app-accent px-5 py-2 font-mono text-xs font-bold uppercase tracking-wider text-white hover:bg-app-accent-hover transition-colors cursor-pointer"
              >
                Guess
              </button>
            </div>
          )}

          {/* Guess History (latest first) */}
          <div className="space-y-1.5">
            {reversedGuesses.map(({ guess, number }) => (
              <div
                key={guess.code}
                className={`flex items-center justify-between rounded-sm border px-3 py-2.5 text-sm ${
                  guess.correct
                    ? 'border-emerald-600/40 bg-emerald-500/10'
                    : guess.sameRegion
                    ? 'border-amber-600/40 bg-amber-500/10'
                    : 'border-app-border/50 bg-app-surface'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono text-[11px] text-app-text-muted tabular-nums">#{number}</span>
                  <span className="truncate font-medium text-app-text">{guess.name}</span>
                </div>
                <span className="flex items-center gap-1.5 shrink-0 font-mono text-[10px] uppercase tracking-wider">
                  {guess.correct ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold">
                      <Check size={13} /> Match
                    </span>
                  ) : guess.sameRegion ? (
                    <span className="text-amber-800 dark:text-amber-300 font-semibold">
                      {guess.region} ✓
                    </span>
                  ) : (
                    <span className="text-app-text-muted">
                      {guess.region}
                    </span>
                  )}
                </span>
              </div>
            ))}
            {guesses.length === 0 && !isGameOver && (
              <p className="rounded-sm border border-dashed border-app-border/50 px-3 py-4 text-center text-xs text-app-text-muted">
                {WORLD_PLATES_MAX_GUESSES} guesses. Continent unlocks after 2 misses.
              </p>
            )}
          </div>
        </div>

        {/* Progressive Hints Card */}
        <aside className="rounded-sm border border-app-border/70 bg-app-surface-raised p-4 shadow-xs space-y-3 h-fit">
          <div className="flex items-center justify-between gap-2 border-b border-app-border/35 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-sm bg-amber-500/15 text-amber-700 dark:text-amber-400">
                <Lightbulb size={13} aria-hidden="true" />
              </span>
              <div>
                <span className="block font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-app-text">
                  Hints
                </span>
                <div className="mt-0.5 flex items-center gap-1" aria-label={`${hintsUsed} of 3 hints revealed`}>
                  {[0, 1, 2].map((step) => {
                    const active = isGameOver || step < hintsUsed;
                    return (
                      <span
                        key={step}
                        className={`h-1 w-4 rounded-full transition-colors ${
                          active ? 'bg-amber-500' : 'bg-app-border/50'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
            {!isGameOver && hintsUsed < 3 && (
              <button
                type="button"
                onClick={revealNextHint}
                className="rounded-sm border border-amber-600/35 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 cursor-pointer transition-colors"
              >
                Reveal {hintsUsed + 1}/3
              </button>
            )}
          </div>

          <div className="space-y-2">
            {hintItems.map((item, idx) => {
              const unlocked = isGameOver || idx < hintsUsed;
              const isNext = !isGameOver && idx === hintsUsed;
              const HintIcon = item.Icon;
              const cardContent = (
                <>
                  <span
                    className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border transition-colors ${
                      unlocked
                        ? 'border-amber-600/35 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                        : isNext
                        ? 'border-dashed border-app-border bg-app-surface text-app-text-secondary'
                        : 'border-app-border/40 bg-app-surface-muted text-app-text-muted'
                    }`}
                  >
                    {unlocked ? <HintIcon size={12} aria-hidden="true" /> : <Lock size={11} aria-hidden="true" />}
                  </span>
                  <div className="min-w-0 flex-1 text-left">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-app-text-muted whitespace-nowrap">
                        {idx + 1}. {item.label}
                      </span>
                      {!unlocked && (
                        <span className={`font-mono text-[9px] uppercase tracking-wider whitespace-nowrap shrink-0 ${isNext ? 'font-bold text-amber-800 dark:text-amber-300' : 'text-app-text-muted'}`}>
                          {isNext ? 'Reveal' : 'Locked'}
                        </span>
                      )}
                    </div>
                    {unlocked ? (
                      item.pills ? (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {item.pills.map((pill) => (
                            <span
                              key={pill}
                              className="inline-flex items-center rounded-sm border border-app-border/60 bg-app-surface-raised px-2 py-0.5 font-mono text-[11px] font-semibold text-app-text"
                            >
                              {pill}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-0.5 text-xs leading-relaxed text-app-text">
                          {item.value}
                        </p>
                      )
                    ) : (
                      <div className="mt-1.5 h-2.5 w-3/4 rounded-full bg-app-border/30" aria-hidden="true" />
                    )}
                  </div>
                </>
              );

              return isNext ? (
                <button
                  key={item.key}
                  type="button"
                  onClick={revealNextHint}
                  className="flex w-full items-start gap-2.5 rounded-sm border border-dashed border-amber-600/40 bg-app-surface px-3 py-2.5 hover:border-amber-600/70 hover:bg-amber-500/5 transition-colors cursor-pointer"
                >
                  {cardContent}
                </button>
              ) : (
                <div
                  key={item.key}
                  className={`flex items-start gap-2.5 rounded-sm border px-3 py-2.5 transition-colors ${
                    unlocked
                      ? 'border-amber-600/25 bg-amber-500/5'
                      : 'border-app-border/40 bg-app-surface/60 opacity-75'
                  }`}
                >
                  {cardContent}
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      {/* Guide Modal */}
      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="world-plates-guide-title"
          onClick={closeGuide}
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-sm border border-app-border bg-app-surface-raised p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <h2 id="world-plates-guide-title" className="font-serif text-xl font-bold text-app-text">
                How to play World License Plates
              </h2>
              <button
                type="button"
                onClick={closeGuide}
                aria-label="Close instructions"
                className="p-1 text-app-text-secondary hover:text-app-text cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <ul className="space-y-2 text-sm text-app-text-secondary list-disc pl-5">
              <li>Front and rear templates are shown to relative scale.</li>
              <li>Country IDs, flags, seals, and names are masked with hatched boxes.</li>
              <li>Sample letters like <code className="font-mono text-xs">AB 123</code> show layout and font only.</li>
              <li>Includes countries and territories with distinct plates (such as Hong Kong and Taiwan).</li>
              <li>You get <strong className="text-app-text">5 guesses</strong>, a free continent reveal after 2 misses, and 3 optional hints.</li>
            </ul>
            <button
              type="button"
              onClick={closeGuide}
              className="w-full min-h-10 rounded-sm bg-app-accent px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-white hover:bg-app-accent-hover cursor-pointer"
            >
              Start playing
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
