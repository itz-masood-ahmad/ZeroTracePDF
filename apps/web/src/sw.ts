import { cleanupOutdatedCaches, PrecacheController } from 'workbox-precaching';

interface ManifestEntry {
  url: string;
  revision: string | null;
}

interface SwGlobalScope {
  __WB_MANIFEST: Array<ManifestEntry | string>;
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
    precacheController
      .activate(event as unknown as Parameters<PrecacheController['activate']>[0])
      .then(() => self.clients.claim()),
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

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  if (req.method !== 'GET') return;

  event.respondWith(
    (async () => {
      const cached = await precacheController.matchPrecache(req);
      if (cached) {
        return withCrossOriginIsolationHeaders(cached);
      }
      const networkResp = await fetch(req);
      return withCrossOriginIsolationHeaders(networkResp);
    })(),
  );
});
