import { afterAll, beforeAll, expect, mock, test } from 'bun:test';
import { act, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { Window as TestWindow } from 'happy-dom';
import type { FeatureCollection } from 'geojson';
import type { ExploreThemeId } from '../src/components/ExploreThemeViews';

const sampleMap: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { NAME: 'France', CONTINENT: 'Europe' },
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [[[5, 40], [25, 40], [25, 50], [5, 50], [5, 40]]],
          [[[-65, 15], [-60, 15], [-60, 20], [-65, 20], [-65, 15]]],
        ],
      },
    },
    {
      type: 'Feature',
      properties: { NAME: 'Russia', CONTINENT: 'Europe' },
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [[[20, 50], [24, 50], [24, 54], [20, 54], [20, 50]]],
          [[[100, 50], [110, 50], [110, 60], [100, 60], [100, 50]]],
        ],
      },
    },
    {
      type: 'Feature',
      properties: { NAME: 'China', CONTINENT: 'Asia' },
      geometry: { type: 'Polygon', coordinates: [[[60, 10], [80, 10], [80, 20], [60, 20], [60, 10]]] },
    },
    {
      type: 'Feature',
      properties: { NAME: 'Guam', CONTINENT: 'Oceania' },
      geometry: { type: 'Polygon', coordinates: [[[144, 13], [145, 13], [145, 14], [144, 14], [144, 13]]] },
    },
    {
      type: 'Feature',
      properties: { NAME: 'South Africa', CONTINENT: 'Africa' },
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [[[16, -34], [32, -34], [32, -22], [16, -22], [16, -34]]],
          [[[37, -47], [38, -47], [38, -46], [37, -46], [37, -47]]],
        ],
      },
    },
    {
      type: 'Feature',
      properties: { NAME: 'United States', CONTINENT: 'North America' },
      geometry: { type: 'Polygon', coordinates: [[[-124, 25], [-66, 25], [-66, 49], [-124, 49], [-124, 25]]] },
    },
    {
      type: 'Feature',
      properties: { NAME: 'Argentina', CONTINENT: 'South America' },
      geometry: { type: 'Polygon', coordinates: [[[-70, -55], [-60, -55], [-60, -35], [-70, -35], [-70, -55]]] },
    },
    {
      type: 'Feature',
      properties: { NAME: 'American Samoa', CONTINENT: 'Oceania' },
      geometry: { type: 'Polygon', coordinates: [[[-170, -14], [-169, -14], [-169, -13], [-170, -13], [-170, -14]]] },
    },
    {
      type: 'Feature',
      properties: { CONTINENT: 'Seven seas (open ocean)' },
      geometry: { type: 'Polygon', coordinates: [[[150, -10], [151, -10], [151, -9], [150, -9], [150, -10]]] },
    },
    {
      type: 'Feature',
      properties: { NAME: 'Frame edge test polygon', CONTINENT: 'Europe' },
      geometry: { type: 'Polygon', coordinates: [[[60, 35], [100, 35], [100, 45], [60, 45], [60, 35]]] },
    },
  ],
};

const requestedMapUrls: string[] = [];
const availableRegionalGames = [
  { scope: 'voivodeships', flags: false },
  { scope: 'voivodeships', flags: true },
  { scope: 'london_boroughs', flags: false },
  { scope: 'england_counties', flags: false },
  { scope: 'england_counties', flags: true },
] as const;

