import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  BookOpen,
  Compass,
  Globe,
  Landmark,
  Loader2,
  MapPin,
  Play,
  Share2,
  Check,
  Sparkles,
  Trees,
  Users,
  Waves,
  Ruler,
  Languages,
  Target,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { blogService } from '../services/api';
import AdSenseUnit from '../components/AdSenseUnit';
import MarkdownRenderer from '../components/MarkdownRenderer';
import { isAxiosError } from 'axios';
import { setPageEditorialEligibility } from '../advertising';
import { usePageMetadata } from '../lib/pageMetadata';
import { blogPostSchema, cleanDisplayText, safeSourceUrl, type BlogPost } from '../blogContent';
import RecapComparisonMap from '../components/RecapComparisonMap';

function formatBlogDate(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return dateStr;
  const utcDate = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(utcDate.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate);
}

function getBorderList(bordersStr?: string | number): string[] {
  if (!bordersStr) return [];
  const raw = String(bordersStr).trim();
  if (!raw || /^none\b/i.test(raw) || raw.toLowerCase() === 'n/a' || raw.toLowerCase().includes('no land borders')) return [];
  const parts = raw.split(',').map((b) => b.trim()).filter(Boolean);
  const aliasMap: Record<string, string> = {
    'dr congo': 'Democratic Republic of the Congo',
    'democratic republic of the congo': 'Democratic Republic of the Congo',
    'czech republic': 'Czechia',
    'czechia': 'Czechia',
    'usa': 'United States',
    'united states': 'United States',
    'uk': 'United Kingdom',
    'united kingdom': 'United Kingdom',
  };
  const seen = new Set<string>();
  const result: string[] = [];
  for (const p of parts) {
    const canonical = aliasMap[p.toLowerCase()] || p;
    if (!seen.has(canonical.toLowerCase())) {
      seen.add(canonical.toLowerCase());
      result.push(canonical);
    }
  }
  return result;
}

const FALLBACK_SUMMARY_PREFIX = "Yesterday's Countrydle mystery country was";

function isIndexableRecap(post: BlogPost | null): boolean {
  if (!post) return false;
  const reviewed = post.editorial_status === 'reviewed' && Boolean(post.reviewed_at) && Boolean(post.reviewer_name);
  const bodyLength = post.content_markdown?.trim().length ?? 0;
  const isFallbackSummary = (post.summary || '').startsWith(FALLBACK_SUMMARY_PREFIX);
  return reviewed && bodyLength >= 600 && !isFallbackSummary;
}

function isInternalEditorialDebugNote(note: string | null | undefined): boolean {
  if (!note) return false;
  return (
    note.includes('No human editorial review was recorded during generation') ||
    note.includes('Automatically assembled template recap') ||
    note.includes('No external source pages were fetched')
  );
}

function getCategoryMeta(category?: string): {
  label: string;
  badgeClass: string;
  accentClass: string;
  Icon: typeof Sparkles;
} {
  switch (category) {
    case 'Name Origin':
      return {
        label: 'Name Origin',
        badgeClass: 'border-amber-300/80 bg-amber-50 text-amber-900',
        accentClass: 'border-t-amber-500/70',
        Icon: BookOpen,
      };
    case 'Geography':
      return {
        label: 'Geography',
        badgeClass: 'border-sky-300/80 bg-sky-50 text-sky-900',
        accentClass: 'border-t-sky-500/70',
        Icon: Compass,
      };
    case 'Nature & Wildlife':
      return {
        label: 'Nature & Wildlife',
        badgeClass: 'border-emerald-300/80 bg-emerald-50 text-emerald-900',
        accentClass: 'border-t-emerald-500/70',
        Icon: Trees,
      };
    case 'Culture & Oddities':
      return {
        label: 'Culture & Oddities',
        badgeClass: 'border-violet-300/80 bg-violet-50 text-violet-900',
        accentClass: 'border-t-violet-500/70',
        Icon: Sparkles,
      };
    case 'History':
      return {
        label: 'History',
        badgeClass: 'border-orange-300/80 bg-orange-50 text-orange-900',
        accentClass: 'border-t-orange-500/70',
        Icon: Landmark,
      };
    case 'Science & Records':
      return {
        label: 'Science & Records',
        badgeClass: 'border-teal-300/80 bg-teal-50 text-teal-900',
        accentClass: 'border-t-teal-500/70',
        Icon: Award,
      };
    default:
      return {
        label: 'Field Note',
        badgeClass: 'border-app-border/40 bg-app-surface-muted text-app-accent',
        accentClass: 'border-t-app-accent/60',
        Icon: Sparkles,
      };
  }
}

