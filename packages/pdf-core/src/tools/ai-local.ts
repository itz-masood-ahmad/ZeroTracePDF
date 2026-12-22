const STOP_WORDS = new Set([
  'the',
  'is',
  'at',
  'which',
  'on',
  'a',
  'an',
  'and',
  'or',
  'but',
  'in',
  'with',
  'to',
  'for',
  'of',
  'as',
  'by',
  'from',
  'that',
  'this',
  'it',
  'be',
  'are',
  'was',
  'were',
  'been',
  'have',
  'has',
  'had',
  'do',
  'does',
  'did',
  'will',
  'would',
  'can',
  'could',
  'should',
  'not',
  'no',
]);

export interface LocalSummaryResult {
  summarySentences: string[];
  keywords: string[];
  wordCount: number;
  estimatedReadMinutes: number;
}

/**
 * Summarizes document text 100% locally offline using TF-style sentence scoring
 * without requiring network calls, API keys, or multi-GB model downloads.
 */
export function summarizeTextLocally(rawText: string, maxSentences = 5): LocalSummaryResult {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  const words = cleaned.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  const wordCount = words.length;
  const estimatedReadMinutes = Math.max(1, Math.ceil(wordCount / 220));

  if (!cleaned) {
    return {
      summarySentences: [],
      keywords: [],
      wordCount: 0,
      estimatedReadMinutes: 1,
    };
  }

  const freq = new Map<string, number>();
  for (const w of words) {
    if (!STOP_WORDS.has(w)) {
      freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }

  const keywords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([word]) => word);

  const rawSentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);

  if (rawSentences.length <= maxSentences) {
    return {
      summarySentences: rawSentences.length > 0 ? rawSentences : [cleaned.slice(0, 400)],
      keywords,
      wordCount,
      estimatedReadMinutes,
    };
  }

  const scored = rawSentences.map((sentence, index) => {
    const tokens = sentence.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
    let score = 0;
    for (const tok of tokens) {
      score += freq.get(tok) ?? 0;
    }
    const normalizedScore = score / Math.max(4, Math.sqrt(tokens.length));
    // Slight bias for early introductory sentences
    const positionBoost = index < 2 ? 1.15 : 1;
    return { sentence, index, score: normalizedScore * positionBoost };
  });

  const top = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .sort((a, b) => a.index - b.index)
    .map((item) => item.sentence);

  return {
    summarySentences: top,
    keywords,
    wordCount,
    estimatedReadMinutes,
  };
}
