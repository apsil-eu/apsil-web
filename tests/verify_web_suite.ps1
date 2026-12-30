param(
    [string]$EdgePath = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    [string]$Page = "",
    [switch]$SkipApiSmoke
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$CicLiveHtmlPath = Join-Path $RepoRoot "restricted/web-cic/cic-live.html"
$CicLiveJsPath = Join-Path $RepoRoot "restricted/web-cic/cic-live.js"
$CicLiveDir = Join-Path $RepoRoot "restricted/web-cic"
$HasCicLive = Test-Path $CicLiveHtmlPath

# --- Configurable gates evolved by lots W1..W5 ---
$StrictResponsivePages = @("site", "security", "packs", "portal")
$AllPages = @("site", "security", "packs", "portal")
if ($HasCicLive) {
    $StrictResponsivePages += "cic-live"
    $AllPages += "cic-live"
}

$ExplicitPageMode = -not [string]::IsNullOrWhiteSpace($Page)
$SelectedPages = @()
if ($ExplicitPageMode) {
    foreach ($part in ($Page -split ",")) {
        $p = $part.Trim().ToLowerInvariant()
        if ([string]::IsNullOrWhiteSpace($p)) { continue }
        if ($p -eq "cic-live" -and -not $HasCicLive) {
            throw "Page 'cic-live' requires restricted/web-cic/cic-live.html (absent in public mirror builds). Allowed values: $($AllPages -join ', ')"
        }
        if ($AllPages -notcontains $p) {
            throw "Invalid -Page value '$p'. Allowed values: $($AllPages -join ', ')"
        }
        if ($SelectedPages -notcontains $p) {
            $SelectedPages += $p
        }
    }
    if ($SelectedPages.Count -eq 0) {
        throw "No valid page names provided in -Page '$Page'"
    }
}
else {
    $SelectedPages = $AllPages
}

$Failures = New-Object System.Collections.Generic.List[string]
$Warnings = New-Object System.Collections.Generic.List[string]

function Add-Failure {
    param([string]$Message)
    Write-Host "[FAIL] $Message"
    $Failures.Add($Message)
}

function Add-Warning {
    param([string]$Message)
    Write-Host "[WARN] $Message"
    $Warnings.Add($Message)
}

function Write-Pass {
    param([string]$Message)
    Write-Host "[PASS] $Message"
}

function Get-RelativePath {
    param([string]$FullPath)
    return $FullPath.Substring($RepoRoot.Length).TrimStart('\', '/')
}

function Strip-CodeComments {
    param([string]$Text, [string]$Extension)
    if ($Extension -eq ".html") {
        return [regex]::Replace($Text, '<!--[\s\S]*?-->', '')
    }
    elseif ($Extension -eq ".css") {
        return [regex]::Replace($Text, '/\*[\s\S]*?\*/', '')
    }
    elseif ($Extension -eq ".js") {
        $noBlock = [regex]::Replace($Text, '/\*[\s\S]*?\*/', '')
        $lines = $noBlock -split "`r?`n"
        $cleaned = New-Object System.Collections.Generic.List[string]
        foreach ($ln in $lines) {
            if ($ln -match '^\s*//') {
                $cleaned.Add("")
            }
            else {
                $cleaned.Add([regex]::Replace($ln, '(?<!:)//.*$', ''))
            }
        }
        return ($cleaned -join "`n")
    }
    return $Text
}

Write-Host "=== APSIL WEB SUITE VERIFICATION ==="
Write-Host "Pages selected: $($SelectedPages -join ', ') (explicit=$ExplicitPageMode)"
Write-Host ""

# ==============================================================================
# 1. STATIC AUDIT
# ==============================================================================
Write-Host "--- [1/2] Static Audit ---"

$HtmlFiles = @(
    @{ Name = "site";       Rel = "apps/site/index.html";             RequireConnectNone = $true },
    @{ Name = "security";   Rel = "apps/site/security.html";          RequireConnectNone = $true },
    @{ Name = "packs";      Rel = "apps/site/packs.html";             RequireConnectNone = $true },
    @{ Name = "portal";     Rel = "apps/portal/index.html";           RequireConnectNone = $false }
)
if ($HasCicLive) {
    $HtmlFiles += @{ Name = "cic-live"; Rel = "restricted/web-cic/cic-live.html"; RequireConnectNone = $false }
}

# 1a. CSP meta, inline style=, duplicate IDs
foreach ($entry in $HtmlFiles) {
    $full = Join-Path $RepoRoot $entry.Rel
    if (-not (Test-Path $full)) {
        Add-Failure "Missing HTML file: $($entry.Rel)"
        continue
    }
    $raw = [System.IO.File]::ReadAllText($full, [System.Text.Encoding]::UTF8)

    $cspMatch = [regex]::Match($raw, '<meta\s+http-equiv\s*=\s*"Content-Security-Policy"\s+content\s*=\s*"([^"]+)"', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    if (-not $cspMatch.Success) {
        Add-Failure "Missing Content-Security-Policy meta tag in $($entry.Rel)"
    }
    else {
        $cspVal = $cspMatch.Groups[1].Value
        if ($entry.RequireConnectNone -and ($cspVal -notmatch "connect-src\s+'none'")) {
            Add-Failure "CSP missing connect-src 'none' in $($entry.Rel)"
        }
        elseif ($cspVal -notmatch "default-src\s+'self'" -or $cspVal -notmatch "script-src\s+'self'" -or $cspVal -notmatch "style-src\s+'self'") {
            Add-Failure "CSP weakened in $($entry.Rel): $cspVal"
        }
        else {
            Write-Pass "CSP intact: $($entry.Rel)"
        }
    }

    $noComments = Strip-CodeComments -Text $raw -Extension ".html"
    $styleAttrMatches = [regex]::Matches($noComments, '\sstyle\s*=\s*["'']', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    if ($styleAttrMatches.Count -gt 0) {
        Add-Failure "Found $($styleAttrMatches.Count) inline HTML style= attribute(s) in $($entry.Rel)"
    }
    else {
        Write-Pass "0 inline style=: $($entry.Rel)"
    }

    $idMatches = [regex]::Matches($noComments, '\bid\s*=\s*"([^"]+)"')
    $idList = New-Object System.Collections.Generic.List[string]
    foreach ($im in $idMatches) {
        $idList.Add($im.Groups[1].Value)
    }
    $dups = $idList | Group-Object | Where-Object { $_.Count -gt 1 }
    if ($dups) {
        $dupSummary = ($dups | ForEach-Object { "$($_.Name)($($_.Count))" }) -join ", "
        Add-Failure "Duplicate IDs in $($entry.Rel): $dupSummary"
    }
    else {
        Write-Pass "0 duplicate IDs ($($idList.Count) total): $($entry.Rel)"
    }
}

# 1b. JS .style. mutations
$JsStyleFiles = @()
$JsStyleFiles += Get-ChildItem -Path (Join-Path $RepoRoot "apps/site") -Filter "*.js" -File
$JsStyleFiles += Get-ChildItem -Path (Join-Path $RepoRoot "apps/portal") -Filter "*.js" -File
if ($HasCicLive -and (Test-Path $CicLiveJsPath)) {
    $JsStyleFiles += Get-Item -Path $CicLiveJsPath
}

foreach ($jf in $JsStyleFiles) {
    $rel = Get-RelativePath $jf.FullName
    $raw = [System.IO.File]::ReadAllText($jf.FullName, [System.Text.Encoding]::UTF8)
    $clean = Strip-CodeComments -Text $raw -Extension ".js"
    $hits = [regex]::Matches($clean, '(?<!fill|stroke)\.style\.')
    if ($hits.Count -gt 0) {
        Add-Failure "Found $($hits.Count) JS .style. mutation(s) in $rel"
    }
    else {
        Write-Pass "0 JS .style.: $rel"
    }
}

# 1c. Public vs Restricted isolation
$IsolationPattern = 'restricted/|api-live|web-cic|FEATURE_LIVE_RELAY|FEATURE_UPLOAD_30HZ|FEATURE_DEBRIEF_SHARE'
$PublicDirs = @(
    (Join-Path $RepoRoot "apps/site"),
    (Join-Path $RepoRoot "apps/portal"),
    (Join-Path $RepoRoot "packages/replay-core")
)
$IsolationLeakCount = 0
foreach ($dir in $PublicDirs) {
    $files = Get-ChildItem -Path $dir -File -Recurse -Include *.html,*.css,*.js,*.json,*.md,*.svg
    foreach ($f in $files) {
        $m = Select-String -Path $f.FullName -Pattern $IsolationPattern
        if ($m) {
            foreach ($hit in $m) {
                Add-Failure "Isolation leak in $(Get-RelativePath $f.FullName):$($hit.LineNumber): $($hit.Line.Trim())"
                $IsolationLeakCount++
            }
        }
    }
}
$ApiFiles = Get-ChildItem -Path (Join-Path $RepoRoot "apps/api") -File -Recurse -Filter "*.cs"
foreach ($af in $ApiFiles) {
    $m = Select-String -Path $af.FullName -Pattern 'restricted/|api-live|web-cic'
    if ($m) {
        foreach ($hit in $m) {
            Add-Failure "API isolation leak in $(Get-RelativePath $af.FullName):$($hit.LineNumber): $($hit.Line.Trim())"
            $IsolationLeakCount++
        }
    }
}
if ($IsolationLeakCount -eq 0) {
    Write-Pass "0 isolation leaks across apps/site, apps/portal, packages/replay-core, apps/api/*.cs"
}

# 1d. External loaded resources & forbidden network APIs
$ResourceDirs = @(
    (Join-Path $RepoRoot "apps/site"),
    (Join-Path $RepoRoot "apps/portal")
)
if ($HasCicLive -and (Test-Path $CicLiveDir)) {
    $ResourceDirs += $CicLiveDir
}
$ExternalLeakCount = 0
$HtmlExtPattern = '<(?:script|img|iframe|source|video|audio)\b[^>]*\bsrc\s*=\s*["'']https?://|<link\b[^>]*\bhref\s*=\s*["'']https?://'
$CssExtPattern = 'url\(\s*["'']?https?://|@import\s+(?:url\(\s*)?["'']?https?://'
$JsExtPattern = '(?:src|href)\s*=\s*["'']https?://'

foreach ($dir in $ResourceDirs) {
    $files = Get-ChildItem -Path $dir -File -Recurse -Include *.html,*.css,*.js
    foreach ($f in $files) {
        $ext = $f.Extension.ToLowerInvariant()
        $rel = Get-RelativePath $f.FullName
        $raw = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)
        $clean = Strip-CodeComments -Text $raw -Extension $ext

        $matches = $null
        if ($ext -eq ".html") {
            $matches = [regex]::Matches($clean, $HtmlExtPattern, [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
        }
        elseif ($ext -eq ".css") {
            $matches = [regex]::Matches($clean, $CssExtPattern, [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
        }
        elseif ($ext -eq ".js") {
            $matches = [regex]::Matches($clean, $JsExtPattern, [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
        }
        if ($null -ne $matches -and $matches.Count -gt 0) {
            foreach ($mm in $matches) {
                Add-Failure "External loaded resource in $rel : $($mm.Value)"
                $ExternalLeakCount++
            }
        }
    }
}
if ($ExternalLeakCount -eq 0) {
    Write-Pass "0 external loaded resources across HTML/CSS/JS"
}

$NoNetFiles = @()
$NoNetFiles += Get-ChildItem -Path (Join-Path $RepoRoot "apps/site") -Filter "*.js" -File
$NoNetHits = 0
foreach ($nf in $NoNetFiles) {
    $rel = Get-RelativePath $nf.FullName
    $raw = [System.IO.File]::ReadAllText($nf.FullName, [System.Text.Encoding]::UTF8)
    $clean = Strip-CodeComments -Text $raw -Extension ".js"
    $m = [regex]::Matches($clean, '\bfetch\s*\(|XMLHttpRequest|\bWebSocket\s*\(')
    if ($m.Count -gt 0) {
        Add-Failure "Forbidden network API call ($($m.Count) hit(s)) in $rel"
        $NoNetHits += $m.Count
    }
}
if ($NoNetHits -eq 0) {
    Write-Pass "0 fetch/XHR/WebSocket calls in apps/site/*.js"
}

# 1e. Design token sync check
$SyncScript = Join-Path $RepoRoot "scripts/sync-design-tokens.ps1"
if (-not (Test-Path $SyncScript)) {
    Add-Failure "Missing scripts/sync-design-tokens.ps1"
}
else {
    & powershell -ExecutionPolicy Bypass -File $SyncScript -Check
    if ($LASTEXITCODE -ne 0) {
        Add-Failure "scripts/sync-design-tokens.ps1 -Check failed"
    }
    else {
        Write-Pass "scripts/sync-design-tokens.ps1 -Check"
    }
}

# 1f. D-PUB-06 Version sync & anti-hardcoded-version guardrail
$SyncVerScript = Join-Path $RepoRoot "scripts/Sync-Versions.ps1"
if (-not (Test-Path $SyncVerScript)) {
    Add-Failure "Missing scripts/Sync-Versions.ps1"
}
else {
    & powershell -ExecutionPolicy Bypass -File $SyncVerScript -Check
    if ($LASTEXITCODE -ne 0) {
        Add-Failure "scripts/Sync-Versions.ps1 -Check failed"
    }
    else {
        Write-Pass "scripts/Sync-Versions.ps1 -Check"
    }
}

$HardVerFiles = @()
$HardVerFiles += Get-ChildItem -Path (Join-Path $RepoRoot "apps/site") -File -Include *.html,*.js | Where-Object { $_.Name -ne "release-info.js" }
$HardVerFiles += Get-ChildItem -Path (Join-Path $RepoRoot "apps/portal") -File -Include *.html,*.js | Where-Object { $_.Name -ne "release-info.js" }
$HardVerHits = 0
foreach ($hf in $HardVerFiles) {
    $rel = Get-RelativePath $hf.FullName
    $raw = [System.IO.File]::ReadAllText($hf.FullName, [System.Text.Encoding]::UTF8)
    $clean = Strip-CodeComments -Text $raw -Extension $hf.Extension.ToLowerInvariant()
    $vm = [regex]::Matches($clean, '\bv0\.\d+\.\d+(?:\.\d+)?\b')
    if ($vm.Count -gt 0) {
        foreach ($hit in $vm) {
            Add-Failure "D-PUB-06 hardcoded version '$($hit.Value)' in $rel"
            $HardVerHits++
        }
    }
}
if ($HardVerHits -eq 0) {
    Write-Pass "0 hardcoded v0.x.y versions in apps/site and apps/portal"
}

# 1g. Verify CSS classes used in apps/site/packs.html exist in tokens.css or site.css
$PacksHtml = [System.IO.File]::ReadAllText((Join-Path $RepoRoot "apps/site/packs.html"), [System.Text.Encoding]::UTF8)
$PacksCss = ([System.IO.File]::ReadAllText((Join-Path $RepoRoot "apps/site/tokens.css"), [System.Text.Encoding]::UTF8)) + "`n" + ([System.IO.File]::ReadAllText((Join-Path $RepoRoot "apps/site/site.css"), [System.Text.Encoding]::UTF8))
$PacksClassSet = New-Object 'System.Collections.Generic.HashSet[string]'
foreach ($cm in [regex]::Matches((Strip-CodeComments -Text $PacksHtml -Extension ".html"), '\bclass\s*=\s*"([^"]+)"')) {
    foreach ($tok in ($cm.Groups[1].Value -split '\s+')) {
        if (-not [string]::IsNullOrWhiteSpace($tok)) { [void]$PacksClassSet.Add($tok) }
    }
}
$MissingPacksClasses = New-Object System.Collections.Generic.List[string]
foreach ($cls in $PacksClassSet) {
    if ($PacksCss -notmatch ('\.' + [regex]::Escape($cls) + '(?![A-Za-z0-9_-])')) {
        $MissingPacksClasses.Add($cls)
    }
}
if ($MissingPacksClasses.Count -gt 0) {
    Add-Failure "Undefined CSS class(es) in apps/site/packs.html: $($MissingPacksClasses -join ', ')"
}
else {
    Write-Pass "All $($PacksClassSet.Count) CSS classes in apps/site/packs.html defined in tokens.css/site.css"
}

# 1h. Parity check fanmade_pack_sha256 in release-info.js vs release-manifest.json
$ManifestCand = Join-Path $RepoRoot "release-manifest.json"
$ReleaseInfoPath = Join-Path $RepoRoot "apps/site/release-info.js"
if ((Test-Path $ManifestCand) -and (Test-Path $ReleaseInfoPath)) {
    $manObj = ([System.IO.File]::ReadAllText($ManifestCand, [System.Text.Encoding]::UTF8)) | ConvertFrom-Json
    $relJs = [System.IO.File]::ReadAllText($ReleaseInfoPath, [System.Text.Encoding]::UTF8)
    if ($relJs.IndexOf([string]$manObj.fanmade_pack_sha256, [System.StringComparison]::Ordinal) -lt 0) {
        Add-Failure "fanmade_pack_sha256 mismatch between release-manifest.json and apps/site/release-info.js"
    }
    else {
        Write-Pass "fanmade_pack_sha256 parity verified between release-manifest.json and release-info.js"
    }
}

# 1i. Assert zero legacy ../portal/index.html#replay links in apps/site/*.html
$LegacyReplayHits = Select-String -Path (Join-Path $RepoRoot "apps/site/*.html") -Pattern 'portal/index\.html#replay' -ErrorAction SilentlyContinue
if ($LegacyReplayHits) {
    foreach ($lh in $LegacyReplayHits) {
        Add-Failure "Legacy replay link in $(Get-RelativePath $lh.Path):$($lh.LineNumber): $($lh.Line.Trim())"
    }
}
else {
    Write-Pass "0 legacy ../portal/index.html#replay links in apps/site/*.html"
}

# 1j. Assert zero native window.confirm/window.prompt in apps/portal/*.js
$NativeDialogHits = Select-String -Path (Join-Path $RepoRoot "apps/portal/*.js") -Pattern '\bwindow\.(confirm|prompt)\s*\(' -ErrorAction SilentlyContinue
if ($NativeDialogHits) {
    foreach ($nh in $NativeDialogHits) {
        Add-Failure "Native popup call in $(Get-RelativePath $nh.Path):$($nh.LineNumber): $($nh.Line.Trim())"
    }
}
else {
    Write-Pass "0 window.confirm/window.prompt calls in apps/portal/*.js"
}

# 1k. public-local Apsil.Api smoke test (InMemoryAuthStore)
if (-not $SkipApiSmoke) {
    $SmokeScript = Join-Path $PSScriptRoot "smoke_api_public_local.ps1"
    if (-not (Test-Path $SmokeScript)) {
        Add-Failure "Missing tests/smoke_api_public_local.ps1"
    }
    else {
        Write-Host ""
        Write-Host "--- [API Smoke] public-local Apsil.Api ---"
        & powershell -ExecutionPolicy Bypass -File $SmokeScript
        if ($LASTEXITCODE -ne 0) {
            Add-Failure "tests/smoke_api_public_local.ps1 failed (exit $LASTEXITCODE)"
        }
        else {
            Write-Pass "tests/smoke_api_public_local.ps1"
        }
    }
}

Write-Host ""
Write-Host "--- [2/2] Edge Headless + CDP Audit ---"

if (-not (Test-Path $EdgePath)) {
    Add-Failure "Microsoft Edge executable not found at $EdgePath"
    Write-Host ""
    Write-Host "SUMMARY: $($Failures.Count) failure(s), $($Warnings.Count) warning(s)"
    exit 1
}

$NodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($null -eq $NodeCmd) {
    Add-Failure "Node.js executable not found in PATH"
    Write-Host ""
    Write-Host "SUMMARY: $($Failures.Count) failure(s), $($Warnings.Count) warning(s)"
    exit 1
}

function Get-FreeTcpPort {
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
    $listener.Start()
    $port = ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
    $listener.Stop()
    return $port
}

$HttpPort = Get-FreeTcpPort
$CdpPort = Get-FreeTcpPort
if ($CdpPort -eq $HttpPort) { $CdpPort = Get-FreeTcpPort }

$TempGuid = [Guid]::NewGuid().ToString("N")
$TempUserDataDir = Join-Path $env:TEMP ("apsil_edge_suite_" + $TempGuid)
$TempServerJs = Join-Path $env:TEMP ("apsil_suite_server_" + $TempGuid + ".js")
New-Item -ItemType Directory -Path $TempUserDataDir -Force | Out-Null

$RepoRootJson = ($RepoRoot.Replace('\', '/')) | ConvertTo-Json -Compress
$ServerScriptContent = @"
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = $RepoRootJson;
const PORT = $HttpPort;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon'
};

const MOUNTS = [
  ['/cic-live/assets/', path.join(ROOT, 'packages', 'replay-core', 'assets')],
  ['/cic-live/replay-core/', path.join(ROOT, 'packages', 'replay-core')],
  ['/cic-live/', path.join(ROOT, 'restricted', 'web-cic')],
  ['/restricted/web-cic/', path.join(ROOT, 'restricted', 'web-cic')],
  ['/packages/replay-core/', path.join(ROOT, 'packages', 'replay-core')],
  ['/apps/site/', path.join(ROOT, 'apps', 'site')],
  ['/apps/portal/', path.join(ROOT, 'apps', 'portal')]
];

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (urlPath.startsWith('/api/')) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'offline_demo' }));
    return;
  }
  let targetFile = null;
  for (const [prefix, dir] of MOUNTS) {
    if (urlPath.startsWith(prefix)) {
      const rel = urlPath.slice(prefix.length);
      const candidate = path.resolve(dir, rel || 'index.html');
      if (candidate.startsWith(path.resolve(dir) + path.sep) || candidate === path.resolve(dir)) {
        targetFile = candidate;
        break;
      }
    }
  }
  if (!targetFile || !fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found: ' + urlPath);
    return;
  }
  const ext = path.extname(targetFile).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(targetFile).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write('READY:' + PORT + '\n');
});
"@
[System.IO.File]::WriteAllText($TempServerJs, $ServerScriptContent, (New-Object System.Text.UTF8Encoding($false)))

$script:CdpCmdId = 0
$script:CdpErrors = New-Object System.Collections.Generic.List[string]
$script:CurrentPage = ""

function Should-IgnoreNetworkError {
    param([string]$Text, [string]$Url)
    if ($script:CurrentPage -eq "portal") {
        if (($Url -match '/api/' -or $Text -match '/api/') -and ($Text -match '404|503')) {
            return $true
        }
        if ($Text -match 'status of (404|503)' -and ($Url -eq "" -or $Url -match '/api/')) {
            return $true
        }
    }
    if ($script:CurrentPage -eq "cic-live") {
        if ($Text -match "directive 'frame-ancestors' is ignored when delivered via a <meta> element") {
            return $true
        }
    }
    return $false
}

function Send-CdpCommand {
    param(
        [System.Net.WebSockets.ClientWebSocket]$WebSocket,
        [string]$Method,
        [hashtable]$Params = @{}
    )

    $script:CdpCmdId++
    $cmdId = $script:CdpCmdId
    $payloadObj = @{
        id = $cmdId
        method = $Method
        params = $Params
    }
    $json = $payloadObj | ConvertTo-Json -Depth 12 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $seg = New-Object System.ArraySegment[byte]($bytes, 0, $bytes.Length)
    $WebSocket.SendAsync($seg, [System.Net.WebSockets.WebSocketMessageType]::Text, $true, [System.Threading.CancellationToken]::None).GetAwaiter().GetResult() | Out-Null

    $recvBuf = New-Object byte[] 65536
    $deadline = [DateTime]::UtcNow.AddSeconds(30)

    while ([DateTime]::UtcNow -lt $deadline) {
        $ms = New-Object System.IO.MemoryStream
        try {
            do {
                $rSeg = New-Object System.ArraySegment[byte]($recvBuf, 0, $recvBuf.Length)
                $res = $WebSocket.ReceiveAsync($rSeg, [System.Threading.CancellationToken]::None).GetAwaiter().GetResult()
                if ($res.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) {
                    throw "CDP WebSocket closed unexpectedly while waiting for $Method"
                }
                if ($res.Count -gt 0) {
                    $ms.Write($recvBuf, 0, $res.Count)
                }
            } while (-not $res.EndOfMessage)

            $msgText = [System.Text.Encoding]::UTF8.GetString($ms.ToArray())
        }
        finally {
            $ms.Dispose()
        }

        if ([string]::IsNullOrWhiteSpace($msgText)) { continue }
        $msg = $msgText | ConvertFrom-Json

        if ($null -ne $msg.PSObject.Properties["method"]) {
            $evtMethod = $msg.method
            if ($evtMethod -eq "Runtime.exceptionThrown") {
                $desc = $msg.params.exceptionDetails.text
                if ($msg.params.exceptionDetails.exception -and $msg.params.exceptionDetails.exception.description) {
                    $desc = $msg.params.exceptionDetails.exception.description
                }
                $script:CdpErrors.Add("Runtime.exceptionThrown: $desc")
            }
            elseif ($evtMethod -eq "Runtime.consoleAPICalled" -and $msg.params.type -eq "error") {
                $argsText = ""
                if ($msg.params.args) {
                    $parts = @()
                    foreach ($a in $msg.params.args) {
                        if ($null -ne $a.value) { $parts += [string]$a.value }
                        elseif ($null -ne $a.description) { $parts += [string]$a.description }
                    }
                    $argsText = ($parts -join " ")
                }
                if (-not (Should-IgnoreNetworkError -Text $argsText -Url "")) {
                    $script:CdpErrors.Add("console.error: $argsText")
                }
            }
            elseif ($evtMethod -eq "Log.entryAdded" -and $msg.params.entry.level -eq "error") {
                $entryText = [string]$msg.params.entry.text
                $entryUrl = ""
                if ($null -ne $msg.params.entry.PSObject.Properties["url"]) {
                    $entryUrl = [string]$msg.params.entry.url
                }
                if (-not (Should-IgnoreNetworkError -Text $entryText -Url $entryUrl)) {
                    $script:CdpErrors.Add("Log.error ($entryUrl): $entryText")
                }
            }
            continue
        }

        if ($null -ne $msg.PSObject.Properties["id"] -and [int]$msg.id -eq $cmdId) {
            if ($null -ne $msg.PSObject.Properties["error"]) {
                throw "CDP error in $Method`: $($msg.error.message)"
            }
            return $msg.result
        }
    }

    throw "Timed out waiting for CDP response to $Method (id=$cmdId)"
}

function Invoke-Js {
    param(
        [System.Net.WebSockets.ClientWebSocket]$WebSocket,
        [string]$Expression,
        [switch]$AllowNull
    )

    $res = Send-CdpCommand -WebSocket $WebSocket -Method "Runtime.evaluate" -Params @{
        expression = $Expression
        returnByValue = $true
        awaitPromise = $true
    }

    if ($null -ne $res.PSObject.Properties["exceptionDetails"]) {
        $exDesc = $res.exceptionDetails.text
        if ($res.exceptionDetails.exception -and $res.exceptionDetails.exception.description) {
            $exDesc = $res.exceptionDetails.exception.description
        }
        throw "JS evaluation exception: $exDesc"
    }

    if ($null -eq $res.result) {
        if ($AllowNull) { return $null }
        throw "JS evaluation returned null result"
    }

    if ($null -ne $res.result.PSObject.Properties["value"]) {
        return $res.result.value
    }
    if ($AllowNull) { return $null }
    return $null
}

$PageSpecs = @{
    "site"       = @{ Url = "http://127.0.0.1:$HttpPort/apps/site/index.html";             Mobile = $true }
    "security"   = @{ Url = "http://127.0.0.1:$HttpPort/apps/site/security.html";          Mobile = $true }
    "packs"      = @{ Url = "http://127.0.0.1:$HttpPort/apps/site/packs.html";             Mobile = $true }
    "portal"     = @{ Url = "http://127.0.0.1:$HttpPort/apps/portal/index.html";           Mobile = $true }
}
if ($HasCicLive) {
    $PageSpecs["cic-live"] = @{ Url = "http://127.0.0.1:$HttpPort/cic-live/cic-live.html"; Mobile = $false }
}

$nodeProc = $null
$edgeProc = $null
$ws = $null

try {
    # Start local Node.js static server
    $nodeProc = Start-Process -FilePath $NodeCmd.Source -ArgumentList "`"$TempServerJs`"" -PassThru -WindowStyle Hidden
    $srvDeadline = [DateTime]::UtcNow.AddSeconds(10)
    $srvReady = $false
    while ([DateTime]::UtcNow -lt $srvDeadline) {
        try {
            $tcp = New-Object System.Net.Sockets.TcpClient
            $tcp.Connect("127.0.0.1", $HttpPort)
            $tcp.Close()
            $srvReady = $true
            break
        }
        catch {
            Start-Sleep -Milliseconds 100
        }
    }
    if (-not $srvReady) {
        throw "Local Node.js HTTP server failed to start on 127.0.0.1:$HttpPort"
    }
    Write-Host "[HTTP] Ephemeral server ready at http://127.0.0.1:$HttpPort"

    # Launch headless Edge
    $edgeArgs = @(
        "--headless",
        "--window-size=1440,900",
        "--no-sandbox",
        "--no-first-run",
        "--disable-gpu-sandbox",
        "--enable-webgl",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--remote-debugging-port=$CdpPort",
        "--user-data-dir=`"$TempUserDataDir`"",
        "about:blank"
    )
    $edgeProc = Start-Process -FilePath $EdgePath -ArgumentList ($edgeArgs -join " ") -PassThru -WindowStyle Hidden

    $wsUrl = $null
    $pollDeadline = [DateTime]::UtcNow.AddSeconds(15)
    while ([DateTime]::UtcNow -lt $pollDeadline) {
        try {
            $targets = Invoke-RestMethod -Uri "http://127.0.0.1:$CdpPort/json/list" -TimeoutSec 2
            foreach ($t in $targets) {
                if ($t.type -eq "page" -and -not [string]::IsNullOrWhiteSpace($t.webSocketDebuggerUrl)) {
                    $wsUrl = $t.webSocketDebuggerUrl
                    break
                }
            }
            if ($null -ne $wsUrl) { break }
        }
        catch { }
        Start-Sleep -Milliseconds 150
    }
    if ($null -eq $wsUrl) {
        throw "Failed to discover Edge CDP WebSocket target on port $CdpPort"
    }

    $ws = New-Object System.Net.WebSockets.ClientWebSocket
    $ws.ConnectAsync([Uri]$wsUrl, [System.Threading.CancellationToken]::None).GetAwaiter().GetResult() | Out-Null

    Send-CdpCommand -WebSocket $ws -Method "DOM.enable" | Out-Null
    Send-CdpCommand -WebSocket $ws -Method "Runtime.enable" | Out-Null
    Send-CdpCommand -WebSocket $ws -Method "Page.enable" | Out-Null
    Send-CdpCommand -WebSocket $ws -Method "Log.enable" | Out-Null

    foreach ($pageName in $SelectedPages) {
        $spec = $PageSpecs[$pageName]
        $script:CurrentPage = $pageName
        $script:CdpErrors.Clear()

        Write-Host ""
        Write-Host "[PAGE] $pageName -> $($spec.Url)"
        Send-CdpCommand -WebSocket $ws -Method "Emulation.clearDeviceMetricsOverride" | Out-Null
        Send-CdpCommand -WebSocket $ws -Method "Page.navigate" -Params @{ url = $spec.Url } | Out-Null

        $loadDeadline = [DateTime]::UtcNow.AddSeconds(12)
        $loaded = $false
        while ([DateTime]::UtcNow -lt $loadDeadline) {
            try {
                $stateInfo = Invoke-Js -WebSocket $ws -Expression "JSON.stringify({ ready: document.readyState, href: window.location.href })" -AllowNull
                if (-not [string]::IsNullOrWhiteSpace($stateInfo)) {
                    $parsed = $stateInfo | ConvertFrom-Json
                    if ($parsed.ready -eq "complete" -and $parsed.href -eq $spec.Url) {
                        $loaded = $true
                        break
                    }
                }
            }
            catch { }
            Start-Sleep -Milliseconds 100
        }
        if (-not $loaded) {
            Add-Failure "$pageName : page did not reach readyState=complete"
            continue
        }
        Start-Sleep -Milliseconds 450

        # Okabe-Ito colorblind toggle check
        $cbJson = Invoke-Js -WebSocket $ws -Expression @"
(function () {
  var btn = document.getElementById('btn-toggle-colorblind');
  if (!btn) return JSON.stringify({ found: false });
  function snap() {
    return {
      dt: document.documentElement.getAttribute('data-theme') || '',
      dcb: document.documentElement.getAttribute('data-colorblind') || '',
      cls: document.documentElement.className || '',
      ap: btn.getAttribute('aria-pressed') || ''
    };
  }
  var before = snap();
  btn.click();
  var after = snap();
  var changed = (before.dt !== after.dt) || (before.dcb !== after.dcb) || (before.cls !== after.cls) || (before.ap !== after.ap);
  btn.click();
  return JSON.stringify({ found: true, changed: changed, before: before, after: after });
})()
"@
        $cbRes = $cbJson | ConvertFrom-Json
        if (-not $cbRes.found) {
            Add-Failure "$pageName : missing #btn-toggle-colorblind"
        }
        elseif (-not $cbRes.changed) {
            Add-Failure "$pageName : #btn-toggle-colorblind did not change state"
        }
        else {
            Write-Pass "$pageName : Okabe-Ito toggle works"
        }

        # Optional FR/EN lang toggle check
        $langJson = Invoke-Js -WebSocket $ws -Expression @"
(function () {
  var btn = document.getElementById('btn-toggle-lang');
  if (!btn) return JSON.stringify({ found: false });
  var beforeText = btn.textContent || '';
  btn.click();
  var afterText = btn.textContent || '';
  btn.click();
  return JSON.stringify({ found: true, beforeText: beforeText, afterText: afterText });
})()
"@
        $langRes = $langJson | ConvertFrom-Json
        if ($langRes.found) {
            Write-Pass "$pageName : FR/EN toggle clickable ($($langRes.beforeText.Trim()) -> $($langRes.afterText.Trim()))"
        }

        # Page-specific interaction checks
        if ($pageName -eq "site") {
            $siteJson = Invoke-Js -WebSocket $ws -Expression @"
(function () {
  var trigger = document.querySelector('[data-open-dl-modal]');
  var backdrop = document.getElementById('dl-modal-backdrop');
  var closeBtn = document.getElementById('btn-close-dl-modal');
  var vtLink = document.getElementById('dl-modal-vt-link');
  var shaNode = document.getElementById('dl-modal-sha');
  if (!trigger || !backdrop || !closeBtn || !vtLink || !shaNode) return JSON.stringify({ ok: false, reason: 'missing modal elements' });
  trigger.click();
  var opened = !backdrop.hidden;
  var shaTxt = (shaNode.textContent || '').trim();
  var hasHexSha = /^[0-9a-f]{64}$/i.test(shaTxt);
  var vtHref = vtLink.getAttribute('href') || '';
  var vtOk = hasHexSha ? (!vtLink.hidden && vtHref === ('https://www.virustotal.com/gui/file/' + shaTxt.toLowerCase())) : (vtLink.hidden && !vtHref);
  closeBtn.click();
  var closed = !!backdrop.hidden;
  return JSON.stringify({ ok: opened && closed && vtOk, opened: opened, closed: closed, vtOk: vtOk, hasHexSha: hasHexSha });
})()
"@
            $siteRes = $siteJson | ConvertFrom-Json
            if ($siteRes.ok) { Write-Pass "site : download modal open/close & dynamic VirusTotal link work (hasHexSha=$($siteRes.hasHexSha))" }
            else { Add-Failure "site : download modal/VT link check failed ($siteJson)" }
        }
        elseif ($pageName -eq "security") {
            $secJson = Invoke-Js -WebSocket $ws -Expression @"
(function () {
  var fr = document.getElementById('legal-fr-box');
  var en = document.getElementById('legal-en-box');
  var frLen = fr ? (fr.textContent || '').trim().length : 0;
  var enLen = en ? (en.textContent || '').trim().length : 0;
  return JSON.stringify({ ok: (!!fr && !!en && frLen > 20 && enLen > 20), frLen: frLen, enLen: enLen });
})()
"@
            $secRes = $secJson | ConvertFrom-Json
            if ($secRes.ok) { Write-Pass "security : legal FR ($($secRes.frLen) chars) & EN ($($secRes.enLen) chars) boxes present" }
            else { Add-Failure "security : legal boxes check failed ($secJson)" }
        }
        elseif ($pageName -eq "packs") {
            $pkJson = Invoke-Js -WebSocket $ws -Expression @"
(function () {
  var sha = document.getElementById('sha-fanmade-pack');
  var fmt = document.getElementById('format');
  var gzLink = document.querySelector('a[href="https://replay.apsil.eu/packs/apsil_unified_pack_v2_fanmade.json.gz"]');
  var jsLink = document.querySelector('a[href="https://replay.apsil.eu/packs/apsil-base-pack.js?download=1"]');
  var shaLink = document.querySelector('a[href="https://replay.apsil.eu/packs/apsil_unified_pack_v2_fanmade.sha256?download=1"]');
  var bodyTxt = (document.body && document.body.textContent) || '';
  var noLabLeak = bodyTxt.toLowerCase().indexOf('scunpacked') < 0 && bodyTxt.toLowerCase().indexOf('lab-scunpacked') < 0;
  return JSON.stringify({
    ok: (!!sha && sha.textContent.trim().length === 64 && !!fmt && !!gzLink && !!jsLink && !!shaLink && noLabLeak),
    shaLen: sha ? sha.textContent.trim().length : 0,
    noLabLeak: noLabLeak
  });
})()
"@
            $pkRes = $pkJson | ConvertFrom-Json
            if ($pkRes.ok) { Write-Pass "packs : download links, SHA-256 ($($pkRes.shaLen) hex), #format & 0 lab leak" }
            else { Add-Failure "packs : verification failed ($pkJson)" }
        }
        elseif ($pageName -eq "portal") {
            $portalDeadline = [DateTime]::UtcNow.AddSeconds(5)
            $portalOk = $false
            $portalJson = ""
            while ([DateTime]::UtcNow -lt $portalDeadline) {
                $portalJson = Invoke-Js -WebSocket $ws -Expression @"
(function () {
  var errBanner = document.getElementById('portal-server-error');
  var retryBtn = document.getElementById('btn-retry-session');
  var userEl = document.getElementById('auth-user-name');
  var devBody = document.getElementById('devices-tbody');
  var adminSec = document.getElementById('admin-section');
  var privSel = document.getElementById('privacy-level-select');
  var privBadge = document.querySelector('#privacy-section .v-badge--pending-approval');
  var confirmDlg = document.getElementById('portal-confirm-dialog');
  var userName = userEl ? (userEl.textContent || '').trim() : '';
  var devText = devBody ? (devBody.textContent || '') : '';
  var noFakeDemo = (userName !== 'Cmdr_Valen' && devText.indexOf('W7K2-9M4P') < 0);
  var errVisible = !!(errBanner && !errBanner.hidden);
  return JSON.stringify({
    ready: (errVisible && !!retryBtn && noFakeDemo && !!adminSec && adminSec.hidden === true && !!privSel && privSel.disabled === true && !!privBadge && !!confirmDlg),
    errVisible: errVisible,
    userName: userName,
    noFakeDemo: noFakeDemo,
    privDisabled: !!(privSel && privSel.disabled)
  });
})()
"@
                $pRes = $portalJson | ConvertFrom-Json
                if ($pRes.ready) {
                    $portalOk = $true
                    break
                }
                Start-Sleep -Milliseconds 150
            }
            if ($portalOk) {
                $adminToggleOk = Invoke-Js -WebSocket $ws -Expression @"
(function () {
  var adminSec = document.getElementById('admin-section');
  if (!adminSec) return false;
  var prev = adminSec.hidden;
  adminSec.hidden = false;
  var visible = (adminSec.hidden === false && adminSec.getBoundingClientRect().width >= 0);
  adminSec.hidden = prev;
  return visible;
})()
"@
                if ($adminToggleOk -eq $true) {
                    Write-Pass "portal : HTTP honest error banner (no fake demo) + privacy locked + <dialog> + admin DOM verified"
                }
                else {
                    Add-Failure "portal : admin section toggle check failed"
                }
            }
            else {
                Add-Failure "portal : HTTP honest error check failed ($portalJson)"
            }
        }
        elseif ($pageName -eq "cic-live") {
            $cicJson = Invoke-Js -WebSocket $ws -Expression @"
(function () {
  var btn = document.getElementById('btn-demo-start');
  var canvas = document.getElementById('tactical-canvas');
  if (!canvas) return JSON.stringify({ ok: false, reason: 'missing tactical-canvas' });
  var clicked = false;
  if (btn) { btn.click(); clicked = true; }
  return JSON.stringify({ ok: true, clicked: clicked, w: canvas.width, h: canvas.height });
})()
"@
            Start-Sleep -Milliseconds 600
            $cicAfterJson = Invoke-Js -WebSocket $ws -Expression @"
(function () {
  var countsEl = document.getElementById('meta-counts');
  var canvas = document.getElementById('tactical-canvas');
  var counts = countsEl ? (countsEl.textContent || '').trim() : '';
  return JSON.stringify({
    counts: counts,
    canvasOk: !!(canvas && canvas.width > 0 && canvas.height > 0)
  });
})()
"@
            $cicRes = $cicJson | ConvertFrom-Json
            $cicAfter = $cicAfterJson | ConvertFrom-Json
            if ($cicRes.ok -and $cicAfter.canvasOk) {
                Write-Pass "cic-live : demo clicked=$($cicRes.clicked), counts=$($cicAfter.counts), canvas=$($cicRes.w)x$($cicRes.h)"
            }
            else {
                Add-Failure "cic-live : demo/canvas check failed ($cicJson / $cicAfterJson)"
            }
        }

        # Responsive overflow audit
        $viewports = @()
        if ($spec.Mobile) {
            $viewports += @{ W = 390; H = 844; Label = "390x844" }
        }
        $viewports += @{ W = 1366; H = 768;  Label = "1366x768" }
        $viewports += @{ W = 1920; H = 1080; Label = "1920x1080" }
        $viewports += @{ W = 3440; H = 1440; Label = "3440x1440" }

        $strictResp = ($ExplicitPageMode -or ($StrictResponsivePages -contains $pageName))
        foreach ($vp in $viewports) {
            Send-CdpCommand -WebSocket $ws -Method "Emulation.setDeviceMetricsOverride" -Params @{
                width = $vp.W
                height = $vp.H
                deviceScaleFactor = 1
                mobile = ($vp.W -le 480)
            } | Out-Null
            Start-Sleep -Milliseconds 120
            $ovJson = Invoke-Js -WebSocket $ws -Expression "JSON.stringify({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })"
            $ov = $ovJson | ConvertFrom-Json
            if ($ov.sw -gt $ov.cw) {
                $msg = "$pageName @ $($vp.Label): horizontal overflow (scrollWidth=$($ov.sw) > clientWidth=$($ov.cw))"
                if ($strictResp) {
                    Add-Failure $msg
                }
                else {
                    Add-Warning "pre-redesign overflow $msg"
                }
            }
            else {
                Write-Pass "$pageName @ $($vp.Label): no horizontal overflow ($($ov.sw) <= $($ov.cw))"
            }
        }
        Send-CdpCommand -WebSocket $ws -Method "Emulation.clearDeviceMetricsOverride" | Out-Null

        # Check runtime/console errors accumulated for this page
        if ($script:CdpErrors.Count -gt 0) {
            foreach ($err in $script:CdpErrors) {
                Add-Failure "$pageName : $err"
            }
        }
        else {
            Write-Pass "$pageName : 0 JS console/runtime errors"
        }
    }
}
finally {
    if ($null -ne $ws) {
        try {
            if ($ws.State -eq [System.Net.WebSockets.WebSocketState]::Open) {
                $ws.CloseAsync([System.Net.WebSockets.WebSocketCloseStatus]::NormalClosure, "done", [System.Threading.CancellationToken]::None).GetAwaiter().GetResult() | Out-Null
            }
        }
        catch { }
        try { $ws.Dispose() } catch { }
    }
    if ($null -ne $edgeProc -and -not $edgeProc.HasExited) {
        try { Stop-Process -Id $edgeProc.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
    if ($null -ne $nodeProc -and -not $nodeProc.HasExited) {
        try { Stop-Process -Id $nodeProc.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
    if (Test-Path $TempServerJs) {
        try { Remove-Item -Path $TempServerJs -Force -ErrorAction SilentlyContinue } catch { }
    }
    if (Test-Path $TempUserDataDir) {
        try { Remove-Item -Path $TempUserDataDir -Recurse -Force -ErrorAction SilentlyContinue } catch { }
    }
}

Write-Host ""
Write-Host "=== SUMMARY ==="
Write-Host "Failures: $($Failures.Count) | Warnings: $($Warnings.Count)"
if ($Failures.Count -gt 0) {
    exit 1
}
Write-Host "[ALL PASS] verify_web_suite.ps1 completed successfully."
exit 0
