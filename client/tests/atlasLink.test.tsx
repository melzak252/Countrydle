import { describe, expect, mock, test } from 'bun:test';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { Window as TestWindow } from 'happy-dom';
import type { AtlasLinkGuessResponse, AtlasLinkSessionResponse } from '../src/types';

const mockSession: AtlasLinkSessionResponse = {
  token: 'v2.tok-test-123',
  seed: 'daily-2026-12-29',
  mode: 'daily',
  date: '2026-12-29',
  max_clicks: 8,
  categories: [
    { id: 'region', title: 'Region', clues: [], rarity: null, locked: false },
    { id: 'language', title: 'Language', clues: [], rarity: null, locked: false },
    { id: 'religion', title: 'Religion', clues: [], rarity: null, locked: false },
    { id: 'water', title: 'Water', clues: [], rarity: null, locked: false },
    { id: 'history', title: 'History / Org', clues: [], rarity: null, locked: false },
    { id: 'currency', title: 'Currency / Gov', clues: [], rarity: null, locked: false },
    { id: 'flag', title: 'Flag', clues: [], rarity: null, locked: false },
    { id: 'geo', title: 'Border / Compass', clues: [], rarity: null, locked: false },
  ],
  countries: [
    { name: 'France', iso2: 'fr' },
    { name: 'Spain', iso2: 'es' },
    { name: 'Japan', iso2: 'jp' },
  ],
};

let lastGuessPayload: unknown = null;
let lastMapInteraction: {
  entityMarkings?: Record<string, string>;
  autoEntityMarkings?: Record<string, string>;
  showAutoMarkings?: boolean;
  isMarkMode?: boolean;
  handleEntityMapClick?: (name: string, isSecondary?: boolean) => void;
} | null = null;

mock.module('../src/components/MapBox', () => ({
  ControlledMapBox: ({
    onCountryClick,
    interaction,
  }: {
    onCountryClick?: (name: string) => void;
    interaction?: {
      entityMarkings?: Record<string, string>;
      autoEntityMarkings?: Record<string, string>;
      showAutoMarkings?: boolean;
      isMarkMode?: boolean;
      handleEntityMapClick?: (name: string, isSecondary?: boolean) => void;
    };
  }) => {
    lastMapInteraction = interaction ?? null;
    return (
      <div data-testid="mock-map">
        <button
          type="button"
          onClick={() => {
            interaction?.handleEntityMapClick?.('FRANCE', false);
            onCountryClick?.('France');
          }}
        >
          Click France
        </button>
        <button
          type="button"
          onClick={() => {
            interaction?.handleEntityMapClick?.('SPAIN', false);
            onCountryClick?.('Spain');
          }}
        >
          Click Spain
        </button>
        <button
          type="button"
          onClick={() => {
            interaction?.handleEntityMapClick?.('SPAIN', true);
          }}
        >
          Right-click Spain
        </button>
      </div>
    );
  },
}));

