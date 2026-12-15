import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, ChevronUp, Flag, Info, Loader2, Pause, Play, RotateCcw, Trophy, X } from 'lucide-react';
import type { MapQuizEntity, MapQuizScope } from '../types';
import { MAP_QUIZ_BY_SCOPE } from '../lib/mapQuizCatalog';
import {
  buildTypingIndex,
  formatQuizDuration,
  matchTypingInput,
} from '../lib/mapQuizTyping';
import { mapQuizService } from '../services/api';
import MapQuizBoard from '../components/MapQuizBoard';
import RegionalGeographyCredit from '../components/RegionalGeographyCredit';

interface PersonalBest {
  score: number;
  total: number;
  bestSeconds: number;
}

type TypingToast =
  | { kind: 'matched'; name: string }
  | { kind: 'already'; name: string }
  | { kind: 'miss'; text: string }
  | null;

const EMPTY_ANSWERS: never[] = [];
const NOOP_SELECT = () => undefined;

function readBest(scope: MapQuizScope): PersonalBest | null {
  try {
    const raw = localStorage.getItem(`map_quiz_type_best_${scope}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersonalBest>;
    if (
      typeof parsed.score === 'number' &&
      typeof parsed.total === 'number' &&
      typeof parsed.bestSeconds === 'number'
    ) {
      return { score: parsed.score, total: parsed.total, bestSeconds: parsed.bestSeconds };
    }
    return null;
  } catch {
    return null;
  }
}

function saveBest(scope: MapQuizScope, score: number, total: number, seconds: number): PersonalBest {
  const prev = readBest(scope);
  const next: PersonalBest =
    !prev || score > prev.score || (score === prev.score && seconds < prev.bestSeconds)
      ? { score, total, bestSeconds: seconds }
      : prev;
  try {
    localStorage.setItem(`map_quiz_type_best_${scope}`, JSON.stringify(next));
  } catch {
    // Ignore storage unavailability
  }
  return next;
}

export default function MapQuizTypingPage({ scope }: { scope: MapQuizScope }) {
  const entry = MAP_QUIZ_BY_SCOPE[scope];
  const [entities, setEntities] = useState<MapQuizEntity[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [solvedIds, setSolvedIds] = useState<Set<number>>(() => new Set());
  const [solvedOrder, setSolvedOrder] = useState<number[]>([]);
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [inputVal, setInputVal] = useState('');
  const [toast, setToast] = useState<TypingToast>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isGivenUp, setIsGivenUp] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [listOpen, setListOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [mapRetryRevision, setMapRetryRevision] = useState(0);
  const [best, setBest] = useState<PersonalBest | null>(() => readBest(scope));

  const inputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const typingIndex = useMemo(() => buildTypingIndex(entities), [entities]);
  const totalCount = entities.length || entry.entityCount;
  const solvedCount = solvedIds.size;
  const isCompleted = entities.length > 0 && solvedCount === entities.length;
  const isTerminal = isCompleted || isGivenUp;
  const pct = totalCount > 0 ? Math.round((solvedCount / totalCount) * 100) : 0;

  const missedIds = useMemo(() => {
    if (!isGivenUp) return undefined;
    const missed = new Set<number>();
    for (const ent of entities) {
      if (!solvedIds.has(ent.id)) missed.add(ent.id);
    }
    return missed;
  }, [entities, solvedIds, isGivenUp]);

  const showToast = useCallback((next: TypingToast) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(next);
    if (next) {
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 1500);
    }
  }, []);

  const loadEntities = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const list = await mapQuizService(scope).getEntities();
      setEntities(list);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    setSolvedIds(new Set());
    setSolvedOrder([]);
    setHighlightId(null);
    setInputVal('');
    setToast(null);
    setIsRunning(false);
    setIsPaused(false);
    setIsGivenUp(false);
    setElapsedSeconds(0);
    setListOpen(false);
    setBest(readBest(scope));
    void loadEntities();
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, [scope, loadEntities]);

  useEffect(() => {
    if (!isRunning || isPaused || isTerminal) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning, isPaused, isTerminal]);

  const recordSolve = useCallback(
    (entity: MapQuizEntity) => {
      const nextSolved = new Set(solvedIds);
      nextSolved.add(entity.id);
      setSolvedIds(nextSolved);
      setSolvedOrder((prev) => [entity.id, ...prev]);
      setHighlightId(entity.id);
      setInputVal('');
      if (!isRunning) setIsRunning(true);
      if (isPaused) setIsPaused(false);
      showToast({ kind: 'matched', name: entity.name });

      if (entities.length > 0 && nextSolved.size === entities.length) {
        setIsRunning(false);
        setBest(saveBest(scope, nextSolved.size, entities.length, elapsedSeconds));
        setListOpen(true);
      }
    },
    [solvedIds, isRunning, isPaused, showToast, entities.length, scope, elapsedSeconds],
  );

  const handleInputChange = (nextValue: string) => {
    if (isTerminal) return;
    if (!isRunning && nextValue.trim().length > 0) {
      setIsRunning(true);
    }
    if (isPaused && nextValue.trim().length > 0) {
      setIsPaused(false);
    }
    setInputVal(nextValue);

    const res = matchTypingInput(nextValue, typingIndex, solvedIds, { allowPrefixMatch: false });
    if (res.status === 'matched') {
      recordSolve(res.entity);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isTerminal || !inputVal.trim()) return;
    const res = matchTypingInput(inputVal, typingIndex, solvedIds, { allowPrefixMatch: true });
    if (res.status === 'matched') {
      recordSolve(res.entity);
    } else if (res.status === 'already_solved') {
      showToast({ kind: 'already', name: res.entity.name });
      setHighlightId(res.entity.id);
      setInputVal('');
    } else {
      showToast({ kind: 'miss', text: inputVal.trim() });
    }
  };

  const handleGiveUp = () => {
    if (isTerminal || entities.length === 0) return;
    setIsGivenUp(true);
    setIsRunning(false);
    setIsPaused(false);
    setBest(saveBest(scope, solvedIds.size, entities.length, elapsedSeconds));
    setListOpen(true);
  };

  const handleReset = () => {
    setSolvedIds(new Set());
    setSolvedOrder([]);
    setHighlightId(null);
    setInputVal('');
    setToast(null);
    setIsRunning(false);
    setIsPaused(false);
    setIsGivenUp(false);
    setElapsedSeconds(0);
    setResetSignal((n) => n + 1);
    inputRef.current?.focus();
  };

  const sortedEntities = useMemo(() => {
    if (isTerminal) {
      return [...entities].sort((a, b) => {
        const aSolved = solvedIds.has(a.id) ? 0 : 1;
        const bSolved = solvedIds.has(b.id) ? 0 : 1;
        if (aSolved !== bSolved) return aSolved - bSolved;
        return a.name.localeCompare(b.name);
      });
    }
    return solvedOrder
      .map((id) => typingIndex.entitiesById.get(id))
      .filter((e): e is MapQuizEntity => Boolean(e));
  }, [isTerminal, entities, solvedIds, solvedOrder, typingIndex]);

  return (
    <main className="relative flex h-full min-h-0 flex-1 w-full overflow-hidden bg-app-canvas text-app-text">
      <section aria-label="Fill the map quiz" className="absolute inset-0 z-0 w-full">
        <MapQuizBoard
          key={`${scope}-type-${mapRetryRevision}`}
          scope={scope}
          answers={EMPTY_ANSWERS}
          feedback={null}
          isCompleted={isTerminal}
          disabled={false}
          resetSignal={resetSignal}
          typingSolvedIds={solvedIds}
          typingMissedIds={missedIds}
          typingHighlightId={highlightId}
          onSelectEntity={NOOP_SELECT}
          onRetryMap={() => setMapRetryRevision((n) => n + 1)}
          className="h-full w-full rounded-none border-0 shadow-none"
        />
      </section>

      <div className="pointer-events-none relative z-[500] flex h-full min-h-0 w-full flex-col justify-between px-2 py-2 sm:px-3 sm:py-3">
        <header
          aria-label={`${entry.title} typing controls`}
          className="pointer-events-auto relative mx-auto w-full max-w-5xl border border-app-border/35 bg-app-surface/95 px-3 py-2.5 shadow-sm sm:px-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <p className="min-w-0 truncate font-mono text-[10px] uppercase tracking-[0.16em] text-app-text-muted">
                {entry.title}
              </p>
              <div className="inline-flex shrink-0 border border-app-border/40 bg-app-surface-muted/60 text-[10px] font-mono uppercase">
                <Link
                  to={entry.path}
                  className="px-2 py-0.5 text-app-text-secondary hover:text-app-text hover:bg-app-surface transition-colors"
                >
                  Click (Daily)
                </Link>
                <span className="px-2 py-0.5 bg-app-accent text-white font-semibold">
                  Type All
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <p className="whitespace-nowrap font-mono text-xs sm:text-sm">
                <span className="font-semibold text-app-accent">{solvedCount}</span>
                <span className="text-app-text-muted"> / {totalCount}</span>
                <span className="text-app-text-secondary"> ({pct}%)</span>
                <span className="ml-2 text-app-text">{formatQuizDuration(elapsedSeconds)}</span>
              </p>

              {!isTerminal && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isRunning) {
                        setIsRunning(true);
                        setIsPaused(false);
                        inputRef.current?.focus();
                      } else {
                        setIsPaused((p) => !p);
                      }
                    }}
                    title={isRunning && !isPaused ? 'Pause' : 'Resume'}
                    aria-label={isRunning && !isPaused ? 'Pause timer' : 'Start or resume timer'}
                    className="inline-flex h-8 w-8 items-center justify-center border border-app-border/40 text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text cursor-pointer"
                  >
                    {isRunning && !isPaused ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                  <button
                    type="button"
                    onClick={handleGiveUp}
                    disabled={loading || entities.length === 0}
                    className="inline-flex h-8 items-center gap-1 border border-rose-500/40 px-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer disabled:opacity-40"
                  >
                    <Flag size={13} />
                    <span className="hidden sm:inline">Give Up</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleReset}
                title="Restart"
                aria-label="Restart typing quiz"
                className="inline-flex h-8 w-8 items-center justify-center border border-app-border/40 text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text cursor-pointer"
              >
                <RotateCcw size={15} />
              </button>

              <button
                type="button"
                onClick={() => setListOpen((o) => !o)}
                className="inline-flex h-8 items-center gap-1 border border-app-border/40 px-2 text-xs text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text cursor-pointer"
              >
                <span>{isTerminal ? 'All regions' : `Found (${solvedCount})`}</span>
                {listOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              <button
                type="button"
                aria-label="Quiz rules and languages"
                onClick={() => setRulesOpen(true)}
                className="inline-flex h-8 w-8 items-center justify-center border border-app-border/40 text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text cursor-pointer"
              >
                <Info size={16} />
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-2 flex flex-col gap-1.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <input
                ref={inputRef}
                type="text"
                value={inputVal}
                disabled={loading || loadError || isTerminal}
                onChange={(e) => handleInputChange(e.target.value)}
                placeholder={
                  isCompleted
                    ? `All ${totalCount} ${entry.entityLabel.toLowerCase()}s named in ${formatQuizDuration(elapsedSeconds)}!`
                    : isGivenUp
                      ? `Finished ${solvedCount} / ${totalCount} (${pct}%) · Hover red regions on map`
                      : `Type ${entry.entityLabel.toLowerCase()} in English, local language, or plain Latin...`
                }
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                className="w-full border border-app-border/45 bg-app-canvas px-3 py-1.5 text-sm text-app-text placeholder:text-app-text-muted focus:border-app-accent focus:outline-none disabled:opacity-65"
              />
              {loading && (
                <Loader2 size={15} className="absolute right-2.5 top-2.5 animate-spin text-app-text-muted" />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono text-[11px] text-app-text-muted">
                {entry.acceptedLanguages}
              </span>
              {best && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-app-accent">
                  <Trophy size={12} />
                  Best: {best.score}/{best.total} ({formatQuizDuration(best.bestSeconds)})
                </span>
              )}
            </div>
          </form>

          {toast && (
            <p
              role="status"
              className={`mt-1.5 text-xs font-medium ${
                toast.kind === 'matched'
                  ? 'text-app-accent'
                  : toast.kind === 'already'
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-rose-700 dark:text-rose-300'
              }`}
            >
              {toast.kind === 'matched'
                ? `✓ ${toast.name}`
                : toast.kind === 'already'
                  ? `Already found: ${toast.name}`
                  : `No match for “${toast.text}”`}
            </p>
          )}

          {loadError && (
            <div className="mt-2 flex items-center justify-between text-xs text-rose-600 dark:text-rose-300">
              <span>Could not load map regions.</span>
              <button
                type="button"
                onClick={() => void loadEntities()}
                className="border border-app-border/40 px-2 py-1 text-app-text hover:bg-app-surface-muted cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {listOpen && sortedEntities.length > 0 && (
            <div className="mt-2 max-h-48 overflow-y-auto border-t border-app-border/30 pt-2">
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4">
                {sortedEntities.map((ent) => {
                  const isSolved = solvedIds.has(ent.id);
                  return (
                    <button
                      key={ent.id}
                      type="button"
                      onClick={() => setHighlightId(ent.id)}
                      className={`flex items-center gap-1.5 truncate border px-2 py-1 text-left text-xs cursor-pointer ${
                        isSolved
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-app-text'
                          : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {isSolved ? (
                        <Check size={12} className="shrink-0 text-emerald-500" />
                      ) : (
                        <X size={12} className="shrink-0 text-rose-500" />
                      )}
                      <span className="truncate">{ent.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </header>
      </div>

      {rulesOpen && (
        <div
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/55 p-3 sm:p-6"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setRulesOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="map-typing-rules-title"
            className="max-h-[min(88vh,44rem)] w-full max-w-xl overflow-y-auto border border-app-border/50 bg-app-surface p-4 text-app-text shadow-xl sm:p-6"
          >
            <header className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-app-text-muted">
                  {entry.title} · Type All
                </p>
                <h2 id="map-typing-rules-title" className="mt-1 text-xl font-bold">
                  Fill-the-map rules
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close rules"
                onClick={() => setRulesOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center border border-app-border/40 text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text cursor-pointer"
              >
                <X size={17} />
              </button>
            </header>

            <ul className="mt-4 space-y-2 text-sm leading-relaxed text-app-text-secondary">
              <li>
                Name all <strong>{totalCount}</strong> {entry.entityLabel.toLowerCase()}s on the map as fast as possible. Matches register automatically as you type (press Enter for shorter prefix names like <em>1</em> or <em>Baja California</em>).
              </li>
              <li>
                Accepted spelling: <strong>{entry.acceptedLanguages}</strong>. Plain Latin ASCII without diacritics (e.g. <em>Lodz, Zurich/Zuerich, Bayern, Cote d&apos;Azur, Sant&apos;Angelo</em>) works everywhere.
              </li>
              <li>
                Hit <strong>Give Up</strong> at any time to reveal missed regions in red on the map and inspect them by hovering.
              </li>
            </ul>

            <div className="mt-4 border-t border-app-border/25 pt-3">
              <RegionalGeographyCredit scope={scope} />
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
