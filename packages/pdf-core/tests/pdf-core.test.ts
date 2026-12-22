import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  addPageNumbers,
  cropPdf,
  extractPages,
  imagesToPdf,
  inspectPdfLock,
  mergePdfs,
  organizePages,
  packageOutputsAsZip,
  parseSplitGroups,
  parseWorkflowDefinition,
  protectPdf,
  removePages,
  repairPdf,
  rotatePdf,
  runWorkflowOnFiles,
  splitPdf,
  unlockPdf,
  watermarkPdf,
} from '../src/index.js';

async function createSamplePdf(pageCount: number, labelPrefix = 'Page'): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pageCount; i++) {
    const page = doc.addPage([400, 600]);
    page.drawText(`${labelPrefix} ${i}`, { x: 40, y: 540, size: 18, font });
  }
  return doc.save();
}

// 1x1 valid red PNG
const SAMPLE_PNG_1X1 = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
    'base64',
  ),
);

describe('Range parser', () => {
  it('parses split range groups in order', () => {
    expect(parseSplitGroups('1-2, 4, 5-6', 6)).toEqual([[0, 1], [3], [4, 5]]);
  });

  it('rejects out-of-bounds page numbers', () => {
    expect(() => parseSplitGroups('1-9', 4)).toThrow(/exceeds document length/);
  });
});

describe('Organize & Edit tools', () => {
  it('merges multiple PDFs preserving total page count', async () => {
    const a = await createSamplePdf(2, 'DocA');
    const b = await createSamplePdf(3, 'DocB');
    const merged = await mergePdfs([
      { name: 'a.pdf', bytes: a },
      { name: 'b.pdf', bytes: b },
    ]);
    const doc = await PDFDocument.load(merged.bytes);
    expect(doc.getPageCount()).toBe(5);
    expect(merged.name).toBe('merged.pdf');
  });

  it('splits PDF by interval and packages into a zip', async () => {
    const bytes = await createSamplePdf(5);
    const parts = await splitPdf({ name: 'report.pdf', bytes }, { mode: 'every-n', interval: 2 });
    expect(parts).toHaveLength(3);
    expect(parts.map((p) => p.pageCount)).toEqual([2, 2, 1]);

    const zip = packageOutputsAsZip(parts, 'split.zip');
    expect(zip.mimeType).toBe('application/zip');
    expect(zip.bytes.byteLength).toBeGreaterThan(100);
  });

  it('removes, extracts, and organizes pages accurately', async () => {
    const bytes = await createSamplePdf(4);

    const trimmed = await removePages({ name: 'doc.pdf', bytes }, { pagesToRemove: [2, 4] });
    expect((await PDFDocument.load(trimmed.bytes)).getPageCount()).toBe(2);

    const extracted = await extractPages(
      { name: 'doc.pdf', bytes },
      { pagesToExtract: [1, 3], mergeExtracted: false },
    );
    expect(extracted).toHaveLength(2);

    const organized = await organizePages(
      { name: 'doc.pdf', bytes },
      {
        pages: [
          { sourcePageIndex: 3, rotation: 90 },
          { sourcePageIndex: 0, rotation: 0 },
          { sourcePageIndex: 0, rotation: 180 },
        ],
      },
    );
    const orgDoc = await PDFDocument.load(organized.bytes);
    expect(orgDoc.getPageCount()).toBe(3);
    expect(orgDoc.getPage(0).getRotation().angle).toBe(90);
    expect(orgDoc.getPage(2).getRotation().angle).toBe(180);
  });

  it('rotates, crops, watermarks, and numbers pages', async () => {
    const bytes = await createSamplePdf(2);

    const rotated = await rotatePdf({ name: 'doc.pdf', bytes }, { angle: 90, pages: [1] });
    const rotDoc = await PDFDocument.load(rotated.bytes);
    expect(rotDoc.getPage(0).getRotation().angle).toBe(90);
    expect(rotDoc.getPage(1).getRotation().angle).toBe(0);

    const cropped = await cropPdf(
      { name: 'doc.pdf', bytes },
      { marginTop: 20, marginRight: 20, marginBottom: 20, marginLeft: 20, unit: 'pt' },
    );
    const cropDoc = await PDFDocument.load(cropped.bytes);
    expect(cropDoc.getPage(0).getCropBox().width).toBe(360);
    expect(cropDoc.getPage(0).getCropBox().height).toBe(560);

    const watermarked = await watermarkPdf(
      { name: 'doc.pdf', bytes },
      {
        text: 'CONFIDENTIAL',
        opacity: 0.35,
        fontSize: 36,
        rotation: 45,
        position: 'center',
        colorHex: '#e11d48',
      },
    );
    expect(watermarked.bytes.byteLength).toBeGreaterThan(bytes.byteLength);

    const numbered = await addPageNumbers(
      { name: 'doc.pdf', bytes },
      {
        position: 'bottom-center',
        format: 'n-of-total',
        startNumber: 1,
        fontSize: 12,
        margin: 18,
      },
    );
    expect(numbered.bytes.byteLength).toBeGreaterThan(bytes.byteLength);
  });

  it('converts PNG images into a PDF', async () => {
    const out = await imagesToPdf(
      [
        { name: 'one.png', bytes: SAMPLE_PNG_1X1 },
        { name: 'two.png', bytes: SAMPLE_PNG_1X1 },
      ],
      { pageSize: 'a4', orientation: 'portrait', marginPt: 24 },
    );
    const doc = await PDFDocument.load(out.bytes);
    expect(doc.getPageCount()).toBe(2);
    expect(out.name).toBe('images.pdf');
  });
});