mock.module('../src/services/api', () => ({
  authService: {
    logout: async () => undefined,
  },
  timeService: {
    getServerTime: async () => new Date('2026-12-29T12:00:00Z').toISOString(),
  },
  statsService: {
    getSummary: async () => ({
      mode: 'atlas_link',
      date: '2026-12-29',
      completed_today: 42,
      win_rate_pct: 81,
      avg_questions_won: null,
      avg_guesses_won: 4.2,
      avg_score: null,
      avg_elapsed_seconds: null,
      distributions: {
        questions: [],
        guesses: [
          { label: '1', count: 2, pct: 5, is_player: false },
          { label: '2', count: 8, pct: 19, is_player: true },
          { label: '3', count: 10, pct: 24, is_player: false },
          { label: '4', count: 9, pct: 21, is_player: false },
          { label: '5', count: 5, pct: 12, is_player: false },
          { label: '6', count: 3, pct: 7, is_player: false },
          { label: '7', count: 2, pct: 5, is_player: false },
          { label: '8', count: 1, pct: 2, is_player: false },
          { label: 'X', count: 2, pct: 5, is_player: false },
        ],
        score: [],
      },
      leaderboard: { entries: [], total_ranked: 0 },
      player: { daily_rank: 5, percentile: 88 },
    }),
    getLeaderboard: async () => ({ entries: [], total_ranked: 0 }),
  },
  suggestionService: {
    getRatingStatus: async () => ({ has_rated: true, days_played: 0, min_days: 3 }),
    submit: async () => ({ ok: true }),
  },
  atlasLinkService: {
    getSession: async (mode = 'daily', difficulty = 'normal') => ({
      ...mockSession,
      mode,
      difficulty: mode === 'daily' ? 'normal' : difficulty,
      seed: mode === 'daily' ? mockSession.seed : `endless-${difficulty}`,
    }),
    submitGuess: async (payload: { guess: string; previous_guesses: string[] }): Promise<AtlasLinkGuessResponse> => {
      lastGuessPayload = payload;
      if (payload.guess === 'France') {
        return {
          correct: false,
          click_number: 1,
          clicks_remaining: 9,
          is_game_over: false,
          won: false,
          points: 0,
          flag_clue_used: false,
          record: {
            click_number: 1,
            country_name: 'France',
            iso2: 'fr',
            correct: false,
            heat: 'border',
            candidates_before: 196,
            candidates_after: 2,
            clue: {
              tier: 'border',
              tier_rank: 1,
              category: 'geo',
              label: 'Borders France!',
              detail: 'Shares a land border with France.',
              shared_count: 8,
              rarity: 'border',
              is_dry_fallback: false,
              short_label: 'Borders France',
              matching_countries: ['Spain', 'Italy'],
            },
          },
          categories: mockSession.categories.map((slot) =>
            slot.id === 'geo'
              ? { ...slot, clues: ['Borders France'], rarity: 'border' }
              : slot,
          ),
          candidate_countries: ['Spain', 'Italy'],
          target_country: null,
        };
      }
      return {
        correct: true,
        click_number: 2,
        clicks_remaining: 8,
        is_game_over: true,
        won: true,
        points: 900,
        flag_clue_used: false,
        record: {
          click_number: 2,
          country_name: 'Spain',
          iso2: 'es',
          correct: true,
          heat: 'win',
          candidates_before: 2,
          candidates_after: 1,
          clue: null,
        },
        categories: mockSession.categories.map((slot) =>
          slot.id === 'geo'
            ? { ...slot, clues: ['Borders France'], rarity: 'border' }
            : slot,
        ),
        candidate_countries: [],
        final_candidates: ['Spain', 'Italy'],
        reveal_steps: [
          { click_number: 1, candidates_before: 196, candidates_after: 2 },
          { click_number: 2, candidates_before: 2, candidates_after: 1 },
        ],
        target_country: {
          id: 1,
          name: 'Spain',
          official_name: 'Kingdom of Spain',
          iso2: 'es',
          summary_facts: {
            Region: ['Europe', 'Iberia'],
            Language: ['Spanish'],
          },
        },
      };
    },
    giveUp: async (): Promise<AtlasLinkGuessResponse> => ({
      correct: false,
      click_number: 1,
      clicks_remaining: 0,
      is_game_over: true,
      won: false,
      points: 0,
      flag_clue_used: false,
      record: {
        click_number: 1,
        country_name: 'Spain',
        iso2: 'es',
        correct: false,
        clue: null,
        heat: 'dry',
      },
      categories: mockSession.categories,
      candidate_countries: [],
      final_candidates: ['Spain', 'Italy'],
      reveal_steps: [
        { click_number: 1, candidates_before: 196, candidates_after: 2 },
      ],
      target_country: {
        id: 1,
        name: 'Spain',
        official_name: 'Kingdom of Spain',
        iso2: 'es',
        summary_facts: {
          Region: ['Europe', 'Iberia'],
        },
      },
    }),
  },
}));

