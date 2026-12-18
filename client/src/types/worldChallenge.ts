import type { FactProvenanceRecord, MapHighlight } from './index';

export type ChallengeDifficulty = 'easy' | 'medium' | 'hard' | 'wild';

export interface ChallengeRuleInfo {
  id: string;
  label: string;
  short_label: string;
  description: string;
  kind: 'ban' | 'twist';
}

export interface ChallengePreset {
  id: string;
  name: string;
  difficulty: ChallengeDifficulty;
  tagline: string;
  max_questions: number;
  max_guesses: number;
  bans: ChallengeRuleInfo[];
  twists: ChallengeRuleInfo[];
  is_dynamic: boolean;
}

export interface WorldChallengeTargetCountry {
  id: number;
  name: string;
  official_name: string;
  iso2?: string | null;
}

export interface WorldChallengeSession {
  token: string;
  seed: string;
  is_daily: boolean;
  date: string;
  preset_id: string;
  preset_name: string;
  difficulty: ChallengeDifficulty;
  tagline: string;
  max_questions: number;
  max_guesses: number;
  bans: ChallengeRuleInfo[];
  twists: ChallengeRuleInfo[];
  auto_map_disabled: boolean;
  compass_hints_disabled: boolean;
  starting_clue?: string | null;
}

export interface RuleViolation {
  rule_id: string;
  rule_label: string;
  message: string;
}

export interface WorldChallengeAutoGuess {
  guess: string;
  country_id: number;
  answer: boolean;
  is_game_over: boolean;
  won: boolean;
  points: number;
  target_country: WorldChallengeTargetCountry;
}

export interface WorldChallengeQuestionResponse {
  id: number;
  original_question: string;
  question?: string | null;
  valid: boolean;
  answer?: boolean | null;
  explanation?: string | null;
  clarification?: string | null;
  rule_violation?: RuleViolation | null;
  map_highlight?: MapHighlight | null;
  fact_provenance?: FactProvenanceRecord[];
  auto_guess?: WorldChallengeAutoGuess | null;
}

export interface WorldChallengeGuessResponse {
  guess: string;
  country_id: number;
  answer: boolean;
  distance_km?: number | null;
  bearing_degrees?: number | null;
  bearing_direction?: string | null;
  bearing_arrow?: string | null;
  is_game_over: boolean;
  won: boolean;
  points: number;
  target_country?: WorldChallengeTargetCountry | null;
}
