import { expect, spyOn, test } from 'bun:test';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { Window as TestWindow } from 'happy-dom';
import type { AdminUserRecord } from '../src/components/admin/AdminUsersTab';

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

async function setReactControlValue(
  dom: TestWindow,
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
) {
  await act(async () => {
    element.focus();
    const proto =
      element.tagName === 'TEXTAREA'
        ? dom.HTMLTextAreaElement.prototype
        : element.tagName === 'SELECT'
          ? dom.HTMLSelectElement.prototype
          : dom.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
    setter.call(element, value);
    const eventType = element.tagName === 'SELECT' ? 'change' : 'input';
    element.dispatchEvent(new dom.Event(eventType, { bubbles: true }));
  });
}

test('UserMessagesInbox auto-opens on unread messages and marks read', async () => {
  const { container, root, dispose } = await setupDom();
  const { default: UserMessagesInbox } = await import('../src/components/UserMessagesInbox');
  const { useAuthStore } = await import('../src/stores/authStore');
  const { useUserMessagesStore } = await import('../src/stores/userMessagesStore');
  const { userMessageService } = await import('../src/services/api');

  useUserMessagesStore.getState().reset();
  useAuthStore.setState({
    user: { id: 99, username: 'CIRIUX009', email: 'c@example.com', verified: true, is_admin: false },
    isAuthenticated: true,
    isLoading: false,
    error: null,
  });

  const listSpy = spyOn(userMessageService, 'list').mockResolvedValue({
    unread_count: 1,
    messages: [
      {
        id: 10,
        title: 'Guest session linked',
        body: 'We connected your guest session.',
        severity: 'warning',
        sender_username: 'Melzak',
        created_at: '2026-12-17T08:00:00Z',
        read_at: null,
      },
    ],
  });
  const readSpy = spyOn(userMessageService, 'markRead').mockResolvedValue({
    id: 10,
    title: 'Guest session linked',
    body: 'We connected your guest session.',
    severity: 'warning',
    sender_username: 'Melzak',
    created_at: '2026-12-17T08:00:00Z',
    read_at: '2026-12-17T08:05:00Z',
  });

  try {
    await act(async () => {
      root.render(<UserMessagesInbox />);
      await nextTurn();
    });
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Guest session linked');
    expect(dialog?.textContent).toContain('Warning');
    expect(dialog?.textContent).toContain('1 unread');

    const markBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mark as read'),
    )!;
    await act(async () => {
      markBtn.click();
      await nextTurn();
    });

    expect(readSpy).toHaveBeenCalledWith(10);
    expect(useUserMessagesStore.getState().unreadCount).toBe(0);
  } finally {
    listSpy.mockRestore();
    readSpy.mockRestore();
    useUserMessagesStore.getState().reset();
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false, error: null });
    await dispose();
  }
});

test('AdminUsersTab opens composer and sends direct message to selected user', async () => {
  const { dom, container, root, dispose } = await setupDom();
  const { default: AdminUsersTab } = await import('../src/components/admin/AdminUsersTab');
  const { adminService } = await import('../src/services/api');

  const sampleUsers: AdminUserRecord[] = [
    {
      id: 99,
      username: 'CIRIUX009',
      email: 'ciriux@example.com',
      created_at: '2026-12-14T05:36:49Z',
      is_admin: false,
      total_points: 8620,
      total_wins: 10,
      games_played: 14,
      current_streak: 0,
    },
  ];
  const getSpy = spyOn(adminService, 'getUserMessages').mockResolvedValue({ total: 0, messages: [] });
  const sendSpy = spyOn(adminService, 'sendUserMessage').mockResolvedValue({
    id: 42,
    recipient_user_id: 99,
    recipient_username: 'CIRIUX009',
    sender_user_id: 1,
    sender_username: 'Melzak',
    title: 'Guest session linked',
    body: 'Please sign in before playing.',
    severity: 'warning',
    created_at: '2026-12-17T08:15:00Z',
    read_at: null,
  });

  try {
    await act(async () => {
      root.render(
        <AdminUsersTab
          users={sampleUsers}
          totalUsers={1}
          search=""
          page={1}
          isLoading={false}
          error={null}
          onSearchChange={() => {}}
          onPageChange={() => {}}
          onRefresh={() => {}}
        />,
      );
      await nextTurn();
    });

    const msgButton = container.querySelector('button[aria-label="Message CIRIUX009"]') as HTMLButtonElement;
    await act(async () => {
      msgButton.click();
      await nextTurn();
    });

    const severitySelect = container.querySelector('#admin-message-severity') as HTMLSelectElement;
    const titleInput = container.querySelector('#admin-message-title') as HTMLInputElement;
    const bodyTextarea = container.querySelector('#admin-message-body') as HTMLTextAreaElement;
    const form = titleInput.closest('form')!;

    await setReactControlValue(dom, severitySelect, 'warning');
    await setReactControlValue(dom, titleInput, 'Guest session linked');
    await setReactControlValue(dom, bodyTextarea, 'Please sign in before playing.');

    await act(async () => {
      form.dispatchEvent(new dom.Event('submit', { bubbles: true, cancelable: true }));
      await nextTurn();
    });

    expect(sendSpy).toHaveBeenCalledWith({
      recipient_user_id: 99,
      title: 'Guest session linked',
      body: 'Please sign in before playing.',
      severity: 'warning',
    });
    expect(container.textContent).toContain('Message sent.');
  } finally {
    getSpy.mockRestore();
    sendSpy.mockRestore();
    await dispose();
  }
});

