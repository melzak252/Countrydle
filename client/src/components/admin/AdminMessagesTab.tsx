import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, Send, Trash2 } from 'lucide-react';
import { adminService } from '../../services/api';
import type { AdminUserRecord } from './AdminUsersTab';
import type { AdminUserMessage, UserMessageSeverity } from '../../types';

const DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export const AdminMessagesTab: React.FC = () => {
  const [userSearch, setUserSearch] = useState('');
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [isUsersLoading, setIsUsersLoading] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<number | ''>('');

  const [severity, setSeverity] = useState<UserMessageSeverity>('info');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [onlySelectedUser, setOnlySelectedUser] = useState(false);
  const [messages, setMessages] = useState<AdminUserMessage[]>([]);
  const [isMessagesLoading, setIsMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);

  const loadUsers = useCallback(async (query: string) => {
    setIsUsersLoading(true);
    try {
      const data = await adminService.getUsers(1, 25, query.trim() || undefined);
      const list: AdminUserRecord[] = Array.isArray(data?.users) ? data.users : [];
      setUsers(list);
      setSelectedUserId((prev) => {
        if (typeof prev === 'number' && list.some((u) => u.id === prev)) return prev;
        return list.length > 0 ? list[0].id : '';
      });
    } catch {
      setUsers([]);
    } finally {
      setIsUsersLoading(false);
    }
  }, []);

  const loadMessages = useCallback(async () => {
    setIsMessagesLoading(true);
    setMessagesError(null);
    try {
      const filterId = onlySelectedUser && typeof selectedUserId === 'number' ? selectedUserId : undefined;
      const data = await adminService.getUserMessages(filterId, 50);
      setMessages(data.messages);
    } catch {
      setMessagesError('Unable to load sent messages.');
    } finally {
      setIsMessagesLoading(false);
    }
  }, [onlySelectedUser, selectedUserId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadUsers(userSearch);
    }, userSearch ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [userSearch, loadUsers]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  const handleSend = async (event: React.FormEvent) => {
    event.preventDefault();
    if (typeof selectedUserId !== 'number') {
      setSendFeedback({ type: 'error', text: 'Please select a recipient user.' });
      return;
    }
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    if (!trimmedTitle || !trimmedBody) {
      setSendFeedback({ type: 'error', text: 'Title and message body are required.' });
      return;
    }

    setIsSending(true);
    setSendFeedback(null);
    try {
      const created = await adminService.sendUserMessage({
        recipient_user_id: selectedUserId,
        title: trimmedTitle,
        body: trimmedBody,
        severity,
      });
      setTitle('');
      setBody('');
      setSendFeedback({ type: 'success', text: 'Message sent.' });
      setMessages((prev) => [created, ...prev]);
    } catch {
      setSendFeedback({ type: 'error', text: 'Failed to send message.' });
    } finally {
      setIsSending(false);
    }
  };

  const handleDelete = async (messageId: number) => {
    try {
      await adminService.deleteUserMessage(messageId);
      setMessages((prev) => prev.filter((item) => item.id !== messageId));
    } catch {
      setMessagesError('Failed to delete message.');
    }
  };

  return (
    <section className="min-w-0 space-y-5" aria-labelledby="admin-page-title">
      <div className="admin-panel space-y-4">
        <h2 className="text-base font-semibold text-app-text">Compose direct message</h2>

        <form onSubmit={handleSend} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="admin-field">
              <label htmlFor="admin-msg-user-search" className="text-xs font-medium text-app-text-secondary">
                Find user
              </label>
              <div className="relative">
                <Search aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted" size={15} />
                <input
                  id="admin-msg-user-search"
                  type="search"
                  value={userSearch}
                  onChange={(event) => setUserSearch(event.target.value)}
                  placeholder="Search by username or email"
                  className="admin-control admin-control-with-icon"
                />
              </div>
            </div>

            <div className="admin-field">
              <label htmlFor="admin-msg-recipient" className="text-xs font-medium text-app-text-secondary">
                Recipient
              </label>
              <select
                id="admin-msg-recipient"
                value={selectedUserId}
                onChange={(event) => setSelectedUserId(event.target.value ? Number(event.target.value) : '')}
                disabled={isUsersLoading && users.length === 0}
                className="admin-control"
              >
                {users.length === 0 ? (
                  <option value="">{isUsersLoading ? 'Loading users…' : 'No matching users'}</option>
                ) : (
                  users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.username} ({user.email})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
            <div className="admin-field">
              <label htmlFor="admin-msg-severity" className="text-xs font-medium text-app-text-secondary">
                Severity
              </label>
              <select
                id="admin-msg-severity"
                value={severity}
                onChange={(event) => setSeverity(event.target.value as UserMessageSeverity)}
                className="admin-control"
              >
                <option value="info">Info</option>
                <option value="warning">Warning</option>
              </select>
            </div>

            <div className="admin-field">
              <label htmlFor="admin-msg-title" className="text-xs font-medium text-app-text-secondary">
                Title
              </label>
              <input
                id="admin-msg-title"
                type="text"
                maxLength={200}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Notice title"
                className="admin-control"
              />
            </div>
          </div>

          <div className="admin-field">
            <label htmlFor="admin-msg-body" className="text-xs font-medium text-app-text-secondary">
              Message
            </label>
            <textarea
              id="admin-msg-body"
              rows={4}
              maxLength={4000}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="Write a direct message for this player..."
              className="admin-control"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="submit" className="admin-button admin-button-primary" disabled={isSending || typeof selectedUserId !== 'number'}>
              <Send size={14} aria-hidden="true" />
              {isSending ? 'Sending…' : 'Send message'}
            </button>
            {sendFeedback && (
              <p
                role={sendFeedback.type === 'error' ? 'alert' : 'status'}
                className={sendFeedback.type === 'error' ? 'admin-outcome-error text-sm' : 'admin-answer-yes text-sm font-medium'}
              >
                {sendFeedback.text}
              </p>
            )}
          </div>
        </form>
      </div>

      <div className="admin-panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-app-text">Sent messages</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={`admin-button ${!onlySelectedUser ? 'admin-button-primary' : ''}`}
              onClick={() => setOnlySelectedUser(false)}
            >
              All users
            </button>
            <button
              type="button"
              className={`admin-button ${onlySelectedUser ? 'admin-button-primary' : ''}`}
              disabled={typeof selectedUserId !== 'number'}
              onClick={() => setOnlySelectedUser(true)}
            >
              Selected user only
            </button>
            <button
              type="button"
              className="admin-button"
              onClick={() => void loadMessages()}
              disabled={isMessagesLoading}
            >
              <RefreshCw size={14} aria-hidden="true" />
              {isMessagesLoading ? 'Updating…' : 'Refresh'}
            </button>
          </div>
        </div>

        {messagesError && (
          <p role="alert" className="admin-outcome-error text-sm">{messagesError}</p>
        )}

        {isMessagesLoading && messages.length === 0 ? (
          <p className="admin-meta">Loading…</p>
        ) : messages.length === 0 ? (
          <p className="admin-meta">No messages sent yet.</p>
        ) : (
          <ul className="space-y-2">
            {messages.map((msg) => (
              <li key={msg.id} className="rounded border border-app-border/25 bg-app-surface-muted/30 p-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-app-text">{msg.recipient_username}</span>
                    <span className={`admin-badge ${msg.severity === 'warning' ? 'text-amber-700 border-amber-500/40' : ''}`}>
                      {msg.severity === 'warning' ? 'Warning' : 'Info'}
                    </span>
                    <strong className="text-app-text">{msg.title}</strong>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="admin-badge">
                      {msg.read_at ? `Read ${DATE_TIME_FORMAT.format(new Date(msg.read_at))}` : 'Unread'}
                    </span>
                    <button
                      type="button"
                      className="admin-button admin-button-danger"
                      onClick={() => void handleDelete(msg.id)}
                      aria-label={`Delete ${msg.title}`}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <p className="whitespace-pre-wrap text-app-text-secondary">{msg.body}</p>
                <p className="admin-meta">{DATE_TIME_FORMAT.format(new Date(msg.created_at))}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};

export default AdminMessagesTab;
