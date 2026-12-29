export interface User {
  id: number;
  username: string | null;
  email: string;
  verified: boolean;
  email_update_required?: boolean;
  is_admin: boolean;
  avatar_url?: string;
}
export type LeaderboardPeriod = 'monthly' | 'average';

export interface LeaderboardEntry {
  id: number;
  username: string;
  points: number;
  wins: number;
  games_played: number;
  average_points: number;
}

export type DashboardLeaderboardPeriod = 'daily' | 'monthly' | 'all_time';

export interface DistributionBucket {
  label: string;
  count: number;
  pct: number;
  is_player: boolean;
}

export interface DashboardLeaderboardEntry {
  rank: number;
  user_id?: number | null;
  username: string;
  points: number;
  wins: number;
  games_played: number;
  average_points?: number | null;
  questions_used?: number | null;
  guesses_used?: number | null;
  score?: number | null;
  elapsed_seconds?: number | null;
  streak?: number | null;
  streak_bonus?: number | null;
  is_current_user?: boolean;
}

export interface DashboardPlayerSummary {
  played: boolean;
  won: boolean;
  points?: number | null;
  questions_used?: number | null;
  guesses_used?: number | null;
  score?: number | null;
  elapsed_seconds?: number | null;
  percentile?: number | null;
  daily_rank?: number | null;
  monthly_rank?: number | null;
  all_time_rank?: number | null;
}

export interface DashboardLeaderboardPayload {
  period: DashboardLeaderboardPeriod;
  total_ranked: number;
  entries: DashboardLeaderboardEntry[];
  current_user_entry?: DashboardLeaderboardEntry | null;
}

export interface DashboardSummary {
  mode: string;
  mode_kind: string;
  date: string;
  played_today: number;
  completed_today: number;
  winners_today: number;
  win_rate_pct: number;
  avg_questions_won?: number | null;
  avg_guesses_won?: number | null;
  avg_score?: number | null;
  avg_elapsed_seconds?: number | null;
  distributions: {
    questions?: DistributionBucket[];
    guesses?: DistributionBucket[];
    score?: DistributionBucket[];
  };
  player?: DashboardPlayerSummary | null;
  leaderboard: DashboardLeaderboardPayload;
}

export interface Country {
  id: number;
  name: string;
  official_name?: string | null;
  iso2: string;
  iso3: string;
}

export type FactProvenanceRelation = 'membership' | 'hemisphere';

export interface FactProvenance {
  status: 'unknown' | 'cited';
  citation: string | null;
  source_url: string | null;
  effective_from: string | null;
  effective_to: string | null;
  retrieved_at: string | null;
  updated_at: string | null;
  convention: string | null;
}

export interface FactProvenanceRecord {
  relation: FactProvenanceRelation;
  value: string | null;
  provenance: FactProvenance;
}

export interface MapHighlight {
  supported: boolean;
  matched: string[];
  eliminated: string[];
  note?: string | null;
}

export interface Question {
  id: number;
  original_question: string;
  question?: string;
  valid: boolean;
  answer?: boolean;
  clarification?: string | null;
  user_id: number;
  day_id: number;
  asked_at: string;
  explanation?: string;
  fact_provenance?: FactProvenanceRecord[];
  report_token?: string | null;
  map_highlight?: MapHighlight | null;
  language_notice?: string | null;
}

export type AnswerReportMode = 'countrydle' | 'us_statedle' | 'powiatdle' | 'wojewodztwodle' | 'countydle' | 'continental' | 'flagdle';
export type AnswerReportStatus = 'open' | 'reviewed' | 'all';

export interface AnswerReport {
  id: number;
  mode: AnswerReportMode;
  question_id: number;
  comment: string;
  created_at: string;
  reviewed_at: string | null;
  reporter_username: string | null;
  details: {
    original_question: string;
    question: string | null;
    valid: boolean;
    answer: boolean | null;
    explanation: string;
    context: string | null;
    day_id: number;
    game_date: string;
    target_name: string;
    server_version: string | null;
  };
}

export type TemplateDivergenceStatus = 'open' | 'reviewed' | 'all';

export interface TemplateDivergence {
  id: number;
  mode: string;
  question: string;
  template_plan: any;
  gemini_plan: any | null;
  divergence_type: string;
  details: {
    template_relation?: string;
    gemini_relation?: string;
    template_operator?: string;
    gemini_operator?: string;
    template_value?: any;
    gemini_value?: any;
    template_improved_question?: string | null;
    gemini_improved_question?: string | null;
    gemini_explanation?: string | null;
    reason?: string;
  } | null;
  created_at: string;
  reviewed_at: string | null;
}

