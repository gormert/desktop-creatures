const {
  GENTLE_CUSTOM_WEB_BASE_RADIUS,
  clamp,
  randomBetween,
  lerp,
  heightSafe,
  normalizeAngle,
  solveJoint,
  spawnWebBreakDebris,
  spawnCocoonWebDebris
} = require('./utils.js');
const {
  createPredatorWeb,
  drawHunterCocoons,
  drawHunterWebs
} = require('./hunter_webs.js');


const PERSONALITY_ARCHETYPES = {
  aggressive: {
    label: 'aggressive',
    aggression: 0.90,
    vigilance: 0.55,
    impulsivity: 0.65,
    ambush: 0.30,
    curiosity: 0.50
  },
  vigilant: {
    label: 'vigilant',
    aggression: 0.50,
    vigilance: 0.92,
    impulsivity: 0.35,
    ambush: 0.55,
    curiosity: 0.60
  },
  impulsive: {
    label: 'impulsive',
    aggression: 0.70,
    vigilance: 0.50,
    impulsivity: 0.92,
    ambush: 0.20,
    curiosity: 0.65
  },
  ambush: {
    label: 'ambush',
    aggression: 0.65,
    vigilance: 0.75,
    impulsivity: 0.30,
    ambush: 0.92,
    curiosity: 0.35
  },
  explorer: {
    label: 'explorer',
    aggression: 0.40,
    vigilance: 0.60,
    impulsivity: 0.55,
    ambush: 0.25,
    curiosity: 0.92
  }
};

const ARCHETYPE_KEYS = Object.keys(PERSONALITY_ARCHETYPES);
const ARCHETYPE_FLASH_RGB = {
  aggressive: [255, 58, 44],
  vigilant: [255, 198, 56],
  impulsive: [255, 118, 34],
  ambush: [242, 230, 128],
  explorer: [42, 232, 138]
};
const MAX_HUNTER_WEBS = 3;
const AUTO_HUNT_HOLE_THRESHOLD = 10;

let hunterAuraSprite = null;

function getHunterAuraSprite() {
  if (hunterAuraSprite || typeof document === 'undefined') return hunterAuraSprite;
  const size = 64;
  const half = size * 0.5;
  const r = half - 4;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const sctx = canvas.getContext('2d');
  const grad = sctx.createRadialGradient(half, half, 2, half, half, r);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.09)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sctx.fillStyle = grad;
  sctx.beginPath();
  sctx.arc(half, half, r, 0, Math.PI * 2);
  sctx.fill();
  hunterAuraSprite = canvas;
  return hunterAuraSprite;
}

const _marksByMoth = new Map();
const _cPrim = [0, 0, 0];
const _cSec = [0, 0, 0];
const _cTmp = [0, 0, 0];
const _legPts = Array.from({ length: 8 }, () => ({ hx: 0, hy: 0, jx: 0, jy: 0, fx: 0, fy: 0 }));
const VEIN_ROWS = [-4.3, -1.3, 1.7, 4.4];
const SIX_RED_EYES = [
  [-1.4, 9.8, 1.25],
  [1.4, 9.8, 1.25],
  [-3.1, 8.8, 1.0],
  [3.1, 8.8, 1.0],
  [-4.2, 7.2, 0.85],
  [4.2, 7.2, 0.85]
];
const TWO_PI = Math.PI * 2;
const TIME_WRAP = TWO_PI * 10000;
const _hunterPtA = { x: 0, y: 0 };
const _hunterPtB = { x: 0, y: 0 };
const _hunterRepelAccum = { pushX: 0, pushY: 0, maxOverlap: 0 };

function accumHunterRepel(out, x, y, ox, oy, minR, weight, fallbackAng) {
  const dx = x - ox;
  const dy = y - oy;
  const dist = Math.hypot(dx, dy);
  const overlap = minR - dist;
  if (overlap > 2) {
    const nx = dist > 0.001 ? dx / dist : Math.cos(fallbackAng);
    const ny = dist > 0.001 ? dy / dist : Math.sin(fallbackAng);
    const k = clamp((overlap - 2) / 24, 0, 1) * weight;
    out.pushX += nx * k;
    out.pushY += ny * k;
    if (overlap > out.maxOverlap) out.maxOverlap = overlap;
    return true;
  }
  return false;
}

function mixRgb3(out, r1, g1, b1, r2, g2, b2, t) {
  const k = clamp(t, 0, 1);
  out[0] = r1 + (r2 - r1) * k;
  out[1] = g1 + (g2 - g1) * k;
  out[2] = b1 + (b2 - b1) * k;
}

function mixRgbInPlace(target, src, t) {
  const k = clamp(t, 0, 1);
  target[0] += (src[0] - target[0]) * k;
  target[1] += (src[1] - target[1]) * k;
  target[2] += (src[2] - target[2]) * k;
}

function rgbToStr(arr) {
  return `rgb(${Math.round(arr[0])}, ${Math.round(arr[1])}, ${Math.round(arr[2])})`;
}

class RealisticSpider {
  constructor(options = {}) {
    this.id = 'realistic_spider';
    this.margin = options.margin ?? 14;
    this.baseAggroRadius = options.aggroRadius ?? 92;
    this.baseDeaggroRadius = options.deaggroRadius ?? 138;
    this.standoffDistance = options.standoffDistance ?? 68;
    this.hitRadius = options.hitRadius ?? 50;
    this.gentleClearanceRadius = options.gentleClearanceRadius ?? 46;
    this.stickClearanceRadius = options.stickClearanceRadius ?? 110;
    this.mantisClearanceRadius = options.mantisClearanceRadius ?? 92;
    this.activeStickInsects = [];
    this.crystalTrapTimer = 0;
    this.crystalEscapeTimer = 0;
    this.crystalEscapeX = 0;
    this.crystalEscapeY = 0;

    this.temperament = {
      aggression: 0.6,
      vigilance: 0.6,
      impulsivity: 0.5,
      ambush: 0.4,
      curiosity: 0.6
    };
    this.archetype = 'aggressive';
    this.aggroRadius = this.baseAggroRadius;
    this.deaggroRadius = this.baseDeaggroRadius;
    this.paletteRate = 1.35;

    const initW = Math.max(200, options.boundsWidth ?? 1280);
    const initH = Math.max(200, options.boundsHeight ?? 720);

    this.x = clamp(initW * 0.82, this.margin + 20, Math.max(this.margin + 40, initW - this.margin - 20));
    this.y = clamp(initH * 0.78, this.margin + 20, Math.max(this.margin + 40, initH - this.margin - 20));
    this.targetX = this.x;
    this.targetY = this.y;
    this.heading = -Math.PI * 0.75;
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

    // Параметры анимации совместных событий с Домовиком
    this.eventBodyOffsetX = 0;
    this.eventBodyOffsetY = 0;
    this.eventFrontWaveAmount = 0;
    this.eventFrontWavePhase = 0;
    this.eventGestureType = null;
    this.eventGesturePhase = 0;

    this.legConfigs = [
      { side: -1, hipX: -4.2, hipY: 7.5, forwardPull: 28, spreadOut: 16, seg1: 22, seg2: 21, stepThreshold: 14.5, stepRate: 8.8, phase: 0.2, freq: 3.1, isFront: true },
      { side: 1, hipX: 4.2, hipY: 7.5, forwardPull: 28, spreadOut: 16, seg1: 22, seg2: 21, stepThreshold: 17.5, stepRate: 7.6, phase: 2.1, freq: 2.7, isFront: true },
      { side: -1, hipX: -4.8, hipY: 3.5, forwardPull: 16, spreadOut: 24, seg1: 19, seg2: 18, stepThreshold: 16.0, stepRate: 8.2, phase: 4.3, freq: 3.5, isFront: true },
      { side: 1, hipX: 4.8, hipY: 3.5, forwardPull: 16, spreadOut: 24, seg1: 19, seg2: 18, stepThreshold: 13.8, stepRate: 9.2, phase: 1.1, freq: 2.9, isFront: true },
      { side: -1, hipX: -4.6, hipY: -1.5, forwardPull: 2, spreadOut: 25, seg1: 18, seg2: 17, stepThreshold: 18.2, stepRate: 7.4, phase: 3.4, freq: 2.4, isFront: false },
      { side: 1, hipX: 4.6, hipY: -1.5, forwardPull: 2, spreadOut: 25, seg1: 18, seg2: 17, stepThreshold: 15.2, stepRate: 8.5, phase: 5.2, freq: 3.3, isFront: false },
      { side: -1, hipX: -3.8, hipY: -5.8, forwardPull: -16, spreadOut: 22, seg1: 21, seg2: 19, stepThreshold: 16.8, stepRate: 7.9, phase: 0.9, freq: 2.6, isFront: false },
      { side: 1, hipX: 3.8, hipY: -5.8, forwardPull: -16, spreadOut: 22, seg1: 21, seg2: 19, stepThreshold: 19.0, stepRate: 7.1, phase: 2.8, freq: 3.0, isFront: false }
    ];

    this.legs = this.legConfigs.map((cfg) => {
      const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, 0, 0, 0);
      return {
        footX: ideal.x,
        footY: ideal.y,
        startX: ideal.x,
        startY: ideal.y,
        goalX: ideal.x,
        goalY: ideal.y,
        arcSide: randomBetween(-3.5, 3.5),
        stepping: false,
        stepProgress: 0,
        liftHeight: 0
      };
    });

    this.webs = [];
    this.activeWeb = null;
    this.pendingWeb = null;
    this.pendingWebTimer = 0;
    this.resumingPendingWeb = false;
    this.inspectingWeb = null;
    this.webInspectTimer = 0;

    this.preyMoth = null;
    this.huntWindupTimer = 0;
    this.activeCocoon = null;
    this.cocoons = [];
    this.lastDamageMarks = null;
    this.huntColorBlend = 0;
    this.curiosityGreenBlend = 0;
    this.ambushYellowBlend = 0;
    this.autoHuntCooldown = 0;
    this.mothScanTimer = 0;

    this.state = 'prowl';
    this.previousState = 'prowl';
    this.stateTimer = 2.6;

    this.ambushStillTimer = 0;
    this.impulseCooldown = 0;
    this.impulseBurstTimer = 0;
    this.runLungeTimer = 0;
    this.runLungeDuration = 0.28;
    this.runLungeCooldown = randomBetween(1.4, 2.8);
    this.scoutPauseTimer = 0;
    this.threatDisplayTimer = 0;

    this.cursorReaction = 'threat';
    this.cursorReactionTimer = 0;
    this.cursorReactionCount = 0;
    this.cursorMaxReactions = 3 + Math.floor(Math.random() * 2);
    this.cursorIgnoreCooldown = 0;
    this.lastCursorX = null;
    this.lastCursorY = null;
    this.cursorMovedSinceReaction = false;
    this.orbitDirection = Math.random() < 0.5 ? -1 : 1;
    this.provocationSurgeTimer = 0;
    this.provocationCooldown = 0;
    this.irritationPhase = 0;
    this.irritationPulse = 0;
    this.abdomenSway = 0;

    this.lockedSpotX = null;
    this.lockedSpotY = null;
    this.cursorApproachTimer = 0;
    this.weightShift = 0;
    this.runSurge = 0;
    this.currentSpeed = 0;

    this.isClicked = false;
    this.holdBehavior = 'watch'; // 'watch' | 'crouch' | 'curious' | 'threat'
    this.holdBehaviorTimer = 0;
    this.archetypeClickCount = 0;
    this.archetypeFlashTimer = 0;
    this.archetypeFlashRgb = ARCHETYPE_FLASH_RGB.aggressive;

    // Новые состояния и бленды окрасов
    this.groomTimer = 0;
    this.groomCooldown = randomBetween(14, 24);
    this.groomPhase = 0;
    this.groomBlend = 0; // спокойный оливково-серый при чистке лапок
    this.webTugBlend = 0; // бирюзово-зелёный при подтягивании нитей
    this.webAmbushTimer = 0;
    this.webAmbushWeb = null;
    this.inspectHoleTarget = null;
    this.inspectHoleTimer = 0;
    this.inspectHoleCooldown = randomBetween(12, 22);
    this.inspectHoleOrbitDir = 1;
    this.webTugRepositioned = false;

    this.time = randomBetween(0, 10);

    // Ответная угрожающая стойка на жука-оленя
    this.stagStanceTimer = 0;
    this.stagThreatSource = null;
    this.stagReactCooldown = 0;

