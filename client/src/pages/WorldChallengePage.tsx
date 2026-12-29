import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Ban,
  Check,
  ChevronUp,
  Compass,
  Copy,
  Dices,
  Loader2,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Target,
  Trophy,
  X,
} from 'lucide-react';
import BackToMapButton from '../components/BackToMapButton';
import GameActionComposer from '../components/GameActionComposer';
import GuessInput from '../components/GuessInput';
import { ControlledMapBox } from '../components/MapBox';
import QuestionChat from '../components/QuestionChat';
import QuestionInput from '../components/QuestionInput';
import GameResultDashboard from '../components/result-dashboard/GameResultDashboard';
import { buildQADetailTabs } from '../components/result-dashboard/qaDetails';
import { useIsMobile } from '../hooks/useMediaQuery';
import type { GameplayNotice } from '../lib/gameplayNotices';
import { gameplayFailure } from '../lib/gameplayNotices';
import { computeAutoEntityMarkings, mapClickColor, toggleMapMarking } from '../lib/mapMarkings';
import { gameService, worldChallengeService } from '../services/api';
import type { MapMarkerColor } from '../stores/gameStore';
import type {
  ChallengeDifficulty,
  ChallengePreset,
  Country,
  Guess,
  Question,
  WorldChallengeSession,
  WorldChallengeTargetCountry,
} from '../types';

interface StoredChallengeProgress {
  questions: Question[];
  guesses: Guess[];
  entityMarkings: Record<string, MapMarkerColor>;
  isGameOver: boolean;
  won: boolean;
  points: number;
  targetCountry: WorldChallengeTargetCountry | null;
  startedAt: number;
}

const DIFFICULTY_STYLES: Record<ChallengeDifficulty, string> = {
  easy: 'border-[#2a5942]/30 bg-[#2a5942]/10 text-[#2a5942] dark:text-[#6ebd92]',
  medium: 'border-[#9a6b2f]/35 bg-[#9a6b2f]/10 text-[#9a6b2f] dark:text-[#e2b068]',
  hard: 'border-[#a84436]/35 bg-[#a84436]/10 text-[#a84436] dark:text-[#ea8a7c]',
  wild: 'border-[#355c7d]/40 bg-[#355c7d]/12 text-[#355c7d] dark:text-[#86b6de]',
};

function getDistanceColor(distanceKm: number): string {
  if (distanceKm <= 500) {
    return 'border-app-accent/30 bg-app-accent/10 text-app-accent';
  }
  if (distanceKm <= 2000) {
    return 'border-amber-700/25 bg-amber-500/10 text-amber-800 dark:text-amber-300';
  }
  return 'border-app-border/15 bg-app-surface-muted text-app-text-secondary';
}

