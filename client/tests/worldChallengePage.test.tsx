import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Window as TestWindow } from 'happy-dom';

function nextTurn() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

async function setupDom(initialPath = '/world-challenge') {
  const dom = new TestWindow({ url: `http://localhost${initialPath}` });
  Object.defineProperty(dom.HTMLElement.prototype, 'attachEvent', { configurable: true, value: () => undefined });
  Object.defineProperty(dom.HTMLElement.prototype, 'detachEvent', { configurable: true, value: () => undefined });
  Object.defineProperty(dom, 'matchMedia', {
    configurable: true,
    value: () => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
  const globals: Record<string, unknown> = {
    window: dom,
    document: dom.document,
    navigator: dom.navigator,
    localStorage: dom.localStorage,
    HTMLElement: dom.HTMLElement,
    Element: dom.Element,
    Node: dom.Node,
    KeyboardEvent: dom.KeyboardEvent,
    MouseEvent: dom.MouseEvent,
    PointerEvent: dom.Event,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [name, value] of Object.entries(globals)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  await import('../src/i18n');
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

const mockSession = {
  token: 'signed-test-token-123456',
  seed: 'daily-2026-12-18',
  is_daily: true,
  date: '2026-12-18',
  preset_id: 'pure_culture',
  preset_name: 'Pure Culture & Trivia',
  difficulty: 'hard' as const,
  tagline: 'Physical geography is completely banned.',
  max_questions: 10,
  max_guesses: 3,
  bans: [
    {
      id: 'no_continents',
      label: 'No Continents & Regions',
      short_label: 'No Continents',
      description: 'Continent and subregion questions are blocked.',
      kind: 'ban' as const,
    },
    {
      id: 'no_hemispheres',
      label: 'No Hemispheres & Compass',
      short_label: 'No Hemispheres',
      description: 'Hemisphere and direction questions are blocked.',
      kind: 'ban' as const,
    },
  ],
  twists: [
    {
      id: 'starting_clue',
      label: 'Starting Clue',
      short_label: 'Free Clue',
      description: 'Starts with 1 verified clue revealed upfront.',
      kind: 'twist' as const,
    },
  ],
  auto_map_disabled: false,
  compass_hints_disabled: false,
  starting_clue: 'Vehicles drive on the left side of the road.',
};

test('WorldChallengePage renders rule stamps, starting clue, blocks rule violations without deducting questions, and opens presets modal', async () => {
  const { dom, container, root, dispose } = await setupDom('/world-challenge');

  mock.module('../src/components/MapBox', () => ({
    default: () => <div data-testid="mock-mapbox" />,
    ControlledMapBox: () => <div data-testid="mock-controlled-mapbox" />,
  }));

  const apiModule = await import('../src/services/api');
  apiModule.gameService.getCountries = async () => [
    { id: 1, name: 'Japan', official_name: 'Japan', iso2: 'jp', iso3: 'JPN' },
  ];
  apiModule.worldChallengeService.getPresets = async () => [
    {
      id: 'pure_culture',
      name: 'Pure Culture & Trivia',
      difficulty: 'hard',
      tagline: 'Physical geography is completely banned.',
      max_questions: 10,
      max_guesses: 3,
      bans: mockSession.bans,
      twists: mockSession.twists,
      is_dynamic: false,
    },
  ];
  apiModule.worldChallengeService.getSession = async () => mockSession;
  apiModule.worldChallengeService.askQuestion = async () => ({
    id: 101,
    original_question: 'Is it in Europe?',
    question: 'Is the country in Europe?',
    valid: false,
    answer: null,
    explanation: 'Blocked by active rule — No Continents & Regions.',
    rule_violation: {
      rule_id: 'no_continents',
      rule_label: 'No Continents & Regions',
      message: 'Blocked by active rule — No Continents & Regions.',
    },
  });

  const { default: WorldChallengePage } = await import('../src/pages/WorldChallengePage');

  try {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/world-challenge']}>
          <Routes>
            <Route path="/world-challenge" element={<WorldChallengePage />} />
          </Routes>
        </MemoryRouter>,
      );
      await nextTurn();
      await nextTurn();
    });

    expect(container.textContent).toContain('Pure Culture & Trivia');
    expect(container.textContent).toContain('No Continents');
    expect(container.textContent).toContain('No Hemispheres');
    expect(container.textContent).toContain('Vehicles drive on the left side of the road.');
    expect(container.textContent).toContain('(0/10)');

    // Submit a question that violates No Continents
    const input = container.querySelector('input[type="text"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, 'Is it in Europe?');
      input!.dispatchEvent(new dom.Event('input', { bubbles: true }));
      await nextTurn();
    });

    const form = input!.closest('form')!;
    await act(async () => {
      form.dispatchEvent(new dom.Event('submit', { bubbles: true, cancelable: true }));
      await nextTurn();
      await nextTurn();
    });

    expect(container.textContent).toContain('Blocked by Rule · No Continents & Regions');
    // Budget was NOT deducted
    expect(container.textContent).toContain('(0/10)');

    // Open Presets & Chaos Roulette modal
    const rulesBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Presets'),
    );
    expect(rulesBtn).toBeDefined();
    await act(async () => {
      rulesBtn!.click();
      await nextTurn();
    });

    expect(container.textContent).toContain('Challenge Rules & Presets');
    expect(container.textContent).toContain('Spin Chaos Roulette');
  } finally {
    await dispose();
  }
});
