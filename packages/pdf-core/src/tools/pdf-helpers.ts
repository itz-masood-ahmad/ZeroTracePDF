import { PDFDocument, degrees } from 'pdf-lib';

/**
 * Loads a PDF safely from raw bytes and surfaces a clear message if the
 * document requires decryption before structural edits can proceed.
 */
export async function loadPdfSafely(
  bytes: Uint8Array,
  filename = 'document.pdf',
  updateMetadata = true,
): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.toLowerCase().includes('encrypted')) {
      throw new Error(
        `"${filename}" is password-protected or encrypted. Unlock it first using the Unlock PDF tool.`,
        { cause: err },
      );
    }
    throw new Error(`Unable to parse "${filename}" as a valid PDF: ${message}`, { cause: err });
  }
}

export interface PageCopySpec {
  sourceDoc: PDFDocument;
  pageIndex: number;
  extraRotation?: 0 | 90 | 180 | 270;
}

/**
 * Shared helper that copies arbitrary pages across one or more source PDFs
 * into a new PDFDocument and applies cumulative clockwise rotation.
 */
export async function assemblePagesIntoNewPdf(specs: PageCopySpec[]): Promise<Uint8Array> {
  if (specs.length === 0) {
    throw new Error('Cannot create an empty PDF with zero pages.');
  }

  const outDoc = await PDFDocument.create();

  // Batch copy calls per sourceDoc instance for speed and smaller cross-references
  let cursor = 0;
  while (cursor < specs.length) {
    const firstSpec = specs[cursor]!;
    const batchIndices: number[] = [firstSpec.pageIndex];
    const batchRotations: Array<0 | 90 | 180 | 270> = [firstSpec.extraRotation ?? 0];

    let next = cursor + 1;
    while (next < specs.length && specs[next]!.sourceDoc === firstSpec.sourceDoc) {
      batchIndices.push(specs[next]!.pageIndex);
      batchRotations.push(specs[next]!.extraRotation ?? 0);
      next += 1;
    }

    const copiedPages = await outDoc.copyPages(firstSpec.sourceDoc, batchIndices);
    for (let i = 0; i < copiedPages.length; i++) {
      const page = copiedPages[i]!;
      const extra = batchRotations[i] ?? 0;
      if (extra !== 0) {
        const currentAngle = page.getRotation().angle;
        page.setRotation(degrees((currentAngle + extra) % 360));
      }
      outDoc.addPage(page);
    }

    cursor = next;
  }

  return outDoc.save();
}
