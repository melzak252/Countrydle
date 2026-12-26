import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Check,
  Flag,
  Globe,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Trophy,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import LicensePlateTemplate from '../components/LicensePlateTemplate';
import { WORLD_PLATES_CATALOG, type WorldPlateCountry } from '../lib/worldPlatesCatalog';
import { getPlateRegion } from '../lib/worldPlatesHints';
import { normalizeCountrySearch } from '../lib/worldPlatesGame';

type RegionName = 'Europe' | 'North America' | 'South America' | 'Asia' | 'Africa' | 'Oceania';
type SideMode = 'both' | 'front' | 'rear';
type OrderMode = 'region' | 'shuffled';

const REGION_ORDER: RegionName[] = [
  'Europe',
  'North America',
  'South America',
  'Asia',
  'Africa',
  'Oceania',
];

const QUIZ_BEST_KEY = 'world_plates_quiz_best_v1';

interface QuizBestRecord {
  bestCount: number;
  bestTimeSeconds: number | null;
}

function loadQuizBest(): QuizBestRecord {
  try {
    const raw = localStorage.getItem(QUIZ_BEST_KEY);
    if (!raw) return { bestCount: 0, bestTimeSeconds: null };
    return { bestCount: 0, bestTimeSeconds: null, ...(JSON.parse(raw) as Partial<QuizBestRecord>) };
  } catch {
    return { bestCount: 0, bestTimeSeconds: null };
  }
}