describe('Lock (Protect), Unlock & Repair via qpdf-wasm', () => {
  it('inspects, locks with AES-256 open+owner passwords, rejects wrong password, and unlocks cleanly', async () => {
    const bytes = await createSamplePdf(2, 'Secret');

    const initialStatus = await inspectPdfLock({ name: 'plain.pdf', bytes });
    expect(initialStatus.isEncrypted).toBe(false);
    expect(initialStatus.requiresOpenPassword).toBe(false);

    const locked = await protectPdf(
      { name: 'plain.pdf', bytes },
      {
        userPassword: 'open-pass-123',
        ownerPassword: 'owner-pass-456',
        keyLength: 256,
        permissions: {
          print: 'low',
          modify: 'none',
          extractTextAndGraphics: false,
          accessibility: true,
        },
      },
    );
    expect(locked.name).toBe('plain-protected.pdf');

    const lockedStatus = await inspectPdfLock({ name: locked.name, bytes: locked.bytes });
    expect(lockedStatus.isEncrypted).toBe(true);
    expect(lockedStatus.requiresOpenPassword).toBe(true);

    // pdf-lib cannot parse an encrypted PDF without decryption
    await expect(mergePdfs([{ name: locked.name, bytes: locked.bytes }])).rejects.toThrow(
      /Unlock it first/,
    );

    // Wrong password must fail cleanly
    await expect(
      unlockPdf({ name: locked.name, bytes: locked.bytes }, { password: 'wrong-password' }),
    ).rejects.toThrow(/Incorrect password/);

    // Authorized password decrypts cleanly
    const unlocked = await unlockPdf(
      { name: locked.name, bytes: locked.bytes },
      { password: 'open-pass-123' },
    );
    expect(unlocked.name).toBe('plain-protected-unlocked.pdf');

    const unlockedStatus = await inspectPdfLock({ name: unlocked.name, bytes: unlocked.bytes });
    expect(unlockedStatus.isEncrypted).toBe(false);

    const parsedUnlocked = await PDFDocument.load(unlocked.bytes);
    expect(parsedUnlocked.getPageCount()).toBe(2);
  });

  it('strips owner-only permissions restrictions without requiring a password', async () => {
    const bytes = await createSamplePdf(1, 'OwnerLocked');

    const permLocked = await protectPdf(
      { name: 'restricted.pdf', bytes },
      {
        ownerPassword: 'owner-only-secret',
        keyLength: 256,
        permissions: {
          print: 'none',
          modify: 'none',
          extractTextAndGraphics: false,
          accessibility: false,
        },
      },
    );

    const status = await inspectPdfLock({ name: permLocked.name, bytes: permLocked.bytes });
    expect(status.isEncrypted).toBe(true);
    expect(status.requiresOpenPassword).toBe(false);
    expect(status.hasPermissionsRestrictions).toBe(true);

    const unlocked = await unlockPdf({ name: permLocked.name, bytes: permLocked.bytes });
    const afterStatus = await inspectPdfLock({ name: unlocked.name, bytes: unlocked.bytes });
    expect(afterStatus.isEncrypted).toBe(false);
  });

  it('repairs and linearizes PDF structure', async () => {
    const bytes = await createSamplePdf(2);
    const repaired = await repairPdf({ name: 'broken.pdf', bytes }, { linearize: true });
    const doc = await PDFDocument.load(repaired.bytes);
    expect(doc.getPageCount()).toBe(2);
  });
});

describe('In-memory workflow pipeline', () => {
  it('chains rotate -> watermark -> page-numbers -> protect -> unlock cleanly', async () => {
    const bytes = await createSamplePdf(2);
    const workflowJson = JSON.stringify({
      schemaVersion: 1,
      name: 'Prepare & Lock',
      description: 'Rotate, stamp watermark, add page numbers, and encrypt.',
      steps: [
        { id: '1', type: 'rotate', label: 'Rotate 90', options: { angle: 90 } },
        {
          id: '2',
          type: 'watermark',
          label: 'Watermark',
          options: {
            text: 'INTERNAL',
            opacity: 0.3,
            fontSize: 32,
            rotation: 45,
            position: 'center',
            colorHex: '#2563eb',
          },
        },
        {
          id: '3',
          type: 'page-numbers',
          label: 'Page Numbers',
          options: {
            position: 'bottom-right',
            format: 'n-of-total',
            startNumber: 1,
            fontSize: 11,
            margin: 16,
          },
        },
        {
          id: '4',
          type: 'protect',
          label: 'AES-256 Lock',
          options: {
            userPassword: 'flow-pw',
            ownerPassword: 'flow-owner',
            keyLength: 256,
            permissions: {
              print: 'full',
              modify: 'none',
              extractTextAndGraphics: false,
              accessibility: true,
            },
          },
        },
      ],
    });

    const parsed = parseWorkflowDefinition(workflowJson);
    const [lockedOut] = await runWorkflowOnFiles([{ name: 'memo.pdf', bytes }], parsed.steps);
    expect(lockedOut).toBeDefined();

    const status = await inspectPdfLock({ name: lockedOut!.name, bytes: lockedOut!.bytes });
    expect(status.requiresOpenPassword).toBe(true);

    const unlocked = await unlockPdf(
      { name: lockedOut!.name, bytes: lockedOut!.bytes },
      { password: 'flow-pw' },
    );
    const finalDoc = await PDFDocument.load(unlocked.bytes);
    expect(finalDoc.getPageCount()).toBe(2);
    expect(finalDoc.getPage(0).getRotation().angle).toBe(90);
  });
});
