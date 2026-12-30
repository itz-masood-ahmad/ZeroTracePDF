import {
  DEFAULT_LOCAL_MODEL_ID,
  LOCAL_MODEL_CATALOG,
  evaluateModelEligibility,
  getModelSpec,
  type DeviceHardwareSnapshot,
  type LocalDocumentAnalysis,
  type LocalModelId,
  type ModelDtype,
  type ModelEligibilityReport,
} from '@zerotracepdf/pdf-core';
import {
  deleteNativeLocalModel,
  getNativeDeviceHardwareInfo,
  isNativeAndroidApp,
} from './android-bridge.js';

export {
  DEFAULT_LOCAL_MODEL_ID,
  LOCAL_MODEL_CATALOG,
  evaluateModelEligibility,
  getModelSpec,
  type LocalModelId,
  type ModelEligibilityReport,
};

const MODEL_CACHE_PREFIX = 'transformers-cache';

export interface DeviceCapabilityReport extends DeviceHardwareSnapshot {
  hasWebGpu: boolean;
  deviceMemoryGb: number | null;
  recommendedBackend: 'wasm';
  lowMemoryWarning: boolean;
}

export interface LocalModelStatus {
  modelId: LocalModelId;
  downloaded: boolean;
  cachedBytes: number;
  backend: 'wasm';
  dtype: ModelDtype;
}

export interface LocalModelCatalogState {
  downloadedByModel: Record<LocalModelId, LocalModelStatus>;
  eligibilityByModel: Record<LocalModelId, ModelEligibilityReport>;
  activeDownloadedCount: number;
}

export interface ModelProgressEvent {
  status: string;
  progress: number;
  file?: string;
  loadedMb?: number;
  totalMb?: number;
}

type Text2TextPipelineFn = (
  prompt: string,
  options?: {
    max_new_tokens?: number;
    do_sample?: boolean;
    repetition_penalty?: number;
    no_repeat_ngram_size?: number;
  },
) => Promise<Array<{ generated_text: string }>>;

interface DisposablePipeline {
  dispose?(): Promise<void>;
}

const WASM_SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15,
  253, 98, 11,
]);

function checkWasmSimdSupport(): boolean {
  try {
    return typeof WebAssembly === 'object' && WebAssembly.validate(WASM_SIMD_PROBE);
  } catch {
    return false;
  }
}

/**
 * Inspects browser and native Android hardware capabilities without making any network calls.
 */
