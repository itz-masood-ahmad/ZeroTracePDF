import type {
  ExtractPagesOptions,
  MergeOptions,
  OrganizePagesOptions,
  PdfInputFile,
  PdfOutputFile,
  ProgressCallback,
  RemovePagesOptions,
  SplitOptions,
} from '../types.js';
import { buildOutputFilename, stripPdfExtension } from '../utils/files.js';
import { parseSplitGroups } from '../utils/ranges.js';
import { assemblePagesIntoNewPdf, loadPdfSafely, type PageCopySpec } from './pdf-helpers.js';

/** Merges multiple PDF files (or an explicit cross-file page plan) into one PDF. */
export async function mergePdfs(
  files: PdfInputFile[],
  options: MergeOptions = {},
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  if (files.length === 0) {
    throw new Error('Select at least one PDF file to merge.');
  }

  onProgress?.(10, 'Loading source PDF documents...');
  const docs = await Promise.all(files.map((file) => loadPdfSafely(file.bytes, file.name)));

  const specs: PageCopySpec[] = [];
  if (options.pagePlan && options.pagePlan.length > 0) {
    for (const item of options.pagePlan) {
      const doc = docs[item.fileIndex];
      if (!doc) {
        throw new Error(`Invalid file index ${item.fileIndex} in merge plan.`);
      }
      if (item.pageIndex < 0 || item.pageIndex >= doc.getPageCount()) {
        throw new Error(
          `Page ${item.pageIndex + 1} is out of bounds for "${files[item.fileIndex]?.name}".`,
        );
      }
      specs.push({
        sourceDoc: doc,
        pageIndex: item.pageIndex,
        extraRotation: item.rotation,
      });
    }
  } else {
    for (const doc of docs) {
      const count = doc.getPageCount();
      for (let i = 0; i < count; i++) {
        specs.push({ sourceDoc: doc, pageIndex: i });
      }
    }
  }

  onProgress?.(60, `Merging ${specs.length} pages...`);
  const bytes = await assemblePagesIntoNewPdf(specs);
  onProgress?.(100, 'Merge complete.');

  return {
    name: files.length === 1 ? buildOutputFilename(files[0]!.name, 'merged') : 'merged.pdf',
    bytes,
    mimeType: 'application/pdf',
    pageCount: specs.length,
  };
}

