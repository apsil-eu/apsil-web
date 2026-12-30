(function (global) {
  'use strict';

  var A = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});

  function attachRoster(ctx) {
    var els = ctx.els;
    var state = ctx.state;
    var U = ctx.utils;
    var i18n = ctx.i18n;
    var actions = ctx.actions;
    var rt = ctx.runtime;
    var renderer3d = ctx.renderers.renderer3d;
    var charts = ctx.renderers.charts;

    var escapeHtml = U.escapeHtml;
    var fmtClock = U.fmtClock;
    var setPctClass = U.setPctClass;
    var findNearestFrameIndexForMasterTime = U.findNearestFrameIndexForMasterTime;
    var getActivePlayerTrack = U.getActivePlayerTrack;
    var createPlayerTrack = U.createPlayerTrack;
    var getTrackById = U.getTrackById;

    function getActiveActorMode() {
      if (!state.dataset || !state.dataset.frames || !state.dataset.frames.length) return 'NONE';
      var f = state.dataset.frames[state.currentIndex];
      return (f && f.actorContext && f.actorContext.mode) ? f.actorContext.mode : 'FPS';
    }

    function buildPlayerRosterUI() {
      if (!els.playerRosterList) return;
      rt.rosterUnitCache = Object.create(null);
      var isMulti = state.players.length > 1;
      if (state.rosterCompact) els.playerRosterList.classList.add('roster-compact');
      else els.playerRosterList.classList.remove('roster-compact');
      if (els.btnRosterCompact) {
        if (state.rosterCompact) els.btnRosterCompact.classList.add('active');
        else els.btnRosterCompact.classList.remove('active');
      }
      var hasAnyVid = Boolean(actions.hasAnyLoadedVideo && actions.hasAnyLoadedVideo());
      if (els.btnRosterFilterVideo) {
        if (isMulti && hasAnyVid) {
          els.btnRosterFilterVideo.classList.remove('hidden');
          els.btnRosterFilterVideo.classList.toggle('active', Boolean(state.rosterVideoOnly));
          els.btnRosterFilterVideo.setAttribute('aria-pressed', state.rosterVideoOnly ? 'true' : 'false');
        } else {
          state.rosterVideoOnly = false;
          els.btnRosterFilterVideo.classList.add('hidden');
        }
      }
      if (els.rosterActionsBar) {
        if (isMulti) els.rosterActionsBar.classList.remove('hidden');
        else els.rosterActionsBar.classList.add('hidden');
      }
      if (els.btnAutoSyncCrew) {
        els.btnAutoSyncCrew.textContent = i18n('roster_auto_sync_crew');
        if (isMulti) els.btnAutoSyncCrew.classList.remove('hidden');
        else els.btnAutoSyncCrew.classList.add('hidden');
      }
      if (els.btnSuggestCombatOffset) {
        els.btnSuggestCombatOffset.textContent = i18n('roster_suggest_combat_offset');
        if (isMulti) els.btnSuggestCombatOffset.classList.remove('hidden');
        else els.btnSuggestCombatOffset.classList.add('hidden');
      }
      if (els.playerCountBadge) els.playerCountBadge.textContent = String(state.players.length);
      if (els.rosterMultiTag) {
        if (isMulti) els.rosterMultiTag.classList.remove('hidden');
        else els.rosterMultiTag.classList.add('hidden');
      }
      if (!state.players.length) {
        els.playerRosterList.innerHTML = '<div class="roster-empty">No player loaded.</div>';
        return;
      }

      function renderCard(tr) {
        var safeTeam = (U.normalizeTeam ? U.normalizeTeam(tr.team) : ((tr.team === 'ally' || tr.team === 'enemy' || tr.team === 'neutral') ? tr.team : 'neutral'));
        var tc = global.ScReplayParser.getTeamColor(safeTeam);
        var cls = 'roster-unit team-' + escapeHtml(safeTeam);
        if (tr.id === state.activePlayerId) cls += ' active';
        if (tr.id === state.targetPlayerId) cls += ' is-target';
        if (tr.visible === false) cls += ' is-muted';
        var htCls = 'ht-btn' + (tr.headTrackerActive ? ' active' : '') + (tr.headTrackerAutoDetected ? ' suggested' : '');
        var htTitle = tr.headTrackerActive
          ? 'Head/Eye Tracker compensation ON (click to disable)'
          : (tr.headTrackerAutoDetected ? 'Head/Eye Tracker motion auto-detected (click to enable)' : 'Toggle Head/Eye Tracker nose compensation');
        var htBtn = '<button type="button" class="' + htCls + '" data-action="headtrack" data-player-id="' + escapeHtml(tr.id) + '" title="' + htTitle + '">HT</button>';
        var hasTrackVid = Boolean(actions.getTrackLoadedClips && actions.getTrackLoadedClips(tr).length > 0);
        var vidBtnTitle = hasTrackVid
          ? (state.language === 'fr' ? 'Vid\u00e9o locale attach\u00e9e (cliquer pour remplacer)' : 'Local video attached (click to replace)')
          : (state.language === 'fr' ? 'Attacher une vid\u00e9o locale \u00e0 ce joueur' : 'Attach local video to this player');
        var vidBtn = '<button type="button" class="ht-btn vid-roster-btn' + (hasTrackVid ? ' active' : '') + '" data-action="attach-video" data-player-id="' + escapeHtml(tr.id) + '" title="' + escapeHtml(vidBtnTitle) + '">\uD83C\uDFAC</button>';
        var ctrlHtml = '';
        if (isMulti) {
          var offVal = Math.round(tr.timeOffsetMs || 0);
          var isHidden = tr.visible === false;
          var eyeSvg = isHidden
            ? '<svg class="ui-icon-xs" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2l12 12M6.6 6.6A2 2 0 009.4 9.4M4.1 4.2C2.6 5.2 1.6 6.7 1.2 8c1.1 2.9 3.7 5 6.8 5 1.3 0 2.5-.3 3.6-.9M7.2 3.1C7.5 3 7.7 3 8 3c3.1 0 5.7 2.1 6.8 5-.4 1-1 2-1.9 2.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
            : '<svg class="ui-icon-xs" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.2 8C2.3 5.1 4.9 3 8 3s5.7 2.1 6.8 5c-1.1 2.9-3.7 5-6.8 5s-5.7-2.1-6.8-5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="8" r="2.1" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
          ctrlHtml =
            '<div class="roster-controls-row">' +
              '<span class="roster-ctrl-grp">' +
                '<button type="button" class="faction-btn ' + escapeHtml(safeTeam) + '" data-action="team" data-player-id="' + escapeHtml(tr.id) + '" title="' + escapeHtml(i18n('roster_cycle_team')) + '"><span class="faction-dot" aria-hidden="true"></span><span>' + escapeHtml(tc.shortLabel) + '</span></button>' +
                (tr.id !== state.activePlayerId ? '<button type="button" class="target-btn' + (tr.id === state.targetPlayerId ? ' locked' : '') + '" data-action="target" data-player-id="' + escapeHtml(tr.id) + '" title="' + escapeHtml(i18n('roster_lock_target')) + '" aria-label="' + escapeHtml(i18n('roster_lock_target')) + '">T</button>' : '') +
                htBtn +
                vidBtn +
              '</span>' +
              '<span class="roster-ctrl-grp">' +
                '<button type="button" class="vis-btn' + (isHidden ? ' off' : '') + '" data-action="vis" data-player-id="' + escapeHtml(tr.id) + '" title="' + escapeHtml(i18n(isHidden ? 'roster_vis_show' : 'roster_vis_hide')) + '" aria-label="' + escapeHtml(i18n(isHidden ? 'roster_vis_show' : 'roster_vis_hide')) + '" aria-pressed="' + (isHidden ? 'false' : 'true') + '">' + eyeSvg + '</button>' +
                '<button type="button" class="rm-player-btn" data-action="remove" data-player-id="' + escapeHtml(tr.id) + '" title="' + escapeHtml(i18n('roster_remove_player')) + '" aria-label="' + escapeHtml(i18n('roster_remove_player')) + '">&times;</button>' +
              '</span>' +
            '</div>' +
            '<div class="roster-sync-row">' +
              '<span class="roster-sync-label">&Delta;t</span>' +
              '<span class="roster-ctrl-grp roster-offset-grp">' +
                '<button type="button" class="sync-btn" data-action="off-dec" data-player-id="' + escapeHtml(tr.id) + '" title="-50 ms">-50</button>' +
                '<input type="number" class="roster-offset-input" data-action="off-input" data-player-id="' + escapeHtml(tr.id) + '" step="50" min="-60000" max="60000" value="' + offVal + '" title="' + escapeHtml(i18n('roster_offset_title')) + '" aria-label="' + escapeHtml(i18n('roster_offset_title')) + '">' +
                '<span class="roster-offset-unit">ms</span>' +
                '<button type="button" class="sync-btn" data-action="off-inc" data-player-id="' + escapeHtml(tr.id) + '" title="+50 ms">+50</button>' +
                '<button type="button" class="sync-btn sync-rst-btn" data-action="off-rst" data-player-id="' + escapeHtml(tr.id) + '" title="Reset offset to 0 ms">0</button>' +
              '</span>' +
            '</div>';
        } else {
          ctrlHtml =
            '<div class="roster-controls-row">' +
              '<span class="roster-ctrl-grp">' + htBtn + vidBtn + '</span>' +
              '<span class="roster-ctrl-grp">' + (tr.headTrackerAutoDetected && !tr.headTrackerActive ? '<span class="tracker-detected-note">Tracker detected</span>' : '') + '</span>' +
            '</div>';
        }
        return '<div class="' + cls + '" data-player-id="' + escapeHtml(tr.id) + '" title="' + escapeHtml(tr.filename || tr.name) + '">' +
          '<div class="roster-hp-bar">' +
            '<div class="roster-hp-fill"></div>' +
            '<span class="roster-hp-left">' +
              '<span class="roster-name">' + escapeHtml(tr.name) + '</span>' +
              '<span class="roster-role-pill">FPS</span>' +
              (global.ScReplayParser.isTrackNoPosOnly && global.ScReplayParser.isTrackNoPosOnly(tr) ? '<span class="roster-nopos-pill" title="r_DisplayInfo OFF \u2014 vitaux gRPC seuls">NO POS</span>' : '') +
              (tr.id === state.targetPlayerId ? '<span class="roster-target-pill">' + escapeHtml(i18n('target_badge')) + '</span>' : '') +
            '</span>' +
            '<span class="roster-hp-val">--</span>' +
          '</div>' +
          '<div class="roster-sub-bar"><div class="roster-sub-fill"></div></div>' +
          '<div class="roster-meta">' +
            '<span class="roster-meta-l">--</span>' +
            '<span class="roster-meta-r">--</span>' +
          '</div>' +
          ctrlHtml +
        '</div>';
      }

      var html = '';
      if (isMulti) {
        var groups = [
          { key: 'ally', label: 'Allies' },
          { key: 'enemy', label: 'Enemies' },
          { key: 'neutral', label: 'Neutral' }
        ];
        for (var g = 0; g < groups.length; g++) {
          var gk = groups[g].key;
          var list = [];
          for (var p = 0; p < state.players.length; p++) {
            if (state.players[p].team !== gk) continue;
            if (state.rosterVideoOnly && !(actions.getTrackLoadedClips && actions.getTrackLoadedClips(state.players[p]).length > 0)) continue;
            list.push(state.players[p]);
          }
          if (!list.length) continue;
          var isCollapsed = Boolean(state.collapsedTeamGroups && state.collapsedTeamGroups[gk]);
          html += '<div class="roster-group-label ' + gk + (isCollapsed ? ' collapsed' : '') + '" data-team-group="' + gk + '">' + (isCollapsed ? '\u25b8 ' : '\u25be ') + groups[g].label + ' (' + list.length + ')</div>';
          if (!isCollapsed) {
            for (var li = 0; li < list.length; li++) html += renderCard(list[li]);
          }
        }
      } else {
        html += renderCard(state.players[0]);
      }

      els.playerRosterList.innerHTML = html;
      var groupHdrs = els.playerRosterList.querySelectorAll('.roster-group-label[data-team-group]');
      for (var gh = 0; gh < groupHdrs.length; gh++) {
        groupHdrs[gh].addEventListener('click', function () {
          var gk2 = this.getAttribute('data-team-group');
          if (!gk2) return;
          state.collapsedTeamGroups[gk2] = !state.collapsedTeamGroups[gk2];
          buildPlayerRosterUI();
        });
      }
      var nodes = els.playerRosterList.querySelectorAll('.roster-unit');
      for (var j = 0; j < nodes.length; j++) {
        var el = nodes[j];
        var pid = el.getAttribute('data-player-id');
        rt.rosterUnitCache[pid] = {
          root: el,
          hpFill: el.querySelector('.roster-hp-fill'),
          subFill: el.querySelector('.roster-sub-fill'),
          roleEl: el.querySelector('.roster-role-pill'),
          valEl: el.querySelector('.roster-hp-val'),
          metaL: el.querySelector('.roster-meta-l'),
          metaR: el.querySelector('.roster-meta-r')
        };
        el.addEventListener('click', function (ev) {
          var cur = ev.target;
          while (cur && cur !== this) {
            if (cur.getAttribute && cur.getAttribute('data-action')) return;
            cur = cur.parentNode;
          }
          var clickedId = this.getAttribute('data-player-id');
          if (!clickedId) return;
          if (ev.shiftKey && clickedId !== state.activePlayerId) {
            setTargetPlayer(clickedId === state.targetPlayerId ? null : clickedId);
            return;
          }
          selectPlayer(clickedId);
        });
      }
      var offInputs = els.playerRosterList.querySelectorAll('input[data-action="off-input"]');
      for (var oi = 0; oi < offInputs.length; oi++) {
        offInputs[oi].addEventListener('click', function (ev) { ev.stopPropagation(); });
        offInputs[oi].addEventListener('keydown', function (ev) {
          ev.stopPropagation();
          if (ev.key === 'Enter') {
            this.blur();
          }
        });
        offInputs[oi].addEventListener('change', function (ev) {
          ev.stopPropagation();
          var pidOff = this.getAttribute('data-player-id');
          var parsedOff = parseInt(this.value, 10);
          setPlayerTimeOffset(pidOff, isFinite(parsedOff) ? parsedOff : 0);
        });
      }
      var actionBtns = els.playerRosterList.querySelectorAll('button[data-action]');
      for (var ab = 0; ab < actionBtns.length; ab++) {
        actionBtns[ab].addEventListener('click', function (ev) {
          ev.stopPropagation();
          var act = this.getAttribute('data-action');
          var pid2 = this.getAttribute('data-player-id');
          var tr2 = getTrackById(pid2);
          if (!tr2) return;
          if (act === 'team') {
            var nextT = tr2.team === 'ally' ? 'enemy' : (tr2.team === 'enemy' ? 'neutral' : 'ally');
            setPlayerTeam(pid2, nextT);
          } else if (act === 'target') {
            setTargetPlayer(pid2 === state.targetPlayerId ? null : pid2);
          } else if (act === 'vis') {
            setPlayerVisible(pid2, tr2.visible === false);
          } else if (act === 'remove') {
            removePlayer(pid2);
          } else if (act === 'off-dec') {
            setPlayerTimeOffset(pid2, (tr2.timeOffsetMs || 0) - 50);
          } else if (act === 'off-inc') {
            setPlayerTimeOffset(pid2, (tr2.timeOffsetMs || 0) + 50);
          } else if (act === 'off-rst') {
            setPlayerTimeOffset(pid2, 0);
          } else if (act === 'headtrack') {
            actions.setPlayerHeadTracker(pid2, !tr2.headTrackerActive);
          } else if (act === 'attach-video') {
            if (actions.openVideoPickerForPlayer) actions.openVideoPickerForPlayer(pid2);
          }
        });
      }
      updatePlayerRosterValues();
    }

    function updatePlayerRosterValues() {
      if (!state.players.length) return;
      var activeFrame = (state.dataset && state.dataset.frames[state.currentIndex]) ? state.dataset.frames[state.currentIndex] : null;
      var refRelSec = activeFrame ? activeFrame.relTimeSec : 0;
      var refUtcMs = (activeFrame && isFinite(activeFrame.syncTimeMs))
        ? activeFrame.syncTimeMs
        : ((activeFrame && activeFrame.timestamp_utc) ? Date.parse(activeFrame.timestamp_utc) : null);
      if (refUtcMs !== null && !isFinite(refUtcMs)) refUtcMs = null;

      for (var i = 0; i < state.players.length; i++) {
        var tr = state.players[i];
        var ui = rt.rosterUnitCache[tr.id];
        if (!ui) continue;
        if (tr.id === state.activePlayerId) ui.root.classList.add('active');
        else ui.root.classList.remove('active');

        var f = actions.samplePlayerFrameAtTime(tr, refUtcMs, refRelSec);
        if (!f) {
          ui.root.classList.add('is-offline');
          setPctClass(ui.hpFill, 'u-w-', 0);
          setPctClass(ui.subFill, 'u-w-', 0);
          ui.roleEl.textContent = 'OFF';
          ui.valEl.textContent = 'OOT';
          ui.metaL.textContent = 'Out of time range';
          ui.metaR.textContent = '--';
          continue;
        }
        ui.root.classList.remove('is-offline');
        var ctx = f.actorContext || {};
        var mode = ctx.mode || 'FPS';
        var modeLower = mode.toLowerCase();
        ui.root.classList.remove('mode-pilot', 'mode-turret', 'mode-fps', 'mode-eva', 'mode-seat', 'mode-ground', 'mode-dead');
        ui.root.classList.add('mode-' + modeLower);

        var veh = f.vehicle || {};
        var act = f.actor || {};
        var cbt = f.combat || null;
        var hitActive = Boolean(cbt && (cbt.ann_hit === 'MIN' || cbt.ann_hit === 'MIN_F' || cbt.ann_hit === 'MAJ' || cbt.ann_hit === 'MAJ_F'));
        var inVehicleBar = (mode === 'PILOT' || mode === 'TURRET') && typeof veh.health === 'number' && isFinite(veh.health);

        var hpPct = 0;
        var hpLabel = '--';
        var subPct = 0;
        var subClass = 'sub-hp';
        var metaLeft = '';
        var metaRight = '';

        if (mode === 'DEAD') {
          hpPct = 0;
          hpLabel = 'DEAD';
          subPct = 100;
          subClass = 'sub-dead';
          metaLeft = 'Awaiting respawn';
          metaRight = 'HP 0';
        } else if (inVehicleBar) {
          hpPct = Math.max(0, Math.min(100, veh.health * 100));
          hpLabel = Math.round(hpPct) + '%';
          if (typeof veh.shield_level === 'number' && isFinite(veh.shield_level)) {
            subPct = Math.max(0, Math.min(100, veh.shield_level * 100));
            metaRight = 'SH ' + Math.round(subPct) + '%';
          } else {
            subPct = 0;
            metaRight = 'SH --';
          }
          subClass = 'sub-shield';
          var shortVeh = veh.name || veh.class_name || 'Ship';
          metaLeft = mode === 'TURRET' ? ('Turret · ' + shortVeh) : shortVeh;
        } else {
          var hasActorHp = (typeof act.health === 'number' && isFinite(act.health));
          if (hasActorHp) {
            var aHp = Math.max(0, Math.min(100, act.health));
            hpPct = aHp;
            hpLabel = Math.round(aHp) + '%';
            subPct = aHp;
          } else {
            hpPct = 0;
            hpLabel = '--';
            subPct = 0;
          }
          subClass = 'sub-hp';
          metaLeft = f.location && f.location.ship_zone ? 'In Ship · ' + mode : mode;
          metaRight = (typeof act.heart_rate === 'number' && isFinite(act.heart_rate))
            ? (Math.round(act.heart_rate) + ' bpm')
            : (hasActorHp ? ('HP ' + Math.round(hpPct)) : '--');
        }

        setPctClass(ui.hpFill, 'u-w-', hpPct);
        setPctClass(ui.subFill, 'u-w-', subPct);
        ui.subFill.className = 'roster-sub-fill ' + subClass + (hitActive ? ' hit-flash' : '');
        if (hitActive) ui.hpFill.classList.add('hit-flash');
        else ui.hpFill.classList.remove('hit-flash');

        ui.roleEl.textContent = mode;
        ui.valEl.textContent = hpLabel;
        ui.metaL.textContent = metaLeft;
        ui.metaR.textContent = metaRight;
      }
    }

    function shortLifeShipLabel(raw) {
      if (!raw) return 'On Foot';
      return String(raw).replace(/^(Anvil|Aegis|Drake|Roberts Space Industries|RSI|Origin|Crusader|MISC|Argo|Esperia|Banu|Vanduul|Xi'an|Aopoa|Gatac|Tumbril|Greycat|Kruger|Consolidated Outland|Mirai)\s+/i, '');
    }

    function buildLifeSelectorUI() {
      if (!els.lifeSelectorSection || !els.lifeSelectorList) return;
      rt.lifePillCache = [];
      var lives = (state.dataset && Array.isArray(state.dataset.lives)) ? state.dataset.lives : [];
      if (!lives.length) {
        els.lifeSelectorSection.classList.add('hidden');
        els.lifeSelectorList.innerHTML = '';
        return;
      }
      els.lifeSelectorSection.classList.remove('hidden');
      if (els.lifeCountBadge) els.lifeCountBadge.textContent = String(lives.length);
      var html = '';
      for (var i = 0; i < lives.length; i++) {
        var lf = lives[i];
        var shipShort = shortLifeShipLabel(lf.primaryVehicleName);
        var durTxt = fmtClock(lf.durationSec);
        var deadTag = lf.endedByDeath ? '<span class="life-pill-dead" title="Ended by death">\u2620</span>' : '';
        html +=
          '<button type="button" class="life-pill" data-life-index="' + lf.lifeIndex + '" title="Sortie / Life #' + lf.lifeNumber + ': ' + escapeHtml(lf.primaryVehicleName) + ' (F' + (lf.startIndex + 1) + '-F' + (lf.endIndex + 1) + ')">' +
            '<span>' + (state.language === 'fr' ? 'V' : 'S') + lf.lifeNumber + '</span>' +
            '<span class="life-pill-ship">' + escapeHtml(shipShort) + '</span>' +
            '<span class="life-pill-dur">' + escapeHtml(durTxt) + '</span>' +
            deadTag +
          '</button>';
      }
      els.lifeSelectorList.innerHTML = html;
      var btns = els.lifeSelectorList.querySelectorAll('.life-pill');
      for (var j = 0; j < btns.length; j++) {
        var btn = btns[j];
        var lIdx = parseInt(btn.getAttribute('data-life-index'), 10);
        rt.lifePillCache.push({ el: btn, lifeIndex: lIdx });
        btn.addEventListener('click', function () {
          var clicked = parseInt(this.getAttribute('data-life-index'), 10);
          if (isFinite(clicked)) selectLife(clicked);
        });
      }
      updateLifeSelectorHighlight();
    }

    function findLifeIndexAtFrame(ds, frameIdx) {
      var lives = (ds && Array.isArray(ds.lives)) ? ds.lives : [];
      if (lives.length < 2) return null;
      for (var i = 0; i < lives.length; i++) {
        if (frameIdx >= lives[i].startIndex && frameIdx <= lives[i].endIndex) {
          return lives[i].lifeIndex;
        }
      }
      var bestIdx = lives[0].lifeIndex;
      var bestDist = Infinity;
      for (var j = 0; j < lives.length; j++) {
        var lf = lives[j];
        var d = frameIdx < lf.startIndex ? (lf.startIndex - frameIdx) : (frameIdx - lf.endIndex);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = lf.lifeIndex;
        }
      }
      return bestIdx;
    }

    function isTrackInMasterTimeRange(track, masterMs) {
      if (!track || !track.dataset || !Array.isArray(track.dataset.frames) || !track.dataset.frames.length) return false;
      if (!isFinite(masterMs)) return false;
      var frames = track.dataset.frames;
      var effOff = (global.ScReplayParser && global.ScReplayParser.getEffectiveTrackOffsetMs)
        ? global.ScReplayParser.getEffectiveTrackOffsetMs(track)
        : (track.timeOffsetMs || 0);
      var t0 = frames[0].syncTimeMs + effOff;
      var t1 = frames[frames.length - 1].syncTimeMs + effOff;
      return masterMs >= (t0 - 2000) && masterMs <= (t1 + 2000);
    }

    function syncAllPlayersActiveLifeAtMasterTime(masterMs, activeScopeEnabled) {
      for (var i = 0; i < state.players.length; i++) {
        var tr = state.players[i];
        if (!tr) continue;
        if (!activeScopeEnabled) {
          tr.activeLifeIndex = null;
          continue;
        }
        if (isTrackInMasterTimeRange(tr, masterMs)) {
          var idx = findNearestFrameIndexForMasterTime(tr, masterMs);
          tr.activeLifeIndex = findLifeIndexAtFrame(tr.dataset, idx);
        } else {
          tr.activeLifeIndex = null;
        }
      }
    }

    function updateLifeSelectorHighlight() {
      if (!els.lifeSelectorSection) return;
      if (els.btnLifeAll) {
        if (state.activeLifeIndex === null) els.btnLifeAll.classList.add('active');
        else els.btnLifeAll.classList.remove('active');
      }
      var lives = (state.dataset && Array.isArray(state.dataset.lives)) ? state.dataset.lives : [];
      var curLifeIdx = null;
      for (var i = 0; i < lives.length; i++) {
        if (state.currentIndex >= lives[i].startIndex && state.currentIndex <= lives[i].endIndex) {
          curLifeIdx = lives[i].lifeIndex;
          break;
        }
      }
      for (var j = 0; j < rt.lifePillCache.length; j++) {
        var entry = rt.lifePillCache[j];
        if (state.activeLifeIndex === entry.lifeIndex) entry.el.classList.add('active');
        else entry.el.classList.remove('active');
        if (curLifeIdx === entry.lifeIndex) entry.el.classList.add('current-life');
        else entry.el.classList.remove('current-life');
      }
    }

    function selectLife(lifeIndex) {
      var lives = (state.dataset && Array.isArray(state.dataset.lives)) ? state.dataset.lives : [];
      if (lifeIndex === null || lifeIndex === undefined || !lives.length) {
        state.activeLifeIndex = null;
      } else {
        var idx = Math.max(0, Math.min(lives.length - 1, Math.floor(Number(lifeIndex))));
        state.activeLifeIndex = idx;
      }
      var activeTr = getActivePlayerTrack();
      if (activeTr) activeTr.activeLifeIndex = state.activeLifeIndex;

      if (state.activeLifeIndex === null) {
        syncAllPlayersActiveLifeAtMasterTime(state.masterTimeMs, false);
      } else if (lives[state.activeLifeIndex]) {
        var targetLife = lives[state.activeLifeIndex];
        state.currentIndex = targetLife.startIndex;
        rt.simElapsedSec = state.dataset.frames[state.currentIndex].relTimeSec;
        var effOffAct = (activeTr && global.ScReplayParser && global.ScReplayParser.getEffectiveTrackOffsetMs)
          ? global.ScReplayParser.getEffectiveTrackOffsetMs(activeTr)
          : ((activeTr && activeTr.timeOffsetMs) || 0);
        var lifeMasterMs = state.dataset.frames[state.currentIndex].syncTimeMs + effOffAct;
        state.masterTimeMs = lifeMasterMs;
        syncAllPlayersActiveLifeAtMasterTime(lifeMasterMs, true);
        if (activeTr) activeTr.activeLifeIndex = state.activeLifeIndex;
      }
      if (state.frameSelectionMode === 'AUTO' && state.dataset) {
        state.frameName = actions.resolveAutoFrame(state.currentIndex);
        actions.updateAutoFramePill();
      }
      actions.rebuildModel(true);
      if (actions.recomputeDuelDebrief) actions.recomputeDuelDebrief();
      actions.buildEventUI();
      updateLifeSelectorHighlight();
      actions.seek(state.currentIndex);
      if (actions.updateBreadcrumbUI) actions.updateBreadcrumbUI();
      return state.activeLifeIndex;
    }

    function activatePlayerTrack(track, options) {
      if (!track) return false;
      var opts = options || {};
      var keepMaster = (opts.preserveMasterTimeMs !== undefined && opts.preserveMasterTimeMs !== null && isFinite(opts.preserveMasterTimeMs))
        ? opts.preserveMasterTimeMs
        : null;
      var preserveCamera = Boolean(opts.preserveCamera);
      var prevCam = null;
      if (preserveCamera && renderer3d && renderer3d.camera) {
        prevCam = {
          yaw: renderer3d.camera.yaw,
          pitch: renderer3d.camera.pitch,
          distance: renderer3d.camera.distance,
          target: renderer3d.camera.target ? renderer3d.camera.target.slice() : [0, 0, 0],
          duelZoomScale: renderer3d.camera.duelZoomScale || 1.0
        };
      }

      var prevLifeScoped = (state.activeLifeIndex !== null);
      state.activePlayerId = track.id;
      state.dataset = track.dataset;
      var ds = track.dataset;
      if (state.players.length >= 2 && global.ScReplayParser && global.ScReplayParser.alignTracksToReferenceClock) {
        global.ScReplayParser.alignTracksToReferenceClock(state.players, track.id);
        rt._clockAlignedSig = null;
      }
      if (keepMaster !== null && ds.frames && ds.frames.length) {
        state.masterTimeMs = keepMaster;
        state.currentIndex = findNearestFrameIndexForMasterTime(track, keepMaster);
        rt.simElapsedSec = ds.frames[state.currentIndex].relTimeSec;
      } else {
        state.currentIndex = Math.max(0, Math.min(ds.frames.length - 1, state.currentIndex || 0));
        rt.simElapsedSec = ds.frames.length ? ds.frames[state.currentIndex].relTimeSec : 0;
      }
      if (keepMaster !== null) {
        var wantLifeSync = Boolean(prevLifeScoped || track.activeLifeIndex !== null);
        if (wantLifeSync && isTrackInMasterTimeRange(track, keepMaster)) {
          var resolvedLife = findLifeIndexAtFrame(ds, state.currentIndex);
          state.activeLifeIndex = resolvedLife;
          track.activeLifeIndex = resolvedLife;
          syncAllPlayersActiveLifeAtMasterTime(keepMaster, true);
          track.activeLifeIndex = state.activeLifeIndex;
        } else {
          state.activeLifeIndex = null;
          track.activeLifeIndex = null;
          if (wantLifeSync) {
            syncAllPlayersActiveLifeAtMasterTime(keepMaster, true);
            track.activeLifeIndex = null;
          }
        }
      } else {
        state.activeLifeIndex = track.activeLifeIndex;
      }

      els.dropOverlay.classList.add('hidden');
      actions.updateDropOverlayLabels();
      var fmtTag = ds.sourceFormat === 'screplay' ? 'APREPLAY' : String(ds.sourceFormat || 'JSONL').toUpperCase();
      var isFpsReplay = Boolean(ds.envSummary && ds.envSummary.isFpsDominant);
      var hzEst = (ds.frames.length >= 2 && ds.durationSec > 0.2) ? Math.round(ds.frames.length / ds.durationSec) : null;
      var grpcOkCnt = 0;
      for (var giM = 0; giM < Math.min(ds.frames.length, 60); giM++) {
        var fSample = ds.frames[Math.floor((giM / Math.max(1, Math.min(ds.frames.length, 60))) * ds.frames.length)];
        if (fSample && fSample.source_status && fSample.source_status.grpc_connected) grpcOkCnt++;
      }
      var srcTag = grpcOkCnt > 0 ? 'gRPC OK' : 'OCR Hybrid';
      var modeTag = (ds.gameModeInfo && ds.gameModeInfo.raw) ? (' · ' + ds.gameModeInfo.label) : '';
      var errTag = ds.parseErrors.length ? (' · err:' + ds.parseErrors.length) : '';
      els.fileMetaBadge.textContent = fmtTag + (hzEst ? (' · ' + hzEst + ' Hz') : '') + ' · ' + srcTag + modeTag + errTag;
      els.fileMetaBadge.title = ds.filename + ' · ' + ds.frames.length + ' frames · PF:' + ds.frameCounts.PLANET_FIXED + ' SS:' + ds.frameCounts.SOLAR_SYSTEM + ' SL:' + ds.frameCounts.SHIP_LOCAL;

      state.frameSelectionMode = 'AUTO';
      els.frameSelect.value = 'AUTO';
      state.frameName = actions.resolveAutoFrame(state.currentIndex);
      actions.syncShipZControls();
      actions.updateAutoFramePill();

      state.manualShipOverrideId = null;
      state.activeShipLookupKey = null;
      charts.setDataset(ds);
      if (ds.envSummary && ds.envSummary.hasEnvData && !ds.envSummary.hasVehicleTelemetry && ds.envSummary.isFpsDominant) {
        actions.setVehiclePanelMode('env');
      } else {
        actions.setVehiclePanelMode('vehicle');
      }
      if (isFpsReplay && !preserveCamera && state.viewMode !== '2d') {
        actions.setViewMode('2d');
      }
      actions.resolveActiveShipForFrame(ds.frames.length ? ds.frames[state.currentIndex] : null, true);
      buildLifeSelectorUI();
      state.activeChapterIndex = null;
      actions.buildPuChaptersUI();
      if (state.players.length === 1 && Array.isArray(ds.puChapters) && ds.puChapters.length >= 2 && ds.frames.length >= 12000 && state.activeLens !== 'race' && !state.userTouchedTrailWindow && state.trailWindowSec === 0 && actions.setTrailWindowSec) {
        actions.setTrailWindowSec(30, true);
      }
      // Ensure target is reassigned away from new POV BEFORE rendering roster badges
      if (actions.preScanReplayAssets) actions.preScanReplayAssets(ds, state.players);
      var prevRaceRt = state.raceTelemetry;
      actions.rebuildModel(!preserveCamera);
      if (actions.recomputeDuelDebrief && state.raceTelemetry === prevRaceRt) {
        actions.recomputeDuelDebrief();
      }
      if (actions.syncActiveLens) {
        actions.syncActiveLens(false);
      }
      if (state.activeLens === 'race' && (state.colorMode === 'delta' || state.colorMode === 'sector') && state.raceTelemetry && !prevRaceRt) {
        actions.rebuildModel(false);
      }
      actions.ensureTargetPlayerValid();
      buildPlayerRosterUI();
      actions.buildEventUI();
      if (keepMaster !== null) {
        actions.seekMasterTime(keepMaster);
      } else {
        actions.seek(state.currentIndex);
      }
      if (actions.renderWatchStoryboard) actions.renderWatchStoryboard();
      if (actions.applyUiShellClasses) actions.applyUiShellClasses();
      if (prevCam && renderer3d && renderer3d.camera) {
        renderer3d.camera.yaw = prevCam.yaw;
        renderer3d.camera.pitch = prevCam.pitch;
        renderer3d.camera.distance = prevCam.distance;
        renderer3d.camera.target = prevCam.target;
        renderer3d.camera.duelZoomScale = prevCam.duelZoomScale;
        actions.renderActiveViewport();
      }
      if (actions.updateBreadcrumbUI) actions.updateBreadcrumbUI();
      if (actions.applyVideoShellAttributes) actions.applyVideoShellAttributes();
      if (actions.syncVideoPlayback) actions.syncVideoPlayback(true);
      return true;
    }

    function addPlayerDataset(ds, options) {
      if (!ds || !Array.isArray(ds.frames)) return null;
      var opts = options || {};
      var track = createPlayerTrack(ds, opts);
      state.players.push(track);
      if (!Array.isArray(state.captureEntries)) state.captureEntries = [];
      var alreadyTracked = false;
      for (var ceIdx = 0; ceIdx < state.captureEntries.length; ceIdx++) {
        if (state.captureEntries[ceIdx] && state.captureEntries[ceIdx].dataset === ds) {
          alreadyTracked = true;
          break;
        }
      }
      if (!alreadyTracked) {
        state.captureEntries.push({
          dataset: ds,
          rawText: opts.rawText || ds.__rawText || null,
          rawBuffer: opts.rawBuffer || ds.__rawBuffer || null,
          sourceFormat: opts.sourceFormat || ds.sourceFormat || 'jsonl',
          filename: ds.filename || ''
        });
      }
      var isNowMulti = state.players.length >= 2;
      if (isNowMulti && state.players.length >= 3 && !state.rosterCompact) {
        state.rosterCompact = true;
      }
      if (isNowMulti && opts.autoTeamColor !== false && state.players.length === 2) {
        state.colorMode = 'team';
        if (els.colorModeSelect) els.colorModeSelect.value = 'team';
        var noPlanet = (!track.dataset.dominantPlanet && state.players[0] && state.players[0].dataset && !state.players[0].dataset.dominantPlanet);
        if (noPlanet && state.aglPanelMode === 'agl') {
          actions.setAglPanelMode('range');
        }
      }
      if (state.pendingSessionManifest) {
        actions.applyPendingManifestToTrack(track);
      }
      if (state.players.length >= 2) {
        var totalFramesPerf = 0;
        for (var pfi = 0; pfi < state.players.length; pfi++) {
          totalFramesPerf += (state.players[pfi].dataset && state.players[pfi].dataset.frames) ? state.players[pfi].dataset.frames.length : 0;
        }
        var pCountPerf = state.players.length;
        var targetWinPerf = pCountPerf >= 12 ? 8 : (pCountPerf >= 6 ? 12 : ((pCountPerf >= 4 || totalFramesPerf >= 4000) ? 20 : 0));
        if (targetWinPerf > 0 && state.activeLens !== 'race') {
          if (!state.userTouchedTrailWindow && (state.trailWindowSec === 0 || state.trailWindowSec > targetWinPerf) && actions.setTrailWindowSec) {
            actions.setTrailWindowSec(targetWinPerf, true);
          }
          if (!state.userTouchedTrailStyle && state.trailStyle === 'ribbon' && actions.setTrailStyle) {
            actions.setTrailStyle('line', true);
          }
          if (pCountPerf >= 6 && !state.userTouchedFovScope && state.fovScope === 'all' && actions.setFovScope) {
            actions.setFovScope('pov_target', true);
          }
        }
      }
      var shouldSelect = Boolean(opts.select === true || state.players.length === 1);
      if (shouldSelect) {
        state.currentIndex = 0;
        activatePlayerTrack(track);
      } else {
        actions.ensureTargetPlayerValid();
        if (state.players.length === 2 && (state.activePreset === 'dogfight' || state.preferredMultiCam === 'duel')) {
          actions.setCameraMode('duel', true);
        }
        buildPlayerRosterUI();
        actions.rebuildModel(true);
        actions.buildEventUI();
        actions.updateHud();
      }
      return { id: track.id, name: track.name, team: track.team, frameCount: ds.frames.length, lifeCount: track.lives.length };
    }

    function removePlayer(playerId) {
      if (state.players.length <= 1) return false;
      var idx = -1;
      for (var i = 0; i < state.players.length; i++) {
        if (state.players[i].id === playerId) { idx = i; break; }
      }
      if (idx < 0) return false;
      if (actions.detachVideoFromTrack) actions.detachVideoFromTrack(playerId);
      state.players.splice(idx, 1);
      if (state.targetPlayerId === playerId) state.targetPlayerId = null;
      if (state.activePlayerId === playerId) {
        state.currentIndex = 0;
        activatePlayerTrack(state.players[0]);
      } else {
        actions.ensureTargetPlayerValid();
        if (state.players.length < 2 && state.colorMode === 'team') {
          state.colorMode = 'speed';
          if (els.colorModeSelect) els.colorModeSelect.value = 'speed';
        }
        if (state.players.length < 2 && state.aglPanelMode === 'range') {
          actions.setAglPanelMode('agl');
        }
        buildPlayerRosterUI();
        actions.rebuildModel(true);
        actions.buildEventUI();
        actions.updateHud();
      }
      return true;
    }

    function setPlayerTeam(playerId, team) {
      if (team !== 'ally' && team !== 'enemy' && team !== 'neutral') return false;
      var tr = getTrackById(playerId);
      if (!tr) return false;
      tr.team = team;
      tr.teamUserSet = true;
      buildPlayerRosterUI();
      actions.rebuildModel(false);
      actions.recomputeDuelDebrief();
      actions.buildEventUI();
      actions.updateHud();
      return true;
    }

    function setPlayerVisible(playerId, visible) {
      var tr = getTrackById(playerId);
      if (!tr) return false;
      if (tr.id === state.activePlayerId && !visible) return false;
      tr.visible = Boolean(visible);
      actions.ensureTargetPlayerValid();
      buildPlayerRosterUI();
      actions.rebuildModel(false);
      actions.recomputeDuelDebrief();
      actions.buildEventUI();
      actions.updateHud();
      return true;
    }

    function setPlayerTimeOffset(playerId, offsetMs) {
      var tr = getTrackById(playerId);
      if (!tr) return false;
      var val = Number(offsetMs);
      tr.timeOffsetMs = isFinite(val) ? Math.max(-60000, Math.min(60000, Math.round(val))) : 0;
      buildPlayerRosterUI();
      actions.syncMultiTrackRenderState(false);
      actions.recomputeDuelDebrief();
      actions.buildEventUI();
      actions.updateHud();
      return true;
    }

    function setTargetPlayer(playerId) {
      for (var mi = 0; mi < state.players.length; mi++) state.players[mi]._manualTarget = false;
      if (playerId === null || playerId === undefined || playerId === '') {
        state.targetPlayerId = null;
      } else {
        var tr = getTrackById(playerId);
        if (!tr || tr.id === state.activePlayerId) return false;
        tr._manualTarget = true;
        state.targetPlayerId = tr.id;
      }
      buildPlayerRosterUI();
      actions.syncMultiTrackRenderState(false);
      actions.recomputeDuelDebrief();
      actions.updateHud();
      return true;
    }

    function setBattlelogScope(scope) {
      if (scope !== 'all' && scope !== 'ally' && scope !== 'enemy' && scope !== 'pov') return;
      state.battlelogScope = scope;
      if (els.battlelogScopeBar) {
        var btns = els.battlelogScopeBar.querySelectorAll('.ev-scope-btn');
        for (var i = 0; i < btns.length; i++) {
          if (btns[i].getAttribute('data-ev-scope') === scope) btns[i].classList.add('active');
          else btns[i].classList.remove('active');
        }
      }
      actions.buildEventUI();
    }

    function autoSyncCombatHits() {
      var ref = getActivePlayerTrack();
      var tgt = state.targetPlayerId ? getTrackById(state.targetPlayerId) : null;
      if (!ref || !tgt || !global.ScReplayParser.suggestCombatAutoOffset) {
        if (els.spatialStatusBadge) {
          els.spatialStatusBadge.textContent = i18n('sess_sync_no_target');
          els.spatialStatusBadge.classList.remove('hidden');
        }
        return { ok: false, reason: 'missing_target' };
      }
      var res = global.ScReplayParser.suggestCombatAutoOffset(ref, tgt, state.camConvention);
      if (res && res.ok) {
        tgt.timeOffsetMs = res.offsetMs;
        buildPlayerRosterUI();
        actions.syncMultiTrackRenderState(false);
        actions.recomputeDuelDebrief();
        actions.buildEventUI();
        actions.updateHud();
        if (els.spatialStatusBadge) {
          els.spatialStatusBadge.textContent = 'Combat Auto-Sync aligned ' + tgt.name + ' (offset ' + res.offsetMs + 'ms, mean off-bore ' + res.meanOffBoreDeg.toFixed(1) + '\u00b0 on ' + res.hitSampleCount + ' hit(s))';
          els.spatialStatusBadge.classList.remove('hidden');
        }
      } else if (els.spatialStatusBadge) {
        els.spatialStatusBadge.textContent = i18n('sess_sync_no_hits');
        els.spatialStatusBadge.classList.remove('hidden');
      }
      return res;
    }

    function autoSyncSameShipCrew() {
      var ref = getActivePlayerTrack();
      if (!ref || state.players.length < 2) return { ok: false, syncedCount: 0, results: [] };
      // Align shared high-precision clocks first so clockShiftMs / clockAlignTier are fresh for all tracks
      var clkRes = global.ScReplayParser.alignTracksToReferenceClock
        ? global.ScReplayParser.alignTracksToReferenceClock(state.players, ref.id)
        : null;
      var results = [];
      var syncedCount = 0;
      for (var i = 0; i < state.players.length; i++) {
        var tr = state.players[i];
        if (tr.id === ref.id) continue;
        var res = global.ScReplayParser.detectSameShipAutoOffset(ref, tr, state.frameName);
        if (res && res.ok) {
          tr.timeOffsetMs = res.offsetMs;
          syncedCount++;
          results.push({ id: tr.id, name: tr.name, mode: 'same_ship', offsetMs: res.offsetMs, meanErrorM: res.meanErrorM });
        }
      }
      if (syncedCount > 0) {
        buildPlayerRosterUI();
        actions.syncMultiTrackRenderState(false);
        actions.recomputeDuelDebrief();
        actions.buildEventUI();
        actions.updateHud();
        if (els.spatialStatusBadge) {
          els.spatialStatusBadge.textContent = 'Auto-Sync aligned ' + syncedCount + ' crew track(s) (offset ' + results[0].offsetMs + 'ms, err ' + results[0].meanErrorM.toFixed(1) + 'm)';
          els.spatialStatusBadge.classList.remove('hidden');
        }
        return { ok: true, syncedCount: syncedCount, results: results };
      }
      // Tier 2: Shared high-precision clock alignment (grpc_game_time / backend / sntp)
      if (clkRes && clkRes.highPrecision && clkRes.otherCount > 0) {
        buildPlayerRosterUI();
        actions.syncMultiTrackRenderState(false);
        actions.recomputeDuelDebrief();
        actions.buildEventUI();
        actions.updateHud();
        var clkLbl = clkRes.tier === 'grpc_game_time' ? 'gRPC' : clkRes.tier;
        if (els.spatialStatusBadge) {
          els.spatialStatusBadge.textContent = 'Auto-Sync: horloge partag\u00e9e ' + clkLbl + ' (\u00b1' + Math.round(clkRes.maxShiftMs) + ' ms)';
          els.spatialStatusBadge.classList.remove('hidden');
        }
        var clkResults = [];
        for (var ci = 0; ci < state.players.length; ci++) {
          var ctr = state.players[ci];
          if (ctr.id !== ref.id) {
            clkResults.push({ id: ctr.id, name: ctr.name, mode: 'shared_clock', tier: clkRes.tier, offsetMs: ctr.timeOffsetMs || 0, clockShiftMs: ctr.clockShiftMs || 0 });
          }
        }
        return { ok: true, mode: 'shared_clock', tier: clkRes.tier, syncedCount: clkRes.otherCount, maxShiftMs: clkRes.maxShiftMs, results: clkResults };
      }
      // Tier 3 Fallback: cross-ship combat hit alignment when target exists
      var cRes = autoSyncCombatHits();
      if (cRes && cRes.ok) {
        var tgt = state.targetPlayerId ? getTrackById(state.targetPlayerId) : null;
        return {
          ok: true,
          syncedCount: 1,
          mode: 'combat_hits',
          results: [{ id: tgt ? tgt.id : state.targetPlayerId, name: tgt ? tgt.name : '', mode: 'combat_hits', offsetMs: cRes.offsetMs, meanOffBoreDeg: cRes.meanOffBoreDeg }]
        };
      }
      return { ok: false, syncedCount: 0, results: [], combatReason: cRes ? cRes.reason : 'none' };
    }

    function selectPlayer(playerId) {
      var found = getTrackById(playerId);
      if (!found) return false;
      if (found.id === state.activePlayerId) return true;
      var prevShift = (found && isFinite(found.clockShiftMs)) ? found.clockShiftMs : 0;
      var keepMasterMs = (state.masterTimeMs !== null && isFinite(state.masterTimeMs))
        ? (state.masterTimeMs - prevShift)
        : (state.dataset && state.dataset.frames[state.currentIndex]
          ? (state.dataset.frames[state.currentIndex].syncTimeMs + ((getActivePlayerTrack() && getActivePlayerTrack().timeOffsetMs) || 0) - prevShift)
          : 0);
      var wasPlaying = state.playing;
      var ok = activatePlayerTrack(found, { preserveMasterTimeMs: keepMasterMs, preserveCamera: true });
      if (wasPlaying && !state.playing) {
        state.playing = true;
        if (els.btnPlayPause) els.btnPlayPause.textContent = 'Pause';
        rt.lastRafTs = null;
        rt.rafId = window.requestAnimationFrame(actions.rafTick);
      }
      return ok;
    }

    function getPlayers() {
      var out = [];
      for (var i = 0; i < state.players.length; i++) {
        var tr = state.players[i];
        out.push({
          id: tr.id,
          name: tr.name,
          team: tr.team,
          visible: tr.visible !== false,
          timeOffsetMs: tr.timeOffsetMs || 0,
          filename: tr.filename,
          color: tr.color,
          frameCount: tr.dataset && tr.dataset.frames ? tr.dataset.frames.length : 0,
          lifeCount: tr.lives ? tr.lives.length : 0,
          shipId: tr.shipEntry ? tr.shipEntry.id : null,
          shipName: tr.shipMetrics ? tr.shipMetrics.name : null,
          active: tr.id === state.activePlayerId,
          isTarget: tr.id === state.targetPlayerId
        });
      }
      return out;
    }

    function getLives() {
      var lives = (state.dataset && Array.isArray(state.dataset.lives)) ? state.dataset.lives : [];
      return lives.slice();
    }

    actions.getActiveActorMode = getActiveActorMode;
    actions.buildPlayerRosterUI = buildPlayerRosterUI;
    actions.updatePlayerRosterValues = updatePlayerRosterValues;
    actions.shortLifeShipLabel = shortLifeShipLabel;
    actions.buildLifeSelectorUI = buildLifeSelectorUI;
    actions.updateLifeSelectorHighlight = updateLifeSelectorHighlight;
    actions.selectLife = selectLife;
    actions.findLifeIndexAtFrame = findLifeIndexAtFrame;
    actions.syncAllPlayersActiveLifeAtMasterTime = syncAllPlayersActiveLifeAtMasterTime;
    actions.activatePlayerTrack = activatePlayerTrack;
    actions.addPlayerDataset = addPlayerDataset;
    actions.removePlayer = removePlayer;
    actions.setPlayerTeam = setPlayerTeam;
    actions.setPlayerVisible = setPlayerVisible;
    actions.setPlayerTimeOffset = setPlayerTimeOffset;
    actions.setTargetPlayer = setTargetPlayer;
    actions.setBattlelogScope = setBattlelogScope;
    actions.autoSyncCombatHits = autoSyncCombatHits;
    actions.autoSyncSameShipCrew = autoSyncSameShipCrew;
    actions.selectPlayer = selectPlayer;
    actions.getPlayers = getPlayers;
    actions.getLives = getLives;
  }

  A.attachRoster = attachRoster;
})(window);