export async function detectDeviceCapabilities(): Promise<DeviceCapabilityReport> {
  const nav = navigator as Navigator & {
    gpu?: {
      requestAdapter?: () => Promise<{
        features?: { has(feature: string): boolean };
        limits?: { maxBufferSize?: number };
      } | null>;
    };
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };

  let hasWebGpu = false;
  let webGpuIsFallback = false;
  let hasShaderF16 = false;
  let webGpuMaxBufferMb: number | null = null;

  if (nav.gpu?.requestAdapter) {
    try {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) {
        const adapterMeta = adapter as unknown as {
          info?: { isFallbackAdapter?: boolean };
          isFallbackAdapter?: boolean;
        };
        hasWebGpu = true;
        webGpuIsFallback = Boolean(
          adapterMeta.info?.isFallbackAdapter ?? adapterMeta.isFallbackAdapter,
        );
        hasShaderF16 = Boolean(adapter.features?.has('shader-f16'));
        if (typeof adapter.limits?.maxBufferSize === 'number') {
          webGpuMaxBufferMb = Math.round(adapter.limits.maxBufferSize / (1024 * 1024));
        }
      }
    } catch {
      hasWebGpu = false;
    }
  }

  let totalRamGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  let availableRamMb: number | null = null;
  let isLowRamDevice = false;
  let lowMemoryNow = false;
  let cpuCores = navigator.hardwareConcurrency || 2;
  let storageAvailableMb: number | null = null;
  let storageUsedMb: number | null = null;

  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') {
        storageUsedMb = Math.round(est.usage / (1024 * 1024));
      }
      if (typeof est.quota === 'number' && typeof est.usage === 'number') {
        storageAvailableMb = Math.max(0, Math.round((est.quota - est.usage) / (1024 * 1024)));
      }
    } catch {
      // Storage estimate unavailable in private browsing.
    }
  }

  const nativeAndroid = isNativeAndroidApp();
  if (nativeAndroid) {
    const nativeInfo = await getNativeDeviceHardwareInfo();
    if (nativeInfo) {
      if (typeof nativeInfo.totalMemoryMb === 'number' && nativeInfo.totalMemoryMb > 0) {
        totalRamGb = Number((nativeInfo.totalMemoryMb / 1024).toFixed(2));
      }
      if (typeof nativeInfo.availableMemoryMb === 'number') {
        availableRamMb = Math.round(nativeInfo.availableMemoryMb);
      }
      isLowRamDevice = Boolean(nativeInfo.isLowRamDevice);
      lowMemoryNow = Boolean(nativeInfo.lowMemory);
      if (typeof nativeInfo.cpuCores === 'number' && nativeInfo.cpuCores > 0) {
        cpuCores = nativeInfo.cpuCores;
      }
      if (typeof nativeInfo.freeStorageMb === 'number') {
        const nativeFree = Math.max(0, Math.round(nativeInfo.freeStorageMb));
        storageAvailableMb =
          storageAvailableMb !== null ? Math.min(storageAvailableMb, nativeFree) : nativeFree;
      }
    }
  }

  const isMobile =
    nativeAndroid || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  const hasWasmSimd = checkWasmSimdSupport();
  const hasCacheApi = typeof caches !== 'undefined';
  const hasWorkers = typeof Worker !== 'undefined';
  const saveData = Boolean(nav.connection?.saveData);

  const lowMemoryWarning =
    isLowRamDevice ||
    lowMemoryNow ||
    (totalRamGb !== null && totalRamGb < 4) ||
    (storageAvailableMb !== null && storageAvailableMb < 550);

  return {
    totalRamGb,
    deviceMemoryGb: totalRamGb,
    availableRamMb,
    isLowRamDevice,
    lowMemoryNow,
    cpuCores,
    storageAvailableMb,
    storageUsedMb,
    hasWebGpu,
    webGpuIsFallback,
    hasShaderF16,
    webGpuMaxBufferMb,
    hasWasmSimd,
    hasCacheApi,
    hasWorkers,
    isMobile,
    isNativeAndroid: nativeAndroid,
    saveData,
    recommendedBackend: 'wasm',
    lowMemoryWarning,
  };
}

/**
 * Inspects Cache Storage for complete seq2seq weight packs (encoder + decoder + tokenizer).
 */
export async function getLocalModelsState(
  capsOverride?: DeviceCapabilityReport,
): Promise<LocalModelCatalogState> {
  const caps = capsOverride ?? (await detectDeviceCapabilities());

  const cachedUrls: Array<{ url: string; contentLength: number }> = [];
  if (typeof caches !== 'undefined') {
    try {
      const keys = await caches.keys();
      for (const name of keys) {
        if (!name.includes(MODEL_CACHE_PREFIX) && !name.includes('zerotracepdf-models')) continue;
        const cache = await caches.open(name);
        const requests = await cache.keys();
        for (const req of requests) {
          const resp = await cache.match(req);
          const len = Number(resp?.headers.get('content-length') ?? 0);
          cachedUrls.push({ url: req.url, contentLength: len });
        }
      }
    } catch {
      // Cache API unavailable.
    }
  }

  const downloadedByModel = {} as Record<LocalModelId, LocalModelStatus>;
  const eligibilityByModel = {} as Record<LocalModelId, ModelEligibilityReport>;
  let activeDownloadedCount = 0;

  for (const spec of LOCAL_MODEL_CATALOG) {
    const report = evaluateModelEligibility(spec.id, caps);
    eligibilityByModel[spec.id] = report;

    const modelEntries = cachedUrls.filter((item) => item.url.includes(spec.repoId));
    const hasEncoder = modelEntries.some(
      (item) => item.url.includes('encoder_model') && item.url.includes('.onnx'),
    );
    const hasDecoder = modelEntries.some(
      (item) => item.url.includes('decoder') && item.url.includes('.onnx'),
    );
    const hasTokenizer = modelEntries.some(
      (item) => item.url.includes('tokenizer.json') || item.url.includes('config.json'),
    );
    const downloaded = hasEncoder && hasDecoder && hasTokenizer;
    const cachedBytes = modelEntries.reduce((acc, item) => acc + item.contentLength, 0);

    if (downloaded) activeDownloadedCount += 1;

    downloadedByModel[spec.id] = {
      modelId: spec.id,
      downloaded,
      cachedBytes,
      backend: 'wasm',
      dtype: report.selectedDtype,
    };
  }

  return {
    downloadedByModel,
    eligibilityByModel,
    activeDownloadedCount,
  };
}

