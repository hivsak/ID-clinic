import React from 'react';
import {
  LoadingAnimationType,
  useLoadingAnimationPreference,
} from '../services/loadingPreference';

export type LoaderSize = 'xs' | 'sm' | 'md' | 'lg';

interface SquareGridLoaderProps {
  size?: LoaderSize;
  className?: string;
  label?: string;
  variant?: LoadingAnimationType;
}

const GRID_SIZE_CLASSES: Record<LoaderSize, { container: string; cell: string }> = {
  xs: { container: 'gap-[2px]', cell: 'w-[3px] h-[3px] rounded-full' },
  sm: { container: 'gap-[2.5px]', cell: 'w-[4px] h-[4px] rounded-full' },
  md: { container: 'gap-[3.5px]', cell: 'w-[5.5px] h-[5.5px] rounded-full' },
  lg: { container: 'gap-[4.5px]', cell: 'w-[7px] h-[7px] rounded-full' },
};

const DOTS_3_SIZE_CLASSES: Record<LoaderSize, { container: string; dot: string }> = {
  xs: { container: 'gap-[2.5px] h-3.5 items-center', dot: 'w-[3.5px] h-[3.5px] rounded-full' },
  sm: { container: 'gap-[3.5px] h-4 items-center', dot: 'w-[5px] h-[5px] rounded-full' },
  md: { container: 'gap-[5px] h-7 items-center', dot: 'w-[7px] h-[7px] rounded-full' },
  lg: { container: 'gap-[6px] h-9 items-center', dot: 'w-[9px] h-[9px] rounded-full' },
};

const DOTS_5_SIZE_CLASSES: Record<LoaderSize, { container: string; dot: string }> = {
  xs: { container: 'gap-[2px] h-3.5 items-center', dot: 'w-[2.5px] h-[2.5px] rounded-full' },
  sm: { container: 'gap-[2.5px] h-4 items-center', dot: 'w-[3.5px] h-[3.5px] rounded-full' },
  md: { container: 'gap-[3.5px] h-7 items-center', dot: 'w-[5px] h-[5px] rounded-full' },
  lg: { container: 'gap-[4.5px] h-9 items-center', dot: 'w-[6.5px] h-[6.5px] rounded-full' },
};

const SVG_SQUARE_SIZE: Record<LoaderSize, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-7 h-7',
  lg: 'w-9 h-9',
};

const SVG_WIDE_SIZE: Record<LoaderSize, string> = {
  xs: 'w-8 h-3.5',
  sm: 'w-9 h-4',
  md: 'w-14 h-6',
  lg: 'w-[72px] h-8',
};

const BAR_TRACK_SIZE: Record<LoaderSize, string> = {
  xs: 'w-4 h-1',
  sm: 'w-5 h-1.5',
  md: 'w-9 h-2',
  lg: 'w-12 h-2.5',
};

const CELL_ANIM_CLASSES = [
  'sq-rand-0', 'sq-rand-1', 'sq-rand-2',
  'sq-rand-3', 'sq-rand-4', 'sq-rand-5',
  'sq-rand-6', 'sq-rand-7', 'sq-rand-8',
];

const RADIAL_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];
const SUNBURST_ANGLES = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
const ATOM_ORBIT_CW = 'M 2.2,12 A 9.8,4.1 0 0,1 21.8,12 A 9.8,4.1 0 0,1 2.2,12';
const ATOM_ORBIT_CCW = 'M 21.8,12 A 9.8,4.1 0 0,0 2.2,12 A 9.8,4.1 0 0,0 21.8,12';
const ATOM_SHELLS = [
  { angle: -30, path: ATOM_ORBIT_CW, dur: '1.55s', begins: ['0s', '-0.775s'] },
  { angle: 30, path: ATOM_ORBIT_CCW, dur: '1.85s', begins: ['-0.3s', '-1.225s'] },
  { angle: 90, path: ATOM_ORBIT_CW, dur: '2.15s', begins: ['-0.5s', '-1.575s'] },
];

