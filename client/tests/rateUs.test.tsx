import { expect, spyOn, test } from 'bun:test';
import { act } from 'react';
import { Window as TestWindow } from 'happy-dom';

function nextTurn() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

async function setupDom() {
  const dom = new TestWindow({ url: 'http://localhost/' });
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

async function setTextareaValue(dom: TestWindow, textarea: HTMLTextAreaElement, value: string) {
  await act(async () => {
    textarea.focus();
    const setter = Object.getOwnPropertyDescriptor(dom.HTMLTextAreaElement.prototype, 'value')!.set!;
    setter.call(textarea, value);
    textarea.dispatchEvent(new dom.Event('input', { bubbles: true }));
  });
}

test('RateUsCard stays hidden when player has fewer than 3 days played', async () => {
  const { container, root, dispose } = await setupDom();
  const { default: RateUsCard } = await import('../src/components/result-dashboard/RateUsCard');
  const { suggestionService } = await import('../src/services/api');

  const statusSpy = spyOn(suggestionService, 'getRatingStatus').mockResolvedValue({
    days_played: 2,
    eligible: false,
    has_rated: false,
    min_days: 3,
  });

  try {
    await act(async () => {
      root.render(<RateUsCard />);
      await nextTurn();
    });
    expect(container.textContent).toBe('');
  } finally {
    statusSpy.mockRestore();
    await dispose();
  }
});

test('RateUsCard shows for a guest with 3 local played days, submits rating + suggestion, and stays hidden on remount', async () => {
  const { dom, container, root, dispose } = await setupDom();
  const { default: RateUsCard } = await import('../src/components/result-dashboard/RateUsCard');
  const { suggestionService } = await import('../src/services/api');

  dom.localStorage.setItem('countrydle_guest_result_v1_country_2026-12-15', JSON.stringify({ won: true, questionsAsked: 4, guessesMade: 1, points: 1500 }));
  dom.localStorage.setItem('countrydle_guest_result_v1_country_2026-12-16', JSON.stringify({ won: true, questionsAsked: 5, guessesMade: 1, points: 1400 }));
  dom.localStorage.setItem('countrydle_guest_result_v1_flagdle_2026-12-17', JSON.stringify({ won: true, questionsAsked: 0, guessesMade: 1, points: 2000 }));

  const statusSpy = spyOn(suggestionService, 'getRatingStatus').mockResolvedValue({
    days_played: 1,
    eligible: false,
    has_rated: false,
    min_days: 3,
  });
  const submitSpy = spyOn(suggestionService, 'submit').mockResolvedValue({ id: 77 });

  try {
    await act(async () => {
      root.render(<RateUsCard />);
      await nextTurn();
    });

    expect(container.textContent).toContain('Enjoying Countrydle?');
    expect(container.textContent).toContain("You've played 3 days");

    const star5 = container.querySelector('button[aria-label="Rate 5 out of 5 stars"]') as HTMLButtonElement;
    await act(async () => {
      star5.click();
      await nextTurn();
    });

    const textarea = container.querySelector('#rate-us-suggestion-input') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();
    await setTextareaValue(dom, textarea, 'Love the new city map quizzes!');

    const form = textarea.closest('form')!;
    await act(async () => {
      form.dispatchEvent(new dom.Event('submit', { bubbles: true, cancelable: true }));
      await nextTurn();
    });

    expect(submitSpy).toHaveBeenCalledWith({
      topic: 'feedback',
      rating: 5,
      message: 'Love the new city map quizzes!',
      name: null,
      email: null,
    });
    expect(container.textContent).toContain('Thanks for your feedback!');

    // Remount should stay hidden once submitted
    await act(async () => {
      root.render(<RateUsCard key="remount" />);
      await nextTurn();
    });
    expect(container.textContent).toBe('');
  } finally {
    statusSpy.mockRestore();
    submitSpy.mockRestore();
    await dispose();
  }
});

test('RateUsCard snoozes cleanly when clicking Maybe later', async () => {
  const { dom, container, root, dispose } = await setupDom();
  const { default: RateUsCard } = await import('../src/components/result-dashboard/RateUsCard');
  const { suggestionService } = await import('../src/services/api');

  const statusSpy = spyOn(suggestionService, 'getRatingStatus').mockResolvedValue({
    days_played: 4,
    eligible: true,
    has_rated: false,
    min_days: 3,
  });

  try {
    await act(async () => {
      root.render(<RateUsCard />);
      await nextTurn();
    });
    expect(container.textContent).toContain('Enjoying Countrydle?');

    const laterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Maybe later'),
    )!;
    await act(async () => {
      laterBtn.click();
      await nextTurn();
    });

    expect(container.textContent).toBe('');
    expect(dom.localStorage.getItem('countrydle_rate_us_v1')).toContain('"snoozed"');
  } finally {
    statusSpy.mockRestore();
    await dispose();
  }
});
