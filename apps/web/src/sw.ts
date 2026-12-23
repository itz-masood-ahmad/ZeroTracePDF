import { cleanupOutdatedCaches, PrecacheController } from 'workbox-precaching';

interface ManifestEntry {
  url: string;
  revision: string | null;
}

interface SwGlobalScope {
  __WB_MANIFEST: Array<ManifestEntry | string>;
  location: { origin: string };
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(
    type: 'install' | 'activate',
    listener: (event: ExtendableEventLike) => void,
  ): void;
  addEventListener(type: 'fetch', listener: (event: FetchEventLike) => void): void;
}

interface ExtendableEventLike {
  waitUntil(promise: Promise<unknown>): void;
}

interface FetchEventLike {
  request: Request;
  respondWith(response: Promise<Response> | Response): void;
}

declare const self: SwGlobalScope;

const RUNTIME_CACHE = 'zerotracepdf-runtime-v1';
const precacheController = new PrecacheController();

cleanupOutdatedCaches();
precacheController.addToCacheList(self.__WB_MANIFEST);

self.addEventListener('install', (event) => {
  event.waitUntil(
    precacheController
      .install(event as unknown as Parameters<PrecacheController['install']>[0])
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await precacheController.activate(
        event as unknown as Parameters<PrecacheController['activate']>[0],
      );
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('zerotracepdf-runtime-') && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

function withCrossOriginIsolationHeaders(response: Response): Response {
  if (response.status === 0) return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isCacheableRuntimeAsset(url: URL): boolean {
  if (url.origin !== self.location.origin) return false;
  return (
    url.pathname.includes('/assets/') ||
    url.pathname.includes('/tesseract/') ||
    /\.(?:js|mjs|css|wasm|gz|svg|png)$/i.test(url.pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Leave external requests (e.g., opt-in model downloads managed separately) untouched.
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const precached = await precacheController.matchPrecache(req);
      if (precached) {
        return withCrossOriginIsolationHeaders(precached);
      }

      if (isCacheableRuntimeAsset(url)) {
        const runtimeCache = await caches.open(RUNTIME_CACHE);
        const runtimeHit = await runtimeCache.match(req);
        if (runtimeHit) {
          return withCrossOriginIsolationHeaders(runtimeHit);
        }
        const networkResp = await fetch(req);
        if (networkResp.ok) {
          await runtimeCache.put(req, networkResp.clone());
        }
        return withCrossOriginIsolationHeaders(networkResp);
      }

      const networkResp = await fetch(req);
      return withCrossOriginIsolationHeaders(networkResp);
    })(),
  );
});
