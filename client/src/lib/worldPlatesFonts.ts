import type { PlateFontStyle } from './worldPlatesCatalog';

export interface PlateFontInfo {
  status: 'exact' | 'approx';
  officialName: string;
  renderedWith: string;
}

const DEFAULT_BY_STYLE: Record<PlateFontStyle, PlateFontInfo> = {
  fe: {
    status: 'exact',
    officialName: 'FE-Schrift',
    renderedWith: 'GL-Nummernschild',
  },
  din: {
    status: 'exact',
    officialName: 'DIN 1451',
    renderedWith: 'D-DIN',
  },
  pt: {
    status: 'approx',
    officialName: 'Portuguese statutory ratios',
    renderedWith: 'D-DIN',
  },
  uk: {
    status: 'approx',
    officialName: 'Charles Wright (DVLA)',
    renderedWith: 'Archivo',
  },
  na: {
    status: 'approx',
    officialName: 'Highway Gothic / state dies',
    renderedWith: 'Overpass',
  },
  gost: {
    status: 'approx',
    officialName: 'GOST R 50577',
    renderedWith: 'Roboto Condensed',
  },
  persian: {
    status: 'approx',
    officialName: 'Iranian Traffic script',
    renderedWith: 'Vazirmatn',
  },
  arabic: {
    status: 'approx',
    officialName: 'National Arabic plate dies',
    renderedWith: 'Noto Sans Arabic',
  },
  korean: {
    status: 'approx',
    officialName: 'MOLIT Korean plate font',
    renderedWith: 'Noto Sans KR',
  },
  thai: {
    status: 'approx',
    officialName: 'DLT Thai plate dies',
    renderedWith: 'Noto Sans Thai',
  },
};

