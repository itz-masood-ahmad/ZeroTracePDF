#!/usr/bin/env bash
set -euo pipefail

# Applies GitHub branch protection rules, GitHub Pages Actions mode, and security settings
# for https://github.com/itz-masood-ahmad/ZeroTracePDF using GitHub CLI (gh).
# Prerequisite: gh auth login (with repo admin rights)
# Optional flag: --strict-team (enforces 1 approval + CODEOWNER even for admins)

OWNER="itz-masood-ahmad"
REPO="ZeroTracePDF"
FORCE_TEAM_STRICT=false

if [ "${1:-}" = "--strict-team" ]; then
  FORCE_TEAM_STRICT=true
fi

# Count collaborators with push/admin access (excludes external fork contributors).
WRITER_COUNT="$(gh api "repos/${OWNER}/${REPO}/collaborators?per_page=100" \
  --jq '[.[] | select(.permissions.push == true or .permissions.admin == true)] | length' 2>/dev/null || echo 1)"
if ! [[ "$WRITER_COUNT" =~ ^[0-9]+$ ]]; then
  WRITER_COUNT=1
fi

if [ "$FORCE_TEAM_STRICT" = "true" ]; then
  echo "Strict team mode enabled (${WRITER_COUNT} writers): requiring 1 approval + CODEOWNER + CI even for admins."
  MAIN_ENFORCE_ADMINS=true
  MAIN_APPROVALS=1
  MAIN_CODE_OWNER=true
  DEVELOP_APPROVALS=1
elif [ "$WRITER_COUNT" -le 1 ]; then
  echo "Solo maintainer detected (${WRITER_COUNT} writer): requiring PR + CI on main with 0 approving reviews so you can merge your own green PRs."
  MAIN_ENFORCE_ADMINS=true
  MAIN_APPROVALS=0
  MAIN_CODE_OWNER=false
  DEVELOP_APPROVALS=0
else
  echo "Team repository detected (${WRITER_COUNT} writers): requiring 1 approval + CODEOWNER for contributors; repo admin can merge via 'gh pr merge --admin --merge'."
  MAIN_ENFORCE_ADMINS=false
  MAIN_APPROVALS=1
  MAIN_CODE_OWNER=true
  DEVELOP_APPROVALS=1
fi

echo "Configuring GitHub Pages source to GitHub Actions..."
gh api --method POST "repos/${OWNER}/${REPO}/pages" -f build_type="workflow" 2>/dev/null || \
gh api --method PUT "repos/${OWNER}/${REPO}/pages" -f build_type="workflow"

echo "Protecting production branch (main)..."
gh api --method PUT "repos/${OWNER}/${REPO}/branches/main/protection" --input - <<EOF
{
  "required_status_checks": {
    "strict": true,
    "contexts": [
      "Lint, Typecheck & Unit Tests",
      "Subpath Build, Size Guard & Zero-Network E2E"
    ]
  },
  "enforce_admins": ${MAIN_ENFORCE_ADMINS},
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": ${MAIN_CODE_OWNER},
    "required_approving_review_count": ${MAIN_APPROVALS}
  },
  "restrictions": null,
  "required_conversation_resolution": true,
  "allow_force_pushes": false,
  "allow_deletions": false
}
EOF

echo "Protecting integration branch (develop)..."
gh api --method PUT "repos/${OWNER}/${REPO}/branches/develop/protection" --input - <<EOF
{
  "required_status_checks": {
    "strict": true,
    "contexts": [
      "Lint, Typecheck & Unit Tests",
      "Subpath Build, Size Guard & Zero-Network E2E"
    ]
  },
  "enforce_admins": false,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": false,
    "required_approving_review_count": ${DEVELOP_APPROVALS}
  },
  "restrictions": null,
  "required_conversation_resolution": true,
  "allow_force_pushes": false,
  "allow_deletions": false
}
EOF

echo "Safeguards applied successfully for ${OWNER}/${REPO}."
