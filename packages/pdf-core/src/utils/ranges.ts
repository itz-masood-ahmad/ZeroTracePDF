/**
 * Parses a comma-separated 1-indexed page specification (e.g. "1-3, 5, 8")
 * into an ordered list of unique zero-based page indices.
 */
export function parseSinglePageSelection(spec: string, totalPages: number): number[] {
  if (totalPages < 1) {
    throw new Error('PDF contains no pages.');
  }
  const trimmed = spec.trim();
  if (!trimmed) {
    throw new Error('Please specify at least one page or range (e.g. 1-3, 5).');
  }

  const seen = new Set<number>();
  const result: number[] = [];

  for (const rawToken of trimmed.split(',')) {
    const token = rawToken.trim();
    if (!token) continue;

    if (token.includes('-')) {
      const parts = token.split('-').map((p) => p.trim());
      if (parts.length !== 2 || !parts[0] || !parts[1]) {
        throw new Error(`Invalid range "${token}". Use format "start-end", e.g. 1-4.`);
      }
      const start = parsePositiveInt(parts[0], token);
      const end = parsePositiveInt(parts[1], token);
      if (start > end) {
        throw new Error(`Range "${token}" has start page greater than end page.`);
      }
      if (end > totalPages) {
        throw new Error(`Page ${end} exceeds document length (${totalPages} pages).`);
      }
      for (let page = start; page <= end; page++) {
        const zeroIdx = page - 1;
        if (!seen.has(zeroIdx)) {
          seen.add(zeroIdx);
          result.push(zeroIdx);
        }
      }
    } else {
      const page = parsePositiveInt(token, token);
      if (page > totalPages) {
        throw new Error(`Page ${page} exceeds document length (${totalPages} pages).`);
      }
      const zeroIdx = page - 1;
      if (!seen.has(zeroIdx)) {
        seen.add(zeroIdx);
        result.push(zeroIdx);
      }
    }
  }

  if (result.length === 0) {
    throw new Error('No valid pages selected.');
  }
  return result;
}

/**
 * Parses comma-separated split groups (e.g. "1-3, 4-6, 7") into an array of
 * zero-based page index arrays, one output document per group.
 */
export function parseSplitGroups(spec: string, totalPages: number): number[][] {
  if (totalPages < 1) {
    throw new Error('PDF contains no pages.');
  }
  const trimmed = spec.trim();
  if (!trimmed) {
    throw new Error('Please enter split ranges such as "1-3, 4-6".');
  }

  const groups: number[][] = [];
  for (const rawGroup of trimmed.split(',')) {
    const token = rawGroup.trim();
    if (!token) continue;
    groups.push(parseSinglePageSelection(token, totalPages));
  }

  if (groups.length === 0) {
    throw new Error('No valid split ranges were provided.');
  }
  return groups;
}

/**
 * Normalizes 1-indexed page numbers into validated zero-based indices.
 * If pages is undefined or empty, returns all pages [0..totalPages-1].
 */
export function resolveTargetPageIndices(
  pages: number[] | undefined,
  totalPages: number,
): number[] {
  if (!pages || pages.length === 0) {
    return Array.from({ length: totalPages }, (_, idx) => idx);
  }
  const seen = new Set<number>();
  const resolved: number[] = [];
  for (const page of pages) {
    if (!Number.isInteger(page) || page < 1 || page > totalPages) {
      throw new Error(`Page ${page} is out of bounds (1-${totalPages}).`);
    }
    const zeroIdx = page - 1;
    if (!seen.has(zeroIdx)) {
      seen.add(zeroIdx);
      resolved.push(zeroIdx);
    }
  }
  return resolved;
}

function parsePositiveInt(value: string, context: string): number {
  if (!/^\d+$/.test(value)) {
    throw new Error(`Invalid page number "${context}". Only positive integers are allowed.`);
  }
  const num = Number(value);
  if (!Number.isSafeInteger(num) || num < 1) {
    throw new Error(`Page number in "${context}" must be at least 1.`);
  }
  return num;
}
