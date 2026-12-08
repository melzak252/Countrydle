import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, Calendar, Clock, ExternalLink, Play, User } from 'lucide-react';
import AdSenseUnit from '../components/AdSenseUnit';
import { EDITORIAL_GUIDES, getEditorialGuide } from '../data/editorialGuides';

export default function GuideArticlePage() {
  const { slug } = useParams<{ slug: string }>();
  const guide = getEditorialGuide(slug);

  if (!guide) {
    return (
      <section className="mx-auto max-w-3xl space-y-4 py-12 text-app-text">
        <h1 className="font-serif text-3xl text-app-text">Guide not found</h1>
        <p className="text-base leading-7 text-app-text-secondary">
          The requested geography guide does not exist. Browse our full collection of strategy and regional geography essays below.
        </p>
        <Link to="/guides" className="inline-flex items-center gap-2 text-sm font-semibold text-app-accent underline underline-offset-4">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>All Geography Guides</span>
        </Link>
      </section>
    );
  }

  const relatedGuides = EDITORIAL_GUIDES.filter((item) => item.slug !== guide.slug).slice(0, 3);

  return (
    <article data-publisher-ready="true" className="mx-auto max-w-4xl space-y-8 bg-app-canvas py-4 text-app-text md:space-y-10 md:py-10">
      <nav aria-label="Guide navigation" className="flex flex-wrap items-center justify-between gap-3 border-b border-app-border pb-4 text-sm">
        <Link to="/guides" className="inline-flex items-center gap-1.5 text-app-accent underline underline-offset-4">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>All Geography Guides</span>
        </Link>
        <span className="rounded-sm bg-app-surface-muted px-2.5 py-0.5 font-mono text-xs text-app-accent">
          {guide.category}
        </span>
      </nav>

      <header className="space-y-4 border-b border-app-border pb-8">
        <h1 className="font-serif text-3xl leading-tight text-app-text sm:text-4xl lg:text-5xl">
          {guide.title}
        </h1>
        <p className="text-lg leading-7 text-app-text-secondary">{guide.subtitle}</p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 font-mono text-xs text-app-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <User size={13} aria-hidden="true" />
            <span>By {guide.author}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Calendar size={13} aria-hidden="true" />
            <time dateTime={guide.publishedDate}>{guide.publishedDate}</time>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock size={13} aria-hidden="true" />
            <span>{guide.readingTimeMinutes} min read</span>
          </span>
        </div>
      </header>

      <nav aria-label="Article table of contents" className="rounded-sm border border-app-border bg-app-surface p-5">
        <p className="mb-3 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-app-accent">
          <BookOpen size={13} aria-hidden="true" />
          <span>Contents</span>
        </p>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-app-text-secondary">
          {guide.sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className="text-app-accent hover:underline">
                {section.heading.replace(/^\d+\.\s*/, '')}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="space-y-10">
        {guide.sections.map((section) => (
          <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`} className="scroll-mt-24 space-y-4">
            <h2 id={`${section.id}-heading`} className="font-serif text-2xl font-semibold text-app-text">
              {section.heading}
            </h2>
            {section.paragraphs.map((paragraph, index) => (
              <p key={index} className="text-base leading-7 text-app-text">
                {paragraph}
              </p>
            ))}
            {section.table && (
              <div className="overflow-x-auto rounded-sm border border-app-border bg-app-surface">
                <table className="w-full border-collapse text-left text-sm">
                  <caption className="border-b border-app-border bg-app-surface-muted px-4 py-2.5 text-left font-mono text-xs font-semibold text-app-text">
                    {section.table.caption}
                  </caption>
                  <thead>
                    <tr className="border-b border-app-border bg-app-surface-muted/60">
                      {section.table.headers.map((header) => (
                        <th key={header} scope="col" className="px-4 py-2.5 font-semibold text-app-text">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-app-border/60">
                    {section.table.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {row.map((cell, cellIndex) => (
                          <td key={cellIndex} className="px-4 py-2.5 align-top text-app-text-secondary">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {section.callout && (
              <aside className="rounded-sm border-l-4 border-app-accent bg-app-surface p-4 text-sm leading-6 text-app-text-secondary">
                {section.callout}
              </aside>
            )}
          </section>
        ))}
      </div>

      <section aria-labelledby="guide-sources" className="space-y-3 border-t border-app-border pt-6">
        <h2 id="guide-sources" className="font-serif text-xl font-semibold text-app-text">
          References &amp; Further Reading
        </h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-app-text-secondary marker:text-app-accent">
          {guide.sources.map((source) => (
            <li key={source.url}>
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-app-accent underline underline-offset-4 hover:text-app-accent-hover"
              >
                <span>{source.label}</span>
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="guide-author" className="rounded-sm border border-app-border bg-app-surface p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <h2 id="guide-author" className="font-semibold text-app-text">
              Written by {guide.author}
            </h2>
            <p className="text-sm leading-6 text-app-text-secondary">
              Creator and maintainer of Countrydle. All editorial guides are written and verified against the project’s structured SQLite geographic datasets and official reference catalogs.
            </p>
          </div>
          <Link
            to="/about"
            className="inline-flex shrink-0 items-center justify-center rounded-sm border border-app-border px-3.5 py-2 text-xs font-medium text-app-text-secondary hover:border-app-accent hover:text-app-accent"
          >
            About Countrydle
          </Link>
        </div>
      </section>

      <section aria-labelledby="related-modes" className="space-y-4 border-t border-app-border pt-6">
        <h2 id="related-modes" className="font-serif text-xl font-semibold text-app-text">
          Practice with Related Modes
        </h2>
        <div className="flex flex-wrap gap-3">
          {guide.relatedModes.map((mode) => (
            <Link
              key={mode.playPath + mode.label}
              to={mode.playPath}
              className="inline-flex items-center gap-2 rounded-sm bg-app-accent px-4 py-2.5 text-sm font-semibold text-app-canvas hover:bg-app-accent-hover"
            >
              <Play size={14} aria-hidden="true" />
              <span>Play {mode.label.replace(' Mode Guide', '')}</span>
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="more-guides" className="space-y-4 border-t border-app-border pt-6">
        <h2 id="more-guides" className="font-serif text-xl font-semibold text-app-text">
          More Geography Guides
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {relatedGuides.map((item) => (
            <Link
              key={item.slug}
              to={`/guides/${item.slug}`}
              className="group flex flex-col justify-between rounded-sm border border-app-border bg-app-surface p-4 hover:border-app-accent"
            >
              <div>
                <span className="font-mono text-[11px] text-app-accent">{item.category}</span>
                <h3 className="mt-1 font-serif text-base font-semibold text-app-text group-hover:text-app-accent">
                  {item.title}
                </h3>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-app-accent">
                <span>Read</span>
                <ArrowRight size={12} aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <AdSenseUnit slot="guide-article-footer" className="mx-auto max-w-2xl pt-4" />
    </article>
  );
}
