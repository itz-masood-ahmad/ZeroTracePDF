import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { unzipSync, zipSync } from 'fflate';
import readXlsxFile from 'read-excel-file/universal-single-thread';
import {
  addFormFieldsToPdf,
  applyEditsToPdf,
  applyIrreversibleRedaction,
  assertMagicHeader,
  compressPdf,
  computeLineDiff,
  computePagePixelDiff,
  convertHtmlToPdf,
  convertPdfContentToDocx,
  convertPdfContentToMarkdown,
  convertPdfContentToXlsx,
  convertPdfToPdfa,
  convertPdfToPptx,
  convertPptxToPdf,
  convertXlsxToPdf,
  embedOcrTextLayer,
  fillPdfFormFields,
  inspectPdfFormFields,
  packageOutputsAsZip,
  sanitizeFilename,
  sanitizeHtmlForStaticRender,
  signPdfLocally,
  summarizeTextLocally,
  wipeByteBuffer,
} from '../src/index.js';

const SAMPLE_PNG_1X1 = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
    'base64',
  ),
);

async function makePdfWithMeta(title = 'Secret Draft'): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor('Confidential Author');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([400, 600]);
  page.drawText('Top Secret SSN 123-45-6789', { x: 40, y: 500, size: 16, font });
  return doc.save();
}

describe('Security hygiene guards', () => {
  it('sanitizes path traversal and unsafe characters in filenames', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('..\\..\\secret<file>:?.pdf')).toBe('secret_file___.pdf');
  });

  it('wipes sensitive byte buffers with zeros and enforces magic headers', () => {
    const secret = new Uint8Array([1, 2, 3, 4, 5]);
    wipeByteBuffer(secret);
    expect(Array.from(secret)).toEqual([0, 0, 0, 0, 0]);

    expect(() => assertMagicHeader(new Uint8Array([0x00, 0x01]), 'pdf', 'fake.pdf')).toThrow(
      /valid %PDF- header/,
    );
  });

  it('strips scripts and javascript URIs from HTML before rendering', () => {
    const clean = sanitizeHtmlForStaticRender(
      '<h1 onclick="alert(1)">Hello</h1><script>evil()</script><a href="javascript:steal()">x</a>',
    );
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('javascript:');
  });

  it('blocks slash-separated handlers, frames, and meta refresh', () => {
    const clean = sanitizeHtmlForStaticRender(
      '<svg/onload=alert(1)><iframe src="x"></iframe><meta http-equiv="refresh" content="0;url=x"><a href="java script:x">ok</a><p>keep</p>',
    );
    expect(clean).not.toMatch(/onload/i);
    expect(clean).not.toMatch(/<iframe/i);
    expect(clean).not.toMatch(/<meta/i);
    expect(clean).toContain('<p>keep</p>');
  });

  it('defeats nested tags, spaced end tags, and data/vbscript URLs', () => {
    const clean = sanitizeHtmlForStaticRender(
      '<scr<script>x</script>ipt>alert(1)</script ><script>a()</script foo><a href="vbscript:x">v</a><img src="data:text/html,x"><a href="jav\tascript:y">t</a>',
    );
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/vbscript:|javascript:|data:/i);
    expect(clean).not.toMatch(/jav\s*ascript/i);
  });

  it('escapes any surviving dangerous tag opener but keeps safe markup', () => {
    const clean = sanitizeHtmlForStaticRender('<h1>Title</h1>< script>x()< /script><p>ok</p>');
    expect(clean).not.toMatch(/<\s*\/?\s*script/i);
    expect(clean).toContain('<h1>Title</h1>');
    expect(clean).toContain('<p>ok</p>');
  });

  it('sanitizes ZIP entry names to prevent zip-slip paths', () => {
    const zip = packageOutputsAsZip([
      { name: '../../evil.pdf', bytes: new Uint8Array([1]), mimeType: 'application/pdf' },
      { name: 'evil.pdf', bytes: new Uint8Array([2]), mimeType: 'application/pdf' },
    ]);
    const names = Object.keys(unzipSync(zip.bytes));
    expect(names).toEqual(['evil.pdf', 'evil-1.pdf']);
  });
});

