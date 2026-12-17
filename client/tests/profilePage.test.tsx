import { expect, spyOn, test } from 'bun:test';
import { act } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Window as TestWindow } from 'happy-dom';

function nextTurn() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

async function setupDom(initialPath = '/profile/Melzak') {
  const dom = new TestWindow({ url: `http://localhost${initialPath}` });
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

function emptyMode() {
  return {
    points: 0,
    wins: 0,
    games_played: 0,
    streak: 0,
    completed_games: 0,
    win_rate: 0,
    best_streak: 0,
    average_points: 0,
    average_winning_guesses: 0,
    history: [],
  };
}

function sampleProfileStats() {
  return {
    user: { id: 1, username: 'Melzak', created_at: '2026-01-15T12:00:00Z' },
    countrydle: {
      points: 3200,
      wins: 2,
      games_played: 3,
      streak: 1,
      completed_games: 3,
      win_rate: 2 / 3,
      best_streak: 4,
      average_points: 1067,
      average_winning_guesses: 1.5,
      history: [
        { date: '2026-12-16', won: true, points: 1700, attempts: 1, target_name: 'Romania' },
        { date: '2026-12-15', won: false, points: 0, attempts: 3, target_name: 'Oman' },
        { date: '2026-12-14', won: true, points: 1500, attempts: 2, target_name: 'Chile' },
      ],
    },
    powiatdle: {
      points: 1400,
      wins: 1,
      games_played: 1,
      streak: 1,
      completed_games: 1,
      win_rate: 1,
      best_streak: 1,
      average_points: 1400,
      average_winning_guesses: 2,
      history: [{ date: '2026-12-16', won: true, points: 1400, attempts: 2, target_name: 'Powiat olsztyński' }],
    },
    us_statedle: emptyMode(),
    wojewodztwodle: emptyMode(),
    flagdle: emptyMode(),
    europe: emptyMode(),
    asia: emptyMode(),
    africa: emptyMode(),
    americas: emptyMode(),
    friend_matches: {
      games_played: 2,
      wins: 1,
      losses: 1,
      draws: 0,
      win_rate: 0.5,
      history: [
        { id: 'm1', finished_at: '2026-12-16T10:00:00Z', mode: 'countrydle', outcome: 'won' as const },
        { id: 'm2', finished_at: '2026-12-15T10:00:00Z', mode: 'powiatdle', outcome: 'lost' as const },
      ],
    },
  };
}

test('ProfilePage displays career overview, switches modes, and filters history', async () => {
  const { container, root, dispose } = await setupDom('/profile/Melzak');
  const { default: ProfilePage } = await import('../src/pages/ProfilePage');
  const { gameService } = await import('../src/services/api');
  const { useAuthStore } = await import('../src/stores/authStore');

  useAuthStore.setState({
    user: { id: 1, username: 'Melzak', email: 'm@example.com', verified: true, is_admin: true },
    isAuthenticated: true,
    isLoading: false,
    error: null,
  });

  const statsSpy = spyOn(gameService, 'getUserProfileStats').mockResolvedValue(sampleProfileStats());

  try {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/profile/Melzak']}>
          <Routes>
            <Route path="/profile/:username" element={<ProfilePage />} />
          </Routes>
        </MemoryRouter>,
      );
      await nextTurn();
    });

    // Career overview totals: 3200 + 1400 = 4,600 pts; wins = 2 + 1 + 1 = 4; best streak = 4; modes played = 2 / 9
    expect(container.textContent).toContain('4,600');
    expect(container.textContent).toContain('2 / 9');
    expect(container.textContent).toContain('Romania');
    expect(container.textContent).toContain('Oman');
    expect(container.querySelector('[data-game-artwork-frame]')).not.toBeNull();
    expect(container.textContent).toContain('Solve Distribution');
    expect(container.textContent).toContain('Expedition Log');

    // Filter Countrydle history to Lost only -> Oman remains, Romania hidden
    const lostFilterBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim().toLowerCase() === 'lost',
    ) as HTMLButtonElement;
    await act(async () => {
      lostFilterBtn.click();
      await nextTurn();
    });
    const historySection = container.querySelector('section[aria-labelledby="profile-history-title"]')!;
    expect(historySection.textContent).toContain('Oman');
    expect(historySection.textContent).not.toContain('Romania');

    // Switch to Polish Counties via mode switcher button
    const modeGroup = container.querySelector('[role="group"][aria-label]')!;
    const powiatBtn = Array.from(modeGroup.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Polish Counties') || b.textContent?.includes('Powiat'),
    ) as HTMLButtonElement;
    await act(async () => {
      powiatBtn.click();
      await nextTurn();
    });

    expect(historySection.textContent).toContain('Powiat olsztyński');
    expect(container.textContent).toContain('1,400');
  } finally {
    statsSpy.mockRestore();
    await dispose();
  }
});

