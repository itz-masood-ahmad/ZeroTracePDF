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

function githubPagesFallbackPlugin() {
  return {
    name: 'localpdf-github-pages-fallback',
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
      githubPagesFallbackPlugin(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        manifest: {
          name: 'LocalPDF — Zero-Data PDF Suite',
          short_name: 'LocalPDF',
          description:
            '100% client-side, zero-database PDF toolkit: Lock, Unlock, Merge, Split, Organize, Convert, and Automate locally.',
          theme_color: '#dc2626',
          background_color: '#0b1120',
          display: 'standalone',
          start_url: '.',
          scope: '.',
          icons: [
            {
              src: 'icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any maskable',
            },
          ],
        },
        injectManifest: {
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm,mjs}'],
        },
      }),
    ],
    optimizeDeps: {
      exclude: ['@neslinesli93/qpdf-wasm'],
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
