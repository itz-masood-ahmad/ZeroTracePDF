import { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, LockOpen, ShieldAlert, ShieldCheck, Wrench } from 'lucide-react';
import type { PdfLockStatus, PdfOutputFile, ProtectPdfPermissions } from '@zerotracepdf/pdf-core';
import { fileToPdfInput, runPdfWorkerTask } from '../../lib/pdf-client.js';
import { ActionFooter } from './ActionFooter.js';

export interface ToolPanelProps {
  files: File[];
  onComplete: (outputs: PdfOutputFile[]) => void;
}

function estimatePasswordStrength(pw: string): { label: string; color: string; score: number } {
  if (!pw) return { label: 'None', color: 'bg-slate-300', score: 0 };
  let score = 1;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw) && /\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  if (score <= 2) return { label: 'Weak', color: 'bg-rose-500', score };
  if (score <= 3) return { label: 'Fair', color: 'bg-amber-500', score };
  return { label: 'Strong', color: 'bg-emerald-500', score };
}

export function ProtectPdfPanel({ files, onComplete }: ToolPanelProps) {
  const [lockMode, setLockMode] = useState<'single' | 'dual' | 'permissions-only'>('single');
  const [userPassword, setUserPassword] = useState('');
  const [confirmUserPassword, setConfirmUserPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [keyLength, setKeyLength] = useState<128 | 256>(256);
  const [permissions, setPermissions] = useState<ProtectPdfPermissions>({
    print: 'full',
    modify: 'none',
    extractTextAndGraphics: false,
    accessibility: true,
  });

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const strength = estimatePasswordStrength(
    lockMode === 'permissions-only' ? ownerPassword : userPassword,
  );

  const handleLock = async () => {
    setError(null);
    if (files.length === 0) {
      setError('Select at least one PDF file to lock.');
      return;
    }

    if (lockMode !== 'permissions-only') {
      if (!userPassword) {
        setError('Enter an open password.');
        return;
      }
      if (userPassword !== confirmUserPassword) {
        setError('Open passwords do not match.');
        return;
      }
    }

    const effectiveOwnerPw = lockMode === 'single' ? userPassword : ownerPassword;
    if (!effectiveOwnerPw) {
      setError('Enter a permissions (owner) password.');
      return;
    }

    setBusy(true);
    setProgress(5);
    setStatusMessage('Preparing QPDF WASM encryption engine...');

    try {
      const inputs = await Promise.all(files.map(fileToPdfInput));
      const outputs = await runPdfWorkerTask(async (api, wrapProgress) => {
        const results: PdfOutputFile[] = [];
        for (let i = 0; i < inputs.length; i++) {
          const input = inputs[i]!;
          const out = await api.protectPdf(
            input,
            {
              userPassword: lockMode === 'permissions-only' ? undefined : userPassword,
              ownerPassword: effectiveOwnerPw,
              keyLength,
              permissions,
            },
            wrapProgress((p, msg) => {
              const overall = Math.round(((i + p / 100) / inputs.length) * 100);
              setProgress(overall);
              setStatusMessage(inputs.length > 1 ? `[${i + 1}/${inputs.length}] ${msg}` : msg);
            }),
          );
          results.push(out);
        }
        return results;
      });
      onComplete(outputs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to lock PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold">Encryption &amp; Password Configuration</h2>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Cipher:</span>
            {([256, 128] as const).map((bits) => (
              <button
                key={bits}
                type="button"
                onClick={() => setKeyLength(bits)}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  keyLength === bits
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                AES-{bits} {bits === 256 ? '(Recommended)' : ''}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {[
            {
              id: 'single',
              title: 'Single Password',
              desc: 'Require password to open & lock permissions',
            },
            {
              id: 'dual',
              title: 'Dual Passwords',
              desc: 'Separate open password & owner password',
            },
            {
              id: 'permissions-only',
              title: 'Permissions Only',
              desc: 'Opens freely, restricts print/copy/edit',
            },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLockMode(opt.id as typeof lockMode)}
              className={`rounded-xl border p-3 text-left transition ${
                lockMode === opt.id
                  ? 'border-rose-500 bg-rose-500/5 ring-1 ring-rose-500/30'
                  : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
              }`}
            >
              <p className="text-xs font-semibold">{opt.title}</p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {lockMode !== 'permissions-only' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Open (User) Password
                </label>
                <div className="relative">
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={userPassword}
                    onChange={(e) => setUserPassword(e.target.value)}
                    placeholder="Enter document password"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 pr-10 text-sm focus:border-rose-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    aria-label="Toggle password visibility"
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Confirm Open Password
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={confirmUserPassword}
                  onChange={(e) => setConfirmUserPassword(e.target.value)}
                  placeholder="Re-enter open password"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-rose-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </>
          )}

          {lockMode !== 'single' && (
            <div className={lockMode === 'permissions-only' ? 'sm:col-span-2' : 'sm:col-span-2'}>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Permissions (Owner) Password
              </label>
              <div className="relative">
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Required to bypass or strip PDF restrictions later"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 pr-10 text-sm focus:border-rose-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
                {lockMode === 'permissions-only' && (
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    aria-label="Toggle owner password visibility"
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="mt-3 flex items-center gap-3 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Strength:</span>
          <div className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className={`h-full transition-all ${strength.color}`}
              style={{ width: `${(strength.score / 5) * 100}%` }}
            />
          </div>
          <span className="font-medium">{strength.label}</span>
        </div>

        <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Document Restrictions
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Printing Permission</label>
              <select
                value={permissions.print}
                onChange={(e) =>
                  setPermissions((p) => ({
                    ...p,
                    print: e.target.value as ProtectPdfPermissions['print'],
                  }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="full">Allow High-Resolution Printing</option>
                <option value="low">Allow Low-Resolution Printing Only</option>
                <option value="none">Disallow Printing</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Modification Permission</label>
              <select
                value={permissions.modify}
                onChange={(e) =>
                  setPermissions((p) => ({
                    ...p,
                    modify: e.target.value as ProtectPdfPermissions['modify'],
                  }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="none">Disallow All Modifications</option>
                <option value="assembly">Allow Page Reordering Only</option>
                <option value="form">Allow Form Filling &amp; Signing</option>
                <option value="annotate">Allow Comments &amp; Forms</option>
                <option value="all">Allow All Modifications</option>
              </select>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-5 text-xs">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={permissions.extractTextAndGraphics}
                onChange={(e) =>
                  setPermissions((p) => ({ ...p, extractTextAndGraphics: e.target.checked }))
                }
                className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              Allow copying text &amp; graphics
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={permissions.accessibility}
                onChange={(e) => setPermissions((p) => ({ ...p, accessibility: e.target.checked }))}
                className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              Allow screen reader accessibility
            </label>
          </div>
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel={files.length > 1 ? `Lock ${files.length} PDFs` : 'Lock PDF'}
        onRun={handleLock}
      />
    </div>
  );
}

interface InspectedFileState {
  name: string;
  status?: PdfLockStatus;
  inspectError?: string;
}

export function UnlockPdfPanel({ files, onComplete }: ToolPanelProps) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [inspectionState, setInspectionState] = useState<{
    targetFiles: File[];
    items: InspectedFileState[];
  }>({ targetFiles: [], items: [] });

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (files.length === 0) return;

    (async () => {
      const inputs = await Promise.all(files.map(fileToPdfInput));
      const states = await runPdfWorkerTask(async (api) => {
        const list: InspectedFileState[] = [];
        for (const input of inputs) {
          try {
            const status = await api.inspectPdfLock(input);
            list.push({ name: input.name, status });
          } catch (err) {
            list.push({
              name: input.name,
              inspectError: err instanceof Error ? err.message : 'Invalid PDF',
            });
          }
        }
        return list;
      });
      if (!cancelled) {
        setInspectionState({ targetFiles: files, items: states });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [files]);

  const inspecting = files.length > 0 && inspectionState.targetFiles !== files;
  const inspected = files.length > 0 && !inspecting ? inspectionState.items : [];

  const anyRequiresOpenPassword = inspected.some((item) => item.status?.requiresOpenPassword);
  const anyEncrypted = inspected.some((item) => item.status?.isEncrypted);

  const handleUnlock = async () => {
    setError(null);
    if (files.length === 0) {
      setError('Select at least one PDF file to unlock.');
      return;
    }
    if (anyRequiresOpenPassword && !password) {
      setError('Enter the document open password to decrypt.');
      return;
    }

    setBusy(true);
    setProgress(10);
    setStatusMessage('Running local QPDF decryption...');

    try {
      const inputs = await Promise.all(files.map(fileToPdfInput));
      const outputs = await runPdfWorkerTask(async (api, wrapProgress) => {
        const results: PdfOutputFile[] = [];
        for (let i = 0; i < inputs.length; i++) {
          const input = inputs[i]!;
          const out = await api.unlockPdf(
            input,
            { password: password || undefined },
            wrapProgress((p, msg) => {
              setProgress(Math.round(((i + p / 100) / inputs.length) * 100));
              setStatusMessage(inputs.length > 1 ? `[${i + 1}/${inputs.length}] ${msg}` : msg);
            }),
          );
          results.push(out);
        }
        return results;
      });
      onComplete(outputs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unlock PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <LockOpen className="h-4 w-4 text-emerald-600" />
          <h2 className="text-sm font-semibold">Lock Detection &amp; Decryption</h2>
        </div>

        {files.length === 0 && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Drop a PDF above to inspect its encryption automatically. Owner-restricted PDFs unlock
            in one click without a password; password-locked PDFs decrypt locally using your
            authorized password.
          </p>
        )}

        {inspecting && (
          <p className="text-xs text-slate-500 dark:text-slate-400">Inspecting PDF encryption...</p>
        )}

        {!inspecting && inspected.length > 0 && (
          <ul className="space-y-2">
            {inspected.map((item, idx) => (
              <li
                key={`${item.name}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950"
              >
                <span className="font-medium">{item.name}</span>
                {item.inspectError ? (
                  <span className="text-rose-600">{item.inspectError}</span>
                ) : item.status?.requiresOpenPassword ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-medium text-amber-700 dark:text-amber-300">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Open Password Required
                  </span>
                ) : item.status?.isEncrypted ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Owner Lock Only (Zero-Password Unlock Ready)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Already Unlocked
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}

        {anyRequiresOpenPassword && (
          <div className="mt-4">
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Document Open Password
            </label>
            <div className="relative max-w-md">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter authorized PDF password"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 pr-10 text-sm focus:border-rose-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label="Toggle password visibility"
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        )}
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0 || inspecting || !anyEncrypted}
        actionLabel={files.length > 1 ? `Unlock ${files.length} PDFs` : 'Unlock PDF'}
        onRun={handleUnlock}
      />
    </div>
  );
}

export function RepairPdfPanel({ files, onComplete }: ToolPanelProps) {
  const [linearize, setLinearize] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleRepair = async () => {
    if (!files[0]) return;
    setError(null);
    setBusy(true);
    try {
      const input = await fileToPdfInput(files[0]);
      const output = await runPdfWorkerTask((api, wrapProgress) =>
        api.repairPdf(
          input,
          { linearize },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([output]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to repair PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <Wrench className="h-4 w-4 text-teal-600" />
          <h2 className="text-sm font-semibold">PDF Structural Recovery Options</h2>
        </div>
        <label className="inline-flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={linearize}
            onChange={(e) => setLinearize(e.target.checked)}
            className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
          />
          Optimize &amp; Linearize for Fast Web View after rebuilding cross-references
        </label>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel="Repair PDF"
        onRun={handleRepair}
      />
    </div>
  );
}
