import { lazy, Suspense, useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout.js';
import { syncNativeSystemBars } from './lib/android-bridge.js';

const HomePage = lazy(() => import('./pages/HomePage.js').then((m) => ({ default: m.HomePage })));
const PrivacyPage = lazy(() =>
  import('./pages/PrivacyPage.js').then((m) => ({ default: m.PrivacyPage })),
);
const ToolPage = lazy(() => import('./pages/ToolPage.js').then((m) => ({ default: m.ToolPage })));

const THEME_KEY = 'zerotracepdf-theme';

function readSavedTheme(): 'light' | 'dark' | null {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : null;
  } catch {
    return null;
  }
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);
  return null;
}

function PageLoader() {
  return (
    <div className="mx-auto max-w-4xl space-y-4 py-8" aria-busy="true" aria-label="Loading">
      <div className="h-24 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
      <div className="h-44 animate-pulse rounded-2xl bg-slate-200/50 dark:bg-slate-800/50" />
    </div>
  );
}

export function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = readSavedTheme();
    if (saved) return saved === 'dark';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    void syncNativeSystemBars(darkMode);
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon) {
      favicon.href = darkMode ? './app-icon-dark.svg' : './app-icon-light.svg';
    }
  }, [darkMode]);

  // Follow the OS theme until the user picks one.
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!media) return;
    const onChange = (e: MediaQueryListEvent) => {
      if (!readSavedTheme()) setDarkMode(e.matches);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const toggleDark = () => {
    setDarkMode((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(THEME_KEY, next ? 'dark' : 'light');
      } catch {
        // Storage unavailable (private mode): keep the in-memory choice.
      }
      return next;
    });
  };

  return (
    <HashRouter>
      <ScrollToTop />
      <Layout darkMode={darkMode} onToggleDark={toggleDark}>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/tools/:slug" element={<ToolPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Layout>
    </HashRouter>
  );
}
