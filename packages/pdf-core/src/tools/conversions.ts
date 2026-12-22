import { Document, HeadingLevel, Packer, PageBreak, Paragraph, TextRun } from 'docx';
import { unzipSync } from 'fflate';
import mammoth from 'mammoth';
import { PDFDocument, PDFName, PageSizes, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import PptxGenJS from 'pptxgenjs';
import readXlsxFile from 'read-excel-file/universal-single-thread';
import writeXlsxFile, { type Cell, type Row } from 'write-excel-file/universal-single-thread';
import { runQpdf } from '../engines/qpdf.js';
import type {
  ExtractedPageContent,
  OfficeToPdfOptions,
  PdfInputFile,
  PdfOutputFile,
  PdfToPdfaOptions,
  ProgressCallback,
} from '../types.js';
import { buildOutputFilename, stripPdfExtension } from '../utils/files.js';
import {
  assertBufferBounds,
  assertMagicHeader,
  sanitizeFilename,
  sanitizeHtmlForStaticRender,
} from '../utils/security-hygiene.js';

interface TextBlock {
  kind: 'h1' | 'h2' | 'p' | 'li' | 'code';
  text: string;
}

function toAsciiSafe(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function wrapTextLines(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const safe = toAsciiSafe(text).trim();
  if (!safe) return [];
  const words = safe.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        current = word;
      } else {
        // Hard-break long tokens (URLs/hashes) so they never overflow margins
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

/** Shared vector PDF layout engine for structured documents (DOCX, HTML, XLSX, PPTX). */
async function renderTextBlocksToPdf(
  blocks: TextBlock[],
  options: OfficeToPdfOptions,
  title?: string,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  if (title) doc.setTitle(title);

  const regularFont = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);
  const monoFont = await doc.embedFont(StandardFonts.Courier);

  const [pageW, pageH] = options.pageSize === 'letter' ? PageSizes.Letter : PageSizes.A4;
  const margin = Math.max(20, options.marginPt);
  const contentWidth = pageW - margin * 2;

  let page = doc.addPage([pageW, pageH]);
  let cursorY = pageH - margin;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY - neededHeight < margin) {
      page = doc.addPage([pageW, pageH]);
      cursorY = pageH - margin;
    }
  };

  for (const block of blocks) {
    const font =
      block.kind === 'h1' || block.kind === 'h2'
        ? boldFont
        : block.kind === 'code'
          ? monoFont
          : regularFont;
    const fontSize =
      block.kind === 'h1' ? 18 : block.kind === 'h2' ? 14 : block.kind === 'code' ? 9.5 : 11;
    const lineHeight = fontSize * 1.42;
    const prefix = block.kind === 'li' ? '* ' : '';

    const wrapped = wrapTextLines(`${prefix}${block.text}`, font, fontSize, contentWidth);
    if (wrapped.length === 0) {
      cursorY -= lineHeight * 0.6;
      continue;
    }

    if (block.kind === 'h1' || block.kind === 'h2') {
      cursorY -= 6;
    }

    for (const line of wrapped) {
      ensureSpace(lineHeight);
      cursorY -= lineHeight;
      page.drawText(line, {
        x: block.kind === 'li' ? margin + 10 : margin,
        y: cursorY,
        size: fontSize,
        font,
        color: block.kind === 'h1' ? rgb(0.1, 0.12, 0.18) : rgb(0.15, 0.17, 0.22),
      });
    }
    cursorY -= block.kind === 'h1' ? 8 : 4;
  }

  return doc.save();
}

function parseSanitizedHtmlToBlocks(html: string): TextBlock[] {
  const safeHtml = sanitizeHtmlForStaticRender(html);
  const blocks: TextBlock[] = [];
  const blockRegex = /<(h1|h2|h3|p|li|pre|tr|div)\b[^>]*>([\s\S]*?)<\/\1>/gi;

  const stripTags = (raw: string) =>
    raw
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/td>\s*<td[^>]*>/gi, ' | ')
      .replace(/<\/th>\s*<th[^>]*>/gi, ' | ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      // Decode &amp; last so "&amp;lt;" becomes the literal text "&lt;", not "<".
      .replace(/&amp;/gi, '&')
      .replace(/\s+/g, ' ')
      .trim();

  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(safeHtml)) !== null) {
    const tag = match[1]!.toLowerCase();
    const text = stripTags(match[2]!);
    if (!text) continue;
    const kind: TextBlock['kind'] =
      tag === 'h1'
        ? 'h1'
        : tag === 'h2' || tag === 'h3'
          ? 'h2'
          : tag === 'li'
            ? 'li'
            : tag === 'pre'
              ? 'code'
              : 'p';
    blocks.push({ kind, text });
  }

  if (blocks.length === 0) {
    const plain = stripTags(safeHtml);
    if (plain) {
      blocks.push({ kind: 'p', text: plain });
    }
  }
  return blocks;
}