describe('Phase 2 core tools', () => {
  it('runs lossless QPDF compression and returns stats', async () => {
    const bytes = await makePdfWithMeta();
    const res = await compressPdf(
      { name: 'big.pdf', bytes },
      { preset: 'recommended', stripMetadata: true },
    );
    expect(res.output.name).toBe('big-compressed.pdf');
    expect(res.compressedBytes).toBeLessThanOrEqual(res.originalBytes);
  });

  it('applies text, rect, ink, and image edits', async () => {
    const bytes = await makePdfWithMeta();
    const edited = await applyEditsToPdf({ name: 'doc.pdf', bytes }, [
      {
        id: 't1',
        type: 'text',
        pageIndex: 0,
        xNorm: 0.1,
        yNorm: 0.2,
        text: 'Reviewed',
        fontSize: 16,
        colorHex: '#e11d48',
      },
      {
        id: 'r1',
        type: 'rect',
        pageIndex: 0,
        xNorm: 0.1,
        yNorm: 0.3,
        wNorm: 0.3,
        hNorm: 0.1,
        colorHex: '#fde047',
        opacity: 0.35,
        filled: true,
      },
      {
        id: 'i1',
        type: 'ink',
        pageIndex: 0,
        pointsNorm: [
          { x: 0.1, y: 0.5 },
          { x: 0.4, y: 0.55 },
        ],
        colorHex: '#0f172a',
        strokeWidth: 2,
      },
      {
        id: 'img1',
        type: 'image',
        pageIndex: 0,
        xNorm: 0.5,
        yNorm: 0.6,
        wNorm: 0.1,
        hNorm: 0.1,
        imageBytes: SAMPLE_PNG_1X1,
      },
    ]);
    const doc = await PDFDocument.load(edited.bytes);
    expect(doc.getPageCount()).toBe(1);
  });

  it('performs irreversible raster redaction and scrubs metadata', async () => {
    const bytes = await makePdfWithMeta('Sensitive Title');
    const redacted = await applyIrreversibleRedaction(
      { name: 'secret.pdf', bytes },
      new Map([[0, { pngBytes: SAMPLE_PNG_1X1, widthPt: 400, heightPt: 600 }]]),
      [{ id: 'red1', pageIndex: 0, xNorm: 0.1, yNorm: 0.1, wNorm: 0.5, hNorm: 0.1 }],
    );
    const doc = await PDFDocument.load(redacted.bytes);
    expect(doc.getTitle()).toBe('');
    expect(doc.getAuthor()).toBe('');
    expect(doc.getPageCount()).toBe(1);
  });

  it('signs PDF locally with visual signature and SHA-256 stamp', async () => {
    const bytes = await makePdfWithMeta();
    const signed = await signPdfLocally(
      { name: 'contract.pdf', bytes },
      {
        pageIndex: 0,
        xNorm: 0.5,
        yNorm: 0.75,
        wNorm: 0.25,
        hNorm: 0.1,
        signaturePngBytes: SAMPLE_PNG_1X1,
        signerName: 'Masood Ahmad',
        reason: 'Approved',
        embedDigestStamp: true,
      },
    );
    const doc = await PDFDocument.load(signed.bytes);
    expect(doc.getSubject()).toContain('ZeroTracePDF Signed | SHA-256:');
  });

  it('creates, inspects, fills, and flattens AcroForm fields', async () => {
    const bytes = await makePdfWithMeta();
    const fillable = await addFormFieldsToPdf({ name: 'blank.pdf', bytes }, [
      {
        id: 'f1',
        pageIndex: 0,
        type: 'text',
        name: 'fullName',
        xNorm: 0.1,
        yNorm: 0.2,
        wNorm: 0.4,
        hNorm: 0.06,
        defaultValue: 'Alice',
      },
      {
        id: 'f2',
        pageIndex: 0,
        type: 'checkbox',
        name: 'agreeTerms',
        xNorm: 0.1,
        yNorm: 0.35,
        wNorm: 0.05,
        hNorm: 0.05,
        defaultValue: false,
      },
    ]);

    const fields = await inspectPdfFormFields({ name: fillable.name, bytes: fillable.bytes });
    expect(fields.map((f) => f.name)).toEqual(['fullName', 'agreeTerms']);

    const filled = await fillPdfFormFields(
      { name: fillable.name, bytes: fillable.bytes },
      { fullName: 'Masood Ahmad', agreeTerms: true },
      true,
    );
    const afterFields = await inspectPdfFormFields({ name: filled.name, bytes: filled.bytes });
    expect(afterFields).toHaveLength(0);
  });

  it('embeds invisible OCR text layer and computes pixel + text diffs', async () => {
    const bytes = await makePdfWithMeta();
    const { pdf, extractedText } = await embedOcrTextLayer({ name: 'scan.pdf', bytes }, [
      {
        pageIndex: 0,
        imageWidthPx: 800,
        imageHeightPx: 1200,
        words: [{ text: 'Invoice', x0: 50, y0: 40, x1: 180, y1: 80 }],
        fullText: 'Invoice #1042',
      },
    ]);
    expect(pdf.name).toBe('scan-ocr.pdf');
    expect(extractedText).toContain('Invoice #1042');

    const a = new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255]);
    const b = new Uint8Array([0, 0, 0, 255, 0, 0, 0, 255]);
    const diff = computePagePixelDiff(a, b, 2, 1);
    expect(diff.diffPixels).toBe(1);
    expect(diff.diffPercent).toBe(50);

    const lineDiff = computeLineDiff('Line 1\nLine 2', 'Line 1\nLine 3');
    expect(lineDiff.some((d) => d.kind === 'removed' && d.text === 'Line 2')).toBe(true);
    expect(lineDiff.some((d) => d.kind === 'added' && d.text === 'Line 3')).toBe(true);
  });
});

