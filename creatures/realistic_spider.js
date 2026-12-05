function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function heightSafe(boundsHeight, margin) {
  return Math.max(margin + 10, boundsHeight - margin);
}

function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

function lerpHexColor(hexA, hexB, t) {
  const k = clamp(t, 0, 1);
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const r = Math.round(a.r + (b.r - a.r) * k);
  const g = Math.round(a.g + (b.g - a.g) * k);
  const bl = Math.round(a.b + (b.b - a.b) * k);
  return `rgb(${r}, ${g}, ${bl})`;
}

function lerpRgbColor(rgbA, rgbB, t) {
  const k = clamp(t, 0, 1);
  const parse = (str) => {
    if (typeof str !== 'string' || !str) return [0, 0, 0];
    if (str.startsWith('#')) {
      const { r, g, b } = hexToRgb(str);
      return [r, g, b];
    }
    const matched = str.match(/\d+/g);
    if (!matched || matched.length < 3) return [0, 0, 0];
    return matched.slice(0, 3).map(Number);
  };
  const [r1, g1, b1] = parse(rgbA);
  const [r2, g2, b2] = parse(rgbB);
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const b = Math.round(b1 + (b2 - b1) * k);
  return `rgb(${r}, ${g}, ${b})`;
}

const GENTLE_CUSTOM_WEB_BASE_RADIUS = 72;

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
const MAX_HUNTER_WEBS = 2;
const AUTO_HUNT_HOLE_THRESHOLD = 10;