/** Converts extracted PDF page content into clean Markdown (.md). */
export function convertPdfContentToMarkdown(
  pages: ExtractedPageContent[],
  originalFilename: string,
): PdfOutputFile {
  const allFontSizes = pages.flatMap((p) => p.lines.map((l) => l.fontSize)).sort((a, b) => a - b);
  const medianSize = allFontSizes[Math.floor(allFontSizes.length / 2)] || 11;
  const sections: string[] = [];

  for (const page of pages) {
    const mdLines: string[] = [];
    for (const line of page.lines) {
      const trimmed = line.text.trim();
      if (!trimmed) continue;
      if (line.fontSize >= medianSize * 1.45) {
        mdLines.push(`# ${trimmed}`);
      } else if (line.fontSize >= medianSize * 1.2) {
        mdLines.push(`## ${trimmed}`);
      } else if (/^[\u2022\-*]\s+/.test(trimmed)) {
        mdLines.push(`- ${trimmed.replace(/^[\u2022\-*]\s+/, '')}`);
      } else if (line.bold && trimmed.length < 90) {
        mdLines.push(`### ${trimmed}`);
      } else {
        mdLines.push(trimmed);
      }
    }
    sections.push(`<!-- Page ${page.pageNumber} -->\n\n${mdLines.join('\n\n')}`);
  }

  const markdown = sections.join('\n\n---\n\n');
  return {
    name: buildOutputFilename(sanitizeFilename(originalFilename), 'converted', 'md'),
    bytes: new TextEncoder().encode(markdown),
    mimeType: 'text/markdown; charset=utf-8',
    pageCount: pages.length,
  };
}

/** Converts extracted PDF page content into an editable Word (.docx) document. */
export async function convertPdfContentToDocx(
  pages: ExtractedPageContent[],
  originalFilename: string,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  onProgress?.(20, 'Structuring Word document paragraphs...');
  const allFontSizes = pages.flatMap((p) => p.lines.map((l) => l.fontSize)).sort((a, b) => a - b);
  const medianSize = allFontSizes[Math.floor(allFontSizes.length / 2)] || 11;
  const children: Paragraph[] = [];

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const page = pages[pIdx]!;
    for (const line of page.lines) {
      const trimmed = line.text.trim();
      if (!trimmed) continue;

      if (line.fontSize >= medianSize * 1.45) {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            children: [new TextRun({ text: trimmed, bold: true })],
          }),
        );
      } else if (line.fontSize >= medianSize * 1.2) {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: trimmed, bold: true })],
          }),
        );
      } else {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: trimmed, bold: line.bold })],
          }),
        );
      }
    }

    if (pIdx < pages.length - 1) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
  }

  onProgress?.(75, 'Packaging .docx archive locally...');
  const doc = new Document({
    sections: [{ children: children.length > 0 ? children : [new Paragraph('')] }],
  });
  const arrayBuffer = await Packer.toArrayBuffer(doc);
  const buffer = new Uint8Array(arrayBuffer);
  onProgress?.(100, 'Word (.docx) ready.');

  return {
    name: buildOutputFilename(sanitizeFilename(originalFilename), 'converted', 'docx'),
    bytes: buffer,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    pageCount: pages.length,
  };
}

/**
 * Clusters PDF text spans by Y row and X column to reconstruct an Excel (.xlsx) workbook.
 */
