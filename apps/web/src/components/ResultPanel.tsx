import { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  RotateCcw,
  Share2,
} from 'lucide-react';
import { wipeByteBuffer, type PdfOutputFile } from '@zerotracepdf/pdf-core';
import { isNativeAndroidApp } from '../lib/android-bridge.js';
import {
  formatBytes,
  openOutputWithoutDownload,
  shareOutputFile,
  triggerLocalDownload,
} from '../lib/pdf-client.js';
import { OutputPreviewModal } from './OutputPreviewModal.js';

interface ResultPanelProps {
  outputs: PdfOutputFile[];
  onDownloadZip?: () => void;
  onReset: () => void;
}

export function ResultPanel({ outputs, onDownloadZip, onReset }: ResultPanelProps) {
  const [previewOutput, setPreviewOutput] = useState<PdfOutputFile | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const nativeAndroid = isNativeAndroidApp();

  if (outputs.length === 0) return null;

  const handleResetAndWipe = () => {
    setPreviewOutput(null);
    setActionNotice(null);
    outputs.forEach((out) => wipeByteBuffer(out.bytes));
    onReset();
  };

  const handleOpenExternal = async (out: PdfOutputFile) => {
    setActionNotice(null);
    try {
      const opened = await openOutputWithoutDownload(out);
      if (!opened) {
        setActionNotice(
          'Your browser blocked the new tab popup — use "View Here" to open directly inside this page.',
        );
      }
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Unable to open file.');
    }
  };

  const handleShare = async (out: PdfOutputFile) => {
    setActionNotice(null);
    try {
      const status = await shareOutputFile(out);
      if (status === 'shared') {
        setActionNotice(`Shared "${out.name}" cleanly without saving to Downloads.`);
      } else if (status === 'cancelled') {
        setActionNotice('Share canceled.');
      } else if (status === 'unsupported') {
        setActionNotice(
          'Direct file sharing is not supported by this browser — use "View Here", "Open Tab", or "Download" instead.',
        );
      }
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Unable to share file.');
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-emerald-50/70 p-5 dark:border-emerald-500/25 dark:bg-emerald-950/20">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          <div>
            <h3 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
              Ready — Processed 100% Locally ({outputs.length}{' '}
              {outputs.length === 1 ? 'file' : 'files'})
            </h3>
            <p className="text-xs text-emerald-700/80 dark:text-emerald-400/80">
              Zero bytes left your device. View here, share directly, download, or wipe memory.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {outputs.length > 1 && onDownloadZip && (
            <button
              type="button"
              onClick={onDownloadZip}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <Archive className="h-4 w-4" />
              Download All (.zip)
            </button>
          )}
          <button
            type="button"
            onClick={handleResetAndWipe}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Wipe &amp; New Task
          </button>
        </div>
      </div>

      {actionNotice && (
        <p
          role="status"
          className="mt-3 rounded-lg border border-emerald-500/25 bg-white/80 px-3 py-2 text-xs text-slate-700 dark:bg-slate-900/80 dark:text-slate-300"
        >
          {actionNotice}
        </p>
      )}

      <ul className="mt-4 space-y-2">
        {outputs.map((out, idx) => (
          <li
            key={`${out.name}-${idx}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-white px-3.5 py-2.5 dark:bg-slate-900"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{out.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {formatBytes(out.bytes.byteLength)}
                {typeof out.pageCount === 'number' ? ` • ${out.pageCount} pages` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewOutput(out)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Eye className="h-3.5 w-3.5" />
                View Here
              </button>
              <button
                type="button"
                onClick={() => void handleOpenExternal(out)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {nativeAndroid ? 'Open App' : 'Open Tab'}
              </button>
              <button
                type="button"
                onClick={() => void handleShare(out)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
              <button
                type="button"
                onClick={() => triggerLocalDownload(out)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700 dark:bg-rose-600 dark:hover:bg-rose-500"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            </div>
          </li>
        ))}
      </ul>

      {previewOutput && (
        <OutputPreviewModal
          key={`${previewOutput.name}-${previewOutput.bytes.byteLength}`}
          output={previewOutput}
          onClose={() => setPreviewOutput(null)}
          onShare={(item) => void handleShare(item)}
          onOpenExternal={(item) => void handleOpenExternal(item)}
        />
      )}
    </div>
  );
}
