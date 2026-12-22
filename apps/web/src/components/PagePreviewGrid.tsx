import { ArrowLeft, ArrowRight, Check, Copy, RotateCw, Trash2 } from 'lucide-react';
import type { RenderedPageThumbnail } from '../lib/pdf-render.js';

export interface OrganizedPageItem {
  key: string;
  sourcePageIndex: number;
  rotation: 0 | 90 | 180 | 270;
}

interface PagePreviewGridProps {
  thumbnails: RenderedPageThumbnail[];
  totalPages: number;
  mode: 'select' | 'organize';
  selectedPages?: Set<number>;
  onTogglePage?: (pageNumber: number) => void;
  organizedItems?: OrganizedPageItem[];
  onChangeOrganized?: (items: OrganizedPageItem[]) => void;
}

export function PagePreviewGrid({
  thumbnails,
  totalPages,
  mode,
  selectedPages,
  onTogglePage,
  organizedItems,
  onChangeOrganized,
}: PagePreviewGridProps) {
  const thumbMap = new Map(thumbnails.map((t) => [t.pageNumber, t]));

  if (mode === 'select') {
    const pages = Array.from({ length: totalPages }, (_, idx) => idx + 1);
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {pages.map((pageNum) => {
          const thumb = thumbMap.get(pageNum);
          const isSelected = selectedPages?.has(pageNum) ?? false;
          return (
            <button
              key={pageNum}
              type="button"
              onClick={() => onTogglePage?.(pageNum)}
              className={`group relative flex flex-col items-center rounded-xl border p-2 text-left transition ${
                isSelected
                  ? 'border-rose-500 bg-rose-500/10 ring-2 ring-rose-500/30'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
              }`}
            >
              <div className="relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                {thumb ? (
                  <img
                    src={thumb.dataUrl}
                    alt={`Page ${pageNum}`}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-slate-400">Page {pageNum}</span>
                )}
                {isSelected && (
                  <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white shadow">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </div>
              <span className="mt-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                Page {pageNum}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  if (!organizedItems || !onChangeOrganized) return null;

  const moveItem = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= organizedItems.length) return;
    const next = [...organizedItems];
    const [removed] = next.splice(idx, 1);
    next.splice(target, 0, removed!);
    onChangeOrganized(next);
  };

  const rotateItem = (idx: number) => {
    const next = organizedItems.map((item, i) =>
      i === idx ? { ...item, rotation: ((item.rotation + 90) % 360) as 0 | 90 | 180 | 270 } : item,
    );
    onChangeOrganized(next);
  };

  const duplicateItem = (idx: number) => {
    const item = organizedItems[idx]!;
    const clone: OrganizedPageItem = {
      ...item,
      key: `${item.sourcePageIndex}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    const next = [...organizedItems];
    next.splice(idx + 1, 0, clone);
    onChangeOrganized(next);
  };

  const deleteItem = (idx: number) => {
    if (organizedItems.length <= 1) return;
    onChangeOrganized(organizedItems.filter((_, i) => i !== idx));
  };

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {organizedItems.map((item, idx) => {
        const pageNum = item.sourcePageIndex + 1;
        const thumb = thumbMap.get(pageNum);
        return (
          <div
            key={item.key}
            className="flex flex-col rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
              {thumb ? (
                <img
                  src={thumb.dataUrl}
                  alt={`Page ${pageNum}`}
                  style={{ transform: `rotate(${item.rotation}deg)` }}
                  className="max-h-full max-w-full object-contain transition-transform"
                />
              ) : (
                <span className="text-xs text-slate-400">Page {pageNum}</span>
              )}
            </div>

            <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium">
                #{idx + 1} (p.{pageNum})
              </span>
              {item.rotation !== 0 && <span className="text-rose-500">{item.rotation}°</span>}
            </div>

            <div className="mt-2 flex items-center justify-between gap-1 border-t border-slate-100 pt-2 dark:border-slate-800">
              <button
                type="button"
                onClick={() => moveItem(idx, -1)}
                disabled={idx === 0}
                title="Move left"
                className="rounded p-1 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => moveItem(idx, 1)}
                disabled={idx === organizedItems.length - 1}
                title="Move right"
                className="rounded p-1 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => rotateItem(idx)}
                title="Rotate 90°"
                className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => duplicateItem(idx)}
                title="Duplicate page"
                className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => deleteItem(idx)}
                disabled={organizedItems.length <= 1}
                title="Delete page"
                className="rounded p-1 text-rose-500 hover:bg-rose-50 disabled:opacity-30 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
