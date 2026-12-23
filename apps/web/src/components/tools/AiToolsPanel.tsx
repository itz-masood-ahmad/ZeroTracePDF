import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckSquare,
  Copy,
  Download,
  FileText,
  HardDrive,
  ListChecks,
  Loader2,
  ScanLine,
  Search,
  Share2,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  parseSinglePageSelection,
  type LocalDocumentAnalysis,
  type LocalPageInput,
  type LocalSearchHit,
} from '@zerotracepdf/pdf-core';
import {
  deleteLocalModel,
  detectDeviceCapabilities,
  downloadLocalModel,
  getLocalModelStatus,
  LOCAL_MODEL_APPROX_MB,
  LOCAL_MODEL_LABEL,
  runLocalModelSummary,
  type DeviceCapabilityReport,
  type LocalModelStatus,
} from '../../lib/local-model-runner.js';
import {
  fileToPdfInput,
  runPdfWorkerTask,
  shareOutputFile,
  triggerLocalDownload,
} from '../../lib/pdf-client.js';
import { extractPdfStructuredContent } from '../../lib/pdf-render.js';
import { ActionFooter } from './ActionFooter.js';
import type { ToolPanelProps } from './SecurityToolPanels.js';

interface BuiltInSummarizerInstance {
  summarize(text: string): Promise<string>;
  destroy?(): void;
}

interface BuiltInSummarizerApi {
  availability?: (opts?: {
    type?: string;
    length?: string;
    format?: string;
    outputLanguage?: string;
  }) => Promise<string>;
  create(opts?: {
    type?: string;
    length?: string;
    format?: string;
    outputLanguage?: string;
  }): Promise<BuiltInSummarizerInstance>;
}

type SummaryMode = 'key-points' | 'tldr' | 'executive' | 'headline';
type LengthPreset = 'short' | 'medium' | 'long';
type EnginePreference = 'auto' | 'local-extractive' | 'browser-builtin' | 'downloaded-model';
type TabId = 'summary' | 'terms' | 'facts' | 'actions' | 'ask' | 'models';

function renderInlineBold(line: string) {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={idx} className="font-semibold text-slate-900 dark:text-slate-100">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={idx}>{part}</span>
    ),
  );
}

function FormattedSummary({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="pt-1 text-sm font-bold text-slate-900 dark:text-white">
              {line.slice(4)}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="pt-1 text-base font-bold text-slate-900 dark:text-white">
              {line.slice(3)}
            </h3>
          );
        }
        if (/^[-*•]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
              <p className="flex-1">{renderInlineBold(line.replace(/^[-*•]\s+/, ''))}</p>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
}

