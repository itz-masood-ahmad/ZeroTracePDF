import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Plus, Trash2, Upload } from 'lucide-react';
import {
  parseWorkflowDefinition,
  type SavedWorkflowDefinition,
  type WorkflowStep,
} from '@zerotracepdf/pdf-core';
import { fileToPdfInput, runPdfWorkerTask, triggerLocalDownload } from '../../lib/pdf-client.js';
import { ActionFooter } from './ActionFooter.js';
import type { ToolPanelProps } from './SecurityToolPanels.js';

function createDefaultStep(type: WorkflowStep['type']): WorkflowStep {
  const id = `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  switch (type) {
    case 'rotate':
      return { id, type: 'rotate', label: 'Rotate 90°', options: { angle: 90 } };
    case 'crop':
      return {
        id,
        type: 'crop',
        label: 'Crop Margins (18pt)',
        options: { marginTop: 18, marginRight: 18, marginBottom: 18, marginLeft: 18, unit: 'pt' },
      };
    case 'watermark':
      return {
        id,
        type: 'watermark',
        label: 'Stamp Watermark',
        options: {
          text: 'CONFIDENTIAL',
          opacity: 0.3,
          fontSize: 36,
          rotation: 45,
          position: 'center',
          colorHex: '#e11d48',
        },
      };
    case 'page-numbers':
      return {
        id,
        type: 'page-numbers',
        label: 'Add Page Numbers',
        options: {
          position: 'bottom-center',
          format: 'n-of-total',
          startNumber: 1,
          fontSize: 11,
          margin: 18,
        },
      };
    case 'repair':
      return { id, type: 'repair', label: 'Repair & Linearize', options: { linearize: true } };
    case 'compress':
      return {
        id,
        type: 'compress',
        label: 'Compress (Lossless)',
        options: { preset: 'low', stripMetadata: true },
      };
    case 'protect':
      return {
        id,
        type: 'protect',
        label: 'Lock with AES-256',
        options: {
          userPassword: '',
          ownerPassword: '',
          keyLength: 256,
          permissions: {
            print: 'full',
            modify: 'none',
            extractTextAndGraphics: false,
            accessibility: true,
          },
        },
      };
    case 'unlock':
      return { id, type: 'unlock', label: 'Unlock PDF', options: { password: '' } };
    case 'flatten':
      return {
        id,
        type: 'flatten',
        label: 'Flatten Forms & Scripts',
        options: { mode: 'acroform', stripScripts: true },
      };
    case 'scrub-metadata':
      return {
        id,
        type: 'scrub-metadata',
        label: 'Scrub Metadata & XMP',
        options: { mode: 'scrub', deepRewrite: true },
      };
  }
}

export function WorkflowToolPanel({ files, onComplete }: ToolPanelProps) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const [workflowName, setWorkflowName] = useState('Custom Local Pipeline');
  const [steps, setSteps] = useState<WorkflowStep[]>([
    createDefaultStep('page-numbers'),
    createDefaultStep('watermark'),
  ]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const moveStep = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= steps.length) return;
    const next = [...steps];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item!);
    setSteps(next);
  };

  const updateStep = (idx: number, updater: (s: WorkflowStep) => WorkflowStep) => {
    setSteps((prev) => prev.map((step, i) => (i === idx ? updater(step) : step)));
  };

  const exportJson = () => {
    const def: SavedWorkflowDefinition = {
      schemaVersion: 1,
      name: workflowName,
      description: 'Exported ZeroTracePDF zero-DB workflow pipeline',
      steps,
    };
    const bytes = new TextEncoder().encode(JSON.stringify(def, null, 2));
    triggerLocalDownload({
      name: `${workflowName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'workflow'}.json`,
      bytes,
      mimeType: 'application/json',
    });
  };

  const importJson = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const parsed = parseWorkflowDefinition(text);
      setWorkflowName(parsed.name);
      setSteps(parsed.steps);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid workflow JSON.');
    }
  };

  const handleRun = async () => {
    setError(null);
    setBusy(true);
    try {
      const inputs = await Promise.all(files.map(fileToPdfInput));
      const outputs = await runPdfWorkerTask((api, wrapProgress) =>
        api.runWorkflowOnFiles(
          inputs,
          steps,
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete(outputs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workflow execution failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            value={workflowName}
            onChange={(e) => setWorkflowName(e.target.value)}
            aria-label="Workflow name"
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold dark:border-slate-700 dark:bg-slate-950"
          />

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={importInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                void importJson(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5" />
              Import JSON
            </button>
            <button
              type="button"
              onClick={exportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          {(
            [
              ['unlock', 'Unlock'],
              ['rotate', 'Rotate'],
              ['crop', 'Crop'],
              ['watermark', 'Watermark'],
              ['page-numbers', 'Page Numbers'],
              ['compress', 'Compress'],
              ['repair', 'Repair'],
              ['flatten', 'Flatten'],
              ['scrub-metadata', 'Scrub Metadata'],
              ['protect', 'Lock AES-256'],
            ] as const
          ).map(([type, label]) => (
            <button
              key={type}
              type="button"
              onClick={() => setSteps((prev) => [...prev, createDefaultStep(type)])}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-rose-950/40"
            >
              <Plus className="h-3 w-3" />
              {label}
            </button>
          ))}
        </div>

        {steps.length === 0 ? (
          <p className="text-xs text-slate-500">Add one or more steps above to build a pipeline.</p>
        ) : (
          <ol className="space-y-2.5">
            {steps.map((step, idx) => (
              <li
                key={step.id}
                className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5 sm:gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-600 text-xs font-bold text-white">
                    {idx + 1}
                  </span>
                  <span className="text-xs font-semibold">{step.label}</span>

                  {step.type === 'rotate' && (
                    <select
                      value={step.options.angle}
                      onChange={(e) =>
                        updateStep(idx, () => ({
                          ...step,
                          options: { angle: Number(e.target.value) as 90 | 180 | 270 },
                        }))
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value={90}>90°</option>
                      <option value={180}>180°</option>
                      <option value={270}>270°</option>
                    </select>
                  )}

                  {step.type === 'watermark' && (
                    <input
                      type="text"
                      value={step.options.text}
                      onChange={(e) =>
                        updateStep(idx, () => ({
                          ...step,
                          options: { ...step.options, text: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:w-auto dark:border-slate-700 dark:bg-slate-900"
                    />
                  )}

                  {step.type === 'protect' && (
                    <input
                      type="password"
                      placeholder="Open & owner password"
                      value={step.options.userPassword ?? ''}
                      onChange={(e) =>
                        updateStep(idx, () => ({
                          ...step,
                          options: {
                            ...step.options,
                            userPassword: e.target.value,
                            ownerPassword: e.target.value,
                          },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:w-auto dark:border-slate-700 dark:bg-slate-900"
                    />
                  )}

                  {step.type === 'unlock' && (
                    <input
                      type="password"
                      placeholder="Password (optional for owner lock)"
                      value={step.options.password ?? ''}
                      onChange={(e) =>
                        updateStep(idx, () => ({
                          ...step,
                          options: { password: e.target.value || undefined },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:w-auto dark:border-slate-700 dark:bg-slate-900"
                    />
                  )}
                </div>

                <div className="flex shrink-0 items-center justify-end gap-1 border-t border-slate-200/70 pt-2 sm:border-t-0 sm:pt-0 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => moveStep(idx, -1)}
                    disabled={idx === 0}
                    className="rounded p-1 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-800"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveStep(idx, 1)}
                    disabled={idx === steps.length - 1}
                    className="rounded p-1 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-800"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0 || steps.length === 0}
        actionLabel={`Run ${steps.length}-Step Workflow`}
        onRun={handleRun}
      />
    </div>
  );
}
