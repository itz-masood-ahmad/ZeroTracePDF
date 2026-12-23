import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';

function normalizeBasePath(raw?: string): string {
  if (!raw || raw === '/') return '/';
  if (raw === './') return './';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function zeroTraceAssetsPlugin() {
  const rootNodeModules = path.resolve(import.meta.dirname, '../../node_modules');
  const publicTessDir = path.resolve(import.meta.dirname, 'public/tesseract');
  const publicOrtDir = path.resolve(import.meta.dirname, 'public/ort');

  const tessFiles: Array<[string, string]> = [
    [path.join(rootNodeModules, 'tesseract.js/dist/worker.min.js'), 'worker.min.js'],
    [
      path.join(rootNodeModules, 'tesseract.js-core/tesseract-core-lstm.wasm.js'),
      'tesseract-core-lstm.wasm.js',
    ],
    [
      path.join(rootNodeModules, 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
      'tesseract-core-simd-lstm.wasm.js',
    ],
    [
      path.join(rootNodeModules, '@tesseract.js-data/eng/4.0.0/eng.traineddata.gz'),
      'eng.traineddata.gz',
    ],
  ];

  const ortFiles: Array<[string, string]> = [
    [
      path.join(rootNodeModules, 'onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs'),
      'ort-wasm-simd-threaded.asyncify.mjs',
    ],
    [
      path.join(rootNodeModules, 'onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm'),
      'ort-wasm-simd-threaded.asyncify.wasm',
    ],
  ];

  return {
    name: 'zerotracepdf-assets-and-pages-fallback',
    buildStart() {
      fs.mkdirSync(publicTessDir, { recursive: true });
      for (const [src, destName] of tessFiles) {
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(publicTessDir, destName));
        }
      }
      fs.mkdirSync(publicOrtDir, { recursive: true });
      for (const [src, destName] of ortFiles) {
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(publicOrtDir, destName));
        }
      }
    },
    closeBundle() {
      const distDir = path.resolve(import.meta.dirname, 'dist');
      const indexHtml = path.join(distDir, 'index.html');
      const notFoundHtml = path.join(distDir, '404.html');
      if (fs.existsSync(indexHtml)) {
        fs.copyFileSync(indexHtml, notFoundHtml);
      }
    },
  };
}

export default defineConfig(() => {
  const base = normalizeBasePath(process.env.VITE_BASE_PATH);

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      zeroTraceAssetsPlugin(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        manifest: {
          name: 'Zero Trace PDF — Zero-Data PDF Suite',
          short_name: 'Zero Trace PDF',
          description:
            '100% client-side, zero-database PDF toolkit: Lock, Unlock, Merge, Split, Compress, OCR, Edit, Redact, Sign, and Convert locally.',
          theme_color: '#020617',
          background_color: '#020617',
          display: 'standalone',
          start_url: '.',
          scope: '.',
          icons: [
            {
              src: 'app-icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any maskable',
            },
            {
              src: 'app-icon.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
          ],
        },
        injectManifest: {
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          // Precache only the lightweight app shell; heavy tool chunks, WASM, and OCR assets cache lazily on first use.
          globPatterns: [
            'index.html',
            '404.html',
            'manifest.webmanifest',
            'registerSW.js',
            'app-icon*.svg',
            'app-icon.png',
            'assets/index-*.{js,css}',
          ],
          globIgnores: ['tesseract/**', 'ort/**', '**/*.wasm', '**/*transformers*', '**/*ort-*'],
        },
      }),
    ],
    optimizeDeps: {
      include: ['@neslinesli93/qpdf-wasm'],
    },
    worker: {
      format: 'es' as const,
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      target: 'es2022',
    },
  };
});
