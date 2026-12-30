const STOP_WORDS = new Set([
  'a',
  'about',
  'above',
  'after',
  'again',
  'against',
  'all',
  'also',
  'am',
  'an',
  'and',
  'any',
  'are',
  'as',
  'at',
  'be',
  'because',
  'been',
  'before',
  'being',
  'below',
  'between',
  'both',
  'but',
  'by',
  'can',
  'could',
  'did',
  'do',
  'does',
  'doing',
  'down',
  'during',
  'each',
  'few',
  'for',
  'from',
  'further',
  'get',
  'got',
  'had',
  'has',
  'have',
  'having',
  'he',
  'her',
  'here',
  'hers',
  'herself',
  'him',
  'himself',
  'his',
  'how',
  'http',
  'https',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'itself',
  'just',
  'like',
  'make',
  'many',
  'may',
  'me',
  'might',
  'more',
  'most',
  'must',
  'my',
  'myself',
  'new',
  'no',
  'nor',
  'not',
  'now',
  'of',
  'off',
  'on',
  'once',
  'one',
  'only',
  'or',
  'other',
  'our',
  'ours',
  'ourselves',
  'out',
  'over',
  'own',
  'page',
  'pages',
  'pdf',
  'per',
  'said',
  'same',
  'see',
  'she',
  'should',
  'since',
  'so',
  'some',
  'still',
  'such',
  'take',
  'than',
  'that',
  'the',
  'their',
  'theirs',
  'them',
  'themselves',
  'then',
  'there',
  'these',
  'they',
  'this',
  'those',
  'through',
  'to',
  'too',
  'under',
  'until',
  'up',
  'use',
  'used',
  'using',
  'very',
  'via',
  'was',
  'we',
  'well',
  'were',
  'what',
  'when',
  'where',
  'which',
  'while',
  'who',
  'whom',
  'why',
  'will',
  'with',
  'within',
  'without',
  'would',
  'www',
  'you',
  'your',
  'yours',
  'yourself',
  'com',
  'org',
  'net',
]);

const NUMBER_NOISE_WORDS = new Set([
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
  'hundred',
  'thousand',
  'lakh',
  'crore',
  'million',
  'billion',
]);

const FIELD_NOISE_WORDS = new Set([
  'amt',
  'sr',
  'words',
  'yes',
  'no',
  'page',
  'original',
  'recipient',
]);

const ABBREVIATIONS =
  /\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|Mt|Inc|Ltd|Co|Corp|LLC|vs|etc|e\.g|i\.e|Fig|Figs|Eq|Sec|Vol|No|Ch|pp|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\./gi;

export interface LocalSummaryPoint {
  text: string;
  page: number;
  score: number;
}

export interface LocalSummaryOptions {
  maxSentences?: number;
  mode?: 'key-points' | 'tldr' | 'executive' | 'headline';
}

export interface LocalStructuredFacts {
  dates: string[];
  amounts: string[];
  emails: string[];
  links: string[];
}

export interface LocalKeyField {
  label: string;
  value: string;
  page: number;
}

export interface LocalDocumentAnalysis {
  summaryPoints: LocalSummaryPoint[];
  summarySentences: string[];
  headline: string;
  tldr: string;
  keywords: string[];
  keyphrases: string[];
  facts: LocalStructuredFacts;
  actionItems: Array<{ text: string; page: number }>;
  documentType?: 'structured' | 'mixed' | 'prose';
  documentLabel?: string;
  keyFields?: LocalKeyField[];
  wordCount: number;
  estimatedReadMinutes: number;
  pageCount: number;
  strippedBoilerplateLines: number;
}

export interface LocalSummaryResult {
  summarySentences: string[];
  keywords: string[];
  wordCount: number;
  estimatedReadMinutes: number;
}

export interface LocalPageInput {
  pageNumber: number;
  text: string;
}

export interface LocalSearchHit {
  page: number;
  text: string;
  score: number;
}

function stemWord(raw: string): string {
  if (raw.length <= 4) return raw;
  if (raw.endsWith('ization') && raw.length > 8) return `${raw.slice(0, -7)}iz`;
  if (raw.endsWith('ation') && raw.length > 7) return raw.slice(0, -5);
  if (raw.endsWith('tion') && raw.length > 6) return raw.slice(0, -3);
  if (raw.endsWith('ment') && raw.length > 6) return raw.slice(0, -4);
  if (raw.endsWith('ness') && raw.length > 6) return raw.slice(0, -4);
  if (raw.endsWith('ies') && raw.length > 4) return `${raw.slice(0, -3)}y`;
  if (raw.endsWith('ing') && raw.length > 5) return raw.slice(0, -3);
  if (raw.endsWith('ed') && raw.length > 4) return raw.slice(0, -2);
  if (raw.endsWith('es') && raw.length > 4) return raw.slice(0, -2);
  if (raw.endsWith('s') && !raw.endsWith('ss') && raw.length > 4) return raw.slice(0, -1);
  return raw;
}

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) ?? []).filter(
    (w) => w.length >= 2 && !/^\d+$/.test(w),
  );
}

