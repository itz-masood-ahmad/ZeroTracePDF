import { useEffect, useState } from 'react';
import { FileCheck, Layers, LayoutGrid, Shield, Stamp } from 'lucide-react';
import type {
  FlattenPdfOptions,
  MetadataFields,
  MetadataInspectResult,
  NupImpositionOptions,
} from '@zerotracepdf/pdf-core';
import { fileToPdfInput, runPdfWorkerTask } from '../../lib/pdf-client.js';
import { renderPdfPagesToImages } from '../../lib/pdf-render.js';
import { ActionFooter } from './ActionFooter.js';
import type { ToolPanelProps } from './SecurityToolPanels.js';

export function MetadataScrubPanel({ files, onComplete }: ToolPanelProps) {
  const targetFile = files[0];
  const fileKey = targetFile
    ? `${targetFile.name}-${targetFile.size}-${targetFile.lastModified}`
    : '';

  const [inspectState, setInspectState] = useState<{
    fileKey: string;
    result: MetadataInspectResult | null;
    error: string | null;
  } | null>(null);

  const [mode, setMode] = useState<'scrub' | 'edit'>('scrub');
  const [deepRewrite, setDeepRewrite] = useState(true);
  const [draftKey, setDraftKey] = useState('');
  const [fields, setFields] = useState<MetadataFields>({
    title: '',
    author: '',
    subject: '',
    keywords: '',
    creator: '',
    producer: '',
  });

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!targetFile) return;
    let cancelled = false;

    void fileToPdfInput(targetFile)
      .then((input) => runPdfWorkerTask((api) => api.inspectPdfMetadata(input)))
      .then((res) => {
        if (cancelled) return;
        setInspectState({ fileKey, result: res, error: null });
        if (draftKey !== fileKey) {
          setDraftKey(fileKey);
          setFields(res.fields);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setInspectState({
          fileKey,
          result: null,
          error: err instanceof Error ? err.message : 'Unable to inspect metadata.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [draftKey, fileKey, targetFile]);

  const activeInspect = inspectState?.fileKey === fileKey ? inspectState : null;

  const handleRun = async () => {
    if (!targetFile) return;
    setError(null);
    setBusy(true);
    setProgress(15);

    try {
      const input = await fileToPdfInput(targetFile);
      const out = await runPdfWorkerTask((api, wrapProgress) =>
        api.updateOrScrubMetadata(
          input,
          mode === 'scrub' ? { mode: 'scrub', deepRewrite } : { mode: 'edit', fields },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Metadata operation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold">PDF Metadata &amp; XMP Privacy Inspector</h2>
          </div>

          {activeInspect?.result && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                activeInspect.result.hasXmpMetadata
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {activeInspect.result.hasXmpMetadata ? 'XMP Stream Detected' : 'No XMP Stream Found'}
            </span>
          )}
        </div>

        {activeInspect?.error && (
          <p className="mb-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            {activeInspect.error}
          </p>
        )}

        <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setMode('scrub')}
            className={`rounded-xl border p-3 text-left transition ${
              mode === 'scrub'
                ? 'border-emerald-500 bg-emerald-500/5 ring-1 ring-emerald-500/30'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <p className="text-xs font-semibold">One-Click Zero-Trace Scrub</p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Wipes Author, Title, Creator, Producer, timestamps, and deletes hidden XMP XML
              streams.
            </p>
          </button>
          <button
            type="button"
            onClick={() => setMode('edit')}
            className={`rounded-xl border p-3 text-left transition ${
              mode === 'edit'
                ? 'border-rose-500 bg-rose-500/5 ring-1 ring-rose-500/30'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <p className="text-xs font-semibold">Edit Document Metadata</p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Set clean Title, Author, Subject, and Keywords locally.
            </p>
          </button>
        </div>

        {mode === 'scrub' ? (
          <div className="space-y-3">
            {activeInspect?.result && (
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950">
                <div>
                  <span className="text-slate-500">Title:</span>{' '}
                  <strong>{activeInspect.result.fields.title || '(none)'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Author:</span>{' '}
                  <strong>{activeInspect.result.fields.author || '(none)'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Creator:</span>{' '}
                  <strong>{activeInspect.result.fields.creator || '(none)'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Producer:</span>{' '}
                  <strong>{activeInspect.result.fields.producer || '(none)'}</strong>
                </div>
              </div>
            )}

            <label className="inline-flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={deepRewrite}
                onChange={(e) => setDeepRewrite(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              Deep-rewrite objects via QPDF WASM so orphaned metadata tables are completely removed
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(
              [
                ['title', 'Title'],
                ['author', 'Author'],
                ['subject', 'Subject'],
                ['keywords', 'Keywords (comma-separated)'],
                ['creator', 'Creator App'],
                ['producer', 'Producer'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="mb-1 block text-xs font-medium">{label}</label>
                <input
                  type="text"
                  value={fields[key]}
                  onChange={(e) => setFields((prev) => ({ ...prev, [key]: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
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
        disabled={!targetFile}
        actionLabel={mode === 'scrub' ? 'Scrub All Metadata & XMP' : 'Save Updated Metadata'}
        onRun={handleRun}
      />
    </div>
  );
}

export function FlattenPdfPanel({ files, onComplete }: ToolPanelProps) {
  const [mode, setMode] = useState<FlattenPdfOptions['mode']>('acroform');
  const [stripScripts, setStripScripts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleFlatten = async () => {
    if (!files[0]) return;
    setError(null);
    setBusy(true);
    setProgress(10);

    try {
      const input = await fileToPdfInput(files[0]);
      let visualPages:
        Array<{ pngBytes: Uint8Array; widthPt: number; heightPt: number }> | undefined;

      if (mode === 'visual') {
        const rendered = await renderPdfPagesToImages(
          input.bytes,
          input.name,
          'image/png',
          0.95,
          1.75,
          (p, m) => {
            setProgress(Math.round(p * 0.6));
            setStatusMessage(m);
          },
        );
        visualPages = rendered.map((img) => ({
          pngBytes: img.bytes,
          widthPt: 595.28,
          heightPt: 841.89,
        }));
      }

      const out = await runPdfWorkerTask((api, wrapProgress) =>
        api.flattenPdf(
          input,
          { mode, stripScripts },
          wrapProgress((p, m) => {
            setProgress(mode === 'visual' ? 60 + Math.round(p * 0.4) : p);
            setStatusMessage(m);
          }),
          visualPages,
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Flatten operation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <Layers className="h-4 w-4 text-emerald-600" />
          <h2 className="text-sm font-semibold">Flatten Mode</h2>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setMode('acroform')}
            className={`rounded-xl border p-3 text-left transition ${
              mode === 'acroform'
                ? 'border-rose-500 bg-rose-500/5 ring-1 ring-rose-500/30'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <p className="text-xs font-semibold">Vector AcroForm &amp; Trigger Flatten</p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Locks interactive form inputs &amp; strips embedded PDF JS triggers while keeping
              sharp vector text.
            </p>
          </button>
          <button
            type="button"
            onClick={() => setMode('visual')}
            className={`rounded-xl border p-3 text-left transition ${
              mode === 'visual'
                ? 'border-rose-500 bg-rose-500/5 ring-1 ring-rose-500/30'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <p className="text-xs font-semibold">Full Visual Burn-In (Zero Layers)</p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Rasterizes every page into a flat uneditable bitmap image layer.
            </p>
          </button>
        </div>

        {mode === 'acroform' && (
          <label className="mt-4 inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={stripScripts}
              onChange={(e) => setStripScripts(e.target.checked)}
              className="rounded border-slate-300 text-rose-600"
            />
            Strip OpenAction and Additional-Action (AA) JavaScript triggers
          </label>
        )}
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel="Flatten PDF"
        onRun={handleFlatten}
      />
    </div>
  );
}

export function BatesNumberingPanel({ files, onComplete }: ToolPanelProps) {
  const [prefix, setPrefix] = useState('EX-');
  const [suffix, setSuffix] = useState('');
  const [startNumber, setStartNumber] = useState(1);
  const [digits, setDigits] = useState(6);
  const [topLeft, setTopLeft] = useState('');
  const [topCenter, setTopCenter] = useState('');
  const [topRight, setTopRight] = useState('Page {page} of {pages}');
  const [bottomLeft, setBottomLeft] = useState('CONFIDENTIAL');
  const [bottomCenter, setBottomCenter] = useState('');
  const [bottomRight, setBottomRight] = useState('{bates}');
  const [fontSize, setFontSize] = useState(10);
  const [colorHex, setColorHex] = useState('#1e293b');

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleRun = async () => {
    if (!files[0]) return;
    setError(null);
    setBusy(true);
    try {
      const input = await fileToPdfInput(files[0]);
      const out = await runPdfWorkerTask((api, wrapProgress) =>
        api.addBatesAndHeaderFooter(
          input,
          {
            prefix,
            suffix,
            startNumber,
            digits,
            topLeft,
            topCenter,
            topRight,
            bottomLeft,
            bottomCenter,
            bottomRight,
            fontSize,
            margin: 18,
            colorHex,
            opacity: 0.9,
          },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bates stamping failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <Stamp className="h-4 w-4 text-violet-600" />
          <h2 className="text-sm font-semibold">Bates Format &amp; Header / Footer Slots</h2>
        </div>

        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
          Tokens supported in any slot: <code>{'{bates}'}</code>, <code>{'{page}'}</code>,{' '}
          <code>{'{pages}'}</code>. Example Bates code:{' '}
          <strong>
            {prefix}
            {String(startNumber).padStart(digits, '0')}
            {suffix}
          </strong>
        </p>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium">Prefix</label>
            <input
              type="text"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Suffix</label>
            <input
              type="text"
              value={suffix}
              onChange={(e) => setSuffix(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Start #</label>
            <input
              type="number"
              min={0}
              value={startNumber}
              onChange={(e) => setStartNumber(Math.max(0, Number(e.target.value) || 0))}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Zero Pad</label>
            <input
              type="number"
              min={1}
              max={12}
              value={digits}
              onChange={(e) => setDigits(Math.min(12, Math.max(1, Number(e.target.value) || 6)))}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Font / Color</label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={6}
                max={36}
                value={fontSize}
                onChange={(e) => setFontSize(Math.max(6, Number(e.target.value) || 10))}
                className="w-16 rounded-xl border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="color"
                value={colorHex}
                onChange={(e) => setColorHex(e.target.value)}
                className="h-9 w-9 cursor-pointer rounded-lg border border-slate-300 bg-white p-0.5 dark:border-slate-700"
              />
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <input
            type="text"
            placeholder="Top Left"
            value={topLeft}
            onChange={(e) => setTopLeft(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            placeholder="Top Center"
            value={topCenter}
            onChange={(e) => setTopCenter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            placeholder="Top Right"
            value={topRight}
            onChange={(e) => setTopRight(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            placeholder="Bottom Left"
            value={bottomLeft}
            onChange={(e) => setBottomLeft(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            placeholder="Bottom Center"
            value={bottomCenter}
            onChange={(e) => setBottomCenter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            placeholder="Bottom Right"
            value={bottomRight}
            onChange={(e) => setBottomRight(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel="Apply Bates & Headers"
        onRun={handleRun}
      />
    </div>
  );
}

export function NupBookletPanel({ files, onComplete }: ToolPanelProps) {
  const [mode, setMode] = useState<NupImpositionOptions['mode']>('2-up');
  const [pageSize, setPageSize] = useState<'a4' | 'letter'>('a4');
  const [marginPt, setMarginPt] = useState(12);
  const [drawBorders, setDrawBorders] = useState(true);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleRun = async () => {
    if (!files[0]) return;
    setError(null);
    setBusy(true);
    try {
      const input = await fileToPdfInput(files[0]);
      const out = await runPdfWorkerTask((api, wrapProgress) =>
        api.imposeNupOrBooklet(
          input,
          { mode, pageSize, marginPt, drawBorders },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'N-Up imposition failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <LayoutGrid className="h-4 w-4 text-rose-600" />
          <h2 className="text-sm font-semibold">Layout &amp; Booklet Imposition</h2>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { id: '2-up', title: '2-Up Sheet', desc: '2 pages side by side' },
            { id: '4-up', title: '4-Up Grid', desc: '2 × 2 pages per sheet' },
            { id: '6-up', title: '6-Up Grid', desc: '3 × 2 handout layout' },
            { id: 'booklet', title: 'Saddle Booklet', desc: 'Foldable duplex order' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id as NupImpositionOptions['mode'])}
              className={`rounded-xl border p-3 text-left transition ${
                mode === opt.id
                  ? 'border-rose-500 bg-rose-500/5 ring-1 ring-rose-500/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <p className="text-xs font-semibold">{opt.title}</p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 text-xs">
            <FileCheck className="h-4 w-4 text-slate-400" />
            <select
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value as 'a4' | 'letter')}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="a4">A4 Sheet</option>
              <option value="letter">US Letter Sheet</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <span>Margin (pt):</span>
            <input
              type="number"
              min={4}
              max={60}
              value={marginPt}
              onChange={(e) => setMarginPt(Math.max(4, Number(e.target.value) || 12))}
              className="w-16 rounded-xl border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={drawBorders}
              onChange={(e) => setDrawBorders(e.target.checked)}
              className="rounded border-slate-300 text-rose-600"
            />
            Draw light tile borders
          </label>
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel={`Generate ${mode === 'booklet' ? 'Booklet PDF' : `${mode} PDF`}`}
        onRun={handleRun}
      />
    </div>
  );
}
