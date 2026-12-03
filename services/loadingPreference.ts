import { useEffect, useState } from 'react';

export type LoadingAnimationType =
  | 'three-dots'
  | 'bouncing-dots'
  | 'pulse-dots'
  | 'square-grid'
  | 'ring-spinner'
  | 'arc-spinner'
  | 'radial-rays'
  | 'sunburst-spinner'
  | 'pac-man'
  | 'chasing-dots'
  | 'wave'
  | 'equalizer'
  | 'bar-loader'
  | 'orbiting-dots'
  | 'orbital-spinner';

export interface LoadingAnimationOption {
  id: LoadingAnimationType;
  name: string;
}

export const LOADING_ANIMATION_OPTIONS: LoadingAnimationOption[] = [
  { id: 'three-dots', name: 'Three Dots' },
  { id: 'bouncing-dots', name: 'Bouncing Dots' },
  { id: 'pulse-dots', name: 'Pulse Dots' },
  { id: 'square-grid', name: 'Square Grid' },
  { id: 'ring-spinner', name: 'Ring Spinner' },
  { id: 'arc-spinner', name: 'Arc Spinner' },
  { id: 'radial-rays', name: 'Radial Rays' },
  { id: 'sunburst-spinner', name: 'Sunburst Spinner' },
  { id: 'pac-man', name: 'Pac-Man' },
  { id: 'chasing-dots', name: 'Chasing Dots Loader' },
  { id: 'wave', name: 'Wave' },
  { id: 'equalizer', name: 'Equalizer' },
  { id: 'bar-loader', name: 'Bar Loader' },
  { id: 'orbiting-dots', name: 'Orbiting Dots' },
  { id: 'orbital-spinner', name: 'Orbital Spinner' },
];

const STORAGE_KEY = 'idClinic_loadingAnimation';
const CHANGE_EVENT = 'idClinic:loading-animation-change';
const DEFAULT_LOADING_ANIMATION: LoadingAnimationType = 'square-grid';

const VALID_IDS = new Set<string>(LOADING_ANIMATION_OPTIONS.map((o) => o.id));

export const getLoadingAnimationPreference = (): LoadingAnimationType => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && VALID_IDS.has(saved)) {
      return saved as LoadingAnimationType;
    }
  } catch {
    // Ignore storage access failures
  }
  return DEFAULT_LOADING_ANIMATION;
};

export const setLoadingAnimationPreference = (type: LoadingAnimationType): void => {
  try {
    localStorage.setItem(STORAGE_KEY, type);
  } catch {
    // Ignore storage access failures
  }
  window.dispatchEvent(new CustomEvent<LoadingAnimationType>(CHANGE_EVENT, { detail: type }));
};

export const useLoadingAnimationPreference = (): [
  LoadingAnimationType,
  (next: LoadingAnimationType) => void
] => {
  const [selected, setSelected] = useState<LoadingAnimationType>(() =>
    getLoadingAnimationPreference()
  );

  useEffect(() => {
    const handleCustomEvent = (e: Event) => {
      const detail = (e as CustomEvent<LoadingAnimationType>).detail;
      if (detail && VALID_IDS.has(detail)) {
        setSelected(detail);
      }
    };
    const handleStorageEvent = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setSelected(getLoadingAnimationPreference());
      }
    };
    window.addEventListener(CHANGE_EVENT, handleCustomEvent);
    window.addEventListener('storage', handleStorageEvent);
    return () => {
      window.removeEventListener(CHANGE_EVENT, handleCustomEvent);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, []);

  const update = (next: LoadingAnimationType) => {
    setSelected(next);
    setLoadingAnimationPreference(next);
  };

  return [selected, update];
};