export const SquareGridLoader: React.FC<SquareGridLoaderProps> = ({
  size = 'md',
  className = 'text-emerald-600',
  label = 'กำลังโหลด...',
  variant,
}) => {
  const [preferredVariant] = useLoadingAnimationPreference();
  const activeVariant = variant ?? preferredVariant;

  const renderVariant = () => {
    switch (activeVariant) {
      case 'three-dots': {
        const s = DOTS_3_SIZE_CLASSES[size];
        return (
          <span className={`inline-flex ${s.container}`}>
            <span className={`block bg-current ld-three-dot-0 ${s.dot}`} />
            <span className={`block bg-current ld-three-dot-1 ${s.dot}`} />
            <span className={`block bg-current ld-three-dot-2 ${s.dot}`} />
          </span>
        );
      }

      case 'bouncing-dots': {
        const s = DOTS_3_SIZE_CLASSES[size];
        return (
          <span className={`inline-flex ${s.container}`}>
            <span className={`block bg-current ld-bounce-dot-0 ${s.dot}`} />
            <span className={`block bg-current ld-bounce-dot-1 ${s.dot}`} />
            <span className={`block bg-current ld-bounce-dot-2 ${s.dot}`} />
          </span>
        );
      }

      case 'atom':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className={SVG_SQUARE_SIZE[size]}
            aria-hidden="true"
          >
            {ATOM_SHELLS.map((shell) => (
              <g key={shell.angle} transform={`rotate(${shell.angle} 12 12)`}>
                <path
                  d={ATOM_ORBIT_CW}
                  stroke="currentColor"
                  strokeWidth="1.05"
                  strokeOpacity="0.32"
                />
                {shell.begins.map((beginOffset, eIdx) => (
                  <circle
                    key={eIdx}
                    r={eIdx === 0 ? '1.35' : '1.15'}
                    fill="currentColor"
                    fillOpacity={eIdx === 0 ? '1' : '0.88'}
                  >
                    <animateMotion
                      dur={shell.dur}
                      begin={beginOffset}
                      repeatCount="indefinite"
                      path={shell.path}
                    />
                  </circle>
                ))}
              </g>
            ))}
            <circle
              cx="12"
              cy="12"
              r="3.1"
              fill="currentColor"
              fillOpacity="0.22"
              className="ld-atom-halo"
            />
            <circle
              cx="12"
              cy="12"
              r="1.95"
              fill="currentColor"
              className="ld-atom-core"
            />
            <circle
              cx="11.35"
              cy="11.35"
              r="0.55"
              fill="white"
              fillOpacity="0.65"
            />
          </svg>
        );

      case 'chasing-dots': {
        const s = DOTS_5_SIZE_CLASSES[size];
        return (
          <span className={`inline-flex ${s.container}`}>
            <span className={`block bg-current ld-chase-dot-0 ${s.dot}`} />
            <span className={`block bg-current ld-chase-dot-1 ${s.dot}`} />
            <span className={`block bg-current ld-chase-dot-2 ${s.dot}`} />
            <span className={`block bg-current ld-chase-dot-3 ${s.dot}`} />
            <span className={`block bg-current ld-chase-dot-4 ${s.dot}`} />
          </span>
        );
      }

      case 'ring-spinner':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className={`${SVG_SQUARE_SIZE[size]} ld-spin-smooth`}
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="12"
              r="9"
              stroke="currentColor"
              strokeOpacity="0.2"
              strokeWidth="2.8"
            />
            <path
              d="M12 3 A 9 9 0 0 1 21 12"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          </svg>
        );

      case 'arc-spinner':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className={`${SVG_SQUARE_SIZE[size]} ld-spin-smooth`}
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="12"
              r="9"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="40 20"
            />
          </svg>
        );

      case 'radial-rays':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className={SVG_SQUARE_SIZE[size]}
            aria-hidden="true"
          >
            {RADIAL_ANGLES.map((angle, idx) => (
              <rect
                key={angle}
                x="11"
                y="2"
                width="2"
                height="5.2"
                rx="1"
                fill="currentColor"
                transform={`rotate(${angle} 12 12)`}
                className={`ld-ray-${idx}`}
              />
            ))}
          </svg>
        );

      case 'sunburst-spinner':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className={`${SVG_SQUARE_SIZE[size]} ld-spin-slow`}
            aria-hidden="true"
          >
            {SUNBURST_ANGLES.map((angle, idx) => (
              <rect
                key={angle}
                x="11.25"
                y="2"
                width="1.5"
                height={idx % 2 === 0 ? '5.5' : '4'}
                rx="0.75"
                fill="currentColor"
                fillOpacity={idx % 2 === 0 ? '1' : '0.45'}
                transform={`rotate(${angle} 12 12)`}
              />
            ))}
          </svg>
        );

      case 'pac-man':
        return (
          <svg
            viewBox="0 0 54 24"
            fill="none"
            className={SVG_WIDE_SIZE[size]}
            aria-hidden="true"
          >
            <circle cx="34" cy="12" r="1.55" fill="currentColor" className="ld-pac-dot-0" />
            <circle cx="34" cy="12" r="1.55" fill="currentColor" className="ld-pac-dot-1" />
            <circle cx="34" cy="12" r="1.55" fill="currentColor" className="ld-pac-dot-2" />
            <circle cx="34" cy="12" r="1.55" fill="currentColor" className="ld-pac-dot-3" />
            <circle cx="34" cy="12" r="1.55" fill="currentColor" className="ld-pac-dot-4" />
            <circle cx="34" cy="12" r="1.55" fill="currentColor" className="ld-pac-dot-5" />
            <path
              d="M 12 12 L 21 12 A 9 9 0 0 0 3 12 Z"
              fill="currentColor"
              className="ld-pac-top"
            />
            <path
              d="M 12 12 L 21 12 A 9 9 0 0 1 3 12 Z"
              fill="currentColor"
              className="ld-pac-bot"
            />
          </svg>
        );

      case 'wave':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className={SVG_SQUARE_SIZE[size]}
            aria-hidden="true"
          >
            <rect x="2.5" y="4" width="2.4" height="16" rx="1.2" fill="currentColor" className="ld-wave-bar-0" />
            <rect x="6.7" y="4" width="2.4" height="16" rx="1.2" fill="currentColor" className="ld-wave-bar-1" />
            <rect x="10.9" y="4" width="2.4" height="16" rx="1.2" fill="currentColor" className="ld-wave-bar-2" />
            <rect x="15.1" y="4" width="2.4" height="16" rx="1.2" fill="currentColor" className="ld-wave-bar-3" />
            <rect x="19.3" y="4" width="2.4" height="16" rx="1.2" fill="currentColor" className="ld-wave-bar-4" />
          </svg>
        );

      case 'equalizer':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className={SVG_SQUARE_SIZE[size]}
            aria-hidden="true"
          >
            <rect x="3" y="3" width="3" height="18" rx="1.5" fill="currentColor" className="ld-eq-bar-0" />
            <rect x="8" y="3" width="3" height="18" rx="1.5" fill="currentColor" className="ld-eq-bar-1" />
            <rect x="13" y="3" width="3" height="18" rx="1.5" fill="currentColor" className="ld-eq-bar-2" />
            <rect x="18" y="3" width="3" height="18" rx="1.5" fill="currentColor" className="ld-eq-bar-3" />
          </svg>
        );

      case 'bar-loader':
        return (
          <span
            className={`relative inline-flex overflow-hidden rounded-full bg-current/20 ${BAR_TRACK_SIZE[size]}`}
            aria-hidden="true"
          >
            <span className="block h-full w-1/2 rounded-full bg-current ld-bar-slide" />
          </span>
        );

      case 'orbiting-dots':
        return (
          <span className={`relative inline-flex ${SVG_SQUARE_SIZE[size]}`} aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" className="w-full h-full">
              <circle
                cx="12"
                cy="12"
                r="8.5"
                stroke="currentColor"
                strokeOpacity="0.18"
                strokeWidth="2.2"
              />
            </svg>
            <svg viewBox="0 0 24 24" fill="none" className="absolute inset-0 w-full h-full ld-spin-smooth">
              <circle cx="12" cy="3.5" r="2.3" fill="currentColor" />
            </svg>
          </span>
        );

      case 'orbital-spinner':
        return (
          <span className={`relative inline-flex ${SVG_SQUARE_SIZE[size]}`} aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" className="absolute inset-0 w-full h-full ld-spin-smooth">
              <ellipse
                cx="12"
                cy="12"
                rx="9.5"
                ry="3.6"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeOpacity="0.85"
                transform="rotate(35 12 12)"
              />
            </svg>
            <svg viewBox="0 0 24 24" fill="none" className="absolute inset-0 w-full h-full ld-spin-rev">
              <ellipse
                cx="12"
                cy="12"
                rx="9.5"
                ry="3.6"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeOpacity="0.55"
                transform="rotate(-35 12 12)"
              />
            </svg>
            <svg viewBox="0 0 24 24" fill="none" className="absolute inset-0 w-full h-full">
              <circle cx="12" cy="12" r="1.7" fill="currentColor" />
            </svg>
          </span>
        );

      case 'square-grid':
      default: {
        const { container, cell } = GRID_SIZE_CLASSES[size];
        return (
          <span className={`grid grid-cols-3 grid-rows-3 leading-none ${container}`}>
            {CELL_ANIM_CLASSES.map((animClass, idx) => (
              <span
                key={idx}
                className={`block bg-current square-grid-cell ${cell} ${animClass}`}
              />
            ))}
          </span>
        );
      }
    }
  };

  return (
    <span
      role="status"
      aria-label={label}
      className={`inline-flex items-center justify-center shrink-0 leading-none ${className}`}
    >
      {renderVariant()}
    </span>
  );
};
