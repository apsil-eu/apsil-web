param(
    [switch]$Check
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ParentRoot = Split-Path -Parent $RepoRoot
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

# Canonical source precedence:
# 1. Sibling apsil-contracts*/design-tokens/tokens.css
# 2. packages\replay-core\assets\tokens.css (standalone public CI fallback)
$Candidates = New-Object System.Collections.Generic.List[string]
Get-ChildItem -LiteralPath $ParentRoot -Directory -Filter "apsil-contracts*" -ErrorAction SilentlyContinue |
    Sort-Object Name |
    ForEach-Object { $Candidates.Add((Join-Path $_.FullName "design-tokens/tokens.css")) }
$Candidates.Add((Join-Path $RepoRoot "packages/replay-core/assets/tokens.css"))

$SourcePath = $null
foreach ($cand in $Candidates) {
    if (Test-Path $cand) {
        $SourcePath = (Resolve-Path $cand).Path
        break
    }
}

if ($null -eq $SourcePath) {
    Write-Error "Source design tokens file not found in contracts sibling repo or packages/replay-core/assets/tokens.css"
    exit 1
}

$sourceRaw = [System.IO.File]::ReadAllText($SourcePath, $Utf8NoBom)
$normalized = $sourceRaw.Replace("`r`n", "`n").Replace("`r", "`n")

# Canonicalize font URLs to url("fonts/ first, then derive url("assets/fonts/ for site/portal
$baseFonts = [regex]::Replace($normalized, 'url\("(?:assets/)?fonts/', 'url("fonts/')
$siteFonts = $baseFonts.Replace('url("fonts/', 'url("assets/fonts/')

$Targets = @(
    @{ Path = (Join-Path $RepoRoot "packages/replay-core/assets/tokens.css"); Content = $baseFonts; Mode = 'url("fonts/' },
    @{ Path = (Join-Path $RepoRoot "apps/site/tokens.css");                   Content = $siteFonts; Mode = 'url("assets/fonts/' },
    @{ Path = (Join-Path $RepoRoot "apps/portal/tokens.css");                 Content = $siteFonts; Mode = 'url("assets/fonts/' }
)

$drifted = New-Object System.Collections.Generic.List[string]

foreach ($t in $Targets) {
    $targetPath = $t.Path
    $relTarget = $targetPath.Substring($RepoRoot.Length).TrimStart('\', '/')
    $expectedBytes = $Utf8NoBom.GetBytes($t.Content)
    $urlCount = ([regex]::Matches($t.Content, [regex]::Escape($t.Mode))).Count
    if ($urlCount -eq 0) {
        Write-Host "[WARN] No $($t.Mode) occurrences found in generated $relTarget"
    }

    if ($Check) {
        if (-not (Test-Path $targetPath)) {
            Write-Host "[FAIL] Missing target: $relTarget"
            $drifted.Add($relTarget)
            continue
        }
        $actualBytes = [System.IO.File]::ReadAllBytes($targetPath)
        $same = ($actualBytes.Length -eq $expectedBytes.Length)
        if ($same) {
            for ($i = 0; $i -lt $actualBytes.Length; $i++) {
                if ($actualBytes[$i] -ne $expectedBytes[$i]) {
                    $same = $false
                    break
                }
            }
        }
        if (-not $same) {
            Write-Host "[FAIL] Out of sync: $relTarget (run scripts/sync-design-tokens.ps1)"
            $drifted.Add($relTarget)
        }
        else {
            Write-Host "[OK]   In sync: $relTarget ($($actualBytes.Length) bytes, $urlCount font URL(s), LF, UTF-8 no BOM)"
        }
    }
    else {
        $targetDir = Split-Path -Parent $targetPath
        if (-not (Test-Path $targetDir)) {
            New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
        }
        [System.IO.File]::WriteAllBytes($targetPath, $expectedBytes)
        Write-Host "[SYNC] Wrote $relTarget ($($expectedBytes.Length) bytes, $urlCount font URL(s), LF, UTF-8 no BOM)"
    }
}

$relSource = $SourcePath
if ($Check) {
    if ($drifted.Count -gt 0) {
        Write-Host "[FAIL] Design tokens drift detected in: $($drifted -join ', ')"
        exit 1
    }
    Write-Host "[PASS] All 3 design token targets are synchronized with $relSource"
}
else {
    Write-Host "[DONE] Synchronized $($Targets.Count) design token target(s) from $relSource."
}
exit 0
