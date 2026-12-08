import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Clock, Compass, User } from 'lucide-react';
import AdSenseUnit from '../components/AdSenseUnit';
import { EDITORIAL_GUIDES, type EditorialGuide } from '../data/editorialGuides';

const CATEGORIES: Array<'All' | EditorialGuide['category']> = [
  'All',
  'Strategy',
  'Physical Geography',
  'Regional Atlases',
  'Vexillology',
  'Engineering',
];

export default function GuidesListPage() {
  const [selectedCategory, setSelectedCategory] = useState<'All' | EditorialGuide['category']>('All');

  const visibleGuides =
    selectedCategory === 'All'
      ? EDITORIAL_GUIDES
      : EDITORIAL_GUIDES.filter((guide) => guide.category === selectedCategory);

  return (
    <div data-publisher-ready="true" className="mx-auto max-w-5xl space-y-10 bg-app-canvas py-4 text-app-text md:py-10">
      <header className="space-y-4 border-b border-app-border pb-8">
        <p className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.14em] text-app-accent">
          <BookOpen size={14} aria-hidden="true" />
          <span>Editorial Reference Library</span>
        </p>
        <h1 className="font-serif text-4xl leading-tight text-app-text sm:text-5xl">
          Geography &amp; Deduction Guides
        </h1>
        <p className="max-w-3xl text-base leading-7 text-app-text-secondary">
          In-depth essays written by Countrydle’s creator on information-theoretic search strategies, geographical edge cases, Polish county heraldry, US hydrography, flag taxonomy, and how our deterministic fact engine verifies natural-language questions.
        </p>
        <div className="flex flex-wrap gap-4 pt-2 text-sm">
          <Link to="/explore" className="inline-flex items-center gap-1.5 font-medium text-app-accent underline underline-offset-4">
            <Compass size={15} aria-hidden="true" />
            <span>Explore all game modes</span>
          </Link>
          <Link to="/how-it-works" className="inline-flex items-center gap-1.5 font-medium text-app-accent underline underline-offset-4">
            <span>How question verification works</span>
          </Link>
        </div>
      </header>

      <nav aria-label="Filter guides by topic" className="flex flex-wrap gap-2">
        {CATEGORIES.map((category) => {
          const active = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              aria-pressed={active}
              className={`min-h-10 rounded-sm border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? 'border-app-accent bg-app-accent text-app-canvas'
                  : 'border-app-border bg-app-surface text-app-text-secondary hover:border-app-accent hover:text-app-text'
              }`}
            >
              {category}
            </button>
          );
        })}
      </nav>

      <section aria-label="Published geography guides" className="grid gap-6 md:grid-cols-2">
        {visibleGuides.map((guide) => (
          <article
            key={guide.slug}
            className="flex flex-col justify-between rounded-sm border border-app-border bg-app-surface p-6 transition-colors hover:border-app-accent/60"
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-app-text-muted">
                <span className="rounded-sm bg-app-surface-muted px-2 py-0.5 text-app-accent">{guide.category}</span>
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} aria-hidden="true" />
                  <span>{guide.readingTimeMinutes} min read</span>
                </span>
              </div>
              <h2 className="font-serif text-2xl leading-snug text-app-text">
                <Link to={`/guides/${guide.slug}`} className="hover:text-app-accent transition-colors">
                  {guide.title}
                </Link>
              </h2>
              <p className="text-sm leading-6 text-app-text-secondary">{guide.summary}</p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-app-border/60 pt-4 text-xs text-app-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <User size={12} aria-hidden="true" />
                <span>{guide.author}</span>
              </span>
              <Link
                to={`/guides/${guide.slug}`}
                className="inline-flex items-center gap-1 font-semibold text-app-accent hover:underline"
              >
                <span>Read guide</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </article>
        ))}
      </section>

      <AdSenseUnit slot="guides-index-footer" className="mx-auto max-w-2xl pt-4" />
    </div>
  );
}
