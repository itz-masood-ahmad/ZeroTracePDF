import { StandardFonts, degrees, rgb } from 'pdf-lib';
import type {
  CropOptions,
  PageNumbersOptions,
  PdfInputFile,
  PdfOutputFile,
  ProgressCallback,
  RotateOptions,
  WatermarkOptions,
} from '../types.js';
import { buildOutputFilename, parseHexColor } from '../utils/files.js';
import { resolveTargetPageIndices } from '../utils/ranges.js';
import { loadPdfSafely } from './pdf-helpers.js';

/** Rotates selected (or all) pages clockwise by 90, 180, or 270 degrees. */
export async function rotatePdf(
  file: PdfInputFile,
  options: RotateOptions,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  onProgress?.(20, 'Loading PDF...');
  const doc = await loadPdfSafely(file.bytes, file.name);
  const targetIndices = resolveTargetPageIndices(options.pages, doc.getPageCount());

  for (const idx of targetIndices) {
    const page = doc.getPage(idx);
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + options.angle) % 360));
  }

  onProgress?.(85, 'Saving rotated PDF...');
  const bytes = await doc.save();
  onProgress?.(100, 'Rotation complete.');

  return {
    name: buildOutputFilename(file.name, 'rotated'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: doc.getPageCount(),
  };
}

/** Crops selected (or all) pages by uniform point or percentage margins. */
export async function cropPdf(
  file: PdfInputFile,
  options: CropOptions,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  onProgress?.(20, 'Loading PDF...');
  const doc = await loadPdfSafely(file.bytes, file.name);
  const targetIndices = resolveTargetPageIndices(options.pages, doc.getPageCount());

  for (const idx of targetIndices) {
    const page = doc.getPage(idx);
    const box = page.getCropBox();

    const left =
      options.unit === 'percent' ? (box.width * options.marginLeft) / 100 : options.marginLeft;
    const right =
      options.unit === 'percent' ? (box.width * options.marginRight) / 100 : options.marginRight;
    const top =
      options.unit === 'percent' ? (box.height * options.marginTop) / 100 : options.marginTop;
    const bottom =
      options.unit === 'percent' ? (box.height * options.marginBottom) / 100 : options.marginBottom;

    const newWidth = box.width - left - right;
    const newHeight = box.height - top - bottom;
    if (newWidth <= 4 || newHeight <= 4) {
      throw new Error(`Crop margins on page ${idx + 1} exceed available page dimensions.`);
    }

    page.setCropBox(box.x + left, box.y + bottom, newWidth, newHeight);
  }

  onProgress?.(85, 'Applying crop boxes...');
  const bytes = await doc.save();
  onProgress?.(100, 'Crop complete.');

  return {
    name: buildOutputFilename(file.name, 'cropped'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: doc.getPageCount(),
  };
}

/** Stamps a configurable text watermark across selected or all pages. */
export async function watermarkPdf(
  file: PdfInputFile,
  options: WatermarkOptions,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  const text = options.text.trim();
  if (!text) {
    throw new Error('Watermark text cannot be empty.');
  }

  onProgress?.(20, 'Loading PDF and embedding font...');
  const doc = await loadPdfSafely(file.bytes, file.name);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const color = parseHexColor(options.colorHex);
  const opacity = Math.min(1, Math.max(0.05, options.opacity));
  const fontSize = Math.min(144, Math.max(8, options.fontSize));
  const targetIndices = resolveTargetPageIndices(options.pages, doc.getPageCount());

  const textWidth = font.widthOfTextAtSize(text, fontSize);
  const textHeight = font.heightAtSize(fontSize);

  for (const idx of targetIndices) {
    const page = doc.getPage(idx);
    const { width, height } = page.getSize();

    if (options.position === 'tiled') {
      const stepX = Math.max(textWidth + 60, width / 3);
      const stepY = Math.max(textHeight + 80, height / 4);
      for (let x = 24; x < width; x += stepX) {
        for (let y = 36; y < height; y += stepY) {
          page.drawText(text, {
            x,
            y,
            size: fontSize,
            font,
            color: rgb(color.r, color.g, color.b),
            opacity,
            rotate: degrees(options.rotation),
          });
        }
      }
    } else {
      let x = (width - textWidth) / 2;
      let y = (height - textHeight) / 2;
      if (options.position === 'top-left') {
        x = 36;
        y = height - textHeight - 36;
      } else if (options.position === 'bottom-right') {
        x = Math.max(24, width - textWidth - 36);
        y = 36;
      }

      page.drawText(text, {
        x,
        y,
        size: fontSize,
        font,
        color: rgb(color.r, color.g, color.b),
        opacity,
        rotate: degrees(options.rotation),
      });
    }
  }

  onProgress?.(85, 'Writing watermarked PDF...');
  const bytes = await doc.save();
  onProgress?.(100, 'Watermark applied.');

  return {
    name: buildOutputFilename(file.name, 'watermarked'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: doc.getPageCount(),
  };
}

/** Stamps formatted page numbers across the PDF. */
export async function addPageNumbers(
  file: PdfInputFile,
  options: PageNumbersOptions,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  onProgress?.(20, 'Loading PDF...');
  const doc = await loadPdfSafely(file.bytes, file.name);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const totalPages = doc.getPageCount();
  const fontSize = Math.min(48, Math.max(6, options.fontSize));
  const margin = Math.max(8, options.margin);

  for (let idx = 0; idx < totalPages; idx++) {
    if (options.skipFirstPage && idx === 0) continue;

    const page = doc.getPage(idx);
    const { width, height } = page.getSize();
    const displayNum = options.startNumber + idx;
    const totalDisplay = options.startNumber + totalPages - 1;

    const label =
      options.format === 'n-of-total'
        ? `${displayNum} of ${totalDisplay}`
        : options.format === 'page-n'
          ? `Page ${displayNum}`
          : `${displayNum}`;

    const labelWidth = font.widthOfTextAtSize(label, fontSize);
    const labelHeight = font.heightAtSize(fontSize);

    const isTop = options.position.startsWith('top-');
    const y = isTop ? height - margin - labelHeight : margin;

    let x = (width - labelWidth) / 2;
    if (options.position.endsWith('-left')) {
      x = margin;
    } else if (options.position.endsWith('-right')) {
      x = Math.max(margin, width - margin - labelWidth);
    }

    page.drawText(label, {
      x,
      y,
      size: fontSize,
      font,
      color: rgb(0.15, 0.15, 0.18),
    });
  }

  onProgress?.(85, 'Saving numbered PDF...');
  const bytes = await doc.save();
  onProgress?.(100, 'Page numbers added.');

  return {
    name: buildOutputFilename(file.name, 'numbered'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: totalPages,
  };
}
