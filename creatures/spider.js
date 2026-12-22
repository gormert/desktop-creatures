const {
  GENTLE_CUSTOM_WEB_BASE_RADIUS,
  clamp,
  randomBetween,
  lerp,
  heightSafe,
  normalizeAngle,
  lerpHue,
  hslToString,
  solveJoint,
  spawnWebBreakDebris
} = require('./utils.js');
const {
  WEB_STYLES,
  generateWebSegments,
  drawCornerWeb,
  drawCustomWeb
} = require('./spider_webs.js');
const CURSOR_MEMORY_MAX_AGE_SEC = 420; // 7 минут

const DEFAULT_TEMPERAMENT = {
  fearfulness: 0.45, // пугливость
  curiosity: 0.60, // любопытство
  caution: 0.55, // осторожность
  activity: 0.50, // активность
  patience: 0.65 // терпение
};

const _spiderLegPts = Array.from({ length: 8 }, () => ({
  hx: 0, hy: 0, cx: 0, cy: 0, jx: 0, jy: 0, bx: 0, by: 0, fx: 0, fy: 0
}));
const TWO_PI = Math.PI * 2;
const TIME_WRAP = TWO_PI * 10000;
const _spiderPtA = { x: 0, y: 0 };
const _spiderPtB = { x: 0, y: 0 };

const _paletteOut = {
  rate: 2.2,
  bodyH: 240, bodyS: 10, bodyL: 11,
  legH: 240, legS: 13, legL: 19,
  bootH: 235, bootS: 18, bootL: 42,
  hiH: 220, hiS: 20, hiL: 85, hiA: 0.18,
  eyeH: 240, eyeS: 18, eyeL: 95
};

function setPaletteOut(
  rate,
  bodyH, bodyS, bodyL,
  legH, legS, legL,
  bootH, bootS, bootL,
  hiH, hiS, hiL, hiA,
  eyeH, eyeS, eyeL
) {
  _paletteOut.rate = rate;
  _paletteOut.bodyH = bodyH;
  _paletteOut.bodyS = bodyS;
  _paletteOut.bodyL = bodyL;
  _paletteOut.legH = legH;
  _paletteOut.legS = legS;
  _paletteOut.legL = legL;
  _paletteOut.bootH = bootH;
  _paletteOut.bootS = bootS;
  _paletteOut.bootL = bootL;
  _paletteOut.hiH = hiH;
  _paletteOut.hiS = hiS;
  _paletteOut.hiL = hiL;
  _paletteOut.hiA = hiA;
  _paletteOut.eyeH = eyeH;
  _paletteOut.eyeS = eyeS;
  _paletteOut.eyeL = eyeL;
  return _paletteOut;
}

const _repelAccum = { pushX: 0, pushY: 0, maxOverlap: 0 };

function accumSpiderRepel(out, x, y, heading, ox, oy, minR, weight = 1) {
  const rdx = x - ox;
  const rdy = y - oy;
  const rDist = Math.hypot(rdx, rdy);
  const overlap = minR - rDist;
  if (overlap > 2) {
    const nx = rDist > 0.001 ? rdx / rDist : Math.cos(heading + Math.PI * 0.5);
    const ny = rDist > 0.001 ? rdy / rDist : Math.sin(heading + Math.PI * 0.5);
    const k = clamp((overlap - 2) / 24, 0, 1) * weight;
    out.pushX += nx * k;
    out.pushY += ny * k;
    if (overlap > out.maxOverlap) out.maxOverlap = overlap;
  }
}

class Spider {
  constructor(options = {}) {
    this.id = 'spider';
    this.margin = options.margin ?? 24;
    this.webMargin = options.webMargin ?? 75;
    this.hitRadius = options.hitRadius ?? 48;
    this.hunterClearanceRadius = options.hunterClearanceRadius ?? 68;
    this.stickClearanceRadius = options.stickClearanceRadius ?? 115;
    this.mantisClearanceRadius = options.mantisClearanceRadius ?? 92;
    this.activeStickInsects = [];
    this.activeMantis = null;

    this.temperament = { ...DEFAULT_TEMPERAMENT };
    if (options.temperament) {
      this.setTemperament(options.temperament);
    }

    this.scareEnterRadius = options.scareEnterRadius ?? this.computeScareEnterRadius();
    this.scareExitRadius = options.scareExitRadius ?? this.computeScareExitRadius();

    // Угловая паутина от (0, 0) с анимацией роста при появлении и разрушения при уходе
    const cornerRaysCount = 10;
    this.cornerWeb = {
      x: 0,
      y: 0,
      reach: 215,
      raysCount: cornerRaysCount,
      ringsCount: 5,
      progress: 0,
      rayMotion: Array.from({ length: cornerRaysCount }, (_, i) => ({
        phase: randomBetween(0, Math.PI * 2),
        freq: randomBetween(0.7, 1.35),
        amp: randomBetween(0.45, 1.0) + (i % 3) * 0.1
      }))
    };

    this.homeX = 58;
    this.homeY = 58;

    this.x = this.homeX;
    this.y = this.homeY;
    this.targetX = this.x;
    this.targetY = this.y;
    this.heading = Math.PI * 0.25;
    this.turnRateActual = 0;
    this.avoidDir = 0;

    // Состояния: включён | brush_cleanup / exiting | exitComplete
    this.isEnteringFromEdge = false;
    this.exitComplete = false;
    this.exitTargetX = null;
    this.exitTargetY = null;
    this.brushCleanupTimer = 0;
    this.brushPhase = 'approach';
    this.brushSweepTimer = 0;
    this.brushTarget = null;
    this.brushContext = null;

    // Параметры анимации совместных событий с Мисливцем
    this.eventBodyOffsetX = 0;
    this.eventBodyOffsetY = 0;
    this.eventFrontWaveAmount = 0;
    this.eventFrontWavePhase = 0;
    this.eventGestureType = null;
    this.eventGesturePhase = 0;

    // Длинные лапки и сбалансированный порог шага для плавных и живых переступаний
    this.legConfigs = [
      { side: -1, hipX: -3.1, hipY: 4.6, forwardPull: 36, spreadOut: 34, seg1: 35.5, seg2: 36.5, stepThreshold: 29.0, stepRate: 6.2, phase: 0.4, freq: 2.2 },
      { side: 1, hipX: 3.1, hipY: 4.6, forwardPull: 36, spreadOut: 34, seg1: 35.5, seg2: 36.5, stepThreshold: 31.0, stepRate: 5.8, phase: 2.3, freq: 1.9 },
      { side: -1, hipX: -3.4, hipY: 1.5, forwardPull: 19, spreadOut: 42, seg1: 34.5, seg2: 35.5, stepThreshold: 30.0, stepRate: 6.5, phase: 4.1, freq: 2.4 },
      { side: 1, hipX: 3.4, hipY: 1.5, forwardPull: 19, spreadOut: 42, seg1: 34.5, seg2: 35.5, stepThreshold: 28.0, stepRate: 6.8, phase: 1.2, freq: 2.1 },
      { side: -1, hipX: -3.2, hipY: -1.5, forwardPull: -1, spreadOut: 42, seg1: 34.0, seg2: 35.0, stepThreshold: 31.5, stepRate: 6.0, phase: 3.2, freq: 1.8 },
      { side: 1, hipX: 3.2, hipY: -1.5, forwardPull: -1, spreadOut: 42, seg1: 34.0, seg2: 35.0, stepThreshold: 29.5, stepRate: 6.3, phase: 5.0, freq: 2.3 },
      { side: -1, hipX: -2.7, hipY: -4.4, forwardPull: -27, spreadOut: 36, seg1: 36.5, seg2: 36.0, stepThreshold: 30.5, stepRate: 6.1, phase: 0.8, freq: 1.9 },
      { side: 1, hipX: 2.7, hipY: -4.4, forwardPull: -27, spreadOut: 36, seg1: 36.5, seg2: 36.0, stepThreshold: 32.0, stepRate: 5.7, phase: 2.7, freq: 2.0 }
    ];

    this.legs = this.legConfigs.map((cfg) => {
      const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, 0, 0);
      return {
        footX: ideal.x,
        footY: ideal.y,
        startX: ideal.x,
        startY: ideal.y,
        goalX: ideal.x,
        goalY: ideal.y,
        arcSide: randomBetween(-4.5, 4.5),
        stepping: false,
        stepProgress: 0,
        liftHeight: 0
      };
    });

    this.customWeb = {
      active: false,
      style: 'trapezoid_snare',
      centerX: 420,
      centerY: 220,
      baseRadius: GENTLE_CUSTOM_WEB_BASE_RADIUS,
      radius: GENTLE_CUSTOM_WEB_BASE_RADIUS,
      scale: 1,
      rotation: 0,
      progress: 0,
      segments: [],
      waypoints: [],
      waypointIndex: 0
    };

    this.lastWebStyle = null;
    this.wovenSpots = [];
    this.maxWovenSpots = 6;
    this.inspectingOldWeb = false;

    this.state = 'home';
    this.previousState = 'home';
    this.autonomyMode = 'rest';
    this.activeActionKey = 'rest';
    this.lastActionKey = null;
    this.homeStreak = 0;
    this.activeSpotIndex = -1;
    this.inspectWaypoints = [];
    this.inspectIndex = 0;
    this.roamWaypoints = [];
    this.roamIndex = 0;
    this.roamPauseTimer = 0;
    this.weaveAfterTravel = false;
    this.stateTimer = 1.6;

    // Реакция на моль в своей сети (без срыва стройки)
    this.mothCheckCooldown = 0;
    this.mothObserveTimer = 0;
    this.observedCustomMoth = null;
    this.imitateAcidTimer = 0;
    this.imitatePulsePhase = 0;
    this.mothImitateCooldown = 0;
    this.gratitudeCooldown = 0;
    this.gratitudeFirefly = null;
    this.freeTimeTimer = 0;
    this.freeTimeCooldown = randomBetween(4.0, 9.0);
    this.refusedFireflies = new Map();
    this.pausedWebDraft = null;
    this.resumePausedWebOnReturn = false;

    // Два режима коммуникации: false — серый хранитель-освободитель, true — красный хищник
    this.predatorMode = false;
    this.tangledTargetFirefly = null;
    this.releaseAnimTimer = 0;
    this.consumeAnimTimer = 0;
    this.consumeSpotRecorded = false;

    const t = this.temperament;
    this.preferences = {
      favoriteSpots: [],
      maxFavoriteSpots: 3,cursorMemory: [],
      maxCursorMemory: 7,
      preferredRestDuration: (1.5 + t.patience * 2.2) * (1.12 - t.activity * 0.35),
      travelAffinity: clamp(0.45 + t.curiosity * 0.45 + t.activity * 0.25 - t.caution * 0.18, 0.25, 0.95),
      habitWeights: {
        rest: 1.0,
        inspect_home_web: 1.0,
        prowl_home: 1.0,
        roam_explore: 1.0,
        weave: 1.0,
        long_idle: 1.0
      },
      activityRhythm: {
        phase: randomBetween(0, Math.PI * 2),
        speed: 0.045 + t.activity * 0.035
      }
    };

    this.frightSubstate = null;
    this.bracePivotX = this.x;
    this.bracePivotY = this.y;
    this.bracePhase = 0;
    this.braceHeading = this.heading;
    this.scareRecoverTimer = 0;
    this.calmReturnBlend = 0;
    this.stillCursorTimer = 0;
    this.probeReady = false;
    this.lastThreatX = null;
    this.lastThreatY = null;

    this.prevCursorX = null;
    this.prevCursorY = null;
    this.cursorVelX = 0;
    this.cursorVelY = 0;
    this.cursorSpeed = 0;
    this.stationaryCursorTimer = 0;
    this.stillCursorIgnoreTimer = 0;
    this.crystalTrapTimer = 0;
    this.crystalEscapeTimer = 0;
    this.crystalEscapeX = 0;
    this.crystalEscapeY = 0;
    this.curiousCooldown = 0;
    this.attentionCheckTimer = randomBetween(0.4, 0.6);
    this.attentionCentipede = null;

    this.isClicked = false;
    this.time = 0;
    this.lastWakeCascadeId = 0;
    this.wakeDelay = 0;

    // Реакция на запугивание от жука-оленя
    this.stagLookTimer = 0;
    this.stagThreatSource = null;
    this.stagReactCooldown = 0;

