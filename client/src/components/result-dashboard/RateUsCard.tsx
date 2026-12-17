import { useEffect, useState } from 'react';
import { MessageSquare, Send, Star, X } from 'lucide-react';
import { isPrerenderCapture } from '../../lib/pageMetadata';
import {
  dismissRatePrompt,
  getLocalPlayedDaysCount,
  getRatePromptState,
  markRateSubmitted,
  snoozeRatePrompt,
} from '../../lib/playDays';
import { suggestionService } from '../../services/api';

const DEFAULT_MIN_DAYS = 3;

export default function RateUsCard() {
  const [visible, setVisible] = useState(false);
  const [daysPlayed, setDaysPlayed] = useState(0);
  const [selectedRating, setSelectedRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [showSuggestionBox, setShowSuggestionBox] = useState(false);
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (isPrerenderCapture()) return;
    if (getRatePromptState() !== 'ready') return;

    let cancelled = false;
    const localDays = getLocalPlayedDaysCount();
    if (localDays >= DEFAULT_MIN_DAYS) {
      setDaysPlayed(localDays);
      setVisible(true);
    }

    void suggestionService
      .getRatingStatus()
      .then((status) => {
        if (cancelled) return;
        if (status.has_rated) {
          markRateSubmitted(0);
          setVisible(false);
          return;
        }
        const totalDays = Math.max(status.days_played, localDays);
        if (totalDays >= (status.min_days || DEFAULT_MIN_DAYS)) {
          setDaysPlayed(totalDays);
          setVisible(true);
        }
      })
      .catch(() => {
        // Offline or unreachable server: keep local eligibility if already >= 3 days.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (!visible || isPrerenderCapture()) {
    return null;
  }

  if (submitted) {
    return (
      <section
        aria-label="Feedback confirmation"
        className="rounded-md border border-app-border/60 bg-app-surface p-4 sm:p-5 text-sm text-app-text shadow-[1px_2px_8px_rgba(85,75,57,0.05)]"
      >
        <p className="font-medium text-app-text">Thanks for your feedback!</p>
        <p className="mt-1 text-xs text-app-text-secondary">
          We appreciate you playing {daysPlayed} {daysPlayed === 1 ? 'day' : 'days'} of Countrydle.
        </p>
      </section>
    );
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedMessage = message.trim();
    if (selectedRating === 0 && !trimmedMessage) {
      setError('Please pick a star rating or write a quick note.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await suggestionService.submit({
        topic: 'feedback',
        rating: selectedRating > 0 ? selectedRating : null,
        message: trimmedMessage,
        name: null,
        email: null,
      });
      markRateSubmitted(selectedRating);
      setSubmitted(true);
    } catch {
      setError('Unable to send feedback right now. Please try again later.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeStars = hoverRating || selectedRating;

  return (
    <section
      aria-label="Rate Countrydle"
      className="rounded-md border border-app-border/60 bg-app-surface p-4 sm:p-5 space-y-3 shadow-[1px_2px_8px_rgba(85,75,57,0.05)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-serif text-base font-semibold text-app-text">
            Enjoying Countrydle?
          </h3>
          <p className="mt-0.5 text-xs text-app-text-secondary">
            You&apos;ve played {daysPlayed} days — rate us or share a quick idea.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            dismissRatePrompt();
            setVisible(false);
          }}
          aria-label="Dismiss feedback prompt"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-app-text-muted hover:bg-app-surface-muted hover:text-app-text transition-colors cursor-pointer"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1" role="group" aria-label="Star rating">
          {[1, 2, 3, 4, 5].map((star) => {
            const filled = star <= activeStars;
            return (
              <button
                key={star}
                type="button"
                onMouseEnter={() => setHoverRating(star)}
                onMouseLeave={() => setHoverRating(0)}
                onClick={() => {
                  setSelectedRating(star);
                  setShowSuggestionBox(true);
                  setError(null);
                }}
                aria-label={`Rate ${star} out of 5 stars`}
                aria-pressed={selectedRating === star}
                className="flex h-9 w-9 items-center justify-center rounded-sm border border-transparent hover:border-app-border/40 hover:bg-app-surface-muted transition-colors cursor-pointer"
              >
                <Star
                  size={20}
                  className={
                    filled
                      ? 'fill-amber-400 text-amber-500'
                      : 'text-app-text-muted'
                  }
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!showSuggestionBox && (
            <button
              type="button"
              onClick={() => setShowSuggestionBox(true)}
              className="inline-flex items-center gap-1.5 rounded-sm border border-app-border/60 bg-app-surface-muted/60 px-2.5 py-1.5 text-xs font-medium text-app-text hover:bg-app-surface-muted transition-colors cursor-pointer"
            >
              <MessageSquare size={13} aria-hidden="true" />
              Tell us what you think
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              snoozeRatePrompt(14);
              setVisible(false);
            }}
            className="px-2 py-1.5 text-xs text-app-text-muted hover:text-app-text transition-colors cursor-pointer"
          >
            Maybe later
          </button>
        </div>
      </div>

      {showSuggestionBox && (
        <form onSubmit={handleSubmit} className="space-y-2.5 border-t border-app-border/40 pt-3">
          <label
            htmlFor="rate-us-suggestion-input"
            className="block text-xs font-medium text-app-text-secondary"
          >
            Tell us what you think
          </label>
          <textarea
            id="rate-us-suggestion-input"
            rows={3}
            maxLength={2000}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Favorite modes, ideas, or anything we could improve (optional with a star rating)..."
            className="w-full rounded-sm border border-app-border/60 bg-app-surface-muted/40 px-3 py-2 text-xs text-app-text placeholder:text-app-text-muted focus:border-app-accent focus:outline-none"
          />
          {error && (
            <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
              {error}
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 rounded-sm bg-app-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-app-accent-hover transition-colors cursor-pointer disabled:opacity-50"
            >
              <Send size={13} aria-hidden="true" />
              {isSubmitting ? 'Sending…' : 'Send feedback'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
