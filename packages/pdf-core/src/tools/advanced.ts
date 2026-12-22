import { PDFDocument, PDFName, PDFRef, PageSizes, StandardFonts, rgb } from 'pdf-lib';
import { runQpdf } from '../engines/qpdf.js';
import type {
  BatesNumberingOptions,
  FlattenPdfOptions,
  MetadataInspectResult,
  MetadataScrubOptions,
  NupImpositionOptions,
  PdfInputFile,
  PdfOutputFile,
  ProgressCallback,
} from '../types.js';
import { buildOutputFilename, parseHexColor } from '../utils/files.js';
import { resolveTargetPageIndices } from '../utils/ranges.js';
import { sanitizeFilename } from '../utils/security-hygiene.js';
import { loadPdfSafely } from './pdf-helpers.js';

/** Reads Info dictionary fields and checks for embedded catalog XMP metadata streams. */
export async function inspectPdfMetadata(file: PdfInputFile): Promise<MetadataInspectResult> {
  const doc = await loadPdfSafely(file.bytes, file.name, false);
  const cDate = doc.getCreationDate();
  const mDate = doc.getModificationDate();

  return {
    fields: {
      title: doc.getTitle() ?? '',
      author: doc.getAuthor() ?? '',
      subject: doc.getSubject() ?? '',
      keywords: doc.getKeywords() ?? '',
      creator: doc.getCreator() ?? '',
      producer: doc.getProducer() ?? '',
    },
    creationDate: cDate ? cDate.toISOString() : '',
    modificationDate: mDate ? mDate.toISOString() : '',
    hasXmpMetadata: doc.catalog.has(PDFName.of('Metadata')),
    pageCount: doc.getPageCount(),
  };
}

