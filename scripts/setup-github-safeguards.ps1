param(
    [string]$Repo = "itz-masood-ahmad/ZeroTracePDF"
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    Write-Error "GitHub CLI (gh) is required. Install from https://cli.github.com/ and run 'gh auth login'."
}

Write-Host "Checking GitHub CLI authentication..."
gh auth status | Out-Null

Write-Host "Configuring GitHub Pages (GitHub Actions workflow source) for $Repo..."
$pagesPayload = @{ build_type = "workflow" } | ConvertTo-Json -Depth 5
$existingPages = $false
try {
    gh api "repos/$Repo/pages" 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
        $existingPages = $true
    }
}
catch {
    $existingPages = $false
}

if ($existingPages) {
    $pagesPayload | gh api --method PUT "repos/$Repo/pages" -H "Accept: application/vnd.github+json" --input - | Out-Null
}
else {
    $pagesPayload | gh api --method POST "repos/$Repo/pages" -H "Accept: application/vnd.github+json" --input - | Out-Null
}

Write-Host "Protecting 'main' (production) branch on $Repo..."
$mainProtection = @{
    required_status_checks = @{
        strict   = $true
        contexts = @(
            "Lint, Typecheck & Unit Tests",
            "Subpath Build, Size Guard & Zero-Network E2E"
        )
    }
    enforce_admins               = $true
    required_pull_request_reviews = @{
        dismiss_stale_reviews           = $true
        require_code_owner_reviews      = $true
        required_approving_review_count = 1
    }
    restrictions                     = $null
    required_linear_history          = $false
    allow_force_pushes               = $false
    allow_deletions                  = $false
    required_conversation_resolution = $true
} | ConvertTo-Json -Depth 10

$mainProtection | gh api --method PUT "repos/$Repo/branches/main/protection" -H "Accept: application/vnd.github+json" --input - | Out-Null

Write-Host "Protecting 'develop' (integration) branch on $Repo..."
$developProtection = @{
    required_status_checks = @{
        strict   = $true
        contexts = @(
            "Lint, Typecheck & Unit Tests",
            "Subpath Build, Size Guard & Zero-Network E2E"
        )
    }
    enforce_admins               = $false
    required_pull_request_reviews = @{
        dismiss_stale_reviews           = $true
        require_code_owner_reviews      = $false
        required_approving_review_count = 1
    }
    restrictions                     = $null
    required_linear_history          = $false
    allow_force_pushes               = $false
    allow_deletions                  = $false
    required_conversation_resolution = $true
} | ConvertTo-Json -Depth 10

$developProtection | gh api --method PUT "repos/$Repo/branches/develop/protection" -H "Accept: application/vnd.github+json" --input - | Out-Null

Write-Host "Done! GitHub Pages and branch protections are active on $Repo."