function tokenizeFiltered(text: string): string[] {
  return tokenize(text).filter((w) => !STOP_WORDS.has(w));
}

function splitLinesAndColumns(text: string): string[] {
  return text
    .split('\n')
    .flatMap((line) => line.split('|'))
    .map((segment) => segment.trim())
    .filter(Boolean);
}

/**
 * Splits text into sentences without breaking on abbreviations or decimals,
 * falling back cleanly to line/column segments on unpunctuated forms, invoices, and tables.
 */
export function splitSentencesSafe(rawText: string): string[] {
  const placeholder = '\u0001';
  const protectedText = rawText
    .replace(/\r\n/g, '\n')
    .replace(ABBREVIATIONS, (match) => match.slice(0, -1) + placeholder)
    .replace(/(\d)\.(\d)/g, `$1${placeholder}$2`)
    .replace(/([A-Z])\.([A-Z])\./g, `$1${placeholder}$2${placeholder}`);

  const results: string[] = [];
  const blocks = protectedText
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  for (const block of blocks) {
    // Expand wide column cells into separate semantic segments when formatted as `col1 | col2`.
    const colSegments = block.includes(' | ') ? splitLinesAndColumns(block) : [block];

    for (const seg of colSegments) {
      const bySentence = seg.split(/(?<=[.!?])\s+/);
      for (const candidate of bySentence) {
        const restored = candidate.replaceAll(placeholder, '.').trim();
        if (!restored) continue;

        const hasSubLines = restored.includes('\n');
        const endsWithPunct = /[.!?]$/.test(restored);
        const colonLines = restored
          .split('\n')
          .filter((l) => /^[^:]{1,40}:\s+\S/.test(l.trim())).length;

        // If a multi-line block lacks terminal punctuation or has multiple Key:Value rows,
        // split line-by-line instead of concatenating an entire form/table into one blob.
        if (hasSubLines && (!endsWithPunct || restored.length > 180 || colonLines >= 2)) {
          for (const line of restored.split('\n')) {
            const clean = line
              .replace(/\s+/g, ' ')
              .replace(/^[\s•\-*–—]+/, '')
              .trim();
            if (clean.length >= 24 && /[a-zA-Z]{2,}/.test(clean)) {
              results.push(clean);
            }
          }
        } else {
          const clean = restored
            .replace(/\s+/g, ' ')
            .replace(/^[\s•\-*–—]+/, '')
            .trim();
          if (clean.length >= 24 && /[a-zA-Z]{2,}/.test(clean)) {
            results.push(clean);
          }
        }
      }
    }
  }

  return results;
}

function stripRepeatedBoilerplate(pages: LocalPageInput[]): {
  cleanedPages: LocalPageInput[];
  strippedCount: number;
} {
  if (pages.length < 3) {
    return { cleanedPages: pages, strippedCount: 0 };
  }

  const linePageCounts = new Map<string, number>();
  for (const page of pages) {
    const uniqueLines = new Set(
      page.text
        .split(/\r?\n/)
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter((line) => line.length >= 3 && line.length <= 120),
    );
    for (const line of uniqueLines) {
      const normalized = line.toLowerCase().replace(/\d+/g, '#');
      linePageCounts.set(normalized, (linePageCounts.get(normalized) ?? 0) + 1);
    }
  }

  const threshold = Math.max(2, Math.ceil(pages.length * 0.6));
  const boilerplate = new Set<string>();
  for (const [norm, count] of linePageCounts.entries()) {
    if (count >= threshold) boilerplate.add(norm);
  }

  if (boilerplate.size === 0) {
    return { cleanedPages: pages, strippedCount: 0 };
  }

  let strippedCount = 0;
  const cleanedPages = pages.map((page) => {
    const kept = page.text.split(/\r?\n/).filter((line) => {
      const trimmed = line.replace(/\s+/g, ' ').trim();
      if (!trimmed) return true;
      const normalized = trimmed.toLowerCase().replace(/\d+/g, '#');
      if (boilerplate.has(normalized)) {
        strippedCount += 1;
        return false;
      }
      return true;
    });
    return { pageNumber: page.pageNumber, text: kept.join('\n') };
  });

  return { cleanedPages, strippedCount };
}

