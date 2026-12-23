import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  CheckCircle2,
  Eraser,
  ExternalLink,
  EyeOff,
  LayoutGrid,
  Loader2,
  Lock,
  LockOpen,
  Moon,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Workflow,
  X,
} from 'lucide-react';
import {
  applyNativeLauncherIconNow,
  checkNativeForUpdates,
  getNativeAppVersion,
  getNativeLauncherIcon,
  isNativeAndroidApp,
  openNativeExternalUrl,
  setNativeLauncherIcon,
  toggleNativeSecureScreen,
  type AppUpdateCheckResult,
  type LauncherIconMode,
} from '../lib/android-bridge.js';
import { BrandLogo } from './BrandLogo.js';

const NAV_ITEMS: Array<{
  to: string;
  label: string;
  shortLabel: string;
  icon: ReactNode;
}> = [
  {
    to: '/',
    label: 'All Tools',
    shortLabel: 'Tools',
    icon: <LayoutGrid className="h-4 w-4 lg:h-3.5 lg:w-3.5" />,
  },
  {
    to: '/tools/protect-pdf',
    label: 'Lock PDF',
    shortLabel: 'Lock',
    icon: <Lock className="h-4 w-4 lg:h-3.5 lg:w-3.5" />,
  },
  {
    to: '/tools/unlock-pdf',
    label: 'Unlock PDF',
    shortLabel: 'Unlock',
    icon: <LockOpen className="h-4 w-4 lg:h-3.5 lg:w-3.5" />,
  },
  {
    to: '/tools/workflows',
    label: 'Workflows',
    shortLabel: 'Flows',
    icon: <Workflow className="h-4 w-4 lg:h-3.5 lg:w-3.5" />,
  },
  {
    to: '/privacy',
    label: 'Security Proof',
    shortLabel: 'Privacy',
    icon: <ShieldCheck className="h-4 w-4 lg:h-3.5 lg:w-3.5" />,
  },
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [launcherIcon, setLauncherIcon] = useState<LauncherIconMode>('auto');
  const [pendingIconRestart, setPendingIconRestart] = useState(false);
  const [iconNotice, setIconNotice] = useState<string | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateResult, setUpdateResult] = useState<AppUpdateCheckResult | null>(null);

  useEffect(() => {
    if (!onAndroid) return;
    void getNativeAppVersion()
      .then((info) => {
        if (info?.versionName) setAppVersion(info.versionName);
      })
      .catch(() => {});
    void getNativeLauncherIcon()
      .then((state) => {
        if (state) {
          setLauncherIcon(state.icon);
          setPendingIconRestart(state.pendingRestart);
        }
      })
      .catch(() => {});
  }, [onAndroid]);

  const handleSetLauncherIcon = async (next: LauncherIconMode) => {
    setIconNotice(null);
    try {
      const state = await setNativeLauncherIcon(next);
      if (state) {
        setLauncherIcon(state.icon);
        setPendingIconRestart(state.pendingRestart);
        const label =
          state.icon === 'auto' ? 'Auto (Theme)' : state.icon === 'light' ? 'Light' : 'Dark';
        setIconNotice(
          state.pendingRestart
            ? `${label} icon saved — it will apply after you close the app.`
            : `${label} icon is already active.`,
        );
      }
    } catch {
      setIconNotice('Unable to change the launcher icon on this device.');
    }
  };

  const handleApplyIconNow = async () => {
    try {
      const res = await applyNativeLauncherIconNow();
      if (res) {
        setLauncherIcon(res.icon);
        setPendingIconRestart(false);
        setIconNotice('Applying new icon now. Your launcher may briefly refresh.');
      }
    } catch {
      setIconNotice('Unable to apply the launcher icon right now.');
    }
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const handleToggleSecureScreen = async () => {
    const next = !secureScreen;
    const applied = await toggleNativeSecureScreen(next);
    setSecureScreen(applied);
  };

  const handleCheckUpdates = async () => {
    setMenuOpen(true);
    setCheckingUpdates(true);
    setUpdateResult(null);
    try {
      const res = await checkNativeForUpdates();
      if (res) {
        setUpdateResult(res);
      } else {
        setUpdateResult({
          status: 'error',
          currentVersion: appVersion ?? '0.5.0',
          releaseUrl: 'https://github.com/itz-masood-ahmad/ZeroTracePDF/releases',
          message: 'Update checks run natively inside the Android app.',
        });
      }
    } catch {
      setUpdateResult({
        status: 'error',
        currentVersion: appVersion ?? '0.5.0',
        releaseUrl: 'https://github.com/itz-masood-ahmad/ZeroTracePDF/releases',
        message: 'Could not check for updates. Check your internet connection.',
      });
    } finally {
      setCheckingUpdates(false);
    }
  };

  const desktopNavLinkClass = (path: string) =>
    `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
      location.pathname === path
        ? 'bg-rose-600 text-white shadow-sm'
        : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
    }`;

  const compactNavLinkClass = (path: string) =>
    `flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-medium transition ${
      location.pathname === path
        ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400'
        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="pt-safe sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <div className="flex min-w-0 items-center gap-5 xl:gap-6">
            <Link to="/" className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
              <BrandLogo className="h-8 w-8 sm:h-9 sm:w-9" />
              <span className="text-base font-bold tracking-normal sm:text-lg">Zero Trace PDF</span>
              <span className="hidden rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-700 xl:inline-block dark:text-sky-300">
                Zero-DB • Free
              </span>
            </Link>

            {!onAndroid && (
              <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
                {NAV_ITEMS.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={desktopNavLinkClass(item.to)}
                    aria-current={location.pathname === item.to ? 'page' : undefined}
                  >
                    {item.icon}
                    {item.label}
                  </Link>
                ))}
              </nav>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              to="/privacy"
              title="All files stay in volatile memory — zero uploads, zero database"
              className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 xl:inline-flex dark:text-emerald-300"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>100% Local</span>
              <span className="text-emerald-600/80 dark:text-emerald-400/80">
                • {isIsolated ? 'WASM Isolated' : 'Offline Ready'}
              </span>
            </Link>

            {onAndroid && (
              <button
                type="button"
                onClick={() => void handleToggleSecureScreen()}
                aria-label={secureScreen ? 'Disable Screen Guard' : 'Enable Screen Guard'}
                title="Toggle Android FLAG_SECURE screenshot blocking"
                className={`hidden items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition sm:inline-flex ${
                  secureScreen
                    ? 'border-emerald-500 bg-emerald-600 text-white'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>{secureScreen ? 'Protected' : 'Screen Guard'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => window.location.reload()}
              aria-label="Wipe RAM and reload app"
              title="Reload app to flush all active JavaScript & WebAssembly memory"
              className="hidden h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 transition hover:bg-rose-50 hover:text-rose-600 lg:inline-flex dark:border-slate-700 dark:text-slate-300 dark:hover:bg-rose-950/40"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Wipe RAM</span>
            </button>

            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open app menu and privacy controls"
              aria-expanded={menuOpen}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${
                onAndroid ? '' : 'lg:hidden'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>
        </div>

        {!onAndroid && (
          <nav
            className="grid grid-cols-5 gap-1 border-t border-slate-200/80 px-2 py-1 lg:hidden dark:border-slate-800"
            aria-label="Main navigation (mobile)"
          >
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={compactNavLinkClass(item.to)}
                aria-current={location.pathname === item.to ? 'page' : undefined}
              >
                {item.icon}
                <span className="truncate">{item.shortLabel}</span>
              </Link>
            ))}
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 sm:py-8">{children}</main>

      <footer
        className={`border-t border-slate-200 bg-white/60 py-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400 ${
          onAndroid ? 'pb-28' : ''
        }`}
      >
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 text-center sm:flex-row sm:px-6 sm:text-left">
          <p>
            <strong>Zero Trace PDF</strong> — Free, zero-database client-side PDF toolkit. Files
            never leave your device.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:justify-end">
            <Link to="/privacy" className="hover:text-slate-900 dark:hover:text-slate-200">
              Security &amp; Privacy
            </Link>
            {onAndroid ? (
              <button
                type="button"
                onClick={() => void handleCheckUpdates()}
                className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
              >
                <RefreshCw className="h-3 w-3" />
                Check for Updates
              </button>
            ) : (
              <a
                href="https://github.com/itz-masood-ahmad/ZeroTracePDF/releases"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-slate-900 dark:hover:text-slate-200"
              >
                Android APK
              </a>
            )}
            <a
              href="https://github.com/itz-masood-ahmad/ZeroTracePDF"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              GitHub
            </a>
            <a
              href="https://github.com/itz-masood-ahmad/ZeroTracePDF/issues/new/choose"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Feedback
            </a>
          </div>
        </div>
      </footer>

      {onAndroid && (
        <nav
          aria-label="Android bottom navigation"
          className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95"
        >
          <div className="grid grid-cols-5 gap-1 px-2 py-1.5">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={compactNavLinkClass(item.to)}
                aria-current={location.pathname === item.to ? 'page' : undefined}
              >
                {item.icon}
                <span className="truncate">{item.shortLabel}</span>
              </Link>
            ))}
          </div>
        </nav>
      )}

      {menuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="App settings and privacy controls"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="pb-safe w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BrandLogo className="h-8 w-8" />
                <div>
                  <h2 className="text-sm font-bold">Zero Trace PDF</h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {onAndroid
                      ? `Android App${appVersion ? ` • v${appVersion}` : ''}`
                      : '100% Local Web & PWA Suite'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <Link
                to="/privacy"
                onClick={() => setMenuOpen(false)}
                className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-300"
              >
                <span className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4" />
                  100% Local • {isIsolated ? 'WASM Isolated' : 'Offline Ready'}
                </span>
                <span className="underline">Proof</span>
              </Link>

              {onAndroid && (
                <button
                  type="button"
                  onClick={() => void handleToggleSecureScreen()}
                  className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-3 text-left text-xs font-medium transition ${
                    secureScreen
                      ? 'border-emerald-500 bg-emerald-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <EyeOff className="h-4 w-4" />
                    <span>
                      <strong className="block">Screen Guard (FLAG_SECURE)</strong>
                      <span className="opacity-80">Block screenshots and task previews</span>
                    </span>
                  </span>
                  <span className="font-semibold">{secureScreen ? 'ON' : 'OFF'}</span>
                </button>
              )}

              {onAndroid && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      App Icon Style
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Opt-in</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['auto', 'Auto'],
                        ['light', 'Light'],
                        ['dark', 'Dark'],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={launcherIcon === mode}
                        onClick={() => void handleSetLauncherIcon(mode)}
                        className={`rounded-lg border px-2 py-2 text-xs font-medium transition ${
                          launcherIcon === mode
                            ? 'border-sky-500 bg-sky-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    Auto adapts to phone dark mode &amp; Material You themes. Chosen icons apply
                    after you close the app so nothing reloads unexpectedly.
                  </p>
                  {(iconNotice || pendingIconRestart) && (
                    <div
                      role="status"
                      className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-2 text-[11px] text-sky-800 dark:text-sky-200"
                    >
                      <span className="font-medium">
                        {iconNotice ?? 'New icon saved — it will apply after you close the app.'}
                      </span>
                      {pendingIconRestart && (
                        <button
                          type="button"
                          onClick={() => void handleApplyIconNow()}
                          className="shrink-0 rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700"
                        >
                          Apply Now
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {onAndroid && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                  <button
                    type="button"
                    disabled={checkingUpdates}
                    onClick={() => void handleCheckUpdates()}
                    className="flex w-full items-center justify-between text-left text-xs font-semibold text-slate-800 disabled:opacity-60 dark:text-slate-100"
                  >
                    <span className="flex items-center gap-2">
                      {checkingUpdates ? (
                        <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
                      ) : (
                        <RefreshCw className="h-4 w-4 text-sky-600" />
                      )}
                      <span>
                        {checkingUpdates ? 'Checking for updates...' : 'Check for Updates'}
                      </span>
                    </span>
                    {appVersion && (
                      <span className="font-normal text-slate-500">v{appVersion}</span>
                    )}
                  </button>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Runs only when you tap. Zero background network calls.
                  </p>
                  {updateResult && (
                    <div
                      role="status"
                      className={`mt-2.5 rounded-lg border px-3 py-2 text-xs ${
                        updateResult.status === 'update-available'
                          ? 'border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200'
                          : updateResult.status === 'up-to-date'
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                            : 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      <p className="flex items-start gap-1.5 font-medium">
                        {updateResult.status === 'up-to-date' && (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>{updateResult.message}</span>
                      </p>
                      {updateResult.status === 'update-available' && (
                        <button
                          type="button"
                          onClick={() => void openNativeExternalUrl(updateResult.releaseUrl)}
                          className="mt-2 inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-700"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Open Release Page
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex w-full items-center justify-between rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
              >
                <span className="flex items-center gap-2">
                  <Eraser className="h-4 w-4" />
                  Wipe RAM &amp; Reload App
                </span>
                <span className="text-[11px] font-normal opacity-80">Flush memory</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
