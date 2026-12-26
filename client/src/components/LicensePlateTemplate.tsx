import { useId } from 'react';
import '../styles/plateFonts.css';
import type { PlateFontStyle, PlateSideBand, PlateTemplate } from '../lib/worldPlatesCatalog';
import {
  REVEALED_BOTTOM_LABELS,
  REVEALED_HEADER_LABELS,
  REVEALED_HEADER_SUBLABELS,
  renderAlbanianWhiteEagle,
  renderMercosurEmblem,
  renderNigeriaMapWatermark,
  renderRevealedBadgeArt,
  renderRevealedFlag,
  renderSaudiCoatOfArms,
} from './plateReveals';

interface LicensePlateTemplateProps {
  template: PlateTemplate;
  sideLabel: 'Front' | 'Rear';
  countryCode?: string;
  revealed?: boolean;
  revealedCountryId?: string;
  sampleFormat?: string;
  /** Optional scale reference width in mm so front & rear show true relative sizes */
  maxWidthMm?: number;
  /** Optional deterministic state background theme index (0..5) for Mexico */
  mxVariant?: number;
}

const FONT_FAMILY_MAP: Record<PlateFontStyle, string> = {
  din: "'PlateDINCondensed', 'Roboto Condensed', sans-serif",
  fe: "'PlateFE', 'Chakra Petch', ui-monospace, monospace",
  uk: "'Archivo', 'Space Grotesk', system-ui, sans-serif",
  pt: "'PlateDIN', 'Barlow', sans-serif",
  na: "'Overpass', 'Noto Sans SC', 'Barlow', sans-serif",
  gost: "'Roboto Condensed', 'PlateDINCondensed', sans-serif",
  persian: "'Vazirmatn', 'Noto Sans Arabic', sans-serif",
  arabic: "'Noto Sans Arabic', 'Vazirmatn', sans-serif",
  korean: "'Noto Sans KR', 'PlateDINCondensed', sans-serif",
  thai: "'Noto Sans Thai', 'Overpass', sans-serif",
};

const FONT_WEIGHT_MAP: Record<PlateFontStyle, number> = {
  din: 400,
  fe: 400,
  uk: 700,
  pt: 400,
  na: 700,
  gost: 700,
  persian: 700,
  arabic: 700,
  korean: 700,
  thai: 700,
};

// Measured in Chromium via Canvas measureText() actualBoundingBox:
// (ascent - descent) / (2 * fontSize). Guarantees 0px top/bottom padding drift.
const CAP_CENTER_SHIFT: Record<PlateFontStyle, number> = {
  din: 0.345,
  pt: 0.345,
  fe: 0.3,
  uk: 0.34,
  na: 0.35,
  gost: 0.36,
  korean: 0.375,
  thai: 0.35,
  persian: 0.24,
  arabic: 0.34,
};

function isLightColor(hex: string): boolean {
  const c = hex.replace('#', '').trim();
  if (c.length === 3) {
    const r = parseInt(c[0] + c[0], 16);
    const g = parseInt(c[1] + c[1], 16);
    const b = parseInt(c[2] + c[2], 16);
    return r * 0.299 + g * 0.587 + b * 0.114 > 170;
  }
  if (c.length === 6) {
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    return r * 0.299 + g * 0.587 + b * 0.114 > 170;
  }
  return false;
}

/**
 * 6 clean, non-identifying Mexican state-style background designs (300×150 mm).
 * Zero state or country names leaked; keeps the unified federal serial legible.
 */
function renderMexicoBackground(vw: number, vh: number, variant: number, uid: string) {
  const idx = ((variant % 6) + 6) % 6;
  const gradId = `mx-bg-${uid}`;
  const qr = (
    <g opacity={0.55} pointerEvents="none">
      <rect x={vw - 32} y={vh * 0.42} width={16} height={16} rx={1.5} fill="#ffffff" stroke="#334155" strokeWidth={0.8} />
      <rect x={vw - 29.5} y={vh * 0.42 + 2.5} width={4.5} height={4.5} fill="#1e293b" />
      <rect x={vw - 23} y={vh * 0.42 + 2.5} width={4.5} height={4.5} fill="#1e293b" />
      <rect x={vw - 29.5} y={vh * 0.42 + 9} width={4.5} height={4.5} fill="#1e293b" />
      <rect x={vw - 23} y={vh * 0.42 + 9.5} width={2.2} height={2.2} fill="#1e293b" />
      <rect x={vw - 20.5} y={vh * 0.42 + 12} width={2} height={2} fill="#1e293b" />
    </g>
  );
  if (idx === 0) {
    // Capital Minimalist (magenta accent bar + subtle diagonal lines)
    return (
      <g pointerEvents="none">
        <rect x={0} y={0} width={vw} height={7} fill="#d61f69" />
        <rect x={0} y={vh - 6} width={vw} height={6} fill="#d61f69" />
        <line x1={-10} y1={vh * 0.85} x2={vw * 0.25} y2={vh * 0.25} stroke="#f472b6" strokeOpacity={0.22} strokeWidth={10} />
        <line x1={vw * 0.78} y1={vh + 5} x2={vw + 10} y2={vh * 0.35} stroke="#f472b6" strokeOpacity={0.18} strokeWidth={8} />
        {qr}
      </g>
    );
  }
  if (idx === 1) {
    // Caribbean Wave (turquoise -> navy wave along lower edge)
    return (
      <g pointerEvents="none">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#0d9488" />
            <stop offset="100%" stopColor="#1e3a5f" />
          </linearGradient>
        </defs>
        <rect x={0} y={0} width={vw} height={5} fill="#1e3a5f" />
        <path d={`M 0 ${vh * 0.8} Q ${vw * 0.28} ${vh * 0.68} ${vw * 0.56} ${vh * 0.8} T ${vw} ${vh * 0.76} L ${vw} ${vh} L 0 ${vh} Z`} fill={`url(#${gradId})`} fillOpacity={0.82} />
        <path d={`M 0 ${vh * 0.84} Q ${vw * 0.32} ${vh * 0.74} ${vw * 0.65} ${vh * 0.85} T ${vw} ${vh * 0.82} L ${vw} ${vh} L 0 ${vh} Z`} fill="#14b8a6" fillOpacity={0.35} />
        {qr}
      </g>
    );
  }
  if (idx === 2) {
    // Burgundy Gradient (deep maroon ribbon + subtle gold hairline)
    return (
      <g pointerEvents="none">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6d1a36" stopOpacity={0.9} />
            <stop offset="100%" stopColor="#4a1024" stopOpacity={0.95} />
          </linearGradient>
        </defs>
        <rect x={0} y={0} width={vw} height={vh * 0.06} fill="#6d1a36" />
        <rect x={0} y={vh * 0.8} width={vw} height={vh * 0.2} fill={`url(#${gradId})`} />
        <rect x={0} y={vh * 0.785} width={vw} height={2.2} fill="#b8860b" fillOpacity={0.75} />
        <circle cx={vw * 0.14} cy={vh * 0.5} r={34} fill="#6d1a36" fillOpacity={0.07} />
        {qr}
      </g>
    );
  }
  if (idx === 3) {
    // Mountain Ridge (soft forest-green & slate peaks across bottom)
    return (
      <g pointerEvents="none">
        <rect x={0} y={0} width={vw} height={6} fill="#1f6f50" />
        <polygon points={`0,${vh} 0,${vh * 0.74} ${vw * 0.16},${vh * 0.56} ${vw * 0.34},${vh * 0.76} ${vw * 0.54},${vh * 0.54} ${vw * 0.74},${vh * 0.76} ${vw * 0.9},${vh * 0.6} ${vw},${vh * 0.72} ${vw},${vh}`} fill="#1f6f50" fillOpacity={0.18} />
        <rect x={0} y={vh * 0.85} width={vw} height={vh * 0.15} fill="#1f6f50" fillOpacity={0.86} />
        {qr}
      </g>
    );
  }
  if (idx === 4) {
    // Coastal Arc (sky-blue sweeping top arc + silver bottom bar)
    return (
      <g pointerEvents="none">
        <path d={`M 0 0 L ${vw} 0 L ${vw} ${vh * 0.22} Q ${vw * 0.5} ${vh * 0.42} 0 ${vh * 0.18} Z`} fill="#38bdf8" fillOpacity={0.22} />
        <rect x={0} y={0} width={vw} height={5} fill="#0284c7" />
        <rect x={0} y={vh * 0.86} width={vw} height={vh * 0.14} fill="#cbd5e1" fillOpacity={0.75} />
        {qr}
      </g>
    );
  }
  // Warm Step-Fret (terracotta + ochre bands)
  return (
    <g pointerEvents="none">
      <rect x={0} y={0} width={vw} height={5} fill="#9a3412" />
      <rect x={0} y={5} width={vw} height={2.5} fill="#d97706" fillOpacity={0.8} />
      <rect x={0} y={vh - 11} width={vw} height={3} fill="#d97706" fillOpacity={0.8} />
      <rect x={0} y={vh - 8} width={vw} height={8} fill="#9a3412" />
      <polygon points={`0,${vh * 0.8} 18,${vh * 0.8} 18,${vh * 0.72} 32,${vh * 0.72} 32,${vh * 0.88} 0,${vh * 0.88}`} fill="#d97706" fillOpacity={0.24} />
      {qr}
    </g>
  );
}

/**
 * Exact glyph advance estimation (calibrated to GL-Nummernschild-Mtl.ttf & D-DIN Condensed)
 * so hyphens and middle dots do not shrink plate text artificially (fixes BA, HU, CL, CY, PE).
 */
