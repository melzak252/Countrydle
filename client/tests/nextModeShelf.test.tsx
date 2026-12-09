import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { Window as TestWindow } from 'happy-dom';
import GameResultDashboard from '../src/components/result-dashboard/GameResultDashboard';
import { DAILY_MODE_POOL, getNextDailyGames } from '../src/components/result-dashboard/NextModeShelf';

const today = '2026-11-29';

async function withBrowser<T>(run: (browser: TestWindow) => T | Promise<T>): Promise<T> {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const browser = new TestWindow({ url: 'http://localhost/' });
  Object.defineProperty(globalThis, 'window', { configurable: true, writable: true, value: browser });
  try {
    return await run(browser);
  } finally {
    await browser.happyDOM.close();
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

function modeCard(path: string) {
  const card = DAILY_MODE_POOL.find((item) => item.path === path);
  if (!card) throw new Error(`Missing daily mode card ${path}`);
  return card;
}

test('result dashboard shows three ordered next-game links between the divider and statistics', async () => {
  await withBrowser((browser) => {
    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(GameResultDashboard, {
          mode: 'countrydle',
          gameName: 'Countrydle',
          gamePath: '/game',
          won: true,
          variant: 'inline',
          metrics: [{ label: 'Played today', value: '1' }],
        }),
      ),
    );
    const container = browser.document.createElement('div');
    container.innerHTML = markup;
    const recommendation = container.querySelector('section[aria-label="Next daily games"]');
    const summary = container.querySelector('dl[aria-label="Summary metrics"]');
    const links = Array.from(
      recommendation?.querySelectorAll('ul[aria-label="Daily game suggestions"] a') ?? [],
    );

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/flagdle',
      '/powiat-map-quiz',
      '/us-state-map-quiz',
    ]);
    expect(markup.indexOf('aria-label="Next daily games"')).toBeLessThan(
      markup.indexOf('aria-label="Summary metrics"'),
    );
    expect(container.querySelectorAll('section[aria-label="Next daily games"]')).toHaveLength(1);
    expect(container.querySelector('section[aria-label="Recommended other modes"]')).toBeNull();
  });
});

test('an initialized game snapshot stays unplayed, while an answered question excludes it when alternatives exist', async () => {
  await withBrowser((browser) => {
    const countryKey = modeCard('/game').storageKey?.(today);
    expect(countryKey).toBeDefined();
    browser.localStorage.setItem(
      countryKey!,
      JSON.stringify({
        state: { questions_asked: 0, guesses_made: 0, is_game_over: false },
        questions: [],
        guesses: [],
      }),
    );

    expect(getNextDailyGames('/flagdle', today)[0]?.path).toBe('/game');

    browser.localStorage.setItem(
      countryKey!,
      JSON.stringify({
        state: { questions_asked: 1, guesses_made: 0, is_game_over: false },
        questions: [{ valid: true, answer: true }],
        guesses: [],
      }),
    );
    const recommendations = getNextDailyGames('/flagdle', today);
    expect(recommendations.map((item) => item.path)).not.toContain('/game');
  });
});

test('unplayed daily modes stay ahead of full repeatable quizzes, which backfill before played modes', async () => {
  await withBrowser((browser) => {
    const countryKey = modeCard('/game').storageKey?.(today);
    expect(countryKey).toBeDefined();
    browser.localStorage.setItem(
      countryKey!,
      JSON.stringify({
        state: { questions_asked: 1, guesses_made: 0, is_game_over: false },
        questions: [{ valid: true, answer: true }],
        guesses: [],
      }),
    );

    const recommendations = getNextDailyGames('/flagdle', today, DAILY_MODE_POOL.length);
    const indexOf = (path: string) => recommendations.findIndex((item) => item.path === path);

    expect(indexOf('/flag-shades')).toBeGreaterThanOrEqual(0);
    expect(indexOf('/flag-shades')).toBeLessThan(indexOf('/border-hop'));
    expect(indexOf('/border-hop')).toBeLessThan(indexOf('/game'));
    expect(indexOf('/quiz-tablic')).toBeLessThan(indexOf('/game'));
  });
});

test('daily quiz and heraldry activity demotes played games, but opening a heraldry session does not', async () => {
  await withBrowser((browser) => {
    browser.localStorage.setItem(`powiat_heraldry_daily_token_${today}`, 'opened');
    browser.localStorage.setItem(`map_quiz_london_boroughs_daily_${today}`, '1');
    const recommendations = () =>
      getNextDailyGames('/game', today, DAILY_MODE_POOL.length).map((item) => item.path);

    expect(recommendations().slice(0, 6)).toEqual([
      '/flagdle', '/powiat-map-quiz', '/us-state-map-quiz',
      '/herby-powiatow', '/flag-shades', '/map-quiz/england-counties',
    ]);

    // Unplayed London Boroughs stays below County Coats of Arms
    browser.localStorage.removeItem(`map_quiz_london_boroughs_daily_${today}`);
    const unplayedOrder = recommendations();
    expect(unplayedOrder.indexOf('/herby-powiatow')).toBeLessThan(
      unplayedOrder.indexOf('/map-quiz/london-boroughs'),
    );

    // Completing Countrydle via daily_play_country demotes /game in other modes
    browser.localStorage.setItem('daily_play_country', today);
    expect(getNextDailyGames('/flagdle', today).map((item) => item.path)).not.toContain('/game');

    browser.localStorage.setItem(`map_quiz_london_boroughs_daily_${today}`, '1');
    browser.localStorage.setItem('daily_play_county_coats', today);
    browser.localStorage.setItem('daily_play_map_border_hop:powiaty', today);
    const afterPlay = recommendations();
    expect(afterPlay[5]).toBe('/map-border-hop?mode=us_states');
    expect(afterPlay.indexOf('/quiz-herbow')).toBeLessThan(afterPlay.indexOf('/herby-powiatow'));
  });
});

test('current game identity ignores unrelated query parameters but distinguishes Border Hop modes', async () => {
  await withBrowser(() => {
    const countrySuggestions = getNextDailyGames('/game?source=result', today, DAILY_MODE_POOL.length);
    expect(countrySuggestions.map((item) => item.path)).not.toContain('/game');

    const powiatSuggestions = getNextDailyGames(
      '/map-border-hop?mode=powiaty&source=result',
      today,
      DAILY_MODE_POOL.length,
    );
    expect(powiatSuggestions.map((item) => item.path)).not.toContain('/map-border-hop?mode=powiaty');
    expect(powiatSuggestions.map((item) => item.path)).toContain('/map-border-hop?mode=us_states');

    const stateSuggestions = getNextDailyGames(
      '/map-border-hop?mode=us_states&source=result',
      today,
      DAILY_MODE_POOL.length,
    );
    expect(stateSuggestions.map((item) => item.path)).toContain('/map-border-hop?mode=powiaty');
    expect(stateSuggestions.map((item) => item.path)).not.toContain('/map-border-hop?mode=us_states');
  });
});
