/* ==========================================================================
   APSIL — apps/site (showcase.js)
   Triptyque vitrine interactif 100 % clean-room (0 donnee de jeu, 0 CDN)
   CSP connect-src 'none' · 0 .style. · 0 fetch/XHR/WS · FR/EN · Okabe-Ito
   ========================================================================== */

(function () {
  "use strict";

  var MAX_DPR = 2;
  var DEG = Math.PI / 180;

  /* ------------------------------------------------------------------------
     1. Etat global, langue & palette Okabe-Ito
     ------------------------------------------------------------------------ */
  var state = {
    lang: "fr",
    cb: false,
    mode: "dogfight",
    exp: "debrief",
    videoOn: false,
    chalkOn: false,
    squadOn: false,
    deckSlice: "all",
    playing: true,
    t: 6.2,
    hoverT: null,
    models: window.__APSIL_SHOWCASE_FALLBACK_MODELS__ || {},
    modelsRealLoaded: false,
    cam: { yaw: 0.72, pitch: 0.42, dist: 1.0 },
    cockpit: {
      ctx: "combat",
      diagMode: "diag",
      armor: 1.0,
      unlocked: false,
      hudOffX: 0,
      hudOffY: 0,
      dragging: false,
      dragDX: 0,
      dragDY: 0,
      t: 0
    },
    workflow: {
      userCfgOn: false,
      sweepUntil: 0,
      loadedSession: null
    },
    visible: { hero: true, cockpit: true, workflow: true },
    pageHidden: false
  };

  function isFr() { return state.lang !== "en"; }
  function txt(fr, en) { return isFr() ? fr : en; }

  function getPalette() {
    if (state.cb) {
      return {
        bg: "#080B10",
        bgPanel: "#111621",
        grid: "rgba(148,163,184,0.16)",
        pov: "#F5F3EE",
        povFill: "rgba(245,243,238,0.16)",
        target: "#D55E00",
        targetSoft: "rgba(213,94,0,0.22)",
        ally: "#56B4E9",
        ok: "#56B4E9",
        warn: "#F0E442",
        crit: "#D55E00",
        accent: "#F59E0B",
        accentSoft: "rgba(245,158,11,0.18)",
        ghost: "#009E73",
        fov: "rgba(86,180,233,0.15)",
        fovStroke: "rgba(86,180,233,0.68)",
        window: "#56B4E9",
        railing: "#F0E442",
        hull: "#CBD5E1",
        hullDim: "#64748B",
        text: "#E6EDF3",
        muted: "#94A3B8",
        chalk: "#F59E0B"
      };
    }
    return {
      bg: "#080B10",
      bgPanel: "#111621",
      grid: "rgba(148,163,184,0.15)",
      pov: "#3EC8D6",
      povFill: "rgba(62,200,214,0.15)",
      target: "#EF4444",
      targetSoft: "rgba(239,68,68,0.22)",
      ally: "#34D399",
      ok: "#34D399",
      warn: "#FBBF24",
      crit: "#EF4444",
      accent: "#F59E0B",
      accentSoft: "rgba(245,158,11,0.18)",
      ghost: "#34D399",
      fov: "rgba(62,200,214,0.14)",
      fovStroke: "rgba(62,200,214,0.62)",
      window: "#38BDF8",
      railing: "#F59E0B",
      hull: "#CBD5E1",
      hullDim: "#64748B",
      text: "#E6EDF3",
      muted: "#94A3B8",
      chalk: "#F59E0B"
    };
  }

  function syncThemeAndLang() {
    state.lang = (document.documentElement.lang === "en") ? "en" : "fr";
    state.cb = (document.documentElement.getAttribute("data-theme") === "colorblind");
  }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function smoothstep(a, b, x) {
    var k = clamp((x - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  }
  function v3(x, y, z) { return [x, y, z]; }
  function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vCross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }
  function vLen(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function vNorm(a) {
    var l = vLen(a);
    return l > 1e-6 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
  }

  function buildBasis(fwdHint, rollRad, upHint) {
    var f = vNorm(fwdHint);
    var u0 = upHint ? vNorm(upHint) : [0, 0, 1];
    if (Math.abs(vDot(f, u0)) > 0.96) u0 = [0, 1, 0];
    var r = vNorm(vCross(f, u0));
    var u = vCross(r, f);
    if (rollRad) {
      var cr = Math.cos(rollRad);
      var sr = Math.sin(rollRad);
      var nr = vAdd(vScale(r, cr), vScale(u, sr));
      var nu = vAdd(vScale(u, cr), vScale(r, -sr));
      r = nr;
      u = nu;
    }
    return { fwd: f, right: r, up: u };
  }

  /* ------------------------------------------------------------------------
     2. Toast discret de la vitrine
     ------------------------------------------------------------------------ */
  var toastEl = document.getElementById("sc-stage-toast");
  var toastTimer = null;
  function showStageToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastEl.hidden = true; }, 2600);
  }

  /* ------------------------------------------------------------------------
     3. Donnees synthetiques des 4 scenes (100 % clean-room)
     ------------------------------------------------------------------------ */
  var SCENE_META = {
    dogfight: {
      dur: 22,
      ab: [17.0, 20.8],
      defaultCam: { yaw: 0.78, pitch: 0.36, dist: 1.0 },
      baseDist: 295,
      center: [0, 0, 34],
      events: [
        { t: 1.2, code: "MERGE", fr: "Merge & pré-nose découplé (TVI ≠ Nez)", en: "Merge & decoupled pre-nose (TVI ≠ Nose)", kind: "info" },
        { t: 4.3, code: "CPA", fr: "CPA 25 m · Reversal trichord 8.6 G", en: "CPA 25 m · Trichord reversal 8.6 G", kind: "amber" },
        { t: 12.6, code: "TANK", fr: "Bouclier F 18 % → Roulis 180° (Roll-to-Tank)", en: "Front shield 18% → 180° Roll-to-Tank", kind: "crit" },
        { t: 17.6, code: "LOCK", fr: "Avantage nez < 3° (fenêtre [A–B] 3.2 s)", en: "Nose advantage < 3° ([A–B] window 3.2 s)", kind: "ok" }
      ],
      phases: [
        { s: 0, e: 5, fr: "Merge", en: "Merge", col: "ally" },
        { s: 5, e: 9, fr: "CPA / Reversal", en: "CPA / Reversal", col: "accent" },
        { s: 9, e: 17, fr: "Corkscrew 3D", en: "3D Corkscrew", col: "target" },
        { s: 17, e: 22, fr: "Nose Adv. [A–B]", en: "Nose Adv. [A–B]", col: "ok" }
      ]
    },
    fps: {
      dur: 20,
      ab: [10.4, 14.8],
      defaultCam: { yaw: 0.65, pitch: 0.78, dist: 1.0 },
      baseDist: 28,
      center: [0, 0, 1.4],
      events: [
        { t: 1.8, code: "SPRINT", fr: "Approche sprint 6.4 m/s (effort ⚡ 86 %)", en: "Sprint approach 6.4 m/s (effort ⚡ 86%)", kind: "info" },
        { t: 6.8, code: "ANGLE", fr: "EXPOSED ANGLE — flanc ouvert via window", en: "EXPOSED ANGLE — flank open through window", kind: "crit" },
        { t: 11.4, code: "TRADE", fr: "Crossfire mezzanine Δt = 1.4 s ([A–B])", en: "Mezzanine crossfire Δt = 1.4 s ([A–B])", kind: "ok" },
        { t: 16.5, code: "CLEAR", fr: "Zone nettoyée · ΔZ +3.5 m", en: "Sector cleared · ΔZ +3.5 m", kind: "amber" }
      ],
      phases: [
        { s: 0, e: 5, fr: "Staging", en: "Staging", col: "ally" },
        { s: 5, e: 10, fr: "Exposed Angle", en: "Exposed Angle", col: "target" },
        { s: 10, e: 16, fr: "Trade ΔZ +3.5m", en: "Trade ΔZ +3.5m", col: "accent" },
        { s: 16, e: 20, fr: "Débrief V2", en: "V2 Debrief", col: "ok" }
      ]
    },
    race: {
      dur: 20,
      ab: [9.0, 13.8],
      defaultCam: { yaw: 0.62, pitch: 0.52, dist: 1.0 },
      baseDist: 310,
      center: [0, 0, 8],
      events: [
        { t: 0.4, code: "START", fr: "Départ lancé 512 m/s (Tour 02/03)", en: "Rolling start 512 m/s (Lap 02/03)", kind: "info" },
        { t: 6.0, code: "S1", fr: "Secteur 1 : -0.24 s vs Ghost", en: "Sector 1: -0.24 s vs Ghost", kind: "ok" },
        { t: 11.6, code: "CUT×1", fr: "Porte S2 manquée (rayon 22 m)", en: "Missed S2 gate (22 m radius)", kind: "crit" },
        { t: 17.8, code: "FIN", fr: "Freinage tardif · Delta final -0.41 s", en: "Late brake · Final delta -0.41 s", kind: "amber" }
      ],
      phases: [
        { s: 0, e: 6, fr: "Secteur 1", en: "Sector 1", col: "ok" },
        { s: 6, e: 12.5, fr: "Secteur 2 (CUT×1)", en: "Sector 2 (CUT×1)", col: "target" },
        { s: 12.5, e: 20, fr: "Secteur 3 / Finish", en: "Sector 3 / Finish", col: "accent" }
      ]
    },
    interior: {
      dur: 20,
      ab: [7.5, 13.0],
      defaultCam: { yaw: 0.92, pitch: 0.44, dist: 1.0 },
      baseDist: 175,
      center: [0, 0, 2],
      events: [
        { t: 1.2, code: "BOARD", fr: "Sas D1 ouvert · Équipage 3/4", en: "D1 airlock open · Crew 3/4", kind: "info" },
        { t: 8.6, code: "DEPRESS", fr: "Baie cargo : 94.8 kPa (fuite mineure)", en: "Cargo bay: 94.8 kPa (minor leak)", kind: "amber" },
        { t: 13.4, code: "BRIDGE", fr: "Rotation passerelle D3 (ΔZ +12 m)", en: "Rotation to D3 bridge (ΔZ +12 m)", kind: "ok" }
      ],
      phases: [
        { s: 0, e: 6.5, fr: "D1 Cargo", en: "D1 Cargo", col: "ally" },
        { s: 6.5, e: 13.5, fr: "D2 Armurerie", en: "D2 Armory", col: "accent" },
        { s: 13.5, e: 20, fr: "D3 Passerelle", en: "D3 Bridge", col: "ok" }
      ]
    }
  };

  function evalCatmullRom3D(pts, u, dur) {
    var n = pts.length;
    var s = clamp(u / dur, 0, 1) * (n - 1);
    var i = Math.min(n - 2, Math.floor(s));
    var f = s - i;
    var f2 = f * f;
    var f3 = f2 * f;
    var p0 = pts[Math.max(0, i - 1)];
    var p1 = pts[i];
    var p2 = pts[i + 1];
    var p3 = pts[Math.min(n - 1, i + 2)];
    return [
      0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * f + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * f2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * f3),
      0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * f + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * f2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * f3),
      0.5 * ((2 * p1[2]) + (-p0[2] + p2[2]) * f + (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * f2 + (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * f3)
    ];
  }

  // Keyframes C1-continues (22s) : Merge -> CPA -> Reversal trichord -> Double helice corkscrew -> Avantage nez [A-B]
  var DOGFIGHT_POV_PTS = [
    [-170, -90, 4],
    [-95, -52, 6],
    [-22, -26, 8],
    [48, 18, 22],
    [78, -14, 34],
    [52, -56, 42],
    [-18, -76, 50],
    [-74, -22, 58],
    [-48, 56, 66],
    [26, 72, 74],
    [72, 16, 80],
    [48, -32, 82],
    [-4, -46, 84]
  ];
  var DOGFIGHT_TGT_PTS = [
    [165, 86, 22],
    [92, 52, 24],
    [18, 26, 28],
    [-48, -16, 20],
    [-76, 18, 30],
    [-46, 56, 38],
    [24, 72, 46],
    [74, 16, 54],
    [44, -58, 62],
    [-28, -70, 69],
    [-68, -14, 74],
    [-58, 42, 76],
    [-16, 76, 78]
  ];

  function sampleDogfight(t) {
    var dur = 22;
    t = ((t % dur) + dur) % dur;

    function posPov(u) {
      return evalCatmullRom3D(DOGFIGHT_POV_PTS, u, dur);
    }

    function posTgt(u) {
      return evalCatmullRom3D(DOGFIGHT_TGT_PTS, u, dur);
    }

    var p = posPov(t);
    var tg = posTgt(t);
    var dt = 0.08;
    var velP = vNorm(vSub(posPov(t + dt), posPov(Math.max(0, t - dt))));
    var velT = vNorm(vSub(posTgt(t + dt), posTgt(Math.max(0, t - dt))));
    var toT = vNorm(vSub(tg, p));
    var toP = vNorm(vSub(p, tg));

    // Decouplage visible nez <-> TVI pendant merge, corkscrew et avantage nez
    var noseBlendP = t < 5 ? 0.45 + 0.45 * smoothstep(2.0, 5.0, t) : (t < 17 ? 0.86 : 0.98);
    var noseBlendT = t < 5 ? 0.40 + 0.42 * smoothstep(2.0, 5.0, t) : (t < 17 ? 0.72 : 0.34);
    var noseP = vNorm([
      lerp(velP[0], toT[0], noseBlendP),
      lerp(velP[1], toT[1], noseBlendP),
      lerp(velP[2], toT[2], noseBlendP)
    ]);
    var noseT = vNorm([
      lerp(velT[0], toP[0], noseBlendT),
      lerp(velT[1], toP[1], noseBlendT),
      lerp(velT[2], toP[2], noseBlendT)
    ]);

    // Roll-to-tank a t=12.6s
    var rollP = t > 11.8 && t < 16.5 ? Math.PI * smoothstep(11.8, 13.0, t) : 0.25 * Math.sin(t * 0.7);
    var rollT = -0.35 * Math.sin(t * 0.9);
    var dist = vLen(vSub(tg, p));
    var prevDist = vLen(vSub(posTgt(Math.max(0, t - 0.1)), posPov(Math.max(0, t - 0.1))));
    var vRel = clamp((dist - prevDist) / 0.1 * 2.2, -265, 190);
    if (t < 4.5) vRel = lerp(-260, -140, t / 4.5);
    else if (t < 8.5) vRel = lerp(-140, 120, smoothstep(5.0, 8.2, t));
    else if (t < 17) vRel = Math.sin((t - 9) * 1.1) * 28;
    else vRel = lerp(0, -48, (t - 17) / 5);

    var gLoad = t < 5 ? 1.8 + 1.4 * Math.sin(t * 0.8)
      : (t < 9 ? 2.8 + 5.8 * Math.sin(smoothstep(5, 9, t) * Math.PI)
      : (t < 17 ? 4.4 + 2.2 * Math.sin((t - 9) * 1.4) : 3.2 + 1.5 * Math.cos(t)));
    var gTol = t < 5 ? 0.08 : (t < 9 ? 0.15 + 0.62 * smoothstep(5.5, 7.6, t) : 0.56 - 0.34 * smoothstep(9.5, 17, t));

    var offBoreP = Math.acos(clamp(vDot(noseP, toT), -1, 1)) / DEG;
    if (t > 17) offBoreP = 1.6 + 1.2 * Math.abs(Math.sin(t * 1.7));
    var offBoreT = Math.acos(clamp(vDot(noseT, toP), -1, 1)) / DEG;
    if (t > 17) offBoreT = 17.5 + 4.8 * Math.sin((t - 17) * 0.9);
    var decoupleDeg = Math.acos(clamp(vDot(noseP, velP), -1, 1)) / DEG;

    var shieldF = t < 10 ? 100 - t * 2.5
      : (t < 12.6 ? 75 - smoothstep(10, 12.6, t) * 57 : 18 + smoothstep(12.6, 17, t) * 14);
    var shieldL = 88 - (t > 13 ? (t - 13) * 3.2 : 0);
    var shieldR = 92;
    var shieldB = 96;
    var targetHull = t < 17 ? 100 - Math.max(0, t - 10) * 1.8 : 87 - (t - 17) * 6.5;

    return {
      povPos: p,
      tgtPos: tg,
      povVel: velP,
      tgtVel: velT,
      povBasis: buildBasis(noseP, rollP),
      tgtBasis: buildBasis(noseT, rollT),
      dist: dist,
      vRel: vRel,
      gLoad: gLoad,
      gTol: gTol,
      offBoreP: offBoreP,
      offBoreT: offBoreT,
      decoupleDeg: decoupleDeg,
      shield4Q: [shieldF, shieldR, shieldB, shieldL],
      hull: targetHull,
      posPovFn: posPov,
      posTgtFn: posTgt
    };
  }

  // Carte Star Marine 2.5D (2 niveaux)
  var FPS_MAP = {
    walls: [
      // Deck 0 perimeter & interior
      { a: [-9, -6], b: [9, -6], z: 0, h: 3.4, kind: "solid" },
      { a: [9, -6], b: [9, 6], z: 0, h: 3.4, kind: "solid" },
      { a: [9, 6], b: [-9, 6], z: 0, h: 3.4, kind: "solid" },
      { a: [-9, 6], b: [-9, -6], z: 0, h: 3.4, kind: "solid" },
      // Split wall with doorway & window
      { a: [-1.2, -6], b: [-1.2, -2.0], z: 0, h: 3.2, kind: "solid" },
      { a: [-1.2, -2.0], b: [-1.2, 1.4], z: 0, h: 3.2, kind: "window" },
      { a: [-1.2, 3.2], b: [-1.2, 6.0], z: 0, h: 3.2, kind: "solid" },
      // Deck 1 Mezzanine (dZ +3.5m)
      { a: [2.5, -5.8], b: [2.5, 5.8], z: 3.5, h: 1.15, kind: "railing" },
      { a: [2.5, 5.8], b: [8.8, 5.8], z: 3.5, h: 1.15, kind: "railing" },
      { a: [2.5, -5.8], b: [8.8, -5.8], z: 3.5, h: 2.8, kind: "solid" },
      { a: [8.8, -5.8], b: [8.8, 5.8], z: 3.5, h: 2.8, kind: "solid" }
    ],
    covers: [
      { x: -5.2, y: -1.8, w: 1.6, d: 1.1, z: 0, h: 1.1, kind: "low" },
      { x: 1.8, y: -2.4, w: 1.4, d: 2.2, z: 0, h: 2.2, kind: "high" },
      { x: 5.1, y: 1.6, w: 1.9, d: 1.2, z: 0, h: 1.2, kind: "low" },
      { x: 5.8, y: -2.5, w: 1.4, d: 1.4, z: 3.5, h: 1.1, kind: "low" }
    ],
    annotations: [
      { x: -5.2, y: 4.4, z: 0.8, fr: "BREACH A (0.0s)", en: "BREACH A (0.0s)", col: "pov" },
      { x: -1.2, y: -3.4, z: 1.4, fr: "DANGER WINDOW", en: "DANGER WINDOW", col: "crit" },
      { x: 5.8, y: -5.6, z: 4.9, fr: "OVERWATCH (+0.8s)", en: "OVERWATCH (+0.8s)", col: "ally" }
    ]
  };

  function sampleFps(t) {
    var dur = 20;
    t = ((t % dur) + dur) % dur;

    function pathPts(pts, u) {
      var segs = pts.length - 1;
      var s = clamp(u / dur, 0, 1) * segs;
      var i = Math.min(segs - 1, Math.floor(s));
      var k = s - i;
      var p0 = pts[i], p1 = pts[i + 1];
      return [lerp(p0[0], p1[0], k), lerp(p0[1], p1[1], k), lerp(p0[2], p1[2], k)];
    }

    var leadWay = [
      [-7.4, 3.8, 0],
      [-4.6, 3.4, 0],
      [-2.2, 2.3, 0],
      [0.4, 2.2, 0],
      [1.8, 1.0, 0],
      [3.8, 2.8, 1.8],
      [5.4, 3.6, 3.5],
      [6.2, -1.0, 3.5]
    ];
    var breachWay = [
      [-7.6, 1.8, 0],
      [-5.6, 1.6, 0],
      [-3.1, 2.0, 0],
      [-0.6, 2.3, 0],
      [1.2, 0.2, 0],
      [3.8, -1.2, 0],
      [5.6, 0.6, 0]
    ];
    var owWay = [
      [7.4, -4.6, 3.5],
      [5.0, -4.4, 3.5],
      [3.6, -2.6, 3.5],
      [3.4, 0.5, 3.5],
      [3.5, 2.0, 3.5]
    ];
    var oppWay = [
      [6.6, -1.2, 0],
      [4.8, -1.6, 0],
      [4.2, -0.4, 0],
      [5.4, 2.6, 0],
      [6.8, 2.8, 0]
    ];

    var pLead = pathPts(leadWay, t);
    var pLeadN = pathPts(leadWay, Math.min(dur, t + 0.15));
    var dir = [pLeadN[0] - pLead[0], pLeadN[1] - pLead[1]];
    var yaw = (Math.abs(dir[0]) + Math.abs(dir[1]) > 1e-4) ? Math.atan2(dir[1], dir[0]) : 0;
    if (t > 5.0 && t < 10.0) yaw = lerp(0.05, -0.58, smoothstep(5, 8.2, t));

    var speed = t < 4.5 ? 6.4 : (t < 9.5 ? 1.8 : (t < 15 ? 4.9 : 2.2));
    var effort = t < 4.5 ? 25 + 61 * (t / 4.5) : (t < 9.5 ? 86 - 40 * ((t - 4.5) / 5) : (t < 15 ? 46 + 24 * ((t - 9.5) / 5.5) : 70 - 38 * ((t - 15) / 5)));
    var exposed = t >= 5.4 && t <= 9.6;

    return {
      lead: pLead,
      leadYaw: yaw,
      breach: pathPts(breachWay, Math.max(0, t - 0.8)),
      overwatch: pathPts(owWay, t),
      opp: pathPts(oppWay, t),
      speed: speed,
      effort: effort,
      deltaZ: pLead[2],
      exposed: exposed,
      tradeDt: 1.4,
      leadWay: leadWay,
      breachWay: breachWay,
      owWay: owWay
    };
  }

  function sampleRace(t) {
    var dur = 20;
    t = ((t % dur) + dur) % dur;
    function trackPos(u, cutS2) {
      var a = (u / dur) * Math.PI * 2;
      var rx = 128;
      var ry = 74;
      var x = Math.cos(a) * rx + Math.sin(a * 2) * 18;
      var y = Math.sin(a) * ry + Math.cos(a * 3) * 10;
      var z = 14 * Math.sin(a * 2 - 0.5) + 10;
      if (cutS2) {
        var k = Math.exp(-Math.pow((u - 11.6) / 1.4, 2));
        x -= 26 * k;
        y += 14 * k;
      }
      return [x, y, z];
    }
    var p = trackPos(t, true);
    var pN = trackPos(t + 0.08, true);
    var g = trackPos(t + 0.14, false);
    var gN = trackPos(t + 0.22, false);
    var spd = 480 + 140 * Math.sin((t / dur) * Math.PI * 4);
    var latG = 6.2 + 5.1 * Math.abs(Math.cos((t / dur) * Math.PI * 4));
    var delta = t < 6 ? -0.24 * (t / 6) : (t < 11.6 ? -0.24 + 0.18 * ((t - 6) / 5.6) : -0.06 - 0.35 * ((t - 11.6) / 8.4));
    return {
      pos: p,
      basis: buildBasis(vSub(pN, p), 0.55 * Math.sin((t / dur) * Math.PI * 4)),
      ghostPos: g,
      ghostBasis: buildBasis(vSub(gN, g), 0.45 * Math.sin((t / dur) * Math.PI * 4)),
      speed: spd,
      latG: latG,
      delta: delta,
      cutActive: t > 10.6 && t < 13.0,
      trackPosFn: trackPos
    };
  }

  function sampleInterior(t) {
    var dur = 20;
    t = ((t % dur) + dur) % dur;
    var k = t / dur;
    var crew = [
      { id: "C1", deck: 0, x: lerp(-36, 26, k), y: -6 + Math.sin(k * 6) * 4, col: "pov" },
      { id: "C2", deck: 1, x: lerp(24, -22, (k + 0.25) % 1), y: 5 + Math.cos(k * 5) * 4, col: "ally" },
      { id: "C3", deck: 2, x: lerp(-10, 32, (k + 0.55) % 1), y: Math.sin(k * 4) * 3, col: "accent" }
    ];
    var bayPressure = t < 6.5 ? 101.2 : (t < 13.5 ? 101.2 - 6.4 * smoothstep(6.5, 9.2, t) : 94.8 + 4.1 * smoothstep(13.5, 19, t));
    var shields = 92 - 9 * Math.abs(Math.sin(t * 0.28));
    return { crew: crew, pressure: bayPressure, shields: shields, activeDeck: Math.min(2, Math.floor(k * 3)) };
  }

  /* ------------------------------------------------------------------------
     4. Projection camera 3D partagee WebGL + Canvas 2D
     ------------------------------------------------------------------------ */
  function getCamera(w, h, mode) {
    var meta = SCENE_META[mode];
    var dist = meta.baseDist * state.cam.dist;
    var cy = Math.cos(state.cam.yaw), sy = Math.sin(state.cam.yaw);
    var cp = Math.cos(state.cam.pitch), sp = Math.sin(state.cam.pitch);
    var target = meta.center.slice();
    var eye = [
      target[0] + dist * cp * cy,
      target[1] + dist * cp * sy,
      target[2] + dist * sp
    ];
    var fwd = vNorm(vSub(target, eye));
    var right = vNorm(vCross(fwd, [0, 0, 1]));
    var up = vCross(right, fwd);
    var aspect = Math.max(0.25, w / Math.max(1, h));
    var fovY = 42 * DEG;
    var f = 1 / Math.tan(fovY * 0.5);

    function project(pt) {
      var rel = vSub(pt, eye);
      var cx = vDot(rel, right);
      var cy2 = vDot(rel, up);
      var cz = vDot(rel, fwd);
      if (cz <= 0.1) return null;
      var nx = (cx * f) / (cz * aspect);
      var ny = (cy2 * f) / cz;
      return [(nx * 0.5 + 0.5) * w, (0.5 - ny * 0.5) * h, cz];
    }

    function viewProjMatrix() {
      var near = mode === "fps" ? 0.5 : 2;
      var far = 3000;
      var nf = 1 / (near - far);
      // Perspective column-major
      var p00 = f / aspect, p11 = f;
      var p22 = (far + near) * nf, p32 = 2 * far * near * nf;
      // View matrix: row 0 = right, row 1 = up, row 2 = -fwd
      var r = right, u = up, b = [-fwd[0], -fwd[1], -fwd[2]];
      var tx = -vDot(r, eye), ty = -vDot(u, eye), tz = -vDot(b, eye);
      var V = [
        r[0], u[0], b[0], 0,
        r[1], u[1], b[1], 0,
        r[2], u[2], b[2], 0,
        tx, ty, tz, 1
      ];
      var out = new Float32Array(16);
      for (var c = 0; c < 4; c += 1) {
        var vx = V[c * 4], vy = V[c * 4 + 1], vz = V[c * 4 + 2], vw = V[c * 4 + 3];
        out[c * 4] = p00 * vx;
        out[c * 4 + 1] = p11 * vy;
        out[c * 4 + 2] = p22 * vz + p32 * vw;
        out[c * 4 + 3] = -vz;
      }
      return out;
    }

    return { eye: eye, fwd: fwd, right: right, up: up, project: project, viewProjMatrix: viewProjMatrix };
  }

  function makeModelMatrix(pos, basis, len) {
    var r = basis.right, f = basis.fwd, u = basis.up;
    return new Float32Array([
      r[0] * len, r[1] * len, r[2] * len, 0,
      f[0] * len, f[1] * len, f[2] * len, 0,
      u[0] * len, u[1] * len, u[2] * len, 0,
      pos[0], pos[1], pos[2], 1
    ]);
  }

  /* ------------------------------------------------------------------------
     5. Moteur WebGL 1.0 Auto-Smooth (fidèle à renderer3d.js)
     ------------------------------------------------------------------------ */
  var glCanvas = document.getElementById("sc-gl-canvas");
  var c2dCanvas = document.getElementById("sc-2d-canvas");
  var chalkCanvas = document.getElementById("sc-chalk-canvas");
  var videoCanvas = document.getElementById("sc-video-canvas");
  var labCanvas = document.getElementById("sc-lab-charts");
  var gl = null;
  var glProg = null;
  var glLineProg = null;
  var glReady = false;
  var glCache = {};
  var glCacheGen = 1;

  var VS_SHIP = [
    "attribute vec3 aPos;",
    "attribute vec3 aNorm;",
    "attribute float aZone;",
    "uniform mat4 uVP;",
    "uniform mat4 uM;",
    "varying vec3 vN;",
    "varying vec3 vP;",
    "varying float vZ;",
    "void main(){",
    "  vec4 wp = uM * vec4(aPos, 1.0);",
    "  vP = wp.xyz;",
    "  vN = normalize(mat3(uM) * aNorm);",
    "  vZ = aZone;",
    "  gl_Position = uVP * wp;",
    "}"
  ].join("\n");

  var FS_SHIP = [
    "precision mediump float;",
    "uniform vec3 uEye;",
    "uniform vec3 uAccent;",
    "uniform float uAlpha;",
    "varying vec3 vN;",
    "varying vec3 vP;",
    "varying float vZ;",
    "void main(){",
    "  vec3 N = normalize(vN);",
    "  vec3 V = normalize(uEye - vP);",
    "  float ndv = abs(dot(N, V));",
    "  vec3 L1 = normalize(vec3(0.6, 0.45, 0.85));",
    "  vec3 L2 = normalize(vec3(-0.7, -0.4, 0.35));",
    "  float d1 = max(dot(N, L1), 0.0);",
    "  float d2 = max(dot(N, L2), 0.0) * 0.42;",
    "  float rim = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.6);",
    "  int zi = int(vZ + 0.5);",
    "  vec3 base = vec3(0.24, 0.28, 0.35);",
    "  float emit = 0.0;",
    "  if (zi == 1) { base = vec3(0.08, 0.17, 0.26); emit = 0.28 * rim; }",
    "  else if (zi == 2) { base = uAccent; emit = 0.95; }",
    "  else if (zi == 3) { base = vec3(0.16, 0.20, 0.27); }",
    "  else if (zi == 4) { base = uAccent * 0.95; emit = 0.32; }",
    "  else if (zi == 5) { base = vec3(0.28, 0.32, 0.39); }",
    "  else if (zi == 6) { base = vec3(0.34, 0.38, 0.45); }",
    "  else if (zi == 7) { base = vec3(0.18, 0.22, 0.28); }",
    "  else if (zi == 8) { base = vec3(0.50, 0.55, 0.62); }",
    "  vec3 lit = base * (0.42 + 0.78 * d1 + d2) + uAccent * rim * 0.42 + base * emit;",
    "  gl_FragColor = vec4(lit, uAlpha);",
    "}"
  ].join("\n");

  var VS_LINE = [
    "attribute vec3 aPos;",
    "uniform mat4 uVP;",
    "uniform mat4 uM;",
    "void main(){ gl_Position = uVP * uM * vec4(aPos, 1.0); }"
  ].join("\n");

  var FS_LINE = [
    "precision mediump float;",
    "uniform vec4 uColor;",
    "void main(){ gl_FragColor = uColor; }"
  ].join("\n");

  function compileShader(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function linkProgram(vsSrc, fsSrc) {
    var vs = compileShader(gl.VERTEX_SHADER, vsSrc);
    var fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    var p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      gl.deleteProgram(p);
      return null;
    }
    return p;
  }

  function initWebGL() {
    if (!glCanvas) return;
    try {
      gl = glCanvas.getContext("webgl", { alpha: true, antialias: true, depth: true }) ||
           glCanvas.getContext("experimental-webgl", { alpha: true, antialias: true, depth: true });
      if (!gl) return;
      glProg = linkProgram(VS_SHIP, FS_SHIP);
      glLineProg = linkProgram(VS_LINE, FS_LINE);
      if (!glProg || !glLineProg) { gl = null; return; }
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      glReady = true;
    } catch (_e) {
      gl = null;
      glReady = false;
    }
  }

  function buildShipGpu(key) {
    var cacheKey = key + "@" + glCacheGen;
    if (glCache[cacheKey]) return glCache[cacheKey];
    var m = state.models && state.models[key];
    if (!m || !m.verts || !m.tris) return null;
    var v = m.verts, t = m.tris, z = m.zones || [];
    var vc = Math.floor(v.length / 3);
    var tc = Math.floor(t.length / 3);
    var pos = new Float32Array(tc * 9);
    var norm = new Float32Array(tc * 9);
    var zone = new Float32Array(tc * 3);
    var fn = new Float32Array(tc * 3);
    var fAreaN = new Float32Array(tc * 3);
    var useAutoSmooth = (vc > 0 && tc >= 120);
    var vHead = useAutoSmooth ? new Int32Array(vc) : null;
    var cNext = useAutoSmooth ? new Int32Array(tc * 3) : null;
    var cFace = useAutoSmooth ? new Int32Array(tc * 3) : null;
    if (vHead) vHead.fill(-1);

    for (var fi = 0; fi < tc; fi += 1) {
      var a0 = t[fi * 3], a1 = t[fi * 3 + 1], a2 = t[fi * 3 + 2];
      var e1x = v[a1 * 3] - v[a0 * 3], e1y = v[a1 * 3 + 1] - v[a0 * 3 + 1], e1z = v[a1 * 3 + 2] - v[a0 * 3 + 2];
      var e2x = v[a2 * 3] - v[a0 * 3], e2y = v[a2 * 3 + 1] - v[a0 * 3 + 1], e2z = v[a2 * 3 + 2] - v[a0 * 3 + 2];
      var ax = e1y * e2z - e1z * e2y;
      var ay = e1z * e2x - e1x * e2z;
      var az = e1x * e2y - e1y * e2x;
      fAreaN[fi * 3] = ax; fAreaN[fi * 3 + 1] = ay; fAreaN[fi * 3 + 2] = az;
      var al = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
      fn[fi * 3] = ax / al; fn[fi * 3 + 1] = ay / al; fn[fi * 3 + 2] = az / al;
      if (useAutoSmooth) {
        for (var cp = 0; cp < 3; cp += 1) {
          var ci = fi * 3 + cp;
          var cv = t[ci];
          if (cv < vc) { cFace[ci] = fi; cNext[ci] = vHead[cv]; vHead[cv] = ci; }
        }
      }
    }

    var edgeMap = {};
    var creaseList = [];
    var dense = tc >= 1600;
    var creaseDot = dense ? 0.68 : 0.78;
    var minLenSq = dense ? (0.008 * 0.008) : 0;

    for (var i = 0; i < tc; i += 1) {
      var i0 = t[i * 3], i1 = t[i * 3 + 1], i2 = t[i * 3 + 2];
      var pb = i * 9;
      pos[pb] = v[i0 * 3]; pos[pb + 1] = v[i0 * 3 + 1]; pos[pb + 2] = v[i0 * 3 + 2];
      pos[pb + 3] = v[i1 * 3]; pos[pb + 4] = v[i1 * 3 + 1]; pos[pb + 5] = v[i1 * 3 + 2];
      pos[pb + 6] = v[i2 * 3]; pos[pb + 7] = v[i2 * 3 + 1]; pos[pb + 8] = v[i2 * 3 + 2];
      var fnx = fn[i * 3], fny = fn[i * 3 + 1], fnz = fn[i * 3 + 2];
      if (useAutoSmooth) {
        for (var k = 0; k < 3; k += 1) {
          var vi = k === 0 ? i0 : (k === 1 ? i1 : i2);
          var sx = 0, sy = 0, sz = 0;
          var cur = vi < vc ? vHead[vi] : -1;
          while (cur !== -1) {
            var g = cFace[cur];
            if (fnx * fn[g * 3] + fny * fn[g * 3 + 1] + fnz * fn[g * 3 + 2] >= 0.86) {
              sx += fAreaN[g * 3]; sy += fAreaN[g * 3 + 1]; sz += fAreaN[g * 3 + 2];
            }
            cur = cNext[cur];
          }
          var sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
          if (sl > 1e-7) {
            norm[pb + k * 3] = sx / sl; norm[pb + k * 3 + 1] = sy / sl; norm[pb + k * 3 + 2] = sz / sl;
          } else {
            norm[pb + k * 3] = fnx; norm[pb + k * 3 + 1] = fny; norm[pb + k * 3 + 2] = fnz;
          }
        }
      } else {
        norm[pb] = fnx; norm[pb + 1] = fny; norm[pb + 2] = fnz;
        norm[pb + 3] = fnx; norm[pb + 4] = fny; norm[pb + 5] = fnz;
        norm[pb + 6] = fnx; norm[pb + 7] = fny; norm[pb + 8] = fnz;
      }
      var zv = z.length > i ? z[i] : 0;
      zone[i * 3] = zv; zone[i * 3 + 1] = zv; zone[i * 3 + 2] = zv;

      var pairs = [[i0, i1], [i1, i2], [i2, i0]];
      for (var ep = 0; ep < 3; ep += 1) {
        var ea = pairs[ep][0], eb = pairs[ep][1];
        var ek = ea < eb ? (ea + ":" + eb) : (eb + ":" + ea);
        if (edgeMap[ek] === undefined) {
          edgeMap[ek] = i;
        } else {
          var other = edgeMap[ek];
          if (other >= 0) {
            var d = fnx * fn[other * 3] + fny * fn[other * 3 + 1] + fnz * fn[other * 3 + 2];
            if (d < creaseDot) {
              var dx = v[eb * 3] - v[ea * 3], dy = v[eb * 3 + 1] - v[ea * 3 + 1], dz = v[eb * 3 + 2] - v[ea * 3 + 2];
              if (dx * dx + dy * dy + dz * dz >= minLenSq) {
                creaseList.push(v[ea * 3], v[ea * 3 + 1], v[ea * 3 + 2], v[eb * 3], v[eb * 3 + 1], v[eb * 3 + 2]);
              }
            }
            edgeMap[ek] = -1;
          }
        }
      }
    }

    function mkBuf(arr) {
      var b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      return b;
    }

    var entry = {
      posBuf: mkBuf(pos),
      normBuf: mkBuf(norm),
      zoneBuf: mkBuf(zone),
      vertCount: tc * 3,
      creaseBuf: creaseList.length ? mkBuf(new Float32Array(creaseList)) : null,
      creaseVerts: Math.floor(creaseList.length / 3),
      alphaMul: dense ? 0.76 : 1.0
    };
    glCache[cacheKey] = entry;
    return entry;
  }

  function clearGpuCache() {
    if (!gl) return;
    for (var k in glCache) {
      if (Object.prototype.hasOwnProperty.call(glCache, k)) {
        var e = glCache[k];
        if (e.posBuf) gl.deleteBuffer(e.posBuf);
        if (e.normBuf) gl.deleteBuffer(e.normBuf);
        if (e.zoneBuf) gl.deleteBuffer(e.zoneBuf);
        if (e.creaseBuf) gl.deleteBuffer(e.creaseBuf);
      }
    }
    glCache = {};
    glCacheGen += 1;
  }

  function hexToRgb(hex) {
    var h = hex.replace("#", "");
    return [
      parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255,
      parseInt(h.slice(4, 6), 16) / 255
    ];
  }

  function drawShipGL(key, pos, basis, len, vp, eye, accentHex, alpha, drawCreases) {
    if (!glReady) return;
    var gpu = buildShipGpu(key);
    if (!gpu) return;
    var mat = makeModelMatrix(pos, basis, len);
    var rgb = hexToRgb(accentHex);

    gl.useProgram(glProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(glProg, "uVP"), false, vp);
    gl.uniformMatrix4fv(gl.getUniformLocation(glProg, "uM"), false, mat);
    gl.uniform3f(gl.getUniformLocation(glProg, "uEye"), eye[0], eye[1], eye[2]);
    gl.uniform3f(gl.getUniformLocation(glProg, "uAccent"), rgb[0], rgb[1], rgb[2]);
    gl.uniform1f(gl.getUniformLocation(glProg, "uAlpha"), alpha);

    var aPos = gl.getAttribLocation(glProg, "aPos");
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.posBuf);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);

    var aNorm = gl.getAttribLocation(glProg, "aNorm");
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.normBuf);
    gl.enableVertexAttribArray(aNorm);
    gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);

    var aZone = gl.getAttribLocation(glProg, "aZone");
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.zoneBuf);
    gl.enableVertexAttribArray(aZone);
    gl.vertexAttribPointer(aZone, 1, gl.FLOAT, false, 0, 0);

    gl.drawArrays(gl.TRIANGLES, 0, gpu.vertCount);

    if (drawCreases && gpu.creaseBuf && gpu.creaseVerts > 0) {
      gl.useProgram(glLineProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(glLineProg, "uVP"), false, vp);
      gl.uniformMatrix4fv(gl.getUniformLocation(glLineProg, "uM"), false, mat);
      gl.uniform4f(gl.getUniformLocation(glLineProg, "uColor"), rgb[0], rgb[1], rgb[2], 0.34 * gpu.alphaMul);
      var lPos = gl.getAttribLocation(glLineProg, "aPos");
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.creaseBuf);
      gl.enableVertexAttribArray(lPos);
      gl.vertexAttribPointer(lPos, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.LINES, 0, gpu.creaseVerts);
    }
  }

  /* ------------------------------------------------------------------------
     6. Utilitaires Canvas DPR
     ------------------------------------------------------------------------ */
  function fitCanvas(c) {
    if (!c) return null;
    var r = c.getBoundingClientRect();
    var w = Math.max(10, Math.round(r.width));
    var h = Math.max(10, Math.round(r.height));
    var dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    var pw = Math.round(w * dpr);
    var ph = Math.round(h * dpr);
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
    }
    return { w: w, h: h, dpr: dpr, pw: pw, ph: ph };
  }

  function drawLine3D(ctx, cam, a, b, col, width, dash) {
    var p0 = cam.project(a), p1 = cam.project(b);
    if (!p0 || !p1) return;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = width || 1;
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.stroke();
    ctx.restore();
  }

  function drawShip2DFallback(ctx, cam, pos, basis, len, col) {
    var nose = vAdd(pos, vScale(basis.fwd, len * 0.6));
    var lw = vAdd(vAdd(pos, vScale(basis.fwd, -len * 0.45)), vScale(basis.right, -len * 0.4));
    var rw = vAdd(vAdd(pos, vScale(basis.fwd, -len * 0.45)), vScale(basis.right, len * 0.4));
    var pn = cam.project(nose), pl = cam.project(lw), pr = cam.project(rw);
    if (!pn || !pl || !pr) return;
    ctx.save();
    ctx.fillStyle = col;
    ctx.strokeStyle = "#080B10";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(pn[0], pn[1]);
    ctx.lineTo(pl[0], pl[1]);
    ctx.lineTo(pr[0], pr[1]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawGizmo(ctx, cam, w, h, pal) {
    var gx = w - 42, gy = h - 68, len = 22;
    var axes = [
      { v: [1, 0, 0], l: "E", c: "#EF4444" },
      { v: [0, 1, 0], l: "N", c: "#34D399" },
      { v: [0, 0, 1], l: "U", c: "#56B4E9" }
    ];
    ctx.save();
    ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (var i = 0; i < axes.length; i += 1) {
      var a = axes[i];
      var sx = vDot(a.v, cam.right) * len;
      var sy = -vDot(a.v, cam.up) * len;
      ctx.strokeStyle = a.c;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + sx, gy + sy);
      ctx.stroke();
      ctx.fillStyle = a.c;
      ctx.fillText(a.l, gx + sx * 1.38, gy + sy * 1.38);
    }
    ctx.fillStyle = pal.text;
    ctx.beginPath();
    ctx.arc(gx, gy, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     7. Rendu Bloc 1 : Hero 3D / 2.5D + Video Split + Lab Charts
     ------------------------------------------------------------------------ */
  function renderDogfightStage(ctx, cam, w, h, pal, t, vp) {
    // Grille ENU
    for (var g = -240; g <= 240; g += 60) {
      drawLine3D(ctx, cam, [g, -240, -10], [g, 240, -10], pal.grid, 1);
      drawLine3D(ctx, cam, [-240, g, -10], [240, g, -10], pal.grid, 1);
    }
    var s = sampleDogfight(t);
    var samples = 120;
    // Trajectoire POV
    ctx.save();
    ctx.strokeStyle = pal.pov;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (var i = 0; i <= samples; i += 1) {
      var u = (i / samples) * t;
      var pr = cam.project(s.posPovFn(u));
      if (!pr) continue;
      if (i === 0) ctx.moveTo(pr[0], pr[1]);
      else ctx.lineTo(pr[0], pr[1]);
    }
    ctx.stroke();
    // Trajectoire Cible
    ctx.strokeStyle = pal.target;
    ctx.lineWidth = 2;
    if (state.cb) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    for (var j = 0; j <= samples; j += 1) {
      var u2 = (j / samples) * t;
      var pr2 = cam.project(s.posTgtFn(u2));
      if (!pr2) continue;
      if (j === 0) ctx.moveTo(pr2[0], pr2[1]);
      else ctx.lineTo(pr2[0], pr2[1]);
    }
    ctx.stroke();
    ctx.restore();

    // Cone FOV POV
    var fLen = 105, fHalf = 22;
    var pTip = cam.project(s.povPos);
    var c1 = cam.project(vAdd(vAdd(s.povPos, vScale(s.povBasis.fwd, fLen)), vAdd(vScale(s.povBasis.right, -fHalf), vScale(s.povBasis.up, fHalf * 0.6))));
    var c2 = cam.project(vAdd(vAdd(s.povPos, vScale(s.povBasis.fwd, fLen)), vAdd(vScale(s.povBasis.right, fHalf), vScale(s.povBasis.up, fHalf * 0.6))));
    var c3 = cam.project(vAdd(vAdd(s.povPos, vScale(s.povBasis.fwd, fLen)), vAdd(vScale(s.povBasis.right, fHalf), vScale(s.povBasis.up, -fHalf * 0.6))));
    var c4 = cam.project(vAdd(vAdd(s.povPos, vScale(s.povBasis.fwd, fLen)), vAdd(vScale(s.povBasis.right, -fHalf), vScale(s.povBasis.up, -fHalf * 0.6))));
    if (pTip && c1 && c2 && c3 && c4) {
      ctx.save();
      ctx.fillStyle = pal.fov;
      ctx.strokeStyle = pal.fovStroke;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pTip[0], pTip[1]); ctx.lineTo(c1[0], c1[1]); ctx.lineTo(c2[0], c2[1]); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(pTip[0], pTip[1]); ctx.lineTo(c3[0], c3[1]); ctx.lineTo(c4[0], c4[1]); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(c1[0], c1[1]); ctx.lineTo(c2[0], c2[1]); ctx.lineTo(c3[0], c3[1]); ctx.lineTo(c4[0], c4[1]); ctx.closePath(); ctx.stroke();
      ctx.restore();
    }

    // Vecteur vitesse TVI (montre le decouplage 6DOF!)
    var tviEnd = vAdd(s.povPos, vScale(s.povVel, 58));
    drawLine3D(ctx, cam, s.povPos, tviEnd, pal.accent, 2.2, [4, 3]);
    var pTvi = cam.project(tviEnd);
    if (pTvi) {
      ctx.save();
      ctx.fillStyle = pal.accent;
      ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
      ctx.fillText("TVI " + s.decoupleDeg.toFixed(0) + "°", pTvi[0] + 5, pTvi[1] - 4);
      ctx.restore();
    }

    // Ligne CPA / range
    drawLine3D(ctx, cam, s.povPos, s.tgtPos, s.dist < 65 ? pal.accent : pal.muted, 1.3, [4, 4]);
    // Ghost hover bidirectionnel
    if (state.hoverT !== null) {
      var hs = sampleDogfight(state.hoverT);
      var hp = cam.project(hs.povPos), ht = cam.project(hs.tgtPos);
      if (hp) {
        ctx.save();
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(hp[0], hp[1], 7, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      if (ht) {
        ctx.save();
        ctx.strokeStyle = pal.target;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(ht[0], ht[1], 7, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
    }

    if (glReady) {
      drawShipGL("fighter_light", s.povPos, s.povBasis, 46, vp, cam.eye, pal.pov, 0.98, true);
      drawShipGL("fighter_interceptor", s.tgtPos, s.tgtBasis, 44, vp, cam.eye, pal.target, 0.98, true);
    } else {
      drawShip2DFallback(ctx, cam, s.povPos, s.povBasis, 46, pal.pov);
      drawShip2DFallback(ctx, cam, s.tgtPos, s.tgtBasis, 44, pal.target);
    }

    // HUD chips
    setHudReadout(
      [
        ["RANGE", s.dist.toFixed(0) + " m"],
        ["V_REL", (s.vRel >= 0 ? "+" : "") + s.vRel.toFixed(0) + " m/s"],
        ["G-LOAD", s.gLoad.toFixed(1) + " G"]
      ],
      ["OFF-BORE", s.offBoreP.toFixed(1) + "°"]
    );
  }

  function renderFpsStage(ctx, cam, w, h, pal, t) {
    // Grille Deck 0
    for (var x = -9; x <= 9; x += 3) drawLine3D(ctx, cam, [x, -6, 0], [x, 6, 0], pal.grid, 1);
    for (var y = -6; y <= 6; y += 3) drawLine3D(ctx, cam, [-9, y, 0], [9, y, 0], pal.grid, 1);

    // Mezzanine Deck 1 semi-transparente
    var mz = [cam.project([2.5, -5.8, 3.5]), cam.project([8.8, -5.8, 3.5]), cam.project([8.8, 5.8, 3.5]), cam.project([2.5, 5.8, 3.5])];
    if (mz[0] && mz[1] && mz[2] && mz[3]) {
      ctx.save();
      ctx.fillStyle = "rgba(148,163,184,0.10)";
      ctx.strokeStyle = "rgba(245,158,11,0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(mz[0][0], mz[0][1]); ctx.lineTo(mz[1][0], mz[1][1]); ctx.lineTo(mz[2][0], mz[2][1]); ctx.lineTo(mz[3][0], mz[3][1]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Murs types solid / window / railing
    for (var wi = 0; wi < FPS_MAP.walls.length; wi += 1) {
      var wl = FPS_MAP.walls[wi];
      var col = wl.kind === "window" ? pal.window : (wl.kind === "railing" ? pal.railing : pal.hullDim);
      var dash = wl.kind === "window" ? [5, 3] : (wl.kind === "railing" ? [2, 3] : null);
      drawLine3D(ctx, cam, [wl.a[0], wl.a[1], wl.z], [wl.b[0], wl.b[1], wl.z], col, wl.kind === "solid" ? 2.2 : 1.8, dash);
      drawLine3D(ctx, cam, [wl.a[0], wl.a[1], wl.z + wl.h], [wl.b[0], wl.b[1], wl.z + wl.h], col, 1.3, dash);
      drawLine3D(ctx, cam, [wl.a[0], wl.a[1], wl.z], [wl.a[0], wl.a[1], wl.z + wl.h], col, 1.1, dash);
      drawLine3D(ctx, cam, [wl.b[0], wl.b[1], wl.z], [wl.b[0], wl.b[1], wl.z + wl.h], col, 1.1, dash);
    }

    // Couverts low/high
    for (var ci = 0; ci < FPS_MAP.covers.length; ci += 1) {
      var cv = FPS_MAP.covers[ci];
      var hw = cv.w * 0.5, hd = cv.d * 0.5, z0 = cv.z, z1 = cv.z + cv.h;
      var corners = [
        [cv.x - hw, cv.y - hd, z0], [cv.x + hw, cv.y - hd, z0],
        [cv.x + hw, cv.y + hd, z0], [cv.x - hw, cv.y + hd, z0],
        [cv.x - hw, cv.y - hd, z1], [cv.x + hw, cv.y - hd, z1],
        [cv.x + hw, cv.y + hd, z1], [cv.x - hw, cv.y + hd, z1]
      ];
      var ccol = cv.kind === "high" ? pal.hull : pal.muted;
      for (var ce = 0; ce < 4; ce += 1) {
        drawLine3D(ctx, cam, corners[ce], corners[(ce + 1) % 4], ccol, 1.2);
        drawLine3D(ctx, cam, corners[ce + 4], corners[((ce + 1) % 4) + 4], ccol, 1.2);
        drawLine3D(ctx, cam, corners[ce], corners[ce + 4], ccol, 1.0);
      }
    }

    var s = sampleFps(t);
    function drawPolyPath(pts, col, dashed) {
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      if (dashed) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (var i = 0; i < pts.length; i += 1) {
        var pr = cam.project([pts[i][0], pts[i][1], pts[i][2] + 0.15]);
        if (!pr) continue;
        if (i === 0) ctx.moveTo(pr[0], pr[1]);
        else ctx.lineTo(pr[0], pr[1]);
      }
      ctx.stroke();
      ctx.restore();
    }

    drawPolyPath(s.leadWay, pal.pov, false);
    if (state.squadOn) {
      drawPolyPath(s.breachWay, pal.accent, true);
      drawPolyPath(s.owWay, pal.ally, true);
    }

    // Cone FOV Lead (bloque par mur solid, traverse window/railing)
    var coneLen = s.exposed ? 7.6 : 6.0;
    var pLead = cam.project([s.lead[0], s.lead[1], s.lead[2] + 1.0]);
    var fl = cam.project([s.lead[0] + Math.cos(s.leadYaw - 0.42) * coneLen, s.lead[1] + Math.sin(s.leadYaw - 0.42) * coneLen, s.lead[2] + 1.0]);
    var fr = cam.project([s.lead[0] + Math.cos(s.leadYaw + 0.42) * coneLen, s.lead[1] + Math.sin(s.leadYaw + 0.42) * coneLen, s.lead[2] + 1.0]);
    if (pLead && fl && fr) {
      ctx.save();
      ctx.fillStyle = s.exposed ? pal.targetSoft : pal.fov;
      ctx.strokeStyle = s.exposed ? pal.target : pal.fovStroke;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(pLead[0], pLead[1]); ctx.lineTo(fl[0], fl[1]); ctx.lineTo(fr[0], fr[1]); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    // Operateurs
    function drawDot(pt, r, col, lbl) {
      var pr = cam.project([pt[0], pt[1], pt[2] + 1.0]);
      if (!pr) return;
      ctx.save();
      ctx.fillStyle = col;
      ctx.strokeStyle = "#080B10";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(pr[0], pr[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
      ctx.fillStyle = col;
      ctx.fillText(lbl, pr[0] + r + 3, pr[1] + 3);
      ctx.restore();
    }

    drawDot(s.lead, 5.5, pal.pov, "POV");
    drawDot(s.opp, 5.0, pal.target, "OPP");
    if (state.squadOn) {
      drawDot(s.breach, 4.8, pal.accent, "BRCH");
      drawDot(s.overwatch, 4.8, pal.ally, "OVW");
    }

    // Annotations V2 ancrees avec passe anti-collision verticale screen-space
    if (state.exp !== "watch" || state.squadOn) {
      var placedAnns = [];
      ctx.save();
      ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
      for (var ai = 0; ai < FPS_MAP.annotations.length; ai += 1) {
        var an = FPS_MAP.annotations[ai];
        var ap = cam.project([an.x, an.y, an.z]);
        if (!ap) continue;
        var ac = an.col === "crit" ? pal.crit : (an.col === "ally" ? pal.ally : pal.pov);
        var label = txt(an.fr, an.en);
        var tw = ctx.measureText(label).width;
        var bx = clamp(ap[0], tw * 0.5 + 10, w - tw * 0.5 - 10);
        var by = clamp(ap[1], 24, h - 28);
        placedAnns.push({ ax: ap[0], ay: ap[1], x: bx, y: by, tw: tw, ac: ac, label: label });
      }
      placedAnns.sort(function (a, b) { return a.y - b.y; });
      for (var pi = 1; pi < placedAnns.length; pi += 1) {
        var prev = placedAnns[pi - 1];
        var cur = placedAnns[pi];
        var horizOverlap = Math.abs(cur.x - prev.x) < ((cur.tw + prev.tw) * 0.5 + 14);
        if (horizOverlap && cur.y - prev.y < 23) {
          cur.y = prev.y + 23;
        }
      }
      for (var qi = placedAnns.length - 1; qi >= 0; qi -= 1) {
        if (placedAnns[qi].y > h - 24) {
          placedAnns[qi].y = h - 24;
          if (qi > 0 && Math.abs(placedAnns[qi].x - placedAnns[qi - 1].x) < ((placedAnns[qi].tw + placedAnns[qi - 1].tw) * 0.5 + 14)) {
            placedAnns[qi - 1].y = Math.min(placedAnns[qi - 1].y, placedAnns[qi].y - 23);
          }
        }
        placedAnns[qi].y = clamp(placedAnns[qi].y, 18, h - 22);
      }
      for (var ri = 0; ri < placedAnns.length; ri += 1) {
        var item = placedAnns[ri];
        if (Math.abs(item.y - item.ay) > 6 || Math.abs(item.x - item.ax) > 6) {
          ctx.strokeStyle = item.ac;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(item.ax, item.ay);
          ctx.lineTo(item.x, item.y);
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(8,11,16,0.88)";
        ctx.strokeStyle = item.ac;
        ctx.lineWidth = 1;
        ctx.fillRect(item.x - item.tw * 0.5 - 5, item.y - 10, item.tw + 10, 18);
        ctx.strokeRect(item.x - item.tw * 0.5 - 5, item.y - 10, item.tw + 10, 18);
        ctx.fillStyle = item.ac;
        ctx.textAlign = "center";
        ctx.fillText(item.label, item.x, item.y + 3);
      }
      ctx.restore();
    }

    setHudReadout(
      [
        ["SPD", s.speed.toFixed(1) + " m/s"],
        ["ΔZ", "+" + s.deltaZ.toFixed(1) + " m"],
        ["MODE", state.squadOn ? "MULTI-POV (3)" : "SOLO"]
      ],
      [s.exposed ? "EXPOSED" : "EFFORT", s.exposed ? "WINDOW" : Math.round(s.effort) + "%"]
    );
  }

  function renderRaceStage(ctx, cam, w, h, pal, t, vp) {
    for (var g = -180; g <= 180; g += 60) {
      drawLine3D(ctx, cam, [g, -120, -10], [g, 120, -10], pal.grid, 1);
      drawLine3D(ctx, cam, [-180, g * 0.66, -10], [180, g * 0.66, -10], pal.grid, 1);
    }
    var s = sampleRace(t);
    // Trace circuit 3D
    ctx.save();
    ctx.strokeStyle = "rgba(148,163,184,0.38)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (var i = 0; i <= 96; i += 1) {
      var pr = cam.project(s.trackPosFn((i / 96) * 20, false));
      if (!pr) continue;
      if (i === 0) ctx.moveTo(pr[0], pr[1]);
      else ctx.lineTo(pr[0], pr[1]);
    }
    ctx.closePath();
    ctx.stroke();

    // Trace réelle (avec CUT S2)
    ctx.strokeStyle = pal.pov;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (var j = 0; j <= 96; j += 1) {
      var u = (j / 96) * t;
      var pr2 = cam.project(s.trackPosFn(u, true));
      if (!pr2) continue;
      if (j === 0) ctx.moveTo(pr2[0], pr2[1]);
      else ctx.lineTo(pr2[0], pr2[1]);
    }
    ctx.stroke();
    ctx.restore();

    // Portes Start / S1 / S2 / Finish
    var gates = [
      { u: 0.0, l: "START", c: pal.ok },
      { u: 5.8, l: "S1", c: pal.accent },
      { u: 11.6, l: "S2 CUT×1", c: pal.crit },
      { u: 17.5, l: "FIN", c: pal.accent }
    ];
    for (var gi = 0; gi < gates.length; gi += 1) {
      var gt = gates[gi];
      var gp = s.trackPosFn(gt.u, false);
      var gn = vNorm(vSub(s.trackPosFn(gt.u + 0.1, false), gp));
      var gr = vNorm(vCross(gn, [0, 0, 1]));
      var gu = vCross(gr, gn);
      ctx.save();
      ctx.strokeStyle = gt.c;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (var k = 0; k <= 16; k += 1) {
        var ang = (k / 16) * Math.PI * 2;
        var pt = vAdd(gp, vAdd(vScale(gr, Math.cos(ang) * 16), vScale(gu, Math.sin(ang) * 16)));
        var p2 = cam.project(pt);
        if (!p2) continue;
        if (k === 0) ctx.moveTo(p2[0], p2[1]);
        else ctx.lineTo(p2[0], p2[1]);
      }
      ctx.stroke();
      var lblP = cam.project(vAdd(gp, [0, 0, 22]));
      if (lblP) {
        ctx.fillStyle = gt.c;
        ctx.font = "700 10.5px 'IBM Plex Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillText(gt.l, lblP[0], lblP[1]);
      }
      ctx.restore();
    }

    if (glReady) {
      drawShipGL("snub_racer", s.ghostPos, s.ghostBasis, 28, vp, cam.eye, pal.ghost, 0.36, false);
      drawShipGL("snub_racer", s.pos, s.basis, 30, vp, cam.eye, pal.pov, 0.96, true);
    } else {
      drawShip2DFallback(ctx, cam, s.ghostPos, s.ghostBasis, 28, pal.ghost);
      drawShip2DFallback(ctx, cam, s.pos, s.basis, 30, pal.pov);
    }

    setHudReadout(
      [
        ["LAP", "02 / 03"],
        ["SPD", s.speed.toFixed(0) + " m/s"],
        ["LAT-G", s.latG.toFixed(1) + " G"]
      ],
      ["Δt", (s.delta >= 0 ? "+" : "") + s.delta.toFixed(2) + " s"]
    );
  }

  function renderInteriorStage(ctx, cam, w, h, pal, t, vp) {
    var s = sampleInterior(t);
    var decks = [
      { idx: 0, z: -8, w: 68, d: 24, name: "D1 CARGO" },
      { idx: 1, z: 2, w: 58, d: 21, name: txt("D2 ARMURERIE", "D2 ARMORY") },
      { idx: 2, z: 12, w: 34, d: 14, name: txt("D3 PASSERELLE", "D3 BRIDGE") }
    ];

    if (glReady) {
      var corvBasis = buildBasis([1, 0, 0], 0, [0, 0, 1]);
      drawShipGL("capital_corvette", [0, 0, 2], corvBasis, 148, vp, cam.eye, pal.accent, 0.24, true);
    }

    for (var di = 0; di < decks.length; di += 1) {
      var dk = decks[di];
      var active = state.deckSlice === "all" || String(dk.idx) === String(state.deckSlice);
      if (!active) continue;
      var hw = dk.w * 0.5, hd = dk.d * 0.5;
      var p0 = cam.project([-hw, -hd, dk.z]), p1 = cam.project([hw, -hd, dk.z]);
      var p2 = cam.project([hw, hd, dk.z]), p3 = cam.project([-hw, hd, dk.z]);
      if (p0 && p1 && p2 && p3) {
        ctx.save();
        var col = di === 1 && s.pressure < 96 ? pal.accent : pal.pov;
        ctx.fillStyle = di === s.activeDeck ? "rgba(245,158,11,0.12)" : "rgba(62,200,214,0.08)";
        ctx.strokeStyle = col;
        ctx.lineWidth = di === s.activeDeck ? 1.8 : 1.1;
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
        ctx.fillText(dk.name, p3[0] + 4, p3[1] - 4);
        ctx.restore();
      }
      for (var ci = 0; ci < s.crew.length; ci += 1) {
        var cr = s.crew[ci];
        if (cr.deck !== dk.idx) continue;
        var cp = cam.project([cr.x, cr.y, dk.z + 1.2]);
        if (!cp) continue;
        var cc = cr.col === "ally" ? pal.ally : (cr.col === "accent" ? pal.accent : pal.pov);
        ctx.save();
        ctx.fillStyle = cc;
        ctx.beginPath(); ctx.arc(cp[0], cp[1], 5, 0, Math.PI * 2); ctx.fill();
        ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
        ctx.fillText(cr.id, cp[0] + 7, cp[1] + 3);
        ctx.restore();
      }
    }

    setHudReadout(
      [
        ["DECK", state.deckSlice === "all" ? txt("TOUS (3)", "ALL (3)") : ("D" + (Number(state.deckSlice) + 1))],
        ["CREW", "3 / 4"],
        ["BAY", s.pressure.toFixed(1) + " kPa"]
      ],
      ["SHLD", Math.round(s.shields) + "%"]
    );
  }

  function renderVideoSplit(pal, t) {
    if (!videoCanvas || !state.videoOn) return;
    var sz = fitCanvas(videoCanvas);
    if (!sz) return;
    var ctx = videoCanvas.getContext("2d");
    ctx.setTransform(sz.dpr, 0, 0, sz.dpr, 0, 0);
    var w = sz.w, h = sz.h;

    ctx.fillStyle = "#06090F";
    ctx.fillRect(0, 0, w, h);

    // Horizon cockpit subtle grid
    ctx.strokeStyle = "rgba(148,163,184,0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, h * 0.5); ctx.lineTo(w, h * 0.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w * 0.5, 0); ctx.lineTo(w * 0.5, h); ctx.stroke();

    // Crosshair
    var cx = w * 0.5, cy = h * 0.5;
    ctx.strokeStyle = pal.pov;
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 26, cy); ctx.lineTo(cx - 10, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 10, cy); ctx.lineTo(cx + 26, cy); ctx.stroke();

    if (state.mode === "dogfight") {
      var s = sampleDogfight(t);
      var rel = vSub(s.tgtPos, s.povPos);
      var lx = vDot(rel, s.povBasis.right);
      var ly = vDot(rel, s.povBasis.up);
      var lz = Math.max(20, vDot(rel, s.povBasis.fwd));
      var px = clamp(cx + (lx / lz) * w * 0.9, 24, w - 24);
      var py = clamp(cy - (ly / lz) * w * 0.9, 24, h - 24);
      // Cible + PIP
      ctx.strokeStyle = pal.target;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(px - 10, py - 10, 20, 20);
      var pipX = clamp(px + Math.sin(t * 1.4) * 18, 22, w - 22);
      var pipY = clamp(py - Math.cos(t * 1.2) * 10, 22, h - 22);
      ctx.strokeStyle = pal.accent;
      ctx.beginPath(); ctx.arc(pipX, pipY, 7, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([3, 2]);
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(pipX, pipY); ctx.stroke();
      ctx.setLineDash([]);
      // 4Q shield tiny ring bottom left
      var rx = 28, ry = h - 26;
      for (var q = 0; q < 4; q += 1) {
        var val = s.shield4Q[q] / 100;
        ctx.strokeStyle = val < 0.3 ? pal.crit : pal.pov;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(rx, ry, 14, q * Math.PI * 0.5 - Math.PI * 0.72, q * Math.PI * 0.5 - Math.PI * 0.28);
        ctx.stroke();
      }
      ctx.fillStyle = pal.text;
      ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
      ctx.fillText("OBS POV · " + s.gLoad.toFixed(1) + " G", 10, 16);
      ctx.fillStyle = pal.accent;
      ctx.textAlign = "right";
      ctx.fillText("V_REL " + (s.vRel >= 0 ? "+" : "") + s.vRel.toFixed(0) + " m/s", w - 10, 16);
      ctx.textAlign = "left";
    } else if (state.mode === "fps") {
      var sf = sampleFps(t);
      var vx0 = w * 0.22, vy0 = h * 0.2, vw0 = w * 0.56, vh0 = h * 0.55;
      // Lignes de perspective couloir
      ctx.strokeStyle = "rgba(148,163,184,0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(vx0, vy0);
      ctx.moveTo(w, 0); ctx.lineTo(vx0 + vw0, vy0);
      ctx.moveTo(0, h); ctx.lineTo(vx0, vy0 + vh0);
      ctx.moveTo(w, h); ctx.lineTo(vx0 + vw0, vy0 + vh0);
      ctx.stroke();
      ctx.strokeStyle = sf.exposed ? pal.crit : pal.window;
      ctx.lineWidth = 2;
      ctx.strokeRect(vx0, vy0, vw0, vh0);
      ctx.fillStyle = sf.exposed ? pal.targetSoft : "rgba(56,189,248,0.08)";
      ctx.fillRect(vx0, vy0, vw0, vh0);
      // Barre effort dore #FBBF24 (sans texte STAM)
      ctx.fillStyle = "#FBBF24";
      ctx.fillRect(14, h - 28, (w - 28) * clamp(sf.effort / 100, 0, 1), 6);
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 1;
      ctx.strokeRect(14, h - 28, w - 28, 6);
      ctx.fillStyle = pal.text;
      ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
      ctx.fillText("OBS 60fps · " + sf.speed.toFixed(1) + " m/s", 10, 16);
      if (sf.exposed) {
        ctx.fillStyle = pal.crit;
        ctx.textAlign = "center";
        ctx.fillText("EXPOSED WINDOW", cx, cy - 26);
        ctx.textAlign = "left";
      }
    } else if (state.mode === "race") {
      var sr = sampleRace(t);
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(cx, cy, 48, 30, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = pal.text;
      ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
      ctx.fillText("OBS RACE · " + sr.speed.toFixed(0) + " m/s", 10, 16);
      if (sr.cutActive) {
        ctx.fillStyle = pal.crit;
        ctx.textAlign = "center";
        ctx.fillText("GATE CUT×1", cx, cy + 4);
        ctx.textAlign = "left";
      }
    } else {
      ctx.fillStyle = pal.text;
      ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
      ctx.fillText("OBS CREW CAM · DECK SYNC", 10, 16);
    }
    ctx.fillStyle = pal.muted;
    ctx.font = "500 10.5px 'IBM Plex Mono', monospace";
    ctx.textAlign = "right";
    ctx.fillText("LOCAL · 0 UPLOAD", w - 10, h - 9);
    ctx.textAlign = "left";
  }

  var hudTL = document.getElementById("sc-hud-tl");
  var hudTR = document.getElementById("sc-hud-tr");
  function setHudReadout(leftPairs, rightPair) {
    if (hudTL) {
      while (hudTL.firstChild) hudTL.removeChild(hudTL.firstChild);
      for (var i = 0; i < leftPairs.length; i += 1) {
        var sp = document.createElement("span");
        sp.textContent = leftPairs[i][0] + " ";
        var st = document.createElement("strong");
        st.textContent = leftPairs[i][1];
        sp.appendChild(st);
        hudTL.appendChild(sp);
      }
    }
    if (hudTR && rightPair) {
      while (hudTR.firstChild) hudTR.removeChild(hudTR.firstChild);
      var spR = document.createElement("span");
      spR.textContent = rightPair[0];
      var stR = document.createElement("strong");
      stR.textContent = rightPair[1];
      hudTR.appendChild(spR);
      hudTR.appendChild(stR);
    }
  }

  /* ------------------------------------------------------------------------
     8. Mode Lab : graphiques synchronises + scrub-hover bidirectionnel
     ------------------------------------------------------------------------ */
  function renderLabCharts(pal) {
    if (!labCanvas || state.exp !== "lab") return;
    var sz = fitCanvas(labCanvas);
    if (!sz) return;
    var ctx = labCanvas.getContext("2d");
    ctx.setTransform(sz.dpr, 0, 0, sz.dpr, 0, 0);
    var w = sz.w, h = sz.h;
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);

    var meta = SCENE_META[state.mode];
    var dur = meta.dur;
    var tracks = [];
    var n = 64;
    if (state.mode === "dogfight") {
      tracks = [
        { label: "Off-bore ° (POV)", col: pal.pov, min: 0, max: 50, fn: function (u) { return sampleDogfight(u).offBoreP; } },
        { label: txt("Facteur G (G)", "G-Load (G)"), col: pal.accent, min: 0, max: 11, fn: function (u) { return sampleDogfight(u).gLoad; } },
        { label: txt("Bouclier Av (%)", "Shield F (%)"), col: pal.target, min: 0, max: 100, fn: function (u) { return sampleDogfight(u).shield4Q[0]; } }
      ];
    } else if (state.mode === "fps") {
      tracks = [
        { label: txt("Vitesse (m/s)", "Speed (m/s)"), col: pal.pov, min: 0, max: 8, fn: function (u) { return sampleFps(u).speed; } },
        { label: txt("Effort ⚡ (%)", "Effort ⚡ (%)"), col: "#FBBF24", min: 0, max: 100, fn: function (u) { return sampleFps(u).effort; } },
        { label: "ΔZ (m)", col: pal.ally, min: 0, max: 4.5, fn: function (u) { return sampleFps(u).deltaZ; } }
      ];
    } else if (state.mode === "race") {
      tracks = [
        { label: txt("Vitesse (m/s)", "Speed (m/s)"), col: pal.pov, min: 300, max: 660, fn: function (u) { return sampleRace(u).speed; } },
        { label: "Lat-G (G)", col: pal.accent, min: 0, max: 13, fn: function (u) { return sampleRace(u).latG; } },
        { label: "Delta Δt (s)", col: pal.ok, min: -0.5, max: 0.2, fn: function (u) { return sampleRace(u).delta; } }
      ];
    } else {
      tracks = [
        { label: txt("Pression (kPa)", "Pressure (kPa)"), col: pal.accent, min: 92, max: 102, fn: function (u) { return sampleInterior(u).pressure; } },
        { label: txt("Boucliers (%)", "Shields (%)"), col: pal.pov, min: 75, max: 100, fn: function (u) { return sampleInterior(u).shields; } }
      ];
    }

    var abX0 = (meta.ab[0] / dur) * w;
    var abX1 = (meta.ab[1] / dur) * w;
    ctx.fillStyle = "rgba(245,158,11,0.11)";
    ctx.fillRect(abX0, 0, abX1 - abX0, h);
    ctx.fillStyle = pal.accent;
    ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
    ctx.fillText("[A]", abX0 + 3, 12);
    ctx.textAlign = "right";
    ctx.fillText("[B]", abX1 - 3, 12);
    ctx.textAlign = "left";

    var laneH = h / tracks.length;
    for (var ti = 0; ti < tracks.length; ti += 1) {
      var trk = tracks[ti];
      var top = ti * laneH + 4;
      var bot = (ti + 1) * laneH - 5;
      if (ti > 0) {
        ctx.strokeStyle = "rgba(148,163,184,0.14)";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, ti * laneH); ctx.lineTo(w, ti * laneH); ctx.stroke();
      }
      ctx.strokeStyle = trk.col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (var i = 0; i <= n; i += 1) {
        var u = (i / n) * dur;
        var val = trk.fn(u);
        var yn = clamp((val - trk.min) / (trk.max - trk.min), 0, 1);
        var px = (i / n) * w;
        var py = bot - yn * (bot - top - 12);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      var curVal = trk.fn(state.hoverT !== null ? state.hoverT : state.t);
      ctx.fillStyle = pal.muted;
      ctx.font = "500 10.5px 'IBM Plex Mono', monospace";
      ctx.fillText(trk.label, 6, top + 10);
      ctx.fillStyle = trk.col;
      ctx.textAlign = "right";
      ctx.fillText(curVal.toFixed(1), w - 6, top + 10);
      ctx.textAlign = "left";
    }

    // Playhead
    var pxCur = (state.t / dur) * w;
    ctx.strokeStyle = pal.text;
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(pxCur, 0); ctx.lineTo(pxCur, h); ctx.stroke();

    // Hover ghost
    if (state.hoverT !== null) {
      var pxH = (state.hoverT / dur) * w;
      ctx.strokeStyle = pal.accent;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(pxH, 0); ctx.lineTo(pxH, h); ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function renderRibbonAndLabMeta() {
    var ribbon = document.getElementById("sc-phase-ribbon");
    var evList = document.getElementById("sc-event-list");
    var abBox = document.getElementById("sc-ab-summary");
    var meta = SCENE_META[state.mode];

    if (ribbon) {
      var pal = getPalette();
      while (ribbon.firstChild) ribbon.removeChild(ribbon.firstChild);
      for (var i = 0; i < meta.phases.length; i += 1) {
        var ph = meta.phases[i];
        var seg = document.createElement("button");
        seg.type = "button";
        seg.className = "sc-ribbon-seg sc-ribbon-seg--" + ph.col;
        seg.textContent = txt(ph.fr, ph.en);
        seg.setAttribute("data-s", String(ph.s));
        seg.setAttribute("data-e", String(ph.e));
        seg.setAttribute("data-jump-t", String(ph.s + 0.4));
        seg.addEventListener("click", function () {
          state.t = parseFloat(this.getAttribute("data-jump-t")) || 0;
          renderHeroFrame();
        });
        ribbon.appendChild(seg);
      }
      void pal;
    }

    if (evList) {
      while (evList.firstChild) evList.removeChild(evList.firstChild);
      for (var j = 0; j < meta.events.length; j += 1) {
        var ev = meta.events[j];
        var row = document.createElement("button");
        row.type = "button";
        row.className = "sc-ev-row sc-ev-row--" + ev.kind;
        row.setAttribute("data-jump-t", String(ev.t));
        var ts = document.createElement("span");
        ts.className = "font-mono sc-ev-ts";
        ts.textContent = ev.t.toFixed(1) + "s";
        var cd = document.createElement("span");
        cd.className = "font-mono sc-ev-code";
        cd.textContent = ev.code;
        var lb = document.createElement("span");
        lb.className = "sc-ev-label";
        lb.textContent = txt(ev.fr, ev.en);
        row.appendChild(ts); row.appendChild(cd); row.appendChild(lb);
        row.addEventListener("click", function () {
          state.t = parseFloat(this.getAttribute("data-jump-t")) || 0;
          renderHeroFrame();
        });
        evList.appendChild(row);
      }
    }

    if (abBox) {
      var summary = "";
      if (state.mode === "dogfight") {
        summary = txt("Intervalle [A–B] 17.0–20.8 s · ToT < 3° : 3.2 s · CPA 25 m · G max 8.6 G", "Interval [A–B] 17.0–20.8 s · ToT < 3°: 3.2 s · CPA 25 m · Max G 8.6 G");
      } else if (state.mode === "fps") {
        summary = txt("Intervalle [A–B] 10.4–14.8 s · Trade Δt : 1.4 s · ΔZ +3.5 m · 0 octet gRPC", "Interval [A–B] 10.4–14.8 s · Trade Δt: 1.4 s · ΔZ +3.5 m · 0 gRPC bytes");
      } else if (state.mode === "race") {
        summary = txt("Intervalle [A–B] 9.0–13.8 s · S2 : CUT×1 · Delta -0.41 s · Lat-G max 11.3 G", "Interval [A–B] 9.0–13.8 s · S2: CUT×1 · Delta -0.41 s · Max Lat-G 11.3 G");
      } else {
        summary = txt("Intervalle [A–B] 7.5–13.0 s · Baie : 94.8 kPa · Pont actif : D2 Armurerie", "Interval [A–B] 7.5–13.0 s · Bay: 94.8 kPa · Active deck: D2 Armory");
      }
      abBox.textContent = summary;
    }
  }

  function updateActivePhaseRibbon() {
    var segs = document.querySelectorAll("#sc-phase-ribbon .sc-ribbon-seg");
    if (!segs.length) return;
    for (var i = 0; i < segs.length; i += 1) {
      var s = parseFloat(segs[i].getAttribute("data-s")) || 0;
      var e = parseFloat(segs[i].getAttribute("data-e")) || 0;
      var active = (state.t >= s && state.t < e) || (i === segs.length - 1 && state.t >= s);
      segs[i].classList.toggle("is-current", active);
    }
  }

  function renderHeroFrame() {
    if (!c2dCanvas) return;
    var sz = fitCanvas(c2dCanvas);
    if (!sz) return;
    var pal = getPalette();
    var cam = getCamera(sz.w, sz.h, state.mode);
    var vp = cam.viewProjMatrix();

    if (glReady && glCanvas) {
      var gsz = fitCanvas(glCanvas);
      if (gsz) {
        gl.viewport(0, 0, gsz.pw, gsz.ph);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      }
    }

    var ctx = c2dCanvas.getContext("2d");
    ctx.setTransform(sz.dpr, 0, 0, sz.dpr, 0, 0);
    ctx.clearRect(0, 0, sz.w, sz.h);

    if (state.mode === "dogfight") renderDogfightStage(ctx, cam, sz.w, sz.h, pal, state.t, vp);
    else if (state.mode === "fps") renderFpsStage(ctx, cam, sz.w, sz.h, pal, state.t);
    else if (state.mode === "race") renderRaceStage(ctx, cam, sz.w, sz.h, pal, state.t, vp);
    else renderInteriorStage(ctx, cam, sz.w, sz.h, pal, state.t, vp);

    drawGizmo(ctx, cam, sz.w, sz.h, pal);
    renderVideoSplit(pal, state.t);
    renderLabCharts(pal);
    updateActivePhaseRibbon();

    var scrub = document.getElementById("sc-scrub");
    var clock = document.getElementById("sc-clock");
    var dur = SCENE_META[state.mode].dur;
    if (scrub) {
      scrub.max = String(dur);
      scrub.value = String(state.t.toFixed(1));
    }
    if (clock) clock.textContent = state.t.toFixed(1) + "s / " + dur.toFixed(0) + "s";
  }

  /* ------------------------------------------------------------------------
     9. Telestrator V1 Live Chalk
     ------------------------------------------------------------------------ */
  var chalkStrokes = [];
  var chalkActive = null;

  function renderChalk() {
    if (!chalkCanvas) return;
    var sz = fitCanvas(chalkCanvas);
    if (!sz) return;
    var ctx = chalkCanvas.getContext("2d");
    ctx.setTransform(sz.dpr, 0, 0, sz.dpr, 0, 0);
    ctx.clearRect(0, 0, sz.w, sz.h);
    var pal = getPalette();
    ctx.strokeStyle = pal.chalk;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (var i = 0; i < chalkStrokes.length; i += 1) {
      var pts = chalkStrokes[i];
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0][0] * sz.w, pts[0][1] * sz.h);
      for (var j = 1; j < pts.length; j += 1) ctx.lineTo(pts[j][0] * sz.w, pts[j][1] * sz.h);
      ctx.stroke();
    }
  }

  function clearChalk(withToast) {
    if (!chalkStrokes.length) return;
    chalkStrokes = [];
    renderChalk();
    if (withToast) showStageToast(txt("Craie effacée (rotation caméra 3D)", "Chalk cleared (3D camera rotated)"));
  }

  /* ------------------------------------------------------------------------
     10. Bloc 2 : SoloHud V3 & Diagnostic Perf local (1:1 C#)
     ------------------------------------------------------------------------ */
  var cockpitCanvas = document.getElementById("sc-cockpit-canvas");

  function drawChamferRect(ctx, x, y, w, h, c) {
    ctx.beginPath();
    ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c); ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c); ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  function renderCockpit() {
    if (!cockpitCanvas) return;
    var sz = fitCanvas(cockpitCanvas);
    if (!sz) return;
    var ctx = cockpitCanvas.getContext("2d");
    ctx.setTransform(sz.dpr, 0, 0, sz.dpr, 0, 0);
    var w = sz.w, h = sz.h;
    var pal = getPalette();
    var c = state.cockpit;
    var tt = c.t;

    // Fond spatial simule propre (0 image de jeu)
    var grad = ctx.createRadialGradient(w * 0.52, h * 0.48, 20, w * 0.5, h * 0.5, w * 0.72);
    grad.addColorStop(0, "#141D2E");
    grad.addColorStop(0.55, "#0B1018");
    grad.addColorStop(1, "#05070B");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Horizon / etoiles discretes
    ctx.fillStyle = "rgba(226,232,240,0.45)";
    for (var si = 0; si < 32; si += 1) {
      var sx = ((si * 173 + 29) % w);
      var sy = ((si * 97 + 41) % h);
      ctx.fillRect(sx, sy, (si % 3 === 0) ? 2 : 1, (si % 3 === 0) ? 2 : 1);
    }

    // Repere avionique central subtil (verriere, pitch ladder, boresight, cible lointaine)
    var acx = w * 0.52;
    var acy = h * 0.44;
    ctx.save();
    // Montants verriere discrets
    ctx.strokeStyle = "rgba(148,163,184,0.12)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(w * 0.16, h); ctx.lineTo(w * 0.28, h * 0.08);
    ctx.moveTo(w * 0.88, h); ctx.lineTo(w * 0.76, h * 0.08);
    ctx.stroke();
    // Echelle de tangage (-10 / 0 / +10)
    var driftY = Math.sin(tt * 0.65) * 6;
    ctx.strokeStyle = "rgba(148,163,184,0.16)";
    ctx.fillStyle = "rgba(148,163,184,0.22)";
    ctx.font = "500 10.5px 'IBM Plex Mono', monospace";
    ctx.lineWidth = 1;
    var ladders = [
      { dy: -36, lbl: "+10" },
      { dy: 0, lbl: "0" },
      { dy: 36, lbl: "-10" }
    ];
    for (var li = 0; li < ladders.length; li += 1) {
      var ly0 = acy + ladders[li].dy + driftY;
      var lGap = ladders[li].dy === 0 ? 44 : 28;
      var lSpan = ladders[li].dy === 0 ? 96 : 62;
      ctx.beginPath();
      ctx.moveTo(acx - lSpan, ly0); ctx.lineTo(acx - lGap, ly0);
      ctx.moveTo(acx + lGap, ly0); ctx.lineTo(acx + lSpan, ly0);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.fillText(ladders[li].lbl, acx - lSpan - 5, ly0 + 3);
      ctx.textAlign = "left";
      ctx.fillText(ladders[li].lbl, acx + lSpan + 5, ly0 + 3);
    }
    // Boresight reticle
    ctx.strokeStyle = "rgba(148,163,184,0.20)";
    ctx.beginPath(); ctx.arc(acx, acy, 16, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(acx - 28, acy); ctx.lineTo(acx - 10, acy);
    ctx.moveTo(acx + 10, acy); ctx.lineTo(acx + 28, acy);
    ctx.moveTo(acx, acy - 10); ctx.lineTo(acx, acy - 22);
    ctx.stroke();
    // Marqueur cible lointaine discret
    var tx0 = acx + 56 + Math.sin(tt * 0.8) * 34;
    var ty0 = acy - 18 + Math.cos(tt * 0.6) * 16;
    ctx.strokeStyle = "rgba(245,158,11,0.22)";
    ctx.strokeRect(tx0 - 9, ty0 - 9, 18, 18);
    ctx.beginPath();
    ctx.moveTo(tx0, ty0 - 13); ctx.lineTo(tx0, ty0 - 9);
    ctx.moveTo(tx0, ty0 + 9); ctx.lineTo(tx0, ty0 + 13);
    ctx.stroke();
    ctx.restore();

    // Coin haut-droit : Lisibilite Diagnostic Perf vs r_DisplayInfo=3 brut
    var ry = 14;
    ctx.save();
    ctx.textAlign = "right";
    ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
    if (c.diagMode === "raw") {
      var rawLines = [
        { t: "r_DisplayInfo=3 · FPS 74.2 · 13.5 ms", color: "#E2E8F0", dy: 10 },
        { t: "GPU 12.1ms · Main 8.4ms · Ren 6.2ms", color: pal.crit, dy: 27 },
        { t: "Mem: 21480 MB · BwIn: 0.00 KB/s", color: pal.crit, dy: 44 },
        { t: "Pos: 1284120.4 -412890.1 8420.5", color: "#94A3B8", dy: 61 }
      ];
      var rawTextW = 0;
      for (var ri = 0; ri < rawLines.length; ri += 1) {
        rawTextW = Math.max(rawTextW, ctx.measureText(rawLines[ri].t).width);
      }
      var rawPadX = 10;
      var rawW = Math.min(Math.max(160, w - 16), Math.max(258, Math.ceil(rawTextW) + rawPadX * 2));
      var rawX = w - 8 - rawW;
      var rawMaxTextW = Math.max(40, rawW - rawPadX * 2);
      ctx.fillStyle = "rgba(0,0,0,0.72)";
      ctx.fillRect(rawX, 8, rawW, 72);
      ctx.strokeStyle = pal.crit;
      ctx.lineWidth = 1;
      ctx.strokeRect(rawX, 8, rawW, 72);
      for (var rj = 0; rj < rawLines.length; rj += 1) {
        ctx.fillStyle = rawLines[rj].color;
        ctx.fillText(rawLines[rj].t, w - 8 - rawPadX, ry + rawLines[rj].dy, rawMaxTextW);
      }
    } else if (c.diagMode === "compact") {
      var cmpLine = "74 FPS · SRV 24 · 13.5 ms";
      var cmpPadX = 12;
      var cmpW = Math.min(Math.max(160, w - 20), Math.ceil(ctx.measureText(cmpLine).width) + cmpPadX * 2);
      var cmpX = w - 10 - cmpW;
      var cmpMaxTextW = Math.max(40, cmpW - cmpPadX * 2);
      drawChamferRect(ctx, cmpX, 10, cmpW, 26, 6);
      ctx.fillStyle = "rgba(8,11,16,0.88)"; ctx.fill();
      ctx.strokeStyle = "rgba(245,158,11,0.45)"; ctx.stroke();
      ctx.fillStyle = pal.text;
      ctx.fillText(cmpLine, w - 10 - cmpPadX, ry + 12, cmpMaxTextW);
    } else {
      var diagTitle = "DIAG PERF · GPU BOUND";
      var diagBody = "74 FPS · SRV 18 · VRAM 84% · 30K? BwIn 0";
      var diagPadX = 12;
      var diagTextW = Math.max(ctx.measureText(diagTitle).width, ctx.measureText(diagBody).width);
      var diagW = Math.min(Math.max(160, w - 20), Math.ceil(diagTextW) + diagPadX * 2);
      var diagX = w - 10 - diagW;
      var diagMaxTextW = Math.max(40, diagW - diagPadX * 2);
      drawChamferRect(ctx, diagX, 10, diagW, 46, 6);
      ctx.fillStyle = "rgba(8,11,16,0.92)"; ctx.fill();
      ctx.strokeStyle = pal.accent; ctx.stroke();
      ctx.fillStyle = pal.accent;
      ctx.fillText(diagTitle, w - 10 - diagPadX, ry + 12, diagMaxTextW);
      ctx.fillStyle = pal.warn;
      ctx.fillText(diagBody, w - 10 - diagPadX, ry + 30, diagMaxTextW);
    }
    ctx.restore();

    // Carte SoloHud V3 chanfreinee 45° (deplacable si Unlock HUD)
    var hw = Math.min(368, w - 28), hh = 178;
    var hx = clamp(24 + c.hudOffX, 8, Math.max(8, w - hw - 8));
    var hy = clamp(h - hh - 20 + c.hudOffY, 8, Math.max(8, h - hh - 8));

    ctx.save();
    drawChamferRect(ctx, hx, hy, hw, hh, 12);
    ctx.fillStyle = "rgba(8,11,16,0.88)";
    ctx.fill();
    ctx.strokeStyle = c.unlocked ? pal.accent : "rgba(148,163,184,0.35)";
    ctx.lineWidth = c.unlocked ? 1.8 : 1.1;
    ctx.stroke();

    // Band header
    ctx.fillStyle = pal.accent;
    ctx.font = "700 10.5px 'IBM Plex Mono', monospace";
    var ctxLabel = c.ctx === "combat" ? "SOLOHUD V3 · COMBAT 6DOF" : (c.ctx === "fps" ? "SOLOHUD V3 · FPS / PU" : "SOLOHUD V3 · RACING");
    ctx.fillText(ctxLabel, hx + 14, hy + 19);

    if (c.unlocked) {
      ctx.textAlign = "right";
      ctx.fillStyle = pal.warn;
      ctx.fillText(txt("GLISSER ⇄", "DRAG ⇄"), hx + hw - 14, hy + 19);
      ctx.textAlign = "left";
    }

    if (c.ctx === "combat") {
      // Anneaux concentriques 4Q Shield + Coque
      var cx = hx + 64, cy = hy + 96, rO = 40, rI = 29;
      var qVals = [0.72 + 0.2 * Math.sin(tt), 0.9, 0.95, 0.42 + 0.2 * Math.cos(tt * 1.2)];
      for (var q = 0; q < 4; q += 1) {
        var sa = q * Math.PI * 0.5 - Math.PI * 0.72;
        var ea = sa + Math.PI * 0.44 * qVals[q];
        ctx.strokeStyle = "rgba(148,163,184,0.18)";
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(cx, cy, rO, sa, sa + Math.PI * 0.44); ctx.stroke();
        ctx.strokeStyle = qVals[q] < 0.35 ? pal.crit : pal.pov;
        ctx.beginPath(); ctx.arc(cx, cy, rO, sa, ea); ctx.stroke();
      }
      ctx.strokeStyle = pal.ok;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(cx, cy, rI, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * 0.91); ctx.stroke();
      ctx.fillStyle = pal.text;
      ctx.textAlign = "center";
      ctx.font = "700 11px 'IBM Plex Mono', monospace";
      ctx.fillText("4Q", cx, cy - 2);
      ctx.font = "500 10.5px 'IBM Plex Mono', monospace";
      ctx.fillStyle = pal.ok;
      ctx.fillText("91%", cx, cy + 12);
      ctx.textAlign = "left";

      // 5 annonciateurs Dark Cockpit (reset lineWidth apres l'anneau coque 5px)
      ctx.lineWidth = 1;
      var anns = [
        { l: "G-SAFE", on: false },
        { l: "DECOUP", on: true },
        { l: "BOOST", on: Math.sin(tt * 2) > 0.3 },
        { l: "SHIELDS", on: qVals[3] < 0.4 },
        { l: "TERRAIN", on: false }
      ];
      for (var ai = 0; ai < anns.length; ai += 1) {
        var ay = hy + 42 + ai * 20;
        ctx.fillStyle = anns[ai].on ? "rgba(245,158,11,0.2)" : "rgba(255,255,255,0.04)";
        ctx.strokeStyle = anns[ai].on ? pal.accent : "rgba(148,163,184,0.22)";
        ctx.fillRect(hx + 122, ay, 82, 16);
        ctx.strokeRect(hx + 122, ay, 82, 16);
        ctx.fillStyle = anns[ai].on ? pal.accent : "#64748B";
        ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
        ctx.fillText(anns[ai].l, hx + 128, ay + 12);
      }

      // Jauge bipolaire G-TOL
      var gx = hx + 220, gw = hw - 236, gy = hy + 48;
      var rawG = 5.8 + 3.2 * Math.sin(tt * 1.4);
      var gLoad = clamp(rawG / c.armor / 10, -0.4, 1);
      ctx.fillStyle = pal.muted;
      ctx.font = "600 10.5px 'IBM Plex Mono', monospace";
      ctx.fillText("G-TOL " + c.armor.toFixed(c.armor === 1.0 ? 1 : 2) + "×", gx, gy - 4);
      ctx.textAlign = "right";
      ctx.fillStyle = gLoad > 0.72 ? pal.crit : pal.accent;
      ctx.fillText("+" + rawG.toFixed(1) + " G", gx + gw, gy - 4);
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(148,163,184,0.16)";
      ctx.fillRect(gx, gy + 4, gw, 16);
      ctx.fillStyle = gLoad > 0.72 ? pal.crit : pal.accent;
      ctx.fillRect(gx, gy + 4, gw * Math.max(0, gLoad), 16);
      // Repere seuil GLOC (72%)
      var glocX = gx + gw * 0.72;
      ctx.strokeStyle = pal.crit;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(glocX, gy + 1); ctx.lineTo(glocX, gy + 23); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.fillStyle = pal.crit;
      ctx.textAlign = "right";
      ctx.fillText("GLOC", gx + gw, gy + 32);
      ctx.textAlign = "left";

      // Sonde verticale AGL / VSI
      ctx.fillStyle = pal.muted;
      ctx.fillText("AGL 142 m", gx, gy + 52);
      ctx.fillText("VSI -18 m/s", gx, gy + 68);
      ctx.fillStyle = pal.ok;
      ctx.fillText("▲ TERRAIN OK", gx, gy + 88);
    } else if (c.ctx === "fps") {
      // Wing Strip V3 : vitesse sol m/s, eclair vectoriel + barre #FBBF24 (SANS texte "STAM")
      var spd = 4.2 + 2.2 * Math.abs(Math.sin(tt * 1.2));
      ctx.fillStyle = pal.text;
      ctx.font = "700 22px 'IBM Plex Mono', monospace";
      ctx.fillText(spd.toFixed(1), hx + 18, hy + 68);
      ctx.fillStyle = pal.muted;
      ctx.font = "600 10px 'IBM Plex Mono', monospace";
      ctx.fillText("m/s", hx + 68, hy + 68);

      // Eclair vectoriel
      var lx = hx + 18, ly = hy + 88;
      ctx.fillStyle = "#FBBF24";
      ctx.beginPath();
      ctx.moveTo(lx + 6, ly); ctx.lineTo(lx, ly + 9); ctx.lineTo(lx + 5, ly + 9);
      ctx.lineTo(lx + 3, ly + 17); ctx.lineTo(lx + 11, ly + 7); ctx.lineTo(lx + 6, ly + 7);
      ctx.closePath();
      ctx.fill();
      var eff = 0.45 + 0.45 * Math.abs(Math.sin(tt * 0.9));
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(lx + 18, ly + 3, hw - 52, 10);
      ctx.fillStyle = "#FBBF24";
      ctx.fillRect(lx + 18, ly + 3, (hw - 52) * eff, 10);

      // Badges PU : NO HELMET / O2 + BDL 3 RESURG
      drawChamferRect(ctx, hx + 18, hy + 118, 128, 30, 5);
      ctx.fillStyle = "rgba(239,68,68,0.18)"; ctx.fill();
      ctx.strokeStyle = pal.crit; ctx.stroke();
      ctx.fillStyle = pal.crit;
      ctx.font = "700 10px 'IBM Plex Mono', monospace";
      ctx.fillText("NO HELMET / O₂", hx + 28, hy + 137);

      drawChamferRect(ctx, hx + 158, hy + 118, hw - 176, 30, 5);
      ctx.fillStyle = "rgba(245,158,11,0.16)"; ctx.fill();
      ctx.strokeStyle = pal.accent; ctx.stroke();
      ctx.fillStyle = pal.accent;
      ctx.fillText("BDL 3 RESURG", hx + 168, hy + 137);
    } else {
      // Racing
      ctx.fillStyle = pal.accent;
      ctx.font = "700 13px 'IBM Plex Mono', monospace";
      ctx.fillText(txt("TOUR DE FORMATION", "FORMATION LAP"), hx + 18, hy + 58);
      ctx.fillStyle = pal.text;
      ctx.font = "700 28px 'IBM Plex Mono', monospace";
      var dtR = -0.412 + 0.08 * Math.sin(tt);
      ctx.fillText((dtR >= 0 ? "+" : "") + dtR.toFixed(3) + " s", hx + 18, hy + 98);
      ctx.fillStyle = pal.ok;
      ctx.font = "600 11px 'IBM Plex Mono', monospace";
      ctx.fillText("GATE 07 / 14 · 612 m/s · LIVE Δt", hx + 18, hy + 132);
    }

    // Poignee basse droite
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(hx + hw - 14, hy + hh - 6); ctx.lineTo(hx + hw - 6, hy + hh - 14);
    ctx.moveTo(hx + hw - 10, hy + hh - 6); ctx.lineTo(hx + hw - 6, hy + hh - 10);
    ctx.stroke();

    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     11. Bloc 3 : Sparkbars Agent + Rack 3/3 + Drag & Drop 1-Drop
     ------------------------------------------------------------------------ */
  function renderSparkbars() {
    var cans = document.querySelectorAll(".sc-sparkbar[data-series]");
    var pal = getPalette();
    for (var i = 0; i < cans.length; i += 1) {
      var cv = cans[i];
      var sz = fitCanvas(cv);
      if (!sz) continue;
      var ctx = cv.getContext("2d");
      ctx.setTransform(sz.dpr, 0, 0, sz.dpr, 0, 0);
      ctx.clearRect(0, 0, sz.w, sz.h);
      var raw = cv.getAttribute("data-series").split(",");
      var n = raw.length;
      var bw = Math.max(2, (sz.w / n) - 2);
      ctx.fillStyle = cv.getAttribute("data-kind") === "fps" ? pal.ally : pal.accent;
      for (var j = 0; j < n; j += 1) {
        var v = clamp(parseFloat(raw[j]) || 0.2, 0.1, 1);
        var bh = v * (sz.h - 2);
        ctx.fillRect(j * (sz.w / n), sz.h - bh, bw, bh);
      }
    }
  }

  var updateWorkflowLang = function () {};

  function initWorkflow() {
    var cfgBtn = document.getElementById("sc-btn-usercfg");
    var rack = document.getElementById("sc-rack");
    var agentCard = document.getElementById("sc-agent-card");
    var statusEl = document.getElementById("sc-rack-status");

    function applyRackState(st) {
      if (rack) rack.setAttribute("data-state", st);
      if (agentCard) agentCard.setAttribute("data-state", st);
    }

    if (cfgBtn && rack) {
      cfgBtn.addEventListener("click", function () {
        state.workflow.userCfgOn = !state.workflow.userCfgOn;
        if (state.workflow.userCfgOn) {
          applyRackState("sweep");
          if (statusEl) statusEl.textContent = txt("TOUS SYSTÈMES OK · 3/3", "ALL SYSTEMS GO · 3/3");
          window.setTimeout(function () {
            if (state.workflow.userCfgOn) applyRackState("ready");
          }, 480);
        } else {
          applyRackState("warn");
          if (statusEl) statusEl.textContent = txt("USER.cfg requis · 2/3", "USER.cfg required · 2/3");
        }
      });
    }

    var dropzone = document.getElementById("sc-dropzone");
    var resultEl = document.getElementById("sc-drop-result");
    var openBtn = document.getElementById("sc-drop-jump");

    function renderDropText(kind) {
      if (!resultEl) return;
      if (!kind) {
        resultEl.textContent = txt(
          "Décodage 100 % navigateur (glisser-déposer ou clic sur « Ouvrir → »).",
          "100% browser-side decoding (drag & drop or click Open →)."
        );
        return;
      }
      if (kind === "dogfight") {
        resultEl.textContent = txt(
          "Session Dogfight 6DOF chargée localement · .apreplay v6 + vidéo OBS synchronisée · 0 octet réseau",
          "Dogfight 6DOF session loaded locally · .apreplay v6 + synced OBS video · 0 network bytes"
        );
      } else {
        resultEl.textContent = txt(
          "Session Star Marine chargée localement · .share.apreplay (OCR seul, 0 octet gRPC) · CSP connect-src 'none'",
          "Star Marine session loaded locally · .share.apreplay (OCR-only, 0 gRPC bytes) · CSP connect-src 'none'"
        );
      }
    }

    updateWorkflowLang = function () {
      if (statusEl) {
        statusEl.textContent = state.workflow.userCfgOn
          ? txt("TOUS SYSTÈMES OK · 3/3", "ALL SYSTEMS GO · 3/3")
          : txt("USER.cfg requis · 2/3", "USER.cfg required · 2/3");
      }
      renderDropText(state.workflow.loadedSession);
    };

    function loadSession(kind) {
      state.workflow.loadedSession = kind;
      if (dropzone) dropzone.setAttribute("data-loaded", "true");
      renderDropText(kind);
      if (openBtn) {
        openBtn.hidden = false;
        openBtn.setAttribute("data-jump-mode", kind === "dogfight" ? "dogfight" : "fps");
      }
    }

    var cards = document.querySelectorAll(".sc-session-card[data-session]");
    for (var i = 0; i < cards.length; i += 1) {
      cards[i].addEventListener("dragstart", function (e) {
        if (e.dataTransfer) {
          e.dataTransfer.setData("text/plain", this.getAttribute("data-session") || "dogfight");
          e.dataTransfer.effectAllowed = "copy";
        }
      });
    }

    var quickBtns = document.querySelectorAll(".sc-load-session-btn[data-session]");
    for (var j = 0; j < quickBtns.length; j += 1) {
      quickBtns[j].addEventListener("click", function () {
        loadSession(this.getAttribute("data-session"));
      });
    }

    if (dropzone) {
      dropzone.addEventListener("dragover", function (e) {
        e.preventDefault();
        dropzone.setAttribute("data-drag-over", "true");
      });
      dropzone.addEventListener("dragleave", function () {
        dropzone.removeAttribute("data-drag-over");
      });
      dropzone.addEventListener("drop", function (e) {
        e.preventDefault();
        dropzone.removeAttribute("data-drag-over");
        var kind = e.dataTransfer ? e.dataTransfer.getData("text/plain") : "dogfight";
        loadSession(kind === "fps" ? "fps" : "dogfight");
      });
    }

    if (openBtn) {
      openBtn.addEventListener("click", function () {
        var targetMode = this.getAttribute("data-jump-mode") || "dogfight";
        var tab = document.querySelector('.mode-tab[data-mode="' + targetMode + '"]');
        if (tab) tab.click();
        var hero = document.getElementById("apercu");
        if (hero && hero.scrollIntoView) hero.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
  }

  /* ------------------------------------------------------------------------
     12. Branchements UI & boucle rAF eco-concue
     ------------------------------------------------------------------------ */
  function setMode(m) {
    if (!SCENE_META[m]) m = "dogfight";
    state.mode = m;
    state.t = m === "dogfight" ? 6.2 : 4.0;
    state.hoverT = null;
    state.cam = {
      yaw: SCENE_META[m].defaultCam.yaw,
      pitch: SCENE_META[m].defaultCam.pitch,
      dist: SCENE_META[m].defaultCam.dist
    };
    var app = document.getElementById("sc-replay-app");
    if (app) app.setAttribute("data-mode", m);
    clearChalk(false);
    renderRibbonAndLabMeta();
    renderHeroFrame();
  }

  function initHeroControls() {
    var app = document.getElementById("sc-replay-app");
    var expBtns = document.querySelectorAll("[data-exp-btn]");
    for (var i = 0; i < expBtns.length; i += 1) {
      expBtns[i].addEventListener("click", function () {
        state.exp = this.getAttribute("data-exp-btn") || "watch";
        if (app) app.setAttribute("data-exp", state.exp);
        for (var j = 0; j < expBtns.length; j += 1) {
          var act = expBtns[j] === this;
          expBtns[j].classList.toggle("is-active", act);
          expBtns[j].setAttribute("aria-pressed", act ? "true" : "false");
        }
        renderRibbonAndLabMeta();
        renderHeroFrame();
      });
    }

    var vidBtn = document.getElementById("sc-btn-video");
    if (vidBtn) {
      vidBtn.addEventListener("click", function () {
        state.videoOn = !state.videoOn;
        if (app) app.setAttribute("data-video", state.videoOn ? "on" : "off");
        vidBtn.classList.toggle("is-active", state.videoOn);
        vidBtn.setAttribute("aria-pressed", state.videoOn ? "true" : "false");
        renderHeroFrame();
      });
    }

    var chalkBtn = document.getElementById("sc-btn-chalk");
    var chalkClear = document.getElementById("sc-btn-chalk-clear");
    if (chalkBtn) {
      chalkBtn.addEventListener("click", function () {
        state.chalkOn = !state.chalkOn;
        if (app) app.setAttribute("data-chalk", state.chalkOn ? "on" : "off");
        chalkBtn.classList.toggle("is-active", state.chalkOn);
        chalkBtn.setAttribute("aria-pressed", state.chalkOn ? "true" : "false");
        if (chalkClear) chalkClear.hidden = !state.chalkOn;
      });
    }
    if (chalkClear) chalkClear.addEventListener("click", function () { clearChalk(false); });

    var squadBtn = document.getElementById("sc-btn-squad");
    if (squadBtn) {
      squadBtn.addEventListener("click", function () {
        state.squadOn = !state.squadOn;
        squadBtn.classList.toggle("is-active", state.squadOn);
        squadBtn.setAttribute("aria-pressed", state.squadOn ? "true" : "false");
        squadBtn.textContent = state.squadOn ? txt("Escouade (3 POV)", "Squad (3 POV)") : txt("Solo", "Solo");
        renderHeroFrame();
      });
    }

    var deckBtns = document.querySelectorAll("[data-deck-btn]");
    for (var di = 0; di < deckBtns.length; di += 1) {
      deckBtns[di].addEventListener("click", function () {
        state.deckSlice = this.getAttribute("data-deck-btn") || "all";
        for (var dj = 0; dj < deckBtns.length; dj += 1) deckBtns[dj].classList.toggle("is-active", deckBtns[dj] === this);
        renderHeroFrame();
      });
    }

    var playBtn = document.getElementById("sc-btn-play");
    if (playBtn) {
      playBtn.addEventListener("click", function () {
        state.playing = !state.playing;
        playBtn.setAttribute("aria-pressed", state.playing ? "true" : "false");
        playBtn.textContent = state.playing ? "❚❚" : "▶";
      });
    }

    var scrub = document.getElementById("sc-scrub");
    if (scrub) {
      scrub.addEventListener("input", function () {
        state.t = parseFloat(this.value) || 0;
        renderHeroFrame();
      });
    }

    // Boutons zoom sans pieger la molette de la page
    var zIn = document.getElementById("sc-cam-in");
    var zOut = document.getElementById("sc-cam-out");
    var zRst = document.getElementById("sc-cam-reset");
    if (zIn) zIn.addEventListener("click", function () { state.cam.dist = clamp(state.cam.dist * 0.84, 0.55, 1.9); renderHeroFrame(); });
    if (zOut) zOut.addEventListener("click", function () { state.cam.dist = clamp(state.cam.dist * 1.18, 0.55, 1.9); renderHeroFrame(); });
    if (zRst) zRst.addEventListener("click", function () {
      var dc = SCENE_META[state.mode].defaultCam;
      state.cam = { yaw: dc.yaw, pitch: dc.pitch, dist: dc.dist };
      clearChalk(false);
      renderHeroFrame();
    });

    // Interaction orbit 3D ou dessin craie
    if (chalkCanvas) {
      var orbiting = false;
      var lastX = 0, lastY = 0;

      chalkCanvas.addEventListener("pointerdown", function (e) {
        chalkCanvas.setPointerCapture(e.pointerId);
        var r = chalkCanvas.getBoundingClientRect();
        if (state.chalkOn) {
          chalkActive = [[(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]];
          chalkStrokes.push(chalkActive);
          renderChalk();
        } else {
          orbiting = true;
          lastX = e.clientX;
          lastY = e.clientY;
        }
      });

      chalkCanvas.addEventListener("pointermove", function (e) {
        var r = chalkCanvas.getBoundingClientRect();
        if (chalkActive) {
          chalkActive.push([(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]);
          renderChalk();
        } else if (orbiting) {
          var dx = e.clientX - lastX;
          var dy = e.clientY - lastY;
          lastX = e.clientX;
          lastY = e.clientY;
          if (Math.abs(dx) + Math.abs(dy) > 1.5) clearChalk(true);
          state.cam.yaw -= dx * 0.008;
          state.cam.pitch = clamp(state.cam.pitch + dy * 0.007, -0.35, 1.42);
          renderHeroFrame();
        }
      });

      var endPtr = function () { orbiting = false; chalkActive = null; };
      chalkCanvas.addEventListener("pointerup", endPtr);
      chalkCanvas.addEventListener("pointercancel", endPtr);
    }

    // Lab scrub-hover bidirectionnel
    if (labCanvas) {
      labCanvas.addEventListener("pointermove", function (e) {
        var r = labCanvas.getBoundingClientRect();
        var k = clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1);
        state.hoverT = k * SCENE_META[state.mode].dur;
        renderHeroFrame();
      });
      labCanvas.addEventListener("pointerleave", function () {
        state.hoverT = null;
        renderHeroFrame();
      });
      labCanvas.addEventListener("click", function (e) {
        var r = labCanvas.getBoundingClientRect();
        var k = clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1);
        state.t = k * SCENE_META[state.mode].dur;
        renderHeroFrame();
      });
    }
  }

  function initCockpitControls() {
    var controlsWrap = document.querySelector(".sc-cockpit-controls");
    var ctxBtns = document.querySelectorAll("[data-hud-ctx]");
    for (var i = 0; i < ctxBtns.length; i += 1) {
      ctxBtns[i].addEventListener("click", function () {
        state.cockpit.ctx = this.getAttribute("data-hud-ctx") || "combat";
        if (controlsWrap) controlsWrap.setAttribute("data-hud-ctx", state.cockpit.ctx);
        for (var j = 0; j < ctxBtns.length; j += 1) ctxBtns[j].classList.toggle("is-active", ctxBtns[j] === this);
        renderCockpit();
      });
    }

    var diagBtns = document.querySelectorAll("[data-diag-mode]");
    for (var k = 0; k < diagBtns.length; k += 1) {
      diagBtns[k].addEventListener("click", function () {
        state.cockpit.diagMode = this.getAttribute("data-diag-mode") || "diag";
        for (var m = 0; m < diagBtns.length; m += 1) diagBtns[m].classList.toggle("is-active", diagBtns[m] === this);
        renderCockpit();
      });
    }

    var armBtns = document.querySelectorAll("[data-armor-btn]");
    for (var a = 0; a < armBtns.length; a += 1) {
      armBtns[a].addEventListener("click", function () {
        state.cockpit.armor = parseFloat(this.getAttribute("data-armor-btn")) || 1.0;
        for (var b = 0; b < armBtns.length; b += 1) armBtns[b].classList.toggle("is-active", armBtns[b] === this);
        renderCockpit();
      });
    }

    var unlockBtn = document.getElementById("sc-btn-hud-unlock");
    if (unlockBtn) {
      unlockBtn.addEventListener("click", function () {
        state.cockpit.unlocked = !state.cockpit.unlocked;
        unlockBtn.classList.toggle("is-active", state.cockpit.unlocked);
        unlockBtn.setAttribute("aria-pressed", state.cockpit.unlocked ? "true" : "false");
        if (cockpitCanvas) cockpitCanvas.setAttribute("data-unlocked", state.cockpit.unlocked ? "true" : "false");
        renderCockpit();
      });
    }

    if (cockpitCanvas) {
      cockpitCanvas.addEventListener("pointerdown", function (e) {
        if (!state.cockpit.unlocked) return;
        cockpitCanvas.setPointerCapture(e.pointerId);
        state.cockpit.dragging = true;
        state.cockpit.dragDX = e.clientX - state.cockpit.hudOffX;
        state.cockpit.dragDY = e.clientY - state.cockpit.hudOffY;
      });
      cockpitCanvas.addEventListener("pointermove", function (e) {
        if (!state.cockpit.dragging) return;
        state.cockpit.hudOffX = e.clientX - state.cockpit.dragDX;
        state.cockpit.hudOffY = e.clientY - state.cockpit.dragDY;
        renderCockpit();
      });
      var stopD = function () { state.cockpit.dragging = false; };
      cockpitCanvas.addEventListener("pointerup", stopD);
      cockpitCanvas.addEventListener("pointercancel", stopD);
    }
  }

  function initObservers() {
    if (typeof window.IntersectionObserver === "function") {
      var obs = new window.IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i += 1) {
          var id = entries[i].target.id;
          if (id === "apercu") state.visible.hero = entries[i].isIntersecting;
          if (id === "en-vol") state.visible.cockpit = entries[i].isIntersecting;
          if (id === "parcours") state.visible.workflow = entries[i].isIntersecting;
        }
      }, { threshold: 0.05 });
      ["apercu", "en-vol", "parcours"].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) obs.observe(el);
      });
    }
    document.addEventListener("visibilitychange", function () {
      state.pageHidden = Boolean(document.hidden);
    });
  }

  var lastNow = 0;
  function tick(now) {
    if (!lastNow) lastNow = now;
    var dt = Math.min(0.05, (now - lastNow) * 0.001);
    lastNow = now;
    if (!state.pageHidden) {
      if (state.visible.hero && state.playing) {
        state.t = (state.t + dt) % SCENE_META[state.mode].dur;
        renderHeroFrame();
      }
      if (state.visible.cockpit) {
        state.cockpit.t += dt;
        renderCockpit();
      }
    }
    window.requestAnimationFrame(tick);
  }

  function boot() {
    if (!c2dCanvas) return;
    syncThemeAndLang();
    initWebGL();
    initHeroControls();
    initCockpitControls();
    initWorkflow();
    initObservers();
    var initSquadBtn = document.getElementById("sc-btn-squad");
    if (initSquadBtn) initSquadBtn.textContent = state.squadOn ? txt("Escouade (3 POV)", "Squad (3 POV)") : txt("Solo", "Solo");
    updateWorkflowLang();
    renderRibbonAndLabMeta();
    renderHeroFrame();
    renderChalk();
    renderCockpit();
    renderSparkbars();

    window.addEventListener("apsil:modechange", function (e) {
      if (e && e.detail && e.detail.mode) setMode(e.detail.mode);
    });
    window.addEventListener("apsil:langchange", function () {
      syncThemeAndLang();
      var squadBtn = document.getElementById("sc-btn-squad");
      if (squadBtn) squadBtn.textContent = state.squadOn ? txt("Escouade (3 POV)", "Squad (3 POV)") : txt("Solo", "Solo");
      updateWorkflowLang();
      renderRibbonAndLabMeta();
      renderHeroFrame();
      renderCockpit();
    });
    window.addEventListener("apsil:themechange", function () {
      syncThemeAndLang();
      renderHeroFrame();
      renderChalk();
      renderCockpit();
      renderSparkbars();
    });
    window.addEventListener("resize", function () {
      renderHeroFrame();
      renderChalk();
      renderCockpit();
      renderSparkbars();
    });

    if (typeof window.__APSIL_LOAD_SHOWCASE_MODELS__ === "function") {
      window.__APSIL_LOAD_SHOWCASE_MODELS__().then(function (loaded) {
        if (loaded && loaded.fighter_light) {
          state.models = loaded;
          state.modelsRealLoaded = true;
          clearGpuCache();
          renderHeroFrame();
        }
      });
    }

    window.requestAnimationFrame(tick);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