function estimateLineUnits(text: string, fontStyle: PlateFontStyle): number {
  const spaceWeight = fontStyle === 'uk' ? 0.34 : fontStyle === 'pt' ? 0.22 : 0.28;
  let units = 0;
  for (const ch of text) {
    if (ch === ' ') {
      units += spaceWeight;
    } else if (fontStyle === 'fe') {
      // Measured in Chromium: GL-Nummernschild-Mtl.ttf draws A/1/-/· at ~0.45 em + 0.045 em tracking = ~0.50 em each.
      units += 0.5;
    } else if (ch === '-') {
      units += fontStyle === 'din' ? 0.28 : 0.34;
    } else if (ch === '·') {
      units += 0.24;
    } else if (fontStyle === 'uk') {
      units += 0.76;
    } else if (fontStyle === 'pt') {
      units += 0.64;
    } else if (fontStyle === 'na') {
      units += 0.66;
    } else if (fontStyle === 'persian') {
      units += 0.8;
    } else if (fontStyle === 'korean') {
      units += 0.8;
    } else if (fontStyle === 'arabic') {
      units += 0.86;
    } else {
      units += 0.54;
    }
  }
  return units;
}

function renderSideBand(
  band: PlateSideBand,
  x: number,
  width: number,
  height: number,
  hatchId: string,
  darkHatchId: string,
  revealed: boolean,
  revealedCountryId: string | undefined,
  countryCode: string | undefined,
  clipPrefix: string,
) {
  const ink = band.inkColor ?? '#ffffff';
  const bandHatch = isLightColor(band.color) ? darkHatchId : hatchId;
  const cx = x + width / 2;
  const starR = Math.min(width * 0.28, height * 0.14);
  const emblemY =
    band.emblemPosition === 'center'
      ? height * 0.5
      : band.emblemPosition === 'bottom'
      ? height * 0.72
      : height * 0.27;

  return (
    <g>
      {band.bottomColor ? (
        <>
          <rect x={x} y={0} width={width} height={height / 2} fill={band.color} />
          <rect x={x} y={height / 2} width={width} height={height / 2} fill={band.bottomColor} />
        </>
      ) : (
        <rect x={x} y={0} width={width} height={height} fill={band.color} />
      )}
      {band.hasStarsPlaceholder && (
        <g opacity={0.95}>
          {Array.from({ length: 12 }).map((_, i) => {
            const angle = (i * Math.PI * 2) / 12 - Math.PI / 2;
            const sx = cx + Math.cos(angle) * starR;
            const sy = height * 0.3 + Math.sin(angle) * starR;
            return <circle key={i} cx={sx} cy={sy} r={Math.max(1.2, starR * 0.17)} fill="#f4cf38" />;
          })}
        </g>
      )}
      {band.hasAccentDots && (
        <>
          <circle cx={cx} cy={height * 0.22} r={Math.min(width * 0.26, height * 0.085)} fill="#f2b824" />
          <circle cx={cx} cy={height * 0.78} r={Math.min(width * 0.26, height * 0.085)} fill="#f2b824" />
        </>
      )}
      {band.hasTopAccentDot && (
        <circle cx={cx} cy={height * 0.24} r={Math.min(width * 0.28, height * 0.095)} fill="#f2b824" />
      )}
      {band.hasTopAccentRing && (() => {
        const ringR = Math.min(width * 0.3, height * 0.132);
        const ringCy = height * 0.28;
        const rcx = cx - 1;
        return (
          <g>
            <circle cx={rcx} cy={ringCy} r={ringR} fill="none" stroke="#f2b824" strokeWidth={2.4} />
            {band.topAccentRingText && (
              <text
                x={rcx}
                y={ringCy + ringR * 0.06}
                textAnchor="middle"
                dominantBaseline="central"
                fill="#ffffff"
                fontFamily="'PlateDINCondensed', 'Roboto Condensed', sans-serif"
                fontWeight={700}
                fontSize={ringR * 1.12}
                letterSpacing="0.02em"
              >
                {band.topAccentRingText}
              </text>
            )}
          </g>
        );
      })()}
      {band.hasMaskedEmblem && !band.hasStarsPlaceholder && !band.hasAccentDots && (
        revealed && countryCode === 'AL' ? (
          renderAlbanianWhiteEagle(cx, emblemY, Math.min(width * 0.78, height * 0.36))
        ) : revealed && countryCode === 'AD' ? (
          <image
            href="/emblems/ad-coat.svg"
            x={cx - Math.min(width * 0.46, height * 0.32)}
            y={height * 0.03}
            width={Math.min(width * 0.92, height * 0.62)}
            height={Math.min(width * 0.92, height * 0.62)}
            preserveAspectRatio="xMidYMid meet"
          />
        ) : revealed && countryCode === 'IN' ? (
          <g>
            <rect x={cx - 10} y={height * 0.16} width={20} height={20} rx={2} fill="#e2e8f0" stroke="#94a3b8" strokeWidth={0.9} />
            <circle cx={cx} cy={height * 0.16 + 10} r={6.5} fill="none" stroke="#1e40af" strokeWidth={1.1} strokeDasharray="1.8 1.2" />
            <circle cx={cx} cy={height * 0.16 + 10} r={1.8} fill="#1e40af" />
          </g>
        ) : revealed && countryCode === 'KZ' ? (
          renderRevealedFlag(
            countryCode,
            cx - width * 0.42,
            height * 0.14,
            width * 0.84,
            width * 0.48,
            clipPrefix,
          )
        ) : revealed && countryCode === 'BY' ? (
          renderRevealedFlag(
            countryCode,
            cx - width * 0.39,
            height * 0.14,
            width * 0.78,
            width * 0.52,
            clipPrefix,
          )
        ) : revealed && countryCode ? (
          renderRevealedFlag(
            countryCode,
            cx - width * 0.34,
            emblemY - width * 0.24,
            width * 0.68,
            width * 0.48,
            clipPrefix,
          )
        ) : (
          <rect
            x={cx - width * (countryCode === 'BY' || countryCode === 'KZ' ? 0.4 : 0.32)}
            y={countryCode === 'BY' || countryCode === 'KZ' ? height * 0.14 : emblemY - width * 0.23}
            width={width * (countryCode === 'BY' || countryCode === 'KZ' ? 0.8 : 0.64)}
            height={countryCode === 'BY' || countryCode === 'KZ' ? width * 0.5 : width * 0.46}
            rx={2}
            fill={`url(#${bandHatch})`}
            stroke={ink}
            strokeOpacity={0.62}
            strokeWidth={1.1}
          />
        )
      )}
      {band.hasMaskedCountryId && (
        revealed && revealedCountryId ? (
          <text
            x={cx}
            y={countryCode === 'AD' ? height * 0.855 : height * 0.79}
            textAnchor="middle"
            dominantBaseline="central"
            fill={band.bottomColor ? '#14253e' : ink}
            fontFamily="'PlateDINCondensed', 'Roboto Condensed', sans-serif"
            fontWeight={countryCode === 'AD' ? 800 : 700}
            fontSize={
              revealedCountryId.length >= 3
                ? Math.min((width * 0.84) / (revealedCountryId.length * 0.56), width * 0.42, height * 0.21)
                : Math.min(width * 0.48 * (band.countryIdScale ?? 1), height * 0.24 * (band.countryIdScale ?? 1), width * 0.76)
            }
            letterSpacing="0.02em"
          >
            {revealedCountryId}
          </text>
        ) : (
          <g>
            <rect
              x={x + width * 0.14}
              y={countryCode === 'AD' ? height * 0.76 : height * 0.62}
              width={width * 0.72}
              height={countryCode === 'AD' ? height * 0.17 : height * 0.24}
              rx={2.5}
              fill={`url(#${bandHatch})`}
              stroke={band.bottomColor ? '#1b2b44' : ink}
              strokeOpacity={0.72}
              strokeWidth={1.1}
            />
            <line
              x1={x + width * 0.28}
              y1={countryCode === 'AD' ? height * 0.845 : height * 0.74}
              x2={x + width * 0.72}
              y2={countryCode === 'AD' ? height * 0.845 : height * 0.74}
              stroke={band.bottomColor ? '#1b2b44' : ink}
              strokeOpacity={0.65}
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          </g>
        )
      )}
      {band.subCodeLabel && (
        <text
          x={cx - 1}
          y={height * 0.76}
          textAnchor="middle"
          dominantBaseline="central"
          fill={ink}
          fontFamily="'PlateDINCondensed', 'Roboto Condensed', sans-serif"
          fontWeight={700}
          fontSize={Math.min(width * 0.44, height * 0.21)}
          letterSpacing="0.04em"
        >
          {band.subCodeLabel}
        </text>
      )}
      {band.hasBottomCircle && (
        <circle
          cx={cx - 1}
          cy={height * 0.75}
          r={Math.min(width * 0.28, height * 0.125)}
          fill="none"
          stroke={ink}
          strokeWidth={2.2}
          strokeOpacity={0.92}
        />
      )}
      {band.hasMaskedSubCode && !band.subCodeLabel && !band.hasBottomCircle && !band.hasAccentDots && (
        <rect
          x={x + width * 0.16}
          y={height * 0.63}
          width={width * 0.68}
          height={height * 0.22}
          rx={2.5}
          fill={`url(#${bandHatch})`}
          stroke={ink}
          strokeOpacity={0.6}
          strokeWidth={1}
        />
      )}
    </g>
  );
}

/**
 * Renders a realistic registration string using the authentic regional typeface.
 * Supports German/Slovak-style slashed-zero hint, GOST mixed-height digits/letters,
 * and Japan's dual-line layout.
 */
