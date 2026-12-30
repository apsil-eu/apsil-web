(function (global) {
  'use strict';

  function makeBootstrapPrism(key, label, defaultLengthM, widthRatio, heightRatio, noseY, tailW) {
    var hw = widthRatio * 0.5;
    var hh = heightRatio * 0.5;
    var tw = hw * tailW;
    return {
      key: key,
      label: label,
      defaultLengthM: defaultLengthM,
      widthRatio: widthRatio,
      heightRatio: heightRatio,
      verts: [
        0, 0.5, 0,
        hw, noseY, 0,
        0, noseY, hh,
        -hw, noseY, 0,
        0, noseY, -hh,
        tw, -0.5, hh * 0.35,
        -tw, -0.5, hh * 0.35,
        -tw, -0.5, -hh * 0.55,
        tw, -0.5, -hh * 0.55,
        0, -0.5, 0
      ],
      tris: [
        0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 1, 4,
        1, 2, 5, 2, 6, 5, 2, 3, 6, 3, 7, 6,
        3, 4, 7, 4, 8, 7, 4, 1, 8, 1, 5, 8,
        9, 5, 6, 9, 6, 7, 9, 7, 8, 9, 8, 5
      ],
      mats: [
        1, 1, 0, 0,
        0, 0, 0, 0,
        0, 0, 0, 0,
        2, 2, 2, 2
      ]
    };
  }

  // Ultra-compact (<2 KB) bootstrap silhouettes for Canvas 2D fallback & pre-pack boot;
  // full APSIL Aerospace meshes are loaded from default-pack.public.js.
  var BUILTIN_ARCHETYPES = {
    fighter_light: makeBootstrapPrism('fighter_light', 'Light Fighter', 19.5, 0.759, 0.221, 0.05, 0.65),
    fighter_heavy: makeBootstrapPrism('fighter_heavy', 'Heavy Fighter', 29.5, 0.78, 0.224, 0.08, 0.72),
    gunship_dropship: makeBootstrapPrism('gunship_dropship', 'Light Corvette / Gunship', 56.0, 0.679, 0.218, 0.14, 0.8),
    ground_utility: makeBootstrapPrism('ground_utility', 'Ground Utility 6x6', 7.8, 0.564, 0.372, 0.22, 0.92),
    gravlev: makeBootstrapPrism('gravlev', 'Gravlev Hoverbike', 4.4, 0.477, 0.307, 0.18, 0.78)
  };

  var builtinDerivedComputedCount = 0;
  var DEFAULT_COOP_BUDGET_MS = 10;
  var asyncLoadSeq = 0;
  var progressListener = null;
  var loadProgressState = {
    active: false,
    phase: 'idle',
    loaded: 0,
    total: 0,
    percent: 0,
    sliceCount: 0,
    lastLoadMs: 0,
    label: ''
  };

  function nowMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function')
      ? performance.now()
      : Date.now();
  }

  function emitLoadProgress(statePatch, optCallback) {
    if (statePatch) {
      if (typeof statePatch.active === 'boolean') loadProgressState.active = statePatch.active;
      if (typeof statePatch.phase === 'string') loadProgressState.phase = statePatch.phase;
      if (typeof statePatch.loaded === 'number') loadProgressState.loaded = statePatch.loaded;
      if (typeof statePatch.total === 'number') loadProgressState.total = statePatch.total;
      if (typeof statePatch.percent === 'number') loadProgressState.percent = Math.max(0, Math.min(100, Math.round(statePatch.percent)));
      if (typeof statePatch.sliceCount === 'number') loadProgressState.sliceCount = statePatch.sliceCount;
      if (typeof statePatch.lastLoadMs === 'number') loadProgressState.lastLoadMs = statePatch.lastLoadMs;
      if (typeof statePatch.label === 'string') loadProgressState.label = statePatch.label;
    }
    var snap = getLoadProgress();
    if (typeof optCallback === 'function') {
      try { optCallback(snap); } catch (_eCb) {}
    }
    if (typeof progressListener === 'function') {
      try { progressListener(snap); } catch (_ePl) {}
    }
    return snap;
  }

  function setProgressHandler(fn) {
    progressListener = (typeof fn === 'function') ? fn : null;
  }

  function getLoadProgress() {
    return {
      active: loadProgressState.active,
      phase: loadProgressState.phase,
      loaded: loadProgressState.loaded,
      total: loadProgressState.total,
      percent: loadProgressState.percent,
      sliceCount: loadProgressState.sliceCount,
      lastLoadMs: loadProgressState.lastLoadMs,
      label: loadProgressState.label
    };
  }

  function yieldToUi() {
    return new Promise(function (resolve) {
      var settled = false;
      function finish() {
        if (settled) return;
        settled = true;
        resolve();
      }
      var timerId = setTimeout(finish, 18);
      if (typeof global.requestAnimationFrame === 'function' &&
          (!global.document || global.document.visibilityState !== 'hidden')) {
        global.requestAnimationFrame(function () {
          clearTimeout(timerId);
          finish();
        });
      }
    });
  }

  function createPackLoadAbortError() {
    var err = new Error('Pack load superseded or cancelled.');
    err.aborted = true;
    err.code = 'PACK_LOAD_ABORTED';
    return err;
  }

  function ensureDerived(def) {
    if (!def || def._derivedReady === true) return def;
    var v = def.verts;
    var t = def.tris;
    var vertCount = def.vertCount || Math.floor((v ? v.length : 0) / 3);
    var triCount = def.triCount || Math.floor((t ? t.length : 0) / 3);
    var IdxArr = vertCount > 65535 ? Uint32Array : Uint16Array;

    if (vertCount <= 0 || triCount <= 0) {
      def._faceNormals = new Float32Array(0);
      def._edges = new IdxArr(0);
      def._edgeCount = 0;
      def._creaseEdges = new IdxArr(0);
      def._creaseCount = 0;
      def._derivedReady = true;
      return def;
    }

    var normals = new Float32Array(triCount * 3);
    var maxEdges = triCount * 3;
    var head = new Int32Array(vertCount);
    head.fill(-1);
    var edgeLo = new Uint32Array(maxEdges);
    var edgeHi = new Uint32Array(maxEdges);
    var edgeF0 = new Int32Array(maxEdges);
    var edgeF1 = new Int32Array(maxEdges);
    var edgeNext = new Int32Array(maxEdges);
    var uniqueCount = 0;

    for (var i = 0; i < triCount; i++) {
      var i0 = t[i * 3];
      var i1 = t[i * 3 + 1];
      var i2 = t[i * 3 + 2];
      var ax = v[i0 * 3], ay = v[i0 * 3 + 1], az = v[i0 * 3 + 2];
      var bx = v[i1 * 3], by = v[i1 * 3 + 1], bz = v[i1 * 3 + 2];
      var cx = v[i2 * 3], cy = v[i2 * 3 + 1], cz = v[i2 * 3 + 2];
      var e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      var e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      var nx = e1y * e2z - e1z * e2y;
      var ny = e1z * e2x - e1x * e2z;
      var nz = e1x * e2y - e1y * e2x;
      var nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (nl > 1e-8) {
        var invNl = 1.0 / nl;
        nx *= invNl; ny *= invNl; nz *= invNl;
      } else {
        nx = 0; ny = 0; nz = 1;
      }
      normals[i * 3] = nx;
      normals[i * 3 + 1] = ny;
      normals[i * 3 + 2] = nz;

      for (var p = 0; p < 3; p++) {
        var u = p === 0 ? i0 : (p === 1 ? i1 : i2);
        var w = p === 0 ? i1 : (p === 1 ? i2 : i0);
        if (u === w || u >= vertCount || w >= vertCount) continue;
        var lo = u < w ? u : w;
        var hi = u < w ? w : u;
        var cur = head[lo];
        var found = -1;
        while (cur !== -1) {
          if (edgeHi[cur] === hi) {
            found = cur;
            break;
          }
          cur = edgeNext[cur];
        }
        if (found === -1) {
          var eIdx = uniqueCount++;
          edgeLo[eIdx] = lo;
          edgeHi[eIdx] = hi;
          edgeF0[eIdx] = i;
          edgeF1[eIdx] = -1;
          edgeNext[eIdx] = head[lo];
          head[lo] = eIdx;
        } else if (edgeF1[found] === -1) {
          edgeF1[found] = i;
        }
      }
    }

    var edges = new IdxArr(uniqueCount * 2);
    var creaseMask = new Uint8Array(uniqueCount);
    var creaseCount = 0;
    var isDense = triCount >= 1600;
    var denseDot = 0.62;
    var simpleDot = 0.86;
    var minCreaseLenSq = isDense ? 0.000064 : 0.0;
    var zonesRef = def.zones;
    for (var e = 0; e < uniqueCount; e++) {
      var elo = edgeLo[e];
      var ehi = edgeHi[e];
      edges[e * 2] = elo;
      edges[e * 2 + 1] = ehi;
      var f0 = edgeF0[e];
      var f1 = edgeF1[e];
      var z0 = (zonesRef && zonesRef.length > f0) ? (zonesRef[f0] | 0) : 0;
      var keepCrease = false;
      if (f1 === -1) {
        keepCrease = z0 !== 2;
      } else {
        var z1 = (zonesRef && zonesRef.length > f1) ? (zonesRef[f1] | 0) : 0;
        var dot =
          normals[f0 * 3] * normals[f1 * 3] +
          normals[f0 * 3 + 1] * normals[f1 * 3 + 1] +
          normals[f0 * 3 + 2] * normals[f1 * 3 + 2];
        if (z0 === 2 && z1 === 2) {
          keepCrease = false;
        } else if (z0 === 1 && z1 === 1) {
          keepCrease = dot < 0.45;
        } else if (isDense) {
          keepCrease = (dot < denseDot) || (z0 !== z1 && z0 !== 2 && z1 !== 2 && dot < 0.90);
        } else {
          keepCrease = dot < simpleDot;
        }
      }
      if (keepCrease && minCreaseLenSq > 0) {
        var edx = v[ehi * 3] - v[elo * 3];
        var edy = v[ehi * 3 + 1] - v[elo * 3 + 1];
        var edz = v[ehi * 3 + 2] - v[elo * 3 + 2];
        if (edx * edx + edy * edy + edz * edz < minCreaseLenSq) {
          keepCrease = false;
        }
      }
      if (keepCrease) {
        creaseMask[e] = 1;
        creaseCount++;
      }
    }

    var creaseEdges = new IdxArr(creaseCount * 2);
    var cOut = 0;
    for (var ce = 0; ce < uniqueCount; ce++) {
      if (creaseMask[ce]) {
        creaseEdges[cOut++] = edgeLo[ce];
        creaseEdges[cOut++] = edgeHi[ce];
      }
    }

    def._faceNormals = normals;
    def._edges = edges;
    def._edgeCount = uniqueCount;
    def._creaseEdges = creaseEdges;
    def._creaseCount = creaseCount;
    def._derivedReady = true;
    if (def.isBuiltIn) {
      builtinDerivedComputedCount++;
    } else {
      externalState.derivedComputedCount++;
    }
    return def;
  }

  function attachLazyDerivedGetters(target, baseDef) {
    Object.defineProperties(target, {
      faceNormals: {
        enumerable: true,
        configurable: true,
        get: function () { return ensureDerived(baseDef)._faceNormals; }
      },
      edges: {
        enumerable: true,
        configurable: true,
        get: function () { return ensureDerived(baseDef)._edges; }
      },
      edgeCount: {
        enumerable: true,
        configurable: true,
        get: function () { return ensureDerived(baseDef)._edgeCount; }
      },
      creaseEdges: {
        enumerable: true,
        configurable: true,
        get: function () { return ensureDerived(baseDef)._creaseEdges; }
      },
      creaseCount: {
        enumerable: true,
        configurable: true,
        get: function () { return ensureDerived(baseDef)._creaseCount; }
      },
      derivedReady: {
        enumerable: false,
        configurable: true,
        get: function () { return Boolean(baseDef._derivedReady); }
      }
    });
    return target;
  }

  function normalizePath(p) {
    return String(p || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/+/, '');
  }

  function basename(p) {
    var norm = normalizePath(p);
    var idx = norm.lastIndexOf('/');
    return idx >= 0 ? norm.slice(idx + 1) : norm;
  }

  function normalizeLookupKey(raw) {
    if (raw === null || raw === undefined) return '';
    var s = String(raw).trim();
    if (!s) return '';
    s = s.replace(/[\s\-]+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
    s = s.replace(/_\d+$/, '');
    return s.toLowerCase();
  }

  function toNumOrNull(v) {
    return (typeof v === 'number' && isFinite(v)) ? v : null;
  }

  function toStrOrNull(v) {
    if (typeof v !== 'string') return null;
    var t = v.trim();
    return t.length > 0 ? t : null;
  }

  function stripBom(txt) {
    if (!txt) return '';
    return txt.charCodeAt(0) === 0xFEFF ? txt.slice(1) : txt;
  }

  function readFileAsText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function (ev) {
        resolve(ev && ev.target ? String(ev.target.result || '') : '');
      };
      reader.onerror = function () {
        reject(new Error('Failed to read file: ' + (file && file.name ? file.name : 'unknown')));
      };
      reader.readAsText(file, 'utf-8');
    });
  }

  function unwrapArray(a) {
    if (Array.isArray(a)) return a;
    if (a && typeof ArrayBuffer !== 'undefined' && typeof ArrayBuffer.isView === 'function' && ArrayBuffer.isView(a) && !(a instanceof DataView)) {
      return a;
    }
    if (a && typeof a === 'object' && Array.isArray(a.value)) return a.value;
    return null;
  }

  function round4(val) {
    var r = Math.round(val * 10000) / 10000;
    return r === 0 ? 0 : r;
  }

  function repairLegacyGltfAxisMap(raw, vertsArr) {
    if (!raw || raw.is_procedural !== false) return null;
    if (typeof raw.engine !== 'string' || !/glb|gltf/i.test(raw.engine)) return null;
    var am = raw.axis_map;
    if (am !== 'yxz' && am !== 'xyz') return null;
    if (!vertsArr || vertsArr.length < 12) return null;

    var isYxz = (am === 'yxz');
    var vLen = Math.floor(vertsArr.length / 3) * 3;
    var tmp = new Float32Array(vLen);
    var minX = Infinity, maxX = -Infinity;
    var minY = Infinity, maxY = -Infinity;
    var minZ = Infinity, maxZ = -Infinity;
    for (var i = 0; i < vLen; i += 3) {
      var px = vertsArr[i], py = vertsArr[i + 1], pz = vertsArr[i + 2];
      var nx = isYxz ? py : px;
      var ny = -pz;
      var nz = isYxz ? px : py;
      if (!isFinite(nx) || !isFinite(ny) || !isFinite(nz)) return null;
      tmp[i] = nx; tmp[i + 1] = ny; tmp[i + 2] = nz;
      if (nx < minX) minX = nx; if (nx > maxX) maxX = nx;
      if (ny < minY) minY = ny; if (ny > maxY) maxY = ny;
      if (nz < minZ) minZ = nz; if (nz > maxZ) maxZ = nz;
    }
    var spanY = maxY - minY;
    if (!(spanY > 1e-6)) return null;
    var midX = (minX + maxX) * 0.5;
    var midY = (minY + maxY) * 0.5;
    var midZ = (minZ + maxZ) * 0.5;
    var inv = 1.0 / spanY;
    var out = new Float32Array(vLen);
    for (var j = 0; j < vLen; j += 3) {
      out[j] = round4((tmp[j] - midX) * inv);
      out[j + 1] = round4((tmp[j + 1] - midY) * inv);
      out[j + 2] = round4((tmp[j + 2] - midZ) * inv);
    }
    return {
      verts: out,
      widthRatio: Math.max(round4((maxX - minX) * inv), 0.01),
      heightRatio: Math.max(round4((maxZ - minZ) * inv), 0.01),
      repaired: true
    };
  }

  function cloneRawMesh(raw, fallbackKey, isArch) {
    if (!raw || typeof raw !== 'object') return null;
    var vertsArr = unwrapArray(raw.verts);
    var trisArr = unwrapArray(raw.tris);
    var matsArr = unwrapArray(raw.mats);
    var zonesArr = unwrapArray(raw.zones);
    if (!vertsArr || !trisArr) return null;
    if (vertsArr.length < 12 || trisArr.length < 3) return null;

    var axisFix = repairLegacyGltfAxisMap(raw, vertsArr);
    var vertCount = Math.floor(vertsArr.length / 3);
    var vLen = vertCount * 3;
    var vertsF32;
    if (axisFix) {
      vertsF32 = axisFix.verts;
    } else if (vertsArr instanceof Float32Array) {
      vertsF32 = new Float32Array(vertsArr.subarray(0, vLen));
    } else {
      vertsF32 = new Float32Array(vLen);
      for (var vi = 0; vi < vLen; vi++) vertsF32[vi] = Number(vertsArr[vi]) || 0;
    }

    var triCount = Math.floor(trisArr.length / 3);
    var tLen = triCount * 3;
    var IdxCtor = vertCount > 65535 ? Uint32Array : Uint16Array;
    var trisTyped = new IdxCtor(tLen);
    for (var ti = 0; ti < tLen; ti++) {
      trisTyped[ti] = trisArr[ti] >>> 0;
    }

    var matsU8 = new Uint8Array(triCount);
    if (matsArr && matsArr.length > 0) {
      var mLim = Math.min(triCount, matsArr.length);
      for (var mi = 0; mi < mLim; mi++) {
        matsU8[mi] = (matsArr[mi] | 0) & 0xFF;
      }
    }

    var zonesU8 = new Uint8Array(triCount);
    if (zonesArr && zonesArr.length >= triCount) {
      for (var zi = 0; zi < triCount; zi++) {
        var zv = Number(zonesArr[zi]);
        zonesU8[zi] = (isFinite(zv) && zv >= 0 && zv <= 8) ? Math.round(zv) : 0;
      }
    } else {
      for (var zf = 0; zf < triCount; zf++) {
        var mv = matsU8[zf];
        zonesU8[zf] = (mv === 1) ? 1 : (mv === 2 ? 2 : (mv === 3 ? 7 : 0));
      }
    }

    var sX = toNumOrNull(raw.scaleX) || toNumOrNull(raw.scale_x) || 1;
    var sZ = toNumOrNull(raw.scaleZ) || toNumOrNull(raw.scale_z) || 1;
    var def = {
      key: toStrOrNull(raw.key) || fallbackKey || 'custom',
      label: toStrOrNull(raw.label) || toStrOrNull(raw.name) || fallbackKey || 'Custom Model',
      defaultLengthM: toNumOrNull(raw.defaultLengthM) || toNumOrNull(raw.default_length_m) || 20,
      widthRatio: axisFix ? axisFix.widthRatio : (toNumOrNull(raw.widthRatio) || toNumOrNull(raw.width_ratio) || 0.6),
      heightRatio: axisFix ? axisFix.heightRatio : (toNumOrNull(raw.heightRatio) || toNumOrNull(raw.height_ratio) || 0.2),
      scaleX: isFinite(sX) ? sX : 1,
      scaleZ: isFinite(sZ) ? sZ : 1,
      isArchetype: (typeof raw.isArchetype === 'boolean') ? raw.isArchetype : (typeof raw.is_procedural === 'boolean' ? (raw.is_procedural && raw.crafted !== true && String(fallbackKey || '').indexOf('craft:') !== 0) : Boolean(isArch)),
      isBuiltIn: false,
      crafted: Boolean(raw.crafted === true || String(fallbackKey || '').indexOf('craft:') === 0),
      fidelity: toStrOrNull(raw.fidelity) || null,
      manufacturerCode: toStrOrNull(raw.manufacturer_code) || null,
      livery: (raw.livery && typeof raw.livery === 'object') ? raw.livery : null,
      hasBakedScale: false,
      axisRepaired: Boolean(axisFix),
      verts: vertsF32,
      tris: trisTyped,
      mats: matsU8,
      zones: zonesU8,
      vertCount: vertCount,
      triCount: triCount,
      _derivedReady: false,
      _faceNormals: null,
      _edges: null,
      _edgeCount: 0,
      _creaseEdges: null,
      _creaseCount: 0
    };
    return attachLazyDerivedGetters(def, def);
  }

  function createEmptyExternalBucket() {
    return {
      loaded: false,
      sourceLabel: '',
      loadedSources: [],
      packProfile: '',
      modelCount: 0,
      derivedComputedCount: 0,
      archetypes: Object.create(null),
      customModels: Object.create(null),
      interiors25d: Object.create(null),
      maps25d: Object.create(null),
      tracks3d: Object.create(null),
      stylePresets: null,
      shipEntries: [],
      byClassName: Object.create(null),
      byId: Object.create(null),
      byName: Object.create(null),
      byFamily: Object.create(null),
      resolvedCache: Object.create(null),
      unmatchedKeys: []
    };
  }

  function cloneBucketForMerge(src) {
    var b = createEmptyExternalBucket();
    if (!src || !src.loaded) return b;
    b.loaded = true;
    b.sourceLabel = src.sourceLabel || '';
    b.loadedSources = Array.isArray(src.loadedSources) ? src.loadedSources.slice() : (src.sourceLabel ? [src.sourceLabel] : []);
    b.packProfile = src.packProfile || '';
    b.modelCount = src.modelCount || 0;
    b.derivedComputedCount = src.derivedComputedCount || 0;
    b.stylePresets = src.stylePresets || null;
    var k;
    for (k in src.archetypes) b.archetypes[k] = src.archetypes[k];
    for (k in src.customModels) b.customModels[k] = src.customModels[k];
    for (k in src.interiors25d) b.interiors25d[k] = src.interiors25d[k];
    for (k in src.maps25d) b.maps25d[k] = src.maps25d[k];
    for (k in src.tracks3d) b.tracks3d[k] = src.tracks3d[k];
    for (var i = 0; i < src.shipEntries.length; i++) b.shipEntries.push(src.shipEntries[i]);
    for (k in src.byClassName) b.byClassName[k] = src.byClassName[k];
    for (k in src.byId) b.byId[k] = src.byId[k];
    for (k in src.byName) b.byName[k] = src.byName[k];
    for (k in src.byFamily) b.byFamily[k] = src.byFamily[k];
    b.unmatchedKeys = Array.isArray(src.unmatchedKeys) ? src.unmatchedKeys.slice() : [];
    return b;
  }

  function mergeDict(target, srcObj, keyPrefix) {
    if (!srcObj || typeof srcObj !== 'object') return 0;
    var keys = Object.keys(srcObj);
    var cnt = 0;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = srcObj[k];
      if (!v || typeof v !== 'object') continue;
      var effKey = toStrOrNull(v.key) || k || (keyPrefix ? (keyPrefix + i) : String(i));
      if (!v.key) v.key = effKey;
      target[effKey] = v;
      if (k && k !== effKey) target[k] = v;
      cnt++;
    }
    return cnt;
  }

  var externalState = createEmptyExternalBucket();

  var activeContext = {
    modelKey: null,
    shipMetrics: null
  };

  var BUILTIN_MODELS = Object.create(null);
  var BUILTIN_SHIPS = Object.create(null);
  var BUILTIN_KEYS = Object.keys(BUILTIN_ARCHETYPES).sort();
  var defaultPackProfile = 'bootstrap-fallback';
  var modelStoreRevision = 1;
  var BOOTSTRAP_MODELS = Object.create(null);
  for (var k = 0; k < BUILTIN_KEYS.length; k++) {
    var mk = BUILTIN_KEYS[k];
    var builtDef = cloneRawMesh(BUILTIN_ARCHETYPES[mk], mk, true);
    if (builtDef) {
      builtDef.isBuiltIn = true;
      builtDef.isArchetype = true;
      BUILTIN_MODELS[mk] = builtDef;
      BOOTSTRAP_MODELS[mk] = builtDef;
      BUILTIN_SHIPS['class_' + mk] = mk;
    }
  }

  function mapArchetypeToTier1Key(archKey) {
    var k = String(archKey || '').toLowerCase();
    if (k === 'gravlev') return 'gravlev';
    if (k === 'ground_utility' || k === 'ground_combat') return 'ground_utility';
    if (k === 'gunship_dropship' || k === 'gunship_heavy' || k === 'freight_medium' ||
        k === 'freight_heavy_hauler' || k === 'explorer_luxury' || k === 'industrial_heavy' ||
        k === 'capital_corvette' || k === 'capital_carrier') {
      return 'gunship_dropship';
    }
    if (k === 'fighter_heavy' || k === 'bomber_torpedo' || k === 'fighter_medium' || k === 'freight_light') {
      return 'fighter_heavy';
    }
    return 'fighter_light';
  }

  function getBootstrapModel(key) {
    if (!key || typeof key !== 'string') return BOOTSTRAP_MODELS['fighter_light'] || null;
    var clean = key.replace(/^(arch|ship|custom):/, '');
    if (BOOTSTRAP_MODELS[clean]) return BOOTSTRAP_MODELS[clean];
    var mapped = mapArchetypeToTier1Key(clean);
    return BOOTSTRAP_MODELS[mapped] || BOOTSTRAP_MODELS['fighter_light'] || null;
  }

  function loadBuiltinArchetypePack(packObj) {
    if (!packObj || typeof packObj !== 'object' || !packObj.models_3d || typeof packObj.models_3d !== 'object') {
      return false;
    }
    var nextModels = Object.create(null);
    var nextKeys = [];
    var mKeys = Object.keys(packObj.models_3d);
    for (var i = 0; i < mKeys.length; i++) {
      var key = mKeys[i];
      var raw = packObj.models_3d[key];
      if (!raw || typeof raw !== 'object') continue;
      var derived = cloneRawMesh(raw, key, true);
      if (!derived) continue;
      derived.isBuiltIn = true;
      derived.isArchetype = true;
      nextModels[derived.key] = derived;
      if (nextKeys.indexOf(derived.key) < 0) nextKeys.push(derived.key);
    }
    if (nextKeys.length === 0) return false;
    nextKeys.sort();
    var nextBuiltinShips = Object.create(null);
    for (var nk = 0; nk < nextKeys.length; nk++) {
      nextBuiltinShips['class_' + nextKeys[nk]] = nextKeys[nk];
    }
    if (Array.isArray(packObj.ships)) {
      for (var si = 0; si < packObj.ships.length; si++) {
        var sp = packObj.ships[si];
        if (!sp || typeof sp !== 'object') continue;
        var spArch = toStrOrNull((sp.model && (sp.model.archetype || sp.model.key)) || sp.archetype || sp.archetype_key);
        if (!spArch) continue;
        spArch = spArch.replace(/^arch:/i, '');
        if (!nextModels[spArch]) continue;
        var cKey = normalizeLookupKey(sp.class_name || sp.className || '');
        if (cKey) nextBuiltinShips[cKey] = spArch;
        var idKey = normalizeLookupKey(sp.id || '');
        if (idKey) nextBuiltinShips[idKey] = spArch;
      }
    }
    BUILTIN_MODELS = nextModels;
    BUILTIN_SHIPS = nextBuiltinShips;
    BUILTIN_KEYS = nextKeys;
    builtinDerivedComputedCount = 0;
    defaultPackProfile = toStrOrNull(packObj.meta && packObj.meta.profile) || 'public-archetypes';
    externalState.resolvedCache = Object.create(null);
    modelStoreRevision++;
    return true;
  }

  function applyExternalBucket(bucket) {
    externalState = bucket || createEmptyExternalBucket();
    activeContext.modelKey = null;
    if (global.ScReplayShipSkins) {
      if (externalState.stylePresets && externalState.stylePresets.mfr_liveries && typeof global.ScReplayShipSkins.setPackMfrLiveries === 'function') {
        global.ScReplayShipSkins.setPackMfrLiveries(externalState.stylePresets.mfr_liveries);
      } else if (typeof global.ScReplayShipSkins.clearPackMfrLiveries === 'function') {
        global.ScReplayShipSkins.clearPackMfrLiveries();
      }
    }
    modelStoreRevision++;
  }

  function clearExternal() {
    asyncLoadSeq++;
    applyExternalBucket(createEmptyExternalBucket());
    if (loadProgressState.active) {
      emitLoadProgress({ active: false, phase: 'idle', loaded: 0, total: 0, percent: 0 });
    }
  }

  function recordUnmatched(raw) {
    if (!raw || externalState.unmatchedKeys.length >= 25) return;
    var s = String(raw).trim();
    if (!s) return;
    if (externalState.unmatchedKeys.indexOf(s) < 0) {
      externalState.unmatchedKeys.push(s);
    }
  }

  function indexShipEntryIntoBucket(bucket, entry) {
    if (!entry || typeof entry !== 'object') return;
    var idVal = toStrOrNull(entry.id) || normalizeLookupKey(entry.class_name);
    if (!idVal) return;
    var archKey = toStrOrNull(entry.archetype);
    var rec = {
      id: idVal,
      class_name: toStrOrNull(entry.class_name) || idVal,
      class_aliases: Array.isArray(entry.class_aliases) ? entry.class_aliases.slice() : [],
      name: toStrOrNull(entry.name) || idVal,
      family: toStrOrNull(entry.family) || null,
      archetype: archKey,
      modelKey: toStrOrNull(entry.modelKey) || archKey,
      manufacturerCode: toStrOrNull(entry.manufacturerCode) || null,
      interior: (entry.interior && typeof entry.interior === 'object') ? entry.interior : null,
      defaultLengthM: toNumOrNull(entry.defaultLengthM) || 20,
      widthRatio: toNumOrNull(entry.widthRatio) || null,
      heightRatio: toNumOrNull(entry.heightRatio) || null,
      scaleX: toNumOrNull(entry.scaleX) || 1,
      scaleZ: toNumOrNull(entry.scaleZ) || 1
    };
    bucket.shipEntries.push(rec);

    var idKey = normalizeLookupKey(rec.id);
    var clsKey = normalizeLookupKey(rec.class_name);
    var nameKey = rec.name ? rec.name.toLowerCase() : '';
    var famKey = rec.family ? normalizeLookupKey(rec.family) : '';

    if (idKey) bucket.byId[idKey] = rec;
    if (clsKey) bucket.byClassName[clsKey] = rec;
    for (var ai = 0; ai < rec.class_aliases.length; ai++) {
      var aliasKey = normalizeLookupKey(rec.class_aliases[ai]);
      if (aliasKey) {
        bucket.byClassName[aliasKey] = rec;
      }
    }
    if (nameKey) bucket.byName[nameKey] = rec;
    if (famKey) bucket.byFamily[famKey] = rec;
  }

  function registerUnifiedShipIntoBucket(bucket, ship, modelsSrc, derivedByKey) {
    if (!ship || typeof ship !== 'object') return;
    var sm = (ship.model && typeof ship.model === 'object') ? ship.model : {};
    var mKey = toStrOrNull(sm.key) || toStrOrNull(sm.archetype);
    var sLen = toNumOrNull(sm.length_m) || (ship.size ? toNumOrNull(ship.size.length_m) : null) || 20;
    var rawModel = (mKey && modelsSrc[mKey]) ? modelsSrc[mKey] : null;
    var isCustomShipModel = Boolean(rawModel && (rawModel.is_procedural === false || rawModel.crafted === true || mKey.indexOf('craft:') === 0 || mKey.indexOf('ded:') === 0));

    var derivedRef = (mKey && derivedByKey[mKey]) ? derivedByKey[mKey] : null;
    var effWidthRatio = (derivedRef && derivedRef.axisRepaired) ? derivedRef.widthRatio : toNumOrNull(sm.width_ratio);
    var effHeightRatio = (derivedRef && derivedRef.axisRepaired) ? derivedRef.heightRatio : toNumOrNull(sm.height_ratio);
    var mfrCode = toStrOrNull(ship.manufacturer_code) || (rawModel ? toStrOrNull(rawModel.manufacturer_code) : null);
    var shipInt = (ship.interior && typeof ship.interior === 'object') ? ship.interior : null;

    indexShipEntryIntoBucket(bucket, {
      id: ship.id,
      class_name: ship.class_name,
      class_aliases: Array.isArray(ship.class_aliases) ? ship.class_aliases : [],
      name: ship.name,
      family: ship.family,
      archetype: mKey,
      modelKey: mKey,
      manufacturerCode: mfrCode,
      interior: shipInt,
      defaultLengthM: sLen,
      widthRatio: effWidthRatio,
      heightRatio: effHeightRatio,
      scaleX: toNumOrNull(sm.scale_x) || 1,
      scaleZ: toNumOrNull(sm.scale_z) || 1
    });

    if (mKey && derivedByKey[mKey] && isCustomShipModel) {
      var base = derivedByKey[mKey];
      var customWrap = attachLazyDerivedGetters({
        key: 'custom:' + (ship.id || mKey),
        archetype: mKey,
        label: ship.name || base.label,
        name: ship.name || base.label,
        defaultLengthM: sLen || base.defaultLengthM,
        widthRatio: base.axisRepaired ? base.widthRatio : (toNumOrNull(sm.width_ratio) || base.widthRatio),
        heightRatio: base.axisRepaired ? base.heightRatio : (toNumOrNull(sm.height_ratio) || base.heightRatio),
        scaleX: 1,
        scaleZ: 1,
        hasBakedScale: true,
        isArchetype: false,
        isBuiltIn: false,
        crafted: base.crafted,
        fidelity: base.fidelity,
        manufacturerCode: mfrCode || base.manufacturerCode || null,
        livery: base.livery || null,
        interiorKey: (shipInt && toStrOrNull(shipInt.key)) || null,
        verts: base.verts,
        tris: base.tris,
        mats: base.mats,
        zones: base.zones,
        vertCount: base.vertCount,
        triCount: base.triCount
      }, base);
      var nId = normalizeLookupKey(ship.id);
      var nCn = normalizeLookupKey(ship.class_name);
      if (nId) bucket.customModels[nId] = customWrap;
      if (nCn) bucket.customModels[nCn] = customWrap;
      if (Array.isArray(ship.class_aliases)) {
        for (var cai = 0; cai < ship.class_aliases.length; cai++) {
          var nAl = normalizeLookupKey(ship.class_aliases[cai]);
          if (nAl && !bucket.customModels[nAl]) {
            bucket.customModels[nAl] = customWrap;
          }
        }
      }
    }
  }

  function registerUnifiedModelIntoBucket(bucket, derivedByKey, mk, raw) {
    if (!raw || typeof raw !== 'object') return false;
    var isCraftOrDed = Boolean(raw.is_procedural === false || raw.crafted === true || mk.indexOf('craft:') === 0 || mk.indexOf('ded:') === 0);
    var isArch = !isCraftOrDed;
    var derived = cloneRawMesh(raw, mk, isArch);
    if (!derived) return false;
    bucket.modelCount++;
    derivedByKey[mk] = derived;
    bucket.archetypes[mk] = derived;
    bucket.archetypes[derived.key] = derived;
    if (isCraftOrDed) {
      var stripped = mk.replace(/^[^:]+:/, '');
      var normSk = normalizeLookupKey(stripped);
      if (normSk) bucket.customModels[normSk] = derived;
    }
    return true;
  }

  function isSupportedShipModelsPackSchema(s) {
    return s === 'apsil_shipmodels_pack/1';
  }
  function isSupportedShipModelsIndexSchema(s) {
    return s === 'apsil_shipmodels_index/1';
  }
  function isSupportedShipModelSchema(s) {
    return s === 'apsil_shipmodel/1';
  }

  function loadFromObjects(indexOrPackObj, archetypesMap, label) {
    if (!indexOrPackObj || typeof indexOrPackObj !== 'object') {
      throw new Error('Invalid shipmodels index or pack object.');
    }
    asyncLoadSeq++;
    var t0 = nowMs();
    var schema = toStrOrNull(indexOrPackObj.schema) || '';
    var isPack = isSupportedShipModelsPackSchema(schema) ||
      (indexOrPackObj.archetypes && !Array.isArray(indexOrPackObj.archetypes) && typeof indexOrPackObj.archetypes === 'object');

    var bucket = createEmptyExternalBucket();
    var archSource = isPack ? indexOrPackObj.archetypes : (archetypesMap && typeof archetypesMap === 'object' ? archetypesMap : {});
    var archKeys = Object.keys(archSource);
    for (var i = 0; i < archKeys.length; i++) {
      var ak = archKeys[i];
      var derived = cloneRawMesh(archSource[ak], ak, true);
      if (derived) {
        bucket.modelCount++;
        bucket.archetypes[derived.key] = derived;
        bucket.archetypes[ak] = derived;
      }
    }

    var customSource = (indexOrPackObj.customModels && typeof indexOrPackObj.customModels === 'object')
      ? indexOrPackObj.customModels
      : (indexOrPackObj.models && typeof indexOrPackObj.models === 'object' ? indexOrPackObj.models : null);
    if (customSource) {
      var cKeys = Object.keys(customSource);
      for (var c = 0; c < cKeys.length; c++) {
        var ck = cKeys[c];
        var cDef = cloneRawMesh(customSource[ck], ck, false);
        if (cDef) {
          bucket.modelCount++;
          var normCk = normalizeLookupKey(cDef.key);
          bucket.customModels[normCk] = cDef;
        }
      }
    }

    var shipsArr = Array.isArray(indexOrPackObj.ships) ? indexOrPackObj.ships : [];
    for (var s = 0; s < shipsArr.length; s++) {
      indexShipEntryIntoBucket(bucket, shipsArr[s]);
    }

    bucket.sourceLabel = toStrOrNull(label) || (isPack ? 'shipmodels_pack.json' : 'external-shipmodels');
    var hasAnyMesh = (Object.keys(bucket.archetypes).length > 0 || Object.keys(bucket.customModels).length > 0 || shipsArr.length > 0);
    if (!hasAnyMesh) {
      clearExternal();
      throw new Error('No valid 3D model meshes or ship mappings found in ShipModels data.');
    }
    bucket.loaded = true;
    applyExternalBucket(bucket);
    loadProgressState.lastLoadMs = Math.round((nowMs() - t0) * 10) / 10;
    return getSummary();
  }

  function loadFromObjectsAsync(indexOrPackObj, archetypesMap, label, options) {
    if (!indexOrPackObj || typeof indexOrPackObj !== 'object') {
      return Promise.reject(new Error('Invalid shipmodels index or pack object.'));
    }
    var opts = (options && typeof options === 'object') ? options : {};
    var budgetMs = (typeof opts.budgetMs === 'number' && opts.budgetMs > 0) ? opts.budgetMs : DEFAULT_COOP_BUDGET_MS;
    var maxSliceItems = (typeof opts.maxItemsPerSlice === 'number' && opts.maxItemsPerSlice > 0) ? Math.floor(opts.maxItemsPerSlice) : 0;
    var onProg = (typeof opts.onProgress === 'function') ? opts.onProgress : null;
    var mySeq = ++asyncLoadSeq;
    var t0 = nowMs();

    var schema = toStrOrNull(indexOrPackObj.schema) || '';
    var isPack = isSupportedShipModelsPackSchema(schema) ||
      (indexOrPackObj.archetypes && !Array.isArray(indexOrPackObj.archetypes) && typeof indexOrPackObj.archetypes === 'object');
    var packLabel = toStrOrNull(label) || (isPack ? 'shipmodels_pack.json' : 'external-shipmodels');
    var archSource = isPack ? indexOrPackObj.archetypes : (archetypesMap && typeof archetypesMap === 'object' ? archetypesMap : {});
    var archKeys = Object.keys(archSource);
    var customSource = (indexOrPackObj.customModels && typeof indexOrPackObj.customModels === 'object')
      ? indexOrPackObj.customModels
      : (indexOrPackObj.models && typeof indexOrPackObj.models === 'object' ? indexOrPackObj.models : null);
    var cKeys = customSource ? Object.keys(customSource) : [];
    var shipsArr = Array.isArray(indexOrPackObj.ships) ? indexOrPackObj.ships : [];

    var totalUnits = Math.max(1, archKeys.length + cKeys.length + shipsArr.length);
    var doneUnits = 0;
    var sliceCount = 1;
    var bucket = createEmptyExternalBucket();

    emitLoadProgress({
      active: true,
      phase: 'models',
      loaded: 0,
      total: totalUnits,
      percent: 0,
      sliceCount: sliceCount,
      lastLoadMs: 0,
      label: packLabel
    }, onProg);

    var aIdx = 0, cIdx = 0, sIdx = 0;

    function runNextSlice() {
      if (mySeq !== asyncLoadSeq) return Promise.reject(createPackLoadAbortError());
      var sliceStart = nowMs();
      var sliceItems = 0;

      while (aIdx < archKeys.length) {
        var ak = archKeys[aIdx++];
        var derived = cloneRawMesh(archSource[ak], ak, true);
        if (derived) {
          bucket.modelCount++;
          bucket.archetypes[derived.key] = derived;
          bucket.archetypes[ak] = derived;
        }
        doneUnits++;
        sliceItems++;
        if ((aIdx < archKeys.length || cIdx < cKeys.length || sIdx < shipsArr.length) &&
            ((maxSliceItems > 0 && sliceItems >= maxSliceItems) || (nowMs() - sliceStart >= budgetMs))) {
          sliceCount++;
          emitLoadProgress({
            active: true,
            phase: 'models',
            loaded: doneUnits,
            total: totalUnits,
            percent: Math.min(99, (doneUnits / totalUnits) * 100),
            sliceCount: sliceCount
          }, onProg);
          return yieldToUi().then(runNextSlice);
        }
      }

      while (cIdx < cKeys.length) {
        var ck = cKeys[cIdx++];
        var cDef = cloneRawMesh(customSource[ck], ck, false);
        if (cDef) {
          bucket.modelCount++;
          var normCk = normalizeLookupKey(cDef.key);
          bucket.customModels[normCk] = cDef;
        }
        doneUnits++;
        sliceItems++;
        if ((cIdx < cKeys.length || sIdx < shipsArr.length) &&
            ((maxSliceItems > 0 && sliceItems >= maxSliceItems) || (nowMs() - sliceStart >= budgetMs))) {
          sliceCount++;
          emitLoadProgress({
            active: true,
            phase: 'models',
            loaded: doneUnits,
            total: totalUnits,
            percent: Math.min(99, (doneUnits / totalUnits) * 100),
            sliceCount: sliceCount
          }, onProg);
          return yieldToUi().then(runNextSlice);
        }
      }

      while (sIdx < shipsArr.length) {
        indexShipEntryIntoBucket(bucket, shipsArr[sIdx++]);
        doneUnits++;
        sliceItems++;
        if (sIdx < shipsArr.length &&
            ((maxSliceItems > 0 && sliceItems >= maxSliceItems) || (nowMs() - sliceStart >= budgetMs))) {
          sliceCount++;
          emitLoadProgress({
            active: true,
            phase: 'ships',
            loaded: doneUnits,
            total: totalUnits,
            percent: Math.min(99, (doneUnits / totalUnits) * 100),
            sliceCount: sliceCount
          }, onProg);
          return yieldToUi().then(runNextSlice);
        }
      }

      bucket.sourceLabel = packLabel;
      var hasAnyMesh = (Object.keys(bucket.archetypes).length > 0 || Object.keys(bucket.customModels).length > 0 || shipsArr.length > 0);
      if (!hasAnyMesh) {
        clearExternal();
        return Promise.reject(new Error('No valid 3D model meshes or ship mappings found in ShipModels data.'));
      }
      bucket.loaded = true;
      applyExternalBucket(bucket);
      var elapsed = Math.round((nowMs() - t0) * 10) / 10;
      emitLoadProgress({
        active: false,
        phase: 'done',
        loaded: totalUnits,
        total: totalUnits,
        percent: 100,
        sliceCount: sliceCount,
        lastLoadMs: elapsed
      }, onProg);
      return Promise.resolve(getSummary());
    }

    return runNextSlice();
  }

  function loadFromUnifiedPack(packObj, label, options) {
    if (!packObj || typeof packObj !== 'object' || !packObj.meta || packObj.meta.schema !== 'apsil_unified_pack/1') {
      throw new Error('Invalid Data Pack object (expected meta.schema apsil_unified_pack/1).');
    }
    asyncLoadSeq++;
    var t0 = nowMs();
    var opts = (options && typeof options === 'object') ? options : {};
    var modelsSrc = (packObj.models_3d && typeof packObj.models_3d === 'object') ? packObj.models_3d : {};
    var shipsArr = Array.isArray(packObj.ships) ? packObj.ships : [];
    var hasMaps = Boolean(packObj.maps_25d && typeof packObj.maps_25d === 'object' && Object.keys(packObj.maps_25d).length > 0);
    var hasTracks = Boolean(packObj.tracks_3d && typeof packObj.tracks_3d === 'object' && Object.keys(packObj.tracks_3d).length > 0);
    var hasInteriors = Boolean(packObj.interiors_25d && typeof packObj.interiors_25d === 'object' && Object.keys(packObj.interiors_25d).length > 0);
    var isAddOnPack = Boolean(shipsArr.length === 0 && Object.keys(modelsSrc).length === 0 && (hasMaps || hasTracks || hasInteriors));
    var shouldMerge = Boolean(externalState.loaded && (opts.merge === true || (opts.merge !== false && isAddOnPack)));

    var bucket = shouldMerge ? cloneBucketForMerge(externalState) : createEmptyExternalBucket();
    var derivedByKey = Object.create(null);

    var mKeys = Object.keys(modelsSrc);
    for (var i = 0; i < mKeys.length; i++) {
      var mk = mKeys[i];
      registerUnifiedModelIntoBucket(bucket, derivedByKey, mk, modelsSrc[mk]);
    }

    if (!shouldMerge || !bucket.packProfile) {
      bucket.packProfile = toStrOrNull(packObj.meta && packObj.meta.profile) || 'community';
    }
    if (packObj.interiors_25d && typeof packObj.interiors_25d === 'object') {
      mergeDict(bucket.interiors25d, packObj.interiors_25d, 'int:');
    }
    if (packObj.maps_25d && typeof packObj.maps_25d === 'object') {
      mergeDict(bucket.maps25d, packObj.maps_25d, 'map:');
    }
    if (packObj.tracks_3d && typeof packObj.tracks_3d === 'object') {
      mergeDict(bucket.tracks3d, packObj.tracks_3d, 'track:');
    }
    if (packObj.style_presets && typeof packObj.style_presets === 'object') {
      bucket.stylePresets = packObj.style_presets;
    }

    for (var s = 0; s < shipsArr.length; s++) {
      registerUnifiedShipIntoBucket(bucket, shipsArr[s], modelsSrc, derivedByKey);
    }

    var packLabel = toStrOrNull(label) || 'unified-pack';
    if (shouldMerge) {
      if (bucket.loadedSources.indexOf(packLabel) < 0) bucket.loadedSources.push(packLabel);
      bucket.sourceLabel = bucket.loadedSources.join(' + ');
    } else {
      bucket.loadedSources = [packLabel];
      bucket.sourceLabel = packLabel;
    }
    var hasAny = (Object.keys(bucket.archetypes).length > 0 || Object.keys(bucket.customModels).length > 0 ||
      bucket.shipEntries.length > 0 || Object.keys(bucket.interiors25d).length > 0 ||
      Object.keys(bucket.maps25d).length > 0 || Object.keys(bucket.tracks3d).length > 0);
    if (!hasAny) {
      clearExternal();
      throw new Error('No valid 3D models, ship mappings, maps, or tracks found in Data Pack.');
    }
    bucket.loaded = true;
    applyExternalBucket(bucket);
    var elapsed = Math.round((nowMs() - t0) * 10) / 10;
    loadProgressState.active = false;
    loadProgressState.phase = 'done';
    loadProgressState.percent = 100;
    loadProgressState.sliceCount = 1;
    loadProgressState.lastLoadMs = elapsed;
    return getSummary();
  }

  function loadFromUnifiedPackAsync(packObj, label, options) {
    if (!packObj || typeof packObj !== 'object' || !packObj.meta || packObj.meta.schema !== 'apsil_unified_pack/1') {
      return Promise.reject(new Error('Invalid Data Pack object (expected meta.schema apsil_unified_pack/1).'));
    }
    var opts = (options && typeof options === 'object') ? options : {};
    var budgetMs = (typeof opts.budgetMs === 'number' && opts.budgetMs > 0) ? opts.budgetMs : DEFAULT_COOP_BUDGET_MS;
    var maxSliceItems = (typeof opts.maxItemsPerSlice === 'number' && opts.maxItemsPerSlice > 0) ? Math.floor(opts.maxItemsPerSlice) : 0;
    var onProg = (typeof opts.onProgress === 'function') ? opts.onProgress : null;
    var mySeq = ++asyncLoadSeq;
    var t0 = nowMs();

    var packLabel = toStrOrNull(label) || 'unified-pack';
    var modelsSrc = (packObj.models_3d && typeof packObj.models_3d === 'object') ? packObj.models_3d : {};
    var mKeys = Object.keys(modelsSrc);
    var shipsArr = Array.isArray(packObj.ships) ? packObj.ships : [];
    var hasMaps = Boolean(packObj.maps_25d && typeof packObj.maps_25d === 'object' && Object.keys(packObj.maps_25d).length > 0);
    var hasTracks = Boolean(packObj.tracks_3d && typeof packObj.tracks_3d === 'object' && Object.keys(packObj.tracks_3d).length > 0);
    var hasInteriors = Boolean(packObj.interiors_25d && typeof packObj.interiors_25d === 'object' && Object.keys(packObj.interiors_25d).length > 0);
    var isAddOnPack = Boolean(shipsArr.length === 0 && mKeys.length === 0 && (hasMaps || hasTracks || hasInteriors));
    var shouldMerge = Boolean(externalState.loaded && (opts.merge === true || (opts.merge !== false && isAddOnPack)));

    var totalUnits = Math.max(1, mKeys.length + shipsArr.length);
    var doneUnits = 0;
    var sliceCount = 1;

    var bucket = shouldMerge ? cloneBucketForMerge(externalState) : createEmptyExternalBucket();
    if (!shouldMerge || !bucket.packProfile) {
      bucket.packProfile = toStrOrNull(packObj.meta && packObj.meta.profile) || 'community';
    }
    if (packObj.interiors_25d && typeof packObj.interiors_25d === 'object') {
      mergeDict(bucket.interiors25d, packObj.interiors_25d, 'int:');
    }
    if (packObj.maps_25d && typeof packObj.maps_25d === 'object') {
      mergeDict(bucket.maps25d, packObj.maps_25d, 'map:');
    }
    if (packObj.tracks_3d && typeof packObj.tracks_3d === 'object') {
      mergeDict(bucket.tracks3d, packObj.tracks_3d, 'track:');
    }
    if (packObj.style_presets && typeof packObj.style_presets === 'object') {
      bucket.stylePresets = packObj.style_presets;
    }
    var derivedByKey = Object.create(null);

    emitLoadProgress({
      active: true,
      phase: 'models',
      loaded: 0,
      total: totalUnits,
      percent: 0,
      sliceCount: sliceCount,
      lastLoadMs: 0,
      label: packLabel
    }, onProg);

    var mIdx = 0;
    var sIdx = 0;

    function runSlice() {
      if (mySeq !== asyncLoadSeq) return Promise.reject(createPackLoadAbortError());
      var sliceStart = nowMs();
      var sliceItems = 0;

      while (mIdx < mKeys.length) {
        var mk = mKeys[mIdx++];
        registerUnifiedModelIntoBucket(bucket, derivedByKey, mk, modelsSrc[mk]);
        doneUnits++;
        sliceItems++;
        if ((mIdx < mKeys.length || sIdx < shipsArr.length) &&
            ((maxSliceItems > 0 && sliceItems >= maxSliceItems) || (nowMs() - sliceStart >= budgetMs))) {
          sliceCount++;
          emitLoadProgress({
            active: true,
            phase: 'models',
            loaded: doneUnits,
            total: totalUnits,
            percent: Math.min(99, (doneUnits / totalUnits) * 100),
            sliceCount: sliceCount
          }, onProg);
          return yieldToUi().then(runSlice);
        }
      }

      while (sIdx < shipsArr.length) {
        registerUnifiedShipIntoBucket(bucket, shipsArr[sIdx++], modelsSrc, derivedByKey);
        doneUnits++;
        sliceItems++;
        if (sIdx < shipsArr.length &&
            ((maxSliceItems > 0 && sliceItems >= maxSliceItems) || (nowMs() - sliceStart >= budgetMs))) {
          sliceCount++;
          emitLoadProgress({
            active: true,
            phase: 'ships',
            loaded: doneUnits,
            total: totalUnits,
            percent: Math.min(99, (doneUnits / totalUnits) * 100),
            sliceCount: sliceCount
          }, onProg);
          return yieldToUi().then(runSlice);
        }
      }

      if (shouldMerge) {
        if (bucket.loadedSources.indexOf(packLabel) < 0) bucket.loadedSources.push(packLabel);
        bucket.sourceLabel = bucket.loadedSources.join(' + ');
      } else {
        bucket.loadedSources = [packLabel];
        bucket.sourceLabel = packLabel;
      }
      var hasAny = (Object.keys(bucket.archetypes).length > 0 || Object.keys(bucket.customModels).length > 0 ||
        bucket.shipEntries.length > 0 || Object.keys(bucket.interiors25d).length > 0 ||
        Object.keys(bucket.maps25d).length > 0 || Object.keys(bucket.tracks3d).length > 0);
      if (!hasAny) {
        clearExternal();
        return Promise.reject(new Error('No valid 3D models, ship mappings, maps, or tracks found in Data Pack.'));
      }
      bucket.loaded = true;
      applyExternalBucket(bucket);
      var elapsed = Math.round((nowMs() - t0) * 10) / 10;
      emitLoadProgress({
        active: false,
        phase: 'done',
        loaded: totalUnits,
        total: totalUnits,
        percent: 100,
        sliceCount: sliceCount,
        lastLoadMs: elapsed
      }, onProg);
      return Promise.resolve(getSummary());
    }

    return runSlice();
  }

  function isBlobLike(x) {
    return Boolean(x && typeof x === 'object' && ((typeof Blob !== 'undefined' && x instanceof Blob) || typeof x.slice === 'function'));
  }

  function extractParsedObjectEntry(item) {
    if (!item || typeof item !== 'object' || isBlobLike(item)) return null;
    if (item.data && typeof item.data === 'object') {
      return { obj: item.data, name: toStrOrNull(item.name) || 'memory.json' };
    }
    return { obj: item, name: toStrOrNull(item.name) || 'memory.json' };
  }

  function loadFromFileList(fileList, options) {
    var files = [];
    if (fileList && typeof fileList.length === 'number') {
      for (var i = 0; i < fileList.length; i++) {
        if (fileList[i]) files.push(fileList[i]);
      }
    }
    if (!files.length) {
      return Promise.reject(new Error('No files selected for ShipModels DB.'));
    }

    // Direct support for already-decompressed / parsed JS objects (e.g. .json.gz packs)
    if (files.length === 1) {
      var parsedEntry = extractParsedObjectEntry(files[0]);
      if (parsedEntry) {
        var pObj = parsedEntry.obj;
        if (pObj.meta && pObj.meta.schema === 'apsil_unified_pack/1') {
          return loadFromUnifiedPackAsync(pObj, parsedEntry.name || 'unified-pack', options);
        }
        if (isSupportedShipModelsPackSchema(pObj.schema) || (pObj.archetypes && !Array.isArray(pObj.archetypes))) {
          return loadFromObjectsAsync(pObj, null, parsedEntry.name || 'shipmodels_pack.json', options);
        }
        if (isSupportedShipModelSchema(pObj.schema) && pObj.key) {
          var singleArchObj = {};
          singleArchObj[pObj.key] = pObj;
          return loadFromObjectsAsync({ schema: 'apsil_shipmodels_index/1', archetypes: [], ships: [] }, singleArchObj, parsedEntry.name || pObj.key, options);
        }
        return Promise.reject(new Error('Unsupported ShipModels object schema (expected apsil_unified_pack/1, apsil_shipmodels_pack/1, or apsil_shipmodel/1).'));
      }
    }

    // Case 1: Single pack JSON file
    if (files.length === 1 && /\.json$/i.test(files[0].name || '')) {
      var single = files[0];
      return readFileAsText(single).then(function (txt) {
        var obj = JSON.parse(stripBom(txt));
        if (!obj || typeof obj !== 'object') {
          throw new Error('Invalid JSON in ' + (single.name || 'shipmodels file'));
        }
        if (obj.meta && obj.meta.schema === 'apsil_unified_pack/1') {
          return loadFromUnifiedPackAsync(obj, single.name || 'unified-pack', options);
        }
        if (isSupportedShipModelsPackSchema(obj.schema) || (obj.archetypes && !Array.isArray(obj.archetypes))) {
          return loadFromObjectsAsync(obj, null, single.name || 'shipmodels_pack.json', options);
        }
        if (isSupportedShipModelSchema(obj.schema) && obj.key) {
          var singleArch = {};
          singleArch[obj.key] = obj;
          return loadFromObjectsAsync({ schema: 'apsil_shipmodels_index/1', archetypes: [], ships: [] }, singleArch, single.name || obj.key, options);
        }
        throw new Error('Unsupported ShipModels JSON schema. Select shipmodels_pack.json or the data/shipmodels folder.');
      });
    }

    // Case 2: Folder selection (data/shipmodels containing index.json + archetypes/*.json, or pack inside folder)
    var indexFile = null;
    var packFile = null;
    var archFiles = [];
    for (var f = 0; f < files.length; f++) {
      var fl = files[f];
      var rel = normalizePath(fl.webkitRelativePath || fl.name || '');
      var base = basename(rel).toLowerCase();
      if (!/\.json$/i.test(base)) continue;
      if (base === 'shipmodels_pack.json') {
        packFile = fl;
      } else if (base === 'index.json' && (!indexFile || rel.split('/').length < normalizePath(indexFile.webkitRelativePath || indexFile.name).split('/').length)) {
        indexFile = fl;
      } else if (rel.toLowerCase().indexOf('archetypes/') >= 0 || base.indexOf('index') < 0) {
        archFiles.push(fl);
      }
    }

    if (indexFile) {
      return readFileAsText(indexFile).then(function (idxTxt) {
        var idxObj = JSON.parse(stripBom(idxTxt));
        if (!idxObj || !isSupportedShipModelsIndexSchema(idxObj.schema)) {
          if (packFile) {
            return readFileAsText(packFile).then(function (pTxt) {
              return loadFromObjectsAsync(JSON.parse(stripBom(pTxt)), null, packFile.name || 'shipmodels_pack.json', options);
            });
          }
          throw new Error('Selected folder does not contain a valid apsil_shipmodels_index/1 index.json.');
        }

        var wantedByPath = Object.create(null);
        var wantedByBase = Object.create(null);
        var archList = Array.isArray(idxObj.archetypes) ? idxObj.archetypes : [];
        for (var a = 0; a < archList.length; a++) {
          var ae = archList[a];
          if (ae && ae.path) {
            var np = normalizePath(ae.path).toLowerCase();
            wantedByPath[np] = ae.key;
            wantedByBase[basename(np)] = ae.key;
          } else if (ae && ae.key) {
            wantedByBase[(ae.key + '.json').toLowerCase()] = ae.key;
          }
        }

        var archMap = Object.create(null);
        var promises = [];
        for (var j = 0; j < archFiles.length; j++) {
          (function (af) {
            var relA = normalizePath(af.webkitRelativePath || af.name || '').toLowerCase();
            var baseA = basename(relA);
            var matchedKey = wantedByBase[baseA] || null;
            if (!matchedKey) {
              for (var wp in wantedByPath) {
                if (relA.indexOf(wp) >= 0) { matchedKey = wantedByPath[wp]; break; }
              }
            }
            if (!matchedKey && relA.indexOf('archetypes/') < 0) return;
            promises.push(readFileAsText(af).then(function (txt) {
              try {
                var aObj = JSON.parse(stripBom(txt));
                if (aObj && unwrapArray(aObj.verts) && unwrapArray(aObj.tris)) {
                  var key = toStrOrNull(aObj.key) || matchedKey || baseA.replace(/\.json$/i, '');
                  archMap[key] = aObj;
                }
              } catch (e) {
                // ignore malformed sibling file
              }
            }));
          })(archFiles[j]);
        }

        return Promise.all(promises).then(function () {
          if (Object.keys(archMap).length === 0 && packFile) {
            return readFileAsText(packFile).then(function (pTxt) {
              return loadFromObjectsAsync(JSON.parse(stripBom(pTxt)), null, packFile.name || 'shipmodels_pack.json', options);
            });
          }
          var relRoot = normalizePath(indexFile.webkitRelativePath || indexFile.name || 'data/shipmodels');
          var label = relRoot.indexOf('/') >= 0 ? relRoot.slice(0, relRoot.lastIndexOf('/')) : relRoot;
          return loadFromObjectsAsync(idxObj, archMap, label, options);
        });
      });
    }

    if (packFile) {
      return readFileAsText(packFile).then(function (pTxt) {
        return loadFromObjectsAsync(JSON.parse(stripBom(pTxt)), null, packFile.name || 'shipmodels_pack.json', options);
      });
    }

    return Promise.reject(new Error('No index.json or shipmodels_pack.json found in selection.'));
  }

  function listArchetypes() {
    var seen = Object.create(null);
    var out = [];
    for (var b = 0; b < BUILTIN_KEYS.length; b++) {
      var bk = BUILTIN_KEYS[b];
      if (!seen[bk]) {
        seen[bk] = true;
        out.push(bk);
      }
    }
    var keys = Object.keys(externalState.archetypes);
    for (var i = 0; i < keys.length; i++) {
      var def = externalState.archetypes[keys[i]];
      if (def && def.key && !seen[def.key]) {
        seen[def.key] = true;
        out.push(def.key);
      }
    }
    out.sort();
    return out;
  }

  function isPosFinite(v) {
    return typeof v === 'number' && isFinite(v) && v > 0;
  }

  function classifyModelSource(modelKey) {
    if (!modelKey || modelKey === 'delta' || typeof modelKey !== 'string') {
      return 'builtin-fallback';
    }
    var def = getModel(modelKey);
    if (!def) return 'builtin-fallback';
    if (modelKey.indexOf('custom:') === 0 || (!def.isArchetype && !def.isBuiltIn && externalState.loaded)) {
      return 'pack-custom';
    }
    if (externalState.loaded && !def.isBuiltIn) {
      return 'pack-archetype';
    }
    return 'builtin-fallback';
  }

  function classifyPhysicsStatus(shipMetrics) {
    if (!shipMetrics || typeof shipMetrics !== 'object') return 'generic';
    var ph = (shipMetrics.physics && typeof shipMetrics.physics === 'object') ? shipMetrics.physics : null;
    if (ph && (isPosFinite(ph.maxG) || isPosFinite(ph.maxLinearAccelMps2) || isPosFinite(ph.boostPitchDps) || isPosFinite(ph.boostYawDps) || isPosFinite(ph.boostRollDps))) {
      return 'pack-physics';
    }
    var flt = (shipMetrics.flight && typeof shipMetrics.flight === 'object') ? shipMetrics.flight : null;
    if (flt && (isPosFinite(flt.maxMps) || isPosFinite(flt.scmMps) || isPosFinite(flt.pitchDps) || isPosFinite(flt.yawDps) || isPosFinite(flt.rollDps))) {
      return 'pack-physics';
    }
    return 'generic';
  }

  function setActiveContext(modelKey, shipMetrics) {
    if (typeof modelKey === 'string') {
      activeContext.modelKey = modelKey || null;
    } else if (modelKey === null) {
      activeContext.modelKey = null;
    }
    if (arguments.length >= 2) {
      activeContext.shipMetrics = shipMetrics || null;
    }
  }

  function getSummary(optModelKey, optShipMetrics) {
    var effKey = (typeof optModelKey === 'string') ? optModelKey : activeContext.modelKey;
    var effMetrics = (arguments.length >= 2) ? optShipMetrics : activeContext.shipMetrics;
    return {
      loaded: externalState.loaded,
      sourceLabel: externalState.loaded ? externalState.sourceLabel : 'built-in',
      loadedSources: externalState.loaded ? externalState.loadedSources.slice() : [],
      defaultPackProfile: defaultPackProfile,
      packProfile: externalState.loaded ? (externalState.packProfile || 'community') : defaultPackProfile,
      builtinArchetypeCount: BUILTIN_KEYS.length,
      archetypeCount: listArchetypes().length,
      modelCount: externalState.modelCount || 0,
      derivedComputedCount: externalState.derivedComputedCount || 0,
      builtinDerivedComputedCount: builtinDerivedComputedCount,
      shipCount: externalState.shipEntries.length,
      interiorCount: Object.keys(externalState.interiors25d).length,
      mapCount: listMaps25d().length,
      trackCount: listTracks3d().length,
      activeModelKey: effKey || null,
      activeModelSource: classifyModelSource(effKey),
      physicsStatus: classifyPhysicsStatus(effMetrics),
      loadProgress: getLoadProgress(),
      unmatchedKeys: externalState.unmatchedKeys.slice()
    };
  }

  function getRevision() {
    return modelStoreRevision;
  }

  function listUniqueDictValues(dict) {
    if (!dict) return [];
    var seen = Object.create(null);
    var out = [];
    var keys = Object.keys(dict);
    for (var i = 0; i < keys.length; i++) {
      var item = dict[keys[i]];
      if (!item || typeof item !== 'object') continue;
      var k = item.key || keys[i];
      if (!seen[k]) {
        seen[k] = true;
        out.push(item);
      }
    }
    return out;
  }

  function getMap25d(mapKey) {
    if (!mapKey || !externalState.maps25d) return null;
    return externalState.maps25d[mapKey] || null;
  }

  function listMaps25d() {
    return listUniqueDictValues(externalState.maps25d);
  }

  function getTrack3d(trackKey) {
    if (!trackKey || !externalState.tracks3d) return null;
    return externalState.tracks3d[trackKey] || null;
  }

  function listTracks3d() {
    return listUniqueDictValues(externalState.tracks3d);
  }

  function classifyGameModeCategory(rawMode) {
    var s = String(rawMode || '').trim().toLowerCase();
    if (!s) return 'unknown';
    if (s.indexOf('ea_fps') === 0 || s === 'ea_elimination' || s === 'ea_teamelimination' ||
        s === 'ea_control' || s === 'ea_laststand') {
      return 'fps';
    }
    if (s.indexOf('race') >= 0) return 'race';
    if (s === 'ea_freeflight' || s === 'ea_squadronbattle' || s === 'ea_battleroyale' ||
        s === 'ea_pirateswarm' || s === 'ea_vanduulswarm' || s === 'ea_duel') {
      return 'dogfight';
    }
    if (s === 'sc_default') return 'pu';
    return 'unknown';
  }

  function collectDatasetSpatialSignature(dataset) {
    var sig = {
      planets: [],
      locations: [],
      zones: [],
      gameModes: [],
      medianPos: null,
      domain: 'unknown',
      gameModeCategory: 'unknown',
      isFpsDominant: false,
      hasFlightTelemetry: false
    };
    if (!dataset || !Array.isArray(dataset.frames) || !dataset.frames.length) return sig;
    var frames = dataset.frames;
    var step = Math.max(1, Math.floor(frames.length / 200));
    var pSet = Object.create(null), lSet = Object.create(null), zSet = Object.create(null), gSet = Object.create(null);
    var xs = [], ys = [], zs = [];
    var dxs = [], dys = [], dzs = [];
    var sampledFrames = 0;
    var pilotOrVehFrames = 0;
    var fpsFrames = 0;
    var maxSampledSpeedMps = 0;
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (var i = 0; i < frames.length; i += step) {
      var fr = frames[i];
      if (!fr) continue;
      sampledFrames++;
      var loc = fr.location || {};
      if (loc.planet) pSet[String(loc.planet).trim().replace(/_\d{4,}$/, '').toLowerCase()] = true;
      if (loc.current_location) lSet[String(loc.current_location).trim().replace(/_\d{4,}$/, '').toLowerCase()] = true;
      if (loc.local_container_zone) zSet[String(loc.local_container_zone).trim().replace(/_\d{4,}$/, '').toLowerCase()] = true;
      if (loc.ship_zone) zSet[String(loc.ship_zone).trim().replace(/_\d{4,}$/, '').toLowerCase()] = true;
      if (fr.game && fr.game.game_mode) gSet[String(fr.game.game_mode).trim().toLowerCase()] = true;
      var act = fr.actor || null;
      var ac = fr.actorContext || null;
      var veh = fr.vehicle || null;
      var locoStr = (act && act.locomotion) ? String(act.locomotion) : '';
      if ((ac && (ac.mode === 'PILOT' || ac.mode === 'TURRET' || ac.inShip || ac.insideShipZone)) ||
          (locoStr && /PILOT|SEATED/i.test(locoStr)) ||
          (veh && (veh.class_name || veh.name || veh.health != null || veh.shield_level != null))) {
        pilotOrVehFrames++;
      }
      if ((ac && (ac.isOnFoot || ac.isEva)) ||
          (locoStr && /ON_FOOT|WALK|RUN|SPRINT|CROUCH|PRONE|EVA|ZERO_G/i.test(locoStr))) {
        fpsFrames++;
      }
      var spd = null;
      if (typeof fr.speedMps === 'number' && isFinite(fr.speedMps)) spd = fr.speedMps;
      else if (fr.movement && typeof fr.movement.grpc_speed_mps === 'number' && isFinite(fr.movement.grpc_speed_mps)) spd = fr.movement.grpc_speed_mps;
      else if (fr.movement && typeof fr.movement.ocr_speed_mps === 'number' && isFinite(fr.movement.ocr_speed_mps)) spd = fr.movement.ocr_speed_mps;
      if (spd !== null && spd > maxSampledSpeedMps) maxSampledSpeedMps = spd;
      var wp = (fr.cleanPos && fr.cleanPos.PLANET_FIXED) || (fr.pos && fr.pos.PLANET_FIXED) || loc.world_pos_m;
      if (wp && isFinite(wp.x) && isFinite(wp.y) && isFinite(wp.z) &&
          Math.abs(wp.x) < 1e7 && Math.abs(wp.y) < 1e7 && Math.abs(wp.z) < 1e7) {
        xs.push(wp.x); ys.push(wp.y); zs.push(wp.z);
        if (wp.x < minX) minX = wp.x;
        if (wp.x > maxX) maxX = wp.x;
        if (wp.y < minY) minY = wp.y;
        if (wp.y > maxY) maxY = wp.y;
        if (wp.z < minZ) minZ = wp.z;
        if (wp.z > maxZ) maxZ = wp.z;
      } else {
        var wpDeep = (fr.cleanPos && fr.cleanPos.SOLAR_SYSTEM) || (fr.pos && fr.pos.SOLAR_SYSTEM) || loc.world_pos_m;
        var wf = loc.world_frame || '';
        if (wpDeep && isFinite(wpDeep.x) && isFinite(wpDeep.y) && isFinite(wpDeep.z) &&
            (wf === 'ROOT' || wf === 'SOLAR_SYSTEM' || wf === '')) {
          dxs.push(wpDeep.x); dys.push(wpDeep.y); dzs.push(wpDeep.z);
        }
      }
    }
    sig.planets = Object.keys(pSet);
    sig.locations = Object.keys(lSet);
    sig.zones = Object.keys(zSet);
    sig.gameModes = Object.keys(gSet);
    var posSpanM = 0;
    var useDeepSpace = dxs.length > 0 && xs.length < Math.max(5, Math.floor(0.1 * (xs.length + dxs.length)));
    if (xs.length > 0 && !useDeepSpace) {
      xs.sort(function (a, b) { return a - b; });
      ys.sort(function (a, b) { return a - b; });
      zs.sort(function (a, b) { return a - b; });
      var mid = Math.floor(xs.length / 2);
      sig.medianPos = [xs[mid], ys[mid], zs[mid]];
      if (xs.length >= 2) {
        posSpanM = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ);
      }
    } else if (dxs.length > 0) {
      var sdx = dxs.slice().sort(function (a, b) { return a - b; });
      var sdy = dys.slice().sort(function (a, b) { return a - b; });
      var sdz = dzs.slice().sort(function (a, b) { return a - b; });
      var dMid0 = Math.floor(sdx.length / 2);
      var dMx = sdx[dMid0], dMy = sdy[dMid0], dMz = sdz[dMid0];
      var fxs = [], fys = [], fzs = [];
      var dMinX = Infinity, dMaxX = -Infinity, dMinY = Infinity, dMaxY = -Infinity, dMinZ = Infinity, dMaxZ = -Infinity;
      for (var di = 0; di < dxs.length; di++) {
        if (Math.hypot(dxs[di] - dMx, dys[di] - dMy, dzs[di] - dMz) <= 5e5) {
          fxs.push(dxs[di]); fys.push(dys[di]); fzs.push(dzs[di]);
          if (dxs[di] < dMinX) dMinX = dxs[di];
          if (dxs[di] > dMaxX) dMaxX = dxs[di];
          if (dys[di] < dMinY) dMinY = dys[di];
          if (dys[di] > dMaxY) dMaxY = dys[di];
          if (dzs[di] < dMinZ) dMinZ = dzs[di];
          if (dzs[di] > dMaxZ) dMaxZ = dzs[di];
        }
      }
      if (fxs.length > 0) {
        fxs.sort(function (a, b) { return a - b; });
        fys.sort(function (a, b) { return a - b; });
        fzs.sort(function (a, b) { return a - b; });
        var fMid = Math.floor(fxs.length / 2);
        sig.medianPos = [fxs[fMid], fys[fMid], fzs[fMid]];
        if (fxs.length >= 2) {
          posSpanM = Math.hypot(dMaxX - dMinX, dMaxY - dMinY, dMaxZ - dMinZ);
        }
      }
    }
    var gameModeCategory = (dataset.gameModeInfo && dataset.gameModeInfo.category && dataset.gameModeInfo.category !== 'unknown')
      ? String(dataset.gameModeInfo.category)
      : 'unknown';
    if (gameModeCategory === 'unknown' && sig.gameModes.length > 0) {
      var hasFpsGm = false, hasRaceGm = false, hasDogfightGm = false, hasPuGm = false;
      for (var gi = 0; gi < sig.gameModes.length; gi++) {
        var gc = classifyGameModeCategory(sig.gameModes[gi]);
        if (gc === 'fps') hasFpsGm = true;
        else if (gc === 'race') hasRaceGm = true;
        else if (gc === 'dogfight') hasDogfightGm = true;
        else if (gc === 'pu') hasPuGm = true;
      }
      if (hasFpsGm) gameModeCategory = 'fps';
      else if (hasRaceGm) gameModeCategory = 'race';
      else if (hasDogfightGm) gameModeCategory = 'dogfight';
      else if (hasPuGm) gameModeCategory = 'pu';
    }
    var flightFrameRatio = sampledFrames > 0 ? (pilotOrVehFrames / sampledFrames) : 0;
    var hasFlightTelemetry = Boolean((dataset.envSummary && dataset.envSummary.hasVehicleTelemetry) || pilotOrVehFrames > 0);
    var isFpsDominant = Boolean((dataset.envSummary && dataset.envSummary.isFpsDominant) ||
      gameModeCategory === 'fps' ||
      (sampledFrames > 0 && (fpsFrames / sampledFrames) >= 0.7 && !hasFlightTelemetry));
    var domain = 'unknown';
    if (gameModeCategory === 'fps') domain = 'fps';
    else if (gameModeCategory === 'race' || gameModeCategory === 'dogfight') domain = 'flight';
    else if (isFpsDominant && flightFrameRatio < 0.35) domain = 'fps';
    else if (flightFrameRatio >= 0.25 || hasFlightTelemetry || maxSampledSpeedMps > 35 || posSpanM > 220) domain = 'flight';
    else if (fpsFrames > 0 || (posSpanM > 0 && posSpanM <= 180 && maxSampledSpeedMps <= 25)) domain = 'fps';
    sig.gameModeCategory = gameModeCategory;
    sig.isFpsDominant = isFpsDominant;
    sig.hasFlightTelemetry = hasFlightTelemetry;
    sig.domain = domain;
    return sig;
  }

  function anyPatternMatches(patterns, values) {
    if (!Array.isArray(patterns) || !patterns.length || !Array.isArray(values) || !values.length) return false;
    for (var i = 0; i < patterns.length; i++) {
      var pat = String(patterns[i] || '').trim().toLowerCase();
      if (!pat) continue;
      for (var j = 0; j < values.length; j++) {
        if (values[j].indexOf(pat) >= 0) return true;
      }
    }
    return false;
  }

  function pointInBounds3d(pt, bounds, marginM) {
    if (!pt || !bounds || !Array.isArray(bounds.min) || !Array.isArray(bounds.max)) return false;
    var m = marginM || 0;
    return pt[0] >= bounds.min[0] - m && pt[0] <= bounds.max[0] + m &&
           pt[1] >= bounds.min[1] - m && pt[1] <= bounds.max[1] + m &&
           pt[2] >= bounds.min[2] - m && pt[2] <= bounds.max[2] + m;
  }

  function resolveMap25dForDataset(dataset) {
    var list = listMaps25d();
    if (!list.length || !dataset) return null;
    var sig = collectDatasetSpatialSignature(dataset);
    if (sig.domain === 'flight') return null;
    var best = null, bestScore = 0;
    for (var i = 0; i < list.length; i++) {
      var mp = list[i];
      var m = mp.match || {};
      var gmList = (Array.isArray(m.game_modes) && m.game_modes.length)
        ? m.game_modes
        : (Array.isArray(mp.game_modes) ? mp.game_modes : []);
      var gmMatched = gmList.length > 0 && anyPatternMatches(gmList, sig.gameModes);
      if (gmList.length > 0 && sig.gameModes.length > 0 && !gmMatched) continue;
      var inBounds = Boolean(sig.medianPos && pointInBounds3d(sig.medianPos, m.bounds_world_m, 25));
      if (sig.domain === 'unknown' && m.bounds_world_m && !inBounds) continue;
      var score = 0;
      if (anyPatternMatches(m.location_patterns, sig.locations)) score += 40;
      if (anyPatternMatches(m.zone_patterns, sig.zones)) score += 35;
      if (anyPatternMatches(m.planet_patterns, sig.planets)) score += 15;
      if (gmMatched) score += 20;
      if (inBounds) score += 50;
      if (score >= 35 && score > bestScore) {
        bestScore = score;
        best = mp;
      }
    }
    return best;
  }

  function resolveTrack3dForDataset(dataset) {
    var list = listTracks3d();
    if (!list.length || !dataset) return null;
    var sig = collectDatasetSpatialSignature(dataset);
    if (sig.domain === 'fps') return null;
    var best = null, bestScore = 0;
    for (var i = 0; i < list.length; i++) {
      var tr = list[i];
      var m = tr.match || {};
      var gmList = (Array.isArray(m.game_modes) && m.game_modes.length)
        ? m.game_modes
        : (Array.isArray(tr.game_modes) ? tr.game_modes : []);
      var gmMatched = gmList.length > 0 && anyPatternMatches(gmList, sig.gameModes);
      if (gmList.length > 0 && sig.gameModes.length > 0 && !gmMatched) continue;
      var score = 0;
      var planetPats = Array.isArray(m.planet_patterns) ? m.planet_patterns.slice() : [];
      if (tr.planet && planetPats.indexOf(tr.planet) < 0) planetPats.push(tr.planet);
      if (anyPatternMatches(m.location_patterns, sig.locations)) score += 35;
      if (anyPatternMatches(m.zone_patterns, sig.zones)) score += 30;
      if (anyPatternMatches(planetPats, sig.planets)) score += 25;
      if (gmMatched) score += 20;
      if (sig.medianPos && pointInBounds3d(sig.medianPos, m.bounds_world_m, 150)) score += 60;
      else if (sig.medianPos && Array.isArray(tr.checkpoints)) {
        for (var ci = 0; ci < tr.checkpoints.length; ci++) {
          var cp = tr.checkpoints[ci];
          if (cp && Array.isArray(cp.pos_m) && Math.hypot(sig.medianPos[0] - cp.pos_m[0], sig.medianPos[1] - cp.pos_m[1], sig.medianPos[2] - cp.pos_m[2]) <= 400) {
            score += 50;
            break;
          }
        }
      }
      if (score >= 40 && score > bestScore) {
        bestScore = score;
        best = tr;
      }
    }
    return best;
  }

  function getInterior(intKey) {
    if (!intKey || !externalState.interiors25d) return null;
    return externalState.interiors25d[intKey] || null;
  }

  function getInteriorForShip(ctx) {
    if (!externalState.loaded || !externalState.interiors25d) return null;
    var keys = Object.keys(externalState.interiors25d);
    if (keys.length === 0) return null;
    ctx = ctx || {};
    var modelKey = toStrOrNull(ctx.modelKey);
    if (modelKey) {
      var def = getModel(modelKey);
      if (def && def.interiorKey && externalState.interiors25d[def.interiorKey]) {
        return externalState.interiors25d[def.interiorKey];
      }
      if (def && def.archetype) {
        var archBase = String(def.archetype).replace(/^[^:]+:/, '');
        if (archBase && externalState.interiors25d['int:' + archBase]) {
          return externalState.interiors25d['int:' + archBase];
        }
      }
    }
    var fr = ctx.frame || {};
    var loc = fr.location || {};
    var veh = fr.vehicle || {};
    var sm = ctx.shipMetrics || {};
    var entry = lookupExternalShip({
      className: toStrOrNull(ctx.className) || toStrOrNull(veh.class_name) || toStrOrNull(sm.className),
      id: toStrOrNull(ctx.id) || toStrOrNull(sm.id),
      vehClass: toStrOrNull(ctx.vehClass) || toStrOrNull(veh.class_name),
      shipZone: toStrOrNull(ctx.shipZone) || toStrOrNull(loc.ship_zone),
      name: toStrOrNull(ctx.name) || toStrOrNull(veh.name) || toStrOrNull(sm.name)
    });
    if (entry && entry.interior && entry.interior.key && externalState.interiors25d[entry.interior.key]) {
      return externalState.interiors25d[entry.interior.key];
    }
    if (entry && entry.modelKey) {
      var fam = String(entry.modelKey).replace(/^[^:]+:/, '');
      if (fam && externalState.interiors25d['int:' + fam]) {
        return externalState.interiors25d['int:' + fam];
      }
    }
    if (modelKey) {
      var mkFam = modelKey.replace(/^[^:]+:/, '');
      if (mkFam && externalState.interiors25d['int:' + mkFam]) {
        return externalState.interiors25d['int:' + mkFam];
      }
    }
    return null;
  }

  function getStylePresets() {
    return externalState.stylePresets;
  }

  function classifyArchetypeFromMetadata(candidates) {
    if (!candidates || typeof candidates !== 'object') return null;
    var flags = candidates.flags || {};
    var isSpace = Boolean(flags.isSpaceship);
    var isVeh = Boolean(flags.isVehicle);
    var isGrav = Boolean(flags.isGravlev);
    var isSuit = Boolean(flags.isPowerSuit);
    var szClass = toNumOrNull(candidates.sizeClass);
    var lenM = toNumOrNull(candidates.lengthM);
    var career = toStrOrNull(candidates.career) || '';
    var role = toStrOrNull(candidates.role) || '';

    if (!isSpace && !isVeh && !isGrav && !isSuit && !career && !role && szClass === null) {
      return null;
    }
    var sz = szClass !== null ? szClass : 0;
    var lm = lenM !== null ? lenM : 0;

    if (isGrav) return 'gravlev';
    if (isSuit) return 'ground_utility';
    if (isVeh && !isSpace) {
      if (/Tank|Anti-Air|Anti-Vehicle|Combat/i.test(role) || career === 'Combat') return 'ground_combat';
      return 'ground_utility';
    }
    if (sz >= 6 || lm >= 100 || /Corvette|Frigate|Destroyer|Carrier/i.test(role)) {
      if (career === 'Industrial') return 'industrial_heavy';
      if (/Luxury Touring/i.test(role)) return 'explorer_luxury';
      if (/Heavy Freight/i.test(role)) return 'freight_medium';
      return 'capital_corvette';
    }
    if (/Snub|Racing/i.test(role) || career === 'Competition' || (sz <= 1 && lm > 0 && lm <= 15 && career === 'Combat')) {
      return 'snub_racer';
    }
    if (career === 'Industrial' || /Mining|Salvage|Science/i.test(role)) {
      if (sz >= 3 || lm >= 32) return 'industrial_heavy';
      return 'freight_light';
    }
    if (/Gunship|Gun Ship|Dropship/i.test(role) || career === 'Gunship') {
      return 'gunship_dropship';
    }
    if (/Heavy Fighter|Heavy Bomber|Interdiction|Bomber/i.test(role) || (career === 'Combat' && (sz >= 3 || lm >= 28))) {
      return 'fighter_heavy';
    }
    if (/Medium Fighter/i.test(role)) return 'fighter_medium';
    if (/Light Fighter|Stealth Fighter|Interceptor/i.test(role) || career === 'Combat') return 'fighter_light';
    if (/Exploration|Support/i.test(career) || /Expedition|Luxury|Touring|Medical|Refueling|Recovery|Reporting/i.test(role)) {
      if (/Refueling/i.test(role) && sz >= 5) return 'freight_medium';
      if (sz >= 3 || lm >= 26 || /Luxury|Touring|Medical|Expedition/i.test(role)) return 'explorer_luxury';
      return 'freight_light';
    }
    if (sz >= 4 || lm >= 34 || /Medium Freight|Heavy Freight|Modular/i.test(role)) return 'freight_medium';
    return 'freight_light';
  }

  function lookupExternalShip(candidates) {
    var order = ['className', 'id', 'vehClass', 'shipZone'];
    for (var i = 0; i < order.length; i++) {
      var raw = toStrOrNull(candidates[order[i]]);
      if (!raw) continue;
      var key = normalizeLookupKey(raw);
      if (!key) continue;

      if (externalState.byClassName[key]) return externalState.byClassName[key];
      if (externalState.byId[key]) return externalState.byId[key];

      var parts = key.split('_');
      while (parts.length > 2) {
        parts.pop();
        var shortened = parts.join('_');
        if (externalState.byClassName[shortened]) return externalState.byClassName[shortened];
        if (externalState.byId[shortened]) return externalState.byId[shortened];
        if (externalState.byFamily[shortened]) return externalState.byFamily[shortened];
      }
      if (externalState.byFamily[key]) return externalState.byFamily[key];
    }

    var nameOrder = ['name', 'vehName'];
    for (var n = 0; n < nameOrder.length; n++) {
      var nv = toStrOrNull(candidates[nameOrder[n]]);
      if (!nv) continue;
      var nk = nv.toLowerCase();
      if (externalState.byName[nk]) return externalState.byName[nk];
    }
    return null;
  }

  function getArchetypeDef(archKey) {
    if (!archKey) return null;
    return externalState.archetypes[archKey] || BUILTIN_MODELS[archKey] || null;
  }

  function resolveModelKey(candidates) {
    if (!candidates || typeof candidates !== 'object') return null;

    // 1. External bespoke (non-archetype) custom models override everything when explicitly provided
    if (externalState.loaded && Object.keys(externalState.customModels).length > 0) {
      var customOrder = ['className', 'id', 'vehClass', 'shipZone'];
      for (var c = 0; c < customOrder.length; c++) {
        var cRaw = toStrOrNull(candidates[customOrder[c]]);
        if (!cRaw) continue;
        var ck = normalizeLookupKey(cRaw);
        if (ck && externalState.customModels[ck]) {
          return 'custom:' + ck;
        }
      }
    }

    // 2. External ships index mapping (can map to external or built-in archetypes)
    if (externalState.loaded) {
      var entry = lookupExternalShip(candidates);
      if (entry && entry.archetype && getArchetypeDef(entry.archetype)) {
        return 'ship:' + entry.id;
      }
    }

    // 2b. Built-in Tier 1 neutral CLASS_* archetype mapping (pure MIT default pack)
    var bOrder = ['className', 'id', 'vehClass', 'shipZone'];
    for (var bi = 0; bi < bOrder.length; bi++) {
      var bRaw = toStrOrNull(candidates[bOrder[bi]]);
      if (!bRaw) continue;
      var bKey = normalizeLookupKey(bRaw);
      if (bKey && BUILTIN_SHIPS[bKey] && getArchetypeDef(BUILTIN_SHIPS[bKey])) {
        return 'arch:' + BUILTIN_SHIPS[bKey];
      }
    }

    // 3. Metadata-based archetype classification (when ShipDB supplies career/role/size/flags)
    var clsArch = classifyArchetypeFromMetadata(candidates);
    if (clsArch) {
      if (getArchetypeDef(clsArch)) return 'arch:' + clsArch;
      var t1MetaKey = mapArchetypeToTier1Key(clsArch);
      if (t1MetaKey && getArchetypeDef(t1MetaKey)) return 'arch:' + t1MetaKey;
    }

    // 4. Built-in neutral Tier 1 telemetry routing (anti-flicker per-vehicle profile)
    var vp = (candidates.vehicleProfile && typeof candidates.vehicleProfile === 'object') ? candidates.vehicleProfile : null;
    var frameFaces = Array.isArray(candidates.shieldFaces)
      ? candidates.shieldFaces.length
      : (toNumOrNull(candidates.shieldFaceCount) || 0);
    var hasVehicleInfo = Boolean(
      toStrOrNull(candidates.className) ||
      toStrOrNull(candidates.id) ||
      toStrOrNull(candidates.name) ||
      toStrOrNull(candidates.vehClass) ||
      toStrOrNull(candidates.vehName) ||
      toStrOrNull(candidates.shipZone) ||
      toStrOrNull(candidates.vehType) ||
      frameFaces > 0 ||
      (toNumOrNull(candidates.maxShieldFaces) || 0) > 0 ||
      typeof candidates.gravityGenerators === 'boolean' ||
      typeof candidates.lifeSupport === 'boolean' ||
      candidates.hasWalkablePower === true ||
      vp
    );
    if (hasVehicleInfo) {
      var rawType = toStrOrNull(candidates.vehType);
      var effType = (rawType && !/UNSPECIFIED/i.test(rawType))
        ? rawType
        : ((vp && toStrOrNull(vp.dominantVehType)) || '');
      var effFaces = Math.max(
        frameFaces,
        toNumOrNull(candidates.maxShieldFaces) || 0,
        (vp && toNumOrNull(vp.maxShieldFaces)) || 0
      );
      var frameWalkable = (candidates.gravityGenerators === true) ||
        (Boolean(toStrOrNull(candidates.shipZone)) && candidates.lifeSupport === true);
      var effWalkable = Boolean(
        frameWalkable ||
        candidates.hasWalkablePower === true ||
        (vp && vp.hasWalkablePower === true)
      );
      if (/GRAVLEV/i.test(effType) && getArchetypeDef('gravlev')) {
        return 'arch:gravlev';
      }
      if (/GROUND/i.test(effType) && getArchetypeDef('ground_utility')) {
        return 'arch:ground_utility';
      }
      if (effFaces >= 4 && getArchetypeDef('gunship_dropship')) {
        return 'arch:gunship_dropship';
      }
      if ((effFaces === 2 || effWalkable) && getArchetypeDef('fighter_heavy')) {
        return 'arch:fighter_heavy';
      }
      if (getArchetypeDef('fighter_light')) {
        return 'arch:fighter_light';
      }
    }

    var primaryRaw = toStrOrNull(candidates.className) || toStrOrNull(candidates.vehClass) || toStrOrNull(candidates.shipZone);
    if (primaryRaw) recordUnmatched(primaryRaw);
    return null;
  }

  function getModel(key) {
    if (!key || typeof key !== 'string') return null;

    if (key.indexOf('custom:') === 0) {
      return externalState.customModels[key.slice(7)] || null;
    }
    if (key.indexOf('ship:') === 0) {
      var shipId = key.slice(5);
      if (externalState.resolvedCache[shipId]) {
        return externalState.resolvedCache[shipId];
      }
      var entry = externalState.byId[normalizeLookupKey(shipId)] || externalState.byId[shipId.toLowerCase()];
      if (!entry || !entry.archetype) return null;
      var base = getArchetypeDef(entry.archetype);
      if (!base) return null;
      var wrapped = attachLazyDerivedGetters({
        key: key,
        archetype: entry.archetype,
        name: entry.name || entry.class_name || entry.id,
        defaultLengthM: entry.defaultLengthM || base.defaultLengthM,
        widthRatio: entry.widthRatio || base.widthRatio,
        heightRatio: entry.heightRatio || base.heightRatio,
        scaleX: (typeof entry.scaleX === 'number' && isFinite(entry.scaleX)) ? entry.scaleX : 1,
        scaleZ: (typeof entry.scaleZ === 'number' && isFinite(entry.scaleZ)) ? entry.scaleZ : 1,
        hasBakedScale: true,
        isArchetype: true,
        isBuiltIn: !externalState.archetypes[entry.archetype],
        verts: base.verts,
        tris: base.tris,
        mats: base.mats,
        zones: base.zones,
        manufacturerCode: entry.manufacturerCode || base.manufacturerCode || null,
        livery: base.livery || null,
        interiorKey: (entry.interior && entry.interior.key) || null,
        vertCount: base.vertCount,
        triCount: base.triCount
      }, base);
      externalState.resolvedCache[shipId] = wrapped;
      return wrapped;
    }
    if (key.indexOf('arch:') === 0) {
      return getArchetypeDef(key.slice(5));
    }
    return externalState.customModels[key] || getArchetypeDef(key);
  }

  function listKeys() {
    var out = listArchetypes();
    var cKeys = Object.keys(externalState.customModels).sort();
    for (var i = 0; i < cKeys.length; i++) {
      out.push('custom:' + cKeys[i]);
    }
    return out;
  }

  global.ScReplayShipModels = {
    getModel: getModel,
    getBootstrapModel: getBootstrapModel,
    ensureDerived: ensureDerived,
    resolveModelKey: resolveModelKey,
    listKeys: listKeys,
    listArchetypes: listArchetypes,
    normalizeLookupKey: normalizeLookupKey,
    loadBuiltinArchetypePack: loadBuiltinArchetypePack,
    loadFromFileList: loadFromFileList,
    loadFromObjects: loadFromObjects,
    loadFromObjectsAsync: loadFromObjectsAsync,
    loadFromUnifiedPack: loadFromUnifiedPack,
    loadFromUnifiedPackAsync: loadFromUnifiedPackAsync,
    setProgressHandler: setProgressHandler,
    getLoadProgress: getLoadProgress,
    clearExternal: clearExternal,
    getRevision: getRevision,
    getInterior: getInterior,
    getInteriorForShip: getInteriorForShip,
    getMap25d: getMap25d,
    listMaps25d: listMaps25d,
    resolveMap25dForDataset: resolveMap25dForDataset,
    getTrack3d: getTrack3d,
    listTracks3d: listTracks3d,
    resolveTrack3dForDataset: resolveTrack3dForDataset,
    getStylePresets: getStylePresets,
    setActiveContext: setActiveContext,
    getSummary: getSummary
  };
  global.ApsilReplayShipModels = global.ScReplayShipModels;
})(window);