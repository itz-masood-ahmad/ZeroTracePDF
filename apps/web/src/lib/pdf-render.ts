import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker } from 'tesseract.js';
import {
  gunzipIfNeeded,
  stripPdfExtension,
  type ExtractedPageContent,
  type ExtractedSpan,
  type OcrPageData,
  type OcrWordBox,
  type PdfOutputFile,
  type RedactRegion,
} from '@zerotracepdf/pdf-core';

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

function copyBytes(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.byteLength);
  out.set(bytes);
  return out;
}

function loadPdfDocument(bytes: Uint8Array) {
  return pdfjsLib.getDocument({
    data: copyBytes(bytes),
    enableXfa: false,
  });
}

export async function renderPdfThumbnails(
  bytes: Uint8Array,
  maxPages = 60,
  scale = 0.35,
): Promise<PdfPreviewResult> {
  const loadingTask = loadPdfDocument(bytes);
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
      if (!ctx) throw new Error('Unable to create 2D canvas context for PDF preview.');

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

    return { pageCount, thumbnails, truncated: pageCount > maxPages };
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}

export async function renderPdfPagesToImages(
  bytes: Uint8Array,
  originalFilename: string,
  format: 'image/jpeg' | 'image/png',
  quality: number,
  scale: number,
  onProgress?: (progress: number, message: string) => void,
): Promise<PdfOutputFile[]> {
  const loadingTask = loadPdfDocument(bytes);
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
      if (!ctx) throw new Error('Unable to create 2D canvas context for image export.');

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

export async function rasterizePdfPagesForCompression(
  bytes: Uint8Array,
  scale: number,
  jpegQuality: number,
  onProgress?: (progress: number, message: string) => void,
): Promise<Array<{ jpegBytes: Uint8Array; widthPt: number; heightPt: number }>> {
  const loadingTask = loadPdfDocument(bytes);
  const pdf = await loadingTask.promise;
  const pages: Array<{ jpegBytes: Uint8Array; widthPt: number; heightPt: number }> = [];

  try {
    const total = pdf.numPages;
    for (let pageNumber = 1; pageNumber <= total; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to initialize canvas for compression.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('JPEG re-encoding failed.'))),
          'image/jpeg',
          jpegQuality,
        );
      });

      pages.push({
        jpegBytes: new Uint8Array(await blob.arrayBuffer()),
        widthPt: baseViewport.width,
        heightPt: baseViewport.height,
      });

      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;
      onProgress?.(
        Math.round((pageNumber / total) * 60),
        `Recompressing page ${pageNumber} of ${total}...`,
      );
    }
    return pages;
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}

export async function renderPagesWithBurnedRedactions(
  bytes: Uint8Array,
  regions: RedactRegion[],
  onProgress?: (progress: number, message: string) => void,
): Promise<Array<{ pageIndex: number; pngBytes: Uint8Array; widthPt: number; heightPt: number }>> {
  const byPage = new Map<number, RedactRegion[]>();
  for (const reg of regions) {
    const arr = byPage.get(reg.pageIndex) ?? [];
    arr.push(reg);
    byPage.set(reg.pageIndex, arr);
  }

  const loadingTask = loadPdfDocument(bytes);
  const pdf = await loadingTask.promise;
  const result: Array<{
    pageIndex: number;
    pngBytes: Uint8Array;
    widthPt: number;
    heightPt: number;
  }> = [];

  try {
    const entries = Array.from(byPage.entries());
    for (let i = 0; i < entries.length; i++) {
      const [pageIndex, pageRegions] = entries[i]!;
      const page = await pdf.getPage(pageIndex + 1);
      const baseViewport = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 2 });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to create canvas for redaction burn-in.');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;

      ctx.fillStyle = '#000000';
      for (const box of pageRegions) {
        ctx.fillRect(
          box.xNorm * canvas.width,
          box.yNorm * canvas.height,
          box.wNorm * canvas.width,
          box.hNorm * canvas.height,
        );
      }

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('PNG export failed during redaction.'))),
          'image/png',
        );
      });

      result.push({
        pageIndex,
        pngBytes: new Uint8Array(await blob.arrayBuffer()),
        widthPt: baseViewport.width,
        heightPt: baseViewport.height,
      });

      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;
      onProgress?.(
        Math.round(((i + 1) / entries.length) * 60),
        `Flattened redactions on page ${pageIndex + 1}...`,
      );
    }
    return result;
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}

