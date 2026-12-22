import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type {
  NewFormFieldSpec,
  PdfEditAnnotation,
  PdfFormFieldInfo,
  PdfInputFile,
  PdfOutputFile,
  ProgressCallback,
  RedactRegion,
  SignPdfOptions,
} from '../types.js';
import { buildOutputFilename, parseHexColor } from '../utils/files.js';
import { assertMagicHeader, sanitizeFilename } from '../utils/security-hygiene.js';
import { loadPdfSafely } from './pdf-helpers.js';

/** Applies text, rectangle, ink path, and image annotations to a PDF in memory. */
export async function applyEditsToPdf(
  file: PdfInputFile,
  annotations: PdfEditAnnotation[],
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  if (annotations.length === 0) {
    throw new Error('Add at least one edit annotation before saving.');
  }

  onProgress?.(15, 'Loading PDF for editing...');
  const doc = await loadPdfSafely(file.bytes, file.name);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const totalPages = doc.getPageCount();

  for (let i = 0; i < annotations.length; i++) {
    const ann = annotations[i]!;
    if (ann.pageIndex < 0 || ann.pageIndex >= totalPages) {
      throw new Error(`Annotation targets out-of-bounds page ${ann.pageIndex + 1}.`);
    }
    const page = doc.getPage(ann.pageIndex);
    const { width, height } = page.getSize();

    if (ann.type === 'text') {
      const c = parseHexColor(ann.colorHex);
      const x = ann.xNorm * width;
      const y = height - ann.yNorm * height - ann.fontSize;
      page.drawText(ann.text, {
        x: Math.max(4, x),
        y: Math.max(4, y),
        size: Math.min(96, Math.max(8, ann.fontSize)),
        font,
        color: rgb(c.r, c.g, c.b),
      });
    } else if (ann.type === 'rect') {
      const c = parseHexColor(ann.colorHex);
      const w = ann.wNorm * width;
      const h = ann.hNorm * height;
      const x = ann.xNorm * width;
      const y = height - (ann.yNorm + ann.hNorm) * height;
      page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        color: ann.filled ? rgb(c.r, c.g, c.b) : undefined,
        opacity: ann.filled ? ann.opacity : 1,
        borderColor: ann.filled ? undefined : rgb(c.r, c.g, c.b),
        borderWidth: ann.filled ? 0 : 2,
      });
    } else if (ann.type === 'ink' && ann.pointsNorm.length >= 2) {
      const c = parseHexColor(ann.colorHex);
      for (let p = 0; p < ann.pointsNorm.length - 1; p++) {
        const a = ann.pointsNorm[p]!;
        const b = ann.pointsNorm[p + 1]!;
        page.drawLine({
          start: { x: a.x * width, y: height - a.y * height },
          end: { x: b.x * width, y: height - b.y * height },
          thickness: Math.max(1, ann.strokeWidth),
          color: rgb(c.r, c.g, c.b),
        });
      }
    } else if (ann.type === 'image') {
      const img =
        ann.imageBytes[0] === 0x89
          ? await doc.embedPng(ann.imageBytes)
          : await doc.embedJpg(ann.imageBytes);
      const w = ann.wNorm * width;
      const h = ann.hNorm * height;
      const x = ann.xNorm * width;
      const y = height - (ann.yNorm + ann.hNorm) * height;
      page.drawImage(img, { x, y, width: w, height: h });
    }

    onProgress?.(
      20 + Math.round(((i + 1) / annotations.length) * 65),
      `Applied edit ${i + 1} of ${annotations.length}...`,
    );
  }

  const bytes = await doc.save();
  onProgress?.(100, 'Edits applied.');
  return {
    name: buildOutputFilename(sanitizeFilename(file.name), 'edited'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: totalPages,
  };
}

/**
 * Permanently redacts pages by replacing every page that has redactions with a flattened
 * rasterized image (with black burn-in boxes) and stripping document metadata so underlying
 * text and vector objects inside redacted areas cannot be recovered.
 */
