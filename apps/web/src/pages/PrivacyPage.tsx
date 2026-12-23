import {
  Cpu,
  DatabaseZap,
  FileWarning,
  GlobeLock,
  HardDriveDownload,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

export function PrivacyPage() {
  const isolated = typeof window !== 'undefined' && window.crossOriginIsolated;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-3xl border border-emerald-500/30 bg-emerald-50/70 p-6 sm:p-8 dark:border-emerald-500/20 dark:bg-emerald-950/20">
        <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="h-6 w-6" />
          <h1 className="text-2xl font-extrabold tracking-tight">
            Zero-Data &amp; Defense-in-Depth Security
          </h1>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          Unlike traditional PDF websites, Zero Trace PDF has <strong>no backend server</strong> and{' '}
          <strong>no database</strong>. It runs entirely as static files on GitHub Pages and inside
          sandboxed Web Workers or native Android memory.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[
          {
            icon: GlobeLock,
            title: 'Strict Content Security Policy',
            body: "Outbound requests are locked down with connect-src 'self' blob: data: and object-src 'none'. DevTools -> Network and automated CI Playwright audits verify zero bytes leave your machine.",
          },
          {
            icon: Cpu,
            title: 'Auto-Terminated Workers & Buffer Wiping',
            body: 'Each PDF job spawns an isolated Web Worker running WebAssembly (QPDF / Tesseract / pdf-lib). Workers terminate after completion and sensitive byte buffers are zeroed via wipeByteBuffer().',
          },
          {
            icon: ShieldAlert,
            title: 'True Irreversible Redaction',
            body: 'Redacted pages are flattened into flat raster bitmaps with black burn-in boxes and scrubbed metadata so hidden text cannot be selected or copied from underneath.',
          },
          {
            icon: FileWarning,
            title: 'XSS, Path-Traversal & Magic-Byte Guards',
            body: 'Filenames strip ../ traversal, HTML-to-PDF removes script/event vectors before sandboxed iframe preview, and magic headers are verified before parsing.',
          },
          {
            icon: DatabaseZap,
            title: 'Zero File Persistence',
            body: 'Your PDFs and passwords are never saved in cookies, localStorage, or IndexedDB. Use the navbar Wipe RAM button anytime to flush all active heap state.',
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
