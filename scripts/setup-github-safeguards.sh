#!/usr/bin/env bash
set -euo pipefail

# Applies GitHub branch protection rules, GitHub Pages Actions mode, and security settings
# for https://github.com/itz-masood-ahmad/ZeroTracePDF using GitHub CLI (gh).
# Prerequisite: gh auth login (with repo admin rights)

OWNER="itz-masood-ahmad"
REPO="ZeroTracePDF"

echo "Configuring GitHub Pages source to GitHub Actions..."
gh api --method POST "repos/${OWNER}/${REPO}/pages" -f build_type="workflow" 2>/dev/null || \
gh api --method PUT "repos/${OWNER}/${REPO}/pages" -f build_type="workflow"

echo "Protecting production branch (main)..."
gh api --method PUT "repos/${OWNER}/${REPO}/branches/main/protection" --input - <<'EOF'
{
  "required_status_checks": {
    "strict": true,
    "contexts": [
      "Lint, Typecheck & Unit Tests",
      "Subpath Build, Size Guard & Zero-Network E2E"
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "required_approving_review_count": 1
  },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
EOF

echo "Protecting integration branch (develop)..."
gh api --method PUT "repos/${OWNER}/${REPO}/branches/develop/protection" --input - <<'EOF'
{
  "required_status_checks": {
    "strict": true,
    "contexts": [
      "Lint, Typecheck & Unit Tests",
      "Subpath Build, Size Guard & Zero-Network E2E"
    ]
  },
  "enforce_admins": false,
  "required_pull_request_reviews": null,
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
EOF

echo "Safeguards applied successfully for ${OWNER}/${REPO}."
