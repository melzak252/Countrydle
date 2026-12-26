export type PlateContinent = 'Europe' | 'Americas' | 'Asia' | 'Africa' | 'Oceania';
export type PlateDifficulty = 'easy' | 'medium' | 'hard';
export type PlateFontStyle = 'din' | 'fe' | 'uk' | 'na' | 'gost' | 'pt' | 'persian' | 'arabic' | 'korean' | 'thai';

export interface MaskedSlotRow {
  groups: number[];
  separator?: string;
  compact?: boolean;
}

export interface PlateSideBand {
  color: string;
  /** Optional lower-half color for split two-tone bands (e.g. Ukraine blue over yellow) */
  bottomColor?: string;
  widthPct: number;
  hasMaskedCountryId?: boolean;
  hasMaskedEmblem?: boolean;
  hasStarsPlaceholder?: boolean;
  /** Two small yellow circles top/bottom on right band (legacy) */
  hasAccentDots?: boolean;
  /** Single yellow circle at top of right band (legacy) */
  hasTopAccentDot?: boolean;
  /** Hollow yellow ring with optional 2-digit year text (e.g. Italy right band) */
  hasTopAccentRing?: boolean;
  topAccentRingText?: string;
  /** Plain printed subcode text directly on band without hatch box (e.g. Italy 'AB') */
  subCodeLabel?: string;
  /** Empty white circle at bottom of right band (e.g. Albania 2011+ de facto plates) */
  hasBottomCircle?: boolean;
  /** Optional size multiplier for revealed country ID inside band (e.g. Albania larger AL) */
  countryIdScale?: number;
  /** Optional subtle center divider or seal bar inside white band (e.g. Saudi KSA) */
  hasCenterSeal?: boolean;
  inkColor?: string;
  emblemPosition?: 'top' | 'center' | 'bottom';
  hasMaskedSubCode?: boolean;
}

export interface PlateHeaderBar {
  color: string;
  heightPct: number;
  position: 'top' | 'bottom';
  hasMaskedLabel?: boolean;
  hasSubLabel?: boolean;
  /** Optional red-white-red horizontal triband (e.g. Austria KDV 1967 2.8/2.8/2.8 mm) */
  tribandColor?: string;
  tribandHeightMm?: number;
  tribandMarginMm?: number;
  emblemSide?: 'left' | 'right' | 'both';
  inkColor?: string;
}

export interface PlateInlineBadge {
  xPct: number;
  shape: 'circle' | 'shield' | 'rect' | 'diamond';
  stacked?: boolean;
  sizeRatio?: number;
  /** Optional subtle neutral/seal tint colors per badge (index 0 top, 1 bottom) */
  tintColors?: string[];
  /** Optional revealed seal styling so masked badges unmask cleanly after guess */
  revealedFill?: string;
  revealedStroke?: string;
  revealedLabel?: string;
  revealedTextColor?: string;
}

export interface PlateTemplate {
  widthMm: number;
  heightMm: number;
  bg: string;
  bgBottom?: string;
  ink: string;
  border: string;
  borderWeight?: number;
  /** Optional inset embossed inner frame (e.g. China GA 36-2018 white inner rim inside blue edge) */
  innerBorder?: { color: string; insetMm: number; widthMm: number; radiusMm?: number };
  radius?: number;
  fontStyle?: PlateFontStyle;
  /** Realistic non-identifying placeholder lines (zero country/city codes leaked!) */
  displayLines?: string[];
  /** Optional revealed text (same char width) replacing masked • placeholders on reveal */
  revealedDisplayLines?: string[];
  /** Guaranteed collision-free split around an inline seal/shield/sticker or vertical divider */
  splitDisplay?: {
    left: string;
    right: string;
    xPct: number;
    gapMm?: number;
  };
  /** Optional revealed split text replacing masked • placeholders on reveal */
  revealedSplitDisplay?: {
    left: string;
    right: string;
  };
  /** Right vertical box region code (e.g. Russia/Kazakhstan/Iran '00') */
  rightBoxCode?: string;
  /** Optional label above right vertical box (e.g. Iran 'ایران') */
  rightBoxHeaderLabel?: string;
  /** Optional vertical security hologram strip immediately right of leftBand (e.g. Denmark) */
  hologramStrip?: { widthPct: number; color?: string };
  /** Optional stacked 2-row date stamp centered in split gap (e.g. Cyprus '06' / '13') */
  stackedStamp?: { top: string; bottom: string };
  /** Optional horizontal character compression factor matching tall condensed dies (e.g. PE, NG) */
  charScaleX?: number;
  /** Optional cycling state-style background graphics (e.g. Mexico 32-state diversity) */
  mxStateTheme?: boolean;
  /** Optional background map watermark (e.g. Nigeria outline map) */
  watermark?: 'nigeria-map';
  /** Optional masked/revealed center divider strip (e.g. Saudi Arabia white KSA strip) */
  centerStrip?: {
    color: string;
    widthPct: number;
    inkColor?: string;
    revealedLabel?: string;
    hasMaskedEmblem?: boolean;
  };
  /** Render Russia/GOST smaller letters + taller central digits */
  gostMixedSize?: boolean;
  leftBand?: PlateSideBand;
  rightBand?: PlateSideBand;
  headerBar?: PlateHeaderBar;
  bottomBar?: PlateHeaderBar;
  inlineBadges?: PlateInlineBadge[];
  cornerFlagPlaceholder?: 'top-left' | 'top-right' | 'bottom-right';
  /** Optional small masked/revealed country ID badge in bottom-left corner (e.g. Brazil 'BR') */
  cornerBottomLeftId?: string;
  rows: MaskedSlotRow[];
  rowDivider?: boolean;
  verticalDividerPct?: number;
  /** Multiple vertical divider positions (e.g. Morocco 3-compartment plate) */
  verticalDividersPct?: number[];
  /** Optional 2-row split display for bilingual grids like Saudi Arabia */
  quadDisplay?: { topLeft: string; topRight: string; bottomLeft: string; bottomRight: string };
  revealedQuadDisplay?: { topLeft: string; topRight: string; bottomLeft: string; bottomRight: string };
  bolts?: 'corners' | 'top-two' | 'center-two' | 'none';
}

export interface WorldPlateCountry {
  code: string;
  name: string;
  aliases?: string[];
  continent: PlateContinent;
  difficulty: PlateDifficulty;
  revealedCountryId: string;
  sampleFormat: string;
  plateNote: string;
  hintClue: string;
  front: PlateTemplate;
  rear: PlateTemplate;
}

const EU_BAND_LEFT: PlateSideBand = {
  color: '#003399',
  widthPct: 10.5,
  hasStarsPlaceholder: true,
  hasMaskedCountryId: true,
  inkColor: '#ffffff',
};

const EU_BAND_RIGHT: PlateSideBand = {
  color: '#003399',
  widthPct: 9.5,
  hasMaskedEmblem: true,
  subCodeLabel: '00',
  inkColor: '#ffffff',
  emblemPosition: 'top',
};

const IT_BAND_RIGHT: PlateSideBand = {
  color: '#003399',
  widthPct: 9.2,
  hasTopAccentRing: true,
  topAccentRingText: '25',
  subCodeLabel: 'AB',
  inkColor: '#ffffff',
};

const euPlate = (overrides: Partial<PlateTemplate> & Pick<PlateTemplate, 'rows'>): PlateTemplate => ({
  widthMm: 520,
  heightMm: 110,
  bg: '#f7f7f5',
  ink: '#151515',
  border: '#1c1c1c',
  borderWeight: 1,
  radius: 6,
  fontStyle: 'din',
  leftBand: EU_BAND_LEFT,
  bolts: 'none',
  ...overrides,
});

const mercosurPlate = (bg: string, barColor: string, displayLines: string[], rows: MaskedSlotRow[]): PlateTemplate => ({
  widthMm: 400,
  heightMm: 130,
  bg,
  ink: '#161616',
  border: '#252525',
  radius: 5,
  fontStyle: 'fe',
  displayLines,
  headerBar: {
    color: barColor,
    heightPct: 24,
    position: 'top',
    hasMaskedLabel: true,
    emblemSide: 'both',
    inkColor: '#ffffff',
  },
  rows,
  bolts: 'top-two',
});

