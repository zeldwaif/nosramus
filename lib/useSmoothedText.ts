import { useCallback, useEffect, useRef, useState } from "react";

const BASE_CHARS_PER_SEC = 72;
const BACKLOG_THRESHOLD = 120;
const MAX_CATCHUP_MULT = 6;

interface SmoothedTextOptions {
  /** Called once the stream has finished and every character has been revealed. */
  onDrained?: () => void;
}

/**
 * Decouples network text from on-screen rendering. Uses fractional character
 * accumulation and soft word-boundary snapping for a steady, non-chunky reveal.
 *
 * The animation runs on requestAnimationFrame and reports completion through
 * `onDrained`, so callers react to "reply fully shown" from an event rather than
 * by polling in an effect on every frame.
 */
export function useSmoothedText({ onDrained }: SmoothedTextOptions = {}) {
  const [displayedText, setDisplayedText] = useState("");
  const pendingRef = useRef("");
  const displayedLenRef = useRef(0);
  const charAccRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);
  const streamDoneRef = useRef(false);
  const frameRef = useRef<(now: number) => void>(() => {});
  const onDrainedRef = useRef(onDrained);

  useEffect(() => {
    onDrainedRef.current = onDrained;
  }, [onDrained]);

  const stopLoop = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastFrameRef.current = null;
  }, []);

  // Frames are scheduled through a ref so `tick` can queue the next frame without
  // referring to itself before it is declared.
  const schedule = useCallback(() => {
    rafRef.current = requestAnimationFrame((now) => frameRef.current(now));
  }, []);

  const snapToWordBoundary = (text: string, pos: number) => {
    if (pos >= text.length) return pos;
    const next = text.slice(pos, pos + 8);
    const space = next.search(/[\s\n]/);
    if (space > 0 && space <= 4) return pos + space;
    return pos;
  };

  const tick = useCallback(
    (now: number) => {
      const pending = pendingRef.current;
      const displayed = displayedLenRef.current;
      const backlog = pending.length - displayed;

      if (backlog <= 0) {
        stopLoop();
        if (streamDoneRef.current) {
          streamDoneRef.current = false;
          onDrainedRef.current?.();
        }
        return;
      }

      const last = lastFrameRef.current ?? now;
      const dt = Math.min(now - last, 32) / 1000;
      lastFrameRef.current = now;

      let rate = BASE_CHARS_PER_SEC;
      if (backlog > BACKLOG_THRESHOLD) {
        const mult = Math.min(MAX_CATCHUP_MULT, backlog / BACKLOG_THRESHOLD);
        rate *= mult;
      }

      charAccRef.current += rate * dt;
      const chars = Math.floor(charAccRef.current);
      if (chars < 1) {
        schedule();
        return;
      }

      charAccRef.current -= chars;

      let target = Math.min(pending.length, displayed + chars);
      if (backlog > 20 && target < pending.length) {
        const snapped = snapToWordBoundary(pending, target);
        if (snapped > displayed) target = snapped;
      }

      displayedLenRef.current = target;
      setDisplayedText(pending.slice(0, target));
      schedule();
    },
    [stopLoop, schedule]
  );

  useEffect(() => {
    frameRef.current = tick;
  }, [tick]);

  const ensureLoop = useCallback(() => {
    if (rafRef.current == null) schedule();
  }, [schedule]);

  const push = useCallback(
    (chunk: string) => {
      if (!chunk) return;
      pendingRef.current += chunk;
      ensureLoop();
    },
    [ensureLoop]
  );

  const finish = useCallback(() => {
    streamDoneRef.current = true;
    ensureLoop();
  }, [ensureLoop]);

  const reset = useCallback(() => {
    stopLoop();
    pendingRef.current = "";
    displayedLenRef.current = 0;
    charAccRef.current = 0;
    streamDoneRef.current = false;
    setDisplayedText("");
  }, [stopLoop]);

  const isCaughtUp = useCallback(() => {
    return displayedLenRef.current >= pendingRef.current.length;
  }, []);

  useEffect(() => () => stopLoop(), [stopLoop]);

  return { displayedText, push, finish, reset, isCaughtUp };
}