    this.rollPersonality(options.archetype || null);
  }

  clearPreyTarget() {
    if (this.preyMoth) {
      if (this.preyMoth.state === 'targeted') {
        this.preyMoth.state = 'flutter';
      }
      this.preyMoth = null;
    }
    this.huntWindupTimer = 0;
    this.threatDisplayTimer = 0;
    this.provocationSurgeTimer = 0;
  }

  clearProwlSubstates(keepInspectingWeb = false) {
    this.groomTimer = 0;
    this.webInspectTimer = 0;
    this.webAmbushTimer = 0;
    this.webAmbushWeb = null;
    this.inspectHoleTarget = null;
    this.inspectHoleTimer = 0;
    this.webTugRepositioned = false;
    this.scoutPauseTimer = 0;
    this.ambushStillTimer = 0;
    if (!keepInspectingWeb) {
      this.inspectingWeb = null;
    }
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
    this.lockedSpotX = null;
    this.lockedSpotY = null;
    this.cursorReactionTimer = 0;
    this.runLungeTimer = 0;
    this.runSurge = 0;
    this.currentSpeed = 0;
    this.clearPreyTarget();
    this.clearProwlSubstates();
    this.clearSpiderEventAnim(0);
  }

  cancelExitAndResume(boundsWidth = 1280, boundsHeight = 720, context = {}) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    const safeH = heightSafe(h, this.margin);
    const maxW = Math.max(this.margin + 10, w - this.margin);

    this.resetExitAndCleanupState();

    const prevX = this.x;
    const prevY = this.y;
    this.x = clamp(this.x, this.margin, maxW);
    this.y = clamp(this.y, this.margin, safeH);
    this.constrainPosition(w, h, context, false);
    if (Math.hypot(this.x - prevX, this.y - prevY) > 4) {
      this.snapLegsToCurrentPose();
    }

    this.enterState('prowl', w, h, null, null, context);
  }

  isMothValidTarget(moth, activeMoths = null, mantis = null) {
    if (!moth || typeof moth !== 'object') return false;
    if (moth._sceneSlotLock) return false;
    if (moth.isHidden || moth.isCaught || moth.isEntering || moth.isExiting || moth.exitComplete) return false;
    if (moth.state === 'cocooned' || moth.state === 'eliminated') return false;
    if (mantis && !mantis.exitComplete && (mantis.targetMoth === moth || mantis.caughtMoth === moth)) {
      return false;
    }
    if (typeof moth.x !== 'number' || typeof moth.y !== 'number') return false;
    if (Number.isNaN(moth.x) || Number.isNaN(moth.y)) return false;
    if (Array.isArray(activeMoths)) {
      if (activeMoths.length === 0 || !activeMoths.includes(moth)) {
        return false;
      }
    }
    return true;
  }

  snapLegsToCurrentPose() {
    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const ideal = this.computeIdealFoot(this.legConfigs[i], this.x, this.y, this.heading, 0, 0, 0, 0, _hunterPtA);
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

  enterFromEdge(boundsWidth = 1280, boundsHeight = 720, corner = 'bottom-right') {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    this.resetExitAndCleanupState();
    this.isEnteringFromEdge = true;
    this.state = 'prowl';
    this.previousState = 'prowl';

    const spot = this.getFavoriteCornerTarget(w, h);
    if (corner === 'top-left') {
      this.x = -18;
      this.y = -18;
    } else if (corner === 'top-right') {
      this.x = w + 18;
      this.y = -18;
    } else if (corner === 'bottom-left') {
      this.x = -18;
      this.y = h + 18;
    } else {
      this.x = w + 18;
      this.y = h + 18;
    }

    this.targetX = spot.x;
    this.targetY = spot.y;
    this.heading = Math.atan2(this.targetY - this.y, this.targetX - this.x);
    this.snapLegsToCurrentPose();
  }

  beginExitToEdge(boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    this.resetExitAndCleanupState();
    this.isClicked = false;
    this.state = 'exiting';

    const candidates = [
      { x: w + 34, y: h + 34 },
      { x: w + 34, y: clamp(this.y, 20, h - 20) },
      { x: clamp(this.x, 20, w - 20), y: h + 34 },
      { x: -34, y: clamp(this.y, 20, h - 20) },
      { x: clamp(this.x, 20, w - 20), y: -34 }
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

  updateSpiderEventBehavior(dt, boundsWidth, boundsHeight, spiderEvent, gentleSpider) {
    if (!spiderEvent || spiderEvent.phase === 'idle' || this.isEnteringFromEdge || this.isClicked) {
      this.clearSpiderEventAnim(dt);
      return false;
    }
   if (this.state === 'weave') {
      this.rememberInterruptedWeb();
      this.state = 'prowl';
    }
    this.clearProwlSubstates();

    const partnerX = gentleSpider ? gentleSpider.x : spiderEvent.centerX;
    const partnerY = gentleSpider ? gentleSpider.y : spiderEvent.centerY;
    const facePartner = () => {
      const ang = Math.atan2(partnerY - this.y, partnerX - this.x);
      this.turnTowardAngle(ang, 7.5, dt);
    };

    if (spiderEvent.type === 'dialogue') {
      facePartner();
      this.time += dt * 1.15;
      this.curiosityGreenBlend = lerp(this.curiosityGreenBlend, 0.72, Math.min(1, dt * 4.5));
      this.huntColorBlend = lerp(this.huntColorBlend, 0, Math.min(1, dt * 5));

      const isSpeaking = spiderEvent.speaker === 'acid';
      if (isSpeaking && spiderEvent.activeGesture) {
        this.eventGestureType = spiderEvent.activeGesture;
        this.eventGesturePhase = clamp(spiderEvent.gestureProgress ?? 0, 0, 1);
        const s = Math.sin(this.eventGesturePhase * Math.PI);
        if (this.eventGestureType === 'sway') {
          const sway = Math.sin(this.eventGesturePhase * Math.PI * 2) * 7.0;
          const perpX = -Math.sin(this.heading);
          const perpY = Math.cos(this.heading);
          this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, perpX * sway, Math.min(1, dt * 10));
          this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, perpY * sway, Math.min(1, dt * 10));
          this.weightShift = lerp(this.weightShift, Math.sin(this.eventGesturePhase * Math.PI * 2) * 0.4, Math.min(1, dt * 10));
          this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.25 * s, Math.min(1, dt * 10));
        } else if (this.eventGestureType === 'bow') {
          const fwd = Math.sin(this.eventGesturePhase * Math.PI) * 7.0;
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
        this.weightShift = lerp(this.weightShift, 0, Math.min(1, dt * 6));
        this.clearSpiderEventAnim(dt);
      }
      return true;
    }

    if (spiderEvent.type === 'shared_thread') {
      this.time += dt * 1.25;
      this.curiosityGreenBlend = lerp(this.curiosityGreenBlend, 0.65, Math.min(1, dt * 4));
      this.huntColorBlend = lerp(this.huntColorBlend, 0, Math.min(1, dt * 5));

      if (spiderEvent.phase === 'approach') {
        this.clearSpiderEventAnim(dt);
        this.moveToward(spiderEvent.acidPos.x, spiderEvent.acidPos.y, 82, dt, boundsWidth, boundsHeight, 7.5, { gentleSpider });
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
        this.moveToward(spiderEvent.acidAnchor.x, spiderEvent.acidAnchor.y, 62, dt, boundsWidth, boundsHeight, 7.0, { gentleSpider });
        return true;
      }
      if (spiderEvent.phase === 'hold') {
        const targetPt = spiderEvent.acidThreadTarget || spiderEvent.acidAnchor;
        const dist = this.moveToward(targetPt.x, targetPt.y, 40, dt, boundsWidth, boundsHeight, 6.2, { gentleSpider });
        if (dist <= 6) {
          facePartner();
        }
        const isSpeaking = spiderEvent.speaker === 'acid' && spiderEvent.activeGesture;
        if (isSpeaking) {
          this.eventGestureType = spiderEvent.activeGesture;
          this.eventGesturePhase = clamp(spiderEvent.gestureProgress ?? 0, 0, 1);
          const s = Math.sin(this.eventGesturePhase * Math.PI);
          this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.82 * s, Math.min(1, dt * 10));
          this.eventFrontWavePhase = this.eventGesturePhase * Math.PI * 4;
          if (this.eventGestureType === 'sway') {
            this.weightShift = lerp(this.weightShift, Math.sin(this.eventGesturePhase * Math.PI * 2) * 0.35, Math.min(1, dt * 10));
          }
        } else {
          this.weightShift = lerp(this.weightShift, 0, Math.min(1, dt * 6));
          this.clearSpiderEventAnim(dt);
        }
        return true;
      }
    }

    if (spiderEvent.type === 'dance') {
      this.time += dt * 1.35;
      // Мягкий зелёный оттенок любопытства на время танца
      this.curiosityGreenBlend = lerp(this.curiosityGreenBlend, 0.96, Math.min(1, dt * 5.5));
      this.huntColorBlend = lerp(this.huntColorBlend, 0, Math.min(1, dt * 6));
      this.ambushYellowBlend = lerp(this.ambushYellowBlend, 0, Math.min(1, dt * 6));
      this.irritationPulse = lerp(this.irritationPulse, 0, Math.min(1, dt * 6));

      if (spiderEvent.phase === 'approach') {
        this.clearSpiderEventAnim(dt);
        this.moveToward(spiderEvent.acidPos.x, spiderEvent.acidPos.y, 80, dt, boundsWidth, boundsHeight, 7.5, {});
        return true;
      }
      if (spiderEvent.phase === 'inspect') {
        facePartner();
        const inspectSway = -Math.sin(spiderEvent.elapsed * 2.4 + 0.6) * 3.5;
        const perpX = -Math.sin(this.heading);
        const perpY = Math.cos(this.heading);
        this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, perpX * inspectSway, Math.min(1, dt * 6));
        this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, perpY * inspectSway, Math.min(1, dt * 6));
        this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.22, Math.min(1, dt * 6));
        this.eventGestureType = 'wave_both';
        this.eventFrontWavePhase += dt * 4.2;
        return true;
      }
      if (spiderEvent.phase === 'async_dance' || spiderEvent.phase === 'sync_dance') {
        facePartner();
        const isSync = spiderEvent.phase === 'sync_dance';
        const syncBlend = isSync ? clamp(spiderEvent.syncBlend ?? 1, 0, 1) : 0;
        const asyncPhase = spiderEvent.elapsed * 2.85 + 0.4;
        const syncPhase = spiderEvent.syncPhase ?? (spiderEvent.elapsed * 3.8);
        const rollPhase = lerp(asyncPhase, syncPhase, syncBlend);

        // Зеркальный перекат тельца (инвертируем локальное боковое смещение, т.к. пауки стоят лицом друг к другу)
        const lateralRoll = -Math.sin(rollPhase) * (isSync ? 8.5 : 6.8);
        const forwardBob = Math.cos(rollPhase * 2) * (isSync ? 3.0 : 2.0);
        const perpX = -Math.sin(this.heading);
        const perpY = Math.cos(this.heading);
        const targetOffX = perpX * lateralRoll + Math.cos(this.heading) * forwardBob;
        const targetOffY = perpY * lateralRoll + Math.sin(this.heading) * forwardBob;

        this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, targetOffX, Math.min(1, dt * 10));
        this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, targetOffY, Math.min(1, dt * 10));
        this.weightShift = lerp(this.weightShift, -Math.sin(rollPhase) * 0.42, Math.min(1, dt * 10));
        this.eventGestureType = 'dance_wave';
        this.eventFrontWavePhase = lerp(asyncPhase * 1.35, syncPhase * 1.5, syncBlend);
        this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, isSync ? 1.0 : 0.78, Math.min(1, dt * 8));
        return true;
      }
    }

    this.clearSpiderEventAnim(dt);
    return false;
  }

  releaseMothFromCocoonOrWeb(moth) {
    if (!moth) return;
    if (typeof moth.clearEntanglement === 'function') {
      moth.clearEntanglement();
    } else {
      moth.tangledInWeb = null;
      moth.tangleTimer = 0;
      moth.tangleAnchorX = null;
      moth.tangleAnchorY = null;
    }
    moth.cocoonProgress = 0;
    moth.opacity = 1;
    if (moth.state === 'cocooned' || moth.state === 'eliminated' || moth.state === 'targeted') {
      moth.state = 'flutter';
    }
  }

  beginBrushCleanupAndExit(boundsWidth = 1280, boundsHeight = 720, context = {}) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    const hasCocoons = Array.isArray(this.cocoons) && this.cocoons.some((c) => c && c.alpha > 0.01);
    const hasWebs = Array.isArray(this.webs) && this.webs.some((webItem) => webItem && webItem.progress > 0);

    if (!hasCocoons && !hasWebs) {
      this.releaseTangledCreaturesFromWeb(null, context.moths || null, context.fireflies || null);
      this.beginExitToEdge(w, h);
      return;
    }

    this.resetExitAndCleanupState();
    this.isClicked = false;
    this.pendingWeb = null;
    this.pendingWebTimer = 0;
    this.inspectingWeb = null;
    this.brushContext = context;
    this.brushCleanupTimer = 5.5;
    this.brushPhase = 'approach';
    this.brushSweepTimer = 0;
    this.brushTarget = null;
    this.state = 'brush_cleanup';
  }

  pickNextBrushTarget() {
    if (Array.isArray(this.cocoons) && this.cocoons.length > 0) {
      let bestC = null;
      let bestD = Infinity;
      for (const c of this.cocoons) {
        if (!c || c.alpha <= 0.01) continue;
        const d = Math.hypot(c.x - this.x, c.y - this.y);
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      if (bestC) {
        return { kind: 'cocoon', ref: bestC, x: bestC.x, y: bestC.y };
      }
    }

    if (Array.isArray(this.webs) && this.webs.length > 0) {
      let bestW = null;
      let bestD = Infinity;
      for (const w of this.webs) {
        if (!w || w.progress <= 0) continue;
        const anchor = Array.isArray(w.waypoints) && w.waypoints.length > 0 ? w.waypoints[0] : { x: w.centerX, y: w.centerY };
        const tx = anchor.x ?? w.centerX;
        const ty = anchor.y ?? w.centerY;
        const d = Math.hypot(tx - this.x, ty - this.y);
        if (d < bestD) {
          bestD = d;
          bestW = w;
        }
      }
      if (bestW) {
        return { kind: 'web', ref: bestW, x: bestW.centerX, y: bestW.centerY };
      }
    }

    return null;
  }

  finishBrushTarget(target) {
    if (!target) return;
    const moths = this.brushContext?.moths || null;
    const fireflies = this.brushContext?.fireflies || null;

    if (target.kind === 'cocoon') {
      const idx = this.cocoons.indexOf(target.ref);
      if (idx !== -1) {
        const c = this.cocoons[idx];
        spawnCocoonWebDebris(c);
        if (c.moth) {
          this.releaseMothFromCocoonOrWeb(c.moth);
        }
        this.cocoons.splice(idx, 1);
      }
      if (this.activeCocoon === target.ref) {
        this.activeCocoon = null;
      }
    } else if (target.kind === 'web') {
      spawnWebBreakDebris(target.ref);
      const idx = this.webs.indexOf(target.ref);
      if (idx !== -1) {
        this.webs.splice(idx, 1);
      }
      if (this.activeWeb === target.ref) {
        this.activeWeb = this.webs[this.webs.length - 1] || null;
      }
      this.releaseTangledCreaturesFromWeb(target.ref, moths, fireflies);
    }
  }

  updateBrushCleanup(dt, boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    this.brushCleanupTimer = Math.max(0, this.brushCleanupTimer - dt);

    const remainingCocoons = Array.isArray(this.cocoons) && this.cocoons.some((c) => c && c.alpha > 0.01);
    const remainingWebs = Array.isArray(this.webs) && this.webs.some((webItem) => webItem && webItem.progress > 0);

    if ((!remainingCocoons && !remainingWebs) || this.brushCleanupTimer <= 0) {
      for (const c of this.cocoons) {
        if (c && c.moth) {
          this.releaseMothFromCocoonOrWeb(c.moth);
        }
      }
      for (const wItem of this.webs) {
        spawnWebBreakDebris(wItem);
      }
      this.cocoons = [];
      this.activeCocoon = null;
      this.webs = [];
      this.activeWeb = null;
      this.releaseTangledCreaturesFromWeb(null, this.brushContext?.moths || null, this.brushContext?.fireflies || null);
      this.beginExitToEdge(w, h);
      return false;
    }

    if (!this.brushTarget) {
      this.brushTarget = this.pickNextBrushTarget();
      this.brushPhase = 'approach';
      this.brushSweepTimer = 0;
    }

    if (!this.brushTarget) {
      this.beginExitToEdge(w, h);
      return false;
    }

    if (this.brushTarget.kind === 'cocoon') {
      if (!this.cocoons.includes(this.brushTarget.ref) || this.brushTarget.ref.alpha <= 0.01) {
        this.brushTarget = null;
        this.brushPhase = 'approach';
        return true;
      }
      this.brushTarget.x = this.brushTarget.ref.x;
      this.brushTarget.y = this.brushTarget.ref.y;
    } else if (this.brushTarget.kind === 'web') {
      if (!this.webs.includes(this.brushTarget.ref) || this.brushTarget.ref.progress <= 0) {
        this.brushTarget = null;
        this.brushPhase = 'approach';
        return true;
      }
      this.brushTarget.x = this.brushTarget.ref.centerX;
      this.brushTarget.y = this.brushTarget.ref.centerY;
    }

    if (this.brushPhase === 'approach') {
      const dist = this.moveToward(
        this.brushTarget.x,
        this.brushTarget.y,
        135,
        dt,
        w,
        h,
        10.5,
        this.brushContext || {}
      );
      this.weightShift = Math.sin(this.time * 5.5) * 0.22;
      if (dist <= 28) {
        this.brushPhase = 'sweep';
        this.brushSweepTimer = 0.65;
      }
      return true;
    }

    this.brushSweepTimer = Math.max(0, this.brushSweepTimer - dt);
    const sweepProgress = 1 - clamp(this.brushSweepTimer / 0.65, 0, 1);
    const sweepOsc = Math.sin(this.time * 18);
    this.weightShift = sweepOsc * 0.42;
    this.turnTowardAngle(
      Math.atan2(this.brushTarget.y - this.y, this.brushTarget.x - this.x) + sweepOsc * 0.35,
      12,
      dt
    );

    if (this.brushTarget.kind === 'cocoon') {
      const c = this.brushTarget.ref;
      c.wrapping = false;
      c.fading = false;
      c.alpha = Math.max(0, (1 - sweepProgress) * 0.95);
      c.weaveProgress = Math.max(0, (1 - sweepProgress) * c.weaveProgress);
      if (c.moth) {
        c.moth.cocoonProgress = c.weaveProgress;
        c.moth.opacity = clamp(0.35 + sweepProgress * 0.65, 0.35, 1);
      }
    } else if (this.brushTarget.kind === 'web') {
      const webItem = this.brushTarget.ref;
      webItem.progress = Math.max(0, webItem.progress - dt * 1.85);
    }

    if (this.brushSweepTimer <= 0) {
      this.finishBrushTarget(this.brushTarget);
      this.brushTarget = null;
      this.brushPhase = 'approach';
    }

    return true;
  }

  releaseTangledCreaturesFromWeb(webRef = null, moths = null, fireflies = null) {
    if (Array.isArray(moths)) {
      for (const m of moths) {
        if (!m || m.state === 'cocooned' || m.state === 'eliminated') continue;
        if (webRef && m.tangledInWeb !== webRef) continue;
        if (!webRef && !m.tangledInWeb && m.state !== 'targeted') continue;
        if (typeof m.clearEntanglement === 'function') {
          m.clearEntanglement();
        } else {
          m.tangledInWeb = null;
          m.tangleTimer = 0;
          m.tangleAnchorX = null;
          m.tangleAnchorY = null;
        }
        if (m.state === 'targeted' && (!webRef || this.preyMoth === m)) {
          m.state = 'flutter';
          if (this.preyMoth === m) {
            this.preyMoth = null;
          }
        }
      }
    }

    if (Array.isArray(fireflies)) {
      for (const f of fireflies) {
        if (!f || f.isHidden || f.isConsumed || !f.isTangled) continue;
        if (f.tangledWebType && f.tangledWebType !== 'hunter') continue;
        if (webRef && f.tangledWebRef && f.tangledWebRef !== webRef) continue;
        if (typeof f.releaseFromWeb === 'function') {
          f.releaseFromWeb();
        }
      }
    }
  }

  rollPersonality(forcedArchetype = null) {
    const key =
      forcedArchetype && PERSONALITY_ARCHETYPES[forcedArchetype]
        ? forcedArchetype
        : ARCHETYPE_KEYS[Math.floor(Math.random() * ARCHETYPE_KEYS.length)];
    const base = PERSONALITY_ARCHETYPES[key];
    this.archetype = key;

    for (const trait of Object.keys(this.temperament)) {
      const jitter = randomBetween(-0.11, 0.11);
      this.temperament[trait] = clamp(base[trait] + jitter, 0.05, 0.99);
    }

    const tr = this.temperament;
    this.aggroRadius = clamp(
      this.baseAggroRadius * (0.82 + tr.aggression * 0.22 + tr.vigilance * 0.14),
      72,
      125
    );
    this.deaggroRadius = Math.max(
      this.aggroRadius + 34,
      this.baseDeaggroRadius * (0.85 + tr.vigilance * 0.2 + tr.aggression * 0.12)
    );
    this.paletteRate = 1.05 + tr.impulsivity * 0.75 + tr.aggression * 0.35;
  }

  chooseCursorReaction(avoidPrev = false) {
    const tr = this.temperament;

    let wThreat = Math.max(0.01, (0.22 + tr.aggression * 0.95 + tr.vigilance * 0.45) * randomBetween(0.75, 1.35));
    let wProvocation = Math.max(0.01, (0.20 + tr.impulsivity * 0.95 + tr.aggression * 0.55) * randomBetween(0.75, 1.35));
    let wFreeze = Math.max(0.01, (0.20 + tr.ambush * 1.05 + tr.vigilance * 0.4) * randomBetween(0.75, 1.35));
    let wIrritation = Math.max(0.01, (0.20 + tr.impulsivity * 0.65 + tr.aggression * 0.45 + tr.curiosity * 0.35) * randomBetween(0.75, 1.35));
    let wCuriosity = Math.max(0.01, (0.22 + tr.curiosity * 1.05 + tr.vigilance * 0.25) * randomBetween(0.75, 1.35));

    if (avoidPrev && this.cursorReaction) {
      if (this.cursorReaction === 'threat') wThreat *= 0.15;
      else if (this.cursorReaction === 'provocation') wProvocation *= 0.15;
      else if (this.cursorReaction === 'freeze') wFreeze *= 0.15;
      else if (this.cursorReaction === 'irritation') wIrritation *= 0.15;
      else if (this.cursorReaction === 'curiosity') wCuriosity *= 0.15;
    }

    const total = wThreat + wProvocation + wFreeze + wIrritation + wCuriosity;
    let roll = Math.random() * total;
    let chosen = 'curiosity';
    if ((roll -= wThreat) <= 0) chosen = 'threat';
    else if ((roll -= wProvocation) <= 0) chosen = 'provocation';
    else if ((roll -= wFreeze) <= 0) chosen = 'freeze';
    else if ((roll -= wIrritation) <= 0) chosen = 'irritation';

    this.cursorReaction = chosen;
    this.orbitDirection = Math.random() < 0.5 ? -1 : 1;
    this.provocationSurgeTimer = chosen === 'provocation' ? 0.28 : 0;
    this.provocationCooldown = chosen === 'provocation' ? randomBetween(0.55, 0.95) : 0;
    this.irritationPhase = 0;

    if (chosen === 'curiosity') {
      this.cursorReactionTimer = randomBetween(1.2, 2.2) * (0.85 + tr.curiosity * 0.3);
    } else if (chosen === 'freeze') {
      this.cursorReactionTimer = randomBetween(1.1, 2.1) * (0.85 + tr.ambush * 0.35);
    } else if (chosen === 'irritation') {
      this.cursorReactionTimer = randomBetween(1.5, 2.6);
    } else if (chosen === 'provocation') {
      this.cursorReactionTimer = randomBetween(1.3, 2.3);
    } else {
      this.cursorReactionTimer = randomBetween(1.3, 2.3);
    }
  }

  getFavoriteCornerTarget(boundsWidth, boundsHeight) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const maxW = Math.max(this.margin + 20, boundsWidth - this.margin);
    const minX = clamp(boundsWidth * 0.62, this.margin, maxW);
    const minY = clamp(safeH * 0.58, this.margin, safeH);
    return {
      x: clamp(randomBetween(minX, maxW), this.margin, maxW),
      y: clamp(randomBetween(minY, safeH), this.margin, safeH)
    };
  }

  isNearStickInsect(x, y, radius = 155) {
    if (!Array.isArray(this.activeStickInsects) || this.activeStickInsects.length === 0) return false;
    for (const s of this.activeStickInsects) {
      if (!s || s.exitComplete || s.isEntering || s.isExiting) continue;
      if (Math.hypot(x - s.x, y - s.y) < radius) return true;
    }
    return false;
  }
  constrainPosition(boundsWidth, boundsHeight, context = {}, allowEdge = false, dt = 0.033) {
    if (allowEdge || this.state === 'exiting' || this.state === 'brush_cleanup' || this.isEnteringFromEdge) return;
    this._didConstrain = true;

    const safeH = heightSafe(boundsHeight, this.margin);
    const maxW = Math.max(this.margin + 10, boundsWidth - this.margin);
    this.x = clamp(this.x, this.margin, maxW);
    this.y = clamp(this.y, this.margin, safeH);

    _hunterRepelAccum.pushX = 0;
    _hunterRepelAccum.pushY = 0;
    _hunterRepelAccum.maxOverlap = 0;

    const gentleSpider = context.gentleSpider || null;
    if (gentleSpider && !gentleSpider.exitComplete) {
      const cw = gentleSpider.cornerWeb;
      if (cw && (cw.progress ?? 0) > 0.1) {
        const growth = clamp(cw.progress ?? 1, 0, 1);
        const activeReach = (cw.reach ?? 215) * (0.2 + 0.8 * growth);
        accumHunterRepel(_hunterRepelAccum, this.x, this.y, cw.x ?? 0, cw.y ?? 0, activeReach + 24, 1.6, Math.PI * 0.25);
      }

      if (
        gentleSpider.state !== 'exiting' &&
        gentleSpider.state !== 'brush_cleanup' &&
        typeof gentleSpider.x === 'number' &&
        typeof gentleSpider.y === 'number'
      ) {
        accumHunterRepel(_hunterRepelAccum, this.x, this.y, gentleSpider.x, gentleSpider.y, this.gentleClearanceRadius, 1.0, this.heading);
      }
    }

    const stickList = Array.isArray(context.stickInsects) ? context.stickInsects : this.activeStickInsects;
    if (this.crystalEscapeTimer <= 0 && (this.state === 'prowl' || this.state === 'weave') && Array.isArray(stickList)) {
      for (let i = 0; i < stickList.length; i += 1) {
        const s = stickList[i];
        if (!s || s.exitComplete || s.isEntering || s.isExiting) continue;
        const isHiddenStick = s.state === 'deep_hide' || (s.deepHideBlend || 0) > 0.35;
        const stickR = isHiddenStick ? 58 : this.stickClearanceRadius;
        if (accumHunterRepel(_hunterRepelAccum, this.x, this.y, s.x, s.y, stickR, 0.85, this.heading) && this.state === 'prowl') {
          if (this.inspectHoleTarget && Math.hypot(this.inspectHoleTarget.x - s.x, this.inspectHoleTarget.y - s.y) < stickR + 30) {
            this.inspectHoleTarget = null;
            this.inspectHoleTimer = 0;
          }
          if (Math.hypot(this.targetX - s.x, this.targetY - s.y) < stickR + 20) {
            this.pickNextTarget(boundsWidth, boundsHeight);
          }
        }
      }
    }

    const mantis = context.mantis || null;
    if (
      mantis &&
      !mantis.exitComplete &&
      !mantis.isEntering &&
      !mantis.isExiting &&
      (mantis.flightHeight || 0) <= 0.25 &&
      this.state !== 'hunt_moth' &&
      this.state !== 'wrap_cocoon' &&
      typeof mantis.x === 'number' &&
      typeof mantis.y === 'number'
    ) {
      if (accumHunterRepel(_hunterRepelAccum, this.x, this.y, mantis.x, mantis.y, this.mantisClearanceRadius, 1.0, this.heading + Math.PI * 0.5) && this.state === 'prowl') {
        if (Math.hypot(this.targetX - mantis.x, this.targetY - mantis.y) < this.mantisClearanceRadius + 18) {
          this.pickNextTarget(boundsWidth, boundsHeight);
        }
      }
    }

    const pushMag = Math.hypot(_hunterRepelAccum.pushX, _hunterRepelAccum.pushY);
    if (pushMag > 0.05 && _hunterRepelAccum.maxOverlap > 6) {
      const maxStep = Math.min(_hunterRepelAccum.maxOverlap - 4, 48 * dt);
      const stepOut = Math.min(maxStep, (_hunterRepelAccum.maxOverlap - 4) * Math.min(1, dt * 3.8)) * clamp(pushMag, 0, 1);
      this.x = clamp(this.x + (_hunterRepelAccum.pushX / pushMag) * stepOut, this.margin, maxW);
      this.y = clamp(this.y + (_hunterRepelAccum.pushY / pushMag) * stepOut, this.margin, safeH);
    }
  }

  rememberInterruptedWeb() {
    if (
      this.activeWeb &&
      this.activeWeb.progress < 1 &&
      Array.isArray(this.webs) &&
      this.webs.includes(this.activeWeb)
    ) {
      this.pendingWeb = this.activeWeb;
      this.pendingWebTimer = 14.0;
    }
    this.resumingPendingWeb = false;
  }

  hasValidPendingWeb() {
    if (!this.pendingWeb || this.pendingWebTimer <= 0 || this.pendingWeb.progress >= 1) {
      this.pendingWeb = null;
      this.pendingWebTimer = 0;
      return false;
    }
    if (!Array.isArray(this.webs) || !this.webs.includes(this.pendingWeb)) {
      this.pendingWeb = null;
      this.pendingWebTimer = 0;
      return false;
    }
    return true;
  }

  tryResumePendingWeb(boundsWidth, boundsHeight) {
    if (!this.hasValidPendingWeb()) return false;
    const tr = this.temperament;
    const resumeChance = clamp(0.68 + tr.vigilance * 0.2 + tr.ambush * 0.12 - tr.impulsivity * 0.2, 0.35, 0.95);
    if (Math.random() > resumeChance) return false;

    const safeH = heightSafe(boundsHeight, this.margin);
    const maxW = Math.max(this.margin + 20, boundsWidth - this.margin);
    const web = this.pendingWeb;
    const wp = Array.isArray(web.waypoints) ? web.waypoints[web.waypointIndex] : null;
    const destX = wp?.x ?? web.centerX;
    const destY = wp?.y ?? web.centerY;

    this.targetX = clamp(destX, this.margin, maxW);
    this.targetY = clamp(destY, this.margin, safeH);
    this.inspectingWeb = null;
    this.resumingPendingWeb = true;
    this.ambushStillTimer = 0;
    this.stateTimer = 5.5;
    return true;
  }

  respawnForSession(boundsWidth, boundsHeight, context = {}) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    this.releaseTangledCreaturesFromWeb(null, context?.moths || null, context?.fireflies || null);
    this.resetExitAndCleanupState();
    this.isClicked = false;
    this.webs = [];
    this.activeWeb = null;
    this.cocoons = [];
    this.activeCocoon = null;
    this.pendingWeb = null;
    this.pendingWebTimer = 0;
    this.resumingPendingWeb = false;
    this.inspectingWeb = null;
    this.webInspectTimer = 0;
    this.autoHuntCooldown = 0;
    this.ambushStillTimer = 0;
    this.impulseCooldown = randomBetween(1.2, 3.0);
    this.impulseBurstTimer = 0;
    this.runLungeTimer = 0;
    this.runLungeCooldown = randomBetween(1.4, 2.8);
    this.scoutPauseTimer = 0;
    this.threatDisplayTimer = 0;
    this.huntColorBlend = 0;
    this.curiosityGreenBlend = 0;
    this.ambushYellowBlend = 0;
    this.groomBlend = 0;
    this.webTugBlend = 0;
    this.clearProwlSubstates();
    this.groomCooldown = randomBetween(14, 24);
    this.inspectHoleCooldown = randomBetween(12, 22);
    this.archetypeFlashTimer = 0;
    this.cursorReaction = 'threat';
    this.cursorReactionCount = 0;
    this.cursorMaxReactions = 3 + Math.floor(Math.random() * 2);
    this.cursorIgnoreCooldown = 0;
    this.lastCursorX = null;
    this.lastCursorY = null;
    this.cursorMovedSinceReaction = false;
    this.provocationSurgeTimer = 0;
    this.provocationCooldown = 0;
    this.irritationPhase = 0;
    this.irritationPulse = 0;
    this.abdomenSway = 0;
    this.time = randomBetween(0, 12);

    this.enterFromEdge(w, h, 'bottom-right');
    this.enterState('prowl', w, h, null, null, context);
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

  computeIdealFoot(cfg, cx, cy, heading, stridePush = 0, shiftAmount = 0, individualOffset = 0, spreadAdd = 0, out = null) {
    const sideShift = cfg.side === 1 ? -shiftAmount * 3.2 : shiftAmount * 3.2;
    const lx = cfg.hipX + cfg.side * (cfg.spreadOut + spreadAdd + sideShift) + individualOffset;
    const ly = cfg.hipY + cfg.forwardPull + stridePush + individualOffset * 0.65;
    return this.localToWorld(lx, ly, cx, cy, heading, out);
  }

  attackMoth(moth, activeStyle = false, activeMoths = null) {
    if (this.state === 'exiting' || this.state === 'brush_cleanup' || this.exitComplete) return;
    if (!this.isMothValidTarget(moth, activeMoths)) return;
    if (this.state === 'weave') {
      this.rememberInterruptedWeb();
    }
    if (this.preyMoth && this.preyMoth !== moth && this.preyMoth.state === 'targeted') {
      this.preyMoth.state = 'flutter';
    }
    this.preyMoth = moth;
    this.clearProwlSubstates();
    this.cursorReactionTimer = 0;

    const tr = this.temperament;
    const isAmbushStyle = tr.ambush >= 0.62 && tr.aggression < 0.75;
    this.huntWindupTimer = isAmbushStyle ? randomBetween(0.25, 0.52) * tr.ambush : 0;

    if (activeStyle || tr.aggression >= 0.6 || tr.impulsivity >= 0.65) {
      this.impulseBurstTimer = Math.max(this.impulseBurstTimer, 0.55 + tr.impulsivity * 0.35);
      this.threatDisplayTimer = Math.max(this.threatDisplayTimer, 1.3 + tr.aggression * 1.1);
    }

    if (typeof moth.markTargeted === 'function') {
      moth.markTargeted();
    }
    this.state = 'hunt_moth';
  }

  evaluateMoths(moths, damageMarks, dt, context = {}) {
    if (this.preyMoth && !this.isMothValidTarget(this.preyMoth, moths, context.mantis)) {
      this.clearPreyTarget();
      if (this.state === 'hunt_moth') {
        if (this.isClicked) {
          this.lockedSpotX = this.x;
          this.lockedSpotY = this.y;
          this.holdBehavior = 'watch';
          this.holdBehaviorTimer = randomBetween(1.8, 3.2);
          this.state = 'grab_stance';
        } else {
          this.state = 'prowl';
        }
      }
    }

    if (this.autoHuntCooldown > 0) {
      this.autoHuntCooldown = Math.max(0, this.autoHuntCooldown - dt);
    }

    // В режиме удержания кликом или мирной мульти-сцены паук не срывается на охоту
    const isBusyHunting = this.state === 'hunt_moth' || this.state === 'wrap_cocoon';
    if (this.isClicked || isBusyHunting || !Array.isArray(moths) || moths.length === 0) return;
    if (context.cozyScene && context.cozyScene.acidSpider === this && context.cozyScene.acidPeaceful) return;

    // 1. Запутавшаяся в сети моль — приоритет без перебора damageMarks
    for (const moth of moths) {
      if (moth && moth.tangledInWeb && this.isMothValidTarget(moth, moths, context.mantis)) {
        this.autoHuntCooldown = 1.6;
        this.attackMoth(moth, true, moths);
        return;
      }
    }

    if (this.autoHuntCooldown > 0) return;

    const scanInterval = 0.45;
    this.mothScanTimer = Math.max(0, (this.mothScanTimer || 0) - dt);
    if (this.mothScanTimer > 0) return;
    this.mothScanTimer = scanInterval;

    // 2. Перебираем damageMarks только когда авто-охота действительно доступна (раз в 0.45 сек)
    const marksByMoth = _marksByMoth;
    marksByMoth.clear();
    if (Array.isArray(damageMarks)) {
      for (const mark of damageMarks) {
        if (!mark) continue;
        const uid = mark.mothUid ?? mark.ownerId;
        if (uid === undefined) continue;
        marksByMoth.set(uid, (marksByMoth.get(uid) || 0) + 1);
      }
    }

    const tr = this.temperament;
    for (const moth of moths) {
      if (!this.isMothValidTarget(moth, moths, context.mantis)) continue;

      const holeCount = marksByMoth.get(moth.uid) || 0;
      if (holeCount > AUTO_HUNT_HOLE_THRESHOLD) {
        this.autoHuntCooldown = 2.5;
        this.attackMoth(moth, true, moths);
        return;
      }

      const distToMoth = Math.hypot(moth.x - this.x, moth.y - this.y);
      const noticeRadius = 165 + tr.aggression * 90 + tr.vigilance * 45;
      const huntChancePerSec = (0.045 + tr.aggression * 0.15 + tr.impulsivity * 0.09) * (1 - (this.idleBlend || 0) * 0.65);
      if (distToMoth <= noticeRadius && Math.random() < scanInterval * huntChancePerSec) {
        this.autoHuntCooldown = 3.0;
        this.attackMoth(moth, tr.aggression >= 0.6 || tr.impulsivity >= 0.65, moths);
        return;
      }
    }
  }

  clearWebs(moths = null, fireflies = null, boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    this.releaseTangledCreaturesFromWeb(null, moths, fireflies);
    for (const wItem of this.webs) {
      spawnWebBreakDebris(wItem);
    }
    this.webs = [];
    this.activeWeb = null;
    this.pendingWeb = null;
    this.pendingWebTimer = 0;
    this.resumingPendingWeb = false;
    this.inspectingWeb = null;
    this.webInspectTimer = 0;
    this.webAmbushTimer = 0;
    this.webAmbushWeb = null;
    this.webTugRepositioned = false;
    this.brushTarget = null;
    this.clearSpiderEventAnim(0);

    for (const c of this.cocoons) {
      spawnCocoonWebDebris(c);
      if (c.moth) {
        this.releaseMothFromCocoonOrWeb(c.moth);
      }
    }
    this.cocoons = [];
    this.activeCocoon = null;

    this.clearPreyTarget();

    if (this.state === 'weave' || this.state === 'hunt_moth' || this.state === 'wrap_cocoon') {
      this.enterState('prowl', w, h);
    }
    if (this.state === 'prowl') {
      this.scoutPauseTimer = Math.max(this.scoutPauseTimer, 0.75);
      this.stateTimer = Math.max(this.stateTimer, 0.85);
    }
    this.resize(w, h);
  }

  resize(width, height) {
    if (this.state === 'exiting' || this.state === 'brush_cleanup' || this.isEnteringFromEdge) return;

    const w = Math.max(200, width || 1280);
    const h = Math.max(200, height || 720);
    const safeH = heightSafe(h, this.margin);
    const maxW = Math.max(this.margin + 10, w - this.margin);
    const prevX = this.x;
    const prevY = this.y;

    this.x = clamp(this.x, this.margin, maxW);
    this.y = clamp(this.y, this.margin, safeH);
    this.constrainPosition(w, h);

    const dx = this.x - prevX;
    const dy = this.y - prevY;

    this.targetX = clamp(this.targetX, this.margin, maxW);
    this.targetY = clamp(this.targetY, this.margin, safeH);

    if (this.lockedSpotX !== null && this.lockedSpotY !== null) {
      this.lockedSpotX = clamp(this.lockedSpotX, this.margin, maxW);
      this.lockedSpotY = clamp(this.lockedSpotY, this.margin, safeH);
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

      for (const webItem of this.webs) {
        webItem.centerX += dx;
        webItem.centerY += dy;
        for (const th of webItem.threads) {
          th.x1 += dx;
          th.y1 += dy;
          th.x2 += dx;
          th.y2 += dy;
          if (th.cx !== undefined) {
            th.cx += dx;
            th.cy += dy;
          }
        }
        for (const wp of webItem.waypoints) {
          wp.x += dx;
          wp.y += dy;
        }
      }

      for (const c of this.cocoons) {
        c.x += dx;
        c.y += dy;
        if (c.moth) {
          c.moth.x = c.x;
          c.moth.y = c.y;
        }
      }
    }
  }

  isPointNear(px, py) {
    if (this.state === 'exiting' || this.state === 'brush_cleanup' || this.exitComplete || this.isEnteringFromEdge) return false;
    return Math.hypot(px - this.x, py - this.y) <= this.hitRadius;
  }

  toggleClicked(boundsWidth = 1280, boundsHeight = 720) {
    if (this.state === 'exiting' || this.state === 'brush_cleanup' || this.exitComplete) return;
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    this.archetypeClickCount = (this.archetypeClickCount || 0) + 1;
    if (this.archetypeClickCount >= 3) {
      this.archetypeClickCount = 0;
      const otherKeys = ARCHETYPE_KEYS.filter((k) => k !== this.archetype);
      const nextKey = otherKeys.length > 0
        ? otherKeys[Math.floor(Math.random() * otherKeys.length)]
        : null;
      this.rollPersonality(nextKey);
      this.archetypeFlashRgb = ARCHETYPE_FLASH_RGB[this.archetype] || ARCHETYPE_FLASH_RGB.aggressive;
      this.archetypeFlashTimer = 0.75;
    }
    this.isClicked = !this.isClicked;
    if (this.isClicked) {
      if (this.state === 'weave') {
        this.rememberInterruptedWeb();
      }
      if (this.state === 'hunt_moth') {
        this.clearPreyTarget();
      }
      this.lockedSpotX = this.x;
      this.lockedSpotY = this.y;
      this.holdBehavior = 'threat';
      this.holdBehaviorTimer = randomBetween(1.4, 2.2);
      this.threatDisplayTimer = 1.4;
      this.cursorReaction = 'threat';
      this.cursorReactionTimer = 2.0;
      this.enterState('grab_stance', w, h);
    } else {
      this.threatDisplayTimer = 0;
      this.provocationSurgeTimer = 0;
      if (this.state === 'grab_stance' || this.state === 'approach_cursor') {
        this.enterState('prowl', w, h);
      }
    }
  }

  pickNextTarget(boundsWidth, boundsHeight) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const maxW = Math.max(this.margin + 20, boundsWidth - this.margin);
    const tr = this.temperament;
    this.inspectingWeb = null;
    this.resumingPendingWeb = false;

    if (this.tryResumePendingWeb(boundsWidth, boundsHeight)) {
      return;
    }

    let validWebCount = 0;
    let chosenWeb = null;
    for (let i = 0; i < this.webs.length; i += 1) {
      const wItem = this.webs[i];
      if (wItem && wItem.progress > 0.15) {
        validWebCount += 1;
        if (Math.random() < 1 / validWebCount) {
          chosenWeb = wItem;
        }
      }
    }
    if (chosenWeb) {
      const checkChance = clamp(0.26 + tr.vigilance * 0.34 - tr.curiosity * 0.16, 0.12, 0.68);
      if (Math.random() < checkChance) {
        const anchorPool =
          Array.isArray(chosenWeb.waypoints) && chosenWeb.waypoints.length > 0 && Math.random() < 0.65
            ? chosenWeb.waypoints[Math.floor(Math.random() * chosenWeb.waypoints.length)]
            : { x: chosenWeb.centerX, y: chosenWeb.centerY };

        this.targetX = clamp(anchorPool.x + randomBetween(-14, 14), this.margin, maxW);
        this.targetY = clamp(anchorPool.y + randomBetween(-14, 14), this.margin, safeH);
        this.inspectingWeb = chosenWeb;
        return;
      }
    }

    const favChance = clamp(0.55 + tr.ambush * 0.25 - tr.curiosity * 0.24, 0.22, 0.85);
    if (Math.random() < favChance) {
      const fav = this.getFavoriteCornerTarget(boundsWidth, boundsHeight);
      this.targetX = fav.x;
      this.targetY = fav.y;
      return;
    }

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const tx = randomBetween(this.margin, maxW);
      const ty = randomBetween(this.margin, safeH);
      if (Math.hypot(tx, ty) > 265 && !this.isNearStickInsect(tx, ty, 130)) {
        this.targetX = tx;
        this.targetY = ty;
        return;
      }
    }

    const fallback = this.getFavoriteCornerTarget(boundsWidth, boundsHeight);
    this.targetX = fallback.x;
    this.targetY = fallback.y;
  }

  pickTargetAwayFromPoint(px, py, boundsWidth, boundsHeight) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const maxW = Math.max(this.margin + 20, boundsWidth - this.margin);
    const awayAng = Math.atan2(this.y - py, this.x - px);

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const ang = awayAng + randomBetween(-0.85, 0.85);
      const dist = randomBetween(180, 320);
      const tx = clamp(this.x + Math.cos(ang) * dist, this.margin, maxW);
      const ty = clamp(this.y + Math.sin(ang) * dist, this.margin, safeH);
      if (Math.hypot(tx - px, ty - py) > this.deaggroRadius + 40 && !this.isNearStickInsect(tx, ty, 130)) {
        this.targetX = tx;
        this.targetY = ty;
        return;
      }
    }

    const fallback = this.getFavoriteCornerTarget(boundsWidth, boundsHeight);
    this.targetX = fallback.x;
    this.targetY = fallback.y;
  }

  buildPredatorWeb(boundsWidth, boundsHeight, context = {}) {
    const newWeb = createPredatorWeb(
      this.x,
      this.y,
      this.margin,
      boundsWidth,
      boundsHeight,
      this.time,
      this.webs
    );

    if (this.webs.length >= MAX_HUNTER_WEBS) {
      const removed = this.webs.shift();
      spawnWebBreakDebris(removed);
      this.releaseTangledCreaturesFromWeb(removed, context.moths || null, context.fireflies || null);
      if (removed === this.pendingWeb) {
        this.pendingWeb = null;
        this.pendingWebTimer = 0;
        this.resumingPendingWeb = false;
      }
      if (removed === this.inspectingWeb) {
        this.inspectingWeb = null;
        this.webInspectTimer = 0;
        this.webTugRepositioned = false;
      }
      if (removed === this.webAmbushWeb) {
        this.webAmbushWeb = null;
        this.webAmbushTimer = 0;
      }
    }
    this.webs.push(newWeb);
    this.activeWeb = newWeb;
  }

  lockSpotNearCursor(cursorX, cursorY, boundsWidth, boundsHeight) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const maxW = Math.max(this.margin + 20, boundsWidth - this.margin);
    const cx = clamp(cursorX, this.margin, maxW);
    const cy = clamp(cursorY, this.margin, safeH);
    const awayAngle = Math.atan2(this.y - cy, this.x - cx);
    this.lockedSpotX = clamp(cx + Math.cos(awayAngle) * this.standoffDistance, this.margin, maxW);
    this.lockedSpotY = clamp(cy + Math.sin(awayAngle) * this.standoffDistance, this.margin, safeH);
  }

  enterState(nextState, boundsWidth, boundsHeight, cursorX = null, cursorY = null, context = {}) {
    if (
      this.state === 'weave' &&
      nextState !== 'weave'
    ) {
      this.rememberInterruptedWeb();
    }

    if (
      this.state === 'hunt_moth' &&
      nextState !== 'hunt_moth' &&
      nextState !== 'wrap_cocoon'
    ) {
      this.clearPreyTarget();
    }

    if (
      nextState !== 'approach_cursor' &&
      nextState !== 'grab_stance' &&
      nextState !== 'hunt_moth' &&
      nextState !== 'wrap_cocoon' &&
      nextState !== 'brush_cleanup' &&
      nextState !== 'exiting'
    ) {
      this.previousState = nextState;
      this.lockedSpotX = null;
      this.lockedSpotY = null;
      this.cursorReactionTimer = 0;
      this.threatDisplayTimer = 0;
      this.provocationSurgeTimer = 0;
    }
    this.state = nextState;
    this.clearProwlSubstates();

    const tr = this.temperament;
    if (nextState === 'prowl') {
      this.pickNextTarget(boundsWidth, boundsHeight);
      const baseDur = randomBetween(2.2, 4.2);
      this.stateTimer = this.resumingPendingWeb
        ? 5.5
        : clamp(baseDur * (1 + tr.ambush * 0.9 - tr.impulsivity * 0.38), 1.0, 7.8);
      if (!this.resumingPendingWeb && tr.ambush >= 0.55 && Math.random() < tr.ambush * 0.65) {
        this.ambushStillTimer = randomBetween(2.2, 4.8) * (0.7 + tr.ambush * 0.6);
      } else {
        this.ambushStillTimer = 0;
      }
    } else if (nextState === 'weave') {
      this.ambushStillTimer = 0;
      this.inspectingWeb = null;
      if (this.resumingPendingWeb && this.hasValidPendingWeb()) {
        this.activeWeb = this.pendingWeb;
        this.pendingWeb = null;
        this.pendingWebTimer = 0;
        this.resumingPendingWeb = false;
      } else {
        this.resumingPendingWeb = false;
        if (this.isNearStickInsect(this.x, this.y, 160)) {
      this.state = 'prowl';
      this.pickNextTarget(boundsWidth, boundsHeight);
      this.stateTimer = 2.5;
      return;
    }
        this.buildPredatorWeb(boundsWidth, boundsHeight, context);
      }
    } else if (nextState === 'approach_cursor') {
      this.ambushStillTimer = 0;
      this.inspectingWeb = null;
      this.cursorApproachTimer = 0;
      if (cursorX !== null && cursorY !== null) {
        this.lockSpotNearCursor(cursorX, cursorY, boundsWidth, boundsHeight);
      }
    } else if (nextState === 'grab_stance') {
      this.ambushStillTimer = 0;
      this.inspectingWeb = null;
      if (tr.aggression >= 0.65 && this.cursorReaction === 'threat') {
        this.threatDisplayTimer = Math.max(this.threatDisplayTimer, 1.4 + tr.aggression * 1.2);
      }
      if (this.lockedSpotX === null || this.lockedSpotY === null) {
        if (cursorX !== null && cursorY !== null) {
          this.lockSpotNearCursor(cursorX, cursorY, boundsWidth, boundsHeight);
        } else {
          this.lockedSpotX = this.x;
          this.lockedSpotY = this.y;
        }
      }
    }
  }

  turnTowardAngle(desiredHeading, turnSpeed, dt) {
    const prevHeading = this.heading;
    const diff = normalizeAngle(desiredHeading - this.heading);
    this.heading = normalizeAngle(this.heading + diff * Math.min(1, turnSpeed * dt));
    const deltaAngle = Math.abs(normalizeAngle(this.heading - prevHeading));
    this.turnRateActual = dt > 0 ? deltaAngle / dt : 0;
  }

  moveToward(destX, destY, speed, dt, boundsWidth, boundsHeight, turnSpeed = 9.0, context = {}, allowEdge = false) {
    const minX = allowEdge ? -40 : this.margin;
    const minY = allowEdge ? -40 : this.margin;
    const maxX = allowEdge ? Math.max(40, boundsWidth + 40) : Math.max(this.margin + 10, boundsWidth - this.margin);
    const maxY = allowEdge ? Math.max(40, boundsHeight + 40) : heightSafe(boundsHeight, this.margin);

    let aimX = destX;
    let aimY = destY;
    const canAvoid =
      !allowEdge &&
      this.state !== 'hunt_moth' &&
      this.state !== 'wrap_cocoon' &&
      this.state !== 'exiting' &&
      this.state !== 'brush_cleanup';

    if (canAvoid) {
      let steerX = 0;
      let steerY = 0;
      let blocked = false;
      let inHardZone = false;
      const toDestX = destX - this.x;
      const toDestY = destY - this.y;
      const toDestDist = Math.hypot(toDestX, toDestY);
      const dirX = toDestDist > 1 ? toDestX / toDestDist : Math.cos(this.heading);
      const dirY = toDestDist > 1 ? toDestY / toDestDist : Math.sin(this.heading);

      if (this.crystalEscapeTimer > 0) {
        this.crystalEscapeTimer = Math.max(0, this.crystalEscapeTimer - dt);
        aimX = this.crystalEscapeX;
        aimY = this.crystalEscapeY;
      }

      let stickNearCount = 0;
      let stickAvgX = 0;
      let stickAvgY = 0;
      const stickList = Array.isArray(context.stickInsects) ? context.stickInsects : this.activeStickInsects;
      if ((this.state === 'prowl' || this.state === 'weave') && Array.isArray(stickList)) {
        const escapeSoftMul = this.crystalEscapeTimer > 0 ? 0.48 : 1.0;
        for (let i = 0; i < stickList.length; i += 1) {
          const s = stickList[i];
          if (!s || s.exitComplete || s.isEntering || s.isExiting) continue;
          const isHiddenStick = s.state === 'deep_hide' || (s.deepHideBlend || 0) > 0.35;
          const safeR = (isHiddenStick ? 58 : this.stickClearanceRadius) * escapeSoftMul;
          const softR = safeR + (isHiddenStick ? 18 : 26);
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
            // Если касательная ведёт в ближайшую стену — разворачиваем обход внутрь экрана
            const hitsRight = this.x > maxX - 58 && tx > 0.25;
            const hitsLeft = this.x < minX + 58 && tx < -0.25;
            const hitsBottom = this.y > maxY - 58 && ty > 0.25;
            const hitsTop = this.y < minY + 58 && ty < -0.25;
            if (hitsRight || hitsLeft || hitsBottom || hitsTop) {
              this.avoidDir = -this.avoidDir;
              tx = -tx;
              ty = -ty;
            }
            const w = clamp((softR - curDist) / (isHiddenStick ? 18 : 26), 0, 1);
            const radMul = curDist < safeR ? 0.95 : 0.45;
            steerX += (tx * 1.15 + nx * radMul) * w;
            steerY += (ty * 1.15 + ny * radMul) * w;
          }
        }
      }

      const mantis = context.mantis || null;
      if (
        mantis &&
        !mantis.exitComplete &&
        !mantis.isEntering &&
        !mantis.isExiting &&
        (mantis.flightHeight || 0) <= 0.25 &&
        typeof mantis.x === 'number' &&
        typeof mantis.y === 'number'
      ) {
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
        }
      }

      if (!blocked) {
        this.avoidDir = 0;
        this.crystalTrapTimer = Math.max(0, this.crystalTrapTimer - dt * 1.8);
      } else {
        // Если зажало между препятствием и краем экрана — мягко выводим внутрь и меняем цель
        let pinned = false;
        if (this.x > maxX - 36) {
          steerX -= 1.25;
          pinned = true;
        } else if (this.x < minX + 36) {
          steerX += 1.25;
          pinned = true;
        }
        if (this.y > maxY - 36) {
          steerY -= 1.25;
          pinned = true;
        } else if (this.y < minY + 36) {
          steerY += 1.25;
          pinned = true;
        }
        const rawSteerMag = Math.hypot(steerX, steerY);
        if (stickNearCount > 0 && (stickNearCount >= 2 || pinned) && (inHardZone || rawSteerMag < 0.45)) {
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
            const padX = Math.min(115, boundsWidth * 0.16);
            const padY = Math.min(100, boundsHeight * 0.16);
            this.crystalEscapeX = clamp(this.x + escX * 220, padX, Math.max(padX + 20, boundsWidth - padX));
            this.crystalEscapeY = clamp(this.y + escY * 220, padY, Math.max(padY + 20, boundsHeight - padY));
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
        if (pinned && this.state === 'prowl' && inHardZone) {
          this.pickNextTarget(boundsWidth, boundsHeight);
        }
      }

      const steerMag = Math.hypot(steerX, steerY);
      if (steerMag > 0.05) {
        const blend = inHardZone ? 1.0 : clamp(steerMag, 0, 0.9);
        const nx = steerX / steerMag;
        const ny = steerY / steerMag;
        aimX = lerp(aimX, this.x + nx * 120, blend);
        aimY = lerp(aimY, this.y + ny * 120, blend);
      }
    }

    const dx = aimX - this.x;
    const dy = aimY - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 1.5) {
      const desiredHeading = Math.atan2(dy, dx);
      this.turnTowardAngle(desiredHeading, turnSpeed, dt);

      const step = Math.min(dist, speed * dt);
      this.x = clamp(this.x + (dx / dist) * step, minX, maxX);
      this.y = clamp(this.y + (dy / dist) * step, minY, maxY);
      this.constrainPosition(boundsWidth, boundsHeight, context, allowEdge, dt);
    } else {
      this.turnRateActual = 0;
    }

    return Math.hypot(destX - this.x, destY - this.y);
  }

  updateLegPhysics(dt, speedMag, isGrabStance = false, isAmbushStill = false, isFreezeStill = false, isBurstMove = false, isBrushSweeping = false) {
    if (isFreezeStill) {
      for (let i = 0; i < this.legConfigs.length; i += 1) {
        const cfg = this.legConfigs[i];
        const leg = this.legs[i];
        leg.stepping = false;
        leg.urgent = false;
        leg.stepProgress = 0;
        leg.liftHeight = 0;
        const hip = this.localToWorld(cfg.hipX, cfg.hipY, this.x, this.y, this.heading, _hunterPtA);
        const hardMaxReach = (cfg.seg1 + cfg.seg2) * 1.06;
        const fdx = leg.footX - hip.x;
        const fdy = leg.footY - hip.y;
        const fDist = Math.hypot(fdx, fdy);
        if (fDist > hardMaxReach) {
          const k = hardMaxReach / fDist;
          leg.footX = hip.x + fdx * k;
          leg.footY = hip.y + fdy * k;
        }
      }
      return;
    }

    const isFastMove = isBurstMove || speedMag > 145 || this.turnRateActual > 2.2;
    const isTurningSharp = this.turnRateActual > 1.2;
    const burstFactor = isBrushSweeping ? 1.85 : isTurningSharp ? 1.35 : isFastMove ? 1.18 : 1.0;
    const speedFactor = (isGrabStance ? 0.9 : clamp(0.75 + speedMag / 200, 0.75, 1.42)) * burstFactor;
    const runBlend = isGrabStance || isAmbushStill ? 0 : clamp((speedMag - 65) / 145, 0, 1);
    let airborneCount = 0;
    let frontPullSum = 0;
    for (let i = 0; i < this.legs.length; i += 1) {
      if (this.legs[i].stepping) airborneCount += 1;
    }

    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];

      if (isBrushSweeping && cfg.isFront && !leg.stepping && Math.random() < dt * 11) {
        leg.stepping = true;
        leg.stepProgress = 0;
        leg.startX = leg.footX;
        leg.startY = leg.footY;
        const sweepSide = Math.sin(this.time * 18 + i) * 16;
        const brushGoal = this.localToWorld(
          cfg.hipX + cfg.side * (cfg.spreadOut + 6) + sweepSide,
          cfg.hipY + cfg.forwardPull + 12,
          this.x,
          this.y,
          this.heading,
          _hunterPtB
        );
        leg.goalX = brushGoal.x;
        leg.goalY = brushGoal.y;
        leg.arcSide = cfg.side * 6.5;
        airborneCount += 1;
      }

      const moveBlend = clamp((speedMag - 2.0) / 14.0, 0, 1);
      const driftAmp = isAmbushStill ? 0.35 : lerp(2.0, lerp(3.4, 2.0, runBlend), moveBlend);
      const individualDrift =
        Math.sin(this.time * cfg.freq + cfg.phase) * driftAmp +
        Math.cos(this.time * (cfg.freq * 0.63) + cfg.phase * 1.7) * (isAmbushStill ? 0.2 : 1.2);

      // Задние лапы тоже выносятся с положительным упреждением, чтобы делать широкий толчок назад
      const isRearPair = i >= 6;
      const stridePush = moveBlend > 0.01
        ? (cfg.isFront
          ? lerp(8.0, 13.5, runBlend)
          : isRearPair
            ? lerp(6.5, 17.5, runBlend)
            : lerp(6.0, 14.5, runBlend)) * moveBlend
        : 0;
      const spreadAdd = runBlend * (cfg.isFront ? 2.5 : isRearPair ? 4.5 : 3.5);
      const hip = this.localToWorld(cfg.hipX, cfg.hipY, this.x, this.y, this.heading, _hunterPtA);
      const ideal = this.computeIdealFoot(
        cfg,
        this.x,
        this.y,
        this.heading,
        stridePush,
        this.weightShift,
        individualDrift,
        spreadAdd,
        _hunterPtB
      );

      const overstretchDist = (cfg.seg1 + cfg.seg2) * 0.96;
      const hardMaxReach = (cfg.seg1 + cfg.seg2) * 1.08;
      // Не даём целевой точке выйти за пределы комфортной длины лапы
      const idealLimit = overstretchDist * 0.96;
      const idx = ideal.x - hip.x;
      const idy = ideal.y - hip.y;
      const iDist = Math.hypot(idx, idy);
      if (iDist > idealLimit) {
        const ik = idealLimit / iDist;
        ideal.x = hip.x + idx * ik;
        ideal.y = hip.y + idy * ik;
      }

      if (leg.stepping) {
        const urgentMul = leg.urgent ? 1.35 : 1.0;
        leg.stepProgress = Math.min(1, leg.stepProgress + dt * cfg.stepRate * speedFactor * urgentMul);
        const t = leg.stepProgress;
        const smooth = t * t * (3 - 2 * t);
        if (cfg.isFront && t > 0.45) {
          frontPullSum += Math.sin(((t - 0.45) / 0.55) * Math.PI);
        }

        // Подтягиваем цель шага за движущимся корпусом, чтобы лапа не отставала в погоне
        if (!isBrushSweeping || !cfg.isFront) {
          const goalFollow = Math.min(1, dt * (isFastMove ? 14 : 8));
          leg.goalX = lerp(leg.goalX, ideal.x, goalFollow);
          leg.goalY = lerp(leg.goalY, ideal.y, goalFollow);
        }

        const curveArc = Math.sin(t * Math.PI) * leg.arcSide;
        const perpX = -Math.sin(this.heading) * curveArc;
        const perpY = Math.cos(this.heading) * curveArc;

        leg.footX = leg.startX + (leg.goalX - leg.startX) * smooth + perpX;
        leg.footY = leg.startY + (leg.goalY - leg.startY) * smooth + perpY;
        leg.liftHeight = Math.sin(t * Math.PI) * (isBrushSweeping && cfg.isFront ? 8.5 : isGrabStance && cfg.isFront ? 6.2 : isAmbushStill ? 1.4 : lerp(4.6, cfg.isFront ? 8.2 : 6.8, runBlend));

        if (leg.stepProgress >= 1) {
          leg.stepping = false;
          leg.urgent = false;
          leg.stepProgress = 0;
          leg.liftHeight = 0;
          leg.footX = leg.goalX;
          leg.footY = leg.goalY;
          airborneCount = Math.max(0, airborneCount - 1);
        }
      } else {
        const hipToFoot = Math.hypot(leg.footX - hip.x, leg.footY - hip.y);
        if (hipToFoot > overstretchDist) {
          // Срочный шаг в обход лимита airborneCount < 4, если лапа сильно отстала
          leg.stepping = true;
          leg.urgent = true;
          leg.stepProgress = 0;
          leg.startX = leg.footX;
          leg.startY = leg.footY;
          leg.goalX = ideal.x;
          leg.goalY = ideal.y;
          leg.arcSide = randomBetween(-3.8, 3.8) * (cfg.isFront ? 1.2 : 0.85);
          airborneCount += 1;
        } else {
          const drift = Math.hypot(ideal.x - leg.footX, ideal.y - leg.footY);
          const turnAdjustment = isTurningSharp ? -3.8 : 0;
          const straightRunBonus = !isTurningSharp ? runBlend * (cfg.isFront ? 6.5 : 10.5) : 0;
          const threshold = Math.max(9.5, cfg.stepThreshold + turnAdjustment + straightRunBonus + (isAmbushStill ? 8.0 : 0));

          if (drift > threshold && airborneCount < 4) {
            leg.stepping = true;
            leg.urgent = false;
            leg.stepProgress = 0;
            leg.startX = leg.footX;
            leg.startY = leg.footY;
            leg.goalX = ideal.x;
            leg.goalY = ideal.y;
            leg.arcSide = randomBetween(-3.8, 3.8) * (cfg.isFront ? 1.2 : 0.85) * (1 + runBlend * 0.45);
            airborneCount += 1;
          }
        }
      }

      // Жёсткий предел длины лапы, чтобы она не вытягивалась как резинка
      const fdx = leg.footX - hip.x;
      const fdy = leg.footY - hip.y;
      const fDist = Math.hypot(fdx, fdy);
      if (fDist > hardMaxReach) {
        const k = hardMaxReach / fDist;
        leg.footX = hip.x + fdx * k;
        leg.footY = hip.y + fdy * k;
      }
    }

    const targetSurge = runBlend > 0.05 && !isTurningSharp
      ? clamp((1.4 + frontPullSum * 1.4) * runBlend, 0, 3.8)
      : 0;
    this.runSurge = lerp(this.runSurge, targetSurge, Math.min(1, dt * 10));
  }

  updateCocoons(dt, boundsWidth, boundsHeight) {
    for (let i = this.cocoons.length - 1; i >= 0; i -= 1) {
      const c = this.cocoons[i];

      if (c.wrapping) {
        c.weaveProgress = Math.min(1, c.weaveProgress + dt * 0.45);
        if (c.moth) {
          c.moth.x = c.x;
          c.moth.y = c.y;
          c.moth.cocoonProgress = c.weaveProgress;
        }
        if (c.weaveProgress >= 1) {
          c.wrapping = false;
          c.fading = true;
          if (this.activeCocoon === c) {
            this.activeCocoon = null;
          }
          if (this.state === 'wrap_cocoon') {
            if (this.isClicked) {
              this.lockedSpotX = this.x;
              this.lockedSpotY = this.y;
              this.holdBehavior = 'watch';
              this.holdBehaviorTimer = randomBetween(2.0, 3.6);
              this.threatDisplayTimer = 0;
              this.enterState('grab_stance', boundsWidth, boundsHeight);
            } else {
              this.enterState('prowl', boundsWidth, boundsHeight);
              if (this.groomCooldown <= 0 && Math.random() < 0.55) {
                this.groomTimer = randomBetween(2.2, 3.6);
                this.groomPhase = 0;
                this.groomCooldown = randomBetween(18, 30);
                this.ambushStillTimer = 0;
              }
            }
          }
        }
        continue;
      }

      if (c.fading) {
        c.holdTimer = Math.max(0, c.holdTimer - dt);
        if (c.holdTimer <= 0) {
          if (!c.falling) {
            c.falling = true;
            spawnCocoonWebDebris(c);
            c.weaveProgress = 0;
            c.fallVx = randomBetween(-14, 14);
            c.fallVy = 14;
            c.fallSpin = randomBetween(-1.2, 1.2);
          }

          c.fallVy = Math.min(185, (c.fallVy || 14) + 145 * dt);
          c.x += (c.fallVx || 0) * dt;
          c.y += c.fallVy * dt;
          if (c.pattern) {
            c.pattern.tilt += (c.fallSpin || 0) * dt;
          }
          c.alpha = Math.max(0, c.alpha - dt * 0.52);

          if (c.moth) {
            c.moth.x = c.x;
            c.moth.y = c.y;
            c.moth.opacity = c.alpha;
          }
          if (c.alpha <= 0.01 || c.y > boundsHeight + 40) {
            if (c.moth) {
              if (typeof c.moth.beginRespawnHide === 'function') {
                c.moth.beginRespawnHide(boundsWidth, boundsHeight, this.lastDamageMarks);
              } else {
                c.moth.opacity = 1;
                c.moth.state = 'eliminated';
                c.moth.cocoonProgress = 0;
              }
            }
            this.cocoons.splice(i, 1);
          }
        }
      }
    }
  }

  findNearestMovingObject(context = {}) {
    let best = null;
    let bestDist = 175;
    const fireflies = context.fireflies;
    if (Array.isArray(fireflies)) {
      for (const f of fireflies) {
        if (!f || f.isHidden || f.isConsumed || typeof f.x !== 'number') continue;
        const d = Math.hypot(f.x - this.x, f.y - this.y);
        if (d < bestDist) {
          bestDist = d;
          best = { x: f.x, y: f.y, dist: d };
        }
      }
    }
    if (this.isMothValidTarget(this.preyMoth, context.moths)) {
      const d = Math.hypot(this.preyMoth.x - this.x, this.preyMoth.y - this.y);
      if (d < bestDist) {
        bestDist = d;
        best = { x: this.preyMoth.x, y: this.preyMoth.y, dist: d };
      }
    }
    return best;
  }

  update(dt, cursorX, cursorY, boundsWidth = 1280, boundsHeight = 720, context = {}) {
    if (this.exitComplete) return;
    dt = clamp(dt || 0, 0, 0.1);
    this._didConstrain = false;
    if (this.time > TIME_WRAP) {
      this.time %= TIME_WRAP;
    }
    if (this.eventFrontWavePhase > TWO_PI * 100) {
      this.eventFrontWavePhase %= TWO_PI;
    }

    const w = Math.max(200, boundsWidth || context.boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || context.boundsHeight || 720);
    this.idleBlend = context.idleBlend || 0;
    this.activeStickInsects = Array.isArray(context.stickInsects) ? context.stickInsects : [];

    if (this.state === 'brush_cleanup') {
      this.brushContext = context;
      const oldX = this.x;
      const oldY = this.y;
      this.time += dt * 1.5;
      const stillCleaning = this.updateBrushCleanup(dt, w, h);
      if (stillCleaning) {
        const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
        const isSweeping = this.brushPhase === 'sweep';
        this.updateLegPhysics(dt, speedMag, false, false, false, isSweeping, isSweeping);
      }
      return;
    }

    if (this.state === 'exiting') {
      const dist = this.moveToward(
        this.exitTargetX ?? w + 34,
        this.exitTargetY ?? h + 34,
        135,
        dt,
        w,
        h,
        10.0,
        context,
        true
      );
      this.time += dt * 1.55;
      this.updateLegPhysics(dt, 135, false, false, false, true, false);
      if (dist <= 6 || this.x < -28 || this.y < -28 || this.x > w + 28 || this.y > h + 28) {
        this.exitComplete = true;
      }
      return;
    }

    if (Array.isArray(context.damageMarks)) {
      this.lastDamageMarks = context.damageMarks;
    }

    if (this.pendingWebTimer > 0) {
      this.pendingWebTimer = Math.max(0, this.pendingWebTimer - dt);
      if (this.pendingWebTimer <= 0 || !this.pendingWeb || this.pendingWeb.progress >= 1) {
        this.pendingWeb = null;
        this.pendingWebTimer = 0;
      }
    }

    const spiderEvent = context.spiderEvent || null;
    const isMirrorDance = Boolean(spiderEvent && spiderEvent.type === 'dance' && spiderEvent.phase !== 'idle');

    if (!this.isEnteringFromEdge && !isMirrorDance) {
      this.evaluateMoths(context.moths, context.damageMarks, dt, context);
    }

    const tr = this.temperament;
    const oldX = this.x;
    const oldY = this.y;
    const hasValidCursor = cursorX > -5000 && cursorY > -5000;
    const distToCursor = hasValidCursor ? Math.hypot(cursorX - this.x, cursorY - this.y) : Infinity;

    let cursorFledAway = false;
    if (this.cursorIgnoreCooldown > 0) {
      this.cursorIgnoreCooldown = Math.max(0, this.cursorIgnoreCooldown - dt);
    }
    if (hasValidCursor) {
      if (this.lastCursorX !== null && this.lastCursorY !== null) {
        const movedDist = Math.hypot(cursorX - this.lastCursorX, cursorY - this.lastCursorY);
        const prevDistToCursor = Math.hypot(this.lastCursorX - this.x, this.lastCursorY - this.y);
        const movedAway = distToCursor - prevDistToCursor;
        cursorFledAway = movedDist > 34 && movedAway > 22 && distToCursor > this.standoffDistance + 18;
        if (movedDist > 25 && !cursorFledAway) {
          this.cursorIgnoreCooldown = 0;
          this.cursorMovedSinceReaction = true;
        }
      }
      this.lastCursorX = cursorX;
      this.lastCursorY = cursorY;
    } else {
      this.lastCursorX = null;
      this.lastCursorY = null;
    }

    if (this.impulseCooldown > 0) this.impulseCooldown = Math.max(0, this.impulseCooldown - dt);
    if (this.impulseBurstTimer > 0) this.impulseBurstTimer = Math.max(0, this.impulseBurstTimer - dt);
    if (this.runLungeCooldown > 0) this.runLungeCooldown = Math.max(0, this.runLungeCooldown - dt);
    if (this.runLungeTimer > 0) this.runLungeTimer = Math.max(0, this.runLungeTimer - dt);
    if (this.archetypeFlashTimer > 0) this.archetypeFlashTimer = Math.max(0, this.archetypeFlashTimer - dt);
    if (this.groomCooldown > 0) this.groomCooldown = Math.max(0, this.groomCooldown - dt);
    if (this.inspectHoleCooldown > 0) this.inspectHoleCooldown = Math.max(0, this.inspectHoleCooldown - dt);
    if (this.threatDisplayTimer > 0) this.threatDisplayTimer = Math.max(0, this.threatDisplayTimer - dt);
    if (this.provocationSurgeTimer > 0) this.provocationSurgeTimer = Math.max(0, this.provocationSurgeTimer - dt);
    if (this.provocationCooldown > 0) this.provocationCooldown = Math.max(0, this.provocationCooldown - dt);
    if (this.huntWindupTimer > 0) this.huntWindupTimer = Math.max(0, this.huntWindupTimer - dt);

    // Во время «Зеркального танца» курсор не отвлекает Мисливця
    const inCursorZone =
      !isMirrorDance &&
      !this.isEnteringFromEdge &&
      (this.state === 'approach_cursor' || this.state === 'grab_stance') &&
      (this.isClicked || (hasValidCursor && distToCursor < this.deaggroRadius));

    if (inCursorZone && this.cursorReactionTimer > 0) {
      this.cursorReactionTimer = Math.max(0, this.cursorReactionTimer - dt);
    }

    const threatRadius = this.aggroRadius * (0.85 + tr.aggression * 0.2 + tr.vigilance * 0.12);
    if (
      !isMirrorDance &&
      !this.isEnteringFromEdge &&
      this.cursorIgnoreCooldown <= 0 &&
      (this.state === 'prowl' || this.state === 'weave') &&
      hasValidCursor &&
      distToCursor <= threatRadius
    ) {
      this.cursorReactionCount = 1;
      this.cursorMaxReactions = 3 + Math.floor(Math.random() * 2); // 3-4 реакции
      this.cursorMovedSinceReaction = false;
      this.chooseCursorReaction(false);
      if (this.cursorReaction === 'freeze') {
        this.enterState('grab_stance', w, h, cursorX, cursorY, context);
      } else if (this.cursorReaction === 'threat' && tr.aggression >= 0.65 && Math.random() < tr.aggression * 0.65) {
        this.threatDisplayTimer = 1.1 + tr.aggression * 0.8;
        this.enterState('grab_stance', w, h, cursorX, cursorY, context);
      } else {
        this.enterState('approach_cursor', w, h, cursorX, cursorY, context);
      }
    } else if (
      (this.state === 'approach_cursor' || this.state === 'grab_stance') &&
      !this.isClicked &&
      (cursorFledAway || isMirrorDance || !hasValidCursor || distToCursor >= this.deaggroRadius || (this.threatDisplayTimer <= 0 && this.cursorReactionTimer <= 0))
    ) {
      if (cursorFledAway) {
        this.cursorIgnoreCooldown = 0.85;
        this.cursorReactionCount = 0;
        this.threatDisplayTimer = 0;
        this.provocationSurgeTimer = 0;
        this.enterState('prowl', w, h, null, null, context);
      } else {
        const stillNearCursor = !isMirrorDance && hasValidCursor && distToCursor < this.deaggroRadius;
        if (stillNearCursor && (this.cursorMovedSinceReaction || this.cursorReactionCount < this.cursorMaxReactions)) {
        if (this.cursorMovedSinceReaction) {
          this.cursorReactionCount = 1;
          this.cursorMovedSinceReaction = false;
        } else {
          this.cursorReactionCount += 1;
        }
        this.chooseCursorReaction(true);
        if (this.cursorReaction === 'freeze') {
          this.enterState('grab_stance', w, h, cursorX, cursorY, context);
        } else if (this.cursorReaction === 'threat' && tr.aggression >= 0.65 && Math.random() < tr.aggression * 0.65) {
          this.threatDisplayTimer = 1.0 + tr.aggression * 0.7;
          this.enterState('grab_stance', w, h, cursorX, cursorY, context);
        } else {
          this.enterState('approach_cursor', w, h, cursorX, cursorY, context);
        }
      } else {
        if (stillNearCursor) {
          this.cursorIgnoreCooldown = randomBetween(8, 14);
        }
        this.cursorReactionCount = 0;
        this.threatDisplayTimer = 0;
        this.provocationSurgeTimer = 0;
        this.enterState('prowl', w, h, null, null, context);
        if (stillNearCursor) {
            this.pickTargetAwayFromPoint(cursorX, cursorY, w, h);
          }
        }
      }
    }

    if (!inCursorZone && this.updateSpiderEventBehavior(dt, w, h, spiderEvent, context.gentleSpider || null)) {
      this.updateCocoons(dt, w, h);
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateLegPhysics(dt, speedMag, false, false, false, false, false);
      return;
    }

    // Мирная мульти-сцена: спокойный проход мимо («Урок маскировки») или синхронный кивок («Шёлковый гамак»)
    const cozy = context.cozyScene;
    if (!inCursorZone && cozy && cozy.acidSpider === this && !this.isEnteringFromEdge && !this.isClicked) {
      this.curiosityGreenBlend = lerp(this.curiosityGreenBlend, 0.55, Math.min(1, dt * 3.5));
      this.huntColorBlend = lerp(this.huntColorBlend, 0, Math.min(1, dt * 5));
      if (cozy.type === 'camouflage_lesson' || cozy.type === 'web_labyrinth_train' || cozy.type === 'constellation_commotion') {
        this.clearSpiderEventAnim(dt);
        const passSpd = cozy.type === 'web_labyrinth_train' ? 78 : (cozy.type === 'constellation_commotion' ? 60 : 44);
        this.moveToward(cozy.acidPassX, cozy.acidPassY, passSpd, dt, w, h, 5.2, {});
      } else if (cozy.acidGesture) {
        const ang = Math.atan2(cozy.focusY - this.y, cozy.focusX - this.x);
        this.turnTowardAngle(ang, 6.2, dt);
        this.time += dt * 1.1;
        this.eventGestureType = cozy.acidGesture;
        this.eventGesturePhase = clamp(cozy.gestureProgress ?? 0, 0, 1);
        const s = Math.sin(this.eventGesturePhase * Math.PI);
        if (this.eventGestureType === 'sway') {
          const sway = Math.sin(this.eventGesturePhase * Math.PI * 2) * 6.0;
          this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, -Math.sin(this.heading) * sway, Math.min(1, dt * 8));
          this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, Math.cos(this.heading) * sway, Math.min(1, dt * 8));
        } else {
          const fwd = s * 6.2;
          this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, Math.cos(this.heading) * fwd, Math.min(1, dt * 8));
          this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, Math.sin(this.heading) * fwd, Math.min(1, dt * 8));
        }
        this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.28 * s, Math.min(1, dt * 8));
        this.eventFrontWavePhase = this.eventGesturePhase * Math.PI * 4;
      }
      this.updateCocoons(dt, w, h);
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateLegPhysics(dt, speedMag, false, false, false, false, false);
      return;
    }

    // Ответная реакция на общение или стойку угрозы Регента (social_spider / threat_display)
    const mantis = context.mantis;
    const mantisSocial = Boolean(
      mantis &&
      !mantis.exitComplete &&
      mantis.state === 'social_spider' &&
      mantis.socialPartner === this
    );
    const mantisThreat = Boolean(
      mantis &&
      !mantis.exitComplete &&
      mantis.state === 'threat_display' &&
      (mantis.threatTarget === this || Math.hypot(mantis.x - this.x, mantis.y - this.y) <= 170)
    );
    if (
      !isMirrorDance &&
      !this.isEnteringFromEdge &&
      !inCursorZone &&
      this.state !== 'hunt_moth' &&
      this.state !== 'wrap_cocoon' &&
      (mantisSocial || mantisThreat)
    ) {
      if (this.state === 'weave') {
        this.rememberInterruptedWeb();
        this.state = 'prowl';
      }
      this.clearProwlSubstates();
      const angToMantis = Math.atan2(mantis.y - this.y, mantis.x - this.x);
      const dxM = this.x - mantis.x;
      const dyM = this.y - mantis.y;
      const distM = Math.hypot(dxM, dyM);
      const socialMinDist = this.mantisClearanceRadius + 18;
      if (distM < socialMinDist - 2) {
        const nx = distM > 0.001 ? dxM / distM : -Math.cos(angToMantis);
        const ny = distM > 0.001 ? dyM / distM : -Math.sin(angToMantis);
        const overlap = socialMinDist - distM;
        const stepBack = Math.min(overlap * Math.min(1, dt * 4.5), 72 * dt);
        this.x = clamp(this.x + nx * stepBack, this.margin, Math.max(this.margin + 10, w - this.margin));
        this.y = clamp(this.y + ny * stepBack, this.margin, heightSafe(h, this.margin));
      }
      const socialSpeedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;

      if (mantisThreat) {
        this.threatDisplayTimer = Math.max(this.threatDisplayTimer, 0.35);
        this.huntColorBlend = lerp(this.huntColorBlend, 0.9, Math.min(1, dt * 6.5));
        this.curiosityGreenBlend = lerp(this.curiosityGreenBlend, 0, Math.min(1, dt * 6));
        this.time += dt * 1.4;
        this.weightShift = Math.sin(this.time * 4.4) * 0.58;
        this.turnTowardAngle(angToMantis + this.weightShift * 0.12, 9.0, dt);
        this.clearSpiderEventAnim(dt);
        this.updateCocoons(dt, w, h);
        this.updateLegPhysics(dt, socialSpeedMag, true, false, false, false, false);
      } else {
        this.threatDisplayTimer = 0;
        this.turnTowardAngle(angToMantis, 7.2, dt);
        this.time += dt * 1.15;
        this.curiosityGreenBlend = lerp(this.curiosityGreenBlend, 0.78, Math.min(1, dt * 4.5));
        this.huntColorBlend = lerp(this.huntColorBlend, 0, Math.min(1, dt * 5));
        this.weightShift = Math.sin(this.time * 3.4) * 0.25;
        this.eventGestureType = 'wave_both';
        this.eventFrontWavePhase += dt * 5.6;
        this.eventFrontWaveAmount = lerp(this.eventFrontWaveAmount, 0.78, Math.min(1, dt * 8));
        this.eventBodyOffsetX = lerp(this.eventBodyOffsetX, 0, Math.min(1, dt * 8));
        this.eventBodyOffsetY = lerp(this.eventBodyOffsetY, 0, Math.min(1, dt * 8));
        this.updateCocoons(dt, w, h);
        this.updateLegPhysics(dt, socialSpeedMag, false, false, false, false, false);
      }
      return;
    }

    this.clearSpiderEventAnim(dt);

    // Ответная реакция на запугивание жука-оленя: повернуться и ненадолго встать в угрожающую стойку
    if (this.stagReactCooldown > 0) {
      this.stagReactCooldown = Math.max(0, this.stagReactCooldown - dt);
    }
    const canReactToStag =
      !isMirrorDance &&
      !this.isEnteringFromEdge &&
      !inCursorZone &&
      this.state !== 'hunt_moth' &&
      this.state !== 'wrap_cocoon';

    if (canReactToStag) {
      if (this.stagStanceTimer > 0 && this.stagThreatSource && !this.stagThreatSource.exitComplete) {
        this.stagStanceTimer = Math.max(0, this.stagStanceTimer - dt);
        this.threatDisplayTimer = Math.max(this.threatDisplayTimer, 0.35);
        this.huntColorBlend = lerp(this.huntColorBlend, 0.92, Math.min(1, dt * 7.0));
        this.time += dt * 1.45;
        this.weightShift = Math.sin(this.time * 4.5) * 0.65;

        const ang = Math.atan2(this.stagThreatSource.y - this.y, this.stagThreatSource.x - this.x);
        this.turnTowardAngle(ang + this.weightShift * 0.12, 9.5, dt);

        if (this.stagStanceTimer <= 0) {
          this.stagThreatSource = null;
          this.stagReactCooldown = randomBetween(12, 22);
        }

        this.updateCocoons(dt, w, h);
        this.updateLegPhysics(dt, 0, true, false, false, false, false);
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
          if (this.state === 'weave') {
            this.rememberInterruptedWeb();
            this.state = 'prowl';
          }
          this.clearProwlSubstates();
          this.stagThreatSource = threateningBeetle;
          this.stagStanceTimer = randomBetween(1.6, 2.5);
          this.threatDisplayTimer = Math.max(this.threatDisplayTimer, this.stagStanceTimer);
        }
      }
    } else {
      this.stagStanceTimer = 0;
      this.stagThreatSource = null;
    }

