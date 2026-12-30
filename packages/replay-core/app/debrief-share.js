(function (global) {
  'use strict';

  var MAX_DEBRIEF_BYTES = 64 * 1024 * 1024;
  var MAX_EXPIRY_MS = 30 * 86400000;
  var CLOCK_SKEW_TOLERANCE_MS = 60000;
  var CERT_IAT_SKEW_MS = 300000;
  var COPRESENCE_MAX_DIST_M = 50000;
  var EXPECTED_ISS = 'api.apsil.eu';
  var EXPECTED_AUD = 'apsil-debrief-verify';
  var HEX64_RX = /^[A-Fa-f0-9]{64}$/;
  var KID16_RX = /^[a-f0-9]{16}$/;
  var B64URL_COORD_RX = /^[A-Za-z0-9_-]{42,44}$/;

  // Pinned production root public JWKs (export public entry from /.well-known/jwks.json).
  // Empty until production root key is pinned; zero private keys are ever stored here.
  var PINNED_ROOT_KEYS = [];

  function getSubtle() {
    var c = global && global.crypto ? global.crypto : (typeof crypto !== 'undefined' ? crypto : null);
    return (c && c.subtle) ? c.subtle : null;
  }

  function bytesToHexLower(u8) {
    var hex = '';
    for (var i = 0; i < u8.length; i++) {
      var b = u8[i].toString(16);
      hex += (b.length === 1 ? '0' : '') + b;
    }
    return hex;
  }

  function base64ToBytes(b64) {
    var s = String(b64 || '').replace(/\s+/g, '');
    if (!s.length || (s.length % 4) !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) {
      throw new Error('Invalid base64 encoding or length');
    }
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function base64UrlToBytes(b64url) {
    var raw = String(b64url || '');
    if (!raw.length || !/^[A-Za-z0-9_-]+$/.test(raw)) {
      throw new Error('Invalid base64url alphabet');
    }
    var s = raw.replace(/-/g, '+').replace(/_/g, '/');
    var pad = s.length % 4;
    if (pad === 2) s += '==';
    else if (pad === 3) s += '=';
    else if (pad === 1) throw new Error('Invalid base64url length');
    return base64ToBytes(s);
  }

  function bytesToUtf8(u8) {
    return new TextDecoder('utf-8').decode(u8);
  }

  function utf8ToBytes(str) {
    return new TextEncoder().encode(String(str));
  }

  function sha256HexLower(subtle, u8) {
    return subtle.digest('SHA-256', u8).then(function (buf) {
      return bytesToHexLower(new Uint8Array(buf));
    });
  }

  function canonicalizeValue(val) {
    if (val === null || val === undefined) return 'null';
    var t = typeof val;
    if (t === 'boolean' || t === 'number') {
      if (t === 'number' && !isFinite(val)) return 'null';
      return JSON.stringify(val);
    }
    if (t === 'string') return JSON.stringify(val);
    if (Array.isArray(val)) {
      var items = [];
      for (var i = 0; i < val.length; i++) items.push(canonicalizeValue(val[i]));
      return '[' + items.join(',') + ']';
    }
    if (t === 'object') {
      var keys = Object.keys(val);
      keys.sort(function (a, b) { return a < b ? -1 : (a > b ? 1 : 0); });
      var pairs = [];
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (val[key] === undefined) continue;
        pairs.push(JSON.stringify(key) + ':' + canonicalizeValue(val[key]));
      }
      return '{' + pairs.join(',') + '}';
    }
    return 'null';
  }

  function canonicalizeManifest(manifest) {
    var clone = {};
    var src = manifest || {};
    var keys = Object.keys(src);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k === 'signature') continue;
      clone[k] = src[k];
    }
    return canonicalizeValue(clone);
  }

  function computeKeyId(subtle, x, y) {
    return sha256HexLower(subtle, utf8ToBytes(x + '.' + y)).then(function (h) {
      return h.slice(0, 16);
    });
  }

  function importP256PublicKey(subtle, jwk) {
    return subtle.importKey(
      'jwk',
      { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true },
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
  }

  function fail(code, error) {
    return { ok: false, code: code, error: error || code };
  }

  function parseIsoMs(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return NaN;
    return Date.parse(raw);
  }

  function isValidP256Jwk(jwk) {
    return Boolean(
      jwk &&
      typeof jwk === 'object' &&
      jwk.kty === 'EC' &&
      jwk.crv === 'P-256' &&
      typeof jwk.x === 'string' && B64URL_COORD_RX.test(jwk.x) &&
      typeof jwk.y === 'string' && B64URL_COORD_RX.test(jwk.y)
    );
  }

  function verifyDebriefPackage(pkgOrJson, options) {
    var opts = options || {};
    var explicitRoots = Array.isArray(opts.trustedRootKeys);
    var roots = explicitRoots ? opts.trustedRootKeys : PINNED_ROOT_KEYS;
    if (!explicitRoots && roots.length === 0) {
      return Promise.resolve(fail(
        'FEATURE_LOCKED_PENDING_AGREEMENT',
        'DebriefShare est verrouillé en attente d\'accord écrit RSI (PINNED_ROOT_KEYS = []). / DebriefShare is locked pending written RSI agreement (PINNED_ROOT_KEYS = []).'
      ));
    }

    var subtle = opts.subtle || getSubtle();
    if (!subtle) {
      return Promise.resolve(fail('CRYPTO_UNAVAILABLE', 'WebCrypto subtle API is unavailable in this runtime.'));
    }

    var pkg;
    if (typeof pkgOrJson === 'string') {
      try { pkg = JSON.parse(pkgOrJson); }
      catch (e) { return Promise.resolve(fail('INVALID_JSON', 'Malformed .apdebrief JSON: ' + (e && e.message ? e.message : String(e)))); }
    } else {
      pkg = pkgOrJson;
    }

    if (!pkg || typeof pkg !== 'object' || pkg.schema !== 'apsil_debrief_package/1') {
      return Promise.resolve(fail('INVALID_SCHEMA', 'Expected apsil_debrief_package/1 envelope.'));
    }

    var m = pkg.manifest;
    var p = pkg.payload;
    if (!m || typeof m !== 'object' || m.schema !== 'apsil_share_manifest/1') {
      return Promise.resolve(fail('INVALID_MANIFEST', 'Expected apsil_share_manifest/1 manifest.'));
    }
    if (m.purpose !== 'post_session_debrief' ||
        m.recipients_scope !== 'participants_of_engagement' ||
        m.field_profile !== 'debrief_v1') {
      return Promise.resolve(fail('INVALID_MANIFEST', 'Invalid manifest purpose, scope, or field_profile.'));
    }
    if (typeof m.sender_display_name !== 'string' || m.sender_display_name.trim().length < 1 || m.sender_display_name.length > 64) {
      return Promise.resolve(fail('INVALID_MANIFEST', 'Invalid sender_display_name.'));
    }
    if (!m.recording || typeof m.recording !== 'object' ||
        typeof m.recording.frames !== 'number' || !isFinite(m.recording.frames) || m.recording.frames < 1 ||
        typeof m.recording.sha256 !== 'string' || !HEX64_RX.test(m.recording.sha256)) {
      return Promise.resolve(fail('INVALID_MANIFEST', 'Invalid recording metadata or SHA-256 format.'));
    }

    var createdMs = parseIsoMs(m.created_utc);
    var expiresMs = parseIsoMs(m.expires_utc);
    var nowMs = (typeof opts.nowMs === 'number' && isFinite(opts.nowMs)) ? opts.nowMs : Date.now();
    if (!isFinite(createdMs) || !isFinite(expiresMs) || expiresMs <= createdMs) {
      return Promise.resolve(fail('INVALID_MANIFEST', 'Invalid created_utc / expires_utc timestamps.'));
    }
    if ((expiresMs - createdMs) > (MAX_EXPIRY_MS + CLOCK_SKEW_TOLERANCE_MS)) {
      return Promise.resolve(fail('EXPIRY_EXCEEDS_30D', 'Debrief expiry exceeds the hard 30-day maximum.'));
    }
    if (nowMs > expiresMs) {
      return Promise.resolve(fail('EXPIRED', 'Debrief package has expired (' + m.expires_utc + ').'));
    }

    if (!p || typeof p !== 'object' || p.format !== 'apreplay' || p.encoding !== 'base64' || typeof p.data_b64 !== 'string' || !p.data_b64.length) {
      return Promise.resolve(fail('INVALID_PAYLOAD', 'Expected base64-encoded apreplay payload.'));
    }

    var payloadBytes;
    try {
      payloadBytes = base64ToBytes(p.data_b64);
    } catch (be) {
      return Promise.resolve(fail('INVALID_PAYLOAD', 'Invalid base64 payload data.'));
    }
    if (payloadBytes.byteLength === 0 || payloadBytes.byteLength > MAX_DEBRIEF_BYTES) {
      return Promise.resolve(fail('PAYLOAD_TOO_LARGE', 'Payload size outside allowed bounds (1B..64MiB).'));
    }

    var sig = m.signature;
    if (!sig || typeof sig !== 'object' || sig.alg !== 'ES256' ||
        typeof sig.key_id !== 'string' || !KID16_RX.test(sig.key_id) ||
        !isValidP256Jwk(sig.public_key) ||
        typeof sig.install_cert !== 'string' ||
        typeof sig.value !== 'string' || !sig.value.length) {
      return Promise.resolve(fail('INVALID_SIGNATURE_BLOCK', 'Manifest signature block incomplete or invalid.'));
    }

    var certParts = sig.install_cert.split('.');
    if (certParts.length !== 3) {
      return Promise.resolve(fail('CERT_INVALID', 'install_cert must be a 3-part compact JWS.'));
    }

    var certHeader, certPayload, certSigBytes;
    try {
      certHeader = JSON.parse(bytesToUtf8(base64UrlToBytes(certParts[0])));
      certPayload = JSON.parse(bytesToUtf8(base64UrlToBytes(certParts[1])));
      certSigBytes = base64UrlToBytes(certParts[2]);
    } catch (ce) {
      return Promise.resolve(fail('CERT_INVALID', 'Failed to decode install_cert JWS.'));
    }
    if (!certHeader || certHeader.alg !== 'ES256' || certHeader.typ !== 'apsil_install_cert/1' || typeof certHeader.kid !== 'string') {
      return Promise.resolve(fail('CERT_INVALID', 'Invalid install_cert JWS header.'));
    }
    if (certSigBytes.byteLength !== 64) {
      return Promise.resolve(fail('CERT_INVALID', 'install_cert ES256 signature must be 64-byte IEEE P1363.'));
    }

    var rootJwk = null;
    for (var ri = 0; ri < roots.length; ri++) {
      if (roots[ri] && roots[ri].kid === certHeader.kid && isValidP256Jwk(roots[ri])) {
        rootJwk = roots[ri];
        break;
      }
    }
    if (!rootJwk) {
      return Promise.resolve(fail('CERT_UNTRUSTED_ROOT', 'Certificate root key_id (' + certHeader.kid + ') is not pinned/trusted.'));
    }

    return sha256HexLower(subtle, payloadBytes).then(function (actualHash) {
      if (actualHash !== m.recording.sha256.toLowerCase()) {
        return fail('SHA256_MISMATCH', 'Payload SHA-256 mismatch (file may be tampered or corrupted).');
      }
      return importP256PublicKey(subtle, rootJwk).then(function (rootCryptoKey) {
        return subtle.verify(
          { name: 'ECDSA', hash: 'SHA-256' },
          rootCryptoKey,
          certSigBytes,
          utf8ToBytes(certParts[0] + '.' + certParts[1])
        );
      }).then(function (certSigOk) {
        if (!certSigOk) return fail('CERT_INVALID', 'install_cert root signature verification failed.');
        if (!certPayload || certPayload.schema !== 'apsil_install_cert/1' ||
            certPayload.iss !== EXPECTED_ISS ||
            certPayload.aud !== EXPECTED_AUD ||
            typeof certPayload.iat !== 'number' ||
            typeof certPayload.exp !== 'number' ||
            !isValidP256Jwk(certPayload.jwk)) {
          return fail('CERT_INVALID', 'install_cert claims invalid.');
        }
        var iatMs = certPayload.iat * 1000;
        var expMs = certPayload.exp * 1000;
        if (expMs <= iatMs || createdMs > expMs || (createdMs + CERT_IAT_SKEW_MS) < iatMs) {
          return fail('CERT_EXPIRED', 'install_cert was expired or not yet valid when manifest was created.');
        }
        return computeKeyId(subtle, sig.public_key.x, sig.public_key.y).then(function (computedKid) {
          if (computedKid !== sig.key_id ||
              certPayload.kid !== sig.key_id ||
              certPayload.sub !== ('install:' + sig.key_id) ||
              certPayload.jwk.x !== sig.public_key.x ||
              certPayload.jwk.y !== sig.public_key.y) {
            return fail('CERT_KEY_MISMATCH', 'Manifest public_key / key_id does not match install_cert.');
          }
          var manifestSigBytes;
          try {
            manifestSigBytes = base64UrlToBytes(sig.value);
          } catch (me) {
            return fail('SIG_INVALID', 'Invalid base64url manifest signature.');
          }
          if (manifestSigBytes.byteLength !== 64) {
            return fail('SIG_INVALID', 'Manifest ES256 signature must be 64-byte IEEE P1363.');
          }
          var canonBytes = utf8ToBytes(canonicalizeManifest(m));
          return importP256PublicKey(subtle, sig.public_key).then(function (installCryptoKey) {
            return subtle.verify(
              { name: 'ECDSA', hash: 'SHA-256' },
              installCryptoKey,
              manifestSigBytes,
              canonBytes
            );
          }).then(function (manifestSigOk) {
            if (!manifestSigOk) return fail('SIG_INVALID', 'Manifest ECDSA P-256 signature verification failed.');
            var expiresInDays = Math.max(0, Math.ceil((expiresMs - nowMs) / 86400000));
            return {
              ok: true,
              code: 'OK',
              bytes: payloadBytes,
              filename: p.filename || 'debrief.apreplay',
              manifest: m,
              cert: {
                kid: certPayload.kid,
                rootKid: rootJwk.kid,
                issuedUtc: new Date(iatMs).toISOString(),
                expiresUtc: new Date(expMs).toISOString()
              },
              expiresInDays: expiresInDays,
              copresence: null
            };
          });
        });
      });
    }).catch(function (err) {
      return fail('VERIFY_ERROR', err && err.message ? err.message : String(err));
    });
  }

  function extractFrameUtcMs(f) {
    if (!f) return NaN;
    if (typeof f.timestampUtc === 'string' && f.timestampUtc) {
      var parsed = Date.parse(f.timestampUtc);
      if (isFinite(parsed)) return parsed;
    }
    if (typeof f.timestamp_utc === 'string' && f.timestamp_utc) {
      var p2 = Date.parse(f.timestamp_utc);
      if (isFinite(p2)) return p2;
    }
    if (typeof f.syncTimeMs === 'number' && isFinite(f.syncTimeMs)) return f.syncTimeMs;
    return NaN;
  }

  function extractFramePos(f) {
    if (!f) return null;
    if (f.worldPos && isFinite(f.worldPos.x) && isFinite(f.worldPos.y)) {
      return { x: f.worldPos.x, y: f.worldPos.y, z: isFinite(f.worldPos.z) ? f.worldPos.z : 0 };
    }
    if (f.location && f.location.world_pos_m && isFinite(f.location.world_pos_m.x) && isFinite(f.location.world_pos_m.y)) {
      return { x: f.location.world_pos_m.x, y: f.location.world_pos_m.y, z: isFinite(f.location.world_pos_m.z) ? f.location.world_pos_m.z : 0 };
    }
    return null;
  }

  function extractFrameContext(f) {
    if (!f) return { wf: '', planet: '', loc: '', ship: '' };
    var loc = f.location || {};
    return {
      wf: String(f.worldFrame || loc.world_frame || ''),
      planet: String(f.planet || loc.planet || '').trim().toLowerCase(),
      loc: String(f.currentLocation || loc.current_location || '').trim().toLowerCase(),
      ship: String(f.shipZone || loc.ship_zone || '').trim().toLowerCase()
    };
  }

  function getBounds(frames) {
    var minMs = Infinity, maxMs = -Infinity;
    for (var i = 0; i < frames.length; i++) {
      var t = extractFrameUtcMs(frames[i]);
      if (isFinite(t)) {
        if (t < minMs) minMs = t;
        if (t > maxMs) maxMs = t;
      }
    }
    return isFinite(minMs) ? { startMs: minMs, endMs: maxMs, durSec: Math.max(0, (maxMs - minMs) / 1000) } : null;
  }

  function evaluateCopresence(refDatasets, debriefDataset) {
    var refs = Array.isArray(refDatasets) ? refDatasets.filter(function (d) { return d && Array.isArray(d.frames) && d.frames.length; }) : [];
    if (!refs.length) {
      return { ok: true, status: 'no_reference', overlapSec: 0, minDistM: null, sharedContext: false, reason: 'No local reference replay loaded.' };
    }
    if (!debriefDataset || !Array.isArray(debriefDataset.frames) || !debriefDataset.frames.length) {
      return { ok: false, status: 'mismatch', overlapSec: 0, minDistM: null, sharedContext: false, reason: 'Debrief replay contains no frames.' };
    }

    var dFrames = debriefDataset.frames;
    var db = getBounds(dFrames);
    if (!db) {
      return { ok: false, status: 'mismatch', overlapSec: 0, minDistM: null, sharedContext: false, reason: 'Debrief replay missing UTC timestamps.' };
    }

    var bestOverlap = 0;
    var bestMinDist = Infinity;
    var anySharedCtx = false;
    var matchedAny = false;

    for (var ri = 0; ri < refs.length; ri++) {
      var rFrames = refs[ri].frames;
      var rb = getBounds(rFrames);
      if (!rb) continue;

      var ovStart = Math.max(rb.startMs, db.startMs);
      var ovEnd = Math.min(rb.endMs, db.endMs);
      var ovSec = Math.max(0, (ovEnd - ovStart) / 1000);
      var minRequired = Math.min(5.0, 0.5 * Math.max(1.0, Math.min(rb.durSec, db.durSec)));
      if (ovSec > bestOverlap) bestOverlap = ovSec;
      if (ovSec < minRequired) continue;

      var refCtxHits = {};
      var rStep = Math.max(1, Math.floor(rFrames.length / 120));
      var dStep = Math.max(1, Math.floor(dFrames.length / 120));
      var localShared = false;
      var localMinDist = Infinity;

      for (var i = 0; i < rFrames.length; i += rStep) {
        var rt = extractFrameUtcMs(rFrames[i]);
        if (!isFinite(rt) || rt < ovStart || rt > ovEnd) continue;
        var rc = extractFrameContext(rFrames[i]);
        if (rc.ship) refCtxHits['s:' + rc.ship] = true;
        if (rc.loc) refCtxHits['l:' + rc.wf + '|' + rc.loc] = true;
        if (rc.planet) refCtxHits['p:' + rc.wf + '|' + rc.planet] = true;
      }

      for (var j = 0; j < dFrames.length; j += dStep) {
        var dt = extractFrameUtcMs(dFrames[j]);
        if (!isFinite(dt) || dt < ovStart || dt > ovEnd) continue;
        var dc = extractFrameContext(dFrames[j]);
        if ((dc.ship && refCtxHits['s:' + dc.ship]) ||
            (dc.loc && refCtxHits['l:' + dc.wf + '|' + dc.loc]) ||
            (dc.planet && refCtxHits['p:' + dc.wf + '|' + dc.planet])) {
          localShared = true;
        }
        var dp = extractFramePos(dFrames[j]);
        if (dp) {
          for (var k = 0; k < rFrames.length; k += rStep) {
            var rt2 = extractFrameUtcMs(rFrames[k]);
            if (!isFinite(rt2) || Math.abs(rt2 - dt) > 5000) continue;
            var rp = extractFramePos(rFrames[k]);
            if (!rp) continue;
            var dx = dp.x - rp.x, dy = dp.y - rp.y, dz = dp.z - rp.z;
            var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (dist < localMinDist) localMinDist = dist;
          }
        }
      }

      if (localShared) anySharedCtx = true;
      if (localMinDist < bestMinDist) bestMinDist = localMinDist;
      if (localShared || localMinDist <= COPRESENCE_MAX_DIST_M) matchedAny = true;
    }

    var outDist = isFinite(bestMinDist) ? Math.round(bestMinDist) : null;
    if (matchedAny) {
      return { ok: true, status: 'verified', overlapSec: bestOverlap, minDistM: outDist, sharedContext: anySharedCtx, reason: 'Co-presence verified.' };
    }
    return {
      ok: false,
      status: 'mismatch',
      overlapSec: bestOverlap,
      minDistM: outDist,
      sharedContext: anySharedCtx,
      reason: 'Co-presence check failed (no overlapping time/location within 50 km).'
    };
  }

  function attachDebriefShare(ctx) {
    var els = ctx.els;
    var state = ctx.state;
    var U = ctx.utils;
    var actions = ctx.actions;
    var runtimeErrors = U.runtimeErrors;

    function importDebriefPackageJson(jsonText, filename, options) {
      var opts = options || {};
      var fr = state.language === 'fr';
      return verifyDebriefPackage(jsonText, opts).then(function (res) {
        if (!res.ok) {
          var errMsg = (fr ? 'DebriefShare refus\u00E9 (' : 'DebriefShare rejected (') + res.code + '): ' + res.error;
          runtimeErrors.push(errMsg);
          if (actions.showFileLoadError) actions.showFileLoadError(errMsg);
          throw new Error(errMsg);
        }
        var ab = res.bytes.buffer.slice(res.bytes.byteOffset, res.bytes.byteOffset + res.bytes.byteLength);
        return global.ScReplayParser.parseScreplayBuffer(ab, res.filename || filename || 'debrief.apreplay').then(function (ds) {
          ds.__rawBuffer = ab;
          var refDatasets = (state.players || []).map(function (tr) { return tr && tr.dataset; }).filter(Boolean);
          var cop = evaluateCopresence(refDatasets, ds);
          res.copresence = cop;
          if (cop.status === 'mismatch' && opts.enforceCopresence !== false) {
            var cErr = fr
              ? ('DebriefShare refus\u00E9 (COPRESENCE_FAILED) : aucune co-pr\u00E9sence temps/lieu v\u00E9rifi\u00E9e (\u2264 50 km).')
              : ('DebriefShare rejected (COPRESENCE_FAILED): ' + cop.reason);
            runtimeErrors.push(cErr);
            if (actions.showFileLoadError) actions.showFileLoadError(cErr);
            throw new Error(cErr);
          }

          var sender = res.manifest.sender_display_name || 'Debrief';
          var badgeTxt = 'DebriefShare \u2713 \u00b7 ' + res.expiresInDays + 'd';
          if (state.players && state.players.length > 0 && actions.addPlayerDataset) {
            var added = actions.addPlayerDataset(ds, { name: sender, team: 'ally', sourceFormat: 'screplay', rawBuffer: ab });
            if (added) added.debriefMeta = { manifest: res.manifest, cert: res.cert, copresence: cop, expiresInDays: res.expiresInDays };
          } else {
            var tr = U.createPlayerTrack(ds, { name: sender, team: 'ally', sourceFormat: 'screplay', rawBuffer: ab });
            tr.debriefMeta = { manifest: res.manifest, cert: res.cert, copresence: cop, expiresInDays: res.expiresInDays };
            state.players = [tr];
            state.captureEntries = [{ dataset: ds, rawBuffer: ab, rawText: null, sourceFormat: 'screplay', filename: res.filename || filename || '' }];
            if (actions.activatePlayerTrack) actions.activatePlayerTrack(tr);
            if (actions.buildPlayerRosterUI) actions.buildPlayerRosterUI();
            if (actions.rebuildModel) actions.rebuildModel(true);
            if (actions.recomputeDuelDebrief) actions.recomputeDuelDebrief();
            if (actions.buildEventUI) actions.buildEventUI();
            if (actions.updateHud) actions.updateHud();
          }
          if (els.fileMetaBadge) els.fileMetaBadge.textContent = badgeTxt;
          return { ok: true, code: 'OK', sender: sender, expiresInDays: res.expiresInDays, copresence: cop, cert: res.cert };
        });
      });
    }

    actions.verifyDebriefPackage = verifyDebriefPackage;
    actions.evaluateDebriefCopresence = evaluateCopresence;
    actions.importDebriefPackageJson = importDebriefPackageJson;
  }

  var api = {
    PINNED_ROOT_KEYS: PINNED_ROOT_KEYS,
    canonicalizeManifest: canonicalizeManifest,
    verifyDebriefPackage: verifyDebriefPackage,
    evaluateCopresence: evaluateCopresence,
    attachDebriefShare: attachDebriefShare
  };

  if (global) {
    var internal = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});
    internal.attachDebriefShare = attachDebriefShare;
    global.ApsilDebriefShare = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
