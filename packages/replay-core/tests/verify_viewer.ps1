param(
    [string]$EdgePath = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    [string]$Suite = ""
)

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$ViewerDir = $RepoRoot

$RunAllSuites = [string]::IsNullOrWhiteSpace($Suite)
$RequestedSuites = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
$ValidSuiteKeys = @("1","static","3","captures","4","5","6","7","7h","7i","7j","7k","7l","7m","7n","8","9","10","11","12","13","14","15","15b","15c","16","17","18","19","20","21","22","23","24","25","26")
if (-not $RunAllSuites) {
    $suiteTokens = $Suite -split '[,;\s]+' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    foreach ($tok in $suiteTokens) {
        $norm = ($tok.Trim() -replace '^suite[-_]?', '').ToLowerInvariant()
        if ($ValidSuiteKeys -notcontains $norm) {
            throw "Unknown suite '$tok' in -Suite '$Suite'. Valid values: $($ValidSuiteKeys -join ', ')"
        }
        [void]$RequestedSuites.Add($norm)
    }
    if ($RequestedSuites.Count -eq 0) {
        $RunAllSuites = $true
    }
}

function Test-RunSuite {
    param([string[]]$Keys)
    if ($RunAllSuites) { return $true }
    foreach ($k in $Keys) {
        if ($RequestedSuites.Contains($k)) { return $true }
    }
    return $false
}

Write-Host "=================================================================="
Write-Host " Apsil Replay (replay-core) Offline + CSP Viewer Verification"
Write-Host " PackageDir: $ViewerDir"
if (-not $RunAllSuites) {
    Write-Host " Suite filter: $Suite"
}
Write-Host "=================================================================="

# ------------------------------------------------------------------
# 1. Static zero-external-URL & file:// compatibility audit
# ------------------------------------------------------------------
if (-not (Test-Path $ViewerDir)) {
    throw "Viewer directory not found: $ViewerDir"
}

$RequiredViewerFiles = @(
    "index.html",
    "video-popout.html",
    "video-popout.js",
    "version.js",
    "styles.css",
    "screplay.js",
    "default-pack.public.js",
    "custom-pack\pack.js",
    "ship-skins.js",
    "shipdb.js",
    "shipmodels.js",
    "parser\core.js",
    "parser\racing.js",
    "parser\chapters.js",
    "parser\smoothing.js",
    "parser\look.js",
    "parser\spatial.js",
    "parser\trajectory.js",
    "parser\multiplayer.js",
    "parser\analytics.js",
    "parser\ingest.js",
    "parser.js",
    "env-catalog.js",
    "renderer3d-math.js",
    "renderer3d.js",
    "renderer2d.js",
    "charts.js",
    "demo-replays.js",
    "app\context.js",
    "app\debrief-pack.js",
    "app\debrief-share.js",
    "app\roster.js",
    "app\pack-signature.js",
    "app\ship-panel.js",
    "app\hud-events.js",
    "app\timeline.js",
    "app\controls.js",
    "app\video-autosync.js",
    "app\video-sync.js",
    "app\telestrator.js",
    "app\io-sessions.js",
    "app.js",
    "assets\tokens.css",
    "assets\fonts\OFL.txt",
    "assets\logo-mark.svg",
    "assets\logo-mark-16.svg",
    "assets\logo-mono-dark.svg",
    "assets\logo-mono-light.svg",
    "assets\logo-primary.svg",
    "assets\tactical-icons.svg"
)
foreach ($reqFile in $RequiredViewerFiles) {
    $fullReq = Join-Path $ViewerDir $reqFile
    if (-not (Test-Path $fullReq)) {
        throw "Required viewer file missing: $fullReq"
    }
}

$Woff2Files = @(Get-ChildItem -Path (Join-Path $ViewerDir "assets\fonts") -Filter "*.woff2" -File)
if ($Woff2Files.Count -ne 16) {
    throw "Expected 16 self-hosted SIL OFL .woff2 fonts, found $($Woff2Files.Count)"
}

$SvgFiles = @(Get-ChildItem -Path (Join-Path $ViewerDir "assets") -Filter "*.svg" -File)
foreach ($svgf in $SvgFiles) {
    $svgTxt = [System.IO.File]::ReadAllText($svgf.FullName, [System.Text.Encoding]::UTF8)
    if ($svgTxt -match '<\s*(?:text|tspan|script|style)\b') {
        throw "SVG audit failed: forbidden <text>/<tspan>/<script>/<style> found in $($svgf.FullName)"
    }
}

