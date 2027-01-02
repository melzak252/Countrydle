import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  Flag,
  HelpCircle,
  ListOrdered,
  Loader2,
  Lock,
  Map as MapIcon,
  MousePointerClick,
  Palette,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trophy,
  X,
} from 'lucide-react';
import AtlasLinkHardWalkthroughDemo from '../components/AtlasLinkHardWalkthroughDemo';
import AtlasLinkWalkthroughDemo from '../components/AtlasLinkWalkthroughDemo';
import { ControlledMapBox } from '../components/MapBox';
import GameResultDashboard from '../components/result-dashboard/GameResultDashboard';
import type { ResultDashboardDetailTab } from '../components/result-dashboard/types';
import { useDailyDate } from '../hooks/useDailyClock';
import { normalizeAutoKey, toggleMapMarking } from '../lib/mapMarkings';
import { isPrerenderCapture } from '../lib/pageMetadata';
import { atlasLinkService } from '../services/api';
import type { MapMarkerColor } from '../stores/gameStore';
import type {
  AtlasLinkCategory,
  AtlasLinkCategorySlot,
  AtlasLinkCountryOption,
  AtlasLinkDifficulty,
  AtlasLinkGuessRecord,
  AtlasLinkHeat,
  AtlasLinkMode,
  AtlasLinkRarity,
  AtlasLinkRevealStep,
  AtlasLinkTargetCountry,
} from '../types';

type MapNoteTool = MapMarkerColor | 'erase';

interface StoredDailyState {
  token: string;
  seed: string;
  date: string;
  difficulty?: AtlasLinkDifficulty;
  maxClicks: number;
  records: AtlasLinkGuessRecord[];
  categories: AtlasLinkCategorySlot[];
  flagClueUsed: boolean;
  candidateCountries?: string[];
  manualMarkings?: Record<string, MapMarkerColor>;
  hiddenAutoCountries?: string[];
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
  { id: 'history', title: 'History', clues: [], rarity: null, locked: false },
  { id: 'currency', title: 'Gov / Currency', clues: [], rarity: null, locked: false },
  { id: 'flag', title: 'Flag', clues: [], rarity: null, locked: false },
  { id: 'geo', title: 'Geo', clues: [], rarity: null, locked: false },
];

const SHORT_CATEGORY_LABEL: Record<AtlasLinkCategory, string> = {
  region: 'Region',
  language: 'Language',
  religion: 'Religion',
  water: 'Water',
  history: 'History',
  currency: 'Gov / Currency',
  flag: 'Flag',
  geo: 'Geo',
};

function normalizeLookup(value: string): string {
  return value
    .trim()
    .replace(/[łŁ]/g, 'L')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const HIGHLIGHT_STORAGE_KEY = 'atlas_link_highlight_matches';
const DIFFICULTY_STORAGE_KEY = 'atlas_link_difficulty';
const GUIDE_SEEN_KEY = 'atlas_link_guide_seen';
const HARD_GUIDE_SEEN_KEY = 'atlas_link_hard_guide_seen';

const HARD_NOTE_COLORS: ReadonlyArray<{
  color: MapMarkerColor;
  label: string;
  swatch: string;
  ring: string;
}> = [
  { color: 'blue', label: 'Blue (possible)', swatch: '#7793a1', ring: 'ring-[#7793a1]' },
  { color: 'red', label: 'Red (ruled out)', swatch: '#c77b63', ring: 'ring-[#c77b63]' },
  { color: 'green', label: 'Green (strong pick)', swatch: '#92ad78', ring: 'ring-[#92ad78]' },
  { color: 'orange', label: 'Orange (maybe)', swatch: '#d96b43', ring: 'ring-[#d96b43]' },
];

const DIFFICULTY_OPTIONS: ReadonlyArray<{
  id: AtlasLinkDifficulty;
  label: string;
  shortLabel: string;
  title: string;
  activeClass: string;
}> = [
  {
    id: 'easy',
    label: 'Easy',
    shortLabel: 'E',
    title: 'Easy: sharpest clues from click 1 + combined blue intersection',
    activeClass: 'bg-[#2a5942]/15 text-[#1f4d36] dark:bg-[#6ebd92]/20 dark:text-[#8be0b0]',
  },
  {
    id: 'normal',
    label: 'Normal',
    shortLabel: 'N',
    title: 'Normal: progressive clues (no filler) + combined blue intersection',
    activeClass: 'bg-[#9a6b2f]/15 text-[#7a5320] dark:bg-[#e2b068]/20 dark:text-[#f2c88a]',
  },
  {
    id: 'hard',
    label: 'Hard',
    shortLabel: 'H',
    title: 'Hard: progressive clues (no filler) + no auto-highlights (use Mark mode for manual notes)',
    activeClass: 'bg-[#a84436]/15 text-[#8c3226] dark:bg-[#ea8a7c]/20 dark:text-[#f2a69b]',
  },
];

function readStoredDifficulty(): AtlasLinkDifficulty {
  try {
    const raw = window.localStorage.getItem(DIFFICULTY_STORAGE_KEY);
    if (raw === 'easy' || raw === 'normal' || raw === 'hard') return raw;
  } catch {
    // Ignore storage errors
  }
  return 'normal';
}

function difficultyDisplayLabel(difficulty: AtlasLinkDifficulty): string {
  return difficulty === 'easy' ? 'Easy' : difficulty === 'hard' ? 'Hard' : 'Normal';
}

function heatToMarkerColor(heat: AtlasLinkHeat): MapMarkerColor {
  return heat === 'win' ? 'green' : 'yellow';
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
      return '🟥';
  }
}

