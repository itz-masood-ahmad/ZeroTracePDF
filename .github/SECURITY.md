# Security & Zero-Data Privacy Policy

## Why ZeroTracePDF Has Extreme Security Even Without a Database

Because ZeroTracePDF processes sensitive personal and business PDFs purely on the client device without any server or database, our threat model focuses on **browser/device isolation, cryptographic integrity, memory hygiene, and supply-chain safety**:

1. **Zero Server & Zero Network Exfiltration:**
   - Hosted strictly as static files on GitHub Pages (`https://itz-masood-ahmad.github.io/ZeroTracePDF/`).
   - Locked down via a strict **Content Security Policy (CSP)** (`connect-src 'self' blob: data:`, `object-src 'none'`, `base-uri 'self'`) so user documents cannot be transmitted over HTTP/WebSockets even if a third-party dependency misbehaves.
   - Automated **Playwright Zero-Network Audits** run on every PR in CI.
2. **Volatile Memory Hygiene & Worker Isolation:**
   - Every PDF task runs inside an isolated Web Worker (`Comlink`) that calls `worker.terminate()` immediately after completion to wipe WASM heap allocations.
   - `wipeByteBuffer()` explicitly zeroes out sensitive input/password/output buffers upon memory cleanup ("Wipe RAM" action & reset).
   - No user documents or passwords are ever saved to cookies, `localStorage`, or `IndexedDB`.
3. **True Irreversible Redaction:**
   - Redacting a PDF permanently flattens redacted pages into rasterized images and strips metadata/hidden text layers so redacted secrets cannot be extracted or copied from underneath black boxes.
4. **Input & Filename Hardening:**
   - Magic-byte verification (`%PDF-`, PNG, JPEG, OOXML ZIP signatures) + max payload bounds protect against malformed files and memory-exhaustion attacks.
   - `sanitizeFilename()` strips path-traversal (`../`) and control characters before ZIP packaging or Blob downloads.
   - HTML-to-PDF rendering strips `<script>`, `<object>`, inline `on*` handlers, and `javascript:` URIs before sandboxed `<iframe sandbox="">` rendering.
5. **Android Device Hardening (Phase 4):**
   - Zero `INTERNET` permission required for core local PDF operations.
   - Optional `FLAG_SECURE` screen-capture protection during Lock/Unlock/Redact workflows.
6. **GitHub Repository & Supply-Chain Safeguards:**
   - CodeQL static analysis, weekly Dependabot updates targeting `develop`, and strict branch protection safeguarding `main` (PR + passing CI required, force-pushes disabled).

## Supported Versions

| Branch / Release        | Security Updates |
| ----------------------- | ---------------- |
| `main` (Production)     | Supported        |
| `develop` (Integration) | Supported        |

## Reporting a Vulnerability

If you discover a security bug (CSP bypass, XSS, redaction leak, memory retention flaw, or Android permission issue):

1. **Do not** open a public issue with exploit steps.
2. Submit a private report via GitHub Security Advisories:
   [Report a Security Vulnerability](https://github.com/itz-masood-ahmad/ZeroTracePDF/security/advisories/new)
3. Or email directly: **career.masood@gmail.com**
