import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Calendar, ChevronRight, DollarSign, RefreshCw, Search, Trophy, Users } from 'lucide-react';
import { adminService } from '../../services/api';
import { CITY_MAP_QUIZ_CATALOG, REGION_MAP_QUIZ_CATALOG } from '../../lib/mapQuizCatalog';
import type { CountryCostDay } from '../../types/countryCostReport';

export interface AdminModeStats {
  mode_key: string;
  mode_label: string;
  target_name: string;
  players: number;
  sessions: number;
  winners: number;
  win_rate_pct: number;
  questions: number;
  guesses: number;
  avg_questions_won?: number;
  avg_guesses_won?: number;
}

export interface AdminHistoryDay {
  date: string;
  total_players: number;
  total_winners: number;
  win_rate_pct: number;
  total_questions: number;
  total_guesses: number;
  avg_questions_won?: number;
  avg_guesses_won?: number;
}

export interface AdminOverviewData {
  date: string;
  today?: {
    total_players: number;
    total_sessions: number;
    total_questions: number;
    total_guesses: number;
    win_rate_pct: number;
    total_winners: number;
  };
  modes_today?: AdminModeStats[];
  history_14d?: AdminHistoryDay[];
}

interface AdminOverviewTabProps {
  overview: AdminOverviewData | null;
  isLoading: boolean;
  error: string | null;
  onOpenSessions: (mode: string) => void;
  onOpenCosts: () => void;
  onRefresh: () => void;
}

type CategoryId = 'active' | 'all' | 'world' | 'poland' | 'uk_us' | 'city_maps' | 'region_maps' | 'symbols';

const CITY_MAP_MODE_KEYS = new Set(CITY_MAP_QUIZ_CATALOG.map((c) => `map_quiz:${c.scope}`));
const REGION_MAP_MODE_KEYS = new Set(REGION_MAP_QUIZ_CATALOG.map((r) => `map_quiz:${r.scope}`));

const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'active', label: 'Active Today' },
  { id: 'all', label: 'All Modes' },
  { id: 'world', label: 'World & Continents' },
  { id: 'poland', label: 'Poland' },
  { id: 'uk_us', label: 'UK & US' },
  { id: 'city_maps', label: 'City Maps' },
  { id: 'region_maps', label: 'Country Regions' },
  { id: 'symbols', label: 'Symbols & Quizzes' },
];

function classifyModeCategory(modeKey: string): Exclude<CategoryId, 'active' | 'all'> {
  if (
    modeKey === 'countrydle' ||
    modeKey === 'atlas_link' ||
    modeKey === 'flagdle' ||
    modeKey === 'flag_shades' ||
    modeKey === 'border_hop' ||
    modeKey.startsWith('continental:')
  ) {
    return 'world';
  }
  if (
    modeKey === 'powiatdle' ||
    modeKey === 'wojewodztwodle' ||
    modeKey === 'plates_quiz' ||
    modeKey === 'map_quiz:powiaty' ||
    modeKey === 'border_hop:powiaty'
  ) {
    return 'poland';
  }
  if (
    modeKey === 'us_statedle' ||
    modeKey === 'countydle' ||
    modeKey === 'border_hop:us_states' ||
    modeKey === 'map_quiz:us_states' ||
    modeKey === 'map_quiz:london_boroughs' ||
    modeKey === 'map_quiz:england_counties'
  ) {
    return 'uk_us';
  }
  if (CITY_MAP_MODE_KEYS.has(modeKey)) {
    return 'city_maps';
  }
  if (REGION_MAP_MODE_KEYS.has(modeKey)) {
    return 'region_maps';
  }
  return 'symbols';
}

