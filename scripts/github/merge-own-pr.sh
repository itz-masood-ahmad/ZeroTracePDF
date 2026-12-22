#!/usr/bin/env bash
set -euo pipefail

# Lets the repo owner / solo maintainer merge their own green PR.
# GitHub never allows a PR author to approve their own PR, so with
# "1 approving review" required a solo maintainer is deadlocked.
#  - Solo (1 writer): drops required approvals to 0 on the PR's base branch, then merges.
#  - Team, caller is repo owner: merges with --admin (needs enforce_admins = false).
#  - Anyone else: refuses.
# Usage: scripts/merge-own-pr.sh [pr-number|url|branch]

REPO="itz-masood-ahmad/ZeroTracePDF"
PR_ARGS=()
if [ -n "${1:-}" ]; then PR_ARGS+=("$1"); fi

ME="$(gh api user --jq .login)"
OWNER="$(gh api "repos/${REPO}" --jq .owner.login)"
WRITER_COUNT="$(gh api "repos/${REPO}/collaborators?per_page=100" \
  --jq '[.[] | select(.permissions.push == true or .permissions.admin == true)] | length')"
BASE="$(gh pr view "${PR_ARGS[@]}" --repo "$REPO" --json baseRefName --jq .baseRefName)"
AUTHOR="$(gh pr view "${PR_ARGS[@]}" --repo "$REPO" --json author --jq .author.login)"

if [ "$AUTHOR" != "$ME" ]; then
  echo "This PR was opened by ${AUTHOR}, not you (${ME}). Get it reviewed normally." >&2
  exit 1
fi

if [ "$WRITER_COUNT" -le 1 ] && [ "$ME" = "$OWNER" ]; then
  echo "Solo maintainer (${ME}). Setting required approvals on '${BASE}' to 0..."
  gh api --method PATCH "repos/${REPO}/branches/${BASE}/protection/required_pull_request_reviews" --input - >/dev/null <<EOF
{ "required_approving_review_count": 0, "require_code_owner_reviews": false, "dismiss_stale_reviews": true }
EOF
  gh pr merge "${PR_ARGS[@]}" --repo "$REPO" --merge
elif [ "$ME" = "$OWNER" ]; then
  echo "Repo owner (${ME}) on a team repo. Merging with admin bypass (CI must still be green)..."
  gh pr merge "${PR_ARGS[@]}" --repo "$REPO" --merge --admin
else
  echo "${ME} is not the repo owner (${OWNER}) and the repo has ${WRITER_COUNT} writers. A reviewer must approve this PR." >&2
  exit 1
fi
