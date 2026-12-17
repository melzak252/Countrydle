import { useEffect } from 'react';
import { AlertTriangle, CheckCheck, Info, Mail, X } from 'lucide-react';
import { useAuthStore } from '../stores/authStore';
import { useUserMessagesStore } from '../stores/userMessagesStore';
import { isPrerenderCapture } from '../lib/pageMetadata';

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export default function UserMessagesInbox() {
  const { isAuthenticated, user } = useAuthStore();
  const userId = user?.id ?? null;
  const {
    messages,
    unreadCount,
    isOpen,
    isLoading,
    error,
    fetchMessages,
    closeInbox,
    markRead,
    markAllRead,
    reset,
  } = useUserMessagesStore();

  useEffect(() => {
    if (isPrerenderCapture()) return;
    if (isAuthenticated && userId) {
      void fetchMessages();
    } else {
      reset();
    }
  }, [isAuthenticated, userId, fetchMessages, reset]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeInbox();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeInbox]);

  if (!isAuthenticated || !isOpen || isPrerenderCapture()) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[2100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onClick={(event) => {
        if (event.target === event.currentTarget) closeInbox();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-messages-dialog-title"
        className="flex max-h-[85dvh] w-full max-w-lg flex-col rounded-md border border-app-border/40 bg-app-surface text-app-text shadow-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-app-border/15 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Mail size={18} className="shrink-0 text-app-accent" aria-hidden="true" />
            <h2 id="user-messages-dialog-title" className="truncate font-serif text-lg font-semibold">
              Messages from Countrydle
            </h2>
            {unreadCount > 0 && (
              <span className="shrink-0 rounded-full bg-app-accent px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                {unreadCount} unread
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={closeInbox}
            aria-label="Close messages"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-app-text-secondary transition-colors hover:bg-app-surface-muted hover:text-app-text"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {error && (
            <p role="alert" className="rounded border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </p>
          )}

          {isLoading && messages.length === 0 ? (
            <p role="status" className="py-8 text-center text-sm text-app-text-secondary">
              Loading messages…
            </p>
          ) : messages.length === 0 ? (
            <p className="py-8 text-center text-sm text-app-text-muted">
              No messages from the Countrydle team yet.
            </p>
          ) : (
            messages.map((message) => {
              const isWarning = message.severity === 'warning';
              const isUnread = !message.read_at;
              return (
                <article
                  key={message.id}
                  className={`rounded-md border p-4 space-y-2.5 ${
                    isWarning
                      ? 'border-amber-500/45 bg-amber-500/10'
                      : 'border-app-accent/30 bg-app-surface-muted/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {isWarning ? (
                        <AlertTriangle
                          size={16}
                          className="shrink-0 text-amber-600 dark:text-amber-400"
                          aria-hidden="true"
                        />
                      ) : (
                        <Info size={16} className="shrink-0 text-app-accent" aria-hidden="true" />
                      )}
                      <h3 className="text-sm font-semibold text-app-text break-words">
                        {message.title}
                      </h3>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide ${
                          isWarning
                            ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                            : 'bg-app-accent/15 text-app-accent'
                        }`}
                      >
                        {isWarning ? 'Warning' : 'Info'}
                      </span>
                      {isUnread && (
                        <span
                          aria-label="Unread message"
                          className="h-2 w-2 rounded-full bg-app-accent"
                        />
                      )}
                    </div>
                  </div>

                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-app-text-secondary break-words">
                    {message.body}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-app-text-muted">
                    <span>
                      {message.sender_username ? `From ${message.sender_username} · ` : ''}
                      {DATE_FORMAT.format(new Date(message.created_at))}
                    </span>
                    {isUnread ? (
                      <button
                        type="button"
                        onClick={() => void markRead(message.id)}
                        className="inline-flex items-center gap-1 rounded border border-app-border/30 bg-app-surface px-2.5 py-1 text-xs font-medium text-app-text hover:bg-app-surface-muted transition-colors cursor-pointer"
                      >
                        <CheckCheck size={13} aria-hidden="true" />
                        Mark as read
                      </button>
                    ) : (
                      <span className="text-[11px] text-app-text-muted">Read</span>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-app-border/15 px-5 py-3">
          {unreadCount > 0 ? (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="inline-flex items-center gap-1.5 rounded border border-app-accent/40 bg-app-accent/10 px-3 py-1.5 text-xs font-medium text-app-accent hover:bg-app-accent/20 transition-colors cursor-pointer"
            >
              <CheckCheck size={14} aria-hidden="true" />
              Mark all read
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={closeInbox}
            className="rounded border border-app-border/25 px-3.5 py-1.5 text-xs font-medium text-app-text hover:bg-app-surface-muted transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
