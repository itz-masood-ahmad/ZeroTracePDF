export type ToolCategory =
  | 'organize'
  | 'optimize'
  | 'convert-to-pdf'
  | 'convert-from-pdf'
  | 'edit'
  | 'security'
  | 'workflows';

export type ToolPhase = 1 | 2 | 3 | 4;

export interface ToolDefinition {
  id: string;
  name: string;
  slug: string;
  category: ToolCategory;
  description: string;
  phase: ToolPhase;
  status: 'ready' | 'planned';
  acceptedExtensions: string[];
  multipleFiles: boolean;
  engineLabel: string;
  androidEngineLabel: string;
  featured?: boolean;
}

export interface PdfInputFile {
  name: string;
  bytes: Uint8Array;
}

export interface PdfOutputFile {
  name: string;
  bytes: Uint8Array;
  mimeType: string;
  pageCount?: number;
}

export type ProgressCallback = (progress: number, message: string) => void;

export interface PageTransformSpec {
  /** Zero-based source page index */
  sourcePageIndex: number;
  /** Additional clockwise rotation in degrees */
  rotation?: 0 | 90 | 180 | 270;
}

export interface MergeOptions {
  /** Optional explicit page plan across input files; if omitted, all pages of all files are merged in order */
  pagePlan?: Array<{
    fileIndex: number;
    pageIndex: number;
    rotation?: 0 | 90 | 180 | 270;
  }>;
}

export type SplitOptions =
  | {
      mode: 'ranges';
      /** Comma-separated 1-indexed ranges, e.g. "1-3, 4-6, 7" (each group becomes one PDF) */
      ranges: string;
      mergeGroups?: boolean;
    }
  | {
      mode: 'every-n';
      /** Split every N pages into separate PDFs */
      interval: number;
    }
  | {
      mode: 'all-pages';
    };

export interface RemovePagesOptions {
  /** 1-indexed page numbers to remove */
  pagesToRemove: number[];
}

export interface ExtractPagesOptions {
  /** 1-indexed page numbers to extract */
  pagesToExtract: number[];
  /** True = single PDF with extracted pages; False = one PDF per extracted page */
  mergeExtracted: boolean;
}

export interface OrganizePagesOptions {
  pages: PageTransformSpec[];
}

export interface RotateOptions {
  angle: 90 | 180 | 270;
  /** Optional 1-indexed pages; if omitted or empty, rotates all pages */
  pages?: number[];
}

export interface CropOptions {
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
  unit: 'pt' | 'percent';
  /** Optional 1-indexed pages; if omitted or empty, crops all pages */
  pages?: number[];
}

export interface WatermarkOptions {
  text: string;
  opacity: number;
  fontSize: number;
  rotation: number;
  position: 'center' | 'tiled' | 'top-left' | 'bottom-right';
  colorHex: string;
  /** Optional 1-indexed pages; if omitted, stamps all pages */
  pages?: number[];
}

export interface PageNumbersOptions {
  position:
    'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right' | 'top-left';
  format: 'n' | 'n-of-total' | 'page-n';
  startNumber: number;
  fontSize: number;
  margin: number;
  skipFirstPage?: boolean;
}

export interface ImagesToPdfOptions {
  pageSize: 'fit' | 'a4' | 'letter';
  orientation: 'auto' | 'portrait' | 'landscape';
  marginPt: number;
}

export interface ProtectPdfPermissions {
  print: 'full' | 'low' | 'none';
  modify: 'all' | 'assembly' | 'form' | 'annotate' | 'none';
  extractTextAndGraphics: boolean;
  accessibility: boolean;
}

export interface ProtectPdfOptions {
  /** Optional password required to open the PDF (omit for permissions-only protection) */
  userPassword?: string;
  /** Owner/permissions password required by PDF encryption specification */
  ownerPassword: string;
  /** AES key length: 256 (default AES-256) or 128 (AES-128) */
  keyLength: 128 | 256;
  permissions: ProtectPdfPermissions;
}

export interface UnlockPdfOptions {
  /** Authorized password if the PDF requires a user open password; optional for owner-only locks */
  password?: string;
}

export interface PdfLockStatus {
  isEncrypted: boolean;
  requiresOpenPassword: boolean;
  hasPermissionsRestrictions: boolean;
  detail: string;
}

export interface RepairPdfOptions {
  linearize?: boolean;
}

export type WorkflowStep =
  | { id: string; type: 'rotate'; label: string; options: RotateOptions }
  | { id: string; type: 'crop'; label: string; options: CropOptions }
  | { id: string; type: 'watermark'; label: string; options: WatermarkOptions }
  | { id: string; type: 'page-numbers'; label: string; options: PageNumbersOptions }
  | { id: string; type: 'repair'; label: string; options: RepairPdfOptions }
  | { id: string; type: 'protect'; label: string; options: ProtectPdfOptions }
  | { id: string; type: 'unlock'; label: string; options: UnlockPdfOptions };

export interface SavedWorkflowDefinition {
  schemaVersion: 1;
  name: string;
  description: string;
  steps: WorkflowStep[];
}