export const WORLD_PLATES_CATALOG: WorldPlateCountry[] = [
  // ===================== EUROPE =====================
  {
    code: 'PL',
    name: 'Poland',
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'PL',
    sampleFormat: 'XY 12345',
    plateNote: 'Standard 520×114 mm white EU plates with a blue left Euroband, black border, and a small holographic legalization sticker between prefix and serial.',
    hintClue: 'White EU pair with a small rectangular legalization sticker field between the 2-letter prefix and 5-digit serial.',
    front: euPlate({ heightMm: 114, splitDisplay: { left: 'XY', right: '12345', xPct: 37, gapMm: 22 }, rows: [{ groups: [2, 5], separator: ' ' }], inlineBadges: [{ xPct: 37, shape: 'rect', sizeRatio: 0.17 }] }),
    rear: euPlate({ heightMm: 114, splitDisplay: { left: 'XY', right: '12345', xPct: 37, gapMm: 22 }, rows: [{ groups: [2, 5], separator: ' ' }], inlineBadges: [{ xPct: 37, shape: 'rect', sizeRatio: 0.17 }] }),
  },
  {
    code: 'DE',
    name: 'Germany',
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'D',
    sampleFormat: 'XY AB 1234',
    plateNote: 'Germany uses anti-forgery FE-Schrift lettering. Front plates carry ONE state seal (emissions sticker dropped in 2010), while rear plates stack the HU inspection badge above the state seal.',
    hintClue: 'Geometric FE-Schrift font with 1 circular seal in front and 2 stacked circular seals in back.',
    front: euPlate({
      fontStyle: 'fe',
      splitDisplay: { left: 'XY', right: 'AB 1234', xPct: 35, gapMm: 24 },
      rows: [{ groups: [2, 2, 4], separator: ' ' }],
      inlineBadges: [{ xPct: 35, shape: 'circle', sizeRatio: 0.21, tintColors: ['#8c98a4'] }],
    }),
    rear: euPlate({
      fontStyle: 'fe',
      splitDisplay: { left: 'XY', right: 'AB 1234', xPct: 35, gapMm: 24 },
      rows: [{ groups: [2, 2, 4], separator: ' ' }],
      inlineBadges: [{ xPct: 35, shape: 'circle', stacked: true, sizeRatio: 0.21, tintColors: ['#d9a441', '#8c98a4'] }],
    }),
  },
  {
    code: 'FR',
    name: 'France',
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'F',
    sampleFormat: 'AB-123-CD',
    plateNote: 'French SIV plates are unmistakable: matching blue bands on BOTH left and right edges with a 2-3-2 hyphenated format.',
    hintClue: 'Matching blue vertical bands on both left and right edges around a hyphenated 2-3-2 code.',
    front: euPlate({ displayLines: ['AB-123-CD'], leftBand: EU_BAND_LEFT, rightBand: EU_BAND_RIGHT, rows: [{ groups: [2, 3, 2], separator: '-' }] }),
    rear: euPlate({ displayLines: ['AB-123-CD'], leftBand: EU_BAND_LEFT, rightBand: EU_BAND_RIGHT, rows: [{ groups: [2, 3, 2], separator: '-' }] }),
  },
  {
    code: 'IT',
    name: 'Italy',
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'I',
    sampleFormat: 'AB 123 CD',
    plateNote: 'Italy pairs dual blue side bands (hollow yellow year ring + optional 2-letter province code on the right) with a noticeably narrower FRONT plate (360×110 mm) than the 520×110 mm rear plate.',
    hintClue: 'Dual blue bands with a hollow yellow year ring on the right edge, and a much narrower front plate than rear.',
    front: euPlate({ widthMm: 360, heightMm: 110, displayLines: ['AB 123 CD'], leftBand: { ...EU_BAND_LEFT, widthPct: 11.8 }, rightBand: { ...IT_BAND_RIGHT, widthPct: 11.2 }, rows: [{ groups: [2, 3, 2], separator: ' ' }] }),
    rear: euPlate({ widthMm: 520, heightMm: 110, displayLines: ['AB 123 CD'], leftBand: { ...EU_BAND_LEFT, widthPct: 9.2 }, rightBand: { ...IT_BAND_RIGHT, widthPct: 9.0 }, rows: [{ groups: [2, 3, 2], separator: ' ' }] }),
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    aliases: ['UK', 'Britain', 'Great Britain', 'England'],
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'UK',
    sampleFormat: 'AB12 CDE',
    plateNote: 'The United Kingdom uses a bold wide Charles Wright-style font on a WHITE front plate and bright YELLOW rear plate, with no side band or heavy frame.',
    hintClue: 'Classic split pair: white in front, bright yellow in back, bold wide font grouped 4–3 with no blue side band.',
    front: { widthMm: 520, heightMm: 111, fontStyle: 'uk', displayLines: ['AB12 CDE'], bg: '#f6f6f2', ink: '#141414', border: '#cfcfc9', radius: 5, rows: [{ groups: [4, 3], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 111, fontStyle: 'uk', displayLines: ['AB12 CDE'], bg: '#f2c21a', ink: '#141414', border: '#cfa30c', radius: 5, rows: [{ groups: [4, 3], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'NL',
    name: 'Netherlands',
    aliases: ['Holland'],
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'NL',
    sampleFormat: 'ABC-12-D',
    plateNote: 'The Netherlands uses bright yellow flat-printed plates on both front and rear with a blue left Euroband. Sidecode 11 (since June 2024) uses XXX-99-X.',
    hintClue: 'Yellow background on both front and rear paired with a blue left Euroband and hyphenated 3-2-1 code.',
    front: euPlate({ displayLines: ['ABC-12-D'], bg: '#f0b817', border: '#1d1d1d', rows: [{ groups: [3, 2, 1], separator: '-' }] }),
    rear: euPlate({ displayLines: ['ABC-12-D'], bg: '#f0b817', border: '#1d1d1d', rows: [{ groups: [3, 2, 1], separator: '-' }] }),
  },
  {
    code: 'BE',
    name: 'Belgium',
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'B',
    sampleFormat: '2-ABC-123',
    plateNote: 'Belgium stands out in Europe with ruby-RED characters and matching red border on white (current series since 2021 starts with 2).',
    hintClue: 'White EU-style plate instantly recognized by its ruby-red characters and matching red outer border.',
    front: euPlate({ displayLines: ['2-ABC-123'], bg: '#fafafa', ink: '#9e1b24', border: '#9e1b24', borderWeight: 1.5, rows: [{ groups: [1, 3, 3], separator: '-' }] }),
    rear: euPlate({ displayLines: ['2-ABC-123'], bg: '#fafafa', ink: '#9e1b24', border: '#9e1b24', borderWeight: 1.5, rows: [{ groups: [1, 3, 3], separator: '-' }] }),
  },
  {
    code: 'LU',
    name: 'Luxembourg',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'L',
    sampleFormat: 'AB 1234',
    plateNote: 'Luxembourg uses yellow front and rear plates with a blue left Euroband and a short 2-letter + 4-digit format without hyphens.',
    hintClue: 'Yellow EU pair on both front and rear with a shorter 2 + 4 space-separated layout (no dashes).',
    front: euPlate({ displayLines: ['AB 1234'], bg: '#f5ce2c', border: '#2a2a2a', rows: [{ groups: [2, 4], separator: ' ' }] }),
    rear: euPlate({ displayLines: ['AB 1234'], bg: '#f5ce2c', border: '#2a2a2a', rows: [{ groups: [2, 4], separator: ' ' }] }),
  },
  {
    code: 'ES',
    name: 'Spain',
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'E',
    sampleFormat: '1234 BCD',
    plateNote: 'Spain uses clean borderless white EU plates with a blue left Euroband and a 4-digit + 3-letter format (digits first, no hyphens).',
    hintClue: 'Borderless white EU plate with digits FIRST in a 4-then-3 layout and no right band.',
    front: euPlate({ displayLines: ['1234 BCD'], border: 'transparent', borderWeight: 0, rows: [{ groups: [4, 3], separator: ' ' }] }),
    rear: euPlate({ displayLines: ['1234 BCD'], border: 'transparent', borderWeight: 0, rows: [{ groups: [4, 3], separator: ' ' }] }),
  },
  {
    code: 'PT',
    name: 'Portugal',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'P',
    sampleFormat: 'AB 12 CD',
    plateNote: 'Post-2020 Portuguese plates (Decreto-Lei 2/2020) dropped hyphens and the old yellow date strip, using wide 75 mm characters in a 2–2–2 layout inside a 5 mm black border.',
    hintClue: 'Modern wide-lettered white EU plate grouped 2–2–2 with no hyphens and no yellow side strip.',
    front: euPlate({ fontStyle: 'pt', displayLines: ['AB 12 CD'], leftBand: { ...EU_BAND_LEFT, widthPct: 8.8 }, border: '#151515', borderWeight: 1.8, radius: 10, rows: [{ groups: [2, 2, 2], separator: ' ' }] }),
    rear: euPlate({ fontStyle: 'pt', displayLines: ['AB 12 CD'], leftBand: { ...EU_BAND_LEFT, widthPct: 8.8 }, border: '#151515', borderWeight: 1.8, radius: 10, rows: [{ groups: [2, 2, 2], separator: ' ' }] }),
  },
  {
    code: 'CH',
    name: 'Switzerland',
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'CH',
    sampleFormat: 'XY · 12345',
    plateNote: 'Switzerland has no blue EU band, a tiny 300×80 mm FRONT plate, and a 500×110 mm rear plate flanked by two small shields (Swiss cross + canton) with a raised center dot.',
    hintClue: 'No blue band; tiny narrow front plate (300×80 mm) paired with a wider rear plate carrying two side shields and a dot.',
    front: { widthMm: 300, heightMm: 80, fontStyle: 'din', displayLines: ['XY · 12345'], bg: '#f7f7f5', ink: '#141414', border: '#1f1f1f', radius: 4, rows: [{ groups: [2, 5], separator: '·', compact: true }], bolts: 'none' },
    rear: { widthMm: 500, heightMm: 110, fontStyle: 'din', displayLines: ['XY · 12345'], bg: '#f7f7f5', ink: '#141414', border: '#1f1f1f', radius: 4, inlineBadges: [{ xPct: 7.5, shape: 'shield' }, { xPct: 92.5, shape: 'shield' }], rows: [{ groups: [2, 5], separator: '·' }], bolts: 'none' },
  },
  {
    code: 'AT',
    name: 'Austria',
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'A',
    sampleFormat: 'X 123 AB',
    plateNote: 'Austria puts red-white-red horizontal tribands (2.8 / 2.8 / 2.8 mm each) along the top and bottom edges only, with no red side frame, plus a state shield after the prefix.',
    hintClue: 'White 520×120 mm EU plate with red-white-red top and bottom stripes, no side border, and a shield after the prefix.',
    front: euPlate({
      heightMm: 120,
      splitDisplay: { left: 'X', right: '123 AB', xPct: 33, gapMm: 24 },
      border: 'transparent',
      borderWeight: 0,
      headerBar: { color: 'transparent', heightPct: 10, position: 'top', tribandColor: '#c41e2e', tribandHeightMm: 8.4, tribandMarginMm: 0 },
      bottomBar: { color: 'transparent', heightPct: 10, position: 'bottom', tribandColor: '#c41e2e', tribandHeightMm: 8.4, tribandMarginMm: 0 },
      inlineBadges: [{ xPct: 33, shape: 'shield', sizeRatio: 0.21 }],
      rows: [{ groups: [1, 3, 2], separator: ' ' }],
    }),
    rear: euPlate({
      heightMm: 120,
      splitDisplay: { left: 'X', right: '123 AB', xPct: 33, gapMm: 24 },
      border: 'transparent',
      borderWeight: 0,
      headerBar: { color: 'transparent', heightPct: 10, position: 'top', tribandColor: '#c41e2e', tribandHeightMm: 8.4, tribandMarginMm: 0 },
      bottomBar: { color: 'transparent', heightPct: 10, position: 'bottom', tribandColor: '#c41e2e', tribandHeightMm: 8.4, tribandMarginMm: 0 },
      inlineBadges: [{ xPct: 33, shape: 'shield', sizeRatio: 0.21 }],
      rows: [{ groups: [1, 3, 2], separator: ' ' }],
    }),
  },
  {
    code: 'SE',
    name: 'Sweden',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'S',
    sampleFormat: 'ABC 12D',
    plateNote: 'Sweden uses clean white 520×110 mm EU plates with 3 letters followed by 2 digits + 1 letter/digit and no center stickers.',
    hintClue: 'Clean white EU plate with 3 letters followed by a 3-character alphanumeric block and no center seals.',
    front: euPlate({ displayLines: ['ABC 12D'], border: '#1c1c1c', rows: [{ groups: [3, 3], separator: ' ' }] }),
    rear: euPlate({ displayLines: ['ABC 12D'], border: '#1c1c1c', rows: [{ groups: [3, 3], separator: ' ' }] }),
  },
  {
    code: 'NO',
    name: 'Norway',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'N',
    sampleFormat: 'AB 12345',
    plateNote: 'Norway uses a slightly lighter blue left band (with a small flag placeholder instead of EU stars) and a clean 2-letter + 5-digit layout.',
    hintClue: 'White plate with a lighter blue left band (flag box instead of EU stars) and a clean 2-letter + 5-digit format.',
    front: euPlate({ displayLines: ['AB 12345'], leftBand: { color: '#0056b3', widthPct: 9.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#fff', emblemPosition: 'top' }, rows: [{ groups: [2, 5], separator: ' ' }] }),
    rear: euPlate({ displayLines: ['AB 12345'], leftBand: { color: '#0056b3', widthPct: 9.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#fff', emblemPosition: 'top' }, rows: [{ groups: [2, 5], separator: ' ' }] }),
  },
  {
    code: 'DK',
    name: 'Denmark',
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'DK',
    sampleFormat: 'AB 12 345',
    plateNote: 'Standard Danish private plates (504×120 mm) have a crisp RED outer frame, blue left Euroband, and a vertical silver/grey security hologram stripe directly next to it.',
    hintClue: 'White plate inside a thin red border with a blue left Euroband, a narrow silver/grey hologram stripe, and 2-2-3 spacing.',
    front: euPlate({ widthMm: 504, heightMm: 120, displayLines: ['AB 12 345'], border: '#c62828', borderWeight: 1.8, hologramStrip: { widthPct: 2.4 }, rows: [{ groups: [2, 2, 3], separator: ' ' }] }),
    rear: euPlate({ widthMm: 504, heightMm: 120, displayLines: ['AB 12 345'], border: '#c62828', borderWeight: 1.8, hologramStrip: { widthPct: 2.4 }, rows: [{ groups: [2, 2, 3], separator: ' ' }] }),
  },
  {
    code: 'FI',
    name: 'Finland',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'FIN',
    sampleFormat: 'ABC-123',
    plateNote: 'Finland uses 442×118 mm white EU plates with a classic 3-letter, short thick square dash (12.5×13.5 mm), and 3-digit layout.',
    hintClue: 'Shorter 442×118 mm EU plate with a thick near-square hyphen between ABC and 123.',
    front: euPlate({ widthMm: 442, heightMm: 118, displayLines: ['ABC-123'], leftBand: { ...EU_BAND_LEFT, widthPct: 12 }, rows: [{ groups: [3, 3], separator: '-' }] }),
    rear: euPlate({ widthMm: 442, heightMm: 118, displayLines: ['ABC-123'], leftBand: { ...EU_BAND_LEFT, widthPct: 12 }, rows: [{ groups: [3, 3], separator: '-' }] }),
  },
  {
    code: 'IS',
    name: 'Iceland',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'IS',
    sampleFormat: 'AB C12',
    plateNote: 'Iceland is NOT in the EU: its plates have NO blue left strip, placing the flag above black IS text directly on white, with official blue #02529C letters and border plus a square inspection sticker.',
    hintClue: 'White non-EU plate (no blue left band) with dark-blue characters, matching border, and a square inspection sticker in the middle.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'din', splitDisplay: { left: 'AB', right: 'C12', xPct: 48, gapMm: 22 }, bg: '#f8f9fa', ink: '#02529c', border: '#02529c', borderWeight: 1.3, radius: 5, leftBand: { color: '#f8f9fa', widthPct: 11.5, hasMaskedEmblem: true, hasMaskedCountryId: true, countryIdScale: 1.15, inkColor: '#141414', emblemPosition: 'top' }, inlineBadges: [{ xPct: 48, shape: 'rect', sizeRatio: 0.24, tintColors: ['#facc15'] }], rows: [{ groups: [2, 3], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'din', splitDisplay: { left: 'AB', right: 'C12', xPct: 48, gapMm: 22 }, bg: '#f8f9fa', ink: '#02529c', border: '#02529c', borderWeight: 1.3, radius: 5, leftBand: { color: '#f8f9fa', widthPct: 11.5, hasMaskedEmblem: true, hasMaskedCountryId: true, countryIdScale: 1.15, inkColor: '#141414', emblemPosition: 'top' }, inlineBadges: [{ xPct: 48, shape: 'rect', sizeRatio: 0.24, tintColors: ['#facc15'] }], rows: [{ groups: [2, 3], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'IE',
    name: 'Ireland',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'IRL',
    sampleFormat: '123-XY-1234',
    plateNote: 'Ireland uses a 3-part hyphenated format (year, county, serial) with the Irish-language county name centered along the top edge.',
    hintClue: 'White EU plate with a small masked county-name header along the top and a 3-2-4 hyphenated code.',
    front: euPlate({ displayLines: ['123-XY-1234'], border: '#1e1e1e', headerBar: { color: '#f7f7f5', heightPct: 19, position: 'top', hasMaskedLabel: true, inkColor: '#151515' }, rows: [{ groups: [3, 2, 4], separator: '-' }] }),
    rear: euPlate({ displayLines: ['123-XY-1234'], border: '#1e1e1e', headerBar: { color: '#f7f7f5', heightPct: 19, position: 'top', hasMaskedLabel: true, inkColor: '#151515' }, rows: [{ groups: [3, 2, 4], separator: '-' }] }),
  },
  {
    code: 'CZ',
    name: 'Czechia',
    aliases: ['Czech Republic'],
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'CZ',
    sampleFormat: '1AB 2345',
    plateNote: 'Czechia leaves the FRONT plate clean between blocks, while the REAR plate displays vertically stacked circular inspection stickers (classic red STK on top, green ME emissions below; green was retired in 2015).',
    hintClue: 'Standard white EU plate (1AB 2345): front plate is blank between blocks, rear carries two vertically stacked sticker circles.',
    front: euPlate({ splitDisplay: { left: '1AB', right: '2345', xPct: 47, gapMm: 22 }, rows: [{ groups: [3, 4], separator: ' ' }] }),
    rear: euPlate({ splitDisplay: { left: '1AB', right: '2345', xPct: 47, gapMm: 22 }, rows: [{ groups: [3, 4], separator: ' ' }], inlineBadges: [{ xPct: 47, shape: 'circle', stacked: true, sizeRatio: 0.175, tintColors: ['#d62828', '#16a34a'] }] }),
  },
  {
    code: 'SK',
    name: 'Slovakia',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'SK',
    sampleFormat: 'AB 123CD',
    plateNote: 'Slovakia’s 2023+ redesign uses the sleek QOD typeface and keeps the modernized national coat of arms inline between the first two letters and 123CD (no hyphen).',
    hintClue: 'Geometric EU plate with a shield between the 2-letter prefix and a 3-digit + 2-letter block (no hyphen).',
    front: euPlate({ fontStyle: 'fe', splitDisplay: { left: 'AB', right: '123CD', xPct: 35, gapMm: 22 }, inlineBadges: [{ xPct: 35, shape: 'shield', sizeRatio: 0.21 }], rows: [{ groups: [2, 5], separator: ' ' }] }),
    rear: euPlate({ fontStyle: 'fe', splitDisplay: { left: 'AB', right: '123CD', xPct: 35, gapMm: 22 }, inlineBadges: [{ xPct: 35, shape: 'shield', sizeRatio: 0.21 }], rows: [{ groups: [2, 5], separator: ' ' }] }),
  },
  {
    code: 'HU',
    name: 'Hungary',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'H',
    sampleFormat: 'AA AB-123',
    plateNote: 'Modern 2022+ Hungarian plates split 2 letters, a coat-of-arms shield, then 2 letters and 3 digits with a hyphen in tall 77 mm characters.',
    hintClue: 'White EU plate with tall 2-2-3 characters, a hyphen before the final 3 digits, and a shield after the first two letters.',
    front: euPlate({ fontStyle: 'fe', splitDisplay: { left: 'AA', right: 'AB-123', xPct: 37, gapMm: 18 }, inlineBadges: [{ xPct: 37, shape: 'shield', sizeRatio: 0.2 }], rows: [{ groups: [2, 2, 3], separator: '-' }] }),
    rear: euPlate({ fontStyle: 'fe', splitDisplay: { left: 'AA', right: 'AB-123', xPct: 37, gapMm: 18 }, inlineBadges: [{ xPct: 37, shape: 'shield', sizeRatio: 0.2 }], rows: [{ groups: [2, 2, 3], separator: '-' }] }),
  },
  {
    code: 'RO',
    name: 'Romania',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'RO',
    sampleFormat: 'XY 12 ABC',
    plateNote: 'Romania uses white EU plates with a clean 2-letter + 2-digit + 3-letter space-separated pattern.',
    hintClue: 'Clean white EU plate with three space-separated blocks: 2 letters, 2 digits, 3 letters.',
    front: euPlate({ displayLines: ['XY 12 ABC'], border: '#202020', rows: [{ groups: [2, 2, 3], separator: ' ' }] }),
    rear: euPlate({ displayLines: ['XY 12 ABC'], border: '#202020', rows: [{ groups: [2, 2, 3], separator: ' ' }] }),
  },
  {
    code: 'BG',
    name: 'Bulgaria',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'BG',
    sampleFormat: 'XY 1234 AB',
    plateNote: 'Bulgaria uses symmetric 2-letter + 4-digit + 2-letter EU plates (using Cyrillic letters shared with Latin).',
    hintClue: 'Symmetric 2–4–2 spacing on a white EU plate with a blue left Euroband.',
    front: euPlate({ displayLines: ['XY 1234 AB'], border: '#202020', rows: [{ groups: [2, 4, 2], separator: ' ' }] }),
    rear: euPlate({ displayLines: ['XY 1234 AB'], border: '#202020', rows: [{ groups: [2, 4, 2], separator: ' ' }] }),
  },
  {
    code: 'GR',
    name: 'Greece',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'GR',
    sampleFormat: 'ABC-1234',
    plateNote: 'Greece uses standard white 520×110 mm EU plates with 3 letters (shared by Greek and Latin alphabets), a hyphen with a subtle 30 mm embossed state seal directly above it, and 4 digits.',
    hintClue: 'White EU plate with a 3-letter, hyphen, 4-digit layout and a small circular embossed seal above the hyphen.',
    front: euPlate({ displayLines: ['ABC-1234'], border: '#222222', splitDisplay: { left: 'ABC', right: '1234', xPct: 47, gapMm: 18 }, inlineBadges: [{ xPct: 47, shape: 'circle', sizeRatio: 0.14 }], rows: [{ groups: [3, 4], separator: '-' }] }),
    rear: euPlate({ displayLines: ['ABC-1234'], border: '#222222', splitDisplay: { left: 'ABC', right: '1234', xPct: 47, gapMm: 18 }, inlineBadges: [{ xPct: 47, shape: 'circle', sizeRatio: 0.14 }], rows: [{ groups: [3, 4], separator: '-' }] }),
  },
  {
    code: 'HR',
    name: 'Croatia',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'HR',
    sampleFormat: 'XY 1234-AB',
    plateNote: 'Standard Croatian private plates use a clean BLACK border (unlike export plates), blue EU left band, and the coat-of-arms shield between the 2-letter city code and the 4-hyphen-2 serial.',
    hintClue: 'White EU plate with a clean black border and a shield placeholder right before a 4-hyphen-2 serial.',
    front: euPlate({ splitDisplay: { left: 'XY', right: '1234-AB', xPct: 35, gapMm: 24 }, border: '#1d1d1d', inlineBadges: [{ xPct: 35, shape: 'shield', sizeRatio: 0.21 }], rows: [{ groups: [2, 4, 2], separator: '-' }] }),
    rear: euPlate({ splitDisplay: { left: 'XY', right: '1234-AB', xPct: 35, gapMm: 24 }, border: '#1d1d1d', inlineBadges: [{ xPct: 35, shape: 'shield', sizeRatio: 0.21 }], rows: [{ groups: [2, 4, 2], separator: '-' }] }),
  },
  {
    code: 'SI',
    name: 'Slovenia',
    continent: 'Europe',
    difficulty: 'hard',
    revealedCountryId: 'SLO',
    sampleFormat: 'XY AB-123',
    plateNote: 'Slovenia frames its standard white EU plate with a distinctive thin GREEN outer border and places a municipal crest placeholder after the 2-letter city prefix.',
    hintClue: 'White EU plate uniquely framed by a thin GREEN border plus a shield placeholder after the 2-letter prefix.',
    front: euPlate({ heightMm: 120, splitDisplay: { left: 'XY', right: 'AB-123', xPct: 36, gapMm: 24 }, border: '#1e7e34', borderWeight: 1.8, inlineBadges: [{ xPct: 36, shape: 'shield', sizeRatio: 0.2 }], rows: [{ groups: [2, 2, 3], separator: '-' }] }),
    rear: euPlate({ heightMm: 120, splitDisplay: { left: 'XY', right: 'AB-123', xPct: 36, gapMm: 24 }, border: '#1e7e34', borderWeight: 1.8, inlineBadges: [{ xPct: 36, shape: 'shield', sizeRatio: 0.2 }], rows: [{ groups: [2, 2, 3], separator: '-' }] }),
  },
  {
    code: 'EE',
    name: 'Estonia',
    continent: 'Europe',
    difficulty: 'hard',
    revealedCountryId: 'EST',
    sampleFormat: '123 ABC',
    plateNote: 'Estonia puts 3 digits before 3 letters (`123 ABC`), the reverse of Sweden.',
    hintClue: 'Clean white EU plate with 3 digits FIRST followed by 3 letters.',
    front: euPlate({ heightMm: 113, displayLines: ['123 ABC'], border: '#1d1d1d', rows: [{ groups: [3, 3], separator: ' ' }] }),
    rear: euPlate({ heightMm: 113, displayLines: ['123 ABC'], border: '#1d1d1d', rows: [{ groups: [3, 3], separator: ' ' }] }),
  },
  {
    code: 'LV',
    name: 'Latvia',
    continent: 'Europe',
    difficulty: 'hard',
    revealedCountryId: 'LV',
    sampleFormat: 'AB-1234',
    plateNote: 'Latvia uses a crisp 2-letter, hyphen, 4-digit white EU plate with no inline seals.',
    hintClue: 'White EU plate with just six characters arranged 2 letters, hyphen, 4 digits.',
    front: euPlate({ displayLines: ['AB-1234'], border: '#202020', rows: [{ groups: [2, 4], separator: '-' }] }),
    rear: euPlate({ displayLines: ['AB-1234'], border: '#202020', rows: [{ groups: [2, 4], separator: '-' }] }),
  },
  {
    code: 'LT',
    name: 'Lithuania',
    continent: 'Europe',
    difficulty: 'hard',
    revealedCountryId: 'LT',
    sampleFormat: 'ABC 123',
    plateNote: 'Since October 2023 Lithuania places its Vytis coat of arms on the left between the blue EU band and ABC 123 (the old central sticker was removed in 2018).',
    hintClue: 'White EU plate with a coat-of-arms shield immediately right of the blue band before ABC 123.',
    front: euPlate({ displayLines: ['ABC 123'], border: '#202020', inlineBadges: [{ xPct: 14.5, shape: 'shield', sizeRatio: 0.23 }], rows: [{ groups: [3, 3], separator: ' ' }] }),
    rear: euPlate({ displayLines: ['ABC 123'], border: '#202020', inlineBadges: [{ xPct: 14.5, shape: 'shield', sizeRatio: 0.23 }], rows: [{ groups: [3, 3], separator: ' ' }] }),
  },
  {
    code: 'UA',
    name: 'Ukraine',
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'UA',
    sampleFormat: 'AB 1234 CD',
    plateNote: 'Since 2015 Ukraine uses a solid BLUE vertical left band (flag on top, white UA below, no EU stars) beside a white 520×112 mm 2-4-2 plate.',
    hintClue: 'White European plate with a solid blue left band carrying the flag and ID (no EU stars) beside AB 1234 CD.',
    front: {
      widthMm: 520, heightMm: 112, fontStyle: 'din', displayLines: ['AB 1234 CD'], bg: '#f7f7f5', ink: '#151515', border: '#1c1c1c', radius: 5,
      leftBand: { color: '#003399', widthPct: 10.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#fff', emblemPosition: 'top' },
      rows: [{ groups: [2, 4, 2], separator: ' ' }], bolts: 'none',
    },
    rear: {
      widthMm: 520, heightMm: 112, fontStyle: 'din', displayLines: ['AB 1234 CD'], bg: '#f7f7f5', ink: '#151515', border: '#1c1c1c', radius: 5,
      leftBand: { color: '#003399', widthPct: 10.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#fff', emblemPosition: 'top' },
      rows: [{ groups: [2, 4, 2], separator: ' ' }], bolts: 'none',
    },
  },
  {
    code: 'RU',
    name: 'Russia',
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'RUS',
    sampleFormat: 'А 123 ВС | 00',
    plateNote: 'Russia follows GOST R 50577: only the 12 Cyrillic letters matching Latin (А, В, Е, К, М, Н, О, Р, С, Т, У, Х) are used, 58 mm letters share the baseline with 76 mm digits, and the right box holds 58 mm region digits above RUS and the flag.',
    hintClue: 'Smaller letters flanking 3 taller digits on one baseline, with a right box holding region digits above a masked ID and flag.',
    front: { widthMm: 520, heightMm: 112, fontStyle: 'gost', gostMixedSize: true, displayLines: ['А 123 ВС'], rightBoxCode: '00', bg: '#f7f7f5', ink: '#141414', border: '#1c1c1c', radius: 5, verticalDividerPct: 76, cornerFlagPlaceholder: 'bottom-right', rows: [{ groups: [1, 3, 2], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 112, fontStyle: 'gost', gostMixedSize: true, displayLines: ['А 123 ВС'], rightBoxCode: '00', bg: '#f7f7f5', ink: '#141414', border: '#1c1c1c', radius: 5, verticalDividerPct: 76, cornerFlagPlaceholder: 'bottom-right', rows: [{ groups: [1, 3, 2], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'TR',
    name: 'Turkey',
    aliases: ['Türkiye'],
    continent: 'Europe',
    difficulty: 'easy',
    revealedCountryId: 'TR',
    sampleFormat: '00 ABC 123',
    plateNote: 'Turkey uses a solid blue left band (no EU stars) beside a white 520×110 mm plate starting with a 2-digit province code.',
    hintClue: 'Solid blue left band without EU stars on a white plate starting with 2 digits, then 3 letters, then 3 digits.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['00 ABC 123'], bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedCountryId: true, inkColor: '#fff' }, rows: [{ groups: [2, 3, 3], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['00 ABC 123'], bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedCountryId: true, inkColor: '#fff' }, rows: [{ groups: [2, 3, 3], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'AL',
    name: 'Albania',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'AL',
    sampleFormat: 'AB 123 CD',
    plateNote: 'Since 2011 Albania uses dual blue side bands on full-width 520×110 mm front AND rear plates: white double-headed eagle above bold AL on the left, and a blank white circle on the right.',
    hintClue: 'Full-width 520×110 mm plate with dual blue side bands, a left emblem above the country code, and a blank circle at the bottom right.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['AB 123 CD'], bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedEmblem: true, hasMaskedCountryId: true, countryIdScale: 1.45, inkColor: '#fff', emblemPosition: 'top' }, rightBand: { color: '#003399', widthPct: 9.5, hasBottomCircle: true, inkColor: '#fff' }, rows: [{ groups: [2, 3, 2], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['AB 123 CD'], bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedEmblem: true, hasMaskedCountryId: true, countryIdScale: 1.45, inkColor: '#fff', emblemPosition: 'top' }, rightBand: { color: '#003399', widthPct: 9.5, hasBottomCircle: true, inkColor: '#fff' }, rows: [{ groups: [2, 3, 2], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'RS',
    name: 'Serbia',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'SRB',
    sampleFormat: 'XY 123-AB',
    plateNote: 'Serbia pairs a solid blue SRB left band (no EU stars) with a red Serbian-cross coat-of-arms shield and small Cyrillic city letters underneath it.',
    hintClue: 'Solid blue left band (no EU stars) plus a shield badge splitting the 2-letter prefix from a 3-hyphen-2 serial.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'din', splitDisplay: { left: 'XY', right: '123-AB', xPct: 36, gapMm: 24 }, bg: '#f7f7f5', ink: '#151515', border: '#1c1c1c', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedCountryId: true, inkColor: '#fff' }, inlineBadges: [{ xPct: 36, shape: 'shield', sizeRatio: 0.2, tintColors: ['#c6363c'] }], rows: [{ groups: [2, 3, 2], separator: '-' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'din', splitDisplay: { left: 'XY', right: '123-AB', xPct: 36, gapMm: 24 }, bg: '#f7f7f5', ink: '#151515', border: '#1c1c1c', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedCountryId: true, inkColor: '#fff' }, inlineBadges: [{ xPct: 36, shape: 'shield', sizeRatio: 0.2, tintColors: ['#c6363c'] }], rows: [{ groups: [2, 3, 2], separator: '-' }], bolts: 'none' },
  },
  {
    code: 'CY',
    name: 'Cyprus',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'CY',
    sampleFormat: 'ABC 123',
    plateNote: 'Since June 2013 Cyprus uses WHITE front and rear plates in FE-Schrift with a stacked 4-digit month/year stamp (first registration date) between ABC and 123.',
    hintClue: 'White EU plate in FE-Schrift (ABC 123) with a small vertically stacked 2-row date stamp between letters and digits.',
    front: euPlate({ fontStyle: 'fe', splitDisplay: { left: 'ABC', right: '123', xPct: 50, gapMm: 22 }, stackedStamp: { top: '06', bottom: '13' }, bg: '#f7f7f5', rows: [{ groups: [3, 3], separator: ' ' }] }),
    rear: euPlate({ fontStyle: 'fe', splitDisplay: { left: 'ABC', right: '123', xPct: 50, gapMm: 22 }, stackedStamp: { top: '06', bottom: '13' }, bg: '#f7f7f5', rows: [{ groups: [3, 3], separator: ' ' }] }),
  },
  {
    code: 'MT',
    name: 'Malta',
    continent: 'Europe',
    difficulty: 'hard',
    revealedCountryId: 'M',
    sampleFormat: 'ABC 123',
    plateNote: 'Malta uses crisp white EU plates (520×110 mm) in FE-Schrift with a small grey square security emblem (Maltese cross) between ABC and 123.',
    hintClue: 'White FE-Schrift EU plate (ABC 123) with a small grey square mark in the middle.',
    front: euPlate({ fontStyle: 'fe', splitDisplay: { left: 'ABC', right: '123', xPct: 50, gapMm: 18 }, inlineBadges: [{ xPct: 50, shape: 'rect', sizeRatio: 0.16, tintColors: ['#cbd5e1'] }], border: '#8a8a86', rows: [{ groups: [3, 3], separator: ' ' }] }),
    rear: euPlate({ fontStyle: 'fe', splitDisplay: { left: 'ABC', right: '123', xPct: 50, gapMm: 18 }, inlineBadges: [{ xPct: 50, shape: 'rect', sizeRatio: 0.16, tintColors: ['#cbd5e1'] }], border: '#8a8a86', rows: [{ groups: [3, 3], separator: ' ' }] }),
  },
  {
    code: 'BY',
    name: 'Belarus',
    continent: 'Europe',
    difficulty: 'hard',
    revealedCountryId: 'BY',
    sampleFormat: '1234 AB-7',
    plateNote: 'Since 2011 Belarus uses a plain 520×110 mm white plate with a left Belarusian flag above green BY text (no EU blue band) and a 4-2-1 hyphenated layout (region digit 1-7).',
    hintClue: 'White non-EU plate with a left flag above green country code and a 4-2-1 hyphenated serial.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'gost', displayLines: ['1234 AB-7'], bg: '#f7f7f5', ink: '#151515', border: '#1d1d1d', radius: 5, leftBand: { color: '#f7f7f5', widthPct: 10.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#007a3d', emblemPosition: 'top', countryIdScale: 1.05 }, rows: [{ groups: [4, 2, 1], separator: '-' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'gost', displayLines: ['1234 AB-7'], bg: '#f7f7f5', ink: '#151515', border: '#1d1d1d', radius: 5, leftBand: { color: '#f7f7f5', widthPct: 10.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#007a3d', emblemPosition: 'top', countryIdScale: 1.05 }, rows: [{ groups: [4, 2, 1], separator: '-' }], bolts: 'none' },
  },
  {
    code: 'MD',
    name: 'Moldova',
    continent: 'Europe',
    difficulty: 'hard',
    revealedCountryId: 'MD',
    sampleFormat: 'ABC 123',
    plateNote: 'Moldova uses a white 520×112 mm FE-Schrift plate with a solid blue left band (flag above MD) and two stacked circular marks between ABC and 123 (smaller filled top circle, larger hollow bottom ring).',
    hintClue: 'Solid blue left band without EU stars, ABC 123 layout, and two stacked grey circles in the center.',
    front: { widthMm: 520, heightMm: 112, fontStyle: 'fe', splitDisplay: { left: 'ABC', right: '123', xPct: 50, gapMm: 18 }, inlineBadges: [{ xPct: 50, shape: 'circle', stacked: true, sizeRatio: 0.17 }], bg: '#f7f7f5', ink: '#151515', border: '#1c1c1c', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#fff', emblemPosition: 'top' }, rows: [{ groups: [3, 3], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 112, fontStyle: 'fe', splitDisplay: { left: 'ABC', right: '123', xPct: 50, gapMm: 18 }, inlineBadges: [{ xPct: 50, shape: 'circle', stacked: true, sizeRatio: 0.17 }], bg: '#f7f7f5', ink: '#151515', border: '#1c1c1c', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#fff', emblemPosition: 'top' }, rows: [{ groups: [3, 3], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'BA',
    name: 'Bosnia and Herzegovina',
    aliases: ['Bosnia'],
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'BIH',
    sampleFormat: 'A12-B-345',
    plateNote: 'Bosnia and Herzegovina uses FE-Schrift-inspired lettering with a region-neutral 3-1-3 hyphenated pattern and a solid blue left band.',
    hintClue: 'Blue left band without EU stars and a distinctive 3-hyphen-1-hyphen-3 pattern.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'fe', displayLines: ['A12-B-345'], bg: '#f7f7f5', ink: '#151515', border: '#1c1c1c', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedCountryId: true, inkColor: '#fff' }, rows: [{ groups: [3, 1, 3], separator: '-' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'fe', displayLines: ['A12-B-345'], bg: '#f7f7f5', ink: '#151515', border: '#1c1c1c', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedCountryId: true, inkColor: '#fff' }, rows: [{ groups: [3, 1, 3], separator: '-' }], bolts: 'none' },
  },
  {
    code: 'ME',
    name: 'Montenegro',
    continent: 'Europe',
    difficulty: 'hard',
    revealedCountryId: 'MNE',
    sampleFormat: 'XY AB 123',
    plateNote: 'Montenegro uses a solid blue MNE left band and places the coat of arms above a small Montenegro map mark right after the 2-letter municipality code.',
    hintClue: 'Solid blue left band and a shield crest (with tiny map mark below) right after the 2-letter prefix.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'din', splitDisplay: { left: 'XY', right: 'AB 123', xPct: 36, gapMm: 24 }, bg: '#f7f7f5', ink: '#151515', border: '#1c1c1c', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedCountryId: true, inkColor: '#fff' }, inlineBadges: [{ xPct: 36, shape: 'shield', sizeRatio: 0.21 }], rows: [{ groups: [2, 2, 3], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'din', splitDisplay: { left: 'XY', right: 'AB 123', xPct: 36, gapMm: 24 }, bg: '#f7f7f5', ink: '#151515', border: '#1c1c1c', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedCountryId: true, inkColor: '#fff' }, inlineBadges: [{ xPct: 36, shape: 'shield', sizeRatio: 0.21 }], rows: [{ groups: [2, 2, 3], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'MK',
    name: 'North Macedonia',
    aliases: ['Macedonia'],
    continent: 'Europe',
    difficulty: 'hard',
    revealedCountryId: 'NMK',
    sampleFormat: 'XY 1234 AB',
    plateNote: 'North Macedonia puts a red rectangular seal with stacked yellow Cyrillic city/series letters (СК above АБ) right after the prefix, paired with a solid blue NMK left band.',
    hintClue: 'Solid blue left band without EU stars and a small rectangular badge right after the 2-letter prefix.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'din', splitDisplay: { left: 'SK', right: '1234 AB', xPct: 35, gapMm: 22 }, bg: '#f7f7f5', ink: '#151515', border: '#1c1c1c', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedCountryId: true, inkColor: '#fff' }, inlineBadges: [{ xPct: 35, shape: 'rect', sizeRatio: 0.2, tintColors: ['#c84646'] }], rows: [{ groups: [2, 4, 2], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'din', splitDisplay: { left: 'SK', right: '1234 AB', xPct: 35, gapMm: 22 }, bg: '#f7f7f5', ink: '#151515', border: '#1c1c1c', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedCountryId: true, inkColor: '#fff' }, inlineBadges: [{ xPct: 35, shape: 'rect', sizeRatio: 0.2, tintColors: ['#c84646'] }], rows: [{ groups: [2, 4, 2], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'MC',
    name: 'Monaco',
    continent: 'Europe',
    difficulty: 'hard',
    revealedCountryId: 'MC',
    sampleFormat: 'A123',
    plateNote: 'Monaco stands out with compact plates (260×90 mm front, 340×110 mm rear), blue characters on white, and a left coat of arms.',
    hintClue: 'Very short boxy plate (smaller front than rear) with blue characters on white and a left shield emblem.',
    front: { widthMm: 260, heightMm: 90, fontStyle: 'din', displayLines: ['   A123'], bg: '#ffffff', ink: '#1a4f9c', border: '#1a4f9c', borderWeight: 1.5, radius: 5, inlineBadges: [{ xPct: 16, shape: 'shield', sizeRatio: 0.26 }], rows: [{ groups: [1, 3], separator: ' ', compact: true }], bolts: 'none' },
    rear: { widthMm: 340, heightMm: 110, fontStyle: 'din', displayLines: ['   A123'], bg: '#ffffff', ink: '#1a4f9c', border: '#1a4f9c', borderWeight: 1.5, radius: 5, inlineBadges: [{ xPct: 16, shape: 'shield', sizeRatio: 0.24 }], rows: [{ groups: [1, 3], separator: ' ', compact: true }], bolts: 'none' },
  },
  {
    code: 'AD',
    name: 'Andorra',
    continent: 'Europe',
    difficulty: 'hard',
    revealedCountryId: 'AND',
    sampleFormat: 'A1234',
    plateNote: "Andorra uses compact 340×120 mm white plates with its coat of arms above AND on the left, a 1-letter + 4-digit format, and blue PRINCIPAT D'ANDORRA text below.",
    hintClue: 'Compact 340×120 mm white plate with a left coat of arms above the country ID, 1 letter + 4 digits, and a bottom country line.',
    front: { widthMm: 340, heightMm: 120, fontStyle: 'din', displayLines: ['A1234'], bg: '#f9f9f6', ink: '#1b1b1b', border: '#888882', radius: 6, leftBand: { color: '#f9f9f6', widthPct: 21, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#0055a4', emblemPosition: 'top', countryIdScale: 0.85 }, bottomBar: { color: 'transparent', heightPct: 18, position: 'bottom', hasMaskedLabel: true, inkColor: '#0055a4' }, rows: [{ groups: [1, 4], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 340, heightMm: 120, fontStyle: 'din', displayLines: ['A1234'], bg: '#f9f9f6', ink: '#1b1b1b', border: '#888882', radius: 6, leftBand: { color: '#f9f9f6', widthPct: 21, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#0055a4', emblemPosition: 'top', countryIdScale: 0.85 }, bottomBar: { color: 'transparent', heightPct: 18, position: 'bottom', hasMaskedLabel: true, inkColor: '#0055a4' }, rows: [{ groups: [1, 4], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'GE',
    name: 'Georgia',
    continent: 'Europe',
    difficulty: 'medium',
    revealedCountryId: 'GE',
    sampleFormat: 'AB-123-CD',
    plateNote: 'Modern Georgian plates use European 2-3-2 hyphenated plates with a blue left band carrying a masked flag (no EU star ring).',
    hintClue: 'Long white 520×110 mm plate with a blue left band (flag placeholder, no star ring) and AB-123-CD hyphens.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['AB-123-CD'], bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#fff', emblemPosition: 'top' }, rows: [{ groups: [2, 3, 2], separator: '-' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['AB-123-CD'], bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#fff', emblemPosition: 'top' }, rows: [{ groups: [2, 3, 2], separator: '-' }], bolts: 'none' },
  },

  // ===================== AMERICAS =====================
  {
    code: 'MX',
    name: 'Mexico',
    continent: 'Americas',
    difficulty: 'medium',
    revealedCountryId: 'MEX',
    sampleFormat: 'ABC-123-D',
    plateNote: 'Mexico shares one 300×150 mm federal numbering system (ABC-123-D), while all 32 states design their own graphic background themes every few years.',
    hintClue: '2:1 boxy plate (300×150 mm) with varying state background art and an ABC-123-D hyphenated serial.',
    front: { widthMm: 300, heightMm: 150, fontStyle: 'na', charScaleX: 0.86, displayLines: ['ABC-123-D'], bg: '#f7f6f2', ink: '#1f1f1f', border: '#6b7280', borderWeight: 1.2, radius: 14, mxStateTheme: true, headerBar: { color: 'transparent', heightPct: 16, position: 'top', hasMaskedLabel: true, inkColor: '#1f2937' }, bottomBar: { color: 'transparent', heightPct: 12, position: 'bottom', hasMaskedLabel: true, inkColor: '#1f2937' }, rows: [{ groups: [3, 3, 1], separator: '-', compact: true }], bolts: 'corners' },
    rear: { widthMm: 300, heightMm: 150, fontStyle: 'na', charScaleX: 0.86, displayLines: ['ABC-123-D'], bg: '#f7f6f2', ink: '#1f1f1f', border: '#6b7280', borderWeight: 1.2, radius: 14, mxStateTheme: true, headerBar: { color: 'transparent', heightPct: 16, position: 'top', hasMaskedLabel: true, inkColor: '#1f2937' }, bottomBar: { color: 'transparent', heightPct: 12, position: 'bottom', hasMaskedLabel: true, inkColor: '#1f2937' }, rows: [{ groups: [3, 3, 1], separator: '-', compact: true }], bolts: 'corners' },
  },
  {
    code: 'BR',
    name: 'Brazil',
    continent: 'Americas',
    difficulty: 'easy',
    revealedCountryId: 'BR',
    sampleFormat: 'ABC1D23',
    plateNote: 'Brazil’s Mercosul plate pairs a blue top bar (MERCOSUL logo left, BRASIL centered, flag right) with BR in the bottom-left corner and 7 unspaced FE-Schrift characters.',
    hintClue: 'Mercosur-style 400×130 mm white plate with a wide blue top bar, bottom-left country code, and 7 unspaced characters.',
    front: { ...mercosurPlate('#f9f9f7', '#0038a8', ['ABC1D23'], [{ groups: [7] }]), cornerBottomLeftId: 'BR' },
    rear: { ...mercosurPlate('#f9f9f7', '#0038a8', ['ABC1D23'], [{ groups: [7] }]), cornerBottomLeftId: 'BR' },
  },
  {
    code: 'AR',
    name: 'Argentina',
    continent: 'Americas',
    difficulty: 'easy',
    revealedCountryId: 'RA',
    sampleFormat: 'AB 123 CD',
    plateNote: 'Argentina pairs the Mercosur blue top header (MERCOSUR logo left, REPÚBLICA ARGENTINA centered, flag right) on a 400×130 mm white plate with AB 123 CD spacing.',
    hintClue: 'Mercosur blue top bar on a 400×130 mm white plate with FE-style AB 123 CD spacing.',
    front: mercosurPlate('#f9f9f7', '#0038a8', ['AB 123 CD'], [{ groups: [2, 3, 2], separator: ' ' }]),
    rear: mercosurPlate('#f9f9f7', '#0038a8', ['AB 123 CD'], [{ groups: [2, 3, 2], separator: ' ' }]),
  },
  {
    code: 'UY',
    name: 'Uruguay',
    continent: 'Americas',
    difficulty: 'hard',
    revealedCountryId: 'ROU',
    sampleFormat: 'ABC 1234',
    plateNote: 'Uruguay uses the Mercosur blue top bar on a 400×130 mm white plate with a clean 3-letter + 4-digit layout.',
    hintClue: 'Mercosur blue top bar with an ABC 1234 space-separated character layout.',
    front: mercosurPlate('#f9f9f7', '#0038a8', ['ABC 1234'], [{ groups: [3, 4], separator: ' ' }]),
    rear: mercosurPlate('#f9f9f7', '#0038a8', ['ABC 1234'], [{ groups: [3, 4], separator: ' ' }]),
  },
  {
    code: 'CL',
    name: 'Chile',
    continent: 'Americas',
    difficulty: 'medium',
    revealedCountryId: 'RCH',
    sampleFormat: 'AB·CD·12',
    plateNote: 'Chilean plates measure 360×130 mm with 70 mm FE-Schrift letters, a center dot between letter pairs, a small monochrome Escudo Nacional before the 2 digits, and large CHILE text below.',
    hintClue: 'Compact 360×130 mm plain white plate with wide-spaced letters, a dot after 2 letters, a tiny monochrome shield before 2 digits, and bold bottom text.',
    front: { widthMm: 360, heightMm: 130, fontStyle: 'fe', splitDisplay: { left: 'AB·CD', right: '12', xPct: 68, gapMm: 16 }, inlineBadges: [{ xPct: 68, shape: 'shield', sizeRatio: 0.12 }], bg: '#f7f7f5', ink: '#141414', border: '#141414', borderWeight: 1.6, radius: 6, rows: [{ groups: [2, 2, 2], separator: '·' }], bottomBar: { color: 'transparent', heightPct: 18, position: 'bottom', hasMaskedLabel: true, inkColor: '#141414' }, bolts: 'none' },
    rear: { widthMm: 360, heightMm: 130, fontStyle: 'fe', splitDisplay: { left: 'AB·CD', right: '12', xPct: 68, gapMm: 16 }, inlineBadges: [{ xPct: 68, shape: 'shield', sizeRatio: 0.12 }], bg: '#f7f7f5', ink: '#141414', border: '#141414', borderWeight: 1.6, radius: 6, rows: [{ groups: [2, 2, 2], separator: '·' }], bottomBar: { color: 'transparent', heightPct: 18, position: 'bottom', hasMaskedLabel: true, inkColor: '#141414' }, bolts: 'none' },
  },
  {
    code: 'CO',
    name: 'Colombia',
    continent: 'Americas',
    difficulty: 'easy',
    revealedCountryId: 'CO',
    sampleFormat: 'ABC·123',
    plateNote: 'Colombia stands out across South America with bright YELLOW private passenger plates (330×160 mm), a centered raised dot between ABC and 123, and the registering city name below (e.g. BOGOTÁ D.C.).',
    hintClue: 'Compact boxy yellow plate (330×160 mm) on both front and rear with a centered dot separator and a masked city name along the bottom.',
    front: { widthMm: 330, heightMm: 160, fontStyle: 'na', displayLines: ['ABC·123'], bg: '#f1c40f', ink: '#141414', border: '#1f1f1f', borderWeight: 1.5, radius: 7, rows: [{ groups: [3, 3], separator: '·' }], bottomBar: { color: '#f1c40f', heightPct: 19, position: 'bottom', hasMaskedLabel: true, inkColor: '#141414' }, bolts: 'corners' },
    rear: { widthMm: 330, heightMm: 160, fontStyle: 'na', displayLines: ['ABC·123'], bg: '#f1c40f', ink: '#141414', border: '#1f1f1f', borderWeight: 1.5, radius: 7, rows: [{ groups: [3, 3], separator: '·' }], bottomBar: { color: '#f1c40f', heightPct: 19, position: 'bottom', hasMaskedLabel: true, inkColor: '#141414' }, bolts: 'corners' },
  },
  {
    code: 'PE',
    name: 'Peru',
    continent: 'Americas',
    difficulty: 'medium',
    revealedCountryId: 'PE',
    sampleFormat: 'ABC-123',
    plateNote: 'Peruvian private (M1) plates follow DS 017-2008-MTC: 300×150 mm white, 4 mm black border, tall condensed 80×35 mm characters, top-left flag, centered PERÚ, and top-right hologram sticker.',
    hintClue: '2:1 white plate (300×150 mm) with 4 mm black frame, very tall narrow characters, top-left flag, and top-right hologram.',
    front: { widthMm: 300, heightMm: 150, fontStyle: 'din', charScaleX: 0.72, displayLines: ['ABC-123'], bg: '#f7f7f5', ink: '#141414', border: '#141414', borderWeight: 1.6, radius: 10, headerBar: { color: '#f7f7f5', heightPct: 20, position: 'top', hasMaskedLabel: true, emblemSide: 'both', inkColor: '#151515' }, rows: [{ groups: [3, 3], separator: '-' }], bolts: 'none' },
    rear: { widthMm: 300, heightMm: 150, fontStyle: 'din', charScaleX: 0.72, displayLines: ['ABC-123'], bg: '#f7f7f5', ink: '#141414', border: '#141414', borderWeight: 1.6, radius: 10, headerBar: { color: '#f7f7f5', heightPct: 20, position: 'top', hasMaskedLabel: true, emblemSide: 'both', inkColor: '#151515' }, rows: [{ groups: [3, 3], separator: '-' }], bolts: 'none' },
  },
  {
    code: 'EC',
    name: 'Ecuador',
    continent: 'Americas',
    difficulty: 'hard',
    revealedCountryId: 'EC',
    sampleFormat: 'ABC-1234',
    plateNote: 'Post-2012 Ecuadorian private plates are 404×154 mm plain white plates (no colored header; blue headers are diplomatic) with FE-Schrift since 2022.',
    hintClue: 'Wide 404×154 mm white plate with a plain white masked top header and FE-Schrift ABC-1234 lettering.',
    front: { widthMm: 404, heightMm: 154, fontStyle: 'fe', displayLines: ['ABC-1234'], bg: '#f7f7f5', ink: '#141414', border: '#555555', radius: 7, headerBar: { color: '#f7f7f5', heightPct: 22, position: 'top', hasMaskedLabel: true, inkColor: '#151515' }, rows: [{ groups: [3, 4], separator: '-' }], bolts: 'corners' },
    rear: { widthMm: 404, heightMm: 154, fontStyle: 'fe', displayLines: ['ABC-1234'], bg: '#f7f7f5', ink: '#141414', border: '#555555', radius: 7, headerBar: { color: '#f7f7f5', heightPct: 22, position: 'top', hasMaskedLabel: true, inkColor: '#151515' }, rows: [{ groups: [3, 4], separator: '-' }], bolts: 'corners' },
  },

  // ===================== ASIA =====================
  {
    code: 'JP',
    name: 'Japan',
    continent: 'Asia',
    difficulty: 'easy',
    revealedCountryId: 'J',
    sampleFormat: '•• 300 / • 12-34',
    plateNote: 'Japan’s iconic 330×165 mm plates feature dark GREEN characters on white (private cars), a compact top office/class row, and a bold hyphenated lower number row.',
    hintClue: '2:1 boxy white plate with dark-GREEN text split into a small top row and a large 12-34 bottom row.',
    front: { widthMm: 330, heightMm: 165, fontStyle: 'na', displayLines: ['••• 300', '• 12-34'], bg: '#f7f7f4', ink: '#0b5d34', border: '#777770', radius: 6, rows: [{ groups: [2, 3], separator: ' ', compact: true }, { groups: [1, 2, 2], separator: '-' }], bolts: 'top-two' },
    rear: { widthMm: 330, heightMm: 165, fontStyle: 'na', displayLines: ['••• 300', '• 12-34'], bg: '#f7f7f4', ink: '#0b5d34', border: '#777770', radius: 6, cornerFlagPlaceholder: 'top-left', rows: [{ groups: [2, 3], separator: ' ', compact: true }, { groups: [1, 2, 2], separator: '-' }], bolts: 'top-two' },
  },
  {
    code: 'CN',
    name: 'China',
    continent: 'Asia',
    difficulty: 'easy',
    revealedCountryId: 'CN',
    sampleFormat: '•A · 12345',
    plateNote: 'Under GA 36-2018, standard Chinese passenger plates are 440×140 mm reflective blue plates with an embossed white inner border, a 45×90 mm province character, a raised center dot, and white lettering (EVs use green gradient plates).',
    hintClue: 'Solid reflective blue 440×140 mm plate with a white INNER border, 2-char prefix, raised dot, and 5-char serial.',
    front: { widthMm: 440, heightMm: 140, fontStyle: 'na', displayLines: ['•A · 12345'], revealedDisplayLines: ['京A · 12345'], bg: '#0d56a6', bgBottom: '#0a4388', ink: '#ffffff', border: '#08366e', borderWeight: 1, innerBorder: { color: '#f8fafc', insetMm: 5.5, widthMm: 3.5, radiusMm: 9 }, radius: 12, rows: [{ groups: [2, 5], separator: '·' }], bolts: 'corners' },
    rear: { widthMm: 440, heightMm: 140, fontStyle: 'na', displayLines: ['•A · 12345'], revealedDisplayLines: ['京A · 12345'], bg: '#0d56a6', bgBottom: '#0a4388', ink: '#ffffff', border: '#08366e', borderWeight: 1, innerBorder: { color: '#f8fafc', insetMm: 5.5, widthMm: 3.5, radiusMm: 9 }, radius: 12, rows: [{ groups: [2, 5], separator: '·' }], bolts: 'corners' },
  },
  {
    code: 'KR',
    name: 'South Korea',
    aliases: ['Korea', 'Republic of Korea'],
    continent: 'Asia',
    difficulty: 'easy',
    revealedCountryId: 'KOR',
    sampleFormat: '123• 4567',
    plateNote: 'Standard 520×110 mm South Korean private plates are plain WHITE with black text and a Hangul syllable between 3 digits and 4 digits (optional blue KOR left strip was added in 2020).',
    hintClue: 'Plain long white plate (no blue band) with 3 digits, 1 masked local syllable, space, 4 digits.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'korean', displayLines: ['123• 4567'], revealedDisplayLines: ['123가 4567'], bg: '#f8f8f6', ink: '#141414', border: '#94a3b8', radius: 6, rows: [{ groups: [3, 4], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'korean', displayLines: ['123• 4567'], revealedDisplayLines: ['123가 4567'], bg: '#f8f8f6', ink: '#141414', border: '#94a3b8', radius: 6, rows: [{ groups: [3, 4], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'TW',
    name: 'Taiwan',
    continent: 'Asia',
    difficulty: 'medium',
    revealedCountryId: 'RC',
    sampleFormat: 'ABC-1234',
    plateNote: 'Taiwan uses compact 380×160 mm plain white plates with a subtle gray border, ABC 1234, and a small square-shaped separator mark.',
    hintClue: 'Compact 380×160 mm plain white plate with no colored band and a small square dot between ABC and 1234.',
    front: { widthMm: 380, heightMm: 160, fontStyle: 'na', displayLines: ['ABC-1234'], bg: '#f8f8f6', ink: '#141414', border: '#9c9c97', radius: 6, rows: [{ groups: [3, 4], separator: '-' }], bolts: 'top-two' },
    rear: { widthMm: 380, heightMm: 160, fontStyle: 'na', displayLines: ['ABC-1234'], bg: '#f8f8f6', ink: '#141414', border: '#9c9c97', radius: 6, rows: [{ groups: [3, 4], separator: '-' }], bolts: 'top-two' },
  },
  {
    code: 'IN',
    name: 'India',
    continent: 'Asia',
    difficulty: 'easy',
    revealedCountryId: 'IND',
    sampleFormat: 'AB 12 C 4567',
    plateNote: 'India’s CMVR Rule 50 HSRP standard uses an all-WHITE 500×120 mm plate (no blue left stripe!) with black upright characters (AB 12 C 4567), a 20×20 mm chromium Ashoka Chakra hologram, and small blue IND text on the left.',
    hintClue: 'All-white 500×120 mm plate with a small left hologram + blue country ID and a 4-group AB 12 C 4567 layout.',
    front: { widthMm: 500, heightMm: 120, fontStyle: 'din', displayLines: ['AB 12 C 4567'], bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 8, leftBand: { color: '#f7f7f5', widthPct: 8.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#1d4ed8', emblemPosition: 'top', countryIdScale: 0.9 }, rows: [{ groups: [2, 2, 1, 4], separator: ' ', compact: true }], bolts: 'none' },
    rear: { widthMm: 500, heightMm: 120, fontStyle: 'din', displayLines: ['AB 12 C 4567'], bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 8, leftBand: { color: '#f7f7f5', widthPct: 8.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#1d4ed8', emblemPosition: 'top', countryIdScale: 0.9 }, rows: [{ groups: [2, 2, 1, 4], separator: ' ', compact: true }], bolts: 'none' },
  },
  {
    code: 'ID',
    name: 'Indonesia',
    continent: 'Asia',
    difficulty: 'easy',
    revealedCountryId: 'RI',
    sampleFormat: 'XX 1234 ABC / 00·00',
    plateNote: 'Since mid-2022 standard Indonesian private plates (Perpol No. 7/2021) are 460×135 mm WHITE plates with black ~70 mm FE-Schrift text (XX 1234 ABC) above a small ~20 mm expiry-date row (00·00).',
    hintClue: 'Wide 460×135 mm white FE-Schrift plate with a large 2-4-3 row above a smaller expiry-date row (00·00).',
    front: { widthMm: 460, heightMm: 135, fontStyle: 'fe', displayLines: ['XX 1234 ABC', '00·00'], bg: '#f8f8f6', ink: '#141414', border: '#1d1d1d', borderWeight: 1.4, radius: 5, rows: [{ groups: [2, 4, 3], separator: ' ' }, { groups: [2, 2], separator: '·', compact: true }], bolts: 'none' },
    rear: { widthMm: 460, heightMm: 135, fontStyle: 'fe', displayLines: ['XX 1234 ABC', '00·00'], bg: '#f8f8f6', ink: '#141414', border: '#1d1d1d', borderWeight: 1.4, radius: 5, rows: [{ groups: [2, 4, 3], separator: ' ' }, { groups: [2, 2], separator: '·', compact: true }], bolts: 'none' },
  },
  {
    code: 'MY',
    name: 'Malaysia',
    continent: 'Asia',
    difficulty: 'easy',
    revealedCountryId: 'MAL',
    sampleFormat: 'ABC 1234',
    plateNote: 'Malaysia uses crisp white characters on a glossy BLACK plate on both front and rear with no expiry sub-row.',
    hintClue: 'White text on a clean solid black plate on BOTH front and rear (no small second row).',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'uk', displayLines: ['ABC 1234'], bg: '#141517', ink: '#f4f4f0', border: '#34363a', radius: 4, rows: [{ groups: [3, 4], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'uk', displayLines: ['ABC 1234'], bg: '#141517', ink: '#f4f4f0', border: '#34363a', radius: 4, rows: [{ groups: [3, 4], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'SG',
    name: 'Singapore',
    continent: 'Asia',
    difficulty: 'easy',
    revealedCountryId: 'SGP',
    sampleFormat: 'ABC 1234 D',
    plateNote: 'Singapore’s iconic private plate scheme is BLACK background with white lettering on BOTH front and rear, ending in a checksum letter (white-front / yellow-rear is also permitted).',
    hintClue: 'Black long plates on both front and rear with white lettering ending in a single checksum letter after 4 digits.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'uk', displayLines: ['ABC 1234 D'], bg: '#141414', ink: '#f8fafc', border: '#3f3f46', radius: 4, rows: [{ groups: [3, 4, 1], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'uk', displayLines: ['ABC 1234 D'], bg: '#141414', ink: '#f8fafc', border: '#3f3f46', radius: 4, rows: [{ groups: [3, 4, 1], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'TH',
    name: 'Thailand',
    continent: 'Asia',
    difficulty: 'medium',
    revealedCountryId: 'T',
    sampleFormat: '1กก 1234',
    plateNote: 'Since 2012 Bangkok private plates (340×150 mm) prefix a leading digit (1, 2, ...) before two Thai consonants (e.g. 1กก 1234), with the province name (กรุงเทพมหานคร) centered below.',
    hintClue: 'Boxy white 340×150 mm plate with a digit + local characters + 4 digits above a centered province-name row.',
    front: { widthMm: 340, heightMm: 150, fontStyle: 'thai', displayLines: ['1•• 1234', '••••••'], revealedDisplayLines: ['1กก 1234', 'กรุงเทพมหานคร'], bg: '#f6f6f3', ink: '#171717', border: '#242424', radius: 6, rows: [{ groups: [3, 4], separator: ' ' }, { groups: [6], compact: true }], bolts: 'top-two' },
    rear: { widthMm: 340, heightMm: 150, fontStyle: 'thai', displayLines: ['1•• 1234', '••••••'], revealedDisplayLines: ['1กก 1234', 'กรุงเทพมหานคร'], bg: '#f6f6f3', ink: '#171717', border: '#242424', radius: 6, rows: [{ groups: [3, 4], separator: ' ' }, { groups: [6], compact: true }], bolts: 'top-two' },
  },
  {
    code: 'SA',
    name: 'Saudi Arabia',
    continent: 'Asia',
    difficulty: 'medium',
    revealedCountryId: 'KSA',
    sampleFormat: '1234 ABJ',
    plateNote: 'Long 520×110 mm Saudi private plates feature a 2×2 bilingual grid (Arabic top, Latin bottom) separated by an unbroken white vertical center strip carrying the palm-and-swords emblem, KSA, and a private-car circle.',
    hintClue: 'Long white plate with an unbroken white vertical center strip separating a 2×2 bilingual grid.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['••••   •••', '1234   ABJ'], quadDisplay: { topLeft: '١٢٣٤', topRight: '•••', bottomLeft: '1234', bottomRight: 'ABJ' }, revealedQuadDisplay: { topLeft: '١٢٣٤', topRight: 'أ ب ج', bottomLeft: '1234', bottomRight: 'ABJ' }, bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 5, centerStrip: { color: '#ffffff', widthPct: 10.5, inkColor: '#141414', revealedLabel: 'KSA', hasMaskedEmblem: true }, rowDivider: true, rows: [{ groups: [4, 3], separator: ' ', compact: true }, { groups: [4, 3], separator: ' ', compact: true }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['••••   •••', '1234   ABJ'], quadDisplay: { topLeft: '١٢٣٤', topRight: '•••', bottomLeft: '1234', bottomRight: 'ABJ' }, revealedQuadDisplay: { topLeft: '١٢٣٤', topRight: 'أ ب ج', bottomLeft: '1234', bottomRight: 'ABJ' }, bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 5, centerStrip: { color: '#ffffff', widthPct: 10.5, inkColor: '#141414', revealedLabel: 'KSA', hasMaskedEmblem: true }, rowDivider: true, rows: [{ groups: [4, 3], separator: ' ', compact: true }, { groups: [4, 3], separator: ' ', compact: true }], bolts: 'none' },
  },
  {
    code: 'IR',
    name: 'Iran',
    continent: 'Asia',
    difficulty: 'medium',
    revealedCountryId: 'IR',
    sampleFormat: '۱۲ • ۳۴۵ | ۰۰',
    plateNote: 'Iran uses Eastern Arabic-Indic (Persian) numerals, a Persian letter in the middle, a blue left flag/IR strip, and a vertical right province box labeled ایران.',
    hintClue: 'Long white plate with Persian numerals, a blue left band, AND a boxed 2-digit province section on the right.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'persian', displayLines: ['۱۲ • ۳۴۵'], revealedDisplayLines: ['۱۲ ب ۳۴۵'], rightBoxCode: '۰۰', rightBoxHeaderLabel: 'ایران', bg: '#f7f7f5', ink: '#141414', border: '#1c1c1c', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#fff', emblemPosition: 'top' }, verticalDividerPct: 77, rows: [{ groups: [2, 1, 3], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'persian', displayLines: ['۱۲ • ۳۴۵'], revealedDisplayLines: ['۱۲ ب ۳۴۵'], rightBoxCode: '۰۰', rightBoxHeaderLabel: 'ایران', bg: '#f7f7f5', ink: '#141414', border: '#1c1c1c', radius: 5, leftBand: { color: '#003399', widthPct: 9.5, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#fff', emblemPosition: 'top' }, verticalDividerPct: 77, rows: [{ groups: [2, 1, 3], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'PH',
    name: 'Philippines',
    continent: 'Asia',
    difficulty: 'medium',
    revealedCountryId: 'RP',
    sampleFormat: 'ABC 1234',
    plateNote: 'Modern Philippine plates are clean 390×140 mm white plates with ABC 1234 lettering (region text along the bottom was later removed).',
    hintClue: 'Plain 390×140 mm white plate with ABC 1234 lettering and no side bands.',
    front: { widthMm: 390, heightMm: 140, fontStyle: 'din', displayLines: ['ABC 1234'], bg: '#f8f8f6', ink: '#161616', border: '#262626', radius: 5, rows: [{ groups: [3, 4], separator: ' ' }], bolts: 'top-two' },
    rear: { widthMm: 390, heightMm: 140, fontStyle: 'din', displayLines: ['ABC 1234'], bg: '#f8f8f6', ink: '#161616', border: '#262626', radius: 5, rows: [{ groups: [3, 4], separator: ' ' }], bolts: 'top-two' },
  },
  {
    code: 'VN',
    name: 'Vietnam',
    continent: 'Asia',
    difficulty: 'medium',
    revealedCountryId: 'VN',
    sampleFormat: '00A-123.45',
    plateNote: 'Vietnamese car front plates are long (520×110 mm) while rear plates are compact 2-row squares (330×165 mm)!',
    hintClue: 'Dramatic shape mismatch: a long slim 520×110 mm front plate paired with a tall 2-row rear plate.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['00A-123.45'], bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 5, rows: [{ groups: [3, 3, 2], separator: '-' }], bolts: 'none' },
    rear: { widthMm: 330, heightMm: 165, fontStyle: 'din', displayLines: ['00A', '123.45'], bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 6, rows: [{ groups: [3], compact: true }, { groups: [3, 2], separator: '.' }], bolts: 'none' },
  },
  {
    code: 'HK',
    name: 'Hong Kong',
    continent: 'Asia',
    difficulty: 'medium',
    revealedCountryId: 'HK',
    sampleFormat: 'AB 1234',
    plateNote: 'Hong Kong follows the British WHITE front / YELLOW rear convention with a shorter 2-letter + 4-digit format.',
    hintClue: 'White front and bright yellow rear in bold UK-style font, grouped 2 letters + 4 digits.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'uk', displayLines: ['AB 1234'], bg: '#f6f6f2', ink: '#141414', border: '#c9c9c4', radius: 5, rows: [{ groups: [2, 4], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'uk', displayLines: ['AB 1234'], bg: '#f2c21a', ink: '#141414', border: '#caa00d', radius: 5, rows: [{ groups: [2, 4], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'KZ',
    name: 'Kazakhstan',
    continent: 'Asia',
    difficulty: 'medium',
    revealedCountryId: 'KZ',
    sampleFormat: '123ABC | 00',
    plateNote: 'Kazakhstan ST RK 986-2012 plates (520×112 mm) place a flag above KZ on the left, 76 mm digits directly beside 58 mm Latin letters (not Cyrillic), and a 76 mm 2-digit region code boxed on the right.',
    hintClue: 'White 520×112 mm plate with left flag + country ID, taller digits beside shorter letters, and a boxed 2-digit code on the right.',
    front: { widthMm: 520, heightMm: 112, fontStyle: 'din', gostMixedSize: true, displayLines: ['123ABC'], rightBoxCode: '00', bg: '#f7f7f5', ink: '#141414', border: '#1c1c1c', radius: 5, leftBand: { color: '#f7f7f5', widthPct: 11.2, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#141414', emblemPosition: 'top', countryIdScale: 1.1 }, verticalDividerPct: 84, rows: [{ groups: [3, 3], separator: '' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 112, fontStyle: 'din', gostMixedSize: true, displayLines: ['123ABC'], rightBoxCode: '00', bg: '#f7f7f5', ink: '#141414', border: '#1c1c1c', radius: 5, leftBand: { color: '#f7f7f5', widthPct: 11.2, hasMaskedEmblem: true, hasMaskedCountryId: true, inkColor: '#141414', emblemPosition: 'top', countryIdScale: 1.1 }, verticalDividerPct: 84, rows: [{ groups: [3, 3], separator: '' }], bolts: 'none' },
  },

  // ===================== AFRICA =====================
  {
    code: 'EG',
    name: 'Egypt',
    continent: 'Africa',
    difficulty: 'easy',
    revealedCountryId: 'ET',
    sampleFormat: '١٢٣ | •••',
    plateNote: 'Egyptian private plates pair a sky-BLUE header bar (مصر / EGYPT) with Eastern Arabic-Indic numerals and Arabic letters split down the middle.',
    hintClue: 'Unique sky-blue top header bar on a 350×170 mm white plate with Arabic numerals split down the exact center.',
    front: { widthMm: 350, heightMm: 170, fontStyle: 'arabic', splitDisplay: { left: '١٢٣', right: '•••', xPct: 50, gapMm: 18 }, revealedSplitDisplay: { left: '١٢٣', right: 'أ ب ج' }, bg: '#f7f7f5', ink: '#141414', border: '#202020', radius: 6, headerBar: { color: '#45a5d5', heightPct: 28, position: 'top', hasMaskedLabel: true, inkColor: '#102530' }, verticalDividerPct: 50, rows: [{ groups: [3, 3], separator: ' ' }], bolts: 'corners' },
    rear: { widthMm: 350, heightMm: 170, fontStyle: 'arabic', splitDisplay: { left: '١٢٣', right: '•••', xPct: 50, gapMm: 18 }, revealedSplitDisplay: { left: '١٢٣', right: 'أ ب ج' }, bg: '#f7f7f5', ink: '#141414', border: '#202020', radius: 6, headerBar: { color: '#45a5d5', heightPct: 28, position: 'top', hasMaskedLabel: true, inkColor: '#102530' }, verticalDividerPct: 50, rows: [{ groups: [3, 3], separator: ' ' }], bolts: 'corners' },
  },
  {
    code: 'MA',
    name: 'Morocco',
    continent: 'Africa',
    difficulty: 'medium',
    revealedCountryId: 'MA',
    sampleFormat: '12345 | • | 00',
    plateNote: 'Morocco divides its long white plate with vertical lines separating the serial, central letter, and 2-digit region code.',
    hintClue: 'Long white plate divided vertically into compartments carrying 5 digits, 1 mark, and a 2-digit region code.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['12345  •  00'], bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 5, verticalDividersPct: [58, 76], rows: [{ groups: [5, 1, 2], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['12345  •  00'], bg: '#f7f7f5', ink: '#141414', border: '#1d1d1d', radius: 5, verticalDividersPct: [58, 76], rows: [{ groups: [5, 1, 2], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'TN',
    name: 'Tunisia',
    continent: 'Africa',
    difficulty: 'easy',
    revealedCountryId: 'TN',
    sampleFormat: '123 •• 4567',
    plateNote: 'Tunisia uses crisp white characters on a solid black plate (450×100 mm front, 520×110 mm rear) split around the Arabic word تونس.',
    hintClue: 'Solid black plate (shorter front than rear) with white numbers split around a small central badge.',
    front: { widthMm: 450, heightMm: 100, fontStyle: 'din', splitDisplay: { left: '123', right: '4567', xPct: 45, gapMm: 28 }, bg: '#151618', ink: '#f5f5f2', border: '#383a3e', radius: 5, inlineBadges: [{ xPct: 45, shape: 'rect', sizeRatio: 0.17, revealedFill: '#151618', revealedStroke: '#151618', revealedLabel: 'تونس', revealedTextColor: '#f5f5f2' }], rows: [{ groups: [3, 4], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'din', splitDisplay: { left: '123', right: '4567', xPct: 45, gapMm: 28 }, bg: '#151618', ink: '#f5f5f2', border: '#383a3e', radius: 5, inlineBadges: [{ xPct: 45, shape: 'rect', sizeRatio: 0.17, revealedFill: '#151618', revealedStroke: '#151618', revealedLabel: 'تونس', revealedTextColor: '#f5f5f2' }], rows: [{ groups: [3, 4], separator: ' ' }], bolts: 'none' },
  },
  {
    code: 'NG',
    name: 'Nigeria',
    continent: 'Africa',
    difficulty: 'medium',
    revealedCountryId: 'NGR',
    sampleFormat: 'ABC-123DE',
    plateNote: 'Nigerian private plates (305×152 mm) display a tall blue ABC-123DE serial over a faint map watermark, a large state header with motto (e.g. LAGOS / CENTRE OF EXCELLENCE), top-left flag, and FEDERAL REPUBLIC OF NIGERIA below.',
    hintClue: '2:1 white plate with a faint map watermark, large 2-line state/slogan top header, left flag, bottom country line, and tall blue ABC-123DE text.',
    front: { widthMm: 305, heightMm: 152, fontStyle: 'din', charScaleX: 0.71, displayLines: ['ABC-123DE'], bg: '#f7f9f7', ink: '#0e4c8a', border: '#2f7a44', borderWeight: 1.4, radius: 7, watermark: 'nigeria-map', headerBar: { color: 'transparent', heightPct: 26, position: 'top', hasMaskedLabel: true, hasSubLabel: true, emblemSide: 'left', inkColor: '#008751' }, bottomBar: { color: 'transparent', heightPct: 12, position: 'bottom', hasMaskedLabel: true, inkColor: '#008751' }, rows: [{ groups: [3, 5], separator: '-' }], bolts: 'corners' },
    rear: { widthMm: 305, heightMm: 152, fontStyle: 'din', charScaleX: 0.71, displayLines: ['ABC-123DE'], bg: '#f7f9f7', ink: '#0e4c8a', border: '#2f7a44', borderWeight: 1.4, radius: 7, watermark: 'nigeria-map', headerBar: { color: 'transparent', heightPct: 26, position: 'top', hasMaskedLabel: true, hasSubLabel: true, emblemSide: 'left', inkColor: '#008751' }, bottomBar: { color: 'transparent', heightPct: 12, position: 'bottom', hasMaskedLabel: true, inkColor: '#008751' }, rows: [{ groups: [3, 5], separator: '-' }], bolts: 'corners' },
  },
  {
    code: 'DZ',
    name: 'Algeria',
    continent: 'Africa',
    difficulty: 'medium',
    revealedCountryId: 'DZ',
    sampleFormat: '12345 123 00',
    plateNote: 'Algeria runs a WHITE front plate and a YELLOW rear plate carrying a long 10-digit numeric string split 5–3–2.',
    hintClue: 'White front and yellow rear carrying a purely numeric 5–3–2 sequence.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['12345 123 00'], bg: '#f7f7f3', ink: '#151515', border: '#202020', radius: 4, rows: [{ groups: [5, 3, 2], separator: ' ', compact: true }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['12345 123 00'], bg: '#f1c21a', ink: '#151515', border: '#9c7d09', radius: 4, rows: [{ groups: [5, 3, 2], separator: ' ', compact: true }], bolts: 'none' },
  },
  {
    code: 'GH',
    name: 'Ghana',
    continent: 'Africa',
    difficulty: 'hard',
    revealedCountryId: 'GH',
    sampleFormat: 'XY 1234-26',
    plateNote: 'Ghana uses white plates with the national flag and GH stacked at top-right, combining a 2-letter region code, 4 digits, and a 2-digit year suffix (often single-row front and 2-row rear).',
    hintClue: 'Single-row white front and 2-row rear, with a masked flag and ID stacked at top-right and a 2-digit year suffix.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'din', displayLines: ['XY 1234-26'], bg: '#f7f7f5', ink: '#151515', border: '#222222', radius: 4, cornerFlagPlaceholder: 'top-right', rows: [{ groups: [2, 4, 2], separator: '-' }], bolts: 'none' },
    rear: { widthMm: 300, heightMm: 160, fontStyle: 'din', displayLines: ['XY', '1234-26'], bg: '#f7f7f5', ink: '#151515', border: '#222222', radius: 6, cornerFlagPlaceholder: 'top-right', rows: [{ groups: [2] }, { groups: [4, 2], separator: '-' }], bolts: 'none' },
  },
  {
    code: 'BW',
    name: 'Botswana',
    continent: 'Africa',
    difficulty: 'hard',
    revealedCountryId: 'RB',
    sampleFormat: 'A 123 BCD',
    plateNote: 'Botswana uses standard white front and bright yellow rear plates with black lettering (blue plates are reserved for buses and taxis).',
    hintClue: 'White front plate and yellow rear plate with a 1-letter, 3-digit, 3-letter layout.',
    front: { widthMm: 520, heightMm: 110, fontStyle: 'uk', displayLines: ['A 123 BCD'], bg: '#f7f7f5', ink: '#141414', border: '#c9c9c4', radius: 4, rows: [{ groups: [1, 3, 3], separator: ' ' }], bolts: 'none' },
    rear: { widthMm: 520, heightMm: 110, fontStyle: 'uk', displayLines: ['A 123 BCD'], bg: '#f2c21a', ink: '#141414', border: '#b38f0c', radius: 4, rows: [{ groups: [1, 3, 3], separator: ' ' }], bolts: 'none' },
  },

  // ===================== OCEANIA =====================
  {
    code: 'NZ',
    name: 'New Zealand',
    continent: 'Oceania',
    difficulty: 'medium',
    revealedCountryId: 'NZ',
    sampleFormat: 'ABC123',
    plateNote: 'New Zealand uses remarkably minimal 360×125 mm plain white plates with 6 unspaced black characters and zero colored bands or headers.',
    hintClue: 'Minimalist 360×125 mm plain white plate with 6 unspaced characters (ABC123) and zero bands.',
    front: { widthMm: 360, heightMm: 125, fontStyle: 'na', displayLines: ['ABC123'], bg: '#f8f8f6', ink: '#141414', border: '#9b9b96', radius: 5, rows: [{ groups: [6] }], bolts: 'corners' },
    rear: { widthMm: 360, heightMm: 125, fontStyle: 'na', displayLines: ['ABC123'], bg: '#f8f8f6', ink: '#141414', border: '#9b9b96', radius: 5, rows: [{ groups: [6] }], bolts: 'corners' },
  },
  {
    code: 'FJ',
    name: 'Fiji',
    continent: 'Oceania',
    difficulty: 'hard',
    revealedCountryId: 'FJI',
    sampleFormat: 'AB 123',
    plateNote: 'Fiji uses compact white plates (372×134 mm) with FIJI on top and a small diamond separator between the 2 letters and 3 digits.',
    hintClue: 'Compact plain white plate with a top header label, 2 letters, a small diamond separator, and 3 digits.',
    front: { widthMm: 372, heightMm: 134, fontStyle: 'uk', splitDisplay: { left: 'AB', right: '123', xPct: 44, gapMm: 16 }, inlineBadges: [{ xPct: 44, shape: 'diamond', sizeRatio: 0.14 }], headerBar: { color: '#f8f8f5', heightPct: 22, position: 'top', hasMaskedLabel: true, inkColor: '#141414' }, bg: '#f8f8f5', ink: '#141414', border: '#2a2a28', radius: 4, rows: [{ groups: [2, 3], separator: ' ' }], bolts: 'top-two' },
    rear: { widthMm: 372, heightMm: 134, fontStyle: 'uk', splitDisplay: { left: 'AB', right: '123', xPct: 44, gapMm: 16 }, inlineBadges: [{ xPct: 44, shape: 'diamond', sizeRatio: 0.14 }], headerBar: { color: '#f8f8f5', heightPct: 22, position: 'top', hasMaskedLabel: true, inkColor: '#141414' }, bg: '#f8f8f5', ink: '#141414', border: '#2a2a28', radius: 4, rows: [{ groups: [2, 3], separator: ' ' }], bolts: 'top-two' },
  },
];

export const WORLD_PLATES_BY_CODE = Object.fromEntries(
  WORLD_PLATES_CATALOG.map((country) => [country.code, country]),
);