/** Updates Info fields or performs a complete Zero-Trace metadata & XMP stream scrub. */
export async function updateOrScrubMetadata(
  file: PdfInputFile,
  options: MetadataScrubOptions,
  onProgress?: ProgressCallback,
  wasmUrl?: string,
): Promise<PdfOutputFile> {
  onProgress?.(20, 'Loading PDF document...');
  const doc = await loadPdfSafely(file.bytes, file.name, false);
  const totalPages = doc.getPageCount();

  if (options.mode === 'scrub') {
    onProgress?.(45, 'Wiping Info dictionary and XMP metadata stream...');
    doc.catalog.delete(PDFName.of('Metadata'));

    const infoRef = doc.context.trailerInfo.Info;
    if (infoRef instanceof PDFRef) {
      doc.context.delete(infoRef);
    }
    doc.context.trailerInfo.Info = undefined;

    let bytes = await doc.save();
    if (options.deepRewrite) {
      onProgress?.(75, 'Rewriting PDF objects cleanly via QPDF WASM...');
      const qpdfRes = await runQpdf(
        ['--linearize', '/in.pdf', '/out.pdf'],
        { '/in.pdf': bytes },
        '/out.pdf',
        wasmUrl,
      );
      if ((qpdfRes.exitCode === 0 || qpdfRes.exitCode === 3) && qpdfRes.outputBytes) {
        bytes = qpdfRes.outputBytes;
      }
    }

    onProgress?.(100, 'Metadata scrubbed.');
    return {
      name: buildOutputFilename(sanitizeFilename(file.name), 'scrubbed'),
      bytes,
      mimeType: 'application/pdf',
      pageCount: totalPages,
    };
  }

  doc.setTitle(options.fields.title);
  doc.setAuthor(options.fields.author);
  doc.setSubject(options.fields.subject);
  const keywords = options.fields.keywords
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  doc.setKeywords(keywords);
  doc.setCreator(options.fields.creator);
  doc.setProducer(options.fields.producer);
  doc.setModificationDate(new Date());

  const bytes = await doc.save();
  onProgress?.(100, 'Metadata updated.');
  return {
    name: buildOutputFilename(sanitizeFilename(file.name), 'metadata'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: totalPages,
  };
}

function formatBatesTemplate(
  template: string | undefined,
  batesCode: string,
  pageNum: number,
  totalPages: number,
): string {
  if (!template) return '';
  return template
    .replace(/\{bates\}/gi, batesCode)
    .replace(/\{page\}/gi, String(pageNum))
    .replace(/\{pages\}/gi, String(totalPages))
    .trim();
}

/** Stamps legal Bates codes and optional header/footer slots across target pages. */
export async function addBatesAndHeaderFooter(
  file: PdfInputFile,
  options: BatesNumberingOptions,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  onProgress?.(20, 'Loading PDF and embedding fonts...');
  const doc = await loadPdfSafely(file.bytes, file.name);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const totalPages = doc.getPageCount();
  const targetIndices = resolveTargetPageIndices(options.pages, totalPages);

  const fontSize = Math.min(36, Math.max(6, options.fontSize));
  const margin = Math.max(8, options.margin);
  const opacity = Math.min(1, Math.max(0.1, options.opacity));
  const digits = Math.min(12, Math.max(1, Math.floor(options.digits)));
  const color = parseHexColor(options.colorHex);
  const pdfColor = rgb(color.r, color.g, color.b);

  const slotsPresent = [
    options.topLeft,
    options.topCenter,
    options.topRight,
    options.bottomLeft,
    options.bottomCenter,
    options.bottomRight,
  ].some((v) => Boolean(v && v.trim()));

  for (let seq = 0; seq < targetIndices.length; seq++) {
    const idx = targetIndices[seq]!;
    const page = doc.getPage(idx);
    const { width, height } = page.getSize();
    const seqNumber = options.startNumber + seq;
    const batesCode = `${options.prefix}${String(seqNumber).padStart(digits, '0')}${options.suffix}`;

    const slotSpecs: Array<{
      text: string;
      vertical: 'top' | 'bottom';
      align: 'left' | 'center' | 'right';
    }> = [
      {
        text: formatBatesTemplate(options.topLeft, batesCode, idx + 1, totalPages),
        vertical: 'top',
        align: 'left',
      },
      {
        text: formatBatesTemplate(options.topCenter, batesCode, idx + 1, totalPages),
        vertical: 'top',
        align: 'center',
      },
      {
        text: formatBatesTemplate(options.topRight, batesCode, idx + 1, totalPages),
        vertical: 'top',
        align: 'right',
      },
      {
        text: formatBatesTemplate(options.bottomLeft, batesCode, idx + 1, totalPages),
        vertical: 'bottom',
        align: 'left',
      },
      {
        text: formatBatesTemplate(options.bottomCenter, batesCode, idx + 1, totalPages),
        vertical: 'bottom',
        align: 'center',
      },
      {
        text: formatBatesTemplate(
          slotsPresent ? options.bottomRight : '{bates}',
          batesCode,
          idx + 1,
          totalPages,
        ),
        vertical: 'bottom',
        align: 'right',
      },
    ];

    for (const slot of slotSpecs) {
      if (!slot.text) continue;
      const textWidth = font.widthOfTextAtSize(slot.text, fontSize);
      const textHeight = font.heightAtSize(fontSize);
      const y = slot.vertical === 'top' ? height - margin - textHeight : margin;

      let x = (width - textWidth) / 2;
      if (slot.align === 'left') x = margin;
      else if (slot.align === 'right') x = Math.max(margin, width - margin - textWidth);

      page.drawText(slot.text, { x, y, size: fontSize, font, color: pdfColor, opacity });
    }
  }

  onProgress?.(90, 'Saving stamped PDF...');
  const bytes = await doc.save();
  onProgress?.(100, 'Bates stamping complete.');

  return {
    name: buildOutputFilename(sanitizeFilename(file.name), 'bates'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: totalPages,
  };
}

function buildBookletSheetPairs(totalPages: number): Array<[number | null, number | null]> {
  const paddedTotal = Math.ceil(totalPages / 4) * 4;
  const pageOrBlank = (zeroIdx: number): number | null => (zeroIdx < totalPages ? zeroIdx : null);

  const sheets: Array<[number | null, number | null]> = [];
  let left = 0;
  let right = paddedTotal - 1;

  while (left < right) {
    // Front side of signature sheet: [outer-back, outer-front]
    sheets.push([pageOrBlank(right), pageOrBlank(left)]);
    // Reverse side of signature sheet: [inner-left, inner-right]
    sheets.push([pageOrBlank(left + 1), pageOrBlank(right - 1)]);
    left += 2;
    right -= 2;
  }

  return sheets;
}

/** Arranges source pages into N-up grids (2-up, 4-up, 6-up) or saddle-stitch booklets. */
export async function imposeNupOrBooklet(
  file: PdfInputFile,
  options: NupImpositionOptions,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  onProgress?.(15, 'Loading source pages for imposition...');
  const srcDoc = await loadPdfSafely(file.bytes, file.name);
  const srcCount = srcDoc.getPageCount();
  const outDoc = await PDFDocument.create();

  const baseSize = options.pageSize === 'letter' ? PageSizes.Letter : PageSizes.A4;
  const margin = Math.max(4, options.marginPt);

  let cols = 2;
  let rows = 1;
  let landscape = true;

  if (options.mode === '4-up') {
    cols = 2;
    rows = 2;
    landscape = false;
  } else if (options.mode === '6-up') {
    cols = 3;
    rows = 2;
    landscape = true;
  }

  const sheetW = landscape ? baseSize[1] : baseSize[0];
  const sheetH = landscape ? baseSize[0] : baseSize[1];
  const cellW = (sheetW - margin * (cols + 1)) / cols;
  const cellH = (sheetH - margin * (rows + 1)) / rows;

  const pageTuples: Array<Array<number | null>> =
    options.mode === 'booklet'
      ? buildBookletSheetPairs(srcCount)
      : (() => {
          const perSheet = cols * rows;
          const chunks: Array<Array<number | null>> = [];
          for (let i = 0; i < srcCount; i += perSheet) {
            const group: Array<number | null> = [];
            for (let j = 0; j < perSheet && i + j < srcCount; j++) {
              group.push(i + j);
            }
            chunks.push(group);
          }
          return chunks;
        })();

  const embeddedPages = await outDoc.embedPages(srcDoc.getPages());

  for (let sheetIdx = 0; sheetIdx < pageTuples.length; sheetIdx++) {
    const sheetSlots = pageTuples[sheetIdx]!;
    const outPage = outDoc.addPage([sheetW, sheetH]);

    for (let slotIdx = 0; slotIdx < sheetSlots.length; slotIdx++) {
      const srcPageIndex = sheetSlots[slotIdx];
      const col = slotIdx % cols;
      const row = Math.floor(slotIdx / cols);
      const cellX = margin + col * (cellW + margin);
      const cellY = sheetH - margin - (row + 1) * cellH - row * margin;

      if (options.drawBorders) {
        outPage.drawRectangle({
          x: cellX,
          y: cellY,
          width: cellW,
          height: cellH,
          borderColor: rgb(0.75, 0.78, 0.82),
          borderWidth: 0.6,
        });
      }

      if (srcPageIndex === null || srcPageIndex === undefined) continue;
      const embedded = embeddedPages[srcPageIndex]!;
      const scale = Math.min(
        cellW / Math.max(1, embedded.width),
        cellH / Math.max(1, embedded.height),
      );
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;
      const drawX = cellX + (cellW - drawW) / 2;
      const drawY = cellY + (cellH - drawH) / 2;

      outPage.drawPage(embedded, { x: drawX, y: drawY, width: drawW, height: drawH });
    }

    onProgress?.(
      25 + Math.round(((sheetIdx + 1) / pageTuples.length) * 65),
      `Composed sheet ${sheetIdx + 1} of ${pageTuples.length}...`,
    );
  }

  const bytes = await outDoc.save();
  onProgress?.(100, 'Imposition complete.');

  return {
    name: buildOutputFilename(sanitizeFilename(file.name), options.mode),
    bytes,
    mimeType: 'application/pdf',
    pageCount: outDoc.getPageCount(),
  };
}

/**
 * Permanently flattens AcroForm fields & interactive scripts, or rebuilds pages from
 * rasterized PNG frames so zero editable widgets, comments, or layers remain.
 */
export async function flattenPdf(
  file: PdfInputFile,
  options: FlattenPdfOptions,
  onProgress?: ProgressCallback,
  visualPages?: Array<{ pngBytes: Uint8Array; widthPt: number; heightPt: number }>,
): Promise<PdfOutputFile> {
  if (options.mode === 'visual' && visualPages && visualPages.length > 0) {
    onProgress?.(40, 'Rebuilding flat visual pages without layers...');
    const outDoc = await PDFDocument.create();
    for (let i = 0; i < visualPages.length; i++) {
      const vp = visualPages[i]!;
      const page = outDoc.addPage([vp.widthPt, vp.heightPt]);
      const png = await outDoc.embedPng(vp.pngBytes);
      page.drawImage(png, { x: 0, y: 0, width: vp.widthPt, height: vp.heightPt });
    }
    const bytes = await outDoc.save();
    onProgress?.(100, 'Visual flatten complete.');
    return {
      name: buildOutputFilename(sanitizeFilename(file.name), 'flattened'),
      bytes,
      mimeType: 'application/pdf',
      pageCount: visualPages.length,
    };
  }

  onProgress?.(30, 'Flattening interactive AcroForm fields...');
  const doc = await loadPdfSafely(file.bytes, file.name);
  try {
    const form = doc.getForm();
    if (form.getFields().length > 0) {
      form.flatten();
    }
  } catch {
    // Document has no AcroForm dictionary; continue structural cleanup cleanly
  }

  if (options.stripScripts !== false) {
    doc.catalog.delete(PDFName.of('OpenAction'));
    doc.catalog.delete(PDFName.of('AA'));
    for (const page of doc.getPages()) {
      page.node.delete(PDFName.of('AA'));
    }
  }

  const bytes = await doc.save();
  onProgress?.(100, 'Flatten complete.');
  return {
    name: buildOutputFilename(sanitizeFilename(file.name), 'flattened'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: doc.getPageCount(),
  };
}