function saveQuizBest(record: QuizBestRecord): void {
  try {
    localStorage.setItem(QUIZ_BEST_KEY, JSON.stringify(record));
  } catch {
    // ignore storage quota errors
  }
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function seededShuffle<T>(items: T[], seed: number): T[] {
  const copy = [...items];
  let s = (seed + 1) * 2654435761 >>> 0;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const ACCEPTED_FORMS_BY_CODE = new Map<string, string[]>();
const NAME_TO_CODES = new Map<string, string[]>();

for (const country of WORLD_PLATES_CATALOG) {
  const forms = new Set<string>();
  for (const raw of [country.name, ...(country.aliases ?? [])]) {
    const clean = normalizeCountrySearch(raw).replace(/[-./]/g, ' ').replace(/\s+/g, ' ').trim();
    if (clean) forms.add(clean);
  }
  // Common everyday shorthands that match cleanly without colliding
  const extraAliases: Record<string, string[]> = {
    US: ['us', 'usa', 'america', 'united states of america'],
    GB: ['uk', 'britain', 'great britain'],
    AE: ['uae'],
    KR: ['korea', 'south korea', 'republic of korea'],
    CZ: ['czech republic', 'czechia'],
    NL: ['holland'],
    MK: ['macedonia', 'north macedonia'],
    BA: ['bosnia', 'bosnia and herzegovina'],
    RU: ['russian federation'],
    HK: ['hong kong'],
    TW: ['republic of china'],
  };
  for (const alias of extraAliases[country.code] ?? []) {
    forms.add(normalizeCountrySearch(alias));
  }
  const list = Array.from(forms);
  ACCEPTED_FORMS_BY_CODE.set(country.code, list);
  for (const form of list) {
    NAME_TO_CODES.set(form, [...(NAME_TO_CODES.get(form) ?? []), country.code]);
  }
}

function cleanQuizInput(raw: string): string {
  return normalizeCountrySearch(raw).replace(/[-./]/g, ' ').replace(/\s+/g, ' ').trim();
}

interface PlateQuizCardProps {
  country: WorldPlateCountry;
  isGuessed: boolean;
  isRevealedMissed: boolean;
  isTargeted: boolean;
  sideMode: SideMode;
  mxVariant: number;
  onSelect: (code: string) => void;
  onInspect: (code: string, trigger: HTMLElement) => void;
  setRef: (code: string, el: HTMLButtonElement | null) => void;
}

const PlateQuizCard = React.memo(function PlateQuizCard({
  country,
  isGuessed,
  isRevealedMissed,
  isTargeted,
  sideMode,
  mxVariant,
  onSelect,
  onInspect,
  setRef,
}: PlateQuizCardProps) {
  const revealed = isGuessed || isRevealedMissed;
  const maxWidthMm = Math.max(country.front.widthMm, country.rear.widthMm, 520);

  return (
    <div
      className="group flex flex-col select-none"
      style={{ contentVisibility: 'auto', containIntrinsicSize: '230px' }}
    >
      {/* Click plate area for fullscreen inspection */}
      <div
        role="button"
        tabIndex={0}
        onClick={(e) => onInspect(country.code, e.currentTarget)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onInspect(country.code, e.currentTarget);
          }
        }}
        aria-label={revealed ? `Inspect ${country.name} plate` : 'Inspect masked plate fullscreen'}
        className="relative flex flex-col items-center justify-center gap-2 rounded-t-sm border border-[#4e5761] bg-[#646e78] px-2.5 py-3 cursor-zoom-in"
      >
        {(sideMode === 'both' || sideMode === 'front') && (
          <LicensePlateTemplate
            template={country.front}
            sideLabel="Front"
            countryCode={country.code}
            maxWidthMm={maxWidthMm}
            revealed={revealed}
            revealedCountryId={country.revealedCountryId}
            sampleFormat={country.sampleFormat}
            mxVariant={mxVariant}
          />
        )}
        {(sideMode === 'both' || sideMode === 'rear') && (
          <LicensePlateTemplate
            template={country.rear}
            sideLabel="Rear"
            countryCode={country.code}
            maxWidthMm={maxWidthMm}
            revealed={revealed}
            revealedCountryId={country.revealedCountryId}
            sampleFormat={country.sampleFormat}
            mxVariant={mxVariant}
          />
        )}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-sm bg-black/35 text-white/90 opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <Maximize2 size={11} />
        </span>
      </div>

      {/* Answer slot directly under the plate */}
      <div className="w-full">
        {revealed ? (
          <div
            className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-b-sm border border-t-0 px-2 py-1 text-center text-xs font-semibold leading-tight ${
              isGuessed
                ? 'border-app-accent/40 bg-app-accent/10 text-app-accent'
                : 'border-rose-300 bg-rose-50 text-rose-800 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800/50'
            }`}
            title={country.name}
          >
            {isGuessed && <Check size={13} className="shrink-0" aria-hidden="true" />}
            <span className="truncate">{country.name}</span>
          </div>
        ) : (
          <button
            ref={(el) => setRef(country.code, el)}
            type="button"
            onClick={() => onSelect(country.code)}
            aria-label="Select plate slot"
            className={`flex min-h-[42px] w-full items-center justify-center rounded-b-sm border border-t-0 px-2 text-center font-mono text-[11px] transition-colors cursor-pointer ${
              isTargeted
                ? 'border-app-accent bg-app-accent/12 text-app-accent ring-2 ring-inset ring-app-accent/35 font-semibold'
                : 'border-app-border/45 bg-app-surface-raised text-app-text-muted hover:border-app-accent/50 hover:text-app-text-secondary'
            }`}
          >
            {isTargeted ? 'Type country...' : ''}
          </button>
        )}
      </div>
    </div>
  );
});

export default function WorldPlatesQuizPage() {
  const [orderMode, setOrderMode] = useState<OrderMode>('region');
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [sideMode, setSideMode] = useState<SideMode>('both');
  const [mxVariant, setMxVariant] = useState(() => Math.floor(Math.random() * 6));

  const groups = useMemo<Array<[string, WorldPlateCountry[]]>>(() => {
    if (orderMode === 'shuffled') {
      return [['All Countries & Territories', seededShuffle(WORLD_PLATES_CATALOG, shuffleSeed)]];
    }
    return REGION_ORDER.map((region) => [
      region,
      WORLD_PLATES_CATALOG.filter((c) => getPlateRegion(c) === region).sort((a, b) => a.name.localeCompare(b.name)),
    ]).filter(([, items]) => items.length > 0) as Array<[string, WorldPlateCountry[]]>;
  }, [orderMode, shuffleSeed]);

  const activePool = useMemo(() => groups.flatMap(([, items]) => items), [groups]);
  const totalCount = activePool.length;

  // Gameplay state
  const [guessedCodes, setGuessedCodes] = useState<Set<string>>(() => new Set());
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isGivenUp, setIsGivenUp] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [inputVal, setInputVal] = useState('');
  const [targetedCode, setTargetedCode] = useState<string | null>(() => activePool[0]?.code ?? null);
  const [lastSolvedName, setLastSolvedName] = useState<string | null>(null);
  const [best, setBest] = useState<QuizBestRecord>(() => loadQuizBest());

  // Fullscreen inspector
  const [inspectedCode, setInspectedCode] = useState<string | null>(null);
  const [inspectZoom, setInspectZoom] = useState(1);

  const headerInputRef = useRef<HTMLInputElement>(null);
  const slotRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const inspectorRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  const guessedCount = guessedCodes.size;
  const isCompleted = totalCount > 0 && guessedCount === totalCount;
  const pct = totalCount > 0 ? Math.round((guessedCount / totalCount) * 100) : 0;

  const recordBest = useCallback((count: number, completed: boolean, seconds: number) => {
    setBest((prev) => {
      const nextBestCount = Math.max(prev.bestCount, count);
      const nextBestTime = completed
        ? prev.bestTimeSeconds === null
          ? seconds
          : Math.min(prev.bestTimeSeconds, seconds)
        : prev.bestTimeSeconds;
      if (nextBestCount === prev.bestCount && nextBestTime === prev.bestTimeSeconds) return prev;
      const updated = { bestCount: nextBestCount, bestTimeSeconds: nextBestTime };
      saveQuizBest(updated);
      return updated;
    });
  }, []);

  // Stopwatch timer
  useEffect(() => {
    if (!isRunning || isPaused || isGivenUp || isCompleted) return;
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isRunning, isPaused, isGivenUp, isCompleted]);

  useEffect(() => {
    headerInputRef.current?.focus();
  }, []);

  const setSlotRef = useCallback((code: string, el: HTMLButtonElement | null) => {
    if (el) slotRefs.current.set(code, el);
    else slotRefs.current.delete(code);
  }, []);

  const selectPlateSlot = useCallback((code: string | null) => {
    setTargetedCode(code);
    setInputVal('');
    headerInputRef.current?.focus();
    if (!code) return;

    const el = slotRefs.current.get(code);
    if (el) {
      const rect = el.getBoundingClientRect();
      const headerBuffer = window.innerWidth >= 1280 ? 185 : window.innerWidth < 640 ? 220 : 170;
      const inView = rect.top >= headerBuffer && rect.bottom <= window.innerHeight - 20;
      if (!inView) {
        if (rect.top < headerBuffer) {
          window.scrollBy({ top: rect.top - headerBuffer - 14, behavior: 'auto' });
        } else {
          el.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        }
      }
    }
  }, []);

  const selectRelativeUnguessed = useCallback(
    (fromCode: string | null, direction: 1 | -1, nextSolved?: Set<string>) => {
      const solved = nextSolved ?? guessedCodes;
      if (solved.size >= totalCount) {
        setTargetedCode(null);
        return;
      }
      const startIdx = fromCode ? activePool.findIndex((c) => c.code === fromCode) : -1;
      if (startIdx === -1) {
        const first = activePool.find((c) => !solved.has(c.code));
        if (first) selectPlateSlot(first.code);
        return;
      }
      for (let step = 1; step <= activePool.length; step += 1) {
        const idx = (startIdx + direction * step + activePool.length) % activePool.length;
        const candidate = activePool[idx];
        if (!solved.has(candidate.code)) {
          selectPlateSlot(candidate.code);
          return;
        }
      }
    },
    [guessedCodes, totalCount, activePool, selectPlateSlot],
  );

  const handleResetQuiz = useCallback(
    (reshuffle = false) => {
      setGuessedCodes(new Set());
      setInputVal('');
      setIsGivenUp(false);
      setIsPaused(false);
      setIsRunning(false);
      setElapsedSeconds(0);
      setLastSolvedName(null);
      setMxVariant(Math.floor(Math.random() * 6));
      if (reshuffle) {
        const nextSeed = shuffleSeed + 1;
        setOrderMode('shuffled');
        setShuffleSeed(nextSeed);
        const first = seededShuffle(WORLD_PLATES_CATALOG, nextSeed)[0];
        setTargetedCode(first?.code ?? null);
      } else {
        setTargetedCode(activePool[0]?.code ?? null);
      }
      headerInputRef.current?.focus();
    },
    [activePool, shuffleSeed],
  );

  const handleHeaderInputChange = (raw: string) => {
    setInputVal(raw);
    if (isGivenUp || isCompleted || isPaused) return;

    const clean = cleanQuizInput(raw);
    if (clean.length < 2) return;

    if (!isRunning) {
      setIsRunning(true);
      setIsPaused(false);
    }

    // 1. Targeted slot mode
    if (targetedCode && !guessedCodes.has(targetedCode)) {
      const forms = ACCEPTED_FORMS_BY_CODE.get(targetedCode) ?? [];
      if (forms.includes(clean)) {
        const solvedCountry = WORLD_PLATES_CATALOG.find((c) => c.code === targetedCode);
        const next = new Set(guessedCodes);
        next.add(targetedCode);
        setGuessedCodes(next);
        setInputVal('');
        setLastSolvedName(solvedCountry?.name ?? null);
        if (next.size === totalCount) {
          recordBest(next.size, true, elapsedSeconds);
        }
        selectRelativeUnguessed(targetedCode, 1, next);
      }
      return;
    }

    // 2. Free-match mode (after Escape)
    const candidateCodes = NAME_TO_CODES.get(clean) ?? [];
    const newlyMatched = candidateCodes.filter((code) => !guessedCodes.has(code));
    if (newlyMatched.length > 0) {
      const next = new Set(guessedCodes);
      newlyMatched.forEach((code) => next.add(code));
      setGuessedCodes(next);
      setInputVal('');
      const solvedCountry = WORLD_PLATES_CATALOG.find((c) => c.code === newlyMatched[0]);
      setLastSolvedName(solvedCountry?.name ?? null);
      if (next.size === totalCount) {
        recordBest(next.size, true, elapsedSeconds);
      }
    }
  };

  const handleHeaderKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab' && !isGivenUp && !isCompleted) {
      e.preventDefault();
      selectRelativeUnguessed(targetedCode, e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape' && targetedCode !== null) {
      setTargetedCode(null);
    }
  };

  const handleInspect = useCallback((code: string, trigger: HTMLElement) => {
    triggerRef.current = trigger;
    setInspectZoom(1);
    setInspectedCode(code);
  }, []);

  const closeInspector = useCallback(() => {
    const closed = inspectedCode;
    setInspectedCode(null);
    if (closed && !guessedCodes.has(closed) && !isGivenUp) {
      selectPlateSlot(closed);
    } else {
      headerInputRef.current?.focus();
    }
    if (triggerRef.current?.isConnected) triggerRef.current.focus();
  }, [inspectedCode, guessedCodes, isGivenUp, selectPlateSlot]);

  useEffect(() => {
    if (!inspectedCode) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    inspectorRef.current?.querySelector<HTMLButtonElement>('[aria-label="Minimize image"]')?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeInspector();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [inspectedCode, closeInspector]);

  const targetedCountry = useMemo(
    () => (targetedCode ? activePool.find((c) => c.code === targetedCode) ?? null : null),
    [targetedCode, activePool],
  );
  const inspectedCountry = useMemo(
    () => (inspectedCode ? activePool.find((c) => c.code === inspectedCode) ?? null : null),
    [inspectedCode, activePool],
  );

  return (
    <div className="mx-auto w-full max-w-7xl px-2.5 py-3 sm:px-6 sm:py-5 space-y-4 sm:space-y-6">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-3 border-b border-app-border/35 pb-4">
        <div>
          <h1 className="font-serif text-xl sm:text-3xl font-bold tracking-tight text-app-text">
            World License Plates Quiz
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-app-text-secondary">
            Type country names in the top input. Click any plate for fullscreen zoom. Click a box below to target it (Tab = next, Shift+Tab = previous, Esc = match any).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/world-plates"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-sm border border-app-border/40 bg-app-surface-raised px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-app-text-secondary hover:border-app-accent/50 hover:text-app-accent transition-colors"
          >
            <Globe size={13} />
            <span>Daily Game</span>
          </Link>
          <Link
            to="/world-plates/atlas"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-sm border border-app-border/40 bg-app-surface-raised px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-app-text-secondary hover:border-app-accent/50 hover:text-app-accent transition-colors"
          >
            <BookOpen size={13} />
            <span>Plate Atlas</span>
          </Link>
        </div>
      </header>

      {/* Sticky Controls & Input Bar */}
      <section
        aria-label="Quiz input and scoreboard"
        className="sticky top-14 xl:top-20 z-40 rounded-md border border-app-border/40 bg-app-surface-raised px-2.5 py-2 sm:px-4 sm:py-3 space-y-2 shadow-sm"
      >
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2">
          <div className="relative flex-1 min-w-0">
            <input
              ref={headerInputRef}
              type="text"
              autoFocus
              value={inputVal}
              disabled={isGivenUp || isCompleted || isPaused}
              onChange={(e) => handleHeaderInputChange(e.target.value)}
              onKeyDown={handleHeaderKeyDown}
              placeholder={
                isPaused
                  ? 'Paused. Click Resume to continue'
                  : isCompleted
                  ? `All ${totalCount} plates solved!`
                  : isGivenUp
                  ? 'Quiz ended. Click Reset to try again'
                  : targetedCountry
                  ? orderMode === 'region'
                    ? `Type country (${getPlateRegion(targetedCountry)})...`
                    : 'Type country name...'
                  : 'Free match: type any country name...'
              }
              className="w-full min-h-[44px] rounded-sm border border-app-border/45 bg-app-surface pl-3 pr-11 py-2 text-xs sm:text-sm font-medium text-app-text placeholder:text-app-text-muted focus:border-app-focus focus:outline-none focus:ring-2 focus:ring-app-focus/20 truncate"
            />
            {inputVal && (
              <button
                type="button"
                onClick={() => {
                  setInputVal('');
                  headerInputRef.current?.focus();
                }}
                aria-label="Clear input"
                className="absolute right-0 top-0 bottom-0 flex min-h-[44px] min-w-[44px] items-center justify-center text-app-text-muted hover:text-app-text cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between md:justify-end gap-1.5 sm:gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              {lastSolvedName && (
                <span className="hidden xl:inline-flex items-center gap-1 rounded-sm bg-app-accent/10 border border-app-accent/25 px-2.5 py-1 text-xs font-mono text-app-accent">
                  <Check size={12} />
                  <span className="truncate max-w-[140px]">{lastSolvedName}</span>
                </span>
              )}

              <div
                className="flex min-h-[38px] sm:min-h-[44px] items-center gap-1 sm:gap-1.5 rounded-sm border border-app-border/35 bg-app-surface px-2 sm:px-3 font-mono"
                title={`Solved ${guessedCount} of ${totalCount} (${pct}%)`}
              >
                <Trophy size={13} className="hidden sm:block text-app-accent shrink-0" />
                <span className="text-xs sm:text-base font-extrabold text-app-accent tabular-nums">{guessedCount}</span>
                <span className="text-[10px] sm:text-xs text-app-text-muted tabular-nums">/{totalCount}</span>
                <span className="hidden min-[380px]:inline-block rounded-sm bg-app-accent/10 px-1 py-0.5 text-[10px] font-bold text-app-accent tabular-nums">
                  {pct}%
                </span>
              </div>

              <div className="flex min-h-[38px] sm:min-h-[44px] items-center rounded-sm border border-app-border/35 bg-app-surface px-2 sm:px-3 font-mono text-xs sm:text-sm font-bold text-app-text tabular-nums">
                {formatTime(elapsedSeconds)}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {!isGivenUp && !isCompleted && (
                <button
                  type="button"
                  onClick={() => {
                    if (!isRunning) {
                      setIsRunning(true);
                      setIsPaused(false);
                      const first = activePool.find((c) => !guessedCodes.has(c.code));
                      if (first) selectPlateSlot(first.code);
                    } else {
                      setIsPaused((p) => !p);
                    }
                  }}
                  aria-label={!isRunning ? 'Start' : isPaused ? 'Resume' : 'Pause'}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-sm bg-app-accent px-2.5 sm:px-3.5 text-xs font-bold text-white hover:bg-app-accent-hover cursor-pointer"
                >
                  {!isRunning || isPaused ? <Play size={14} /> : <Pause size={14} />}
                  <span className="hidden sm:inline">{!isRunning ? 'Start' : isPaused ? 'Resume' : 'Pause'}</span>
                </button>
              )}

              {!isGivenUp && !isCompleted && (
                <button
                  type="button"
                  onClick={() => {
                    recordBest(guessedCount, false, elapsedSeconds);
                    setIsGivenUp(true);
                    setIsRunning(false);
                    setTargetedCode(null);
                  }}
                  aria-label="Give Up"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-sm border border-rose-300 bg-rose-50 px-2.5 sm:px-3 text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer"
                >
                  <Flag size={13} />
                  <span className="hidden sm:inline">Give Up</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleResetQuiz(false)}
                aria-label="Reset quiz"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-sm border border-app-border/40 bg-app-surface px-2.5 sm:px-3 text-xs font-semibold text-app-text-secondary hover:border-app-accent/50 cursor-pointer"
              >
                <RotateCcw size={13} />
                <span className="hidden sm:inline">Reset</span>
              </button>
            </div>
          </div>
        </div>

        {/* Sub-options row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-app-border/25">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-sm border border-app-border/50 bg-app-surface-muted p-0.5" role="group" aria-label="Plate ordering">
              <button
                type="button"
                onClick={() => setOrderMode('region')}
                className={`rounded-sm px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                  orderMode === 'region' ? 'bg-app-surface text-app-text shadow-xs' : 'text-app-text-secondary hover:text-app-text'
                }`}
              >
                By Region
              </button>
              <button
                type="button"
                onClick={() => {
                  setOrderMode('shuffled');
                  setShuffleSeed((s) => s + 1);
                }}
                className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                  orderMode === 'shuffled' ? 'bg-app-surface text-app-text shadow-xs' : 'text-app-text-secondary hover:text-app-text'
                }`}
              >
                <Shuffle size={11} />
                <span>Shuffle</span>
              </button>
            </div>

            <div className="inline-flex rounded-sm border border-app-border/50 bg-app-surface-muted p-0.5" role="group" aria-label="Plate side shown">
              {(['both', 'front', 'rear'] as SideMode[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setSideMode(option)}
                  className={`rounded-sm px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                    sideMode === option ? 'bg-app-surface text-app-text shadow-xs' : 'text-app-text-secondary hover:text-app-text'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <div className="font-mono text-[10px] uppercase tracking-wider text-app-text-muted tabular-nums">
            Best: {best.bestCount}/{totalCount}
            {best.bestTimeSeconds !== null ? ` · ${formatTime(best.bestTimeSeconds)}` : ''}
          </div>
        </div>
      </section>

      {/* Completion / Give Up Banner */}
      {(isCompleted || isGivenUp) && (
        <div
          className={`rounded-sm border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isCompleted
              ? 'border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/30 dark:text-rose-300'
          }`}
        >
          <div>
            <p className="font-serif text-lg font-bold">
              {isCompleted
                ? `Complete! ${guessedCount}/${totalCount} in ${formatTime(elapsedSeconds)}`
                : `Quiz ended: ${guessedCount}/${totalCount} (${pct}%) in ${formatTime(elapsedSeconds)}`}
            </p>
            <p className="text-xs opacity-90">
              All plates are now revealed with their flags, seals, and country IDs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleResetQuiz(true)}
              className="inline-flex items-center gap-1.5 rounded-sm bg-app-accent px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-white hover:bg-app-accent-hover cursor-pointer"
            >
              <Shuffle size={13} />
              <span>Play Shuffled</span>
            </button>
            <Link
              to="/world-plates/atlas"
              className="inline-flex items-center gap-1.5 rounded-sm border border-current/30 px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider hover:bg-black/5"
            >
              <BookOpen size={13} />
              <span>Study Atlas</span>
            </Link>
          </div>
        </div>
      )}

      {/* Plate Grid */}
      <div className={`space-y-8 ${isPaused ? 'opacity-25 pointer-events-none select-none' : ''}`}>
        {groups.map(([groupName, items]) => {
          const groupSolved = items.filter((c) => guessedCodes.has(c.code)).length;
          return (
            <section key={groupName} className="space-y-3">
              <div className="flex items-center justify-between border-b border-app-border/35 pb-1.5">
                <h2 className="font-serif text-lg sm:text-xl font-bold text-app-text">
                  {groupName}
                </h2>
                <span className="font-mono text-xs text-app-text-muted tabular-nums">
                  {groupSolved}/{items.length}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
                {items.map((country) => (
                  <PlateQuizCard
                    key={country.code}
                    country={country}
                    isGuessed={guessedCodes.has(country.code)}
                    isRevealedMissed={isGivenUp && !guessedCodes.has(country.code)}
                    isTargeted={!isGivenUp && !isCompleted && targetedCode === country.code}
                    sideMode={sideMode}
                    mxVariant={mxVariant}
                    onSelect={selectPlateSlot}
                    onInspect={handleInspect}
                    setRef={setSlotRef}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* Fullscreen Plate Inspector */}
      {inspectedCountry &&
        createPortal(
          <div
            ref={inspectorRef}
            role="dialog"
            aria-modal="true"
            aria-label="Fullscreen license plate inspection"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-3 sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeInspector();
            }}
          >
            <div className="flex w-full max-w-4xl max-h-[90vh] flex-col rounded-sm border border-app-border/60 bg-app-surface-raised shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-app-border/40 px-4 py-3">
                <h2 className="font-serif text-base sm:text-lg font-bold text-app-text truncate">
                  {guessedCodes.has(inspectedCountry.code) || isGivenUp
                    ? inspectedCountry.name
                    : 'Plate Inspection'}
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setInspectZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                    disabled={inspectZoom <= 1}
                    aria-label="Zoom out"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-app-border/50 bg-app-surface text-app-text-secondary disabled:opacity-40 cursor-pointer"
                  >
                    <ZoomOut size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
                    disabled={inspectZoom >= 2}
                    aria-label="Zoom in"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-app-border/50 bg-app-surface text-app-text-secondary disabled:opacity-40 cursor-pointer"
                  >
                    <ZoomIn size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={closeInspector}
                    aria-label="Minimize image"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-app-border/50 bg-app-surface text-app-text-secondary hover:text-app-text cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="overflow-auto bg-[#646e78] p-5 sm:p-8 flex items-center justify-center">
                <div
                  className="flex flex-col md:flex-row items-center justify-center gap-6 w-full transition-transform duration-150 origin-center"
                  style={{ transform: `scale(${inspectZoom})` }}
                >
                  <LicensePlateTemplate
                    template={inspectedCountry.front}
                    sideLabel="Front"
                    countryCode={inspectedCountry.code}
                    maxWidthMm={Math.max(inspectedCountry.front.widthMm, inspectedCountry.rear.widthMm, 520)}
                    revealed={guessedCodes.has(inspectedCountry.code) || isGivenUp}
                    revealedCountryId={inspectedCountry.revealedCountryId}
                    sampleFormat={inspectedCountry.sampleFormat}
                    mxVariant={mxVariant}
                  />
                  <LicensePlateTemplate
                    template={inspectedCountry.rear}
                    sideLabel="Rear"
                    countryCode={inspectedCountry.code}
                    maxWidthMm={Math.max(inspectedCountry.front.widthMm, inspectedCountry.rear.widthMm, 520)}
                    revealed={guessedCodes.has(inspectedCountry.code) || isGivenUp}
                    revealedCountryId={inspectedCountry.revealedCountryId}
                    sampleFormat={inspectedCountry.sampleFormat}
                    mxVariant={mxVariant}
                  />
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
