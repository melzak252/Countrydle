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
  Edit2,
  Flame,
  Gamepad2,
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
type ProfileTab = GameMode | 'friend_matches';
type HistoryFilter = 'all' | 'won' | 'lost' | 'draw';

const PLAY_ROUTES: Record<ProfileTab, string> = {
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
    const playedModes: Array<{
      id: ProfileTab;
      label: string;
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
        gamesPlayed: stats.friend_matches.games_played,
        wins: stats.friend_matches.wins,
        winRatePct: Math.round(stats.friend_matches.win_rate * 100),
        points: null,
        streak: 0,
      });
    }

    playedModes.sort((a, b) => (b.points ?? -1) - (a.points ?? -1) || b.gamesPlayed - a.gamesPlayed);

    return { totalPoints, totalWins, bestStreak, activeDailyModes, playedModes };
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

  const friendStats = activeTab === 'friend_matches' ? stats.friend_matches : null;
  const currentStats = activeTab === 'friend_matches' ? null : stats[activeTab];
  const modeLabel = activeTab === 'friend_matches'
    ? t('profile.friendMatches')
    : t(DAILY_MODES.find(mode => mode.id === activeTab)!.label);

  const filteredDailyHistory = currentStats
    ? currentStats.history.filter((g) => (historyFilter === 'all' ? true : historyFilter === 'won' ? g.won : !g.won))
    : [];
  const filteredFriendHistory = friendStats
    ? friendStats.history.filter((m) => (historyFilter === 'all' ? true : m.outcome === historyFilter))
    : [];
  const totalFilteredCount = currentStats ? filteredDailyHistory.length : filteredFriendHistory.length;
  const visibleDailyHistory = filteredDailyHistory.slice(0, visibleLimit);
  const visibleFriendHistory = filteredFriendHistory.slice(0, visibleLimit);

  const formItems = currentStats
    ? [...currentStats.history].slice(0, 20).reverse().map((g, idx) => ({
        key: `${g.date}-${idx}`,
        outcome: g.won ? ('won' as const) : ('lost' as const),
        tooltip: `${g.date}: ${g.target_name === '???' ? t('profile.hiddenAnswer') : g.target_name} (${g.won ? 'Won' : 'Lost'} · ${formatNumber(g.points)} pts)`,
      }))
    : [...friendStats!.history].slice(0, 20).reverse().map((m) => ({
        key: m.id,
        outcome: m.outcome,
        tooltip: `${new Date(m.finished_at).toLocaleDateString('en-US')}: ${t(`profile.friendModes.${m.mode}`, { defaultValue: m.mode })} (${t(`profile.matchOutcome.${m.outcome}`)})`,
      }));

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-6 pb-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/" className={`inline-flex min-h-10 items-center gap-2 text-sm text-app-text-secondary transition-colors hover:text-app-accent ${focusStyle}`}>
          <ArrowLeft size={15} aria-hidden="true" />{t('common.backHome', 'Back to Countrydle')}
        </Link>
        <Link
          to={PLAY_ROUTES[activeTab]}
          className={`inline-flex items-center gap-2 rounded-md bg-app-accent px-3.5 py-2 text-xs font-semibold text-app-canvas shadow-sm transition-colors hover:bg-app-accent-hover ${focusStyle}`}
        >
          <Play size={13} aria-hidden="true" />
          <span>Play {modeLabel}</span>
        </Link>
      </div>

      {/* Cartographic Identity + Career Overview Header */}
      <header className="overflow-hidden rounded-md border border-app-border/40 bg-app-surface shadow-sm">
        <div className="h-1.5 w-full bg-gradient-to-r from-app-accent via-emerald-600/70 to-amber-600/60" aria-hidden="true" />
        <div className="p-5 sm:p-7">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
              <div
                aria-hidden="true"
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-app-accent/30 bg-app-accent/10 font-serif text-2xl font-semibold text-app-accent shadow-inner sm:h-20 sm:w-20 sm:text-3xl"
              >
                {stats.user.username.substring(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-app-accent">{t('profile.playerProfile')}</p>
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
                        className="min-h-10 min-w-0 flex-1 rounded-md border border-app-border/40 bg-app-surface-raised px-3 text-base text-app-text focus:border-app-accent focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={updateLoading || !newUsername.trim()}
                        aria-label={t('profile.save')}
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-app-accent text-app-canvas hover:bg-app-accent-hover disabled:opacity-40 cursor-pointer ${focusStyle}`}
                      >
                        {updateLoading ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
                      </button>
                      <button
                        type="button"
                        disabled={updateLoading}
                        aria-label={t('profile.cancel')}
                        onClick={() => { setIsEditing(false); setNewUsername(stats.user.username); }}
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-app-border/40 text-app-text-secondary hover:text-app-text disabled:opacity-40 cursor-pointer ${focusStyle}`}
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
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-app-border/40 bg-app-surface-muted/60 text-app-text-secondary transition-colors hover:border-app-accent hover:text-app-accent cursor-pointer ${focusStyle}`}
                      >
                        <Edit2 size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-app-text-secondary">
                  {stats.user.created_at && (
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays size={13} className="text-app-text-muted" aria-hidden="true" />
                      {t('profile.memberSince', { date: new Date(stats.user.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) })}
                    </span>
                  )}
                  {isOwnProfile && (
                    <span className="rounded-full border border-app-accent/30 bg-app-accent/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-app-accent">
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
                  className={`inline-flex items-center gap-2 rounded-md border border-app-border/40 bg-app-surface-muted/70 px-3 py-2 text-xs font-medium text-app-text transition-colors hover:border-app-accent hover:text-app-accent cursor-pointer ${focusStyle}`}
                >
                  <Mail size={14} aria-hidden="true" />
                  <span>Messages</span>
                  {unreadMessagesCount > 0 && (
                    <span className="rounded-full bg-app-accent px-1.5 py-0.5 font-mono text-[10px] font-semibold text-app-canvas">
                      {unreadMessagesCount}
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Career Summary Strip */}
          <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-app-border/25 pt-5 sm:grid-cols-4">
            <div className="rounded-md border border-app-border/25 bg-app-surface-muted/40 px-3.5 py-2.5">
              <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-app-text-muted">
                <Trophy size={12} className="text-app-accent" aria-hidden="true" />Career Points
              </dt>
              <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-app-text sm:text-xl">
                {formatNumber(career.totalPoints)}
              </dd>
            </div>
            <div className="rounded-md border border-app-border/25 bg-app-surface-muted/40 px-3.5 py-2.5">
              <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-app-text-muted">
                <Award size={12} className="text-emerald-700 dark:text-emerald-400" aria-hidden="true" />Total Wins
              </dt>
              <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-app-text sm:text-xl">
                {formatNumber(career.totalWins)}
              </dd>
            </div>
            <div className="rounded-md border border-app-border/25 bg-app-surface-muted/40 px-3.5 py-2.5">
              <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-app-text-muted">
                <Flame size={12} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />Best Streak
              </dt>
              <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-app-text sm:text-xl">
                {formatNumber(career.bestStreak)}
              </dd>
            </div>
            <div className="rounded-md border border-app-border/25 bg-app-surface-muted/40 px-3.5 py-2.5">
              <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-app-text-muted">
                <Gamepad2 size={12} className="text-app-accent" aria-hidden="true" />Modes Played
              </dt>
              <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-app-text sm:text-xl">
                {career.activeDailyModes} / {DAILY_MODES.length}
                {stats.friend_matches.games_played > 0 && <span className="ml-1 text-xs font-normal text-app-text-muted">+Duels</span>}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      {/* Active Modes Breakdown (quick jump across modes actually played) */}
      {career.playedModes.length > 1 && (
        <section aria-label="Played modes overview" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-app-text-muted">
              Active Modes Breakdown
            </h2>
            <span className="font-mono text-[11px] text-app-text-muted">{career.playedModes.length} modes</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
            {career.playedModes.map((pm) => {
              const selected = activeTab === pm.id;
              return (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => handleSelectTab(pm.id)}
                  className={`group rounded-md border p-3 text-left transition-all cursor-pointer ${focusStyle} ${
                    selected
                      ? 'border-app-accent bg-app-accent/10 shadow-sm'
                      : 'border-app-border/30 bg-app-surface hover:border-app-accent/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`truncate text-xs font-semibold ${selected ? 'text-app-accent' : 'text-app-text'}`}>
                      {t(pm.label)}
                    </span>
                    {pm.streak > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        <Flame size={10} aria-hidden="true" />{pm.streak}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 font-mono text-sm font-bold tabular-nums text-app-text">
                    {pm.points !== null ? `${formatNumber(pm.points)} pts` : `${formatNumber(pm.wins)} W`}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-app-surface-muted">
                      <div className="h-full rounded-full bg-app-accent" style={{ width: `${pm.winRatePct}%` }} />
                    </div>
                    <span className="font-mono text-[10px] text-app-text-muted">{pm.winRatePct}%</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Mode Switcher + Selected Mode Statistics */}
      <section aria-label={t('profile.gameStatistics')} className="space-y-5 rounded-md border border-app-border/35 bg-app-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-app-text">{modeLabel} — {t('profile.gameStatistics')}</h2>
            <p className="mt-1 max-w-2xl text-sm text-app-text-secondary">
              {t(friendStats ? 'profile.friendMatchesInfo' : 'profile.statisticsDescription')}
            </p>
          </div>
          {/* Mobile Select */}
          <div className="w-full sm:hidden">
            <label htmlFor="profile-game" className="mb-1.5 block text-xs text-app-text-secondary">{t('profile.chooseGame')}</label>
            <div className="relative">
              <select
                id="profile-game"
                value={activeTab}
                onChange={event => handleSelectTab(event.target.value as ProfileTab)}
                className="min-h-11 w-full appearance-none rounded-md border border-app-border/40 bg-app-surface-raised py-2.5 pl-3.5 pr-9 text-sm text-app-text focus:border-app-accent focus:outline-none"
              >
                {GAME_GROUPS.map(group => <optgroup key={group.label} label={t(group.label)}>{group.modes.map(mode => <option key={mode.id} value={mode.id}>{t(mode.label)}</option>)}</optgroup>)}
                <optgroup label={t('profile.justForFun')}><option value="friend_matches">{t('profile.friendMatches')}</option></optgroup>
              </select>
              <ChevronDown size={15} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-app-accent" />
            </div>
          </div>
        </div>

        {/* Desktop Grouped Mode Pills */}
        <div className="hidden flex-wrap items-center gap-x-4 gap-y-2 border-y border-app-border/25 py-3 sm:flex" role="group" aria-label={t('profile.chooseGame')}>
          {[
            ...GAME_GROUPS.map((g) => ({ label: t(g.label), items: g.modes.map((m) => ({ id: m.id as ProfileTab, label: t(m.label), played: stats[m.id].games_played })) })),
            { label: t('profile.justForFun'), items: [{ id: 'friend_matches' as ProfileTab, label: t('profile.friendMatches'), played: stats.friend_matches.games_played }] },
          ].map((group) => (
            <div key={group.label} className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] uppercase tracking-wider text-app-text-muted">{group.label}:</span>
              {group.items.map((item) => {
                const selected = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleSelectTab(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${focusStyle} ${
                      selected
                        ? 'border-app-accent bg-app-accent text-app-canvas'
                        : item.played > 0
                          ? 'border-app-border/35 bg-app-surface-muted/70 text-app-text hover:border-app-accent/60'
                          : 'border-app-border/20 bg-transparent text-app-text-muted hover:text-app-text'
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

        {/* Stat KPI Cards */}
        {currentStats ? (
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-md border border-app-border/30 border-t-2 border-t-app-accent bg-app-surface-raised p-4">
              <dt className="flex items-center justify-between text-xs font-medium text-app-text-secondary">
                <span>{t('profile.totalPoints')}</span>
                <Trophy size={14} className="text-app-accent" aria-hidden="true" />
              </dt>
              <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-app-text sm:text-3xl">{formatNumber(currentStats.points)}</dd>
              <dd className="mt-1.5 text-xs text-app-text-muted">
                {t('profile.averagePoints')}: <span className="font-mono font-semibold text-app-text-secondary">{formatNumber(Math.round(currentStats.average_points))}</span>
              </dd>
            </div>

            <div className="rounded-md border border-app-border/30 border-t-2 border-t-emerald-600/75 bg-app-surface-raised p-4">
              <dt className="flex items-center justify-between text-xs font-medium text-app-text-secondary">
                <span>{t('profile.winRate')}</span>
                <Percent size={14} className="text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              </dt>
              <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-app-text sm:text-3xl">
                {Math.round(currentStats.win_rate * 100)}%
              </dd>
              <dd className="mt-2 space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-app-surface-muted">
                  <div
                    className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400"
                    style={{ width: `${Math.min(100, Math.round(currentStats.win_rate * 100))}%` }}
                  />
                </div>
                <p className="text-xs text-app-text-muted">
                  {t('profile.totalWins')}: <span className="font-mono font-semibold text-app-text-secondary">{formatNumber(currentStats.wins)}</span> · {t('profile.completedGames', { count: currentStats.completed_games })}
                </p>
              </dd>
            </div>

            <div className="rounded-md border border-app-border/30 border-t-2 border-t-amber-600/75 bg-app-surface-raised p-4">
              <dt className="flex items-center justify-between text-xs font-medium text-app-text-secondary">
                <span>{t('profile.currentStreak')}</span>
                <Flame size={14} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
              </dt>
              <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-app-text sm:text-3xl">{formatNumber(currentStats.streak)}</dd>
              <dd className="mt-1.5 text-xs text-app-text-muted">
                {t('profile.bestStreak')}: <span className="font-mono font-semibold text-app-text-secondary">{formatNumber(currentStats.best_streak)}</span>
              </dd>
            </div>

            <div className="rounded-md border border-app-border/30 border-t-2 border-t-sky-600/70 bg-app-surface-raised p-4">
              <dt className="flex items-center justify-between text-xs font-medium text-app-text-secondary">
                <span>{t('profile.gamesPlayed')}</span>
                <Target size={14} className="text-sky-700 dark:text-sky-400" aria-hidden="true" />
              </dt>
              <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-app-text sm:text-3xl">{formatNumber(currentStats.games_played)}</dd>
              <dd className="mt-1.5 text-xs text-app-text-muted">
                {t('profile.averageWinningGuesses')}: <span className="font-mono font-semibold text-app-text-secondary">{currentStats.average_winning_guesses ? currentStats.average_winning_guesses.toFixed(1) : '0'}</span>
              </dd>
            </div>
          </dl>
        ) : (
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              { label: t('profile.matchesPlayed'), value: formatNumber(friendStats!.games_played), icon: Target },
              { label: t('profile.matchWins'), value: formatNumber(friendStats!.wins), icon: Check },
              { label: t('profile.matchLosses'), value: formatNumber(friendStats!.losses), icon: X },
              { label: t('profile.matchDraws'), value: formatNumber(friendStats!.draws), icon: Sparkles },
              { label: t('profile.matchWinRate'), value: `${Math.round(friendStats!.win_rate * 100)}%`, icon: Percent },
            ].map((metric) => (
              <div key={metric.label} className="rounded-md border border-app-border/30 bg-app-surface-raised p-4 last:col-span-2 lg:last:col-span-1">
                <dt className="flex items-center gap-2 text-xs text-app-text-secondary">
                  <metric.icon size={14} className="shrink-0 text-app-accent" aria-hidden="true" />
                  {metric.label}
                </dt>
                <dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-app-text">{metric.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {/* Recent Form Strip */}
        {formItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-app-border/25 bg-app-surface-muted/40 px-4 py-3">
            <span className="font-mono text-[11px] uppercase tracking-wider text-app-text-muted">
              Recent Form (last {formItems.length})
            </span>
            <div className="flex flex-wrap items-center gap-1" aria-label="Recent game outcomes">
              {formItems.map((item) => (
                <span
                  key={item.key}
                  title={item.tooltip}
                  className={`inline-flex h-6 w-6 items-center justify-center rounded text-[10px] font-mono font-bold border ${
                    item.outcome === 'won'
                      ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : item.outcome === 'draw'
                        ? 'border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {item.outcome === 'won' ? 'W' : item.outcome === 'draw' ? 'D' : 'L'}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Recent Games History Section */}
      <section aria-labelledby="profile-history-title" className="overflow-hidden rounded-md border border-app-border/35 bg-app-surface shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-app-border/25 px-5 py-4">
          <h2 id="profile-history-title" className="font-serif text-xl font-semibold text-app-text">
            {t(activeTab === 'friend_matches' ? 'profile.recentFriendMatches' : 'profile.recentGames', { mode: modeLabel })}
          </h2>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter game history">
            {(friendStats ? (['all', 'won', 'lost', 'draw'] as const) : (['all', 'won', 'lost'] as const)).map((f) => {
              const selected = historyFilter === f;
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectFilter(f)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors cursor-pointer ${focusStyle} ${
                    selected
                      ? 'border-app-accent bg-app-accent text-app-canvas'
                      : 'border-app-border/30 bg-app-surface-muted/70 text-app-text-secondary hover:text-app-text'
                  }`}
                >
                  {f}
                </button>
              );
            })}
          </div>
        </div>

        {currentStats && (visibleDailyHistory.length > 0 ? (
          <ul className="divide-y divide-app-border/20">
            {visibleDailyHistory.map((game, index) => (
              <li key={`${game.date}-${index}`} className="flex items-center gap-3 px-5 py-4 transition-colors hover:bg-app-surface-muted/35 sm:gap-4">
                <span
                  className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-md border sm:flex ${
                    game.won
                      ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      : 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  }`}
                  aria-hidden="true"
                >
                  {game.won ? <Check size={16} /> : <X size={16} />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <time dateTime={game.date} className="font-mono text-xs text-app-text-muted">{game.date}</time>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        game.won
                          ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {t(game.won ? 'profile.won' : 'profile.lost')}
                    </span>
                  </div>
                  <p className="mt-1 break-words text-sm font-medium text-app-text">
                    {game.target_name === '???' ? t('profile.hiddenAnswer') : game.target_name}
                  </p>
                  <p className="mt-0.5 text-xs text-app-text-muted">{t('profile.attempts', { count: game.attempts })}</p>
                </div>
                <p
                  className={`max-w-[45%] break-words text-right font-mono text-sm font-semibold tabular-nums sm:text-base ${
                    game.won ? 'text-emerald-700 dark:text-emerald-300' : 'text-app-text-secondary'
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

        {friendStats && (visibleFriendHistory.length > 0 ? (
          <ul className="divide-y divide-app-border/20">
            {visibleFriendHistory.map(match => (
              <li key={match.id} className="flex items-center gap-3 px-5 py-4 transition-colors hover:bg-app-surface-muted/35 sm:gap-4">
                <span
                  className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-md border sm:flex ${
                    match.outcome === 'won'
                      ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      : match.outcome === 'draw'
                        ? 'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                        : 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  }`}
                  aria-hidden="true"
                >
                  {match.outcome === 'won' ? <Check size={16} /> : match.outcome === 'lost' ? <X size={16} /> : <Sparkles size={15} />}
                </span>
                <div className="min-w-0 flex-1">
                  <time dateTime={match.finished_at} className="font-mono text-xs text-app-text-muted">
                    {new Date(match.finished_at).toLocaleString('en-US')}
                  </time>
                  <p className="mt-1 text-sm font-medium text-app-text">
                    {t(`profile.friendModes.${match.mode}`, { defaultValue: match.mode })}
                  </p>
                </div>
                <p
                  className={`text-right text-sm font-semibold ${
                    match.outcome === 'won'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : match.outcome === 'draw'
                        ? 'text-amber-700 dark:text-amber-300'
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
          <div className="border-t border-app-border/25 bg-app-surface-muted/30 px-5 py-3 text-center">
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + HISTORY_PAGE_SIZE)}
              className={`rounded-md border border-app-border/40 bg-app-surface px-4 py-1.5 text-xs font-medium text-app-text transition-colors hover:border-app-accent hover:text-app-accent cursor-pointer ${focusStyle}`}
            >
              Show more ({totalFilteredCount - visibleLimit} remaining)
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