mock.module('../src/hooks/useMapData', () => ({
  useMapData: (url: string) => {
    requestedMapUrls.push(url);
    return { data: sampleMap, error: false, retry: () => undefined };
  },
}));
mock.module('../src/components/AdSenseUnit', () => ({ default: () => null }));
mock.module('../src/advertising', () => ({ setPageEditorialEligibility: () => undefined }));
const configuredApiUrl = 'https://api.countrydle.test/api';
const londonCoatThumbnailUrl = '/regional-symbols/london_boroughs/coat/thumbnails/1?v=westminster-v1';
const londonCoatAssetUrl = '/regional-symbols/london_boroughs/coat/assets/1?v=westminster-v1';
mock.module('../src/services/api', () => ({
  exploreService: {
    getPowiats: async () => [],
    getVoivodeships: async () => [],
    getCountries: async () => [],
    getUSStates: async () => [],
  },
  assetUrl: (url: string) => url.startsWith('/')
    ? `${configuredApiUrl.replace(/\/$/, '')}${url.replace(/^\/api(?=\/)/, '')}`
    : url,
  regionalSymbolGames: availableRegionalGames,
  regionalSymbolLabels: {
    voivodeships: 'Voivodeship',
    london_boroughs: 'London Borough',
    england_counties: 'English Ceremonial County',
  },
  regionalSymbolPath: (scope: string, flags: boolean) => `/regional-symbols/${scope}/${flags ? 'flag' : 'coat'}`,
  regionalSymbolsService: (scope: string, flags: boolean) => ({
    getCatalog: async () => {
      const mode = flags ? 'flag' : 'coat';
      const fullAssetUrl = scope === 'london_boroughs' && !flags
        ? londonCoatAssetUrl
        : `/regional-symbols/${scope}/${mode}/assets/1?v=westminster-v1`;
      const thumbnailAssetUrl = scope === 'england_counties' && flags
        ? undefined
        : scope === 'london_boroughs' && !flags
          ? londonCoatThumbnailUrl
          : `/regional-symbols/${scope}/${mode}/thumbnails/1?v=westminster-v1`;
      return [
        { id: 1, name: 'Westminster', voivodeship: 'London', flag_asset_url: fullAssetUrl, ...(thumbnailAssetUrl ? { thumbnail_asset_url: thumbnailAssetUrl } : {}) },
        { id: 2, name: 'Camden', voivodeship: 'London', flag_asset_url: `/regional-symbols/${scope}/${mode}/assets/2?v=camden-v1`, thumbnail_asset_url: `/regional-symbols/${scope}/${mode}/thumbnails/2?v=camden-v1` },
      ];
    },
  }),
}));

const dom = new TestWindow({ url: 'http://localhost/explore' });
Object.defineProperty(dom, '__COUNTRYDLE_PRERENDER__', { configurable: true, value: true });
const previousGlobals = new Map<string, PropertyDescriptor | undefined>();
let createRoot: typeof import('react-dom/client').createRoot;
let ExplorePage: typeof import('../src/pages/ExplorePage').default;

