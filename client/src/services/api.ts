import axios from 'axios';
import type { CountyFlagCatalogEntry } from '../lib/countyFlagCatalog';
import type {
  AdminGameSessionsResponse,
  AdminInvalidateFallbackResponse,
  AdminQuestionsListResponse,
  AdminSuggestionsResponse,
  AdminTargetStrategyStats,
  AnswerReport,
  AnswerReportMode,
  AnswerReportStatus,
  CacheStats,
  CountryDisplay,
  DashboardLeaderboardPayload,
  DashboardLeaderboardPeriod,
  DashboardSummary,
  FlagdleCountry,
  FlagdleGuess,
  FlagdleStateResponse,
  FlagShadesChallenge,
  FlagShadesGuessResult,
  GameResponse,
  Guess,
  LeaderboardEntry,
  LeaderboardPeriod,
  LiveFeedData,
  PatchNotesResponse,
  PowiatHeraldryChallenge,
  PowiatHeraldryGuessResult,
  PowiatHeraldryItem,
  RegionalSymbolScope,
  RegionalSymbolCatalogEntry,
  MapQuizScope,
  MapQuizEntity,
  MapQuizDailyState,
  MapQuizAnswerResponse,
  Question,
  QuestionTestEntity,
  QuestionTestMode,
  QuestionTestRequest,
  QuestionTestResult,
  SuggestionSubmission,
  TemplateDivergence,
  TemplateDivergenceStatus,
} from '../types';
import type { CountryCostReport } from '../types/countryCostReport';
import { isCountryAvailable } from '../lib/countryEligibility';
import { MAP_QUIZ_SCOPES, mapQuizPath as catalogMapQuizPath } from '../lib/mapQuizCatalog';

export const API_URL = typeof window !== 'undefined' && window.__COUNTRYDLE_PRERENDER__ === true
  ? '/api'
  : import.meta.env.VITE_API_URL || '/api';
export function assetUrl(url: string): string {
  return url.startsWith('/') ? `${API_URL.replace(/\/$/, '')}${url.replace(/^\/api(?=\/)/, '')}` : url;
}


const api = axios.create({
  baseURL: API_URL,
  withCredentials: true, // Important for cookies
});

