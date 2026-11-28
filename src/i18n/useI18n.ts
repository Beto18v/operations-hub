import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  TRANSLATIONS,
  type Locale,
  type TranslationDictionary,
} from './translations';

function readStoredLocale(): Locale {
  if (typeof window === 'undefined') return DEFAULT_LOCALE;
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (raw === 'es' || raw === 'en') {
      return raw;
    }
  } catch {
    // Ignore storage access errors in restricted iframes
  }
  return DEFAULT_LOCALE;
}

export interface UseI18nResult {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: TranslationDictionary;
}

export function useI18n(): UseI18nResult {
  const [locale, setLocaleState] = useState<Locale>(() => readStoredLocale());

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota / privacy errors
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
      document.title = TRANSLATIONS[locale].meta.title;
    }
  }, [locale]);

  return {
    locale,
    setLocale,
    t: TRANSLATIONS[locale],
  };
}