async function setupDom(guideSeen = true, hardGuideSeen = true) {
  const dom = new TestWindow({ url: 'http://localhost/atlas-link' });
  if (guideSeen) {
    dom.localStorage.setItem('atlas_link_guide_seen', 'true');
  }
  if (hardGuideSeen) {
    dom.localStorage.setItem('atlas_link_hard_guide_seen', 'true');
  }
  Object.defineProperty(dom.HTMLElement.prototype, 'attachEvent', { configurable: true, value: () => undefined });
  Object.defineProperty(dom.HTMLElement.prototype, 'detachEvent', { configurable: true, value: () => undefined });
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
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [name, value] of Object.entries(globals)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  const { default: AtlasLinkPage } = await import('../src/pages/AtlasLinkPage');
  const container = dom.document.createElement('div');
  dom.document.body.appendChild(container);
  const root = createRoot(container as unknown as HTMLElement);
  return {
    dom,
    container,
    root,
    AtlasLinkPage,
    cleanup: async () => {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      for (const [name, descriptor] of previous.entries()) {
        if (descriptor) {
          Object.defineProperty(globalThis, name, descriptor);
        } else {
          delete (globalThis as Record<string, unknown>)[name];
        }
      }
      dom.happyDOM.close();
    },
  };
}

describe('AtlasLinkPage', () => {
  for (const [label, token, finished, expected] of [
    ['restarts legacy active rounds', 'legacy.token', false, '0/8'],
    ['resumes current active rounds', 'v2.saved-token', false, '1/8'],
    ['keeps legacy completed rounds', 'legacy.token', true, '1/8'],
  ] as const) {
    test(label, async () => {
      const { dom, container, root, AtlasLinkPage, cleanup } = await setupDom();
      try {
        dom.localStorage.setItem(`atlas_link_daily_${mockSession.date}`, JSON.stringify({
          date: mockSession.date,
          seed: mockSession.seed,
          token,
          isGameOver: finished,
          won: finished,
          records: [{
            click_number: 1, country_name: 'Spain', iso2: 'es', correct: finished,
            heat: finished ? 'win' : 'dry', clue: null,
          }],
          categories: mockSession.categories,
        }));
        await act(async () => {
          root.render(<MemoryRouter><AtlasLinkPage /></MemoryRouter>);
        });
        expect(container.textContent).toContain(expected);
        if (!finished) {
          const guess = Array.from(container.querySelectorAll('button')).find(
            (button) => button.textContent === 'Click France',
          )!;
          await act(async () => { guess.click(); });
          expect(lastGuessPayload).toMatchObject({
            token: mockSession.token,
            previous_guesses: expected === '1/8' ? ['Spain'] : [],
          });
        }
      } finally {
        await cleanup();
      }
    });
  }

  test('starts clean with zero empty boxes, reveals discovered clues and history, and shows target dossier on win', async () => {
    lastGuessPayload = null;
    const { container, root, AtlasLinkPage, cleanup } = await setupDom();

    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <AtlasLinkPage />
          </MemoryRouter>,
        );
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      expect(container.querySelectorAll('[data-category-slot]').length).toBe(0);
      expect(container.textContent).toContain('0/8');
      // Daily mode enforces Normal and hides the Difficulty selector
      expect(container.querySelector('[role="group"][aria-label="Difficulty"]')).toBeNull();

      const clickFrance = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent === 'Click France',
      )!;
      await act(async () => {
        clickFrance.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      expect((lastGuessPayload as { guess: string }).guess).toBe('France');
      expect(container.textContent).toContain('1/8');
      expect(container.querySelectorAll('[data-category-slot]').length).toBe(1);
      expect(container.textContent).toContain('Borders France!');
      expect(container.textContent).toContain('New');
      expect(lastMapInteraction?.showAutoMarkings).toBe(true);
      expect(lastMapInteraction?.entityMarkings?.FRANCE).toBe('yellow');
      expect(lastMapInteraction?.autoEntityMarkings?.SPAIN).toBe('blue');
      expect(lastMapInteraction?.autoEntityMarkings?.ITALY).toBe('blue');

      // Toggle blue highlight off and back on
      const toggleOffBtn = container.querySelector(
        'button[aria-label="Hide blue matching countries"]',
      ) as HTMLButtonElement;
      expect(toggleOffBtn).toBeTruthy();
      await act(async () => {
        toggleOffBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(lastMapInteraction?.showAutoMarkings).toBe(false);

      const toggleOnBtn = container.querySelector(
        'button[aria-label="Show blue matching countries"]',
      ) as HTMLButtonElement;
      expect(toggleOnBtn).toBeTruthy();
      await act(async () => {
        toggleOnBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(lastMapInteraction?.showAutoMarkings).toBe(true);

      const historyBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.includes('History (1)'),
      )!;
      await act(async () => {
        historyBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(container.textContent).toContain('History (1/8)');
      expect(container.textContent).toContain('196→2');

      // On Normal mode, enter Mark mode (defaults to Blue, not Unhighlight / Erase)
      lastGuessPayload = null;
      const normalMarkBtn = container.querySelector(
        'button[aria-label="Mark countries on map"]',
      ) as HTMLButtonElement;
      expect(normalMarkBtn).toBeTruthy();
      await act(async () => {
        normalMarkBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(lastMapInteraction?.isMarkMode).toBe(true);
      const blueBtn = container.querySelector(
        'button[aria-label="Blue (possible)"]',
      ) as HTMLButtonElement;
      expect(blueBtn).toBeTruthy();
      expect(blueBtn.getAttribute('aria-pressed')).toBe('true');
      const eraseBtn = container.querySelector(
        'button[aria-label="Unhighlight / Erase"]',
      ) as HTMLButtonElement;
      expect(eraseBtn).toBeTruthy();
      expect(eraseBtn.getAttribute('aria-pressed')).toBe('false');

      // Select Unhighlight / Erase to hide Spain from blue highlights
      await act(async () => {
        eraseBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(eraseBtn.getAttribute('aria-pressed')).toBe('true');

      const clickSpain = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent === 'Click Spain',
      )!;
      await act(async () => {
        clickSpain.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(lastMapInteraction?.autoEntityMarkings?.SPAIN).toBeUndefined();
      expect(lastMapInteraction?.autoEntityMarkings?.ITALY).toBe('blue');
      expect(lastGuessPayload).toBeNull();

      // Clear map notes restores Spain into blue highlights
      const normalClearBtn = container.querySelector(
        'button[aria-label="Clear map notes"]',
      ) as HTMLButtonElement;
      await act(async () => {
        normalClearBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(lastMapInteraction?.autoEntityMarkings?.SPAIN).toBe('blue');

      const listButton = container.querySelector<HTMLButtonElement>(
        'button[aria-label="List highlighted countries"]',
      )!;
      expect(listButton?.textContent).toBe('2');
      await act(async () => listButton.click());
      const list = container.querySelector('[role="region"][aria-label="Highlighted countries"]')!;
      expect(list.textContent).toContain('Italy');
      expect(list.textContent).toContain('Spain');
      await act(async () => list.querySelector<HTMLButtonElement>('[aria-label="Unhighlight Spain"]')!.click());
      expect(listButton.textContent).toBe('1');
      expect(list.textContent).not.toContain('Spain');
      expect(lastMapInteraction?.autoEntityMarkings?.SPAIN).toBeUndefined();
      await act(async () => normalClearBtn.click());

      // Exit Mark mode via Done, then guess Spain directly from the list
      const normalDoneBtn = Array.from(
        container.querySelector('[role="toolbar"][aria-label="Map note colors"]')!.querySelectorAll('button'),
      ).find((b) => b.textContent === 'Done') as HTMLButtonElement;
      await act(async () => {
        normalDoneBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(lastMapInteraction?.isMarkMode).toBe(false);

      await act(async () => {
        list.querySelector<HTMLButtonElement>('[aria-label="Guess Spain"]')!.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect((lastGuessPayload as { guess: string } | null)?.guess).toBe('Spain');
      expect(container.querySelector('[role="region"][aria-label="Highlighted countries"]')).toBeNull();

      const dashboard = container.querySelector(
        'section[aria-label="Atlas Link result dashboard"]',
      );
      expect(dashboard).not.toBeNull();
      expect(dashboard?.textContent).toContain('Spain');
      expect(dashboard?.textContent).toContain('+900');
      expect(dashboard?.textContent).toContain('Kingdom of Spain');
      expect(dashboard?.textContent).toContain('Played today');
      expect(dashboard?.textContent).toContain('42');
      expect(dashboard?.textContent).toContain('Win rate');
      expect(dashboard?.textContent).toContain('81%');
      expect(dashboard?.textContent).toContain('Share Result');
      expect(dashboard?.textContent).toContain('Play Endless');

      // Expand Country Dossier & Click Trail section
      const detailsBtn = Array.from(dashboard!.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Country Dossier & Click Trail'),
      ) as HTMLButtonElement;
      expect(detailsBtn).toBeTruthy();
      await act(async () => {
        detailsBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(dashboard?.textContent).toContain('Europe, Iberia');

      // Switch to Endless via Play Endless button -> Difficulty selector appears
      const playEndlessBtn = Array.from(dashboard!.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Play Endless'),
      ) as HTMLButtonElement;
      await act(async () => {
        playEndlessBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(container.querySelector('[role="group"][aria-label="Difficulty"]')).not.toBeNull();

      // Switch to Hard difficulty: blue highlight toggle disappears, showAutoMarkings is false, and Mark mode works
      const hardBtn = Array.from(
        container.querySelectorAll('[role="group"][aria-label="Difficulty"] button'),
      ).find((b) => b.textContent?.includes('Hard')) as HTMLButtonElement;
      expect(hardBtn).toBeTruthy();
      await act(async () => {
        hardBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(hardBtn.getAttribute('aria-pressed')).toBe('true');
      expect(
        container.querySelector('button[aria-label*="matching countries"]'),
      ).toBeNull();
      expect(lastMapInteraction?.showAutoMarkings).toBe(false);
      expect(lastMapInteraction?.isMarkMode).toBe(false);

      // Enter Mark mode and verify 4 pencil color buttons + isMarkMode flag
      lastGuessPayload = null;
      const markToggleBtn = container.querySelector(
        'button[aria-label="Mark countries on map"]',
      ) as HTMLButtonElement;
      expect(markToggleBtn).toBeTruthy();
      await act(async () => {
        markToggleBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(lastMapInteraction?.isMarkMode).toBe(true);
      const colorToolbar = container.querySelector('[role="toolbar"][aria-label="Map note colors"]');
      expect(colorToolbar).toBeTruthy();
      expect(colorToolbar?.querySelectorAll('button[aria-pressed]').length).toBe(4);

      // Left-click France in Mark mode paints blue without submitting a guess
      const clickFranceHard = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent === 'Click France',
      )!;
      await act(async () => {
        clickFranceHard.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(lastMapInteraction?.entityMarkings?.FRANCE).toBe('blue');
      expect(lastGuessPayload).toBeNull();

      // Switch to Red (ruled out) and paint Spain
      const redBtn = container.querySelector(
        'button[aria-label="Red (ruled out)"]',
      ) as HTMLButtonElement;
      expect(redBtn).toBeTruthy();
      await act(async () => {
        redBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      const clickSpainHard = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent === 'Click Spain',
      )!;
      await act(async () => {
        clickSpainHard.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(lastMapInteraction?.entityMarkings?.SPAIN).toBe('red');
      expect(lastGuessPayload).toBeNull();

      // Clear map notes empties markings
      const clearBtn = container.querySelector(
        'button[aria-label="Clear map notes"]',
      ) as HTMLButtonElement;
      expect(clearBtn).toBeTruthy();
      await act(async () => {
        clearBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(lastMapInteraction?.entityMarkings?.FRANCE).toBeUndefined();
      expect(lastMapInteraction?.entityMarkings?.SPAIN).toBeUndefined();

      // Exit Mark mode: right-click still toggles a pencil mark without guessing, left-click guesses
      const doneBtn = Array.from(colorToolbar!.querySelectorAll('button')).find(
        (b) => b.textContent === 'Done',
      ) as HTMLButtonElement;
      await act(async () => {
        doneBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(container.querySelector('[role="toolbar"][aria-label="Map note colors"]')).toBeNull();
      expect(lastMapInteraction?.isMarkMode).toBe(false);

      const rightClickSpain = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent === 'Right-click Spain',
      )!;
      await act(async () => {
        rightClickSpain.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(lastMapInteraction?.entityMarkings?.SPAIN).toBe('red');
      expect(lastGuessPayload).toBeNull();

      // Toggle off via right-click
      await act(async () => {
        rightClickSpain.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(lastMapInteraction?.entityMarkings?.SPAIN).toBeUndefined();

      // Left-click now submits a guess
      await act(async () => {
        clickFranceHard.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect((lastGuessPayload as { guess: string } | null)?.guess).toBe('France');
    } finally {
      await cleanup();
    }
  });

  test('opens How-to-Play modal with animated walkthrough and persists dismissal', async () => {
    const { dom, container, root, AtlasLinkPage, cleanup } = await setupDom(false);

    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <AtlasLinkPage />
          </MemoryRouter>,
        );
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      const dialog = dom.document.querySelector('[role="dialog"][aria-label="How to play Atlas Link"]');
      expect(dialog).not.toBeNull();
      const tabs = Array.from(dialog!.querySelectorAll('[role="tab"]'));
      expect(tabs.map((t) => t.textContent?.trim())).toEqual(['How to Play', 'Marking', 'Hard Mode']);
      expect(dialog?.querySelector('[data-testid="atlas-link-walkthrough-demo"]')).not.toBeNull();
      expect(dialog?.querySelectorAll('[aria-label^="Jump to step "]').length).toBe(4);

      // Verify Marking tab content
      await act(async () => {
        (tabs[1] as HTMLButtonElement).click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(dialog?.textContent).toContain('Map Marking & Notes');
      expect(dialog?.textContent).toContain('Unhighlight blue matches');
      const markingDemo = dialog?.querySelector('[data-testid="atlas-link-marking-walkthrough-demo"]');
      expect(markingDemo).not.toBeNull();
      expect(markingDemo?.querySelectorAll('[aria-label^="Jump to step "]').length).toBe(4);

      // Switch back to How to Play and dismiss
      await act(async () => {
        (tabs[0] as HTMLButtonElement).click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      const dismissBtn = Array.from(dialog!.querySelectorAll('button')).find((b) =>
        b.textContent?.includes("Got it, let's play"),
      ) as HTMLButtonElement;
      expect(dismissBtn).toBeTruthy();
      await act(async () => {
        dismissBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      expect(dom.document.querySelector('[role="dialog"][aria-label="How to play Atlas Link"]')).toBeNull();
      expect(dom.localStorage.getItem('atlas_link_guide_seen')).toBe('true');

      // Reopen via ? button
      const helpBtn = container.querySelector('button[aria-label="How Atlas Link works"]') as HTMLButtonElement;
      await act(async () => {
        helpBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(dom.document.querySelector('[role="dialog"][aria-label="How to play Atlas Link"]')).not.toBeNull();
    } finally {
      await cleanup();
    }
  });

  test('auto-opens Hard Mode & Marking guide on first switch to Hard and persists dismissal', async () => {
    const { dom, container, root, AtlasLinkPage, cleanup } = await setupDom(true, false);

    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <AtlasLinkPage />
          </MemoryRouter>,
        );
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      expect(dom.document.querySelector('[role="dialog"]')).toBeNull();

      // Switch to Endless to expose Difficulty selector
      const endlessBtn = Array.from(
        container.querySelectorAll('[role="group"][aria-label="Game mode"] button'),
      ).find((b) => b.textContent?.includes('Endless')) as HTMLButtonElement;
      expect(endlessBtn).toBeTruthy();
      await act(async () => {
        endlessBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      // First switch to Hard opens the dedicated Hard Mode & Marking guide
      const hardBtn = Array.from(
        container.querySelectorAll('[role="group"][aria-label="Difficulty"] button'),
      ).find((b) => b.textContent?.includes('Hard')) as HTMLButtonElement;
      expect(hardBtn).toBeTruthy();
      await act(async () => {
        hardBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      expect(container.querySelector('[aria-label="List highlighted countries"]')).toBeNull();
      expect(container.querySelector('[aria-label$="blue matching countries"]')).toBeNull();

      const dialog = dom.document.querySelector('[role="dialog"][aria-label="How to play Atlas Link"]');
      expect(dialog).not.toBeNull();
      expect(dialog?.querySelector('[data-testid="atlas-link-hard-walkthrough-demo"]')).not.toBeNull();
      expect(dialog?.querySelectorAll('[aria-label^="Jump to step "]').length).toBe(4);
      expect(dialog?.textContent).toContain('Hard Mode');

      const dismissBtn = Array.from(dialog!.querySelectorAll('button')).find((b) =>
        b.textContent?.includes("Got it, let's play Hard"),
      ) as HTMLButtonElement;
      expect(dismissBtn).toBeTruthy();
      await act(async () => {
        dismissBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      expect(dom.document.querySelector('[role="dialog"]')).toBeNull();
      expect(dom.localStorage.getItem('atlas_link_hard_guide_seen')).toBe('true');

      // Switching away and back to Hard does not reopen the guide
      const easyBtn = Array.from(
        container.querySelectorAll('[role="group"][aria-label="Difficulty"] button'),
      ).find((b) => b.textContent?.includes('Easy')) as HTMLButtonElement;
      await act(async () => {
        easyBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      await act(async () => {
        hardBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(dom.document.querySelector('[role="dialog"]')).toBeNull();
    } finally {
      await cleanup();
    }
  });

  test('shows dedicated Endless result modal with under-the-hood highlighted pool and map toggle on Hard mode', async () => {
    const { container, root, AtlasLinkPage, cleanup } = await setupDom(true, true);

    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <AtlasLinkPage />
          </MemoryRouter>,
        );
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      // Switch to Endless -> Hard
      const endlessBtn = Array.from(
        container.querySelectorAll('[role="group"][aria-label="Game mode"] button'),
      ).find((b) => b.textContent?.includes('Endless')) as HTMLButtonElement;
      await act(async () => {
        endlessBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      const hardBtn = Array.from(
        container.querySelectorAll('[role="group"][aria-label="Difficulty"] button'),
      ).find((b) => b.textContent?.includes('Hard')) as HTMLButtonElement;
      await act(async () => {
        hardBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      // Submit France, then Give up
      const clickFrance = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent === 'Click France',
      )!;
      await act(async () => {
        clickFrance.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      const giveUpBtn = container.querySelector('button[aria-label="Give up"]') as HTMLButtonElement;
      expect(giveUpBtn).toBeTruthy();
      await act(async () => {
        giveUpBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });

      // Must show dedicated Endless modal, NOT Daily GameResultDashboard
      expect(container.querySelector('section[aria-label="Atlas Link result dashboard"]')).toBeNull();
      const endlessDialog = container.querySelector(
        '[role="dialog"][aria-label="Atlas Link endless round result"]',
      );
      expect(endlessDialog).not.toBeNull();
      expect(endlessDialog?.textContent).toContain('System-highlighted pool (2)');
      expect(endlessDialog?.textContent).toContain('Spain');
      expect(endlessDialog?.textContent).toContain('Italy');
      expect(endlessDialog?.textContent).toContain('196→2');
      expect(endlessDialog?.textContent).toContain('Hidden during Hard mode');

      // Clicking "View on Map" dismisses modal and shows under-the-hood blue candidates on map even in Hard mode
      const viewOnMapBtn = Array.from(endlessDialog!.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('View on Map'),
      ) as HTMLButtonElement;
      await act(async () => {
        viewOnMapBtn.click();
        await new Promise<void>((r) => setTimeout(r, 10));
      });
      expect(
        container.querySelector('[role="dialog"][aria-label="Atlas Link endless round result"]'),
      ).toBeNull();
      expect(lastMapInteraction?.showAutoMarkings).toBe(true);
      expect(lastMapInteraction?.autoEntityMarkings?.ITALY).toBe('blue');
      expect(lastMapInteraction?.autoEntityMarkings?.SPAIN).toBeUndefined();
    } finally {
      await cleanup();
    }
  });
});
