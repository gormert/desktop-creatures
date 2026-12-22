const {
  clamp,
  randomBetween,
  lerp,
  heightSafe,
  normalizeAngle,
  lerpHue,
  hslToString,
  solveJoint
} = require('./utils.js');

const TWO_PI = Math.PI * 2;
const TIME_WRAP = TWO_PI * 10000;
const _stickPtA = { x: 0, y: 0 };
const _stickPtB = { x: 0, y: 0 };
const _stickPtC = { x: 0, y: 0 };
const MAX_CRYSTAL_HALO_CACHE = 36;
const crystalHaloCache = new Map();
const MOTH_DARK_PALETTE = [
  { hue: 274, sat: 58, lit: 22 }, // тёмно-фиолетовый
  { hue: 228, sat: 64, lit: 19 }, // тёмно-синий
  { hue: 255, sat: 14, lit: 8 }   // чёрный (обсидиан)
];

function getCrystalHaloSprite(hue, sat, lit) {
  if (typeof document === 'undefined') return null;
  const h = ((Math.round(hue / 20) * 20) % 360 + 360) % 360;
  const s = Math.round(sat / 25) * 25;
  const l = Math.round(lit / 16) * 16;
  const key = `${h}_${s}_${l}`;
  let sprite = crystalHaloCache.get(key);
  if (sprite) return sprite;

  const size = 64;
  const half = size * 0.5;
  sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const sctx = sprite.getContext('2d');
  const r = half - 4;
  const grad = sctx.createRadialGradient(half, half, 2, half, half, r);
  grad.addColorStop(0, `hsla(${h}, ${s}%, ${l}%, 1)`);
  grad.addColorStop(0.55, `hsla(${h}, ${s}%, ${l}%, 0.28)`);
  grad.addColorStop(0.85, `hsla(${h}, ${s}%, ${l}%, 0.02)`);
  grad.addColorStop(1, `hsla(${h}, ${s}%, ${l}%, 0)`);
  sctx.fillStyle = grad;
  sctx.beginPath();
  sctx.arc(half, half, r, 0, Math.PI * 2);
  sctx.fill();

  if (crystalHaloCache.size >= MAX_CRYSTAL_HALO_CACHE) {
    const oldestKey = crystalHaloCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldSprite = crystalHaloCache.get(oldestKey);
      if (oldSprite) {
        oldSprite.width = 1;
        oldSprite.height = 1;
      }
      crystalHaloCache.delete(oldestKey);
    }
  }
  crystalHaloCache.set(key, sprite);
  return sprite;
}

