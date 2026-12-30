(function (global) {
  'use strict';

  var M = global.__ApsilR3DMath;
  var normalize3 = M.normalize3;
  var cross3 = M.cross3;
  var mat4Perspective = M.mat4Perspective;
  var mat4LookAt = M.mat4LookAt;
  var mat4Multiply = M.mat4Multiply;
  var createProgram = M.createProgram;
  var pushVertex = M.pushVertex;
  var pushLine = M.pushLine;
  var toModelAtt = M.toModelAtt;
  var computeLocalFloorBasis = M.computeLocalFloorBasis;
  var buildOrthonormalBasis = M.buildOrthonormalBasis;
  var ensureF32Buffer = M.ensureF32Buffer;
  var fillF32 = M.fillF32;
  var shieldColorForLevel = M.shieldColorForLevel;
  var isAnnWarning = M.isAnnWarning;
  var pushRingArc = M.pushRingArc;
  var computeModelAxisScales = M.computeModelAxisScales;
  var pushLowPolyShipMesh = M.pushLowPolyShipMesh;
  var pushFresnelCone3D = M.pushFresnelCone3D;
  var pushFresnelShieldDome3D = M.pushFresnelShieldDome3D;
  var pushEnginePlume3D = M.pushEnginePlume3D;
  var pushTurretSockets3D = M.pushTurretSockets3D;
  var pushOperatorModel3D = M.pushOperatorModel3D;
  var pushOperatorPuck25D = M.pushOperatorPuck25D;
  var computeDecoupledBodyBasis = M.computeDecoupledBodyBasis;
  var pushFovCarpetAndRay3D = M.pushFovCarpetAndRay3D;
  var sliceMeshAtPlane = M.sliceMeshAtPlane;

  var ISO_DIST_SCALE = Math.tan(25 * Math.PI / 180) / Math.tan(13 * Math.PI / 180);
  var pushTrajectoryRibbon3D = M.pushTrajectoryRibbon3D;
  var resolveModelKeyForFrame = M.resolveModelKeyForFrame;

  function Renderer3D(canvas, labelCanvas) {
    this.canvas = canvas;
    this.labelCanvas = labelCanvas || null;
    this.labelCtx = this.labelCanvas ? this.labelCanvas.getContext('2d') : null;
    this.gl = null;
    this.isWebGL = false;
    this.isFallback2D = false;
    this._fallbackOnLabelCanvas = false;
    this._contextLost = false;
    this._disposed = false;
    this._contextLostCount = 0;
    this._contextRestoredCount = 0;
    this._lastFallback2DBatchCount = 0;
    this.ctx2d = null;
    this.program = null;
    this.buffers = {};

    this.dataset = null;
    this.model = null;
    this.currentIndex = 0;
    this.followTarget = true;
    this.autoFollowZoom = true;
    this.cameraMode = 'orbit';
    this.trailWindowSec = 0;
    this.shipScaleMode = 'auto';
    this.shipMetrics = null;
    this.camConvention = 'ang3';
    this.showVelocityVector = true;
    this.showCombatFx = true;
    this.showWeaponArcs = false;
    this.showFovCone = true;
    this.showGVision = true;
    this.showLabels3d = true;
    this.showShipModels = true;
    this.showShipInteriorShell = true;
    this.shipStylePreset = 'apsil_signature';
    this.shipSignatureFinish = (global.ScReplayShipSkins && global.ScReplayShipSkins.DEFAULT_SIGNATURE_FINISH) || 'apsil_blackbox_amber';
    this.shipSkinProgram = null;
    this.shipCreaseProgram = null;
    this._shipSkinEnabled = false;
    this._anisoExt = null;
    this._skinTexCache = Object.create(null);
    this._shipGpuCache = Object.create(null);
    this._shipGpuCacheRev = -1;
    this._lastSkinnedShipCount = 0;
    this._frameShipDrawList = [];
    this.interior25dProgram = null;
    this._interior25dProgramEnabled = false;
    this.iaPosition = -1;
    this.iaColor = -1;
    this.iuMvp = null;
    this.iuIntOrigin = null;
    this.iuAlphaMul = null;
    this._interior25dCache = Object.create(null);
    this._interior25dCacheRev = -1;
    this._interior25dGpuCache = Object.create(null);
    this._interior25dGpuBufferCount = 0;
    this._interior25dGpuUploadCount = 0;
    this._interior25dGpuDeleteCount = 0;
    this._interior25dGpuEvictionCount = 0;
    this._interior25dGpuEntryCount = 0;
    this._interior25dGpuMaxEntries = 4;
    this._interior25dGpuLruTick = 0;
    this._interiorLazyLoadCount = 0;
    this._frameInterior25dDraw = null;
    this._frameMap25dDraw = null;
    this._frameTrack3dDraw = null;
    this.activeMap25d = null;
    this.activeTrack3d = null;
    this._lastInterior25dKey = null;
    this._lastInterior25dDeckCount = 0;
    this._lastInterior25dActiveDeckCount = 0;
    this._lastInterior25dVboDrawCalls = 0;
    this._lastInterior25dTriVertCount = 0;
    this._lastInterior25dLineVertCount = 0;
    this._lastInterior25dCalloutCount = 0;
    this._lastInterior25dTypedWallCount = 0;
    this._lastInterior25dObstacleCount = 0;
    this._lastMap25dKey = null;
    this._lastMap25dDeckCount = 0;
    this._lastMap25dTriVertCount = 0;
    this._lastMap25dLineVertCount = 0;
    this._lastMap25dObstacleCount = 0;
    this._lastTrack3dKey = null;
    this._lastTrack3dTriVertCount = 0;
    this._lastTrack3dLineVertCount = 0;
    this._lastInteriorCallouts = [];
    this.showBestLapGhost = true;
    this.raceTelemetry = null;
    this.fovScope = 'all';
    this.trailScope = 'all';
    this.ghostIntervalSec = 0;
    this.headTrackerActive = false;
    this.headTrackerComp = null;
    this.physicsValidation = null;
    this.renderCount = 0;
    this.hoverIndex = null;
    this.onScaleChanged = null;
    this._lastHoverGhostDrawn = false;
    this._needsResize = true;
    this._themeTokKey = null;
    this._themeTokCache = null;
    this._lastMouseHoverMs = 0;
    this._lastGizmoRendered = false;
    this._lastGizmoLabels = [];
    this._lastScaleBarMeters = 0;
    this._lastScaleBarCssPx = 0;
    this._lastScaleBarLabel = '';
    this._lastConeLen = 0;
    this._lastGhostCount = 0;
    this._labelHitBoxes = [];
    this._markerHitBoxes = [];
    this.onLabelClicked = null;
    this.onMarkerClicked = null;
    this.onTrailHover = null;
    this.onTrailClick = null;
    this.onCameraOrbit = null;
    this.dprCap = 2;
    this._lastMvp = null;
    this.showEventLabels = true;
    this.showEnvironmentFx = true;
    this.fovStyle = 'auto';
    this.shipShellMode = 'cutaway';
    this._lastFovRenderMode = 'none';
    this._lastOperatorLod = 'none';
    this._lastBodyYawLagDeg = 0;
    this._lastCameraFovDeg = 50;
    this._lastSliceSegCount = 0;
    this._lastShipCutawayMode = 'cutaway';
    this._shipStationsCache = null;
    this._chaseSmoothYaw = null;
    this._chaseSmoothLastActor = null;
    this._lastEyePos = null;
    this.shipZFilter = null;
    this.fresnelProgram = null;
    this._fresnelEnabled = false;
    this._lastFresnelTriCount = 0;
    this._lastHitTracerCount = 0;
    this._lastTurretSocketCount = 0;
    this._lastShipLodTier = 'near';
    this._sceneEnvInfo = null;
    this._envThemeKey = null;
    this._envLineCount = 0;
    this._envTriCount = 0;
    this._ribbonCache = null;
    this._dynFresnelPosF32 = null;
    this._dynFresnelNormF32 = null;
    this._dynFresnelColF32 = null;
    this._fallbackEnvLinePos = null;
    this._fallbackEnvLineCol = null;
    this.trailStyle = 'ribbon';
    this.activeLens = 'dogfight';
    this._lastGVisionState = 'nominal';
    this._lastEffectiveFovDeg = 0;
    this._lastShipModelKey = 'delta';
    this._lastSolidTriCount = 0;
    this._lastOperatorTriCount = 0;
    this._lastRibbonTriCount = 0;
    this._lastDerivedMarkerCount = 0;
    this._lastVisibleEventMarkerCount = 0;
    this._lastVisibleDerivedMarkerCount = 0;
    this._lastVisibleCombatMarkerCount = 0;
    this._lastSquadZoneCount = 0;
    this._lastFocusTargetCount = 0;
    this._lastExternalThreatCount = 0;
    this._lastExternalThreatAnchors = [];
    this.fpsHeatmap = null;
    this.showFpsHeatmap = false;
    this._lastHeatmapCellCount = 0;
    this._lastKillZoneCount = 0;
    this._lastLzRingCount = 0;
    this._lastMedevacCount = 0;
    this._lastShieldRadiusM = 0;
    this._lastSecShieldRadiusM = 0;
    this._lastKillSplashCount = 0;
    this.activeKillSplashes = null;
    this._staticDecimated = false;
    this._staticStride = 1;
    this._winTrailCachedStride = 1;
    this._perfGuard = {
      active: false,
      reasons: [],
      trailStride: 1,
      lodShips: 0,
      cappedLabels: 0,
      staticDecimated: false,
      ribbonSkippedLargeZone: false
    };
    this._winTrailCacheKey = null;
    this._winTrailCacheModel = null;
    this._winTrailCachedResult = null;
    this._winTrailPosBuf = null;
    this._winTrailColBuf = null;
    this._lastShipInteriorShellDrawn = false;
    this._lastShipInteriorShellModelKey = null;
    this._lastShipInteriorShellEdgeCount = 0;
    this._lastBestLapGhostDrawn = false;
    this._lastBestLapGhostS = null;
    this._lastRaceGateCount = 0;
    this._lastTrackModelKeys = {};
    this._lastVelVecLen = 0;
    this._lastVelVecVisible = false;
    this._lastRollDeg = 0;
    this._lastShipSilhouetteDrawn = false;
    this._lastShipScaleMeters = 0;
    this._lastShipScaleMode = 'auto';
    this._lastShieldFaceCount = 0;
    this._lastCombatMarkerCount = 0;
    this._lastWeaponArcCount = 0;
    this._lastActiveNoiseBubbleCount = 0;
    this._lastActiveDecoyBurstCount = 0;
    this._lastCameraMode = 'orbit';
    this._lastActorMode = 'NONE';
    this._lastSubMode = 'NONE';
    this._lastFloorSource = 'deck_upright';
    this._lastTrailVertexCount = 0;
    this.multiState = null;
    this._lastRenderedTrackCount = 0;
    this._lastEngagementRangeM = null;
    this._lastLabelCount = 0;
    this._dynLinePosF32 = null;
    this._dynLineColF32 = null;
    this._dynShellLinePosF32 = null;
    this._dynShellLineColF32 = null;
    this._dynSolidTriPosF32 = null;
    this._dynSolidTriColF32 = null;
    this._dynTriPosF32 = null;
    this._dynTriColF32 = null;
    this._dynTrailPosF32 = null;
    this._dynTrailColF32 = null;

    this.primarySample = null;
    this._duelInitialized = false;
    this.camera = {
      yaw: -2.25,
      pitch: 0.48,
      distance: 40,
      target: [0, 0, 0],
      chaseYawOffset: 0,
      chasePitchOffset: 0,
      duelZoomScale: 1.0
    };

    this.gridStats = { count: 0, baseZ: 0 };
    this.trailStats = { lineVertexCount: 0, pointVertexCount: 0 };

    this._initContext();
    this._bindInteractions();
    var selfRo = this;
    this._boundWindowResize = function () { selfRo._needsResize = true; };
    this._boundContextLost = function (e) { selfRo._handleContextLost(e); };
    this._boundContextRestored = function () { selfRo._handleContextRestored(); };
    if (this.canvas && typeof this.canvas.addEventListener === 'function') {
      this.canvas.addEventListener('webglcontextlost', this._boundContextLost, false);
      this.canvas.addEventListener('webglcontextrestored', this._boundContextRestored, false);
    }
    if (typeof ResizeObserver === 'function' && this.canvas) {
      try {
        this._resizeObserver = new ResizeObserver(function () { selfRo._needsResize = true; });
        this._resizeObserver.observe(this.canvas);
      } catch (e) {}
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', this._boundWindowResize);
    }
  }

  Renderer3D.prototype._releaseGlObjects = function (deleteOnGpu) {
    var gl = this.gl;
    var bufKeys = this.buffers ? Object.keys(this.buffers) : [];
    if (deleteOnGpu && gl) {
      for (var bi = 0; bi < bufKeys.length; bi++) {
        var bObj = this.buffers[bufKeys[bi]];
        if (bObj) {
          try { gl.deleteBuffer(bObj); } catch (eBuf) {}
        }
      }
      this._clearShipGpuCache();
      var texKeys = this._skinTexCache ? Object.keys(this._skinTexCache) : [];
      for (var ti = 0; ti < texKeys.length; ti++) {
        var rec = this._skinTexCache[texKeys[ti]];
        if (!rec) continue;
        if (rec.albedo) { try { gl.deleteTexture(rec.albedo); } catch (eTa) {} }
        if (rec.mask) { try { gl.deleteTexture(rec.mask); } catch (eTm) {} }
      }
      var progs = [this.program, this.fresnelProgram, this.shipSkinProgram, this.shipCreaseProgram, this.interior25dProgram];
      for (var pi = 0; pi < progs.length; pi++) {
        if (progs[pi]) { try { gl.deleteProgram(progs[pi]); } catch (ePr) {} }
      }
    }
    this._clearInterior25dGpuCache(deleteOnGpu);
    this.buffers = {};
    this._shipGpuCache = Object.create(null);
    this._shipGpuCacheRev = -1;
    this._skinTexCache = Object.create(null);
    this.program = null;
    this.fresnelProgram = null;
    this.shipSkinProgram = null;
    this.shipCreaseProgram = null;
    this.interior25dProgram = null;
    this._fresnelEnabled = false;
    this._shipSkinEnabled = false;
    this._interior25dProgramEnabled = false;
    this._anisoExt = null;
    this.gl = null;
    this.isWebGL = false;
  };

  Renderer3D.prototype._handleContextLost = function (e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (this._disposed) return;
    this._contextLost = true;
    this._contextLostCount++;
    // GL object handles are invalid after context loss; drop local refs without deleting on dead context.
    this._releaseGlObjects(false);
    this.isFallback2D = true;
    if (!this.ctx2d && this.canvas && typeof this.canvas.getContext === 'function') {
      try { this.ctx2d = this.canvas.getContext('2d'); } catch (e2d) { this.ctx2d = null; }
    }
    this._fallbackOnLabelCanvas = (!this.ctx2d && Boolean(this.labelCtx));
    this._needsResize = true;
    this.render();
  };

  Renderer3D.prototype._handleContextRestored = function () {
    if (this._disposed) return;
    this._contextLost = false;
    this._contextRestoredCount++;
    this.isFallback2D = false;
    this._fallbackOnLabelCanvas = false;
    this._releaseGlObjects(false);
    this._initContext();
    this._needsResize = true;
    if (this.resize()) {
      this._uploadStaticBuffers();
      this.render();
    }
  };

  Renderer3D.prototype.dispose = function () {
    if (this._disposed) return;
    this._disposed = true;
    if (this._resizeObserver) {
      try { this._resizeObserver.disconnect(); } catch (eRo) {}
      this._resizeObserver = null;
    }
    if (typeof window !== 'undefined' && this._boundWindowResize && typeof window.removeEventListener === 'function') {
      window.removeEventListener('resize', this._boundWindowResize);
    }
    if (this.canvas && typeof this.canvas.removeEventListener === 'function') {
      if (this._boundContextLost) this.canvas.removeEventListener('webglcontextlost', this._boundContextLost, false);
      if (this._boundContextRestored) this.canvas.removeEventListener('webglcontextrestored', this._boundContextRestored, false);
    }
    this._releaseGlObjects(true);
    this._interior25dCache = Object.create(null);
    this._frameInterior25dDraw = null;
    this._frameMap25dDraw = null;
    this._frameTrack3dDraw = null;
    this._fallbackGridPos = null;
    this._fallbackGridCol = null;
    this._fallbackEnvLinePos = null;
    this._fallbackEnvLineCol = null;
    this._dynLinePosF32 = null;
    this._dynLineColF32 = null;
    this._dynShellLinePosF32 = null;
    this._dynShellLineColF32 = null;
    this._dynSolidTriPosF32 = null;
    this._dynSolidTriColF32 = null;
    this._dynTriPosF32 = null;
    this._dynTriColF32 = null;
    this._dynTrailPosF32 = null;
    this._dynTrailColF32 = null;
    this._dynFresnelPosF32 = null;
    this._dynFresnelNormF32 = null;
    this._dynFresnelColF32 = null;
    this._labelHitBoxes = [];
    this._markerHitBoxes = [];
  };

  Renderer3D.prototype._addPerfGuardReason = function (reason) {
    if (!this._perfGuard || !reason) return;
    if (this._perfGuard.reasons.indexOf(reason) < 0) {
      this._perfGuard.reasons.push(reason);
    }
  };

  Renderer3D.prototype._initContext = function () {
    var opts = { antialias: true, alpha: true, preserveDrawingBuffer: true };
    var gl = null;
    try {
      gl = this.canvas.getContext('webgl2', opts) ||
           this.canvas.getContext('webgl', opts) ||
           this.canvas.getContext('experimental-webgl', opts);
    } catch (e) {
      gl = null;
    }

    if (!gl) {
      this.isFallback2D = true;
      try { this.ctx2d = this.canvas.getContext('2d'); } catch (e2) { this.ctx2d = null; }
      this._fallbackOnLabelCanvas = (!this.ctx2d && Boolean(this.labelCtx));
      return;
    }

    this.gl = gl;
    this.isWebGL = true;
    this.isFallback2D = false;
    this._fallbackOnLabelCanvas = false;

    var vsSrc = [
      'attribute vec3 aPosition;',
      'attribute vec4 aColor;',
      'uniform mat4 uMvp;',
      'uniform float uPointSize;',
      'varying vec4 vColor;',
      'void main() {',
      '  gl_Position = uMvp * vec4(aPosition, 1.0);',
      '  gl_PointSize = uPointSize;',
      '  vColor = aColor;',
      '}'
    ].join('\n');

    var fsSrc = [
      'precision mediump float;',
      'varying vec4 vColor;',
      'void main() {',
      '  gl_FragColor = vColor;',
      '}'
    ].join('\n');

    this.program = createProgram(gl, vsSrc, fsSrc);
    this.aPosition = gl.getAttribLocation(this.program, 'aPosition');
    this.aColor = gl.getAttribLocation(this.program, 'aColor');
    this.uMvp = gl.getUniformLocation(this.program, 'uMvp');
    this.uPointSize = gl.getUniformLocation(this.program, 'uPointSize');

    this.buffers = {
      gridPos: gl.createBuffer(),
      gridCol: gl.createBuffer(),
      envLinePos: gl.createBuffer(),
      envLineCol: gl.createBuffer(),
      envTriPos: gl.createBuffer(),
      envTriCol: gl.createBuffer(),
      trailLinePos: gl.createBuffer(),
      trailLineCol: gl.createBuffer(),
      trailPtPos: gl.createBuffer(),
      trailPtCol: gl.createBuffer(),
      dynTrailPos: gl.createBuffer(),
      dynTrailCol: gl.createBuffer(),
      dynLinePos: gl.createBuffer(),
      dynLineCol: gl.createBuffer(),
      dynShellLinePos: gl.createBuffer(),
      dynShellLineCol: gl.createBuffer(),
      dynSolidTriPos: gl.createBuffer(),
      dynSolidTriCol: gl.createBuffer(),
      dynTriPos: gl.createBuffer(),
      dynTriCol: gl.createBuffer(),
      dynFresnelPos: gl.createBuffer(),
      dynFresnelNorm: gl.createBuffer(),
      dynFresnelCol: gl.createBuffer()
    };

    try {
      var fVsSrc = [
        'attribute vec3 aPosition;',
        'attribute vec3 aNormal;',
        'attribute vec4 aColor;',
        'uniform mat4 uMvp;',
        'varying vec3 vWorldPos;',
        'varying vec3 vNormal;',
        'varying vec4 vColor;',
        'void main() {',
        '  vWorldPos = aPosition;',
        '  vNormal = aNormal;',
        '  vColor = aColor;',
        '  gl_Position = uMvp * vec4(aPosition, 1.0);',
        '}'
      ].join('\n');
      var fFsSrc = [
        'precision mediump float;',
        'uniform vec3 uEyePos;',
        'uniform float uFresnelPow;',
        'uniform float uRimBoost;',
        'varying vec3 vWorldPos;',
        'varying vec3 vNormal;',
        'varying vec4 vColor;',
        'void main() {',
        '  vec3 n = normalize(vNormal);',
        '  vec3 v = normalize(uEyePos - vWorldPos);',
        '  float ndv = abs(dot(n, v));',
        '  float fres = pow(max(0.0, 1.0 - ndv), uFresnelPow);',
        '  float a = clamp(vColor.a * (0.28 + uRimBoost * fres), 0.0, 1.0);',
        '  gl_FragColor = vec4(vColor.rgb * (0.85 + 0.55 * fres), a);',
        '}'
      ].join('\n');
      this.fresnelProgram = createProgram(gl, fVsSrc, fFsSrc);
      this.faPosition = gl.getAttribLocation(this.fresnelProgram, 'aPosition');
      this.faNormal = gl.getAttribLocation(this.fresnelProgram, 'aNormal');
      this.faColor = gl.getAttribLocation(this.fresnelProgram, 'aColor');
      this.fuMvp = gl.getUniformLocation(this.fresnelProgram, 'uMvp');
      this.fuEyePos = gl.getUniformLocation(this.fresnelProgram, 'uEyePos');
      this.fuFresnelPow = gl.getUniformLocation(this.fresnelProgram, 'uFresnelPow');
      this.fuRimBoost = gl.getUniformLocation(this.fresnelProgram, 'uRimBoost');
      this._fresnelEnabled = true;
    } catch (eFres) {
      this.fresnelProgram = null;
      this._fresnelEnabled = false;
    }

    if (global.ScReplayShipSkins) {
      try {
        var Skins = global.ScReplayShipSkins;
        this.shipSkinProgram = createProgram(gl, Skins.SHIP_VS, Skins.SHIP_FS);
        this.saPos = gl.getAttribLocation(this.shipSkinProgram, 'aPos');
        this.saNormal = gl.getAttribLocation(this.shipSkinProgram, 'aNormal');
        this.saZone = gl.getAttribLocation(this.shipSkinProgram, 'aZone');
        this.saCavity = gl.getAttribLocation(this.shipSkinProgram, 'aCavity');
        var skNames = [
          'uMvp', 'uModel', 'uNormalMat', 'uTex', 'uTexMask', 'uTexScale', 'uEye',
          'uColPrimary', 'uColSecondary', 'uColAccent', 'uColTitanium', 'uColGunmetal',
          'uColTurret', 'uColBay', 'uColCanopy', 'uColCanopyRim', 'uColEngine',
          'uColMark', 'uColBrand', 'uRoughPrimary', 'uRoughSecondary', 'uMetalPrimary',
          'uRoughContrast', 'uMetallicAccent', 'uMarkAlpha', 'uBrandAlpha', 'uBoost', 'uIsLight'
        ];
        this.su = Object.create(null);
        for (var si = 0; si < skNames.length; si++) {
          this.su[skNames[si]] = gl.getUniformLocation(this.shipSkinProgram, skNames[si]);
        }
        this.shipCreaseProgram = createProgram(gl, Skins.CREASE_VS, Skins.CREASE_FS);
        this.caPos = gl.getAttribLocation(this.shipCreaseProgram, 'aPos');
        this.cuMvp = gl.getUniformLocation(this.shipCreaseProgram, 'uMvp');
        this.cuModel = gl.getUniformLocation(this.shipCreaseProgram, 'uModel');
        this.cuColor = gl.getUniformLocation(this.shipCreaseProgram, 'uColor');
        this._anisoExt = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic') || null;
        this._shipSkinEnabled = true;
      } catch (eSkin) {
        this.shipSkinProgram = null;
        this.shipCreaseProgram = null;
        this._shipSkinEnabled = false;
      }
    }

    try {
      var i25VsSrc = [
        'attribute vec3 aPosition;',
        'attribute vec4 aColor;',
        'uniform mat4 uMvp;',
        'uniform vec3 uIntOrigin;',
        'uniform float uAlphaMul;',
        'varying vec4 vColor;',
        'void main() {',
        '  gl_Position = uMvp * vec4(aPosition + uIntOrigin, 1.0);',
        '  vColor = vec4(aColor.rgb, aColor.a * uAlphaMul);',
        '}'
      ].join('\n');
      var i25FsSrc = [
        'precision mediump float;',
        'varying vec4 vColor;',
        'void main() {',
        '  gl_FragColor = vColor;',
        '}'
      ].join('\n');
      this.interior25dProgram = createProgram(gl, i25VsSrc, i25FsSrc);
      this.iaPosition = gl.getAttribLocation(this.interior25dProgram, 'aPosition');
      this.iaColor = gl.getAttribLocation(this.interior25dProgram, 'aColor');
      this.iuMvp = gl.getUniformLocation(this.interior25dProgram, 'uMvp');
      this.iuIntOrigin = gl.getUniformLocation(this.interior25dProgram, 'uIntOrigin');
      this.iuAlphaMul = gl.getUniformLocation(this.interior25dProgram, 'uAlphaMul');
      this._interior25dProgramEnabled = (this.iaPosition >= 0 && this.iaColor >= 0);
    } catch (eInt25) {
      this.interior25dProgram = null;
      this._interior25dProgramEnabled = false;
    }

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  };

  Renderer3D.prototype._bindInteractions = function () {
    var self = this;
    var dragging = false;
    var mode = 'orbit';
    var downX = 0;
    var downY = 0;
    var lastX = 0;
    var lastY = 0;

    this.canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    this.canvas.addEventListener('mousedown', function (e) {
      dragging = true;
      downX = e.clientX;
      downY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      mode = (e.button === 2 || e.shiftKey) ? 'pan' : 'orbit';
    });

    this.canvas.addEventListener('mousemove', function (e) {
      if (dragging) return;
      if (!self._lastMvp || !self.model || !self.model.localPositions) return;
      var nowHover = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      if (nowHover - (self._lastMouseHoverMs || 0) < 32) return;
      self._lastMouseHoverMs = nowHover;
      var rect = self.canvas.getBoundingClientRect();
      var mx = e.clientX - rect.left;
      var my = e.clientY - rect.top;
      var hitIdx = self._pickNearestTrailIndex(mx, my, 14);
      if (hitIdx !== self.hoverIndex) {
        self.setHoverIndex(hitIdx);
        if (typeof self.onTrailHover === 'function') self.onTrailHover(hitIdx);
      }
    });

    this.canvas.addEventListener('mouseleave', function () {
      if (self.hoverIndex !== null) {
        self.setHoverIndex(null);
        if (typeof self.onTrailHover === 'function') self.onTrailHover(null);
      }
    });

    window.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX;
      var dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (mode === 'orbit') {
        if (self.cameraMode === 'chase') {
          self.camera.chaseYawOffset -= dx * 0.007;
          self.camera.chasePitchOffset = Math.max(-1.0, Math.min(1.0, self.camera.chasePitchOffset + dy * 0.007));
        } else if (self.cameraMode === 'iso') {
          self.camera.yaw -= dx * 0.007;
          self.camera.pitch = Math.max(0.56, Math.min(1.08, self.camera.pitch + dy * 0.007));
        } else {
          self.camera.yaw -= dx * 0.007;
          self.camera.pitch = Math.max(-1.52, Math.min(1.52, self.camera.pitch + dy * 0.007));
        }
        if ((Math.abs(dx) > 0 || Math.abs(dy) > 0) && typeof self.onCameraOrbit === 'function') {
          self.onCameraOrbit();
        }
      } else {
        var eye = self._getEyePos();
        var fwd = normalize3([
          self.camera.target[0] - eye[0],
          self.camera.target[1] - eye[1],
          self.camera.target[2] - eye[2]
        ]);
        var right = normalize3(cross3(fwd, [0, 0, 1]));
        var up = normalize3(cross3(right, fwd));
        var scale = self.camera.distance * 0.0018;
        self.camera.target[0] -= (right[0] * dx - up[0] * dy) * scale;
        self.camera.target[1] -= (right[1] * dx - up[1] * dy) * scale;
        self.camera.target[2] -= (right[2] * dx - up[2] * dy) * scale;
        self.followTarget = false;
        if (self.onFollowChanged) self.onFollowChanged(false);
      }
      self.render();
    });

    window.addEventListener('mouseup', function (e) {
      if (dragging && e) {
        var moved = Math.hypot(e.clientX - downX, e.clientY - downY);
        if (moved < 4.5) {
          var rect = self.canvas.getBoundingClientRect();
          var cx = e.clientX - rect.left;
          var cy = e.clientY - rect.top;
          var handledClick = false;
          if (typeof self.onLabelClicked === 'function' && self._labelHitBoxes && self._labelHitBoxes.length) {
            for (var hi = 0; hi < self._labelHitBoxes.length; hi++) {
              var hb = self._labelHitBoxes[hi];
              if (!hb.isPov && cx >= hb.x1 && cx <= hb.x2 && cy >= hb.y1 && cy <= hb.y2) {
                self.onLabelClicked(hb.playerId);
                handledClick = true;
                break;
              }
            }
          }
          if (!handledClick && typeof self.onMarkerClicked === 'function' && self._markerHitBoxes && self._markerHitBoxes.length) {
            for (var mi = 0; mi < self._markerHitBoxes.length; mi++) {
              var mb = self._markerHitBoxes[mi];
              if (cx >= mb.x1 && cx <= mb.x2 && cy >= mb.y1 && cy <= mb.y2) {
                self.onMarkerClicked(mb.frameIndex, mb);
                handledClick = true;
                break;
              }
            }
          }
          if (!handledClick && typeof self.onTrailClick === 'function' && self._lastMvp) {
            var pIdx = self._pickNearestTrailIndex(cx, cy, 14);
            if (pIdx !== null) {
              self.onTrailClick(pIdx);
            }
          }
        }
      }
      dragging = false;
    });

    this.canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.autoFollowZoom = false;
      var factor = Math.exp(e.deltaY * 0.0012);
      if (self.cameraMode === 'duel') {
        self.camera.duelZoomScale = Math.max(0.25, Math.min(6.0, (self.camera.duelZoomScale || 1.0) * factor));
      }
      self.camera.distance = Math.max(0.5, Math.min(1e8, self.camera.distance * factor));
      self.render();
    }, { passive: false });
  };

  Renderer3D.prototype._getEyePos = function () {
    var cp = Math.cos(this.camera.pitch);
    var sp = Math.sin(this.camera.pitch);
    var cy = Math.cos(this.camera.yaw);
    var sy = Math.sin(this.camera.yaw);
    return [
      this.camera.target[0] + this.camera.distance * cp * cy,
      this.camera.target[1] + this.camera.distance * cp * sy,
      this.camera.target[2] + this.camera.distance * sp
    ];
  };

  Renderer3D.prototype.markResizeDirty = function () {
    this._needsResize = true;
  };

  Renderer3D.prototype._getThemeTokens = function () {
    var docEl = (typeof document !== 'undefined' && document.documentElement) ? document.documentElement : null;
    var themeKey = docEl ? (docEl.getAttribute('data-theme') || 'default') : 'default';
    if (this._themeTokKey === themeKey && this._themeTokCache) {
      return this._themeTokCache;
    }
    var readTok = function (name, fb) {
      try {
        if (docEl && typeof getComputedStyle === 'function') {
          var v = getComputedStyle(docEl).getPropertyValue(name);
          if (v && v.trim()) return v.trim();
        }
      } catch (e) {}
      return fb;
    };
    this._themeTokKey = themeKey;
    this._themeTokCache = {
      isColorblind: themeKey === 'colorblind',
      pov: readTok('--tac-pov', '#3EC8D6'),
      ally: readTok('--tac-ally', '#34D399'),
      target: readTok('--tac-target', '#EF4444'),
      shield: readTok('--tac-shield', '#7CC4FA'),
      accent: readTok('--accent-primary', '#E87A24'),
      overlay: readTok('--text-overlay', '#F9F8F5'),
      overlayBgStrong: readTok('--bg-overlay-strong', 'rgba(8, 9, 11, 0.90)')
    };
    return this._themeTokCache;
  };

  Renderer3D.prototype.resize = function () {
    if (this.canvas.classList && this.canvas.classList.contains('hidden')) {
      if (this.labelCtx && this.labelCanvas) {
        this.labelCtx.clearRect(0, 0, this.labelCanvas.width, this.labelCanvas.height);
      }
      return false;
    }
    if (!this._needsResize && this.canvas.width >= 2 && this.canvas.height >= 2) {
      return true;
    }
    var rect = this.canvas.getBoundingClientRect();
    if (!rect || rect.width < 2 || rect.height < 2) {
      if (this.labelCtx && this.labelCanvas) {
        this.labelCtx.clearRect(0, 0, this.labelCanvas.width, this.labelCanvas.height);
      }
      return false;
    }
    var dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 2);
    var w = Math.max(1, Math.floor(rect.width * dpr));
    var h = Math.max(1, Math.floor(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (this.labelCanvas && (this.labelCanvas.width !== w || this.labelCanvas.height !== h)) {
      this.labelCanvas.width = w;
      this.labelCanvas.height = h;
    }
    if (this.gl) {
      this.gl.viewport(0, 0, w, h);
    }
    this._needsResize = false;
    return true;
  };

  Renderer3D.prototype.setHoverIndex = function (idx) {
    var next = (typeof idx === 'number' && isFinite(idx) && idx >= 0) ? Math.floor(idx) : null;
    if (this.hoverIndex === next) return;
    this.hoverIndex = next;
    this.render();
  };

  Renderer3D.prototype.setDprCap = function (cap) {
    var next = (typeof cap === 'number' && isFinite(cap) && cap >= 0.5) ? Math.min(2, cap) : 2;
    if (this.dprCap === next) return;
    this.dprCap = next;
    this._needsResize = true;
    this.render();
  };

  Renderer3D.prototype.getViewportScaleInfo = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 2);
    var cssH = Math.max(1, (this.canvas.height || 1) / dpr);
    var dist = Math.max(0.5, this.camera ? this.camera.distance : 40);
    var fovDegS = (this.cameraMode === 'iso') ? 26 : 50;
    var visHeightM = 2 * dist * Math.tan((fovDegS * 0.5) * Math.PI / 180);
    var cssPpm = cssH / Math.max(1e-4, visHeightM);
    var steps = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 5000000, 10000000];
    var targetPx = 88;
    var bestM = steps[0];
    var bestErr = Infinity;
    for (var i = 0; i < steps.length; i++) {
      var px = steps[i] * cssPpm;
      if (px >= 42 && px <= 132) {
        var err = Math.abs(px - targetPx);
        if (err < bestErr) { bestErr = err; bestM = steps[i]; }
      }
    }
    if (!isFinite(bestErr)) {
      bestM = steps[steps.length - 1];
      for (var j = 0; j < steps.length; j++) {
        if (steps[j] * cssPpm >= 42) { bestM = steps[j]; break; }
      }
    }
    var barCssPx = Math.max(24, Math.min(132, Math.round(bestM * cssPpm)));
    var lbl;
    if (bestM >= 1e9) lbl = (bestM / 1e9).toFixed(0) + 'M km';
    else if (bestM >= 1e6) lbl = (bestM / 1e3).toFixed(0) + ' km';
    else if (bestM >= 1000) lbl = (bestM / 1000).toFixed(bestM % 1000 === 0 ? 0 : 1) + ' km';
    else if (bestM < 1) lbl = bestM.toFixed(1) + ' m';
    else lbl = Math.round(bestM) + ' m';
    return { barMeters: bestM, barCssPx: barCssPx, label: lbl, cssPpm: cssPpm, mode: '3d' };
  };

  Renderer3D.prototype.setModel = function (dataset, model, refit) {
    if (this.dataset !== dataset || !model || model.frameName !== 'SHIP_LOCAL') {
      this.shipZFilter = null;
    }
    this.dataset = dataset;
    this.model = model;
    this._winTrailCacheKey = null;
    this._winTrailCachedResult = null;
    this._uploadStaticBuffers();
    if (refit) {
      this.fitCamera();
      if (this.followTarget && model && model.bounds && model.bounds.radius > 25000) {
        this.recenterOnPlayer();
        return;
      }
    }
    this.render();
  };

  Renderer3D.prototype.setPrimarySample = function (sample) {
    this.primarySample = sample || null;
  };

  Renderer3D.prototype.setFrameIndex = function (idx) {
    this.currentIndex = idx;
    this.render();
  };

  Renderer3D.prototype.setFollowTarget = function (follow) {
    this.followTarget = Boolean(follow);
    if (this.followTarget) this.autoFollowZoom = true;
    this.render();
  };

  Renderer3D.prototype.setCamConvention = function (conv) {
    this.camConvention = conv || 'ang3';
    this.render();
  };

  Renderer3D.prototype.setShowVelocityVector = function (show) {
    this.showVelocityVector = Boolean(show);
    this.render();
  };

  Renderer3D.prototype.setShowCombatFx = function (show) {
    this.showCombatFx = Boolean(show);
    this.render();
  };

  Renderer3D.prototype.setShowWeaponArcs = function (show) {
    this.showWeaponArcs = Boolean(show);
    this.render();
  };

  Renderer3D.prototype.setShowFovCone = function (show) {
    this.showFovCone = Boolean(show);
    this.fovScope = this.showFovCone ? (this.fovScope === 'off' ? 'all' : this.fovScope) : 'off';
    this.render();
  };

  Renderer3D.prototype.setFovScope = function (scope) {
    if (scope !== 'all' && scope !== 'pov_target' && scope !== 'pov' && scope !== 'off') return;
    this.fovScope = scope;
    this.showFovCone = (scope !== 'off');
    this.render();
  };

  Renderer3D.prototype.setTrailScope = function (scope) {
    if (scope !== 'all' && scope !== 'pov_target') return;
    this.trailScope = scope;
    this._winTrailCacheKey = null;
    this._winTrailCachedResult = null;
    this._uploadStaticBuffers();
    this.render();
  };

  Renderer3D.prototype.setGhostIntervalSec = function (sec) {
    var v = Number(sec);
    this.ghostIntervalSec = (isFinite(v) && v > 0) ? v : 0;
    this.render();
  };

  Renderer3D.prototype.setShowGVision = function (show) {
    this.showGVision = Boolean(show);
    this.render();
  };

  Renderer3D.prototype.setShowLabels3d = function (show) {
    this.showLabels3d = Boolean(show);
    this.render();
  };

  Renderer3D.prototype.setShowShipModels = function (show) {
    this.showShipModels = Boolean(show);
    this.render();
  };

  Renderer3D.prototype.setShipStylePreset = function (styleId) {
    if (styleId !== 'apsil_signature' && styleId !== 'tactical_iff' && styleId !== 'fleet_livery') return;
    this.shipStylePreset = styleId;
    this.render();
  };

  Renderer3D.prototype.setShipSignatureFinish = function (finishId) {
    var Skins = global.ScReplayShipSkins;
    if (!Skins || !Skins.SIGNATURE_FINISHES || !Skins.SIGNATURE_FINISHES[finishId]) return;
    this.shipSignatureFinish = finishId;
    this.render();
  };

  Renderer3D.prototype._resolveShipIffRole = function (isPov, team) {
    if (isPov) return 'pov';
    if (team === 'enemy') return 'hostile';
    if (team === 'ally') return 'ally';
    return 'neutral';
  };

  Renderer3D.prototype._getOrCreateSkinTexPair = function (patternId) {
    var gl = this.gl;
    var Skins = global.ScReplayShipSkins;
    if (!gl || !Skins) return null;
    if (this._skinTexCache[patternId]) return this._skinTexCache[patternId];
    var pair = Skins.generateProceduralTexturePair(patternId);
    var maxAniso = this._anisoExt ? Math.min(4, gl.getParameter(this._anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1) : 1;
    var self = this;
    function uploadCanvas(cv) {
      var tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      if (self._anisoExt && maxAniso > 1) {
        gl.texParameterf(gl.TEXTURE_2D, self._anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
      }
      return tex;
    }
    var rec = { albedo: uploadCanvas(pair.albedo), mask: uploadCanvas(pair.mask) };
    gl.bindTexture(gl.TEXTURE_2D, null);
    this._skinTexCache[patternId] = rec;
    return rec;
  };

  Renderer3D.prototype._clearShipGpuCache = function () {
    var gl = this.gl;
    var keys = Object.keys(this._shipGpuCache);
    if (gl) {
      for (var i = 0; i < keys.length; i++) {
        var entry = this._shipGpuCache[keys[i]];
        if (!entry) continue;
        if (entry.posBuf) gl.deleteBuffer(entry.posBuf);
        if (entry.normBuf) gl.deleteBuffer(entry.normBuf);
        if (entry.zoneBuf) gl.deleteBuffer(entry.zoneBuf);
        if (entry.cavBuf) gl.deleteBuffer(entry.cavBuf);
        if (entry.creaseBuf) gl.deleteBuffer(entry.creaseBuf);
      }
    }
    this._shipGpuCache = Object.create(null);
  };

  Renderer3D.prototype._getOrBuildShipGpu = function (modelKey, def) {
    var gl = this.gl;
    if (!gl || !def || !def.verts || !def.tris) return null;
    var rev = (global.ScReplayShipModels && typeof global.ScReplayShipModels.getRevision === 'function')
      ? global.ScReplayShipModels.getRevision() : 0;
    if (rev !== this._shipGpuCacheRev) {
      this._clearShipGpuCache();
      this._shipGpuCacheRev = rev;
    }
    var cacheKey = modelKey + '|' + def.vertCount + '|' + def.triCount;
    if (this._shipGpuCache[cacheKey]) return this._shipGpuCache[cacheKey];

    var v = def.verts;
    var t = def.tris;
    var fn = def.faceNormals;
    var zones = def.zones;
    var mats = def.mats || [];
    var vc = def.vertCount || Math.floor(v.length / 3);
    var tc = def.triCount;
    var resolvedZones = zones;
    if (!resolvedZones || resolvedZones.length < tc) {
      resolvedZones = new Uint8Array(tc);
      for (var zi = 0; zi < tc; zi++) {
        resolvedZones[zi] = (mats[zi] === 1) ? 1 : (mats[zi] === 2 ? 2 : (mats[zi] === 3 ? 7 : 0));
      }
    }
    var geom = (global.ScReplayShipSkins && typeof global.ScReplayShipSkins.computeSmoothNormalsAndCavity === 'function')
      ? global.ScReplayShipSkins.computeSmoothNormalsAndCavity(v, t, fn, resolvedZones, vc, tc, 0.84)
      : null;
    var posArr, normArr, zoneArr, cavArr;
    if (geom) {
      posArr = geom.posArr;
      normArr = geom.normArr;
      zoneArr = geom.zoneArr;
      cavArr = geom.cavArr;
    } else {
      posArr = new Float32Array(tc * 9);
      normArr = new Float32Array(tc * 9);
      zoneArr = new Float32Array(tc * 3);
      cavArr = new Float32Array(tc * 3);
      cavArr.fill(0.5);
      for (var i = 0; i < tc; i++) {
        var i0 = t[i * 3], i1 = t[i * 3 + 1], i2 = t[i * 3 + 2];
        var pBase = i * 9;
        posArr[pBase]     = v[i0 * 3]; posArr[pBase + 1] = v[i0 * 3 + 1]; posArr[pBase + 2] = v[i0 * 3 + 2];
        posArr[pBase + 3] = v[i1 * 3]; posArr[pBase + 4] = v[i1 * 3 + 1]; posArr[pBase + 5] = v[i1 * 3 + 2];
        posArr[pBase + 6] = v[i2 * 3]; posArr[pBase + 7] = v[i2 * 3 + 1]; posArr[pBase + 8] = v[i2 * 3 + 2];
        var fnx = fn[i * 3], fny = fn[i * 3 + 1], fnz = fn[i * 3 + 2];
        normArr[pBase]     = fnx; normArr[pBase + 1] = fny; normArr[pBase + 2] = fnz;
        normArr[pBase + 3] = fnx; normArr[pBase + 4] = fny; normArr[pBase + 5] = fnz;
        normArr[pBase + 6] = fnx; normArr[pBase + 7] = fny; normArr[pBase + 8] = fnz;
        var zVal = resolvedZones[i] || 0;
        var zBase = i * 3;
        zoneArr[zBase] = zVal; zoneArr[zBase + 1] = zVal; zoneArr[zBase + 2] = zVal;
      }
    }

    var ce = def.creaseEdges || [];
    var creaseCount = Math.floor(ce.length / 2);
    var creaseArr = null;
    if (creaseCount > 0) {
      creaseArr = new Float32Array(creaseCount * 6);
      for (var c = 0; c < creaseCount; c++) {
        var ea = ce[c * 2], eb = ce[c * 2 + 1];
        var cb = c * 6;
        creaseArr[cb]     = v[ea * 3]; creaseArr[cb + 1] = v[ea * 3 + 1]; creaseArr[cb + 2] = v[ea * 3 + 2];
        creaseArr[cb + 3] = v[eb * 3]; creaseArr[cb + 4] = v[eb * 3 + 1]; creaseArr[cb + 5] = v[eb * 3 + 2];
      }
    }

    function mkBuf(f32) {
      var b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, f32, gl.STATIC_DRAW);
      return b;
    }

    var entry = {
      posBuf: mkBuf(posArr),
      normBuf: mkBuf(normArr),
      zoneBuf: mkBuf(zoneArr),
      cavBuf: mkBuf(cavArr),
      vertCount: tc * 3,
      creaseBuf: creaseArr ? mkBuf(creaseArr) : null,
      creaseVertCount: creaseCount * 2,
      creaseAlphaMul: tc >= 1600 ? 0.84 : 1.0
    };
    this._shipGpuCache[cacheKey] = entry;
    return entry;
  };

  Renderer3D.prototype._evictInterior25dGpuEntry = function (evKey, deleteOnGpu) {
    if (!this._interior25dGpuCache || !this._interior25dGpuCache[evKey]) return false;
    var gl = this.gl;
    var entry = this._interior25dGpuCache[evKey];
    if (deleteOnGpu && gl) {
      if (entry.triBuf) {
        try { gl.deleteBuffer(entry.triBuf); } catch (eTb) {}
        this._interior25dGpuDeleteCount++;
        this._interior25dGpuBufferCount = Math.max(0, this._interior25dGpuBufferCount - 1);
      }
      if (entry.lineBuf) {
        try { gl.deleteBuffer(entry.lineBuf); } catch (eLb) {}
        this._interior25dGpuDeleteCount++;
        this._interior25dGpuBufferCount = Math.max(0, this._interior25dGpuBufferCount - 1);
      }
    }
    delete this._interior25dGpuCache[evKey];
    this._interior25dGpuEntryCount = Math.max(0, this._interior25dGpuEntryCount - 1);
    return true;
  };

  Renderer3D.prototype._evictLruInterior25dGpuIfNeeded = function (targetMax) {
    var cap = Math.max(1, targetMax || this._interior25dGpuMaxEntries || 4);
    while (this._interior25dGpuEntryCount > cap) {
      var keys = Object.keys(this._interior25dGpuCache);
      if (!keys.length) break;
      var oldestKey = null;
      var oldestTick = Infinity;
      for (var i = 0; i < keys.length; i++) {
        var e = this._interior25dGpuCache[keys[i]];
        var tk = (e && typeof e.lastUsedTick === 'number') ? e.lastUsedTick : 0;
        if (tk < oldestTick) {
          oldestTick = tk;
          oldestKey = keys[i];
        }
      }
      if (!oldestKey) break;
      if (this._evictInterior25dGpuEntry(oldestKey, true)) {
        this._interior25dGpuEvictionCount++;
      } else {
        break;
      }
    }
  };

  Renderer3D.prototype.setInteriorVramBudget = function (maxEntries) {
    var n = Math.max(1, Math.min(16, Math.floor(Number(maxEntries) || 4)));
    this._interior25dGpuMaxEntries = n;
    this._evictLruInterior25dGpuIfNeeded(n);
    return n;
  };

  Renderer3D.prototype.setActiveMap25d = function (mapObj, skipRender) {
    this.activeMap25d = (mapObj && typeof mapObj === 'object' && Array.isArray(mapObj.decks)) ? mapObj : null;
    if (!skipRender) this.render();
  };

  Renderer3D.prototype.setActiveTrack3d = function (trackObj, skipRender) {
    this.activeTrack3d = (trackObj && typeof trackObj === 'object') ? trackObj : null;
    if (!skipRender) this.render();
  };

  Renderer3D.prototype._clearInterior25dGpuCache = function (deleteOnGpu) {
    var gl = this.gl;
    var keys = this._interior25dGpuCache ? Object.keys(this._interior25dGpuCache) : [];
    if (deleteOnGpu && gl) {
      for (var i = 0; i < keys.length; i++) {
        var entry = this._interior25dGpuCache[keys[i]];
        if (!entry) continue;
        if (entry.triBuf) {
          try { gl.deleteBuffer(entry.triBuf); } catch (eTb) {}
          this._interior25dGpuDeleteCount++;
        }
        if (entry.lineBuf) {
          try { gl.deleteBuffer(entry.lineBuf); } catch (eLb) {}
          this._interior25dGpuDeleteCount++;
        }
      }
    }
    this._interior25dGpuCache = Object.create(null);
    this._interior25dGpuBufferCount = 0;
    this._interior25dGpuEntryCount = 0;
  };

  Renderer3D.prototype._ensureInterior25dGpu = function (lazyInt) {
    var gl = this.gl;
    if (!gl || this.isFallback2D || !this._interior25dProgramEnabled || !this.interior25dProgram || !lazyInt) {
      return null;
    }
    var existing = this._interior25dGpuCache[lazyInt.cacheKey];
    if (existing) {
      existing.lastUsedTick = ++this._interior25dGpuLruTick;
      return existing;
    }

    // Bounded VRAM LRU eviction (DEC-03 B): keep at most _interior25dGpuMaxEntries active GPU entries
    var maxCap = Math.max(1, this._interior25dGpuMaxEntries || 4);
    if (this._interior25dGpuEntryCount >= maxCap) {
      this._evictLruInterior25dGpuIfNeeded(maxCap - 1);
    }

    var triBuf = null;
    var lineBuf = null;
    if (lazyInt.triData && lazyInt.triData.length > 0) {
      triBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
      gl.bufferData(gl.ARRAY_BUFFER, lazyInt.triData, gl.STATIC_DRAW);
      this._interior25dGpuBufferCount++;
    }
    if (lazyInt.lineData && lazyInt.lineData.length > 0) {
      lineBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
      gl.bufferData(gl.ARRAY_BUFFER, lazyInt.lineData, gl.STATIC_DRAW);
      this._interior25dGpuBufferCount++;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this._interior25dGpuUploadCount++;
    this._interior25dGpuEntryCount++;
    var entry = {
      cacheKey: lazyInt.cacheKey,
      lastUsedTick: ++this._interior25dGpuLruTick,
      triBuf: triBuf,
      triVertTotal: lazyInt.triVertTotal,
      lineBuf: lineBuf,
      lineVertTotal: lazyInt.lineVertTotal
    };
    this._interior25dGpuCache[lazyInt.cacheKey] = entry;
    return entry;
  };

  Renderer3D.prototype._drawStaticVboJob = function (gl, mvp, job, pass) {
    if (!job || !job.lazyInt) return;
    var gpu = this._ensureInterior25dGpu(job.lazyInt);
    if (!gpu) return;
    var isLines = (pass === 'lines');
    var buf = isLines ? gpu.lineBuf : gpu.triBuf;
    if (!buf) return;

    var decks = job.lazyInt.decks;
    var alphas = job.deckAlphas;
    gl.depthMask(false);
    gl.useProgram(this.interior25dProgram);
    gl.uniformMatrix4fv(this.iuMvp, false, mvp);
    gl.uniform3f(this.iuIntOrigin, job.intOrigin[0], job.intOrigin[1], job.intOrigin[2]);

    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(this.iaPosition);
    gl.vertexAttribPointer(this.iaPosition, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(this.iaColor);
    gl.vertexAttribPointer(this.iaColor, 4, gl.FLOAT, false, 28, 12);

    var mode = isLines ? gl.LINES : gl.TRIANGLES;
    for (var d = 0; d < decks.length; d++) {
      var dk = decks[d];
      var count = isLines ? dk.lineVertCount : dk.triVertCount;
      if (count <= 0) continue;
      var first = isLines ? dk.lineFirst : dk.triFirst;
      gl.uniform1f(this.iuAlphaMul, alphas ? alphas[d] : 1.0);
      gl.drawArrays(mode, first, count);
      if (job.kind === 'map') {
        if (isLines) this._lastMap25dLineVertCount += count;
        else this._lastMap25dTriVertCount += count;
      } else if (job.kind === 'track') {
        if (isLines) this._lastTrack3dLineVertCount += count;
        else this._lastTrack3dTriVertCount += count;
      } else {
        this._lastInterior25dVboDrawCalls++;
        if (isLines) this._lastInterior25dLineVertCount += count;
        else this._lastInterior25dTriVertCount += count;
      }
    }

    gl.disableVertexAttribArray(this.iaPosition);
    gl.disableVertexAttribArray(this.iaColor);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.uMvp, false, mvp);
    gl.uniform1f(this.uPointSize, 6.0);
    gl.depthMask(true);
  };

  Renderer3D.prototype._drawInterior25dWebGL = function (gl, mvp, pass) {
    if (this._frameInterior25dDraw) this._drawStaticVboJob(gl, mvp, this._frameInterior25dDraw, pass);
    if (this._frameMap25dDraw) this._drawStaticVboJob(gl, mvp, this._frameMap25dDraw, pass);
    if (this._frameTrack3dDraw) this._drawStaticVboJob(gl, mvp, this._frameTrack3dDraw, pass);
  };

  Renderer3D.prototype._getOrLazyBuildInterior25d = function (intObj, fallbackScaleM) {
    if (!intObj || !intObj.key) return null;
    var rev = (global.ScReplayShipModels && typeof global.ScReplayShipModels.getRevision === 'function')
      ? global.ScReplayShipModels.getRevision() : 0;
    if (rev !== this._interior25dCacheRev) {
      this._clearInterior25dGpuCache(true);
      this._interior25dCache = Object.create(null);
      this._interior25dCacheRev = rev;
    }
    var intScaleM = (typeof intObj.norm_scale_m === 'number' && isFinite(intObj.norm_scale_m) && intObj.norm_scale_m > 0)
      ? intObj.norm_scale_m
      : ((typeof intObj.length_m === 'number' && isFinite(intObj.length_m) && intObj.length_m > 0)
          ? intObj.length_m
          : ((typeof fallbackScaleM === 'number' && isFinite(fallbackScaleM) && fallbackScaleM > 0) ? fallbackScaleM : 40.0));
    var cacheKey = intObj.key + '|' + intScaleM.toFixed(2);
    if (this._interior25dCache[cacheKey]) {
      return this._interior25dCache[cacheKey];
    }
    var originOffsetM = [0, 0, 0];
    if (Array.isArray(intObj.origin_offset_m) && intObj.origin_offset_m.length >= 3 &&
        isFinite(intObj.origin_offset_m[0]) && isFinite(intObj.origin_offset_m[1]) && isFinite(intObj.origin_offset_m[2])) {
      originOffsetM = [intObj.origin_offset_m[0], intObj.origin_offset_m[1], intObj.origin_offset_m[2]];
    }

    var triFloats = [];
    var lineFloats = [];
    function emitTriV(x, y, z, r, g, b, a) {
      triFloats.push(x, y, z, r, g, b, a);
    }
    function emitLineSeg(ax, ay, az, bx, by, bz, r, g, b, a) {
      lineFloats.push(ax, ay, az, r, g, b, a, bx, by, bz, r, g, b, a);
    }
    function ptInTri2DLocal(px, py, ax, ay, bx, by, cx, cy) {
      var c1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
      var c2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
      var c3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
      return c1 >= -1e-7 && c2 >= -1e-7 && c3 >= -1e-7;
    }
    function triangulatePoly2D(points) {
      if (!Array.isArray(points) || points.length < 3) return [];
      var verts = [];
      for (var i = 0; i < points.length; i++) {
        var pt = points[i];
        if (!Array.isArray(pt) || pt.length < 2) continue;
        if (verts.length > 0) {
          var prev = points[verts[verts.length - 1]];
          if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 1e-6) continue;
        }
        verts.push(i);
      }
      if (verts.length > 1) {
        var f0 = points[verts[0]], l0 = points[verts[verts.length - 1]];
        if (Math.hypot(f0[0] - l0[0], f0[1] - l0[1]) < 1e-6) verts.pop();
      }
      if (verts.length < 3) return [];
      if (verts.length === 3) return [verts[0], verts[1], verts[2]];
      var area2 = 0;
      for (var ai = 0; ai < verts.length; ai++) {
        var a0 = points[verts[ai]], a1 = points[verts[(ai + 1) % verts.length]];
        area2 += a0[0] * a1[1] - a1[0] * a0[1];
      }
      if (area2 < 0) verts.reverse();
      var work = verts.slice(), tris = [], guard = work.length * work.length + 16;
      while (work.length > 3 && guard-- > 0) {
        var found = false, m = work.length;
        for (var k = 0; k < m; k++) {
          var ip = work[(k - 1 + m) % m], ic = work[k], ix = work[(k + 1) % m];
          var pa = points[ip], pb = points[ic], pc = points[ix];
          if ((pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0]) <= 1e-7) continue;
          var hasIn = false;
          for (var j = 0; j < m; j++) {
            var ti = work[j];
            if (ti === ip || ti === ic || ti === ix) continue;
            var tp = points[ti];
            if (ptInTri2DLocal(tp[0], tp[1], pa[0], pa[1], pb[0], pb[1], pc[0], pc[1])) { hasIn = true; break; }
          }
          if (!hasIn) { tris.push(ip, ic, ix); work.splice(k, 1); found = true; break; }
        }
        if (!found) break;
      }
      if (work.length === 3) { tris.push(work[0], work[1], work[2]); return tris; }
      for (var ri = 1; ri < work.length - 1; ri++) tris.push(work[0], work[ri], work[ri + 1]);
      return tris;
    }
    function evalPortalVertexZ(pr, poly, vi, zStartM, zEndM) {
      if (Array.isArray(pr.vertex_z_m) && pr.vertex_z_m.length === poly.length && isFinite(pr.vertex_z_m[vi])) {
        return pr.vertex_z_m[vi];
      }
      if (Array.isArray(pr.slope_from) && pr.slope_from.length >= 2 && Array.isArray(pr.slope_to) && pr.slope_to.length >= 2) {
        var sx = pr.slope_to[0] - pr.slope_from[0];
        var sy = pr.slope_to[1] - pr.slope_from[1];
        var l2 = sx * sx + sy * sy;
        var t = l2 > 1e-6 ? (((poly[vi][0] - pr.slope_from[0]) * sx + (poly[vi][1] - pr.slope_from[1]) * sy) / l2) : 0;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        return zStartM + t * (zEndM - zStartM);
      }
      return zStartM + (vi / Math.max(1, poly.length - 1)) * (zEndM - zStartM);
    }

    var decks = [];
    var srcDecks = Array.isArray(intObj.decks) ? intObj.decks : [];
    for (var d = 0; d < srcDecks.length; d++) {
      var dk = srcDecks[d];
      if (!dk) continue;
      var zNorm = (typeof dk.z_norm === 'number' && isFinite(dk.z_norm)) ? dk.z_norm : 0;
      var z0M = (typeof dk.z_m === 'number' && isFinite(dk.z_m)) ? dk.z_m : (zNorm * intScaleM);
      var wallHM = (typeof dk.wall_h_m === 'number' && isFinite(dk.wall_h_m) && dk.wall_h_m > 0)
        ? dk.wall_h_m
        : Math.max(2.2, ((typeof dk.wall_h === 'number' && isFinite(dk.wall_h) && dk.wall_h > 0) ? dk.wall_h : 0.018) * intScaleM);
      var z1M = z0M + wallHM;

      var triFirst = triFloats.length / 7;
      var lineFirst = lineFloats.length / 7;
      var archEdgeCount = 0;

      var floors = Array.isArray(dk.floors) ? dk.floors : [];
      for (var f = 0; f < floors.length; f++) {
        var poly = floors[f];
        if (!Array.isArray(poly) || poly.length < 3) continue;
        var cx = 0, cy = 0;
        for (var pi = 0; pi < poly.length; pi++) { cx += poly[pi][0] * intScaleM; cy += poly[pi][1] * intScaleM; }
        cx /= poly.length; cy /= poly.length;
        for (var pj = 0; pj < poly.length; pj++) {
          var a = poly[pj], b = poly[(pj + 1) % poly.length];
          var ax = a[0] * intScaleM, ay = a[1] * intScaleM;
          var bx = b[0] * intScaleM, by = b[1] * intScaleM;
          emitTriV(cx, cy, z0M, 0.16, 0.24, 0.34, 0.18);
          emitTriV(ax, ay, z0M, 0.16, 0.24, 0.34, 0.18);
          emitTriV(bx, by, z0M, 0.16, 0.24, 0.34, 0.18);
          emitLineSeg(ax, ay, z0M + 0.03, bx, by, z0M + 0.03, 0.24, 0.78, 0.84, 0.44);
          archEdgeCount++;
        }
      }

      var walls = Array.isArray(dk.walls) ? dk.walls : [];
      var deckTypedWallCount = 0;
      var deckObstacleCount = 0;
      for (var w = 0; w < walls.length; w++) {
        var wlRaw = walls[w];
        var wKind = 'solid';
        var wPts = null;
        var wHM = wallHM;
        var wSillM = 0;
        if (Array.isArray(wlRaw)) {
          wPts = wlRaw;
        } else if (wlRaw && Array.isArray(wlRaw.points)) {
          wPts = wlRaw.points;
          wKind = wlRaw.kind || 'solid';
          if (typeof wlRaw.h_m === 'number' && isFinite(wlRaw.h_m) && wlRaw.h_m > 0) wHM = wlRaw.h_m;
          else if (wKind === 'railing') wHM = 1.05;
          if (typeof wlRaw.sill_h_m === 'number' && isFinite(wlRaw.sill_h_m) && wlRaw.sill_h_m >= 0) wSillM = wlRaw.sill_h_m;
          else if (wKind === 'window') wSillM = 1.0;
          deckTypedWallCount++;
        }
        if (!wPts || wPts.length < 2) continue;
        var wZ1 = z0M + wHM;
        var wSillZ = z0M + Math.min(wHM * 0.65, wSillM);
        for (var s = 0; s < wPts.length - 1; s++) {
          var p0 = wPts[s], p1 = wPts[s + 1];
          var p0x = p0[0] * intScaleM, p0y = p0[1] * intScaleM;
          var p1x = p1[0] * intScaleM, p1y = p1[1] * intScaleM;
          if (wKind === 'window') {
            if (wSillZ > z0M + 0.05) {
              emitTriV(p0x, p0y, z0M, 0.22, 0.36, 0.48, 0.28);
              emitTriV(p1x, p1y, z0M, 0.22, 0.36, 0.48, 0.28);
              emitTriV(p1x, p1y, wSillZ, 0.22, 0.36, 0.48, 0.28);
              emitTriV(p0x, p0y, z0M, 0.22, 0.36, 0.48, 0.28);
              emitTriV(p1x, p1y, wSillZ, 0.22, 0.36, 0.48, 0.28);
              emitTriV(p0x, p0y, wSillZ, 0.22, 0.36, 0.48, 0.28);
            }
            emitTriV(p0x, p0y, wSillZ, 0.34, 0.71, 0.91, 0.14);
            emitTriV(p1x, p1y, wSillZ, 0.34, 0.71, 0.91, 0.14);
            emitTriV(p1x, p1y, wZ1, 0.34, 0.71, 0.91, 0.14);
            emitTriV(p0x, p0y, wSillZ, 0.34, 0.71, 0.91, 0.14);
            emitTriV(p1x, p1y, wZ1, 0.34, 0.71, 0.91, 0.14);
            emitTriV(p0x, p0y, wZ1, 0.34, 0.71, 0.91, 0.14);
            emitLineSeg(p0x, p0y, wSillZ, p1x, p1y, wSillZ, 0.34, 0.82, 0.98, 0.85);
            emitLineSeg(p0x, p0y, wZ1, p1x, p1y, wZ1, 0.34, 0.82, 0.98, 0.85);
            emitLineSeg(p0x, p0y, z0M, p0x, p0y, wZ1, 0.34, 0.82, 0.98, 0.72);
            archEdgeCount += 3;
            if (s === wPts.length - 2) {
              emitLineSeg(p1x, p1y, z0M, p1x, p1y, wZ1, 0.34, 0.82, 0.98, 0.72);
              archEdgeCount++;
            }
          } else if (wKind === 'railing') {
            var zMidR = z0M + wHM * 0.52;
            emitTriV(p0x, p0y, z0M, 0.96, 0.72, 0.18, 0.08);
            emitTriV(p1x, p1y, z0M, 0.96, 0.72, 0.18, 0.08);
            emitTriV(p1x, p1y, wZ1, 0.96, 0.72, 0.18, 0.08);
            emitTriV(p0x, p0y, z0M, 0.96, 0.72, 0.18, 0.08);
            emitTriV(p1x, p1y, wZ1, 0.96, 0.72, 0.18, 0.08);
            emitTriV(p0x, p0y, wZ1, 0.96, 0.72, 0.18, 0.08);
            emitLineSeg(p0x, p0y, wZ1, p1x, p1y, wZ1, 0.96, 0.72, 0.18, 0.92);
            emitLineSeg(p0x, p0y, zMidR, p1x, p1y, zMidR, 0.96, 0.72, 0.18, 0.60);
            emitLineSeg(p0x, p0y, z0M, p0x, p0y, wZ1, 0.96, 0.72, 0.18, 0.78);
            archEdgeCount += 3;
            if (s === wPts.length - 2) {
              emitLineSeg(p1x, p1y, z0M, p1x, p1y, wZ1, 0.96, 0.72, 0.18, 0.78);
              archEdgeCount++;
            }
          } else {
            emitTriV(p0x, p0y, z0M, 0.22, 0.36, 0.48, 0.26);
            emitTriV(p1x, p1y, z0M, 0.22, 0.36, 0.48, 0.26);
            emitTriV(p1x, p1y, wZ1, 0.22, 0.36, 0.48, 0.26);
            emitTriV(p0x, p0y, z0M, 0.22, 0.36, 0.48, 0.26);
            emitTriV(p1x, p1y, wZ1, 0.22, 0.36, 0.48, 0.26);
            emitTriV(p0x, p0y, wZ1, 0.22, 0.36, 0.48, 0.26);
            emitLineSeg(p0x, p0y, wZ1, p1x, p1y, wZ1, 0.24, 0.80, 0.86, 0.76);
            archEdgeCount++;
            emitLineSeg(p0x, p0y, z0M, p0x, p0y, wZ1, 0.24, 0.80, 0.86, 0.76);
            archEdgeCount++;
            if (s === wPts.length - 2) {
              emitLineSeg(p1x, p1y, z0M, p1x, p1y, wZ1, 0.24, 0.80, 0.86, 0.76);
              archEdgeCount++;
            }
          }
        }
      }

      // Wave 4: Obstacles (low_cover / high_cover / pillar / crate / prop)
      var srcObs = Array.isArray(dk.obstacles) ? dk.obstacles : [];
      for (var oi = 0; oi < srcObs.length; oi++) {
        var ob = srcObs[oi];
        if (!ob) continue;
        var isHighOb = (ob.kind === 'high_cover' || ob.kind === 'pillar');
        var obZ0 = z0M + ((typeof ob.z_base_m === 'number' && isFinite(ob.z_base_m)) ? ob.z_base_m : 0);
        var obH = (typeof ob.h_m === 'number' && isFinite(ob.h_m) && ob.h_m > 0) ? ob.h_m : (isHighOb ? 2.2 : 1.1);
        var obZ1 = obZ0 + obH;
        var oRing = null;
        var oPoly = Array.isArray(ob.polygon) ? ob.polygon : (Array.isArray(ob.footprint) ? ob.footprint : null);
        if (oPoly && oPoly.length >= 3) {
          oRing = oPoly.map(function (pt) { return [pt[0] * intScaleM, pt[1] * intScaleM]; });
        } else if (isFinite(ob.x) && isFinite(ob.y)) {
          var ohw = ((typeof ob.w === 'number' && ob.w > 0 ? ob.w : 0.03) * intScaleM) * 0.5;
          var ohd = ((typeof ob.d === 'number' && ob.d > 0 ? ob.d : 0.025) * intScaleM) * 0.5;
          var oRad = ((typeof ob.yaw_deg === 'number' && isFinite(ob.yaw_deg)) ? ob.yaw_deg : 0) * Math.PI / 180;
          var oCs = Math.cos(oRad), oSn = Math.sin(oRad);
          var ocx0 = ob.x * intScaleM, ocy0 = ob.y * intScaleM;
          var oCnr = [[-ohw, -ohd], [ohw, -ohd], [ohw, ohd], [-ohw, ohd]];
          oRing = oCnr.map(function (c) { return [ocx0 + c[0] * oCs - c[1] * oSn, ocy0 + c[0] * oSn + c[1] * oCs]; });
        }
        if (!oRing || oRing.length < 3) continue;
        deckObstacleCount++;
        var ofCol = isHighOb ? [0.22, 0.48, 0.68, 0.36] : [0.92, 0.62, 0.14, 0.34];
        var oeCol = isHighOb ? [0.38, 0.78, 0.96, 0.88] : [0.98, 0.76, 0.24, 0.90];
        var rCx = 0, rCy = 0;
        for (var rpi = 0; rpi < oRing.length; rpi++) { rCx += oRing[rpi][0]; rCy += oRing[rpi][1]; }
        rCx /= oRing.length; rCy /= oRing.length;
        for (var rpk = 0; rpk < oRing.length; rpk++) {
          var ra = oRing[rpk], rb = oRing[(rpk + 1) % oRing.length];
          emitTriV(rCx, rCy, obZ1, ofCol[0], ofCol[1], ofCol[2], ofCol[3] + 0.08);
          emitTriV(ra[0], ra[1], obZ1, ofCol[0], ofCol[1], ofCol[2], ofCol[3] + 0.08);
          emitTriV(rb[0], rb[1], obZ1, ofCol[0], ofCol[1], ofCol[2], ofCol[3] + 0.08);
          emitTriV(ra[0], ra[1], obZ0, ofCol[0], ofCol[1], ofCol[2], ofCol[3]);
          emitTriV(rb[0], rb[1], obZ0, ofCol[0], ofCol[1], ofCol[2], ofCol[3]);
          emitTriV(rb[0], rb[1], obZ1, ofCol[0], ofCol[1], ofCol[2], ofCol[3]);
          emitTriV(ra[0], ra[1], obZ0, ofCol[0], ofCol[1], ofCol[2], ofCol[3]);
          emitTriV(rb[0], rb[1], obZ1, ofCol[0], ofCol[1], ofCol[2], ofCol[3]);
          emitTriV(ra[0], ra[1], obZ1, ofCol[0], ofCol[1], ofCol[2], ofCol[3]);
          emitLineSeg(ra[0], ra[1], obZ1, rb[0], rb[1], obZ1, oeCol[0], oeCol[1], oeCol[2], oeCol[3]);
          emitLineSeg(ra[0], ra[1], obZ0, ra[0], ra[1], obZ1, oeCol[0], oeCol[1], oeCol[2], oeCol[3] * 0.85);
          archEdgeCount += 2;
        }
      }

      var portalsOut = [];
      var srcPortals = Array.isArray(dk.portals) ? dk.portals : [];
      for (var po = 0; po < srcPortals.length; po++) {
        var pr = srcPortals[po];
        if (!pr) continue;
        if (Array.isArray(pr.polygon) && pr.polygon.length >= 3) {
          var rpPoly = pr.polygon;
          var rCx = 0, rCy = 0;
          for (var rpci = 0; rpci < rpPoly.length; rpci++) { rCx += rpPoly[rpci][0] * intScaleM; rCy += rpPoly[rpci][1] * intScaleM; }
          rCx /= rpPoly.length; rCy /= rpPoly.length;
          portalsOut.push({ type: pr.type, label: pr.label, xM: rCx, yM: rCy });
          var zStartM = (typeof pr.z_start_m === 'number' && isFinite(pr.z_start_m)) ? pr.z_start_m : z0M;
          var zEndM = z1M;
          if (typeof pr.z_end_m === 'number' && isFinite(pr.z_end_m)) {
            zEndM = pr.z_end_m;
          } else if (pr.target_deck_id) {
            for (var tdi = 0; tdi < srcDecks.length; tdi++) {
              if (srcDecks[tdi] && srcDecks[tdi].id === pr.target_deck_id) {
                var td = srcDecks[tdi];
                zEndM = (typeof td.z_m === 'number' && isFinite(td.z_m)) ? td.z_m : (((typeof td.z_norm === 'number' && isFinite(td.z_norm)) ? td.z_norm : 0) * intScaleM);
                break;
              }
            }
          }
          var rpScaled = [];
          var rpZs = [];
          for (var rpi2 = 0; rpi2 < rpPoly.length; rpi2++) {
            rpScaled.push([rpPoly[rpi2][0] * intScaleM, rpPoly[rpi2][1] * intScaleM]);
            rpZs.push(evalPortalVertexZ(pr, rpPoly, rpi2, zStartM, zEndM));
          }
          var rpTris = triangulatePoly2D(rpScaled);
          for (var rti = 0; rti + 2 < rpTris.length; rti += 3) {
            var i0 = rpTris[rti], i1 = rpTris[rti + 1], i2 = rpTris[rti + 2];
            emitTriV(rpScaled[i0][0], rpScaled[i0][1], rpZs[i0] + 0.04, 0.16, 0.78, 0.48, 0.46);
            emitTriV(rpScaled[i1][0], rpScaled[i1][1], rpZs[i1] + 0.04, 0.16, 0.78, 0.48, 0.46);
            emitTriV(rpScaled[i2][0], rpScaled[i2][1], rpZs[i2] + 0.04, 0.16, 0.78, 0.48, 0.46);
          }
          for (var rei = 0; rei < rpScaled.length; rei++) {
            var rne = (rei + 1) % rpScaled.length;
            emitLineSeg(rpScaled[rei][0], rpScaled[rei][1], rpZs[rei] + 0.05, rpScaled[rne][0], rpScaled[rne][1], rpZs[rne] + 0.05, 0.24, 0.92, 0.58, 0.95);
            emitLineSeg(rpScaled[rei][0], rpScaled[rei][1], z0M, rpScaled[rei][0], rpScaled[rei][1], rpZs[rei] + 0.05, 0.20, 0.78, 0.48, 0.52);
            archEdgeCount += 2;
          }
          continue;
        }
        if (!isFinite(pr.x) || !isFinite(pr.y)) continue;
        var pxM = pr.x * intScaleM, pyM = pr.y * intScaleM;
        portalsOut.push({ type: pr.type, label: pr.label, xM: pxM, yM: pyM });
        var prRad = (pr.type === 'elevator' || pr.type === 'stairs') ? 1.15 : (pr.type === 'airlock' ? 0.95 : 0.60);
        var pzBot = z0M + 0.05;
        var pzTop = (pr.type === 'elevator' || pr.type === 'ladder') ? (z1M + 1.20) : (pr.type === 'airlock' || pr.type === 'stairs' ? z1M : Math.min(z1M, z0M + 2.20));
        var prCol = pr.type === 'elevator' ? [0.24, 0.80, 0.88] : (pr.type === 'stairs' || pr.type === 'ladder' || pr.type === 'ramp' ? [0.75, 0.52, 0.98] : (pr.type === 'airlock' ? [0.95, 0.62, 0.14] : [0.0, 0.68, 0.48]));
        var ringBot = [
          [pxM + prRad, pyM, pzBot], [pxM, pyM + prRad, pzBot],
          [pxM - prRad, pyM, pzBot], [pxM, pyM - prRad, pzBot]
        ];
        var ringTop = [
          [pxM + prRad, pyM, pzTop], [pxM, pyM + prRad, pzTop],
          [pxM - prRad, pyM, pzTop], [pxM, pyM - prRad, pzTop]
        ];
        for (var rk = 0; rk < 4; rk++) {
          var rnk = (rk + 1) % 4;
          emitLineSeg(ringBot[rk][0], ringBot[rk][1], ringBot[rk][2], ringBot[rnk][0], ringBot[rnk][1], ringBot[rnk][2], prCol[0], prCol[1], prCol[2], 0.88);
          emitLineSeg(ringTop[rk][0], ringTop[rk][1], ringTop[rk][2], ringTop[rnk][0], ringTop[rnk][1], ringTop[rnk][2], prCol[0], prCol[1], prCol[2], 0.88);
          emitLineSeg(ringBot[rk][0], ringBot[rk][1], ringBot[rk][2], ringTop[rk][0], ringTop[rk][1], ringTop[rk][2], prCol[0], prCol[1], prCol[2], 0.72);
        }
        if (pr.type === 'stairs' || pr.type === 'ramp') {
          emitLineSeg(pxM - prRad, pyM - prRad, pzBot, pxM + prRad, pyM + prRad, pzTop, prCol[0], prCol[1], prCol[2], 0.95);
        } else if (pr.type === 'ladder') {
          for (var lr = 1; lr <= 4; lr++) {
            var lz = pzBot + (pzTop - pzBot) * (lr / 5);
            emitLineSeg(pxM - prRad * 0.6, pyM, lz, pxM + prRad * 0.6, pyM, lz, prCol[0], prCol[1], prCol[2], 0.95);
          }
        }
      }

      // Objectives (Star Marine capture/spawn zones)
      var srcObj = Array.isArray(dk.objectives) ? dk.objectives : [];
      for (var obi = 0; obi < srcObj.length; obi++) {
        var obj = srcObj[obi];
        if (!obj || !isFinite(obj.x) || !isFinite(obj.y)) continue;
        var oxM = obj.x * intScaleM, oyM = obj.y * intScaleM;
        var oRadM = (typeof obj.radius_m === 'number' && obj.radius_m > 0) ? obj.radius_m : 2.5;
        var oCol = obj.kind === 'spawn' ? [0.34, 0.71, 0.91] : [0.96, 0.62, 0.14];
        for (var ok = 0; ok < 16; ok++) {
          var oa0 = (ok / 16) * Math.PI * 2, oa1 = ((ok + 1) / 16) * Math.PI * 2;
          emitLineSeg(oxM + Math.cos(oa0) * oRadM, oyM + Math.sin(oa0) * oRadM, z0M + 0.08, oxM + Math.cos(oa1) * oRadM, oyM + Math.sin(oa1) * oRadM, z0M + 0.08, oCol[0], oCol[1], oCol[2], 0.90);
        }
        emitLineSeg(oxM, oyM, z0M + 0.08, oxM, oyM, z1M + 0.6, oCol[0], oCol[1], oCol[2], 0.85);
      }

      var stationsOut = [];
      var srcStations = Array.isArray(dk.stations) ? dk.stations : [];
      for (var st = 0; st < srcStations.length; st++) {
        var stn = srcStations[st];
        if (!stn || !isFinite(stn.x) || !isFinite(stn.y)) continue;
        var sxM = stn.x * intScaleM, syM = stn.y * intScaleM, szM = z0M + 0.06;
        stationsOut.push({ kind: stn.kind, label: stn.label, xM: sxM, yM: syM });
        var stRad = stn.kind === 'medbed' ? 0.75 : 0.50;
        var sCol = stn.kind === 'pilot' ? [0.24, 0.80, 0.88, 0.88]
          : (stn.kind === 'medbed' ? [0.20, 0.84, 0.60, 0.88]
            : (stn.kind === 'turret' ? [0.96, 0.62, 0.14, 0.88]
              : [0.92, 0.74, 0.36, 0.72]));
        for (var sk = 0; sk < 12; sk++) {
          var a0 = (sk / 12) * Math.PI * 2;
          var a1 = ((sk + 1) / 12) * Math.PI * 2;
          emitLineSeg(
            sxM + Math.cos(a0) * stRad, syM + Math.sin(a0) * stRad, szM,
            sxM + Math.cos(a1) * stRad, syM + Math.sin(a1) * stRad, szM,
            sCol[0], sCol[1], sCol[2], sCol[3]
          );
        }
      }

      var calloutsOut = [];
      var srcCallouts = Array.isArray(dk.callouts) ? dk.callouts : [];
      for (var ci = 0; ci < srcCallouts.length; ci++) {
        var cal = srcCallouts[ci];
        if (!cal || !cal.label || !isFinite(cal.x) || !isFinite(cal.y)) continue;
        calloutsOut.push({ label: cal.label, xM: cal.x * intScaleM, yM: cal.y * intScaleM, nx: cal.x });
      }

      var triVertCount = (triFloats.length / 7) - triFirst;
      var lineVertCount = (lineFloats.length / 7) - lineFirst;
      decks.push({
        id: dk.id || ('deck_' + d),
        label: dk.label || ('Deck ' + (d + 1)),
        z0M: z0M,
        z1M: z1M,
        wallHM: wallHM,
        z_m: z0M,
        triFirst: triFirst,
        triVertCount: triVertCount,
        lineFirst: lineFirst,
        lineVertCount: lineVertCount,
        archEdgeCount: archEdgeCount,
        typedWallCount: deckTypedWallCount,
        obstacleCount: deckObstacleCount,
        portals: portalsOut,
        stations: stationsOut,
        callouts: calloutsOut
      });
    }
    var totalTypedWalls = 0, totalObstacles = 0;
    for (var tc = 0; tc < decks.length; tc++) {
      totalTypedWalls += decks[tc].typedWallCount || 0;
      totalObstacles += decks[tc].obstacleCount || 0;
    }
    var triData = new Float32Array(triFloats);
    var lineData = new Float32Array(lineFloats);
    var built = {
      cacheKey: cacheKey,
      key: intObj.key,
      intScaleM: intScaleM,
      originOffsetM: originOffsetM,
      decks: decks,
      typedWallCount: totalTypedWalls,
      obstacleCount: totalObstacles,
      triData: triData,
      triVertTotal: triData.length / 7,
      lineData: lineData,
      lineVertTotal: lineData.length / 7
    };
    this._interior25dCache[cacheKey] = built;
    this._interiorLazyLoadCount++;
    return built;
  };

  Renderer3D.prototype._worldPtToModel3 = function (wx, wy, wz) {
    var mOrig = (this.model && this.model.origin) ? this.model.origin : { x: 0, y: 0, z: 0 };
    var dx = wx - (mOrig.x || 0), dy = wy - (mOrig.y || 0), dz = wz - (mOrig.z || 0);
    var enu = this.model ? this.model.enuBasis : null;
    if (enu && global.ScReplayParser && typeof global.ScReplayParser.rotateVecToEnu === 'function') {
      var rv = global.ScReplayParser.rotateVecToEnu({ x: dx, y: dy, z: dz }, enu);
      return [rv.x, rv.y, rv.z];
    }
    return [dx, dy, dz];
  };

  Renderer3D.prototype._modelBasisCacheSig = function () {
    var o = (this.model && this.model.origin) ? this.model.origin : { x: 0, y: 0, z: 0 };
    var e = (this.model && this.model.enuBasis && this.model.enuBasis.up) ? this.model.enuBasis.up : null;
    return (o.x || 0).toFixed(1) + ',' + (o.y || 0).toFixed(1) + ',' + (o.z || 0).toFixed(1) +
      (e ? ('|' + e[0].toFixed(3) + ',' + e[1].toFixed(3) + ',' + e[2].toFixed(3)) : '');
  };

  Renderer3D.prototype._getOrLazyBuildMap25d = function (mapObj) {
    if (!mapObj || !Array.isArray(mapObj.decks) || !mapObj.decks.length) return null;
    var key = mapObj.key || mapObj.id || 'map25d';
    var cacheKey = 'map25d:' + key + '|' + this._modelBasisCacheSig();
    if (this._interior25dCache[cacheKey]) return this._interior25dCache[cacheKey];

    var scaleM = (mapObj.coord_unit === 'meters') ? 1.0 : ((typeof mapObj.norm_scale_m === 'number' && mapObj.norm_scale_m > 0) ? mapObj.norm_scale_m : 1.0);
    var origM = Array.isArray(mapObj.origin_m) && mapObj.origin_m.length >= 3 ? mapObj.origin_m : [0, 0, 0];
    var offM = Array.isArray(mapObj.offset_m) && mapObj.offset_m.length >= 3 ? mapObj.offset_m : [0, 0, 0];
    var baseX = origM[0] + offM[0], baseY = origM[1] + offM[1], baseZ = origM[2] + offM[2];
    var self = this;
    function xf(lx, ly, lz) {
      return self._worldPtToModel3(baseX + lx * scaleM, baseY + ly * scaleM, baseZ + lz);
    }

    var triFloats = [];
    var lineFloats = [];
    function emitTriP(p, r, g, b, a) { triFloats.push(p[0], p[1], p[2], r, g, b, a); }
    function emitSegP(a, b, r, g, b2, al) { lineFloats.push(a[0], a[1], a[2], r, g, b2, al, b[0], b[1], b[2], r, g, b2, al); }

    var decks = [];
    var totalTypedWalls = 0, totalObstacles = 0;
    for (var d = 0; d < mapObj.decks.length; d++) {
      var dk = mapObj.decks[d];
      if (!dk) continue;
      var z0M = (typeof dk.z_m === 'number' && isFinite(dk.z_m)) ? dk.z_m : ((dk.z_norm || 0) * scaleM);
      var wallHM = (typeof dk.wall_h_m === 'number' && dk.wall_h_m > 0) ? dk.wall_h_m : 3.2;
      var triFirst = triFloats.length / 7;
      var lineFirst = lineFloats.length / 7;

      var floors = Array.isArray(dk.floors) ? dk.floors : [];
      for (var f = 0; f < floors.length; f++) {
        var poly = floors[f];
        if (!Array.isArray(poly) || poly.length < 3) continue;
        var cx = 0, cy = 0;
        for (var pi = 0; pi < poly.length; pi++) { cx += poly[pi][0]; cy += poly[pi][1]; }
        cx /= poly.length; cy /= poly.length;
        var pC = xf(cx, cy, z0M);
        for (var pj = 0; pj < poly.length; pj++) {
          var a = poly[pj], b = poly[(pj + 1) % poly.length];
          var pA = xf(a[0], a[1], z0M), pB = xf(b[0], b[1], z0M);
          emitTriP(pC, 0.16, 0.24, 0.34, 0.20);
          emitTriP(pA, 0.16, 0.24, 0.34, 0.20);
          emitTriP(pB, 0.16, 0.24, 0.34, 0.20);
          emitSegP(xf(a[0], a[1], z0M + 0.03), xf(b[0], b[1], z0M + 0.03), 0.24, 0.78, 0.84, 0.46);
        }
      }

      var walls = Array.isArray(dk.walls) ? dk.walls : [];
      for (var w = 0; w < walls.length; w++) {
        var wr = walls[w];
        var wKind = Array.isArray(wr) ? 'solid' : ((wr && wr.kind) || 'solid');
        var wPts = Array.isArray(wr) ? wr : (wr && wr.points);
        if (!Array.isArray(wPts) || wPts.length < 2) continue;
        if (!Array.isArray(wr)) totalTypedWalls++;
        var wH = (!Array.isArray(wr) && typeof wr.h_m === 'number' && wr.h_m > 0) ? wr.h_m : (wKind === 'railing' ? 1.05 : wallHM);
        var wSill = (!Array.isArray(wr) && typeof wr.sill_h_m === 'number' && wr.sill_h_m >= 0) ? wr.sill_h_m : (wKind === 'window' ? 1.0 : 0);
        for (var s = 0; s < wPts.length - 1; s++) {
          var q0 = wPts[s], q1 = wPts[s + 1];
          var b0 = xf(q0[0], q0[1], z0M), b1 = xf(q1[0], q1[1], z0M);
          var t0 = xf(q0[0], q0[1], z0M + wH), t1 = xf(q1[0], q1[1], z0M + wH);
          if (wKind === 'window') {
            var s0 = xf(q0[0], q0[1], z0M + Math.min(wH * 0.65, wSill));
            var s1 = xf(q1[0], q1[1], z0M + Math.min(wH * 0.65, wSill));
            emitTriP(b0, 0.22, 0.36, 0.48, 0.28); emitTriP(b1, 0.22, 0.36, 0.48, 0.28); emitTriP(s1, 0.22, 0.36, 0.48, 0.28);
            emitTriP(b0, 0.22, 0.36, 0.48, 0.28); emitTriP(s1, 0.22, 0.36, 0.48, 0.28); emitTriP(s0, 0.22, 0.36, 0.48, 0.28);
            emitTriP(s0, 0.34, 0.71, 0.91, 0.14); emitTriP(s1, 0.34, 0.71, 0.91, 0.14); emitTriP(t1, 0.34, 0.71, 0.91, 0.14);
            emitTriP(s0, 0.34, 0.71, 0.91, 0.14); emitTriP(t1, 0.34, 0.71, 0.91, 0.14); emitTriP(t0, 0.34, 0.71, 0.91, 0.14);
            emitSegP(s0, s1, 0.34, 0.82, 0.98, 0.85); emitSegP(t0, t1, 0.34, 0.82, 0.98, 0.85); emitSegP(b0, t0, 0.34, 0.82, 0.98, 0.72);
            if (s === wPts.length - 2) emitSegP(b1, t1, 0.34, 0.82, 0.98, 0.72);
          } else if (wKind === 'railing') {
            var m0 = xf(q0[0], q0[1], z0M + wH * 0.52), m1 = xf(q1[0], q1[1], z0M + wH * 0.52);
            emitSegP(t0, t1, 0.96, 0.72, 0.18, 0.92); emitSegP(m0, m1, 0.96, 0.72, 0.18, 0.60); emitSegP(b0, t0, 0.96, 0.72, 0.18, 0.78);
            if (s === wPts.length - 2) emitSegP(b1, t1, 0.96, 0.72, 0.18, 0.78);
          } else {
            emitTriP(b0, 0.22, 0.36, 0.48, 0.28); emitTriP(b1, 0.22, 0.36, 0.48, 0.28); emitTriP(t1, 0.22, 0.36, 0.48, 0.28);
            emitTriP(b0, 0.22, 0.36, 0.48, 0.28); emitTriP(t1, 0.22, 0.36, 0.48, 0.28); emitTriP(t0, 0.22, 0.36, 0.48, 0.28);
            emitSegP(t0, t1, 0.24, 0.80, 0.86, 0.80); emitSegP(b0, t0, 0.24, 0.80, 0.86, 0.76);
            if (s === wPts.length - 2) emitSegP(b1, t1, 0.24, 0.80, 0.86, 0.76);
          }
        }
      }

      var srcObs = Array.isArray(dk.obstacles) ? dk.obstacles : [];
      for (var oi = 0; oi < srcObs.length; oi++) {
        var ob = srcObs[oi];
        if (!ob) continue;
        var isHigh = (ob.kind === 'high_cover' || ob.kind === 'pillar');
        var obZ0 = z0M + (typeof ob.z_base_m === 'number' ? ob.z_base_m : 0);
        var obZ1 = obZ0 + (typeof ob.h_m === 'number' && ob.h_m > 0 ? ob.h_m : (isHigh ? 2.2 : 1.1));
        var ring = null;
        var mPoly = Array.isArray(ob.polygon) ? ob.polygon : (Array.isArray(ob.footprint) ? ob.footprint : null);
        if (mPoly && mPoly.length >= 3) {
          ring = mPoly;
        } else if (isFinite(ob.x) && isFinite(ob.y)) {
          var hw = (ob.w || 1.6) * 0.5, hd = (ob.d || 1.2) * 0.5;
          var rad = (ob.yaw_deg || 0) * Math.PI / 180;
          var cs = Math.cos(rad), sn = Math.sin(rad);
          ring = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(function (c) {
            return [ob.x + c[0] * cs - c[1] * sn, ob.y + c[0] * sn + c[1] * cs];
          });
        }
        if (!ring || ring.length < 3) continue;
        totalObstacles++;
        var fc = isHigh ? [0.22, 0.48, 0.68, 0.38] : [0.92, 0.62, 0.14, 0.36];
        var ec = isHigh ? [0.38, 0.78, 0.96, 0.90] : [0.98, 0.76, 0.24, 0.92];
        var rcx = 0, rcy = 0;
        for (var rpi = 0; rpi < ring.length; rpi++) { rcx += ring[rpi][0]; rcy += ring[rpi][1]; }
        rcx /= ring.length; rcy /= ring.length;
        var topC = xf(rcx, rcy, obZ1);
        for (var rpk = 0; rpk < ring.length; rpk++) {
          var ra = ring[rpk], rb = ring[(rpk + 1) % ring.length];
          var ba = xf(ra[0], ra[1], obZ0), bb = xf(rb[0], rb[1], obZ0);
          var ta = xf(ra[0], ra[1], obZ1), tb = xf(rb[0], rb[1], obZ1);
          emitTriP(topC, fc[0], fc[1], fc[2], fc[3] + 0.08); emitTriP(ta, fc[0], fc[1], fc[2], fc[3] + 0.08); emitTriP(tb, fc[0], fc[1], fc[2], fc[3] + 0.08);
          emitTriP(ba, fc[0], fc[1], fc[2], fc[3]); emitTriP(bb, fc[0], fc[1], fc[2], fc[3]); emitTriP(tb, fc[0], fc[1], fc[2], fc[3]);
          emitTriP(ba, fc[0], fc[1], fc[2], fc[3]); emitTriP(tb, fc[0], fc[1], fc[2], fc[3]); emitTriP(ta, fc[0], fc[1], fc[2], fc[3]);
          emitSegP(ta, tb, ec[0], ec[1], ec[2], ec[3]);
          emitSegP(ba, ta, ec[0], ec[1], ec[2], ec[3] * 0.85);
        }
      }

      var calloutsOut = [];
      var srcObj = Array.isArray(dk.objectives) ? dk.objectives : [];
      for (var obi = 0; obi < srcObj.length; obi++) {
        var obj = srcObj[obi];
        if (!obj || !isFinite(obj.x) || !isFinite(obj.y)) continue;
        var orad = (typeof obj.radius_m === 'number' && obj.radius_m > 0) ? obj.radius_m : 2.5;
        var oc = obj.kind === 'spawn' ? [0.34, 0.71, 0.91] : [0.96, 0.62, 0.14];
        for (var ok = 0; ok < 16; ok++) {
          var a0 = (ok / 16) * Math.PI * 2, a1 = ((ok + 1) / 16) * Math.PI * 2;
          emitSegP(xf(obj.x + Math.cos(a0) * orad / scaleM, obj.y + Math.sin(a0) * orad / scaleM, z0M + 0.08),
            xf(obj.x + Math.cos(a1) * orad / scaleM, obj.y + Math.sin(a1) * orad / scaleM, z0M + 0.08), oc[0], oc[1], oc[2], 0.92);
        }
        emitSegP(xf(obj.x, obj.y, z0M + 0.08), xf(obj.x, obj.y, z0M + wallHM + 0.8), oc[0], oc[1], oc[2], 0.88);
        if (obj.label) {
          var op = xf(obj.x, obj.y, z0M + wallHM + 1.0);
          calloutsOut.push({ label: String(obj.label), x: op[0], y: op[1], z: op[2], nx: 0, priority: 1 });
        }
      }

      var srcCal = Array.isArray(dk.callouts) ? dk.callouts : [];
      for (var ci = 0; ci < srcCal.length; ci++) {
        var cal = srcCal[ci];
        if (!cal || !cal.label || !isFinite(cal.x) || !isFinite(cal.y)) continue;
        var cp = xf(cal.x, cal.y, z0M + wallHM + 0.35);
        calloutsOut.push({ label: String(cal.label), x: cp[0], y: cp[1], z: cp[2], nx: 0, priority: 2 });
      }

      var zRefModel = xf(0, 0, z0M)[2];
      decks.push({
        id: dk.id || ('floor_' + d),
        label: dk.label || ('Floor ' + (d + 1)),
        z0M: zRefModel,
        triFirst: triFirst,
        triVertCount: (triFloats.length / 7) - triFirst,
        lineFirst: lineFirst,
        lineVertCount: (lineFloats.length / 7) - lineFirst,
        callouts: calloutsOut
      });
    }

    var triData = new Float32Array(triFloats);
    var lineData = new Float32Array(lineFloats);
    var built = {
      cacheKey: cacheKey,
      key: key,
      decks: decks,
      typedWallCount: totalTypedWalls,
      obstacleCount: totalObstacles,
      triData: triData,
      triVertTotal: triData.length / 7,
      lineData: lineData,
      lineVertTotal: lineData.length / 7
    };
    this._interior25dCache[cacheKey] = built;
    return built;
  };

  Renderer3D.prototype._getOrLazyBuildTrack3d = function (trackObj) {
    if (!trackObj || typeof trackObj !== 'object') return null;
    var key = trackObj.key || trackObj.id || 'track3d';
    var isLight = Boolean(this._getThemeTokens && this._getThemeTokens().isLight);
    var cacheKey = 'track3d:' + key + '|' + this._modelBasisCacheSig() + '|' + (isLight ? 'L' : 'D');
    if (this._interior25dCache[cacheKey]) return this._interior25dCache[cacheKey];

    var offM = Array.isArray(trackObj.offset_m) && trackObj.offset_m.length >= 3 ? trackObj.offset_m : [0, 0, 0];
    var self = this;
    function xfW(p3) {
      return self._worldPtToModel3(p3[0] + (offM[0] || 0), p3[1] + (offM[1] || 0), p3[2] + (offM[2] || 0));
    }
    function xfDir(d3) {
      var v = { x: d3[0], y: d3[1], z: d3[2] };
      if (self.model && self.model.enuBasis && global.ScReplayParser && typeof global.ScReplayParser.rotateVecToEnu === 'function') {
        v = global.ScReplayParser.rotateVecToEnu(v, self.model.enuBasis);
      }
      var l = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) || 1;
      return [v.x / l, v.y / l, v.z / l];
    }

    var triFloats = [];
    var lineFloats = [];
    function emitTriP(p, r, g, b, a) { triFloats.push(p[0], p[1], p[2], r, g, b, a); }
    function emitSegP(a, b, r, g, b2, al) { lineFloats.push(a[0], a[1], a[2], r, g, b2, al, b[0], b[1], b[2], r, g, b2, al); }

    // 1. Corridor ribbon along centerline
    var cl = Array.isArray(trackObj.centerline) ? trackObj.centerline : [];
    var halfCor = Math.min(45, Math.max(12, ((trackObj.corridor_radius_m || 60) * 0.35)));
    if (cl.length >= 2) {
      var ptsM = cl.map(xfW);
      for (var i = 0; i < ptsM.length - 1; i++) {
        var a = ptsM[i], b = ptsM[i + 1];
        var dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        var dn = normalize3([dx, dy, dz]);
        var upR = Math.abs(dn[2]) > 0.92 ? [0, 1, 0] : [0, 0, 1];
        var rg = normalize3(cross3(dn, upR));
        var aL = [a[0] - rg[0] * halfCor, a[1] - rg[1] * halfCor, a[2] - rg[2] * halfCor];
        var aR = [a[0] + rg[0] * halfCor, a[1] + rg[1] * halfCor, a[2] + rg[2] * halfCor];
        var bL = [b[0] - rg[0] * halfCor, b[1] - rg[1] * halfCor, b[2] - rg[2] * halfCor];
        var bR = [b[0] + rg[0] * halfCor, b[1] + rg[1] * halfCor, b[2] + rg[2] * halfCor];
        emitTriP(aL, 0.22, 0.68, 0.84, 0.08); emitTriP(aR, 0.22, 0.68, 0.84, 0.08); emitTriP(bR, 0.22, 0.68, 0.84, 0.08);
        emitTriP(aL, 0.22, 0.68, 0.84, 0.08); emitTriP(bR, 0.22, 0.68, 0.84, 0.08); emitTriP(bL, 0.22, 0.68, 0.84, 0.08);
        emitSegP(a, b, 0.96, 0.62, 0.14, 0.45);
        emitSegP(aL, bL, 0.24, 0.78, 0.88, 0.36);
        emitSegP(aR, bR, 0.24, 0.78, 0.88, 0.36);
      }
    }

    // 2. Track checkpoint rings/arches
    var cps = Array.isArray(trackObj.checkpoints) ? trackObj.checkpoints : [];
    for (var ci = 0; ci < cps.length; ci++) {
      var cp = cps[ci];
      if (!cp || cp.hidden || !Array.isArray(cp.pos_m) || cp.pos_m.length < 3) continue;
      var cPos = xfW(cp.pos_m);
      var cDir = (Array.isArray(cp.normal) && cp.normal.length >= 3) ? xfDir(cp.normal) : [0, 1, 0];
      var upC = Math.abs(cDir[2]) > 0.92 ? [0, 1, 0] : [0, 0, 1];
      var rgC = normalize3(cross3(cDir, upC));
      var guC = normalize3(cross3(rgC, cDir));
      var rCp = Math.min(80, Math.max(18, (cp.radius_m || 45) * 0.65));
      var gCol = cp.type === 'start' ? [0.96, 0.62, 0.14] : (cp.type === 'sector' ? [0.34, 0.71, 0.91] : [0.18, 0.86, 0.72]);
      var segs = 16;
      for (var k = 0; k < segs; k++) {
        var th0 = (k / segs) * Math.PI * 2, th1 = ((k + 1) / segs) * Math.PI * 2;
        var p0 = [
          cPos[0] + (rgC[0] * Math.cos(th0) + guC[0] * Math.sin(th0)) * rCp,
          cPos[1] + (rgC[1] * Math.cos(th0) + guC[1] * Math.sin(th0)) * rCp,
          cPos[2] + (rgC[2] * Math.cos(th0) + guC[2] * Math.sin(th0)) * rCp
        ];
        var p1 = [
          cPos[0] + (rgC[0] * Math.cos(th1) + guC[0] * Math.sin(th1)) * rCp,
          cPos[1] + (rgC[1] * Math.cos(th1) + guC[1] * Math.sin(th1)) * rCp,
          cPos[2] + (rgC[2] * Math.cos(th1) + guC[2] * Math.sin(th1)) * rCp
        ];
        emitSegP(p0, p1, gCol[0], gCol[1], gCol[2], 0.88);
      }
    }

    // 3. Track coarse 3D obstacles (pylons / arches / walls / buildings / rocks)
    var obs = Array.isArray(trackObj.obstacles) ? trackObj.obstacles : [];
    for (var oi = 0; oi < obs.length; oi++) {
      var ob = obs[oi];
      if (!ob || !Array.isArray(ob.pos_m) || ob.pos_m.length < 3) continue;
      var sx = (Array.isArray(ob.size_m) && ob.size_m[0] > 0) ? ob.size_m[0] * 0.5 : (ob.radius_m || 8);
      var sy = (Array.isArray(ob.size_m) && ob.size_m[1] > 0) ? ob.size_m[1] * 0.5 : (ob.radius_m || 8);
      var sz = (Array.isArray(ob.size_m) && ob.size_m[2] > 0) ? ob.size_m[2] : (ob.height_m || 35);
      var yawR = (ob.yaw_deg || 0) * Math.PI / 180;
      var cs = Math.cos(yawR), sn = Math.sin(yawR);
      var baseC = [[-sx, -sy], [sx, -sy], [sx, sy], [-sx, sy]].map(function (c) {
        return [ob.pos_m[0] + c[0] * cs - c[1] * sn, ob.pos_m[1] + c[0] * sn + c[1] * cs];
      });
      var oc = ob.kind === 'pylon' ? [0.96, 0.56, 0.14] : [0.44, 0.56, 0.72];
      for (var k2 = 0; k2 < 4; k2++) {
        var ca = baseC[k2], cb = baseC[(k2 + 1) % 4];
        var ba = xfW([ca[0], ca[1], ob.pos_m[2]]), bb = xfW([cb[0], cb[1], ob.pos_m[2]]);
        var ta = xfW([ca[0], ca[1], ob.pos_m[2] + sz]), tb = xfW([cb[0], cb[1], ob.pos_m[2] + sz]);
        emitTriP(ba, oc[0], oc[1], oc[2], 0.24); emitTriP(bb, oc[0], oc[1], oc[2], 0.24); emitTriP(tb, oc[0], oc[1], oc[2], 0.24);
        emitTriP(ba, oc[0], oc[1], oc[2], 0.24); emitTriP(tb, oc[0], oc[1], oc[2], 0.24); emitTriP(ta, oc[0], oc[1], oc[2], 0.24);
        emitSegP(ta, tb, oc[0], oc[1], oc[2], 0.85);
        emitSegP(ba, ta, oc[0], oc[1], oc[2], 0.78);
      }
    }

    // 4. Optional coarse mesh_3d (0 UV bytes) — directional hemisphere shading + crease/border edges
    if (trackObj.mesh_3d && Array.isArray(trackObj.mesh_3d.verts) && Array.isArray(trackObj.mesh_3d.tris)) {
      var mv = trackObj.mesh_3d.verts, mt = trackObj.mesh_3d.tris;
      var vCount = Math.floor(mv.length / 3);
      var mPts = new Array(vCount);
      var minZ = Infinity, maxZ = -Infinity;
      for (var vi = 0; vi < vCount; vi++) {
        var mp = xfW([mv[vi * 3], mv[vi * 3 + 1], mv[vi * 3 + 2]]);
        mPts[vi] = mp;
        if (mp[2] < minZ) minZ = mp[2];
        if (mp[2] > maxZ) maxZ = mp[2];
      }
      var zSpan = (isFinite(minZ) && isFinite(maxZ)) ? (maxZ - minZ) : 0;
      var triCap = Math.floor(mt.length / 3);
      var fNorms = new Float32Array(triCap * 3);
      var edgeMap = new Map();
      var creaseHi = isLight ? [0.10, 0.30, 0.46, 0.68] : [0.50, 0.84, 0.96, 0.68];
      var creaseMid = isLight ? [0.18, 0.38, 0.54, 0.36] : [0.36, 0.68, 0.84, 0.36];
      var borderCol = isLight ? [0.14, 0.36, 0.52, 0.44] : [0.42, 0.76, 0.90, 0.44];
      var handleEdge = function (a, b, tIdx, nx, ny, nz) {
        var lo = a < b ? a : b;
        var hi = a < b ? b : a;
        var ek = lo * 16777216 + hi;
        var prev = edgeMap.get(ek);
        if (prev === undefined) {
          edgeMap.set(ek, tIdx);
        } else if (prev >= 0) {
          edgeMap.set(ek, -2);
          var pi = prev * 3;
          var dot = fNorms[pi] * nx + fNorms[pi + 1] * ny + fNorms[pi + 2] * nz;
          if (dot < 0.65) {
            emitSegP(mPts[a], mPts[b], creaseHi[0], creaseHi[1], creaseHi[2], creaseHi[3]);
          } else if (dot < 0.83) {
            emitSegP(mPts[a], mPts[b], creaseMid[0], creaseMid[1], creaseMid[2], creaseMid[3]);
          }
        }
      };
      for (var ti = 0, tIdx = 0; ti + 2 < mt.length; ti += 3, tIdx++) {
        var v0 = mt[ti], v1 = mt[ti + 1], v2 = mt[ti + 2];
        if (v0 < 0 || v1 < 0 || v2 < 0 || v0 >= vCount || v1 >= vCount || v2 >= vCount) continue;
        var p0m = mPts[v0], p1m = mPts[v1], p2m = mPts[v2];
        var nr = cross3(
          [p1m[0] - p0m[0], p1m[1] - p0m[1], p1m[2] - p0m[2]],
          [p2m[0] - p0m[0], p2m[1] - p0m[1], p2m[2] - p0m[2]]
        );
        var nLen = Math.hypot(nr[0], nr[1], nr[2]);
        if (!isFinite(nLen) || nLen < 1e-6) continue;
        var nx = nr[0] / nLen, ny = nr[1] / nLen, nz = nr[2] / nLen;
        fNorms[tIdx * 3] = nx;
        fNorms[tIdx * 3 + 1] = ny;
        fNorms[tIdx * 3 + 2] = nz;
        var nd1 = Math.abs(nx * 0.436 + ny * 0.349 + nz * 0.829);
        var nd2 = Math.abs(nx * -0.588 + ny * -0.481 + nz * 0.650);
        var upness = Math.abs(nz);
        var zFrac = zSpan > 1.0 ? Math.max(0, Math.min(1, ((p0m[2] + p1m[2] + p2m[2]) / 3 - minZ) / zSpan)) : 0.5;
        var shade = 0.44 + 0.44 * nd1 + 0.12 * nd2;
        var fr, fg, fb, fa;
        if (!isLight) {
          fr = Math.min(1, (0.20 + 0.16 * (1 - upness) + 0.08 * zFrac) * shade);
          fg = Math.min(1, (0.40 + 0.10 * (1 - upness) + 0.10 * zFrac) * shade);
          fb = Math.min(1, (0.56 + 0.08 * upness + 0.04 * zFrac) * shade);
          fa = 0.22 + 0.12 * (1 - upness);
        } else {
          fr = Math.min(1, (0.18 + 0.10 * (1 - upness)) * shade);
          fg = Math.min(1, (0.30 + 0.08 * zFrac) * shade);
          fb = Math.min(1, (0.44 + 0.08 * upness) * shade);
          fa = 0.20 + 0.10 * (1 - upness);
        }
        emitTriP(p0m, fr, fg, fb, fa);
        emitTriP(p1m, fr, fg, fb, fa);
        emitTriP(p2m, fr, fg, fb, fa);
        handleEdge(v0, v1, tIdx, nx, ny, nz);
        handleEdge(v1, v2, tIdx, nx, ny, nz);
        handleEdge(v2, v0, tIdx, nx, ny, nz);
      }
      edgeMap.forEach(function (val, ek) {
        if (val >= 0) {
          var lo = Math.floor(ek / 16777216);
          var hi = ek - lo * 16777216;
          emitSegP(mPts[lo], mPts[hi], borderCol[0], borderCol[1], borderCol[2], borderCol[3]);
        }
      });
    }

    var triData = new Float32Array(triFloats);
    var lineData = new Float32Array(lineFloats);
    var built = {
      cacheKey: cacheKey,
      key: key,
      decks: [{
        id: 'track_0',
        label: trackObj.name || key,
        triFirst: 0,
        triVertCount: triData.length / 7,
        lineFirst: 0,
        lineVertCount: lineData.length / 7
      }],
      triData: triData,
      triVertTotal: triData.length / 7,
      lineData: lineData,
      lineVertTotal: lineData.length / 7
    };
    this._interior25dCache[cacheKey] = built;
    return built;
  };

  Renderer3D.prototype._drawSkinnedShipsWebGL = function (gl, mvp, eye) {
    var list = this._frameShipDrawList;
    var Skins = global.ScReplayShipSkins;
    if (!this._shipSkinEnabled || !this.shipSkinProgram || !Skins || !list || list.length === 0) return;
    var isLight = (this._getThemeTokens && this._getThemeTokens().isLight) ? 1.0 : 0.0;
    var cb = Boolean(this._getThemeTokens && this._getThemeTokens().isColorblind);
    var modelMat = new Float32Array(16);
    var normMat = new Float32Array(9);
    var prepared = [];

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.0, 1.0);
    gl.useProgram(this.shipSkinProgram);
    gl.uniformMatrix4fv(this.su.uMvp, false, mvp);
    gl.uniform3f(this.su.uEye, eye[0], eye[1], eye[2]);
    gl.uniform1f(this.su.uIsLight, isLight);
    gl.uniform1i(this.su.uTex, 0);
    gl.uniform1i(this.su.uTexMask, 1);

    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var gpu = this._getOrBuildShipGpu(item.modelKey, item.def);
      if (!gpu) continue;
      var pal = Skins.resolveMaterialPalette(this.shipStylePreset, item.iffRole, cb, item.livery, item.mfrCode, this.shipSignatureFinish);
      var texPair = this._getOrCreateSkinTexPair(pal.texPattern);
      if (!texPair) continue;

      var sx = item.scales.sx * item.dispLen;
      var sy = item.dispLen;
      var sz = item.scales.sz * item.dispLen;
      var r = item.rgt, f = item.fwd, u = item.upv, o = item.origin;
      modelMat[0] = r[0] * sx; modelMat[1] = r[1] * sx; modelMat[2] = r[2] * sx; modelMat[3] = 0;
      modelMat[4] = f[0] * sy; modelMat[5] = f[1] * sy; modelMat[6] = f[2] * sy; modelMat[7] = 0;
      modelMat[8] = u[0] * sz; modelMat[9] = u[1] * sz; modelMat[10] = u[2] * sz; modelMat[11] = 0;
      modelMat[12] = o[0];     modelMat[13] = o[1];     modelMat[14] = o[2];     modelMat[15] = 1;

      var invSx = item.scales.sx > 0.01 ? (1.0 / item.scales.sx) : 1.0;
      var invSz = item.scales.sz > 0.01 ? (1.0 / item.scales.sz) : 1.0;
      normMat[0] = r[0] * invSx; normMat[1] = r[1] * invSx; normMat[2] = r[2] * invSx;
      normMat[3] = f[0];         normMat[4] = f[1];         normMat[5] = f[2];
      normMat[6] = u[0] * invSz; normMat[7] = u[1] * invSz; normMat[8] = u[2] * invSz;

      gl.uniformMatrix4fv(this.su.uModel, false, modelMat);
      gl.uniformMatrix3fv(this.su.uNormalMat, false, normMat);
      gl.uniform1f(this.su.uTexScale, pal.texScale);
      gl.uniform3fv(this.su.uColPrimary, pal.primary);
      gl.uniform3fv(this.su.uColSecondary, pal.secondary);
      gl.uniform3fv(this.su.uColAccent, pal.accent);
      gl.uniform3fv(this.su.uColTitanium, pal.titanium);
      gl.uniform3fv(this.su.uColGunmetal, pal.gunmetal);
      gl.uniform3fv(this.su.uColTurret, pal.turret);
      gl.uniform3fv(this.su.uColBay, pal.bay);
      gl.uniform3fv(this.su.uColCanopy, pal.canopy);
      gl.uniform3fv(this.su.uColCanopyRim, pal.canopyRim);
      gl.uniform3fv(this.su.uColEngine, pal.engine);
      gl.uniform3fv(this.su.uColMark, pal.markColor);
      gl.uniform3fv(this.su.uColBrand, pal.brandColor);
      gl.uniform1f(this.su.uRoughPrimary, pal.roughPrimary);
      gl.uniform1f(this.su.uRoughSecondary, pal.roughSecondary);
      gl.uniform1f(this.su.uMetalPrimary, pal.metalPrimary);
      gl.uniform1f(this.su.uRoughContrast, pal.roughContrast);
      gl.uniform1f(this.su.uMetallicAccent, pal.metallicAccent);
      gl.uniform1f(this.su.uMarkAlpha, pal.markAlpha);
      gl.uniform1f(this.su.uBrandAlpha, pal.brandAlpha);
      gl.uniform1f(this.su.uBoost, item.boostOn ? 1.0 : 0.0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texPair.albedo);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texPair.mask);

      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.posBuf);
      gl.enableVertexAttribArray(this.saPos);
      gl.vertexAttribPointer(this.saPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.normBuf);
      gl.enableVertexAttribArray(this.saNormal);
      gl.vertexAttribPointer(this.saNormal, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.zoneBuf);
      gl.enableVertexAttribArray(this.saZone);
      gl.vertexAttribPointer(this.saZone, 1, gl.FLOAT, false, 0, 0);
      if (this.saCavity >= 0 && gpu.cavBuf) {
        gl.bindBuffer(gl.ARRAY_BUFFER, gpu.cavBuf);
        gl.enableVertexAttribArray(this.saCavity);
        gl.vertexAttribPointer(this.saCavity, 1, gl.FLOAT, false, 0, 0);
      }

      gl.drawArrays(gl.TRIANGLES, 0, gpu.vertCount);
      this._lastSkinnedShipCount++;

      if (gpu.creaseBuf && gpu.creaseVertCount > 0) {
        prepared.push({ gpu: gpu, mat: new Float32Array(modelMat), col: pal.creaseColor, alpha: pal.creaseAlpha * (gpu.creaseAlphaMul || 1.0) });
      }
    }

    gl.disable(gl.POLYGON_OFFSET_FILL);
    if (this.saCavity >= 0) gl.disableVertexAttribArray(this.saCavity);
    gl.disableVertexAttribArray(this.saNormal);
    gl.disableVertexAttribArray(this.saZone);
    gl.disableVertexAttribArray(this.saPos);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (this.shipCreaseProgram && prepared.length > 0) {
      gl.useProgram(this.shipCreaseProgram);
      gl.uniformMatrix4fv(this.cuMvp, false, mvp);
      for (var c = 0; c < prepared.length; c++) {
        var pr = prepared[c];
        gl.uniformMatrix4fv(this.cuModel, false, pr.mat);
        gl.uniform4f(this.cuColor, pr.col[0], pr.col[1], pr.col[2], pr.alpha);
        gl.bindBuffer(gl.ARRAY_BUFFER, pr.gpu.creaseBuf);
        gl.enableVertexAttribArray(this.caPos);
        gl.vertexAttribPointer(this.caPos, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.LINES, 0, pr.gpu.creaseVertCount);
      }
      gl.disableVertexAttribArray(this.caPos);
    }

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.uMvp, false, mvp);
    gl.uniform1f(this.uPointSize, 6.0);
  };

  Renderer3D.prototype._wrapInteriorCalloutLines = function (ctx, txt, maxW) {
    var words = String(txt || '').trim().split(/\s+/);
    var lines = [];
    var cur = '';
    for (var i = 0; i < words.length; i++) {
      var test = cur ? (cur + ' ' + words[i]) : words[i];
      if (ctx.measureText(test).width <= maxW || !cur) {
        cur = test;
      } else {
        lines.push(cur);
        cur = words[i];
      }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, 3);
  };

  Renderer3D.prototype._renderInteriorCallouts = function (ctx, mvp, w, h, dpr) {
    this._lastInterior25dCalloutCount = 0;
    if (!this.showLabels3d || !this.model || (this.model.frameName !== 'SHIP_LOCAL' && !this._lastMap25dKey)) return;
    var list = this._lastInteriorCallouts;
    if (!Array.isArray(list) || list.length === 0) return;

    // Multi-deck capital & map callout filtering: active deck(s) only + camera distance LOD
    var farZoom = Boolean(this.camera && this.camera.distance > 180);
    var maxCallouts = farZoom ? 10 : 28;
    var filteredList = [];
    for (var fi = 0; fi < list.length; fi++) {
      var item = list[fi];
      if (!item || !item.label) continue;
      if (item.active === false) continue;
      if (farZoom && item.priority > 1 && filteredList.length >= maxCallouts) continue;
      filteredList.push(item);
      if (filteredList.length >= maxCallouts) break;
    }
    list = filteredList;
    if (!list.length) return;

    var toks = this._getThemeTokens();
    var isLight = Boolean(toks && toks.isLight);
    ctx.save();
    ctx.font = 'bold ' + Math.round(9.5 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
    var padX = 5 * dpr, padY = 3 * dpr, lineH = 11 * dpr;
    var pills = [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c || !c.label) continue;
      var p = this._project(mvp, c.x, c.y, c.z, w, h);
      if (!p || p[0] < 4 || p[0] > w - 4 || p[1] < 4 || p[1] > h - 4) continue;
      var maxW = (Math.abs(c.nx || 0) > 0.04 ? 68 : 104) * dpr;
      var lines = this._wrapInteriorCalloutLines(ctx, c.label, maxW);
      var twMax = 0;
      for (var li = 0; li < lines.length; li++) {
        var lw = ctx.measureText(lines[li]).width;
        if (lw > twMax) twMax = lw;
      }
      var bw = Math.ceil(twMax + padX * 2);
      var bh = Math.ceil(lines.length * lineH + padY * 2 - 1);
      var bx = Math.max(8 * dpr, Math.min(w - bw - 8 * dpr, p[0] - bw * 0.5));
      var by = Math.max(32 * dpr, Math.min(h - bh - 28 * dpr, p[1] - bh * 0.5));
      pills.push({ lines: lines, bx: bx, by: by, bw: bw, bh: bh, sx: p[0], sy: p[1], active: Boolean(c.active) });
    }

    var gap = 3 * dpr;
    for (var pass = 0; pass < 6; pass++) {
      for (var aIdx = 0; aIdx < pills.length; aIdx++) {
        for (var bIdx = aIdx + 1; bIdx < pills.length; bIdx++) {
          var pa = pills[aIdx], pb = pills[bIdx];
          var ox = Math.min(pa.bx + pa.bw, pb.bx + pb.bw) - Math.max(pa.bx, pb.bx);
          var oy = Math.min(pa.by + pa.bh, pb.by + pb.bh) - Math.max(pa.by, pb.by);
          if (ox > -gap && oy > -gap) {
            if (Math.abs(pa.sy - pb.sy) >= 12 * dpr) {
              var py = (oy + gap) * 0.5;
              if (pa.sy <= pb.sy) { pa.by -= py; pb.by += py; } else { pa.by += py; pb.by -= py; }
            } else {
              var px = (ox + gap) * 0.5;
              if (pa.sx <= pb.sx) { pa.bx -= px; pb.bx += px; } else { pa.bx += px; pb.bx -= px; }
            }
            pa.bx = Math.max(8 * dpr, Math.min(w - pa.bw - 8 * dpr, pa.bx));
            pb.bx = Math.max(8 * dpr, Math.min(w - pb.bw - 8 * dpr, pb.bx));
            pa.by = Math.max(32 * dpr, Math.min(h - pa.bh - 28 * dpr, pa.by));
            pb.by = Math.max(32 * dpr, Math.min(h - pb.bh - 28 * dpr, pb.by));
          }
        }
      }
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var pk = 0; pk < pills.length; pk++) {
      var pl = pills[pk];
      ctx.globalAlpha = pl.active ? 1.0 : 0.42;
      ctx.fillStyle = isLight ? 'rgba(245,247,250,0.92)' : 'rgba(10,12,16,0.82)';
      ctx.strokeStyle = pl.active ? 'rgba(245,158,11,0.82)' : 'rgba(148,163,184,0.45)';
      ctx.lineWidth = 1.1 * dpr;
      ctx.fillRect(pl.bx, pl.by, pl.bw, pl.bh);
      ctx.strokeRect(pl.bx, pl.by, pl.bw, pl.bh);
      ctx.fillStyle = isLight ? '#141923' : '#EDEBE6';
      for (var lk = 0; lk < pl.lines.length; lk++) {
        ctx.fillText(pl.lines[lk], pl.bx + pl.bw * 0.5, pl.by + padY + lineH * (lk + 0.5));
      }
      this._lastInterior25dCalloutCount++;
    }
    ctx.restore();
  };

  Renderer3D.prototype.setShowShipInteriorShell = function (show) {
    this.showShipInteriorShell = Boolean(show);
    this.shipShellMode = this.showShipInteriorShell ? (this.shipShellMode === 'cage' ? 'cage' : 'cutaway') : 'grid';
    this.render();
  };

  Renderer3D.prototype.setShipShellMode = function (mode) {
    if (mode !== 'cutaway' && mode !== 'cage' && mode !== 'grid') return;
    this.shipShellMode = mode;
    this.showShipInteriorShell = (mode !== 'grid');
    this.render();
  };

  Renderer3D.prototype.setFovStyle = function (style) {
    if (style !== 'auto' && style !== 'carpet' && style !== 'cone') return;
    this.fovStyle = style;
    this.render();
  };

  Renderer3D.prototype.setShipZFilter = function (zFilter) {
    this.shipZFilter = zFilter || null;
  };

  Renderer3D.prototype.rotateCameraYawStep = function (deg) {
    var rad = (Number(deg) || 0) * Math.PI / 180.0;
    if (this.cameraMode === 'chase') {
      this.camera.chaseYawOffset += rad;
    } else {
      this.camera.yaw += rad;
    }
    if (Math.abs(rad) > 1e-6 && typeof this.onCameraOrbit === 'function') {
      this.onCameraOrbit();
    }
    this.render();
  };

  Renderer3D.prototype.resetCameraView = function () {
    this.followTarget = true;
    this.autoFollowZoom = true;
    this.camera.chaseYawOffset = 0;
    this.camera.chasePitchOffset = 0;
    this.camera.duelZoomScale = 1.0;
    this._duelInitialized = false;
    this._chaseSmoothYaw = null;
    if (this.cameraMode === 'iso') {
      this.camera.pitch = 0.73;
      this.camera.yaw = -2.35;
    } else if (this.cameraMode === 'top') {
      this.camera.pitch = 1.50;
      this.camera.yaw = -Math.PI * 0.5;
    } else {
      this.camera.pitch = 0.48;
      this.camera.yaw = -2.25;
    }
    this.recenterOnPlayer();
  };

  Renderer3D.prototype.setShowEventLabels = function (show) {
    var next = Boolean(show);
    if (this.showEventLabels === next) return;
    this.showEventLabels = next;
    this.render();
  };

  Renderer3D.prototype.setShowEnvironmentFx = function (show) {
    var next = Boolean(show);
    if (this.showEnvironmentFx === next) return;
    this.showEnvironmentFx = next;
    this._uploadStaticEnvironmentBuffers();
    this.render();
  };

  Renderer3D.prototype.setFpsHeatmap = function (heatmap, enabled) {
    this.fpsHeatmap = heatmap || null;
    if (typeof enabled === 'boolean') this.showFpsHeatmap = enabled;
    this.render();
  };

  Renderer3D.prototype.setActiveKillSplashes = function (list, skipRender) {
    this.activeKillSplashes = (Array.isArray(list) && list.length > 0) ? list : null;
    if (!skipRender) this.render();
  };

  Renderer3D.prototype._uploadStaticEnvironmentBuffers = function (boundsOverride, baseZOverride) {
    var b = boundsOverride || this._getPreferredBounds('flight') || (this.model && this.model.bounds) || {
      centerX: 0, centerY: 0, centerZ: 0, minZ: -10, radius: 100, validPointCount: 0
    };
    var baseZ = (typeof baseZOverride === 'number' && isFinite(baseZOverride))
      ? baseZOverride
      : ((this.gridStats && isFinite(this.gridStats.baseZ)) ? this.gridStats.baseZ : 0);
    var tok = this._getThemeTokens();
    this._envThemeKey = tok.isColorblind ? 'colorblind' : 'default';

    if (!global.ScReplayEnvCatalog || typeof global.ScReplayEnvCatalog.resolveSceneEnvironment !== 'function') {
      this._sceneEnvInfo = null;
      this._envLineCount = 0;
      this._envTriCount = 0;
      return;
    }
    var envInfo = global.ScReplayEnvCatalog.resolveSceneEnvironment(this.dataset, this.model, b);
    this._sceneEnvInfo = envInfo;
    if (!this.showEnvironmentFx) {
      this._envLineCount = 0;
      this._envTriCount = 0;
      this._fallbackEnvLinePos = null;
      this._fallbackEnvLineCol = null;
      return;
    }
    var geom = global.ScReplayEnvCatalog.buildStaticEnvironmentGeometry(envInfo, b, baseZ, tok.isColorblind);
    this._envLineCount = geom.linePos.length / 3;
    this._envTriCount = geom.triPos.length / 3;
    this._fallbackEnvLinePos = geom.linePos;
    this._fallbackEnvLineCol = geom.lineCol;
    if (!this.gl) {
      return;
    }
    var gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.envLinePos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geom.linePos), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.envLineCol);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geom.lineCol), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.envTriPos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geom.triPos), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.envTriCol);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geom.triCol), gl.STATIC_DRAW);
  };

  Renderer3D.prototype.setTrailStyle = function (style) {
    if (style !== 'ribbon' && style !== 'line' && style !== 'curtain') return;
    if (this.trailStyle === style) return;
    this.trailStyle = style;
    if (style === 'line') this._lastRibbonTriCount = 0;
    this.render();
  };

  Renderer3D.prototype.setActiveLens = function (lens) {
    if (!lens) return;
    var next = String(lens);
    if (this.activeLens === next) return;
    this.activeLens = next;
    this.render();
  };

  Renderer3D.prototype._pickNearestTrailIndex = function (cssX, cssY, radiusPx) {
    if (!this._lastMvp || !this.model || !this.model.localPositions || !this.dataset || !this.dataset.frames.length) return null;
    var w = this.canvas.width;
    var h = this.canvas.height;
    if (w < 2 || h < 2) return null;
    var dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 2);
    var tx = cssX * dpr;
    var ty = cssY * dpr;
    var maxD2 = (radiusPx * dpr) * (radiusPx * dpr);
    var pos = this.model.localPositions;
    var frames = this.dataset.frames;
    var n = pos.length;
    var step = Math.max(1, Math.floor(n / 600));
    var bestIdx = null;
    var bestD2 = maxD2;
    var curT = frames[Math.max(0, Math.min(n - 1, this.currentIndex))].relTimeSec;
    var minT = this.trailWindowSec > 0 ? (curT - this.trailWindowSec) : -Infinity;
    for (var i = 0; i < n; i += step) {
      var p = pos[i];
      if (!p) continue;
      var t = frames[i].relTimeSec;
      if (this.trailWindowSec > 0 && (t < minT || t > curT)) continue;
      var pr = this._project(this._lastMvp, p.x, p.y, p.z, w, h);
      if (!pr) continue;
      var dx = pr[0] - tx;
      var dy = pr[1] - ty;
      var d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    if (bestIdx !== null && step > 1) {
      var lo = Math.max(0, bestIdx - step);
      var hi = Math.min(n - 1, bestIdx + step);
      for (var j = lo; j <= hi; j++) {
        var pj = pos[j];
        if (!pj) continue;
        var prj = this._project(this._lastMvp, pj.x, pj.y, pj.z, w, h);
        if (!prj) continue;
        var dxj = prj[0] - tx;
        var dyj = prj[1] - ty;
        var d2j = dxj * dxj + dyj * dyj;
        if (d2j <= bestD2) {
          bestD2 = d2j;
          bestIdx = j;
        }
      }
    }
    return bestIdx;
  };

  Renderer3D.prototype.setShowBestLapGhost = function (show) {
    this.showBestLapGhost = Boolean(show);
    this.render();
  };

  Renderer3D.prototype.setRaceTelemetry = function (rt) {
    this.raceTelemetry = rt || null;
    this.render();
  };

  Renderer3D.prototype.setHeadTrackerState = function (active, comp, skipRender) {
    this.headTrackerActive = Boolean(active);
    this.headTrackerComp = comp || null;
    if (!skipRender) this.render();
  };

  Renderer3D.prototype.setPhysicsValidation = function (val) {
    var next = val || null;
    if (this.physicsValidation === next) return;
    this.physicsValidation = next;
    this.render();
  };

  Renderer3D.prototype.setMultiTrackState = function (multiState, reuploadStatic, skipRender) {
    this.multiState = multiState || null;
    if (reuploadStatic) {
      this._winTrailCacheKey = null;
      this._winTrailCachedResult = null;
      this._uploadStaticBuffers();
    }
    if (!skipRender) this.render();
  };

  Renderer3D.prototype._getPreferredBounds = function (mode) {
    if (this.multiState && this.multiState.tracks && this.multiState.tracks.length > 1 && this.multiState.combinedBounds) {
      return this.multiState.combinedBounds;
    }
    if (!this.model) return null;
    if (mode === 'all') return this.model.bounds;
    if (this.model.flightBounds && this.model.flightBounds.hasPreSpawnJump) {
      return this.model.flightBounds;
    }
    return this.model.bounds;
  };

  Renderer3D.prototype._computeViewVectors = function () {
    var target = this.camera.target;
    var dist = Math.max(0.5, this.camera.distance);

    if (this.cameraMode === 'top') {
      return {
        eye: [target[0], target[1] - dist * 0.02, target[2] + dist],
        up: [0, 0, 1]
      };
    }

    if (this.cameraMode === 'padlock' && this.multiState && this.multiState.tracks && this.multiState.tracks.length >= 2) {
      var pPov = null, pTgt = null;
      var isSlPad = Boolean(this.model && this.model.frameName === 'SHIP_LOCAL');
      for (var pki = 0; pki < this.multiState.tracks.length; pki++) {
        var pkTr = this.multiState.tracks[pki];
        if (isSlPad && !pkTr.isPov && !pkTr.shareShipWithPov) continue;
        if (pkTr.isPov && pkTr.sample && pkTr.sample.pos) pPov = pkTr.sample.pos;
        if (pkTr.isTarget && pkTr.sample && pkTr.sample.pos) pTgt = pkTr.sample.pos;
      }
      if (pPov && pTgt) {
        var bdx = pPov.x - pTgt.x, bdy = pPov.y - pTgt.y, bdz = pPov.z - pTgt.z;
        var bLen = Math.sqrt(bdx * bdx + bdy * bdy + bdz * bdz);
        if (bLen < 1e-3) { bdx = 0; bdy = -1; bdz = 0; bLen = 1; }
        var padDist = Math.max(18, Math.min(260, dist * 0.55));
        var eyePad = [
          pPov.x + (bdx / bLen) * padDist,
          pPov.y + (bdy / bLen) * padDist,
          pPov.z + (bdz / bLen) * padDist + padDist * 0.28
        ];
        var vDir = normalize3([target[0] - eyePad[0], target[1] - eyePad[1], target[2] - eyePad[2]]);
        var pUp = Math.abs(vDir[2]) > 0.96 ? [1, 0, 0] : [0, 0, 1];
        return { eye: eyePad, up: pUp };
      }
    }

    if ((this.cameraMode === 'chase' || this.cameraMode === 'padlock') && this.model && this.dataset && this.dataset.frames.length) {
      var idx = Math.max(0, Math.min(this.dataset.frames.length - 1, this.currentIndex));
      var frame = this.dataset.frames[idx];
      var activeLook = (this.model.filterMode === 'raw') ? frame.look : (frame.cleanLook || frame.look);
      var primaryCd = (this.primarySample && this.primarySample.inTimeRange && this.primarySample.camDir)
        ? this.primarySample.camDir
        : activeLook.cam_dir;
      var primaryRelT = (this.primarySample && this.primarySample.inTimeRange && isFinite(this.primarySample.relTimeSec))
        ? this.primarySample.relTimeSec
        : frame.relTimeSec;
      var att = (global.ScReplayParser && global.ScReplayParser.computeAttitudeBasis)
        ? toModelAtt(global.ScReplayParser.computeAttitudeBasis(primaryCd, this.camConvention), this.model, primaryRelT)
        : null;
      var vel = (this.primarySample && this.primarySample.inTimeRange && this.primarySample.velVec)
        ? this.primarySample.velVec
        : (this.model.velocityVectors ? this.model.velocityVectors[idx] : null);
      var fwd = att ? att.forward : (vel ? [vel.x, vel.y, vel.z] : [0, 1, 0]);

      var baseYaw = Math.atan2(-fwd[1], -fwd[0]);
      // Anti-nausea chase damping when non-PILOT (FPS/SEAT/GROUND): ±35 deg deadzone + tau >= 350 ms
      var fActMode = (frame && frame.actorContext && frame.actorContext.mode) ? frame.actorContext.mode : 'FPS';
      if (this.cameraMode === 'chase' && fActMode !== 'PILOT') {
        if (this._chaseSmoothYaw === null || !isFinite(this._chaseSmoothYaw)) {
          this._chaseSmoothYaw = baseYaw;
        } else {
          var dY = baseYaw - this._chaseSmoothYaw;
          while (dY > Math.PI) dY -= Math.PI * 2;
          while (dY < -Math.PI) dY += Math.PI * 2;
          var dzRad = 35 * Math.PI / 180;
          if (Math.abs(dY) > dzRad) {
            var excess = dY > 0 ? (dY - dzRad) : (dY + dzRad);
            this._chaseSmoothYaw += excess * 0.045;
          }
        }
        baseYaw = this._chaseSmoothYaw;
      } else {
        this._chaseSmoothYaw = baseYaw;
      }
      var flatLen = Math.sqrt(fwd[0] * fwd[0] + fwd[1] * fwd[1]);
      var basePitch = Math.atan2(-fwd[2], Math.max(0.05, flatLen)) + 0.28;

      var cy = Math.cos(baseYaw + this.camera.chaseYawOffset);
      var sy = Math.sin(baseYaw + this.camera.chaseYawOffset);
      var pitch = Math.max(-1.45, Math.min(1.45, basePitch + this.camera.chasePitchOffset));
      var cp = Math.cos(pitch);
      var sp = Math.sin(pitch);

      var eyeChase = [
        target[0] + dist * cp * cy,
        target[1] + dist * cp * sy,
        target[2] + dist * sp
      ];
      var viewDir = normalize3([target[0] - eyeChase[0], target[1] - eyeChase[1], target[2] - eyeChase[2]]);
      var upVec = Math.abs(viewDir[2]) > 0.96 ? [1, 0, 0] : [0, 0, 1];
      return { eye: eyeChase, up: upVec };
    }

    return { eye: this._getEyePos(), up: [0, 0, 1] };
  };

  Renderer3D.prototype.setCameraMode = function (mode) {
    if (mode !== 'orbit' && mode !== 'iso' && mode !== 'chase' && mode !== 'top' && mode !== 'duel' && mode !== 'padlock') return;
    var prevMode = this.cameraMode;
    this.cameraMode = mode;
    this._lastCameraMode = mode;
    if (prevMode !== 'iso' && mode === 'iso') {
      this.camera.distance = Math.max(0.5, this.camera.distance * ISO_DIST_SCALE);
    } else if (prevMode === 'iso' && mode !== 'iso') {
      this.camera.distance = Math.max(0.5, this.camera.distance / ISO_DIST_SCALE);
    }
    if (mode === 'iso') {
      this.camera.pitch = Math.max(0.56, Math.min(1.08, (prevMode === 'iso' ? this.camera.pitch : 0.73)));
      this._lastCameraFovDeg = 26;
    } else {
      this._lastCameraFovDeg = 50;
    }
    if (mode === 'chase' || mode === 'padlock') {
      this.camera.chaseYawOffset = 0;
      this.camera.chasePitchOffset = 0;
      this._chaseSmoothYaw = null;
    } else if (mode === 'duel') {
      this.camera.duelZoomScale = 1.0;
      this._duelInitialized = false;
    } else if (mode === 'top') {
      this.camera.pitch = 1.50;
      this.camera.yaw = -Math.PI * 0.5;
    }
    this.render();
  };

  Renderer3D.prototype.setTrailWindowSec = function (sec) {
    var v = Number(sec);
    var next = (isFinite(v) && v > 0) ? v : 0;
    if (this.trailWindowSec === next) return;
    this.trailWindowSec = next;
    this._winTrailCacheKey = null;
    this._winTrailCachedResult = null;
    this.render();
  };

  Renderer3D.prototype.setShipScaleMode = function (mode) {
    if (mode !== 'auto' && mode !== 'true') return;
    this.shipScaleMode = mode;
    this._lastShipScaleMode = mode;
    this.render();
  };

  Renderer3D.prototype.setShipMetrics = function (metrics) {
    var next = metrics || null;
    if (this.shipMetrics === next) return;
    this.shipMetrics = next;
    this.render();
  };

  Renderer3D.prototype.computeContextTargetDistance = function (frameIdx) {
    var isoMult = (this.cameraMode === 'iso') ? ISO_DIST_SCALE : 1.0;
    if (!this.model || !this.dataset || !this.dataset.frames || !this.dataset.frames.length) {
      return 120 * isoMult;
    }
    var frames = this.dataset.frames;
    var idx = Math.max(0, Math.min(frames.length - 1, frameIdx || 0));
    var fCur = frames[idx];
    var ctx = (fCur && fCur.actorContext) ? fCur.actorContext : null;
    var locoCur = (fCur && fCur.actor && fCur.actor.locomotion) ? String(fCur.actor.locomotion).toUpperCase() : '';
    if (this.model.frameName === 'SHIP_LOCAL') {
      return 18 * isoMult;
    }
    if (locoCur.indexOf('ON_FOOT') >= 0 || (this.dataset.envSummary && this.dataset.envSummary.isFpsDominant)) {
      return 28 * isoMult;
    }
    if (locoCur.indexOf('EVA') >= 0) {
      return 55 * isoMult;
    }
    var isQt = Boolean(ctx && ctx.isQt);
    var tCur = fCur ? (fCur.relTimeSec || 0) : 0;
    var winSec = isQt ? 10.0 : 5.0;
    var lpCenter = this.model.localPositions[idx];
    var maxR = 0;
    if (lpCenter) {
      for (var i = idx; i >= 0; i--) {
        if ((tCur - (frames[i].relTimeSec || 0)) > winSec) break;
        var lpa = this.model.localPositions[i];
        if (!lpa) continue;
        var da = Math.hypot(lpa.x - lpCenter.x, lpa.y - lpCenter.y, lpa.z - lpCenter.z);
        if (da > maxR && (isQt || da < 5000)) maxR = da;
      }
      for (var j = idx + 1; j < frames.length; j++) {
        if (((frames[j].relTimeSec || 0) - tCur) > winSec) break;
        var lpb = this.model.localPositions[j];
        if (!lpb) continue;
        var db = Math.hypot(lpb.x - lpCenter.x, lpb.y - lpCenter.y, lpb.z - lpCenter.z);
        if (db > maxR && (isQt || db < 5000)) maxR = db;
      }
    }
    var baseDist = (isQt || (this.model.frameName === 'SOLAR_SYSTEM' && maxR > 5000))
      ? Math.max(500, Math.min(50000000, maxR > 0 ? maxR * 2.2 : 50000))
      : Math.max(120, Math.min(1500, maxR > 0 ? maxR * 2.2 : 240));
    return baseDist * isoMult;
  };

  Renderer3D.prototype._findNearestValidLocalPos = function (frameIdx) {
    if (!this.model || !this.model.localPositions || !this.model.localPositions.length) {
      return null;
    }
    var lps = this.model.localPositions;
    var idx = Math.max(0, Math.min(lps.length - 1, frameIdx || 0));
    if (lps[idx]) return { idx: idx, pos: lps[idx] };
    for (var step = 1; step < lps.length; step++) {
      if (idx - step >= 0 && lps[idx - step]) return { idx: idx - step, pos: lps[idx - step] };
      if (idx + step < lps.length && lps[idx + step]) return { idx: idx + step, pos: lps[idx + step] };
    }
    return null;
  };

  Renderer3D.prototype.recenterOnPlayer = function () {
    var hit = this._findNearestValidLocalPos(this.currentIndex);
    if (!hit) {
      this.fitCamera('flight');
      return;
    }
    this.camera.target = [hit.pos.x, hit.pos.y, hit.pos.z];
    this.camera.distance = this.computeContextTargetDistance(hit.idx);
    this.followTarget = true;
    this.autoFollowZoom = true;
    this.camera.chaseYawOffset = 0;
    this.camera.chasePitchOffset = 0;
    this.camera.duelZoomScale = 1.0;
    this._duelInitialized = false;
    if (this.cameraMode === 'top') {
      this.camera.pitch = 1.50;
      this.camera.yaw = -Math.PI * 0.5;
    }
    if (typeof this.onFollowChanged === 'function') this.onFollowChanged(true);
    this.render();
  };

  Renderer3D.prototype.fitCamera = function (mode) {
    var b = this._getPreferredBounds(mode || 'flight');
    if (!b) {
      this.camera.target = [0, 0, 0];
      this.camera.distance = 35;
      return;
    }
    this.camera.target = [b.centerX, b.centerY, b.centerZ];
    var isFpsFit = Boolean(this.dataset && this.dataset.envSummary && this.dataset.envSummary.isFpsDominant);
    var fitBase = isFpsFit
      ? Math.max(12, Math.min(95, b.radius * 1.45))
      : Math.max(14, b.radius * 2.35);
    this.camera.distance = fitBase * (this.cameraMode === 'iso' ? ISO_DIST_SCALE : 1.0);
    this.autoFollowZoom = true;
    this.camera.chaseYawOffset = 0;
    this.camera.chasePitchOffset = 0;
    this.camera.duelZoomScale = 1.0;
    this._duelInitialized = false;
    if (this.cameraMode === 'top') {
      this.camera.pitch = 1.50;
      this.camera.yaw = -Math.PI * 0.5;
    }
    this.render();
  };

  Renderer3D.prototype._uploadStaticBuffers = function () {
    var b = this._getPreferredBounds('flight') || {
      centerX: 0, centerY: 0, centerZ: 0, minZ: -10, radius: 10, validPointCount: 0
    };
    var baseZ = b.validPointCount > 0 ? b.minZ : 0;
    this.gridStats.baseZ = baseZ;

    var isFineInteriorScale = Boolean((this.model && this.model.frameName === 'SHIP_LOCAL') || b.radius < 35);
    var gridSpan = Math.max(isFineInteriorScale ? 8 : 20, b.radius * 2.2);
    var rawStep = gridSpan / 10;
    var mag = Math.pow(10, Math.floor(Math.log10(Math.max(0.1, rawStep))));
    var step = mag;
    if (rawStep / mag > 5) step = mag * 5;
    else if (rawStep / mag > 2) step = mag * 2;
    step = Math.max(1, step);

    var halfCells = Math.min(20, Math.max(6, Math.ceil(gridSpan * 0.5 / step)));
    var cx = Math.round(b.centerX / step) * step;
    var cy = Math.round(b.centerY / step) * step;
    var minGX = cx - halfCells * step;
    var maxGX = cx + halfCells * step;
    var minGY = cy - halfCells * step;
    var maxGY = cy + halfCells * step;

    var gPos = [];
    var gCol = [];
    for (var i = -halfCells; i <= halfCells; i++) {
      var major = (i % 5 === 0);
      var a = major ? 0.34 : 0.16;
      var gx = cx + i * step;
      var gy = cy + i * step;
      pushLine(gPos, gCol, gx, minGY, baseZ, gx, maxGY, baseZ, 0.25, 0.42, 0.62, a);
      pushLine(gPos, gCol, minGX, gy, baseZ, maxGX, gy, baseZ, 0.25, 0.42, 0.62, a);
    }

    // XYZ axis triad at grid center
    var axisLen = Math.max(3, step * 2);
    pushLine(gPos, gCol, cx, cy, baseZ, cx + axisLen, cy, baseZ, 0.95, 0.25, 0.35, 0.9);
    pushLine(gPos, gCol, cx, cy, baseZ, cx, cy + axisLen, baseZ, 0.20, 0.85, 0.45, 0.9);
    pushLine(gPos, gCol, cx, cy, baseZ, cx, cy, baseZ + axisLen, 0.25, 0.72, 0.98, 0.9);

    this.gridStats.count = gPos.length / 3;
    this._uploadStaticEnvironmentBuffers(b, baseZ);

    // Isolated single-point segments or valid sample dots
    var ptPos = [];
    var ptCol = [];
    if (this.model && this.model.segments) {
      for (var s = 0; s < this.model.segments.length; s++) {
        var seg = this.model.segments[s];
        if (seg.points.length === 1) {
          var p0 = seg.points[0];
          var c0 = seg.colors[0];
          pushVertex(ptPos, ptCol, p0.x, p0.y, p0.z, c0[0], c0[1], c0[2], 1.0);
        }
      }
    }

    this._fallbackGridPos = gPos;
    this._fallbackGridCol = gCol;
    if (!this.gl) {
      return;
    }

    var gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.gridPos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(gPos), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.gridCol);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(gCol), gl.STATIC_DRAW);

    var linePos;
    var lineCol;
    var MAX_STATIC_SEGS = 30000;
    var multiTracks = (this.multiState && this.multiState.tracks && this.multiState.tracks.length > 1) ? this.multiState.tracks : null;
    if (multiTracks) {
      var includedModels = [];
      var totalStaticSegs = 0;
      var isSlStatic = Boolean(this.model && this.model.frameName === 'SHIP_LOCAL');
      for (var mt = 0; mt < multiTracks.length; mt++) {
        var trM = multiTracks[mt];
        if (isSlStatic && !trM.isPov && !trM.shareShipWithPov) continue;
        if (this.trailScope === 'pov_target' && !trM.isPov && !trM.isTarget) continue;
        var mm = trM.model;
        if (!mm || !mm.linePositionsF32 || !mm.lineColorsF32) continue;
        var segCntM = Math.floor(mm.linePositionsF32.length / 6);
        if (segCntM <= 0) continue;
        includedModels.push({ mm: mm, segCnt: segCntM });
        totalStaticSegs += segCntM;
      }
      if (totalStaticSegs > MAX_STATIC_SEGS) {
        var stStride = Math.ceil(totalStaticSegs / MAX_STATIC_SEGS);
        var outSegs = 0;
        for (var imc = 0; imc < includedModels.length; imc++) {
          var sc0 = includedModels[imc].segCnt;
          var kept0 = Math.floor((sc0 - 1) / stStride) + 1;
          if ((sc0 - 1) % stStride !== 0) kept0++;
          outSegs += kept0;
        }
        linePos = new Float32Array(outSegs * 6);
        lineCol = new Float32Array(outSegs * 8);
        var dpOff = 0, dcOff = 0;
        for (var im2 = 0; im2 < includedModels.length; im2++) {
          var srcP = includedModels[im2].mm.linePositionsF32;
          var srcC = includedModels[im2].mm.lineColorsF32;
          var sc2 = includedModels[im2].segCnt;
          for (var si = 0; si < sc2; si += stStride) {
            linePos.set(srcP.subarray(si * 6, si * 6 + 6), dpOff);
            lineCol.set(srcC.subarray(si * 8, si * 8 + 8), dcOff);
            dpOff += 6;
            dcOff += 8;
          }
          if ((sc2 - 1) % stStride !== 0) {
            var lastSi = sc2 - 1;
            linePos.set(srcP.subarray(lastSi * 6, lastSi * 6 + 6), dpOff);
            lineCol.set(srcC.subarray(lastSi * 8, lastSi * 8 + 8), dcOff);
            dpOff += 6;
            dcOff += 8;
          }
        }
        this._staticDecimated = true;
        this._staticStride = stStride;
      } else {
        var totalPosLen = 0;
        var totalColLen = 0;
        for (var imcFull = 0; imcFull < includedModels.length; imcFull++) {
          totalPosLen += includedModels[imcFull].mm.linePositionsF32.length;
          totalColLen += includedModels[imcFull].mm.lineColorsF32.length;
        }
        linePos = new Float32Array(totalPosLen);
        lineCol = new Float32Array(totalColLen);
        var pOff = 0, cOff = 0;
        for (var imFull = 0; imFull < includedModels.length; imFull++) {
          var mm2 = includedModels[imFull].mm;
          linePos.set(mm2.linePositionsF32, pOff);
          lineCol.set(mm2.lineColorsF32, cOff);
          pOff += mm2.linePositionsF32.length;
          cOff += mm2.lineColorsF32.length;
        }
        this._staticDecimated = false;
        this._staticStride = 1;
      }
    } else {
      var rawLP = this.model ? this.model.linePositionsF32 : new Float32Array(0);
      var rawLC = this.model ? this.model.lineColorsF32 : new Float32Array(0);
      var singleSegs = Math.floor(rawLP.length / 6);
      if (singleSegs > MAX_STATIC_SEGS) {
        var sStride = Math.ceil(singleSegs / MAX_STATIC_SEGS);
        var sKept = Math.floor((singleSegs - 1) / sStride) + 1;
        if ((singleSegs - 1) % sStride !== 0) sKept++;
        linePos = new Float32Array(sKept * 6);
        lineCol = new Float32Array(sKept * 8);
        var spOff = 0, scOff = 0;
        for (var ss = 0; ss < singleSegs; ss += sStride) {
          linePos.set(rawLP.subarray(ss * 6, ss * 6 + 6), spOff);
          lineCol.set(rawLC.subarray(ss * 8, ss * 8 + 8), scOff);
          spOff += 6;
          scOff += 8;
        }
        if ((singleSegs - 1) % sStride !== 0) {
          var lastSs = singleSegs - 1;
          linePos.set(rawLP.subarray(lastSs * 6, lastSs * 6 + 6), spOff);
          lineCol.set(rawLC.subarray(lastSs * 8, lastSs * 8 + 8), scOff);
        }
        this._staticDecimated = true;
        this._staticStride = sStride;
      } else {
        linePos = rawLP;
        lineCol = rawLC;
        this._staticDecimated = false;
        this._staticStride = 1;
      }
    }
    this.trailStats.lineVertexCount = linePos.length / 3;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.trailLinePos);
    gl.bufferData(gl.ARRAY_BUFFER, linePos, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.trailLineCol);
    gl.bufferData(gl.ARRAY_BUFFER, lineCol, gl.STATIC_DRAW);

    this.trailStats.pointVertexCount = ptPos.length / 3;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.trailPtPos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ptPos), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.trailPtCol);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ptCol), gl.STATIC_DRAW);
  };

  function isMarkerInTimeWindow(relSec, curT, minT, trailWinSec, isBookmark) {
    if (isBookmark) return true;
    if (typeof relSec === 'number' && isFinite(relSec)) {
      if (relSec > curT + 0.05) return false;
      if (trailWinSec > 0 && relSec < minT) return false;
    }
    return true;
  }

  function markerAgeAlpha(relSec, minT, trailWinSec) {
    if (trailWinSec <= 0 || typeof relSec !== 'number' || !isFinite(relSec)) return 1.0;
    return 0.28 + 0.72 * Math.max(0, Math.min(1, (relSec - minT) / trailWinSec));
  }

  function findFirstMarkerIndexAtOrAfter(arr, minT) {
    var len = arr ? arr.length : 0;
    if (len <= 32 || !(typeof minT === 'number' && isFinite(minT))) return { start: 0, sorted: false };
    var t0 = arr[0] ? arr[0].relTimeSec : NaN;
    var tN = arr[len - 1] ? arr[len - 1].relTimeSec : NaN;
    if (!isFinite(t0) || !isFinite(tN) || t0 > tN) return { start: 0, sorted: false };
    var lo = 0, hi = len - 1;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      var tm = arr[mid] ? arr[mid].relTimeSec : -Infinity;
      if (tm < minT) lo = mid + 1;
      else hi = mid;
    }
    return { start: lo, sorted: true };
  }

  Renderer3D.prototype._buildDynamicGeometry = function () {
    var dLinePos = [];
    var dLineCol = [];
    var dShellLinePos = [];
    var dShellLineCol = [];
    var dSolidTriPos = [];
    var dSolidTriCol = [];
    var dTriPos = [];
    var dTriCol = [];
    var dFresnelPos = [];
    var dFresnelNorm = [];
    var dFresnelCol = [];

    if (!this.model || !this.dataset || !this.dataset.frames.length) {
      return { dLinePos: dLinePos, dLineCol: dLineCol, dShellLinePos: dShellLinePos, dShellLineCol: dShellLineCol, dSolidTriPos: dSolidTriPos, dSolidTriCol: dSolidTriCol, dTriPos: dTriPos, dTriCol: dTriCol, dFresnelPos: dFresnelPos, dFresnelNorm: dFresnelNorm, dFresnelCol: dFresnelCol };
    }

    var b = this._getPreferredBounds('flight') || this.model.bounds;
    var camDist = Math.max(1.0, this.camera.distance);
    var markerScale = Math.max(0.35, Math.min(camDist * 0.022, Math.max(18, b.radius * 0.05)));
    this._lastConeLen = 0;
    this._lastGVisionState = 'nominal';
    this._lastEffectiveFovDeg = 0;
    this._lastGhostCount = 0;
    this._lastShipModelKey = 'delta';
    this._lastSolidTriCount = 0;
    this._lastSkinnedShipCount = 0;
    this._frameShipDrawList = [];
    this._frameInterior25dDraw = null;
    this._frameMap25dDraw = null;
    this._frameTrack3dDraw = null;
    this._lastInterior25dKey = null;
    this._lastInterior25dDeckCount = 0;
    this._lastInterior25dActiveDeckCount = 0;
    this._lastInterior25dVboDrawCalls = 0;
    this._lastInterior25dTriVertCount = 0;
    this._lastInterior25dLineVertCount = 0;
    this._lastInterior25dCalloutCount = 0;
    this._lastInterior25dTypedWallCount = 0;
    this._lastInterior25dObstacleCount = 0;
    this._lastMap25dKey = null;
    this._lastMap25dDeckCount = 0;
    this._lastMap25dTriVertCount = 0;
    this._lastMap25dLineVertCount = 0;
    this._lastMap25dObstacleCount = 0;
    this._lastTrack3dKey = null;
    this._lastTrack3dTriVertCount = 0;
    this._lastTrack3dLineVertCount = 0;
    this._lastInteriorCallouts = [];
    var curShipModelsRev = (global.ScReplayShipModels && typeof global.ScReplayShipModels.getRevision === 'function')
      ? global.ScReplayShipModels.getRevision() : 0;
    if (curShipModelsRev !== this._interior25dCacheRev) {
      this._clearInterior25dGpuCache(true);
      this._interior25dCache = Object.create(null);
      this._interior25dCacheRev = curShipModelsRev;
    }
    this._lastShipInteriorShellDrawn = false;
    this._lastShipInteriorShellModelKey = null;
    this._lastShipInteriorShellEdgeCount = 0;
    this._lastBestLapGhostDrawn = false;
    this._lastBestLapGhostS = null;
    this._lastRaceGateCount = 0;
    this._lastTrackModelKeys = {};
    this._lastVelVecLen = 0;
    this._lastVelVecVisible = false;
    this._lastRollDeg = 0;
    this._lastShipSilhouetteDrawn = false;
    this._lastShipScaleMeters = 0;
    this._lastShipScaleMode = this.shipScaleMode;
    this._lastOperatorTriCount = 0;
    this._lastRibbonTriCount = 0;
    this._lastFresnelTriCount = 0;
    this._lastHitTracerCount = 0;
    this._lastTurretSocketCount = 0;
    this._lastShipLodTier = 'near';
    this._lastFovRenderMode = 'none';
    this._lastOperatorLod = 'none';
    this._lastBodyYawLagDeg = 0;
    this._lastSliceSegCount = 0;
    this._lastShipCutawayMode = this.shipShellMode || 'cutaway';
    this._lastDerivedMarkerCount = 0;
    this._lastVisibleEventMarkerCount = 0;
    this._lastVisibleDerivedMarkerCount = 0;
    this._lastVisibleCombatMarkerCount = 0;
    this._lastSquadZoneCount = 0;
    this._lastFocusTargetCount = 0;
    this._lastExternalThreatCount = 0;
    this._lastExternalThreatAnchors = [];
    this._lastHeatmapCellCount = 0;
    this._lastKillZoneCount = 0;
    this._lastLzRingCount = 0;
    this._lastMedevacCount = 0;
    this._lastShieldRadiusM = 0;
    this._lastSecShieldRadiusM = 0;
    this._lastKillSplashCount = 0;
    this._lastShieldFaceCount = 0;
    this._lastCombatMarkerCount = 0;
    this._lastWeaponArcCount = 0;
    this._lastActiveNoiseBubbleCount = 0;
    this._lastActiveDecoyBurstCount = 0;
    this._lastCameraMode = this.cameraMode;
    this._lastActorMode = 'NONE';
    this._lastSubMode = 'NONE';
    this._lastFloorSource = 'deck_upright';

    // Current frame marker + temporal window computed before all markers (zero future markers)
    var idx = Math.max(0, Math.min(this.dataset.frames.length - 1, this.currentIndex));
    var frame = this.dataset.frames[idx];
    var lp = this.model.localPositions[idx];
    if (this.primarySample) {
      if (!this.primarySample.inTimeRange || !this.primarySample.pos) {
        lp = null;
      } else {
        lp = this.primarySample.pos;
        if (this.primarySample.frame) frame = this.primarySample.frame;
      }
    }
    if (frame && frame.actorContext && frame.actorContext.mode) {
      this._lastActorMode = frame.actorContext.mode;
    }
    var curRelT = (this.primarySample && this.primarySample.inTimeRange && isFinite(this.primarySample.relTimeSec))
      ? this.primarySample.relTimeSec
      : (frame ? frame.relTimeSec : 0);
    var trailMinT = (this.trailWindowSec > 0) ? (curRelT - this.trailWindowSec) : -Infinity;

    // Event beacons (strictly within [trailMinT, curRelT]; bookmarks always visible)
    var markers = this.model.eventMarkers || [];
    for (var i = 0; i < markers.length; i++) {
      var ev = markers[i];
      if (!ev.pos) continue;
      var evKind = String(ev.shortType || ev.type || '').toUpperCase();
      var isBmEv = evKind.indexOf('BOOKMARK') >= 0;
      if (!isMarkerInTimeWindow(ev.relTimeSec, curRelT, trailMinT, this.trailWindowSec, isBmEv)) continue;
      var evAlpha = isBmEv ? 1.0 : markerAgeAlpha(ev.relTimeSec, trailMinT, this.trailWindowSec);
      this._lastVisibleEventMarkerCount++;
      var ep = ev.pos;
      var ec = ev.color;
      var poleH = markerScale * 2.4;
      if (ev.anchored) {
        // Dashed beacon pole for events originally on a null-position frame
        for (var k = 0; k < 4; k++) {
          var z0 = ep.z + (k / 4) * poleH;
          var z1 = ep.z + ((k + 0.5) / 4) * poleH;
          pushLine(dLinePos, dLineCol, ep.x, ep.y, z0, ep.x, ep.y, z1, ec[0], ec[1], ec[2], 0.85 * evAlpha);
        }
      } else {
        pushLine(dLinePos, dLineCol, ep.x, ep.y, ep.z, ep.x, ep.y, ep.z + poleH, ec[0], ec[1], ec[2], 0.95 * evAlpha);
      }
      var r = markerScale * 0.65;
      var topZ = ep.z + poleH;
      if (evKind.indexOf('DEAD') >= 0) {
        // 3D red cross/X skull beacon
        pushLine(dLinePos, dLineCol, ep.x - r, ep.y - r, topZ, ep.x + r, ep.y + r, topZ, ec[0], ec[1], ec[2], 1.0 * evAlpha);
        pushLine(dLinePos, dLineCol, ep.x - r, ep.y + r, topZ, ep.x + r, ep.y - r, topZ, ec[0], ec[1], ec[2], 1.0 * evAlpha);
        pushLine(dLinePos, dLineCol, ep.x - r * 0.8, ep.y, topZ - r * 0.6, ep.x + r * 0.8, ep.y, topZ + r * 0.6, ec[0], ec[1], ec[2], 0.92 * evAlpha);
        pushLine(dLinePos, dLineCol, ep.x - r * 0.8, ep.y, topZ + r * 0.6, ep.x + r * 0.8, ep.y, topZ - r * 0.6, ec[0], ec[1], ec[2], 0.92 * evAlpha);
      } else if (evKind.indexOf('DOWNED') >= 0) {
        // Pulsing horizontal downed ring + downward chevron
        pushRingArc(dLinePos, dLineCol, [ep.x, ep.y, ep.z + r * 0.3], [1, 0, 0], [0, 1, 0], r * 1.15, 0, Math.PI * 2, 14, [ec[0], ec[1], ec[2], 0.95 * evAlpha]);
        pushLine(dLinePos, dLineCol, ep.x - r * 0.7, ep.y, topZ, ep.x, ep.y, topZ - r * 0.85, ec[0], ec[1], ec[2], 1.0 * evAlpha);
        pushLine(dLinePos, dLineCol, ep.x + r * 0.7, ep.y, topZ, ep.x, ep.y, topZ - r * 0.85, ec[0], ec[1], ec[2], 1.0 * evAlpha);
      } else if (isBmEv) {
        // Triangular flag banner
        pushLine(dLinePos, dLineCol, ep.x, ep.y, topZ, ep.x + r * 1.45, ep.y, topZ - r * 0.35, ec[0], ec[1], ec[2], 1.0);
        pushLine(dLinePos, dLineCol, ep.x + r * 1.45, ep.y, topZ - r * 0.35, ep.x, ep.y, topZ - r * 0.7, ec[0], ec[1], ec[2], 1.0);
        pushLine(dLinePos, dLineCol, ep.x, ep.y, topZ, ep.x, ep.y, topZ - r * 0.7, ec[0], ec[1], ec[2], 1.0);
      } else {
        pushLine(dLinePos, dLineCol, ep.x - r, ep.y, topZ, ep.x, ep.y + r, topZ, ec[0], ec[1], ec[2], 1.0 * evAlpha);
        pushLine(dLinePos, dLineCol, ep.x, ep.y + r, topZ, ep.x + r, ep.y, topZ, ec[0], ec[1], ec[2], 1.0 * evAlpha);
        pushLine(dLinePos, dLineCol, ep.x + r, ep.y, topZ, ep.x, ep.y - r, topZ, ec[0], ec[1], ec[2], 1.0 * evAlpha);
        pushLine(dLinePos, dLineCol, ep.x, ep.y - r, topZ, ep.x - r, ep.y, topZ, ec[0], ec[1], ec[2], 1.0 * evAlpha);
      }
    }

    // Derived milestone markers (spawn, shield-down, takeoff/landing, qt, gloc/redout)
    var derivedMarkers = this.model.derivedMarkers || [];
    this._lastDerivedMarkerCount = derivedMarkers.length;
    for (var dmI = 0; dmI < derivedMarkers.length; dmI++) {
      var dm = derivedMarkers[dmI];
      if (!dm || !dm.pos) continue;
      if (this.activeLens === 'race' && (dm.kind === 'shield-down' || dm.kind === 'board-ship' || dm.kind === 'exit-ship')) continue;
      if (!isMarkerInTimeWindow(dm.relTimeSec, curRelT, trailMinT, this.trailWindowSec, false)) continue;
      var dmAlpha = markerAgeAlpha(dm.relTimeSec, trailMinT, this.trailWindowSec);
      this._lastVisibleDerivedMarkerCount++;
      var dp = dm.pos;
      var dc = dm.color || [0.6, 0.8, 1.0, 0.9];
      var drM = markerScale * 0.62;
      if (dm.kind === 'spawn') {
        pushRingArc(dLinePos, dLineCol, [dp.x, dp.y, dp.z], [1, 0, 0], [0, 1, 0], drM * 1.15, 0, Math.PI * 2, 14, [dc[0], dc[1], dc[2], 0.92 * dmAlpha]);
        pushLine(dLinePos, dLineCol, dp.x, dp.y, dp.z, dp.x, dp.y, dp.z + markerScale * 1.8, dc[0], dc[1], dc[2], 0.85 * dmAlpha);
        pushLine(dLinePos, dLineCol, dp.x - drM * 0.5, dp.y, dp.z + markerScale * 1.35, dp.x, dp.y, dp.z + markerScale * 1.85, dc[0], dc[1], dc[2], 0.98 * dmAlpha);
        pushLine(dLinePos, dLineCol, dp.x + drM * 0.5, dp.y, dp.z + markerScale * 1.35, dp.x, dp.y, dp.z + markerScale * 1.85, dc[0], dc[1], dc[2], 0.98 * dmAlpha);
      } else if (dm.kind === 'qt-start' || dm.kind === 'qt-end') {
        pushRingArc(dLinePos, dLineCol, [dp.x, dp.y, dp.z], [1, 0, 0], [0, 0, 1], drM * 1.3, 0, Math.PI * 2, 16, [dc[0], dc[1], dc[2], 0.85 * dmAlpha]);
        pushRingArc(dLinePos, dLineCol, [dp.x, dp.y, dp.z], [0, 1, 0], [0, 0, 1], drM * 1.05, 0, Math.PI * 2, 16, [dc[0], dc[1], dc[2], 0.68 * dmAlpha]);
      } else if (dm.kind === 'takeoff' || dm.kind === 'landing') {
        pushLine(dLinePos, dLineCol, dp.x - drM, dp.y - drM, dp.z, dp.x + drM, dp.y - drM, dp.z, dc[0], dc[1], dc[2], 0.86 * dmAlpha);
        pushLine(dLinePos, dLineCol, dp.x + drM, dp.y - drM, dp.z, dp.x + drM, dp.y + drM, dp.z, dc[0], dc[1], dc[2], 0.86 * dmAlpha);
        pushLine(dLinePos, dLineCol, dp.x + drM, dp.y + drM, dp.z, dp.x - drM, dp.y + drM, dp.z, dc[0], dc[1], dc[2], 0.86 * dmAlpha);
        pushLine(dLinePos, dLineCol, dp.x - drM, dp.y + drM, dp.z, dp.x - drM, dp.y - drM, dp.z, dc[0], dc[1], dc[2], 0.86 * dmAlpha);
        var zTip = dm.kind === 'takeoff' ? dp.z + drM * 1.5 : dp.z - drM * 0.2;
        var zBase = dm.kind === 'takeoff' ? dp.z : dp.z + drM * 1.3;
        pushLine(dLinePos, dLineCol, dp.x, dp.y, zBase, dp.x, dp.y, zTip, dc[0], dc[1], dc[2], 0.95 * dmAlpha);
      } else {
        // Shield-down / G-LOC / Redout octagonal halo
        pushRingArc(dLinePos, dLineCol, [dp.x, dp.y, dp.z], [1, 0, 0], [0, 1, 0], drM * 1.0, 0, Math.PI * 2, 8, [dc[0], dc[1], dc[2], 0.9 * dmAlpha]);
        pushLine(dLinePos, dLineCol, dp.x, dp.y, dp.z, dp.x, dp.y, dp.z + markerScale * 1.3, dc[0], dc[1], dc[2], 0.72 * dmAlpha);
      }
    }

    // Combat action markers on 3D trail + active Noise bubbles & Decoy bursts
    var combatMarkers = this.showCombatFx ? (this.model.combatMarkers || []) : [];
    this._lastCombatMarkerCount = combatMarkers.length;
    var sm = this.shipMetrics;
    var noiseRangeM = (sm && sm.countermeasures && sm.countermeasures.noiseRangeM > 1) ? sm.countermeasures.noiseRangeM : 0;
    var flareLifeS = (sm && sm.countermeasures && sm.countermeasures.flareLifetimeS > 0.5) ? sm.countermeasures.flareLifetimeS : 8.0;

    var cmScan = findFirstMarkerIndexAtOrAfter(combatMarkers, trailMinT);
    for (var cmI = cmScan.start; cmI < combatMarkers.length; cmI++) {
      var cm = combatMarkers[cmI];
      if (cmScan.sorted && typeof cm.relTimeSec === 'number' && cm.relTimeSec > curRelT + 0.05) break;
      if (!cm.pos) continue;
      if (this.activeLens === 'race' && cm.category === 'prox') continue;
      if (!isMarkerInTimeWindow(cm.relTimeSec, curRelT, trailMinT, this.trailWindowSec, false)) continue;
      this._lastVisibleCombatMarkerCount++;
      var cp = cm.pos;
      var cc = cm.color;
      var cmAlpha = markerAgeAlpha(cm.relTimeSec, trailMinT, this.trailWindowSec);
      var activePulse = Math.abs(cm.relTimeSec - curRelT) <= 0.65 ? 1.75 : 1.0;
      var cr = markerScale * 0.55 * activePulse;
      if (cm.category === 'decoy') {
        // Gold 6-ray starburst (flare)
        pushLine(dLinePos, dLineCol, cp.x - cr, cp.y, cp.z, cp.x + cr, cp.y, cp.z, cc[0], cc[1], cc[2], 0.98 * cmAlpha);
        pushLine(dLinePos, dLineCol, cp.x, cp.y - cr, cp.z, cp.x, cp.y + cr, cp.z, cc[0], cc[1], cc[2], 0.98 * cmAlpha);
        pushLine(dLinePos, dLineCol, cp.x, cp.y, cp.z - cr, cp.x, cp.y, cp.z + cr, cc[0], cc[1], cc[2], 0.98 * cmAlpha);
        var dr = cr * 0.65;
        pushLine(dLinePos, dLineCol, cp.x - dr, cp.y - dr, cp.z, cp.x + dr, cp.y + dr, cp.z, cc[0], cc[1], cc[2], 0.85 * cmAlpha);
        pushLine(dLinePos, dLineCol, cp.x - dr, cp.y + dr, cp.z, cp.x + dr, cp.y - dr, cp.z, cc[0], cc[1], cc[2], 0.85 * cmAlpha);

        // Active directional decoy flare burst animation
        var dtDecoy = curRelT - cm.relTimeSec;
        if (dtDecoy >= 0 && dtDecoy <= flareLifeS) {
          this._lastActiveDecoyBurstCount++;
          var lifeRatio = 1.0 - (dtDecoy / flareLifeS);
          var qty = cm.qty && cm.qty > 0 ? cm.qty : 1;
          var sparkCount = Math.min(5, Math.max(2, qty + 1));
          var maxSpread = Math.min(60.0, markerScale * 4.0);
          var spreadDist = maxSpread * Math.min(1.0, dtDecoy / 2.2);
          for (var spk = 0; spk < sparkCount; spk++) {
            var ang = cmI * 1.7 + (spk / sparkCount) * Math.PI * 2;
            var elv = ((spk % 2 === 0) ? 0.35 : -0.25);
            var sx = cp.x + Math.cos(ang) * spreadDist;
            var sy = cp.y + Math.sin(ang) * spreadDist;
            var sz = cp.z + elv * spreadDist;
            var sr = Math.max(0.4, markerScale * 0.25 * lifeRatio);
            pushLine(dLinePos, dLineCol, sx - sr, sy, sz, sx + sr, sy, sz, 1.0, 0.86, 0.32, 0.92 * lifeRatio);
            pushLine(dLinePos, dLineCol, sx, sy, sz - sr, sx, sy, sz + sr, 1.0, 0.92, 0.55, 0.82 * lifeRatio);
            pushLine(dLinePos, dLineCol, cp.x, cp.y, cp.z, sx, sy, sz, 1.0, 0.72, 0.16, 0.22 * lifeRatio);
          }
        }
      } else if (cm.category === 'noise') {
        // Cyan cloud rings (2 orthogonal planes)
        pushRingArc(dLinePos, dLineCol, [cp.x, cp.y, cp.z], [1, 0, 0], [0, 1, 0], cr * 1.15, 0, Math.PI * 2, 12, [cc[0], cc[1], cc[2], 0.85 * cmAlpha]);
        pushRingArc(dLinePos, dLineCol, [cp.x, cp.y, cp.z], [1, 0, 0], [0, 0, 1], cr * 1.0, 0, Math.PI * 2, 10, [cc[0], cc[1], cc[2], 0.65 * cmAlpha]);

        // Active Noise jamming bubble at real ShipDB range_m (15s visual persistence)
        var dtNoise = curRelT - cm.relTimeSec;
        if (noiseRangeM > 1 && dtNoise >= 0 && dtNoise <= 15.0) {
          this._lastActiveNoiseBubbleCount++;
          var grow = Math.min(1.0, 0.25 + (dtNoise / 0.8) * 0.75);
          var bubbleR = noiseRangeM * grow;
          var nAlpha = 0.55 - (dtNoise / 15.0) * (0.55 - 0.06);
          var nCol = [0.13, 0.86, 0.96, nAlpha];
          var nColSub = [0.13, 0.86, 0.96, nAlpha * 0.68];
          var nOrig = [cp.x, cp.y, cp.z];
          pushRingArc(dLinePos, dLineCol, nOrig, [1, 0, 0], [0, 1, 0], bubbleR, 0, Math.PI * 2, 24, nCol);
          pushRingArc(dLinePos, dLineCol, nOrig, [1, 0, 0], [0, 0, 1], bubbleR, 0, Math.PI * 2, 20, nColSub);
          pushRingArc(dLinePos, dLineCol, nOrig, [0, 1, 0], [0, 0, 1], bubbleR, 0, Math.PI * 2, 20, nColSub);
        }
      } else if (cm.category === 'hit-shield' || cm.category === 'hit-hull') {
        // Red impact X-cross + vertical flash (scaled by hullDeltaPct for hit-hull)
        var sev = 1.05;
        if (cm.category === 'hit-hull') {
          var hDelta = (typeof cm.hullDeltaPct === 'number' && isFinite(cm.hullDeltaPct) && cm.hullDeltaPct > 0) ? cm.hullDeltaPct : 0;
          sev = hDelta > 0 ? Math.min(2.4, 1.1 + hDelta * 5.2) : 1.35;
        }
        var hr = cr * sev;
        pushLine(dLinePos, dLineCol, cp.x - hr, cp.y - hr, cp.z, cp.x + hr, cp.y + hr, cp.z, cc[0], cc[1], cc[2], 1.0 * cmAlpha);
        pushLine(dLinePos, dLineCol, cp.x - hr, cp.y + hr, cp.z, cp.x + hr, cp.y - hr, cp.z, cc[0], cc[1], cc[2], 1.0 * cmAlpha);
        pushLine(dLinePos, dLineCol, cp.x, cp.y, cp.z - hr * 0.8, cp.x, cp.y, cp.z + hr * 1.4, cc[0], cc[1], cc[2], 0.95 * cmAlpha);

        if (cm.category === 'hit-hull') {
          var dtHit = curRelT - cm.relTimeSec;
          if (dtHit >= 0 && dtHit <= 1.2) {
            var swRatio = dtHit / 1.2;
            var swR = hr * (1.2 + swRatio * 2.2);
            var swA = (1.0 - swRatio) * 0.9;
            pushRingArc(dLinePos, dLineCol, [cp.x, cp.y, cp.z], [1, 0, 0], [0, 1, 0], swR, 0, Math.PI * 2, 16, [1.0, 0.24, 0.24, swA]);
          }
        }
      } else if (cm.category === 'missile-lock' || cm.category === 'missile-incoming') {
        // Amber/Red elevated chevron
        var mz = cp.z + markerScale * 1.65;
        var mrw = cr * 1.15;
        pushLine(dLinePos, dLineCol, cp.x, cp.y, cp.z, cp.x, cp.y, mz, cc[0], cc[1], cc[2], 0.8 * cmAlpha);
        pushLine(dLinePos, dLineCol, cp.x - mrw, cp.y, mz - mrw * 0.5, cp.x, cp.y, mz + mrw * 0.8, cc[0], cc[1], cc[2], 1.0 * cmAlpha);
        pushLine(dLinePos, dLineCol, cp.x + mrw, cp.y, mz - mrw * 0.5, cp.x, cp.y, mz + mrw * 0.8, cc[0], cc[1], cc[2], 1.0 * cmAlpha);
        pushLine(dLinePos, dLineCol, cp.x - mrw, cp.y, mz - mrw * 0.5, cp.x + mrw, cp.y, mz - mrw * 0.5, cc[0], cc[1], cc[2], 0.9 * cmAlpha);
      } else {
        // Compact colored diamond (radar-lock, prox, op-mode)
        var rr = cr * 0.8;
        pushLine(dLinePos, dLineCol, cp.x - rr, cp.y, cp.z, cp.x, cp.y + rr, cp.z, cc[0], cc[1], cc[2], 0.9 * cmAlpha);
        pushLine(dLinePos, dLineCol, cp.x, cp.y + rr, cp.z, cp.x + rr, cp.y, cp.z, cc[0], cc[1], cc[2], 0.9 * cmAlpha);
        pushLine(dLinePos, dLineCol, cp.x + rr, cp.y, cp.z, cp.x, cp.y - rr, cp.z, cc[0], cc[1], cc[2], 0.9 * cmAlpha);
        pushLine(dLinePos, dLineCol, cp.x, cp.y - rr, cp.z, cp.x - rr, cp.y, cp.z, cc[0], cc[1], cc[2], 0.9 * cmAlpha);
      }
    }

    if (lp) {
      // Drop line to grid plane + tactical foot cross (+)
      pushLine(dLinePos, dLineCol, lp.x, lp.y, lp.z, lp.x, lp.y, this.gridStats.baseZ, 0.22, 0.74, 0.97, 0.45);
      if (this.showEnvironmentFx) {
        var fxR = Math.max(0.8, markerScale * 0.65);
        pushLine(dLinePos, dLineCol, lp.x - fxR, lp.y, this.gridStats.baseZ, lp.x + fxR, lp.y, this.gridStats.baseZ, 0.22, 0.74, 0.97, 0.62);
        pushLine(dLinePos, dLineCol, lp.x, lp.y - fxR, this.gridStats.baseZ, lp.x, lp.y + fxR, this.gridStats.baseZ, 0.22, 0.74, 0.97, 0.62);
      }

      var activeLook = (this.model.filterMode === 'raw') ? frame.look : (frame.cleanLook || frame.look);
      if (this.model.filterMode !== 'raw' && this.physicsValidation && this.physicsValidation.boundedLook && this.physicsValidation.boundedLook[idx]) {
        activeLook = this.physicsValidation.boundedLook[idx];
      }
      if (this.primarySample && this.primarySample.inTimeRange && this.primarySample.camDir) {
        activeLook = {
          cam_dir: this.primarySample.camDir,
          fov_deg: isFinite(this.primarySample.fovDeg) ? this.primarySample.fovDeg : activeLook.fov_deg,
          status: activeLook.status
        };
      }
      var lookAttitude = (global.ScReplayParser && global.ScReplayParser.computeAttitudeBasis)
        ? toModelAtt(global.ScReplayParser.computeAttitudeBasis(activeLook.cam_dir, this.camConvention), this.model, curRelT)
        : null;
      var shipAttitude = lookAttitude;
      if (this.headTrackerActive && this.headTrackerComp && this.headTrackerComp.shipAttitudes && this.headTrackerComp.shipAttitudes[idx]) {
        shipAttitude = this.headTrackerComp.shipAttitudes[idx];
      }
      var attitude = shipAttitude;
      if (attitude) {
        this._lastRollDeg = attitude.rollDeg;
      }

      var ptStatus = (this.model.pointStatuses && this.model.pointStatuses[idx]) || 'valid';
      var markerCol = [0.98, 0.99, 1.0, 1.0];
      if (ptStatus === 'repaired') markerCol = [0.18, 0.85, 0.75, 1.0];
      else if (ptStatus === 'predicted') markerCol = [0.22, 0.74, 0.97, 1.0];

      var actorCtx = frame.actorContext || null;
      var actorMode = (actorCtx && actorCtx.mode) ? actorCtx.mode : 'FPS';
      var actorSubMode = (actorCtx && actorCtx.subMode) ? actorCtx.subMode : actorMode;
      this._lastActorMode = actorMode;
      this._lastSubMode = actorSubMode;
      var inShipFlight = Boolean(actorCtx && actorCtx.inShip && actorMode === 'PILOT' && this.model.frameName !== 'SHIP_LOCAL' && attitude);
      var inTurretView = Boolean(actorMode === 'TURRET' && this.model.frameName !== 'SHIP_LOCAL' && attitude);
      var isDeadMode = (actorMode === 'DEAD');

      if (isDeadMode) {
        // Crimson 3D X-cross + ground halo for dead / awaiting respawn
        var drd = markerScale * 1.15;
        pushLine(dLinePos, dLineCol, lp.x - drd, lp.y - drd, lp.z, lp.x + drd, lp.y + drd, lp.z, 0.96, 0.25, 0.37, 1.0);
        pushLine(dLinePos, dLineCol, lp.x - drd, lp.y + drd, lp.z, lp.x + drd, lp.y - drd, lp.z, 0.96, 0.25, 0.37, 1.0);
        pushLine(dLinePos, dLineCol, lp.x, lp.y, lp.z - drd * 0.65, lp.x, lp.y, lp.z + drd * 0.9, 0.96, 0.25, 0.37, 0.92);
        pushRingArc(dLinePos, dLineCol, [lp.x, lp.y, lp.z], [1, 0, 0], [0, 1, 0], drd * 1.08, 0, Math.PI * 2, 20, [0.96, 0.25, 0.37, 0.85]);
      } else if (inTurretView) {
        // Dedicated 3D Turret indicator: fixed base ring + oriented twin-barrel housing
        var tBaseR = markerScale * 1.15;
        var tOrig = [lp.x, lp.y, lp.z];
        pushRingArc(dLinePos, dLineCol, tOrig, [1, 0, 0], [0, 1, 0], tBaseR, 0, Math.PI * 2, 24, [0.96, 0.62, 0.14, 0.88]);
        pushLine(dLinePos, dLineCol, lp.x - tBaseR * 0.72, lp.y, lp.z, lp.x + tBaseR * 0.72, lp.y, lp.z, 0.96, 0.62, 0.14, 0.55);
        pushLine(dLinePos, dLineCol, lp.x, lp.y - tBaseR * 0.72, lp.z, lp.x, lp.y + tBaseR * 0.72, lp.z, 0.96, 0.62, 0.14, 0.55);

        var tFwd = attitude.forward;
        var tRgt = attitude.right;
        var tUp = attitude.up;
        function tPt(rx, fy, uz) {
          return [
            lp.x + tRgt[0] * (rx * markerScale) + tFwd[0] * (fy * markerScale) + tUp[0] * (uz * markerScale),
            lp.y + tRgt[1] * (rx * markerScale) + tFwd[1] * (fy * markerScale) + tUp[1] * (uz * markerScale),
            lp.z + tRgt[2] * (rx * markerScale) + tFwd[2] * (fy * markerScale) + tUp[2] * (uz * markerScale)
          ];
        }
        var tFrontL = tPt(-0.55, 0.65, 0.18);
        var tFrontR = tPt(0.55, 0.65, 0.18);
        var tBackL = tPt(-0.62, -0.58, 0.24);
        var tBackR = tPt(0.62, -0.58, 0.24);
        var tTop = tPt(0, 0.0, 0.62);
        pushVertex(dTriPos, dTriCol, tFrontL[0], tFrontL[1], tFrontL[2], 0.98, 0.62, 0.14, 0.40);
        pushVertex(dTriPos, dTriCol, tFrontR[0], tFrontR[1], tFrontR[2], 0.98, 0.62, 0.14, 0.40);
        pushVertex(dTriPos, dTriCol, tTop[0], tTop[1], tTop[2], 1.0, 0.80, 0.36, 0.52);
        pushVertex(dTriPos, dTriCol, tBackL[0], tBackL[1], tBackL[2], 0.85, 0.42, 0.08, 0.32);
        pushVertex(dTriPos, dTriCol, tTop[0], tTop[1], tTop[2], 1.0, 0.72, 0.22, 0.44);
        pushVertex(dTriPos, dTriCol, tFrontL[0], tFrontL[1], tFrontL[2], 0.98, 0.62, 0.14, 0.38);
        pushVertex(dTriPos, dTriCol, tBackR[0], tBackR[1], tBackR[2], 0.85, 0.42, 0.08, 0.32);
        pushVertex(dTriPos, dTriCol, tFrontR[0], tFrontR[1], tFrontR[2], 0.98, 0.62, 0.14, 0.38);
        pushVertex(dTriPos, dTriCol, tTop[0], tTop[1], tTop[2], 1.0, 0.72, 0.22, 0.44);

        pushLine(dLinePos, dLineCol, tFrontL[0], tFrontL[1], tFrontL[2], tFrontR[0], tFrontR[1], tFrontR[2], 1.0, 0.76, 0.24, 1.0);
        pushLine(dLinePos, dLineCol, tFrontR[0], tFrontR[1], tFrontR[2], tBackR[0], tBackR[1], tBackR[2], 0.96, 0.62, 0.14, 0.95);
        pushLine(dLinePos, dLineCol, tBackR[0], tBackR[1], tBackR[2], tBackL[0], tBackL[1], tBackL[2], 0.96, 0.62, 0.14, 0.95);
        pushLine(dLinePos, dLineCol, tBackL[0], tBackL[1], tBackL[2], tFrontL[0], tFrontL[1], tFrontL[2], 0.96, 0.62, 0.14, 0.95);

        // Twin parallel gun barrels aligned with CamDir
        var bBaseL = tPt(-0.28, 0.55, 0.22);
        var bTipL = tPt(-0.28, 2.35, 0.22);
        var bBaseR = tPt(0.28, 0.55, 0.22);
        var bTipR = tPt(0.28, 2.35, 0.22);
        pushLine(dLinePos, dLineCol, bBaseL[0], bBaseL[1], bBaseL[2], bTipL[0], bTipL[1], bTipL[2], 1.0, 0.76, 0.28, 1.0);
        pushLine(dLinePos, dLineCol, bBaseR[0], bBaseR[1], bBaseR[2], bTipR[0], bTipR[1], bTipR[2], 1.0, 0.76, 0.28, 1.0);

        var tCbt = frame.combat || null;
        if (this.showCombatFx && tCbt && isAnnWarning(tCbt.ann_misl)) {
          var tIsInc = (tCbt.ann_misl === 'MAJ_F');
          var tWCol = tIsInc ? [1.0, 0.16, 0.16, 1.0] : [0.98, 0.65, 0.06, 0.92];
          var tWr = tBaseR * (tIsInc ? 1.6 : 1.4);
          pushRingArc(dLinePos, dLineCol, tOrig, [1, 0, 0], [0, 1, 0], tWr, 0, Math.PI * 2, 4, tWCol);
        }
      } else if (inShipFlight) {
        this._lastShipSilhouetteDrawn = true;
        var lpKey = this.showShipModels ? resolveModelKeyForFrame(frame, sm, this.dataset) : null;
        var lpDef = (lpKey && global.ScReplayShipModels) ? global.ScReplayShipModels.getModel(lpKey) : null;
        var realLen = (sm && sm.size && sm.size.lengthM > 0)
          ? sm.size.lengthM
          : ((lpDef && lpDef.defaultLengthM > 0) ? lpDef.defaultLengthM : 22.0);
        var realWid = (sm && sm.size && sm.size.widthM > 0)
          ? sm.size.widthM
          : realLen * ((lpDef && lpDef.widthRatio > 0) ? lpDef.widthRatio : 0.85);
        var realHgt = (sm && sm.size && sm.size.heightM > 0)
          ? sm.size.heightM
          : realLen * ((lpDef && lpDef.heightRatio > 0) ? lpDef.heightRatio : 0.30);
        var effShipMS = (this.cameraMode === 'iso') ? (markerScale / ISO_DIST_SCALE) : markerScale;
        var dispLen, dispWid, dispHgt;
        if (this.shipScaleMode === 'true') {
          dispLen = realLen;
          dispWid = realWid;
          dispHgt = realHgt;
        } else {
          dispLen = Math.max(realLen, effShipMS * 5.2);
          dispWid = dispLen * (realWid / realLen);
          dispHgt = dispLen * (realHgt / realLen);
        }
        var lenScale = dispLen / 2.5;
        var widScale = dispWid / 2.7;
        var hgtScale = dispHgt / 0.86;
        this._lastShipScaleMeters = dispLen;

        var fwd = attitude.forward;
        var rgt = attitude.right;
        var upv = attitude.up;

        function shipPt(rx, fy, uz) {
          return [
            lp.x + rgt[0] * (rx * widScale) + fwd[0] * (fy * lenScale) + upv[0] * (uz * hgtScale),
            lp.y + rgt[1] * (rx * widScale) + fwd[1] * (fy * lenScale) + upv[1] * (uz * hgtScale),
            lp.z + rgt[2] * (rx * widScale) + fwd[2] * (fy * lenScale) + upv[2] * (uz * hgtScale)
          ];
        }

        // Low-poly 3D ship models (Technical Clay; POV always stays 'near' when showShipModels is on)
        var drewLowPoly = false;
        var maxSpdS = (this.dataset && this.dataset.maxSpeedMps > 0) ? this.dataset.maxSpeedMps : 250;
        var spdRatioS = (frame.movement && typeof frame.movement.grpc_speed_mps === 'number') ? Math.max(0, Math.min(1, frame.movement.grpc_speed_mps / maxSpdS)) : 0;
        var boostOnS = Boolean(frame.movement && frame.movement.boost_engaged === true);
        if (lpDef) {
          this._lastShipLodTier = 'near';
          if (this._shipSkinEnabled && this.gl && !this.isFallback2D) {
            this._frameShipDrawList.push({
              modelKey: lpKey,
              def: lpDef,
              origin: [lp.x, lp.y, lp.z],
              fwd: fwd, rgt: rgt, upv: upv,
              dispLen: dispLen,
              scales: computeModelAxisScales(lpDef, sm),
              iffRole: this._resolveShipIffRole(true, 'pov'),
              boostOn: boostOnS,
              livery: lpDef.livery || null,
              mfrCode: lpDef.manufacturerCode || (sm && sm.manufacturerCode) || null
            });
            drewLowPoly = true;
          } else {
            drewLowPoly = pushLowPolyShipMesh(
              dSolidTriPos, dSolidTriCol, dLinePos, dLineCol,
              [lp.x, lp.y, lp.z], fwd, rgt, upv, dispLen, lpKey, markerCol, true,
              boostOnS, sm, { lodTier: 'near', speedRatio: spdRatioS, isFallback2D: Boolean(this.isFallback2D) }
            );
          }
          if (drewLowPoly) {
            this._lastShipModelKey = lpKey;
            this._lastSolidTriCount += lpDef.triCount;
          }
          if (typeof pushTurretSockets3D === 'function') {
            this._lastTurretSocketCount += pushTurretSockets3D(dSolidTriPos, dSolidTriCol, dLinePos, dLineCol, [lp.x, lp.y, lp.z], fwd, rgt, upv, dispLen, sm, [0.95, 0.62, 0.14]);
          }
          if (typeof pushEnginePlume3D === 'function') {
            pushEnginePlume3D(dTriPos, dTriCol, dLinePos, dLineCol, [lp.x, lp.y, lp.z], fwd, rgt, upv, dispLen, boostOnS, spdRatioS, [0.24, 0.85, 1.0]);
          }
        }
        var sNose, sCockpit, sBelly, sWingL, sWingR, sTailC, sFinTop;
        if (!drewLowPoly) {
          this._lastShipModelKey = 'delta';
          // Original delta-fighter silhouette (zero CIG assets)
          sNose = shipPt(0, 1.5, 0);
          sCockpit = shipPt(0, 0.35, 0.34);
          sBelly = shipPt(0, 0.1, -0.22);
          sWingL = shipPt(-1.35, -0.78, -0.05);
          sWingR = shipPt(1.35, -0.78, -0.05);
          sTailC = shipPt(0, -1.0, 0.02);
          sFinTop = shipPt(0, -0.96, 0.64);

          // Translucent wings & dorsal fin (so roll/bank is unmistakably clear)
          pushVertex(dTriPos, dTriCol, sNose[0], sNose[1], sNose[2], 0.92, 0.96, 1.0, 0.36);
          pushVertex(dTriPos, dTriCol, sWingL[0], sWingL[1], sWingL[2], 0.90, 0.30, 0.35, 0.28);
          pushVertex(dTriPos, dTriCol, sTailC[0], sTailC[1], sTailC[2], 0.35, 0.62, 0.92, 0.24);

          pushVertex(dTriPos, dTriCol, sNose[0], sNose[1], sNose[2], 0.92, 0.96, 1.0, 0.36);
          pushVertex(dTriPos, dTriCol, sTailC[0], sTailC[1], sTailC[2], 0.35, 0.62, 0.92, 0.24);
          pushVertex(dTriPos, dTriCol, sWingR[0], sWingR[1], sWingR[2], 0.20, 0.90, 0.52, 0.28);

          pushVertex(dTriPos, dTriCol, sCockpit[0], sCockpit[1], sCockpit[2], 0.35, 0.85, 0.98, 0.32);
          pushVertex(dTriPos, dTriCol, sTailC[0], sTailC[1], sTailC[2], 0.25, 0.65, 0.95, 0.22);
          pushVertex(dTriPos, dTriCol, sFinTop[0], sFinTop[1], sFinTop[2], 0.25, 0.95, 0.95, 0.42);

          // Crisp hull wireframe with port=red / starboard=green navigation wing accents
          pushLine(dLinePos, dLineCol, sNose[0], sNose[1], sNose[2], sWingL[0], sWingL[1], sWingL[2], 0.96, 0.32, 0.36, 0.98);
          pushLine(dLinePos, dLineCol, sWingL[0], sWingL[1], sWingL[2], sTailC[0], sTailC[1], sTailC[2], 0.96, 0.32, 0.36, 0.92);
          pushLine(dLinePos, dLineCol, sNose[0], sNose[1], sNose[2], sWingR[0], sWingR[1], sWingR[2], 0.22, 0.92, 0.52, 0.98);
          pushLine(dLinePos, dLineCol, sWingR[0], sWingR[1], sWingR[2], sTailC[0], sTailC[1], sTailC[2], 0.22, 0.92, 0.52, 0.92);
          pushLine(dLinePos, dLineCol, sNose[0], sNose[1], sNose[2], sCockpit[0], sCockpit[1], sCockpit[2], markerCol[0], markerCol[1], markerCol[2], 1.0);
          pushLine(dLinePos, dLineCol, sCockpit[0], sCockpit[1], sCockpit[2], sFinTop[0], sFinTop[1], sFinTop[2], 0.25, 0.95, 0.95, 1.0);
          pushLine(dLinePos, dLineCol, sFinTop[0], sFinTop[1], sFinTop[2], sTailC[0], sTailC[1], sTailC[2], 0.25, 0.95, 0.95, 1.0);
          pushLine(dLinePos, dLineCol, sNose[0], sNose[1], sNose[2], sBelly[0], sBelly[1], sBelly[2], 0.70, 0.85, 1.0, 0.85);
          pushLine(dLinePos, dLineCol, sBelly[0], sBelly[1], sBelly[2], sTailC[0], sTailC[1], sTailC[2], 0.70, 0.85, 1.0, 0.85);
        } else {
          sTailC = shipPt(0, -1.0, 0.02);
        }

        // Boost afterburner plume
        if (frame.movement && frame.movement.boost_engaged === true) {
          var bTip = shipPt(0, -2.55, 0.02);
          var bL = shipPt(-0.32, -1.02, 0.02);
          var bR = shipPt(0.32, -1.02, 0.02);
          pushVertex(dTriPos, dTriCol, bL[0], bL[1], bL[2], 0.25, 0.92, 1.0, 0.68);
          pushVertex(dTriPos, dTriCol, bR[0], bR[1], bR[2], 0.25, 0.92, 1.0, 0.68);
          pushVertex(dTriPos, dTriCol, bTip[0], bTip[1], bTip[2], 1.0, 1.0, 1.0, 0.85);
          pushLine(dLinePos, dLineCol, sTailC[0], sTailC[1], sTailC[2], bTip[0], bTip[1], bTip[2], 0.35, 0.95, 1.0, 1.0);
        }

        // Adaptive 1/2/4-face Shield Dome (Fresnel 3D) + crisp base ring (ShipDB override when available)
        var veh = frame.vehicle || {};
        var cbt = frame.combat || null;
        var hitActive = Boolean(cbt && isAnnWarning(cbt.ann_hit));
        var faces = Array.isArray(veh.shield_faces) ? veh.shield_faces : [];
        var dbFaces = (sm && sm.shield && (sm.shield.faces === 1 || sm.shield.faces === 4)) ? sm.shield.faces : 0;
        var hasShield = faces.length > 0 || (veh.shield_level !== null && veh.shield_level !== undefined) || dbFaces > 0;
        var shR = Math.max(dispLen * 0.64, dispWid * 0.58);
        this._lastShieldRadiusM = (this.showCombatFx && hasShield) ? shR : 0;
        if (this.showCombatFx && hasShield) {
          var originShip = [lp.x, lp.y, lp.z];
          var targetFaceCount = dbFaces > 0 ? dbFaces : (faces.length <= 1 ? 1 : (faces.length === 2 ? 2 : 4));
          var domeLevels = faces.length ? faces : [veh.shield_level];
          if (this._fresnelEnabled && typeof pushFresnelShieldDome3D === 'function') {
            this._lastFresnelTriCount += pushFresnelShieldDome3D(
              dFresnelPos, dFresnelNorm, dFresnelCol, dLinePos, dLineCol,
              originShip, fwd, rgt, upv, shR, domeLevels, targetFaceCount === 4 ? 4 : 1, hitActive
            );
          }
          if (targetFaceCount === 1) {
            this._lastShieldFaceCount = 1;
            var lvl1 = faces.length >= 1 ? faces[0] : veh.shield_level;
            var sc1 = shieldColorForLevel(lvl1, hitActive);
            pushRingArc(dLinePos, dLineCol, originShip, rgt, fwd, shR, 0, Math.PI * 2, 28, sc1);
          } else if (targetFaceCount === 2) {
            this._lastShieldFaceCount = 2;
            pushRingArc(dLinePos, dLineCol, originShip, rgt, fwd, shR, 0, Math.PI, 14, shieldColorForLevel(faces[0], hitActive));
            pushRingArc(dLinePos, dLineCol, originShip, rgt, fwd, shR, Math.PI, Math.PI * 2, 14, shieldColorForLevel(faces[1], hitActive));
          } else {
            this._lastShieldFaceCount = 4;
            var gap = 0.08;
            var q0 = (faces.length > 0 && faces[0] !== undefined) ? faces[0] : veh.shield_level;
            var q1 = (faces.length > 1 && faces[1] !== undefined) ? faces[1] : veh.shield_level;
            var q2 = (faces.length > 2 && faces[2] !== undefined) ? faces[2] : veh.shield_level;
            var q3 = (faces.length > 3 && faces[3] !== undefined) ? faces[3] : veh.shield_level;
            pushRingArc(dLinePos, dLineCol, originShip, rgt, fwd, shR, Math.PI * 0.25 + gap, Math.PI * 0.75 - gap, 8, shieldColorForLevel(q0, hitActive));
            pushRingArc(dLinePos, dLineCol, originShip, rgt, fwd, shR, -Math.PI * 0.25 + gap, Math.PI * 0.25 - gap, 8, shieldColorForLevel(q1, hitActive));
            pushRingArc(dLinePos, dLineCol, originShip, rgt, fwd, shR, Math.PI * 1.25 + gap, Math.PI * 1.75 - gap, 8, shieldColorForLevel(q2, hitActive));
            pushRingArc(dLinePos, dLineCol, originShip, rgt, fwd, shR, Math.PI * 0.75 + gap, Math.PI * 1.25 - gap, 8, shieldColorForLevel(q3, hitActive));
          }
        }

        // Missile Warning Halo
        if (this.showCombatFx && cbt && isAnnWarning(cbt.ann_misl)) {
          var isInc = (cbt.ann_misl === 'MAJ_F');
          var wCol = isInc ? [1.0, 0.16, 0.16, 1.0] : [0.98, 0.65, 0.06, 0.92];
          var wr = shR * (isInc ? 1.38 : 1.24);
          var w0 = [lp.x + fwd[0] * wr, lp.y + fwd[1] * wr, lp.z + fwd[2] * wr];
          var w1 = [lp.x + rgt[0] * wr, lp.y + rgt[1] * wr, lp.z + rgt[2] * wr];
          var w2 = [lp.x - fwd[0] * wr, lp.y - fwd[1] * wr, lp.z - fwd[2] * wr];
          var w3 = [lp.x - rgt[0] * wr, lp.y - rgt[1] * wr, lp.z - rgt[2] * wr];
          pushLine(dLinePos, dLineCol, w0[0], w0[1], w0[2], w1[0], w1[1], w1[2], wCol[0], wCol[1], wCol[2], wCol[3]);
          pushLine(dLinePos, dLineCol, w1[0], w1[1], w1[2], w2[0], w2[1], w2[2], wCol[0], wCol[1], wCol[2], wCol[3]);
          pushLine(dLinePos, dLineCol, w2[0], w2[1], w2[2], w3[0], w3[1], w3[2], wCol[0], wCol[1], wCol[2], wCol[3]);
          pushLine(dLinePos, dLineCol, w3[0], w3[1], w3[2], w0[0], w0[1], w0[2], wCol[0], wCol[1], wCol[2], wCol[3]);
        }

        // V0.2.5b: ShipDB Weapon Firing Arcs (only mounts with angle_limits)
        if (this.showWeaponArcs && sm && sm.weaponMounts && Array.isArray(sm.weaponMounts.list)) {
          var effArcCamDist = (this.cameraMode === 'iso') ? (camDist / ISO_DIST_SCALE) : camDist;
          var arcLen = this.shipScaleMode === 'true'
            ? Math.max(12.0, this._lastShipScaleMeters * 1.45)
            : Math.max(this._lastShipScaleMeters * 1.35, Math.min(effArcCamDist * 0.14, 160));
          var deg2radW = Math.PI / 180.0;
          var wList = sm.weaponMounts.list;
          for (var wai = 0; wai < wList.length; wai++) {
            var mt = wList[wai];
            if (!mt || !mt.angle_limits || typeof mt.angle_limits !== 'object') continue;
            var al = mt.angle_limits;
            var hasYawArr = Array.isArray(al.yaw) && al.yaw.length >= 2 && isFinite(al.yaw[0]) && isFinite(al.yaw[1]);
            var hasPitchArr = Array.isArray(al.pitch) && al.pitch.length >= 2 && isFinite(al.pitch[0]) && isFinite(al.pitch[1]);
            if (!hasYawArr && !hasPitchArr) continue;

            var hint = mt.location_hint || {};
            var lx = 0, ly = 0.25, lz = 0.1;
            if (hint.longitudinal === 'front') ly = 0.85;
            else if (hint.longitudinal === 'rear') ly = -0.75;
            if (hint.lateral === 'left') lx = -0.75;
            else if (hint.lateral === 'right') lx = 0.75;
            if (hint.vertical === 'top') lz = 0.45;
            else if (hint.vertical === 'bottom') lz = -0.35;

            var mOrig = shipPt(lx, ly, lz);
            var catW = String(mt.category || '');
            var rgbW = catW.indexOf('pdc') >= 0
              ? [0.78, 0.48, 1.0]
              : (catW.indexOf('turret') >= 0 ? [1.0, 0.52, 0.20] : [0.32, 0.94, 0.55]);

            var yMin = hasYawArr ? al.yaw[0] : -10;
            var yMax = hasYawArr ? al.yaw[1] : 10;
            var pMin = hasPitchArr ? al.pitch[0] : (hint.vertical === 'top' ? -15 : (hint.vertical === 'bottom' ? -75 : -40));
            var pMax = hasPitchArr ? al.pitch[1] : (hint.vertical === 'top' ? 75 : (hint.vertical === 'bottom' ? 15 : 40));

            var ySegs = Math.max(4, Math.min(20, Math.round(Math.abs(yMax - yMin) / 15)));
            var prevYawPt = null;
            for (var ys = 0; ys <= ySegs; ys++) {
              var ya = (yMin + (yMax - yMin) * (ys / ySegs)) * deg2radW;
              var cyw = Math.cos(ya);
              var syw = Math.sin(ya);
              var wp = [
                mOrig[0] + (fwd[0] * cyw + rgt[0] * syw) * arcLen,
                mOrig[1] + (fwd[1] * cyw + rgt[1] * syw) * arcLen,
                mOrig[2] + (fwd[2] * cyw + rgt[2] * syw) * arcLen
              ];
              if (prevYawPt) {
                pushLine(dLinePos, dLineCol, prevYawPt[0], prevYawPt[1], prevYawPt[2], wp[0], wp[1], wp[2], rgbW[0], rgbW[1], rgbW[2], 0.58);
                pushVertex(dTriPos, dTriCol, mOrig[0], mOrig[1], mOrig[2], rgbW[0], rgbW[1], rgbW[2], 0.11);
                pushVertex(dTriPos, dTriCol, prevYawPt[0], prevYawPt[1], prevYawPt[2], rgbW[0], rgbW[1], rgbW[2], 0.08);
                pushVertex(dTriPos, dTriCol, wp[0], wp[1], wp[2], rgbW[0], rgbW[1], rgbW[2], 0.08);
              }
              if (ys === 0 || ys === ySegs) {
                pushLine(dLinePos, dLineCol, mOrig[0], mOrig[1], mOrig[2], wp[0], wp[1], wp[2], rgbW[0], rgbW[1], rgbW[2], 0.58);
              }
              prevYawPt = wp;
            }

            // Elevation pitch arc wireframe
            var pSegs = Math.max(4, Math.min(12, Math.round(Math.abs(pMax - pMin) / 15)));
            var prevPitchPt = null;
            for (var ps = 0; ps <= pSegs; ps++) {
              var pa = (pMin + (pMax - pMin) * (ps / pSegs)) * deg2radW;
              var cpw = Math.cos(pa);
              var spw = Math.sin(pa);
              var pp = [
                mOrig[0] + (fwd[0] * cpw + upv[0] * spw) * arcLen * 0.78,
                mOrig[1] + (fwd[1] * cpw + upv[1] * spw) * arcLen * 0.78,
                mOrig[2] + (fwd[2] * cpw + upv[2] * spw) * arcLen * 0.78
              ];
              if (prevPitchPt) {
                pushLine(dLinePos, dLineCol, prevPitchPt[0], prevPitchPt[1], prevPitchPt[2], pp[0], pp[1], pp[2], rgbW[0], rgbW[1], rgbW[2], 0.45);
              }
              prevPitchPt = pp;
            }

            this._lastWeaponArcCount++;
          }
        }
      } else {
        // Upgraded procedural low-poly armored FPS/EVA operator (counted in _lastOperatorTriCount, NEVER _lastSolidTriCount)
        var avCol = [0.20, 0.88, 0.52, 1.0]; // FPS_SURFACE emerald
        if (actorSubMode === 'EVA_ZERO_G' || actorMode === 'EVA') avCol = [0.18, 0.88, 0.96, 1.0];
        else if (actorSubMode === 'FPS_IN_SHIP') avCol = [0.18, 0.85, 0.78, 1.0];
        else if (actorSubMode === 'FPS_STATION') avCol = [0.20, 0.88, 0.56, 1.0];
        else if (actorMode === 'SEAT' || actorMode === 'GROUND') avCol = [0.92, 0.74, 0.36, 1.0];
        else if (actorMode === 'TURRET') avCol = [0.98, 0.62, 0.14, 1.0];

        var fl = computeLocalFloorBasis(frame, this.model.frameName, attitude, this.model && this.model.enuBasis);
        this._lastFloorSource = fl.floorSource || 'deck_upright';
        var opScale = (this.model.frameName === 'SHIP_LOCAL' || this.shipScaleMode === 'true')
          ? 1.80
          : (b.radius < 120
              ? Math.max(1.80, Math.min(2.20, markerScale * 1.35))
              : Math.max(1.80, markerScale * 1.45));
        var opLoco = (frame && frame.actor && frame.actor.locomotion) ? String(frame.actor.locomotion) : '';
        var opHealth = (frame && frame.actor && typeof frame.actor.health === 'number') ? frame.actor.health : null;
        var opEyePos = this._lastEyePos || this._getEyePos();
        var opCamDist = Math.hypot(lp.x - opEyePos[0], lp.y - opEyePos[1], lp.z - opEyePos[2]);
        var effOpDist = (this.cameraMode === 'iso') ? (opCamDist / ISO_DIST_SCALE) : opCamDist;
        var usePuck = Boolean(effOpDist >= 45.0 || this.cameraMode === 'top');
        var isEvaOp = (actorSubMode === 'EVA_ZERO_G' || actorMode === 'EVA');
        var bodyB = (typeof computeDecoupledBodyBasis === 'function') ? computeDecoupledBodyBasis({
          frames: this.dataset.frames,
          localPositions: this.model.localPositions,
          frameIndex: idx,
          frameName: this.model.frameName,
          floorBasis: fl,
          lookAtt: lookAttitude,
          camConvention: this.camConvention,
          model: this.model,
          isEva: isEvaOp,
          isDowned: (actorMode === 'DOWNED')
        }) : null;
        if (bodyB && isFinite(bodyB.bodyYawLagDeg)) this._lastBodyYawLagDeg = bodyB.bodyYawLagDeg;
        if (usePuck && typeof pushOperatorPuck25D === 'function') {
          this._lastOperatorLod = 'puck';
          this._lastOperatorTriCount += pushOperatorPuck25D(
            dSolidTriPos, dSolidTriCol, dLinePos, dLineCol,
            [lp.x, lp.y, lp.z], fl, lookAttitude, opScale, avCol,
            { isHostile: false }
          );
        } else if (typeof pushOperatorModel3D === 'function') {
          this._lastOperatorLod = 'bust';
          this._lastOperatorTriCount += pushOperatorModel3D(
            dSolidTriPos, dSolidTriCol, dLinePos, dLineCol,
            [lp.x, lp.y, lp.z], fl, lookAttitude, opScale, avCol,
            {
              locomotion: opLoco,
              isEva: isEvaOp,
              isDowned: (actorMode === 'DOWNED'),
              health: opHealth,
              isHostile: false,
              weaponSlot: null,
              bodyBasis: bodyB
            }
          );
        }
      }

      // CamDir + FOV cone (always follows actual pilot lookAttitude, supports hide toggle & G-Vision)
      var camVec = lookAttitude ? { x: lookAttitude.forward[0], y: lookAttitude.forward[1], z: lookAttitude.forward[2] } : (function (v, m, tRel) {
        if (!v || !global.ScReplayParser) return v;
        var yDeg = global.ScReplayParser.evalPlanetCamYawDeg ? global.ScReplayParser.evalPlanetCamYawDeg(m, tRel) : (m && m.planetCamYawDeg ? m.planetCamYawDeg : 0);
        if (yDeg && global.ScReplayParser.rotateVecYawDeg) v = global.ScReplayParser.rotateVecYawDeg(v, yDeg);
        if (m && m.enuBasis && global.ScReplayParser.rotateVecToEnu) v = global.ScReplayParser.rotateVecToEnu(v, m.enuBasis);
        return v;
      })(global.ScReplayParser.computeCamDirVector(activeLook.cam_dir, this.camConvention), this.model, curRelT);
      if (this.showFovCone && camVec && !isDeadMode) {
        var isDerivedLook = (this.model.filterMode !== 'raw' && activeLook && (activeLook.status === 'interpolated' || activeLook.status === 'held'));
        var effCamDist = (this.cameraMode === 'iso') ? (camDist / ISO_DIST_SCALE) : camDist;
        var baseConeLen;
        if (this.shipScaleMode === 'true') {
          if (this.model.frameName === 'SHIP_LOCAL') {
            baseConeLen = 5.5;
          } else if (!inShipFlight && !inTurretView) {
            baseConeLen = (actorMode === 'EVA' || actorSubMode === 'EVA_ZERO_G') ? 16.0 : 10.0;
          } else {
            var shipRefLen = (this._lastShipScaleMeters > 0) ? this._lastShipScaleMeters : 22.0;
            baseConeLen = Math.max(24.0, Math.min(120.0, shipRefLen * 2.1));
          }
        } else if (this.model.frameName === 'SHIP_LOCAL') {
          baseConeLen = Math.max(1.2, Math.min(effCamDist * 0.16, Math.max(4.0, Math.min(18.0, b.radius * 0.45))));
        } else if (!inShipFlight && b.radius < 250) {
          baseConeLen = Math.max(1.8, Math.min(effCamDist * 0.16, Math.max(8.0, Math.min(40.0, b.radius * 0.45))));
        } else {
          baseConeLen = Math.max(2.0, Math.min(effCamDist * 0.16, Math.max(180, b.radius * 0.55)));
        }
        var rawFov = activeLook.fov_deg !== null ? activeLook.fov_deg : 70;
        var clampedFov = Math.max(8, Math.min(145, rawFov));
        var gv = (this.showGVision && this.dataset.gVision && this.dataset.gVision[idx]) ? this.dataset.gVision[idx] : null;
        var gvActive = Boolean(gv && gv.severity >= 0.12);
        var coneLen = gvActive ? (baseConeLen * gv.lenScale) : baseConeLen;
        var effFov = gvActive ? Math.max(10, clampedFov * gv.fovScale) : clampedFov;
        this._lastConeLen = coneLen;
        this._lastGVisionState = gvActive ? gv.state : 'nominal';
        this._lastEffectiveFovDeg = effFov;

        var halfAngleRad = (effFov * 0.5) * (Math.PI / 180.0);
        var coneRadius = coneLen * Math.tan(halfAngleRad);
        var basis = lookAttitude ? { d: lookAttitude.forward, right: lookAttitude.right, up: lookAttitude.up } : buildOrthonormalBasis(camVec);
        var tip = [lp.x, lp.y, lp.z];
        var centerBase = [
          lp.x + basis.d[0] * coneLen,
          lp.y + basis.d[1] * coneLen,
          lp.z + basis.d[2] * coneLen
        ];

        var isTurretCone = (actorMode === 'TURRET');
        var rayCol = isTurretCone ? [1.0, 0.72, 0.22] : (isDerivedLook ? [0.45, 0.72, 0.98] : [0.18, 0.95, 0.85]);
        var wireCol = isTurretCone ? [0.98, 0.58, 0.16] : (isDerivedLook ? [0.45, 0.72, 0.98] : [0.22, 0.82, 0.95]);
        var faceTipCol = isTurretCone ? [0.98, 0.58, 0.16] : (isDerivedLook ? [0.38, 0.62, 0.96] : [0.20, 0.78, 0.96]);
        var faceBaseCol = isTurretCone ? [0.85, 0.42, 0.10] : (isDerivedLook ? [0.28, 0.52, 0.92] : [0.12, 0.68, 0.92]);
        var faceAlphaTip = this.activeLens === 'race' ? 0.14 : 0.28;
        var faceAlphaBase = this.activeLens === 'race' ? 0.04 : 0.10;
        if (gvActive) {
          if (gv.state === 'redout') {
            rayCol = [0.98, 0.24, 0.24];
            wireCol = [0.92, 0.18, 0.22];
            faceTipCol = [0.85, 0.12, 0.16];
            faceBaseCol = [0.55, 0.06, 0.10];
            faceAlphaTip = 0.36;
            faceAlphaBase = 0.16;
          } else {
            // +G tunnel vision / G-LOC blackout
            var darkMix = gv.state === 'gloc' ? 0.18 : (0.55 - gv.severity * 0.32);
            rayCol = [0.45 * darkMix + 0.25, 0.50 * darkMix + 0.22, 0.58 * darkMix + 0.20];
            wireCol = [0.35 + darkMix * 0.3, 0.36 + darkMix * 0.3, 0.40 + darkMix * 0.3];
            faceTipCol = [0.06, 0.07, 0.10];
            faceBaseCol = [0.02, 0.02, 0.04];
            faceAlphaTip = 0.48;
            faceAlphaBase = 0.24;
          }
        }

        // Center look ray + FOV Style (Auto: Floor Carpet + Pitch Ray in FPS, Fresnel Cone in Flight/Turret/EVA)
        var isFpsStyleActor = (actorMode === 'FPS' || actorMode === 'DOWNED' || actorMode === 'SEAT' || actorMode === 'GROUND');
        var effFovStyle = (this.fovStyle === 'carpet' || this.fovStyle === 'cone')
          ? this.fovStyle
          : (isFpsStyleActor ? 'carpet' : 'cone');
        if (effFovStyle === 'carpet' && typeof pushFovCarpetAndRay3D === 'function') {
          this._lastFovRenderMode = 'carpet';
          var flFov = computeLocalFloorBasis(frame, this.model.frameName, attitude, this.model && this.model.enuBasis);
          pushFovCarpetAndRay3D(
            dTriPos, dTriCol, dLinePos, dLineCol,
            tip, flFov, lookAttitude || { forward: basis.d, right: basis.right, up: basis.up },
            effFov, rayCol,
            {
              isInterior: (this.model.frameName === 'SHIP_LOCAL'),
              isSecondary: false,
              rangeM: coneLen
            }
          );
        } else {
          this._lastFovRenderMode = 'cone';
          pushLine(dLinePos, dLineCol, tip[0], tip[1], tip[2], centerBase[0], centerBase[1], centerBase[2], rayCol[0], rayCol[1], rayCol[2], 1.0);
          if (this._fresnelEnabled && typeof pushFresnelCone3D === 'function') {
            this._lastFresnelTriCount += pushFresnelCone3D(
              dFresnelPos, dFresnelNorm, dFresnelCol, dLinePos, dLineCol,
              tip, basis, coneLen, effFov, wireCol, faceAlphaTip, 24
            );
          } else {
            var segs = 16;
            var ring = [];
            for (var c = 0; c < segs; c++) {
              var th = (c / segs) * Math.PI * 2;
              var ct = Math.cos(th);
              var st = Math.sin(th);
              ring.push([
                centerBase[0] + (basis.right[0] * ct + basis.up[0] * st) * coneRadius,
                centerBase[1] + (basis.right[1] * ct + basis.up[1] * st) * coneRadius,
                centerBase[2] + (basis.right[2] * ct + basis.up[2] * st) * coneRadius
              ]);
            }
            for (var c2 = 0; c2 < segs; c2++) {
              var pA = ring[c2];
              var pB = ring[(c2 + 1) % segs];
              pushLine(dLinePos, dLineCol, pA[0], pA[1], pA[2], pB[0], pB[1], pB[2], wireCol[0], wireCol[1], wireCol[2], 0.88);
              if (c2 % 4 === 0) {
                pushLine(dLinePos, dLineCol, tip[0], tip[1], tip[2], pA[0], pA[1], pA[2], wireCol[0], wireCol[1], wireCol[2], 0.70);
              }
              pushVertex(dTriPos, dTriCol, tip[0], tip[1], tip[2], faceTipCol[0], faceTipCol[1], faceTipCol[2], faceAlphaTip);
              pushVertex(dTriPos, dTriCol, pA[0], pA[1], pA[2], faceBaseCol[0], faceBaseCol[1], faceBaseCol[2], faceAlphaBase);
              pushVertex(dTriPos, dTriCol, pB[0], pB[1], pB[2], faceBaseCol[0], faceBaseCol[1], faceBaseCol[2], faceAlphaBase);
            }
          }
        }

        // Faint dashed ghost ring at nominal FOV so peripheral vision loss is unmistakable
        if (gvActive && effFov < clampedFov - 2) {
          var nomBase = [
            lp.x + basis.d[0] * baseConeLen,
            lp.y + basis.d[1] * baseConeLen,
            lp.z + basis.d[2] * baseConeLen
          ];
          var nomRadius = baseConeLen * Math.tan((clampedFov * 0.5) * (Math.PI / 180.0));
          var ghostCol = gv.state === 'redout' ? [0.95, 0.30, 0.30, 0.34] : [0.55, 0.65, 0.78, 0.30];
          for (var gSeg = 0; gSeg < 24; gSeg += 2) {
            var a0 = (gSeg / 24) * Math.PI * 2;
            var a1 = ((gSeg + 1) / 24) * Math.PI * 2;
            pushLine(
              dLinePos, dLineCol,
              nomBase[0] + (basis.right[0] * Math.cos(a0) + basis.up[0] * Math.sin(a0)) * nomRadius,
              nomBase[1] + (basis.right[1] * Math.cos(a0) + basis.up[1] * Math.sin(a0)) * nomRadius,
              nomBase[2] + (basis.right[2] * Math.cos(a0) + basis.up[2] * Math.sin(a0)) * nomRadius,
              nomBase[0] + (basis.right[0] * Math.cos(a1) + basis.up[0] * Math.sin(a1)) * nomRadius,
              nomBase[1] + (basis.right[1] * Math.cos(a1) + basis.up[1] * Math.sin(a1)) * nomRadius,
              nomBase[2] + (basis.right[2] * Math.cos(a1) + basis.up[2] * Math.sin(a1)) * nomRadius,
              ghostCol[0], ghostCol[1], ghostCol[2], ghostCol[3]
            );
          }
        }
      }

      // 3D Velocity Vector arrow (ship flight only)
      var velVec = (this.showVelocityVector &&
                    this.model.frameName !== 'SHIP_LOCAL' &&
                    frame.actorContext &&
                    frame.actorContext.inShip &&
                    this.model.velocityVectors)
        ? ((this.primarySample && this.primarySample.inTimeRange && this.primarySample.velVec)
            ? this.primarySample.velVec
            : this.model.velocityVectors[idx])
        : null;
      if (velVec) {
        var maxSpd = (this.dataset && this.dataset.maxSpeedMps > 0) ? this.dataset.maxSpeedMps : 100;
        var spdRatio = Math.max(0, Math.min(1, velVec.displaySpeedMps / maxSpd));
        var effVelCamDist = (this.cameraMode === 'iso') ? (camDist / ISO_DIST_SCALE) : camDist;
        var velLen;
        if (this.shipScaleMode === 'true') {
          var velRefLen = (this._lastShipScaleMeters > 0) ? this._lastShipScaleMeters : 22.0;
          velLen = Math.max(18.0, Math.min(140.0, velRefLen * (1.2 + 1.4 * spdRatio)));
        } else {
          velLen = Math.max(2.5, Math.min(effVelCamDist * (0.14 + 0.10 * spdRatio), Math.max(220, b.radius * 0.62)));
        }
        this._lastVelVecLen = velLen;
        this._lastVelVecVisible = true;

        var vBasis = buildOrthonormalBasis(velVec);
        var vTip = [
          lp.x + vBasis.d[0] * velLen,
          lp.y + vBasis.d[1] * velLen,
          lp.z + vBasis.d[2] * velLen
        ];
        var headLen = velLen * 0.18;
        var headR = velLen * 0.055;
        var vBase = [
          vTip[0] - vBasis.d[0] * headLen,
          vTip[1] - vBasis.d[1] * headLen,
          vTip[2] - vBasis.d[2] * headLen
        ];

        // Amber/gold shaft (distinct from teal/blue-violet FOV cone)
        pushLine(dLinePos, dLineCol, lp.x, lp.y, lp.z, vBase[0], vBase[1], vBase[2], 1.0, 0.72, 0.12, 1.0);
        pushLine(dLinePos, dLineCol, vBase[0], vBase[1], vBase[2], vTip[0], vTip[1], vTip[2], 1.0, 0.88, 0.35, 1.0);

        var hSegs = 8;
        var hRing = [];
        for (var hc = 0; hc < hSegs; hc++) {
          var hth = (hc / hSegs) * Math.PI * 2;
          var hct = Math.cos(hth);
          var hst = Math.sin(hth);
          hRing.push([
            vBase[0] + (vBasis.right[0] * hct + vBasis.up[0] * hst) * headR,
            vBase[1] + (vBasis.right[1] * hct + vBasis.up[1] * hst) * headR,
            vBase[2] + (vBasis.right[2] * hct + vBasis.up[2] * hst) * headR
          ]);
        }
        for (var hc2 = 0; hc2 < hSegs; hc2++) {
          var hpA = hRing[hc2];
          var hpB = hRing[(hc2 + 1) % hSegs];
          pushLine(dLinePos, dLineCol, hpA[0], hpA[1], hpA[2], hpB[0], hpB[1], hpB[2], 1.0, 0.78, 0.22, 0.95);
          pushLine(dLinePos, dLineCol, vTip[0], vTip[1], vTip[2], hpA[0], hpA[1], hpA[2], 1.0, 0.88, 0.35, 0.95);
          pushVertex(dTriPos, dTriCol, vTip[0], vTip[1], vTip[2], 1.0, 0.88, 0.35, 0.70);
          pushVertex(dTriPos, dTriCol, hpA[0], hpA[1], hpA[2], 1.0, 0.68, 0.10, 0.55);
          pushVertex(dTriPos, dTriCol, hpB[0], hpB[1], hpB[2], 1.0, 0.68, 0.10, 0.55);
        }
      }
    }

    // Cutaway Holo-Shell / Wireframe Cage centered on SHIP_LOCAL origin (solid tris strictly 0)
    var effShellMode = this.showShipInteriorShell ? (this.shipShellMode === 'cage' ? 'cage' : 'cutaway') : 'grid';
    this._lastShipCutawayMode = effShellMode;
    if (this.model.frameName === 'SHIP_LOCAL' && effShellMode !== 'grid') {
      var shellKey = resolveModelKeyForFrame(frame, sm, this.dataset);
      if (!shellKey && this.dataset && Array.isArray(this.dataset.frames)) {
        for (var sfi = 0; sfi < this.dataset.frames.length; sfi++) {
          var candKey = resolveModelKeyForFrame(this.dataset.frames[sfi], sm, this.dataset);
          if (candKey) { shellKey = candKey; break; }
        }
      }
      if (!shellKey && global.ScReplayShipModels && typeof global.ScReplayShipModels.getModel === 'function') {
        shellKey = 'arch:gunship_dropship';
      }
      var shellDef = (shellKey && global.ScReplayShipModels) ? global.ScReplayShipModels.getModel(shellKey) : null;
      if (shellDef) {
        var shellLen = (sm && sm.size && sm.size.lengthM > 0)
          ? sm.size.lengthM
          : Math.max(shellDef.defaultLengthM || 20, b.validPointCount > 0 ? b.radius * 2.2 : 0);
        var shipOrig = (this.model && this.model.origin) ? this.model.origin : { x: 0, y: 0, z: 0 };
        var trueOrig = [-shipOrig.x, -shipOrig.y, -shipOrig.z];
        var dCenter = Math.hypot(trueOrig[0] - b.centerX, trueOrig[1] - b.centerY, trueOrig[2] - b.centerZ);
        var shellOrigin = (dCenter <= Math.max(shellLen, b.radius * 2.5, 25))
          ? trueOrig
          : [b.centerX, b.centerY, b.centerZ];

        var int25dObj = (global.ScReplayShipModels && typeof global.ScReplayShipModels.getInteriorForShip === 'function')
          ? global.ScReplayShipModels.getInteriorForShip({ frame: frame, shipMetrics: sm, modelKey: shellKey })
          : null;
        if (!int25dObj && global.ScReplayShipModels && typeof global.ScReplayShipModels.getInteriorForShip === 'function' && this.dataset && Array.isArray(this.dataset.frames)) {
          for (var ifi = 0; ifi < this.dataset.frames.length && !int25dObj; ifi++) {
            int25dObj = global.ScReplayShipModels.getInteriorForShip({ frame: this.dataset.frames[ifi], shipMetrics: sm, modelKey: shellKey });
          }
        }

        if (int25dObj && Array.isArray(int25dObj.decks) && int25dObj.decks.length > 0) {
          var intScales = computeModelAxisScales(shellDef, sm);
          var lazyInt = this._getOrLazyBuildInterior25d(int25dObj, shellLen);
          var hullScaleM = lazyInt.intScaleM;
          var intOrigin = [
            shellOrigin[0] + lazyInt.originOffsetM[0],
            shellOrigin[1] + lazyInt.originOffsetM[1],
            shellOrigin[2] + lazyInt.originOffsetM[2]
          ];
          var hasZSlice = Boolean(this.shipZFilter && (isFinite(this.shipZFilter.zMin) || isFinite(this.shipZFilter.zMax)));
          var zFilterMin = (this.shipZFilter && isFinite(this.shipZFilter.zMin)) ? (this.shipZFilter.zMin - shipOrig.z) : -Infinity;
          var zFilterMax = (this.shipZFilter && isFinite(this.shipZFilter.zMax)) ? (this.shipZFilter.zMax - shipOrig.z) : Infinity;

          // Subtle outer hull filigree for unmistakable bow/stern orientation
          var iv = shellDef.verts;
          var ie = (shellDef.creaseEdges && shellDef.creaseEdges.length >= 2) ? shellDef.creaseEdges : (shellDef.edges || []);
          var intEdgeCount = 0;
          for (var iei = 0; iei < ie.length; iei += 2) {
            var ia = ie[iei] * 3, ib = ie[iei + 1] * 3;
            var iza = intOrigin[2] + iv[ia + 2] * hullScaleM * intScales.sz;
            var izb = intOrigin[2] + iv[ib + 2] * hullScaleM * intScales.sz;
            if (effShellMode === 'cutaway' && hasZSlice && iza > zFilterMax + 0.8 && izb > zFilterMax + 0.8) continue;
            pushLine(
              dShellLinePos, dShellLineCol,
              intOrigin[0] + iv[ia] * hullScaleM * intScales.sx, intOrigin[1] + iv[ia + 1] * hullScaleM, iza,
              intOrigin[0] + iv[ib] * hullScaleM * intScales.sx, intOrigin[1] + iv[ib + 1] * hullScaleM, izb,
              0.40, 0.58, 0.78, 0.11
            );
            intEdgeCount++;
          }

          var deckAlphas = new Float32Array(lazyInt.decks.length);
          var activeDeckCount = 0;
          var calloutsOut = [];
          var useInteriorVbo = Boolean(!this.isFallback2D && this.gl && this._interior25dProgramEnabled && this.interior25dProgram);
          var fbLines = lazyInt.lineData;

          for (var dkIdx = 0; dkIdx < lazyInt.decks.length; dkIdx++) {
            var dkg = lazyInt.decks[dkIdx];
            var dkZWorld = intOrigin[2] + dkg.z0M;
            var dkActive = !hasZSlice || (dkZWorld >= zFilterMin - 1.5 && dkZWorld <= zFilterMax + 1.5);
            var alphaMul = dkActive ? 1.0 : 0.22;
            deckAlphas[dkIdx] = alphaMul;
            if (dkActive) activeDeckCount++;
            intEdgeCount += dkg.archEdgeCount;

            if (!useInteriorVbo && fbLines && dkg.lineVertCount >= 2) {
              var lfEnd = dkg.lineFirst + dkg.lineVertCount;
              for (var lv = dkg.lineFirst; lv + 1 < lfEnd; lv += 2) {
                var o0 = lv * 7;
                var o1 = (lv + 1) * 7;
                pushLine(
                  dShellLinePos, dShellLineCol,
                  intOrigin[0] + fbLines[o0], intOrigin[1] + fbLines[o0 + 1], intOrigin[2] + fbLines[o0 + 2],
                  intOrigin[0] + fbLines[o1], intOrigin[1] + fbLines[o1 + 1], intOrigin[2] + fbLines[o1 + 2],
                  fbLines[o0 + 3], fbLines[o0 + 4], fbLines[o0 + 5], fbLines[o0 + 6] * alphaMul
                );
              }
            }

            var zLblM = intOrigin[2] + dkg.z1M + 0.35;
            for (var ci = 0; ci < dkg.callouts.length; ci++) {
              var cal = dkg.callouts[ci];
              if (!cal || !cal.label) continue;
              calloutsOut.push({
                label: cal.label,
                x: intOrigin[0] + cal.xM,
                y: intOrigin[1] + cal.yM,
                z: zLblM,
                nx: cal.nx,
                active: dkActive
              });
            }
          }

          if (useInteriorVbo) {
            this._frameInterior25dDraw = {
              kind: 'interior',
              lazyInt: lazyInt,
              intOrigin: intOrigin,
              deckAlphas: deckAlphas
            };
          }

          this._lastInterior25dKey = lazyInt.key;
          this._lastInterior25dDeckCount = lazyInt.decks.length;
          this._lastInterior25dActiveDeckCount = activeDeckCount;
          this._lastInterior25dTypedWallCount = lazyInt.typedWallCount || 0;
          this._lastInterior25dObstacleCount = lazyInt.obstacleCount || 0;
          this._lastInteriorCallouts = calloutsOut;
          this._lastShipInteriorShellDrawn = true;
          this._lastShipInteriorShellModelKey = shellKey;
          this._lastShipInteriorShellEdgeCount = intEdgeCount;
          if (this._lastShipModelKey === 'delta') this._lastShipModelKey = shellKey;
        } else if (effShellMode === 'cutaway' && typeof sliceMeshAtPlane === 'function') {
          var shScales = computeModelAxisScales(shellDef, sm);
          var zDeckMin = (this.shipZFilter && isFinite(this.shipZFilter.zMin)) ? (this.shipZFilter.zMin - shipOrig.z) : (lp ? lp.z - 1.2 : shellOrigin[2] - 1.2);
          var zDeckMax = (this.shipZFilter && isFinite(this.shipZFilter.zMax)) ? (this.shipZFilter.zMax - shipOrig.z) : (lp ? lp.z + 1.5 : shellOrigin[2] + 1.5);
          var cutZ = zDeckMin + 1.05;
          var roofCutZ = zDeckMax + 0.5;
          // Low-opacity filigree lower/mid cage (hides roof strictly above roofCutZ)
          var sv = shellDef.verts;
          var se = (shellDef.creaseEdges && shellDef.creaseEdges.length >= 2) ? shellDef.creaseEdges : (shellDef.edges || []);
          for (var cei = 0; cei < se.length; cei += 2) {
            var ea = se[cei] * 3, eb = se[cei + 1] * 3;
            var za = shellOrigin[2] + sv[ea + 2] * shellLen * shScales.sz;
            var zb = shellOrigin[2] + sv[eb + 2] * shellLen * shScales.sz;
            if (za > roofCutZ && zb > roofCutZ) continue;
            pushLine(
              dShellLinePos, dShellLineCol,
              shellOrigin[0] + sv[ea] * shellLen * shScales.sx, shellOrigin[1] + sv[ea + 1] * shellLen, za,
              shellOrigin[0] + sv[eb] * shellLen * shScales.sx, shellOrigin[1] + sv[eb + 1] * shellLen, zb,
              0.40, 0.58, 0.78, 0.12
            );
          }
          // Crisp horizontal cutaway section slice at cutZ (mat === 3 highlighted Okabe-Ito emerald)
          var cutSegs = sliceMeshAtPlane(shellDef, { sx: shScales.sx, sz: shScales.sz, len: shellLen }, shellOrigin, 'z', cutZ);
          this._lastSliceSegCount = cutSegs.length;
          for (var csi = 0; csi < cutSegs.length; csi++) {
            var sg3 = cutSegs[csi];
            var isHatch = (sg3[6] === 3);
            pushLine(
              dShellLinePos, dShellLineCol,
              sg3[0], sg3[1], sg3[2], sg3[3], sg3[4], sg3[5],
              isHatch ? 0.0 : 0.22, isHatch ? 0.62 : 0.80, isHatch ? 0.45 : 0.86, isHatch ? 0.92 : 0.78
            );
          }
          // Precompute & draw shipStations rings (PILOT / TURRET / SEAT medians)
          if (!this._shipStationsCache || this._shipStationsCache.model !== this.model) {
            var stGroups = { PILOT: [], TURRET: [], SEAT: [] };
            var stFrames = (this.dataset && Array.isArray(this.dataset.frames)) ? this.dataset.frames : [];
            var stPos = this.model.localPositions || [];
            for (var sti = 0; sti < stFrames.length; sti++) {
              var stM = (stFrames[sti].actorContext && stFrames[sti].actorContext.mode) || '';
              if (stGroups[stM] && stPos[sti]) stGroups[stM].push(stPos[sti]);
            }
            var stations = [];
            var keysSt = ['PILOT', 'TURRET', 'SEAT'];
            for (var ki = 0; ki < keysSt.length; ki++) {
              var arr = stGroups[keysSt[ki]];
              if (arr.length < 3) continue;
              var xs = arr.map(function (p) { return p.x; }).sort(function (a, b) { return a - b; });
              var ys = arr.map(function (p) { return p.y; }).sort(function (a, b) { return a - b; });
              var zs = arr.map(function (p) { return p.z; }).sort(function (a, b) { return a - b; });
              var mid = Math.floor(arr.length * 0.5);
              stations.push({ role: keysSt[ki], pos: [xs[mid], ys[mid], zs[mid]] });
            }
            this._shipStationsCache = { model: this.model, stations: stations };
          }
          var stList = this._shipStationsCache.stations || [];
          for (var sli = 0; sli < stList.length; sli++) {
            var stO = stList[sli];
            var stCol = stO.role === 'PILOT' ? [0.24, 0.78, 0.84, 0.72] : (stO.role === 'TURRET' ? [0.96, 0.62, 0.14, 0.72] : [0.92, 0.74, 0.36, 0.58]);
            pushRingArc(dShellLinePos, dShellLineCol, stO.pos, [1, 0, 0], [0, 1, 0], 1.15, 0, Math.PI * 2, 16, stCol);
          }
          this._lastShipInteriorShellDrawn = true;
          this._lastShipInteriorShellModelKey = shellKey;
          this._lastShipInteriorShellEdgeCount = cutSegs.length || (shellDef.edgeCount || Math.floor(((shellDef.edges || shellDef.creaseEdges || []).length) / 2));
          if (this._lastShipModelKey === 'delta') this._lastShipModelKey = shellKey;
        } else {
          var shellDrawn = pushLowPolyShipMesh(
            dSolidTriPos, dSolidTriCol, dShellLinePos, dShellLineCol,
            shellOrigin, [0, 1, 0], [1, 0, 0], [0, 0, 1],
            shellLen, shellKey, [0.40, 0.58, 0.78], false, false, sm,
            { wireframeOnly: true, edgeColor: [0.40, 0.58, 0.78], edgeAlpha: 0.14, creaseAlpha: 0.28 }
          );
          if (shellDrawn) {
            this._lastShipInteriorShellDrawn = true;
            this._lastShipInteriorShellModelKey = shellKey;
            this._lastShipInteriorShellEdgeCount = shellDef.edgeCount || Math.floor(((shellDef.edges || shellDef.creaseEdges || []).length) / 2);
            if (this._lastShipModelKey === 'delta') {
              this._lastShipModelKey = shellKey;
            }
          }
        }
      }
    }

    if (global.ScReplayShipModels && typeof global.ScReplayShipModels.setActiveContext === 'function') {
      global.ScReplayShipModels.setActiveContext(this._lastShipModelKey, sm);
    }

    return { dLinePos: dLinePos, dLineCol: dLineCol, dShellLinePos: dShellLinePos, dShellLineCol: dShellLineCol, dSolidTriPos: dSolidTriPos, dSolidTriCol: dSolidTriCol, dTriPos: dTriPos, dTriCol: dTriCol, dFresnelPos: dFresnelPos, dFresnelNorm: dFresnelNorm, dFresnelCol: dFresnelCol };
  };

  Renderer3D.prototype._pushGhostSilhouette = function (dLinePos, dLineCol, origin, att, dispLenM, modelKey, col, alpha, shipMetrics) {
    if (!origin || !att) return false;
    var f = att.forward, r = att.right, u = att.up;
    var def = (modelKey && modelKey !== 'delta' && global.ScReplayShipModels) ? global.ScReplayShipModels.getModel(modelKey) : null;
    if (def && def.creaseEdges && def.verts) {
      var scales = computeModelAxisScales(def, shipMetrics);
      var v = def.verts;
      var ce = def.creaseEdges;
      for (var e = 0; e < ce.length; e += 2) {
        var a = ce[e], bIdx = ce[e + 1];
        var ax = origin[0] + r[0] * (v[a * 3] * dispLenM * scales.sx) + f[0] * (v[a * 3 + 1] * dispLenM) + u[0] * (v[a * 3 + 2] * dispLenM * scales.sz);
        var ay = origin[1] + r[1] * (v[a * 3] * dispLenM * scales.sx) + f[1] * (v[a * 3 + 1] * dispLenM) + u[1] * (v[a * 3 + 2] * dispLenM * scales.sz);
        var az = origin[2] + r[2] * (v[a * 3] * dispLenM * scales.sx) + f[2] * (v[a * 3 + 1] * dispLenM) + u[2] * (v[a * 3 + 2] * dispLenM * scales.sz);
        var bx = origin[0] + r[0] * (v[bIdx * 3] * dispLenM * scales.sx) + f[0] * (v[bIdx * 3 + 1] * dispLenM) + u[0] * (v[bIdx * 3 + 2] * dispLenM * scales.sz);
        var by = origin[1] + r[1] * (v[bIdx * 3] * dispLenM * scales.sx) + f[1] * (v[bIdx * 3 + 1] * dispLenM) + u[1] * (v[bIdx * 3 + 2] * dispLenM * scales.sz);
        var bz = origin[2] + r[2] * (v[bIdx * 3] * dispLenM * scales.sx) + f[2] * (v[bIdx * 3 + 1] * dispLenM) + u[2] * (v[bIdx * 3 + 2] * dispLenM * scales.sz);
        pushLine(dLinePos, dLineCol, ax, ay, az, bx, by, bz, col[0], col[1], col[2], alpha);
      }
      return true;
    }
    var ls = dispLenM * 0.42;
    function gp(rx, fy, uz) {
      return [
        origin[0] + r[0] * (rx * ls) + f[0] * (fy * ls) + u[0] * (uz * ls),
        origin[1] + r[1] * (rx * ls) + f[1] * (fy * ls) + u[1] * (uz * ls),
        origin[2] + r[2] * (rx * ls) + f[2] * (fy * ls) + u[2] * (uz * ls)
      ];
    }
    var n = gp(0, 1.4, 0), wl = gp(-1.25, -0.75, 0), wr = gp(1.25, -0.75, 0), t = gp(0, -0.95, 0), fin = gp(0, -0.85, 0.58);
    pushLine(dLinePos, dLineCol, n[0], n[1], n[2], wl[0], wl[1], wl[2], col[0], col[1], col[2], alpha);
    pushLine(dLinePos, dLineCol, wl[0], wl[1], wl[2], t[0], t[1], t[2], col[0], col[1], col[2], alpha);
    pushLine(dLinePos, dLineCol, t[0], t[1], t[2], wr[0], wr[1], wr[2], col[0], col[1], col[2], alpha);
    pushLine(dLinePos, dLineCol, wr[0], wr[1], wr[2], n[0], n[1], n[2], col[0], col[1], col[2], alpha);
    pushLine(dLinePos, dLineCol, n[0], n[1], n[2], fin[0], fin[1], fin[2], col[0], col[1], col[2], alpha * 0.8);
    return true;
  };

  Renderer3D.prototype._appendGhostTrailForTrack = function (dLinePos, dLineCol, dataset, model, curIdx, shipMetrics, colRgb, markerScale) {
    if (!this.ghostIntervalSec || this.ghostIntervalSec <= 0 || !dataset || !model || !model.localPositions) return;
    var frames = dataset.frames || [];
    if (curIdx <= 0 || curIdx >= frames.length || model.frameName === 'SHIP_LOCAL') return;
    var curT = frames[curIdx].relTimeSec;
    var span = this.trailWindowSec > 0 ? this.trailWindowSec : 30.0;
    var minT = Math.max(frames[0].relTimeSec, curT - span);
    var nextMarkT = curT - this.ghostIntervalSec;
    var drawn = 0;
    var modelKey = (this.showShipModels ? resolveModelKeyForFrame(frames[curIdx], shipMetrics, dataset) : null) || 'delta';
    var gDef = (modelKey !== 'delta' && global.ScReplayShipModels) ? global.ScReplayShipModels.getModel(modelKey) : null;
    var baseLen = (shipMetrics && shipMetrics.size && shipMetrics.size.lengthM > 0)
      ? shipMetrics.size.lengthM
      : (gDef && gDef.defaultLengthM ? gDef.defaultLengthM : markerScale * 4.5);
    var dispLen = this.shipScaleMode === 'true' ? baseLen : Math.max(baseLen, markerScale * 4.8);

    for (var gi = curIdx - 1; gi >= 0 && drawn < 12; gi--) {
      var gt = frames[gi].relTimeSec;
      if (gt < minT) break;
      if (gt <= nextMarkT) {
        var gp = model.localPositions[gi];
        var gf = frames[gi];
        var gLk = (model.filterMode === 'raw') ? gf.look : (gf.cleanLook || gf.look);
        var gAtt = (gLk && global.ScReplayParser && global.ScReplayParser.computeAttitudeBasis)
          ? toModelAtt(global.ScReplayParser.computeAttitudeBasis(gLk.cam_dir, this.camConvention), model, gf.relTimeSec)
          : null;
        if (gp && gAtt) {
          var ageFrac = Math.max(0, Math.min(1, (curT - gt) / span));
          var alpha = 0.42 - ageFrac * 0.28;
          if (this._pushGhostSilhouette(dLinePos, dLineCol, [gp.x, gp.y, gp.z], gAtt, dispLen, modelKey, colRgb, alpha, shipMetrics)) {
            this._lastGhostCount++;
            drawn++;
          }
        }
        nextMarkT = gt - this.ghostIntervalSec;
      }
    }
  };

  Renderer3D.prototype._appendRaceOverlays = function (dLinePos, dLineCol, markerScale) {
    this._lastBestLapGhostDrawn = false;
    this._lastBestLapGhostS = null;
    this._lastRaceGateCount = 0;
    this._lastAutoSectorGateCount = 0;
    var rt = this.raceTelemetry;
    if (!rt || !this.model || !this.dataset || !this.model.localPositions || !this.dataset.frames) return;
    if (this.model.frameName === 'SHIP_LOCAL') return;
    var frames = this.dataset.frames;
    var lps = this.model.localPositions;
    if (Array.isArray(rt.distM) && rt.distM.length !== frames.length) return;
    if (Array.isArray(rt.sNorm) && rt.sNorm.length !== frames.length) return;

    // 1. Race / Custom 3D Gates + Auto Sector Gates (scaled portal frames with double border + forward chevron)
    var hasStdGates = Array.isArray(rt.gates) && rt.gates.length > 0;
    var hasAutoGates = Array.isArray(rt.autoSectorGates) && rt.autoSectorGates.length > 0;
    if ((hasStdGates || hasAutoGates) && (rt.isRaceMode || rt.customGatesActive)) {
      var bRadG = (this.model.bounds && typeof this.model.bounds.radius === 'number' && isFinite(this.model.bounds.radius)) ? this.model.bounds.radius : 0;
      var halfW = (rt.isRaceMode || bRadG >= 600.0)
        ? Math.max(45.0, Math.min(110.0, bRadG * 0.045))
        : Math.max(18.0, Math.min(80.0, markerScale * 2.8));
      var halfH = halfW * 0.58;
      var pushGatePortal = function (gate) {
        if (!gate || !gate.pos || !gate.dir) return false;
        var dn = normalize3([gate.dir.x, gate.dir.y, gate.dir.z]);
        var upRef = Math.abs(dn[2]) > 0.92 ? [0, 1, 0] : [0, 0, 1];
        var rg = normalize3(cross3(dn, upRef));
        var gu = normalize3(cross3(rg, dn));
        var cx = gate.pos.x, cy = gate.pos.y, cz = gate.pos.z;
        var bl = [cx - rg[0] * halfW - gu[0] * halfH, cy - rg[1] * halfW - gu[1] * halfH, cz - rg[2] * halfW - gu[2] * halfH];
        var br = [cx + rg[0] * halfW - gu[0] * halfH, cy + rg[1] * halfW - gu[1] * halfH, cz + rg[2] * halfW - gu[2] * halfH];
        var tl = [cx - rg[0] * halfW + gu[0] * halfH, cy - rg[1] * halfW + gu[1] * halfH, cz - rg[2] * halfW + gu[2] * halfH];
        var tr = [cx + rg[0] * halfW + gu[0] * halfH, cy + rg[1] * halfW + gu[1] * halfH, cz + rg[2] * halfW + gu[2] * halfH];
        var gCol = gate.kind === 'start'
          ? (gate.isCustom ? [0.96, 0.62, 0.14] : [0.96, 0.98, 1.0])
          : (gate.label === 'S2' ? [0.66, 0.52, 0.98] : [0.24, 0.78, 0.84]);
        pushLine(dLinePos, dLineCol, bl[0], bl[1], bl[2], tl[0], tl[1], tl[2], gCol[0], gCol[1], gCol[2], 0.92);
        pushLine(dLinePos, dLineCol, br[0], br[1], br[2], tr[0], tr[1], tr[2], gCol[0], gCol[1], gCol[2], 0.92);
        pushLine(dLinePos, dLineCol, tl[0], tl[1], tl[2], tr[0], tr[1], tr[2], gCol[0], gCol[1], gCol[2], 0.96);
        pushLine(dLinePos, dLineCol, bl[0], bl[1], bl[2], br[0], br[1], br[2], gCol[0], gCol[1], gCol[2], 0.45);
        // Inner parallel frame for crisp visibility at track-wide zoom
        var iW = halfW * 0.90, iH = halfH * 0.86;
        var ibl = [cx - rg[0] * iW - gu[0] * iH, cy - rg[1] * iW - gu[1] * iH, cz - rg[2] * iW - gu[2] * iH];
        var ibr = [cx + rg[0] * iW - gu[0] * iH, cy + rg[1] * iW - gu[1] * iH, cz + rg[2] * iW - gu[2] * iH];
        var itl = [cx - rg[0] * iW + gu[0] * iH, cy - rg[1] * iW + gu[1] * iH, cz - rg[2] * iW + gu[2] * iH];
        var itr = [cx + rg[0] * iW + gu[0] * iH, cy + rg[1] * iW + gu[1] * iH, cz + rg[2] * iW + gu[2] * iH];
        pushLine(dLinePos, dLineCol, ibl[0], ibl[1], ibl[2], itl[0], itl[1], itl[2], gCol[0], gCol[1], gCol[2], 0.46);
        pushLine(dLinePos, dLineCol, ibr[0], ibr[1], ibr[2], itr[0], itr[1], itr[2], gCol[0], gCol[1], gCol[2], 0.46);
        pushLine(dLinePos, dLineCol, itl[0], itl[1], itl[2], itr[0], itr[1], itr[2], gCol[0], gCol[1], gCol[2], 0.54);
        // Forward direction chevron on top lintel
        var chevTip = [cx + dn[0] * (halfW * 0.34) + gu[0] * halfH, cy + dn[1] * (halfW * 0.34) + gu[1] * halfH, cz + dn[2] * (halfW * 0.34) + gu[2] * halfH];
        var chevL = [cx - rg[0] * (halfW * 0.22) + gu[0] * halfH, cy - rg[1] * (halfW * 0.22) + gu[1] * halfH, cz - rg[2] * (halfW * 0.22) + gu[2] * halfH];
        var chevR = [cx + rg[0] * (halfW * 0.22) + gu[0] * halfH, cy + rg[1] * (halfW * 0.22) + gu[1] * halfH, cz + rg[2] * (halfW * 0.22) + gu[2] * halfH];
        pushLine(dLinePos, dLineCol, chevL[0], chevL[1], chevL[2], chevTip[0], chevTip[1], chevTip[2], gCol[0], gCol[1], gCol[2], 0.90);
        pushLine(dLinePos, dLineCol, chevR[0], chevR[1], chevR[2], chevTip[0], chevTip[1], chevTip[2], gCol[0], gCol[1], gCol[2], 0.90);
        if (gate.kind === 'start') {
          for (var tk = 1; tk <= 5; tk++) {
            var uT = tk / 6.0;
            var pxT = tl[0] + (tr[0] - tl[0]) * uT;
            var pyT = tl[1] + (tr[1] - tl[1]) * uT;
            var pzT = tl[2] + (tr[2] - tl[2]) * uT;
            var tickH = halfH * 0.16;
            pushLine(dLinePos, dLineCol, pxT, pyT, pzT, pxT - gu[0] * tickH, pyT - gu[1] * tickH, pzT - gu[2] * tickH, gCol[0], gCol[1], gCol[2], 0.78);
          }
        }
        return true;
      };
      if (hasStdGates) {
        for (var gi = 0; gi < rt.gates.length; gi++) {
          if (pushGatePortal(rt.gates[gi])) this._lastRaceGateCount++;
        }
      }
      if (hasAutoGates) {
        for (var agi = 0; agi < rt.autoSectorGates.length; agi++) {
          if (pushGatePortal(rt.autoSectorGates[agi])) this._lastAutoSectorGateCount++;
        }
      }
    }

    // 2. Best Lap 3D Ghost synchronized at curvilinear distance s
    if (!this.showBestLapGhost || !rt.isRaceMode || !rt.hasCircuitLaps || rt.completedLapCount < 2 || rt.bestLapIndex < 0) return;
    var bestLap = rt.laps && rt.laps[rt.bestLapIndex];
    if (!bestLap || bestLap.distM <= 10.0 || !Array.isArray(rt.distM) || !Array.isArray(rt.sNorm)) return;
    var curIdx = Math.max(0, Math.min(frames.length - 1, this.currentIndex));
    var curLap = null;
    for (var lci = 0; lci < rt.laps.length; lci++) {
      var cand = rt.laps[lci];
      if (!cand || cand.isPartial) continue;
      if (curIdx >= cand.startIndex && curIdx <= cand.endIndex) curLap = cand;
    }
    if (!curLap || curLap.distM <= 10.0) return;

    var curS = rt.sNorm[curIdx];
    if (this.primarySample && this.primarySample.inTimeRange && isFinite(this.primarySample.relTimeSec) && curIdx < curLap.endIndex && curIdx + 1 < frames.length) {
      var t0s = frames[curIdx].relTimeSec;
      var t1s = frames[curIdx + 1].relTimeSec;
      if (t1s > t0s && this.primarySample.relTimeSec >= t0s && this.primarySample.relTimeSec <= t1s) {
        var alphaS = (this.primarySample.relTimeSec - t0s) / (t1s - t0s);
        var s0c = rt.sNorm[curIdx];
        var s1c = rt.sNorm[curIdx + 1];
        if (typeof s0c === 'number' && typeof s1c === 'number' && isFinite(s0c) && isFinite(s1c)) {
          curS = s0c + (s1c - s0c) * alphaS;
        }
      }
    }
    if (typeof curS !== 'number' || !isFinite(curS)) return;
    curS = Math.max(0.0, Math.min(1.0, curS));

    var bStartDist = rt.distM[bestLap.startIndex];
    var targetDist = bStartDist + curS * bestLap.distM;
    var b0 = bestLap.startIndex;
    var b1 = bestLap.endIndex;
    for (var bi = bestLap.startIndex; bi < bestLap.endIndex; bi++) {
      if (rt.distM[bi + 1] >= targetDist) { b0 = bi; b1 = bi + 1; break; }
    }
    if (b0 < 0 || b1 < 0 || b0 >= frames.length || b1 >= frames.length) return;
    var p0 = lps[b0], p1 = lps[b1];
    if (!p0 && !p1) return;
    var d0b = rt.distM[b0], d1b = rt.distM[b1];
    var uB = (d1b - d0b) > 1e-4 ? Math.max(0.0, Math.min(1.0, (targetDist - d0b) / (d1b - d0b))) : 0.0;
    var brkB = Boolean(frames[b1].resyncBreak && frames[b1].resyncBreak[this.model.frameName]);
    var ghostPos = (p0 && p1 && !brkB)
      ? [p0.x + (p1.x - p0.x) * uB, p0.y + (p1.y - p0.y) * uB, p0.z + (p1.z - p0.z) * uB]
      : (p0 ? [p0.x, p0.y, p0.z] : [p1.x, p1.y, p1.z]);

    var lk0 = (this.model.filterMode === 'raw') ? frames[b0].look : (frames[b0].cleanLook || frames[b0].look);
    var lk1 = (this.model.filterMode === 'raw') ? frames[b1].look : (frames[b1].cleanLook || frames[b1].look);
    var gCd = null;
    var gRelT = frames[b0].relTimeSec + (frames[b1].relTimeSec - frames[b0].relTimeSec) * uB;
    if (lk0 && lk0.cam_dir && lk1 && lk1.cam_dir && !brkB && global.ScReplayParser && global.ScReplayParser.interpolateCamDir) {
      gCd = global.ScReplayParser.interpolateCamDir(lk0.cam_dir, lk1.cam_dir, uB, this.camConvention);
    } else if (lk0 && lk0.cam_dir) {
      gCd = lk0.cam_dir;
    } else if (lk1 && lk1.cam_dir) {
      gCd = lk1.cam_dir;
    }
    var gAtt = (gCd && global.ScReplayParser && global.ScReplayParser.computeAttitudeBasis)
      ? toModelAtt(global.ScReplayParser.computeAttitudeBasis(gCd, this.camConvention), this.model, gRelT)
      : null;

    var modelKey = (this.showShipModels ? resolveModelKeyForFrame(frames[b0], this.shipMetrics, this.dataset) : null) || 'delta';
    var gDef = (modelKey !== 'delta' && global.ScReplayShipModels) ? global.ScReplayShipModels.getModel(modelKey) : null;
    var baseLen = (this.shipMetrics && this.shipMetrics.size && this.shipMetrics.size.lengthM > 0)
      ? this.shipMetrics.size.lengthM
      : (gDef && gDef.defaultLengthM ? gDef.defaultLengthM : markerScale * 4.5);
    var dispLen = this.shipScaleMode === 'true' ? baseLen : Math.max(baseLen, markerScale * 4.8);
    var ghostRgb = [0.96, 0.72, 0.16];
    if (gAtt) {
      this._pushGhostSilhouette(dLinePos, dLineCol, ghostPos, gAtt, dispLen, modelKey, ghostRgb, 0.68, this.shipMetrics);
    }
    pushRingArc(dLinePos, dLineCol, ghostPos, [1, 0, 0], [0, 1, 0], dispLen * 0.48, 0, Math.PI * 2, 24, [ghostRgb[0], ghostRgb[1], ghostRgb[2], 0.56]);
    this._lastBestLapGhostDrawn = true;
    this._lastBestLapGhostS = curS;
  };

  Renderer3D.prototype._appendMultiTracksDynamic = function (dLinePos, dLineCol, dSolidTriPos, dSolidTriCol, dTriPos, dTriCol, dFresnelPos, dFresnelNorm, dFresnelCol, markerScale, camDist, b, eyePos) {
    // Primary POV Ghost Trail (runs even in single-player!)
    if (this.ghostIntervalSec > 0 && this.dataset && this.model) {
      this._appendGhostTrailForTrack(dLinePos, dLineCol, this.dataset, this.model, this.currentIndex, this.shipMetrics, [0.35, 0.85, 0.98], markerScale);
    }
    // Wave 4: 2.5D Star Marine Map & 3D Racing Track STATIC_DRAW VBOs (shared bounded VRAM LRU)
    if (this.model && this.model.frameName !== 'SHIP_LOCAL') {
      var useStaticVbo = Boolean(!this.isFallback2D && this.gl && this._interior25dProgramEnabled && this.interior25dProgram);
      if (this.activeMap25d && Array.isArray(this.activeMap25d.decks) && this.activeMap25d.decks.length > 0) {
        var lazyMap = this._getOrLazyBuildMap25d(this.activeMap25d);
        if (lazyMap) {
          var hasMapZ = Boolean(this.shipZFilter && (isFinite(this.shipZFilter.zMin) || isFinite(this.shipZFilter.zMax)));
          var mOrigZ = (this.model && this.model.origin && isFinite(this.model.origin.z)) ? this.model.origin.z : 0;
          var mzMin = (this.shipZFilter && isFinite(this.shipZFilter.zMin)) ? (this.shipZFilter.zMin - mOrigZ) : -Infinity;
          var mzMax = (this.shipZFilter && isFinite(this.shipZFilter.zMax)) ? (this.shipZFilter.zMax - mOrigZ) : Infinity;
          var mapAlphas = new Float32Array(lazyMap.decks.length);
          var mapCallouts = [];
          for (var mdi = 0; mdi < lazyMap.decks.length; mdi++) {
            var mdk = lazyMap.decks[mdi];
            var mAct = !hasMapZ || (mdk.z0M >= mzMin - 1.8 && mdk.z0M <= mzMax + 1.8);
            mapAlphas[mdi] = mAct ? 1.0 : 0.22;
            for (var mci = 0; mci < mdk.callouts.length; mci++) {
              var mc = mdk.callouts[mci];
              mapCallouts.push({ label: mc.label, x: mc.x, y: mc.y, z: mc.z, nx: mc.nx, priority: mc.priority, active: mAct });
            }
          }
          if (useStaticVbo) {
            this._frameMap25dDraw = { kind: 'map', lazyInt: lazyMap, intOrigin: [0, 0, 0], deckAlphas: mapAlphas };
          } else if (lazyMap.lineData) {
            for (var mlv = 0; mlv + 1 < lazyMap.lineVertTotal; mlv += 2) {
              var mo0 = mlv * 7, mo1 = (mlv + 1) * 7;
              pushLine(dShellLinePos, dShellLineCol,
                lazyMap.lineData[mo0], lazyMap.lineData[mo0 + 1], lazyMap.lineData[mo0 + 2],
                lazyMap.lineData[mo1], lazyMap.lineData[mo1 + 1], lazyMap.lineData[mo1 + 2],
                lazyMap.lineData[mo0 + 3], lazyMap.lineData[mo0 + 4], lazyMap.lineData[mo0 + 5], lazyMap.lineData[mo0 + 6]);
            }
          }
          this._lastMap25dKey = lazyMap.key;
          this._lastMap25dDeckCount = lazyMap.decks.length;
          this._lastMap25dObstacleCount = lazyMap.obstacleCount || 0;
          this._lastInterior25dTypedWallCount += lazyMap.typedWallCount || 0;
          this._lastInterior25dObstacleCount += lazyMap.obstacleCount || 0;
          this._lastInteriorCallouts = this._lastInteriorCallouts.concat(mapCallouts);
        }
      }
      if (this.activeTrack3d) {
        var lazyTr = this._getOrLazyBuildTrack3d(this.activeTrack3d);
        if (lazyTr) {
          if (useStaticVbo) {
            this._frameTrack3dDraw = { kind: 'track', lazyInt: lazyTr, intOrigin: [0, 0, 0], deckAlphas: new Float32Array([1.0]) };
          } else if (lazyTr.lineData) {
            for (var tlv = 0; tlv + 1 < lazyTr.lineVertTotal; tlv += 2) {
              var to0 = tlv * 7, to1 = (tlv + 1) * 7;
              pushLine(dShellLinePos, dShellLineCol,
                lazyTr.lineData[to0], lazyTr.lineData[to0 + 1], lazyTr.lineData[to0 + 2],
                lazyTr.lineData[to1], lazyTr.lineData[to1 + 1], lazyTr.lineData[to1 + 2],
                lazyTr.lineData[to0 + 3], lazyTr.lineData[to0 + 4], lazyTr.lineData[to0 + 5], lazyTr.lineData[to0 + 6]);
            }
          }
          this._lastTrack3dKey = lazyTr.key;
        }
      }
    }

    this._appendRaceOverlays(dLinePos, dLineCol, markerScale);
    // v0.8.5: FPS Occupancy Heatmap quads & Kill Zone rings (runs in solo & multi!)
    if (this.showFpsHeatmap && this.fpsHeatmap) {
      var hm3 = this.fpsHeatmap;
      var hCell3 = (hm3.cellSizeM || 4.0) * 0.5;
      var cells3 = Array.isArray(hm3.cells) ? hm3.cells : [];
      var hmBaseZ = (this.gridStats && isFinite(this.gridStats.baseZ)) ? this.gridStats.baseZ : 0;
      for (var hc3 = 0; hc3 < cells3.length; hc3++) {
        var c3 = cells3[hc3];
        var cz3 = isFinite(c3.z) ? c3.z + 0.06 : (hmBaseZ + 0.06);
        var it3 = Math.max(0.08, Math.min(1.0, c3.intensity || 0.2));
        var cr3 = it3 >= 0.65 ? 0.94 : 0.96;
        var cg3 = it3 >= 0.65 ? 0.27 : 0.62;
        var cb3 = it3 >= 0.65 ? 0.27 : 0.04;
        var ca3 = 0.14 + 0.30 * it3;
        var x0h = c3.x - hCell3, x1h = c3.x + hCell3, y0h = c3.y - hCell3, y1h = c3.y + hCell3;
        pushVertex(dTriPos, dTriCol, x0h, y0h, cz3, cr3, cg3, cb3, ca3);
        pushVertex(dTriPos, dTriCol, x1h, y0h, cz3, cr3, cg3, cb3, ca3);
        pushVertex(dTriPos, dTriCol, x1h, y1h, cz3, cr3, cg3, cb3, ca3);
        pushVertex(dTriPos, dTriCol, x0h, y0h, cz3, cr3, cg3, cb3, ca3);
        pushVertex(dTriPos, dTriCol, x1h, y1h, cz3, cr3, cg3, cb3, ca3);
        pushVertex(dTriPos, dTriCol, x0h, y1h, cz3, cr3, cg3, cb3, ca3);
        this._lastHeatmapCellCount++;
      }
      var kzs3 = Array.isArray(hm3.killZones) ? hm3.killZones : [];
      for (var kz3i = 0; kz3i < kzs3.length; kz3i++) {
        var kz3 = kzs3[kz3i];
        var kr3 = Math.max(1.5, kz3.radiusM || 6.0);
        var kzZ3 = isFinite(kz3.z) ? kz3.z + 0.12 : (hmBaseZ + 0.12);
        pushRingArc(dLinePos, dLineCol, [kz3.x, kz3.y, kzZ3], [1, 0, 0], [0, 1, 0], kr3, 0, Math.PI * 2, 24, [0.94, 0.27, 0.27, 0.90]);
        this._lastKillZoneCount++;
      }
    }
    // v0.8.6: Expanding 3D Kill Splash shockwaves (solo & multi!)
    var splashList3 = (this.activeKillSplashes && this.activeKillSplashes.length)
      ? this.activeKillSplashes
      : ((this.multiState && Array.isArray(this.multiState.activeKillSplashes)) ? this.multiState.activeKillSplashes : null);
    if (splashList3 && splashList3.length > 0) {
      for (var ksi = 0; ksi < splashList3.length; ksi++) {
        var ks = splashList3[ksi];
        if (!ks || !ks.pos || ks.dtSec < 0 || ks.dtSec > 1.6) continue;
        var tK = ks.dtSec / 1.6;
        var easeK = 1.0 - Math.pow(1.0 - tK, 3);
        var fadeK = Math.max(0.0, 1.0 - tK);
        var baseRK = ks.isInterior ? 1.8 : Math.max(8.0, (ks.shipLenM || 20.0) * 0.55);
        var outRK = baseRK * (0.5 + 3.2 * easeK);
        var inRK = baseRK * (0.25 + 1.8 * easeK);
        var kCol = ks.kind === 'death' ? [1.0, 0.24, 0.34] : (ks.kind === 'ally_down' ? [0.98, 0.48, 0.20] : [1.0, 0.78, 0.18]);
        var kPt = [ks.pos.x, ks.pos.y, ks.pos.z];
        pushRingArc(dLinePos, dLineCol, kPt, [1, 0, 0], [0, 1, 0], outRK, 0, Math.PI * 2, 28, [kCol[0], kCol[1], kCol[2], 0.95 * fadeK]);
        pushRingArc(dLinePos, dLineCol, kPt, [1, 0, 0], [0, 0.5, 0.866], inRK, 0, Math.PI * 2, 24, [1.0, 0.95, 0.75, 0.80 * fadeK]);
        for (var rk = 0; rk < 12; rk++) {
          var rAng = (rk / 12) * Math.PI * 2;
          var rEl = (rk % 2 === 0 ? 0.25 : -0.25);
          var rDx = Math.cos(rAng) * Math.cos(rEl);
          var rDy = Math.sin(rAng) * Math.cos(rEl);
          var rDz = Math.sin(rEl);
          var r0 = inRK * 0.75, r1 = outRK * 1.15;
          pushLine(dLinePos, dLineCol,
            kPt[0] + rDx * r0, kPt[1] + rDy * r0, kPt[2] + rDz * r0,
            kPt[0] + rDx * r1, kPt[1] + rDy * r1, kPt[2] + rDz * r1,
            kCol[0], kCol[1], kCol[2], 0.90 * fadeK);
        }
        this._lastKillSplashCount++;
      }
    }
    this._lastRenderedTrackCount = (this.model && this.dataset) ? 1 : 0;
    this._lastEngagementRangeM = null;
    if (!this.multiState || !Array.isArray(this.multiState.tracks) || this.multiState.tracks.length < 2) {
      return;
    }
    var tracks = this.multiState.tracks;
    var activeCount = 0;
    var povPos = null;
    var tgtPos = null;
    var tgtTeam = 'enemy';
    var povTeam = 'ally';
    for (var pt = 0; pt < tracks.length; pt++) {
      if (tracks[pt] && tracks[pt].isPov) povTeam = tracks[pt].team || 'ally';
    }

    var isShipLocal3 = Boolean(this.model && this.model.frameName === 'SHIP_LOCAL');
    for (var i = 0; i < tracks.length; i++) {
      var tr = tracks[i];
      if (!tr || !tr.model || !tr.dataset) continue;
      if (isShipLocal3 && !tr.isPov && !tr.shareShipWithPov) continue;
      activeCount++;
      var samp = tr.sample;
      if (tr.isPov) {
        if (samp && samp.pos) povPos = samp.pos;
        continue; // POV already rendered by primary _buildDynamicGeometry
      }
      if (tr.isTarget && samp && samp.pos) {
        tgtPos = samp.pos;
        tgtTeam = tr.team || 'enemy';
      }
      if (!samp || !samp.inTimeRange) continue;
      var sp = tr.boundPos || samp.pos;
      if (!sp) continue;
      var camDistToShip = eyePos ? Math.hypot(sp.x - eyePos[0], sp.y - eyePos[1], sp.z - eyePos[2]) : 0;
      var fleetLodDist = tracks.length >= 6 ? 1500.0 : 2800.0;
      var useFleetLod = Boolean(tracks.length >= 4 && !tr.isPov && !tr.isTarget && eyePos && camDistToShip > fleetLodDist);
      var cullDistantCbt = Boolean(tracks.length >= 6 && !tr.isPov && !tr.isTarget && eyePos && camDistToShip > 3000.0);
      var tCol = (tr.teamRgba && tr.teamRgba.length >= 4) ? tr.teamRgba : [0.96, 0.25, 0.37, 0.95];
      var fr = samp.frame || {};
      var smT = tr.shipMetrics || null;
      var lpDefT = null;
      var aMode = samp.actorMode || 'FPS';
      var sampRelT = (typeof samp.relTimeSec === 'number' && isFinite(samp.relTimeSec)) ? samp.relTimeSec : fr.relTimeSec;
      var lookAttT = (global.ScReplayParser && global.ScReplayParser.computeAttitudeBasis)
        ? toModelAtt(global.ScReplayParser.computeAttitudeBasis(samp.camDir, this.camConvention), tr.model, sampRelT)
        : null;
      var att = lookAttT;
      if (tr.headTrackerActive && tr.headTrackerComp && tr.headTrackerComp.shipAttitudes && typeof samp.frameIndex === 'number' && tr.headTrackerComp.shipAttitudes[samp.frameIndex]) {
        att = tr.headTrackerComp.shipAttitudes[samp.frameIndex];
      }

      // Secondary track combat markers + Noise bubbles (strictly within [secMinT, curRelT])
      if (this.showCombatFx && tr.model.combatMarkers) {
        var curRelT = (typeof sampRelT === 'number' && isFinite(sampRelT)) ? sampRelT : 0;
        var secMinT = (this.trailWindowSec > 0) ? (curRelT - this.trailWindowSec) : -Infinity;
        var nRange = (smT && smT.countermeasures && smT.countermeasures.noiseRangeM > 1) ? smT.countermeasures.noiseRangeM : 0;
        var secCmScan = findFirstMarkerIndexAtOrAfter(tr.model.combatMarkers, secMinT);
        for (var ci = secCmScan.start; ci < tr.model.combatMarkers.length; ci++) {
          var cm = tr.model.combatMarkers[ci];
          if (secCmScan.sorted && typeof cm.relTimeSec === 'number' && cm.relTimeSec > curRelT + 0.05) break;
          if (!cm.pos) continue;
          if (!isMarkerInTimeWindow(cm.relTimeSec, curRelT, secMinT, this.trailWindowSec, false)) continue;
          if (cullDistantCbt && typeof cm.relTimeSec === 'number' && Math.abs(cm.relTimeSec - curRelT) > 2.0) continue;
          var secAlpha = markerAgeAlpha(cm.relTimeSec, secMinT, this.trailWindowSec);
          var cp = cm.pos;
          var cc = cm.color;
          var cr = markerScale * 0.48 * (Math.abs(cm.relTimeSec - curRelT) <= 0.65 ? 1.65 : 1.0);
          if (cm.category === 'hit-hull' || cm.category === 'hit-shield') {
            pushLine(dLinePos, dLineCol, cp.x - cr, cp.y - cr, cp.z, cp.x + cr, cp.y + cr, cp.z, cc[0], cc[1], cc[2], 0.92 * secAlpha);
            pushLine(dLinePos, dLineCol, cp.x - cr, cp.y + cr, cp.z, cp.x + cr, cp.y - cr, cp.z, cc[0], cc[1], cc[2], 0.92 * secAlpha);
          } else if (cm.category === 'decoy') {
            pushLine(dLinePos, dLineCol, cp.x - cr, cp.y, cp.z, cp.x + cr, cp.y, cp.z, cc[0], cc[1], cc[2], 0.85 * secAlpha);
            pushLine(dLinePos, dLineCol, cp.x, cp.y - cr, cp.z, cp.x, cp.y + cr, cp.z, cc[0], cc[1], cc[2], 0.85 * secAlpha);
          } else if (cm.category === 'noise') {
            var dtN = curRelT - cm.relTimeSec;
            if (nRange > 1 && dtN >= 0 && dtN <= 15.0) {
              var bR = nRange * Math.min(1.0, 0.25 + (dtN / 0.8) * 0.75);
              var nA = 0.45 - (dtN / 15.0) * 0.38;
              pushRingArc(dLinePos, dLineCol, [cp.x, cp.y, cp.z], [1, 0, 0], [0, 1, 0], bR, 0, Math.PI * 2, 20, [0.13, 0.86, 0.96, nA]);
            }
          }
        }
      }

      // Secondary ghost trail
      if (this.ghostIntervalSec > 0 && typeof samp.frameIndex === 'number' && (this.trailScope === 'all' || tr.isTarget)) {
        this._appendGhostTrailForTrack(dLinePos, dLineCol, tr.dataset, tr.model, samp.frameIndex, smT, tCol, markerScale);
      }

      // Drop line + tactical foot cross (+)
      pushLine(dLinePos, dLineCol, sp.x, sp.y, sp.z, sp.x, sp.y, this.gridStats.baseZ, tCol[0], tCol[1], tCol[2], 0.28);
      if (this.showEnvironmentFx) {
        var sfxR = Math.max(0.7, markerScale * 0.55);
        pushLine(dLinePos, dLineCol, sp.x - sfxR, sp.y, this.gridStats.baseZ, sp.x + sfxR, sp.y, this.gridStats.baseZ, tCol[0], tCol[1], tCol[2], 0.42);
        pushLine(dLinePos, dLineCol, sp.x, sp.y - sfxR, this.gridStats.baseZ, sp.x, sp.y + sfxR, this.gridStats.baseZ, tCol[0], tCol[1], tCol[2], 0.42);
      }

      // Boarding-safe multi-crew handling: never suppress FPS/EVA boarders or enemies
      if (aMode === 'DEAD') {
        var dr = markerScale * 1.1;
        pushLine(dLinePos, dLineCol, sp.x - dr, sp.y - dr, sp.z, sp.x + dr, sp.y + dr, sp.z, 0.96, 0.25, 0.37, 1.0);
        pushLine(dLinePos, dLineCol, sp.x - dr, sp.y + dr, sp.z, sp.x + dr, sp.y - dr, sp.z, 0.96, 0.25, 0.37, 1.0);
        pushRingArc(dLinePos, dLineCol, [sp.x, sp.y, sp.z], [1, 0, 0], [0, 1, 0], dr * 1.08, 0, Math.PI * 2, 18, [0.96, 0.25, 0.37, 0.85]);
      } else if (aMode === 'TURRET' && tr.model.frameName !== 'SHIP_LOCAL' && att) {
        var trR = markerScale * 1.05;
        pushRingArc(dLinePos, dLineCol, [sp.x, sp.y, sp.z], [1, 0, 0], [0, 1, 0], trR, 0, Math.PI * 2, 20, [0.96, 0.62, 0.14, 0.85]);
        var tbL = [sp.x - att.right[0] * 0.25 * markerScale + att.forward[0] * 0.4 * markerScale, sp.y - att.right[1] * 0.25 * markerScale + att.forward[1] * 0.4 * markerScale, sp.z - att.right[2] * 0.25 * markerScale + att.forward[2] * 0.4 * markerScale];
        var ttL = [sp.x - att.right[0] * 0.25 * markerScale + att.forward[0] * 2.1 * markerScale, sp.y - att.right[1] * 0.25 * markerScale + att.forward[1] * 2.1 * markerScale, sp.z - att.right[2] * 0.25 * markerScale + att.forward[2] * 2.1 * markerScale];
        var tbR = [sp.x + att.right[0] * 0.25 * markerScale + att.forward[0] * 0.4 * markerScale, sp.y + att.right[1] * 0.25 * markerScale + att.forward[1] * 0.4 * markerScale, sp.z + att.right[2] * 0.25 * markerScale + att.forward[2] * 0.4 * markerScale];
        var ttR = [sp.x + att.right[0] * 0.25 * markerScale + att.forward[0] * 2.1 * markerScale, sp.y + att.right[1] * 0.25 * markerScale + att.forward[1] * 2.1 * markerScale, sp.z + att.right[2] * 0.25 * markerScale + att.forward[2] * 2.1 * markerScale];
        pushLine(dLinePos, dLineCol, tbL[0], tbL[1], tbL[2], ttL[0], ttL[1], ttL[2], 1.0, 0.72, 0.22, 1.0);
        pushLine(dLinePos, dLineCol, tbR[0], tbR[1], tbR[2], ttR[0], ttR[1], ttR[2], 1.0, 0.72, 0.22, 1.0);
      } else if (aMode === 'PILOT' && tr.model.frameName !== 'SHIP_LOCAL' && att) {
        var lpKeyT = this.showShipModels ? resolveModelKeyForFrame(fr, smT, tr.dataset) : null;
        var lpDefT = (lpKeyT && global.ScReplayShipModels) ? global.ScReplayShipModels.getModel(lpKeyT) : null;
        var rlT = (smT && smT.size && smT.size.lengthM > 0)
          ? smT.size.lengthM
          : ((lpDefT && lpDefT.defaultLengthM > 0) ? lpDefT.defaultLengthM : 22.0);
        var rwT = (smT && smT.size && smT.size.widthM > 0)
          ? smT.size.widthM
          : rlT * ((lpDefT && lpDefT.widthRatio > 0) ? lpDefT.widthRatio : 0.85);
        var rhT = (smT && smT.size && smT.size.heightM > 0)
          ? smT.size.heightM
          : rlT * ((lpDefT && lpDefT.heightRatio > 0) ? lpDefT.heightRatio : 0.30);
        var effSecMS = (this.cameraMode === 'iso') ? (markerScale / ISO_DIST_SCALE) : markerScale;
        var dLT, dWT, dHT;
        if (this.shipScaleMode === 'true') {
          dLT = rlT;
          dWT = rwT;
          dHT = rhT;
        } else {
          dLT = Math.max(rlT, effSecMS * 4.8);
          dWT = dLT * (rwT / rlT);
          dHT = dLT * (rhT / rlT);
        }
        var lS = dLT / 2.5, wS = dWT / 2.7, hS = dHT / 0.86;
        var sf = att.forward, sr = att.right, su = att.up;
        var drewLpT = false;
        var secLodTier = (useFleetLod || camDistToShip > 2800.0) ? 'far' : (camDistToShip > 650.0 ? 'mid' : 'near');
        if (useFleetLod && this._perfGuard) {
          this._perfGuard.lodShips++;
          this._addPerfGuardReason('fleet_ship_lod');
        }
        var maxSpdSec = (tr.dataset && tr.dataset.maxSpeedMps > 0) ? tr.dataset.maxSpeedMps : 250;
        var spdRatioSec = (fr.movement && typeof fr.movement.grpc_speed_mps === 'number') ? Math.max(0, Math.min(1, fr.movement.grpc_speed_mps / maxSpdSec)) : 0;
        var boostSec = Boolean(fr.movement && fr.movement.boost_engaged === true);
        if (lpDefT) {
          if (this._shipSkinEnabled && this.gl && !this.isFallback2D && secLodTier !== 'far') {
            this._frameShipDrawList.push({
              modelKey: lpKeyT,
              def: lpDefT,
              origin: [sp.x, sp.y, sp.z],
              fwd: sf, rgt: sr, upv: su,
              dispLen: dLT,
              scales: computeModelAxisScales(lpDefT, smT),
              iffRole: this._resolveShipIffRole(false, tr.team),
              boostOn: boostSec,
              livery: lpDefT.livery || null,
              mfrCode: lpDefT.manufacturerCode || (smT && smT.manufacturerCode) || null
            });
            drewLpT = true;
          } else {
            drewLpT = pushLowPolyShipMesh(
              dSolidTriPos, dSolidTriCol, dLinePos, dLineCol,
              [sp.x, sp.y, sp.z], sf, sr, su, dLT, lpKeyT, tCol, false,
              boostSec, smT, { lodTier: secLodTier, speedRatio: spdRatioSec, isFallback2D: Boolean(this.isFallback2D) }
            );
          }
          if (drewLpT) {
            this._lastTrackModelKeys[tr.id || ('t' + i)] = lpKeyT;
            this._lastSolidTriCount += (secLodTier === 'far' ? 3 : lpDefT.triCount);
          }
          if (secLodTier === 'near' && typeof pushTurretSockets3D === 'function') {
            this._lastTurretSocketCount += pushTurretSockets3D(dSolidTriPos, dSolidTriCol, dLinePos, dLineCol, [sp.x, sp.y, sp.z], sf, sr, su, dLT, smT, tCol);
          }
          if (secLodTier !== 'far' && typeof pushEnginePlume3D === 'function') {
            pushEnginePlume3D(dTriPos, dTriCol, dLinePos, dLineCol, [sp.x, sp.y, sp.z], sf, sr, su, dLT, boostSec, spdRatioSec, tCol);
          }
        }
        if (!drewLpT) {
          this._lastTrackModelKeys[tr.id || ('t' + i)] = 'delta';
          function sPt(rx, fy, uz) {
            return [
              sp.x + sr[0] * (rx * wS) + sf[0] * (fy * lS) + su[0] * (uz * hS),
              sp.y + sr[1] * (rx * wS) + sf[1] * (fy * lS) + su[1] * (uz * hS),
              sp.z + sr[2] * (rx * wS) + sf[2] * (fy * lS) + su[2] * (uz * hS)
            ];
          }
          var sn = sPt(0, 1.5, 0), sL = sPt(-1.35, -0.78, -0.05), sR = sPt(1.35, -0.78, -0.05), sT = sPt(0, -1.0, 0.02), sFin = sPt(0, -0.96, 0.64);
          pushVertex(dTriPos, dTriCol, sn[0], sn[1], sn[2], tCol[0], tCol[1], tCol[2], 0.42);
          pushVertex(dTriPos, dTriCol, sL[0], sL[1], sL[2], tCol[0], tCol[1], tCol[2], 0.30);
          pushVertex(dTriPos, dTriCol, sT[0], sT[1], sT[2], tCol[0], tCol[1], tCol[2], 0.25);
          pushVertex(dTriPos, dTriCol, sn[0], sn[1], sn[2], tCol[0], tCol[1], tCol[2], 0.42);
          pushVertex(dTriPos, dTriCol, sT[0], sT[1], sT[2], tCol[0], tCol[1], tCol[2], 0.25);
          pushVertex(dTriPos, dTriCol, sR[0], sR[1], sR[2], tCol[0], tCol[1], tCol[2], 0.30);
          pushLine(dLinePos, dLineCol, sn[0], sn[1], sn[2], sL[0], sL[1], sL[2], tCol[0], tCol[1], tCol[2], 0.98);
          pushLine(dLinePos, dLineCol, sL[0], sL[1], sL[2], sT[0], sT[1], sT[2], tCol[0], tCol[1], tCol[2], 0.92);
          pushLine(dLinePos, dLineCol, sT[0], sT[1], sT[2], sR[0], sR[1], sR[2], tCol[0], tCol[1], tCol[2], 0.92);
          pushLine(dLinePos, dLineCol, sR[0], sR[1], sR[2], sn[0], sn[1], sn[2], tCol[0], tCol[1], tCol[2], 0.98);
          pushLine(dLinePos, dLineCol, sn[0], sn[1], sn[2], sFin[0], sFin[1], sFin[2], tCol[0], tCol[1], tCol[2], 0.85);
        }
        if (this.showCombatFx && fr.vehicle && (fr.vehicle.shield_level !== null || (Array.isArray(fr.vehicle.shield_faces) && fr.vehicle.shield_faces.length > 0))) {
          var sShR = Math.max(dLT * 0.64, dWT * 0.58);
          this._lastSecShieldRadiusM = sShR;
          var secHit = Boolean(fr.combat && isAnnWarning(fr.combat.ann_hit));
          var secFaces = Array.isArray(fr.vehicle.shield_faces) ? fr.vehicle.shield_faces : [];
          var secFaceCount = secFaces.length === 4 ? 4 : 1;
          var secLevels = secFaces.length ? secFaces : [fr.vehicle.shield_level];
          if (this._fresnelEnabled && secLodTier !== 'far' && typeof pushFresnelShieldDome3D === 'function') {
            this._lastFresnelTriCount += pushFresnelShieldDome3D(
              dFresnelPos, dFresnelNorm, dFresnelCol, dLinePos, dLineCol,
              [sp.x, sp.y, sp.z], sf, sr, su, sShR, secLevels, secFaceCount, secHit
            );
          }
          if (secFaceCount === 4) {
            var sGap = 0.08;
            pushRingArc(dLinePos, dLineCol, [sp.x, sp.y, sp.z], sr, sf, sShR, Math.PI * 0.25 + sGap, Math.PI * 0.75 - sGap, 8, shieldColorForLevel(secFaces[0], secHit));
            pushRingArc(dLinePos, dLineCol, [sp.x, sp.y, sp.z], sr, sf, sShR, -Math.PI * 0.25 + sGap, Math.PI * 0.25 - sGap, 8, shieldColorForLevel(secFaces[1], secHit));
            pushRingArc(dLinePos, dLineCol, [sp.x, sp.y, sp.z], sr, sf, sShR, Math.PI * 1.25 + sGap, Math.PI * 1.75 - sGap, 8, shieldColorForLevel(secFaces[2], secHit));
            pushRingArc(dLinePos, dLineCol, [sp.x, sp.y, sp.z], sr, sf, sShR, Math.PI * 0.75 + sGap, Math.PI * 1.25 - sGap, 8, shieldColorForLevel(secFaces[3], secHit));
          } else {
            pushRingArc(dLinePos, dLineCol, [sp.x, sp.y, sp.z], sr, sf, sShR, 0, Math.PI * 2, 20, secHit ? [1.0, 0.25, 0.25, 0.95] : [tCol[0], tCol[1], tCol[2], 0.55]);
          }
        }
      } else {
        var flM = computeLocalFloorBasis(fr, tr.model.frameName, att, tr.model && tr.model.enuBasis);
        var opScaleM = (tr.model.frameName === 'SHIP_LOCAL' || this.shipScaleMode === 'true')
          ? 1.80
          : (b.radius < 120
              ? Math.max(1.75, Math.min(2.15, markerScale * 1.30))
              : Math.max(1.75, markerScale * 1.40));
        var secOpDist = eyePos ? Math.hypot(sp.x - eyePos[0], sp.y - eyePos[1], sp.z - eyePos[2]) : 0;
        var effSecOpDist = (this.cameraMode === 'iso') ? (secOpDist / ISO_DIST_SCALE) : secOpDist;
        var secUsePuck = Boolean(effSecOpDist >= 45.0 || this.cameraMode === 'top');
        var secHostile = (tr.team === 'enemy');
        if (secUsePuck && typeof pushOperatorPuck25D === 'function') {
          this._lastOperatorTriCount += pushOperatorPuck25D(
            dSolidTriPos, dSolidTriCol, dLinePos, dLineCol,
            [sp.x, sp.y, sp.z], flM, lookAttT, opScaleM, tCol,
            { isHostile: secHostile }
          );
        } else if (typeof pushOperatorModel3D === 'function') {
          var secBodyB = (typeof computeDecoupledBodyBasis === 'function') ? computeDecoupledBodyBasis({
            frames: tr.dataset.frames,
            localPositions: tr.model.localPositions,
            frameIndex: (typeof samp.frameIndex === 'number') ? samp.frameIndex : -1,
            frameName: tr.model.frameName,
            floorBasis: flM,
            lookAtt: lookAttT,
            camConvention: this.camConvention,
            model: tr.model,
            isEva: (aMode === 'EVA' || (fr.actorContext && fr.actorContext.isZeroG)),
            isDowned: (aMode === 'DOWNED')
          }) : null;
          this._lastOperatorTriCount += pushOperatorModel3D(
            dSolidTriPos, dSolidTriCol, dLinePos, dLineCol,
            [sp.x, sp.y, sp.z], flM, lookAttT, opScaleM, tCol,
            {
              locomotion: (fr && fr.actor && fr.actor.locomotion) ? String(fr.actor.locomotion) : '',
              isEva: (aMode === 'EVA' || (fr.actorContext && fr.actorContext.isZeroG)),
              isDowned: (aMode === 'DOWNED'),
              health: (fr && fr.actor && typeof fr.actor.health === 'number') ? fr.actor.health : null,
              isHostile: secHostile,
              weaponSlot: null,
              bodyBasis: secBodyB
            }
          );
        }
      }

      // Secondary FOV (Floor Carpet in FPS auto mode, Fresnel Cone in Flight/Turret/EVA)
      var allowSecRay = (this.fovScope === 'all') || (this.fovScope === 'pov_target' && tr.isTarget);
      if (this.showFovCone && allowSecRay && aMode !== 'DEAD' && lookAttT) {
        var effCamDistSec = (this.cameraMode === 'iso') ? (camDist / ISO_DIST_SCALE) : camDist;
        var secIsFps = (aMode === 'FPS' || aMode === 'DOWNED' || aMode === 'SEAT' || aMode === 'GROUND');
        var sConeLen;
        if (this.shipScaleMode === 'true') {
          if (tr.model.frameName === 'SHIP_LOCAL') {
            sConeLen = 5.0;
          } else if (secIsFps) {
            sConeLen = 9.0;
          } else if (aMode === 'EVA') {
            sConeLen = 14.0;
          } else {
            var secRealLen = (smT && smT.size && smT.size.lengthM > 0)
              ? smT.size.lengthM
              : ((lpDefT && lpDefT.defaultLengthM) ? lpDefT.defaultLengthM : 22.0);
            sConeLen = Math.max(22.0, Math.min(110.0, secRealLen * 2.0));
          }
        } else {
          sConeLen = Math.max(2.0, Math.min(effCamDistSec * 0.11, Math.max(90, b.radius * 0.35)));
        }
        var rayTip = [sp.x + lookAttT.forward[0] * sConeLen, sp.y + lookAttT.forward[1] * sConeLen, sp.z + lookAttT.forward[2] * sConeLen];
        var rayCol = aMode === 'TURRET' ? [1.0, 0.72, 0.22] : tCol;
        var secFovMode = (this.fovStyle === 'carpet' || this.fovStyle === 'cone') ? this.fovStyle : (secIsFps ? 'carpet' : 'cone');
        var secFov = (samp && isFinite(samp.fovDeg)) ? samp.fovDeg : ((fr.look && isFinite(fr.look.fov_deg)) ? fr.look.fov_deg : 68);
        if (secFovMode === 'carpet' && typeof pushFovCarpetAndRay3D === 'function') {
          var flSecFov = computeLocalFloorBasis(fr, tr.model.frameName, att, tr.model && tr.model.enuBasis);
          pushFovCarpetAndRay3D(dTriPos, dTriCol, dLinePos, dLineCol, [sp.x, sp.y, sp.z], flSecFov, lookAttT, secFov, rayCol, { isSecondary: true, isInterior: (tr.model.frameName === 'SHIP_LOCAL'), rangeM: sConeLen });
        } else {
          pushLine(dLinePos, dLineCol, sp.x, sp.y, sp.z, rayTip[0], rayTip[1], rayTip[2], rayCol[0], rayCol[1], rayCol[2], 0.82);
          if (this._fresnelEnabled && !useFleetLod && typeof pushFresnelCone3D === 'function') {
            this._lastFresnelTriCount += pushFresnelCone3D(
              dFresnelPos, dFresnelNorm, dFresnelCol, dLinePos, dLineCol,
              [sp.x, sp.y, sp.z], { d: lookAttT.forward, right: lookAttT.right, up: lookAttT.up },
              sConeLen * 0.92, secFov, rayCol, 0.18, 16
            );
          }
        }
      }
    }

    // Dashed POV <-> Target engagement line (suppressed between allies in Squad mode, multicrew & shared ship)
    var tgtShareShip3 = false;
    for (var ts3 = 0; ts3 < tracks.length; ts3++) {
      if (tracks[ts3] && tracks[ts3].isTarget && tracks[ts3].shareShipWithPov) { tgtShareShip3 = true; break; }
    }
    var ctxKind3 = this.multiState ? this.multiState.activeContextKind : null;
    var suppressAllyDuelLine = Boolean(this.multiState && (
      tgtShareShip3 ||
      ((ctxKind3 === 'multicrew' || ctxKind3 === 'interior_fps' || this.multiState.multiMode === 'squad') && tgtTeam !== 'enemy')
    ));
    this._lastSquadZoneCount = 0;
    this._lastFocusTargetCount = 0;
    if (povPos && tgtPos && !suppressAllyDuelLine) {
      var edx = tgtPos.x - povPos.x, edy = tgtPos.y - povPos.y, edz = tgtPos.z - povPos.z;
      this._lastEngagementRangeM = Math.sqrt(edx * edx + edy * edy + edz * edz);
      var lCol = tgtTeam === 'ally' ? [0.22, 0.74, 0.97, 0.82] : [0.98, 0.62, 0.14, 0.88];
      var segCount = 12;
      for (var ds = 0; ds < segCount; ds++) {
        var u0 = ds / segCount;
        var u1 = (ds + 0.52) / segCount;
        pushLine(
          dLinePos, dLineCol,
          povPos.x + edx * u0, povPos.y + edy * u0, povPos.z + edz * u0,
          povPos.x + edx * u1, povPos.y + edy * u1, povPos.z + edz * u1,
          lCol[0], lCol[1], lCol[2], lCol[3]
        );
      }
    }

    // Lot B (v0.8.0g): Squad Tactical Zones & Combat-Gated Converging Target (Focus Fire) Markers
    var sqOv = (this.multiState && this.multiState.multiMode === 'squad' && this.multiState.squadOverlay) ? this.multiState.squadOverlay : null;
    if (sqOv && Array.isArray(sqOv.zones) && sqOv.zones.length > 0) {
      this._lastSquadZoneCount = sqOv.zones.length;
      var zGround = (this.gridStats && isFinite(this.gridStats.baseZ)) ? this.gridStats.baseZ : 0;
      for (var zi = 0; zi < sqOv.zones.length; zi++) {
        var zn = sqOv.zones[zi];
        if (!zn || !zn.centroid) continue;
        var zCol = zn.pilotCount >= 2 ? [0.20, 0.83, 0.60, 0.42] : [0.96, 0.62, 0.14, 0.34];
        pushRingArc(dLinePos, dLineCol, [zn.centroid.x, zn.centroid.y, zGround], [1, 0, 0], [0, 1, 0], zn.radiusM, 0, Math.PI * 2, 32, zCol);
      }
      if (sqOv.zones.length === 2 && sqOv.zones[0].centroid && sqOv.zones[1].centroid) {
        var za = sqOv.zones[0].centroid, zb = sqOv.zones[1].centroid;
        for (var sd = 0; sd < 10; sd++) {
          var su0 = sd / 10, su1 = (sd + 0.45) / 10;
          pushLine(dLinePos, dLineCol,
            za.x + (zb.x - za.x) * su0, za.y + (zb.y - za.y) * su0, zGround,
            za.x + (zb.x - za.x) * su1, za.y + (zb.y - za.y) * su1, zGround,
            0.96, 0.62, 0.14, 0.40);
        }
      }
    }
    if (sqOv && Array.isArray(sqOv.focusTargets) && sqOv.focusTargets.length > 0) {
      this._lastFocusTargetCount = sqOv.focusTargets.length;
      var trackPosById = Object.create(null);
      for (var tpi = 0; tpi < tracks.length; tpi++) {
        var mtp = tracks[tpi];
        if (mtp && mtp.sample && mtp.sample.inTimeRange && mtp.sample.pos) trackPosById[mtp.id] = mtp.sample.pos;
      }
      for (var fti = 0; fti < sqOv.focusTargets.length; fti++) {
        var ft = sqOv.focusTargets[fti];
        if (!ft || !ft.pos) continue;
        var fp = ft.pos;
        var fCol = ft.isCrossfire ? [0.98, 0.28, 0.34, 0.96] : [0.98, 0.72, 0.16, 0.95];
        var fr = Math.max(12.0, markerScale * 1.45);
        // 3D octahedron reticle + horizontal ring
        pushLine(dLinePos, dLineCol, fp.x - fr, fp.y, fp.z, fp.x, fp.y + fr, fp.z, fCol[0], fCol[1], fCol[2], fCol[3]);
        pushLine(dLinePos, dLineCol, fp.x, fp.y + fr, fp.z, fp.x + fr, fp.y, fp.z, fCol[0], fCol[1], fCol[2], fCol[3]);
        pushLine(dLinePos, dLineCol, fp.x + fr, fp.y, fp.z, fp.x, fp.y - fr, fp.z, fCol[0], fCol[1], fCol[2], fCol[3]);
        pushLine(dLinePos, dLineCol, fp.x, fp.y - fr, fp.z, fp.x - fr, fp.y, fp.z, fCol[0], fCol[1], fCol[2], fCol[3]);
        pushLine(dLinePos, dLineCol, fp.x, fp.y, fp.z - fr * 1.25, fp.x, fp.y, fp.z + fr * 1.25, fCol[0], fCol[1], fCol[2], fCol[3]);
        pushRingArc(dLinePos, dLineCol, [fp.x, fp.y, fp.z], [1, 0, 0], [0, 1, 0], fr * 1.35, 0, Math.PI * 2, 16, [fCol[0], fCol[1], fCol[2], 0.72]);
        // Faint dashed converging sightlines from participating allies
        var pIdsF = ft.pilotIds || [];
        for (var fpK = 0; fpK < pIdsF.length; fpK++) {
          var aPos = trackPosById[pIdsF[fpK]];
          if (!aPos) continue;
          var rx = fp.x - aPos.x, ry = fp.y - aPos.y, rz = fp.z - aPos.z;
          for (var rs = 0; rs < 12; rs++) {
            var ru0 = rs / 12, ru1 = (rs + 0.45) / 12;
            pushLine(dLinePos, dLineCol,
              aPos.x + rx * ru0, aPos.y + ry * ru0, aPos.z + rz * ru0,
              aPos.x + rx * ru1, aPos.y + ry * ru1, aPos.z + rz * ru1,
              fCol[0], fCol[1], fCol[2], 0.46);
          }
        }
      }
    }

    // Multi-track volumetric ribbons (up to 6 visible tracks, 180 samples/track; >6 or Auto-LOD -> POV+Target)
    if (this.trailStyle !== 'line' && typeof pushTrajectoryRibbon3D === 'function' && b.radius <= 50000) {
      var allowAllMultiRibbons = (tracks.length <= 6 && !(this._perfGuard && this._perfGuard.active));
      var baseZMr = (this.gridStats && isFinite(this.gridStats.baseZ)) ? this.gridStats.baseZ : 0;
      var camDirMr = normalize3([this.camera.target[0] - eyePos[0], this.camera.target[1] - eyePos[1], this.camera.target[2] - eyePos[2]]);
      for (var mri = 0; mri < tracks.length; mri++) {
        var trR = tracks[mri];
        if (!trR || trR.isPov || !trR.model || !trR.dataset || !trR.dataset.frames || !trR.model.localPositions) continue;
        if (isShipLocal3 && !trR.shareShipWithPov) continue;
        if (!allowAllMultiRibbons && !trR.isTarget) continue;
        if (this.trailScope === 'pov_target' && !trR.isTarget) continue;
        var sR = trR.sample;
        if (!sR || !sR.inTimeRange) continue;
        var frsR = trR.dataset.frames;
        var posR = trR.model.localPositions;
        var nR = frsR.length;
        if (nR < 2) continue;
        var curTR = isFinite(sR.relTimeSec) ? sR.relTimeSec : (frsR[Math.max(0, Math.min(nR - 1, sR.frameIndex || 0))].relTimeSec || 0);
        var minTR = this.trailWindowSec > 0 ? (curTR - this.trailWindowSec) : -Infinity;
        var loMR = 0, hiMR = nR - 1;
        if (this.trailWindowSec > 0) {
          var l0 = 0, h0 = nR - 1;
          while (l0 < h0) { var m0 = (l0 + h0) >> 1; if (frsR[m0].relTimeSec < minTR) l0 = m0 + 1; else h0 = m0; }
          loMR = Math.max(0, l0 - 1);
          var l1 = loMR, h1 = nR - 1;
          while (l1 < h1) { var m1 = (l1 + h1 + 1) >> 1; if (frsR[m1].relTimeSec <= curTR + 0.05) l1 = m1; else h1 = m1 - 1; }
          hiMR = Math.min(nR - 1, l1 + 1);
        }
        var spanMR = Math.max(1, hiMR - loMR + 1);
        var stepMR = Math.max(1, Math.floor(spanMR / 180));
        var isFlatMR = (trR.model.frameName === 'SHIP_LOCAL' || this.activeLens === 'fps' || this.activeLens === 'ship_interior');
        var hwMR = isFlatMR ? Math.max(0.14, Math.min(0.55, camDist * 0.010)) : Math.max(0.42, Math.min(Math.max(3.5, b.radius * 0.025), camDist * 0.013));
        var rgbMR = (trR.teamRgba && trR.teamRgba.length >= 3) ? trR.teamRgba : [0.96, 0.25, 0.37];
        var sampsMR = [];
        for (var kMR = loMR; kMR <= hiMR; kMR += stepMR) {
          var pMR = posR[kMR];
          var fMR = frsR[kMR];
          if (!pMR || !fMR || fMR.relTimeSec < minTR || fMR.relTimeSec > curTR + 0.05) {
            if (sampsMR.length) sampsMR.push({ brk: true });
            continue;
          }
          var wfMR = this.trailWindowSec > 0 ? Math.max(0.18, Math.min(1.0, (fMR.relTimeSec - minTR) / Math.max(0.1, this.trailWindowSec))) : 1.0;
          var rVecMR = [1, 0, 0], uVecMR = [0, 0, 1];
          if (isFlatMR) {
            var pNxt = posR[Math.min(nR - 1, kMR + stepMR)] || pMR;
            var pPrv = posR[Math.max(0, kMR - stepMR)] || pMR;
            var dxM = pNxt.x - pPrv.x, dyM = pNxt.y - pPrv.y, dlM = Math.sqrt(dxM * dxM + dyM * dyM);
            if (dlM > 1e-4) rVecMR = [dyM / dlM, -dxM / dlM, 0];
          } else {
            var atMR = (trR.model.filterMode === 'raw') ? fMR.attitude : (fMR.cleanAttitude || fMR.attitude);
            if (!atMR && global.ScReplayParser && global.ScReplayParser.computeAttitudeBasis) {
              var lkMR = (trR.model.filterMode === 'raw') ? fMR.look : (fMR.cleanLook || fMR.look);
              if (lkMR && lkMR.cam_dir) atMR = global.ScReplayParser.computeAttitudeBasis(lkMR.cam_dir, this.camConvention);
            }
            var maMR = atMR ? toModelAtt(atMR, trR.model, fMR.relTimeSec) : null;
            if (maMR && maMR.right && maMR.up) { rVecMR = maMR.right; uVecMR = maMR.up; }
          }
          sampsMR.push({ p: pMR, right: rVecMR, up: uVecMR, halfW: hwMR, color: rgbMR, alpha: (isFlatMR ? 0.28 : 0.22) * wfMR, t: fMR.relTimeSec, brk: false });
        }
        if (sampsMR.length >= 2) {
          this._lastRibbonTriCount += pushTrajectoryRibbon3D(dTriPos, dTriCol, dLinePos, dLineCol, {
            samples: sampsMR, flat: isFlatMR, curtain: (this.trailStyle === 'curtain'), baseZ: baseZMr, camDirVec: camDirMr
          });
        }
      }
    }

    // v0.8.4: SHIP_LOCAL external threat bearing chevrons on peripheral ring (no hull leak)
    if (isShipLocal3 && this.multiState && Array.isArray(this.multiState.externalThreats) && this.multiState.externalThreats.length > 0) {
      var extList3 = this.multiState.externalThreats;
      var extBaseZ = povPos ? povPos.z : ((this.gridStats && isFinite(this.gridStats.baseZ)) ? this.gridStats.baseZ : 0);
      var extCx = povPos ? povPos.x : 0;
      var extCy = povPos ? povPos.y : 0;
      var extRingR = Math.max(14.0, (b && b.radius ? b.radius : 12.0) * 1.18);
      for (var eti3 = 0; eti3 < extList3.length; eti3++) {
        var eth3 = extList3[eti3];
        if (!eth3 || !eth3.bearingLocal) continue;
        var b3x = eth3.bearingLocal.x || 0, b3y = eth3.bearingLocal.y || 0;
        var b3Len = Math.hypot(b3x, b3y);
        if (b3Len < 1e-4) { b3x = 1; b3y = 0; b3Len = 1; }
        var u3x = b3x / b3Len, u3y = b3y / b3Len;
        var px3 = -u3y, py3 = u3x;
        var tipX = extCx + u3x * (extRingR + 2.2), tipY = extCy + u3y * (extRingR + 2.2);
        var baseX = extCx + u3x * extRingR, baseY = extCy + u3y * extRingR;
        var eCol3 = eth3.team === 'enemy' ? [0.94, 0.27, 0.27, 0.96] : (eth3.team === 'ally' ? [0.20, 0.83, 0.60, 0.92] : [0.96, 0.62, 0.04, 0.92]);
        pushLine(dLinePos, dLineCol, baseX, baseY, extBaseZ, tipX, tipY, extBaseZ, eCol3[0], eCol3[1], eCol3[2], eCol3[3]);
        pushLine(dLinePos, dLineCol, tipX, tipY, extBaseZ, baseX + px3 * 1.2, baseY + py3 * 1.2, extBaseZ, eCol3[0], eCol3[1], eCol3[2], eCol3[3]);
        pushLine(dLinePos, dLineCol, tipX, tipY, extBaseZ, baseX - px3 * 1.2, baseY - py3 * 1.2, extBaseZ, eCol3[0], eCol3[1], eCol3[2], eCol3[3]);
        this._lastExternalThreatAnchors.push({
          x: tipX, y: tipY, z: extBaseZ,
          name: eth3.name,
          team: eth3.team,
          rangeM: eth3.rangeM
        });
        this._lastExternalThreatCount++;
      }
    }

    // v0.8.5: Combined Arms LZ rings & Medevac arcs
    if (this.multiState && this.multiState.combinedArmsOverlay) {
      var caOv3 = this.multiState.combinedArmsOverlay;
      var lzs3 = Array.isArray(caOv3.lzEvents) ? caOv3.lzEvents : [];
      for (var lzi3 = 0; lzi3 < lzs3.length; lzi3++) {
        var lz3 = lzs3[lzi3];
        if (!lz3 || !lz3.pos) continue;
        var lr3 = Math.max(18.0, lz3.dispersionRadiusM || 0);
        var lzZ3 = isFinite(lz3.pos.z) ? lz3.pos.z + 0.15 : 0;
        pushRingArc(dLinePos, dLineCol, [lz3.pos.x, lz3.pos.y, lzZ3], [1, 0, 0], [0, 1, 0], lr3, 0, Math.PI * 2, 28, [0.96, 0.62, 0.04, 0.88]);
        this._lastLzRingCount++;
      }
      var mvs3 = Array.isArray(caOv3.medevacTrajectories) ? caOv3.medevacTrajectories : [];
      for (var mvi3 = 0; mvi3 < mvs3.length; mvi3++) {
        var mv3 = mvs3[mvi3];
        if (!mv3 || !mv3.fromPos || !mv3.toPos) continue;
        var dxM = mv3.toPos.x - mv3.fromPos.x, dyM = mv3.toPos.y - mv3.fromPos.y, dzM = mv3.toPos.z - mv3.fromPos.z;
        for (var ms3 = 0; ms3 < 10; ms3++) {
          var mu0 = ms3 / 10, mu1 = (ms3 + 0.55) / 10;
          pushLine(dLinePos, dLineCol,
            mv3.fromPos.x + dxM * mu0, mv3.fromPos.y + dyM * mu0, mv3.fromPos.z + dzM * mu0,
            mv3.fromPos.x + dxM * mu1, mv3.fromPos.y + dyM * mu1, mv3.fromPos.z + dzM * mu1,
            0.20, 0.83, 0.60, 0.92);
        }
        this._lastMedevacCount++;
      }
    }

    // Ballistic hit tracers (0..0.65s window, opposing shooter off-bore <= 18 deg, range <= 2500m)
    if (this.showCombatFx) {
      var cos18 = Math.cos(18.0 * Math.PI / 180.0);
      for (var vti = 0; vti < tracks.length; vti++) {
        var vic = tracks[vti];
        if (!vic || !vic.model || !vic.model.combatMarkers || !vic.sample || !vic.sample.inTimeRange) continue;
        if (isShipLocal3 && !vic.isPov && !vic.shareShipWithPov) continue;
        var vicPos = vic.boundPos || vic.sample.pos;
        if (!vicPos) continue;
        var vCurT = isFinite(vic.sample.relTimeSec) ? vic.sample.relTimeSec : 0;
        var vCms = vic.model.combatMarkers;
        var vScan = findFirstMarkerIndexAtOrAfter(vCms, vCurT - 0.65);
        for (var vci = vScan.start; vci < vCms.length; vci++) {
          var vcm = vCms[vci];
          if (vScan.sorted && vcm.relTimeSec > vCurT + 0.02) break;
          if (vcm.category !== 'hit-shield' && vcm.category !== 'hit-hull') continue;
          var dtT = vCurT - vcm.relTimeSec;
          if (dtT < -0.02 || dtT > 0.65) continue;
          var bestShooter = null;
          var bestDot = cos18;
          for (var shi = 0; shi < tracks.length; shi++) {
            var sh = tracks[shi];
            if (!sh || sh.id === vic.id || sh.team === vic.team || !sh.sample || !sh.sample.inTimeRange) continue;
            var sPos = sh.boundPos || sh.sample.pos;
            if (!sPos) continue;
            var sAtt = (global.ScReplayParser && global.ScReplayParser.computeAttitudeBasis)
              ? toModelAtt(global.ScReplayParser.computeAttitudeBasis(sh.sample.camDir, this.camConvention), sh.model, sh.sample.relTimeSec)
              : null;
            if (!sAtt || !sAtt.forward) continue;
            var vx = vicPos.x - sPos.x, vy = vicPos.y - sPos.y, vz = vicPos.z - sPos.z;
            var vLen = Math.sqrt(vx * vx + vy * vy + vz * vz);
            if (vLen < 1.0 || vLen > 2500.0) continue;
            var dotAim = (vx * sAtt.forward[0] + vy * sAtt.forward[1] + vz * sAtt.forward[2]) / vLen;
            if (dotAim >= bestDot) {
              bestDot = dotAim;
              bestShooter = sPos;
            }
          }
          if (bestShooter) {
            var fadeT = Math.max(0.12, 1.0 - (Math.max(0, dtT) / 0.65));
            var trRgb = (vcm.category === 'hit-hull') ? [1.0, 0.28, 0.22] : [0.98, 0.72, 0.18];
            pushLine(dLinePos, dLineCol, bestShooter.x, bestShooter.y, bestShooter.z, vicPos.x, vicPos.y, vicPos.z, trRgb[0], trRgb[1], trRgb[2], 0.92 * fadeT);
            var spX = Math.max(1.2, markerScale * 0.65 * fadeT);
            pushLine(dLinePos, dLineCol, vicPos.x - spX, vicPos.y, vicPos.z, vicPos.x + spX, vicPos.y, vicPos.z, 1.0, 0.92, 0.70, 0.95 * fadeT);
            pushLine(dLinePos, dLineCol, vicPos.x, vicPos.y - spX, vicPos.z, vicPos.x, vicPos.y + spX, vicPos.z, 1.0, 0.92, 0.70, 0.95 * fadeT);
            this._lastHitTracerCount++;
            break;
          }
        }
      }
    }

    // 3D CPA amber ring + vertical beacon
    if (this.multiState && this.multiState.cpaPos && !suppressAllyDuelLine) {
      var cpPos = this.multiState.cpaPos;
      var cpR = Math.max(2.5, Math.min(48.0, markerScale * 1.45));
      pushRingArc(dLinePos, dLineCol, [cpPos.x, cpPos.y, cpPos.z], [1, 0, 0], [0, 1, 0], cpR, 0, Math.PI * 2, 24, [0.96, 0.62, 0.04, 0.88]);
      pushLine(dLinePos, dLineCol, cpPos.x, cpPos.y, cpPos.z - cpR * 0.6, cpPos.x, cpPos.y, cpPos.z + cpR * 0.9, 0.96, 0.62, 0.04, 0.72);
    }

    this._lastRenderedTrackCount = activeCount;
  };

  Renderer3D.prototype._renderOrientationGizmo = function (ctx, view, w, h, dpr) {
    this._lastGizmoRendered = false;
    this._lastGizmoLabels = [];
    if (!ctx || !view || w < 120 * dpr || h < 120 * dpr) return;
    var cbTheme = typeof document !== 'undefined' && document.documentElement && document.documentElement.getAttribute('data-theme') === 'colorblind';
    var useEnu = Boolean(this.model && (this.model.enuBasis || this.model.frameName === 'PLANET_FIXED'));
    var labels = useEnu ? ['E', 'N', 'UP'] : ['X', 'Y', 'Z'];
    var colX = cbTheme ? '#D55E00' : '#EF4444';
    var colY = cbTheme ? '#009E73' : '#34D399';
    var colZ = cbTheme ? '#56B4E9' : '#3EC8D6';

    var r = 20 * dpr;
    var cx = w - 34 * dpr;
    var cy = 34 * dpr;

    var axes = [
      { label: labels[0], vx: view[0], vy: view[1], vz: view[2], color: colX },
      { label: labels[1], vx: view[4], vy: view[5], vz: view[6], color: colY },
      { label: labels[2], vx: view[8], vy: view[9], vz: view[10], color: colZ }
    ];
    axes.sort(function (a, b) { return a.vz - b.vz; });

    ctx.save();
    ctx.fillStyle = 'rgba(14, 18, 26, 0.58)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = Math.max(1, 0.9 * dpr);
    ctx.beginPath();
    ctx.arc(cx, cy, r + 9 * dpr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = 'bold ' + Math.round(8.5 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (var i = 0; i < axes.length; i++) {
      var ax = axes[i];
      var ex = cx + ax.vx * r;
      var ey = cy - ax.vy * r;
      var front = ax.vz >= 0;
      ctx.globalAlpha = front ? 0.96 : 0.48;
      ctx.strokeStyle = ax.color;
      ctx.lineWidth = (front ? 1.8 : 1.1) * dpr;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.fillStyle = ax.color;
      ctx.beginPath();
      ctx.arc(ex, ey, (front ? 2.4 : 1.6) * dpr, 0, Math.PI * 2);
      ctx.fill();

      var lx = cx + ax.vx * (r + 5.5 * dpr);
      var ly = cy - ax.vy * (r + 5.5 * dpr);
      ctx.fillStyle = front ? '#E6EDF3' : '#8B949E';
      ctx.fillText(ax.label, lx, ly);
    }

    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(cx, cy, 1.8 * dpr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    this._lastGizmoRendered = true;
    this._lastGizmoLabels = labels;
  };

  Renderer3D.prototype._renderHoverGhost = function (ctx, mvp, w, h, dpr) {
    this._lastHoverGhostDrawn = false;
    if (this.hoverIndex === null || !this.model || !this.dataset || !Array.isArray(this.dataset.frames)) return;
    var n = this.dataset.frames.length;
    if (this.hoverIndex < 0 || this.hoverIndex >= n) return;
    var hp = this.model.localPositions ? this.model.localPositions[this.hoverIndex] : null;
    if (!hp) return;
    var prj = this._project(mvp, hp.x, hp.y, hp.z, w, h);
    if (!prj || prj[0] < -40 || prj[0] > w + 40 || prj[1] < -40 || prj[1] > h + 40) return;

    var sx = prj[0];
    var sy = prj[1];
    var hf = this.dataset.frames[this.hoverIndex];
    var sec = (hf && typeof hf.relTimeSec === 'number' && isFinite(hf.relTimeSec)) ? hf.relTimeSec : 0;
    var mm = Math.floor(Math.max(0, sec) / 60);
    var ss = Math.max(0, sec) - mm * 60;
    var tStr = (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss.toFixed(1);
    var spd = (hf && typeof hf.speedMps === 'number' && isFinite(hf.speedMps)) ? (Math.round(hf.speedMps) + ' m/s') : '--';
    var tag = 'F' + (this.hoverIndex + 1) + ' \u00B7 ' + tStr + ' \u00B7 ' + spd;
    var rtH = this.raceTelemetry;
    if (rtH && Array.isArray(rtH.laps) && rtH.laps.length > 0) {
      var lapNumH = -1;
      for (var lhi = 0; lhi < rtH.laps.length; lhi++) {
        if (this.hoverIndex >= rtH.laps[lhi].startIndex && this.hoverIndex <= rtH.laps[lhi].endIndex) {
          lapNumH = rtH.laps[lhi].lapNumber;
          break;
        }
      }
      if (lapNumH >= 0) tag += ' \u00B7 L' + lapNumH;
      if (rtH.sectorIndex && typeof rtH.sectorIndex[this.hoverIndex] === 'number' && rtH.sectorIndex[this.hoverIndex] >= 0) {
        tag += ' \u00B7 S' + (rtH.sectorIndex[this.hoverIndex] + 1);
      }
      if (Array.isArray(rtH.deltaToBestSec) && typeof rtH.deltaToBestSec[this.hoverIndex] === 'number' && isFinite(rtH.deltaToBestSec[this.hoverIndex])) {
        var dtH = rtH.deltaToBestSec[this.hoverIndex];
        tag += ' \u00B7 \u0394t ' + (dtH >= 0 ? '+' : '') + dtH.toFixed(2) + 's';
      }
      if (Array.isArray(rtH.speedDeltaMps) && typeof rtH.speedDeltaMps[this.hoverIndex] === 'number' && isFinite(rtH.speedDeltaMps[this.hoverIndex])) {
        var dvH = rtH.speedDeltaMps[this.hoverIndex];
        tag += ' \u00B7 \u0394v ' + (dvH >= 0 ? '+' : '') + Math.round(dvH) + ' m/s';
      }
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.92)';
    ctx.lineWidth = 1.6 * dpr;
    ctx.setLineDash([3 * dpr, 2 * dpr]);
    ctx.beginPath();
    ctx.arc(sx, sy, 8 * dpr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 1.0 * dpr;
    ctx.beginPath();
    ctx.moveTo(sx - 12 * dpr, sy);
    ctx.lineTo(sx - 5 * dpr, sy);
    ctx.moveTo(sx + 5 * dpr, sy);
    ctx.lineTo(sx + 12 * dpr, sy);
    ctx.moveTo(sx, sy - 12 * dpr);
    ctx.lineTo(sx, sy - 5 * dpr);
    ctx.moveTo(sx, sy + 5 * dpr);
    ctx.lineTo(sx, sy + 12 * dpr);
    ctx.stroke();

    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(sx, sy, 2.4 * dpr, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = 'bold ' + Math.round(9.5 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
    var tw = ctx.measureText(tag).width + 8 * dpr;
    var bx = Math.min(w - tw - 6 * dpr, Math.max(6 * dpr, sx + 12 * dpr));
    var by = Math.max(6 * dpr, sy - 18 * dpr);
    ctx.fillStyle = 'rgba(8, 11, 16, 0.90)';
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = Math.max(1, 0.9 * dpr);
    ctx.fillRect(bx, by, tw, 14 * dpr);
    ctx.strokeRect(bx, by, tw, 14 * dpr);
    ctx.fillStyle = '#FDE68A';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, bx + 4 * dpr, by + 7 * dpr);
    ctx.restore();
    this._lastHoverGhostDrawn = true;
  };

  Renderer3D.prototype._renderProjectedLabels = function (mvp, w, h, view, skipClear) {
    this._lastLabelCount = 0;
    this._labelHitBoxes = [];
    this._lastHoverGhostDrawn = false;
    this._lastGizmoRendered = false;
    if (!this.labelCtx || !this.labelCanvas || w < 2 || h < 2 || (this.labelCanvas.classList && this.labelCanvas.classList.contains('hidden'))) {
      if (this.labelCtx && this.labelCanvas && !skipClear) this.labelCtx.clearRect(0, 0, this.labelCanvas.width, this.labelCanvas.height);
      return;
    }
    var ctx = this.labelCtx;
    if (!skipClear) ctx.clearRect(0, 0, w, h);
    var dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 2);
    if (this.showLabels3d && this.multiState && Array.isArray(this.multiState.tracks) && this.multiState.tracks.length >= 2) {
    var tracks = this.multiState.tracks;
    var povPos = null;
    var tgtPos = null;
    for (var pIdx = 0; pIdx < tracks.length; pIdx++) {
      if (tracks[pIdx].isPov && tracks[pIdx].sample && tracks[pIdx].sample.pos) povPos = tracks[pIdx].sample.pos;
      if (tracks[pIdx].isTarget && tracks[pIdx].sample && tracks[pIdx].sample.pos) tgtPos = tracks[pIdx].sample.pos;
    }

    ctx.save();
    ctx.font = 'bold ' + Math.round(10 * dpr) + 'px Consolas, monospace';
    ctx.textBaseline = 'middle';
    var placedBoxes = [];
    var visTracks = [];
    var isShipLocalLbl = Boolean(this.model && this.model.frameName === 'SHIP_LOCAL');
    for (var vi = 0; vi < tracks.length; vi++) {
      var vtr = tracks[vi];
      if (isShipLocalLbl && !vtr.isPov && !vtr.shareShipWithPov) continue;
      var vsamp = vtr.sample;
      if (!vsamp || !vsamp.inTimeRange || !vsamp.pos) continue;
      var vprj = this._project(mvp, vsamp.pos.x, vsamp.pos.y, vsamp.pos.z, w, h);
      if (!vprj || vprj[0] < -80 || vprj[0] > w + 80 || vprj[1] < -40 || vprj[1] > h + 40) continue;
      var vrm = 0;
      if (!vtr.isPov && povPos) {
        var vdx = vsamp.pos.x - povPos.x, vdy = vsamp.pos.y - povPos.y, vdz = vsamp.pos.z - povPos.z;
        vrm = Math.sqrt(vdx * vdx + vdy * vdy + vdz * vdz);
      }
      visTracks.push({ tr: vtr, samp: vsamp, prj: vprj, rm: vrm });
    }
    if (visTracks.length > 16) {
      visTracks.sort(function (a, b) {
        if (a.tr.isPov !== b.tr.isPov) return a.tr.isPov ? -1 : 1;
        if (a.tr.isTarget !== b.tr.isTarget) return a.tr.isTarget ? -1 : 1;
        return a.rm - b.rm;
      });
      if (this._perfGuard) {
        this._perfGuard.cappedLabels = visTracks.length - 16;
        this._addPerfGuardReason('label_cap_16');
      }
      visTracks = visTracks.slice(0, 16);
    }

    for (var i = 0; i < visTracks.length; i++) {
      var tr = visTracks[i].tr;
      var samp = visTracks[i].samp;
      var prj = visTracks[i].prj;
      var rm = visTracks[i].rm;

      var sx = prj[0];
      var sy = prj[1] - 34 * dpr;
      var rangeTxt = '';
      if (!tr.isPov && povPos) {
        rangeTxt = rm >= 1000 ? (' ' + (rm / 1000).toFixed(rm >= 10000 ? 1 : 2) + 'km') : (' ' + Math.round(rm) + 'm');
      }
      var gvTag = '';
      if (this.showGVision && tr.dataset && tr.dataset.gVision && typeof samp.frameIndex === 'number') {
        var gvL = tr.dataset.gVision[samp.frameIndex];
        if (gvL && gvL.state === 'gloc') gvTag = ' [G-LOC]';
        else if (gvL && gvL.state === 'redout') gvTag = ' [REDOUT]';
        else if (gvL && gvL.state === 'tunnel') gvTag = ' [TUNNEL]';
      }
      var shortName = (tracks.length >= 4 && rm > 2000 && tr.name.length > 10) ? tr.name.slice(0, 9) : tr.name;
      var tag = (tr.teamShort ? ('[' + tr.teamShort + '] ') : '') + shortName + (tr.crewTally || '') + rangeTxt + (tracks.length >= 4 && rm > 2000 ? '' : gvTag);
      var tw = ctx.measureText(tag).width;
      var padX = 4 * dpr;
      var boxW = tw + padX * 2;
      var boxH = 14 * dpr;
      var bx = sx - boxW * 0.5;
      var by = sy - boxH * 0.5;

      // Vertical + alternating lateral decluttering against previously placed boxes
      for (var shift = 0; shift < 4; shift++) {
        var collides = false;
        for (var pb = 0; pb < placedBoxes.length; pb++) {
          var ob = placedBoxes[pb];
          if (bx < ob.x2 + 2 && bx + boxW > ob.x1 - 2 && by < ob.y2 + 6 * dpr && by + boxH + 8 * dpr > ob.y1) {
            collides = true;
            break;
          }
        }
        if (!collides) break;
        sx += (shift % 2 === 0 ? 1 : -1) * 26 * dpr;
        bx = sx - boxW * 0.5;
        by -= 18 * dpr;
        sy = by + boxH * 0.5;
      }
      placedBoxes.push({ x1: bx, y1: by, x2: bx + boxW, y2: by + boxH + 8 * dpr });
      this._labelHitBoxes.push({
        playerId: tr.id,
        isPov: Boolean(tr.isPov),
        x1: bx / dpr,
        y1: by / dpr,
        x2: (bx + boxW) / dpr,
        y2: (by + boxH + 8 * dpr) / dpr
      });

      var toks3 = this._getThemeTokens();
      var cbTheme = toks3.isColorblind;
      var tokPov3 = toks3.pov;
      var tokAlly3 = toks3.ally;
      var tokTarget3 = toks3.target;
      var tokShield3 = toks3.shield;
      var tokAccent3 = toks3.accent;
      var tokOverlay3 = toks3.overlay;
      var trStroke3 = tr.team === 'enemy' ? tokTarget3 : (tr.team === 'ally' ? tokAlly3 : (tr.teamHex || tokPov3));

      // Subtle vertical leader line connecting label/bar block to player marker
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
      ctx.lineWidth = Math.max(0.8, 0.9 * dpr);
      ctx.beginPath();
      ctx.moveTo(prj[0], prj[1] - 6 * dpr);
      ctx.lineTo(bx + boxW * 0.5, by + boxH + 7 * dpr);
      ctx.stroke();

      ctx.fillStyle = toks3.overlayBgStrong;
      ctx.strokeStyle = trStroke3;
      ctx.lineWidth = (tr.isTarget ? 1.8 : 1.0) * dpr;
      if (cbTheme && tr.team === 'enemy') ctx.setLineDash([4 * dpr, 3 * dpr]);
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeRect(bx, by, boxW, boxH);
      ctx.setLineDash([]);

      ctx.fillStyle = tokOverlay3;
      ctx.fillText(tag, bx + padX, sy);

      // Micro Hull / Shield bar below label (skip fill if telemetry missing or distant fleet ship)
      if (!(tracks.length >= 8 && rm > 2000)) {
        var veh = (samp.frame && samp.frame.vehicle) ? samp.frame.vehicle : {};
        var act = (samp.frame && samp.frame.actor) ? samp.frame.actor : {};
        var barW = Math.max(36 * dpr, boxW * 0.85);
        var barX = sx - barW * 0.5;
        var barY = by + boxH + 2 * dpr;
        var hpRatio = (samp.actorMode === 'DEAD') ? 0 : (typeof veh.health === 'number' && isFinite(veh.health) ? Math.max(0, Math.min(1, veh.health)) : (typeof act.health === 'number' && isFinite(act.health) ? Math.max(0, Math.min(1, act.health / 100)) : null));
        if (hpRatio !== null) {
          ctx.fillStyle = 'rgba(16, 18, 22, 0.9)';
          ctx.fillRect(barX, barY, barW, 3.5 * dpr);
          ctx.fillStyle = samp.actorMode === 'DEAD' ? tokTarget3 : trStroke3;
          ctx.fillRect(barX, barY, barW * hpRatio, 3.5 * dpr);
        }
        if (typeof veh.shield_level === 'number' && isFinite(veh.shield_level) && samp.actorMode !== 'DEAD') {
          var shRatio = Math.max(0, Math.min(1, veh.shield_level));
          ctx.fillStyle = 'rgba(16, 18, 22, 0.9)';
          ctx.fillRect(barX, barY + 4 * dpr, barW, 2 * dpr);
          ctx.fillStyle = tokShield3;
          ctx.fillRect(barX, barY + 4 * dpr, barW * shRatio, 2 * dpr);
        }
      }
      this._lastLabelCount++;
    }

    // Midpoint engagement pill on POV <-> Target line
    if (povPos && tgtPos && this.multiState.engagement) {
      var eng = this.multiState.engagement;
      var mx = (povPos.x + tgtPos.x) * 0.5, my = (povPos.y + tgtPos.y) * 0.5, mz = (povPos.z + tgtPos.z) * 0.5;
      var mp = this._project(mvp, mx, my, mz, w, h);
      if (mp && mp[0] > 0 && mp[0] < w && mp[1] > 0 && mp[1] < h) {
        var rStr = eng.rangeM >= 1000 ? ((eng.rangeM / 1000).toFixed(2) + ' km') : (Math.round(eng.rangeM) + ' m');
        if (typeof eng.closureMps === 'number' && isFinite(eng.closureMps)) {
          rStr += ' | ' + (eng.closureMps >= 0 ? '+' : '') + Math.round(eng.closureMps) + ' m/s';
        }
        var ew = ctx.measureText(rStr).width + 8 * dpr;
        var engToks = this._getThemeTokens();
        ctx.fillStyle = engToks.overlayBgStrong;
        ctx.strokeStyle = engToks.accent;
        ctx.lineWidth = 1.2 * dpr;
        ctx.fillRect(mp[0] - ew * 0.5, mp[1] - 7 * dpr, ew, 14 * dpr);
        ctx.strokeRect(mp[0] - ew * 0.5, mp[1] - 7 * dpr, ew, 14 * dpr);
        ctx.fillStyle = engToks.overlay;
        ctx.fillText(rStr, mp[0] - ew * 0.5 + 4 * dpr, mp[1]);
      }
    }
    ctx.restore();
    }
    this._renderEventMarkerLabels(ctx, mvp, w, h, dpr);
    this._renderInteriorCallouts(ctx, mvp, w, h, dpr);
    // v0.8.4: SHIP_LOCAL external threat labels around peripheral ring
    if (this.multiState && Array.isArray(this._lastExternalThreatAnchors) && this._lastExternalThreatAnchors.length > 0 && this.model && this.model.frameName === 'SHIP_LOCAL') {
      ctx.save();
      ctx.font = 'bold ' + Math.round(9.5 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      for (var tli3 = 0; tli3 < this._lastExternalThreatAnchors.length; tli3++) {
        var ta3 = this._lastExternalThreatAnchors[tli3];
        var tPrj3 = this._project(mvp, ta3.x, ta3.y, ta3.z, w, h);
        if (!tPrj3) continue;
        var tDistStr = ta3.rangeM >= 1000 ? ((ta3.rangeM / 1000).toFixed(1) + 'km') : (Math.round(ta3.rangeM) + 'm');
        var tTxt3 = '\u25B2 ' + ta3.name.slice(0, 10) + ' \u00b7 ' + tDistStr;
        var tTw3 = ctx.measureText(tTxt3).width + 8 * dpr;
        var tx3 = Math.max(tTw3 * 0.5 + 8 * dpr, Math.min(w - tTw3 * 0.5 - 8 * dpr, tPrj3[0]));
        var ty3 = Math.max(14 * dpr, Math.min(h - 14 * dpr, tPrj3[1] - 10 * dpr));
        var tCol3 = ta3.team === 'enemy' ? '#f87171' : (ta3.team === 'ally' ? '#6ee7b7' : '#fde68a');
        ctx.fillStyle = 'rgba(10, 14, 22, 0.88)';
        ctx.strokeStyle = tCol3;
        ctx.lineWidth = 1.1 * dpr;
        ctx.fillRect(tx3 - tTw3 * 0.5, ty3 - 7 * dpr, tTw3, 14 * dpr);
        ctx.strokeRect(tx3 - tTw3 * 0.5, ty3 - 7 * dpr, tTw3, 14 * dpr);
        ctx.fillStyle = tCol3;
        ctx.fillText(tTxt3, tx3, ty3);
      }
      ctx.restore();
    }
    // Lot B (v0.8.0g): Squad Zone & Focus Fire projected labels
    if (this.showLabels3d && this.multiState && this.multiState.multiMode === 'squad' && this.multiState.squadOverlay) {
      var sqOvL = this.multiState.squadOverlay;
      var zGroundL = (this.gridStats && isFinite(this.gridStats.baseZ)) ? this.gridStats.baseZ : 0;
      ctx.save();
      ctx.font = 'bold ' + Math.round(9.5 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      if (Array.isArray(sqOvL.zones)) {
        for (var zli = 0; zli < sqOvL.zones.length; zli++) {
          var zl = sqOvL.zones[zli];
          if (!zl || !zl.centroid) continue;
          var zPrj = this._project(mvp, zl.centroid.x, zl.centroid.y + zl.radiusM * 0.85, zGroundL, w, h);
          if (!zPrj || zPrj[0] < 10 || zPrj[0] > w - 10 || zPrj[1] < 10 || zPrj[1] > h - 10) continue;
          var zTxt = zl.label + ' \u00b7 ' + zl.pilotCount + (zl.pilotCount > 1 ? ' alli\u00e9s' : ' alli\u00e9');
          var zTw = ctx.measureText(zTxt).width + 8 * dpr;
          ctx.fillStyle = 'rgba(10, 14, 20, 0.78)';
          ctx.strokeStyle = zl.pilotCount >= 2 ? 'rgba(52, 211, 153, 0.75)' : 'rgba(245, 158, 11, 0.75)';
          ctx.lineWidth = 1.0 * dpr;
          ctx.fillRect(zPrj[0] - zTw * 0.5, zPrj[1] - 7 * dpr, zTw, 14 * dpr);
          ctx.strokeRect(zPrj[0] - zTw * 0.5, zPrj[1] - 7 * dpr, zTw, 14 * dpr);
          ctx.fillStyle = zl.pilotCount >= 2 ? '#6ee7b7' : '#fde68a';
          ctx.fillText(zTxt, zPrj[0], zPrj[1]);
        }
      }
      if (Array.isArray(sqOvL.focusTargets)) {
        for (var fli = 0; fli < sqOvL.focusTargets.length; fli++) {
          var ftl = sqOvL.focusTargets[fli];
          if (!ftl || !ftl.pos) continue;
          var fPrj = this._project(mvp, ftl.pos.x, ftl.pos.y, ftl.pos.z, w, h);
          if (!fPrj || fPrj[0] < 10 || fPrj[0] > w - 10 || fPrj[1] < 10 || fPrj[1] > h - 10) continue;
          var fTxt = (ftl.isCrossfire ? 'CROSSFIRE \u00d7' : 'FOCUS \u00d7') + ftl.pilotCount;
          var fTw = ctx.measureText(fTxt).width + 8 * dpr;
          ctx.fillStyle = 'rgba(16, 12, 10, 0.88)';
          ctx.strokeStyle = ftl.isCrossfire ? '#f87171' : '#fbbf24';
          ctx.lineWidth = 1.3 * dpr;
          ctx.fillRect(fPrj[0] - fTw * 0.5, fPrj[1] - 24 * dpr, fTw, 14 * dpr);
          ctx.strokeRect(fPrj[0] - fTw * 0.5, fPrj[1] - 24 * dpr, fTw, 14 * dpr);
          ctx.fillStyle = ftl.isCrossfire ? '#fca5a5' : '#fde68a';
          ctx.fillText(fTxt, fPrj[0], fPrj[1] - 17 * dpr);
        }
      }
      ctx.restore();
    }
    // v0.8.5: Zoomed-out constant screen-space GROUND (N) badge when ships & ground actors coexist
    if (this.multiState && Array.isArray(this.multiState.tracks) && this.camera && this.camera.distance > 400) {
      var gShipPresent = false, gPts3 = [];
      for (var gai = 0; gai < this.multiState.tracks.length; gai++) {
        var gtr = this.multiState.tracks[gai];
        if (!gtr || !gtr.sample || !gtr.sample.inTimeRange || !gtr.sample.pos) continue;
        if (gtr.sample.actorMode === 'PILOT' || gtr.sample.actorMode === 'TURRET') gShipPresent = true;
        else if (!gtr.boundPos && (gtr.sample.actorMode === 'FPS' || gtr.sample.actorMode === 'EVA' || gtr.sample.actorMode === 'DOWNED')) {
          gPts3.push(gtr.sample.pos);
        }
      }
      if (gShipPresent && gPts3.length > 0) {
        var gcx3 = 0, gcy3 = 0, gcz3 = 0;
        for (var gpi = 0; gpi < gPts3.length; gpi++) { gcx3 += gPts3[gpi].x; gcy3 += gPts3[gpi].y; gcz3 += gPts3[gpi].z; }
        var gPrj3 = this._project(mvp, gcx3 / gPts3.length, gcy3 / gPts3.length, gcz3 / gPts3.length, w, h);
        if (gPrj3 && gPrj3[0] > 10 && gPrj3[0] < w - 10 && gPrj3[1] > 10 && gPrj3[1] < h - 10) {
          var gTxt3 = '\u25C6 GROUND (' + gPts3.length + ')';
          ctx.save();
          ctx.font = 'bold ' + Math.round(9.5 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
          var gTw3 = ctx.measureText(gTxt3).width + 10 * dpr;
          ctx.fillStyle = 'rgba(20, 24, 34, 0.90)';
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.2 * dpr;
          ctx.fillRect(gPrj3[0] - gTw3 * 0.5, gPrj3[1] - 8 * dpr, gTw3, 16 * dpr);
          ctx.strokeRect(gPrj3[0] - gTw3 * 0.5, gPrj3[1] - 8 * dpr, gTw3, 16 * dpr);
          ctx.fillStyle = '#fde68a';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(gTxt3, gPrj3[0], gPrj3[1]);
          ctx.restore();
        }
      }
    }
    // Render Race S/F, S1, S2 gate screen-space labels (solo & multi)
    var allGateLbls = [];
    if (this.raceTelemetry && Array.isArray(this.raceTelemetry.gates)) allGateLbls = allGateLbls.concat(this.raceTelemetry.gates);
    if (this.raceTelemetry && Array.isArray(this.raceTelemetry.autoSectorGates)) allGateLbls = allGateLbls.concat(this.raceTelemetry.autoSectorGates);
    if (allGateLbls.length > 0 &&
        (this.raceTelemetry.isRaceMode || this.raceTelemetry.customGatesActive) && this.model && this.model.frameName !== 'SHIP_LOCAL') {
      var bRadGL = (this.model.bounds && typeof this.model.bounds.radius === 'number' && isFinite(this.model.bounds.radius)) ? this.model.bounds.radius : 0;
      var gateHalfW = (this.raceTelemetry.isRaceMode || bRadGL >= 600.0) ? Math.max(45.0, Math.min(110.0, bRadGL * 0.045)) : 28.0;
      var gateTopOff = gateHalfW * 0.58;
      ctx.save();
      ctx.font = 'bold ' + Math.round(10 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var glI = 0; glI < allGateLbls.length; glI++) {
        var gt = allGateLbls[glI];
        if (!gt || !gt.pos) continue;
        var gPrj = this._project(mvp, gt.pos.x, gt.pos.y, gt.pos.z + gateTopOff + 8.0, w, h);
        if (!gPrj || gPrj[0] < -40 || gPrj[0] > w + 40 || gPrj[1] < -20 || gPrj[1] > h + 20) continue;
        var gLbl = gt.label || (gt.kind === 'start' ? 'S/F' : ('S' + glI));
        var gTw = ctx.measureText(gLbl).width + 10 * dpr;
        var gStroke = gt.kind === 'start' ? (gt.isCustom ? '#f59e0b' : '#f8fafc') : (gLbl === 'S2' ? '#a78bfa' : '#22d3ee');
        ctx.fillStyle = 'rgba(8, 12, 18, 0.88)';
        ctx.strokeStyle = gStroke;
        ctx.lineWidth = Math.max(1, 1.2 * dpr);
        ctx.fillRect(gPrj[0] - gTw * 0.5, gPrj[1] - 8 * dpr, gTw, 16 * dpr);
        ctx.strokeRect(gPrj[0] - gTw * 0.5, gPrj[1] - 8 * dpr, gTw, 16 * dpr);
        ctx.fillStyle = gStroke;
        ctx.fillText(gLbl, gPrj[0], gPrj[1]);
      }
      ctx.restore();
    }
    this._renderHoverGhost(ctx, mvp, w, h, dpr);
    this._renderOrientationGizmo(ctx, view, w, h, dpr);
  };

  Renderer3D.prototype._renderEventMarkerLabels = function (ctx, mvp, w, h, dpr) {
    this._markerHitBoxes = [];
    if (!this.showEventLabels || !this.model || !this.dataset || !this.dataset.frames.length) return;
    var frames = this.dataset.frames;
    var idx = Math.max(0, Math.min(frames.length - 1, this.currentIndex));
    var curRelT = (this.primarySample && this.primarySample.inTimeRange && isFinite(this.primarySample.relTimeSec))
      ? this.primarySample.relTimeSec
      : (frames[idx] ? frames[idx].relTimeSec : 0);
    var hoverRelT = (this.hoverIndex !== null && frames[this.hoverIndex]) ? frames[this.hoverIndex].relTimeSec : null;
    var lblMinT = (this.trailWindowSec > 0) ? (curRelT - this.trailWindowSec) : -Infinity;
    var tier2Lookback = this.trailWindowSec > 0 ? Math.min(6.0, this.trailWindowSec) : 6.0;

    function passTimePreFilter(relSec, tier, isBookmark) {
      if (isBookmark) return true;
      if (!isMarkerInTimeWindow(relSec, curRelT, lblMinT, this.trailWindowSec, false)) return false;
      if (tier >= 2) {
        var nearPlay = (relSec <= curRelT + 0.05) && ((curRelT - relSec) <= tier2Lookback);
        var nearHover = (hoverRelT !== null && Math.abs(relSec - hoverRelT) <= 3.0 && relSec <= curRelT + 0.05);
        if (!nearPlay && !nearHover) return false;
      }
      return true;
    }

    var cands = [];
    var evs = this.model.eventMarkers || [];
    for (var i = 0; i < evs.length; i++) {
      var ev = evs[i];
      if (!ev || !ev.pos) continue;
      var st = String(ev.shortType || ev.type || '').toUpperCase();
      var isBm = st.indexOf('BOOKMARK') >= 0;
      var tier = (st.indexOf('DEAD') >= 0 || st.indexOf('DOWNED') >= 0 || isBm || st.indexOf('RESPAWN') >= 0) ? 1 : 2;
      if (!passTimePreFilter.call(this, ev.relTimeSec || 0, tier, isBm)) continue;
      var lbl = st.indexOf('DEAD') >= 0 ? 'DEAD'
        : (st.indexOf('DOWNED') >= 0 ? 'DOWNED'
        : (st.indexOf('RESPAWN') >= 0 ? 'RESPAWN'
        : (isBm ? (ev.label || 'MARK')
        : (st.indexOf('ENTER_SEAT') >= 0 ? 'SEAT+'
        : (st.indexOf('LEAVE_SEAT') >= 0 ? 'SEAT-' : st.slice(0, 8))))));
      cands.push({
        pos: ev.pos,
        tier: tier,
        isBookmark: isBm,
        frameIndex: typeof ev.frameIndex === 'number' ? ev.frameIndex : 0,
        relTimeSec: ev.relTimeSec || 0,
        label: lbl,
        hex: ev.hex || '#38bdf8'
      });
    }
    var dvs = this.model.derivedMarkers || [];
    for (var j = 0; j < dvs.length; j++) {
      var dv = dvs[j];
      if (!dv || !dv.pos) continue;
      if (this.activeLens === 'race' && (dv.kind === 'shield-down' || dv.kind === 'board-ship' || dv.kind === 'exit-ship')) continue;
      var dvTier = dv.tier || 2;
      if (!passTimePreFilter.call(this, dv.relTimeSec || 0, dvTier, false)) continue;
      cands.push({
        pos: dv.pos,
        tier: dvTier,
        frameIndex: dv.frameIndex || 0,
        relTimeSec: dv.relTimeSec || 0,
        label: dv.label || dv.kind.toUpperCase(),
        hex: dv.hex || '#94a3b8'
      });
    }
    if (this.showCombatFx && this.model.combatMarkers) {
      var cms = this.model.combatMarkers;
      var lblCmScan = findFirstMarkerIndexAtOrAfter(cms, lblMinT);
      for (var k = lblCmScan.start; k < cms.length; k++) {
        var cm = cms[k];
        if (lblCmScan.sorted && typeof cm.relTimeSec === 'number' && cm.relTimeSec > curRelT + 0.05) break;
        if (!cm || !cm.pos) continue;
        if (this.activeLens === 'race' && cm.category === 'prox') continue;
        if (cm.category === 'hit-hull') {
          if (!passTimePreFilter.call(this, cm.relTimeSec || 0, 1, false)) continue;
          var dmgTxt = (typeof cm.hullDeltaPct === 'number' && cm.hullDeltaPct > 0) ? ('-' + (cm.hullDeltaPct * 100).toFixed(0) + '%') : 'HULL';
          cands.push({ pos: cm.pos, tier: 1, frameIndex: cm.frameIndex || 0, relTimeSec: cm.relTimeSec || 0, label: dmgTxt, hex: '#ef4444' });
        } else if (cm.category === 'hit-shield') {
          if (!passTimePreFilter.call(this, cm.relTimeSec || 0, 2, false)) continue;
          cands.push({ pos: cm.pos, tier: 2, frameIndex: cm.frameIndex || 0, relTimeSec: cm.relTimeSec || 0, label: 'SHLD HIT', hex: '#f97316' });
        } else if (cm.category === 'missile-incoming' || cm.category === 'missile-lock') {
          if (!passTimePreFilter.call(this, cm.relTimeSec || 0, 2, false)) continue;
          cands.push({ pos: cm.pos, tier: 2, frameIndex: cm.frameIndex || 0, relTimeSec: cm.relTimeSec || 0, label: 'MISL', hex: '#f59e0b' });
        } else if (cm.category === 'decoy') {
          if (!passTimePreFilter.call(this, cm.relTimeSec || 0, 2, false)) continue;
          cands.push({ pos: cm.pos, tier: 2, frameIndex: cm.frameIndex || 0, relTimeSec: cm.relTimeSec || 0, label: 'FLARE', hex: '#fbbf24' });
        }
      }
    }
    if (!cands.length) return;

    // Sort Tier 1 first, then closest to playhead
    cands.sort(function (a, b) {
      if (a.tier !== b.tier) return a.tier - b.tier;
      return Math.abs(a.relTimeSec - curRelT) - Math.abs(b.relTimeSec - curRelT);
    });

    ctx.save();
    ctx.font = 'bold ' + Math.round(9 * dpr) + 'px Consolas, monospace';
    ctx.textBaseline = 'middle';
    var clusters = [];
    var minClusterD = 18 * dpr;
    var maxLabels = 24;
    var drawn = 0;
    for (var ci = 0; ci < cands.length && drawn < maxLabels; ci++) {
      var c = cands[ci];
      var prj = this._project(mvp, c.pos.x, c.pos.y, c.pos.z, w, h);
      if (!prj || prj[0] < 10 || prj[0] > w - 10 || prj[1] < 14 || prj[1] > h - 10) continue;
      var sx = prj[0];
      var sy = prj[1] - 14 * dpr;
      var mergedCluster = null;
      for (var clI = 0; clI < clusters.length; clI++) {
        var cl = clusters[clI];
        if (Math.abs(cl.x - sx) < minClusterD && Math.abs(cl.y - sy) < minClusterD) {
          mergedCluster = cl;
          break;
        }
      }
      if (mergedCluster) {
        mergedCluster.count++;
        continue;
      }
      var tw = ctx.measureText(c.label).width;
      var padX = 3.5 * dpr;
      var bw = tw + padX * 2;
      var bh = 12 * dpr;
      var bx = sx - bw * 0.5;
      var by = sy - bh * 0.5;
      ctx.fillStyle = 'rgba(10, 12, 16, 0.84)';
      ctx.strokeStyle = c.hex;
      ctx.lineWidth = (c.tier === 1 ? 1.2 : 0.9) * dpr;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = c.hex;
      ctx.fillText(c.label, bx + padX, by + bh * 0.5);
      clusters.push({ x: sx, y: sy, bx: bx, by: by, bw: bw, bh: bh, count: 1 });
      this._markerHitBoxes.push({
        frameIndex: c.frameIndex,
        label: c.label,
        x1: bx / dpr,
        y1: by / dpr,
        x2: (bx + bw) / dpr,
        y2: (by + bh) / dpr
      });
      drawn++;
    }
    ctx.restore();
  };

  Renderer3D.prototype._appendAdaptiveRibbon = function (dTriPos, dTriCol, dLinePos, dLineCol, eyePos, camDist, radius) {
    if (this.trailStyle === 'line' || typeof pushTrajectoryRibbon3D !== 'function') return;
    if (!this.model || !this.dataset || !this.dataset.frames.length || !this.model.localPositions) return;
    if (radius > 50000 && !(this.trailWindowSec > 0 && this.trailWindowSec <= 30)) {
      if (this._perfGuard) {
        this._perfGuard.ribbonSkippedLargeZone = true;
        this._addPerfGuardReason('large_zone_ribbon_guard');
      }
      return;
    }
    var frames = this.dataset.frames;
    var pos = this.model.localPositions;
    var cols = this.model.frameColors || [];
    var n = frames.length;
    var idx = Math.max(0, Math.min(n - 1, this.currentIndex));
    var curT = (this.primarySample && this.primarySample.inTimeRange && isFinite(this.primarySample.relTimeSec))
      ? this.primarySample.relTimeSec
      : frames[idx].relTimeSec;
    var minT = this.trailWindowSec > 0 ? (curT - this.trailWindowSec) : -Infinity;
    var maxT = this.trailWindowSec > 0 ? (curT + 0.05) : Infinity;

    var isFlat = (this.model.frameName === 'SHIP_LOCAL' || this.activeLens === 'fps' || this.activeLens === 'ship_interior');
    var targetHalfW = isFlat
      ? Math.max(0.18, Math.min(0.65, camDist * 0.012))
      : Math.max(0.5, Math.min(Math.max(4.0, radius * 0.03), camDist * 0.016));
    var iStart = 0;
    var iEnd = n - 1;
    if (this.trailWindowSec > 0 && n > 1) {
      var loS = 0, hiS = n - 1;
      while (loS < hiS) {
        var midS = (loS + hiS) >> 1;
        if (frames[midS].relTimeSec < minT) loS = midS + 1;
        else hiS = midS;
      }
      iStart = Math.max(0, loS - 1);
      var loE = iStart, hiE = n - 1;
      while (loE < hiE) {
        var midE = (loE + hiE + 1) >> 1;
        if (frames[midE].relTimeSec <= maxT) loE = midE;
        else hiE = midE - 1;
      }
      iEnd = Math.min(n - 1, loE + 1);
    }
    var spanRib = Math.max(1, iEnd - iStart + 1);
    var step = Math.max(1, Math.floor(spanRib / (this.trailWindowSec > 0 ? 360 : 900)));
    var baseZ = (this.gridStats && isFinite(this.gridStats.baseZ)) ? this.gridStats.baseZ : 0;
    var camDir = normalize3([this.camera.target[0] - eyePos[0], this.camera.target[1] - eyePos[1], this.camera.target[2] - eyePos[2]]);
    var ribKey = [
      this.currentIndex, this.trailWindowSec, this.trailStyle, this.activeLens,
      Math.round(targetHalfW * 20), Math.round(curT * 20), iStart, iEnd, step
    ].join('|');
    var samples;
    if (this._ribbonCache && this._ribbonCache.model === this.model && this._ribbonCache.dataset === this.dataset && this._ribbonCache.key === ribKey) {
      samples = this._ribbonCache.samples;
    } else {
      samples = [];
      for (var i = iStart; i <= iEnd; i += step) {
        var fr = frames[i];
        var p = pos[i];
        if (!p || !fr) {
          if (samples.length) samples.push({ brk: true });
          continue;
        }
        var t = fr.relTimeSec;
        if (t < minT || t > maxT) {
          if (samples.length) samples.push({ brk: true });
          continue;
        }
        var col = cols[i] || [0.22, 0.78, 0.96, 1.0];
        var winFade = this.trailWindowSec > 0 ? Math.max(0.18, Math.min(1.0, (t - minT) / Math.max(0.1, this.trailWindowSec))) : 1.0;
        var alpha = (isFlat ? 0.34 : 0.28) * winFade;
        var rightVec = [1, 0, 0];
        var upVec = [0, 0, 1];
        if (isFlat) {
          var pNext = pos[Math.min(n - 1, i + step)] || p;
          var pPrev = pos[Math.max(0, i - step)] || p;
          var dx = pNext.x - pPrev.x, dy = pNext.y - pPrev.y;
          var dl = Math.sqrt(dx * dx + dy * dy);
          if (dl > 1e-4) rightVec = [dy / dl, -dx / dl, 0];
        } else {
          var att = (this.model.filterMode === 'raw') ? fr.attitude : (fr.cleanAttitude || fr.attitude);
          if (!att && global.ScReplayParser && global.ScReplayParser.computeAttitudeBasis) {
            var lkR = (this.model.filterMode === 'raw') ? fr.look : (fr.cleanLook || fr.look);
            if (lkR && lkR.cam_dir) att = global.ScReplayParser.computeAttitudeBasis(lkR.cam_dir, this.camConvention);
          }
          var mAtt = att ? toModelAtt(att, this.model, t) : null;
          if (mAtt && mAtt.right && mAtt.up) {
            rightVec = mAtt.right;
            upVec = mAtt.up;
          }
        }
        samples.push({ p: p, right: rightVec, up: upVec, halfW: targetHalfW, color: col, alpha: alpha, t: t, brk: false });
      }
      this._ribbonCache = { model: this.model, dataset: this.dataset, key: ribKey, samples: samples };
    }
    if (samples.length >= 2) {
      this._lastRibbonTriCount += pushTrajectoryRibbon3D(dTriPos, dTriCol, dLinePos, dLineCol, {
        samples: samples,
        flat: isFlat,
        curtain: (this.trailStyle === 'curtain'),
        baseZ: baseZ,
        camDirVec: camDir
      });
    }
  };

  Renderer3D.prototype._buildWindowedTrailGeometry = function () {
    if (!this.model || !this.dataset || !this.dataset.frames.length || this.trailWindowSec <= 0) {
      return { pos: new Float32Array(0), col: new Float32Array(0) };
    }
    var frames = this.dataset.frames;
    var idx = Math.max(0, Math.min(frames.length - 1, this.currentIndex));
    var curT = (this.primarySample && this.primarySample.inTimeRange && isFinite(this.primarySample.relTimeSec))
      ? this.primarySample.relTimeSec
      : frames[idx].relTimeSec;
    var winSec = this.trailWindowSec;
    var multiTracks = (this.multiState && this.multiState.tracks && this.multiState.tracks.length > 1) ? this.multiState.tracks : null;
    var mNow = (multiTracks && typeof this.multiState.masterTimeMs === 'number') ? this.multiState.masterTimeMs : 0;
    var isShipLocalWin = Boolean(this.model && this.model.frameName === 'SHIP_LOCAL');
    var povZoneWin = (isShipLocalWin && this.multiState) ? (this.multiState.povShipZoneKey || null) : null;
    var sameZoneFnWin = (global.ScReplayParser && global.ScReplayParser.areSameShipZone) ? global.ScReplayParser.areSameShipZone : null;
    var cacheKey = (multiTracks ? ('M:' + multiTracks.length + ':' + Math.round(mNow)) : ('S:' + Math.round(curT * 1000))) +
      ':' + winSec + ':' + this.trailScope + ':' + frames.length + ':' + (isShipLocalWin ? ('SL:' + (povZoneWin || '')) : 'W');
    if (this._winTrailCacheKey === cacheKey && this._winTrailCacheModel === this.model && this._winTrailCachedResult) {
      if (this._winTrailCachedStride > 1 && this._perfGuard) {
        this._perfGuard.trailStride = this._winTrailCachedStride;
        this._addPerfGuardReason('trail_stride_' + this._winTrailCachedStride);
      }
      return this._winTrailCachedResult;
    }

    var self = this;
    var pLen = 0;
    var cLen = 0;
    if (!this._winTrailPosBuf) this._winTrailPosBuf = new Float32Array(4096);
    if (!this._winTrailColBuf) this._winTrailColBuf = new Float32Array(4096);
    function ensureCap(addVerts) {
      var needP = pLen + addVerts * 3;
      var needC = cLen + addVerts * 4;
      if (needP > self._winTrailPosBuf.length) {
        var np = self._winTrailPosBuf.length * 2;
        while (np < needP) np *= 2;
        var nbP = new Float32Array(np);
        nbP.set(self._winTrailPosBuf.subarray(0, pLen));
        self._winTrailPosBuf = nbP;
      }
      if (needC > self._winTrailColBuf.length) {
        var nc = self._winTrailColBuf.length * 2;
        while (nc < needC) nc *= 2;
        var nbC = new Float32Array(nc);
        nbC.set(self._winTrailColBuf.subarray(0, cLen));
        self._winTrailColBuf = nbC;
      }
    }
    function appendSeg(pa, pb, ca, cb, fA, fB) {
      ensureCap(2);
      var pbArr = self._winTrailPosBuf;
      var cbArr = self._winTrailColBuf;
      pbArr[pLen++] = pa.x; pbArr[pLen++] = pa.y; pbArr[pLen++] = pa.z;
      pbArr[pLen++] = pb.x; pbArr[pLen++] = pb.y; pbArr[pLen++] = pb.z;
      cbArr[cLen++] = ca[0]; cbArr[cLen++] = ca[1]; cbArr[cLen++] = ca[2]; cbArr[cLen++] = ca[3] * fA;
      cbArr[cLen++] = cb[0]; cbArr[cLen++] = cb[1]; cbArr[cLen++] = cb[2]; cbArr[cLen++] = cb[3] * fB;
    }

    var MAX_WIN_SEGS = 8000;
    if (multiTracks) {
      var winMs = winSec * 1000.0;
      var mMin = mNow - winMs;
      var mSlices = [];
      var estMSegs = 0;
      for (var mt = 0; mt < multiTracks.length; mt++) {
        var tr = multiTracks[mt];
        if (isShipLocalWin && !tr.isPov && !tr.shareShipWithPov) continue;
        if (this.trailScope === 'pov_target' && !tr.isPov && !tr.isTarget) continue;
        if (!tr.model || !tr.dataset || !tr.dataset.frames) continue;
        var tFrames = tr.dataset.frames;
        var tOff = (tr.effectiveOffsetMs !== undefined && isFinite(tr.effectiveOffsetMs)) ? tr.effectiveOffsetMs : (tr.timeOffsetMs || 0);
        var locMin = mMin - tOff;
        var locNow = mNow - tOff;
        var tSegs = tr.model.segments || [];
        for (var ts = 0; ts < tSegs.length; ts++) {
          var sg = tSegs[ts];
          var fiArr = sg.frameIndices;
          var sLen = sg.points.length;
          if (sLen < 2) continue;
          var firstMs = tFrames[fiArr[0]].syncTimeMs;
          var lastMs = tFrames[fiArr[sLen - 1]].syncTimeMs;
          if (lastMs < locMin || firstMs > locNow) continue;
          var loT = 0, hiT = sLen - 2;
          while (loT < hiT) {
            var midT = (loT + hiT) >> 1;
            if (tFrames[fiArr[midT + 1]].syncTimeMs < locMin) loT = midT + 1;
            else hiT = midT;
          }
          var loEnd = loT, hiEnd = sLen - 2;
          while (loEnd < hiEnd) {
            var midEnd = (loEnd + hiEnd + 1) >> 1;
            if (tFrames[fiArr[midEnd]].syncTimeMs <= locNow) loEnd = midEnd;
            else hiEnd = midEnd - 1;
          }
          var endSegM = Math.min(sLen - 2, loEnd);
          if (endSegM < loT) continue;
          mSlices.push({ sg: sg, tFrames: tFrames, fiArr: fiArr, locMin: locMin, locNow: locNow, loT: loT, endSeg: endSegM });
          estMSegs += (endSegM - loT + 1);
        }
      }
      var mStride = estMSegs > MAX_WIN_SEGS ? Math.ceil(estMSegs / MAX_WIN_SEGS) : 1;
      for (var msi = 0; msi < mSlices.length; msi++) {
        var sl = mSlices[msi];
        var sgM = sl.sg;
        var fiM = sl.fiArr;
        var tfM = sl.tFrames;
        for (var tm = sl.loT; tm <= sl.endSeg; tm += mStride) {
          var tmNext = Math.min(sl.endSeg + 1, tm + mStride);
          var taLoc = tfM[fiM[tm]].syncTimeMs;
          if (taLoc > sl.locNow) break;
          var tbLoc = tfM[fiM[tmNext]].syncTimeMs;
          if (tbLoc < sl.locMin) continue;
          if (isShipLocalWin && povZoneWin && sameZoneFnWin && tfM[fiM[tm]]) {
            var zWin3 = tfM[fiM[tm]].location && tfM[fiM[tm]].location.ship_zone;
            if (zWin3 && !sameZoneFnWin(zWin3, povZoneWin)) continue;
          }
          var fA = 0.12 + 0.88 * Math.max(0, Math.min(1, (taLoc - sl.locMin) / winMs));
          var fB = 0.12 + 0.88 * Math.max(0, Math.min(1, (tbLoc - sl.locMin) / winMs));
          appendSeg(sgM.points[tm], sgM.points[tmNext], sgM.colors[tm], sgM.colors[tmNext], fA, fB);
        }
      }
      var mRes = { pos: this._winTrailPosBuf.subarray(0, pLen), col: this._winTrailColBuf.subarray(0, cLen) };
      this._winTrailCacheKey = cacheKey;
      this._winTrailCacheModel = this.model;
      this._winTrailCachedResult = mRes;
      this._winTrailCachedStride = mStride;
      if (mStride > 1 && this._perfGuard) {
        this._perfGuard.trailStride = mStride;
        this._addPerfGuardReason('trail_stride_' + mStride);
      }
      return mRes;
    }

    var minT = curT - winSec;
    var segs = this.model.segments || [];
    var sSlices = [];
    var estSSegs = 0;
    for (var s = 0; s < segs.length; s++) {
      var seg = segs[s];
      var fIdxArr = seg.frameIndices;
      var pts = seg.points;
      var cols = seg.colors;
      var segLen = pts.length;
      if (segLen < 2) continue;
      if (frames[fIdxArr[segLen - 1]].relTimeSec < minT || frames[fIdxArr[0]].relTimeSec > curT) continue;
      var loS2 = 0, hiS2 = segLen - 2;
      while (loS2 < hiS2) {
        var midS2 = (loS2 + hiS2) >> 1;
        if (frames[fIdxArr[midS2 + 1]].relTimeSec < minT) loS2 = midS2 + 1;
        else hiS2 = midS2;
      }
      var loSE = loS2, hiSE = segLen - 2;
      while (loSE < hiSE) {
        var midSE = (loSE + hiSE + 1) >> 1;
        if (frames[fIdxArr[midSE]].relTimeSec <= curT) loSE = midSE;
        else hiSE = midSE - 1;
      }
      var endSegS = Math.min(segLen - 2, loSE);
      if (endSegS < loS2) continue;
      sSlices.push({ pts: pts, cols: cols, fIdxArr: fIdxArr, lo: loS2, endSeg: endSegS });
      estSSegs += (endSegS - loS2 + 1);
    }
    var sStrideWin = estSSegs > MAX_WIN_SEGS ? Math.ceil(estSSegs / MAX_WIN_SEGS) : 1;
    for (var ssi = 0; ssi < sSlices.length; ssi++) {
      var ssl = sSlices[ssi];
      for (var m = ssl.lo; m <= ssl.endSeg; m += sStrideWin) {
        var mNext = Math.min(ssl.endSeg + 1, m + sStrideWin);
        var tA = frames[ssl.fIdxArr[m]].relTimeSec;
        if (tA > curT) break;
        var tB = frames[ssl.fIdxArr[mNext]].relTimeSec;
        if (tB < minT) continue;
        var fadeA = 0.12 + 0.88 * Math.max(0, Math.min(1, (tA - minT) / winSec));
        var fadeB = 0.12 + 0.88 * Math.max(0, Math.min(1, (tB - minT) / winSec));
        appendSeg(ssl.pts[m], ssl.pts[mNext], ssl.cols[m], ssl.cols[mNext], fadeA, fadeB);
      }
    }
    var sRes = { pos: this._winTrailPosBuf.subarray(0, pLen), col: this._winTrailColBuf.subarray(0, cLen) };
    this._winTrailCacheKey = cacheKey;
    this._winTrailCacheModel = this.model;
    this._winTrailCachedResult = sRes;
    this._winTrailCachedStride = sStrideWin;
    if (sStrideWin > 1 && this._perfGuard) {
      this._perfGuard.trailStride = sStrideWin;
      this._addPerfGuardReason('trail_stride_' + sStrideWin);
    }
    return sRes;
  };

  Renderer3D.prototype.render = function () {
    if (this._disposed) return;
    if (!this.resize()) return;

    this._perfGuard = {
      active: false,
      reasons: [],
      trailStride: 1,
      lodShips: 0,
      cappedLabels: 0,
      staticDecimated: false,
      ribbonSkippedLargeZone: false
    };
    if (this.trailWindowSec <= 0 && this._staticDecimated) {
      this._perfGuard.staticDecimated = true;
      this._perfGuard.trailStride = Math.max(1, this._staticStride || 1);
      this._addPerfGuardReason('static_decimated');
    }

    if ((this.cameraMode === 'duel' || this.cameraMode === 'padlock') && this.multiState && this.multiState.tracks && this.multiState.tracks.length >= 2) {
      var dPov = null, dTgt = null, dTgtAlive = false;
      var aliveNear = [];
      var isSlCam = Boolean(this.model && this.model.frameName === 'SHIP_LOCAL');
      for (var di = 0; di < this.multiState.tracks.length; di++) {
        var dt = this.multiState.tracks[di];
        if (isSlCam && !dt.isPov && !dt.shareShipWithPov) continue;
        if (!dt.sample || dt.sample.inTimeRange === false || !dt.sample.pos) continue;
        var dtAlive = dt.sample.actorMode !== 'DEAD';
        if (dt.isPov && dtAlive) dPov = dt.sample.pos;
        if (dt.isTarget) { dTgt = dtAlive ? dt.sample.pos : null; dTgtAlive = dtAlive; }
        if (dtAlive) aliveNear.push(dt.sample.pos);
      }
      if (this.cameraMode === 'duel' && this.multiState.multiMode === 'squad' && dPov) {
        var sumX = dPov.x, sumY = dPov.y, sumZ = dPov.z, cntSq = 1, maxSpread = 0;
        for (var sai = 0; sai < aliveNear.length; sai++) {
          var ap = aliveNear[sai];
          var dToPov = Math.hypot(ap.x - dPov.x, ap.y - dPov.y, ap.z - dPov.z);
          if (dToPov > 4000.0) continue;
          if (dToPov > maxSpread) maxSpread = dToPov;
          if (dToPov > 0.1) { sumX += ap.x; sumY += ap.y; sumZ += ap.z; cntSq++; }
        }
        var sqTgt = [sumX / cntSq, sumY / cntSq, sumZ / cntSq];
        var sqDist = Math.max(120, Math.min(3800, Math.max(260, maxSpread * 1.45) * (this.camera.duelZoomScale || 1.0)));
        if (!this._duelInitialized) {
          this.camera.target = sqTgt;
          this.camera.distance = sqDist;
          this._duelInitialized = true;
        } else {
          this.camera.target = [
            this.camera.target[0] + (sqTgt[0] - this.camera.target[0]) * 0.25,
            this.camera.target[1] + (sqTgt[1] - this.camera.target[1]) * 0.25,
            this.camera.target[2] + (sqTgt[2] - this.camera.target[2]) * 0.25
          ];
          this.camera.distance = this.camera.distance + (sqDist - this.camera.distance) * 0.20;
        }
      } else if (dPov && dTgt && dTgtAlive) {
        var drx = dTgt.x - dPov.x, dry = dTgt.y - dPov.y, drz = dTgt.z - dPov.z;
        var dr = Math.sqrt(drx * drx + dry * dry + drz * drz);
        if (this.cameraMode === 'padlock') {
          this.camera.target = [dPov.x * 0.35 + dTgt.x * 0.65, dPov.y * 0.35 + dTgt.y * 0.65, dPov.z * 0.35 + dTgt.z * 0.65];
        } else if (dr > 5000.0) {
          // Safe camera: never zoom out to 12 km after respawn teleport
          this.camera.target = [
            this.camera.target[0] + (dPov.x - this.camera.target[0]) * 0.28,
            this.camera.target[1] + (dPov.y - this.camera.target[1]) * 0.28,
            this.camera.target[2] + (dPov.z - this.camera.target[2]) * 0.28
          ];
        } else {
          var aspectDuel = this.canvas.width / Math.max(1, this.canvas.height);
          var aspectBoost = aspectDuel < 1.15 ? (1.15 / Math.max(0.55, aspectDuel)) : 1.0;
          var desiredTarget = [(dPov.x + dTgt.x) * 0.5, (dPov.y + dTgt.y) * 0.5, (dPov.z + dTgt.z) * 0.5];
          var desiredDist = Math.max(35, Math.min(5000, dr * 1.55 * aspectBoost * (this.camera.duelZoomScale || 1.0)));
          if (!this._duelInitialized) {
            this.camera.target = desiredTarget;
            this.camera.distance = desiredDist;
            this._duelInitialized = true;
          } else {
            this.camera.target = [
              this.camera.target[0] + (desiredTarget[0] - this.camera.target[0]) * 0.28,
              this.camera.target[1] + (desiredTarget[1] - this.camera.target[1]) * 0.28,
              this.camera.target[2] + (desiredTarget[2] - this.camera.target[2]) * 0.28
            ];
            this.camera.distance = this.camera.distance + (desiredDist - this.camera.distance) * 0.22;
          }
        }
      } else if (dPov || dTgt) {
        var soloPos = dPov || dTgt;
        this.camera.target = [
          this.camera.target[0] + (soloPos.x - this.camera.target[0]) * 0.28,
          this.camera.target[1] + (soloPos.y - this.camera.target[1]) * 0.28,
          this.camera.target[2] + (soloPos.z - this.camera.target[2]) * 0.28
        ];
      }
    } else if (this.followTarget && this.model && this.dataset && this.dataset.frames.length) {
      var lp = (this.primarySample)
        ? (this.primarySample.inTimeRange && this.primarySample.pos ? this.primarySample.pos : null)
        : this.model.localPositions[this.currentIndex];
      if (!lp && this.primarySample && this.multiState && this.multiState.tracks) {
        for (var fi = 0; fi < this.multiState.tracks.length; fi++) {
          var ftr = this.multiState.tracks[fi];
          if (ftr.isTarget && ftr.sample && ftr.sample.inTimeRange !== false && ftr.sample.pos) {
            lp = ftr.sample.pos;
            break;
          }
        }
      }
      if (lp) {
        this.camera.target = [lp.x, lp.y, lp.z];
      }
      if (this.autoFollowZoom) {
        var targetDist = this.computeContextTargetDistance(this.currentIndex);
        var ratioDist = this.camera.distance > 0 && targetDist > 0
          ? Math.max(this.camera.distance / targetDist, targetDist / this.camera.distance)
          : 1;
        if (ratioDist > 10) {
          this.camera.distance = Math.exp(Math.log(Math.max(0.5, this.camera.distance)) + (Math.log(Math.max(0.5, targetDist)) - Math.log(Math.max(0.5, this.camera.distance))) * 0.25);
        } else {
          this.camera.distance = this.camera.distance + (targetDist - this.camera.distance) * 0.12;
        }
      }
    }

    var w = this.canvas.width;
    var h = this.canvas.height;
    var aspect = w / Math.max(1, h);
    var radius = (this.model && this.model.bounds) ? this.model.bounds.radius : 10;
    var near = Math.max(0.05, this.camera.distance * 0.002);
    var far = Math.max(near + 2000, Math.min(this.camera.distance * 120, Math.max(this.camera.distance * 25, radius * 4)));
    var curFovDeg = (this.cameraMode === 'iso') ? 26 : 50;
    this._lastCameraFovDeg = curFovDeg;
    var proj = mat4Perspective(curFovDeg * Math.PI / 180, aspect, near, far);
    var viewVecs = this._computeViewVectors();
    this._lastEyePos = viewVecs.eye;
    var view = mat4LookAt(viewVecs.eye, this.camera.target, viewVecs.up);
    var mvp = mat4Multiply(proj, view);

    var curThemeKeyEnv = this._getThemeTokens().isColorblind ? 'colorblind' : 'default';
    if (this._envThemeKey !== curThemeKeyEnv) {
      this._uploadStaticEnvironmentBuffers();
    }
    var winTrail = this.trailWindowSec > 0 ? this._buildWindowedTrailGeometry() : null;
    var dyn = this._buildDynamicGeometry();
    var mScale = Math.max(0.35, Math.min(Math.max(1.0, this.camera.distance) * 0.022, Math.max(18, radius * 0.05)));
    this._appendAdaptiveRibbon(dyn.dTriPos, dyn.dTriCol, dyn.dLinePos, dyn.dLineCol, viewVecs.eye, Math.max(1.0, this.camera.distance), radius);
    this._appendMultiTracksDynamic(dyn.dLinePos, dyn.dLineCol, dyn.dSolidTriPos, dyn.dSolidTriCol, dyn.dTriPos, dyn.dTriCol, dyn.dFresnelPos, dyn.dFresnelNorm, dyn.dFresnelCol, mScale, Math.max(1.0, this.camera.distance), this._getPreferredBounds('flight') || { radius: radius }, viewVecs.eye);
    this._lastMvp = mvp;
    this._perfGuard.active = this._perfGuard.reasons.length > 0;
    var scaleInfo = this.getViewportScaleInfo();
    if (scaleInfo.barMeters !== this._lastScaleBarMeters || scaleInfo.barCssPx !== this._lastScaleBarCssPx) {
      this._lastScaleBarMeters = scaleInfo.barMeters;
      this._lastScaleBarCssPx = scaleInfo.barCssPx;
      this._lastScaleBarLabel = scaleInfo.label;
      if (typeof this.onScaleChanged === 'function') this.onScaleChanged(scaleInfo);
    }

    if (this.isFallback2D) {
      this._lastTrailVertexCount = winTrail ? (winTrail.pos.length / 3) : this.trailStats.lineVertexCount;
      if (this._fallbackOnLabelCanvas && this.labelCtx) {
        this._renderFallback2D(mvp, w, h, dyn, winTrail);
        this._renderProjectedLabels(mvp, w, h, view, true);
      } else {
        this._renderProjectedLabels(mvp, w, h, view, false);
        this._renderFallback2D(mvp, w, h, dyn, winTrail);
      }
      this.renderCount++;
      return;
    }
    this._renderProjectedLabels(mvp, w, h, view, false);

    var gl = this.gl;
    gl.clearColor(0.024, 0.027, 0.031, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.uMvp, false, mvp);
    gl.uniform1f(this.uPointSize, 6.0);

    // 1. Grid + static PU environment ambiance (ridges / curvature / strata / limb / asteroids)
    this._drawArrays(this.buffers.gridPos, this.buffers.gridCol, gl.LINES, this.gridStats.count);
    if (this.showEnvironmentFx && this._envTriCount > 0) {
      gl.depthMask(false);
      this._drawArrays(this.buffers.envTriPos, this.buffers.envTriCol, gl.TRIANGLES, this._envTriCount);
      gl.depthMask(true);
    }
    if (this.showEnvironmentFx && this._envLineCount > 0) {
      this._drawArrays(this.buffers.envLinePos, this.buffers.envLineCol, gl.LINES, this._envLineCount);
    }

    // 1.5. Translucent SHIP_LOCAL exterior wireframe shell (2A, non-occluding behind trails & FOV cones)
    if (dyn.dShellLinePos && dyn.dShellLinePos.length > 0) {
      this._dynShellLinePosF32 = ensureF32Buffer(this._dynShellLinePosF32, dyn.dShellLinePos.length);
      this._dynShellLineColF32 = ensureF32Buffer(this._dynShellLineColF32, dyn.dShellLineCol.length);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynShellLinePos);
      gl.bufferData(gl.ARRAY_BUFFER, fillF32(this._dynShellLinePosF32, dyn.dShellLinePos), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynShellLineCol);
      gl.bufferData(gl.ARRAY_BUFFER, fillF32(this._dynShellLineColF32, dyn.dShellLineCol), gl.DYNAMIC_DRAW);
      this._drawArrays(this.buffers.dynShellLinePos, this.buffers.dynShellLineCol, gl.LINES, dyn.dShellLinePos.length / 3);
      gl.depthMask(true);
    }
    if (this._frameInterior25dDraw || this._frameMap25dDraw || this._frameTrack3dDraw) {
      this._drawInterior25dWebGL(gl, mvp, 'lines');
    }

    // 2. Trail lines (windowed or full) & isolated points
    if (winTrail) {
      this._lastTrailVertexCount = winTrail.pos.length / 3;
      if (winTrail.pos.length > 0) {
        var wtPosData = (winTrail.pos instanceof Float32Array) ? winTrail.pos : fillF32(this._dynTrailPosF32 = ensureF32Buffer(this._dynTrailPosF32, winTrail.pos.length), winTrail.pos);
        var wtColData = (winTrail.col instanceof Float32Array) ? winTrail.col : fillF32(this._dynTrailColF32 = ensureF32Buffer(this._dynTrailColF32, winTrail.col.length), winTrail.col);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynTrailPos);
        gl.bufferData(gl.ARRAY_BUFFER, wtPosData, gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynTrailCol);
        gl.bufferData(gl.ARRAY_BUFFER, wtColData, gl.DYNAMIC_DRAW);
        this._drawArrays(this.buffers.dynTrailPos, this.buffers.dynTrailCol, gl.LINES, this._lastTrailVertexCount);
      }
    } else {
      this._lastTrailVertexCount = this.trailStats.lineVertexCount;
      if (this.trailStats.lineVertexCount > 0) {
        this._drawArrays(this.buffers.trailLinePos, this.buffers.trailLineCol, gl.LINES, this.trailStats.lineVertexCount);
      }
      if (this.trailStats.pointVertexCount > 0) {
        this._drawArrays(this.buffers.trailPtPos, this.buffers.trailPtCol, gl.POINTS, this.trailStats.pointVertexCount);
      }
    }

    // 2.5. Solid opaque depth-tested low-poly ship meshes (Arrow / Gladius POC)
    if (dyn.dSolidTriPos && dyn.dSolidTriPos.length > 0) {
      this._dynSolidTriPosF32 = ensureF32Buffer(this._dynSolidTriPosF32, dyn.dSolidTriPos.length);
      this._dynSolidTriColF32 = ensureF32Buffer(this._dynSolidTriColF32, dyn.dSolidTriCol.length);
      gl.depthMask(true);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynSolidTriPos);
      gl.bufferData(gl.ARRAY_BUFFER, fillF32(this._dynSolidTriPosF32, dyn.dSolidTriPos), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynSolidTriCol);
      gl.bufferData(gl.ARRAY_BUFFER, fillF32(this._dynSolidTriColF32, dyn.dSolidTriCol), gl.DYNAMIC_DRAW);
      this._drawArrays(this.buffers.dynSolidTriPos, this.buffers.dynSolidTriCol, gl.TRIANGLES, dyn.dSolidTriPos.length / 3);
    }

    // 2.6. Dual-map triplanar GPU ship shader pass (Boîte Noire & Ambre default, 0 UV bytes)
    this._drawSkinnedShipsWebGL(gl, mvp, viewVecs.eye);

    // 3. Translucent interior 2.5D / map 2.5D / track 3D STATIC_DRAW deck VBOs, FOV cone faces & ship silhouette
    if (this._frameInterior25dDraw || this._frameMap25dDraw || this._frameTrack3dDraw) {
      this._drawInterior25dWebGL(gl, mvp, 'tris');
    }
    if (dyn.dTriPos.length > 0) {
      this._dynTriPosF32 = ensureF32Buffer(this._dynTriPosF32, dyn.dTriPos.length);
      this._dynTriColF32 = ensureF32Buffer(this._dynTriColF32, dyn.dTriCol.length);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynTriPos);
      gl.bufferData(gl.ARRAY_BUFFER, fillF32(this._dynTriPosF32, dyn.dTriPos), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynTriCol);
      gl.bufferData(gl.ARRAY_BUFFER, fillF32(this._dynTriColF32, dyn.dTriCol), gl.DYNAMIC_DRAW);
      this._drawArrays(this.buffers.dynTriPos, this.buffers.dynTriCol, gl.TRIANGLES, dyn.dTriPos.length / 3);
      gl.depthMask(true);
    }

    // 3.2. Fresnel translucent shader pass (FOV cones + shield domes)
    if (this._fresnelEnabled && this.fresnelProgram && dyn.dFresnelPos && dyn.dFresnelPos.length > 0) {
      this._dynFresnelPosF32 = ensureF32Buffer(this._dynFresnelPosF32, dyn.dFresnelPos.length);
      this._dynFresnelNormF32 = ensureF32Buffer(this._dynFresnelNormF32, dyn.dFresnelNorm.length);
      this._dynFresnelColF32 = ensureF32Buffer(this._dynFresnelColF32, dyn.dFresnelCol.length);
      gl.depthMask(false);
      gl.useProgram(this.fresnelProgram);
      gl.uniformMatrix4fv(this.fuMvp, false, mvp);
      gl.uniform3f(this.fuEyePos, viewVecs.eye[0], viewVecs.eye[1], viewVecs.eye[2]);
      gl.uniform1f(this.fuFresnelPow, 2.2);
      gl.uniform1f(this.fuRimBoost, 1.35);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynFresnelPos);
      gl.bufferData(gl.ARRAY_BUFFER, fillF32(this._dynFresnelPosF32, dyn.dFresnelPos), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.faPosition);
      gl.vertexAttribPointer(this.faPosition, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynFresnelNorm);
      gl.bufferData(gl.ARRAY_BUFFER, fillF32(this._dynFresnelNormF32, dyn.dFresnelNorm), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.faNormal);
      gl.vertexAttribPointer(this.faNormal, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynFresnelCol);
      gl.bufferData(gl.ARRAY_BUFFER, fillF32(this._dynFresnelColF32, dyn.dFresnelCol), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.faColor);
      gl.vertexAttribPointer(this.faColor, 4, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, dyn.dFresnelPos.length / 3);
      gl.disableVertexAttribArray(this.faNormal);
      gl.useProgram(this.program);
      gl.uniformMatrix4fv(this.uMvp, false, mvp);
      gl.uniform1f(this.uPointSize, 6.0);
      gl.depthMask(true);
    }

    // 4. Dynamic markers, beacons, ship wireframe, shield ring & cone wireframe
    if (dyn.dLinePos.length > 0) {
      this._dynLinePosF32 = ensureF32Buffer(this._dynLinePosF32, dyn.dLinePos.length);
      this._dynLineColF32 = ensureF32Buffer(this._dynLineColF32, dyn.dLineCol.length);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynLinePos);
      gl.bufferData(gl.ARRAY_BUFFER, fillF32(this._dynLinePosF32, dyn.dLinePos), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.dynLineCol);
      gl.bufferData(gl.ARRAY_BUFFER, fillF32(this._dynLineColF32, dyn.dLineCol), gl.DYNAMIC_DRAW);
      this._drawArrays(this.buffers.dynLinePos, this.buffers.dynLineCol, gl.LINES, dyn.dLinePos.length / 3);
    }

    this.renderCount++;
  };

  Renderer3D.prototype._drawArrays = function (posBuf, colBuf, mode, vertexCount) {
    if (vertexCount <= 0) return;
    var gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.enableVertexAttribArray(this.aPosition);
    gl.vertexAttribPointer(this.aPosition, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
    gl.enableVertexAttribArray(this.aColor);
    gl.vertexAttribPointer(this.aColor, 4, gl.FLOAT, false, 0, 0);

    gl.drawArrays(mode, 0, vertexCount);
  };

  Renderer3D.prototype._project = function (mvp, x, y, z, w, h) {
    var cx = mvp[0] * x + mvp[4] * y + mvp[8]  * z + mvp[12];
    var cy = mvp[1] * x + mvp[5] * y + mvp[9]  * z + mvp[13];
    var cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
    if (cw <= 0.05) return null;
    return [
      (cx / cw * 0.5 + 0.5) * w,
      (-cy / cw * 0.5 + 0.5) * h
    ];
  };

  Renderer3D.prototype._renderFallback2D = function (mvp, w, h, dyn, winTrail) {
    var ctx = this.ctx2d || (this._fallbackOnLabelCanvas ? this.labelCtx : null);
    this._lastFallback2DBatchCount = 0;
    if (!ctx) return;
    ctx.fillStyle = '#060708';
    ctx.fillRect(0, 0, w, h);

    var self = this;
    var batchCount = 0;
    function drawLinesGrouped(posArr, colArr, lineWidth) {
      if (!posArr || !colArr || posArr.length < 6) return;
      var buckets = Object.create(null);
      var bucketOrder = [];
      for (var i = 0; i < posArr.length; i += 6) {
        var a = self._project(mvp, posArr[i], posArr[i + 1], posArr[i + 2], w, h);
        var b = self._project(mvp, posArr[i + 3], posArr[i + 4], posArr[i + 5], w, h);
        if (!a || !b) continue;
        var ci = (i / 3) * 4;
        var r = Math.round(colArr[ci] * 255);
        var g = Math.round(colArr[ci + 1] * 255);
        var bl = Math.round(colArr[ci + 2] * 255);
        var al = colArr[ci + 3].toFixed(2);
        var key = 'rgba(' + r + ',' + g + ',' + bl + ',' + al + ')';
        var arr = buckets[key];
        if (!arr) {
          arr = [];
          buckets[key] = arr;
          bucketOrder.push(key);
        }
        arr.push(a[0], a[1], b[0], b[1]);
      }
      ctx.lineWidth = lineWidth || 1;
      for (var bi = 0; bi < bucketOrder.length; bi++) {
        var styleKey = bucketOrder[bi];
        var segs = buckets[styleKey];
        ctx.strokeStyle = styleKey;
        ctx.beginPath();
        for (var si = 0; si < segs.length; si += 4) {
          ctx.moveTo(segs[si], segs[si + 1]);
          ctx.lineTo(segs[si + 2], segs[si + 3]);
        }
        ctx.stroke();
        batchCount++;
      }
    }

    if (this._fallbackGridPos) drawLinesGrouped(this._fallbackGridPos, this._fallbackGridCol, 1);
    if (this.showEnvironmentFx && this._fallbackEnvLinePos) drawLinesGrouped(this._fallbackEnvLinePos, this._fallbackEnvLineCol, 1);
    if (dyn.dShellLinePos && dyn.dShellLinePos.length > 0) {
      drawLinesGrouped(dyn.dShellLinePos, dyn.dShellLineCol, 1);
    }
    if (winTrail) {
      if (winTrail.pos.length > 0) drawLinesGrouped(winTrail.pos, winTrail.col, 2);
    } else if (this.model && this.model.linePositionsF32.length > 0) {
      drawLinesGrouped(this.model.linePositionsF32, this.model.lineColorsF32, 2);
    }
    if (dyn.dLinePos.length > 0) {
      drawLinesGrouped(dyn.dLinePos, dyn.dLineCol, 2);
    }
    this._lastFallback2DBatchCount = batchCount;
  };

  Renderer3D.prototype.getDiagnostics = function () {
    return {
      isWebGL: this.isWebGL,
      isFallback2D: this.isFallback2D,
      contextLost: this._contextLost,
      disposed: this._disposed,
      contextLostCount: this._contextLostCount,
      contextRestoredCount: this._contextRestoredCount,
      fallback2DBatchCount: this._lastFallback2DBatchCount,
      width: this.canvas.width,
      height: this.canvas.height,
      renderCount: this.renderCount,
      lineVertices: this.trailStats.lineVertexCount,
      lastTrailVertexCount: this._lastTrailVertexCount,
      pointVertices: this.trailStats.pointVertexCount,
      lastConeLen: this._lastConeLen,
      lastVelVecLen: this._lastVelVecLen,
      lastVelVecVisible: this._lastVelVecVisible,
      showVelocityVector: this.showVelocityVector,
      showCombatFx: this.showCombatFx,
      showWeaponArcs: this.showWeaponArcs,
      showFovCone: this.showFovCone,
      showGVision: this.showGVision,
      showLabels3d: this.showLabels3d,
      showShipModels: this.showShipModels,
      showShipInteriorShell: this.showShipInteriorShell,
      shipSkinShaderActive: Boolean(this._shipSkinEnabled && this.gl && !this.isFallback2D),
      shipStylePreset: this.shipStylePreset,
      shipSignatureFinish: this.shipSignatureFinish,
      lastSkinnedShipCount: this._lastSkinnedShipCount,
      interior25dProgramActive: Boolean(this._interior25dProgramEnabled && this.gl && !this.isFallback2D),
      interior25dGpuBufferCount: this._interior25dGpuBufferCount,
      interior25dGpuUploadCount: this._interior25dGpuUploadCount,
      interior25dGpuDeleteCount: this._interior25dGpuDeleteCount,
      interior25dGpuEvictionCount: this._interior25dGpuEvictionCount,
      interior25dGpuEntryCount: this._interior25dGpuEntryCount,
      interior25dGpuMaxEntries: this._interior25dGpuMaxEntries,
      interior25dGpuActiveKeys: this._interior25dGpuCache ? Object.keys(this._interior25dGpuCache) : [],
      interiorLazyLoadCount: this._interiorLazyLoadCount,
      lastInterior25dKey: this._lastInterior25dKey,
      lastInterior25dDeckCount: this._lastInterior25dDeckCount,
      lastInterior25dActiveDeckCount: this._lastInterior25dActiveDeckCount,
      lastInterior25dVboDrawCalls: this._lastInterior25dVboDrawCalls,
      lastInterior25dTriVertCount: this._lastInterior25dTriVertCount,
      lastInterior25dLineVertCount: this._lastInterior25dLineVertCount,
      lastInterior25dCalloutCount: this._lastInterior25dCalloutCount,
      lastInterior25dTypedWallCount: this._lastInterior25dTypedWallCount,
      lastInterior25dObstacleCount: this._lastInterior25dObstacleCount,
      activeMap25dKey: this._lastMap25dKey,
      lastMap25dDeckCount: this._lastMap25dDeckCount,
      lastMap25dTriVertCount: this._lastMap25dTriVertCount,
      lastMap25dLineVertCount: this._lastMap25dLineVertCount,
      lastMap25dObstacleCount: this._lastMap25dObstacleCount,
      activeTrack3dKey: this._lastTrack3dKey,
      lastTrack3dTriVertCount: this._lastTrack3dTriVertCount,
      lastTrack3dLineVertCount: this._lastTrack3dLineVertCount,
      showBestLapGhost: this.showBestLapGhost,
      lastBestLapGhostDrawn: this._lastBestLapGhostDrawn,
      lastBestLapGhostS: this._lastBestLapGhostS,
      lastRaceGateCount: this._lastRaceGateCount,
      lastAutoSectorGateCount: this._lastAutoSectorGateCount || 0,
      fovScope: this.fovScope,
      fovStyle: this.fovStyle,
      lastFovRenderMode: this._lastFovRenderMode,
      lastOperatorLod: this._lastOperatorLod,
      lastBodyYawLagDeg: this._lastBodyYawLagDeg,
      lastCameraFovDeg: this._lastCameraFovDeg,
      shipShellMode: this.shipShellMode,
      lastShipCutawayMode: this._lastShipCutawayMode,
      lastSliceSegCount: this._lastSliceSegCount,
      trailScope: this.trailScope,
      ghostIntervalSec: this.ghostIntervalSec,
      lastGhostCount: this._lastGhostCount,
      lastGVisionState: this._lastGVisionState,
      lastEffectiveFovDeg: this._lastEffectiveFovDeg,
      lastShipModelKey: this._lastShipModelKey,
      lastShipInteriorShellDrawn: this._lastShipInteriorShellDrawn,
      lastShipInteriorShellModelKey: this._lastShipInteriorShellModelKey,
      lastShipInteriorShellEdgeCount: this._lastShipInteriorShellEdgeCount,
      lastSolidTriCount: this._lastSolidTriCount,
      lastOperatorTriCount: this._lastOperatorTriCount,
      lastRibbonTriCount: this._lastRibbonTriCount,
      lastDerivedMarkerCount: this._lastDerivedMarkerCount,
      lastVisibleEventMarkerCount: this._lastVisibleEventMarkerCount,
      lastVisibleDerivedMarkerCount: this._lastVisibleDerivedMarkerCount,
      lastVisibleCombatMarkerCount: this._lastVisibleCombatMarkerCount,
      lastSquadZoneCount: this._lastSquadZoneCount,
      lastFocusTargetCount: this._lastFocusTargetCount,
      lastExternalThreatCount: this._lastExternalThreatCount || 0,
      lastHeatmapCellCount: this._lastHeatmapCellCount || 0,
      lastKillZoneCount: this._lastKillZoneCount || 0,
      lastLzRingCount: this._lastLzRingCount || 0,
      lastMedevacCount: this._lastMedevacCount || 0,
      lastShieldRadiusM: this._lastShieldRadiusM || 0,
      lastSecShieldRadiusM: this._lastSecShieldRadiusM || 0,
      lastKillSplashCount: this._lastKillSplashCount || 0,
      showEventLabels: this.showEventLabels,
      showEnvironmentFx: this.showEnvironmentFx,
      fresnelEnabled: this._fresnelEnabled,
      lastFresnelTriCount: this._lastFresnelTriCount,
      lastHitTracerCount: this._lastHitTracerCount,
      lastTurretSocketCount: this._lastTurretSocketCount,
      lastShipLodTier: this._lastShipLodTier,
      sceneEnvKind: this._sceneEnvInfo ? this._sceneEnvInfo.kind : 'none',
      sceneEnvBody: this._sceneEnvInfo ? this._sceneEnvInfo.bodyName : null,
      lastEnvLineCount: this._envLineCount,
      trailStyle: this.trailStyle,
      activeLens: this.activeLens,
      lastTrackModelKeys: this._lastTrackModelKeys,
      lastWeaponArcCount: this._lastWeaponArcCount,
      cameraMode: this.cameraMode,
      lastActorMode: this._lastActorMode,
      lastSubMode: this._lastSubMode,
      lastFloorSource: this._lastFloorSource,
      trailWindowSec: this.trailWindowSec,
      shipScaleMode: this.shipScaleMode,
      lastShipScaleMeters: this._lastShipScaleMeters,
      lastRollDeg: this._lastRollDeg,
      lastShipSilhouetteDrawn: this._lastShipSilhouetteDrawn,
      lastShieldFaceCount: this._lastShieldFaceCount,
      lastCombatMarkerCount: this._lastCombatMarkerCount,
      lastActiveNoiseBubbleCount: this._lastActiveNoiseBubbleCount,
      lastActiveDecoyBurstCount: this._lastActiveDecoyBurstCount,
      renderedTrackCount: this._lastRenderedTrackCount,
      lastEngagementRangeM: this._lastEngagementRangeM,
      lastLabelCount: this._lastLabelCount,
      hoverIndex: this.hoverIndex,
      lastHoverGhostDrawn: this._lastHoverGhostDrawn,
      lastGizmoRendered: this._lastGizmoRendered,
      lastGizmoLabels: this._lastGizmoLabels.slice(),
      scaleBarMeters: this._lastScaleBarMeters,
      scaleBarCssPx: this._lastScaleBarCssPx,
      scaleBarLabel: this._lastScaleBarLabel,
      cameraDistance: this.camera.distance,
      perfGuard: {
        active: Boolean(this._perfGuard && this._perfGuard.active),
        reasons: (this._perfGuard && Array.isArray(this._perfGuard.reasons)) ? this._perfGuard.reasons.slice() : [],
        trailStride: (this._perfGuard && this._perfGuard.trailStride) ? this._perfGuard.trailStride : 1,
        lodShips: (this._perfGuard && this._perfGuard.lodShips) ? this._perfGuard.lodShips : 0,
        cappedLabels: (this._perfGuard && this._perfGuard.cappedLabels) ? this._perfGuard.cappedLabels : 0,
        staticDecimated: Boolean(this._perfGuard && this._perfGuard.staticDecimated),
        ribbonSkippedLargeZone: Boolean(this._perfGuard && this._perfGuard.ribbonSkippedLargeZone)
      }
    };
  };

  global.ScReplayRenderer3D = Renderer3D;
  global.ApsilReplayRenderer3D = Renderer3D;
})(window);