export async function applyIrreversibleRedaction(
  file: PdfInputFile,
  flattenedRedactedPages: Map<number, { pngBytes: Uint8Array; widthPt: number; heightPt: number }>,
  regions: RedactRegion[],
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  if (regions.length === 0) {
    throw new Error('Select at least one region to redact.');
  }

  onProgress?.(20, 'Rebuilding document without redacted text layers...');
  const srcDoc = await loadPdfSafely(file.bytes, file.name);
  const outDoc = await PDFDocument.create();
  const totalPages = srcDoc.getPageCount();

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    const flattened = flattenedRedactedPages.get(pageIdx);
    if (flattened) {
      const png = await outDoc.embedPng(flattened.pngBytes);
      const page = outDoc.addPage([flattened.widthPt, flattened.heightPt]);
      page.drawImage(png, {
        x: 0,
        y: 0,
        width: flattened.widthPt,
        height: flattened.heightPt,
      });
    } else {
      const [copied] = await outDoc.copyPages(srcDoc, [pageIdx]);
      outDoc.addPage(copied!);
    }
    onProgress?.(
      25 + Math.round(((pageIdx + 1) / totalPages) * 70),
      `Processed page ${pageIdx + 1} of ${totalPages}...`,
    );
  }

  // Scrub document metadata to eliminate leftover title/author/keyword leaks
  outDoc.setTitle('');
  outDoc.setAuthor('');
  outDoc.setSubject('');
  outDoc.setKeywords([]);
  outDoc.setCreator('ZeroTracePDF Redactor');
  outDoc.setProducer('ZeroTracePDF Redactor');

  const bytes = await outDoc.save();
  onProgress?.(100, 'Irreversible redaction complete.');

  return {
    name: buildOutputFilename(sanitizeFilename(file.name), 'redacted'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: totalPages,
  };
}

/**
 * Applies a visual signature image onto the chosen page and optionally stamps a local
 * WebCrypto SHA-256 verification digest into the PDF metadata.
 */
