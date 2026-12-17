import { recordPlayedDay } from './playDays';

export function recordDailyPlay(mode: string, date: string) {
  recordPlayedDay(date);
  try {
    window.localStorage.setItem(`daily_play_${mode}`, date);
  } catch {
    // Recommendations still work when browser storage is unavailable.
  }
}

export function hasDailyPlay(mode: string, date: string): boolean {
  try {
    return window.localStorage.getItem(`daily_play_${mode}`) === date;
  } catch {
    return false;
  }
}