function rarityDotClass(rarity: AtlasLinkRarity | null | undefined): string {
  switch (rarity) {
    case 'border':
      return 'bg-[#2a5942] dark:bg-[#6ebd92]';
    case 'rare':
      return 'bg-[#b88232] dark:bg-[#e2b068]';
    case 'uncommon':
    case 'common':
      return 'bg-[#355c7d] dark:bg-[#86b6de]';
    case 'fallback':
      return 'bg-[#a84436] dark:bg-[#ea8a7c]';
    default:
      return 'bg-app-text-muted/60';
  }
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
  const [mode, setMode] = useState<AtlasLinkMode>('daily');
  const [difficulty, setDifficulty] = useState<AtlasLinkDifficulty>('normal');
  const [endlessDifficulty, setEndlessDifficulty] = useState<AtlasLinkDifficulty>(() =>
    readStoredDifficulty(),
  );
  const [token, setToken] = useState('');
  const [seed, setSeed] = useState('');
  const [sessionDate, setSessionDate] = useState(today);
  const [maxClicks, setMaxClicks] = useState(8);
  const [countries, setCountries] = useState<AtlasLinkCountryOption[]>([]);
  const [records, setRecords] = useState<AtlasLinkGuessRecord[]>([]);
  const [categories, setCategories] = useState<AtlasLinkCategorySlot[]>(DEFAULT_CATEGORIES);
  const [flagClueUsed, setFlagClueUsed] = useState(false);
  const [candidateCountries, setCandidateCountries] = useState<string[]>([]);
  const [finalCandidates, setFinalCandidates] = useState<string[]>([]);
  const [revealSteps, setRevealSteps] = useState<AtlasLinkRevealStep[]>([]);
  const [showPostGamePool, setShowPostGamePool] = useState(false);
  const [isEndlessDossierOpen, setIsEndlessDossierOpen] = useState(false);
  const [endlessStats, setEndlessStats] = useState({
    played: 0,
    won: 0,
    streak: 0,
    bestStreak: 0,
  });
  const [manualMarkings, setManualMarkings] = useState<Record<string, MapMarkerColor>>({});
  const [hiddenAutoKeys, setHiddenAutoKeys] = useState<string[]>([]);
  const [isMarkMode, setIsMarkMode] = useState(false);
  const [activeNoteTool, setActiveNoteTool] = useState<MapNoteTool>('blue');
  const [showMatchingHighlight, setShowMatchingHighlight] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(HIGHLIGHT_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [pinnedClueKey, setPinnedClueKey] = useState<string | null>(null);
  const [isGameOver, setIsGameOver] = useState(false);
  const [won, setWon] = useState(false);
  const [points, setPoints] = useState(0);
  const [targetCountry, setTargetCountry] = useState<AtlasLinkTargetCountry | null>(null);
  const [isResultDismissed, setIsResultDismissed] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [candidateFilter, setCandidateFilter] = useState<string | null>(null);
  const [isHelpOpen, setIsHelpOpen] = useState<boolean>(() => {
    if (isPrerenderCapture()) return false;
    try {
      return window.localStorage.getItem(GUIDE_SEEN_KEY) !== 'true';
    } catch {
      return false;
    }
  });
  const [helpTab, setHelpTab] = useState<'basics' | 'marking' | 'hard'>('basics');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const startedAtRef = useRef<number>(Date.now());
  const dockRef = useRef<HTMLDivElement>(null);
  const ribbonScrollRef = useRef<HTMLDivElement>(null);

  const openHelp = useCallback(
    (tab?: 'basics' | 'marking' | 'hard') => {
      setHelpTab(tab ?? (difficulty === 'hard' ? 'hard' : 'basics'));
      setIsHelpOpen(true);
    },
    [difficulty],
  );

  const closeHelp = useCallback(() => {
    setIsHelpOpen(false);
    try {
      if (helpTab === 'hard') {
        window.localStorage.setItem(HARD_GUIDE_SEEN_KEY, 'true');
      } else {
        window.localStorage.setItem(GUIDE_SEEN_KEY, 'true');
      }
    } catch {
      // Ignore storage errors
    }
  }, [helpTab]);

  const toggleMatchingHighlight = useCallback(() => {
    setCandidateFilter(null);
    setShowMatchingHighlight((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(HIGHLIGHT_STORAGE_KEY, next ? 'true' : 'false');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const loadSession = useCallback(
    async (
      nextMode: AtlasLinkMode,
      nextDifficulty: AtlasLinkDifficulty,
      forceFresh = false,
      userSelectedDifficulty = false,
    ) => {
      const requestedDifficulty: AtlasLinkDifficulty =
        nextMode === 'daily' ? 'normal' : nextDifficulty;
      setLoading(true);
      setError(null);
      setSearchQuery('');
      setSearchOpen(false);
      setIsHistoryOpen(false);
      setCandidateFilter(null);
      setIsResultDismissed(false);
      setPinnedClueKey(null);
      setIsMarkMode(false);
      if (nextMode === 'endless') {
        setEndlessDifficulty(requestedDifficulty);
        try {
          window.localStorage.setItem(DIFFICULTY_STORAGE_KEY, requestedDifficulty);
        } catch {
          // Ignore storage errors
        }
      }
      try {
        const session = await atlasLinkService.getSession(nextMode, requestedDifficulty);
        const resolvedDiff: AtlasLinkDifficulty =
          nextMode === 'daily' ? 'normal' : (session.difficulty ?? requestedDifficulty);
        setMode(nextMode);
        setDifficulty(resolvedDiff);
        setActiveNoteTool('blue');
        setToken(session.token);
        setSeed(session.seed);
        setSessionDate(session.date);
        setMaxClicks(session.max_clicks);
        setCountries(session.countries);

        if (resolvedDiff === 'hard' && !isPrerenderCapture()) {
          try {
            const hardSeen = window.localStorage.getItem(HARD_GUIDE_SEEN_KEY) === 'true';
            const basicsSeen = window.localStorage.getItem(GUIDE_SEEN_KEY) === 'true';
            if (!hardSeen && (basicsSeen || userSelectedDifficulty)) {
              setHelpTab('hard');
              setIsHelpOpen(true);
            }
          } catch {
            // Ignore storage errors
          }
        }

        if (nextMode === 'daily' && !forceFresh) {
          const saved = readStoredDaily(session.date);
          // The old token format belongs to a different target selection policy.
          // Keep completed results, but only resume active rounds from this format.
          if (saved && saved.seed === session.seed && (saved.isGameOver || saved.token.startsWith('v2.'))) {
            setRecords(saved.records);
            setCategories(saved.categories.length ? saved.categories : session.categories);
            setFlagClueUsed(Boolean(saved.flagClueUsed));
            setCandidateCountries(
              resolvedDiff === 'hard'
                ? []
                : Array.isArray(saved.candidateCountries)
                  ? saved.candidateCountries
                  : [],
            );
            setManualMarkings(saved.manualMarkings ? saved.manualMarkings : {});
            setHiddenAutoKeys(
              resolvedDiff !== 'hard' && Array.isArray(saved.hiddenAutoCountries)
                ? saved.hiddenAutoCountries
                : [],
            );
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
        setCandidateCountries([]);
        setFinalCandidates([]);
        setRevealSteps([]);
        setShowPostGamePool(false);
        setIsEndlessDossierOpen(false);
        setManualMarkings({});
        setHiddenAutoKeys([]);
        setIsGameOver(false);
        setWon(false);
        setPoints(0);
        setTargetCountry(null);
        startedAtRef.current = Date.now();
      } catch {
        setError('Could not start Atlas Link right now.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadSession('daily', 'normal');
  }, [loadSession]);

  // Close dock popovers on outside click and How-to-Play modal on Escape
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (dockRef.current && !dockRef.current.contains(target)) {
        setSearchOpen(false);
        setIsHistoryOpen(false);
        setCandidateFilter(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCandidateFilter(null);
        if (isHelpOpen) {
          closeHelp();
        } else if (isGameOver && mode === 'endless' && !isResultDismissed) {
          setIsResultDismissed(true);
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isHelpOpen, closeHelp, isGameOver, mode, isResultDismissed]);

  const persistDaily = useCallback(
    (patch: Partial<StoredDailyState>) => {
      if (mode !== 'daily') return;
      writeStoredDaily({
        token,
        seed,
        date: sessionDate,
        difficulty,
        maxClicks,
        records,
        categories,
        flagClueUsed,
        candidateCountries,
        manualMarkings,
        hiddenAutoCountries: hiddenAutoKeys,
        isGameOver,
        won,
        points,
        targetCountry,
        startedAt: startedAtRef.current,
        ...patch,
      });
    },
    [
      candidateCountries,
      categories,
      difficulty,
      flagClueUsed,
      hiddenAutoKeys,
      isGameOver,
      manualMarkings,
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
      setCandidateFilter(null);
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
        const nextCandidates = Array.isArray(response.candidate_countries)
          ? response.candidate_countries
          : [];
        setRecords(nextRecords);
        setCategories(response.categories);
        setFlagClueUsed(response.flag_clue_used);
        setCandidateCountries(nextCandidates);
        setPinnedClueKey(null);
        setIsGameOver(response.is_game_over);
        setWon(response.won);
        setPoints(response.points);
        setTargetCountry(response.target_country);
        if (response.is_game_over) {
          const nextFinal = Array.isArray(response.final_candidates)
            ? response.final_candidates
            : [];
          const nextSteps = Array.isArray(response.reveal_steps)
            ? response.reveal_steps
            : [];
          setFinalCandidates(nextFinal);
          setRevealSteps(nextSteps);
          setShowPostGamePool(mode === 'endless' && nextFinal.length > 0);
          setIsEndlessDossierOpen(false);
          if (mode === 'endless') {
            setEndlessStats((prev) => {
              const nextStreak = response.won ? prev.streak + 1 : 0;
              return {
                played: prev.played + 1,
                won: prev.won + (response.won ? 1 : 0),
                streak: nextStreak,
                bestStreak: Math.max(prev.bestStreak, nextStreak),
              };
            });
          }
          setIsResultDismissed(false);
          setIsHistoryOpen(false);
          setIsMarkMode(false);
        }

        const nextManualMarkings = { ...manualMarkings };
        delete nextManualMarkings[cleaned.toUpperCase()];
        setManualMarkings(nextManualMarkings);

        const guessedAutoKey = normalizeAutoKey(cleaned);
        const nextHiddenAutoKeys = hiddenAutoKeys.filter((k) => k !== guessedAutoKey);
        setHiddenAutoKeys(nextHiddenAutoKeys);

        persistDaily({
          records: nextRecords,
          categories: response.categories,
          flagClueUsed: response.flag_clue_used,
          candidateCountries: nextCandidates,
          manualMarkings: nextManualMarkings,
          hiddenAutoCountries: nextHiddenAutoKeys,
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
    [guessedNormalized, hiddenAutoKeys, isGameOver, loading, manualMarkings, maxClicks, mode, persistDaily, records, submitting, token],
  );

  const handleGiveUp = useCallback(async () => {
    if (!token || isGameOver || submitting || loading) return;
    setSubmitting(true);
    setCandidateFilter(null);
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
      setCandidateCountries([]);
      const nextFinal = Array.isArray(response.final_candidates)
        ? response.final_candidates
        : [];
      const nextSteps = Array.isArray(response.reveal_steps)
        ? response.reveal_steps
        : [];
      setFinalCandidates(nextFinal);
      setRevealSteps(nextSteps);
      setShowPostGamePool(mode === 'endless' && nextFinal.length > 0);
      setIsEndlessDossierOpen(false);
      if (mode === 'endless') {
        setEndlessStats((prev) => ({
          played: prev.played + 1,
          won: prev.won,
          streak: 0,
          bestStreak: prev.bestStreak,
        }));
      }
      setPinnedClueKey(null);
      setIsGameOver(true);
      setWon(false);
      setPoints(0);
      setTargetCountry(response.target_country);
      setIsResultDismissed(false);
      setIsHistoryOpen(false);
      setIsMarkMode(false);

      persistDaily({
        categories: response.categories,
        flagClueUsed: response.flag_clue_used,
        candidateCountries: [],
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
  }, [isGameOver, loading, mode, persistDaily, records, submitting, token]);

  const shareText = useMemo(() => {
    const score = won ? `${records.length}/${maxClicks}` : `X/${maxClicks}`;
    const trail = records.map((r) => heatToEmoji(r.heat)).join('');
    const header =
      mode === 'daily'
        ? `Atlas Link · ${sessionDate} · ${score}`
        : `Atlas Link (${difficultyDisplayLabel(difficulty)}) · ${seed} · ${score}`;
    return trail
      ? `${header}\n${trail}\nhttps://countrydle.online/atlas-link`
      : `${header}\nhttps://countrydle.online/atlas-link`;
  }, [difficulty, maxClicks, mode, records, seed, sessionDate, won]);

  const handleCopyShare = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      toast.success('Result copied to clipboard!');
    } catch {
      toast.error('Could not copy result.');
    }
  }, [shareText]);

  const countryIsoByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of countries) {
      map.set(c.name, c.iso2);
    }
    return map;
  }, [countries]);

  const revealStepByClick = useMemo(() => {
    const map = new Map<number, AtlasLinkRevealStep>();
    for (const step of revealSteps) {
      map.set(step.click_number, step);
    }
    return map;
  }, [revealSteps]);

  const filteredCountries = useMemo(() => {
    const q = normalizeLookup(searchQuery);
    const available = countries.filter((c) => !guessedNormalized.has(normalizeLookup(c.name)));
    if (!q) return available.slice(0, 7);
    return available
      .filter((c) => normalizeLookup(c.name).includes(q))
      .sort((a, b) => {
        const aStarts = normalizeLookup(a.name).startsWith(q) ? 0 : 1;
        const bStarts = normalizeLookup(b.name).startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 7);
  }, [countries, guessedNormalized, searchQuery]);

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (filteredCountries.length > 0) {
      void handleGuess(filteredCountries[0].name);
    } else if (searchQuery.trim()) {
      void handleGuess(searchQuery.trim());
    }
  };

  const isHard = difficulty === 'hard';

  const handleManualMapMark = useCallback(
    (upperName: string, isSecondary = false) => {
      if (isGameOver || (!isMarkMode && !isSecondary)) return;
      if (guessedNormalized.has(normalizeLookup(upperName))) return;
      const autoKey = normalizeAutoKey(upperName);
      if (!isHard && activeNoteTool === 'erase') {
        if (manualMarkings[upperName]) {
          const nextManual = { ...manualMarkings };
          delete nextManual[upperName];
          setManualMarkings(nextManual);
          persistDaily({ manualMarkings: nextManual });
        } else {
          const nextHidden = hiddenAutoKeys.includes(autoKey)
            ? hiddenAutoKeys.filter((k) => k !== autoKey)
            : [...hiddenAutoKeys, autoKey];
          setHiddenAutoKeys(nextHidden);
          persistDaily({ hiddenAutoCountries: nextHidden });
        }
        return;
      }
      const paintColor: MapMarkerColor = activeNoteTool === 'erase' ? 'blue' : activeNoteTool;
      const nextManual = toggleMapMarking(manualMarkings, upperName, paintColor);
      const nextHidden = hiddenAutoKeys.includes(autoKey)
        ? hiddenAutoKeys.filter((k) => k !== autoKey)
        : hiddenAutoKeys;
      setManualMarkings(nextManual);
      if (nextHidden !== hiddenAutoKeys) {
        setHiddenAutoKeys(nextHidden);
      }
      persistDaily({ manualMarkings: nextManual, hiddenAutoCountries: nextHidden });
    },
    [
      activeNoteTool,
      guessedNormalized,
      hiddenAutoKeys,
      isGameOver,
      isHard,
      isMarkMode,
      manualMarkings,
      persistDaily,
    ],
  );

  const clearManualMarkings = useCallback(() => {
    setManualMarkings({});
    setHiddenAutoKeys([]);
    persistDaily({ manualMarkings: {}, hiddenAutoCountries: [] });
  }, [persistDaily]);

  // Color clicked countries on the map by clue heat (overlaying manual notes on all difficulties)
  const entityMarkings = useMemo(() => {
    const markings: Record<string, MapMarkerColor> = { ...manualMarkings };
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
  }, [manualMarkings, records]);

  const clueMatchesByKey = useMemo(() => {
    const map = new Map<string, { countries: string[]; clickNumber: number; label: string }>();
    for (const rec of records) {
      if (rec.correct || !rec.clue || rec.clue.is_dry_fallback) continue;
      const shortLabel = rec.clue.short_label;
      const matches = rec.clue.matching_countries;
      if (!shortLabel || !Array.isArray(matches) || matches.length === 0) continue;
      map.set(`${rec.clue.category}:${shortLabel}`, {
        countries: matches,
        clickNumber: rec.click_number,
        label: rec.clue.label,
      });
    }
    return map;
  }, [records]);

  const activeBlueCountries = useMemo(() => {
    if (isHard) return [];
    const source =
      pinnedClueKey && clueMatchesByKey.has(pinnedClueKey)
        ? clueMatchesByKey.get(pinnedClueKey)!.countries
        : candidateCountries;
    return source.filter((name) => !guessedNormalized.has(normalizeLookup(name)));
  }, [candidateCountries, clueMatchesByKey, guessedNormalized, isHard, pinnedClueKey]);

  const hiddenAutoSet = useMemo(() => new Set(hiddenAutoKeys), [hiddenAutoKeys]);
  const visibleBlueCountries = useMemo(
    () => activeBlueCountries.filter((name) => !hiddenAutoSet.has(normalizeAutoKey(name))),
    [activeBlueCountries, hiddenAutoSet],
  );
  const canListCandidates = !isGameOver && showMatchingHighlight && visibleBlueCountries.length > 0;
  const isCandidatesOpen = canListCandidates && candidateFilter !== null;
  const candidateQuery = visibleBlueCountries.length > 12
    ? normalizeLookup(candidateFilter?.trim() ?? '')
    : '';
  const listedCountries = useMemo(() => {
    if (!isCandidatesOpen) return [];
    return visibleBlueCountries
      .filter((name) => !candidateQuery || normalizeLookup(name).includes(candidateQuery))
      .sort((a, b) => a.localeCompare(b));
  }, [candidateQuery, isCandidatesOpen, visibleBlueCountries]);

  const toggleCandidates = () => {
    setSearchOpen(false);
    setIsHistoryOpen(false);
    setCandidateFilter((current) => current === null ? '' : null);
  };
  const unhighlightCandidate = (name: string) => {
    const nextHidden = [...hiddenAutoKeys, normalizeAutoKey(name)];
    setHiddenAutoKeys(nextHidden);
    persistDaily({ hiddenAutoCountries: nextHidden });
    if (visibleBlueCountries.length === 1) setCandidateFilter(null);
    else if (visibleBlueCountries.length === 13) setCandidateFilter('');
  };

  const isPostGamePoolVisibleOnMap =
    isGameOver && mode === 'endless' && showPostGamePool && finalCandidates.length > 0;

  const autoEntityMarkings = useMemo(() => {
    if (isPostGamePoolVisibleOnMap) {
      const targetNorm = targetCountry ? normalizeLookup(targetCountry.name) : '';
      const markings: Record<string, MapMarkerColor> = {};
      for (const name of finalCandidates) {
        const norm = normalizeLookup(name);
        if (guessedNormalized.has(norm) || (targetNorm && norm === targetNorm)) continue;
        markings[normalizeAutoKey(name)] = 'blue';
      }
      return markings;
    }
    if (isHard) return {};
    const markings: Record<string, MapMarkerColor> = {};
    for (const name of visibleBlueCountries) {
      markings[normalizeAutoKey(name)] = 'blue';
    }
    return markings;
  }, [
    finalCandidates,
    guessedNormalized,
    isHard,
    isPostGamePoolVisibleOnMap,
    targetCountry,
    visibleBlueCountries,
  ]);

  const mapInteraction = useMemo(
    () => ({
      entityMarkings,
      autoEntityMarkings,
      showAutoMarkings: isPostGamePoolVisibleOnMap
        ? true
        : !isHard && showMatchingHighlight && !isGameOver,
      onToggleAutoMarkings: isHard ? undefined : toggleMatchingHighlight,
      activeMarkerColor: (activeNoteTool === 'erase' ? 'red' : activeNoteTool) as MapMarkerColor,
      setActiveMarkerColor: (color: MapMarkerColor) => setActiveNoteTool(color),
      handleEntityMapClick: handleManualMapMark,
      clearMapMarkings: clearManualMarkings,
      isGameOver,
      isMarkMode: isMarkMode && !isGameOver,
    }),
    [
      activeNoteTool,
      autoEntityMarkings,
      clearManualMarkings,
      entityMarkings,
      handleManualMapMark,
      isGameOver,
      isHard,
      isMarkMode,
      isPostGamePoolVisibleOnMap,
      showMatchingHighlight,
      toggleMatchingHighlight,
    ],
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
  const CandidateCount = canListCandidates ? 'button' : 'span';
  const newestCategory =
    latestRecord && !latestRecord.correct && latestRecord.clue && !latestRecord.clue.is_dry_fallback
      ? latestRecord.clue.category
      : null;
  const newestShortLabel = useMemo(() => {
    if (!newestCategory || !latestRecord?.clue) return '';
    if (latestRecord.clue.short_label) return latestRecord.clue.short_label;
    const slot = categories.find((c) => c.id === newestCategory);
    return slot && slot.clues.length > 0 ? slot.clues[slot.clues.length - 1] : '';
  }, [categories, latestRecord, newestCategory]);

  const lastClickByCategory = useMemo(() => {
    const map = new Map<AtlasLinkCategory, number>();
    for (const rec of records) {
      if (rec.correct || !rec.clue || rec.clue.is_dry_fallback) continue;
      map.set(rec.clue.category, rec.click_number);
    }
    return map;
  }, [records]);

  const discoveredSlots = useMemo(() => {
    const nonEmpty = categories.filter((slot) => slot.clues.length > 0);
    return [...nonEmpty].sort((a, b) => {
      const aClick = lastClickByCategory.get(a.id) ?? -1;
      const bClick = lastClickByCategory.get(b.id) ?? -1;
      if (aClick !== bClick) return bClick - aClick;
      return 0;
    });
  }, [categories, lastClickByCategory]);

  const hasDiscovered = discoveredSlots.length > 0;
  const clicksUsed = records.length;
  const noteCount = Object.keys(manualMarkings).length + (isHard ? 0 : hiddenAutoKeys.length);
  const showResultModal = isGameOver && Boolean(targetCountry) && !isResultDismissed;

  useEffect(() => {
    if (ribbonScrollRef.current && records.length > 0) {
      ribbonScrollRef.current.scrollLeft = 0;
    }
  }, [records.length]);

  return (
    <div className="relative flex-1 min-h-0 h-full w-full overflow-hidden bg-app-canvas font-sans select-none">
      {/* 1. Full-Screen Map / 3D Globe */}
      <div
        className={`game-map-layer absolute inset-0 z-0 w-full ${
          hasDiscovered ? 'max-md:!top-[5rem]' : 'max-md:!top-10'
        }`}
      >
        <ControlledMapBox
          key={seed || mode}
          eligibleCountries={eligibleMapCountries}
          correctCountryName={isGameOver ? targetCountry?.name : undefined}
          interaction={mapInteraction}
          onCountryClick={isMarkMode ? undefined : (name) => void handleGuess(name)}
          hideMarkerControls
          className="h-full w-full rounded-none border-0 shadow-none"
        />
      </div>

      {/* 2. Top-Center Game Setup & Progress Pill */}
      <div
        className="game-status-bar pointer-events-none absolute inset-x-0 top-0 z-[1150] flex justify-center md:inset-x-auto md:left-1/2 md:top-3 md:z-[1000] md:-translate-x-1/2"
      >
        <div className="relative pointer-events-auto flex h-10 w-full items-stretch divide-x divide-app-border/15 border-b border-app-border/20 bg-app-surface/95 text-xs text-app-text shadow-sm backdrop-blur-md md:h-9 md:w-auto md:rounded-sm md:border md:border-app-border/25">
          {/* Daily / Endless */}
          <div role="group" aria-label="Game mode" className="flex items-stretch">
            <button
              type="button"
              onClick={() => void loadSession('daily', 'normal')}
              className={`px-2.5 text-[11px] font-semibold transition-colors cursor-pointer sm:px-3 ${
                mode === 'daily'
                  ? 'bg-[#2a5942] text-white'
                  : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
              }`}
            >
              Daily
            </button>
            <button
              type="button"
              onClick={() => void loadSession('endless', endlessDifficulty, true)}
              className={`border-l border-app-border/15 px-2.5 text-[11px] font-semibold transition-colors cursor-pointer sm:px-3 ${
                mode === 'endless'
                  ? 'bg-[#2a5942] text-white'
                  : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
              }`}
            >
              Endless
            </button>
          </div>

          {/* Difficulty selector (Endless mode only; Daily is always Normal) */}
          {mode === 'endless' && (
            <div role="group" aria-label="Difficulty" className="flex items-stretch">
              {DIFFICULTY_OPTIONS.map((opt, idx) => {
                const isActive = difficulty === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isActive}
                    title={opt.title}
                    onClick={() => {
                      void loadSession('endless', opt.id, true, true);
                    }}
                    className={`px-2 text-[11px] transition-colors cursor-pointer whitespace-nowrap sm:px-2.5 ${
                      idx > 0 ? 'border-l border-app-border/15' : ''
                    } ${
                      isActive
                        ? `${opt.activeClass} font-semibold`
                        : 'font-medium text-app-text-muted hover:bg-app-surface-muted hover:text-app-text'
                    }`}
                  >
                    <span className="sm:hidden">{opt.shortLabel}</span>
                    <span className="hidden sm:inline">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Click counter */}
          <div
            className="flex flex-1 items-center justify-center gap-1 px-3 font-mono font-semibold text-app-text md:flex-none"
            aria-label={`Clicks used: ${clicksUsed} of ${maxClicks}`}
          >
            <span className="hidden text-[10px] font-medium uppercase tracking-wider text-app-text-muted lg:inline">
              Clicks
            </span>
            <span>
              {clicksUsed}
              <span className="text-[11px] font-normal text-app-text-muted">/{maxClicks}</span>
            </span>
          </div>

          {/* Mobile-only compact session actions inside the full-width top bar */}
          {!isGameOver && !loading && (
            <button
              type="button"
              onClick={() => void handleGiveUp()}
              disabled={submitting}
              aria-label="Give up"
              title="Give up"
              className={`flex items-center gap-1 bg-[#a84436]/10 text-[11px] font-medium text-[#9c3226] transition-colors hover:bg-[#a84436]/20 dark:bg-[#ea8a7c]/15 dark:text-[#f2a69b] dark:hover:bg-[#ea8a7c]/25 disabled:opacity-50 cursor-pointer whitespace-nowrap md:hidden ${
                mode === 'endless' ? 'px-2' : 'px-2.5'
              }`}
            >
              <Flag size={12} aria-hidden="true" />
              <span className={mode === 'endless' ? 'hidden sm:inline' : undefined}>Give up</span>
            </button>
          )}
          {mode === 'endless' && (
            <button
              type="button"
              onClick={() => void loadSession('endless', difficulty, true)}
              disabled={loading || submitting}
              aria-label="New endless round"
              title="New endless round"
              className="flex items-center px-2 text-app-text-secondary transition-colors hover:bg-app-surface-muted hover:text-app-text disabled:opacity-50 cursor-pointer md:hidden"
            >
              <RefreshCw size={13} aria-hidden="true" />
            </button>
          )}
          {isGameOver && (
            <button
              type="button"
              onClick={() => setIsResultDismissed(false)}
              className="flex items-center gap-1 bg-[#2a5942]/15 px-2.5 text-[11px] font-semibold text-[#2a5942] dark:text-[#6ebd92] transition-colors hover:bg-[#2a5942]/20 cursor-pointer whitespace-nowrap md:hidden"
            >
              <Trophy size={12} aria-hidden="true" />
              <span>Result</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => (isHelpOpen ? closeHelp() : openHelp())}
            aria-label="How Atlas Link works"
            aria-expanded={isHelpOpen}
            className={`flex items-center justify-center px-2.5 transition-colors cursor-pointer md:hidden ${
              isHelpOpen
                ? 'bg-app-surface-muted text-app-text'
                : 'text-app-text-muted hover:bg-app-surface-muted hover:text-app-text'
            }`}
          >
            <HelpCircle size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 2b. Desktop Top-Right Session Actions Pill */}
      <div className="pointer-events-auto hidden md:flex md:absolute md:right-3 md:top-3 md:z-[1000] h-9 items-stretch divide-x divide-app-border/15 overflow-hidden rounded-sm border border-app-border/25 bg-app-surface/95 text-xs text-app-text shadow-sm backdrop-blur-md">
        {mode === 'endless' && (
          <button
            type="button"
            onClick={() => void loadSession('endless', difficulty, true)}
            disabled={loading || submitting}
            aria-label="New endless round"
            title="New endless round"
            className="flex items-center gap-1.5 px-2.5 text-[11px] font-medium text-app-text-secondary transition-colors hover:bg-app-surface-muted hover:text-app-text disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span className="hidden lg:inline">New</span>
          </button>
        )}
        {!isGameOver && !loading && (
          <button
            type="button"
            onClick={() => void handleGiveUp()}
            disabled={submitting}
            className="flex items-center gap-1.5 bg-[#a84436]/10 px-2.5 text-[11px] font-medium text-[#9c3226] transition-colors hover:bg-[#a84436]/20 dark:bg-[#ea8a7c]/15 dark:text-[#f2a69b] dark:hover:bg-[#ea8a7c]/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Flag size={12} aria-hidden="true" />
            <span>Give up</span>
          </button>
        )}
        {isGameOver && (
          <button
            type="button"
            onClick={() => setIsResultDismissed(false)}
            className="flex items-center gap-1.5 bg-[#2a5942]/15 px-3 text-[11px] font-semibold text-[#2a5942] dark:text-[#6ebd92] transition-colors hover:bg-[#2a5942]/20 cursor-pointer whitespace-nowrap"
          >
            <Trophy size={12} aria-hidden="true" />
            <span>Result</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => (isHelpOpen ? closeHelp() : openHelp())}
          aria-label="How Atlas Link works"
          aria-expanded={isHelpOpen}
          title="How to play"
          className={`flex items-center gap-1.5 px-2.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
            isHelpOpen
              ? 'bg-app-surface-muted text-app-text'
              : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
          }`}
        >
          <HelpCircle size={14} aria-hidden="true" />
          <span className="hidden lg:inline">How to play</span>
        </button>
      </div>

      {/* How-to-Play Modal with Animated Walkthrough */}
      {isHelpOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[2000] flex items-center justify-center overflow-y-auto p-2 sm:p-6 animate-in fade-in duration-200"
            style={{ maxHeight: 'var(--app-height, 100dvh)' }}
          >
            <div
              className="fixed inset-0 bg-app-canvas/85 backdrop-blur-sm cursor-pointer"
              onClick={closeHelp}
              aria-hidden="true"
            />
            <section
              role="dialog"
              aria-modal="true"
              aria-label="How to play Atlas Link"
              className="relative z-10 my-auto w-full max-w-3xl max-h-full sm:max-h-[calc(var(--app-height,100dvh)-3rem)] overflow-y-auto rounded-sm border border-app-border/20 bg-app-surface-raised p-4 sm:p-8 shadow-xl space-y-4 sm:space-y-6 text-app-text"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-app-border/15 pb-4 text-left">
                <div>
                  <h2 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-app-text">
                    {helpTab === 'marking'
                      ? 'Map Marking & Notes'
                      : helpTab === 'hard'
                        ? 'Hard Mode'
                        : 'How to play Atlas Link'}
                  </h2>
                  <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-app-text-secondary">
                    {helpTab === 'marking'
                      ? "Available on every difficulty — stripe the map to paint custom colors or unhighlight countries you've ruled out."
                      : helpTab === 'hard'
                        ? 'Endless Hard mode removes automatic blue highlights so every deduction is yours alone.'
                        : `Click countries on the map to uncover shared links with the hidden target and pinpoint it in ${maxClicks} clicks.`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeHelp}
                  aria-label="Close help"
                  title="Close"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm bg-app-surface-muted text-app-text-secondary transition-colors hover:bg-app-canvas hover:text-app-text cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-focus"
                >
                  <X size={16} />
                </button>
              </div>

              <div
                role="tablist"
                aria-label="Guide sections"
                className="flex items-center gap-1 border-b border-app-border/15"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={helpTab === 'basics'}
                  onClick={() => setHelpTab('basics')}
                  className={`-mb-px border-b-2 px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    helpTab === 'basics'
                      ? 'border-app-accent text-app-text'
                      : 'border-transparent text-app-text-muted hover:text-app-text'
                  }`}
                >
                  How to Play
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={helpTab === 'marking'}
                  onClick={() => setHelpTab('marking')}
                  className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    helpTab === 'marking'
                      ? 'border-app-accent text-app-text'
                      : 'border-transparent text-app-text-muted hover:text-app-text'
                  }`}
                >
                  <Pencil size={12} aria-hidden="true" />
                  <span>Marking</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={helpTab === 'hard'}
                  onClick={() => setHelpTab('hard')}
                  className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    helpTab === 'hard'
                      ? 'border-[#a84436] text-[#8c3226] dark:border-[#ea8a7c] dark:text-[#f2a69b]'
                      : 'border-transparent text-app-text-muted hover:text-app-text'
                  }`}
                >
                  <SlidersHorizontal size={12} aria-hidden="true" />
                  <span>Hard Mode</span>
                </button>
              </div>

              {helpTab === 'basics' ? (
                <div className="flex flex-col gap-4">
                  <div className="order-2 grid grid-cols-1 gap-3.5 md:order-1 md:grid-cols-3">
                    <div className="flex flex-col justify-between space-y-2 rounded-sm border border-app-border/15 bg-app-surface p-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-app-text-secondary">
                          <MousePointerClick size={15} className="shrink-0" aria-hidden="true" />
                          <span>1. Click to uncover links</span>
                        </div>
                        <p className="text-xs leading-relaxed text-app-text-secondary">
                          Click any country on the map (or search) to reveal a shared fact with the hidden target in {maxClicks} clicks.
                        </p>
                      </div>
                      <span className="block pt-1 font-mono text-[10px] text-app-accent">
                        Newest clue appears leftmost
                      </span>
                    </div>

                    <div className="flex flex-col justify-between space-y-2 rounded-sm border border-app-border/15 bg-app-surface p-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-app-text-secondary">
                          <Palette size={15} className="shrink-0" aria-hidden="true" />
                          <span>2. Blue vs. Yellow</span>
                        </div>
                        <p className="text-xs leading-relaxed text-app-text-secondary">
                          Yellow marks countries you already clicked. Blue highlights countries matching all your clues so far on <strong>Easy</strong> &amp; <strong>Normal</strong>. Use <strong>Mark</strong> (or right-click) anytime to unhighlight or paint your own notes.
                        </p>
                      </div>
                      <span className="block pt-1 font-mono text-[10px] text-app-accent">
                        Click any clue pill to inspect it
                      </span>
                    </div>

                    <div className="flex flex-col justify-between space-y-2 rounded-sm border border-app-border/15 bg-app-surface p-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-app-text-secondary">
                          <SlidersHorizontal size={15} className="shrink-0" aria-hidden="true" />
                          <span>3. Daily &amp; Endless</span>
                        </div>
                        <ul className="space-y-1 text-xs leading-relaxed text-app-text-secondary">
                          <li>
                            <strong>Daily</strong> uses <strong className="text-[#7a5320] dark:text-[#f2c88a]">Normal</strong> for fair comparison across all players.
                          </li>
                          <li>
                            <strong>Endless</strong> lets you switch between{' '}
                            <strong className="text-[#1f4d36] dark:text-[#8be0b0]">Easy</strong>,{' '}
                            <strong className="text-[#7a5320] dark:text-[#f2c88a]">Normal</strong>, and{' '}
                            <strong className="text-[#8c3226] dark:text-[#f2a69b]">Hard</strong> (no auto-blue + Mark paint tool).
                          </li>
                        </ul>
                      </div>
                      <span className="block pt-1 font-mono text-[10px] text-app-accent">
                        Same daily puzzle for everyone
                      </span>
                    </div>
                  </div>

                  <div className="order-1 md:order-2">
                    <AtlasLinkWalkthroughDemo compact />
                  </div>
                </div>
              ) : helpTab === 'marking' ? (
                <div className="flex flex-col gap-4">
                  <div className="order-2 grid grid-cols-1 gap-3.5 md:order-1 md:grid-cols-3">
                    <div className="flex flex-col justify-between space-y-2 rounded-sm border border-app-border/15 bg-app-surface p-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-app-text-secondary">
                          <Pencil size={15} className="shrink-0" aria-hidden="true" />
                          <span>1. Mark mode (stripes)</span>
                        </div>
                        <p className="text-xs leading-relaxed text-app-text-secondary">
                          Click <strong>Mark</strong> in the bottom bar to stripe unmarked countries. Paint with <strong>Blue</strong>, <strong>Red</strong>, <strong>Green</strong>, or <strong>Orange</strong> freely without using clicks.
                        </p>
                      </div>
                      <span className="block pt-1 font-mono text-[10px] text-app-accent">
                        Click Done to guess again
                      </span>
                    </div>

                    <div className="flex flex-col justify-between space-y-2 rounded-sm border border-app-border/15 bg-app-surface p-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-app-text-secondary">
                          <EyeOff size={15} className="shrink-0" aria-hidden="true" />
                          <span>2. Unhighlight blue matches</span>
                        </div>
                        <p className="text-xs leading-relaxed text-app-text-secondary">
                          On <strong>Easy</strong> &amp; <strong>Normal</strong>, pick the <strong>Unhighlight (eye-off)</strong> tool to hide blue countries you&apos;ve ruled out (e.g. after a &quot;nothing in common&quot; click).
                        </p>
                      </div>
                      <span className="block pt-1 font-mono text-[10px] text-app-accent">
                        Updates your Highlight count live
                      </span>
                    </div>

                    <div className="flex flex-col justify-between space-y-2 rounded-sm border border-app-border/15 bg-app-surface p-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-app-text-secondary">
                          <MousePointerClick size={15} className="shrink-0" aria-hidden="true" />
                          <span>3. Quick shortcut</span>
                        </div>
                        <p className="text-xs leading-relaxed text-app-text-secondary">
                          Tap <strong>Mark</strong> on mobile, or right-click any country on desktop to toggle your active note tool immediately—even while Mark mode is off.
                        </p>
                      </div>
                      <span className="block pt-1 font-mono text-[10px] text-app-accent">
                        Notes save automatically
                      </span>
                    </div>
                  </div>

                  <div className="order-1 md:order-2">
                    <AtlasLinkHardWalkthroughDemo key="marking-demo" variant="marking" compact />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  <div className="order-2 grid grid-cols-1 gap-3.5 md:order-1 md:grid-cols-3">
                    <div className="flex flex-col justify-between space-y-2 rounded-sm border border-app-border/15 bg-app-surface p-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-app-text-secondary">
                          <SlidersHorizontal size={15} className="shrink-0" aria-hidden="true" />
                          <span>1. No auto-blue</span>
                        </div>
                        <p className="text-xs leading-relaxed text-app-text-secondary">
                          Hard mode uses the progressive clue ladder without blue highlights or candidate counts. It also skips trivia clues such as Olympic medals, space travel, and wildlife.
                        </p>
                      </div>
                      <span className="block pt-1 font-mono text-[10px] text-app-accent">
                        Pure map deduction
                      </span>
                    </div>

                    <div className="flex flex-col justify-between space-y-2 rounded-sm border border-app-border/15 bg-app-surface p-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-app-text-secondary">
                          <Pencil size={15} className="shrink-0" aria-hidden="true" />
                          <span>2. Track clues with Mark</span>
                        </div>
                        <p className="text-xs leading-relaxed text-app-text-secondary">
                          Pair Hard mode with the <strong>Mark</strong> paint tool (4 colors) to build your own candidate map as clues narrow the world down.
                        </p>
                      </div>
                      <span className="block pt-1 font-mono text-[10px] text-app-accent">
                        Zero clicks spent marking
                      </span>
                    </div>

                    <div className="flex flex-col justify-between space-y-2 rounded-sm border border-app-border/15 bg-app-surface p-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-app-text-secondary">
                          <Trophy size={15} className="shrink-0" aria-hidden="true" />
                          <span>3. Endless mode challenge</span>
                        </div>
                        <p className="text-xs leading-relaxed text-app-text-secondary">
                          Daily is always Normal for fair leaderboard comparison. Switch to <strong>Endless → Hard</strong> anytime for the toughest challenge.
                        </p>
                      </div>
                      <span className="block pt-1 font-mono text-[10px] text-app-accent">
                        Available in Endless mode
                      </span>
                    </div>
                  </div>

                  <div className="order-1 md:order-2">
                    <AtlasLinkHardWalkthroughDemo key="hard-demo" variant="hard" compact />
                  </div>
                </div>
              )}

              <div className="flex flex-col items-center justify-between gap-4 border-t border-app-border/15 pt-4 sm:flex-row">
                <p className="text-center font-mono text-xs text-app-text-muted sm:text-left">
                  New daily puzzle at 00:00 UTC · Reopen anytime via (?)
                </p>
                <button
                  type="button"
                  onClick={closeHelp}
                  className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-sm bg-app-accent px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-app-accent-hover cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-focus sm:w-auto"
                >
                  <span>{helpTab === 'hard' ? "Got it, let's play Hard" : "Got it, let's play"}</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </section>
          </div>,
          document.body,
        )}

      {/* 3. Discovered Clues Ribbon (single clean horizontal row, newest leftmost) */}
      {hasDiscovered && (
        <section
          aria-label="Discovered clues"
          className="pointer-events-none absolute inset-x-0 top-10 z-[1100] bg-app-canvas/85 px-2 py-1.5 backdrop-blur-sm md:top-14 md:left-1/2 md:right-auto md:w-fit md:max-w-[calc(100vw-2rem)] md:-translate-x-1/2 md:bg-transparent md:px-0 md:py-0 md:backdrop-blur-none"
        >
          <div
            ref={ribbonScrollRef}
            className="pointer-events-auto flex flex-nowrap items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {discoveredSlots.map((slot) => {
              const isNewestCategory = newestCategory === slot.id;
              const orderedClues = [...slot.clues].reverse();
              return (
                <div
                  key={slot.id}
                  data-category-slot={slot.id}
                  data-newest={isNewestCategory ? 'true' : undefined}
                  className={`flex shrink-0 items-center gap-1.5 rounded-sm border bg-app-surface/95 px-2.5 py-1 text-[11px] shadow-sm backdrop-blur-md transition-colors ${
                    isNewestCategory
                      ? 'border-[#2a5942]/55 ring-1 ring-[#2a5942]/20 dark:border-[#6ebd92]/55 dark:ring-[#6ebd92]/20'
                      : 'border-app-border/25'
                  }`}
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${rarityDotClass(slot.rarity)}`}
                    aria-hidden="true"
                  />
                  <span className="whitespace-nowrap text-app-text-muted">
                    {SHORT_CATEGORY_LABEL[slot.id]}
                  </span>
                  <div className="flex items-center gap-1">
                    {orderedClues.map((clueLabel, idx) => {
                      const clueKey = `${slot.id}:${clueLabel}`;
                      const isNewestClue =
                        isNewestCategory && clueLabel === newestShortLabel;
                      const isPinned = !isHard && pinnedClueKey === clueKey;
                      const hasFilterData = !isHard && clueMatchesByKey.has(clueKey);
                      return (
                        <span key={clueKey} className="flex items-center gap-1">
                          {idx > 0 && (
                            <span className="text-app-text-muted/60" aria-hidden="true">
                              ·
                            </span>
                          )}
                          {hasFilterData ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPinnedClueKey((prev) =>
                                  prev === clueKey ? null : clueKey,
                                )
                              }
                              aria-pressed={isPinned}
                              title={
                                isPinned
                                  ? 'Showing countries for this clue — click to show all combined'
                                  : 'Click to highlight countries matching this clue in blue'
                              }
                              className={`flex items-center gap-1 whitespace-nowrap rounded-[2px] px-1 py-0.5 font-semibold transition-colors cursor-pointer ${
                                isPinned
                                  ? 'bg-[#355c7d]/20 text-[#284966] ring-1 ring-[#355c7d]/60 dark:bg-[#355c7d]/30 dark:text-[#86b6de]'
                                  : isNewestClue
                                    ? 'bg-[#2a5942]/15 text-[#1f4d36] dark:bg-[#6ebd92]/20 dark:text-[#8be0b0] hover:bg-[#2a5942]/25'
                                    : 'text-app-text hover:bg-app-surface-muted'
                              }`}
                            >
                              <span>{clueLabel}</span>
                              {isNewestClue && (
                                <span className="rounded-[2px] bg-[#2a5942] px-1 py-[1px] font-mono text-[8px] font-bold uppercase tracking-wider text-white dark:bg-[#6ebd92] dark:text-[#0f2419]">
                                  New
                                </span>
                              )}
                            </button>
                          ) : (
                            <span
                              className={`flex items-center gap-1 whitespace-nowrap font-semibold ${
                                isNewestClue
                                  ? 'rounded-[2px] bg-[#2a5942]/15 px-1 py-0.5 text-[#1f4d36] dark:bg-[#6ebd92]/20 dark:text-[#8be0b0]'
                                  : 'text-app-text'
                              }`}
                            >
                              <span>{clueLabel}</span>
                              {isNewestClue && (
                                <span className="rounded-[2px] bg-[#2a5942] px-1 py-[1px] font-mono text-[8px] font-bold uppercase tracking-wider text-white dark:bg-[#6ebd92] dark:text-[#0f2419]">
                                  New
                                </span>
                              )}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                  {slot.id === 'flag' && slot.locked && (
                    <Lock size={9} className="shrink-0 text-app-text-muted" aria-label="Max 1 flag clue used" />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Error Banner */}
      {error && (
        <div className="pointer-events-auto absolute left-1/2 top-24 z-[1200] flex -translate-x-1/2 items-center gap-3 rounded-sm border border-[#a84436]/45 bg-app-surface/95 px-4 py-2 text-xs text-[#9c3b2e] dark:text-[#ea8a7c] shadow-lg backdrop-blur-md">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadSession(mode, difficulty, true)}
            className="flex items-center gap-1 border border-current px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
          >
            <RotateCcw size={11} aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {/* 4. Single Compact Bottom Center Dock */}
      <div
        ref={dockRef}
        onWheel={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[1120] flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] md:absolute md:bottom-4 md:z-[1050] md:pb-0"
      >
        <div
          className={`pointer-events-auto relative w-full max-w-[520px] rounded-sm border bg-app-surface/95 shadow-lg backdrop-blur-md transition-colors ${
            !isGameOver && isMarkMode
              ? 'border-[#2a5942]/60 ring-1 ring-[#2a5942]/25 dark:border-[#6ebd92]/60 dark:ring-[#6ebd92]/25'
              : 'border-app-border/25'
          }`}
        >
          {isCandidatesOpen && (
            <div
              role="region"
              aria-label="Highlighted countries"
              className="absolute bottom-full inset-x-0 z-[1255] mb-1.5 flex max-h-64 flex-col overflow-hidden rounded-sm border border-app-border/30 bg-app-surface/[0.98] shadow-xl backdrop-blur-md"
            >
              <div className="flex items-center gap-2 border-b border-app-border/15 px-3 py-1.5 text-xs font-semibold">
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#355c7d] dark:bg-[#86b6de]" />
                <span className="min-w-0 flex-1 truncate">
                  {pinnedClueKey ? `Matching “${clueMatchesByKey.get(pinnedClueKey)?.label}”` : 'Highlighted countries'} ({visibleBlueCountries.length})
                </span>
                {pinnedClueKey && (
                  <button type="button" className="shrink-0 hover:underline" onClick={() => {
                    setPinnedClueKey(null);
                    setCandidateFilter('');
                  }}>Show all</button>
                )}
                <button type="button" aria-label="Close highlighted countries" className="p-1" onClick={() => setCandidateFilter(null)}>
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
              {visibleBlueCountries.length > 12 && (
                <input
                  aria-label="Filter highlighted countries"
                  placeholder="Filter highlighted…"
                  value={candidateFilter ?? ''}
                  onChange={(event) => setCandidateFilter(event.target.value)}
                  className="border-b border-app-border/15 bg-transparent px-3 py-2 text-xs"
                />
              )}
              <ul className="min-h-0 overflow-y-auto custom-scrollbar">
                {listedCountries.map((name) => {
                  const iso2 = countryIsoByName.get(name);
                  return (
                    <li key={name} className="flex items-center gap-2 border-b border-app-border/10 px-3 py-1.5 text-xs">
                      {iso2 && <img src={`https://flagcdn.com/w40/${iso2}.png`} alt="" loading="lazy" className="h-3.5 w-5 shrink-0 object-cover" />}
                      <span className="min-w-0 flex-1">{name}</span>
                      <button
                        type="button"
                        aria-label={isMarkMode ? `Unhighlight ${name}` : `Guess ${name}`}
                        disabled={submitting}
                        onClick={() => isMarkMode ? unhighlightCandidate(name) : void handleGuess(name)}
                        className="inline-flex items-center gap-1 rounded-sm border border-app-border/25 px-2 py-1 hover:bg-app-surface-muted disabled:opacity-60"
                      >
                        {isMarkMode ? <><EyeOff size={12} aria-hidden="true" /> Hide</> : 'Guess'}
                      </button>
                    </li>
                  );
                })}
                {listedCountries.length === 0 && <li className="px-3 py-2 text-xs text-app-text-muted">No matching countries.</li>}
              </ul>
            </div>
          )}

          {/* History Popover (dropup, closed by default) */}
          {isHistoryOpen && records.length > 0 && (
            <div
              role="region"
              aria-label="Guess history"
              className="absolute bottom-full left-0 right-0 z-[1250] mb-1.5 max-h-60 overflow-y-auto rounded-sm border border-app-border/30 bg-app-surface/[0.98] shadow-xl backdrop-blur-md custom-scrollbar"
            >
              <div className="sticky top-0 flex items-center justify-between border-b border-app-border/15 bg-app-surface px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-app-text-muted">
                <span>History ({records.length}/{maxClicks})</span>
                <button
                  type="button"
                  onClick={() => setIsHistoryOpen(false)}
                  aria-label="Close history"
                  className="p-0.5 hover:text-app-text cursor-pointer"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
              <ol className="divide-y divide-app-border/10">
                {[...records].reverse().map((rec) => (
                  <li key={rec.click_number} className="flex items-start gap-2 px-3 py-2 text-xs">
                    <span className="mt-0.5 w-5 shrink-0 font-mono text-[10px] text-app-text-muted">
                      #{rec.click_number}
                    </span>
                    {rec.iso2 && (
                      <img
                        src={`https://flagcdn.com/w40/${rec.iso2}.png`}
                        alt=""
                        className="mt-0.5 h-3.5 w-5 shrink-0 border border-app-border/20 object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1 leading-snug text-app-text-secondary">
                      <span className="font-semibold text-app-text">{rec.country_name}</span>
                      <span className="mx-1.5 text-app-text-muted">·</span>
                      <span>{rec.correct ? 'Target found!' : rec.clue?.label}</span>
                      {!rec.correct && rec.clue?.shared_count != null && (
                        <span className="ml-1 font-mono text-[10px] text-app-text-muted">
                          ({rec.clue.shared_count})
                        </span>
                      )}
                    </div>
                    {!isHard && rec.candidates_before != null && rec.candidates_after != null && (
                      <span
                        title={`Highlighted countries: ${rec.candidates_before} → ${rec.candidates_after}`}
                        aria-label={`Highlighted countries changed from ${rec.candidates_before} to ${rec.candidates_after}`}
                        className={`ml-auto mt-0.5 flex shrink-0 items-center gap-1 rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          rec.correct
                            ? 'bg-[#2a5942]/15 text-[#1f4d36] dark:bg-[#6ebd92]/20 dark:text-[#8be0b0]'
                            : 'bg-[#355c7d]/15 text-[#284966] dark:bg-[#355c7d]/30 dark:text-[#86b6de]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            rec.correct
                              ? 'bg-[#2a5942] dark:bg-[#6ebd92]'
                              : 'bg-[#355c7d] dark:bg-[#86b6de]'
                          }`}
                        />
                        {rec.candidates_before}→{rec.candidates_after}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Autocomplete Dropdown (dropup) */}
          {searchOpen && !isGameOver && filteredCountries.length > 0 && (
            <ul
              role="listbox"
              aria-label="Matching countries"
              className="absolute bottom-full left-0 right-0 z-[1260] mb-1.5 max-h-56 overflow-y-auto rounded-sm border border-app-border/30 bg-app-surface/[0.98] shadow-xl backdrop-blur-md"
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

          {/* Client-side Mark / Unhighlight palette (available on all difficulties) */}
          {!isGameOver && isMarkMode && (
            <div
              role="toolbar"
              aria-label="Map note colors"
              className="flex items-center justify-between gap-2 border-b border-app-border/15 px-3 py-1.5 text-xs"
            >
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-app-text-muted">Paint:</span>
                <div className="flex items-center gap-1.5">
                  {!isHard && (
                    <>
                      <button
                        type="button"
                        aria-pressed={activeNoteTool === 'erase'}
                        aria-label="Unhighlight / Erase"
                        title="Unhighlight blue countries or erase manual notes"
                        onClick={() => setActiveNoteTool('erase')}
                        className={`flex h-6 w-6 items-center justify-center rounded-sm border transition-all cursor-pointer ${
                          activeNoteTool === 'erase'
                            ? 'border-app-text bg-app-surface-muted text-app-text ring-1 ring-app-border/50'
                            : 'border-app-border/25 text-app-text-muted hover:border-app-border/50 hover:text-app-text'
                        }`}
                      >
                        <EyeOff size={13} aria-hidden="true" />
                      </button>
                      <span className="h-4 w-px bg-app-border/20" aria-hidden="true" />
                    </>
                  )}
                  {HARD_NOTE_COLORS.map((opt) => {
                    const isSelected = activeNoteTool === opt.color;
                    return (
                      <button
                        key={opt.color}
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={opt.label}
                        title={opt.label}
                        onClick={() => setActiveNoteTool(opt.color)}
                        className={`flex h-6 w-6 items-center justify-center rounded-sm border transition-all cursor-pointer ${
                          isSelected
                            ? `border-app-text bg-app-surface-muted ring-1 ${opt.ring}`
                            : 'border-app-border/25 hover:border-app-border/50'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-3.5 w-3.5 rounded-full"
                          style={{ backgroundColor: opt.swatch }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={clearManualMarkings}
                  disabled={noteCount === 0}
                  aria-label="Clear map notes"
                  className="flex items-center gap-1 rounded-sm px-2 py-1 text-[11px] font-medium text-app-text-secondary transition-colors hover:bg-app-surface-muted hover:text-app-text disabled:opacity-40 cursor-pointer"
                >
                  <Eraser size={12} aria-hidden="true" />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsMarkMode(false)}
                  className="rounded-sm bg-[#2a5942]/15 px-2 py-1 text-[11px] font-semibold text-[#1f4d36] transition-colors hover:bg-[#2a5942]/25 dark:bg-[#6ebd92]/20 dark:text-[#8be0b0] cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* Latest Clue Line (only after at least 1 click) */}
          {latestRecord && (
            <div
              aria-live="polite"
              className="flex items-start justify-between gap-2 border-b border-app-border/15 px-3 py-1.5 text-xs"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2">
                {latestRecord.iso2 && (
                  <img
                    src={`https://flagcdn.com/w40/${latestRecord.iso2}.png`}
                    alt=""
                    className="mt-0.5 h-3.5 w-5 shrink-0 border border-app-border/20 object-cover"
                  />
                )}
                <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug text-app-text-secondary">
                  <span className="font-semibold text-app-text">
                    {latestRecord.country_name}
                  </span>
                  <span className="text-app-text-muted">→</span>
                  <span>
                    {latestRecord.correct
                      ? `Found in ${latestRecord.click_number}/${maxClicks}!`
                      : latestRecord.clue?.label}
                  </span>
                  {!latestRecord.correct && latestRecord.clue?.shared_count != null && (
                    <span className="hidden shrink-0 font-mono text-[10px] text-app-text-muted sm:inline">
                      ({latestRecord.clue.shared_count})
                    </span>
                  )}
                  {!isHard &&
                    latestRecord.candidates_before != null &&
                    latestRecord.candidates_after != null && (
                      <CandidateCount
                        {...(canListCandidates ? { type: 'button', onClick: toggleCandidates, 'aria-expanded': isCandidatesOpen } as const : {})}
                        title={`Highlighted countries: ${latestRecord.candidates_before} → ${latestRecord.candidates_after}`}
                        aria-label={`Highlighted countries changed from ${latestRecord.candidates_before} to ${latestRecord.candidates_after}`}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          latestRecord.correct
                            ? 'bg-[#2a5942]/15 text-[#1f4d36] dark:bg-[#6ebd92]/20 dark:text-[#8be0b0]'
                            : 'bg-[#355c7d]/15 text-[#284966] dark:bg-[#355c7d]/30 dark:text-[#86b6de]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            latestRecord.correct
                              ? 'bg-[#2a5942] dark:bg-[#6ebd92]'
                              : 'bg-[#355c7d] dark:bg-[#86b6de]'
                          }`}
                        />
                        {latestRecord.candidates_before}→{latestRecord.candidates_after}
                      </CandidateCount>
                    )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setCandidateFilter(null);
                  setIsHistoryOpen((prev) => !prev);
                }}
                aria-expanded={isHistoryOpen}
                className="flex shrink-0 items-center gap-1 font-mono text-[10px] font-medium text-app-text-muted hover:text-app-text cursor-pointer"
              >
                <span>History ({records.length})</span>
                {isHistoryOpen ? (
                  <ChevronDown size={12} aria-hidden="true" />
                ) : (
                  <ChevronUp size={12} aria-hidden="true" />
                )}
              </button>
            </div>
          )}

          {/* Search Input or Compact Game Over Row */}
          {!isGameOver ? (
            <form onSubmit={handleSearchSubmit} className="flex items-stretch">
              {/* Map Tool Toggles: Highlight (Easy/Normal) + Mark/Unhighlight (all modes) */}
              {!isHard && (
                <button
                  type="button"
                  onClick={toggleMatchingHighlight}
                  aria-pressed={showMatchingHighlight}
                  aria-label={
                    showMatchingHighlight
                      ? 'Hide blue matching countries'
                      : 'Show blue matching countries'
                  }
                  title={
                    showMatchingHighlight
                      ? 'Countries matching all clues so far are highlighted in blue (click to turn off)'
                      : 'Turn on blue highlight'
                  }
                  className={`flex h-10 shrink-0 items-center gap-1.5 border-r border-app-border/15 px-2.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap sm:px-3 ${
                    showMatchingHighlight
                      ? 'bg-[#355c7d]/15 text-[#284966] hover:bg-[#355c7d]/25 dark:bg-[#355c7d]/30 dark:text-[#86b6de]'
                      : 'text-app-text-muted hover:bg-app-surface-muted hover:text-app-text'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 shrink-0 rounded-full transition-colors ${
                      showMatchingHighlight
                        ? 'bg-[#355c7d] dark:bg-[#86b6de]'
                        : 'border border-app-text-muted/60 bg-transparent'
                    }`}
                  />
                  <span className="hidden sm:inline">Highlight</span>
                </button>
              )}
              {canListCandidates && (
                <button
                  type="button"
                  onClick={toggleCandidates}
                  aria-label="List highlighted countries"
                  aria-expanded={isCandidatesOpen}
                  title="View list of highlighted countries"
                  className="flex h-10 shrink-0 items-center gap-1 border-r border-app-border/15 bg-[#355c7d]/15 px-2 font-mono text-[10px] font-semibold text-[#284966] hover:bg-[#355c7d]/25 dark:bg-[#355c7d]/30 dark:text-[#86b6de]"
                >
                  <ListOrdered size={13} aria-hidden="true" />{visibleBlueCountries.length}
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsMarkMode((prev) => !prev)}
                aria-pressed={isMarkMode}
                aria-label={isMarkMode ? 'Exit map notes mode' : 'Mark countries on map'}
                title={
                  isMarkMode
                    ? 'Exit manual note mode (left-click submits guesses again)'
                    : isHard
                      ? 'Paint countries with pencil notes (right-click anytime)'
                      : 'Unhighlight blue countries or paint your own notes (right-click anytime)'
                }
                className={`flex h-10 shrink-0 items-center gap-1.5 border-r border-app-border/15 px-2.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap sm:px-3 ${
                  isMarkMode
                    ? 'bg-[#2a5942]/15 text-[#1f4d36] hover:bg-[#2a5942]/25 dark:bg-[#6ebd92]/20 dark:text-[#8be0b0]'
                    : 'text-app-text-muted hover:bg-app-surface-muted hover:text-app-text'
                }`}
              >
                <Pencil size={13} aria-hidden="true" />
                <span className="hidden sm:inline">Mark</span>
                {noteCount > 0 && (
                  <span className="font-mono text-[10px] font-semibold">
                    {noteCount}
                  </span>
                )}
              </button>

              <div className="relative flex-1 min-w-0">
                <Search
                  size={14}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => {
                    setIsHistoryOpen(false);
                    setCandidateFilter(null);
                    setSearchOpen(true);
                  }}
                  onChange={(e) => {
                    setCandidateFilter(null);
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  disabled={loading || submitting}
                  placeholder={
                    loading
                      ? 'Loading…'
                      : isMarkMode
                        ? 'Tap to paint or search…'
                        : 'Tap map or search…'
                  }
                  aria-label="Search country to check"
                  autoComplete="off"
                  className="h-10 w-full bg-transparent pl-9 pr-2 text-xs text-app-text placeholder:text-app-text-muted focus:outline-none disabled:opacity-60 sm:text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading || submitting || !searchQuery.trim()}
                className="flex h-10 shrink-0 items-center gap-1 border-l border-app-border/15 bg-[#2a5942] px-4 text-[11px] font-semibold uppercase tracking-[0.06em] text-white transition-colors hover:bg-[#224836] disabled:bg-transparent disabled:text-app-text-muted cursor-pointer"
              >
                {submitting ? <Loader2 size={13} className="animate-spin" /> : 'Guess'}
              </button>
            </form>
          ) : (
            <div className="flex h-10 items-center justify-between gap-2 px-2.5 sm:px-3">
              <div className="flex min-w-0 items-center gap-2">
                <Trophy
                  size={14}
                  className={won ? 'shrink-0 text-[#2a5942] dark:text-[#6ebd92]' : 'shrink-0 text-[#a84436] dark:text-[#ea8a7c]'}
                  aria-hidden="true"
                />
                <span className="truncate text-xs font-semibold text-app-text">
                  {won ? `Solved in ${clicksUsed}/${maxClicks} · +${points} pts` : `Target: ${targetCountry?.name || '—'}`}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {mode === 'endless' && finalCandidates.length > 0 && (
                  <button
                    type="button"
                    aria-pressed={showPostGamePool}
                    onClick={() => setShowPostGamePool((prev) => !prev)}
                    title="Toggle system-highlighted countries on map"
                    className={`flex items-center gap-1 rounded-sm border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      showPostGamePool
                        ? 'border-[#355c7d]/45 bg-[#355c7d]/15 text-[#284966] dark:bg-[#355c7d]/30 dark:text-[#86b6de]'
                        : 'border-app-border/35 bg-app-surface text-app-text-muted hover:text-app-text'
                    }`}
                  >
                    <Eye size={12} aria-hidden="true" />
                    <span className="font-mono text-[10px] font-semibold">
                      {finalCandidates.length}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsResultDismissed(false)}
                  className="shrink-0 rounded-sm bg-[#2a5942] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#224836] cursor-pointer"
                >
                  {mode === 'endless' ? 'Result' : 'View Result'}
                </button>
                {mode === 'endless' && (
                  <button
                    type="button"
                    onClick={() => void loadSession('endless', endlessDifficulty, true)}
                    aria-label="Next endless round"
                    title="Next endless round"
                    className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-sm border border-app-border/35 bg-app-surface text-app-text-secondary hover:border-app-accent hover:text-app-text cursor-pointer"
                  >
                    <RefreshCw size={12} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 5. Result View: Shared Dashboard for Daily, Dedicated Round Recap for Endless */}
      {showResultModal && targetCountry && mode === 'endless' && (() => {
        const dossierEntries = Object.entries(targetCountry.summary_facts);
        const targetNorm = normalizeLookup(targetCountry.name);
        const activeDiffOption = DIFFICULTY_OPTIONS.find((d) => d.id === difficulty);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Atlas Link endless round result"
            onClick={() => setIsResultDismissed(true)}
            className="fixed inset-0 z-[1200] flex items-center justify-center bg-[#1f1b16]/55 p-2.5 backdrop-blur-sm animate-in fade-in duration-150 sm:p-6 cursor-pointer"
          >
            <section
              onClick={(e) => e.stopPropagation()}
              className="relative flex max-h-[calc(var(--app-height,100dvh)-1.25rem)] w-full max-w-2xl cursor-default flex-col overflow-hidden rounded-md border border-app-border border-t-2 border-t-app-accent bg-app-canvas text-left text-app-text shadow-[0_24px_60px_rgba(44,36,27,0.28)] sm:max-h-[calc(var(--app-height,100dvh)-2.5rem)]"
            >
              {/* Header */}
              <header className="flex shrink-0 items-center justify-between gap-2 border-b border-app-border/60 bg-app-canvas/95 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-app-accent shrink-0">
                    Atlas Link · Endless
                  </span>
                  <span
                    className={`rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider shrink-0 ${
                      activeDiffOption?.activeClass ?? ''
                    }`}
                  >
                    {difficultyDisplayLabel(difficulty)}
                  </span>
                  {endlessStats.played > 0 && (
                    <span className="hidden font-mono text-[11px] text-app-text-muted sm:inline">
                      · Streak {endlessStats.streak} · {endlessStats.won}/{endlessStats.played} won
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setIsResultDismissed(true)}
                  aria-label="Close endless result"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-app-border/60 bg-app-surface text-app-text-secondary hover:border-app-accent hover:text-app-text cursor-pointer"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </header>

              {/* Scrollable Body */}
              <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 custom-scrollbar sm:space-y-5 sm:p-6">
                {/* Outcome + Target Reveal */}
                <div className="flex items-start gap-3.5 sm:items-center sm:gap-5">
                  {targetCountry.iso2 && (
                    <div className="shrink-0 overflow-hidden rounded-sm border border-app-border/70 bg-app-surface p-1 shadow-sm">
                      <img
                        src={`https://flagcdn.com/w160/${targetCountry.iso2}.png`}
                        alt={`Flag of ${targetCountry.name}`}
                        className="h-12 w-[4.5rem] rounded-[2px] object-contain sm:h-14 sm:w-20"
                      />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                          won
                            ? 'border-app-accent/30 bg-app-accent/10 text-app-accent'
                            : 'border-[#a84436]/30 bg-[#a84436]/10 text-[#c85243]'
                        }`}
                      >
                        {won ? <Trophy size={11} aria-hidden="true" /> : <Flag size={11} aria-hidden="true" />}
                        <span>
                          {won
                            ? `Solved in ${clicksUsed}/${maxClicks}`
                            : clicksUsed >= maxClicks
                              ? 'Out of clicks'
                              : `Gave up (${clicksUsed}/${maxClicks})`}
                        </span>
                      </span>
                      {won && points > 0 && (
                        <span className="font-mono text-xs font-bold text-app-accent tabular-nums">
                          +{points} pts
                        </span>
                      )}
                    </div>
                    <h2 className="break-words font-serif text-2xl font-semibold tracking-tight text-app-text sm:text-3xl">
                      {targetCountry.name}
                    </h2>
                    {targetCountry.official_name &&
                      targetCountry.official_name !== targetCountry.name && (
                        <p className="text-xs text-app-text-secondary">
                          {targetCountry.official_name}
                        </p>
                      )}
                  </div>
                </div>

                {/* Action Bar */}
                <div className="flex flex-col gap-2.5 border-y border-app-border/50 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void loadSession('endless', endlessDifficulty, true)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm bg-[#2a5942] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#224836] sm:flex-initial cursor-pointer"
                    >
                      <RefreshCw size={13} aria-hidden="true" />
                      <span>Next Round</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (finalCandidates.length > 0) setShowPostGamePool(true);
                        setIsResultDismissed(true);
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm border border-app-border/70 bg-app-surface px-3.5 py-2 text-xs font-semibold text-app-text transition-colors hover:border-app-accent hover:bg-app-surface-muted sm:flex-initial cursor-pointer"
                    >
                      <MapIcon size={13} aria-hidden="true" />
                      <span>View on Map</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyShare()}
                      aria-label="Share endless result"
                      className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-app-border/70 bg-app-surface px-3 py-2 text-xs font-semibold text-app-text-secondary transition-colors hover:border-app-accent hover:text-app-text cursor-pointer"
                    >
                      <Copy size={13} aria-hidden="true" />
                      <span>Share</span>
                    </button>
                  </div>

                  {/* Quick Next Difficulty Switcher */}
                  <div
                    role="group"
                    aria-label="Next round difficulty"
                    className="inline-flex w-fit items-stretch overflow-hidden rounded-sm border border-app-border/60 bg-app-surface"
                  >
                    {DIFFICULTY_OPTIONS.map((opt, idx) => {
                      const active = difficulty === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => void loadSession('endless', opt.id, true, true)}
                          className={`px-2.5 py-1.5 text-[11px] transition-colors cursor-pointer ${
                            idx > 0 ? 'border-l border-app-border/40' : ''
                          } ${
                            active
                              ? `${opt.activeClass} font-semibold`
                              : 'text-app-text-muted hover:bg-app-surface-muted hover:text-app-text'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Under-the-Hood System-Highlighted Pool */}
                {finalCandidates.length > 0 && (
                  <section
                    aria-label="System-highlighted candidate pool"
                    className="space-y-2.5 rounded-md border border-[#355c7d]/35 bg-[#355c7d]/[0.06] p-3.5 sm:p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#284966] dark:text-[#86b6de]">
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full bg-[#355c7d] dark:bg-[#86b6de]"
                          />
                          <span>System-highlighted pool ({finalCandidates.length})</span>
                        </h3>
                        <p className="mt-0.5 text-[11px] text-app-text-secondary">
                          {isHard
                            ? 'Hidden during Hard mode — countries matching all your clues under the hood.'
                            : 'Countries matching all your clues under the hood when the round ended.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowPostGamePool(true);
                          setIsResultDismissed(true);
                        }}
                        className="shrink-0 rounded-sm border border-[#355c7d]/40 bg-app-surface px-2.5 py-1 text-[11px] font-semibold text-[#284966] transition-colors hover:bg-[#355c7d]/15 dark:text-[#86b6de] cursor-pointer"
                      >
                        Show on map
                      </button>
                    </div>

                    <ul className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto pr-1 custom-scrollbar">
                      {finalCandidates.map((countryName) => {
                        const iso = countryIsoByName.get(countryName);
                        const isTarget = normalizeLookup(countryName) === targetNorm;
                        return (
                          <li
                            key={countryName}
                            className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-[11px] ${
                              isTarget
                                ? 'border-[#2a5942]/55 bg-[#2a5942]/15 font-semibold text-[#1f4d36] dark:border-[#6ebd92]/55 dark:bg-[#6ebd92]/20 dark:text-[#8be0b0]'
                                : 'border-app-border/45 bg-app-surface text-app-text'
                            }`}
                          >
                            {iso && (
                              <img
                                src={`https://flagcdn.com/w40/${iso}.png`}
                                alt=""
                                className="h-3 w-4 shrink-0 border border-app-border/20 object-cover"
                              />
                            )}
                            <span>{countryName}</span>
                            {isTarget && (
                              <span className="rounded-[2px] bg-[#2a5942] px-1 py-[1px] font-mono text-[8px] font-bold uppercase text-white dark:bg-[#6ebd92] dark:text-[#0f2419]">
                                Target
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

                {/* Click Trail & Under-the-Hood Narrowing */}
                {records.length > 0 && (
                  <section aria-label="Click trail and narrowing" className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-app-text-muted">
                        Click Trail ({records.length}/{maxClicks})
                      </h3>
                      <span className="text-sm tracking-wider" aria-hidden="true">
                        {records.map((r) => heatToEmoji(r.heat)).join('')}
                      </span>
                    </div>
                    <ol className="divide-y divide-app-border/30 rounded-sm border border-app-border/50 bg-app-surface">
                      {records.map((rec) => {
                        const revealedStep = revealStepByClick.get(rec.click_number);
                        const before = rec.candidates_before ?? revealedStep?.candidates_before;
                        const after = rec.candidates_after ?? revealedStep?.candidates_after;
                        return (
                          <li
                            key={rec.click_number}
                            className="flex items-start gap-2 px-3 py-2 text-xs"
                          >
                            <span className="mt-0.5 w-5 shrink-0 font-mono text-[10px] text-app-text-muted">
                              #{rec.click_number}
                            </span>
                            {rec.iso2 && (
                              <img
                                src={`https://flagcdn.com/w40/${rec.iso2}.png`}
                                alt=""
                                className="mt-0.5 h-3.5 w-5 shrink-0 border border-app-border/20 object-cover"
                              />
                            )}
                            <div className="min-w-0 flex-1 leading-snug text-app-text-secondary">
                              <span className="font-semibold text-app-text">{rec.country_name}</span>
                              <span className="mx-1.5 text-app-text-muted">·</span>
                              <span>{rec.correct ? 'Target found!' : rec.clue?.label}</span>
                            </div>
                            {before != null && after != null && (
                              <span
                                title={`Under-the-hood pool: ${before} → ${after}`}
                                className={`ml-auto mt-0.5 flex shrink-0 items-center gap-1 rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                  rec.correct
                                    ? 'bg-[#2a5942]/15 text-[#1f4d36] dark:bg-[#6ebd92]/20 dark:text-[#8be0b0]'
                                    : 'bg-[#355c7d]/15 text-[#284966] dark:bg-[#355c7d]/30 dark:text-[#86b6de]'
                                }`}
                              >
                                {before}→{after}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                )}

                {/* Collapsible Country Dossier */}
                {dossierEntries.length > 0 && (
                  <section
                    aria-label="Country dossier"
                    className="rounded-sm border border-app-border/50 bg-app-surface"
                  >
                    <button
                      type="button"
                      onClick={() => setIsEndlessDossierOpen((prev) => !prev)}
                      aria-expanded={isEndlessDossierOpen}
                      className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-app-surface-muted/60 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 font-serif text-sm font-semibold text-app-text">
                        <BookOpen size={14} className="text-app-accent" aria-hidden="true" />
                        <span>Country Dossier</span>
                      </span>
                      <ChevronDown
                        size={15}
                        className={`text-app-text-muted transition-transform ${
                          isEndlessDossierOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isEndlessDossierOpen && (
                      <div className="grid grid-cols-2 gap-2 border-t border-app-border/40 p-3.5 sm:grid-cols-3">
                        {dossierEntries.map(([section, values]) => (
                          <div
                            key={section}
                            className="rounded-sm border border-app-border/35 bg-app-surface-raised/60 px-2.5 py-1.5"
                          >
                            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-app-text-muted">
                              {section}
                            </div>
                            <div className="mt-0.5 text-xs text-app-text">{values.join(', ')}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </div>
            </section>
          </div>
        );
      })()}

      {showResultModal && targetCountry && mode === 'daily' && (() => {
        const dossierEntries = Object.entries(targetCountry.summary_facts);
        const detailTabs: ResultDashboardDetailTab[] = [];
        if (dossierEntries.length > 0) {
          detailTabs.push({
            id: 'dossier',
            label: 'Country Dossier',
            icon: <BookOpen size={14} aria-hidden="true" />,
            content: (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {dossierEntries.map(([section, values]) => (
                  <div
                    key={section}
                    className="rounded-sm border border-app-border/45 bg-app-surface-raised/60 px-2.5 py-2"
                  >
                    <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-app-text-muted">
                      {section}
                    </div>
                    <div className="mt-0.5 text-xs text-app-text">{values.join(', ')}</div>
                  </div>
                ))}
              </div>
            ),
          });
        }
        if (records.length > 0) {
          detailTabs.push({
            id: 'trail',
            label: 'Click Trail',
            badge: records.length,
            icon: <ListOrdered size={14} aria-hidden="true" />,
            content: (
              <div className="space-y-3">
                <div className="flex items-center gap-2 font-mono text-xs text-app-text-secondary">
                  <span>Trail:</span>
                  <span className="tracking-wider">
                    {records.map((r) => heatToEmoji(r.heat)).join('')}
                  </span>
                </div>
                <ol className="divide-y divide-app-border/30 rounded-sm border border-app-border/40 bg-app-surface-raised/40">
                  {records.map((rec) => (
                    <li
                      key={rec.click_number}
                      className="flex items-start gap-2 px-3 py-2 text-xs"
                    >
                      <span className="mt-0.5 w-5 shrink-0 font-mono text-[10px] text-app-text-muted">
                        #{rec.click_number}
                      </span>
                      {rec.iso2 && (
                        <img
                          src={`https://flagcdn.com/w40/${rec.iso2}.png`}
                          alt=""
                          className="mt-0.5 h-3.5 w-5 shrink-0 border border-app-border/20 object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1 leading-snug text-app-text-secondary">
                        <span className="font-semibold text-app-text">{rec.country_name}</span>
                        <span className="mx-1.5 text-app-text-muted">·</span>
                        <span>{rec.correct ? 'Target found!' : rec.clue?.label}</span>
                        {!rec.correct && rec.clue?.shared_count != null && (
                          <span className="ml-1 font-mono text-[10px] text-app-text-muted">
                            ({rec.clue.shared_count})
                          </span>
                        )}
                      </div>
                      {!isHard &&
                        rec.candidates_before != null &&
                        rec.candidates_after != null && (
                          <span
                            className={`ml-auto mt-0.5 flex shrink-0 items-center gap-1 rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                              rec.correct
                                ? 'bg-[#2a5942]/15 text-[#1f4d36] dark:bg-[#6ebd92]/20 dark:text-[#8be0b0]'
                                : 'bg-[#355c7d]/15 text-[#284966] dark:bg-[#355c7d]/30 dark:text-[#86b6de]'
                            }`}
                          >
                            {rec.candidates_before}→{rec.candidates_after}
                          </span>
                        )}
                    </li>
                  ))}
                </ol>
              </div>
            ),
          });
        }

        return (
          <GameResultDashboard
            mode="atlas_link"
            modeKind="visual"
            gameName="Atlas Link"
            gamePath="/atlas-link"
            date={sessionDate}
            isDaily={mode === 'daily'}
            won={won}
            points={won ? points : 0}
            guessesMade={clicksUsed}
            maxGuesses={maxClicks}
            targetLabel={
              mode === 'daily'
                ? "Today's Target Country"
                : `Endless Target · ${difficultyDisplayLabel(difficulty)}`
            }
            targetName={targetCountry.name}
            targetSubtitle={
              targetCountry.official_name && targetCountry.official_name !== targetCountry.name
                ? targetCountry.official_name
                : undefined
            }
            targetCountryCode={targetCountry.iso2}
            subtitle={
              won
                ? `Pinpointed in ${clicksUsed} of ${maxClicks} clicks.`
                : clicksUsed >= maxClicks
                  ? `Used all ${maxClicks} clicks. Try again tomorrow or play Endless!`
                  : `Conceded after ${clicksUsed} ${clicksUsed === 1 ? 'click' : 'clicks'}.`
            }
            shareText={shareText}
            shareTitle={
              mode === 'daily' ? 'Atlas Link Daily Result' : 'Atlas Link Endless Result'
            }
            duelMode="countrydle"
            primaryAction={{
              label: mode === 'daily' ? 'Play Endless' : 'New Endless Round',
              onClick: () => void loadSession('endless', endlessDifficulty, true),
              icon: <RefreshCw size={14} aria-hidden="true" />,
            }}
            detailTabs={detailTabs.length > 0 ? detailTabs : undefined}
            detailsTitle="Country Dossier & Click Trail"
            onClose={() => setIsResultDismissed(true)}
            closeLabel="View Map"
          />
        );
      })()}
    </div>
  );
}