test('ProfilePage allows editing own username', async () => {
  const { dom, container, root, dispose } = await setupDom('/profile/Melzak');
  const { default: ProfilePage } = await import('../src/pages/ProfilePage');
  const { gameService, authService } = await import('../src/services/api');
  const { useAuthStore } = await import('../src/stores/authStore');

  useAuthStore.setState({
    user: { id: 1, username: 'Melzak', email: 'm@example.com', verified: true, is_admin: true },
    isAuthenticated: true,
    isLoading: false,
    error: null,
  });

  const statsSpy = spyOn(gameService, 'getUserProfileStats').mockResolvedValue(sampleProfileStats());
  const updateSpy = spyOn(authService, 'updateProfile').mockResolvedValue({
    id: 1,
    username: 'MelzakPro',
    email: 'm@example.com',
    verified: true,
    is_admin: true,
  });

  try {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/profile/Melzak']}>
          <Routes>
            <Route path="/profile/:username" element={<ProfilePage />} />
          </Routes>
        </MemoryRouter>,
      );
      await nextTurn();
    });

    const editBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.getAttribute('aria-label')?.toLowerCase().includes('edit') || b.getAttribute('aria-label')?.toLowerCase().includes('nickname'),
    ) as HTMLButtonElement;
    await act(async () => {
      editBtn.click();
      await nextTurn();
    });

    const input = container.querySelector('#profile-username') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(dom.HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, 'MelzakPro');
      input.dispatchEvent(new dom.Event('input', { bubbles: true }));
    });

    const form = input.closest('form')!;
    await act(async () => {
      form.dispatchEvent(new dom.Event('submit', { bubbles: true, cancelable: true }));
      await nextTurn();
    });

    expect(updateSpy).toHaveBeenCalledWith({ username: 'MelzakPro', email: 'm@example.com' });
  } finally {
    statsSpy.mockRestore();
    updateSpy.mockRestore();
    await dispose();
  }
});

test('ProfilePage displays Map Quizzes in career overview, dossier, and history', async () => {
  const { container, root, dispose } = await setupDom('/profile/Melzak');
  const { default: ProfilePage } = await import('../src/pages/ProfilePage');
  const { gameService } = await import('../src/services/api');
  const { useAuthStore } = await import('../src/stores/authStore');

  useAuthStore.setState({
    user: { id: 1, username: 'Melzak', email: 'm@example.com', verified: true, is_admin: true },
    isAuthenticated: true,
    isLoading: false,
    error: null,
  });

  const stats = {
    ...sampleProfileStats(),
    map_quizzes: {
      silesia_cities: {
        points: 1845,
        wins: 2,
        games_played: 2,
        completed_games: 2,
        win_rate: 1,
        streak: 2,
        best_streak: 2,
        average_points: 922.5,
        average_score: 9.5,
        best_score: 10,
        perfect_games: 1,
        total_rounds: 10,
        history: [
          { date: '2026-12-16', score: 10, total_rounds: 10, won: true, points: 995, elapsed_seconds: 34 },
          { date: '2026-12-15', score: 9, total_rounds: 10, won: true, points: 850, elapsed_seconds: 46 },
        ],
      },
    },
  };
  const statsSpy = spyOn(gameService, 'getUserProfileStats').mockResolvedValue(stats);

  try {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/profile/Melzak']}>
          <Routes>
            <Route path="/profile/:username" element={<ProfilePage />} />
          </Routes>
        </MemoryRouter>,
      );
      await nextTurn();
    });

    // Career overview includes +1 Maps badge and sum of 4,600 + 1,845 = 6,445 pts
    expect(container.textContent).toContain('+1 Maps');
    expect(container.textContent).toContain('6,445');

    // Switch to Silesia map quiz via mode switcher
    const modeGroup = container.querySelector('[role="group"][aria-label]')!;
    const silesiaBtn = Array.from(modeGroup.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Silesia'),
    ) as HTMLButtonElement;
    await act(async () => {
      silesiaBtn.click();
      await nextTurn();
    });

    expect(container.textContent).toContain('Score Distribution');
    expect(container.textContent).toContain('Average Score');
    expect(container.textContent).toContain('10 / 10 correct');
    expect(container.textContent).toContain('Perfect');
    expect(container.textContent).toContain('0:34');
  } finally {
    statsSpy.mockRestore();
    await dispose();
  }
});