function createRandomSeed(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function storageKeyFor(seed: string, presetId: string): string {
  return `world_challenge_state_${seed}_${presetId}`;
}

export default function WorldChallengePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlSeed = searchParams.get('seed') || undefined;
  const urlPreset = searchParams.get('preset') || undefined;

  const [session, setSession] = useState<WorldChallengeSession | null>(null);
  const [presets, setPresets] = useState<ChallengePreset[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);

  const [questions, setQuestions] = useState<Question[]>([]);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [notices, setNotices] = useState<GameplayNotice[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [isGameOver, setIsGameOver] = useState(false);
  const [won, setWon] = useState(false);
  const [points, setPoints] = useState(0);
  const [targetCountry, setTargetCountry] = useState<WorldChallengeTargetCountry | null>(null);
  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const [revealedFlag, setRevealedFlag] = useState<string | undefined>();

  // Map markings state
  const [entityMarkings, setEntityMarkings] = useState<Record<string, MapMarkerColor>>({});
  const [showAutoMarkings, setShowAutoMarkings] = useState(true);
  const [activeMarkerColor, setActiveMarkerColor] = useState<MapMarkerColor>('red');

  // HUD & modal state
  const isMobile = useIsMobile();
  const [userSelectedTab, setUserSelectedTab] = useState<'question' | 'guess' | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [isResultDismissed, setIsResultDismissed] = useState(false);
  const [isChallengeModalOpen, setIsChallengeModalOpen] = useState(false);
  const [selectedRuleDetail, setSelectedRuleDetail] = useState<string | null>(null);

  const questionsContainerRef = useRef<HTMLDivElement>(null);
  const guessesContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isMobile) setIsChatOpen(true);
  }, [isMobile]);

  useEffect(() => {
    let active = true;
    void gameService.getCountries().then((list) => {
      if (active) setCountries(list);
    }).catch(() => {});
    void worldChallengeService.getPresets().then((list) => {
      if (active) setPresets(list);
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setIsInitializing(true);
    setSessionError(null);
    setSelectedRuleDetail(null);

    void worldChallengeService.getSession({ seed: urlSeed, preset: urlPreset }).then((loaded) => {
      if (!active) return;
      setSession(loaded);
      setIsResultDismissed(false);
      setUserSelectedTab(null);
      setNotices([]);

      let restored: StoredChallengeProgress | null = null;
      try {
        const raw = localStorage.getItem(storageKeyFor(loaded.seed, loaded.preset_id));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.questions) && Array.isArray(parsed.guesses)) {
            restored = parsed as StoredChallengeProgress;
          }
        }
      } catch {
        restored = null;
      }

      if (restored) {
        setQuestions(restored.questions);
        setGuesses(restored.guesses);
        setEntityMarkings(restored.entityMarkings || {});
        setIsGameOver(Boolean(restored.isGameOver));
        setWon(Boolean(restored.won));
        setPoints(Number(restored.points || 0));
        setTargetCountry(restored.targetCountry || null);
        setStartedAt(Number(restored.startedAt || Date.now()));
      } else {
        setQuestions([]);
        setGuesses([]);
        setEntityMarkings({});
        setIsGameOver(false);
        setWon(false);
        setPoints(0);
        setTargetCountry(null);
        setStartedAt(Date.now());
      }
      setIsInitializing(false);
    }).catch((err) => {
      if (!active) return;
      setSessionError(err?.response?.data?.detail || 'Could not load World Challenge.');
      setIsInitializing(false);
    });

    return () => {
      active = false;
    };
  }, [urlSeed, urlPreset]);

  useEffect(() => {
    if (!session) return;
    try {
      const payload: StoredChallengeProgress = {
        questions,
        guesses,
        entityMarkings,
        isGameOver,
        won,
        points,
        targetCountry,
        startedAt,
      };
      localStorage.setItem(storageKeyFor(session.seed, session.preset_id), JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [session, questions, guesses, entityMarkings, isGameOver, won, points, targetCountry, startedAt]);

  const validQuestionsCount = useMemo(
    () => questions.filter((q) => q.valid && typeof q.answer === 'boolean').length,
    [questions],
  );
  const remainingQuestions = session ? Math.max(0, session.max_questions - validQuestionsCount) : 0;
  const remainingGuesses = session ? Math.max(0, session.max_guesses - guesses.length) : 0;

  const activeInputTab: 'question' | 'guess' = userSelectedTab ?? (
    session && remainingQuestions <= 0 && remainingGuesses > 0 ? 'guess' : 'question'
  );
  const activeChatTab = activeInputTab === 'question' ? 'questions' : 'guesses';

  useEffect(() => {
    if (!isChatOpen || activeChatTab !== 'questions' || !questionsContainerRef.current) return;
    questionsContainerRef.current.scrollTop = questionsContainerRef.current.scrollHeight;
  }, [questions.length, notices.length, activeChatTab, isChatOpen, pendingQuestion]);

  useEffect(() => {
    if (!isChatOpen || activeChatTab !== 'guesses' || !guessesContainerRef.current) return;
    guessesContainerRef.current.scrollTop = guessesContainerRef.current.scrollHeight;
  }, [guesses.length, activeChatTab, isChatOpen]);

  const autoEntityMarkings = useMemo(() => {
    if (!session || session.auto_map_disabled) return {};
    return computeAutoEntityMarkings(questions);
  }, [session, questions]);

  const handleEntityMapClick = useCallback((name: string, isSecondary = false) => {
    const color = mapClickColor(activeMarkerColor, isSecondary);
    setEntityMarkings((prev) => toggleMapMarking(prev, name, color));
  }, [activeMarkerColor]);

  const appendNotice = useCallback((notice: Omit<GameplayNotice, 'id' | 'createdAt'>) => {
    setNotices((prev) => [
      ...prev,
      {
        ...notice,
        id: `wc-notice-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
      },
    ]);
  }, []);

  const handleAsk = async (questionText: string): Promise<boolean> => {
    if (!session || isSubmitting || isGameOver) return false;
    setUserSelectedTab('question');
    setIsChatOpen(true);
    setIsSubmitting(true);
    setPendingQuestion(questionText);

    const elapsed = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    try {
      const res = await worldChallengeService.askQuestion({
        token: session.token,
        question: questionText,
        questions_asked: validQuestionsCount,
        guesses_made: guesses.length,
        elapsed_seconds: elapsed,
      });

      if (res.rule_violation) {
        appendNotice({
          action: 'question',
          input: questionText,
          title: `Blocked by Rule · ${res.rule_violation.rule_label}`,
          reason: res.rule_violation.message,
          nextStep: 'Pick another angle — your remaining questions were not touched.',
        });
        return false;
      }

      const newQ: Question = {
        id: res.id,
        original_question: res.original_question,
        question: res.question || undefined,
        valid: res.valid,
        answer: res.answer === true || res.answer === false ? res.answer : undefined,
        clarification: res.clarification ?? null,
        explanation: res.explanation ?? undefined,
        map_highlight: res.map_highlight ?? null,
        fact_provenance: (res.fact_provenance as Question['fact_provenance']) || [],
        user_id: 0,
        day_id: 0,
        asked_at: new Date().toISOString(),
      };
      setQuestions((prev) => [...prev, newQ]);

      if (res.auto_guess) {
        const autoG: Guess = {
          id: Date.now(),
          guess: res.auto_guess.guess,
          country_id: res.auto_guess.country_id,
          answer: res.auto_guess.answer,
          guessed_at: new Date().toISOString(),
          elapsed_seconds: elapsed,
        };
        setGuesses((prev) => [...prev, autoG]);
        setIsGameOver(res.auto_guess.is_game_over);
        setWon(res.auto_guess.won);
        setPoints(res.auto_guess.points);
        setTargetCountry(res.auto_guess.target_country);
        setIsResultDismissed(false);
      }

      return Boolean(res.valid);
    } catch (error) {
      appendNotice(gameplayFailure('question', questionText, error));
      return false;
    } finally {
      setIsSubmitting(false);
      setPendingQuestion(null);
    }
  };

  const handleGuess = async (name: string, id: number): Promise<boolean> => {
    if (!session || isSubmitting || isGameOver) return false;
    setIsChatOpen(true);
    setIsSubmitting(true);

    const elapsed = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    try {
      const res = await worldChallengeService.makeGuess({
        token: session.token,
        guess: name,
        country_id: id,
        questions_asked: validQuestionsCount,
        guesses_made: guesses.length,
        elapsed_seconds: elapsed,
      });

      const newGuess: Guess = {
        id: Date.now(),
        guess: res.guess,
        country_id: res.country_id,
        answer: res.answer,
        guessed_at: new Date().toISOString(),
        elapsed_seconds: elapsed,
        distance_km: res.distance_km ?? null,
        bearing_degrees: res.bearing_degrees ?? null,
        bearing_direction: res.bearing_direction ?? null,
        bearing_arrow: res.bearing_arrow ?? null,
      };
      setGuesses((prev) => [...prev, newGuess]);
      setUserSelectedTab('guess');

      if (res.is_game_over) {
        setIsGameOver(true);
        setWon(res.won);
        setPoints(res.points);
        if (res.target_country) setTargetCountry(res.target_country);
        setIsResultDismissed(false);
      }
      return true;
    } catch (error) {
      appendNotice(gameplayFailure('guess', name, error));
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGuessWarning = (input: string) => {
    const isQuestion = input.trim().endsWith('?') || /^(?:is\s|czy\s|does\s|do\s|what\s|which\s|are\s|can\s|has\s|have\s)/i.test(input.trim());
    if (isQuestion) {
      appendNotice({
        action: 'guess',
        input,
        title: 'Question entered in guess box',
        reason: 'You submitted a question while the "Guess" tab was active.',
        nextStep: 'Switched back to the "Question" tab for you.',
      });
    } else {
      appendNotice({
        action: 'guess',
        input,
        title: 'Already guessed',
        reason: 'This location is already in your guess history. It was not submitted again.',
        nextStep: 'Switch to the Guesses tab and choose a different location.',
      });
    }
    setUserSelectedTab('question');
    setIsChatOpen(true);
  };

  const startDailyChallenge = () => {
    setIsChallengeModalOpen(false);
    setSearchParams({});
  };

  const rollRandomChallenge = (presetId = 'chaos_roulette') => {
    setIsChallengeModalOpen(false);
    setSearchParams({ seed: createRandomSeed(), preset: presetId });
  };

  const copyShareChallengeUrl = async () => {
    if (!session) return;
    const url = session.is_daily
      ? 'https://countrydle.online/world-challenge'
      : `https://countrydle.online/world-challenge?seed=${encodeURIComponent(session.seed)}&preset=${encodeURIComponent(session.preset_id)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Challenge link copied to clipboard.');
    } catch {
      toast.error('Could not copy link automatically.');
    }
  };

  if (isInitializing && !session) {
    return (
      <div role="status" className="flex h-[60vh] items-center justify-center gap-3 text-app-accent">
        <Loader2 className="animate-spin" size={24} aria-hidden="true" />
        <span className="text-sm font-mono text-app-text-secondary">Preparing World Challenge…</span>
      </div>
    );
  }

  if (sessionError || !session) {
    return (
      <div className="mx-auto flex h-[60vh] max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
        <ShieldAlert size={28} className="text-[#a84436]" />
        <p className="font-serif text-lg font-semibold text-app-text">Unable to load challenge</p>
        <p className="text-sm text-app-text-secondary">{sessionError || 'Please try again.'}</p>
        <button
          type="button"
          onClick={() => setSearchParams({})}
          className="rounded-sm bg-app-accent px-4 py-2 text-xs font-semibold text-white hover:bg-app-accent-hover cursor-pointer"
        >
          Retry Daily Challenge
        </button>
      </div>
    );
  }

  const sortedQuestions = [...questions].sort((a, b) => a.id - b.id);
  const showResultModal = isGameOver && !isResultDismissed;
  const sharePath = session.is_daily
    ? '/world-challenge'
    : `/world-challenge?seed=${encodeURIComponent(session.seed)}&preset=${encodeURIComponent(session.preset_id)}`;

  const allActiveRules = [...session.bans, ...session.twists];
  const inspectedRule = allActiveRules.find((r) => r.id === selectedRuleDetail) || null;

  const ruleBadgeSummary = [
    ...session.bans.map((b) => `🚫 ${b.short_label}`),
    ...session.twists.map((t) => `✦ ${t.short_label}`),
  ].join(' · ');

  const customShareText = (() => {
    const header = session.is_daily
      ? `Countrydle World Challenge · ${session.date}`
      : `Countrydle World Challenge · ${session.preset_name}`;
    const modeLine = `${session.preset_name} (${session.difficulty.toUpperCase()})`;
    const resultLine = won
      ? `Solved in ${validQuestionsCount}/${session.max_questions} questions, ${guesses.length}/${session.max_guesses} guesses`
      : `X/${session.max_guesses} guesses (${validQuestionsCount}/${session.max_questions} questions)`;
    const progressBar = won
      ? `${'🟩'.repeat(Math.min(validQuestionsCount, session.max_questions))}${'⬜'.repeat(Math.max(0, session.max_questions - validQuestionsCount))} 🎯`
      : '🟥'.repeat(session.max_guesses);
    const lines = [
      header,
      modeLine,
      ...(ruleBadgeSummary ? [ruleBadgeSummary] : []),
      resultLine,
      ...(won && points > 0 ? [`Score: ${points.toLocaleString('en-US')} pts`] : []),
      '',
      progressBar,
      '',
      `https://countrydle.online${sharePath}`,
    ];
    return lines.join('\n');
  })();

  return (
    <div className="relative flex-1 min-h-0 h-full w-full overflow-hidden bg-app-canvas font-sans select-none">
      {/* 1. Interactive World Map */}
      <div className="game-map-layer absolute inset-0 z-0 w-full">
        <ControlledMapBox
          eligibleCountries={countries}
          correctCountryName={isGameOver ? targetCountry?.name : undefined}
          onCountryCode={setRevealedFlag}
          className="h-full w-full rounded-none border-0 shadow-none"
          interaction={{
            entityMarkings,
            autoEntityMarkings,
            showAutoMarkings: session.auto_map_disabled ? false : showAutoMarkings,
            onToggleAutoMarkings: session.auto_map_disabled
              ? undefined
              : () => setShowAutoMarkings((prev) => !prev),
            activeMarkerColor,
            setActiveMarkerColor,
            handleEntityMapClick,
            clearMapMarkings: () => setEntityMarkings({}),
            isGameOver,
          }}
        />
      </div>

      {/* 2. Top Status HUD Bar */}
      <div className="game-status-bar pointer-events-none absolute inset-x-0 top-0 z-[1200] w-full md:inset-x-auto md:left-1/2 md:top-3 md:z-[1000] md:w-auto md:-translate-x-1/2 md:px-2 md:max-w-[calc(100vw-2rem)]">
        <div className="pointer-events-auto flex h-11 w-full items-stretch border-b border-app-border/15 bg-app-surface/95 text-xs font-mono text-app-text max-md:[@media(max-height:560px)]:h-8 md:h-9 md:w-auto md:divide-x md:divide-app-border/15 md:rounded-sm md:border md:border-app-border/20 md:bg-app-surface/95 md:shadow-sm md:backdrop-blur-md">
          <div className="hidden sm:flex items-center gap-2 px-3 text-xs text-app-text-secondary">
            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${session.is_daily ? 'bg-app-accent' : 'bg-[#355c7d]'}`} />
            <span className="font-semibold text-app-text truncate max-w-[11rem]">
              {session.is_daily ? `Daily · ${session.preset_name}` : session.preset_name}
            </span>
            <span className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${DIFFICULTY_STYLES[session.difficulty]}`}>
              {session.difficulty}
            </span>
          </div>

          <div className="flex flex-1 items-center justify-center gap-1.5 px-2 md:flex-none md:px-3">
            <span className="text-xs text-app-text-muted">Q:</span>
            <span className="font-semibold text-app-text">
              {remainingQuestions}
              <span className="text-[10px] text-app-text-muted">/{session.max_questions}</span>
            </span>
          </div>

          <div className="flex flex-1 items-center justify-center gap-1.5 px-2 md:flex-none md:px-3">
            <span className="text-xs text-app-text-muted">G:</span>
            <span className="font-semibold text-app-accent">
              {remainingGuesses}
              <span className="text-[10px] text-app-text-muted">/{session.max_guesses}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsChallengeModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 text-xs font-semibold text-app-accent hover:bg-app-surface-muted transition-colors cursor-pointer whitespace-nowrap"
            title="Switch challenge preset or roll Chaos Roulette"
          >
            <Dices size={14} aria-hidden="true" />
            <span className="hidden xs:inline sm:inline">Rules &amp; Roll</span>
          </button>

          {isGameOver && (
            <button
              type="button"
              onClick={() => setIsResultDismissed(false)}
              className="flex items-center gap-1.5 bg-app-accent/10 px-3 text-xs font-semibold text-app-accent hover:bg-app-accent/20 transition-colors cursor-pointer"
            >
              <Trophy size={13} />
              <span>Result</span>
            </button>
          )}
        </div>
      </div>

      {/* 3. Unified Deduction Notebook & Chat */}
      <div
        className={`pointer-events-none ${
          isChatOpen
            ? 'game-notebook-layer absolute inset-0 z-[1100] md:absolute md:inset-0 md:z-[1000]'
            : 'absolute inset-x-0 bottom-0 z-[995] w-full bg-app-surface/70 backdrop-blur-sm pb-[env(safe-area-inset-bottom)] md:absolute md:inset-x-auto md:left-4 md:bottom-4 md:z-[1000] md:w-fit md:max-w-[calc(100vw-2rem)] md:bg-transparent md:backdrop-blur-none md:pb-0'
        }`}
      >
        {!isChatOpen ? (
          <div className="pointer-events-auto flex w-full gap-2 border-t border-app-border/15 bg-app-surface-raised/75 p-1 shadow-sm md:block md:w-auto md:border md:border-app-border/20 md:bg-app-surface-raised md:p-0">
            <button
              type="button"
              onClick={() => { setUserSelectedTab('question'); setIsChatOpen(true); }}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-sm border border-app-border/20 bg-app-surface/80 px-3 font-mono text-xs text-app-text hover:bg-app-surface-muted/90 md:hidden"
            >
              Ask <span className="text-app-text-muted">{remainingQuestions}/{session.max_questions}</span>
            </button>
            <button
              type="button"
              onClick={() => { setUserSelectedTab('guess'); setIsChatOpen(true); }}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-sm border border-app-border/20 bg-app-surface/80 px-3 font-mono text-xs text-app-text hover:bg-app-surface-muted/90 md:hidden"
            >
              Guess <span className="text-app-accent">{remainingGuesses}/{session.max_guesses}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsChatOpen(true)}
              className="hidden min-h-11 items-center gap-2 rounded-sm border border-app-border/20 bg-app-surface-raised px-3 py-1.5 font-mono text-xs text-app-text md:flex cursor-pointer"
              aria-label="Open notebook"
            >
              <MessageSquare size={13} className="text-app-accent" />
              <span>Challenge Log</span>
              <span className="text-app-text font-semibold">Q: {validQuestionsCount}/{session.max_questions}</span>
              <span className="text-app-text-muted">·</span>
              <span className="text-app-accent font-semibold">G: {guesses.length}/{session.max_guesses}</span>
              <ChevronUp size={13} className="text-app-text-muted ml-0.5" />
            </button>
          </div>
        ) : (
          <div
            onWheel={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute inset-0 flex h-full flex-col overflow-hidden bg-app-surface-raised/70 backdrop-blur-[2px] shadow-sm md:inset-x-auto md:inset-y-auto md:left-4 md:bottom-4 md:h-[72vh] md:max-h-[76vh] md:w-[29rem] md:rounded-sm md:border md:border-app-border/25 md:bg-app-surface md:backdrop-blur-none md:pb-0"
          >
            {/* Active Rules Banner inside Notebook */}
            <div className="border-b border-app-border/20 bg-app-surface-muted/65 md:bg-app-surface-muted/70 px-3 py-2 shrink-0 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={`rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${DIFFICULTY_STYLES[session.difficulty]}`}>
                    {session.difficulty}
                  </span>
                  <span className="font-serif text-sm font-semibold text-app-text truncate">
                    {session.preset_name}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => rollRandomChallenge('chaos_roulette')}
                    className="inline-flex items-center gap-1 rounded-sm border border-app-border/40 bg-app-surface px-2 py-1 font-mono text-[10px] font-semibold text-app-accent hover:border-app-accent cursor-pointer"
                    title="Spin Chaos Roulette for a new country and ruleset"
                  >
                    <Dices size={11} aria-hidden="true" />
                    <span>Chaos Roll</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsChallengeModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-sm border border-app-border/40 bg-app-surface px-2 py-1 font-mono text-[10px] text-app-text-secondary hover:text-app-text cursor-pointer"
                  >
                    Presets
                  </button>
                </div>
              </div>

              {/* Rule Stamps */}
              <div className="flex flex-wrap items-center gap-1.5" aria-label="Active challenge rules">
                {session.bans.map((ban) => (
                  <button
                    key={ban.id}
                    type="button"
                    onClick={() => setSelectedRuleDetail((prev) => (prev === ban.id ? null : ban.id))}
                    title={ban.description}
                    className="inline-flex items-center gap-1 rounded-sm border border-[#a84436]/35 bg-[#a84436]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#a84436] dark:text-[#ea8a7c] hover:bg-[#a84436]/15 cursor-pointer"
                  >
                    <Ban size={10} aria-hidden="true" />
                    <span className="line-through decoration-[#a84436]/55">{ban.short_label}</span>
                  </button>
                ))}
                {session.twists.map((twist) => (
                  <button
                    key={twist.id}
                    type="button"
                    onClick={() => setSelectedRuleDetail((prev) => (prev === twist.id ? null : twist.id))}
                    title={twist.description}
                    className="inline-flex items-center gap-1 rounded-sm border border-[#9a6b2f]/35 bg-[#9a6b2f]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#9a6b2f] dark:text-[#e2b068] hover:bg-[#9a6b2f]/15 cursor-pointer"
                  >
                    <Sparkles size={10} aria-hidden="true" />
                    <span>{twist.short_label}</span>
                  </button>
                ))}
              </div>

              {inspectedRule && (
                <p className="rounded-sm border border-app-border/30 bg-app-surface px-2.5 py-1.5 text-[11px] leading-snug text-app-text-secondary">
                  <strong className="text-app-text">{inspectedRule.label}:</strong> {inspectedRule.description}
                </p>
              )}
            </div>

            {/* Notebook Tabbed Header */}
            <div className="flex items-center justify-between border-b border-app-border/15 bg-app-surface-raised/80 px-2 py-1 shrink-0 md:px-4 md:py-2.5 md:bg-app-surface">
              <div role="group" aria-label="Choose question or guess" className="flex items-center gap-1">
                <button
                  type="button"
                  aria-pressed={activeChatTab === 'questions'}
                  onClick={() => setUserSelectedTab('question')}
                  className={`flex min-h-10 items-center gap-1 rounded-sm px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                    activeChatTab === 'questions'
                      ? 'bg-app-surface-muted font-semibold text-app-text'
                      : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
                  }`}
                >
                  <MessageSquare size={12} className={`hidden md:block ${activeChatTab === 'questions' ? 'text-app-accent' : ''}`} />
                  <span>Questions</span>
                  <span className="font-mono text-[10px] text-app-text-muted">
                    ({validQuestionsCount}/{session.max_questions})
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={activeChatTab === 'guesses'}
                  onClick={() => setUserSelectedTab('guess')}
                  className={`flex min-h-10 items-center gap-1 rounded-sm px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                    activeChatTab === 'guesses'
                      ? 'bg-app-surface-muted font-semibold text-app-text'
                      : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
                  }`}
                >
                  <Target size={12} className={`hidden md:block ${activeChatTab === 'guesses' ? 'text-app-accent' : ''}`} />
                  <span>Guesses</span>
                  <span className="font-mono text-[10px] text-app-text-muted">
                    ({guesses.length}/{session.max_guesses})
                  </span>
                </button>
              </div>

              <BackToMapButton onClick={() => setIsChatOpen(false)} />
            </div>

            {/* Tab 1: Questions Stream */}
            {activeChatTab === 'questions' && (
              <div
                ref={questionsContainerRef}
                className={`flex-1 min-h-0 overflow-y-auto p-4 custom-scrollbar overscroll-contain space-y-3 ${
                  sortedQuestions.length === 0 && notices.length === 0 && !pendingQuestion && !session.starting_clue
                    ? 'flex flex-col justify-center'
                    : ''
                }`}
              >
                {session.starting_clue && (
                  <div className="rounded-sm border border-[#9a6b2f]/40 bg-[#9a6b2f]/10 px-3.5 py-2.5 text-xs shadow-sm">
                    <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#9a6b2f] dark:text-[#e2b068]">
                      <Sparkles size={12} aria-hidden="true" />
                      <span>Starting Dispatch Clue</span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-app-text">{session.starting_clue}</p>
                  </div>
                )}

                {sortedQuestions.length === 0 && notices.length === 0 && !pendingQuestion ? (
                  <div className="my-auto mx-auto flex w-full max-w-sm flex-col items-center justify-center text-center select-text py-4 space-y-2.5">
                    <div className="flex h-11 w-11 items-center justify-center rounded-sm border border-app-accent/20 bg-app-accent/10 text-app-accent shadow-sm">
                      <Dices size={20} aria-hidden="true" />
                    </div>
                    <p className="text-sm font-semibold text-app-text">{session.preset_name}</p>
                    <p className="text-xs leading-relaxed text-app-text-secondary max-w-xs">
                      {session.tagline} Ask a yes-or-no question below — banned topics won&apos;t cost a turn.
                    </p>
                  </div>
                ) : (
                  <QuestionChat
                    questions={sortedQuestions}
                    notices={notices}
                    mode="countrydle"
                    isGameOver={isGameOver}
                    isLoading={isSubmitting}
                    pendingQuestion={pendingQuestion}
                  />
                )}
              </div>
            )}

            {/* Tab 2: Guesses Stream */}
            {activeChatTab === 'guesses' && (
              <div
                ref={guessesContainerRef}
                className={`flex-1 min-h-0 overflow-y-auto p-3 space-y-2 text-xs custom-scrollbar overscroll-contain ${
                  guesses.length === 0 ? 'flex flex-col justify-center' : ''
                }`}
              >
                {guesses.length === 0 ? (
                  <div className="my-auto mx-auto w-full max-w-sm text-center text-app-text-secondary space-y-2.5 border border-dashed border-app-border/25 rounded-sm bg-app-surface-muted/70 md:bg-app-surface-muted p-5">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-sm border border-app-border/15 bg-app-surface-raised/75 md:bg-app-surface-raised text-app-text-secondary">
                      <Compass size={22} className="text-app-accent" aria-hidden="true" />
                    </div>
                    <p className="font-mono text-xs font-semibold text-app-text">No attempts logged</p>
                    <p className="text-xs text-app-text-secondary">
                      Submit country guesses when ready (max {session.max_guesses} {session.max_guesses === 1 ? 'try' : 'tries'}).
                    </p>
                    <div className="rounded-sm border border-app-border/15 bg-app-surface-raised/75 md:bg-app-surface-raised px-3 py-2 text-[11px] leading-relaxed text-app-text-secondary">
                      {session.compass_hints_disabled
                        ? 'No Compass Hints active: wrong guesses will not reveal distance or direction.'
                        : 'Each guess reveals the distance in kilometers and compass bearing to the target.'}
                    </div>
                  </div>
                ) : (
                  guesses.map((g, index) => {
                    const hasDistance = g.distance_km !== undefined && g.distance_km !== null && !g.answer;
                    const hasBearing = Boolean(g.bearing_direction && !g.answer);
                    return (
                      <div key={g.id} className="space-y-1 border-b border-app-border/10 pb-2 last:border-0 last:pb-0">
                        <div className="flex items-center justify-between font-mono text-xs text-app-text-muted">
                          <span>#{String(index + 1).padStart(2, '0')} · Location Attempt</span>
                        </div>
                        <div
                          className={`flex items-center justify-between gap-3 border-l-2 bg-app-surface-muted/80 md:bg-app-surface-muted px-3 py-2 rounded-r-sm ${
                            g.answer ? 'border-l-app-accent bg-app-accent/10' : 'border-l-rose-500/60'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {g.answer ? (
                              <Check size={14} className="text-app-accent shrink-0" />
                            ) : (
                              <X size={14} className="text-rose-600 shrink-0" />
                            )}
                            <span className="text-xs font-medium text-app-text truncate">{g.guess}</span>
                          </div>
                          {g.answer ? (
                            <span className="font-mono text-xs font-semibold text-app-accent">Correct</span>
                          ) : hasDistance ? (
                            <div className="flex items-center gap-1.5 font-mono text-[11px] shrink-0">
                              <span className={`rounded-sm border px-2 py-0.5 font-semibold ${getDistanceColor(g.distance_km!)}`}>
                                {g.distance_km!.toLocaleString('en-US')} km
                              </span>
                              {hasBearing && (
                                <span
                                  className="inline-flex items-center gap-0.5 rounded-sm border border-app-accent/30 bg-app-accent/10 px-1.5 py-0.5 text-app-accent font-semibold"
                                  title={`${g.bearing_direction} (${g.bearing_degrees}°)`}
                                >
                                  <span>{g.bearing_arrow || '↗'}</span>
                                  <span>{g.bearing_direction}</span>
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="font-mono text-[11px] text-rose-600/80">Incorrect</span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Composer or Post-game Footer */}
            {!isGameOver ? (
              <GameActionComposer
                activeAction={activeInputTab}
                onActionChange={setUserSelectedTab}
                showActionTabs={false}
              >
                {activeInputTab === 'question' ? (
                  <QuestionInput
                    onAsk={handleAsk}
                    isLoading={isSubmitting}
                    remainingQuestions={remainingQuestions}
                    placeholder={`Ask a yes/no clue (${remainingQuestions} left)…`}
                    mode="country"
                  />
                ) : (
                  <GuessInput
                    dropup={true}
                    countries={countries}
                    alreadyGuessedNames={guesses.map((g) => g.guess)}
                    alreadyGuessedIds={guesses.map((g) => g.country_id).filter(Boolean)}
                    onGuess={async (id, name) => handleGuess(name, Number(id))}
                    onWarning={handleGuessWarning}
                    onUnknownGuess={async (name) => handleGuess(name, 0)}
                    isLoading={isSubmitting}
                    remainingGuesses={remainingGuesses}
                    placeholder={`Guess the country (${remainingGuesses} left)…`}
                  />
                )}
              </GameActionComposer>
            ) : (
              <div className="flex items-center justify-between gap-2 border-t border-app-border/15 bg-app-surface-raised/80 backdrop-blur-[2px] md:bg-app-surface-raised md:backdrop-blur-none px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] md:pb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy size={16} className="text-amber-700 shrink-0" />
                  <span className="font-mono text-xs font-semibold text-app-text truncate">
                    {won ? 'Challenge cleared' : 'Challenge failed'}
                  </span>
                  {won && <span className="font-mono text-xs text-app-accent">{points} pts</span>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => rollRandomChallenge('chaos_roulette')}
                    className="inline-flex items-center gap-1 rounded-sm border border-app-border bg-app-surface px-2.5 py-1.5 font-mono text-xs font-semibold text-app-text hover:border-app-accent cursor-pointer"
                  >
                    <Dices size={13} aria-hidden="true" />
                    <span>New Roll</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsResultDismissed(false)}
                    className="rounded-sm bg-app-accent px-3 py-1.5 font-mono text-xs font-semibold text-white hover:bg-app-accent-hover transition-colors shadow-sm cursor-pointer"
                  >
                    Result
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4. Challenge Presets & Chaos Roulette Picker Modal */}
      {isChallengeModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="challenge-picker-title"
          className="fixed inset-0 z-[1500] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={() => setIsChallengeModalOpen(false)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-sm border border-app-border bg-app-surface shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-app-border bg-app-surface-muted/70 px-5 py-3.5">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-app-accent">
                  World Random Challenge
                </p>
                <h2 id="challenge-picker-title" className="font-serif text-xl font-semibold text-app-text">
                  Challenge Rules &amp; Presets
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsChallengeModalOpen(false)}
                aria-label="Close challenge picker"
                className="flex h-8 w-8 items-center justify-center rounded-sm border border-app-border/60 bg-app-surface text-app-text-secondary hover:text-app-text cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 custom-scrollbar">
              {/* Quick Actions */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={startDailyChallenge}
                  className={`inline-flex items-center gap-2 rounded-sm border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    session.is_daily
                      ? 'border-app-accent bg-app-accent text-white'
                      : 'border-app-border bg-app-surface-muted text-app-text hover:border-app-accent'
                  }`}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>Today&apos;s Daily Challenge</span>
                </button>
                <button
                  type="button"
                  onClick={() => rollRandomChallenge('chaos_roulette')}
                  className="inline-flex items-center gap-2 rounded-sm border border-[#355c7d]/40 bg-[#355c7d]/15 px-3.5 py-2 text-xs font-semibold text-[#355c7d] dark:text-[#86b6de] hover:bg-[#355c7d]/25 cursor-pointer"
                >
                  <Dices size={14} aria-hidden="true" />
                  <span>Spin Chaos Roulette</span>
                </button>
                <button
                  type="button"
                  onClick={() => void copyShareChallengeUrl()}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-sm border border-app-border bg-app-surface px-3 py-2 font-mono text-xs text-app-text-secondary hover:border-app-accent hover:text-app-text cursor-pointer"
                >
                  <Copy size={13} aria-hidden="true" />
                  <span>Share This Seed</span>
                </button>
              </div>

              {/* Active Round Rules Detail */}
              <div className="rounded-sm border border-app-border bg-app-surface-muted/50 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-app-text-muted">
                    Current Round · {session.preset_name}
                  </span>
                  <span className="font-mono text-[11px] text-app-text-muted">
                    Budget: {session.max_questions}Q / {session.max_guesses}G · Seed: {session.seed}
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs">
                  {allActiveRules.map((rule) => (
                    <li key={rule.id} className="flex items-start gap-2">
                      {rule.kind === 'ban' ? (
                        <Ban size={13} className="mt-0.5 shrink-0 text-[#a84436] dark:text-[#ea8a7c]" />
                      ) : (
                        <Sparkles size={13} className="mt-0.5 shrink-0 text-[#9a6b2f] dark:text-[#e2b068]" />
                      )}
                      <div>
                        <span className="font-semibold text-app-text">{rule.label}:</span>{' '}
                        <span className="text-app-text-secondary">{rule.description}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {/* All Curated Presets */}
              <div className="space-y-2.5">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-app-text-muted">
                  Pick Any Challenge Preset (Rolls New Random Country)
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {presets.map((preset) => {
                    const isCurrent = session.preset_id === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => rollRandomChallenge(preset.id)}
                        className={`flex flex-col rounded-sm border p-3.5 text-left transition-all hover:border-app-accent hover:bg-app-surface-muted/60 cursor-pointer ${
                          isCurrent ? 'border-app-accent bg-app-accent/5' : 'border-app-border bg-app-surface'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-serif text-base font-semibold text-app-text">{preset.name}</span>
                          <span className={`rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${DIFFICULTY_STYLES[preset.difficulty]}`}>
                            {preset.difficulty}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-app-text-secondary">{preset.tagline}</p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1">
                          {preset.bans.map((b) => (
                            <span key={b.id} className="rounded-sm bg-[#a84436]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#a84436] dark:text-[#ea8a7c]">
                              ⊘ {b.short_label}
                            </span>
                          ))}
                          {preset.twists.map((t) => (
                            <span key={t.id} className="rounded-sm bg-[#9a6b2f]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#9a6b2f] dark:text-[#e2b068]">
                              ✦ {t.short_label}
                            </span>
                          ))}
                          {preset.is_dynamic && (
                            <span className="rounded-sm bg-[#355c7d]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#355c7d] dark:text-[#86b6de]">
                              Dynamic roll
                            </span>
                          )}
                          <span className="ml-auto font-mono text-[10px] text-app-text-muted">
                            {preset.max_questions}Q · {preset.max_guesses}G
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Game Over Dashboard Overlay */}
      {isGameOver && showResultModal && (
        <GameResultDashboard
          mode="world_challenge"
          modeKind="qa"
          gameName={`World Challenge · ${session.preset_name}`}
          gamePath={sharePath}
          date={session.date}
          isDaily={session.is_daily}
          won={won}
          points={points}
          questionsAsked={validQuestionsCount}
          maxQuestions={session.max_questions}
          guessesMade={guesses.length}
          maxGuesses={session.max_guesses}
          targetLabel="The Mystery Country"
          targetName={targetCountry?.name || guesses.find((g) => g.answer)?.guess}
          targetCountryCode={targetCountry?.iso2 || revealedFlag}
          subtitle={
            won
              ? `Cleared ${session.preset_name}${ruleBadgeSummary ? ` (${ruleBadgeSummary})` : ''}!`
              : `Out of guesses in ${session.preset_name}. Review the clues or spin a fresh challenge.`
          }
          primaryAction={{
            label: 'Roll Chaos Roulette',
            onClick: () => rollRandomChallenge('chaos_roulette'),
            icon: <Dices size={15} aria-hidden="true" />,
          }}
          shareText={customShareText}
          shareTitle={`Countrydle World Challenge · ${session.preset_name}`}
          detailTabs={buildQADetailTabs({
            reportMode: 'countrydle',
            questions: sortedQuestions,
            guesses,
            notices,
          })}
          detailsTitle="Questions & Guesses"
          onClose={() => setIsResultDismissed(true)}
          closeLabel="Close and View Map"
        />
      )}
    </div>
  );
}