function renderDisplayLine(
  text: string,
  fontStyle: PlateFontStyle,
  x: number,
  y: number,
  fontSize: number,
  color: string,
  key: string | number,
  options?: { letterSpacing?: string; textAnchor?: 'middle' | 'start' | 'end'; gostMixed?: boolean; scaleX?: number },
) {
  const family = FONT_FAMILY_MAP[fontStyle];
  const weight = FONT_WEIGHT_MAP[fontStyle];

  if (options?.gostMixed) {
    // Russia GOST R 50577 & Kazakhstan ST RK 986-2012: 76 mm digits and 58 mm letters (76% ratio) sharing the same bottom baseline.
    const hasSpaces = text.includes(' ');
    const tokens = hasSpaces ? text.split(' ').filter(Boolean) : (text.match(/(\d+|[^\d\s]+)/g) ?? [text]);
    const totalChars = tokens.join('').length;
    const estSpacing = fontSize * 0.04;
    const bigSize = Math.min(fontSize, 108);
    const smallSize = bigSize * 0.763; // exact 58 / 76 mm ratio
    const baselineY = y + bigSize * CAP_CENTER_SHIFT[fontStyle];
    const widths = tokens.map((tok) => {
      const isDigits = /^\d+$/.test(tok);
      const fs = isDigits ? bigSize : smallSize;
      return tok.length * fs * (fontStyle === 'din' ? 0.48 : 0.56) + estSpacing;
    });
    const gap = hasSpaces ? fontSize * 0.16 : 0;
    const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, tokens.length - 1) * gap;
    let cx = x - totalW / 2;
    return (
      <g key={key}>
        {tokens.map((tok, i) => {
          const isDigits = /^\d+$/.test(tok);
          const fs = isDigits ? bigSize : smallSize;
          const tx = cx + widths[i] / 2;
          cx += widths[i] + gap;
          return (
            <text
              key={`${key}-${i}-${totalChars}`}
              x={tx}
              y={baselineY}
              textAnchor="middle"
              dominantBaseline="alphabetic"
              fill={color}
              stroke={fontStyle === 'din' ? color : undefined}
              strokeWidth={fontStyle === 'din' ? fs * 0.024 : undefined}
              strokeLinejoin={fontStyle === 'din' ? 'round' : undefined}
              fontFamily={family}
              fontWeight={weight}
              fontSize={fs}
              letterSpacing="0.03em"
              style={fontStyle === 'din' ? { paintOrder: 'stroke fill' } : undefined}
            >
              {tok}
            </text>
          );
        })}
      </g>
    );
  }

  if (fontStyle === 'persian' && text.includes(' ')) {
    // Explicit LTR token positioning prevents RTL bidi from reordering "۱۲ ب ۳۴۵" into "۱۲ ۳۴۵ ب".
    const tokens = text.split(/\s+/).filter(Boolean);
    const weights = tokens.map((tok) => Math.max(tok.length * 0.72, 0.9));
    const totalW = weights.reduce((a, b) => a + b, 0) + Math.max(0, tokens.length - 1) * 0.45;
    const scale = fontSize;
    let cursor = x - (totalW * scale) / 2;
    return (
      <g key={key}>
        {tokens.map((tok, i) => {
          const w = weights[i] * scale;
          const cx = cursor + w / 2;
          cursor += w + 0.45 * scale;
          return (
            <text
              key={`${key}-fa-${i}`}
              x={cx}
              y={y + fontSize * CAP_CENTER_SHIFT.persian}
              textAnchor="middle"
              dominantBaseline="alphabetic"
              fill={color}
              fontFamily={family}
              fontWeight={weight}
              fontSize={fontSize}
            >
              {tok}
            </text>
          );
        })}
      </g>
    );
  }

  const isDINRegular = fontStyle === 'din' || fontStyle === 'pt';
  const letterSpacing =
    options?.letterSpacing ??
    (fontStyle === 'pt'
      ? '0.065em'
      : fontStyle === 'fe'
      ? '0.045em'
      : fontStyle === 'uk'
      ? '0.045em'
      : fontStyle === 'din'
      ? '0.055em'
      : '0.04em');
  const wordSpacing =
    fontStyle === 'pt'
      ? '-0.03em'
      : fontStyle === 'uk'
      ? '0.08em'
      : fontStyle === 'din' || fontStyle === 'fe'
      ? '0.03em'
      : undefined;

  const scaleX = options?.scaleX ?? 1;
  const textNode = (
    <text
      key={scaleX === 1 ? key : undefined}
      x={x}
      y={y + fontSize * CAP_CENTER_SHIFT[fontStyle]}
      textAnchor={options?.textAnchor ?? 'middle'}
      dominantBaseline="alphabetic"
      fill={color}
      stroke={isDINRegular ? color : undefined}
      strokeWidth={isDINRegular ? fontSize * 0.028 : undefined}
      strokeLinejoin={isDINRegular ? 'round' : undefined}
      fontFamily={family}
      fontWeight={weight}
      fontSize={fontSize}
      letterSpacing={letterSpacing}
      wordSpacing={wordSpacing}
      style={{
        whiteSpace: 'pre',
        direction: 'ltr',
        unicodeBidi: fontStyle === 'arabic' ? 'isolate' : undefined,
        paintOrder: isDINRegular ? 'stroke fill' : undefined,
      }}
    >
      {text}
    </text>
  );
  if (scaleX !== 1) {
    return (
      <g key={key} transform={`translate(${x}, ${y}) scale(${scaleX}, 1) translate(${-x}, ${-y})`}>
        {textNode}
      </g>
    );
  }
  return textNode;
}

