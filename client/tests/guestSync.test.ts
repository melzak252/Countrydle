import { expect, spyOn, test } from 'bun:test';
import { Window as TestWindow } from 'happy-dom';

async function setupStorageDom() {
  const dom = new TestWindow({ url: 'http://localhost/' });
  const globals: Record<string, unknown> = {
    window: dom,
    document: dom.document,
    navigator: dom.navigator,
    localStorage: dom.localStorage,
    Event: dom.Event,
  };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [name, value] of Object.entries(globals)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  return {
    dom,
    async dispose() {
      await dom.happyDOM.close();
      for (const [name, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      }
    },
  };
}

test('syncGuestData syncs today UTC localStorage snapshots even when dailyDate is null', async () => {
  const { dom, dispose } = await setupStorageDom();
  const { useAuthStore } = await import('../src/stores/authStore');
  const { useCountryGameStore, useFlagdleGameStore } = await import('../src/stores/gameStore');
  const { gameService, flagdleService } = await import('../src/services/api');

  const today = new Date().toISOString().slice(0, 10);
  useAuthStore.setState({
    user: { id: 99, username: 'CIRIUX009', email: 'c@example.com', verified: true, is_admin: false },
    isAuthenticated: true,
    isLoading: false,
    error: null,
  });
  useCountryGameStore.setState({ dailyDate: null });
  useFlagdleGameStore.setState({ dailyDate: null });

  dom.localStorage.setItem(
    `guess_game_country_${today}`,
    JSON.stringify({
      state: {
        questions_asked: 1,
        remaining_questions: 9,
        guesses_made: 1,
        remaining_guesses: 2,
        is_game_over: true,
        won: true,
      },
      questions: [{ id: 101, valid: true, answer: true, original_question: 'Europe?', question: 'Europe?', explanation: 'Yes' }],
      guesses: [{ guess: 'Poland', country_id: 1, answer: true, elapsed_seconds: 15 }],
    }),
  );

  dom.localStorage.setItem(
    `guess_game_flagdle_${today}`,
    JSON.stringify({
      state: {
        guesses_made: 1,
        remaining_guesses: 11,
        is_game_over: true,
        won: true,
      },
      guesses: [{ guess: 'Argentina', country_id: 2, answer: true, elapsed_seconds: 12 }],
    }),
  );

  const countrySyncSpy = spyOn(gameService, 'syncGuestData').mockResolvedValue({} as never);
  const countryGetSpy = spyOn(gameService, 'getState').mockResolvedValue({} as never);
  const flagdleSyncSpy = spyOn(flagdleService, 'syncGuestData').mockResolvedValue({} as never);
  const flagdleGetSpy = spyOn(flagdleService, 'getState').mockResolvedValue({} as never);

  try {
    await useCountryGameStore.getState().syncGuestData();
    await useFlagdleGameStore.getState().syncGuestData();

    expect(countrySyncSpy).toHaveBeenCalledTimes(1);
    expect(countrySyncSpy.mock.calls[0][0].date).toBe(today);
    expect(countrySyncSpy.mock.calls[0][0].questions).toEqual([101]);
    expect(dom.localStorage.getItem(`guess_game_country_${today}`)).toBeNull();
    expect(countryGetSpy).not.toHaveBeenCalled();

    expect(flagdleSyncSpy).toHaveBeenCalledTimes(1);
    expect(flagdleSyncSpy.mock.calls[0][0].date).toBe(today);
    expect(dom.localStorage.getItem(`guess_game_flagdle_${today}`)).toBeNull();
    expect(flagdleGetSpy).not.toHaveBeenCalled();
  } finally {
    countrySyncSpy.mockRestore();
    countryGetSpy.mockRestore();
    flagdleSyncSpy.mockRestore();
    flagdleGetSpy.mockRestore();
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false, error: null });
    await dispose();
  }
});
