import { gunzipSync, zipSync } from 'fflate';
import type { PdfOutputFile } from '../types.js';
import { sanitizeFilename } from './security-hygiene.js';

export function gunzipIfNeeded(bytes: Uint8Array): Uint8Array {
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    return gunzipSync(bytes);
  }
  return bytes;
}

export function stripPdfExtension(filename: string): string {
  return filename.replace(/\.pdf$/i, '') || 'document';
}

export function buildOutputFilename(originalName: string, suffix: string, ext = 'pdf'): string {
  const base = originalName.replace(/\.[^.]+$/, '') || 'document';
  return `${base}-${suffix}.${ext}`;
}

export function packageOutputsAsZip(
  files: PdfOutputFile[],
  zipName = 'zerotracepdf-output.zip',
): PdfOutputFile {
  const entries: Record<string, Uint8Array> = {};
  const usedNames = new Set<string>();

  for (const file of files) {
    // Never trust entry names: strip directories and traversal segments (zip-slip).
    const safeName = sanitizeFilename(file.name, 'file');
    let candidate = safeName;
    let counter = 1;
    while (usedNames.has(candidate)) {
      const dotIdx = safeName.lastIndexOf('.');
      const stem = dotIdx > 0 ? safeName.slice(0, dotIdx) : safeName;
      const ext = dotIdx > 0 ? safeName.slice(dotIdx) : '';
      candidate = `${stem}-${counter}${ext}`;
      counter += 1;
    }
    usedNames.add(candidate);
    entries[candidate] = file.bytes;
  }

  const zipped = zipSync(entries, { level: 6 });
  return {
    name: zipName,
    bytes: zipped,
    mimeType: 'application/zip',
  };
}

export function parseHexColor(hex: string): { r: number; g: number; b: number } {
  const cleaned = hex.replace('#', '').trim();
  const normalized =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : cleaned;

  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return { r: 0.4, g: 0.4, b: 0.4 };
  }

  return {
    r: parseInt(normalized.slice(0, 2), 16) / 255,
    g: parseInt(normalized.slice(2, 4), 16) / 255,
    b: parseInt(normalized.slice(4, 6), 16) / 255,
  };
}