function configureTransformersRuntime(transformers: {
  env: {
    allowLocalModels: boolean;
    useBrowserCache: boolean;
    useWasmCache?: boolean;
    backends: {
      onnx?: {
        wasm?: { wasmPaths?: string | { mjs?: string; wasm?: string }; proxy?: boolean };
      };
    };
  };
}): void {
  transformers.env.allowLocalModels = false;
  transformers.env.useBrowserCache = true;
  // Load self-hosted ONNX runtime factory directly from 'self' (no external CDN, no blob: import).
  transformers.env.useWasmCache = false;
  const ortBase = new URL('./ort/', document.baseURI).href;
  const onnx = transformers.env.backends.onnx;
  if (onnx?.wasm) {
    onnx.wasm.wasmPaths = {
      mjs: `${ortBase}ort-wasm-simd-threaded.asyncify.mjs`,
      wasm: `${ortBase}ort-wasm-simd-threaded.asyncify.wasm`,
    };
    onnx.wasm.proxy = false;
  }
}

interface RawProgressInfo {
  status?: string;
  progress?: number;
  loaded?: number;
  total?: number;
  file?: string;
}

/**
 * Aggregates multi-file downloads byte-by-byte so progress monotonically advances from 4% to 95%
 * without resetting to 0% or jumping backwards across tokenizer and encoder/decoder weight files.
 */
function createMonotonicProgressTracker(
  expectedTotalMb: number,
  onProgress: (event: ModelProgressEvent) => void,
  signal?: AbortSignal,
): { handle: (info: RawProgressInfo) => void; complete: (msg: string) => void } {
  const expectedMinBytes = Math.max(50, expectedTotalMb) * 1024 * 1024;
  const files = new Map<string, { loaded: number; total: number }>();
  let maxPercent = 4;

  const formatMb = (bytes: number) => Math.max(0, Math.round(bytes / (1024 * 1024)));

  const handle = (info: RawProgressInfo) => {
    if (signal?.aborted) return;

    if (info.status === 'ready') {
      maxPercent = Math.max(maxPercent, 96);
      onProgress({
        status: 'Initializing WASM runtime...',
        progress: maxPercent,
      });
      return;
    }

    const fileKey = info.file || '';
    if (!fileKey) return;

    const prev = files.get(fileKey) ?? { loaded: 0, total: 0 };
    if (typeof info.total === 'number' && info.total > prev.total) {
      prev.total = info.total;
    }
    if (typeof info.loaded === 'number' && info.loaded > prev.loaded) {
      prev.loaded = info.loaded;
    }
    if (info.status === 'done' && prev.total > 0) {
      prev.loaded = prev.total;
    }
    files.set(fileKey, prev);

    let sumLoaded = 0;
    let sumTotal = 0;
    for (const entry of files.values()) {
      sumLoaded += entry.loaded;
      sumTotal += entry.total;
    }

    const denom = Math.max(expectedMinBytes, sumTotal);
    const ratio = Math.min(1, sumLoaded / denom);
    const scaled = Math.min(95, 4 + Math.round(ratio * 91));
    maxPercent = Math.max(maxPercent, scaled);

    const loadedMb = formatMb(sumLoaded);
    const totalMb = formatMb(denom);
    const isWeightFile = fileKey.includes('.onnx');
    const statusLabel =
      sumLoaded > 0
        ? `${isWeightFile ? 'Downloading model weights' : 'Downloading tokenizer & config'} (${loadedMb} / ${totalMb} MB)...`
        : 'Connecting to Hugging Face CDN...';

    onProgress({
      status: statusLabel,
      progress: maxPercent,
      file: fileKey,
      loadedMb,
      totalMb,
    });
  };

  const complete = (msg: string) => {
    maxPercent = 100;
    onProgress({ status: msg, progress: 100 });
  };

  return { handle, complete };
}

