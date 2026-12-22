import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Eraser, EyeOff, Lock, LockOpen, Moon, ShieldCheck, Sun, Workflow } from 'lucide-react';
import { isNativeAndroidApp, toggleNativeSecureScreen } from '../lib/android-bridge.js';

const NAV_ITEMS: Array<{ to: string; label: string; icon?: ReactNode }> = [
  { to: '/', label: 'All Tools' },
  { to: '/tools/protect-pdf', label: 'Lock PDF', icon: <Lock className="h-3.5 w-3.5" /> },
  { to: '/tools/unlock-pdf', label: 'Unlock PDF', icon: <LockOpen className="h-3.5 w-3.5" /> },
  { to: '/tools/workflows', label: 'Workflows', icon: <Workflow className="h-3.5 w-3.5" /> },
  { to: '/privacy', label: 'Security Proof' },
];

interface LayoutProps {
  darkMode: boolean;
  onToggleDark: () => void;
  children: ReactNode;
}

export function Layout({ darkMode, onToggleDark, children }: LayoutProps) {
  const location = useLocation();
  const isIsolated = typeof window !== 'undefined' && window.crossOriginIsolated;
  const onAndroid = isNativeAndroidApp();
  const [secureScreen, setSecureScreen] = useState(false);

  const handleToggleSecureScreen = async () => {
    const next = !secureScreen;
    const applied = await toggleNativeSecureScreen(next);
    setSecureScreen(applied);
  };

  const navLinkClass = (path: string) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
      location.pathname === path
        ? 'bg-rose-600 text-white shadow-sm'
        : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 font-extrabold text-white shadow-sm">
                PDF
              </span>
              <div>
                <span className="text-lg font-bold tracking-tight">ZeroTracePDF</span>
                <span className="ml-2 hidden rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 sm:inline-block dark:text-emerald-400">
                  Zero-DB • Free
                </span>
              </div>
            </Link>

            <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={navLinkClass(item.to)}
                  aria-current={location.pathname === item.to ? 'page' : undefined}
                >
                  {item.icon}
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/privacy"
              title="All files stay in volatile memory — zero uploads, zero database"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>100% Local</span>
              <span className="hidden text-emerald-600/80 sm:inline dark:text-emerald-400/80">
                • {isIsolated ? 'WASM Isolated' : 'Offline Ready'}
              </span>
            </Link>

            {onAndroid && (
              <button
                type="button"
                onClick={() => void handleToggleSecureScreen()}
                title="Toggle Android FLAG_SECURE screen-capture & screenshot blocking"
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  secureScreen
                    ? 'border-emerald-500 bg-emerald-600 text-white'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>{secureScreen ? 'Screen Protected' : 'Screen Guard'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => window.location.reload()}
              title="Reload app to flush all active JavaScript & WebAssembly memory"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-rose-950/40"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Wipe RAM</span>
            </button>

            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <nav
          className="flex gap-1 overflow-x-auto border-t border-slate-200/80 px-4 py-2 md:hidden dark:border-slate-800"
          aria-label="Main navigation (mobile)"
        >
          {NAV_ITEMS.map((item) => (
            <Link key={item.to} to={item.to} className={`${navLinkClass(item.to)} shrink-0`}>
              {item.icon}
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>

      <footer className="border-t border-slate-200 bg-white/60 py-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6">
          <p>
            <strong>ZeroTracePDF</strong> — Free, zero-database client-side PDF &amp; Android suite.
            Files never leave your device.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/privacy" className="hover:text-slate-900 dark:hover:text-slate-200">
              Security &amp; Privacy
            </Link>
            <a
              href="https://github.com/itz-masood-ahmad/ZeroTracePDF"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              GitHub Repo
            </a>
            <a
              href="https://github.com/itz-masood-ahmad/ZeroTracePDF/issues/new/choose"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Issues &amp; Feedback
            </a>
            <a
              href="https://github.com/itz-masood-ahmad/ZeroTracePDF/releases"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Android APK
            </a>
            <a
              href="https://github.com/itz-masood-ahmad/ZeroTracePDF/pulls"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Pull Requests
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
