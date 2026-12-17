import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { gameService, authService } from '../services/api';
import {
  ArrowLeft,
  Award,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  Compass,
  Edit2,
  Flame,
  Gamepad2,
  Keyboard,
  Loader2,
  Mail,
  Percent,
  Play,
  Sparkles,
  Target,
  Trophy,
  X,
} from 'lucide-react';
import { useAuthStore } from '../stores/authStore';
import { useUserMessagesStore } from '../stores/userMessagesStore';
import ExploreGameArtwork from '../components/ExploreGameArtwork';
import { gameCatalog } from '../lib/gameCatalog';
import { MAP_QUIZ_PATHS } from '../lib/mapGameMode';
import { MAP_QUIZ_CATALOG } from '../lib/mapQuizCatalog';
import { toast } from 'react-hot-toast';
import { useTranslation } from 'react-i18next';

const GAME_GROUPS = [
  { label: 'profile.world', modes: [{ id: 'countrydle', label: 'tabs.countries' }, { id: 'flagdle', label: 'profile.flagdle' }] },
  { label: 'profile.continents', modes: [{ id: 'europe', label: 'profile.europe' }, { id: 'asia', label: 'profile.asia' }, { id: 'africa', label: 'profile.africa' }, { id: 'americas', label: 'profile.americas' }] },
  { label: 'profile.regional', modes: [{ id: 'powiatdle', label: 'tabs.powiaty' }, { id: 'us_statedle', label: 'tabs.usStates' }, { id: 'wojewodztwodle', label: 'tabs.wojewodztwa' }] },
] as const;
type DailyMode = typeof GAME_GROUPS[number]['modes'][number];
const DAILY_MODES = GAME_GROUPS.flatMap<DailyMode>(group => group.modes);
type GameMode = DailyMode['id'];
type MapQuizTab = `map_quiz:${string}`;
type ProfileTab = GameMode | 'friend_matches' | MapQuizTab;
type HistoryFilter = 'all' | 'won' | 'lost' | 'draw';

const DAILY_PLAY_ROUTES: Record<GameMode | 'friend_matches', string> = {
  countrydle: '/game',
  flagdle: '/flagdle',
  europe: '/europe',
  asia: '/asia',
  africa: '/africa',
  americas: '/americas',
  powiatdle: '/powiaty',
  us_statedle: '/us-states',
  wojewodztwodle: '/wojewodztwa',
  friend_matches: '/friends',
};

interface MapQuizMeta {
  scope: string;
  title: string;
  shortName: string;
  path: string;
  stripe: string;
  supportsTyping: boolean;
  geography: 'worldwide' | 'continents' | 'poland' | 'united-states' | 'uk' | 'europe' | 'asia' | 'americas';
  winThreshold: number;
}

const MAP_QUIZ_LIST: MapQuizMeta[] = [
  {
    scope: 'powiaty',
    title: 'Powiat Map Quiz',
    shortName: 'Powiaty Map',
    path: MAP_QUIZ_PATHS.powiaty,
    stripe: 'border-t-[#2a5942]',
    supportsTyping: false,
    geography: 'poland',
    winThreshold: 6,
  },
  {
    scope: 'us_states',
    title: 'US State Map Quiz',
    shortName: 'US States Map',
    path: MAP_QUIZ_PATHS.us_states,
    stripe: 'border-t-[#355c7d]',
    supportsTyping: false,
    geography: 'united-states',
    winThreshold: 7,
  },
  ...MAP_QUIZ_CATALOG.map((entry) => ({
    scope: entry.scope,
    title: entry.title,
    shortName: entry.shortName,
    path: entry.path,
    stripe: entry.shelfAccent,
    supportsTyping: true,
    geography: entry.geography,
    winThreshold: 7,
  })),
];

const MAP_QUIZ_BY_SCOPE: Record<string, MapQuizMeta> = Object.fromEntries(
  MAP_QUIZ_LIST.map((entry) => [entry.scope, entry]),
);

const CATALOG_BY_PATH = Object.fromEntries(
  gameCatalog.flatMap((group) => group.games).map((game) => [game.path, game]),
);

const MODE_ATLAS_META: Record<GameMode | 'friend_matches', { stripe: string; groupLabel: string }> = {
  countrydle: { stripe: 'border-t-[#2a5942]', groupLabel: 'profile.world' },
  flagdle: { stripe: 'border-t-[#a84436]', groupLabel: 'profile.world' },
  europe: { stripe: 'border-t-[#355c7d]', groupLabel: 'profile.continents' },
  asia: { stripe: 'border-t-[#9a6b2f]', groupLabel: 'profile.continents' },
  africa: { stripe: 'border-t-[#2a5942]', groupLabel: 'profile.continents' },
  americas: { stripe: 'border-t-[#a84436]', groupLabel: 'profile.continents' },
  powiatdle: { stripe: 'border-t-[#2a5942]', groupLabel: 'profile.regional' },
  us_statedle: { stripe: 'border-t-[#9a6b2f]', groupLabel: 'profile.regional' },
  wojewodztwodle: { stripe: 'border-t-[#355c7d]', groupLabel: 'profile.regional' },
  friend_matches: { stripe: 'border-t-[#9a6b2f]', groupLabel: 'profile.justForFun' },
};

function getMapQuizMeta(scope: string): MapQuizMeta {
  return MAP_QUIZ_BY_SCOPE[scope] ?? {
    scope,
    title: scope.replace(/_/g, ' '),
    shortName: scope.replace(/_/g, ' '),
    path: `/map-quiz/${scope.replace(/_/g, '-')}`,
    stripe: 'border-t-[#2a5942]',
    supportsTyping: true,
    geography: 'worldwide',
    winThreshold: 7,
  };
}

function emptyMapQuizStats(): MapQuizStats {
  return {
    points: 0,
    wins: 0,
    games_played: 0,
    completed_games: 0,
    win_rate: 0,
    streak: 0,
    best_streak: 0,
    average_points: 0,
    average_score: 0,
    best_score: 0,
    perfect_games: 0,
    total_rounds: 10,
    history: [],
  };
}

