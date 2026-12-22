import { useEffect, useState } from 'react';
import type { PdfOutputFile, SplitOptions } from '@zerotracepdf/pdf-core';
import { fileToPdfInput, runPdfWorkerTask } from '../../lib/pdf-client.js';
import { renderPdfThumbnails, type PdfPreviewResult } from '../../lib/pdf-render.js';
import { PagePreviewGrid, type OrganizedPageItem } from '../PagePreviewGrid.js';
import { ActionFooter } from './ActionFooter.js';
import type { ToolPanelProps } from './SecurityToolPanels.js';

export function MergePdfPanel({ files, onComplete }: ToolPanelProps) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleMerge = async () => {
    setError(null);
    setBusy(true);
    try {
      const inputs = await Promise.all(files.map(fileToPdfInput));
      const out = await runPdfWorkerTask((api, wrapProgress) =>
        api.mergePdfs(
          inputs,
          {},
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to merge PDFs.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        Arrange file order above using the up/down arrows, then click <strong>Merge PDFs</strong>.
      </div>
      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length < 2}
        actionLabel={`Merge ${files.length} PDFs`}
        onRun={handleMerge}
      />
    </div>
  );
}

export function SplitPdfPanel({
  files,
  onComplete,
  defaultMode = 'ranges',
}: ToolPanelProps & { defaultMode?: 'ranges' | 'every-n' | 'all-pages' | 'by-size' }) {
  const [mode, setMode] = useState<'ranges' | 'every-n' | 'all-pages' | 'by-size'>(defaultMode);
  const [ranges, setRanges] = useState('1-2');
  const [interval, setInterval] = useState(1);
  const [maxSizeMb, setMaxSizeMb] = useState(2);
  const [mergeGroups, setMergeGroups] = useState(false);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSplit = async () => {
    if (!files[0]) return;
    setError(null);
    setBusy(true);
    try {
      const input = await fileToPdfInput(files[0]);
      const options: SplitOptions =
        mode === 'ranges'
          ? { mode: 'ranges', ranges, mergeGroups }
          : mode === 'every-n'
            ? { mode: 'every-n', interval }
            : mode === 'by-size'
              ? { mode: 'by-size', maxSizeMb }
              : { mode: 'all-pages' };

      const outputs = await runPdfWorkerTask((api, wrapProgress) =>
        api.splitPdf(
          input,
          options,
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete(outputs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to split PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-4">
          {[
            { id: 'ranges', label: 'Custom Ranges', desc: 'e.g. 1-3, 4-6, 8' },
            { id: 'every-n', label: 'Fixed Interval', desc: 'Split every N pages' },
            { id: 'by-size', label: 'Max File Size', desc: 'Under X MB per part' },
            { id: 'all-pages', label: 'All Single Pages', desc: 'One PDF per page' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id as typeof mode)}
              className={`rounded-xl border p-3 text-left transition ${
                mode === item.id
                  ? 'border-rose-500 bg-rose-500/5 ring-1 ring-rose-500/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <p className="text-xs font-semibold">{item.label}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.desc}</p>
            </button>
          ))}
        </div>

        {mode === 'ranges' && (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium">
                Page Ranges (comma-separated)
              </label>
              <input
                type="text"
                value={ranges}
                onChange={(e) => setRanges(e.target.value)}
                placeholder="1-3, 4-6, 7"
                className="w-full max-w-md rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={mergeGroups}
                onChange={(e) => setMergeGroups(e.target.checked)}
                className="rounded border-slate-300 text-rose-600"
              />
              Merge all extracted ranges into a single PDF
            </label>
          </div>
        )}

        {mode === 'every-n' && (
          <div>
            <label className="mb-1 block text-xs font-medium">Pages per split file</label>
            <input
              type="number"
              min={1}
              value={interval}
              onChange={(e) => setInterval(Math.max(1, Number(e.target.value) || 1))}
              className="w-32 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        )}

        {mode === 'by-size' && (
          <div className="space-y-2.5">
            <label className="block text-xs font-medium">Maximum size per split PDF (MB)</label>
            <div className="flex flex-wrap items-center gap-2">
              {[0.5, 1, 2, 5, 10].map((presetMb) => (
                <button
                  key={presetMb}
                  type="button"
                  onClick={() => setMaxSizeMb(presetMb)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                    maxSizeMb === presetMb
                      ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {presetMb} MB
                </button>
              ))}
              <input
                type="number"
                min={0.05}
                max={100}
                step={0.1}
                value={maxSizeMb}
                onChange={(e) => setMaxSizeMb(Math.max(0.05, Number(e.target.value) || 1))}
                className="w-24 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
        )}
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel="Split PDF"
        onRun={handleSplit}
      />
    </div>
  );
}

function usePdfPreview(file: File | undefined) {
  const [state, setState] = useState<{
    file: File | undefined;
    preview: PdfPreviewResult | null;
    error: string | null;
    done: boolean;
  }>({ file: undefined, preview: null, error: null, done: true });

  useEffect(() => {
    let cancelled = false;
    if (!file) return;

    (async () => {
      try {
        const buf = new Uint8Array(await file.arrayBuffer());
        const res = await renderPdfThumbnails(buf, 60, 0.35);
        if (!cancelled) {
          setState({ file, preview: res, error: null, done: true });
        }
      } catch (err) {
        if (!cancelled) {
          setState({
            file,
            preview: null,
            error:
              err instanceof Error ? err.message : 'Unable to preview PDF (unlock if encrypted).',
            done: true,
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [file]);

  const isCurrent = state.file === file;
  return {
    preview: file && isCurrent ? state.preview : null,
    loading: Boolean(file) && (!isCurrent || !state.done),
    previewError: file && isCurrent ? state.error : null,
  };
}

export function PageSelectionToolPanel({
  mode,
  files,
  onComplete,
}: ToolPanelProps & { mode: 'remove' | 'extract' }) {
  const { preview, loading, previewError } = usePdfPreview(files[0]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [mergeExtracted, setMergeExtracted] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const togglePage = (pageNum: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(pageNum)) next.delete(pageNum);
      else next.add(pageNum);
      return next;
    });
  };

  const handleRun = async () => {
    if (!files[0]) return;
    setError(null);
    setBusy(true);
    const pages = Array.from(selected).sort((a, b) => a - b);

    try {
      const input = await fileToPdfInput(files[0]);
      const outputs: PdfOutputFile[] = await runPdfWorkerTask(async (api, wrapProgress) => {
        if (mode === 'remove') {
          const out = await api.removePages(
            input,
            { pagesToRemove: pages },
            wrapProgress((p, m) => {
              setProgress(p);
              setStatusMessage(m);
            }),
          );
          return [out];
        }
        return api.extractPages(
          input,
          { pagesToExtract: pages, mergeExtracted },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        );
      });
      onComplete(outputs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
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

      {loading && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Rendering page thumbnails locally...
        </p>
      )}

      {preview && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium">
              Click pages to {mode === 'remove' ? 'mark for removal' : 'select for extraction'} (
              {selected.size} of {preview.pageCount} selected)
            </span>
            {mode === 'extract' && (
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={mergeExtracted}
                  onChange={(e) => setMergeExtracted(e.target.checked)}
                  className="rounded border-slate-300 text-rose-600"
                />
                Combine extracted pages into one PDF
              </label>
            )}
          </div>

          <PagePreviewGrid
            thumbnails={preview.thumbnails}
            totalPages={preview.pageCount}
            mode="select"
            selectedPages={selected}
            onTogglePage={togglePage}
          />
        </div>
      )}

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0 || selected.size === 0}
        actionLabel={mode === 'remove' ? 'Remove Selected Pages' : 'Extract Selected Pages'}
        onRun={handleRun}
      />
    </div>
  );
}

export function OrganizePdfPanel({ files, onComplete }: ToolPanelProps) {
  const { preview, loading, previewError } = usePdfPreview(files[0]);
  const [editedItems, setEditedItems] = useState<OrganizedPageItem[] | null>(null);
  const items: OrganizedPageItem[] =
    editedItems ??
    (preview
      ? Array.from({ length: preview.pageCount }, (_, idx) => ({
          key: `orig-${idx}`,
          sourcePageIndex: idx,
          rotation: 0,
        }))
      : []);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    if (!files[0] || items.length === 0) return;
    setError(null);
    setBusy(true);
    try {
      const input = await fileToPdfInput(files[0]);
      const output = await runPdfWorkerTask((api, wrapProgress) =>
        api.organizePages(
          input,
          {
            pages: items.map((i) => ({
              sourcePageIndex: i.sourcePageIndex,
              rotation: i.rotation,
            })),
          },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([output]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to organize PDF.');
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
      {loading && (
        <p className="text-xs text-slate-500 dark:text-slate-400">Rendering page grid locally...</p>
      )}
      {preview && items.length > 0 && (
        <PagePreviewGrid
          thumbnails={preview.thumbnails}
          totalPages={preview.pageCount}
          mode="organize"
          organizedItems={items}
          onChangeOrganized={setEditedItems}
        />
      )}

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0 || items.length === 0}
        actionLabel="Save Organized PDF"
        onRun={handleSave}
      />
    </div>
  );
}
