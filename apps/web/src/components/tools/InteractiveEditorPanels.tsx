import { useEffect, useRef, useState } from 'react';
import {
  Eraser,
  FileDiff,
  FormInput,
  Highlighter,
  ImagePlus,
  PenLine,
  Plus,
  ShieldAlert,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import {
  computeLineDiff,
  computePagePixelDiff,
  type NewFormFieldSpec,
  type PdfEditAnnotation,
  type PdfFormFieldInfo,
  type RedactRegion,
  type TextLineDiffEntry,
} from '@zerotracepdf/pdf-core';
import { fileToPdfInput, imageFileToPdfInput, runPdfWorkerTask } from '../../lib/pdf-client.js';
import {
  extractPdfStructuredContent,
  renderPagesWithBurnedRedactions,
  renderPdfThumbnails,
  renderSinglePageToRgba,
  type RenderedPageThumbnail,
} from '../../lib/pdf-render.js';
import { ActionFooter } from './ActionFooter.js';
import type { ToolPanelProps } from './SecurityToolPanels.js';

function usePageCanvasPreview(file: File | undefined) {
  const [state, setState] = useState<{
    file: File | undefined;
    pages: RenderedPageThumbnail[];
    error: string | null;
    done: boolean;
  }>({ file: undefined, pages: [], error: null, done: true });

  useEffect(() => {
    let cancelled = false;
    if (!file) return;

    (async () => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const res = await renderPdfThumbnails(bytes, 40, 1.15);
        if (!cancelled) {
          setState({ file, pages: res.thumbnails, error: null, done: true });
        }
      } catch (err) {
        if (!cancelled) {
          setState({
            file,
            pages: [],
            error: err instanceof Error ? err.message : 'Unable to preview PDF.',
            done: true,
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [file]);

  const current = state.file === file;
  return {
    pages: file && current ? state.pages : [],
    loading: Boolean(file) && (!current || !state.done),
    previewError: file && current ? state.error : null,
  };
}

function getNormalizedPoint(e: React.PointerEvent<HTMLDivElement>): {
  xNorm: number;
  yNorm: number;
} {
  const rect = e.currentTarget.getBoundingClientRect();
  return {
    xNorm: Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width))),
    yNorm: Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height))),
  };
}