export default function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>();
  const [fetchedPost, setPost] = useState<BlogPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadedSlug, setLoadedSlug] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let isMounted = true;
    const fetchPost = async () => {
      setLoading(true);
      setPost(null);
      setError(null);
      setPageEditorialEligibility(false);
      try {
        if (!slug) throw new Error('Missing recap address.');
        const data = blogPostSchema.parse(await blogService.getPostBySlug(slug));
        const today = new Date().toISOString().slice(0, 10);
        if (data.date >= today || data.related_posts?.some((related) => related.date >= today)) {
          throw new Error('This solution is not public yet.');
        }
        if (isMounted) {
          setPost(data);
          setLoadedSlug(slug);
        }
      } catch (err) {
        if (isMounted) {
          setError(
            isAxiosError(err) && err.response?.status === 404
              ? 'This past-day recap was not found. Today’s solution is not published here.'
              : 'The recap could not be loaded. Please try again.',
          );
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchPost();
    return () => {
      isMounted = false;
      setPageEditorialEligibility(false);
    };
  }, [slug, retry]);

  const loadedPost = !loading && !error && loadedSlug === slug ? fetchedPost : null;
  const quizNeedsRepair = loadedPost?.deduction_masterclass?.quiz?.status === 'needs-editorial-repair';
  const indexableRecap = isIndexableRecap(loadedPost);
  const eligibleForAds = indexableRecap && !quizNeedsRepair;
  useEffect(() => {
    setPageEditorialEligibility(eligibleForAds);
    return () => setPageEditorialEligibility(false);
  }, [eligibleForAds, slug]);
  usePageMetadata(
    loadedPost
      ? {
          title: `${loadedPost.title} (${loadedPost.country_name}, ${loadedPost.date}) | Countrydle`,
          description: `Past-day recap for ${loadedPost.country_name} (${loadedPost.date}). ${loadedPost.summary || loadedPost.subtitle || 'Country-specific geography and deduction analysis.'}`,
          canonicalPath: `/blog/${encodeURIComponent(loadedPost.slug || loadedPost.date)}`,
          noindex: !indexableRecap,
          article: {
            countryName: loadedPost.country_name,
            puzzleDate: loadedPost.date,
            publishedAt: loadedPost.created_at || undefined,
            updatedAt: loadedPost.updated_at,
          },
        }
      : null,
  );

  if (loading || (!error && loadedSlug !== slug)) {
    return (
      <div data-publisher-ready="false" role="status" aria-label={'Loading recap'} className="flex justify-center py-32">
        <Loader2 className="animate-spin text-app-accent" size={36} />
      </div>
    );
  }

  if (error || !loadedPost) {
    return (
      <div data-publisher-ready="false" data-publisher-error="true" className="mx-auto max-w-3xl py-20 text-center text-app-text">
        <Globe size={40} className="mx-auto mb-4 text-app-text-muted" />
        <h1 className="font-serif text-2xl text-app-text">{'Recap unavailable'}</h1>
        <p role="alert" className="mx-auto mt-2 w-fit rounded-sm border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error || 'The recap could not be loaded.'}
        </p>
        <button
          type="button"
          onClick={() => setRetry((value) => value + 1)}
          className="mt-4 min-h-11 rounded-sm border border-app-border/20 px-4 py-2 text-app-text-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
        >
          {'Try again'}
        </button>
        <Link
          to="/blog"
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-sm bg-app-accent px-4 py-2 text-sm font-bold text-white hover:bg-app-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
        >
          <ArrowLeft size={14} /> {'Back to journal'}
        </Link>
      </div>
    );
  }

  return <BlogArticle key={loadedPost.id} post={loadedPost} eligibleForAds={eligibleForAds} />;
}