class RealisticSpider {
  constructor(options = {}) {
    this.id = 'realistic_spider';
    this.margin = options.margin ?? 14;
    this.baseAggroRadius = options.aggroRadius ?? 92;
    this.baseDeaggroRadius = options.deaggroRadius ?? 138;
    this.standoffDistance = options.standoffDistance ?? 68;
    this.hitRadius = options.hitRadius ?? 50;
    this.gentleClearanceRadius = options.gentleClearanceRadius ?? 46;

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

    this.state = 'prowl';
    this.previousState = 'prowl';
    this.stateTimer = 2.6;

    this.ambushStillTimer = 0;
    this.impulseCooldown = 0;
    this.impulseBurstTimer = 0;
    this.scoutPauseTimer = 0;
    this.threatDisplayTimer = 0;

    this.cursorReaction = 'threat';
    this.cursorReactionTimer = 0;
    this.orbitDirection = Math.random() < 0.5 ? -1 : 1;
    this.provocationSurgeTimer = 0;
    this.provocationCooldown = 0;
    this.irritationPhase = 0;
    this.irritationPulse = 0;
    this.abdomenSway = 0;

    this.lockedSpotX = null;
    this.lockedSpotY = null;
    this.weightShift = 0;

    this.isClicked = false;
    this.time = randomBetween(0, 10);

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
    this.clearPreyTarget();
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

  isMothValidTarget(moth, activeMoths = null) {
    if (!moth || typeof moth !== 'object') return false;
    if (moth.isHidden || moth.isEntering || moth.isExiting || moth.exitComplete) return false;
    if (moth.state === 'cocooned' || moth.state === 'eliminated') return false;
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
      const ideal = this.computeIdealFoot(this.legConfigs[i], this.x, this.y, this.heading, 0, 0, 0);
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
        if (c.moth) {
          this.releaseMothFromCocoonOrWeb(c.moth);
        }
        this.cocoons.splice(idx, 1);
      }
      if (this.activeCocoon === target.ref) {
        this.activeCocoon = null;
      }
    } else if (target.kind === 'web') {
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

  chooseCursorReaction() {
    const tr = this.temperament;

    const rawWeights = {
      threat: (0.22 + tr.aggression * 0.95 + tr.vigilance * 0.45) * randomBetween(0.75, 1.35),
      provocation: (0.20 + tr.impulsivity * 0.95 + tr.aggression * 0.55) * randomBetween(0.75, 1.35),
      freeze: (0.20 + tr.ambush * 1.05 + tr.vigilance * 0.4) * randomBetween(0.75, 1.35),
      irritation: (0.20 + tr.impulsivity * 0.65 + tr.aggression * 0.45 + tr.curiosity * 0.35) * randomBetween(0.75, 1.35),
      curiosity: (0.22 + tr.curiosity * 1.05 + tr.vigilance * 0.25) * randomBetween(0.75, 1.35)
    };

    const entries = Object.entries(rawWeights);
    const total = entries.reduce((sum, [, w]) => sum + Math.max(0.01, w), 0);
    let roll = Math.random() * total;
    let chosen = 'threat';

    for (const [name, w] of entries) {
      roll -= Math.max(0.01, w);
      if (roll <= 0) {
        chosen = name;
        break;
      }
    }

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

  constrainPosition(boundsWidth, boundsHeight, context = {}, allowEdge = false) {
    if (allowEdge || this.state === 'exiting' || this.state === 'brush_cleanup' || this.isEnteringFromEdge) return;

    const safeH = heightSafe(boundsHeight, this.margin);
    const maxW = Math.max(this.margin + 10, boundsWidth - this.margin);
    this.x = clamp(this.x, this.margin, maxW);
    this.y = clamp(this.y, this.margin, safeH);

    const gentleSpider = context.gentleSpider || null;
    if (gentleSpider && !gentleSpider.exitComplete) {
      const cw = gentleSpider.cornerWeb;
      if (cw && (cw.progress ?? 0) > 0.1) {
        const growth = clamp(cw.progress ?? 1, 0, 1);
        const activeReach = (cw.reach ?? 215) * (0.2 + 0.8 * growth);
        const ox = cw.x ?? 0;
        const oy = cw.y ?? 0;
        const forbiddenR = activeReach + 24;
        const dx = this.x - ox;
        const dy = this.y - oy;
        const dist = Math.hypot(dx, dy);

        if (dist < forbiddenR) {
          const nx = dist > 0.001 ? dx / dist : Math.cos(Math.PI * 0.25);
          const ny = dist > 0.001 ? dy / dist : Math.sin(Math.PI * 0.25);
          this.x = clamp(ox + nx * forbiddenR, this.margin, maxW);
          this.y = clamp(oy + ny * forbiddenR, this.margin, safeH);
        }
      }

      if (
        gentleSpider.state !== 'exiting' &&
        gentleSpider.state !== 'brush_cleanup' &&
        typeof gentleSpider.x === 'number' &&
        typeof gentleSpider.y === 'number'
      ) {
        const gdx = this.x - gentleSpider.x;
        const gdy = this.y - gentleSpider.y;
        const gDist = Math.hypot(gdx, gdy);
        if (gDist < this.gentleClearanceRadius) {
          const gnx = gDist > 0.001 ? gdx / gDist : Math.cos(this.heading);
          const gny = gDist > 0.001 ? gdy / gDist : Math.sin(this.heading);
          const push = (this.gentleClearanceRadius - gDist) * 0.55;
          this.x = clamp(this.x + gnx * push, this.margin, maxW);
          this.y = clamp(this.y + gny * push, this.margin, safeH);
        }
      }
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
    this.scoutPauseTimer = 0;
    this.threatDisplayTimer = 0;
    this.huntColorBlend = 0;
    this.curiosityGreenBlend = 0;
    this.ambushYellowBlend = 0;
    this.cursorReaction = 'threat';
    this.provocationSurgeTimer = 0;
    this.provocationCooldown = 0;
    this.irritationPhase = 0;
    this.irritationPulse = 0;
    this.abdomenSway = 0;
    this.time = randomBetween(0, 12);

    this.enterFromEdge(w, h, 'bottom-right');
    this.enterState('prowl', w, h, null, null, context);
  }

  localToWorld(lx, ly, cx, cy, heading) {
    const rot = heading - Math.PI * 0.5;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    return {
      x: cx + lx * cosR - ly * sinR,
      y: cy + lx * sinR + ly * cosR
    };
  }

  computeIdealFoot(cfg, cx, cy, heading, stridePush = 0, shiftAmount = 0, individualOffset = 0) {
    const sideShift = cfg.side === 1 ? -shiftAmount * 3.2 : shiftAmount * 3.2;
    const lx = cfg.hipX + cfg.side * (cfg.spreadOut + sideShift) + individualOffset;
    const ly = cfg.hipY + cfg.forwardPull + stridePush + individualOffset * 0.65;
    return this.localToWorld(lx, ly, cx, cy, heading);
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
    this.scoutPauseTimer = 0;
    this.ambushStillTimer = 0;
    this.inspectingWeb = null;
    this.webInspectTimer = 0;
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

  collectSnareWebs(context = {}) {
    const list = [];
    for (const w of this.webs) {
      if (w && w.progress > 0.35 && typeof w.centerX === 'number' && typeof w.centerY === 'number') {
        list.push({ x: w.centerX, y: w.centerY, radius: w.radius ?? 98, ref: w });
      }
    }
    if (Array.isArray(context.createdWebs)) {
      for (const cw of context.createdWebs) {
        if (!cw || cw.isHomeCornerWeb) continue;
        const ref = cw.ref || cw;
        const defaultR = ref && ref.active !== undefined
          ? GENTLE_CUSTOM_WEB_BASE_RADIUS * (ref.scale ?? 1)
          : 92;
        if (typeof cw.x === 'number' && typeof cw.y === 'number') {
          list.push({ x: cw.x, y: cw.y, radius: cw.radius ?? defaultR, ref });
        }
      }
    }
    return list;
  }

  evaluateMoths(moths, damageMarks, dt, context = {}) {
    if (this.preyMoth && !this.isMothValidTarget(this.preyMoth, moths)) {
      this.clearPreyTarget();
      if (this.state === 'hunt_moth') {
        this.state = 'prowl';
      }
    }

    if (!Array.isArray(moths) || moths.length === 0) return;
    if (this.autoHuntCooldown > 0) {
      this.autoHuntCooldown = Math.max(0, this.autoHuntCooldown - dt);
    }

    const marksByMoth = new Map();
    if (Array.isArray(damageMarks)) {
      for (const mark of damageMarks) {
        if (!mark) continue;
        const uid = mark.mothUid ?? mark.ownerId;
        if (uid === undefined) continue;
        marksByMoth.set(uid, (marksByMoth.get(uid) || 0) + 1);
      }
    }

    const snareWebs = this.collectSnareWebs(context);
    const tr = this.temperament;
    const isBusyHunting = this.state === 'hunt_moth' || this.state === 'wrap_cocoon';

    for (const moth of moths) {
      if (!this.isMothValidTarget(moth, moths)) continue;

      if (!moth.tangledInWeb && moth.state !== 'targeted' && snareWebs.length > 0) {
        for (const web of snareWebs) {
          const dWeb = Math.hypot(moth.x - web.x, moth.y - web.y);
          if (dWeb <= web.radius && Math.random() < dt * 2.1) {
            const anchorPt = typeof moth.findClosestWebThreadPoint === 'function'
              ? moth.findClosestWebThreadPoint(web)
              : { x: moth.x, y: moth.y };
            moth.tangledInWeb = web.ref;
            moth.tangleTimer = 3.8;
            moth.tangleAnchorX = anchorPt.x;
            moth.tangleAnchorY = anchorPt.y;
            moth.x = anchorPt.x;
            moth.y = anchorPt.y;
            if (!isBusyHunting) {
              this.attackMoth(moth, true, moths);
            }
            break;
          }
        }
      }

      if (moth.tangledInWeb && !isBusyHunting) {
        this.autoHuntCooldown = 1.6;
        this.attackMoth(moth, true, moths);
        return;
      }

      const holeCount = marksByMoth.get(moth.uid) || 0;
      if (holeCount > AUTO_HUNT_HOLE_THRESHOLD && !isBusyHunting && this.autoHuntCooldown <= 0) {
        this.autoHuntCooldown = 2.5;
        this.attackMoth(moth, true, moths);
        return;
      }

      if (!isBusyHunting && this.autoHuntCooldown <= 0) {
        const distToMoth = Math.hypot(moth.x - this.x, moth.y - this.y);
        const noticeRadius = 165 + tr.aggression * 90 + tr.vigilance * 45;
        const huntChancePerSec = 0.045 + tr.aggression * 0.15 + tr.impulsivity * 0.09;
        if (distToMoth <= noticeRadius && Math.random() < dt * huntChancePerSec) {
          this.autoHuntCooldown = 3.0;
          this.attackMoth(moth, tr.aggression >= 0.6 || tr.impulsivity >= 0.65, moths);
          return;
        }
      }
    }
  }

  clearWebs(moths = null, fireflies = null, boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    this.releaseTangledCreaturesFromWeb(null, moths, fireflies);
    this.webs = [];
    this.activeWeb = null;
    this.pendingWeb = null;
    this.pendingWebTimer = 0;
    this.resumingPendingWeb = false;
    this.inspectingWeb = null;
    this.webInspectTimer = 0;
    this.brushTarget = null;
    this.clearSpiderEventAnim(0);

    for (const c of this.cocoons) {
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
    this.isClicked = !this.isClicked;
    if (this.isClicked) {
      if (this.state === 'weave') {
        this.rememberInterruptedWeb();
      }
      if (this.state === 'hunt_moth') {
        this.clearPreyTarget();
      }
      this.threatDisplayTimer = 2.4;
      this.cursorReaction = 'threat';
      this.cursorReactionTimer = 2.0;
      this.enterState('grab_stance', w, h);
    } else if (this.state === 'grab_stance') {
      this.enterState(this.previousState || 'prowl', w, h);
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

    const candidateWebs = this.webs.filter((w) => w && w.progress > 0.15);
    if (candidateWebs.length > 0) {
      const checkChance = clamp(0.26 + tr.vigilance * 0.34 - tr.curiosity * 0.16, 0.12, 0.68);
      if (Math.random() < checkChance) {
        const chosenWeb = candidateWebs[Math.floor(Math.random() * candidateWebs.length)];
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
      if (Math.hypot(tx, ty) > 265) {
        this.targetX = tx;
        this.targetY = ty;
        return;
      }
    }

    const fallback = this.getFavoriteCornerTarget(boundsWidth, boundsHeight);
    this.targetX = fallback.x;
    this.targetY = fallback.y;
  }

  makeThread(x1, y1, x2, y2, cx, cy, appearAt, alpha, width) {
    const jitterX = randomBetween(-4.5, 4.5);
    const jitterY = randomBetween(-4.5, 4.5);
    return {
      x1: x1 + randomBetween(-2.2, 2.2),
      y1: y1 + randomBetween(-2.2, 2.2),
      cx: cx + jitterX,
      cy: cy + jitterY + randomBetween(1.5, 6.5),
      x2: x2 + randomBetween(-2.2, 2.2),
      y2: y2 + randomBetween(-2.2, 2.2),
      appearAt: clamp(appearAt + randomBetween(-0.03, 0.03), 0, 0.9),
      alpha: clamp(alpha * randomBetween(0.84, 1.16), 0.14, 0.6),
      width: clamp(width * randomBetween(0.88, 1.15), 0.55, 1.1),
      swayPhase: randomBetween(0, Math.PI * 2),
      swayFreq: randomBetween(1.1, 2.4),
      swayAmp: randomBetween(0.7, 2.1)
    };
  }

  buildPredatorWeb(boundsWidth, boundsHeight, context = {}) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const maxW = Math.max(this.margin + 20, boundsWidth - this.margin);
    const cx = clamp(this.x + randomBetween(-8, 8), this.margin, maxW);
    const cy = clamp(this.y + randomBetween(-8, 8), this.margin, safeH);

    const styles = ['predator_net', 'tripwire_fang', 'asym_web', 'funnel_snare', 'baffle_grid'];
    const style = styles[Math.floor(Math.random() * styles.length)];
    const baseRot = randomBetween(0, Math.PI * 2);
    const scaleJitter = randomBetween(0.88, 1.14);

    const rotLocal = (lx, ly) => {
      const sx = lx * scaleJitter + randomBetween(-4, 4);
      const sy = ly * scaleJitter + randomBetween(-4, 4);
      const cosA = Math.cos(baseRot);
      const sinA = Math.sin(baseRot);
      return {
        x: clamp(cx + sx * cosA - sy * sinA, this.margin, maxW),
        y: clamp(cy + sx * sinA + sy * cosA, this.margin, safeH)
      };
    };

    const anchors = [];
    const threads = [];

    if (style === 'predator_net') {
      const anchorCount = 5 + Math.floor(Math.random() * 4);
      for (let i = 0; i < anchorCount; i += 1) {
        const angle = baseRot + (Math.PI * 2 * i) / anchorCount + randomBetween(-0.28, 0.28);
        const dist = randomBetween(58, 112) * scaleJitter;
        const ax = clamp(cx + Math.cos(angle) * dist, this.margin, maxW);
        const ay = clamp(cy + Math.sin(angle) * dist, this.margin, safeH);
        anchors.push({ x: ax, y: ay });

        threads.push(
          this.makeThread(
            cx,
            cy,
            ax,
            ay,
            (cx + ax) * 0.5,
            (cy + ay) * 0.5 + 3,
            (i / anchorCount) * 0.36,
            0.45,
            0.8
          )
        );
      }

      for (let i = 0; i < anchors.length; i += 1) {
        const a = anchors[i];
        const next = anchors[(i + 1) % anchors.length];
        if (Math.random() > 0.14) {
          threads.push(
            this.makeThread(
              a.x,
              a.y,
              next.x,
              next.y,
              (a.x + next.x) * 0.5,
              (a.y + next.y) * 0.5 + 5,
              0.36 + (i / anchorCount) * 0.34,
              0.36,
              0.75
            )
          );
        }

        if (i % 2 === 0 || Math.random() < 0.35) {
          const across = anchors[(i + 2) % anchors.length];
          threads.push(
            this.makeThread(
              a.x,
              a.y,
              across.x,
              across.y,
              cx,
              cy,
              0.55 + (i / anchorCount) * 0.35,
              0.3,
              0.7
            )
          );
        }
      }
    } else if (style === 'tripwire_fang') {
      const rawPoints = [
        rotLocal(-88, -32),
        rotLocal(-34, -68),
        rotLocal(28, -48),
        rotLocal(92, -16),
        rotLocal(54, 46),
        rotLocal(-6, 76),
        rotLocal(-68, 42)
      ];

      for (let i = 0; i < rawPoints.length; i += 1) {
        anchors.push(rawPoints[i]);
        const p1 = rawPoints[i];
        const p2 = rawPoints[(i + 1) % rawPoints.length];
        threads.push(
          this.makeThread(
            p1.x,
            p1.y,
            p2.x,
            p2.y,
            (p1.x + p2.x) * 0.5,
            (p1.y + p2.y) * 0.5,
            (i / rawPoints.length) * 0.42,
            0.44,
            0.82
          )
        );
      }

      const snareHub = rotLocal(-12 + randomBetween(-8, 8), 6 + randomBetween(-8, 8));
      for (let i = 0; i < rawPoints.length; i += 1) {
        if (i % 2 === 1 && Math.random() < 0.55) continue;
        const pt = rawPoints[i];
        threads.push(
          this.makeThread(
            snareHub.x,
            snareHub.y,
            pt.x,
            pt.y,
            (snareHub.x + pt.x) * 0.5,
            (snareHub.y + pt.y) * 0.5,
            0.35 + (i / rawPoints.length) * 0.4,
            0.34,
            0.72
          )
        );
      }

      const innerIdx = [0, 2, 4, 6];
      for (let j = 0; j < innerIdx.length; j += 1) {
        const a = rawPoints[innerIdx[j]];
        const b = rawPoints[innerIdx[(j + 1) % innerIdx.length]];
        threads.push(
          this.makeThread(
            a.x,
            a.y,
            b.x,
            b.y,
            (a.x + b.x) * 0.5,
            (a.y + b.y) * 0.5,
            0.55 + j * 0.1,
            0.28,
            0.68
          )
        );
      }
    } else if (style === 'asym_web') {
      const spine = [
        rotLocal(-104, -24),
        rotLocal(-42, -38),
        rotLocal(22, -26),
        rotLocal(98, 14)
      ];
      const lower = [
        rotLocal(-78, 36),
        rotLocal(-18, 56),
        rotLocal(48, 48),
        rotLocal(84, 34)
      ];

      for (let i = 0; i < spine.length; i += 1) {
        anchors.push(spine[i], lower[i]);

        if (i < spine.length - 1) {
          threads.push(
            this.makeThread(
              spine[i].x,
              spine[i].y,
              spine[i + 1].x,
              spine[i + 1].y,
              (spine[i].x + spine[i + 1].x) * 0.5,
              (spine[i].y + spine[i + 1].y) * 0.5 - 5,
              i * 0.12,
              0.44,
              0.85
            ),
            this.makeThread(
              lower[i].x,
              lower[i].y,
              lower[i + 1].x,
              lower[i + 1].y,
              (lower[i].x + lower[i + 1].x) * 0.5,
              (lower[i].y + lower[i + 1].y) * 0.5 + 7,
              0.16 + i * 0.12,
              0.36,
              0.75
            )
          );
        }

        threads.push(
          this.makeThread(
            spine[i].x,
            spine[i].y,
            lower[i].x,
            lower[i].y,
            (spine[i].x + lower[i].x) * 0.5 + 4,
            (spine[i].y + lower[i].y) * 0.5,
            0.34 + i * 0.11,
            0.32,
            0.72
          )
        );

        if (i < spine.length - 1 && Math.random() > 0.2) {
          threads.push(
            this.makeThread(
              spine[i].x,
              spine[i].y,
              lower[i + 1].x,
              lower[i + 1].y,
              (spine[i].x + lower[i + 1].x) * 0.5,
              (spine[i].y + lower[i + 1].y) * 0.5,
              0.5 + i * 0.12,
              0.25,
              0.68
            )
          );
        }
      }
    } else if (style === 'funnel_snare') {
      const mouthTop = rotLocal(-96, -54 + randomBetween(-8, 8));
      const mouthMidTop = rotLocal(-84, -18 + randomBetween(-6, 6));
      const mouthMidBot = rotLocal(-82, 22 + randomBetween(-6, 6));
      const mouthBot = rotLocal(-92, 58 + randomBetween(-8, 8));

      const throatTop = rotLocal(26, -15 + randomBetween(-4, 4));
      const throatBot = rotLocal(28, 17 + randomBetween(-4, 4));
      const tunnelTip = rotLocal(86, 3 + randomBetween(-6, 6));

      const mouthPts = [mouthTop, mouthMidTop, mouthMidBot, mouthBot];
      anchors.push(mouthTop, throatTop, tunnelTip, throatBot, mouthBot);

      for (let i = 0; i < mouthPts.length - 1; i += 1) {
        const a = mouthPts[i];
        const b = mouthPts[i + 1];
        threads.push(
          this.makeThread(
            a.x,
            a.y,
            b.x,
            b.y,
            (a.x + b.x) * 0.5 - 5,
            (a.y + b.y) * 0.5,
            i * 0.1,
            0.42,
            0.8
          )
        );
      }

      threads.push(
        this.makeThread(
          mouthTop.x,
          mouthTop.y,
          throatTop.x,
          throatTop.y,
          (mouthTop.x + throatTop.x) * 0.5,
          (mouthTop.y + throatTop.y) * 0.5 + 8,
          0.22,
          0.46,
          0.85
        ),
        this.makeThread(
          mouthBot.x,
          mouthBot.y,
          throatBot.x,
          throatBot.y,
          (mouthBot.x + throatBot.x) * 0.5,
          (mouthBot.y + throatBot.y) * 0.5 + 9,
          0.28,
          0.46,
          0.85
        ),
        this.makeThread(
          throatTop.x,
          throatTop.y,
          tunnelTip.x,
          tunnelTip.y,
          (throatTop.x + tunnelTip.x) * 0.5,
          (throatTop.y + tunnelTip.y) * 0.5 + 4,
          0.46,
          0.4,
          0.78
        ),
        this.makeThread(
          throatBot.x,
          throatBot.y,
          tunnelTip.x,
          tunnelTip.y,
          (throatBot.x + tunnelTip.x) * 0.5,
          (throatBot.y + tunnelTip.y) * 0.5 + 5,
          0.52,
          0.4,
          0.78
        )
      );

      for (let i = 0; i < mouthPts.length; i += 1) {
        if (Math.random() < 0.25) continue;
        const pt = mouthPts[i];
        const midTarget = i < 2 ? throatTop : throatBot;
        threads.push(
          this.makeThread(
            pt.x,
            pt.y,
            midTarget.x,
            midTarget.y,
            (pt.x + midTarget.x) * 0.5,
            (pt.y + midTarget.y) * 0.5 + 5,
            0.58 + i * 0.09,
            0.3,
            0.7
          )
        );
      }
    } else {
      const topRow = [
        rotLocal(-86, -34 + randomBetween(-6, 6)),
        rotLocal(-28, -42 + randomBetween(-6, 6)),
        rotLocal(34, -36 + randomBetween(-6, 6)),
        rotLocal(90, -28 + randomBetween(-6, 6))
      ];
      const botRow = [
        rotLocal(-80, 32 + randomBetween(-6, 6)),
        rotLocal(-22, 40 + randomBetween(-6, 6)),
        rotLocal(38, 34 + randomBetween(-6, 6)),
        rotLocal(86, 28 + randomBetween(-6, 6))
      ];
      const guyAnchors = [
        rotLocal(-54, -74),
        rotLocal(46, -72),
        rotLocal(-48, 74),
        rotLocal(52, 72)
      ];

      anchors.push(...topRow, ...botRow);

      for (let i = 0; i < topRow.length - 1; i += 1) {
        threads.push(
          this.makeThread(
            topRow[i].x,
            topRow[i].y,
            topRow[i + 1].x,
            topRow[i + 1].y,
            (topRow[i].x + topRow[i + 1].x) * 0.5,
            (topRow[i].y + topRow[i + 1].y) * 0.5 + 6,
            i * 0.1,
            0.42,
            0.8
          ),
          this.makeThread(
            botRow[i].x,
            botRow[i].y,
            botRow[i + 1].x,
            botRow[i + 1].y,
            (botRow[i].x + botRow[i + 1].x) * 0.5,
            (botRow[i].y + botRow[i + 1].y) * 0.5 + 8,
            0.14 + i * 0.1,
            0.38,
            0.76
          )
        );
      }

      for (let i = 0; i < topRow.length; i += 1) {
        threads.push(
          this.makeThread(
            topRow[i].x,
            topRow[i].y,
            botRow[i].x,
            botRow[i].y,
            (topRow[i].x + botRow[i].x) * 0.5,
            (topRow[i].y + botRow[i].y) * 0.5 + 4,
            0.34 + i * 0.1,
            0.34,
            0.72
          )
        );

        if (i < topRow.length - 1 && Math.random() > 0.22) {
          threads.push(
            this.makeThread(
              topRow[i].x,
              topRow[i].y,
              botRow[i + 1].x,
              botRow[i + 1].y,
              (topRow[i].x + botRow[i + 1].x) * 0.5,
              (topRow[i].y + botRow[i + 1].y) * 0.5 + 3,
              0.52 + i * 0.11,
              0.27,
              0.68
            )
          );
        }
      }

      const guyPairs = [
        [topRow[0], guyAnchors[0], -3],
        [topRow[2], guyAnchors[1], -3],
        [botRow[0], guyAnchors[2], 5],
        [botRow[2], guyAnchors[3], 5]
      ];
      guyPairs.forEach(([src, dst, yShift], idx) => {
        if (Math.random() < 0.2) return;
        threads.push(
          this.makeThread(
            src.x,
            src.y,
            dst.x,
            dst.y,
            (src.x + dst.x) * 0.5,
            (src.y + dst.y) * 0.5 + yShift,
            0.62 + idx * 0.06,
            0.3,
            0.68
          )
        );
      });
    }

    const newWeb = {
      style,
      centerX: cx,
      centerY: cy,
      radius: 98,
      progress: 0,
      threads,
      waypoints: anchors,
      waypointIndex: 0,
      createdAt: this.time
    };

    if (this.webs.length >= MAX_HUNTER_WEBS) {
      const removed = this.webs.shift();
      this.releaseTangledCreaturesFromWeb(removed, context.moths || null, context.fireflies || null);
      if (removed === this.pendingWeb) {
        this.pendingWeb = null;
        this.pendingWebTimer = 0;
        this.resumingPendingWeb = false;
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
    }
    this.state = nextState;
    this.scoutPauseTimer = 0;
    this.webInspectTimer = 0;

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
        this.buildPredatorWeb(boundsWidth, boundsHeight, context);
      }
    } else if (nextState === 'approach_cursor') {
      this.ambushStillTimer = 0;
      this.inspectingWeb = null;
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
    const dx = destX - this.x;
    const dy = destY - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 1.5) {
      const desiredHeading = Math.atan2(dy, dx);
      this.turnTowardAngle(desiredHeading, turnSpeed, dt);

      const step = Math.min(dist, speed * dt);
      this.x = clamp(this.x + (dx / dist) * step, minX, maxX);
      this.y = clamp(this.y + (dy / dist) * step, minY, maxY);
      this.constrainPosition(boundsWidth, boundsHeight, context, allowEdge);
    } else {
      this.turnRateActual = 0;
    }

    return dist;
  }

  updateLegPhysics(dt, speedMag, isGrabStance = false, isAmbushStill = false, isFreezeStill = false, isBurstMove = false, isBrushSweeping = false) {
    if (isFreezeStill) {
      for (const leg of this.legs) {
        leg.stepping = false;
        leg.stepProgress = 0;
        leg.liftHeight = 0;
      }
      return;
    }

    const burstFactor = isBrushSweeping ? 1.85 : isBurstMove || this.turnRateActual > 2.2 ? 1.55 : 1.0;
    const speedFactor = (isGrabStance ? 0.9 : clamp(0.75 + speedMag / 140, 0.75, 1.45)) * burstFactor;
    let airborneCount = this.legs.filter((l) => l.stepping).length;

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
          this.heading
        );
        leg.goalX = brushGoal.x;
        leg.goalY = brushGoal.y;
        leg.arcSide = cfg.side * 6.5;
        airborneCount += 1;
      }

      const driftAmp = isAmbushStill ? 0.35 : speedMag > 3 ? 3.8 : 2.0;
      const individualDrift =
        Math.sin(this.time * cfg.freq + cfg.phase) * driftAmp +
        Math.cos(this.time * (cfg.freq * 0.63) + cfg.phase * 1.7) * (isAmbushStill ? 0.2 : 1.5);

      const stridePush = speedMag > 3 ? (cfg.isFront ? 9.0 : -4.5) : 0;
      const ideal = this.computeIdealFoot(
        cfg,
        this.x,
        this.y,
        this.heading,
        stridePush,
        this.weightShift,
        individualDrift
      );

      if (leg.stepping) {
        leg.stepProgress = Math.min(1, leg.stepProgress + dt * cfg.stepRate * speedFactor);
        const t = leg.stepProgress;
        const smooth = t * t * (3 - 2 * t);
        const curveArc = Math.sin(t * Math.PI) * leg.arcSide;
        const perpX = -Math.sin(this.heading) * curveArc;
        const perpY = Math.cos(this.heading) * curveArc;

        leg.footX = leg.startX + (leg.goalX - leg.startX) * smooth + perpX;
        leg.footY = leg.startY + (leg.goalY - leg.startY) * smooth + perpY;
        leg.liftHeight = Math.sin(t * Math.PI) * (isBrushSweeping && cfg.isFront ? 8.5 : isGrabStance && cfg.isFront ? 6.2 : isAmbushStill ? 1.4 : 4.6);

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
        const turnAdjustment = this.turnRateActual > 1.2 ? -3.8 : 0;
        const burstAdjustment = isBurstMove ? -2.5 : 0;
        const threshold = Math.max(9.5, cfg.stepThreshold + turnAdjustment + burstAdjustment + (isAmbushStill ? 8.0 : 0));

        if (drift > threshold && airborneCount < 4) {
          leg.stepping = true;
          leg.stepProgress = 0;
          leg.startX = leg.footX;
          leg.startY = leg.footY;
          leg.goalX = ideal.x;
          leg.goalY = ideal.y;
          leg.arcSide = randomBetween(-3.8, 3.8) * (cfg.isFront ? 1.2 : 0.85);
          airborneCount += 1;
        }
      }
    }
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
            this.enterState('prowl', boundsWidth, boundsHeight);
          }
        }
        continue;
      }

