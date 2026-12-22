import { PDFDocument, PageSizes } from 'pdf-lib';
import type {
  ImagesToPdfOptions,
  PdfInputFile,
  PdfOutputFile,
  ProgressCallback,
} from '../types.js';

function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/**
 * Converts PNG or JPEG byte arrays into a multi-page PDF.
 * (Web callers pre-transcode WebP/AVIF to PNG via OffscreenCanvas before passing bytes here.)
 */
export async function imagesToPdf(
  images: PdfInputFile[],
  options: ImagesToPdfOptions,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  if (images.length === 0) {
    throw new Error('Select at least one image file.');
  }

  const doc = await PDFDocument.create();
  const margin = Math.max(0, options.marginPt);

  for (let i = 0; i < images.length; i++) {
    const imgFile = images[i]!;
    const embedded = isPng(imgFile.bytes)
      ? await doc.embedPng(imgFile.bytes)
      : isJpeg(imgFile.bytes)
        ? await doc.embedJpg(imgFile.bytes)
        : null;

    if (!embedded) {
      throw new Error(
        `Unsupported image binary for "${imgFile.name}". Expected PNG or JPEG bytes.`,
      );
    }

    const { width: imgW, height: imgH } = embedded;
    let pageW: number;
    let pageH: number;

    if (options.pageSize === 'fit') {
      pageW = imgW + margin * 2;
      pageH = imgH + margin * 2;
    } else {
      const base = options.pageSize === 'a4' ? PageSizes.A4 : PageSizes.Letter;
      const isLandscape =
        options.orientation === 'landscape' || (options.orientation === 'auto' && imgW > imgH);
      pageW = isLandscape ? base[1] : base[0];
      pageH = isLandscape ? base[0] : base[1];
    }

    const page = doc.addPage([pageW, pageH]);
    const availW = Math.max(10, pageW - margin * 2);
    const availH = Math.max(10, pageH - margin * 2);
    const scale = Math.min(availW / imgW, availH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;

    page.drawImage(embedded, { x, y, width: drawW, height: drawH });
    onProgress?.(
      Math.round(((i + 1) / images.length) * 90),
      `Embedded image ${i + 1} of ${images.length}...`,
    );
  }

  const bytes = await doc.save();
  onProgress?.(100, 'Images converted to PDF.');

  return {
    name: images.length === 1 ? `${images[0]!.name.replace(/\.[^.]+$/, '')}.pdf` : 'images.pdf',
    bytes,
    mimeType: 'application/pdf',
    pageCount: images.length,
  };
}
