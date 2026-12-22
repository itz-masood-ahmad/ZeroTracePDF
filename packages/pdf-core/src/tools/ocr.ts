import { StandardFonts, rgb } from 'pdf-lib';
import type { OcrPageData, PdfInputFile, PdfOutputFile, ProgressCallback } from '../types.js';
import { buildOutputFilename } from '../utils/files.js';
import { sanitizeFilename } from '../utils/security-hygiene.js';
import { loadPdfSafely } from './pdf-helpers.js';

/**
 * Overlays an invisible searchable OCR text layer onto an existing PDF so scanned pages
 * become selectable and searchable while preserving original appearance.
 */
export async function embedOcrTextLayer(
  file: PdfInputFile,
  ocrPages: OcrPageData[],
  onProgress?: ProgressCallback,
): Promise<{ pdf: PdfOutputFile; extractedText: string }> {
  onProgress?.(15, 'Embedding searchable OCR text layer...');
  const doc = await loadPdfSafely(file.bytes, file.name);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const totalPages = doc.getPageCount();
  const pageTranscripts: string[] = [];

  for (let i = 0; i < ocrPages.length; i++) {
    const ocr = ocrPages[i]!;
    if (ocr.pageIndex < 0 || ocr.pageIndex >= totalPages) continue;

    const page = doc.getPage(ocr.pageIndex);
    const { width, height } = page.getSize();
    const scaleX = width / Math.max(1, ocr.imageWidthPx);
    const scaleY = height / Math.max(1, ocr.imageHeightPx);

    for (const word of ocr.words) {
      const cleaned = word.text.replace(/[^\x20-\x7E]/g, ' ').trim();
      if (!cleaned) continue;
      const boxHeightPt = Math.max(6, (word.y1 - word.y0) * scaleY);
      const xPt = Math.max(0, word.x0 * scaleX);
      const yPt = Math.max(0, height - word.y1 * scaleY);

      try {
        page.drawText(cleaned, {
          x: xPt,
          y: yPt,
          size: Math.min(48, boxHeightPt * 0.85),
          font,
          color: rgb(0, 0, 0),
          opacity: 0,
        });
      } catch {
        // Skip glyphs not representable in WinAnsi standard Helvetica
      }
    }

    pageTranscripts.push(`--- Page ${ocr.pageIndex + 1} ---\n${ocr.fullText.trim()}`);
    onProgress?.(
      20 + Math.round(((i + 1) / ocrPages.length) * 75),
      `Indexed OCR text for page ${ocr.pageIndex + 1}...`,
    );
  }

  const bytes = await doc.save();
  onProgress?.(100, 'Searchable OCR PDF ready.');

  return {
    pdf: {
      name: buildOutputFilename(sanitizeFilename(file.name), 'ocr'),
      bytes,
      mimeType: 'application/pdf',
      pageCount: totalPages,
    },
    extractedText: pageTranscripts.join('\n\n'),
  };
}
