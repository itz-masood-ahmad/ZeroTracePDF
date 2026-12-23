import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  LockOpen,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { CATEGORY_LABELS, TOOL_CATALOG, type ToolCategory } from '@zerotracepdf/pdf-core/catalog';
import {
  checkNativeForUpdates,
  getNativeAppVersion,
  isNativeAndroidApp,
  openNativeExternalUrl,
  type AppUpdateCheckResult,
} from '../lib/android-bridge.js';
import { getCategoryBadgeClass, ToolIcon } from '../lib/tool-icons.js';

const CATEGORIES: Array<{ id: 'all' | ToolCategory; label: string }> = [
  { id: 'all', label: 'All Tools' },
  { id: 'security', label: CATEGORY_LABELS.security },
  { id: 'organize', label: CATEGORY_LABELS.organize },
  { id: 'edit', label: CATEGORY_LABELS.edit },
  { id: 'convert-to-pdf', label: CATEGORY_LABELS['convert-to-pdf'] },
  { id: 'convert-from-pdf', label: CATEGORY_LABELS['convert-from-pdf'] },
  { id: 'optimize', label: CATEGORY_LABELS.optimize },
  { id: 'workflows', label: CATEGORY_LABELS.workflows },
];

export function HomePage() {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | ToolCategory>('all');
  const onAndroid = isNativeAndroidApp();
  const searchRef = useRef<HTMLInputElement>(null);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateResult, setUpdateResult] = useState<AppUpdateCheckResult | null>(null);

  useEffect(() => {
    if (!onAndroid) return;
    void getNativeAppVersion()
      .then((info) => {
        if (info?.versionName) setAppVersion(info.versionName);
      })
      .catch(() => {});
  }, [onAndroid]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    setUpdateResult(null);
    try {
      const res = await checkNativeForUpdates();
      if (res) setUpdateResult(res);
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

  const readyCount = useMemo(() => TOOL_CATALOG.filter((t) => t.status === 'ready').length, []);

  const filteredTools = useMemo(() => {
    const query = search.trim().toLowerCase();
    return TOOL_CATALOG.filter((tool) => {
      const matchesCat = activeCategory === 'all' || tool.category === activeCategory;
      const matchesQuery =
        !query ||
        tool.name.toLowerCase().includes(query) ||
        tool.description.toLowerCase().includes(query) ||
        tool.engineLabel.toLowerCase().includes(query) ||
        CATEGORY_LABELS[tool.category].toLowerCase().includes(query);
      return matchesCat && matchesQuery;
    });
  }, [activeCategory, search]);

  return (
    <div className={onAndroid ? 'space-y-5' : 'space-y-8'}>
      {onAndroid ? (
        <section className="rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white via-sky-50/40 to-slate-100 p-4 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-sky-950/20">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3 shrink-0" />
                <span>100% Offline • Zero Uploads</span>
              </div>
              <h1 className="text-xl font-extrabold tracking-tight">Zero Trace PDF</h1>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {readyCount} local PDF tools running strictly inside Android memory.
                {appVersion ? ` • v${appVersion}` : ''}
              </p>
            </div>

            <button
              type="button"
              disabled={checkingUpdates}
              onClick={() => void handleCheckUpdates()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 disabled:opacity-60 dark:text-sky-300"
            >
              {checkingUpdates ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>Updates</span>
            </button>
          </div>

          {updateResult && (
            <div
              role="status"
              className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                updateResult.status === 'update-available'
                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200'
                  : updateResult.status === 'up-to-date'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200'
              }`}
            >
              <span className="flex items-center gap-1.5 font-medium">
                {updateResult.status === 'up-to-date' && (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                )}
                {updateResult.message}
              </span>
              {updateResult.status === 'update-available' && (
                <button
                  type="button"
                  onClick={() => void openNativeExternalUrl(updateResult.releaseUrl)}
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  <ExternalLink className="h-3 w-3" />
                  View Release
                </button>
              )}
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link
              to="/tools/protect-pdf"
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white shadow-sm"
            >
              <Lock className="h-3.5 w-3.5" />
              Lock PDF
            </Link>
            <Link
              to="/tools/unlock-pdf"
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <LockOpen className="h-3.5 w-3.5" />
              Unlock PDF
            </Link>
          </div>
        </section>
      ) : (
        <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-br from-white via-rose-50/40 to-slate-100 p-5 sm:p-8 lg:p-10 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-rose-950/20">
          <div className="max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 sm:rounded-full sm:py-1 sm:text-xs dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Zero Uploads • Zero Database • 100% Free</span>
            </div>

            <h1 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              Every PDF tool you need — running{' '}
              <span className="text-rose-600 dark:text-rose-400">strictly inside your device</span>.
            </h1>

            <p className="text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
              Merge, split, organize, lock with AES-256 passwords, unlock restrictions, convert
              images, watermark, and run custom multi-step workflows with WebAssembly &amp; Web
              Workers. Built for GitHub Pages and installable offline as a PWA.
            </p>

            <div className="grid grid-cols-2 gap-2.5 pt-1 sm:flex sm:flex-wrap sm:pt-2">
              <Link
                to="/tools/protect-pdf"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2.5 text-center text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700 sm:gap-2 sm:px-4 sm:text-sm"
              >
                <Lock className="h-4 w-4 shrink-0" />
                <span>Lock PDF</span>
                <span className="hidden sm:inline">(AES-256)</span>
              </Link>
              <Link
                to="/tools/unlock-pdf"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-center text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 sm:gap-2 sm:px-4 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <LockOpen className="h-4 w-4 shrink-0" />
                Unlock PDF
              </Link>
              <Link
                to="/tools/merge-pdf"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-center text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 sm:gap-2 sm:px-4 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                Merge PDFs
              </Link>
              <a
                href="https://github.com/itz-masood-ahmad/ZeroTracePDF/releases/download/android-latest/ZeroTracePDF-android.apk"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-center text-xs font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-500/20 sm:gap-2 sm:px-4 sm:text-sm dark:border-emerald-500/30 dark:text-emerald-300"
              >
                <Smartphone className="h-4 w-4 shrink-0" />
                <span>Android APK</span>
              </a>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-2.5 border-t border-slate-200/80 pt-4 text-xs text-slate-600 sm:mt-6 sm:grid-cols-3 sm:gap-3 sm:pt-5 dark:border-slate-800 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-rose-500" />
              <span>
                <strong>
                  {readyCount} / {TOOL_CATALOG.length} Tools Live
                </strong>{' '}
                • Full Local Suite
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
              <span>Workers terminate after each job to wipe RAM</span>
            </div>
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 shrink-0 text-sky-500" />
              <span>
                PWA Offline +{' '}
                <a
                  href="https://github.com/itz-masood-ahmad/ZeroTracePDF/releases"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-slate-400 underline-offset-2 hover:text-slate-900 dark:hover:text-slate-200"
                >
                  Android Releases &amp; SHA-256
                </a>
              </span>
            </div>
          </div>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <div className="relative w-full 2xl:max-w-xs 2xl:shrink-0">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              ref={searchRef}
              type="search"
              aria-label="Search tools"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tools (lock, merge, split, ocr...)"
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm focus:border-rose-500 focus:outline-none sm:pr-12 dark:border-slate-700 dark:bg-slate-900"
            />
            <kbd className="pointer-events-none absolute right-3 top-2.5 hidden rounded border border-slate-300 bg-slate-50 px-1.5 text-[11px] font-medium text-slate-500 sm:block dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
              /
            </kbd>
          </div>

          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                aria-pressed={activeCategory === cat.id}
                className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  activeCategory === cat.id
                    ? 'bg-slate-900 text-white dark:bg-rose-600'
                    : 'border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-100 sm:border-transparent dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {filteredTools.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            No tools match <strong>&ldquo;{search.trim()}&rdquo;</strong>
            {activeCategory !== 'all' && <> in {CATEGORY_LABELS[activeCategory]}</>}.{' '}
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setActiveCategory('all');
              }}
              className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
            >
              Clear filters
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTools.map((tool) => {
            const isReady = tool.status === 'ready';
            return (
              <Link
                key={tool.id}
                to={`/tools/${tool.slug}`}
                className={`group flex flex-col justify-between rounded-2xl border p-4 transition sm:p-5 ${
                  isReady
                    ? 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-rose-400/70 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-rose-500/60'
                    : 'border-slate-200/70 bg-white/60 opacity-85 hover:opacity-100 dark:border-slate-800/70 dark:bg-slate-900/50'
                }`}
              >
                <div>
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border ${getCategoryBadgeClass(tool.category)}`}
                    >
                      <ToolIcon toolId={tool.id} className="h-5 w-5" />
                    </span>

                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        isReady
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {isReady ? 'Live • Local' : `Phase ${tool.phase}`}
                    </span>
                  </div>

                  <h2 className="text-base font-bold tracking-tight group-hover:text-rose-600 dark:group-hover:text-rose-400">
                    {tool.name}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {tool.description}
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
                  Engine:{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {tool.engineLabel}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
