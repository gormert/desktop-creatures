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

class StickInsect {
  constructor(boundsWidth = 1280, boundsHeight = 720, options = {}) {
    this.id = 'stick_insect';
    this.margin = options.margin ?? 72;
    this.hitRadius = options.hitRadius ?? 64;

    // Малоактивный, массивный и неторопливый темперамент
    this.activityLevel = clamp(options.activityLevel ?? 0.22, 0.05, 0.55);
    this.vigilanceLevel = clamp(options.vigilanceLevel ?? 0.65, 0.1, 1.0);
    this.activityBlend = this.activityLevel;
    this.idleBlend = 0;
    this.bodyOpacity = 1.0;

    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    this.x = options.x ?? randomBetween(this.margin + 40, w - this.margin - 40);
    this.y = options.y ?? randomBetween(this.margin + 40, h - this.margin - 40);
    this.heading = options.heading ?? -Math.PI * 0.5;
    this.turnRateActual = 0;
    this.avoidWebDir = 0;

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

    // Покачивание массивного корпуса и фаза «тяги» лап
    this.bodySurgeOffset = 0;
    this.bodySwayOffset = 0;
    this.bodySurgePhase = randomBetween(0, Math.PI * 2);
    this.pullCyclePhase = randomBetween(0, Math.PI * 2);

    this.targetX = this.x;
    this.targetY = this.y;
    this.time = randomBetween(0, 20);
    this.antennaPhase = randomBetween(0, Math.PI * 2);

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
    this.lightAbsorbCooldown = 0;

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
        absorbBlend: 0,
        absorbHoldTimer: 0,
        glow: randomBetween(0.18, 0.28),
        targetGlow: 0.22,
        swayPhase: randomBetween(0, Math.PI * 2)
      });
    }

    return crystals;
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

  computeIdealFoot(cfg, cx, cy, heading, stridePush = 0, individualOffset = 0, hideBlend = 0) {
    const spread = lerp(cfg.spreadOut, cfg.hideSpread, hideBlend);
    const fwd = lerp(cfg.forwardPull, cfg.hideForward, hideBlend);
    const lx = cfg.hipX + cfg.side * spread + individualOffset * (1 - hideBlend * 0.8);
    const ly = cfg.hipY + fwd + stridePush * (1 - hideBlend) + individualOffset * 0.4 * (1 - hideBlend);
    return this.localToWorld(lx, ly, cx, cy, heading);
  }

  snapLegsToCurrentPose() {
    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const ideal = this.computeIdealFoot(this.legConfigs[i], this.x, this.y, this.heading, 0, 0, this.deepHideBlend);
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
    this.exitTargetX = clamp(this.x + randomBetween(-100, 100), this.margin, maxW);
    this.exitTargetY = h + 135;
    this.state = 'walk_slow';
  }

  collectWebZones(context = {}) {
    const zones = [];
    const gs = context.gentleSpider;
    if (gs && !gs.exitComplete && gs.cornerWeb && (gs.cornerWeb.progress ?? 0) > 0.15) {
      const cw = gs.cornerWeb;
      const activeReach = (cw.reach ?? 215) * (0.2 + 0.8 * clamp(cw.progress ?? 1, 0, 1));
      zones.push({ x: cw.x ?? 0, y: cw.y ?? 0, radius: activeReach });
    }
    if (Array.isArray(context.createdWebs)) {
      for (const w of context.createdWebs) {
        if (w && typeof w.x === 'number' && typeof w.y === 'number') {
          zones.push({ x: w.x, y: w.y, radius: w.radius ?? 90 });
        }
      }
    }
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
      const spread = attempt < 8 ? 1.25 : Math.PI;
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
    return Math.hypot(px - this.x, py - this.y) <= this.hitRadius;
  }

  toggleClicked(boundsWidth = 1280, boundsHeight = 720) {
    if (this.isEntering || this.isExiting || this.exitComplete) return;
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    this.state = 'walk_fast';
    this.fastSprintTimer = 3.2;
    this.stateTimer = 3.2;
    this.pickNextTarget(w, h);

    for (const c of this.crystalCluster) {
      c.targetGlow = clamp(c.glow + 0.45, 0.38, 0.95);
      c.absorbHoldTimer = Math.max(c.absorbHoldTimer, 1.8);
    }
  }

  updateFireflyCrystalReaction(dt, fireflies) {
    if (this.lightAbsorbCooldown > 0) {
      this.lightAbsorbCooldown = Math.max(0, this.lightAbsorbCooldown - dt);
    }

    if (Array.isArray(fireflies) && this.lightAbsorbCooldown <= 0) {
      const nearby = fireflies
        .filter((f) => f && !f.isHidden && !f.isConsumed && Math.hypot(f.x - this.x, f.y - this.y) <= 155)
        .slice(0, 3);

      if (nearby.length > 0) {
        this.lightAbsorbCooldown = randomBetween(0.7, 1.3);
        const startOffset = Math.floor(Math.random() * this.crystalCluster.length);
        nearby.forEach((f, idx) => {
          const crystal = this.crystalCluster[(startOffset + idx) % this.crystalCluster.length];
          if (crystal && typeof f.hue === 'number') {
            crystal.absorbedHue = f.hue;
            crystal.absorbHoldTimer = randomBetween(3.2, 5.6);
            crystal.targetGlow = clamp(0.65 + randomBetween(0.08, 0.28), 0.58, 0.95);
          }
        });
      }
    }

    for (const c of this.crystalCluster) {
      c.swayPhase += dt * (this.state === 'walk_fast' ? 4.8 : 1.7);

      if (c.absorbHoldTimer > 0) {
        c.absorbHoldTimer = Math.max(0, c.absorbHoldTimer - dt);
        c.absorbBlend = lerp(c.absorbBlend, 1.0, Math.min(1, dt * 3.8));
      } else {
        c.absorbBlend = lerp(c.absorbBlend, 0.0, Math.min(1, dt * 1.15));
        c.targetGlow = lerp(c.targetGlow, 0.22, Math.min(1, dt * 1.1));
      }

      c.glow = lerp(c.glow, c.targetGlow, Math.min(1, dt * 3.5));
    }
  }

  moveToward(destX, destY, speed, dt, boundsWidth, boundsHeight, turnSpeed = 2.8, allowEdge = false, webZones = []) {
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

      for (const z of webZones) {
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
          steerX = dirX + (tx * 1.15 + nx * 0.9) * strength;
          steerY = dirY + (ty * 1.15 + ny * 0.9) * strength;

          if (Math.hypot(this.targetX - z.x, this.targetY - z.y) < safeR) {
            this.pickNextTarget(w, h, webZones);
          }
          break;
        }
      }
    }

    if (!blocked) {
      this.avoidWebDir = 0;
    }

    const moveDist = Math.hypot(steerX, steerY);
    const prevHeading = this.heading;

    if (moveDist > 0.001 && dist > 2) {
      const desired = Math.atan2(steerY, steerX);
      const diff = normalizeAngle(desired - this.heading);
      this.heading = normalizeAngle(this.heading + diff * Math.min(1, turnSpeed * dt));

      const step = Math.min(dist, speed * dt);
      this.x = clamp(this.x + Math.cos(this.heading) * step, minX, maxX);
      this.y = clamp(this.y + Math.sin(this.heading) * step, minY, maxY);
    }

    const deltaAngle = Math.abs(normalizeAngle(this.heading - prevHeading));
    this.turnRateActual = dt > 0 ? deltaAngle / dt : 0;
    return dist;
  }

  updateLegPhysics(dt, speedMag) {
    const isFast = this.state === 'walk_fast';
    const isWary = this.state === 'walk_wary';
    const isDeepHide = this.state === 'deep_hide';
    const isMoving = speedMag > 1.2 && !isDeepHide;

    // В долгом исчезновении лапы плавно вытягиваются в маскировочную позу
    if (isDeepHide) {
      for (let i = 0; i < this.legConfigs.length; i += 1) {
        const cfg = this.legConfigs[i];
        const leg = this.legs[i];
        const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, 0, 0, this.deepHideBlend);
        leg.stepping = false;
        leg.urgent = false;
        leg.liftHeight = lerp(leg.liftHeight, 0, Math.min(1, dt * 6));
        leg.footX = lerp(leg.footX, ideal.x, Math.min(1, dt * 2.4));
        leg.footY = lerp(leg.footY, ideal.y, Math.min(1, dt * 2.4));
      }
      return;
    }

    if (isMoving) {
      this.pullCyclePhase += dt * (isFast ? 9.8 : isWary ? 4.2 : 2.9);
    }
    const activeGroup = Math.sin(this.pullCyclePhase) >= 0 ? 0 : 1;

    let airborneCount = this.legs.filter((l) => l.stepping).length;
    const maxAirborne = isFast ? 3 : 2;

    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];
      const hipWorld = this.localToWorld(cfg.hipX, cfg.hipY, this.x, this.y, this.heading);
      const maxReach = (cfg.seg1 + cfg.seg2) * 0.96;

      const driftAmp = isMoving ? (isFast ? 6.0 : 2.4) : 1.0;
      const individualDrift =
        Math.sin(this.time * cfg.freq + cfg.phase) * driftAmp +
        Math.cos(this.time * (cfg.freq * 0.6) + cfg.phase * 1.4) * (isMoving ? 1.5 : 0.4);

      const stridePush = isMoving ? (isFast ? 22 : isWary ? 15 : 17) : 0;
      const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, stridePush, individualDrift, this.deepHideBlend);

      if (leg.stepping) {
        const rateMul = leg.urgent ? 3.2 : isFast ? 2.75 : isWary ? 1.2 : 0.96;
        leg.stepProgress = Math.min(1, leg.stepProgress + dt * cfg.stepRate * rateMul);
        const p = leg.stepProgress;
        const smooth = isFast
          ? 1 - Math.pow(1 - p, 2.4)
          : p * p * (3 - 2 * p);
        const arc = Math.sin(p * Math.PI) * leg.arcSide;
        const perpX = -Math.sin(this.heading) * arc;
        const perpY = Math.cos(this.heading) * arc;

        leg.goalX = lerp(leg.goalX, ideal.x, Math.min(1, dt * (isFast ? 10 : 6)));
        leg.goalY = lerp(leg.goalY, ideal.y, Math.min(1, dt * (isFast ? 10 : 6)));

        leg.footX = leg.startX + (leg.goalX - leg.startX) * smooth + perpX;
        leg.footY = leg.startY + (leg.goalY - leg.startY) * smooth + perpY;
        leg.liftHeight = Math.sin(p * Math.PI) * (isFast ? 15.0 : isWary ? 7.8 : 6.2);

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
        const isOverstretched = hipToFoot > maxReach;
        const threshold = isFast ? 24 : isWary ? 32 : cfg.stepThreshold;
        const groupReady = cfg.pairGroup === activeGroup || drift > threshold * 1.3;

        if (isOverstretched || (drift > threshold && groupReady && airborneCount < maxAirborne)) {
          leg.stepping = true;
          leg.urgent = isOverstretched;
          leg.stepProgress = 0;
          leg.startX = leg.footX;
          leg.startY = leg.footY;
          leg.goalX = ideal.x;
          leg.goalY = ideal.y;
          leg.arcSide = cfg.side * (isFast ? 8.5 : 6.2);
          airborneCount += 1;
        }
      }
    }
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

    const w = Math.max(240, boundsWidth || context.boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || context.boundsHeight || 720);
    this.idleBlend = context.idleBlend || 0;
    const webZones = this.collectWebZones(context);
    const otherSticks = Array.isArray(context.stickInsects)
      ? context.stickInsects.filter((s) => s && s !== this && !s.exitComplete && !s.isEntering && !s.isExiting)
      : [];
    const avoidZones = [
      ...webZones,
      ...otherSticks.map((s) => ({ x: s.x, y: s.y, radius: 58 }))
    ];
    const oldX = this.x;
    const oldY = this.y;

    this.antennaPhase += dt * (this.state === 'walk_fast' ? 6.2 : 1.9);

    if (this.isEntering) {
      this.bodyOpacity = lerp(this.bodyOpacity, 1.0, Math.min(1, dt * 3));
      this.deepHideBlend = lerp(this.deepHideBlend, 0, Math.min(1, dt * 3));
      this.time += dt * 0.9;
      this.activityBlend = lerp(this.activityBlend, 0.35, Math.min(1, dt * 3));
      const dist = this.moveToward(this.targetX, this.targetY, 34, dt, w, h, 3.2, true);
      if (dist <= 12) {
        this.isEntering = false;
        this.chooseAutonomousState(w, h, avoidZones);
      }
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateLegPhysics(dt, speedMag);
      this.updateFireflyCrystalReaction(dt, context.fireflies || null);
      return;
    }

    if (this.isExiting) {
      this.bodyOpacity = lerp(this.bodyOpacity, 1.0, Math.min(1, dt * 3));
      this.deepHideBlend = lerp(this.deepHideBlend, 0, Math.min(1, dt * 3));
      this.time += dt * 1.1;
      this.activityBlend = lerp(this.activityBlend, 0.25, Math.min(1, dt * 3));
      const dist = this.moveToward(this.exitTargetX ?? this.x, this.exitTargetY ?? h + 135, 46, dt, w, h, 3.8, true);
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateLegPhysics(dt, speedMag);
      if (dist <= 12 || this.y > h + 120) {
        this.isExiting = false;
        this.exitComplete = true;
      }
      return;
    }

    this.stateTimer -= dt;

    // Плавная полупрозрачность: в обычном покое 0.35, в долгом исчезновении почти невидим (0.06)
    const targetOpacity = this.state === 'deep_hide' ? 0.06 : this.state === 'idle' ? 0.35 : 1.0;
    const opacityRate = this.state === 'deep_hide' ? 0.75 : this.state === 'idle' ? 0.9 : 3.4;
    this.bodyOpacity = lerp(this.bodyOpacity, targetOpacity, Math.min(1, dt * opacityRate));

    const targetHideBlend = this.state === 'deep_hide' ? 1.0 : 0.0;
    this.deepHideBlend = lerp(this.deepHideBlend, targetHideBlend, Math.min(1, dt * (this.state === 'deep_hide' ? 1.6 : 4.2)));

    const pullFactor = 0.68 + 0.64 * Math.abs(Math.sin(this.pullCyclePhase));

    if (this.state === 'walk_fast') {
      this.fastSprintTimer = Math.max(0, this.fastSprintTimer - dt);
      this.activityBlend = lerp(this.activityBlend, 0.95, Math.min(1, dt * 5));
      this.time += dt * 2.4;

      const dist = this.moveToward(this.targetX, this.targetY, 108 * pullFactor, dt, w, h, 5.6, false, avoidZones);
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

      const dist = this.moveToward(this.targetX, this.targetY, 22 * pullFactor, dt, w, h, 2.5, false, avoidZones);
      if (dist <= 16) {
        this.state = 'deep_hide';
        this.stateTimer = randomBetween(240.0, 300.0); // 4–5 минут маскировки
      } else if (this.stateTimer <= 0) {
        this.chooseAutonomousState(w, h, avoidZones);
      }
    } else if (this.state === 'deep_hide') {
      this.activityBlend = lerp(this.activityBlend, 0.08, Math.min(1, dt * 2.0));
      this.time += dt * 0.25;
      this.bodySurgeOffset = lerp(this.bodySurgeOffset, 0, Math.min(1, dt * 3));
      this.bodySwayOffset = lerp(this.bodySwayOffset, 0, Math.min(1, dt * 3));

      // Плавно разворачиваемся головой вниз (Math.PI * 0.5), чтобы кристаллы смотрели вверх
      const desiredHeading = Math.PI * 0.5;
      const diff = normalizeAngle(desiredHeading - this.heading);
      this.heading = normalizeAngle(this.heading + diff * Math.min(1, dt * 1.8));
      this.turnRateActual = 0;

      // В спячке реагируем только на паутины (webZones), чтобы сородичи не будили
      if (this.isPointInWebZone(this.x, this.y, webZones, 30)) {
        this.state = 'walk_slow';
        this.stateTimer = 3.5;
        this.pickNextTarget(w, h, avoidZones);
      } else if (this.stateTimer <= 0) {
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
      const dist = this.moveToward(this.targetX, this.targetY, Math.max(8, effectiveSpeed), dt, w, h, 2.8, false, avoidZones);

      if (dist <= 12 || this.stateTimer <= 0) {
        this.chooseAutonomousState(w, h, avoidZones);
      }
    } else if (this.state === 'walk_slow') {
      this.activityBlend = lerp(this.activityBlend, clamp(this.activityLevel + 0.12, 0.15, 0.45), Math.min(1, dt * 2.5));
      this.time += dt * 0.62;
      this.bodySurgeOffset = lerp(this.bodySurgeOffset, Math.sin(this.pullCyclePhase * 2) * 2.6, Math.min(1, dt * 5));
      this.bodySwayOffset = lerp(this.bodySwayOffset, Math.sin(this.time * 1.4) * 1.8, Math.min(1, dt * 5));

      const dist = this.moveToward(this.targetX, this.targetY, 19 * pullFactor, dt, w, h, 2.2, false, avoidZones);
      if (dist <= 12 || this.stateTimer <= 0) {
        this.chooseAutonomousState(w, h, avoidZones);
      }
    } else {
      this.activityBlend = lerp(this.activityBlend, this.activityLevel * 0.55, Math.min(1, dt * 2.0));
      this.time += dt * 0.4;
      this.bodySurgeOffset = lerp(this.bodySurgeOffset, Math.sin(this.time * 1.1) * 1.2, Math.min(1, dt * 4));
      this.bodySwayOffset = lerp(this.bodySwayOffset, Math.cos(this.time * 0.9) * 1.4, Math.min(1, dt * 4));
      this.turnRateActual = 0;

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
    this.updateFireflyCrystalReaction(dt, context.fireflies || null);
  }

  draw(ctx, _options = {}) {
    if (this.exitComplete) return;
    const act = clamp(this.activityBlend, 0, 1);

    const bodyBaseH = lerp(152, 138, act);
    const bodyBaseS = lerp(24, 34, act);
    const bodyBaseL = lerp(11, 20, act);
    const bodyLightL = lerp(18, 30, act);

    const fwdX = Math.cos(this.heading);
    const fwdY = Math.sin(this.heading);
    const perpX = -fwdY;
    const perpY = fwdX;

    const bodyX = this.x + fwdX * this.bodySurgeOffset + perpX * this.bodySwayOffset;
    const bodyY = this.y + fwdY * this.bodySurgeOffset + perpY * this.bodySwayOffset;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Шесть длинных тонких лап с маленькими шипами-искривлениями
    ctx.globalAlpha = this.bodyOpacity;
    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];
      const hipWorld = this.localToWorld(cfg.hipX, cfg.hipY, bodyX, bodyY, this.heading);
      const footX = leg.footX;
      const footY = leg.footY - leg.liftHeight;

      const isRearLeg = cfg.forwardPull < 0;
      const bendSign = isRearLeg
        ? (cfg.side === 1 ? 1 : -1)
        : (cfg.side === 1 ? -1 : 1);
      const joint = solveJoint(hipWorld.x, hipWorld.y, footX, footY, cfg.seg1, cfg.seg2, bendSign);

      const legGrad = ctx.createLinearGradient(hipWorld.x, hipWorld.y, footX, footY);
      legGrad.addColorStop(0, hslToString(bodyBaseH - 4, 34, lerp(20, 30, act)));
      legGrad.addColorStop(0.45, hslToString(78, 28, lerp(21, 28, act)));
      legGrad.addColorStop(1, hslToString(28, 42, lerp(24, 32, act)));

      ctx.strokeStyle = 'rgba(14, 16, 13, 0.78)';
      ctx.lineWidth = 3.1;
      ctx.beginPath();
      ctx.moveTo(hipWorld.x, hipWorld.y);
      ctx.lineTo(joint.jointX, joint.jointY);
      ctx.lineTo(footX, footY);
      ctx.stroke();

      ctx.strokeStyle = legGrad;
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(hipWorld.x, hipWorld.y);
      ctx.lineTo(joint.jointX, joint.jointY);
      ctx.lineTo(footX, footY);
      ctx.stroke();

      // Маленькие искривления-шипы на сегментах лап
      for (const th of leg.thorns) {
        const ax = th.seg === 1 ? hipWorld.x : joint.jointX;
        const ay = th.seg === 1 ? hipWorld.y : joint.jointY;
        const bx = th.seg === 1 ? joint.jointX : footX;
        const by = th.seg === 1 ? joint.jointY : footY;
        const sx = lerp(ax, bx, th.t);
        const sy = lerp(ay, by, th.t);
        const segDx = bx - ax;
        const segDy = by - ay;
        const segLen = Math.hypot(segDx, segDy) || 1;
        const nx = (-segDy / segLen) * th.dir;
        const ny = (segDx / segLen) * th.dir;
        const tx = sx + nx * th.size + (segDx / segLen) * 1.4;
        const ty = sy + ny * th.size + (segDy / segLen) * 1.4;

        ctx.fillStyle = hslToString(th.seg === 1 ? bodyBaseH : 44, 32, lerp(22, 32, act));
        ctx.beginPath();
        ctx.moveTo(sx - (segDx / segLen) * 1.8, sy - (segDy / segLen) * 1.8);
        ctx.lineTo(tx, ty);
        ctx.lineTo(sx + (segDx / segLen) * 1.8, sy + (segDy / segLen) * 1.8);
        ctx.closePath();
        ctx.fill();
      }

      ctx.fillStyle = hslToString(64, 30, 34);
      ctx.beginPath();
      ctx.arc(joint.jointX, joint.jointY, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Корпус, кора, шипы, вытянутая мордочка и рожки (вперёд по +Y)
    ctx.translate(bodyX, bodyY);
    ctx.rotate(this.heading - Math.PI * 0.5);

    // Компактный сужающийся хвост — плавный переход в основание кристаллов
    const tailGrad = ctx.createLinearGradient(0, -44, 0, -10);
    tailGrad.addColorStop(0, hslToString(bodyBaseH + 6, bodyBaseS * 0.45, Math.max(8, bodyBaseL), 0.15));
    tailGrad.addColorStop(0.55, hslToString(bodyBaseH + 4, bodyBaseS * 0.75, bodyBaseL + 2, 0.85));
    tailGrad.addColorStop(1, hslToString(bodyBaseH, bodyBaseS, bodyLightL, 1));
    ctx.fillStyle = tailGrad;
    ctx.beginPath();
    ctx.moveTo(-8.4, -10);
    ctx.quadraticCurveTo(-6.6, -26, -3.4, -42);
    ctx.quadraticCurveTo(0, -46, 3.4, -42);
    ctx.quadraticCurveTo(6.6, -26, 8.4, -10);
    ctx.closePath();
    ctx.fill();

    // Продолговатое туловище
    const bodyGrad = ctx.createLinearGradient(0, -14, 0, 28);
    bodyGrad.addColorStop(0, hslToString(bodyBaseH, bodyBaseS, bodyBaseL));
    bodyGrad.addColorStop(0.55, hslToString(bodyBaseH + 6, bodyBaseS * 0.8, bodyLightL));
    bodyGrad.addColorStop(1, hslToString(bodyBaseH + 12, bodyBaseS * 0.65, bodyBaseL));
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, 7, 9.4, 21.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Фактура коры: продольные волокна и тёмные трещинки
    for (const r of this.barkRidges) {
      ctx.strokeStyle = r.isLight
        ? hslToString(bodyBaseH + 10, bodyBaseS * 0.75, clamp(bodyLightL + 9, 14, 42), r.alpha)
        : hslToString(bodyBaseH - 6, bodyBaseS * 0.9, Math.max(4, bodyBaseL - 6), r.alpha);
      ctx.lineWidth = r.isLight ? 0.85 : 1.05;
      ctx.beginPath();
      ctx.moveTo(r.x1, r.y1);
      ctx.quadraticCurveTo(r.cx, r.cy, r.x2, r.y2);
      ctx.stroke();
    }

    // Острые хитиновые шипы по бокам и спине
    for (const sp of this.bodySpikes) {
      const spikeL = clamp(bodyLightL + sp.shadeDelta, 8, 38);
      const tipX = sp.baseX + sp.side * sp.len;
      const tipY = sp.baseY + sp.tilt * sp.len;
      ctx.fillStyle = hslToString(bodyBaseH + 4, bodyBaseS * 0.85, spikeL, sp.isDorsal ? 0.82 : 0.94);
      ctx.beginPath();
      ctx.moveTo(sp.baseX, sp.baseY + sp.width * 0.5);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(sp.baseX, sp.baseY - sp.width * 0.5);
      ctx.closePath();
      ctx.fill();
    }

    // Продольная бороздка
    ctx.strokeStyle = hslToString(bodyBaseH, bodyBaseS, Math.max(5, bodyBaseL - 4), 0.72);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(0, 25);
    ctx.stroke();

    // Вытянутая мордочка (+Y)
    ctx.fillStyle = hslToString(bodyBaseH, bodyBaseS * 0.85, bodyLightL);
    ctx.beginPath();
    ctx.moveTo(-6.2, 26);
    ctx.quadraticCurveTo(-7.2, 33, -4.4, 41.5);
    ctx.quadraticCurveTo(0, 45.2, 4.4, 41.5);
    ctx.quadraticCurveTo(7.2, 33, 6.2, 26);
    ctx.closePath();
    ctx.fill();

    // Маленькие рожки от головы, загнутые назад в сторону тельца
    ctx.fillStyle = hslToString(bodyBaseH + 2, bodyBaseS * 0.9, clamp(bodyLightL + 6, 12, 38));
    // Левый рожок
    ctx.beginPath();
    ctx.moveTo(-4.0, 31.5);
    ctx.quadraticCurveTo(-8.8, 28.5, -10.2, 23.0);
    ctx.quadraticCurveTo(-6.4, 26.8, -5.2, 28.2);
    ctx.closePath();
    ctx.fill();
    // Правый рожок
    ctx.beginPath();
    ctx.moveTo(4.0, 31.5);
    ctx.quadraticCurveTo(8.8, 28.5, 10.2, 23.0);
    ctx.quadraticCurveTo(6.4, 26.8, 5.2, 28.2);
    ctx.closePath();
    ctx.fill();

    // Два глаза без зрачков, смещённые на самые края мордочки
    ctx.fillStyle = hslToString(144, 34, lerp(58, 72, act), 0.92);
    ctx.beginPath();
    ctx.ellipse(-6.1, 35.0, 1.8, 2.7, -0.22, 0, Math.PI * 2);
    ctx.ellipse(6.1, 35.0, 1.8, 2.7, 0.22, 0, Math.PI * 2);
    ctx.fill();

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

    // Полукруглая основа-полусфера, проявляющаяся в покое и долгом исчезновении
    const domeAlpha = clamp((1 - this.bodyOpacity) / 0.65, 0, 1);
    if (domeAlpha > 0.02) {
      const mainCrystal = this.crystalCluster.find((c) => c.isMain) || this.crystalCluster[0];
      const domeBlend = mainCrystal ? clamp(mainCrystal.absorbBlend, 0, 1) : 0;
      const domeHue = mainCrystal ? lerpHue(mainCrystal.baseHue, mainCrystal.absorbedHue, domeBlend) : 154;
      const domeSat = lerp(18, 62, domeBlend);
      const domeLit = lerp(26, 48, domeBlend);

      ctx.save();
      ctx.translate(0, -26);

      const domeGrad = ctx.createRadialGradient(-3, 2, 1.5, 0, 0, 14);
      domeGrad.addColorStop(0, `hsla(${domeHue}, ${domeSat + 12}%, ${domeLit + 18}%, ${0.65 * domeAlpha})`);
      domeGrad.addColorStop(0.6, `hsla(${domeHue}, ${domeSat}%, ${domeLit}%, ${0.50 * domeAlpha})`);
      domeGrad.addColorStop(1, `hsla(${domeHue}, ${domeSat}%, ${Math.max(10, domeLit - 14)}%, ${0.20 * domeAlpha})`);

      ctx.fillStyle = domeGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 12.5, 9.5, 0, 0, Math.PI);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `hsla(${domeHue}, ${lerp(28, 82, domeBlend)}%, ${lerp(66, 82, domeBlend)}%, ${0.62 * domeAlpha})`;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.ellipse(0, 0, 12.5, 9.5, 0, 0.08, Math.PI - 0.08);
      ctx.stroke();

      ctx.restore();
    }

    for (const c of this.crystalCluster) {
      ctx.save();
      ctx.translate(c.attachX, c.attachY);
      ctx.rotate(c.angleOffset + Math.sin(c.swayPhase) * 0.025);

      const b = clamp(c.absorbBlend, 0, 1);
      const glowAlpha = clamp(c.glow, 0.16, 0.95);
      const curHue = lerpHue(c.baseHue, c.absorbedHue, b);
      const baseSat = lerp(14, 78, b);
      const baseLit = lerp(28, 56, b);

      const haloR = c.length * (0.68 + glowAlpha * 0.45);
      const halo = ctx.createRadialGradient(0, -c.length * 0.5, 2, 0, -c.length * 0.5, haloR);
      halo.addColorStop(0, `hsla(${curHue}, ${lerp(28, 92, b)}%, ${lerp(44, 66, b)}%, ${glowAlpha * (0.22 + b * 0.28)})`);
      halo.addColorStop(1, `hsla(${curHue}, 75%, 50%, 0)`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, -c.length * 0.5, haloR, 0, Math.PI * 2);
      ctx.fill();

      const hw = c.width * 0.5;
      const tipY = -c.length;
      const ridgeX = c.facetSplit * c.width;

      const leftGrad = ctx.createLinearGradient(-hw, 0, ridgeX, tipY);
      leftGrad.addColorStop(0, `hsla(${curHue}, ${baseSat}%, ${baseLit - 6}%, ${0.36 + glowAlpha * 0.24})`);
      leftGrad.addColorStop(1, `hsla(${curHue + 6}, ${baseSat + 10}%, ${baseLit + 14}%, ${0.46 + glowAlpha * 0.28})`);

      ctx.fillStyle = leftGrad;
      ctx.beginPath();
      ctx.moveTo(-hw, 0);
      ctx.lineTo(-hw * 0.82, -c.length * 0.72);
      ctx.lineTo(0, tipY);
      ctx.lineTo(ridgeX, -c.length * 0.28);
      ctx.lineTo(ridgeX, 0);
      ctx.closePath();
      ctx.fill();

      const rightGrad = ctx.createLinearGradient(ridgeX, 0, hw, tipY);
      rightGrad.addColorStop(0, `hsla(${curHue}, ${baseSat * 0.85}%, ${baseLit - 14}%, ${0.42 + glowAlpha * 0.24})`);
      rightGrad.addColorStop(1, `hsla(${curHue - 4}, ${baseSat}%, ${baseLit + 2}%, ${0.48 + glowAlpha * 0.26})`);

      ctx.fillStyle = rightGrad;
      ctx.beginPath();
      ctx.moveTo(ridgeX, 0);
      ctx.lineTo(ridgeX, -c.length * 0.28);
      ctx.lineTo(0, tipY);
      ctx.lineTo(hw * 0.82, -c.length * 0.72);
      ctx.lineTo(hw, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `hsla(${curHue}, ${lerp(22, 85, b)}%, ${lerp(62, 84, b)}%, ${0.36 + glowAlpha * 0.35})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(ridgeX, 0);
      ctx.lineTo(0, tipY);
      ctx.stroke();

      ctx.strokeStyle = `hsla(${curHue}, ${lerp(18, 55, b)}%, ${lerp(52, 74, b)}%, ${0.45 + glowAlpha * 0.25})`;
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(-hw, 0);
      ctx.lineTo(-hw * 0.82, -c.length * 0.72);
      ctx.lineTo(0, tipY);
      ctx.lineTo(hw * 0.82, -c.length * 0.72);
      ctx.lineTo(hw, 0);
      ctx.closePath();
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();
  }
}

module.exports = StickInsect;