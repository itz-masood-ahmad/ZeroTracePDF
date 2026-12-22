# Security & Zero-Data Privacy Policy

## Architectural Privacy Guarantees

LocalPDF is designed so **user documents never leave the user's device**:

- **Zero Backend / Zero Database:** The web app is hosted strictly as static assets on GitHub Pages (`https://<user>.github.io/<repo>/`).
- **Volatile Memory Processing:** PDF files are processed inside isolated Web Workers (`ArrayBuffer` / Emscripten `MEMFS`) and never persisted to `localStorage`, `IndexedDB`, or remote servers.
- **Strict Content Security Policy (CSP):** Outbound connections are restricted so DevTools network audits confirm zero file uploads.
- **Automated CI Verification:** Every pull request runs a Playwright Zero-Network Audit against the built bundle.

## Supported Versions

| Version / Branch         | Supported |
| ------------------------ | --------- |
| `main` (Production)      | Yes       |
| `develop` (Next Release) | Yes       |

## Reporting a Vulnerability

If you discover a security issue (for example, a CSP bypass, WASM memory leak retaining user files, or XSS vulnerability):

1. Do **not** open a public issue with exploit details.
2. Use GitHub **Private Vulnerability Reporting** ("Security" tab -> "Advisories" -> "Report a vulnerability") on the repository.
3. Include reproduction steps, browser/Android version, and affected tool route.
