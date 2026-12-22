import * as Comlink from 'comlink';
import qpdfWasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url';
import type {
  CropOptions,
  ExtractPagesOptions,
  ImagesToPdfOptions,
  MergeOptions,
  OrganizePagesOptions,
  PageNumbersOptions,
  PdfInputFile,
  PdfLockStatus,
  PdfOutputFile,
  ProgressCallback,
  ProtectPdfOptions,
  RemovePagesOptions,
  RepairPdfOptions,
  RotateOptions,
  SplitOptions,
  UnlockPdfOptions,
  WatermarkOptions,
  WorkflowStep,
} from '../types.js';
import { addPageNumbers, cropPdf, rotatePdf, watermarkPdf } from '../tools/edit-basic.js';
import { imagesToPdf } from '../tools/images-to-pdf.js';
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
  runWorkflowOnFiles(
    files: PdfInputFile[],
    steps: WorkflowStep[],
    onProgress?: ProgressCallback,
  ): Promise<PdfOutputFile[]>;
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
  runWorkflowOnFiles: (files, steps, onProgress) =>
    runWorkflowOnFiles(files, steps, onProgress, qpdfWasmUrl),
  packageZip: (files, zipName) => packageOutputsAsZip(files, zipName),
};

Comlink.expose(workerApi);