$IndexRaw = [System.IO.File]::ReadAllText((Join-Path $ViewerDir "index.html"), [System.Text.Encoding]::UTF8)
if ($IndexRaw -notmatch '<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"') {
    throw "CSP audit failed: missing <meta http-equiv=`"Content-Security-Policy`"> in index.html"
}
$CspContent = $Matches[1]
foreach ($reqDir in @("default-src 'self'", "connect-src 'none'", "media-src 'self' blob:", "font-src 'self'", "style-src 'self'", "script-src 'self'")) {
    if ($CspContent.IndexOf($reqDir, [System.StringComparison]::Ordinal) -lt 0) {
        throw "CSP audit failed: missing directive '$reqDir' in '$CspContent'"
    }
}
$PopoutRaw = [System.IO.File]::ReadAllText((Join-Path $ViewerDir "video-popout.html"), [System.Text.Encoding]::UTF8)
if ($PopoutRaw -notmatch '<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"') {
    throw "CSP audit failed: missing CSP meta in video-popout.html"
}
$PopoutCsp = $Matches[1]
foreach ($reqDir in @("default-src 'self'", "connect-src 'none'", "media-src 'self' blob:", "style-src 'self'", "script-src 'self'")) {
    if ($PopoutCsp.IndexOf($reqDir, [System.StringComparison]::Ordinal) -lt 0) {
        throw "CSP audit failed: missing directive '$reqDir' in video-popout.html '$PopoutCsp'"
    }
}
if ($CspContent -match 'unsafe-inline|unsafe-eval') {
    throw "CSP audit failed: forbidden unsafe-inline/unsafe-eval in '$CspContent'"
}

$InlineStyleHtmlRx = [regex]::new('\bstyle\s*=\s*["'']', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$DomStylePropRx = [regex]::new('(?<!fill|stroke)\.style\.', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$ForbiddenIsolRx = [regex]::new((("restric" + "ted/"), ("api-" + "live"), ("web-" + "cic"), ("\bFEAT" + "URE_(?!LOCKED_PENDING_AGREEMENT\b)[A-Z0-9_]+\b")) -join "|")
$ViewerFiles = Get-ChildItem -Path $ViewerDir -Recurse -File | Where-Object {
    $_.Extension -in @(".html", ".htm", ".css", ".js")
}
if ($ViewerFiles.Count -eq 0) {
    throw "No viewer HTML/CSS/JS files found under $ViewerDir"
}

$ProtoRelAttrRx = [regex]::new('(?:src|href)\s*=\s*["'']\s*//', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$ProtoRelCssUrlRx = [regex]::new('url\s*\(\s*["'']?\s*//', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$ProtoRelQuoteRx = [regex]::new('["'']\s*//')
$ScriptModuleRx = [regex]::new('<\s*script\b[^>]*\btype\s*=\s*["'']?\s*module\b', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$FetchRx = [regex]::new('\bfetch\s*\(', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$XhrRx = [regex]::new('\bXMLHttpRequest\b', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$WebSocketRx = [regex]::new('\bWebSocket\b', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$EventSourceRx = [regex]::new('\bEventSource\b', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$ForbiddenSchemeRx = [regex]::new('\b(?:ws|wss|ftp)://', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$DynamicImportRx = [regex]::new('(?<![.\w$])import\s*\(', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$BlockCommentRx = [regex]::new('/\*[\s\S]*?\*/|<!--[\s\S]*?-->')
$LineCommentRx = [regex]::new('^\s*//.*$', [System.Text.RegularExpressions.RegexOptions]::Multiline)

foreach ($vf in $ViewerFiles) {
    $text = [System.IO.File]::ReadAllText($vf.FullName, [System.Text.Encoding]::UTF8)
    $isGeneratedVersionJs = ($vf.Name -eq "version.js")
    # B12: strictly exempt SVG namespace http://www.w3.org/2000/svg and explicit static anchor links (no network fetches)
    $urlAuditText = $text.Replace("http://www.w3.org/2000/svg", "").Replace('href="https://apsil.eu/packs.html#format"', 'href="#apsil-packs-format-link"').Replace('href="https://apsil.eu/packs.html"', 'href="#apsil-packs-link"').Replace('href="https://apsil.eu"', 'href="#apsil-footer-link"').Replace('href="https://github.com/apsil-eu/apsil-web"', 'href="#apsil-source-link"').Replace('href="https://replay.apsil.eu/packs/LICENSE_FANMADE_PACK.txt"', 'href="#apsil-fanmade-lic-link"').Replace('content="https://replay.apsil.eu/"', 'content="#apsil-og-url"').Replace('content="https://apsil.eu/assets/og-preview-1200x630.png"', 'content="#apsil-og-image"')
    if (-not $isGeneratedVersionJs) {
        if ($urlAuditText.IndexOf("http://", [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
            throw "Static audit failed: http:// found in $($vf.FullName)"
        }
        if ($urlAuditText.IndexOf("https://", [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
            throw "Static audit failed: https:// found in $($vf.FullName)"
        }
    }
    if ($vf.Extension -in @(".html", ".htm", ".js")) {
        if ($InlineStyleHtmlRx.IsMatch($text)) {
            throw "Static CSP audit failed: inline style= attribute found in $($vf.FullName)"
        }
        if ($vf.Extension -eq ".js" -and $DomStylePropRx.IsMatch($text)) {
            throw "Static CSP audit failed: DOM .style. mutation found in $($vf.FullName)"
        }
    }
    if ($ForbiddenIsolRx.IsMatch($text)) {
        throw "Isolation audit failed: forbidden non-public extension token found in $($vf.FullName)"
    }
    if ($ProtoRelAttrRx.IsMatch($text)) {
        throw "Static audit failed: protocol-relative src/href // found in $($vf.FullName)"
    }
    if ($ProtoRelCssUrlRx.IsMatch($text)) {
        throw "Static audit failed: protocol-relative url(//) found in $($vf.FullName)"
    }
    if ($ProtoRelQuoteRx.IsMatch($text)) {
        throw "Static audit failed: protocol-relative quoted // URL found in $($vf.FullName)"
    }
    if ($ScriptModuleRx.IsMatch($text)) {
        throw "Static audit failed: <script type=`"module`"> found in $($vf.FullName)"
    }

    $codeOnly = $BlockCommentRx.Replace($text, "")
    $codeOnly = $LineCommentRx.Replace($codeOnly, "")
    if (-not $isGeneratedVersionJs -and $vf.Extension -in @(".html", ".htm", ".js")) {
        $hardVerMatch = [regex]::Match($codeOnly, '\bv0\.\d+\.\d+(?:\.\d+)?\b')
        if ($hardVerMatch.Success) {
            throw "D-PUB-06 audit failed: hardcoded version '$($hardVerMatch.Value)' found in $($vf.FullName) (use version.js / data-apsil-ver)"
        }
    }
    if ($ForbiddenSchemeRx.IsMatch($codeOnly)) {
        throw "Static audit failed: forbidden ws://, wss://, or ftp:// scheme found in $($vf.FullName)"
    }
    if ($FetchRx.IsMatch($codeOnly)) {
        throw "Static audit failed: fetch() call found in $($vf.FullName)"
    }
    if ($XhrRx.IsMatch($codeOnly)) {
        throw "Static audit failed: XMLHttpRequest reference found in $($vf.FullName)"
    }
    if ($WebSocketRx.IsMatch($codeOnly)) {
        throw "Static audit failed: WebSocket reference found in $($vf.FullName)"
    }
    if ($EventSourceRx.IsMatch($codeOnly)) {
        throw "Static audit failed: EventSource reference found in $($vf.FullName)"
    }
    if ($DynamicImportRx.IsMatch($codeOnly)) {
        throw "Static audit failed: dynamic import() call found in $($vf.FullName)"
    }
}
Write-Host "[PASS] Static audit passed ($($ViewerFiles.Count) files, 16 woff2, 6 <path> SVGs, strict CSP meta, 0 inline style=, 0 .style., 0 external URLs/modules/network APIs/non-public tokens)."

