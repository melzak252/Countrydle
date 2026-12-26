import type { WorldPlateCountry } from './worldPlatesCatalog';

export interface PlateGeoMeta {
  region: 'North America' | 'South America' | 'Europe' | 'Asia' | 'Africa' | 'Oceania';
  subregion: string;
  drivingSide: 'left' | 'right';
  capitalInitial: string;
  isTerritory?: boolean;
  plateTrivia: string;
}

/**
 * Curated non-obvious geography & plate-system hints (never repeats what is
 * already visible on the plate like size, aspect ratio, or front/rear colors).
 */
export const WORLD_PLATES_GEO_META: Record<string, PlateGeoMeta> = {
  // Europe
  PL: { region: 'Europe', subregion: 'Central Europe', drivingSide: 'right', capitalInitial: 'W', plateTrivia: 'The first 2–3 letters identify the county (powiat) or city where the vehicle was registered.' },
  DE: { region: 'Europe', subregion: 'Central Europe', drivingSide: 'right', capitalInitial: 'B', plateTrivia: 'Allows umlauts (Ä, Ö, Ü) in city prefixes and uses slashed zeros to prevent forgery.' },
  FR: { region: 'Europe', subregion: 'Western Europe', drivingSide: 'right', capitalInitial: 'P', plateTrivia: 'Drivers can choose ANY department number and matching regional logo on the right band regardless of where they live.' },
  IT: { region: 'Europe', subregion: 'Southern Europe', drivingSide: 'right', capitalInitial: 'R', plateTrivia: 'Modern plates omit the letters I, O, Q, and U from sequential combinations to avoid confusion.' },
  GB: { region: 'Europe', subregion: 'Northern Europe', drivingSide: 'left', capitalInitial: 'L', plateTrivia: 'The two digits encode the exact half-year registration period (changing every March and September).' },
  NL: { region: 'Europe', subregion: 'Western Europe', drivingSide: 'right', capitalInitial: 'A', plateTrivia: 'The plate stays with the car for life, even across owners.' },
  BE: { region: 'Europe', subregion: 'Western Europe', drivingSide: 'right', capitalInitial: 'B', plateTrivia: 'The plate stays with the owner (not the car), and the official government original always carries the embossed rear plate.' },
  LU: { region: 'Europe', subregion: 'Western Europe', drivingSide: 'right', capitalInitial: 'L', plateTrivia: 'The registration number stays with the vehicle owner, and personalized short plates are very common.' },
  ES: { region: 'Europe', subregion: 'Southern Europe', drivingSide: 'right', capitalInitial: 'M', plateTrivia: 'Since 2000, vowels and Ñ/Q are excluded from the 3-letter suffix to avoid spelling words.' },
  PT: { region: 'Europe', subregion: 'Southern Europe', drivingSide: 'right', capitalInitial: 'L', plateTrivia: 'Plates issued between 2005 and 2020 carried a yellow vertical date bar on the right edge before it was dropped.' },
  CH: { region: 'Europe', subregion: 'Central Europe', drivingSide: 'right', capitalInitial: 'B', plateTrivia: 'One owner can transfer a single pair of plates between two cars using quick-release frames (Wechselnummer).' },
  AT: { region: 'Europe', subregion: 'Central Europe', drivingSide: 'right', capitalInitial: 'V', plateTrivia: 'The first 1–2 letters represent the city or district (Bezirk), followed by the state coat of arms.' },
  SE: { region: 'Europe', subregion: 'Northern Europe', drivingSide: 'right', capitalInitial: 'S', plateTrivia: 'Since 2019, the final character can be a letter as well as a digit to expand available combinations.' },
  NO: { region: 'Europe', subregion: 'Northern Europe', drivingSide: 'right', capitalInitial: 'O', plateTrivia: 'Electric vehicles receive dedicated prefixes (such as EL, EK, EV, or EB) on standard white plates.' },
  DK: { region: 'Europe', subregion: 'Northern Europe', drivingSide: 'right', capitalInitial: 'C', plateTrivia: 'Commercial vans use yellow plates while cars registered partly for private/work use can carry split yellow/white plates.' },
  FI: { region: 'Europe', subregion: 'Northern Europe', drivingSide: 'right', capitalInitial: 'H', plateTrivia: 'Plates remain assigned to the vehicle permanently; a tiny Åland variant uses blue text.' },
  IS: { region: 'Europe', subregion: 'Northern Europe', drivingSide: 'right', capitalInitial: 'R', plateTrivia: 'Its inspection sticker sits right in the middle and is color-coded by the month the car must be checked.' },
  IE: { region: 'Europe', subregion: 'Western Europe', drivingSide: 'left', capitalInitial: 'D', plateTrivia: 'Since 2013, the first three digits split each year into half-years (e.g. ending in 1 or 2).' },
  CZ: { region: 'Europe', subregion: 'Central Europe', drivingSide: 'right', capitalInitial: 'P', plateTrivia: 'The first letter encodes the administrative region (kraj) where the car was first registered.' },
  SK: { region: 'Europe', subregion: 'Central Europe', drivingSide: 'right', capitalInitial: 'B', plateTrivia: 'Replaced district codes in 2023 with a single nationwide sequence featuring a modern slashed-zero typeface.' },
  HU: { region: 'Europe', subregion: 'Central Europe', drivingSide: 'right', capitalInitial: 'B', plateTrivia: 'Replaced the old 3-letter/3-digit format in 2022 with a 4-letter/3-digit series starting with vowels or consonants.' },
  RO: { region: 'Europe', subregion: 'Eastern Europe', drivingSide: 'right', capitalInitial: 'B', plateTrivia: 'The leading 1–2 letters denote the county (județ) or capital city.' },
  BG: { region: 'Europe', subregion: 'Southeastern Europe', drivingSide: 'right', capitalInitial: 'S', plateTrivia: 'Only uses the 12 Cyrillic letters that look visually identical to Latin characters.' },
  GR: { region: 'Europe', subregion: 'Southeastern Europe', drivingSide: 'right', capitalInitial: 'A', plateTrivia: 'Only uses the 14 Greek letters that look identical to Latin capital letters for international readability.' },
  HR: { region: 'Europe', subregion: 'Southeastern Europe', drivingSide: 'right', capitalInitial: 'Z', plateTrivia: 'Two letters indicate one of 34 registration towns, separated by the national checkered coat of arms.' },
  SI: { region: 'Europe', subregion: 'Central Europe', drivingSide: 'right', capitalInitial: 'L', plateTrivia: 'Allows drivers to transfer their municipal plate series across regions, displaying the coat of arms of that city.' },
  EE: { region: 'Europe', subregion: 'Northern Europe', drivingSide: 'right', capitalInitial: 'T', plateTrivia: 'Modern series dropped regional coding, though older letters originally identified counties.' },
  LV: { region: 'Europe', subregion: 'Northern Europe', drivingSide: 'right', capitalInitial: 'R', plateTrivia: 'Uses a strictly nationwide sequential system with no city or county codes.' },
  LT: { region: 'Europe', subregion: 'Northern Europe', drivingSide: 'right', capitalInitial: 'V', plateTrivia: 'Retired county codes in 2004 in favor of a purely random national 3-letter + 3-digit sequence.' },
  UA: { region: 'Europe', subregion: 'Eastern Europe', drivingSide: 'right', capitalInitial: 'K', plateTrivia: 'Uses only 12 Cyrillic letters shared with the Latin alphabet; electric cars get green-ink characters.' },
  RU: { region: 'Europe', subregion: 'Eastern Europe', drivingSide: 'right', capitalInitial: 'M', plateTrivia: 'Only 12 Cyrillic letters visually matching Latin are permitted; the right box encodes federal subjects (2–3 digits).' },
  TR: { region: 'Europe', subregion: 'Eastern Mediterranean', drivingSide: 'right', capitalInitial: 'A', plateTrivia: 'The leading 2-digit number (01–81) corresponds to the province in alphabetical order.' },
  AL: { region: 'Europe', subregion: 'Southeastern Europe', drivingSide: 'right', capitalInitial: 'T', plateTrivia: 'Adopted the dual-blue-band style in 2011, dropping regional prefixes entirely.' },
  RS: { region: 'Europe', subregion: 'Southeastern Europe', drivingSide: 'right', capitalInitial: 'B', plateTrivia: 'Pairs a Latin 2-letter municipality code with a tiny Cyrillic version underneath the coat of arms.' },
  CY: { region: 'Europe', subregion: 'Eastern Mediterranean', drivingSide: 'left', capitalInitial: 'N', plateTrivia: 'Adopted the Euroband in 2013 while keeping its British heritage of driving on the left.' },
  MT: { region: 'Europe', subregion: 'Southern Europe', drivingSide: 'left', capitalInitial: 'V', plateTrivia: 'The first letter on private plates actually encodes the month of the vehicle’s annual road-license renewal.' },
  BY: { region: 'Europe', subregion: 'Eastern Europe', drivingSide: 'right', capitalInitial: 'M', plateTrivia: 'The single final digit (1–7) identifies one of the country’s six regions or the capital city.' },
  MD: { region: 'Europe', subregion: 'Eastern Europe', drivingSide: 'right', capitalInitial: 'C', plateTrivia: 'Dropped regional prefixes in 2015 in favor of a nationwide 3-letter + 3-digit format.' },
  BA: { region: 'Europe', subregion: 'Southeastern Europe', drivingSide: 'right', capitalInitial: 'S', plateTrivia: 'Deliberately avoids regional codes and only uses 7 letters identical in Latin and Cyrillic.' },
  ME: { region: 'Europe', subregion: 'Southeastern Europe', drivingSide: 'right', capitalInitial: 'P', plateTrivia: 'The leading 2 letters identify one of the municipalities, separated from the serial by the national emblem.' },
  MK: { region: 'Europe', subregion: 'Southeastern Europe', drivingSide: 'right', capitalInitial: 'S', plateTrivia: 'Displays the city code in both Latin letters and tiny Cyrillic inside the red rectangular center stamp.' },
  MC: { region: 'Europe', subregion: 'Western Europe', drivingSide: 'right', capitalInitial: 'M', plateTrivia: 'Vehicles receive a small annual validation sticker along the right side of the rear plate.' },
  AD: { region: 'Europe', subregion: 'Southwestern Europe', drivingSide: 'right', capitalInitial: 'A', plateTrivia: 'Issued nationwide by a single national automobile club with one letter followed by four digits.' },
  GE: { region: 'Europe', subregion: 'Caucasus', drivingSide: 'right', capitalInitial: 'T', plateTrivia: 'Switched in 2014 from 3-letter regional codes to a European-style 2-3-2 hyphenated format.' },

  // North America
  US: { region: 'North America', subregion: 'North America', drivingSide: 'right', capitalInitial: 'W', plateTrivia: 'Each state issues its own design. Several states only require a rear plate.' },
  MX: { region: 'North America', subregion: 'North America', drivingSide: 'right', capitalInitial: 'M', plateTrivia: 'Serials follow a strict state-assigned alphabetical range and rotate periodic color/design updates.' },

  // South America
  BR: { region: 'South America', subregion: 'South America', drivingSide: 'right', capitalInitial: 'B', plateTrivia: 'Replaced city/state text on the plate in 2018 with a QR code and regional unified top band.' },
  AR: { region: 'South America', subregion: 'South America', drivingSide: 'right', capitalInitial: 'B', plateTrivia: 'Adopted the unified regional top bar in 2016, moving from the older black 3-letter/3-digit plate.' },
  UY: { region: 'South America', subregion: 'South America', drivingSide: 'right', capitalInitial: 'M', plateTrivia: 'The very first letter of the 3-letter block indicates the department (such as S for the capital).' },
  CL: { region: 'South America', subregion: 'South America', drivingSide: 'right', capitalInitial: 'S', plateTrivia: 'Adopted anti-forgery European lettering while excluding vowels from its 4-letter series.' },
  CO: { region: 'South America', subregion: 'South America', drivingSide: 'right', capitalInitial: 'B', plateTrivia: 'Private cars carry yellow plates while taxis, buses, and commercial vehicles use white plates.' },
  PE: { region: 'South America', subregion: 'South America', drivingSide: 'right', capitalInitial: 'L', plateTrivia: 'Uses an integrated hologram sticker on the windshield alongside a thin top accent band encoding the region.' },
  EC: { region: 'South America', subregion: 'South America', drivingSide: 'right', capitalInitial: 'Q', plateTrivia: 'The very first letter identifies the province where the vehicle is registered.' },

  // Asia
  JP: { region: 'Asia', subregion: 'East Asia', drivingSide: 'left', capitalInitial: 'T', plateTrivia: 'Rear plates are sealed to the vehicle with a stamped aluminum cap over the upper-left mounting bolt.' },
  CN: { region: 'Asia', subregion: 'East Asia', drivingSide: 'right', capitalInitial: 'B', plateTrivia: 'The first character is a single provincial abbreviation, and new-energy EVs receive green gradient plates.' },
  KR: { region: 'Asia', subregion: 'East Asia', drivingSide: 'right', capitalInitial: 'S', plateTrivia: 'Upgraded to 3 leading digits in 2019–2020 and introduced reflective plates with an anti-counterfeit left strip.' },
  TW: { region: 'Asia', subregion: 'East Asia', drivingSide: 'right', capitalInitial: 'T', plateTrivia: 'Switched from 6-character to 7-character plates in 2012, skipping digits like 4 due to cultural superstition.' },
  IN: { region: 'Asia', subregion: 'South Asia', drivingSide: 'left', capitalInitial: 'N', plateTrivia: 'The first two letters denote the state or union territory, followed by the 2-digit RTO office code.' },
  ID: { region: 'Asia', subregion: 'Southeast Asia', drivingSide: 'left', capitalInitial: 'J', plateTrivia: 'Displays the month and year the 5-year tax registration expires right underneath the main number.' },
  MY: { region: 'Asia', subregion: 'Southeast Asia', drivingSide: 'left', capitalInitial: 'K', plateTrivia: 'The leading letter identifies the state where the vehicle was originally registered.' },
  SG: { region: 'Asia', subregion: 'Southeast Asia', drivingSide: 'left', capitalInitial: 'S', plateTrivia: 'Ends with a mathematical checksum letter calculated from the preceding letters and digits.' },
  TH: { region: 'Asia', subregion: 'Southeast Asia', drivingSide: 'left', capitalInitial: 'B', plateTrivia: 'Prints the province name centered below the main registration number; taxis and commercial cars use distinct colors.' },
  AE: { region: 'Asia', subregion: 'Middle East', drivingSide: 'right', capitalInitial: 'A', plateTrivia: 'Each emirate issues its own design; low single- or double-digit numbers sell for millions at charity auctions.' },
  SA: { region: 'Asia', subregion: 'Middle East', drivingSide: 'right', capitalInitial: 'R', plateTrivia: 'Displays both Arabic and Latin versions of the exact same characters inside a four-quadrant layout.' },
  IR: { region: 'Asia', subregion: 'Middle East', drivingSide: 'right', capitalInitial: 'T', plateTrivia: 'The 2-digit number inside the right vertical box identifies the issuing province/city.' },
  PH: { region: 'Asia', subregion: 'Southeast Asia', drivingSide: 'right', capitalInitial: 'M', plateTrivia: 'The very last digit indicates the exact week/month of the year when annual registration must be renewed.' },
  VN: { region: 'Asia', subregion: 'Southeast Asia', drivingSide: 'right', capitalInitial: 'H', plateTrivia: 'The leading 2 digits represent the province or municipality, paired with a compact 2-line rear plate.' },
  HK: { region: 'Asia', subregion: 'East Asia', drivingSide: 'left', capitalInitial: 'H', isTerritory: true, plateTrivia: 'A Special Administrative Region of China whose auctions sell single-letter custom plates for millions.' },
  KZ: { region: 'Asia', subregion: 'Central Asia', drivingSide: 'right', capitalInitial: 'A', plateTrivia: 'Switched in 2012 to placing a 2-digit region code inside a dedicated vertical box on the right.' },

  // Africa
  EG: { region: 'Africa', subregion: 'North Africa', drivingSide: 'right', capitalInitial: 'C', plateTrivia: 'Top header color indicates vehicle category (light blue for private cars, orange for taxis, red for trucks).' },
  MA: { region: 'Africa', subregion: 'North Africa', drivingSide: 'right', capitalInitial: 'R', plateTrivia: 'The rightmost 1–2 digits identify the prefecture or province where the vehicle was registered.' },
  TN: { region: 'Africa', subregion: 'North Africa', drivingSide: 'right', capitalInitial: 'T', plateTrivia: 'Private cars use sequential series numbers separated from the 4-digit serial by a centered Arabic word.' },
  NG: { region: 'Africa', subregion: 'West Africa', drivingSide: 'right', capitalInitial: 'A', plateTrivia: 'The first three letters encode the local government area (LGA) within the state printed on the top bar.' },
  DZ: { region: 'Africa', subregion: 'North Africa', drivingSide: 'right', capitalInitial: 'A', plateTrivia: 'Purely numeric plates: the last 2 digits identify the wilaya (province), and the middle 3 digits encode vehicle type and year.' },
  GH: { region: 'Africa', subregion: 'West Africa', drivingSide: 'right', capitalInitial: 'A', plateTrivia: 'The final 2 digits after the hyphen indicate the year the vehicle was first registered.' },
  BW: { region: 'Africa', subregion: 'Southern Africa', drivingSide: 'left', capitalInitial: 'G', plateTrivia: 'Private registrations always begin with the letter B followed by 3 digits and 3 letters.' },

  // Oceania
  NZ: { region: 'Oceania', subregion: 'Oceania', drivingSide: 'left', capitalInitial: 'W', plateTrivia: 'Plates stay permanently with the car and use a crisp 6-character sequence without regional codes.' },
  FJ: { region: 'Oceania', subregion: 'Oceania', drivingSide: 'left', capitalInitial: 'S', plateTrivia: 'Uses a short nationwide sequence issued directly across the island archipelago.' },
};

export function getPlateRegion(country: WorldPlateCountry): PlateGeoMeta['region'] {
  return WORLD_PLATES_GEO_META[country.code]?.region ?? (country.continent === 'Americas' ? 'North America' : country.continent);
}
