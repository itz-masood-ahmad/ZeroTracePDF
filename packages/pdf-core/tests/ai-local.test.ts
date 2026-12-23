import { describe, expect, it } from 'vitest';
import {
  searchDocumentLocally,
  splitSentencesSafe,
  summarizePagesLocally,
  summarizeTextLocally,
} from '../src/tools/ai-local.js';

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
