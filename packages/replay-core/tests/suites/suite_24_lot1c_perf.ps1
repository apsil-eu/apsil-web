    # ------------------------------------------------------------------
    # Suite 24 (Lot 1C): Lazy TypedArray computeDerived, cooperative CSP-pure pack progress bar & deck-partitioned interiors_25d STATIC_DRAW VBO lifecycle
    # ------------------------------------------------------------------
    if (Test-RunSuite @("24")) {
    Write-Host "[Verify] Running Suite 24 (Lot 1C: lazy TypedArray ShipModels, cooperative CSP progress bar & interiors_25d STATIC_DRAW VBO lifecycle)..."
    $s24Res = Invoke-Js -WebSocket $ws -Expression @"
(async function () {
    var reasons = [];
    var V = window.ScReplayViewer;
    var M = window.ScReplayShipModels;
    var P = window.ScReplayParser;
    var R3D = window.ScReplayRenderer3D;

    if (!V || !M || !P || !R3D) {
        return { ok: false, msg: 'missing_core_globals' };
    }
    if (typeof V.loadUnifiedPackObjectAsync !== 'function' || typeof M.loadFromUnifiedPackAsync !== 'function') {
        return { ok: false, msg: 'missing_async_pack_loaders' };
    }

    // Build synthetic 24-model unified pack + 3-deck capital 2.5D interior (100% procedural test data)
    function makeCraftMesh(idx) {
        var s = 0.25 + (idx % 5) * 0.03;
        return {
            is_procedural: false,
            crafted: true,
            manufacturer_code: 'APS',
            verts: [
                0.0,  0.50,  0.00,
               -s,   -0.42, -0.10,
                s,   -0.42, -0.10,
                0.0, -0.35,  0.16,
               -s * 0.6, 0.08, 0.12,
                s * 0.6, 0.08, 0.12
            ],
            tris: [
                0, 2, 5,  0, 5, 4,  0, 4, 1,
                0, 1, 2,  1, 4, 3,  4, 5, 3,
                5, 2, 3,  1, 3, 2
            ],
            zones: [0, 5, 0, 1, 2, 7, 2, 3]
        };
    }

    var models3d = {};
    var shipsArr = [];
    for (var mi = 0; mi < 24; mi++) {
        var suffix = String.fromCharCode(65 + mi);
        var mKey = 'craft:lot1c_m' + suffix.toLowerCase();
        models3d[mKey] = makeCraftMesh(mi);
        var shipObj = {
            id: 'lot1c_s' + suffix.toLowerCase(),
            class_name: 'SYNTH_LOT1C_' + suffix,
            name: 'Synth Lot1C ' + suffix,
            family: 'lot1c_fam',
            manufacturer_code: 'APS',
            role: mi === 0 ? 'Capital Test' : 'Interceptor',
            size: { length_m: mi === 0 ? 120 : 24, width_m: mi === 0 ? 60 : 14, height_m: mi === 0 ? 28 : 6, class: mi === 0 ? 5 : 2 },
            model: { key: mKey, archetype: mKey, length_m: mi === 0 ? 120 : 24, width_ratio: 0.5, height_ratio: 0.24 }
        };
        if (mi === 0) {
            shipObj.interior = { key: 'int:lot1c_capital' };
        }
        shipsArr.push(shipObj);
    }

    var interiors25d = {
        'int:lot1c_capital': {
            key: 'int:lot1c_capital',
            norm_scale_m: 120.0,
            origin_offset_m: [0, 0, 0],
            decks: [
                {
                    id: 'deck_lower',
                    label: 'Lower Engineering',
                    z_m: -4.5,
                    wall_h_m: 2.8,
                    floors: [[[-0.18, -0.35], [0.18, -0.35], [0.18, 0.30], [-0.18, 0.30]]],
                    walls: [[[-0.18, -0.35], [0.18, -0.35], [0.18, 0.30], [-0.18, 0.30], [-0.18, -0.35]]],
                    portals: [{ type: 'elevator', label: 'Main Lift', x: 0.0, y: -0.10 }],
                    stations: [{ kind: 'engineering', label: 'Reactor', x: 0.0, y: -0.24 }],
                    callouts: [{ label: 'ENG BAY', x: 0.0, y: -0.24 }]
                },
                {
                    id: 'deck_mid',
                    label: 'Mid Hab & Med',
                    z_m: 0.0,
                    wall_h_m: 2.8,
                    floors: [[[-0.20, -0.30], [0.20, -0.30], [0.20, 0.35], [-0.20, 0.35]]],
                    walls: [[[-0.20, -0.30], [0.20, -0.30], [0.20, 0.35], [-0.20, 0.35], [-0.20, -0.30]]],
                    portals: [{ type: 'elevator', label: 'Main Lift', x: 0.0, y: -0.10 }, { type: 'airlock', label: 'Port Docking', x: -0.19, y: 0.05 }],
                    stations: [{ kind: 'medbed', label: 'Medbay', x: 0.08, y: 0.12 }],
                    callouts: [{ label: 'MEDBAY', x: 0.08, y: 0.12 }]
                },
                {
                    id: 'deck_bridge',
                    label: 'Upper Bridge',
                    z_m: 4.5,
                    wall_h_m: 2.6,
                    floors: [[[-0.14, -0.05], [0.14, -0.05], [0.12, 0.42], [-0.12, 0.42]]],
                    walls: [[[-0.14, -0.05], [0.14, -0.05], [0.12, 0.42], [-0.12, 0.42], [-0.14, -0.05]]],
                    portals: [{ type: 'elevator', label: 'Main Lift', x: 0.0, y: -0.02 }],
                    stations: [{ kind: 'pilot', label: 'Helm', x: 0.0, y: 0.32 }, { kind: 'turret', label: 'Dorsal Turret', x: 0.0, y: 0.10 }],
                    callouts: [{ label: 'BRIDGE', x: 0.0, y: 0.32 }]
                }
            ]
        }
    };

    var pack24 = {
        meta: { schema: 'apsil_unified_pack/1', pack_format: '2.0', profile: 'community-lot1c' },
        ships: shipsArr,
        models_3d: models3d,
        interiors_25d: interiors25d
    };

    V.clearUnifiedPack();

    // 1. Test cancellation / superseding safety + cooperative progress bar (CSP-pure)
    var pSuperseded = V.loadUnifiedPackObjectAsync(pack24, 'superseded-pack.json', null, { maxItemsPerSlice: 2 });
    var progressEvents = [];
    var bannerSawVisible = false;
    var fillSawUtilityWidth = false;
    var inlineStyleDetected = false;
    var bannerEl = document.getElementById('packLoadBanner');
    var fillEl = document.getElementById('packLoadFill');
    var progEl = document.getElementById('packLoadProgress');

    var pWinner = V.loadUnifiedPackObjectAsync(pack24, 'lot1c-winner.json', null, {
        maxItemsPerSlice: 5,
        onProgress: function (snap) {
            progressEvents.push({
                active: snap.active,
                phase: snap.phase,
                percent: snap.percent,
                sliceCount: snap.sliceCount
            });
            if (snap.active) {
                if (bannerEl && !bannerEl.classList.contains('hidden')) {
                    bannerSawVisible = true;
                }
                if (fillEl && /\bu-w-\d+\b/.test(fillEl.className)) {
                    fillSawUtilityWidth = true;
                }
            }
            if ((bannerEl && bannerEl.hasAttribute('style')) ||
                (fillEl && fillEl.hasAttribute('style')) ||
                (progEl && progEl.hasAttribute('style'))) {
                inlineStyleDetected = true;
            }
        }
    });

    var supersededAbortedCleanly = false;
    try {
        await pSuperseded;
    } catch (eSup) {
        if (eSup && eSup.code === 'PACK_LOAD_ABORTED') {
            supersededAbortedCleanly = true;
        } else {
            reasons.push('24a_unexpected_supersede_err=' + (eSup && eSup.message ? eSup.message : String(eSup)));
        }
    }
    if (!supersededAbortedCleanly) reasons.push('24a_superseded_load_did_not_abort');

    var winRes = await pWinner;
    if (!winRes || !winRes.loaded || winRes.sourceLabel !== 'lot1c-winner.json' || winRes.shipCount !== 24 || winRes.modelCount !== 24) {
        reasons.push('24a_winner_result_mismatch=' + JSON.stringify(winRes));
    }
    if (progressEvents.length < 6) {
        reasons.push('24a_insufficient_coop_slices=' + progressEvents.length);
    }
    var lastPct = -1;
    for (var pe = 0; pe < progressEvents.length; pe++) {
        if (progressEvents[pe].percent + 1e-6 < lastPct) {
            reasons.push('24a_non_monotonic_progress_at_' + pe);
            break;
        }
        lastPct = progressEvents[pe].percent;
    }
    var finalSnap = progressEvents.length ? progressEvents[progressEvents.length - 1] : null;
    if (!finalSnap || finalSnap.active !== false || finalSnap.phase !== 'done' || finalSnap.percent !== 100 || !(finalSnap.sliceCount >= 5)) {
        reasons.push('24a_final_progress_invalid=' + JSON.stringify(finalSnap));
    }
    if (!bannerSawVisible) reasons.push('24a_banner_never_visible_during_load');
    if (!fillSawUtilityWidth) reasons.push('24a_fill_missing_u_w_class');
    if (inlineStyleDetected) reasons.push('24a_inline_style_detected_on_progress_dom');
    if (!bannerEl || !bannerEl.classList.contains('hidden')) reasons.push('24a_banner_not_hidden_after_done');

    // 2. Verify lazy computeDerived() & TypedArray mesh backing
    var sumAfterLoad = M.getSummary();
    if (sumAfterLoad.modelCount !== 24) {
        reasons.push('24b_modelCount_expected_24_got_' + sumAfterLoad.modelCount);
    }
    if (sumAfterLoad.derivedComputedCount !== 0) {
        reasons.push('24b_eager_derived_on_load_got_' + sumAfterLoad.derivedComputedCount);
    }

    var m1 = M.getModel('custom:lot1c_sb');
    var m2 = M.getModel('custom:lot1c_sc');
    if (!m1 || !m2) {
        reasons.push('24b_custom_models_missing');
    } else {
        if (m1.derivedReady !== false) reasons.push('24b_m1_derived_already_ready');
        if (!(m1.verts instanceof Float32Array)) reasons.push('24b_verts_not_Float32Array');
        if (!(m1.tris instanceof Uint16Array)) reasons.push('24b_tris_not_Uint16Array');
        if (!(m1.mats instanceof Uint8Array)) reasons.push('24b_mats_not_Uint8Array');
        if (!(m1.zones instanceof Uint8Array)) reasons.push('24b_zones_not_Uint8Array');
        if (M.getSummary().derivedComputedCount !== 0) {
            reasons.push('24b_raw_prop_access_triggered_derived');
        }

        // Trigger lazy computeDerived() on m1 ONLY
        var fn1 = m1.faceNormals;
        var ed1 = m1.edges;
        var cr1 = m1.creaseEdges;
        if (m1.derivedReady !== true) reasons.push('24b_m1_derivedReady_not_true_after_access');
        if (!(fn1 instanceof Float32Array) || fn1.length !== m1.triCount * 3) {
            reasons.push('24b_faceNormals_invalid');
        }
        if (!(ed1 instanceof Uint16Array) || m1.edgeCount !== 12 || ed1.length !== 24) {
            reasons.push('24b_edges_invalid_count=' + m1.edgeCount);
        }
        if (!(cr1 instanceof Uint16Array) || cr1.length !== m1.creaseCount * 2) {
            reasons.push('24b_creaseEdges_invalid');
        }
        if (M.getSummary().derivedComputedCount !== 1) {
            reasons.push('24b_derivedComputedCount_expected_1_got_' + M.getSummary().derivedComputedCount);
        }
        if (m2.derivedReady !== false) {
            reasons.push('24b_m2_should_remain_uncomputed');
        }
    }

    // 3. Verify deck-partitioned interiors_25d STATIC_DRAW VBOs in main 3D viewer + Deck Slicer zero-rebuild
    var uploadsBefore24c = V.getDiagnostics().webgl3d.interior25dGpuUploadCount || 0;
    var shipLocalLines = [];
    for (var fi = 0; fi < 12; fi++) {
        var deckZ = (fi < 4) ? -4.2 : ((fi < 8) ? 0.3 : 4.8);
        shipLocalLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: fi + 1,
            monotonic_ms: fi * 250.0,
            timestamp_utc: new Date(1766800000000 + fi * 250).toISOString(),
            source_status: { ocr_ok: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_Default' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_WALK' },
            vehicle: { class_name: 'SYNTH_LOT1C_A', name: 'Apsil Capital Test' },
            location: {
                world_frame: 'SHIP_LOCAL',
                ship_zone: 'SYNTH_LOT1C_A',
                ship_pos_m: { x: -1.5 + fi * 0.3, y: -5.0 + fi * 1.2, z: deckZ }
            },
            look: { cam_dir: { x: 0, y: 0, z: 15 * fi }, fov_deg: 75 }
        }));
    }
    V.loadJsonlText(shipLocalLines.join('\n'), 'lot1c_interior_3deck.jsonl');
    V.setViewMode('3d');
    V.setFrame('SHIP_LOCAL');
    V.setShowShipInteriorShell(true);
    V.resetShipZFilter();
    V.seek(5);
    window.__verifyHelpers.forceRender();

    var dIntAll = V.getDiagnostics().webgl3d;
    if (dIntAll.lastInterior25dKey !== 'int:lot1c_capital' || dIntAll.lastInterior25dDeckCount !== 3 || dIntAll.lastInterior25dActiveDeckCount !== 3) {
        reasons.push('24c_interior_3deck_not_matched=' + JSON.stringify({
            k: dIntAll.lastInterior25dKey,
            dc: dIntAll.lastInterior25dDeckCount,
            ac: dIntAll.lastInterior25dActiveDeckCount
        }));
    }
    var baseUploads = dIntAll.interior25dGpuUploadCount;
    if (dIntAll.isWebGL) {
        if (!dIntAll.interior25dProgramActive) reasons.push('24c_interior25dProgram_not_active');
        if (dIntAll.interior25dGpuBufferCount !== 2) reasons.push('24c_expected_2_static_vbos_got_' + dIntAll.interior25dGpuBufferCount);
        if ((baseUploads - uploadsBefore24c) !== 1) reasons.push('24c_expected_1_upload_delta_got_' + (baseUploads - uploadsBefore24c));
        if (dIntAll.lastInterior25dVboDrawCalls !== 6) reasons.push('24c_expected_6_deck_draw_calls_got_' + dIntAll.lastInterior25dVboDrawCalls);
        if (!(dIntAll.lastInterior25dTriVertCount > 0 && dIntAll.lastInterior25dLineVertCount > 0)) {
            reasons.push('24c_zero_vbo_verts_drawn');
        }
    }
    if (!window.__verifyHelpers.checkCanvasNonBlank(document.getElementById('canvas3d'))) {
        reasons.push('24c_canvas3d_blank');
    }

    // Slice to Mid Deck only (z in [-0.8, +0.8]) and scrub frames -> activeDeckCount=1, ZERO VBO re-upload
    V.setShipZFilter(-0.8, 0.8);
    V.seek(6);
    V.seek(2);
    window.__verifyHelpers.forceRender();
    var dIntMid = V.getDiagnostics().webgl3d;
    if (dIntMid.lastInterior25dActiveDeckCount !== 1) {
        reasons.push('24c_mid_slice_activeDeckCount_expected_1_got_' + dIntMid.lastInterior25dActiveDeckCount);
    }
    if (dIntMid.isWebGL) {
        if (dIntMid.interior25dGpuUploadCount !== baseUploads) {
            reasons.push('24c_zslice_rebuilt_vbo_' + dIntMid.interior25dGpuUploadCount + '_vs_' + baseUploads);
        }
        if (dIntMid.lastInterior25dVboDrawCalls !== 6) {
            reasons.push('24c_zslice_draw_calls_expected_6_got_' + dIntMid.lastInterior25dVboDrawCalls);
        }
    }

    V.resetShipZFilter();
    window.__verifyHelpers.forceRender();
    if (V.getDiagnostics().webgl3d.lastInterior25dActiveDeckCount !== 3) {
        reasons.push('24c_reset_zfilter_activeDeckCount_not_3');
    }

    // Clear pack -> revision bump must delete live interior VBOs on GPU immediately
    var delBeforeClear = V.getDiagnostics().webgl3d.interior25dGpuDeleteCount || 0;
    V.clearUnifiedPack();
    window.__verifyHelpers.forceRender();
    var dAfterClear = V.getDiagnostics().webgl3d;
    if (dAfterClear.isWebGL) {
        if (dAfterClear.interior25dGpuBufferCount !== 0) {
            reasons.push('24c_vbo_leaked_after_pack_clear=' + dAfterClear.interior25dGpuBufferCount);
        }
        if (!((dAfterClear.interior25dGpuDeleteCount - delBeforeClear) >= 2)) {
            reasons.push('24c_deleteBuffer_not_called_on_pack_clear');
        }
    }

    // 4. Isolated Renderer3D lifecycle: webglcontextlost -> 2D fallback interior lines -> webglcontextrestored -> dispose() gl.deleteBuffer spy
    V.loadUnifiedPackObject(pack24, 'lot1c-lifecycle.json');
    var parsedDs = P.parseJsonl(shipLocalLines.join('\n'), 'lot1c_iso.jsonl');
    var spatialMdl = P.buildSpatialModel(parsedDs, 'SHIP_LOCAL', { colorMode: 'speed' });

    var cIso = document.createElement('canvas');
    cIso.width = 320;
    cIso.height = 180;
    cIso.getBoundingClientRect = function () { return { width: 320, height: 180, left: 0, top: 0, right: 320, bottom: 180 }; };
    var cLbl = document.createElement('canvas');
    cLbl.width = 320;
    cLbl.height = 180;

    var rIso = new R3D(cIso, cLbl);
    rIso.setShowShipInteriorShell(true);
    rIso.setModel(parsedDs, spatialMdl, true);
    rIso.render();

    var hadIsoWebGL = rIso.isWebGL;
    var spyDeleteCount = 0;
    function attachDeleteBufferSpy(glCtx) {
        if (!glCtx || glCtx.__lot1cDeleteSpied) return;
        var origDel = glCtx.deleteBuffer.bind(glCtx);
        glCtx.deleteBuffer = function (buf) {
            spyDeleteCount++;
            return origDel(buf);
        };
        glCtx.__lot1cDeleteSpied = true;
    }

    if (hadIsoWebGL) {
        var dIso0 = rIso.getDiagnostics();
        if (dIso0.interior25dGpuBufferCount !== 2 || dIso0.interior25dGpuUploadCount !== 1 || dIso0.lastInterior25dVboDrawCalls !== 6) {
            reasons.push('24d_iso_initial_vbo_invalid=' + JSON.stringify({
                b: dIso0.interior25dGpuBufferCount,
                u: dIso0.interior25dGpuUploadCount,
                dc: dIso0.lastInterior25dVboDrawCalls
            }));
        }

        // Context loss -> switches to 2D fallback, drops stale VBO refs, renders interior lines via 2D fallback
        var lostEv = new Event('webglcontextlost', { cancelable: true });
        cIso.dispatchEvent(lostEv);
        if (!lostEv.defaultPrevented) reasons.push('24d_contextlost_not_prevented');
        var dIsoLost = rIso.getDiagnostics();
        if (!dIsoLost.isFallback2D || dIsoLost.interior25dGpuBufferCount !== 0) {
            reasons.push('24d_contextlost_state_invalid=' + JSON.stringify({
                fb: dIsoLost.isFallback2D,
                b: dIsoLost.interior25dGpuBufferCount
            }));
        }
        if (!(dIsoLost.fallback2DBatchCount >= 2)) {
            reasons.push('24d_fallback2d_interior_batches_low=' + dIsoLost.fallback2DBatchCount);
        }

        // Context restore -> re-initializes GL, re-uploads STATIC_DRAW interior VBOs on next render
        var restEv = new Event('webglcontextrestored');
        cIso.dispatchEvent(restEv);
        attachDeleteBufferSpy(rIso.gl);
        rIso.render();
        var dIsoRest = rIso.getDiagnostics();
        if (!dIsoRest.isWebGL || dIsoRest.isFallback2D || dIsoRest.interior25dGpuBufferCount !== 2 || dIsoRest.interior25dGpuUploadCount !== 2 || dIsoRest.lastInterior25dVboDrawCalls !== 6) {
            reasons.push('24d_contextrestored_vbo_invalid=' + JSON.stringify({
                w: dIsoRest.isWebGL,
                fb: dIsoRest.isFallback2D,
                b: dIsoRest.interior25dGpuBufferCount,
                u: dIsoRest.interior25dGpuUploadCount,
                dc: dIsoRest.lastInterior25dVboDrawCalls
            }));
        }

        var spyBeforeDispose = spyDeleteCount;
        rIso.dispose();
        var dIsoDisp = rIso.getDiagnostics();
        if (!dIsoDisp.disposed || dIsoDisp.interior25dGpuBufferCount !== 0 || dIsoDisp.interior25dGpuDeleteCount < 2) {
            reasons.push('24d_dispose_diag_invalid=' + JSON.stringify({
                disp: dIsoDisp.disposed,
                b: dIsoDisp.interior25dGpuBufferCount,
                del: dIsoDisp.interior25dGpuDeleteCount
            }));
        }
        if ((spyDeleteCount - spyBeforeDispose) < 2) {
            reasons.push('24d_gl_deleteBuffer_spy_too_low=' + (spyDeleteCount - spyBeforeDispose));
        }
    } else {
        var dIsoFb = rIso.getDiagnostics();
        if (!(dIsoFb.fallback2DBatchCount >= 2)) {
            reasons.push('24d_no_webgl_fallback_batches_low=' + dIsoFb.fallback2DBatchCount);
        }
        rIso.dispose();
    }

    V.clearUnifiedPack();
    var finalErrs = V.getDiagnostics().errors || [];
    if (finalErrs.length > 0) {
        reasons.push('24_runtime_errors=' + finalErrs.join('|'));
    }

    return {
        ok: reasons.length === 0,
        msg: reasons.join('; '),
        slices: finalSnap ? finalSnap.sliceCount : 0,
        progressEvents: progressEvents.length,
        hadWebGL: hadIsoWebGL,
        spyDeletes: spyDeleteCount
    };
})()
"@
    if (-not $s24Res -or -not $s24Res.ok) {
        $errMsg = if ($s24Res) { $s24Res.msg } else { "null result" }
        throw "Suite 24 (Lot 1C Perf & VBO Lifecycle) failed: $errMsg"
    }
    Write-Host ("[PASS] Suite 24 (Lot 1C) passed (lazy TypedArray computeDerived=0->1/24, coopSlices=" + $s24Res.slices + ", progressEvents=" + $s24Res.progressEvents + ", CSP u-w-* progress OK, interiors_25d STATIC_DRAW 3-deck VBOs + Deck Slicer 0-rebuild + contextlost/restored/dispose deleteBuffer=" + $s24Res.spyDeletes + ").")
    } # end Suite 24