function formatElapsed(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return null;
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

type GameStats = {
  points: number;
  wins: number;
  games_played: number;
  streak: number;
  completed_games: number;
  win_rate: number;
  best_streak: number;
  average_points: number;
  average_winning_guesses: number;
  history: { date: string; won: boolean; points: number; attempts: number; target_name: string }[];
};
type MapQuizHistoryItem = {
  date: string;
  score: number;
  total_rounds: number;
  won: boolean;
  points: number;
  elapsed_seconds?: number | null;
};
type MapQuizStats = {
  points: number;
  wins: number;
  games_played: number;
  completed_games: number;
  win_rate: number;
  streak: number;
  best_streak: number;
  average_points: number;
  average_score: number;
  best_score: number;
  perfect_games: number;
  total_rounds: number;
  history: MapQuizHistoryItem[];
};
type FriendMatchStats = {
  games_played: number;
  wins: number;
  losses: number;
  draws: number;
  win_rate: number;
  history: { id: string; finished_at: string; mode: string; outcome: 'won' | 'lost' | 'draw' }[];
};
type ProfileStats = Record<GameMode, GameStats> & {
  friend_matches: FriendMatchStats;
  map_quizzes?: Record<string, MapQuizStats>;
  user: { id: number; username: string; created_at: string | null };
};

const HISTORY_PAGE_SIZE = 15;
const focusStyle = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-app-focus';

export default function ProfilePage() {
  const { username } = useParams();
  const navigate = useNavigate();
  const { user: currentUser, setUser } = useAuthStore();
  const unreadMessagesCount = useUserMessagesStore((s) => s.unreadCount);
  const openMessagesInbox = useUserMessagesStore((s) => s.openInbox);
  const { t } = useTranslation();

  const [loaded, setLoaded] = useState<{ username: string; data: ProfileStats } | null>(null);
  const [failure, setFailure] = useState<{ username: string; notFound: boolean } | null>(null);
  const [reload, setReload] = useState(0);
  const [activeTab, setActiveTab] = useState<ProfileTab>('countrydle');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [visibleLimit, setVisibleLimit] = useState(HISTORY_PAGE_SIZE);
  const [isEditing, setIsEditing] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [updateLoading, setUpdateLoading] = useState(false);

  const stats = loaded && loaded.username === username ? loaded.data : null;
  const error = failure?.username === username ? failure : null;
  const isOwnProfile = Boolean(stats && currentUser?.id === stats.user.id);
  const formatNumber = (value: number) => value.toLocaleString('en-US');

  useEffect(() => {
    if (!username) return;
    let current = true;
    setLoaded(null);
    setFailure(null);
    setIsEditing(false);
    setHistoryFilter('all');
    setVisibleLimit(HISTORY_PAGE_SIZE);
    gameService.getUserProfileStats(username)
      .then((data: ProfileStats) => {
        if (!current) return;
        setLoaded({ username, data });
        setNewUsername(data.user.username);
      })
      .catch((err: unknown) => {
        if (current) setFailure({ username, notFound: isAxiosError(err) && err.response?.status === 404 });
      });
    return () => { current = false; };
  }, [username, reload]);

  const handleSelectTab = (tab: ProfileTab) => {
    setActiveTab(tab);
    setHistoryFilter('all');
    setVisibleLimit(HISTORY_PAGE_SIZE);
  };

  const handleSelectFilter = (filter: HistoryFilter) => {
    setHistoryFilter(filter);
    setVisibleLimit(HISTORY_PAGE_SIZE);
  };

  const handleUpdateUsername = async () => {
    if (!stats || !currentUser || !isOwnProfile || updateLoading) return;
    const trimmed = newUsername.trim();
    if (!trimmed) return;
    if (trimmed === stats.user.username) {
      setIsEditing(false);
      return;
    }
    setUpdateLoading(true);
    try {
      await authService.updateProfile({ username: trimmed, email: currentUser.email });
      setUser({ ...currentUser, username: trimmed });
      setIsEditing(false);
      toast.success(t('profile.updateSuccess'));
      navigate(`/profile/${encodeURIComponent(trimmed)}`, { replace: true });
    } catch (err: unknown) {
      const detail = isAxiosError<{ detail?: unknown }>(err) ? err.response?.data.detail : undefined;
      toast.error(typeof detail === 'string' ? detail : t('profile.updateError'));
    } finally {
      setUpdateLoading(false);
    }
  };

  const career = useMemo(() => {
    if (!stats) return null;
    let totalPoints = 0;
    let totalWins = stats.friend_matches.wins;
    let bestStreak = 0;
    let activeDailyModes = 0;
    let playedMapQuizCount = 0;
    const playedModes: Array<{
      id: ProfileTab;
      label: string;
      translate: boolean;
      stripe: string;
      gamesPlayed: number;
      wins: number;
      winRatePct: number;
      points: number | null;
      streak: number;
    }> = [];

    for (const mode of DAILY_MODES) {
      const m = stats[mode.id];
      totalPoints += m.points;
      totalWins += m.wins;
      bestStreak = Math.max(bestStreak, m.best_streak);
      if (m.games_played > 0) {
        activeDailyModes += 1;
        playedModes.push({
          id: mode.id,
          label: mode.label,
          translate: true,
          stripe: MODE_ATLAS_META[mode.id].stripe,
          gamesPlayed: m.games_played,
          wins: m.wins,
          winRatePct: Math.round(m.win_rate * 100),
          points: m.points,
          streak: m.streak,
        });
      }
    }

    for (const [scope, m] of Object.entries(stats.map_quizzes ?? {})) {
      totalPoints += m.points;
      totalWins += m.wins;
      bestStreak = Math.max(bestStreak, m.best_streak);
      if (m.games_played > 0) {
        playedMapQuizCount += 1;
        const meta = getMapQuizMeta(scope);
        playedModes.push({
          id: `map_quiz:${scope}`,
          label: meta.shortName,
          translate: false,
          stripe: meta.stripe,
          gamesPlayed: m.games_played,
          wins: m.wins,
          winRatePct: Math.round(m.win_rate * 100),
          points: m.points,
          streak: m.streak,
        });
      }
    }

    if (stats.friend_matches.games_played > 0) {
      playedModes.push({
        id: 'friend_matches',
        label: 'profile.friendMatches',
        translate: true,
        stripe: MODE_ATLAS_META.friend_matches.stripe,
        gamesPlayed: stats.friend_matches.games_played,
        wins: stats.friend_matches.wins,
        winRatePct: Math.round(stats.friend_matches.win_rate * 100),
        points: null,
        streak: 0,
      });
    }

    playedModes.sort((a, b) => (b.points ?? -1) - (a.points ?? -1) || b.gamesPlayed - a.gamesPlayed);

    return { totalPoints, totalWins, bestStreak, activeDailyModes, playedMapQuizCount, playedModes };
  }, [stats]);

  if (error || !username) return (
    <section className="mx-auto max-w-5xl rounded-md border border-app-border/40 bg-app-surface py-20 text-center shadow-sm" role="alert">
      <h1 className="font-serif text-3xl text-app-text">{t(error?.notFound || !username ? 'profile.userNotFound' : 'profile.loadError')}</h1>
      <div className="mt-6 flex justify-center gap-6 text-sm">
        {error && !error.notFound && <button type="button" onClick={() => setReload(value => value + 1)} className={`text-app-accent ${focusStyle}`}>{t('profile.retry')}</button>}
        <Link to="/" className={`text-app-text-secondary hover:text-app-text ${focusStyle}`}>{t('common.backHome', 'Back to Countrydle')}</Link>
      </div>
    </section>
  );

  if (!stats || !career) return (
    <div role="status" className="flex min-h-80 items-center justify-center gap-3 text-sm text-app-text-secondary">
      <Loader2 className="animate-spin text-app-accent" size={22} aria-hidden="true" />
      {t('profile.loading')}
    </div>
  );

  const mapQuizScope = activeTab.startsWith('map_quiz:') ? activeTab.slice('map_quiz:'.length) : null;
  const mapQuizMeta = mapQuizScope ? getMapQuizMeta(mapQuizScope) : null;
  const mapQuizStats = mapQuizScope
    ? (stats.map_quizzes?.[mapQuizScope] ?? emptyMapQuizStats())
    : null;
  const friendStats = activeTab === 'friend_matches' ? stats.friend_matches : null;
  const currentStats = !mapQuizScope && activeTab !== 'friend_matches' ? stats[activeTab as GameMode] : null;

  const modeLabel = mapQuizMeta
    ? mapQuizMeta.title
    : friendStats
      ? t('profile.friendMatches')
      : t(DAILY_MODES.find(mode => mode.id === activeTab)!.label);
  const activeStripe = mapQuizMeta
    ? mapQuizMeta.stripe
    : MODE_ATLAS_META[activeTab as GameMode | 'friend_matches'].stripe;
  const activeGroupTitle = mapQuizMeta
    ? 'Map Quizzes'
    : t(MODE_ATLAS_META[activeTab as GameMode | 'friend_matches'].groupLabel);
  const activePlayRoute = mapQuizMeta
    ? mapQuizMeta.path
    : DAILY_PLAY_ROUTES[activeTab as GameMode | 'friend_matches'];
  const activeCatalogGame = CATALOG_BY_PATH[activePlayRoute] ?? {
    path: activePlayRoute,
    name: modeLabel,
    geography: mapQuizMeta?.geography ?? ('worldwide' as const),
  };

  const mapQuizzesByPoints = Object.entries(stats.map_quizzes ?? {})
    .filter(([, m]) => m.games_played > 0)
    .sort(([, a], [, b]) => b.points - a.points || b.games_played - a.games_played);
  const visibleMapQuizScopes = Array.from(
    new Set([
      ...mapQuizzesByPoints.map(([scope]) => scope),
      ...(mapQuizScope ? [mapQuizScope] : []),
    ]),
  );

  const filteredDailyHistory = currentStats
    ? currentStats.history.filter((g) => (historyFilter === 'all' ? true : historyFilter === 'won' ? g.won : !g.won))
    : [];
  const filteredMapQuizHistory = mapQuizStats
    ? mapQuizStats.history.filter((g) => (historyFilter === 'all' ? true : historyFilter === 'won' ? g.won : !g.won))
    : [];
  const filteredFriendHistory = friendStats
    ? friendStats.history.filter((m) => (historyFilter === 'all' ? true : m.outcome === historyFilter))
    : [];
  const totalFilteredCount = currentStats
    ? filteredDailyHistory.length
    : mapQuizStats
      ? filteredMapQuizHistory.length
      : filteredFriendHistory.length;
  const visibleDailyHistory = filteredDailyHistory.slice(0, visibleLimit);
  const visibleMapQuizHistory = filteredMapQuizHistory.slice(0, visibleLimit);
  const visibleFriendHistory = filteredFriendHistory.slice(0, visibleLimit);

  const formItems = currentStats
    ? [...currentStats.history].slice(0, 20).reverse().map((g, idx) => ({
        key: `${g.date}-${idx}`,
        outcome: g.won ? ('won' as const) : ('lost' as const),
        tooltip: `${g.date}: ${g.target_name === '???' ? t('profile.hiddenAnswer') : g.target_name} (${g.won ? 'Won' : 'Lost'} · ${formatNumber(g.points)} pts)`,
      }))
    : mapQuizStats
      ? [...mapQuizStats.history].slice(0, 20).reverse().map((g, idx) => {
          const duration = formatElapsed(g.elapsed_seconds);
          return {
            key: `${g.date}-${idx}`,
            outcome: g.won ? ('won' as const) : ('lost' as const),
            tooltip: `${g.date}: ${g.score}/${g.total_rounds} (${g.won ? 'Won' : 'Missed'} · ${formatNumber(g.points)} pts${duration ? ` · ${duration}` : ''})`,
          };
        })
      : [...friendStats!.history].slice(0, 20).reverse().map((m) => ({
          key: m.id,
          outcome: m.outcome,
          tooltip: `${new Date(m.finished_at).toLocaleDateString('en-US')}: ${t(`profile.friendModes.${m.mode}`, { defaultValue: m.mode })} (${t(`profile.matchOutcome.${m.outcome}`)})`,
        }));

  const distributionBuckets = currentStats
    ? (() => {
        const total = currentStats.history.length;
        const first = currentStats.history.filter((g) => g.won && g.attempts <= 1).length;
        const second = currentStats.history.filter((g) => g.won && g.attempts === 2).length;
        const thirdPlus = currentStats.history.filter((g) => g.won && g.attempts >= 3).length;
        const missed = currentStats.history.filter((g) => !g.won).length;
        return [
          { label: '1st guess', count: first, tone: 'won' as const },
          { label: '2nd guess', count: second, tone: 'won' as const },
          { label: '3rd+ guess', count: thirdPlus, tone: 'won' as const },
          { label: 'Missed', count: missed, tone: 'lost' as const },
        ].map((bucket) => ({
          ...bucket,
          pct: total > 0 ? Math.round((bucket.count / total) * 100) : 0,
        }));
      })()
    : mapQuizStats
      ? (() => {
          const total = mapQuizStats.history.length;
          const threshold = mapQuizMeta?.winThreshold ?? 7;
          const rounds = mapQuizStats.total_rounds || 10;
          const perfect = mapQuizStats.history.filter((g) => g.score >= g.total_rounds).length;
          const strong = mapQuizStats.history.filter((g) => g.score < g.total_rounds && g.score >= Math.max(threshold + 1, 8)).length;
          const passed = mapQuizStats.history.filter((g) => g.won && g.score < Math.max(threshold + 1, 8)).length;
          const missed = mapQuizStats.history.filter((g) => !g.won).length;
          const passMin = threshold;
          const passMax = Math.max(threshold, Math.max(threshold + 1, 8) - 1);
          return [
            { label: `Perfect (${rounds})`, count: perfect, tone: 'won' as const },
            { label: `Strong (${Math.max(threshold + 1, 8)}–${rounds - 1})`, count: strong, tone: 'won' as const },
            { label: passMin === passMax ? `Passed (${passMin})` : `Passed (${passMin}–${passMax})`, count: passed, tone: 'draw' as const },
            { label: `Missed (<${threshold})`, count: missed, tone: 'lost' as const },
          ].map((bucket) => ({
            ...bucket,
            pct: total > 0 ? Math.round((bucket.count / total) * 100) : 0,
          }));
        })()
      : (() => {
          const total = friendStats!.history.length;
          return [
            { label: t('profile.matchWins'), count: friendStats!.history.filter((m) => m.outcome === 'won').length, tone: 'won' as const },
            { label: t('profile.matchDraws'), count: friendStats!.history.filter((m) => m.outcome === 'draw').length, tone: 'draw' as const },
            { label: t('profile.matchLosses'), count: friendStats!.history.filter((m) => m.outcome === 'lost').length, tone: 'lost' as const },
          ].map((bucket) => ({
            ...bucket,
            pct: total > 0 ? Math.round((bucket.count / total) * 100) : 0,
          }));
        })();
  const distributionMax = Math.max(1, ...distributionBuckets.map((b) => b.count));

  const recentTally = {
    won: formItems.filter((item) => item.outcome === 'won').length,
    draw: formItems.filter((item) => item.outcome === 'draw').length,
    lost: formItems.filter((item) => item.outcome === 'lost').length,
  };

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-6 pb-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/" className={`inline-flex min-h-10 items-center gap-2 text-sm text-app-text-secondary transition-colors hover:text-app-accent ${focusStyle}`}>
          <ArrowLeft size={15} aria-hidden="true" />{t('common.backHome', 'Back to Countrydle')}
        </Link>
      </div>

      {/* Cartographic Identity + Career Overview Header */}
      <header className="overflow-hidden rounded-sm border border-app-border border-t-[3px] border-t-app-accent bg-app-surface shadow-[1px_3px_10px_rgba(85,75,57,0.08)]">
        <div className="p-5 sm:p-7">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
              <div
                aria-hidden="true"
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-sm border border-app-border bg-[#e9dfca]/60 font-serif text-2xl font-semibold text-app-accent shadow-inner dark:bg-app-surface-muted sm:h-20 sm:w-20 sm:text-3xl"
              >
                {stats.user.username.substring(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-app-accent">{t('profile.playerProfile')}</p>
                {isEditing && isOwnProfile ? (
                  <form onSubmit={event => { event.preventDefault(); void handleUpdateUsername(); }} className="mt-1.5 max-w-md">
                    <label htmlFor="profile-username" className="mb-1.5 block text-xs text-app-text-secondary">{t('profile.editNickname')}</label>
                    <div className="flex gap-2">
                      <input
                        id="profile-username"
                        autoFocus
                        required
                        value={newUsername}
                        disabled={updateLoading}
                        onChange={event => setNewUsername(event.target.value)}
                        className="min-h-10 min-w-0 flex-1 rounded-sm border border-app-border bg-app-surface-raised px-3 text-base text-app-text focus:border-app-accent focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={updateLoading || !newUsername.trim()}
                        aria-label={t('profile.save')}
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-app-accent text-app-canvas hover:bg-app-accent-hover disabled:opacity-40 cursor-pointer ${focusStyle}`}
                      >
                        {updateLoading ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
                      </button>
                      <button
                        type="button"
                        disabled={updateLoading}
                        aria-label={t('profile.cancel')}
                        onClick={() => { setIsEditing(false); setNewUsername(stats.user.username); }}
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-app-border text-app-text-secondary hover:text-app-text disabled:opacity-40 cursor-pointer ${focusStyle}`}
                      >
                        <X size={17} aria-hidden="true" />
                      </button>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-app-text-muted">{t('profile.usernameChangeInfo')}</p>
                  </form>
                ) : (
                  <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
                    <h1 className="min-w-0 break-words font-serif text-3xl font-semibold leading-tight tracking-tight text-app-text sm:text-4xl">
                      {stats.user.username || t('profile.anonymous')}
                    </h1>
                    {isOwnProfile && (
                      <button
                        type="button"
                        onClick={() => setIsEditing(true)}
                        aria-label={t('profile.editNickname')}
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-app-border bg-app-surface-muted/70 text-app-text-secondary transition-colors hover:border-app-accent hover:text-app-accent cursor-pointer ${focusStyle}`}
                      >
                        <Edit2 size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2.5 text-xs text-app-text-secondary">
                  {stats.user.created_at && (
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays size={13} className="text-app-text-muted" aria-hidden="true" />
                      {t('profile.memberSince', { date: new Date(stats.user.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) })}
                    </span>
                  )}
                  {isOwnProfile && (
                    <span className="rounded-sm border border-app-accent/35 bg-app-accent/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-app-accent">
                      {t('profile.yourProfile')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {isOwnProfile && (
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                <button
                  type="button"
                  onClick={openMessagesInbox}
                  className={`inline-flex items-center gap-2 rounded-sm border border-app-border bg-app-surface-muted/70 px-3.5 py-2 text-xs font-semibold text-app-text transition-colors hover:border-app-accent hover:text-app-accent cursor-pointer ${focusStyle}`}
                >
                  <Mail size={14} aria-hidden="true" />
                  <span>Messages</span>
                  {unreadMessagesCount > 0 && (
                    <span className="rounded-sm bg-app-accent px-1.5 py-0.5 font-mono text-[10px] font-semibold text-app-canvas">
                      {unreadMessagesCount}
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Unified Ruled Career Ledger */}
          <dl className="mt-6 grid grid-cols-2 divide-y divide-app-border/45 rounded-sm border border-app-border/70 bg-app-surface-raised shadow-[1px_2px_6px_rgba(85,75,57,0.05)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-app-text-muted">
                <Trophy size={12} className="text-app-accent" aria-hidden="true" />Career Points
              </dt>
              <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-app-accent sm:text-xl">
                {formatNumber(career.totalPoints)}
              </dd>
            </div>
            <div className="border-l border-app-border/45 px-4 py-3 sm:border-l-0">
              <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-app-text-muted">
                <Award size={12} className="text-app-accent" aria-hidden="true" />Total Wins
              </dt>
              <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-app-text sm:text-xl">
                {formatNumber(career.totalWins)}
              </dd>
            </div>
            <div className="px-4 py-3">
              <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-app-text-muted">
                <Flame size={12} className="text-[#9a6b2f] dark:text-[#d4a359]" aria-hidden="true" />Best Streak
              </dt>
              <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-[#9a6b2f] dark:text-[#d4a359] sm:text-xl">
                {formatNumber(career.bestStreak)}
              </dd>
            </div>
            <div className="border-l border-app-border/45 px-4 py-3 sm:border-l-0">
              <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-app-text-muted">
                <Gamepad2 size={12} className="text-[#355c7d] dark:text-[#7da5c8]" aria-hidden="true" />Modes Played
              </dt>
              <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-app-text sm:text-xl">
                {career.activeDailyModes} / {DAILY_MODES.length}
                {career.playedMapQuizCount > 0 && <span className="ml-1 text-xs font-normal text-app-accent">+{career.playedMapQuizCount} Maps</span>}
                {stats.friend_matches.games_played > 0 && <span className="ml-1 text-xs font-normal text-app-text-muted">+Duels</span>}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      {/* Active Modes Breakdown (Atlas Index Cards) */}
      {career.playedModes.length > 1 && (
        <section aria-label="Played modes overview" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-app-accent">
              Active Modes Breakdown
            </h2>
            <span className="font-mono text-[11px] text-app-text-muted">{career.playedModes.length} modes</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {career.playedModes.map((pm) => {
              const selected = activeTab === pm.id;
              return (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => handleSelectTab(pm.id)}
                  className={`group rounded-sm border border-t-2 ${pm.stripe} p-3 text-left transition-all cursor-pointer ${focusStyle} ${
                    selected
                      ? 'border-app-accent bg-app-surface-raised shadow-[2px_6px_16px_rgba(85,75,57,0.12)]'
                      : 'border-app-border/70 bg-app-surface shadow-[1px_2px_8px_rgba(85,75,57,0.06)] hover:-translate-y-0.5 hover:border-app-accent'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`truncate font-serif text-sm font-semibold ${selected ? 'text-app-accent' : 'text-app-text'}`}>
                      {pm.translate ? t(pm.label) : pm.label}
                    </span>
                    {pm.streak > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] font-semibold text-[#9a6b2f] dark:text-[#d4a359]">
                        <Flame size={10} aria-hidden="true" />{pm.streak}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-app-text">
                    {pm.points !== null ? `${formatNumber(pm.points)} pts` : `${formatNumber(pm.wins)} W`}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-sm bg-app-surface-muted">
                      <div className="h-full rounded-sm bg-app-accent" style={{ width: `${pm.winRatePct}%` }} />
                    </div>
                    <span className="font-mono text-[10px] text-app-text-muted">{pm.winRatePct}%</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Cartographic Mode Dossier (Game Statistics) */}
      <section
        aria-label={t('profile.gameStatistics')}
        className={`overflow-hidden rounded-sm border border-app-border border-t-[3px] ${activeStripe} bg-app-surface shadow-[1px_3px_10px_rgba(85,75,57,0.08)]`}
      >
        {/* Integrated Atlas Mode Switcher Bar */}
        <div className="border-b border-app-border/60 bg-app-surface-muted/55 px-4 py-3 sm:px-6">
          {/* Mobile Select */}
          <div className="w-full sm:hidden">
            <label htmlFor="profile-game" className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.14em] text-app-text-muted">
              {t('profile.chooseGame')}
            </label>
            <div className="relative">
              <select
                id="profile-game"
                value={activeTab}
                onChange={event => handleSelectTab(event.target.value as ProfileTab)}
                className="min-h-11 w-full appearance-none rounded-sm border border-app-border bg-app-surface py-2.5 pl-3.5 pr-9 text-sm text-app-text focus:border-app-accent focus:outline-none"
              >
                {GAME_GROUPS.map(group => <optgroup key={group.label} label={t(group.label)}>{group.modes.map(mode => <option key={mode.id} value={mode.id}>{t(mode.label)}</option>)}</optgroup>)}
                <optgroup label="Map Quizzes">
                  {MAP_QUIZ_LIST.map((entry) => {
                    const played = stats.map_quizzes?.[entry.scope]?.games_played ?? 0;
                    return (
                      <option key={entry.scope} value={`map_quiz:${entry.scope}`}>
                        {entry.title}{played > 0 ? ` (${played})` : ''}
                      </option>
                    );
                  })}
                </optgroup>
                <optgroup label={t('profile.justForFun')}><option value="friend_matches">{t('profile.friendMatches')}</option></optgroup>
              </select>
              <ChevronDown size={15} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-app-accent" />
            </div>
          </div>

          {/* Desktop Grouped Atlas Tabs */}
          <div className="hidden space-y-2.5 sm:block" role="group" aria-label={t('profile.chooseGame')}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {[
                ...GAME_GROUPS.map((g) => ({ label: t(g.label), items: g.modes.map((m) => ({ id: m.id as ProfileTab, label: t(m.label), played: stats[m.id].games_played })) })),
                { label: t('profile.justForFun'), items: [{ id: 'friend_matches' as ProfileTab, label: t('profile.friendMatches'), played: stats.friend_matches.games_played }] },
              ].map((group) => (
                <div key={group.label} className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-app-text-muted">{group.label}:</span>
                  {group.items.map((item) => {
                    const selected = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleSelectTab(item.id)}
                        className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${focusStyle} ${
                          selected
                            ? 'border-app-accent bg-app-accent text-app-canvas shadow-sm'
                            : item.played > 0
                              ? 'border-app-border/60 bg-app-surface text-app-text hover:border-app-accent'
                              : 'border-transparent bg-transparent text-app-text-muted hover:border-app-border/50 hover:text-app-text'
                        }`}
                      >
                        <span>{item.label}</span>
                        {item.played > 0 && (
                          <span className={`font-mono text-[10px] ${selected ? 'opacity-85' : 'text-app-text-muted'}`}>
                            {item.played}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-app-border/35 pt-2.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-app-text-muted">Map Quizzes:</span>
              {visibleMapQuizScopes.map((scope) => {
                const tabId: ProfileTab = `map_quiz:${scope}`;
                const selected = activeTab === tabId;
                const meta = getMapQuizMeta(scope);
                const played = stats.map_quizzes?.[scope]?.games_played ?? 0;
                return (
                  <button
                    key={scope}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleSelectTab(tabId)}
                    className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${focusStyle} ${
                      selected
                        ? 'border-app-accent bg-app-accent text-app-canvas shadow-sm'
                        : played > 0
                          ? 'border-app-border/60 bg-app-surface text-app-text hover:border-app-accent'
                          : 'border-transparent bg-transparent text-app-text-muted hover:border-app-border/50 hover:text-app-text'
                    }`}
                  >
                    <span>{meta.shortName}</span>
                    {played > 0 && (
                      <span className={`font-mono text-[10px] ${selected ? 'opacity-85' : 'text-app-text-muted'}`}>
                        {played}
                      </span>
                    )}
                  </button>
                );
              })}
              <select
                aria-label="Browse all map quizzes"
                value={mapQuizScope ?? ''}
                onChange={(event) => {
                  if (event.target.value) handleSelectTab(`map_quiz:${event.target.value}`);
                }}
                className="rounded-sm border border-app-border/70 bg-app-surface px-2.5 py-1 font-mono text-[11px] text-app-text-secondary focus:border-app-accent focus:outline-none cursor-pointer"
              >
                <option value="">All {MAP_QUIZ_LIST.length} map quizzes…</option>
                {MAP_QUIZ_LIST.map((entry) => {
                  const played = stats.map_quizzes?.[entry.scope]?.games_played ?? 0;
                  return (
                    <option key={entry.scope} value={entry.scope}>
                      {entry.title}{played > 0 ? ` (${played})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
        </div>

        {/* Dossier Header with Countrydle Artwork + Primary Play CTA */}
        <div className="flex flex-col gap-4 border-b border-app-border/55 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <div className="shrink-0 origin-left shadow-[1px_2px_6px_rgba(85,75,57,0.08)]">
              <ExploreGameArtwork game={activeCatalogGame} />
            </div>
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-app-accent">
                <Compass size={12} aria-hidden="true" />
                <span>{activeGroupTitle} · {t('profile.gameStatistics')}</span>
              </p>
              <h2 className="mt-1 font-serif text-2xl font-semibold leading-tight tracking-tight text-app-text sm:text-3xl">
                {modeLabel}
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-5 text-app-text-secondary sm:text-sm">
                {mapQuizMeta
                  ? `Daily ${mapQuizStats?.total_rounds || 10}-round interactive map challenge.`
                  : t(friendStats ? 'profile.friendMatchesInfo' : 'profile.statisticsDescription')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            <Link
              to={activePlayRoute}
              className={`inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-sm bg-app-accent px-4 py-2.5 text-xs font-semibold text-app-canvas shadow-[0_2px_8px_rgba(85,75,57,0.18)] transition-all hover:-translate-y-0.5 hover:bg-app-accent-hover ${focusStyle}`}
            >
              <Play size={13} aria-hidden="true" />
              <span>Play {mapQuizMeta ? mapQuizMeta.shortName : modeLabel}</span>
            </Link>
            {mapQuizMeta?.supportsTyping && (
              <Link
                to={`${mapQuizMeta.path}/type`}
                className={`inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-sm border border-app-border bg-app-surface px-3.5 py-2.5 text-xs font-semibold text-app-text transition-colors hover:border-app-accent hover:bg-app-surface-muted ${focusStyle}`}
              >
                <Keyboard size={13} className="text-app-accent" aria-hidden="true" />
                <span>Type</span>
              </Link>
            )}
          </div>
        </div>

        {/* Mode Ledger + In-Game Style Analytics */}
        <div className="space-y-5 p-5 sm:p-6">
          {currentStats ? (
            <dl
              aria-label="Summary metrics"
              className="grid grid-cols-2 divide-y divide-app-border/45 rounded-sm border border-app-border/70 border-t-2 border-t-app-accent bg-app-surface-raised shadow-[1px_2px_8px_rgba(85,75,57,0.06)] lg:grid-cols-4 lg:divide-x lg:divide-y-0"
            >
              <div className="min-w-0 px-4 py-3.5 sm:px-5">
                <dt className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.13em] text-app-text-muted">
                  <span className="truncate">{t('profile.totalPoints')}</span>
                  <Trophy size={13} className="shrink-0 text-app-accent" aria-hidden="true" />
                </dt>
                <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-app-accent sm:text-3xl">
                  {formatNumber(currentStats.points)}
                </dd>
                <dd className="mt-1 font-mono text-[11px] text-app-text-secondary">
                  {t('profile.averagePoints')}: <span className="font-semibold text-app-text">{formatNumber(Math.round(currentStats.average_points))}</span>
                </dd>
              </div>

              <div className="min-w-0 border-l border-app-border/45 px-4 py-3.5 sm:px-5 lg:border-l-0">
                <dt className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.13em] text-app-text-muted">
                  <span className="truncate">{t('profile.winRate')}</span>
                  <Percent size={13} className="shrink-0 text-app-accent" aria-hidden="true" />
                </dt>
                <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-app-text sm:text-3xl">
                  {Math.round(currentStats.win_rate * 100)}%
                </dd>
                <dd className="mt-1.5 space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-app-surface-muted">
                    <div
                      className="h-full rounded-sm bg-app-accent"
                      style={{ width: `${Math.min(100, Math.round(currentStats.win_rate * 100))}%` }}
                    />
                  </div>
                  <p className="font-mono text-[11px] text-app-text-secondary">
                    {t('profile.totalWins')}: <span className="font-semibold text-app-text">{formatNumber(currentStats.wins)}</span> · {t('profile.completedGames', { count: currentStats.completed_games })}
                  </p>
                </dd>
              </div>

              <div className="min-w-0 px-4 py-3.5 sm:px-5">
                <dt className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.13em] text-app-text-muted">
                  <span className="truncate">{t('profile.currentStreak')}</span>
                  <Flame size={13} className="shrink-0 text-[#9a6b2f] dark:text-[#d4a359]" aria-hidden="true" />
                </dt>
                <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#9a6b2f] dark:text-[#d4a359] sm:text-3xl">
                  {formatNumber(currentStats.streak)}
                </dd>
                <dd className="mt-1 font-mono text-[11px] text-app-text-secondary">
                  {t('profile.bestStreak')}: <span className="font-semibold text-app-text">{formatNumber(currentStats.best_streak)}</span>
                </dd>
              </div>

              <div className="min-w-0 border-l border-app-border/45 px-4 py-3.5 sm:px-5 lg:border-l-0">
                <dt className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.13em] text-app-text-muted">
                  <span className="truncate">{t('profile.gamesPlayed')}</span>
                  <Target size={13} className="shrink-0 text-[#355c7d] dark:text-[#7da5c8]" aria-hidden="true" />
                </dt>
                <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#355c7d] dark:text-[#7da5c8] sm:text-3xl">
                  {formatNumber(currentStats.games_played)}
                </dd>
                <dd className="mt-1 font-mono text-[11px] text-app-text-secondary">
                  {t('profile.averageWinningGuesses')}: <span className="font-semibold text-app-text">{currentStats.average_winning_guesses ? currentStats.average_winning_guesses.toFixed(1) : '0'}</span>
                </dd>
              </div>
            </dl>
          ) : mapQuizStats ? (
            <dl
              aria-label="Summary metrics"
              className="grid grid-cols-2 divide-y divide-app-border/45 rounded-sm border border-app-border/70 border-t-2 border-t-app-accent bg-app-surface-raised shadow-[1px_2px_8px_rgba(85,75,57,0.06)] lg:grid-cols-4 lg:divide-x lg:divide-y-0"
            >
              <div className="min-w-0 px-4 py-3.5 sm:px-5">
                <dt className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.13em] text-app-text-muted">
                  <span className="truncate">{t('profile.totalPoints')}</span>
                  <Trophy size={13} className="shrink-0 text-app-accent" aria-hidden="true" />
                </dt>
                <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-app-accent sm:text-3xl">
                  {formatNumber(mapQuizStats.points)}
                </dd>
                <dd className="mt-1 font-mono text-[11px] text-app-text-secondary">
                  {t('profile.averagePoints')}: <span className="font-semibold text-app-text">{formatNumber(Math.round(mapQuizStats.average_points))}</span>
                </dd>
              </div>

              <div className="min-w-0 border-l border-app-border/45 px-4 py-3.5 sm:px-5 lg:border-l-0">
                <dt className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.13em] text-app-text-muted">
                  <span className="truncate">Average Score</span>
                  <Award size={13} className="shrink-0 text-app-accent" aria-hidden="true" />
                </dt>
                <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-app-text sm:text-3xl">
                  {mapQuizStats.average_score.toFixed(1)}<span className="text-base font-normal text-app-text-muted">/{mapQuizStats.total_rounds}</span>
                </dd>
                <dd className="mt-1.5 space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-app-surface-muted">
                    <div
                      className="h-full rounded-sm bg-app-accent"
                      style={{ width: `${Math.min(100, Math.round((mapQuizStats.average_score / Math.max(1, mapQuizStats.total_rounds)) * 100))}%` }}
                    />
                  </div>
                  <p className="font-mono text-[11px] text-app-text-secondary">
                    Best: <span className="font-semibold text-app-text">{mapQuizStats.best_score}/{mapQuizStats.total_rounds}</span> · {mapQuizStats.perfect_games} perfect
                  </p>
                </dd>
              </div>

              <div className="min-w-0 px-4 py-3.5 sm:px-5">
                <dt className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.13em] text-app-text-muted">
                  <span className="truncate">{t('profile.currentStreak')}</span>
                  <Flame size={13} className="shrink-0 text-[#9a6b2f] dark:text-[#d4a359]" aria-hidden="true" />
                </dt>
                <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#9a6b2f] dark:text-[#d4a359] sm:text-3xl">
                  {formatNumber(mapQuizStats.streak)}
                </dd>
                <dd className="mt-1 font-mono text-[11px] text-app-text-secondary">
                  {t('profile.bestStreak')}: <span className="font-semibold text-app-text">{formatNumber(mapQuizStats.best_streak)}</span> · {Math.round(mapQuizStats.win_rate * 100)}% win
                </dd>
              </div>

              <div className="min-w-0 border-l border-app-border/45 px-4 py-3.5 sm:px-5 lg:border-l-0">
                <dt className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.13em] text-app-text-muted">
                  <span className="truncate">{t('profile.gamesPlayed')}</span>
                  <Target size={13} className="shrink-0 text-[#355c7d] dark:text-[#7da5c8]" aria-hidden="true" />
                </dt>
                <dd className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#355c7d] dark:text-[#7da5c8] sm:text-3xl">
                  {formatNumber(mapQuizStats.games_played)}
                </dd>
                <dd className="mt-1 font-mono text-[11px] text-app-text-secondary">
                  <span className="font-semibold text-app-text">{formatNumber(mapQuizStats.wins)}</span> wins · {formatNumber(mapQuizStats.completed_games)} completed
                </dd>
              </div>
            </dl>
          ) : (
            <dl
              aria-label="Summary metrics"
              className="grid grid-cols-2 divide-y divide-app-border/45 rounded-sm border border-app-border/70 border-t-2 border-t-[#9a6b2f] bg-app-surface-raised shadow-[1px_2px_8px_rgba(85,75,57,0.06)] sm:grid-cols-5 sm:divide-x sm:divide-y-0"
            >
              {[
                { label: t('profile.matchesPlayed'), value: formatNumber(friendStats!.games_played), icon: Target, tone: 'text-app-text' },
                { label: t('profile.matchWins'), value: formatNumber(friendStats!.wins), icon: Check, tone: 'text-app-accent' },
                { label: t('profile.matchLosses'), value: formatNumber(friendStats!.losses), icon: X, tone: 'text-[#a84436] dark:text-[#e07a6d]' },
                { label: t('profile.matchDraws'), value: formatNumber(friendStats!.draws), icon: Sparkles, tone: 'text-[#9a6b2f] dark:text-[#d4a359]' },
                { label: t('profile.matchWinRate'), value: `${Math.round(friendStats!.win_rate * 100)}%`, icon: Percent, tone: 'text-app-text' },
              ].map((metric) => (
                <div key={metric.label} className="min-w-0 px-4 py-3.5 last:col-span-2 sm:last:col-span-1">
                  <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-app-text-muted">
                    <metric.icon size={12} className="shrink-0 text-app-accent" aria-hidden="true" />
                    <span className="truncate">{metric.label}</span>
                  </dt>
                  <dd className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${metric.tone}`}>{metric.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {/* 2-Column In-Game Style Analytics Row */}
          {formItems.length > 0 && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Left: Solve / Score Distribution / Match Breakdown */}
              <div className="rounded-sm border border-app-border/60 bg-app-surface-raised p-4 shadow-[1px_2px_6px_rgba(85,75,57,0.05)] lg:col-span-6">
                <div className="flex items-center justify-between gap-2 border-b border-app-border/40 pb-2.5">
                  <h3 className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-app-accent">
                    {friendStats ? 'Match Breakdown' : mapQuizStats ? 'Score Distribution' : 'Solve Distribution'}
                  </h3>
                  <span className="font-mono text-[11px] text-app-text-muted">
                    {formatNumber(currentStats ? currentStats.history.length : mapQuizStats ? mapQuizStats.history.length : friendStats!.history.length)} logged
                  </span>
                </div>
                <div className="mt-3 space-y-2.5">
                  {distributionBuckets.map((bucket) => {
                    const widthPct = bucket.count > 0 ? Math.max(8, Math.round((bucket.count / distributionMax) * 100)) : 0;
                    const barColor = bucket.tone === 'won'
                      ? 'bg-app-accent'
                      : bucket.tone === 'draw'
                        ? 'bg-[#9a6b2f]/80 dark:bg-[#d4a359]/80'
                        : 'bg-[#a84436]/80 dark:bg-[#e07a6d]/80';
                    return (
                      <div key={bucket.label} className="flex items-center gap-3 text-xs">
                        <span className="w-24 shrink-0 font-mono text-[11px] text-app-text-secondary">
                          {bucket.label}
                        </span>
                        <div className="h-5 flex-1 overflow-hidden rounded-sm bg-app-surface-muted/80">
                          {bucket.count > 0 && (
                            <div
                              className={`flex h-full items-center justify-end rounded-sm px-2 font-mono text-[10px] font-bold text-app-canvas transition-all ${barColor}`}
                              style={{ width: `${widthPct}%` }}
                            >
                              {bucket.count}
                            </div>
                          )}
                        </div>
                        <span className="w-16 shrink-0 text-right font-mono text-[11px] tabular-nums text-app-text-muted">
                          {bucket.count} ({bucket.pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Expedition Log on Cartographer's Desk Mat */}
              <div className="rounded-sm border border-app-border/60 cartography-desk-mat p-4 shadow-[inset_0_1px_4px_rgba(85,75,57,0.08)] lg:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-app-border/40 pb-2.5">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-app-accent">
                    Expedition Log · Last {formItems.length}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-app-text-secondary">
                    {recentTally.won}W{friendStats ? ` · ${recentTally.draw}D` : ''} · {recentTally.lost}L
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Recent game outcomes">
                  {formItems.map((item) => (
                    <span
                      key={item.key}
                      title={item.tooltip}
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-sm border font-mono text-[11px] font-bold shadow-[0_1px_2px_rgba(85,75,57,0.08)] ${
                        item.outcome === 'won'
                          ? 'border-app-accent/45 bg-app-accent/15 text-app-accent'
                          : item.outcome === 'draw'
                            ? 'border-[#9a6b2f]/45 bg-[#9a6b2f]/15 text-[#9a6b2f] dark:text-[#d4a359]'
                            : 'border-[#a84436]/40 bg-[#a84436]/12 text-[#a84436] dark:text-[#e07a6d]'
                      }`}
                    >
                      {item.outcome === 'won' ? 'W' : item.outcome === 'draw' ? 'D' : 'L'}
                    </span>
                  ))}
                </div>
                <p className="mt-3 font-mono text-[10px] text-app-text-muted">
                  Oldest → Most recent · Hover a stamp for details
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Recent Games History Section */}
      <section aria-labelledby="profile-history-title" className="overflow-hidden rounded-sm border border-app-border bg-app-surface shadow-[1px_3px_10px_rgba(85,75,57,0.08)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-app-border/60 bg-app-surface-muted/40 px-5 py-4">
          <h2 id="profile-history-title" className="font-serif text-xl font-semibold text-app-text">
            {t(activeTab === 'friend_matches' ? 'profile.recentFriendMatches' : 'profile.recentGames', { mode: modeLabel })}
          </h2>
          <div className="inline-flex flex-wrap rounded-sm border border-app-border/70 bg-app-surface-muted p-0.5" role="group" aria-label="Filter game history">
            {(friendStats ? (['all', 'won', 'lost', 'draw'] as const) : (['all', 'won', 'lost'] as const)).map((f) => {
              const selected = historyFilter === f;
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectFilter(f)}
                  className={`rounded-sm px-3 py-1 font-mono text-xs font-semibold capitalize transition-colors cursor-pointer ${focusStyle} ${
                    selected
                      ? 'bg-app-surface text-app-accent shadow-sm'
                      : 'text-app-text-secondary hover:text-app-text'
                  }`}
                >
                  {f}
                </button>
              );
            })}
          </div>
        </div>

        {currentStats && (visibleDailyHistory.length > 0 ? (
          <ul className="divide-y divide-app-border/30">
            {visibleDailyHistory.map((game, index) => (
              <li key={`${game.date}-${index}`} className="flex items-center gap-3 px-5 py-4 transition-colors hover:bg-app-surface-muted/35 sm:gap-4">
                <span
                  className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-sm border sm:flex ${
                    game.won
                      ? 'border-app-accent/40 bg-app-accent/12 text-app-accent'
                      : 'border-[#a84436]/35 bg-[#a84436]/10 text-[#a84436] dark:text-[#e07a6d]'
                  }`}
                  aria-hidden="true"
                >
                  {game.won ? <Check size={16} /> : <X size={16} />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <time dateTime={game.date} className="font-mono text-xs text-app-text-muted">{game.date}</time>
                    <span
                      className={`inline-flex items-center rounded-sm border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        game.won
                          ? 'border-app-accent/35 bg-app-accent/10 text-app-accent'
                          : 'border-[#a84436]/35 bg-[#a84436]/10 text-[#a84436] dark:text-[#e07a6d]'
                      }`}
                    >
                      {t(game.won ? 'profile.won' : 'profile.lost')}
                    </span>
                  </div>
                  <p className="mt-1 break-words font-serif text-base font-medium text-app-text">
                    {game.target_name === '???' ? t('profile.hiddenAnswer') : game.target_name}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-app-text-muted">{t('profile.attempts', { count: game.attempts })}</p>
                </div>
                <p
                  className={`max-w-[45%] break-words text-right font-mono text-sm font-semibold tabular-nums sm:text-base ${
                    game.won ? 'text-app-accent' : 'text-app-text-secondary'
                  }`}
                >
                  {t('profile.points', { points: formatNumber(game.points) })}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-3 py-14 text-center text-sm text-app-text-secondary">
            <Target size={24} className="text-app-accent" aria-hidden="true" />
            <p>{t('profile.noGames')}</p>
          </div>
        ))}

        {mapQuizStats && (visibleMapQuizHistory.length > 0 ? (
          <ul className="divide-y divide-app-border/30">
            {visibleMapQuizHistory.map((game, index) => {
              const duration = formatElapsed(game.elapsed_seconds);
              const isPerfect = game.total_rounds > 0 && game.score >= game.total_rounds;
              return (
                <li key={`${game.date}-${index}`} className="flex items-center gap-3 px-5 py-4 transition-colors hover:bg-app-surface-muted/35 sm:gap-4">
                  <span
                    className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-sm border sm:flex ${
                      game.won
                        ? 'border-app-accent/40 bg-app-accent/12 text-app-accent'
                        : 'border-[#a84436]/35 bg-[#a84436]/10 text-[#a84436] dark:text-[#e07a6d]'
                    }`}
                    aria-hidden="true"
                  >
                    {game.won ? <Check size={16} /> : <X size={16} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <time dateTime={game.date} className="font-mono text-xs text-app-text-muted">{game.date}</time>
                      <span
                        className={`inline-flex items-center rounded-sm border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          game.won
                            ? 'border-app-accent/35 bg-app-accent/10 text-app-accent'
                            : 'border-[#a84436]/35 bg-[#a84436]/10 text-[#a84436] dark:text-[#e07a6d]'
                        }`}
                      >
                        {t(game.won ? 'profile.won' : 'profile.lost')}
                      </span>
                      {isPerfect && (
                        <span className="inline-flex items-center rounded-sm border border-[#9a6b2f]/40 bg-[#9a6b2f]/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#9a6b2f] dark:text-[#d4a359]">
                          Perfect
                        </span>
                      )}
                    </div>
                    <p className="mt-1 font-serif text-base font-medium text-app-text">
                      {game.score} / {game.total_rounds} correct
                    </p>
                    {duration && (
                      <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs text-app-text-muted">
                        <Clock size={11} aria-hidden="true" />
                        <span>{duration}</span>
                      </p>
                    )}
                  </div>
                  <p
                    className={`max-w-[45%] break-words text-right font-mono text-sm font-semibold tabular-nums sm:text-base ${
                      game.won ? 'text-app-accent' : 'text-app-text-secondary'
                    }`}
                  >
                    {t('profile.points', { points: formatNumber(game.points) })}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-3 py-14 text-center text-sm text-app-text-secondary">
            <Target size={24} className="text-app-accent" aria-hidden="true" />
            <p>{t('profile.noGames')}</p>
          </div>
        ))}

        {friendStats && (visibleFriendHistory.length > 0 ? (
          <ul className="divide-y divide-app-border/30">
            {visibleFriendHistory.map(match => (
              <li key={match.id} className="flex items-center gap-3 px-5 py-4 transition-colors hover:bg-app-surface-muted/35 sm:gap-4">
                <span
                  className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-sm border sm:flex ${
                    match.outcome === 'won'
                      ? 'border-app-accent/40 bg-app-accent/12 text-app-accent'
                      : match.outcome === 'draw'
                        ? 'border-[#9a6b2f]/40 bg-[#9a6b2f]/12 text-[#9a6b2f] dark:text-[#d4a359]'
                        : 'border-[#a84436]/35 bg-[#a84436]/10 text-[#a84436] dark:text-[#e07a6d]'
                  }`}
                  aria-hidden="true"
                >
                  {match.outcome === 'won' ? <Check size={16} /> : match.outcome === 'lost' ? <X size={16} /> : <Sparkles size={15} />}
                </span>
                <div className="min-w-0 flex-1">
                  <time dateTime={match.finished_at} className="font-mono text-xs text-app-text-muted">
                    {new Date(match.finished_at).toLocaleString('en-US')}
                  </time>
                  <p className="mt-1 font-serif text-base font-medium text-app-text">
                    {t(`profile.friendModes.${match.mode}`, { defaultValue: match.mode })}
                  </p>
                </div>
                <p
                  className={`text-right font-mono text-xs font-semibold uppercase tracking-wider sm:text-sm ${
                    match.outcome === 'won'
                      ? 'text-app-accent'
                      : match.outcome === 'draw'
                        ? 'text-[#9a6b2f] dark:text-[#d4a359]'
                        : 'text-app-text-secondary'
                  }`}
                >
                  {t(`profile.matchOutcome.${match.outcome}`)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-3 py-14 text-center text-sm text-app-text-secondary">
            <Target size={24} className="text-app-accent" aria-hidden="true" />
            <p>{t('profile.noFriendMatches')}</p>
          </div>
        ))}

        {totalFilteredCount > visibleLimit && (
          <div className="border-t border-app-border/45 bg-app-surface-muted/35 px-5 py-3 text-center">
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + HISTORY_PAGE_SIZE)}
              className={`rounded-sm border border-app-border bg-app-surface px-4 py-1.5 font-mono text-xs font-semibold text-app-text transition-colors hover:border-app-accent hover:text-app-accent cursor-pointer ${focusStyle}`}
            >
              Show more ({totalFilteredCount - visibleLimit} remaining)
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