api.interceptors.request.use((config) => {
  try {
    if (localStorage.getItem('user')) {
      config.headers['X-Client-Authenticated'] = 'true';
    }
  } catch {
    // HttpOnly-cookie requests still work when browser storage is unavailable.
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      try {
        localStorage.removeItem('user');
        if (window.location.pathname !== '/login') {
          localStorage.setItem('session_expired', 'true');
        }
      } catch {
        // A denied storage API must not prevent session recovery.
      }
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export const authService = {

  login: async (formData: FormData) => {
    const response = await api.post('/login', formData);
    return response.data;
  },
  logout: async () => {
    const response = await api.post('/logout');
    return response.data;
  },
  register: async (userData: any) => {
    const response = await api.post('/register', userData);
    return response.data;
  },
  verifyEmail: async (token: string) => {
    const response = await api.get(`/verify-email?token=${token}`);
    return response.data;
  },
  resendVerification: async (identifier: string) => {
    const response = await api.post('/resend-verification', { identifier });
    return response.data;
  },
  googleLogin: async (credential: string, rememberMe = false) => {
    const response = await api.post('/google-signin', { credential, remember_me: rememberMe });
    return response.data;
  },
  updateProfile: async (data: { username: string; email?: string }) => {
    const response = await api.post('/users/update', data);
    return response.data;
  }
};

export const userMessageService = {
  list: async () => {
    const response = await api.get<import('../types').UserMessagesResponse>('/users/me/messages');
    return response.data;
  },
  markRead: async (messageId: number) => {
    const response = await api.post<import('../types').UserMessage>(`/users/me/messages/${messageId}/read`);
    return response.data;
  },
  markAllRead: async (): Promise<{ marked_read: number }> => {
    const response = await api.post<{ marked_read: number }>('/users/me/messages/read-all');
    return response.data;
  },
};


export const gameService = {
  getLeaderboard: async (type: LeaderboardPeriod = 'monthly'): Promise<LeaderboardEntry[]> => {
    const response = await api.get<LeaderboardEntry[]>('/countrydle/statistics/leaderboard', { params: { type } });
    return response.data;
  },
  getUserStats: async (username: string): Promise<any> => {
    const response = await api.get(`/countrydle/statistics/users/${username}`);
    return response.data;
  },
  getUserProfileStats: async (username: string): Promise<any> => {
    const response = await api.get(`/users/${username}/stats`);
    return response.data;
  },
  getState: async (): Promise<GameResponse> => {
    const response = await api.get('/countrydle/state');
    return response.data;
  },
  getCountries: async (): Promise<CountryDisplay[]> => {
    const response = await api.get('/countrydle/countries');
    return response.data.filter((country: CountryDisplay) => isCountryAvailable(country.name));
  },
  askQuestion: async (question: string): Promise<Question> => {
    const response = await api.post('/countrydle/question', { question });
    return response.data;
  },
  makeGuess: async (guess: string, country_id?: number, elapsed_seconds?: number): Promise<Guess> => {
    const response = await api.post('/countrydle/guess', { guess, country_id, elapsed_seconds });
    return response.data;
  },
  getHistory: async (): Promise<any> => {
    const response = await api.get('/countrydle/statistics/history');
    return response.data;
  },
  syncGuestData: async (data: any): Promise<GameResponse> => {
    const response = await api.post('/countrydle/sync', data);
    return response.data;
  },
  reveal: async (): Promise<CountryDisplay> => {
    const response = await api.get('/countrydle/reveal');
    return response.data;
  },
};

export interface PowiatMapEntity {
  id: number;
  nazwa: string;
}

export interface PowiatMapQuizAnswer {
  round: number;
  target_name: string;
  guess_id: number;
  clicked_name?: string | null;
  correct: boolean;
  distance_km?: number | null;
  points?: number;
}

export interface PowiatMapQuizDailyState {
  date: string;
  round_count: number;
  expected_round: number;
  current_target: string | null;
  score: number;
  points?: number;
  elapsed_seconds?: number | null;
  is_complete: boolean;
  answers: PowiatMapQuizAnswer[];
  last_answer: {
    round: number;
    guess_id: number;
    clicked_name?: string | null;
    correct: boolean;
    distance_km?: number | null;
    points?: number;
  } | null;
}

export interface PowiatMapQuizHistoryItem {
  date: string;
  score: number;
  points?: number;
  round_count: number;
  completed_at: string | null;
  answers: PowiatMapQuizAnswer[];
}

export interface PowiatMapQuizHistory {
  items: PowiatMapQuizHistoryItem[];
  total: number;
}

export interface PowiatMapQuizDailyStats {
  date: string;
  completed_count: number | null;
  average_score: number | null;
  score_distribution: Record<string, number> | null;
}

export const powiatMapQuizService = {
  getDaily: async (): Promise<PowiatMapQuizDailyState> => {
    const response = await api.get<PowiatMapQuizDailyState>('/powiatdle/map-quiz/daily');
    return response.data;
  },
  submitAnswer: async (payload: { guess_id: number; expected_round: number }): Promise<PowiatMapQuizDailyState> => {
    const response = await api.post<PowiatMapQuizDailyState>('/powiatdle/map-quiz/daily/answer', payload);
    return response.data;
  },
  getHistory: async (): Promise<PowiatMapQuizHistory> => {
    const response = await api.get<PowiatMapQuizHistory>('/powiatdle/map-quiz/history');
    return response.data;
  },
  getDailyStats: async (): Promise<PowiatMapQuizDailyStats> => {
    const response = await api.get<PowiatMapQuizDailyStats>('/powiatdle/map-quiz/daily/stats');
    return response.data;
  },
  claimDaily: async (): Promise<PowiatMapQuizDailyState> => {
    const response = await api.post<PowiatMapQuizDailyState>('/powiatdle/map-quiz/daily/claim', {});
    return response.data;
  },
};

export const powiatService = {
  getState: async (): Promise<any> => {
    const response = await api.get('/powiatdle/state');
    return response.data;
  },
  getPowiaty: async (): Promise<PowiatMapEntity[]> => {
    const response = await api.get<PowiatMapEntity[]>('/powiatdle/powiaty');
    return response.data;
  },
  askQuestion: async (question: string): Promise<any> => {
    const response = await api.post('/powiatdle/question', { question });
    return response.data;
  },
  makeGuess: async (guess: string, powiat_id?: number, elapsed_seconds?: number): Promise<any> => {
    const response = await api.post('/powiatdle/guess', { guess, powiat_id, elapsed_seconds });
    return response.data;
  },
  getLeaderboard: async (type: LeaderboardPeriod = 'monthly'): Promise<LeaderboardEntry[]> => {
    const response = await api.get<LeaderboardEntry[]>('/powiatdle/leaderboard', { params: { type } });
    return response.data;
  },
  getHistory: async (): Promise<any[]> => {
    const response = await api.get('/powiatdle/history');
    return response.data;
  },
  syncGuestData: async (data: any): Promise<any> => {
    const response = await api.post('/powiatdle/sync', data);
    return response.data;
  },
  reveal: async (): Promise<any> => {
    const response = await api.get('/powiatdle/reveal');
    return response.data;
  },
};

export const usStateService = {
  getState: async (): Promise<any> => {
    const response = await api.get('/us_statedle/state');
    return response.data;
  },
  getStates: async (): Promise<any[]> => {
    const response = await api.get('/us_statedle/states');
    return response.data;
  },
  askQuestion: async (question: string): Promise<any> => {
    const response = await api.post('/us_statedle/question', { question });
    return response.data;
  },
  makeGuess: async (guess: string, us_state_id?: number, elapsed_seconds?: number): Promise<any> => {
    const response = await api.post('/us_statedle/guess', { guess, us_state_id, elapsed_seconds });
    return response.data;
  },
  getLeaderboard: async (type: LeaderboardPeriod = 'monthly'): Promise<LeaderboardEntry[]> => {
    const response = await api.get<LeaderboardEntry[]>('/us_statedle/leaderboard', { params: { type } });
    return response.data;
  },
  getHistory: async (): Promise<any[]> => {
    const response = await api.get('/us_statedle/history');
    return response.data;
  },
  syncGuestData: async (data: any): Promise<any> => {
    const response = await api.post('/us_statedle/sync', data);
    return response.data;
  },
  reveal: async (): Promise<any> => {
    const response = await api.get('/us_statedle/reveal');
    return response.data;
  },
};

export const wojewodztwoService = {
  getState: async (): Promise<any> => {
    const response = await api.get('/wojewodztwodle/state');
    return response.data;
  },
  getWojewodztwa: async (): Promise<any[]> => {
    const response = await api.get('/wojewodztwodle/wojewodztwa');
    return response.data;
  },
  askQuestion: async (question: string): Promise<any> => {
    const response = await api.post('/wojewodztwodle/question', { question });
    return response.data;
  },
  makeGuess: async (guess: string, wojewodztwo_id?: number, elapsed_seconds?: number): Promise<any> => {
    const response = await api.post('/wojewodztwodle/guess', { guess, wojewodztwo_id, elapsed_seconds });
    return response.data;
  },
  getLeaderboard: async (type: LeaderboardPeriod = 'monthly'): Promise<LeaderboardEntry[]> => {
    const response = await api.get<LeaderboardEntry[]>('/wojewodztwodle/leaderboard', { params: { type } });
    return response.data;
  },
  getHistory: async (): Promise<any[]> => {
    const response = await api.get('/wojewodztwodle/history');
    return response.data;
  },
  syncGuestData: async (data: any): Promise<any> => {
    const response = await api.post('/wojewodztwodle/sync', data);
    return response.data;
  },
  reveal: async (): Promise<any> => {
    const response = await api.get('/wojewodztwodle/reveal');
    return response.data;
  },
};

export const countydleService = {
  getState: async (): Promise<any> => {
    const response = await api.get('/countydle/state');
    return response.data;
  },
  getCounties: async (): Promise<any[]> => {
    const response = await api.get('/countydle/counties');
    return response.data;
  },
  askQuestion: async (question: string): Promise<any> => {
    const response = await api.post('/countydle/question', { question });
    return response.data;
  },
  makeGuess: async (guess: string, county_id?: number, elapsed_seconds?: number): Promise<any> => {
    const response = await api.post('/countydle/guess', { guess, county_id, elapsed_seconds });
    return response.data;
  },
  getLeaderboard: async (type: LeaderboardPeriod = 'monthly'): Promise<LeaderboardEntry[]> => {
    const response = await api.get<LeaderboardEntry[]>('/countydle/leaderboard', { params: { type } });
    return response.data;
  },
  getHistory: async (): Promise<any[]> => {
    const response = await api.get('/countydle/history');
    return response.data;
  },
  syncGuestData: async (data: any): Promise<any> => {
    const response = await api.post('/countydle/sync', data);
    return response.data;
  },
  reveal: async (): Promise<any> => {
    const response = await api.get('/countydle/reveal');
    return response.data;
  },
};

export const createContinentalService = (continent: string) => ({
  getState: async (): Promise<GameResponse> => {
    const response = await api.get(`/continental/${continent}/state`);
    return response.data;
  },
  getCountries: async (): Promise<CountryDisplay[]> => {
    const response = await api.get(`/continental/${continent}/countries`);
    return response.data.filter((country: CountryDisplay) => isCountryAvailable(country.name, continent));
  },
  askQuestion: async (question: string): Promise<Question> => {
    const response = await api.post(`/continental/${continent}/question`, { question });
    return response.data;
  },
  makeGuess: async (guess: string, country_id?: number, elapsed_seconds?: number): Promise<Guess> => {
    const response = await api.post(`/continental/${continent}/guess`, { guess, country_id, elapsed_seconds });
    return response.data;
  },
  getLeaderboard: async (type: LeaderboardPeriod = 'monthly'): Promise<LeaderboardEntry[]> => {
    const response = await api.get<LeaderboardEntry[]>(`/continental/${continent}/leaderboard`, { params: { type } });
    return response.data;
  },
  getHistory: async (): Promise<unknown[]> => {
    const response = await api.get(`/continental/${continent}/history`);
    return response.data;
  },
  syncGuestData: async (data: unknown): Promise<GameResponse> => {
    const response = await api.post(`/continental/${continent}/sync`, data);
    return response.data;
  },
  reveal: async (): Promise<CountryDisplay> => {
    const response = await api.get(`/continental/${continent}/reveal`);
    return response.data;
  },
});

export const europeService = createContinentalService('europe');
export const asiaService = createContinentalService('asia');
export const africaService = createContinentalService('africa');
export const americasService = createContinentalService('americas');
export const flagdleService = {
  getLeaderboard: async (type: LeaderboardPeriod = 'monthly'): Promise<LeaderboardEntry[]> => {
    const response = await api.get<LeaderboardEntry[]>('/flagdle/leaderboard', { params: { type } });
    return response.data;
  },
  getHistory: async (): Promise<unknown[]> => {
    const response = await api.get('/flagdle/history');
    return response.data;
  },
  getState: async (): Promise<FlagdleStateResponse> => {
    const response = await api.get('/flagdle/state');
    return response.data;
  },
  getCountries: async (): Promise<FlagdleCountry[]> => {
    const response = await api.get('/flagdle/countries');
    return response.data.filter((country: FlagdleCountry) => isCountryAvailable(country.name));
  },
  makeGuess: async (data: { guess: string; country_id?: number; elapsed_seconds?: number }): Promise<FlagdleGuess> => {
    const response = await api.post('/flagdle/guess', data);
    return response.data;
  },
  askQuestion: async (question: string): Promise<Question> => {
    const response = await api.post('/flagdle/question', { question });
    return response.data;
  },
  reveal: async (): Promise<CountryDisplay> => {
    const response = await api.get('/flagdle/reveal');
    return response.data;
  },
  getEndState: async (): Promise<FlagdleStateResponse> => {
    const response = await api.get('/flagdle/end/state');
    return response.data;
  },
  syncGuestData: async (data: unknown): Promise<FlagdleStateResponse> => {
    const response = await api.post('/flagdle/sync', data);
    return response.data;
  },
};

export const flagShadesService = {
  getChallenge: async (seed?: string): Promise<FlagShadesChallenge> => {
    const response = await api.get<FlagShadesChallenge>('/flagdle/shades/challenge', {
      params: seed ? { seed } : undefined,
    });
    return response.data;
  },
  submitGuess: async (data: {
    token: string;
    guess: string;
    country_id?: number;
    guesses_made: number;
  }): Promise<FlagShadesGuessResult> => {
    const response = await api.post<FlagShadesGuessResult>('/flagdle/shades/guess', data);
    return response.data;
  },
  getCountries: async (): Promise<FlagdleCountry[]> => {
    const response = await api.get('/flagdle/countries');
    return response.data.filter((country: FlagdleCountry) => isCountryAvailable(country.name));
  },
};
export interface CoatsQuizSolve {
  powiat_ids: number[];
  answer: string;
  elapsed_seconds: number;
}

export interface CoatsQuizStats {
  finished_runs: number;
  tracking_started_at: string | null;
  coats: { powiat_id: number; solved_count: number; average_active_seconds: number | null }[];
}

export const coatsQuizService = {
  start: async (): Promise<{ run_id: string }> =>
    (await api.post<{ run_id: string }>('/powiatdle/heraldry/quiz/runs', {})).data,
  finish: async (runId: string, result: { status: 'completed' | 'given_up'; elapsed_seconds: number; solves: CoatsQuizSolve[] }): Promise<void> => {
    await api.post(`/powiatdle/heraldry/quiz/runs/${encodeURIComponent(runId)}/finish`, result);
  },
  stats: async (): Promise<CoatsQuizStats> =>
    (await api.get<CoatsQuizStats>('/powiatdle/heraldry/quiz/stats')).data,
};


export const powiatHeraldryService = {
  getLeaderboard: async (type: LeaderboardPeriod = 'monthly'): Promise<LeaderboardEntry[]> =>
    (await api.get<LeaderboardEntry[]>('/powiatdle/heraldry/leaderboard', { params: { type } })).data,
  sync: async (): Promise<PowiatHeraldryChallenge> =>
    (await api.post<PowiatHeraldryChallenge>('/powiatdle/heraldry/sync', {})).data,
  getChallenge: async (params?: { seed?: string; token?: string }): Promise<PowiatHeraldryChallenge> => {
    const response = await api.get<PowiatHeraldryChallenge>('/powiatdle/heraldry/challenge', {
      params,
    });
    return response.data;
  },
  submitGuess: async (data: {
    token: string;
    guess: string;
    powiat_id?: number;
  }): Promise<PowiatHeraldryGuessResult> => {
    const response = await api.post<PowiatHeraldryGuessResult>('/powiatdle/heraldry/guess', data);
    return response.data;
  },
  getCounties: async (): Promise<PowiatHeraldryItem[]> => {
    const response = await api.get<PowiatHeraldryItem[]>('/powiatdle/heraldry/counties');
    return response.data;
  },
};

export const countyFlagsService = {
  getLeaderboard: async (type: LeaderboardPeriod = 'monthly'): Promise<LeaderboardEntry[]> =>
    (await api.get<LeaderboardEntry[]>('/powiatdle/flags/leaderboard', { params: { type } })).data,
  sync: async (): Promise<PowiatHeraldryChallenge> =>
    (await api.post<PowiatHeraldryChallenge>('/powiatdle/flags/sync', {})).data,
  getChallenge: async (params?: { seed?: string; token?: string }): Promise<PowiatHeraldryChallenge> =>
    (await api.get<PowiatHeraldryChallenge>('/powiatdle/flags/challenge', { params })).data,
  submitGuess: async (data: { token: string; guess: string; powiat_id?: number }): Promise<PowiatHeraldryGuessResult> =>
    (await api.post<PowiatHeraldryGuessResult>('/powiatdle/flags/guess', data)).data,
  getCounties: async (): Promise<PowiatHeraldryItem[]> =>
    (await api.get<PowiatHeraldryItem[]>('/powiatdle/flags/counties')).data,
  getCatalog: async (): Promise<CountyFlagCatalogEntry[]> =>
    (await api.get<CountyFlagCatalogEntry[]>('/powiatdle/flags/catalog')).data,
};

export const countyFlagsQuizService = {
  start: async (): Promise<{ run_id: string }> =>
    (await api.post<{ run_id: string }>('/powiatdle/flags/quiz/runs', {})).data,
  finish: async (runId: string, result: { status: 'completed' | 'given_up'; elapsed_seconds: number; solves: CoatsQuizSolve[] }): Promise<void> => {
    await api.post(`/powiatdle/flags/quiz/runs/${encodeURIComponent(runId)}/finish`, result);
  },
  stats: async (): Promise<CoatsQuizStats> => {
    const { flags, ...stats } = (await api.get<Omit<CoatsQuizStats, 'coats'> & { flags: CoatsQuizStats['coats'] }>('/powiatdle/flags/quiz/stats')).data;
    return { ...stats, coats: flags };
  },
};

export interface PlatesQuizSolve {
  powiat_ids: number[];
  answer: string;
  elapsed_seconds: number;
}

export interface PlatesQuizStats {
  finished_runs: number;
  tracking_started_at: string | null;
  powiats: { powiat_id: number; solved_count: number; average_active_seconds: number | null }[];
}

export const platesQuizService = {
  start: async (): Promise<{ run_id: string }> =>
    (await api.post<{ run_id: string }>('/powiatdle/plates/quiz/runs', {})).data,
  finish: async (
    runId: string,
    result: { status: 'completed' | 'given_up'; elapsed_seconds: number; solves: PlatesQuizSolve[] },
  ): Promise<void> => {
    await api.post(`/powiatdle/plates/quiz/runs/${encodeURIComponent(runId)}/finish`, result);
  },
  stats: async (): Promise<PlatesQuizStats> =>
    (await api.get<PlatesQuizStats>('/powiatdle/plates/quiz/stats')).data,
};

export const regionalSymbolLabels: Record<RegionalSymbolScope, string> = {
  voivodeships: 'Voivodeship',
  london_boroughs: 'London Borough',
  england_counties: 'English Ceremonial County',
};

export const regionalSymbolNouns: Record<RegionalSymbolScope, string> = {
  voivodeships: 'voivodeship',
  london_boroughs: 'London borough',
  england_counties: 'English ceremonial county',
};

export const regionalSymbolGames: ReadonlyArray<{ scope: RegionalSymbolScope; flags: boolean }> = [
  { scope: 'voivodeships', flags: false },
  { scope: 'voivodeships', flags: true },
  { scope: 'london_boroughs', flags: false },
  { scope: 'england_counties', flags: false },
  { scope: 'england_counties', flags: true },
];

export function regionalSymbolPath(scope: RegionalSymbolScope, flags: boolean) {
  return `/regional-symbols/${scope}/${flags ? 'flag' : 'coat'}`;
}

function createRegionalSymbolsService(scope: RegionalSymbolScope, flags: boolean) {
  const base = `/regional-symbols/${scope}/${flags ? 'flag' : 'coat'}`;
  return {
    getLeaderboard: async (type: LeaderboardPeriod = 'monthly'): Promise<LeaderboardEntry[]> =>
      (await api.get<LeaderboardEntry[]>(`${base}/leaderboard`, { params: { type } })).data,
    sync: async (): Promise<PowiatHeraldryChallenge> =>
      (await api.post<PowiatHeraldryChallenge>(`${base}/sync`, {})).data,
    getChallenge: async (params?: { seed?: string; token?: string }): Promise<PowiatHeraldryChallenge> =>
      (await api.get<PowiatHeraldryChallenge>(`${base}/challenge`, { params })).data,
    submitGuess: async (data: { token: string; guess: string; powiat_id?: number }): Promise<PowiatHeraldryGuessResult> =>
      (await api.post<PowiatHeraldryGuessResult>(`${base}/guess`, data)).data,
    getCounties: async (): Promise<PowiatHeraldryItem[]> =>
      (await api.get<PowiatHeraldryItem[]>(`${base}/counties`)).data,
    getCatalog: async (): Promise<RegionalSymbolCatalogEntry[]> =>
      (await api.get<RegionalSymbolCatalogEntry[]>(`${base}/catalog`)).data,
    quiz: {
      start: async (): Promise<{ run_id: string }> =>
        (await api.post<{ run_id: string }>(`${base}/quiz/runs`, {})).data,
      finish: async (runId: string, result: { status: 'completed' | 'given_up'; elapsed_seconds: number; solves: CoatsQuizSolve[] }): Promise<void> => {
        await api.post(`${base}/quiz/runs/${encodeURIComponent(runId)}/finish`, result);
      },
      stats: async (): Promise<CoatsQuizStats> => {
        const data = (await api.get<CoatsQuizStats & { flags?: CoatsQuizStats['coats'] }>(`${base}/quiz/stats`)).data;
        return { ...data, coats: data.coats ?? data.flags ?? [] };
      },
    },
  };
}

const regionalServices = {
  voivodeships: { coat: createRegionalSymbolsService('voivodeships', false), flag: createRegionalSymbolsService('voivodeships', true) },
  london_boroughs: { coat: createRegionalSymbolsService('london_boroughs', false), flag: createRegionalSymbolsService('london_boroughs', true) },
  england_counties: { coat: createRegionalSymbolsService('england_counties', false), flag: createRegionalSymbolsService('england_counties', true) },
};

export function regionalSymbolsService(scope: RegionalSymbolScope, flags: boolean) {
  return regionalServices[scope][flags ? 'flag' : 'coat'];
}

export const mapQuizScopes: ReadonlyArray<MapQuizScope> = MAP_QUIZ_SCOPES;

export function mapQuizPath(scope: MapQuizScope): string {
  return catalogMapQuizPath(scope);
}

function createMapQuizService(scope: MapQuizScope | 'us_states') {
  const base = `/map-quiz/${scope}`;
  return {
    getDaily: async (): Promise<MapQuizDailyState> =>
      (await api.get<MapQuizDailyState>(`${base}/daily`)).data,
    submitAnswer: async (data: { entity_id: number; round?: number }): Promise<MapQuizAnswerResponse> =>
      (await api.post<MapQuizAnswerResponse>(`${base}/answer`, data)).data,
    sync: async (): Promise<MapQuizDailyState> =>
      (await api.post<MapQuizDailyState>(`${base}/sync`, {})).data,
    getLeaderboard: async (type: LeaderboardPeriod = 'monthly'): Promise<LeaderboardEntry[]> =>
      (await api.get<LeaderboardEntry[]>(`${base}/leaderboard`, { params: { type } })).data,
    getEntities: async (): Promise<MapQuizEntity[]> =>
      (await api.get<MapQuizEntity[]>(`${base}/entities`)).data,
  };
}

const mapQuizServices: Record<MapQuizScope, ReturnType<typeof createMapQuizService>> = Object.fromEntries(
  MAP_QUIZ_SCOPES.map((scope) => [scope, createMapQuizService(scope)]),
) as Record<MapQuizScope, ReturnType<typeof createMapQuizService>>;

export const usStateMapQuizService = createMapQuizService('us_states');

export function mapQuizService(scope: MapQuizScope) {
  return mapQuizServices[scope];
}

export interface BlogSourceLink {
  label: string;
  url: string;
}

export interface BlogPostUpdate {
  title?: string;
  subtitle?: string;
  summary?: string;
  fast_facts?: Record<string, unknown> | null;
  fun_facts?: Record<string, unknown>[];
  deduction_masterclass?: Record<string, unknown> | null;
  content_markdown?: string;
  source_links?: BlogSourceLink[];
  editorial_note?: string | null;
}

export const blogService = {
  getPosts: async (page = 1, limit = 12, search?: string) => {
    const params = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
    if (search && search.trim()) params.append('search', search.trim());
    const response = await api.get(`/blog?${params.toString()}`);
    return response.data;
  },
  getPostBySlug: async (slugOrDate: string) => {
    const response = await api.get(`/blog/${slugOrDate}`);
    return response.data;
  },
  getLatestPost: async () => {
    const response = await api.get('/blog/latest');
    return response.data;
  },
  listAdminPosts: async (page = 1, limit = 12, search?: string) => {
    const params = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
    if (search && search.trim()) params.append('search', search.trim());
    const response = await api.get(`/blog/admin/posts?${params.toString()}`);
    return response.data;
  },
  getAdminPost: async (id: number) => {
    const response = await api.get(`/blog/admin/posts/${id}`);
    return response.data;
  },
  updatePost: async (id: number, payload: BlogPostUpdate, expectedUpdatedAt: string) => {
    const response = await api.patch(`/blog/admin/posts/${id}`, { ...payload, expected_updated_at: expectedUpdatedAt });
    return response.data;
  },
  reviewPost: async (id: number, expected_updated_at: string) => {
    const response = await api.post(`/blog/admin/posts/${id}/review`, { expected_updated_at });
    return response.data;
  },
  unreviewPost: async (id: number) => {
    const response = await api.post(`/blog/admin/posts/${id}/unreview`);
    return response.data;
  },
};

export type BorderHopMode = 'countries' | 'us_states' | 'powiaty';

export interface BorderHopChallenge {
  mode: BorderHopMode;
  start: string | null;
  target: string;
  connected: boolean;
  is_island: boolean;
  optimal_hops: number | null;
  optimal_path: string[] | null;
  message?: string | null;
}

export interface BorderHopVerification {
  valid: boolean;
  hops: number;
  optimal_hops: number | null;
  is_optimal: boolean;
  rank: 'gold' | 'silver' | 'bronze' | null;
  optimal_path?: string[] | null;
  error_step?: string[] | null;
  message?: string | null;
}

export interface BorderNeighborResponse {
  name: string;
  neighbors: string[];
  is_island: boolean;
}

export const exploreService = {
  getModes: async () => {
    const response = await api.get('/explore/modes');
    return response.data;
  },
  getCountries: async (params?: { search?: string; region?: string; limit?: number }) => {
    const p = new URLSearchParams();
    if (params?.search) p.append('search', params.search);
    if (params?.region) p.append('region', params.region);
    if (params?.limit) p.append('limit', params.limit.toString());
    const response = await api.get(`/explore/countries?${p.toString()}`);
    return response.data;
  },
  getCountryDetail: async (identifier: string) => {
    const response = await api.get(`/explore/countries/${encodeURIComponent(identifier)}`);
    return response.data;
  },
  getUSStates: async (params?: { search?: string; region?: string }) => {
    const p = new URLSearchParams();
    if (params?.search) p.append('search', params.search);
    if (params?.region) p.append('region', params.region);
    const response = await api.get(`/explore/us-states?${p.toString()}`);
    return response.data;
  },
  getUSStateDetail: async (name: string) => {
    const response = await api.get(`/explore/us-states/${encodeURIComponent(name)}`);
    return response.data;
  },
  getVoivodeships: async (search?: string) => {
    const p = new URLSearchParams();
    if (search) p.append('search', search);
    const response = await api.get(`/explore/voivodeships?${p.toString()}`);
    return response.data;
  },
  getVoivodeshipDetail: async (name: string) => {
    const response = await api.get(`/explore/voivodeships/${encodeURIComponent(name)}`);
    return response.data;
  },
  getPowiats: async (params?: { search?: string; voivodeship?: string; county_type?: string }) => {
    const p = new URLSearchParams();
    if (params?.search) p.append('search', params.search);
    if (params?.voivodeship) p.append('voivodeship', params.voivodeship);
    if (params?.county_type) p.append('county_type', params.county_type);
    const qs = p.toString();
    const response = await api.get(`/explore/powiats${qs ? `?${qs}` : ''}`);
    return response.data;
  },
  getPowiatDetail: async (nameOrId: string | number) => {
    const response = await api.get(`/explore/powiats/${encodeURIComponent(String(nameOrId))}`);
    return response.data;
  },
  getBorderHopChallenge: async (params?: { mode?: BorderHopMode; target?: string; origin?: string; seed?: string }) => {
    const p = new URLSearchParams();
    if (params?.mode) p.append('mode', params.mode);
    if (params?.target) p.append('target', params.target);
    if (params?.origin) p.append('origin', params.origin);
    if (params?.seed) p.append('seed', params.seed);
    const qs = p.toString();
    const response = await api.get<BorderHopChallenge>(`/explore/border-hop/challenge${qs ? `?${qs}` : ''}`);
    return response.data;
  },
  getBorderNeighbors: async (name: string, mode?: BorderHopMode) => {
    const p = new URLSearchParams({ name });
    if (mode) p.append('mode', mode);
    const response = await api.get<BorderNeighborResponse>(`/explore/border-hop/neighbors?${p.toString()}`);
    return response.data;
  },
  verifyBorderHop: async (payload: { mode: BorderHopMode; start: string; target: string; path: string[]; is_daily?: boolean; elapsed_seconds?: number }) => {
    const response = await api.post<BorderHopVerification>('/explore/border-hop/verify', payload);
    return response.data;
  },
};

export type AdminQuestionsResponse = {
  items: any[];
  total: number;
  limit: number;
  offset: number;
};

export type CountryFactsResponse = {
  game_type?: string | null;
  entity?: { id: number; name: string } | null;
  country: { id: number; name: string; official_name?: string | null };
  scalar_facts: Array<{ relation: string; column: string; value_type: string; value: any }>;
  list_facts: Array<{
    relation: string;
    table: string;
    value_column: string;
    metadata_columns: string[];
    values: Array<{ value: string; metadata: Record<string, any> }>;
  }>;
};

export type CountryFactChangeLogEntry = {
  id: number;
  user_id: number | null;
  game_type?: string;
  entity_id?: number | null;
  entity_name?: string | null;
  country_id: number;
  country_name: string;
  relation: string;
  operation: string;
  old_value: string | null;
  new_value: string | null;
  sqlite_table: string;
  sqlite_column: string;
  note: string | null;
  server_version: string | null;
  created_at: string;
  user?: { username?: string | null; email?: string | null } | null;
};

const normalizeAdminQuestionsResponse = (data: any, limit: number, offset: number): AdminQuestionsResponse => {
  if (Array.isArray(data)) {
    return { items: data, total: data.length, limit, offset };
  }
  return data;
};

export const reportService = {
  submit: async (
    mode: AnswerReportMode,
    questionId: number,
    comment: string,
    reportToken?: string | null,
  ): Promise<{ id: number }> => {
    const response = await api.post<{ id: number }>('/answer-reports', {
      mode,
      question_id: questionId,
      comment,
      report_token: reportToken,
    });
    return response.data;
  },
};
export const suggestionService = {
  submit: async (suggestion: SuggestionSubmission): Promise<{ id: number }> => {
    const response = await api.post<{ id: number }>('/suggestions', suggestion);
    return response.data;
  },
  getRatingStatus: async (): Promise<import('../types').RatingStatus> => {
    const response = await api.get<import('../types').RatingStatus>('/suggestions/rating-status');
    return response.data;
  },
};

export const adminSuggestionService = {
  getSuggestions: async (page = 1, limit = 25, signal?: AbortSignal): Promise<AdminSuggestionsResponse> => {
    const response = await api.get<AdminSuggestionsResponse>('/admin/suggestions', {
      params: { page, limit },
      signal,
    });
    return response.data;
  },
};


export const adminService = {
  getCountrydleCosts: async (days = 7, signal?: AbortSignal): Promise<CountryCostReport> => {
    const response = await api.get<CountryCostReport>('/admin/countrydle-costs', { params: { days }, signal });
    return response.data;
  },
  getCacheStats: async (signal?: AbortSignal): Promise<CacheStats> => {
    const response = await api.get<CacheStats>('/cache-stats', { signal, timeout: 10_000 });
    return response.data;
  },
  getQuestionTestEntities: async (mode: QuestionTestMode, signal?: AbortSignal): Promise<QuestionTestEntity[]> => {
    const response = await api.get<QuestionTestEntity[]>('/admin/question-tests/entities', { params: { mode }, signal });
    return response.data;
  },
  testQuestion: async (request: QuestionTestRequest): Promise<QuestionTestResult> => {
    const response = await api.post<QuestionTestResult>('/admin/question-tests', request);
    return response.data;
  },
  getAnswerReports: async (
    status: AnswerReportStatus,
    page: number,
    limit = 25,
    mode?: AnswerReportMode,
  ): Promise<{ items: AnswerReport[]; total: number }> => {
    const response = await api.get<{ items: AnswerReport[]; total: number }>('/admin/answer-reports', {
      params: { status, page, limit, mode },
    });
    return response.data;
  },
  reviewAnswerReport: async (id: number, reviewed: boolean): Promise<AnswerReport> => {
    const response = await api.patch<AnswerReport>(`/admin/answer-reports/${id}`, { reviewed });
    return response.data;
  },
  getTemplateDivergences: async (
    status: TemplateDivergenceStatus = 'open',
    page = 1,
    limit = 25,
    mode?: string,
  ): Promise<{ items: TemplateDivergence[]; total: number }> => {
    const response = await api.get<{ items: TemplateDivergence[]; total: number }>('/admin/template-divergences', {
      params: { status, page, limit, mode },
    });
    return response.data;
  },
  reviewTemplateDivergence: async (id: number, reviewed: boolean): Promise<TemplateDivergence> => {
    const response = await api.patch<TemplateDivergence>(`/admin/template-divergences/${id}`, { reviewed });
    return response.data;
  },
  getOverview: async () => {
    const response = await api.get('/admin/overview');
    return response.data;
  },
  getUsers: async (page = 1, limit = 25, search?: string) => {
    const params = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
    if (search && search.trim()) params.append('search', search.trim());
    const response = await api.get(`/admin/users?${params.toString()}`);
    return response.data;
  },
  getLiveFeed: async (mode?: string): Promise<LiveFeedData> => {
    const params = new URLSearchParams();
    if (mode && mode !== 'all') params.append('mode', mode);
    const qs = params.toString();
    const response = await api.get<LiveFeedData>(`/admin/live-feed${qs ? `?${qs}` : ''}`);
    return response.data;
  },
  getQuestions: async (params: {
    mode?: string;
    search?: string;
    date?: string;
    source?: string;
    answer?: string;
    target_name?: string;
    has_report?: boolean;
    page?: number;
    limit?: number;
  }): Promise<AdminQuestionsListResponse> => {
    const qp = new URLSearchParams();
    if (params.mode && params.mode !== 'all') qp.append('mode', params.mode);
    if (params.search?.trim()) qp.append('search', params.search.trim());
    if (params.date) qp.append('date', params.date);
    if (params.source && params.source !== 'all') qp.append('source', params.source);
    if (params.answer && params.answer !== 'all') qp.append('answer', params.answer);
    if (params.target_name?.trim()) qp.append('target_name', params.target_name.trim());
    if (typeof params.has_report === 'boolean') qp.append('has_report', String(params.has_report));
    if (params.page) qp.append('page', params.page.toString());
    if (params.limit) qp.append('limit', params.limit.toString());
    const response = await api.get<AdminQuestionsListResponse>(`/admin/questions?${qp.toString()}`);
    return response.data;
  },
  getGameSessions: async (params: {
    mode?: string;
    date?: string;
    status?: string;
    player_type?: string;
    page?: number;
    limit?: number;
  }): Promise<AdminGameSessionsResponse> => {
    const qp = new URLSearchParams();
    if (params.mode && params.mode !== 'all') qp.append('mode', params.mode);
    if (params.date) qp.append('date', params.date);
    if (params.status && params.status !== 'all') qp.append('status', params.status);
    if (params.player_type && params.player_type !== 'all') qp.append('player_type', params.player_type);
    if (params.page) qp.append('page', params.page.toString());
    if (params.limit) qp.append('limit', params.limit.toString());
    const response = await api.get<AdminGameSessionsResponse>(`/admin/game-sessions?${qp.toString()}`);
    return response.data;
  },
  getTargetStrategyStats: async (params: {
    mode?: string;
    date?: string;
  }): Promise<AdminTargetStrategyStats> => {
    const qp = new URLSearchParams();
    if (params.mode && params.mode !== 'all') qp.append('mode', params.mode);
    if (params.date) qp.append('date', params.date);
    const response = await api.get<AdminTargetStrategyStats>(`/admin/game-sessions/stats?${qp.toString()}`);
    return response.data;
  },
  invalidateQuestionFallback: async (mode: string, questionId: number): Promise<AdminInvalidateFallbackResponse> => {
    const response = await api.post<AdminInvalidateFallbackResponse>('/admin/questions/invalidate-fallback', {
      mode,
      question_id: questionId,
    });
    return response.data;
  },
  getCountrydleQuestions: async (limit = 50, offset = 0): Promise<AdminQuestionsResponse> => {
    const response = await api.get('/countrydle/admin/questions', { params: { limit, offset } });
    return normalizeAdminQuestionsResponse(response.data, limit, offset);
  },
  getPowiatdleQuestions: async (limit = 50, offset = 0): Promise<AdminQuestionsResponse> => {
    const response = await api.get('/powiatdle/admin/questions', { params: { limit, offset } });
    return normalizeAdminQuestionsResponse(response.data, limit, offset);
  },
  getUSStatedleQuestions: async (limit = 50, offset = 0): Promise<AdminQuestionsResponse> => {
    const response = await api.get('/us_statedle/admin/questions', { params: { limit, offset } });
    return normalizeAdminQuestionsResponse(response.data, limit, offset);
  },
  getWojewodztwodleQuestions: async (limit = 50, offset = 0): Promise<AdminQuestionsResponse> => {
    const response = await api.get('/wojewodztwodle/admin/questions', { params: { limit, offset } });
    return normalizeAdminQuestionsResponse(response.data, limit, offset);
  },
  getContinentalQuestions: async (limit = 50, offset = 0, continent?: string): Promise<AdminQuestionsResponse> => {
    const params: Record<string, any> = { limit, offset };
    if (continent && continent !== 'all') params.continent = continent;
    const response = await api.get('/continental/admin/questions', { params });
    return normalizeAdminQuestionsResponse(response.data, limit, offset);
  },
  getCountryFacts: async (countryIdOrName: number | string, gameType = 'countrydle'): Promise<CountryFactsResponse> => {
    const params = typeof countryIdOrName === 'number'
      ? { game_type: gameType, entity_id: countryIdOrName, country_id: countryIdOrName }
      : { game_type: gameType, entity_name: countryIdOrName, country_name: countryIdOrName };
    const response = await api.get('/countrydle/admin/country-facts', { params });
    return response.data;
  },
  updateCountryScalarFact: async (countryId: number, relation: string, value: any, note?: string, gameType = 'countrydle'): Promise<CountryFactsResponse> => {
    const response = await api.patch('/countrydle/admin/country-facts/scalar', { game_type: gameType, entity_id: countryId, country_id: countryId, relation, value, note });
    return response.data;
  },
  addCountryListFact: async (countryId: number, relation: string, value: string, metadata: Record<string, any> = {}, note?: string, gameType = 'countrydle'): Promise<CountryFactsResponse> => {
    const response = await api.post('/countrydle/admin/country-facts/list-values', { game_type: gameType, entity_id: countryId, country_id: countryId, relation, value, metadata, note });
    return response.data;
  },
  deleteCountryListFact: async (countryId: number, relation: string, value: string, note?: string, gameType = 'countrydle'): Promise<CountryFactsResponse> => {
    const response = await api.delete('/countrydle/admin/country-facts/list-values', { data: { game_type: gameType, entity_id: countryId, country_id: countryId, relation, value, note } });
    return response.data;
  },
  getCountryFactChangeLog: async (limit = 50, offset = 0): Promise<CountryFactChangeLogEntry[]> => {
    const response = await api.get('/countrydle/admin/country-facts/change-log', { params: { limit, offset } });
    return response.data;
  },
  sendUserMessage: async (payload: {
    recipient_user_id: number;
    title: string;
    body: string;
    severity: import('../types').UserMessageSeverity;
  }): Promise<import('../types').AdminUserMessage> => {
    const response = await api.post<import('../types').AdminUserMessage>('/admin/messages', payload);
    return response.data;
  },
  getUserMessages: async (
    userId?: number,
    limit = 50,
  ): Promise<import('../types').AdminUserMessagesResponse> => {
    const params: Record<string, number> = { limit };
    if (userId !== undefined) params.user_id = userId;
    const response = await api.get<import('../types').AdminUserMessagesResponse>('/admin/messages', { params });
    return response.data;
  },
  deleteUserMessage: async (messageId: number): Promise<{ deleted: boolean; id: number }> => {
    const response = await api.delete<{ deleted: boolean; id: number }>(`/admin/messages/${messageId}`);
    return response.data;
  },
};


export const timeService = {
  getServerTime: async (): Promise<{ server_time: string; next_game_at: string }> => {
    const response = await api.get('/time');
    return response.data;
  }
};

export const patchNotesService = {
  getPatchNotes: async (
    page = 1,
    limit = 10,
    signal?: AbortSignal,
  ): Promise<PatchNotesResponse> => {
    const response = await api.get<PatchNotesResponse>('/patch-notes', {
      params: { page, limit },
      signal,
    });
    return response.data;
  },
};

export const statsService = {
  getSummary: async (
    mode: string,
    params?: {
      date?: string | null;
      period?: DashboardLeaderboardPeriod;
      limit?: number;
    },
    signal?: AbortSignal,
  ): Promise<DashboardSummary> => {
    const query: Record<string, string | number> = {};
    if (params?.date) query.date = params.date;
    if (params?.period) query.period = params.period;
    if (params?.limit) query.limit = params.limit;
    const response = await api.get<DashboardSummary>(`/stats/${encodeURIComponent(mode)}/summary`, {
      params: query,
      signal,
    });
    return response.data;
  },
  getLeaderboard: async (
    mode: string,
    params?: {
      date?: string | null;
      period?: DashboardLeaderboardPeriod;
      limit?: number;
      offset?: number;
    },
    signal?: AbortSignal,
  ): Promise<DashboardLeaderboardPayload> => {
    const query: Record<string, string | number> = {};
    if (params?.date) query.date = params.date;
    if (params?.period) query.period = params.period;
    if (params?.limit) query.limit = params.limit;
    if (params?.offset !== undefined) query.offset = params.offset;
    const response = await api.get<DashboardLeaderboardPayload>(`/stats/${encodeURIComponent(mode)}/leaderboard`, {
      params: query,
      signal,
    });
    return response.data;
  },
  syncGuestResults: async (): Promise<{ claimed: number }> => {
    const response = await api.post<{ claimed: number }>('/stats/sync-guest-results', {});
    return response.data;
  },
};

export const worldChallengeService = {
  getPresets: async (): Promise<import('../types').ChallengePreset[]> => {
    const response = await api.get<import('../types').ChallengePreset[]>('/world-challenge/presets');
    return response.data;
  },
  getSession: async (params?: {
    seed?: string;
    preset?: string;
  }): Promise<import('../types').WorldChallengeSession> => {
    const query: Record<string, string> = {};
    if (params?.seed) query.seed = params.seed;
    if (params?.preset) query.preset = params.preset;
    const response = await api.get<import('../types').WorldChallengeSession>('/world-challenge/session', {
      params: query,
    });
    return response.data;
  },
  askQuestion: async (payload: {
    token: string;
    question: string;
    questions_asked: number;
    guesses_made: number;
    elapsed_seconds?: number;
  }): Promise<import('../types').WorldChallengeQuestionResponse> => {
    const response = await api.post<import('../types').WorldChallengeQuestionResponse>(
      '/world-challenge/question',
      payload,
    );
    return response.data;
  },
  makeGuess: async (payload: {
    token: string;
    guess?: string;
    country_id?: number;
    questions_asked: number;
    guesses_made: number;
    elapsed_seconds?: number;
  }): Promise<import('../types').WorldChallengeGuessResponse> => {
    const response = await api.post<import('../types').WorldChallengeGuessResponse>(
      '/world-challenge/guess',
      payload,
    );
    return response.data;
  },
};

export const atlasLinkService = {
  getSession: async (
    mode: import('../types').AtlasLinkMode = 'daily',
    difficulty: import('../types').AtlasLinkDifficulty = 'medium',
    seed?: string,
  ): Promise<import('../types').AtlasLinkSessionResponse> => {
    const params: Record<string, string> = { mode, difficulty };
    if (seed) params.seed = seed;
    const response = await api.get<import('../types').AtlasLinkSessionResponse>(
      '/atlas-link/session',
      { params },
    );
    return response.data;
  },
  submitGuess: async (payload: {
    token: string;
    guess: string;
    previous_guesses: string[];
    elapsed_seconds?: number;
  }): Promise<import('../types').AtlasLinkGuessResponse> => {
    const response = await api.post<import('../types').AtlasLinkGuessResponse>(
      '/atlas-link/guess',
      payload,
    );
    return response.data;
  },
  giveUp: async (payload: {
    token: string;
    previous_guesses: string[];
    elapsed_seconds?: number;
  }): Promise<import('../types').AtlasLinkGuessResponse> => {
    const response = await api.post<import('../types').AtlasLinkGuessResponse>(
      '/atlas-link/give-up',
      payload,
    );
    return response.data;
  },
};

export default api;