describe('Phase 3 conversions & local AI', () => {
  const samplePages = [
    {
      pageNumber: 1,
      width: 595,
      height: 842,
      spans: [
        { text: 'Quarter', x: 50, y: 700, fontSize: 11, bold: true },
        { text: 'Revenue', x: 200, y: 700, fontSize: 11, bold: true },
        { text: 'Q1', x: 50, y: 680, fontSize: 11, bold: false },
        { text: '12500', x: 200, y: 680, fontSize: 11, bold: false },
      ],
      lines: [
        { text: 'Annual Financial Report', fontSize: 22, bold: true, y: 760 },
        {
          text: 'Revenue increased steadily across every quarter.',
          fontSize: 11,
          bold: false,
          y: 720,
        },
      ],
      fullText: 'Annual Financial Report Revenue increased steadily across every quarter.',
    },
  ];

  it('converts PDF content to Markdown, DOCX, XLSX, and PPTX locally', async () => {
    const md = convertPdfContentToMarkdown(samplePages, 'report.pdf');
    expect(new TextDecoder().decode(md.bytes)).toContain('# Annual Financial Report');

    const docxOut = await convertPdfContentToDocx(samplePages, 'report.pdf');
    expect(docxOut.bytes[0]).toBe(0x50);
    expect(docxOut.bytes[1]).toBe(0x4b);

    const xlsxOut = await convertPdfContentToXlsx(samplePages, 'report.pdf');
    const sheets = await readXlsxFile(xlsxOut.bytes);
    expect(sheets[0]?.data[1]?.[1]).toBe(12500);

    const roundTripPdf = await convertXlsxToPdf({ name: xlsxOut.name, bytes: xlsxOut.bytes });
    expect((await PDFDocument.load(roundTripPdf.bytes)).getPageCount()).toBeGreaterThanOrEqual(1);

    const pptxOut = await convertPdfToPptx(
      [{ pageNumber: 1, textLines: ['Slide Title', 'Bullet point'] }],
      'editable',
      'deck.pdf',
    );
    expect(pptxOut.bytes[0]).toBe(0x50);
    expect(pptxOut.bytes[1]).toBe(0x4b);
  });

  it('converts PPTX archive, sanitized HTML, and embeds PDF/A-2b XMP conformance', async () => {
    const fakePptx = zipSync({
      'ppt/slides/slide1.xml': new TextEncoder().encode(
        '<p:sld><a:t>Hello ZeroTracePDF</a:t><a:t>Zero Server Slides</a:t></p:sld>',
      ),
    });
    const pptPdf = await convertPptxToPdf({ name: 'slides.pptx', bytes: fakePptx });
    expect((await PDFDocument.load(pptPdf.bytes)).getPageCount()).toBe(1);

    const htmlPdf = await convertHtmlToPdf(
      '<h1>Title</h1><p>Safe text</p><script>alert(1)</script>',
      'page.html',
    );
    expect((await PDFDocument.load(htmlPdf.bytes)).getPageCount()).toBe(1);

    const pdfa = await convertPdfToPdfa(
      { name: 'archive.pdf', bytes: await makePdfWithMeta() },
      { conformance: '2b', title: 'Archived Record', author: 'Masood Ahmad' },
    );
    const rawPdfaText = new TextDecoder('latin1').decode(pdfa.bytes);
    expect(rawPdfaText).toContain('<pdfaid:part>2</pdfaid:part>');
    expect(rawPdfaText).toContain('<pdfaid:conformance>B</pdfaid:conformance>');
  });

  it('summarizes text locally offline with keywords and read time', () => {
    const summary = summarizeTextLocally(
      'ZeroTracePDF runs completely inside your browser without uploading files. ' +
        'All encryption uses AES-256 via WebAssembly QPDF workers. ' +
        'Documents stay strictly in volatile memory and are wiped after processing. ' +
        'GitHub Pages serves only static HTML, CSS, JavaScript, and WebAssembly assets.',
      2,
    );
    expect(summary.summarySentences).toHaveLength(2);
    expect(summary.keywords.length).toBeGreaterThan(0);
    expect(summary.wordCount).toBeGreaterThan(25);
  });
});
