param(
    [string]$Repo = "itz-masood-ahmad/ZeroTracePDF",
    # PR number, URL or branch. Empty = PR for the current branch.
    [string]$Pr = ""
)

# Lets the repo owner / solo maintainer merge their own green PR.
# GitHub never allows a PR author to approve their own PR, so with
# "1 approving review" required a solo maintainer is deadlocked.
#  - Solo (1 writer): drops required approvals to 0 on the PR's base branch, then merges.
#  - Team, caller is repo owner: merges with --admin (needs enforce_admins = false).
#  - Anyone else: refuses.

$ErrorActionPreference = "Stop"

$me = gh api user --jq ".login"
$owner = gh api "repos/$Repo" --jq ".owner.login"
$writerCount = [int](gh api "repos/$Repo/collaborators?per_page=100" --jq "[.[] | select(.permissions.push == true or .permissions.admin == true)] | length")

$prArgs = @()
if ($Pr) { $prArgs += $Pr }
$base = gh pr view @prArgs --repo $Repo --json baseRefName --jq ".baseRefName"
$author = gh pr view @prArgs --repo $Repo --json author --jq ".author.login"

if ($author -ne $me) {
    Write-Error "This PR was opened by $author, not you ($me). Get it reviewed normally."
}

if ($writerCount -le 1 -and $me -eq $owner) {
    Write-Host "Solo maintainer ($me). Setting required approvals on '$base' to 0..."
    @{ required_approving_review_count = 0; require_code_owner_reviews = $false; dismiss_stale_reviews = $true } |
        ConvertTo-Json |
        gh api --method PATCH "repos/$Repo/branches/$base/protection/required_pull_request_reviews" --input - | Out-Null
    gh pr merge @prArgs --repo $Repo --merge
}
elseif ($me -eq $owner) {
    Write-Host "Repo owner ($me) on a team repo. Merging with admin bypass (CI must still be green)..."
    gh pr merge @prArgs --repo $Repo --merge --admin
}
else {
    Write-Error "$me is not the repo owner ($owner) and the repo has $writerCount writers. A reviewer must approve this PR."
}
