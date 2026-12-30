(function (global) {
  'use strict';

  var A = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});

  function attachIoSessions(ctx) {
    var els = ctx.els;
    var state = ctx.state;
    var U = ctx.utils;
    var i18n = ctx.i18n;
    var actions = ctx.actions;
    var rt = ctx.runtime;
    var shipDb = ctx.renderers.shipDb;
    var renderer3d = ctx.renderers.renderer3d;
    var renderer2d = ctx.renderers.renderer2d;
    var charts = ctx.renderers.charts;

    var escapeHtml = U.escapeHtml;
    var normalizeTeam = U.normalizeTeam || function (t) { return (t === 'ally' || t === 'enemy' || t === 'neutral') ? t : 'neutral'; };
    var fmtNum = U.fmtNum;
    var clampPctInt = U.clampPctInt;
    var isSupportedShipModelsJson = U.isSupportedShipModelsJson;
    var isSupportedShipDbJson = U.isSupportedShipDbJson;
    var isSupportedUnifiedPackJson = U.isSupportedUnifiedPackJson;
    var isGzipBuffer = U.isGzipBuffer;
    var decodeMaybeGzipText = U.decodeMaybeGzipText;
    var isReplayBinFilename = U.isReplayBinFilename;
    var createPlayerTrack = U.createPlayerTrack;
    var runtimeErrors = U.runtimeErrors;

    var SVG_ALLOWED_TAGS = {
      svg: true, g: true, path: true, rect: true, circle: true, ellipse: true,
      line: true, polyline: true, polygon: true, defs: true, clippath: true,
      title: true, desc: true, text: true, tspan: true
    };
    var SVG_ALLOWED_ATTRS = {
      xmlns: true, viewbox: true, width: true, height: true, x: true, y: true,
      x1: true, y1: true, x2: true, y2: true, cx: true, cy: true, r: true, rx: true, ry: true,
      d: true, points: true, transform: true, fill: true, stroke: true, opacity: true,
      'fill-opacity': true, 'fill-rule': true, 'clip-rule': true, 'clip-path': true,
      'stroke-opacity': true, 'stroke-width': true, 'stroke-linecap': true, 'stroke-linejoin': true,
      'stroke-dasharray': true, 'stroke-dashoffset': true, 'font-family': true, 'font-size': true,
      'font-weight': true, 'text-anchor': true, 'dominant-baseline': true,
      id: true, dx: true, dy: true, preserveaspectratio: true, role: true, 'aria-hidden': true
    };

    function cloneSafeSvgNode(srcNode, outDoc) {
      if (!srcNode) return null;
      if (srcNode.nodeType === 3) {
        return outDoc.createTextNode(srcNode.nodeValue || '');
      }
      if (srcNode.nodeType !== 1) return null;
      var tag = String(srcNode.localName || srcNode.tagName || '').toLowerCase();
      if (!SVG_ALLOWED_TAGS[tag]) return null;
      var el = outDoc.createElementNS('http://www.w3.org/2000/svg', tag === 'clippath' ? 'clipPath' : tag);
      var attrs = srcNode.attributes;
      if (attrs) {
        for (var i = 0; i < attrs.length; i++) {
          var a = attrs[i];
          var name = String(a.name || '').toLowerCase();
          if (!SVG_ALLOWED_ATTRS[name]) continue;
          var val = String(a.value || '');
          var low = val.toLowerCase();
          if (low.indexOf('javascript:') >= 0 || low.indexOf('vbscript:') >= 0 || low.indexOf('data:') >= 0 || low.indexOf('url(') >= 0) {
            continue;
          }
          el.setAttribute(a.name, val);
        }
      }
      var kids = srcNode.childNodes;
      if (kids) {
        for (var j = 0; j < kids.length; j++) {
          var cleanKid = cloneSafeSvgNode(kids[j], outDoc);
          if (cleanKid) el.appendChild(cleanKid);
        }
      }
      return el;
    }

    function sanitizeOfflineSvg(svgText) {
      var raw = String(svgText || '').trim();
      if (!raw || typeof DOMParser !== 'function' || typeof XMLSerializer !== 'function') {
        return '';
      }
      var doc;
      try {
        doc = new DOMParser().parseFromString(raw, 'image/svg+xml');
      } catch (_err) {
        return '';
      }
      if (!doc || !doc.documentElement) return '';
      if (doc.getElementsByTagName('parsererror').length > 0) return '';
      var rootTag = String(doc.documentElement.localName || doc.documentElement.tagName || '').toLowerCase();
      if (rootTag !== 'svg') return '';
      var outDoc = document.implementation.createDocument('http://www.w3.org/2000/svg', 'svg', null);
      var cleanRoot = cloneSafeSvgNode(doc.documentElement, outDoc);
      if (!cleanRoot) return '';
      if (!cleanRoot.getAttribute('xmlns')) {
        cleanRoot.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      }
      outDoc.replaceChild(cleanRoot, outDoc.documentElement);
      return new XMLSerializer().serializeToString(cleanRoot);
    }

    function updateFloorplanBadge() {
      var fp = state.floorplan;
      if (els.floorplanBadge) {
        if (fp) {
          els.floorplanBadge.textContent = 'Floorplan: ' + String(fp.name || 'Loaded').slice(0, 18) + ' (' + fp.decks.length + 'd)';
          els.floorplanBadge.classList.add('loaded');
        } else {
          els.floorplanBadge.textContent = 'Floorplan: Off';
          els.floorplanBadge.classList.remove('loaded');
        }
      }
      if (els.btnClearFloorplan) {
        if (fp) els.btnClearFloorplan.classList.remove('hidden');
        else els.btnClearFloorplan.classList.add('hidden');
      }
    }

    function normalizeFloorplanObject(raw, filename) {
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.decks) || !raw.decks.length) {
        throw new Error('Invalid apsil_floorplan/1 descriptor (missing decks[]).');
      }
      var decks = [];
      for (var i = 0; i < raw.decks.length; i++) {
        var d = raw.decks[i] || {};
        var cleanSvg = null;
        var svgDataUrl = null;
        if (typeof d.svg === 'string' && d.svg.trim().length > 0) {
          cleanSvg = sanitizeOfflineSvg(d.svg);
          svgDataUrl = cleanSvg ? ('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cleanSvg)) : null;
        } else if (typeof d.svgDataUrl === 'string' && d.svgDataUrl.indexOf('data:image/svg+xml') === 0) {
          var commaIdx = d.svgDataUrl.indexOf(',');
          if (commaIdx > 0) {
            var meta = d.svgDataUrl.slice(0, commaIdx).toLowerCase();
            var rawPayload = d.svgDataUrl.slice(commaIdx + 1);
            try {
              var decodedSvg = '';
              if (meta.indexOf(';base64') >= 0) {
                var cleanB64 = rawPayload.replace(/\s+/g, '');
                if (!cleanB64.length || (cleanB64.length % 4) !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(cleanB64)) {
                  throw new Error('Invalid base64 SVG data URL');
                }
                decodedSvg = atob(cleanB64);
              } else {
                decodedSvg = decodeURIComponent(rawPayload);
              }
              cleanSvg = sanitizeOfflineSvg(decodedSvg);
              svgDataUrl = cleanSvg ? ('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cleanSvg)) : null;
            } catch (_svgErr) {
              cleanSvg = null;
              svgDataUrl = null;
            }
          }
        }
        var dk = {
          label: String(d.label || ('Deck ' + (i + 1))),
          zMin: (typeof d.zMin === 'number' && isFinite(d.zMin)) ? d.zMin : -100,
          zMax: (typeof d.zMax === 'number' && isFinite(d.zMax)) ? d.zMax : 100,
          walls: Array.isArray(d.walls) ? d.walls : [],
          rooms: Array.isArray(d.rooms) ? d.rooms : [],
          bounds: (d.bounds && typeof d.bounds === 'object') ? d.bounds : { minX: -40, maxX: 40, minY: -40, maxY: 40 },
          cleanSvg: cleanSvg,
          svgDataUrl: svgDataUrl,
          _img: null
        };
        if (svgDataUrl && typeof Image === 'function') {
          var img = new Image();
          img.onload = function () { if (actions.renderActiveViewport) actions.renderActiveViewport(); };
          img.src = svgDataUrl;
          dk._img = img;
        }
        decks.push(dk);
      }
      return {
        schema: 'apsil_floorplan/1',
        name: String(raw.name || filename || 'floorplan'),
        shipKey: raw.shipKey || null,
        zoneMatch: raw.zoneMatch || null,
        calibration: (raw.calibration && typeof raw.calibration === 'object') ? raw.calibration : null,
        decks: decks
      };
    }

    function loadFloorplanObject(obj, filename) {
      var fp = normalizeFloorplanObject(obj, filename);
      state.floorplan = fp;
      if (renderer2d && typeof renderer2d.setFloorplan === 'function') renderer2d.setFloorplan(fp);
      updateFloorplanBadge();
      if (actions.renderActiveViewport) actions.renderActiveViewport();
      return { ok: true, name: fp.name, deckCount: fp.decks.length, firstDeckCleanSvg: fp.decks[0] ? fp.decks[0].cleanSvg : null };
    }

    function loadFloorplanSvgText(svgText, filename, boundsOpt) {
      var b = boundsOpt;
      if (!b && state.model && state.model.bounds && state.model.bounds.validPointCount > 0) {
        var mb = state.model.bounds;
        var orig = state.model.origin || { x: 0, y: 0, z: 0 };
        b = { minX: mb.minX + orig.x - 5, maxX: mb.maxX + orig.x + 5, minY: mb.minY + orig.y - 5, maxY: mb.maxY + orig.y + 5 };
      }
      return loadFloorplanObject({
        schema: 'apsil_floorplan/1',
        name: filename || 'floorplan.svg',
        decks: [{ label: 'Deck 1', zMin: -1000, zMax: 1000, svg: String(svgText || ''), bounds: b || { minX: -40, maxX: 40, minY: -40, maxY: 40 } }]
      }, filename);
    }

    function clearFloorplan() {
      state.floorplan = null;
      if (renderer2d && typeof renderer2d.setFloorplan === 'function') renderer2d.setFloorplan(null);
      updateFloorplanBadge();
      if (actions.renderActiveViewport) actions.renderActiveViewport();
      return true;
    }

    function getFloorplanStatus() {
      return state.floorplan ? { loaded: true, name: state.floorplan.name, deckCount: state.floorplan.decks.length } : { loaded: false, name: null, deckCount: 0 };
    }

    function detectJsonKind(cleanText) {
      if (!cleanText) return 'unknown';
      if (cleanText.indexOf('apsil_debrief_package/1') >= 0) return 'debrief_package';
      if (cleanText.indexOf('apsil_session/1') >= 0) return 'session';
      if (cleanText.indexOf('apsil_floorplan/1') >= 0) return 'floorplan';
      if (isSupportedUnifiedPackJson(cleanText)) return 'unified_pack';
      if (isSupportedShipModelsJson(cleanText)) return 'ship_models';
      if (isSupportedShipDbJson(cleanText)) return 'ship_db';
      return 'jsonl';
    }

    function rafTick(ts) {
      if (!state.playing) return;
      if (rt.lastRafTs !== null) {
        var rawDt = ts - rt.lastRafTs;
        // Mode Eco: cap loop to ~60 FPS
        if (state.videoEcoMode && rawDt < 15.5) {
          rt.rafId = window.requestAnimationFrame(rafTick);
          return;
        }
        var dtMs = Math.min(250, Math.max(0, rawDt));
        actions.stepPlaybackMs(dtMs);
      }
      rt.lastRafTs = ts;
      if (state.playing) {
        rt.rafId = window.requestAnimationFrame(rafTick);
      }
    }

    function play() {
      if (!state.dataset || state.dataset.frames.length <= 1) return;
      if (state.currentIndex >= state.dataset.frames.length - 1) {
        actions.seek(0);
      }
      if (state.playing) return;
      var frames = state.dataset.frames;
      var idx = Math.max(0, Math.min(frames.length - 1, state.currentIndex));
      if (state.masterTimeMs === null || !isFinite(state.masterTimeMs)) {
        var aTr = U.getActivePlayerTrack ? U.getActivePlayerTrack() : null;
        state.masterTimeMs = frames[idx].syncTimeMs + ((aTr && aTr.timeOffsetMs) || 0);
        rt.simElapsedSec = frames[idx].relTimeSec || 0;
      }
      state.playing = true;
      els.btnPlayPause.textContent = 'Pause';
      rt.lastRafTs = null;
      if (actions.syncVideoPlayback) actions.syncVideoPlayback(true);
      rt.rafId = window.requestAnimationFrame(rafTick);
    }

    function pause() {
      var wasPlaying = Boolean(state.playing);
      state.playing = false;
      els.btnPlayPause.textContent = 'Play';
      if (rt.rafId !== null) {
        window.cancelAnimationFrame(rt.rafId);
        rt.rafId = null;
      }
      rt.lastRafTs = null;
      if (actions.syncVideoPlayback) actions.syncVideoPlayback(false);
      if ((wasPlaying || rt.subFrameActive) && state.dataset && state.dataset.frames && state.dataset.frames.length) {
        var snapIdx = Math.max(0, Math.min(state.dataset.frames.length - 1, state.currentIndex));
        state.currentIndex = snapIdx;
        rt.simElapsedSec = state.dataset.frames[snapIdx].relTimeSec;
        rt.subFrameActive = false;
        state.preserveMasterOnSync = false;
        rt._lastPlaybackDomMs = 0;
        rt._lastPlaybackChartMs = 0;
        if (actions.syncMultiTrackRenderState) actions.syncMultiTrackRenderState(false, true);
        if (actions.renderActiveViewport) actions.renderActiveViewport();
        if (charts && charts.setFrameIndex) charts.setFrameIndex(snapIdx);
        if (actions.updateTimelineUI) actions.updateTimelineUI();
        if (actions.updateHud) actions.updateHud();
        if (actions.updatePlayerRosterValues) actions.updatePlayerRosterValues();
        if (state.sidebarTab === 'ship' && actions.renderShipCicPanel) actions.renderShipCicPanel();
      }
    }

    function togglePlay() {
      if (state.playing) pause();
      else play();
    }

    function reportIoError(prefixFr, prefixEn, err) {
      var fr = state.language === 'fr';
      var detail = (err && err.message) ? err.message : String(err || (fr ? 'erreur inconnue' : 'unknown error'));
      var msg = (fr ? prefixFr : prefixEn) + ': ' + detail;
      runtimeErrors.push(msg);
      if (actions.showFileLoadError) actions.showFileLoadError(msg);
      else if (actions.showNoticeToast) actions.showNoticeToast(msg, 'error');
    }

    function readLocalFile(file) {
      if (!file) return;
      if (A.isVideoFilename && A.isVideoFilename(file.name)) {
        if (!state.players || !state.players.length) {
          reportIoError('Chargez d\'abord un replay (.apreplay / .jsonl) avant d\'attacher une vid\u00e9o locale', 'Load a replay (.apreplay / .jsonl) before attaching a local video', file.name || 'video');
          return;
        }
        if (actions.attachVideoFileToTrack) actions.attachVideoFileToTrack(file, state.activePlayerId);
        return;
      }
      var reader = new FileReader();
      reader.onload = function (ev) {
        var buf = ev && ev.target ? ev.target.result : null;
        if (!buf) {
          reportIoError('Fichier vide ou illisible', 'Empty or unreadable file', file.name || 'unknown');
          return;
        }
        var isBin = (global.ScReplayBinaryDecoder && global.ScReplayBinaryDecoder.isScreplayBuffer(buf)) ||
                    isReplayBinFilename(file.name);
        if (isBin) {
          actions.loadScreplayBuffer(buf, file.name).catch(function () {});
        } else if (/\.svg$/i.test(file.name || '')) {
          try {
            var svgTxt = new TextDecoder('utf-8').decode(new Uint8Array(buf));
            loadFloorplanSvgText(svgTxt, file.name);
          } catch (serr) {
            reportIoError('Échec de chargement du plan SVG', 'Failed to load SVG floorplan', serr);
          }
        } else if (/\.(json|gz|apdebrief)$/i.test(file.name || '') || isGzipBuffer(buf)) {
          decodeMaybeGzipText(buf).then(function (jsonText) {
            var clean = jsonText.charCodeAt(0) === 0xFEFF ? jsonText.slice(1) : jsonText;
            var jKind = detectJsonKind(clean);
            if (jKind === 'debrief_package') {
              actions.importDebriefPackageJson(clean, file.name).catch(function () {});
            } else if (jKind === 'session') {
              actions.importSessionPackJson(clean, file.name).catch(function () {});
            } else if (jKind === 'floorplan') {
              loadFloorplanObject(JSON.parse(clean), file.name || 'floorplan.json');
            } else if (jKind === 'unified_pack') {
              var parsedUnified;
              try {
                parsedUnified = JSON.parse(clean);
              } catch (uerr) {
                reportIoError('Échec de chargement du Data Pack', 'Failed to load Data Pack', uerr);
                return;
              }
              var verifyFn = actions.verifyUnifiedPackTrust || function () { return Promise.resolve({ status: 'unsigned', verified: false, code: 'UNSIGNED', kid: null, signedUtc: null }); };
              var loadUnifiedFn = actions.loadUnifiedPackObjectAsync || function (p, l, t) { return Promise.resolve(actions.loadUnifiedPackObject(p, l, t)); };
              verifyFn(parsedUnified).then(function (trust) {
                if (trust && trust.status === 'invalid') {
                  throw (actions.reportInvalidPackSignature ? actions.reportInvalidPackSignature(trust) : new Error('Invalid pack signature'));
                }
                return loadUnifiedFn(parsedUnified, file.name || 'unified-pack', trust);
              }).then(function () {
                if (state.dataset) {
                  actions.setSidebarTab('ship');
                } else if (els.fileMetaBadge) {
                  els.fileMetaBadge.textContent = i18n('drop_pack_ready') + ' · ' + (file.name || 'unified-pack');
                }
              }).catch(function (uerr) {
                if (uerr && uerr.code === 'PACK_LOAD_ABORTED') return;
                reportIoError('Échec de chargement du Data Pack', 'Failed to load Data Pack', uerr);
              });
            } else if (jKind === 'ship_models' && global.ScReplayShipModels && typeof global.ScReplayShipModels.loadFromFileList === 'function') {
              var parsedModels;
              try {
                parsedModels = JSON.parse(clean);
              } catch (pmErr) {
                reportIoError('Échec de lecture ShipModels JSON', 'Failed to parse ShipModels JSON', pmErr);
                return;
              }
              global.ScReplayShipModels.loadFromFileList([{ name: file.name || 'shipmodels.json', data: parsedModels }]).then(function () {
                actions.refreshAfterShipModelsChange();
              }).catch(function (err) {
                reportIoError('Échec de chargement ShipModels', 'Failed to load ShipModels JSON', err);
              });
            } else if (jKind === 'ship_db' && shipDb) {
              var parsedDb;
              try {
                parsedDb = JSON.parse(clean);
              } catch (pdErr) {
                reportIoError('Échec de lecture ShipDB JSON', 'Failed to parse ShipDB JSON', pdErr);
                return;
              }
              shipDb.loadFromFileList([{ name: file.name || 'shipdb.json', data: parsedDb }]).then(function () {
                state.manualShipOverrideId = null;
                state.activeShipLookupKey = null;
                var curF = (state.dataset && state.dataset.frames[state.currentIndex]) ? state.dataset.frames[state.currentIndex] : null;
                actions.resolveActiveShipForFrame(curF, true);
                actions.setSidebarTab('ship');
              }).catch(function (err) {
                reportIoError('Échec de chargement ShipDB', 'Failed to load ShipDB JSON', err);
              });
            } else if (/\.json$/i.test(file.name || '')) {
              actions.loadJsonlText(clean, file.name);
            } else {
              throw new Error(state.language === 'fr'
                ? 'Fichier compressé non reconnu (attendu : apsil_unified_pack/1, ShipDB, ShipModels ou .apsil-session.json.gz).'
                : 'Unrecognized compressed file (expected apsil_unified_pack/1, ShipDB, ShipModels or .apsil-session.json.gz).');
            }
          }).catch(function (gerr) {
            reportIoError('Échec de lecture du fichier / Data Pack', 'Failed to read file / Data Pack', gerr);
          });
        } else {
          try {
            var text = new TextDecoder('utf-8').decode(new Uint8Array(buf));
            actions.loadJsonlText(text, file.name);
          } catch (terr) {
            reportIoError('Échec de lecture JSONL', 'Failed to read JSONL', terr);
          }
        }
      };
      reader.onerror = function () {
        reportIoError('Échec de lecture du fichier', 'Failed to read file', file.name || 'unknown');
      };
      reader.readAsArrayBuffer(file);
    }

    function readLocalFileToDataset(file) {
      if (file && A.isVideoFilename && A.isVideoFilename(file.name)) {
        return Promise.resolve({ __isVideoFile: true, file: file, name: file.name });
      }
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function (ev) {
          var buf = ev && ev.target ? ev.target.result : null;
          if (!buf) { resolve(null); return; }
          var isBin = (global.ScReplayBinaryDecoder && global.ScReplayBinaryDecoder.isScreplayBuffer(buf)) ||
                      isReplayBinFilename(file.name);
          if (isBin) {
            global.ScReplayParser.parseScreplayBuffer(buf, file.name || 'capture.apreplay').then(function (ds) {
              ds.__rawBuffer = buf;
              resolve(ds);
            }).catch(reject);
          } else if (/\.svg$/i.test(file.name || '')) {
            var svgTxt = new TextDecoder('utf-8').decode(new Uint8Array(buf));
            resolve({ __isFloorplanSvg: true, text: svgTxt, name: file.name });
          } else if (/\.(json|gz|apdebrief)$/i.test(file.name || '') || isGzipBuffer(buf)) {
            decodeMaybeGzipText(buf).then(function (text) {
              var clean = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
              var jKind = detectJsonKind(clean);
              if (jKind === 'debrief_package') {
                resolve({ __isDebriefPackage: true, text: clean, name: file.name });
              } else if (jKind === 'session') {
                resolve({ __isSessionPack: true, text: clean, name: file.name });
              } else if (jKind === 'floorplan') {
                resolve({ __isFloorplanJson: true, text: clean, name: file.name });
              } else if (jKind === 'unified_pack') {
                resolve({ __isUnifiedPack: true, text: clean, name: file.name });
              } else if (jKind === 'ship_models') {
                resolve({ __isShipModels: true, text: clean, name: file.name, file: file });
              } else if (jKind === 'ship_db') {
                resolve({ __isShipDb: true, text: clean, name: file.name, file: file });
              } else {
                var dsJ = global.ScReplayParser.parseJsonl(clean, file.name || 'capture.jsonl');
                dsJ.__rawText = clean;
                resolve(dsJ);
              }
            }).catch(reject);
          } else {
            var textRaw = new TextDecoder('utf-8').decode(new Uint8Array(buf));
            var dsRaw = global.ScReplayParser.parseJsonl(textRaw, file.name || 'capture.jsonl');
            dsRaw.__rawText = textRaw;
            resolve(dsRaw);
          }
        };
        reader.onerror = function () { reject(new Error('Failed to read file: ' + (file.name || 'unknown'))); };
        reader.readAsArrayBuffer(file);
      });
    }

    function countSessionStitchedSegments(sess) {
      if (!sess || !Array.isArray(sess.players)) return 0;
      var total = 0;
      for (var i = 0; i < sess.players.length; i++) {
        var fc = sess.players[i].stitchedFileCount || (sess.players[i].dataset && sess.players[i].dataset.stitchedFileCount) || 1;
        if (fc > 1) total += (fc - 1);
      }
      return total;
    }

    function renderSessionSwitcher() {
      if (!els.sessionSwitcherPopover || !els.sessionSwitcherList) return;
      var sessions = state.sessions || [];
      if (els.sessionSwitcherTitle) els.sessionSwitcherTitle.textContent = i18n('sess_switcher_title');
      if (els.btnSwitcherOpenModal) els.btnSwitcherOpenModal.textContent = i18n('sess_switcher_manage');
      if (els.btnSwitcherImport) els.btnSwitcherImport.textContent = i18n('sess_switcher_import');
      if (els.btnSwitcherAddPlayer) els.btnSwitcherAddPlayer.textContent = i18n('sess_switcher_add_player');
      if (els.sessionSwitcherCount) els.sessionSwitcherCount.textContent = String(sessions.length || (state.dataset ? 1 : 0));
      if (els.sessionSwitcherDedup) {
        if (state.dedupedCount > 0) {
          els.sessionSwitcherDedup.textContent = state.dedupedCount + ' ' + i18n('sess_dedup_short');
          els.sessionSwitcherDedup.classList.remove('hidden');
        } else {
          els.sessionSwitcherDedup.classList.add('hidden');
        }
      }
      if (els.btnSwitcherOpenModal) {
        if (sessions.length > 0) els.btnSwitcherOpenModal.classList.remove('hidden');
        else els.btnSwitcherOpenModal.classList.add('hidden');
      }

      if (!sessions.length) {
        var singleHtml = '';
        if (state.dataset) {
          var sLabel = state.sessionName || state.dataset.filename || 'Replay';
          var sDur = state.dataset.durationSec || 0;
          singleHtml +=
            '<div class="session-switcher-item active is-static">' +
              '<div class="sess-list-title">' + escapeHtml(sLabel) + '</div>' +
              '<div class="sess-list-sub">' + state.players.length + ' player(s) · ' + fmtNum(sDur, 0) + 's · ' + escapeHtml(i18n('sess_switcher_active')) + '</div>' +
            '</div>';
        }
        singleHtml += '<div class="session-switcher-empty">' + escapeHtml(i18n('sess_switcher_empty')) + '</div>';
        els.sessionSwitcherList.innerHTML = singleHtml;
        return;
      }

      var html = '';
      for (var i = 0; i < sessions.length; i++) {
        var s = sessions[i];
        var isAct = s.id === state.activeSessionId;
        var stCount = countSessionStitchedSegments(s);
        var meta = s.players.length + ' player(s) · ' + fmtNum(s.durationSec, 0) + 's' +
          (stCount > 0 ? ' · stitched' : '') +
          (s.hasMissingShard ? ' · shard?' : '');
        html +=
          '<button type="button" class="session-switcher-item' + (isAct ? ' active' : '') + '" data-switch-session-id="' + escapeHtml(s.id) + '" role="menuitem">' +
            '<div class="sess-list-title">' + escapeHtml(s.customName || s.defaultName || s.id) + '</div>' +
            '<div class="sess-list-sub">' + escapeHtml(meta) + '</div>' +
          '</button>';
      }
      els.sessionSwitcherList.innerHTML = html;
      var btns = els.sessionSwitcherList.querySelectorAll('[data-switch-session-id]');
      for (var b = 0; b < btns.length; b++) {
        btns[b].addEventListener('click', function () {
          var sid = this.getAttribute('data-switch-session-id');
          if (sid) selectSession(sid);
          if (actions.closeAllPopovers) actions.closeAllPopovers();
        });
      }
    }

    function updateSessionTopbarControls() {
      var hasMultiSess = state.sessions && state.sessions.length > 0;
      if (els.sessionSelect) {
        if (hasMultiSess && state.sessions.length > 1) {
          var opts = '';
          for (var i = 0; i < state.sessions.length; i++) {
            var s = state.sessions[i];
            var sel = s.id === state.activeSessionId ? ' selected' : '';
            opts += '<option value="' + escapeHtml(s.id) + '"' + sel + '>' + escapeHtml(s.customName || s.defaultName || s.id) + ' (' + s.players.length + ')</option>';
          }
          els.sessionSelect.innerHTML = opts;
          els.sessionSelect.classList.remove('hidden');
        } else {
          els.sessionSelect.classList.add('hidden');
        }
      }
      if (els.btnOpenSessionModal) {
        if (hasMultiSess) els.btnOpenSessionModal.classList.remove('hidden');
        else els.btnOpenSessionModal.classList.add('hidden');
      }
      if (els.crumbSession) {
        els.crumbSession.classList.add('has-sessions');
      }
      if (els.sessionSwitcherPopover && !els.sessionSwitcherPopover.classList.contains('hidden')) {
        renderSessionSwitcher();
      }
    }

    function getSessionById(sessId) {
      if (!state.sessions) return null;
      for (var i = 0; i < state.sessions.length; i++) {
        if (state.sessions[i].id === sessId) return state.sessions[i];
      }
      return null;
    }

    function renderSessionModal() {
      if (!els.sessionModal || !state.sessions || !state.sessions.length) return;
      if (els.sessionDedupNotice) {
        if (state.dedupedCount > 0) {
          els.sessionDedupNotice.textContent = 'Deduplicated ' + state.dedupedCount + ' duplicate capture file(s) (.jsonl/.apreplay pairs — preferred .apreplay).';
          els.sessionDedupNotice.classList.remove('hidden');
        } else {
          els.sessionDedupNotice.classList.add('hidden');
        }
      }
      if (els.sessionModalList) {
        var listHtml = '';
        for (var i = 0; i < state.sessions.length; i++) {
          var s = state.sessions[i];
          var actCls = s.id === state.activeSessionId ? ' active' : '';
          var sSt = countSessionStitchedSegments(s);
          listHtml +=
            '<button type="button" class="sess-list-item' + actCls + '" data-session-id="' + escapeHtml(s.id) + '">' +
              '<div class="sess-list-title">' + escapeHtml(s.customName || s.defaultName) + '</div>' +
              '<div class="sess-list-sub">' + s.players.length + ' player(s) · ' + fmtNum(s.durationSec, 0) + 's' + (sSt > 0 ? ' · +' + sSt + ' seg' : '') + (s.hasMissingShard ? ' · shard?' : '') + '</div>' +
            '</button>';
        }
        els.sessionModalList.innerHTML = listHtml;
        var sBtns = els.sessionModalList.querySelectorAll('[data-session-id]');
        for (var sb = 0; sb < sBtns.length; sb++) {
          sBtns[sb].addEventListener('click', function () {
            var sid = this.getAttribute('data-session-id');
            if (sid) {
              state.activeSessionId = sid;
              renderSessionModal();
            }
          });
        }
      }
      var cur = getSessionById(state.activeSessionId) || state.sessions[0];
      if (!cur) return;
      state.activeSessionId = cur.id;
      if (els.sessionModalSummary) {
        var curSt = countSessionStitchedSegments(cur);
        els.sessionModalSummary.textContent = state.sessions.length + ' session(s) · ' + cur.players.length + ' track(s) · ' + fmtNum(cur.durationSec, 0) + 's' + (curSt > 0 ? ' · ' + curSt + ' stitched' : '');
      }
      if (els.sessionNameInput) {
        els.sessionNameInput.value = cur.customName || cur.defaultName || '';
      }
      if (els.sessionGantt) {
        var span = Math.max(1000, cur.endMs - cur.startMs);
        var spanSec = span / 1000;
        var gHtml =
          '<div class="gantt-axis">' +
            '<span class="gantt-axis-lbl">TIMELINE</span>' +
            '<div class="gantt-axis-ticks"><span>0s</span><span>' + fmtNum(spanSec * 0.5, 0) + 's</span><span>' + fmtNum(spanSec, 0) + 's</span></div>' +
          '</div>';
        for (var gi = 0; gi < cur.players.length; gi++) {
          var gp = cur.players[gi];
          var leftPct = Math.max(0, Math.min(98, ((gp.startMs - cur.startMs) / span) * 100));
          var wPct = Math.max(2, Math.min(100 - leftPct, ((gp.endMs - gp.startMs) / span) * 100));
          var barCls = 'gantt-bar ' + escapeHtml(normalizeTeam(gp.team)) + (gp.include === false ? ' muted' : '');
          gHtml +=
            '<div class="gantt-row">' +
              '<span class="gantt-lbl" title="' + escapeHtml(gp.filename) + '">' + escapeHtml(gp.name) + '</span>' +
              '<div class="gantt-track"><div class="' + barCls + ' u-l-' + clampPctInt(leftPct) + ' u-w-' + clampPctInt(wPct) + '"></div></div>' +
              '<span class="gantt-dur">' + fmtNum(gp.durationSec, 0) + 's</span>' +
            '</div>';
        }
        els.sessionGantt.innerHTML = gHtml;
      }
      if (els.sessionPlayerTableWrap) {
        var tHtml = '<table class="debrief-table"><thead><tr><th>Inc</th><th>Pilot</th><th>Team</th><th>Fmt</th><th>&Delta;t (ms)</th><th>Dur</th></tr></thead><tbody>';
        for (var pi = 0; pi < cur.players.length; pi++) {
          var pl = cur.players[pi];
          var chk = pl.include !== false ? ' checked' : '';
          var fc = pl.stitchedFileCount || (pl.dataset && pl.dataset.stitchedFileCount) || 1;
          var stBadge = fc > 1 ? ' <span class="sess-stitched-pill">&times;' + fc + '</span>' : '';
          var offMs = Math.round(pl.timeOffsetMs || 0);
          tHtml +=
            '<tr>' +
              '<td><input type="checkbox" class="sess-pl-inc" data-idx="' + pi + '"' + chk + '></td>' +
              '<td title="' + escapeHtml(pl.filename) + '">' + escapeHtml(pl.name) + stBadge + '</td>' +
              '<td><select class="sess-pl-team" data-idx="' + pi + '">' +
                '<option value="ally"' + (pl.team === 'ally' ? ' selected' : '') + '>Ally</option>' +
                '<option value="enemy"' + (pl.team === 'enemy' ? ' selected' : '') + '>Enemy</option>' +
                '<option value="neutral"' + (pl.team === 'neutral' ? ' selected' : '') + '>Neutral</option>' +
              '</select></td>' +
              '<td>' + escapeHtml((pl.sourceFormat || 'jsonl').toUpperCase()) + '</td>' +
              '<td><input type="number" class="sess-pl-offset" data-idx="' + pi + '" step="50" min="-60000" max="60000" value="' + offMs + '" aria-label="Time offset in milliseconds"></td>' +
              '<td>' + fmtNum(pl.durationSec, 0) + 's</td>' +
            '</tr>';
        }
        tHtml += '</tbody></table>';
        els.sessionPlayerTableWrap.innerHTML = tHtml;
        var incs = els.sessionPlayerTableWrap.querySelectorAll('.sess-pl-inc');
        for (var ii = 0; ii < incs.length; ii++) {
          incs[ii].addEventListener('change', function () {
            var idx = parseInt(this.getAttribute('data-idx'), 10);
            if (cur.players[idx]) cur.players[idx].include = this.checked;
            renderSessionModal();
          });
        }
        var tms = els.sessionPlayerTableWrap.querySelectorAll('.sess-pl-team');
        for (var ti = 0; ti < tms.length; ti++) {
          tms[ti].addEventListener('change', function () {
            var idx = parseInt(this.getAttribute('data-idx'), 10);
            if (cur.players[idx]) cur.players[idx].team = this.value;
            renderSessionModal();
          });
        }
        var offs = els.sessionPlayerTableWrap.querySelectorAll('.sess-pl-offset');
        for (var oi = 0; oi < offs.length; oi++) {
          offs[oi].addEventListener('change', function () {
            var idx = parseInt(this.getAttribute('data-idx'), 10);
            var v = parseInt(this.value, 10);
            if (cur.players[idx]) {
              cur.players[idx].timeOffsetMs = isFinite(v) ? Math.max(-60000, Math.min(60000, v)) : 0;
              this.value = String(cur.players[idx].timeOffsetMs);
            }
          });
        }
      }
    }

    function openSessionModal() {
      if (!els.sessionModal || !state.sessions || !state.sessions.length) return;
      renderSessionModal();
      els.sessionModal.classList.remove('hidden');
    }

    function closeSessionModal() {
      if (els.sessionModal) els.sessionModal.classList.add('hidden');
    }

    function applySessionObj(sess, options) {
      if (!sess || !Array.isArray(sess.players)) return false;
      var opts = options || {};
      var chosen = sess.players.filter(function (p) { return p && p.include !== false && p.dataset; });
      if (!chosen.length) return false;
      if (actions.closePackChoiceModal) actions.closePackChoiceModal();
      pause();
      if (actions.detachAllVideos) actions.detachAllVideos();
      state.activeSessionId = sess.id;
      actions.setSessionName(sess.customName || sess.defaultName || '');
      state.pendingSessionManifest = null;
      state.players = [];
      state.activePlayerId = null;
      state.targetPlayerId = null;
      state.activeLifeIndex = null;
      state.activePhaseScope = null;
      state.lastEngagement = null;
      state.duelDebrief = null;
      state.currentIndex = 0;

      for (var i = 0; i < chosen.length; i++) {
        var cp = chosen[i];
        var tr = createPlayerTrack(cp.dataset, {
          name: cp.name,
          team: cp.team,
          sourceFormat: cp.sourceFormat,
          rawText: cp.rawText || null,
          rawBuffer: cp.rawBuffer || null
        });
        if (typeof cp.timeOffsetMs === 'number' && isFinite(cp.timeOffsetMs)) {
          tr.timeOffsetMs = Math.max(-60000, Math.min(60000, Math.round(cp.timeOffsetMs)));
        }
        state.players.push(tr);
      }
      if (state.players.length >= 2) {
        state.colorMode = 'team';
        if (els.colorModeSelect) els.colorModeSelect.value = 'team';
        var sessTotalFrames = 0;
        for (var sf = 0; sf < state.players.length; sf++) {
          sessTotalFrames += (state.players[sf].dataset && state.players[sf].dataset.frames) ? state.players[sf].dataset.frames.length : 0;
        }
        var sessPCount = state.players.length;
        var sessTargetWin = sessPCount >= 12 ? 8 : (sessPCount >= 6 ? 12 : ((sessPCount >= 4 || sessTotalFrames >= 4000) ? 20 : 0));
        if (sessTargetWin > 0 && state.activeLens !== 'race') {
          if (!state.userTouchedTrailWindow && (state.trailWindowSec === 0 || state.trailWindowSec > sessTargetWin) && actions.setTrailWindowSec) {
            actions.setTrailWindowSec(sessTargetWin, true);
          }
          if (!state.userTouchedTrailStyle && state.trailStyle === 'ribbon' && actions.setTrailStyle) {
            actions.setTrailStyle('line', true);
          }
          if (sessPCount >= 6 && !state.userTouchedFovScope && state.fovScope === 'all' && actions.setFovScope) {
            actions.setFovScope('pov_target', true);
          }
        }
      }
      if (state.players.length >= 3) {
        state.rosterCompact = true;
      }
      actions.activatePlayerTrack(state.players[0]);
      if (opts.autoSync) {
        actions.autoSyncSameShipCrew();
      }
      updateSessionTopbarControls();
      return true;
    }

    function selectSession(sessId) {
      var found = getSessionById(sessId);
      if (!found) return false;
      if (state.activePreset === 'auto') {
        state.userTouchedCameraMode = false;
        state.userTouchedTrailWindow = false;
        state.userTouchedFovScope = false;
        state.userTouchedColorMode = false;
      }
      return applySessionObj(found, {});
    }

    function normalizeCaptureEntry(item) {
      if (!item) return null;
      var ds = item.dataset || item;
      if (!ds || !Array.isArray(ds.frames)) return null;
      return {
        dataset: ds,
        rawText: item.rawText || ds.__rawText || null,
        rawBuffer: item.rawBuffer || ds.__rawBuffer || null,
        sourceFormat: item.sourceFormat || ds.sourceFormat || 'jsonl',
        filename: item.filename || ds.filename || ''
      };
    }

    function getDatasetPlayerKey(ds) {
      var pName = '';
      if (ds && ds.frames) {
        for (var i = 0; i < ds.frames.length; i++) {
          if (ds.frames[i] && ds.frames[i].identity && ds.frames[i].identity.player_name) {
            pName = String(ds.frames[i].identity.player_name).trim();
            break;
          }
        }
      }
      if (!pName && ds && ds.filename) pName = ds.filename.replace(/\.(jsonl|apreplay|txt)$/i, '');
      return (pName || 'player').toLowerCase();
    }

    function getDatasetBoundsMeta(ds) {
      var tb = (ds && ds.timeBounds) ? ds.timeBounds : { startMs: 0, endMs: 0 };
      return {
        startMs: (typeof tb.startMs === 'number' && isFinite(tb.startMs)) ? tb.startMs : 0,
        endMs: (typeof tb.endMs === 'number' && isFinite(tb.endMs)) ? tb.endMs : 0,
        shardId: (ds && ds.dominantShardId) ? ds.dominantShardId : null,
        frameCount: (ds && Array.isArray(ds.frames)) ? ds.frames.length : 0
      };
    }

    function isExactDuplicateCaptureEntry(a, b) {
      if (!a || !b || !a.dataset || !b.dataset) return false;
      var am = getDatasetBoundsMeta(a.dataset);
      var bm = getDatasetBoundsMeta(b.dataset);
      var af = (a.filename || a.dataset.filename || '').toLowerCase();
      var bf = (b.filename || b.dataset.filename || '').toLowerCase();
      return af === bf &&
        (a.sourceFormat || a.dataset.sourceFormat || 'jsonl') === (b.sourceFormat || b.dataset.sourceFormat || 'jsonl') &&
        Math.abs(am.startMs - bm.startMs) < 1 &&
        Math.abs(am.endMs - bm.endMs) < 1 &&
        am.frameCount === bm.frameCount;
    }

    function getSessionPlayerSignature(players) {
      if (!Array.isArray(players)) return '';
      var parts = [];
      for (var i = 0; i < players.length; i++) {
        var p = players[i];
        if (!p || !p.dataset) continue;
        var m = getDatasetBoundsMeta(p.dataset);
        var pk = getDatasetPlayerKey(p.dataset);
        var sc = p.stitchedFileCount || p.dataset.stitchedFileCount || 1;
        parts.push(pk + ':' + Math.round(m.startMs / 1000) + ':' + sc);
      }
      parts.sort();
      return parts.join('|');
    }

    function matchManifestPendingEntry(entry, pm) {
      if (!entry || !entry.dataset || !pm || !Array.isArray(pm.entries)) return false;
      var fn = (entry.filename || entry.dataset.filename || '').toLowerCase();
      var pk = getDatasetPlayerKey(entry.dataset);
      for (var i = 0; i < pm.entries.length; i++) {
        var pe = pm.entries[i];
        if (!pe) continue;
        if (pe.filename && fn && pe.filename.toLowerCase() === fn) return true;
        if (pe.name && pk && pe.name.toLowerCase() === pk) return true;
      }
      return false;
    }

    function loadBatchDatasets(entries, options) {
      var opts = options || {};
      if (!Array.isArray(entries) || !entries.length) return { sessions: [], dedupedCount: 0 };
      var normEntries = [];
      for (var ni = 0; ni < entries.length; ni++) {
        var ne = normalizeCaptureEntry(entries[ni]);
        if (ne) normEntries.push(ne);
      }
      if (!normEntries.length) return { sessions: [], dedupedCount: 0 };
      if (!global.ScReplayParser.clusterCaptureDatasets) {
        actions.applyLoadedDataset(normEntries[0].dataset);
        for (var fb = 1; fb < normEntries.length; fb++) actions.addPlayerDataset(normEntries[fb].dataset, { select: false });
        return { sessions: [], dedupedCount: 0 };
      }
      state.captureEntries = normEntries;
      var res = global.ScReplayParser.clusterCaptureDatasets(state.captureEntries);
      state.sessions = res.sessions || [];
      state.dedupedCount = res.dedupedCount || 0;
      if (!state.sessions.length) return res;
      state.activeSessionId = state.sessions[0].id;
      applySessionObj(state.sessions[0], {});
      updateSessionTopbarControls();
      if (opts.openModalIfNeeded !== false && (state.sessions.length > 1 || state.sessions[0].players.length >= 3 || state.dedupedCount > 0)) {
        openSessionModal();
      }
      return res;
    }

    function appendBatchDatasets(newEntries, options) {
      var opts = options || {};
      if (!Array.isArray(newEntries) || !newEntries.length) {
        return { sessions: state.sessions || [], dedupedCount: state.dedupedCount || 0, createdSessionCount: 0 };
      }
      var incoming = [];
      for (var i = 0; i < newEntries.length; i++) {
        var ne = normalizeCaptureEntry(newEntries[i]);
        if (ne) incoming.push(ne);
      }
      if (!incoming.length) {
        return { sessions: state.sessions || [], dedupedCount: state.dedupedCount || 0, createdSessionCount: 0 };
      }

      if (state.pendingSessionManifest && state.pendingSessionManifest.entries && state.pendingSessionManifest.entries.length) {
        var remaining = [];
        for (var mi = 0; mi < incoming.length; mi++) {
          if (matchManifestPendingEntry(incoming[mi], state.pendingSessionManifest)) {
            actions.addPlayerDataset(incoming[mi].dataset, {
              select: false,
              rawText: incoming[mi].rawText,
              rawBuffer: incoming[mi].rawBuffer,
              sourceFormat: incoming[mi].sourceFormat
            });
          } else {
            remaining.push(incoming[mi]);
          }
        }
        incoming = remaining;
        if (!incoming.length) {
          return { sessions: state.sessions || [], dedupedCount: state.dedupedCount || 0, activeSessionId: state.activeSessionId, createdSessionCount: 0 };
        }
      }

      if (!state.dataset && (!state.sessions || !state.sessions.length)) {
        if (incoming.length >= 2) {
          var lb = loadBatchDatasets(incoming, opts);
          return {
            sessions: lb.sessions || [],
            dedupedCount: lb.dedupedCount || 0,
            activeSessionId: state.activeSessionId,
            createdSessionCount: (lb.sessions || []).length
          };
        }
        actions.applyLoadedDataset(incoming[0].dataset);
        return { sessions: state.sessions || [], dedupedCount: 0, activeSessionId: state.activeSessionId, createdSessionCount: 0 };
      }

      if (!global.ScReplayParser.clusterCaptureDatasets) {
        for (var fb = 0; fb < incoming.length; fb++) {
          actions.addPlayerDataset(incoming[fb].dataset, {
            select: false,
            rawText: incoming[fb].rawText,
            rawBuffer: incoming[fb].rawBuffer,
            sourceFormat: incoming[fb].sourceFormat
          });
        }
        return { sessions: state.sessions || [], dedupedCount: state.dedupedCount || 0, activeSessionId: state.activeSessionId, createdSessionCount: 0 };
      }

      var prevSessionCount = (state.sessions && state.sessions.length) ? state.sessions.length : (state.dataset ? 1 : 0);
      var prevDeduped = state.dedupedCount || 0;
      var playerPrefs = Object.create(null);
      var prevSessionMeta = [];
      var activeStartMs = Infinity;
      var activeEndMs = -Infinity;
      var activeShardId = null;
      var activePlayerKey = null;
      var prevActivePlayerSig = getSessionPlayerSignature(state.players);

      if (state.sessions && state.sessions.length) {
        for (var si = 0; si < state.sessions.length; si++) {
          var sOld = state.sessions[si];
          var wasAct = (sOld.id === state.activeSessionId);
          prevSessionMeta.push({
            customName: sOld.customName || '',
            startMs: typeof sOld.startMs === 'number' ? sOld.startMs : 0,
            endMs: typeof sOld.endMs === 'number' ? sOld.endMs : 0,
            shardId: sOld.shardId || null,
            wasActive: wasAct
          });
          if (wasAct) {
            activeStartMs = typeof sOld.startMs === 'number' ? sOld.startMs : Infinity;
            activeEndMs = typeof sOld.endMs === 'number' ? sOld.endMs : -Infinity;
            activeShardId = sOld.shardId || null;
          }
          if (Array.isArray(sOld.players)) {
            for (var sp = 0; sp < sOld.players.length; sp++) {
              var oldP = sOld.players[sp];
              if (!oldP || !oldP.dataset) continue;
              var opMeta = getDatasetBoundsMeta(oldP.dataset);
              var opKey = getDatasetPlayerKey(oldP.dataset) + '|' + Math.round(opMeta.startMs / 2000);
              playerPrefs[opKey] = {
                name: oldP.name,
                team: normalizeTeam(oldP.team),
                timeOffsetMs: oldP.timeOffsetMs || 0,
                include: oldP.include !== false
              };
            }
          }
        }
      }

      if (Array.isArray(state.players)) {
        for (var pi = 0; pi < state.players.length; pi++) {
          var lp = state.players[pi];
          if (!lp || !lp.dataset) continue;
          var lpMeta = getDatasetBoundsMeta(lp.dataset);
          var lpNameKey = getDatasetPlayerKey(lp.dataset);
          var lpKey = lpNameKey + '|' + Math.round(lpMeta.startMs / 2000);
          playerPrefs[lpKey] = {
            name: lp.name,
            team: normalizeTeam(lp.team),
            timeOffsetMs: lp.timeOffsetMs || 0,
            include: lp.visible !== false
          };
          if (lp.id === state.activePlayerId) {
            activePlayerKey = lpNameKey;
          }
          if (!isFinite(activeStartMs) || lpMeta.startMs < activeStartMs) activeStartMs = lpMeta.startMs;
          if (!isFinite(activeEndMs) || lpMeta.endMs > activeEndMs) activeEndMs = lpMeta.endMs;
          if (!activeShardId && lpMeta.shardId) activeShardId = lpMeta.shardId;
        }
      }
      if (!prevSessionMeta.length && state.dataset) {
        prevSessionMeta.push({
          customName: state.sessionName || '',
          startMs: isFinite(activeStartMs) ? activeStartMs : 0,
          endMs: isFinite(activeEndMs) ? activeEndMs : 0,
          shardId: activeShardId,
          wasActive: true
        });
      }

      var combinedEntries = [];
      if (Array.isArray(state.captureEntries) && state.captureEntries.length) {
        for (var ce = 0; ce < state.captureEntries.length; ce++) {
          var nce = normalizeCaptureEntry(state.captureEntries[ce]);
          if (nce) combinedEntries.push(nce);
        }
      } else if (state.sessions && state.sessions.length) {
        for (var s2 = 0; s2 < state.sessions.length; s2++) {
          var ps2 = state.sessions[s2].players || [];
          for (var p2 = 0; p2 < ps2.length; p2++) {
            var nsp = normalizeCaptureEntry(ps2[p2]);
            if (nsp) combinedEntries.push(nsp);
          }
        }
      } else if (Array.isArray(state.players)) {
        for (var p3 = 0; p3 < state.players.length; p3++) {
          var nlp = normalizeCaptureEntry(state.players[p3]);
          if (nlp) combinedEntries.push(nlp);
        }
      }

      for (var ii = 0; ii < incoming.length; ii++) {
        var inc = incoming[ii];
        var isDup = false;
        for (var ex = 0; ex < combinedEntries.length; ex++) {
          if (isExactDuplicateCaptureEntry(combinedEntries[ex], inc)) {
            isDup = true;
            break;
          }
        }
        if (!isDup) combinedEntries.push(inc);
      }

      var res = global.ScReplayParser.clusterCaptureDatasets(combinedEntries);
      var newSessions = res.sessions || [];
      if (!newSessions.length) {
        return { sessions: state.sessions || [], dedupedCount: state.dedupedCount || 0, activeSessionId: state.activeSessionId, createdSessionCount: 0 };
      }

      // Restore per-player edits and custom session names
      for (var ns = 0; ns < newSessions.length; ns++) {
        var sess = newSessions[ns];
        if (Array.isArray(sess.players)) {
          for (var np = 0; np < sess.players.length; np++) {
            var spNew = sess.players[np];
            var npMeta = getDatasetBoundsMeta(spNew.dataset);
            var npKey = getDatasetPlayerKey(spNew.dataset) + '|' + Math.round(npMeta.startMs / 2000);
            var pref = playerPrefs[npKey];
            if (pref) {
              if (pref.team) spNew.team = pref.team;
              if (typeof pref.timeOffsetMs === 'number' && isFinite(pref.timeOffsetMs)) spNew.timeOffsetMs = pref.timeOffsetMs;
              if (typeof pref.include === 'boolean') spNew.include = pref.include;
            }
          }
        }
        for (var om = 0; om < prevSessionMeta.length; om++) {
          var oldMeta = prevSessionMeta[om];
          if (!oldMeta.customName) continue;
          var shOk = (!oldMeta.shardId || !sess.shardId || oldMeta.shardId === sess.shardId);
          var ovGap = Math.max(oldMeta.startMs, sess.startMs) - Math.min(oldMeta.endMs, sess.endMs);
          if (shOk && ovGap <= 30000) {
            sess.customName = oldMeta.customName;
            break;
          }
        }
      }

      // Pick the session corresponding to the previously active session
      var matchedSess = null;
      if (activePlayerKey) {
        for (var m1 = 0; m1 < newSessions.length; m1++) {
          var cand1 = newSessions[m1];
          var sh1 = (!activeShardId || !cand1.shardId || activeShardId === cand1.shardId);
          var gap1 = (isFinite(activeStartMs) && isFinite(activeEndMs))
            ? (Math.max(activeStartMs, cand1.startMs) - Math.min(activeEndMs, cand1.endMs))
            : 0;
          if (!sh1 || gap1 > 30000) continue;
          for (var cp1 = 0; cp1 < (cand1.players || []).length; cp1++) {
            if (getDatasetPlayerKey(cand1.players[cp1].dataset) === activePlayerKey) {
              matchedSess = cand1;
              break;
            }
          }
          if (matchedSess) break;
        }
      }
      if (!matchedSess && isFinite(activeStartMs) && isFinite(activeEndMs)) {
        for (var m2 = 0; m2 < newSessions.length; m2++) {
          var cand2 = newSessions[m2];
          var sh2 = (!activeShardId || !cand2.shardId || activeShardId === cand2.shardId);
          var gap2 = Math.max(activeStartMs, cand2.startMs) - Math.min(activeEndMs, cand2.endMs);
          if (sh2 && gap2 <= 30000) {
            matchedSess = cand2;
            break;
          }
        }
      }
      if (!matchedSess) matchedSess = newSessions[0];

      var prevOtherSessionCount = 0;
      var otherSessChanged = false;
      for (var os = 0; os < prevSessionMeta.length; os++) {
        if (!prevSessionMeta[os].wasActive) prevOtherSessionCount++;
      }
      var newActiveSig = getSessionPlayerSignature(matchedSess.players);
      var activeChanged = (newActiveSig !== prevActivePlayerSig);
      if (!activeChanged && newSessions.length === prevSessionCount && incoming.length > 0 && prevOtherSessionCount > 0) {
        otherSessChanged = true;
      }

      state.captureEntries = combinedEntries;
      state.sessions = newSessions;
      state.dedupedCount = res.dedupedCount || 0;

      if (activeChanged) {
        applySessionObj(matchedSess, {});
      } else {
        state.activeSessionId = matchedSess.id;
        updateSessionTopbarControls();
        renderSessionSwitcher();
      }

      var createdCount = Math.max(0, newSessions.length - prevSessionCount);
      if (opts.openModalIfNeeded !== false && ((createdCount > 0 && newSessions.length > 1) || state.dedupedCount > prevDeduped || otherSessChanged || matchedSess.players.length >= 3)) {
        openSessionModal();
      }
      return {
        sessions: state.sessions,
        dedupedCount: state.dedupedCount,
        activeSessionId: state.activeSessionId,
        createdSessionCount: createdCount
      };
    }

    function isLikelyDirectoryPseudoFile(f) {
      if (!f) return true;
      var name = String(f.name || '');
      return (f.size === 0 && !f.type && name.indexOf('.') < 0);
    }

    function extractFilesFromDataTransfer(dt) {
      rt.lastDropDirectoryBlocked = false;
      if (!dt) return Promise.resolve([]);
      var fallback = [];
      if (dt.files && dt.files.length) {
        for (var fi = 0; fi < dt.files.length; fi++) {
          if (!isLikelyDirectoryPseudoFile(dt.files[fi])) fallback.push(dt.files[fi]);
        }
      }
      var items = dt.items;
      if (items && items.length && typeof items[0].webkitGetAsEntry === 'function') {
        var hasDirectory = false;
        var entryList = [];
        for (var i = 0; i < items.length; i++) {
          var entry = null;
          try { entry = items[i].webkitGetAsEntry(); } catch (_e) { entry = null; }
          if (entry) {
            if (entry.isDirectory) hasDirectory = true;
            entryList.push(entry);
          } else if (typeof items[i].getAsFile === 'function') {
            var directF = items[i].getAsFile();
            if (directF && !isLikelyDirectoryPseudoFile(directF)) entryList.push({ __directFile: directF });
          }
        }
        if (!hasDirectory && fallback.length > 0) {
          return Promise.resolve(fallback);
        }
        if (entryList.length > 0) {
          var entryPromises = entryList.map(function (ent) {
            if (ent.__directFile) return Promise.resolve([ent.__directFile]);
            if (ent.isFile) {
              return new Promise(function (res) {
                ent.file(function (f) { res([f]); }, function () { res([]); });
              });
            }
            if (ent.isDirectory) {
              return new Promise(function (res) {
                var reader = ent.createReader();
                var collected = [];
                function readChunk() {
                  reader.readEntries(function (entries) {
                    if (!entries || !entries.length) {
                      Promise.all(collected).then(function (lists) {
                        var flat = [];
                        for (var li = 0; li < lists.length; li++) {
                          for (var lj = 0; lj < lists[li].length; lj++) flat.push(lists[li][lj]);
                        }
                        res(flat);
                      });
                      return;
                    }
                    for (var ei = 0; ei < entries.length; ei++) {
                      var child = entries[ei];
                      if (child && child.isFile) {
                        collected.push(new Promise(function (r2) {
                          child.file(function (f2) { r2([f2]); }, function () { r2([]); });
                        }));
                      }
                    }
                    readChunk();
                  }, function () {
                    rt.lastDropDirectoryBlocked = true;
                    res([]);
                  });
                }
                readChunk();
              });
            }
            return Promise.resolve([]);
          });
          return Promise.all(entryPromises).then(function (groups) {
            var all = [];
            for (var gi = 0; gi < groups.length; gi++) {
              for (var gj = 0; gj < groups[gi].length; gj++) all.push(groups[gi][gj]);
            }
            if (hasDirectory && all.length === 0) {
              rt.lastDropDirectoryBlocked = true;
              return fallback;
            }
            return all.length ? all : fallback;
          });
        }
      }
      if (dt.files && dt.files.length > 0 && fallback.length === 0) {
        rt.lastDropDirectoryBlocked = true;
      }
      return Promise.resolve(fallback);
    }

    function loadMultipleFiles(fileList, appendMode) {
      if (!fileList || !fileList.length) return Promise.resolve();
      var arr = [];
      for (var i = 0; i < fileList.length; i++) {
        var f = fileList[i];
        if (!f || isLikelyDirectoryPseudoFile(f)) continue;
        // Skip hidden/system files when dropping a whole folder
        if (/^\./.test(f.name || '') || /\.txt$/i.test(f.name || '') && /readme/i.test(f.name || '')) continue;
        arr.push(f);
      }
      if (!arr.length) return Promise.resolve();
      if (arr.length === 1 && !appendMode) {
        readLocalFile(arr[0]);
        return Promise.resolve();
      }
      return Promise.all(arr.map(readLocalFileToDataset)).then(function (results) {
        var captureItems = [];
        var sessionPacks = [];
        var videoFiles = [];
        var unifiedPackChain = Promise.resolve();
        for (var k = 0; k < results.length; k++) {
          var item = results[k];
          if (!item) continue;
          if (item.__isVideoFile && item.file) {
            videoFiles.push(item.file);
            continue;
          }
          if (item.__isFloorplanSvg) {
            try { loadFloorplanSvgText(item.text, item.name); }
            catch (serr) { reportIoError('Échec de chargement du plan SVG', 'Failed to load SVG floorplan', serr); }
            continue;
          }
          if (item.__isFloorplanJson) {
            try { loadFloorplanObject(JSON.parse(item.text), item.name || 'floorplan.json'); }
            catch (ferr) { reportIoError('Échec de chargement du plan JSON', 'Failed to load JSON floorplan', ferr); }
            continue;
          }
          if (item.__isDebriefPackage) {
            actions.importDebriefPackageJson(item.text, item.name).catch(function () {});
            continue;
          }
          if (item.__isSessionPack) {
            sessionPacks.push(item);
            continue;
          }
          if (item.__isUnifiedPack) {
            var batchPackObj;
            try {
              batchPackObj = JSON.parse(item.text);
            } catch (uerr) {
              reportIoError('Échec de chargement du Data Pack', 'Failed to load Data Pack', uerr);
              continue;
            }
            (function (packItem, packObj) {
              unifiedPackChain = unifiedPackChain.then(function () {
                var verifyBatchFn = actions.verifyUnifiedPackTrust || function () { return Promise.resolve({ status: 'unsigned', verified: false, code: 'UNSIGNED', kid: null, signedUtc: null }); };
                var batchLoadFn = actions.loadUnifiedPackObjectAsync || function (p, l, t) { return Promise.resolve(actions.loadUnifiedPackObject(p, l, t)); };
                return verifyBatchFn(packObj).then(function (trust) {
                  if (trust && trust.status === 'invalid') {
                    throw (actions.reportInvalidPackSignature ? actions.reportInvalidPackSignature(trust) : new Error('Invalid pack signature'));
                  }
                  return batchLoadFn(packObj, packItem.name || 'unified-pack', trust);
                }).then(function () {
                  if (state.dataset) actions.setSidebarTab('ship');
                }).catch(function (uerr) {
                  if (uerr && uerr.code === 'PACK_LOAD_ABORTED') return;
                  reportIoError('Échec de chargement du Data Pack', 'Failed to load Data Pack', uerr);
                });
              });
            })(item, batchPackObj);
            continue;
          }
          if (item.__isShipModels && global.ScReplayShipModels && typeof global.ScReplayShipModels.loadFromFileList === 'function') {
            var modelArg = item.file;
            if (typeof item.text === 'string') {
              try {
                modelArg = { name: item.name || 'shipmodels.json', data: JSON.parse(item.text) };
              } catch (mpErr) {
                reportIoError('Échec de lecture ShipModels JSON', 'Failed to parse ShipModels JSON', mpErr);
                continue;
              }
            }
            (function (mArg) {
              global.ScReplayShipModels.loadFromFileList([mArg]).then(function () {
                actions.refreshAfterShipModelsChange();
              }).catch(function (err) {
                reportIoError('Échec de chargement ShipModels', 'Failed to load ShipModels JSON', err);
              });
            })(modelArg);
            continue;
          }
          if (item.__isShipDb && shipDb) {
            var dbArg = item.file;
            if (typeof item.text === 'string') {
              try {
                dbArg = { name: item.name || 'shipdb.json', data: JSON.parse(item.text) };
              } catch (dpErr) {
                reportIoError('Échec de lecture ShipDB JSON', 'Failed to parse ShipDB JSON', dpErr);
                continue;
              }
            }
            (function (dArg) {
              shipDb.loadFromFileList([dArg]).then(function () {
                state.manualShipOverrideId = null;
                state.activeShipLookupKey = null;
                var curF = (state.dataset && state.dataset.frames[state.currentIndex]) ? state.dataset.frames[state.currentIndex] : null;
                actions.resolveActiveShipForFrame(curF, true);
                actions.setSidebarTab('ship');
              }).catch(function (err) {
                reportIoError('Échec de chargement ShipDB', 'Failed to load ShipDB JSON', err);
              });
            })(dbArg);
            continue;
          }
          captureItems.push(item);
        }

        // Folder / Multi-file open sequence (§9.7):
        // 1. Load capture tracks first (if present) so lightweight manifest matches them immediately
        // 2. Apply session manifest(s) (teams, offsets, bookmarks [A-B], V2 annotations, pendingVideoClips)
        // 3. Auto-attach all dropped local videos (Level 1 manifest match -> Level 2 OBS/player match)
        var hasLightManifestInBatch = sessionPacks.length > 0;
        if (captureItems.length) {
          var totalSkipped = 0;
          for (var sc = 0; sc < captureItems.length; sc++) {
            if (captureItems[sc] && captureItems[sc].skippedChunks > 0) totalSkipped += captureItems[sc].skippedChunks;
          }
          if (appendMode) {
            appendBatchDatasets(captureItems, { openModalIfNeeded: !hasLightManifestInBatch });
          } else if (captureItems.length >= 2) {
            loadBatchDatasets(captureItems, { openModalIfNeeded: !hasLightManifestInBatch });
          } else {
            actions.applyLoadedDataset(captureItems[0]);
          }
          if (totalSkipped > 0 && captureItems.length >= 2 && actions.showNoticeToast) {
            actions.showNoticeToast(
              state.language === 'fr'
                ? (totalSkipped + ' bloc(s) corrompu(s) ignoré(s) dans les captures importées (lecture partielle).')
                : (totalSkipped + ' corrupt chunk(s) skipped across imported captures (partial playback).'),
              'warn',
              { durationMs: 8000 }
            );
          }
        }

        var manifestChain = Promise.resolve();
        for (var sp = 0; sp < sessionPacks.length; sp++) {
          (function (packItem) {
            manifestChain = manifestChain.then(function () {
              return actions.importSessionPackJson(packItem.text, packItem.name).catch(function () {});
            });
          })(sessionPacks[sp]);
        }

        return manifestChain.then(function () {
          if (videoFiles.length > 0 && actions.attachDroppedVideoFiles) {
            actions.attachDroppedVideoFiles(videoFiles);
          } else if (actions.refreshMissingVideoNotices) {
            actions.refreshMissingVideoNotices();
          }
        });
      }).catch(function (err) {
        reportIoError('Échec de chargement des captures', 'Failed to load capture(s)', err);
      });
    }

    function setDragZoneHighlight(target) {
      var isAppend = Boolean(state.dataset && els.dropZoneAppend && (target === els.dropZoneAppend || els.dropZoneAppend.contains(target)));
      if (els.dropZoneAppend) {
        if (isAppend) els.dropZoneAppend.classList.add('is-dragover');
        else els.dropZoneAppend.classList.remove('is-dragover');
      }
      if (els.dropZoneReplace) {
        if (state.dataset && !isAppend) els.dropZoneReplace.classList.add('is-dragover');
        else els.dropZoneReplace.classList.remove('is-dragover');
      }
    }

    function listDemoScenarios() {
      if (!global.ApsilDemoReplays || typeof global.ApsilDemoReplays.listScenarios !== 'function') return [];
      return global.ApsilDemoReplays.listScenarios();
    }

    function loadDemoScenario(scenarioId, opts) {
      var o = opts || {};
      if (!global.ApsilDemoReplays || typeof global.ApsilDemoReplays.buildScenario !== 'function') {
        return { ok: false, reason: 'demo_module_missing' };
      }
      if (!global.ScReplayParser || typeof global.ScReplayParser.parseJsonl !== 'function') {
        return { ok: false, reason: 'parser_missing' };
      }
      var sc = global.ApsilDemoReplays.buildScenario(scenarioId || 'knife_1v1');
      if (!sc || !Array.isArray(sc.tracks) || !sc.tracks.length) {
        return { ok: false, reason: 'empty_scenario' };
      }

      if (actions.closePackChoiceModal) actions.closePackChoiceModal();
      pause();
      if (actions.detachAllVideos) actions.detachAllVideos();
      state.pendingSessionManifest = null;
      state.sessions = [];
      state.activeSessionId = null;
      state.dedupedCount = 0;
      state.multiModeOverride = null;
      state.activePhaseScope = null;
      if (actions.setLoopRange) actions.setLoopRange(null, null, false);

      var captureEntries = [];
      var builtTracks = [];
      for (var i = 0; i < sc.tracks.length; i++) {
        var td = sc.tracks[i];
        var ds = global.ScReplayParser.parseJsonl(td.jsonl, td.filename);
        ds.__rawText = td.jsonl;
        captureEntries.push({
          dataset: ds,
          rawText: td.jsonl,
          rawBuffer: null,
          sourceFormat: 'jsonl',
          filename: td.filename
        });
        builtTracks.push(createPlayerTrack(ds, {
          id: td.id,
          name: td.name,
          team: normalizeTeam(td.team),
          visible: true,
          timeOffsetMs: 0,
          headTrackerActive: false,
          sourceFormat: 'jsonl',
          rawText: td.jsonl,
          rawBuffer: null
        }));
      }

      state.captureEntries = captureEntries;
      state.players = builtTracks;
      state.activePlayerId = null;
      state.targetPlayerId = null;
      state.activeLifeIndex = null;
      state.lastEngagement = null;
      state.currentIndex = 0;

      var titleText = (state.language === 'fr' && sc.titleFr) ? sc.titleFr : sc.title;
      if (actions.setSessionName) actions.setSessionName(titleText);

      var sanitizeBm = U.sanitizeBookmark;
      if (Array.isArray(sc.bookmarks) && typeof sanitizeBm === 'function') {
        state.bookmarks = sc.bookmarks.map(sanitizeBm).filter(Boolean);
        state.activeBookmarkId = state.bookmarks.length ? state.bookmarks[0].id : null;
      } else {
        state.bookmarks = [];
        state.activeBookmarkId = null;
      }

      actions.activatePlayerTrack(state.players[0]);
      if (sc.defaultTargetId && actions.setTargetPlayer) {
        actions.setTargetPlayer(sc.defaultTargetId);
      }

      // Showcase display settings (explicitly override >=4 player auto-downgrade to 'line')
      if (actions.setColorMode) actions.setColorMode('team');
      if (actions.setTrailStyle) actions.setTrailStyle('ribbon');
      if (actions.setTrailWindowSec) actions.setTrailWindowSec(sc.trailWindowSec || 18);
      if (actions.setCameraMode) actions.setCameraMode('duel');
      if (actions.setFovScope) actions.setFovScope(sc.fovScope || 'pov_target');
      if (actions.setShowGVision) actions.setShowGVision(true);
      if (actions.setShowCombatFx) actions.setShowCombatFx(true);
      if (actions.setShowLabels3d) actions.setShowLabels3d(true);
      if (actions.setShowEventLabels) actions.setShowEventLabels(true);
      if (actions.setExperienceMode) actions.setExperienceMode('debrief');
      if (actions.setSidebarTab) actions.setSidebarTab('debrief');
      if (actions.setPlaybackRate) actions.setPlaybackRate(1);
      if (actions.syncAnnotations2dToRenderer) actions.syncAnnotations2dToRenderer();
      if (actions.buildPlayerRosterUI) actions.buildPlayerRosterUI();
      if (actions.rebuildModel) actions.rebuildModel(true);
      if (actions.recomputeDuelDebrief) actions.recomputeDuelDebrief();
      if (actions.buildEventUI) actions.buildEventUI();
      if (actions.renderTimelinePhaseCanvas) actions.renderTimelinePhaseCanvas();
      if (actions.renderBookmarkRail) actions.renderBookmarkRail();
      if (actions.updateHud) actions.updateHud();
      if (actions.seek) actions.seek(0);

      if (o.autoplay !== false) {
        play();
      }
      return {
        ok: true,
        id: sc.id,
        playerCount: state.players.length,
        bookmarkCount: state.bookmarks.length
      };
    }

    actions.rafTick = rafTick;
    actions.listDemoScenarios = listDemoScenarios;
    actions.loadDemoScenario = loadDemoScenario;
    actions.play = play;
    actions.pause = pause;
    actions.togglePlay = togglePlay;
    actions.readLocalFile = readLocalFile;
    actions.readLocalFileToDataset = readLocalFileToDataset;
    actions.updateSessionTopbarControls = updateSessionTopbarControls;
    actions.renderSessionSwitcher = renderSessionSwitcher;
    actions.getSessionById = getSessionById;
    actions.renderSessionModal = renderSessionModal;
    actions.openSessionModal = openSessionModal;
    actions.closeSessionModal = closeSessionModal;
    actions.applySessionObj = applySessionObj;
    actions.selectSession = selectSession;
    actions.loadBatchDatasets = loadBatchDatasets;
    actions.appendBatchDatasets = appendBatchDatasets;
    actions.loadMultipleFiles = loadMultipleFiles;
    actions.extractFilesFromDataTransfer = extractFilesFromDataTransfer;
    actions.setDragZoneHighlight = setDragZoneHighlight;
    actions.sanitizeOfflineSvg = sanitizeOfflineSvg;
    actions.loadFloorplanObject = loadFloorplanObject;
    actions.loadFloorplanSvgText = loadFloorplanSvgText;
    actions.clearFloorplan = clearFloorplan;
    actions.getFloorplanStatus = getFloorplanStatus;
    actions.updateFloorplanBadge = updateFloorplanBadge;
  }

  A.attachIoSessions = attachIoSessions;
})(window);
