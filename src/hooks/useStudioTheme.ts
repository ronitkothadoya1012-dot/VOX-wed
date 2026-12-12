import { useCallback, useEffect, useState } from 'react';
import {
  loadThemePreference,
  saveThemePreference,
  type ThemePreference,
} from '../lib/storage';

function resolveIsDark(pref: ThemePreference): boolean {
  if (pref === 'dark') return true;
  if (pref === 'light') return false;
  if (typeof window === 'undefined') return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function useStudioTheme() {
  const [preference, setPreferenceState] = useState<ThemePreference>(() =>
    loadThemePreference()
  );
  const [isDark, setIsDark] = useState<boolean>(() =>
    resolveIsDark(loadThemePreference())
  );

  const applyTheme = useCallback((pref: ThemePreference) => {
    const dark = resolveIsDark(pref);
    setIsDark(dark);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', dark);
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute('content', dark ? '#13161C' : '#F6F7FB');
      }
    }
  }, []);

  useEffect(() => {
    applyTheme(preference);
    if (preference !== 'system' || typeof window === 'undefined') return;

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyTheme('system');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [preference, applyTheme]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    saveThemePreference(next);
  }, []);

  const toggleLightDark = useCallback(() => {
    const next: ThemePreference = isDark ? 'light' : 'dark';
    setPreference(next);
  }, [isDark, setPreference]);

  return {
    preference,
    isDark,
    setPreference,
    toggleLightDark,
  };
}