class StickInsect {
  constructor(boundsWidth = 1280, boundsHeight = 720, options = {}) {
    this.id = 'stick_insect';
    this.scale = options.scale ?? 1.0;
    this.margin = options.margin ?? 72;
    this.hitRadius = options.hitRadius ?? 64;

    // Малоактивный, массивный и неторопливый темперамент
    this.activityLevel = clamp(options.activityLevel ?? 0.22, 0.05, 0.55);
    this.vigilanceLevel = clamp(options.vigilanceLevel ?? 0.65, 0.1, 1.0);
    this.activityBlend = this.activityLevel;
    this.idleBlend = 0;
    this.lastWakeCascadeId = 0;
    this.wakeDelay = 0;
    this.bodyOpacity = 1.0;

    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    this.x = options.x ?? randomBetween(this.margin + 40, w - this.margin - 40);
    this.y = options.y ?? randomBetween(this.margin + 40, h - this.margin - 40);
    this.heading = options.heading ?? -Math.PI * 0.5;
    this.turnRateActual = 0;
    this.angularVelocity = 0;
    this.legStrain = 0;
    this.avoidWebDir = 0;
    this.yieldPauseTimer = 0;
    this.yieldCheckTimer = randomBetween(0.35, 0.55);
    this.yieldCooldown = 0;

    // Плавный вход и выход через нижнюю грань экрана
    this.isEntering = false;
    this.isExiting = false;
    this.exitComplete = false;
    this.exitTargetX = null;
    this.exitTargetY = null;

    // Состояния: 'idle' | 'walk_slow' | 'walk_wary' | 'walk_fast' | 'perch_approach' | 'deep_hide'
    this.state = 'idle';
    this.stateTimer = randomBetween(2.6, 5.4);
    this.fastSprintTimer = 0;
    this.deepHideBlend = 0; // 0 = обычная стойка, 1 = вытянутая маскировка на краю экрана
    this.deepHideAligning = false;

    // Покачивание массивного корпуса и фаза «тяги» лап
    this.bodySurgeOffset = 0;
    this.bodySwayOffset = 0;
    this.bodySurgePhase = randomBetween(0, Math.PI * 2);
    this.pullCyclePhase = randomBetween(0, Math.PI * 2);

    this.targetX = this.x;
    this.targetY = this.y;
    this.time = randomBetween(0, 20);
    this.antennaPhase = randomBetween(0, Math.PI * 2);
    this.attentionCheckTimer = randomBetween(0.4, 0.6);
    this.attentionMantis = null;

    // 6 удлинённых лап по анатомии палочника (без тремора, средние чуть вперёд)
    this.legConfigs = [
      { side: -1, hipX: -7.5, hipY: 22, forwardPull:  70, spreadOut: 34, seg1: 54, seg2: 54, stepThreshold: 28, stepRate: 4.5, phase: 0.0,  freq: 1.25, pairGroup: 0, hideForward:  88, hideSpread: 11 },
      { side:  1, hipX:  7.5, hipY: 22, forwardPull:  70, spreadOut: 34, seg1: 54, seg2: 54, stepThreshold: 28, stepRate: 4.5, phase: 3.14, freq: 1.25, pairGroup: 1, hideForward:  88, hideSpread: 11 },
      { side: -1, hipX: -8.5, hipY:  2, forwardPull:  20, spreadOut: 64, seg1: 44, seg2: 44, stepThreshold: 26, stepRate: 4.3, phase: 3.14, freq: 1.18, pairGroup: 1, hideForward:  10, hideSpread: 24 },
      { side:  1, hipX:  8.5, hipY:  2, forwardPull:  20, spreadOut: 64, seg1: 44, seg2: 44, stepThreshold: 26, stepRate: 4.3, phase: 0.0,  freq: 1.18, pairGroup: 0, hideForward:  10, hideSpread: 24 },
      { side: -1, hipX: -7.5, hipY: -14, forwardPull: -78, spreadOut: 40, seg1: 56, seg2: 56, stepThreshold: 30, stepRate: 4.1, phase: 0.25, freq: 1.12, pairGroup: 0, hideForward: -92, hideSpread: 15 },
      { side:  1, hipX:  7.5, hipY: -14, forwardPull: -78, spreadOut: 40, seg1: 56, seg2: 56, stepThreshold: 30, stepRate: 4.1, phase: 3.39, freq: 1.12, pairGroup: 1, hideForward: -92, hideSpread: 15 }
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
        arcSide: randomBetween(-5, 5),
        stepping: false,
        urgent: false,
        stepProgress: 0,
        liftHeight: 0,
        // Маленькие шипы-искривления на бёдрах и голенях
        thorns: [
          { seg: 1, t: randomBetween(0.35, 0.65), dir: cfg.side, size: randomBetween(2.6, 4.4) },
          { seg: 2, t: randomBetween(0.30, 0.62), dir: -cfg.side, size: randomBetween(2.2, 3.8) }
        ]
      };
    });

    this.bodySpikes = this.buildBodySpikes();
    this.barkRidges = this.buildBarkRidges();
    this.crystalCluster = this.buildCrystalCluster();
    this.rollColorTint();
    this.lightAbsorbCooldown = 0;
    this.mothTintCooldown = 0;
    this.lastConstellationClimaxId = 0;
    this.lastHarmonyPulseId = 0;
    this.constellationWaveQueue = [];
    this.mossTimer = 3; // «Внутренний мох» через 3 сек (как только встанет в idle)
    this.prismTimer = 10; // «Призма дня» через 10 сек
    this.driftTimer = 18; // «Дрейф граней» через 18 сек
    this.ambientPulsePhase = randomBetween(0, Math.PI * 2);
    this._webZones = [];
    this._webZonePool = [];
    this._avoidZones = [];
    this._peerAvoidPool = [];
    this._clusterCenterOut = { x: 0, y: 0 };

    this.pickNextTarget(w, h);
  }

  buildBodySpikes() {
    // Острые хитиновые шипы по бокам корпуса + мелкие спинные шипы
    const spikes = [];
    for (let i = 0; i < 18; i += 1) {
      const t = i / 17;
      const ly = lerp(-34, 25, t);
      const side = i % 2 === 0 ? -1 : 1;
      const bodyHalfW = ly < -10 ? lerp(8.5, 4.8, (-10 - ly) / 26) : 9.2 - Math.abs(ly - 6) * 0.08;
      spikes.push({
        side,
        baseX: side * (bodyHalfW - 0.8),
        baseY: ly + randomBetween(-1.2, 1.2),
        len: randomBetween(4.0, 7.8),
        width: randomBetween(2.0, 3.4),
        tilt: randomBetween(-0.48, -0.15),
        shadeDelta: randomBetween(-4, 8),
        isDorsal: false
      });
    }
    // Несколько мелких спинных шипов вдоль центральной оси
    for (let i = 0; i < 5; i += 1) {
      const ly = lerp(-18, 18, i / 4) + randomBetween(-2, 2);
      const side = i % 2 === 0 ? -1 : 1;
      spikes.push({
        side,
        baseX: side * randomBetween(1.5, 3.2),
        baseY: ly,
        len: randomBetween(2.8, 4.6),
        width: randomBetween(1.8, 2.6),
        tilt: -0.65,
        shadeDelta: 9,
        isDorsal: true
      });
    }
    return spikes;
  }

  buildBarkRidges() {
    // Продольные волокна и трещинки коры на туловище
    const ridges = [];
    for (let i = 0; i < 11; i += 1) {
      const x1 = randomBetween(-6.2, 6.2);
      const y1 = randomBetween(-28, 14);
      const len = randomBetween(8, 18);
      ridges.push({
        x1,
        y1,
        cx: x1 + randomBetween(-1.8, 1.8),
        cy: y1 + len * 0.5,
        x2: x1 + randomBetween(-1.4, 1.4),
        y2: Math.min(25, y1 + len),
        isLight: Math.random() < 0.45,
        alpha: randomBetween(0.28, 0.58)
      });
    }
    return ridges;
  }

  buildCrystalCluster() {
    // 5–6 длинных гранёных кристаллов: плавно вырастают прямо из сужающегося тела
    const count = Math.floor(randomBetween(5, 7));
    const mainIndex = Math.floor(count * 0.5);
    const crystals = [];

    for (let i = 0; i < count; i += 1) {
      const isMain = i === mainIndex;
      const spreadRatio = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
      const length = isMain ? randomBetween(54, 64) : randomBetween(34, 48);
      const width = isMain ? randomBetween(13.0, 16.0) : randomBetween(8.5, 12.0);
      const angleOffset = isMain
        ? randomBetween(-0.08, 0.08)
        : spreadRatio * randomBetween(0.32, 0.58) + randomBetween(-0.06, 0.06);
      const attachY = isMain ? -34 : -22 - (1 - Math.abs(spreadRatio)) * 12;
      const attachX = spreadRatio * 5.8;

      const baseHue = randomBetween(146, 164);
      crystals.push({
        isMain,
        attachX,
        attachY,
        length,
        width,
        angleOffset,
        facetSplit: randomBetween(-0.18, 0.18),
        baseHue,
        absorbedHue: baseHue,
        absorbedSat: 78,
        absorbedLit: 56,
        colorSource: 'none',
        ambientMode: 'none',
        hueDriftSpeed: 0,
        absorbBlend: 0,
        absorbHoldTimer: 0,
        glow: randomBetween(0.18, 0.28),
        targetGlow: 0.22,
        swayPhase: randomBetween(0, Math.PI * 2)
      });
    }

    return crystals;
  }

  rollColorTint() {
    // Погрешность от текущего базового цвета (0 = ровно исходный окрас)
    this.hueShift = randomBetween(-50, 50);
    this.satShift = randomBetween(-100, 100);
    this.litShift = randomBetween(-50, 30);
    this.legHueShift = randomBetween(-50, 50);
    this._actGradKey = null;

    if (Array.isArray(this.crystalCluster)) {
      for (let i = 0; i < this.crystalCluster.length; i += 1) {
        const c = this.crystalCluster[i];
        if (!c) continue;
        c.baseHue = (randomBetween(146, 164) + this.hueShift * 0.6 + 360) % 360;
        if (c.colorSource === 'none') {
          c.absorbedHue = c.baseHue;
        }
        c._gradKey = null;
      }
    }
  }

  localToWorld(lx, ly, cx, cy, heading, out = null) {
    const rot = heading - Math.PI * 0.5;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const sc = this.scale || 1;
    const sx = lx * sc;
    const sy = ly * sc;
    const x = cx + sx * cosR - sy * sinR;
    const y = cy + sx * sinR + sy * cosR;
    if (out) {
      out.x = x;
      out.y = y;
      return out;
    }
    return { x, y };
  }

  computeIdealFoot(cfg, cx, cy, heading, stridePush = 0, individualOffset = 0, hideBlend = 0, out = null) {
    const spread = lerp(cfg.spreadOut, cfg.hideSpread, hideBlend);
    const fwd = lerp(cfg.forwardPull, cfg.hideForward, hideBlend);
    const lx = cfg.hipX + cfg.side * spread + individualOffset * (1 - hideBlend * 0.8);
    const ly = cfg.hipY + fwd + stridePush * (1 - hideBlend) + individualOffset * 0.4 * (1 - hideBlend);
    return this.localToWorld(lx, ly, cx, cy, heading, out);
  }

  snapLegsToCurrentPose() {
    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const ideal = this.computeIdealFoot(this.legConfigs[i], this.x, this.y, this.heading, 0, 0, this.deepHideBlend, _stickPtA);
      this.legs[i].footX = ideal.x;
      this.legs[i].footY = ideal.y;
      this.legs[i].startX = ideal.x;
      this.legs[i].startY = ideal.y;
      this.legs[i].goalX = ideal.x;
      this.legs[i].goalY = ideal.y;
      this.legs[i].stepping = false;
      this.legs[i].urgent = false;
      this.legs[i].stepProgress = 0;
      this.legs[i].liftHeight = 0;
    }
  }

  enterFromEdge(boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const maxW = Math.max(this.margin + 30, w - this.margin);
    const safeH = heightSafe(h, this.margin);

    if (this.isExiting && !this.exitComplete) {
      this.isExiting = false;
      this.exitTargetX = null;
      this.exitTargetY = null;
      this.deepHideAligning = false;
      this.angularVelocity = 0;

      this.targetX = clamp(this.x + randomBetween(-140, 140), this.margin, maxW);
      this.targetY = clamp(Math.min(this.y - randomBetween(90, 180), safeH - 40), this.margin, safeH);

      if (this.y > safeH) {
        this.isEntering = true;
      } else {
        this.isEntering = false;
        this.state = 'walk_slow';
        this.stateTimer = randomBetween(3.2, 5.8);
      }
      return;
    }

    this.isEntering = true;
    this.isExiting = false;
    this.exitComplete = false;
    this.exitTargetX = null;
    this.exitTargetY = null;
    this.bodyOpacity = 1.0;
    this.deepHideBlend = 0;
    this.deepHideAligning = false;
    this.angularVelocity = 0;
    this.legStrain = 0;
    this.constellationWaveQueue.length = 0;
    this.rollColorTint();

    this.x = randomBetween(this.margin + 30, maxW - 30);
    this.y = h + 110;
    this.targetX = clamp(this.x + randomBetween(-140, 140), this.margin, maxW);
    this.targetY = clamp(h - randomBetween(130, 260), this.margin, safeH);
    this.heading = Math.atan2(this.targetY - this.y, this.targetX - this.x);
    this.state = 'walk_slow';
    this.stateTimer = 5.0;
    this.snapLegsToCurrentPose();
  }

  beginExitToEdge(boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const maxW = Math.max(this.margin + 30, w - this.margin);

    this.isEntering = false;
    this.isExiting = true;
    this.exitComplete = false;
    this.deepHideAligning = false;
    this.angularVelocity = 0;
    this.constellationWaveQueue.length = 0;
    this.exitTargetX = clamp(this.x + randomBetween(-100, 100), this.margin, maxW);
    this.exitTargetY = h + 135;
    this.state = 'walk_slow';
  }

  collectWebZones(context = {}) {
    const zones = this._webZones;
    const pool = this._webZonePool;
    let count = 0;
    const gs = context.gentleSpider;
    if (gs && !gs.exitComplete && gs.cornerWeb && (gs.cornerWeb.progress ?? 0) > 0.15) {
      const cw = gs.cornerWeb;
      const activeReach = (cw.reach ?? 215) * (0.2 + 0.8 * clamp(cw.progress ?? 1, 0, 1));
      let slot = pool[count];
      if (!slot) {
        slot = { x: 0, y: 0, radius: 0 };
        pool[count] = slot;
      }
      slot.x = cw.x ?? 0;
      slot.y = cw.y ?? 0;
      slot.radius = activeReach;
      zones[count] = slot;
      count += 1;
    }
    if (Array.isArray(context.createdWebs)) {
      for (let i = 0; i < context.createdWebs.length; i += 1) {
        const w = context.createdWebs[i];
        if (w && typeof w.x === 'number' && typeof w.y === 'number') {
          let slot = pool[count];
          if (!slot) {
            slot = { x: 0, y: 0, radius: 0 };
            pool[count] = slot;
          }
          slot.x = w.x;
          slot.y = w.y;
          slot.radius = w.radius ?? 90;
          zones[count] = slot;
          count += 1;
        }
      }
    }
    zones.length = count;
    return zones;
  }

  isPointInWebZone(px, py, webZones, extraPad = 48) {
    if (!Array.isArray(webZones) || webZones.length === 0) return false;
    for (const z of webZones) {
      if (Math.hypot(px - z.x, py - z.y) < z.radius + extraPad) {
        return true;
      }
    }
    return false;
  }

  pickSideEdgePerch(boundsWidth, boundsHeight, webZones = []) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const safeH = heightSafe(h, this.margin);
    const preferRight = this.x >= w * 0.5 ? Math.random() < 0.72 : Math.random() < 0.28;

    for (let attempt = 0; attempt < 14; attempt += 1) {
      const useRight = attempt < 7 ? preferRight : !preferRight;
      const px = useRight
        ? clamp(w - randomBetween(58, 96), this.margin, w - 52)
        : clamp(randomBetween(58, 96), 52, w - this.margin);
      const py = clamp(randomBetween(h * 0.22, h * 0.76), this.margin + 30, safeH - 30);

      if (!this.isPointInWebZone(px, py, webZones, 56)) {
        return { x: px, y: py };
      }
    }
    return null;
  }

  pickNextTarget(boundsWidth, boundsHeight, webZones = []) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const safeH = heightSafe(h, this.margin);
    const maxW = Math.max(this.margin + 30, w - this.margin);

    for (let attempt = 0; attempt < 16; attempt += 1) {
      const dist = this.state === 'walk_fast'
        ? randomBetween(220, 380)
        : randomBetween(110, 240);
      const spread = attempt < 8 ? 0.92 : Math.PI;
      const angle = this.heading + randomBetween(-spread, spread);
      const tx = clamp(this.x + Math.cos(angle) * dist, this.margin, maxW);
      const ty = clamp(this.y + Math.sin(angle) * dist, this.margin, safeH);

      if (!this.isPointInWebZone(tx, ty, webZones, 52)) {
        this.targetX = tx;
        this.targetY = ty;
        return;
      }
    }

    this.targetX = clamp(w * randomBetween(0.45, 0.85), this.margin, maxW);
    this.targetY = clamp(h * randomBetween(0.45, 0.85), this.margin, safeH);
  }

  chooseAutonomousState(boundsWidth, boundsHeight, webZones = []) {
    const idleBoost = (this.idleBlend || 0) * 0.25;
    const roll = Math.random();

    // Шанс уйти на боковую грань экрана для долгого исчезновения
    if (roll < 0.22 + idleBoost * 0.4) {
      const perch = this.pickSideEdgePerch(boundsWidth, boundsHeight, webZones);
      if (perch) {
        this.state = 'perch_approach';
        this.targetX = perch.x;
        this.targetY = perch.y;
        this.stateTimer = 14.0;
        return;
      }
    }

    if (roll < 0.60 + idleBoost) {
      this.state = 'idle';
      this.stateTimer = randomBetween(3.4, 7.0) * (1.25 - this.activityLevel * 0.4 + idleBoost);
    } else if (roll < 0.85) {
      this.state = 'walk_slow';
      this.stateTimer = randomBetween(3.4, 6.4);
      this.pickNextTarget(boundsWidth, boundsHeight, webZones);
    } else {
      this.state = 'walk_wary';
      this.stateTimer = randomBetween(2.8, 5.2);
      this.pickNextTarget(boundsWidth, boundsHeight, webZones);
    }
  }

  isPointNear(px, py) {
    if (this.isEntering || this.isExiting || this.exitComplete) return false;

    const fwdX = Math.cos(this.heading);
    const fwdY = Math.sin(this.heading);
    const perpX = -fwdY;
    const perpY = fwdX;
    const bodyX = this.x + fwdX * this.bodySurgeOffset + perpX * this.bodySwayOffset;
    const bodyY = this.y + fwdY * this.bodySurgeOffset + perpY * this.bodySwayOffset;

    // Переводим координаты курсора в локальную систему Кристала
    const dx = px - bodyX;
    const dy = py - bodyY;
    const rot = this.heading - Math.PI * 0.5;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const sc = this.scale || 1;
    const lx = (dx * cosR + dy * sinR) / sc;
    const ly = (-dx * sinR + dy * cosR) / sc;

    // Эллипс строго по области друзы кристаллов (от основания -22 до кончиков -94)
    const nx = lx / 28;
    const ny = (ly + 58) / 36;
    return nx * nx + ny * ny <= 1;
  }

  toggleClicked(boundsWidth = 1280, boundsHeight = 720) {
    if (this.isEntering || this.isExiting || this.exitComplete) return;
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    this.deepHideAligning = false;
    this.state = 'walk_fast';
    this.fastSprintTimer = 3.2;
    this.stateTimer = 3.2;
    this.pickNextTarget(w, h);

    for (const c of this.crystalCluster) {
      c.targetGlow = clamp(c.glow + 0.45, 0.38, 0.95);
      c.absorbHoldTimer = Math.max(c.absorbHoldTimer, 1.8);
    }
  }

  triggerCrystalGradient(baseHue = null) {
    if (this._colorLocked || this.exitComplete || !Array.isArray(this.crystalCluster) || this.crystalCluster.length === 0) return;

    const startHue = typeof baseHue === 'number'
      ? ((baseHue % 360) + 360) % 360
      : Math.floor(randomBetween(0, 360));
    const spanDeg = randomBetween(55, 95);
    const dir = Math.random() < 0.5 ? 1 : -1;
    const count = this.crystalCluster.length;

    for (let i = 0; i < count; i += 1) {
      const c = this.crystalCluster[i];
      if (!c) continue;
      const t = count > 1 ? i / (count - 1) : 0.5;
      const hue = ((startHue + dir * spanDeg * t) % 360 + 360) % 360;

      c.absorbedHue = hue;
      c.absorbedSat = 82;
      c.absorbedLit = 58;
      c.absorbHoldTimer = randomBetween(5.5, 8.0);
      c.targetGlow = clamp(0.76 + (1 - Math.abs(t - 0.5) * 0.5) * 0.16, 0.72, 0.94);
      c.glow = Math.max(c.glow ?? 0.25, 0.55);
      c.colorSource = 'encounter';
      c.ambientMode = 'none';
      c.hueDriftSpeed = 0;
    }
  }

  applyConductedClusterTone(sessionHue) {
    if (this._colorLocked || this.exitComplete || !Array.isArray(this.crystalCluster) || this.crystalCluster.length === 0) return;

    const baseHue = typeof sessionHue === 'number'
      ? ((sessionHue % 360) + 360) % 360
      : Math.floor(randomBetween(0, 360));
    const count = this.crystalCluster.length;

    for (let i = 0; i < count; i += 1) {
      const c = this.crystalCluster[i];
      if (!c) continue;
      const microShift = randomBetween(-6, 6);
      const nextHue = ((baseHue + microShift) % 360 + 360) % 360;
      const targetGlow = clamp(randomBetween(0.64, 0.74), 0.62, 0.76);

      c.absorbedHue = nextHue;
      c.absorbedSat = clamp(Math.round(randomBetween(72, 82)), 68, 86);
      c.absorbedLit = clamp(Math.round(randomBetween(50, 56)), 48, 58);
      c.absorbBlend = clamp(Math.max(c.absorbBlend ?? 0, 0.82), 0.82, 1.0);
      c.absorbHoldTimer = Math.max(c.absorbHoldTimer ?? 0, randomBetween(40.0, 55.0));
      c.targetGlow = Math.min(0.76, Math.max(c.targetGlow ?? 0.25, targetGlow));
      c.glow = clamp(Math.max(c.glow ?? 0.3, c.targetGlow * 0.9), 0.45, 0.76);
      c.colorSource = 'encounter';
      c.ambientMode = 'mantis_conduct';
      c.hueDriftSpeed = 0;
    }
  }

  getCrystalClusterWorldCenter() {
    const rot = this.heading - Math.PI * 0.5;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const sc = this.scale || 1;
    const sy = -46 * sc;
    const out = this._clusterCenterOut;
    out.x = this.x - sy * sinR;
    out.y = this.y + sy * cosR;
    return out;
  }

  getDominantCrystalHue() {
    if (!Array.isArray(this.crystalCluster) || this.crystalCluster.length === 0) {
      return ((154 + (this.hueShift || 0)) % 360 + 360) % 360;
    }
    let sinSum = 0;
    let cosSum = 0;
    let totalW = 0;
    for (let i = 0; i < this.crystalCluster.length; i += 1) {
      const c = this.crystalCluster[i];
      if (!c) continue;
      const b = clamp(c.absorbBlend || 0, 0, 1);
      const curHue = lerpHue(c.baseHue, c.absorbedHue, b);
      const w = 0.35 + b * 1.45 + (c.isMain ? 0.45 : 0);
      const rad = (curHue * Math.PI) / 180;
      sinSum += Math.sin(rad) * w;
      cosSum += Math.cos(rad) * w;
      totalW += w;
    }
    if (totalW <= 0.001) return 154;
    return ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
  }

  applyResonanceTone(hue, sat = 74, lit = 52, holdSec = 26, options = {}) {
    if (this.exitComplete || !Array.isArray(this.crystalCluster) || this.crystalCluster.length === 0) return false;

    const mode = (options && options.mode) || 'resonance';
    const isColorLockReq = mode === 'color_lock' || (options && options.source === 'color_lock');
    if (this._colorLocked && !isColorLockReq) {
      return false;
    }

    const baseHue = typeof hue === 'number'
      ? ((hue % 360) + 360) % 360
      : this.getDominantCrystalHue();
    const targetSat = isColorLockReq ? clamp(Math.round(sat), 0, 98) : clamp(Math.round(sat), 12, 86);
    const targetLit = isColorLockReq ? clamp(Math.round(lit), 6, 96) : clamp(Math.round(lit), 10, 62);
    if (isColorLockReq) {
      this.constellationWaveQueue.length = 0;
    }
    const duration = clamp(holdSec, 4.0, 55.0);
    const maxGlow = clamp(options && typeof options.maxGlow === 'number' ? options.maxGlow : 0.70, 0.30, 0.72);
    const spreadDeg = options && typeof options.spreadDeg === 'number' ? options.spreadDeg : 8;
    const count = this.crystalCluster.length;
    const partialCount = options && typeof options.partialCount === 'number'
      ? clamp(Math.round(options.partialCount), 1, count)
      : count;

    const startIdx = partialCount < count ? Math.floor(Math.random() * count) : 0;
    let applied = false;

    for (let k = 0; k < partialCount; k += 1) {
      const c = this.crystalCluster[(startIdx + k) % count];
      if (!c) continue;
      // Не перебиваем дирижирование Регента и «Живое созвездие»
      if (
        c.colorSource === 'encounter' &&
        (c.ambientMode === 'mantis_conduct' || c.ambientMode === 'constellation') &&
        (c.absorbHoldTimer || 0) > 0.5
      ) {
        continue;
      }

      const microShift = spreadDeg > 0 ? randomBetween(-spreadDeg, spreadDeg) : 0;
      const nextHue = ((baseHue + microShift) % 360 + 360) % 360;
      const goalGlow = clamp(maxGlow - randomBetween(0, 0.08), 0.28, 0.72);

      c.absorbedHue = nextHue;
      c.absorbedSat = targetSat;
      c.absorbedLit = targetLit;
      c.absorbBlend = clamp(Math.max(c.absorbBlend ?? 0, 0.65), 0.65, 1.0);
      c.absorbHoldTimer = Math.max(c.absorbHoldTimer ?? 0, duration);
      c.targetGlow = Math.min(0.72, Math.max(c.targetGlow ?? 0.22, goalGlow));
      c.glow = clamp(Math.max(c.glow ?? 0.25, c.targetGlow * 0.85), 0.28, 0.72);
      c.colorSource = 'encounter';
      c.ambientMode = mode;
      c.hueDriftSpeed = 0;
      applied = true;
    }

    return applied;
  }

  updateConstellationReaction(dt, constellationEvent) {
    if (this._colorLocked) {
      this.constellationWaveQueue.length = 0;
      return;
    }
    if (
      constellationEvent &&
      constellationEvent.phase === 'climax' &&
      constellationEvent.climaxPulseId &&
      constellationEvent.climaxPulseId > this.lastConstellationClimaxId
    ) {
      this.lastConstellationClimaxId = constellationEvent.climaxPulseId;
      const dist = Math.hypot((constellationEvent.x ?? this.x) - this.x, (constellationEvent.y ?? this.y) - this.y);
      const baseDelay = clamp(dist / 700, 0.06, 0.85);
      const baseHue = typeof constellationEvent.climaxHue === 'number'
        ? constellationEvent.climaxHue
        : Math.floor(randomBetween(0, 360));
      const count = this.crystalCluster.length;
      const mid = (count - 1) * 0.5;

      for (let i = 0; i < count; i += 1) {
        const c = this.crystalCluster[i];
        if (!c) continue;
        const hue = ((baseHue + (i - mid) * 14) % 360 + 360) % 360;
        this.constellationWaveQueue.push({
          crystal: c,
          delay: baseDelay + i * 0.14,
          hue,
          glow: clamp(0.68 + (1 - Math.abs(i - mid) * 0.25) * 0.14, 0.64, 0.84),
          hold: randomBetween(14.0, 19.0)
        });
      }
    }

    for (let i = this.constellationWaveQueue.length - 1; i >= 0; i -= 1) {
      const item = this.constellationWaveQueue[i];
      item.delay -= dt;
      if (item.delay <= 0) {
        const c = item.crystal;
        if (c) {
          const nextMode = item.ambientMode || 'constellation';
          const isHarmonyFamily = nextMode === 'harmony' || nextMode === 'echo_flash';
          const blockedByHigher =
            isHarmonyFamily &&
            c.colorSource === 'encounter' &&
            (c.ambientMode === 'mantis_conduct' || c.ambientMode === 'constellation') &&
            (c.absorbHoldTimer || 0) > 0.5;
          if (!blockedByHigher) {
            c.absorbedHue = item.hue;
            c.absorbedSat = item.sat ?? 74;
            c.absorbedLit = item.lit ?? 58;
            if (nextMode === 'echo_flash') {
              c.absorbHoldTimer = item.hold;
              c.absorbBlend = Math.max(c.absorbBlend || 0, 0.72);
              c.targetGlow = clamp(item.glow, 0.78, 0.92);
              c.glow = Math.max(c.glow || 0.25, c.targetGlow * 0.78);
            } else {
              c.absorbHoldTimer = Math.max(c.absorbHoldTimer || 0, item.hold);
              c.targetGlow = nextMode === 'harmony'
                ? Math.min(0.72, Math.max(c.targetGlow || 0.22, item.glow))
                : Math.max(c.targetGlow || 0.22, item.glow);
            }
            c.colorSource = 'encounter';
            c.ambientMode = nextMode;
            c.hueDriftSpeed = 0;
          }
        }
        this.constellationWaveQueue.splice(i, 1);
      }
    }
  }

  updateCrystalHarmonyReaction(dt, harmonyEvent) {
    if (this._colorLocked || !harmonyEvent || harmonyEvent.phase !== 'active') return;
    const isEchoFlash = harmonyEvent.mode === 'echo_flash';
    const isLeader = harmonyEvent.leader === this;

    if (isEchoFlash) {
      if (
        harmonyEvent.activeTarget === this &&
        harmonyEvent.pulseId &&
        harmonyEvent.pulseId > this.lastHarmonyPulseId
      ) {
        this.lastHarmonyPulseId = harmonyEvent.pulseId;
        if (this.state !== 'walk_fast' && this.constellationWaveQueue.length <= 18) {
          const baseHue = typeof harmonyEvent.baseHue === 'number'
            ? harmonyEvent.baseHue
            : this.getDominantCrystalHue();
          const count = this.crystalCluster.length;
          const mid = (count - 1) * 0.5;
          const sweepReverse = (harmonyEvent.bounceDir || 1) < 0;

          for (let i = 0; i < count; i += 1) {
            const c = this.crystalCluster[i];
            if (!c) continue;
            const orderIdx = sweepReverse ? (count - 1 - i) : i;
            const hue = ((baseHue + (i - mid) * 8) % 360 + 360) % 360;
            this.constellationWaveQueue.push({
              crystal: c,
              delay: 0.04 + orderIdx * 0.055,
              hue,
              sat: 86,
              lit: 62,
              glow: clamp(0.86 + (1 - Math.abs(i - mid) * 0.24) * 0.06, 0.82, 0.92),
              hold: randomBetween(0.75, 1.05),
              ambientMode: 'echo_flash'
            });
          }
        }
      }
    } else if (harmonyEvent.pulseId && harmonyEvent.pulseId > this.lastHarmonyPulseId) {
      this.lastHarmonyPulseId = harmonyEvent.pulseId;
      if (this.state !== 'walk_fast' && this.constellationWaveQueue.length <= 18) {
        const clPos = this.getCrystalClusterWorldCenter();
        const dist = isLeader
          ? 0
          : Math.hypot((harmonyEvent.originX ?? clPos.x) - clPos.x, (harmonyEvent.originY ?? clPos.y) - clPos.y);
        const baseDelay = isLeader ? 0.05 : clamp(dist / 520, 0.25, 1.85);
        const baseHue = typeof harmonyEvent.baseHue === 'number'
          ? harmonyEvent.baseHue
          : this.getDominantCrystalHue();
        const peerHue = isLeader ? baseHue : ((baseHue + 25) % 360);
        const count = this.crystalCluster.length;
        const mid = (count - 1) * 0.5;

        for (let i = 0; i < count; i += 1) {
          const c = this.crystalCluster[i];
          if (!c) continue;
          const hue = ((peerHue + (i - mid) * 7) % 360 + 360) % 360;
          this.constellationWaveQueue.push({
            crystal: c,
            delay: baseDelay + i * 0.12,
            hue,
            sat: 76,
            lit: 54,
            glow: clamp(0.64 + (1 - Math.abs(i - mid) * 0.22) * 0.08, 0.58, 0.72),
            hold: randomBetween(13.0, 17.5),
            ambientMode: 'harmony'
          });
        }
      }
    }

    // В покое мягко покачиваемся в такт перекличке (в deep_hide не просыпаемся)
    if (this.state === 'idle') {
      const phaseOffset = isEchoFlash ? ((this.x || 0) * 0.008) : (isLeader ? 0 : 0.5);
      const phase = (harmonyEvent.swayPhase || 0) + phaseOffset;
      this.bodySwayOffset = lerp(this.bodySwayOffset, Math.sin(phase) * 3.8, Math.min(1, dt * 4.0));
      this.bodySurgeOffset = lerp(this.bodySurgeOffset, Math.cos(phase * 2) * 1.1, Math.min(1, dt * 3.5));
      this.antennaPhase += dt * 1.4;
    }
  }

  updateFireflyCrystalReaction(dt, fireflies, moths = null) {
    if (this.lightAbsorbCooldown > 0) {
      this.lightAbsorbCooldown = Math.max(0, this.lightAbsorbCooldown - dt);
    }
    if (this.mothTintCooldown > 0) {
      this.mothTintCooldown = Math.max(0, this.mothTintCooldown - dt);
    }

    // Светлячки: яркие цвета (высший приоритет, перезаписывают одиночные эффекты; блокируем при цветовом замке)
    if (!this._colorLocked && Array.isArray(fireflies) && this.lightAbsorbCooldown <= 0 && this.crystalCluster.length > 0) {
      const clusterLen = this.crystalCluster.length;
      let matched = 0;
      let startOffset = 0;
      for (let i = 0; i < fireflies.length && matched < 3; i += 1) {
        const f = fireflies[i];
        if (!f || f.isHidden || f.isConsumed) continue;
        if (Math.hypot(f.x - this.x, f.y - this.y) > 155) continue;
        if (matched === 0) {
          this.lightAbsorbCooldown = randomBetween(0.7, 1.3);
          startOffset = Math.floor(Math.random() * clusterLen);
        }
        const crystal = this.crystalCluster[(startOffset + matched) % clusterLen];
        if (crystal && typeof f.hue === 'number') {
          crystal.absorbedHue = f.hue;
          crystal.absorbedSat = 78;
          crystal.absorbedLit = 56;
          crystal.absorbHoldTimer = randomBetween(3.2, 5.6);
          crystal.targetGlow = clamp(0.65 + randomBetween(0.08, 0.28), 0.58, 0.95);
          crystal.colorSource = 'encounter';
          crystal.ambientMode = 'none';
          crystal.hueDriftSpeed = 0;
        }
        matched += 1;
      }
    }

    // Моль: тёмные оттенки (высший приоритет, перезаписывают одиночные эффекты; блокируем при цветовом замке)
    if (!this._colorLocked && Array.isArray(moths) && this.mothTintCooldown <= 0) {
      let hasNearbyMoth = false;
      for (let i = 0; i < moths.length; i += 1) {
        const m = moths[i];
        if (m && !m.isHidden && !m.exitComplete && Math.hypot(m.x - this.x, m.y - this.y) <= 145) {
          hasNearbyMoth = true;
          break;
        }
      }

      if (hasNearbyMoth) {
        this.mothTintCooldown = randomBetween(2.2, 4.0);
        if (Math.random() < 0.35) {
          const count = Math.random() < 0.6 ? 1 : 2;
          for (let k = 0; k < count; k += 1) {
            const crystal = this.crystalCluster[Math.floor(Math.random() * this.crystalCluster.length)];
            const tone = MOTH_DARK_PALETTE[Math.floor(Math.random() * MOTH_DARK_PALETTE.length)];
            if (crystal && tone) {
              crystal.absorbedHue = tone.hue;
              crystal.absorbedSat = tone.sat;
              crystal.absorbedLit = tone.lit;
              crystal.absorbHoldTimer = randomBetween(5.5, 9.0);
              crystal.targetGlow = tone.lit <= 10 ? 0.32 : 0.48;
              crystal.colorSource = 'encounter';
              crystal.ambientMode = 'none';
              crystal.hueDriftSpeed = 0;
            }
          }
        }
      }
    }

    this.ambientPulsePhase += dt * 1.45;

    for (const c of this.crystalCluster) {
      c.swayPhase += dt * (this.state === 'walk_fast' ? 4.8 : 1.7);

      if (c.absorbHoldTimer > 0) {
        c.absorbHoldTimer = Math.max(0, c.absorbHoldTimer - dt);
        const blendRate = c.ambientMode === 'echo_flash'
          ? 6.5
          : (c.colorSource === 'ambient' ? 1.4 : (c.ambientMode === 'constellation' ? 1.7 : 3.8));
        c.absorbBlend = lerp(c.absorbBlend, 1.0, Math.min(1, dt * blendRate));

        if (c.colorSource === 'ambient') {
          if (c.ambientMode === 'moss') {
            // Плавное дыхание биолюминесцентного мха
            const breath = 0.5 + 0.5 * Math.sin(this.ambientPulsePhase + c.swayPhase * 0.25);
            c.targetGlow = 0.30 + breath * 0.28;
          } else if (c.ambientMode === 'drift' && c.hueDriftSpeed !== 0) {
            c.absorbedHue = (c.absorbedHue + c.hueDriftSpeed * dt + 360) % 360;
          }
        }
      } else {
        const fadeRate = c.ambientMode === 'mantis_conduct'
          ? 0.25
          : (c.ambientMode === 'resonance' || c.ambientMode === 'harmony')
            ? 0.32
            : c.ambientMode === 'echo_flash'
              ? 0.58
              : (c.ambientMode === 'constellation' ? 0.35 : (c.ambientMode === 'prism' ? 0.55 : 1.15));
        const glowFadeRate = c.ambientMode === 'echo_flash' ? 0.72 : 1.1;
        c.absorbBlend = lerp(c.absorbBlend, 0.0, Math.min(1, dt * fadeRate));
        c.targetGlow = lerp(c.targetGlow, 0.22, Math.min(1, dt * glowFadeRate));
        if (c.absorbBlend < 0.02) {
          c.colorSource = 'none';
          c.ambientMode = 'none';
          c.hueDriftSpeed = 0;
        }
      }

      c.glow = lerp(c.glow, c.targetGlow, Math.min(1, dt * 3.5));
    }
  }

  updateAmbientCrystalEvents(dt) {
    if (this._colorLocked) return;
    let hasEncounter = false;
    for (let i = 0; i < this.crystalCluster.length; i += 1) {
      if (this.crystalCluster[i].colorSource === 'encounter') {
        hasEncounter = true;
        break;
      }
    }

    // 1. «Внутренний мох» (биолюминесцентный пульс в покое)
    if ((this.state === 'idle' || this.state === 'deep_hide') && !hasEncounter) {
      this.mossTimer -= dt;
      if (this.mossTimer <= 0) {
        this.mossTimer = randomBetween(15, 30);
        const count = Math.random() < 0.55 ? 1 : 2;
        for (let k = 0; k < count; k += 1) {
          const c = this.crystalCluster[Math.floor(Math.random() * this.crystalCluster.length)];
          if (c && c.colorSource !== 'encounter') {
            c.absorbedHue = randomBetween(155, 178);
            c.absorbedSat = randomBetween(64, 78);
            c.absorbedLit = randomBetween(48, 56);
            c.absorbHoldTimer = randomBetween(6.0, 10.0);
            c.targetGlow = 0.55;
            c.colorSource = 'ambient';
            c.ambientMode = 'moss';
            c.hueDriftSpeed = 0;
          }
        }
      }
    }

    // 2. «Призма дня» (редкая вспышка раз в 2–5 минут)
    this.prismTimer -= dt;
    if (this.prismTimer <= 0) {
      if (hasEncounter) {
        this.prismTimer = randomBetween(5, 10); // ждём окончания встречи, не сжигаем событие
      } else {
        this.prismTimer = randomBetween(120, 300);
        const prismPalette = [
          { hue: 282, sat: 54, lit: 52 }, // тусклый аметист
          { hue: 36, sat: 74, lit: 54 },  // янтарь
          { hue: 200, sat: 68, lit: 60 }  // ледяной голубой
        ];
        const tone = prismPalette[Math.floor(Math.random() * prismPalette.length)];
        const count = Math.random() < 0.55 ? 1 : 2;
        for (let k = 0; k < count; k += 1) {
          const c = this.crystalCluster[Math.floor(Math.random() * this.crystalCluster.length)];
          if (c && c.colorSource !== 'encounter') {
            c.absorbedHue = tone.hue + randomBetween(-6, 6);
            c.absorbedSat = tone.sat;
            c.absorbedLit = tone.lit;
            c.absorbHoldTimer = randomBetween(4.0, 6.0);
            c.targetGlow = 0.72;
            c.colorSource = 'ambient';
            c.ambientMode = 'prism';
            c.hueDriftSpeed = 0;
          }
        }
      }
    }

    // 3. «Дрейф граней» (плавный сдвиг бокового кристалла на 25–40° по кругу hue)
    this.driftTimer -= dt;
    if (this.driftTimer <= 0) {
      if (hasEncounter) {
        this.driftTimer = randomBetween(5, 10);
      } else {
        this.driftTimer = randomBetween(90, 150);
        const sideCrystals = this.crystalCluster.filter((c) => !c.isMain && c.colorSource !== 'encounter');
        if (sideCrystals.length > 0) {
          const c = sideCrystals[Math.floor(Math.random() * sideCrystals.length)];
          const duration = randomBetween(5.5, 8.5);
          const shiftDeg = randomBetween(25, 40) * (Math.random() < 0.5 ? -1 : 1);
          c.absorbedHue = c.baseHue;
          c.absorbedSat = randomBetween(52, 66);
          c.absorbedLit = randomBetween(48, 56);
          c.absorbHoldTimer = duration;
          c.targetGlow = 0.54;
          c.colorSource = 'ambient';
          c.ambientMode = 'drift';
          c.hueDriftSpeed = shiftDeg / duration;
        }
      }
    }
  }

  rotateBodySmooth(diff, maxTurnRate, dt) {
    if (dt <= 0) return 0;
    // Если лапы сильно отстают — корпус чуть притормаживает поворот, давая им переставиться
    const strainBrake = 1 - clamp(this.legStrain || 0, 0, 1) * 0.42;
    const effMaxRate = Math.max(0.28, maxTurnRate * strainBrake);
    const desiredVel = clamp(diff * 2.6, -effMaxRate, effMaxRate);
    const accelRate = Math.abs(desiredVel) > Math.abs(this.angularVelocity) ? 4.2 : 6.8;
    this.angularVelocity = lerp(this.angularVelocity, desiredVel, Math.min(1, dt * accelRate));

    if (Math.abs(diff) < 0.004 && Math.abs(this.angularVelocity) < 0.01) {
      this.angularVelocity = 0;
      this.turnRateActual = 0;
      return 0;
    }

    let step = this.angularVelocity * dt;
    if (Math.sign(step) === Math.sign(diff) && Math.abs(step) > Math.abs(diff)) {
      step = diff;
      this.angularVelocity = 0;
    }
    this.heading = normalizeAngle(this.heading + step);
    this.turnRateActual = Math.abs(step) / dt;
    return step;
  }

  moveToward(destX, destY, speed, dt, boundsWidth, boundsHeight, turnSpeed = 1.0, allowEdge = false, webZones = []) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const minX = allowEdge ? -140 : 48;
    const minY = allowEdge ? -140 : this.margin;
    const maxX = allowEdge ? w + 140 : Math.max(this.margin + 20, w - 48);
    const maxY = allowEdge ? h + 160 : heightSafe(h, this.margin);

    let steerX = destX - this.x;
    let steerY = destY - this.y;
    const dist = Math.hypot(steerX, steerY);
    let blocked = false;

    if (!allowEdge && Array.isArray(webZones) && webZones.length > 0 && dist > 2) {
      const dirX = steerX / dist;
      const dirY = steerY / dist;
      const pad = 48;
      let avoidX = 0;
      let avoidY = 0;
      let repickedTarget = false;

      for (let i = 0; i < webZones.length; i += 1) {
        const z = webZones[i];
        const dxZ = this.x - z.x;
        const dyZ = this.y - z.y;
        const distZ = Math.hypot(dxZ, dyZ) || 1;
        const safeR = z.radius + pad;
        const softR = safeR + 42;

        if (distZ < softR) {
          blocked = true;
          const nx = dxZ / distZ;
          const ny = dyZ / distZ;

          if (this.avoidWebDir === 0) {
            const cross = nx * dirY - ny * dirX;
            this.avoidWebDir = cross >= 0 ? 1 : -1;
          }

          const tx = -ny * this.avoidWebDir;
          const ty = nx * this.avoidWebDir;
          const strength = clamp((softR - distZ) / (softR - safeR + 18), 0, 1.4);
          avoidX += (tx * 1.15 + nx * 0.9) * strength;
          avoidY += (ty * 1.15 + ny * 0.9) * strength;

          if (!repickedTarget && Math.hypot(this.targetX - z.x, this.targetY - z.y) < safeR) {
            this.pickNextTarget(w, h, webZones);
            repickedTarget = true;
          }
        }
      }

      if (blocked) {
        steerX = dirX + avoidX;
        steerY = dirY + avoidY;
      }
    }

    if (!blocked) {
      this.avoidWebDir = 0;
    }

    const moveDist = Math.hypot(steerX, steerY);

    if (moveDist > 0.001 && dist > 2) {
      const desired = Math.atan2(steerY, steerX);
      const diff = normalizeAngle(desired - this.heading);
      this.rotateBodySmooth(diff, turnSpeed, dt);

      // При большом угле до цели сначала разворачиваем массивный корпус на лапах, потом набираем шаг
      const absDiff = Math.abs(diff);
      const turnMoveMul = absDiff <= 0.35
        ? 1.0
        : lerp(1.0, 0.16, clamp((absDiff - 0.35) / 1.45, 0, 1));
      const step = Math.min(dist, speed * turnMoveMul * dt);
      this.x = clamp(this.x + Math.cos(this.heading) * step, minX, maxX);
      this.y = clamp(this.y + Math.sin(this.heading) * step, minY, maxY);
    } else {
      this.angularVelocity = lerp(this.angularVelocity, 0, Math.min(1, dt * 8));
      this.turnRateActual = Math.abs(this.angularVelocity);
    }

    return dist;
  }

  updateLegPhysics(dt, speedMag) {
    const isFast = this.state === 'walk_fast';
    const isWary = this.state === 'walk_wary';
    const isDeepHide = this.state === 'deep_hide' && !this.deepHideAligning;
    const isTurning = this.turnRateActual > 0.10;
    const isMoving = (speedMag > 1.2 || isTurning || this.deepHideAligning) && !isDeepHide;

    // В долгом исчезновении лапы плавно вытягиваются в маскировочную позу
    if (isDeepHide) {
      this.legStrain = 0;
      for (let i = 0; i < this.legConfigs.length; i += 1) {
        const cfg = this.legConfigs[i];
        const leg = this.legs[i];
        const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, 0, 0, this.deepHideBlend, _stickPtA);
        leg.stepping = false;
        leg.urgent = false;
        leg.liftHeight = lerp(leg.liftHeight, 0, Math.min(1, dt * 6));
        leg.footX = lerp(leg.footX, ideal.x, Math.min(1, dt * 2.4));
        leg.footY = lerp(leg.footY, ideal.y, Math.min(1, dt * 2.4));
      }
      return;
    }

    if (isMoving) {
      this.pullCyclePhase += dt * (isFast ? 9.8 : isTurning ? 4.8 : isWary ? 4.2 : 2.9);
    }
    const activeGroup = Math.sin(this.pullCyclePhase) >= 0 ? 0 : 1;

    let airborneCount = 0;
    for (let i = 0; i < this.legs.length; i += 1) {
      if (this.legs[i].stepping) airborneCount += 1;
    }
    const maxAirborne = isFast || isTurning ? 3 : 2;
    const sc = this.scale || 1;
    const rot = this.heading - Math.PI * 0.5;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const fwdLead = clamp(speedMag / 22, 0, 1);
    const leadHeading = isTurning
      ? normalizeAngle(this.heading + (this.angularVelocity || 0) * (isFast ? 0.14 : 0.24))
      : this.heading;
    let maxStrain = 0;

    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];
      const hipWorld = this.localToWorld(cfg.hipX, cfg.hipY, this.x, this.y, this.heading, _stickPtA);
      const segSum = (cfg.seg1 + cfg.seg2) * sc;
      const maxReach = segSum * 0.96;
      const hardMaxReach = segSum * 1.04;
      const minReach = segSum * 0.34 * (1 - this.deepHideBlend * 0.55);

      const driftAmp = isMoving ? (isFast ? 6.0 : 2.2) : 1.0;
      const individualDrift =
        Math.sin(this.time * cfg.freq + cfg.phase) * driftAmp +
        Math.cos(this.time * (cfg.freq * 0.6) + cfg.phase * 1.4) * (isMoving ? 1.4 : 0.4);

      const stridePush = isMoving ? (isFast ? 22 : isWary ? 15 : 17) * fwdLead : 0;
      const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, stridePush, individualDrift, this.deepHideBlend, _stickPtB);
      const goalIdeal = isTurning
        ? this.computeIdealFoot(cfg, this.x, this.y, leadHeading, stridePush, individualDrift, this.deepHideBlend, _stickPtC)
        : ideal;

      // Ограничиваем целевую точку шага комфортным радиусом от бедра
      const gdx = goalIdeal.x - hipWorld.x;
      const gdy = goalIdeal.y - hipWorld.y;
      const gDist = Math.hypot(gdx, gdy);
      if (gDist > maxReach * 0.94) {
        const gk = (maxReach * 0.94) / gDist;
        goalIdeal.x = hipWorld.x + gdx * gk;
        goalIdeal.y = hipWorld.y + gdy * gk;
      }

      if (leg.stepping) {
        const rateMul = leg.urgent ? 3.2 : isFast ? 2.75 : isTurning ? 1.55 : isWary ? 1.2 : 0.96;
        leg.stepProgress = Math.min(1, leg.stepProgress + dt * cfg.stepRate * rateMul);
        const p = leg.stepProgress;
        const smooth = isFast
          ? 1 - Math.pow(1 - p, 2.4)
          : p * p * (3 - 2 * p);
        const arc = Math.sin(p * Math.PI) * leg.arcSide;
        const perpX = -Math.sin(this.heading) * arc;
        const perpY = Math.cos(this.heading) * arc;

        const goalFollow = isFast ? 12 : isTurning ? 10 : 6;
        leg.goalX = lerp(leg.goalX, goalIdeal.x, Math.min(1, dt * goalFollow));
        leg.goalY = lerp(leg.goalY, goalIdeal.y, Math.min(1, dt * goalFollow));

        leg.footX = leg.startX + (leg.goalX - leg.startX) * smooth + perpX;
        leg.footY = leg.startY + (leg.goalY - leg.startY) * smooth + perpY;
        leg.liftHeight = Math.sin(p * Math.PI) * (isFast ? 15.0 : isWary ? 7.8 : 6.2) * sc;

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
        const hipToFoot = Math.hypot(leg.footX - hipWorld.x, leg.footY - hipWorld.y);
        const drift = Math.hypot(ideal.x - leg.footX, ideal.y - leg.footY);
        const localFootX = ((leg.footX - this.x) * cosR + (leg.footY - this.y) * sinR) / sc;
        const isOverstretched = hipToFoot > maxReach;
        const isCrossedBody = this.deepHideBlend < 0.35 && (localFootX * cfg.side < 8);
        const isCramped = hipToFoot < minReach || isCrossedBody;
        const threshold = (isFast ? 24 : isWary ? 32 : cfg.stepThreshold) * sc * (isTurning ? 0.68 : 1.0);

        const legStrain = (isOverstretched || isCramped)
          ? 1.0
          : clamp((drift / Math.max(1, threshold) - 0.85) / 1.15, 0, 1);
        if (legStrain > maxStrain) maxStrain = legStrain;

        const groupReady = cfg.pairGroup === activeGroup || drift > threshold * 1.25;
        if (isOverstretched || isCramped || (drift > threshold && groupReady && airborneCount < maxAirborne)) {
          leg.stepping = true;
          leg.urgent = isOverstretched || isCramped;
          leg.stepProgress = 0;
          leg.startX = leg.footX;
          leg.startY = leg.footY;
          leg.goalX = goalIdeal.x;
          leg.goalY = goalIdeal.y;
          // Отрицательный знак от cfg.side выносит дугу переноса наружу от корпуса
          leg.arcSide = -cfg.side * (isFast ? 7.5 : 5.5);
          airborneCount += 1;
        }
      }

      // Жёсткий предел длины лапы от перерастяжения
      const fdx = leg.footX - hipWorld.x;
      const fdy = leg.footY - hipWorld.y;
      const fDist = Math.hypot(fdx, fdy);
      if (fDist > hardMaxReach) {
        const k = hardMaxReach / fDist;
        leg.footX = hipWorld.x + fdx * k;
        leg.footY = hipWorld.y + fdy * k;
      }
    }

    this.legStrain = lerp(this.legStrain || 0, maxStrain, Math.min(1, dt * 8));
  }

  resize(width, height) {
    if (this.isEntering || this.isExiting) return;
    const w = Math.max(240, width || 1280);
    const h = Math.max(240, height || 720);
    const maxW = Math.max(this.margin + 20, w - 48);
    const safeH = heightSafe(h, this.margin);

    const prevX = this.x;
    const prevY = this.y;
    this.x = clamp(this.x, 48, maxW);
    this.y = clamp(this.y, this.margin, safeH);
    this.targetX = clamp(this.targetX, 48, maxW);
    this.targetY = clamp(this.targetY, this.margin, safeH);

    const dx = this.x - prevX;
    const dy = this.y - prevY;
    if (dx !== 0 || dy !== 0) {
      for (const leg of this.legs) {
        leg.footX += dx;
        leg.footY += dy;
        leg.startX += dx;
        leg.startY += dy;
        leg.goalX += dx;
        leg.goalY += dy;
      }
    }
  }

  update(dt, _cursorX, _cursorY, boundsWidth = 1280, boundsHeight = 720, context = {}) {
    if (this.exitComplete) return;
    if (this.time > TIME_WRAP) this.time %= TIME_WRAP;
    if (this.antennaPhase > TWO_PI * 100) this.antennaPhase %= TWO_PI;
    if (this.ambientPulsePhase > TWO_PI * 100) this.ambientPulsePhase %= TWO_PI;
    if (this.pullCyclePhase > TWO_PI * 100) this.pullCyclePhase %= TWO_PI;
    if (this.bodySurgePhase > TWO_PI * 100) this.bodySurgePhase %= TWO_PI;
    for (let i = 0; i < this.crystalCluster.length; i += 1) {
      if (this.crystalCluster[i].swayPhase > TWO_PI * 100) {
        this.crystalCluster[i].swayPhase %= TWO_PI;
      }
    }

    const w = Math.max(240, boundsWidth || context.boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || context.boundsHeight || 720);
    this.idleBlend = context.idleBlend || 0;
    const webZones = this.collectWebZones(context);
    const avoidZones = this._avoidZones;
    let avoidCount = 0;
    for (let i = 0; i < webZones.length; i += 1) {
      avoidZones[avoidCount] = webZones[i];
      avoidCount += 1;
    }
    const peerPool = this._peerAvoidPool;
    let peerIdx = 0;
    if (Array.isArray(context.stickInsects)) {
      for (let i = 0; i < context.stickInsects.length; i += 1) {
        const s = context.stickInsects[i];
        if (s && s !== this && !s.exitComplete && !s.isEntering && !s.isExiting) {
          let slot = peerPool[peerIdx];
          if (!slot) {
            slot = { x: 0, y: 0, radius: 58 };
            peerPool[peerIdx] = slot;
          }
          slot.x = s.x;
          slot.y = s.y;
          slot.radius = 58;
          avoidZones[avoidCount] = slot;
          avoidCount += 1;
          peerIdx += 1;
        }
      }
    }
    const avoidMantis = context.mantis;
    if (
      avoidMantis &&
      !avoidMantis.exitComplete &&
      !avoidMantis.isEntering &&
      !avoidMantis.isExiting &&
      (avoidMantis.flightHeight || 0) <= 0.2
    ) {
      let slot = peerPool[peerIdx];
      if (!slot) {
        slot = { x: 0, y: 0, radius: 52 };
        peerPool[peerIdx] = slot;
      }
      slot.x = avoidMantis.x;
      slot.y = avoidMantis.y;
      slot.radius = 52;
      avoidZones[avoidCount] = slot;
      avoidCount += 1;
    }
    avoidZones.length = avoidCount;
    const oldX = this.x;
    const oldY = this.y;

    this.antennaPhase += dt * (this.state === 'walk_fast' ? 6.2 : 1.9);

    if (this.isEntering) {
      this.bodyOpacity = lerp(this.bodyOpacity, 1.0, Math.min(1, dt * 3));
      this.deepHideBlend = lerp(this.deepHideBlend, 0, Math.min(1, dt * 3));
      this.time += dt * 0.9;
      this.activityBlend = lerp(this.activityBlend, 0.35, Math.min(1, dt * 3));
      const dist = this.moveToward(this.targetX, this.targetY, 34, dt, w, h, 1.15, true);
      if (dist <= 12) {
        this.isEntering = false;
        this.chooseAutonomousState(w, h, avoidZones);
      }
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateLegPhysics(dt, speedMag);
      this.updateConstellationReaction(dt, context.constellationEvent || null);
      this.updateFireflyCrystalReaction(dt, context.fireflies || null, context.moths || null);
      this.updateAmbientCrystalEvents(dt);
      return;
    }

    if (this.isExiting) {
      this.bodyOpacity = lerp(this.bodyOpacity, 1.0, Math.min(1, dt * 3));
      this.deepHideBlend = lerp(this.deepHideBlend, 0, Math.min(1, dt * 3));
      this.time += dt * 1.1;
      this.activityBlend = lerp(this.activityBlend, 0.25, Math.min(1, dt * 3));
      const exitSpeed = 46 * (1 - this.deepHideBlend * 0.6);
      const dist = this.moveToward(this.exitTargetX ?? this.x, this.exitTargetY ?? h + 135, exitSpeed, dt, w, h, 1.1, true);
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateLegPhysics(dt, speedMag);
      if (dist <= 12 || this.y > h + 120) {
        this.isExiting = false;
        this.exitComplete = true;
      }
      return;
    }

    // Ответная реакция на танец-покачивание Регента (social_crystal)
    const mantis = context.mantis;
    if (
      mantis &&
      !mantis.exitComplete &&
      mantis.state === 'social_crystal' &&
      mantis.socialPartner === this &&
      this.state !== 'walk_fast' &&
      this.state !== 'deep_hide'
    ) {
      this.bodyOpacity = lerp(this.bodyOpacity, 1.0, Math.min(1, dt * 3.0));
      this.deepHideBlend = lerp(this.deepHideBlend, 0, Math.min(1, dt * 3.5));
      this.activityBlend = lerp(this.activityBlend, 0.42, Math.min(1, dt * 2.5));
      this.time += dt * 0.85;

      const angToMantis = Math.atan2(mantis.y - this.y, mantis.x - this.x);
      const diffM = normalizeAngle(angToMantis - this.heading);
      this.rotateBodySmooth(diffM, 0.95, dt);

      // Синхронное покачивание корпусом в такт Регенту
      const mantisSway = Math.sin(mantis.swayPhase || this.time * 3.2);
      this.bodySwayOffset = lerp(this.bodySwayOffset, mantisSway * 4.8, Math.min(1, dt * 5.0));
      this.bodySurgeOffset = lerp(this.bodySurgeOffset, Math.cos((mantis.swayPhase || 0) * 2) * 1.4, Math.min(1, dt * 4.0));

      // Мягкий отклик кристаллов в тон морфы Регента
      if (this.lightAbsorbCooldown <= 0 && mantis.morph && typeof mantis.morph.spotHue === 'number') {
        this.lightAbsorbCooldown = 1.6;
        const c = this.crystalCluster[Math.floor(Math.random() * this.crystalCluster.length)];
        if (c) {
          c.absorbedHue = mantis.morph.spotHue;
          c.absorbedSat = 72;
          c.absorbedLit = 56;
          c.absorbHoldTimer = Math.max(c.absorbHoldTimer || 0, 2.8);
          c.targetGlow = Math.max(c.targetGlow || 0.22, 0.62);
          c.colorSource = 'encounter';
          c.ambientMode = 'none';
        }
      }

      this.updateLegPhysics(dt, 0);
      this.updateConstellationReaction(dt, context.constellationEvent || null);
      this.updateFireflyCrystalReaction(dt, context.fireflies || null, context.moths || null);
      this.updateAmbientCrystalEvents(dt);
      return;
    }

    const isQuietPose = this.state === 'idle' || (this.state === 'deep_hide' && !this.deepHideAligning);
    const quietScale = isQuietPose && this.idleBlend > 0.2 ? (1 - this.idleBlend * 0.45) : 1.0;
    this.stateTimer -= dt * quietScale;

    if (context.wakeCascadeId && context.wakeCascadeId > this.lastWakeCascadeId) {
      this.lastWakeCascadeId = context.wakeCascadeId;
      if (this.state === 'idle') {
        this.wakeDelay = randomBetween(0.25, 1.1);
      }
    }
    if (this.wakeDelay > 0) {
      this.wakeDelay -= dt;
      if (this.wakeDelay <= 0 && this.state === 'idle') {
        this.stateTimer = Math.min(this.stateTimer, 0.15);
      }
    }

    // Плавная полупрозрачность: пока разворачивается — ещё виден, затем растворяется
    const isFullyHiding = this.state === 'deep_hide' && !this.deepHideAligning;
    const targetOpacity = isFullyHiding ? 0.06 : this.state === 'idle' ? 0.35 : 1.0;
    const opacityRate = isFullyHiding ? 0.75 : this.state === 'idle' ? 0.9 : 3.4;
    this.bodyOpacity = lerp(this.bodyOpacity, targetOpacity, Math.min(1, dt * opacityRate));

    const targetHideBlend = isFullyHiding ? 1.0 : 0.0;
    this.deepHideBlend = lerp(this.deepHideBlend, targetHideBlend, Math.min(1, dt * (isFullyHiding ? 1.6 : 4.2)));

    if (this.yieldCooldown > 0) this.yieldCooldown = Math.max(0, this.yieldCooldown - dt);
    if (this.yieldPauseTimer > 0) this.yieldPauseTimer = Math.max(0, this.yieldPauseTimer - dt);

    const isCornerWalk =
      (this.state === 'walk_slow' || this.state === 'walk_wary' || this.state === 'perch_approach') &&
      this.x >= w - 340 &&
      this.y <= 300;
    if (isCornerWalk && this.yieldPauseTimer <= 0 && this.yieldCooldown <= 0) {
      this.yieldCheckTimer -= dt;
      if (this.yieldCheckTimer <= 0) {
        this.yieldCheckTimer = randomBetween(0.35, 0.55);
        const m = context.mantis;
        if (m && !m.exitComplete && !m.isEntering && !m.isExiting && (m.flightHeight || 0) <= 0.2) {
          if (Math.hypot(m.x - this.x, m.y - this.y) <= 145) {
            this.yieldPauseTimer = randomBetween(0.6, 1.2);
            this.yieldCooldown = randomBetween(3.2, 5.2);
          }
        }
      }
    }

    const pullFactor = 0.68 + 0.64 * Math.abs(Math.sin(this.pullCyclePhase));

    if (this.state === 'walk_fast') {
      this.fastSprintTimer = Math.max(0, this.fastSprintTimer - dt);
      this.activityBlend = lerp(this.activityBlend, 0.95, Math.min(1, dt * 5));
      this.time += dt * 2.4;

      const dist = this.moveToward(this.targetX, this.targetY, 108 * pullFactor, dt, w, h, 2.1, false, avoidZones);
      this.bodySurgeOffset = lerp(this.bodySurgeOffset, Math.sin(this.pullCyclePhase * 2) * 4.5, Math.min(1, dt * 10));
      this.bodySwayOffset = lerp(this.bodySwayOffset, Math.cos(this.pullCyclePhase) * 3.4, Math.min(1, dt * 10));

      if (this.fastSprintTimer <= 0 || this.stateTimer <= 0) {
        this.chooseAutonomousState(w, h, avoidZones);
      } else if (dist <= 14) {
        this.pickNextTarget(w, h, avoidZones);
      }
    } else if (this.state === 'perch_approach') {
      this.activityBlend = lerp(this.activityBlend, 0.28, Math.min(1, dt * 2.5));
      this.time += dt * 0.72;
      this.bodySurgeOffset = lerp(this.bodySurgeOffset, Math.sin(this.pullCyclePhase * 2) * 2.2, Math.min(1, dt * 5));
      this.bodySwayOffset = lerp(this.bodySwayOffset, Math.sin(this.time * 1.4) * 1.6, Math.min(1, dt * 5));

      const dist = this.moveToward(this.targetX, this.targetY, 22 * pullFactor, dt, w, h, 0.85, false, avoidZones);
      if (dist <= 16) {
        this.state = 'deep_hide';
        this.deepHideAligning = true;
        this.stateTimer = randomBetween(240.0, 300.0); // 4–5 минут маскировки
      } else if (this.stateTimer <= 0) {
        this.chooseAutonomousState(w, h, avoidZones);
      }
    } else if (this.state === 'deep_hide') {
      this.activityBlend = lerp(this.activityBlend, this.deepHideAligning ? 0.22 : 0.08, Math.min(1, dt * 2.0));
      this.time += dt * (this.deepHideAligning ? 0.75 : 0.25);
      this.bodySurgeOffset = lerp(this.bodySurgeOffset, 0, Math.min(1, dt * 3));
      this.bodySwayOffset = lerp(this.bodySwayOffset, 0, Math.min(1, dt * 3));

      if (this.deepHideAligning) {
        // Плавно разворачиваемся головой вниз (Math.PI * 0.5) с переступом лап
        const diff = normalizeAngle(Math.PI * 0.5 - this.heading);
        this.rotateBodySmooth(diff, 0.85, dt);
        if (Math.abs(normalizeAngle(Math.PI * 0.5 - this.heading)) <= 0.025) {
          this.heading = Math.PI * 0.5;
          this.deepHideAligning = false;
          this.angularVelocity = 0;
          this.turnRateActual = 0;
        }
      } else {
        this.angularVelocity = 0;
        this.turnRateActual = 0;
      }

      // В спячке реагируем только на паутины (webZones), чтобы сородичи не будили
      if (this.isPointInWebZone(this.x, this.y, webZones, 30)) {
        this.deepHideAligning = false;
        this.state = 'walk_slow';
        this.stateTimer = 3.5;
        this.pickNextTarget(w, h, avoidZones);
      } else if (this.stateTimer <= 0) {
        this.deepHideAligning = false;
        this.state = 'walk_slow';
        this.stateTimer = randomBetween(3.6, 6.2);
        this.pickNextTarget(w, h, avoidZones);
      }
    } else if (this.state === 'walk_wary') {
      this.activityBlend = lerp(this.activityBlend, clamp(this.activityLevel + 0.3, 0.25, 0.65), Math.min(1, dt * 3.5));
      this.bodySurgePhase += dt * 4.8;
      this.time += dt * 0.95;

      const surgeWave = Math.sin(this.bodySurgePhase);
      this.bodySurgeOffset = lerp(this.bodySurgeOffset, surgeWave * 6.5, Math.min(1, dt * 7));
      this.bodySwayOffset = lerp(this.bodySwayOffset, Math.cos(this.bodySurgePhase * 0.5) * 3.5, Math.min(1, dt * 6));

      const effectiveSpeed = (24 + surgeWave * 11) * pullFactor;
      const dist = this.moveToward(this.targetX, this.targetY, Math.max(8, effectiveSpeed), dt, w, h, 1.05, false, avoidZones);

      if (dist <= 12 || this.stateTimer <= 0) {
        this.chooseAutonomousState(w, h, avoidZones);
      }
    } else if (this.state === 'walk_slow') {
      this.activityBlend = lerp(this.activityBlend, clamp(this.activityLevel + 0.12, 0.15, 0.45), Math.min(1, dt * 2.5));
      this.time += dt * 0.62;
      this.bodySurgeOffset = lerp(this.bodySurgeOffset, Math.sin(this.pullCyclePhase * 2) * 2.6, Math.min(1, dt * 5));
      this.bodySwayOffset = lerp(this.bodySwayOffset, Math.sin(this.time * 1.4) * 1.8, Math.min(1, dt * 5));

      if (this.yieldPauseTimer <= 0) {
        const dist = this.moveToward(this.targetX, this.targetY, 19 * pullFactor, dt, w, h, 0.8, false, avoidZones);
        if (dist <= 12 || this.stateTimer <= 0) {
          this.chooseAutonomousState(w, h, avoidZones);
        }
      }
    } else {
      this.activityBlend = lerp(this.activityBlend, this.activityLevel * 0.55, Math.min(1, dt * 2.0));
      this.time += dt * 0.4;
      this.bodySurgeOffset = lerp(this.bodySurgeOffset, Math.sin(this.time * 1.1) * 1.2, Math.min(1, dt * 4));
      this.bodySwayOffset = lerp(this.bodySwayOffset, Math.cos(this.time * 0.9) * 1.4, Math.min(1, dt * 4));
      this.angularVelocity = lerp(this.angularVelocity, 0, Math.min(1, dt * 6));
      this.turnRateActual = Math.abs(this.angularVelocity);

      // Лёгкий сдвиг внимания на близкого Регента (без смены состояния)
      this.attentionCheckTimer -= dt;
      if (this.attentionCheckTimer <= 0) {
        this.attentionCheckTimer = randomBetween(0.42, 0.62);
        const m = context.mantis;
        this.attentionMantis =
          m && !m.exitComplete && !m.isEntering && !m.isExiting && Math.hypot(m.x - this.x, m.y - this.y) <= 250
            ? m
            : null;
      }
      if (this.attentionMantis && !this.attentionMantis.exitComplete) {
        const angM = Math.atan2(this.attentionMantis.y - this.y, this.attentionMantis.x - this.x);
        const diffM = normalizeAngle(angM - this.heading);
        this.heading = normalizeAngle(this.heading + clamp(diffM, -0.35, 0.35) * Math.min(1, dt * 0.65));
        if (typeof this.attentionMantis.swayPhase === 'number') {
          this.bodySwayOffset = lerp(this.bodySwayOffset, Math.sin(this.attentionMantis.swayPhase) * 1.9, Math.min(1, dt * 2.2));
        }
      }

      if (this.isPointInWebZone(this.x, this.y, webZones, 30)) {
        this.state = 'walk_slow';
        this.stateTimer = 3.5;
        this.pickNextTarget(w, h, avoidZones);
      } else if (this.stateTimer <= 0) {
        this.chooseAutonomousState(w, h, avoidZones);
      }
    }

    const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
    this.updateLegPhysics(dt, speedMag);
    const cl = context.colorLock;
    const isPaintedByLock = Boolean(cl && cl.phase !== 'idle' && cl.paintedSet && cl.paintedSet.has(this));
    if (isPaintedByLock && (cl.phase === 'sweeping' || cl.phase === 'locked')) {
      this._colorLocked = true;
      this.constellationWaveQueue.length = 0;
      for (let ci = 0; ci < this.crystalCluster.length; ci += 1) {
        const c = this.crystalCluster[ci];
        if (!c) continue;
        c.absorbedHue = cl.hue;
        c.absorbedSat = cl.sat;
        c.absorbedLit = cl.lit;
        c.absorbBlend = lerp(c.absorbBlend || 0, 1.0, Math.min(1, dt * 6.5));
        c.absorbHoldTimer = Math.max(c.absorbHoldTimer || 0, 1.5);
        c.colorSource = 'encounter';
        c.ambientMode = 'color_lock';
        c.targetGlow = Math.max(c.targetGlow || 0.22, cl.isWhite ? 0.68 : (cl.isDark ? 0.56 : 0.62));
      }
    } else if (isPaintedByLock && cl.phase === 'releasing') {
      this._colorLocked = false;
      const relStr = clamp(cl.strength || 0, 0, 1);
      for (let ci = 0; ci < this.crystalCluster.length; ci += 1) {
        const c = this.crystalCluster[ci];
        if (!c || c.ambientMode !== 'color_lock') continue;
        c.absorbHoldTimer = 0;
        c.absorbBlend = Math.min(c.absorbBlend || 0, relStr);
      }
    } else {
      this._colorLocked = false;
    }
    this.updateCrystalHarmonyReaction(dt, context.crystalHarmonyEvent || null);
    this.updateConstellationReaction(dt, context.constellationEvent || null);
    this.updateFireflyCrystalReaction(dt, context.fireflies || null, context.moths || null);
    this.updateAmbientCrystalEvents(dt);
  }

  draw(ctx, _options = {}) {
    if (this.exitComplete) return;
    const act = clamp(this.activityBlend, 0, 1);

    const bodyBaseH = lerp(152, 138, act) + (this.hueShift || 0);
    const bodyBaseS = clamp(lerp(24, 34, act) + (this.satShift || 0), 10, 50);
    const bodyBaseL = clamp(lerp(11, 20, act) + (this.litShift || 0), 7, 26);
    const bodyLightL = clamp(lerp(18, 30, act) + (this.litShift || 0), 12, 36);

    const actKey = Math.round(act * 20);
    if (this._actGradKey !== actKey || !this._bodyTailGrad) {
      const bodyTailGrad = ctx.createLinearGradient(0, -46, 0, 28.5);
      bodyTailGrad.addColorStop(0.0, hslToString(bodyBaseH + 6, bodyBaseS * 0.45, Math.max(8, bodyBaseL), 0.15));
      bodyTailGrad.addColorStop(0.28, hslToString(bodyBaseH + 4, bodyBaseS * 0.75, bodyBaseL + 2, 0.85));
      bodyTailGrad.addColorStop(0.45, hslToString(bodyBaseH, bodyBaseS, bodyBaseL, 1));
      bodyTailGrad.addColorStop(0.75, hslToString(bodyBaseH + 6, bodyBaseS * 0.8, bodyLightL, 1));
      bodyTailGrad.addColorStop(1.0, hslToString(bodyBaseH + 12, bodyBaseS * 0.65, bodyBaseL, 1));
      this._bodyTailGrad = bodyTailGrad;

      const headGrad = ctx.createLinearGradient(0, 26, 0, 45.2);
      headGrad.addColorStop(0.0, hslToString(bodyBaseH, bodyBaseS * 0.9, clamp(bodyBaseL + 2, 8, 30)));
      headGrad.addColorStop(0.55, hslToString(bodyBaseH + 2, bodyBaseS * 0.85, clamp(bodyLightL + 2, 14, 38)));
      headGrad.addColorStop(1.0, hslToString(bodyBaseH - 4, bodyBaseS * 0.9, clamp(bodyBaseL + 1, 7, 28)));
      this._headGrad = headGrad;

      this._legFill = hslToString(
        64 + (this.legHueShift || 0),
        clamp(32 + (this.satShift || 0), 16, 48),
        clamp(lerp(20, 29, act) + (this.litShift || 0), 14, 35)
      );
      this._legOutline = hslToString(bodyBaseH - 6, 22, clamp(lerp(8, 13, act) + (this.litShift || 0) * 0.5, 5, 18), 0.48);
      this._legRelief = hslToString(bodyBaseH + 8, 26, clamp(lerp(27, 37, act) + (this.litShift || 0), 20, 44), 0.65);
      this._actGradKey = actKey;
    }

    const fwdX = Math.cos(this.heading);
    const fwdY = Math.sin(this.heading);
    const perpX = -fwdY;
    const perpY = fwdX;

    const bodyX = this.x + fwdX * this.bodySurgeOffset + perpX * this.bodySwayOffset;
    const bodyY = this.y + fwdY * this.bodySurgeOffset + perpY * this.bodySwayOffset;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const drawFineBodyDetails = this.bodyOpacity >= 0.12;
    const sc = this.scale || 1;

    // 1. Шесть длинных лап с естественными утолщениями, сужениями, шипами и коготками
    const kneeFill = hslToString(64, 30, lerp(28, 38, act));
    const ankleFill = hslToString(36, 36, lerp(24, 34, act));
    const thornFill1 = hslToString(bodyBaseH, 32, lerp(22, 32, act));
    const thornFill2 = hslToString(44, 32, lerp(22, 32, act));
    const clawStroke = hslToString(30, 28, lerp(14, 22, act), 0.72);
    ctx.globalAlpha = this.bodyOpacity;
    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];
      const hipWorld = this.localToWorld(cfg.hipX, cfg.hipY, bodyX, bodyY, this.heading, _stickPtA);
      const footX = leg.footX;
      const footY = leg.footY - leg.liftHeight;

      // Щиколотка (переход от голени к тонкой лапке-тарзусу) с лёгким подтягиванием при шаге
      const liftFlex = leg.stepping ? Math.sin(leg.stepProgress * Math.PI) : 0;
      const tarsusFrac = 0.12 + liftFlex * 0.05;
      const ankleX = lerp(footX, hipWorld.x, tarsusFrac);
      const ankleY = lerp(footY, hipWorld.y, tarsusFrac) - liftFlex * 2.8 * sc;

      const isRearLeg = cfg.forwardPull < 0;
      const bendSign = isRearLeg
        ? (cfg.side === 1 ? 1 : -1)
        : (cfg.side === 1 ? -1 : 1);
      const joint = solveJoint(
        hipWorld.x,
        hipWorld.y,
        ankleX,
        ankleY,
        cfg.seg1 * sc,
        cfg.seg2 * 0.88 * sc,
        bendSign
      );

      const legGrad = this._legFill;
      const darkOutline = this._legOutline;
      const reliefColor = this._legRelief;

      // Бедро: мягкий древесный контур с естественным утолщением в средней части и сужением к колену
      const femDx = joint.jointX - hipWorld.x;
      const femDy = joint.jointY - hipWorld.y;
      const femLen = Math.hypot(femDx, femDy) || 1;
      const femNx = -femDy / femLen;
      const femNy = femDx / femLen;
      const femMidX = lerp(hipWorld.x, joint.jointX, 0.42);
      const femMidY = lerp(hipWorld.y, joint.jointY, 0.42);

      ctx.fillStyle = darkOutline;
      ctx.beginPath();
      ctx.moveTo(hipWorld.x + femNx * 1.55, hipWorld.y + femNy * 1.55);
      ctx.quadraticCurveTo(femMidX + femNx * 2.6, femMidY + femNy * 2.6, joint.jointX + femNx * 1.3, joint.jointY + femNy * 1.3);
      ctx.lineTo(joint.jointX - femNx * 1.3, joint.jointY - femNy * 1.3);
      ctx.quadraticCurveTo(femMidX - femNx * 2.6, femMidY - femNy * 2.6, hipWorld.x - femNx * 1.55, hipWorld.y - femNy * 1.55);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = legGrad;
      ctx.beginPath();
      ctx.moveTo(hipWorld.x + femNx * 1.15, hipWorld.y + femNy * 1.15);
      ctx.quadraticCurveTo(femMidX + femNx * 2.1, femMidY + femNy * 2.1, joint.jointX + femNx * 0.95, joint.jointY + femNy * 0.95);
      ctx.lineTo(joint.jointX - femNx * 0.95, joint.jointY - femNy * 0.95);
      ctx.quadraticCurveTo(femMidX - femNx * 2.1, femMidY - femNy * 2.1, hipWorld.x - femNx * 1.15, hipWorld.y - femNy * 1.15);
      ctx.closePath();
      ctx.fill();

      // Голень: плавное сужение от колена к щиколотке
      const tibDx = ankleX - joint.jointX;
      const tibDy = ankleY - joint.jointY;
      const tibLen = Math.hypot(tibDx, tibDy) || 1;
      const tibNx = -tibDy / tibLen;
      const tibNy = tibDx / tibLen;

      ctx.fillStyle = darkOutline;
      ctx.beginPath();
      ctx.moveTo(joint.jointX + tibNx * 1.35, joint.jointY + tibNy * 1.35);
      ctx.lineTo(ankleX + tibNx * 0.8, ankleY + tibNy * 0.8);
      ctx.lineTo(ankleX - tibNx * 0.8, ankleY - tibNy * 0.8);
      ctx.lineTo(joint.jointX - tibNx * 1.35, joint.jointY - tibNy * 1.35);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = legGrad;
      ctx.beginPath();
      ctx.moveTo(joint.jointX + tibNx * 1.0, joint.jointY + tibNy * 1.0);
      ctx.lineTo(ankleX + tibNx * 0.55, ankleY + tibNy * 0.55);
      ctx.lineTo(ankleX - tibNx * 0.55, ankleY - tibNy * 0.55);
      ctx.lineTo(joint.jointX - tibNx * 1.0, joint.jointY - tibNy * 1.0);
      ctx.closePath();
      ctx.fill();

      // Тонкая гибкая лапка (тарзус) от щиколотки к точке опоры
      ctx.strokeStyle = darkOutline;
      ctx.lineWidth = 1.55;
      ctx.beginPath();
      ctx.moveTo(ankleX, ankleY);
      ctx.lineTo(footX, footY);
      ctx.stroke();

      ctx.strokeStyle = legGrad;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(ankleX, ankleY);
      ctx.lineTo(footX, footY);
      ctx.stroke();

      // Приглушённый хитиновый рельеф по центру бедра и голени
      ctx.strokeStyle = reliefColor;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(hipWorld.x, hipWorld.y);
      ctx.lineTo(joint.jointX, joint.jointY);
      ctx.lineTo(ankleX, ankleY);
      ctx.stroke();

      // Суставные узлы (колено и маленькая щиколотка)
      ctx.fillStyle = darkOutline;
      ctx.beginPath();
      ctx.arc(joint.jointX, joint.jointY, 1.95, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = kneeFill;
      ctx.beginPath();
      ctx.arc(joint.jointX, joint.jointY, 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = ankleFill;
      ctx.beginPath();
      ctx.arc(ankleX, ankleY, 1.05, 0, Math.PI * 2);
      ctx.fill();

      // Маленькие искривления-шипы на бёдрах/голенях и пара коготков на кончике лапки
      if (drawFineBodyDetails) {
        for (const th of leg.thorns) {
          const ax = th.seg === 1 ? hipWorld.x : joint.jointX;
          const ay = th.seg === 1 ? hipWorld.y : joint.jointY;
          const bx = th.seg === 1 ? joint.jointX : ankleX;
          const by = th.seg === 1 ? joint.jointY : ankleY;
          const sx = lerp(ax, bx, th.t);
          const sy = lerp(ay, by, th.t);
          const segDx = bx - ax;
          const segDy = by - ay;
          const segLen = Math.hypot(segDx, segDy) || 1;
          const nx = (-segDy / segLen) * th.dir;
          const ny = (segDx / segLen) * th.dir;
          const tx = sx + nx * th.size + (segDx / segLen) * 1.4;
          const ty = sy + ny * th.size + (segDy / segLen) * 1.4;

          ctx.fillStyle = th.seg === 1 ? thornFill1 : thornFill2;
          ctx.beginPath();
          ctx.moveTo(sx - (segDx / segLen) * 1.8, sy - (segDy / segLen) * 1.8);
          ctx.lineTo(tx, ty);
          ctx.lineTo(sx + (segDx / segLen) * 1.8, sy + (segDy / segLen) * 1.8);
          ctx.closePath();
          ctx.fill();
        }

        // Пара острых коготков на конце лапки
        const footAng = Math.atan2(footY - ankleY, footX - ankleX);
        const clawLen = 3.6;
        ctx.strokeStyle = clawStroke;
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        ctx.moveTo(footX, footY);
        ctx.lineTo(footX + Math.cos(footAng - 0.5) * clawLen, footY + Math.sin(footAng - 0.5) * clawLen);
        ctx.moveTo(footX, footY);
        ctx.lineTo(footX + Math.cos(footAng + 0.5) * clawLen, footY + Math.sin(footAng + 0.5) * clawLen);
        ctx.stroke();
      }
    }

    // 2. Корпус, кора, шипы, вытянутая мордочка и рожки (вперёд по +Y)
    ctx.translate(bodyX, bodyY);
    ctx.rotate(this.heading - Math.PI * 0.5);
    ctx.scale(sc, sc);

    // Единый силуэт туловища и сужающегося хвоста без шва и наложения
    ctx.fillStyle = this._bodyTailGrad;
    ctx.beginPath();
    ctx.moveTo(0, 28.5);
    ctx.bezierCurveTo(-5.8, 28.5, -9.4, 20.0, -9.4, 7.0);
    ctx.bezierCurveTo(-9.4, -7.0, -7.2, -24.0, -3.4, -42.0);
    ctx.quadraticCurveTo(0, -46.0, 3.4, -42.0);
    ctx.bezierCurveTo(7.2, -24.0, 9.4, -7.0, 9.4, 7.0);
    ctx.bezierCurveTo(9.4, 20.0, 5.8, 28.5, 0, 28.5);
    ctx.closePath();
    ctx.fill();

    // Фактура коры: продольные волокна и тёмные трещинки (2 общих вызова вместо 11)
    if (drawFineBodyDetails && this.barkRidges.length > 0) {
      ctx.strokeStyle = hslToString(bodyBaseH + 10, bodyBaseS * 0.75, clamp(bodyLightL + 9, 14, 42), 0.42);
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (let i = 0; i < this.barkRidges.length; i += 1) {
        const r = this.barkRidges[i];
        if (!r.isLight) continue;
        ctx.moveTo(r.x1, r.y1);
        ctx.quadraticCurveTo(r.cx, r.cy, r.x2, r.y2);
      }
      ctx.stroke();

      ctx.strokeStyle = hslToString(bodyBaseH - 6, bodyBaseS * 0.9, Math.max(4, bodyBaseL - 6), 0.44);
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      for (let i = 0; i < this.barkRidges.length; i += 1) {
        const r = this.barkRidges[i];
        if (r.isLight) continue;
        ctx.moveTo(r.x1, r.y1);
        ctx.quadraticCurveTo(r.cx, r.cy, r.x2, r.y2);
      }
      ctx.stroke();
    }

    // Острые хитиновые шипы по бокам и спине (2 общих вызова вместо 23)
    if (this.bodySpikes.length > 0) {
      ctx.fillStyle = hslToString(bodyBaseH + 4, bodyBaseS * 0.85, clamp(bodyLightL + 2, 8, 38), 0.94);
      ctx.beginPath();
      for (let i = 0; i < this.bodySpikes.length; i += 1) {
        const sp = this.bodySpikes[i];
        if (sp.isDorsal) continue;
        const tipX = sp.baseX + sp.side * sp.len;
        const tipY = sp.baseY + sp.tilt * sp.len;
        ctx.moveTo(sp.baseX, sp.baseY + sp.width * 0.5);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(sp.baseX, sp.baseY - sp.width * 0.5);
        ctx.closePath();
      }
      ctx.fill();

      if (drawFineBodyDetails) {
        ctx.fillStyle = hslToString(bodyBaseH + 4, bodyBaseS * 0.85, clamp(bodyLightL + 9, 8, 38), 0.82);
        ctx.beginPath();
        for (let i = 0; i < this.bodySpikes.length; i += 1) {
          const sp = this.bodySpikes[i];
          if (!sp.isDorsal) continue;
          const tipX = sp.baseX + sp.side * sp.len;
          const tipY = sp.baseY + sp.tilt * sp.len;
          ctx.moveTo(sp.baseX, sp.baseY + sp.width * 0.5);
          ctx.lineTo(tipX, tipY);
          ctx.lineTo(sp.baseX, sp.baseY - sp.width * 0.5);
          ctx.closePath();
        }
        ctx.fill();
      }
    }

    // Продольная бороздка
    ctx.strokeStyle = hslToString(bodyBaseH, bodyBaseS, Math.max(5, bodyBaseL - 4), 0.72);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(0, 25);
    ctx.stroke();

    // Вытянутая мордочка (+Y)
    ctx.fillStyle = this._headGrad;
    ctx.strokeStyle = hslToString(bodyBaseH - 6, bodyBaseS * 0.9, Math.max(4, bodyBaseL - 5), 0.65);
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(-6.2, 26);
    ctx.quadraticCurveTo(-7.2, 33, -4.4, 41.5);
    ctx.quadraticCurveTo(0, 45.2, 4.4, 41.5);
    ctx.quadraticCurveTo(7.2, 33, 6.2, 26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Фактура коры, стык шеи и мелкие хитиновые щитки на голове
    if (drawFineBodyDetails) {
      // Тёмные бороздки и шов сочленения с телом
      ctx.strokeStyle = hslToString(bodyBaseH - 6, bodyBaseS * 0.9, Math.max(4, bodyBaseL - 6), 0.58);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      // Шов у основания головы
      ctx.moveTo(-5.6, 26.8);
      ctx.quadraticCurveTo(0, 28.4, 5.6, 26.8);
      // Центральная бороздка
      ctx.moveTo(0, 28.2);
      ctx.lineTo(0, 42.4);
      // Боковые волокна коры
      ctx.moveTo(-2.3, 28.6);
      ctx.quadraticCurveTo(-2.9, 34.0, -1.8, 40.6);
      ctx.moveTo(2.3, 28.6);
      ctx.quadraticCurveTo(2.9, 34.0, 1.8, 40.6);
      // Надбровные складки у глаз
      ctx.moveTo(-4.8, 31.8);
      ctx.quadraticCurveTo(-4.0, 35.0, -4.2, 38.4);
      ctx.moveTo(4.8, 31.8);
      ctx.quadraticCurveTo(4.0, 35.0, 4.2, 38.4);
      ctx.stroke();

      // Светлые рельефные гребни
      ctx.strokeStyle = hslToString(bodyBaseH + 10, bodyBaseS * 0.75, clamp(bodyLightL + 9, 14, 44), 0.42);
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(0.45, 29.0);
      ctx.lineTo(0.45, 41.4);
      ctx.moveTo(-1.8, 29.8);
      ctx.quadraticCurveTo(-2.3, 34.2, -1.4, 39.2);
      ctx.moveTo(1.8, 29.8);
      ctx.quadraticCurveTo(2.3, 34.2, 1.4, 39.2);
      ctx.stroke();

      // Пара мелких спинных шипиков-гребешков на темени
      ctx.fillStyle = hslToString(bodyBaseH + 4, bodyBaseS * 0.85, clamp(bodyLightL + 7, 12, 40), 0.86);
      ctx.beginPath();
      ctx.moveTo(-1.1, 31.0);
      ctx.lineTo(0, 28.2);
      ctx.lineTo(1.1, 31.0);
      ctx.closePath();
      ctx.moveTo(-0.9, 35.6);
      ctx.lineTo(0, 33.4);
      ctx.lineTo(0.9, 35.6);
      ctx.closePath();
      ctx.fill();
    }

    // Маленькие рожки от головы, загнутые назад в сторону тельца
    ctx.fillStyle = hslToString(bodyBaseH + 2, bodyBaseS * 0.9, clamp(bodyLightL + 6, 12, 38));
    ctx.strokeStyle = hslToString(bodyBaseH - 6, bodyBaseS * 0.9, Math.max(4, bodyBaseL - 6), 0.62);
    ctx.lineWidth = 0.6;
    // Левый рожок
    ctx.beginPath();
    ctx.moveTo(-4.0, 31.5);
    ctx.quadraticCurveTo(-8.8, 28.5, -10.2, 23.0);
    ctx.quadraticCurveTo(-6.4, 26.8, -5.2, 28.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Правый рожок
    ctx.beginPath();
    ctx.moveTo(4.0, 31.5);
    ctx.quadraticCurveTo(8.8, 28.5, 10.2, 23.0);
    ctx.quadraticCurveTo(6.4, 26.8, 5.2, 28.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Два глаза без зрачков, смещённые на самые края мордочки
    ctx.fillStyle = hslToString(144, 34, lerp(58, 72, act), 0.92);
    ctx.strokeStyle = hslToString(bodyBaseH - 6, bodyBaseS * 0.9, Math.max(3, bodyBaseL - 7), 0.72);
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.ellipse(-6.1, 35.0, 1.8, 2.7, -0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(6.1, 35.0, 1.8, 2.7, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Крошечный блик на глазах и основания усиков
    if (drawFineBodyDetails) {
      ctx.fillStyle = 'rgba(230, 248, 238, 0.42)';
      ctx.beginPath();
      ctx.arc(-6.4, 34.1, 0.48, 0, Math.PI * 2);
      ctx.moveTo(6.4 + 0.48, 34.1);
      ctx.arc(6.4, 34.1, 0.48, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = hslToString(bodyBaseH - 6, bodyBaseS * 0.9, Math.max(4, bodyBaseL - 5), 0.85);
      ctx.beginPath();
      ctx.arc(-2.6, 42.5, 0.95, 0, Math.PI * 2);
      ctx.moveTo(2.6 + 0.95, 42.5);
      ctx.arc(2.6, 42.5, 0.95, 0, Math.PI * 2);
      ctx.fill();
    }

    // Длинные усики
    const antSwing = Math.sin(this.antennaPhase) * 0.22 * (1 - this.deepHideBlend * 0.85);
    ctx.strokeStyle = hslToString(bodyBaseH - 6, 26, lerp(24, 34, act));
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-2.6, 42.5);
    ctx.quadraticCurveTo(-9.0 + antSwing * 14, 51, -13.0 + antSwing * 20, 58);
    ctx.moveTo(2.6, 42.5);
    ctx.quadraticCurveTo(9.0 - antSwing * 14, 51, 13.0 - antSwing * 20, 58);
    ctx.stroke();

    // 3. Друза кристаллов и полусфера — ВСЕГДА с полной яркостью, даже в долгом исчезновении
    ctx.globalAlpha = 1.0;

    // Полукруглая основа-полусфера — точно повторяет тон и прозрачность основания друзы
    const domeAlpha = clamp((1 - this.bodyOpacity) / 0.65, 0, 1);
    const isSpooked = this.state === 'walk_fast' ? 1 : 0;

    if (domeAlpha > 0.02) {
      ctx.save();
      ctx.translate(0, -25);

      const baseSprite = getCrystalHaloSprite(154, 4, 34);
      if (baseSprite) {
        ctx.globalAlpha = 0.30 * domeAlpha;
        ctx.drawImage(baseSprite, -13.5, -14.5, 27, 27);
      }

      for (const c of this.crystalCluster) {
        const b = clamp(c.absorbBlend, 0, 1);
        const glowAlpha = clamp(c.glow, 0.16, 0.95);
        const charge = clamp(Math.max(b, isSpooked, (glowAlpha - 0.25) * 1.45), 0, 1);

        const curHue = lerpHue(c.baseHue, c.absorbedHue, b);
        const baseSat = lerp(4, c.absorbedSat ?? 78, b);
        const baseLit = lerp(42, c.absorbedLit ?? 56, b);

        const spotX = c.attachX * 1.15;
        const spotAlpha = lerp(0.16, 0.42, charge) * domeAlpha;
        const spotSprite = getCrystalHaloSprite(curHue, baseSat, Math.max(3, baseLit - 6));
        if (spotSprite) {
          ctx.globalAlpha = spotAlpha;
          ctx.drawImage(spotSprite, spotX - 12.5, -12.5, 25, 25);
        }
      }
      ctx.globalAlpha = 1.0;

      ctx.restore();
     // Единое скруглённое основание друзы в полной маскировке:
    // дуга точно стыкуется с внешними гранями крайних кристаллов
    const hideMask = clamp((0.28 - this.bodyOpacity) / 0.22, 0, 1);
    if (hideMask > 0.02 && this.crystalCluster.length >= 2) {
      const first = this.crystalCluster[0];
      const last = this.crystalCluster[this.crystalCluster.length - 1];

      const rotL = first.angleOffset + Math.sin(first.swayPhase) * 0.025;
      const lx = -first.width * 0.5 * 0.96;
      const ly = -6;
      const leftX = first.attachX + lx * Math.cos(rotL) - ly * Math.sin(rotL);
      const leftY = first.attachY + lx * Math.sin(rotL) + ly * Math.cos(rotL);

      const rotR = last.angleOffset + Math.sin(last.swayPhase) * 0.025;
      const rx = last.width * 0.5 * 0.96;
      const ry = -6;
      const rightX = last.attachX + rx * Math.cos(rotR) - ry * Math.sin(rotR);
      const rightY = last.attachY + rx * Math.sin(rotR) + ry * Math.cos(rotR);

      const midX = (leftX + rightX) * 0.5;
      const bottomY = Math.max(leftY, rightY) + 12.5;

      // Мягкая дымчатая заливка донышка друзы (с кэшированием градиента)
        const topY = Math.min(leftY, rightY);
        const capKey = `${Math.round(hideMask * 25)}_${Math.round(topY)}_${Math.round(bottomY)}`;
        if (this._capGradKey !== capKey || !this._capGrad) {
          const capGrad = ctx.createLinearGradient(midX, topY, midX, bottomY);
          capGrad.addColorStop(0, hslToString(154, 5, 36, 0.06 * hideMask));
          capGrad.addColorStop(1, hslToString(154, 4, 24, 0.32 * hideMask));
          this._capGrad = capGrad;
          this._capGradKey = capKey;
        }
        ctx.fillStyle = this._capGrad;
      ctx.beginPath();
      ctx.moveTo(leftX, leftY);
      ctx.quadraticCurveTo(midX, bottomY, rightX, rightY);
      ctx.closePath();
      ctx.fill();

      // Контурная линия, плавно соединяющая внешние грани крайних кристаллов
      ctx.strokeStyle = hslToString(154, 8, 64, 0.32 * hideMask);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(leftX, leftY);
      ctx.quadraticCurveTo(midX, bottomY, rightX, rightY);
      ctx.stroke();
    }
  }

    for (const c of this.crystalCluster) {
      ctx.save();
      ctx.translate(c.attachX, c.attachY);
      ctx.rotate(c.angleOffset + Math.sin(c.swayPhase) * 0.025);

      const b = clamp(c.absorbBlend, 0, 1);
      const glowAlpha = clamp(c.glow, 0.16, 0.95);
      // Наполненность: 0 в спокойном сером состоянии, до 1 при свете светлячка/моли или испуге
      const charge = clamp(Math.max(b, isSpooked, (glowAlpha - 0.25) * 1.45), 0, 1);

      const curHue = lerpHue(c.baseHue, c.absorbedHue, b);
      const baseSat = lerp(4, c.absorbedSat ?? 78, b); // в покое дымчато-серый
      const baseLit = lerp(42, c.absorbedLit ?? 56, b);

      // Мягкое свечение (почти невесомое в покое; точно следует насыщенности/светлоте кристалла)
      const haloR = c.length * (0.64 + glowAlpha * 0.42);
      const haloAlpha = clamp(glowAlpha * (0.10 + charge * 0.34), 0, 1);
      const haloSprite = haloAlpha > 0.005 ? getCrystalHaloSprite(curHue, baseSat, clamp(baseLit + 8, 12, 92)) : null;
      if (haloSprite) {
        const prevAlpha = ctx.globalAlpha;
        ctx.globalAlpha = prevAlpha * haloAlpha;
        ctx.drawImage(haloSprite, -haloR, -c.length * 0.48 - haloR, haloR * 2, haloR * 2);
        ctx.globalAlpha = prevAlpha;
      }

      const hw = c.width * 0.5;
      const tipY = -c.length;
      const rootY = 6.5; // плавное углубление основания в друзу (вместо плоского среза)
      const ridgeX = c.facetSplit * c.width;

      const bodyAlpha = lerp(0.36, 0.66, charge);
      const tipAlpha = lerp(0.48, 0.78, charge);

      const gradKey = `${Math.round(curHue / 3)}_${Math.round(baseSat / 4)}_${Math.round(baseLit / 3)}_${Math.round(charge * 20)}`;
      if (c._gradKey !== gradKey || !c._leftGrad || !c._rightGrad) {
        const leftGrad = ctx.createLinearGradient(0, rootY, 0, tipY);
        leftGrad.addColorStop(0, hslToString(curHue, baseSat, Math.max(3, baseLit - 10), 0.04));
        leftGrad.addColorStop(0.24, hslToString(curHue, baseSat, Math.max(3, baseLit - 5), bodyAlpha));
        leftGrad.addColorStop(1, hslToString(curHue + 6, baseSat + 6, baseLit + 14, tipAlpha));

        const rightGrad = ctx.createLinearGradient(0, rootY, 0, tipY);
        rightGrad.addColorStop(0, hslToString(curHue, baseSat * 0.85, Math.max(2, baseLit - 16), 0.04));
        rightGrad.addColorStop(0.24, hslToString(curHue, baseSat * 0.85, Math.max(2, baseLit - 12), bodyAlpha + 0.04));
        rightGrad.addColorStop(1, hslToString(curHue - 4, baseSat, baseLit + 2, tipAlpha));

        c._leftGrad = leftGrad;
        c._rightGrad = rightGrad;
        c._gradKey = gradKey;
      }

      // Левая грань с мягким растворением у основания
      ctx.fillStyle = c._leftGrad;
      ctx.beginPath();
      ctx.moveTo(-hw * 0.76, rootY * 0.4);
      ctx.lineTo(-hw, -2);
      ctx.lineTo(-hw * 0.82, -c.length * 0.72);
      ctx.lineTo(0, tipY);
      ctx.lineTo(ridgeX, -c.length * 0.28);
      ctx.lineTo(ridgeX * 0.65, rootY);
      ctx.closePath();
      ctx.fill();

      // Правая грань с мягким растворением у основания
      ctx.fillStyle = c._rightGrad;
      
      ctx.beginPath();
      ctx.moveTo(ridgeX * 0.65, rootY);
      ctx.lineTo(ridgeX, -c.length * 0.28);
      ctx.lineTo(0, tipY);
      ctx.lineTo(hw * 0.82, -c.length * 0.72);
      ctx.lineTo(hw, -2);
      ctx.lineTo(hw * 0.76, rootY * 0.4);
      ctx.closePath();
      ctx.fill();

      // Тонкие грани кристалла (начинаем чуть выше основания, чтобы не было «обрубка»)
      const ridgeAlpha = lerp(0.26, 0.60, charge);
      ctx.strokeStyle = hslToString(curHue, Math.min(baseSat, 82), clamp(baseLit + 26, 34, 96), ridgeAlpha);
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(ridgeX, -6);
      ctx.lineTo(0, tipY);
      ctx.stroke();

      const edgeAlpha = lerp(0.30, 0.62, charge);
      ctx.strokeStyle = hslToString(curHue, Math.min(baseSat, 64), clamp(baseLit + 20, 28, 92), edgeAlpha);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-hw * 0.96, -6);
      ctx.lineTo(-hw * 0.82, -c.length * 0.72);
      ctx.lineTo(0, tipY);
      ctx.lineTo(hw * 0.82, -c.length * 0.72);
      ctx.lineTo(hw * 0.96, -6);
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();
  }
}

module.exports = StickInsect;