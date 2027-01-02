import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';

export const DEMO_FADE_MS = 700;

/**
 * Lets two demos take turns: reports when the timeline reaches `endMs`, and rewinds
 * an inactive demo only once it has faded out, so it fades back in already at its start.
 */
export function useDemoHandover(
  elapsedMs: number,
  setElapsedMs: Dispatch<SetStateAction<number>>,
  endMs: number,
  active: boolean,
  onLoopEnd?: () => void,
): void {
  const previousRef = useRef(elapsedMs);

  useEffect(() => {
    const ended = previousRef.current < endMs && elapsedMs >= endMs;
    previousRef.current = elapsedMs;
    if (ended) onLoopEnd?.();
  }, [elapsedMs, endMs, onLoopEnd]);

  useEffect(() => {
    if (active) {
      setElapsedMs((prev) => (prev >= endMs ? 0 : prev));
      return;
    }
    const timer = window.setTimeout(() => setElapsedMs(0), DEMO_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [active, endMs, setElapsedMs]);
}