/** Per-country overrides where official font differs from the shared style bucket. */
const FONT_OVERRIDES: Record<string, PlateFontInfo> = {
  // Exact FE-Schrift adopters (GL-Nummernschild matches official FE-Mittelschrift/Engschrift)
  DE: { status: 'exact', officialName: 'FE-Schrift', renderedWith: 'GL-Nummernschild' },
  BR: { status: 'exact', officialName: 'FE-Schrift (Mercosur)', renderedWith: 'GL-Nummernschild' },
  AR: { status: 'exact', officialName: 'FE-Schrift (Mercosur)', renderedWith: 'GL-Nummernschild' },
  UY: { status: 'exact', officialName: 'FE-Schrift (Mercosur)', renderedWith: 'GL-Nummernschild' },
  CL: { status: 'exact', officialName: 'FE-Schrift', renderedWith: 'GL-Nummernschild' },
  EC: { status: 'exact', officialName: 'FE-Schrift', renderedWith: 'GL-Nummernschild' },
  ID: { status: 'exact', officialName: 'FE-Schrift', renderedWith: 'GL-Nummernschild' },
  BA: { status: 'exact', officialName: 'FE-Schrift', renderedWith: 'GL-Nummernschild' },
  CY: { status: 'exact', officialName: 'FE-Schrift', renderedWith: 'GL-Nummernschild' },
  MD: { status: 'exact', officialName: 'FE-Schrift', renderedWith: 'GL-Nummernschild' },
  MT: { status: 'exact', officialName: 'FE-Schrift-derived', renderedWith: 'GL-Nummernschild' },

  // Custom national fonts approximated with FE-Schrift or D-DIN
  SK: { status: 'approx', officialName: 'QOD (2023 redesign)', renderedWith: 'GL-Nummernschild' },
  HU: { status: 'approx', officialName: 'HuLi (2022 redesign)', renderedWith: 'GL-Nummernschild' },
  PL: { status: 'exact', officialName: 'DIN 1451-derived', renderedWith: 'D-DIN Condensed' },
  FR: { status: 'approx', officialName: 'French SIV statutory font', renderedWith: 'D-DIN Condensed' },
  IT: { status: 'approx', officialName: 'Italian Ministry dies', renderedWith: 'D-DIN Condensed' },
  ES: { status: 'approx', officialName: 'Spanish statutory dies', renderedWith: 'D-DIN Condensed' },
  NL: { status: 'approx', officialName: 'Modified Gill Sans', renderedWith: 'D-DIN Condensed' },
  BE: { status: 'approx', officialName: 'Belgian DIV dies', renderedWith: 'D-DIN Condensed' },
  AT: { status: 'approx', officialName: 'Austrian statutory font', renderedWith: 'D-DIN Condensed' },
  CH: { status: 'approx', officialName: 'Swiss cantonal dies', renderedWith: 'D-DIN Condensed' },
  SE: { status: 'exact', officialName: 'DIN 1451-derived', renderedWith: 'D-DIN Condensed' },
  NO: { status: 'approx', officialName: 'Norwegian statutory font', renderedWith: 'D-DIN Condensed' },
  DK: { status: 'approx', officialName: 'Danish statutory font', renderedWith: 'D-DIN Condensed' },
  FI: { status: 'approx', officialName: 'Finnish statutory font', renderedWith: 'D-DIN Condensed' },
  EE: { status: 'approx', officialName: 'Estonian statutory font', renderedWith: 'D-DIN Condensed' },
  LV: { status: 'approx', officialName: 'Latvian Austria-derived', renderedWith: 'D-DIN Condensed' },
  LT: { status: 'approx', officialName: 'Lithuanian DIN-derived', renderedWith: 'D-DIN Condensed' },
  TR: { status: 'approx', officialName: 'Turkish statutory font', renderedWith: 'D-DIN Condensed' },
  IN: { status: 'approx', officialName: 'CMVR Rule 51 upright sans', renderedWith: 'D-DIN Condensed' },
  KZ: { status: 'approx', officialName: 'ST RK 986-2012 (DIN-derived)', renderedWith: 'D-DIN Condensed' },
  GR: { status: 'exact', officialName: 'DIN 1451 Engschrift', renderedWith: 'D-DIN Condensed' },
  RO: { status: 'exact', officialName: 'DIN 1451', renderedWith: 'D-DIN Condensed' },
  BG: { status: 'exact', officialName: 'DIN 1451-derived', renderedWith: 'D-DIN Condensed' },
  CZ: { status: 'exact', officialName: 'DIN 1451-derived', renderedWith: 'D-DIN Condensed' },
  HR: { status: 'exact', officialName: 'DIN 1451-derived', renderedWith: 'D-DIN Condensed' },
  SI: { status: 'exact', officialName: 'DIN 1451-derived', renderedWith: 'D-DIN Condensed' },
  RS: { status: 'exact', officialName: 'DIN 1451-derived', renderedWith: 'D-DIN Condensed' },
  ME: { status: 'exact', officialName: 'DIN 1451-derived', renderedWith: 'D-DIN Condensed' },
  MK: { status: 'exact', officialName: 'DIN 1451-derived', renderedWith: 'D-DIN Condensed' },
  UA: { status: 'exact', officialName: 'DIN 1451-derived', renderedWith: 'D-DIN Condensed' },
  AL: { status: 'approx', officialName: 'Albanian statutory font', renderedWith: 'D-DIN Condensed' },
  IE: { status: 'approx', officialName: 'Irish statutory font', renderedWith: 'D-DIN Condensed' },
  IS: { status: 'approx', officialName: 'Icelandic statutory font', renderedWith: 'D-DIN Condensed' },
  PT: { status: 'approx', officialName: 'Decreto-Lei 2/2020 ratios', renderedWith: 'D-DIN' },
  JP: { status: 'approx', officialName: 'Japanese stamped dies', renderedWith: 'Overpass' },
  CN: { status: 'approx', officialName: 'GA36-2007 dies', renderedWith: 'Overpass' },
  TH: { status: 'approx', officialName: 'DLT Thai plate dies', renderedWith: 'Noto Sans Thai' },
  TW: { status: 'approx', officialName: 'Taiwanese statutory dies', renderedWith: 'Overpass' },
  PE: { status: 'approx', officialName: 'MTC DS 017-2008 condensed dies', renderedWith: 'D-DIN Condensed' },
  NG: { status: 'approx', officialName: 'FRSC Lagos dies', renderedWith: 'D-DIN Condensed' },
};

export function getPlateFontInfo(code: string, fontStyle: PlateFontStyle = 'din'): PlateFontInfo {
  return FONT_OVERRIDES[code] ?? DEFAULT_BY_STYLE[fontStyle];
}