export async function convertPdfContentToXlsx(
  pages: ExtractedPageContent[],
  originalFilename: string,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  onProgress?.(25, 'Detecting tabular rows and columns...');

  const sheets: Array<{ sheet: string; data: Row[] }> = pages.map((page) => {
    const sorted = [...page.spans].sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: Array<Array<{ x: number; text: string }>> = [];
    const yTolerance = 6;

    for (const span of sorted) {
      const cleaned = span.text.trim();
      if (!cleaned) continue;
      const lastRow = rows[rows.length - 1];
      const existingSpan = lastRow?.[0];
      // Cluster spans sharing a horizontal baseline band
      if (
        existingSpan &&
        Math.abs(span.y - (sorted.find((s) => s.text.trim() === existingSpan.text)?.y ?? span.y)) <=
          yTolerance
      ) {
        lastRow.push({ x: span.x, text: cleaned });
      } else {
        rows.push([{ x: span.x, text: cleaned }]);
      }
    }

    const sheetRows: Row[] = [];
    if (rows.length === 0 && page.lines.length > 0) {
      for (const line of page.lines) {
        const cols = line.text
          .trim()
          .split(/\s{2,}|\t/)
          .filter(Boolean);
        sheetRows.push(
          cols.map((val): Cell => {
            const num = Number(val.replace(/,/g, ''));
            if (val && !Number.isNaN(num) && /^-?\d[\d,.]*$/.test(val)) {
              return { type: Number, value: num };
            }
            return { type: String, value: val };
          }),
        );
      }
    } else {
      for (const row of rows) {
        row.sort((a, b) => a.x - b.x);
        const cells: Cell[] = [];
        for (const item of row) {
          const num = Number(item.text.replace(/,/g, ''));
          if (item.text && !Number.isNaN(num) && /^-?\d[\d,.]*$/.test(item.text)) {
            cells.push({ type: Number, value: num });
          } else {
            cells.push({ type: String, value: item.text });
          }
        }
        if (cells.length > 0) sheetRows.push(cells);
      }
    }

    return {
      sheet: `Page_${page.pageNumber}`,
      data: sheetRows.length > 0 ? sheetRows : [[{ type: String, value: '' }]],
    };
  });

  onProgress?.(75, 'Generating .xlsx spreadsheet locally...');
  const xlsxOut = await writeXlsxFile(sheets);
  const arrayBuffer = await xlsxOut.toArrayBuffer();
  onProgress?.(100, 'Excel (.xlsx) ready.');

  return {
    name: buildOutputFilename(sanitizeFilename(originalFilename), 'tables', 'xlsx'),
    bytes: new Uint8Array(arrayBuffer),
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pageCount: pages.length,
  };
}

/** Converts PDF pages into an editable or visual PowerPoint (.pptx) deck. */
export async function convertPdfToPptx(
  slides: Array<{ pageNumber: number; textLines: string[]; imageDataUrl?: string }>,
  mode: 'editable' | 'visual',
  originalFilename: string,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  onProgress?.(25, 'Building PowerPoint presentation...');
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';

  for (let i = 0; i < slides.length; i++) {
    const item = slides[i]!;
    const slide = pptx.addSlide();

    if (mode === 'visual' && item.imageDataUrl) {
      slide.addImage({
        data: item.imageDataUrl,
        x: 0,
        y: 0,
        w: '100%',
        h: '100%',
      });
    } else {
      const bodyText = item.textLines.join('\n') || `Slide ${item.pageNumber}`;
      slide.addText(bodyText, {
        x: 0.6,
        y: 0.5,
        w: 8.8,
        h: 4.6,
        fontSize: 14,
        color: '1e293b',
        valign: 'top',
      });
    }
    onProgress?.(30 + Math.round(((i + 1) / slides.length) * 50), `Added slide ${i + 1}...`);
  }

  const bytes = (await pptx.write({ outputType: 'uint8array' })) as Uint8Array;
  onProgress?.(100, 'PowerPoint (.pptx) ready.');

  return {
    name: buildOutputFilename(sanitizeFilename(originalFilename), 'slides', 'pptx'),
    bytes,
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    pageCount: slides.length,
  };
}

