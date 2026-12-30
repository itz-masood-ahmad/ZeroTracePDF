import { describe, expect, it } from 'vitest';
import {
  evaluateModelEligibility,
  searchDocumentLocally,
  splitSentencesSafe,
  summarizePagesLocally,
  summarizeTextLocally,
  type DeviceHardwareSnapshot,
} from '../src/index.js';

function makeSnapshot(overrides: Partial<DeviceHardwareSnapshot> = {}): DeviceHardwareSnapshot {
  return {
    totalRamGb: 16,
    availableRamMb: 8000,
    isLowRamDevice: false,
    lowMemoryNow: false,
    cpuCores: 8,
    storageAvailableMb: 10000,
    storageUsedMb: 500,
    hasWebGpu: true,
    webGpuIsFallback: false,
    hasShaderF16: true,
    webGpuMaxBufferMb: 2048,
    hasWasmSimd: true,
    hasCacheApi: true,
    hasWorkers: true,
    isMobile: false,
    isNativeAndroid: false,
    saveData: false,
    ...overrides,
  };
}

describe('Enhanced local document summarization and offline Q&A', () => {
  it('splits sentences safely without breaking abbreviations or decimals', () => {
    const text =
      'Dr. Smith reviewed Fig. 2 and found latency dropped to 1.25 seconds in Q4. The report Inc. published covers 40 pages of benchmarks.';
    const parts = splitSentencesSafe(text);
    expect(parts.length).toBe(2);
    expect(parts[0]).toContain('Dr. Smith');
    expect(parts[0]).toContain('1.25 seconds');
    expect(parts[1]).toContain('Inc. published');
  });

  it('strips repeated boilerplate headers/footers across pages', () => {
    const pages = [
      {
        pageNumber: 1,
        text: 'Confidential Internal Report 2026\nPage 1\nSecurity architecture keeps all document buffers inside volatile memory.',
      },
      {
        pageNumber: 2,
        text: 'Confidential Internal Report 2026\nPage 2\nEncryption uses AES-256 keys derived cleanly without server storage.',
      },
      {
        pageNumber: 3,
        text: 'Confidential Internal Report 2026\nPage 3\nWorkers terminate immediately after finishing every PDF job to wipe RAM.',
      },
    ];

    const res = summarizePagesLocally(pages, { maxSentences: 3 });
    expect(res.strippedBoilerplateLines).toBeGreaterThanOrEqual(6);
    expect(res.summaryPoints.length).toBeGreaterThan(0);
    expect(res.summaryPoints.every((p) => !p.text.includes('Confidential Internal Report'))).toBe(
      true,
    );
    expect(res.summaryPoints.some((p) => p.page === 1 || p.page === 2 || p.page === 3)).toBe(true);
  });

  it('summarizes unpunctuated multi-column GST invoices into structured fields & totals without dumping raw text', () => {
    const invoicePages = [
      {
        pageNumber: 1,
        text:
          'TAX INVOICE\nOriginal for Recipient\n\n' +
          'BILL TO PARTY\n' +
          'Name: M/S Krishna Agency | Telephone: 9358898275\n' +
          'Dealer Code: AJM251212 | Email: pk.dadheech@gmail.com\n' +
          'Dealer State: RAJASTHAN\n\n' +
          'DETAILS OF RECEIVER | INVOICE DETAILS\n' +
          'Name: Mahindra & Mahindra | Invoice No: SMAJM25121270002\n' +
          'Plant Address: Plant Jaipur, Rajasthan | Invoice Date: 18/11/2026\n' +
          'Scheme Name: F27 Aug Salesman Scheme | Scheme Period: 01/08/2026 To 31/08/2026\n\n' +
          '1 | SM117241 | UMMED SINGH RAWAT | 998599 | 1,000.00 | 9.00% | 90.00 | 1,180.00\n' +
          '2 | SM128969 | SANJEEV DAYAL | 998599 | 6,000.00 | 9.00% | 540.00 | 7,080.00\n\n' +
          'In words: Seven Thousand | Total Taxable Value: 7,000.00\n' +
          'In words: One Thousand Two Hundred Sixty | Total Tax: 1,260.00\n' +
          'In words: Eight Thousand Two Hundred Sixty | Grand Total: 8,260.00\n\n' +
          'Declaration:\nWe declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.',
      },
    ];

    const res = summarizePagesLocally(invoicePages, { maxSentences: 6 });
    expect(res.documentType).toBe('structured');
    expect(res.documentLabel).toBe('Tax Invoice');
    expect(res.summaryPoints.length).toBeGreaterThanOrEqual(4);
    expect(res.summaryPoints[0]?.text).toContain('SMAJM25121270002');
    expect(res.facts.amounts.some((a) => a.includes('8,260.00'))).toBe(true);
    expect(res.facts.amounts.some((a) => a.includes('7,000.00'))).toBe(true);
    expect(res.facts.amounts.some((a) => a.includes('1,260.00'))).toBe(true);
    expect(res.facts.dates).toContain('18/11/2026');
    expect(res.keyphrases.some((p) => p.includes('thousand two hundred'))).toBe(false);

    const qaHits = searchDocumentLocally(invoicePages, 'Grand Total 8,260', 2);
    expect(qaHits.length).toBeGreaterThan(0);
    expect(qaHits[0]?.text).toContain('Grand Total: 8,260.00');
  });

  it('extracts keyphrases, dates, amounts, emails, links, and action items', () => {
    const pages = [
      {
        pageNumber: 1,
        text:
          'Privacy policy review covers privacy policy updates and local encryption keys. ' +
          'Privacy policy compliance must be completed by 2026-11-15 with a budget of $12,500. ' +
          'Contact security@example.org or visit https://example.org/docs for details.',
      },
    ];

    const res = summarizePagesLocally(pages, { maxSentences: 3 });
    expect(res.keyphrases.some((p) => p.includes('privacy policy'))).toBe(true);
    expect(res.facts.dates).toContain('2026-11-15');
    expect(res.facts.amounts.some((a) => a.includes('12,500'))).toBe(true);
    expect(res.facts.emails).toContain('security@example.org');
    expect(res.facts.links).toContain('https://example.org/docs');
    expect(res.actionItems.length).toBeGreaterThanOrEqual(1);
    expect(res.actionItems[0]?.page).toBe(1);
  });

  it('answers offline BM25 search queries with accurate page citations', () => {
    const pages = [
      {
        pageNumber: 1,
        text: 'Annual travel expenses covered hotel stays and airport shuttles for the engineering team.',
      },
      {
        pageNumber: 2,
        text: 'AES-256 encryption protects confidential PDF files with strong open and owner passwords.',
      },
      {
        pageNumber: 3,
        text: 'Graphic design assets include adaptive monochrome icons and light or dark launch splashes.',
      },
    ];

    const hits = searchDocumentLocally(pages, 'PDF password encryption', 2);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.page).toBe(2);
    expect(hits[0]?.text).toContain('AES-256');
  });

  it('keeps summarizeTextLocally backwards-compatible', () => {
    const res = summarizeTextLocally(
      'Local processing protects sensitive records completely. Zero uploads occur at any point during conversion.',
      2,
    );
    expect(res.summarySentences.length).toBeGreaterThan(0);
    expect(res.wordCount).toBeGreaterThan(5);
    expect(res.keywords.length).toBeGreaterThan(0);
  });
});

