    # ------------------------------------------------------------------
    # Suite 20 (V0.8.0): Charts P99/Roll, Race MoTeC, Compact Battlelog,
    # Deduplicated HUD, 3D Operator & Ribbons, Derived Markers,
    # 5-Lens Debriefs, Bookmarks & Offline Export
    # ------------------------------------------------------------------
    if (Test-RunSuite @("20")) {
    Write-Host "[Verify] Running Suite 20 (V0.8.0)..."
    $s20Res = Invoke-Js -WebSocket $ws -Expression @"
(async function(){
    var V = window.ScReplayViewer;
    var P = window.ScReplayParser;
    var reasons = [];
    if (!V || !P) return { ok: false, msg: 'missing_globals' };
    if (V.setViewMode) V.setViewMode('3d');

    // Helper: build JSONL race loop (2 laps + crash short life)
    function makeRaceLines(pName, spdBase, startMs) {
        var ls = [];
        var fSeq = 1;
        // Short crash life (10 frames) to test auto S/F skips crash life
        for (var c = 0; c < 10; c++) {
            ls.push(JSON.stringify({
                schema_version: '0.4',
                frame_seq: fSeq++,
                monotonic_ms: c * 100,
                timestamp_utc: new Date(startMs + c * 100).toISOString(),
                identity: { player_name: pName, shard_id: 'pub_race' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: c * 5, y: 0, z: 50 } },
                movement: { grpc_speed_mps: 50, g_current: 2.0, boost_engaged: false },
                vehicle: { name: 'Aegis Gladius', hull_level: c === 8 ? 0.0 : 1.0, shield_level: 1.0 },
                events: c === 8 ? [{ type: 'ACTOR_DEAD' }] : (c === 9 ? [{ type: 'ACTOR_RESPAWN' }] : []),
                look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        // Main life: 2 full circular laps (120 frames, ~12s each at 0.2s/frame)
        var tOff = 2000;
        var radius = 400;
        for (var k = 0; k < 120; k++) {
            var lapFrac = (k % 60) / 60;
            var ang = lapFrac * Math.PI * 2;
            var spd = spdBase + Math.sin(ang * 2) * 40;
            var gSpike = (k === 30) ? 95.0 : (3.0 + Math.abs(Math.cos(ang)) * 5.0);
            ls.push(JSON.stringify({
                schema_version: '0.4',
                frame_seq: fSeq++,
                monotonic_ms: tOff + k * 200,
                timestamp_utc: new Date(startMs + tOff + k * 200).toISOString(),
                identity: { player_name: pName, shard_id: 'pub_race' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: Math.cos(ang) * radius, y: Math.sin(ang) * radius, z: 120 } },
                movement: { grpc_speed_mps: spd, ocr_speed_mps: spd + 50, g_current: gSpike, boost_engaged: (k % 10 < 3), coupled: (k % 4 !== 0) },
                vehicle: { name: 'Aegis Gladius', hull_level: 1.0, shield_level: 0.85 },
                look: { cam_dir: { x: 0, y: (ang * 180 / Math.PI) % 360 - 180, z: -ang * 180 / Math.PI }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        return ls.join('\n');
    }

    // 20a & 20b: Race auto S/F, theoreticalBest, P99/sanitizeGCurrent, Multi-Race leaderboard
    var t0 = 1766600000000;
    var prevExp20 = V.getState().experienceMode || 'watch';
    V.resetUiPrefs && V.resetUiPrefs();
    V.loadJsonlText(makeRaceLines('RacerOne', 220, t0), 'race1.jsonl');
    var rt1 = V.getRaceTelemetry();
    if (!rt1 || !rt1.laps || rt1.laps.length < 1) reasons.push('20b_no_race_laps');
    else {
        if (typeof rt1.theoreticalBestSec !== 'number' || !isFinite(rt1.theoreticalBestSec)) reasons.push('20b_no_theoretical_best');
        if (!Array.isArray(rt1.gates) || rt1.gates.length < 1 || !Array.isArray(rt1.autoSectorGates) || rt1.autoSectorGates.length !== 2) reasons.push('20b_expected_auto_sector_gates_got_' + (rt1.gates ? rt1.gates.length : 0) + '_' + (rt1.autoSectorGates ? rt1.autoSectorGates.length : 0));
    }
    var stRaceAuto = V.getState();
    if (stRaceAuto.cameraMode !== 'orbit') reasons.push('20b_race_auto_cam_' + stRaceAuto.cameraMode);
    var sbRace = document.getElementById('watchStoryboardBar');
    if (!sbRace || window.getComputedStyle(sbRace).display === 'none') reasons.push('20b_race_storyboard_hidden_on_load');
    V.setColorMode && V.setColorMode('sector');
    if (V.getState().colorMode !== 'sector') reasons.push('20b_sector_colormode_failed');
    if (rt1 && Array.isArray(rt1.laps) && rt1.laps.length >= 2) {
        V.seek(rt1.laps[1].startIndex + 5, { interactive: true });
        var wRace = document.getElementById('watchMiniHud');
        var wRaceTxt = wRace ? wRace.textContent : '';
        if (!wRace || wRace.scrollWidth > wRace.clientWidth + 1) reasons.push('20b_race_watch_hud_overflow');
        if (wRaceTxt.indexOf('S1') < 0 && wRaceTxt.indexOf('S2') < 0 && wRaceTxt.indexOf('S3') < 0) reasons.push('20b_race_watch_hud_missing_sector');
    }
    if (prevExp20 !== 'watch' && V.setExperienceMode) V.setExperienceMode(prevExp20);
    var a1 = V.getAnalytics();
    if (a1 && typeof a1.peakPosG === 'number' && a1.peakPosG > 36) reasons.push('20a_g_spike_leaked_' + a1.peakPosG);

    // Verify Roll bounds & sanitizeGCurrent in charts
    if (typeof window.ScReplayParser.sanitizeGCurrent === 'function') {
        if (window.ScReplayParser.sanitizeGCurrent(95.0) !== null) reasons.push('20a_sanitize_95_failed');
    }

    // Add second racer -> verify Multi-Race leaderboard renders!
    V.addPlayerDataset(P.parseJsonl(makeRaceLines('RacerTwo', 200, t0), 'race2.jsonl'), { name: 'RacerTwo', team: 'enemy' });
    V.setLensMode && V.setLensMode('race');
    var debRaceHtml = (document.getElementById('debriefContent') || {}).innerHTML || '';
    if (debRaceHtml.indexOf('Race / MoTeC') < 0) reasons.push('20b_multirace_skipped_motec');
    if (debRaceHtml.indexOf('Multi-Pilot Race Leaderboard') < 0) reasons.push('20b_missing_multirace_leaderboard');

    // 20c: Compact Battlelog & topbar #fileMetaBadge
    var metaTxt = (document.getElementById('fileMetaBadge') || {}).textContent || '';
    if (metaTxt.indexOf('race1.jsonl') >= 0) reasons.push('20d_filemeta_duplicates_filename');
    var grpBtn = document.getElementById('btnBlGroup');
    var noPrxBtn = document.getElementById('btnBlHideProx');
    var autoBtn = document.getElementById('btnBlFollow');
    if (!grpBtn || !noPrxBtn || !autoBtn) reasons.push('20c_missing_bl_toggles');

    // 20e: Adaptive ribbons & trailStyle switch
    V.setTrailStyle('ribbon');
    var d3Rib = V.getDiagnostics().webgl3d;
    if (!d3Rib || d3Rib.trailStyle !== 'ribbon') reasons.push('20e_trailstyle_ribbon_failed');
    if (!(d3Rib.lastRibbonTriCount > 0)) reasons.push('20e_ribbon_tri_zero');
    V.setTrailStyle('line');
    var d3Line = V.getDiagnostics().webgl3d;
    if (!d3Line || d3Line.lastRibbonTriCount !== 0) reasons.push('20e_line_mode_still_drew_ribbon');
    V.setTrailStyle('ribbon');

    // 20f: Color modes delta/accel/gload & showEventLabels toggle + derived markers
    ['delta', 'accel', 'gload'].forEach(function (cm) {
        V.setColorMode ? V.setColorMode(cm) : (document.getElementById('colorModeSelect').value = cm, document.getElementById('colorModeSelect').dispatchEvent(new Event('change')));
        if (V.getState().colorMode !== cm) reasons.push('20f_colormode_' + cm + '_failed');
    });
    V.setShowEventLabels(false);
    if (V.getState().showEventLabels !== false) reasons.push('20f_event_labels_off_failed');
    V.setShowEventLabels(true);
    var d3M = V.getDiagnostics().webgl3d;
    if (!(d3M.lastDerivedMarkerCount >= 1)) reasons.push('20f_no_derived_markers');

    // 20e (operator 3D in SHIP_LOCAL): lastOperatorTriCount > 0 and lastSolidTriCount === 0
    var shipLines = [];
    for (var s = 0; s < 12; s++) {
        shipLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: s + 1,
            monotonic_ms: s * 200,
            timestamp_utc: new Date(t0 + s * 200).toISOString(),
            identity: { player_name: 'DeckOp', shard_id: 'pub_int' },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_Default' },
            location: { world_frame: 'SHIP_LOCAL', ship_local_pos_m: { x: s * 0.5, y: 0, z: 1.5 }, ship_zone: 'Cutter_Int' },
            actor: { state: 'ON_FOOT', health: 90, bpm: 88, oxygen: 96, locomotion: 'CROUCH' },
            look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 75 },
            source_status: { ocr_ok: true, grpc_connected: true }
        }));
    }
    V.loadJsonlText(shipLines.join('\n'), 'ship_op.jsonl');
    var d3Op = V.getDiagnostics().webgl3d;
    if (!(d3Op.lastOperatorTriCount > 0)) reasons.push('20e_operator_tri_zero_' + d3Op.lastOperatorTriCount);
    if (d3Op.lastSolidTriCount !== 0) reasons.push('20e_solid_tri_leaked_in_ship_local_' + d3Op.lastSolidTriCount);

    // 20g: Ship Interior CIC debrief, PU Logbook & Solo Dogfight Summary
    var debShip = (document.getElementById('debriefContent') || {}).textContent || '';
    if (V.getState().activeLens === 'ship_interior' && debShip.indexOf('Ship Interior / Multicrew CIC') < 0) {
        reasons.push('20g_missing_ship_interior_debrief');
    }
    V.setLensMode && V.setLensMode('pu_hybrid');
    var debPu = (document.getElementById('debriefContent') || {}).textContent || '';
    if (debPu.indexOf('PU Expedition Logbook') < 0) reasons.push('20g_missing_pu_logbook');
    V.setLensMode && V.setLensMode('dogfight');
    var debSoloDog = (document.getElementById('debriefContent') || {}).textContent || '';
    if (debSoloDog.indexOf('Solo Combat Summary') < 0) reasons.push('20g_missing_solo_combat_summary');

    // 20h: Bookmark add/round-trip/remove + MD/CSV export + v0.8.0 badges
    var bm = V.addBookmark('CheckPoint Alpha', 3);
    if (!bm || V.getBookmarks().length !== 1) reasons.push('20h_bookmark_add_failed');
    var mdOut = V.buildDebriefMarkdown();
    var csvOut = V.buildDebriefCsv();
    if (!mdOut || mdOut.indexOf('CheckPoint Alpha') < 0) reasons.push('20h_md_missing_bookmark');
    if (!csvOut || csvOut.indexOf('CheckPoint Alpha') < 0) reasons.push('20h_csv_missing_bookmark');
    var packedStr = await V.exportSessionPack({ embedData: true, download: false });
    var packedObj = JSON.parse(packedStr);
    if (!Array.isArray(packedObj.bookmarks) || packedObj.bookmarks.length !== 1 || packedObj.bookmarks[0].label !== 'CheckPoint Alpha') {
        reasons.push('20h_pack_missing_bookmark');
    }
    V.removeBookmark(bm.id);
    if (V.getBookmarks().length !== 0) reasons.push('20h_bookmark_remove_failed');
    await V.importSessionPackJson(packedStr, 'bm_roundtrip.apsil-session.json');
    var bmRestored = V.getBookmarks();
    if (!bmRestored || bmRestored.length !== 1 || bmRestored[0].label !== 'CheckPoint Alpha') {
        reasons.push('20h_import_bookmark_failed');
    }
    V.removeBookmark(bmRestored[0].id);
    var fTxt = (document.querySelector('.footer-compact-text') || {}).textContent || '';
    var hTxt = (document.getElementById('helpModalTitle') || {}).textContent || '';
    var expVer = window.__APSIL_VERSION__ || '';
    if (!expVer || fTxt.indexOf(expVer) < 0 || hTxt.indexOf(expVer) < 0) reasons.push('20h_version_mismatch_' + expVer);

    // Lot A (v0.8.0f): Display & HUD popovers must NOT be clipped by .cam-bar-main overflow
    var btnDisp = document.getElementById('btnDisplayMenu');
    var popDisp = document.getElementById('displayPopover');
    var btnHud = document.getElementById('btnHudMenu');
    var popHud = document.getElementById('hudPopover');
    if (btnDisp && popDisp) {
        btnDisp.click();
        var rDisp = popDisp.getBoundingClientRect();
        if (popDisp.classList.contains('hidden') || rDisp.height < 80) reasons.push('lotA_display_popover_clipped_' + Math.round(rDisp.height));
        btnDisp.click();
    } else { reasons.push('lotA_missing_display_popover'); }
    if (btnHud && popHud) {
        V.setExperienceMode && V.setExperienceMode('lab');
        btnHud.click();
        var rHud = popHud.getBoundingClientRect();
        if (popHud.classList.contains('hidden') || rHud.height < 80) reasons.push('lotA_hud_popover_clipped_' + Math.round(rHud.height));
        btnHud.click();
        V.setExperienceMode && V.setExperienceMode('watch');
    } else { reasons.push('lotA_missing_hud_popover'); }

    // Lot B (v0.8.0g): Squad mode converging targets (combat-gated) & Squad Debrief
    function makeSquadTrack(pName, baseX, baseY, dirX, dirY, withHits, startMs) {
        var lines = [];
        for (var q = 0; q < 20; q++) {
            var cbtEv = (withHits && (q === 5 || q === 10)) ? ['HIT_SHIELD'] : [];
            lines.push(JSON.stringify({
                schema_version: '0.4',
                frame_seq: q + 1,
                monotonic_ms: q * 200,
                timestamp_utc: new Date(startMs + q * 200).toISOString(),
                identity: { player_name: pName, shard_id: 'pub_sq' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FreeFlight' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: baseX, y: baseY, z: 100 } },
                movement: { grpc_speed_mps: 120, g_current: 2.0 },
                actor: { state: 'IN_SHIP', operator_mode: 'ACTOR_OPERATOR_MODE_COMBAT' },
                vehicle: { name: 'Aegis Gladius', health: 1.0, shield_level: 0.9 },
                combat_events: cbtEv,
                look: { cam_dir: { x: dirX, y: dirY, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        return lines.join('\n');
    }
    var sqT0 = 1766610000000;
    V.loadJsonlText(makeSquadTrack('WingA', 0, -500, 0, 1, true, sqT0), 'wingA.jsonl');
    V.addPlayerDataset(P.parseJsonl(makeSquadTrack('WingB', 500, 0, -1, 0, true, sqT0), 'wingB.jsonl'), { name: 'WingB', team: 'ally' });
    V.setMultiMode && V.setMultiMode('squad');
    var sqStats = V.getSquadAnalytics ? V.getSquadAnalytics() : null;
    if (!sqStats || sqStats.squadCount !== 2) reasons.push('lotB_no_squad_analytics');
    else {
        if (!(sqStats.focusEpisodeCount >= 1)) reasons.push('lotB_focus_zero');
        if (!(sqStats.avgGroupDistM > 600 && sqStats.avgGroupDistM < 800)) reasons.push('lotB_dist_' + Math.round(sqStats.avgGroupDistM));
        if (!(sqStats.coordinationScore > 50)) reasons.push('lotB_coord_' + sqStats.coordinationScore);
    }
    var debSq = (document.getElementById('debriefContent') || {}).textContent || '';
    if (debSq.indexOf('Escadrille') < 0 || debSq.indexOf('Focus Fire') < 0) reasons.push('lotB_missing_squad_debrief');
    V.setMultiMode && V.setMultiMode('duel');
    if (V.getDiagnostics().multiMode !== 'duel') reasons.push('lotB_duel_toggle_failed');
    V.setMultiMode && V.setMultiMode('auto');

    // Combat gate negative test: zero hits/CM/deaths => zero Focus Fire episodes
    V.loadJsonlText(makeSquadTrack('CalmA', 0, -500, 0, 1, false, sqT0), 'calmA.jsonl');
    V.addPlayerDataset(P.parseJsonl(makeSquadTrack('CalmB', 500, 0, -1, 0, false, sqT0), 'calmB.jsonl'), { name: 'CalmB', team: 'ally' });
    V.setMultiMode && V.setMultiMode('squad');
    var sqCalm = V.getSquadAnalytics ? V.getSquadAnalytics() : null;
    if (sqCalm && sqCalm.focusEpisodeCount !== 0) reasons.push('lotB_combat_gate_leaked_' + sqCalm.focusEpisodeCount);
    V.setMultiMode && V.setMultiMode('auto');

    // v0.8.1: Runtime auto-repair for legacy glTF yxz / xyz custom ship models
    (function testLegacyGltfAxisAutoRepair() {
        var SM = window.ScReplayShipModels;
        if (!SM || typeof SM.loadFromUnifiedPack !== 'function') { reasons.push('v081_missing_shipmodels'); return; }
        var boxTris = [4,5,6, 4,6,7, 1,0,3, 1,3,2, 5,1,2, 5,2,6, 0,4,7, 0,7,3, 7,6,2, 7,2,3, 0,1,5, 0,5,4];
        function boxVerts(hx, hy, hz, mode) {
            var raw = [[-hx,-hy,-hz],[hx,-hy,-hz],[hx,hy,-hz],[-hx,hy,-hz],[-hx,-hy,hz],[hx,-hy,hz],[hx,hy,hz],[-hx,hy,hz]];
            var mapped = [];
            var minY = Infinity, maxY = -Infinity;
            for (var i = 0; i < raw.length; i++) {
                var gx = raw[i][0], gy = raw[i][1], gz = raw[i][2];
                var p = mode === 'yxz' ? [gy, gx, gz] : (mode === 'xzy' ? [gx, -gz, gy] : [gx, gy, gz]);
                if (p[1] < minY) minY = p[1];
                if (p[1] > maxY) maxY = p[1];
                mapped.push(p);
            }
            var inv = 1 / (maxY - minY);
            var out = [];
            for (var j = 0; j < mapped.length; j++) {
                out.push(mapped[j][0] * inv, mapped[j][1] * inv, mapped[j][2] * inv);
            }
            return out;
        }
        function sVol(v, t) {
            var vol = 0;
            for (var i = 0; i < t.length; i += 3) {
                var a = t[i]*3, b = t[i+1]*3, c = t[i+2]*3;
                vol += (v[a]*(v[b+1]*v[c+2]-v[b+2]*v[c+1]) + v[a+1]*(v[b+2]*v[c]-v[b]*v[c+2]) + v[a+2]*(v[b]*v[c+1]-v[b+1]*v[c])) / 6;
            }
            return vol;
        }
        var miniPack = {
            meta: { schema: 'apsil_unified_pack/1' },
            ships: [
                { id: 'syn_wide_yxz', class_name: 'SYN_Wide_YXZ', name: 'Syn Wide', model: { key: 'lab:syn_wide_yxz', length_m: 22.5, width_ratio: 0.297, height_ratio: 0.99 } },
                { id: 'syn_tall_xyz', class_name: 'SYN_Tall_XYZ', name: 'Syn Tall', model: { key: 'lab:syn_tall_xyz', length_m: 3.2, width_ratio: 0.56, height_ratio: 0.66 } },
                { id: 'syn_ok_xzy', class_name: 'SYN_OK_XZY', name: 'Syn OK', model: { key: 'lab:syn_ok_xzy', length_m: 20, width_ratio: 0.8, height_ratio: 0.24 } }
            ],
            models_3d: {
                'lab:syn_wide_yxz': { key: 'lab:syn_wide_yxz', is_procedural: false, engine: 'node-gltf-transform-meshopt', axis_map: 'yxz', width_ratio: 0.297, height_ratio: 0.99, verts: boxVerts(0.505, 0.15, 0.50, 'yxz'), tris: boxTris, mats: [] },
                'lab:syn_tall_xyz': { key: 'lab:syn_tall_xyz', is_procedural: false, engine: 'node-gltf-transform-meshopt', axis_map: 'xyz', width_ratio: 0.56, height_ratio: 0.66, verts: boxVerts(0.28, 0.50, 0.33, 'xyz'), tris: boxTris, mats: [] },
                'lab:syn_ok_xzy': { key: 'lab:syn_ok_xzy', is_procedural: false, engine: 'node-gltf-transform-meshopt', axis_map: 'xzy', width_ratio: 0.8, height_ratio: 0.24, verts: boxVerts(0.40, 0.12, 0.50, 'xzy'), tris: boxTris, mats: [] }
            }
        };
        try {
            SM.loadFromUnifiedPack(miniPack, 'test-v081-axis');
            var mWide = SM.getModel(SM.resolveModelKey({ className: 'SYN_Wide_YXZ' }));
            var mTall = SM.getModel(SM.resolveModelKey({ className: 'SYN_Tall_XYZ' }));
            var mOk = SM.getModel(SM.resolveModelKey({ className: 'SYN_OK_XZY' }));
            if (!mWide || !(mWide.widthRatio > 0.95 && mWide.widthRatio < 1.05 && mWide.heightRatio > 0.25 && mWide.heightRatio < 0.35)) {
                reasons.push('v081_yxz_ratios_' + (mWide ? mWide.widthRatio + '/' + mWide.heightRatio : 'null'));
            }
            if (!mWide || !(sVol(mWide.verts, mWide.tris) > 0)) reasons.push('v081_yxz_neg_vol');
            if (!mTall || !(mTall.heightRatio > 1.3 && mTall.widthRatio > 0.8)) {
                reasons.push('v081_xyz_ratios_' + (mTall ? mTall.widthRatio + '/' + mTall.heightRatio : 'null'));
            }
            if (!mOk || mOk.widthRatio !== 0.8 || mOk.heightRatio !== 0.24) {
                reasons.push('v081_xzy_mutated_' + (mOk ? mOk.widthRatio + '/' + mOk.heightRatio : 'null'));
            }
        } catch (e) {
            reasons.push('v081_axis_exception_' + (e && e.message ? e.message : String(e)));
        } finally {
            SM.clearExternal();
        }
    })();

    // v0.8.1b (Lot 2): Synthetic 8-pilot fleet Auto-LOD, adaptive stepMs & guardrails
    (function testFleetAutoLod() {
        function makeFleetTrack(pName, px, py, startMs) {
            var lines = [];
            for (var q = 0; q < 20; q++) {
                lines.push(JSON.stringify({
                    schema_version: '0.4',
                    frame_seq: q + 1,
                    monotonic_ms: q * 200,
                    timestamp_utc: new Date(startMs + q * 200).toISOString(),
                    identity: { player_name: pName, shard_id: 'pub_fleet8' },
                    game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FreeFlight' },
                    location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: px + q * 2, y: py, z: 100 } },
                    movement: { grpc_speed_mps: 110, g_current: 1.5 },
                    actor: { state: 'IN_SHIP', operator_mode: 'ACTOR_OPERATOR_MODE_COMBAT' },
                    vehicle: { name: 'Aegis Gladius', class_name: 'AEGS_Gladius', health: 1.0, shield_level: 0.9 },
                    look: { cam_dir: { x: 0, y: 1, z: 0 }, fov_deg: 75 },
                    source_status: { ocr_ok: true, grpc_connected: true }
                }));
            }
            return lines.join('\n');
        }
        var flT0 = 1766620000000;
        V.resetUiPrefs && V.resetUiPrefs();
        V.loadJsonlText(makeFleetTrack('Lead0', 0, 0, flT0), 'lead0.jsonl');
        V.addPlayerDataset(P.parseJsonl(makeFleetTrack('Wing1', 300, 0, flT0), 'wing1.jsonl'), { name: 'Wing1', team: 'ally' });
        for (var fi = 2; fi < 8; fi++) {
            var teamF = (fi % 2 === 0) ? 'ally' : 'enemy';
            V.addPlayerDataset(P.parseJsonl(makeFleetTrack('Ship' + fi, 4000 + (fi - 2) * 240, (fi - 4) * 180, flT0), 'ship' + fi + '.jsonl'), { name: 'Ship' + fi, team: teamF });
        }
        var tSq0 = performance.now();
        V.setMultiMode && V.setMultiMode('squad');
        var sq8 = V.getSquadAnalytics ? V.getSquadAnalytics() : null;
        var sqMs = performance.now() - tSq0;
        var st8 = V.getState();
        var d3F = V.getDiagnostics().webgl3d;
        var pill8 = document.getElementById('perfGuardPill');
        if (!sq8 || sq8.squadCount !== 5) reasons.push('v081b_squad_count_' + (sq8 ? sq8.squadCount : 'null'));
        if (sqMs >= 500) reasons.push('v081b_squad_slow_' + Math.round(sqMs) + 'ms');
        if (st8.trailWindowSec !== 12) reasons.push('v081b_win_' + st8.trailWindowSec);
        if (st8.fovScope !== 'pov_target') reasons.push('v081b_fov_' + st8.fovScope);
        if (!d3F || !d3F.perfGuard || !d3F.perfGuard.active) reasons.push('v081b_perfguard_inactive');
        else if (!(d3F.perfGuard.lodShips >= 1)) reasons.push('v081b_lodships_' + d3F.perfGuard.lodShips);
        if (!pill8 || pill8.classList.contains('hidden')) reasons.push('v081b_pill_hidden');
        V.setMultiMode && V.setMultiMode('auto');
        V.resetUiPrefs && V.resetUiPrefs();
    })();

    // v0.8.1c (Lot 3): 4-lane non-overlapping timeline, color key strip & visual legend modal
    (function testTimelineLegendAndLanes() {
        var bar = document.getElementById('timelineLegendBar');
        if (!bar || bar.classList.contains('hidden')) reasons.push('v081c_legend_bar_missing');
        else if (bar.querySelectorAll('.tl-swatch').length < 8) reasons.push('v081c_legend_swatches_' + bar.querySelectorAll('.tl-swatch').length);
        var pr = document.getElementById('phaseRibbonCanvas');
        var tp = document.getElementById('timelinePhaseCanvas');
        var ss = document.getElementById('scrubSlider');
        if (pr && tp && ss) {
            var rPr = pr.getBoundingClientRect();
            var rTp = tp.getBoundingClientRect();
            var rSs = ss.getBoundingClientRect();
            if (rPr.height < 15) reasons.push('v081c_ribbon_h_' + Math.round(rPr.height));
            if (rPr.bottom > rTp.top + 0.5) reasons.push('v081c_overlap_ribbon_phase_' + Math.round(rPr.bottom) + '>' + Math.round(rTp.top));
            if (rTp.bottom > rSs.top + 1.0) reasons.push('v081c_overlap_phase_scrub_' + Math.round(rTp.bottom) + '>' + Math.round(rSs.top));
        } else {
            reasons.push('v081c_missing_lanes');
        }
        var btnLeg = document.getElementById('btnTimelineLegendHelp');
        var modal = document.getElementById('helpModal');
        var legSec = document.getElementById('helpLegendSection');
        var btnClose = document.getElementById('btnHelpClose');
        if (btnLeg && modal && legSec && btnClose) {
            btnLeg.click();
            if (modal.classList.contains('hidden') || !legSec.textContent.trim()) reasons.push('v081c_help_legend_failed');
            btnClose.click();
            if (!modal.classList.contains('hidden')) reasons.push('v081c_help_close_failed');
        } else {
            reasons.push('v081c_missing_help_controls');
        }
    })();

    // v0.8.1d: Auto-sync concurrent life across actors on player switch & cross-life seek
    (function testSwitchPlayerAutoSyncsConcurrentLife() {
        function makeMultiLifeTrack(pName, deathFrames, startMs, baseX) {
            var lines = [];
            for (var f = 0; f < 40; f++) {
                var evs = [];
                if (deathFrames.indexOf(f) >= 0) {
                    evs.push({ type: 'ACTOR_DEAD' });
                }
                if (deathFrames.indexOf(f - 1) >= 0) {
                    evs.push({ type: 'ACTOR_RESPAWN' });
                }
                lines.push(JSON.stringify({
                    schema_version: '0.4',
                    frame_seq: f + 1,
                    monotonic_ms: f * 200,
                    timestamp_utc: new Date(startMs + f * 200).toISOString(),
                    identity: { player_name: pName, shard_id: 'pub_life_sync' },
                    game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FreeFlight' },
                    location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: baseX + f * 4, y: 0, z: 100 } },
                    movement: { grpc_speed_mps: 120, g_current: 1.5 },
                    actor: { state: 'IN_SHIP', operator_mode: 'ACTOR_OPERATOR_MODE_COMBAT' },
                    vehicle: { name: 'Aegis Gladius', health: 1.0, shield_level: 1.0 },
                    events: evs,
                    look: { cam_dir: { x: 0, y: 1, z: 0 }, fov_deg: 75 },
                    source_status: { ocr_ok: true, grpc_connected: true }
                }));
            }
            return lines.join('\n');
        }
        var lsT0 = 1766630000000;
        V.resetUiPrefs && V.resetUiPrefs();
        V.loadJsonlText(makeMultiLifeTrack('SkolSync', [19], lsT0, 0), 'skol_sync.jsonl');
        var skolId = V.getPlayers()[0].id;
        var gregMeta = V.addPlayerDataset(P.parseJsonl(makeMultiLifeTrack('GregSync', [9, 19, 24], lsT0, 200), 'greg_sync.jsonl'), { name: 'GregSync', team: 'ally' });
        var gregId = gregMeta ? gregMeta.id : null;
        if (!gregId) { reasons.push('v081d_no_greg'); return; }

        // Focus L1 Skol, switch to Greg, focus L4 Greg (frames 25..39, concurrent with L2 Skol!)
        V.selectLife(0);
        if (V.getState().activeLifeIndex !== 0) reasons.push('v081d_skol_l1_' + V.getState().activeLifeIndex);
        V.selectPlayer(gregId);
        V.selectLife(3);
        if (V.getState().activeLifeIndex !== 3) reasons.push('v081d_greg_l4_' + V.getState().activeLifeIndex);

        // Return to Skol -> must auto-sync to L2 (index 1), NOT stale L1 (index 0), with non-empty tracks
        V.selectPlayer(skolId);
        var dBack = V.getDiagnostics();
        if (V.getState().activeLifeIndex !== 1) reasons.push('v081d_skol_expected_l2_got_' + V.getState().activeLifeIndex);
        if (!dBack.webgl3d || !(dBack.webgl3d.lineVertices > 0)) reasons.push('v081d_empty_lines_' + (dBack.webgl3d ? dBack.webgl3d.lineVertices : -1));
        if (!dBack.webgl3d || dBack.webgl3d.renderedTrackCount !== 2) reasons.push('v081d_tracks_' + (dBack.webgl3d ? dBack.webgl3d.renderedTrackCount : -1));

        // Cross-life seek back into L1 while life-scoped -> updates activeLifeIndex to 0
        V.seek(5);
        if (V.getState().activeLifeIndex !== 0) reasons.push('v081d_cross_seek_expected_l1_got_' + V.getState().activeLifeIndex);
        if (!(V.getDiagnostics().webgl3d.lineVertices > 0)) reasons.push('v081d_cross_seek_empty');

        // Selecting All (null) clears scope across all actors
        V.selectLife(null);
        if (V.getState().activeLifeIndex !== null) reasons.push('v081d_all_not_null');
        V.selectPlayer(gregId);
        if (V.getState().activeLifeIndex !== null) reasons.push('v081d_greg_all_not_null_' + V.getState().activeLifeIndex);

        V.resetUiPrefs && V.resetUiPrefs();
    })();

    // v0.8.2a (Lot W1): SHIP_LOCAL CamDir rectification, fuzzy ship_zone, 2D hull placeholder & fovScope
    (function testW1GeometryHullAndMarkers() {
        if (!P.areSameShipZone || !P.areSameShipZone('DRAK_Ironclad_200000440662', 'DRAK_Ironclad_2900000440662')) {
            reasons.push('w1_fuzzy_ship_zone_failed');
        }
        if (P.areSameShipZone && P.areSameShipZone('DRAK_Ironclad_200000440662', 'ANVL_Arrow_200000999111')) {
            reasons.push('w1_fuzzy_ship_zone_false_pos');
        }
        var t0 = 1766640000000;
        var pilotLines = [], passLines = [];
        for (var i = 0; i < 20; i++) {
            pilotLines.push(JSON.stringify({
                schema_version: '0.4', frame_seq: i + 1, monotonic_ms: i * 200,
                timestamp_utc: new Date(t0 + i * 200).toISOString(),
                identity: { player_name: 'PilotIC', shard_id: 'pub_w1' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 0, y: i * 2, z: 200 }, ship_zone: 'DRAK_Ironclad_200000440662', ship_local_pos_m: { x: 0, y: 12, z: 3 } },
                movement: { grpc_speed_mps: 10 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'PILOT' },
                vehicle: { name: 'Drake Ironclad', health: 1.0, shield_level: 1.0 },
                look: { cam_dir: { x: 0, y: 0, z: 158 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
            passLines.push(JSON.stringify({
                schema_version: '0.4', frame_seq: i + 1, monotonic_ms: i * 200,
                timestamp_utc: new Date(t0 + i * 200).toISOString(),
                identity: { player_name: 'PassIC', shard_id: 'pub_w1' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 0, y: i * 2, z: 200 }, ship_zone: 'DRAK_Ironclad_200000440662', ship_local_pos_m: { x: 0, y: i * 0.5, z: 2 } },
                movement: { grpc_speed_mps: 1.5 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: 100 },
                look: { cam_dir: { x: 0, y: 0, z: 158 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        var passDs = P.parseJsonl(passLines.join('\n'), 'pass_ic.jsonl');
        var pilotDs = P.parseJsonl(pilotLines.join('\n'), 'pilot_ic.jsonl');
        V.loadJsonlText(passLines.join('\n'), 'pass_ic.jsonl');
        V.addPlayerDataset(pilotDs, { name: 'PilotIC', team: 'ally' });
        V.setFrame('SHIP_LOCAL');
        if (!V.getDiagnostics().hasShipLocalCamBasis) reasons.push('w1_missing_wired_ship_local_basis');
        var basisW1 = P.computeShipLocalCamTransform({ id: 'p', dataset: passDs, timeOffsetMs: 0 }, [{ id: 'p', dataset: passDs, timeOffsetMs: 0 }, { id: 'q', dataset: pilotDs, timeOffsetMs: 0 }], 'ang3');
        var slBasis = (P.evalShipLocalCamBasis && basisW1) ? P.evalShipLocalCamBasis({ shipLocalCamBasis: basisW1 }, 1.0) : null;
        if (!slBasis) reasons.push('w1_missing_ship_local_basis');
        else {
            var wFwd = P.computeCamDirVector({ x: 0, y: 0, z: 158 }, 'ang3');
            var lFwd = P.worldVecToShipLocal(wFwd, slBasis);
            if (!lFwd || lFwd.y < 0.95) reasons.push('w1_ship_local_dot_' + (lFwd ? lFwd.y.toFixed(3) : 'null'));
        }
        V.setViewMode('2d');
        V.setFovScope('pov_target');
        var d2 = V.getDiagnostics().renderer2d || {};
        if (!d2.lastShipInteriorShell2DDrawn) reasons.push('w1_2d_hull_not_drawn');
        if (d2.fovScope !== 'pov_target') reasons.push('w1_2d_fov_scope_' + d2.fovScope);
        V.setViewMode('3d');
        V.setFrame('AUTO');
        V.resetUiPrefs && V.resetUiPrefs();
    })();

    // v0.8.2 (Lot W2): Mixed Duel -> Multicrew -> Interior segmentation, Duel CPA isolation, FPS Squad + noPosOnly, Combined Arms
    (function testW2ContextsFpsAndNoPos() {
        var t0 = 1766650000000;
        var aLines = [], bLines = [], noPosLines = [];
        // 0..19s: Duel (200m separation, opposing), 20..39s: Multicrew Ironclad (shared ship), 40..59s: Interior FPS (same ship, no pilot)
        for (var s = 0; s < 60; s++) {
            var isDuel = s < 20;
            var isMc = s >= 20 && s < 40;
            var ts = new Date(t0 + s * 1000).toISOString();
            aLines.push(JSON.stringify({
                schema_version: '0.4', frame_seq: s + 1, monotonic_ms: s * 1000, timestamp_utc: ts,
                identity: { player_name: 'CtxA', shard_id: 'pub_w2' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 0, y: isDuel ? -100 : 500, z: 100 }, ship_zone: isDuel ? 'AEGS_Gladius_100000111222' : 'DRAK_Ironclad_200000440662', ship_local_pos_m: isDuel ? null : { x: 0, y: 1, z: 2 } },
                movement: { grpc_speed_mps: isDuel ? 100 : 0 },
                actor: isMc ? { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'PILOT' } : (isDuel ? { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'PILOT' } : { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: s >= 50 ? 85 : 100 }),
                vehicle: (isDuel || isMc) ? { name: isDuel ? 'Aegis Gladius' : 'Drake Ironclad', health: 1.0, shield_level: 1.0 } : {},
                look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
            bLines.push(JSON.stringify({
                schema_version: '0.4', frame_seq: s + 1, monotonic_ms: s * 1000, timestamp_utc: ts,
                identity: { player_name: 'CtxB', shard_id: 'pub_w2' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 0, y: isDuel ? 100 : 500.01, z: 100 }, ship_zone: isDuel ? 'DRAK_Buccaneer_100000333444' : 'DRAK_Ironclad_200000440662', ship_local_pos_m: isDuel ? null : { x: 0, y: 1.01, z: 2 } },
                movement: { grpc_speed_mps: isDuel ? 100 : 0 },
                actor: isDuel ? { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'PILOT' } : { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: 100 },
                vehicle: isDuel ? { name: 'Drake Buccaneer', health: 1.0, shield_level: 1.0 } : {},
                look: { cam_dir: { x: 0, y: 0, z: 180 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        V.loadJsonlText(aLines.join('\n'), 'ctxA.jsonl');
        V.addPlayerDataset(P.parseJsonl(bLines.join('\n'), 'ctxB.jsonl'), { name: 'CtxB', team: 'enemy' });
        var playersW2 = V.getPlayers();
        var trA = { id: playersW2[0].id, name: 'CtxA', team: 'ally', visible: true, dataset: P.parseJsonl(aLines.join('\n'), 'ctxA.jsonl'), timeOffsetMs: 0 };
        var trB = { id: playersW2[1].id, name: 'CtxB', team: 'enemy', visible: true, dataset: P.parseJsonl(bLines.join('\n'), 'ctxB.jsonl'), timeOffsetMs: 0 };
        trA.model = P.buildSpatialModel(trA.dataset, 'PLANET_FIXED', { filterMode: 'filtered', sharedOrigin: { x: 0, y: 0, z: 0 } });
        trB.model = P.buildSpatialModel(trB.dataset, 'PLANET_FIXED', { filterMode: 'filtered', sharedOrigin: { x: 0, y: 0, z: 0 } });
        var segs = P.computeMultiContextSegments([trA, trB], 'ang3');
        var kinds = segs.map(function (x) { return x.kind; });
        if (kinds.indexOf('duel') < 0 || kinds.indexOf('multicrew') < 0 || kinds.indexOf('interior_fps') < 0) {
            reasons.push('w2_ctx_kinds_' + kinds.join(','));
        }
        var debW2 = P.computeDuelDebrief(trA, trB, 'ang3', [trA, trB], {});
        if (!debW2 || !(debW2.cpaRangeM > 50)) reasons.push('w2_cpa_contaminated_' + (debW2 ? debW2.cpaRangeM : 'null'));

        // FPS Squad + noPosOnly + Combined Arms checks
        var f1 = [], f2 = [], caP = [];
        for (var k = 0; k < 20; k++) {
            var tsF = new Date(t0 + k * 1000).toISOString();
            f1.push(JSON.stringify({ schema_version: '0.4', frame_seq: k + 1, monotonic_ms: k * 1000, timestamp_utc: tsF, identity: { player_name: 'Fps1', shard_id: 'pub_fps' }, game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' }, location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 0, y: 0, z: 10 } }, actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: 100 }, look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 75 }, source_status: { ocr_ok: true, grpc_connected: true } }));
            f2.push(JSON.stringify({ schema_version: '0.4', frame_seq: k + 1, monotonic_ms: k * 1000, timestamp_utc: tsF, identity: { player_name: 'Fps2', shard_id: 'pub_fps' }, game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' }, location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 10, y: 0, z: 10 } }, actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: 100 }, look: { cam_dir: { x: 0, y: 0, z: 180 }, fov_deg: 75 }, source_status: { ocr_ok: true, grpc_connected: true } }));
            noPosLines.push(JSON.stringify({ schema_version: '0.4', frame_seq: k + 1, monotonic_ms: k * 1000, timestamp_utc: tsF, identity: { player_name: 'NoPos', shard_id: 'pub_fps' }, game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' }, location: { world_frame: 'NONE' }, actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: 90 }, look: {}, source_status: { ocr_ok: false, grpc_connected: true } }));
            caP.push(JSON.stringify({ schema_version: '0.4', frame_seq: k + 1, monotonic_ms: k * 1000, timestamp_utc: tsF, identity: { player_name: 'Cas', shard_id: 'pub_fps' }, game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' }, location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 0, y: 300, z: 150 } }, actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'PILOT' }, vehicle: { name: 'Aegis Gladius', health: 1.0, shield_level: 1.0 }, look: { cam_dir: { x: 0, y: 0, z: 180 }, fov_deg: 75 }, source_status: { ocr_ok: true, grpc_connected: true } }));
        }
        var tF1 = { id: 'f1', name: 'Fps1', team: 'ally', visible: true, dataset: P.parseJsonl(f1.join('\n'), 'f1.jsonl'), timeOffsetMs: 0 };
        var tF2 = { id: 'f2', name: 'Fps2', team: 'ally', visible: true, dataset: P.parseJsonl(f2.join('\n'), 'f2.jsonl'), timeOffsetMs: 0 };
        var tNP = { id: 'np', name: 'NoPos', team: 'ally', visible: true, dataset: P.parseJsonl(noPosLines.join('\n'), 'np.jsonl'), timeOffsetMs: 0 };
        var tCas = { id: 'cas', name: 'Cas', team: 'ally', visible: true, dataset: P.parseJsonl(caP.join('\n'), 'cas.jsonl'), timeOffsetMs: 0 };
        tF1.model = P.buildSpatialModel(tF1.dataset, 'PLANET_FIXED', { sharedOrigin: { x: 0, y: 0, z: 0 } });
        tF2.model = P.buildSpatialModel(tF2.dataset, 'PLANET_FIXED', { sharedOrigin: { x: 0, y: 0, z: 0 } });
        tNP.model = P.buildSpatialModel(tNP.dataset, 'PLANET_FIXED', { sharedOrigin: { x: 0, y: 0, z: 0 } });
        tCas.model = P.buildSpatialModel(tCas.dataset, 'PLANET_FIXED', { sharedOrigin: { x: 0, y: 0, z: 0 } });
        if (!P.isTrackNoPosOnly(tNP)) reasons.push('w2_nopos_not_detected');
        var sqF = P.computeSquadAnalytics([tF1, tF2, tNP], 'ang3', { povTrack: tF1 });
        if (!sqF || !sqF.fpsSquad || !(sqF.fpsSquad.sectorCoveragePct > 0)) reasons.push('w2_fps_sector_zero');
        if (!sqF || !(sqF.fpsSquad.avgGroupDistM >= 9 && sqF.fpsSquad.avgGroupDistM <= 11)) reasons.push('w2_fps_dist_' + (sqF && sqF.fpsSquad ? sqF.fpsSquad.avgGroupDistM : 'null'));
        var caSegs = P.computeMultiContextSegments([tF1, tCas], 'ang3');
        if (!caSegs.some(function (sg) { return sg.kind === 'combined_arms'; })) reasons.push('w2_combined_arms_missing_' + caSegs.map(function (x) { return x.kind; }).join(','));
        V.resetUiPrefs && V.resetUiPrefs();
    })();

    // v0.8.2b (Session_3 3-player fixes): SHIP_LOCAL ship isolation 2D/3D, filtered Auto-Sync, dynamic 1v2/multicrew & Cellin OCR
    (function testV082bSession3Fixes() {
        var t0 = 1766660000000;
        // 1. SHIP_LOCAL 2D & 3D ship isolation (outsider Ship B hidden, crew Ship A kept)
        function mkShipLocLine(name, seq, tMs, px, py, zone, slx, sly, slz) {
            return JSON.stringify({
                schema_version: '0.4', frame_seq: seq, monotonic_ms: Math.max(0, tMs - t0),
                timestamp_utc: new Date(tMs).toISOString(),
                identity: { player_name: name, shard_id: 'pub_v082b' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: px, y: py, z: 100 }, ship_zone: zone, ship_local_pos_m: { x: slx, y: sly, z: slz } },
                movement: { grpc_speed_mps: 5 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'PILOT' },
                vehicle: { name: 'Aegis Vanguard Hoplite', health: 1.0, shield_level: 1.0 },
                look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            });
        }
        var pA = [], pB = [], pC = [];
        for (var i = 0; i < 15; i++) {
            var tm = t0 + i * 200;
            pA.push(mkShipLocLine('HopPov', i + 1, tm, 0, i * 2, 'AEGS_Vanguard_Hoplite_200000496012', 0, 2, 1));
            pB.push(mkShipLocLine('HopCrew', i + 1, tm, 0, i * 2 + 1, 'AEGS_Vanguard_Hoplite_200000496012', 0, -4, 1));
            pC.push(mkShipLocLine('ArrowOut', i + 1, tm, 400, i * 2, 'ANVL_Arrow_200000504663', 0, 2, 1));
        }
        V.loadJsonlText(pA.join('\n'), 'hop_pov.jsonl');
        V.addPlayerDataset(P.parseJsonl(pB.join('\n'), 'hop_crew.jsonl'), { name: 'HopCrew', team: 'ally' });
        V.addPlayerDataset(P.parseJsonl(pC.join('\n'), 'arrow_out.jsonl'), { name: 'ArrowOut', team: 'enemy' });
        V.setFrame('SHIP_LOCAL');
        V.setViewMode('3d');
        window.__verifyHelpers.forceRender();
        if (V.getDiagnostics().webgl3d.renderedTrackCount !== 2) reasons.push('v082b_sl3d_tracks_' + V.getDiagnostics().webgl3d.renderedTrackCount);
        V.setViewMode('2d');
        window.__verifyHelpers.forceRender();
        if (V.getDiagnostics().renderer2d.renderedTrackCount !== 2) reasons.push('v082b_sl2d_tracks_' + V.getDiagnostics().renderer2d.renderedTrackCount);
        V.setFrame('PLANET_FIXED');
        V.setViewMode('3d');
        window.__verifyHelpers.forceRender();
        if (V.getDiagnostics().webgl3d.renderedTrackCount !== 3) reasons.push('v082b_pf3d_tracks_' + V.getDiagnostics().webgl3d.renderedTrackCount);

        // 2. Filtered detectSameShipAutoOffset (ignores 1200m separate flight, rejects >80m constant error)
        var sRef = [], sOth = [], sBad = [];
        for (var j = 0; j < 45; j++) {
            var isShared = j >= 30;
            var tsJ = t0 + j * 1000;
            sRef.push(mkShipLocLine('SyncA', j + 1, tsJ, 0, j * 5, isShared ? 'AEGS_Vanguard_Hoplite_200000496012' : 'AEGS_Gladius_200000111000', 0, 2, 1));
            if (j === 29) {
                sOth.push(JSON.stringify({ schema_version: '0.4', frame_seq: j + 1, monotonic_ms: Math.max(0, tsJ - t0), timestamp_utc: new Date(tsJ).toISOString(), identity: { player_name: 'SyncB', shard_id: 'pub_v082b' }, game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' }, location: { world_frame: 'NONE' }, actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT' }, source_status: { ocr_ok: false, grpc_connected: true } }));
            } else {
                sOth.push(mkShipLocLine('SyncB', j + 1, tsJ, isShared ? 2 : 1200, j * 5, isShared ? 'AEGS_Vanguard_Hoplite_200000496012' : 'AEGS_Gladius_200000222000', 0, -4, 1));
            }
            sBad.push(mkShipLocLine('SyncBad', j + 1, tsJ, 300, j * 5, 'AEGS_Vanguard_Hoplite_200000496012', 0, -4, 1));
        }
        var trRefS = { id: 'sr', name: 'SyncA', team: 'ally', dataset: P.parseJsonl(sRef.join('\n'), 'sr.jsonl'), timeOffsetMs: 0 };
        var trOthS = { id: 'so', name: 'SyncB', team: 'ally', dataset: P.parseJsonl(sOth.join('\n'), 'so.jsonl'), timeOffsetMs: 0 };
        var trBadS = { id: 'sb', name: 'SyncBad', team: 'ally', dataset: P.parseJsonl(sBad.join('\n'), 'sb.jsonl'), timeOffsetMs: 0 };
        var aoOk = P.detectSameShipAutoOffset(trRefS, trOthS, 'PLANET_FIXED');
        if (!aoOk || !aoOk.ok || Math.abs(aoOk.offsetMs) > 40 || !(aoOk.meanErrorM < 20)) {
            reasons.push('v082b_autosync_ok_' + JSON.stringify(aoOk));
        }
        var aoBad = P.detectSameShipAutoOffset(trRefS, trBadS, 'PLANET_FIXED');
        if (!aoBad || aoBad.ok) reasons.push('v082b_autosync_should_reject_' + JSON.stringify(aoBad));

        // 3. Dynamic 1v2 multi_dogfight -> multicrew 2v1 & non-mixed computeSquadAnalytics
        var dA = [], dB = [], dC = [];
        for (var k = 0; k < 40; k++) {
            var isMcK = k >= 20;
            var tsK = t0 + k * 1000;
            dA.push(mkShipLocLine('DynA', k + 1, tsK, 0, k * 2, isMcK ? 'AEGS_Vanguard_Hoplite_200000496012' : 'AEGS_Gladius_200000111000', 0, 2, 1));
            dB.push(mkShipLocLine('DynB', k + 1, tsK, isMcK ? 2 : 300, k * 2, isMcK ? 'AEGS_Vanguard_Hoplite_200000496012' : 'ANVL_Hornet_200000222000', 0, -4, 1));
            dC.push(mkShipLocLine('DynC', k + 1, tsK, 600, k * 2, 'ANVL_Arrow_200000504663', 0, 2, 1));
        }
        var tdA = { id: 'da', name: 'DynA', team: 'ally', visible: true, dataset: P.parseJsonl(dA.join('\n'), 'da.jsonl'), timeOffsetMs: 0 };
        var tdB = { id: 'db', name: 'DynB', team: 'enemy', visible: true, dataset: P.parseJsonl(dB.join('\n'), 'db.jsonl'), timeOffsetMs: 0 };
        var tdC = { id: 'dc', name: 'DynC', team: 'enemy', visible: true, dataset: P.parseJsonl(dC.join('\n'), 'dc.jsonl'), timeOffsetMs: 0 };
        tdA.model = P.buildSpatialModel(tdA.dataset, 'PLANET_FIXED', { sharedOrigin: { x: 0, y: 0, z: 0 } });
        tdB.model = P.buildSpatialModel(tdB.dataset, 'PLANET_FIXED', { sharedOrigin: { x: 0, y: 0, z: 0 } });
        tdC.model = P.buildSpatialModel(tdC.dataset, 'PLANET_FIXED', { sharedOrigin: { x: 0, y: 0, z: 0 } });
        var dSegs = P.computeMultiContextSegments([tdA, tdB, tdC], 'ang3', tdA);
        var sgMd = dSegs.filter(function (x) { return x.kind === 'multi_dogfight'; })[0];
        var sgMc = dSegs.filter(function (x) { return x.kind === 'multicrew'; })[0];
        if (!sgMd || sgMd.composition !== '1v2') reasons.push('v082b_ctx_md_' + JSON.stringify(dSegs.map(function (x) { return x.kind + ':' + x.composition; })));
        if (!sgMc || sgMc.composition !== '2v1') reasons.push('v082b_ctx_mc_' + JSON.stringify(dSegs.map(function (x) { return x.kind + ':' + x.composition; })));
        var sqDyn = P.computeSquadAnalytics([tdA, tdB, tdC], 'ang3', { povTrack: tdA });
        if (!sqDyn || sqDyn.squadCount !== 2 || sqDyn.squadGroupKind !== 'enemies') {
            reasons.push('v082b_squad_mixed_' + JSON.stringify(sqDyn ? { c: sqDyn.squadCount, k: sqDyn.squadGroupKind } : null));
        }

        // 4. normalizePlanetKey / isDifferentPlanetName OCR hardening
        var sameVariants = ['OOC_Stanton_2arCellin', 'OOC_StBnton_2aellin', 'OOC_S5tanton_2arCellin', 'OOC_Stanton_2aVrCellin'];
        for (var vi = 0; vi < sameVariants.length; vi++) {
            if (P.isDifferentPlanetName('OOC_Stanton_2a_Cellin', sameVariants[vi])) {
                reasons.push('v082b_planet_split_' + sameVariants[vi]);
            }
        }
        if (!P.isDifferentPlanetName('OOC_Stanton_2a_Cellin', 'OOC_Stanton_2b_Daymar')) reasons.push('v082b_planet_daymar_merged');
        if (!P.isDifferentPlanetName('OOC_Stanton_2a_Cellin', 'OOC_Stanton_2c_Yela')) reasons.push('v082b_planet_yela_merged');
        V.resetUiPrefs && V.resetUiPrefs();
    })();

    // v0.8.3a: env-catalog PU ambiances (0 asteroids in atmo), Fresnel cones/shields, Technical Clay, hit tracers & interactive seek
    (function testV083aTacviewVisuals() {
        var EC = window.ScReplayEnvCatalog;
        if (!EC || typeof EC.resolveSceneEnvironment !== 'function' || typeof EC.buildStaticEnvironmentGeometry !== 'function') {
            reasons.push('v083a_missing_env_catalog');
            return;
        }
        var dayBody = EC.lookupBody('OOC_Stanton_2b_Daymar');
        var celBody = EC.lookupBody('OOC_S5tanton_2arCellin');
        var cruBody = EC.lookupBody('OOC_Stanton_2_Crusader');
        if (!dayBody || dayBody.key !== 'daymar') reasons.push('v083a_daymar_lookup');
        if (!celBody || celBody.key !== 'cellin') reasons.push('v083a_cellin_ocr_lookup');
        if (!cruBody || cruBody.key !== 'crusader') reasons.push('v083a_crusader_lookup_' + (cruBody ? cruBody.key : 'null'));

        var surfEnv = EC.resolveSceneEnvironment({ frames: [{ location: { planet: 'Daymar', agl_m: 180 }, env: { pressure_atm: 0.85 } }] }, { frameName: 'PLANET_FIXED', bounds: { radius: 400 } }, { radius: 400 });
        if (surfEnv.kind !== 'surface' || surfEnv.hasAsteroids !== false || !surfEnv.hasMountainRidge || !surfEnv.hasCurvature) {
            reasons.push('v083a_surface_env_' + JSON.stringify({ k: surfEnv.kind, a: surfEnv.hasAsteroids, m: surfEnv.hasMountainRidge, c: surfEnv.hasCurvature }));
        }
        var surfGeom = EC.buildStaticEnvironmentGeometry(surfEnv, { centerX: 0, centerY: 0, radius: 400 }, 0, false);
        if (!(surfGeom.lineCount > 200) || !(surfGeom.triCount >= 180)) {
            reasons.push('v083a_surface_geom_' + surfGeom.lineCount + '_' + surfGeom.triCount);
        }
        var gasEnv = EC.resolveSceneEnvironment({ frames: [{ location: { planet: 'Crusader', agl_m: 15000, zone: 'Orison' }, env: { pressure_atm: 0.9 } }] }, { frameName: 'PLANET_FIXED', bounds: { radius: 600 } }, { radius: 600 });
        if (gasEnv.kind !== 'gas_giant' || gasEnv.hasAsteroids !== false) reasons.push('v083a_gas_env_' + gasEnv.kind);
        var stEnv = EC.resolveSceneEnvironment({ frames: [{ location: { zone: 'Everus Harbor' }, actorContext: { insideStationContainer: true } }] }, { frameName: 'PLANET_FIXED', bounds: { radius: 200 } }, { radius: 200 });
        if (stEnv.kind !== 'station' || stEnv.hasAsteroids !== false) reasons.push('v083a_station_env_' + stEnv.kind);
        var slEnv = EC.resolveSceneEnvironment({ frames: [{ location: { planet: 'Daymar', agl_m: 10 } }] }, { frameName: 'SHIP_LOCAL', bounds: { radius: 25 } }, { radius: 25 });
        if (slEnv.kind !== 'ship_interior' || slEnv.hasAsteroids !== false) reasons.push('v083a_sl_env_' + slEnv.kind);
        var orbEnv = EC.resolveSceneEnvironment({ frames: [{ location: { planet: 'Daymar', agl_m: 85000 }, env: { pressure_atm: 0 } }] }, { frameName: 'PLANET_FIXED', bounds: { radius: 800 } }, { radius: 800 });
        if (orbEnv.kind !== 'orbit' || orbEnv.hasAsteroids !== true) reasons.push('v083a_orbit_env_' + orbEnv.kind);
        var spEnv = EC.resolveSceneEnvironment({ frames: [{ location: {} }] }, { frameName: 'SOLAR_SYSTEM', bounds: { radius: 1500 } }, { radius: 1500 });
        if (spEnv.kind !== 'deep_space' || spEnv.hasAsteroids !== true) reasons.push('v083a_space_env_' + spEnv.kind);

        // Fresnel + hit tracer + env toggle in live WebGL2 dogfight
        var t0 = 1766670000000;
        var shA = [], shB = [];
        for (var i = 0; i < 20; i++) {
            var ts = new Date(t0 + i * 200).toISOString();
            shA.push(JSON.stringify({
                schema_version: '0.4', frame_seq: i + 1, monotonic_ms: i * 200, timestamp_utc: ts,
                identity: { player_name: 'FresPov', shard_id: 'pub_v083a' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' },
                location: { world_frame: 'PLANET_FIXED', planet: 'Daymar', agl_m: 200, world_pos_m: { x: 0, y: -100 + i * 2, z: 200 }, ship_zone: 'AEGS_Gladius_200000900001' },
                movement: { grpc_speed_mps: 120, boost_engaged: true },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'PILOT' },
                vehicle: { name: 'Aegis Gladius', health: 1.0, shield_level: 0.85, shield_faces: [0.9, 0.8, 0.85, 0.7] },
                look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 75 },
                env: { pressure_atm: 0.8 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
            shB.push(JSON.stringify({
                schema_version: '0.4', frame_seq: i + 1, monotonic_ms: i * 200, timestamp_utc: ts,
                identity: { player_name: 'FresTgt', shard_id: 'pub_v083a' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' },
                location: { world_frame: 'PLANET_FIXED', planet: 'Daymar', agl_m: 200, world_pos_m: { x: 0, y: 100 - i * 2, z: 200 }, ship_zone: 'ANVL_Arrow_200000900002' },
                movement: { grpc_speed_mps: 110 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'PILOT' },
                vehicle: { name: 'Anvil Arrow', health: 0.9, shield_level: 0.55 },
                combat: i === 10 ? { ann_hit: 'MAJ_F' } : {},
                combat_events: i === 10 ? ['HIT_SHIELD'] : [],
                look: { cam_dir: { x: 0, y: 0, z: 180 }, fov_deg: 75 },
                env: { pressure_atm: 0.8 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        V.loadJsonlText(shA.join('\n'), 'fres_pov.jsonl');
        V.addPlayerDataset(P.parseJsonl(shB.join('\n'), 'fres_tgt.jsonl'), { name: 'FresTgt', team: 'enemy' });
        V.setViewMode('3d');
        V.setTrailStyle('ribbon');
        V.setShowEnvironmentFx(true);
        V.seek(11, { interactive: true });
        window.__verifyHelpers.forceRender();
        var d3a = V.getDiagnostics().webgl3d || {};
        if (!d3a.fresnelEnabled) reasons.push('v083a_fresnel_disabled');
        if (!(d3a.lastFresnelTriCount > 0)) reasons.push('v083a_fresnel_tris_' + d3a.lastFresnelTriCount);
        if (d3a.lastShipLodTier !== 'near') reasons.push('v083a_pov_lod_' + d3a.lastShipLodTier);
        if (d3a.sceneEnvKind !== 'surface') reasons.push('v083a_scene_env_' + d3a.sceneEnvKind);
        if (!(d3a.lastEnvLineCount > 0)) reasons.push('v083a_env_lines_' + d3a.lastEnvLineCount);
        if (!(d3a.lastHitTracerCount >= 1)) reasons.push('v083a_hit_tracers_' + d3a.lastHitTracerCount);
        if (!(d3a.lastRibbonTriCount > 0)) reasons.push('v083a_ribbon_tris_' + d3a.lastRibbonTriCount);

        // Turn off environment FX and verify env lines drop to 0
        V.setShowEnvironmentFx(false);
        window.__verifyHelpers.forceRender();
        var d3Off = V.getDiagnostics().webgl3d || {};
        if (d3Off.lastEnvLineCount !== 0) reasons.push('v083a_env_off_lines_' + d3Off.lastEnvLineCount);
        V.setShowEnvironmentFx(true);
        V.resetUiPrefs && V.resetUiPrefs();
    })();

    // v0.8.3b: Holotactic FPS Bust/Puck LOD, FOV Carpet+Pitch, 2.5D iso camera + Q/E/R, sliceMeshAtPlane Cutaway & Blueprint Naval 2D
    (function testV083bFps25dAndCutaway() {
        var M = window.__ApsilR3DMath;
        if (!M || typeof M.computeDecoupledBodyBasis !== 'function' || typeof M.pushOperatorPuck25D !== 'function' || typeof M.pushFovCarpetAndRay3D !== 'function' || typeof M.sliceMeshAtPlane !== 'function') {
            reasons.push('v083b_missing_r3d_math_helpers');
            return;
        }
        // Build indoor SHIP_LOCAL FPS fixture
        var t0 = 1766680000000;
        var lines = [];
        for (var i = 0; i < 18; i++) {
            lines.push(JSON.stringify({
                schema_version: '0.4', frame_seq: i + 1, monotonic_ms: i * 100,
                timestamp_utc: new Date(t0 + i * 100).toISOString(),
                identity: { player_name: 'FpsOp', shard_id: 'pub_v083b' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' },
                location: { world_frame: 'SHIP_LOCAL', ship_zone: 'DRAK_Cutlass_200000800001', ship_local_pos_m: { x: 0, y: -4 + i * 0.4, z: 0 } },
                movement: { grpc_speed_mps: 3.2 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: 100 },
                look: { cam_dir: { x: 14, y: 0, z: i * 2 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        V.loadJsonlText(lines.join('\n'), 'fps_cut.jsonl');
        V.setFrame('SHIP_LOCAL');
        V.setViewMode('3d');
        V.setFovStyle('auto');
        V.setShipShellMode('cutaway');
        V.setCameraMode('iso');
        V.seek(10);
        // Set close camera distance to verify Bust LOD
        V.resetCameraView();
        window.__verifyHelpers.forceRender();
        var d3b = V.getDiagnostics().webgl3d || {};
        if (d3b.lastCameraFovDeg !== 26) reasons.push('v083b_iso_fov_' + d3b.lastCameraFovDeg);
        if (d3b.lastFovRenderMode !== 'carpet') reasons.push('v083b_fov_mode_' + d3b.lastFovRenderMode);
        if (d3b.lastOperatorLod !== 'bust') reasons.push('v083b_op_lod_close_' + d3b.lastOperatorLod);
        if (!(d3b.lastOperatorTriCount >= 120)) reasons.push('v083b_bust_tris_' + d3b.lastOperatorTriCount);
        if (d3b.lastSolidTriCount !== 0) reasons.push('v083b_sl_solid_nonzero_' + d3b.lastSolidTriCount);
        if (!d3b.lastShipInteriorShellDrawn || d3b.lastShipCutawayMode !== 'cutaway') reasons.push('v083b_cutaway_mode_' + d3b.lastShipCutawayMode);
        if (!(d3b.lastSliceSegCount > 0)) reasons.push('v083b_slice_segs_' + d3b.lastSliceSegCount);

        // Top view forces Puck 2.5D LOD & keeps solid tris === 0
        V.setCameraMode('top');
        window.__verifyHelpers.forceRender();
        var dTop = V.getDiagnostics().webgl3d || {};
        if (dTop.lastOperatorLod !== 'puck') reasons.push('v083b_op_lod_top_' + dTop.lastOperatorLod);
        if (dTop.lastOperatorTriCount < 48 || dTop.lastOperatorTriCount > 80) reasons.push('v083b_puck_tris_' + dTop.lastOperatorTriCount);
        if (dTop.lastSolidTriCount !== 0) reasons.push('v083b_top_solid_nonzero_' + dTop.lastSolidTriCount);

        // Forced cone override + Q/E + resetCameraView
        V.setCameraMode('iso');
        V.rotateCameraYawStep(45);
        V.setFovStyle('cone');
        window.__verifyHelpers.forceRender();
        if (V.getDiagnostics().webgl3d.lastFovRenderMode !== 'cone') reasons.push('v083b_fov_cone_override');
        V.setFovStyle('auto');

        // sliceMeshAtPlane LRU cache identity check
        var defCut = window.ScReplayShipModels && window.ScReplayShipModels.getModel('arch:gunship_dropship');
        if (defCut) {
            var sl1 = M.sliceMeshAtPlane(defCut, { sx: 1, sz: 1, len: 30 }, [0, 0, 0], 'z', 0);
            var sl2 = M.sliceMeshAtPlane(defCut, { sx: 1, sz: 1, len: 30 }, [0, 0, 0], 'z', 0);
            if (sl1 !== sl2 || sl1.length === 0) reasons.push('v083b_slice_cache_fail');
        }

        // Blueprint Naval 2D XY / XZ / YZ slice checks
        V.setViewMode('2d');
        V.setPlane2D('xy');
        window.__verifyHelpers.forceRender();
        var bpXY = V.getDiagnostics().renderer2d || {};
        if (!bpXY.lastShipInteriorShell2DDrawn || !(bpXY.lastBlueprint2dSliceSegCount > 0)) reasons.push('v083b_bp2d_xy_' + bpXY.lastBlueprint2dSliceSegCount);
        V.setPlane2D('xz');
        window.__verifyHelpers.forceRender();
        var bpXZ = V.getDiagnostics().renderer2d || {};
        if (!(bpXZ.lastBlueprint2dSliceSegCount > 0)) reasons.push('v083b_bp2d_xz_' + bpXZ.lastBlueprint2dSliceSegCount);
        V.setPlane2D('yz');
        window.__verifyHelpers.forceRender();
        var bpYZ = V.getDiagnostics().renderer2d || {};
        if (!(bpYZ.lastBlueprint2dSliceSegCount > 0)) reasons.push('v083b_bp2d_yz_' + bpYZ.lastBlueprint2dSliceSegCount);

        V.setPlane2D('xy');
        V.setViewMode('3d');
        V.setFrame('AUTO');
        V.setCameraMode('orbit');
        V.resetUiPrefs && V.resetUiPrefs();
    })();

    // v0.8.3c: Directional FPS Puck 2.5D prow/chevron, fixed 1:1 FOV cone/vel scale invariance & squad weapon arcs off
    (function testV083cVisualFeedbackFixes() {
        var M = window.__ApsilR3DMath;
        if (!M || typeof M.pushOperatorPuck25D !== 'function') {
            reasons.push('v083c_missing_puck');
            return;
        }
        // 1. Directional Puck emits 56 tris (48 cylinder + 8 prow) & bright prow/chevron/needle lines
        var pTriPos = [], pTriCol = [], pLinePos = [], pLineCol = [];
        var pTris = M.pushOperatorPuck25D(
            pTriPos, pTriCol, pLinePos, pLineCol,
            [0, 0, 0],
            { up: [0, 0, 1], right: [1, 0, 0], fwd: [0, 1, 0] },
            { forward: [0, 1, 0], right: [1, 0, 0], up: [0, 0, 1] },
            2.0, [0.22, 0.88, 0.54], { isHostile: false }
        );
        if (pTris !== 56) reasons.push('v083c_puck_tris_' + pTris);
        if (pLinePos.length < 24) reasons.push('v083c_puck_lines_' + pLinePos.length);

        // 2. 1:1 shipScaleMode ('true') keeps FOV cone length strictly invariant under extreme zoom-out
        var t0 = 1766690000000;
        var fl = [];
        for (var i = 0; i < 12; i++) {
            fl.push(JSON.stringify({
                schema_version: '0.4', frame_seq: i + 1, monotonic_ms: i * 200,
                timestamp_utc: new Date(t0 + i * 200).toISOString(),
                identity: { player_name: 'ScaleOne', shard_id: 'pub_v083c' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_DEFAULT' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 0, y: i * 10, z: 200 }, ship_zone: 'AEGS_Gladius_200000700001' },
                movement: { grpc_speed_mps: 120 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'PILOT' },
                vehicle: { name: 'Aegis Gladius', health: 1.0, shield_level: 1.0 },
                look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        V.loadJsonlText(fl.join('\n'), 'scale11.jsonl');
        V.setViewMode('3d');
        V.setCameraMode('orbit');
        V.setShipScaleMode('true');
        V.setShowGVision(false);
        V.seek(5);
        window.__verifyHelpers.forceRender();
        var lenBefore = V.getDiagnostics().webgl3d.lastConeLen;
        var cv3 = document.getElementById('canvas3d');
        if (cv3) {
            cv3.dispatchEvent(new WheelEvent('wheel', { deltaY: 2000, cancelable: true }));
            cv3.dispatchEvent(new WheelEvent('wheel', { deltaY: 2000, cancelable: true }));
        }
        window.__verifyHelpers.forceRender();
        var lenAfter = V.getDiagnostics().webgl3d.lastConeLen;
        if (!(lenBefore >= 24 && lenBefore <= 120)) reasons.push('v083c_cone_bounds_' + lenBefore);
        if (Math.abs(lenAfter - lenBefore) >= 0.01) reasons.push('v083c_cone_zoom_drift_' + lenBefore + '_to_' + lenAfter);

        // 3. Squad preset keeps weapon firing arcs OFF
        V.setPreset('squad');
        if (V.getState().showWeaponArcs !== false) reasons.push('v083c_squad_arcs_on');

        V.setShipScaleMode('auto');
        V.resetUiPrefs && V.resetUiPrefs();
    })();

    // v0.8.4: Progressive Watch/Debrief/Lab UX, phase-scoped debrief & SHIP_LOCAL external threat arrows
    (function testV084ExperienceAndPhaseDebrief() {
        V.resetUiPrefs && V.resetUiPrefs();
        var sh = document.getElementById('appShell');
        if (V.getExperienceMode() !== 'watch' || !sh || sh.getAttribute('data-experience') !== 'watch') {
            reasons.push('v084_default_not_watch');
        }
        // 1. Build 3-player multi-phase session (0..24s multi_dogfight 1v2, 25..49s multicrew 2v1)
        var t0 = 1766640000000;
        function mkLine(name, idx, frame, worldX, worldY, zone, slp, mode, hits) {
            return JSON.stringify({
                schema_version: '0.4',
                frame_seq: idx + 1,
                monotonic_ms: idx * 1000,
                timestamp_utc: new Date(t0 + idx * 1000).toISOString(),
                identity: { player_name: name, shard_id: 'pub_v084' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FreeFlight' },
                location: {
                    world_frame: frame,
                    ship_zone: zone,
                    world_pos_m: { x: worldX, y: worldY, z: 100 },
                    ship_local_pos_m: slp
                },
                movement: { grpc_speed_mps: mode === 'PILOT' ? 85 : 1.5, g_current: 1.5 },
                actor: { state: mode === 'PILOT' ? 'IN_SHIP' : 'ON_FOOT', locomotion: mode === 'PILOT' ? 'ACTOR_LOCOMOTION_STATE_SEATED' : 'ACTOR_LOCOMOTION_STATE_ON_FOOT', operator_mode: 'ACTOR_OPERATOR_MODE_COMBAT', health: 100 },
                vehicle: zone ? { name: 'RSI Zeus', class_name: 'RSI_Zeus_Mk2_ES', health: 1.0, shield_level: 0.9 } : null,
                combat_events: hits || [],
                look: { cam_dir: { x: 0, y: 1, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            });
        }
        var pA = [], pB = [], pC = [];
        for (var k = 0; k < 50; k++) {
            var mc = k >= 25;
            pA.push(mkLine('PilotA', k, mc ? 'SHIP_LOCAL' : 'PLANET_FIXED', 0, k * 2, 'RSI_Zeus_Mk2_ES_8801', mc ? { x: 0, y: 0, z: 0 } : null, 'PILOT', (k === 6 || k === 32) ? ['HIT_SHIELD'] : []));
            pB.push(mkLine('WingB', k, mc ? 'SHIP_LOCAL' : 'PLANET_FIXED', mc ? 2 : 120, k * 2, mc ? 'RSI_Zeus_Mk2_ES_8801' : 'AEGS_Gladius_8802', mc ? { x: 1, y: -2, z: 0 } : null, mc ? 'FPS' : 'PILOT', []));
            pC.push(mkLine('EnemyC', k, 'PLANET_FIXED', 450, k * 2, 'DRAK_Buccaneer_8803', null, 'PILOT', (k === 10) ? ['HIT_HULL'] : []));
        }
        V.loadJsonlText(pA.join('\n'), 'v084_pA.jsonl');
        V.addPlayerDataset(P.parseJsonl(pB.join('\n'), 'v084_pB.jsonl'), { name: 'WingB', team: 'ally' });
        V.addPlayerDataset(P.parseJsonl(pC.join('\n'), 'v084_pC.jsonl'), { name: 'EnemyC', team: 'enemy' });
        // Storyboard bar in watch mode
        var sbBar = document.getElementById('watchStoryboardBar');
        var sbChips = sbBar ? sbBar.querySelectorAll('.watch-sb-chip') : [];
        if (!sbBar || sbBar.classList.contains('hidden') || sbChips.length < 2) {
            reasons.push('v084_sb_missing_' + sbChips.length);
        }
        // Switch to Debrief mode -> right sidebar open, left closed, coach card visible
        V.setExperienceMode('debrief');
        var stDeb = V.getState();
        if (stDeb.experienceMode !== 'debrief' || !stDeb.showSidebar || !stDeb.leftInspectorCollapsed) {
            reasons.push('v084_debrief_layout');
        }
        var coachEl = document.querySelector('#debriefContent .debrief-coach-card');
        if (!coachEl) reasons.push('v084_missing_coach_card');
        // Phase-scoped debrief click
        var segChipsBefore = document.querySelectorAll('#debriefContent .ctx-seg-chip');
        if (segChipsBefore.length < 2) reasons.push('v084_ctx_chips_' + segChipsBefore.length);
        else {
            segChipsBefore[0].click();
            var stSc = V.getState();
            if (!stSc.activePhaseScope || !stSc.loopEnabled) reasons.push('v084_phase_scope_not_active');
            var segChipsDuring = document.querySelectorAll('#debriefContent .ctx-seg-chip');
            if (segChipsDuring.length !== segChipsBefore.length) reasons.push('v084_ctx_chips_lost_' + segChipsDuring.length);
            var clrBtn = document.getElementById('btnClearPhaseScope');
            if (!clrBtn) reasons.push('v084_missing_clear_btn');
            else clrBtn.click();
            if (V.getState().activePhaseScope !== null) reasons.push('v084_phase_scope_not_cleared');
        }
        // Lab mode check
        V.setExperienceMode('lab');
        var stLab = V.getState();
        if (stLab.experienceMode !== 'lab' || stLab.leftInspectorCollapsed || !stLab.showSidebar || !stLab.showCharts) {
            reasons.push('v084_lab_layout');
        }
        // 2. SHIP_LOCAL external threat bearing arrows WITHOUT leaking EnemyC inside hull!
        V.setFrame('SHIP_LOCAL');
        V.seek(35);
        V.setViewMode('3d');
        window.__verifyHelpers.forceRender();
        var d3Sl = V.getDiagnostics().webgl3d;
        if (d3Sl.renderedTrackCount !== 2) reasons.push('v084_sl3_leak_' + d3Sl.renderedTrackCount);
        if (d3Sl.lastExternalThreatCount !== 1) reasons.push('v084_sl3_threat_' + d3Sl.lastExternalThreatCount);
        V.setViewMode('2d');
        window.__verifyHelpers.forceRender();
        var d2Sl = V.getDiagnostics().renderer2d;
        if (d2Sl.renderedTrackCount !== 2) reasons.push('v084_sl2_leak_' + d2Sl.renderedTrackCount);
        if (d2Sl.lastExternalThreatCount !== 1) reasons.push('v084_sl2_threat_' + d2Sl.lastExternalThreatCount);
        V.setViewMode('3d');
        V.setFrame('AUTO');
        V.resetUiPrefs && V.resetUiPrefs();
    })();

    // v0.8.5: FPS Heatmaps & Kill Zones, Combined Arms LZ/Medevac, Offline WebM clip, Option B 2D Floorplan
    await (async function testV085FpsCombinedWebmAndFloorplan() {
        var t0 = 1766650000000;
        // 1. FPS Heatmap & Kill Zones
        var fpsL = [];
        for (var i = 0; i < 24; i++) {
            var evs = [];
            if (i === 12) evs.push({ type: 'ACTOR_DEAD' });
            var x = i < 10 ? 2 : (i < 18 ? 14 : 26);
            fpsL.push(JSON.stringify({
                schema_version: '0.4', frame_seq: i + 1, monotonic_ms: i * 500,
                timestamp_utc: new Date(t0 + i * 500).toISOString(),
                identity: { player_name: 'OperA', shard_id: 'pub_v085' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FPSGunGame' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: x, y: 4, z: (i < 12 ? 0 : 4) } },
                movement: { grpc_speed_mps: 2.5 },
                actor: { state: 'ON_FOOT', locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: i === 11 ? 75 : (i === 12 ? 0 : 100) },
                events: evs,
                combat_events: i === 11 ? ['HIT_HULL'] : [],
                look: { cam_dir: { x: 1, y: 0, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        V.loadJsonlText(fpsL.join('\n'), 'v085_fps.jsonl');
        V.setShowFpsHeatmap(true);
        V.setViewMode('2d');
        window.__verifyHelpers.forceRender();
        var d2Hm = V.getDiagnostics().renderer2d;
        if (d2Hm.lastHeatmapCellCount < 2 || d2Hm.lastKillZoneCount < 1) {
            reasons.push('v085_hm2_' + d2Hm.lastHeatmapCellCount + '_' + d2Hm.lastKillZoneCount);
        }
        V.setViewMode('3d');
        window.__verifyHelpers.forceRender();
        var d3Hm = V.getDiagnostics().webgl3d;
        if (d3Hm.lastHeatmapCellCount < 2 || d3Hm.lastKillZoneCount < 1) {
            reasons.push('v085_hm3_' + d3Hm.lastHeatmapCellCount + '_' + d3Hm.lastKillZoneCount);
        }

        // 2. Option B 2D Floorplan with 2 decks + <script> sanitization
        var fpRes = V.loadFloorplanObject({
            schema: 'apsil_floorplan/1',
            name: 'TestDeckPlan',
            decks: [
                {
                    label: 'Lower', zMin: -2, zMax: 2,
                    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><script>alert(1)</script><rect width="60" height="40" fill="#1e293b"/></svg>',
                    walls: [[[0, 0], [30, 0]], [[30, 0], [30, 20]]],
                    rooms: [{ label: 'Cargo', x: 15, y: 10, polygon: [[0, 0], [30, 0], [30, 20], [0, 20]] }]
                },
                {
                    label: 'Upper', zMin: 2.1, zMax: 8,
                    walls: [[[0, 0], [20, 0]]]
                }
            ]
        }, 'test_plan.json');
        if (!fpRes || !fpRes.ok || (fpRes.firstDeckCleanSvg || '').indexOf('<script') >= 0) {
            reasons.push('v085_fp_sanitize_failed');
        }
        V.setViewMode('2d');
        V.seek(2);
        window.__verifyHelpers.forceRender();
        var d2FpLow = V.getDiagnostics().renderer2d;
        if (!d2FpLow.lastFloorplanDrawn || d2FpLow.lastFloorplanDeck !== 'Lower') {
            reasons.push('v085_fp_low_' + d2FpLow.lastFloorplanDrawn + '_' + d2FpLow.lastFloorplanDeck);
        }
        V.seek(16);
        window.__verifyHelpers.forceRender();
        var d2FpUp = V.getDiagnostics().renderer2d;
        if (!d2FpUp.lastFloorplanDrawn || d2FpUp.lastFloorplanDeck !== 'Upper') {
            reasons.push('v085_fp_up_' + d2FpUp.lastFloorplanDrawn + '_' + d2FpUp.lastFloorplanDeck);
        }
        V.clearFloorplan();
        window.__verifyHelpers.forceRender();
        if (V.getDiagnostics().renderer2d.lastFloorplanDrawn) reasons.push('v085_fp_clear_failed');

        // 3. Combined Arms LZ & Medevac
        var caP = [], caG = [];
        for (var j = 0; j < 20; j++) {
            var lnd = (j >= 5 && j <= 11);
            caP.push(JSON.stringify({
                schema_version: '0.4', frame_seq: j + 1, monotonic_ms: j * 1000,
                timestamp_utc: new Date(t0 + j * 1000).toISOString(),
                identity: { player_name: 'Drop1', shard_id: 'pub_ca' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_Default' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 0, y: 0, z: lnd ? 0 : 80 }, agl_m: lnd ? 0 : 80 },
                movement: { grpc_speed_mps: lnd ? 0 : 40, is_landed: lnd },
                actor: { state: 'IN_SHIP', locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', operator_mode: 'ACTOR_OPERATOR_MODE_COMBAT' },
                vehicle: { name: 'Drake Cutlass', class_name: 'DRAK_Cutlass_Black', health: 1.0, shield_level: 0.9 },
                look: { cam_dir: { x: 0, y: 1, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
            var isDown = (j >= 6 && j <= 9);
            var boarded = (j >= 12);
            caG.push(JSON.stringify({
                schema_version: '0.4', frame_seq: j + 1, monotonic_ms: j * 1000,
                timestamp_utc: new Date(t0 + j * 1000).toISOString(),
                identity: { player_name: 'Grunt1', shard_id: 'pub_ca' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_Default' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: boarded ? 0 : 25, y: 0, z: boarded ? 80 : 0 }, ship_zone: boarded ? 'DRAK_Cutlass_Black_99' : null },
                movement: { grpc_speed_mps: isDown ? 0 : 3 },
                actor: { state: boarded ? 'IN_SHIP' : 'ON_FOOT', locomotion: isDown ? 'ACTOR_LOCOMOTION_STATE_DOWNED' : 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: isDown ? 0 : 80 },
                look: { cam_dir: { x: 1, y: 0, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        V.loadJsonlText(caP.join('\n'), 'ca_drop.jsonl');
        V.addPlayerDataset(P.parseJsonl(caG.join('\n'), 'ca_grunt.jsonl'), { name: 'Grunt1', team: 'ally' });
        V.setMultiMode('squad');
        var sqCa = V.getSquadAnalytics();
        if (!sqCa || !sqCa.combinedArms || sqCa.combinedArms.lzTouchdowns < 1 || !sqCa.combinedArms.lzEvents.length || sqCa.combinedArms.avgLzDwellSec <= 0 || sqCa.combinedArms.medevacCount < 1) {
            reasons.push('v085_ca_metrics_' + JSON.stringify(sqCa && sqCa.combinedArms ? { td: sqCa.combinedArms.lzTouchdowns, ev: sqCa.combinedArms.lzEvents.length, dw: sqCa.combinedArms.avgLzDwellSec, mv: sqCa.combinedArms.medevacCount } : null));
        }
        V.setViewMode('3d');
        V.seek(8);
        window.__verifyHelpers.forceRender();
        if (V.getDiagnostics().webgl3d.lastLzRingCount < 1) reasons.push('v085_ca_lzring_3d');

        // 4. Offline .webm clip export
        var wmRes = await V.exportLoopWebm({ download: false, maxFrames: 6, fps: 15 });
        if (!wmRes || !wmRes.ok) {
            if (!wmRes || (wmRes.reason !== 'mediarecorder_unsupported' && wmRes.reason !== 'capture_stream_unsupported')) {
                reasons.push('v085_webm_fail_' + (wmRes ? wmRes.reason : 'null'));
            }
        } else if (!(wmRes.bytes > 100 && wmRes.frames >= 4)) {
            reasons.push('v085_webm_small_' + wmRes.bytes + '_' + wmRes.frames);
        }
        V.setMultiMode('auto');
        V.resetUiPrefs && V.resetUiPrefs();
    })();

    // v0.8.6: Prominent Watch/Debrief/Lab, Lens menu popover, Watch HUD/timeline, 1:1 shield invariance & Kill Splash
    (function testV086UxWatchShieldAndKillSplash() {
        var t0 = 1766660000000;
        var povL = [], eneL = [];
        for (var i = 0; i < 20; i++) {
            povL.push(JSON.stringify({
                schema_version: '0.4', frame_seq: i + 1, monotonic_ms: i * 500,
                timestamp_utc: new Date(t0 + i * 500).toISOString(),
                identity: { player_name: 'AcePov', shard_id: 'pub_v086' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FreeFlight' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 0, y: i * 40, z: 100 }, agl_m: 100 },
                movement: { grpc_speed_mps: 180, g_current: 3.2 },
                actor: { state: 'IN_SHIP', operator_mode: 'ACTOR_OPERATOR_MODE_COMBAT' },
                vehicle: { name: 'Aegis Gladius', class_name: 'AEGS_Gladius', health: 0.92, shield_level: 0.85 },
                combat_events: i === 9 ? ['HIT_SHIELD'] : [],
                look: { cam_dir: { x: 0, y: 1, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
            var isDead = (i === 10);
            eneL.push(JSON.stringify({
                schema_version: '0.4', frame_seq: i + 1, monotonic_ms: i * 500,
                timestamp_utc: new Date(t0 + i * 500).toISOString(),
                identity: { player_name: 'BogeySix', shard_id: 'pub_v086' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FreeFlight' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 180, y: i * 40, z: 100 }, agl_m: 100 },
                movement: { grpc_speed_mps: isDead ? 0 : 165, g_current: 2.1 },
                actor: { state: 'IN_SHIP', operator_mode: 'ACTOR_OPERATOR_MODE_COMBAT' },
                vehicle: { name: 'Drake Buccaneer', class_name: 'DRAK_Buccaneer', health: i >= 10 ? 0.0 : 0.75, shield_level: i >= 10 ? 0.0 : 0.6 },
                events: isDead ? [{ type: 'ACTOR_DEAD' }] : [],
                look: { cam_dir: { x: -1, y: 0, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        V.resetUiPrefs && V.resetUiPrefs();
        V.loadJsonlText(povL.join('\n'), 'v086_pov.jsonl');
        V.addPlayerDataset(P.parseJsonl(eneL.join('\n'), 'v086_ene.jsonl'), { name: 'BogeySix', team: 'enemy' });
        V.setViewMode('3d');
        V.setCombatFx && V.setCombatFx(true);

        // 1. 1:1 shield zoom invariance WITHOUT ShipDB (POV + secondary)
        V.setShipScaleMode('true');
        V.seek(4);
        window.__verifyHelpers.forceRender();
        var d3Sh0 = V.getDiagnostics().webgl3d;
        var shBefore = d3Sh0.lastShieldRadiusM;
        var secShBefore = d3Sh0.lastSecShieldRadiusM;
        var cv3 = document.getElementById('canvas3d');
        if (cv3) {
            cv3.dispatchEvent(new WheelEvent('wheel', { deltaY: 2000, cancelable: true }));
            cv3.dispatchEvent(new WheelEvent('wheel', { deltaY: 2000, cancelable: true }));
        }
        window.__verifyHelpers.forceRender();
        var d3Sh1 = V.getDiagnostics().webgl3d;
        if (!(shBefore > 0 && Math.abs(d3Sh1.lastShieldRadiusM - shBefore) < 0.01)) {
            reasons.push('v086_pov_shield_drift_' + shBefore + '_to_' + d3Sh1.lastShieldRadiusM);
        }
        if (!(secShBefore > 0 && Math.abs(d3Sh1.lastSecShieldRadiusM - secShBefore) < 0.01)) {
            reasons.push('v086_sec_shield_drift_' + secShBefore + '_to_' + d3Sh1.lastSecShieldRadiusM);
        }
        V.setShipScaleMode('auto');

        // 2. View Mode menu popover (#btnLensMenu -> #lensPopover -> fps)
        var btnLens = document.getElementById('btnLensMenu');
        var popLens = document.getElementById('lensPopover');
        if (!btnLens || !popLens) {
            reasons.push('v086_missing_lens_menu');
        } else {
            btnLens.click();
            var rLens = popLens.getBoundingClientRect();
            if (popLens.classList.contains('hidden') || rLens.height < 120) {
                reasons.push('v086_lens_popover_h_' + Math.round(rLens.height));
            }
            var fpsBtn = popLens.querySelector('.lens-btn[data-lens="fps"]');
            if (!fpsBtn) reasons.push('v086_missing_fps_lens_btn');
            else {
                fpsBtn.click();
                if (V.getState().activeLens !== 'fps') reasons.push('v086_lens_fps_failed_' + V.getState().activeLens);
                if (!popLens.classList.contains('hidden')) reasons.push('v086_lens_popover_not_closed');
            }
            V.setLensMode && V.setLensMode('auto');
        }

        // 3. Watch mini HUD + storyboard timeline highlight tracking
        V.setExperienceMode('watch');
        V.seek(2);
        var wHud = document.getElementById('watchMiniHud');
        var wTxt = wHud ? (wHud.textContent || '') : '';
        if (!wHud || wHud.classList.contains('hidden') || wTxt.indexOf('SPD') < 0 || wTxt.indexOf('SHD') < 0 || wTxt.indexOf('HUL') < 0) {
            reasons.push('v086_watch_mini_hud_' + wTxt.slice(0, 60));
        }
        var sbChipsEl = document.getElementById('watchStoryboardChips');
        var sbAll = sbChipsEl ? sbChipsEl.querySelectorAll('.watch-sb-chip') : [];
        if (sbAll.length < 2) {
            reasons.push('v086_sb_chips_lt2_' + sbAll.length);
        } else {
            var cur0 = sbChipsEl.querySelectorAll('.watch-sb-chip.is-current');
            if (cur0.length !== 1) reasons.push('v086_sb_cur0_' + cur0.length);
            var fi0 = parseInt(cur0.length ? cur0[0].getAttribute('data-sb-fi') : '-1', 10);
            V.seek(18);
            var cur1 = sbChipsEl.querySelectorAll('.watch-sb-chip.is-current');
            var fi1 = parseInt(cur1.length ? cur1[0].getAttribute('data-sb-fi') : '-1', 10);
            if (cur1.length !== 1 || !(fi1 > fi0)) reasons.push('v086_sb_cur_did_not_advance_' + fi0 + '_to_' + fi1);
        }

        // 4. Kill Splash UI + 3D/2D shockwave 0.5s after enemy ACTOR_DEAD
        V.seek(11);
        V.setViewMode('3d');
        window.__verifyHelpers.forceRender();
        var ksEl = document.getElementById('killSplashOverlay');
        var stKs = V.getState().activeKillSplash;
        if (!ksEl || ksEl.classList.contains('hidden') || !ksEl.classList.contains('tone-kill')) {
            reasons.push('v086_kill_splash_ui_missing');
        }
        if (!stKs || stKs.kind !== 'kill') reasons.push('v086_kill_splash_state_' + (stKs ? stKs.kind : 'null'));
        if (!(V.getDiagnostics().webgl3d.lastKillSplashCount >= 1)) reasons.push('v086_kill_splash_3d_0');
        V.setViewMode('2d');
        window.__verifyHelpers.forceRender();
        if (!(V.getDiagnostics().renderer2d.lastKillSplashCount >= 1)) reasons.push('v086_kill_splash_2d_0');
        V.setViewMode('3d');

        // 5. Cleanup
        V.resetUiPrefs && V.resetUiPrefs();
    })();

    // V0.8.x: Auto Layout default, topbar cleanup, timeline cleanup, Watch cam bar & mini HUD overflow
    (function testV087AutoLayoutAndCleanUi() {
        var t0 = 1766670000000;
        V.resetUiPrefs && V.resetUiPrefs();
        var pSel = document.getElementById('presetSelect');
        if (V.getState().activePreset !== 'auto' || !pSel || pSel.value !== 'auto') {
            reasons.push('v087_default_preset_' + V.getState().activePreset + '_' + (pSel ? pSel.value : 'null'));
        }

        // 1a. 40s FPS capture -> iso, 15s trail, velVec off, stays in watch
        var fps40 = [];
        for (var fi = 0; fi < 41; fi++) {
            fps40.push(JSON.stringify({
                schema_version: '0.4', frame_seq: fi + 1, monotonic_ms: fi * 1000,
                timestamp_utc: new Date(t0 + fi * 1000).toISOString(),
                identity: { player_name: 'FpsAuto', shard_id: 'pub_v087' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FPSGunGame' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: fi * 1.5, y: 2, z: 0 } },
                movement: { grpc_speed_mps: 1.5 },
                actor: { state: 'ON_FOOT', locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: 100 },
                look: { cam_dir: { x: 1, y: 0, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        V.loadJsonlText(fps40.join('\n'), 'v087_fps40.jsonl');
        var stFps = V.getState();
        if (stFps.experienceMode !== 'watch' || stFps.cameraMode !== 'iso' || stFps.trailWindowSec !== 15 || stFps.showVelocityVector !== false) {
            reasons.push('v087_fps_auto_' + stFps.experienceMode + '_' + stFps.cameraMode + '_' + stFps.trailWindowSec + '_' + stFps.showVelocityVector);
        }

        // 1b. 40s 2-player dogfight -> duel, 20s trail, pov_target, team color, stays in watch, duel pill visible
        function mkDog40(name, x0, dirX) {
            var arr = [];
            for (var k = 0; k < 41; k++) {
                arr.push(JSON.stringify({
                    schema_version: '0.4', frame_seq: k + 1, monotonic_ms: k * 1000,
                    timestamp_utc: new Date(t0 + k * 1000).toISOString(),
                    identity: { player_name: name, shard_id: 'pub_v087' },
                    game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FreeFlight' },
                    location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: x0, y: k * 30, z: 100 }, agl_m: 100 },
                    movement: { grpc_speed_mps: 140, g_current: 2.5 },
                    actor: { state: 'IN_SHIP', operator_mode: 'ACTOR_OPERATOR_MODE_COMBAT' },
                    vehicle: { name: 'Aegis Gladius', class_name: 'AEGS_Gladius', health: 1.0, shield_level: 0.9 },
                    look: { cam_dir: { x: dirX, y: 0.2, z: 0 }, fov_deg: 75 },
                    source_status: { ocr_ok: true, grpc_connected: true }
                }));
            }
            return arr.join('\n');
        }
        V.loadJsonlText(mkDog40('DogA', 0, 1), 'v087_dogA.jsonl');
        V.addPlayerDataset(P.parseJsonl(mkDog40('DogB', 300, -1), 'v087_dogB.jsonl'), { name: 'DogB', team: 'enemy' });
        var stDog = V.getState();
        if (stDog.experienceMode !== 'watch' || stDog.cameraMode !== 'duel' || stDog.trailWindowSec !== 20 || stDog.fovScope !== 'pov_target' || stDog.colorMode !== 'team') {
            reasons.push('v087_dog_auto_' + stDog.experienceMode + '_' + stDog.cameraMode + '_' + stDog.trailWindowSec + '_' + stDog.fovScope + '_' + stDog.colorMode);
        }
        var duelPill = document.querySelector('#camPillBar .cam-pill-btn[data-cam="duel"]');
        if (!duelPill || window.getComputedStyle(duelPill).display === 'none') {
            reasons.push('v087_active_duel_pill_hidden');
        }

        // 2. Topbar cleanup & session switcher menu consolidation
        if (document.getElementById('sessionSelect') || document.getElementById('btnOpenSessionModal') || document.querySelector('.import-btn') || document.querySelector('.add-icon-btn')) {
            reasons.push('v087_old_topbar_controls_remain');
        }
        var fiEl = document.getElementById('fileInput');
        var apEl = document.getElementById('addPlayerInput');
        if (!fiEl || (fiEl.getAttribute('accept') || '').indexOf('.apdebrief') < 0 || !apEl || (apEl.getAttribute('accept') || '').indexOf('.apdebrief') < 0) {
            reasons.push('v087_hidden_inputs_missing_or_apdebrief');
        }
        var csBtn = document.getElementById('crumbSession');
        var swPop = document.getElementById('sessionSwitcherPopover');
        if (!csBtn || !swPop) {
            reasons.push('v087_missing_session_switcher');
        } else {
            csBtn.click();
            if (swPop.classList.contains('hidden')) reasons.push('v087_switcher_did_not_open');
            if (!swPop.querySelector('#btnSwitcherImport') || !swPop.querySelector('#btnSwitcherAddPlayer') || !swPop.querySelector('#btnExportSession')) {
                reasons.push('v087_switcher_missing_actions');
            }
            csBtn.click();
        }

        // 3. Timeline cleanup, Option 1A rate selector in all modes & interactive topbar clock update
        var trEl = document.getElementById('timeReadout');
        var rfEl = document.querySelector('.timeline-bar .rate-field');
        if (!trEl || window.getComputedStyle(trEl).display !== 'none') reasons.push('v087_timereadout_visible');
        if (!rfEl || window.getComputedStyle(rfEl).display === 'none') reasons.push('v087_ratefield_hidden_in_watch');
        V.seek(10, { interactive: true });
        var tcTxt = (document.getElementById('topClockReadout') || {}).textContent || '';
        if (tcTxt.indexOf('00:10') < 0 || tcTxt.indexOf('00:40') < 0) reasons.push('v087_topclock_not_updated_' + tcTxt);

        // 4. Watch cam bar (Option 2A: #btnRecenterQuick merged out), .cam-bar-sub ghost capsule & #watchMiniHud right-edge clipping
        var btnFit = document.getElementById('btnFitCamera');
        var btnHudM = document.getElementById('btnHudMenu');
        if (!btnFit || btnFit.getBoundingClientRect().width !== 0 ||
            !btnHudM || btnHudM.getBoundingClientRect().width !== 0) {
            reasons.push('v087_watch_cam_bar_not_decluttered');
        }
        var subBar = document.querySelector('.cam-bar-sub');
        if (!subBar || subBar.getBoundingClientRect().height !== 0) {
            reasons.push('v087_cam_bar_sub_ghost_' + (subBar ? subBar.getBoundingClientRect().height : -1));
        }
        var wMini = document.getElementById('watchMiniHud');
        if (!wMini || wMini.classList.contains('hidden') || wMini.scrollWidth > wMini.clientWidth + 1) {
            reasons.push('v087_watch_hud_clipped_' + (wMini ? (wMini.scrollWidth + '>' + wMini.clientWidth) : 'null'));
        }

        // Lab restores full cam bar & rate select
        V.setExperienceMode('lab');
        if (window.getComputedStyle(rfEl).display === 'none' ||
            btnFit.getBoundingClientRect().width === 0 ||
            btnHudM.getBoundingClientRect().width === 0) {
            reasons.push('v087_lab_controls_hidden');
        }

        // 5. Cleanup
        V.resetUiPrefs && V.resetUiPrefs();
    })();

    return {
        ok: reasons.length === 0,
        reasons: reasons,
        ribTris: d3Rib ? d3Rib.lastRibbonTriCount : 0,
        opTris: d3Op ? d3Op.lastOperatorTriCount : 0,
        derivedMarkers: d3M ? d3M.lastDerivedMarkerCount : 0,
        mdLen: mdOut ? mdOut.length : 0,
        csvLen: csvOut ? csvOut.length : 0
    };
})()
"@
    if (-not $s20Res.ok) {
        throw ("Suite 20 (V0.8.0) failed: " + ($s20Res.reasons -join ', '))
    }

    # v0.8.4 responsive 1366x768 check across Watch / Debrief / Lab
    Send-CdpCommand -WebSocket $ws -Method "Emulation.setDeviceMetricsOverride" -Params @{
        width = 1366; height = 768; deviceScaleFactor = 1; mobile = $false
    } | Out-Null
    foreach ($expM in @('watch', 'debrief', 'lab')) {
        $ovRes = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    window.ScReplayViewer.setExperienceMode('$expM');
    window.dispatchEvent(new Event('resize'));
    return { sw: document.documentElement.scrollWidth, vw: window.innerWidth };
})()
"@
        if ($ovRes.sw -gt $ovRes.vw) {
            Send-CdpCommand -WebSocket $ws -Method "Emulation.clearDeviceMetricsOverride" -Params @{} | Out-Null
            throw ("Suite 20 v0.8.4 overflow in $expM at 1366x768: " + $ovRes.sw + "/" + $ovRes.vw)
        }
    }
    Send-CdpCommand -WebSocket $ws -Method "Emulation.clearDeviceMetricsOverride" -Params @{} | Out-Null
    Invoke-Js -WebSocket $ws -Expression "if (window.ScReplayViewer && window.ScReplayViewer.resetUiPrefs) window.ScReplayViewer.resetUiPrefs(); window.dispatchEvent(new Event('resize'));" | Out-Null

    $s20Ver = Invoke-Js -WebSocket $ws -Expression "window.__APSIL_VERSION__ || 'V0.8.x'"
    Write-Host ("[PASS] Suite 20 (V0.8.0) passed (ribbonTris=" + $s20Res.ribTris + ", operatorTris=" + $s20Res.opTris + ", derivedMarkers=" + $s20Res.derivedMarkers + ", md=" + $s20Res.mdLen + "B, csv=" + $s20Res.csvLen + "B, " + $s20Ver + ").")
    } # end Suite 20
