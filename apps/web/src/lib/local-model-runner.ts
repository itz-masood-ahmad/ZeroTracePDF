import {
  deleteNativeLocalModel,
  downloadNativeLocalModel,
  getNativeLocalModelStatus,
  isNativeAndroidApp,
} from './android-bridge.js';

export const LOCAL_MODEL_ID = 'Xenova/distilbart-cnn-6-6';
export const LOCAL_MODEL_LABEL = 'DistilBART CNN 6-6 (Quantized)';
export const LOCAL_MODEL_APPROX_MB = 160;
const MODEL_CACHE_PREFIX = 'transformers-cache';

export interface DeviceCapabilityReport {
  hasWebGpu: boolean;
  deviceMemoryGb: number | null;
  cpuCores: number;
  storageAvailableMb: number | null;
  storageUsedMb: number | null;
  recommendedBackend: 'webgpu' | 'wasm';
  lowMemoryWarning: boolean;
}

export interface LocalModelStatus {
  downloaded: boolean;
  cachedBytes: number;
  backend: 'webgpu' | 'wasm' | 'native';
}

export interface ModelProgressEvent {
  status: string;
  progress: number;
  file?: string;
}

type SummarizerPipelineFn = (
  text: string,
  options?: { max_length?: number; min_length?: number; do_sample?: boolean },
) => Promise<Array<{ summary_text: string }>>;

interface DisposablePipeline {
  dispose?(): Promise<void>;
}

/**
 * Inspects browser hardware capabilities without making any network requests.
 */
export async function detectDeviceCapabilities(): Promise<DeviceCapabilityReport> {
  const nav = navigator as Navigator & {
    gpu?: { requestAdapter?: () => Promise<unknown> };
    deviceMemory?: number;
  };

  let hasWebGpu = false;
  if (nav.gpu?.requestAdapter) {
    try {
      const adapter = await nav.gpu.requestAdapter();
      hasWebGpu = Boolean(adapter);
    } catch {
      hasWebGpu = false;
    }
  }

  const deviceMemoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const cpuCores = navigator.hardwareConcurrency || 2;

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
      // Storage estimate unavailable in some private browsing modes.
    }
  }

  const lowMemoryWarning =
    (deviceMemoryGb !== null && deviceMemoryGb < 4) ||
    (storageAvailableMb !== null && storageAvailableMb < LOCAL_MODEL_APPROX_MB * 2);

  return {
    hasWebGpu,
    deviceMemoryGb,
    cpuCores,
    storageAvailableMb,
    storageUsedMb,
    recommendedBackend: hasWebGpu ? 'webgpu' : 'wasm',
    lowMemoryWarning,
  };
}

/**
 * Checks whether the optional local summarization model is already cached on device.
 */
