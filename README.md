# LocalPDF — Zero-Data, Free, Client-Side PDF & Android Suite

A privacy-first, zero-database replacement for iLovePDF designed to run **100% client-side** on **GitHub Pages (`https://<user>.github.io/<repo>/`)** and as an offline **PWA / Capacitor Android App**.

## Core Guarantees

- **Zero Database & Zero Uploads:** Every PDF operation runs locally in volatile browser memory (`ArrayBuffer` + Emscripten `MEMFS`) inside isolated Web Workers that terminate after each job.
- **\$0 Recurring Cost:** Hosted statically on GitHub Pages with GitHub Actions CI/CD and GitHub Releases for Android APKs.
- **Permissive Open-Source Stack:** MIT / Apache-2.0 / MPL-2.0 (`pdf-lib`, `PDF.js`, `@neslinesli93/qpdf-wasm`, `fflate`, `Comlink`, Workbox PWA + COOP/COEP).

## Phase 1 Features (Implemented Now)

- **Lock / Protect PDF:** AES-256 & AES-128 password encryption with granular print, copy, and modify restrictions (`qpdf-wasm`).
- **Unlock PDF:** Automatic inspection distinguishing owner-only locks (zero-password unlock) from open-password encryption (local authorized decryption).
- **Organize & Edit:** Merge PDF, Split PDF (ranges, fixed intervals, single pages to ZIP), Remove Pages, Extract Pages, Organize PDF (thumbnail reorder/rotate/duplicate/delete), Rotate, Crop, Watermark, Page Numbers, Repair & Linearize.
- **Convert:** JPG/PNG/WebP to PDF and PDF to JPG/PNG (with ZIP archive export).
- **Custom Workflows:** Chain multi-step PDF pipelines in memory and export/import portable JSON workflow definitions.

## Quick Start

```bash
npm install
npm run dev
```

### Verification Commands

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run check:pages
npm run test:e2e
```

## DevOps & Git Branching

See [DEVOPS.md](./DEVOPS.md) for the full `main` / `develop` / `feature/*` / `release/*` / `hotfix/*` branching workflow, GitHub Pages subpath deployment, and Android release secrets setup.
