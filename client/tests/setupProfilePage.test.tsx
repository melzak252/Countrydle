import { expect, spyOn, test } from 'bun:test';
import { act } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Window as TestWindow } from 'happy-dom';

function nextTurn() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

async function setupDom(initialPath = '/setup-profile') {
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

test('SetupProfilePage redirects to /login when user email is missing', async () => {
  const { container, root, dispose } = await setupDom('/setup-profile');
  const { default: SetupProfilePage } = await import('../src/pages/SetupProfilePage');
  const { useAuthStore } = await import('../src/stores/authStore');

  useAuthStore.setState({
    user: { id: 1, username: null, email: '', verified: true, is_admin: false },
    isAuthenticated: true,
    isLoading: false,
    error: null,
  });

  try {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/setup-profile']}>
          <Routes>
            <Route path="/setup-profile" element={<SetupProfilePage />} />
            <Route path="/login" element={<div>Login Screen</div>} />
          </Routes>
        </MemoryRouter>,
      );
      await nextTurn();
    });

    expect(container.textContent).toContain('Login Screen');
  } finally {
    await dispose();
  }
});

test('SetupProfilePage submits nickname and navigates to /game', async () => {
  const { dom, container, root, dispose } = await setupDom('/setup-profile');
  const { default: SetupProfilePage } = await import('../src/pages/SetupProfilePage');
  const { authService } = await import('../src/services/api');
  const { useAuthStore } = await import('../src/stores/authStore');

  useAuthStore.setState({
    user: { id: 1, username: null, email: 'melzak@countrydle.online', verified: true, is_admin: false },
    isAuthenticated: true,
    isLoading: false,
    error: null,
  });

  const updateSpy = spyOn(authService, 'updateProfile').mockResolvedValue({
    email_sent: false,
    message: 'Account updated successfully!',
  });

  try {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/setup-profile']}>
          <Routes>
            <Route path="/setup-profile" element={<SetupProfilePage />} />
            <Route path="/game" element={<div>Game Screen</div>} />
          </Routes>
        </MemoryRouter>,
      );
      await nextTurn();
    });

    const input = container.querySelector('input[type="text"]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(dom.HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, 'NewNick');
      input.dispatchEvent(new dom.Event('input', { bubbles: true }));
    });

    const form = input.closest('form')!;
    await act(async () => {
      form.dispatchEvent(new dom.Event('submit', { bubbles: true, cancelable: true }));
      await nextTurn();
    });

    expect(updateSpy).toHaveBeenCalledWith({
      username: 'NewNick',
      email: 'melzak@countrydle.online',
    });
    expect(useAuthStore.getState().user?.username).toBe('NewNick');
    expect(container.textContent).toContain('Game Screen');
  } finally {
    updateSpy.mockRestore();
    await dispose();
  }
});
