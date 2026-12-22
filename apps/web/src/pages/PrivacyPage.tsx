import { Cpu, DatabaseZap, GlobeLock, HardDriveDownload, ShieldCheck } from 'lucide-react';

export function PrivacyPage() {
  const isolated = typeof window !== 'undefined' && window.crossOriginIsolated;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-3xl border border-emerald-500/30 bg-emerald-50/70 p-6 sm:p-8 dark:border-emerald-500/20 dark:bg-emerald-950/20">
        <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="h-6 w-6" />
          <h1 className="text-2xl font-extrabold tracking-tight">
            Zero-Data &amp; Zero-DB Guarantee
          </h1>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          Unlike traditional PDF websites, LocalPDF has <strong>no backend server</strong> and{' '}
          <strong>no database</strong>. It runs entirely as static files on GitHub Pages and inside
          your browser&apos;s sandboxed Web Workers.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[
          {
            icon: GlobeLock,
            title: 'Strict Content Security Policy',
            body: "Outbound requests are locked down with connect-src 'self' blob: data:. You can open DevTools -> Network tab during any merge, lock, or unlock operation and confirm zero bytes leave your machine.",
          },
          {
            icon: Cpu,
            title: 'Auto-Terminated Web Workers',
            body: 'Each PDF job spawns an isolated Web Worker running WebAssembly (QPDF / pdf-lib). As soon as your file downloads, worker.terminate() wipes its WASM memory.',
          },
          {
            icon: DatabaseZap,
            title: 'Zero File Persistence',
            body: 'Your PDFs and passwords are never stored in cookies, localStorage, IndexedDB, or analytics tools. Closing or refreshing the tab leaves zero trace.',
          },
          {
            icon: HardDriveDownload,
            title: 'Cross-Origin Isolation (COI)',
            body: `COOP/COEP headers via unified Workbox Service Worker (sw.ts) are currently: ${isolated ? 'ACTIVE (SharedArrayBuffer ready)' : 'Standard Mode (single-threaded fallback active)'}.`,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <Icon className="mb-3 h-5 w-5 text-rose-600" />
              <h2 className="text-sm font-bold">{card.title}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {card.body}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
