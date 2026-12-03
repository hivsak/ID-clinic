import { useEffect, useState } from 'react';
import { isDbConfigured, pool } from './db';

export type UiThemeType = 'original' | 'neumorphism' | 'glassmorphism';

export interface UiThemeOption {
  id: UiThemeType;
  name: string;
  subtitle: string;
}

export const UI_THEME_OPTIONS: UiThemeOption[] = [
  {
    id: 'original',
    name: 'Original UI',
    subtitle: 'รูปแบบมาตรฐานดั้งเดิม (เรียบง่าย สะอาดตา)',
  },
  {
    id: 'neumorphism',
    name: 'Neumorphism UI',
    subtitle: 'การ์ดและปุ่มแบบนูน-ยุบมีมิติ (คงสีเขียวเดิม)',
  },
  {
    id: 'glassmorphism',
    name: 'Glassmorphism UI',
    subtitle: 'กระจกโปร่งแสง ไล่เฉดฟ้าอมเขียว-ขาวนวล แบบ Hospital OS',
  },
];

const STORAGE_KEY = 'idClinic_uiTheme';
const DB_SETTING_KEY = 'ui_theme';
const CHANGE_EVENT = 'idClinic:ui-theme-change';
const DEFAULT_UI_THEME: UiThemeType = 'original';

const VALID_IDS = new Set<string>(UI_THEME_OPTIONS.map((o) => o.id));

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

export const applyUiThemeToDocument = (theme: UiThemeType): void => {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('ui-neumorphism', theme === 'neumorphism');
  document.documentElement.classList.toggle('ui-glassmorphism', theme === 'glassmorphism');
};

const writeLocalCache = (theme: UiThemeType): void => {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Ignore storage access failures
  }
  applyUiThemeToDocument(theme);
  window.dispatchEvent(new CustomEvent<UiThemeType>(CHANGE_EVENT, { detail: theme }));
};

export const getUiThemePreference = (): UiThemeType => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && VALID_IDS.has(saved)) {
      return saved as UiThemeType;
    }
  } catch {
    // Ignore storage access failures
  }
  return DEFAULT_UI_THEME;
};

export const setUiThemePreference = (theme: UiThemeType): void => {
  if (!VALID_IDS.has(theme)) return;
  localMutationVersion += 1;
  writeLocalCache(theme);
};

export const syncUiThemePreference = async (): Promise<UiThemeType> => {
  const localCurrent = getUiThemePreference();
  applyUiThemeToDocument(localCurrent);
  if (!isDbConfigured) return localCurrent;

  const versionAtStart = localMutationVersion;
  try {
    await ensureAppSettingsTable();
    const res = await pool.query(
      'SELECT setting_value FROM public.app_settings WHERE setting_key = $1 LIMIT 1',
      [DB_SETTING_KEY]
    );

    if (localMutationVersion !== versionAtStart) {
      return getUiThemePreference();
    }

    const dbValue = res.rows[0]?.setting_value;
    if (typeof dbValue === 'string' && VALID_IDS.has(dbValue)) {
      const validated = dbValue as UiThemeType;
      if (validated !== localCurrent) {
        writeLocalCache(validated);
      }
      return validated;
    }
  } catch (err) {
    console.warn('Could not sync UI theme preference from database:', err);
  }
  return localCurrent;
};

export const saveUiThemePreference = async (theme: UiThemeType): Promise<boolean> => {
  if (!VALID_IDS.has(theme)) return false;
  setUiThemePreference(theme);

  if (!isDbConfigured) return false;

  try {
    await ensureAppSettingsTable();
    await pool.query(
      `INSERT INTO public.app_settings (setting_key, setting_value, updated_at)
       VALUES ($1, $2, CURRENT_TIMESTAMP)
       ON CONFLICT (setting_key)
       DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = CURRENT_TIMESTAMP`,
      [DB_SETTING_KEY, theme]
    );
    return true;
  } catch (err) {
    console.error('Failed to save UI theme preference to database:', err);
    return false;
  }
};

export const useUiThemePreference = (): [UiThemeType, (next: UiThemeType) => void] => {
  const [selected, setSelected] = useState<UiThemeType>(() => getUiThemePreference());

  useEffect(() => {
    applyUiThemeToDocument(selected);

    const handleCustomEvent = (e: Event) => {
      const detail = (e as CustomEvent<UiThemeType>).detail;
      if (detail && VALID_IDS.has(detail)) {
        setSelected(detail);
        applyUiThemeToDocument(detail);
      }
    };
    const handleStorageEvent = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        const next = getUiThemePreference();
        setSelected(next);
        applyUiThemeToDocument(next);
      }
    };
    window.addEventListener(CHANGE_EVENT, handleCustomEvent);
    window.addEventListener('storage', handleStorageEvent);
    return () => {
      window.removeEventListener(CHANGE_EVENT, handleCustomEvent);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, []);

  const update = (next: UiThemeType) => {
    if (!VALID_IDS.has(next)) return;
    setSelected(next);
    void saveUiThemePreference(next);
  };

  return [selected, update];
};
