import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, LockOpen, Search, ShieldCheck, Smartphone, Sparkles } from 'lucide-react';
import { CATEGORY_LABELS, TOOL_CATALOG, type ToolCategory } from '@zerotracepdf/pdf-core';
import { isNativeAndroidApp } from '../lib/android-bridge.js';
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

  // Press "/" anywhere on the page to jump to the tool search box.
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
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-br from-white via-rose-50/40 to-slate-100 p-6 sm:p-10 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-rose-950/20">
        <div className="max-w-3xl space-y-4">
          <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Zero Server Uploads • Zero Database • 100% Free Forever</span>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Every PDF tool you need — running{' '}
            <span className="text-rose-600 dark:text-rose-400">strictly inside your device</span>.
          </h1>

          <p className="text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
            Merge, split, organize, lock with AES-256 passwords, unlock restrictions, convert
            images, watermark, and run custom multi-step workflows with WebAssembly &amp; Web
            Workers. Built for GitHub Pages and installable offline as a PWA.
          </p>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link
              to="/tools/protect-pdf"
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700"
            >
              <Lock className="h-4 w-4" />
              Lock PDF (AES-256)
            </Link>
            <Link
              to="/tools/unlock-pdf"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <LockOpen className="h-4 w-4" />
              Unlock PDF
            </Link>
            <Link
              to="/tools/merge-pdf"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              Merge PDFs
            </Link>
            {!onAndroid && (
              <a
                href="https://github.com/itz-masood-ahmad/ZeroTracePDF/releases/download/android-latest/ZeroTracePDF-android.apk"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-500/20 dark:border-emerald-500/30 dark:text-emerald-300"
              >
                <Smartphone className="h-4 w-4" />
                Download Android APK
              </a>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 border-t border-slate-200/80 pt-5 text-xs text-slate-600 sm:grid-cols-3 dark:border-slate-800 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-rose-500" />
            <span>
              <strong>
                {readyCount} / {TOOL_CATALOG.length} Tools Live
              </strong>{' '}
              • Full Local Suite
            </span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            <span>Workers terminate after each job to wipe RAM</span>
          </div>
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-sky-500" />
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

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              ref={searchRef}
              type="search"
              aria-label="Search tools"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tools (lock, merge, split, ocr...)"
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-12 text-sm focus:border-rose-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
            />
            <kbd className="pointer-events-none absolute right-3 top-2.5 hidden rounded border border-slate-300 bg-slate-50 px-1.5 text-[11px] font-medium text-slate-500 sm:block dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
              /
            </kbd>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                aria-pressed={activeCategory === cat.id}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  activeCategory === cat.id
                    ? 'bg-slate-900 text-white dark:bg-rose-600'
                    : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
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

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTools.map((tool) => {
            const isReady = tool.status === 'ready';
            return (
              <Link
                key={tool.id}
                to={`/tools/${tool.slug}`}
                className={`group flex flex-col justify-between rounded-2xl border p-5 transition ${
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
