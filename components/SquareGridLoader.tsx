import React from 'react';

type LoaderSize = 'xs' | 'sm' | 'md' | 'lg';

interface SquareGridLoaderProps {
  size?: LoaderSize;
  className?: string;
  label?: string;
}

const SIZE_CLASSES: Record<LoaderSize, { container: string; cell: string }> = {
  xs: { container: 'w-4 h-4 gap-[2px]', cell: 'rounded-[1.5px]' },
  sm: { container: 'w-5 h-5 gap-[2px]', cell: 'rounded-[2px]' },
  md: { container: 'w-9 h-9 gap-[3px]', cell: 'rounded-[3px]' },
  lg: { container: 'w-11 h-11 gap-1', cell: 'rounded-[4px]' },
};

// Staggered diagonal wave delays across the 3x3 matrix (row + col)
const WAVE_DELAY_CLASSES = [
  'sq-wave-0', 'sq-wave-1', 'sq-wave-2',
  'sq-wave-1', 'sq-wave-2', 'sq-wave-3',
  'sq-wave-2', 'sq-wave-3', 'sq-wave-4',
];

export const SquareGridLoader: React.FC<SquareGridLoaderProps> = ({
  size = 'md',
  className = 'text-emerald-600',
  label = 'กำลังโหลด...',
}) => {
  const { container, cell } = SIZE_CLASSES[size];

  return (
    <span
      role="status"
      aria-label={label}
      className={`inline-grid grid-cols-3 grid-rows-3 shrink-0 ${container} ${className}`}
    >
      {WAVE_DELAY_CLASSES.map((delayClass, idx) => (
        <span
          key={idx}
          className={`block w-full h-full bg-current square-grid-cell ${cell} ${delayClass}`}
        />
      ))}
    </span>
  );
};
