import { useThemeMode } from '../lib/theme';

/** Compact sun/moon toggle for headers — same control in landing, app shell and profile. */
export function ThemeToggle() {
  const { mode, toggle } = useThemeMode();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      title={mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg transition hover:bg-sand"
    >
      <span aria-hidden="true">{mode === 'dark' ? '☀️' : '🌙'}</span>
    </button>
  );
}
