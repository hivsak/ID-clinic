import React, { useEffect, useState } from 'react';

interface NeuTickBarProps {
  percentage: number;
  variant?: 'needle' | 'knob';
  fillGradient?: string;
  delayMs?: number;
  onDarkGreen?: boolean;
}

export const NeuTickBar: React.FC<NeuTickBarProps> = ({
  percentage,
  variant = 'needle',
  fillGradient = 'linear-gradient(90deg, #10b981 0%, #059669 100%)',
  delayMs = 200,
  onDarkGreen = false,
}) => {
  const clampedTarget = Math.max(0, Math.min(100, Number.isFinite(percentage) ? percentage : 0));
  const [animatedPct, setAnimatedPct] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAnimatedPct(clampedTarget);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [clampedTarget]);

  const markerLeft = `clamp(8px, ${animatedPct}%, calc(100% - 8px))`;

  return (
    <div className={`relative w-full ${variant === 'needle' ? 'pb-2.5' : ''}`}>
      {/* Outer raised neumorphic pill bezel */}
      <div
        className={`relative w-full h-[22px] p-[3.5px] rounded-full ${
          onDarkGreen ? 'neu-bar-shell-dark-green' : 'neu-bar-shell'
        }`}
      >
        {/* Inner recessed channel with vertical tick marks */}
        <div
          className={`relative w-full h-full rounded-full overflow-hidden ${
            onDarkGreen ? 'neu-bar-track-dark-green' : 'neu-bar-track'
          }`}
        >
          {/* Unfilled track tick marks */}
          <div
            aria-hidden="true"
            className="neu-bar-ticks-track absolute inset-y-[3px] left-[6px] right-[6px] pointer-events-none"
          />

          {/* Green filled progress bar with aligned light tick marks */}
          <div
            className="absolute inset-y-0 left-0 overflow-hidden transition-[width] duration-1000 ease-out"
            style={{
              width: `${animatedPct}%`,
              transitionDelay: `${delayMs}ms`,
              background: fillGradient,
              boxShadow:
                'inset 0 1px 1px rgba(255, 255, 255, 0.32), inset 0 -1px 2px rgba(6, 78, 59, 0.24)',
            }}
          >
            <div
              aria-hidden="true"
              className="neu-bar-ticks-fill absolute inset-y-[3px] left-[6px] w-[1200px] pointer-events-none"
            />
          </div>
        </div>

        {/* Indicator Marker Overlay (Needle + Bottom Tab OR Raised Circular Knob) */}
        <div className="pointer-events-none absolute top-[3.5px] bottom-[3.5px] left-[3.5px] right-[3.5px]">
          {variant === 'needle' ? (
            <div
              className="absolute top-0 bottom-0 -translate-x-1/2 transition-[left] duration-1000 ease-out"
              style={{
                left: markerLeft,
                transitionDelay: `${delayMs}ms`,
              }}
            >
              {/* Protruding bottom neumorphic tab */}
              <div className="neu-bar-tab absolute left-1/2 -translate-x-1/2 top-[calc(100%+1px)] w-[13px] h-[11px] rounded-b-full" />
              {/* Vertical dark indicator needle */}
              <div className="neu-bar-needle absolute left-1/2 -translate-x-1/2 top-0 h-[calc(100%+9px)] w-[1.5px] rounded-full z-10" />
            </div>
          ) : (
            <div
              className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[15px] h-[15px] rounded-full transition-[left] duration-1000 ease-out ${
                onDarkGreen ? 'neu-bar-knob-dark-green' : 'neu-bar-knob'
              }`}
              style={{
                left: markerLeft,
                transitionDelay: `${delayMs}ms`,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
