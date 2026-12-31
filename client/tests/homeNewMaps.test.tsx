import { expect, test } from 'bun:test';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { Window as TestWindow } from 'happy-dom';

function nextTurn() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

async function setupDom() {
  const dom = new TestWindow({ url: 'http://localhost/' });
  Object.defineProperty(dom.HTMLElement.prototype, 'attachEvent', { configurable: true, value: () => undefined });
  Object.defineProperty(dom.HTMLElement.prototype, 'detachEvent', { configurable: true, value: () => undefined });
  Object.defineProperty(dom, '__COUNTRYDLE_PRERENDER__', { configurable: true, value: true });
  const globals: Record<string, unknown> = {
    window: dom,
    document: dom.document,
    navigator: dom.navigator,
    localStorage: dom.localStorage,
    HTMLElement: dom.HTMLElement,
    Element: dom.Element,
    Node: dom.Node,
    KeyboardEvent: dom.KeyboardEvent,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [name, value] of Object.entries(globals)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  const container = dom.document.createElement('div');
  dom.document.body.appendChild(container);
  const root = createRoot(container as unknown as HTMLElement);
  return {
    dom,
    container,
    root,
    async dispose() {
      await act(async () => root.unmount());
      await dom.happyDOM.close();
      for (const [name, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      }
    },
  };
}

test('HomePage renders simplified hero, Featured puzzles with Atlas Link, and Cities & Regions with flags', async () => {
  const { container, root, dispose } = await setupDom();
  const { default: HomePage } = await import('../src/pages/HomePage');

  try {
    await act(async () => {
      root.render(
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>,
      );
      await nextTurn();
    });

    // Minimal hero: Countrydle. + Play + Play with a friend + Suggestions, no globe canvas or badge
    expect(container.querySelector('h1')?.textContent?.trim()).toBe('Countrydle.');
    expect(container.querySelector('a[href="/game"]')?.textContent?.trim()).toBe('Play');
    expect(container.querySelector('a[href="/friends"]')?.textContent?.trim()).toBe('Play with a friend');
    expect(container.querySelector('a[href="/contact"]')?.textContent?.trim()).toBe('Suggestions');
    expect(container.querySelector('canvas')).toBeNull();
    expect(container.querySelector('[data-testid="game-walkthrough-demo"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-testid="game-walkthrough-demo"] [aria-label^="Jump to step "]')).toHaveLength(6);
    expect(container.querySelector('[data-testid="game-walkthrough-demo"] button[aria-pressed]')).not.toBeNull();
    expect(container.querySelector('section[aria-labelledby="home-heading"] a[href="#new-maps"]')).toBeNull();
    expect(container.querySelectorAll('a[href="/explore"]')).toHaveLength(1);

    // Prerender invariants
    expect(container.querySelectorAll('p, li').length).toBeGreaterThanOrEqual(2);
    expect(container.textContent?.trim().length ?? 0).toBeGreaterThanOrEqual(160);

    // Featured puzzles: Atlas Link replaces Powiat Map Quiz / Daily License Plates, no "Also popular:"
    const featuredSection = container.querySelector('#maps')!;
    expect(featuredSection).not.toBeNull();
    const featuredTitles = Array.from(featuredSection.querySelectorAll('h3')).map((h) => h.textContent?.trim());
    expect(featuredTitles).toEqual(['Countrydle', 'Flagdle', 'Flag Shades', 'Atlas Link']);
    const atlasLinkCard = featuredSection.querySelector('a[href="/atlas-link"]');
    expect(atlasLinkCard).not.toBeNull();
    expect(atlasLinkCard?.textContent).toContain('New');
    expect(atlasLinkCard?.querySelector('[data-atlas-link-overlay]')).not.toBeNull();
    expect(featuredSection.querySelector('a[href="/world-plates"]')).toBeNull();
    expect(featuredSection.querySelector('a[href="/powiat-map-quiz"]')).toBeNull();
    expect(container.textContent).not.toContain('Also popular');

    // Cities & Regions tabs
    const section = container.querySelector('#new-maps')!;
    expect(section).not.toBeNull();
    expect(section.textContent).toContain('World Cities (20)');
    expect(section.textContent).toContain('Country Regions (16)');

    // City tab active by default with flag indicator + blurred flag backdrop
    expect(section.querySelector('a[href="/map-quiz/warsaw-districts"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/warsaw-districts/type"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/tokyo-wards"]')).not.toBeNull();
    expect(section.querySelector('img[src="https://flagcdn.com/w40/pl.png"]')).not.toBeNull();
    expect(section.querySelector('img[src="https://flagcdn.com/w160/pl.png"]')).not.toBeNull();

    // Switch to Country Regions tab
    const regionTab = Array.from(section.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes('Country Regions (16)'),
    ) as HTMLButtonElement;
    await act(async () => {
      regionTab.click();
      await nextTurn();
    });

    const regionTitles = Array.from(section.querySelectorAll('h3')).map((h) => h.textContent?.trim());
    const voivIdx = regionTitles.indexOf('Poland · Voivodeships');
    const powiatIdx = regionTitles.indexOf('Poland · Powiats');
    expect(voivIdx).toBeGreaterThanOrEqual(0);
    expect(powiatIdx).toBe(voivIdx + 1);

    expect(section.querySelector('a[href="/map-quiz/poland-voivodeships"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/poland-voivodeships/type"]')).not.toBeNull();
    expect(section.querySelector('a[href="/powiat-map-quiz"]')).not.toBeNull();
    expect(section.querySelector('a[href="/powiat-map-quiz/type"]')).toBeNull();
    expect(section.querySelector('a[href="/map-quiz/france-regions"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/romania-counties"]')).not.toBeNull();
    expect(section.querySelector('img[src="https://flagcdn.com/w40/fr.png"]')).not.toBeNull();
    expect(section.querySelector('img[src="https://flagcdn.com/w160/fr.png"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/warsaw-districts"]')).toBeNull();
  } finally {
    await dispose();
  }
});
