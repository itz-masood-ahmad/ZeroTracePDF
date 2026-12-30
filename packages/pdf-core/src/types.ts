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
  sourcePageIndex: number;
  rotation?: 0 | 90 | 180 | 270;
}

export interface MergeOptions {
  pagePlan?: Array<{
    fileIndex: number;
    pageIndex: number;
    rotation?: 0 | 90 | 180 | 270;
  }>;
}

export type SplitOptions =
  | {
      mode: 'ranges';
      ranges: string;
      mergeGroups?: boolean;
    }
  | {
      mode: 'every-n';
      interval: number;
    }
  | {
      mode: 'all-pages';
    }
  | {
      mode: 'by-size';
      maxSizeMb: number;
    };

export interface RemovePagesOptions {
  pagesToRemove: number[];
}

export interface ExtractPagesOptions {
  pagesToExtract: number[];
  mergeExtracted: boolean;
}

export interface OrganizePagesOptions {
  pages: PageTransformSpec[];
}

export interface RotateOptions {
  angle: 90 | 180 | 270;
  pages?: number[];
}

export interface CropOptions {
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
  unit: 'pt' | 'percent';
  pages?: number[];
}

export interface WatermarkOptions {
  text: string;
  opacity: number;
  fontSize: number;
  rotation: number;
  position: 'center' | 'tiled' | 'top-left' | 'bottom-right';
  colorHex: string;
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
  userPassword?: string;
  ownerPassword: string;
  keyLength: 128 | 256;
  permissions: ProtectPdfPermissions;
}

export interface UnlockPdfOptions {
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

export type CompressPreset = 'low' | 'recommended' | 'extreme';

export interface CompressPdfOptions {
  preset: CompressPreset;
  stripMetadata?: boolean;
}

export interface CompressResult {
  output: PdfOutputFile;
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
}

export type PdfEditAnnotation =
  | {
      id: string;
      type: 'text';
      pageIndex: number;
      xNorm: number;
      yNorm: number;
      text: string;
      fontSize: number;
      colorHex: string;
    }
  | {
      id: string;
      type: 'rect';
      pageIndex: number;
      xNorm: number;
      yNorm: number;
      wNorm: number;
      hNorm: number;
      colorHex: string;
      opacity: number;
      filled: boolean;
    }
  | {
      id: string;
      type: 'ink';
      pageIndex: number;
      pointsNorm: Array<{ x: number; y: number }>;
      colorHex: string;
      strokeWidth: number;
    }
  | {
      id: string;
      type: 'image';
      pageIndex: number;
      xNorm: number;
      yNorm: number;
      wNorm: number;
      hNorm: number;
      imageBytes: Uint8Array;
    };

export interface RedactRegion {
  id: string;
  pageIndex: number;
  xNorm: number;
  yNorm: number;
  wNorm: number;
  hNorm: number;
}

export interface SignPdfOptions {
  pageIndex: number;
  xNorm: number;
  yNorm: number;
  wNorm: number;
  hNorm: number;
  signaturePngBytes: Uint8Array;
  signerName?: string;
  reason?: string;
  certificateLabel?: string;
  embedDigestStamp: boolean;
}

export interface PdfFormFieldInfo {
  name: string;
  type: 'text' | 'checkbox' | 'dropdown' | 'radio' | 'unknown';
  value: string | boolean;
  options?: string[];
}

export interface NewFormFieldSpec {
  id: string;
  pageIndex: number;
  type: 'text' | 'checkbox';
  name: string;
  xNorm: number;
  yNorm: number;
  wNorm: number;
  hNorm: number;
  defaultValue?: string | boolean;
}

export interface OcrWordBox {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrPageData {
  pageIndex: number;
  imageWidthPx: number;
  imageHeightPx: number;
  words: OcrWordBox[];
  fullText: string;
}

export interface ExtractedSpan {
  text: string;
  x: number;
  y: number;
  width?: number;
  fontSize: number;
  bold: boolean;
}

export interface ExtractedPageContent {
  pageNumber: number;
  width: number;
  height: number;
  spans: ExtractedSpan[];
  lines: Array<{ text: string; fontSize: number; bold: boolean; y: number }>;
  fullText: string;
}

export interface PdfToPdfaOptions {
  conformance: '1b' | '2b';
  title?: string;
  author?: string;
}

export interface OfficeToPdfOptions {
  pageSize: 'a4' | 'letter';
  marginPt: number;
}

export interface MetadataFields {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

export interface MetadataInspectResult {
  fields: MetadataFields;
  creationDate: string;
  modificationDate: string;
  hasXmpMetadata: boolean;
  pageCount: number;
}

export type MetadataScrubOptions =
  | {
      mode: 'scrub';
      deepRewrite?: boolean;
    }
  | {
      mode: 'edit';
      fields: MetadataFields;
    };

export interface BatesNumberingOptions {
  prefix: string;
  suffix: string;
  startNumber: number;
  digits: number;
  topLeft?: string;
  topCenter?: string;
  topRight?: string;
  bottomLeft?: string;
  bottomCenter?: string;
  bottomRight?: string;
  fontSize: number;
  margin: number;
  colorHex: string;
  opacity: number;
  pages?: number[];
}

export interface NupImpositionOptions {
  mode: '2-up' | '4-up' | '6-up' | 'booklet';
  pageSize: 'a4' | 'letter';
  marginPt: number;
  drawBorders?: boolean;
}

export interface FlattenPdfOptions {
  mode: 'acroform' | 'visual';
  stripScripts?: boolean;
}

export type WorkflowStep =
  | { id: string; type: 'rotate'; label: string; options: RotateOptions }
  | { id: string; type: 'crop'; label: string; options: CropOptions }
  | { id: string; type: 'watermark'; label: string; options: WatermarkOptions }
  | { id: string; type: 'page-numbers'; label: string; options: PageNumbersOptions }
  | { id: string; type: 'repair'; label: string; options: RepairPdfOptions }
  | { id: string; type: 'compress'; label: string; options: CompressPdfOptions }
  | { id: string; type: 'protect'; label: string; options: ProtectPdfOptions }
  | { id: string; type: 'unlock'; label: string; options: UnlockPdfOptions }
  | { id: string; type: 'flatten'; label: string; options: FlattenPdfOptions }
  | { id: string; type: 'scrub-metadata'; label: string; options: MetadataScrubOptions };

export interface SavedWorkflowDefinition {
  schemaVersion: 1;
  name: string;
  description: string;
  steps: WorkflowStep[];
}
