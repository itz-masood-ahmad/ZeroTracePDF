import * as Comlink from 'comlink';
import qpdfWasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url';
import type {
  BatesNumberingOptions,
  CompressPdfOptions,
  CompressResult,
  CropOptions,
  ExtractedPageContent,
  ExtractPagesOptions,
  FlattenPdfOptions,
  ImagesToPdfOptions,
  MergeOptions,
  MetadataInspectResult,
  MetadataScrubOptions,
  NewFormFieldSpec,
  NupImpositionOptions,
  OcrPageData,
  OfficeToPdfOptions,
  OrganizePagesOptions,
  PageNumbersOptions,
  PdfEditAnnotation,
  PdfFormFieldInfo,
  PdfInputFile,
  PdfLockStatus,
  PdfOutputFile,
  PdfToPdfaOptions,
  ProgressCallback,
  ProtectPdfOptions,
  RedactRegion,
  RemovePagesOptions,
  RepairPdfOptions,
  RotateOptions,
  SignPdfOptions,
  SplitOptions,
  UnlockPdfOptions,
  WatermarkOptions,
  WorkflowStep,
} from '../types.js';
import { compressPdf } from '../tools/compress.js';
import {
  convertDocxToPdf,
  convertHtmlToPdf,
  convertPdfContentToDocx,
  convertPdfContentToMarkdown,
  convertPdfContentToXlsx,
  convertPdfToPdfa,
  convertPdfToPptx,
  convertPptxToPdf,
  convertXlsxToPdf,
} from '../tools/conversions.js';
import { addPageNumbers, cropPdf, rotatePdf, watermarkPdf } from '../tools/edit-basic.js';
import {
  addFormFieldsToPdf,
  applyEditsToPdf,
  applyIrreversibleRedaction,
  fillPdfFormFields,
  inspectPdfFormFields,
  signPdfLocally,
} from '../tools/edit-redact-sign-forms.js';
import { imagesToPdf } from '../tools/images-to-pdf.js';
import {
  addBatesAndHeaderFooter,
  flattenPdf,
  imposeNupOrBooklet,
  inspectPdfMetadata,
  updateOrScrubMetadata,
} from '../tools/advanced.js';
import { embedOcrTextLayer } from '../tools/ocr.js';
import {
  extractPages,
  mergePdfs,
  organizePages,
  removePages,
  splitPdf,
} from '../tools/organize.js';
import { inspectPdfLock, protectPdf, repairPdf, unlockPdf } from '../tools/security.js';
import { runWorkflowOnFiles } from '../tools/workflow.js';
import { packageOutputsAsZip } from '../utils/files.js';