if (-not $RunAllSuites) {
    $hasNonStatic = $false
    foreach ($rs in $RequestedSuites) {
        if ($rs -ne "1" -and $rs -ne "static") {
            $hasNonStatic = $true
            break
        }
    }
    if (-not $hasNonStatic) {
        Write-Host "=================================================================="
        Write-Host " SELECTED VIEWER VERIFICATIONS PASSED (Suite=$Suite)"
        Write-Host "=================================================================="
        exit 0
    }
}

# ------------------------------------------------------------------
# 2. Headless Edge + CDP setup
# ------------------------------------------------------------------
if (-not (Test-Path $EdgePath)) {
    throw "Microsoft Edge executable not found at $EdgePath"
}

function Get-FreeTcpPort {
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
    $listener.Start()
    $port = ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
    $listener.Stop()
    return $port
}

$CdpPort = Get-FreeTcpPort
$TempGuid = [Guid]::NewGuid().ToString("N")
$TempUserDataDir = Join-Path $env:TEMP ("sc_edge_viewer_" + $TempGuid)
$TempSynthJsonl = Join-Path $env:TEMP ("sc_viewer_synth_" + $TempGuid + ".jsonl")
$TempOutlierJsonl = Join-Path $env:TEMP ("sc_viewer_outlier_" + $TempGuid + ".jsonl")
$TempCombatJsonl = $null
New-Item -ItemType Directory -Path $TempUserDataDir -Force | Out-Null

$IndexHtmlPath = Join-Path $ViewerDir "index.html"
$ViewerUri = ([System.Uri]$IndexHtmlPath).AbsoluteUri