    this.colorState = {
      bodyH: 240,
      bodyS: 10,
      bodyL: 11,
      legH: 240,
      legS: 13,
      legL: 19,
      bootH: 240,
      bootS: 18,
      bootL: 42,
      hiH: 220,
      hiS: 20,
      hiL: 85,
      hiA: 0.18,
      eyeH: 240,
      eyeS: 18,
      eyeL: 95
    };
  }

  getCustomWebRadius() {
    return GENTLE_CUSTOM_WEB_BASE_RADIUS * (this.customWeb?.scale ?? 1);
  }

  clearCustomWebState() {
    if (!this.customWeb) return;
    if (this.customWeb.active && (this.customWeb.progress ?? 0) > 0.04) {
      spawnWebBreakDebris(this.customWeb);
    }
    this.customWeb.active = false;
    this.customWeb.progress = 0;
    this.customWeb.baseRadius = GENTLE_CUSTOM_WEB_BASE_RADIUS;
    this.customWeb.radius = GENTLE_CUSTOM_WEB_BASE_RADIUS;
    this.customWeb.segments = [];
    this.customWeb.waypoints = [];
    this.customWeb.waypointIndex = 0;
  }

  clearFireflyTaskState() {
    this.tangledTargetFirefly = null;
    this.releaseAnimTimer = 0;
    this.consumeAnimTimer = 0;
    this.consumeSpotRecorded = false;
  }

  clearSpiderEventAnim(dt = 0) {
    if (dt > 0) {
      const k = Math.min(1, dt * 8);
      this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, 0, k);
      this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, 0, k);
      this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0, k);
    } else {
      this.eventBodyOffsetX = 0;
      this.eventBodyOffsetY = 0;
      this.eventFrontWaveAmount = 0;
    }
    this.eventGestureType = null;
    this.eventGesturePhase = 0;
  }

  resetExitAndCleanupState() {
    this.exitComplete = false;
    this.isEnteringFromEdge = false;
    this.exitTargetX = null;
    this.exitTargetY = null;
    this.brushCleanupTimer = 0;
    this.brushPhase = 'approach';
    this.brushSweepTimer = 0;
    this.brushTarget = null;
    this.brushContext = null;
    this.mothObserveTimer = 0;
    this.observedCustomMoth = null;
    this.imitateAcidTimer = 0;
    this.clearFireflyTaskState();
    this.clearSpiderEventAnim(0);
  }

  cancelExitAndResume(boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    const safeH = heightSafe(h, this.margin);
    const maxW = Math.max(this.margin + 10, w - this.margin);

    this.resetExitAndCleanupState();

    const prevX = this.x;
    const prevY = this.y;
    this.x = clamp(this.x, this.margin, maxW);
    this.y = clamp(this.y, this.margin, safeH);
    if (Math.hypot(this.x - prevX, this.y - prevY) > 4) {
      this.snapLegsToCurrentPose();
    }

    const distHome = Math.hypot(this.x - this.homeX, this.y - this.homeY);
    if (distHome < 120) {
      this.enterState('home', w, h, { mode: 'rest' });
    } else {
      this.enterState('explore', w, h, { mode: 'roam_explore' });
    }
  }

  releaseGentleSpiderCreatures(moths = null, fireflies = null) {
    if (Array.isArray(moths)) {
      for (const m of moths) {
        if (!m || m.state === 'cocooned' || m.state === 'eliminated') continue;
        const inCustom = m.tangledInWeb === this.customWeb;
        const inCreated = Array.isArray(this.createdWebs) && this.createdWebs.includes(m.tangledInWeb);
        if (inCustom || inCreated) {
          if (typeof m.clearEntanglement === 'function') {
            m.clearEntanglement();
          } else {
            m.tangledInWeb = null;
            m.tangleTimer = 0;
            m.tangleAnchorX = null;
            m.tangleAnchorY = null;
          }
          if (m.state === 'targeted') {
            m.state = 'flutter';
          }
        }
      }
    }

    if (Array.isArray(fireflies)) {
      for (const f of fireflies) {
        if (!f || f.isHidden || f.isConsumed || !f.isTangled) continue;
        if (f.tangledWebType === 'spider') {
          if (typeof f.releaseFromWeb === 'function') {
            f.releaseFromWeb();
          } else {
            f.isTangled = false;
            f.tangledAge = 0;
            f.tangledWebType = null;
            f.tangledWebRef = null;
            f.tangleAnchorX = null;
            f.tangleAnchorY = null;
          }
        }
      }
    }

    this.observedCustomMoth = null;
    this.mothObserveTimer = 0;
    this.clearFireflyTaskState();
  }

  snapLegsToCurrentPose() {
    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const ideal = this.computeIdealFoot(this.legConfigs[i], this.x, this.y, this.heading, 0, 0, _spiderPtA);
      this.legs[i].footX = ideal.x;
      this.legs[i].footY = ideal.y;
      this.legs[i].startX = ideal.x;
      this.legs[i].startY = ideal.y;
      this.legs[i].goalX = ideal.x;
      this.legs[i].goalY = ideal.y;
      this.legs[i].stepping = false;
      this.legs[i].stepProgress = 0;
      this.legs[i].liftHeight = 0;
    }
  }

  enterFromEdge(boundsWidth = 1280, boundsHeight = 720, corner = 'top-left', context = {}) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    this.releaseGentleSpiderCreatures(context?.moths || null, context?.fireflies || null);
    this.resetExitAndCleanupState();
    this.isEnteringFromEdge = true;
    this.mothCheckCooldown = 0;
    if (this.cornerWeb) {
      this.cornerWeb.progress = Math.max(0.04, this.cornerWeb.progress ?? 0.04);
    }
    this.state = 'home';
    this.previousState = 'home';
    this.autonomyMode = 'rest';
    this.activeActionKey = 'rest';

    if (corner === 'top-right') {
      this.x = w + 18;
      this.y = -18;
      this.targetX = clamp(w - this.homeX, this.margin, w - this.margin);
      this.targetY = clamp(this.homeY, this.margin, h - this.margin);
    } else if (corner === 'bottom-left') {
      this.x = -18;
      this.y = h + 18;
      this.targetX = clamp(this.homeX, this.margin, w - this.margin);
      this.targetY = clamp(h - this.homeY, this.margin, h - this.margin);
    } else if (corner === 'bottom-right') {
      this.x = w + 18;
      this.y = h + 18;
      this.targetX = clamp(w - this.homeX, this.margin, w - this.margin);
      this.targetY = clamp(h - this.homeY, this.margin, h - this.margin);
    } else {
      this.x = -18;
      this.y = -18;
      this.targetX = this.homeX;
      this.targetY = this.homeY;
    }

    this.heading = Math.atan2(this.targetY - this.y, this.targetX - this.x);
    this.snapLegsToCurrentPose();
  }

  beginExitToEdge(boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    this.resetExitAndCleanupState();
    this.state = 'exiting';

    const candidates = [
      { x: -34, y: -34 },
      { x: -34, y: clamp(this.y, 20, h - 20) },
      { x: clamp(this.x, 20, w - 20), y: -34 },
      { x: w + 34, y: clamp(this.y, 20, h - 20) },
      { x: clamp(this.x, 20, w - 20), y: h + 34 }
    ];

    let best = candidates[0];
    let bestDist = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(c.x - this.x, c.y - this.y);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }

    this.exitTargetX = best.x;
    this.exitTargetY = best.y;
    this.heading = Math.atan2(this.exitTargetY - this.y, this.exitTargetX - this.x);
  }

  updateCornerWebLifecycle(dt) {
    if (!this.cornerWeb) return;
    if (this.state === 'brush_cleanup' || this.state === 'exiting') {
      this.cornerWeb.progress = Math.max(0, (this.cornerWeb.progress ?? 1) - dt * 1.15);
    } else if (!this.exitComplete) {
      const growRate = this.isEnteringFromEdge ? 0.65 : 0.95;
      this.cornerWeb.progress = Math.min(1, (this.cornerWeb.progress ?? 0) + dt * growRate);
    }
  }

  updateSpiderEventBehavior(dt, boundsWidth, boundsHeight, spiderEvent, acidSpider) {
    if (!spiderEvent || spiderEvent.phase === 'idle' || this.predatorMode || this.isEnteringFromEdge) {
      this.clearSpiderEventAnim(dt);
      return false;
    }

    const partnerX = acidSpider ? acidSpider.x : spiderEvent.centerX;
    const partnerY = acidSpider ? acidSpider.y : spiderEvent.centerY;
    const facePartner = () => {
      const ang = Math.atan2(partnerY - this.y, partnerX - this.x);
      this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 6.5));
    };

    if (spiderEvent.type === 'dialogue') {
      facePartner();
      this.time += dt * 1.15;

      const isSpeaking = spiderEvent.speaker === 'gentle';
      if (isSpeaking && spiderEvent.activeGesture) {
        this.eventGestureType = spiderEvent.activeGesture;
        this.eventGesturePhase = clamp(spiderEvent.gestureProgress ?? 0, 0, 1);
        const s = Math.sin(this.eventGesturePhase * Math.PI);
        if (this.eventGestureType === 'sway') {
          const sway = Math.sin(this.eventGesturePhase * Math.PI * 2) * 7.5;
          const perpX = -Math.sin(this.heading);
          const perpY = Math.cos(this.heading);
          this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, perpX * sway, Math.min(1, dt * 10));
          this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, perpY * sway, Math.min(1, dt * 10));
          this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.25 * s, Math.min(1, dt * 10));
        } else if (this.eventGestureType === 'bow') {
          const fwd = Math.sin(this.eventGesturePhase * Math.PI) * 7.5;
          this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, Math.cos(this.heading) * fwd, Math.min(1, dt * 10));
          this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, Math.sin(this.heading) * fwd, Math.min(1, dt * 10));
          this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.35 * s, Math.min(1, dt * 10));
        } else {
          this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, 0, Math.min(1, dt * 8));
          this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, 0, Math.min(1, dt * 8));
          this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.9 * s, Math.min(1, dt * 12));
        }
        this.eventFrontWavePhase = this.eventGesturePhase * Math.PI * 4;
      } else {
        this.clearSpiderEventAnim(dt);
      }
      return true;
    }

    if (spiderEvent.type === 'shared_thread') {
      this.time += dt * 1.25;
      if (spiderEvent.phase === 'approach') {
        this.clearSpiderEventAnim(dt);
        this.moveToward(spiderEvent.gentlePos.x, spiderEvent.gentlePos.y, 76, dt, boundsWidth, boundsHeight, 6.8, false, acidSpider);
        return true;
      }
      if (spiderEvent.phase === 'greet') {
        facePartner();
        this.eventGestureType = 'wave_both';
        this.eventFrontWavePhase += dt * 7.5;
        this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.8, Math.min(1, dt * 8));
        this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, 0, Math.min(1, dt * 8));
        this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, 0, Math.min(1, dt * 8));
        return true;
      }
      if (spiderEvent.phase === 'weaving') {
        this.clearSpiderEventAnim(dt);
        this.moveToward(spiderEvent.gentleAnchor.x, spiderEvent.gentleAnchor.y, 58, dt, boundsWidth, boundsHeight, 6.5, false, acidSpider);
        return true;
      }
      if (spiderEvent.phase === 'hold') {
        const targetPt = spiderEvent.gentleThreadTarget || spiderEvent.gentleAnchor;
        const dist = this.moveToward(targetPt.x, targetPt.y, 38, dt, boundsWidth, boundsHeight, 6.0, false, acidSpider);
        if (dist <= 6) {
          facePartner();
        }
        const isSpeaking = spiderEvent.speaker === 'gentle' && spiderEvent.activeGesture;
        if (isSpeaking) {
          this.eventGestureType = spiderEvent.activeGesture;
          this.eventGesturePhase = clamp(spiderEvent.gestureProgress ?? 0, 0, 1);
          const s = Math.sin(this.eventGesturePhase * Math.PI);
          this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.8 * s, Math.min(1, dt * 10));
          this.eventFrontWavePhase = this.eventGesturePhase * Math.PI * 4;
        } else {
          this.clearSpiderEventAnim(dt);
        }
        return true;
      }
    }

    if (spiderEvent.type === 'dance') {
      this.time += dt * 1.35;
      if (spiderEvent.phase === 'approach') {
        this.clearSpiderEventAnim(dt);
        this.moveToward(spiderEvent.gentlePos.x, spiderEvent.gentlePos.y, 74, dt, boundsWidth, boundsHeight, 7.0, false, null);
        return true;
      }
      if (spiderEvent.phase === 'inspect') {
        facePartner();
        const inspectSway = Math.sin(spiderEvent.elapsed * 2.4) * 3.5;
        const perpX = -Math.sin(this.heading);
        const perpY = Math.cos(this.heading);
        this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, perpX * inspectSway, Math.min(1, dt * 6));
        this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, perpY * inspectSway, Math.min(1, dt * 6));
        this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.2, Math.min(1, dt * 6));
        this.eventGestureType = 'wave_both';
        this.eventFrontWavePhase += dt * 4.0;
        return true;
      }
      if (spiderEvent.phase === 'async_dance' || spiderEvent.phase === 'sync_dance') {
        facePartner();
        const isSync = spiderEvent.phase === 'sync_dance';
        const syncBlend = isSync ? clamp(spiderEvent.syncBlend ?? 1, 0, 1) : 0;
        const asyncPhase = spiderEvent.elapsed * 3.35 + 1.35;
        const syncPhase = spiderEvent.syncPhase ?? (spiderEvent.elapsed * 3.8);
        const rollPhase = lerp(asyncPhase, syncPhase, syncBlend);

        // Перекат тельца (смещение центра тяжести при стоящих на месте лапках)
        const lateralRoll = Math.sin(rollPhase) * (isSync ? 9.5 : 7.5);
        const forwardBob = Math.cos(rollPhase * 2) * (isSync ? 3.2 : 2.2);
        const perpX = -Math.sin(this.heading);
        const perpY = Math.cos(this.heading);
        const targetOffX = perpX * lateralRoll + Math.cos(this.heading) * forwardBob;
        const targetOffY = perpY * lateralRoll + Math.sin(this.heading) * forwardBob;

        this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, targetOffX, Math.min(1, dt * 10));
        this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, targetOffY, Math.min(1, dt * 10));
        this.eventGestureType = 'dance_wave';
        this.eventFrontWavePhase = lerp(asyncPhase * 1.45, syncPhase * 1.5, syncBlend);
        this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, isSync ? 1.0 : 0.78, Math.min(1, dt * 8));
        return true;
      }
    }

    this.clearSpiderEventAnim(dt);
    return false;
  }

  findMothInCustomWeb(moths) {
    if (!Array.isArray(moths) || !this.customWeb || !this.customWeb.active || this.customWeb.progress <= 0.25) {
      return null;
    }
    for (const m of moths) {
      if (!m || m.state === 'cocooned' || m.state === 'eliminated') continue;
      if (m.tangledInWeb === this.customWeb) {
        return m;
      }
    }
    return null;
  }

  updateCustomWebMothAttention(dt, boundsWidth, boundsHeight, context = {}) {
    if (this.mothCheckCooldown > 0) {
      this.mothCheckCooldown = Math.max(0, this.mothCheckCooldown - dt);
    }
    if (this.mothImitateCooldown > 0) {
      this.mothImitateCooldown = Math.max(0, this.mothImitateCooldown - dt);
    }

    // Если сейчас идёт анимация имитации Мисливця
    if (this.imitateAcidTimer > 0) {
      this.imitateAcidTimer = Math.max(0, this.imitateAcidTimer - dt);
      this.imitatePulsePhase += dt * 4.5;

      if (this.observedCustomMoth && !this.observedCustomMoth.exitComplete) {
        const ang = Math.atan2(this.observedCustomMoth.y - this.y, this.observedCustomMoth.x - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 10));
      }

      if (this.imitateAcidTimer <= 0) {
        const moth = this.observedCustomMoth;
        if (moth) {
          if (typeof moth.clearEntanglement === 'function') {
            moth.clearEntanglement();
          } else {
            moth.tangledInWeb = null;
          }
          if (typeof moth.fleeFromPoint === 'function') {
            moth.fleeFromPoint(this.x, this.y);
          }
        }
        this.observedCustomMoth = null;
        this.mothObserveTimer = 0;
        this.mothImitateCooldown = 7.0;
      }
      return true;
    }

    if (
      this.predatorMode ||
      this.isEnteringFromEdge ||
      this.state === 'scared' ||
      this.state === 'exiting' ||
      this.state === 'brush_cleanup' ||
      this.mothImitateCooldown > 0
    ) {
      this.mothObserveTimer = 0;
      this.observedCustomMoth = null;
      return false;
    }

    const trappedMoth = this.findMothInCustomWeb(context.moths);
    if (!trappedMoth) {
      this.mothObserveTimer = 0;
      this.observedCustomMoth = null;
      return false;
    }

    const t = this.temperament;
    const hunterActive = Boolean(context.acidSpider && !context.acidSpider.exitComplete && context.acidSpider.state !== 'exiting');

    // Когда Мисливця нет на экране — подходим к моли и можем имитировать кислотного
    if (!hunterActive) {
      this.observedCustomMoth = trappedMoth;
      const dist = this.moveToward(
        trappedMoth.x,
        trappedMoth.y,
        74 + t.activity * 24,
        dt,
        boundsWidth,
        boundsHeight,
        7.5,
        false,
        null
      );

      if (dist <= 38) {
        const imitateChance = clamp(0.28 + t.activity * 0.55, 0.25, 0.85);
        if (Math.random() < imitateChance) {
          this.imitateAcidTimer = randomBetween(2.2, 3.0);
          this.imitatePulsePhase = 0;
        } else {
          if (typeof trappedMoth.clearEntanglement === 'function') {
            trappedMoth.clearEntanglement();
          }
          this.observedCustomMoth = null;
        this.mothImitateCooldown = 6.0;
      }
    }
    return true;
  }

    this.mothObserveTimer = 0;
    this.observedCustomMoth = null;
    return false;
  }

  releaseTangledCreaturesFromWeb(moths = null, fireflies = null, webRef = null) {
    if (Array.isArray(moths)) {
      for (const m of moths) {
        if (!m || m.state === 'cocooned' || m.state === 'eliminated' || !m.tangledInWeb) continue;
        if (webRef && m.tangledInWeb !== webRef) continue;
        if (typeof m.clearEntanglement === 'function') {
          m.clearEntanglement();
        } else {
          m.tangledInWeb = null;
          m.tangleTimer = 0;
          m.tangleAnchorX = null;
          m.tangleAnchorY = null;
        }
        if (m.state === 'targeted') {
          m.state = 'flutter';
        }
      }
    }

    if (Array.isArray(fireflies)) {
      for (const f of fireflies) {
        if (!f || f.isHidden || f.isConsumed || !f.isTangled) continue;
        if (f.tangledWebType && f.tangledWebType !== 'spider') continue;
        if (webRef && f.tangledWebRef && f.tangledWebRef !== webRef) continue;
        if (f === this.tangledTargetFirefly && (this.releaseAnimTimer > 0 || this.consumeAnimTimer > 0)) continue;
        if (typeof f.releaseFromWeb === 'function') {
          f.releaseFromWeb();
        }
      }
    }
  }

  beginBrushCleanupAndExit(boundsWidth = 1280, boundsHeight = 720, context = {}) {
    const hasCustomWeb = Boolean(this.customWeb && this.customWeb.active && this.customWeb.progress > 0);
    const hasWovenSpots = Array.isArray(this.wovenSpots) && this.wovenSpots.length > 0;

    if (!hasCustomWeb && !hasWovenSpots) {
      this.releaseTangledCreaturesFromWeb(context.moths || null, context.fireflies || null);
      this.wovenSpots = [];
      this.beginExitToEdge(boundsWidth, boundsHeight);
      return;
    }

    this.resetExitAndCleanupState();
    this.inspectingOldWeb = false;
    this.weaveAfterTravel = false;
    this.brushContext = context;
    this.brushCleanupTimer = 5.0;
    this.brushPhase = 'approach';
    this.brushSweepTimer = 0;
    this.brushTarget = null;
    this.state = 'brush_cleanup';
  }

  pickNextBrushTarget() {
    if (this.customWeb && this.customWeb.active && this.customWeb.progress > 0) {
      return {
        kind: 'custom_web',
        x: this.customWeb.centerX,
        y: this.customWeb.centerY
      };
    }

    if (Array.isArray(this.wovenSpots) && this.wovenSpots.length > 0) {
      let bestSpot = null;
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < this.wovenSpots.length; i += 1) {
        const s = this.wovenSpots[i];
        if (!s) continue;
        const d = Math.hypot(s.x - this.x, s.y - this.y);
        if (d < bestDist) {
          bestDist = d;
          bestSpot = s;
          bestIdx = i;
        }
      }
      if (bestSpot) {
        return {
          kind: 'woven_spot',
          index: bestIdx,
          x: bestSpot.x,
          y: bestSpot.y
        };
      }
    }

    return null;
  }

  finishBrushTarget(target) {
    if (!target) return;
    const moths = this.brushContext?.moths || null;
    const fireflies = this.brushContext?.fireflies || null;

    if (target.kind === 'custom_web') {
      const oldRef = this.customWeb;
      this.clearCustomWebState();
      this.releaseTangledCreaturesFromWeb(moths, fireflies, oldRef);
    } else if (target.kind === 'woven_spot') {
      if (typeof target.index === 'number' && target.index >= 0 && target.index < this.wovenSpots.length) {
        this.wovenSpots.splice(target.index, 1);
      } else {
        this.wovenSpots.shift();
      }
      this.releaseTangledCreaturesFromWeb(moths, fireflies);
    }
  }

  updateBrushCleanup(dt, boundsWidth, boundsHeight) {
    this.brushCleanupTimer = Math.max(0, this.brushCleanupTimer - dt);

    const hasCustomWeb = Boolean(this.customWeb && this.customWeb.active && this.customWeb.progress > 0);
    const hasWovenSpots = Array.isArray(this.wovenSpots) && this.wovenSpots.length > 0;

    if ((!hasCustomWeb && !hasWovenSpots) || this.brushCleanupTimer <= 0) {
      const oldRef = this.customWeb;
      this.clearCustomWebState();
      this.wovenSpots = [];
      this.releaseTangledCreaturesFromWeb(this.brushContext?.moths || null, this.brushContext?.fireflies || null, oldRef);
      this.beginExitToEdge(boundsWidth, boundsHeight);
      return false;
    }

    if (!this.brushTarget) {
      this.brushTarget = this.pickNextBrushTarget();
      this.brushPhase = 'approach';
      this.brushSweepTimer = 0;
    }

    if (!this.brushTarget) {
      this.beginExitToEdge(boundsWidth, boundsHeight);
      return false;
    }

    if (this.brushTarget.kind === 'custom_web') {
      if (!this.customWeb.active || this.customWeb.progress <= 0) {
        this.brushTarget = null;
        this.brushPhase = 'approach';
        return true;
      }
      this.brushTarget.x = this.customWeb.centerX;
      this.brushTarget.y = this.customWeb.centerY;
    } else if (this.brushTarget.kind === 'woven_spot') {
      if (typeof this.brushTarget.index !== 'number' || !this.wovenSpots[this.brushTarget.index]) {
        this.brushTarget = null;
        this.brushPhase = 'approach';
        return true;
      }
      this.brushTarget.x = this.wovenSpots[this.brushTarget.index].x;
      this.brushTarget.y = this.wovenSpots[this.brushTarget.index].y;
    }

    if (this.brushPhase === 'approach') {
      const dist = this.moveToward(
        this.brushTarget.x,
        this.brushTarget.y,
        118,
        dt,
        boundsWidth,
        boundsHeight,
        9.0,
        false,
        null
      );
      if (dist <= 30) {
        this.brushPhase = 'sweep';
        this.brushSweepTimer = 0.65;
      }
      return true;
    }

    this.brushSweepTimer = Math.max(0, this.brushSweepTimer - dt);
    const sweepOsc = Math.sin(this.time * 15);
    const desired = Math.atan2(this.brushTarget.y - this.y, this.brushTarget.x - this.x) + sweepOsc * 0.32;
    this.heading = normalizeAngle(this.heading + normalizeAngle(desired - this.heading) * Math.min(1, dt * 11));

    if (this.brushTarget.kind === 'custom_web' && this.customWeb.active) {
      this.customWeb.progress = Math.max(0, this.customWeb.progress - dt * 1.85);
    }

    if (this.brushSweepTimer <= 0) {
      this.finishBrushTarget(this.brushTarget);
      this.brushTarget = null;
      this.brushPhase = 'approach';
    }

    return true;
  }

  computeScareEnterRadius() {
    const t = this.temperament;
    return 62 + t.fearfulness * 68;
  }

  computeScareExitRadius() {
    const t = this.temperament;
    return this.scareEnterRadius + 28 + t.caution * 34;
  }

  setTemperament(patch = {}) {
    for (const key of Object.keys(DEFAULT_TEMPERAMENT)) {
      if (typeof patch[key] === 'number' && !Number.isNaN(patch[key])) {
        this.temperament[key] = clamp(patch[key], 0, 1);
      }
    }
    this.scareEnterRadius = this.computeScareEnterRadius();
    this.scareExitRadius = this.computeScareExitRadius();
    if (this.preferences) {
      const t = this.temperament;
      this.preferences.preferredRestDuration = (1.5 + t.patience * 2.2) * (1.12 - t.activity * 0.35);
      this.preferences.travelAffinity = clamp(0.45 + t.curiosity * 0.45 + t.activity * 0.25 - t.caution * 0.18, 0.25, 0.95);
      this.preferences.activityRhythm.speed = 0.045 + t.activity * 0.035;
    }
  }

  getRhythmFactor() {
    return Math.sin(this.preferences.activityRhythm.phase);
  }rememberCursorDanger(px, py, boundsWidth, boundsHeight) {
    if (typeof px !== 'number' || typeof py !== 'number' || px < -5000 || py < -5000) return;
    const safeH = heightSafe(boundsHeight, this.margin);
    const maxW = Math.max(this.margin + 10, boundsWidth - this.margin);
    const dx = clamp(px, this.margin, maxW);
    const dy = clamp(py, this.margin, safeH);

    const mem = this.preferences.cursorMemory;
    for (const item of mem) {
      if (Math.hypot(dx - item.x, dy - item.y) < 110) {
        item.x = lerp(item.x, dx, 0.35);
        item.y = lerp(item.y, dy, 0.35);
        item.weight = clamp(item.weight + 0.4, 0.5, 2.0);
        item.age = 0;
        return;
      }
    }

    if (mem.length >= this.preferences.maxCursorMemory) {
      let oldestIdx = 0;
      for (let i = 1; i < mem.length; i += 1) {
        if (mem[i].age > mem[oldestIdx].age) {
          oldestIdx = i;
        }
      }
      mem.splice(oldestIdx, 1);
    }

    mem.push({ x: dx, y: dy, weight: 1.0, age: 0 });
  }

  updateCursorMemory(dt) {
    const mem = this.preferences.cursorMemory;
    for (let i = mem.length - 1; i >= 0; i -= 1) {
      mem[i].age += dt;
      if (mem[i].age >= CURSOR_MEMORY_MAX_AGE_SEC) {
        mem.splice(i, 1);
      }
    }
  }

  isNearCursorMemory(x, y, baseRadius = 145) {
    const mem = this.preferences.cursorMemory;
    for (const item of mem) {
      const fade = clamp(1 - item.age / CURSOR_MEMORY_MAX_AGE_SEC, 0.25, 1);
      const r = baseRadius * (0.75 + 0.25 * item.weight) * fade;
      if (Math.hypot(x - item.x, y - item.y) < r) {
        return true;
      }
    }
    return false;
  }

  isInsideAnyWeb(context = {}) {
    const cw = this.cornerWeb;
    if (cw && (cw.progress ?? 1) > 0.15) {
      const dCorner = Math.hypot(this.x - (cw.x ?? 0), this.y - (cw.y ?? 0));
      if (dCorner <= (cw.reach ?? 215) + 12) {
        return true;
      }
    }

    if (this.customWeb && this.customWeb.active && this.customWeb.progress > 0.1) {
      const customR = this.getCustomWebRadius() + 14;
      if (Math.hypot(this.x - this.customWeb.centerX, this.y - this.customWeb.centerY) <= customR) {
        return true;
      }
    }

    const hunter = context.acidSpider || null;
    if (hunter && !hunter.exitComplete && Array.isArray(hunter.webs)) {
      for (const w of hunter.webs) {
        if (!w || w.progress <= 0.1) continue;
        if (Math.hypot(this.x - w.centerX, this.y - w.centerY) <= (w.radius ?? 98) + 10) {
          return true;
        }
      }
    }

    return false;
  }

  keepClearOfAcidSpider(acidSpider, boundsWidth, boundsHeight, minX, maxX, minY, maxY) {
    if (!acidSpider || acidSpider.exitComplete || typeof acidSpider.x !== 'number' || typeof acidSpider.y !== 'number') return;
    const minDist = this.hunterClearanceRadius;
    const dx = this.x - acidSpider.x;
    const dy = this.y - acidSpider.y;
    const dist = Math.hypot(dx, dy);

    if (dist < minDist) {
      const nx = dist > 0.001 ? dx / dist : Math.cos(this.heading + Math.PI * 0.5);
      const ny = dist > 0.001 ? dy / dist : Math.sin(this.heading + Math.PI * 0.5);
      const push = (minDist - dist) * 0.65;
      this.x = clamp(this.x + nx * push, minX, maxX);
      this.y = clamp(this.y + ny * push, minY, maxY);
    }
  }

  getFireflyRescueScore(firefly, context = {}) {
    if (!firefly) return 0;
    if (this.predatorMode) return 1.0;

    const t = this.temperament;
    const webType = firefly.tangledWebType;
    const isOwnWeb = webType === 'spider' && firefly.tangledWebRef === this.customWeb;
    const isHunterWeb = webType === 'hunter';

    // Средний шанс в своей сети, очень низкий — в чужой сети Мисливця
    let score = 0.44;
    if (isHunterWeb) {
      score = 0.14;
    } else if (isOwnWeb) {
      score = 0.50;
    } else if (webType === 'spider') {
      score = 0.46;
    }

    score += (t.activity - 0.5) * 0.18;
    score += (t.curiosity - 0.5) * 0.14;
    score -= (t.caution - 0.5) * 0.16;
    score -= (t.patience - 0.5) * 0.10;

    const inFreeTime = this.freeTimeTimer > 0 || this.autonomyMode === 'free_time';
    const inLongIdle = this.state === 'home' && this.autonomyMode === 'long_idle';
    if (inFreeTime) {
      score -= isOwnWeb ? 0.14 : 0.22;
    } else if (inLongIdle) {
      score -= isOwnWeb ? 0.08 : 0.14;
    }

    const hunter = context.acidSpider || null;
    if (
      isHunterWeb &&
      hunter &&
      !hunter.exitComplete &&
      hunter.state !== 'exiting' &&
      typeof hunter.x === 'number' &&
      typeof hunter.y === 'number'
    ) {
      const distToHunter = Math.hypot(firefly.x - hunter.x, firefly.y - hunter.y);
      if (distToHunter < 190) {
        score *= 0.55;
      }
    }

    if (isOwnWeb) {
      return clamp(score, 0.25, 0.65);
    }
    return clamp(score, 0.05, 0.85);
  }

  findPredatorFireflyTarget(fireflies) {
    if (!Array.isArray(fireflies) || fireflies.length === 0) return null;

    let best = null;
    let bestScore = Infinity;

    for (const f of fireflies) {
      if (!f || f.isHidden || f.isConsumed || f.isExiting || !f.isTangled) continue;
      if (typeof f.x !== 'number' || typeof f.y !== 'number') continue;

      const dist = Math.hypot(f.x - this.x, f.y - this.y);
      const isOwnWeb = f.tangledWebType === 'spider' && f.tangledWebRef === this.customWeb;
      const effectiveDist = isOwnWeb ? dist * 0.72 : dist;
      if (effectiveDist < bestScore) {
        bestScore = effectiveDist;
        best = f;
      }
    }

    return best;
  }

  findTangledFirefly(fireflies, context = {}) {
    if (!Array.isArray(fireflies) || fireflies.length === 0) return null;

    let bestCandidate = null;
    let bestWeightedDist = Infinity;

    for (const f of fireflies) {
      if (!f || f.isHidden || f.isConsumed || !f.isTangled) continue;
      if (typeof f.x !== 'number' || typeof f.y !== 'number') continue;

      if (this.refusedFireflies.has(f)) continue;

      const dist = Math.hypot(f.x - this.x, f.y - this.y);
      const webType = f.tangledWebType;
      const isOwnWeb = webType === 'spider' && f.tangledWebRef === this.customWeb;
      const isHunterWeb = webType === 'hunter';

      let priorityMul = 1.0;
      if (isOwnWeb) {
        priorityMul = 0.62;
      } else if (isHunterWeb) {
        priorityMul = 2.4;
      }

      const weightedDist = dist * priorityMul;
      if (weightedDist < bestWeightedDist) {
        bestWeightedDist = weightedDist;
        bestCandidate = f;
      }
    }

    if (!bestCandidate) return null;

    const rescueChance = this.getFireflyRescueScore(bestCandidate, context);
    if (Math.random() > rescueChance) {
      this.refusedFireflies.set(bestCandidate, randomBetween(4.5, 7.0));
      return null;
    }

    return bestCandidate;
  }

  findNearestFirefly(fireflies, maxRange) {
    if (!Array.isArray(fireflies) || fireflies.length === 0) return null;
    let best = null;
    let bestDist = maxRange;
    for (const f of fireflies) {
      if (!f || f.isHidden || f.isConsumed || typeof f.x !== 'number' || typeof f.y !== 'number') continue;
      const d = Math.hypot(f.x - this.x, f.y - this.y);
      if (d <= bestDist) {
        bestDist = d;
        best = { firefly: f, dist: d };
      }
    }
    return best;
  }

  updateFireflyCommunication(dt, boundsWidth, boundsHeight, context = {}) {
    const t = this.temperament;
    const fireflies = context.fireflies;
    if (!Array.isArray(fireflies) || fireflies.length === 0) {
      this.clearFireflyTaskState();
      return false;
    }

    if (this.consumeAnimTimer > 0) {
      this.consumeAnimTimer = Math.max(0, this.consumeAnimTimer - dt);
      if (this.tangledTargetFirefly && !this.tangledTargetFirefly.isHidden) {
        const ang = Math.atan2(this.tangledTargetFirefly.y - this.y, this.tangledTargetFirefly.x - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 6.5));
      }
      if (this.consumeAnimTimer <= 0) {
        if (!this.consumeSpotRecorded) {
          this.consumeSpotRecorded = true;
          this.rememberFavoriteSpot(this.x, this.y, boundsWidth, boundsHeight, 0.9);
        }
        this.tangledTargetFirefly = null;
        this.consumeSpotRecorded = false;
      }
      return true;
    }

    if (this.releaseAnimTimer > 0) {
      this.releaseAnimTimer = Math.max(0, this.releaseAnimTimer - dt);
      if (this.releaseAnimTimer <= 0 && this.tangledTargetFirefly) {
        const freed = this.tangledTargetFirefly;
        if (freed.isTangled && !freed.isHidden && !freed.isConsumed) {
          freed.releaseFromWeb();
          if (this.gratitudeCooldown <= 0 && typeof freed.startGratitudeOrbit === 'function') {
            freed.startGratitudeOrbit(this);
            this.gratitudeFirefly = freed;
            this.gratitudeCooldown = randomBetween(180, 300);
          }
        }
        this.tangledTargetFirefly = null;
      }
      return true;
    }

    if (this.isEnteringFromEdge || this.state === 'scared' || this.state === 'exiting' || this.state === 'brush_cleanup') {
      this.clearFireflyTaskState();
      return false;
    }

    if (this.predatorMode) {
      const currentTarget = this.tangledTargetFirefly;
      const canKeepTarget =
        currentTarget &&
        currentTarget.isTangled &&
        !currentTarget.isHidden &&
        !currentTarget.isConsumed &&
        !currentTarget.isExiting;

      const prey = canKeepTarget ? currentTarget : this.findPredatorFireflyTarget(fireflies);

      if (prey) {
        this.tangledTargetFirefly = prey;
        const chaseSpeed = 132 + t.activity * 48;
        const dist = this.moveToward(
          prey.x,
          prey.y,
          chaseSpeed,
          dt,
          boundsWidth,
          boundsHeight,
          9.5,
          false,
          context.acidSpider || null
        );

        if (dist <= 24) {
          const fadeSec = typeof prey.consumeFadeDuration === 'number' ? prey.consumeFadeDuration : 1.15;
          prey.beginConsumeFade(boundsWidth, boundsHeight);
          this.consumeAnimTimer = fadeSec;
          this.consumeSpotRecorded = false;
        }
        return true;
      }

      this.tangledTargetFirefly = null;
      return false;
    }

    const activeRescueTarget = this.tangledTargetFirefly;
    const canKeepRescue =
      activeRescueTarget &&
      activeRescueTarget.isTangled &&
      !activeRescueTarget.isHidden &&
      !activeRescueTarget.isConsumed;

    const tangled = canKeepRescue ? activeRescueTarget : this.findTangledFirefly(fireflies, context);
    if (tangled) {
      if (this.freeTimeTimer > 0 || this.autonomyMode === 'free_time') {
        this.freeTimeTimer = 0;
        if (
        !this.pausedWebDraft &&
        this.customWeb &&
        this.customWeb.active &&
        (this.customWeb.progress ?? 0) < 1 &&
        (this.state === 'weave' || this.weaveAfterTravel)
      ) {
        this.pausedWebDraft = {
          x: this.customWeb.centerX,
          y: this.customWeb.centerY,
          style: this.customWeb.style,
          scale: this.customWeb.scale,
          rotation: this.customWeb.rotation,
          progress: this.customWeb.progress
        };
        this.resumePausedWebOnReturn = true;
      }
        this.freeTimeCooldown = randomBetween(10.0, 16.0);
        if (this.autonomyMode === 'free_time') {
          this.autonomyMode = 'rest';
        }
      }

      this.tangledTargetFirefly = tangled;
      const chaseSpeed = 84 + t.activity * 28;
      const dist = this.moveToward(
        tangled.x,
        tangled.y,
        chaseSpeed,
        dt,
        boundsWidth,
        boundsHeight,
        8.4,
        false,
        context.acidSpider || null
      );

      if (dist <= 20) {
        this.releaseAnimTimer = 0.55;
      }
      return true;
    }
      if (
      !this.predatorMode &&
      this.resumePausedWebOnReturn &&
      this.pausedWebDraft &&
      this.releaseAnimTimer <= 0
    ) {
      this.resumePausedWebOnReturn = false;
      const draft = this.pausedWebDraft;
      const distToDraft = Math.hypot(draft.x - this.x, draft.y - this.y);
      if (distToDraft <= 18) {
        this.pausedWebDraft = null;
        this.enterState('weave', boundsWidth, boundsHeight, { revisitWeb: draft });
      } else {
        this.enterState('explore', boundsWidth, boundsHeight, {
          mode: 'roam_explore',
          weaveAtEnd: true,
          forcedTarget: { x: draft.x, y: draft.y }
        });
      }
      return true;
    }
    this.tangledTargetFirefly = null;
    return false;
  }

  recordActionOutcome(actionKey, success, boundsWidth, boundsHeight) {
    if (!actionKey || !(actionKey in this.preferences.habitWeights)) return;
    this.lastActionKey = actionKey;
    const hw = this.preferences.habitWeights;
    const delta = success ? 0.06 : -0.07;
    hw[actionKey] = clamp(hw[actionKey] + delta, 0.65, 1.45);

    if (success && (actionKey === 'roam_explore' || actionKey === 'prowl_home' || actionKey === 'weave')) {
      this.rememberFavoriteSpot(this.x, this.y, boundsWidth, boundsHeight, actionKey === 'weave' ? 1.15 : 0.85);
      if (actionKey === 'roam_explore') {
        this.preferences.travelAffinity = clamp(this.preferences.travelAffinity + 0.025, 0.25, 0.95);
      }
    } else if (!success && actionKey === 'roam_explore') {
      this.preferences.travelAffinity = clamp(this.preferences.travelAffinity - 0.03, 0.25, 0.95);
    }

    if (success && (actionKey === 'rest' || actionKey === 'long_idle')) {
      const baseRest = (1.5 + this.temperament.patience * 2.2) * (1.12 - this.temperament.activity * 0.35);
      const targetRest = actionKey === 'long_idle' ? baseRest * 1.2 : baseRest;
      this.preferences.preferredRestDuration = clamp(
        lerp(this.preferences.preferredRestDuration, targetRest, 0.2),
        1.1,
        5.2
      );
    }
  }

  rememberFavoriteSpot(px, py, boundsWidth, boundsHeight, comfortGain = 0.8) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const maxW = Math.max(this.margin + 10, boundsWidth - this.margin);
    const sx = clamp(px, this.margin, maxW);
    const sy = clamp(py, this.margin, safeH);

    if (Math.hypot(sx - this.homeX, sy - this.homeY) < 95) return;

    const spots = this.preferences.favoriteSpots;
    for (const spot of spots) {
      if (Math.hypot(sx - spot.x, sy - spot.y) < 110) {
        spot.x = lerp(spot.x, sx, 0.35);
        spot.y = lerp(spot.y, sy, 0.35);
        spot.comfort = clamp(spot.comfort + comfortGain * 0.35, 0.4, 2.0);
        return;
      }
    }

    if (spots.length < this.preferences.maxFavoriteSpots) {
      spots.push({ x: sx, y: sy, comfort: clamp(0.75 + comfortGain * 0.3, 0.5, 1.8) });
    } else {
      let weakestIdx = 0;
      for (let i = 1; i < spots.length; i += 1) {
        if (spots[i].comfort < spots[weakestIdx].comfort) {
          weakestIdx = i;
        }
      }
      spots[weakestIdx] = { x: sx, y: sy, comfort: clamp(0.75 + comfortGain * 0.3, 0.5, 1.8) };
    }
  }

  pickFavoriteSpot() {
    const spots = this.preferences.favoriteSpots;
    if (!spots.length) return null;
    let total = 0;
    for (const s of spots) total += s.comfort;
    let roll = Math.random() * total;
    for (let i = 0; i < spots.length; i += 1) {
      roll -= spots[i].comfort;
      if (roll <= 0) {
        this.activeSpotIndex = i;
        return spots[i];
      }
    }
    this.activeSpotIndex = 0;
    return spots[0];
  }

  recordWovenSpot(centerX, centerY, style, scale, rotation) {
    for (const item of this.wovenSpots) {
      if (Math.hypot(centerX - item.x, centerY - item.y) < 120) {
        item.x = lerp(item.x, centerX, 0.3);
        item.y = lerp(item.y, centerY, 0.3);
        item.style = style;
        item.scale = scale;
        item.rotation = rotation;
        item.visits += 1;
        return;
      }
    }
    if (this.wovenSpots.length >= this.maxWovenSpots) {
      this.wovenSpots.shift();
    }
    this.wovenSpots.push({ x: centerX, y: centerY, style, scale, rotation, visits: 1 });
  }

  pickOldWebToRevisit() {
    if (!this.wovenSpots.length) return null;
    const idx = Math.floor(Math.random() * this.wovenSpots.length);
    return this.wovenSpots[idx];
  }

  isTooCloseToWovenSpots(x, y, minDist = 145) {
    for (const spot of this.wovenSpots) {
      if (Math.hypot(x - spot.x, y - spot.y) < minDist) {
        return true;
      }
    }
    return false;
  }

  chooseNextWebStyle() {
    const candidates = WEB_STYLES.filter((s) => s !== this.lastWebStyle);
    const pool = candidates.length > 0 ? candidates : WEB_STYLES;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    this.lastWebStyle = chosen;
    return chosen;
  }

  isNearStickInsect(x, y, radius = 160) {
    if (!Array.isArray(this.activeStickInsects) || this.activeStickInsects.length === 0) return false;
    for (const s of this.activeStickInsects) {
      if (!s || s.exitComplete || s.isEntering || s.isExiting) continue;
      if (Math.hypot(x - s.x, y - s.y) < radius) return true;
    }
    return false;
  }

  pickWeaveDestination(boundsWidth, boundsHeight) {
    const t = this.temperament;
    const safeH = heightSafe(boundsHeight, this.webMargin);
    const maxW = Math.max(this.webMargin + 10, boundsWidth - this.webMargin);

    const fav = this.preferences.favoriteSpots.length > 0 && Math.random() < 0.35 ? this.pickFavoriteSpot() : null;
    if (
      fav &&
      Math.hypot(fav.x - this.homeX, fav.y - this.homeY) > 175 &&
      !this.isTooCloseToWovenSpots(fav.x, fav.y, 125) &&
      !this.isNearCursorMemory(fav.x, fav.y, 145) && !this.isNearStickInsect(fav.x, fav.y, 160)
    ) {
      return {
        x: clamp(fav.x + randomBetween(-28, 28), this.webMargin, maxW),
        y: clamp(fav.y + randomBetween(-28, 28), this.webMargin, safeH)
      };
    }

    for (let attempt = 0; attempt < 18; attempt += 1) {
      const candidateX = randomBetween(this.webMargin + 40, maxW);
      const candidateY = randomBetween(this.webMargin + 20, safeH);
      const distFromHome = Math.hypot(candidateX - this.homeX, candidateY - this.homeY);
      const minHomeDist = 210 + t.curiosity * 90;
      if (
        distFromHome >= minHomeDist &&
        !this.isTooCloseToWovenSpots(candidateX, candidateY, 150) &&
        !this.isNearCursorMemory(candidateX, candidateY, 145) && !this.isNearStickInsect(candidateX, candidateY, 160)
      ) {
        return { x: candidateX, y: candidateY };
      }
    }

    return {
      x: clamp(boundsWidth * randomBetween(0.35, 0.85), this.webMargin, maxW),
      y: clamp(boundsHeight * randomBetween(0.25, 0.8), this.webMargin, safeH)
    };
  }

  localToWorld(lx, ly, cx, cy, heading, out = null) {
    const rot = heading - Math.PI * 0.5;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const x = cx + lx * cosR - ly * sinR;
    const y = cy + lx * sinR + ly * cosR;
    if (out) {
      out.x = x;
      out.y = y;
      return out;
    }
    return { x, y };
  }

  computeIdealFoot(cfg, cx, cy, heading, stridePush = 0, individualOffset = 0, out = null) {
    const lx = cfg.hipX + cfg.side * cfg.spreadOut + individualOffset;
    const ly = cfg.hipY + cfg.forwardPull + stridePush + individualOffset * 0.6;
    return this.localToWorld(lx, ly, cx, cy, heading, out);
  }

  clearWebs(moths = null, fireflies = null, boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    const oldRef = this.customWeb;
    this.releaseTangledCreaturesFromWeb(moths, fireflies, oldRef);
    this.clearCustomWebState();
    this.wovenSpots = [];
    this.inspectingOldWeb = false;
    this.weaveAfterTravel = false;
    this.pausedWebDraft = null;
    this.resumePausedWebOnReturn = false;
    this.roamWaypoints = [];
    this.roamIndex = 0;
    this.roamPauseTimer = 0.75;
    this.brushTarget = null;
    this.mothObserveTimer = 0;
    this.observedCustomMoth = null;this.imitateAcidTimer = 0;
    this.gratitudeFirefly = null;
    this.clearFireflyTaskState();
    this.clearSpiderEventAnim(0);

    if (this.state === 'weave' || this.state === 'explore') {
      this.state = 'home';
      this.previousState = 'home';
      this.autonomyMode = 'rest';
      this.activeActionKey = 'rest';
      this.stateTimer = Math.max(0.85, this.stateTimer);
    } else if (this.state !== 'scared' && this.state !== 'exiting' && this.state !== 'brush_cleanup') {
      this.stateTimer = Math.max(this.stateTimer, 0.75);
    }
    this.resize(w, h);
  }

  resize(width, height) {
    if (this.state === 'exiting' || this.state === 'brush_cleanup' || this.isEnteringFromEdge) return;

    const w = Math.max(200, width || 1280);
    const h = Math.max(200, height || 720);
    const safeH = heightSafe(h, this.margin);
    const maxW = Math.max(this.margin + 10, w - this.margin);
    const nextX = clamp(this.x, this.margin, maxW);
    const nextY = clamp(this.y, this.margin, safeH);
    const dx = nextX - this.x;
    const dy = nextY - this.y;

    this.homeX = clamp(58, 42, Math.max(42, w * 0.14));
    this.homeY = clamp(58, 42, Math.max(42, h * 0.14));

    this.x = nextX;
    this.y = nextY;
    this.bracePivotX += dx;
    this.bracePivotY += dy;
    this.targetX = clamp(this.targetX, this.margin, maxW);
    this.targetY = clamp(this.targetY, this.margin, safeH);

    for (const spot of this.preferences.favoriteSpots) {
      spot.x = clamp(spot.x, this.margin, maxW);
      spot.y = clamp(spot.y, this.margin, safeH);
    }for (const memItem of this.preferences.cursorMemory) {
      memItem.x = clamp(memItem.x, this.margin, maxW);
      memItem.y = clamp(memItem.y, this.margin, safeH);
    }

    for (const wSpot of this.wovenSpots) {
      wSpot.x = clamp(wSpot.x, this.webMargin, Math.max(this.webMargin + 10, w - this.webMargin));
      wSpot.y = clamp(wSpot.y, this.webMargin, heightSafe(h, this.webMargin));
    }

    if (dx !== 0 || dy !== 0) {
      for (const leg of this.legs) {
        leg.footX += dx;
        leg.footY += dy;
        leg.startX += dx;
        leg.startY += dy;
        leg.goalX += dx;
        leg.goalY += dy;
      }

      if (this.customWeb.active) {
        this.customWeb.centerX += dx;
        this.customWeb.centerY += dy;
        for (const seg of this.customWeb.segments) {
          seg.x1 += dx;
          seg.y1 += dy;
          seg.x2 += dx;
          seg.y2 += dy;
          if (seg.cx !== undefined) {
            seg.cx += dx;
            seg.cy += dy;
          }
        }
        for (const wp of this.customWeb.waypoints) {
          wp.x += dx;
          wp.y += dy;
        }
      }
    }
  }

  isPointNear(px, py) {
    if (this.state === 'exiting' || this.state === 'brush_cleanup' || this.exitComplete || this.isEnteringFromEdge) return false;
    return Math.hypot(px - this.x, py - this.y) <= this.hitRadius;
  }

  toggleClicked() {
  if (this.state === 'exiting' || this.state === 'brush_cleanup' || this.exitComplete) return;
  this.predatorMode = !this.predatorMode;
  this.isClicked = this.predatorMode;
  this.weaveAfterTravel = false;
  this.inspectingOldWeb = false;
  this.pausedWebDraft = null;
  this.resumePausedWebOnReturn = false;
  this.clearFireflyTaskState();
}

  pickNextTarget(boundsWidth, boundsHeight) {
    const t = this.temperament;
    const safeH = heightSafe(boundsHeight, this.margin);
    const edgePad = this.margin + t.caution * 14;
    const minX = edgePad;
    const minY = edgePad;
    const maxX = Math.max(minX + 40, boundsWidth - edgePad);
    const maxY = Math.max(minY + 40, safeH - t.caution * 14);

    this.targetX = randomBetween(minX, maxX);
    this.targetY = randomBetween(minY, maxY);
  }

  buildHomeWebInspectionPoints(boundsWidth, boundsHeight) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const maxW = Math.max(this.margin + 10, boundsWidth - this.margin);
    const { x: ox, y: oy, reach, ringsCount } = this.cornerWeb;
    const pts = [];
    const count = 3 + Math.floor(this.temperament.patience * 2);

    for (let i = 0; i < count; i += 1) {
      const rayFrac = (i + 0.5) / count;
      const angle = rayFrac * (Math.PI * 0.5);
      const arcFrac = ((i % ringsCount) + 1) / (ringsCount + 0.5);
      const dist = reach * arcFrac * 0.85;
      pts.push({
        x: clamp(ox + Math.cos(angle) * dist, this.margin, maxW),
        y: clamp(oy + Math.sin(angle) * dist, this.margin, safeH)
      });
    }
    return pts;
  }

  buildRoamRoute(boundsWidth, boundsHeight) {
    const t = this.temperament;
    const safeH = heightSafe(boundsHeight, this.margin);
    const edgePad = this.margin + t.caution * 14;
    const minX = edgePad;
    const minY = edgePad;
    const maxX = Math.max(minX + 50, boundsWidth - edgePad);
    const maxY = Math.max(minY + 50, safeH - t.caution * 14);

    const steps = 3 + Math.floor(t.curiosity * 2) + (t.activity > 0.6 ? 1 : 0);
    const route = [];
    let curX = this.x;
    let curY = this.y;

    const oldWeb = this.wovenSpots.length > 0 && Math.random() < 0.35 ? this.pickOldWebToRevisit() : null;
    const favSpot = !oldWeb && this.preferences.favoriteSpots.length > 0 && Math.random() < 0.45 ? this.pickFavoriteSpot() : null;

    for (let i = 0; i < steps; i += 1) {
      if (i === 1 && oldWeb && Math.hypot(oldWeb.x - curX, oldWeb.y - curY) > 65) {
        curX = oldWeb.x;
        curY = oldWeb.y;
      } else if (i === 1 && favSpot && Math.hypot(favSpot.x - curX, favSpot.y - curY) > 75) {
        curX = favSpot.x;
        curY = favSpot.y;
      } else {
        const nearHome = Math.hypot(curX - this.homeX, curY - this.homeY) < 170;
        const ang = nearHome
          ? randomBetween(0.08, Math.PI * 0.44)
          : randomBetween(-Math.PI, Math.PI);
        const stepDist = randomBetween(120, 250 + t.curiosity * 130);
        curX = clamp(curX + Math.cos(ang) * stepDist, minX, maxX);
        curY = clamp(curY + Math.sin(ang) * stepDist, minY, maxY);
      }
      route.push({ x: curX, y: curY });
    }
    return route;
  }

  pickOffscreenHideTarget(boundsWidth, boundsHeight, awayAngle) {
    const safeH = Math.max(24, boundsHeight - 8);
    const candidates = [
      { x: 8, y: clamp(this.y + Math.sin(awayAngle) * 90, 14, safeH) },
      { x: Math.max(24, boundsWidth - 8), y: clamp(this.y + Math.sin(awayAngle) * 90, 14, safeH) },
      { x: clamp(this.x + Math.cos(awayAngle) * 90, 14, Math.max(24, boundsWidth - 14)), y: 8 },
      { x: clamp(this.x + Math.cos(awayAngle) * 90, 14, Math.max(24, boundsWidth - 14)), y: safeH }
    ];

    let best = candidates[0];
    let bestScore = -Infinity;
    for (const c of candidates) {
      const angDiff = Math.abs(normalizeAngle(Math.atan2(c.y - this.y, c.x - this.x) - awayAngle));
      const score = Math.PI - angDiff;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    this.targetX = best.x;
    this.targetY = best.y;
  }

  chooseFrightSubstate(cursorX, cursorY, boundsWidth, boundsHeight, meta = {}, context = {}) {
    const t = this.temperament;
    const hasCursor = cursorX > -5000 && cursorY > -5000;
    const awayAngle = hasCursor
      ? Math.atan2(this.y - cursorY, this.x - cursorX)
      : normalizeAngle(this.heading + Math.PI);

    const approachingBoost = meta.approachingThreat ? 0.55 : 0;
    const insideWeb = this.isInsideAnyWeb(context);

    const wFlee = 0.75 + t.fearfulness * 1.15 + t.activity * 0.4 + approachingBoost;
    const wFreeze = insideWeb
      ? (0.45 + t.caution * 0.85 + t.patience * 0.65 - approachingBoost * 0.25)
      : 0;
    const wHome = 0.4 + t.caution * 1.05 + (this.state === 'home' ? 0.5 : 0);
    const wHide = 0.25 + t.fearfulness * 0.95 + (1 - t.caution) * 0.55 + approachingBoost * 0.3;
    const wProbe = 0.3 + t.curiosity * 1.25 + (1 - t.fearfulness) * 0.35 - approachingBoost * 0.2;

    const total = Math.max(0.1, wFlee + wFreeze + wHome + wHide + wProbe);
    let roll = Math.random() * total;

    this.stillCursorTimer = 0;
    this.probeReady = false;
    this.scareRecoverTimer = 0;
    this.calmReturnBlend = 0;
    this.inspectingOldWeb = false;
    this.mothObserveTimer = 0;
    this.observedCustomMoth = null;
    this.clearFireflyTaskState();
    this.clearSpiderEventAnim(0);
    this.lastThreatX = hasCursor ? cursorX : null;
    this.lastThreatY = hasCursor ? cursorY : null;

    if (roll < wFlee) {
      this.frightSubstate = 'flee_instant';
      const spread = randomBetween(-0.55, 0.55);
      const dist = 115 + t.fearfulness * 110;
      const safeH = heightSafe(boundsHeight, this.margin);
      this.targetX = clamp(this.x + Math.cos(awayAngle + spread) * dist, this.margin, Math.max(this.margin + 10, boundsWidth - this.margin));
      this.targetY = clamp(this.y + Math.sin(awayAngle + spread) * dist, this.margin, safeH);
      this.stateTimer = 0.9 + t.fearfulness * 1.1;
      return;
    }
    roll -= wFlee;

    if (insideWeb && roll < wFreeze) {
      this.frightSubstate = 'freeze_brace';
      this.bracePivotX = this.x;
      this.bracePivotY = this.y;
      this.bracePhase = 0;
      this.braceHeading = awayAngle;
      this.heading = this.braceHeading;
      for (const leg of this.legs) {
        leg.stepping = false;
        leg.stepProgress = 0;
        leg.liftHeight = 0;
      }
      this.stateTimer = 1.0 + t.patience * 1.2 + t.caution * 0.6;
      return;
    }
    roll -= wFreeze;

    if (roll < wHome) {
      this.frightSubstate = 'retreat_home';
      this.targetX = this.homeX;
      this.targetY = this.homeY;
      this.stateTimer = 2.2 + t.caution * 1.4;
      return;
    }
    roll -= wHome;

    if (roll < wHide) {
      this.frightSubstate = 'hide_offscreen';
      this.pickOffscreenHideTarget(boundsWidth, boundsHeight, awayAngle);
      this.stateTimer = 1.4 + t.fearfulness * 1.4;
      return;
    }

    this.frightSubstate = 'flee_then_probe';
    const probeFleeDist = 90 + t.fearfulness * 75;
    const safeH = heightSafe(boundsHeight, this.margin);
    this.targetX = clamp(this.x + Math.cos(awayAngle) * probeFleeDist, this.margin, Math.max(this.margin + 10, boundsWidth - this.margin));
    this.targetY = clamp(this.y + Math.sin(awayAngle) * probeFleeDist, this.margin, safeH);
    this.stateTimer = 1.6 + t.patience * 1.5;
  }

  chooseAutonomousAction(boundsWidth, boundsHeight) {
    const t = this.temperament;
    const p = this.preferences;
    const hw = p.habitWeights;
    const rhythm = this.getRhythmFactor();
    const distHome = Math.hypot(this.x - this.homeX, this.y - this.homeY);
    const inHomeZone = distHome < 125;

    const homeFatigue = this.homeStreak >= 2 ? 0.32 : inHomeZone ? 0.68 : 1.0;
    const repeatCut = (key) => (this.lastActionKey === key ? 0.42 : 1.0);

    const wRest = (0.42 + t.patience * 0.65 + (1 - t.activity) * 0.42 - rhythm * 0.18) * hw.rest * homeFatigue * repeatCut('rest');
    const wInspect = (0.42 + t.caution * 0.55 + t.patience * 0.42) * hw.inspect_home_web * homeFatigue * repeatCut('inspect_home_web');
    const wProwl = (0.68 + t.activity * 0.68 + t.caution * 0.45 + rhythm * 0.16) * hw.prowl_home * repeatCut('prowl_home');
    const wRoam = (0.95 + t.curiosity * 1.28 + p.travelAffinity * 1.08 + rhythm * 0.32 - t.caution * 0.22 + (inHomeZone ? 0.48 : 0)) * hw.roam_explore;
    const wWeave = (0.44 + t.patience * 0.52 + (inHomeZone ? 0.24 : 0.34)) * hw.weave * repeatCut('weave');
    const wReturn = distHome > 165 ? (0.58 + t.caution * 0.9 - rhythm * 0.15) * repeatCut('return_home') : 0.08;
    const wLongIdle = (0.10 + t.patience * 0.32 + (1 - t.activity) * 0.26 - rhythm * 0.12) * hw.long_idle * homeFatigue * repeatCut('long_idle');

    const idle = this.idleBlend || 0;
    const adjRest = wRest * (1 + idle * 1.4);
    const adjLongIdle = wLongIdle * (1 + idle * 2.2);
    const adjRoam = wRoam * (1 - idle * 0.65);
    const adjWeave = wWeave * (1 - idle * 0.6);
    const adjReturn = wReturn * (1 + idle * 1.2);
    const canEnterFreeTime =
      this.freeTimeCooldown <= 0 &&
      this.freeTimeTimer <= 0 &&
      !this.predatorMode &&
      !this.tangledTargetFirefly;
    const wFreeTime = canEnterFreeTime
      ? (0.65 + t.patience * 0.55 + (1 - t.activity) * 0.45) * Math.max(0.75, homeFatigue)
      : 0;
    const adjFreeTime = wFreeTime * (1 + idle * 1.4);
    const total = adjRest + wInspect + wProwl + adjRoam + adjWeave + adjReturn + adjLongIdle + adjFreeTime;
    let roll = Math.random() * total;

    if (roll < adjRest) {
      this.enterState('home', boundsWidth, boundsHeight, { mode: 'rest' });
      return;
    }
    roll -= adjRest;

    if (roll < wInspect) {
      this.enterState('home', boundsWidth, boundsHeight, { mode: 'inspect_home_web' });
      return;
    }
    roll -= wInspect;

    if (roll < wProwl) {
      const oldWeb = this.wovenSpots.length > 0 && Math.random() < 0.38 ? this.pickOldWebToRevisit() : null;
      if (oldWeb) {
        this.enterState('explore', boundsWidth, boundsHeight, {
          mode: 'prowl_home',
          forcedTarget: { x: oldWeb.x, y: oldWeb.y },
          revisitWeb: oldWeb
        });
      } else {
        this.enterState('explore', boundsWidth, boundsHeight, { mode: 'prowl_home' });
      }
      return;
    }
    roll -= wProwl;

    if (roll < adjRoam) {
      this.enterState('explore', boundsWidth, boundsHeight, { mode: 'roam_explore' });
      return;
    }
    roll -= adjRoam;

    if (roll < adjWeave) {
      const mustRelocate = distHome < 175 || this.isNearCursorMemory(this.x, this.y, 130);
      if (mustRelocate && Math.random() > t.caution * 0.22) {
        const dest = this.pickWeaveDestination(boundsWidth, boundsHeight);
        this.enterState('explore', boundsWidth, boundsHeight, {
          mode: 'roam_explore',
          weaveAtEnd: true,
          forcedTarget: dest
        });
      } else {
        this.enterState('weave', boundsWidth, boundsHeight);
      }
      return;
    }
    roll -= adjWeave;

    if (roll < adjReturn) {
      this.enterState('return_home', boundsWidth, boundsHeight);
      return;
    }
    roll -= adjReturn;

    if (roll < adjFreeTime) {
      const dur = randomBetween(5.5, 9.5) * (0.85 + t.patience * 0.35);
      this.freeTimeTimer = dur;
      this.enterState('home', boundsWidth, boundsHeight, { mode: 'free_time', duration: dur });
      return;
    }
    this.enterState('home', boundsWidth, boundsHeight, { mode: 'long_idle' });
  }

  computeTargetPalette(boundsWidth, boundsHeight) {
    const t = this.temperament;
    if (this.imitateAcidTimer > 0 && this.state !== 'scared') {
      const pulse = 0.5 + 0.5 * Math.sin(this.imitatePulsePhase);
      return setPaletteOut(
        3.4,
        lerp(88, 118, pulse), 78, lerp(20, 30, pulse),
        lerp(78, 108, pulse), 86, lerp(32, 46, pulse),
        lerp(56, 74, pulse), 96, 60,
        lerp(64, 82, pulse), 98, 74, 0.30,
        56, 100, 88
      );
    }

    if (this.predatorMode && this.state !== 'scared') {
      const stateBoost = this.state === 'weave' || this.state === 'explore' ? 8 : 0;
      return setPaletteOut(
        6.5,
        356, clamp(68 + stateBoost, 55, 82), clamp(22 + stateBoost * 0.4, 18, 28),
        358, clamp(64 + stateBoost, 52, 78), clamp(32 + stateBoost * 0.5, 28, 38),
        6, 82, 58,
        12, 92, 74, 0.28,
        25, 90, 92
      );
    }

    if (this.state === 'scared') {
      const rate = 6.5 + t.fearfulness * 4.5 + t.activity * 2.0;

      if (this.frightSubstate === 'freeze_brace') {
        return setPaletteOut(
          rate,
          21, 76 + t.fearfulness * 12, 24 - t.caution * 3,
          24, 72, 36,
          30, 88, 64,
          30, 95, 72, 0.26,
          38, 95, 86
        );
      }

      if (this.frightSubstate === 'retreat_home') {
        const distHome = Math.hypot(this.x - this.homeX, this.y - this.homeY);
        const homeBlend = clamp(1 - distHome / 180, 0, 0.65);
        return setPaletteOut(
          rate * 0.85,
          lerp(22, 235, homeBlend), lerp(62 + t.fearfulness * 12, 12, homeBlend), lerp(28, 13, homeBlend),
          lerp(25, 235, homeBlend), lerp(58, 14, homeBlend), lerp(41, 21, homeBlend),
          lerp(30, 235, homeBlend), lerp(78, 22, homeBlend), lerp(66, 44, homeBlend),
          28, 85, 76, 0.22,
          34, 85, 88
        );
      }

      if (this.frightSubstate === 'hide_offscreen') {
        const edgeDist = Math.min(this.x, this.y, Math.max(0, boundsWidth - this.x), Math.max(0, boundsHeight - this.y));
        const edgeFade = clamp(1 - edgeDist / 70, 0, 0.55);
        return setPaletteOut(
          rate * 1.15,
          13, clamp(82 - edgeFade * 35, 25, 92), clamp(27 - edgeFade * 9, 12, 34),
          15, clamp(76 - edgeFade * 30, 25, 88), clamp(41 - edgeFade * 12, 22, 48),
          20, clamp(88 - edgeFade * 30, 30, 95), clamp(66 - edgeFade * 12, 46, 74),
          18, 95, 74, 0.25 * (1 - edgeFade * 0.5),
          24, 90, 88
        );
      }

      if (this.frightSubstate === 'flee_then_probe') {
        if (this.probeReady) {
          return setPaletteOut(
            3.4 + t.curiosity * 2.0,
            30, 48 + t.curiosity * 14, 27,
            33, 46, 40,
            38, 68, 66,
            38, 80, 76, 0.22,
            46, 85 + t.curiosity * 12, 92 + t.curiosity * 4
          );
        }
        return setPaletteOut(
          rate,
          21, 78 + t.fearfulness * 12, 29,
          23, 74, 43,
          28, 88, 68,
          28, 95, 76, 0.25,
          34, 92, 90
        );
      }

      return setPaletteOut(
        rate * 1.1,
        19, clamp(86 + t.fearfulness * 10 - t.caution * 8, 55, 96), 29,
        21, 82, 44,
        26, 92, 69,
        24, 98, 76, 0.27,
        32, 95, 90
      );
    }

    if (this.state === 'weave' || (this.state === 'explore' && this.autonomyMode === 'roam_explore')) {
      return setPaletteOut(
        2.4 + t.activity * 1.4,
        214, 34 + t.curiosity * 10, 16,
        216, 38, 28,
        208, 62, 58,
        205, 85, 82, 0.24,
        202, 78 + t.curiosity * 14, 94
      );
    }

    if (this.state === 'home' && (this.autonomyMode === 'inspect_home_web' || this.autonomyMode === 'prowl_home')) {
      return setPaletteOut(
        2.2 + t.activity * 1.1,
        36, 20 + t.caution * 8, 14,
        38, 22, 24,
        40, 44, 52,
        42, 55, 78, 0.20,
        40, 45, 91
      );
    }

    if (this.state === 'home' && this.autonomyMode === 'free_time') {
      return setPaletteOut(
        1.55 + t.patience * 0.45,
        146, 28 + t.patience * 8, 12.5,
        148, 30 + t.activity * 6, 20,
        142, 38, 38,
        138, 44, 64, 0.16,
        136, 42, 78
      );
    }

    if (this.state === 'home' && this.autonomyMode === 'long_idle') {
      return setPaletteOut(
        1.3 + t.patience * 0.6,
        235, 8, 8.5,
        235, 10, 15,
        230, 14, 34,
        220, 14, 75, 0.11,
        220, 15, 84
      );
    }

    return setPaletteOut(
      2.2 + t.activity * 1.0,
      240, 10, 11,
      240, 13, 19,
      235, 18, 42,
      220, 20, 85, 0.18,
      240, 18, 95
    );
  }

  updateColorTransition(dt, boundsWidth, boundsHeight) {
    const target = this.computeTargetPalette(boundsWidth, boundsHeight);
    const calmFactor = 1 - this.calmReturnBlend * 0.65;
    const blend = Math.min(1, dt * target.rate * calmFactor);
    const cs = this.colorState;

    cs.bodyH = lerpHue(cs.bodyH, target.bodyH, blend);
    cs.bodyS = lerp(cs.bodyS, target.bodyS, blend);
    cs.bodyL = lerp(cs.bodyL, target.bodyL, blend);

    cs.legH = lerpHue(cs.legH, target.legH, blend);
    cs.legS = lerp(cs.legS, target.legS, blend);
    cs.legL = lerp(cs.legL, target.legL, blend);

    cs.bootH = lerpHue(cs.bootH, target.bootH, blend);
    cs.bootS = lerp(cs.bootS, target.bootS, blend);
    cs.bootL = lerp(cs.bootL, target.bootL, blend);

    cs.hiH = lerpHue(cs.hiH, target.hiH, blend);
    cs.hiS = lerp(cs.hiS, target.hiS, blend);
    cs.hiL = lerp(cs.hiL, target.hiL, blend);
    cs.hiA = lerp(cs.hiA, target.hiA, blend);

    cs.eyeH = lerpHue(cs.eyeH, target.eyeH, blend);
    cs.eyeS = lerp(cs.eyeS, target.eyeS, blend);
    cs.eyeL = lerp(cs.eyeL, target.eyeL, blend);
  }


  startWeavingWeb(boundsWidth, boundsHeight, preset = null, context = {}) {
    const oldRef = this.customWeb;
    if (oldRef && oldRef.active && (oldRef.progress ?? 0) > 0.04) {
      spawnWebBreakDebris(oldRef);
    }
    this.releaseTangledCreaturesFromWeb(context.moths || null, context.fireflies || null, oldRef);

    const t = this.temperament;
    const safeH = heightSafe(boundsHeight, this.webMargin);
    const chosenStyle = preset?.style || this.chooseNextWebStyle();

    const rawX = this.predatorMode ? this.x : (preset?.x ?? this.x);
    const rawY = this.predatorMode ? this.y : (preset?.y ?? this.y);
    const centerX = clamp(rawX, this.webMargin, Math.max(this.webMargin + 10, boundsWidth - this.webMargin));
    const centerY = clamp(rawY, this.webMargin, safeH);
    const scale = preset?.scale ?? randomBetween(0.84, 1.04 + t.patience * 0.16);
    const rotation = preset?.rotation ?? randomBetween(-0.42, 0.42);

    this.customWeb.active = true;
    this.customWeb.style = chosenStyle;
    this.customWeb.centerX = centerX;
    this.customWeb.centerY = centerY;
    this.customWeb.baseRadius = GENTLE_CUSTOM_WEB_BASE_RADIUS;
    this.customWeb.scale = scale;
    this.customWeb.radius = this.getCustomWebRadius();
    this.customWeb.rotation = rotation;
    if (preset && typeof preset.progress === 'number' && preset.progress > 0 && preset.progress < 1) {
      this.customWeb.progress = preset.progress;
    } else {
      this.customWeb.progress = preset ? 0.65 : 0;
    }
    this.customWeb.segments = generateWebSegments(chosenStyle, centerX, centerY, scale, rotation);

    this.recordWovenSpot(centerX, centerY, chosenStyle, scale, rotation);

    const wps = [];
    for (let i = 0; i < 6; i += 1) {
      const a = rotation + (Math.PI * 2 * i) / 6;
      const rad = 44 * scale;
      wps.push({
        x: clamp(centerX + Math.cos(a) * rad, this.margin, boundsWidth - this.margin),
        y: clamp(centerY + Math.sin(a) * rad, this.margin, heightSafe(boundsHeight, this.margin))
      });
    }
    this.customWeb.waypoints = wps;
    this.customWeb.waypointIndex = 0;
  }

  enterState(nextState, boundsWidth, boundsHeight, meta = {}, context = {}) {
    const t = this.temperament;
    const p = this.preferences;
    const rhythm = this.getRhythmFactor();

    if (this.state === 'scared' && nextState !== 'scared') {
      this.calmReturnBlend = 1.0;
    }

    if (nextState !== 'scared' && nextState !== 'exiting' && nextState !== 'brush_cleanup') {
      this.previousState = nextState;
      this.frightSubstate = null;
      this.scareRecoverTimer = 0;
    }
    this.state = nextState;
    this.weaveAfterTravel = Boolean(meta.weaveAtEnd);
    this.inspectingOldWeb = Boolean(meta.revisitWeb);
    this.roamPauseTimer = 0;

    if (nextState === 'home') {
      const mode = meta.mode || 'rest';
      this.autonomyMode = mode;
      this.activeActionKey = mode;
      this.homeStreak += 1;
      const restBase = p.preferredRestDuration * (1 - rhythm * 0.16);
      if (mode === 'inspect_home_web') {
        this.inspectWaypoints = this.buildHomeWebInspectionPoints(boundsWidth, boundsHeight);
        this.inspectIndex = 0;
        this.stateTimer = 2.6 + t.patience * 2.2;
      } else if (mode === 'free_time') {
        this.stateTimer = meta.duration || (restBase * 1.4 + t.patience * 1.6);
      } else if (mode === 'long_idle') {
        this.stateTimer = restBase * 1.65 + t.patience * 2.2;
      } else {
        this.stateTimer = restBase;
      }
    } else if (nextState === 'explore') {
      const mode = meta.mode || 'roam_explore';
      this.autonomyMode = mode;
      this.activeActionKey = mode;
      this.homeStreak = 0;
      if (mode === 'prowl_home') {
        const safeH = heightSafe(boundsHeight, this.margin);
        const maxW = Math.max(this.margin + 10, boundsWidth - this.margin);
        if (meta.forcedTarget) {
          this.targetX = clamp(meta.forcedTarget.x, this.margin, maxW);
          this.targetY = clamp(meta.forcedTarget.y, this.margin, safeH);
        } else {
          const fav = p.favoriteSpots.length > 0 && Math.random() < 0.4 ? this.pickFavoriteSpot() : null;
          if (fav && Math.hypot(fav.x - this.homeX, fav.y - this.homeY) < 240) {
            this.targetX = fav.x;
            this.targetY = fav.y;
          } else {
            const prowlRadius = 95 + t.activity * 95 - t.caution * 18;
            const ang = randomBetween(0, Math.PI * 2);
            const d = randomBetween(45, Math.max(55, prowlRadius));
            this.targetX = clamp(this.homeX + Math.cos(ang) * d, this.margin, maxW);
            this.targetY = clamp(this.homeY + Math.sin(ang) * d, this.margin, safeH);
          }
        }
        this.roamWaypoints = [];
        this.roamIndex = 0;
        this.stateTimer = 2.6 + t.activity * 2.2;
      } else {
        if (meta.forcedTarget) {
          this.roamWaypoints = [{ x: meta.forcedTarget.x, y: meta.forcedTarget.y }];
          this.roamIndex = 0;
          this.targetX = meta.forcedTarget.x;
          this.targetY = meta.forcedTarget.y;
        } else {
          this.roamWaypoints = this.buildRoamRoute(boundsWidth, boundsHeight);
          this.roamIndex = 0;
          const first = this.roamWaypoints[0];
          if (first) {
            this.targetX = first.x;
            this.targetY = first.y;
          } else {
            this.pickNextTarget(boundsWidth, boundsHeight);
          }
        }
        this.stateTimer = 4.6 + t.activity * 3.4 + p.travelAffinity * 2.0;
      }
    } else if (nextState === 'weave') {
      this.autonomyMode = null;
      this.activeActionKey = 'weave';
      this.homeStreak = 0;
      this.startWeavingWeb(boundsWidth, boundsHeight, meta.revisitWeb || null, context);
      this.stateTimer = 4.0 + t.patience * 5.0;
    } else if (nextState === 'return_home') {
      this.autonomyMode = null;
      this.activeActionKey = 'return_home';
      this.targetX = this.homeX;
      this.targetY = this.homeY;
    } else if (nextState === 'scared') {
      if (this.activeActionKey) {
        this.recordActionOutcome(this.activeActionKey, false, boundsWidth, boundsHeight);
        this.activeActionKey = null;
      }this.rememberCursorDanger(meta.threatX ?? -9999, meta.threatY ?? -9999, boundsWidth, boundsHeight);
      this.autonomyMode = null;
      this.homeStreak = 0;
      this.chooseFrightSubstate(meta.threatX ?? -9999, meta.threatY ?? -9999, boundsWidth, boundsHeight, meta, context);
    }
  }

  moveToward(destX, destY, speed, dt, boundsWidth, boundsHeight, turnSpeed = 6.8, allowEdge = false, acidSpider = null) {
    const minX = allowEdge ? -40 : this.margin;
    const minY = allowEdge ? -40 : this.margin;
    const maxX = allowEdge ? Math.max(40, boundsWidth + 40) : Math.max(this.margin + 10, boundsWidth - this.margin);
    const maxY = allowEdge ? Math.max(40, boundsHeight + 40) : heightSafe(boundsHeight, this.margin);

    let aimX = destX;
    let aimY = destY;
    if (acidSpider && !acidSpider.exitComplete && this.state !== 'scared' && this.state !== 'exiting' && this.state !== 'brush_cleanup' && typeof acidSpider.x === 'number' && typeof acidSpider.y === 'number') {
      const toDestX = destX - this.x;
      const toDestY = destY - this.y;
      const distDest = Math.hypot(toDestX, toDestY);
      const distHunter = Math.hypot(destX - acidSpider.x, destY - acidSpider.y);
      if (distHunter < this.hunterClearanceRadius && distDest > 2) {
        const awayX = destX - acidSpider.x;
        const awayY = destY - acidSpider.y;
        const awayLen = Math.hypot(awayX, awayY) || 1;
        aimX = acidSpider.x + (awayX / awayLen) * (this.hunterClearanceRadius + 10);
        aimY = acidSpider.y + (awayY / awayLen) * (this.hunterClearanceRadius + 10);
      }
    }
    const canAvoid =
      !allowEdge &&
      this.state !== 'scared' &&
      this.state !== 'exiting' &&
      this.state !== 'brush_cleanup';
    const mantis = this.activeMantis;
    const mantisActive = Boolean(
      mantis &&
      !mantis.exitComplete &&
      !mantis.isEntering &&
      !mantis.isExiting &&
      (mantis.flightHeight || 0) <= 0.25
    );

    if (canAvoid) {
      let steerX = 0;
      let steerY = 0;
      let blocked = false;
      let inHardZone = false;
      const toAimX = aimX - this.x;
      const toAimY = aimY - this.y;
      const toAimDist = Math.hypot(toAimX, toAimY);
      const dirX = toAimDist > 1 ? toAimX / toAimDist : Math.cos(this.heading);
      const dirY = toAimDist > 1 ? toAimY / toAimDist : Math.sin(this.heading);

      if (this.crystalEscapeTimer > 0) {
        this.crystalEscapeTimer = Math.max(0, this.crystalEscapeTimer - dt);
        aimX = this.crystalEscapeX;
        aimY = this.crystalEscapeY;
      }

      let stickNearCount = 0;
      let stickAvgX = 0;
      let stickAvgY = 0;
      if (Array.isArray(this.activeStickInsects)) {
        const escapeSoftMul = this.crystalEscapeTimer > 0 ? 0.48 : 1.0;
        for (let i = 0; i < this.activeStickInsects.length; i += 1) {
          const s = this.activeStickInsects[i];
          if (!s || s.exitComplete || s.isEntering || s.isExiting) continue;
          const isHiddenStick = s.state === 'deep_hide' || (s.deepHideBlend || 0) > 0.35;
          const safeR = (isHiddenStick ? 56 : this.stickClearanceRadius) * escapeSoftMul;
          const softR = safeR + (isHiddenStick ? 18 : 28);
          const curDist = Math.hypot(this.x - s.x, this.y - s.y);
          if (curDist < softR - 2) {
            blocked = true;
            stickNearCount += 1;
            stickAvgX += s.x;
            stickAvgY += s.y;
            if (curDist < safeR) inHardZone = true;
            const nx = curDist > 0.001 ? (this.x - s.x) / curDist : Math.cos(this.heading + Math.PI * 0.5);
            const ny = curDist > 0.001 ? (this.y - s.y) / curDist : Math.sin(this.heading + Math.PI * 0.5);
            if (this.avoidDir === 0) {
              this.avoidDir = (nx * dirY - ny * dirX) >= 0 ? 1 : -1;
            }
            let tx = -ny * this.avoidDir;
            let ty = nx * this.avoidDir;
            const hitsRight = this.x > maxX - 58 && tx > 0.25;
            const hitsLeft = this.x < minX + 58 && tx < -0.25;
            const hitsBottom = this.y > maxY - 58 && ty > 0.25;
            const hitsTop = this.y < minY + 58 && ty < -0.25;
            if (hitsRight || hitsLeft || hitsBottom || hitsTop) {
              this.avoidDir = -this.avoidDir;
              tx = -tx;
              ty = -ty;
            }
            const w = clamp((softR - curDist) / (isHiddenStick ? 18 : 28), 0, 1);
            const radMul = curDist < safeR ? 0.95 : 0.45;
            steerX += (tx * 1.15 + nx * radMul) * w;
            steerY += (ty * 1.15 + ny * radMul) * w;
            if (this.crystalEscapeTimer <= 0 && Math.hypot(this.targetX - s.x, this.targetY - s.y) < safeR + 10) {
              this.targetX = clamp(s.x + nx * (safeR + 24), minX, maxX);
              this.targetY = clamp(s.y + ny * (safeR + 24), minY, maxY);
            }
          }
        }
      }

      if (mantisActive) {
        const safeR = this.mantisClearanceRadius;
        const softR = safeR + 24;
        const mDist = Math.hypot(this.x - mantis.x, this.y - mantis.y);
        if (mDist < softR - 2) {
          blocked = true;
          if (mDist < safeR) inHardZone = true;
          const nx = mDist > 0.001 ? (this.x - mantis.x) / mDist : Math.cos(this.heading + Math.PI * 0.5);
          const ny = mDist > 0.001 ? (this.y - mantis.y) / mDist : Math.sin(this.heading + Math.PI * 0.5);
          if (this.avoidDir === 0) {
            this.avoidDir = (nx * dirY - ny * dirX) >= 0 ? 1 : -1;
          }
          const tx = -ny * this.avoidDir;
          const ty = nx * this.avoidDir;
          const w = clamp((softR - mDist) / 24, 0, 1);
          const radMul = mDist < safeR ? 0.95 : 0.45;
          steerX += (tx * 1.15 + nx * radMul) * w;
          steerY += (ty * 1.15 + ny * radMul) * w;
          if (Math.hypot(this.targetX - mantis.x, this.targetY - mantis.y) < safeR + 10) {
            this.targetX = clamp(mantis.x + nx * (safeR + 24), minX, maxX);
            this.targetY = clamp(mantis.y + ny * (safeR + 24), minY, maxY);
          }
        }
      }

      if (!blocked) {
        this.avoidDir = 0;
        this.crystalTrapTimer = Math.max(0, this.crystalTrapTimer - dt * 1.8);
      } else {
        const nearEdge =
          this.x < minX + 64 ||
          this.x > maxX - 64 ||
          this.y < minY + 64 ||
          this.y > maxY - 64;
        if (nearEdge) {
          if (this.x > maxX - 32) steerX -= 1.25;
          else if (this.x < minX + 32) steerX += 1.25;
          if (this.y > maxY - 32) steerY -= 1.25;
          else if (this.y < minY + 32) steerY += 1.25;
        }
        // Если зажало между кристаллами у грани — мягко выводим в открытую зону
        const rawSteerMag = Math.hypot(steerX, steerY);
        if (stickNearCount > 0 && (stickNearCount >= 2 || nearEdge) && (inHardZone || rawSteerMag < 0.45)) {
          this.crystalTrapTimer += dt;
          if (this.crystalTrapTimer >= 0.65 && this.crystalEscapeTimer <= 0) {
            this.crystalTrapTimer = 0;
            this.crystalEscapeTimer = 1.65;
            const cx = stickAvgX / stickNearCount;
            const cy = stickAvgY / stickNearCount;
            let escX = (boundsWidth * 0.5 - this.x) * 0.65 + (this.x - cx) * 0.85;
            let escY = (boundsHeight * 0.5 - this.y) * 0.65 + (this.y - cy) * 0.85;
            const escLen = Math.hypot(escX, escY) || 1;
            escX /= escLen;
            escY /= escLen;
            const padX = Math.min(110, boundsWidth * 0.16);
            const padY = Math.min(100, boundsHeight * 0.16);
            this.crystalEscapeX = clamp(this.x + escX * 210, padX, Math.max(padX + 20, boundsWidth - padX));
            this.crystalEscapeY = clamp(this.y + escY * 210, padY, Math.max(padY + 20, boundsHeight - padY));
            this.targetX = this.crystalEscapeX;
            this.targetY = this.crystalEscapeY;
            aimX = this.crystalEscapeX;
            aimY = this.crystalEscapeY;
            steerX = 0;
            steerY = 0;
          }
        } else {
          this.crystalTrapTimer = Math.max(0, this.crystalTrapTimer - dt * 1.2);
        }
      }

      const steerMag = Math.hypot(steerX, steerY);
      if (steerMag > 0.05) {
        const blend = inHardZone ? 1.0 : clamp(steerMag, 0, 0.92);
        const nx = steerX / steerMag;
        const ny = steerY / steerMag;
        aimX = lerp(aimX, this.x + nx * 120, blend);
        aimY = lerp(aimY, this.y + ny * 120, blend);
      }
    }
    const dx = aimX - this.x;
    const dy = aimY - this.y;
    const dist = Math.hypot(dx, dy);
    const prevHeading = this.heading;
    const effectiveTurnSpeed = turnSpeed * (1 - this.calmReturnBlend * 0.45);

    const isRescuingOrHunting = Boolean(this.tangledTargetFirefly || this.releaseAnimTimer > 0 || this.consumeAnimTimer > 0);
    const stopDist = isRescuingOrHunting ? 4.0 : 1.5;
    const turnStopDist = isRescuingOrHunting ? 10.0 : 4.0;

    if (dist > stopDist) {
      if (dist > turnStopDist) {
        const desiredHeading = Math.atan2(dy, dx);
        const diff = normalizeAngle(desiredHeading - this.heading);
        const turnRateMul = isRescuingOrHunting ? 0.55 : 1.0;
        this.heading = normalizeAngle(this.heading + diff * Math.min(1, effectiveTurnSpeed * turnRateMul * dt));
      }

      const slowDown = isRescuingOrHunting && dist < 28 ? clamp(dist / 28, 0.35, 1.0) : 1.0;
      const step = Math.min(dist, speed * slowDown * dt);
      this.x = clamp(this.x + (dx / dist) * step, minX, maxX);
      this.y = clamp(this.y + (dy / dist) * step, minY, maxY);
    }

    if (canAvoid && !isRescuingOrHunting) {
      _repelAccum.pushX = 0;
      _repelAccum.pushY = 0;
      _repelAccum.maxOverlap = 0;

      if (acidSpider && !acidSpider.exitComplete && typeof acidSpider.x === 'number' && typeof acidSpider.y === 'number') {
        accumSpiderRepel(_repelAccum, this.x, this.y, this.heading, acidSpider.x, acidSpider.y, this.hunterClearanceRadius, 1.0);
      }
      if (this.crystalEscapeTimer <= 0 && Array.isArray(this.activeStickInsects)) {
        for (let i = 0; i < this.activeStickInsects.length; i += 1) {
          const s = this.activeStickInsects[i];
          if (!s || s.exitComplete || s.isEntering || s.isExiting) continue;
          const isHiddenStick = s.state === 'deep_hide' || (s.deepHideBlend || 0) > 0.35;
          accumSpiderRepel(_repelAccum, this.x, this.y, this.heading, s.x, s.y, isHiddenStick ? 56 : this.stickClearanceRadius, 0.9);
        }
      }
      if (mantisActive) {
        accumSpiderRepel(_repelAccum, this.x, this.y, this.heading, mantis.x, mantis.y, this.mantisClearanceRadius, 1.0);
      }

      const pushMag = Math.hypot(_repelAccum.pushX, _repelAccum.pushY);
      if (pushMag > 0.05 && _repelAccum.maxOverlap > 6) {
        const maxStep = Math.min(_repelAccum.maxOverlap - 4, 42 * dt);
        const stepOut = Math.min(maxStep, (_repelAccum.maxOverlap - 4) * Math.min(1, dt * 3.5)) * clamp(pushMag, 0, 1);
        this.x = clamp(this.x + (_repelAccum.pushX / pushMag) * stepOut, minX, maxX);
        this.y = clamp(this.y + (_repelAccum.pushY / pushMag) * stepOut, minY, maxY);
      }
    }

    const deltaAngle = Math.abs(normalizeAngle(this.heading - prevHeading));
    this.turnRateActual = dt > 0 ? deltaAngle / dt : 0;
    return dist;
  }

  updateLegPhysics(dt, speedMag, isBrushSweeping = false) {
    if (this.state === 'scared' && this.frightSubstate === 'freeze_brace') {
      for (const leg of this.legs) {
        leg.stepping = false;
        leg.stepProgress = 0;
        leg.liftHeight = 0;
      }
      return;
    }

    const t = this.temperament;
    const rhythm = this.getRhythmFactor();
    const isCalmIdle = this.state === 'home' && !this.isEnteringFromEdge && (this.autonomyMode === 'long_idle' || this.autonomyMode === 'rest');
    const activityBoost = (isCalmIdle ? 0.68 : 0.88) + t.activity * 0.35 + rhythm * 0.08;
    const speedFactor = clamp((0.68 + speedMag / 145) * activityBoost, 0.5, 1.55) * (isBrushSweeping ? 1.75 : 1.0);
    let airborneCount = 0;
    for (let i = 0; i < this.legs.length; i += 1) {
      if (this.legs[i].stepping) airborneCount += 1;
    }

    const releasingFrontLegs = this.releaseAnimTimer > 0;
    const consumingFrontLegs = this.consumeAnimTimer > 0;

    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];

      if (isBrushSweeping && i < 4 && !leg.stepping && Math.random() < dt * 10) {
        leg.stepping = true;
        leg.stepProgress = 0;
        leg.startX = leg.footX;
        leg.startY = leg.footY;
        const sweepSide = Math.sin(this.time * 16 + i) * 15;
        const brushGoal = this.localToWorld(
          cfg.hipX + cfg.side * (cfg.spreadOut + 8) + sweepSide,
          cfg.hipY + cfg.forwardPull + 10,
          this.x,
          this.y,
          this.heading,
          _spiderPtB
        );
        leg.goalX = brushGoal.x;
        leg.goalY = brushGoal.y;
        leg.arcSide = cfg.side * 6.0;
        airborneCount += 1;
      } else if (releasingFrontLegs && i < 2 && !leg.stepping) {
        leg.stepping = true;
        leg.stepProgress = 0;
        leg.startX = leg.footX;
        leg.startY = leg.footY;
        const reach = this.localToWorld(cfg.hipX + cfg.side * 18, cfg.hipY + 26, this.x, this.y, this.heading, _spiderPtB);
        leg.goalX = reach.x;
        leg.goalY = reach.y;
        leg.arcSide = cfg.side * 5;
        airborneCount += 1;
      } else if (consumingFrontLegs && i < 2 && !leg.stepping) {
        leg.stepping = true;
        leg.stepProgress = 0;
        leg.startX = leg.footX;
        leg.startY = leg.footY;
        const sway = Math.sin(this.time * 4.5 + i * 1.6) * 4.5;
        const holdPoint = this.localToWorld(cfg.hipX + cfg.side * 10 + sway, cfg.hipY + 17, this.x, this.y, this.heading, _spiderPtB);
        leg.goalX = holdPoint.x;
        leg.goalY = holdPoint.y;
        leg.arcSide = cfg.side * 2.2;
        airborneCount += 1;
      }

      const moveBlend = clamp((speedMag - 2.0) / 14.0, 0, 1);
      const driftAmp = isCalmIdle ? 1.1 : lerp(2.4, 6.0, moveBlend);
      const individualDrift =
        Math.sin(this.time * cfg.freq + cfg.phase) * driftAmp +
        Math.cos(this.time * (cfg.freq * 0.65) + cfg.phase * 1.5) * (isCalmIdle ? 0.6 : 2.0);

      const stridePush = moveBlend > 0.01 ? (cfg.forwardPull >= 0 ? 15.0 : -7.5) * moveBlend : 0;
      const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, stridePush, individualDrift, _spiderPtA);

      if (leg.stepping) {
        const frontRate = releasingFrontLegs && i < 2
          ? 2.4
          : consumingFrontLegs && i < 2
          ? 0.95
          : speedFactor;
        leg.stepProgress = Math.min(1, leg.stepProgress + dt * cfg.stepRate * frontRate);
        const p = leg.stepProgress;
        const smooth = p * p * (3 - 2 * p);
        const curveArc = Math.sin(p * Math.PI) * leg.arcSide;
        const perpX = -Math.sin(this.heading) * curveArc;
        const perpY = Math.cos(this.heading) * curveArc;

        leg.footX = leg.startX + (leg.goalX - leg.startX) * smooth + perpX;
        leg.footY = leg.startY + (leg.goalY - leg.startY) * smooth + perpY;
        leg.liftHeight = Math.sin(p * Math.PI) * (
          isBrushSweeping && i < 4
            ? 8.5
            : releasingFrontLegs && i < 2
            ? 9.5
            : consumingFrontLegs && i < 2
            ? 3.2
            : this.state === 'scared'
            ? 7.2
            : isCalmIdle
            ? 2.4
            : 4.5
        );

        if (leg.stepProgress >= 1) {
          leg.stepping = false;
          leg.stepProgress = 0;
          leg.liftHeight = 0;
          leg.footX = leg.goalX;
          leg.footY = leg.goalY;
          airborneCount = Math.max(0, airborneCount - 1);
        }
      } else {
        const drift = Math.hypot(ideal.x - leg.footX, ideal.y - leg.footY);
        const turnAdjustment = this.turnRateActual > 1.2 ? -2.4 : 0;
        const cautionThresholdBonus = t.caution * 2.0 + (isCalmIdle ? 5.5 : 0);
        const threshold = Math.max(22.0, cfg.stepThreshold + turnAdjustment + cautionThresholdBonus);

        if (drift > threshold && airborneCount < 4) {
          leg.stepping = true;
          leg.stepProgress = 0;
          leg.startX = leg.footX;
          leg.startY = leg.footY;
          const maxStepSpan = 64;
          const stepDx = clamp(ideal.x - leg.footX, -maxStepSpan, maxStepSpan);
          const stepDy = clamp(ideal.y - leg.footY, -maxStepSpan, maxStepSpan);
          leg.goalX = leg.footX + stepDx;
          leg.goalY = leg.footY + stepDy;
          leg.arcSide = randomBetween(-4.5, 4.5);
          airborneCount += 1;
        }
      }
    }
  }

  finishScaredReaction(boundsWidth, boundsHeight, dt = 0.016) {
    const t = this.temperament;
    if (this.scareRecoverTimer > 0) {
      this.scareRecoverTimer = Math.max(0, this.scareRecoverTimer - dt);
      return;
    }
    const fallback = this.previousState === 'scared' ? 'home' : this.previousState;
    this.calmReturnBlend = 1.0;
    this.enterState(fallback, boundsWidth, boundsHeight);
    if (this.state === 'home' && t.caution > 0.65) {
      this.autonomyMode = 'inspect_home_web';
      this.inspectWaypoints = this.buildHomeWebInspectionPoints(boundsWidth, boundsHeight);
      this.inspectIndex = 0;
    }
  }

  updateScaredState(dt, hasCursor, cursorX, cursorY, distToCursor, boundsWidth, boundsHeight) {
    const t = this.temperament;
    this.stateTimer -= dt;

    if (hasCursor) {
      this.lastThreatX = cursorX;
      this.lastThreatY = cursorY;
      if (this.cursorSpeed < 22) {
        this.stillCursorTimer += dt;
      } else {
        this.stillCursorTimer = Math.max(0, this.stillCursorTimer - dt * 2.5);
        this.probeReady = false;
      }
    }

    if (this.frightSubstate === 'freeze_brace') {
      const orbitSpeed = 21 + t.fearfulness * 11 + t.activity * 7;
      const orbitRadius = 3.8 + t.fearfulness * 2.0;
      this.bracePhase += dt * orbitSpeed;
      this.x = this.bracePivotX + Math.cos(this.bracePhase) * orbitRadius;
      this.y = this.bracePivotY + Math.sin(this.bracePhase) * orbitRadius;
      this.heading = this.braceHeading;
      this.turnRateActual = 0;

      // Если курсор долго стоит на месте — не крутимся бесконечно, а спокойно выходим из испуга
      const cursorSettled = this.stillCursorTimer >= 2.0 || this.stationaryCursorTimer >= 2.2;
      if (this.stateTimer <= 0 && (distToCursor >= this.scareExitRadius * 0.75 || cursorSettled)) {
        if (cursorSettled) {
          this.stillCursorIgnoreTimer = 6.0;
          this.calmReturnBlend = 1.0;
          this.enterState('roam', boundsWidth, boundsHeight);
          return;
        }
        this.finishScaredReaction(boundsWidth, boundsHeight, dt);
      }
      return;
    }

    if (this.frightSubstate === 'retreat_home') {
      const distHome = this.moveToward(this.homeX, this.homeY, 155 + t.caution * 45, dt, boundsWidth, boundsHeight, 10.5);
      if (distHome <= 10 && this.stateTimer <= 0) {
        this.calmReturnBlend = 1.0;
        this.enterState('home', boundsWidth, boundsHeight, { mode: 'rest' });
      }
      return;
    }

    if (this.frightSubstate === 'hide_offscreen') {
      const distEdge = this.moveToward(this.targetX, this.targetY, 195 + t.fearfulness * 65, dt, boundsWidth, boundsHeight, 12, true);
      if (distEdge <= 8 && this.stateTimer <= 0) {
        this.scareRecoverTimer = 0.4 + t.caution * 0.35;
        this.calmReturnBlend = 1.0;
        this.enterState('return_home', boundsWidth, boundsHeight);
      }
      return;
    }

    if (this.frightSubstate === 'flee_then_probe') {
      const stillThreshold = 0.75 - t.curiosity * 0.35;
      if (hasCursor && this.stillCursorTimer >= stillThreshold && distToCursor > 36) {
        this.probeReady = true;
      }

      if (this.probeReady && hasCursor) {
        const approachSpeed = (34 + t.curiosity * 34) * (1.05 - t.caution * 0.35);
        const distNow = this.moveToward(cursorX, cursorY, approachSpeed, dt, boundsWidth, boundsHeight, 5.5);
        if (distNow <= 42 + t.caution * 34) {
          this.calmReturnBlend = 1.0;
          this.enterState('home', boundsWidth, boundsHeight, { mode: 'rest' });
        }
        return;
      }

      const fleeDist = this.moveToward(this.targetX, this.targetY, 165 + t.fearfulness * 55, dt, boundsWidth, boundsHeight, 10);
      const cursorSettled = this.stillCursorTimer >= 2.2 || this.stationaryCursorTimer >= 2.4;
      if ((fleeDist <= 8 || cursorSettled) && this.stateTimer <= 0 && (distToCursor >= this.scareExitRadius || cursorSettled)) {
        if (cursorSettled) {
          this.stillCursorIgnoreTimer = 6.0;
          this.calmReturnBlend = 1.0;
        }
        this.finishScaredReaction(boundsWidth, boundsHeight, dt);
      }
      return;
    }

    const fleeSpeed = 185 + t.fearfulness * 75;
    const dist = this.moveToward(this.targetX, this.targetY, fleeSpeed, dt, boundsWidth, boundsHeight, 12);
    const cursorSettled = this.stillCursorTimer >= 2.2 || this.stationaryCursorTimer >= 2.4;
    if ((dist <= 6 || cursorSettled) && this.stateTimer <= 0 && (distToCursor >= this.scareExitRadius || cursorSettled)) {
      if (cursorSettled) {
        this.stillCursorIgnoreTimer = 6.0;
        this.calmReturnBlend = 1.0;
        this.finishScaredReaction(boundsWidth, boundsHeight, dt);
        return;
      }
      if (this.scareRecoverTimer <= 0) {
        this.scareRecoverTimer = 0.25 + t.caution * 0.35;
        this.heading = normalizeAngle(this.heading + Math.sin(this.time * 4) * 0.25);
        return;
      }
      this.scareRecoverTimer = Math.max(0, this.scareRecoverTimer - dt);
      if (this.scareRecoverTimer <= 0) {
        this.finishScaredReaction(boundsWidth, boundsHeight, dt);
      }
    }
  }

  updateHomeState(dt, boundsWidth, boundsHeight, acidSpider = null) {
    if (this.isEnteringFromEdge) {
      const dist = this.moveToward(this.targetX, this.targetY, 82, dt, boundsWidth, boundsHeight, 7.5, true, null);
      if (dist <= 5) {
        this.isEnteringFromEdge = false;
        this.x = this.targetX;
        this.y = this.targetY;
        this.stateTimer = 1.5;
      }
      return;
    }

    const t = this.temperament;
    const rhythm = this.getRhythmFactor();
    const calmSpeedScale = 1 - this.calmReturnBlend * 0.45;
    const isQuietHome = this.autonomyMode === 'rest' || this.autonomyMode === 'long_idle';
    const quietScale = isQuietHome && (this.idleBlend || 0) > 0.2 ? (1 - this.idleBlend * 0.4) : 1.0;
    this.stateTimer -= dt * quietScale;

    if (this.autonomyMode === 'inspect_home_web') {
      const wp = this.inspectWaypoints[this.inspectIndex];
      if (wp) {
        const inspectSpeed = (24 + t.activity * 14 - t.caution * 5) * (1 + rhythm * 0.1) * calmSpeedScale;
        const dist = this.moveToward(wp.x, wp.y, inspectSpeed, dt, boundsWidth, boundsHeight, 5.2, false, acidSpider);
        if (dist <= 6 && this.inspectIndex < this.inspectWaypoints.length - 1) {
          this.inspectIndex += 1;
        }
      }
      if (this.stateTimer <= 0) {
        this.recordActionOutcome('inspect_home_web', true, boundsWidth, boundsHeight);
        this.chooseAutonomousAction(boundsWidth, boundsHeight);
      }
      return;
    }

    if (this.autonomyMode === 'long_idle') {
      const gentleLook = Math.sin(this.time * 0.45) * 0.25;
      const desired = Math.PI * 0.25 + gentleLook;
      this.heading = normalizeAngle(this.heading + normalizeAngle(desired - this.heading) * Math.min(1, dt * 1.5));
      if (this.stateTimer <= 0) {
        this.recordActionOutcome('long_idle', true, boundsWidth, boundsHeight);
        this.chooseAutonomousAction(boundsWidth, boundsHeight);
      }
      return;
    }
     if (this.autonomyMode === 'free_time') {
      const swayAngle = Math.sin(this.time * 0.5) * 0.3;
      const desired = Math.PI * 0.25 + swayAngle;
      this.heading = normalizeAngle(this.heading + normalizeAngle(desired - this.heading) * Math.min(1, dt * 1.4));
      if (this.stateTimer <= 0 || this.freeTimeTimer <= 0) {
        this.freeTimeTimer = 0;
        this.freeTimeCooldown = randomBetween(10.0, 16.0);
        this.recordActionOutcome('long_idle', true, boundsWidth, boundsHeight);
        this.chooseAutonomousAction(boundsWidth, boundsHeight);
      }
      return;
    }

    const nearCrystal = this.isNearStickInsect(this.x, this.y, this.stickClearanceRadius + 32);
    const mantis = this.activeMantis;
    const nearMantis = Boolean(
      mantis &&
      !mantis.exitComplete &&
      !mantis.isEntering &&
      !mantis.isExiting &&
      (mantis.flightHeight || 0) <= 0.25 &&
      Math.hypot(this.x - mantis.x, this.y - mantis.y) < this.mantisClearanceRadius + 28
    );

    if (nearCrystal || nearMantis) {
      const gentleLook = Math.sin(this.time * 0.5) * 0.22;
      const desired = Math.PI * 0.25 + gentleLook;
      this.heading = normalizeAngle(this.heading + normalizeAngle(desired - this.heading) * Math.min(1, dt * 1.5));
    } else {
      const orbitRadius = 8 + t.activity * 6 - t.caution * 3;
      const orbitAngle = this.time * (0.45 + t.activity * 0.25);
      const desiredX = this.homeX + Math.cos(orbitAngle) * Math.max(2, orbitRadius);
      const desiredY = this.homeY + Math.sin(orbitAngle) * Math.max(2, orbitRadius);
      this.moveToward(desiredX, desiredY, (22 + t.activity * 10) * calmSpeedScale, dt, boundsWidth, boundsHeight, 5.0, false, acidSpider);
    }

    if (this.stateTimer <= 0) {
      this.recordActionOutcome('rest', true, boundsWidth, boundsHeight);
      this.chooseAutonomousAction(boundsWidth, boundsHeight);
    }
  }

  updateExploreState(dt, boundsWidth, boundsHeight, acidSpider = null) {
    const t = this.temperament;
    const rhythm = this.getRhythmFactor();
    const calmSpeedScale = 1 - this.calmReturnBlend * 0.42;
    this.stateTimer -= dt;

    if (this.autonomyMode === 'prowl_home') {
      const prowlSpeed = (46 + t.activity * 22) * (1.05 - t.caution * 0.16) * (1 + rhythm * 0.12) * calmSpeedScale;
      const dist = this.moveToward(this.targetX, this.targetY, prowlSpeed, dt, boundsWidth, boundsHeight, 6.2, false, acidSpider);
      if (dist <= 6) {
        if (this.inspectingOldWeb) {
          this.inspectingOldWeb = false;
          this.enterState('weave', boundsWidth, boundsHeight, {
            revisitWeb: {
              x: this.targetX,
              y: this.targetY,
              style: this.lastWebStyle || 'trapezoid_snare',
              scale: 0.92,
              rotation: randomBetween(-0.35, 0.35)
            }
          });
          return;
        }
        this.recordActionOutcome('prowl_home', true, boundsWidth, boundsHeight);
        this.chooseAutonomousAction(boundsWidth, boundsHeight);
      } else if (this.stateTimer <= 0) {
        this.inspectingOldWeb = false;
        this.recordActionOutcome('prowl_home', true, boundsWidth, boundsHeight);
        this.chooseAutonomousAction(boundsWidth, boundsHeight);
      }
      return;
    }

    if (this.roamPauseTimer > 0) {
      this.roamPauseTimer -= dt;
      const lookSweep = Math.sin(this.time * 2.2) * 0.55;
      this.heading = normalizeAngle(this.heading + lookSweep * dt * 1.8);
      if (this.roamPauseTimer <= 0) {
        if (this.roamIndex < this.roamWaypoints.length - 1) {
          this.roamIndex += 1;
          this.targetX = this.roamWaypoints[this.roamIndex].x;
          this.targetY = this.roamWaypoints[this.roamIndex].y;
        } else if (this.weaveAfterTravel) {
          this.weaveAfterTravel = false;
          this.enterState('weave', boundsWidth, boundsHeight);
        } else if (this.stateTimer <= 0) {
          this.recordActionOutcome('roam_explore', true, boundsWidth, boundsHeight);
          this.chooseAutonomousAction(boundsWidth, boundsHeight);
        } else {
          this.pickNextTarget(boundsWidth, boundsHeight);
        }
      }
      return;
    }

    const roamSpeed = (64 + t.activity * 30) * (1.06 - t.caution * 0.14) * (1 + rhythm * 0.14) * calmSpeedScale;
    const dist = this.moveToward(this.targetX, this.targetY, roamSpeed, dt, boundsWidth, boundsHeight, 7.2, false, acidSpider);

    if (dist <= 6) {
      if (this.weaveAfterTravel && this.roamIndex >= this.roamWaypoints.length - 1) {
        this.weaveAfterTravel = false;
        const draft = this.pausedWebDraft;
        this.pausedWebDraft = null;
        this.resumePausedWebOnReturn = false;
        this.enterState('weave', boundsWidth, boundsHeight, draft ? { revisitWeb: draft } : {});
        return;
      }

      if (this.roamIndex < this.roamWaypoints.length - 1) {
        this.roamPauseTimer = randomBetween(0.65, 1.35);
      } else if (this.stateTimer <= 0) {
        this.recordActionOutcome('roam_explore', true, boundsWidth, boundsHeight);
        this.chooseAutonomousAction(boundsWidth, boundsHeight);
      } else {
        this.pickNextTarget(boundsWidth, boundsHeight);
      }
      return;
    }

    if (this.stateTimer <= 0 && !this.weaveAfterTravel) {
      this.recordActionOutcome('roam_explore', true, boundsWidth, boundsHeight);
      this.chooseAutonomousAction(boundsWidth, boundsHeight);
    }
  }

  update(dt, cursorX, cursorY, boundsWidth = 1280, boundsHeight = 720, context = {}) {
    if (this.exitComplete) return;
    if (this.time > TIME_WRAP) {
      this.time %= TIME_WRAP;
    }
    if (this.eventFrontWavePhase > TWO_PI * 100) {
      this.eventFrontWavePhase %= TWO_PI;
    }

    const w = Math.max(200, boundsWidth || context.boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || context.boundsHeight || 720);
    this.idleBlend = context.idleBlend || 0;
    if (context.wakeCascadeId && context.wakeCascadeId > this.lastWakeCascadeId) {
      this.lastWakeCascadeId = context.wakeCascadeId;
      if (this.state === 'home' && (this.autonomyMode === 'rest' || this.autonomyMode === 'long_idle')) {
        this.wakeDelay = randomBetween(0.15, 0.85);
      }
    }
    if (this.wakeDelay > 0) {
      this.wakeDelay -= dt;
      if (this.wakeDelay <= 0 && this.state === 'home' && (this.autonomyMode === 'rest' || this.autonomyMode === 'long_idle')) {
        this.stateTimer = Math.min(this.stateTimer, 0.2);
      }
    }
    this.activeStickInsects = Array.isArray(context.stickInsects) ? context.stickInsects : [];
    this.activeMantis = context.mantis && !context.mantis.exitComplete ? context.mantis : null;

    this.updateCornerWebLifecycle(dt);this.updateCursorMemory(dt);
    if (this.freeTimeTimer > 0) {
  this.freeTimeTimer = Math.max(0, this.freeTimeTimer - dt);
}
const isBusyWithTaskOrFreeTime =
  this.freeTimeTimer > 0 ||
  this.state === 'scared' ||
  this.state === 'weave' ||
  Boolean(this.tangledTargetFirefly);

if (!isBusyWithTaskOrFreeTime && this.freeTimeCooldown > 0) {
  this.freeTimeCooldown = Math.max(0, this.freeTimeCooldown - dt);
}
if (this.refusedFireflies.size > 0) {
  for (const [refObj, leftSec] of this.refusedFireflies.entries()) {
    const nextLeft = leftSec - dt;
    if (nextLeft <= 0) {
      this.refusedFireflies.delete(refObj);
    } else {
      this.refusedFireflies.set(refObj, nextLeft);
    }
  }
}
    if (this.gratitudeCooldown > 0) {
      this.gratitudeCooldown = Math.max(0, this.gratitudeCooldown - dt);
    }
    if (this.gratitudeFirefly) {
      const gf = this.gratitudeFirefly;
      if (gf.isHidden || gf.isConsumed || (gf.gratitudeTimer ?? 0) <= 0) {
        this.gratitudeFirefly = null;
      } else if (
        this.state === 'home' &&
        !this.isEnteringFromEdge &&
        this.imitateAcidTimer <= 0 &&
        !this.tangledTargetFirefly
      ) {
        const ang = Math.atan2(gf.y - this.y, gf.x - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 2.8));
      }
    }

    if (this.state === 'brush_cleanup') {
      this.brushContext = context;
      const oldX = this.x;
      const oldY = this.y;
      this.time += dt * 1.45;
      const stillCleaning = this.updateBrushCleanup(dt, w, h);
      if (stillCleaning) {
        const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
        this.updateLegPhysics(dt, speedMag, this.brushPhase === 'sweep');
      }
      return;
    }

    if (this.state === 'exiting') {
      const dist = this.moveToward(
        this.exitTargetX ?? -34,
        this.exitTargetY ?? -34,
        118,
        dt,
        w,
        h,
        9.0,
        true,
        null
      );
      this.time += dt * 1.45;
      this.updateLegPhysics(dt, 118, false);
      this.updateColorTransition(dt, w, h);
      if (dist <= 6 || this.x < -28 || this.y < -28 || this.x > w + 28 || this.y > h + 28) {
        this.exitComplete = true;
      }
      return;
    }

    const t = this.temperament;
    const acidSpider = context.acidSpider || null;
    const spiderEvent = context.spiderEvent || null;
    const isMirrorDance = Boolean(spiderEvent && spiderEvent.type === 'dance' && spiderEvent.phase !== 'idle' && !this.predatorMode);
    const oldX = this.x;
    const oldY = this.y;

    if (this.state !== 'scared' && this.calmReturnBlend > 0) {
      this.calmReturnBlend = Math.max(0, this.calmReturnBlend - dt * 1.15);
    }

    this.preferences.activityRhythm.phase = normalizeAngle(
      this.preferences.activityRhythm.phase + dt * this.preferences.activityRhythm.speed
    );
    const rhythm = this.getRhythmFactor();

    if (this.curiousCooldown > 0) {
      this.curiousCooldown = Math.max(0, this.curiousCooldown - dt);
    }

    const hasCursor = cursorX > -5000 && cursorY > -5000;
    let approachingThreat = false;
    if (hasCursor && this.prevCursorX !== null && dt > 0) {
      const vx = (cursorX - this.prevCursorX) / dt;
      const vy = (cursorY - this.prevCursorY) / dt;
      this.cursorVelX = lerp(this.cursorVelX, vx, Math.min(1, dt * 14));
      this.cursorVelY = lerp(this.cursorVelY, vy, Math.min(1, dt * 14));
      this.cursorSpeed = Math.hypot(this.cursorVelX, this.cursorVelY);

      const toSpiderX = this.x - cursorX;
      const toSpiderY = this.y - cursorY;
      const dNow = Math.hypot(toSpiderX, toSpiderY);
      if (dNow > 1 && this.cursorSpeed > 40) {
        const closingProj = (this.cursorVelX * (toSpiderX / dNow) + this.cursorVelY * (toSpiderY / dNow));
        approachingThreat = closingProj > 95 && dNow <= this.scareEnterRadius * 1.45;
      }
    } else {
      this.cursorVelX = 0;
      this.cursorVelY = 0;
      this.cursorSpeed = 0;
    }
    this.prevCursorX = hasCursor ? cursorX : null;
    this.prevCursorY = hasCursor ? cursorY : null;

    const distToCursor = hasCursor ? Math.hypot(cursorX - this.x, cursorY - this.y) : Infinity;
    if (this.stillCursorIgnoreTimer > 0) {
      this.stillCursorIgnoreTimer = Math.max(0, this.stillCursorIgnoreTimer - dt);
    }
    if (hasCursor && this.cursorSpeed < 18) {
      this.stationaryCursorTimer = Math.min(12, (this.stationaryCursorTimer || 0) + dt);
    } else {
      this.stationaryCursorTimer = 0;
      if (this.cursorSpeed >= 35) {
        this.stillCursorIgnoreTimer = 0;
      }
    }

    const fastCursorThreat =
      !this.isEnteringFromEdge &&
      hasCursor &&
      distToCursor <= this.scareEnterRadius * 1.3 &&
      this.cursorSpeed > 310 * (1.2 - t.fearfulness * 0.5);

    const ignoreStationaryProximity = this.stationaryCursorTimer >= 2.2 || this.stillCursorIgnoreTimer > 0;
    const passiveProximityThreat = !ignoreStationaryProximity && distToCursor <= this.scareEnterRadius;

    // Во время «Зеркального танца» или когда курсор давно стоит неподвижно — не пугаем Домовика бесконечно
    if (!isMirrorDance && !this.isEnteringFromEdge && this.state !== 'scared' && (passiveProximityThreat || fastCursorThreat || approachingThreat)) {
      this.enterState(
        'scared',
        w,
        h,
        {
          threatX: cursorX,
          threatY: cursorY,
          approachingThreat
        },
        context
      );
    }

    if (this.state !== 'scared' && this.updateSpiderEventBehavior(dt, w, h, spiderEvent, acidSpider)) {
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateLegPhysics(dt, speedMag, false);
      this.updateColorTransition(dt, w, h);
      return;
    }

    // Мирная мульти-сцена: мягкий поворот и жест из DIALOGUE_GESTURES
    const cozy = context.cozyScene;
    if (
      cozy &&
      cozy.gentleSpider === this &&
      cozy.gentleGesture &&
      !this.isEnteringFromEdge &&
      !this.predatorMode &&
      this.state !== 'scared'
    ) {
      const ang = Math.atan2(cozy.focusY - this.y, cozy.focusX - this.x);
      this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 5.2));
      this.time += dt * 1.1;
      this.eventGestureType = cozy.gentleGesture;
      this.eventGesturePhase = clamp(cozy.gestureProgress ?? 0, 0, 1);
      const s = Math.sin(this.eventGesturePhase * Math.PI);
      if (this.eventGestureType === 'sway') {
        const sway = Math.sin(this.eventGesturePhase * Math.PI * 2) * 6.0;
        this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, -Math.sin(this.heading) * sway, Math.min(1, dt * 8));
        this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, Math.cos(this.heading) * sway, Math.min(1, dt * 8));
        this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.22 * s, Math.min(1, dt * 8));
      } else if (this.eventGestureType === 'bow') {
        const fwd = s * 6.5;
        this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, Math.cos(this.heading) * fwd, Math.min(1, dt * 8));
        this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, Math.sin(this.heading) * fwd, Math.min(1, dt * 8));
        this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.3 * s, Math.min(1, dt * 8));
      } else {
        this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, 0, Math.min(1, dt * 7));
        this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, 0, Math.min(1, dt * 7));
        this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.78 * s, Math.min(1, dt * 10));
      }
      this.eventFrontWavePhase = this.eventGesturePhase * Math.PI * 4;
      this.updateLegPhysics(dt, 0, false);
      this.updateColorTransition(dt, w, h);
      return;
    }

    // Ответная реакция на общение с Регентом (social_spider)
    const mantis = context.mantis;
    if (
      !isMirrorDance &&
      !this.isEnteringFromEdge &&
      !this.predatorMode &&
      this.state !== 'scared' &&
      mantis &&
      !mantis.exitComplete &&
      mantis.state === 'social_spider' &&
      mantis.socialPartner === this
    ) {
      const angToMantis = Math.atan2(mantis.y - this.y, mantis.x - this.x);
      const dxM = this.x - mantis.x;
      const dyM = this.y - mantis.y;
      const distM = Math.hypot(dxM, dyM);
      const socialMinDist = this.mantisClearanceRadius + 18;
      if (distM < socialMinDist - 2) {
        const nx = distM > 0.001 ? dxM / distM : -Math.cos(angToMantis);
        const ny = distM > 0.001 ? dyM / distM : -Math.sin(angToMantis);
        const overlap = socialMinDist - distM;
        const stepBack = Math.min(overlap * Math.min(1, dt * 4.5), 68 * dt);
        this.x = clamp(this.x + nx * stepBack, this.margin, Math.max(this.margin + 10, w - this.margin));
        this.y = clamp(this.y + ny * stepBack, this.margin, heightSafe(h, this.margin));
      }

      this.heading = normalizeAngle(this.heading + normalizeAngle(angToMantis - this.heading) * Math.min(1, dt * 6.0));
      this.time += dt * 1.15;
      this.eventGestureType = 'wave_both';
      this.eventFrontWavePhase += dt * 5.8;
      this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.72, Math.min(1, dt * 8));
      this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, 0, Math.min(1, dt * 8));
      this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, 0, Math.min(1, dt * 8));

      const socialSpeedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateLegPhysics(dt, socialSpeedMag, false);
      this.updateColorTransition(dt, w, h);
      return;
    }

    this.clearSpiderEventAnim(dt);

    // Реакция на запугивание жука-оленя: повернуться посмотреть -> убежать
    if (this.stagReactCooldown > 0) {
      this.stagReactCooldown = Math.max(0, this.stagReactCooldown - dt);
    }
    if (!isMirrorDance && !this.isEnteringFromEdge && this.state !== 'scared') {
      if (this.stagLookTimer > 0 && this.stagThreatSource && !this.stagThreatSource.exitComplete) {
        this.stagLookTimer = Math.max(0, this.stagLookTimer - dt);
        const ang = Math.atan2(this.stagThreatSource.y - this.y, this.stagThreatSource.x - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 8.5));
        this.time += dt * 1.1;

        if (this.stagLookTimer <= 0) {
          const threatX = this.stagThreatSource.x;
          const threatY = this.stagThreatSource.y;
          this.stagThreatSource = null;
          this.stagReactCooldown = randomBetween(10, 18);
          this.enterState('scared', w, h, { threatX, threatY, approachingThreat: true }, context);
        }

        this.updateLegPhysics(dt, 0, false);
        this.updateColorTransition(dt, w, h);
        return;
      } else if (this.stagReactCooldown <= 0 && Array.isArray(context.stagBeetles) && context.stagBeetles.length > 0) {
        let threateningBeetle = null;
        for (let i = 0; i < context.stagBeetles.length; i += 1) {
          const b = context.stagBeetles[i];
          if (
            b &&
            !b.exitComplete &&
            b.state === 'threat_display' &&
            (b.threatTargetSpider === this || Math.hypot(b.x - this.x, b.y - this.y) <= 175)
          ) {
            threateningBeetle = b;
            break;
          }
        }
        if (threateningBeetle) {
          this.stagThreatSource = threateningBeetle;
          this.stagLookTimer = randomBetween(0.45, 0.75);
        }
      }
    } else {
      this.stagLookTimer = 0;
      this.stagThreatSource = null;
    }