async function createSeq2SeqPipeline(
  modelId: LocalModelId,
  eligibility: ModelEligibilityReport,
  progressCallback?: (info: RawProgressInfo) => void,
) {
  const spec = getModelSpec(modelId);
  const transformers = await import('@huggingface/transformers');
  configureTransformersRuntime(
    transformers as unknown as Parameters<typeof configureTransformersRuntime>[0],
  );

  return await transformers.pipeline('text2text-generation', spec.repoId, {
    dtype: eligibility.selectedDtype,
    device: 'wasm',
    ...(progressCallback ? { progress_callback: progressCallback } : {}),
  });
}

function assertEligibilityBeforeDownloadOrRun(
  report: ModelEligibilityReport,
  allowMarginalOverride: boolean,
  action: 'download' | 'run',
): void {
  if (report.tier === 'blocked' || !report.canRun || !report.canDownload) {
    throw new Error(
      `This device cannot ${action} this model (${report.reasons.join(' ')}). Use the 0 MB Instant Offline Engine instead.`,
    );
  }
  if (report.tier === 'marginal' && !allowMarginalOverride) {
    throw new Error(
      `Confirmation required before ${action === 'download' ? 'downloading' : 'running'} on this hardware: ${report.reasons.join(' ')}`,
    );
  }
}

/**
 * Explicitly downloads and caches the selected quantized model pack on user request,
 * after enforcing hardware eligibility and providing smooth byte-weighted progress.
 */
export async function downloadLocalModel(
  modelId: LocalModelId,
  allowMarginalOverride: boolean,
  onProgress: (event: ModelProgressEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) throw new Error('Download cancelled.');

  onProgress({ status: 'Checking device memory, CPU & storage...', progress: 2 });
  const caps = await detectDeviceCapabilities();
  const report = evaluateModelEligibility(modelId, caps);
  assertEligibilityBeforeDownloadOrRun(report, allowMarginalOverride, 'download');

  if (signal?.aborted) throw new Error('Download cancelled.');
  const tracker = createMonotonicProgressTracker(report.expectedDownloadMb, onProgress, signal);

  const pipe = (await createSeq2SeqPipeline(
    modelId,
    report,
    tracker.handle,
  )) as unknown as DisposablePipeline;

  if (signal?.aborted) {
    await pipe.dispose?.();
    await deleteLocalModel(modelId);
    throw new Error('Download cancelled.');
  }

  await pipe.dispose?.();
  tracker.complete('Model verified & cached offline.');
}

/**
 * Deletes cached model files for a specific model (or all cached models) from Cache Storage.
 */
export async function deleteLocalModel(modelId?: LocalModelId): Promise<void> {
  if (!modelId && isNativeAndroidApp()) {
    await deleteNativeLocalModel();
  }
  if (typeof caches !== 'undefined') {
    const targetRepo = modelId ? getModelSpec(modelId).repoId : null;
    const keys = await caches.keys();
    for (const name of keys) {
      if (!name.includes(MODEL_CACHE_PREFIX) && !name.includes('zerotracepdf-models')) continue;
      if (!targetRepo) {
        await caches.delete(name);
      } else {
        const cache = await caches.open(name);
        const requests = await cache.keys();
        for (const req of requests) {
          if (req.url.includes(targetRepo)) {
            await cache.delete(req);
          }
        }
      }
    }
  }
}