function chunkTextForSummarizer(text: string, maxChars = 9000): string[] {
  const paragraphs = text.split(/\n{2,}/).filter((p) => p.trim());
  const chunks: string[] = [];
  let buf = '';
  for (const para of paragraphs) {
    if ((buf + '\n\n' + para).length > maxChars && buf) {
      chunks.push(buf);
      buf = para;
    } else if (para.length > maxChars) {
      if (buf) {
        chunks.push(buf);
        buf = '';
      }
      for (let i = 0; i < para.length; i += maxChars) {
        chunks.push(para.slice(i, i + maxChars));
      }
    } else {
      buf = buf ? `${buf}\n\n${para}` : para;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export function AiToolsPanel({ files }: ToolPanelProps) {
  const [activeTab, setActiveTab] = useState<TabId>('summary');
  const [mode, setMode] = useState<SummaryMode>('key-points');
  const [lengthPreset, setLengthPreset] = useState<LengthPreset>('medium');
  const [sentenceCount, setSentenceCount] = useState(5);
  const [pageRangeInput, setPageRangeInput] = useState('');
  const [enginePreference, setEnginePreference] = useState<EnginePreference>('auto');

  const [analysis, setAnalysis] = useState<LocalDocumentAnalysis | null>(null);
  const [pagesCache, setPagesCache] = useState<LocalPageInput[]>([]);
  const [renderedMarkdown, setRenderedMarkdown] = useState('');
  const [engineUsed, setEngineUsed] = useState('');
  const [looksScanned, setLooksScanned] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [searchHits, setSearchHits] = useState<LocalSearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [builtInAvailability, setBuiltInAvailability] = useState<string>(() => {
    if (typeof window === 'undefined') return 'unavailable';
    const maybeWin = window as unknown as { Summarizer?: BuiltInSummarizerApi };
    if (!maybeWin.Summarizer) return 'unavailable';
    return maybeWin.Summarizer.availability ? 'checking' : 'available';
  });
  const [deviceCaps, setDeviceCaps] = useState<DeviceCapabilityReport | null>(null);
  const [modelStatus, setModelStatus] = useState<LocalModelStatus | null>(null);
  const [downloadingModel, setDownloadingModel] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadStatus, setDownloadStatus] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const maybeWin = window as unknown as { Summarizer?: BuiltInSummarizerApi };
    if (maybeWin.Summarizer?.availability) {
      void maybeWin.Summarizer.availability({
        type: 'key-points',
        format: 'markdown',
        outputLanguage: 'en',
      })
        .then((res) => setBuiltInAvailability(res))
        .catch(() => setBuiltInAvailability('available'));
    }

    void detectDeviceCapabilities().then(setDeviceCaps);
    void getLocalModelStatus().then(setModelStatus);
  }, []);

  const syncLengthPreset = (preset: LengthPreset) => {
    setLengthPreset(preset);
    if (preset === 'short') setSentenceCount(3);
    else if (preset === 'medium') setSentenceCount(5);
    else setSentenceCount(10);
  };

  const handleSummarize = async () => {
    if (!files[0]) return;
    setError(null);
    setNotice(null);
    setLooksScanned(false);
    setAnalysis(null);
    setRenderedMarkdown('');
    setSearchHits(null);
    setBusy(true);
    setProgress(5);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const input = await fileToPdfInput(files[0]);
      const extracted = await extractPdfStructuredContent(input.bytes, (p, m) => {
        setProgress(Math.round(p * 0.45));
        setStatusMessage(m);
      });

      let selectedPages: LocalPageInput[] = extracted.map((p) => ({
        pageNumber: p.pageNumber,
        text: p.fullText,
      }));

      if (pageRangeInput.trim()) {
        const indices = parseSinglePageSelection(pageRangeInput, extracted.length);
        selectedPages = indices.map((idx) => ({
          pageNumber: extracted[idx]!.pageNumber,
          text: extracted[idx]!.fullText,
        }));
      }

      setPagesCache(selectedPages);

      const fullText = selectedPages
        .map((p) => p.text)
        .join('\n\n')
        .trim();
      if (fullText.length < 40) {
        setLooksScanned(true);
        setProgress(100);
        setStatusMessage('');
        setError(
          'Very little selectable text was found. This looks like a scanned PDF — run Local OCR first.',
        );
        return;
      }

      setStatusMessage('Analyzing structure, keyphrases, and facts locally...');
      setProgress(55);
      const localRes = await runPdfWorkerTask((api) =>
        api.summarizePagesLocally(selectedPages, { maxSentences: sentenceCount, mode }),
      );
      setAnalysis(localRes);

      const wantsDownloaded =
        enginePreference === 'downloaded-model' && Boolean(modelStatus?.downloaded);
      const maybeWin = window as unknown as { Summarizer?: BuiltInSummarizerApi };
      const builtInUsable =
        Boolean(maybeWin.Summarizer) &&
        builtInAvailability !== 'unavailable' &&
        (enginePreference === 'auto' || enginePreference === 'browser-builtin');

      if (wantsDownloaded) {
        const modelSummary = await runLocalModelSummary(
          fullText,
          lengthPreset,
          (evt) => {
            setStatusMessage(evt.status);
            setProgress(55 + Math.round(evt.progress * 0.45));
          },
          controller.signal,
        );
        if (modelSummary) {
          setRenderedMarkdown(modelSummary);
          setEngineUsed(`${LOCAL_MODEL_LABEL} (Cached On-Device)`);
          setActiveTab('summary');
          setProgress(100);
          return;
        }
      }

      if (builtInUsable && maybeWin.Summarizer && fullText.length > 80) {
        try {
          setStatusMessage('Running built-in on-device summarizer...');
          const apiType = mode === 'executive' ? 'key-points' : mode;
          const instance = await maybeWin.Summarizer.create({
            type: apiType,
            length: lengthPreset,
            format: 'markdown',
            outputLanguage: 'en',
          });
          try {
            const chunks = chunkTextForSummarizer(fullText, 9000);
            if (chunks.length === 1) {
              const out = await instance.summarize(chunks[0]!);
              setRenderedMarkdown(out);
            } else {
              const partials: string[] = [];
              for (let i = 0; i < chunks.length; i++) {
                setStatusMessage(`Summarizing chunk ${i + 1} of ${chunks.length} on-device...`);
                setProgress(55 + Math.round(((i + 1) / (chunks.length + 1)) * 40));
                partials.push(await instance.summarize(chunks[i]!));
              }
              setStatusMessage('Synthesizing full-document summary...');
              setRenderedMarkdown(await instance.summarize(partials.join('\n\n').slice(0, 12000)));
            }
          } finally {
            instance.destroy?.();
          }
          setEngineUsed('Built-in Browser Summarizer (On-Device)');
          setActiveTab('summary');
          setProgress(100);
          return;
        } catch {
          // Fall back cleanly to instant offline extractive engine.
        }
      }

      const formatted =
        mode === 'headline'
          ? `### ${localRes.headline}`
          : mode === 'tldr'
            ? localRes.tldr
            : localRes.summaryPoints.map((pt) => `- ${pt.text} *(p. ${pt.page})*`).join('\n');

      setRenderedMarkdown(formatted);
      setEngineUsed('Instant Offline Engine (TF-IDF + TextRank + MMR • 0 MB)');
      setActiveTab('summary');
      setProgress(100);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to summarize PDF.');
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const handleAsk = async () => {
    if (!question.trim() || pagesCache.length === 0) return;
    setSearching(true);
    try {
      const hits = await runPdfWorkerTask((api) =>
        api.searchDocumentLocally(pagesCache, question.trim(), 5),
      );
      setSearchHits(hits);
    } finally {
      setSearching(false);
    }
  };

  const buildExportMarkdown = () => {
    const title = files[0]?.name || 'document.pdf';
    const lines = [
      `# Summary: ${title}`,
      '',
      `- **Engine:** ${engineUsed}`,
      analysis
        ? `- **Stats:** ${analysis.wordCount} words • ~${analysis.estimatedReadMinutes} min read • ${analysis.pageCount} pages`
        : '',
      '',
      '## Summary',
      '',
      renderedMarkdown,
      '',
    ];
    if (analysis?.keyphrases.length) {
      lines.push('## Key Phrases', '', analysis.keyphrases.map((p) => `- ${p}`).join('\n'), '');
    }
    if (analysis?.keywords.length) {
      lines.push('## Keywords', '', analysis.keywords.map((k) => `\`${k}\``).join(' '), '');
    }
    if (analysis?.actionItems.length) {
      lines.push(
        '## Action Items',
        '',
        analysis.actionItems.map((a) => `- ${a.text} *(p. ${a.page})*`).join('\n'),
        '',
      );
    }
    return lines.filter((l) => l !== undefined).join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildExportMarkdown());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setNotice('Clipboard unavailable in this browser.');
    }
  };

  const handleShare = async () => {
    const md = buildExportMarkdown();
    const res = await shareOutputFile({
      name: `${files[0]?.name.replace(/\.pdf$/i, '') || 'summary'}.md`,
      bytes: new TextEncoder().encode(md),
      mimeType: 'text/markdown',
    });
    if (res === 'unsupported') {
      setNotice('Direct sharing is not supported here — use Copy or Export .md instead.');
    }
  };

  const handleDownloadModel = async () => {
    setError(null);
    setDownloadingModel(true);
    setDownloadProgress(0);
    setDownloadStatus('Starting download...');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await downloadLocalModel((evt) => {
        setDownloadStatus(evt.status);
        setDownloadProgress(evt.progress);
      }, controller.signal);
      setModelStatus(await getLocalModelStatus());
      setEnginePreference('downloaded-model');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Model download failed.');
    } finally {
      abortRef.current = null;
      setDownloadingModel(false);
    }
  };

  const handleDeleteModel = async () => {
    await deleteLocalModel();
    setModelStatus(await getLocalModelStatus());
    if (enginePreference === 'downloaded-model') {
      setEnginePreference('auto');
    }
    setNotice('Cached model deleted and local storage freed.');
  };

  const factsCount = analysis
    ? analysis.facts.dates.length +
      analysis.facts.amounts.length +
      analysis.facts.emails.length +
      analysis.facts.links.length
    : 0;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-rose-500" />
            <h2 className="text-sm font-semibold">Local Summary, Facts &amp; Offline Q&amp;A</h2>
          </div>
          <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            0 MB Default • Private On-Device
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Mode</span>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as SummaryMode)}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="key-points">Key Points</option>
              <option value="tldr">TL;DR Brief</option>
              <option value="executive">Executive Summary</option>
              <option value="headline">Single Headline</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Length</span>
            <select
              value={lengthPreset}
              onChange={(e) => syncLengthPreset(e.target.value as LengthPreset)}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="short">Short</option>
              <option value="medium">Medium</option>
              <option value="long">Long</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              Key Points (2–15)
            </span>
            <input
              type="number"
              min={2}
              max={15}
              value={sentenceCount}
              onChange={(e) =>
                setSentenceCount(Math.max(2, Math.min(15, Number(e.target.value) || 5)))
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              Page Range (optional)
            </span>
            <input
              type="text"
              placeholder="All (e.g. 1-5)"
              value={pageRangeInput}
              onChange={(e) => setPageRangeInput(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
        </div>

        <div className="no-scrollbar mt-4 flex gap-1.5 overflow-x-auto border-b border-slate-200 pb-2 dark:border-slate-800">
          {(
            [
              ['summary', 'Summary', Sparkles],
              ['terms', 'Key Terms', Tag],
              ['facts', `Dates & Amounts${factsCount ? ` (${factsCount})` : ''}`, CalendarClock],
              [
                'actions',
                `Action Items${analysis?.actionItems.length ? ` (${analysis.actionItems.length})` : ''}`,
                CheckSquare,
              ],
              ['ask', 'Ask PDF', Search],
              ['models', 'Models', HardDrive],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeTab === id
                  ? 'bg-slate-900 text-white dark:bg-rose-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {notice && (
          <p
            role="status"
            className="mt-3 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-800 dark:text-sky-200"
          >
            {notice}
          </p>
        )}

        {looksScanned && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-50/70 p-3.5 text-xs dark:bg-amber-950/25">
            <span className="flex items-center gap-2 font-medium text-amber-900 dark:text-amber-200">
              <ScanLine className="h-4 w-4 shrink-0" />
              Scanned PDF detected. Run local OCR first to make text searchable and summarizable.
            </span>
            <Link
              to="/tools/ocr-pdf"
              className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
            >
              Open OCR Tool
            </Link>
          </div>
        )}

        {activeTab === 'summary' && renderedMarkdown && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {engineUsed}
                {analysis
                  ? ` • ${analysis.wordCount} words • ~${analysis.estimatedReadMinutes} min read`
                  : ''}
                {analysis && analysis.strippedBoilerplateLines > 0
                  ? ` • ${analysis.strippedBoilerplateLines} boilerplate lines stripped`
                  : ''}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerLocalDownload({
                      name: `${files[0]?.name.replace(/\.pdf$/i, '') || 'summary'}.md`,
                      bytes: new TextEncoder().encode(buildExportMarkdown()),
                      mimeType: 'text/markdown',
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Export .md
                </button>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
              <FormattedSummary text={renderedMarkdown} />
            </div>
          </div>
        )}

        {activeTab === 'summary' && !renderedMarkdown && !looksScanned && (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Click <strong>Analyze &amp; Summarize PDF</strong> below to generate key points,
            phrases, facts, and enable offline Q&amp;A across all pages.
          </p>
        )}

        {activeTab === 'terms' && (
          <div className="mt-4 space-y-4">
            {!analysis ? (
              <p className="text-xs text-slate-500">Run Analyze &amp; Summarize PDF first.</p>
            ) : (
              <>
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Key Phrases
                  </h3>
                  {analysis.keyphrases.length === 0 ? (
                    <p className="text-xs text-slate-500">No repeated multi-word phrases found.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {analysis.keyphrases.map((phrase) => (
                        <span
                          key={phrase}
                          className="rounded-full border border-rose-500/25 bg-rose-500/10 px-3 py-1 text-xs font-medium text-rose-700 dark:text-rose-300"
                        >
                          {phrase}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Top Keywords
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.keywords.map((kw) => (
                      <span
                        key={kw}
                        className="rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:text-indigo-300"
                      >
                        #{kw}
                      </span>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === 'facts' && (
          <div className="mt-4">
            {!analysis ? (
              <p className="text-xs text-slate-500">Run Analyze &amp; Summarize PDF first.</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(
                  [
                    ['Dates', analysis.facts.dates],
                    ['Amounts & Percentages', analysis.facts.amounts],
                    ['Emails', analysis.facts.emails],
                    ['Links', analysis.facts.links],
                  ] as const
                ).map(([label, items]) => (
                  <div
                    key={label}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <h3 className="mb-1.5 text-xs font-semibold">{label}</h3>
                    {items.length === 0 ? (
                      <p className="text-[11px] text-slate-500">None detected</p>
                    ) : (
                      <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                        {items.map((val) => (
                          <li key={val} className="break-all">
                            {val}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'actions' && (
          <div className="mt-4 space-y-2">
            {!analysis ? (
              <p className="text-xs text-slate-500">Run Analyze &amp; Summarize PDF first.</p>
            ) : analysis.actionItems.length === 0 ? (
              <p className="text-xs text-slate-500">
                No deadline or action-item sentences detected.
              </p>
            ) : (
              analysis.actionItems.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                >
                  <ListChecks className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                  <p className="flex-1 leading-relaxed">{item.text}</p>
                  <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold dark:bg-slate-800">
                    p. {item.page}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'ask' && (
          <div className="mt-4 space-y-3">
            {pagesCache.length === 0 ? (
              <p className="text-xs text-slate-500">
                Run Analyze &amp; Summarize PDF first to index paragraphs locally for instant BM25
                search.
              </p>
            ) : (
              <>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleAsk();
                    }}
                    placeholder="Ask or search (e.g., deadline, refund policy, AES-256)..."
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    disabled={searching || !question.trim()}
                    onClick={() => void handleAsk()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-rose-600"
                  >
                    {searching ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                    Find Passages
                  </button>
                </div>

                {searchHits && searchHits.length === 0 && (
                  <p className="text-xs text-slate-500">No matching passages found.</p>
                )}

                {searchHits && searchHits.length > 0 && (
                  <div className="space-y-2">
                    {searchHits.map((hit, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-500">
                          <span>Page {hit.page}</span>
                          <span>Score {hit.score}</span>
                        </div>
                        <p className="leading-relaxed text-slate-700 dark:text-slate-200">
                          {hit.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === 'models' && (
          <div className="mt-4 space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Document text never leaves your device. Optional model downloads fetch read-only
              weights strictly when you tap Download, and stay completely unloaded by default.
            </p>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {(
                [
                  [
                    'auto',
                    'Auto (Recommended)',
                    'Uses built-in summarizer if ready, else instant 0 MB local engine.',
                  ],
                  [
                    'local-extractive',
                    'Instant Offline (0 MB)',
                    'Fastest on older devices. TF-IDF + TextRank + MMR.',
                  ],
                  [
                    'browser-builtin',
                    `Built-In (${builtInAvailability})`,
                    'Uses browser on-device summarizer when supported.',
                  ],
                ] as const
              ).map(([value, title, desc]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setEnginePreference(value)}
                  className={`rounded-xl border p-3 text-left text-xs transition ${
                    enginePreference === value
                      ? 'border-sky-500 bg-sky-500/10'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950'
                  }`}
                >
                  <div className="font-semibold">{title}</div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{desc}</p>
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xs font-bold">{LOCAL_MODEL_LABEL}</h3>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold dark:bg-slate-800">
                      Optional • ~{LOCAL_MODEL_APPROX_MB} MB
                    </span>
                    {modelStatus?.downloaded && (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Cached Offline
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Backend:{' '}
                    <strong>{deviceCaps?.recommendedBackend.toUpperCase() ?? 'WASM'}</strong>
                    {deviceCaps?.deviceMemoryGb ? ` • RAM: ${deviceCaps.deviceMemoryGb} GB` : ''}
                    {deviceCaps?.cpuCores ? ` • ${deviceCaps.cpuCores} CPU threads` : ''}
                    {deviceCaps?.storageAvailableMb !== null &&
                    deviceCaps?.storageAvailableMb !== undefined
                      ? ` • Free storage: ${deviceCaps.storageAvailableMb} MB`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {modelStatus?.downloaded ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setEnginePreference('downloaded-model')}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          enginePreference === 'downloaded-model'
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'
                        }`}
                      >
                        {enginePreference === 'downloaded-model' ? 'Selected' : 'Use Model'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteModel()}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete Cache
                      </button>
                    </>
                  ) : downloadingModel ? (
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
                    >
                      <X className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleDownloadModel()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Model
                    </button>
                  )}
                </div>
              </div>

              {deviceCaps?.lowMemoryWarning && !modelStatus?.downloaded && (
                <p className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Low RAM or storage detected — the Instant Offline (0 MB) engine is strongly
                  recommended on this device.
                </p>
              )}

              {downloadingModel && (
                <div className="mt-3 space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span>{downloadStatus}</span>
                    <span>{downloadProgress}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-sky-600 transition-all"
                      style={{ width: `${Math.max(4, downloadProgress)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel="Analyze & Summarize PDF"
        onRun={handleSummarize}
      />
    </div>
  );
}