function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, v] of a.entries()) {
    normA += v * v;
    const bv = b.get(k);
    if (bv !== undefined) dot += v * bv;
  }
  for (const v of b.values()) normB += v * v;
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function extractKeyphrases(text: string, limit = 8): string[] {
  const counts = new Map<string, number>();
  // Split at column/newline boundaries first so unrelated columns never form artificial bigrams.
  const units = splitLinesAndColumns(text).flatMap((u) => {
    const sentences = splitSentencesSafe(u);
    return sentences.length > 0 ? sentences : [u];
  });

  const isKeyphraseNoise = (w: string) =>
    STOP_WORDS.has(w) || NUMBER_NOISE_WORDS.has(w) || FIELD_NOISE_WORDS.has(w) || w.length < 3;

  for (const unit of units) {
    const rawTokens = tokenize(unit);
    for (let i = 0; i < rawTokens.length; i++) {
      const w1 = rawTokens[i]!;
      if (isKeyphraseNoise(w1)) continue;
      if (i + 1 < rawTokens.length) {
        const w2 = rawTokens[i + 1]!;
        if (!isKeyphraseNoise(w2)) {
          const phrase = `${w1} ${w2}`;
          counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
          if (i + 2 < rawTokens.length) {
            const w3 = rawTokens[i + 2]!;
            if (!isKeyphraseNoise(w3)) {
              const tri = `${w1} ${w2} ${w3}`;
              counts.set(tri, (counts.get(tri) ?? 0) + 1.2);
            }
          }
        }
      }
    }
  }

  return Array.from(counts.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit * 2)
    .map(([phrase]) => phrase)
    .filter((phrase, idx, arr) => {
      // Drop shorter bigram if already covered by a higher-ranked trigram.
      return !arr.slice(0, idx).some((existing) => existing.includes(phrase));
    })
    .slice(0, limit);
}

function extractStructuredFacts(text: string): LocalStructuredFacts {
  const unique = (items: string[], max = 18) =>
    Array.from(new Set(items.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean))).slice(
      0,
      max,
    );

  const normalized = text.replace(/\s+/g, ' ');
  const dateRegex =
    /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{2,4})\b/gi;
  const symbolAmountRegex =
    /(?:[$€£₹¥]\s?\d[\d,]*(?:\.\d{1,2})?(?:\s?(?:million|billion|thousand|M|B|K))?|\b\d[\d,]*(?:\.\d{1,2})?\s?(?:USD|EUR|GBP|INR|%))/gi;
  const labeledAmountRegex =
    /\b(Grand Total|Total Taxable Value|Taxable Value|Total Tax|Sub Total|Total Amount|Net Payable|Amount Due|Balance Due|Total Value|Amount Paid|Budget|Price|Total)(?:: |= |:| )(?:[$€£₹¥] ?)?(\d[\d,]*\.\d{2})\b/gi;
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  const linkRegex = /\bhttps?:\/\/[^\s)>"']+/gi;

  const amountsList: string[] = [];
  let lm: RegExpExecArray | null;
  while ((lm = labeledAmountRegex.exec(normalized)) !== null) {
    const label = lm[1]!.trim();
    const num = lm[2]!.trim();
    amountsList.push(`${label}: ${num}`);
  }
  amountsList.push(...(normalized.match(symbolAmountRegex) ?? []));

  return {
    dates: unique(normalized.match(dateRegex) ?? []),
    amounts: unique(amountsList),
    emails: unique(normalized.match(emailRegex) ?? []),
    links: unique(normalized.match(linkRegex) ?? []),
  };
}