export interface PdfWorkerApi {
  mergePdfs(
    files: PdfInputFile[],
    options?: MergeOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  splitPdf(
    file: PdfInputFile,
    options: SplitOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile[]>;
  removePages(
    file: PdfInputFile,
    options: RemovePagesOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  extractPages(
    file: PdfInputFile,
    options: ExtractPagesOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile[]>;
  organizePages(
    file: PdfInputFile,
    options: OrganizePagesOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  rotatePdf(
    file: PdfInputFile,
    options: RotateOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  cropPdf(
    file: PdfInputFile,
    options: CropOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  watermarkPdf(
    file: PdfInputFile,
    options: WatermarkOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  addPageNumbers(
    file: PdfInputFile,
    options: PageNumbersOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  imagesToPdf(
    images: PdfInputFile[],
    options: ImagesToPdfOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  inspectPdfLock(file: PdfInputFile): Promise<PdfLockStatus>;
  protectPdf(
    file: PdfInputFile,
    options: ProtectPdfOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  unlockPdf(
    file: PdfInputFile,
    options?: UnlockPdfOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  repairPdf(
    file: PdfInputFile,
    options?: RepairPdfOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  compressPdf(
    file: PdfInputFile,
    options: CompressPdfOptions,
    onProgress?: ProgressCallback,
    rasterizedPages?: Array<{ jpegBytes: Uint8Array; widthPt: number; heightPt: number }>,
  ): Promise<CompressResult>;
  applyEditsToPdf(
    file: PdfInputFile,
    annotations: PdfEditAnnotation[],
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  applyIrreversibleRedaction(
    file: PdfInputFile,
    flattenedPages: Array<{
      pageIndex: number;
      pngBytes: Uint8Array;
      widthPt: number;
      heightPt: number;
    }>,
    regions: RedactRegion[],
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  signPdfLocally(
    file: PdfInputFile,
    options: SignPdfOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  inspectPdfFormFields(file: PdfInputFile): Promise<PdfFormFieldInfo[]>;
  fillPdfFormFields(
    file: PdfInputFile,
    values: Record<string, string | boolean>,
    flatten: boolean,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  addFormFieldsToPdf(
    file: PdfInputFile,
    specs: NewFormFieldSpec[],
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  embedOcrTextLayer(
    file: PdfInputFile,
    ocrPages: OcrPageData[],
    onProgress?: ProgressCallback,
  ): Promise<{ pdf: PdfOutputFile; extractedText: string }>;
  convertPdfContentToMarkdown(
    pages: ExtractedPageContent[],
    originalFilename: string,
  ): PdfOutputFile;
  convertPdfContentToDocx(
    pages: ExtractedPageContent[],
    originalFilename: string,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  convertPdfContentToXlsx(
    pages: ExtractedPageContent[],
    originalFilename: string,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  convertPdfToPptx(
    slides: Array<{ pageNumber: number; textLines: string[]; imageDataUrl?: string }>,
    mode: 'editable' | 'visual',
    originalFilename: string,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  convertDocxToPdf(
    file: PdfInputFile,
    options?: OfficeToPdfOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  convertXlsxToPdf(
    file: PdfInputFile,
    options?: OfficeToPdfOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  convertPptxToPdf(file: PdfInputFile, onProgress?: ProgressCallback): Promise<PdfOutputFile>;
  convertHtmlToPdf(
    htmlContent: string,
    filename?: string,
    options?: OfficeToPdfOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  convertPdfToPdfa(
    file: PdfInputFile,
    options: PdfToPdfaOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  runWorkflowOnFiles(
    files: PdfInputFile[],
    steps: WorkflowStep[],
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile[]>;
  inspectPdfMetadata(file: PdfInputFile): Promise<MetadataInspectResult>;
  updateOrScrubMetadata(
    file: PdfInputFile,
    options: MetadataScrubOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  addBatesAndHeaderFooter(
    file: PdfInputFile,
    options: BatesNumberingOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  imposeNupOrBooklet(
    file: PdfInputFile,
    options: NupImpositionOptions,
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile>;
  flattenPdf(
    file: PdfInputFile,
    options: FlattenPdfOptions,
    onProgress?: ProgressCallback,
    visualPages?: Array<{ pngBytes: Uint8Array; widthPt: number; heightPt: number }>,
  ): Promise<PdfOutputFile>;
  packageZip(files: PdfOutputFile[], zipName?: string): PdfOutputFile;
}

const workerApi: PdfWorkerApi = {
  mergePdfs: (files, options, onProgress) => mergePdfs(files, options, onProgress),
  splitPdf: (file, options, onProgress) => splitPdf(file, options, onProgress),
  removePages: (file, options, onProgress) => removePages(file, options, onProgress),
  extractPages: (file, options, onProgress) => extractPages(file, options, onProgress),
  organizePages: (file, options, onProgress) => organizePages(file, options, onProgress),
  rotatePdf: (file, options, onProgress) => rotatePdf(file, options, onProgress),
  cropPdf: (file, options, onProgress) => cropPdf(file, options, onProgress),
  watermarkPdf: (file, options, onProgress) => watermarkPdf(file, options, onProgress),
  addPageNumbers: (file, options, onProgress) => addPageNumbers(file, options, onProgress),
  imagesToPdf: (images, options, onProgress) => imagesToPdf(images, options, onProgress),
  inspectPdfLock: (file) => inspectPdfLock(file, qpdfWasmUrl),
  protectPdf: (file, options, onProgress) => protectPdf(file, options, onProgress, qpdfWasmUrl),
  unlockPdf: (file, options, onProgress) => unlockPdf(file, options, onProgress, qpdfWasmUrl),
  repairPdf: (file, options, onProgress) => repairPdf(file, options, onProgress, qpdfWasmUrl),
  compressPdf: (file, options, onProgress, rasterizedPages) =>
    compressPdf(file, options, onProgress, qpdfWasmUrl, rasterizedPages),
  applyEditsToPdf: (file, annotations, onProgress) =>
    applyEditsToPdf(file, annotations, onProgress),
  applyIrreversibleRedaction: (file, flattenedPages, regions, onProgress) => {
    const map = new Map(flattenedPages.map((p) => [p.pageIndex, p]));
    return applyIrreversibleRedaction(file, map, regions, onProgress);
  },
  signPdfLocally: (file, options, onProgress) => signPdfLocally(file, options, onProgress),
  inspectPdfFormFields: (file) => inspectPdfFormFields(file),
  fillPdfFormFields: (file, values, flatten, onProgress) =>
    fillPdfFormFields(file, values, flatten, onProgress),
  addFormFieldsToPdf: (file, specs, onProgress) => addFormFieldsToPdf(file, specs, onProgress),
  embedOcrTextLayer: (file, ocrPages, onProgress) => embedOcrTextLayer(file, ocrPages, onProgress),
  convertPdfContentToMarkdown: (pages, originalFilename) =>
    convertPdfContentToMarkdown(pages, originalFilename),
  convertPdfContentToDocx: (pages, originalFilename, onProgress) =>
    convertPdfContentToDocx(pages, originalFilename, onProgress),
  convertPdfContentToXlsx: (pages, originalFilename, onProgress) =>
    convertPdfContentToXlsx(pages, originalFilename, onProgress),
  convertPdfToPptx: (slides, mode, originalFilename, onProgress) =>
    convertPdfToPptx(slides, mode, originalFilename, onProgress),
  convertDocxToPdf: (file, options, onProgress) => convertDocxToPdf(file, options, onProgress),
  convertXlsxToPdf: (file, options, onProgress) => convertXlsxToPdf(file, options, onProgress),
  convertPptxToPdf: (file, onProgress) => convertPptxToPdf(file, onProgress),
  convertHtmlToPdf: (htmlContent, filename, options, onProgress) =>
    convertHtmlToPdf(htmlContent, filename, options, onProgress),
  convertPdfToPdfa: (file, options, onProgress) =>
    convertPdfToPdfa(file, options, onProgress, qpdfWasmUrl),
  runWorkflowOnFiles: (files, steps, onProgress) =>
    runWorkflowOnFiles(files, steps, onProgress, qpdfWasmUrl),
  inspectPdfMetadata: (file) => inspectPdfMetadata(file),
  updateOrScrubMetadata: (file, options, onProgress) =>
    updateOrScrubMetadata(file, options, onProgress, qpdfWasmUrl),
  addBatesAndHeaderFooter: (file, options, onProgress) =>
    addBatesAndHeaderFooter(file, options, onProgress),
  imposeNupOrBooklet: (file, options, onProgress) => imposeNupOrBooklet(file, options, onProgress),
  flattenPdf: (file, options, onProgress, visualPages) =>
    flattenPdf(file, options, onProgress, visualPages),
  packageZip: (files, zipName) => packageOutputsAsZip(files, zipName),
};

Comlink.expose(workerApi);
