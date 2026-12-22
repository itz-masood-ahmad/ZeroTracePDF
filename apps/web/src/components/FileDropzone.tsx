import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, FileText, Trash2, UploadCloud, X } from 'lucide-react';
import { formatBytes } from '../lib/pdf-client.js';

interface FileDropzoneProps {
  files: File[];
  onFilesChange: (files: File[]) => void;
  acceptedExtensions: string[];
  multiple: boolean;
  label?: string;
}

export function FileDropzone({
  files,
  onFilesChange,
  acceptedExtensions,
  multiple,
  label,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const acceptAttr = acceptedExtensions.join(',');

  const appendFiles = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    const allowed = Array.from(incoming).filter((file) => {
      const lower = file.name.toLowerCase();
      return acceptedExtensions.some((ext) => lower.endsWith(ext));
    });
    if (allowed.length === 0) return;
    if (multiple) {
      onFilesChange([...files, ...allowed]);
    } else {
      onFilesChange([allowed[0]!]);
    }
  };

  const moveFile = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= files.length) return;
    const next = [...files];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item!);
    onFilesChange(next);
  };

  const removeFile = (index: number) => {
    onFilesChange(files.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-4">
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          appendFiles(e.dataTransfer.files);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
          dragging
            ? 'border-rose-500 bg-rose-500/10'
            : 'border-slate-300 bg-white hover:border-rose-400 hover:bg-rose-50/40 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-rose-500/60 dark:hover:bg-slate-800/70'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={acceptAttr}
          multiple={multiple}
          className="hidden"
          onChange={(e) => {
            appendFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
          <UploadCloud className="h-6 w-6" />
        </div>
        <p className="text-base font-semibold">
          {label ??
            (multiple
              ? 'Drop files here or click to select'
              : 'Drop a file here or click to select')}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Accepted: {acceptedExtensions.join(', ')} • Processed 100% locally in memory
        </p>
      </div>

      {files.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Selected Files ({files.length})
            </span>
            <button
              type="button"
              onClick={() => onFilesChange([])}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Memory
            </button>
          </div>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {files.map((file, idx) => (
              <li
                key={`${file.name}-${idx}`}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileText className="h-4 w-4 shrink-0 text-rose-500" />
                  <span className="truncate text-sm font-medium">{file.name}</span>
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {formatBytes(file.size)}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {multiple && files.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => moveFile(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move ${file.name} up`}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveFile(idx, 1)}
                        disabled={idx === files.length - 1}
                        aria-label={`Move ${file.name} down`}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    aria-label={`Remove ${file.name}`}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