/** Converts a Word (.docx) document into PDF locally using mammoth + pdf-lib. */
export async function convertDocxToPdf(
  file: PdfInputFile,
  options: OfficeToPdfOptions = { pageSize: 'a4', marginPt: 42 },
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  assertMagicHeader(file.bytes, 'zip', file.name);
  onProgress?.(25, 'Parsing Word (.docx) structure locally...');

  const copy = new Uint8Array(file.bytes.byteLength);
  copy.set(file.bytes);
  const res = await mammoth.convertToHtml({ arrayBuffer: copy.buffer });
  const blocks = parseSanitizedHtmlToBlocks(res.value);

  onProgress?.(70, 'Rendering PDF pages...');
  const pdfBytes = await renderTextBlocksToPdf(blocks, options, stripPdfExtension(file.name));
  onProgress?.(100, 'Word converted to PDF.');

  return {
    name: buildOutputFilename(sanitizeFilename(file.name), 'converted', 'pdf'),
    bytes: pdfBytes,
    mimeType: 'application/pdf',
  };
}

/** Converts an Excel (.xlsx) workbook into a tabular multi-page PDF locally. */
export async function convertXlsxToPdf(
  file: PdfInputFile,
  options: OfficeToPdfOptions = { pageSize: 'a4', marginPt: 36 },
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  assertMagicHeader(file.bytes, 'zip', file.name);
  onProgress?.(25, 'Reading Excel (.xlsx) sheets locally...');

  const copy = new Uint8Array(file.bytes.byteLength);
  copy.set(file.bytes);
  const sheets = await readXlsxFile(copy.buffer);
  const blocks: TextBlock[] = [];

  for (const sheet of sheets) {
    blocks.push({ kind: 'h1', text: sheet.sheet });
    for (const row of sheet.data) {
      const rowText = row
        .map((cell) => (cell === null || cell === undefined ? '' : String(cell)))
        .join('  |  ')
        .trim();
      if (rowText) {
        blocks.push({ kind: 'code', text: rowText });
      }
    }
  }

  onProgress?.(75, 'Rendering spreadsheet PDF...');
  const pdfBytes = await renderTextBlocksToPdf(blocks, options, stripPdfExtension(file.name));
  onProgress?.(100, 'Excel converted to PDF.');

  return {
    name: buildOutputFilename(sanitizeFilename(file.name), 'converted', 'pdf'),
    bytes: pdfBytes,
    mimeType: 'application/pdf',
  };
}

/** Converts a PowerPoint (.pptx) archive into a widescreen 16:9 PDF locally. */
export async function convertPptxToPdf(
  file: PdfInputFile,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  assertMagicHeader(file.bytes, 'zip', file.name);
  onProgress?.(25, 'Extracting PowerPoint slides locally...');

  const entries = unzipSync(file.bytes);
  const slideKeys = Object.keys(entries)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const numA = Number(a.match(/\d+/)?.[0] ?? 0);
      const numB = Number(b.match(/\d+/)?.[0] ?? 0);
      return numA - numB;
    });

  if (slideKeys.length === 0) {
    throw new Error(`No presentation slides found inside "${sanitizeFilename(file.name)}".`);
  }

  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const slideW = 960;
  const slideH = 540;
  const margin = 48;

  for (let idx = 0; idx < slideKeys.length; idx++) {
    const key = slideKeys[idx]!;
    const xml = new TextDecoder('utf-8').decode(entries[key]!);
    const texts: string[] = [];
    const textRegex = /<a:t[^>]*>([\s\S]*?)<\/a:t>/g;
    let m: RegExpExecArray | null;
    while ((m = textRegex.exec(xml)) !== null) {
      const decoded = m[1]!
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        // Decode &amp; last to avoid double-unescaping "&amp;lt;".
        .replace(/&amp;/g, '&')
        .trim();
      if (decoded) texts.push(decoded);
    }

    const page = doc.addPage([slideW, slideH]);
    let y = slideH - margin;
    const heading = texts[0] ?? `Slide ${idx + 1}`;
    for (const line of wrapTextLines(heading, bold, 24, slideW - margin * 2)) {
      y -= 32;
      page.drawText(line, { x: margin, y, size: 24, font: bold, color: rgb(0.1, 0.12, 0.18) });
    }
    y -= 16;

    for (const bodyItem of texts.slice(1)) {
      for (const line of wrapTextLines(bodyItem, regular, 15, slideW - margin * 2)) {
        if (y < margin + 20) break;
        y -= 22;
        page.drawText(line, { x: margin, y, size: 15, font: regular, color: rgb(0.2, 0.23, 0.28) });
      }
      y -= 6;
    }

    onProgress?.(
      30 + Math.round(((idx + 1) / slideKeys.length) * 65),
      `Rendered slide ${idx + 1}...`,
    );
  }

  const bytes = await doc.save();
  onProgress?.(100, 'PowerPoint converted to PDF.');
  return {
    name: buildOutputFilename(sanitizeFilename(file.name), 'slides', 'pdf'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: slideKeys.length,
  };
}

