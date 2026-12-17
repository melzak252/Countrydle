import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { adminSuggestionService } from '../../services/api';
import type { Suggestion } from '../../types';

const PAGE_SIZE = 25;

export default function AdminSuggestionsTab() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setIsLoading(true);
    setError(false);

    adminSuggestionService.getSuggestions(page, PAGE_SIZE, controller.signal)
      .then((result) => {
        if (!active) return;
        setItems(result.items);
        setTotal(result.total);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [page, refreshVersion]);

  const dateLocale = 'en-US';
  const refresh = useCallback(() => setRefreshVersion((version) => version + 1), []);
  const pageCount = Math.ceil(total / PAGE_SIZE);
  const numberFormat = new Intl.NumberFormat(dateLocale);

  const ratedItems = items.filter((item) => typeof item.rating === 'number');
  const avgRating = ratedItems.length > 0
    ? ratedItems.reduce((sum, item) => sum + (item.rating ?? 0), 0) / ratedItems.length
    : null;

  return (
    <section className="min-w-0 space-y-5 animate-message" aria-labelledby="admin-page-title">
      <div className="admin-toolbar flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <p className="admin-meta">{t('adminSuggestions.total', { count: total })}</p>
          {avgRating !== null && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/12 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-700 dark:text-amber-300">
              <Star size={12} className="fill-amber-400 text-amber-500" aria-hidden="true" />
              {avgRating.toFixed(1)}/5 avg ({ratedItems.length} rated on page)
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={isLoading}
          className="admin-button self-start"
        >
          <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} aria-hidden="true" />
          {t('adminSuggestions.refresh')}
        </button>
      </div>

      {isLoading ? (
        <p role="status" className="admin-panel">{t('adminSuggestions.loading')}</p>
      ) : error ? (
        <div role="alert" className="admin-panel admin-outcome-error">
          <p>{t('adminSuggestions.error')}</p>
          <button type="button" onClick={refresh} className="admin-button admin-button-danger mt-3">{t('adminSuggestions.retry')}</button>
        </div>
      ) : total === 0 ? (
        <p className="admin-panel admin-muted">{t('adminSuggestions.empty')}</p>
      ) : (
        <div className="space-y-3">
          {items.map((suggestion) => {
            const createdAt = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(suggestion.created_at)
              ? suggestion.created_at
              : `${suggestion.created_at}Z`;
            return (
              <article key={suggestion.id} className="admin-panel min-w-0 space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="admin-badge">{t(`suggestion.topics.${suggestion.topic}`)}</span>
                    {typeof suggestion.rating === 'number' && (
                      <span
                        className="inline-flex items-center gap-1 rounded-sm border border-amber-500/40 bg-amber-500/12 px-2 py-0.5 font-mono text-xs font-semibold text-amber-700 dark:text-amber-300"
                        aria-label={`Rated ${suggestion.rating} out of 5`}
                      >
                        <Star size={12} className="fill-amber-400 text-amber-500" aria-hidden="true" />
                        {suggestion.rating}/5
                      </span>
                    )}
                    <span className="text-sm text-app-text-secondary">{suggestion.reporter_username || t('adminSuggestions.guest')}</span>
                  </div>
                  <time dateTime={createdAt} className="admin-meta shrink-0">
                    {new Intl.DateTimeFormat(dateLocale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(createdAt))}
                  </time>
                </div>
                {(suggestion.name || suggestion.email) && (
                  <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-app-text-secondary">
                    {suggestion.name && <span>{t('adminSuggestions.name')}: <span className="break-words text-app-text">{suggestion.name}</span></span>}
                    {suggestion.email && <span>{t('adminSuggestions.email')}: <a href={`mailto:${suggestion.email}`} className="break-all text-app-accent underline underline-offset-2">{suggestion.email}</a></span>}
                  </div>
                )}
                {suggestion.message ? (
                  <p className="whitespace-pre-wrap break-words text-sm leading-6 text-app-text">{suggestion.message}</p>
                ) : (
                  <p className="text-xs italic text-app-text-muted">(Rating only — no written comment)</p>
                )}
              </article>
            );
          })}

          <div className="admin-pager flex flex-wrap items-center justify-between gap-3">
            <span className="admin-meta">{t('adminSuggestions.page', { page: numberFormat.format(page), pageCount: numberFormat.format(pageCount) })}</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || isLoading} className="admin-button">{t('adminSuggestions.previous')}</button>
              <button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount || isLoading} className="admin-button">{t('adminSuggestions.next')}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
