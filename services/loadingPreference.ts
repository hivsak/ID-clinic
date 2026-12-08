import { useEffect, useState } from 'react';
import { isDbConfigured, pool } from './db';

export type LoadingAnimationType =
  | 'three-dots'
  | 'bouncing-dots'
  | 'atom'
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
  { id: 'atom', name: 'Atom' },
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
const DB_SETTING_KEY = 'loading_animation';
const CHANGE_EVENT = 'idClinic:loading-animation-change';
const DEFAULT_LOADING_ANIMATION: LoadingAnimationType = 'square-grid';

const VALID_IDS = new Set<string>(LOADING_ANIMATION_OPTIONS.map((o) => o.id));

let localMutationVersion = 0;
let ensureTablePromise: Promise<void> | null = null;

const ensureAppSettingsTable = async (): Promise<void> => {
  if (!isDbConfigured) return;
  if (!ensureTablePromise) {
    ensureTablePromise = pool
      .query(`
        CREATE TABLE IF NOT EXISTS public.app_settings (
          setting_key VARCHAR(100) PRIMARY KEY,
          setting_value TEXT NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `)
      .then(() => undefined)
      .catch((err) => {
        ensureTablePromise = null;
        throw err;
      });
  }
  return ensureTablePromise;
};

const writeLocalCache = (type: LoadingAnimationType): void => {
  try {
    localStorage.setItem(STORAGE_KEY, type);
  } catch {
    // Ignore storage access failures
  }
  window.dispatchEvent(new CustomEvent<LoadingAnimationType>(CHANGE_EVENT, { detail: type }));
};

export const getLoadingAnimationPreference = (): LoadingAnimationType => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'pulse-dots') {
      return 'atom';
    }
    if (saved && VALID_IDS.has(saved)) {
      return saved as LoadingAnimationType;
    }
  } catch {
    // Ignore storage access failures
  }
  return DEFAULT_LOADING_ANIMATION;
};

export const setLoadingAnimationPreference = (type: LoadingAnimationType): void => {
  if (!VALID_IDS.has(type)) return;
  localMutationVersion += 1;
  writeLocalCache(type);
};

export const syncLoadingAnimationPreference = async (): Promise<LoadingAnimationType> => {
  const localCurrent = getLoadingAnimationPreference();
  if (!isDbConfigured) return localCurrent;

  const versionAtStart = localMutationVersion;
  try {
    await ensureAppSettingsTable();
    const res = await pool.query(
      'SELECT setting_value FROM public.app_settings WHERE setting_key = $1 LIMIT 1',
      [DB_SETTING_KEY]
    );

    if (localMutationVersion !== versionAtStart) {
      return getLoadingAnimationPreference();
    }

    const rawDbValue = res.rows[0]?.setting_value;
    const dbValue = rawDbValue === 'pulse-dots' ? 'atom' : rawDbValue;
    if (typeof dbValue === 'string' && VALID_IDS.has(dbValue)) {
      const validated = dbValue as LoadingAnimationType;
      if (validated !== localCurrent) {
        writeLocalCache(validated);
      }
      return validated;
    }
  } catch (err) {
    console.warn('Could not sync loading animation preference from database:', err);
  }
  return localCurrent;
};

export const saveLoadingAnimationPreference = async (
  type: LoadingAnimationType
): Promise<boolean> => {
  if (!VALID_IDS.has(type)) return false;
  setLoadingAnimationPreference(type);

  if (!isDbConfigured) return false;

  try {
    await ensureAppSettingsTable();
    await pool.query(
      `INSERT INTO public.app_settings (setting_key, setting_value, updated_at)
       VALUES ($1, $2, CURRENT_TIMESTAMP)
       ON CONFLICT (setting_key)
       DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = CURRENT_TIMESTAMP`,
      [DB_SETTING_KEY, type]
    );
    return true;
  } catch (err) {
    console.error('Failed to save loading animation preference to database:', err);
    return false;
  }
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
    if (!VALID_IDS.has(next)) return;
    setSelected(next);
    void saveLoadingAnimationPreference(next);
  };

  return [selected, update];
};
