import { create } from 'zustand';
import { userMessageService } from '../services/api';
import type { UserMessage } from '../types';

interface UserMessagesState {
  messages: UserMessage[];
  unreadCount: number;
  isOpen: boolean;
  hasLoaded: boolean;
  hasAutoOpened: boolean;
  isLoading: boolean;
  error: string | null;
  fetchMessages: () => Promise<void>;
  openInbox: () => void;
  closeInbox: () => void;
  markRead: (messageId: number) => Promise<void>;
  markAllRead: () => Promise<void>;
  reset: () => void;
}

export const useUserMessagesStore = create<UserMessagesState>((set, get) => ({
  messages: [],
  unreadCount: 0,
  isOpen: false,
  hasLoaded: false,
  hasAutoOpened: false,
  isLoading: false,
  error: null,

  fetchMessages: async () => {
    set({ isLoading: true, error: null });
    try {
      const data = await userMessageService.list();
      set((state) => ({
        messages: data.messages,
        unreadCount: data.unread_count,
        hasLoaded: true,
        isLoading: false,
        isOpen:
          data.unread_count > 0 && !state.hasAutoOpened ? true : state.isOpen,
        hasAutoOpened:
          data.unread_count > 0 ? true : state.hasAutoOpened,
      }));
    } catch {
      set({ isLoading: false, error: 'Unable to load messages right now.' });
    }
  },

  openInbox: () => {
    set({ isOpen: true });
    if (!get().hasLoaded && !get().isLoading) {
      void get().fetchMessages();
    }
  },

  closeInbox: () => set({ isOpen: false }),

  markRead: async (messageId: number) => {
    const existing = get().messages.find((item) => item.id === messageId);
    if (!existing || existing.read_at) return;
    try {
      const updated = await userMessageService.markRead(messageId);
      set((state) => {
        const nextMessages = state.messages.map((item) =>
          item.id === messageId ? { ...item, ...updated } : item,
        );
        const nextUnread = nextMessages.filter((item) => !item.read_at).length;
        return { messages: nextMessages, unreadCount: nextUnread };
      });
    } catch {
      set({ error: 'Unable to update message status.' });
    }
  },

  markAllRead: async () => {
    if (get().unreadCount === 0) return;
    try {
      await userMessageService.markAllRead();
      const nowIso = new Date().toISOString();
      set((state) => ({
        messages: state.messages.map((item) =>
          item.read_at ? item : { ...item, read_at: nowIso },
        ),
        unreadCount: 0,
      }));
    } catch {
      set({ error: 'Unable to mark messages as read.' });
    }
  },

  reset: () =>
    set({
      messages: [],
      unreadCount: 0,
      isOpen: false,
      hasLoaded: false,
      hasAutoOpened: false,
      isLoading: false,
      error: null,
    }),
}));
