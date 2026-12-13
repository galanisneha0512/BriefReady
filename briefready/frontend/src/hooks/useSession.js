import { useCallback, useEffect, useState } from 'react';

const SESSION_KEY = 'briefready_session_id';
const THEME_KEY = 'briefready_theme';
const REDUCE_GLASS_KEY = 'briefready_reduce_glass';

export function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getOrCreateSessionId() {
  try {
    const existing = localStorage.getItem(SESSION_KEY);
    if (existing && /^[0-9a-f-]{36}$/i.test(existing)) {
      return existing;
    }
    const fresh = generateUuid();
    localStorage.setItem(SESSION_KEY, fresh);
    return fresh;
  } catch {
    return generateUuid();
  }
}

function getInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function getInitialReduceGlass() {
  try {
    return localStorage.getItem(REDUCE_GLASS_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Manages the guest X-Session-Id UUID, light/dark theme, and glass transparency preference.
 */
export function useSession() {
  const [sessionId] = useState(() => getOrCreateSessionId());
  const [theme, setTheme] = useState(getInitialTheme);
  const [reduceGlass, setReduceGlass] = useState(getInitialReduceGlass);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-transparency', reduceGlass);
    try {
      localStorage.setItem(REDUCE_GLASS_KEY, String(reduceGlass));
    } catch {
      // ignore
    }
  }, [reduceGlass]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const toggleReduceGlass = useCallback(() => {
    setReduceGlass((prev) => !prev);
  }, []);

  return {
    sessionId,
    theme,
    setTheme,
    toggleTheme,
    reduceGlass,
    toggleReduceGlass,
  };
}
