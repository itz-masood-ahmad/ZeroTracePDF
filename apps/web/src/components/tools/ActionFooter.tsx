import { Loader2 } from 'lucide-react';

interface ActionFooterProps {
  busy: boolean;
  progress: number;
  statusMessage: string;
  error: string | null;
  disabled: boolean;
  actionLabel: string;
  onRun: () => void;
}

export function ActionFooter({
  busy,
  progress,
  statusMessage,
  error,
  disabled,
  actionLabel,
  onRun,
}: ActionFooterProps) {
  return (
    <div className="space-y-3">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950/30 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {busy && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between text-xs font-medium">
            <span className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-600" />
              {statusMessage || 'Processing locally...'}
            </span>
            <span>{progress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-rose-600 transition-all duration-200"
              style={{ width: `${Math.max(4, progress)}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          disabled={disabled || busy}
          onClick={onRun}
          className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {busy ? 'Processing Locally...' : actionLabel}
        </button>
      </div>
    </div>
  );
}
