import type { ReactNode } from 'react';

/**
 * Pure inline SVG miniature flags used ONLY after reveal to fill masked
 * flag/emblem placeholders on plates with zero external network requests.
 */
export function renderRevealedFlag(
  code: string,
  x: number,
  y: number,
  w: number,
  h: number,
  clipPrefix: string,
): ReactNode {
  const clipId = `${clipPrefix}-flag-${code}`;
  const cx = x + w / 2;
  const cy = y + h / 2;

  const content = (() => {
    switch (code) {
      case 'NO':
        return (
          <>
            <rect x={x} y={y} width={w} height={h} fill="#ba0c2f" />
            <rect x={x + w * 0.25} y={y} width={w * 0.2} height={h} fill="#ffffff" />
            <rect x={x} y={y + h * 0.36} width={w} height={h * 0.28} fill="#ffffff" />
            <rect x={x + w * 0.29} y={y} width={w * 0.12} height={h} fill="#00205b" />
            <rect x={x} y={y + h * 0.42} width={w} height={h * 0.16} fill="#00205b" />
          </>
        );
      case 'IS':
        return (
          <>
            <rect x={x} y={y} width={w} height={h} fill="#02529c" />
            <rect x={x + w * 0.25} y={y} width={w * 0.2} height={h} fill="#ffffff" />
            <rect x={x} y={y + h * 0.36} width={w} height={h * 0.28} fill="#ffffff" />
            <rect x={x + w * 0.29} y={y} width={w * 0.12} height={h} fill="#dc1e35" />
            <rect x={x} y={y + h * 0.42} width={w} height={h * 0.16} fill="#dc1e35" />
          </>
        );
      case 'UA':
        return (
          <>
            <rect x={x} y={y} width={w} height={h / 2} fill="#005bbb" />
            <rect x={x} y={y + h / 2} width={w} height={h / 2} fill="#ffd500" />
          </>
        );
      case 'AL':
        return (
          <>
            <rect x={x} y={y} width={w} height={h} fill="#da291c" />
            <path
              d={`M ${cx} ${y + h * 0.24} l ${w * 0.12} ${h * 0.12} l ${w * 0.08} ${-h * 0.04} l ${-w * 0.05} ${h * 0.2} l ${w * 0.08} ${h * 0.14} l ${-w * 0.15} ${-h * 0.03} l ${-w * 0.08} ${h * 0.16} l ${-w * 0.08} ${-h * 0.16} l ${-w * 0.15} ${h * 0.03} l ${w * 0.08} ${-h * 0.14} l ${-w * 0.05} ${-h * 0.2} l ${w * 0.08} ${h * 0.04} Z`}
              fill="#111111"
            />
          </>
        );
      case 'MD':
        return (
          <>
            <rect x={x} y={y} width={w / 3} height={h} fill="#0046ae" />
            <rect x={x + w / 3} y={y} width={w / 3} height={h} fill="#ffd200" />
            <rect x={x + (w * 2) / 3} y={y} width={w / 3} height={h} fill="#cc092f" />
            <circle cx={cx} cy={cy} r={Math.min(w, h) * 0.12} fill="#7d5228" />
          </>
        );
      case 'GE':
        return (
          <>
            <rect x={x} y={y} width={w} height={h} fill="#ffffff" />
            <rect x={cx - w * 0.08} y={y} width={w * 0.16} height={h} fill="#ff0000" />
            <rect x={x} y={cy - h * 0.11} width={w} height={h * 0.22} fill="#ff0000" />
            {[
              [x + w * 0.22, y + h * 0.24],
              [x + w * 0.78, y + h * 0.24],
              [x + w * 0.22, y + h * 0.76],
              [x + w * 0.78, y + h * 0.76],
            ].map(([px, py], i) => (
              <g key={i} fill="#ff0000">
                <rect x={px - w * 0.025} y={py - h * 0.11} width={w * 0.05} height={h * 0.22} />
                <rect x={px - w * 0.075} y={py - h * 0.035} width={w * 0.15} height={h * 0.07} />
              </g>
            ))}
          </>
        );
      case 'RU':
        return (
          <>
            <rect x={x} y={y} width={w} height={h / 3} fill="#ffffff" />
            <rect x={x} y={y + h / 3} width={w} height={h / 3} fill="#0039a6" />
            <rect x={x} y={y + (h * 2) / 3} width={w} height={h / 3} fill="#d52b1e" />
          </>
        );
      case 'BY':
        return (
          <>
            <rect x={x} y={y} width={w * 0.18} height={h} fill="#ffffff" />
            <rect x={x + w * 0.04} y={y + h * 0.12} width={w * 0.1} height={h * 0.76} fill="#c8313e" opacity={0.75} />
            <rect x={x + w * 0.18} y={y} width={w * 0.82} height={h * 0.67} fill="#c8313e" />
            <rect x={x + w * 0.18} y={y + h * 0.67} width={w * 0.82} height={h * 0.33} fill="#4aa657" />
          </>
        );
      case 'KZ':
        return (
          <>
            <rect x={x} y={y} width={w} height={h} fill="#00afca" />
            <circle cx={cx} cy={cy - h * 0.04} r={Math.min(w, h) * 0.22} fill="#fec50c" />
            <path
              d={`M ${cx - w * 0.22} ${cy + h * 0.22} Q ${cx} ${cy + h * 0.34} ${cx + w * 0.22} ${cy + h * 0.22}`}
              stroke="#fec50c"
              strokeWidth={Math.max(1, h * 0.08)}
              fill="none"
            />
          </>
        );
      case 'GH':
        return (
          <>
            <rect x={x} y={y} width={w} height={h / 3} fill="#ce1126" />
            <rect x={x} y={y + h / 3} width={w} height={h / 3} fill="#fcd116" />
            <rect x={x} y={y + (h * 2) / 3} width={w} height={h / 3} fill="#006b3f" />
            <circle cx={cx} cy={cy} r={Math.min(w, h) * 0.12} fill="#111111" />
          </>
        );
      case 'KR': {
        const r = Math.min(w, h) * 0.31;
        return (
          <>
            <rect x={x} y={y} width={w} height={h} fill="#ffffff" />
            <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy} Z`} fill="#cd2e3a" />
            <path d={`M ${cx + r} ${cy} A ${r} ${r} 0 0 1 ${cx - r} ${cy} Z`} fill="#0047a0" />
            <circle cx={cx - r / 2} cy={cy} r={r / 2} fill="#cd2e3a" />
            <circle cx={cx + r / 2} cy={cy} r={r / 2} fill="#0047a0" />
          </>
        );
      }
      case 'IN':
        return (
          <>
            <rect x={x} y={y} width={w} height={h / 3} fill="#ff9933" />
            <rect x={x} y={y + h / 3} width={w} height={h / 3} fill="#ffffff" />
            <rect x={x} y={y + (h * 2) / 3} width={w} height={h / 3} fill="#138808" />
            <circle cx={cx} cy={cy} r={Math.min(w, h) * 0.12} fill="none" stroke="#000080" strokeWidth={0.9} />
          </>
        );
      case 'IL':
        return (
          <>
            <rect x={x} y={y} width={w} height={h} fill="#ffffff" />
            <rect x={x} y={y + h * 0.12} width={w} height={h * 0.16} fill="#0038b8" />
            <rect x={x} y={y + h * 0.72} width={w} height={h * 0.16} fill="#0038b8" />
            <polygon
              points={`${cx},${cy - h * 0.2} ${cx - w * 0.16},${cy + h * 0.12} ${cx + w * 0.16},${cy + h * 0.12}`}
              fill="none"
              stroke="#0038b8"
              strokeWidth={0.9}
            />
            <polygon
              points={`${cx},${cy + h * 0.2} ${cx - w * 0.16},${cy - h * 0.12} ${cx + w * 0.16},${cy - h * 0.12}`}
              fill="none"
              stroke="#0038b8"
              strokeWidth={0.9}
            />
          </>
        );
      case 'IR':
        return (
          <>
            <rect x={x} y={y} width={w} height={h / 3} fill="#239f40" />
            <rect x={x} y={y + h / 3} width={w} height={h / 3} fill="#ffffff" />
            <rect x={x} y={y + (h * 2) / 3} width={w} height={h / 3} fill="#da0000" />
            <circle cx={cx} cy={cy} r={Math.min(w, h) * 0.11} fill="#da0000" />
          </>
        );
      case 'BR':
        return (
          <>
            <rect x={x} y={y} width={w} height={h} fill="#009b3a" />
            <polygon
              points={`${cx},${y + h * 0.12} ${x + w * 0.88},${cy} ${cx},${y + h * 0.88} ${x + w * 0.12},${cy}`}
              fill="#fedf00"
            />
            <circle cx={cx} cy={cy} r={Math.min(w, h) * 0.23} fill="#002776" />
          </>
        );
      case 'AR':
        return (
          <>
            <rect x={x} y={y} width={w} height={h / 3} fill="#74acdf" />
            <rect x={x} y={y + h / 3} width={w} height={h / 3} fill="#ffffff" />
            <rect x={x} y={y + (h * 2) / 3} width={w} height={h / 3} fill="#74acdf" />
            <circle cx={cx} cy={cy} r={Math.min(w, h) * 0.13} fill="#f6b40e" />
          </>
        );
      case 'UY':
        return (
          <>
            <rect x={x} y={y} width={w} height={h} fill="#ffffff" />
            <rect x={x} y={y + h * 0.14} width={w} height={h * 0.12} fill="#0038a8" />
            <rect x={x} y={y + h * 0.38} width={w} height={h * 0.12} fill="#0038a8" />
            <rect x={x} y={y + h * 0.62} width={w} height={h * 0.12} fill="#0038a8" />
            <rect x={x} y={y + h * 0.86} width={w} height={h * 0.12} fill="#0038a8" />
            <rect x={x} y={y} width={w * 0.38} height={h * 0.5} fill="#ffffff" />
            <circle cx={x + w * 0.19} cy={y + h * 0.25} r={Math.min(w, h) * 0.14} fill="#fcd116" />
          </>
        );
      case 'PE':
        return (
          <>
            <rect x={x} y={y} width={w / 3} height={h} fill="#d91023" />
            <rect x={x + w / 3} y={y} width={w / 3} height={h} fill="#ffffff" />
            <rect x={x + (w * 2) / 3} y={y} width={w / 3} height={h} fill="#d91023" />
          </>
        );
      case 'US':
        return (
          <>
            <rect x={x} y={y} width={w} height={h} fill="#b22234" />
            {[1, 3, 5].map((row) => (
              <rect key={row} x={x} y={y + (h * row) / 7} width={w} height={h / 7} fill="#ffffff" />
            ))}
            <rect x={x} y={y} width={w * 0.45} height={(h * 4) / 7} fill="#3c3b6e" />
          </>
        );
      case 'NG':
        return (
          <>
            <rect x={x} y={y} width={w / 3} height={h} fill="#008751" />
            <rect x={x + w / 3} y={y} width={w / 3} height={h} fill="#ffffff" />
            <rect x={x + (w * 2) / 3} y={y} width={w / 3} height={h} fill="#008751" />
          </>
        );
      case 'ZA':
        return (
          <>
            <rect x={x} y={y} width={w} height={h / 2} fill="#e03c31" />
            <rect x={x} y={y + h / 2} width={w} height={h / 2} fill="#001489" />
            <path d={`M ${x} ${y} L ${x + w * 0.42} ${cy} L ${w + x} ${cy}`} stroke="#007749" strokeWidth={h * 0.24} fill="none" />
            <polygon points={`${x},${y + h * 0.14} ${x + w * 0.28},${cy} ${x},${y + h * 0.86}`} fill="#000000" />
          </>
        );
      default:
        return <rect x={x} y={y} width={w} height={h} fill="#cbd5e1" />;
    }
  })();

  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <rect x={x} y={y} width={w} height={h} rx={1.2} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>{content}</g>
      <rect x={x} y={y} width={w} height={h} rx={1.2} fill="none" stroke="rgba(0,0,0,0.32)" strokeWidth={0.8} />
    </g>
  );
}

/**
 * Pure inline SVG Mercosur emblem (blue arc + 4 white stars) for BR/AR/UY left header.
 */
export function renderMercosurEmblem(x: number, y: number, w: number, h: number, countryCode?: string): ReactNode {
  const src = countryCode === 'BR' ? '/emblems/mercosul-white.svg' : '/emblems/mercosur-white.svg';
  return (
    <image
      href={src}
      x={x}
      y={y}
      width={w}
      height={h}
      preserveAspectRatio="xMidYMid meet"
    />
  );
}

/**
 * Renders an authentic coat of arms / crest / inspection sticker when revealed,
 * keeping identical center/dimensions to the masked badge so plates never jump.
 */
export function renderRevealedBadgeArt(
  code: string | undefined,
  badgeIdx: number,
  subIdx: number,
  bx: number,
  by: number,
  sz: number,
  clipPrefix: string,
): ReactNode | null {
  const shieldPath = `M ${bx - sz * 0.64} ${by - sz * 0.76} h ${sz * 1.28} v ${sz * 0.8} q 0 ${sz * 0.58} ${-sz * 0.64} ${sz * 0.84} q ${-sz * 0.64} ${-sz * 0.26} ${-sz * 0.64} ${-sz * 0.84} Z`;
  const clipId = `${clipPrefix}-coat-${code}-${badgeIdx}-${subIdx}`;

  switch (code) {
    case 'RS':
      // Red Serbian cross shield + small Cyrillic regional letters directly underneath
      return (
        <g>
          <defs>
            <clipPath id={clipId}>
              <path d={shieldPath} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            <rect x={bx - sz} y={by - sz * 0.9} width={sz * 2} height={sz * 2} fill="#c6363c" />
            <rect x={bx - sz * 0.16} y={by - sz * 0.8} width={sz * 0.32} height={sz * 1.7} fill="#ffffff" />
            <rect x={bx - sz * 0.7} y={by - sz * 0.18} width={sz * 1.4} height={sz * 0.3} fill="#ffffff" />
            <g fill="#ffffff">
              <circle cx={bx - sz * 0.36} cy={by - sz * 0.36} r={sz * 0.09} />
              <circle cx={bx + sz * 0.36} cy={by - sz * 0.36} r={sz * 0.09} />
              <circle cx={bx - sz * 0.36} cy={by + sz * 0.32} r={sz * 0.09} />
              <circle cx={bx + sz * 0.36} cy={by + sz * 0.32} r={sz * 0.09} />
            </g>
          </g>
          <path d={shieldPath} fill="none" stroke="#8a1f24" strokeWidth={1.1} />
          <text
            x={bx}
            y={by + sz * 1.24}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#141414"
            fontFamily="'Roboto Condensed', 'PlateDINCondensed', sans-serif"
            fontWeight={800}
            fontSize={sz * 0.56}
            letterSpacing="0.02em"
          >
            БГ
          </text>
        </g>
      );
    case 'SK':
      return (
        <g>
          <defs>
            <clipPath id={clipId}>
              <path d={shieldPath} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            <rect x={bx - sz} y={by - sz * 0.9} width={sz * 2} height={sz * 2} fill="#ee1c25" />
            <ellipse cx={bx} cy={by + sz * 0.72} rx={sz * 0.75} ry={sz * 0.45} fill="#0b4ea2" />
            <rect x={bx - sz * 0.09} y={by - sz * 0.56} width={sz * 0.18} height={sz * 1.05} fill="#ffffff" />
            <rect x={bx - sz * 0.32} y={by - sz * 0.34} width={sz * 0.64} height={sz * 0.14} fill="#ffffff" />
            <rect x={bx - sz * 0.4} y={by - sz * 0.08} width={sz * 0.8} height={sz * 0.14} fill="#ffffff" />
          </g>
          <path d={shieldPath} fill="none" stroke="#9b1218" strokeWidth={1} />
        </g>
      );
    case 'HR':
      return (
        <g>
          <defs>
            <clipPath id={clipId}>
              <path d={shieldPath} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            <rect x={bx - sz} y={by - sz * 0.9} width={sz * 2} height={sz * 2} fill="#ffffff" />
            {Array.from({ length: 5 }).map((_, r) =>
              Array.from({ length: 5 }).map((__, c) =>
                (r + c) % 2 === 0 ? (
                  <rect
                    key={`${r}-${c}`}
                    x={bx - sz * 0.65 + c * sz * 0.26}
                    y={by - sz * 0.55 + r * sz * 0.28}
                    width={sz * 0.26}
                    height={sz * 0.28}
                    fill="#ff0000"
                  />
                ) : null,
              ),
            )}
            <rect x={bx - sz * 0.7} y={by - sz * 0.8} width={sz * 1.4} height={sz * 0.28} fill="#171796" />
          </g>
          <path d={shieldPath} fill="none" stroke="#1c1c1c" strokeWidth={1} />
        </g>
      );
    case 'SI':
      return (
        <g>
          <defs>
            <clipPath id={clipId}>
              <path d={shieldPath} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            <rect x={bx - sz} y={by - sz * 0.9} width={sz * 2} height={sz * 2} fill="#005da4" />
            <polygon
              points={`${bx - sz * 0.65},${by + sz * 0.38} ${bx - sz * 0.28},${by - sz * 0.08} ${bx},${by + sz * 0.14} ${bx + sz * 0.28},${by - sz * 0.08} ${bx + sz * 0.65},${by + sz * 0.38}`}
              fill="#ffffff"
            />
            <polygon
              points={`${bx - sz * 0.24},${by + sz * 0.05} ${bx},${by - sz * 0.36} ${bx + sz * 0.24},${by + sz * 0.05}`}
              fill="#ffffff"
            />
            <circle cx={bx} cy={by - sz * 0.54} r={sz * 0.08} fill="#ffd500" />
            <circle cx={bx - sz * 0.26} cy={by - sz * 0.36} r={sz * 0.07} fill="#ffd500" />
            <circle cx={bx + sz * 0.26} cy={by - sz * 0.36} r={sz * 0.07} fill="#ffd500" />
          </g>
          <path d={shieldPath} fill="none" stroke="#ed1c24" strokeWidth={1.2} />
        </g>
      );
    case 'HU':
      return (
        <g>
          <defs>
            <clipPath id={clipId}>
              <path d={shieldPath} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            <rect x={bx - sz * 0.68} y={by - sz * 0.8} width={sz * 0.68} height={sz * 1.7} fill="#cd2a3e" />
            {[0, 1, 2].map((i) => (
              <rect key={i} x={bx - sz * 0.68} y={by - sz * 0.55 + i * sz * 0.44} width={sz * 0.68} height={sz * 0.18} fill="#ffffff" />
            ))}
            <rect x={bx} y={by - sz * 0.8} width={sz * 0.68} height={sz * 1.7} fill="#cd2a3e" />
            <ellipse cx={bx + sz * 0.34} cy={by + sz * 0.7} rx={sz * 0.4} ry={sz * 0.34} fill="#436f4d" />
            <rect x={bx + sz * 0.28} y={by - sz * 0.46} width={sz * 0.11} height={sz * 0.86} fill="#ffffff" />
            <rect x={bx + sz * 0.14} y={by - sz * 0.22} width={sz * 0.39} height={sz * 0.11} fill="#ffffff" />
          </g>
          <path d={shieldPath} fill="none" stroke="#1c1c1c" strokeWidth={1} />
        </g>
      );
    case 'AT':
      return (
        <g>
          <defs>
            <clipPath id={clipId}>
              <path d={shieldPath} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            <rect x={bx - sz * 0.7} y={by - sz * 0.82} width={sz * 1.4} height={sz * 0.58} fill="#ed2939" />
            <rect x={bx - sz * 0.7} y={by - sz * 0.24} width={sz * 1.4} height={sz * 0.48} fill="#ffffff" />
            <rect x={bx - sz * 0.7} y={by + sz * 0.24} width={sz * 1.4} height={sz * 0.68} fill="#ed2939" />
          </g>
          <path d={shieldPath} fill="none" stroke="#1f1f1f" strokeWidth={1.1} />
        </g>
      );
    case 'CH':
      return badgeIdx === 0 ? (
        <g>
          <path d={shieldPath} fill="#da291c" stroke="#8a1810" strokeWidth={0.9} />
          <rect x={bx - sz * 0.14} y={by - sz * 0.42} width={sz * 0.28} height={sz * 0.84} fill="#ffffff" />
          <rect x={bx - sz * 0.42} y={by - sz * 0.14} width={sz * 0.84} height={sz * 0.28} fill="#ffffff" />
        </g>
      ) : (
        <g>
          <defs>
            <clipPath id={clipId}>
              <path d={shieldPath} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            <rect x={bx - sz} y={by - sz * 0.9} width={sz * 2} height={sz * 2} fill="#0066b3" />
            <polygon points={`${bx - sz * 0.66},${by - sz * 0.78} ${bx + sz * 0.66},${by + sz * 0.88} ${bx - sz * 0.66},${by + sz * 0.88}`} fill="#ffffff" />
          </g>
          <path d={shieldPath} fill="none" stroke="#1c1c1c" strokeWidth={0.9} />
        </g>
      );
    case 'ME':
      return (
        <g>
          <image
            href="/emblems/me-coat.png"
            x={bx - sz * 0.72}
            y={by - sz * 1.15}
            width={sz * 1.44}
            height={sz * 1.56}
            preserveAspectRatio="xMidYMid meet"
          />
          {/* Small Montenegro outline mark directly below the coat of arms */}
          <path
            d={`M ${bx - sz * 0.45} ${by + sz * 0.7} l ${sz * 0.25} ${-sz * 0.14} l ${sz * 0.42} ${sz * 0.08} l ${sz * 0.24} ${sz * 0.22} l ${-sz * 0.14} ${sz * 0.26} l ${-sz * 0.36} ${sz * 0.04} l ${-sz * 0.32} ${-sz * 0.18} Z`}
            fill="#94a3b8"
            fillOpacity={0.55}
            stroke="#475569"
            strokeWidth={0.9}
            strokeLinejoin="round"
          />
        </g>
      );
    case 'MC':
      return (
        <image
          href="/emblems/mc-coat.png"
          x={bx - sz * 0.88}
          y={by - sz * 0.92}
          width={sz * 1.76}
          height={sz * 1.84}
          preserveAspectRatio="xMidYMid meet"
        />
      );
    case 'AD':
      return (
        <image
          href="/emblems/ad-coat.svg"
          x={bx - sz * 0.78}
          y={by - sz * 0.84}
          width={sz * 1.56}
          height={sz * 1.68}
          preserveAspectRatio="xMidYMid meet"
        />
      );
    case 'CL':
      // DS 53 official plate shield is a small monochrome dark-grey embossed Escudo Nacional.
      return (
        <g>
          <path
            d={shieldPath}
            fill="#4b5563"
            fillOpacity={0.28}
            stroke="#1f2937"
            strokeWidth={1.1}
          />
          <path
            d={`M ${bx} ${by - sz * 0.5} l ${sz * 0.14} ${sz * 0.28} l ${sz * 0.3} ${sz * 0.04} l ${-sz * 0.22} ${sz * 0.2} l ${sz * 0.06} ${sz * 0.3} l ${-sz * 0.28} ${-sz * 0.15} l ${-sz * 0.28} ${sz * 0.15} l ${sz * 0.06} ${-sz * 0.3} l ${-sz * 0.22} ${-sz * 0.2} l ${sz * 0.3} ${-sz * 0.04} Z`}
            fill="#1f2937"
            fillOpacity={0.78}
          />
        </g>
      );
    case 'DE':
      return subIdx === 0 ? (
        <g>
          <circle cx={bx} cy={by} r={sz * 0.66} fill="#e5b822" stroke="#525252" strokeWidth={1.1} />
          <circle cx={bx} cy={by} r={sz * 0.36} fill="#18181b" />
          <text x={bx} y={by + sz * 0.03} textAnchor="middle" dominantBaseline="middle" fill="#ffffff" fontSize={sz * 0.38} fontWeight={800} fontFamily="monospace">
            26
          </text>
        </g>
      ) : (
        <g>
          <circle cx={bx} cy={by} r={sz * 0.66} fill="#e2e8f0" stroke="#475569" strokeWidth={1.1} />
          <path d={`M ${bx - sz * 0.42} ${by - sz * 0.1} h ${sz * 0.84} v ${sz * 0.3} q 0 ${sz * 0.26} ${-sz * 0.42} ${sz * 0.36} q ${-sz * 0.42} ${-sz * 0.1} ${-sz * 0.42} ${-sz * 0.36} Z`} fill="#dc2626" />
          <circle cx={bx} cy={by - sz * 0.22} r={sz * 0.14} fill="#1e293b" />
        </g>
      );
    case 'PL':
      return (
        <g>
          <rect x={bx - sz * 0.56} y={by - sz * 0.6} width={sz * 1.12} height={sz * 1.2} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1} />
          <rect x={bx - sz * 0.42} y={by - sz * 0.42} width={sz * 0.84} height={sz * 0.4} fill="#0ea5e9" fillOpacity={0.55} />
          <rect x={bx - sz * 0.42} y={by + sz * 0.02} width={sz * 0.84} height={sz * 0.4} fill="#f43f5e" fillOpacity={0.45} />
        </g>
      );
    case 'CZ':
      return subIdx === 0 ? (
        <g>
          <circle cx={bx} cy={by} r={sz * 0.68} fill="#d62828" stroke="#8d1515" strokeWidth={1.1} />
          <circle cx={bx} cy={by} r={sz * 0.38} fill="#ffffff" />
          <text x={bx} y={by + sz * 0.04} textAnchor="middle" dominantBaseline="middle" fill="#18181b" fontSize={sz * 0.36} fontWeight={800} fontFamily="monospace">
            26
          </text>
        </g>
      ) : (
        <g>
          <circle cx={bx} cy={by} r={sz * 0.68} fill="#16a34a" stroke="#14532d" strokeWidth={1.1} />
          <circle cx={bx} cy={by} r={sz * 0.38} fill="#ffffff" />
          <text x={bx} y={by + sz * 0.04} textAnchor="middle" dominantBaseline="middle" fill="#14532d" fontSize={sz * 0.36} fontWeight={800} fontFamily="monospace">
            26
          </text>
        </g>
      );
    case 'IS':
      return (
        <g>
          <rect x={bx - sz * 0.72} y={by - sz * 0.72} width={sz * 1.44} height={sz * 1.44} rx={2.5} fill="#facc15" stroke="#854d0e" strokeWidth={1.2} />
          <text x={bx} y={by + sz * 0.05} textAnchor="middle" dominantBaseline="middle" fill="#18181b" fontSize={sz * 0.66} fontWeight={800} fontFamily="monospace">
            26
          </text>
        </g>
      );
    case 'LT':
      return (
        <image
          href="/emblems/lt-coat.svg"
          x={bx - sz * 0.72}
          y={by - sz * 0.82}
          width={sz * 1.44}
          height={sz * 1.64}
          preserveAspectRatio="xMidYMid meet"
        />
      );
    case 'MT':
      return (
        <g>
          <rect x={bx - sz * 0.68} y={by - sz * 0.68} width={sz * 1.36} height={sz * 1.36} rx={1.5} fill="#cbd5e1" stroke="#64748b" strokeWidth={1} />
          {/* Maltese 8-pointed cross emblem inside the grey security square */}
          <path
            d={`M ${bx} ${by - sz * 0.08} L ${bx - sz * 0.22} ${by - sz * 0.5} L ${bx} ${by - sz * 0.42} L ${bx + sz * 0.22} ${by - sz * 0.5} Z M ${bx} ${by + sz * 0.08} L ${bx - sz * 0.22} ${by + sz * 0.5} L ${bx} ${by + sz * 0.42} L ${bx + sz * 0.22} ${by + sz * 0.5} Z M ${bx - sz * 0.08} ${by} L ${bx - sz * 0.5} ${by - sz * 0.22} L ${bx - sz * 0.42} ${by} L ${bx - sz * 0.5} ${by + sz * 0.22} Z M ${bx + sz * 0.08} ${by} L ${bx + sz * 0.5} ${by - sz * 0.22} L ${bx + sz * 0.42} ${by} L ${bx + sz * 0.5} ${by + sz * 0.22} Z`}
            fill="#475569"
          />
        </g>
      );
    case 'MK':
      return (
        <g>
          <rect x={bx - sz * 0.66} y={by - sz * 0.72} width={sz * 1.32} height={sz * 1.44} rx={2} fill="#c8202c" stroke="#8f141e" strokeWidth={1.1} />
          <text x={bx} y={by - sz * 0.24} textAnchor="middle" dominantBaseline="central" fill="#f4cf38" fontFamily="'Roboto Condensed', 'PlateDINCondensed', sans-serif" fontWeight={800} fontSize={sz * 0.58}>
            СК
          </text>
          <text x={bx} y={by + sz * 0.34} textAnchor="middle" dominantBaseline="central" fill="#f4cf38" fontFamily="'Roboto Condensed', 'PlateDINCondensed', sans-serif" fontWeight={800} fontSize={sz * 0.58}>
            АБ
          </text>
        </g>
      );
    default:
      return null;
  }
}

/**
 * Subtle Nigerian map outline watermark (shown cleanly on reveal, generic security wash pre-reveal).
 */
export function renderNigeriaMapWatermark(vw: number, vh: number, revealed: boolean) {
  if (!revealed) {
    return (
      <g opacity={0.14} pointerEvents="none">
        <ellipse cx={vw * 0.5} cy={vh * 0.56} rx={vw * 0.27} ry={vh * 0.31} fill="#8faea0" />
        <path
          d={`M ${vw * 0.2} ${vh * 0.66} Q ${vw * 0.38} ${vh * 0.36} ${vw * 0.54} ${vh * 0.5} T ${vw * 0.8} ${vh * 0.42}`}
          fill="none"
          stroke="#5f8273"
          strokeWidth={1.6}
        />
        <path
          d={`M ${vw * 0.26} ${vh * 0.72} Q ${vw * 0.48} ${vh * 0.58} ${vw * 0.76} ${vh * 0.64}`}
          fill="none"
          stroke="#5f8273"
          strokeWidth={1.2}
        />
      </g>
    );
  }
  return (
    <g
      transform={`translate(${vw * 0.5}, ${vh * 0.54}) scale(${(vh * 0.62) / 100}) translate(-50, -50)`}
      pointerEvents="none"
    >
      <path
        d="M 10,36 L 16,20 L 29,14 L 46,16 L 64,12 L 82,10 L 92,16 L 88,30 L 82,42 L 77,54 L 68,66 L 60,80 L 49,88 L 41,80 L 34,76 L 23,74 L 14,68 L 8,54 Z"
        fill="#a3c2b0"
        fillOpacity={0.34}
        stroke="#4f7a62"
        strokeOpacity={0.42}
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
    </g>
  );
}

/**
 * Official Public Domain Albanian double-headed eagle (from Wikimedia Commons File:Flag_of_Albania.svg)
 * recolored white on a transparent background for the 2011+ left blue plate band.
 */
export function renderAlbanianWhiteEagle(cx: number, cy: number, size: number) {
  return (
    <image
      href="/emblems/al-eagle.svg"
      x={cx - size / 2}
      y={cy - size / 2}
      width={size}
      height={size}
      preserveAspectRatio="xMidYMid meet"
    />
  );
}

/**
 * Compact inline SVG of Saudi Arabia's national emblem (palm tree above two crossed swords).
 */
export function renderSaudiCoatOfArms(cx: number, cy: number, size: number, color = '#141414') {
  const s = size / 24;
  return (
    <g transform={`translate(${cx}, ${cy}) scale(${s})`} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round">
      {/* Trunk */}
      <line x1={0} y1={-6} x2={0} y2={6.5} strokeWidth={2.1} />
      {/* Palm fronds */}
      <path d="M 0,-6 Q -6,-10 -10,-6" strokeWidth={1.6} />
      <path d="M 0,-6 Q -5,-12 -7,-11" strokeWidth={1.4} />
      <path d="M 0,-6 Q 6,-10 10,-6" strokeWidth={1.6} />
      <path d="M 0,-6 Q 5,-12 7,-11" strokeWidth={1.4} />
      <path d="M 0,-6 Q -4,-6 -8,-1.5" strokeWidth={1.4} />
      <path d="M 0,-6 Q 4,-6 8,-1.5" strokeWidth={1.4} />
      {/* Crossed swords */}
      <path d="M -9,9.5 Q 0,5 8.5,1" strokeWidth={1.7} />
      <path d="M 9,9.5 Q 0,5 -8.5,1" strokeWidth={1.7} />
      <circle cx={-9} cy={9.5} r={0.9} fill={color} stroke="none" />
      <circle cx={9} cy={9.5} r={0.9} fill={color} stroke="none" />
    </g>
  );
}

/**
 * Header/bottom text revealed after a round finishes so masked name bars fill in cleanly.
 */
export const REVEALED_HEADER_LABELS: Record<string, string> = {
  MX: 'MÉXICO',
  BR: 'BRASIL',
  AR: 'REPÚBLICA ARGENTINA',
  UY: 'URUGUAY',
  PE: 'PERÚ',
  EC: 'ECUADOR',
  EG: 'مصر  ·  EGYPT',
  FJ: 'FIJI',
  NG: 'LAGOS',
  IE: 'BAILE ÁTHA CLIATH',
};

export const REVEALED_HEADER_SUBLABELS: Record<string, string> = {
  NG: 'CENTRE OF EXCELLENCE',
};

export const REVEALED_BOTTOM_LABELS: Record<string, string> = {
  AD: "PRINCIPAT D'ANDORRA",
  CL: 'CHILE',
  CO: 'BOGOTÁ D.C.',
  NG: 'FEDERAL REPUBLIC OF NIGERIA',
  PH: 'PHILIPPINES',
};