/** Sanitizes HTML (preventing XSS/script execution) and converts it into a clean PDF. */
export async function convertHtmlToPdf(
  htmlContent: string,
  filename = 'webpage.html',
  options: OfficeToPdfOptions = { pageSize: 'a4', marginPt: 40 },
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  assertBufferBounds(new TextEncoder().encode(htmlContent), filename, 20 * 1024 * 1024);
  onProgress?.(30, 'Sanitizing HTML and laying out PDF pages...');
  const blocks = parseSanitizedHtmlToBlocks(htmlContent);
  const bytes = await renderTextBlocksToPdf(blocks, options, stripPdfExtension(filename));
  onProgress?.(100, 'HTML converted to PDF.');

  return {
    name: buildOutputFilename(sanitizeFilename(filename), 'converted', 'pdf'),
    bytes,
    mimeType: 'application/pdf',
  };
}

/**
 * Normalizes PDF structure via QPDF and embeds ISO PDF/A-1b or PDF/A-2b XMP conformance metadata.
 */
export async function convertPdfToPdfa(
  file: PdfInputFile,
  options: PdfToPdfaOptions,
  onProgress?: ProgressCallback,
  wasmUrl?: string,
): Promise<PdfOutputFile> {
  assertMagicHeader(file.bytes, 'pdf', file.name);
  onProgress?.(25, 'Normalizing PDF structure for archival...');

  const qpdfRes = await runQpdf(
    ['--linearize', '--object-streams=disable', '/in.pdf', '/norm.pdf'],
    { '/in.pdf': file.bytes },
    '/norm.pdf',
    wasmUrl,
  );

  const baseBytes =
    (qpdfRes.exitCode === 0 || qpdfRes.exitCode === 3) && qpdfRes.outputBytes
      ? qpdfRes.outputBytes
      : file.bytes;

  onProgress?.(65, `Embedding PDF/A-${options.conformance} XMP metadata...`);
  const doc = await PDFDocument.load(baseBytes);
  const part = options.conformance === '1b' ? '1' : '2';
  const nowIso = new Date().toISOString();
  const title = (options.title || stripPdfExtension(file.name)).replace(/[<>&]/g, '');
  const author = (options.author || 'ZeroTracePDF Archiver').replace(/[<>&]/g, '');

  doc.setTitle(title);
  doc.setAuthor(author);
  doc.setProducer('ZeroTracePDF PDF/A Converter');
  doc.setCreator('ZeroTracePDF');
  doc.setCreationDate(new Date());
  doc.setModificationDate(new Date());

  const xmpXml = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about=""
      xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"
      xmlns:dc="http://purl.org/dc/elements/1.1/"
      xmlns:xmp="http://ns.adobe.com/xap/1.0/">
      <pdfaid:part>${part}</pdfaid:part>
      <pdfaid:conformance>B</pdfaid:conformance>
      <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${title}</rdf:li></rdf:Alt></dc:title>
      <dc:creator><rdf:Seq><rdf:li>${author}</rdf:li></rdf:Seq></dc:creator>
      <xmp:CreateDate>${nowIso}</xmp:CreateDate>
      <xmp:ModifyDate>${nowIso}</xmp:ModifyDate>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

  const metadataStream = doc.context.stream(xmpXml, {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  const metadataRef = doc.context.register(metadataStream);
  doc.catalog.set(PDFName.of('Metadata'), metadataRef);

  const bytes = await doc.save({ useObjectStreams: false });
  onProgress?.(100, `PDF/A-${options.conformance} ready.`);

  return {
    name: buildOutputFilename(sanitizeFilename(file.name), `pdfa-${options.conformance}`),
    bytes,
    mimeType: 'application/pdf',
    pageCount: doc.getPageCount(),
  };
}
