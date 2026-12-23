import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

async function makePdfBuffer(pageCount: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([300, 400]);
    page.drawText(`E2E Page ${i + 1}`, { x: 30, y: 350, size: 16 });
  }
  return Buffer.from(await doc.save());
}

test.describe('GitHub Pages Subpath & Zero-Network Privacy Audit', () => {
  test.beforeEach(({ page }) => {
    page.on('pageerror', (err) => console.error('[browser pageerror]', err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error('[browser console.error]', msg.text());
    });
  });

  test('renders home hub under subpath with zero console/network errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('./');
    await expect(page.getByText('Zero Trace PDF').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Lock / Protect PDF' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Unlock PDF' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Metadata & Zero-Trace Scrub' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('locks and unlocks a PDF inside Web Worker with zero outbound requests', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin;
    const externalRequests: string[] = [];

    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith(origin) && !url.startsWith('blob:') && !url.startsWith('data:')) {
        externalRequests.push(url);
      }
    });

    const samplePdf = await makePdfBuffer(2);

    // 1. Lock PDF with AES-256
    await page.goto('./#/tools/protect-pdf');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'confidential.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdf,
    });

    await page.getByPlaceholder('Enter document password').fill('Secret123!');
    await page.getByPlaceholder('Re-enter open password').fill('Secret123!');
    await page.getByRole('button', { name: 'Lock PDF' }).click();

    await expect(page.getByText(/Ready — Processed 100% Locally/)).toBeVisible({ timeout: 20000 });

    const lockDownloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    const lockDownload = await lockDownloadPromise;
    expect(lockDownload.suggestedFilename()).toBe('confidential-protected.pdf');

    const lockStream = await lockDownload.createReadStream();
    const lockChunks: Buffer[] = [];
    for await (const chunk of lockStream) {
      lockChunks.push(Buffer.from(chunk));
    }
    const lockedBytes = Buffer.concat(lockChunks);

    // Verify pdf-lib rejects loading the encrypted output directly
    await expect(PDFDocument.load(lockedBytes)).rejects.toThrow(/encrypted/i);

    // 2. Unlock the encrypted PDF locally
    await page.goto('./#/tools/unlock-pdf');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'confidential-protected.pdf',
      mimeType: 'application/pdf',
      buffer: lockedBytes,
    });

    await expect(page.getByText('Open Password Required')).toBeVisible({ timeout: 15000 });
    await page.getByPlaceholder('Enter authorized PDF password').fill('Secret123!');
    await page.getByRole('button', { name: 'Unlock PDF' }).click();

    await expect(page.getByText(/Ready — Processed 100% Locally/)).toBeVisible({ timeout: 20000 });

    const unlockDownloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    const unlockDownload = await unlockDownloadPromise;
    expect(unlockDownload.suggestedFilename()).toBe('confidential-protected-unlocked.pdf');

    const unlockStream = await unlockDownload.createReadStream();
    const unlockChunks: Buffer[] = [];
    for await (const chunk of unlockStream) {
      unlockChunks.push(Buffer.from(chunk));
    }
    const unlockedBytes = Buffer.concat(unlockChunks);
    const unlockedDoc = await PDFDocument.load(unlockedBytes);
    expect(unlockedDoc.getPageCount()).toBe(2);

    expect(externalRequests).toEqual([]);
  });

  test('merges multiple PDFs locally with zero outbound requests', async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    const externalRequests: string[] = [];

    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith(origin) && !url.startsWith('blob:') && !url.startsWith('data:')) {
        externalRequests.push(url);
      }
    });

    const pdfA = await makePdfBuffer(1);
    const pdfB = await makePdfBuffer(2);

    await page.goto('./#/tools/merge-pdf');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'part1.pdf', mimeType: 'application/pdf', buffer: pdfA },
      { name: 'part2.pdf', mimeType: 'application/pdf', buffer: pdfB },
    ]);

    await page.getByRole('button', { name: 'Merge 2 PDFs' }).click();
    await expect(page.getByText(/Ready — Processed 100% Locally/)).toBeVisible({ timeout: 20000 });

    const dlPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    const dl = await dlPromise;
    const stream = await dl.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk));
    }
    const mergedDoc = await PDFDocument.load(Buffer.concat(chunks));
    expect(mergedDoc.getPageCount()).toBe(3);
    expect(externalRequests).toEqual([]);
  });

  test('unlocks owner-locked PDF without password and renders PDF.js thumbnails under subpath', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin;
    const externalRequests: string[] = [];

    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith(origin) && !url.startsWith('blob:') && !url.startsWith('data:')) {
        externalRequests.push(url);
      }
    });

    const samplePdf = await makePdfBuffer(2);

    // 1. Apply Permissions-Only lock (no open password)
    await page.goto('./#/tools/protect-pdf');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'owner-only.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdf,
    });
    await page.getByRole('button', { name: /Permissions Only/i }).click();
    await page
      .getByPlaceholder('Required to bypass or strip PDF restrictions later')
      .fill('OwnerSecret!');
    await page.getByRole('button', { name: 'Lock PDF' }).click();
    await expect(page.getByText(/Ready — Processed 100% Locally/)).toBeVisible({ timeout: 20000 });

    const lockDlPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    const lockDl = await lockDlPromise;
    const lockStream = await lockDl.createReadStream();
    const lockChunks: Buffer[] = [];
    for await (const chunk of lockStream) lockChunks.push(Buffer.from(chunk));
    const permLockedBytes = Buffer.concat(lockChunks);

    // 2. Unlock without entering any password
    await page.goto('./#/tools/unlock-pdf');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'owner-only-protected.pdf',
      mimeType: 'application/pdf',
      buffer: permLockedBytes,
    });
    await expect(page.getByText(/Owner Lock Only \(Zero-Password Unlock Ready\)/)).toBeVisible({
      timeout: 15000,
    });
    await page.getByRole('button', { name: 'Unlock PDF' }).click();
    await expect(page.getByText(/Ready — Processed 100% Locally/)).toBeVisible({ timeout: 20000 });

    // 3. Render PDF.js thumbnails in Organize PDF
    await page.goto('./#/tools/organize-pdf');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'preview.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdf,
    });
    await expect(page.locator('img[alt="Page 1"]')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('img[alt="Page 2"]')).toBeVisible({ timeout: 15000 });

    expect(externalRequests).toEqual([]);
  });

  test('compresses PDF, converts PDF to Markdown, and runs XSS-safe HTML to PDF locally', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin;
    const externalRequests: string[] = [];

    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith(origin) && !url.startsWith('blob:') && !url.startsWith('data:')) {
        externalRequests.push(url);
      }
    });

    const samplePdf = await makePdfBuffer(2);

    // 1. Compress PDF
    await page.goto('./#/tools/compress-pdf');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'large-sample.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdf,
    });
    await page.getByRole('button', { name: 'Compress PDF' }).click();
    await expect(page.getByText(/Ready — Processed 100% Locally/)).toBeVisible({ timeout: 20000 });

    // 2. PDF to Markdown
    await page.goto('./#/tools/pdf-to-markdown');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'notes.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdf,
    });
    await page.getByRole('button', { name: 'Convert PDF to Markdown' }).click();
    await expect(page.getByText(/Ready — Processed 100% Locally/)).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/E2E Page 1/)).toBeVisible();

    // 3. HTML to PDF (verify XSS script tags never execute)
    let alertTriggered = false;
    page.on('dialog', () => {
      alertTriggered = true;
    });
    await page.goto('./#/tools/html-to-pdf');
    await page
      .locator('textarea')
      .fill('<h1>Secure Doc</h1><p>Safe Paragraph</p><script>window.alert("xss")</script>');
    await page.getByRole('button', { name: 'Convert HTML to PDF' }).click();
    await expect(page.getByText(/Ready — Processed 100% Locally/)).toBeVisible({ timeout: 20000 });
    expect(alertTriggered).toBe(false);

    expect(externalRequests).toEqual([]);
  });

  test('previews processed PDF in-place without downloading and handles share cleanly', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin;
    const externalRequests: string[] = [];
    let downloadTriggered = false;

    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith(origin) && !url.startsWith('blob:') && !url.startsWith('data:')) {
        externalRequests.push(url);
      }
    });
    page.on('download', () => {
      downloadTriggered = true;
    });

    const pdfA = await makePdfBuffer(1);
    const pdfB = await makePdfBuffer(2);

    await page.goto('./#/tools/merge-pdf');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'one.pdf', mimeType: 'application/pdf', buffer: pdfA },
      { name: 'two.pdf', mimeType: 'application/pdf', buffer: pdfB },
    ]);
    await page.getByRole('button', { name: 'Merge 2 PDFs' }).click();
    await expect(page.getByText(/Ready — Processed 100% Locally/)).toBeVisible({ timeout: 20000 });

    await page.getByRole('button', { name: 'View Here' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Page 1 of 3')).toBeVisible({ timeout: 15000 });
    await expect(dialog.locator('img[alt="merged.pdf page 1"]')).toBeVisible();

    await dialog.getByRole('button', { name: 'Next' }).click();
    await expect(dialog.getByText('Page 2 of 3')).toBeVisible({ timeout: 15000 });
    await expect(dialog.locator('img[alt="merged.pdf page 2"]')).toBeVisible();

    await dialog.getByRole('button', { name: 'Close preview' }).click();
    await expect(dialog).toBeHidden();
    expect(downloadTriggered).toBe(false);

    await page.evaluate(() => {
      let callCount = 0;
      Object.defineProperty(navigator, 'canShare', {
        configurable: true,
        value: () => callCount === 0,
      });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data: ShareData) => {
          callCount += 1;
          if (!data.files?.length) {
            throw new Error('Expected File payload in navigator.share');
          }
        },
      });
    });

    await page.getByRole('button', { name: 'Share' }).click();
    await expect(page.getByRole('status')).toContainText(
      'Shared "merged.pdf" cleanly without saving to Downloads.',
    );

    await page.getByRole('button', { name: 'Share' }).click();
    await expect(page.getByRole('status')).toContainText(
      'Direct file sharing is not supported by this browser',
    );
    expect(externalRequests).toEqual([]);
  });

  test('scrubs PDF metadata and applies Bates stamps offline with zero network calls', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin;
    const externalRequests: string[] = [];

    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith(origin) && !url.startsWith('blob:') && !url.startsWith('data:')) {
        externalRequests.push(url);
      }
    });

    const samplePdf = await makePdfBuffer(2);

    await page.goto('./#/tools/metadata-pdf');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'secret-draft.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdf,
    });
    await page.getByRole('button', { name: 'Scrub All Metadata & XMP' }).click();
    await expect(page.getByText(/Ready — Processed 100% Locally/)).toBeVisible({ timeout: 20000 });

    await page.goto('./#/tools/bates-pdf');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'exhibits.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdf,
    });
    await page.getByRole('button', { name: 'Apply Bates & Headers' }).click();
    await expect(page.getByText(/Ready — Processed 100% Locally/)).toBeVisible({ timeout: 20000 });

    expect(externalRequests).toEqual([]);
  });
});