function extractKeyFieldsFromPages(pages: LocalPageInput[]): LocalKeyField[] {
  const fields: LocalKeyField[] = [];
  const seen = new Set<string>();
  // Split at line & column boundaries so unrelated adjacent boxes never merge into one field.
  for (const page of pages) {
    const cells = splitLinesAndColumns(page.text);
    for (const rawCell of cells) {
      const cell = rawCell.replace(/\s+/g, ' ').trim();
      if (!cell || cell.length > 140) continue;
      // Ignore URLs (http:/https:) and timestamps (12:30).
      const match = cell.match(/^([A-Za-z][A-Za-z0-9 /&().-]{1,36}):\s+(.+)$/);
      if (!match) continue;
      const label = match[1]!.trim();
      let value = match[2]!.trim();
      if (/^https?$/i.test(label) || value.startsWith('//')) continue;
      // Trim trailing next-label bleed if columns lacked delimiter on an edge case.
      if (!value || /^[-_]+$/.test(value)) continue;
      if (label.split(/\s+/).length > 5) continue;
      value = value.slice(0, 100);
      const dedupeKey = `${label.toLowerCase()}::${value.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      fields.push({ label, value, page: page.pageNumber });
      if (fields.length >= 30) return fields;
    }
  }
  return fields;
}

function detectDocumentProfile(
  fullText: string,
  keyFields: LocalKeyField[],
  sentences: Array<{ text: string }>,
): { type: 'structured' | 'mixed' | 'prose'; label: string } {
  const upper = fullText.toUpperCase();
  let label = 'Document / Report';
  if (/\bTAX\s+INVOICE\b/.test(upper)) label = 'Tax Invoice';
  else if (/\bINVOICE\b/.test(upper) && /\b(TOTAL|GSTIN|BILL\s+TO|AMOUNT)\b/.test(upper))
    label = 'Invoice';
  else if (/\b(RECEIPT|PAYMENT\s+CONFIRMATION|ORDER\s+SUMMARY)\b/.test(upper))
    label = 'Receipt / Order';
  else if (/\b(PAYSLIP|SALARY\s+SLIP|EARNINGS|DEDUCTIONS)\b/.test(upper)) label = 'Payslip';
  else if (/\b(RESUME|CURRICULUM\s+VITAE|WORK\s+EXPERIENCE|EDUCATION)\b/.test(upper))
    label = 'Resume / CV';
  else if (/\b(AGREEMENT|CONTRACT|TERMS\s+AND\s+CONDITIONS|WHEREAS)\b/.test(upper))
    label = 'Legal Agreement / Contract';

  const proseSentences = sentences.filter(
    (s) => /[.!?]$/.test(s.text) && s.text.split(/\s+/).length >= 8,
  );
  const hasFinancialOrFormCues =
    /\b(TAX\s+INVOICE|INVOICE\s+NO|BILL\s+TO|GRAND\s+TOTAL|GSTIN|DEALER\s+CODE|RECEIPT|ACCOUNT\s+STATEMENT)\b/.test(
      upper,
    );

  if (
    (keyFields.length >= 5 && proseSentences.length <= 2) ||
    (hasFinancialOrFormCues && proseSentences.length <= 3)
  ) {
    return { type: 'structured', label };
  }
  if (keyFields.length >= 4 && proseSentences.length >= 3) {
    return { type: 'mixed', label };
  }
  return { type: 'prose', label };
}

function buildStructuredSummaryPoints(
  pages: LocalPageInput[],
  docLabel: string,
  keyFields: LocalKeyField[],
  facts: LocalStructuredFacts,
  sentences: Array<{ text: string; page: number }>,
): LocalSummaryPoint[] {
  const points: LocalSummaryPoint[] = [];
  const firstPage = pages[0]?.pageNumber ?? 1;

  const findFields = (rx: RegExp) => keyFields.filter((f) => rx.test(f.label));

  // 1. Document title & reference IDs / Dates
  const idFields = findFields(
    /^(invoice\s*no|invoice\s*number|receipt\s*no|order\s*no|bill\s*no|reference|ref\s*no|document\s*no|scheme\s*name|subject)$/i,
  );
  const dateFields = findFields(/^(invoice\s*date|date|due\s*date|scheme\s*period|period)$/i);
  const refBits = [
    ...idFields.slice(0, 2).map((f) => `${f.label}: ${f.value}`),
    ...dateFields.slice(0, 2).map((f) => `${f.label}: ${f.value}`),
  ];
  if (refBits.length === 0 && facts.dates.length > 0) {
    refBits.push(`Dates: ${facts.dates.slice(0, 3).join(', ')}`);
  }
  points.push({
    text: refBits.length > 0 ? `${docLabel} — ${refBits.join(' • ')}` : `${docLabel}`,
    page: idFields[0]?.page ?? firstPage,
    score: 1.0,
  });

  // 2. Parties & locations
  const partyFields = findFields(
    /^(name|party|bill\s*to|billed\s*to|seller|vendor|dealer\s*code|dealer\s*location|dealer\s*state|plant\s*address|customer|client|patient|candidate|recipient|sender)$/i,
  );
  if (partyFields.length > 0) {
    const partySummary = partyFields
      .slice(0, 5)
      .map((f) => `${f.label}: ${f.value}`)
      .join(' • ');
    points.push({
      text: `Parties & Details: ${partySummary}`,
      page: partyFields[0]!.page,
      score: 0.95,
    });
  }

  // 3. Tax / Contact identifiers
  const taxAndContact = findFields(
    /^(gstin|gstin\s*no|pan|pan\s*no|email|telephone|phone|ao\s*name)$/i,
  );
  if (taxAndContact.length > 0) {
    points.push({
      text: `IDs & Contact: ${taxAndContact
        .slice(0, 4)
        .map((f) => `${f.label}: ${f.value}`)
        .join(' • ')}`,
      page: taxAndContact[0]!.page,
      score: 0.9,
    });
  }

  // 4. Financial totals / amounts
  const totalFields = findFields(
    /(grand\s*total|total\s*taxable|total\s*tax|sub\s*total|total\s*amount|net\s*payable|amount\s*due|balance\s*due)/i,
  ).filter((f) => !/^in\s*words$/i.test(f.label));
  const mergedTotals: string[] = [];
  const seenTotals = new Set<string>();
  for (const tf of totalFields) {
    const entry = `${tf.label}: ${tf.value}`;
    if (!seenTotals.has(entry.toLowerCase())) {
      seenTotals.add(entry.toLowerCase());
      mergedTotals.push(entry);
    }
  }
  for (const amt of facts.amounts) {
    if (!/%$/.test(amt) && !seenTotals.has(amt.toLowerCase())) {
      seenTotals.add(amt.toLowerCase());
      mergedTotals.push(amt);
    }
  }
  if (mergedTotals.length > 0) {
    points.push({
      text: `Amounts & Totals: ${mergedTotals.slice(0, 4).join(' • ')}`,
      page: totalFields[0]?.page ?? firstPage,
      score: 0.98,
    });
  }

  // 5. Line items / tabular entries (rows starting with numeric index + code/text + amount)
  const itemRows: Array<{ text: string; page: number }> = [];
  for (const page of pages) {
    for (const rawLine of page.text.split('\n')) {
      const cleanLine = rawLine.split('|').join(' ').replace(/\s+/g, ' ').trim();
      if (
        cleanLine.length <= 180 &&
        /^\d{1,3}\s+[A-Z0-9-]{3,}/.test(cleanLine) &&
        /\d[\d,]*\.\d{2}\b/.test(cleanLine)
      ) {
        itemRows.push({ text: cleanLine, page: page.pageNumber });
      }
    }
  }
  if (itemRows.length > 0) {
    const preview = itemRows
      .slice(0, 3)
      .map((r) => r.text)
      .join('; ');
    const more = itemRows.length > 3 ? ` (+${itemRows.length - 3} more)` : '';
    points.push({
      text: `Line Items (${itemRows.length}): ${preview}${more}`,
      page: itemRows[0]!.page,
      score: 0.92,
    });
  }

  // 6. Real prose sentences (e.g., Declaration / Terms)
  const proseNotes = sentences.filter(
    (s) => /[.!?]$/.test(s.text) && s.text.split(/\s+/).length >= 8,
  );
  for (const note of proseNotes.slice(0, 2)) {
    points.push({ text: note.text, page: note.page, score: 0.85 });
  }

  return points;
}

const ACTION_PATTERN =
  /\b(must|shall|required|action item|deadline|due by|please\s+\w+|need(?:s)? to|should\s+(?:submit|review|approve|complete|send|verify|update|sign|provide)|responsible for|deliverable|follow[- ]up)\b/i;

/**
 * Analyzes multi-page document content 100% locally using boilerplate stripping,
 * TF-IDF + TextRank scoring, MMR redundancy removal, keyphrases, facts, and page provenance.
 */
export function summarizePagesLocally(
  pages: LocalPageInput[],
  options: LocalSummaryOptions = {},
): LocalDocumentAnalysis {
  const mode = options.mode ?? 'key-points';
  const rawMax =
    mode === 'headline'
      ? 1
      : mode === 'tldr'
        ? Math.min(options.maxSentences ?? 3, 3)
        : mode === 'executive'
          ? (options.maxSentences ?? 8)
          : (options.maxSentences ?? 5);
  const maxSentences = Math.max(1, Math.min(15, rawMax));

  const { cleanedPages, strippedCount } = stripRepeatedBoilerplate(pages);
  const fullText = cleanedPages.map((p) => p.text).join('\n\n');
  const allTokens = tokenize(fullText);
  const wordCount = allTokens.length;
  const estimatedReadMinutes = Math.max(1, Math.ceil(wordCount / 220));

  if (!fullText.trim()) {
    return {
      summaryPoints: [],
      summarySentences: [],
      headline: '',
      tldr: '',
      keywords: [],
      keyphrases: [],
      facts: { dates: [], amounts: [], emails: [], links: [] },
      actionItems: [],
      wordCount: 0,
      estimatedReadMinutes: 1,
      pageCount: pages.length,
      strippedBoilerplateLines: strippedCount,
    };
  }

  // Stemmed term frequencies for keywords (excluding pure field/number noise).
  const stemmedFreq = new Map<string, number>();
  const displayTerm = new Map<string, Map<string, number>>();
  for (const w of tokenizeFiltered(fullText)) {
    if (NUMBER_NOISE_WORDS.has(w) || FIELD_NOISE_WORDS.has(w)) continue;
    const stem = stemWord(w);
    stemmedFreq.set(stem, (stemmedFreq.get(stem) ?? 0) + 1);
    let forms = displayTerm.get(stem);
    if (!forms) {
      forms = new Map();
      displayTerm.set(stem, forms);
    }
    forms.set(w, (forms.get(w) ?? 0) + 1);
  }

  const keywords = Array.from(stemmedFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([stem]) => {
      const forms = displayTerm.get(stem);
      if (!forms) return stem;
      return Array.from(forms.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? stem;
    });

  const keyphrases = extractKeyphrases(fullText, 8);
  const facts = extractStructuredFacts(fullText);
  const keyFields = extractKeyFieldsFromPages(cleanedPages);

  // Build sentence list with page provenance.
  const sentences: Array<{ text: string; page: number; index: number; isEarlyOnPage: boolean }> =
    [];
  const actionItems: Array<{ text: string; page: number }> = [];
  const seenAction = new Set<string>();

  for (const page of cleanedPages) {
    const pageSentences = splitSentencesSafe(page.text);
    pageSentences.forEach((sentence, sIdx) => {
      sentences.push({
        text: sentence,
        page: page.pageNumber,
        index: sentences.length,
        isEarlyOnPage: sIdx === 0,
      });
      if (ACTION_PATTERN.test(sentence) && actionItems.length < 12) {
        const key = sentence.toLowerCase().slice(0, 60);
        if (!seenAction.has(key)) {
          seenAction.add(key);
          actionItems.push({ text: sentence, page: page.pageNumber });
        }
      }
    });
  }

  const profile = detectDocumentProfile(fullText, keyFields, sentences);

  if (profile.type === 'structured' && mode !== 'headline') {
    const structuredPoints = buildStructuredSummaryPoints(
      cleanedPages,
      profile.label,
      keyFields,
      facts,
      sentences,
    );
    if (structuredPoints.length > 0) {
      const selected = structuredPoints.slice(0, maxSentences);
      const tldr = selected
        .slice(0, Math.min(2, selected.length))
        .map((p) => p.text)
        .join(' • ');
      return {
        summaryPoints: selected,
        summarySentences: selected.map((p) => p.text),
        headline: selected[0]!.text,
        tldr,
        keywords,
        keyphrases,
        facts,
        actionItems,
        documentType: profile.type,
        documentLabel: profile.label,
        keyFields,
        wordCount,
        estimatedReadMinutes,
        pageCount: pages.length,
        strippedBoilerplateLines: strippedCount,
      };
    }
  }

  if (sentences.length === 0) {
    const fallback = fullText.replace(/\s+/g, ' ').trim().slice(0, 400);
    const point: LocalSummaryPoint = {
      text: fallback,
      page: cleanedPages[0]?.pageNumber ?? 1,
      score: 1,
    };
    return {
      summaryPoints: [point],
      summarySentences: [fallback],
      headline: fallback.slice(0, 120),
      tldr: fallback,
      keywords,
      keyphrases,
      facts,
      actionItems,
      documentType: profile.type,
      documentLabel: profile.label,
      keyFields,
      wordCount,
      estimatedReadMinutes,
      pageCount: pages.length,
      strippedBoilerplateLines: strippedCount,
    };
  }

  // Build TF-IDF vectors per sentence.
  const totalDocs = sentences.length;
  const docFreq = new Map<string, number>();
  const sentenceTermCounts: Array<Map<string, number>> = sentences.map((s) => {
    const counts = new Map<string, number>();
    for (const w of tokenizeFiltered(s.text)) {
      const stem = stemWord(w);
      counts.set(stem, (counts.get(stem) ?? 0) + 1);
    }
    for (const stem of counts.keys()) {
      docFreq.set(stem, (docFreq.get(stem) ?? 0) + 1);
    }
    return counts;
  });

  const tfidfVectors = sentenceTermCounts.map((counts) => {
    const vec = new Map<string, number>();
    const total = Array.from(counts.values()).reduce((acc, v) => acc + v, 0) || 1;
    for (const [stem, count] of counts.entries()) {
      const df = docFreq.get(stem) ?? 1;
      const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
      vec.set(stem, (count / total) * idf);
    }
    return vec;
  });

  // Base TF-IDF relevance score with slight boost for intro / page-opening sentences and numbers.
  const baseScores = sentences.map((s, idx) => {
    const vec = tfidfVectors[idx]!;
    let score = 0;
    for (const w of vec.values()) score += w;
    const lenTokens = tokenize(s.text).length;
    const lengthPenalty = lenTokens < 6 ? 0.65 : lenTokens > 55 ? 0.8 : 1;
    const posBoost = s.index < 2 ? 1.2 : s.isEarlyOnPage ? 1.08 : 1;
    const digitBoost = /\d/.test(s.text) ? 1.05 : 1;
    return score * lengthPenalty * posBoost * digitBoost;
  });

  // Lightweight TextRank blend (capped to first 160 sentences for snappy old-device speed).
  const rankScores = [...baseScores];
  const graphLimit = Math.min(totalDocs, 160);
  if (graphLimit > 2) {
    const normBase = Math.max(...baseScores.slice(0, graphLimit), 0.001);
    const pr = new Array<number>(graphLimit).fill(1 / graphLimit);
    const edgeWeights: Array<Array<[number, number]>> = Array.from(
      { length: graphLimit },
      () => [],
    );
    const weightSum = new Array<number>(graphLimit).fill(0);

    for (let i = 0; i < graphLimit; i++) {
      for (let j = i + 1; j < graphLimit; j++) {
        const sim = cosineSimilarity(tfidfVectors[i]!, tfidfVectors[j]!);
        if (sim > 0.08) {
          edgeWeights[i]!.push([j, sim]);
          edgeWeights[j]!.push([i, sim]);
          weightSum[i] = (weightSum[i] ?? 0) + sim;
          weightSum[j] = (weightSum[j] ?? 0) + sim;
        }
      }
    }

    const damping = 0.85;
    for (let iter = 0; iter < 6; iter++) {
      const next = new Array<number>(graphLimit).fill((1 - damping) / graphLimit);
      for (let i = 0; i < graphLimit; i++) {
        const edges = edgeWeights[i]!;
        const sumW = weightSum[i] ?? 0;
        if (sumW === 0) continue;
        for (const [j, w] of edges) {
          next[j] = (next[j] ?? 0) + damping * (pr[i] ?? 0) * (w / sumW);
        }
      }
      for (let i = 0; i < graphLimit; i++) pr[i] = next[i] ?? 0;
    }

    const maxPr = Math.max(...pr, 0.0001);
    for (let i = 0; i < graphLimit; i++) {
      rankScores[i] = 0.55 * ((baseScores[i] ?? 0) / normBase) + 0.45 * ((pr[i] ?? 0) / maxPr);
    }
    for (let i = graphLimit; i < totalDocs; i++) {
      rankScores[i] = (baseScores[i] ?? 0) / normBase;
    }
  }

  // MMR (Maximal Marginal Relevance) selection to remove redundant near-duplicate points.
  const selectedIndices: number[] = [];
  const lambda = 0.72;
  const targetCount = Math.min(maxSentences, totalDocs);

  while (selectedIndices.length < targetCount) {
    let bestIdx = -1;
    let bestMmr = -Infinity;
    for (let i = 0; i < totalDocs; i++) {
      if (selectedIndices.includes(i)) continue;
      let maxSim = 0;
      for (const chosen of selectedIndices) {
        const sim = cosineSimilarity(tfidfVectors[i]!, tfidfVectors[chosen]!);
        if (sim > maxSim) maxSim = sim;
      }
      const mmr = lambda * (rankScores[i] ?? 0) - (1 - lambda) * maxSim;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    selectedIndices.push(bestIdx);
  }

  if (profile.type === 'structured' && mode === 'headline') {
    const structuredHeadline = buildStructuredSummaryPoints(
      cleanedPages,
      profile.label,
      keyFields,
      facts,
      sentences,
    );
    if (structuredHeadline[0]) {
      return {
        summaryPoints: [structuredHeadline[0]],
        summarySentences: [structuredHeadline[0].text],
        headline: structuredHeadline[0].text,
        tldr: structuredHeadline[0].text,
        keywords,
        keyphrases,
        facts,
        actionItems,
        documentType: profile.type,
        documentLabel: profile.label,
        keyFields,
        wordCount,
        estimatedReadMinutes,
        pageCount: pages.length,
        strippedBoilerplateLines: strippedCount,
      };
    }
  }

  const bestSingleIdx = selectedIndices[0] ?? 0;
  const headline = sentences[bestSingleIdx]!.text;
  const ordered = selectedIndices.sort((a, b) => a - b);
  let summaryPoints: LocalSummaryPoint[] = ordered.map((idx) => ({
    text: sentences[idx]!.text,
    page: sentences[idx]!.page,
    score: Number((rankScores[idx] ?? 0).toFixed(3)),
  }));

  if (profile.type === 'mixed' && keyFields.length >= 4 && maxSentences >= 3) {
    const structuredLead = buildStructuredSummaryPoints(
      cleanedPages,
      profile.label,
      keyFields,
      facts,
      sentences,
    ).slice(0, Math.min(2, Math.floor(maxSentences / 2)));
    const remaining = Math.max(1, maxSentences - structuredLead.length);
    summaryPoints = [...structuredLead, ...summaryPoints.slice(0, remaining)];
  }

  const tldr = summaryPoints
    .slice(0, Math.min(2, summaryPoints.length))
    .map((p) => p.text)
    .join(' ');

  return {
    summaryPoints,
    summarySentences: summaryPoints.map((p) => p.text),
    headline,
    tldr,
    keywords,
    keyphrases,
    facts,
    actionItems,
    documentType: profile.type,
    documentLabel: profile.label,
    keyFields,
    wordCount,
    estimatedReadMinutes,
    pageCount: pages.length,
    strippedBoilerplateLines: strippedCount,
  };
}

/**
 * Offline BM25 paragraph search ("Ask this PDF") with exact page citations.
 */
export function searchDocumentLocally(
  pages: LocalPageInput[],
  query: string,
  topK = 5,
): LocalSearchHit[] {
  const queryStems = tokenizeFiltered(query).map(stemWord);
  if (queryStems.length === 0) return [];

  const { cleanedPages } = stripRepeatedBoilerplate(pages);
  const passages: Array<{ page: number; text: string; stems: string[] }> = [];

  for (const page of cleanedPages) {
    const blocks = page.text.split(/\n{2,}/).flatMap((block) => {
      const clean = block.replace(/\s+/g, ' ').trim();
      const hasColumnsOrRows = block.includes(' | ') || block.split('\n').length >= 3;
      if (!hasColumnsOrRows && clean.length <= 360) {
        return clean.length >= 16 ? [clean] : [];
      }
      const lineParts = block
        .split('\n')
        .flatMap((l) => (l.includes(' | ') ? l.split('|') : [l]))
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter((s) => s.length >= 12);
      if (lineParts.length >= 2) return lineParts;
      return splitSentencesSafe(clean);
    });

    for (const block of blocks) {
      passages.push({
        page: page.pageNumber,
        text: block,
        stems: tokenizeFiltered(block).map(stemWord),
      });
    }
  }

  if (passages.length === 0) return [];

  const avgDl = passages.reduce((acc, p) => acc + p.stems.length, 0) / Math.max(1, passages.length);
  const df = new Map<string, number>();
  for (const qStem of new Set(queryStems)) {
    let count = 0;
    for (const p of passages) {
      if (p.stems.includes(qStem)) count += 1;
    }
    df.set(qStem, count);
  }

  const k1 = 1.5;
  const b = 0.75;
  const hits: LocalSearchHit[] = [];

  for (const passage of passages) {
    const tf = new Map<string, number>();
    for (const s of passage.stems) tf.set(s, (tf.get(s) ?? 0) + 1);
    let score = 0;
    for (const qStem of queryStems) {
      const f = tf.get(qStem) ?? 0;
      if (f === 0) continue;
      const docF = df.get(qStem) ?? 0;
      const idf = Math.log(1 + (passages.length - docF + 0.5) / (docF + 0.5));
      score += (idf * (f * (k1 + 1))) / (f + k1 * (1 - b + b * (passage.stems.length / avgDl)));
    }
    if (score > 0) {
      hits.push({
        page: passage.page,
        text: passage.text,
        score: Number(score.toFixed(3)),
      });
    }
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, topK);
}

/**
 * Backwards-compatible wrapper for single-string local summarization.
 */
export function summarizeTextLocally(rawText: string, maxSentences = 5): LocalSummaryResult {
  const res = summarizePagesLocally([{ pageNumber: 1, text: rawText }], { maxSentences });
  return {
    summarySentences: res.summarySentences,
    keywords: res.keywords,
    wordCount: res.wordCount,
    estimatedReadMinutes: res.estimatedReadMinutes,
  };
}
