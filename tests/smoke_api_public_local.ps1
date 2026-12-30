param(
    [switch]$NoRestore
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$Csproj = Join-Path $RepoRoot "apps/api/Apsil.Api.csproj"

$NodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($null -eq $NodeCmd) {
    throw "Node.js executable not found in PATH (required for cross-platform smoke probe)."
}

$DotnetCmd = Get-Command dotnet -ErrorAction SilentlyContinue
if ($null -eq $DotnetCmd) {
    throw "dotnet executable not found in PATH."
}

function Get-FreeTcpPort {
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
    $listener.Start()
    $port = ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
    $listener.Stop()
    return $port
}

$TempGuid = [Guid]::NewGuid().ToString("N")
$TempBase = if (-not [string]::IsNullOrWhiteSpace($env:TEMP)) { $env:TEMP } else { [System.IO.Path]::GetTempPath() }
$TempApiOut = Join-Path $TempBase ("apsil_api_smoke_" + $TempGuid)
$TempProbeJs = Join-Path $TempBase ("apsil_api_probe_" + $TempGuid + ".mjs")

$apiProc = $null
try {
    New-Item -ItemType Directory -Path $TempApiOut -Force | Out-Null
    $assetsJson = Join-Path $RepoRoot "apps/api/obj/project.assets.json"
    $useNoRestore = $NoRestore.IsPresent -or (Test-Path $assetsJson)

    $buildArgs = @("build", $Csproj, "-c", "Release", "-p:BuildProfile=public-local", "-o", $TempApiOut, "-m:1", "--nologo")
    if ($useNoRestore) {
        $buildArgs += "--no-restore"
    }
    Write-Host "[SMOKE] Building public-local Apsil.Api into isolated temp output..."
    & $DotnetCmd.Source @buildArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to build public-local Apsil.Api (exit $LASTEXITCODE)."
    }

    $dllPath = Join-Path $TempApiOut "Apsil.Api.dll"
    if (-not (Test-Path $dllPath)) {
        throw "Built Apsil.Api.dll not found at $dllPath"
    }

    $port = Get-FreeTcpPort
    $baseUrl = "http://127.0.0.1:$port"

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $DotnetCmd.Source
    $psi.Arguments = "`"$dllPath`""
    $psi.WorkingDirectory = $TempApiOut
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.EnvironmentVariables["ASPNETCORE_ENVIRONMENT"] = "Development"
    $psi.EnvironmentVariables["APSIL_AUTH_STORE"] = "memory"
    $psi.EnvironmentVariables["APSIL_ADMIN_DISCORD_IDS"] = "smoke-admin-1"
    $psi.EnvironmentVariables["APSIL_PORTAL_URL"] = "$baseUrl/"
    $psi.EnvironmentVariables["ASPNETCORE_URLS"] = $baseUrl

    $apiProc = [System.Diagnostics.Process]::Start($psi)

    $probeCode = @"
const base = process.argv[2];

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT_FAILED: ' + msg);
}

async function waitReady(deadlineMs) {
  while (Date.now() < deadlineMs) {
    try {
      const r = await fetch(base + '/healthz');
      if (r.status === 200) return;
    } catch (_) {}
    await new Promise((res) => setTimeout(res, 150));
  }
  throw new Error('API did not become ready on ' + base);
}

async function req(path, opts = {}) {
  const r = await fetch(base + path, opts);
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) {}
  return { status: r.status, text, json, headers: r.headers };
}

async function main() {
  await waitReady(Date.now() + 15000);

  // 1. /healthz
  const hz = await req('/healthz');
  assert(hz.status === 200 && hz.text.trim() === 'ok', '/healthz expected 200 ok, got ' + hz.status + ' ' + hz.text);
  console.log('[PASS] GET /healthz -> 200 ok');

  // 2. /health
  const h = await req('/health');
  assert(h.status === 200 && h.json && h.json.profile === 'public-local' && h.json.auth_ready === true, '/health mismatch: ' + h.text);
  console.log('[PASS] GET /health -> 200 public-local auth_ready=true');

  // 3. /time
  const t = await req('/time');
  assert(t.status === 200 && t.json && t.json.protocol === 'cristian-v1' && t.json.server_utc_ms > 0 && /Z$/.test(t.json.iso_utc || ''), '/time mismatch: ' + t.text);
  console.log('[PASS] GET /time -> 200 cristian-v1 UTC');

  // 4. JWKS
  const jwks = await req('/.well-known/jwks.json');
  assert(jwks.status === 200 && jwks.json && Array.isArray(jwks.json.keys) && jwks.json.keys.length >= 1, 'JWKS invalid');
  const k0 = jwks.json.keys[0];
  assert(k0.kty === 'EC' && k0.crv === 'P-256' && !('d' in k0), 'JWKS key must be public EC P-256 without private scalar d');
  console.log('[PASS] GET /.well-known/jwks.json -> 200 public EC P-256');

  // 5. DebriefShare cert issuance excluded in public-local
  const cert = await req('/auth/share-key-cert', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert(cert.status === 404, '/auth/share-key-cert must be 404 in public-local, got ' + cert.status);
  console.log('[PASS] POST /auth/share-key-cert -> 404 (isolated from public-local)');

  // 6. RFC 8628 device flow + per-device_code slow_down
  const dev = await req('/oauth/device', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'client_id=apsil-agent'
  });
  assert(dev.status === 200 && dev.json && dev.json.device_code && dev.json.user_code && dev.json.interval === 5, '/oauth/device mismatch: ' + dev.text);

  const poll1 = await req('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code&device_code=' + encodeURIComponent(dev.json.device_code)
  });
  assert(poll1.status === 400 && poll1.json && poll1.json.error === 'authorization_pending', '1st poll expected authorization_pending, got ' + poll1.status + ' ' + poll1.text);

  const poll2 = await req('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code&device_code=' + encodeURIComponent(dev.json.device_code)
  });
  assert(poll2.status === 400 && poll2.json && poll2.json.error === 'slow_down', '2nd poll expected slow_down, got ' + poll2.status + ' ' + poll2.text);
  console.log('[PASS] RFC 8628 per-device_code slow_down -> 400 slow_down');

  // 7. Cookie login, ISO-8601 UTC & build_profile on /me
  const login = await req('/internal/test-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ discord_id: 'smoke-user-1', display_name: 'SmokePilot' })
  });
  assert(login.status === 200 && login.json && login.json.csrf_token, '/internal/test-login failed: ' + login.status + ' ' + login.text);
  const setCookie = login.headers.get('set-cookie') || '';
  const cookieMatch = /apsil_session=[^;]+/.exec(setCookie);
  assert(cookieMatch, 'Missing apsil_session cookie on login');
  const cookieHeader = cookieMatch[0];
  const csrf = login.json.csrf_token;

  const meCookie = await req('/me', { headers: { Cookie: cookieHeader } });
  assert(meCookie.status === 200 && meCookie.json && meCookie.json.signed_in === true, '/me cookie failed: ' + meCookie.text);
  assert(meCookie.json.build_profile === 'public-local', '/me build_profile mismatch: ' + meCookie.text);
  assert(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(\+00:00|Z)$/.test(meCookie.json.user.created_at || ''), 'user.created_at not ISO-8601 UTC: ' + meCookie.json.user.created_at);
  console.log('[PASS] GET /me -> build_profile=public-local, ISO-8601 UTC timestamps');

  // 8. Approve device, issue tokens, test strict RFC 9700 reuse revocation (zero grace window)
  const appr = await req('/oauth/device/approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader, 'X-Apsil-Csrf': csrf },
    body: JSON.stringify({ user_code: dev.json.user_code, device_label: 'Smoke PC' })
  });
  assert(appr.status === 200 && appr.json && appr.json.approved === true, '/oauth/device/approve failed: ' + appr.status + ' ' + appr.text);

  const tok1 = await req('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code&device_code=' + encodeURIComponent(dev.json.device_code)
  });
  assert(tok1.status === 200 && tok1.json && tok1.json.access_token && tok1.json.refresh_token, 'token exchange failed: ' + tok1.status + ' ' + tok1.text);
  const access1 = tok1.json.access_token;
  const rt1 = tok1.json.refresh_token;

  const meBearer1 = await req('/me', { headers: { Authorization: 'Bearer ' + access1 } });
  assert(meBearer1.status === 200, 'Bearer /me before reuse failed: ' + meBearer1.status);

  const rot = await req('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(rt1)
  });
  assert(rot.status === 200 && rot.json && rot.json.refresh_token && rot.json.refresh_token !== rt1, 'refresh rotation failed: ' + rot.status + ' ' + rot.text);
  const rt2 = rot.json.refresh_token;

  // Replay RT1 -> must immediately revoke family + device (zero grace window)
  const reuse = await req('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(rt1)
  });
  assert(reuse.status === 400 && reuse.json && reuse.json.error === 'invalid_grant', 'RT1 replay expected 400 invalid_grant, got ' + reuse.status + ' ' + reuse.text);

  const afterReuse = await req('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(rt2)
  });
  assert(afterReuse.status === 400 && afterReuse.json && afterReuse.json.error === 'invalid_grant', 'RT2 after reuse expected 400 invalid_grant, got ' + afterReuse.status + ' ' + afterReuse.text);

  const meBearer2 = await req('/me', { headers: { Authorization: 'Bearer ' + access1 } });
  assert(meBearer2.status === 401, 'Bearer /me after RT reuse expected 401 (device revoked), got ' + meBearer2.status);
  console.log('[PASS] RFC 9700 refresh token reuse -> immediate family + device revocation (0 grace window)');

  // 8b. Lot 2: /oauth/device/approve oracle collapse (reusing already-approved code -> invalid_code)
  const apprAgain = await req('/oauth/device/approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader, 'X-Apsil-Csrf': csrf },
    body: JSON.stringify({ user_code: dev.json.user_code, device_label: 'Reuse Attempt' })
  });
  assert(apprAgain.status === 400 && apprAgain.json && apprAgain.json.error === 'invalid_code', 'approve reuse expected 400 invalid_code, got ' + apprAgain.status + ' ' + apprAgain.text);
  console.log('[PASS] POST /oauth/device/approve oracle collapsed -> 400 invalid_code');

  // 8c. Lot 2: GDPR /me/export requires POST + CSRF, returns discord_id + retention metadata
  const expGet = await req('/me/export', { method: 'GET', headers: { Cookie: cookieHeader } });
  assert(expGet.status === 405, 'GET /me/export expected 405, got ' + expGet.status);
  const expNoCsrf = await req('/me/export', { method: 'POST', headers: { Cookie: cookieHeader } });
  assert(expNoCsrf.status === 401, 'POST /me/export without CSRF expected 401, got ' + expNoCsrf.status);
  const expOk = await req('/me/export', { method: 'POST', headers: { Cookie: cookieHeader, 'X-Apsil-Csrf': csrf } });
  assert(
    expOk.status === 200 &&
    expOk.json &&
    expOk.json.telemetry_included === false &&
    expOk.json.audit_log_retention_days === 180 &&
    expOk.json.audit_log_truncated === false &&
    expOk.json.user &&
    expOk.json.user.discord_id === 'smoke-user-1',
    'POST /me/export payload mismatch: ' + expOk.text
  );
  console.log('[PASS] POST /me/export (CSRF, discord_id, audit_log_retention_days=180, truncated=false)');

  // 8d. Lot 2A: PATCH /me/privacy locked in public-local (403 feature_locked)
  const privLocked = await req('/me/privacy', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookieHeader, 'X-Apsil-Csrf': csrf },
    body: JSON.stringify({ privacy_level: 'Exact' })
  });
  assert(
    privLocked.status === 403 && privLocked.json && privLocked.json.error === 'feature_locked',
    'PATCH /me/privacy in public-local expected 403 feature_locked, got ' + privLocked.status + ' ' + privLocked.text
  );
  console.log('[PASS] PATCH /me/privacy -> 403 feature_locked (public-local)');

  // 9. GDPR DELETE /me
  const del = await req('/me', {
    method: 'DELETE',
    headers: { Cookie: cookieHeader, 'X-Apsil-Csrf': csrf }
  });
  assert(del.status === 200 && del.json && del.json.deleted === true, 'DELETE /me failed: ' + del.status + ' ' + del.text);
  console.log('[PASS] DELETE /me -> 200 deleted=true');

  // 10. FUNC-WEB-018: /admin/overview pagination, offset/limit, clamping & RBAC
  const seedUsers = [
    { discord_id: 'smoke-admin-1', display_name: 'SmokeAdmin' },
    { discord_id: 'smoke-page-u2', display_name: 'PagePilot2' },
    { discord_id: 'smoke-page-u3', display_name: 'PagePilot3' },
    { discord_id: 'smoke-page-u4', display_name: 'PagePilot4' }
  ];
  let adminCookie = '';
  let userCookie = '';
  for (const su of seedUsers) {
    const lr = await req('/internal/test-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(su)
    });
    assert(lr.status === 200, 'seed login failed for ' + su.discord_id);
    const sc = lr.headers.get('set-cookie') || '';
    const cm = /apsil_session=[^;]+/.exec(sc);
    assert(cm, 'missing cookie for ' + su.discord_id);
    if (su.discord_id === 'smoke-admin-1') adminCookie = cm[0];
    if (su.discord_id === 'smoke-page-u2') userCookie = cm[0];
  }
  const nonAdminOv = await req('/admin/overview', { headers: { Cookie: userCookie } });
  assert(nonAdminOv.status === 403, 'non-admin /admin/overview expected 403, got ' + nonAdminOv.status);

  const p1 = await req('/admin/overview?page=1&pageSize=2', { headers: { Cookie: adminCookie } });
  assert(p1.status === 200 && p1.json && p1.json.stats && Array.isArray(p1.json.users) && p1.json.pagination, 'page 1 invalid: ' + p1.text);
  assert(p1.json.stats.total_users === 4 && p1.json.users.length === 2, 'page 1 count mismatch: ' + p1.text);
  assert(p1.json.pagination.page === 1 && p1.json.pagination.page_size === 2 && p1.json.pagination.total_pages === 2 && p1.json.pagination.has_prev === false && p1.json.pagination.has_next === true, 'page 1 metadata mismatch: ' + p1.text);

  const p2 = await req('/admin/overview?page=2&pageSize=2', { headers: { Cookie: adminCookie } });
  assert(p2.status === 200 && p2.json.users.length === 2 && p2.json.pagination.has_prev === true && p2.json.pagination.has_next === false, 'page 2 mismatch: ' + p2.text);
  const p1Ids = new Set(p1.json.users.map((u) => u.id));
  assert(p2.json.users.every((u) => !p1Ids.has(u.id)), 'page 1 and page 2 users overlap');

  const offLim = await req('/admin/overview?offset=1&limit=2', { headers: { Cookie: adminCookie } });
  assert(offLim.status === 200 && offLim.json.users.length === 2 && offLim.json.pagination.offset === 1 && offLim.json.pagination.limit === 2, 'offset/limit mismatch: ' + offLim.text);

  const clamped = await req('/admin/overview?page=0&pageSize=999', { headers: { Cookie: adminCookie } });
  assert(clamped.status === 200 && clamped.json.pagination.page === 1 && clamped.json.pagination.page_size === 100 && clamped.json.users.length === 4, 'clamping mismatch: ' + clamped.text);
  console.log('[PASS] GET /admin/overview pagination (page/pageSize, offset/limit, clamp<=100, RBAC 403)');
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
"@
    [System.IO.File]::WriteAllText($TempProbeJs, $probeCode, (New-Object System.Text.UTF8Encoding($false)))

    & $NodeCmd.Source $TempProbeJs $baseUrl
    if ($LASTEXITCODE -ne 0) {
        $errText = ""
        if ($null -ne $apiProc -and $apiProc.HasExited) {
            $errText = $apiProc.StandardError.ReadToEnd()
        }
        throw "public-local Apsil.Api smoke test failed (exit $LASTEXITCODE). $errText"
    }
    # Verify APSIL_AUTH_STORE=memory is rejected in Production (V2-M06)
    $prodPsi = New-Object System.Diagnostics.ProcessStartInfo
    $prodPsi.FileName = $DotnetCmd.Source
    $prodPsi.Arguments = "`"$dllPath`""
    $prodPsi.WorkingDirectory = $TempApiOut
    $prodPsi.UseShellExecute = $false
    $prodPsi.RedirectStandardOutput = $true
    $prodPsi.RedirectStandardError = $true
    $prodPsi.EnvironmentVariables["ASPNETCORE_ENVIRONMENT"] = "Production"
    $prodPsi.EnvironmentVariables["APSIL_AUTH_STORE"] = "memory"
    $prodPsi.EnvironmentVariables["ASPNETCORE_URLS"] = "http://127.0.0.1:$(Get-FreeTcpPort)"
    $prodProc = [System.Diagnostics.Process]::Start($prodPsi)
    try {
        $exited = $prodProc.WaitForExit(5000)
        if (-not $exited) {
            try { $prodProc.Kill() } catch {}
            throw "V2-M06 failed: API with APSIL_AUTH_STORE=memory did not fail fast in Production!"
        }
        if ($prodProc.ExitCode -eq 0) {
            throw "V2-M06 failed: API exited with code 0 in Production with APSIL_AUTH_STORE=memory!"
        }
        Write-Host "[PASS] Production + APSIL_AUTH_STORE=memory refused startup (exit=$($prodProc.ExitCode))"
    }
    finally {
        if ($null -ne $prodProc) { try { $prodProc.Dispose() } catch {} }
    }
    Write-Host "[ALL PASS] smoke_api_public_local.ps1 completed successfully."
}
finally {
    if ($null -ne $apiProc -and -not $apiProc.HasExited) {
        try {
            $apiProc.Kill()
            [void]$apiProc.WaitForExit(3000)
        }
        catch { }
    }
    if ($null -ne $apiProc) {
        try { $apiProc.Dispose() } catch { }
    }
    if (Test-Path $TempProbeJs) {
        try { Remove-Item -Path $TempProbeJs -Force -ErrorAction SilentlyContinue } catch { }
    }
    if (Test-Path $TempApiOut) {
        try { Remove-Item -Path $TempApiOut -Recurse -Force -ErrorAction SilentlyContinue } catch { }
    }
}
exit 0