function splitTextIntoSeq2SeqWindows(text: string, maxChars: number): string[] {
  const compact = text
    .split('|')
    .map((segment) => segment.trim())
    .join('; ')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (compact.length <= maxChars) return [compact];

  const blocks = compact
    .split(/\n{2,}|\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  const windows: string[] = [];
  let buf = '';

  for (const block of blocks) {
    if ((buf + '; ' + block).length > maxChars && buf) {
      windows.push(buf);
      buf = block;
    } else if (block.length > maxChars) {
      if (buf) {
        windows.push(buf);
        buf = '';
      }
      for (let i = 0; i < block.length; i += maxChars) {
        windows.push(block.slice(i, i + maxChars));
      }
    } else {
      buf = buf ? `${buf}; ${block}` : block;
    }
  }
  if (buf) windows.push(buf);
  return windows;
}

function buildCompactFactDigest(analysis: LocalDocumentAnalysis): string {
  const parts: string[] = [];
  if (analysis.documentLabel) parts.push(`Type: ${analysis.documentLabel}`);
  if (analysis.keyFields && analysis.keyFields.length > 0) {
    parts.push(
      analysis.keyFields
        .slice(0, 10)
        .map((f) => `${f.label}: ${f.value}`)
        .join(', '),
    );
  }
  if (analysis.facts.amounts.length > 0) {
    parts.push(`Amounts: ${analysis.facts.amounts.slice(0, 5).join(', ')}`);
  }
  if (analysis.facts.dates.length > 0) {
    parts.push(`Dates: ${analysis.facts.dates.slice(0, 4).join(', ')}`);
  }
  return parts.join(' | ').slice(0, 550);
}

function buildSeq2SeqPrompt(
  chunkText: string,
  digest: string,
  mode: 'key-points' | 'tldr' | 'executive' | 'headline',
  isPartialChunk: boolean,
): string {
  const taskLine = isPartialChunk
    ? 'Summarize the key points from this excerpt:'
    : mode === 'headline'
      ? 'Write one short headline sentence describing this document:'
      : mode === 'tldr'
        ? 'Write a concise 2 sentence summary of this document:'
        : 'Summarize the main facts and takeaways from this document:';

  const header = digest && !isPartialChunk ? `${digest}\n` : '';
  return `${taskLine}\n${header}${chunkText}`;
}

/**
 * Runs grounded on-device summarization with the selected cached model after verifying
 * hardware eligibility and immediately disposing ONNX sessions after completion.
 */
export async function runLocalModelSummary(
  modelId: LocalModelId,
  allowMarginalOverride: boolean,
  text: string,
  analysis: LocalDocumentAnalysis,
  mode: 'key-points' | 'tldr' | 'executive' | 'headline',
  lengthPreset: 'short' | 'medium' | 'long',
  onProgress: (event: ModelProgressEvent) => void,
  signal?: AbortSignal,
): Promise<string> {
  if (signal?.aborted) throw new Error('Cancelled.');

  onProgress({ status: 'Verifying device eligibility...', progress: 5 });
  const caps = await detectDeviceCapabilities();
  const report = evaluateModelEligibility(modelId, caps);
  assertEligibilityBeforeDownloadOrRun(report, allowMarginalOverride, 'run');

  const spec = getModelSpec(modelId);
  onProgress({
    status: `Loading ${spec.label} (WASM)...`,
    progress: 12,
  });

  const pipe = (await createSeq2SeqPipeline(modelId, report)) as unknown as Text2TextPipelineFn &
    DisposablePipeline;

  try {
    const maxTokens =
      mode === 'headline'
        ? 48
        : lengthPreset === 'short'
          ? 100
          : lengthPreset === 'long'
            ? 200
            : 150;

    const singlePassLimit = Math.max(1500, spec.maxPromptChars + 150);
    const windows = splitTextIntoSeq2SeqWindows(text, singlePassLimit).slice(0, 6);

    const finalizeOutput = (rawModelText: string): string => {
      const cleaned = rawModelText.trim();
      if (
        analysis.documentType === 'structured' &&
        mode !== 'headline' &&
        analysis.summaryPoints.length > 0
      ) {
        const verifiedBullets = analysis.summaryPoints
          .map((pt) => `- ${pt.text} *(p. ${pt.page})*`)
          .join('\n');
        return cleaned ? `${cleaned}\n\n${verifiedBullets}` : verifiedBullets;
      }
      return cleaned;
    };

    if (windows.length === 1) {
      if (signal?.aborted) throw new Error('Cancelled.');
      onProgress({ status: `Synthesizing summary with ${spec.label}...`, progress: 55 });
      const prompt = buildSeq2SeqPrompt(windows[0]!, '', mode, false);
      const out = await pipe(prompt, {
        max_new_tokens: maxTokens,
        do_sample: false,
        repetition_penalty: 1.2,
        no_repeat_ngram_size: 4,
      });
      onProgress({ status: 'Done.', progress: 100 });
      return finalizeOutput(out[0]?.generated_text ?? '');
    }

    const digest = buildCompactFactDigest(analysis);
    const partials: string[] = [];
    for (let i = 0; i < windows.length; i++) {
      if (signal?.aborted) throw new Error('Cancelled.');
      onProgress({
        status: `Summarizing section ${i + 1} of ${windows.length} with ${spec.label}...`,
        progress: 20 + Math.round(((i + 1) / (windows.length + 1)) * 68),
      });
      const out = await pipe(buildSeq2SeqPrompt(windows[i]!, '', mode, true), {
        max_new_tokens: 110,
        do_sample: false,
        repetition_penalty: 1.2,
        no_repeat_ngram_size: 4,
      });
      const reply = out[0]?.generated_text?.trim();
      if (reply) partials.push(reply);
    }

    if (partials.length <= 1) {
      onProgress({ status: 'Done.', progress: 100 });
      return partials[0] ?? '';
    }

    if (signal?.aborted) throw new Error('Cancelled.');
    onProgress({ status: 'Synthesizing final summary...', progress: 92 });
    const mergedText = partials.join(' ').slice(0, spec.maxPromptChars);
    const finalOut = await pipe(buildSeq2SeqPrompt(mergedText, digest, mode, false), {
      max_new_tokens: maxTokens,
      do_sample: false,
      repetition_penalty: 1.2,
      no_repeat_ngram_size: 4,
    });
    onProgress({ status: 'Done.', progress: 100 });
    return finalizeOutput(finalOut[0]?.generated_text?.trim() || partials.join('\n\n'));
  } finally {
    await pipe.dispose?.();
  }
}

/**
 * Generates a direct grounded answer to a user question from top BM25 retrieved PDF passages.
 */
export async function runLocalModelQuestion(
  modelId: LocalModelId,
  allowMarginalOverride: boolean,
  question: string,
  passages: Array<{ page: number; text: string }>,
): Promise<string> {
  const caps = await detectDeviceCapabilities();
  const report = evaluateModelEligibility(modelId, caps);
  assertEligibilityBeforeDownloadOrRun(report, allowMarginalOverride, 'run');

  const spec = getModelSpec(modelId);
  const pipe = (await createSeq2SeqPipeline(modelId, report)) as unknown as Text2TextPipelineFn &
    DisposablePipeline;

  try {
    const context = passages
      .slice(0, 4)
      .map(
        (p) =>
          `[Page ${p.page}] ${p.text
            .split('|')
            .map((segment) => segment.trim())
            .join('; ')}`,
      )
      .join(' ')
      .slice(0, spec.maxPromptChars - 160);

    const prompt = `Answer the question directly using only facts in the text.\nQuestion: ${question}\nText: ${context}`;
    const out = await pipe(prompt, {
      max_new_tokens: 110,
      do_sample: false,
      repetition_penalty: 1.2,
      no_repeat_ngram_size: 4,
    });
    return out[0]?.generated_text?.trim() ?? '';
  } finally {
    await pipe.dispose?.();
  }
}