export async function signPdfLocally(
  file: PdfInputFile,
  options: SignPdfOptions,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  assertMagicHeader(options.signaturePngBytes, 'png', 'signature.png');

  onProgress?.(20, 'Loading PDF and embedding signature...');
  const doc = await loadPdfSafely(file.bytes, file.name);
  const totalPages = doc.getPageCount();
  if (options.pageIndex < 0 || options.pageIndex >= totalPages) {
    throw new Error(`Invalid target page ${options.pageIndex + 1}.`);
  }

  const sigImg = await doc.embedPng(options.signaturePngBytes);
  const page = doc.getPage(options.pageIndex);
  const { width, height } = page.getSize();

  const drawW = Math.max(24, options.wNorm * width);
  const drawH = Math.max(12, options.hNorm * height);
  const x = Math.max(4, options.xNorm * width);
  const y = Math.max(4, height - (options.yNorm + options.hNorm) * height);

  page.drawImage(sigImg, { x, y, width: drawW, height: drawH });

  if (options.signerName || options.reason) {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const caption = [
      options.signerName ? `Signed by ${options.signerName}` : '',
      options.reason ? `(${options.reason})` : '',
    ]
      .filter(Boolean)
      .join(' ');
    page.drawText(caption, {
      x,
      y: Math.max(2, y - 10),
      size: 7.5,
      font,
      color: rgb(0.25, 0.25, 0.3),
    });
  }

  if (options.embedDigestStamp && globalThis.crypto?.subtle) {
    onProgress?.(70, 'Computing local SHA-256 verification digest...');
    const copy = new Uint8Array(file.bytes.byteLength);
    copy.set(file.bytes);
    const digestBuf = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
    const hexDigest = Array.from(new Uint8Array(digestBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const certNote = options.certificateLabel ? ` | Cert: ${options.certificateLabel}` : '';
    doc.setSubject(
      `ZeroTracePDF Signed | SHA-256: ${hexDigest.slice(0, 24)}...${certNote} | ${new Date().toISOString()}`,
    );
  }

  const bytes = await doc.save();
  onProgress?.(100, 'PDF signed.');
  return {
    name: buildOutputFilename(sanitizeFilename(file.name), 'signed'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: totalPages,
  };
}

/** Reads existing interactive AcroForm fields from a PDF. */
export async function inspectPdfFormFields(file: PdfInputFile): Promise<PdfFormFieldInfo[]> {
  const doc = await loadPdfSafely(file.bytes, file.name);
  const form = doc.getForm();
  const fields = form.getFields();

  return fields.map((field) => {
    const name = field.getName();
    const ctorName = field.constructor?.name ?? '';
    if (ctorName === 'PDFTextField' || 'getText' in field) {
      const txt = field as unknown as { getText(): string | undefined };
      return { name, type: 'text', value: txt.getText() ?? '' };
    }
    if (ctorName === 'PDFCheckBox' || 'isChecked' in field) {
      const chk = field as unknown as { isChecked(): boolean };
      return { name, type: 'checkbox', value: chk.isChecked() };
    }
    if ('getSelected' in field && 'getOptions' in field) {
      const sel = field as unknown as {
        getSelected(): string[] | string | undefined;
        getOptions(): string[];
      };
      const val = sel.getSelected();
      return {
        name,
        type: ctorName === 'PDFRadioGroup' ? 'radio' : 'dropdown',
        value: Array.isArray(val) ? (val[0] ?? '') : (val ?? ''),
        options: sel.getOptions(),
      };
    }
    return { name, type: 'unknown', value: '' };
  });
}

/** Fills existing AcroForm fields and optionally flattens them into static page content. */
export async function fillPdfFormFields(
  file: PdfInputFile,
  values: Record<string, string | boolean>,
  flatten: boolean,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  onProgress?.(25, 'Updating PDF form fields...');
  const doc = await loadPdfSafely(file.bytes, file.name);
  const form = doc.getForm();

  for (const field of form.getFields()) {
    const val = values[field.getName()];
    if (val === undefined) continue;

    if (typeof val === 'boolean' && 'check' in field && 'uncheck' in field) {
      const chk = field as unknown as { check(): void; uncheck(): void };
      if (val) chk.check();
      else chk.uncheck();
    } else if (typeof val === 'string' && 'setText' in field) {
      (field as unknown as { setText(v: string): void }).setText(val);
    } else if (typeof val === 'string' && 'select' in field) {
      (field as unknown as { select(v: string): void }).select(val);
    }
  }

  if (flatten) {
    onProgress?.(70, 'Flattening form fields...');
    form.flatten();
  }

  const bytes = await doc.save();
  onProgress?.(100, 'PDF form saved.');
  return {
    name: buildOutputFilename(sanitizeFilename(file.name), flatten ? 'flattened' : 'filled'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: doc.getPageCount(),
  };
}

/** Creates new interactive AcroForm text fields and checkboxes onto a PDF. */
export async function addFormFieldsToPdf(
  file: PdfInputFile,
  specs: NewFormFieldSpec[],
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  if (specs.length === 0) {
    throw new Error('Add at least one form field.');
  }

  onProgress?.(20, 'Adding interactive form fields...');
  const doc = await loadPdfSafely(file.bytes, file.name);
  const form = doc.getForm();
  const totalPages = doc.getPageCount();

  for (const spec of specs) {
    if (spec.pageIndex < 0 || spec.pageIndex >= totalPages) {
      throw new Error(`Invalid page ${spec.pageIndex + 1} for field "${spec.name}".`);
    }
    const page = doc.getPage(spec.pageIndex);
    const { width, height } = page.getSize();
    const w = Math.max(14, spec.wNorm * width);
    const h = Math.max(14, spec.hNorm * height);
    const x = Math.max(4, spec.xNorm * width);
    const y = Math.max(4, height - (spec.yNorm + spec.hNorm) * height);

    if (spec.type === 'text') {
      const tf = form.createTextField(spec.name);
      if (typeof spec.defaultValue === 'string' && spec.defaultValue) {
        tf.setText(spec.defaultValue);
      }
      tf.addToPage(page, { x, y, width: w, height: h });
    } else {
      const cb = form.createCheckBox(spec.name);
      if (spec.defaultValue === true) {
        cb.check();
      }
      cb.addToPage(page, { x, y, width: Math.min(w, h), height: Math.min(w, h) });
    }
  }

  const bytes = await doc.save();
  onProgress?.(100, 'Interactive form created.');
  return {
    name: buildOutputFilename(sanitizeFilename(file.name), 'fillable'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: totalPages,
  };
}