describe('Hardware eligibility gate for local models', () => {
  it('marks capable 16 GB desktop as eligible for both models using q8 WASM', () => {
    const m248 = evaluateModelEligibility('lamini-248m', makeSnapshot());
    const m783 = evaluateModelEligibility('lamini-783m', makeSnapshot());
    expect(m248.tier).toBe('eligible');
    expect(m248.selectedDtype).toBe('q8');
    expect(m248.recommendedBackend).toBe('wasm');
    expect(m783.tier).toBe('eligible');
    expect(m783.canOverride).toBe(false);
  });

  it('hard-blocks low-RAM mobile devices and disables override completely', () => {
    const lowPhone = makeSnapshot({
      totalRamGb: 3.7,
      availableRamMb: 750,
      isLowRamDevice: true,
      isMobile: true,
      isNativeAndroid: true,
      hasWebGpu: false,
      webGpuMaxBufferMb: null,
    });
    for (const modelId of ['lamini-248m', 'lamini-783m'] as const) {
      const report = evaluateModelEligibility(modelId, lowPhone);
      expect(report.tier).toBe('blocked');
      expect(report.canDownload).toBe(false);
      expect(report.canRun).toBe(false);
      expect(report.canOverride).toBe(false);
    }
  });

  it('marks 4 GB laptop as marginal (user may override) for 248M but hard-blocks 783M Pro', () => {
    const budgetLaptop = makeSnapshot({
      totalRamGb: 4,
      cpuCores: 4,
    });
    const m248 = evaluateModelEligibility('lamini-248m', budgetLaptop);
    const m783 = evaluateModelEligibility('lamini-783m', budgetLaptop);
    expect(m248.tier).toBe('marginal');
    expect(m248.canDownload).toBe(true);
    expect(m248.canOverride).toBe(true);

    expect(m783.tier).toBe('blocked');
    expect(m783.canOverride).toBe(false);
    expect(m783.canRun).toBe(false);
  });

  it('hard-blocks mobile devices for 783M Pro while allowing 6 GB+ phone for 248M', () => {
    const phone6Gb = makeSnapshot({
      totalRamGb: 5.6,
      availableRamMb: 2100,
      isMobile: true,
      isNativeAndroid: true,
      cpuCores: 8,
    });
    expect(evaluateModelEligibility('lamini-248m', phone6Gb).tier).toBe('eligible');
    const m783 = evaluateModelEligibility('lamini-783m', phone6Gb);
    expect(m783.tier).toBe('blocked');
    expect(m783.canOverride).toBe(false);
  });

  it('hard-blocks any model when free storage is insufficient', () => {
    const fullDisk = makeSnapshot({ storageAvailableMb: 400 });
    const report = evaluateModelEligibility('lamini-248m', fullDisk);
    expect(report.tier).toBe('blocked');
    expect(report.canDownload).toBe(false);
    expect(report.canOverride).toBe(false);
  });
});
