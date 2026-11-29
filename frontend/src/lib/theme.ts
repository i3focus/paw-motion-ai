import { useCallback, useEffect, useState } from 'react';

/**
 * Theme switching is pure CSS: tokens.css redefines the semantic color variables under
 * [data-theme='dark'], and every Tailwind utility references those variables at runtime.
 * This module only flips the attribute on <html> and persists the choice.
 */
export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'petlife-theme';

function systemPreference(): ThemeMode {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function getInitialTheme(): ThemeMode {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === 'light' || stored === 'dark') return stored;
  return systemPreference();
}

export function applyTheme(mode: ThemeMode) {
  document.documentElement.dataset.theme = mode;
  document.documentElement.style.colorScheme = mode;
}

export function useThemeMode() {
  const [mode, setMode] = useState<ThemeMode>(getInitialTheme);

  useEffect(() => {
    applyTheme(mode);
    localStorage.setItem(STORAGE_KEY, mode);
  }, [mode]);

  const toggle = useCallback(() => setMode((m) => (m === 'dark' ? 'light' : 'dark')), []);
  return { mode, toggle, setMode };
}