export type QuestionTestMode = 'countrydle' | 'us_statedle' | 'powiatdle' | 'wojewodztwodle' | 'countydle' | 'europe' | 'asia' | 'africa' | 'americas' | 'flagdle';

export interface QuestionTestEntity {
  id: number;
  name: string;
}

export interface QuestionTestRequest {
  mode: QuestionTestMode;
  entity_id: number;
  question: string;
}

export interface QuestionModelDiagnostics {
  provider: string | null;
  model: string | null;
  model_version: string | null;
  contract_version: string | null;
  duration_ms: number | null;
  cache_hit: boolean | null;
  usage: {
    input_tokens: number | null;
    output_tokens: number | null;
    thought_tokens: number | null;
    cached_input_tokens: number | null;
    total_tokens: number | null;
  } | null;
}

export interface QuestionTestResult {
  mode: QuestionTestMode;
  entity: QuestionTestEntity;
  original_question: string;
  question: string | null;
  valid: boolean;
  answer: boolean | null;
  explanation: string;
  clarification?: string | null;
  context: string | null;
  source: 'local_kb' | 'local_planner' | 'fallback' | 'flag_kb';
  server_version: string;
  duration_ms: number;
  plan: Record<string, unknown> | null;
  diagnostics: {
    planner: QuestionModelDiagnostics | null;
    local_duration_ms: number | null;
    retrieval_duration_ms: number | null;
    fallback: QuestionModelDiagnostics | null;
  };
}

export interface CacheStats {
  hits: number;
  misses: number;
  size: number;
  storage: 'sqlite';
  hit_ratio_percent: number;
}

export interface Guess {
  id: number;
  guess: string;
  country_id?: number;
  us_state_id?: number;
  wojewodztwo_id?: number;
  powiat_id?: number;
  county_id?: number;
  answer?: boolean;
  guessed_at: string;
  elapsed_seconds?: number;
  distance_km?: number | null;
  bearing_degrees?: number | null;
  bearing_direction?: string | null;
  bearing_arrow?: string | null;
}

export interface GameState {
  remaining_questions: number;
  remaining_guesses: number;
  questions_asked: number;
  guesses_made: number;
  is_game_over: boolean;
  won: boolean;
  points?: number;
}

export interface GameResponse {
  user: User | null;
  date: string;
  state: GameState;
  questions: Question[];
  guesses: Guess[];
  country?: Country;
  powiat?: any;
  us_state?: any;
  wojewodztwo?: any;
  county?: any;
}

export interface CountryDisplay {
    id: number;
    name: string;
    iso2: string;
    iso3: string;
}

export interface FlagdleCountry {
  id: number;
  name: string;
  official_name?: string | null;
  iso2: string;
}

export interface FlagdleGuess {
  id: number;
  guess: string;
  country_id?: number | null;
  elapsed_seconds?: number;
  answer: boolean;
  distance_km?: number | null;
  bearing_degrees?: number | null;
  bearing_direction?: string | null;
  bearing_arrow?: string | null;
  matched_colors: string[];
  missed_colors: string[];
  remaining_colors_count?: number | null;
  matched_symbols: string[];
  revealed_tile?: number | null;
  guessed_at: string;
}

export interface FlagdleState {
  remaining_guesses: number;
  guesses_made: number;
  revealed_stage: number;
  is_game_over: boolean;
  won: boolean;
  points: number;
}

export interface FlagdleStateResponse {
  user: User | null;
  date: string;
  state: FlagdleState;
  guesses: FlagdleGuess[];
  questions: Question[];
  flag_asset_url?: string | null;
  country?: Country | null;
}

export interface FlagShadesChallenge {
  seed: string;
  is_daily: boolean;
  date: string;
  max_guesses: number;
  hint_unlock_guesses: number;
  token: string;
  flag_asset_url: string;
}

export interface FlagShadesGuessResult {
  answer: boolean;
  guess: string;
  country_id: number;
  iso2: string;
  distance_km: number | null;
  bearing_degrees: number | null;
  bearing_direction: string | null;
  bearing_arrow: string | null;
  matched_colors: string[];
  missed_colors: string[];
  remaining_colors_count: number | null;
  matched_symbols: string[];
  is_game_over: boolean;
  won: boolean;
  target_country?: { id: number; name: string } | null;
}

export interface RegionalSymbolComponentCredit {
  title: string;
  url: string;
  author: string;
  license: string;
  license_url: string;
}

