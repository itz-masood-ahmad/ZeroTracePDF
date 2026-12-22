import { useState } from 'react';
import { Minimize2, ScanLine } from 'lucide-react';
import type { CompressPreset, PdfOutputFile } from '@zerotracepdf/pdf-core';
import {
  fileToPdfInput,
  formatBytes,
  runPdfWorkerTask,
  triggerLocalDownload,
} from '../../lib/pdf-client.js';
import { rasterizePdfPagesForCompression, runLocalTesseractOcr } from '../../lib/pdf-render.js';
import { ActionFooter } from './ActionFooter.js';
import type { ToolPanelProps } from './SecurityToolPanels.js';

export function CompressPdfPanel({ files, onComplete }: ToolPanelProps) {
  const [preset, setPreset] = useState<CompressPreset>('recommended');
  const [stripMetadata, setStripMetadata] = useState(true);
  const [stats, setStats] = useState<
    Array<{ name: string; original: number; compressed: number; savedPercent: number }>
  >([]);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleCompress = async () => {
    if (files.length === 0) return;
    setError(null);
    setStats([]);
    setBusy(true);
    setProgress(5);

    try {
      const inputs = await Promise.all(files.map(fileToPdfInput));
      const outputs: PdfOutputFile[] = [];
      const nextStats: typeof stats = [];

      for (let i = 0; i < inputs.length; i++) {
        const input = inputs[i]!;
        let rasterized:
          Array<{ jpegBytes: Uint8Array; widthPt: number; heightPt: number }> | undefined;

        if (preset !== 'low') {
          const scale = preset === 'extreme' ? 1.0 : 1.45;
          const quality = preset === 'extreme' ? 0.52 : 0.72;
          rasterized = await rasterizePdfPagesForCompression(
            input.bytes,
            scale,
            quality,
            (p, msg) => {
              setProgress(Math.round(((i + p / 100) / inputs.length) * 100));
              setStatusMessage(inputs.length > 1 ? `[${i + 1}/${inputs.length}] ${msg}` : msg);
            },
          );
        }

        const res = await runPdfWorkerTask((api, wrapProgress) =>
          api.compressPdf(
            input,
            { preset, stripMetadata },
            wrapProgress((p, msg) => {
              const overall = Math.round(((i + (60 + p * 0.4) / 100) / inputs.length) * 100);
              setProgress(overall);
              setStatusMessage(msg);
            }),
            rasterized,
          ),
        );

        outputs.push(res.output);
        nextStats.push({
          name: input.name,
          original: res.originalBytes,
          compressed: res.compressedBytes,
          savedPercent: res.savedPercent,
        });
      }

      setStats(nextStats);
      onComplete(outputs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Compression failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <Minimize2 className="h-4 w-4 text-teal-600" />
          <h2 className="text-sm font-semibold">Compression Level</h2>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {[
            {
              id: 'low',
              title: 'Low (Lossless)',
              desc: 'Compacts QPDF object streams without re-encoding images.',
            },
            {
              id: 'recommended',
              title: 'Recommended',
              desc: 'Balanced 150 DPI image recompression + stream compaction.',
            },
            {
              id: 'extreme',
              title: 'Extreme',
              desc: 'Aggressive 72 DPI scan downsampling for maximum size reduction.',
            },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPreset(opt.id as CompressPreset)}
              className={`rounded-xl border p-3 text-left transition ${
                preset === opt.id
                  ? 'border-rose-500 bg-rose-500/5 ring-1 ring-rose-500/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <p className="text-xs font-semibold">{opt.title}</p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
            </button>
          ))}
        </div>

        <label className="mt-4 inline-flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={stripMetadata}
            onChange={(e) => setStripMetadata(e.target.checked)}
            className="rounded border-slate-300 text-rose-600"
          />
          Strip document author/producer metadata for smaller size &amp; higher privacy
        </label>

        {stats.length > 0 && (
          <ul className="mt-4 space-y-1.5 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
            {stats.map((s, idx) => (
              <li key={idx} className="flex items-center justify-between">
                <span className="truncate font-medium">{s.name}</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatBytes(s.original)} → {formatBytes(s.compressed)} ({s.savedPercent}% saved)
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel={files.length > 1 ? `Compress ${files.length} PDFs` : 'Compress PDF'}
        onRun={handleCompress}
      />
    </div>
  );
}

export function OcrPdfPanel({ files, onComplete }: ToolPanelProps) {
  const [customLangFile, setCustomLangFile] = useState<File | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleOcr = async () => {
    if (!files[0]) return;
    setError(null);
    setExtractedText('');
    setBusy(true);
    setProgress(5);

    try {
      const input = await fileToPdfInput(files[0]);
      const customLangBytes = customLangFile
        ? new Uint8Array(await customLangFile.arrayBuffer())
        : undefined;
      const ocrPages = await runLocalTesseractOcr(
        input.bytes,
        (p, msg) => {
          setProgress(p);
          setStatusMessage(msg);
        },
        customLangBytes,
      );

      const res = await runPdfWorkerTask((api, wrapProgress) =>
        api.embedOcrTextLayer(
          input,
          ocrPages,
          wrapProgress((p, msg) => {
            setProgress(80 + Math.round(p * 0.2));
            setStatusMessage(msg);
          }),
        ),
      );

      setExtractedText(res.extractedText);
      onComplete([res.pdf]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Local OCR failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-2 flex items-center gap-2">
          <ScanLine className="h-4 w-4 text-teal-600" />
          <h2 className="text-sm font-semibold">100% Offline Tesseract WASM OCR</h2>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          OCR engine and bundled English model run offline with zero CDN calls. Optionally load any
          local Tesseract <code>.traineddata</code> or <code>.traineddata.gz</code> file for 100+
          languages privately:
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
          <input
            type="file"
            accept=".traineddata,.gz"
            onChange={(e) => setCustomLangFile(e.target.files?.[0] ?? null)}
            className="text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white dark:file:bg-rose-600"
          />
          <span className="text-slate-500 dark:text-slate-400">
            Active model:{' '}
            <strong>{customLangFile ? customLangFile.name : 'Bundled English (eng)'}</strong>
          </span>
        </div>

        {extractedText && (
          <div className="mt-4 space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Extracted Text Preview</span>
              <button
                type="button"
                onClick={() =>
                  triggerLocalDownload({
                    name: `${files[0]?.name.replace(/\.pdf$/i, '') || 'ocr'}-text.txt`,
                    bytes: new TextEncoder().encode(extractedText),
                    mimeType: 'text/plain; charset=utf-8',
                  })
                }
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Download .txt
              </button>
            </div>
            <textarea
              readOnly
              rows={6}
              value={extractedText}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-950"
            />
          </div>
        )}
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel="Run Local OCR & Make Searchable"
        onRun={handleOcr}
      />
    </div>
  );
}