/** Splits a single PDF by custom ranges, every N pages, every page, or target max MB size. */
export async function splitPdf(
  file: PdfInputFile,
  options: SplitOptions,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile[]> {
  onProgress?.(10, 'Inspecting PDF pages...');
  const sourceDoc = await loadPdfSafely(file.bytes, file.name);
  const totalPages = sourceDoc.getPageCount();
  const baseName = stripPdfExtension(file.name);

  if (options.mode === 'by-size') {
    const maxBytes = Math.floor(options.maxSizeMb * 1024 * 1024);
    if (!Number.isFinite(maxBytes) || maxBytes < 10 * 1024) {
      throw new Error('Target split size must be at least 0.05 MB (50 KB).');
    }

    const outputs: PdfOutputFile[] = [];
    let cursor = 0;

    while (cursor < totalPages) {
      let endIdx = cursor;
      let bestBytes = await assemblePagesIntoNewPdf([{ sourceDoc, pageIndex: cursor }]);

      if (bestBytes.byteLength > maxBytes) {
        // Single page alone already exceeds maxBytes; emit it cleanly rather than looping
        outputs.push({
          name: `${baseName}-part-${outputs.length + 1}-page-${cursor + 1}.pdf`,
          bytes: bestBytes,
          mimeType: 'application/pdf',
          pageCount: 1,
        });
        cursor += 1;
        onProgress?.(
          15 + Math.round((cursor / totalPages) * 85),
          `Packed ${cursor} of ${totalPages} pages...`,
        );
        continue;
      }

      // Exponentially expand then binary-search maximum page run fitting <= maxBytes
      let step = 1;
      while (cursor + step < totalPages) {
        const candidateEnd = Math.min(totalPages - 1, cursor + step);
        const specs: PageCopySpec[] = [];
        for (let p = cursor; p <= candidateEnd; p++) specs.push({ sourceDoc, pageIndex: p });
        const candidateBytes = await assemblePagesIntoNewPdf(specs);
        if (candidateBytes.byteLength <= maxBytes) {
          endIdx = candidateEnd;
          bestBytes = candidateBytes;
          if (candidateEnd === totalPages - 1) break;
          step *= 2;
        } else {
          break;
        }
      }

      let low = endIdx + 1;
      let high = Math.min(totalPages - 1, cursor + step - 1);
      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        const specs: PageCopySpec[] = [];
        for (let p = cursor; p <= mid; p++) specs.push({ sourceDoc, pageIndex: p });
        const candidateBytes = await assemblePagesIntoNewPdf(specs);
        if (candidateBytes.byteLength <= maxBytes) {
          endIdx = mid;
          bestBytes = candidateBytes;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      const firstPage = cursor + 1;
      const lastPage = endIdx + 1;
      outputs.push({
        name: `${baseName}-part-${outputs.length + 1}-pages-${firstPage}-${lastPage}.pdf`,
        bytes: bestBytes,
        mimeType: 'application/pdf',
        pageCount: endIdx - cursor + 1,
      });
      cursor = endIdx + 1;
      onProgress?.(
        15 + Math.round((cursor / totalPages) * 85),
        `Packed ${cursor} of ${totalPages} pages...`,
      );
    }

    return outputs;
  }

  let groups: number[][];
  if (options.mode === 'ranges') {
    groups = parseSplitGroups(options.ranges, totalPages);
    if (options.mergeGroups) {
      groups = [groups.flat()];
    }
  } else if (options.mode === 'every-n') {
    const interval = Math.floor(options.interval);
    if (!Number.isFinite(interval) || interval < 1) {
      throw new Error('Split interval must be at least 1 page.');
    }
    groups = [];
    for (let start = 0; start < totalPages; start += interval) {
      const group: number[] = [];
      for (let idx = start; idx < Math.min(start + interval, totalPages); idx++) {
        group.push(idx);
      }
      groups.push(group);
    }
  } else {
    groups = Array.from({ length: totalPages }, (_, idx) => [idx]);
  }

  const outputs: PdfOutputFile[] = [];
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]!;
    const specs: PageCopySpec[] = group.map((pageIndex) => ({ sourceDoc, pageIndex }));
    const bytes = await assemblePagesIntoNewPdf(specs);
    const firstPage = group[0]! + 1;
    const lastPage = group[group.length - 1]! + 1;
    const suffix = firstPage === lastPage ? `page-${firstPage}` : `pages-${firstPage}-${lastPage}`;
    outputs.push({
      name: `${baseName}-${suffix}.pdf`,
      bytes,
      mimeType: 'application/pdf',
      pageCount: group.length,
    });
    onProgress?.(
      15 + Math.round(((i + 1) / groups.length) * 85),
      `Created split part ${i + 1} of ${groups.length}...`,
    );
  }

  return outputs;
}

