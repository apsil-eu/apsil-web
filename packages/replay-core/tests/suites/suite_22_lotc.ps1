    # ------------------------------------------------------------------
    # Suite 22 (Lot C / 0.8.13): FUNC-V-019 (perf 54k frames + binary search + single clone) & FUNC-V-020 (WebGL lifecycle + dispose + grouped 2D fallback + viewportScaleCanvas DPR)
    # ------------------------------------------------------------------
    if (Test-RunSuite @("22")) {
    Write-Host "[Verify] Running Suite 22 (Lot C: FUNC-V-019 perf & FUNC-V-020 WebGL lifecycle)..."
    $s22Res = Invoke-Js -WebSocket $ws -AwaitPromise $true -Expression @"
(function () {
    var reasons = [];
    var P = window.ScReplayParser;
    var V = window.ScReplayViewer;
    var R3D = window.ScReplayRenderer3D;

    // 1. FUNC-V-019: 54,000-frame (30 min @ 30 Hz) synthetic session benchmark & correctness
    var N = 54000;
    var t0Ms = Date.now();
    var frames = new Array(N);
    var thetaTrueRad = 32.5 * Math.PI / 180.0;
    var omegaTrueRad = 0.00018;
    var c0 = Math.cos(thetaTrueRad), s0 = Math.sin(thetaTrueRad);
    var p0x = 400000, p0y = -250000, p0z = 5000;
    var s0x = 1200000, s0y = 800000, s0z = 5012;
    for (var i = 0; i < N; i++) {
        var relSec = i / 30.0;
        var hasGap = (i >= 12000 && i <= 12120) || (i >= 30000 && i <= 30060);
        var px = p0x + Math.sin(relSec * 0.01) * 800.0 + relSec * 0.4;
        var py = p0y + Math.cos(relSec * 0.008) * 600.0 - relSec * 0.2;
        var pz = p0z + Math.sin(relSec * 0.02) * 15.0;
        var phi = -thetaTrueRad - omegaTrueRad * (relSec - 900.0);
        var cp = Math.cos(phi), sp = Math.sin(phi);
        var dpx = px - p0x, dpy = py - p0y;
        var sx = s0x + cp * dpx - sp * dpy;
        var sy = s0y + sp * dpx + cp * dpy;
        var sz = s0z + (pz - p0z);
        var isSpawn = (i === 12050);
        frames[i] = {
            schema_version: '0.4',
            frame_seq: i + 1,
            monotonic_ms: relSec * 1000.0,
            relTimeSec: relSec,
            timestamp_utc: new Date(1766750000000 + Math.round(relSec * 1000.0)).toISOString(),
            worldFrame: 'PLANET_FIXED',
            planet: 'Hurston',
            location: { world_frame: 'PLANET_FIXED', planet: 'Hurston' },
            rawPos: {
                PLANET_FIXED: hasGap ? null : { x: px, y: py, z: pz },
                SOLAR_SYSTEM: hasGap ? null : { x: sx, y: sy, z: sz }
            },
            cleanPos: {
                PLANET_FIXED: hasGap ? null : { x: px, y: py, z: pz }
            },
            preRtsPointStatus: { PLANET_FIXED: hasGap ? 'missing' : 'valid' },
            speedMps: 120.0,
            movement: { grpc_speed_mps: 120.0, g_current: 1.2 },
            actorContext: {},
            vehicle: { shield_level: (i === 30030) ? 0.0 : (i === 30029 ? 0.5 : 0.8) },
            look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 75 },
            source_status: { ocr_ok: true, grpc_connected: true },
            events: isSpawn ? [] : [],
            combat_events: []
        };
    }
    var fakeDs = {
        frames: frames,
        maxSpeed: 200.0,
        eventsIndex: [],
        combatEvents: [],
        combatMarkers: [],
        lives: [{ lifeNumber: 1, startIndex: 0, endIndex: 12049 }, { lifeNumber: 2, startIndex: 12050, endIndex: N - 1 }],
        gVision: []
    };

    var PI = window.__ApsilParserInternal || {};
    var tFit0 = performance.now();
    var yawFit = (typeof PI.computePlanetToSolarYawOffset === 'function')
        ? PI.computePlanetToSolarYawOffset(frames)
        : null;
    var yawFitMs = performance.now() - tFit0;
    fakeDs.planetCamYawFit = yawFit;

    var tBuild0 = performance.now();
    var model = P.buildSpatialModel(fakeDs, 'PLANET_FIXED', { colorMode: 'speed' });
    var buildMs = performance.now() - tBuild0;
    if (!yawFit || !yawFit.valid) {
        reasons.push('v019_yaw_fit_invalid');
    } else {
        var yawErr = Math.abs(yawFit.thetaSStoPFDeg - 32.5);
        if (!(yawErr < 0.25)) reasons.push('v019_yaw_err_' + yawErr.toFixed(3));
        if (!(yawFit.inliers >= 50000)) reasons.push('v019_inliers_low_' + yawFit.inliers);
    }
    if (yawFitMs > 2000) reasons.push('v019_yaw_fit_too_slow_' + Math.round(yawFitMs) + 'ms');
    if (buildMs > 4000) reasons.push('v019_build_too_slow_' + Math.round(buildMs) + 'ms');

    // Verify derivedMarkers anchored nearest position correctly across gap [12000..12120]
    var spawn2 = null;
    var shldDown = null;
    var dm = model.derivedMarkers || [];
    for (var dmi = 0; dmi < dm.length; dmi++) {
        if (dm[dmi].kind === 'spawn' && dm[dmi].frameIndex === 12050) spawn2 = dm[dmi];
        if (dm[dmi].kind === 'shield-down' && dm[dmi].frameIndex === 30030) shldDown = dm[dmi];
    }
    if (!spawn2 || !spawn2.anchored || !spawn2.pos) reasons.push('v019_spawn2_not_anchored');
    if (!shldDown || !shldDown.anchored || !shldDown.pos) reasons.push('v019_shld_down_not_anchored');
    // At fi=12050, gap is [12000..12120], nearest valid left=11999 (d=51), right=12121 (d=71) -> left wins
    if (spawn2 && model.localPositions[11999]) {
        var lpL = model.localPositions[11999];
        if (Math.abs(spawn2.pos.x - lpL.x) > 1e-4 || Math.abs(spawn2.pos.y - lpL.y) > 1e-4) {
            reasons.push('v019_nearest_tie_break_wrong');
        }
    }

    // Check decodeBuffer single-clone output integrity (no shared mutable refs across frames)
    var dec = window.ScReplayBinaryDecoder;
    var scClonePromise;
    if (!dec || typeof dec.decodeBuffer !== 'function') {
        reasons.push('v019_decoder_missing');
        scClonePromise = Promise.resolve();
    } else {
        // Minimal 2-frame uncompressed APREPLAY v6 stream (keyframe + delta updating only monotonic_ms)
        var bytes = [];
        function pushU8(v) { bytes.push(v & 0xFF); }
        function pushU16(v) { bytes.push(v & 0xFF, (v >>> 8) & 0xFF); }
        function pushU32(v) { bytes.push(v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF); }
        function pushVarU(n) { while (n >= 0x80) { bytes.push((n & 0x7F) | 0x80); n >>>= 7; } bytes.push(n); }
        function pushStr(s) {
            if (s === null) { pushU8(0); return; }
            pushU8(1);
            pushVarU(s.length);
            for (var si = 0; si < s.length; si++) pushU8(s.charCodeAt(si));
        }
        function pushXorF64(prev, cur) {
            var abA = new ArrayBuffer(8), abB = new ArrayBuffer(8);
            new DataView(abA).setFloat64(0, prev, true);
            new DataView(abB).setFloat64(0, cur, true);
            var uA = new Uint8Array(abA), uB = new Uint8Array(abB);
            var diff = [];
            for (var i = 0; i < 8; i++) diff.push(uA[i] ^ uB[i]);
            var last = -1;
            for (var j = 7; j >= 0; j--) { if (diff[j] !== 0) { last = j; break; } }
            var cnt = last + 1;
            pushU8(cnt);
            for (var k = 0; k < cnt; k++) pushU8(diff[k]);
        }
        var chunk = [];
        bytes = chunk;
        // Frame 0: KEYFRAME, sectionMask = 0x0021 (Root | Look)
        pushU8(1); pushU16(0x0021);
        pushU8(0x13); // schema_version | session_id | monotonic_ms
        pushStr('0.4'); pushStr('clone-test'); pushXorF64(0.0, 10.0);
        pushU8(1); pushU8(0x01); pushU8(1); pushU8(0x07); // look present, cam_dir mask, non-null, xyz
        pushXorF64(0.0, 1.0); pushXorF64(0.0, 2.0); pushXorF64(0.0, 3.0);
        // Frame 1: DELTA, sectionMask = 0x0001 (Root monotonic_ms only)
        pushU8(2); pushU16(0x0001);
        pushU8(0x10);
        pushXorF64(10.0, 43.3);
        var hdr = [];
        bytes = hdr;
        var mg = 'APREPLAY';
        for (var mi = 0; mi < 8; mi++) pushU8(mg.charCodeAt(mi));
        pushU16(6); pushU16(0); pushU32(60);
        pushU32(0x4B4E4843); pushU8(0); pushU16(2); pushU32(chunk.length); pushU32(chunk.length);
        var fullBuf = new Uint8Array(hdr.length + chunk.length);
        fullBuf.set(hdr, 0); fullBuf.set(chunk, hdr.length);
        scClonePromise = dec.decodeBuffer(fullBuf).then(function (dr) {
            if (!dr || !Array.isArray(dr.frames) || dr.frames.length !== 2) {
                reasons.push('v019_clone_frame_count_' + (dr && dr.frames ? dr.frames.length : 'null') + '_w=' + (dr && dr.warnings ? dr.warnings.join('|') : ''));
                return;
            }
            var f0 = dr.frames[0], f1 = dr.frames[1];
            if (f0 === f1 || f0.look === f1.look || f0.look.cam_dir === f1.look.cam_dir || f0.events === f1.events) {
                reasons.push('v019_clone_shared_ref');
            }
            f0.look.cam_dir.x = 999;
            if (f1.look.cam_dir.x !== 1.0) reasons.push('v019_clone_mutation_leak');
            if (Math.abs(f1.monotonic_ms - 43.3) > 1e-6) reasons.push('v019_delta_mono_' + f1.monotonic_ms);
        }).catch(function (err) {
            reasons.push('v019_clone_err_' + (err && err.message ? err.message : String(err)));
        });
    }

    // 2. FUNC-V-020: viewportScaleCanvas DPR scaling (CSP-pure, wait for resize rAF to flush after previous responsive suite)
    var scaleCheckPromise = new Promise(function (resolve) {
        window.dispatchEvent(new Event('resize'));
        window.requestAnimationFrame(function () {
            window.requestAnimationFrame(function () {
                var vsCanvas = document.getElementById('viewportScaleCanvas');
                if (!vsCanvas) {
                    reasons.push('v020_missing_viewport_scale_canvas');
                } else {
                    if (vsCanvas.getAttribute('style')) reasons.push('v020_scale_canvas_inline_style');
                    var vsRect = vsCanvas.getBoundingClientRect();
                    var expDpr = Math.min(window.devicePixelRatio || 1, 2);
                    var expW = Math.max(1, Math.round(((vsRect && vsRect.width > 1) ? Math.round(vsRect.width) : 140) * expDpr));
                    if (Math.abs(vsCanvas.width - expW) > 2) {
                        reasons.push('v020_scale_canvas_dpr_mismatch_' + vsCanvas.width + '_vs_' + expW);
                    }
                }
                resolve();
            });
        });
    });

    // 3. FUNC-V-020: WebGL contextlost / contextrestored + grouped 2D fallback + dispose() on isolated canvas
    var c3d = document.createElement('canvas');
    c3d.width = 320;
    c3d.height = 180;
    c3d.getBoundingClientRect = function () { return { width: 320, height: 180, left: 0, top: 0, right: 320, bottom: 180 }; };
    var clbl = document.createElement('canvas');
    clbl.width = 320;
    clbl.height = 180;
    var rInst = new R3D(c3d, clbl);
    if (typeof rInst.dispose !== 'function') {
        reasons.push('v020_missing_dispose');
    }
    var simpleModel = {
        frameName: 'PLANET_FIXED',
        bounds: { centerX: 0, centerY: 0, centerZ: 0, minZ: 0, radius: 100, validPointCount: 3 },
        localPositions: [{ x: 0, y: 0, z: 0 }, { x: 20, y: 10, z: 5 }, { x: 40, y: 0, z: 10 }],
        linePositionsF32: new Float32Array([0, 0, 0, 20, 10, 5, 20, 10, 5, 40, 0, 10]),
        lineColorsF32: new Float32Array([1, 0.6, 0.1, 1, 1, 0.6, 0.1, 1, 1, 0.6, 0.1, 1, 1, 0.6, 0.1, 1]),
        segments: [{ points: [{ x: 0, y: 0, z: 0 }, { x: 20, y: 10, z: 5 }, { x: 40, y: 0, z: 10 }], colors: [[1, 0.6, 0.1, 1], [1, 0.6, 0.1, 1], [1, 0.6, 0.1, 1]] }],
        combatMarkers: [],
        derivedMarkers: []
    };
    rInst.setModel({ frames: [{ relTimeSec: 0, look: { cam_dir: { x: 1, y: 0, z: 0 } } }, { relTimeSec: 1, look: { cam_dir: { x: 1, y: 0, z: 0 } } }, { relTimeSec: 2, look: { cam_dir: { x: 1, y: 0, z: 0 } } }] }, simpleModel, true);

    var hadWebGL = rInst.isWebGL;
    var loseExt = (hadWebGL && rInst.gl) ? rInst.gl.getExtension('WEBGL_lose_context') : null;
    var fbBatches = 0;
    var restoredOk = true;
    var waitPromise;

    if (hadWebGL) {
        // Test synthetic WebGL context loss event (preventDefault + fallback 2D switch)
        var lostEvt = new Event('webglcontextlost', { cancelable: true });
        c3d.dispatchEvent(lostEvt);
        if (!lostEvt.defaultPrevented) reasons.push('v020_contextlost_not_prevented');
        var dLost = rInst.getDiagnostics();
        if (!dLost.contextLost || !dLost.isFallback2D || dLost.isWebGL) {
            reasons.push('v020_fallback_not_active_on_lost');
        }
        rInst.render();
        fbBatches = rInst.getDiagnostics().fallback2DBatchCount || 0;
        if (!(fbBatches >= 1)) reasons.push('v020_fallback_batches_0');

        // Test context restoration
        if (loseExt && typeof loseExt.loseContext === 'function') {
            var restEvt = new Event('webglcontextrestored');
            c3d.dispatchEvent(restEvt);
            var dRest = rInst.getDiagnostics();
            if (dRest.contextLost || dRest.isFallback2D || !dRest.isWebGL || dRest.contextRestoredCount < 1) {
                restoredOk = false;
                reasons.push('v020_contextrestored_failed');
            }
        } else {
            var restEvt2 = new Event('webglcontextrestored');
            c3d.dispatchEvent(restEvt2);
            var dRest2 = rInst.getDiagnostics();
            if (dRest2.contextLost || dRest2.contextRestoredCount < 1) {
                restoredOk = false;
                reasons.push('v020_contextrestored_failed_noext');
            }
        }
        waitPromise = Promise.resolve();
    } else {
        rInst.render();
        fbBatches = rInst.getDiagnostics().fallback2DBatchCount || 0;
        if (!(fbBatches >= 1)) reasons.push('v020_fallback2d_initial_batches_0');
        waitPromise = Promise.resolve();
    }

    return Promise.all([waitPromise, scClonePromise, scaleCheckPromise]).then(function () {
        rInst.dispose();
        rInst.dispose(); // idempotent
        var dDisp = rInst.getDiagnostics();
        if (!dDisp.disposed || dDisp.isWebGL) reasons.push('v020_dispose_state_invalid');
        // Render after dispose must be safe no-op
        var rcBefore = dDisp.renderCount;
        rInst.render();
        if (rInst.getDiagnostics().renderCount !== rcBefore) reasons.push('v020_render_after_dispose');

        // Verify pure 2D fallback batching ratio directly
        var c2 = document.createElement('canvas');
        c2.width = 240; c2.height = 120;
        c2.getBoundingClientRect = function () { return { width: 240, height: 120, left: 0, top: 0, right: 240, bottom: 120 }; };
        var origGetCtx = c2.getContext.bind(c2);
        c2.getContext = function (type, opts) { return type === '2d' ? origGetCtx('2d', opts) : null; };
        var r2 = new R3D(c2, null);
        r2.showEnvironmentFx = false;
        var segCount = 200;
        var lp = new Float32Array(segCount * 6);
        var lc = new Float32Array(segCount * 8);
        for (var si = 0; si < segCount; si++) {
            lp[si * 6] = si * 0.2; lp[si * 6 + 1] = 0; lp[si * 6 + 2] = 0;
            lp[si * 6 + 3] = si * 0.2 + 0.15; lp[si * 6 + 4] = 5; lp[si * 6 + 5] = 0;
            lc[si * 8] = 0.2; lc[si * 8 + 1] = 0.8; lc[si * 8 + 2] = 1.0; lc[si * 8 + 3] = 1.0;
            lc[si * 8 + 4] = 0.2; lc[si * 8 + 5] = 0.8; lc[si * 8 + 6] = 1.0; lc[si * 8 + 7] = 1.0;
        }
        r2.setModel({ frames: [{ relTimeSec: 0, look: { cam_dir: { x: 1, y: 0, z: 0 } } }, { relTimeSec: 1, look: { cam_dir: { x: 1, y: 0, z: 0 } } }] }, {
            frameName: 'PLANET_FIXED',
            bounds: { centerX: 20, centerY: 2.5, centerZ: 0, minZ: 0, radius: 30, validPointCount: segCount },
            localPositions: [{ x: 0, y: 0, z: 0 }, { x: 40, y: 5, z: 0 }],
            linePositionsF32: lp, lineColorsF32: lc,
            segments: [], combatMarkers: [], derivedMarkers: []
        }, true);
        var groupedBatches = r2.getDiagnostics().fallback2DBatchCount || 0;
        if (!(groupedBatches >= 1 && groupedBatches <= 24)) {
            reasons.push('v020_grouping_not_effective_' + groupedBatches);
        }
        r2.dispose();

        return {
            ok: reasons.length === 0,
            reasons: reasons,
            yawFitMs: Math.round(yawFitMs * 10) / 10,
            buildMs: Math.round(buildMs * 10) / 10,
            inliers: yawFit ? yawFit.inliers : 0,
            yawDeg: yawFit ? Math.round(yawFit.thetaSStoPFDeg * 100) / 100 : 0,
            hadWebGL: hadWebGL,
            fbBatches: fbBatches,
            groupedBatches: groupedBatches,
            restoredOk: restoredOk,
            totalMs: Date.now() - t0Ms
        };
    });
})()
"@
    if (-not $s22Res.ok) {
        throw ("Suite 22 (Lot C) failed: " + ($s22Res.reasons -join ', '))
    }
    Write-Host ("[PASS] Suite 22 (Lot C) passed (54k yawFit=" + $s22Res.yawFitMs + "ms, build=" + $s22Res.buildMs + "ms, inliers=" + $s22Res.inliers + ", yaw=" + $s22Res.yawDeg + " deg, webgl=" + $s22Res.hadWebGL + ", fbBatches=" + $s22Res.fbBatches + ", grouped200Segs=" + $s22Res.groupedBatches + " batches, restored=" + $s22Res.restoredOk + ").")
    } # end Suite 22
