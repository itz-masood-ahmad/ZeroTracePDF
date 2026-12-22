import * as Comlink from 'comlink';
import type { PdfWorkerApi } from './pdf.worker.js';

/**
 * Spawns an isolated Web Worker for a single PDF operation and immediately
 * terminates it afterward so WASM memory and document bytes are reclaimed.
 */
export async function runWithIsolatedPdfWorker<T>(
  createWorker: () => Worker,
  task: (api: Comlink.Remote<PdfWorkerApi>) => Promise<T>,
): Promise<T> {
  const worker = createWorker();
  const api = Comlink.wrap<PdfWorkerApi>(worker);
  try {
    return await task(api);
  } finally {
    api[Comlink.releaseProxy]?.();
    worker.terminate();
  }
}