export const AdminOverviewTab: React.FC<AdminOverviewTabProps> = ({
  overview,
  isLoading,
  error,
  onRefresh,
  onOpenSessions,
  onOpenCosts,
}) => {
  const hasOverview = overview !== null;
  const num = new Intl.NumberFormat('en-US');
  const dateFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' });

  const [cost, setCost] = useState<CountryCostDay | null>(null);
  const [costState, setCostState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [costRevision, setCostRevision] = useState(0);
  const [category, setCategory] = useState<CategoryId>('active');
  const [modeSearch, setModeSearch] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    adminService
      .getCountrydleCosts(1, controller.signal)
      .then((report) => {
        if (!controller.signal.aborted) {
          setCost(report.days[0] ?? null);
          setCostState('ready');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setCostState('error');
      });
    return () => controller.abort();
  }, [costRevision]);

  const allModes = useMemo(() => {
    const list = [...(overview?.modes_today ?? [])];
    list.sort((a, b) => b.sessions - a.sessions || b.players - a.players || a.mode_label.localeCompare(b.mode_label));
    return list;
  }, [overview?.modes_today]);

  const activeCount = useMemo(() => allModes.filter((m) => m.sessions > 0).length, [allModes]);

  const filteredModes = useMemo(() => {
    const q = modeSearch.trim().toLowerCase();
    return allModes.filter((mode) => {
      if (category === 'active' && mode.sessions === 0) return false;
      if (category !== 'active' && category !== 'all' && classifyModeCategory(mode.mode_key) !== category) {
        return false;
      }
      if (!q) return true;
      return `${mode.mode_label} ${mode.target_name} ${mode.mode_key}`.toLowerCase().includes(q);
    });
  }, [allModes, category, modeSearch]);

  const costValue =
    cost?.cost_lower_usd == null || cost.cost_upper_usd == null
      ? null
      : cost.cost_lower_usd === cost.cost_upper_usd
        ? `$${cost.cost_lower_usd.toFixed(4)}`
        : `$${cost.cost_lower_usd.toFixed(4)}-$${cost.cost_upper_usd.toFixed(4)}`;

  const historyChrono = useMemo(() => [...(overview?.history_14d ?? [])].reverse(), [overview?.history_14d]);
  const maxHistoryPlayers = useMemo(
    () => Math.max(1, ...historyChrono.map((d) => d.total_players)),
    [historyChrono],
  );
  const winRateToday = Math.max(0, Math.min(100, overview?.today?.win_rate_pct ?? 0));

  return (
    <section className="min-w-0 space-y-6" aria-labelledby="admin-page-title">
      {/* Toolbar Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-xs uppercase tracking-wider text-app-text-muted">
          {overview?.date ? `${overview.date} UTC · Completed games only` : 'Completed games only'}
        </p>
        <button
          type="button"
          onClick={() => {
            onRefresh();
            setCostState('loading');
            setCostRevision((v) => v + 1);
          }}
          disabled={isLoading}
          className="admin-button cursor-pointer"
        >
          <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} aria-hidden="true" />
          {isLoading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
          <span>{error}</span>
          <button type="button" onClick={onRefresh} disabled={isLoading} className="admin-button admin-button-danger">
            Retry
          </button>
        </div>
      )}

      {!hasOverview && isLoading && (
        <div role="status" className="admin-panel p-8 text-center text-sm text-app-text-muted">
          Loading dashboard...
        </div>
      )}

      {hasOverview && (
        <>
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-md border border-app-border/30 border-t-2 border-t-app-accent bg-app-surface p-4 shadow-sm space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-app-text-secondary">
                <span>Completed games</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-app-accent/12 text-app-accent">
                  <Activity size={14} aria-hidden="true" />
                </span>
              </div>
              <p className="font-mono text-2xl font-bold tabular-nums text-app-text sm:text-3xl">
                {num.format(overview.today?.total_sessions ?? 0)}
              </p>
              <p className="text-[11px] text-app-text-muted">
                {activeCount} active modes · {num.format(overview.today?.total_questions ?? 0)} Q
              </p>
            </article>

            <article className="rounded-md border border-app-border/30 border-t-2 border-t-sky-600/70 bg-app-surface p-4 shadow-sm space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-app-text-secondary">
                <span>Unique finishers</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-sky-500/12 text-sky-700 dark:text-sky-300">
                  <Users size={14} aria-hidden="true" />
                </span>
              </div>
              <p className="font-mono text-2xl font-bold tabular-nums text-app-text sm:text-3xl">
                {num.format(overview.today?.total_players ?? 0)}
              </p>
              <p className="text-[11px] text-app-text-muted">Accounts + guest browsers</p>
            </article>

            <article className="rounded-md border border-app-border/30 border-t-2 border-t-emerald-600/75 bg-app-surface p-4 shadow-sm space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-app-text-secondary">
                <span>Win rate today</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                  <Trophy size={14} aria-hidden="true" />
                </span>
              </div>
              <p className="font-mono text-2xl font-bold tabular-nums text-app-text sm:text-3xl">
                {num.format(overview.today?.win_rate_pct ?? 0)}%
              </p>
              <div className="space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-app-surface-muted">
                  <div className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400" style={{ width: `${winRateToday}%` }} />
                </div>
                <p className="text-[11px] text-app-text-muted">{num.format(overview.today?.total_winners ?? 0)} solved</p>
              </div>
            </article>

            <button
              type="button"
              onClick={onOpenCosts}
              className="rounded-md border border-app-border/30 border-t-2 border-t-amber-600/75 bg-app-surface p-4 text-left shadow-sm transition-colors hover:border-app-accent/60 hover:bg-app-surface-raised cursor-pointer space-y-2"
            >
              <div className="flex items-center justify-between text-xs font-medium text-app-text-secondary">
                <span>Countrydle AI cost</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-amber-500/12 text-amber-700 dark:text-amber-300">
                  <DollarSign size={14} aria-hidden="true" />
                </span>
              </div>
              <p className="font-mono text-xl font-bold tabular-nums text-app-text sm:text-2xl">
                {costState === 'loading' ? '...' : costState === 'error' ? 'Unavailable' : costValue ?? 'N/A'}
              </p>
              <p className="text-[11px] text-app-text-muted">
                {costState === 'error'
                  ? 'Cost report unavailable'
                  : cost
                    ? `${cost.day} UTC`
                    : 'View cost report'}
              </p>
            </button>
          </div>

          {/* Games Today Table with Category Tabs + Search */}
          <section className="overflow-hidden rounded-md border border-app-border/30 bg-app-surface shadow-sm" aria-labelledby="admin-overview-games">
            <div className="space-y-3 border-b border-app-border/25 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="admin-overview-games" className="text-base font-semibold text-app-text">
                    Games Today
                  </h2>
                  <p className="text-xs text-app-text-muted">
                    Click any mode row to inspect completed sessions and Q&amp;A timelines.
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted" aria-hidden="true" />
                  <input
                    type="search"
                    value={modeSearch}
                    onChange={(e) => setModeSearch(e.target.value)}
                    placeholder="Filter modes or targets..."
                    aria-label="Filter modes or targets"
                    className="admin-control admin-control-with-icon !min-h-[34px] text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Game categories">
                {CATEGORIES.map((cat) => {
                  const active = category === cat.id;
                  const countBadge =
                    cat.id === 'active'
                      ? activeCount
                      : cat.id === 'all'
                        ? allModes.length
                        : allModes.filter((m) => classifyModeCategory(m.mode_key) === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCategory(cat.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-app-accent bg-app-accent text-app-canvas'
                          : 'border-app-border/30 bg-app-surface-muted/70 text-app-text-secondary hover:text-app-text'
                      }`}
                    >
                      <span>{cat.label}</span>
                      <span className={`font-mono text-[10px] ${active ? 'opacity-85' : 'text-app-text-muted'}`}>
                        {countBadge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredModes.length === 0 ? (
              <div className="space-y-2 p-8 text-center text-sm text-app-text-muted">
                <p>
                  {category === 'active' && !modeSearch
                    ? 'No completed games yet today.'
                    : 'No modes match your filter.'}
                </p>
                {category === 'active' && !modeSearch && (
                  <button
                    type="button"
                    onClick={() => setCategory('all')}
                    className="text-xs font-medium text-app-accent underline cursor-pointer"
                  >
                    Show all {allModes.length} modes
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-app-border/25 bg-app-surface-muted/65 text-left font-mono text-[11px] uppercase tracking-wider text-app-text-muted">
                      <th className="px-4 py-2.5">Mode</th>
                      <th className="px-4 py-2.5">Today&apos;s Target</th>
                      <th className="px-4 py-2.5 text-right">Completed</th>
                      <th className="px-4 py-2.5 text-right">Won / Rate</th>
                      <th className="px-4 py-2.5 text-right">Q / G</th>
                      <th className="w-10 px-3 py-2.5" aria-label="Action" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-app-border/20">
                    {filteredModes.map((mode) => {
                      const pct = Math.max(0, Math.min(100, mode.win_rate_pct));
                      return (
                        <tr
                          key={mode.mode_key}
                          onClick={() => onOpenSessions(mode.mode_key)}
                          className="group cursor-pointer transition-colors hover:bg-app-surface-muted/60"
                        >
                          <td className="px-4 py-2.5 font-medium text-app-text">
                            {mode.mode_label}
                          </td>
                          <td className="px-4 py-2.5 text-app-text-secondary">
                            {mode.target_name}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-app-text">
                            {num.format(mode.sessions)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            <div className="inline-flex items-center justify-end gap-2.5">
                              <span className="hidden h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-app-surface-muted sm:inline-block" aria-hidden="true">
                                <span
                                  className="block h-full rounded-full bg-emerald-600 dark:bg-emerald-400"
                                  style={{ width: `${pct}%` }}
                                />
                              </span>
                              <span className="inline-flex min-w-[7.25rem] items-baseline justify-end whitespace-nowrap">
                                <span className="font-medium text-emerald-700 dark:text-emerald-400">{num.format(mode.winners)}</span>
                                <span className="ml-1 text-xs text-app-text-muted">({mode.win_rate_pct.toFixed(1)}%)</span>
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-app-text-secondary">
                            {num.format(mode.questions)} / {num.format(mode.guesses)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-app-text-muted group-hover:text-app-accent">
                            <ChevronRight size={15} className="inline" aria-hidden="true" />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 14-Day History + Activity Bar Strip */}
          <section className="overflow-hidden rounded-md border border-app-border/30 bg-app-surface shadow-sm" aria-labelledby="admin-overview-history">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-app-border/25 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2">
                <Calendar size={15} className="text-app-accent" aria-hidden="true" />
                <h2 id="admin-overview-history" className="text-sm font-semibold text-app-text">
                  Last 14 Days (Completed Games)
                </h2>
              </div>
              {historyChrono.length > 0 && (
                <div className="flex items-center gap-3 font-mono text-[11px] text-app-text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-app-accent/35" aria-hidden="true" /> Finishers
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-emerald-600 dark:bg-emerald-400" aria-hidden="true" /> Winners
                  </span>
                </div>
              )}
            </div>
            {!overview.history_14d?.length ? (
              <p className="p-6 text-center text-sm text-app-text-muted">No recent history.</p>
            ) : (
              <>
                <div className="border-b border-app-border/20 px-4 py-4 sm:px-5" aria-hidden="true">
                  <div className="flex h-24 items-end gap-1.5">
                    {historyChrono.map((day) => {
                      const totalH = Math.max(6, Math.round((day.total_players / maxHistoryPlayers) * 100));
                      const winnerH = day.total_players > 0 ? Math.round((day.total_winners / day.total_players) * 100) : 0;
                      return (
                        <div
                          key={day.date}
                          title={`${day.date}: ${day.total_players} finishers, ${day.total_winners} winners (${day.win_rate_pct}%)`}
                          className="group relative flex h-full flex-1 flex-col justify-end"
                        >
                          <div
                            className="relative w-full overflow-hidden rounded-t-sm bg-app-accent/25 transition-opacity group-hover:opacity-90"
                            style={{ height: `${totalH}%` }}
                          >
                            <div
                              className="absolute inset-x-0 bottom-0 bg-emerald-600/80 dark:bg-emerald-400/80"
                              style={{ height: `${winnerH}%` }}
                            />
                          </div>
                          <span className="mt-1 hidden text-center font-mono text-[9px] text-app-text-muted sm:block">
                            {day.date.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-app-border/25 bg-app-surface-muted/65 text-right font-mono text-[11px] uppercase tracking-wider text-app-text-muted">
                        <th className="px-4 py-2.5 text-left">Date</th>
                        <th className="px-4 py-2.5">Finishers</th>
                        <th className="px-4 py-2.5">Winners</th>
                        <th className="px-4 py-2.5">Win Rate</th>
                        <th className="px-4 py-2.5">Avg Q (Won)</th>
                        <th className="px-4 py-2.5">Q / G</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-app-border/20 font-mono tabular-nums">
                      {overview.history_14d.map((day) => (
                        <tr key={day.date} className="hover:bg-app-surface-muted/45">
                          <th scope="row" className="px-4 py-2 text-left font-sans font-medium text-app-text">
                            {dateFmt.format(new Date(`${day.date}T00:00:00Z`))}
                          </th>
                          <td className="px-4 py-2 text-right text-app-text">{num.format(day.total_players)}</td>
                          <td className="px-4 py-2 text-right font-medium text-emerald-700 dark:text-emerald-400">{num.format(day.total_winners)}</td>
                          <td className="px-4 py-2 text-right text-app-text">{num.format(day.win_rate_pct)}%</td>
                          <td className="px-4 py-2 text-right text-app-text-secondary">
                            {day.avg_questions_won ? num.format(day.avg_questions_won) : '-'}
                          </td>
                          <td className="px-4 py-2 text-right text-app-text-secondary">
                            {num.format(day.total_questions)} / {num.format(day.total_guesses)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </section>
  );
};

export default AdminOverviewTab;
