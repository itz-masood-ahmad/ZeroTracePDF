import pixelmatch from 'pixelmatch';

export interface PixelDiffResult {
  diffPixels: number;
  totalPixels: number;
  diffPercent: number;
  diffRgba: Uint8ClampedArray;
}

/**
 * Computes pixel-by-pixel visual difference between two rendered PDF page buffers.
 */
export function computePagePixelDiff(
  rgbaA: Uint8ClampedArray | Uint8Array,
  rgbaB: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): PixelDiffResult {
  const expectedLength = width * height * 4;
  if (rgbaA.length !== expectedLength || rgbaB.length !== expectedLength) {
    throw new Error('Rendered pages must have matching dimensions for pixel comparison.');
  }

  const diffRgba = new Uint8ClampedArray(expectedLength);
  const diffPixels = pixelmatch(rgbaA, rgbaB, diffRgba, width, height, {
    threshold: 0.15,
    alpha: 0.25,
    diffColor: [225, 29, 72],
  });

  const totalPixels = width * height;
  const diffPercent = totalPixels > 0 ? Number(((diffPixels / totalPixels) * 100).toFixed(2)) : 0;

  return {
    diffPixels,
    totalPixels,
    diffPercent,
    diffRgba,
  };
}

export interface TextLineDiffEntry {
  kind: 'same' | 'added' | 'removed';
  text: string;
}

/** Computes a lightweight line diff between two extracted PDF page texts. */
export function computeLineDiff(textA: string, textB: string): TextLineDiffEntry[] {
  const linesA = textA
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const linesB = textB
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const setA = new Set(linesA);
  const setB = new Set(linesB);
  const diff: TextLineDiffEntry[] = [];

  for (const line of linesA) {
    if (setB.has(line)) {
      diff.push({ kind: 'same', text: line });
    } else {
      diff.push({ kind: 'removed', text: line });
    }
  }
  for (const line of linesB) {
    if (!setA.has(line)) {
      diff.push({ kind: 'added', text: line });
    }
  }
  return diff;
}
