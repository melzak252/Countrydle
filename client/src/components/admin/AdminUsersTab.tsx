import React, { useCallback, useEffect, useState } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { Flame, Mail, RefreshCw, Search, Send, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { adminService } from '../../services/api';
import type { AdminUserMessage, UserMessageSeverity } from '../../types';

export interface AdminUserRecord {
  id: number;
  username: string;
  email: string;
  created_at?: string | null;
  is_admin: boolean;
  total_points: number;
  total_wins: number;
  games_played: number;
  current_streak: number;
}

interface AdminUsersTabProps {
  users: AdminUserRecord[];
  totalUsers: number;
  search: string;
  page: number;
  isLoading: boolean;
  error: string | null;
  onSearchChange: (search: string) => void;
  onPageChange: (page: number) => void;
  onRefresh: () => void;
}

const PAGE_SIZE = 25;

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({
  users,
  totalUsers,
  search,
  page,
  isLoading,
  error,
  onSearchChange,
  onPageChange,
  onRefresh,
}) => {
  const { t } = useTranslation();
  const inRouter = useInRouterContext();
  const [inputSearch, setInputSearch] = useState(search);
  const locale = 'en-US';
  const numberFormat = new Intl.NumberFormat(locale);
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const dateTimeFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const pageCount = Math.ceil(totalUsers / PAGE_SIZE);

  const [selectedUser, setSelectedUser] = useState<AdminUserRecord | null>(null);
  const [severity, setSeverity] = useState<UserMessageSeverity>('info');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [recentMessages, setRecentMessages] = useState<AdminUserMessage[]>([]);
  const [isMessagesLoading, setIsMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [userMessages, setUserMessages] = useState<AdminUserMessage[]>([]);
  const [isUserMessagesLoading, setIsUserMessagesLoading] = useState(false);

  const loadRecentMessages = useCallback(async () => {
    setIsMessagesLoading(true);
    setMessagesError(null);
    try {
      const data = await adminService.getUserMessages(undefined, 50);
      setRecentMessages(data.messages);
    } catch {
      setMessagesError('Unable to load sent messages.');
    } finally {
      setIsMessagesLoading(false);
    }
  }, []);

  const loadUserMessages = useCallback(async (userId: number) => {
    setIsUserMessagesLoading(true);
    try {
      const data = await adminService.getUserMessages(userId, 50);
      setUserMessages(data.messages);
    } catch {
      setUserMessages([]);
    } finally {
      setIsUserMessagesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRecentMessages();
  }, [loadRecentMessages]);

  useEffect(() => {
    if (selectedUser) {
      void loadUserMessages(selectedUser.id);
    } else {
      setUserMessages([]);
    }
  }, [selectedUser, loadUserMessages]);

  useEffect(() => setInputSearch(search), [search]);
  useEffect(() => {
    if (inputSearch === search) return;
    const timer = window.setTimeout(() => onSearchChange(inputSearch), 300);
    return () => window.clearTimeout(timer);
  }, [inputSearch, onSearchChange, search]);
  const queryPending = inputSearch !== search;
  const loading = isLoading || queryPending;

  const openComposerForUser = (user: AdminUserRecord) => {
    setSelectedUser(user);
    setSeverity('info');
    setTitle('');
    setBody('');
    setSendFeedback(null);
  };

  const handleSendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedUser) return;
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
        recipient_user_id: selectedUser.id,
        title: trimmedTitle,
        body: trimmedBody,
        severity,
      });
      setTitle('');
      setBody('');
      setSendFeedback({ type: 'success', text: t('adminUsers.messages.sentSuccess') });
      setUserMessages((prev) => [created, ...prev]);
      setRecentMessages((prev) => [created, ...prev]);
    } catch {
      setSendFeedback({ type: 'error', text: 'Failed to send message.' });
    } finally {
      setIsSending(false);
    }
  };

  const handleDeleteMessage = async (messageId: number) => {
    try {
      await adminService.deleteUserMessage(messageId);
      setUserMessages((prev) => prev.filter((item) => item.id !== messageId));
      setRecentMessages((prev) => prev.filter((item) => item.id !== messageId));
    } catch {
      setMessagesError('Failed to delete message.');
    }
  };

  return (
    <section className="min-w-0 space-y-4" aria-labelledby="admin-page-title">
      <div className="admin-toolbar flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 sm:max-w-xl">
          <label htmlFor="admin-users-search" className="mb-1 block text-sm font-medium text-app-text-secondary">{t('adminUsers.searchLabel')}</label>
          <div className="relative">
            <Search aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted" size={16} />
            <input
              id="admin-users-search"
              type="search"
              value={inputSearch}
              onChange={(event) => setInputSearch(event.target.value)}
              placeholder={t('adminUsers.searchPlaceholder')}
              className="admin-control admin-control-with-icon"
            />
          </div>
        </div>
        <button type="button" className="admin-button" onClick={onRefresh} disabled={loading}>
          <RefreshCw aria-hidden="true" size={15} />
          {loading ? t('adminCommon.updating') : t('adminCommon.refresh')}
        </button>
      </div>

      {selectedUser && (
        <div className="admin-panel space-y-4 border-app-accent/40" role="region" aria-label={t('adminUsers.messages.composerTitle', { username: selectedUser.username })}>
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-app-border/20 pb-3">
            <div>
              <h2 className="text-base font-semibold text-app-text">
                {t('adminUsers.messages.composerTitle', { username: selectedUser.username })}
              </h2>
              <p className="admin-meta">{selectedUser.email}</p>
            </div>
            <button
              type="button"
              className="admin-button"
              onClick={() => setSelectedUser(null)}
              aria-label="Close composer"
            >
              <X size={14} aria-hidden="true" />
              Close
            </button>
          </div>

          <form onSubmit={handleSendMessage} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
              <div className="admin-field">
                <label htmlFor="admin-message-severity" className="text-xs font-medium text-app-text-secondary">
                  {t('adminUsers.messages.severityLabel')}
                </label>
                <select
                  id="admin-message-severity"
                  value={severity}
                  onChange={(event) => setSeverity(event.target.value as UserMessageSeverity)}
                  className="admin-control"
                >
                  <option value="info">{t('adminUsers.messages.severityInfo')}</option>
                  <option value="warning">{t('adminUsers.messages.severityWarning')}</option>
                </select>
              </div>
              <div className="admin-field">
                <label htmlFor="admin-message-title" className="text-xs font-medium text-app-text-secondary">
                  {t('adminUsers.messages.titleLabel')}
                </label>
                <input
                  id="admin-message-title"
                  type="text"
                  maxLength={200}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder={t('adminUsers.messages.titlePlaceholder')}
                  className="admin-control"
                />
              </div>
            </div>

            <div className="admin-field">
              <label htmlFor="admin-message-body" className="text-xs font-medium text-app-text-secondary">
                {t('adminUsers.messages.bodyLabel')}
              </label>
              <textarea
                id="admin-message-body"
                rows={4}
                maxLength={4000}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder={t('adminUsers.messages.bodyPlaceholder')}
                className="admin-control"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button type="submit" className="admin-button admin-button-primary" disabled={isSending}>
                <Send size={14} aria-hidden="true" />
                {isSending ? t('adminUsers.messages.sending') : t('adminUsers.messages.send')}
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

          <div className="space-y-2 border-t border-app-border/20 pt-3">
            <h3 className="text-sm font-semibold text-app-text">{t('adminUsers.messages.historyHeading')}</h3>
            {isUserMessagesLoading ? (
              <p className="admin-meta">{t('adminCommon.loading')}</p>
            ) : userMessages.length === 0 ? (
              <p className="admin-meta">{t('adminUsers.messages.noMessages')}</p>
            ) : (
              <ul className="space-y-2">
                {userMessages.map((msg) => (
                  <li key={msg.id} className="rounded border border-app-border/25 bg-app-surface-muted/40 p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`admin-badge ${msg.severity === 'warning' ? 'text-amber-700 border-amber-500/40' : ''}`}>
                          {msg.severity === 'warning' ? t('adminUsers.messages.severityWarning') : t('adminUsers.messages.severityInfo')}
                        </span>
                        <strong className="text-app-text">{msg.title}</strong>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="admin-badge">
                          {msg.read_at
                            ? t('adminUsers.messages.readAt', { date: dateTimeFormat.format(new Date(msg.read_at)) })
                            : t('adminUsers.messages.unread')}
                        </span>
                        <button
                          type="button"
                          className="admin-button admin-button-danger"
                          onClick={() => void handleDeleteMessage(msg.id)}
                          aria-label={`${t('adminUsers.messages.delete')} ${msg.title}`}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <p className="whitespace-pre-wrap text-app-text-secondary">{msg.body}</p>
                    <p className="admin-meta">{dateTimeFormat.format(new Date(msg.created_at))}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {error && !queryPending && (
        <div role="alert" className="admin-panel admin-outcome-error flex flex-wrap items-center justify-between gap-3">
          <span>{t(error)}</span>
          <button type="button" className="admin-button admin-button-danger" onClick={onRefresh} disabled={loading}>{t('adminCommon.retry')}</button>
        </div>
      )}
      {loading ? (
        <p role="status" className="admin-panel">{t('adminCommon.loading')}</p>
      ) : error ? null : users.length === 0 ? (
        <p className="admin-panel admin-muted">{t('adminCommon.empty')}</p>
      ) : (
        <div className="admin-table overflow-x-auto" role="region" aria-label={t('adminUsers.tableRegion')} tabIndex={0}>
          <table className="w-full min-w-[940px] text-sm">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-10 bg-app-surface-muted px-4 py-3 text-left">{t('adminUsers.columns.user')}</th>
                <th scope="col" className="px-4 py-3 text-left">{t('adminUsers.columns.email')}</th>
                <th scope="col" className="px-4 py-3 text-left">{t('adminUsers.columns.registered')}</th>
                <th scope="col" className="admin-number px-4 py-3">{t('adminUsers.columns.points')}</th>
                <th scope="col" className="admin-number px-4 py-3">{t('adminUsers.columns.wins')}</th>
                <th scope="col" className="admin-number px-4 py-3">{t('adminUsers.columns.games')}</th>
                <th scope="col" className="admin-number px-4 py-3">{t('adminUsers.columns.streak')}</th>
                <th scope="col" className="px-4 py-3 text-center">{t('adminUsers.columns.role')}</th>
                <th scope="col" className="px-4 py-3 text-right">{t('adminUsers.columns.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <th scope="row" className="sticky left-0 max-w-56 break-words bg-app-surface px-4 py-3 text-left font-semibold text-app-text">
                    <div className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-app-accent/25 bg-app-accent/10 font-mono text-[11px] font-semibold text-app-accent"
                      >
                        {user.username.slice(0, 2).toUpperCase()}
                      </span>
                      {inRouter ? (
                        <Link
                          to={`/profile/${encodeURIComponent(user.username)}`}
                          className="truncate hover:text-app-accent hover:underline underline-offset-2"
                        >
                          {user.username}
                        </Link>
                      ) : (
                        <a
                          href={`/profile/${encodeURIComponent(user.username)}`}
                          className="truncate hover:text-app-accent hover:underline underline-offset-2"
                        >
                          {user.username}
                        </a>
                      )}
                    </div>
                  </th>
                  <td className="max-w-64 break-all px-4 py-3 text-app-text-secondary">{user.email}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-app-text-secondary">{user.created_at ? dateFormat.format(new Date(user.created_at)) : '—'}</td>
                  <td className="admin-number px-4 py-3 text-right font-semibold text-app-text">{numberFormat.format(user.total_points)}</td>
                  <td className="admin-number px-4 py-3 text-right text-emerald-700 dark:text-emerald-400">{numberFormat.format(user.total_wins)}</td>
                  <td className="admin-number px-4 py-3 text-right">{numberFormat.format(user.games_played)}</td>
                  <td className="admin-number px-4 py-3 text-right"><span className="inline-flex items-center gap-1">{numberFormat.format(user.current_streak)}<Flame aria-hidden="true" size={14} className="text-app-accent" /></span></td>
                  <td className="px-4 py-3 text-center">
                    <span className={`admin-badge ${user.is_admin ? 'admin-answer-yes' : ''}`}>{user.is_admin ? t('adminUsers.admin') : t('adminUsers.player')}</span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      className="admin-button"
                      onClick={() => openComposerForUser(user)}
                      aria-label={`${t('adminUsers.messageButton')} ${user.username}`}
                    >
                      <Mail size={14} aria-hidden="true" />
                      {t('adminUsers.messageButton')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && !error && (
        <nav className="admin-pager flex flex-wrap items-center justify-between gap-3" aria-label={t('adminUsers.pagination')}>
          <span className="admin-meta">{t('adminUsers.page', { page: numberFormat.format(page), pages: numberFormat.format(Math.max(1, pageCount)), count: totalUsers })}</span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="admin-button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>{t('adminCommon.previous')}</button>
            <button type="button" className="admin-button" disabled={pageCount === 0 || page >= pageCount} onClick={() => onPageChange(page + 1)}>{t('adminCommon.next')}</button>
          </div>
        </nav>
      )}

      <div className="admin-panel space-y-3" role="region" aria-label={t('adminUsers.messages.recentHeading')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-app-text">{t('adminUsers.messages.recentHeading')}</h2>
          <button
            type="button"
            className="admin-button"
            onClick={() => void loadRecentMessages()}
            disabled={isMessagesLoading}
          >
            <RefreshCw size={14} aria-hidden="true" />
            {isMessagesLoading ? t('adminCommon.updating') : t('adminCommon.refresh')}
          </button>
        </div>

        {messagesError && (
          <p role="alert" className="admin-outcome-error text-sm">{messagesError}</p>
        )}

        {isMessagesLoading && recentMessages.length === 0 ? (
          <p className="admin-meta">{t('adminCommon.loading')}</p>
        ) : recentMessages.length === 0 ? (
          <p className="admin-meta">{t('adminUsers.messages.noMessages')}</p>
        ) : (
          <ul className="space-y-2">
            {recentMessages.map((msg) => (
              <li key={msg.id} className="rounded border border-app-border/25 bg-app-surface-muted/30 p-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-app-text">{msg.recipient_username}</span>
                    <span className={`admin-badge ${msg.severity === 'warning' ? 'text-amber-700 border-amber-500/40' : ''}`}>
                      {msg.severity === 'warning' ? t('adminUsers.messages.severityWarning') : t('adminUsers.messages.severityInfo')}
                    </span>
                    <span className="text-app-text font-medium">{msg.title}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="admin-badge">
                      {msg.read_at
                        ? t('adminUsers.messages.readAt', { date: dateTimeFormat.format(new Date(msg.read_at)) })
                        : t('adminUsers.messages.unread')}
                    </span>
                    <button
                      type="button"
                      className="admin-button admin-button-danger"
                      onClick={() => void handleDeleteMessage(msg.id)}
                      aria-label={`${t('adminUsers.messages.delete')} ${msg.title}`}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <p className="line-clamp-2 whitespace-pre-wrap text-app-text-secondary">{msg.body}</p>
                <p className="admin-meta">{dateTimeFormat.format(new Date(msg.created_at))}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};

export default AdminUsersTab;