export interface PowiatHeraldrySourceAttribution {
  title?: string | null;
  artist?: string | null;
  author?: string | null;
  license?: string | null;
  license_url?: string | null;
  source_url?: string | null;
  description?: string | null;
  context?: string | null;
  component_credits?: RegionalSymbolComponentCredit[];
}
export type RegionalSymbolScope = 'voivodeships' | 'london_boroughs' | 'england_counties';
export type MapQuizScope =
  | 'london_boroughs'
  | 'england_counties'
  | 'warsaw_districts'
  | 'krakow_districts'
  | 'olsztyn_districts'
  | 'gdansk_districts'
  | 'poznan_districts'
  | 'lublin_districts'
  | 'silesia_cities'
  | 'paris_arrondissements'
  | 'berlin_boroughs'
  | 'rome_rioni'
  | 'madrid_districts'
  | 'barcelona_districts'
  | 'manhattan_neighborhoods'
  | 'tokyo_wards'
  | 'vienna_districts'
  | 'seoul_districts'
  | 'istanbul_districts'
  | 'hong_kong_districts'
  | 'budapest_districts'
  | 'sf_neighborhoods'
  | 'poland_voivodeships'
  | 'france_regions'
  | 'germany_states'
  | 'italy_regions'
  | 'spain_regions'
  | 'ukraine_oblasts'
  | 'turkey_provinces'
  | 'japan_prefectures'
  | 'canada_provinces'
  | 'brazil_states'
  | 'mexico_states'
  | 'switzerland_cantons'
  | 'netherlands_provinces'
  | 'czechia_regions'
  | 'romania_counties';

export interface MapQuizEntity {
  id: number;
  name: string;
  aliases: string[];
  latitude: number;
  longitude: number;
}

export interface MapQuizTarget {
  id: number;
  name: string;
}

export interface MapQuizRoundAnswer {
  round: number;
  target_id: number;
  target_name: string;
  clicked_id: number;
  clicked_name: string;
  correct: boolean;
  distance_km?: number | null;
  points?: number;
}

export interface MapQuizDailyState {
  session_id: string;
  scope: MapQuizScope;
  date: string;
  total_rounds: number;
  current_round: number;
  current_target: MapQuizTarget | null;
  answers: MapQuizRoundAnswer[];
  score: number;
  is_completed: boolean;
  points: number | null;
  elapsed_seconds: number | null;
  ranked: boolean;
}

export interface MapQuizAnswerResponse {
  result: MapQuizRoundAnswer;
  state: MapQuizDailyState;
}

export interface RegionalSymbolCatalogEntry {
  id: number;
  name: string;
  voivodeship: string;
  flag_asset_url: string;
  thumbnail_asset_url?: string;
  aliases?: string[];
  source_attribution?: PowiatHeraldrySourceAttribution | null;
}


export interface PowiatHeraldryTarget {
  id: number;
  name: string;
  voivodeship: string;
}

export interface PowiatHeraldryItem {
  id: number;
  name: string;
  voivodeship: string;
  is_city_county: boolean;
  aliases?: string[];
}

export interface PowiatHeraldryGuessResult {
  answer: boolean;
  guess: string;
  powiat_id: number;
  voivodeship: string;
  distance_km: number | null;
  bearing_degrees: number | null;
  bearing_direction: string | null;
  bearing_arrow: string | null;
  same_voivodeship: boolean;
  guesses_made: number;
  remaining_guesses: number;
  is_game_over: boolean;
  won: boolean;
  points: number | null;
  ranked: boolean;
  registration_plates?: string[] | null;
  target_powiat?: PowiatHeraldryTarget | null;
  source_attribution?: PowiatHeraldrySourceAttribution | null;
  token?: string;
}

export interface PowiatHeraldryChallenge {
  seed: string;
  is_daily: boolean;
  date: string;
  max_guesses: number;
  hint_unlock_guesses: number;
  token: string;
  points: number | null;
  ranked: boolean;
  coat_asset_url: string;
  source_attribution?: PowiatHeraldrySourceAttribution | null;
  guesses?: PowiatHeraldryGuessResult[];
  is_game_over?: boolean;
  won?: boolean;
  registration_plates?: string[] | null;
  target_powiat?: PowiatHeraldryTarget | null;
}

export interface PatchNote {
  id: number;
  version: string;
  title: string;
  body: string;
  published_at: string;
}

export interface PatchNotesResponse {
  items: PatchNote[];
  total: number;
  page: number;
  limit: number;
}
export type SuggestionTopic = 'feedback' | 'bug' | 'feature' | 'data';

export interface SuggestionSubmission {
  topic: SuggestionTopic;
  message: string;
  rating?: number | null;
  name: string | null;
  email: string | null;
}

