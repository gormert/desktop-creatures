const {
  clamp,
  randomBetween,
  lerp,
  heightSafe,
  normalizeAngle,
  lerpHue,
  hslToString
} = require('./utils.js');

const ARCHETYPE_PROFILES = {
  guardian: {
    id: 'guardian',
    speedMul: 1.0,
    rescueBias: 1.45,
    socialVisitBias: 0.85,
    transferBias: 1.25,
    coilBias: 0.75,
    cornerRestBias: 0.9
  },
  drifter: {
    id: 'drifter',
    speedMul: 0.88,
    rescueBias: 0.85,
    socialVisitBias: 1.0,
    transferBias: 0.85,
    coilBias: 1.45,
    cornerRestBias: 1.55
  },
  courser: {
    id: 'courser',
    speedMul: 1.16,
    rescueBias: 1.1,
    socialVisitBias: 1.35,
    transferBias: 1.35,
    coilBias: 0.7,
    cornerRestBias: 0.8
  }
};

const ARCHETYPE_KEYS = Object.keys(ARCHETYPE_PROFILES);
const TWO_PI = Math.PI * 2;
const _feelerOut = { x: 0, y: 0 };
const _claimedCrystals = new Set();
const REST_PALETTE = [165, 205, 38, 282, 335, 142];
const MOTH_SAMPLE_PALETTE = [
  { hue: 274, sat: 58, lit: 22 },
  { hue: 228, sat: 64, lit: 19 },
  { hue: 255, sat: 14, lit: 8 }
];
const IDLE_FIN_STROKE = 'hsla(215,10%,14%,0.55)';
const IDLE_SEAM_STROKE = 'hsla(215,8%,22%,0.52)';
const IDLE_SEG_FILL = 'hsla(215,8%,27%,0.46)';
const IDLE_SEG_STROKE = 'hsla(215,10%,11%,0.68)';
const IDLE_SPINE_STROKE = 'hsla(215,8%,7%,0.82)';
const IDLE_ROOT_STROKE = 'hsla(215,8%,6%,0.84)';

class LightCentipede {
  constructor(boundsWidth = 1280, boundsHeight = 720, options = {}) {
    this.id = 'light_centipede';
    this.margin = options.margin ?? 24;
    this.headHitRadius = options.headHitRadius ?? 22;

    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);

    // Предпочитаемая зона отдыха — левый нижний угол
    this.homeCornerX = options.homeCornerX ?? 110;
    this.homeCornerY = options.homeCornerY ?? Math.max(120, h - 110);

    this.x = options.x ?? clamp(w * 0.25, this.margin + 20, w - this.margin - 20);
    this.y = options.y ?? clamp(h * 0.75, this.margin + 20, h - this.margin - 20);
    this.heading = options.heading ?? -Math.PI * 0.25;
    this.turnRateActual = 0;

    // Архетип (3 варианта)
    const forcedArch = options.archetype && ARCHETYPE_PROFILES[options.archetype]
      ? options.archetype
      : ARCHETYPE_KEYS[Math.floor(Math.random() * ARCHETYPE_KEYS.length)];
    this.archetype = forcedArch;
    this.profile = ARCHETYPE_PROFILES[forcedArch];

    // Жизненный цикл окна
    this.isEntering = false;
    this.isExiting = false;
    this.exitComplete = false;
    this.hasEnteredOnce = false;
    this.exitTargetX = null;
    this.exitTargetY = null;
    this.exitAlpha = 1.0;
    this.enterAlpha = 1.0;
    this.idleBlend = 0;
    this.lastWakeCascadeId = 0;
    this.wakeDelay = 0;

    // Состояния: 'patrol' | 'rest_corner' | 'rescue_move' | 'freeing' | 'social_firefly' | 'carry_light' | 'transfer_light' | 'coiling' | 'coiled' | 'uncoiling'
    this.state = 'patrol';
    this.stateTimer = randomBetween(2.5, 4.8);
    this.postCoilBoostTimer = 0;

    // Спираль головой внутрь
    this.coilBlend = 0; // 0 = распрямлён/волна, 1 = свёрнут в спираль
    this.coilCenterX = this.x;
    this.coilCenterY = this.y;
    this.coilBaseAngle = this.heading;
    this.coilDir = Math.random() < 0.5 ? 1 : -1;

    // Накопление света (без свечения/ореолов — только цвет в прожилках и градиентах)
    this.carriedHue = options.initialHue ?? randomBetween(140, 210);
    this.carriedCharge = 0; // 0..1
    this.lastColorSource = 'none';
    this.mothSampleCooldown = 0;
    this.timeWithoutColorSource = 0;
    this.socialVisitCooldown = randomBetween(4, 9);
    this.scanCooldown = 0;
    this.freeingTimer = 0;
    this.transferTimer = 0;
    this.transferCooldown = 0;
    this.beaconChargeCooldown = randomBetween(18, 36);

    this.targetFirefly = null;
    this.targetStickInsect = null;
    this.targetCrystal = null;
    this.targetCrystalsQueue = [];
    this.targetStagBeacon = null;
    this.sourceCrystalRef = null;
    this.mantisConduct = null;
    this.lastCrystalSideSign = Math.random() < 0.5 ? -1 : 1;

    // Прокатывание маленьких сгустков цвета по закрученным усикам при передаче
    this.rollBeads = []; // { t: 0..1, side: -1|1, speed: number, hue: number, size: number }
    this.rollSpawnTimer = 0;

    // Навигация и обход паутин
    this.targetX = this.x;
    this.targetY = this.y;
    this.avoidWebDir = 0;
    this.yieldPauseTimer = 0;
    this.yieldCheckTimer = randomBetween(0.35, 0.55);
    this.yieldCooldown = 0;
    this._webZones = [];
    this._clSat = 82;
    this._clLit = 56;
    this._clStrength = 0;

    // 10 сегментов (уменьшенный масштаб ~0.5x): 0 — голова, 1..9 — сегменты тела (плавники-крылья на 1..4)
    this.segmentCount = 10;
    this.segmentSpacing = 3.1;
    this.wavePhase = randomBetween(0, Math.PI * 2);
    this.feelerPhase = randomBetween(0, Math.PI * 2);
    this.legWavePhase = randomBetween(0, Math.PI * 2);
    this.attentionCheckTimer = randomBetween(0.4, 0.6);
    this.attentionSpider = null;

    this.segments = this.buildSegments();
    this.wingFins = this.buildWingFins();