test('CompactLeaderboard displays day streak badge and bonus legend for multi-day streaks', async () => {
  const { container, root, dispose } = await setupDom();
  const { default: CompactLeaderboard } = await import('../src/components/result-dashboard/CompactLeaderboard');
  const { useAuthStore } = await import('../src/stores/authStore');
  useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false, error: null });

  try {
    await act(async () => {
      root.render(
        <MemoryRouter>
          <CompactLeaderboard
            period="daily"
            onPeriodChange={() => {}}
            isLoading={false}
            isExpanding={false}
            isExpanded={false}
            onToggleExpand={() => {}}
            isUnavailable={false}
            leaderboard={{
              period: 'daily',
              total_ranked: 2,
              entries: [
                {
                  rank: 1,
                  user_id: 10,
                  username: 'Streaker',
                  points: 2050,
                  wins: 1,
                  games_played: 1,
                  questions_used: 4,
                  guesses_used: 1,
                  streak: 5,
                  streak_bonus: 250,
                },
                {
                  rank: 2,
                  user_id: 11,
                  username: 'FreshPlayer',
                  points: 1800,
                  wins: 1,
                  games_played: 1,
                  questions_used: 4,
                  guesses_used: 1,
                  streak: 1,
                  streak_bonus: 50,
                },
              ],
            }}
          />
        </MemoryRouter>,
      );
      await nextTurn();
    });

    expect(container.textContent).toContain('5d');
    expect(container.textContent).toContain('+250 streak');
    expect(container.textContent).toContain('Daily win streaks add +50 pts per consecutive day (up to +500 pts).');
    expect(container.textContent).not.toContain('1d');
  } finally {
    await dispose();
  }
});

test('AdminMessagesTab selects recipient and sends direct message from dedicated Messages tab', async () => {
  const { dom, container, root, dispose } = await setupDom();
  const { default: AdminMessagesTab } = await import('../src/components/admin/AdminMessagesTab');
  const { adminService } = await import('../src/services/api');

  const usersSpy = spyOn(adminService, 'getUsers').mockResolvedValue({
    total: 1,
    users: [
      {
        id: 99,
        username: 'CIRIUX009',
        email: 'ciriux@example.com',
        created_at: '2026-12-14T05:36:49Z',
        is_admin: false,
        total_points: 8620,
        total_wins: 10,
        games_played: 14,
        current_streak: 0,
      },
    ],
  });
  const listSpy = spyOn(adminService, 'getUserMessages').mockResolvedValue({ total: 0, messages: [] });
  const sendSpy = spyOn(adminService, 'sendUserMessage').mockResolvedValue({
    id: 55,
    recipient_user_id: 99,
    recipient_username: 'CIRIUX009',
    sender_user_id: 1,
    sender_username: 'Melzak',
    title: 'Streak notice',
    body: 'Connected your guest session.',
    severity: 'warning',
    created_at: '2026-12-17T08:50:00Z',
    read_at: null,
  });

  try {
    await act(async () => {
      root.render(<AdminMessagesTab />);
      await nextTurn();
    });

    const recipientSelect = container.querySelector('#admin-msg-recipient') as HTMLSelectElement;
    const severitySelect = container.querySelector('#admin-msg-severity') as HTMLSelectElement;
    const titleInput = container.querySelector('#admin-msg-title') as HTMLInputElement;
    const bodyTextarea = container.querySelector('#admin-msg-body') as HTMLTextAreaElement;
    const form = titleInput.closest('form')!;

    expect(recipientSelect.value).toBe('99');

    await setReactControlValue(dom, severitySelect, 'warning');
    await setReactControlValue(dom, titleInput, 'Streak notice');
    await setReactControlValue(dom, bodyTextarea, 'Connected your guest session.');

    await act(async () => {
      form.dispatchEvent(new dom.Event('submit', { bubbles: true, cancelable: true }));
      await nextTurn();
    });

    expect(sendSpy).toHaveBeenCalledWith({
      recipient_user_id: 99,
      title: 'Streak notice',
      body: 'Connected your guest session.',
      severity: 'warning',
    });
    expect(container.textContent).toContain('Message sent.');
  } finally {
    usersSpy.mockRestore();
    listSpy.mockRestore();
    sendSpy.mockRestore();
    await dispose();
  }
});
