import * as Comlink from 'comlink';
import {
  runWithIsolatedPdfWorker,
  type PdfInputFile,
  type PdfOutputFile,
  type PdfWorkerApi,
} from '@localpdf/pdf-core';

function createPdfWorker(): Worker {
  return new Worker(new URL('../workers/pdf.worker.ts', import.meta.url), {
    type: 'module',
  });
}

export async function runPdfWorkerTask<T>(
  task: (
    api: Comlink.Remote<PdfWorkerApi>,
    wrapProgress: (
      cb: (progress: number, message: string) => void,
    ) => (p: number, m: string) => void,
  ) => Promise<T>,
): Promise<T> {
  return runWithIsolatedPdfWorker(createPdfWorker, (api) => task(api, (cb) => Comlink.proxy(cb)));
}

export async function fileToPdfInput(file: File): Promise<PdfInputFile> {
  const buffer = await file.arrayBuffer();
  return {
    name: file.name,
    bytes: new Uint8Array(buffer),
  };
}

/**
 * Ensures image bytes are PNG or JPEG before passing to pdf-lib.
 * WebP and other browser-decodable raster formats are transcoded locally via Canvas.
 */
export async function imageFileToPdfInput(file: File): Promise<PdfInputFile> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return fileToPdfInput(file);
  }

  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Unable to initialize Canvas context for image conversion.');
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode image as PNG.'))),
      'image/png',
    );
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return {
    name: file.name.replace(/\.[^.]+$/, '.png'),
    bytes,
  };
}

export function triggerLocalDownload(output: PdfOutputFile): void {
  const copy = new Uint8Array(output.bytes.byteLength);
  copy.set(output.bytes);
  const blob = new Blob([copy.buffer], { type: output.mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = output.name;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