    this.pickPatrolTarget(w, h);
  }

  buildSegments() {
    const segs = [];
    for (let i = 0; i < this.segmentCount; i += 1) {
      const frac = i === 0 ? 0 : (i - 1) / Math.max(1, this.segmentCount - 2);
      // Масштаб уменьшен в ~2 раза: широкие передние сегменты и плавное сужение к хвосту
      const profileWidth = i === 0
        ? 4.4
        : lerp(5.2, 2.1, Math.pow(frac, 1.08));
      const profileLen = i === 0 ? 4.6 : lerp(3.5, 2.5, frac);

      const rootBranches = [];
      if (i > 0 && i % 2 === 1) {
        for (const side of [-1, 1]) {
          rootBranches.push({
            side,
            startY: -profileLen * 0.12,
            midX: side * profileWidth * 0.28,
            midY: profileLen * 0.08,
            endX: side * profileWidth * 0.44,
            endY: profileLen * 0.28,
            width: 0.65
          });
        }
      }

      segs.push({
        index: i,
        x: this.x - Math.cos(this.heading) * i * this.segmentSpacing,
        y: this.y - Math.sin(this.heading) * i * this.segmentSpacing,
        angle: this.heading,
        halfWidth: profileWidth * 0.5,
        length: profileLen,
        spineBend: randomBetween(-0.05, 0.05),
        pushOffsetX: 0,
        pushOffsetY: 0,
        localCharge: 0,
        localHue: (this.carriedHue + i * 11) % 360,
        hueShift: i * 11,
        rootBranches
      });
    }
    return segs;
  }

  buildWingFins() {
    // 4 пары плавников-крыльев на сегментах 1..4: плавно машут в движении и складываются при скручивании
    const fins = [];
    for (let segIdx = 1; segIdx <= 4; segIdx += 1) {
      const finIdx = segIdx - 1;
      const taper = lerp(1.0, 0.58, finIdx / 3);
      for (const side of [-1, 1]) {
        fins.push({
          segIndex: segIdx,
          finIndex: finIdx,
          side,
          spanLen: 8.8 * taper,
          chordW: 4.4 * taper,
          phaseOffset: finIdx * 0.72,
          flapAngle: 0,
          foldAmount: 0
        });
      }
    }
    return fins;
  }

  setArchetype(nextArchetype) {
    if (!ARCHETYPE_PROFILES[nextArchetype]) return;
    this.archetype = nextArchetype;
    this.profile = ARCHETYPE_PROFILES[nextArchetype];
  }

  enterFromEdge(boundsWidth = 1280, boundsHeight = 720, options = {}) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    this.homeCornerY = Math.max(120, h - 110);

    // Если сейчас уплываем за край — плавно разворачиваемся обратно внутрь экрана (как у моли)
    if (!this.exitComplete && this.isExiting) {
      this.cancelExitAndResume(w, h);
      return;
    }

    const slotIdx = typeof options.slotIndex === 'number' ? options.slotIndex : 0;
    const slotLanes = [0.46, 0.25, 0.68, 0.36, 0.57];
    const laneFrac = clamp(slotLanes[slotIdx % slotLanes.length] + randomBetween(-0.03, 0.03), 0.20, 0.78);

    // Все последующие появления после первого входа работают от текущего места на экране,
    // а если Провідник уже полностью ушёл или у левого края — плавно заплывает обратно
    if (this.hasEnteredOnce) {
      const wasFullyExited = this.exitComplete;
      const needsSmoothEnter = wasFullyExited || this.x < this.margin + 18;
      this.isEntering = needsSmoothEnter;
      this.isExiting = false;
      this.exitComplete = false;
      this.exitTargetX = null;
      this.exitTargetY = null;
      this.exitAlpha = 1.0;
      this.enterAlpha = needsSmoothEnter ? 0.0 : 1.0;
      this.mantisConduct = null;
      this.targetFirefly = null;
      this.targetStickInsect = null;
      this.targetCrystal = null;
      this.targetCrystalsQueue.length = 0;
      this.targetStagBeacon = null;
      this.sourceCrystalRef = null;
      this.rollBeads.length = 0;
      this.state = 'patrol';
      this.stateTimer = randomBetween(3.0, 5.4);
      this.pickPatrolTarget(w, h, false);

      if (wasFullyExited) {
        this.coilBlend = 0;
        this.postCoilBoostTimer = 0;
        this.x = -84 - slotIdx * 28;
        this.y = clamp(h * laneFrac, this.margin + 28, Math.max(this.margin + 48, h - this.margin - 28));
        this.targetX = clamp(w * (0.25 + slotIdx * 0.075 + randomBetween(-0.02, 0.03)), this.margin + 54, Math.max(this.margin + 78, w - this.margin - 48));
        this.targetY = clamp(h * laneFrac, this.margin + 40, Math.max(this.margin + 60, h - this.margin - 40));
        this.heading = Math.atan2(this.targetY - this.y, this.targetX - this.x);
        this.turnRateActual = 0;
        this.snapSegmentsAndLegs();
      } else if (needsSmoothEnter) {
        this.enterAlpha = clamp((this.x + 76) / 104, 0, 1);
      }
      return;
    }

    this.hasEnteredOnce = true;
    this.isEntering = true;
    this.isExiting = false;
    this.exitComplete = false;
    this.exitTargetX = null;
    this.exitTargetY = null;
    this.exitAlpha = 1.0;
    this.enterAlpha = 0.0;
    this.coilBlend = 0;
    this.postCoilBoostTimer = 0;
    this.mantisConduct = null;
    this.targetFirefly = null;
    this.targetStickInsect = null;
    this.targetCrystal = null;
    this.targetCrystalsQueue.length = 0;
    this.targetStagBeacon = null;
    this.sourceCrystalRef = null;
    this.rollBeads.length = 0;
    this.state = 'patrol';
    this.stateTimer = randomBetween(3.8, 6.2);

    // Только при первом появлении стартуем за невидимой левой границей и плавно приплываем
    this.x = -84 - slotIdx * 28;
    this.y = clamp(h * laneFrac, this.margin + 28, Math.max(this.margin + 48, h - this.margin - 28));
    this.targetX = clamp(w * (0.25 + slotIdx * 0.075 + randomBetween(-0.02, 0.03)), this.margin + 54, Math.max(this.margin + 78, w - this.margin - 48));
    this.targetY = clamp(h * laneFrac, this.margin + 40, Math.max(this.margin + 60, h - this.margin - 40));
    this.heading = Math.atan2(this.targetY - this.y, this.targetX - this.x);
    this.turnRateActual = 0;
    this.snapSegmentsAndLegs();
  }

    beginExitToEdge(boundsWidth = 1280, boundsHeight = 720) {
      const h = Math.max(240, boundsHeight || 720);
      const startAlpha = this.isEntering
        ? clamp(this.enterAlpha ?? 1, 0, 1)
        : clamp(this.exitAlpha ?? 1, 0, 1);
      this.isEntering = false;
      this.isExiting = true;
      this.exitComplete = false;
      this.exitAlpha = startAlpha;
    this.mantisConduct = null;
    this.targetFirefly = null;
    this.targetStickInsect = null;
    this.targetCrystal = null;
    this.targetCrystalsQueue.length = 0;
    this.targetStagBeacon = null;
    this.sourceCrystalRef = null;
    this.rollBeads.length = 0;
    this.exitTargetX = -84;
    this.exitTargetY = clamp(this.y, 44, Math.max(68, h - 44));
    this.state = 'patrol';
  }

  // Мягкая отмена отзыва: остаётся на текущих координатах без телепортации в угол
  cancelExitAndResume(boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    if (!this.isExiting || this.exitComplete) return;
    const resumedAlpha = clamp(this.exitAlpha ?? 1, 0, 1);
    this.isExiting = false;
    this.exitTargetX = null;
    this.exitTargetY = null;
    this.exitAlpha = 1.0;
    this.enterAlpha = resumedAlpha;
    this.targetX = clamp(Math.max(this.x + 140, w * randomBetween(0.26, 0.54)), this.margin + 48, Math.max(this.margin + 72, w - this.margin));
    this.targetY = clamp(this.y + randomBetween(-35, 35), this.margin + 32, Math.max(this.margin + 52, h - this.margin));
    this.isEntering = this.x < this.margin + 18;
    this.state = 'patrol';
    this.stateTimer = randomBetween(3.0, 5.4);
  }

  snapSegmentsAndLegs() {
    for (let i = 0; i < this.segments.length; i += 1) {
      const seg = this.segments[i];
      seg.x = this.x - Math.cos(this.heading) * i * this.segmentSpacing;
      seg.y = this.y - Math.sin(this.heading) * i * this.segmentSpacing;
      seg.angle = this.heading;
      seg.pushOffsetX = 0;
      seg.pushOffsetY = 0;
    }
    for (const fin of this.wingFins || []) {
      fin.flapAngle = 0;
      fin.foldAmount = clamp(this.coilBlend, 0, 1);
    }
  }

  resize(width, height) {
    const w = Math.max(240, width || 1280);
    const h = Math.max(240, height || 720);
    const maxW = Math.max(this.margin + 20, w - this.margin);
    const safeH = Math.max(this.margin + 10, heightSafe(h, this.margin) - 6);

    this.homeCornerX = 110;
    this.homeCornerY = Math.max(120, h - 110);

    if (this.isExiting) {
      this.exitTargetX = -52;
      this.exitTargetY = clamp(this.y > h * 0.5 ? h - 55 : 55, 36, Math.max(60, h - 36));
      return;
    }
    if (this.isEntering) {
      this.targetX = clamp(this.targetX, this.margin, maxW);
      this.targetY = clamp(this.targetY, this.margin, safeH);
      return;
    }

    const prevX = this.x;
    const prevY = this.y;
    this.x = clamp(this.x, this.margin, maxW);
    this.y = clamp(this.y, this.margin, safeH);
    this.targetX = clamp(this.targetX, this.margin, maxW);
    this.targetY = clamp(this.targetY, this.margin, safeH);
    this.coilCenterX = clamp(this.coilCenterX, this.margin, maxW);
    this.coilCenterY = clamp(this.coilCenterY, this.margin, safeH);

    const dx = this.x - prevX;
    const dy = this.y - prevY;
    if (dx !== 0 || dy !== 0) {
      for (const seg of this.segments) {
        seg.x += dx;
        seg.y += dy;
      }
    }
  }

  // Кликабельная зона — только голова (segments[0])
  isPointNear(px, py) {
    if (this.isEntering || this.isExiting || this.exitComplete) return false;
    const head = this.segments[0] || { x: this.x, y: this.y };
    return Math.hypot(px - head.x, py - head.y) <= Math.max(14, this.headHitRadius * 0.65);
  }

  toggleClicked(boundsWidth = 1280, boundsHeight = 720, context = {}) {
    if (this.isEntering || this.isExiting || this.exitComplete) return;
    this.targetStagBeacon = null;
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);

    const nearbyMoth = this.findNearestMoth(context.moths, 340);
    const sampled = nearbyMoth ? this.sampleMothColor(nearbyMoth) : null;
    const mothFallbackHues = [274, 228, 255];
    const nextHue = sampled
      ? sampled.hue
      : mothFallbackHues[Math.floor(Math.random() * mothFallbackHues.length)];

    this.carriedHue = this.carriedCharge > 0.05
      ? lerpHue(this.carriedHue, nextHue, 0.65)
      : nextHue;
    this.carriedCharge = clamp(this.carriedCharge + 0.34, 0.34, 1.0);
    this.lastColorSource = 'moth';
    this.timeWithoutColorSource = 0;

    if (this.state === 'coiling' || this.state === 'coiled') {
      this.enterUncoil(w, h, context);
      return;
    }

    const tangled = this.findTangledFirefly(context.fireflies);
    if (tangled) {
      this.targetFirefly = tangled;
      this.state = 'rescue_move';
      this.stateTimer = 8.0;
    } else if (this.carriedCharge >= 0.35) {
      const recipient = this.findCrystalRecipient(context.stickInsects, context.centipedes);
      if (recipient) {
        this.targetStickInsect = recipient.insect;
        this.targetCrystal = recipient.crystal;
        this.targetCrystalsQueue = Array.isArray(recipient.queue) ? recipient.queue : [recipient.crystal];
        this.targetX = recipient.x;
        this.targetY = recipient.y;
        this.state = 'carry_light';
        this.stateTimer = 9.0;
        return;
      }
      this.pickPatrolTarget(w, h);
      this.state = 'patrol';
      this.stateTimer = randomBetween(3.0, 5.2);
    } else {
      this.pickPatrolTarget(w, h);
      this.state = 'patrol';
      this.stateTimer = randomBetween(3.0, 5.2);
    }
  }

  collectWebZones(context = {}) {
    const zones = this._webZones;
    let count = 0;
    const gs = context.gentleSpider;
    if (gs && !gs.exitComplete && gs.cornerWeb && (gs.cornerWeb.progress ?? 0) > 0.15) {
      const cw = gs.cornerWeb;
      const activeReach = (cw.reach ?? 215) * (0.2 + 0.8 * clamp(cw.progress ?? 1, 0, 1));
      let slot = zones[count];
      if (!slot) {
        slot = { x: 0, y: 0, radius: 0 };
        zones[count] = slot;
      }
      slot.x = cw.x ?? 0;
      slot.y = cw.y ?? 0;
      slot.radius = activeReach;
      count += 1;
    }
    if (Array.isArray(context.createdWebs)) {
      for (let i = 0; i < context.createdWebs.length; i += 1) {
        const w = context.createdWebs[i];
        if (w && typeof w.x === 'number' && typeof w.y === 'number') {
          let slot = zones[count];
          if (!slot) {
            slot = { x: 0, y: 0, radius: 0 };
            zones[count] = slot;
          }
          slot.x = w.x;
          slot.y = w.y;
          slot.radius = w.radius ?? 90;
          count += 1;
        }
      }
    }
    zones.length = count;
    return zones;
  }

  findTangledFirefly(fireflies) {
    if (!Array.isArray(fireflies) || fireflies.length === 0) return null;
    let best = null;
    let bestDist = Infinity;
    for (const f of fireflies) {
      if (!f || f.isHidden || f.isConsumed || !f.isTangled) continue;
      if (typeof f.x !== 'number' || typeof f.y !== 'number') continue;
      const d = Math.hypot(f.x - this.x, f.y - this.y);
      if (d < bestDist) {
        bestDist = d;
        best = f;
      }
    }
    return best;
  }

  findNearestFirefly(fireflies, maxDist = 420) {
    if (!Array.isArray(fireflies) || fireflies.length === 0) return null;
    let best = null;
    let bestD = maxDist;
    for (const f of fireflies) {
      if (!f || f.isHidden || f.isConsumed || f.isEntering || f.isExiting) continue;
      if (typeof f.x !== 'number' || typeof f.y !== 'number') continue;
      const d = Math.hypot(f.x - this.x, f.y - this.y);
      if (d <= bestD) {
        bestD = d;
        best = f;
      }
    }
    return best;
  }

  findNearestMoth(moths, maxDist = 260) {
    if (!Array.isArray(moths) || moths.length === 0) return null;
    let best = null;
    let bestD = maxDist;
    for (const m of moths) {
      if (!m || m.isHidden || m.isEntering || m.isExiting || m.exitComplete) continue;
      if (m.state === 'cocooned' || m.state === 'eliminated') continue;
      if (typeof m.x !== 'number' || typeof m.y !== 'number') continue;
      const d = Math.hypot(m.x - this.x, m.y - this.y);
      if (d <= bestD) {
        bestD = d;
        best = m;
      }
    }
    return best;
  }

  findHiddenStagBeacon(stagBeetles, otherCentipedes = null) {
    if (!Array.isArray(stagBeetles) || stagBeetles.length === 0) return null;

    let best = null;
    let bestDist = Infinity;

    for (let i = 0; i < stagBeetles.length; i += 1) {
      const b = stagBeetles[i];
      if (
        !b ||
        b.exitComplete ||
        b.isEntering ||
        b.isExiting ||
        b.state !== 'edge_hide' ||
        (b.hideBlend ?? 0) < 0.35
      ) {
        continue;
      }
      // Не заряжаем повторно, пока свежий маяковый заряд ещё активен
      if (b.hornOverrideSource === 'beacon' && (b.hornOverrideTimer || 0) > 12) {
        continue;
      }
      // Проверяем, не летит ли к этому жуку уже другой Провідник
      let alreadyClaimed = false;
      if (Array.isArray(otherCentipedes)) {
        for (let j = 0; j < otherCentipedes.length; j += 1) {
          const other = otherCentipedes[j];
          if (other && other !== this && !other.exitComplete && other.targetStagBeacon === b) {
            alreadyClaimed = true;
            break;
          }
        }
      }
      if (alreadyClaimed) continue;

      const hornPos = typeof b.getHornWorldPos === 'function'
        ? b.getHornWorldPos()
        : { x: b.x, y: b.y - 36 };
      const d = Math.hypot(hornPos.x - this.x, hornPos.y - this.y);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }

    return best;
  }

  sampleMothColor(moth) {
    if (!moth) return null;
    const phase = typeof moth.colorPhase === 'number' ? moth.colorPhase : 0;
    const idx = Math.abs(Math.floor(Math.sin(phase) * MOTH_SAMPLE_PALETTE.length)) % MOTH_SAMPLE_PALETTE.length;
    return MOTH_SAMPLE_PALETTE[idx] || MOTH_SAMPLE_PALETTE[0];
  }

  // Подбираем 1..3 кристалла из друзы с балансом левой/правой стороны, учётом свежести свечения и занятости другими Провідниками
  findCrystalRecipientsCluster(stickInsects, maxCount = 3, otherCentipedes = []) {
    if (!Array.isArray(stickInsects) || stickInsects.length === 0) return null;

    const claimedCrystals = _claimedCrystals;
    claimedCrystals.clear();
    if (Array.isArray(otherCentipedes)) {
      for (const other of otherCentipedes) {
        if (!other || other === this || other.exitComplete) continue;
        if (other.targetCrystal) claimedCrystals.add(other.targetCrystal);
        if (Array.isArray(other.targetCrystalsQueue)) {
          for (const qc of other.targetCrystalsQueue) {
            if (qc) claimedCrystals.add(qc);
          }
        }
      }
    }

    let bestInsect = null;
    let bestScore = Infinity;

    for (const insect of stickInsects) {
      if (!insect || insect.exitComplete || !Array.isArray(insect.crystalCluster) || insect.crystalCluster.length === 0) continue;
      let extinguishedCount = 0;
      let glowSum = 0;
      for (const c of insect.crystalCluster) {
        if (!c) continue;
        const g = c.glow ?? 0.2;
        const h = c.absorbHoldTimer ?? 0;
        glowSum += g;
        if (g < 0.36 && h <= 0.8) extinguishedCount += 1;
      }
      const avgGlow = glowSum / Math.max(1, insect.crystalCluster.length);
      const dist = Math.hypot((insect.x ?? 0) - this.x, (insect.y ?? 0) - this.y);
      const score = avgGlow - extinguishedCount * 0.45 + dist * 0.00028 + randomBetween(-0.12, 0.12);
      if (score < bestScore) {
        bestScore = score;
        bestInsect = insect;
      }
    }

    if (!bestInsect) return null;

    const cluster = bestInsect.crystalCluster.filter(Boolean);
    if (cluster.length === 0) return null;

    const midIdx = (cluster.length - 1) * 0.5;
    const enriched = cluster.map((crystal, idx) => {
      const attachX = typeof crystal.attachX === 'number' ? crystal.attachX : (idx - midIdx);
      const sideSign = attachX < -0.5 ? -1 : attachX > 0.5 ? 1 : (idx < midIdx ? -1 : 1);
      const g = crystal.glow ?? 0.2;
      const h = crystal.absorbHoldTimer ?? 0;
      const isClaimed = claimedCrystals.has(crystal) ? 1 : 0;
      const isSameAsLast = this.sourceCrystalRef === crystal ? 1 : 0;
      // Чем меньше свечение и оставшийся таймер, тем выше приоритет; добавляем случайный разброс для живой хаотичности
      const stalenessScore =
        g * 1.15 +
        clamp(h / 14, 0, 1.4) * 1.35 +
        isClaimed * 1.4 +
        isSameAsLast * 0.9 +
        randomBetween(0, 0.75);

      return {
        crystal,
        idx,
        sideSign,
        glow: g,
        hold: h,
        stalenessScore
      };
    });

    const leftPool = enriched.filter((item) => item.sideSign < 0).sort((a, b) => a.stalenessScore - b.stalenessScore);
    const rightPool = enriched.filter((item) => item.sideSign >= 0).sort((a, b) => a.stalenessScore - b.stalenessScore);

    const sideAvg = (pool) => {
      if (pool.length === 0) return Infinity;
      let sum = 0;
      for (const item of pool) {
        sum += (item.glow ?? 0.2) + clamp((item.hold ?? 0) / 14, 0, 1.4);
      }
      return sum / pool.length;
    };

    const leftHeat = sideAvg(leftPool);
    const rightHeat = sideAvg(rightPool);

    // Выбираем менее подсвеченную сторону, а при равенстве чередуем с прошлой стороной (с небольшим шансом сюрприза)
    let primarySide = leftHeat < rightHeat - 0.12
      ? -1
      : rightHeat < leftHeat - 0.12
        ? 1
        : (this.lastCrystalSideSign ? -this.lastCrystalSideSign : (Math.random() < 0.5 ? -1 : 1));
    if (Math.random() < 0.18) {
      primarySide = -primarySide;
    }

    const firstPool = primarySide < 0 ? leftPool : rightPool;
    const secondPool = primarySide < 0 ? rightPool : leftPool;

    const dynamicMax = Math.random() < 0.28 ? 2 : maxCount;
    const pickCount = Math.min(dynamicMax, enriched.length);
    const chosen = [];

    // 1-й кристалл берём из топ-2 самых «потухших» на приоритетной стороне (чтобы голова летела именно туда)
    if (firstPool.length > 0) {
      const topN = Math.min(2, firstPool.length);
      chosen.push(firstPool[Math.floor(Math.random() * topN)].crystal);
    }

    // 2-й кристалл стараемся взять с противоположной стороны, чтобы подсвечивались обе стороны друзы
    if (chosen.length < pickCount && secondPool.length > 0) {
      const topN = Math.min(2, secondPool.length);
      const candidate = secondPool[Math.floor(Math.random() * topN)].crystal;
      if (!chosen.includes(candidate)) {
        chosen.push(candidate);
      }
    }

    // 3-й кристалл добираем из оставшихся самых тусклых по всей друзе
    const remaining = enriched
      .filter((item) => !chosen.includes(item.crystal))
      .sort((a, b) => a.stalenessScore - b.stalenessScore);

    for (const item of remaining) {
      if (chosen.length >= pickCount) break;
      chosen.push(item.crystal);
    }

    const firstCrystal = chosen[0];
    const firstMeta = enriched.find((item) => item.crystal === firstCrystal);
    if (firstMeta) {
      this.lastCrystalSideSign = firstMeta.sideSign;
    }

    const worldPos = this.getCrystalWorldApprox(bestInsect, firstCrystal);
    const hasExtinguished = chosen.some((c) => (c.glow ?? 0.2) < 0.36 && (c.absorbHoldTimer ?? 0) <= 0.8);

    return {
      insect: bestInsect,
      crystal: firstCrystal,
      queue: chosen,
      x: worldPos.x,
      y: worldPos.y,
      isExtinguished: hasExtinguished
    };
  }

  findCrystalRecipient(stickInsects, otherCentipedes = []) {
    return this.findCrystalRecipientsCluster(stickInsects, 3, otherCentipedes);
  }

  getCrystalWorldApprox(insect, crystal) {
    const rot = (insect.heading ?? 0) - Math.PI * 0.5;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const sc = insect.scale || 1;
    const lx = (crystal.attachX ?? 0) * sc;
    const ly = ((crystal.attachY ?? -25) - (crystal.length ?? 40) * 0.45) * sc;
    return {
      x: insect.x + lx * cosR - ly * sinR,
      y: insect.y + lx * sinR + ly * cosR
    };
  }

  pickPatrolTarget(boundsWidth, boundsHeight, preferCorner = false) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const maxW = Math.max(this.margin + 20, w - this.margin);
    const safeH = Math.max(this.margin + 10, heightSafe(h, this.margin) - 6);

    if (preferCorner) {
      this.targetX = clamp(this.homeCornerX + randomBetween(-25, 95), this.margin, maxW);
      this.targetY = clamp(this.homeCornerY + randomBetween(-75, 25), this.margin, safeH);
      return;
    }

    if (Math.random() < 0.34 * this.profile.cornerRestBias) {
      this.targetX = clamp(this.homeCornerX + randomBetween(0, 180), this.margin, maxW);
      this.targetY = clamp(this.homeCornerY - randomBetween(0, 160), this.margin, safeH);
      return;
    }

    this.targetX = randomBetween(this.margin, maxW);
    this.targetY = randomBetween(this.margin, safeH);
  }

  isNearCrystalCluster(stickInsects, minDist = 72) {
    if (!Array.isArray(stickInsects) || stickInsects.length === 0) return false;
    for (const insect of stickInsects) {
      if (!insect || insect.exitComplete || insect.isExiting) continue;
      if (typeof insect.x === 'number' && typeof insect.y === 'number') {
        if (Math.hypot(insect.x - this.x, insect.y - this.y) < minDist) {
          return true;
        }
      }
      if (Array.isArray(insect.crystalCluster)) {
        for (const c of insect.crystalCluster) {
          if (!c) continue;
          const pos = this.getCrystalWorldApprox(insect, c);
          if (Math.hypot(pos.x - this.x, pos.y - this.y) < minDist) {
            return true;
          }
        }
      }
    }
    return false;
  }

  enterCoil(context = {}) {
    if (this.isNearCrystalCluster(context.stickInsects, 72)) {
      this.state = 'patrol';
      this.stateTimer = randomBetween(2.8, 4.8);
      this.pickPatrolTarget(context.boundsWidth || 1280, context.boundsHeight || 720, false);
      return;
    }
    this.state = 'coiling';
    this.stateTimer = randomBetween(4.0, 7.5);
    this.coilCenterX = this.x;
    this.coilCenterY = this.y;
    this.coilBaseAngle = this.heading;
    this.coilDir = Math.random() < 0.5 ? 1 : -1;
  }

  enterUncoil(boundsWidth, boundsHeight, context = {}) {
    this.state = 'uncoiling';
    this.stateTimer = 0.85;
    this.postCoilBoostTimer = 2.4;
    this.heading = normalizeAngle(this.coilBaseAngle + this.coilDir * 0.75);

    const tangled = this.findTangledFirefly(context.fireflies);
    if (tangled) {
      this.targetFirefly = tangled;
      this.targetX = tangled.x;
      this.targetY = tangled.y;
    } else {
      this.pickPatrolTarget(boundsWidth, boundsHeight);
    }
  }

  chooseNextState(boundsWidth, boundsHeight, context = {}) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const p = this.profile;

    const tangled = this.findTangledFirefly(context.fireflies);
    if (tangled && !tangled.isExiting && !tangled.exitComplete && Math.random() < clamp(0.75 * p.rescueBias, 0.45, 0.96)) {
      this.targetFirefly = tangled;
      this.state = 'rescue_move';
      this.stateTimer = 7.5;
      return;
    }

    const recipient = this.transferCooldown <= 0 ? this.findCrystalRecipient(context.stickInsects, context.centipedes) : null;
    const needsLightForCrystal = Boolean(recipient && recipient.isExtinguished && this.carriedCharge < 0.48);

    if (needsLightForCrystal || this.mothSampleCooldown <= 0 || this.carriedCharge < 0.45) {
      const mTarget = this.findNearestMoth(context.moths, 460);
      if (mTarget) {
        const sampled = this.sampleMothColor(mTarget);
        if (sampled && this.mothSampleCooldown <= 0) {
          this.carriedHue = sampled.hue;
          this.carriedCharge = clamp(Math.max(this.carriedCharge, 0.75), 0.65, 1.0);
          this.lastColorSource = 'moth';
          this.timeWithoutColorSource = 0;
          this.mothSampleCooldown = 2.0;
        }
        const distMoth = Math.hypot(mTarget.x - this.x, mTarget.y - this.y);
        if (distMoth > 48 && this.carriedCharge < 0.85) {
          this.targetX = mTarget.x;
          this.targetY = mTarget.y;
          this.state = 'patrol';
          this.stateTimer = 4.2;
          return;
        }
      }
    }

    if ((needsLightForCrystal || this.timeWithoutColorSource >= 3.0 || this.carriedCharge < 0.45) && this.socialVisitCooldown <= 0) {
      const ff = this.findNearestFirefly(context.fireflies, 680);
      if (ff && (needsLightForCrystal || Math.random() < clamp(0.82 * p.socialVisitBias, 0.45, 0.95))) {
        this.targetFirefly = ff;
        this.socialVisitCooldown = randomBetween(4, 9);
        this.state = 'social_firefly';
        this.stateTimer = 7.0;
        return;
      }
    }

    const nearCrystal = this.isNearCrystalCluster(context.stickInsects, 72);

    if (!nearCrystal && needsLightForCrystal && Math.random() < 0.65) {
      this.enterCoil(context);
      return;
    }

    // «Підживлення маяка»: если есть Ліквідатор в маскировке и заряд у Провідника — подзаряжаем его рога
    if (this.beaconChargeCooldown <= 0 && this.carriedCharge >= 0.25) {
      const beaconStag = this.findHiddenStagBeacon(context.stagBeetles, context.centipedes);
      if (beaconStag) {
        const beaconChance = recipient
          ? clamp(0.55 * p.transferBias, 0.35, 0.80)
          : clamp(0.88 * p.transferBias, 0.55, 0.95);
        if (Math.random() < beaconChance) {
          this.targetStagBeacon = beaconStag;
          this.state = 'carry_to_beacon';
          this.stateTimer = 11.0;
          return;
        }
      }
    }

    if (recipient && this.carriedCharge >= 0.22 && Math.random() < clamp(0.88 * p.transferBias, 0.5, 0.98)) {
      this.targetStickInsect = recipient.insect;
      this.targetCrystal = recipient.crystal;
      this.targetCrystalsQueue = Array.isArray(recipient.queue) ? recipient.queue : [recipient.crystal];
      this.targetX = recipient.x;
      this.targetY = recipient.y;
      this.state = 'carry_light';
      this.stateTimer = 8.5;
      return;
    }

    const idle = this.idleBlend || 0;
    const wPatrol = 1.15 * (1 - idle * 0.45);
    const wRestCorner = 0.42 * p.cornerRestBias * (1 + idle * 1.1);
    const wCoil = nearCrystal ? 0 : 0.35 * p.coilBias * (1 + idle * 1.35);
    const total = wPatrol + wRestCorner + wCoil;
    let roll = Math.random() * total;

    if (roll < wPatrol) {
      this.state = 'patrol';
      this.stateTimer = randomBetween(3.0, 5.8);
      this.pickPatrolTarget(w, h, false);
    } else if (roll < wPatrol + wRestCorner) {
      this.state = 'rest_corner';
      this.stateTimer = randomBetween(3.2, 6.2);
      this.pickPatrolTarget(w, h, true);
    } else {
      this.enterCoil(context);
    }
  }

  moveHeadToward(destX, destY, speed, dt, boundsWidth, boundsHeight, turnSpeed = 4.2, allowEdge = false, avoidWebs = true) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const bottomSafeY = Math.max(this.margin + 10, heightSafe(h, this.margin) - 6);
    const minX = allowEdge ? -120 : this.margin;
    const minY = allowEdge ? -120 : this.margin;
    const maxX = allowEdge ? w + 120 : Math.max(this.margin + 20, w - this.margin);
    const maxY = allowEdge ? h + 120 : bottomSafeY;

    let steerX = destX - this.x;
    let steerY = destY - this.y;
    const dist = Math.hypot(steerX, steerY);

    if (!allowEdge && avoidWebs && this._webZones.length > 0 && dist > 2) {
      const dirX = steerX / dist;
      const dirY = steerY / dist;
      for (const z of this._webZones) {
        const dxZ = this.x - z.x;
        const dyZ = this.y - z.y;
        const dZ = Math.hypot(dxZ, dyZ) || 1;
        const safeR = z.radius + 36;
        if (dZ < safeR) {
          const nx = dxZ / dZ;
          const ny = dyZ / dZ;
          if (this.avoidWebDir === 0) {
            this.avoidWebDir = (nx * dirY - ny * dirX) >= 0 ? 1 : -1;
          }
          const tx = -ny * this.avoidWebDir;
          const ty = nx * this.avoidWebDir;
          const str = clamp((safeR - dZ) / 36, 0, 1.3);
          steerX = dirX + (tx * 1.1 + nx * 0.8) * str;
          steerY = dirY + (ty * 1.1 + ny * 0.8) * str;
          break;
        }
      }
    } else {
      this.avoidWebDir = 0;
    }

    const prevHeading = this.heading;
    const moveLen = Math.hypot(steerX, steerY);
    if (moveLen > 0.001 && dist > 1.5) {
      const desired = Math.atan2(steerY, steerX);
      const diff = normalizeAngle(desired - this.heading);
      this.heading = normalizeAngle(this.heading + diff * Math.min(1, turnSpeed * dt));

      const boostMul = this.postCoilBoostTimer > 0 ? 1.48 : 1.0;
      const step = Math.min(dist, speed * boostMul * this.profile.speedMul * dt);
      this.x = clamp(this.x + Math.cos(this.heading) * step, minX, maxX);
      this.y = clamp(this.y + Math.sin(this.heading) * step, minY, maxY);
    }

    const deltaAng = Math.abs(normalizeAngle(this.heading - prevHeading));
    this.turnRateActual = dt > 0 ? deltaAng / dt : 0;
    return dist;
  }

  // Обновление 10 сегментов и плавников-крыльев (взмахи в движении, складывание при скручивании в спираль)
  updateSpineAndLegs(dt, speedMag) {
    const isCoilingOrCoiled = this.state === 'coiling' || this.state === 'coiled';
    const targetCoil = isCoilingOrCoiled ? 1.0 : 0.0;
    const coilRate = this.state === 'coiling' ? 1.6 : this.state === 'uncoiling' ? 3.2 : 2.2;
    this.coilBlend = lerp(this.coilBlend, targetCoil, Math.min(1, dt * coilRate));

    const waveFreq = this.postCoilBoostTimer > 0 ? 8.4 : this.state === 'freeing' || this.state === 'transfer_light' || this.state === 'charge_beacon' ? 6.8 : 4.8;
    this.wavePhase += dt * waveFreq;
    this.legWavePhase += dt * (speedMag > 2 ? 7.2 : 3.2);

    // Плавные взмахи плавников-крыльев и их складывание по мере скручивания (coilBlend -> 1)
    for (const fin of this.wingFins || []) {
      fin.foldAmount = lerp(fin.foldAmount, this.coilBlend, Math.min(1, dt * 6.5));
      const flapAmp = (0.36 + Math.min(0.24, speedMag * 0.004)) * (1 - fin.foldAmount * 0.88);
      fin.flapAngle = Math.sin(this.legWavePhase - fin.phaseOffset) * flapAmp;
    }

    const head = this.segments[0];
    if (isCoilingOrCoiled) {
      const headSpiralAngle = this.coilBaseAngle + this.coilDir * 0.65;
      const headSpiralRadius = 4.2;
      const targetHeadX = this.coilCenterX + Math.cos(headSpiralAngle) * headSpiralRadius;
      const targetHeadY = this.coilCenterY + Math.sin(headSpiralAngle) * headSpiralRadius;
      const tangentHeading = normalizeAngle(headSpiralAngle + this.coilDir * (Math.PI * 0.5));
      this.x = lerp(this.x, targetHeadX, Math.min(1, dt * 3.0));
      this.y = lerp(this.y, targetHeadY, Math.min(1, dt * 3.0));
      this.heading = normalizeAngle(this.heading + normalizeAngle(tangentHeading - this.heading) * Math.min(1, dt * 4.0));
    }

    head.x = this.x;
    head.y = this.y;
    head.angle = this.heading;
    head.localCharge = lerp(head.localCharge, this.carriedCharge, Math.min(1, dt * 3.5));
    head.localHue = lerpHue(head.localHue, this.carriedHue, Math.min(1, dt * 4.5));

    for (let i = 1; i < this.segmentCount; i += 1) {
      const prev = this.segments[i - 1];
      const seg = this.segments[i];

      const waveBend = Math.sin(this.wavePhase - i * 0.55) * (0.11 + Math.min(0.09, speedMag * 0.001));
      const spineAngle = normalizeAngle(prev.angle + waveBend + seg.spineBend * 0.16);
      const waveX = prev.x - Math.cos(spineAngle) * this.segmentSpacing;
      const waveY = prev.y - Math.sin(spineAngle) * this.segmentSpacing;

      const spiralAngle = this.coilBaseAngle + this.coilDir * (0.65 + i * 0.68);
      const spiralRadius = 4.2 + i * 1.15;
      const coilX = this.coilCenterX + Math.cos(spiralAngle) * spiralRadius;
      const coilY = this.coilCenterY + Math.sin(spiralAngle) * spiralRadius;

      const blend = clamp(this.coilBlend, 0, 1);
      const desiredX = lerp(waveX, coilX, blend);
      const desiredY = lerp(waveY, coilY, blend);

      seg.x = lerp(seg.x, desiredX, Math.min(1, dt * 13));
      seg.y = lerp(seg.y, desiredY, Math.min(1, dt * 13));

      const dx = prev.x - seg.x;
      const dy = prev.y - seg.y;
      if (Math.hypot(dx, dy) > 0.001) {
        seg.angle = Math.atan2(dy, dx);
      }

      const segWaveFactor = clamp(1 - (i / this.segmentCount) * 0.22 + 0.14 * Math.sin(this.wavePhase * 0.8 - i * 0.65), 0, 1);
      const targetSegHue = this._clStrength > 0.4
        ? this.carriedHue
        : (this.carriedHue + seg.hueShift + Math.sin(this.wavePhase * 0.35 - i * 0.45) * 14 + 360) % 360;
      seg.localCharge = lerp(seg.localCharge, this.carriedCharge * segWaveFactor, Math.min(1, dt * 3.4));
      seg.localHue = lerpHue(seg.localHue, targetSegHue, Math.min(1, dt * 4.5));
    }
  }

  updateColorAndSparks(dt, context = {}) {
    if (this.mothSampleCooldown > 0) {
      this.mothSampleCooldown = Math.max(0, this.mothSampleCooldown - dt);
    }
    if (this.transferCooldown > 0) {
      this.transferCooldown = Math.max(0, this.transferCooldown - dt);
    }
    if (this.beaconChargeCooldown > 0) {
      this.beaconChargeCooldown = Math.max(0, this.beaconChargeCooldown - dt);
    }

    const cl = context.colorLock;
    const isColorLocked = Boolean(
      cl &&
      (cl.phase === 'sweeping' || cl.phase === 'locked') &&
      cl.paintedSet &&
      cl.paintedSet.has(this)
    );
    if (isColorLocked) {
      this.carriedHue = cl.hue;
      this.carriedCharge = clamp(Math.max(this.carriedCharge, 0.82), 0.78, 1.0);
      this.lastColorSource = 'color_lock';
      this.timeWithoutColorSource = 0;
      this._clSat = cl.sat;
      this._clLit = cl.lit;
      this._clStrength = lerp(this._clStrength || 0, 1, Math.min(1, dt * 5.0));
    } else if (cl && cl.phase === 'releasing' && cl.paintedSet && cl.paintedSet.has(this)) {
      this._clStrength = Math.min(this._clStrength || 0, clamp(cl.strength || 0, 0, 1));
    } else {
      this._clStrength = lerp(this._clStrength || 0, 0, Math.min(1, dt * 2.0));
    }

    if (this.scanCooldown > 0) {
      this.scanCooldown = Math.max(0, this.scanCooldown - dt);
    } else if (!this.mantisConduct && !isColorLocked) {
      this.scanCooldown = 0.35;
      const nearMoth = this.findNearestMoth(context.moths, 180);
      if (nearMoth && this.mothSampleCooldown <= 0) {
        const sampled = this.sampleMothColor(nearMoth);
        if (sampled) {
          this.carriedHue = sampled.hue;
          this.carriedCharge = clamp(Math.max(this.carriedCharge, 0.72), 0.65, 1.0);
          this.lastColorSource = 'moth';
          this.timeWithoutColorSource = 0;
          this.mothSampleCooldown = 2.2;
        }
      }

      const hasFireflyNearby = Boolean(this.findNearestFirefly(context.fireflies, 260));
      if (hasFireflyNearby || nearMoth) {
        this.timeWithoutColorSource = 0;
      } else {
        this.timeWithoutColorSource += 0.35;
      }
    }

    if (this.postCoilBoostTimer > 0) {
      this.postCoilBoostTimer = Math.max(0, this.postCoilBoostTimer - dt);
    }
    if (this.socialVisitCooldown > 0) {
      this.socialVisitCooldown = Math.max(0, this.socialVisitCooldown - dt);
    }

    if ((this.state === 'coiling' || this.state === 'coiled') && this.timeWithoutColorSource > 1.5 && !isColorLocked) {
      // Во время отдыха в спирали накапливаем заряд (хватит до 3 кристаллов друзы) и перебираем разнообразные оттенки
      this.carriedCharge = clamp(this.carriedCharge + dt * 0.08, 0, 1.0);
      const slotIdx = Math.abs(Math.floor(this.wavePhase * 0.28)) % REST_PALETTE.length;
      const targetRestHue = REST_PALETTE[slotIdx];
      this.carriedHue = lerpHue(this.carriedHue, targetRestHue, Math.min(1, dt * 0.85));
      this.lastColorSource = 'coil_rest';
    } else if (
      !this.mantisConduct &&
      !isColorLocked &&
      this.carriedCharge > 0 &&
      this.state !== 'carry_light' &&
      this.state !== 'transfer_light' &&
      this.state !== 'carry_to_beacon' &&
      this.state !== 'charge_beacon'
    ) {
      this.carriedCharge = Math.max(0, this.carriedCharge - dt * 0.012);
    }

    if (this.state === 'transfer_light' || this.state === 'charge_beacon') {
      this.rollSpawnTimer -= dt;
      if (this.rollSpawnTimer <= 0 && this.rollBeads.length < 12) {
        this.rollSpawnTimer = 0.16;
        this.rollBeads.push({
          t: 0,
          side: Math.random() < 0.5 ? -1 : 1,
          speed: randomBetween(1.8, 2.5),
          hue: this.carriedHue,
          size: randomBetween(2.2, 3.0)
        });
      }
    }

    for (let i = this.rollBeads.length - 1; i >= 0; i -= 1) {
      const bead = this.rollBeads[i];
      bead.t += bead.speed * dt;
      if (bead.t >= 1) {
        this.rollBeads.splice(i, 1);
      }
    }
  }

  applyLightToCrystal(insect, crystal) {
    if (!insect) return;

    const queue = Array.isArray(this.targetCrystalsQueue) && this.targetCrystalsQueue.length > 0
      ? this.targetCrystalsQueue.slice(0, 3)
      : (crystal ? [crystal] : []);

    if (queue.length === 0) return;

    const transferAmount = clamp(this.carriedCharge > 0 ? this.carriedCharge : 0.7, 0.45, 1.0);
    const baseHue = ((this.carriedHue % 360) + 360) % 360;

    queue.forEach((crys, idx) => {
      if (!crys) return;
      // Разводим оттенки между кристаллами друзы с живым разбросом, чтобы каждая вспышка была уникальной
      const spreadStep = randomBetween(24, 46);
      const jitterDeg = randomBetween(-14, 14);
      const spreadDeg = (idx - (queue.length - 1) * 0.5) * spreadStep + jitterDeg;
      const nextHue = ((baseHue + spreadDeg) % 360 + 360) % 360;

      let sat = clamp(Math.round(randomBetween(74, 88)), 68, 92);
      let lit = clamp(Math.round(randomBetween(52, 62)), 48, 66);
      let targetGlow = clamp(Math.max(crys.targetGlow ?? 0.35, randomBetween(0.62, 0.74) + transferAmount * 0.22), 0.62, 0.95);

      if (this.lastColorSource === 'moth') {
        if (Math.abs(nextHue - 274) < 15) {
          sat = 62;
          lit = 26;
          targetGlow = 0.54;
        } else if (Math.abs(nextHue - 228) < 15) {
          sat = 68;
          lit = 24;
          targetGlow = 0.54;
        }
      }

      crys.absorbedHue = nextHue;
      crys.absorbedSat = sat;
      crys.absorbedLit = lit;
      crys.absorbBlend = clamp(Math.max(crys.absorbBlend ?? 0, 0.75 + transferAmount * 0.25), 0.75, 1.0);
      crys.absorbHoldTimer = Math.max(crys.absorbHoldTimer ?? 0, randomBetween(11.0, 16.0));
      crys.targetGlow = targetGlow;
      crys.glow = clamp(Math.max(crys.glow ?? 0.3, crys.targetGlow * 0.9), 0.42, 0.94);
      crys.colorSource = 'encounter';
      crys.ambientMode = 'none';
      crys.hueDriftSpeed = 0;
    });

    this.sourceCrystalRef = queue[0] || null;
    this.targetCrystalsQueue = [];
    this.carriedCharge = clamp(this.carriedCharge - 0.45, 0, 1);
    if (this.carriedCharge <= 0.12) {
      this.carriedCharge = 0;
      this.lastColorSource = 'none';
    }
    this.transferCooldown = randomBetween(2.8, 4.5);
  }

  updateMantisConduct(dt, w, h) {
    const mc = this.mantisConduct;
    if (!mc) return false;
    this.targetFirefly = null;
    this.targetStickInsect = null;
    this.targetCrystal = null;
    this.targetCrystalsQueue.length = 0;
    this.targetStagBeacon = null;

    if (typeof mc.timeout === 'number') {
      mc.timeout -= dt;
      if (mc.timeout <= 0) {
        this.mantisConduct = null;
        this.state = 'patrol';
        this.stateTimer = randomBetween(2.8, 4.8);
        this.pickPatrolTarget(w, h, false);
        return false;
      }
    }

    if (mc.phase === 'gather') {
      const mantis = mc.mantis;
      const mantisActive = Boolean(
        mantis &&
        !mantis.exitComplete &&
        !mantis.isExiting &&
        (mantis.state === 'conduct_centipedes_gather' || mantis.state === 'conduct_centipedes_dispatch')
      );
      if (!mantisActive) {
        this.mantisConduct = null;
        this.state = 'patrol';
        this.stateTimer = randomBetween(2.8, 4.8);
        this.pickPatrolTarget(w, h, false);
        return false;
      }

      if (this.state === 'coiling' || this.state === 'coiled') {
        this.state = 'patrol';
      }

      mc.orbitPhase = (mc.orbitPhase || 0) + dt * (mc.orbitSpeed || 2.1);
      const p = mc.orbitPhase;
      const dir = mc.orbitDir || 1;
      const baseR = mc.orbitRadius || 78;
      const tilt = mc.tiltAngle || 0;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);

      let lx = 0;
      let ly = 0;
      if (mc.pattern === 'figure8') {
        lx = Math.cos(p * dir) * (baseR * 1.18);
        ly = Math.sin(p * dir * 2) * (baseR * 0.56);
      } else if (mc.pattern === 'curl') {
        lx = Math.cos(p * dir) * baseR + Math.cos(p * dir * 3) * 18;
        ly = Math.sin(p * dir) * baseR + Math.sin(p * dir * 3) * 18;
      } else {
        // 'spiral' — дышащая спираль вокруг Регента
        const breathR = baseR * (0.72 + 0.34 * Math.sin(p * 0.65));
        lx = Math.cos(p * dir) * breathR;
        ly = Math.sin(p * dir) * breathR;
      }

      const goalX = clamp(mantis.x + lx * cosT - ly * sinT, this.margin, w - this.margin);
      const goalY = clamp(mantis.y + lx * sinT + ly * cosT, this.margin, heightSafe(h, this.margin) - 6);

      const distToCenter = Math.hypot(mantis.x - this.x, mantis.y - this.y);
      const moveSpeed = distToCenter > baseR * 1.6 ? 104 : 84 + Math.sin(p * 1.5) * 12;
      this.moveHeadToward(goalX, goalY, moveSpeed, dt, w, h, 5.8, false, false);

      if (typeof mc.sessionHue === 'number') {
        this.carriedHue = lerpHue(this.carriedHue, mc.sessionHue, Math.min(1, dt * 1.35));
      }
      this.carriedCharge = clamp(this.carriedCharge + dt * 0.14, 0, 1.0);
      this.lastColorSource = 'mantis_conduct';
      this.timeWithoutColorSource = 0;
      return true;
    }

    if (mc.phase === 'dispatch_crystal') {
      const queue = Array.isArray(mc.targetSticksQueue) ? mc.targetSticksQueue : [];
      while (queue.length > 0) {
        const st = queue[0];
        if (!st || st.exitComplete || st.isExiting) {
          queue.shift();
          mc.transferring = false;
          mc.travelTimer = 14.0;
        } else {
          break;
        }
      }

      if (queue.length === 0) {
        this.mantisConduct = null;
        this.targetStickInsect = null;
        this.targetCrystal = null;
        this.carriedCharge = clamp(this.carriedCharge - 0.35, 0.25, 1.0);
        this.transferCooldown = randomBetween(4.0, 6.5);
        this.state = 'patrol';
        this.stateTimer = randomBetween(3.0, 5.2);
        this.pickPatrolTarget(w, h, false);
        return false;
      }

      const st = queue[0];
      if (typeof mc.sessionHue === 'number') {
        this.carriedHue = mc.sessionHue;
      }
      this.carriedCharge = Math.max(this.carriedCharge, 0.96);
      this.timeWithoutColorSource = 0;

      const cluster = Array.isArray(st.crystalCluster) ? st.crystalCluster : [];
      const midCrystal = cluster.length > 0 ? cluster[Math.floor(cluster.length * 0.5)] : null;
      const pos = midCrystal ? this.getCrystalWorldApprox(st, midCrystal) : { x: st.x, y: st.y };

      if (mc.transferring) {
        this.state = 'transfer_light';
        this.heading = normalizeAngle(Math.atan2(pos.y - this.y, pos.x - this.x));
        mc.transferTimer -= dt;
        if (mc.transferTimer <= 0) {
          if (typeof st.applyConductedClusterTone === 'function') {
            st.applyConductedClusterTone(mc.sessionHue);
          }
          queue.shift();
          mc.transferring = false;
          mc.travelTimer = 14.0;
          if (queue.length === 0) {
            this.mantisConduct = null;
            this.targetStickInsect = null;
            this.targetCrystal = null;
            this.carriedCharge = clamp(this.carriedCharge - 0.35, 0.25, 1.0);
            this.transferCooldown = randomBetween(4.0, 6.5);
            this.state = 'patrol';
            this.stateTimer = randomBetween(3.0, 5.2);
            this.pickPatrolTarget(w, h, false);
          }
        }
      } else {
        this.state = 'carry_light';
        mc.travelTimer = (mc.travelTimer ?? 14.0) - dt;
        const dist = this.moveHeadToward(pos.x, pos.y, 92, dt, w, h, 5.8, false, true);
        if (dist <= 38) {
          mc.transferring = true;
          mc.transferTimer = 1.05;
        } else if (mc.travelTimer <= 0) {
          queue.shift();
          mc.travelTimer = 14.0;
        }
      }
      return true;
    }

    this.mantisConduct = null;
    return false;
  }

  update(dt, _cursorX, _cursorY, boundsWidth = 1280, boundsHeight = 720, context = {}) {
    if (this.exitComplete) return;
    if (this.wavePhase > TWO_PI * 100) this.wavePhase %= TWO_PI;
    if (this.feelerPhase > TWO_PI * 100) this.feelerPhase %= TWO_PI;
    if (this.legWavePhase > TWO_PI * 100) this.legWavePhase %= TWO_PI;

    const w = Math.max(240, boundsWidth || context.boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || context.boundsHeight || 720);
    this.idleBlend = context.idleBlend || 0;
    this.collectWebZones(context);

    const oldX = this.x;
    const oldY = this.y;
    this.feelerPhase += dt * (this.state === 'freeing' || this.state === 'transfer_light' || this.state === 'charge_beacon' ? 9.5 : 3.2);

    if (this.isEntering) {
      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.5) {
        const desired = Math.atan2(dy, dx);
        const diff = normalizeAngle(desired - this.heading);
        this.heading = normalizeAngle(this.heading + diff * Math.min(1, 2.8 * dt));
      }
      const enterSpeed = 62;
      const step = Math.min(Math.max(0, dist), enterSpeed * dt);
      this.x += Math.cos(this.heading) * step;
      this.y += Math.sin(this.heading) * step;
      this.turnRateActual = 0;

      const enterProg = clamp((this.x + 76) / 104, 0, 1);
      this.enterAlpha = Math.max(this.enterAlpha ?? 0, enterProg * enterProg * (3 - 2 * enterProg));

      if (this.x >= this.margin + 18 || dist <= 16) {
        this.isEntering = false;
        this.enterAlpha = 1.0;
        this.state = 'patrol';
        this.stateTimer = randomBetween(3.5, 6.0);
        this.pickPatrolTarget(w, h, false);
      }
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateSpineAndLegs(dt, speedMag);
      this.updateColorAndSparks(dt, context);
      return;
    }

    if (this.isExiting) {
      const tx = this.exitTargetX ?? -84;
      const ty = this.exitTargetY ?? this.y;
      const dx = tx - this.x;
      const dy = ty - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.5) {
        const desired = Math.atan2(dy, dx);
        const diff = normalizeAngle(desired - this.heading);
        this.heading = normalizeAngle(this.heading + diff * Math.min(1, 3.2 * dt));
      }
      const exitSpeed = 68;
      this.x += Math.cos(this.heading) * exitSpeed * dt;
      this.y += Math.sin(this.heading) * exitSpeed * dt;
      this.turnRateActual = 0;

      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateSpineAndLegs(dt, speedMag);

      const tail = this.segments[this.segmentCount - 1] || { x: this.x };
      const rearX = Math.min(this.x, tail.x);
      if (rearX < -4) {
        const rawOut = clamp((rearX + 44) / 40, 0, 1);
        const nextOut = rawOut * rawOut * (3 - 2 * rawOut);
        this.exitAlpha = Math.min(this.exitAlpha ?? 1, nextOut);
      }

      if (this.x < -42 && tail.x < -56) {
        this.exitAlpha = 0;
        this.isExiting = false;
        this.exitComplete = true;
      }
      this.updateColorAndSparks(dt, context);
      return;
    }

    if (this.mantisConduct && this.updateMantisConduct(dt, w, h)) {
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateSpineAndLegs(dt, speedMag);
      this.updateColorAndSparks(dt, context);
      return;
    }

    const isCalmPose = this.state === 'coiled' || this.state === 'rest_corner';
    const calmTimeScale = isCalmPose && this.idleBlend > 0.2 ? (1 - this.idleBlend * 0.48) : 1.0;
    this.stateTimer -= dt * calmTimeScale;

    if (context.wakeCascadeId && context.wakeCascadeId > this.lastWakeCascadeId) {
      this.lastWakeCascadeId = context.wakeCascadeId;
      if (isCalmPose) {
        this.wakeDelay = randomBetween(0.18, 0.95);
      }
    }
    if (this.wakeDelay > 0) {
      this.wakeDelay -= dt;
      if (this.wakeDelay <= 0 && isCalmPose) {
        this.stateTimer = Math.min(this.stateTimer, 0.12);
      }
    }

    // Магия ведения Німфи (шлейф за стрекозой)
    if (
      this.dragonflyLead &&
      this.dragonflyLead.leader &&
      this.dragonflyLead.slot &&
      this.state !== 'rescue_move' &&
      this.state !== 'freeing' &&
      this.state !== 'transfer_light'
    ) {
      const dl = this.dragonflyLead;
      if (dl.leader.exitComplete || dl.leader.isExiting || dl.leader.state !== 'lead_flock') {
        this.dragonflyLead = null;
      } else {
        if (this.state === 'coiled' || this.state === 'coiling') {
          this.state = 'uncoiling';
          this.stateTimer = 0.55;
        }
        const dist = Math.hypot(dl.slot.targetX - this.x, dl.slot.targetY - this.y);
        if (dist > 10) {
          const moveSpd = lerp(36, 58, clamp(dist / 120, 0, 1));
          this.moveHeadToward(dl.slot.targetX, dl.slot.targetY, moveSpd, dt, w, h, 4.6, false, false);
        }
        this.wavePhase += dt * 3.0;
        const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
        this.updateSpineAndLegs(dt, speedMag);
        this.updateColorAndSparks(dt, context);
        return;
      }
    }

    // Мирная/стайная сцена: почта у паутины, клубок снов, дуэт, караван или 2D-формация («Куб-клетка»)
    const cozy = context.cozyScene;
    let formSlot = null;
    if (cozy && cozy.formationCount > 0 && Array.isArray(cozy.formationSlots)) {
      for (let i = 0; i < cozy.formationCount; i += 1) {
        const fs = cozy.formationSlots[i];
        if (fs && fs.role === 'centipede' && fs.ref === this) {
          formSlot = fs;
          break;
        }
      }
    }
    if (
      cozy &&
      (cozy.centipede === this || formSlot) &&
      this.state !== 'rescue_move' &&
      this.state !== 'freeing' &&
      this.state !== 'transfer_light'
    ) {
      if (formSlot) {
        if (this.state === 'coiled' || this.state === 'coiling') {
          this.state = 'uncoiling';
          this.stateTimer = 0.6;
        }
        const dist = Math.hypot(formSlot.targetX - this.x, formSlot.targetY - this.y);
        if (dist > 10) {
          const moveSpd = lerp(34, 56, clamp(dist / 120, 0, 1));
          this.moveHeadToward(formSlot.targetX, formSlot.targetY, moveSpd, dt, w, h, 4.6, false, false);
        }
        this.wavePhase += dt * 3.0;
        const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
        this.updateSpineAndLegs(dt, speedMag);
        this.updateColorAndSparks(dt, context);
        return;
      }
      if (cozy.centipedeMode === 'coil') {
        const dist = Math.hypot(cozy.centipedeTargetX - this.x, cozy.centipedeTargetY - this.y);
        if (this.state !== 'coiled' && this.state !== 'coiling') {
          if (dist > 18) {
            const moveSpd = lerp(34, 52, clamp(dist / 110, 0, 1));
            this.moveHeadToward(cozy.centipedeTargetX, cozy.centipedeTargetY, moveSpd, dt, w, h, 4.2, false, false);
          } else {
            // Используем штатный enterCoil(), чтобы coilCenterX/Y обновились на текущую точку без телепорта
            this.enterCoil(context);
            this.stateTimer = Math.max(2.0, cozy.duration - cozy.elapsed);
          }
          const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
          this.updateSpineAndLegs(dt, speedMag);
          this.updateColorAndSparks(dt, context);
          return;
        }
        this.wavePhase += dt * 1.4;
        this.stateTimer = Math.max(this.stateTimer, 1.2);
        const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
        this.updateSpineAndLegs(dt, speedMag);
        this.updateColorAndSparks(dt, context);
        return;
      } else {
        if (this.state === 'coiled' || this.state === 'coiling') {
          this.state = 'uncoiling';
          this.stateTimer = 0.6;
        }
        const baseSpd = cozy.centipedeMode === 'caravan' ? 36 : 48;
        const dist = Math.hypot(cozy.centipedeTargetX - this.x, cozy.centipedeTargetY - this.y);
        if (dist > 14) {
          const moveSpd = lerp(26, baseSpd, clamp(dist / 95, 0, 1));
          this.moveHeadToward(cozy.centipedeTargetX, cozy.centipedeTargetY, moveSpd, dt, w, h, 4.2, false, false);
        } else if (cozy.centipedeMode === 'duet') {
          this.wavePhase += dt * 3.0;
          const ang = Math.atan2(cozy.focusY - this.y, cozy.focusX - this.x);
          this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 4.0));
        }
        const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
        this.updateSpineAndLegs(dt, speedMag);
        this.updateColorAndSparks(dt, context);
        return;
      }
    }

    if (this.state !== 'freeing' && this.state !== 'transfer_light' && this.state !== 'charge_beacon' && this.state !== 'rescue_move') {
      const urgentTangled = this.findTangledFirefly(context.fireflies);
      if (urgentTangled && Math.random() < dt * 1.6 * this.profile.rescueBias) {
        this.targetStagBeacon = null;
        this.targetFirefly = urgentTangled;
        this.state = 'rescue_move';
        this.stateTimer = 9.0;
      }
    }

    if (this.state === 'rescue_move') {
      const ff = this.targetFirefly;
      if (!ff || ff.isHidden || ff.isConsumed || !ff.isTangled) {
        this.targetFirefly = null;
        this.chooseNextState(w, h, context);
      } else {
        const dist = this.moveHeadToward(ff.x, ff.y, 86, dt, w, h, 6.2, false, false);
        if (dist <= 20) {
          this.state = 'freeing';
          this.freeingTimer = 0.55;
        } else if (this.stateTimer <= 0) {
      this.targetFirefly = null;
      this.state = 'patrol';
      this.stateTimer = randomBetween(2.8, 4.8);
      this.pickPatrolTarget(w, h, false);
    }
      }
    } else if (this.state === 'freeing') {
      this.freeingTimer -= dt;
      const ff = this.targetFirefly;
      if (ff && !ff.isHidden && !ff.isConsumed && ff.isTangled) {
        this.heading = normalizeAngle(Math.atan2(ff.y - this.y, ff.x - this.x));
      }
      if (this.freeingTimer <= 0) {
        if (ff && !ff.isHidden && !ff.isConsumed) {
          if (typeof ff.releaseFromWeb === 'function') {
            ff.releaseFromWeb();
          } else {
            ff.isTangled = false;
          }
          if (typeof ff.hue === 'number') {
            this.carriedHue = lerpHue(this.carriedHue, ff.hue, 0.85);
          }
          this.carriedCharge = clamp(this.carriedCharge + 0.55, 0.45, 1.0);
          this.timeWithoutColorSource = 0;
        }
        this.targetFirefly = null;

        const recipient = this.findCrystalRecipient(context.stickInsects, context.centipedes);
        if (recipient && Math.random() < clamp(0.88 * this.profile.transferBias, 0.5, 0.98)) {
          this.targetStickInsect = recipient.insect;
          this.targetCrystal = recipient.crystal;
          this.targetCrystalsQueue = Array.isArray(recipient.queue) ? recipient.queue : [recipient.crystal];
          this.targetX = recipient.x;
          this.targetY = recipient.y;
          this.state = 'carry_light';
          this.stateTimer = 9.0;
        } else {
          this.chooseNextState(w, h, context);
        }
      }
    } else if (this.state === 'carry_light') {
      if (!this.targetStickInsect || this.targetStickInsect.exitComplete || this.targetStickInsect.isExiting || !this.targetCrystal) {
        this.targetStickInsect = null;
        this.targetCrystal = null;
        this.targetCrystalsQueue = [];
        this.chooseNextState(w, h, context);
      } else {
        const pos = this.getCrystalWorldApprox(this.targetStickInsect, this.targetCrystal);
        const dist = this.moveHeadToward(pos.x, pos.y, 78, dt, w, h, 5.4, false, true);
        if (dist <= 34) {
          this.state = 'transfer_light';
          this.transferTimer = 0.9;
        } else if (this.stateTimer <= 0) {
          this.targetStickInsect = null;
          this.targetCrystal = null;
          this.targetCrystalsQueue = [];
          this.state = 'patrol';
          this.stateTimer = randomBetween(2.8, 4.8);
          this.pickPatrolTarget(w, h, false);
        }
      }
    } else if (this.state === 'transfer_light') {
      this.transferTimer -= dt;
      if (this.targetStickInsect && this.targetCrystal) {
        const pos = this.getCrystalWorldApprox(this.targetStickInsect, this.targetCrystal);
        this.heading = normalizeAngle(Math.atan2(pos.y - this.y, pos.x - this.x));
      }
      if (this.transferTimer <= 0) {
        this.applyLightToCrystal(this.targetStickInsect, this.targetCrystal);
        this.targetStickInsect = null;
        this.targetCrystal = null;
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'carry_to_beacon') {
      const stag = this.targetStagBeacon;
      const stagOk = Boolean(
        stag &&
        Array.isArray(context.stagBeetles) &&
        context.stagBeetles.includes(stag) &&
        !stag.exitComplete &&
        !stag.isEntering &&
        !stag.isExiting &&
        stag.state === 'edge_hide'
      );
      if (!stagOk || this.stateTimer <= 0) {
        this.targetStagBeacon = null;
        this.chooseNextState(w, h, context);
      } else {
        const hornPos = typeof stag.getHornWorldPos === 'function'
          ? stag.getHornWorldPos()
          : { x: stag.x, y: stag.y - 36 };
        // Зависаем прямо над торчащими рогами, не упираясь в нижнюю границу
        const hoverY = Math.min(hornPos.y - 16, Math.max(this.margin + 10, heightSafe(h, this.margin) - 8));
        const dist = this.moveHeadToward(hornPos.x, hoverY, 78, dt, w, h, 5.6, false, true);
        if (dist <= 28) {
          this.state = 'charge_beacon';
          this.transferTimer = 1.1;
        }
      }
    } else if (this.state === 'charge_beacon') {
      this.transferTimer -= dt;
      const stag = this.targetStagBeacon;
      const stagOk = Boolean(
        stag &&
        Array.isArray(context.stagBeetles) &&
        context.stagBeetles.includes(stag) &&
        !stag.exitComplete &&
        !stag.isExiting &&
        stag.state === 'edge_hide'
      );
      if (!stagOk) {
        this.targetStagBeacon = null;
        this.chooseNextState(w, h, context);
      } else {
        const hornPos = typeof stag.getHornWorldPos === 'function'
          ? stag.getHornWorldPos()
          : { x: stag.x, y: stag.y - 36 };
        this.heading = normalizeAngle(Math.atan2(hornPos.y - this.y, hornPos.x - this.x));
        if (this.transferTimer <= 0) {
          if (typeof stag.applyHornColorOverride === 'function') {
            stag.applyHornColorOverride(this.carriedHue, randomBetween(35, 50), {
              source: 'beacon',
              sat: 82,
              lit: 52
            });
          }
          this.carriedCharge = clamp(this.carriedCharge - 0.40, 0, 1);
          if (this.carriedCharge <= 0.12) {
            this.carriedCharge = 0;
            this.lastColorSource = 'none';
          }
          this.beaconChargeCooldown = randomBetween(50, 90);
          this.targetStagBeacon = null;
          this.chooseNextState(w, h, context);
        }
      }
    } else if (this.state === 'social_firefly') {
      const ff = this.targetFirefly;
      if (!ff || ff.isHidden || ff.isConsumed) {
        this.targetFirefly = null;
        this.chooseNextState(w, h, context);
      } else {
        const dist = this.moveHeadToward(ff.x, ff.y, 68, dt, w, h, 4.8, false, true);
        if (dist <= 28) {
          const wasCharged = this.carriedCharge >= 0.25;
          if (typeof ff.hue === 'number') {
            this.carriedHue = lerpHue(this.carriedHue, ff.hue, 0.55);
            this.carriedCharge = clamp(this.carriedCharge + 0.30, 0.25, 1.0);
            this.timeWithoutColorSource = 0;
          }
          if (wasCharged && !ff.isTangled && (ff.blinkBurstTimer || 0) <= 0.1 && Math.random() < 0.4) {
            ff.blinkBurstTimer = 0.75;
            if (typeof ff.pulsePhase === 'number') {
              ff.pulsePhase += normalizeAngle(this.wavePhase - ff.pulsePhase) * 0.5;
            }
          }
          this.targetFirefly = null;
          this.chooseNextState(w, h, context);
        } else if (this.stateTimer <= 0) {
          this.targetFirefly = null;
          this.chooseNextState(w, h, context);
        }
      }
    } else if ((this.state === 'coiling' || this.state === 'coiled') && this.isNearCrystalCluster(context.stickInsects, 64)) {
      this.enterUncoil(w, h, context);
    } else if (this.state === 'coiling') {
      if (this.stateTimer <= 0) {
        this.state = 'coiled';
        this.stateTimer = randomBetween(5.0, 10.0);
      }
    } else if (this.state === 'coiled') {
      if (this.stateTimer <= 0) {
        this.enterUncoil(w, h, context);
      }
    } else if (this.state === 'uncoiling') {
      this.moveHeadToward(this.targetX, this.targetY, 72, dt, w, h, 5.2, false, true);
      if (this.stateTimer <= 0 || this.coilBlend <= 0.08) {
        this.state = 'patrol';
        this.stateTimer = randomBetween(3.0, 5.5);
      }
    } else if (this.state === 'rest_corner' || this.state === 'patrol') {
      if (this.yieldCooldown > 0) this.yieldCooldown = Math.max(0, this.yieldCooldown - dt);
      if (this.yieldPauseTimer > 0) this.yieldPauseTimer = Math.max(0, this.yieldPauseTimer - dt);

      if (this.yieldPauseTimer <= 0 && this.yieldCooldown <= 0 && this.y >= h - 150 && Array.isArray(context.stagBeetles)) {
        this.yieldCheckTimer -= dt;
        if (this.yieldCheckTimer <= 0) {
          this.yieldCheckTimer = randomBetween(0.35, 0.55);
          for (let i = 0; i < context.stagBeetles.length; i += 1) {
            const b = context.stagBeetles[i];
            if (b && !b.exitComplete && !b.isEntering && !b.isExiting && (b.flightHeight || 0) <= 0.15 && b.state !== 'edge_hide') {
              if (Math.hypot(b.x - this.x, b.y - this.y) <= 95) {
                this.yieldPauseTimer = randomBetween(0.6, 1.2);
                this.yieldCooldown = randomBetween(3.0, 5.0);
                break;
              }
            }
          }
        }
      }

      if (this.yieldPauseTimer <= 0) {
        const isRest = this.state === 'rest_corner';
        const dist = this.moveHeadToward(this.targetX, this.targetY, isRest ? 46 : 62, dt, w, h, isRest ? 3.8 : 4.0, false, true);
        if (isRest && dist <= 16) {
          this.enterCoil(context);
        } else if (dist <= 16 || this.stateTimer <= 0) {
          this.chooseNextState(w, h, context);
        }
      }
    }

    // Лёгкий сдвиг внимания на близкого Домовика (без смены состояния)
    if (this.state === 'patrol' || this.state === 'rest_corner') {
      this.attentionCheckTimer -= dt;
      if (this.attentionCheckTimer <= 0) {
        this.attentionCheckTimer = randomBetween(0.42, 0.62);
        const gs = context.gentleSpider;
        this.attentionSpider =
          gs && !gs.exitComplete && !gs.isEnteringFromEdge && gs.state !== 'scared' && Math.hypot(gs.x - this.x, gs.y - this.y) <= 220
            ? gs
            : null;
      }
      if (this.attentionSpider && !this.attentionSpider.exitComplete) {
        const angS = Math.atan2(this.attentionSpider.y - this.y, this.attentionSpider.x - this.x);
        const diffS = normalizeAngle(angS - this.heading);
        this.heading = normalizeAngle(this.heading + clamp(diffS, -0.4, 0.4) * Math.min(1, dt * 0.55));
        this.wavePhase += dt * 0.45;
      }
    }

    const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
    this.updateSpineAndLegs(dt, speedMag);
    this.updateColorAndSparks(dt, context);
  }
  getFeelerPoint(headSeg, side, t) {
    const rot = headSeg.angle - Math.PI * 0.5;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);

    const isFreeing = this.state === 'freeing' || (this.state === 'rescue_move' && this.targetFirefly && Math.hypot(this.targetFirefly.x - this.x, this.targetFirefly.y - this.y) < 24);
    const isTransferring = this.state === 'transfer_light' || this.state === 'charge_beacon';

    let curlAmount = 1.0;
    let twitch = 0;

    if (isFreeing) {
      curlAmount = 0.12;
      const snagPulse = Math.sin(this.feelerPhase * 2.8 + side * 1.3 + t * 8.5);
      const jerk = Math.abs(Math.sin(this.feelerPhase * 4.2 + side * 0.7)) > 0.76 ? 1 : 0.25;
      twitch = snagPulse * 1.4 * t * jerk;
    } else if (isTransferring) {
      const asyncPhase = this.feelerPhase * 0.65 + (side === 1 ? Math.PI * 0.8 : 0);
      curlAmount = clamp(0.40 + 0.60 * (0.5 + 0.5 * Math.sin(asyncPhase)), 0.16, 1.0);
      twitch = Math.sin(this.feelerPhase * 1.4 + side) * 0.4 * t;
    }

    const coilCenterLx = side * lerp(3.4, 2.3, curlAmount);
    const coilCenterLy = headSeg.length * 0.65 + lerp(2.8, 6.2, curlAmount);
    const maxCoilRadius = lerp(2.5, 0.8, curlAmount);
    const r = t * maxCoilRadius;
    const theta = side * 0.6 + t * Math.PI * 3.0 * curlAmount;

    const lx = coilCenterLx + Math.cos(theta) * r + twitch;
    const ly = coilCenterLy + Math.sin(theta) * r + twitch * 0.5;

    _feelerOut.x = headSeg.x + lx * cosR - ly * sinR;
    _feelerOut.y = headSeg.y + lx * sinR + ly * cosR;
    return _feelerOut;
  }

  draw(ctx, _options = {}) {
    if (this.exitComplete) return;

    ctx.save();
    const outAlpha = clamp((this.exitAlpha ?? 1) * (this.enterAlpha ?? 1), 0, 1);
    if (outAlpha <= 0.01) {
      ctx.restore();
      return;
    }
    ctx.globalAlpha = outAlpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Плавники-крылья на сегментах 1..4: плавные взмахи в движении, складываются при скручивании
    for (const fin of this.wingFins || []) {
      const host = this.segments[fin.segIndex] || this.segments[0];
      const fold = clamp(fin.foldAmount ?? this.coilBlend, 0, 1);
      const ch = clamp(host.localCharge, 0, 1);
      const bodyHue = ch < 0.08 ? 215 : host.localHue;

      // При складывании (fold -> 1) крыло прижимается ближе к корпусу и разворачивается назад
      const baseAngle = host.angle + fin.side * lerp(1.05, 2.45, fold) + fin.flapAngle;
      const len = fin.spanLen * lerp(1.0, 0.42, fold);
      const chord = fin.chordW * lerp(1.0, 0.35, fold);

      const rootX = host.x + Math.cos(host.angle + fin.side * 1.35) * (host.halfWidth * 0.65);
      const rootY = host.y + Math.sin(host.angle + fin.side * 1.35) * (host.halfWidth * 0.65);

      const tipX = rootX + Math.cos(baseAngle) * len;
      const tipY = rootY + Math.sin(baseAngle) * len;

      const fwdAngle = baseAngle - fin.side * 0.55;
      const backAngle = baseAngle + fin.side * 0.65;
      const midFwdX = rootX + Math.cos(fwdAngle) * (len * 0.58) + Math.cos(host.angle) * (chord * 0.35);
      const midFwdY = rootY + Math.sin(fwdAngle) * (len * 0.58) + Math.sin(host.angle) * (chord * 0.35);
      const midBackX = rootX + Math.cos(backAngle) * (len * 0.52) - Math.cos(host.angle) * (chord * 0.45);
      const midBackY = rootY + Math.sin(backAngle) * (len * 0.52) - Math.sin(host.angle) * (chord * 0.45);

      const finAlpha = lerp(0.36, 0.82, ch) * lerp(1.0, 0.55, fold);
      const clStr = clamp(this._clStrength || 0, 0, 1);
      const sat = lerp(lerp(10, 82, ch), this._clSat ?? 82, clStr);
      const lit = lerp(lerp(28, 56, ch), this._clLit ?? 56, clStr);

      const isIdleCh = ch < 0.08;
      ctx.fillStyle = hslToString(bodyHue, sat, lit, finAlpha);
      ctx.strokeStyle = isIdleCh
        ? IDLE_FIN_STROKE
        : hslToString(bodyHue, clamp(sat * 0.85, 10, 85), lerp(14, 28, ch), lerp(0.55, 0.85, ch));
      ctx.lineWidth = 0.75;

      ctx.beginPath();
      ctx.moveTo(rootX, rootY);
      ctx.quadraticCurveTo(midFwdX, midFwdY, tipX, tipY);
      ctx.quadraticCurveTo(midBackX, midBackY, rootX, rootY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 2. Связки между сегментами (1..9)
    for (let i = 1; i < this.segmentCount; i += 1) {
      const prev = this.segments[i - 1];
      const seg = this.segments[i];
      const ch = clamp(seg.localCharge, 0, 1);
      const seamWidth = Math.min(prev.halfWidth, seg.halfWidth) * 0.58;
      ctx.strokeStyle = ch < 0.08
        ? IDLE_SEAM_STROKE
        : hslToString(seg.localHue, lerp(8, 70, ch), lerp(22, 40, ch), lerp(0.52, 0.72, ch));
      ctx.lineWidth = Math.max(1.2, seamWidth);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(seg.x, seg.y);
      ctx.stroke();
    }

    // 3. Голова (0) + 9 сегментов тела (1..9)
    for (let i = 0; i < this.segmentCount; i += 1) {
      const seg = this.segments[i];
      const sx = seg.x + seg.pushOffsetX;
      const sy = seg.y + seg.pushOffsetY;
      const ch = clamp(seg.localCharge, 0, 1);

      const baseBodyAlpha = lerp(0.48, 0.90, ch);
      const clStr = clamp(this._clStrength || 0, 0, 1);
      const sat = lerp(lerp(8, 84, ch), this._clSat ?? 84, clStr);
      const baseLit = lerp(lerp(18, 52, ch), this._clLit ?? 52, clStr);
      const tipLit = lerp(lerp(35, 62, ch), clamp((this._clLit ?? 52) + 8, 12, 97), clStr);
      const nextSeg = this.segments[Math.min(this.segmentCount - 1, i + 1)];
      const bodyHue = ch < 0.08 ? 215 : seg.localHue;
      const secondHue = ch < 0.08 ? 215 : (nextSeg ? nextSeg.localHue : (seg.localHue + 24) % 360);

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(seg.angle - Math.PI * 0.5);

      const hw = seg.halfWidth;
      const hl = seg.length * 0.5;
      const bend = seg.spineBend * 1.5;

      const isIdleSeg = ch < 0.08;
      if (isIdleSeg) {
        ctx.fillStyle = IDLE_SEG_FILL;
      } else {
        const midHue = lerpHue(bodyHue, secondHue, 0.5);
        const midLit = clamp((baseLit + tipLit) * 0.5, 16, 68);
        ctx.fillStyle = hslToString(midHue, sat, midLit, baseBodyAlpha * 0.96);
      }
      ctx.beginPath();
      if (i === 0) {
        ctx.moveTo(-hw * 0.85, -hl * 0.55);
        ctx.bezierCurveTo(-hw * 1.05, hl * 0.15, -hw * 0.72, hl * 1.02, 0, hl * 1.05);
        ctx.bezierCurveTo(hw * 0.72, hl * 1.02, hw * 1.05, hl * 0.15, hw * 0.85, -hl * 0.55);
        ctx.quadraticCurveTo(0, -hl * 0.82, -hw * 0.85, -hl * 0.55);
        ctx.closePath();
      } else {
        ctx.moveTo(-hw * 0.84, -hl);
        ctx.quadraticCurveTo(-hw * 1.02 + bend, 0, -hw * 0.80, hl);
        ctx.lineTo(hw * 0.80, hl);
        ctx.quadraticCurveTo(hw * 1.02 + bend, 0, hw * 0.84, -hl);
        ctx.closePath();
      }
      ctx.fill();

      ctx.strokeStyle = isIdleSeg
        ? IDLE_SEG_STROKE
        : hslToString(bodyHue, lerp(10, 60, ch), lerp(11, 22, ch), lerp(0.68, 0.88, ch));
      ctx.lineWidth = 0.85;
      ctx.stroke();

      ctx.strokeStyle = isIdleSeg
        ? IDLE_SPINE_STROKE
        : hslToString(bodyHue, lerp(8, 50, ch), 7, lerp(0.82, 0.94, ch));
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(0, -hl * 0.84);
      ctx.quadraticCurveTo(bend * 0.35, 0, 0, hl * 0.84);
      ctx.stroke();

      if (outAlpha >= 0.25 && i >= 1 && i <= 3 && seg.rootBranches.length > 0) {
        ctx.strokeStyle = isIdleSeg
          ? IDLE_ROOT_STROKE
          : hslToString(bodyHue, lerp(8, 44, ch), 6, lerp(0.84, 0.95, ch));
        ctx.lineWidth = seg.rootBranches[0].width;
        ctx.beginPath();
        for (let b = 0; b < seg.rootBranches.length; b += 1) {
          const br = seg.rootBranches[b];
          ctx.moveTo(0, br.startY);
          ctx.quadraticCurveTo(br.midX, br.midY, br.endX, br.endY);
        }
        ctx.stroke();
      }

      ctx.restore();
    }

    // 4. Усики-спиральки на голове + частицы цвета при передаче кристаллу
    const headSeg = this.segments[0];
    if (headSeg) {
      const headCh = clamp(this.carriedCharge, 0, 1);
      const feelerHue = headCh < 0.08 ? 215 : this.carriedHue;
      for (const side of [-1, 1]) {
        ctx.strokeStyle = hslToString(feelerHue, lerp(10, 66, headCh), lerp(14, 34, headCh), lerp(0.84, 0.94, headCh));
        ctx.lineWidth = 0.95;
        ctx.beginPath();
        const steps = outAlpha < 0.2 ? 8 : 14;
        for (let s = 0; s <= steps; s += 1) {
          const pt = this.getFeelerPoint(headSeg, side, s / steps);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }

      for (const bead of this.rollBeads) {
        const pt = this.getFeelerPoint(headSeg, bead.side, bead.t);
        ctx.fillStyle = hslToString(bead.hue, 86, 60, 0.94);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(1.3, bead.size * 0.65), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. Хвостовой кристалл (уменьшен в ~2 раза под масштаб тела)
    const tailSeg = this.segments[this.segmentCount - 1];
    if (tailSeg) {
      const tailCh = clamp(tailSeg.localCharge, 0, 1);
      const tailHue = tailCh < 0.08 ? 215 : tailSeg.localHue;

      const diagLen = 7.5;
      const diagW = 4.4;
      const baseX = tailSeg.x - Math.cos(tailSeg.angle) * (tailSeg.length * 0.52);
      const baseY = tailSeg.y - Math.sin(tailSeg.angle) * (tailSeg.length * 0.52);
      const tipX = tailSeg.x - Math.cos(tailSeg.angle) * (tailSeg.length * 0.52 + diagLen * 0.48);
      const tipY = tailSeg.y - Math.sin(tailSeg.angle) * (tailSeg.length * 0.52 + diagLen * 0.48);
      const backX = tailSeg.x - Math.cos(tailSeg.angle) * (tailSeg.length * 0.52 + diagLen);
      const backY = tailSeg.y - Math.sin(tailSeg.angle) * (tailSeg.length * 0.52 + diagLen);

      const perpX = -Math.sin(tailSeg.angle) * (diagW * 0.5);
      const perpY = Math.cos(tailSeg.angle) * (diagW * 0.5);

      const clStr = clamp(this._clStrength || 0, 0, 1);
      const dSat = lerp(lerp(12, 90, tailCh), this._clSat ?? 90, clStr);
      const dLit = lerp(lerp(28, 56, tailCh), this._clLit ?? 56, clStr);
      const dAlpha = lerp(0.58, 0.95, tailCh);

      ctx.fillStyle = hslToString(tailHue, dSat, dLit, dAlpha);
      ctx.strokeStyle = hslToString(tailHue, clamp(dSat * 0.9, 12, 92), clamp(dLit - 14, 12, 42), lerp(0.74, 0.92, tailCh));
      ctx.lineWidth = 0.8;

      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.lineTo(tipX + perpX, tipY + perpY);
      ctx.lineTo(backX, backY);
      ctx.lineTo(tipX - perpX, tipY - perpY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = hslToString((tailHue + 16) % 360, dSat, clamp(dLit + 16, 25, 78), lerp(0.48, 0.82, tailCh));
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.lineTo(backX, backY);
      ctx.stroke();
    }

    ctx.restore();
  }
}

module.exports = LightCentipede;