async function renderPdfPageCanvas(
  bytes: Uint8Array,
  pageNumber: number,
  scale: number,
): Promise<{
  pageCount: number;
  pageNumber: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  cleanup: () => Promise<void>;
}> {
  const loadingTask = loadPdfDocument(bytes);
  const pdf = await loadingTask.promise;
  try {
    const safePage = Math.min(Math.max(1, pageNumber), pdf.numPages);
    const page = await pdf.getPage(safePage);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      page.cleanup();
      throw new Error('Unable to create 2D canvas context.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    page.cleanup();

    return {
      pageCount: pdf.numPages,
      pageNumber: safePage,
      canvas,
      ctx,
      cleanup: async () => {
        canvas.width = 0;
        canvas.height = 0;
        await pdf.cleanup();
        await loadingTask.destroy();
      },
    };
  } catch (err) {
    await pdf.cleanup();
    await loadingTask.destroy();
    throw err;
  }
}

export async function renderSinglePageToRgba(
  bytes: Uint8Array,
  pageNumber: number,
  scale = 1.25,
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number; dataUrl: string }> {
  const rendered = await renderPdfPageCanvas(bytes, pageNumber, scale);
  try {
    const imageData = rendered.ctx.getImageData(
      0,
      0,
      rendered.canvas.width,
      rendered.canvas.height,
    );
    return {
      rgba: imageData.data,
      width: imageData.width,
      height: imageData.height,
      dataUrl: rendered.canvas.toDataURL('image/png'),
    };
  } finally {
    await rendered.cleanup();
  }
}

export async function renderPdfPagePreview(
  bytes: Uint8Array,
  pageNumber: number,
  scale = 1.4,
): Promise<{
  pageCount: number;
  pageNumber: number;
  width: number;
  height: number;
  dataUrl: string;
}> {
  const rendered = await renderPdfPageCanvas(bytes, pageNumber, scale);
  try {
    return {
      pageCount: rendered.pageCount,
      pageNumber: rendered.pageNumber,
      width: rendered.canvas.width,
      height: rendered.canvas.height,
      dataUrl: rendered.canvas.toDataURL('image/png'),
    };
  } finally {
    await rendered.cleanup();
  }
}

export async function extractPdfStructuredContent(
  bytes: Uint8Array,
  onProgress?: (progress: number, message: string) => void,
): Promise<ExtractedPageContent[]> {
  const loadingTask = loadPdfDocument(bytes);
  const pdf = await loadingTask.promise;
  const pages: ExtractedPageContent[] = [];

  try {
    const total = pdf.numPages;
    for (let pageNumber = 1; pageNumber <= total; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      const styles = textContent.styles as Record<string, { fontFamily?: string }>;

      const spans: ExtractedSpan[] = [];
      for (const rawItem of textContent.items) {
        if (!('str' in rawItem) || !rawItem.str.trim()) continue;
        const tx = rawItem.transform;
        const fontSize = Math.max(6, Math.hypot(tx[0] ?? 10, tx[1] ?? 0));
        const rawWidth =
          'width' in rawItem && typeof rawItem.width === 'number' ? Math.max(0, rawItem.width) : 0;
        const fontFamily = styles[rawItem.fontName]?.fontFamily ?? '';
        const isBold = /bold|black|heavy/i.test(rawItem.fontName) || /bold|black/i.test(fontFamily);

        spans.push({
          text: rawItem.str,
          x: tx[4] ?? 0,
          y: tx[5] ?? 0,
          width: rawWidth,
          fontSize,
          bold: isBold,
        });
      }

      // Group spans sharing close vertical coordinates into readable lines, preserving column gaps.
      const sorted = [...spans].sort((a, b) => b.y - a.y || a.x - b.x);
      const lineBuckets: Array<{ y: number; maxFont: number; items: ExtractedSpan[] }> = [];
      for (const span of sorted) {
        const yTol = Math.max(4, Math.min(8, span.fontSize * 0.45));
        const bucket = lineBuckets.find((b) => Math.abs(b.y - span.y) <= yTol);
        if (bucket) {
          bucket.items.push(span);
          bucket.maxFont = Math.max(bucket.maxFont, span.fontSize);
        } else {
          lineBuckets.push({ y: span.y, maxFont: span.fontSize, items: [span] });
        }
      }

      lineBuckets.sort((a, b) => b.y - a.y);

      const lines = lineBuckets.map((bucket) => {
        bucket.items.sort((a, b) => a.x - b.x);
        const avgSize =
          bucket.items.reduce((acc, i) => acc + i.fontSize, 0) / Math.max(1, bucket.items.length);
        const colGapThreshold = Math.max(22, avgSize * 2.3);

        let text = '';
        let prevEndX = -Infinity;
        for (const item of bucket.items) {
          const piece = item.text.replace(/\s+/g, ' ').trim();
          if (!piece) continue;
          if (!text) {
            text = piece;
          } else {
            const gap = item.x - prevEndX;
            const prevEndsWithColon = /:\s*$/.test(text);
            const nextLooksLikeLabel = /^[A-Za-z][A-Za-z0-9 /&().-]{1,28}:/.test(piece);
            const sep =
              (!prevEndsWithColon || nextLooksLikeLabel) &&
              Number.isFinite(prevEndX) &&
              gap > colGapThreshold
                ? ' | '
                : ' ';
            text = `${text}${sep}${piece}`;
          }
          const estWidth =
            item.width && item.width > 0 ? item.width : piece.length * item.fontSize * 0.5;
          prevEndX = item.x + estWidth;
        }

        const bold = bucket.items.some((i) => i.bold);
        return { text: text.trim(), fontSize: avgSize, bold, y: bucket.y };
      });

      // Reconstruct paragraph and section breaks based on vertical line spacing and heading cues.
      const yDeltas: number[] = [];
      for (let i = 1; i < lines.length; i++) {
        const delta = lines[i - 1]!.y - lines[i]!.y;
        if (delta > 4 && delta < 40) yDeltas.push(delta);
      }
      yDeltas.sort((a, b) => a - b);
      const typicalStep = yDeltas[Math.floor(yDeltas.length / 2)] ?? 14;

      const textBlocks: string[] = [];
      for (let i = 0; i < lines.length; i++) {
        const curr = lines[i]!;
        if (!curr.text) continue;
        if (i === 0) {
          textBlocks.push(curr.text);
          continue;
        }
        const prev = lines[i - 1]!;
        const yDrop = prev.y - curr.y;
        const hasSectionGap = yDrop > Math.max(typicalStep * 1.45, curr.fontSize * 1.8);
        const fontShift =
          curr.fontSize >= prev.fontSize * 1.2 || prev.fontSize >= curr.fontSize * 1.2;
        const columnCountChanged =
          (curr.text.includes(' | ') && !prev.text.includes(' | ')) ||
          (!curr.text.includes(' | ') && prev.text.includes(' | '));
        const endsParagraph = /[.!?]$/.test(prev.text) && /^[A-Z0-9"']/.test(curr.text);
        const separator =
          hasSectionGap || fontShift || columnCountChanged || endsParagraph ? '\n\n' : '\n';
        textBlocks.push(`${separator}${curr.text}`);
      }

      pages.push({
        pageNumber,
        width: viewport.width,
        height: viewport.height,
        spans,
        lines,
        fullText: textBlocks.join('').trim(),
      });

      page.cleanup();
      onProgress?.(
        Math.round((pageNumber / total) * 50),
        `Extracted structure from page ${pageNumber} of ${total}...`,
      );
    }

    return pages;
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}

/**
 * Runs 100% offline Tesseract OCR locally using assets bundled under `${BASE_URL}tesseract/`
 * (or user-provided `.traineddata` / `.traineddata.gz` bytes for any language)
 * with zero external CDN requests and terminates the Tesseract worker immediately afterward.
 */
export async function runLocalTesseractOcr(
  bytes: Uint8Array,
  onProgress?: (progress: number, message: string) => void,
  customTrainedDataBytes?: Uint8Array,
): Promise<OcrPageData[]> {
  const baseHref = new URL(import.meta.env.BASE_URL || '/', window.location.href).href;
  const tessBase = new URL('tesseract/', baseHref).href;

  const simdSupported =
    typeof WebAssembly === 'object' &&
    WebAssembly.validate(
      new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0,
        253, 15, 253, 98, 11,
      ]),
    );

  const coreFile = simdSupported
    ? `${tessBase}tesseract-core-simd-lstm.wasm.js`
    : `${tessBase}tesseract-core-lstm.wasm.js`;

  onProgress?.(5, 'Initializing local Tesseract OCR engine...');
  const worker = await createWorker('eng', 1, {
    workerPath: `${tessBase}worker.min.js`,
    corePath: coreFile,
    langPath: tessBase.replace(/\/$/, ''),
    workerBlobURL: false,
    cacheMethod: 'none',
    gzip: true,
  });

  if (customTrainedDataBytes && customTrainedDataBytes.byteLength > 0) {
    onProgress?.(8, 'Loading custom offline traineddata model into WASM MEMFS...');
    const decompressed = gunzipIfNeeded(customTrainedDataBytes);
    const fsWorker = worker as unknown as {
      FS(method: string, args: unknown[]): Promise<unknown>;
    };
    await fsWorker.FS('writeFile', ['eng.traineddata', decompressed]);
    await worker.reinitialize('eng');
  }

  const loadingTask = loadPdfDocument(bytes);
  const pdf = await loadingTask.promise;
  const results: OcrPageData[] = [];

  try {
    const total = pdf.numPages;
    for (let pageNumber = 1; pageNumber <= total; pageNumber++) {
      onProgress?.(
        10 + Math.round(((pageNumber - 1) / total) * 70),
        `Running local OCR on page ${pageNumber} of ${total}...`,
      );

      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to create 2D canvas context for OCR.');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;

      const recognized = await worker.recognize(canvas, {}, { blocks: true, text: true });
      const words: OcrWordBox[] = [];
      const blocks = recognized.data.blocks ?? [];
      for (const block of blocks) {
        for (const para of block.paragraphs) {
          for (const line of para.lines) {
            for (const word of line.words) {
              if (word.text.trim()) {
                words.push({
                  text: word.text,
                  x0: word.bbox.x0,
                  y0: word.bbox.y0,
                  x1: word.bbox.x1,
                  y1: word.bbox.y1,
                });
              }
            }
          }
        }
      }

      results.push({
        pageIndex: pageNumber - 1,
        imageWidthPx: canvas.width,
        imageHeightPx: canvas.height,
        words,
        fullText: recognized.data.text || '',
      });

      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;
    }

    return results;
  } finally {
    await worker.terminate();
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}

export async function applyScanFilterToImageFile(
  file: File,
  filterMode: 'original' | 'grayscale' | 'bw',
): Promise<{ name: string; bytes: Uint8Array; previewUrl: string }> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Unable to initialize Canvas context for scan enhancement.');
  }

  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  if (filterMode !== 'original') {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
      const outVal =
        filterMode === 'bw'
          ? lum > 155
            ? 255
            : lum < 95
              ? 0
              : Math.min(255, Math.max(0, (lum - 95) * 4))
          : Math.min(255, Math.max(0, (lum - 128) * 1.25 + 128));
      data[i] = outVal;
      data[i + 1] = outVal;
      data[i + 2] = outVal;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode enhanced scan image.'))),
      'image/jpeg',
      0.88,
    );
  });

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const previewUrl = URL.createObjectURL(blob);
  canvas.width = 0;
  canvas.height = 0;
  return {
    name: file.name.replace(/\.[^.]+$/, '.jpg'),
    bytes,
    previewUrl,
  };
}
