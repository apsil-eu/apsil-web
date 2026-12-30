    # ------------------------------------------------------------------
    # Suite 25 (Wave 2): Local Video Sync (micro-WebM, Split/PiP/Focus 16:9,
    # Single Video Slot multi-POV, POV pinning, Eco Mode, ObjectURL revoke,
    # responsive 1366/1920/3440), Loop [A-B], Interval Bookmarks, Double Export,
    # 1-gesture folder reopen, Telestrator V1/V2 & XSS safety
    # ------------------------------------------------------------------
    if (Test-RunSuite @("25")) {
    Write-Host "[Verify] Running Suite 25 (Wave 2 Studio: Local Video Sync, Loop [A-B], Interval Bookmarks, Telestrator V1/V2, Folder Reopen & XSS)..."
    $s25Res = Invoke-Js -WebSocket $ws -Expression @"
(async function () {
    var reasons = [];
    var V = window.ScReplayViewer;
    if (!V || typeof V.attachVideoFileToTrack !== 'function' || typeof V.setTelestratorActive !== 'function') {
        return { ok: false, msg: 'missing_wave2_apis' };
    }

    // 25a. CSP meta verification: connect-src 'none' intact + media-src 'self' blob: present
    var metaCsp = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
    var cspTxt = metaCsp ? String(metaCsp.getAttribute('content') || '') : '';
    if (cspTxt.indexOf("connect-src 'none'") < 0) reasons.push('25a_missing_connect_none');
    if (cspTxt.indexOf("media-src 'self' blob:") < 0) reasons.push('25a_missing_media_src');

    // 25b. Generate offline synthetic micro-WebM (< 5 KB) via canvas captureStream + MediaRecorder
    async function buildMicroWebmFile(filename, lastModMs) {
        var c = document.createElement('canvas');
        c.width = 64;
        c.height = 36;
        var g = c.getContext('2d');
        g.fillStyle = '#0B1220';
        g.fillRect(0, 0, 64, 36);
        g.fillStyle = '#F59E0B';
        g.fillRect(8, 8, 48, 20);
        if (typeof MediaRecorder === 'function' && typeof c.captureStream === 'function') {
            try {
                var stream = c.captureStream(10);
                var rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm' });
                var chunks = [];
                rec.ondataavailable = function (ev) { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
                var blob = await new Promise(function (resolve) {
                    rec.onstop = function () {
                        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (_e) {}
                        resolve(new Blob(chunks, { type: 'video/webm' }));
                    };
                    rec.start();
                    setTimeout(function () {
                        g.fillStyle = '#3EC8D6';
                        g.fillRect(16, 12, 32, 12);
                        try { rec.stop(); } catch (_e) { resolve(new Blob(chunks, { type: 'video/webm' })); }
                    }, 180);
                });
                if (blob && blob.size > 64) {
                    return new File([blob], filename, { type: 'video/webm', lastModified: lastModMs || Date.now() });
                }
            } catch (_e) {}
        }
        // Minimal EBML WebM header fallback if MediaRecorder unavailable
        var fallbackBytes = new Uint8Array([0x1A, 0x45, 0xDF, 0xA3, 0x9F, 0x42, 0x86, 0x81, 0x01, 0x42, 0xF7, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6D]);
        return new File([fallbackBytes], filename, { type: 'video/webm', lastModified: lastModMs || Date.now() });
    }

    function makePilotJsonl(name, baseEpochMs, xOff) {
        var lines = [];
        for (var i = 0; i < 40; i++) {
            var ts = new Date(baseEpochMs + i * 500).toISOString();
            lines.push(JSON.stringify({
                schema_version: '0.4',
                frame_seq: i + 1,
                monotonic_ms: i * 500,
                timestamp_utc: ts,
                identity: { player_name: name },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_SquadronBattle' },
                location: { world_frame: 'PLANET_FIXED', planet: 'Stanton2b', world_pos_m: { x: xOff + i * 8, y: Math.sin(i * 0.2) * 20, z: 120 } },
                movement: { grpc_speed_mps: 160 + i, g_current: 2.1 },
                vehicle: { name: 'Gladius', class_name: 'AEGS_Gladius', health: 1.0, shield_level: 0.92 },
                combat: { ann_hit: i === 12 ? 'MIN' : null },
                look: { cam_dir: { x: 0, y: 0, z: 10 }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        return lines.join('\n');
    }

    // 25c. Load 2 players (Alpha & Bravo)
    var baseDate = new Date(2026, 11, 27, 14, 32, 5, 0);
    var baseMs = baseDate.getTime();
    var alphaJsonl = makePilotJsonl('Alpha', baseMs, 0);
    var bravoJsonl = makePilotJsonl('Bravo', baseMs, 60);
    V.loadJsonlText(alphaJsonl, 'alpha_w2.jsonl');
    var bravoDs = window.ScReplayParser.parseJsonl(bravoJsonl, 'bravo_w2.jsonl');
    bravoDs.__rawText = bravoJsonl;
    V.addPlayerDataset(bravoDs, { name: 'Bravo', team: 'enemy', select: false, rawText: bravoJsonl });
    var players = V.getPlayers();
    if (!players || players.length !== 2) {
        return { ok: false, msg: '25c_player_count=' + (players ? players.length : 0) };
    }
    var alphaId = players[0].id;
    var bravoId = players[1].id;

    // 25d. Attach micro-WebM with OBS timestamp filename (2026-12-27 14-32-00.webm -> ~+5000ms auto pre-sync)
    var webmFile = await buildMicroWebmFile('2026-12-27 14-32-00.webm', baseMs + 15000);
    var clip = V.attachVideoFileToTrack(webmFile, alphaId);
    await new Promise(function (r) { setTimeout(r, 120); });
    var vd0 = V.getVideoDiagnostics();
    if (!clip || !vd0 || !vd0.active || vd0.displayedPlayerId !== alphaId) {
        reasons.push('25d_attach_failed=' + JSON.stringify(vd0));
    }
    if (!vd0.activeClip || vd0.activeClip.syncLevel !== 2 || Math.abs(vd0.activeClip.offsetMs - 5000) > 500) {
        reasons.push('25d_obs_presync_mismatch=' + JSON.stringify(vd0 && vd0.activeClip));
    }

    // Layouts (split -> pip corners/sizes -> fit/focus169) & 1-click Mute & HUD projection
    V.setExperienceMode('debrief');
    var vdDeb = V.getVideoDiagnostics();
    if (!vdDeb.hudOverlay) reasons.push('25d_debrief_hud_default_off');
    var sidebarEl = document.getElementById('eventSidebar');
    if (!sidebarEl || sidebarEl.classList.contains('panel-hidden')) reasons.push('25d_debrief_sidebar_hidden');

    V.setVideoLayout('pip');
    V.setVideoPipCorner('tl');
    V.setVideoPipSize('md');
    V.setVideoCropMode('focus169');
    V.setVideoMuted(true);
    var stageEl = document.getElementById('viewportStage');
    if (!stageEl || stageEl.getAttribute('data-video-layout') !== 'pip' || stageEl.getAttribute('data-video-pip-corner') !== 'tl' || stageEl.getAttribute('data-video-pip-size') !== 'md' || stageEl.getAttribute('data-video-crop') !== 'focus169') {
        reasons.push('25d_pip_attrs_fail');
    }
    if (!V.getVideoDiagnostics().muted) reasons.push('25d_mute_fail');
    V.setVideoLayout('split');

    // 25e. Single Video Slot multi-POV + POV pinning
    V.selectPlayer(bravoId);
    var vdBravo = V.getVideoDiagnostics();
    if (vdBravo.active !== false || vdBravo.videoPaused !== true) {
        reasons.push('25e_single_slot_not_paused=' + JSON.stringify(vdBravo));
    }
    V.selectPlayer(alphaId);
    V.toggleVideoPin(alphaId);
    V.selectPlayer(bravoId);
    var vdPinned = V.getVideoDiagnostics();
    if (!vdPinned.active || vdPinned.displayedPlayerId !== alphaId || vdPinned.pinnedPlayerId !== alphaId) {
        reasons.push('25e_pin_failed=' + JSON.stringify(vdPinned));
    }
    V.toggleVideoPin(alphaId); // unpin
    V.selectPlayer(alphaId);

    // 25f. Mode Eco (DPR 1.0 + Scrub Snap)
    V.setVideoEcoMode(true);
    var dEco = V.getDiagnostics();
    if (!dEco.video.ecoMode || dEco.renderer2d.dprCap !== 1 || stageEl.getAttribute('data-video-eco') !== '1') {
        reasons.push('25f_eco_failed=' + JSON.stringify({ eco: dEco.video.ecoMode, dpr2d: dEco.renderer2d.dprCap }));
    }
    V.setVideoEcoMode(false);

    // 25g. Loop [A-B] hotkey L + Telestrator V1 (draw, undo, survive [A-B], auto-clear on 3D camera orbit)
    V.setViewMode('3d');
    V.setLoopRange(null, null, false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', code: 'KeyL', bubbles: true }));
    if (!V.getState().loopEnabled) reasons.push('25g_key_l_loop_fail');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', code: 'KeyD', bubbles: true }));
    if (!V.getTelestratorState().active) reasons.push('25g_key_d_chalk_fail');
    V.addStrokeV1({ tool: 'free', color: '#F59E0B', pts: [[0.1, 0.1], [0.4, 0.4]] });
    V.addStrokeV1({ tool: 'arrow', color: '#56B4E9', x1: 0.2, y1: 0.2, x2: 0.6, y2: 0.5 });
    V.addStrokeV1({ tool: 'circle', color: '#D55E00', x1: 0.5, y1: 0.5, x2: 0.6, y2: 0.5 });
    if (V.getTelestratorState().v1Count !== 3) reasons.push('25g_v1_count=' + V.getTelestratorState().v1Count);
    V.undoTelestrator();
    if (V.getTelestratorState().v1Count !== 2) reasons.push('25g_v1_undo_fail');
    // Survives A-B seek/loop
    V.seek(10);
    V.seek(20);
    if (V.getTelestratorState().v1Count !== 2) reasons.push('25g_v1_lost_on_seek');
    // Clears automatically on 3D camera orbit
    V.rotateCameraYawStep(45);
    if (V.getTelestratorState().v1Count !== 0) reasons.push('25g_v1_not_cleared_on_orbit=' + V.getTelestratorState().v1Count);

    // 25h. Interval Bookmark [A-B] with povPlayerId + Telestrator V2 (2D XY world-anchored) + XSS safety
    window.__xssW2 = 0;
    V.setLoopRange(5, 18, true);
    var bmW2 = V.addBookmark('Merge Coaching', 5, {
        endFrameIndex: 18,
        povPlayerId: alphaId,
        note: '<img src=x onerror="window.__xssW2=1">Keep nose on target'
    });
    V.setTelestratorMode('v2');
    if (V.getState().viewMode !== '2d' || V.getState().plane2d !== 'xy') {
        reasons.push('25h_v2_did_not_switch_2d_xy=' + V.getState().viewMode + '/' + V.getState().plane2d);
    }
    V.addAnnotation2d({ type: 'arrow', color: '#F59E0B', x: 10, y: 5, x2: 40, y2: 15 }, bmW2.id);
    V.addAnnotation2d({ type: 'circle', color: '#56B4E9', x: 25, y: 10, r: 12 }, bmW2.id);
    V.addAnnotation2d({ type: 'note', color: '#D55E00', x: 30, y: 12, text: '<script>window.__xssW2=1</script>Apex' }, bmW2.id);
    var dV2 = V.getDiagnostics();
    if (!dV2.renderer2d || dV2.renderer2d.lastAnnotations2dCount !== 3) {
        reasons.push('25h_v2_render_count=' + (dV2.renderer2d ? dV2.renderer2d.lastAnnotations2dCount : -1));
    }
    var debEl = document.getElementById('debriefContent');
    var debHtml = debEl ? debEl.innerHTML : '';
    var badTags = debEl ? debEl.querySelectorAll('img, script, [onerror], [onclick]').length : 0;
    if (badTags > 0 || debHtml.indexOf('<img') >= 0 || debHtml.indexOf('<script') >= 0 || window.__xssW2 !== 0) {
        reasons.push('25h_xss_leak');
    }
    // Activate bookmark from Bravo -> must restore POV Alpha + [5, 18] loop
    V.selectPlayer(bravoId);
    V.setLoopRange(null, null, false);
    V.activateBookmark(bmW2.id);
    if (V.getState().activePlayerId !== alphaId || V.getState().loopA !== 5 || V.getState().loopB !== 18 || !V.getState().loopEnabled) {
        reasons.push('25h_activate_bm_fail=' + JSON.stringify({ pov: V.getState().activePlayerId, a: V.getState().loopA, b: V.getState().loopB, en: V.getState().loopEnabled }));
    }

    // 25i. Double Export: Lightweight Folder Project (embedData: false) vs Standalone Pack (embedData: true, never video binary)
    V.setVideoOffsetMs(1250, { markSynced: true });
    var lightJsonStr = await V.exportSessionPack({ embedData: false, download: false });
    var lightObj = JSON.parse(lightJsonStr);
    if (lightObj.players[0].embeddedDeflateB64) reasons.push('25i_light_has_embedded');
    if (!Array.isArray(lightObj.players[0].videoClips) || lightObj.players[0].videoClips.length !== 1) {
        reasons.push('25i_light_missing_videoclips');
    } else {
        var vc = lightObj.players[0].videoClips[0];
        if (vc.offsetMs !== 1250 || /[\\/:]/.test(vc.filename)) {
            reasons.push('25i_videoclip_meta_invalid=' + JSON.stringify(vc));
        }
    }
    if (!lightObj.bookmarks || !lightObj.bookmarks[0] || lightObj.bookmarks[0].endFrameIndex !== 18 || lightObj.bookmarks[0].povPlayerId !== alphaId || !Array.isArray(lightObj.bookmarks[0].annotations_2d) || lightObj.bookmarks[0].annotations_2d.length !== 3) {
        reasons.push('25i_light_bm_invalid=' + JSON.stringify(lightObj.bookmarks));
    }

    var standaloneJsonStr = await V.exportSessionPack({ embedData: true, download: false });
    var standaloneObj = JSON.parse(standaloneJsonStr);
    if (!standaloneObj.players[0].embeddedDeflateB64) reasons.push('25i_standalone_missing_embedded_log');
    if (standaloneJsonStr.indexOf('objectUrl') >= 0 || standaloneJsonStr.indexOf('blob:') >= 0) {
        reasons.push('25i_standalone_leaked_blob_url');
    }

    // 25j. Detach video -> URL.revokeObjectURL called
    var revBefore = V.getVideoDiagnostics().revokedObjectUrlsCount;
    V.detachVideoFromTrack(alphaId);
    var revAfter = V.getVideoDiagnostics().revokedObjectUrlsCount;
    if (revAfter <= revBefore) reasons.push('25j_revoke_not_called=' + revBefore + '->' + revAfter);

    // 25k. Missing video tolerance (non-blocking) + 1-gesture Folder Reopen (Level 1 manifest sync!)
    await V.importSessionPackJson(lightJsonStr, 'project.apsil-session.json');
    var vdMiss = V.getVideoDiagnostics();
    var missBanner = document.getElementById('missingVideoBanner');
    if (vdMiss.missingCount < 1 || !missBanner || missBanner.classList.contains('hidden')) {
        reasons.push('25k_missing_video_banner_fail=' + JSON.stringify(vdMiss));
    }

    var folderFiles = [
        new File([alphaJsonl], 'alpha_w2.jsonl', { type: 'application/json' }),
        new File([bravoJsonl], 'bravo_w2.jsonl', { type: 'application/json' }),
        new File([lightJsonStr], 'project.apsil-session.json', { type: 'application/json' }),
        webmFile
    ];
    await V.loadMultipleFiles(folderFiles, false);
    var vdReopen = V.getVideoDiagnostics();
    if (!vdReopen.active || !vdReopen.activeClip || vdReopen.activeClip.syncLevel !== 1 || vdReopen.activeClip.syncStatus !== 'synced' || vdReopen.activeClip.offsetMs !== 1250 || vdReopen.missingCount !== 0) {
        reasons.push('25k_folder_reopen_level1_fail=' + JSON.stringify(vdReopen));
    }
    var reopenBms = V.getBookmarks();
    if (!reopenBms || !reopenBms.length || !Array.isArray(reopenBms[0].annotations_2d) || reopenBms[0].annotations_2d.length !== 3) {
        reasons.push('25k_folder_reopen_v2_fail=' + JSON.stringify(reopenBms));
    }

    // 25l (checked in PS below) - 25m..25p: local_utc clock immunity, Replay Buffer / ShadowPlay / MP4 mvhd,
    // presynced manifest status, and CamDir <-> optical flow Auto-Sync E2E + false-positive rejection.
    var extraReasons = [];

    // 25m. Clock immunity: grpc_game_time (+15s) and backend clock_offset (+9s) must NOT corrupt OBS local_utc offset!
    var baseDriftMs = baseMs;
    var driftLines = [];
    for (var di = 0; di < 24; di++) {
        var dUtc = new Date(baseDriftMs + di * 500).toISOString();
        driftLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: di + 1,
            monotonic_ms: di * 500,
            timestamp_utc: dUtc,
            grpc_game_time_unix_ms: baseDriftMs + 15000 + di * 500,
            identity: { player_name: 'DriftTest' },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_SquadronBattle' },
            location: { world_frame: 'PLANET_FIXED', planet: 'Stanton2b', world_pos_m: { x: di * 8, y: 0, z: 120 } },
            movement: { grpc_speed_mps: 120 },
            look: { cam_dir: { x: 0, y: 0, z: di * 2 }, fov_deg: 75 },
            source_status: { ocr_ok: true, grpc_connected: true, clock_offset_ms: 9000, clock_sync_source: 'backend' }
        }));
    }
    V.loadJsonlText(driftLines.join('\n'), 'drift_clock.jsonl');
    var driftPl = V.getPlayers()[0];
    var driftClip = V.attachVideoFileToTrack(webmFile, driftPl.id);
    if (!driftClip || Math.abs(driftClip.offsetMs - 5000) > 500) {
        extraReasons.push('25m_clock_leak_offset=' + (driftClip ? driftClip.offsetMs : 'null'));
    }
    V.detachAllVideos();

    // 25n. Filename parsers (OBS Replay Buffer, ShadowPlay DVR) + MP4 moov/mvhd v0 reader
    var VAS = window.__ApsilVideoAutoSync;
    if (!VAS) {
        extraReasons.push('25n_missing_autosync_module');
    } else {
        var pRb = VAS.parseVideoFilenameTimestamp('Replay 2026-12-27 14-33-00.mp4');
        if (!pRb || !pRb.isEndTime || pRb.kind !== 'obs_replay_buffer') extraReasons.push('25n_rb_parse_fail');
        var pDvr = VAS.parseVideoFilenameTimestamp('Star Citizen 2026.12.27 - 14.33.00.05.DVR.mp4');
        if (!pDvr || !pDvr.isEndTime || pDvr.kind !== 'shadowplay_dvr') extraReasons.push('25n_dvr_parse_fail');
        var pSp = VAS.parseVideoFilenameTimestamp('Star Citizen 2026.12.27 - 14.33.00.05.mp4');
        if (!pSp || pSp.isEndTime || !pSp.ambiguousEnd) extraReasons.push('25n_sp_parse_fail');

        // Build minimal MP4 (ftyp + moov/mvhd v0, 42.5s duration, 2026-12-27T14:32:00Z creation)
        var mp4Bytes = new Uint8Array(24 + 8 + 8 + 108);
        var mp4Dv = new DataView(mp4Bytes.buffer);
        mp4Dv.setUint32(0, 24, false);
        mp4Bytes.set([0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6F, 0x6D], 4); // ftypisom
        mp4Dv.setUint32(24, 8 + 116, false);
        mp4Bytes.set([0x6D, 0x6F, 0x6F, 0x76], 28); // moov
        mp4Dv.setUint32(32, 116, false);
        mp4Bytes.set([0x6D, 0x76, 0x68, 0x64], 36); // mvhd
        var expectedCreateMs = Date.UTC(2026, 11, 27, 14, 32, 0);
        var mp4CreateSec = Math.floor(expectedCreateMs / 1000) + 2082844800;
        mp4Bytes[40] = 0; // version 0
        mp4Dv.setUint32(44, mp4CreateSec, false);
        mp4Dv.setUint32(48, mp4CreateSec, false);
        mp4Dv.setUint32(52, 1000, false);  // timescale
        mp4Dv.setUint32(56, 42500, false); // duration 42.5s
        var mp4File = new File([mp4Bytes], 'renamed_clip.mp4', { type: 'video/mp4' });
        var cMeta = await VAS.readVideoContainerMeta(mp4File);
        if (!cMeta || Math.abs((cMeta.durationSec || 0) - 42.5) > 0.01 || Math.abs((cMeta.creationTimeUtcMs || 0) - expectedCreateMs) > 1000) {
            extraReasons.push('25n_mvhd_fail=' + JSON.stringify(cMeta));
        }
    }

    // 25o. Manifest syncStatus="presynced" opens sync bar as Level 2
    var presyncManifest = JSON.stringify({
        schema: 'apsil_session/1',
        exportedAtUtc: '2026-12-27T15:00:00Z',
        viewerVersion: 'test',
        sessionName: 'Presync Check',
        activePlayerId: 'p1',
        players: [{
            id: 'p1', name: 'DriftTest', filename: 'drift_clock.jsonl', team: 'ally', visible: true, timeOffsetMs: 0,
            videoClips: [{ id: 'vc_pre', filename: '2026-12-27 14-32-00.webm', sizeBytes: webmFile.size, durationSec: null, offsetMs: 5000, syncStatus: 'presynced', matchSource: 'obs_filename', cropMode: 'fit' }]
        }]
    });
    await V.loadMultipleFiles([
        new File([driftLines.join('\n')], 'drift_clock.jsonl', { type: 'application/json' }),
        new File([presyncManifest], 'presync.apsil-session.json', { type: 'application/json' }),
        webmFile
    ], false);
    var vdPre = V.getVideoDiagnostics();
    if (!vdPre.active || !vdPre.activeClip || vdPre.activeClip.syncLevel !== 2 || vdPre.activeClip.syncStatus !== 'presynced' || !vdPre.syncBarOpen) {
        extraReasons.push('25o_presync_manifest_fail=' + JSON.stringify(vdPre));
    }
    V.detachAllVideos();

    // 25o2. Legacy Agent manifest (no syncStatus, durationSec=null, sourceRatio=null) opens as Level 2 presynced + FR Sync wording check
    var legacyManifest = JSON.stringify({
        schema: 'apsil_session/1',
        exportedAtUtc: '2026-12-27T23:30:37Z',
        viewerVersion: '0.7.16',
        sessionName: 'Legacy Presync',
        activePlayerId: 'p1',
        players: [{
            id: 'p1', name: 'DriftTest', filename: 'drift_clock.jsonl', team: 'ally', visible: true, timeOffsetMs: 0,
            videoClips: [{ id: 'vc_leg', filename: '2026-12-27 14-32-00.webm', sizeBytes: webmFile.size, durationSec: null, offsetMs: 2145, sourceRatio: null, cropMode: 'fit' }]
        }]
    });
    var prevLangO2 = V.getState().language || 'en';
    V.setLanguage('fr');
    await V.loadMultipleFiles([
        new File([driftLines.join('\n')], 'drift_clock.jsonl', { type: 'application/json' }),
        new File([legacyManifest], 'legacy.apsil-session.json', { type: 'application/json' }),
        webmFile
    ], false);
    var vdLeg = V.getVideoDiagnostics();
    if (!vdLeg.active || !vdLeg.activeClip || vdLeg.activeClip.syncLevel !== 2 || vdLeg.activeClip.syncStatus !== 'presynced' || !vdLeg.syncBarOpen) {
        extraReasons.push('25o2_legacy_manifest_fail=' + JSON.stringify(vdLeg));
    }
    var syncToggleTxt = (document.getElementById('btnVideoSyncToggle') || {}).textContent || '';
    var syncBadgeTxt = (document.getElementById('videoSyncBadge') || {}).textContent || '';
    if (/calage|cal\u00e9|caler/i.test(syncToggleTxt) || /calage|cal\u00e9|caler/i.test(syncBadgeTxt)) {
        extraReasons.push('25o2_fr_calage_left=' + syncToggleTxt + '|' + syncBadgeTxt);
    }
    if (!/sync/i.test(syncToggleTxt) || !/pr\u00e9-sync/i.test(syncBadgeTxt)) {
        extraReasons.push('25o2_fr_sync_missing=' + syncToggleTxt + '|' + syncBadgeTxt);
    }
    V.setLanguage(prevLangO2);
    V.detachAllVideos();

    // 25o3. Reject partial-border overlap (< 75% of anchor window) in correlateFlowWithTelemetry
    if (VAS) {
        var bSamples = [];
        for (var bi = 0; bi < 100; bi++) {
            var bt = bi * 0.1;
            bSamples.push({ tSec: bt, vx: Math.sin(bt * 1.9) * 1.2 + (bi % 7 === 0 ? 0.8 : -0.2), vy: Math.cos(bt * 1.3) * 0.8 });
        }
        var bTel = { samples: bSamples, durationSec: 9.9 };
        var bWin = { startSec: 0, endSec: 9.0 };
        var bVidShort = bSamples.filter(function (s) { return s.tSec <= 2.0; }).map(function (s) { return { tSec: s.tSec + 1.0, vx: s.vx, vy: s.vy }; });
        var bRes = VAS.correlateFlowWithTelemetry(bTel, bWin, bVidShort, -2.0, 4.0, 0.10, { fine: false });
        if (bRes.found) {
            extraReasons.push('25o3_partial_overlap_not_rejected=' + JSON.stringify(bRes));
        }
    }

    // 25p. Auto-Sync E2E on animated micro-WebM (known +1200ms shift) + black/static rejection & Option A expand button
    var autoSyncFoundInfo = null;
    if (VAS && typeof MediaRecorder === 'function') {
        // Non-periodic multi-axis camera maneuver (45 frames = 4.5s) for sharp, unambiguous NCC peak
        var asBase = new Date(2026, 11, 27, 16, 0, 0, 0).getTime();
        var asLines = [];
        var yawCur = 0, pitchCur = 0;
        var yawRates = [0,0,0,0,0, 42,42,42,42,42,42, 0,0,0,0, -18,-18,-18, 0,0,0,0,0,0, 12,12, 0,0,0, -48,-48,-48,-48,-48, 0,0,0,0,0, 26,26,26, 0,0,0];
        var pitchRates = [0,0,0, 32,32,32, 0,0,0,0,0,0, -36,-36,-36,-36, 0,0,0, 15,15,15,15, 0,0, -24,-24, 0,0,0,0, 38,38,38, 0,0,0, -14,-14, -14, 0,0,0,0,0];
        for (var ai = 0; ai < 45; ai++) {
            var tS = ai * 0.1;
            yawCur += (yawRates[ai] || 0) * 0.1;
            pitchCur += (pitchRates[ai] || 0) * 0.1;
            asLines.push(JSON.stringify({
                schema_version: '0.4',
                frame_seq: ai + 1,
                monotonic_ms: Math.round(tS * 1000),
                timestamp_utc: new Date(asBase + Math.round(tS * 1000)).toISOString(),
                identity: { player_name: 'SyncPilot' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_SquadronBattle' },
                location: { world_frame: 'PLANET_FIXED', planet: 'Stanton2b', world_pos_m: { x: ai * 5, y: 0, z: 120 } },
                movement: { grpc_speed_mps: 110 },
                look: { cam_dir: { x: pitchCur, y: 0, z: yawCur }, fov_deg: 75 },
                source_status: { ocr_ok: true, grpc_connected: true }
            }));
        }
        var asJsonl = asLines.join('\n');
        V.loadJsonlText(asJsonl, 'autosync_test.jsonl');
        var asTrack = V.getPlayers()[0];
        var asDs = window.ScReplayParser.parseJsonl(asJsonl, 'autosync_test.jsonl');
        var telSeries = VAS.extractTelemetryAngularSeries(asDs.frames, 'ang3');

        function sampleTelVel(tSec) {
            var ss = telSeries.samples;
            if (!ss.length || tSec < 0 || tSec > 4.4) return { vx: 0, vy: 0 };
            for (var si = 0; si < ss.length - 1; si++) {
                if (tSec >= ss[si].tSec && tSec <= ss[si + 1].tSec) {
                    var a = (tSec - ss[si].tSec) / Math.max(1e-5, ss[si + 1].tSec - ss[si].tSec);
                    return { vx: ss[si].vx + (ss[si + 1].vx - ss[si].vx) * a, vy: ss[si].vy + (ss[si + 1].vy - ss[si].vy) * a };
                }
            }
            return { vx: 0, vy: 0 };
        }

        // Build high-contrast tileable texture (160x90)
        var texC = document.createElement('canvas');
        texC.width = 160; texC.height = 90;
        var tg = texC.getContext('2d');
        var cols = ['#0F172A', '#F59E0B', '#38BDF8', '#E2E8F0', '#1E293B', '#D97706'];
        for (var ty = 0; ty < 90; ty += 9) {
            for (var tx = 0; tx < 160; tx += 10) {
                var hash = ((tx * 31 + ty * 17) ^ (tx * 7 + ty * 53)) >>> 0;
                tg.fillStyle = cols[hash % cols.length];
                tg.fillRect(tx, ty, 10, 9);
            }
        }

        var animC = document.createElement('canvas');
        animC.width = 160; animC.height = 90;
        var ag = animC.getContext('2d');
        var shiftMsTrue = 1200;
        var streamA = animC.captureStream(25);
        var mimeA = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
        var recA = new MediaRecorder(streamA, { mimeType: mimeA, videoBitsPerSecond: 600000 });
        var chunksA = [];
        recA.ondataavailable = function (ev) { if (ev.data && ev.data.size > 0) chunksA.push(ev.data); };
        var animBlob = await new Promise(function (resolve) {
            var ox = 0, oy = 0, prevT = performance.now(), startT = prevT;
            recA.onstop = function () {
                try { streamA.getTracks().forEach(function (tr) { tr.stop(); }); } catch (_e) {}
                resolve(new Blob(chunksA, { type: 'video/webm' }));
            };
            recA.start();
            function drawStep() {
                var now = performance.now();
                var tVid = (now - startT) / 1000.0;
                var dt = Math.min(0.1, (now - prevT) / 1000.0);
                prevT = now;
                var vel = sampleTelVel(tVid - (shiftMsTrue / 1000.0));
                ox = (ox + vel.vx * dt * (160 * 0.64) + 16000) % 160;
                oy = (oy + vel.vy * dt * (90 * 0.56) + 9000) % 90;
                var ix = Math.floor(ox), iy = Math.floor(oy);
                ag.drawImage(texC, ix - 160, iy - 90);
                ag.drawImage(texC, ix, iy - 90);
                ag.drawImage(texC, ix - 160, iy);
                ag.drawImage(texC, ix, iy);
                if (tVid < 6.0) setTimeout(drawStep, 33);
                else { try { recA.stop(); } catch (_e) { resolve(new Blob(chunksA, { type: 'video/webm' })); } }
            }
            drawStep();
        });

        var animFile = new File([animBlob], 'clip_renamed.webm', { type: 'video/webm', lastModified: asBase - 8 * 3600 * 1000 });
        V.attachVideoFileToTrack(animFile, asTrack.id, { offsetMs: 0 });
        var asRes = await V.autoSyncVideo({ radiusSec: 30 });
        autoSyncFoundInfo = asRes;
        if (!asRes || asRes.status !== 'found' || Math.abs(asRes.offsetMs - shiftMsTrue) > 250) {
            extraReasons.push('25p_autosync_anim_fail=' + JSON.stringify(asRes));
        } else {
            var vdAfterAs = V.getVideoDiagnostics();
            var syncBtnAs = document.getElementById('btnVideoSyncToggle');
            var loadOvAs = document.getElementById('videoSyncLoadingOverlay');
            if (!vdAfterAs.activeClip || vdAfterAs.activeClip.syncStatus !== 'synced' || vdAfterAs.activeClip.syncLevel !== 1 || vdAfterAs.syncBarOpen !== false || !syncBtnAs || syncBtnAs.getAttribute('data-sync-dot') !== 'synced' || !loadOvAs || !loadOvAs.classList.contains('hidden')) {
                extraReasons.push('25p_autosync_autovalidate_fail=' + JSON.stringify({ vd: vdAfterAs, dot: syncBtnAs ? syncBtnAs.getAttribute('data-sync-dot') : null, ovHidden: loadOvAs ? loadOvAs.classList.contains('hidden') : null }));
            }
            // Simulate Battlelog event seek immediately after Auto-Sync -> offset must NOT revert
            V.seek(18);
            var vdPostSeek = V.getVideoDiagnostics();
            if (!vdPostSeek.activeClip || vdPostSeek.activeClip.offsetMs !== asRes.offsetMs) {
                extraReasons.push('25p_autosync_reverted_on_seek=' + JSON.stringify({ expected: asRes.offsetMs, got: vdPostSeek.activeClip ? vdPostSeek.activeClip.offsetMs : null }));
            }
        }

        // Live offsetMs input (without blur/change) must persist across Battlelog seek
        V.setVideoSyncBarOpen(true);
        var offInp = document.getElementById('videoOffsetMsInput');
        if (offInp) {
            offInp.focus();
            offInp.value = '777';
            offInp.dispatchEvent(new Event('input', { bubbles: true }));
            V.seek(10);
            var vdInp = V.getVideoDiagnostics();
            if (!vdInp.activeClip || vdInp.activeClip.offsetMs !== 777) {
                extraReasons.push('25p_live_input_lost_on_seek=' + (vdInp.activeClip ? vdInp.activeClip.offsetMs : null));
            }
            offInp.blur();
        }
        V.detachAllVideos();

        // Auto-Sync on import (no explicit offsetMs -> auto-triggers, auto-validates & closes sync bar)
        V.attachVideoFileToTrack(animFile, asTrack.id);
        var autoDone = false;
        for (var wp = 0; wp < 100; wp++) {
            await new Promise(function (r) { setTimeout(r, 100); });
            var vdPoll = V.getVideoDiagnostics();
            if (vdPoll.activeClip && vdPoll.activeClip.syncLevel === 1 && !vdPoll.syncBarOpen) {
                autoDone = true;
                break;
            }
        }
        var vdAuto = V.getVideoDiagnostics();
        if (!autoDone || !vdAuto.activeClip || Math.abs(vdAuto.activeClip.offsetMs - shiftMsTrue) > 250) {
            extraReasons.push('25p_import_autosync_fail=' + JSON.stringify({ autoDone: autoDone, vd: vdAuto }));
        }
        V.detachAllVideos();

        // Reject static/black video + verify Option A Expand ±2 min button
        var blkC = document.createElement('canvas'); blkC.width = 64; blkC.height = 36;
        var blkG = blkC.getContext('2d'); blkG.fillStyle = '#000000'; blkG.fillRect(0, 0, 64, 36);
        var blkStream = blkC.captureStream(15);
        var blkRec = new MediaRecorder(blkStream, { mimeType: mimeA });
        var blkChunks = [];
        blkRec.ondataavailable = function (ev) { if (ev.data && ev.data.size > 0) blkChunks.push(ev.data); };
        var blkBlob = await new Promise(function (resolve) {
            blkRec.onstop = function () {
                try { blkStream.getTracks().forEach(function (tr) { tr.stop(); }); } catch (_e) {}
                resolve(new Blob(blkChunks, { type: 'video/webm' }));
            };
            blkRec.start();
            setTimeout(function () { try { blkRec.stop(); } catch (_e) { resolve(new Blob(blkChunks, { type: 'video/webm' })); } }, 900);
        });
        var blkFile = new File([blkBlob], 'black_clip.webm', { type: 'video/webm', lastModified: asBase - 8 * 3600 * 1000 });
        V.attachVideoFileToTrack(blkFile, asTrack.id, { offsetMs: 420 });
        var blkRes = await V.autoSyncVideo({ radiusSec: 30 });
        var expBtn = document.getElementById('btnVideoAutoSyncExpand');
        var vdBlk = V.getVideoDiagnostics();
        if (!blkRes || blkRes.status !== 'not_found' || blkRes.nextRadiusSec !== 120 || !vdBlk.activeClip || vdBlk.activeClip.offsetMs !== 420 || !expBtn || expBtn.classList.contains('hidden') || expBtn.getAttribute('data-next-radius') !== '120') {
            extraReasons.push('25p_static_reject_fail=' + JSON.stringify({ blkRes: blkRes, off: vdBlk && vdBlk.activeClip && vdBlk.activeClip.offsetMs, expHidden: expBtn ? expBtn.classList.contains('hidden') : 'missing' }));
        }
        V.detachAllVideos();
    }

    // Re-attach alpha/bravo for responsive check 25l below
    V.loadJsonlText(alphaJsonl, 'alpha_w2.jsonl');
    var bravoDs2 = window.ScReplayParser.parseJsonl(bravoJsonl, 'bravo_w2.jsonl');
    bravoDs2.__rawText = bravoJsonl;
    V.addPlayerDataset(bravoDs2, { name: 'Bravo', team: 'enemy', select: false, rawText: bravoJsonl });
    V.attachVideoFileToTrack(webmFile, V.getPlayers()[0].id);

    for (var er = 0; er < extraReasons.length; er++) reasons.push(extraReasons[er]);

    return {
        ok: reasons.length === 0,
        reasons: reasons,
        webmBytes: webmFile.size,
        revokedUrls: vdReopen.revokedObjectUrlsCount,
        syncLevel: vdReopen.activeClip ? vdReopen.activeClip.syncLevel : -1,
        offsetMs: vdReopen.activeClip ? vdReopen.activeClip.offsetMs : 0,
        v2AnnCount: reopenBms && reopenBms[0] && reopenBms[0].annotations_2d ? reopenBms[0].annotations_2d.length : 0,
        autoSync: autoSyncFoundInfo
    };
})()
"@
    if (-not $s25Res.ok) {
        throw "Suite 25 (Wave 2 Studio) failed: $($s25Res.msg) $($s25Res.reasons -join ', ')"
    }

    # 25l. Responsive multi-viewport audit WITH active local video in Debrief mode (1366x768, 1920x1080, 3440x1440)
    $vpListW2 = @(
        @{ w = 1366; h = 768 },
        @{ w = 1920; h = 1080 },
        @{ w = 3440; h = 1440 }
    )
    $vpW2Summary = @()
    foreach ($vp in $vpListW2) {
        Send-CdpCommand -WebSocket $ws -Method "Emulation.setDeviceMetricsOverride" -Params @{
            width = $vp.w
            height = $vp.h
            deviceScaleFactor = 1
            mobile = $false
        } | Out-Null
        Start-Sleep -Milliseconds 120
        $vpCheck = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var V = window.ScReplayViewer;
    V.setExperienceMode('debrief');
    V.setVideoLayout('split');
    window.dispatchEvent(new Event('resize'));
    var sp = document.getElementById('spatialViewportPane');
    var vpEl = document.getElementById('videoPane');
    var sb = document.getElementById('eventSidebar');
    var spR = sp ? sp.getBoundingClientRect() : { width: 0, height: 0 };
    var vpR = vpEl ? vpEl.getBoundingClientRect() : { width: 0, height: 0 };
    var sbR = sb ? sb.getBoundingClientRect() : { width: 0, height: 0 };
    var overflowX = document.documentElement.scrollWidth - window.innerWidth;
    return {
        ok: (spR.width >= 200 && vpR.width >= 180 && sbR.width >= 200 && overflowX <= 2),
        spW: Math.round(spR.width),
        vpW: Math.round(vpR.width),
        sbW: Math.round(sbR.width),
        overflowX: Math.round(overflowX)
    };
})()
"@
        if (-not $vpCheck.ok) {
            throw "Suite 25l responsive video+Debrief failed at $($vp.w)x$($vp.h): spW=$($vpCheck.spW) vpW=$($vpCheck.vpW) sbW=$($vpCheck.sbW) overflowX=$($vpCheck.overflowX)"
        }
        $vpW2Summary += "$($vp.w)x$($vp.h):3D=$($vpCheck.spW)+Vid=$($vpCheck.vpW)+Deb=$($vpCheck.sbW)"
    }
    # Suite 25q: Zero-Overlap Audit (1366x768 -> 3840x2160 4K), FR Topbar, Mode Matrix, Split Ratios & Bookmarks Rail
    $qReasons = @()
    $prevLang = Invoke-Js -WebSocket $ws -Expression "window.ScReplayViewer.getState().language || 'en'"
    Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var V = window.ScReplayViewer;
    V.setLanguage('fr');
    var frLen = (V.getState().dataset && V.getState().dataset.frames) ? V.getState().dataset.frames.length : 10;
    while ((V.getBookmarks ? V.getBookmarks().length : 0) < 3) {
        var idx = Math.min(frLen - 1, Math.max(0, Math.floor(((V.getBookmarks ? V.getBookmarks().length : 0) + 1) * frLen / 4)));
        V.addBookmark('BM ' + ((V.getBookmarks ? V.getBookmarks().length : 0) + 1), idx);
    }
    V.setVideoLayout('split');
    V.setVideoSyncBarOpen(true);
    return true;
})()
"@ | Out-Null

    $qViewports = @(
        @{ w = 1366; h = 768 },
        @{ w = 1536; h = 864 },
        @{ w = 1920; h = 1080 },
        @{ w = 2560; h = 1440 },
        @{ w = 3440; h = 1440 },
        @{ w = 3840; h = 2160 }
    )
    foreach ($qv in $qViewports) {
        Send-CdpCommand -WebSocket $ws -Method "Emulation.setDeviceMetricsOverride" -Params @{
            width = $qv.w; height = $qv.h; deviceScaleFactor = 1; mobile = $false
        } | Out-Null
        Start-Sleep -Milliseconds 90
        $qRes = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var V = window.ScReplayViewer;
    var errs = [];
    function visible(el) {
        if (!el) return false;
        var st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
        var r = el.getBoundingClientRect();
        return r.width > 1 && r.height > 1;
    }
    function overlaps(a, b, tol) {
        if (!visible(a) || !visible(b)) return false;
        var ra = a.getBoundingClientRect();
        var rb = b.getBoundingClientRect();
        var t = (typeof tol === 'number') ? tol : 1;
        return !(ra.right <= rb.left + t || ra.left >= rb.right - t || ra.bottom <= rb.top + t || ra.top >= rb.bottom - t);
    }
    var sp = document.getElementById('spatialViewportPane');
    var vp = document.getElementById('videoPane');
    var vh = vp ? vp.querySelector('.video-header') : null;
    var vs = document.getElementById('videoSyncBar');
    var fcb = document.getElementById('floatingCamBar');
    var tbar = document.getElementById('telestratorBar');
    var sb = document.getElementById('watchStoryboardBar');
    var sbActive = document.getElementById('watchActiveEventPill');
    var scaleBar = document.getElementById('viewportScaleBar');
    var tLeg = document.getElementById('trailLegend');
    var expR = document.getElementById('btnExpandRightSidebar');
    var vDet = document.getElementById('btnVideoDetach');
    var bmRail = document.getElementById('bookmarkRailCanvas');

    // Scenario 1: Watch + Split + Sync open
    V.setExperienceMode('watch');
    V.setTelestratorActive(false);
    V.setVideoLayout('split');
    V.setVideoSyncBarOpen(true);
    window.dispatchEvent(new Event('resize'));
    if (overlaps(sb, vp)) errs.push('watch_sb_overlaps_vid');
    if (overlaps(sb, scaleBar)) errs.push('watch_sb_overlaps_scale');
    if (overlaps(sb, tLeg)) errs.push('watch_sb_overlaps_legend');
    if (overlaps(fcb, vp)) errs.push('watch_cam_overlaps_vid');
    if (overlaps(expR, vDet)) errs.push('watch_expR_overlaps_detach');
    if (visible(sbActive)) errs.push('watch_dup_active_pill_visible');
    if (!sb || sb.querySelectorAll('.tone-bookmark').length < 1) errs.push('watch_sb_missing_bookmarks');
    var bmR = bmRail ? bmRail.getBoundingClientRect() : { height: 0 };
    var minBmH = (window.innerWidth >= 2400) ? 23 : 17;
    if (bmR.height < minBmH) errs.push('bm_rail_short_' + Math.round(bmR.height));
    if (document.documentElement.scrollWidth > window.innerWidth + 1) errs.push('watch_overflowX');

    // Scenario 2: Lab + Split + Sync open + Craie ON + Left open + Right collapsed (Screenshot 2)
    V.setExperienceMode('lab');
    V.setRightWidthTier('collapsed');
    V.setTelestratorActive(true);
    V.setVideoLayout('split');
    V.setVideoSyncBarOpen(true);
    window.dispatchEvent(new Event('resize'));
    if (overlaps(fcb, vh)) errs.push('lab_cam_overlaps_vh');
    if (overlaps(tbar, vs)) errs.push('lab_tele_overlaps_sync');
    if (overlaps(expR, vDet)) errs.push('lab_expR_overlaps_detach');
    if (tLeg && sp && !sp.contains(tLeg)) errs.push('legend_not_in_spatial');
    if (document.documentElement.scrollWidth > window.innerWidth + 1) errs.push('lab_overflowX');

    // Topbar FR + Lab + Debug collision check
    V.setUiMode('debug');
    var tl = document.querySelector('.topbar-left');
    var tc = document.querySelector('.topbar-center');
    var tr = document.querySelector('.topbar-right');
    if (overlaps(tl, tc)) errs.push('topbar_l_overlaps_c');
    if (overlaps(tc, tr)) errs.push('topbar_c_overlaps_r');
    V.setUiMode('user');

    // PiP 4 corners anti-collision
    V.setTelestratorActive(false);
    V.setVideoSyncBarOpen(false);
    V.setVideoLayout('pip');
    var corners = ['tl', 'tr', 'bl', 'br'];
    var wMini = document.getElementById('watchMiniHud');
    var dSl = document.getElementById('deckSlicerWidget');
    for (var ci = 0; ci < corners.length; ci++) {
        V.setVideoPipCorner(corners[ci]);
        if (overlaps(vp, wMini)) errs.push('pip_' + corners[ci] + '_overlaps_miniHud');
        if (overlaps(vp, dSl)) errs.push('pip_' + corners[ci] + '_overlaps_deck');
        if (overlaps(vp, scaleBar)) errs.push('pip_' + corners[ci] + '_overlaps_scale');
        if (overlaps(vp, tLeg)) errs.push('pip_' + corners[ci] + '_overlaps_legend');
    }
    V.setVideoLayout('split');
    return { ok: errs.length === 0, errs: errs };
})()
"@
        if (-not $qRes.ok) {
            $qReasons += "$($qv.w)x$($qv.h):[$($qRes.errs -join ',')]"
        }
    }

    # Mode Matrix, Split Ratios (3A), Bookmark Persistence & Add Button check
    $mmRes = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var V = window.ScReplayViewer;
    var errs = [];
    V.setExperienceMode('lab');
    V.setViewMode('3d');
    V.setLensMode('fps');
    var chaseP = document.querySelector('#camPillBar .cam-pill-btn[data-cam="chase"]');
    var duelP = document.querySelector('#camPillBar .cam-pill-btn[data-cam="duel"]');
    var padP = document.querySelector('#camPillBar .cam-pill-btn[data-cam="padlock"]');
    if (chaseP && window.getComputedStyle(chaseP).display !== 'none' && !chaseP.classList.contains('active')) errs.push('fps_shows_chase');
    if (duelP && window.getComputedStyle(duelP).display !== 'none' && !duelP.classList.contains('active')) errs.push('fps_shows_duel');
    if (padP && window.getComputedStyle(padP).display !== 'none' && !padP.classList.contains('active')) errs.push('fps_shows_padlock');

    V.setViewMode('2d');
    var pBar = document.getElementById('planePillBar');
    var cBar = document.getElementById('camPillBar');
    if (!pBar || window.getComputedStyle(pBar).display === 'none') errs.push('2d_plane_bar_hidden');
    if (cBar && window.getComputedStyle(cBar).display !== 'none') errs.push('2d_cam_bar_visible');
    V.setViewMode('3d');

    var stg = document.getElementById('viewportStage');
    var vSyncToggle = document.getElementById('btnVideoSyncToggle');
    var vSyncBar = document.getElementById('videoSyncBar');
    if (vSyncToggle && vSyncBar) {
        var wasOpen = !vSyncBar.classList.contains('hidden');
        vSyncToggle.click();
        if (wasOpen === !vSyncBar.classList.contains('hidden')) errs.push('video_sync_toggle_failed');
        vSyncToggle.click();
    }
    var btnVOpts = document.getElementById('btnVideoOptionsMenu');
    var vOptsPop = document.getElementById('videoOptionsPopover');
    if (!btnVOpts || !vOptsPop) {
        errs.push('video_opts_missing');
    } else {
        btnVOpts.click();
        var vpRect = vOptsPop.getBoundingClientRect();
        if (vOptsPop.classList.contains('hidden') || vpRect.height < 80) errs.push('video_opts_clipped_' + Math.round(vpRect.height));
    }
    var btnR50 = document.querySelector('[data-split-ratio="50-50"]');
    if (btnR50) btnR50.click();
    if (!stg || stg.getAttribute('data-video-split-ratio') !== '50-50') errs.push('split_ratio_50_failed');
    var btnR40 = document.querySelector('[data-split-ratio="40-60"]');
    if (btnR40) btnR40.click();
    if (!stg || stg.getAttribute('data-video-split-ratio') !== '40-60') errs.push('split_ratio_40_failed');
    var btnR55 = document.querySelector('[data-split-ratio="55-45"]');
    if (btnR55) btnR55.click();
    if (btnVOpts && vOptsPop && !vOptsPop.classList.contains('hidden')) btnVOpts.click();

    // Lab + SHIP_LOCAL + Split Video: deckSlicerWidget must stay inside spatialPane & clear of videoPane
    V.setFrame('SHIP_LOCAL');
    window.dispatchEvent(new Event('resize'));
    var dSlSh = document.getElementById('deckSlicerWidget');
    var vpSh = document.getElementById('videoPane');
    if (dSlSh && vpSh && window.getComputedStyle(dSlSh).display !== 'none' && !dSlSh.classList.contains('hidden')) {
        var rd = dSlSh.getBoundingClientRect();
        var rv = vpSh.getBoundingClientRect();
        if (rd.width > 1 && rd.height > 1 && rd.right > rv.left + 1) errs.push('ship_local_deck_overlaps_vid');
    }
    V.setFrame('AUTO');

    // Bookmark persistence across Battlelog filter & + Button
    V.setEventFilter('combat');
    var dBm = V.getDiagnostics().timelineBookmarks;
    if (!dBm || dBm.count < 3) errs.push('bm_lost_on_combat_filter');
    var beforeCnt = dBm ? dBm.count : 0;
    var addBtn = document.getElementById('btnTlAddBookmark');
    if (addBtn) addBtn.click();
    var afterCnt = V.getDiagnostics().timelineBookmarks.count;
    if (afterCnt !== beforeCnt + 1) errs.push('bm_add_btn_failed_' + beforeCnt + '_' + afterCnt);
    V.setEventFilter('all');
    V.setLensMode('auto');
    return { ok: errs.length === 0, errs: errs };
})()
"@
    if (-not $mmRes.ok) {
        $qReasons += "matrix:[$($mmRes.errs -join ',')]"
    }
    Invoke-Js -WebSocket $ws -Expression "window.ScReplayViewer.setLanguage('$prevLang'); true" | Out-Null
    if ($qReasons.Count -gt 0) {
        throw ("Suite 25q Zero-Overlap/Bookmarks/Modes failed: " + ($qReasons -join ' | '))
    }

    # Restore viewport & cleanup video ObjectURLs
    Send-CdpCommand -WebSocket $ws -Method "Emulation.setDeviceMetricsOverride" -Params @{
        width = 1440; height = 900; deviceScaleFactor = 1; mobile = $false
    } | Out-Null
    Invoke-Js -WebSocket $ws -Expression "window.ScReplayViewer.detachAllVideos(); window.ScReplayViewer.setTelestratorActive(false); window.ScReplayViewer.setExperienceMode('watch'); true" | Out-Null

    Write-Host "[PASS] Suite 25 (Wave 2 Studio) passed (webm=$($s25Res.webmBytes)B, L1sync=$($s25Res.syncLevel) off=$($s25Res.offsetMs)ms, v2Anns=$($s25Res.v2AnnCount), revokedUrls=$($s25Res.revokedUrls), responsive=[$($vpW2Summary -join ', ')], zeroOverlap=6res PASS)."
    }
