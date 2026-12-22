import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PdfOutputFile } from '@zerotracepdf/pdf-core';
import { isNativeAndroidApp } from '../lib/android-bridge.js';
import { createOutputBlob, formatBytes, triggerLocalDownload } from '../lib/pdf-client.js';
import { renderPdfPagePreview } from '../lib/pdf-render.js';

interface OutputPreviewModalProps {
  output: PdfOutputFile;
  onClose: () => void;
  onShare: (output: PdfOutputFile) => void;
  onOpenExternal: (output: PdfOutputFile) => void;
}

type PreviewKind = 'pdf' | 'image' | 'text' | 'unsupported';

function detectPreviewKind(output: PdfOutputFile): PreviewKind {
  const lower = output.name.toLowerCase();
  if (output.mimeType === 'application/pdf' || lower.endsWith('.pdf')) {
    return 'pdf';
  }
  if (output.mimeType.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(lower)) {
    return 'image';
  }
  if (
    output.mimeType.startsWith('text/') ||
    output.mimeType === 'application/json' ||
    /\.(md|txt|json|csv|html?)$/i.test(lower)
  ) {
    return 'text';
  }
  return 'unsupported';
}

function PdfPageViewer({
  output,
  pageNumber,
  zoom,
  onPageCountResolved,
}: {
  output: PdfOutputFile;
  pageNumber: number;
  zoom: number;
  onPageCountResolved: (count: number) => void;
}) {
  const requestKey = `${output.name}:${output.bytes.byteLength}:${pageNumber}:${zoom}`;
  const [renderResult, setRenderResult] = useState<{
    key: string;
    dataUrl: string | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void renderPdfPagePreview(output.bytes, pageNumber, zoom)
      .then((res) => {
        if (cancelled) return;
        onPageCountResolved(res.pageCount);
        setRenderResult({ key: requestKey, dataUrl: res.dataUrl, error: null });
      })
      .catch((err) => {
        if (cancelled) return;
        const raw = err instanceof Error ? err.message : String(err);
        const isPasswordError = /password/i.test(raw);
        setRenderResult({
          key: requestKey,
          dataUrl: null,
          error: isPasswordError
            ? 'This PDF is password-protected. Use "Open Tab" (or "Open App" on Android) to enter the open password in a PDF viewer.'
            : `Unable to render preview: ${raw}`,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [onPageCountResolved, output.bytes, pageNumber, requestKey, zoom]);

  const active = renderResult?.key === requestKey ? renderResult : null;

  if (!active) {
    return (
      <div className="flex min-h-[260px] items-center justify-center text-sm text-slate-500">
        Rendering page {pageNumber} locally...
      </div>
    );
  }

  if (active.error) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-amber-500/30 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
        {active.error}
      </div>
    );
  }

  return active.dataUrl ? (
    <div className="flex justify-center">
      <img
        src={active.dataUrl}
        alt={`${output.name} page ${pageNumber}`}
        className="max-w-full rounded-lg border border-slate-300 bg-white shadow-md dark:border-slate-700"
      />
    </div>
  ) : null;
}

function ImageBlobViewer({ output }: { output: PdfOutputFile }) {
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    const url = URL.createObjectURL(createOutputBlob(output));
    img.src = url;
    return () => {
      URL.revokeObjectURL(url);
      img.removeAttribute('src');
    };
  }, [output]);

  return (
    <div className="flex justify-center">
      <img
        ref={imgRef}
        alt={output.name}
        className="max-h-[70vh] max-w-full rounded-lg border border-slate-300 bg-white object-contain shadow-md dark:border-slate-700"
      />
    </div>
  );
}

export function OutputPreviewModal({
  output,
  onClose,
  onShare,
  onOpenExternal,
}: OutputPreviewModalProps) {
  const kind = detectPreviewKind(output);
  const nativeAndroid = isNativeAndroidApp();

  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(output.pageCount ?? 1);
  const [zoom, setZoom] = useState(1.25);

  const textPreview = useMemo(() => {
    if (kind !== 'text') return null;
    const maxPreviewBytes = 512 * 1024;
    const slice = output.bytes.subarray(0, Math.min(output.bytes.byteLength, maxPreviewBytes));
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(slice);
    return output.bytes.byteLength > maxPreviewBytes
      ? `${decoded}\n\n... (preview truncated cleanly at 512 KB)`
      : decoded;
  }, [kind, output]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${output.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="min-w-0">
            <h4 className="truncate text-sm font-semibold">{output.name}</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              In-memory preview ({formatBytes(output.bytes.byteLength)}) — nothing saved to disk
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenExternal(output)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {nativeAndroid ? 'Open App' : 'Open Tab'}
            </button>
            <button
              type="button"
              onClick={() => onShare(output)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share
            </button>
            <button
              type="button"
              onClick={() => triggerLocalDownload(output)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 dark:bg-rose-600 dark:hover:bg-rose-500"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {kind === 'pdf' && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pageNumber <= 1}
                onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-medium disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <span className="font-medium">
                Page {pageNumber} of {pageCount}
              </span>
              <button
                type="button"
                disabled={pageNumber >= pageCount}
                onClick={() => setPageNumber((p) => Math.min(pageCount, p + 1))}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-medium disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={zoom <= 0.75}
                onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                aria-label="Zoom out"
                className="rounded-md border border-slate-300 bg-white p-1 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="w-12 text-center font-medium">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                disabled={zoom >= 2}
                onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
                aria-label="Zoom in"
                className="rounded-md border border-slate-300 bg-white p-1 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-auto bg-slate-100 p-4 dark:bg-slate-950">
          {kind === 'pdf' && (
            <PdfPageViewer
              output={output}
              pageNumber={pageNumber}
              zoom={zoom}
              onPageCountResolved={setPageCount}
            />
          )}

          {kind === 'image' && <ImageBlobViewer output={output} />}

          {kind === 'text' && textPreview !== null && (
            <pre className="whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-white p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
              {textPreview}
            </pre>
          )}

          {kind === 'unsupported' && (
            <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
              <FileText className="h-10 w-10 text-slate-400" />
              <p className="text-sm font-medium">{output.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Archive and Office documents cannot be rendered inline here. Use{' '}
                <strong>{nativeAndroid ? 'Open App' : 'Open Tab'}</strong> or <strong>Share</strong>{' '}
                above without leaving a file in Downloads, or click <strong>Download</strong>.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
