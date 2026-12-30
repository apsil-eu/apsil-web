    # ------------------------------------------------------------------
    # Suite 19 (V0.7.0): UI-4 Viewport Widgets, Layout Tiers,
    # Scrub-Hover, Hotkeys, Ctrl+K Palette, Inline Roster, Data Pack,
    # Responsive Multi-Viewport & Release v0.7.0
    # ------------------------------------------------------------------
    if (Test-RunSuite @("19")) {
    Write-Host "[Verify] Running Suite 19 (V0.7.0)..."
    $s19Res = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var V = window.ScReplayViewer;
    var reasons = [];
    if (!V || typeof V.resolveActiveLens !== 'function') return { ok: false, msg: 'missing_ScReplayViewer' };

    // 19a. resolveActiveLens across all 5 contexts
    var lensDog = V.resolveActiveLens({ lensMode: 'auto', frameName: 'PLANET_FIXED', players: [{}, {}], dataset: { frames: [{}] } }, { actorContext: { subMode: 'SHIP_FLIGHT' } });
    var lensRace = V.resolveActiveLens({ lensMode: 'auto', frameName: 'PLANET_FIXED', players: [{}], dataset: { raceTelemetry: { isRaceMode: true }, frames: [{}] } }, { actorContext: { subMode: 'SHIP_FLIGHT' } });
    var lensFps = V.resolveActiveLens({ lensMode: 'auto', frameName: 'PLANET_FIXED', players: [{}], dataset: { frames: [{}] } }, { actorContext: { subMode: 'FPS_STATION', isOnFoot: true } });
    var lensShip = V.resolveActiveLens({ lensMode: 'auto', frameName: 'SHIP_LOCAL', players: [{}], dataset: { frames: [{}] } }, { actorContext: { subMode: 'FPS_IN_SHIP', isOnFoot: true } });
    var lensPu = V.resolveActiveLens({ lensMode: 'auto', frameName: 'PLANET_FIXED', players: [{}], dataset: { puChapters: [{ kind: 'local' }, { kind: 'qt' }, { kind: 'local' }], frames: [{}] } }, { actorContext: { subMode: 'SHIP_FLIGHT' } });
    if (lensDog !== 'dogfight') reasons.push('19a_dog_' + lensDog);
    if (lensRace !== 'race') reasons.push('19a_race_' + lensRace);
    if (lensFps !== 'fps') reasons.push('19a_fps_' + lensFps);
    if (lensShip !== 'ship_interior') reasons.push('19a_ship_' + lensShip);
    if (lensPu !== 'pu_hybrid') reasons.push('19a_pu_' + lensPu);

    // 19b. SHIP_LOCAL 2-deck dataset -> Deck Slicer visibility, clusters, toggle 2A <-> 2B + prefs
    var shipLines = [];
    for (var i = 0; i < 24; i++) {
        var zVal = i < 12 ? 0.2 : 4.4;
        shipLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: i + 1,
            monotonic_ms: i * 1000,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_Default' },
            location: { world_frame: 'SHIP_LOCAL', ship_zone: 'Polaris_Test', ship_local_pos_m: { x: i * 0.6, y: (i % 3) * 0.4, z: zVal } },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: 100, heart_rate: 76, gravity: 1.0, pressure: 1.0 },
            look: { cam_dir: { x: 0, y: 0, z: 15 }, fov_deg: 75 },
            source_status: { ocr_ok: true, grpc_connected: true }
        }));
    }
    V.loadJsonlText(shipLines.join('\n'), 'v070_deck_slicer.jsonl');
    V.setViewMode('3d');
    V.setFrame('SHIP_LOCAL');
    V.setShowShipInteriorShell(true);
    var dShip = V.getDiagnostics();
    var deckWidget = document.getElementById('deckSlicerWidget');
    var deckBtnToggle = document.getElementById('btnDeckShellToggle');
    var deckCount = dShip.deckClusterCount;
    if (!deckWidget || deckWidget.classList.contains('hidden')) reasons.push('19b_deck_hidden');
    if (deckCount < 2) reasons.push('19b_deck_clusters_' + deckCount);
    if (!deckBtnToggle || deckBtnToggle.getAttribute('aria-pressed') !== 'true') reasons.push('19b_toggle_init');
    if (deckBtnToggle) deckBtnToggle.click();
    var d2b = V.getDiagnostics();
    var prefs2b = null;
    try { prefs2b = JSON.parse(window.localStorage.getItem('apsil_viewer_prefs_v1') || 'null'); } catch (e) {}
    if (d2b.showShipInteriorShell !== false || !prefs2b || prefs2b.showShipInteriorShell !== false) reasons.push('19b_toggle_2b_fail');
    if (deckBtnToggle) deckBtnToggle.click();
    if (V.getState().showShipInteriorShell !== true) reasons.push('19b_toggle_2a_fail');

    // 19c. Viewport widgets: Gizmo, scale bar, clickable frame pill
    var framePill = document.getElementById('btnViewportFramePill');
    var scaleLbl = document.getElementById('viewportScaleLabel');
    if (!dShip.webgl3d || !dShip.webgl3d.lastGizmoRendered) reasons.push('19c_gizmo_not_rendered');
    if (!scaleLbl || !scaleLbl.textContent || scaleLbl.textContent.trim() === '--') reasons.push('19c_scale_empty');
    if (!framePill || framePill.textContent.indexOf('SHIP_LOCAL') < 0) reasons.push('19c_frame_pill_' + (framePill ? framePill.textContent : 'null'));

    // 19d. Charts stacked tracks + zoom [A-B] + Okabe-Ito
    V.setLensMode('race');
    var raceTracks = V.getState().activeChartTracks || [];
    V.setLensMode('fps');
    var fpsTracks = V.getState().activeChartTracks || [];
    if (raceTracks.length < 2 || raceTracks.length > 4 || raceTracks.indexOf('roll') < 0) reasons.push('19d_race_tracks_' + raceTracks.join(','));
    if (fpsTracks.length < 2 || fpsTracks.length > 4 || fpsTracks.indexOf('actor') < 0) reasons.push('19d_fps_tracks_' + fpsTracks.join(','));
    V.setChartsVisible(true);
    V.setLoopRange(4, 16, true);
    var zoomed = V.toggleChartLoopZoom(true);
    var dZoom = V.getDiagnostics();
    if (!zoomed || !dZoom.chartZoomEnabled || dZoom.charts.visibleEndIndex > 16) reasons.push('19d_zoom_ab_fail');
    V.toggleChartLoopZoom(false);
    V.setTheme('colorblind');
    if (document.documentElement.getAttribute('data-theme') !== 'colorblind') reasons.push('19d_okabe_ito_fail');
    V.setTheme('default');

    // 19e. Discrete layout tiers (0 .style.) persisted in apsil_viewer_prefs_v1
    var appShell = document.getElementById('appShell');
    V.setLeftWidthTier('compact');
    V.setRightWidthTier('wide');
    V.setDockHeightTier('lg');
    var prefsTier = null;
    try { prefsTier = JSON.parse(window.localStorage.getItem('apsil_viewer_prefs_v1') || 'null'); } catch (e) {}
    if (!appShell || appShell.getAttribute('data-left-w') !== 'compact' || appShell.getAttribute('data-right-w') !== 'wide' || appShell.getAttribute('data-dock-h') !== 'lg') {
        reasons.push('19e_tier_attrs');
    }
    if (!prefsTier || prefsTier.leftWidthTier !== 'compact' || prefsTier.rightWidthTier !== 'wide' || prefsTier.dockHeightTier !== 'lg') {
        reasons.push('19e_tier_prefs');
    }
    V.setLeftWidthTier('default');
    V.setRightWidthTier('default');
    V.setDockHeightTier('md');

    // 19f. Bidirectional scrub-hover (must NOT move playhead currentIndex)
    V.seek(5);
    V.setHoverIndex(20);
    var dHov = V.getDiagnostics();
    if (dHov.currentIndex !== 5 || dHov.hoverIndex !== 20 || !dHov.webgl3d.lastHoverGhostDrawn) {
        reasons.push('19f_hover_3d_' + dHov.currentIndex + '_' + dHov.hoverIndex + '_' + dHov.webgl3d.lastHoverGhostDrawn);
    }
    V.setViewMode('2d');
    var dHov2d = V.getDiagnostics();
    if (dHov2d.currentIndex !== 5 || !dHov2d.renderer2d.lastHoverGhostDrawn) {
        reasons.push('19f_hover_2d_' + dHov2d.currentIndex + '_' + dHov2d.renderer2d.lastHoverGhostDrawn);
    }
    V.setHoverIndex(null);
    V.setViewMode('3d');

    // 19g. Command palette <dialog> Ctrl+K + focus guard on input + hotkeys
    var dlg = document.getElementById('commandPalette');
    var inp = document.getElementById('cmdPaletteInput');
    if (!dlg || dlg.tagName !== 'DIALOG') reasons.push('19g_not_dialog');
    // Dispatch Ctrl+K when focused inside an input -> must NOT open
    if (inp) {
        inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true, cancelable: true }));
    }
    if (V.getState().commandPaletteOpen) reasons.push('19g_ctrlk_intercepted_input');
    // Dispatch Ctrl+K on window -> must open
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true, cancelable: true }));
    if (!V.getState().commandPaletteOpen) reasons.push('19g_ctrlk_open_fail');
    // Filter query
    if (inp) {
        inp.value = 'okabe';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
    var filteredCnt = document.querySelectorAll('#cmdPaletteList .cmd-palette-item').length;
    if (filteredCnt < 1) reasons.push('19g_filter_empty');
    // Close via Escape
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    if (V.getState().commandPaletteOpen) reasons.push('19g_esc_close_fail');

    // Hotkeys: V (3D/2D), C (cam cycle), F (follow), G (charts), 2 (race lens)
    var vm0 = V.getState().viewMode;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', bubbles: true }));
    var vm1 = V.getState().viewMode;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', bubbles: true }));
    if (vm0 === vm1) reasons.push('19g_key_v');
    var cm0 = V.getState().cameraMode;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', bubbles: true }));
    if (V.getState().cameraMode === cm0) reasons.push('19g_key_c');
    var fl0 = V.getState().followTarget;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', bubbles: true }));
    if (V.getState().followTarget === fl0) reasons.push('19g_key_f');
    V.setFollowTarget(fl0);
    var ch0 = V.getState().showCharts;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', code: 'KeyG', bubbles: true }));
    if (V.getState().showCharts === ch0) reasons.push('19g_key_g');
    V.setChartsVisible(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '2', code: 'Digit2', bubbles: true }));
    if (V.getState().lensMode !== 'race') reasons.push('19g_key_2_' + V.getState().lensMode);

    // 19h. QT Transit Card (Origine -> Destination, duration, Skip Transit)
    var qtLines = [];
    for (var qi = 0; qi < 30; qi++) {
        var inQt = (qi >= 10 && qi < 20);
        var qZone = qi < 10 ? 'Seraphim Station' : (inQt ? 'Quantum Travel' : 'Daymar Outpost');
        qtLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: qi + 1,
            monotonic_ms: qi * 1000,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_Default' },
            location: {
                world_frame: inQt ? 'SOLAR_SYSTEM' : 'PLANET_FIXED',
                solar_system: 'Stanton',
                current_location: qZone,
                world_pos_m: { x: qi * (inQt ? 500000 : 12), y: 1000, z: 200 },
                solar_pos_m: { x: qi * (inQt ? 5000000 : 20), y: 2000, z: 400 }
            },
            movement: { grpc_speed_mps: inQt ? 200000 : 50 },
            look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 75 },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', is_in_qt: inQt },
            source_status: { ocr_ok: true, grpc_connected: true }
        }));
    }
    V.loadJsonlText(qtLines.join('\n'), 'v070_qt_card.jsonl');
    V.seek(14);
    var trOv = document.getElementById('transitOverlay');
    var trRoute = document.getElementById('transitRoute');
    var trDur = document.getElementById('transitDuration');
    var trSkip = document.getElementById('btnTransitSkip');
    if (!trOv || trOv.classList.contains('hidden')) reasons.push('19h_transit_hidden');
    if (!trRoute || trRoute.textContent.indexOf('\u2192') < 0) reasons.push('19h_transit_route_' + (trRoute ? trRoute.textContent : 'null'));
    if (!trDur || !trDur.textContent.trim()) reasons.push('19h_transit_dur');
    if (!trSkip || trSkip.classList.contains('hidden') || !/(skip|passer)/i.test(trSkip.textContent || '')) reasons.push('19h_transit_skip_' + (trSkip ? trSkip.textContent : 'null'));

    // 19i. Inline multi-user editing + Unified Data Pack
    var p2Lines = [];
    for (var pi = 0; pi < 20; pi++) {
        p2Lines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: pi + 1,
            monotonic_ms: pi * 1000,
            identity: { player_name: 'Wingman_B' },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_SquadBattle' },
            location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 100 + pi * 15, y: 200, z: 50 } },
            movement: { grpc_speed_mps: 120 },
            look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 75 },
            source_status: { ocr_ok: true, grpc_connected: true }
        }));
    }
    V.addPlayerDataset(window.ScReplayParser.parseJsonl(p2Lines.join('\n'), 'wingman_b.jsonl'), { select: false });
    var players = V.getPlayers();
    if (players.length < 2) reasons.push('19i_players_' + players.length);
    else {
        var p2Id = players[1].id;
        V.setPlayerTeam(p2Id, 'enemy');
        V.setPlayerTimeOffset(p2Id, 250);
        V.setPlayerVisible(p2Id, false);
        V.setPlayerVisible(p2Id, true);
        var p2After = V.getPlayers()[1];
        if (p2After.team !== 'enemy' || p2After.timeOffsetMs !== 250) reasons.push('19i_inline_edit_' + p2After.team + '_' + p2After.timeOffsetMs);
    }

    var packOk = V.loadUnifiedPackObject({
        meta: { schema: 'apsil_unified_pack/1' },
        ships: [{ id: 'AEGS_Gladius', class_name: 'AEGS_Gladius', name: 'Gladius', size: { lengthM: 20, widthM: 17, heightM: 5.5 }, flight: { maxMps: 1200 }, physics: { maxG: 20 } }],
        models_3d: {}
    }, 'v070-test-pack.json');
    var dpLabel = document.getElementById('dataPackPillLabel');
    if (!packOk || !dpLabel || dpLabel.textContent.indexOf('Loaded') < 0) {
        reasons.push('19i_pack_' + (dpLabel ? dpLabel.textContent : 'null'));
    }
    V.clearUnifiedPack();

    // 19j. Release v0.7.x labels
    var footerTxt = (document.querySelector('.footer-compact-text') || {}).textContent || '';
    var helpTitle = (document.getElementById('helpModalTitle') || {}).textContent || '';
    var legalTxt = (document.querySelector('.legal-modal-box') || {}).textContent || '';
    var v07Rx = /v0\.[78]\.\d+/;
    if (!v07Rx.test(footerTxt) || !v07Rx.test(helpTitle) || !v07Rx.test(legalTxt)) {
        reasons.push('19j_version_mismatch');
    }

    // 19l. 2D mode hides #canvas3dLabels and never shrinks it to 1x1 on chart hover
    var lblC19 = document.getElementById('canvas3dLabels');
    var lblWBefore = lblC19 ? lblC19.width : 0;
    V.setViewMode('2d');
    if (!lblC19 || !lblC19.classList.contains('hidden')) reasons.push('19l_labels_not_hidden_2d');
    V.setHoverIndex(15);
    V.setHoverIndex(25);
    var dHov2d19 = V.getDiagnostics();
    if (!lblC19 || !lblC19.classList.contains('hidden')) reasons.push('19l_labels_reopened_hover');
    if (lblWBefore > 1 && lblC19 && lblC19.width <= 1) reasons.push('19l_labels_shrunk_' + lblC19.width);
    if (!dHov2d19.renderer2d || !dHov2d19.renderer2d.lastHoverGhostDrawn) reasons.push('19l_2d_hover_not_drawn');
    V.setHoverIndex(null);
    V.setViewMode('3d');
    if (lblC19 && lblC19.classList.contains('hidden')) reasons.push('19l_labels_stuck_hidden_3d');

    // 19m. Multi-session re-clustering on appendBatchDatasets (same session joins, other session splits)
    function makeSessDs(pName, shard, startMs, fn) {
        var ls = [];
        for (var k = 0; k < 6; k++) {
            ls.push(JSON.stringify({
                schema_version: '0.4',
                frame_seq: k + 1,
                monotonic_ms: k * 1000,
                timestamp_utc: new Date(startMs + k * 1000).toISOString(),
                identity: { player_name: pName, shard_id: shard },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_SquadBattle' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 100 + k * 10, y: 200, z: 50 } },
                movement: { grpc_speed_mps: 110 },
                look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        return window.ScReplayParser.parseJsonl(ls.join('\n'), fn);
    }
    var baseT = 1766500000000;
    var dsAlphaA = makeSessDs('PilotAlpha', 'shard_A', baseT, 'alpha_a.jsonl');
    var dsBetaA = makeSessDs('PilotBeta', 'shard_A', baseT + 2000, 'beta_a.jsonl');
    var dsGammaB = makeSessDs('PilotGamma', 'shard_B', baseT + 7200000, 'gamma_b.jsonl');
    var dsDeltaB = makeSessDs('PilotDelta', 'shard_B', baseT + 7203000, 'delta_b.jsonl');
    V.loadJsonlText(dsAlphaA.frames.map(function (fr, fi) {
        return JSON.stringify({
            schema_version: '0.4',
            frame_seq: fi + 1,
            monotonic_ms: fi * 1000,
            timestamp_utc: new Date(baseT + fi * 1000).toISOString(),
            identity: { player_name: 'PilotAlpha', shard_id: 'shard_A' },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_SquadBattle' },
            location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 100 + fi * 10, y: 200, z: 50 } },
            movement: { grpc_speed_mps: 110 },
            look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 75 },
            source_status: { ocr_ok: true, grpc_connected: true }
        });
    }).join('\n'), 'alpha_a.jsonl');
    var apRes1 = V.appendBatchDatasets([dsBetaA, dsGammaB], { openModalIfNeeded: true });
    var stAp1 = V.getState();
    var pNamesA = V.getPlayers().map(function (p) { return p.name; }).sort().join(',');
    var sModalEl = document.getElementById('sessionModal');
    if (stAp1.sessionCount !== 2) reasons.push('19m_sess_count_' + stAp1.sessionCount);
    if (V.getPlayers().length !== 2 || pNamesA !== 'PilotAlpha,PilotBeta') reasons.push('19m_sessA_players_' + pNamesA);
    if (!sModalEl || sModalEl.classList.contains('hidden')) reasons.push('19m_modal_not_opened');
    V.closeSessionModal();
    var sessList = V.getSessions();
    var sessB = null;
    for (var sbIdx = 0; sbIdx < sessList.length; sbIdx++) {
        if (sessList[sbIdx].shardId === 'shard_B') { sessB = sessList[sbIdx]; break; }
    }
    if (!sessB) {
        reasons.push('19m_no_sessB');
    } else {
        V.selectSession(sessB.id);
        var pNamesB1 = V.getPlayers().map(function (p) { return p.name; }).join(',');
        if (V.getPlayers().length !== 1 || pNamesB1 !== 'PilotGamma') reasons.push('19m_sessB_before_' + pNamesB1);
        var apRes2 = V.appendBatchDatasets([dsDeltaB], { openModalIfNeeded: false });
        var stAp2 = V.getState();
        var pNamesB2 = V.getPlayers().map(function (p) { return p.name; }).sort().join(',');
        if (stAp2.sessionCount !== 2) reasons.push('19m_sess_count2_' + stAp2.sessionCount);
        if (V.getPlayers().length !== 2 || pNamesB2 !== 'PilotDelta,PilotGamma') reasons.push('19m_sessB_after_' + pNamesB2);
        if (apRes2 && apRes2.createdSessionCount !== 0) reasons.push('19m_unexpected_new_sess_' + apRes2.createdSessionCount);
        var sessALater = V.getSessions().filter(function (s) { return s.shardId === 'shard_A'; })[0];
        if (!sessALater || sessALater.players.length !== 2) reasons.push('19m_sessA_altered');
    }

    // Reset to clean state for responsive viewport checks
    V.setLensMode('auto');
    V.setChartsVisible(true);
    V.setLeftWidthTier('default');
    V.setRightWidthTier('default');
    V.setDockHeightTier('md');

    return {
        ok: reasons.length === 0,
        msg: reasons.join('; '),
        deckCount: deckCount,
        scaleLabel: scaleLbl ? scaleLbl.textContent : '',
        raceTracks: raceTracks.join(','),
        fpsTracks: fpsTracks.join(','),
        filteredCmds: filteredCnt,
        transitRoute: trRoute ? trRoute.textContent : ''
    };
})()
"@
    if (-not $s19Res -or -not $s19Res.ok) {
        $msg19 = if ($s19Res) { $s19Res.msg } else { "null" }
        throw "Suite 19 (V0.7.0) failed: $msg19"
    }

    # 19k. Responsive multi-viewport check (1366x768, 1920x1080, 3440x1440)
    $vpList = @(
        @{ w = 1366; h = 768 },
        @{ w = 1920; h = 1080 },
        @{ w = 3440; h = 1440 }
    )
    $vpSummary = @()
    foreach ($vp in $vpList) {
        Send-CdpCommand -WebSocket $ws -Method "Emulation.setDeviceMetricsOverride" -Params @{
            width = $vp.w
            height = $vp.h
            deviceScaleFactor = 1
            mobile = $false
        } | Out-Null
        Start-Sleep -Milliseconds 120
        $vpRes = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    window.dispatchEvent(new Event('resize'));
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var sw = document.documentElement.scrollWidth;
    var c3 = document.getElementById('canvas3d');
    var r = c3 ? c3.getBoundingClientRect() : { width: 0, height: 0 };
    var wPct = vw > 0 ? (r.width / vw) * 100 : 0;
    var hPct = vh > 0 ? (r.height / vh) * 100 : 0;
    return {
        overflow: sw > vw,
        sw: sw,
        vw: vw,
        wPct: Math.round(wPct * 10) / 10,
        hPct: Math.round(hPct * 10) / 10
    };
})()
"@
        if ($vpRes.overflow -or $vpRes.wPct -lt 45 -or $vpRes.hPct -lt 40) {
            Send-CdpCommand -WebSocket $ws -Method "Emulation.clearDeviceMetricsOverride" -Params @{} | Out-Null
            throw ("Suite 19k responsive failed at " + $vp.w + "x" + $vp.h + ": scrollW=" + $vpRes.sw + "/" + $vpRes.vw + " canvas=" + $vpRes.wPct + "%x" + $vpRes.hPct + "%")
        }
        $vpSummary += ($vp.w.ToString() + "x" + $vp.h.ToString() + ":" + $vpRes.wPct + "%x" + $vpRes.hPct + "%")
    }
    Send-CdpCommand -WebSocket $ws -Method "Emulation.clearDeviceMetricsOverride" -Params @{} | Out-Null

    # 19l. v0.7.1a AC FPS regressions (SOLAR_SYSTEM gaps, O2 0..1 normalization, life labels, debrief stats, speed outlier clamp)
    $s19lRes = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var V = window.ScReplayViewer;
    var P = window.ScReplayParser;
    var errs = [];
    if (P.normalizeOxygenPct(1.0) !== 100) errs.push('ox_1_' + P.normalizeOxygenPct(1.0));
    if (P.normalizeOxygenPct(0.12) !== 12) errs.push('ox_012_' + P.normalizeOxygenPct(0.12));
    var fpsLines = [];
    for (var i = 0; i < 30; i++) {
        var spd = (i === 15) ? 1947.0 : (i % 5 === 0 ? 0.2 : 4.2);
        var locZone = (i < 10) ? '4 mSolarSystem' : ((i < 20) ? 'ARoot' : 'r.POQm');
        fpsLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: i + 1,
            monotonic_ms: i * 1000,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FPSGunGame' },
            location: { world_frame: 'SOLAR_SYSTEM', ship_zone: locZone, solar_pos_m: { x: i * 2.0, y: 0, z: 0 } },
            movement: { grpc_speed_mps: spd },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: 100, heart_rate: 76, gravity: 1.0, pressure: 1.0, oxygen: 1.0 },
            look: { cam_dir: { x: 0, y: 0, z: 30 }, fov_deg: 75 },
            source_status: { ocr_ok: true, grpc_connected: true }
        }));
    }
    V.loadJsonlText(fpsLines.join('\n'), 'v071a_ac_fps.jsonl');
    var ds = P.parseJsonl(fpsLines.join('\n'), 'v071a_ac_fps.jsonl');
    var noPosGaps = (ds.timelineGaps || []).filter(function(g){ return g && g.kind === 'no_pos'; });
    if (noPosGaps.length !== 0) errs.push('no_pos_gaps_' + noPosGaps.length);
    if (ds.frames[0].actorContext.isLowO2 !== false) errs.push('false_low_o2');
    if (ds.maxSpeedMps > 25) errs.push('fps_max_spd_spike_' + ds.maxSpeedMps);
    var lifeLbl = ds.lives && ds.lives[0] ? ds.lives[0].primaryVehicleName : '';
    if (lifeLbl !== 'On Foot') errs.push('dirty_life_label_' + lifeLbl);
    if (typeof V.setSidebarTab === 'function') {
        V.setSidebarTab('debrief');
    } else {
        var tabEl = document.querySelector('[data-sidebar-tab="debrief"], [data-tab="debrief"], #tabBtnDebrief');
        if (tabEl) tabEl.click();
    }
    var dbEl = document.getElementById('debriefContent');
    var dbTxt = dbEl ? (dbEl.textContent || '') : '';
    if (dbTxt.indexOf('Distance parcourue') < 0) errs.push('missing_fps_debrief');
    if (dbTxt.indexOf('58 m') < 0) errs.push('bad_dist_' + dbTxt.slice(0, 120));
    if (dbTxt.indexOf('CamDir OK') < 0 || dbTxt.indexOf('100%') < 0) errs.push('camdir_not_100');
    return { ok: errs.length === 0, errs: errs, maxSpd: ds.maxSpeedMps, lifeLbl: lifeLbl, gaps: noPosGaps.length };
})()
"@
    if (-not $s19lRes.ok) {
        throw ("Suite 19l (v0.7.1a AC FPS regressions) failed: " + ($s19lRes.errs -join ', '))
    }

    # 19m. v0.7.1b OCR-only PILOT debounce, isolated {0,0,0} CamDir rejection, dropped minus mod-360, adaptive yaw fit
    $s19mRes = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var P = window.ScReplayParser;
    var errs = [];
    // 1) OCR-only flight with transient 0 m/s duplicate drops stays PILOT (0 flips after entering PILOT)
    var lines = [];
    for (var i = 0; i < 45; i++) {
        var isDupDrop = (i >= 10 && i <= 14) || (i === 25) || (i === 30);
        var x = isDupDrop ? 100.0 : (i * 2.5);
        var y = i * 1.0 + Math.sin(i * 0.35) * 25.0;
        var cd = (i === 20) ? { x: 0, y: 0, z: 0 } : (i === 28 ? { x: 52, y: 4, z: 11 } : { x: -52, y: 4, z: 11 });
        if (i >= 35 && i < 40) cd = { x: 179, y: 2, z: 0 };
        if (i >= 40) cd = { x: -179, y: 2, z: 0 };
        var sz = (i === 26) ? null : 'ANVL_Hornet_F7A_Mk2_200000141045';
        lines.push(JSON.stringify({
            schema_version: '0.1',
            frame_seq: i + 1,
            monotonic_ms: i * 100,
            location: {
                world_frame: 'PLANET_FIXED',
                planet: 'OOC_Stanton_4b_Clio',
                ship_zone: sz,
                world_pos_m: { x: x, y: y, z: -1000.0 + i * 0.5 },
                solar_pos_m: {
                    x: 100000 + (Math.cos(0.18) * x - Math.sin(0.18) * y),
                    y: 200000 + (Math.sin(0.18) * x + Math.cos(0.18) * y),
                    z: -1000.0 + i * 0.5 + (i % 3 === 0 ? 12.0 : 0.0)
                }
            },
            movement: { ocr_speed_mps: isDupDrop ? 0.0 : 45.0 },
            look: { cam_dir: cd, fov_deg: 80 },
            source_status: { ocr_ok: true, grpc_connected: false }
        }));
    }
    var ds = P.parseJsonl(lines.join('\n'), 'v071b_ocr_only.jsonl');
    var pilotStarted = false;
    var flips = 0;
    for (var j = 1; j < ds.frames.length; j++) {
        var mPrev = ds.frames[j - 1].actorContext.mode;
        var mCur = ds.frames[j].actorContext.mode;
        if (mCur === 'PILOT') pilotStarted = true;
        if (pilotStarted && mPrev !== mCur) flips++;
    }
    if (!pilotStarted || flips !== 0) errs.push('pilot_flips_' + flips + '_started_' + pilotStarted);
    // 2) Isolated {0,0,0} spike rejected & interpolated
    var st20 = ds.frames[20].cleanLook ? ds.frames[20].cleanLook.status : 'none';
    if (st20 === 'valid' || !ds.frames[20].cleanLook || Math.abs(ds.frames[20].cleanLook.cam_dir.x) < 20) errs.push('zero_spike_not_rejected_' + st20);
    // 3) Dropped minus at i=28 repaired to negative X
    var x28 = ds.frames[28].cleanLook && ds.frames[28].cleanLook.cam_dir ? ds.frames[28].cleanLook.cam_dir.x : 0;
    if (x28 > -20) errs.push('dropped_minus_not_repaired_' + x28);
    // 4) Adaptive dz fallback allows planetCamYawFit to succeed under >5 m solar lag
    if (!ds.planetCamYawFit || !ds.planetCamYawFit.valid) errs.push('yaw_fit_invalid');
    return { ok: errs.length === 0, errs: errs, flips: flips, x28: x28, yawValid: ds.planetCamYawFit && ds.planetCamYawFit.valid };
})()
"@
    if (-not $s19mRes.ok) {
        throw ("Suite 19m (v0.7.1b OCR-only fixes) failed: " + ($s19mRes.errs -join ', '))
    }

    Write-Host ("[PASS] Suite 19 (V0.7.0) passed (5 lenses, Deck Slicer=" + $s19Res.deckCount + " decks + 2A/2B, Gizmo+Scale='" + $s19Res.scaleLabel + "', tracks race=[" + $s19Res.raceTracks + "] fps=[" + $s19Res.fpsTracks + "], A-B zoom+Okabe-Ito, Ctrl+K filtered=" + $s19Res.filteredCmds + ", QT='" + $s19Res.transitRoute + "', inline roster+pack, v0.7.0, v0.7.1a AC FPS OK, v0.7.1b OCR-only OK, responsive=[" + ($vpSummary -join ', ') + "]).")
    } # end Suite 19