// Реакция на 3 взмаха по своей паутине — подбегаем проверить сеть
 if (
      !this.isEnteringFromEdge &&
      !this.predatorMode &&
      this.state !== 'scared' &&
      this.state !== 'weave' &&
      Array.isArray(context.webPulses) &&
      context.webPulses.length > 0
    ) {
      let myPulse = null;
      for (let i = 0; i < context.webPulses.length; i += 1) {
        const p = context.webPulses[i];
        if (p && !p.handledBySpider && p.owner === 'gentle_spider') {
          myPulse = p;
          break;
        }
      }
      if (myPulse) {
     myPulse.handledBySpider = true;
     this.enterState('explore', w, h, {
       mode: 'prowl_home',
       forcedTarget: { x: myPulse.x, y: myPulse.y }
     });
   }
 }

    if (!this.isEnteringFromEdge && this.state === 'home' && this.autonomyMode !== 'long_idle' && this.curiousCooldown <= 0 && t.curiosity >= 0.42) {
      if (hasCursor && distToCursor > this.scareEnterRadius * 1.15 && distToCursor < 190 + t.curiosity * 90 && this.cursorSpeed < 160) {
        const ang = Math.atan2(cursorY - this.y, cursorX - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * (2.5 + t.curiosity * 3)));
      }
    }

    // Лёгкий сдвиг внимания на проплывающего рядом Провідника (редким тиком)
    if (!this.isEnteringFromEdge && !this.predatorMode && this.state === 'home' && this.autonomyMode !== 'long_idle') {
      this.attentionCheckTimer -= dt;
      if (this.attentionCheckTimer <= 0) {
        this.attentionCheckTimer = randomBetween(0.42, 0.62);
        this.attentionCentipede = null;
        if (Array.isArray(context.centipedes)) {
          let bestD = 230;
          for (let i = 0; i < context.centipedes.length; i += 1) {
            const c = context.centipedes[i];
            if (!c || c.exitComplete || c.isEntering || c.isExiting) continue;
            const d = Math.hypot(c.x - this.x, c.y - this.y);
            if (d < bestD) {
              bestD = d;
              this.attentionCentipede = c;
            }
          }
        }
      }
      if (this.attentionCentipede && !this.attentionCentipede.exitComplete && Math.hypot(this.attentionCentipede.x - this.x, this.attentionCentipede.y - this.y) <= 250) {
        const angC = Math.atan2(this.attentionCentipede.y - this.y, this.attentionCentipede.x - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(angC - this.heading) * Math.min(1, dt * 1.4));
      }
    }

    const handledByFireflyTask = this.updateFireflyCommunication(dt, w, h, context);

    if (!handledByFireflyTask) {
      const handledByMothAttention = this.updateCustomWebMothAttention(dt, w, h, context);

      const activitySpeedFactor = (0.82 + t.activity * 0.34 + rhythm * 0.08) * (1 - this.calmReturnBlend * 0.25);
      const speedMultiplier =
        this.state === 'scared'
          ? 2.2 + t.fearfulness * 0.4
          : this.isEnteringFromEdge || this.state === 'explore' || this.state === 'return_home' || handledByMothAttention
          ? 1.25 * activitySpeedFactor
          : 1.0 * activitySpeedFactor;

      this.time += dt * speedMultiplier;
      this.turnRateActual = 0;

      if (!handledByMothAttention) {
        if (this.state === 'scared') {
          this.updateScaredState(dt, hasCursor, cursorX, cursorY, distToCursor, w, h);
        } else if (this.state === 'home') {
          this.updateHomeState(dt, w, h, acidSpider);
        } else if (this.state === 'explore') {
          this.updateExploreState(dt, w, h, acidSpider);
        } else if (this.state === 'weave') {
          if (!this.customWeb || !this.customWeb.active) {
            this.chooseAutonomousAction(w, h);
          } else {
            const distToWeb = Math.hypot(this.customWeb.centerX - this.x, this.customWeb.centerY - this.y);
            const isAtWeb = distToWeb <= this.getCustomWebRadius() + 28;
            const wp = this.customWeb.waypoints[this.customWeb.waypointIndex];

            if (isAtWeb) {
              this.stateTimer -= dt;
              const weaveStep = (0.12 + t.activity * 0.06 + t.patience * 0.04) * (1 + rhythm * 0.1);
              this.customWeb.progress = Math.min(1, this.customWeb.progress + dt * weaveStep);
            }

            const weaveMoveSpeed = isAtWeb ? 34 + t.activity * 12 : 72 + t.activity * 24;
            if (wp) {
              const dist = this.moveToward(wp.x, wp.y, weaveMoveSpeed, dt, w, h, 6.8, false, acidSpider);
              if (dist <= 6 && this.customWeb.waypointIndex < this.customWeb.waypoints.length - 1) {
                this.customWeb.waypointIndex += 1;
              }
            } else if (!isAtWeb) {
              this.moveToward(this.customWeb.centerX, this.customWeb.centerY, weaveMoveSpeed, dt, w, h, 6.8, false, acidSpider);
            }

            if (this.customWeb.progress >= 1 || (isAtWeb && this.stateTimer <= 0 && t.patience < 0.45)) {
              this.recordActionOutcome('weave', this.customWeb.progress >= 0.85, w, h);
              if (Math.random() < 0.45 + t.curiosity * 0.25) {
                this.chooseAutonomousAction(w, h);
              } else {
                this.enterState('return_home', w, h);
              }
            }
          }
        } else if (this.state === 'return_home') {
          const returnSpeed = (72 + t.activity * 24 + t.caution * 14) * (1 + rhythm * 0.1) * (1 - this.calmReturnBlend * 0.3);
          const dist = this.moveToward(this.homeX, this.homeY, returnSpeed, dt, w, h, 7.5, false, acidSpider);
          if (dist <= 8) {
            const mode = Math.random() < 0.45 ? 'inspect_home_web' : 'rest';
            this.enterState('home', w, h, { mode });
          }
        }
      }
    } else {
      const taskRate = this.consumeAnimTimer > 0 ? 0.65 : 1.1;
      this.time += dt * (taskRate + t.activity * 0.25);
    }

    const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
    this.updateLegPhysics(dt, speedMag, false);
    this.updateColorTransition(dt, w, h);
  }

  drawWeb(ctx, webEnv = {}) {
    if (this.exitComplete) return;
    drawCornerWeb(ctx, this.cornerWeb, webEnv);
    drawCustomWeb(ctx, this.customWeb, webEnv);
  }

  draw(ctx, options = {}) {
    if (this.exitComplete) return;
    if (!options.skipWebs) {
      this.drawWeb(ctx);
    }

    const cs = this.colorState;
    const bodyColor = hslToString(cs.bodyH, cs.bodyS, cs.bodyL);
    const legColor = hslToString(cs.legH, cs.legS, cs.legL);
    const bootColor = hslToString(cs.bootH, cs.bootS, cs.bootL);
    const highlightColor = hslToString(cs.hiH, cs.hiS, cs.hiL, cs.hiA);
    const eyeColor = hslToString(cs.eyeH, cs.eyeS, cs.eyeL);
    const pupilColor = hslToString(cs.bodyH, cs.bodyS, Math.max(5, cs.bodyL - 4));

    const bodyX = this.x + this.eventBodyOffsetX;
    const bodyY = this.y + this.eventBodyOffsetY;
    const waveAmt = this.eventFrontWaveAmount || 0;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const legCount = this.legConfigs.length;
    for (let i = 0; i < legCount; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];
      const hipWorld = this.localToWorld(cfg.hipX, cfg.hipY, bodyX, bodyY, this.heading, _spiderPtA);
      let liftedFootX = leg.footX;
      let liftedFootY = leg.footY - leg.liftHeight;

      // Волнообразные жесты и танец передними лапками (i = 0 левая, i = 1 правая)
      if (waveAmt > 0.02 && i < 2) {
        const gType = this.eventGestureType;
        const allowLeg =
          gType === 'wave_left' ? i === 0 :
          gType === 'wave_right' ? i === 1 :
          true;
        if (allowLeg) {
          const legPhase = this.eventFrontWavePhase + (gType === 'dance_wave' ? i * Math.PI * 0.85 : i * 0.7);
          const waveX = Math.sin(legPhase) * 11 * waveAmt * cfg.side;
          const waveY = Math.cos(legPhase) * 9 * waveAmt;
          const lift = (0.5 + 0.5 * Math.sin(legPhase)) * 16 * waveAmt;
          const targetPt = this.localToWorld(
            cfg.hipX + cfg.side * (cfg.spreadOut * 0.72) + waveX,
            cfg.hipY + cfg.forwardPull * 1.12 + waveY,
            bodyX,
            bodyY,
            this.heading,
            _spiderPtB
          );
          liftedFootX = lerp(liftedFootX, targetPt.x, waveAmt);
          liftedFootY = lerp(liftedFootY, targetPt.y - lift, waveAmt);
        }
      }

      const bendSign = cfg.side === 1 ? -1 : 1;
      const joint = solveJoint(hipWorld.x, hipWorld.y, liftedFootX, liftedFootY, cfg.seg1, cfg.seg2, bendSign);

      const pt = _spiderLegPts[i];
      pt.hx = hipWorld.x;
      pt.hy = hipWorld.y;
      pt.cx = (hipWorld.x + joint.jointX) * 0.5;
      pt.cy = (hipWorld.y + joint.jointY) * 0.5 - 1.4;
      pt.jx = joint.jointX;
      pt.jy = joint.jointY;
      pt.bx = joint.jointX + (liftedFootX - joint.jointX) * 0.74;
      pt.by = joint.jointY + (liftedFootY - joint.jointY) * 0.74;
      pt.fx = liftedFootX;
      pt.fy = liftedFootY;
    }

    // 1. Все 8 основных сегментов лап за 1 вызов
    ctx.strokeStyle = legColor;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _spiderLegPts[i];
      ctx.moveTo(p.hx, p.hy);
      ctx.quadraticCurveTo(p.cx, p.cy, p.jx, p.jy);
      ctx.lineTo(p.bx, p.by);
    }
    ctx.stroke();

    // 2. Все 8 кончиков лап («сапожков») за 1 вызов без создания градиентов
    ctx.strokeStyle = bootColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _spiderLegPts[i];
      ctx.moveTo(p.bx, p.by);
      ctx.lineTo(p.fx, p.fy);
    }
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(bodyX, bodyY);
    ctx.rotate(this.heading - Math.PI * 0.5);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = legColor;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-1.3, 7.6);
    ctx.quadraticCurveTo(-2.1, 9.2, -1.3, 10.5);
    ctx.moveTo(1.3, 7.6);
    ctx.quadraticCurveTo(2.1, 9.2, 1.3, 10.5);
    ctx.stroke();

    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, -7.8, 5.3, 8.8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = highlightColor;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(-1.0, -8.6, 2.2, 4.8, -0.15, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -12.2);
    ctx.lineTo(0, -4.0);
    ctx.stroke();

    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, 3.8, 4.2, 5.1, 0, 0, Math.PI * 2);
    ctx.fill();

    const eyeR = 1.45;
    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.arc(-1.55, 7.2, eyeR, 0, TWO_PI);
    ctx.moveTo(1.55 + eyeR, 7.2);
    ctx.arc(1.55, 7.2, eyeR, 0, TWO_PI);
    ctx.fill();

    const pupilR = eyeR * 0.48;
    const pupilY = 7.2 + eyeR * 0.14;
    ctx.fillStyle = pupilColor;
    ctx.beginPath();
    ctx.arc(-1.55, pupilY, pupilR, 0, TWO_PI);
    ctx.moveTo(1.55 + pupilR, pupilY);
    ctx.arc(1.55, pupilY, pupilR, 0, TWO_PI);
    ctx.fill();

    const glintR = eyeR * 0.2;
    const glintY = 7.2 - eyeR * 0.28;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(-1.55 - eyeR * 0.28, glintY, glintR, 0, TWO_PI);
    ctx.moveTo(1.55 - eyeR * 0.28 + glintR, glintY);
    ctx.arc(1.55 - eyeR * 0.28, glintY, glintR, 0, TWO_PI);
    ctx.fill();

    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.arc(-3.1, 6.1, 0.72, 0, Math.PI * 2);
    ctx.arc(3.1, 6.1, 0.72, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

module.exports = Spider;