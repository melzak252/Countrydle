import { useId, type SVGProps } from 'react';

interface LogoProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

export default function CountrydleLogo({ size = 32, className = '', ...props }: LogoProps) {
  const clipId = useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="32" cy="32" r="27.2" />
        </clipPath>
      </defs>

      {/* Stylized Vintage-Atlas Continents clipped cleanly inside the globe */}
      <g clipPath={`url(#${clipId})`} className="fill-[#2a5942]/25 dark:fill-[#70b88e]/25">
        <path d="M 8 18 C 11 14 17 13 21 16 C 24 18 23 23 20 26 C 18 28 19 30 22 33 C 26 37 25 45 20 51 C 17 54 14 51 14 45 C 14 40 12 37 9 34 C 6 30 5 22 8 18 Z" />
        <path d="M 33 13 C 39 10 49 12 55 18 C 59 22 57 27 52 29 C 47 31 44 28 40 31 C 37 33 41 37 40 43 C 39 48 34 52 31 48 C 29 45 31 39 29 34 C 27 30 30 24 33 21 C 35 19 31 15 33 13 Z" />
        <path d="M 48 42 C 51 40 55 42 55 45 C 55 48 51 49 48 47 C 46 46 46 43 48 42 Z" />
      </g>

      {/* Equator & Meridian */}
      <g clipPath={`url(#${clipId})`} className="stroke-[#4c8a69] dark:stroke-[#4f8f6d]" strokeWidth="2.8" fill="none" strokeLinecap="round">
        <line x1="4" y1="32" x2="60" y2="32" />
        <ellipse cx="32" cy="32" rx="12.5" ry="27.5" />
      </g>

      {/* Outer Globe Ring */}
      <circle cx="32" cy="32" r="27.5" fill="none" className="stroke-[#2a5942] dark:stroke-[#70b88e]" strokeWidth="4.2" />

      {/* Antique Brass Waypoint Beacon */}
      <circle cx="42" cy="21" r="7.0" className="fill-[#c8963e] dark:fill-[#e0b04f]" />
      <circle cx="42" cy="21" r="3.0" className="fill-[#f4f1e7] dark:fill-[#0f1419]" />
    </svg>
  );
}