export interface Suggestion {
  id: number;
  topic: SuggestionTopic;
  message: string;
  rating?: number | null;
  name: string | null;
  email: string | null;
  created_at: string;
  reporter_username: string | null;
}

export interface RatingStatus {
  days_played: number;
  eligible: boolean;
  has_rated: boolean;
  min_days: number;
}

export interface AdminSuggestionsResponse {
  items: Suggestion[];
  total: number;
}

export type AdminQuestionSource = 'local_kb' | 'fallback' | 'invalid';

export interface AdminQuestionItem {
  id: number;
  mode: string;
  day_id: number;
  game_date: string;
  target_id: number;
  target_name: string;
  target_subtitle?: string | null;
  user_id?: number | null;
  username: string;
  is_guest: boolean;
  original_question: string;
  question?: string | null;
  valid: boolean;
  answer?: boolean | null;
  explanation: string;
  clarification?: string | null;
  context?: string | null;
  source: AdminQuestionSource;
  relation?: string | null;
  asked_at?: string | null;
  has_report: boolean;
  report_id?: number | null;
}

export interface AdminQuestionsListResponse {
  items: AdminQuestionItem[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminGameSessionTimelineEvent {
  event_type: 'question' | 'guess';
  id: number;
  timestamp?: string | null;
  question?: string | null;
  original_question?: string | null;
  valid?: boolean | null;
  answer?: boolean | null;
  explanation?: string | null;
  clarification?: string | null;
  source?: AdminQuestionSource | null;
  relation?: string | null;
  context?: string | null;
  guess?: string | null;
  correct?: boolean | null;
}

export interface AdminGameSessionItem {
  session_id: string;
  mode: string;
  day_id: number | null;
  game_date: string;
  target_name: string;
  target_subtitle?: string | null;
  user_id?: number | null;
  username: string;
  is_guest: boolean;
  status: 'won' | 'lost' | 'in_progress';
  questions_asked: number;
  guesses_made: number;
  duration_seconds?: number | null;
  points?: number | null;
  solved_count?: number | null;
  quiz_status?: 'started' | 'completed' | 'given_up' | null;
  active_elapsed_seconds?: number | null;
  started_at?: string | null;
  completed_at?: string | null;
  timeline: AdminGameSessionTimelineEvent[];
  quiz_solves: { powiat_id: number; name: string; active_elapsed_seconds: number }[];
}

export interface AdminGameSessionsResponse {
  items: AdminGameSessionItem[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminTopQuestionStat {
  text: string;
  count: number;
  yes_pct: number;
  win_correlation: number;
}

export interface AdminTopGuessStat {
  guess: string;
  count: number;
  correct_pct: number;
}

export interface AdminTargetStrategyStats {
  target_name: string;
  target_subtitle?: string | null;
  game_date: string;
  total_players: number;
  win_rate_pct: number;
  top_questions: AdminTopQuestionStat[];
  top_guesses: AdminTopGuessStat[];
  avg_questions_winners: number;
  avg_questions_losers: number;
}

export interface AdminInvalidateFallbackResponse {
  success: boolean;
  mode: string;
  question_id: number;
  message: string;
}

export interface LiveQuestionItem {
  id: number;
  mode: string;
  username: string;
  question: string;
  valid: boolean;
  answer?: boolean | null;
  explanation?: string | null;
  clarification?: string | null;
  asked_at?: string | null;
  target_name?: string | null;
  target_subtitle?: string | null;
  source?: string | null;
}

export interface LiveGuessItem {
  id: number;
  mode: string;
  username: string;
  guess: string;
  answer: boolean;
  guessed_at?: string | null;
  target_name?: string | null;
  target_subtitle?: string | null;
}

export interface LiveFeedData {
  recent_questions: LiveQuestionItem[];
  recent_guesses: LiveGuessItem[];
}

export type UserMessageSeverity = 'info' | 'warning';

export interface UserMessage {
  id: number;
  title: string;
  body: string;
  severity: UserMessageSeverity;
  sender_username?: string | null;
  created_at: string;
  read_at?: string | null;
}

export interface UserMessagesResponse {
  unread_count: number;
  messages: UserMessage[];
}

export interface AdminUserMessage {
  id: number;
  recipient_user_id: number;
  recipient_username: string;
  sender_user_id?: number | null;
  sender_username?: string | null;
  title: string;
  body: string;
  severity: UserMessageSeverity;
  created_at: string;
  read_at?: string | null;
}

export interface AdminUserMessagesResponse {
  total: number;
  messages: AdminUserMessage[];
}

export * from './worldChallenge';
export * from './atlasLink';