export function EditPdfPanel({ files, onComplete }: ToolPanelProps) {
  const { pages, loading, previewError } = usePageCanvasPreview(files[0]);
  const [pageIndex, setPageIndex] = useState(0);
  const [toolMode, setToolMode] = useState<'text' | 'rect' | 'ink' | 'image'>('text');
  const [textValue, setTextValue] = useState('Approved');
  const [fontSize, setFontSize] = useState(18);
  const [colorHex, setColorHex] = useState('#e11d48');
  const [annotations, setAnnotations] = useState<PdfEditAnnotation[]>([]);
  const [drawingInk, setDrawingInk] = useState<Array<{ x: number; y: number }> | null>(null);
  const [pendingImageBytes, setPendingImageBytes] = useState<Uint8Array | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const activePage = pages[Math.min(pageIndex, Math.max(0, pages.length - 1))];
  const pageAnnotations = annotations.filter((a) => a.pageIndex === pageIndex);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = getNormalizedPoint(e);
    if (toolMode === 'text') {
      if (!textValue.trim()) return;
      setAnnotations((prev) => [
        ...prev,
        {
          id: `txt-${Date.now()}`,
          type: 'text',
          pageIndex,
          xNorm: pt.xNorm,
          yNorm: pt.yNorm,
          text: textValue,
          fontSize,
          colorHex,
        },
      ]);
    } else if (toolMode === 'rect') {
      setAnnotations((prev) => [
        ...prev,
        {
          id: `rect-${Date.now()}`,
          type: 'rect',
          pageIndex,
          xNorm: pt.xNorm,
          yNorm: pt.yNorm,
          wNorm: 0.22,
          hNorm: 0.05,
          colorHex,
          opacity: 0.35,
          filled: true,
        },
      ]);
    } else if (toolMode === 'image' && pendingImageBytes) {
      setAnnotations((prev) => [
        ...prev,
        {
          id: `img-${Date.now()}`,
          type: 'image',
          pageIndex,
          xNorm: pt.xNorm,
          yNorm: pt.yNorm,
          wNorm: 0.22,
          hNorm: 0.14,
          imageBytes: pendingImageBytes,
        },
      ]);
    } else if (toolMode === 'ink') {
      setDrawingInk([{ x: pt.xNorm, y: pt.yNorm }]);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingInk || toolMode !== 'ink') return;
    const pt = getNormalizedPoint(e);
    setDrawingInk((prev) => (prev ? [...prev, { x: pt.xNorm, y: pt.yNorm }] : null));
  };

  const handlePointerUp = () => {
    if (drawingInk && drawingInk.length >= 2) {
      setAnnotations((prev) => [
        ...prev,
        {
          id: `ink-${Date.now()}`,
          type: 'ink',
          pageIndex,
          pointsNorm: drawingInk,
          colorHex,
          strokeWidth: 2.5,
        },
      ]);
    }
    setDrawingInk(null);
  };

  const handleSave = async () => {
    if (!files[0]) return;
    setError(null);
    setBusy(true);
    try {
      const input = await fileToPdfInput(files[0]);
      const out = await runPdfWorkerTask((api, wrapProgress) =>
        api.applyEditsToPdf(
          input,
          annotations,
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save edits.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {previewError && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
          {previewError}
        </div>
      )}

      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'text', label: 'Text', icon: Type },
              { id: 'rect', label: 'Highlight', icon: Highlighter },
              { id: 'ink', label: 'Draw Ink', icon: PenLine },
              { id: 'image', label: 'Image', icon: ImagePlus },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setToolMode(item.id as typeof toolMode);
                    if (item.id === 'image' && !pendingImageBytes) {
                      imageInputRef.current?.click();
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                    toolMode === item.id
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
            <input
              ref={imageInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  const norm = await imageFileToPdfInput(f);
                  setPendingImageBytes(norm.bytes);
                  setToolMode('image');
                }
                e.target.value = '';
              }}
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="color"
              value={colorHex}
              onChange={(e) => setColorHex(e.target.value)}
              className="h-8 w-10 cursor-pointer rounded border border-slate-300 bg-transparent p-0.5"
            />
            <button
              type="button"
              onClick={() => setAnnotations((prev) => prev.slice(0, -1))}
              disabled={annotations.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:opacity-40 dark:border-slate-700"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Undo
            </button>
          </div>
        </div>

        {toolMode === 'text' && (
          <div className="flex flex-wrap gap-3">
            <input
              type="text"
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              placeholder="Text to place on click"
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="number"
              min={8}
              max={72}
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value) || 16)}
              className="w-20 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        )}

        {loading && <p className="text-xs text-slate-500">Rendering page preview...</p>}

        {activePage && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span>
                Click or draw on the page preview ({pageAnnotations.length} edits on page)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pageIndex === 0}
                  onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                  className="rounded border px-2 py-1 disabled:opacity-40 dark:border-slate-700"
                >
                  Prev
                </button>
                <span>
                  Page {pageIndex + 1} / {pages.length}
                </span>
                <button
                  type="button"
                  disabled={pageIndex >= pages.length - 1}
                  onClick={() => setPageIndex((p) => Math.min(pages.length - 1, p + 1))}
                  className="rounded border px-2 py-1 disabled:opacity-40 dark:border-slate-700"
                >
                  Next
                </button>
              </div>
            </div>

            <div className="flex justify-center overflow-auto rounded-xl bg-slate-100 p-4 dark:bg-slate-950">
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                className="relative inline-block cursor-crosshair touch-none select-none shadow-lg"
              >
                <img
                  src={activePage.dataUrl}
                  alt={`PDF Page ${pageIndex + 1}`}
                  draggable={false}
                  className="max-h-[540px] w-auto"
                />
                {pageAnnotations.map((ann) => {
                  if (ann.type === 'text') {
                    return (
                      <span
                        key={ann.id}
                        style={{
                          left: `${ann.xNorm * 100}%`,
                          top: `${ann.yNorm * 100}%`,
                          color: ann.colorHex,
                          fontSize: `${Math.max(10, ann.fontSize * 0.7)}px`,
                        }}
                        className="pointer-events-none absolute font-semibold"
                      >
                        {ann.text}
                      </span>
                    );
                  }
                  if (ann.type === 'rect') {
                    return (
                      <div
                        key={ann.id}
                        style={{
                          left: `${ann.xNorm * 100}%`,
                          top: `${ann.yNorm * 100}%`,
                          width: `${ann.wNorm * 100}%`,
                          height: `${ann.hNorm * 100}%`,
                          backgroundColor: ann.colorHex,
                          opacity: ann.opacity,
                        }}
                        className="pointer-events-none absolute"
                      />
                    );
                  }
                  if (ann.type === 'image') {
                    return (
                      <div
                        key={ann.id}
                        style={{
                          left: `${ann.xNorm * 100}%`,
                          top: `${ann.yNorm * 100}%`,
                          width: `${ann.wNorm * 100}%`,
                          height: `${ann.hNorm * 100}%`,
                        }}
                        className="pointer-events-none absolute border-2 border-dashed border-rose-500 bg-rose-500/10"
                      />
                    );
                  }
                  return null;
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0 || annotations.length === 0}
        actionLabel={`Apply ${annotations.length} Edit${annotations.length === 1 ? '' : 's'} & Save`}
        onRun={handleSave}
      />
    </div>
  );
}

export function RedactPdfPanel({ files, onComplete }: ToolPanelProps) {
  const { pages, loading, previewError } = usePageCanvasPreview(files[0]);
  const [pageIndex, setPageIndex] = useState(0);
  const [regions, setRegions] = useState<RedactRegion[]>([]);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragEnd, setDragEnd] = useState<{ x: number; y: number } | null>(null);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const activePage = pages[Math.min(pageIndex, Math.max(0, pages.length - 1))];
  const pageRegions = regions.filter((r) => r.pageIndex === pageIndex);

  const finishDrag = () => {
    if (dragStart && dragEnd) {
      const xNorm = Math.min(dragStart.x, dragEnd.x);
      const yNorm = Math.min(dragStart.y, dragEnd.y);
      const wNorm = Math.max(0.04, Math.abs(dragEnd.x - dragStart.x));
      const hNorm = Math.max(0.025, Math.abs(dragEnd.y - dragStart.y));
      setRegions((prev) => [
        ...prev,
        { id: `red-${Date.now()}`, pageIndex, xNorm, yNorm, wNorm, hNorm },
      ]);
    }
    setDragStart(null);
    setDragEnd(null);
  };

  const handleRedact = async () => {
    if (!files[0] || regions.length === 0) return;
    setError(null);
    setBusy(true);
    try {
      const input = await fileToPdfInput(files[0]);
      const burned = await renderPagesWithBurnedRedactions(input.bytes, regions, (p, m) => {
        setProgress(p);
        setStatusMessage(m);
      });
      const out = await runPdfWorkerTask((api, wrapProgress) =>
        api.applyIrreversibleRedaction(
          input,
          burned,
          regions,
          wrapProgress((p, m) => {
            setProgress(60 + Math.round(p * 0.4));
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Redaction failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-50/70 p-4 text-xs text-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <p>
          <strong>Irreversible Burn-In Redaction:</strong> Pages with redaction boxes are flattened
          into raster images and document metadata is scrubbed so underlying secret text cannot be
          copied or extracted.
        </p>
      </div>

      {previewError && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          {previewError}
        </div>
      )}
      {loading && <p className="text-xs text-slate-500">Rendering page preview...</p>}

      {activePage && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>Drag across any sensitive text/area to mark for redaction</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRegions((prev) => prev.slice(0, -1))}
                disabled={regions.length === 0}
                className="rounded border px-2 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Undo Box
              </button>
              <button
                type="button"
                disabled={pageIndex === 0}
                onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                className="rounded border px-2 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Prev
              </button>
              <span>
                Page {pageIndex + 1} / {pages.length}
              </span>
              <button
                type="button"
                disabled={pageIndex >= pages.length - 1}
                onClick={() => setPageIndex((p) => Math.min(pages.length - 1, p + 1))}
                className="rounded border px-2 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Next
              </button>
            </div>
          </div>

          <div className="flex justify-center overflow-auto rounded-xl bg-slate-100 p-4 dark:bg-slate-950">
            <div
              onPointerDown={(e) => {
                const pt = getNormalizedPoint(e);
                setDragStart({ x: pt.xNorm, y: pt.yNorm });
                setDragEnd({ x: pt.xNorm, y: pt.yNorm });
              }}
              onPointerMove={(e) => {
                if (!dragStart) return;
                const pt = getNormalizedPoint(e);
                setDragEnd({ x: pt.xNorm, y: pt.yNorm });
              }}
              onPointerUp={finishDrag}
              className="relative inline-block cursor-crosshair touch-none select-none shadow-lg"
            >
              <img
                src={activePage.dataUrl}
                alt={`Redact page ${pageIndex + 1}`}
                draggable={false}
                className="max-h-[540px] w-auto"
              />
              {pageRegions.map((reg) => (
                <div
                  key={reg.id}
                  style={{
                    left: `${reg.xNorm * 100}%`,
                    top: `${reg.yNorm * 100}%`,
                    width: `${reg.wNorm * 100}%`,
                    height: `${reg.hNorm * 100}%`,
                  }}
                  className="pointer-events-none absolute bg-black/90 ring-1 ring-rose-500"
                />
              ))}
              {dragStart && dragEnd && (
                <div
                  style={{
                    left: `${Math.min(dragStart.x, dragEnd.x) * 100}%`,
                    top: `${Math.min(dragStart.y, dragEnd.y) * 100}%`,
                    width: `${Math.max(0.04, Math.abs(dragEnd.x - dragStart.x)) * 100}%`,
                    height: `${Math.max(0.025, Math.abs(dragEnd.y - dragStart.y)) * 100}%`,
                  }}
                  className="pointer-events-none absolute bg-black/60 ring-2 ring-rose-500"
                />
              )}
            </div>
          </div>
        </div>
      )}

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0 || regions.length === 0}
        actionLabel={`Permanently Redact (${regions.length} region${regions.length === 1 ? '' : 's'})`}
        onRun={handleRedact}
      />
    </div>
  );
}

export function SignPdfPanel({ files, onComplete }: ToolPanelProps) {
  const { pages } = usePageCanvasPreview(files[0]);
  const padRef = useRef<HTMLCanvasElement>(null);
  const [drawing, setDrawing] = useState(false);
  const [typedName, setTypedName] = useState('');
  const [signerName, setSignerName] = useState('');
  const [reason, setReason] = useState('Approved');
  const [embedDigestStamp, setEmbedDigestStamp] = useState(true);
  const [pageIndex, setPageIndex] = useState(0);
  const [pos, setPos] = useState({ xNorm: 0.62, yNorm: 0.82 });

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const activePage = pages[Math.min(pageIndex, Math.max(0, pages.length - 1))];

  const clearPad = () => {
    const canvas = padRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const renderTypedSignature = (name: string) => {
    setTypedName(name);
    const canvas = padRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!name.trim()) return;
    ctx.fillStyle = '#0f172a';
    ctx.font = 'italic 34px Georgia, serif';
    ctx.fillText(name, 16, 62);
  };

  const handleSign = async () => {
    if (!files[0] || !padRef.current) return;
    setError(null);
    setBusy(true);
    try {
      const sigBlob = await new Promise<Blob | null>((res) =>
        padRef.current?.toBlob(res, 'image/png'),
      );
      if (!sigBlob) throw new Error('Draw or type a signature first.');
      const sigBytes = new Uint8Array(await sigBlob.arrayBuffer());
      const input = await fileToPdfInput(files[0]);

      const out = await runPdfWorkerTask((api, wrapProgress) =>
        api.signPdfLocally(
          input,
          {
            pageIndex,
            xNorm: pos.xNorm,
            yNorm: pos.yNorm,
            wNorm: 0.28,
            hNorm: 0.09,
            signaturePngBytes: sigBytes,
            signerName: signerName || typedName || undefined,
            reason: reason || undefined,
            embedDigestStamp,
          },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signing failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 rounded-2xl border border-slate-200 bg-white p-5 lg:grid-cols-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Draw or Type Signature</span>
            <button
              type="button"
              onClick={clearPad}
              className="inline-flex items-center gap-1 text-xs text-rose-600"
            >
              <Eraser className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
          <canvas
            ref={padRef}
            width={380}
            height={100}
            onPointerDown={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ctx = e.currentTarget.getContext('2d');
              if (!ctx || rect.width === 0 || rect.height === 0) return;
              const x = (e.clientX - rect.left) * (e.currentTarget.width / rect.width);
              const y = (e.clientY - rect.top) * (e.currentTarget.height / rect.height);
              e.currentTarget.setPointerCapture(e.pointerId);
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 2.5;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(x, y);
              setDrawing(true);
            }}
            onPointerMove={(e) => {
              if (!drawing) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ctx = e.currentTarget.getContext('2d');
              if (!ctx || rect.width === 0 || rect.height === 0) return;
              const x = (e.clientX - rect.left) * (e.currentTarget.width / rect.width);
              const y = (e.clientY - rect.top) * (e.currentTarget.height / rect.height);
              ctx.lineTo(x, y);
              ctx.stroke();
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              setDrawing(false);
            }}
            onPointerCancel={() => setDrawing(false)}
            onPointerLeave={() => setDrawing(false)}
            className="w-full cursor-crosshair touch-none rounded-xl border border-slate-300 bg-white"
          />

          <input
            type="text"
            value={typedName}
            onChange={(e) => renderTypedSignature(e.target.value)}
            placeholder="Or type signature text..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="Signer name (caption)"
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason"
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={embedDigestStamp}
              onChange={(e) => setEmbedDigestStamp(e.target.checked)}
              className="rounded border-slate-300 text-rose-600"
            />
            Embed WebCrypto SHA-256 verification stamp in PDF metadata
          </label>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">Click page to position signature</span>
            {pages.length > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={pageIndex === 0}
                  onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                  className="rounded border px-2 py-0.5 disabled:opacity-40"
                >
                  Prev
                </button>
                <span>
                  {pageIndex + 1}/{pages.length}
                </span>
                <button
                  type="button"
                  disabled={pageIndex >= pages.length - 1}
                  onClick={() => setPageIndex((p) => Math.min(pages.length - 1, p + 1))}
                  className="rounded border px-2 py-0.5 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
          {activePage && (
            <div className="flex justify-center rounded-xl bg-slate-100 p-2 dark:bg-slate-950">
              <div
                onPointerDown={(e) => {
                  const pt = getNormalizedPoint(e);
                  setPos({ xNorm: Math.min(0.72, pt.xNorm), yNorm: Math.min(0.9, pt.yNorm) });
                }}
                className="relative inline-block cursor-pointer shadow"
              >
                <img
                  src={activePage.dataUrl}
                  alt="Signature target"
                  draggable={false}
                  className="max-h-72 w-auto"
                />
                <div
                  style={{
                    left: `${pos.xNorm * 100}%`,
                    top: `${pos.yNorm * 100}%`,
                    width: '28%',
                    height: '9%',
                  }}
                  className="pointer-events-none absolute flex items-center justify-center rounded border-2 border-rose-600 bg-rose-500/15 text-[10px] font-bold text-rose-700"
                >
                  SIGNATURE
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel="Sign PDF Locally"
        onRun={handleSign}
      />
    </div>
  );
}

export function PdfFormsPanel({ files, onComplete }: ToolPanelProps) {
  const [tab, setTab] = useState<'fill' | 'create'>('fill');
  const [formState, setFormState] = useState<{
    file: File | undefined;
    fields: PdfFormFieldInfo[];
  }>({ file: undefined, fields: [] });
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [flatten, setFlatten] = useState(false);

  const [newFields, setNewFields] = useState<NewFormFieldSpec[]>([
    {
      id: 'nf-1',
      pageIndex: 0,
      type: 'text',
      name: 'Applicant_Name',
      xNorm: 0.12,
      yNorm: 0.2,
      wNorm: 0.4,
      hNorm: 0.05,
      defaultValue: '',
    },
  ]);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const f = files[0];
    if (!f) return;

    (async () => {
      try {
        const input = await fileToPdfInput(f);
        const found = await runPdfWorkerTask((api) => api.inspectPdfFormFields(input));
        if (!cancelled) {
          setFormState({ file: f, fields: found });
          const init: Record<string, string | boolean> = {};
          found.forEach((fld) => {
            init[fld.name] = fld.value;
          });
          setValues(init);
        }
      } catch {
        if (!cancelled) {
          setFormState({ file: f, fields: [] });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [files]);

  const fields = files[0] && formState.file === files[0] ? formState.fields : [];

  const handleSave = async () => {
    if (!files[0]) return;
    setError(null);
    setBusy(true);
    try {
      const input = await fileToPdfInput(files[0]);
      const out = await runPdfWorkerTask((api, wrapProgress) =>
        tab === 'fill'
          ? api.fillPdfFormFields(
              input,
              values,
              flatten,
              wrapProgress((p, m) => {
                setProgress(p);
                setStatusMessage(m);
              }),
            )
          : api.addFormFieldsToPdf(
              input,
              newFields,
              wrapProgress((p, m) => {
                setProgress(p);
                setStatusMessage(m);
              }),
            ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF Form operation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FormInput className="h-4 w-4 text-violet-600" />
            <h2 className="text-sm font-semibold">Interactive AcroForm Workspace</h2>
          </div>

          <div className="flex gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setTab('fill')}
              className={`rounded-lg px-3 py-1 font-medium ${tab === 'fill' ? 'bg-rose-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}
            >
              Fill Existing ({fields.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('create')}
              className={`rounded-lg px-3 py-1 font-medium ${tab === 'create' ? 'bg-rose-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}
            >
              Add New Fields
            </button>
          </div>
        </div>

        {tab === 'fill' ? (
          fields.length === 0 ? (
            <p className="text-xs text-slate-500">
              No existing AcroForm fields detected in this PDF. Switch to &ldquo;Add New
              Fields&rdquo; to insert fillable inputs.
            </p>
          ) : (
            <div className="space-y-3">
              {fields.map((fld) => (
                <div
                  key={fld.name}
                  className="grid grid-cols-1 gap-1 sm:grid-cols-3 sm:items-center"
                >
                  <label className="text-xs font-medium">{fld.name}</label>
                  {fld.type === 'checkbox' ? (
                    <input
                      type="checkbox"
                      checked={Boolean(values[fld.name])}
                      onChange={(e) =>
                        setValues((prev) => ({ ...prev, [fld.name]: e.target.checked }))
                      }
                      className="h-4 w-4 rounded text-rose-600"
                    />
                  ) : (
                    <input
                      type="text"
                      value={String(values[fld.name] ?? '')}
                      onChange={(e) =>
                        setValues((prev) => ({ ...prev, [fld.name]: e.target.value }))
                      }
                      className="sm:col-span-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  )}
                </div>
              ))}
              <label className="inline-flex items-center gap-2 pt-2 text-xs">
                <input
                  type="checkbox"
                  checked={flatten}
                  onChange={(e) => setFlatten(e.target.checked)}
                  className="rounded text-rose-600"
                />
                Flatten form fields permanently after filling
              </label>
            </div>
          )
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() =>
                setNewFields((prev) => [
                  ...prev,
                  {
                    id: `nf-${Date.now()}`,
                    pageIndex: 0,
                    type: 'text',
                    name: `Field_${prev.length + 1}`,
                    xNorm: 0.12,
                    yNorm: Math.min(0.85, 0.2 + prev.length * 0.09),
                    wNorm: 0.35,
                    hNorm: 0.05,
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium dark:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Field Spec
            </button>
            {newFields.map((spec, idx) => (
              <div
                key={spec.id}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-xs dark:border-slate-800"
              >
                <input
                  type="text"
                  value={spec.name}
                  onChange={(e) =>
                    setNewFields((prev) =>
                      prev.map((f, i) => (i === idx ? { ...f, name: e.target.value } : f)),
                    )
                  }
                  className="rounded border px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  value={spec.type}
                  onChange={(e) =>
                    setNewFields((prev) =>
                      prev.map((f, i) =>
                        i === idx ? { ...f, type: e.target.value as 'text' | 'checkbox' } : f,
                      ),
                    )
                  }
                  className="rounded border px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="text">Text Field</option>
                  <option value="checkbox">Checkbox</option>
                </select>
                <span>Page {spec.pageIndex + 1}</span>
                <button
                  type="button"
                  onClick={() => setNewFields((prev) => prev.filter((_, i) => i !== idx))}
                  className="ml-auto text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0 || (tab === 'fill' && fields.length === 0)}
        actionLabel={tab === 'fill' ? 'Save Filled Form' : 'Add Form Fields'}
        onRun={handleSave}
      />
    </div>
  );
}

export function ComparePdfPanel({ files }: ToolPanelProps) {
  const [pageNumber, setPageNumber] = useState(1);
  const [diffSummary, setDiffSummary] = useState<{
    diffPercent: number;
    diffDataUrl: string;
    imgAUrl: string;
    imgBUrl: string;
    textDiff: TextLineDiffEntry[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCompare = async () => {
    if (files.length < 2) {
      setError('Select 2 PDF files above to compare.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const bytesA = new Uint8Array(await files[0]!.arrayBuffer());
      const bytesB = new Uint8Array(await files[1]!.arrayBuffer());

      const [renderA, renderB, contentA, contentB] = await Promise.all([
        renderSinglePageToRgba(bytesA, pageNumber, 1.15),
        renderSinglePageToRgba(bytesB, pageNumber, 1.15),
        extractPdfStructuredContent(bytesA),
        extractPdfStructuredContent(bytesB),
      ]);

      const minW = Math.min(renderA.width, renderB.width);
      const minH = Math.min(renderA.height, renderB.height);
      const cropRgba = (src: Uint8ClampedArray, srcW: number) => {
        if (srcW === minW && src.length === minW * minH * 4) return src;
        const out = new Uint8ClampedArray(minW * minH * 4);
        for (let y = 0; y < minH; y++) {
          out.set(src.subarray(y * srcW * 4, (y * srcW + minW) * 4), y * minW * 4);
        }
        return out;
      };

      const diff = computePagePixelDiff(
        cropRgba(renderA.rgba, renderA.width),
        cropRgba(renderB.rgba, renderB.width),
        minW,
        minH,
      );

      const canvas = document.createElement('canvas');
      canvas.width = minW;
      canvas.height = minH;
      const ctx = canvas.getContext('2d')!;
      const imgData = new ImageData(new Uint8ClampedArray(diff.diffRgba), minW, minH);
      ctx.putImageData(imgData, 0, 0);
      const diffDataUrl = canvas.toDataURL('image/png');
      canvas.width = 0;
      canvas.height = 0;

      const textA = contentA[pageNumber - 1]?.fullText ?? '';
      const textB = contentB[pageNumber - 1]?.fullText ?? '';

      setDiffSummary({
        diffPercent: diff.diffPercent,
        diffDataUrl,
        imgAUrl: renderA.dataUrl,
        imgBUrl: renderB.dataUrl,
        textDiff: computeLineDiff(textA, textB),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileDiff className="h-4 w-4 text-violet-600" />
            <h2 className="text-sm font-semibold">Visual Pixel Diff &amp; Text Comparison</h2>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <span>Compare Page #</span>
            <input
              type="number"
              min={1}
              value={pageNumber}
              onChange={(e) => setPageNumber(Math.max(1, Number(e.target.value) || 1))}
              className="w-20 rounded-lg border px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
        </div>

        {diffSummary && (
          <div className="mt-4 space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <p className="text-xs font-semibold">
              Visual Difference on Page {pageNumber}:{' '}
              <span className="text-rose-600">{diffSummary.diffPercent}% changed pixels</span>
            </p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <p className="mb-1 text-[11px] font-medium">File 1</p>
                <img src={diffSummary.imgAUrl} alt="File 1" className="rounded border shadow-sm" />
              </div>
              <div>
                <p className="mb-1 text-[11px] font-medium">File 2</p>
                <img src={diffSummary.imgBUrl} alt="File 2" className="rounded border shadow-sm" />
              </div>
              <div>
                <p className="mb-1 text-[11px] font-medium text-rose-600">Pixel Diff Overlay</p>
                <img
                  src={diffSummary.diffDataUrl}
                  alt="Pixel diff"
                  className="rounded border bg-white shadow-sm"
                />
              </div>
            </div>

            <div className="max-h-48 overflow-auto rounded-xl bg-slate-50 p-3 font-mono text-xs dark:bg-slate-950">
              {diffSummary.textDiff.map((entry, idx) => (
                <div
                  key={idx}
                  className={
                    entry.kind === 'added'
                      ? 'text-emerald-600'
                      : entry.kind === 'removed'
                        ? 'text-rose-600'
                        : 'text-slate-500'
                  }
                >
                  {entry.kind === 'added' ? '+ ' : entry.kind === 'removed' ? '- ' : '  '}
                  {entry.text}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ActionFooter
        busy={busy}
        progress={busy ? 50 : 0}
        statusMessage="Comparing pages locally..."
        error={error}
        disabled={files.length < 2}
        actionLabel="Compare 2 PDFs"
        onRun={handleCompare}
      />
    </div>
  );
}
