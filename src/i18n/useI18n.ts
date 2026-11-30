import { useContext } from 'react';
import { I18nContext, type I18nContextValue } from './I18nContext';

export type UseI18nResult = I18nContextValue;

export function useI18n(): UseI18nResult {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}
