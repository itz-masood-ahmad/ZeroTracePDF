import {
  ArchiveRestore,
  Crop,
  FileCheck2,
  FileCode2,
  FileDiff,
  FileImage,
  FileMinus2,
  FileOutput,
  FileSpreadsheet,
  FileText,
  Files,
  FormInput,
  Hash,
  Images,
  Layers,
  LayoutGrid,
  Lock,
  LockOpen,
  Minimize2,
  PenLine,
  RotateCw,
  ScanLine,
  Scissors,
  ShieldAlert,
  Sparkles,
  Stamp,
  Workflow,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { ToolCategory } from '@zerotracepdf/pdf-core/catalog';

const TOOL_ICON_MAP: Record<string, LucideIcon> = {
  'merge-pdf': Files,
  'split-pdf': Scissors,
  'remove-pages': FileMinus2,
  'extract-pages': FileOutput,
  'organize-pdf': LayoutGrid,
  'protect-pdf': Lock,
  'unlock-pdf': LockOpen,
  'images-to-pdf': Images,
  'pdf-to-images': FileImage,
  'rotate-pdf': RotateCw,
  'crop-pdf': Crop,
  'watermark-pdf': Stamp,
  'page-numbers': Hash,
  'repair-pdf': Wrench,
  workflows: Workflow,
  'compress-pdf': Minimize2,
  'ocr-pdf': ScanLine,
  'edit-pdf': PenLine,
  'redact-pdf': ShieldAlert,
  'sign-pdf': PenLine,
  'pdf-forms': FormInput,
  'compare-pdf': FileDiff,
  'office-to-pdf': FileSpreadsheet,
  'html-to-pdf': FileCode2,
  'pdf-to-office': Layers,
  'pdf-to-markdown': FileText,
  'pdf-to-pdfa': FileCheck2,
  'scan-to-pdf': ArchiveRestore,
  'ai-tools': Sparkles,
  'metadata-pdf': ShieldAlert,
  'flatten-pdf': Layers,
  'bates-pdf': Stamp,
  'nup-booklet-pdf': LayoutGrid,
  'split-by-size': Scissors,
};

export function ToolIcon({ toolId, className }: { toolId: string; className?: string }) {
  const Icon = TOOL_ICON_MAP[toolId] ?? Files;
  return <Icon className={className} />;
}

export function getCategoryBadgeClass(category: ToolCategory): string {
  switch (category) {
    case 'organize':
      return 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20';
    case 'security':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20';
    case 'convert-to-pdf':
      return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20';
    case 'convert-from-pdf':
      return 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20';
    case 'edit':
      return 'bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-500/20';
    case 'optimize':
      return 'bg-teal-500/10 text-teal-700 dark:text-teal-400 border-teal-500/20';
    case 'workflows':
      return 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/20';
  }
}