export default function LicensePlateTemplate({
  template,
  sideLabel,
  countryCode,
  revealed = false,
  revealedCountryId,
  sampleFormat,
  maxWidthMm = 520,
  mxVariant = 0,
}: LicensePlateTemplateProps) {
  const uidRaw = useId().replace(/:/g, '');
  const uid = `${countryCode ?? 'x'}-${sideLabel.toLowerCase()}-${mxVariant}-${uidRaw}`;
  const clipId = `plate-clip-${uid}`;
  const hatchId = `plate-hatch-${uid}`;
  const darkHatchId = `plate-dark-hatch-${uid}`;
  const gradId = `plate-grad-${uid}`;
  const holoGradId = `plate-holo-${uid}`;

  const vw = template.widthMm;
  const vh = template.heightMm;
  const radius = template.radius ?? 6;
  const borderStroke = Math.max(2, (template.borderWeight ?? 1) * 2.5);
  const fontStyle: PlateFontStyle = template.fontStyle ?? 'din';

  const leftW = template.leftBand ? (vw * template.leftBand.widthPct) / 100 : 0;
  const holoW = template.hologramStrip ? (vw * template.hologramStrip.widthPct) / 100 : 0;
  const rightW = template.rightBand ? (vw * template.rightBand.widthPct) / 100 : 0;
  const topBarH = template.headerBar ? (vh * template.headerBar.heightPct) / 100 : 0;
  const bottomBarH = template.bottomBar ? (vh * template.bottomBar.heightPct) / 100 : 0;

  const contentX = leftW + holoW + 8;
  const contentW = vw - leftW - holoW - rightW - 16;
  const contentY = topBarH + 3;
  const contentH = vh - topBarH - bottomBarH - 6;

  const maxDisplayW = 360;
  const maxDisplayH = 118;
  // Universal physical millimeter scale so every country matches true real-world proportions
  // (e.g. US 305×152 looks boxy next to EU 520×110; CH 300×80 front is visibly smaller than 500×110 rear).
  const refMaxWidthMm = Math.max(520, maxWidthMm);
  const universalScale = Math.min(maxDisplayW / refMaxWidthMm, maxDisplayH / 170);
  const renderedWidthPx = Math.round(vw * universalScale);
  const widthPct = Math.min(100, (vw / refMaxWidthMm) * 100);
  const useLightHatch = template.bg.toLowerCase().startsWith('#1') || template.bg.toLowerCase().startsWith('#0');

  // Derived from real stamped cap-heights (~70% of plate height, ~11–13 mm white gap inside border).
  // GL-Nummernschild has a 0.60 em cap-height (vs 0.70 em for D-DIN), so FE scales up slightly to match.
  const heightScaleSingle =
    fontStyle === 'na'
      ? 0.96
      : fontStyle === 'arabic'
      ? 0.9
      : fontStyle === 'persian'
      ? 0.96
      : fontStyle === 'korean'
      ? 0.9
      : fontStyle === 'fe'
      ? 1.16
      : fontStyle === 'uk'
      ? 1.06
      : fontStyle === 'pt'
      ? 1.06
      : 1.05;

  // Keep exact same rendered text geometry before & after reveal so plates never jump.
  const linesToRender: string[] | null =
    revealed && template.revealedDisplayLines?.length
      ? template.revealedDisplayLines
      : template.displayLines && template.displayLines.length > 0
      ? template.displayLines
      : sampleFormat && !sampleFormat.includes('/')
      ? [sampleFormat]
      : null;

  // Precompute mathematically centered split-badge layout when inlineBadges/stackedStamp + splitDisplay are present
  const splitLayout = (() => {
    if (!template.splitDisplay) return null;
    const isDividerSplit = Boolean(template.verticalDividerPct && !template.inlineBadges?.length && !template.stackedStamp);
    const leftText = template.splitDisplay.left;
    const rightText = template.splitDisplay.right;
    const scaleX = template.charScaleX ?? 1;
    const clPadFactor = countryCode === 'CL' ? 1.12 : 1;
    const leftUnits = Math.max(estimateLineUnits(leftText.replace(/\s+/g, ''), fontStyle) * scaleX * clPadFactor, 0.72);
    const rightUnits = Math.max(estimateLineUnits(rightText.replace(/\s+/g, ''), fontStyle) * scaleX * clPadFactor, 0.85);
    const gap = isDividerSplit ? 14 : Math.max(13, (template.splitDisplay.gapMm ?? 22) * 0.82);

    if (isDividerSplit && template.verticalDividerPct) {
      const divX = (vw * template.verticalDividerPct) / 100;
      const leftZoneX = contentX;
      const leftZoneW = Math.max(24, divX - contentX - 10);
      const rightZoneX = divX + 6;
      const rightZoneW = Math.max(24, vw - rightW - 10 - rightZoneX);
      const fs = Math.min(contentH * heightScaleSingle * 0.95, leftZoneW / leftUnits, rightZoneW / rightUnits, 120);
      return {
        mode: 'divider' as const,
        fontSize: fs,
        leftX: leftZoneX + leftZoneW / 2,
        rightX: rightZoneX + rightZoneW / 2,
        leftAnchor: 'middle' as const,
        rightAnchor: 'middle' as const,
        badgeX: divX,
      };
    }

    const totalArea = contentW;
    const availForText = Math.max(40, totalArea - gap * 2 - 8);
    const fs = Math.min(contentH * heightScaleSingle, availForText / (leftUnits + rightUnits), 130);
    if (countryCode === 'FJ') {
      // Exact symmetric textAnchor="middle" placement (avoids Chromium end-anchor + letterSpacing drift).
      const badgeX = vw * 0.43;
      return {
        mode: 'inline' as const,
        fontSize: Math.min(fs, 88),
        leftX: vw * 0.255,
        rightX: vw * 0.675,
        leftAnchor: 'middle' as const,
        rightAnchor: 'middle' as const,
        badgeX,
      };
    }
    const leftWidth = leftUnits * fs;
    const rightWidth = rightUnits * fs;
    const groupWidth = leftWidth + gap * 2 + rightWidth;
    const groupStart = contentX + (totalArea - groupWidth) / 2;
    const badgeX = groupStart + leftWidth + gap;
    return {
      mode: 'inline' as const,
      fontSize: fs,
      leftX: badgeX - gap,
      rightX: badgeX + gap,
      leftAnchor: 'end' as const,
      rightAnchor: 'start' as const,
      badgeX,
    };
  })();

  return (
    <div className="flex flex-col items-center gap-1.5 min-w-0 w-full flex-1 max-w-[360px]">
      <div className="flex items-center justify-between w-full px-0.5">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f1f5f9]">
          {sideLabel}
        </span>
        <span className="font-mono text-[10px] text-[#dce2e8] tabular-nums">
          {template.widthMm}×{template.heightMm} mm
        </span>
      </div>

      <div className="flex items-center justify-center w-full h-[112px] sm:h-[126px] min-w-0">
        <svg
          viewBox={`0 0 ${vw} ${vh}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={`${sideLabel} license plate template (${template.widthMm} by ${template.heightMm} mm)${revealed && revealedCountryId ? `, ${revealedCountryId}` : ', country identifier masked'}`}
          className="block h-auto max-h-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.2)]"
          style={{ width: `${widthPct}%`, maxWidth: `${renderedWidthPx}px` }}
        >
          <defs>
            <clipPath id={clipId}>
              <rect x={0} y={0} width={vw} height={vh} rx={radius} />
            </clipPath>
            <pattern id={hatchId} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width={8} height={8} fill="rgba(255,255,255,0.14)" />
              <line x1={0} y1={0} x2={0} y2={8} stroke="rgba(255,255,255,0.58)" strokeWidth={2.2} />
            </pattern>
            <pattern id={darkHatchId} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width={8} height={8} fill="rgba(0,0,0,0.06)" />
              <line x1={0} y1={0} x2={0} y2={8} stroke="rgba(0,0,0,0.32)" strokeWidth={2.2} />
            </pattern>
            {template.bgBottom && (
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={template.bg} />
                <stop offset="100%" stopColor={template.bgBottom} />
              </linearGradient>
            )}
            {template.hologramStrip && (
              <linearGradient id={holoGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#d1d5db" />
                <stop offset="22%" stopColor="#9ca3af" />
                <stop offset="48%" stopColor="#e5e7eb" />
                <stop offset="75%" stopColor="#94a3b8" />
                <stop offset="100%" stopColor="#cbd5e1" />
              </linearGradient>
            )}
          </defs>

          <g clipPath={`url(#${clipId})`}>
            {/* Base fill */}
            <rect
              x={0}
              y={0}
              width={vw}
              height={vh}
              fill={template.bgBottom ? `url(#${gradId})` : template.bg}
            />

            {/* Optional rotating Mexican state background art */}
            {template.mxStateTheme && renderMexicoBackground(vw, vh, mxVariant, uid)}

            {/* Optional background map watermark (e.g. Nigeria) */}
            {template.watermark === 'nigeria-map' && renderNigeriaMapWatermark(vw, vh, revealed)}

            {/* Header bar */}
            {template.headerBar && (
              <g>
                {template.headerBar.tribandColor ? null : template.headerBar.color !== 'transparent' ? (
                  <rect x={0} y={0} width={vw} height={topBarH} fill={template.headerBar.color} />
                ) : null}
                {template.headerBar.hasMaskedLabel && (
                  revealed && countryCode && REVEALED_HEADER_LABELS[countryCode] ? (
                    countryCode === 'EG' ? (
                      <g>
                        <text
                          x={vw * 0.25}
                          y={topBarH * 0.55}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill={template.headerBar.inkColor ?? '#102530'}
                          fontFamily="'PlateDINCondensed', 'Roboto Condensed', sans-serif"
                          fontWeight={800}
                          fontSize={Math.min(topBarH * 0.62, 26)}
                          letterSpacing="0.06em"
                        >
                          EGYPT
                        </text>
                        <text
                          x={vw * 0.75}
                          y={topBarH * 0.52}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill={template.headerBar.inkColor ?? '#102530'}
                          fontFamily="'Noto Sans Arabic', 'Vazirmatn', sans-serif"
                          fontWeight={800}
                          fontSize={Math.min(topBarH * 0.68, 28)}
                        >
                          مصر
                        </text>
                      </g>
                    ) : template.headerBar.hasSubLabel && REVEALED_HEADER_SUBLABELS[countryCode] ? (
                      <g>
                        <text
                          x={vw / 2 + (template.headerBar.emblemSide === 'left' ? 14 : 0)}
                          y={topBarH * 0.48}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill={template.headerBar.inkColor ?? '#008751'}
                          fontFamily="'PlateDINCondensed', 'Roboto Condensed', sans-serif"
                          fontWeight={800}
                          fontSize={topBarH * 0.56}
                          letterSpacing="0.06em"
                        >
                          {REVEALED_HEADER_LABELS[countryCode]}
                        </text>
                        <text
                          x={vw / 2 + (template.headerBar.emblemSide === 'left' ? 14 : 0)}
                          y={topBarH * 0.84}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill={template.headerBar.inkColor ?? '#008751'}
                          fontFamily="'PlateDINCondensed', 'Roboto Condensed', sans-serif"
                          fontWeight={700}
                          fontSize={topBarH * 0.26}
                          letterSpacing="0.05em"
                        >
                          {REVEALED_HEADER_SUBLABELS[countryCode]}
                        </text>
                      </g>
                    ) : (
                      <text
                        x={countryCode === 'IE' ? leftW + (vw - leftW) / 2 : vw / 2}
                        y={countryCode === 'MX' ? topBarH * 0.68 : topBarH * 0.56}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={template.headerBar.inkColor ?? '#ffffff'}
                        fontFamily="'PlateDINCondensed', 'Noto Sans Arabic', sans-serif"
                        fontWeight={800}
                        fontSize={
                          countryCode === 'PE'
                            ? Math.min(topBarH * 0.66, 20)
                            : countryCode === 'EC'
                            ? Math.min(topBarH * 0.78, 28)
                            : countryCode === 'FJ'
                            ? Math.min(topBarH * 0.92, 28)
                            : countryCode === 'AR'
                            ? Math.min(topBarH * 0.56, 15.5)
                            : Math.min(topBarH * 0.62, 16)
                        }
                        letterSpacing={countryCode === 'FJ' ? '0.16em' : countryCode === 'AR' ? '0.06em' : '0.08em'}
                      >
                        {REVEALED_HEADER_LABELS[countryCode]}
                      </text>
                    )
                  ) : countryCode === 'EG' ? (
                    <g>
                      <rect
                        x={vw * 0.08}
                        y={topBarH * 0.25}
                        width={vw * 0.34}
                        height={topBarH * 0.5}
                        rx={3}
                        fill={`url(#${darkHatchId})`}
                        stroke={template.headerBar.inkColor ?? '#102530'}
                        strokeOpacity={0.5}
                        strokeWidth={1.1}
                      />
                      <rect
                        x={vw * 0.58}
                        y={topBarH * 0.25}
                        width={vw * 0.34}
                        height={topBarH * 0.5}
                        rx={3}
                        fill={`url(#${darkHatchId})`}
                        stroke={template.headerBar.inkColor ?? '#102530'}
                        strokeOpacity={0.5}
                        strokeWidth={1.1}
                      />
                    </g>
                  ) : template.headerBar.hasSubLabel ? (
                    <g>
                      <rect
                        x={vw * 0.3}
                        y={topBarH * 0.16}
                        width={vw * 0.44}
                        height={topBarH * 0.42}
                        rx={3}
                        fill={`url(#${darkHatchId})`}
                        stroke={template.headerBar.inkColor ?? '#008751'}
                        strokeOpacity={0.55}
                        strokeWidth={1.1}
                      />
                      <rect
                        x={vw * 0.25}
                        y={topBarH * 0.68}
                        width={vw * 0.54}
                        height={topBarH * 0.22}
                        rx={2}
                        fill={`url(#${darkHatchId})`}
                        stroke={template.headerBar.inkColor ?? '#008751'}
                        strokeOpacity={0.45}
                        strokeWidth={0.9}
                      />
                    </g>
                  ) : (
                    <rect
                      x={countryCode === 'IE' ? leftW + (vw - leftW) * 0.24 : countryCode === 'PE' ? vw * 0.35 : vw * 0.28}
                      y={topBarH * 0.25}
                      width={countryCode === 'IE' ? (vw - leftW) * 0.52 : countryCode === 'PE' ? vw * 0.3 : vw * 0.44}
                      height={topBarH * 0.5}
                      rx={3}
                      fill={template.headerBar.inkColor === '#ffffff' ? `url(#${hatchId})` : `url(#${darkHatchId})`}
                      stroke={template.headerBar.inkColor ?? '#ffffff'}
                      strokeOpacity={0.5}
                      strokeWidth={1.1}
                    />
                  )
                )}
                {(template.headerBar.emblemSide === 'left' || template.headerBar.emblemSide === 'both') && (() => {
                  const isPE = countryCode === 'PE';
                  const fx = isPE ? 14 : 12;
                  const fw = isPE ? 32 : Math.max(20, vw * 0.068);
                  const fh = isPE ? 20 : topBarH * (countryCode === 'NG' ? 0.52 : 0.6);
                  const fy = isPE ? (topBarH - fh) / 2 + 2 : countryCode === 'NG' ? topBarH * 0.24 : topBarH * 0.2;
                  return revealed && countryCode && ['BR', 'AR', 'UY'].includes(countryCode) ? (
                    renderMercosurEmblem(12, topBarH * 0.12, Math.max(28, vw * 0.095), topBarH * 0.76, countryCode)
                  ) : revealed && countryCode ? (
                    renderRevealedFlag(countryCode, fx, fy, fw, fh, `${uid}-hl`)
                  ) : (
                    <rect
                      x={fx}
                      y={fy}
                      width={fw}
                      height={fh}
                      rx={2}
                      fill={template.headerBar.inkColor === '#ffffff' ? `url(#${hatchId})` : `url(#${darkHatchId})`}
                      stroke={template.headerBar.inkColor ?? '#ffffff'}
                      strokeOpacity={0.62}
                      strokeWidth={1.1}
                    />
                  );
                })()}
                {(template.headerBar.emblemSide === 'right' || template.headerBar.emblemSide === 'both') && (
                  countryCode === 'PE' ? (
                    <g>
                      <rect
                        x={vw - 38}
                        y={(topBarH - 18) / 2 + 2}
                        width={24}
                        height={18}
                        rx={2}
                        fill="#cbd5e1"
                        stroke="#64748b"
                        strokeWidth={1}
                      />
                      <rect
                        x={vw - 36}
                        y={(topBarH - 18) / 2 + 4}
                        width={20}
                        height={6.5}
                        fill="#38bdf8"
                        fillOpacity={0.58}
                      />
                      <rect
                        x={vw - 36}
                        y={(topBarH - 18) / 2 + 12}
                        width={20}
                        height={4}
                        fill="#a78bfa"
                        fillOpacity={0.35}
                      />
                    </g>
                  ) : revealed && countryCode ? (
                    renderRevealedFlag(
                      countryCode,
                      vw - Math.max(26, vw * 0.095),
                      topBarH * 0.2,
                      Math.max(18, vw * 0.062),
                      topBarH * 0.6,
                      `${uid}-hr`,
                    )
                  ) : (
                    <rect
                      x={vw - Math.max(26, vw * 0.095)}
                      y={topBarH * 0.22}
                      width={Math.max(18, vw * 0.062)}
                      height={topBarH * 0.56}
                      rx={2}
                      fill={template.headerBar.inkColor === '#ffffff' ? `url(#${hatchId})` : `url(#${darkHatchId})`}
                      stroke={template.headerBar.inkColor ?? '#ffffff'}
                      strokeOpacity={0.62}
                      strokeWidth={1.1}
                    />
                  )
                )}
              </g>
            )}

            {/* Bottom bar */}
            {template.bottomBar && (
              <g>
                {template.bottomBar.tribandColor ? null : template.bottomBar.color !== 'transparent' ? (
                  <rect x={0} y={vh - bottomBarH} width={vw} height={bottomBarH} fill={template.bottomBar.color} />
                ) : null}
                {template.bottomBar.hasMaskedLabel && (
                  revealed && countryCode && REVEALED_BOTTOM_LABELS[countryCode] ? (
                    countryCode === 'AD' ? (
                      <text
                        x={leftW + (vw - leftW) / 2}
                        y={vh * 0.855}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={template.bottomBar.inkColor ?? '#0055a4'}
                        fontFamily="'PlateDINCondensed', 'Roboto Condensed', sans-serif"
                        fontWeight={800}
                        fontSize={Math.min(bottomBarH * 0.86, 20)}
                        textLength={(vw - leftW) * 0.8}
                        lengthAdjust="spacingAndGlyphs"
                      >
                        {REVEALED_BOTTOM_LABELS[countryCode]}
                      </text>
                    ) : (
                      <text
                        x={vw / 2}
                        y={vh - bottomBarH / 2 + 0.6}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={template.bottomBar.inkColor ?? '#1f2937'}
                        fontFamily="'PlateDINCondensed', 'Roboto Condensed', sans-serif"
                        fontWeight={800}
                        fontSize={countryCode === 'CL' ? Math.min(bottomBarH * 0.88, 22) : countryCode === 'CO' ? Math.min(bottomBarH * 0.82, 23) : countryCode === 'NG' ? Math.min(bottomBarH * 0.56, 11) : Math.min(bottomBarH * 0.68, 12)}
                        letterSpacing="0.08em"
                      >
                        {REVEALED_BOTTOM_LABELS[countryCode]}
                      </text>
                    )
                  ) : (
                    <rect
                      x={countryCode === 'AD' ? leftW + (vw - leftW) * 0.1 : countryCode === 'NG' ? vw * 0.18 : vw * 0.3}
                      y={countryCode === 'AD' ? vh * 0.775 : vh - bottomBarH + bottomBarH * 0.25}
                      width={countryCode === 'AD' ? (vw - leftW) * 0.8 : countryCode === 'NG' ? vw * 0.64 : vw * 0.4}
                      height={countryCode === 'AD' ? bottomBarH * 0.62 : bottomBarH * 0.5}
                      rx={2.5}
                      fill={template.bottomBar.inkColor === '#ffffff' ? `url(#${hatchId})` : `url(#${darkHatchId})`}
                      stroke={template.bottomBar.inkColor ?? '#333333'}
                      strokeOpacity={0.42}
                      strokeWidth={1}
                    />
                  )
                )}
              </g>
            )}

            {/* Left & Right side bands */}
            {template.leftBand && renderSideBand(template.leftBand, 0, leftW, vh, hatchId, darkHatchId, revealed, revealedCountryId, countryCode, `${uid}-lb`)}
            {/* Austria red-white-red tribands run OVER the blue EU left band */}
            {template.headerBar?.tribandColor && (() => {
              const stripeH = (template.headerBar.tribandHeightMm ?? 8.4) / 3;
              const margin = template.headerBar.tribandMarginMm ?? 0;
              return (
                <g pointerEvents="none">
                  <rect x={0} y={margin} width={vw} height={stripeH} fill={template.headerBar.tribandColor} />
                  <rect x={0} y={margin + stripeH} width={vw} height={stripeH} fill="#ffffff" />
                  <rect x={0} y={margin + stripeH * 2} width={vw} height={stripeH} fill={template.headerBar.tribandColor} />
                </g>
              );
            })()}
            {template.bottomBar?.tribandColor && (() => {
              const stripeH = (template.bottomBar.tribandHeightMm ?? 8.4) / 3;
              const margin = template.bottomBar.tribandMarginMm ?? 0;
              const totalH = stripeH * 3;
              return (
                <g pointerEvents="none">
                  <rect x={0} y={vh - margin - totalH} width={vw} height={stripeH} fill={template.bottomBar.tribandColor} />
                  <rect x={0} y={vh - margin - stripeH * 2} width={vw} height={stripeH} fill="#ffffff" />
                  <rect x={0} y={vh - margin - stripeH} width={vw} height={stripeH} fill={template.bottomBar.tribandColor} />
                </g>
              );
            })()}
            {/* Optional bottom-left country ID badge (e.g. Brazil 'BR') */}
            {template.cornerBottomLeftId && (
              revealed ? (
                <text
                  x={11}
                  y={vh - 6}
                  textAnchor="start"
                  dominantBaseline="alphabetic"
                  fill={template.ink}
                  fontFamily="'PlateDINCondensed', 'Roboto Condensed', sans-serif"
                  fontWeight={800}
                  fontSize={13.5}
                  letterSpacing="0.04em"
                >
                  {template.cornerBottomLeftId}
                </text>
              ) : (
                <rect
                  x={10}
                  y={vh - 17}
                  width={20}
                  height={11}
                  rx={2}
                  fill={`url(#${darkHatchId})`}
                  stroke={template.ink}
                  strokeOpacity={0.5}
                  strokeWidth={1}
                />
              )
            )}
            {template.hologramStrip && (
              <g pointerEvents="none">
                <rect x={leftW} y={0} width={holoW} height={vh} fill={`url(#${holoGradId})`} />
                <line x1={leftW} y1={0} x2={leftW} y2={vh} stroke="#64748b" strokeWidth={0.7} strokeOpacity={0.6} />
                <line x1={leftW + holoW} y1={0} x2={leftW + holoW} y2={vh} stroke="#64748b" strokeWidth={0.7} strokeOpacity={0.6} />
                {[0.2, 0.4, 0.6, 0.8].map((t) => (
                  <circle key={t} cx={leftW + holoW / 2} cy={vh * t} r={holoW * 0.24} fill="none" stroke="#f8fafc" strokeWidth={0.8} strokeOpacity={0.65} />
                ))}
              </g>
            )}
            {template.rightBand && renderSideBand(template.rightBand, vw - rightW, rightW, vh, hatchId, darkHatchId, revealed, revealedCountryId, countryCode, `${uid}-rb`)}

            {/* Optional row divider line (drawn BEFORE centerStrip so Saudi strip stays unbroken vertically!) */}
            {template.rowDivider && (
              <line
                x1={leftW}
                y1={contentY + contentH / 2}
                x2={vw - rightW}
                y2={contentY + contentH / 2}
                stroke={template.ink}
                strokeWidth={2.2}
                strokeOpacity={0.78}
              />
            )}

            {/* Optional center strip (e.g. Saudi Arabia long plate white KSA column) */}
            {template.centerStrip && (() => {
              const stripW = (vw * template.centerStrip.widthPct) / 100;
              const sx = (vw - stripW) / 2;
              const scx = vw / 2;
              return (
                <g>
                  <rect x={sx} y={topBarH} width={stripW} height={vh - topBarH - bottomBarH} fill={template.centerStrip.color} />
                  <line x1={sx} y1={topBarH} x2={sx} y2={vh - bottomBarH} stroke={template.ink} strokeWidth={2.2} strokeOpacity={0.85} />
                  <line x1={sx + stripW} y1={topBarH} x2={sx + stripW} y2={vh - bottomBarH} stroke={template.ink} strokeWidth={2.2} strokeOpacity={0.85} />
                  {template.centerStrip.hasMaskedEmblem && (
                    revealed ? (
                      <g>
                        {renderSaudiCoatOfArms(scx, contentY + contentH * 0.27, Math.min(stripW * 0.56, 28), template.centerStrip.inkColor ?? '#141414')}
                        {template.centerStrip.revealedLabel && (
                          <text
                            x={scx}
                            y={contentY + contentH * 0.6}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fill={template.centerStrip.inkColor ?? '#141414'}
                            fontFamily="'PlateDINCondensed', 'Roboto Condensed', sans-serif"
                            fontWeight={800}
                            fontSize={Math.min(stripW * 0.38, 18)}
                            letterSpacing="0.06em"
                          >
                            {template.centerStrip.revealedLabel}
                          </text>
                        )}
                      </g>
                    ) : (
                      <g>
                        <rect
                          x={sx + stripW * 0.22}
                          y={contentY + contentH * 0.14}
                          width={stripW * 0.56}
                          height={contentH * 0.25}
                          rx={2}
                          fill={`url(#${darkHatchId})`}
                          stroke={template.ink}
                          strokeOpacity={0.48}
                          strokeWidth={1}
                        />
                        <rect
                          x={sx + stripW * 0.18}
                          y={contentY + contentH * 0.49}
                          width={stripW * 0.64}
                          height={contentH * 0.2}
                          rx={2}
                          fill={`url(#${darkHatchId})`}
                          stroke={template.ink}
                          strokeOpacity={0.48}
                          strokeWidth={1}
                        />
                      </g>
                    )
                  )}
                  <circle cx={scx} cy={contentY + contentH * 0.83} r={Math.min(stripW * 0.135, 6.2)} fill="none" stroke={template.ink} strokeWidth={1.4} strokeOpacity={0.72} />
                </g>
              );
            })()}

            {/* Optional vertical divider line(s) */}
            {template.verticalDividerPct && (
              <line
                x1={(vw * template.verticalDividerPct) / 100}
                y1={topBarH}
                x2={(vw * template.verticalDividerPct) / 100}
                y2={vh - bottomBarH}
                stroke={template.ink}
                strokeWidth={2.5}
                strokeOpacity={0.85}
              />
            )}
            {template.verticalDividersPct?.map((pct) => (
              <line
                key={pct}
                x1={(vw * pct) / 100}
                y1={topBarH}
                x2={(vw * pct) / 100}
                y2={vh - bottomBarH}
                stroke={template.ink}
                strokeWidth={2.5}
                strokeOpacity={0.85}
              />
            ))}

            {/* Corner masked flag/sticker placeholder */}
            {template.cornerFlagPlaceholder && (() => {
              const isRusBox = countryCode === 'RU' && template.cornerFlagPlaceholder === 'bottom-right';
              const isGhBadge = countryCode === 'GH' && template.cornerFlagPlaceholder === 'top-right';
              const flagW = countryCode === 'US' ? 21 : isRusBox ? 32 : isGhBadge ? 28 : 26;
              const flagH = countryCode === 'US' ? 13 : isRusBox ? 20 : isGhBadge ? 18 : 17;
              const rusTextW = 48;
              const rusGap = 7;
              const boxLeft = (vw * (template.verticalDividerPct ?? 76)) / 100;
              const boxCx = (boxLeft + (vw - rightW)) / 2;
              const rusPairLeft = boxCx - (rusTextW + rusGap + flagW) / 2;
              const fx =
                template.cornerFlagPlaceholder === 'top-left'
                  ? Math.max(12, leftW + 8)
                  : isRusBox
                  ? rusPairLeft + rusTextW + rusGap
                  : vw - rightW - (flagW + (isGhBadge ? 12 : 10));
              const fy =
                template.cornerFlagPlaceholder === 'bottom-right'
                  ? vh - bottomBarH - (flagH + (isRusBox ? 9 : 8))
                  : topBarH + (isGhBadge ? 8 : 5);
              const rusFontSize = flagH / 0.72; // matches flag height flush top-to-bottom
              return (
                <g>
                  {isRusBox && (
                    revealed && revealedCountryId ? (
                      <text
                        x={rusPairLeft + rusTextW / 2}
                        y={fy + flagH}
                        textAnchor="middle"
                        dominantBaseline="alphabetic"
                        fill={template.ink}
                        fontFamily="'Roboto Condensed', sans-serif"
                        fontWeight={800}
                        fontSize={rusFontSize}
                        letterSpacing="0.02em"
                      >
                        {revealedCountryId}
                      </text>
                    ) : (
                      <rect
                        x={rusPairLeft}
                        y={fy}
                        width={rusTextW}
                        height={flagH}
                        rx={2}
                        fill={`url(#${darkHatchId})`}
                        stroke={template.ink}
                        strokeOpacity={0.5}
                        strokeWidth={1.1}
                      />
                    )
                  )}
                  {revealed && countryCode && ['RU', 'BY', 'KZ', 'GH', 'US'].includes(countryCode) ? (
                    renderRevealedFlag(countryCode, fx, fy, flagW, flagH, `${uid}-cf`)
                  ) : (
                    <rect
                      x={fx}
                      y={fy}
                      width={flagW}
                      height={flagH}
                      rx={2.5}
                      fill={useLightHatch ? `url(#${hatchId})` : `url(#${darkHatchId})`}
                      stroke={template.ink}
                      strokeOpacity={0.55}
                      strokeWidth={1.3}
                    />
                  )}
                  {isGhBadge && (
                    revealed && revealedCountryId ? (
                      <text
                        x={fx + flagW / 2}
                        y={fy + flagH + 17}
                        textAnchor="middle"
                        dominantBaseline="alphabetic"
                        fill={template.ink}
                        fontFamily="'PlateDINCondensed', 'Roboto Condensed', sans-serif"
                        fontWeight={700}
                        fontSize={18}
                        letterSpacing="0.03em"
                      >
                        {revealedCountryId}
                      </text>
                    ) : (
                      <rect
                        x={fx + 2}
                        y={fy + flagH + 4}
                        width={flagW - 4}
                        height={13}
                        rx={2}
                        fill={`url(#${darkHatchId})`}
                        stroke={template.ink}
                        strokeOpacity={0.5}
                        strokeWidth={1}
                      />
                    )
                  )}
                </g>
              );
            })()}

            {/* Optional label above right box (e.g. Iran 'ایران') */}
            {template.rightBoxHeaderLabel && template.verticalDividerPct && (
              <text
                x={((vw * template.verticalDividerPct) / 100 + (vw - rightW)) / 2}
                y={contentY + contentH * 0.16}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={template.ink}
                fontFamily="'Vazirmatn', 'Noto Sans Arabic', sans-serif"
                fontWeight={800}
                fontSize={17}
              >
                {template.rightBoxHeaderLabel}
              </text>
            )}

            {/* Optional vertical-boxed right region code (e.g. Russia / Kazakhstan / Iran) */}
            {template.rightBoxCode && (() => {
              const isRusBox = countryCode === 'RU' && template.cornerFlagPlaceholder === 'bottom-right';
              const isKzBox = countryCode === 'KZ';
              const boxCx = ((vw * (template.verticalDividerPct ?? 78)) / 100 + (vw - rightW)) / 2;
              const boxFs = isRusBox
                ? Math.min(contentH * 0.72, 74)
                : isKzBox
                ? Math.min(contentH * 0.9, 92)
                : Math.min(contentH * 0.62, 62);
              const boxCy = isRusBox
                ? contentY + contentH * 0.36
                : template.rightBoxHeaderLabel
                ? contentY + contentH * 0.6
                : contentY + contentH * 0.5;
              return (
                <text
                  x={boxCx}
                  y={boxCy + boxFs * CAP_CENTER_SHIFT[fontStyle]}
                  textAnchor="middle"
                  dominantBaseline="alphabetic"
                  fill={template.ink}
                  fontFamily={FONT_FAMILY_MAP[fontStyle]}
                  fontWeight={FONT_WEIGHT_MAP[fontStyle]}
                  fontSize={boxFs}
                >
                  {template.rightBoxCode}
                </text>
              );
            })()}

            {/* Inline masked seal/shield/sticker badges (centered with splitDisplay when present) */}
            {template.inlineBadges?.map((badge, idx) => {
              const bx =
                template.inlineBadges!.length === 1 && splitLayout?.mode === 'inline'
                  ? splitLayout.badgeX
                  : (vw * badge.xPct) / 100;
              const by = contentY + contentH / 2;
              const sz = Math.min(vh * (badge.sizeRatio ?? 0.2), countryCode === 'IS' ? 27 : 21);
              const ys = badge.stacked
                ? [by - sz * 0.9, by + sz * 0.9]
                : countryCode === 'DE'
                ? [by + sz * 0.9] // FZV Anlage 4: single front seal sits at the lower position (unten)
                : [by];
              if (countryCode === 'MD') {
                // Moldova: top smaller filled grey circle + bottom larger hollow grey ring (like :).
                return (
                  <g key={idx}>
                    <circle cx={bx} cy={by - 15} r={7.5} fill="#9ca3af" stroke="#64748b" strokeWidth={1.1} />
                    <circle cx={bx} cy={by + 12} r={12.5} fill="none" stroke="#64748b" strokeWidth={2.2} />
                  </g>
                );
              }
              if (countryCode === 'GR') {
                // Greece: 30 mm unpainted embossed circular state seal above the hyphen.
                return (
                  <g key={idx}>
                    <circle cx={bx} cy={by - 20} r={14} fill="none" stroke="#9ca3af" strokeWidth={1.3} strokeDasharray="3 1.5" />
                    <circle cx={bx} cy={by - 20} r={9} fill="none" stroke="#9ca3af" strokeWidth={0.9} />
                    <rect x={bx - 8} y={by - 2.5} width={16} height={5.5} rx={1} fill={template.ink} />
                  </g>
                );
              }
              return (
                <g key={idx}>
                  {ys.map((yPos, j) => {
                    const revealedArt = revealed ? renderRevealedBadgeArt(countryCode, idx, j, bx, yPos, sz, uid) : null;
                    if (revealedArt) return <g key={j}>{revealedArt}</g>;
                    return badge.shape === 'circle' ? (
                      <circle
                        key={j}
                        cx={bx}
                        cy={yPos}
                        r={sz * 0.68}
                        fill={
                          badge.tintColors?.[j]
                            ? badge.tintColors[j]
                            : useLightHatch
                            ? `url(#${hatchId})`
                            : `url(#${darkHatchId})`
                        }
                        fillOpacity={badge.tintColors?.[j] ? 0.38 : 1}
                        stroke={template.ink}
                        strokeOpacity={0.62}
                        strokeWidth={1.5}
                      />
                    ) : badge.shape === 'diamond' ? (
                      <polygon
                        key={j}
                        points={`${bx},${yPos - sz * 0.56} ${bx + sz * 0.44},${yPos} ${bx},${yPos + sz * 0.56} ${bx - sz * 0.44},${yPos}`}
                        fill={template.ink}
                      />
                    ) : badge.shape === 'shield' ? (
                      <path
                        key={j}
                        d={`M ${bx - sz * 0.64} ${yPos - sz * 0.76} h ${sz * 1.28} v ${sz * 0.8} q 0 ${sz * 0.58} ${-sz * 0.64} ${sz * 0.84} q ${-sz * 0.64} ${-sz * 0.26} ${-sz * 0.64} ${-sz * 0.84} Z`}
                        fill={useLightHatch ? `url(#${hatchId})` : `url(#${darkHatchId})`}
                        stroke={template.ink}
                        strokeOpacity={0.6}
                        strokeWidth={1.5}
                      />
                    ) : (
                      <g key={j}>
                        <rect
                          x={bx - sz * 0.62}
                          y={yPos - sz * 0.66}
                          width={sz * 1.24}
                          height={sz * 1.32}
                          rx={2.5}
                          fill={
                            revealed && badge.revealedFill
                              ? badge.revealedFill
                              : badge.tintColors?.[j]
                              ? badge.tintColors[j]
                              : useLightHatch
                              ? `url(#${hatchId})`
                              : `url(#${darkHatchId})`
                          }
                          fillOpacity={revealed && badge.revealedFill ? 1 : badge.tintColors?.[j] ? 0.38 : 1}
                          stroke={revealed && badge.revealedStroke ? badge.revealedStroke : template.ink}
                          strokeOpacity={revealed && badge.revealedStroke ? 0.9 : 0.58}
                          strokeWidth={1.4}
                        />
                        {revealed && badge.revealedLabel && (
                          <text
                            x={bx}
                            y={yPos + sz * 0.04}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fill={badge.revealedTextColor ?? '#ffffff'}
                            fontFamily={
                              /[\u0600-\u06FF]/.test(badge.revealedLabel)
                                ? "'Noto Sans Arabic', 'Vazirmatn', sans-serif"
                                : "'Roboto Condensed', 'PlateDINCondensed', sans-serif"
                            }
                            fontWeight={800}
                            fontSize={/[\u0600-\u06FF]/.test(badge.revealedLabel) ? sz * 0.88 : sz * 0.64}
                          >
                            {badge.revealedLabel}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}

            {/* Optional stacked 2-row date stamp (e.g. Cyprus 06 / 13 aligned to bottom baseline) */}
            {template.stackedStamp && splitLayout?.mode === 'inline' && (() => {
              const bx = splitLayout.badgeX;
              const fs = Math.min(contentH * 0.21, 21);
              const baseBottom = contentY + contentH * 0.5 + splitLayout.fontSize * CAP_CENTER_SHIFT[fontStyle];
              return (
                <g pointerEvents="none">
                  <text
                    x={bx}
                    y={baseBottom - fs * 1.15}
                    textAnchor="middle"
                    dominantBaseline="alphabetic"
                    fill={template.ink}
                    fontFamily={FONT_FAMILY_MAP[fontStyle]}
                    fontWeight={FONT_WEIGHT_MAP[fontStyle]}
                    fontSize={fs}
                  >
                    {template.stackedStamp.top}
                  </text>
                  <text
                    x={bx}
                    y={baseBottom - fs * 0.08}
                    textAnchor="middle"
                    dominantBaseline="alphabetic"
                    fill={template.ink}
                    fontFamily={FONT_FAMILY_MAP[fontStyle]}
                    fontWeight={FONT_WEIGHT_MAP[fontStyle]}
                    fontSize={fs}
                  >
                    {template.stackedStamp.bottom}
                  </text>
                </g>
              );
            })()}

            {/* Authentic Registration Typography (dummy non-identifying chars) */}
            {template.quadDisplay && template.verticalDividerPct && !template.centerStrip ? (() => {
              const divX = (vw * template.verticalDividerPct) / 100;
              const lCx = (leftW + divX) / 2;
              const rCx = (divX + (vw - rightW)) / 2;
              const topY = contentY + contentH * 0.25;
              const botY = contentY + contentH * 0.75;
              const qFs = Math.min(contentH * 0.44, 46);
              const qd = revealed && template.revealedQuadDisplay ? template.revealedQuadDisplay : template.quadDisplay;
              return (
                <g>
                  {renderDisplayLine(qd.topLeft, fontStyle, lCx, topY, qFs, template.ink, 'ql-t')}
                  {renderDisplayLine(qd.topRight, fontStyle, rCx, topY, qFs, template.ink, 'qr-t')}
                  {renderDisplayLine(qd.bottomLeft, fontStyle, lCx, botY, qFs, template.ink, 'ql-b')}
                  {renderDisplayLine(qd.bottomRight, fontStyle, rCx, botY, qFs, template.ink, 'qr-b')}
                </g>
              );
            })() : template.quadDisplay && template.centerStrip ? (() => {
              const stripW = (vw * template.centerStrip.widthPct) / 100;
              const sx = (vw - stripW) / 2;
              const lCx = (leftW + sx) / 2;
              const rCx = (sx + stripW + (vw - rightW)) / 2;
              const topY = contentY + contentH * 0.2;
              const botY = contentY + contentH * 0.76;
              const qFs = Math.min(contentH * 0.38, 38);
              const qd = revealed && template.revealedQuadDisplay ? template.revealedQuadDisplay : template.quadDisplay;
              return (
                <g>
                  {renderDisplayLine(qd.topLeft, 'arabic', lCx, topY, qFs, template.ink, 'ql-t')}
                  {renderDisplayLine(qd.topRight, 'arabic', rCx, topY, qFs, template.ink, 'qr-t')}
                  {renderDisplayLine(qd.bottomLeft, 'din', lCx, botY, qFs + 2, template.ink, 'ql-b')}
                  {renderDisplayLine(qd.bottomRight, 'din', rCx, botY, qFs + 2, template.ink, 'qr-b')}
                </g>
              );
            })() : template.verticalDividersPct?.length === 2 && template.displayLines?.[0] ? (() => {
              const d1 = (vw * template.verticalDividersPct[0]) / 100;
              const d2 = (vw * template.verticalDividersPct[1]) / 100;
              const parts = template.displayLines[0].split(/\s+/).filter(Boolean);
              const fs = Math.min(contentH * 0.96, 108);
              const cy = contentY + contentH * 0.5;
              return (
                <g>
                  {parts[0] && renderDisplayLine(parts[0], fontStyle, (leftW + d1) / 2, cy, fs, template.ink, 'm-0')}
                  {parts[1] && renderDisplayLine(parts[1], fontStyle, (d1 + d2) / 2, cy, fs, template.ink, 'm-1')}
                  {parts[2] && renderDisplayLine(parts[2], fontStyle, (d2 + (vw - rightW)) / 2, cy, fs, template.ink, 'm-2')}
                </g>
              );
            })() : splitLayout && template.splitDisplay ? (
              <g>
                {renderDisplayLine(
                  revealed && template.revealedSplitDisplay ? template.revealedSplitDisplay.left : template.splitDisplay.left,
                  fontStyle,
                  splitLayout.leftX,
                  contentY + contentH * 0.5,
                  splitLayout.fontSize,
                  template.ink,
                  'split-left',
                  { textAnchor: splitLayout.leftAnchor, scaleX: template.charScaleX, letterSpacing: countryCode === 'CL' ? '0.09em' : undefined },
                )}
                {renderDisplayLine(
                  revealed && template.revealedSplitDisplay ? template.revealedSplitDisplay.right : template.splitDisplay.right,
                  fontStyle,
                  splitLayout.rightX,
                  contentY + contentH * 0.5,
                  splitLayout.fontSize,
                  template.ink,
                  'split-right',
                  { textAnchor: splitLayout.rightAnchor, scaleX: template.charScaleX, letterSpacing: countryCode === 'CL' ? '0.09em' : undefined },
                )}
              </g>
            ) : linesToRender ? (
              linesToRender.map((line, idx) => {
                const lineCount = linesToRender.length;
                const isCompactTop = lineCount === 2 && idx === 0 && template.rows[0]?.compact;
                const isCompactBottom = lineCount === 2 && idx === 1 && template.rows[1]?.compact;
                const rowCenterY =
                  lineCount === 2
                    ? countryCode === 'ID'
                      ? contentY + contentH * (idx === 0 ? 0.38 : 0.84)
                      : isCompactTop
                      ? contentY + contentH * 0.25
                      : isCompactBottom
                      ? contentY + contentH * 0.78
                      : contentY + contentH * (idx === 0 ? 0.3 : 0.72)
                    : contentY + contentH * 0.5;

                const effectiveLeftEdge = countryCode === 'LT' ? leftW + 44 : contentX;
                const effectiveRightEdge =
                  template.rightBoxCode && template.verticalDividerPct
                    ? (vw * template.verticalDividerPct) / 100 - 4
                    : countryCode === 'GH' && template.cornerFlagPlaceholder === 'top-right' && lineCount === 1
                    ? vw - rightW - 48
                    : vw - rightW - 8;
                const centerAreaW = Math.max(40, effectiveRightEdge - effectiveLeftEdge);
                const centerX = effectiveLeftEdge + centerAreaW / 2;

                const scaleX = template.charScaleX ?? 1;
                const heightScale =
                  lineCount === 2
                    ? isCompactTop
                      ? countryCode === 'ID' ? 0.68 : 0.3
                      : isCompactBottom
                      ? countryCode === 'ID' ? 0.28 : countryCode === 'TH' ? 0.22 : 0.32
                      : countryCode === 'ID' ? 0.62 : countryCode === 'TH' ? 0.54 : 0.48
                    : heightScaleSingle;
                const charUnits = Math.max(estimateLineUnits(line, fontStyle) * scaleX, 3.2);
                const widthCap = ((centerAreaW - (countryCode === 'TH' ? 28 : 8)) / charUnits) * (countryCode === 'TH' && idx === 0 ? 0.88 : 1);
                const fontSize = Math.min(contentH * heightScale, widthCap, 130);

                if (countryCode === 'TW' && line.includes('-')) {
                  // Taiwan: small square/thick dot mark centered cleanly between ABC and 1234.
                  const [lp, rp] = line.split('-');
                  const twFs = Math.min(contentH * 0.72, (centerAreaW - 24) / 5.1, 92);
                  return (
                    <g key={idx}>
                      {renderDisplayLine(lp, fontStyle, centerX - twFs * 1.28, rowCenterY, twFs, template.ink, `${idx}-l`, { textAnchor: 'middle' })}
                      <rect x={centerX - twFs * 0.24} y={rowCenterY - twFs * 0.08} width={twFs * 0.16} height={twFs * 0.16} rx={1.2} fill={template.ink} />
                      {renderDisplayLine(rp, fontStyle, centerX + twFs * 1.24, rowCenterY, twFs, template.ink, `${idx}-r`, { textAnchor: 'middle' })}
                    </g>
                  );
                }

                if (countryCode === 'FI' && line.includes('-')) {
                  // Traficom 2024: short thick near-square horizontal rectangle (12.5×13.5 mm) between ABC and 123.
                  const [lp, rp] = line.split('-');
                  const fiFs = Math.min(contentH * 1.0, (centerAreaW - 34) / 3.5, 110);
                  return (
                    <g key={idx}>
                      {renderDisplayLine(lp, fontStyle, centerX - fiFs * 0.98, rowCenterY, fiFs, template.ink, `${idx}-l`, { textAnchor: 'middle' })}
                      <rect x={centerX - 6.75} y={rowCenterY - 6.25} width={13.5} height={12.5} rx={1} fill={template.ink} />
                      {renderDisplayLine(rp, fontStyle, centerX + fiFs * 0.98, rowCenterY, fiFs, template.ink, `${idx}-r`, { textAnchor: 'middle' })}
                    </g>
                  );
                }

                if (countryCode === 'CO' && line.includes('·')) {
                  const [leftPart, rightPart] = line.split('·');
                  const fs = Math.min(contentH * 0.9, (centerAreaW - 24) / 4.5, 120);
                  const dotR = Math.max(4, fs * 0.08);
                  const halfSpan = fs * 1.12;
                  return (
                    <g key={idx}>
                      {renderDisplayLine(leftPart, fontStyle, centerX - halfSpan, rowCenterY + 2, fs, template.ink, `${idx}-l`, { textAnchor: 'middle' })}
                      <circle cx={centerX} cy={rowCenterY + 2} r={dotR} fill={template.ink} />
                      {renderDisplayLine(rightPart, fontStyle, centerX + halfSpan, rowCenterY + 2, fs, template.ink, `${idx}-r`, { textAnchor: 'middle' })}
                    </g>
                  );
                }

                const brYOffset = template.cornerBottomLeftId ? -5 : 0;
                return renderDisplayLine(line, fontStyle, centerX, rowCenterY + brYOffset, fontSize, template.ink, idx, {
                  gostMixed: template.gostMixedSize && idx === 0,
                  scaleX,
                });
              })
            ) : (
              /* Fallback neutral blocks if a template lacks displayLines */
              template.rows.map((row, rowIdx) => {
                const rowCount = template.rows.length;
                const rowBandH = contentH / rowCount;
                const rowCenterY = contentY + rowBandH * (rowIdx + 0.5);
                const totalSlots = row.groups.reduce((sum, g) => sum + g, 0);
                const maxSlotW = contentW / (totalSlots + row.groups.length);
                const slotH = Math.min(rowBandH * 0.62, maxSlotW * 2);
                const slotW = Math.min(maxSlotW * 0.76, slotH * 0.54);
                const startX = contentX + (contentW - totalSlots * (slotW * 1.25)) / 2;
                return (
                  <g key={rowIdx}>
                    {Array.from({ length: totalSlots }).map((_, i) => (
                      <rect key={i} x={startX + i * slotW * 1.25} y={rowCenterY - slotH / 2} width={slotW} height={slotH} rx={2} fill={template.ink} fillOpacity={0.85} />
                    ))}
                  </g>
                );
              })
            )}

            {/* Mounting bolts */}
            {template.bolts === 'corners' && (
              <g fill={countryCode === 'CN' ? 'rgba(248,250,252,0.82)' : 'rgba(85,85,85,0.45)'}>
                <circle cx={countryCode === 'CN' ? 110 : 18} cy={countryCode === 'CN' ? 18 : 16} r={countryCode === 'CN' ? 4.2 : 3.5} />
                <circle cx={countryCode === 'CN' ? vw - 110 : vw - 18} cy={countryCode === 'CN' ? 18 : 16} r={countryCode === 'CN' ? 4.2 : 3.5} />
                <circle cx={countryCode === 'CN' ? 110 : 18} cy={countryCode === 'CN' ? vh - 18 : vh - 16} r={countryCode === 'CN' ? 4.2 : 3.5} />
                <circle cx={countryCode === 'CN' ? vw - 110 : vw - 18} cy={countryCode === 'CN' ? vh - 18 : vh - 16} r={countryCode === 'CN' ? 4.2 : 3.5} />
              </g>
            )}
            {template.bolts === 'top-two' && (
              <g fill="rgba(85,85,85,0.45)">
                <circle cx={vw * 0.24} cy={15} r={3.8} />
                <circle cx={vw * 0.76} cy={15} r={3.8} />
              </g>
            )}
            {template.bolts === 'center-two' && (
              <g fill="rgba(85,85,85,0.45)">
                <circle cx={vw * 0.27} cy={vh / 2} r={3.2} />
                <circle cx={vw * 0.77} cy={vh / 2} r={3.2} />
              </g>
            )}
          </g>

          {/* Optional inset embossed inner border (e.g. China GA 36-2018) */}
          {template.innerBorder && (
            <rect
              x={template.innerBorder.insetMm}
              y={template.innerBorder.insetMm}
              width={vw - template.innerBorder.insetMm * 2}
              height={vh - template.innerBorder.insetMm * 2}
              rx={template.innerBorder.radiusMm ?? Math.max(2, radius - 3)}
              fill="none"
              stroke={template.innerBorder.color}
              strokeWidth={template.innerBorder.widthMm}
            />
          )}

          {/* Outer border */}
          {template.borderWeight !== 0 && (
            <rect
              x={borderStroke / 2}
              y={borderStroke / 2}
              width={vw - borderStroke}
              height={vh - borderStroke}
              rx={Math.max(2, radius - 1)}
              fill="none"
              stroke={template.border}
              strokeWidth={borderStroke}
            />
          )}
        </svg>
      </div>
    </div>
  );
}