export function BlogArticle({
  post,
  eligibleForAds = false,
  preview = false,
}: {
  post: BlogPost;
  eligibleForAds?: boolean;
  preview?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const wrongGuessComparisons = post.deduction_analysis?.wrong_guess_comparisons ?? [];
  const mapWrongGuesses =
    wrongGuessComparisons.length > 0
      ? wrongGuessComparisons
      : post.game_debrief?.common_pitfalls ?? [];
  const [selectedGuess, setSelectedGuess] = useState<string | null>(
    wrongGuessComparisons[0]?.guess ?? mapWrongGuesses[0]?.guess ?? null,
  );

  const reviewed = post.editorial_status === 'reviewed' && !!post.reviewed_at && !!post.reviewer_name;
  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: post.title, url });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    toast.success('Link copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  const curiosities = post.fun_facts || [];
  const sourceLinks = post.source_links.map((source) => ({ ...source, safeUrl: safeSourceUrl(source.url) }));
  const facts = post.fast_facts || {};
  const borderList = getBorderList(facts.borders);
  const hasCoastline = Boolean(facts.coastline && String(facts.coastline).toLowerCase() !== 'n/a' && String(facts.coastline).toLowerCase() !== 'landlocked');
  const hasMarkdownBody = Boolean(post.content_markdown && post.content_markdown.trim());
  const heroLead = hasMarkdownBody
    ? ''
    : cleanDisplayText(post.summary) || cleanDisplayText(post.subtitle);

  const activeComparison =
    wrongGuessComparisons.length > 0
      ? wrongGuessComparisons.find((c) => c.guess === selectedGuess) ?? wrongGuessComparisons[0]
      : null;

  const hasSnapshotStats =
    Boolean(post.game_debrief?.has_telemetry) ||
    Boolean(post.player_stats && post.player_stats.total_players > 0);
  const snapshotWinRate = post.game_debrief?.has_telemetry
    ? post.game_debrief.win_rate_pct
    : post.player_stats?.win_rate_pct ?? 0;
  const snapshotChallengers = post.game_debrief?.has_telemetry
    ? post.game_debrief.total_challengers
    : post.player_stats?.total_players ?? 0;
  const snapshotSolvers = post.game_debrief?.has_telemetry ? post.game_debrief.total_solvers : null;
  const snapshotAvgQuestions = post.game_debrief?.has_telemetry
    ? post.game_debrief.avg_questions_to_win
    : post.player_stats?.avg_questions_won ?? 0;
  const snapshotTopMiss =
    wrongGuessComparisons[0] ?? post.game_debrief?.common_pitfalls?.[0] ?? null;
  const snapshotHighScore = post.game_debrief?.has_telemetry ? post.game_debrief.high_score : null;

  const dossierItems = [
    facts.region || post.continent
      ? { label: 'Region', value: String(facts.region || post.continent), Icon: Compass }
      : null,
    facts.capital && String(facts.capital) !== 'N/A'
      ? { label: 'Capital', value: String(facts.capital), Icon: MapPin }
      : null,
    facts.population && String(facts.population) !== 'N/A'
      ? { label: 'Population', value: String(facts.population), Icon: Users }
      : null,
    facts.area && String(facts.area) !== 'N/A'
      ? { label: 'Land area', value: String(facts.area), Icon: Ruler }
      : null,
    facts.coastline && String(facts.coastline) !== 'N/A'
      ? { label: 'Water access', value: String(facts.coastline), Icon: Waves }
      : null,
    facts.languages && String(facts.languages) !== 'N/A'
      ? { label: 'Languages', value: String(facts.languages), Icon: Languages }
      : null,
  ].filter((item): item is { label: string; value: string; Icon: typeof Compass } => item !== null);

  const questionLists = [
    {
      title: 'Most asked (all players)',
      description: `Top valid questions logged on ${formatBlogDate(post.date)}.`,
      questions: post.game_debrief?.top_questions ?? [],
      empty: 'No recorded questions in gameplay logs for this puzzle.',
    },
    {
      title: 'Asked by winning runs',
      description: `Questions logged by players who solved ${post.country_name}.`,
      questions: post.game_debrief?.top_winner_questions ?? [],
      empty: 'No recorded questions linked to winning runs for this puzzle.',
    },
  ];

  const candidateFunnel =
    post.deduction_analysis?.has_analysis && post.deduction_analysis.candidate_funnel.length > 0
      ? post.deduction_analysis.candidate_funnel
      : [];
  const maxFunnelCount = Math.max(
    1,
    candidateFunnel[0]?.remaining_count ?? 195,
    195,
  );

  const hasDebriefContent =
    hasSnapshotStats ||
    questionLists.some((l) => l.questions.length > 0) ||
    candidateFunnel.length > 0;

  return (
    <article
      data-publisher-ready={preview ? undefined : 'true'}
      className="mx-auto min-w-0 max-w-4xl space-y-6 py-4 text-app-text [overflow-wrap:anywhere] md:space-y-8 md:py-10"
    >
      {/* Top Navigation */}
      <nav
        aria-label={'Recap navigation'}
        className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-app-border/15 pb-3 text-sm sm:gap-3"
      >
        <Link
          to="/blog"
          className="inline-flex min-h-11 max-w-full items-center gap-1.5 text-app-text-secondary hover:text-app-text transition-colors"
        >
          <ArrowLeft size={14} />
          <span>{'All Solutions'}</span>
        </Link>
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <time dateTime={post.date} className="min-w-0 break-words font-mono text-app-text-muted">
            {formatBlogDate(post.date)}
          </time>
          {!preview && (
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-sm border border-app-border/20 px-3 py-1 text-app-text-secondary hover:border-app-accent/40 hover:text-app-accent transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
            >
              {copied ? <Check size={12} className="text-emerald-700" /> : <Share2 size={12} />}
              <span>{copied ? 'Copied' : 'Share'}</span>
            </button>
          )}
        </div>
      </nav>

      {/* Hero Solution Card + Community Snapshot Strip */}
      <header className="min-w-0 overflow-hidden rounded-sm border border-app-border/20 bg-app-surface shadow-[0_2px_10px_rgba(85,75,57,0.06)]">
        <div className="grid min-w-0 grid-cols-[60px_minmax(0,1fr)] items-start gap-4 p-4 sm:grid-cols-[108px_minmax(0,1fr)] sm:p-6 md:grid-cols-[172px_minmax(0,1fr)] md:items-center md:gap-8 md:p-8">
          {post.country_code ? (
            <div className="flex min-w-0 items-center justify-center rounded-sm border border-app-border/20 bg-app-canvas p-1.5 md:p-3.5">
              <img
                src={`https://flagcdn.com/w320/${post.country_code.toLowerCase()}.png`}
                alt={post.country_name}
                className="max-h-10 w-full object-contain drop-shadow-sm sm:max-h-16 md:max-h-24"
              />
            </div>
          ) : (
            <div className="flex h-12 min-w-0 items-center justify-center rounded-sm border border-app-border/20 bg-app-canvas text-app-text-muted md:h-24">
              <Globe size={30} />
            </div>
          )}

          <div className="min-w-0 space-y-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-app-accent">
                {'Past-day solution'} &middot; <time dateTime={post.date}>{formatBlogDate(post.date)}</time>
              </span>
              {post.continent && (
                <span className="rounded-sm border border-app-accent/20 bg-app-accent/10 px-2 py-0.5 font-mono text-[10px] text-app-accent">
                  {post.continent}
                </span>
              )}
              {post.difficulty && (
                <span
                  className={`rounded-sm px-2 py-0.5 font-mono text-[10px] font-medium ${
                    post.difficulty === 'Easy'
                      ? 'bg-emerald-100 text-emerald-800'
                      : post.difficulty === 'Challenging'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {post.difficulty}
                </span>
              )}
            </div>

            <h1 className="min-w-0 break-words font-serif text-2xl font-bold leading-tight tracking-tight text-app-text sm:text-4xl md:text-[2.6rem]">
              {post.title}
            </h1>

            {heroLead && (
              <p className="max-w-2xl break-words text-sm leading-relaxed text-app-text-secondary md:text-base">
                {heroLead}
              </p>
            )}
          </div>
        </div>

        {hasSnapshotStats && (
          <div className="grid grid-cols-2 divide-y divide-app-border/15 border-t border-app-border/15 bg-app-surface-muted/70 text-xs sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-app-text-muted">
                {'Win rate'}
              </span>
              <span className="mt-0.5 block text-sm font-bold text-app-text">
                {snapshotWinRate}%
                {snapshotSolvers !== null && (
                  <span className="ml-1 font-normal text-app-text-muted">
                    ({snapshotSolvers}/{snapshotChallengers})
                  </span>
                )}
              </span>
            </div>
            <div className="px-4 py-3">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-app-text-muted">
                {'Avg questions'}
              </span>
              <span className="mt-0.5 block text-sm font-bold text-app-text">
                {snapshotAvgQuestions > 0 ? snapshotAvgQuestions : '—'}
              </span>
            </div>
            <div className="px-4 py-3">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-app-text-muted">
                {'Top wrong guess'}
              </span>
              <span className="mt-0.5 block truncate text-sm font-bold text-rose-800">
                {snapshotTopMiss ? `${snapshotTopMiss.guess} (${snapshotTopMiss.count}×)` : 'None'}
              </span>
            </div>
            <div className="px-4 py-3">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-app-text-muted">
                {snapshotHighScore ? 'High score' : 'Players'}
              </span>
              <span className="mt-0.5 block text-sm font-bold text-app-accent">
                {snapshotHighScore ? `${snapshotHighScore} pts` : snapshotChallengers}
              </span>
            </div>
          </div>
        )}
      </header>

      {/* Section A: Country at a Glance (Dossier) */}
      {(dossierItems.length > 0 || facts.borders) && (
        <section className="space-y-3" aria-labelledby="dossier-heading">
          <div className="flex items-center justify-between gap-2">
            <h2 id="dossier-heading" className="flex items-center gap-2 font-serif text-xl font-semibold text-app-text">
              <Compass size={18} className="shrink-0 text-app-accent" />
              <span>{'Country at a glance'}</span>
            </h2>
            <span className="font-mono text-[11px] uppercase tracking-wider text-app-text-muted">
              {post.country_name}
            </span>
          </div>

          <div className="grid min-w-0 grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            {dossierItems.map(({ label, value, Icon }) => (
              <div
                key={label}
                className="min-w-0 rounded-sm border border-app-border/15 bg-app-surface p-3.5 transition-colors hover:border-app-accent/30"
              >
                <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-app-text-muted">
                  <Icon size={12} className="shrink-0 text-app-accent/80" />
                  <span>{label}</span>
                </span>
                <span className="mt-1 block break-words text-sm font-semibold leading-5 text-app-text sm:text-[15px]">
                  {value}
                </span>
              </div>
            ))}
          </div>

          <div className="min-w-0 rounded-sm border border-app-border/15 bg-app-surface-muted/80 p-3.5 sm:p-4">
            <span className="mb-2 block font-mono text-[10px] uppercase tracking-wider text-app-text-muted">
              {'Bordering neighbors'}
            </span>
            {borderList.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {borderList.map((neighbor) => (
                  <span
                    key={neighbor}
                    className="rounded-sm border border-app-border/25 bg-app-surface px-2.5 py-1 text-xs font-medium text-app-text-secondary"
                  >
                    {neighbor}
                  </span>
                ))}
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-app-text-secondary">
                <Waves size={13} className="text-app-accent" />
                {hasCoastline
                  ? 'Island nation / No land borders'
                  : 'No recorded land borders'}
              </span>
            )}
          </div>
        </section>
      )}

      {/* Section B: Where Players Missed (Interactive Map + Focused Comparison Inspector) */}
      <section
        className="min-w-0 rounded-sm border border-app-border/20 bg-app-surface p-4 sm:p-6 space-y-4 shadow-[0_2px_10px_rgba(85,75,57,0.05)]"
        aria-labelledby="map-section-heading"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="map-section-heading" className="flex items-center gap-2 font-serif text-xl font-semibold text-app-text">
            <Target size={18} className="shrink-0 text-app-accent" />
            <span>{mapWrongGuesses.length > 0 ? 'Where players missed' : 'Location on the map'}</span>
          </h2>
          {mapWrongGuesses.length > 0 && (
            <span className="text-xs text-app-text-muted">
              {'Click a country on the map or below to compare'}
            </span>
          )}
        </div>

        {!preview && (
          <RecapComparisonMap
            key={`recap-map-${post.slug || post.date}`}
            targetName={post.country_name}
            wrongGuesses={mapWrongGuesses}
            selectedGuess={selectedGuess}
            onSelectGuess={wrongGuessComparisons.length > 0 ? (g) => setSelectedGuess(g) : undefined}
          />
        )}

        {wrongGuessComparisons.length > 0 && activeComparison && (
          <div className="space-y-3 pt-1">
            {/* Interactive Misguess Selector Pills */}
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Compare wrong guesses">
              {wrongGuessComparisons.map((cmp, idx) => {
                const isActive = cmp.guess === activeComparison.guess;
                return (
                  <button
                    key={cmp.guess}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setSelectedGuess(cmp.guess)}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-focus ${
                      isActive
                        ? 'border-rose-600 bg-rose-600 text-white shadow-xs'
                        : 'border-rose-200 bg-rose-50/70 text-rose-900 hover:border-rose-400 hover:bg-rose-100/80'
                    }`}
                  >
                    <span className={`font-mono text-[10px] ${isActive ? 'text-rose-100' : 'text-rose-700/80'}`}>
                      #{idx + 1}
                    </span>
                    <span>{cmp.guess}</span>
                    <span className={`font-mono text-[10px] ${isActive ? 'text-rose-100' : 'text-rose-700/80'}`}>
                      &middot; {cmp.count}&times;
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Single Focused Side-by-Side Comparison Card */}
            <div className="rounded-sm border border-app-border/20 bg-app-surface-muted/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-app-border/15 pb-2.5">
                <div className="flex flex-wrap items-center gap-1.5 text-sm">
                  <span className="font-semibold text-emerald-800">{post.country_name}</span>
                  <span className="text-xs text-app-text-muted">vs.</span>
                  <span className="font-semibold text-rose-800">{activeComparison.guess}</span>
                </div>
                <span className="font-mono text-xs text-app-text-muted">
                  {activeComparison.count} {activeComparison.count === 1 ? 'recorded guess' : 'recorded guesses'}
                </span>
              </div>

              {activeComparison.shared_traits.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-emerald-800">
                    {'Why it fooled players:'}
                  </span>
                  {activeComparison.shared_traits.map((trait, tIdx) => (
                    <span
                      key={tIdx}
                      className="rounded-sm border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-900"
                    >
                      {trait}
                    </span>
                  ))}
                </div>
              )}

              {activeComparison.differences.length > 0 &&
                activeComparison.differences.some((d) => d.includes('unknown') || d.includes('not found')) && (
                  <ul className="list-inside list-disc space-y-0.5 text-xs text-amber-900">
                    {activeComparison.differences.map((d, dIdx) => (
                      <li key={dIdx} className="break-words">{d}</li>
                    ))}
                  </ul>
                )}

              {activeComparison.target_facts && activeComparison.guess_facts && (
                <div className="overflow-x-auto">
                  <table className="w-full border border-app-border/15 bg-app-surface text-left text-xs">
                    <thead>
                      <tr className="border-b border-app-border/15 bg-app-surface-muted">
                        <th className="p-2.5 font-mono text-[10px] uppercase tracking-wider text-app-text-muted">
                          {'Attribute'}
                        </th>
                        <th className="p-2.5 font-semibold text-emerald-800">{post.country_name}</th>
                        <th className="p-2.5 font-semibold text-rose-800">{activeComparison.guess}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-app-border/10 text-app-text-secondary">
                      {['Capital', 'Continent', 'Region', 'Coastline', 'Borders'].map((attr) => {
                        const key = attr.toLowerCase();
                        const tVal = activeComparison.target_facts[key] || 'N/A';
                        const gVal = activeComparison.guess_facts[key] || 'N/A';
                        const differs = tVal.trim().toLowerCase() !== gVal.trim().toLowerCase();
                        return (
                          <tr key={attr} className={differs ? 'bg-amber-50/45' : ''}>
                            <td className="p-2.5 font-mono text-[11px] text-app-text-muted whitespace-nowrap">
                              {attr}
                              {differs && (
                                <span
                                  className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-500 align-middle"
                                  title="Differs between target and misguess"
                                />
                              )}
                            </td>
                            <td className={`p-2.5 break-words ${differs ? 'font-medium text-app-text' : ''}`}>
                              {tVal}
                            </td>
                            <td className={`p-2.5 break-words ${differs ? 'font-medium text-app-text' : ''}`}>
                              {gVal}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Section C: Worth Knowing — Wikipedia Curiosities */}
      {curiosities.length > 0 && (
        <section className="space-y-4" aria-labelledby="curiosities-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="curiosities-heading" className="flex items-center gap-2 font-serif text-xl font-semibold text-app-text">
              <Sparkles size={18} className="shrink-0 text-app-accent" />
              <span>{'Worth knowing'}</span>
            </h2>
            <span className="font-mono text-[11px] uppercase tracking-wider text-app-text-muted">
              {curiosities.some((c) => c.wiki_url) ? 'From Wikipedia' : 'Field notes'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {curiosities.map((c, i) => {
              const meta = getCategoryMeta(c.category);
              const Icon = meta.Icon;
              const safeWikiUrl = c.wiki_url ? safeSourceUrl(c.wiki_url) : null;
              const shouldSpanTwo = (curiosities.length === 3 || curiosities.length === 5) && i === 0;
              return (
                <article
                  key={i}
                  className={`flex min-w-0 flex-col rounded-sm border border-app-border/20 border-t-2 ${meta.accentClass} bg-app-surface p-5 shadow-[0_2px_8px_rgba(85,75,57,0.05)] transition-shadow hover:shadow-[0_4px_14px_rgba(85,75,57,0.10)] ${
                    shouldSpanTwo ? 'sm:col-span-2' : ''
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider ${meta.badgeClass}`}
                    >
                      <Icon size={11} className="shrink-0" />
                      <span>{meta.label}</span>
                    </span>
                    <span className="font-mono text-[11px] text-app-text-muted">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                  </div>

                  <h3 className="break-words font-serif text-lg font-semibold leading-snug text-app-text">
                    {cleanDisplayText(c.title)}
                  </h3>

                  <p className="mt-2 flex-1 break-words text-sm leading-7 text-app-text-secondary">
                    {cleanDisplayText(c.description)}
                  </p>

                  {safeWikiUrl && (
                    <div className="mt-4 border-t border-app-border/10 pt-2.5">
                      <a
                        href={safeWikiUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-app-accent hover:underline"
                      >
                        <span>
                          {'Wikipedia'}
                          {c.wiki_section ? ` · ${c.wiki_section}` : ''}
                        </span>
                        <ArrowUpRight size={12} className="shrink-0" />
                      </a>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Section D: Match Recap & Geography Notes */}
      {hasMarkdownBody && (
        <section className="min-w-0 rounded-sm border border-app-border/15 bg-app-surface p-4 sm:p-6 space-y-4">
          <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-app-text">
            <Globe size={18} className="shrink-0 text-app-accent" />
            <span>{'Match recap & geography notes'}</span>
          </h2>
          <MarkdownRenderer content={post.content_markdown} />
        </section>
      )}

      {/* Section E: Collapsible "How players solved it" Debrief */}
      {hasDebriefContent && (
        <details className="group min-w-0 rounded-sm border border-app-border/20 bg-app-surface">
          <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold text-app-text hover:bg-app-surface-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-focus sm:px-6 sm:text-base">
            <span>{'How players solved it · Top questions & candidate funnel'}</span>
            <span className="font-mono text-[11px] font-normal text-app-accent group-open:hidden">
              {'Expand +'}
            </span>
            <span className="hidden font-mono text-[11px] font-normal text-app-text-muted group-open:inline">
              {'Collapse −'}
            </span>
          </summary>

          <div className="min-w-0 space-y-6 border-t border-app-border/15 p-4 sm:p-6">
            {hasSnapshotStats && (
              <div className="flex min-w-0 flex-wrap gap-x-5 gap-y-2 rounded-sm border border-app-border/15 bg-app-surface-muted p-3.5 text-sm text-app-text-secondary">
                <span className="text-app-text">
                  <strong>{snapshotWinRate}%</strong> {'solved'}
                  {snapshotSolvers !== null ? ` (${snapshotSolvers} of ${snapshotChallengers})` : ''}
                </span>
                <span>
                  {'Avg questions: '}
                  <strong className="text-app-text">{snapshotAvgQuestions}</strong>
                </span>
                {snapshotHighScore && (
                  <span>
                    {'High score: '}
                    <strong className="text-app-accent">{snapshotHighScore} {'pts'}</strong>
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {questionLists.map((list) => (
                <section key={list.title} className="min-w-0 space-y-2.5">
                  <div>
                    <h3 className="text-sm font-semibold text-app-text">{list.title}</h3>
                    <p className="text-xs text-app-text-muted">{list.description}</p>
                  </div>
                  {list.questions.length > 0 ? (
                    <ol className="space-y-2">
                      {list.questions.map((record, index) => {
                        const answer = record.answer.trim().toUpperCase();
                        const isYes = answer === 'YES';
                        const isNo = answer === 'NO';
                        return (
                          <li
                            key={`${record.question}-${record.answer}-${index}`}
                            className="flex min-w-0 items-start gap-2.5 rounded-sm border border-app-border/15 bg-app-surface-muted/40 p-3"
                          >
                            <span
                              aria-hidden="true"
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-app-border/20 bg-app-surface font-mono text-[11px] font-bold text-app-text"
                            >
                              {index + 1}
                            </span>
                            <div className="min-w-0 flex-1 space-y-1">
                              <span className="block break-words text-xs font-semibold leading-5 text-app-text sm:text-sm">
                                {record.question}
                              </span>
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <span className="text-app-text-muted">{'Asked'} {record.count}&times;</span>
                                <span
                                  className={`rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                    isYes
                                      ? 'border-emerald-300 bg-emerald-100 text-emerald-800'
                                      : isNo
                                      ? 'border-rose-300 bg-rose-100 text-rose-800'
                                      : 'border-app-border/20 bg-app-surface text-app-text-secondary'
                                  }`}
                                >
                                  {record.answer || 'UNKNOWN'}
                                </span>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <p className="rounded-sm border border-app-border/15 bg-app-surface-muted/50 p-3 text-xs text-app-text-secondary">
                      {list.empty}
                    </p>
                  )}
                </section>
              ))}
            </div>

            {candidateFunnel.length > 0 && (
              <div className="space-y-3 border-t border-app-border/15 pt-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-app-text">
                    {'Illustrative candidate funnel'}
                  </h3>
                  {post.deduction_analysis?.catalog_provenance && (
                    <span className="font-mono text-[10px] text-app-text-muted break-words">
                      {post.deduction_analysis.catalog_provenance}
                    </span>
                  )}
                </div>
                {post.deduction_analysis?.disclaimer && (
                  <p className="text-xs text-app-text-muted">{post.deduction_analysis.disclaimer}</p>
                )}
                <ol className="space-y-2.5">
                  {candidateFunnel.map((step, idx) => {
                    const widthPct = Math.max(4, Math.min(100, Math.round((step.remaining_count / maxFunnelCount) * 100)));
                    return (
                      <li key={idx} className="space-y-1 rounded-sm border border-app-border/15 bg-app-surface-muted/40 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-app-text">
                            <span className="mr-1.5 font-mono text-app-accent">{idx + 1}.</span>
                            {step.criterion}
                          </span>
                          <span className="rounded-sm border border-app-accent/30 bg-app-accent/10 px-2 py-0.5 font-mono text-[11px] font-bold text-app-accent">
                            {step.remaining_count} {step.remaining_count === 1 ? 'country' : 'countries'}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-app-border/15">
                          <div
                            className="h-full rounded-full bg-app-accent/75 transition-all"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                        <p className="text-xs text-app-text-secondary break-words">{step.explanation}</p>
                        {step.sample_candidates.length > 0 && step.remaining_count > 1 && (
                          <p className="font-mono text-[11px] text-app-text-muted break-words">
                            {'Sample: '}
                            {step.sample_candidates.join(', ')}
                            {step.remaining_count > step.sample_candidates.length ? '…' : ''}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </div>
        </details>
      )}

      {/* Sources */}
      {sourceLinks.length > 0 && (
        <section
          aria-label="Sources"
          className="min-w-0 rounded-sm border border-app-border/15 bg-app-surface p-4 text-sm text-app-text-secondary sm:p-5"
        >
          <h2 className="font-semibold text-app-text">{'Sources'}</h2>
          <ul className="mt-2 space-y-1">
            {sourceLinks.map((source, index) => (
              <li key={index}>
                {source.safeUrl ? (
                  <a
                    href={source.safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 break-words text-app-accent underline"
                  >
                    <span>{source.label}</span>
                    <ArrowUpRight size={12} className="shrink-0" />
                  </a>
                ) : (
                  <span>{source.label} (source URL unavailable)</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Compliant Ad Placement */}
      {!preview && eligibleForAds && (
        <AdSenseUnit slot="countrydle-blog-post-footer" className="max-w-xl mx-auto" />
      )}

      {/* Related Country Recaps */}
      {post.related_posts && post.related_posts.length > 0 && (
        <section className="space-y-4 border-t border-app-border/15 pt-8">
          <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-app-text">
            <Globe size={18} className="shrink-0 text-app-accent" />
            <span>{'More recent country solutions'}</span>
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {post.related_posts.map((rp) => (
              <Link
                key={rp.id}
                to={`/blog/${rp.slug}`}
                className="group flex min-w-0 flex-col justify-between rounded-sm border border-app-border/15 bg-app-surface p-4 transition-colors hover:border-app-accent/40 hover:bg-app-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-focus"
              >
                <div className="min-w-0">
                  <span className="mb-2 block min-w-0 break-words text-xs text-app-accent">
                    {rp.country_name}
                  </span>
                  <h4 className="min-w-0 break-words font-serif text-base font-semibold leading-6 text-app-text transition-colors group-hover:text-app-accent">
                    {rp.title}
                  </h4>
                </div>
                <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-app-border/10 pt-2 text-xs text-app-text-muted">
                  <time dateTime={rp.date}>{formatBlogDate(rp.date)}</time>
                  <span className="text-app-accent transition-transform group-hover:translate-x-1">&rarr;</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Editorial Attribution */}
      <footer className="min-w-0 rounded-sm border border-app-border/15 bg-app-surface p-4 text-sm text-app-text-secondary sm:p-6">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <p className="font-semibold text-app-text">
              {reviewed ? 'Editorial geography recap' : 'Countrydle match recap'}
            </p>
            <p className="text-xs leading-5 text-app-text-muted">
              {reviewed && post.reviewed_at
                ? `Reviewed by ${post.reviewer_name} on ${formatBlogDate(post.reviewed_at.slice(0, 10))}.`
                : "Daily match recap generated from verified game logs, Wikipedia sections, and Countrydle's local fact catalog."}
            </p>
            {post.editorial_note && !isInternalEditorialDebugNote(post.editorial_note) && (
              <p className="text-xs leading-5 text-app-text-muted">{post.editorial_note}</p>
            )}
          </div>
          <Link
            to="/about"
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-sm border border-app-border/20 px-3 py-1.5 text-xs text-app-text-secondary transition-colors hover:border-app-accent/40 hover:text-app-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
          >
            {'About & Sources'}
          </Link>
        </div>
      </footer>

      {/* Play Today's Game CTA */}
      <div className="space-y-3 rounded-sm border border-app-accent/20 bg-app-accent/5 p-6 text-center">
        <h3 className="font-serif text-xl font-bold text-app-text">
          {"Ready for today's daily challenge?"}
        </h3>
        <p className="mx-auto max-w-md text-sm leading-6 text-app-text-secondary">
          {'A new mystery country is ready. Test your deduction skills before midnight UTC!'}
        </p>
        <div className="pt-2">
          <Link
            to="/game"
            className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-sm bg-app-accent px-4 py-3 text-sm font-bold text-white shadow transition-colors hover:bg-app-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
          >
            <Play size={14} />
            <span>{"Play today's Countrydle"}</span>
          </Link>
        </div>
      </div>
    </article>
  );
}
