import { PDFDocument } from 'pdf-lib';
import { runQpdf } from '../engines/qpdf.js';
import type {
  CompressPdfOptions,
  CompressResult,
  PdfInputFile,
  ProgressCallback,
} from '../types.js';
import { buildOutputFilename } from '../utils/files.js';
import { assertMagicHeader, sanitizeFilename } from '../utils/security-hygiene.js';

/**
 * Compresses PDF structure via QPDF object-stream compaction and stream recompression.
 * For recommended/extreme modes in browsers, caller can pass rasterized JPEG pages to rebuild
 * heavy image-laden PDFs at lower DPI/quality.
 */
export async function compressPdf(
  file: PdfInputFile,
  options: CompressPdfOptions,
  onProgress?: ProgressCallback,
  wasmUrl?: string,
  rasterizedPages?: Array<{ jpegBytes: Uint8Array; widthPt: number; heightPt: number }>,
): Promise<CompressResult> {
  assertMagicHeader(file.bytes, 'pdf', file.name);
  const originalBytes = file.bytes.byteLength;

  onProgress?.(20, 'Compacting PDF object streams...');
  const qpdfResult = await runQpdf(
    [
      '--object-streams=generate',
      '--recompress-flate',
      '--compress-streams=y',
      '--decode-level=specialized',
      '/in.pdf',
      '/out.pdf',
    ],
    { '/in.pdf': file.bytes },
    '/out.pdf',
    wasmUrl,
  );

  let bestBytes =
    (qpdfResult.exitCode === 0 || qpdfResult.exitCode === 3) && qpdfResult.outputBytes
      ? qpdfResult.outputBytes
      : file.bytes;

  if (options.stripMetadata) {
    try {
      const doc = await PDFDocument.load(bestBytes);
      doc.setTitle('');
      doc.setAuthor('');
      doc.setSubject('');
      doc.setKeywords([]);
      doc.setProducer('');
      doc.setCreator('');
      const stripped = await doc.save({ useObjectStreams: true });
      if (stripped.byteLength < bestBytes.byteLength) {
        bestBytes = stripped;
      }
    } catch {
      // Keep QPDF output if metadata stripping is skipped on edge cases
    }
  }

  if (rasterizedPages && rasterizedPages.length > 0 && options.preset !== 'low') {
    onProgress?.(70, 'Assembling downsampled image pages...');
    const rasterDoc = await PDFDocument.create();
    for (const pageItem of rasterizedPages) {
      const jpg = await rasterDoc.embedJpg(pageItem.jpegBytes);
      const page = rasterDoc.addPage([pageItem.widthPt, pageItem.heightPt]);
      page.drawImage(jpg, { x: 0, y: 0, width: pageItem.widthPt, height: pageItem.heightPt });
    }
    const rasterBytes = await rasterDoc.save({ useObjectStreams: true });
    if (rasterBytes.byteLength < bestBytes.byteLength) {
      bestBytes = rasterBytes;
    }
  }

  // Never output a file larger than original if compression yielded zero gain
  const finalBytes = bestBytes.byteLength < originalBytes ? bestBytes : file.bytes;
  const savedPercent =
    originalBytes > 0
      ? Math.max(0, Math.round(((originalBytes - finalBytes.byteLength) / originalBytes) * 100))
      : 0;

  onProgress?.(100, `Compression finished (${savedPercent}% smaller).`);

  return {
    output: {
      name: buildOutputFilename(sanitizeFilename(file.name), 'compressed'),
      bytes: finalBytes,
      mimeType: 'application/pdf',
    },
    originalBytes,
    compressedBytes: finalBytes.byteLength,
    savedPercent,
  };
}
