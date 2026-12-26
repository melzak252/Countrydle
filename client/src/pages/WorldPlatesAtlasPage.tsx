import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Globe,
  Grid2x2,
  Maximize2,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import LicensePlateTemplate from '../components/LicensePlateTemplate';
import { WORLD_PLATES_CATALOG, type WorldPlateCountry } from '../lib/worldPlatesCatalog';
import { WORLD_PLATES_GEO_META, getPlateRegion } from '../lib/worldPlatesHints';
import { getPlateFontInfo } from '../lib/worldPlatesFonts';
import { normalizeCountrySearch } from '../lib/worldPlatesGame';

type RegionFilter = 'All' | 'Europe' | 'North America' | 'South America' | 'Asia' | 'Africa' | 'Oceania';
type SideMode = 'both' | 'front' | 'rear';

const REGION_FILTERS: RegionFilter[] = [
  'All',
  'Europe',
  'North America',
  'South America',
  'Asia',
  'Africa',
  'Oceania',
];

interface PlateAtlasCardProps {
  country: WorldPlateCountry;
  revealed: boolean;
  sideMode: SideMode;
  mxVariant: number;
  onInspect: (code: string, trigger: HTMLElement) => void;
}

const PlateAtlasCard = React.memo(function PlateAtlasCard({
  country,
  revealed,
  sideMode,
  mxVariant,
  onInspect,
}: PlateAtlasCardProps) {
  const region = getPlateRegion(country);
  const fontInfo = getPlateFontInfo(country.code, country.rear.fontStyle ?? country.front.fontStyle ?? 'din');
  const maxWidthMm = Math.max(country.front.widthMm, country.rear.widthMm, 520);

  return (
    <article
      className="group flex flex-col rounded-sm border border-app-border/60 bg-app-surface-raised shadow-xs hover:border-app-accent/60 transition-colors overflow-hidden"
      style={{ contentVisibility: 'auto', containIntrinsicSize: '340px' }}
    >
      {/* Top Meta Row */}
      <div className="flex items-start justify-between gap-2 px-3 py-2.5 border-b border-app-border/35">
        <div className="min-w-0">
          <h2 className="font-serif text-base font-bold leading-snug text-app-text truncate">
            {country.name}
          </h2>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-app-text-muted truncate">
            {region} · {country.sampleFormat}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-sm border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${
            fontInfo.status === 'exact'
              ? 'border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
              : 'border-app-border/60 bg-app-surface text-app-text-secondary'
          }`}
        >
          {fontInfo.status === 'exact' ? 'Exact' : 'Approx.'}
        </span>
      </div>

      {/* Fixed Slate Plate Stage (Theme-Invariant) */}
      <button
        type="button"
        onClick={(e) => onInspect(country.code, e.currentTarget)}
        aria-label={`Inspect ${country.name} license plate fullscreen`}
        className="relative flex flex-col items-center justify-center gap-3 bg-[#646e78] border-b border-[#4e5761] px-3 py-4 cursor-zoom-in text-left w-full"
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
          className="pointer-events-none absolute top-2 right-2 inline-flex h-6 w-6 items-center justify-center rounded-sm bg-black/35 text-white/90 opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <Maximize2 size={12} />
        </span>
      </button>

      {/* Study Note */}
      <div className="flex flex-1 flex-col justify-between gap-2 px-3 py-2.5">
        <p className="text-xs leading-relaxed text-app-text-secondary">
          {country.plateNote}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-1 border-t border-app-border/30 font-mono text-[10px] text-app-text-muted">
          <span>{fontInfo.officialName}</span>
          <span className="tabular-nums">
            {country.front.widthMm === country.rear.widthMm && country.front.heightMm === country.rear.heightMm
              ? `${country.front.widthMm}×${country.front.heightMm} mm`
              : `${country.front.widthMm}×${country.front.heightMm} / ${country.rear.widthMm}×${country.rear.heightMm}`}
          </span>
        </div>
      </div>
    </article>
  );
});

export default function WorldPlatesAtlasPage() {
  const [query, setQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('All');
  const [revealed, setRevealed] = useState(true);
  const [sideMode, setSideMode] = useState<SideMode>('both');
  const [mxVariant, setMxVariant] = useState(0);

  const [inspectedCode, setInspectedCode] = useState<string | null>(null);
  const [inspectZoom, setInspectZoom] = useState(1);
  const triggerRef = useRef<HTMLElement | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  const filteredCountries = useMemo(() => {
    const q = normalizeCountrySearch(query);
    return [...WORLD_PLATES_CATALOG]
      .filter((country) => {
        if (regionFilter !== 'All' && getPlateRegion(country) !== regionFilter) return false;
        if (!q) return true;
        const haystack = [
          country.name,
          country.code,
          country.revealedCountryId,
          country.sampleFormat,
          country.plateNote,
          ...(country.aliases ?? []),
        ]
          .map(normalizeCountrySearch)
          .join(' ');
        return haystack.includes(q);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [query, regionFilter]);

  const regionCounts = useMemo(() => {
    const counts: Record<string, number> = { All: WORLD_PLATES_CATALOG.length };
    for (const c of WORLD_PLATES_CATALOG) {
      const r = getPlateRegion(c);
      counts[r] = (counts[r] ?? 0) + 1;
    }
    return counts;
  }, []);

  const inspectedIdx = useMemo(
    () => (inspectedCode ? filteredCountries.findIndex((c) => c.code === inspectedCode) : -1),
    [inspectedCode, filteredCountries],
  );
  const inspectedCountry = inspectedIdx >= 0 ? filteredCountries[inspectedIdx] : null;

  const handleInspect = useCallback((code: string, trigger: HTMLElement) => {
    triggerRef.current = trigger;
    setInspectZoom(1);
    setInspectedCode(code);
  }, []);

  const closeInspector = useCallback(() => {
    setInspectedCode(null);
    if (triggerRef.current?.isConnected) triggerRef.current.focus();
  }, []);

  const stepInspector = useCallback(
    (delta: 1 | -1) => {
      if (inspectedIdx < 0 || filteredCountries.length === 0) return;
      const next = (inspectedIdx + delta + filteredCountries.length) % filteredCountries.length;
      setInspectedCode(filteredCountries[next].code);
      setInspectZoom(1);
    },
    [inspectedIdx, filteredCountries],
  );

  useEffect(() => {
    if (!inspectedCode) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    modalRef.current?.querySelector<HTMLButtonElement>('[aria-label="Close inspector"]')?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeInspector();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepInspector(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepInspector(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [inspectedCode, closeInspector, stepInspector]);

  return (
    <div className="mx-auto w-full max-w-7xl px-3 py-5 sm:px-6 sm:py-7 space-y-5">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-3 border-b border-app-border/40 pb-4">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-app-accent">
            <BookOpen size={13} aria-hidden="true" />
            <span>Study Reference · {WORLD_PLATES_CATALOG.length} Countries & Territories</span>
          </div>
          <h1 className="mt-1 font-serif text-2xl sm:text-3xl font-bold tracking-tight text-app-text">
            World License Plates Atlas
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-app-text-secondary">
            Browse every front and rear template to learn fonts, bands, dimensions, and seals. Click any plate to inspect it fullscreen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/world-plates"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-sm border border-app-border/60 bg-app-surface px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-app-text-secondary hover:border-app-accent/50 hover:text-app-accent transition-colors"
          >
            <Globe size={13} />
            <span>Daily Game</span>
          </Link>
          <Link
            to="/world-plates/quiz"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-sm bg-app-accent px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white hover:bg-app-accent-hover transition-colors"
          >
            <Grid2x2 size={13} />
            <span>Quiz All {WORLD_PLATES_CATALOG.length}</span>
          </Link>
        </div>
      </header>

      {/* Filters & Display Controls */}
      <section aria-label="Atlas filters" className="rounded-sm border border-app-border/60 bg-app-surface-raised p-3 sm:p-4 space-y-3 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search country, ID code (e.g. SK, KSA), format, or clue..."
              className="w-full min-h-[42px] rounded-sm border border-app-border/50 bg-app-surface pl-9 pr-9 py-2 text-xs sm:text-sm text-app-text placeholder:text-app-text-muted focus:border-app-focus focus:outline-none focus:ring-2 focus:ring-app-focus/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-0 top-0 bottom-0 flex w-10 items-center justify-center text-app-text-muted hover:text-app-text cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex rounded-sm border border-app-border/60 bg-app-surface-muted p-0.5" role="group" aria-label="Label visibility">
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className={`inline-flex min-h-8 items-center gap-1 rounded-sm px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                  revealed ? 'bg-app-accent text-white shadow-xs' : 'text-app-text-secondary hover:text-app-text'
                }`}
              >
                <Eye size={12} />
                <span>Revealed</span>
              </button>
              <button
                type="button"
                onClick={() => setRevealed(false)}
                className={`inline-flex min-h-8 items-center gap-1 rounded-sm px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                  !revealed ? 'bg-app-accent text-white shadow-xs' : 'text-app-text-secondary hover:text-app-text'
                }`}
              >
                <EyeOff size={12} />
                <span>Masked</span>
              </button>
            </div>

            <div className="inline-flex rounded-sm border border-app-border/60 bg-app-surface-muted p-0.5" role="group" aria-label="Plate side filter">
              {(['both', 'front', 'rear'] as SideMode[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setSideMode(option)}
                  className={`min-h-8 rounded-sm px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                    sideMode === option ? 'bg-app-surface text-app-text shadow-xs' : 'text-app-text-secondary hover:text-app-text'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setMxVariant((n) => (n + 1) % 6)}
              title="Cycle Mexico state background theme"
              className="inline-flex min-h-9 items-center rounded-sm border border-app-border/60 bg-app-surface px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-app-text-secondary hover:text-app-text cursor-pointer"
            >
              MX theme {mxVariant + 1}/6
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {REGION_FILTERS.map((region) => (
            <button
              key={region}
              type="button"
              onClick={() => setRegionFilter(region)}
              className={`rounded-sm border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                regionFilter === region
                  ? 'border-app-accent bg-app-accent text-white'
                  : 'border-app-border/50 bg-app-surface text-app-text-secondary hover:border-app-accent/40 hover:text-app-text'
              }`}
            >
              {region} ({regionCounts[region] ?? 0})
            </button>
          ))}
          <span className="ml-auto font-mono text-[10px] uppercase tracking-wider text-app-text-muted tabular-nums">
            Showing {filteredCountries.length} / {WORLD_PLATES_CATALOG.length}
          </span>
        </div>
      </section>

      {/* Grid */}
      {filteredCountries.length === 0 ? (
        <div className="rounded-sm border border-app-border/50 bg-app-surface p-10 text-center">
          <p className="text-sm text-app-text-secondary">No plates match your search.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setRegionFilter('All');
            }}
            className="mt-3 rounded-sm border border-app-border/60 bg-app-surface-raised px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-app-accent hover:bg-app-surface-muted cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCountries.map((country) => (
            <PlateAtlasCard
              key={country.code}
              country={country}
              revealed={revealed}
              sideMode={sideMode}
              mxVariant={mxVariant}
              onInspect={handleInspect}
            />
          ))}
        </div>
      )}

      {/* Fullscreen Plate Inspector Modal */}
      {inspectedCountry &&
        createPortal(
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-label={`${inspectedCountry.name} license plate details`}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-3 sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeInspector();
            }}
          >
            <div className="flex w-full max-w-4xl max-h-[92vh] flex-col rounded-sm border border-app-border/60 bg-app-surface-raised shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-app-border/40 px-4 py-3">
                <div className="min-w-0">
                  <h2 className="font-serif text-lg sm:text-xl font-bold text-app-text truncate">
                    {inspectedCountry.name}
                  </h2>
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-app-text-muted">
                    {getPlateRegion(inspectedCountry)} · {WORLD_PLATES_GEO_META[inspectedCountry.code]?.subregion ?? ''} · ID: {inspectedCountry.revealedCountryId}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => stepInspector(-1)}
                    aria-label="Previous plate"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-app-border/50 bg-app-surface text-app-text-secondary hover:text-app-text cursor-pointer"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepInspector(1)}
                    aria-label="Next plate"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-app-border/50 bg-app-surface text-app-text-secondary hover:text-app-text cursor-pointer"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevealed((r) => !r)}
                    className="inline-flex h-9 items-center gap-1 rounded-sm border border-app-border/50 bg-app-surface px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-app-text-secondary hover:text-app-text cursor-pointer"
                  >
                    {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
                    <span className="hidden sm:inline">{revealed ? 'Mask' : 'Reveal'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                    aria-label="Zoom out"
                    disabled={inspectZoom <= 1}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-app-border/50 bg-app-surface text-app-text-secondary disabled:opacity-40 cursor-pointer"
                  >
                    <ZoomOut size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
                    aria-label="Zoom in"
                    disabled={inspectZoom >= 2}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-app-border/50 bg-app-surface text-app-text-secondary disabled:opacity-40 cursor-pointer"
                  >
                    <ZoomIn size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={closeInspector}
                    aria-label="Close inspector"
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
                    revealed={revealed}
                    revealedCountryId={inspectedCountry.revealedCountryId}
                    sampleFormat={inspectedCountry.sampleFormat}
                    mxVariant={mxVariant}
                  />
                  <LicensePlateTemplate
                    template={inspectedCountry.rear}
                    sideLabel="Rear"
                    countryCode={inspectedCountry.code}
                    maxWidthMm={Math.max(inspectedCountry.front.widthMm, inspectedCountry.rear.widthMm, 520)}
                    revealed={revealed}
                    revealedCountryId={inspectedCountry.revealedCountryId}
                    sampleFormat={inspectedCountry.sampleFormat}
                    mxVariant={mxVariant}
                  />
                </div>
              </div>

              <div className="space-y-2 border-t border-app-border/40 px-4 py-3 text-xs sm:text-sm text-app-text-secondary overflow-y-auto">
                <p className="leading-relaxed text-app-text">{inspectedCountry.plateNote}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-app-text-muted">
                  <span>Format: <strong className="text-app-text-secondary">{inspectedCountry.sampleFormat}</strong></span>
                  <span>
                    Typeface:{' '}
                    <strong className="text-app-text-secondary">
                      {getPlateFontInfo(inspectedCountry.code, inspectedCountry.rear.fontStyle ?? inspectedCountry.front.fontStyle ?? 'din').officialName}
                    </strong>{' '}
                    ({getPlateFontInfo(inspectedCountry.code, inspectedCountry.rear.fontStyle ?? inspectedCountry.front.fontStyle ?? 'din').renderedWith})
                  </span>
                  {WORLD_PLATES_GEO_META[inspectedCountry.code] && (
                    <span>Drives: <strong className="text-app-text-secondary">{WORLD_PLATES_GEO_META[inspectedCountry.code].drivingSide}</strong></span>
                  )}
                </div>
                {inspectedCountry.code === 'MX' && (
                  <button
                    type="button"
                    onClick={() => setMxVariant((n) => (n + 1) % 6)}
                    className="inline-flex items-center rounded-sm border border-app-border/60 bg-app-surface px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-app-text-secondary hover:text-app-text cursor-pointer"
                  >
                    Next state theme ({mxVariant + 1}/6)
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