$script:CdpCmdId = 0
$script:CdpErrors = New-Object System.Collections.Generic.List[string]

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
                $script:CdpErrors.Add("console.error: $argsText")
            }
            elseif ($evtMethod -eq "Log.entryAdded" -and $msg.params.entry.level -eq "error") {
                $script:CdpErrors.Add("Log.error: $($msg.params.entry.text)")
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

function Load-CaptureIntoViewer {
    param(
        [System.Net.WebSockets.ClientWebSocket]$WebSocket,
        [string]$FilePath,
        [int]$ExpectedFrames,
        [string]$ExpectedSourceFormat = ""
    )

    $doc = Send-CdpCommand -WebSocket $WebSocket -Method "DOM.getDocument" -Params @{ depth = 1 }
    $inputEl = Send-CdpCommand -WebSocket $WebSocket -Method "DOM.querySelector" -Params @{
        nodeId = $doc.root.nodeId
        selector = 'input[type="file"]'
    }
    if ($null -eq $inputEl -or [int]$inputEl.nodeId -le 0) {
        throw "Could not find <input type=`"file`"> in viewer DOM."
    }

    # Clear first so even consecutive reloads fire change cleanly
    Invoke-Js -WebSocket $WebSocket -Expression "(function(){ var el = document.querySelector('input[type=""file""]'); if (el) el.value = ''; return true; })()" | Out-Null

    Send-CdpCommand -WebSocket $WebSocket -Method "DOM.setFileInputFiles" -Params @{
        nodeId = [int]$inputEl.nodeId
        files = @($FilePath)
    } | Out-Null

    $deadline = [DateTime]::UtcNow.AddSeconds(25)
    $lastCount = -1
    $lastFormat = ""
    $lastFilename = ""
    $expectedFileName = [System.IO.Path]::GetFileName($FilePath)
    while ([DateTime]::UtcNow -lt $deadline) {
        $probe = Invoke-Js -WebSocket $WebSocket -Expression @"
(function(){
    var v = window.ScReplayViewer;
    if (!v) return { count: -1, sourceFormat: '', filename: '' };
    var count = -1, sf = '', fn = '';
    if (typeof v.getState === 'function') {
        var st = v.getState();
        if (st) {
            if (typeof st.frameCount === 'number') count = st.frameCount;
            else if (Array.isArray(st.frames)) count = st.frames.length;
            if (st.sourceFormat) sf = String(st.sourceFormat);
            if (st.filename) fn = String(st.filename);
        }
    }
    if (count < 0) {
        if (Array.isArray(v.frames)) count = v.frames.length;
        else if (v.state && Array.isArray(v.state.frames)) count = v.state.frames.length;
    }
    return { count: count, sourceFormat: sf, filename: fn };
})()
"@
        $lastCount = [int]$probe.count
        $lastFormat = [string]$probe.sourceFormat
        $lastFilename = [string]$probe.filename
        $formatOk = [string]::IsNullOrEmpty($ExpectedSourceFormat) -or ($lastFormat -eq $ExpectedSourceFormat)
        $nameOk = [string]::IsNullOrEmpty($lastFilename) -or ($lastFilename -eq $expectedFileName)
        if ($lastCount -eq $ExpectedFrames -and $formatOk -and $nameOk) {
            return
        }
        Start-Sleep -Milliseconds 100
    }

    $errs = Invoke-Js -WebSocket $WebSocket -Expression "JSON.stringify(window.__verifyErrors || [])"
    throw "Timed out waiting for $FilePath to load $ExpectedFrames frames (expectedFormat='$ExpectedSourceFormat', lastCount=$lastCount, lastFormat='$lastFormat', lastFilename='$lastFilename', errors=$errs)"
}

function Assert-JsTrue {
    param(
        [System.Net.WebSockets.ClientWebSocket]$WebSocket,
        [string]$Expression,
        [string]$Message
    )
    $val = Invoke-Js -WebSocket $WebSocket -Expression $Expression -AllowNull
    if (-not ($val -eq $true)) {
        throw "Viewer assertion failed: $Message (got: $val)"
    }
}

function Build-SyntheticMultiEventFixture {
    param([string]$OutPath)

    $lines = New-Object System.Collections.Generic.List[string]
    $baseUtc = [DateTime]::SpecifyKind([DateTime]::Parse("2026-12-20T21:00:00Z"), [DateTimeKind]::Utc)

    for ($i = 0; $i -lt 32; $i++) {
        $seq = $i + 1
        $ts = $baseUtc.AddMilliseconds($i * 100).ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ", [System.Globalization.CultureInfo]::InvariantCulture)
        $mono = 100.0 + $i * 100.0

        $worldFrame = "PLANET_FIXED"
        $worldPos = @{ x = (-811500.0 + $i * 25.0); y = (578700.0 + $i * 12.0); z = (-103900.0 + $i * 3.0) }
        $solarPos = @{ x = (20243760300.0 + $i * 25.0); y = (33468394580.0 + $i * 12.0); z = (-17085687.0 + $i * 3.0) }
        $shipPos = @{ x = 0.5; y = (2.0 + $i * 0.25); z = 0.5 }
        $camDir = @{ x = (10.0 + $i); y = 2.0; z = (-45.0 + $i * 3.0) }
        $fov = 71.0
        $mode = "VEHICLE_MASTER_MODE_SCM"
        $grpcSpd = 275.0 + $i * 2.0
        $ocrSpd = 274.0 + $i * 2.0
        $agl = 450.0 + $i * 4.0
        $gCur = 1.2 + ($i % 5) * 0.4
        $vHealth = 0.98 - ($i % 4) * 0.02
        $sLevel = 0.95 - ($i % 6) * 0.05
        $aHealth = 100.0
        $hr = 68.0 + ($i % 7) * 2.0
        $loco = "ACTOR_LOCOMOTION_STATE_SEATED"

        if ($i -ge 8 -and $i -le 10) {
            # NONE spatial gap
            $worldFrame = "NONE"
            $worldPos = $null
            $solarPos = $null
            $shipPos = $null
            $ocrSpd = $null
            $loco = "ACTOR_LOCOMOTION_STATE_ON_FOOT"
        }
        elseif ($i -ge 11 -and $i -le 18) {
            # SOLAR_SYSTEM + NAVIGATION + unit-vector CamDir + FOV 90
            $worldFrame = "SOLAR_SYSTEM"
            $solarPos = @{ x = (20243760300.0 + ($i - 10) * 400.0); y = (33468394580.0 - ($i - 10) * 180.0); z = (-17085687.0 + ($i - 10) * 40.0) }
            $worldPos = $solarPos
            $camDir = @{ x = 0.7071; y = 0.7071; z = 0.0 }
            $fov = 90.0
            $mode = "VEHICLE_MASTER_MODE_NAVIGATION"
            $grpcSpd = 950.0 + ($i - 10) * 15.0
            $ocrSpd = 945.0 + ($i - 10) * 15.0
        }
        elseif ($i -ge 19 -and $i -le 26) {
            # SHIP_LOCAL multi-deck Z span (-2.0, 0.5, 3.5, 7.2)
            $worldFrame = "NONE"
            $worldPos = $null
            $solarPos = $null
            $deckZ = -2.0
            if ($i -eq 21 -or $i -eq 22) { $deckZ = 0.5 }
            elseif ($i -eq 23 -or $i -eq 24) { $deckZ = 3.5 }
            elseif ($i -ge 25) { $deckZ = 7.2 }
            $shipPos = @{ x = (($i - 19) * 1.2); y = (4.0 + ($i - 19) * 1.5); z = $deckZ }
            $loco = "ACTOR_LOCOMOTION_STATE_ON_FOOT"
            $mode = "NONE"
            $grpcSpd = $null
            $ocrSpd = 3.2
        }

        $events = @()
        if ($i -eq 1) { $events = @("GAME_EVENT_TYPE_ACTOR_ENTER_SEAT") }
        elseif ($i -eq 9) { $events = @("GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT") }
        elseif ($i -eq 15) { $events = @("GAME_EVENT_TYPE_ACTOR_DOWNED") }
        elseif ($i -eq 22) { $events = @("GAME_EVENT_TYPE_ACTOR_DEAD") }
        elseif ($i -eq 28) { $events = @("GAME_EVENT_TYPE_ACTOR_RESPAWN") }

        $frameObj = [ordered]@{
            schema_version = "0.1"
            session_id = "20261220T210000Z-synth01"
            frame_seq = $seq
            timestamp_utc = $ts
            monotonic_ms = $mono
            grpc_game_time_unix_ms = (1797798000000 + $i * 100)
            universe_time_unix_ms = (32245605000000 + $i * 100)
            source_status = [ordered]@{
                ocr_ok = ($null -ne $worldPos -or $null -ne $shipPos)
                ocr_latency_ms = 22.0
                ocr_confidence = 1.0
                ocr_outlier_rejected = $false
                grpc_connected = $true
                grpc_seq = (500 + $i)
                grpc_age_ms = 12.0
            }
            identity = [ordered]@{
                player_name = "skollatine"
                client_id = "204100509301"
                shard_id = "pub_test_synth"
            }
            location = [ordered]@{
                current_location = "Stanton4"
                planet = "stanton4"
                planet_status = "Load Complete"
                hierarchy = @("Stanton", "stanton4")
                armistice_zone = $false
                world_frame = $worldFrame
                world_pos_m = $worldPos
                solar_pos_m = $solarPos
                ship_zone = "ANVL_Carrack_200000303986"
                ship_local_pos_m = $shipPos
                radius_m = 1000000.0
                elevation_m = 500.0
                altitude_m = (950.0 + $i * 4.0)
                agl_m = $agl
            }
            movement = [ordered]@{
                ocr_speed_mps = $ocrSpd
                ocr_velocity_mps = $null
                grpc_speed_mps = $grpcSpd
                vertical_speed_mps = 1.5
                heading_deg = (($i * 11.0) % 360.0)
                g_current = $gCur
                boost_engaged = ($i % 4 -eq 0)
                boost_reserves = 0.85
                ifcs_coupled = $true
                is_landed = ($i -eq 0)
                gear = "RETRACTED"
                vtol = "RETRACTED"
            }
            look = [ordered]@{
                cam_dir = $camDir
                fov_deg = $fov
            }
            actor = [ordered]@{
                locomotion = $loco
                crew_role = "ACTOR_CREW_ROLE_PILOT"
                seat_name = "PilotSeat"
                operator_mode = "ACTOR_OPERATOR_MODE_FLIGHT"
                health = $aHealth
                heart_rate = $hr
                external_temp_c = 21.0
                breathable = $true
            }
            vehicle = [ordered]@{
                name = "Anvil Carrack"
                class_name = "ANVL_Carrack"
                type = "VEHICLE_TYPE_SPACESHIP"
                master_mode = $mode
                health = $vHealth
                shield_level = $sLevel
                shield_faces = @($sLevel, $sLevel, $sLevel, $sLevel)
                gunfire = 0.0
                qt_state = "QUANTUM_TRAVEL_STATE_IDLE"
                qt_destination = $null
            }
            events = $events
        }

        $lines.Add(($frameObj | ConvertTo-Json -Depth 8 -Compress))
    }

    [System.IO.File]::WriteAllLines($OutPath, $lines.ToArray(), (New-Object System.Text.UTF8Encoding($false)))
    return $lines.Count
}

function Build-SyntheticOutlierRepairFixture {
    param([string]$OutPath)

    $lines = New-Object System.Collections.Generic.List[string]
    $baseUtc = [DateTime]::SpecifyKind([DateTime]::Parse("2026-12-20T21:28:49Z"), [DateTimeKind]::Utc)

    for ($i = 0; $i -lt 35; $i++) {
        $seq = $i + 1
        $ts = $baseUtc.AddMilliseconds($i * 100).ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ", [System.Globalization.CultureInfo]::InvariantCulture)
        $mono = 100.0 + $i * 100.0

        $worldFrame = "PLANET_FIXED"
        $worldPos = @{ x = (-811500.0 + $i * 10.0); y = (578700.0 + $i * 5.0); z = (-103900.0 + $i * 2.0) }
        $solarPos = @{ x = (20243760000.0 + $i * 20.0); y = (33468394000.0 + $i * 10.0); z = (-17085274.0 - $i * 5.0) }
        $shipPos = @{ x = 1.5; y = (24.0 + $i * 0.05); z = (1.5 + ($i % 3) * 0.2) }
        $outlierFlag = $false
        $grpcSpd = 220.0

        if ($i -ge 5 -and $i -le 7) {
            # Mono-axis Z sign flip in SOLAR_SYSTEM (+17085299 instead of -17085299)
            $solarPos.z = -$solarPos.z
        }
        elseif ($i -ge 9 -and $i -le 13) {
            # 5-frame NONE spatial gap (to be predicted via gRPC-guided Hermite)
            $worldFrame = "NONE"
            $worldPos = $null
            $solarPos = $null
            $shipPos = $null
        }
        elseif ($i -eq 15) {
            # Out-of-scale >1e12 spike in SOLAR_SYSTEM
            $solarPos.y = 3.346839315006e15
        }
        elseif ($i -eq 17) {
            # 20.2M km jump + ocr_outlier_rejected flag
            $solarPos.x = 20243528.2
            $outlierFlag = $true
        }
        elseif ($i -eq 20) {
            # Mono-axis Y sign flip in SHIP_LOCAL (|prev.y| >= 1.0)
            $shipPos.y = -$shipPos.y
        }
        elseif ($i -eq 23) {
            # +75.00 m Z spike in SHIP_LOCAL
            $shipPos.z = 75.00
        }
        elseif ($i -eq 26) {
            # -24.63 m Z spike in SHIP_LOCAL
            $shipPos.z = -24.63
        }

        $frameObj = [ordered]@{
            schema_version = "0.1"
            session_id = "20261220T212849Z-synthoutlier"
            frame_seq = $seq
            timestamp_utc = $ts
            monotonic_ms = $mono
            grpc_game_time_unix_ms = (1797799000000 + $i * 100)
            universe_time_unix_ms = (32245606000000 + $i * 100)
            source_status = [ordered]@{
                ocr_ok = ($null -ne $worldPos -or $null -ne $shipPos)
                ocr_latency_ms = 25.0
                ocr_confidence = 1.0
                ocr_outlier_rejected = $outlierFlag
                grpc_connected = $true
                grpc_seq = (800 + $i)
                grpc_age_ms = 14.0
            }
            identity = [ordered]@{
                player_name = "skollatine"
                client_id = "204100509301"
                shard_id = "pub_test_outlier"
            }
            location = [ordered]@{
                current_location = "Stanton4"
                planet = "stanton4"
                planet_status = "Load Complete"
                hierarchy = @("Stanton", "stanton4")
                armistice_zone = $false
                world_frame = $worldFrame
                world_pos_m = $worldPos
                solar_pos_m = $solarPos
                ship_zone = "ANVL_Hornet_F7A_Mk2_200000303986"
                ship_local_pos_m = $shipPos
                radius_m = 1000000.0
                elevation_m = 500.0
                altitude_m = (950.0 + $i * 2.0)
                agl_m = (450.0 + $i * 2.0)
            }
            movement = [ordered]@{
                ocr_speed_mps = 218.0
                ocr_velocity_mps = $null
                grpc_speed_mps = $grpcSpd
                vertical_speed_mps = 0.5
                heading_deg = 90.0
                g_current = 1.2
                boost_engaged = $false
                boost_reserves = 0.90
                ifcs_coupled = $true
                is_landed = $false
                gear = "RETRACTED"
                vtol = "RETRACTED"
            }
            look = [ordered]@{
                cam_dir = @{ x = 90.0; y = 0.0; z = 0.0 }
                fov_deg = 71.0
            }
            actor = [ordered]@{
                locomotion = "ACTOR_LOCOMOTION_STATE_SEATED"
                crew_role = "ACTOR_CREW_ROLE_PILOT"
                seat_name = "PilotSeat"
                operator_mode = "ACTOR_OPERATOR_MODE_FLIGHT"
                health = 100.0
                heart_rate = 72.0
                external_temp_c = 20.0
                breathable = $true
            }
            vehicle = [ordered]@{
                name = "F7A Hornet Mk II"
                class_name = "ANVL_Hornet_F7A_Mk2"
                type = "VEHICLE_TYPE_SPACESHIP"
                master_mode = "VEHICLE_MASTER_MODE_SCM"
                health = 1.0
                shield_level = 1.0
                shield_faces = @(1.0, 1.0, 1.0, 1.0)
                gunfire = 0.0
                qt_state = "QUANTUM_TRAVEL_STATE_IDLE"
                qt_destination = $null
            }
            events = @()
        }

        $lines.Add(($frameObj | ConvertTo-Json -Depth 8 -Compress))
    }

    [System.IO.File]::WriteAllLines($OutPath, $lines.ToArray(), (New-Object System.Text.UTF8Encoding($false)))
    return $lines.Count
}

function Verify-FilterModeAndSanitization {
    param(
        [System.Net.WebSockets.ClientWebSocket]$WebSocket,
        [string]$Label,
        [double]$MaxCleanSolarRadiusMeters,
        [double]$MinCleanShipZ,
        [double]$MaxCleanShipZ
    )

    # Verify default Filtered mode UI & SOLAR_SYSTEM sanitization
    Assert-JsTrue -WebSocket $WebSocket -Expression @"
(function(){
    var v = window.ScReplayViewer;
    var btnF = document.getElementById('btnFilterFiltered');
    var btnR = document.getElementById('btnFilterRaw');
    var badge = document.getElementById('filterStatsBadge');
    if (!btnF || !btnR || !badge) return false;
    if (typeof v.setFilterMode !== 'function') return false;

    v.setCoordFrame ? v.setCoordFrame('SOLAR_SYSTEM') : v.setFrame('SOLAR_SYSTEM');
    window.__verifyHelpers.forceRender();

    var st = window.__verifyHelpers.getState();
    var d = (typeof v.getDiagnostics === 'function') ? v.getDiagnostics() : st;
    if (String(st.filterMode || d.filterMode || '') !== 'filtered') return false;

    var rep = (typeof st.repairedPointCount === 'number') ? st.repairedPointCount : d.repairedPointCount;
    var pred = (typeof st.predictedPointCount === 'number') ? st.predictedPointCount : d.predictedPointCount;
    var rej = (typeof st.rejectedPointCount === 'number') ? st.rejectedPointCount : d.rejectedPointCount;
    if (!(rep > 0 && pred > 0 && rej > 0)) return false;
    if (!badge.textContent || badge.textContent.trim().length === 0) return false;

    if (d.bounds && typeof d.bounds.radius === 'number') {
        if (!(d.bounds.radius > 0 && d.bounds.radius < $MaxCleanSolarRadiusMeters)) return false;
    }

    // Check SHIP_LOCAL clean bounds & sanitized zMin/zMax
    v.setCoordFrame ? v.setCoordFrame('SHIP_LOCAL') : v.setFrame('SHIP_LOCAL');
    window.__verifyHelpers.forceRender();
    var stShip = window.__verifyHelpers.getState();
    var dShip = (typeof v.getDiagnostics === 'function') ? v.getDiagnostics() : stShip;
    if (!(stShip.zMin >= $MinCleanShipZ && stShip.zMax <= $MaxCleanShipZ)) return false;
    var filteredShipRadius = (dShip.bounds && typeof dShip.bounds.radius === 'number') ? dShip.bounds.radius : 0;
    if (filteredShipRadius > 40) return false;

    // Toggle to Raw mode and verify raw SHIP_LOCAL spikes (Y or Z spikes, wider bounds/zMin) & raw SOLAR_SYSTEM bounds reappear
    v.setFilterMode('raw');
    window.__verifyHelpers.forceRender();
    var stRawShip = window.__verifyHelpers.getState();
    var dRawShip = (typeof v.getDiagnostics === 'function') ? v.getDiagnostics() : stRawShip;
    if (String(stRawShip.filterMode || '') !== 'raw') return false;
    var rawShipRadius = (dRawShip.bounds && typeof dRawShip.bounds.radius === 'number') ? dRawShip.bounds.radius : 0;
    var hasRawZSpike = (stRawShip.zMax >= 70 || stRawShip.zMin <= -20);
    var hasRawBoundsSpike = (rawShipRadius > 45 && stRawShip.zMin <= -10.0);
    if (!hasRawZSpike && !hasRawBoundsSpike) return false;
    if (filteredShipRadius > 0 && !(rawShipRadius > filteredShipRadius + 10)) return false;

    v.setCoordFrame ? v.setCoordFrame('SOLAR_SYSTEM') : v.setFrame('SOLAR_SYSTEM');
    window.__verifyHelpers.forceRender();
    var dRawSolar = (typeof v.getDiagnostics === 'function') ? v.getDiagnostics() : {};
    if (dRawSolar.bounds && typeof dRawSolar.bounds.radius === 'number') {
        if (!(dRawSolar.bounds.radius > 10000000)) return false;
    }

    // Switch back to Filtered via UI button click and confirm clean bounds & framing restore
    btnF.click();
    window.__verifyHelpers.forceRender();
    var stRestoredSolar = window.__verifyHelpers.getState();
    var dRestoredSolar = (typeof v.getDiagnostics === 'function') ? v.getDiagnostics() : stRestoredSolar;
    if (String(stRestoredSolar.filterMode || '') !== 'filtered') return false;
    if (dRestoredSolar.bounds && typeof dRestoredSolar.bounds.radius === 'number') {
        if (!(dRestoredSolar.bounds.radius > 0 && dRestoredSolar.bounds.radius < $MaxCleanSolarRadiusMeters)) return false;
    }

    v.setCoordFrame ? v.setCoordFrame('SHIP_LOCAL') : v.setFrame('SHIP_LOCAL');
    window.__verifyHelpers.forceRender();
    var stRestoredShip = window.__verifyHelpers.getState();
    if (!(stRestoredShip.zMin >= $MinCleanShipZ && stRestoredShip.zMax <= $MaxCleanShipZ)) return false;

    // Restore PLANET_FIXED and verify charts + 3D/2D canvases non-blank
    v.setCoordFrame ? v.setCoordFrame('PLANET_FIXED') : v.setFrame('PLANET_FIXED');
    window.__verifyHelpers.forceRender();
    var chartCheck = window.__verifyHelpers.verifyAllChartCanvasesNonBlank();
    if (!chartCheck.ok) return false;

    var canvases = Array.prototype.slice.call(document.querySelectorAll('canvas'));
    var viewportOk = false;
    for (var i = 0; i < canvases.length; i++){
        var c = canvases[i];
        if (c.classList && c.classList.contains('chart-canvas')) continue;
        var s = window.getComputedStyle(c);
        if (s.display === 'none' || s.visibility === 'hidden') continue;
        if (window.__verifyHelpers.checkCanvasNonBlank(c)) { viewportOk = true; break; }
    }
    return viewportOk;
})()
"@ -Message "FilterMode / sanitization check failed on $Label"
}

$edgeProc = $null
$ws = $null

try {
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
        "`"$ViewerUri`""
    )

    Write-Host "[Edge] Launching headless Edge on CDP port $CdpPort..."
    $edgeProc = Start-Process -FilePath $EdgePath -ArgumentList ($edgeArgs -join " ") -PassThru -WindowStyle Hidden

    $wsUrl = $null
    $pollDeadline = [DateTime]::UtcNow.AddSeconds(15)
    while ([DateTime]::UtcNow -lt $pollDeadline) {
        try {
            $targets = Invoke-RestMethod -Uri "http://127.0.0.1:$CdpPort/json/list" -TimeoutSec 2
            foreach ($t in $targets) {
                if ($t.type -eq "page" -and ([string]$t.url) -eq $ViewerUri -and -not [string]::IsNullOrWhiteSpace($t.webSocketDebuggerUrl)) {
                    $wsUrl = $t.webSocketDebuggerUrl
                    break
                }
            }
            if ($null -ne $wsUrl) { break }
        }
        catch {
        }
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

    # Wait for viewer bootstrap + embedded MIT public-archetypes pack ready
    $bootDeadline = [DateTime]::UtcNow.AddSeconds(12)
    $bootReady = $false
    while ([DateTime]::UtcNow -lt $bootDeadline) {
        $ready = Invoke-Js -WebSocket $ws -Expression "(document.readyState === 'complete' && typeof window.ScReplayViewer === 'object' && window.ScReplayViewer !== null && window.ScReplayViewer.getDiagnostics().defaultPackReady === true)" -AllowNull
        if ($ready -eq $true) {
            $bootReady = $true
            break
        }
        Start-Sleep -Milliseconds 100
    }
    if (-not $bootReady) {
        throw "Viewer failed to initialize window.ScReplayViewer on $ViewerUri"
    }

    # Install in-page error & console.error trap
    Invoke-Js -WebSocket $ws -Expression @"
(function(){
    window.__verifyErrors = [];
    window.addEventListener('error', function(e){
        window.__verifyErrors.push('window.error: ' + (e && e.message ? e.message : String(e)));
    });
    window.addEventListener('unhandledrejection', function(e){
        window.__verifyErrors.push('unhandledrejection: ' + (e && e.reason ? String(e.reason) : 'unknown'));
    });
    var origErr = console.error;
    console.error = function(){
        var msg = Array.prototype.slice.call(arguments).map(function(a){ return String(a); }).join(' ');
        window.__verifyErrors.push('console.error: ' + msg);
        if (origErr) origErr.apply(console, arguments);
    };
    return true;
})()
"@ | Out-Null

    # Verify WebGL availability under SwiftShader
    Assert-JsTrue -WebSocket $ws -Expression @"
(function(){
    var c = document.createElement('canvas');
    var gl = c.getContext('webgl2') || c.getContext('webgl');
    return !!(typeof WebGLRenderingContext !== 'undefined' && gl);
})()
"@ -Message "Headless Edge WebGL context unavailable"

    # Helper JS functions injected onto window.__verifyHelpers for clean feature driving & pixel checks
    Invoke-Js -WebSocket $ws -Expression @"
(function(){
    function getViewerState(){
        var v = window.ScReplayViewer;
        if (!v) return {};
        if (typeof v.getState === 'function') return v.getState() || {};
        return v.state || v;
    }

    function clickMatchingButton(keywords){
        var btns = Array.prototype.slice.call(document.querySelectorAll('button, [role="button"], label'));
        for (var i = 0; i < btns.length; i++){
            var b = btns[i];
            var txt = ((b.textContent || '') + ' ' + (b.getAttribute('data-mode') || '') + ' ' + (b.getAttribute('data-value') || '') + ' ' + (b.id || '')).toLowerCase();
            var match = true;
            for (var k = 0; k < keywords.length; k++){
                if (txt.indexOf(keywords[k].toLowerCase()) < 0){ match = false; break; }
            }
            if (match){ b.click(); return true; }
        }
        return false;
    }

    function setSelectValue(keywords, valueCandidates){
        var sels = Array.prototype.slice.call(document.querySelectorAll('select'));
        for (var i = 0; i < sels.length; i++){
            var s = sels[i];
            var meta = ((s.id || '') + ' ' + (s.name || '') + ' ' + (s.className || '') + ' ' + (s.getAttribute('aria-label') || '')).toLowerCase();
            var matchMeta = keywords.length === 0;
            for (var k = 0; k < keywords.length; k++){
                if (meta.indexOf(keywords[k].toLowerCase()) >= 0){ matchMeta = true; break; }
            }
            var opts = Array.prototype.slice.call(s.options || []);
            for (var o = 0; o < opts.length; o++){
                var ov = (opts[o].value || '').toLowerCase();
                var ot = (opts[o].textContent || '').toLowerCase();
                for (var c = 0; c < valueCandidates.length; c++){
                    var cand = String(valueCandidates[c]).toLowerCase();
                    if ((matchMeta && (ov === cand || ot.indexOf(cand) >= 0)) || ov === cand){
                        s.value = opts[o].value;
                        s.dispatchEvent(new Event('change', { bubbles: true }));
                        return true;
                    }
                }
            }
        }
        return false;
    }

    function checkCanvasNonBlank(canvas){
        if (!canvas || canvas.width <= 0 || canvas.height <= 0) return false;
        var ctx2d = null;
        try { ctx2d = canvas.getContext('2d'); } catch (e) {}
        if (ctx2d){
            var data = ctx2d.getImageData(0, 0, canvas.width, canvas.height).data;
            var r0 = data[0], g0 = data[1], b0 = data[2], a0 = data[3];
            for (var i = 4; i < data.length; i += 16){
                if (Math.abs(data[i] - r0) > 2 || Math.abs(data[i+1] - g0) > 2 || Math.abs(data[i+2] - b0) > 2 || Math.abs(data[i+3] - a0) > 2){
                    return true;
                }
            }
            return false;
        }
        var gl = null;
        try { gl = canvas.getContext('webgl2') || canvas.getContext('webgl'); } catch (e) {}
        if (gl){
            var vw = gl.drawingBufferWidth || canvas.width;
            var vh = gl.drawingBufferHeight || canvas.height;
            if (vw <= 0 || vh <= 0) return false;
            var px = new Uint8Array(vw * vh * 4);
            gl.readPixels(0, 0, vw, vh, gl.RGBA, gl.UNSIGNED_BYTE, px);
            var bR = px[0], bG = px[1], bB = px[2], bA = px[3];
            for (var p = 4; p < px.length; p += 16){
                if (Math.abs(px[p] - bR) > 2 || Math.abs(px[p+1] - bG) > 2 || Math.abs(px[p+2] - bB) > 2 || Math.abs(px[p+3] - bA) > 2){
                    return true;
                }
            }
            return false;
        }
        return false;
    }

    function forceRender(){
        var v = window.ScReplayViewer;
        if (!v) return;
        if (typeof v.render === 'function') v.render();
        else if (typeof v.renderNow === 'function') v.renderNow();
        else if (typeof v.draw === 'function') v.draw();
    }

    function verifyAllChartCanvasesNonBlank(){
        var canvases = Array.prototype.slice.call(document.querySelectorAll('canvas'));
        var chartCanvases = canvases.filter(function(c){
            if (c.classList && c.classList.contains('chart-canvas')) return c.width > 10 && c.height > 10;
            var style = window.getComputedStyle(c);
            if (style.display === 'none' || style.visibility === 'hidden') return false;
            var rect = c.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return false;
            var idCls = ((c.id || '') + ' ' + (c.className || '') + ' ' + ((c.parentElement && c.parentElement.className) || '') + ' ' + ((c.parentElement && c.parentElement.id) || '')).toLowerCase();
            return idCls.indexOf('chart') >= 0 || idCls.indexOf('plot') >= 0 || idCls.indexOf('graph') >= 0;
        });
        if (chartCanvases.length === 0) return { ok: false, reason: 'No visible chart canvases found' };
        var nonBlank = 0;
        for (var i = 0; i < chartCanvases.length; i++){
            if (checkCanvasNonBlank(chartCanvases[i])) nonBlank++;
        }
        return { ok: nonBlank > 0 && nonBlank === chartCanvases.length, total: chartCanvases.length, nonBlank: nonBlank };
    }

    window.__verifyHelpers = {
        getState: getViewerState,
        clickMatchingButton: clickMatchingButton,
        setSelectValue: setSelectValue,
        checkCanvasNonBlank: checkCanvasNonBlank,
        forceRender: forceRender,
        verifyAllChartCanvasesNonBlank: verifyAllChartCanvasesNonBlank
    };
    return true;
})()
"@ | Out-Null

    $SuitesDir = Join-Path $ScriptDir "suites"
    $SuiteFiles = @(
        "suite_03_captures.ps1",
        "suite_04_06_core.ps1",
        "suite_07_08_combat.ps1",
        "suite_09_10_multi.ps1",
        "suite_07k_07m_debrief.ps1",
        "suite_11_12_models_bin.ps1",
        "suite_07n_13_fps_apsil.ps1",
        "suite_14_15_pack.ps1",
        "suite_16_17_v063_v064.ps1",
        "suite_18_v065.ps1",
        "suite_19_v070.ps1",
        "suite_20_v080.ps1",
        "suite_21_debrief_share.ps1",
        "suite_22_lotc.ps1",
        "suite_23_security_packsig.ps1",
        "suite_24_lot1c_perf.ps1",
        "suite_25_wave2_studio.ps1",
        "suite_26_wave4_maps_tracks_lru.ps1"
    )
    foreach ($sf in $SuiteFiles) {
        $sfPath = Join-Path $SuitesDir $sf
        if (-not (Test-Path $sfPath)) {
            throw "Required test suite file missing: $sfPath"
        }
        . $sfPath
    }

    Write-Host "=================================================================="
    if ($RunAllSuites) {
        Write-Host " ALL VIEWER VERIFICATIONS PASSED"
    } else {
        Write-Host " SELECTED VIEWER VERIFICATIONS PASSED (Suite=$Suite)"
    }
    Write-Host "=================================================================="
}
finally {
    if ($null -ne $ws) {
        try {
            if ($ws.State -eq [System.Net.WebSockets.WebSocketState]::Open) {
                $ws.CloseAsync([System.Net.WebSockets.WebSocketCloseStatus]::NormalClosure, "Done", [System.Threading.CancellationToken]::None).GetAwaiter().GetResult() | Out-Null
            }
        }
        catch {
        }
        try { $ws.Dispose() } catch { }
    }
    if ($null -ne $edgeProc -and -not $edgeProc.HasExited) {
        try { $edgeProc.Kill() } catch { }
        try { $edgeProc.WaitForExit(3000) | Out-Null } catch { }
    }
    if (Test-Path $TempUserDataDir) {
        try { Remove-Item -Path $TempUserDataDir -Recurse -Force -ErrorAction SilentlyContinue } catch { }
    }
    if ($TempSynthJsonl -and (Test-Path $TempSynthJsonl)) {
        try { Remove-Item -Path $TempSynthJsonl -Force -ErrorAction SilentlyContinue } catch { }
    }
    if ($TempCombatJsonl -and (Test-Path $TempCombatJsonl)) {
        try { Remove-Item -Path $TempCombatJsonl -Force -ErrorAction SilentlyContinue } catch { }
    }
    if ($TempOutlierJsonl -and (Test-Path $TempOutlierJsonl)) {
        try { Remove-Item -Path $TempOutlierJsonl -Force -ErrorAction SilentlyContinue } catch { }
    }
}

