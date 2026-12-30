    # ------------------------------------------------------------------
    # Suite 23 (Lot 2): XSS / SVG / CSV hardening & ES256 Pack Signature
    # ------------------------------------------------------------------
    if (Test-RunSuite @("23")) {
    Write-Host "[Verify] Running Suite 23 (XSS/SVG/CSV hardening + ES256 pack signature)..."
    $s23Res = Invoke-Js -WebSocket $ws -AwaitPromise $true -Expression @"
(async function(){
    var V = window.ScReplayViewer;
    var PS = window.ApsilPackSignature;
    var reasons = [];
    if (!V || !PS || typeof V.verifyPackSignature !== 'function') {
        return { ok: false, msg: 'missing_pack_signature_api' };
    }

    window.__xss1 = 0;
    window.__xss2 = 0;
    window.__xss3 = 0;
    window.__xssSvg = 0;

    // 1. V2-H10 / V2-H11: malicious team + bookmarks in imported session manifest
    var badTeam = '" onclick="window.__xss1=1';
    var badFi = '0" onmouseover="window.__xss2=1';
    var badLbl = '<img src=x onerror="window.__xss3=1">';
    var manifest = {
        schema: 'apsil_session/1',
        sessionName: 'SecTest',
        bookmarks: [{ id: 'bm1', frameIndex: badFi, relTimeSec: 1.5, label: badLbl }],
        players: [{ id: 'p_sec', name: 'SecPilot', filename: 'sec.jsonl', team: badTeam, visible: true, timeOffsetMs: 0 }]
    };
    await V.importSessionPackJson(JSON.stringify(manifest), 'sec-manifest.apsil-session.json');
    var bms = V.getBookmarks();
    if (!bms || bms.length !== 1 || bms[0].frameIndex !== 0) {
        reasons.push('bookmark_frameIndex_not_sanitized=' + JSON.stringify(bms));
    }
    var debriefHtml = document.getElementById('debriefContent') ? document.getElementById('debriefContent').innerHTML : '';
    if (debriefHtml.indexOf('onmouseover') >= 0 || debriefHtml.indexOf('<img') >= 0) {
        reasons.push('bookmark_xss_attr_leaked');
    }
    if (window.__xss1 || window.__xss2 || window.__xss3) {
        reasons.push('xss_executed');
    }

    // 2. V2-C02: CSV formula guard
    var fManifest = {
        schema: 'apsil_session/1',
        sessionName: 'CsvFormula',
        bookmarks: [{ id: 'bmf', frameIndex: 0, relTimeSec: 0, label: '=HYPERLINK("bad")' }],
        players: []
    };
    await V.importSessionPackJson(JSON.stringify(fManifest), 'csv.apsil-session.json');
    var csv2 = V.buildDebriefCsv();
    if (csv2.indexOf('"\'=HYPERLINK') < 0) {
        reasons.push('csv_formula_not_neutralized');
    }

    // 3. V2-M11: SVG floorplan DOMParser strict allowlist
    var evilSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" onload="window.__xssSvg=1"><script>window.__xssSvg=1</script><foreignObject width="10" height="10"><div>x</div></foreignObject><path d="M0 0 L10 10" stroke="url(#x)" onclick="window.__xssSvg=1" style="fill:red"/><a href="javascript:alert(1)"><rect width="5" height="5"/></a></svg>';
    var fpObj = {
        schema: 'apsil_floorplan/1',
        name: 'EvilPlan',
        decks: [{ label: 'D1', zMin: -5, zMax: 5, svg: evilSvg }]
    };
    var fpLoaded = V.loadFloorplanObject(fpObj, 'evil.json');
    if (fpLoaded && fpLoaded.firstDeckCleanSvg) {
        var cs = fpLoaded.firstDeckCleanSvg.toLowerCase();
        if (cs.indexOf('<script') >= 0 || cs.indexOf('foreignobject') >= 0 || cs.indexOf('onclick') >= 0 || cs.indexOf('onload') >= 0 || cs.indexOf('javascript:') >= 0 || cs.indexOf('style=') >= 0 || cs.indexOf('url(') >= 0) {
            reasons.push('svg_sanitizer_leak=' + cs);
        }
    } else {
        reasons.push('svg_floorplan_not_loaded');
    }
    V.clearFloorplan();
    if (window.__xssSvg) reasons.push('svg_xss_executed');

    // 4. Option (b): WebCrypto ES256 pack signature verification under file:// CSP
    var subtle = window.crypto.subtle;
    var kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    var jwk = await subtle.exportKey('jwk', kp.publicKey);
    var kid = 'testkid000000001';
    var trusted = [{ kty: 'EC', crv: 'P-256', alg: 'ES256', kid: kid, x: jwk.x, y: jwk.y }];
    var basePack = { meta: { schema: 'apsil_unified_pack/1', pack_format: '2.0', profile: 'test-signed' }, ships: [], models_3d: {}, interiors_25d: {} };
    var canonBytes = new TextEncoder().encode(PS.canonicalizePackPayload(basePack));
    var hashBuf = await subtle.digest('SHA-256', canonBytes);
    var hashHex = Array.from(new Uint8Array(hashBuf)).map(function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
    var sigBuf = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, canonBytes));
    var sigB64u = btoa(String.fromCharCode.apply(null, sigBuf)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    basePack.meta.signature = { alg: 'ES256', kid: kid, signed_utc: '2026-12-27T15:00:00Z', payload_sha256: hashHex, value: sigB64u };

    var rv = await V.verifyPackSignature(basePack, { trustedKeys: trusted });
    if (!rv.verified || rv.status !== 'verified' || rv.code !== 'OK') {
        reasons.push('packsig_valid_failed=' + JSON.stringify(rv));
    }
    var badPack = JSON.parse(JSON.stringify(basePack));
    badPack.meta.profile = 'tampered';
    var rb = await V.verifyPackSignature(badPack, { trustedKeys: trusted });
    if (rb.verified || rb.status !== 'invalid') {
        reasons.push('packsig_tamper_not_rejected=' + JSON.stringify(rb));
    }
    var unsignedPack = { meta: { schema: 'apsil_unified_pack/1', pack_format: '2.0', profile: 'community' }, ships: [], models_3d: {}, interiors_25d: {} };
    var ru = await V.verifyPackSignature(unsignedPack);
    if (ru.status !== 'unsigned' || ru.verified !== false) {
        reasons.push('packsig_unsigned_mismatch=' + JSON.stringify(ru));
    }

    // 5. V2-M24: neutral alias ("Pilot") clustering dedup fix in analytics.js
    var clusterFn = window.ScReplayParser && window.ScReplayParser.clusterCaptureDatasets;
    if (typeof clusterFn !== 'function') {
        reasons.push('missing_clusterCaptureDatasets');
    } else {
        var mkDs = function (fname, fmt) {
            return {
                filename: fname,
                sourceFormat: fmt,
                dominantShardId: null,
                timeBounds: { startMs: 1700000000000, endMs: 1700000060000, durationSec: 60 },
                frames: [{ identity: { player_name: 'Pilot' } }]
            };
        };
        var twoPilots = clusterFn([
            { dataset: mkDs('pilot_a_20261227_120000.apreplay', 'apreplay') },
            { dataset: mkDs('pilot_b_20261227_120000.apreplay', 'apreplay') }
        ]);
        if (twoPilots.dedupedCount !== 0 || twoPilots.sessions.length !== 1 || twoPilots.sessions[0].players.length !== 2) {
            reasons.push('neutral_alias_apreplay_collapsed=' + JSON.stringify({ d: twoPilots.dedupedCount, p: twoPilots.sessions[0] && twoPilots.sessions[0].players.length }));
        }
        var pairedCap = clusterFn([
            { dataset: mkDs('Pilot_PU_Stanton_20261227_120000.jsonl', 'jsonl') },
            { dataset: mkDs('Pilot_PU_Stanton_20261227_120000.apreplay', 'apreplay') }
        ]);
        if (pairedCap.dedupedCount !== 1 || pairedCap.sessions.length !== 1 || pairedCap.sessions[0].players.length !== 1) {
            reasons.push('paired_jsonl_apreplay_not_deduped=' + JSON.stringify({ d: pairedCap.dedupedCount, p: pairedCap.sessions[0] && pairedCap.sessions[0].players.length }));
        }
    }

    // 6. Export WebM covers full [A, B] loop (uniformly sampled when loopSpan > maxFrames)
    var frames20 = [];
    for (var fi = 0; fi < 20; fi++) {
        frames20.push({ timestamp_utc: '2026-12-27T12:00:' + (fi < 10 ? '0' : '') + fi + '.000Z', monotonic_ms: fi * 1000, identity: { player_name: 'Echo-4F' }, location: { world_frame: 'PLANET_FIXED', world_pos_m: [fi * 10, 0, 0] }, source_status: { ocr_ok: true } });
    }
    V.loadJsonlText(frames20.map(function (o) { return JSON.stringify(o); }).join('\n'), 'Echo-4F_loop.jsonl');
    V.setLoopRange(0, 19, true);
    var wmFull = await V.exportLoopWebm({ download: false, maxFrames: 8, fps: 15 });
    if (!wmFull || !wmFull.ok || wmFull.startFrame !== 0 || wmFull.endFrame !== 19 || wmFull.frames !== 8 || wmFull.sampled !== true) {
        reasons.push('webm_full_ab_loop_failed=' + JSON.stringify({ ok: wmFull && wmFull.ok, r: wmFull && wmFull.reason, s: wmFull && wmFull.startFrame, e: wmFull && wmFull.endFrame, f: wmFull && wmFull.frames, sm: wmFull && wmFull.sampled }));
    }

    return { ok: reasons.length === 0, msg: reasons.join('; '), svgChecked: Boolean(fpLoaded) };
})()
"@
    if (-not $s23Res.ok) {
        throw "Suite 23 (Security + PackSig) failed: $($s23Res.msg)"
    }
    Write-Host "[PASS] Suite 23 (XSS/SVG/CSV hardening + ES256 pack WebCrypto under file:// CSP, svgChecked=$($s23Res.svgChecked))"
    }
