/* Apsil Replay — AGPL-3.0 Dual-Map GPU Triplanar Ship Skins & Shaders
 * Pure procedural WebGL 1.0 shader + 512x512 seamless albedo/mask canvas generators.
 * Zero UV bytes required. Zero external URLs. Zero CIG manufacturer liveries embedded:
 * manufacturer liveries are dynamically injected ONLY from an active external/opt-in pack. */
(function (global) {
  'use strict';

  function hexToRgb01(hex) {
    var h = String(hex || '#808894').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (!isFinite(n)) return [0.5, 0.53, 0.58];
    return [
      Math.round(((n >> 16) & 255) / 255 * 1000) / 1000,
      Math.round(((n >> 8) & 255) / 255 * 1000) / 1000,
      Math.round((n & 255) / 255 * 1000) / 1000
    ];
  }

  function mixRgb(a, b, t) {
    return [
      Math.round((a[0] + (b[0] - a[0]) * t) * 1000) / 1000,
      Math.round((a[1] + (b[1] - a[1]) * t) * 1000) / 1000,
      Math.round((a[2] + (b[2] - a[2]) * t) * 1000) / 1000
    ];
  }

  function scaleRgb(a, s) {
    return [
      Math.min(1, Math.max(0, Math.round(a[0] * s * 1000) / 1000)),
      Math.min(1, Math.max(0, Math.round(a[1] * s * 1000) / 1000)),
      Math.min(1, Math.max(0, Math.round(a[2] * s * 1000) / 1000))
    ];
  }

  var IFF_HEX_STANDARD = {
    pov:     '#3EC8D6',
    ally:    '#34D399',
    hostile: '#EF4444',
    neutral: '#F2A93B'
  };

  var IFF_HEX_OKABE_ITO = {
    pov:     '#F5F3EE',
    ally:    '#56B4E9',
    hostile: '#D55E00',
    neutral: '#F0E442'
  };

  // Pure MIT defaults — ONLY neutral DEF / UNKN keys embedded in source.
  var BASE_MFR_LIVERIES = {
    UNKN: { primary: '#545F6E', secondary: '#262C36', accent: '#E87A24', titanium: '#A2AEBC', engine: '#3EC8D6' },
    DEF:  { primary: '#545F6E', secondary: '#262C36', accent: '#E87A24', titanium: '#A2AEBC', engine: '#3EC8D6' }
  };

  var dynamicMfrLiveries = Object.create(null);

  function setPackMfrLiveries(map) {
    dynamicMfrLiveries = Object.create(null);
    if (!map || typeof map !== 'object') return;
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i++) {
      var k = String(keys[i] || '').toUpperCase();
      var v = map[keys[i]];
      if (k && v && typeof v === 'object') {
        dynamicMfrLiveries[k] = {
          primary:   String(v.primary   || BASE_MFR_LIVERIES.DEF.primary),
          secondary: String(v.secondary || BASE_MFR_LIVERIES.DEF.secondary),
          accent:    String(v.accent    || BASE_MFR_LIVERIES.DEF.accent),
          titanium:  String(v.titanium  || BASE_MFR_LIVERIES.DEF.titanium),
          engine:    String(v.engine    || BASE_MFR_LIVERIES.DEF.engine)
        };
      }
    }
  }

  function clearPackMfrLiveries() {
    dynamicMfrLiveries = Object.create(null);
  }

  var DEFAULT_SIGNATURE_FINISH = 'apsil_blackbox_amber';

  var SIGNATURE_FINISHES = {
    apsil_carbon_weave: {
      id: 'apsil_carbon_weave',
      code: 'A',
      label: 'Carbone Avionique',
      shortLabel: 'A · Carbone',
      texPattern: 'apsil_carbon_weave',
      texScale: 2.15,
      primary: [0.16, 0.19, 0.24],
      secondary: [0.10, 0.12, 0.16],
      titanium: [0.52, 0.58, 0.66],
      titaniumWhitePov: [0.70, 0.74, 0.79],
      gunmetal: [0.21, 0.25, 0.31],
      turret: [0.35, 0.40, 0.48],
      bay: [0.14, 0.17, 0.22],
      roughPrimary: 0.34,
      roughSecondary: 0.52,
      metalPrimary: 0.30,
      roughContrast: 0.36,
      markColor: [0.72, 0.78, 0.86],
      markAlpha: 0.22,
      brandColor: [0.91, 0.48, 0.14],
      brandAlpha: 0.0,
      creaseAlpha: 0.42
    },
    apsil_blackbox_amber: {
      id: 'apsil_blackbox_amber',
      code: 'B',
      label: 'Boîte Noire & Ambre',
      shortLabel: 'B · Boîte Noire',
      texPattern: 'apsil_blackbox_amber',
      texScale: 1.75,
      primary: [0.19, 0.20, 0.24],
      secondary: [0.10, 0.11, 0.14],
      titanium: [0.70, 0.63, 0.53],
      titaniumWhitePov: [0.78, 0.76, 0.70],
      gunmetal: [0.20, 0.22, 0.26],
      turret: [0.36, 0.37, 0.41],
      bay: [0.14, 0.15, 0.18],
      roughPrimary: 0.36,
      roughSecondary: 0.54,
      metalPrimary: 0.30,
      roughContrast: 0.40,
      markColor: [0.93, 0.92, 0.90],
      markAlpha: 0.40,
      brandColor: [0.96, 0.62, 0.04],
      brandAlpha: 0.78,
      creaseAlpha: 0.38
    },
    apsil_stealth_hex: {
      id: 'apsil_stealth_hex',
      code: 'C',
      label: 'Furtif Hex-Céramique',
      shortLabel: 'C · Furtif Hex',
      texPattern: 'apsil_stealth_hex',
      texScale: 2.00,
      primary: [0.14, 0.17, 0.22],
      secondary: [0.08, 0.10, 0.14],
      titanium: [0.48, 0.56, 0.66],
      titaniumWhitePov: [0.68, 0.73, 0.78],
      gunmetal: [0.18, 0.22, 0.28],
      turret: [0.31, 0.37, 0.45],
      bay: [0.12, 0.15, 0.20],
      roughPrimary: 0.44,
      roughSecondary: 0.60,
      metalPrimary: 0.24,
      roughContrast: 0.48,
      markColor: [0.58, 0.70, 0.84],
      markAlpha: 0.24,
      brandColor: [0.64, 0.72, 0.80],
      brandAlpha: 0.14,
      creaseAlpha: 0.44
    },
    apsil_brushed_titanium: {
      id: 'apsil_brushed_titanium',
      code: 'D',
      label: 'Titane Brossé',
      shortLabel: 'D · Titane',
      texPattern: 'apsil_brushed_titanium',
      texScale: 1.80,
      primary: [0.30, 0.34, 0.41],
      secondary: [0.16, 0.19, 0.25],
      titanium: [0.72, 0.76, 0.82],
      titaniumWhitePov: [0.78, 0.81, 0.85],
      gunmetal: [0.22, 0.26, 0.32],
      turret: [0.42, 0.46, 0.54],
      bay: [0.18, 0.21, 0.27],
      roughPrimary: 0.28,
      roughSecondary: 0.46,
      metalPrimary: 0.42,
      roughContrast: 0.40,
      markColor: [0.90, 0.93, 0.97],
      markAlpha: 0.28,
      brandColor: [0.84, 0.72, 0.48],
      brandAlpha: 0.34,
      creaseAlpha: 0.40
    }
  };

  var SIGNATURE_FINISH_KEYS = Object.keys(SIGNATURE_FINISHES);

  var STYLE_PRESETS = {
    apsil_signature: {
      id: 'apsil_signature',
      label: 'Apsil Signature',
      texPattern: DEFAULT_SIGNATURE_FINISH,
      texScale: SIGNATURE_FINISHES[DEFAULT_SIGNATURE_FINISH].texScale,
      default: true
    },
    tactical_iff: {
      id: 'tactical_iff',
      label: 'Tactical IFF',
      texPattern: 'tactical_panels',
      texScale: 1.50,
      default: false
    },
    fleet_livery: {
      id: 'fleet_livery',
      label: 'Fleet Livery',
      texPattern: 'fleet_armor',
      texScale: 1.65,
      default: false
    }
  };

  var IFF_ROLES = ['pov', 'ally', 'hostile', 'neutral'];

  function normalizePatternId(patternId) {
    if (patternId === 'carbon_tactical') return DEFAULT_SIGNATURE_FINISH;
    if (SIGNATURE_FINISHES[patternId]) return patternId;
    if (patternId === 'tactical_panels' || patternId === 'fleet_armor') return patternId;
    return DEFAULT_SIGNATURE_FINISH;
  }

  function getIffHex(role, colorblind) {
    var table = colorblind ? IFF_HEX_OKABE_ITO : IFF_HEX_STANDARD;
    return table[role] || table.neutral;
  }

  function resolveMaterialPalette(styleId, iffRole, colorblind, shipLivery, mfrCode, signatureFinishId) {
    var st = STYLE_PRESETS[styleId] ? styleId : 'apsil_signature';
    var role = IFF_ROLES.indexOf(iffRole) >= 0 ? iffRole : 'pov';
    var iffRgb = hexToRgb01(getIffHex(role, Boolean(colorblind)));
    var sigKey = SIGNATURE_FINISHES[signatureFinishId] ? signatureFinishId : DEFAULT_SIGNATURE_FINISH;
    var sig = SIGNATURE_FINISHES[sigKey];
    var mfrKey = String(mfrCode || '').toUpperCase();
    var mfr = dynamicMfrLiveries[mfrKey] || BASE_MFR_LIVERIES[mfrKey] || BASE_MFR_LIVERIES.DEF;
    var baseLiv = {
      primary:   hexToRgb01((shipLivery && shipLivery.primary)   || mfr.primary),
      secondary: hexToRgb01((shipLivery && shipLivery.secondary) || mfr.secondary),
      accent:    hexToRgb01((shipLivery && shipLivery.accent)    || mfr.accent),
      titanium:  hexToRgb01((shipLivery && shipLivery.titanium)  || mfr.titanium),
      engine:    hexToRgb01((shipLivery && shipLivery.engine)    || mfr.engine)
    };

    if (st === 'tactical_iff') {
      return {
        styleId: st,
        signatureFinish: sigKey,
        iffRole: role,
        colorblind: Boolean(colorblind),
        texPattern: STYLE_PRESETS[st].texPattern,
        texScale: STYLE_PRESETS[st].texScale,
        primary:   mixRgb(iffRgb, [0.18, 0.21, 0.26], 0.16),
        secondary: scaleRgb(iffRgb, 0.42),
        accent:    mixRgb(iffRgb, [0.96, 0.96, 0.94], 0.55),
        titanium:  [0.72, 0.76, 0.82],
        gunmetal:  [0.14, 0.16, 0.20],
        turret:    scaleRgb(iffRgb, 0.62),
        bay:       [0.18, 0.20, 0.25],
        canopy:    [0.03, 0.05, 0.08],
        canopyRim: mixRgb(iffRgb, [0.90, 0.95, 1.0], 0.35),
        engine:    mixRgb(iffRgb, [0.75, 0.95, 1.0], 0.45),
        roughPrimary: 0.46,
        roughSecondary: 0.60,
        metalPrimary: 0.20,
        roughContrast: 0.26,
        metallicAccent: 0.36,
        markColor: [0.95, 0.95, 0.95],
        markAlpha: 0.0,
        brandColor: [0.95, 0.95, 0.95],
        brandAlpha: 0.0,
        creaseColor: mixRgb(iffRgb, [1, 1, 1], 0.25),
        creaseAlpha: 0.68
      };
    }
    if (st === 'fleet_livery') {
      return {
        styleId: st,
        signatureFinish: sigKey,
        iffRole: role,
        colorblind: Boolean(colorblind),
        texPattern: STYLE_PRESETS[st].texPattern,
        texScale: STYLE_PRESETS[st].texScale,
        primary:   baseLiv.primary,
        secondary: baseLiv.secondary,
        accent:    baseLiv.accent,
        titanium:  baseLiv.titanium,
        gunmetal:  [0.16, 0.19, 0.24],
        turret:    mixRgb(baseLiv.primary, [0.55, 0.60, 0.66], 0.35),
        bay:       [0.20, 0.23, 0.28],
        canopy:    [0.03, 0.06, 0.10],
        canopyRim: mixRgb(baseLiv.engine, [0.85, 0.92, 1.0], 0.25),
        engine:    baseLiv.engine,
        roughPrimary: 0.44,
        roughSecondary: 0.58,
        metalPrimary: 0.28,
        roughContrast: 0.32,
        metallicAccent: 0.62,
        markColor: [0.90, 0.92, 0.96],
        markAlpha: 0.0,
        brandColor: [0.90, 0.92, 0.96],
        brandAlpha: 0.0,
        creaseColor: mixRgb(iffRgb, [0.12, 0.14, 0.18], 0.38),
        creaseAlpha: 0.46
      };
    }
    var isWhitePov = role === 'pov' && Boolean(colorblind);
    return {
      styleId: 'apsil_signature',
      signatureFinish: sigKey,
      iffRole: role,
      colorblind: Boolean(colorblind),
      texPattern: sig.texPattern,
      texScale: sig.texScale,
      primary:   sig.primary.slice(),
      secondary: sig.secondary.slice(),
      accent:    iffRgb,
      titanium:  (isWhitePov ? sig.titaniumWhitePov : sig.titanium).slice(),
      gunmetal:  sig.gunmetal.slice(),
      turret:    sig.turret.slice(),
      bay:       sig.bay.slice(),
      canopy:    [0.02, 0.05, 0.09],
      canopyRim: mixRgb(iffRgb, [0.80, 0.90, 1.0], 0.20),
      engine:    mixRgb(iffRgb, [0.35, 0.88, 1.0], 0.38),
      roughPrimary: sig.roughPrimary,
      roughSecondary: sig.roughSecondary,
      metalPrimary: sig.metalPrimary,
      roughContrast: sig.roughContrast,
      metallicAccent: 0.68,
      markColor: sig.markColor.slice(),
      markAlpha: sig.markAlpha,
      brandColor: sig.brandColor.slice(),
      brandAlpha: sig.brandAlpha,
      creaseColor: iffRgb,
      creaseAlpha: sig.creaseAlpha
    };
  }

  function createSeededRand(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeOpaqueCanvas(size) {
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  function enforceOpaqueAlpha(ctx, size) {
    var img = ctx.getImageData(0, 0, size, size);
    var d = img.data;
    for (var i = 3; i < d.length; i += 4) d[i] = 255;
    ctx.putImageData(img, 0, 0);
  }

  function traceChamferRect(ctx, x, y, w, h, ch) {
    ctx.beginPath();
    ctx.moveTo(x + ch, y);
    ctx.lineTo(x + w - ch, y);
    ctx.lineTo(x + w, y + ch);
    ctx.lineTo(x + w, y + h - ch);
    ctx.lineTo(x + w - ch, y + h);
    ctx.lineTo(x + ch, y + h);
    ctx.lineTo(x, y + h - ch);
    ctx.lineTo(x, y + ch);
    ctx.closePath();
  }

  function drawCornerBrackets(ctx, x, y, w, h, arm, strokeCol, lw) {
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x, y + arm); ctx.lineTo(x, y); ctx.lineTo(x + arm, y);
    ctx.moveTo(x + w - arm, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + arm);
    ctx.moveTo(x + w, y + h - arm); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - arm, y + h);
    ctx.moveTo(x + arm, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - arm);
    ctx.stroke();
  }

  function buildCarbonWeavePair(size, rand) {
    var albedoC = makeOpaqueCanvas(size), maskC = makeOpaqueCanvas(size);
    var ax = albedoC.getContext('2d'), mx = maskC.getContext('2d');
    var aImg = ax.createImageData(size, size);
    var mImg = mx.createImageData(size, size);
    var ad = aImg.data, md = mImg.data;
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var idx = (y * size + x) * 4;
        var phase = ((x >> 1) + (y >> 1)) & 3;
        var subX = x & 1, subY = y & 1;
        var isWarp = phase < 2;
        var fiber;
        if (isWarp) {
          var strandPos = ((x + phase) & 3) / 3;
          fiber = 0.86 + 0.14 * Math.sin(strandPos * Math.PI) + (subY === 0 ? 0.03 : -0.02);
        } else {
          var weftPos = ((y + (phase - 2)) & 3) / 3;
          fiber = 0.78 + 0.13 * Math.sin(weftPos * Math.PI) + (subX === 0 ? 0.025 : -0.025);
        }
        var lum = Math.max(194, Math.min(254, Math.round(fiber * 246)));
        ad[idx] = lum; ad[idx + 1] = lum; ad[idx + 2] = Math.min(255, lum + 2); ad[idx + 3] = 255;
        md[idx] = isWarp ? 168 : 108; md[idx + 1] = 0; md[idx + 2] = 0; md[idx + 3] = 255;
      }
    }
    ax.putImageData(aImg, 0, 0);
    mx.putImageData(mImg, 0, 0);

    var panels = [
      { x: 0,   y: 0,   w: 256, h: 128, ch: 18, tone: -14, r: 146 },
      { x: 256, y: 0,   w: 256, h: 128, ch: 18, tone:  +6, r: 162 },
      { x: 0,   y: 128, w: 128, h: 256, ch: 14, tone:  +8, r: 158 },
      { x: 128, y: 128, w: 256, h: 128, ch: 16, tone: -10, r: 138 },
      { x: 384, y: 128, w: 128, h: 256, ch: 14, tone: -18, r: 130 },
      { x: 128, y: 256, w: 256, h: 128, ch: 16, tone:  +9, r: 166 },
      { x: 0,   y: 384, w: 256, h: 128, ch: 18, tone:  +4, r: 150 },
      { x: 256, y: 384, w: 256, h: 128, ch: 18, tone: -12, r: 140 }
    ];
    for (var p = 0; p < panels.length; p++) {
      var pn = panels[p];
      traceChamferRect(ax, pn.x + 2, pn.y + 2, pn.w - 4, pn.h - 4, pn.ch);
      ax.fillStyle = pn.tone >= 0 ? ('rgba(255,255,255,' + (pn.tone / 160).toFixed(3) + ')') : ('rgba(0,0,0,' + (-pn.tone / 140).toFixed(3) + ')');
      ax.fill();
      ax.strokeStyle = 'rgba(255,255,255,0.28)'; ax.lineWidth = 1.5;
      traceChamferRect(ax, pn.x + 4, pn.y + 4, pn.w - 8, pn.h - 8, pn.ch - 1); ax.stroke();
      ax.strokeStyle = 'rgba(6,8,12,0.72)'; ax.lineWidth = 2.0;
      traceChamferRect(ax, pn.x + 1.5, pn.y + 1.5, pn.w - 3, pn.h - 3, pn.ch); ax.stroke();
      mx.strokeStyle = 'rgb(' + Math.min(240, pn.r + 58) + ',0,0)'; mx.lineWidth = 2.0;
      traceChamferRect(mx, pn.x + 4, pn.y + 4, pn.w - 8, pn.h - 8, pn.ch - 1); mx.stroke();
      mx.strokeStyle = 'rgb(36,0,0)'; mx.lineWidth = 2.2;
      traceChamferRect(mx, pn.x + 1.5, pn.y + 1.5, pn.w - 3, pn.h - 3, pn.ch); mx.stroke();
      var offs = [[pn.x + 16, pn.y + 16], [pn.x + pn.w - 16, pn.y + 16], [pn.x + pn.w - 16, pn.y + pn.h - 16], [pn.x + 16, pn.y + pn.h - 16]];
      for (var rv = 0; rv < offs.length; rv++) {
        ax.fillStyle = 'rgba(18,22,28,0.62)'; ax.fillRect(offs[rv][0] - 1, offs[rv][1] - 1, 3, 3);
        ax.fillStyle = 'rgba(255,255,255,0.40)'; ax.fillRect(offs[rv][0], offs[rv][1], 1, 1);
        mx.fillStyle = 'rgb(228,0,0)'; mx.fillRect(offs[rv][0] - 1, offs[rv][1] - 1, 3, 3);
      }
      drawCornerBrackets(mx, pn.x + 12, pn.y + 12, pn.w - 24, pn.h - 24, 10, 'rgb(148,185,0)', 1.2);
    }
    for (var gn = 0; gn < 900; gn++) {
      ax.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.035)';
      ax.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 2);
    }
    enforceOpaqueAlpha(mx, size);
    return { albedo: albedoC, mask: maskC };
  }

  function buildBlackboxAmberPair(size, rand) {
    var albedoC = makeOpaqueCanvas(size), maskC = makeOpaqueCanvas(size);
    var ax = albedoC.getContext('2d'), mx = maskC.getContext('2d');
    ax.fillStyle = '#e5e3de'; ax.fillRect(0, 0, size, size);
    mx.fillStyle = 'rgb(116,0,0)'; mx.fillRect(0, 0, size, size);

    for (var sy = 0; sy < size; sy += 2) {
      var sTone = 232 + Math.round(Math.sin((sy / size) * Math.PI * 16) * 5 + (rand() - 0.5) * 8);
      ax.fillStyle = 'rgba(' + sTone + ',' + (sTone - 1) + ',' + (sTone - 3) + ',0.32)';
      ax.fillRect(0, sy, size, 1);
    }

    var plates = [
      { x: 0,   y: 0,   w: 256, h: 256, ch: 20, fill: '#ebe9e4', r: 128, mark: 'apsis' },
      { x: 256, y: 0,   w: 256, h: 128, ch: 14, fill: '#dedcd6', r: 108, mark: 'ticks' },
      { x: 256, y: 128, w: 128, h: 128, ch: 12, fill: '#e6e4df', r: 142, mark: 'hatch' },
      { x: 384, y: 128, w: 128, h: 128, ch: 12, fill: '#d8d6d0', r: 98,  mark: 'bracket' },
      { x: 0,   y: 256, w: 128, h: 256, ch: 14, fill: '#dcdad4', r: 112, mark: 'ticks_v' },
      { x: 128, y: 256, w: 128, h: 128, ch: 12, fill: '#efede8', r: 144, mark: 'bracket' },
      { x: 128, y: 384, w: 128, h: 128, ch: 12, fill: '#dedcd6', r: 106, mark: 'hatch' },
      { x: 256, y: 256, w: 256, h: 256, ch: 20, fill: '#e3e1dc', r: 122, mark: 'apsis_small' }
    ];

    for (var i = 0; i < plates.length; i++) {
      var pt = plates[i];
      traceChamferRect(ax, pt.x + 2, pt.y + 2, pt.w - 4, pt.h - 4, pt.ch);
      ax.fillStyle = pt.fill; ax.fill();
      ax.strokeStyle = 'rgba(255,255,255,0.42)'; ax.lineWidth = 1.4;
      traceChamferRect(ax, pt.x + 4, pt.y + 4, pt.w - 8, pt.h - 8, pt.ch - 1); ax.stroke();
      ax.strokeStyle = 'rgba(12,13,16,0.78)'; ax.lineWidth = 2.4;
      traceChamferRect(ax, pt.x + 1.5, pt.y + 1.5, pt.w - 3, pt.h - 3, pt.ch); ax.stroke();

      traceChamferRect(mx, pt.x + 2, pt.y + 2, pt.w - 4, pt.h - 4, pt.ch);
      mx.fillStyle = 'rgb(' + pt.r + ',0,0)'; mx.fill();
      mx.strokeStyle = 'rgb(212,0,0)'; mx.lineWidth = 1.8;
      traceChamferRect(mx, pt.x + 4, pt.y + 4, pt.w - 8, pt.h - 8, pt.ch - 1); mx.stroke();
      mx.strokeStyle = 'rgb(30,0,0)'; mx.lineWidth = 2.6;
      traceChamferRect(mx, pt.x + 1.5, pt.y + 1.5, pt.w - 3, pt.h - 3, pt.ch); mx.stroke();

      if (pt.mark === 'apsis') {
        var ox = pt.x + 42, oy = pt.y + 42;
        mx.strokeStyle = 'rgb(148,225,0)'; mx.lineWidth = 1.8;
        mx.beginPath(); mx.moveTo(ox + 18, oy + 126); mx.lineTo(ox + 148, oy + 46); mx.stroke();
        mx.lineWidth = 2.2;
        mx.beginPath(); mx.moveTo(ox + 8, oy + 132); mx.quadraticCurveTo(ox + 56, oy + 28, ox + 158, oy + 12); mx.stroke();
        mx.strokeStyle = 'rgb(190,0,255)'; mx.lineWidth = 2.2;
        mx.beginPath(); mx.moveTo(ox + 72, oy + 52); mx.lineTo(ox + 92, oy + 80); mx.stroke();
        mx.fillStyle = 'rgb(210,0,255)';
        mx.beginPath(); mx.arc(ox + 72, oy + 52, 4.5, 0, Math.PI * 2); mx.fill();
        drawCornerBrackets(mx, pt.x + 18, pt.y + 18, pt.w - 36, pt.h - 36, 16, 'rgb(148,205,0)', 1.5);
        // Amber calibration pair + discrete corner registration marks (<= 3% surface)
        mx.fillStyle = 'rgb(210,0,255)';
        mx.fillRect(pt.x + 18, pt.y + pt.h - 26, 40, 4);
        mx.fillRect(pt.x + 64, pt.y + pt.h - 26, 18, 4);
        mx.fillRect(pt.x + pt.w - 36, pt.y + 20, 16, 3);
        mx.strokeStyle = 'rgb(200,0,255)'; mx.lineWidth = 1.6;
        mx.beginPath(); mx.moveTo(pt.x + pt.w - 36, pt.y + pt.h - 24); mx.lineTo(pt.x + pt.w - 22, pt.y + pt.h - 38); mx.stroke();
      } else if (pt.mark === 'apsis_small') {
        mx.strokeStyle = 'rgb(148,210,0)'; mx.lineWidth = 1.6;
        mx.beginPath(); mx.moveTo(pt.x + 48, pt.y + 128); mx.lineTo(pt.x + 208, pt.y + 128); mx.stroke();
        mx.beginPath(); mx.moveTo(pt.x + 128, pt.y + 84); mx.lineTo(pt.x + 128, pt.y + 172); mx.stroke();
        for (var tk = 0; tk < 9; tk++) {
          var tx = pt.x + 56 + tk * 18;
          mx.fillStyle = tk === 4 ? 'rgb(215,0,255)' : 'rgb(148,210,0)';
          mx.fillRect(tx, pt.y + (tk % 2 === 0 ? 120 : 124), tk === 4 ? 4 : 1.5, tk % 2 === 0 ? 16 : 8);
        }
        drawCornerBrackets(mx, pt.x + 20, pt.y + 20, pt.w - 40, pt.h - 40, 14, 'rgb(148,195,0)', 1.4);
        mx.fillStyle = 'rgb(210,0,255)';
        mx.fillRect(pt.x + 22, pt.y + 22, 40, 4);
        mx.fillRect(pt.x + 68, pt.y + 22, 18, 4);
      } else if (pt.mark === 'ticks') {
        for (var t = 0; t < 11; t++) {
          var hx = pt.x + 26 + t * 20;
          var tall = (t % 5 === 0) ? 14 : 7;
          mx.fillStyle = (t === 5) ? 'rgb(210,0,255)' : 'rgb(148,215,0)';
          mx.fillRect(hx, pt.y + pt.h - 24 - tall, t === 5 ? 4 : 1.5, tall);
        }
        mx.fillStyle = 'rgb(210,0,255)';
        mx.fillRect(pt.x + 26, pt.y + 18, 40, 4);
        mx.fillRect(pt.x + 72, pt.y + 18, 18, 4);
      } else if (pt.mark === 'ticks_v') {
        for (var tv = 0; tv < 9; tv++) {
          var vy = pt.y + 28 + tv * 24;
          var wide = (tv % 4 === 0) ? 14 : 7;
          mx.fillStyle = (tv === 4) ? 'rgb(210,0,255)' : 'rgb(148,215,0)';
          mx.fillRect(pt.x + 20, vy, wide, tv === 4 ? 4 : 1.5);
        }
        mx.fillStyle = 'rgb(205,0,255)';
        mx.fillRect(pt.x + 20, pt.y + pt.h - 32, 14, 3);
      } else if (pt.mark === 'hatch') {
        ax.save();
        traceChamferRect(ax, pt.x + 18, pt.y + 18, pt.w - 36, pt.h - 36, 8);
        ax.clip();
        ax.strokeStyle = 'rgba(20,22,26,0.20)'; ax.lineWidth = 4;
        for (var hd = -pt.h; hd < pt.w + pt.h; hd += 14) {
          ax.beginPath(); ax.moveTo(pt.x + hd, pt.y); ax.lineTo(pt.x + hd + pt.h, pt.y + pt.h); ax.stroke();
        }
        ax.restore();
        mx.fillStyle = 'rgb(74,0,0)';
        traceChamferRect(mx, pt.x + 18, pt.y + 18, pt.w - 36, pt.h - 36, 8);
        mx.fill();
      } else {
        drawCornerBrackets(mx, pt.x + 16, pt.y + 16, pt.w - 32, pt.h - 32, 12, 'rgb(148,200,0)', 1.4);
      }
    }

    for (var gn = 0; gn < 1400; gn++) {
      ax.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.038)';
      ax.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 2);
    }
    enforceOpaqueAlpha(mx, size);
    return { albedo: albedoC, mask: maskC };
  }

  function buildStealthHexPair(size, rand) {
    var albedoC = makeOpaqueCanvas(size), maskC = makeOpaqueCanvas(size);
    var ax = albedoC.getContext('2d'), mx = maskC.getContext('2d');
    var aImg = ax.createImageData(size, size);
    var mImg = mx.createImageData(size, size);
    var ad = aImg.data, md = mImg.data;
    var cellW = 32.0, cellH = 32.0;

    function hexCenterDist(px, py) {
      var bestD = 1e9, bestId = 0;
      var baseR = Math.floor(py / cellH), baseC = Math.floor(px / cellW);
      for (var dr = -1; dr <= 1; dr++) {
        var r = baseR + dr;
        var rowMod = ((r % 16) + 16) % 16;
        var xShift = (rowMod & 1) ? (cellW * 0.5) : 0.0;
        var cy = (r + 0.5) * cellH;
        for (var dc = -1; dc <= 1; dc++) {
          var c = baseC + dc;
          var cx = (c + 0.5) * cellW + xShift;
          var d = Math.hypot(px - cx, py - cy);
          if (d < bestD) {
            bestD = d;
            bestId = rowMod * 16 + (((c % 16) + 16) % 16);
          }
        }
      }
      var secondD = 1e9;
      for (var dr2 = -1; dr2 <= 1; dr2++) {
        var r2 = baseR + dr2;
        var rowMod2 = ((r2 % 16) + 16) % 16;
        var xShift2 = (rowMod2 & 1) ? (cellW * 0.5) : 0.0;
        var cy2 = (r2 + 0.5) * cellH;
        for (var dc2 = -1; dc2 <= 1; dc2++) {
          var c2 = baseC + dc2;
          var colMod2 = ((c2 % 16) + 16) % 16;
          if ((rowMod2 * 16 + colMod2) === bestId) continue;
          var cx2 = (c2 + 0.5) * cellW + xShift2;
          var d2 = Math.hypot(px - cx2, py - cy2);
          if (d2 < secondD) secondD = d2;
        }
      }
      return { edge: secondD - bestD, id: bestId };
    }

    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var idx = (y * size + x) * 4;
        var h = hexCenterDist(x + 0.5, y + 0.5);
        var hash = ((h.id * 2654435761) >>> 0) % 1000;
        var cellTone = 224 + Math.floor((hash / 1000) * 26);
        var isSeam = h.edge < 2.2;
        var isBevel = !isSeam && h.edge < 4.6;
        var diagA = ((x + y) % 256);
        var diagBand = (diagA < 4 || Math.abs(diagA - 128) < 2);
        var lum = isSeam ? 176 : (isBevel ? Math.min(254, cellTone + 16) : cellTone);
        var rough = isSeam ? 34 : (isBevel ? 228 : (72 + Math.floor((hash / 1000) * 78)));
        var blueEdge = (isBevel && (hash % 17 === 0)) ? 190 : 0;
        if (diagBand) { lum = Math.max(150, lum - 36); rough = 30; }
        ad[idx] = lum; ad[idx + 1] = lum; ad[idx + 2] = Math.min(255, lum + 3); ad[idx + 3] = 255;
        md[idx] = rough; md[idx + 1] = 0; md[idx + 2] = blueEdge; md[idx + 3] = 255;
      }
    }
    ax.putImageData(aImg, 0, 0);
    mx.putImageData(mImg, 0, 0);

    function drawSawtoothH(ctx, yBase, col, lw) {
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
      for (var sx = 0; sx <= size; sx += 32) {
        ctx.lineTo(sx, yBase + ((sx / 32) % 2 === 0 ? -10 : 10));
      }
      ctx.stroke();
    }
    drawSawtoothH(ax, 128, 'rgba(8,10,14,0.82)', 3.0);
    drawSawtoothH(ax, 384, 'rgba(8,10,14,0.82)', 3.0);
    drawSawtoothH(mx, 128, 'rgb(28,0,0)', 3.4);
    drawSawtoothH(mx, 384, 'rgb(28,0,0)', 3.4);
    drawSawtoothH(ax, 132, 'rgba(215,230,248,0.28)', 1.2);
    drawSawtoothH(ax, 388, 'rgba(215,230,248,0.28)', 1.2);
    drawSawtoothH(mx, 132, 'rgb(220,165,0)', 1.2);
    drawSawtoothH(mx, 388, 'rgb(220,165,0)', 1.2);
    for (var rx = 64; rx < size; rx += 128) {
      mx.fillStyle = 'rgb(180,210,0)';
      mx.fillRect(rx - 1, 248, 2, 16);
      mx.fillRect(rx - 8, 255, 16, 2);
    }
    for (var gn = 0; gn < 800; gn++) {
      ax.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.032)';
      ax.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 2);
    }
    enforceOpaqueAlpha(mx, size);
    return { albedo: albedoC, mask: maskC };
  }

  function buildBrushedTitaniumPair(size, rand) {
    var albedoC = makeOpaqueCanvas(size), maskC = makeOpaqueCanvas(size);
    var ax = albedoC.getContext('2d'), mx = maskC.getContext('2d');
    ax.fillStyle = '#eceef2'; ax.fillRect(0, 0, size, size);
    mx.fillStyle = 'rgb(142,0,0)'; mx.fillRect(0, 0, size, size);

    var plates = [
      { x: 0,   y: 0,   w: 256, h: 128, sh: 238, r: 158 },
      { x: 256, y: 0,   w: 128, h: 128, sh: 224, r: 130 },
      { x: 384, y: 0,   w: 128, h: 256, sh: 244, r: 168 },
      { x: 0,   y: 128, w: 128, h: 128, sh: 228, r: 136 },
      { x: 128, y: 128, w: 256, h: 128, sh: 246, r: 172 },
      { x: 0,   y: 256, w: 256, h: 128, sh: 232, r: 146 },
      { x: 256, y: 256, w: 256, h: 128, sh: 222, r: 128 },
      { x: 0,   y: 384, w: 128, h: 128, sh: 240, r: 160 },
      { x: 128, y: 384, w: 256, h: 128, sh: 226, r: 134 },
      { x: 384, y: 384, w: 128, h: 128, sh: 242, r: 164 }
    ];
    for (var i = 0; i < plates.length; i++) {
      var pl = plates[i];
      ax.fillStyle = 'rgb(' + pl.sh + ',' + (pl.sh + 1) + ',' + Math.min(255, pl.sh + 4) + ')';
      ax.fillRect(pl.x, pl.y, pl.w, pl.h);
      mx.fillStyle = 'rgb(' + pl.r + ',0,0)';
      mx.fillRect(pl.x, pl.y, pl.w, pl.h);
    }
    for (var s = 0; s < 380; s++) {
      var sy = Math.floor(rand() * size);
      var bright = rand() > 0.45;
      ax.fillStyle = bright ? 'rgba(255,255,255,0.11)' : 'rgba(24,30,40,0.08)';
      ax.fillRect(0, sy, size, 1);
      mx.fillStyle = bright ? 'rgb(192,0,0)' : 'rgb(112,0,0)';
      mx.fillRect(0, sy, size, 1);
    }
    for (var j = 0; j < plates.length; j++) {
      var q = plates[j];
      ax.strokeStyle = 'rgba(255,255,255,0.52)'; ax.lineWidth = 1.4;
      ax.beginPath(); ax.moveTo(q.x + 2, q.y + q.h - 3); ax.lineTo(q.x + 2, q.y + 2); ax.lineTo(q.x + q.w - 3, q.y + 2); ax.stroke();
      ax.strokeStyle = 'rgba(18,24,34,0.62)'; ax.lineWidth = 1.8;
      ax.strokeRect(q.x + 0.9, q.y + 0.9, q.w - 1.8, q.h - 1.8);
      mx.strokeStyle = 'rgb(232,0,0)'; mx.lineWidth = 1.6;
      mx.beginPath(); mx.moveTo(q.x + 2, q.y + q.h - 3); mx.lineTo(q.x + 2, q.y + 2); mx.lineTo(q.x + q.w - 3, q.y + 2); mx.stroke();
      mx.strokeStyle = 'rgb(38,0,0)'; mx.lineWidth = 2.0;
      mx.strokeRect(q.x + 1, q.y + 1, q.w - 2, q.h - 2);
      for (var rx = q.x + 10; rx < q.x + q.w - 6; rx += 32) {
        ax.fillStyle = 'rgba(24,30,40,0.45)';
        ax.fillRect(rx, q.y + 7, 2, 2); ax.fillRect(rx, q.y + q.h - 9, 2, 2);
        mx.fillStyle = 'rgb(238,0,0)';
        mx.fillRect(rx, q.y + 7, 2, 2); mx.fillRect(rx, q.y + q.h - 9, 2, 2);
      }
      if (q.w >= 256) {
        var cx = q.x + q.w * 0.5, cy = q.y + q.h * 0.5;
        mx.strokeStyle = 'rgb(160,200,0)'; mx.lineWidth = 1.3;
        mx.beginPath(); mx.moveTo(cx - 10, cy); mx.lineTo(cx + 10, cy); mx.moveTo(cx, cy - 10); mx.lineTo(cx, cy + 10); mx.stroke();
        mx.fillStyle = 'rgb(185,0,220)'; mx.fillRect(q.x + 14, q.y + 16, 22, 3);
      } else {
        drawCornerBrackets(mx, q.x + 14, q.y + 14, q.w - 28, q.h - 28, 10, 'rgb(155,175,0)', 1.2);
      }
    }
    enforceOpaqueAlpha(mx, size);
    return { albedo: albedoC, mask: maskC };
  }

  function buildTacticalPanelsPair(size, rand) {
    var albedoC = makeOpaqueCanvas(size), maskC = makeOpaqueCanvas(size);
    var ax = albedoC.getContext('2d'), mx = maskC.getContext('2d');
    ax.fillStyle = '#ffffff'; ax.fillRect(0, 0, size, size);
    mx.fillStyle = 'rgb(128,0,0)'; mx.fillRect(0, 0, size, size);
    for (var tp = 0; tp < 36; tp++) {
      var tx = Math.floor(rand() * 8) * 64;
      var ty = Math.floor(rand() * 8) * 64;
      var shade = 228 + Math.floor(rand() * 27);
      ax.fillStyle = 'rgb(' + shade + ',' + shade + ',' + shade + ')';
      ax.fillRect(tx, ty, 64, 64);
    }
    ax.strokeStyle = 'rgba(18,22,28,0.28)'; ax.lineWidth = 2;
    mx.strokeStyle = 'rgb(52,0,0)'; mx.lineWidth = 2;
    for (var tg = 0; tg < size; tg += 64) {
      ax.beginPath(); ax.moveTo(0, tg); ax.lineTo(size, tg); ax.stroke();
      ax.beginPath(); ax.moveTo(tg, 0); ax.lineTo(tg, size); ax.stroke();
      mx.beginPath(); mx.moveTo(0, tg); mx.lineTo(size, tg); mx.stroke();
      mx.beginPath(); mx.moveTo(tg, 0); mx.lineTo(tg, size); mx.stroke();
    }
    ax.strokeStyle = 'rgba(255,255,255,0.20)'; ax.lineWidth = 1;
    mx.strokeStyle = 'rgb(176,0,0)'; mx.lineWidth = 1;
    for (var tg2 = 2; tg2 < size; tg2 += 64) {
      ax.beginPath(); ax.moveTo(0, tg2); ax.lineTo(size, tg2); ax.stroke();
      ax.beginPath(); ax.moveTo(tg2, 0); ax.lineTo(tg2, size); ax.stroke();
      mx.beginPath(); mx.moveTo(0, tg2); mx.lineTo(size, tg2); mx.stroke();
      mx.beginPath(); mx.moveTo(tg2, 0); mx.lineTo(tg2, size); mx.stroke();
    }
    enforceOpaqueAlpha(mx, size);
    return { albedo: albedoC, mask: maskC };
  }

  function buildFleetArmorPair(size, rand) {
    var albedoC = makeOpaqueCanvas(size), maskC = makeOpaqueCanvas(size);
    var ax = albedoC.getContext('2d'), mx = maskC.getContext('2d');
    ax.fillStyle = '#f8f8f8'; ax.fillRect(0, 0, size, size);
    mx.fillStyle = 'rgb(128,0,0)'; mx.fillRect(0, 0, size, size);
    for (var fp = 0; fp < 64; fp++) {
      var fx = Math.floor(rand() * 16) * 32;
      var fy = Math.floor(rand() * 16) * 32;
      var fw = (1 + Math.floor(rand() * 3)) * 32;
      var fh = (1 + Math.floor(rand() * 3)) * 32;
      var fsh = 216 + Math.floor(rand() * 38);
      ax.fillStyle = 'rgb(' + fsh + ',' + fsh + ',' + fsh + ')';
      ax.fillRect(fx, fy, fw, fh);
    }
    ax.fillStyle = 'rgba(255,255,255,0.09)';
    for (var fs = 0; fs < 120; fs++) { ax.fillRect(0, rand() * size, size, 1); }
    ax.strokeStyle = 'rgba(18,24,32,0.34)'; ax.lineWidth = 1.4;
    mx.strokeStyle = 'rgb(44,0,0)'; mx.lineWidth = 1.6;
    for (var fg = 0; fg < size; fg += 32) {
      ax.beginPath(); ax.moveTo(0, fg); ax.lineTo(size, fg); ax.stroke();
      ax.beginPath(); ax.moveTo(fg, 0); ax.lineTo(fg, size); ax.stroke();
      mx.beginPath(); mx.moveTo(0, fg); mx.lineTo(size, fg); mx.stroke();
      mx.beginPath(); mx.moveTo(fg, 0); mx.lineTo(fg, size); mx.stroke();
    }
    ax.fillStyle = 'rgba(16,20,26,0.32)';
    mx.fillStyle = 'rgb(212,0,0)';
    for (var ry = 6; ry < size; ry += 32) {
      for (var rx = 6; rx < size; rx += 32) {
        ax.fillRect(rx, ry, 2, 2); ax.fillRect(rx + 20, ry, 2, 2);
        mx.fillRect(rx, ry, 2, 2); mx.fillRect(rx + 20, ry, 2, 2);
      }
    }
    for (var gn = 0; gn < 1400; gn++) {
      ax.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.032)';
      ax.fillRect(rand() * size, rand() * size, 2, 2);
    }
    enforceOpaqueAlpha(mx, size);
    return { albedo: albedoC, mask: maskC };
  }

  function generateProceduralTexturePair(patternId, seed) {
    var pat = normalizePatternId(patternId);
    var size = 512;
    var defaultSeeds = {
      apsil_carbon_weave: 701,
      apsil_blackbox_amber: 711,
      apsil_stealth_hex: 721,
      apsil_brushed_titanium: 731,
      tactical_panels: 802,
      fleet_armor: 903
    };
    var rand = createSeededRand(seed || defaultSeeds[pat] || 701);
    if (pat === 'apsil_carbon_weave') return buildCarbonWeavePair(size, rand);
    if (pat === 'apsil_blackbox_amber') return buildBlackboxAmberPair(size, rand);
    if (pat === 'apsil_stealth_hex') return buildStealthHexPair(size, rand);
    if (pat === 'apsil_brushed_titanium') return buildBrushedTitaniumPair(size, rand);
    if (pat === 'tactical_panels') return buildTacticalPanelsPair(size, rand);
    return buildFleetArmorPair(size, rand);
  }

  // Shared pure geometry processor (Sublimation v2 U1+U2): Zone-Aware Auto-Smooth + Vertex Cavity AO
  // Zero extra pack bytes required. Parity shared by replay-core renderer3d.js and tools-shipgen workbench.html.
  function computeSmoothNormalsAndCavity(verts, tris, faceNormals, zones, vertCount, triCount, smoothDotOpt) {
    var tc = triCount > 0 ? triCount : Math.floor((tris ? tris.length : 0) / 3);
    var vc = vertCount > 0 ? vertCount : Math.floor((verts ? verts.length : 0) / 3);
    var smoothDot = (typeof smoothDotOpt === 'number' && isFinite(smoothDotOpt)) ? smoothDotOpt : 0.84;
    var posArr = new Float32Array(tc * 9);
    var normArr = new Float32Array(tc * 9);
    var zoneArr = new Float32Array(tc * 3);
    var cavArr = new Float32Array(tc * 3);
    if (tc <= 0 || vc <= 0 || !verts || !tris) {
      return { posArr: posArr, normArr: normArr, zoneArr: zoneArr, cavArr: cavArr };
    }

    var useSmooth = tc >= 120;
    var vHead = new Int32Array(vc);
    vHead.fill(-1);
    var cNext = new Int32Array(tc * 3);
    var cFace = new Int32Array(tc * 3);
    var fAreaN = new Float32Array(tc * 3);
    var fUnitN = new Float32Array(tc * 3);
    var fCent = new Float32Array(tc * 3);
    var hasExternalFn = Boolean(faceNormals && faceNormals.length >= tc * 3);

    for (var fi = 0; fi < tc; fi++) {
      var a0 = tris[fi * 3], a1 = tris[fi * 3 + 1], a2 = tris[fi * 3 + 2];
      var p0x = verts[a0 * 3], p0y = verts[a0 * 3 + 1], p0z = verts[a0 * 3 + 2];
      var p1x = verts[a1 * 3], p1y = verts[a1 * 3 + 1], p1z = verts[a1 * 3 + 2];
      var p2x = verts[a2 * 3], p2y = verts[a2 * 3 + 1], p2z = verts[a2 * 3 + 2];
      var e1x = p1x - p0x, e1y = p1y - p0y, e1z = p1z - p0z;
      var e2x = p2x - p0x, e2y = p2y - p0y, e2z = p2z - p0z;
      var ax = e1y * e2z - e1z * e2y;
      var ay = e1z * e2x - e1x * e2z;
      var az = e1x * e2y - e1y * e2x;
      fAreaN[fi * 3] = ax; fAreaN[fi * 3 + 1] = ay; fAreaN[fi * 3 + 2] = az;
      if (hasExternalFn) {
        fUnitN[fi * 3] = faceNormals[fi * 3];
        fUnitN[fi * 3 + 1] = faceNormals[fi * 3 + 1];
        fUnitN[fi * 3 + 2] = faceNormals[fi * 3 + 2];
      } else {
        var al = Math.sqrt(ax * ax + ay * ay + az * az);
        if (al > 1e-10) {
          var invA = 1.0 / al;
          fUnitN[fi * 3] = ax * invA; fUnitN[fi * 3 + 1] = ay * invA; fUnitN[fi * 3 + 2] = az * invA;
        } else {
          fUnitN[fi * 3] = 0; fUnitN[fi * 3 + 1] = 0; fUnitN[fi * 3 + 2] = 1;
        }
      }
      fCent[fi * 3] = (p0x + p1x + p2x) * (1.0 / 3.0);
      fCent[fi * 3 + 1] = (p0y + p1y + p2y) * (1.0 / 3.0);
      fCent[fi * 3 + 2] = (p0z + p1z + p2z) * (1.0 / 3.0);

      for (var cp = 0; cp < 3; cp++) {
        var cIdx = fi * 3 + cp;
        var cv = tris[cIdx];
        if (cv < vc) {
          cFace[cIdx] = fi;
          cNext[cIdx] = vHead[cv];
          vHead[cv] = cIdx;
        }
      }
    }

    for (var i = 0; i < tc; i++) {
      var i0 = tris[i * 3], i1 = tris[i * 3 + 1], i2 = tris[i * 3 + 2];
      var pBase = i * 9;
      posArr[pBase]     = verts[i0 * 3]; posArr[pBase + 1] = verts[i0 * 3 + 1]; posArr[pBase + 2] = verts[i0 * 3 + 2];
      posArr[pBase + 3] = verts[i1 * 3]; posArr[pBase + 4] = verts[i1 * 3 + 1]; posArr[pBase + 5] = verts[i1 * 3 + 2];
      posArr[pBase + 6] = verts[i2 * 3]; posArr[pBase + 7] = verts[i2 * 3 + 1]; posArr[pBase + 8] = verts[i2 * 3 + 2];
      var fnx = fUnitN[i * 3], fny = fUnitN[i * 3 + 1], fnz = fUnitN[i * 3 + 2];
      var zI = (zones && zones.length > i) ? (zones[i] | 0) : 0;
      var zBase = i * 3;
      zoneArr[zBase] = zI; zoneArr[zBase + 1] = zI; zoneArr[zBase + 2] = zI;

      for (var k = 0; k < 3; k++) {
        var vi = k === 0 ? i0 : (k === 1 ? i1 : i2);
        var vx = verts[vi * 3], vy = verts[vi * 3 + 1], vz = verts[vi * 3 + 2];
        var sx = 0, sy = 0, sz = 0;
        var curvSum = 0, wSum = 0;
        var cur = vi < vc ? vHead[vi] : -1;
        while (cur !== -1) {
          var g = cFace[cur];
          var gnx = fUnitN[g * 3], gny = fUnitN[g * 3 + 1], gnz = fUnitN[g * 3 + 2];
          var dotN = fnx * gnx + fny * gny + fnz * gnz;
          var zG = (zones && zones.length > g) ? (zones[g] | 0) : 0;
          if (useSmooth && zG === zI && dotN >= smoothDot) {
            sx += fAreaN[g * 3];
            sy += fAreaN[g * 3 + 1];
            sz += fAreaN[g * 3 + 2];
          }
          if (g !== i) {
            var dx = fCent[g * 3] - vx;
            var dy = fCent[g * 3 + 1] - vy;
            var dz = fCent[g * 3 + 2] - vz;
            var dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (dl > 1e-6) {
              var invD = 1.0 / dl;
              var angW = 1.0 - Math.max(-1.0, Math.min(1.0, dotN));
              var proj = fnx * dx * invD + fny * dy * invD + fnz * dz * invD;
              curvSum += proj * angW;
              wSum += angW;
            }
          }
          cur = cNext[cur];
        }
        if (useSmooth) {
          var sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
          if (sl > 1e-8) {
            var invS = 1.0 / sl;
            normArr[pBase + k * 3]     = sx * invS;
            normArr[pBase + k * 3 + 1] = sy * invS;
            normArr[pBase + k * 3 + 2] = sz * invS;
          } else {
            normArr[pBase + k * 3]     = fnx;
            normArr[pBase + k * 3 + 1] = fny;
            normArr[pBase + k * 3 + 2] = fnz;
          }
        } else {
          normArr[pBase + k * 3]     = fnx;
          normArr[pBase + k * 3 + 1] = fny;
          normArr[pBase + k * 3 + 2] = fnz;
        }
        var curv = wSum > 1e-4 ? (curvSum / wSum) : 0.0;
        var cav = 0.5 - curv * 0.85;
        cavArr[zBase + k] = cav < 0.0 ? 0.0 : (cav > 1.0 ? 1.0 : cav);
      }
    }
    return { posArr: posArr, normArr: normArr, zoneArr: zoneArr, cavArr: cavArr };
  }

  // GPU Triplanar WebGL 1.0 Shaders — Sublimation v2 (0 UV bytes, micro-bump, vertex cavity AO, canopy reflection)
  var SHIP_VS = [
    'attribute vec3 aPos;',
    'attribute vec3 aNormal;',
    'attribute float aZone;',
    'attribute float aCavity;',
    'uniform mat4 uMvp;',
    'uniform mat4 uModel;',
    'uniform mediump mat3 uNormalMat;',
    'varying vec3 vLocalPos;',
    'varying vec3 vLocalNormal;',
    'varying vec3 vWorldPos;',
    'varying vec3 vNormal;',
    'varying float vZone;',
    'varying float vCavity;',
    'void main() {',
    '  vec4 wp = uModel * vec4(aPos, 1.0);',
    '  vLocalPos = aPos;',
    '  vLocalNormal = aNormal;',
    '  vWorldPos = wp.xyz;',
    '  vNormal = normalize(uNormalMat * aNormal);',
    '  vZone = aZone;',
    '  vCavity = aCavity;',
    '  gl_Position = uMvp * wp;',
    '}'
  ].join('\n');

  var SHIP_FS = [
    'precision mediump float;',
    'varying vec3 vLocalPos;',
    'varying vec3 vLocalNormal;',
    'varying vec3 vWorldPos;',
    'varying vec3 vNormal;',
    'varying float vZone;',
    'varying float vCavity;',
    'uniform sampler2D uTex;',
    'uniform sampler2D uTexMask;',
    'uniform float uTexScale;',
    'uniform mediump mat3 uNormalMat;',
    'uniform vec3 uEye;',
    'uniform vec3 uColPrimary, uColSecondary, uColAccent, uColTitanium, uColGunmetal, uColTurret, uColBay, uColCanopy, uColCanopyRim, uColEngine;',
    'uniform vec3 uColMark, uColBrand;',
    'uniform float uRoughPrimary, uRoughSecondary, uMetalPrimary, uRoughContrast, uMetallicAccent, uMarkAlpha, uBrandAlpha, uBoost, uIsLight;',
    'vec3 sampleTriplanarTex(sampler2D smp, vec3 p, vec3 n) {',
    '  vec3 an = abs(n); vec3 w = an * an; w = w * w;',
    '  w /= max(w.x + w.y + w.z, 0.0001);',
    '  vec3 tx = texture2D(smp, p.yz * uTexScale).rgb;',
    '  vec3 ty = texture2D(smp, p.xz * uTexScale).rgb;',
    '  vec3 tz = texture2D(smp, p.xy * uTexScale).rgb;',
    '  return tx * w.x + ty * w.y + tz * w.z;',
    '}',
    'float sampleTriplanarR(sampler2D smp, vec3 p, vec3 n) {',
    '  vec3 an = abs(n); vec3 w = an * an; w = w * w;',
    '  w /= max(w.x + w.y + w.z, 0.0001);',
    '  float tx = texture2D(smp, p.yz * uTexScale).r;',
    '  float ty = texture2D(smp, p.xz * uTexScale).r;',
    '  float tz = texture2D(smp, p.xy * uTexScale).r;',
    '  return tx * w.x + ty * w.y + tz * w.z;',
    '}',
    'void main() {',
    '  vec3 n = normalize(vNormal);',
    '  vec3 ln = normalize(vLocalNormal);',
    '  if (!gl_FrontFacing) { n = -n; ln = -ln; }',
    '  vec3 vDir = normalize(uEye - vWorldPos);',
    '  float z = floor(vZone + 0.5);',
    '  vec3 tCol = sampleTriplanarTex(uTex, vLocalPos, ln);',
    '  vec3 tMask = sampleTriplanarTex(uTexMask, vLocalPos, ln);',
    '  float bumpK = (z < 0.5) ? 0.24 : ((z > 2.5 && z < 3.5) ? 0.18 : 0.0);',
    '  if (bumpK > 0.0) {',
    '    vec3 refAxis = abs(ln.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);',
    '    vec3 t1 = normalize(cross(ln, refAxis));',
    '    vec3 t2 = cross(ln, t1);',
    '    float eps = 0.0045;',
    '    float d1 = sampleTriplanarR(uTexMask, vLocalPos + t1 * eps, ln) - tMask.r;',
    '    float d2 = sampleTriplanarR(uTexMask, vLocalPos + t2 * eps, ln) - tMask.r;',
    '    vec3 wt1 = normalize(uNormalMat * t1);',
    '    vec3 wt2 = normalize(uNormalMat * t2);',
    '    n = normalize(n - (wt1 * d1 + wt2 * d2) * bumpK);',
    '  }',
    '  vec3 base = uColPrimary; float rough = uRoughPrimary; float metal = uMetalPrimary; float emit = 0.0;',
    '  if (z < 0.5)      { base = uColPrimary * tCol; rough = uRoughPrimary; metal = uMetalPrimary; }',
    '  else if (z < 1.5) { base = uColCanopy; rough = 0.07; metal = 0.88; }',
    '  else if (z < 2.5) { base = uColEngine; rough = 0.10; emit = 0.92 + 0.86 * uBoost; }',
    '  else if (z < 3.5) { base = uColSecondary * tCol; rough = uRoughSecondary; metal = 0.20; }',
    '  else if (z < 4.5) { base = uColAccent * mix(vec3(1.0), tCol, 0.26); rough = 0.30; metal = uMetallicAccent; }',
    '  else if (z < 5.5) { base = uColGunmetal * mix(vec3(1.0), tCol, 0.48); rough = 0.56; metal = 0.48; }',
    '  else if (z < 6.5) { base = uColTurret * mix(vec3(1.0), tCol, 0.40); rough = 0.40; metal = 0.46; }',
    '  else if (z < 7.5) { base = uColBay * mix(vec3(1.0), tCol, 0.45); rough = 0.66; metal = 0.18; }',
    '  else              { base = uColTitanium * mix(vec3(1.0), tCol, 0.35); rough = 0.30; metal = 0.72; }',
    '  float stencilW = (z < 0.5) ? 1.0 : ((z > 2.5 && z < 3.5) ? 0.55 : 0.0);',
    '  base = mix(base, uColMark, clamp(tMask.g * uMarkAlpha * stencilW, 0.0, 0.85));',
    '  base = mix(base, uColBrand, clamp(tMask.b * uBrandAlpha * stencilW, 0.0, 0.90));',
    '  rough = clamp(rough + (0.5 - tMask.r) * uRoughContrast, 0.05, 0.96);',
    '  metal = clamp(metal + (tMask.r - 0.5) * 0.28, 0.02, 0.95);',
    '  float grooveAo = mix(0.84, 1.06, clamp(tMask.r * 1.15, 0.0, 1.0));',
    '  float cav = clamp(vCavity, 0.0, 1.0);',
    '  float cavityAo = mix(0.70, 1.04, smoothstep(0.0, 0.62, cav));',
    '  vec3 lKey = normalize(vec3(0.55, 0.48, 0.72));',
    '  vec3 lFill = normalize(vec3(-0.62, -0.38, -0.28));',
    '  vec3 lRim = normalize(vec3(-0.20, -0.84, 0.44));',
    '  float diffKey = max(dot(n, lKey), 0.0);',
    '  float diffFill = max(dot(n, lFill), 0.0);',
    '  vec3 hKey = normalize(lKey + vDir);',
    '  float shin = mix(96.0, 14.0, rough);',
    '  float spec = pow(max(dot(n, hKey), 0.0), shin) * mix(0.88, 0.16, rough);',
    '  float isCanopy = step(0.5, z) * step(z, 1.5);',
    '  float fres = pow(max(1.0 - max(dot(n, vDir), 0.0), 0.0001), mix(3.2, 4.1, isCanopy));',
    '  float hemi = 0.5 + 0.5 * n.z;',
    '  vec3 ambSky = mix(vec3(0.27, 0.33, 0.43), vec3(0.45, 0.51, 0.59), uIsLight);',
    '  vec3 ambGnd = mix(vec3(0.11, 0.13, 0.17), vec3(0.26, 0.29, 0.34), uIsLight);',
    '  vec3 col = base * (mix(ambGnd, ambSky, hemi) + 0.94 * diffKey + 0.39 * diffFill) * grooveAo * cavityAo;',
    '  col += mix(vec3(1.0), base, metal) * spec * mix(1.0, 1.28, isCanopy);',
    '  float edgeCatch = smoothstep(0.56, 0.95, cav) * (1.0 - step(0.5, z) * step(z, 2.5));',
    '  col += 0.11 * edgeCatch * mix(base, vec3(0.82, 0.86, 0.92), 0.45);',
    '  if (isCanopy > 0.5) {',
    '    vec3 rDir = reflect(-vDir, n);',
    '    float skyBand = smoothstep(0.08, 0.52, rDir.z) * 0.24 + pow(max(dot(rDir, lKey), 0.0), 28.0) * 0.42;',
    '    col += mix(vec3(0.56, 0.74, 0.96), uColCanopyRim, 0.45) * skyBand;',
    '  }',
    '  col += mix(vec3(0.52, 0.70, 0.92), uColCanopyRim, isCanopy) * fres * mix(0.22, 0.58, isCanopy);',
    '  col += vec3(0.28, 0.42, 0.62) * pow(max(dot(n, lRim), 0.0), 2.6) * 0.28;',
    '  if (emit > 0.0) col = base * emit;',
    '  col = pow(clamp(col, 0.0, 1.0), vec3(0.95));',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var CREASE_VS = [
    'attribute vec3 aPos;',
    'uniform mat4 uMvp;',
    'uniform mat4 uModel;',
    'void main() {',
    '  gl_Position = uMvp * uModel * vec4(aPos, 1.0);',
    '}'
  ].join('\n');

  var CREASE_FS = [
    'precision mediump float;',
    'uniform vec4 uColor;',
    'void main() {',
    '  gl_FragColor = uColor;',
    '}'
  ].join('\n');

  global.ScReplayShipSkins = {
    IFF_ROLES: IFF_ROLES,
    IFF_HEX_STANDARD: IFF_HEX_STANDARD,
    IFF_HEX_OKABE_ITO: IFF_HEX_OKABE_ITO,
    SIGNATURE_FINISHES: SIGNATURE_FINISHES,
    SIGNATURE_FINISH_KEYS: SIGNATURE_FINISH_KEYS,
    DEFAULT_SIGNATURE_FINISH: DEFAULT_SIGNATURE_FINISH,
    STYLE_PRESETS: STYLE_PRESETS,
    setPackMfrLiveries: setPackMfrLiveries,
    clearPackMfrLiveries: clearPackMfrLiveries,
    hexToRgb01: hexToRgb01,
    getIffHex: getIffHex,
    resolveMaterialPalette: resolveMaterialPalette,
    generateProceduralTexturePair: generateProceduralTexturePair,
    computeSmoothNormalsAndCavity: computeSmoothNormalsAndCavity,
    SHIP_VS: SHIP_VS,
    SHIP_FS: SHIP_FS,
    CREASE_VS: CREASE_VS,
    CREASE_FS: CREASE_FS
  };
  global.ApsilReplayShipSkins = global.ScReplayShipSkins;
})(window);