export async function getLocalModelStatus(): Promise<LocalModelStatus> {
  if (isNativeAndroidApp()) {
    try {
      const status = await getNativeLocalModelStatus();
      if (status) {
        return {
          downloaded: status.downloaded,
          cachedBytes: status.sizeBytes,
          backend: 'native',
        };
      }
    } catch {
      // Fall through to web cache inspection.
    }
  }

  const caps = await detectDeviceCapabilities();
  let cachedBytes = 0;
  let downloaded = false;

  if (typeof caches !== 'undefined') {
    try {
      const keys = await caches.keys();
      for (const name of keys) {
        if (!name.includes(MODEL_CACHE_PREFIX) && !name.includes('zerotracepdf-models')) continue;
        const cache = await caches.open(name);
        const requests = await cache.keys();
        for (const req of requests) {
          if (req.url.includes('distilbart-cnn-6-6')) {
            downloaded = true;
            const resp = await cache.match(req);
            const len = Number(resp?.headers.get('content-length') ?? 0);
            if (len > 0) cachedBytes += len;
          }
        }
      }
    } catch {
      // Cache API unavailable.
    }
  }

  return {
    downloaded,
    cachedBytes,
    backend: caps.recommendedBackend,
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
  // Load self-hosted ONNX runtime factory directly from 'self' (no jsDelivr CDN, no blob: script import).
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

async function createSummarizationPipelineWithFallback(
  preferredDevice: 'webgpu' | 'wasm',
  progressCallback?: (info: { status?: string; progress?: number; file?: string }) => void,
) {
  const transformers = await import('@huggingface/transformers');
  configureTransformersRuntime(
    transformers as unknown as Parameters<typeof configureTransformersRuntime>[0],
  );

  try {
    return await transformers.pipeline('summarization', LOCAL_MODEL_ID, {
      dtype: 'q8',
      device: preferredDevice,
      ...(progressCallback ? { progress_callback: progressCallback } : {}),
    });
  } catch (err) {
    if (preferredDevice !== 'wasm') {
      return await transformers.pipeline('summarization', LOCAL_MODEL_ID, {
        dtype: 'q8',
        device: 'wasm',
        ...(progressCallback ? { progress_callback: progressCallback } : {}),
      });
    }
    throw err;
  }
}

/**
 * Explicitly downloads and caches the optional quantized model pack on user request only.
 */
export async function downloadLocalModel(
  onProgress: (event: ModelProgressEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) throw new Error('Download cancelled.');

  if (isNativeAndroidApp()) {
    onProgress({ status: 'Downloading model pack to Android private storage...', progress: 10 });
    const res = await downloadNativeLocalModel(
      'https://huggingface.co/Xenova/distilbart-cnn-6-6/resolve/main/onnx/encoder_model_quantized.onnx',
    );
    if (!res?.downloaded) {
      throw new Error('Model download failed.');
    }
    onProgress({ status: 'Model cached locally.', progress: 100 });
    return;
  }

  onProgress({ status: 'Loading local model runtime...', progress: 5 });
  const caps = await detectDeviceCapabilities();
  if (signal?.aborted) throw new Error('Download cancelled.');

  const pipe = (await createSummarizationPipelineWithFallback(caps.recommendedBackend, (info) => {
    if (signal?.aborted) return;
    onProgress({
      status: info.status ?? 'Downloading weights...',
      progress: typeof info.progress === 'number' ? Math.round(info.progress) : 25,
      file: info.file,
    });
  })) as unknown as DisposablePipeline;

  await pipe.dispose?.();
  onProgress({ status: 'Model ready offline.', progress: 100 });
}

/**
 * Deletes cached model files from browser Cache Storage or Android app-private storage.
 */
export async function deleteLocalModel(): Promise<void> {
  if (isNativeAndroidApp()) {
    await deleteNativeLocalModel();
  }
  if (typeof caches !== 'undefined') {
    const keys = await caches.keys();
    for (const name of keys) {
      if (name.includes(MODEL_CACHE_PREFIX) || name.includes('zerotracepdf-models')) {
        await caches.delete(name);
      }
    }
  }
}

function splitIntoChunks(text: string, maxChars = 2800): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if ((current + '\n\n' + para).length > maxChars && current) {
      chunks.push(current);
      current = para;
    } else if (para.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      for (let i = 0; i < para.length; i += maxChars) {
        chunks.push(para.slice(i, i + maxChars));
      }
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Runs map-reduce summarization using the cached quantized local model and disposes immediately afterward.
 */
export async function runLocalModelSummary(
  text: string,
  lengthPreset: 'short' | 'medium' | 'long',
  onProgress: (event: ModelProgressEvent) => void,
  signal?: AbortSignal,
): Promise<string> {
  if (signal?.aborted) throw new Error('Cancelled.');

  onProgress({ status: 'Loading cached local model...', progress: 10 });
  const caps = await detectDeviceCapabilities();
  if (signal?.aborted) throw new Error('Cancelled.');

  const pipe = (await createSummarizationPipelineWithFallback(
    caps.recommendedBackend,
  )) as unknown as SummarizerPipelineFn & DisposablePipeline;

  try {
    const lengthBounds =
      lengthPreset === 'short'
        ? { min_length: 24, max_length: 80 }
        : lengthPreset === 'long'
          ? { min_length: 70, max_length: 200 }
          : { min_length: 40, max_length: 140 };

    const chunks = splitIntoChunks(text, 2800).slice(0, 12);
    const partials: string[] = [];

    for (let i = 0; i < chunks.length; i++) {
      if (signal?.aborted) throw new Error('Cancelled.');
      onProgress({
        status: `Summarizing section ${i + 1} of ${chunks.length} locally...`,
        progress: 20 + Math.round(((i + 1) / Math.max(1, chunks.length + 1)) * 70),
      });
      const out = await pipe(chunks[i]!, { ...lengthBounds, do_sample: false });
      const summary = out[0]?.summary_text?.trim();
      if (summary) partials.push(summary);
    }

    if (partials.length <= 1) {
      onProgress({ status: 'Done.', progress: 100 });
      return partials[0] ?? '';
    }

    if (signal?.aborted) throw new Error('Cancelled.');
    onProgress({ status: 'Combining section summaries...', progress: 92 });
    const combined = await pipe(partials.join(' ').slice(0, 3200), {
      ...lengthBounds,
      do_sample: false,
    });
    onProgress({ status: 'Done.', progress: 100 });
    return combined[0]?.summary_text?.trim() || partials.join('\n\n');
  } finally {
    await pipe.dispose?.();
  }
}
