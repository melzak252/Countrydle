import { useEffect, useState, useRef } from 'react';
import { useGameStore } from '../stores/gameStore';
import QuestionInput from '../components/QuestionInput';
import GuessInput from '../components/GuessInput';
import GameActionComposer from '../components/GameActionComposer';
import BackToMapButton from '../components/BackToMapButton';
import MapBox from '../components/MapBox';
import GameInstructions from '../components/GameInstructions';
import QuestionChat from '../components/QuestionChat';
import {
  Loader2,
  MessageSquare,
  Target,
  ChevronUp,
  X,
  Check,
  Trophy,
  Compass,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import GameResultDashboard from '../components/result-dashboard/GameResultDashboard';
import { buildQADetailTabs } from '../components/result-dashboard/qaDetails';
import { useIsMobile } from '../hooks/useMediaQuery';

function getDistanceColor(distanceKm: number): string {
  if (distanceKm <= 500) {
    return 'border-app-accent/30 bg-app-accent/10 text-app-accent';
  }
  if (distanceKm <= 2000) {
    return 'border-amber-700/25 bg-amber-500/10 text-amber-800';
  }
  return 'border-app-border/15 bg-app-surface-muted text-app-text-secondary';
}

export default function GamePage() {
  const {
    gameState,
    questions,
    guesses,
    notices,
    addNotice,
    entities: countries,
    correctEntity: correctCountry,
    isLoading,
    pendingQuestion,
    fetchGameState,
    fetchEntities: fetchCountries,
    askQuestion,
    makeGuess,
    syncGuestData,
    dailyDate,
  } = useGameStore();
  const { t } = useTranslation();
// today removed
  const [revealedFlag, setRevealedFlag] = useState<string | undefined>();

  // HUD & Chat state
  const isMobile = useIsMobile();
  const [userSelectedTab, setUserSelectedTab] = useState<'question' | 'guess' | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(true);
  const activeInputTab: 'question' | 'guess' = userSelectedTab ?? (
    gameState && gameState.remaining_questions <= 0 && gameState.remaining_guesses > 0
      ? 'guess'
      : 'question'
  );
  const activeChatTab = activeInputTab === 'question' ? 'questions' : 'guesses';
  const [isResultDismissed, setIsResultDismissed] = useState(false);

  useEffect(() => {
    if (!isMobile) {
      setIsChatOpen(true);
    }
  }, [isMobile]);
  useEffect(() => {
    fetchGameState();
    fetchCountries();
    window.addEventListener('auth-login', syncGuestData);
    return () => window.removeEventListener('auth-login', syncGuestData);
  }, [fetchGameState, fetchCountries, syncGuestData]);

  const questionsContainerRef = useRef<HTMLDivElement>(null);
  const guessesContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isChatOpen || activeChatTab !== 'questions' || !questionsContainerRef.current) return;
    questionsContainerRef.current.scrollTop = questionsContainerRef.current.scrollHeight;
  }, [questions.length, notices.length, activeChatTab, isChatOpen, pendingQuestion]);

  useEffect(() => {
    if (!isChatOpen || activeChatTab !== 'guesses' || !guessesContainerRef.current) return;
    guessesContainerRef.current.scrollTop = guessesContainerRef.current.scrollHeight;
  }, [guesses.length, activeChatTab, isChatOpen]);


  if (!gameState && isLoading) {
    return (
      <div role="status" className="flex h-[60vh] items-center justify-center gap-3 text-app-accent">
        <Loader2 className="animate-spin" size={24} aria-hidden="true" />
        <span className="text-sm font-mono text-app-text-secondary">Loading fieldwork puzzle…</span>
      </div>
    );
  }

  if (!gameState) return null;

  const sortedQuestions = [...questions].sort((a, b) => a.id - b.id);
  const isGameOver = Boolean(gameState.is_game_over);
  const showResultModal = isGameOver && !isResultDismissed;

  const handleAsk = async (q: string) => {
    setUserSelectedTab('question');
    setIsChatOpen(true);
    return await askQuestion(q);
  };

  const handleGuess = async (name: string, id: number) => {
    setIsChatOpen(true);
    const accepted = await makeGuess(name, id);
    setUserSelectedTab(accepted === false ? 'question' : 'guess');
    return accepted;
  };

  const handleGuessWarning = (input: string) => {
    const isQuestion = input.trim().endsWith('?') || /^(?:is\s|czy\s|does\s|do\s|what\s|which\s|are\s|can\s|has\s|have\s)/i.test(input.trim());
    if (isQuestion) {
      addNotice({
        action: 'guess',
        input,
        title: 'Question entered in guess box',
        reason: 'You submitted a question while the "Guess" tab was active.',
        nextStep: 'Switched back to the "Question" tab for you.',
      });
    } else {
      addNotice({
        action: 'guess',
        input,
        title: 'Already guessed',
        reason: 'This location is already in your guess history. It was not submitted again.',
        nextStep: 'Switch to the Guesses tab and choose a different location.',
      });
    }
    setUserSelectedTab('question');
    setIsChatOpen(true);
  };

  return (
    <div className="relative flex-1 min-h-0 h-full w-full overflow-hidden bg-app-canvas font-sans select-none">
      {/* 1. Full-Canvas Map */}
      <div className="game-map-layer absolute inset-0 z-0 w-full">
        <MapBox
          correctCountryName={isGameOver ? correctCountry?.name : undefined}
          onCountryCode={setRevealedFlag}
          className="h-full w-full rounded-none border-0 shadow-none"
        />
      </div>

      {/* 2. Top Status HUD Bar */}
      <div className="game-status-bar pointer-events-none absolute inset-x-0 top-0 z-[1200] w-full md:inset-x-auto md:left-1/2 md:top-3 md:z-[1000] md:w-auto md:-translate-x-1/2 md:px-2 md:max-w-full">
        <div className="pointer-events-auto flex h-11 w-full items-stretch border-b border-app-border/15 bg-app-surface/95 text-xs font-mono text-app-text max-md:[@media(max-height:560px)]:h-8 md:h-8 md:w-auto md:divide-x md:divide-app-border/15 md:rounded-sm md:border md:border-app-border/20 md:bg-app-surface/95 md:shadow-sm md:backdrop-blur-md">
          <div className="hidden md:flex items-center gap-2 px-3 text-xs text-app-text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-app-accent shrink-0" />
            <span className="hidden sm:inline">Daily fieldwork</span>
            <span className="font-semibold text-app-text hidden sm:inline">{dailyDate}</span>
            <span className="font-semibold text-app-text max-md:hidden">Daily</span>
          </div>

          <div className="flex flex-1 items-center justify-center gap-1.5 px-2 md:flex-none md:px-3">
            <span className="text-xs text-app-text-muted">Q:</span>
            <span className="font-semibold text-app-text">
              {gameState.remaining_questions}
              <span className="text-[10px] text-app-text-muted">/10</span>
            </span>
          </div>

          <div className="flex flex-1 items-center justify-center gap-1.5 px-2 md:flex-none md:px-3">
            <span className="text-xs text-app-text-muted">G:</span>
            <span className="font-semibold text-app-accent">
              {gameState.remaining_guesses}
              <span className="text-[10px] text-app-text-muted">/3</span>
            </span>
          </div>

          <GameInstructions
            gameName={t('gamePage.title')}
            scoring={{ maxPoints: 3300, details: t('gamePage.scoringDetails', { returnObjects: true }) as string[] }}
            compact={true}
            triggerClassName="max-md:min-h-11 max-md:min-w-11 max-md:[@media(max-height:560px)]:min-h-8 max-md:[@media(max-height:560px)]:min-w-8 flex items-center gap-1.5 px-2.5 text-app-text-secondary hover:text-app-text hover:bg-app-surface-muted transition-colors text-xs cursor-pointer whitespace-nowrap"
          />

          {isGameOver && (
            <button
              type="button"
              onClick={() => setIsResultDismissed(false)}
              className="max-md:min-h-11 max-md:[@media(max-height:560px)]:min-h-8 flex items-center gap-1.5 bg-app-accent/10 px-3 text-xs font-semibold text-app-accent hover:bg-app-accent/20 transition-colors cursor-pointer"
            >
              <Trophy size={13} />
              <span>{'Result'}</span>
            </button>
          )}
        </div>
      </div>

      {/* 3. Unified Deduction Notebook & Chat */}

      <div className={`pointer-events-none ${
        isChatOpen
          ? 'game-notebook-layer absolute inset-0 z-[1100] md:absolute md:inset-0 md:z-[1000]'
          : 'absolute inset-x-0 bottom-0 z-[995] w-full bg-app-surface/70 backdrop-blur-sm pb-[env(safe-area-inset-bottom)] md:absolute md:inset-x-auto md:left-4 md:bottom-4 md:z-[1000] md:w-fit md:max-w-[calc(100vw-2rem)] md:bg-transparent md:backdrop-blur-none md:pb-0'
      }`}>
        {!isChatOpen ? (
          <div className="pointer-events-auto flex w-full gap-2 border-t border-app-border/15 bg-app-surface-raised/75 p-1 shadow-sm max-md:[@media(max-height:560px)]:p-0.5 md:block md:w-auto md:border md:border-app-border/20 md:bg-app-surface-raised md:p-0">
            <button
              type="button"
              onClick={() => { setUserSelectedTab('question'); setIsChatOpen(true); }}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-sm border border-app-border/20 bg-app-surface/80 px-3 font-mono text-xs text-app-text hover:bg-app-surface-muted/90 max-md:[@media(max-height:560px)]:min-h-8 max-md:[@media(max-height:560px)]:py-1 md:hidden"
            >
              {'Ask'} <span className="text-app-text-muted">{gameState.remaining_questions}/10</span>
            </button>
            <button
              type="button"
              onClick={() => { setUserSelectedTab('guess'); setIsChatOpen(true); }}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-sm border border-app-border/20 bg-app-surface/80 px-3 font-mono text-xs text-app-text hover:bg-app-surface-muted/90 max-md:[@media(max-height:560px)]:min-h-8 max-md:[@media(max-height:560px)]:py-1 md:hidden"
            >
              {'Guess'} <span className="text-app-accent">{gameState.remaining_guesses}/3</span>
            </button>
            <button
              type="button"
              onClick={() => setIsChatOpen(true)}
              className="hidden min-h-11 items-center gap-2 rounded-sm border border-app-border/20 bg-app-surface-raised px-3 py-1.5 font-mono text-xs text-app-text md:flex"
              aria-label={'Open notebook'}
            >
              <MessageSquare size={13} className="text-app-accent" />
              <span>{'Notebook'}</span>
              <span className="text-app-text font-semibold">Q: {questions.length}/10</span>
              <span className="text-app-text-muted">·</span>
              <span className="text-app-accent font-semibold">G: {guesses.length}/3</span>
              <ChevronUp size={13} className="text-app-text-muted ml-0.5" />
            </button>
          </div>
        ) : (
          <div onWheel={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} className="pointer-events-auto absolute inset-0 flex h-full flex-col overflow-hidden bg-app-surface-raised/70 backdrop-blur-[2px] shadow-sm md:inset-x-auto md:inset-y-auto md:left-4 md:bottom-4 md:h-[68vh] md:max-h-[72vh] md:w-[28rem] md:rounded-sm md:border md:border-app-border/20 md:bg-app-surface md:backdrop-blur-none md:pb-0">

            {/* Notebook Tabbed Header */}
            <div className="flex items-center justify-between border-b border-app-border/15 bg-app-surface-raised/80 px-2 py-1 shrink-0 max-md:[@media(max-height:560px)]:py-0.5 md:px-4 md:py-3 md:bg-app-surface">
              <div role="group" aria-label={'Choose question or guess'} className="flex items-center gap-1">
                <button
                  type="button"
                  aria-pressed={activeChatTab === 'questions'}
                  onClick={() => setUserSelectedTab('question')}
                  className={`flex min-h-11 max-md:[@media(max-height:560px)]:min-h-8 items-center gap-1 rounded-sm px-2 py-2 max-md:[@media(max-height:560px)]:py-1 text-xs transition-colors cursor-pointer ${
                    activeChatTab === 'questions'
                      ? 'bg-app-surface-muted font-semibold text-app-text'
                      : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
                  }`}
                >
                  <MessageSquare size={12} className={`hidden md:block ${activeChatTab === 'questions' ? 'text-app-accent' : ''}`} />
                  <span className="md:hidden">{'Ask'}</span>
                  <span className="hidden md:inline">{'Questions'}</span>
                  <span className="font-mono text-[10px] text-app-text-muted">({questions.length}/10)</span>
                </button>

                <button
                  type="button"
                  aria-pressed={activeChatTab === 'guesses'}
                  onClick={() => setUserSelectedTab('guess')}
                  className={`flex min-h-11 max-md:[@media(max-height:560px)]:min-h-8 items-center gap-1 rounded-sm px-2 py-2 max-md:[@media(max-height:560px)]:py-1 text-xs transition-colors cursor-pointer ${
                    activeChatTab === 'guesses'
                      ? 'bg-app-surface-muted font-semibold text-app-text'
                      : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
                  }`}
                >
                  <Target size={12} className={`hidden md:block ${activeChatTab === 'guesses' ? 'text-app-accent' : ''}`} />
                  <span className="md:hidden">{'Guess'}</span>
                  <span className="hidden md:inline">{'Guesses'}</span>
                  <span className="font-mono text-[10px] text-app-text-muted">({guesses.length}/3)</span>
                </button>
              </div>

              <BackToMapButton onClick={() => setIsChatOpen(false)} className="max-md:[@media(max-height:560px)]:min-h-8 max-md:[@media(max-height:560px)]:py-1" />
            </div>

            {/* Tab 1: Questions Stream */}
            {activeChatTab === 'questions' && (
              <div
                ref={questionsContainerRef}
                className={`flex-1 min-h-0 overflow-y-auto p-4 max-md:[@media(max-height:560px)]:p-2 custom-scrollbar overscroll-contain ${
                  sortedQuestions.length === 0 && notices.length === 0 && !pendingQuestion
                    ? 'flex flex-col justify-center'
                    : ''
                }`}
              >
                {sortedQuestions.length === 0 && notices.length === 0 && !pendingQuestion ? (
                  <div className="my-auto mx-auto flex w-full max-w-sm flex-col items-center justify-center text-center select-text py-4 max-md:[@media(max-height:560px)]:py-1 space-y-3 max-md:[@media(max-height:560px)]:space-y-1.5">
                    <div className="flex h-12 w-12 items-center justify-center rounded-sm border border-app-accent/20 bg-app-accent/10 text-app-accent shadow-sm max-md:[@media(max-height:560px)]:h-8 max-md:[@media(max-height:560px)]:w-8 max-md:[@media(max-height:560px)]:rounded-sm">
                      <MessageSquare size={22} className="max-md:[@media(max-height:560px)]:h-4 max-md:[@media(max-height:560px)]:w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-app-text max-md:[@media(max-height:560px)]:text-xs">
                        {'Every question is a clue'}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-app-text-secondary max-w-xs mx-auto max-md:[@media(max-height:560px)]:hidden">
                        {'Ask a yes-or-no question below about geography, population, or culture to narrow it down.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <QuestionChat
                    questions={sortedQuestions}
                    notices={notices}
                    mode="countrydle"
                    isGameOver={isGameOver}
                    isLoading={isLoading}
                    pendingQuestion={pendingQuestion}
                  />
                )}
              </div>
            )}

            {/* Tab 2: Guesses Stream */}
            {activeChatTab === 'guesses' && (
              <div
                ref={guessesContainerRef}
                className={`flex-1 min-h-0 overflow-y-auto p-3 max-md:[@media(max-height:560px)]:p-2 space-y-2 max-md:[@media(max-height:560px)]:space-y-1 text-xs custom-scrollbar overscroll-contain ${
                  guesses.length === 0 ? 'flex flex-col justify-center' : ''
                }`}
              >
                {guesses.length === 0 ? (
                  <div className="my-auto mx-auto w-full max-w-sm text-center text-app-text-secondary space-y-2.5 border border-dashed border-app-border/25 rounded-sm bg-app-surface-muted/70 md:bg-app-surface-muted p-5 max-md:[@media(max-height:560px)]:py-2 max-md:[@media(max-height:560px)]:space-y-1 max-md:[@media(max-height:560px)]:rounded-sm">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-sm border border-app-border/15 bg-app-surface-raised/75 md:bg-app-surface-raised text-app-text-secondary max-md:[@media(max-height:560px)]:h-7 max-md:[@media(max-height:560px)]:w-7 max-md:[@media(max-height:560px)]:rounded-sm">
                      <Compass size={22} className="text-app-accent max-md:[@media(max-height:560px)]:h-4 max-md:[@media(max-height:560px)]:w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="font-mono text-xs font-semibold text-app-text">
                        {'No attempts logged'}
                      </p>
                      <p className="mt-1 text-xs text-app-text-secondary max-md:[@media(max-height:560px)]:hidden">
                        {'Submit country guesses when ready (max 3 tries).'}
                      </p>
                    </div>
                    <div className="rounded-sm border border-app-border/15 bg-app-surface-raised/75 md:bg-app-surface-raised px-3 py-2 text-[11px] leading-relaxed text-app-text-secondary max-md:[@media(max-height:560px)]:hidden">
                      {'Each guess reveals the distance in kilometers and compass bearing to the target.'}
                    </div>
                  </div>
                ) : (
                  guesses.map((g, index) => {
                    const hasDistance = g.distance_km !== undefined && g.distance_km !== null && !g.answer;
                    const hasBearing = Boolean(g.bearing_direction && !g.answer);

                    return (
                      <div key={g.id} className="space-y-1 border-b border-app-border/10 pb-2 last:border-0 last:pb-0">
                        <div className="flex items-center justify-between font-mono text-xs text-app-text-muted">
                          <span>#{String(index + 1).padStart(2, '0')} · Location Attempt</span>
                        </div>
                        <div
                          className={`flex items-center justify-between gap-3 border-l-2 bg-app-surface-muted/80 md:bg-app-surface-muted px-3 py-2 max-md:[@media(max-height:560px)]:py-1 rounded-r-sm transition-colors ${
                            g.answer
                              ? 'border-l-app-accent bg-app-accent/10'
                              : 'border-l-rose-500/60'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {g.answer ? (
                              <Check size={14} className="text-app-accent shrink-0" />
                            ) : (
                              <X size={14} className="text-rose-600 shrink-0" />
                            )}
                            <span className="text-xs font-medium text-app-text truncate">{g.guess}</span>
                          </div>

                          {g.answer ? (
                            <span className="font-mono text-xs font-semibold text-app-accent">
                              Correct
                            </span>
                          ) : hasDistance ? (
                            <div className="flex items-center gap-1.5 font-mono text-[11px] shrink-0">
                              <span className={`rounded-sm border px-2 py-0.5 font-semibold ${getDistanceColor(g.distance_km!)}`}>
                                {g.distance_km!.toLocaleString('en-US')} km
                              </span>
                              {hasBearing && (
                                <span
                                  className="inline-flex items-center gap-0.5 rounded-sm border border-app-accent/30 bg-app-accent/10 px-1.5 py-0.5 text-app-accent font-semibold"
                                  title={`${g.bearing_direction} (${g.bearing_degrees}°)`}
                                >
                                  <span>{g.bearing_arrow || '↗'}</span>
                                  <span>{g.bearing_direction}</span>
                                </span>
                              )}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
            {!isGameOver ? (
              <GameActionComposer
                activeAction={activeInputTab}
                onActionChange={setUserSelectedTab}
                showActionTabs={false}
              >
                {activeInputTab === 'question' ? (
                  <QuestionInput
                    onAsk={handleAsk}
                    isLoading={isLoading}
                    remainingQuestions={gameState.remaining_questions}
                    placeholder={t('gamePage.askPlaceholder', { count: gameState.remaining_questions })}
                    mode="country"
                  />
                ) : (
                  <GuessInput
                    dropup={true}
                    countries={countries}
                    alreadyGuessedNames={guesses.map((g) => g.guess)}
                    alreadyGuessedIds={guesses.map((g) => g.country_id).filter(Boolean)}
                    onGuess={async (id, name) => handleGuess(name, Number(id))}
                    onWarning={handleGuessWarning}
                    onUnknownGuess={async (name) => handleGuess(name, 0)}
                    isLoading={isLoading}
                    remainingGuesses={gameState.remaining_guesses}
                    placeholder={t('gamePage.guessPlaceholder', { count: gameState.remaining_guesses })}
                  />
                )}
              </GameActionComposer>
            ) : (
              <div className="flex items-center justify-between gap-3 border-t border-app-border/15 bg-app-surface-raised/80 backdrop-blur-[2px] md:bg-app-surface-raised md:backdrop-blur-none px-4 py-3 max-md:[@media(max-height:560px)]:py-1.5 max-md:[@media(max-height:560px)]:px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] max-md:[@media(max-height:560px)]:pb-[calc(env(safe-area-inset-bottom)+0.25rem)] md:pb-3">
                <div className="flex items-center gap-3">
                  <Trophy size={16} className="text-amber-700" />
                  <span className="font-mono text-xs font-semibold text-app-text">
                    {gameState.won ? ('Fieldwork solved') : ('Investigation concluded')}
                  </span>
                  <span className="font-mono text-xs text-app-accent">{gameState.points} pts</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsResultDismissed(false)}
                  className="rounded-sm bg-app-accent px-3 py-1.5 font-mono text-xs font-semibold text-white hover:bg-app-accent-hover transition-colors shadow-sm cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-focus"
                >
                  {'View Result Card'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>


      {/* 5. Game Over Dashboard Overlay */}
      {isGameOver && showResultModal && (
        <GameResultDashboard
          mode="countrydle"
          modeKind="qa"
          gameName="Countrydle"
          gamePath="/game"
          date={dailyDate}
          won={gameState.won}
          points={gameState.points}
          questionsAsked={gameState.questions_asked}
          maxQuestions={10}
          guessesMade={gameState.guesses_made}
          maxGuesses={3}
          targetLabel="The Mystery Location"
          targetName={correctCountry?.name || guesses.find((g) => g.answer)?.guess}
          targetCountryCode={correctCountry?.iso2 || revealedFlag}
          subtitle={
            gameState.won
              ? 'Outstanding deduction! You uncovered the location.'
              : 'Better luck tomorrow! Study the clues and try again.'
          }
          detailTabs={buildQADetailTabs({
            reportMode: 'countrydle',
            questions: sortedQuestions,
            guesses,
            notices,
          })}
          detailsTitle="Questions & Guesses"
          onClose={() => setIsResultDismissed(true)}
          closeLabel="Close and View Map"
        />
      )}
    </div>
  );
}
