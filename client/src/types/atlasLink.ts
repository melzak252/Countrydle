export type AtlasLinkTier = 'border' | 'core' | 'simple' | 'flag' | 'none';

export type AtlasLinkCategory =
  | 'region'
  | 'language'
  | 'religion'
  | 'water'
  | 'history'
  | 'currency'
  | 'flag'
  | 'geo';

export type AtlasLinkRarity = 'rare' | 'uncommon' | 'common' | 'border' | 'fallback';

export type AtlasLinkHeat = 'win' | 'border' | 'rare' | 'medium' | 'broad' | 'dry';

export type AtlasLinkMode = 'daily' | 'endless';

export type AtlasLinkDifficulty = 'easy' | 'normal' | 'hard';

export interface AtlasLinkClue {
  tier: AtlasLinkTier;
  tier_rank: 1 | 2 | 3 | 4;
  category: AtlasLinkCategory;
  label: string;
  detail: string;
  shared_count: number | null;
  rarity: AtlasLinkRarity;
  is_dry_fallback: boolean;
  short_label?: string;
  matching_countries?: string[];
}

export interface AtlasLinkCategorySlot {
  id: AtlasLinkCategory;
  title: string;
  clues: string[];
  rarity: AtlasLinkRarity | null;
  locked: boolean;
}

export interface AtlasLinkTargetCountry {
  id: number;
  name: string;
  official_name: string;
  iso2: string;
  summary_facts: Record<string, string[]>;
}

export interface AtlasLinkCountryOption {
  name: string;
  iso2: string;
}

export interface AtlasLinkSessionResponse {
  token: string;
  seed: string;
  mode: AtlasLinkMode;
  difficulty?: AtlasLinkDifficulty;
  date: string;
  max_clicks: number;
  categories: AtlasLinkCategorySlot[];
  countries: AtlasLinkCountryOption[];
}

export interface AtlasLinkGuessRecord {
  click_number: number;
  country_name: string;
  iso2: string;
  correct: boolean;
  clue: AtlasLinkClue | null;
  heat: AtlasLinkHeat;
  candidates_before?: number | null;
  candidates_after?: number | null;
}

export interface AtlasLinkRevealStep {
  click_number: number;
  candidates_before: number;
  candidates_after: number;
}

export interface AtlasLinkGuessResponse {
  correct: boolean;
  click_number: number;
  clicks_remaining: number;
  is_game_over: boolean;
  won: boolean;
  points: number;
  record: AtlasLinkGuessRecord;
  categories: AtlasLinkCategorySlot[];
  flag_clue_used: boolean;
  candidate_countries?: string[];
  final_candidates?: string[];
  reveal_steps?: AtlasLinkRevealStep[];
  target_country: AtlasLinkTargetCountry | null;
}