      if (c.fading) {
        c.holdTimer = Math.max(0, c.holdTimer - dt);
        if (c.holdTimer <= 0) {
          c.alpha = Math.max(0, c.alpha - dt * 0.16);
          if (c.moth) {
            c.moth.x = c.x;
            c.moth.y = c.y;
            c.moth.opacity = c.alpha;
          }
          if (c.alpha <= 0.01) {
            if (c.moth) {
              c.moth.opacity = 1;
              c.moth.state = 'flutter';
              c.moth.cocoonProgress = 0;
              if (typeof c.moth.enterFromEdge === 'function') {
                c.moth.enterFromEdge(boundsWidth, boundsHeight);
              } else {
                c.moth.reset(boundsWidth, boundsHeight, true);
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

    const w = Math.max(200, boundsWidth || context.boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || context.boundsHeight || 720);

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

    if (this.impulseCooldown > 0) this.impulseCooldown = Math.max(0, this.impulseCooldown - dt);
    if (this.impulseBurstTimer > 0) this.impulseBurstTimer = Math.max(0, this.impulseBurstTimer - dt);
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
      (this.state === 'prowl' || this.state === 'weave') &&
      hasValidCursor &&
      distToCursor <= threatRadius
    ) {
      this.chooseCursorReaction();
      if (this.cursorReaction === 'freeze') {
        this.enterState('grab_stance', w, h, cursorX, cursorY, context);
      } else if (this.cursorReaction === 'threat' && tr.aggression >= 0.65 && Math.random() < tr.aggression * 0.65) {
        this.threatDisplayTimer = 1.3 + tr.aggression * 1.1;
        this.enterState('grab_stance', w, h, cursorX, cursorY, context);
      } else {
        this.enterState('approach_cursor', w, h, cursorX, cursorY, context);
      }
    } else if (
      (this.state === 'approach_cursor' || this.state === 'grab_stance') &&
      !this.isClicked &&
      this.threatDisplayTimer <= 0 &&
      (isMirrorDance || !hasValidCursor || distToCursor >= this.deaggroRadius || this.cursorReactionTimer <= 0)
    ) {
      this.enterState(this.previousState || 'prowl', w, h, null, null, context);
    }

    if (!inCursorZone && this.updateSpiderEventBehavior(dt, w, h, spiderEvent, context.gentleSpider || null)) {
      this.updateCocoons(dt, w, h);
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateLegPhysics(dt, speedMag, false, false, false, false, false);
      return;
    }

    this.clearSpiderEventAnim(dt);

    const targetIrritationPulse =
      inCursorZone && this.cursorReaction === 'irritation'
        ? 0.5 + 0.5 * Math.sin(this.irritationPhase)
        : 0;
    this.irritationPulse += (targetIrritationPulse - this.irritationPulse) * Math.min(1, dt * 8.5);

    const isStudyingCursor = inCursorZone && this.cursorReaction === 'curiosity';
    const isHuntingMoth = this.state === 'hunt_moth' || this.state === 'wrap_cocoon';
    const curiosityWeight = clamp(
      (isStudyingCursor ? 0.95 : 0) +
      (tr.curiosity - 0.45) * 0.85 +
      (this.scoutPauseTimer > 0 ? 0.25 : 0),
      0,
      1
    );
    this.curiosityGreenBlend += (curiosityWeight - this.curiosityGreenBlend) * Math.min(1, dt * 6.5);

    const ambushWeight = clamp(
      (this.ambushStillTimer > 0 ? 0.85 : 0) +
      (this.huntWindupTimer > 0 ? 0.75 : 0) +
      (tr.ambush - 0.42) * 0.9,
      0,
      1
    );
    this.ambushYellowBlend += (ambushWeight - this.ambushYellowBlend) * Math.min(1, dt * 6.5);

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
    const isBurstMove = this.impulseBurstTimer > 0 || this.provocationSurgeTimer > 0;
    this.abdomenSway *= Math.pow(0.15, dt);

    if (this.state === 'hunt_moth') {
      if (!this.isMothValidTarget(this.preyMoth, context.moths)) {
        this.clearPreyTarget();
        this.enterState('prowl', w, h, null, null, context);
      } else if (this.huntWindupTimer > 0) {
        isAmbushStill = true;
        this.turnTowardAngle(Math.atan2(this.preyMoth.y - this.y, this.preyMoth.x - this.x), 11, dt);
        this.weightShift = Math.sin(this.time * 4.0) * 0.08;
      } else {
        const huntSpeed =
          195 *
          (0.92 + tr.aggression * 0.24 + tr.impulsivity * 0.18 + tr.curiosity * 0.08) *
          (this.impulseBurstTimer > 0 ? 1.25 : 1.0);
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
          const frontSpot = this.localToWorld(0, 18, this.x, this.y, this.heading);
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
        const frontSpot = this.localToWorld(0, 18, this.x, this.y, this.heading);
        this.activeCocoon.x = frontSpot.x;
        this.activeCocoon.y = frontSpot.y;
        this.turnTowardAngle(
          Math.atan2(this.activeCocoon.y - this.y, this.activeCocoon.x - this.x),
          9,
          dt
        );
      } else {
        this.enterState('prowl', w, h, null, null, context);
      }
    } else if (this.state === 'approach_cursor' || this.state === 'grab_stance') {
      if (this.cursorReaction === 'freeze') {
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
          const spotX = this.lockedSpotX ?? this.x;
          const spotY = this.lockedSpotY ?? this.y;
          const distToSpot = this.moveToward(spotX, spotY, 155, dt, w, h, 10.5, context);
          this.weightShift = Math.sin(this.time * 5) * 0.3;

          if (distToSpot <= 5) {
            this.x = spotX;
            this.y = spotY;
            this.constrainPosition(w, h, context);
            this.enterState('grab_stance', w, h, cursorX, cursorY, context);
          }
        } else {
          isGrabStance = true;
          if (this.lockedSpotX !== null && this.lockedSpotY !== null) {
            this.x = this.lockedSpotX;
            this.y = this.lockedSpotY;
            this.constrainPosition(w, h, context);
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
        this.stateTimer -= dt;

        if (this.webInspectTimer > 0) {
          this.webInspectTimer = Math.max(0, this.webInspectTimer - dt);
          this.weightShift = Math.sin(this.time * 3.4) * 0.22;
          if (this.inspectingWeb) {
            this.turnTowardAngle(
              Math.atan2(this.inspectingWeb.centerY - this.y, this.inspectingWeb.centerX - this.x),
              6.5,
              dt
            );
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
          if (
            !this.resumingPendingWeb &&
            tr.impulsivity >= 0.6 &&
            this.impulseCooldown <= 0 &&
            Math.random() < dt * (0.4 + tr.impulsivity * 0.8)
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

          if (tr.vigilance >= 0.6 && hasValidCursor && distToCursor < 155) {
            this.turnTowardAngle(Math.atan2(cursorY - this.y, cursorX - this.x), 5.5, dt);
          }

          this.weightShift = Math.sin(this.time * 2.5) * 0.2;
          const baseProwlSpeed = 96 * (0.85 + tr.impulsivity * 0.35 - tr.ambush * 0.25) * impulseBoost;
          const dist = this.moveToward(this.targetX, this.targetY, baseProwlSpeed, dt, w, h, 9.0, context);

          if (dist <= 9) {
            if (this.resumingPendingWeb && this.hasValidPendingWeb()) {
              this.enterState('weave', w, h, null, null, context);
            } else if (this.inspectingWeb) {
              this.inspectingWeb = null;
              this.webInspectTimer = clamp(
                randomBetween(0.65, 1.35) * (0.85 + tr.vigilance * 0.35 + tr.ambush * 0.25 - tr.impulsivity * 0.25),
                0.35,
                2.2
              );
            } else {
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
      if (web) {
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
        }
      } else {
        this.enterState('prowl', w, h, null, null, context);
      }
    }

    this.constrainPosition(w, h, context, this.isEnteringFromEdge);
    this.updateCocoons(dt, w, h);

    const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
    this.updateLegPhysics(dt, speedMag, isGrabStance, isAmbushStill, isFreezeStill, isBurstMove, false);
  }

  drawCocoonsAndWebs(ctx) {
    if (this.state === 'exiting' || this.exitComplete) return;
    const waveTime = performance.now() * 0.001;

    for (let idx = 0; idx < this.cocoons.length; idx += 1) {
      const c = this.cocoons[idx];
      if (!c || c.alpha <= 0.01) continue;

      if (!c.pattern) {
        const spokesCount = 5 + Math.floor(Math.random() * 4);
        const baseAngle = randomBetween(0, Math.PI * 2);
        const tilt = randomBetween(-0.4, 0.4);
        const scaleX = randomBetween(0.64, 0.82);
        const scaleY = randomBetween(0.95, 1.16);
        const ringCount = Math.random() < 0.65 ? 2 : 1;
        const spokeSpecs = Array.from({ length: spokesCount }, (_, sIdx) => ({
          angle: baseAngle + (Math.PI * 2 * sIdx) / spokesCount + randomBetween(-0.14, 0.14),
          lenScale: randomBetween(0.82, 1.18),
          phase: randomBetween(0, Math.PI * 2),
          freq: randomBetween(1.2, 2.2),
          amp: randomBetween(1.1, 2.1),
          sag: randomBetween(0.6, 2.4)
        }));

        c.pattern = {
          spokesCount,
          tilt,
          scaleX,
          scaleY,
          ringCount,
          spokeSpecs
        };
      }

      const p = c.pattern;
      const netRadius = 48 * Math.max(0.2, c.weaveProgress);

      ctx.save();
      ctx.globalAlpha = c.alpha;
      ctx.lineCap = 'round';

      if (c.weaveProgress > 0.05) {
        for (let i = 0; i < p.spokeSpecs.length; i += 1) {
          const sp = p.spokeSpecs[i];
          const endX = c.x + Math.cos(sp.angle) * netRadius * sp.lenScale;
          const endY = c.y + Math.sin(sp.angle) * netRadius * sp.lenScale;
          const tremorX = Math.sin(waveTime * sp.freq + sp.phase) * sp.amp;
          const tremorY = Math.cos(waveTime * (sp.freq * 0.85) + sp.phase) * sp.amp + sp.sag;

          ctx.strokeStyle = `rgba(242, 246, 252, ${0.42 * c.weaveProgress})`;
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          ctx.moveTo(c.x, c.y);
          ctx.quadraticCurveTo(
            (c.x + endX) * 0.5 + tremorX,
            (c.y + endY) * 0.5 + tremorY,
            endX,
            endY
          );
          ctx.stroke();
        }

        for (let ring = 1; ring <= p.ringCount; ring += 1) {
          const r = netRadius * (ring * (p.ringCount === 1 ? 0.56 : 0.46));
          ctx.strokeStyle = `rgba(235, 240, 250, ${0.32 * c.weaveProgress})`;
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          for (let i = 0; i <= p.spokesCount; i += 1) {
            const sp = p.spokeSpecs[i % p.spokesCount];
            const tremorX = Math.sin(waveTime * sp.freq + sp.phase + ring) * sp.amp;
            const tremorY = Math.cos(waveTime * sp.freq + sp.phase + ring) * sp.amp + 1.5 * ring;
            const px = c.x + Math.cos(sp.angle) * r + tremorX;
            const py = c.y + Math.sin(sp.angle) * r + tremorY;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      }

      ctx.fillStyle = 'rgba(226, 224, 234, 0.9)';
      ctx.strokeStyle = 'rgba(128, 122, 148, 0.8)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.radius * p.scaleX, c.radius * p.scaleY, p.tilt, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  drawWeb(ctx) {
    if (this.state === 'exiting' || this.exitComplete) return;
    if (!Array.isArray(this.webs) || this.webs.length === 0) return;

    ctx.save();
    ctx.lineCap = 'round';

    for (const web of this.webs) {
      if (!web || web.progress <= 0) continue;

      for (const th of web.threads) {
        if (web.progress <= th.appearAt) continue;
        const localT = clamp((web.progress - th.appearAt) / 0.24, 0, 1);
        const steps = 10;
        const maxStep = Math.max(1, Math.floor(steps * localT));
        const swayX = Math.sin(this.time * th.swayFreq + th.swayPhase) * th.swayAmp;
        const swayY = Math.cos(this.time * (th.swayFreq * 0.8) + th.swayPhase) * th.swayAmp;

        ctx.strokeStyle = `rgba(244, 247, 252, ${th.alpha * localT})`;
        ctx.lineWidth = th.width;
        ctx.beginPath();

        for (let s = 0; s <= maxStep; s += 1) {
          const t = s / steps;
          const inv = 1 - t;
          const bendWeight = 4 * t * inv;
          const px = inv * inv * th.x1 + 2 * inv * t * th.cx + t * t * th.x2 + swayX * bendWeight;
          const py = inv * inv * th.y1 + 2 * inv * t * th.cy + t * t * th.y2 + swayY * bendWeight;
          if (s === 0) {
            ctx.moveTo(px, py);
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
      }
    }

    if (this.state === 'weave' && this.activeWeb && this.activeWeb.progress < 1) {
      const web = this.activeWeb;
      const spinnerPos = this.localToWorld(0, -14, this.x, this.y, this.heading);
      const wp = web.waypoints[web.waypointIndex] || { x: web.centerX, y: web.centerY };

      ctx.strokeStyle = 'rgba(248, 250, 255, 0.78)';
      ctx.lineWidth = 0.75;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(spinnerPos.x, spinnerPos.y);
      ctx.lineTo(wp.x, wp.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  solveJoint(hipX, hipY, footX, footY, len1, len2, bendSign) {
    const dx = footX - hipX;
    const dy = footY - hipY;
    const dist = Math.max(4, Math.min(len1 + len2 - 1.5, Math.hypot(dx, dy)));
    const baseAng = Math.atan2(dy, dx);
    const cosA = clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
    const angOffset = Math.acos(cosA) * bendSign;

    return {
      jointX: hipX + Math.cos(baseAng + angOffset) * len1,
      jointY: hipY + Math.sin(baseAng + angOffset) * len1
    };
  }

  draw(ctx, options = {}) {
    if (this.exitComplete) return;
    if (!options.skipWebs) {
      this.drawWeb(ctx);
    }
    if (!options.skipCocoons) {
      this.drawCocoonsAndWebs(ctx);
    }

    const tr = this.temperament;
    const isLunge = this.provocationSurgeTimer > 0;
    const isGrab =
      this.state === 'grab_stance' ||
      this.state === 'wrap_cocoon' ||
      this.isClicked ||
      this.threatDisplayTimer > 0 ||
      isLunge;
    const colorBlend = 0.5 + 0.5 * Math.sin(this.time * this.paletteRate);

    const greenPrimary = lerpHexColor('#26e872', '#10b968', colorBlend);
    const greenSecondary = lerpHexColor('#14b856', '#068e4d', colorBlend);

    const paleYellowPrimary = lerpHexColor('#fff29c', '#f5e17a', colorBlend);
    const paleYellowSecondary = lerpHexColor('#e8d372', '#d4be5b', colorBlend);

    const redPrimary = lerpHexColor('#ff2e1a', '#ff7714', colorBlend);
    const redSecondary = lerpHexColor('#cc1812', '#d94e08', colorBlend);

    const neutralPrimary = lerpHexColor('#d9ff1a', '#5be86a', colorBlend);
    const neutralSecondary = lerpHexColor('#a6eb0c', '#26bf5a', colorBlend);

    let basePrimary = lerpRgbColor(neutralPrimary, greenPrimary, this.curiosityGreenBlend);
    let baseSecondary = lerpRgbColor(neutralSecondary, greenSecondary, this.curiosityGreenBlend);

    basePrimary = lerpRgbColor(basePrimary, paleYellowPrimary, this.ambushYellowBlend);
    baseSecondary = lerpRgbColor(baseSecondary, paleYellowSecondary, this.ambushYellowBlend);

    basePrimary = lerpRgbColor(basePrimary, redPrimary, this.huntColorBlend);
    baseSecondary = lerpRgbColor(baseSecondary, redSecondary, this.huntColorBlend);

    const paleRedPrimary = 'rgb(235, 132, 142)';
    const paleRedSecondary = 'rgb(196, 92, 106)';
    const acidPrimary = lerpRgbColor(basePrimary, paleRedPrimary, this.irritationPulse * 0.78);
    const acidSecondary = lerpRgbColor(baseSecondary, paleRedSecondary, this.irritationPulse * 0.78);

    const veinBlack = '#08090a';
    const bodyBase = lerpRgbColor('#111412', '#261418', this.irritationPulse * 0.65);

    const bodyX = this.x + this.eventBodyOffsetX;
    const bodyY = this.y + this.eventBodyOffsetY;
    const waveAmt = this.eventFrontWaveAmount || 0;

    const auraCenter = this.localToWorld(this.weightShift * 4, -2, bodyX, bodyY, this.heading);
    const auraRadius = 26;
    ctx.save();
    const auraGrad = ctx.createRadialGradient(
      auraCenter.x,
      auraCenter.y,
      2,
      auraCenter.x,
      auraCenter.y,
      auraRadius
    );
    auraGrad.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
    auraGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.09)');
    auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(auraCenter.x, auraCenter.y, auraRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];
      const hipWorld = this.localToWorld(cfg.hipX, cfg.hipY, bodyX, bodyY, this.heading);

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
          this.heading
        );
        const grabLift = Math.max(0, Math.cos(this.time * 7.5 + cfg.phase)) * (isLunge ? 7.5 : 5.5) * threatScale;
        targetFootX = grabForward.x;
        targetFootY = grabForward.y - grabLift;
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
            this.heading
          );
          targetFootX = lerp(targetFootX, targetPt.x, waveAmt);
          targetFootY = lerp(targetFootY, targetPt.y - lift, waveAmt);
        }
      }

      const bendSign = cfg.side === 1 ? -1 : 1;
      const joint = this.solveJoint(
        hipWorld.x,
        hipWorld.y,
        targetFootX,
        targetFootY,
        cfg.seg1,
        cfg.seg2,
        bendSign
      );

      ctx.strokeStyle = veinBlack;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(hipWorld.x, hipWorld.y);
      ctx.lineTo(joint.jointX, joint.jointY);
      ctx.lineTo(targetFootX, targetFootY);
      ctx.stroke();

      ctx.strokeStyle = acidPrimary;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(hipWorld.x, hipWorld.y);
      ctx.lineTo(joint.jointX, joint.jointY);
      ctx.stroke();

      ctx.strokeStyle = veinBlack;
      ctx.lineWidth = 0.9;
      const mid1X = (hipWorld.x + joint.jointX) * 0.5;
      const mid1Y = (hipWorld.y + joint.jointY) * 0.5;
      ctx.beginPath();
      ctx.moveTo(mid1X - 1.5, mid1Y - 1.5);
      ctx.lineTo(mid1X + 1.5, mid1Y + 1.5);
      ctx.stroke();

      ctx.strokeStyle = acidSecondary;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(joint.jointX, joint.jointY);
      ctx.lineTo(targetFootX, targetFootY);
      ctx.stroke();

      ctx.fillStyle = acidPrimary;
      ctx.beginPath();
      ctx.arc(joint.jointX, joint.jointY, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    const lungeForwardShift = isLunge ? 3.2 : 0;
    const swayBody = this.localToWorld(this.weightShift * 3.0, lungeForwardShift, bodyX, bodyY, this.heading);
    ctx.translate(swayBody.x, swayBody.y);
    ctx.rotate(this.heading - Math.PI * 0.5 + this.weightShift * 0.12);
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

    const abdGrad = ctx.createRadialGradient(-2.0, -1.8, 1.5, 0, 0, 13);
    abdGrad.addColorStop(0, acidPrimary);
    abdGrad.addColorStop(0.62, acidSecondary);
    abdGrad.addColorStop(1, bodyBase);

    ctx.fillStyle = abdGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.8, 11.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = veinBlack;
    ctx.lineWidth = 1.3;
    const veinRows = [-4.3, -1.3, 1.7, 4.4];
    for (let r = 0; r < veinRows.length; r += 1) {
      const vy = veinRows[r];
      const hw = 4.2 - Math.abs(r - 1.5) * 0.8;
      ctx.beginPath();
      ctx.moveTo(-hw, vy - 1.2);
      ctx.quadraticCurveTo(-1.5, vy + 1.5, 0, vy - 0.4);
      ctx.quadraticCurveTo(1.8, vy + 1.6, hw, vy - 1.1);
      ctx.stroke();
    }
    ctx.restore();

    const cepGrad = ctx.createRadialGradient(-1.5, 3, 1, 0, 4.2, 8);
    cepGrad.addColorStop(0, acidPrimary);
    cepGrad.addColorStop(0.7, acidSecondary);
    cepGrad.addColorStop(1, bodyBase);

    ctx.fillStyle = cepGrad;
    ctx.beginPath();
    ctx.ellipse(0, 4.2, 5.2, 6.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = veinBlack;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0.2);
    ctx.lineTo(0, 7.6);
    ctx.stroke();

    ctx.fillStyle = isGrab ? '#ff384c' : '#e11d38';
    const sixRedEyes = [
      [-1.4, 9.8, 1.25],
      [1.4, 9.8, 1.25],
      [-3.1, 8.8, 1.0],
      [3.1, 8.8, 1.0],
      [-4.2, 7.2, 0.85],
      [4.2, 7.2, 0.85]
    ];
    for (const [ex, ey, er] of sixRedEyes) {
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

module.exports = RealisticSpider;