// Реакция на 3 взмаха по своей паутине — подбегаем проверить сеть
 if (
      !this.isEnteringFromEdge &&
      !inCursorZone &&
      (this.state === 'prowl' || this.state === 'weave') &&
      Array.isArray(context.webPulses) &&
      context.webPulses.length > 0
    ) {
      let myPulse = null;
      for (let i = 0; i < context.webPulses.length; i += 1) {
        const p = context.webPulses[i];
        if (
          p &&
          !p.handledBySpider &&
          p.owner === 'realistic_spider' &&
          (!p.webRef || (Array.isArray(this.webs) && this.webs.includes(p.webRef)))
        ) {
          myPulse = p;
          break;
        }
      }
      if (myPulse) {
     myPulse.handledBySpider = true;
     if (this.state === 'weave') {
       this.rememberInterruptedWeb();
     }
     const safeH = heightSafe(h, this.margin);
     const maxW = Math.max(this.margin + 20, w - this.margin);
     this.state = 'prowl';
     this.targetX = clamp(myPulse.x, this.margin, maxW);
     this.targetY = clamp(myPulse.y, this.margin, safeH);
     this.clearProwlSubstates();
        this.inspectingWeb = myPulse.webRef || null;
        this.stateTimer = 4.2;
   }
 }

    const targetIrritationPulse =
      inCursorZone && this.cursorReaction === 'irritation'
        ? 0.5 + 0.5 * Math.sin(this.irritationPhase)
        : 0;
    this.irritationPulse += (targetIrritationPulse - this.irritationPulse) * Math.min(1, dt * 8.5);

    const isStudyingCursor = inCursorZone && this.cursorReaction === 'curiosity';
    const isHuntingMoth = this.state === 'hunt_moth' || this.state === 'wrap_cocoon';
    const curiosityWeight = clamp(
      (isStudyingCursor ? 0.95 : 0) +
      (this.inspectHoleTimer > 0 ? 0.95 : this.inspectHoleTarget ? 0.55 : 0) +
      (tr.curiosity - 0.45) * 0.85 +
      (this.scoutPauseTimer > 0 ? 0.25 : 0),
      0,
      1
    );
    this.curiosityGreenBlend += (curiosityWeight - this.curiosityGreenBlend) * Math.min(1, dt * 6.5);

    const ambushWeight = clamp(
      (this.ambushStillTimer > 0 || this.webAmbushTimer > 0 ? 0.88 : 0) +
      (this.huntWindupTimer > 0 ? 0.75 : 0) +
      (tr.ambush - 0.42) * 0.9,
      0,
      1
    );
    this.ambushYellowBlend += (ambushWeight - this.ambushYellowBlend) * Math.min(1, dt * 6.5);

    const targetGroomBlend = this.groomTimer > 0 ? 0.85 : 0;
    this.groomBlend += (targetGroomBlend - this.groomBlend) * Math.min(1, dt * 6.0);

    const targetWebTugBlend = this.webInspectTimer > 0 ? 0.85 : 0;
    this.webTugBlend += (targetWebTugBlend - this.webTugBlend) * Math.min(1, dt * 6.0);

    const activeSurge = this.provocationSurgeTimer > 0 ? 1 : 0;
    const activeThreat = this.threatDisplayTimer > 0 || isHuntingMoth ? 0.88 : 0;
    const traitAggro = clamp((tr.aggression - 0.42) * 0.95, 0, 0.72);
    const redSuppression = this.curiosityGreenBlend * 0.65 + this.ambushYellowBlend * 0.45;
    const targetHuntBlend = clamp(
      Math.max(activeSurge, activeThreat, traitAggro) * (1 - redSuppression * 0.75),
      0,
      1
    );
    this.huntColorBlend += (targetHuntBlend - this.huntColorBlend) * Math.min(1, dt * 7.5);

    const impulseBoost = this.impulseBurstTimer > 0 || this.provocationSurgeTimer > 0 ? 1.5 : 1.0;
    const speedMult =
      this.state === 'hunt_moth'
        ? 2.05
        : this.state === 'approach_cursor'
        ? 1.75
        : this.state === 'grab_stance'
        ? 1.45
        : 1.25 * impulseBoost;
    this.time += dt * speedMult;
    this.turnRateActual = 0;

    let isGrabStance = false;
    let isAmbushStill = false;
    let isFreezeStill = false;
    const isBurstMove = this.impulseBurstTimer > 0 || this.provocationSurgeTimer > 0 || this.runLungeTimer > 0;
    const lungeCurve = this.runLungeTimer > 0
      ? Math.sin(clamp(this.runLungeTimer / Math.max(0.05, this.runLungeDuration), 0, 1) * Math.PI)
      : 0;
    const lungeSpeedMul = 1 + lungeCurve * 0.75;
    this.abdomenSway *= Math.pow(0.15, dt);

    if (this.state === 'hunt_moth') {
      if (!this.isMothValidTarget(this.preyMoth, context.moths, context.mantis)) {
        this.clearPreyTarget();
        if (this.isClicked) {
          this.lockedSpotX = this.x;
          this.lockedSpotY = this.y;
          this.holdBehavior = 'watch';
          this.holdBehaviorTimer = randomBetween(1.8, 3.2);
          this.enterState('grab_stance', w, h, null, null, context);
        } else {
          this.enterState('prowl', w, h, null, null, context);
        }
      } else if (this.huntWindupTimer > 0) {
        isAmbushStill = true;
        this.turnTowardAngle(Math.atan2(this.preyMoth.y - this.y, this.preyMoth.x - this.x), 11, dt);
        this.weightShift = Math.sin(this.time * 4.0) * 0.08;
      } else {
        const distBeforeMove = Math.hypot(this.preyMoth.x - this.x, this.preyMoth.y - this.y);
        if (
          distBeforeMove > 70 &&
          this.runLungeCooldown <= 0 &&
          this.runLungeTimer <= 0 &&
          Math.random() < dt * (0.9 + tr.impulsivity * 0.8)
        ) {
          this.runLungeDuration = randomBetween(0.24, 0.34);
          this.runLungeTimer = this.runLungeDuration;
          this.runLungeCooldown = randomBetween(1.1, 2.2);
        }

        const huntSpeed =
          195 *
          (0.92 + tr.aggression * 0.24 + tr.impulsivity * 0.18 + tr.curiosity * 0.08) *
          (this.impulseBurstTimer > 0 ? 1.25 : 1.0) *
          lungeSpeedMul;
        const turnRate = 10 + tr.vigilance * 3.5 + tr.curiosity * 2.5;
        const distToMoth = this.moveToward(
          this.preyMoth.x,
          this.preyMoth.y,
          huntSpeed,
          dt,
          w,
          h,
          turnRate,
          context
        );
        this.weightShift = Math.sin(this.time * (5.5 + tr.impulsivity * 2.5)) * 0.26;
        if (distToMoth <= 26) {
          this.runLungeTimer = 0;
          const frontSpot = this.localToWorld(0, 18, this.x, this.y, this.heading, _hunterPtA);
          if (typeof this.preyMoth.clearEntanglement === 'function') {
            this.preyMoth.clearEntanglement();
          } else {
            this.preyMoth.tangledInWeb = null;
            this.preyMoth.tangleTimer = 0;
            this.preyMoth.tangleAnchorX = null;
            this.preyMoth.tangleAnchorY = null;
          }
          this.preyMoth.startCocoon(this.lastDamageMarks);
          const newCocoon = {
            x: clamp(frontSpot.x, this.margin * 0.5, w - this.margin * 0.5),
            y: clamp(frontSpot.y, this.margin * 0.5, heightSafe(h, this.margin * 0.5)),
            radius: 12,
            alpha: 0.95,
            weaveProgress: 0,
            wrapping: true,
            fading: false,
            holdTimer: 2.2,
            moth: this.preyMoth
          };
          newCocoon.moth.x = newCocoon.x;
          newCocoon.moth.y = newCocoon.y;
          this.cocoons.push(newCocoon);
          this.activeCocoon = newCocoon;
          this.preyMoth = null;
          this.state = 'wrap_cocoon';
        }
      }
    } else if (this.state === 'wrap_cocoon') {
      isGrabStance = true;
      this.weightShift = Math.sin(this.time * 5.5) * 0.45;
      if (this.activeCocoon && this.activeCocoon.wrapping) {
        const frontSpot = this.localToWorld(0, 18, this.x, this.y, this.heading, _hunterPtA);
        this.activeCocoon.x = frontSpot.x;
        this.activeCocoon.y = frontSpot.y;
        this.turnTowardAngle(
          Math.atan2(this.activeCocoon.y - this.y, this.activeCocoon.x - this.x),
          9,
          dt
        );
      } else if (this.isClicked) {
        this.lockedSpotX = this.x;
        this.lockedSpotY = this.y;
        this.holdBehavior = 'watch';
        this.holdBehaviorTimer = randomBetween(2.0, 3.6);
        this.enterState('grab_stance', w, h, null, null, context);
      } else {
        this.enterState('prowl', w, h, null, null, context);
      }
    } else if (this.state === 'approach_cursor' || this.state === 'grab_stance') {
      if (this.isClicked) {
        if (this.lockedSpotX !== null && this.lockedSpotY !== null) {
          this.x = this.lockedSpotX;
          this.y = this.lockedSpotY;
          this.constrainPosition(w, h, context, false, dt);
          this.lockedSpotX = this.x;
          this.lockedSpotY = this.y;
        }

        this.holdBehaviorTimer = Math.max(0, this.holdBehaviorTimer - dt);
        if (hasValidCursor && distToCursor < 82 && this.holdBehavior !== 'threat') {
          this.holdBehavior = 'threat';
          this.holdBehaviorTimer = randomBetween(1.1, 1.8);
        } else if (this.holdBehaviorTimer <= 0) {
          const modes = ['watch', 'crouch', 'curious', 'threat'];
          const nextPool = modes.filter((m) => m !== this.holdBehavior);
          this.holdBehavior = nextPool[Math.floor(Math.random() * nextPool.length)];
          this.holdBehaviorTimer = this.holdBehavior === 'threat'
            ? randomBetween(1.1, 1.9)
            : randomBetween(2.0, 3.8);
        }

        if (this.holdBehavior === 'threat') {
          isGrabStance = true;
          this.weightShift = Math.sin(this.time * 4.2) * 0.72;
        } else if (this.holdBehavior === 'crouch') {
          isAmbushStill = true;
          this.abdomenSway = Math.sin(this.time * 2.6) * 0.14;
          this.weightShift = this.abdomenSway * 0.3;
          this.ambushYellowBlend = lerp(this.ambushYellowBlend, 0.85, Math.min(1, dt * 4.5));
        } else if (this.holdBehavior === 'curious') {
          this.weightShift = Math.sin(this.time * 2.4) * 0.32;
          this.curiosityGreenBlend = lerp(this.curiosityGreenBlend, 0.88, Math.min(1, dt * 4.5));
        } else {
          this.weightShift = Math.sin(this.time * 1.8) * 0.18;
        }

        if (hasValidCursor) {
          const angleToCursor = Math.atan2(cursorY - this.y, cursorX - this.x);
          this.turnTowardAngle(angleToCursor + this.weightShift * 0.1, 8.5, dt);
        }
      } else if (this.cursorReaction === 'freeze') {
        isFreezeStill = true;
        this.abdomenSway = Math.sin(this.time * 4.2) * 0.16;
        this.weightShift = this.abdomenSway * 0.35;
        if (hasValidCursor) {
          this.turnTowardAngle(Math.atan2(cursorY - this.y, cursorX - this.x), 7, dt);
        }
      } else if (this.cursorReaction === 'provocation') {
        if (hasValidCursor) {
          if (this.provocationCooldown <= 0 && this.provocationSurgeTimer <= 0) {
            this.provocationSurgeTimer = 0.24;
            this.provocationCooldown = randomBetween(0.65, 1.1);
          }
          const lungeSpeed = this.provocationSurgeTimer > 0 ? 220 : 72;
          const stopDist = this.provocationSurgeTimer > 0 ? 28 : 66;
          if (distToCursor > stopDist) {
            this.moveToward(cursorX, cursorY, lungeSpeed, dt, w, h, 11, context);
          } else {
            this.turnTowardAngle(Math.atan2(cursorY - this.y, cursorX - this.x), 10, dt);
          }
          isGrabStance = this.provocationSurgeTimer > 0;
          this.weightShift = Math.sin(this.time * 8) * 0.28;
        }
      } else if (this.cursorReaction === 'irritation') {
        this.irritationPhase += dt * 6.8;
        if (hasValidCursor) {
          const wave = Math.sin(this.irritationPhase);
          const angleToCursor = Math.atan2(cursorY - this.y, cursorX - this.x);
          this.turnTowardAngle(angleToCursor, 10, dt);
          if (wave >= 0) {
            const desiredDist = 44;
            if (distToCursor > desiredDist) {
              this.moveToward(cursorX, cursorY, 155, dt, w, h, 10, context);
            }
          } else {
            const awayX = this.x - Math.cos(angleToCursor) * 44;
            const awayY = this.y - Math.sin(angleToCursor) * 44;
            this.moveToward(awayX, awayY, 138, dt, w, h, 9.5, context);
          }
          this.weightShift = Math.sin(this.irritationPhase * 1.4) * 0.28;
        }
      } else if (this.cursorReaction === 'curiosity') {
        if (hasValidCursor) {
          const angleToCursor = Math.atan2(cursorY - this.y, cursorX - this.x);
          const orbitRadius = 68;
          const desiredAngle = angleToCursor + this.orbitDirection * 1.25;
          const goalX = cursorX - Math.cos(angleToCursor) * orbitRadius + Math.cos(desiredAngle) * 28;
          const goalY = cursorY - Math.sin(angleToCursor) * orbitRadius + Math.sin(desiredAngle) * 28;
          this.moveToward(goalX, goalY, 88, dt, w, h, 8.5, context);
          this.turnTowardAngle(angleToCursor, 9.5, dt);
          this.weightShift = this.orbitDirection * 0.22;
        }
      } else {
        if (this.state === 'approach_cursor') {
          this.cursorApproachTimer += dt;
          if (hasValidCursor) {
            const safeH = heightSafe(h, this.margin);
            const maxW = Math.max(this.margin + 20, w - this.margin);
            const cx = clamp(cursorX, this.margin, maxW);
            const cy = clamp(cursorY, this.margin, safeH);
            const awayAng = Math.atan2(this.y - cy, this.x - cx);
            const freshX = clamp(cx + Math.cos(awayAng) * this.standoffDistance, this.margin, maxW);
            const freshY = clamp(cy + Math.sin(awayAng) * this.standoffDistance, this.margin, safeH);
            const trackK = Math.min(1, dt * 8.0);
            this.lockedSpotX = this.lockedSpotX === null ? freshX : lerp(this.lockedSpotX, freshX, trackK);
            this.lockedSpotY = this.lockedSpotY === null ? freshY : lerp(this.lockedSpotY, freshY, trackK);
          }
          const spotX = this.lockedSpotX ?? this.x;
          const spotY = this.lockedSpotY ?? this.y;
          const distToSpot = this.moveToward(spotX, spotY, 155, dt, w, h, 10.5, context);
          this.weightShift = Math.sin(this.time * 5) * 0.3;

          const atStandoff = hasValidCursor && Math.abs(distToCursor - this.standoffDistance) <= 12;
          if (distToSpot <= 10 || atStandoff || this.cursorApproachTimer >= 0.85) {
            this.lockedSpotX = this.x;
            this.lockedSpotY = this.y;
            this.constrainPosition(w, h, context, false, dt);
            this.enterState('grab_stance', w, h, cursorX, cursorY, context);
          }
        } else {
          isGrabStance = true;
            if (this.lockedSpotX !== null && this.lockedSpotY !== null) {
              this.x = this.lockedSpotX;
              this.y = this.lockedSpotY;
              this.constrainPosition(w, h, context, false, dt);
              this.lockedSpotX = this.x;
              this.lockedSpotY = this.y;
            }

          this.weightShift = Math.sin(this.time * 3.8);

          if (hasValidCursor) {
            const angleToCursor = Math.atan2(cursorY - this.y, cursorX - this.x);
            this.turnTowardAngle(angleToCursor + this.weightShift * 0.14, 10, dt);
          }
        }
      }
    } else if (this.state === 'prowl') {
      if (this.isEnteringFromEdge) {
        const distEnter = this.moveToward(this.targetX, this.targetY, 102, dt, w, h, 8.5, context, true);
        this.weightShift = Math.sin(this.time * 3.2) * 0.18;
        if (distEnter <= 7) {
          this.isEnteringFromEdge = false;
          this.constrainPosition(w, h, context);
          this.pickNextTarget(w, h);
        }
      } else {
        if (this.webInspectTimer > 0) {
          this.webInspectTimer = Math.max(0, this.webInspectTimer - dt);
          // Короткий ритм: выпад -> рывок-натяжение нити с оттяжкой брюшка
          const tugCycle = (this.time * 2.4) % 1;
          const isPulling = tugCycle > 0.45 && tugCycle < 0.78;
          this.weightShift = isPulling
            ? Math.sin(this.time * 14) * 0.36
            : Math.sin(this.time * 3.8) * 0.16;
          this.abdomenSway = isPulling ? Math.sin(this.time * 12) * 0.14 : this.abdomenSway;

          if (this.inspectingWeb) {
            const webAng = Math.atan2(this.inspectingWeb.centerY - this.y, this.inspectingWeb.centerX - this.x);
            this.turnTowardAngle(webAng + Math.sin(this.time * 3.1) * 0.18, 7.5, dt);
          }

          // В середине осмотра один раз перебегает к другой точке той же паутины
          if (
            !this.webTugRepositioned &&
            this.webInspectTimer > 0.6 &&
            this.webInspectTimer < 1.1 &&
            this.inspectingWeb &&
            Array.isArray(this.inspectingWeb.waypoints) &&
            this.inspectingWeb.waypoints.length > 1
          ) {
            this.webTugRepositioned = true;
            const wp = this.inspectingWeb.waypoints[Math.floor(Math.random() * this.inspectingWeb.waypoints.length)];
            if (wp) {
              const safeH = heightSafe(h, this.margin);
              const maxW = Math.max(this.margin + 20, w - this.margin);
              this.targetX = clamp(wp.x + randomBetween(-10, 10), this.margin, maxW);
              this.targetY = clamp(wp.y + randomBetween(-10, 10), this.margin, safeH);
              this.webInspectTimer = 0;
              this.stateTimer = 2.4;
            }
          } else if (this.webInspectTimer <= 0 && this.inspectingWeb && this.webs.includes(this.inspectingWeb)) {
            // После подтягивания нитей иногда остаётся в засаде прямо на этой сети
            this.webTugRepositioned = false;
            const ambushChance = clamp(0.28 + tr.ambush * 0.35, 0.2, 0.72);
            if (Math.random() < ambushChance) {
              this.webAmbushWeb = this.inspectingWeb;
              this.webAmbushTimer = randomBetween(3.2, 6.2) * (0.85 + tr.ambush * 0.45);
            }
            this.inspectingWeb = null;
          }
        } else if (this.webAmbushTimer > 0) {
          isAmbushStill = true;
          this.webAmbushTimer = Math.max(0, this.webAmbushTimer - dt);
          this.weightShift = Math.sin(this.time * 1.2) * 0.06;

          if (!this.webAmbushWeb || !this.webs.includes(this.webAmbushWeb)) {
            this.webAmbushTimer = 0;
            this.webAmbushWeb = null;
          } else {
            // Если рядом пролетает моль — мгновенный срыв из засады в атаку
            let ambushPrey = null;
            if (Array.isArray(context.moths)) {
              let bestD = 225;
              for (const m of context.moths) {
                if (!this.isMothValidTarget(m, context.moths, context.mantis)) continue;
                const d = Math.hypot(m.x - this.x, m.y - this.y);
                if (d < bestD) {
                  bestD = d;
                  ambushPrey = m;
                }
              }
            }
            if (ambushPrey) {
              this.attackMoth(ambushPrey, true, context.moths);
            } else if (hasValidCursor && distToCursor < 165) {
              this.turnTowardAngle(Math.atan2(cursorY - this.y, cursorX - this.x), 4.6, dt);
            }
          }
        } else if (this.groomTimer > 0) {
          this.groomTimer = Math.max(0, this.groomTimer - dt);
          this.groomPhase += dt * 4.8;
          this.weightShift = Math.sin(this.groomPhase * 0.85) * 0.14;
        } else if (this.inspectHoleTimer > 0) {
          this.inspectHoleTimer = Math.max(0, this.inspectHoleTimer - dt);
          const holeValid = Boolean(
            this.inspectHoleTarget &&
            Array.isArray(context.damageMarks) &&
            context.damageMarks.includes(this.inspectHoleTarget) &&
            !this.inspectHoleTarget.healing
          );
          if (!holeValid) {
            this.inspectHoleTimer = 0;
            this.inspectHoleTarget = null;
          } else {
            const hx = this.inspectHoleTarget.x;
            const hy = this.inspectHoleTarget.y;
            const angFromHole = Math.atan2(this.y - hy, this.x - hx);
            // Медленно переступает по дуге вокруг края дыры, то приближаясь, то чуть отступая
            const desiredR = 34 + Math.sin(this.time * 2.2) * 6.5;
            const nextAng = angFromHole + this.inspectHoleOrbitDir * 0.42;
            const orbitX = hx + Math.cos(nextAng) * desiredR;
            const orbitY = hy + Math.sin(nextAng) * desiredR;
            this.moveToward(orbitX, orbitY, 24, dt, w, h, 5.5, context);
            this.turnTowardAngle(Math.atan2(hy - this.y, hx - this.x), 8.5, dt);
            this.weightShift = Math.sin(this.time * 3.1) * 0.24;
            this.abdomenSway = Math.sin(this.time * 1.9) * 0.1;
          }
          if (this.inspectHoleTimer <= 0) {
            this.inspectHoleTarget = null;
            this.pickNextTarget(w, h);
            this.stateTimer = randomBetween(2.0, 4.0);
          }
        } else if (this.inspectHoleTarget) {
          this.stateTimer -= dt;
          const holeValid = Boolean(
            Array.isArray(context.damageMarks) &&
            context.damageMarks.includes(this.inspectHoleTarget) &&
            !this.inspectHoleTarget.healing
          );
          if (!holeValid || this.stateTimer <= 0) {
            this.inspectHoleTarget = null;
            this.pickNextTarget(w, h);
          } else {
            this.weightShift = Math.sin(this.time * 2.4) * 0.18;
            const distHole = this.moveToward(
              this.inspectHoleTarget.x,
              this.inspectHoleTarget.y,
              68,
              dt,
              w,
              h,
              8.0,
              context
            );
            if (distHole <= 38) {
              this.inspectHoleOrbitDir = Math.random() < 0.5 ? -1 : 1;
              this.inspectHoleTimer = randomBetween(2.4, 3.8);
            }
          }
        } else if (this.scoutPauseTimer > 0) {
          this.scoutPauseTimer = Math.max(0, this.scoutPauseTimer - dt);
          this.weightShift = Math.sin(this.time * 2.0) * 0.12;
          const movingObj = this.findNearestMovingObject(context);
          if (movingObj) {
            this.turnTowardAngle(Math.atan2(movingObj.y - this.y, movingObj.x - this.x), 6.5, dt);
          }
        } else if (this.ambushStillTimer > 0) {
          isAmbushStill = true;
          this.ambushStillTimer = Math.max(0, this.ambushStillTimer - dt);
          this.weightShift = Math.sin(this.time * 1.1) * 0.05;
          if (hasValidCursor && tr.vigilance >= 0.5 && distToCursor < 150) {
            this.turnTowardAngle(Math.atan2(cursorY - this.y, cursorX - this.x), 4.2, dt);
          }
        } else {
          this.stateTimer -= dt;

          if (
            !this.resumingPendingWeb &&
            tr.impulsivity >= 0.6 &&
            this.impulseCooldown <= 0 &&
            Math.random() < dt * (0.4 + tr.impulsivity * 0.8) * (1 - (this.idleBlend || 0) * 0.72)
          ) {
            this.impulseCooldown = randomBetween(1.6, 3.4);
            this.impulseBurstTimer = 0.5;
            this.pickNextTarget(w, h);
            this.turnTowardAngle(Math.atan2(this.targetY - this.y, this.targetX - this.x), 11, dt);
          }

          if (!this.resumingPendingWeb && tr.curiosity >= 0.65 && Math.random() < dt * (0.2 + tr.curiosity * 0.35)) {
            const movingObj = this.findNearestMovingObject(context);
            if (movingObj) {
              this.scoutPauseTimer = randomBetween(0.7, 1.4);
            }
          }

          if (!this.resumingPendingWeb && !this.inspectingWeb && this.groomCooldown <= 0 && Math.random() < dt * 0.08) {
            this.groomTimer = randomBetween(2.2, 3.8);
            this.groomPhase = 0;
            this.groomCooldown = randomBetween(20, 36);
          } else if (
            !this.resumingPendingWeb &&
            !this.inspectingWeb &&
            this.inspectHoleCooldown <= 0 &&
            Array.isArray(context.damageMarks) &&
            context.damageMarks.length > 0 &&
            Math.random() < dt * 0.16
          ) {
            let nearMark = null;
            let bestD = 260;
            for (const mk of context.damageMarks) {
              if (!mk || mk.isWatcherHole || mk.healing || typeof mk.x !== 'number' || typeof mk.y !== 'number') continue;
              const d = Math.hypot(mk.x - this.x, mk.y - this.y);
              if (d < bestD) {
                bestD = d;
                nearMark = mk;
              }
            }
            if (nearMark) {
              this.inspectHoleTarget = nearMark;
              this.inspectHoleCooldown = randomBetween(18, 32);
              this.stateTimer = 5.0;
            }
          }

          if (tr.vigilance >= 0.6 && hasValidCursor && distToCursor < 155) {
            this.turnTowardAngle(Math.atan2(cursorY - this.y, cursorX - this.x), 5.5, dt);
          }

          const distToTarget = Math.hypot(this.targetX - this.x, this.targetY - this.y);
          if (
            distToTarget > 120 &&
            this.runLungeCooldown <= 0 &&
            this.runLungeTimer <= 0 &&
            Math.random() < dt * (0.18 + tr.impulsivity * 0.35)
          ) {
            this.runLungeDuration = randomBetween(0.24, 0.32);
            this.runLungeTimer = this.runLungeDuration;
            this.runLungeCooldown = randomBetween(2.2, 4.2);
          }

          this.weightShift = Math.sin(this.time * 2.5) * 0.2;
          const baseProwlSpeed = 96 * (0.85 + tr.impulsivity * 0.35 - tr.ambush * 0.25) * impulseBoost * lungeSpeedMul;
          const dist = this.moveToward(this.targetX, this.targetY, baseProwlSpeed, dt, w, h, 9.0, context);

          if (dist <= 9) {
            if (this.resumingPendingWeb && this.hasValidPendingWeb()) {
              this.enterState('weave', w, h, null, null, context);
            } else if (this.inspectingWeb && this.webs.includes(this.inspectingWeb)) {
              this.webInspectTimer = clamp(
                randomBetween(1.1, 2.0) * (0.85 + tr.vigilance * 0.35 + tr.ambush * 0.25 - tr.impulsivity * 0.25),
                0.75,
                2.6
              );
            } else {
              this.inspectingWeb = null;
              this.webTugRepositioned = false;
              const webCount = this.webs.length;
              const weaveChance =
                webCount >= MAX_HUNTER_WEBS
                  ? 0.08
                  : clamp(0.34 + tr.vigilance * 0.22 - tr.impulsivity * 0.1, 0.16, 0.65);
              this.enterState(Math.random() < weaveChance ? 'weave' : 'prowl', w, h, null, null, context);
              if (this.state === 'prowl') {
                this.pickNextTarget(w, h);
                this.stateTimer = randomBetween(2.0, 4.2) * (1 + tr.ambush * 0.7 - tr.impulsivity * 0.3);
              }
            }
          } else if (this.stateTimer <= 0) {
            if (this.resumingPendingWeb && this.hasValidPendingWeb()) {
              this.enterState('weave', w, h, null, null, context);
            } else {
              this.resumingPendingWeb = false;
              const weaveChance =
                this.webs.length >= MAX_HUNTER_WEBS
                  ? 0.08
                  : clamp(0.32 + tr.vigilance * 0.22 - tr.impulsivity * 0.1, 0.15, 0.65);
              this.enterState(Math.random() < weaveChance ? 'weave' : 'prowl', w, h, null, null, context);
              if (this.state === 'prowl') {
                this.pickNextTarget(w, h);
                this.stateTimer = randomBetween(2.0, 4.2) * (1 + tr.ambush * 0.7 - tr.impulsivity * 0.3);
              }
            }
          }
        }
      }
    } else if (this.state === 'weave') {
      this.weightShift = Math.sin(this.time * 2.2) * 0.15;
      const web = this.activeWeb;
      if (web && Array.isArray(this.webs) && this.webs.includes(web)) {
        const weaveRate = 0.14 * (0.9 + tr.impulsivity * 0.3);
        web.progress = Math.min(1, web.progress + dt * weaveRate);
        const wp = web.waypoints[web.waypointIndex];
        if (wp) {
          const dist = this.moveToward(wp.x, wp.y, 44, dt, w, h, 8.5, context);
          if (dist <= 6 && web.waypointIndex < web.waypoints.length - 1) {
            web.waypointIndex += 1;
          }
        }

        if (web.progress >= 1) {
            if (this.pendingWeb === web) {
              this.pendingWeb = null;
              this.pendingWebTimer = 0;
            }
            this.enterState('prowl', w, h, null, null, context);
            const postWeaveAmbushChance = clamp(0.4 + tr.ambush * 0.35, 0.25, 0.8);
            if (Math.random() < postWeaveAmbushChance) {
              this.webAmbushWeb = web;
              this.webAmbushTimer = randomBetween(3.6, 6.8) * (0.85 + tr.ambush * 0.45);
              this.ambushStillTimer = 0;
            }
          }
      } else {
        this.activeWeb = null;
        this.enterState('prowl', w, h, null, null, context);
      }
    }

    if (!this._didConstrain) {
      this.constrainPosition(w, h, context, this.isEnteringFromEdge, dt);
    }
    this.updateCocoons(dt, w, h);

    const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
    this.currentSpeed = speedMag;
    this.updateLegPhysics(dt, speedMag, isGrabStance, isAmbushStill, isFreezeStill, isBurstMove, false);
  }

  drawCocoonsAndWebs(ctx) {
    if (this.state === 'exiting' || this.exitComplete) return;
    drawHunterCocoons(ctx, this.cocoons);
  }

  drawWeb(ctx, webEnv = {}) {
    if (this.state === 'exiting' || this.exitComplete) return;
    const spinnerPos = this.localToWorld(0, -14, this.x, this.y, this.heading, _hunterPtA);
    drawHunterWebs(ctx, this.webs, this.state, this.activeWeb, spinnerPos, this.time, webEnv);
  }

  ensureBodyShadeGradients(ctx) {
    if (this._abdShadeGrad && this._cepShadeGrad) return;
    const abd = ctx.createRadialGradient(-2.0, -1.8, 1.5, 0, 0, 13);
    abd.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    abd.addColorStop(0.62, 'rgba(0, 0, 0, 0.24)');
    abd.addColorStop(1, 'rgba(17, 20, 18, 0.88)');
    this._abdShadeGrad = abd;

    const cep = ctx.createRadialGradient(-1.5, 3, 1, 0, 4.2, 8);
    cep.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
    cep.addColorStop(0.7, 'rgba(0, 0, 0, 0.22)');
    cep.addColorStop(1, 'rgba(17, 20, 18, 0.88)');
    this._cepShadeGrad = cep;
  }

  draw(ctx, options = {}) {
    if (this.exitComplete) return;
    this.ensureBodyShadeGradients(ctx);
    if (!options.skipWebs) {
      this.drawWeb(ctx);
    }
    if (!options.skipCocoons) {
      this.drawCocoonsAndWebs(ctx);
    }

    const tr = this.temperament;
    const isProvocationLunge = this.provocationSurgeTimer > 0;
    const isRunLunge = this.runLungeTimer > 0;
    const runLungeProgress = isRunLunge
      ? 1 - clamp(this.runLungeTimer / Math.max(0.05, this.runLungeDuration), 0, 1)
      : 0;
    const runLungeCurve = isRunLunge ? Math.sin(runLungeProgress * Math.PI) : 0;
    const isLunge = isProvocationLunge || isRunLunge;
    const isRunningActive = (this.state === 'hunt_moth' && this.huntWindupTimer <= 0) || this.currentSpeed > 65;
    const isClickedThreat = this.isClicked && this.state === 'grab_stance' && this.holdBehavior === 'threat';
    const isGrab =
      (!this.isClicked && this.state === 'grab_stance' && this.cursorReaction !== 'freeze') ||
      isClickedThreat ||
      this.state === 'wrap_cocoon' ||
      (!isRunningActive && this.threatDisplayTimer > 0) ||
      isProvocationLunge;
    const colorBlend = 0.5 + 0.5 * Math.sin(this.time * this.paletteRate);

    // Быстрый числовой расчёт палитры без регулярных выражений
    mixRgb3(_cPrim, 217, 255, 26, 91, 232, 106, colorBlend);
    mixRgb3(_cSec, 166, 235, 12, 38, 191, 90, colorBlend);

    if (this.curiosityGreenBlend > 0.001) {
      mixRgb3(_cTmp, 38, 232, 114, 16, 185, 104, colorBlend);
      mixRgbInPlace(_cPrim, _cTmp, this.curiosityGreenBlend);
      mixRgb3(_cTmp, 20, 184, 86, 6, 142, 77, colorBlend);
      mixRgbInPlace(_cSec, _cTmp, this.curiosityGreenBlend);
    }
    if (this.ambushYellowBlend > 0.001) {
      mixRgb3(_cTmp, 255, 242, 156, 245, 225, 122, colorBlend);
      mixRgbInPlace(_cPrim, _cTmp, this.ambushYellowBlend);
      mixRgb3(_cTmp, 232, 211, 114, 212, 190, 91, colorBlend);
      mixRgbInPlace(_cSec, _cTmp, this.ambushYellowBlend);
    }
    if (this.huntColorBlend > 0.001) {
      mixRgb3(_cTmp, 255, 46, 26, 255, 119, 20, colorBlend);
      mixRgbInPlace(_cPrim, _cTmp, this.huntColorBlend);
      mixRgb3(_cTmp, 204, 24, 18, 217, 78, 8, colorBlend);
      mixRgbInPlace(_cSec, _cTmp, this.huntColorBlend);
    }
    if (this.webTugBlend > 0.001) {
      mixRgb3(_cTmp, 42, 214, 178, 22, 168, 152, colorBlend);
      mixRgbInPlace(_cPrim, _cTmp, this.webTugBlend);
      mixRgb3(_cTmp, 18, 156, 134, 10, 122, 114, colorBlend);
      mixRgbInPlace(_cSec, _cTmp, this.webTugBlend);
    }
    if (this.groomBlend > 0.001) {
      mixRgb3(_cTmp, 148, 168, 132, 118, 136, 110, colorBlend);
      mixRgbInPlace(_cPrim, _cTmp, this.groomBlend);
      mixRgb3(_cTmp, 108, 124, 96, 86, 100, 82, colorBlend);
      mixRgbInPlace(_cSec, _cTmp, this.groomBlend);
    }
    if (this.irritationPulse > 0.001) {
      const irr = this.irritationPulse * 0.78;
      _cTmp[0] = 235; _cTmp[1] = 132; _cTmp[2] = 142;
      mixRgbInPlace(_cPrim, _cTmp, irr);
      _cTmp[0] = 196; _cTmp[1] = 92; _cTmp[2] = 106;
      mixRgbInPlace(_cSec, _cTmp, irr);
    }
    if (this.archetypeFlashTimer > 0.001) {
      const flashK = Math.sin(clamp(this.archetypeFlashTimer / 0.75, 0, 1) * Math.PI);
      const rgb = this.archetypeFlashRgb || ARCHETYPE_FLASH_RGB.aggressive;
      _cTmp[0] = rgb[0]; _cTmp[1] = rgb[1]; _cTmp[2] = rgb[2];
      mixRgbInPlace(_cPrim, _cTmp, flashK * 0.92);
      _cTmp[0] = rgb[0] * 0.76; _cTmp[1] = rgb[1] * 0.76; _cTmp[2] = rgb[2] * 0.76;
      mixRgbInPlace(_cSec, _cTmp, flashK * 0.85);
    }

    const acidPrimary = rgbToStr(_cPrim);
    const acidSecondary = rgbToStr(_cSec);
    const veinBlack = '#08090a';

    const bodyX = this.x + this.eventBodyOffsetX;
    const bodyY = this.y + this.eventBodyOffsetY;
    const waveAmt = this.eventFrontWaveAmount || 0;

    const auraCenter = this.localToWorld(this.weightShift * 4, -2, bodyX, bodyY, this.heading, _hunterPtA);
    const auraRadius = 26;
    const auraSprite = getHunterAuraSprite();
    if (auraSprite) {
      ctx.drawImage(auraSprite, auraCenter.x - auraRadius, auraCenter.y - auraRadius, auraRadius * 2, auraRadius * 2);
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const legCount = this.legConfigs.length;
    for (let i = 0; i < legCount; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];
      const hipWorld = this.localToWorld(cfg.hipX, cfg.hipY, bodyX, bodyY, this.heading, _hunterPtA);

      let targetFootX = leg.footX;
      let targetFootY = leg.footY - leg.liftHeight;

      if (isGrab && cfg.isFront) {
        const threatScale = (isLunge ? 1.25 : 0.85) + tr.aggression * 0.3;
        const reachPulse = Math.sin(this.time * 7.5 + cfg.phase) * threatScale;
        const grabForward = this.localToWorld(
          cfg.side * (cfg.spreadOut + (isLunge ? 5 : 2) + reachPulse * 3.5),
          cfg.forwardPull + (isLunge ? 11 : 7) + reachPulse * 4.5,
          bodyX,
          bodyY,
          this.heading,
          _hunterPtB
        );
        const grabLift = Math.max(0, Math.cos(this.time * 7.5 + cfg.phase)) * (isLunge ? 7.5 : 5.5) * threatScale;
        targetFootX = grabForward.x;
        targetFootY = grabForward.y - grabLift;
      } else if (isRunLunge && i < 2) {
        // Плавный рывок передней пары: бросок вперёд и гребок на себя
        const reachOffset = runLungeProgress < 0.55
          ? lerp(0, 14.5, runLungeProgress / 0.55)
          : lerp(14.5, -5.0, (runLungeProgress - 0.55) / 0.45);
        const spreadOffset = runLungeProgress < 0.55 ? 4.5 : -2.0;
        const lungePt = this.localToWorld(
          cfg.hipX + cfg.side * (cfg.spreadOut + spreadOffset),
          cfg.hipY + cfg.forwardPull + reachOffset,
          bodyX,
          bodyY,
          this.heading,
          _hunterPtB
        );
        const blend = clamp(runLungeCurve * 1.15, 0, 1);
        targetFootX = lerp(targetFootX, lungePt.x, blend);
        targetFootY = lerp(targetFootY, lungePt.y - runLungeCurve * 6.5, blend);
      } else if (this.groomTimer > 0 && i < 2) {
        // Чистка передних лапок по очереди у жвал
        const activeIdx = Math.floor(this.groomPhase / Math.PI) % 2;
        if (i === activeIdx) {
          const rub = Math.sin(this.groomPhase * 2.4);
          const mouthPt = this.localToWorld(
            cfg.side * (3.2 + rub * 1.8),
            12.8 + Math.cos(this.groomPhase * 2.4) * 2.4,
            bodyX,
            bodyY,
            this.heading,
            _hunterPtB
          );
          targetFootX = mouthPt.x;
          targetFootY = mouthPt.y - 3.0;
        }
      } else if (this.webInspectTimer > 0 && i < 2) {
        // Живой щипок и натяжение нити: лапы вытягиваются вперёд, затем резко подтягивают нить на себя
        const tugCycle = (this.time * 2.4 + i * 0.18) % 1;
        let reach = 0;
        let lift = 0;
        let spreadAdd = 0;
        if (tugCycle < 0.45) {
          const f = tugCycle / 0.45;
          reach = lerp(-2, 11.5, f);
          lift = Math.sin(f * Math.PI) * 6.5;
          spreadAdd = f * 3.5;
        } else if (tugCycle < 0.78) {
          const f = (tugCycle - 0.45) / 0.33;
          reach = lerp(11.5, -3.5, f);
          lift = 1.2;
          spreadAdd = lerp(3.5, -2.5, f);
        } else {
          reach = -2.0;
        }
        const tugPt = this.localToWorld(
          cfg.hipX + cfg.side * (cfg.spreadOut * 0.82 + spreadAdd),
          cfg.hipY + cfg.forwardPull + 3.0 + reach,
          bodyX,
          bodyY,
          this.heading,
          _hunterPtB
        );
        targetFootX = tugPt.x;
        targetFootY = tugPt.y - lift;
      } else if (this.inspectHoleTimer > 0 && i < 2) {
        // Поочерёдное осторожное ощупывание края дыры с микро-дрожанием кончика лапки
        const activeProbeIdx = Math.floor(this.time * 1.1) % 2;
        if (i === activeProbeIdx) {
          const subT = (this.time * 1.1) % 1;
          const extend = Math.sin(subT * Math.PI);
          const tapJitter = Math.sin(this.time * 16) * 1.6 * extend;
          const probePt = this.localToWorld(
            cfg.hipX + cfg.side * (cfg.spreadOut * 0.65 - extend * 4.0) + tapJitter,
            cfg.hipY + cfg.forwardPull + 2.0 + extend * 11.5,
            bodyX,
            bodyY,
            this.heading,
            _hunterPtB
          );
          targetFootX = probePt.x;
          targetFootY = probePt.y - extend * 5.2;
        }
      } else if (waveAmt > 0.02 && i < 2) {
        const gType = this.eventGestureType;
        const allowLeg =
          gType === 'wave_left' ? i === 0 :
          gType === 'wave_right' ? i === 1 :
          true;
        if (allowLeg) {
          const legPhase = this.eventFrontWavePhase + (gType === 'dance_wave' ? (1 - i) * Math.PI * 0.85 : i * 0.7);
          const waveX = Math.sin(legPhase) * 9.5 * waveAmt * cfg.side;
          const waveY = Math.cos(legPhase) * 8.0 * waveAmt;
          const lift = (0.5 + 0.5 * Math.sin(legPhase)) * 13.5 * waveAmt;
          const targetPt = this.localToWorld(
            cfg.hipX + cfg.side * (cfg.spreadOut * 0.8) + waveX,
            cfg.hipY + cfg.forwardPull * 1.15 + waveY,
            bodyX,
            bodyY,
            this.heading,
            _hunterPtB
          );
          targetFootX = lerp(targetFootX, targetPt.x, waveAmt);
          targetFootY = lerp(targetFootY, targetPt.y - lift, waveAmt);
        }
      }

      const bendSign = cfg.side === 1 ? -1 : 1;
      const joint = solveJoint(
        hipWorld.x,
        hipWorld.y,
        targetFootX,
        targetFootY,
        cfg.seg1,
        cfg.seg2,
        bendSign
      );

      const pt = _legPts[i];
      pt.hx = hipWorld.x;
      pt.hy = hipWorld.y;
      pt.jx = joint.jointX;
      pt.jy = joint.jointY;
      pt.fx = targetFootX;
      pt.fy = targetFootY;
    }

    // 1. Чёрная обводка всех 8 лап за 1 вызов
    ctx.strokeStyle = veinBlack;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _legPts[i];
      ctx.moveTo(p.hx, p.hy);
      ctx.lineTo(p.jx, p.jy);
      ctx.lineTo(p.fx, p.fy);
    }
    ctx.stroke();

    // 2. Бёдра всех 8 лап
    ctx.strokeStyle = acidPrimary;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _legPts[i];
      ctx.moveTo(p.hx, p.hy);
      ctx.lineTo(p.jx, p.jy);
    }
    ctx.stroke();

    // 3. Тёмные насечки на бёдрах
    ctx.strokeStyle = veinBlack;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _legPts[i];
      const mid1X = (p.hx + p.jx) * 0.5;
      const mid1Y = (p.hy + p.jy) * 0.5;
      ctx.moveTo(mid1X - 1.5, mid1Y - 1.5);
      ctx.lineTo(mid1X + 1.5, mid1Y + 1.5);
    }
    ctx.stroke();

    // 4. Голени всех 8 лап
    ctx.strokeStyle = acidSecondary;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _legPts[i];
      ctx.moveTo(p.jx, p.jy);
      ctx.lineTo(p.fx, p.fy);
    }
    ctx.stroke();

    // 5. Суставы всех 8 лап
    ctx.fillStyle = acidPrimary;
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _legPts[i];
      ctx.moveTo(p.jx + 1.6, p.jy);
      ctx.arc(p.jx, p.jy, 1.6, 0, Math.PI * 2);
    }
    ctx.fill();

    ctx.restore();

    ctx.save();
    const lungeForwardShift = (isProvocationLunge ? 3.5 : runLungeCurve * 6.5) + (this.runSurge || 0);
    const swayBody = this.localToWorld(this.weightShift * 3.0, lungeForwardShift, bodyX, bodyY, this.heading, _hunterPtA);
    ctx.translate(swayBody.x, swayBody.y);
    const flashRoll = this.archetypeFlashTimer > 0.001
      ? Math.sin((this.archetypeFlashTimer / 0.75) * Math.PI * 3) * 0.14
      : 0;
    ctx.rotate(this.heading - Math.PI * 0.5 + this.weightShift * 0.12 + flashRoll);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const clawSpread = (isLunge ? 0.46 : isGrab ? 0.35 : 0.14) + tr.aggression * 0.1;
    ctx.strokeStyle = acidPrimary;
    ctx.lineWidth = isLunge ? 2.0 : 1.7;
    ctx.beginPath();
    ctx.moveTo(-2.2, 9.2);
    ctx.lineTo(-4.8 - clawSpread * 7, isLunge ? 16.0 : 14.5);
    ctx.moveTo(2.2, 9.2);
    ctx.lineTo(4.8 + clawSpread * 7, isLunge ? 16.0 : 14.5);
    ctx.stroke();

    const abdOffsetX = this.abdomenSway * 9.5;
    const abdRot = this.abdomenSway * 0.28;
    ctx.save();
    ctx.translate(abdOffsetX, -11.2);
    ctx.rotate(abdRot);

    ctx.beginPath();
    ctx.ellipse(0, 0, 6.8, 11.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = acidPrimary;
    ctx.fill();
    ctx.fillStyle = this._abdShadeGrad;
    ctx.fill();

    ctx.strokeStyle = veinBlack;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let r = 0; r < VEIN_ROWS.length; r += 1) {
      const vy = VEIN_ROWS[r];
      const hw = 4.2 - Math.abs(r - 1.5) * 0.8;
      ctx.moveTo(-hw, vy - 1.2);
      ctx.quadraticCurveTo(-1.5, vy + 1.5, 0, vy - 0.4);
      ctx.quadraticCurveTo(1.8, vy + 1.6, hw, vy - 1.1);
    }
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.ellipse(0, 4.2, 5.2, 6.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = acidPrimary;
    ctx.fill();
    ctx.fillStyle = this._cepShadeGrad;
    ctx.fill();

    ctx.strokeStyle = veinBlack;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0.2);
    ctx.lineTo(0, 7.6);
    ctx.stroke();

    ctx.fillStyle = isGrab ? '#ff384c' : '#e11d38';
    ctx.beginPath();
    for (let i = 0; i < SIX_RED_EYES.length; i += 1) {
      const eye = SIX_RED_EYES[i];
      ctx.moveTo(eye[0] + eye[2], eye[1]);
      ctx.arc(eye[0], eye[1], eye[2], 0, Math.PI * 2);
    }
    ctx.fill();

    ctx.restore();
  }
}

module.exports = RealisticSpider;