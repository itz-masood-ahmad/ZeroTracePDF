import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { stripPdfExtension, type PdfOutputFile } from '@localpdf/pdf-core';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface RenderedPageThumbnail {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
}

export interface PdfPreviewResult {
  pageCount: number;
  thumbnails: RenderedPageThumbnail[];
  truncated: boolean;
}

/**
 * Renders low-memory PNG data URLs for visual page grids in Organize/Remove/Extract/Split.
 */
export async function renderPdfThumbnails(
  bytes: Uint8Array,
  maxPages = 60,
  scale = 0.35,
): Promise<PdfPreviewResult> {
  const dataCopy = new Uint8Array(bytes.byteLength);
  dataCopy.set(bytes);

  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
  const pdf = await loadingTask.promise;

  try {
    const pageCount = pdf.numPages;
    const renderLimit = Math.min(pageCount, maxPages);
    const thumbnails: RenderedPageThumbnail[] = [];

    for (let pageNumber = 1; pageNumber <= renderLimit; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Unable to create 2D canvas context for PDF preview.');
      }

      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      thumbnails.push({
        pageNumber,
        dataUrl: canvas.toDataURL('image/png'),
        width: canvas.width,
        height: canvas.height,
      });

      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;
    }

    return {
      pageCount,
      thumbnails,
      truncated: pageCount > maxPages,
    };
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}

/**
 * Renders every page of a PDF to high-resolution JPG or PNG byte buffers locally.
 */
export async function renderPdfPagesToImages(
  bytes: Uint8Array,
  originalFilename: string,
  format: 'image/jpeg' | 'image/png',
  quality: number,
  scale: number,
  onProgress?: (progress: number, message: string) => void,
): Promise<PdfOutputFile[]> {
  const dataCopy = new Uint8Array(bytes.byteLength);
  dataCopy.set(bytes);

  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
  const pdf = await loadingTask.promise;
  const stem = stripPdfExtension(originalFilename);
  const ext = format === 'image/png' ? 'png' : 'jpg';
  const outputs: PdfOutputFile[] = [];

  try {
    const total = pdf.numPages;
    for (let pageNumber = 1; pageNumber <= total; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Unable to create 2D canvas context for image export.');
      }

      if (format === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      await page.render({ canvas, canvasContext: ctx, viewport }).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error(`Failed to encode page ${pageNumber}.`))),
          format,
          quality,
        );
      });

      outputs.push({
        name: `${stem}-page-${String(pageNumber).padStart(3, '0')}.${ext}`,
        bytes: new Uint8Array(await blob.arrayBuffer()),
        mimeType: format,
      });

      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;

      onProgress?.(
        Math.round((pageNumber / total) * 100),
        `Rendered page ${pageNumber} of ${total}...`,
      );
    }

    return outputs;
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}
