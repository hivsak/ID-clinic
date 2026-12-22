import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface SwapLabelProps {
  text: string;
  reserveLabels?: string[];
  className?: string;
}

const SWAP_DURATION_MS = 220;
const SWAP_EASING = 'cubic-bezier(0.23, 1, 0.32, 1)';

/**
 * Downward text-swap label animation triggered whenever `text` changes.
 * Mirrors the blur + opacity + translateY(-120% -> 0 -> 120%) feel while
 * preserving the host button's exact original colors, shape, padding, and
 * optionally locking width to the longest label in `reserveLabels`.
 */
export const SwapLabel: React.FC<SwapLabelProps> = ({ text, reserveLabels, className = '' }) => {
  const [state, setState] = useState<{ current: string; prev: string | null; id: number }>({
    current: text,
    prev: null,
    id: 0,
  });

  if (text !== state.current) {
    setState({
      current: text,
      prev: state.current,
      id: state.id + 1,
    });
  }

  const enterRef = useRef<HTMLSpanElement>(null);
  const exitRef = useRef<HTMLSpanElement>(null);
  const cleanupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useLayoutEffect(() => {
    if (state.id === 0 || state.prev === null) return;

    const enterEl = enterRef.current;
    const exitEl = exitRef.current;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const running: Animation[] = [];

    if (enterEl && typeof enterEl.animate === 'function') {
      running.push(
        enterEl.animate(
          prefersReducedMotion
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [
                { opacity: 0, transform: 'translateY(-120%)', filter: 'blur(5px)' },
                { opacity: 1, transform: 'translateY(0%)', filter: 'blur(0px)' },
              ],
          {
            duration: prefersReducedMotion ? 150 : SWAP_DURATION_MS,
            easing: SWAP_EASING,
            fill: 'backwards',
          },
        ),
      );
    }

    if (exitEl && typeof exitEl.animate === 'function') {
      running.push(
        exitEl.animate(
          prefersReducedMotion
            ? [{ opacity: 1 }, { opacity: 0 }]
            : [
                { opacity: 1, transform: 'translateY(0%)', filter: 'blur(0px)' },
                { opacity: 0, transform: 'translateY(120%)', filter: 'blur(5px)' },
              ],
          {
            duration: prefersReducedMotion ? 150 : SWAP_DURATION_MS,
            easing: SWAP_EASING,
            fill: 'forwards',
          },
        ),
      );
    }

    if (cleanupTimerRef.current) clearTimeout(cleanupTimerRef.current);
    cleanupTimerRef.current = setTimeout(() => {
      setState(prev => (prev.id === state.id ? { ...prev, prev: null } : prev));
    }, SWAP_DURATION_MS + 20);

    return () => {
      running.forEach(anim => anim.cancel());
    };
  }, [state.id, state.prev]);

  useEffect(() => {
    return () => {
      if (cleanupTimerRef.current) clearTimeout(cleanupTimerRef.current);
    };
  }, []);

  return (
    <span
      className={`inline-grid justify-items-center overflow-hidden align-middle py-[0.2em] -my-[0.2em] ${className}`}
    >
      {reserveLabels?.map((label, idx) => (
        <span
          key={`sizer-${idx}`}
          aria-hidden="true"
          className="col-start-1 row-start-1 invisible pointer-events-none select-none whitespace-nowrap"
        >
          {label}
        </span>
      ))}
      {state.prev !== null && (
        <span
          key={`exit-${state.id}`}
          ref={exitRef}
          aria-hidden="true"
          className="col-start-1 row-start-1 whitespace-nowrap will-change-[transform,opacity,filter]"
        >
          {state.prev}
        </span>
      )}
      <span
        key={`enter-${state.id}`}
        ref={enterRef}
        className="col-start-1 row-start-1 whitespace-nowrap will-change-[transform,opacity,filter]"
      >
        {state.current}
      </span>
    </span>
  );
};
