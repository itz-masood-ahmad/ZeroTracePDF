import { useState } from 'react';
import type {
  ImagesToPdfOptions,
  PageNumbersOptions,
  WatermarkOptions,
} from '@zerotracepdf/pdf-core';
import { fileToPdfInput, imageFileToPdfInput, runPdfWorkerTask } from '../../lib/pdf-client.js';
import { renderPdfPagesToImages } from '../../lib/pdf-render.js';
import { ActionFooter } from './ActionFooter.js';
import type { ToolPanelProps } from './SecurityToolPanels.js';

export function RotatePdfPanel({ files, onComplete }: ToolPanelProps) {
  const [angle, setAngle] = useState<90 | 180 | 270>(90);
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
        api.rotatePdf(
          input,
          { angle },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rotation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
          Clockwise Rotation Angle
        </label>
        <div className="flex flex-wrap gap-2">
          {([90, 180, 270] as const).map((deg) => (
            <button
              key={deg}
              type="button"
              onClick={() => setAngle(deg)}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                angle === deg
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {deg}° Clockwise
            </button>
          ))}
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel="Rotate PDF"
        onRun={handleRun}
      />
    </div>
  );
}

export function CropPdfPanel({ files, onComplete }: ToolPanelProps) {
  const [unit, setUnit] = useState<'pt' | 'percent'>('pt');
  const [marginTop, setMarginTop] = useState(24);
  const [marginRight, setMarginRight] = useState(24);
  const [marginBottom, setMarginBottom] = useState(24);
  const [marginLeft, setMarginLeft] = useState(24);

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
        api.cropPdf(
          input,
          { marginTop, marginRight, marginBottom, marginLeft, unit },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Crop failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Crop Margins</h2>
          <div className="flex gap-1 text-xs">
            {(['pt', 'percent'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUnit(u)}
                className={`rounded-lg px-2.5 py-1 font-medium ${
                  unit === u
                    ? 'bg-rose-600 text-white'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {u === 'pt' ? 'Points (pt)' : 'Percent (%)'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: 'Top', val: marginTop, set: setMarginTop },
            { label: 'Right', val: marginRight, set: setMarginRight },
            { label: 'Bottom', val: marginBottom, set: setMarginBottom },
            { label: 'Left', val: marginLeft, set: setMarginLeft },
          ].map((edge) => (
            <div key={edge.label}>
              <label className="mb-1 block text-xs font-medium">
                {edge.label} ({unit})
              </label>
              <input
                type="number"
                min={0}
                value={edge.val}
                onChange={(e) => edge.set(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          ))}
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel="Crop PDF"
        onRun={handleRun}
      />
    </div>
  );
}

export function WatermarkPdfPanel({ files, onComplete }: ToolPanelProps) {
  const [text, setText] = useState('CONFIDENTIAL');
  const [position, setPosition] = useState<WatermarkOptions['position']>('center');
  const [fontSize, setFontSize] = useState(42);
  const [opacity, setOpacity] = useState(0.3);
  const [rotation, setRotation] = useState(45);
  const [colorHex, setColorHex] = useState('#e11d48');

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
        api.watermarkPdf(
          input,
          { text, position, fontSize, opacity, rotation, colorHex },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Watermark failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium">Watermark Text</label>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">Placement</label>
          <select
            value={position}
            onChange={(e) => setPosition(e.target.value as WatermarkOptions['position'])}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="center">Center</option>
            <option value="tiled">Tiled Grid</option>
            <option value="top-left">Top Left</option>
            <option value="bottom-right">Bottom Right</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">Font Size ({fontSize}pt)</label>
          <input
            type="range"
            min={12}
            max={96}
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
            className="w-full accent-rose-600"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">
            Opacity ({Math.round(opacity * 100)}%)
          </label>
          <input
            type="range"
            min={0.05}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
            className="w-full accent-rose-600"
          />
        </div>

        <div className="flex items-end gap-3">
          <div className="flex-1">
            <label className="mb-1 block text-xs font-medium">Angle ({rotation}°)</label>
            <input
              type="number"
              value={rotation}
              onChange={(e) => setRotation(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Color</label>
            <input
              type="color"
              value={colorHex}
              onChange={(e) => setColorHex(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded-lg border border-slate-300 bg-transparent p-0.5"
            />
          </div>
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0 || !text.trim()}
        actionLabel="Apply Watermark"
        onRun={handleRun}
      />
    </div>
  );
}

export function PageNumbersPanel({ files, onComplete }: ToolPanelProps) {
  const [position, setPosition] = useState<PageNumbersOptions['position']>('bottom-center');
  const [format, setFormat] = useState<PageNumbersOptions['format']>('n-of-total');
  const [startNumber, setStartNumber] = useState(1);
  const [fontSize, setFontSize] = useState(11);
  const [margin, setMargin] = useState(20);
  const [skipFirstPage, setSkipFirstPage] = useState(false);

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
        api.addPageNumbers(
          input,
          { position, format, startNumber, fontSize, margin, skipFirstPage },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add page numbers.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label className="mb-1 block text-xs font-medium">Position</label>
          <select
            value={position}
            onChange={(e) => setPosition(e.target.value as PageNumbersOptions['position'])}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="bottom-center">Bottom Center</option>
            <option value="bottom-right">Bottom Right</option>
            <option value="bottom-left">Bottom Left</option>
            <option value="top-center">Top Center</option>
            <option value="top-right">Top Right</option>
            <option value="top-left">Top Left</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">Format</label>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as PageNumbersOptions['format'])}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="n-of-total">1 of N</option>
            <option value="page-n">Page 1</option>
            <option value="n">1</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">Starting Number</label>
          <input
            type="number"
            min={1}
            value={startNumber}
            onChange={(e) => setStartNumber(Math.max(1, Number(e.target.value) || 1))}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">Font Size (pt)</label>
          <input
            type="number"
            min={6}
            max={48}
            value={fontSize}
            onChange={(e) => setFontSize(Math.max(6, Number(e.target.value) || 11))}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">Margin (pt)</label>
          <input
            type="number"
            min={8}
            value={margin}
            onChange={(e) => setMargin(Math.max(8, Number(e.target.value) || 20))}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="flex items-end">
          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={skipFirstPage}
              onChange={(e) => setSkipFirstPage(e.target.checked)}
              className="rounded border-slate-300 text-rose-600"
            />
            Skip cover / first page
          </label>
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel="Add Page Numbers"
        onRun={handleRun}
      />
    </div>
  );
}

export function ImagesToPdfPanel({ files, onComplete }: ToolPanelProps) {
  const [pageSize, setPageSize] = useState<ImagesToPdfOptions['pageSize']>('a4');
  const [orientation, setOrientation] = useState<ImagesToPdfOptions['orientation']>('auto');
  const [marginPt, setMarginPt] = useState(16);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleRun = async () => {
    setError(null);
    setBusy(true);
    try {
      const normalized = await Promise.all(files.map(imageFileToPdfInput));
      const out = await runPdfWorkerTask((api, wrapProgress) =>
        api.imagesToPdf(
          normalized,
          { pageSize, orientation, marginPt },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label className="mb-1 block text-xs font-medium">Page Size</label>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(e.target.value as ImagesToPdfOptions['pageSize'])}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="a4">A4</option>
            <option value="letter">US Letter</option>
            <option value="fit">Fit to Image Size</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">Orientation</label>
          <select
            value={orientation}
            onChange={(e) => setOrientation(e.target.value as ImagesToPdfOptions['orientation'])}
            disabled={pageSize === 'fit'}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="auto">Auto (Match Image)</option>
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">Margin ({marginPt}pt)</label>
          <input
            type="number"
            min={0}
            value={marginPt}
            onChange={(e) => setMarginPt(Math.max(0, Number(e.target.value) || 0))}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel={`Convert ${files.length || ''} Images to PDF`}
        onRun={handleRun}
      />
    </div>
  );
}

export function PdfToImagesPanel({ files, onComplete }: ToolPanelProps) {
  const [format, setFormat] = useState<'image/jpeg' | 'image/png'>('image/jpeg');
  const [scale, setScale] = useState(2);
  const [quality, setQuality] = useState(0.9);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleRun = async () => {
    if (!files[0]) return;
    setError(null);
    setBusy(true);
    try {
      const bytes = new Uint8Array(await files[0].arrayBuffer());
      const outputs = await renderPdfPagesToImages(
        bytes,
        files[0].name,
        format,
        quality,
        scale,
        (p, m) => {
          setProgress(p);
          setStatusMessage(m);
        },
      );
      onComplete(outputs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF rendering failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label className="mb-1 block text-xs font-medium">Image Format</label>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as 'image/jpeg' | 'image/png')}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="image/jpeg">JPG (Smaller Size)</option>
            <option value="image/png">PNG (Lossless Sharp Text)</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">Resolution Scale</label>
          <select
            value={scale}
            onChange={(e) => setScale(Number(e.target.value))}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value={1}>Standard (~72 DPI)</option>
            <option value={2}>High (~150 DPI)</option>
            <option value={3}>Print (~220+ DPI)</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">
            JPEG Quality ({Math.round(quality * 100)}%)
          </label>
          <input
            type="range"
            min={0.5}
            max={1}
            step={0.05}
            disabled={format === 'image/png'}
            value={quality}
            onChange={(e) => setQuality(Number(e.target.value))}
            className="w-full accent-rose-600 disabled:opacity-40"
          />
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel="Convert Pages to Images"
        onRun={handleRun}
      />
    </div>
  );
}
