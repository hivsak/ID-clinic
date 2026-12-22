import React, { useId, useLayoutEffect, useRef, useState } from 'react';

export interface GooeyRadioOption {
  value: string;
  label: React.ReactNode;
  content?: React.ReactNode;
}

interface GooeyRadioGroupProps {
  legend: React.ReactNode;
  options: GooeyRadioOption[];
  value: string;
  onValueChange: (value: string) => void;
  name?: string;
  disabled?: boolean;
  className?: string;
  legendClassName?: string;
}

const BLOB_COUNT = 8;
const DOT_SIZE = 8; // px — matches inner dot of a 14px (h-3.5 w-3.5) radio button

export const GooeyRadioGroup: React.FC<GooeyRadioGroupProps> = ({
  legend,
  options,
  value,
  onValueChange,
  name,
  disabled = false,
  className = '',
  legendClassName = 'mb-2 p-0 text-xs font-semibold text-slate-800',
}) => {
  const autoId = useId();
  const filterId = `goo-radio-filter-${autoId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const groupName = name ?? `goo-radio-${autoId}`;
  const optionKeys = options.map(o => o.value).join('\u0000');

  const containerRef = useRef<HTMLDivElement>(null);
  const ringRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const blobRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const animationsRef = useRef<Animation[]>([]);
  const lastCenterRef = useRef<{ x: number; y: number } | null>(null);
  const prevValueRef = useRef<string>(value);
  const pendingFromRef = useRef<{ x: number; y: number } | null>(null);
  const valueRef = useRef<string>(value);
  const optionsRef = useRef<GooeyRadioOption[]>(options);
  valueRef.current = value;
  optionsRef.current = options;

  const [isKeyboardNav, setIsKeyboardNav] = useState(false);

  const measureRingCenter = (optionIndex: number): { x: number; y: number } | null => {
    const container = containerRef.current;
    const ring = ringRefs.current[optionIndex];
    if (!container || !ring) return null;
    const containerRect = container.getBoundingClientRect();
    const ringRect = ring.getBoundingClientRect();
    return {
      x: ringRect.left - containerRect.left + ringRect.width / 2,
      y: ringRect.top - containerRect.top + ringRect.height / 2,
    };
  };

  const applyStaticPosition = (center: { x: number; y: number }) => {
    const tx = center.x - DOT_SIZE / 2;
    const ty = center.y - DOT_SIZE / 2;
    blobRefs.current.forEach(blob => {
      if (!blob) return;
      blob.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(1)`;
    });
    lastCenterRef.current = center;
  };

  const cancelRunningAnimations = () => {
    animationsRef.current.forEach(anim => anim.cancel());
    animationsRef.current = [];
  };

  useLayoutEffect(() => {
    const activeIndex = optionsRef.current.findIndex(opt => opt.value === value);
    if (activeIndex < 0) return;

    const targetCenter = measureRingCenter(activeIndex);
    if (!targetCenter) return;

    const valueChanged = prevValueRef.current !== value;
    const fromCenter = pendingFromRef.current ?? lastCenterRef.current;
    prevValueRef.current = value;
    pendingFromRef.current = null;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!valueChanged || !fromCenter || prefersReducedMotion) {
      cancelRunningAnimations();
      applyStaticPosition(targetCenter);
      return;
    }

    const dx = targetCenter.x - fromCenter.x;
    const dy = targetCenter.y - fromCenter.y;
    const distance = Math.hypot(dx, dy);

    if (distance < 1) {
      cancelRunningAnimations();
      applyStaticPosition(targetCenter);
      return;
    }

    cancelRunningAnimations();

    const startX = fromCenter.x - DOT_SIZE / 2;
    const startY = fromCenter.y - DOT_SIZE / 2;
    const endX = targetCenter.x - DOT_SIZE / 2;
    const endY = targetCenter.y - DOT_SIZE / 2;

    // Set final rest transform before starting WAAPI animations so finished blobs stay put.
    applyStaticPosition(targetCenter);

    const newAnimations: Animation[] = [];

    blobRefs.current.forEach((blob, i) => {
      if (!blob || typeof blob.animate !== 'function') return;

      const isHead = i === 0;
      const isTail = i === BLOB_COUNT - 1;

      const delay = isTail ? 135 : i * 20;
      const duration = isHead ? 280 : isTail ? 195 : Math.max(205, 270 - i * 10);
      const midScale = isHead ? 0.92 : isTail ? 0.6 : Math.max(0.68, 0.9 - i * 0.04);
      const easing = isHead
        ? 'cubic-bezier(0.22, 0.61, 0.36, 1)'
        : isTail
        ? 'cubic-bezier(0.55, 0.05, 0.35, 1)'
        : 'cubic-bezier(0.42, 0, 0.2, 1)';

      const keyframes: Keyframe[] = isHead
        ? [
            {
              transform: `translate3d(${startX}px, ${startY}px, 0) scale(1)`,
              offset: 0,
            },
            {
              transform: `translate3d(${startX + dx * 0.52}px, ${startY + dy * 0.52}px, 0) scale(${midScale})`,
              offset: 0.45,
            },
            {
              transform: `translate3d(${endX}px, ${endY}px, 0) scale(1.06)`,
              offset: 0.84,
            },
            {
              transform: `translate3d(${endX}px, ${endY}px, 0) scale(1)`,
              offset: 1,
            },
          ]
        : [
            {
              transform: `translate3d(${startX}px, ${startY}px, 0) scale(1)`,
              offset: 0,
            },
            {
              transform: `translate3d(${startX + dx * 0.45}px, ${startY + dy * 0.45}px, 0) scale(${midScale})`,
              offset: 0.45,
            },
            {
              transform: `translate3d(${endX}px, ${endY}px, 0) scale(1)`,
              offset: 1,
            },
          ];

      const anim = blob.animate(keyframes, {
        duration,
        delay,
        easing,
        fill: 'backwards',
      });
      newAnimations.push(anim);
    });

    animationsRef.current = newAnimations;
  }, [value, optionKeys]);

  // Keep dot aligned when container/options resize or shift (e.g., validation text changes).
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      const hasRunning = animationsRef.current.some(anim => anim.playState === 'running');
      if (hasRunning) return;
      const activeIndex = optionsRef.current.findIndex(opt => opt.value === valueRef.current);
      if (activeIndex < 0) return;
      const center = measureRingCenter(activeIndex);
      if (center) applyStaticPosition(center);
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    return () => cancelRunningAnimations();
  }, []);

  const activeIndex = options.findIndex(opt => opt.value === value);

  const handleSelect = (nextValue: string) => {
    if (disabled || nextValue === value) return;
    // Capture the departing dot's exact position before React expands/collapses option content.
    const currentIndex = options.findIndex(opt => opt.value === value);
    if (currentIndex >= 0) {
      pendingFromRef.current = measureRingCenter(currentIndex);
    }
    onValueChange(nextValue);
  };

  const getTransitionDelay = (isChecked: boolean) => {
    if (isKeyboardNav) return '0ms';
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return '0ms';
    }
    return isChecked ? '210ms' : '90ms';
  };

  return (
    <fieldset
      className={`m-0 min-w-0 border-0 p-0 ${className}`}
      disabled={disabled}
      onKeyDown={e => {
        if (
          e.key === 'Tab' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === ' '
        ) {
          setIsKeyboardNav(true);
        }
      }}
      onPointerDown={() => setIsKeyboardNav(false)}
    >
      <legend className={legendClassName}>{legend}</legend>

      <div ref={containerRef} className="relative flex flex-col gap-2">
        {/* SVG metaball ("goo") filter — threshold 9/18 = 0.5 preserves exact dot diameter */}
        <svg
          className="pointer-events-none absolute h-0 w-0 overflow-hidden"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <filter
              id={filterId}
              x="-100%"
              y="-50%"
              width="300%"
              height="200%"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur in="SourceGraphic" stdDeviation="1.6" result="blur" />
              <feColorMatrix
                in="blur"
                type="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -9"
                result="goo"
              />
              <feComposite in="SourceGraphic" in2="goo" operator="atop" />
            </filter>
          </defs>
        </svg>

        {/* Liquid pouring dot overlay — stays emerald-600 to match original radio accent */}
        <span
          className={`pointer-events-none absolute -left-2 top-0 bottom-0 z-[1] w-8 transition-opacity duration-150 ${
            activeIndex < 0 ? 'opacity-0' : disabled ? 'opacity-50' : 'opacity-100'
          }`}
          style={{ filter: `url(#${filterId})` }}
          aria-hidden="true"
        >
          {Array.from({ length: BLOB_COUNT }, (_, blobIdx) => (
            <span
              key={blobIdx}
              ref={el => {
                blobRefs.current[blobIdx] = el;
              }}
              className="absolute left-2 top-0 h-2 w-2 rounded-full bg-emerald-600 will-change-transform"
              style={{
                transform: 'translate3d(3px, 5px, 0) scale(1)',
              }}
            />
          ))}
        </span>

        {options.map((option, optionIndex) => {
          const isChecked = option.value === value;
          const delay = getTransitionDelay(isChecked);
          return (
            <div key={option.value} className="space-y-1.5">
              <label
                className={`group relative flex items-start gap-2 text-xs select-none ${
                  disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
                } ${
                  isChecked
                    ? 'font-semibold text-emerald-900'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
                style={{
                  transitionProperty: 'color',
                  transitionDuration: '140ms',
                  transitionTimingFunction: 'ease',
                  transitionDelay: delay,
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                <span className="relative mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                  <input
                    type="radio"
                    name={groupName}
                    value={option.value}
                    checked={isChecked}
                    onChange={() => handleSelect(option.value)}
                    disabled={disabled}
                    className="peer sr-only"
                  />
                  <span
                    ref={el => {
                      ringRefs.current[optionIndex] = el;
                    }}
                    aria-hidden="true"
                    className={`block h-3.5 w-3.5 rounded-full border-[1.5px] bg-white transition-colors duration-150 ease-out peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500/40 peer-focus-visible:ring-offset-1 ${
                      isChecked
                        ? 'border-emerald-600'
                        : 'border-slate-300 group-hover:border-emerald-400'
                    }`}
                    style={{ transitionDelay: delay }}
                  />
                </span>
                <span>{option.label}</span>
              </label>

              {option.content}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
};