/** Removes specific 1-indexed pages from a PDF. */
export async function removePages(
  file: PdfInputFile,
  options: RemovePagesOptions,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  const sourceDoc = await loadPdfSafely(file.bytes, file.name);
  const totalPages = sourceDoc.getPageCount();
  const removeSet = new Set<number>();

  for (const page of options.pagesToRemove) {
    if (!Number.isInteger(page) || page < 1 || page > totalPages) {
      throw new Error(`Page ${page} is out of bounds (1-${totalPages}).`);
    }
    removeSet.add(page - 1);
  }

  const keptSpecs: PageCopySpec[] = [];
  for (let idx = 0; idx < totalPages; idx++) {
    if (!removeSet.has(idx)) {
      keptSpecs.push({ sourceDoc, pageIndex: idx });
    }
  }

  if (keptSpecs.length === 0) {
    throw new Error('Cannot remove every page from the PDF.');
  }

  onProgress?.(60, `Keeping ${keptSpecs.length} of ${totalPages} pages...`);
  const bytes = await assemblePagesIntoNewPdf(keptSpecs);
  onProgress?.(100, 'Pages removed.');

  return {
    name: buildOutputFilename(file.name, 'trimmed'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: keptSpecs.length,
  };
}

/** Extracts selected 1-indexed pages into a single PDF or separate PDFs. */
export async function extractPages(
  file: PdfInputFile,
  options: ExtractPagesOptions,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile[]> {
  if (options.pagesToExtract.length === 0) {
    throw new Error('Select at least one page to extract.');
  }

  const sourceDoc = await loadPdfSafely(file.bytes, file.name);
  const totalPages = sourceDoc.getPageCount();
  const zeroIndices: number[] = [];

  for (const page of options.pagesToExtract) {
    if (!Number.isInteger(page) || page < 1 || page > totalPages) {
      throw new Error(`Page ${page} is out of bounds (1-${totalPages}).`);
    }
    zeroIndices.push(page - 1);
  }

  if (options.mergeExtracted) {
    onProgress?.(60, `Extracting ${zeroIndices.length} pages into a single PDF...`);
    const bytes = await assemblePagesIntoNewPdf(
      zeroIndices.map((pageIndex) => ({ sourceDoc, pageIndex })),
    );
    onProgress?.(100, 'Extraction complete.');
    return [
      {
        name: buildOutputFilename(file.name, 'extracted'),
        bytes,
        mimeType: 'application/pdf',
        pageCount: zeroIndices.length,
      },
    ];
  }

  const baseName = stripPdfExtension(file.name);
  const outputs: PdfOutputFile[] = [];
  for (let i = 0; i < zeroIndices.length; i++) {
    const pageIndex = zeroIndices[i]!;
    const bytes = await assemblePagesIntoNewPdf([{ sourceDoc, pageIndex }]);
    outputs.push({
      name: `${baseName}-page-${pageIndex + 1}.pdf`,
      bytes,
      mimeType: 'application/pdf',
      pageCount: 1,
    });
    onProgress?.(
      20 + Math.round(((i + 1) / zeroIndices.length) * 80),
      `Extracted page ${pageIndex + 1}...`,
    );
  }
  return outputs;
}

/** Reorders, duplicates, deletes, or rotates pages according to an explicit page plan. */
export async function organizePages(
  file: PdfInputFile,
  options: OrganizePagesOptions,
  onProgress?: ProgressCallback,
): Promise<PdfOutputFile> {
  if (options.pages.length === 0) {
    throw new Error('At least one page must remain in the organized PDF.');
  }

  onProgress?.(15, 'Loading PDF for reorganization...');
  const sourceDoc = await loadPdfSafely(file.bytes, file.name);
  const totalPages = sourceDoc.getPageCount();

  const specs: PageCopySpec[] = options.pages.map((item) => {
    if (item.sourcePageIndex < 0 || item.sourcePageIndex >= totalPages) {
      throw new Error(`Invalid page index ${item.sourcePageIndex + 1} (1-${totalPages}).`);
    }
    return {
      sourceDoc,
      pageIndex: item.sourcePageIndex,
      extraRotation: item.rotation,
    };
  });

  onProgress?.(65, `Assembling ${specs.length} organized pages...`);
  const bytes = await assemblePagesIntoNewPdf(specs);
  onProgress?.(100, 'PDF organized.');

  return {
    name: buildOutputFilename(file.name, 'organized'),
    bytes,
    mimeType: 'application/pdf',
    pageCount: specs.length,
  };
}
