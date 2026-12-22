<div align="center">

# ZeroTracePDF — Zero-Data, 100% Client-Side PDF & Android Suite

**A complete, free, zero-database iLovePDF replacement that processes every document strictly on your device.**

[![CI Quality & Zero-Network Audit](https://github.com/itz-masood-ahmad/ZeroTracePDF/actions/workflows/ci.yml/badge.svg)](https://github.com/itz-masood-ahmad/ZeroTracePDF/actions/workflows/ci.yml)
[![Deploy GitHub Pages](https://github.com/itz-masood-ahmad/ZeroTracePDF/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/itz-masood-ahmad/ZeroTracePDF/actions/workflows/deploy-pages.yml)
[![Android APK Build](https://github.com/itz-masood-ahmad/ZeroTracePDF/actions/workflows/build-android.yml/badge.svg)](https://github.com/itz-masood-ahmad/ZeroTracePDF/actions/workflows/build-android.yml)
[![CodeQL Security](https://github.com/itz-masood-ahmad/ZeroTracePDF/actions/workflows/codeql.yml/badge.svg)](https://github.com/itz-masood-ahmad/ZeroTracePDF/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](./LICENSE)

[Live Webapp (GitHub Pages)](https://itz-masood-ahmad.github.io/ZeroTracePDF/) •
[Report a Bug](https://github.com/itz-masood-ahmad/ZeroTracePDF/issues/new/choose) •
[Submit a Pull Request](https://github.com/itz-masood-ahmad/ZeroTracePDF/pulls) •
[Feedback & Discussions](https://github.com/itz-masood-ahmad/ZeroTracePDF/discussions) •
[Android Releases](https://github.com/itz-masood-ahmad/ZeroTracePDF/releases)

</div>

---

## Why ZeroTracePDF?

Traditional PDF sites upload your confidential contracts, IDs, and spreadsheets to remote servers. **ZeroTracePDF** has **no backend server**, **no database**, **no file uploads**, and **\$0 hosting cost**:

- **100% Client-Side Execution:** Powered by WebAssembly (`qpdf-wasm`, `Tesseract.js`, `PDF.js`), `pdf-lib`, and native Android plugins.
- **Zero Data Persistence:** Files stay strictly inside volatile memory (`ArrayBuffer` / Emscripten `MEMFS`) and isolated Web Workers that call `worker.terminate()` immediately after completion.
- **Free Forever & Open Source:** Permissive MIT / Apache-2.0 / BSD stack hosted statically on GitHub Pages + free APK builds via GitHub Actions.

```mermaid
flowchart LR
    User["Browser / Android App"] --> UI["React + Tailwind PWA"]
    UI --> SW["Workbox PWA + COOP/COEP Service Worker"]
    UI --> Worker["Isolated Comlink Web Worker (Terminated After Job)"]
    Worker --> Engines["pdf-lib + qpdf-wasm + PDF.js + Tesseract.js + Office Parsers"]
    UI --> Native["Android Capacitor Bridge: ML Kit Scanner, PDFBox, WebView Print, FLAG_SECURE"]
    GHP["GitHub Pages (Static Files Only)"] -.-> |"Serves App Shell Only"| User
```

---

## Complete Feature Suite (34 Tools Across 7 Categories)

| Category             | Tools Included                                                                                                                                                                                                                                                                                                                           | Client-Side Engine (Web)                                 | Android Native Acceleration                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------- |
| **Security & Lock**  | **Lock / Protect PDF (AES-256 & AES-128)**, **Unlock PDF** (auto-strip owner locks or decrypt user passwords), **Metadata & Zero-Trace Scrub** (wipe Info & XMP), **Flatten Forms & Layers**, **Redact PDF** (irreversible raster burn-in + metadata scrub), **Sign PDF** (draw/type/upload + WebCrypto SHA-256 stamp), **PDF to PDF/A** | `qpdf-wasm`, `pdf-lib`, Canvas raster burn-in, WebCrypto | `qpdf` NDK / `PDFBox-Android`, `FLAG_SECURE` screen guard |
| **Organize PDF**     | **Merge PDF**, **Split PDF** (ranges / every-N / single pages / max MB), **Split PDF by Size (MB)**, **N-Up & Booklet Print** (2/4/6-up & saddle-stitch booklet), **Remove Pages**, **Extract Pages**, **Organize PDF** (visual thumbnail reorder/rotate/duplicate/delete), **Scan to PDF**                                              | `pdf-lib`, `PDF.js`, `fflate`, WebRTC + B&W filters      | **ML Kit Document Scanner** + `PDFBox-Android`            |
| **Optimize & OCR**   | **Compress PDF** (Low / Recommended / Extreme presets), **OCR PDF** (100% offline bundled English `Tesseract.js` + custom local `.traineddata` multi-language support), **Repair PDF**                                                                                                                                                   | `qpdf-wasm`, `Tesseract.js` WASM, `PDF.js`               | `PDFBox-Android`, `Tesseract` / ML Kit                    |
| **Edit & Forms**     | **Edit PDF** (text, highlight, freehand ink, images), **Rotate PDF**, **Crop PDF**, **Watermark PDF**, **Page Numbers**, **Bates & Header/Footer**, **PDF Forms** (inspect/fill/flatten/create AcroForms), **Compare PDF** (visual pixel diff + text diff)                                                                               | `PDF.js`, `pdf-lib`, `pixelmatch`, Canvas                | Compose / WebView Canvas + `PDFBox-Android`               |
| **Convert to PDF**   | **JPG / PNG / WebP to PDF**, **Word / Excel / PowerPoint to PDF** (`.docx`, `.xlsx`, `.pptx`), **HTML to PDF** (XSS-sanitized)                                                                                                                                                                                                           | `pdf-lib`, `mammoth`, `read-excel-file`, `fflate`        | `ImageDecoder`, Android `WebView` Live URL Print          |
| **Convert from PDF** | **PDF to JPG / PNG**, **PDF to Word (`.docx`)**, **PDF to Excel (`.xlsx`)**, **PDF to PowerPoint (`.pptx`)**, **PDF to Markdown (`.md`)**                                                                                                                                                                                                | `PDF.js`, `docx`, `write-excel-file`, `pptxgenjs`        | Android `PdfRenderer` + `PDFBox-Android`                  |
| **Workflows & AI**   | **Custom Workflows** (in-memory multi-step pipeline + JSON export/import), **AI Summarize** (Chrome Built-in On-Device AI + offline TextRank), plus **In-App View Here / Open Tab / Direct Share** without forcing Downloads                                                                                                             | In-Memory Runner, Chrome Built-in AI / TextRank          | `WorkManager` + Native `FileProvider` Open/Share          |

---

## Security Architecture (Even Without a Database)

Even without a backend or database, client-side document apps must defend against XSS, memory residue, malicious files, and network leaks:

- **Strict Content Security Policy (CSP):** `connect-src 'self' blob: data:`, `object-src 'none'`, `base-uri 'self'` blocks unauthorized outbound traffic.
- **Automated Zero-Network CI Audit:** Every PR executes Playwright against the production bundle and fails if a single external HTTP request fires during PDF processing.
- **Memory Hygiene (`wipeByteBuffer` + "Wipe RAM"):** Sensitive byte arrays are zeroed (`bytes.fill(0)`) on reset, workers terminate immediately after tasks, and the navbar **Wipe RAM** control flushes all in-memory state.
- **Irreversible Redaction:** Redacted pages are rasterized into flat PNG bitmaps and all PDF metadata fields are scrubbed so redacted text cannot be copy-pasted from beneath black boxes.
- **Path-Traversal & XSS Hardening:** Filenames are stripped of `../` and unsafe control chars via `sanitizeFilename()`; HTML inputs are scrubbed of `<script>`, `<object>`, event handlers, and `javascript:` URIs before sandboxed `<iframe sandbox="">` rendering.
- **Android Hardening:** `android:allowBackup="false"`, `usesCleartextTraffic="false"`, and optional `FLAG_SECURE` screen-capture protection.

See [SECURITY.md](./.github/SECURITY.md) for full details and vulnerability reporting.

---

## Git Branching & DevOps Safeguards

ZeroTracePDF follows a strict **GitFlow** lifecycle designed to keep `main` (production) protected at all times:

```mermaid
flowchart LR
    Feat["feature/* or fix/*"] -->|"PR + CI Required"| Dev["develop (Integration & Staging)"]
    Dev -->|"release/vX.Y.Z"| Main["main (Protected Production)"]
    Main -->|"GitHub Actions"| Pages["GitHub Pages (itz-masood-ahmad.github.io/ZeroTracePDF/)"]
    Main -->|"Tag vX.Y.Z"| Release["GitHub Releases (Signed Android APK & AAB)"]
    Hotfix["hotfix/*"] -->|"Urgent PR"| Main
    Hotfix -->|"Back-merge"| Dev
```

| Branch                        | Role                                                                                            | Safeguards                                                                                                                                                                                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`main`**                    | **Production Branch** (auto-deploys GitHub Pages & signed releases)                             | Protected: PR required, passing CI checks (`Lint, Typecheck & Unit Tests` + `Subpath Build, Size Guard & Zero-Network E2E`), force-push & deletions disabled. Approvals: 0 for a solo maintainer, 1 + CODEOWNER once the team grows (auto-detected). |
| **`develop`**                 | **Development / Integration Branch** (all features merge here first; builds Debug Android APKs) | Protected: CI checks required before merge, force-push disabled.                                                                                                                                                                                     |
| **`feature/*`** / **`fix/*`** | Day-to-day feature & bug branches forked from `develop`                                         | Conventional Commits enforced via `.githooks/commit-msg`.                                                                                                                                                                                            |
| **`hotfix/*`**                | Emergency production patches forked from `main`                                                 | Merged back into both `main` and `develop`.                                                                                                                                                                                                          |

To apply GitHub branch protection rules and enable GitHub Pages via GitHub CLI (`gh`):

```powershell
# Windows (PowerShell)
.\scripts\github\setup-github-safeguards.ps1
```

```bash
# macOS / Linux (Bash)
bash scripts/github/setup-github-safeguards.sh
```

See [docs/DEVOPS.md](./docs/DEVOPS.md) for full CI/CD and Android signing secrets setup.

---

## Project Structure

```text
ZeroTracePDF/
├── apps/
│   ├── web/              React + Vite PWA (UI, service worker, worker entry)
│   └── android/          Capacitor Android shell + native plugin (FLAG_SECURE, share, open)
├── packages/
│   └── pdf-core/         Framework-free PDF engine: tools, workers, utils, unit tests
├── tests/e2e/            Playwright subpath + zero-network audit
├── scripts/
│   ├── ci/               Build guards and E2E helpers used by npm scripts & CI
│   └── github/           Branch-protection setup and solo-maintainer merge helpers
├── docs/                 DevOps & release guide
└── .github/              Workflows, templates, CONTRIBUTING, SECURITY, CODEOWNERS
```

---

## Local Development & Verification

```bash
# 1. Install dependencies
npm install

# 2. Enable local Git commit & pre-push hooks
git config core.hooksPath .githooks

# 3. Start local web dev server
npm run dev

# 4. Run full verification suite
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run check:pages
npm run test:e2e
```

### Merging your own PR (solo maintainer)

GitHub never lets a PR author approve their own PR. If you are the only collaborator, run:

```powershell
.\scripts\github\merge-own-pr.ps1 -Pr <number>   # or: bash scripts/github/merge-own-pr.sh <number>
```

### Android Build (Capacitor)

```bash
npm run cap:sync
```

Then build locally via Android Studio (`npx cap open android`), Gradle (`cd apps/android && .\gradlew.bat assembleDebug` on Windows or `./gradlew assembleDebug` on macOS/Linux), or download pre-built APKs + `SHA256SUMS.txt` directly from [GitHub Releases](https://github.com/itz-masood-ahmad/ZeroTracePDF/releases) (`ZeroTracePDF-android.apk` publishes automatically on `main`, and signed release APK/AAB files publish on `v*.*.*` tags).

---

## Community, Feedback & Contributions

External contributors and feedback are always welcome!

- **Report Bugs / Request Tools:** [Open an Issue](https://github.com/itz-masood-ahmad/ZeroTracePDF/issues/new/choose)
- **Contribute Code:** Fork from `develop`, follow [CONTRIBUTING.md](./.github/CONTRIBUTING.md), and [open a Pull Request](https://github.com/itz-masood-ahmad/ZeroTracePDF/pulls) targeting `develop`.
- **Feedback & Ideas:** [Start a Discussion](https://github.com/itz-masood-ahmad/ZeroTracePDF/discussions)
- **Security Reports:** [Submit a Private Security Advisory](https://github.com/itz-masood-ahmad/ZeroTracePDF/security/advisories/new) or email **career.masood@gmail.com**
- **Maintainer:** Masood Ahmad ([GitHub](https://github.com/itz-masood-ahmad) • `career.masood@gmail.com`)

---

## License

Released under the [MIT License](./LICENSE).
