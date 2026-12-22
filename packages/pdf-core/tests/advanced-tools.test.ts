import { PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  addBatesAndHeaderFooter,
  addFormFieldsToPdf,
  convertPdfToPdfa,
  flattenPdf,
  imposeNupOrBooklet,
  inspectPdfMetadata,
  runWorkflowOnFiles,
  splitPdf,
  TOOL_CATALOG,
  updateOrScrubMetadata,
} from '../src/index.js';

async function buildSamplePdf(pageCount = 4, withRichMeta = false): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([400, 560]);
    page.drawText(`Document Content Page ${i + 1}`, { x: 40, y: 500, size: 16 });
  }
  if (withRichMeta) {
    doc.setTitle('Confidential Strategy');
    doc.setAuthor('Alice Smith');
    doc.setSubject('Internal Memo');
    doc.setCreator('Secret Editor v9');
    doc.setProducer('Secret Engine');
  }
  return doc.save();
}

describe('ZeroTracePDF Advanced Features (v0.4.0)', () => {
  it('registers all 34 ready tools across the suite', () => {
    expect(TOOL_CATALOG).toHaveLength(34);
    expect(TOOL_CATALOG.every((t) => t.status === 'ready')).toBe(true);
  });

  it('inspects, edits, and completely scrubs Info + XMP metadata via QPDF rewrite', async () => {
    const sourceBytes = await buildSamplePdf(2, true);
    const pdfa = await convertPdfToPdfa(
      { name: 'leaked.pdf', bytes: sourceBytes },
      { conformance: '1b', title: 'Confidential Record', author: 'Masood Ahmad' },
    );

    const before = await inspectPdfMetadata({ name: 'leaked.pdf', bytes: pdfa.bytes });
    expect(before.fields.author).toBe('Masood Ahmad');
    expect(before.hasXmpMetadata).toBe(true);

    const scrubbed = await updateOrScrubMetadata(
      { name: 'leaked.pdf', bytes: pdfa.bytes },
      { mode: 'scrub', deepRewrite: true },
    );
    const afterScrub = await inspectPdfMetadata({ name: scrubbed.name, bytes: scrubbed.bytes });
    expect(afterScrub.fields.title).toBe('');
    expect(afterScrub.fields.author).toBe('');
    expect(afterScrub.fields.creator).toBe('');
    expect(afterScrub.fields.producer).toBe('');
    expect(afterScrub.hasXmpMetadata).toBe(false);

    const edited = await updateOrScrubMetadata(
      { name: scrubbed.name, bytes: scrubbed.bytes },
      {
        mode: 'edit',
        fields: {
          title: 'Clean Release',
          author: 'ZeroTracePDF',
          subject: 'Public',
          keywords: 'privacy, pdf',
          creator: 'ZeroTracePDF',
          producer: 'ZeroTracePDF',
        },
      },
    );
    const afterEdit = await inspectPdfMetadata({ name: edited.name, bytes: edited.bytes });
    expect(afterEdit.fields.title).toBe('Clean Release');
    expect(afterEdit.fields.author).toBe('ZeroTracePDF');
  });

  it('stamps sequential Bates numbers and header/footer tokens', async () => {
    const bytes = await buildSamplePdf(3);
    const out = await addBatesAndHeaderFooter(
      { name: 'discovery.pdf', bytes },
      {
        prefix: 'EX-',
        suffix: '-A',
        startNumber: 10,
        digits: 4,
        topRight: 'Page {page} of {pages}',
        bottomRight: '{bates}',
        fontSize: 10,
        margin: 16,
        colorHex: '#1e293b',
        opacity: 0.9,
      },
    );
    expect(out.pageCount).toBe(3);
    expect(out.name).toBe('discovery-bates.pdf');
    expect((await PDFDocument.load(out.bytes)).getPageCount()).toBe(3);
  });

  it('imposes 2-up, 4-up grids and saddle-stitch booklet sheet counts accurately', async () => {
    const bytes = await buildSamplePdf(5);

    const twoUp = await imposeNupOrBooklet(
      { name: 'slides.pdf', bytes },
      { mode: '2-up', pageSize: 'a4', marginPt: 10, drawBorders: true },
    );
    expect(twoUp.pageCount).toBe(3);

    const fourUp = await imposeNupOrBooklet(
      { name: 'slides.pdf', bytes },
      { mode: '4-up', pageSize: 'letter', marginPt: 10 },
    );
    expect(fourUp.pageCount).toBe(2);

    // 5 source pages pad to 8 logical booklet pages -> 4 duplex sheet sides
    const booklet = await imposeNupOrBooklet(
      { name: 'book.pdf', bytes },
      { mode: 'booklet', pageSize: 'a4', marginPt: 8 },
    );
    expect(booklet.pageCount).toBe(4);
  });

  it('flattens AcroForm fields and strips catalog OpenAction triggers cleanly', async () => {
    const bytes = await buildSamplePdf(1);
    const fillable = await addFormFieldsToPdf({ name: 'contract.pdf', bytes }, [
      {
        id: 'sig',
        pageIndex: 0,
        type: 'text',
        name: 'signer',
        xNorm: 0.1,
        yNorm: 0.2,
        wNorm: 0.4,
        hNorm: 0.08,
        defaultValue: 'Masood Ahmad',
      },
    ]);

    const docWithTrigger = await PDFDocument.load(fillable.bytes);
    docWithTrigger.catalog.set(PDFName.of('OpenAction'), docWithTrigger.context.obj({}));
    const triggeredBytes = await docWithTrigger.save();

    const flattened = await flattenPdf(
      { name: 'contract-fillable.pdf', bytes: triggeredBytes },
      { mode: 'acroform', stripScripts: true },
    );

    const cleanDoc = await PDFDocument.load(flattened.bytes);
    expect(cleanDoc.getForm().getFields()).toHaveLength(0);
    expect(cleanDoc.catalog.has(PDFName.of('OpenAction'))).toBe(false);
  });

  it('splits a PDF by target MB ceiling using binary page packing', async () => {
    const bytes = await buildSamplePdf(8);
    const parts = await splitPdf(
      { name: 'manual.pdf', bytes },
      { mode: 'by-size', maxSizeMb: 0.05 },
    );
    expect(parts.length).toBeGreaterThanOrEqual(1);
    const totalPages = parts.reduce((acc, part) => acc + (part.pageCount ?? 0), 0);
    expect(totalPages).toBe(8);
  });

  it('chains flatten and zero-trace metadata scrub inside an in-memory workflow', async () => {
    const bytes = await buildSamplePdf(2, true);
    const outputs = await runWorkflowOnFiles(
      [{ name: 'memo.pdf', bytes }],
      [
        {
          id: 's1',
          type: 'flatten',
          label: 'Flatten PDF',
          options: { mode: 'acroform', stripScripts: true },
        },
        {
          id: 's2',
          type: 'scrub-metadata',
          label: 'Scrub Metadata',
          options: { mode: 'scrub', deepRewrite: true },
        },
      ],
    );
    expect(outputs).toHaveLength(1);
    const meta = await inspectPdfMetadata({ name: outputs[0]!.name, bytes: outputs[0]!.bytes });
    expect(meta.fields.author).toBe('');
    expect(meta.fields.title).toBe('');
  });
});