beforeAll(async () => {
  for (const [name, value] of Object.entries({
    window: dom,
    document: dom.document,
    navigator: dom.navigator,
    localStorage: dom.localStorage,
    HTMLElement: dom.HTMLElement,
    Element: dom.Element,
    Node: dom.Node,
    Event: dom.Event,
    KeyboardEvent: dom.KeyboardEvent,
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    previousGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  ({ createRoot } = await import('react-dom/client'));
  ({ default: ExplorePage } = await import('../src/pages/ExplorePage'));
});
afterAll(async () => {
  await dom.happyDOM.close();
  for (const [name, descriptor] of previousGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function renderExplore(theme?: ExploreThemeId) {
  requestedMapUrls.length = 0;
  const container = dom.document.createElement('div');
  container.innerHTML = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ExplorePage, theme ? { theme } : undefined)));
  return container;
}

function pathBounds(path: string | null | undefined) {
  const points = [...(path ?? '').matchAll(/[ML](-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)]
    .map((match) => [Number(match[1]), Number(match[2])] as const);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

test('Explore theme hub renders all 6 theme tiles with natural landscape world and duel map frames', () => {
  const container = renderExplore();
  const tiles = [...container.querySelectorAll('a[data-theme-tile]')];
  expect(tiles.map((t) => t.getAttribute('href'))).toEqual([
    '/explore/questions',
    '/explore/maps',
    '/explore/flags',
    '/explore/plates',
    '/explore/borders',
    '/friends',
  ]);
  expect(container.textContent).toContain('each choose a secret place');

  const worldMap = container.querySelector('a[data-theme-tile="questions"] svg[data-game-artwork="map"]');
  const worldBounds = pathBounds(worldMap?.querySelector('path')?.getAttribute('d'));
  expect(worldMap?.getAttribute('data-map-frame')).toBe('worldwide');
  expect(worldMap?.getAttribute('viewBox')).toBe('0 0 160 160');
  expect(worldMap?.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
  expect(worldBounds.width / worldBounds.height).toBeCloseTo(2.1, 1);
  expect(worldBounds.left).toBeGreaterThanOrEqual(5);
  expect(worldBounds.top).toBeGreaterThanOrEqual(5);
  expect(worldBounds.left + worldBounds.width).toBeLessThanOrEqual(155);
  expect(worldBounds.top + worldBounds.height).toBeLessThanOrEqual(155);

  const duelMap = container.querySelector('a[data-theme-tile="duels"] svg[data-game-artwork="duel-map"]');
  const duelPanels = [...(duelMap?.querySelectorAll('path[data-map-panel]') ?? [])];
  expect(duelPanels).toHaveLength(2);
  for (const [index, panel] of duelPanels.entries()) {
    const bounds = pathBounds(panel.getAttribute('d'));
    expect(bounds.width).toBeGreaterThan(135);
    expect(bounds.width / bounds.height).toBeCloseTo(321 / 115, 1);
    expect(bounds.top + bounds.height / 2).toBeCloseTo(index === 0 ? 38 : 122, 1);
  }
  expect(duelMap?.textContent).toContain('VS');
});

test('Questions theme view renders all 11 deduction modes and proportional clipped continent maps', () => {
  const container = renderExplore('questions');
  expect(container.querySelectorAll('[data-theme-view="questions"] a[href^="/"]').length).toBeGreaterThanOrEqual(11);
  for (const href of ['/game', '/atlas-link', '/world-challenge', '/europe', '/asia', '/africa', '/americas', '/us-states', '/wojewodztwa', '/powiaty', '/countydle']) {
    expect(container.querySelector(`[data-theme-view="questions"] a[href="${href}"]`)).not.toBeNull();
  }

  const regions = [
    { route: '/europe', frame: 'europe', parts: 3 },
    { route: '/asia', frame: 'asia', parts: 2 },
    { route: '/americas', frame: 'americas', parts: 2 },
    { route: '/africa', frame: 'africa', parts: 1 },
  ] as const;

  for (const region of regions) {
    const map = container.querySelector(`a[href="${region.route}"] svg[data-game-artwork="map"]`);
    expect(map?.getAttribute('data-map-frame')).toBe(region.frame);
    const path = map?.querySelector('path')?.getAttribute('d') ?? '';
    expect((path.match(/M/g) ?? []).length).toBe(region.parts);
    const points = [...path.matchAll(/[ML](-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)]
      .map((match) => [Number(match[1]), Number(match[2])] as const);
    expect(points.every(([x, y]) => x >= 5 && x <= 155 && y >= 5 && y <= 155)).toBe(true);
  }

  const ringAspectRatio = (route: string) => {
    const path = container.querySelector(`a[href="${route}"] path`)?.getAttribute('d') ?? '';
    const points = [...path.split('Z')[0].matchAll(/[ML](-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)]
      .map((match) => [Number(match[1]), Number(match[2])] as const);
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    return (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys));
  };
  expect(ringAspectRatio('/europe')).toBeCloseTo(1.12, 2);
  expect(ringAspectRatio('/asia')).toBeCloseTo(0.83, 2);
  expect(ringAspectRatio('/americas')).toBeCloseTo(2.35, 2);
});

test('Map Quizzes theme view renders all 39 maps with pluralization, Click/Type links, and interactive filtering', async () => {
  const staticContainer = renderExplore('maps');
  expect(staticContainer.querySelectorAll('#map-quiz-results article')).toHaveLength(39);
  expect(staticContainer.querySelectorAll('#map-quiz-results a a')).toHaveLength(0);
  expect(staticContainer.querySelector('#map-quiz-results a[href="/map-quiz/japan-prefectures/type"]')).not.toBeNull();
  expect(staticContainer.querySelector('#map-quiz-results a[href="/powiat-map-quiz"]')).not.toBeNull();
  expect(staticContainer.querySelector('#map-quiz-results a[href="/us-state-map-quiz"]')).not.toBeNull();
  expect(staticContainer.textContent).toContain('17 communities');
  expect(staticContainer.textContent).toContain('42 counties');
  expect(staticContainer.textContent).toContain('23 osiedla');
  expect(staticContainer.textContent).toContain('22 rioni');
  expect(staticContainer.textContent).toContain('Daily · 10 states · one attempt per UTC day');

  Object.defineProperty(dom, '__COUNTRYDLE_PRERENDER__', { configurable: true, value: false });
  const container = dom.document.createElement('div');
  dom.document.body.appendChild(container);
  const root = createRoot(container as unknown as HTMLElement);
  const setInputValue = async (input: HTMLInputElement, value: string) => {
    const tracker = (input as unknown as { _valueTracker?: { setValue: (v: string) => void } })._valueTracker;
    const setter = Object.getOwnPropertyDescriptor(dom.HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      input.focus();
      setter.call(input, value);
      tracker?.setValue(value === '' ? '__prev__' : '');
      input.dispatchEvent(new dom.Event('input', { bubbles: true }));
    });
  };

  try {
    await act(async () => {
      root.render(createElement(MemoryRouter, null, createElement(ExplorePage, { theme: 'maps' })));
      await Promise.resolve();
    });

    const searchInput = container.querySelector('#map-quiz-search') as HTMLInputElement;
    await setInputValue(searchInput, 'Japan');
    expect(container.querySelectorAll('#map-quiz-results article')).toHaveLength(2);
    expect(container.querySelector('#map-quiz-results a[href="/map-quiz/japan-prefectures"]')).not.toBeNull();
    expect(container.querySelector('#map-quiz-results a[href="/map-quiz/tokyo-wards"]')).not.toBeNull();

    await setInputValue(searchInput, 'Gdansk');
    expect(container.querySelectorAll('#map-quiz-results article')).toHaveLength(1);
    expect(container.querySelector('#map-quiz-results a[href="/map-quiz/gdansk-districts"]')).not.toBeNull();

    await setInputValue(searchInput, '');

    const scopeTabs = [...container.querySelectorAll('[aria-label="Map quiz scope"] button')];
    await act(async () => { scopeTabs[1]?.click(); });
    expect(container.querySelectorAll('#map-quiz-results article')).toHaveLength(18);
    await act(async () => { scopeTabs[2]?.click(); });
    expect(container.querySelectorAll('#map-quiz-results article')).toHaveLength(21);
    await act(async () => { scopeTabs[0]?.click(); });

    const regionBtns = [...container.querySelectorAll('[aria-label="Filter maps by region"] button')];
    await act(async () => { regionBtns.find((b) => b.textContent === 'Europe')?.click(); });
    expect(container.querySelector('#map-quiz-results a[href="/map-quiz/germany-states"]')).not.toBeNull();
    expect(container.querySelector('#map-quiz-results a[href="/map-quiz/warsaw-districts"]')).not.toBeNull();
    expect(container.querySelector('#map-quiz-results a[href="/map-quiz/london-boroughs"]')).not.toBeNull();
    expect(container.querySelector('#map-quiz-results a[href="/map-quiz/tokyo-wards"]')).toBeNull();

    await act(async () => { regionBtns.find((b) => b.textContent === 'Poland')?.click(); });
    expect(container.querySelector('#map-quiz-results a[href="/map-quiz/warsaw-districts"]')).not.toBeNull();
    expect(container.querySelector('#map-quiz-results a[href="/map-quiz/germany-states"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    Object.defineProperty(dom, '__COUNTRYDLE_PRERENDER__', { configurable: true, value: true });
    container.remove();
  }
});

test('Flags & Heraldry theme view renders Flagdle, Flag Shades, Polish pairs, and dynamic UK/PL symbols', async () => {
  Object.defineProperty(dom, '__COUNTRYDLE_PRERENDER__', { configurable: true, value: false });
  const container = dom.document.createElement('div');
  dom.document.body.appendChild(container);
  const root = createRoot(container as unknown as HTMLElement);

  try {
    await act(async () => {
      root.render(createElement(MemoryRouter, null, createElement(ExplorePage, { theme: 'flags' })));
      await Promise.resolve();
      await Promise.resolve();
    });

    const flagdleImages = [...(container.querySelector('a[href="/flagdle"] [data-game-artwork="flag-montage"]')?.querySelectorAll('img') ?? [])];
    expect(flagdleImages.map((img) => img.getAttribute('src'))).toEqual([
      'https://flagcdn.com/w320/jp.png',
      'https://flagcdn.com/w320/br.png',
      'https://flagcdn.com/w320/za.png',
      'https://flagcdn.com/w320/se.png',
    ]);
    const shadeImages = [...(container.querySelector('a[href="/flag-shades"] [data-game-artwork="flag-shades"]')?.querySelectorAll('img') ?? [])];
    expect(shadeImages).toHaveLength(4);
    expect(shadeImages.every((img) => img.classList.contains('grayscale'))).toBe(true);

    expect(container.querySelector('img[data-game-artwork="coat"][src="/coats/1.png"]')).not.toBeNull();
    expect(container.querySelector('a[href="/quiz-herbow"]')).not.toBeNull();
    expect(container.querySelector('a[href="/flagi-powiatow"]')).not.toBeNull();
    expect(container.querySelector('a[href="/quiz-flag-powiatow"]')).not.toBeNull();
    expect(container.querySelector('a[href="/regional-symbols/london_boroughs/coat"] img[data-game-artwork="coat"]')?.getAttribute('src')).toBe(`${configuredApiUrl}${londonCoatThumbnailUrl}`);
    expect(container.querySelector('a[href="/regional-symbols/london_boroughs/coat/quiz"]')).not.toBeNull();
    expect(container.querySelector('a[href="/regional-symbols/england_counties/flag"] img[data-game-artwork="flag"]')?.getAttribute('src')).toBe(`${configuredApiUrl}/regional-symbols/england_counties/flag/assets/1?v=westminster-v1`);
    expect(container.querySelectorAll('[data-theme-view="flags"] a a')).toHaveLength(0);
  } finally {
    await act(async () => root.unmount());
    Object.defineProperty(dom, '__COUNTRYDLE_PRERENDER__', { configurable: true, value: true });
    container.remove();
  }
});

test('License Plates and Border Games theme views render all routes cleanly, and hub toggles to Reference Atlas', async () => {
  const plates = renderExplore('plates');
  for (const href of ['/world-plates', '/world-plates/quiz', '/quiz-tablic']) {
    expect(plates.querySelector(`[data-theme-view="plates"] a[href="${href}"]`)).not.toBeNull();
  }
  expect(plates.querySelector('[data-theme-view="plates"] a[href="/world-plates/atlas"]')).toBeNull();

  const borders = renderExplore('borders');
  for (const href of ['/border-hop', '/border-hop?mode=powiaty', '/border-hop?mode=us_states', '/map-border-hop?mode=powiaty', '/map-border-hop?mode=us_states']) {
    expect(borders.querySelector(`[data-theme-view="borders"] a[href="${href}"]`)).not.toBeNull();
  }

  Object.defineProperty(dom, '__COUNTRYDLE_PRERENDER__', { configurable: true, value: false });
  const container = dom.document.createElement('div');
  dom.document.body.appendChild(container);
  const root = createRoot(container as unknown as HTMLElement);
  try {
    await act(async () => {
      root.render(createElement(MemoryRouter, null, createElement(ExplorePage)));
      await Promise.resolve();
    });
    const atlasBtn = [...container.querySelectorAll('[aria-label="Explorer view"] button')].find((b) => b.textContent?.includes('Reference Atlas'));
    await act(async () => { atlasBtn?.click(); });
    expect(container.querySelector('[data-theme-tile]')).toBeNull();
    expect(container.querySelector('[aria-label="Atlas fact collections"]')).not.toBeNull();
    const modesBtn = [...container.querySelectorAll('[aria-label="Explorer view"] button')].find((b) => b.textContent?.includes('Game Modes'));
    await act(async () => { modesBtn?.click(); });
    expect(container.querySelectorAll('[data-theme-tile]')).toHaveLength(6);
  } finally {
    await act(async () => root.unmount());
    Object.defineProperty(dom, '__COUNTRYDLE_PRERENDER__', { configurable: true, value: true });
    container.remove();
  }
});
