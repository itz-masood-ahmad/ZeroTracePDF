# Contributing to ZeroTracePDF

Thank you for contributing to [ZeroTracePDF](https://github.com/itz-masood-ahmad/ZeroTracePDF)! Every tool in this repository must uphold four core principles:

1. **100% Client-Side Processing** — never upload user files or require a backend/database.
2. **Zero Data Retention** — process documents strictly in volatile memory and terminate workers cleanly.
3. **Free & Permissive** — avoid paid SDKs or AGPL-only dependencies in the core stack.
4. **GitHub Pages Subpath Ready** — always resolve assets and routes via `import.meta.env.BASE_URL`.

## Branching & Pull Request Workflow

See [docs/DEVOPS.md](../docs/DEVOPS.md) for the full branching strategy (`main`, `develop`, `feature/*`, `fix/*`, `hotfix/*`, `release/*`). Note that this repository uses **SHA-256** Git object IDs (`git --version` **2.41+** recommended).

1. Branch from `develop`: `git checkout -b feature/<your-feature> develop`
2. Use Conventional Commits (`feat:`, `fix:`, `ci:`, `docs:`, `test:`, `chore:`).
3. Run verification locally before opening a PR:
   ```bash
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```
4. Open a [Pull Request](https://github.com/itz-masood-ahmad/ZeroTracePDF/pulls) targeting `develop` using the PR template, or share feedback in [GitHub Discussions](https://github.com/itz-masood-ahmad/ZeroTracePDF/discussions) / [Issues](https://github.com/itz-masood-ahmad/ZeroTracePDF/issues/new/choose).
