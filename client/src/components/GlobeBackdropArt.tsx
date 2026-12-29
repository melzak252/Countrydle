// Deterministic static starfield (zero runtime CPU, zero Math.random in render).
const DARK_STARS: readonly (readonly [number, number, number, number])[] = [
  [4, 8, 1.1, 0.55], [9, 22, 0.8, 0.35], [14, 13, 1.4, 0.6], [19, 34, 0.9, 0.4],
  [23, 6, 1.0, 0.45], [28, 18, 0.7, 0.3], [33, 27, 1.2, 0.5], [37, 11, 0.9, 0.42],
  [42, 5, 1.3, 0.55], [47, 16, 0.8, 0.32], [53, 9, 1.0, 0.48], [58, 21, 0.7, 0.28],
  [64, 7, 1.5, 0.62], [69, 14, 0.8, 0.36], [74, 24, 1.1, 0.46], [79, 9, 0.9, 0.4],
  [84, 19, 1.3, 0.58], [89, 11, 0.8, 0.34], [94, 26, 1.2, 0.52], [97, 6, 0.9, 0.42],
  [6, 46, 0.9, 0.38], [11, 58, 1.2, 0.52], [16, 71, 0.8, 0.33], [21, 84, 1.1, 0.48],
  [26, 63, 0.7, 0.29], [31, 76, 1.3, 0.55], [36, 91, 0.9, 0.4], [41, 82, 0.8, 0.34],
  [48, 93, 1.2, 0.5], [56, 87, 0.9, 0.42], [62, 95, 1.0, 0.45], [68, 81, 0.7, 0.3],
  [73, 72, 1.3, 0.56], [78, 88, 0.8, 0.36], [83, 66, 1.1, 0.49], [88, 79, 0.9, 0.4],
  [92, 61, 1.4, 0.6], [96, 85, 0.8, 0.35], [7, 89, 1.0, 0.44], [13, 41, 0.8, 0.3],
  [17, 52, 1.1, 0.46], [24, 48, 0.7, 0.28], [76, 44, 0.9, 0.38], [82, 51, 1.2, 0.5],
  [87, 38, 0.8, 0.34], [91, 47, 1.0, 0.42], [95, 39, 0.7, 0.28], [3, 67, 1.2, 0.5],
  [10, 79, 0.9, 0.38], [29, 94, 1.0, 0.4], [45, 76, 0.7, 0.25], [59, 12, 0.8, 0.32],
  [66, 33, 0.9, 0.36], [71, 56, 0.7, 0.26], [38, 43, 0.8, 0.24], [61, 68, 0.8, 0.26],
  [52, 31, 0.7, 0.22], [35, 15, 0.8, 0.3], [19, 17, 0.9, 0.35], [85, 28, 0.8, 0.34],
  [77, 16, 1.2, 0.5], [22, 28, 1.0, 0.42], [12, 31, 0.7, 0.28], [90, 91, 1.1, 0.46],
];

const ASTROLABE_TICKS = Array.from({ length: 36 }, (_, i) => i * 10);

export default function GlobeBackdropArt({ isDark, visible }: { isDark: boolean; visible: boolean }) {
  const ringColor = isDark ? 'rgba(170, 200, 230, 0.13)' : 'rgba(24, 58, 96, 0.14)';
  const subtleRingColor = isDark ? 'rgba(170, 200, 230, 0.08)' : 'rgba(24, 58, 96, 0.09)';
  const tickColor = isDark ? 'rgba(186, 212, 238, 0.2)' : 'rgba(24, 58, 96, 0.2)';

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-500"
      style={{ opacity: visible ? 1 : 0 }}
      aria-hidden="true"
    >
      {isDark && (
        <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 100">
          {DARK_STARS.map(([cx, cy, r, op], i) => (
            <circle key={i} cx={cx} cy={cy} r={r * 0.12} fill="#e2ecf7" opacity={op} />
          ))}
        </svg>
      )}
      <svg
        className="absolute left-1/2 top-1/2 h-[140%] w-[140%] max-h-[1200px] max-w-[1200px] -translate-x-1/2 -translate-y-1/2"
        viewBox="0 0 1000 1000"
        fill="none"
      >
        <circle cx="500" cy="500" r="325" stroke={ringColor} strokeWidth="1" />
        <circle cx="500" cy="500" r="375" stroke={subtleRingColor} strokeWidth="1" strokeDasharray="4 8" />
        <circle cx="500" cy="500" r="445" stroke={subtleRingColor} strokeWidth="1" />
        {ASTROLABE_TICKS.map((deg) => {
          const rad = (deg * Math.PI) / 180;
          const isCardinal = deg % 90 === 0;
          const r1 = isCardinal ? 313 : 319;
          const r2 = isCardinal ? 338 : 329;
          return (
            <line
              key={deg}
              x1={500 + Math.cos(rad) * r1}
              y1={500 + Math.sin(rad) * r1}
              x2={500 + Math.cos(rad) * r2}
              y2={500 + Math.sin(rad) * r2}
              stroke={tickColor}
              strokeWidth={isCardinal ? 1.5 : 1}
            />
          );
        })}
        <line x1="50" y1="500" x2="155" y2="500" stroke={subtleRingColor} strokeWidth="1" />
        <line x1="845" y1="500" x2="950" y2="500" stroke={subtleRingColor} strokeWidth="1" />
        <line x1="500" y1="50" x2="500" y2="155" stroke={subtleRingColor} strokeWidth="1" />
        <line x1="500" y1="845" x2="500" y2="950" stroke={subtleRingColor} strokeWidth="1" />
      </svg>
    </div>
  );
}
