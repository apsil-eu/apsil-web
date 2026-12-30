param(
    [string]$ManifestPath = "",
    [switch]$Check,
    [switch]$UpdateDocs
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ParentRoot = Split-Path -Parent $RepoRoot
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

# Resolve release-manifest.json
$ResolvedManifest = $null
$ExplicitManifest = -not [string]::IsNullOrWhiteSpace($ManifestPath)
if ($ExplicitManifest) {
    if (-not (Test-Path $ManifestPath)) {
        Write-Error "Manifest file not found: $ManifestPath"
        exit 1
    }
    $ResolvedManifest = (Resolve-Path $ManifestPath).Path
}
else {
    $localManifest = Join-Path $RepoRoot "release-manifest.json"
    if (Test-Path -LiteralPath $localManifest) {
        $ResolvedManifest = (Resolve-Path $localManifest).Path
    }
}

$Targets = @(
    (Join-Path $RepoRoot "apps/site/release-info.js"),
    (Join-Path $RepoRoot "apps/portal/release-info.js"),
    (Join-Path $RepoRoot "packages/replay-core/version.js")
)

if ($null -eq $ResolvedManifest) {
    if ($Check) {
        $missing = 0
        $refBytes = $null
        $refRel = $null
        foreach ($t in $Targets) {
            $rel = $t.Substring($RepoRoot.Length).TrimStart('\', '/')
            if (-not (Test-Path $t)) {
                Write-Host "[FAIL] Missing generated version file: $rel"
                $missing++
            }
            else {
                $txt = [System.IO.File]::ReadAllText($t, $Utf8NoBom)
                if ($txt -notmatch '(?:window|global)\.__APSIL_RELEASE__' -or
                    $txt -notmatch '(?:window|global)\.__APSIL_VERSION__' -or
                    $txt -notmatch '"schema"\s*:\s*"apsil_release_manifest/1"' -or
                    $txt -notmatch '"webTag"\s*:\s*"v\d+\.\d+\.\d+(?:\.\d+)?"') {
                    Write-Host "[FAIL] Invalid generated version file: $rel"
                    $missing++
                }
                else {
                    $actualBytes = [System.IO.File]::ReadAllBytes($t)
                    if ($null -eq $refBytes) {
                        $refBytes = $actualBytes
                        $refRel = $rel
                        Write-Host "[OK]   Standalone mode (no sibling manifest): $rel valid ($($actualBytes.Length) bytes)"
                    }
                    else {
                        $same = ($actualBytes.Length -eq $refBytes.Length)
                        if ($same) {
                            for ($i = 0; $i -lt $actualBytes.Length; $i++) {
                                if ($actualBytes[$i] -ne $refBytes[$i]) {
                                    $same = $false
                                    break
                                }
                            }
                        }
                        if (-not $same) {
                            Write-Host "[FAIL] Standalone version file drift: $rel differs from $refRel"
                            $missing++
                        }
                        else {
                            Write-Host "[OK]   Standalone mode (no sibling manifest): $rel matches $refRel ($($actualBytes.Length) bytes)"
                        }
                    }
                }
            }
        }
        if ($missing -gt 0) { exit 1 }
        Write-Host "[PASS] Version files present (standalone mode)."
        exit 0
    }
    Write-Error "No release-manifest.json found at $RepoRoot\release-manifest.json."
    exit 1
}

$manifestRaw = [System.IO.File]::ReadAllText($ResolvedManifest, $Utf8NoBom)
$m = $manifestRaw | ConvertFrom-Json

$agentShaRaw = ([string]$m.agent_zip_sha256).Trim().ToLowerInvariant()
$agentVtUrl = if ($agentShaRaw -match '^[0-9a-f]{64}$') { "https://www.virustotal.com/gui/file/" + $agentShaRaw } else { "" }

$fanmadePackStats = [ordered]@{
    status                 = "wip"
    ships_crafted          = 0
    ships_preview          = 0
    ships_inherited        = 0
    ships_covered_families = 0
    ships_total_families   = 0
    coverage_pct           = 0
    interiors_mapped       = 0
    maps_25d               = 0
    tracks_3d              = 0
}
if ($null -ne $m.PSObject.Properties["fanmade_pack_stats"] -and $null -ne $m.fanmade_pack_stats) {
    $st = $m.fanmade_pack_stats
    $cov = if ($null -ne $st.PSObject.Properties["ships_covered_families"]) { [int]$st.ships_covered_families } else { 0 }
    $tot = if ($null -ne $st.PSObject.Properties["ships_total_families"]) { [int]$st.ships_total_families } else { 0 }
    $pct = if ($tot -gt 0) { [int][Math]::Round(($cov * 100.0) / $tot) } else { 0 }
    $fanmadePackStats = [ordered]@{
        status                 = if ($null -ne $st.PSObject.Properties["status"] -and -not [string]::IsNullOrWhiteSpace([string]$st.status)) { [string]$st.status } else { "wip" }
        ships_crafted          = if ($null -ne $st.PSObject.Properties["ships_crafted"]) { [int]$st.ships_crafted } else { 0 }
        ships_preview          = if ($null -ne $st.PSObject.Properties["ships_preview"]) { [int]$st.ships_preview } else { 0 }
        ships_inherited        = if ($null -ne $st.PSObject.Properties["ships_inherited"]) { [int]$st.ships_inherited } else { 0 }
        ships_covered_families = $cov
        ships_total_families   = $tot
        coverage_pct           = $pct
        interiors_mapped       = if ($null -ne $st.PSObject.Properties["interiors_mapped"]) { [int]$st.interiors_mapped } else { 0 }
        maps_25d               = if ($null -ne $st.PSObject.Properties["maps_25d"]) { [int]$st.maps_25d } else { 0 }
        tracks_3d              = if ($null -ne $st.PSObject.Properties["tracks_3d"]) { [int]$st.tracks_3d } else { 0 }
    }
}

$updatedUtcRaw = $m.updated_utc
$updatedUtcStr = if ($updatedUtcRaw -is [System.DateTime]) {
    $updatedUtcRaw.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ", [System.Globalization.CultureInfo]::InvariantCulture)
}
elseif ($updatedUtcRaw -is [System.DateTimeOffset]) {
    $updatedUtcRaw.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ", [System.Globalization.CultureInfo]::InvariantCulture)
}
else {
    [string]$updatedUtcRaw
}

$releaseObj = [ordered]@{
    schema                   = [string]$m.schema
    updated_utc              = $updatedUtcStr
    contracts                = [string]$m.contracts
    agent                    = [string]$m.agent
    web                      = [string]$m.web
    contractsTag             = "v" + [string]$m.contracts
    agentTag                 = "v" + [string]$m.agent
    webTag                   = "v" + [string]$m.web
    sdk = [ordered]@{
        tag          = [string]$m.sdk.tag
        commit       = [string]$m.sdk.commit
        commit_short = [string]$m.sdk.commit_short
        repo_url     = [string]$m.sdk.repo_url
    }
    sdkTag                   = [string]$m.sdk.tag
    sdkCommitShort           = [string]$m.sdk.commit_short
    agent_zip_name           = [string]$m.agent_zip_name
    agent_zip_sha256         = [string]$m.agent_zip_sha256
    agent_virustotal_url     = $agentVtUrl
    agent_release_url        = [string]$m.agent_release_url
    agent_download_url       = [string]$m.agent_download_url
    contracts_release_url    = [string]$m.contracts_release_url
    web_release_url          = [string]$m.web_release_url
    replay_live_url          = [string]$m.replay_live_url
    fanmade_pack_sha256      = [string]$m.fanmade_pack_sha256
    fanmade_pack_license_url = [string]$m.fanmade_pack_license_url
    fanmade_pack_stats       = $fanmadePackStats
}

function ConvertTo-JsonStringLiteral {
    param([string]$Value)
    if ($null -eq $Value) { return "null" }
    $sb = New-Object System.Text.StringBuilder
    [void]$sb.Append('"')
    for ($i = 0; $i -lt $Value.Length; $i++) {
        $ch = $Value[$i]
        $code = [int][char]$ch
        if ($ch -eq '"') { [void]$sb.Append('\"') }
        elseif ($ch -eq '\') { [void]$sb.Append('\\') }
        elseif ($code -eq 8) { [void]$sb.Append('\b') }
        elseif ($code -eq 12) { [void]$sb.Append('\f') }
        elseif ($code -eq 10) { [void]$sb.Append('\n') }
        elseif ($code -eq 13) { [void]$sb.Append('\r') }
        elseif ($code -eq 9) { [void]$sb.Append('\t') }
        elseif ($code -lt 32) { [void]$sb.Append(('\u{0:x4}' -f $code)) }
        else { [void]$sb.Append($ch) }
    }
    [void]$sb.Append('"')
    return $sb.ToString()
}

function ConvertTo-DeterministicJson {
    param(
        [object]$Value,
        [int]$Indent = 0
    )
    if ($null -eq $Value) { return "null" }
    if ($Value -is [bool]) { return $(if ($Value) { "true" } else { "false" }) }
    if ($Value -is [byte] -or $Value -is [int16] -or $Value -is [int32] -or $Value -is [int64] -or
        $Value -is [uint16] -or $Value -is [uint32] -or $Value -is [uint64] -or
        $Value -is [single] -or $Value -is [double] -or $Value -is [decimal]) {
        return [System.Convert]::ToString($Value, [System.Globalization.CultureInfo]::InvariantCulture)
    }
    if ($Value -is [string]) {
        return (ConvertTo-JsonStringLiteral -Value $Value)
    }
    if ($Value -is [System.Collections.IDictionary]) {
        $keys = @($Value.Keys)
        if ($keys.Count -eq 0) { return "{}" }
        $pad = " " * ($Indent + 2)
        $closePad = " " * $Indent
        $entries = New-Object System.Collections.Generic.List[string]
        foreach ($k in $keys) {
            $kLit = ConvertTo-JsonStringLiteral -Value ([string]$k)
            $vLit = ConvertTo-DeterministicJson -Value $Value[$k] -Indent ($Indent + 2)
            $entries.Add("$pad${kLit}: $vLit")
        }
        return "{`n" + ($entries -join ",`n") + "`n$closePad}"
    }
    return (ConvertTo-JsonStringLiteral -Value ([string]$Value))
}

$jsonLiteral = ConvertTo-DeterministicJson -Value $releaseObj -Indent 0
$webTag = $releaseObj.webTag

$jsContent = @"
/* AUTO-GENERATED by scripts/Sync-Versions.ps1 from release-manifest.json — DO NOT EDIT MANUALLY. */
(function (global) {
  "use strict";
  var RELEASE = $jsonLiteral;
  global.__APSIL_RELEASE__ = RELEASE;
  global.__APSIL_VERSION__ = RELEASE.webTag;

  function resolveVersionValue(key) {
    if (key === "web") return RELEASE.webTag;
    if (key === "agent") return RELEASE.agentTag;
    if (key === "contracts") return RELEASE.contractsTag;
    if (key === "sdk") return RELEASE.sdkTag;
    if (key === "sdk-commit") return RELEASE.sdkCommitShort;
    return "";
  }

  function resolveRawVersion(key) {
    if (key === "web") return RELEASE.web;
    if (key === "agent") return RELEASE.agent;
    if (key === "contracts") return RELEASE.contracts;
    if (key === "sdk") return RELEASE.sdkTag;
    return "";
  }

  function resolveReleaseField(key) {
    if (key === "agent_zip_name") return RELEASE.agent_zip_name;
    if (key === "agent_zip_sha256") return RELEASE.agent_zip_sha256;
    if (key === "agent_virustotal_url") return RELEASE.agent_virustotal_url || "";
    if (key === "agent_release_url") return RELEASE.agent_release_url;
    if (key === "agent_download_url") return RELEASE.agent_download_url;
    if (key === "contracts_release_url") return RELEASE.contracts_release_url;
    if (key === "web_release_url") return RELEASE.web_release_url;
    if (key === "replay_live_url") return RELEASE.replay_live_url;
    if (key === "fanmade_pack_sha256") return RELEASE.fanmade_pack_sha256;
    if (key === "fanmade_pack_license_url") return RELEASE.fanmade_pack_license_url;
    if (key === "sdk_repo_url") return RELEASE.sdk ? RELEASE.sdk.repo_url : "";
    if (key && key.indexOf("fanmade_pack_stats.") === 0) {
      var stats = RELEASE.fanmade_pack_stats;
      if (!stats) return "";
      var subKey = key.slice("fanmade_pack_stats.".length);
      if (subKey === "coverage_pct") {
        if (typeof stats.coverage_pct === "number") return String(stats.coverage_pct);
        var tot = Number(stats.ships_total_families) || 0;
        var cov = Number(stats.ships_covered_families) || 0;
        return tot > 0 ? String(Math.round((cov * 100) / tot)) : "0";
      }
      if (Object.prototype.hasOwnProperty.call(stats, subKey) && stats[subKey] !== null && stats[subKey] !== undefined) {
        return String(stats[subKey]);
      }
      return "";
    }
    return "";
  }

  function applyReleaseMetadata(root) {
    if (!global.document) return;
    var scope = root || global.document;
    var i, el, val;

    var verNodes = scope.querySelectorAll("[data-apsil-ver]");
    for (i = 0; i < verNodes.length; i += 1) {
      el = verNodes[i];
      val = resolveVersionValue(el.getAttribute("data-apsil-ver"));
      if (val) el.textContent = val;
    }

    var rawNodes = scope.querySelectorAll("[data-apsil-ver-raw]");
    for (i = 0; i < rawNodes.length; i += 1) {
      el = rawNodes[i];
      val = resolveRawVersion(el.getAttribute("data-apsil-ver-raw"));
      if (val) el.textContent = val;
    }

    var relNodes = scope.querySelectorAll("[data-apsil-release]");
    for (i = 0; i < relNodes.length; i += 1) {
      el = relNodes[i];
      val = resolveReleaseField(el.getAttribute("data-apsil-release"));
      if (val !== "") el.textContent = val;
    }

    var progNodes = scope.querySelectorAll("progress[data-apsil-progress-value]");
    for (i = 0; i < progNodes.length; i += 1) {
      el = progNodes[i];
      var maxKey = el.getAttribute("data-apsil-progress-max");
      var valKey = el.getAttribute("data-apsil-progress-value");
      var maxRaw = maxKey ? Number(resolveReleaseField(maxKey)) : NaN;
      var valRaw = valKey ? Number(resolveReleaseField(valKey)) : NaN;
      if (isFinite(maxRaw) && maxRaw > 0) el.max = maxRaw;
      if (isFinite(valRaw) && valRaw >= 0) el.value = valRaw;
    }

    var hrefNodes = scope.querySelectorAll("[data-apsil-href]");
    for (i = 0; i < hrefNodes.length; i += 1) {
      el = hrefNodes[i];
      var hrefKey = el.getAttribute("data-apsil-href");
      val = resolveReleaseField(hrefKey);
      var safeHref = typeof val === "string" && /^https:\/\//i.test(val);
      if (safeHref && hrefKey === "agent_virustotal_url") {
        var vtMatch = /^https:\/\/www\.virustotal\.com\/gui\/file\/([0-9a-f]{64})$/i.exec(val);
        var relSha = String(RELEASE.agent_zip_sha256 || "").trim().toLowerCase();
        safeHref = Boolean(vtMatch && /^[0-9a-f]{64}$/.test(relSha) && vtMatch[1].toLowerCase() === relSha);
      }
      if (safeHref) {
        el.setAttribute("href", val);
      } else {
        el.removeAttribute("href");
      }
    }

    var dlNodes = scope.querySelectorAll("[data-apsil-download]");
    for (i = 0; i < dlNodes.length; i += 1) {
      el = dlNodes[i];
      val = resolveReleaseField(el.getAttribute("data-apsil-download"));
      if (val) el.setAttribute("download", val);
    }
  }

  global.__APSIL_APPLY_RELEASE__ = applyReleaseMetadata;

  if (global.document) {
    if (global.document.readyState === "loading") {
      global.document.addEventListener("DOMContentLoaded", function () { applyReleaseMetadata(global.document); });
    } else {
      applyReleaseMetadata(global.document);
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
"@

$normalizedJs = $jsContent.Replace("`r`n", "`n").Replace("`r", "`n") + "`n"
$expectedBytes = $Utf8NoBom.GetBytes($normalizedJs)

$drifted = New-Object System.Collections.Generic.List[string]

foreach ($t in $Targets) {
    $rel = $t.Substring($RepoRoot.Length).TrimStart('\', '/')
    if ($Check) {
        if (-not (Test-Path $t)) {
            Write-Host "[FAIL] Missing target: $rel"
            $drifted.Add($rel)
            continue
        }
        $actualBytes = [System.IO.File]::ReadAllBytes($t)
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
            $firstDiff = -1
            $minLen = [Math]::Min($actualBytes.Length, $expectedBytes.Length)
            for ($i = 0; $i -lt $minLen; $i++) {
                if ($actualBytes[$i] -ne $expectedBytes[$i]) { $firstDiff = $i; break }
            }
            if ($firstDiff -lt 0 -and $actualBytes.Length -ne $expectedBytes.Length) { $firstDiff = $minLen }
            Write-Host "[FAIL] Out of sync: $rel (actual=$($actualBytes.Length)B, expected=$($expectedBytes.Length)B, firstDiffByte=$firstDiff; run scripts/Sync-Versions.ps1)"
            $drifted.Add($rel)
        }
        else {
            Write-Host "[OK]   In sync: $rel ($($actualBytes.Length) bytes, LF, UTF-8 no BOM)"
        }
    }
    else {
        $dir = Split-Path -Parent $t
        if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
        [System.IO.File]::WriteAllBytes($t, $expectedBytes)
        Write-Host "[SYNC] Wrote $rel ($($expectedBytes.Length) bytes, web=$webTag, agent=$($releaseObj.agentTag))"
    }
}

if ($Check) {
    if ($drifted.Count -gt 0) {
        Write-Host "[FAIL] Version drift detected in: $($drifted -join ', ')"
        exit 1
    }
    Write-Host "[PASS] All runtime version targets match $ResolvedManifest ($webTag)"
}
else {
    Write-Host "[DONE] Synchronized $($Targets.Count) version JS target(s) from $ResolvedManifest."
}
exit 0
