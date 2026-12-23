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
import type {
  LocalDocumentAnalysis,
  LocalPageInput,
  LocalSearchHit,
  LocalSummaryOptions,
} from '../tools/ai-local.js';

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
  ): Promise<PdfOutputFile>;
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
  summarizePagesLocally(
    pages: LocalPageInput[],
    options?: LocalSummaryOptions,
  ): Promise<LocalDocumentAnalysis>;
  searchDocumentLocally(
    pages: LocalPageInput[],
    query: string,
    topK?: number,
  ): Promise<LocalSearchHit[]>;
  packageZip(files: PdfOutputFile[], zipName?: string): Promise<PdfOutputFile>;
}

const workerApi: PdfWorkerApi = {
  mergePdfs: async (files, options, onProgress) => {
    const { mergePdfs } = await import('../tools/organize.js');
    return mergePdfs(files, options, onProgress);
  },
  splitPdf: async (file, options, onProgress) => {
    const { splitPdf } = await import('../tools/organize.js');
    return splitPdf(file, options, onProgress);
  },
  removePages: async (file, options, onProgress) => {
    const { removePages } = await import('../tools/organize.js');
    return removePages(file, options, onProgress);
  },
  extractPages: async (file, options, onProgress) => {
    const { extractPages } = await import('../tools/organize.js');
    return extractPages(file, options, onProgress);
  },
  organizePages: async (file, options, onProgress) => {
    const { organizePages } = await import('../tools/organize.js');
    return organizePages(file, options, onProgress);
  },
  rotatePdf: async (file, options, onProgress) => {
    const { rotatePdf } = await import('../tools/edit-basic.js');
    return rotatePdf(file, options, onProgress);
  },
  cropPdf: async (file, options, onProgress) => {
    const { cropPdf } = await import('../tools/edit-basic.js');
    return cropPdf(file, options, onProgress);
  },
  watermarkPdf: async (file, options, onProgress) => {
    const { watermarkPdf } = await import('../tools/edit-basic.js');
    return watermarkPdf(file, options, onProgress);
  },
  addPageNumbers: async (file, options, onProgress) => {
    const { addPageNumbers } = await import('../tools/edit-basic.js');
    return addPageNumbers(file, options, onProgress);
  },
  imagesToPdf: async (images, options, onProgress) => {
    const { imagesToPdf } = await import('../tools/images-to-pdf.js');
    return imagesToPdf(images, options, onProgress);
  },
  inspectPdfLock: async (file) => {
    const { inspectPdfLock } = await import('../tools/security.js');
    return inspectPdfLock(file, qpdfWasmUrl);
  },
  protectPdf: async (file, options, onProgress) => {
    const { protectPdf } = await import('../tools/security.js');
    return protectPdf(file, options, onProgress, qpdfWasmUrl);
  },
  unlockPdf: async (file, options, onProgress) => {
    const { unlockPdf } = await import('../tools/security.js');
    return unlockPdf(file, options, onProgress, qpdfWasmUrl);
  },
  repairPdf: async (file, options, onProgress) => {
    const { repairPdf } = await import('../tools/security.js');
    return repairPdf(file, options, onProgress, qpdfWasmUrl);
  },
  compressPdf: async (file, options, onProgress, rasterizedPages) => {
    const { compressPdf } = await import('../tools/compress.js');
    return compressPdf(file, options, onProgress, qpdfWasmUrl, rasterizedPages);
  },
  applyEditsToPdf: async (file, annotations, onProgress) => {
    const { applyEditsToPdf } = await import('../tools/edit-redact-sign-forms.js');
    return applyEditsToPdf(file, annotations, onProgress);
  },
  applyIrreversibleRedaction: async (file, flattenedPages, regions, onProgress) => {
    const { applyIrreversibleRedaction } = await import('../tools/edit-redact-sign-forms.js');
    const map = new Map(flattenedPages.map((p) => [p.pageIndex, p]));
    return applyIrreversibleRedaction(file, map, regions, onProgress);
  },
  signPdfLocally: async (file, options, onProgress) => {
    const { signPdfLocally } = await import('../tools/edit-redact-sign-forms.js');
    return signPdfLocally(file, options, onProgress);
  },
  inspectPdfFormFields: async (file) => {
    const { inspectPdfFormFields } = await import('../tools/edit-redact-sign-forms.js');
    return inspectPdfFormFields(file);
  },
  fillPdfFormFields: async (file, values, flatten, onProgress) => {
    const { fillPdfFormFields } = await import('../tools/edit-redact-sign-forms.js');
    return fillPdfFormFields(file, values, flatten, onProgress);
  },
  addFormFieldsToPdf: async (file, specs, onProgress) => {
    const { addFormFieldsToPdf } = await import('../tools/edit-redact-sign-forms.js');
    return addFormFieldsToPdf(file, specs, onProgress);
  },
  embedOcrTextLayer: async (file, ocrPages, onProgress) => {
    const { embedOcrTextLayer } = await import('../tools/ocr.js');
    return embedOcrTextLayer(file, ocrPages, onProgress);
  },
  convertPdfContentToMarkdown: async (pages, originalFilename) => {
    const { convertPdfContentToMarkdown } = await import('../tools/conversions.js');
    return convertPdfContentToMarkdown(pages, originalFilename);
  },
  convertPdfContentToDocx: async (pages, originalFilename, onProgress) => {
    const { convertPdfContentToDocx } = await import('../tools/conversions.js');
    return convertPdfContentToDocx(pages, originalFilename, onProgress);
  },
  convertPdfContentToXlsx: async (pages, originalFilename, onProgress) => {
    const { convertPdfContentToXlsx } = await import('../tools/conversions.js');
    return convertPdfContentToXlsx(pages, originalFilename, onProgress);
  },
  convertPdfToPptx: async (slides, mode, originalFilename, onProgress) => {
    const { convertPdfToPptx } = await import('../tools/conversions.js');
    return convertPdfToPptx(slides, mode, originalFilename, onProgress);
  },
  convertDocxToPdf: async (file, options, onProgress) => {
    const { convertDocxToPdf } = await import('../tools/conversions.js');
    return convertDocxToPdf(file, options, onProgress);
  },
  convertXlsxToPdf: async (file, options, onProgress) => {
    const { convertXlsxToPdf } = await import('../tools/conversions.js');
    return convertXlsxToPdf(file, options, onProgress);
  },
  convertPptxToPdf: async (file, onProgress) => {
    const { convertPptxToPdf } = await import('../tools/conversions.js');
    return convertPptxToPdf(file, onProgress);
  },
  convertHtmlToPdf: async (htmlContent, filename, options, onProgress) => {
    const { convertHtmlToPdf } = await import('../tools/conversions.js');
    return convertHtmlToPdf(htmlContent, filename, options, onProgress);
  },
  convertPdfToPdfa: async (file, options, onProgress) => {
    const { convertPdfToPdfa } = await import('../tools/conversions.js');
    return convertPdfToPdfa(file, options, onProgress, qpdfWasmUrl);
  },
  runWorkflowOnFiles: async (files, steps, onProgress) => {
    const { runWorkflowOnFiles } = await import('../tools/workflow.js');
    return runWorkflowOnFiles(files, steps, onProgress, qpdfWasmUrl);
  },
  inspectPdfMetadata: async (file) => {
    const { inspectPdfMetadata } = await import('../tools/advanced.js');
    return inspectPdfMetadata(file);
  },
  updateOrScrubMetadata: async (file, options, onProgress) => {
    const { updateOrScrubMetadata } = await import('../tools/advanced.js');
    return updateOrScrubMetadata(file, options, onProgress, qpdfWasmUrl);
  },
  addBatesAndHeaderFooter: async (file, options, onProgress) => {
    const { addBatesAndHeaderFooter } = await import('../tools/advanced.js');
    return addBatesAndHeaderFooter(file, options, onProgress);
  },
  imposeNupOrBooklet: async (file, options, onProgress) => {
    const { imposeNupOrBooklet } = await import('../tools/advanced.js');
    return imposeNupOrBooklet(file, options, onProgress);
  },
  flattenPdf: async (file, options, onProgress, visualPages) => {
    const { flattenPdf } = await import('../tools/advanced.js');
    return flattenPdf(file, options, onProgress, visualPages);
  },
  summarizePagesLocally: async (pages, options) => {
    const { summarizePagesLocally } = await import('../tools/ai-local.js');
    return summarizePagesLocally(pages, options);
  },
  searchDocumentLocally: async (pages, query, topK) => {
    const { searchDocumentLocally } = await import('../tools/ai-local.js');
    return searchDocumentLocally(pages, query, topK);
  },
  packageZip: async (files, zipName) => {
    const { packageOutputsAsZip } = await import('../utils/files.js');
    return packageOutputsAsZip(files, zipName);
  },
};

Comlink.expose(workerApi);
