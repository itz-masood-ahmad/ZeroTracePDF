# DevOps Lifecycle & Branching Guide

This document defines the end-to-end Git branching model, CI/CD pipelines, GitHub Pages subpath deployment, and Android release automation for **ZeroTracePDF**.

> **Repository Hash Format:** `ZeroTracePDF` uses native **SHA-256** Git object IDs (`extensions.objectformat = sha256`, 64-character commit hashes). Use **Git 2.41+** locally and keep CI actions SHA-256-compatible (`actions/checkout@v6`, `github/codeql-action@v4`).

---

## 1. Git Branching Strategy

| Branch            | Purpose                                          | Merges From                        | Merges Into           | Automated Actions                                                               |
| ----------------- | ------------------------------------------------ | ---------------------------------- | --------------------- | ------------------------------------------------------------------------------- |
| `main`            | **Production** (always deployable)               | `release/*`, `develop`, `hotfix/*` | —                     | Runs full CI + deploys to **GitHub Pages** (`https://<user>.github.io/<repo>/`) |
| `develop`         | **Integration / Staging**                        | `feature/*`, `fix/*`, `hotfix/*`   | `release/*` or `main` | Runs full CI + uploads Web build artifact & Debug Android APK                   |
| `feature/<scope>` | New tool or enhancement (e.g. `feature/ocr-pdf`) | `develop`                          | `develop` (PR)        | Runs `ci.yml` (lint, typecheck, tests, E2E zero-network check, bundle guard)    |
| `fix/<scope>`     | Non-urgent bug fix                               | `develop`                          | `develop` (PR)        | Runs `ci.yml`                                                                   |
| `release/vX.Y.Z`  | Release stabilization & changelog                | `develop`                          | `main` & `develop`    | Runs `ci.yml`                                                                   |
| `hotfix/<scope>`  | Critical production patch                        | `main`                             | `main` & `develop`    | Runs `ci.yml` + triggers Pages deploy on merge to `main`                        |

### Conventional Commits

Use structured commit messages so releases and changelogs stay traceable:

- `feat(lock): add AES-256 permissions matrix`
- `fix(split): preserve zero-indexed page range validation`
- `ci(pages): enforce 45MB GitHub Pages chunk threshold`
- `docs(devops): document keystore secrets for Android release`
- `test(e2e): verify zero outbound requests during unlock`

Local Git hooks in `.githooks/` validate commit message format (`commit-msg`) and run lint/typecheck before pushing (`pre-push`). Activate them once per clone:

```bash
git config core.hooksPath .githooks
```

---

## 2. GitHub Repository Setup Checklist

Once you create your repository on GitHub (e.g., `https://github.com/<user>/<repo>`):

1. **Push Local Branches to `https://github.com/itz-masood-ahmad/ZeroTracePDF.git`:**
   ```bash
   git push -u origin main
   git push -u origin develop
   git push origin --tags
   ```
2. **Apply Branch Protection Safeguards & GitHub Pages Source (Recommended):**
   Run the automated setup script with GitHub CLI (`gh auth login` first):

   Windows (PowerShell):

   ```powershell
   .\scripts\github\setup-github-safeguards.ps1
   ```

   macOS / Linux (Bash):

   ```bash
   bash scripts/github/setup-github-safeguards.sh
   ```

   Or configure manually in **Settings -> Branches**:
   - Both safeguard scripts automatically detect collaborator count:
     - **Solo maintainer (1 writer, e.g. only owner):** Keeps PRs + both CI checks + no direct push enforced even for admins, with `required_approving_review_count = 0` so you can merge your own green PRs without GitHub's self-approval deadlock.
     - **Team (2+ writers):** Requires 1 approving review + CODEOWNER review (`enforce_admins = false` so the repo owner can still merge via `gh pr merge --admin --merge` when needed; pass `-ForceTeamStrict` / `--strict-team` to enforce reviews on admins too).
   - To merge your own PR: `pwsh scripts/github/merge-own-pr.ps1 [-Pr <number>]` or `bash scripts/github/merge-own-pr.sh [number]`. As solo maintainer it sets approvals on the base branch to 0 and merges. As repo owner on a team repo it merges with `--admin`. Anyone else is refused.
   - Protect `main`: Require pull request before merging, require status checks (`Lint, Typecheck & Unit Tests`, `Subpath Build, Size Guard & Zero-Network E2E`), disable force pushes & deletions.
   - Protect `develop`: Require CI status checks before merging, disable force pushes.
   - Under **Settings -> Pages -> Build and deployment -> Source**, select **GitHub Actions** (`https://itz-masood-ahmad.github.io/ZeroTracePDF/`).
   - `VITE_BASE_PATH` is automatically set to `/ZeroTracePDF/` inside `.github/workflows/deploy-pages.yml`.

3. **Configure Android Release Secrets (for Phase 4 Signed APK/AAB Releases):**
   - `ANDROID_KEYSTORE_BASE64`: Base64-encoded `.jks` signing keystore
   - `ANDROID_KEYSTORE_PASSWORD`: Keystore password
   - `ANDROID_KEY_ALIAS`: Signing key alias
   - `ANDROID_KEY_PASSWORD`: Signing key password

---

## 3. GitHub Pages Deployment Guardrails

1. **100 MB Per-File Limit (No Git LFS):** GitHub Pages does not serve Git LFS files. Our CI script (`scripts/ci/check-pages-limits.mjs`) fails the build if **any single file in `dist/` exceeds 45 MB** or total `dist/` exceeds **900 MB**.
2. **Subpath Safety:** Never hardcode `/assets/...` or `/workers/...`. Always use `import.meta.env.BASE_URL` and relative `./` paths.
3. **Cross-Origin Isolation & Offline PWA:** A unified Workbox Service Worker (`apps/web/src/sw.ts`) caches offline assets AND injects `COOP` / `COEP` headers in the browser so multi-threaded WASM (`SharedArrayBuffer`) runs cleanly on GitHub Pages with zero competing service worker registrations.
4. **Zero-Network Privacy Audit:** Playwright tests fail CI if any HTTP request leaves the local app origin while processing PDFs.
