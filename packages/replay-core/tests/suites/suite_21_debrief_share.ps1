    # ------------------------------------------------------------------
    # Suite 21 (W3 / D1): Offline DebriefShare WebCrypto Verification
    # ------------------------------------------------------------------
    if (Test-RunSuite @("21")) {
    Write-Host "[Verify] Running Suite 21 (DebriefShare offline WebCrypto)..."
    $s21Res = Invoke-Js -WebSocket $ws -Expression @"
(async function(){
    var V = window.ScReplayViewer;
    var DS = window.ApsilDebriefShare;
    var reasons = [];
    if (!V || !DS || typeof V.verifyDebriefPackage !== 'function' || typeof V.importDebriefPackageJson !== 'function') {
        return { ok: false, msg: 'missing_debrief_share_api' };
    }
    if (!window.crypto || !window.crypto.subtle) {
        return { ok: false, msg: 'CRYPTO_SUBTLE_UNAVAILABLE_ON_FILE_ORIGIN' };
    }
    var subtle = window.crypto.subtle;
    function b64u(bytes) {
        var s = '';
        for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function b64uJson(obj) { return b64u(new TextEncoder().encode(JSON.stringify(obj))); }
    async function shaHex(u8) {
        var buf = await subtle.digest('SHA-256', u8);
        return Array.from(new Uint8Array(buf)).map(function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
    }
    async function genKey() {
        var kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
        var jwk = await subtle.exportKey('jwk', kp.publicKey);
        var kid = (await shaHex(new TextEncoder().encode(jwk.x + '.' + jwk.y))).slice(0, 16);
        return { priv: kp.privateKey, pub: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, kid: kid };
    }
    var root = await genKey();
    var inst = await genKey();
    var nowMs = Date.now();
    var h = b64uJson({ alg: 'ES256', typ: 'apsil_install_cert/1', kid: root.kid });
    var p = b64uJson({
        schema: 'apsil_install_cert/1',
        iss: 'api.apsil.eu',
        aud: 'apsil-debrief-verify',
        sub: 'install:' + inst.kid,
        kid: inst.kid,
        iat: Math.floor(nowMs / 1000) - 60,
        exp: Math.floor(nowMs / 1000) + 90 * 86400,
        jwk: inst.pub
    });
    var cSig = b64u(new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, root.priv, new TextEncoder().encode(h + '.' + p))));
    var payload = new TextEncoder().encode('EDGE-FILE-ORIGIN-APREPLAY');
    var m = {
        schema: 'apsil_share_manifest/1',
        purpose: 'post_session_debrief',
        sender_display_name: 'EdgeTester',
        recording: { start_utc: new Date(nowMs - 10000).toISOString(), end_utc: new Date(nowMs).toISOString(), frames: 4, sha256: await shaHex(payload) },
        recipients_scope: 'participants_of_engagement',
        field_profile: 'debrief_v1',
        includes_telemetry: true,
        created_utc: new Date(nowMs).toISOString(),
        expires_utc: new Date(nowMs + 5 * 86400000).toISOString(),
        tool: { name: 'Apsil Agent', version: '0.7.6', sdk: 'sc-telemetry-v1' }
    };
    var canon = DS.canonicalizeManifest(m);
    var mSig = b64u(new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, inst.priv, new TextEncoder().encode(canon))));
    m.signature = { alg: 'ES256', key_id: inst.kid, public_key: inst.pub, install_cert: h + '.' + p + '.' + cSig, value: mSig };
    var pkg = { schema: 'apsil_debrief_package/1', manifest: m, payload: { format: 'apreplay', filename: 'edge.debrief.apreplay', encoding: 'base64', data_b64: btoa('EDGE-FILE-ORIGIN-APREPLAY') } };
    var trusted = [{ kid: root.kid, kty: 'EC', crv: 'P-256', x: root.pub.x, y: root.pub.y }];

    var rValid = await V.verifyDebriefPackage(pkg, { trustedRootKeys: trusted, nowMs: nowMs });
    if (!rValid.ok || rValid.code !== 'OK') reasons.push('valid_failed_' + rValid.code);

    var badPkg = JSON.parse(JSON.stringify(pkg));
    badPkg.manifest.sender_display_name = 'Tampered';
    var rTamper = await V.verifyDebriefPackage(badPkg, { trustedRootKeys: trusted, nowMs: nowMs });
    if (rTamper.ok || rTamper.code !== 'SIG_INVALID') reasons.push('tamper_not_rejected_' + rTamper.code);

    var rExpired = await V.verifyDebriefPackage(pkg, { trustedRootKeys: trusted, nowMs: nowMs + 10 * 86400000 });
    if (rExpired.ok || rExpired.code !== 'EXPIRED') reasons.push('expired_not_rejected_' + rExpired.code);

    var t0 = Date.parse('2026-12-26T00:00:00Z');
    var mk = function (off, x, pl) {
        return Array.from({ length: 8 }, function (_, i) {
            return { timestampUtc: new Date(t0 + off + i * 1000).toISOString(), worldFrame: 'PLANET_FIXED', planet: pl, worldPos: { x: x + i, y: 0, z: 10 } };
        });
    };
    var copOk = V.evaluateDebriefCopresence([{ frames: mk(0, 0, 'Daymar') }], { frames: mk(0, 200, 'Daymar') });
    if (!copOk.ok || copOk.status !== 'verified') reasons.push('copresence_pass_failed');
    var copNo = V.evaluateDebriefCopresence([{ frames: mk(0, 0, 'Daymar') }], { frames: mk(3600000, 90000, 'Hurston') });
    if (copNo.ok || copNo.status !== 'mismatch') reasons.push('copresence_fail_not_rejected');

    return { ok: reasons.length === 0, msg: reasons.join('; ') };
})()
"@
    if (-not $s21Res.ok) {
        throw "Suite 21 (DebriefShare WebCrypto) failed: $($s21Res.msg)"
    }
    Write-Host "[PASS] Suite 21 (DebriefShare offline WebCrypto under file:// CSP)"
    }
