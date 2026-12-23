import { useMemo, useRef, useState } from 'react';
import { Camera, FileCode2, FileSpreadsheet } from 'lucide-react';
import {
  sanitizeHtmlForStaticRender,
  type OfficeToPdfOptions,
  type PdfOutputFile,
  type PdfToPdfaOptions,
} from '@zerotracepdf/pdf-core';
import {
  isNativeAndroidApp,
  runNativeDocumentScanner,
  runNativeUrlToPdf,
} from '../../lib/android-bridge.js';
import { fileToPdfInput, runPdfWorkerTask } from '../../lib/pdf-client.js';
import {
  applyScanFilterToImageFile,
  extractPdfStructuredContent,
  renderPdfPagesToImages,
} from '../../lib/pdf-render.js';
import { ActionFooter } from './ActionFooter.js';
import type { ToolPanelProps } from './SecurityToolPanels.js';

export function PdfToOfficeAndMdPanel({
  mode,
  files,
  onComplete,
}: ToolPanelProps & { mode: 'markdown' | 'office' }) {
  const [targetFormat, setTargetFormat] = useState<
    'docx' | 'xlsx' | 'pptx-editable' | 'pptx-visual'
  >('docx');
  const [markdownPreview, setMarkdownPreview] = useState('');

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleConvert = async () => {
    if (!files[0]) return;
    setError(null);
    setMarkdownPreview('');
    setBusy(true);

    try {
      const input = await fileToPdfInput(files[0]);
      const pages = await extractPdfStructuredContent(input.bytes, (p, m) => {
        setProgress(p);
        setStatusMessage(m);
      });

      let out: PdfOutputFile;
      if (mode === 'markdown') {
        out = await runPdfWorkerTask((api) => api.convertPdfContentToMarkdown(pages, input.name));
        setMarkdownPreview(new TextDecoder().decode(out.bytes));
      } else if (targetFormat === 'docx') {
        out = await runPdfWorkerTask((api, wrapProgress) =>
          api.convertPdfContentToDocx(
            pages,
            input.name,
            wrapProgress((p, m) => {
              setProgress(50 + Math.round(p * 0.5));
              setStatusMessage(m);
            }),
          ),
        );
      } else if (targetFormat === 'xlsx') {
        out = await runPdfWorkerTask((api, wrapProgress) =>
          api.convertPdfContentToXlsx(
            pages,
            input.name,
            wrapProgress((p, m) => {
              setProgress(50 + Math.round(p * 0.5));
              setStatusMessage(m);
            }),
          ),
        );
      } else {
        const visualMode = targetFormat === 'pptx-visual' ? 'visual' : 'editable';
        let slideImgs: PdfOutputFile[] = [];
        if (visualMode === 'visual') {
          slideImgs = await renderPdfPagesToImages(
            input.bytes,
            input.name,
            'image/jpeg',
            0.85,
            1.5,
          );
        }
        const slides = pages.map((page, idx) => {
          let imageDataUrl: string | undefined;
          if (visualMode === 'visual' && slideImgs[idx]) {
            const b64 = btoa(
              Array.from(slideImgs[idx]!.bytes)
                .map((b) => String.fromCharCode(b))
                .join(''),
            );
            imageDataUrl = `data:image/jpeg;base64,${b64}`;
          }
          return {
            pageNumber: page.pageNumber,
            textLines: page.lines.map((l) => l.text),
            imageDataUrl,
          };
        });
        out = await runPdfWorkerTask((api, wrapProgress) =>
          api.convertPdfToPptx(
            slides,
            visualMode,
            input.name,
            wrapProgress((p, m) => {
              setProgress(50 + Math.round(p * 0.5));
              setStatusMessage(m);
            }),
          ),
        );
      }

      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {mode === 'office' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-sky-600" />
            <h2 className="text-sm font-semibold">Output Format</h2>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {[
              {
                id: 'docx',
                label: 'Word Document (.docx)',
                desc: 'Headings & paragraphs reconstructed',
              },
              {
                id: 'xlsx',
                label: 'Excel Workbook (.xlsx)',
                desc: 'Coordinate-clustered rows & columns',
              },
              {
                id: 'pptx-editable',
                label: 'PowerPoint (.pptx) — Editable Text',
                desc: 'Editable text slides',
              },
              {
                id: 'pptx-visual',
                label: 'PowerPoint (.pptx) — Visual Layout',
                desc: 'Crisp rendered slide images',
              },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTargetFormat(opt.id as typeof targetFormat)}
                className={`rounded-xl border p-3 text-left transition ${
                  targetFormat === opt.id
                    ? 'border-rose-500 bg-rose-500/5 ring-1 ring-rose-500/30'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <p className="text-xs font-semibold">{opt.label}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {markdownPreview && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-2 text-xs font-semibold">Markdown Preview</h3>
          <pre className="max-h-64 overflow-auto rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-950">
            {markdownPreview}
          </pre>
        </div>
      )}

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel={mode === 'markdown' ? 'Convert PDF to Markdown' : 'Convert PDF'}
        onRun={handleConvert}
      />
    </div>
  );
}

export function OfficeToPdfPanel({ files, onComplete }: ToolPanelProps) {
  const [pageSize, setPageSize] = useState<OfficeToPdfOptions['pageSize']>('a4');
  const [marginPt, setMarginPt] = useState(40);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleConvert = async () => {
    if (files.length === 0) return;
    setError(null);
    setBusy(true);

    try {
      const inputs = await Promise.all(files.map(fileToPdfInput));
      const outputs = await runPdfWorkerTask(async (api, wrapProgress) => {
        const res: PdfOutputFile[] = [];
        for (let i = 0; i < inputs.length; i++) {
          const input = inputs[i]!;
          const lower = input.name.toLowerCase();
          const prog = wrapProgress((p, m) => {
            setProgress(Math.round(((i + p / 100) / inputs.length) * 100));
            setStatusMessage(m);
          });

          if (lower.endsWith('.docx')) {
            res.push(await api.convertDocxToPdf(input, { pageSize, marginPt }, prog));
          } else if (lower.endsWith('.xlsx')) {
            res.push(await api.convertXlsxToPdf(input, { pageSize, marginPt }, prog));
          } else if (lower.endsWith('.pptx')) {
            res.push(await api.convertPptxToPdf(input, prog));
          } else {
            throw new Error(
              `Unsupported Office extension for "${input.name}". Use .docx, .xlsx, or .pptx.`,
            );
          }
        }
        return res;
      });
      onComplete(outputs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Office conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label className="mb-1 block text-xs font-medium">Page Size (DOCX / XLSX)</label>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(e.target.value as 'a4' | 'letter')}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="a4">A4</option>
            <option value="letter">US Letter</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Margins ({marginPt}pt)</label>
          <input
            type="number"
            min={20}
            max={96}
            value={marginPt}
            onChange={(e) => setMarginPt(Math.max(20, Number(e.target.value) || 40))}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel={`Convert ${files.length || ''} Office File${files.length > 1 ? 's' : ''} to PDF`}
        onRun={handleConvert}
      />
    </div>
  );
}

export function HtmlToPdfPanel({ files, onComplete }: ToolPanelProps) {
  const [rawHtml, setRawHtml] = useState(
    '<h1>ZeroTracePDF HTML Export</h1>\n<p>Sanitized HTML rendered cleanly to PDF with zero scripts allowed.</p>\n<ul><li>Zero Server Uploads</li><li>XSS-Safe Sanitizer</li></ul>',
  );
  const [liveUrl, setLiveUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onAndroid = isNativeAndroidApp();
  const sanitizedPreview = useMemo(() => sanitizeHtmlForStaticRender(rawHtml), [rawHtml]);

  const handleConvert = async () => {
    setError(null);
    setBusy(true);
    try {
      const htmlSource = files[0] ? await files[0].text() : rawHtml;
      const out = await runPdfWorkerTask((api, wrapProgress) =>
        api.convertHtmlToPdf(
          htmlSource,
          files[0]?.name ?? 'document.html',
          { pageSize: 'a4', marginPt: 40 },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'HTML conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {onAndroid && (
        <div className="rounded-2xl border border-sky-500/30 bg-sky-50/70 p-4 dark:bg-sky-950/20">
          <p className="mb-2 text-xs font-semibold">Android Native Live URL to PDF</p>
          <div className="flex gap-2">
            <input
              type="url"
              value={liveUrl}
              onChange={(e) => setLiveUrl(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={() => void runNativeUrlToPdf(liveUrl)}
              className="rounded-xl bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white"
            >
              Print URL
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 lg:grid-cols-2 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <FileCode2 className="h-4 w-4 text-amber-600" />
            <label className="text-xs font-semibold">
              {files[0] ? `Using uploaded file: ${files[0].name}` : 'Paste HTML Content'}
            </label>
          </div>
          <textarea
            rows={8}
            disabled={Boolean(files[0])}
            value={rawHtml}
            onChange={(e) => setRawHtml(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold">Sandboxed Preview (Scripts Stripped)</p>
          <iframe
            title="Sanitized HTML preview"
            sandbox=""
            srcDoc={sanitizedPreview}
            className="h-48 w-full rounded-xl border border-slate-200 bg-white dark:border-slate-800"
          />
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={!files[0] && !rawHtml.trim()}
        actionLabel="Convert HTML to PDF"
        onRun={handleConvert}
      />
    </div>
  );
}

export function PdfToPdfaPanel({ files, onComplete }: ToolPanelProps) {
  const [conformance, setConformance] = useState<PdfToPdfaOptions['conformance']>('2b');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleRun = async () => {
    if (!files[0]) return;
    setError(null);
    setBusy(true);
    try {
      const input = await fileToPdfInput(files[0]);
      const out = await runPdfWorkerTask((api, wrapProgress) =>
        api.convertPdfToPdfa(
          input,
          { conformance, title: title || undefined, author: author || undefined },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF/A conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label className="mb-1 block text-xs font-medium">PDF/A Profile</label>
          <select
            value={conformance}
            onChange={(e) => setConformance(e.target.value as '1b' | '2b')}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="2b">PDF/A-2b (ISO 19005-2)</option>
            <option value="1b">PDF/A-1b (ISO 19005-1)</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Archive Title (Optional)</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Author (Optional)</label>
          <input
            type="text"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={files.length === 0}
        actionLabel="Convert to PDF/A"
        onRun={handleRun}
      />
    </div>
  );
}

export function ScanToPdfPanel({ files, onComplete }: ToolPanelProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [capturedFiles, setCapturedFiles] = useState<File[]>([]);
  const [filterMode, setFilterMode] = useState<'original' | 'grayscale' | 'bw'>('bw');

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const allImages = [...files, ...capturedFiles];

  const startCamera = async () => {
    setError(null);
    if (isNativeAndroidApp()) {
      try {
        const scanned = await runNativeDocumentScanner();
        if (scanned && scanned.length > 0) {
          setCapturedFiles((prev) => [...prev, ...scanned]);
          return;
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Native scanner failed.');
      }
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setError('Camera access unavailable or denied. Upload document photos above instead.');
    }
  };

  const stopCamera = () => {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((t) => t.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  };

  const captureFrame = async () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
    if (blob) {
      setCapturedFiles((prev) => [
        ...prev,
        new File([blob], `camera-scan-${prev.length + 1}.jpg`, { type: 'image/jpeg' }),
      ]);
    }
  };

  const handleBuildPdf = async () => {
    if (allImages.length === 0) return;
    setError(null);
    setBusy(true);
    try {
      const processed = await Promise.all(
        allImages.map((f) => applyScanFilterToImageFile(f, filterMode)),
      );
      processed.forEach((p) => URL.revokeObjectURL(p.previewUrl));

      const out = await runPdfWorkerTask((api, wrapProgress) =>
        api.imagesToPdf(
          processed.map((p) => ({ name: p.name, bytes: p.bytes })),
          { pageSize: 'a4', orientation: 'auto', marginPt: 14 },
          wrapProgress((p, m) => {
            setProgress(p);
            setStatusMessage(m);
          }),
        ),
      );
      onComplete([out]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan to PDF failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-rose-600" />
            <h2 className="text-sm font-semibold">
              Scanner &amp; Document Enhancement ({allImages.length} pages ready)
            </h2>
          </div>

          <div className="flex gap-2">
            {!cameraActive ? (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white dark:bg-rose-600"
              >
                {isNativeAndroidApp() ? 'Launch ML Kit Scanner' : 'Open Camera'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void captureFrame()}
                  className="rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  Capture Page
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
                >
                  Close Camera
                </button>
              </>
            )}
          </div>
        </div>

        <video
          ref={videoRef}
          muted
          playsInline
          className={`mb-4 max-h-72 w-full rounded-xl bg-black object-contain ${cameraActive ? 'block' : 'hidden'}`}
        />

        <div className="flex flex-wrap gap-2 text-xs">
          {[
            { id: 'bw', label: 'Crisp B&W Scan' },
            { id: 'grayscale', label: 'High-Contrast Grayscale' },
            { id: 'original', label: 'Original Color' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id as typeof filterMode)}
              className={`rounded-lg px-3 py-1.5 font-medium ${
                filterMode === f.id
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <ActionFooter
        busy={busy}
        progress={progress}
        statusMessage={statusMessage}
        error={error}
        disabled={allImages.length === 0}
        actionLabel="Create Scanned PDF"
        onRun={handleBuildPdf}
      />
    </div>
  );
}
