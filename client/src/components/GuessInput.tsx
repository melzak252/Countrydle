import { useState, useMemo, useRef, useEffect, useId } from 'react';
import { Search, ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface LocationOption<Id extends string | number> {
  id: Id;
  name: string;
  nazwa?: string;
}

interface GuessInputProps<Id extends string | number> {
  countries: LocationOption<Id>[];
  onGuess: (countryId: Id, name: string) => Promise<void | boolean>;
  onUnknownGuess?: (name: string) => Promise<void | boolean>;
  onWarning?: (input: string) => void;
  isLoading: boolean;
  remainingGuesses?: number;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  submitLabel?: string;
  noMatchesLabel?: string;
  dropup?: boolean;
  alreadyGuessedNames?: string[];
  alreadyGuessedIds?: (Id | string | number | undefined | null)[];
}
function normalizeName(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
}

function displayName(country: { name: string; nazwa?: string }) {
  return country.name || country.nazwa || '';
}

export default function GuessInput<Id extends string | number = number>({
  countries,
  onGuess,
  isLoading,
  onUnknownGuess,
  onWarning,
  remainingGuesses,
  placeholder,
  className,
  disabled: externallyDisabled = false,
  submitLabel,
  noMatchesLabel,
  dropup = false,
  alreadyGuessedNames = [],
  alreadyGuessedIds = [],
}: GuessInputProps<Id>) {
  const { t } = useTranslation();
  
  
  const inputId = useId();
  const listId = `${inputId}-suggestions`;
  const [query, setQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const disabled = externallyDisabled || isLoading || (remainingGuesses !== undefined && remainingGuesses <= 0);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  const normalizedExcludedNames = useMemo(() => new Set(
    alreadyGuessedNames.map(name => normalizeName(name)).filter(Boolean)
  ), [alreadyGuessedNames]);

  const excludedIdsSet = useMemo(() => new Set(
    alreadyGuessedIds.map(id => String(id)).filter(Boolean)
  ), [alreadyGuessedIds]);

  const availableCountries = useMemo(() => {
    return countries.filter(country => {
      if (excludedIdsSet.has(String(country.id))) return false;
      const norm = normalizeName(displayName(country));
      if (normalizedExcludedNames.has(norm)) return false;
      return true;
    });
  }, [countries, excludedIdsSet, normalizedExcludedNames]);

  const searchableCountries = useMemo(() => availableCountries.map(country => ({
    country,
    name: normalizeName(displayName(country)),
  })), [availableCountries]);
  const normalizedQuery = normalizeName(query);
  const filteredCountries = useMemo(() => {
    if (!normalizedQuery) return [];
    const score = (name: string) => {
      if (name === normalizedQuery) return 0;
      if (name.startsWith(normalizedQuery)) return 1;
      if (name.includes(` ${normalizedQuery}`) || name.includes(`-${normalizedQuery}`)) return 2;
      return 3;
    };
    return searchableCountries
      .filter(item => item.name.includes(normalizedQuery))
      .sort((a, b) => score(a.name) - score(b.name) || a.name.length - b.name.length || a.name.localeCompare(b.name))
      .slice(0, 6);
  }, [searchableCountries, normalizedQuery]);
  const suggestionsVisible = showSuggestions && !disabled && filteredCountries.length > 0;

  const warnDuplicate = (input: string) => {
    setShowSuggestions(false);
    if (onWarning) onWarning(input);
    else setDuplicateWarning(`You already guessed ${input}. This attempt was not submitted. Choose a different location.`);
  };

  const handleSelect = async (country: LocationOption<Id>) => {
    if (disabled) return;
    if (!countries.some(available => available.id === country.id)) return;
    if (excludedIdsSet.has(String(country.id)) || normalizedExcludedNames.has(normalizeName(displayName(country)))) {
      warnDuplicate(displayName(country));
      return;
    }
    if (await onGuess(country.id, displayName(country)) === false) return;
    setDuplicateWarning(null);
    setQuery('');
    setShowSuggestions(false);
    setActiveIndex(-1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || disabled) return;

    // Guard against duplicate manual submission
    if (normalizedExcludedNames.has(normalizedQuery)) {
      warnDuplicate(query.trim());
      return;
    }

    const looksLikeQuestion = query.trim().endsWith('?') || /^(?:is\s|czy\s|does\s|do\s|what\s|which\s|are\s|can\s|has\s|have\s)/i.test(query.trim());
    if (looksLikeQuestion) {
      setShowSuggestions(false);
      if (onWarning) {
        onWarning(query.trim());
      } else {
        setDuplicateWarning(t('inputs.looksLikeQuestion', { defaultValue: 'This looks like a question. Switch to the "Question" tab to ask questions.' }));
      }
      return;
    }

    const selected = suggestionsVisible && activeIndex >= 0 ? filteredCountries[activeIndex] : undefined;
    const match = selected || searchableCountries.find(item => item.name === normalizedQuery) || filteredCountries[0];
    if (match) {
      if (excludedIdsSet.has(String(match.country.id))) {
        warnDuplicate(displayName(match.country));
        return;
      }
      await handleSelect(match.country);
      return;
    }

    if (normalizedExcludedNames.has(normalizeName(query.trim()))) {
      warnDuplicate(query.trim());
      return;
    }

    if (!onUnknownGuess || await onUnknownGuess(query.trim()) === false) return;
    setDuplicateWarning(null);
    setQuery('');
    setShowSuggestions(false);
    setActiveIndex(-1);
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full ${className || ''}`}
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setShowSuggestions(false);
      }}
    >
      <form onSubmit={handleSubmit} autoComplete="off" className="relative flex items-center">
        <label htmlFor={inputId} className="sr-only">{'Search for a location'}</label>
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={suggestionsVisible}
          aria-controls={suggestionsVisible ? listId : undefined}
          aria-activedescendant={suggestionsVisible && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            setShowSuggestions(true);
            setActiveIndex(-1);
          }}
          onFocus={() => setShowSuggestions(true)}
          onKeyDown={e => {
            if (e.key === 'Escape') {
              setShowSuggestions(false);
              setActiveIndex(-1);
            } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && filteredCountries.length > 0) {
              e.preventDefault();
              setShowSuggestions(true);
              setActiveIndex(index => e.key === 'ArrowDown'
                ? (index + 1) % filteredCountries.length
                : (index <= 0 ? filteredCountries.length - 1 : index - 1));
            }
          }}
          placeholder={placeholder || t('inputs.guessPlaceholder', { count: remainingGuesses })}
          className="w-full rounded-sm border border-app-border/20 bg-app-surface-raised py-3 pl-10 pr-28 text-base text-app-text placeholder:text-app-text-muted focus:border-app-focus focus:outline-none focus:ring-1 focus:ring-app-focus/20 disabled:opacity-40 sm:text-sm"
          disabled={disabled}
        />
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-app-text-muted" aria-hidden="true" />
        <button
          type="submit"
          disabled={!query.trim() || disabled || (!filteredCountries.length && !onUnknownGuess)}
          className="absolute right-1 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center gap-2 rounded-sm bg-app-accent px-3 text-xs font-semibold text-white transition-colors hover:bg-app-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus disabled:opacity-40"
        >
          <span>{submitLabel || ('Guess')}</span>
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      </form>
      {duplicateWarning && <p role="status" className="mt-2 text-sm leading-relaxed text-amber-800">{duplicateWarning}</p>}

      {suggestionsVisible && (
        <div id={listId} role="listbox" aria-label={'Matching locations'} className={`absolute left-0 right-0 ${dropup ? 'bottom-full mb-1.5 max-h-[min(18rem,calc(var(--app-height,100dvh)-8rem))]' : 'top-full mt-1 max-h-72'} z-50 overflow-y-auto rounded-sm border border-app-border/20 bg-app-surface-raised shadow-xl divide-y divide-app-border/10`}>
          {filteredCountries.map(({ country }, index) => (
            <button
              id={`${listId}-${index}`}
              key={country.id}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              tabIndex={-1}
              onMouseDown={e => e.preventDefault()}
              onClick={() => handleSelect(country)}
              onMouseEnter={() => setActiveIndex(index)}
              className={`flex min-h-11 w-full items-center justify-between gap-3 border-b border-app-border/10 px-4 py-3 text-left text-sm text-app-text last:border-0 hover:bg-app-surface-muted ${index === activeIndex ? 'bg-app-surface-muted' : ''}`}
            >
              <span>{displayName(country)}</span>
              <ArrowRight size={13} className="shrink-0 text-app-accent" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      {query.trim() && !filteredCountries.length && !onUnknownGuess && !disabled && <p role="status" className="mt-2 text-xs text-app-text-secondary">{noMatchesLabel || ('No matching locations.')}</p>}
    </div>
  );
}
