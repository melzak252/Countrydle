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

test('HomePage showcases 35 new city & region maps with category tabs and Click/Type links', async () => {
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

    // Hero badge links to #new-maps and Explore appears once
    const badgeLink = container.querySelector('a[href="#new-maps"]');
    expect(badgeLink).not.toBeNull();
    expect(badgeLink?.textContent).toContain('35 city & region maps');
    expect(container.querySelectorAll('a[href="/explore"]')).toHaveLength(1);

    // Featured puzzles trimmed to 4 exact games; "Also popular:" hidden on mobile
    const featuredSection = container.querySelector('#maps')!;
    expect(featuredSection).not.toBeNull();
    const featuredLinks = Array.from(
      featuredSection.querySelectorAll('h3'),
    ).map((h) => h.textContent?.trim());
    expect(featuredLinks).toEqual(['Countrydle', 'Flagdle', 'Flag Shades', 'Powiat Map Quiz']);
    const alsoPopular = Array.from(featuredSection.querySelectorAll('span')).find((el) =>
      el.textContent?.includes('Also popular:'),
    )?.parentElement;
    expect(alsoPopular?.className).toContain('hidden');
    expect(alsoPopular?.className).toContain('md:flex');

    const section = container.querySelector('#new-maps')!;
    expect(section).not.toBeNull();
    expect(section.textContent).toContain('World Cities (20)');
    expect(section.textContent).toContain('Country Regions (15)');

    // City tab active by default
    expect(section.querySelector('a[href="/map-quiz/warsaw-districts"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/warsaw-districts/type"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/olsztyn-districts"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/gdansk-districts"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/poznan-districts"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/lublin-districts"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/silesia-cities"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/tokyo-wards"]')).not.toBeNull();

    // Switch to Country Regions tab
    const regionTab = Array.from(section.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes('Country Regions (15)'),
    ) as HTMLButtonElement;
    await act(async () => {
      regionTab.click();
      await nextTurn();
    });

    expect(section.querySelector('a[href="/map-quiz/france-regions"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/france-regions/type"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/germany-states"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/poland-voivodeships"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/romania-counties"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/romania-counties/type"]')).not.toBeNull();
    expect(section.querySelector('a[href="/map-quiz/warsaw-districts"]')).toBeNull();
  } finally {
    await dispose();
  }
});
