import { createElement, createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors as lightColors, darkColors, fontFamily, fontSize, radius, shadows, spacing, layout } from '@petlife/design-tokens';

export { fontSize, radius, spacing, layout };

export const fonts = {
  w600: fontFamily.native.semibold,
  w700: fontFamily.native.bold,
  w800: fontFamily.native.extrabold,
  w900: fontFamily.native.black,
} as const;

export const shadow = {
  card: shadows.card.native,
  raised: shadows.raised.native,
  coral: shadows.coral.native,
} as const;

/**
 * Reactive theming (D-theme): style VALUES are frozen at StyleSheet.create time, so static
 * imports can never follow a theme change. Instead, `colors` is a proxy resolving the active
 * palette at ACCESS time — which happens during render — and `themedStyles` lazily builds the
 * stylesheet per mode (at most two builds, cached forever). Existing inline `colors.x` usage
 * needs zero changes; module-level stylesheets only need wrapping in themedStyles().
 */
export type Palette = typeof lightColors;
type ThemeMode = 'light' | 'dark';

const darkPalette: Palette = { ...lightColors, ...darkColors } as Palette;
let activeMode: ThemeMode = 'light';

export function getActivePalette(): Palette {
  return activeMode === 'dark' ? darkPalette : lightColors;
}

export const colors = new Proxy({} as Palette, {
  get: (_, key) => (getActivePalette() as Record<string, string>)[key as string],
});

export function themedStyles<T extends object>(factory: (palette: Palette) => T): T {
  const cache: Partial<Record<ThemeMode, T>> = {};
  return new Proxy({} as T, {
    get: (_, key) => {
      if (!cache[activeMode]) cache[activeMode] = factory(getActivePalette());
      return (cache[activeMode] as Record<string | symbol, unknown>)[key];
    },
  });
}

const STORAGE_KEY = 'petlife-theme';
const ThemeContext = createContext<{ mode: ThemeMode; toggle: () => void }>({ mode: 'light', toggle: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>('light');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (stored === 'light' || stored === 'dark') setMode(stored);
      else if (system) setMode(system);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mutated during the provider render so every child render pass already resolves the new palette.
  activeMode = mode;

  const toggle = () => {
    const next = mode === 'dark' ? 'light' : 'dark';
    setMode(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  };

  return createElement(ThemeContext.Provider, { value: { mode, toggle } }, children);
}

export function useThemeMode() {
  return useContext(ThemeContext);
}
