function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function closestPointOnSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) {
    return { x: x1, y: y1, dist: Math.hypot(px - x1, py - y1) };
  }
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return { x: cx, y: cy, dist: Math.hypot(px - cx, py - cy) };
}

function closestPointOnQuadCurve(px, py, x1, y1, cx, cy, x2, y2) {
  let bestX = x1;
  let bestY = y1;
  let bestDist = Infinity;
  const steps = 10;

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    const qx = inv * inv * x1 + 2 * inv * t * cx + t * t * x2;
    const qy = inv * inv * y1 + 2 * inv * t * cy + t * t * y2;
    const d = Math.hypot(px - qx, py - qy);
    if (d < bestDist) {
      bestDist = d;
      bestX = qx;
      bestY = qy;
    }
  }

  return { x: bestX, y: bestY, dist: bestDist };
}

const GENTLE_CUSTOM_WEB_BASE_RADIUS = 72;

let nextMothUid = 1;

class Moth {
  constructor(boundsWidth = 1280, boundsHeight = 720, options = {}) {
    this.id = 'moth';
    this.uid = options.uid ?? nextMothUid++;
    this.margin = options.margin ?? 36;
    this.hitRadius = options.hitRadius ?? 24;
    this.fearRadius = 95;
    this.hunterFearRadius = 112;
    this.reset(boundsWidth, boundsHeight, true);// Сценарий 2: Перелив крыльев в хороводе светлячков
    this.lightDanceBlend = 0;
    this.lightDancePhase = 0;

    // Сценарий 3: Короткий импульс испуга от Домовика-имитатора
    this.fleeBoostTimer = 0;
    this.fleeAngle = 0;
  }

  buildCocoonPattern() {
    const strandCount = 4 + Math.floor(Math.random() * 4);
    const tilt = randomBetween(-0.42, 0.42);
    const bulge = randomBetween(0.88, 1.18);
    const phase = randomBetween(0, Math.PI * 2);
    const freq = randomBetween(1.4, 2.5);
    const strands = Array.from({ length: strandCount }, (_, idx) => {
      const ratio = strandCount > 1 ? -0.75 + (idx / (strandCount - 1)) * 1.5 : 0;
      return {
        offsetRatio: clamp(ratio + randomBetween(-0.09, 0.09), -0.85, 0.85),
        phase: randomBetween(0, Math.PI * 2),
        freq: randomBetween(1.3, 2.4),
        amp: randomBetween(1.1, 2.1),
        sag: randomBetween(0.6, 2.8),
        alpha: randomBetween(0.36, 0.66),
        width: randomBetween(0.65, 1.0)
      };
    });

    return { phase, freq, tilt, bulge, strands };
  }

  reset(boundsWidth = 1280, boundsHeight = 720, randomPos = true) {
    const w = Math.max(220, boundsWidth || 1280);
    const h = Math.max(220, boundsHeight || 720);
    this.x = randomPos ? randomBetween(this.margin, w - this.margin) : w * 0.5;
    this.y = randomPos ? randomBetween(this.margin, h - this.margin) : h * 0.5;

    this.size = randomBetween(9.8, 12.2);
    this.angle = randomBetween(0, Math.PI * 2);
    this.baseSpeed = randomBetween(36, 62);
    this.speed = this.baseSpeed;
    this.turnTimer = randomBetween(0.35, 1.05);
    this.wingPhase = randomBetween(0, Math.PI * 2);
    this.wingFold = 0;
    this.colorPhase = randomBetween(0, Math.PI * 2);

    this.maxHoles = Math.floor(randomBetween(6, 10));
    this.holesMade = 0;
    this.willChewOnLanding = true;
    this.chewCooldown = 0;

    this.clearEntanglement();

    this.fearTimer = 0;
    this.damageTimer = randomBetween(4.2, 7.0);
    this.pauseTimer = 0;

    // Состояния плавного вылета и ухода через правую грань
    this.isEntering = false;
    this.isExiting = false;
    this.exitComplete = false;
    this.enterTargetX = null;
    this.enterTargetY = null;
    this.exitTargetX = null;
    this.exitTargetY = null;

    // Индивидуальные параметры для участия в пасхалке «Наблюдатель»
    this.watcherOrbitAngle = randomBetween(0, Math.PI * 2);
    this.watcherOrbitDir = Math.random() < 0.5 ? -1 : 1;
    this.watcherRadiusOffset = randomBetween(20, 42);
    this.watcherSpeedFactor = randomBetween(0.78, 1.18);
    this.watcherChewPhase = randomBetween(0, Math.PI * 2);
    this.lastWatcherScareId = 0;

    const pattern = this.buildCocoonPattern();
    this.cocoonPhase = pattern.phase;
    this.cocoonFreq = pattern.freq;
    this.cocoonTilt = pattern.tilt;
    this.cocoonBulge = pattern.bulge;
    this.cocoonStrands = pattern.strands;

    // 'flutter' | 'piercing' | 'targeted' | 'cocooned' | 'eliminated'
    this.state = 'flutter';
    this.opacity = 1;
    this.cocoonProgress = 0;
  }

  enterFromEdge(boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(220, boundsWidth || 1280);
    const h = Math.max(220, boundsHeight || 720);
    const safeH = Math.max(this.margin + 20, h - this.margin);

    // Если моль сейчас улетала — просто разворачиваем её обратно на экран
    if (this.isExiting && !this.exitComplete) {
      this.isExiting = false;
      this.exitComplete = false;
      this.exitTargetX = null;
      this.exitTargetY = null;
      this.enterTargetX = clamp(w - randomBetween(95, 220), this.margin, Math.max(this.margin + 20, w - this.margin));
      this.enterTargetY = clamp(this.y + randomBetween(-60, 60), this.margin, safeH);
      this.isEntering = this.x > w - this.margin;
      if (!this.isEntering) {
        this.angle = Math.atan2(this.enterTargetY - this.y, this.enterTargetX - this.x);
      }
      return;
    }

    this.reset(w, h, false);
    this.x = w + randomBetween(24, 58);
    this.y = randomBetween(this.margin + 16, Math.max(this.margin + 30, safeH - 16));
    this.enterTargetX = clamp(w - randomBetween(95, 220), this.margin, Math.max(this.margin + 20, w - this.margin));
    this.enterTargetY = clamp(this.y + randomBetween(-75, 75), this.margin, safeH);
    this.angle = Math.atan2(this.enterTargetY - this.y, this.enterTargetX - this.x);
    this.isEntering = true;
    this.isExiting = false;
    this.exitComplete = false;
  }

  beginExitToEdge(boundsWidth = 1280, boundsHeight = 720, damageMarks = null) {
    const w = Math.max(220, boundsWidth || 1280);
    const h = Math.max(220, boundsHeight || 720);
    const safeH = Math.max(this.margin + 20, h - this.margin);

    this.clearEntanglement();
    if (Array.isArray(damageMarks)) {
      this.clearOwnedMarks(damageMarks);
    }

    this.state = 'flutter';
    this.cocoonProgress = 0;
    this.opacity = 1;
    this.wingFold = 0;
    this.fearTimer = 0;
    this.pauseTimer = 0;
    this.isEntering = false;
    this.isExiting = true;
    this.exitComplete = false;
    this.exitTargetX = w + 52;
    this.exitTargetY = clamp(this.y + randomBetween(-65, 65), this.margin, safeH);
  }

  clearEntanglement() {
    this.tangledInWeb = null;
    this.tangleTimer = 0;
    this.tangleAnchorX = null;
    this.tangleAnchorY = null;
  }

  canMakeHole() {
    return this.holesMade < this.maxHoles;
  }

  resize(width, height) {
    const w = Math.max(220, width || 1280);
    const h = Math.max(220, height || 720);
    const safeW = Math.max(this.margin + 10, w - this.margin);
    const safeH = Math.max(this.margin + 10, h - this.margin);

    if (this.isExiting) {
      this.exitTargetX = w + 52;
      this.exitTargetY = clamp(this.exitTargetY ?? this.y, this.margin, safeH);
      return;
    }
    if (this.isEntering) {
      this.enterTargetX = clamp(this.enterTargetX ?? (w - 140), this.margin, safeW);
      this.enterTargetY = clamp(this.enterTargetY ?? this.y, this.margin, safeH);
      return;
    }

    this.x = clamp(this.x, this.margin, safeW);
    this.y = clamp(this.y, this.margin, safeH);
    if (this.tangleAnchorX !== null) {
      this.tangleAnchorX = clamp(this.tangleAnchorX, this.margin, safeW);
    }
    if (this.tangleAnchorY !== null) {
      this.tangleAnchorY = clamp(this.tangleAnchorY, this.margin, safeH);
    }
  }
fleeFromPoint(px, py) {
    const ang = Math.atan2(this.y - py, this.x - px) + (Math.random() - 0.5) * 0.5;
    this.fleeAngle = ang;
    this.fleeBoostTimer = 1.25;
    if (this.state === 'piercing') {
      this.state = 'flutter';
      this.pauseTimer = 0;
      this.wingFold = 0;
    }
    if (typeof this.angle === 'number') this.angle = ang;
    if (typeof this.heading === 'number') this.heading = ang;
    if (typeof this.vx === 'number') this.vx = Math.cos(ang) * 145;
    if (typeof this.vy === 'number') this.vy = Math.sin(ang) * 145;
  }
  isPointNear(px, py) {
    if (this.isEntering || this.isExiting || this.exitComplete) return false;
    if (this.state === 'cocooned' || this.state === 'eliminated') return false;
    return Math.hypot(px - this.x, py - this.y) <= this.hitRadius;
  }

  toggleClicked() {
    if (this.isEntering || this.isExiting || this.exitComplete) return;
    if (this.state === 'cocooned' || this.state === 'eliminated') return;
    this.angle = normalizeAngle(this.angle + Math.PI * 0.5);
  }

  markTargeted() {
    if (this.isEntering || this.isExiting || this.exitComplete) return;
    if (this.state !== 'cocooned' && this.state !== 'eliminated') {
      this.state = 'targeted';
      this.pauseTimer = 0;
      this.fearTimer = 0;
    }
  }

  syncTargetedStateWithHunter(acidSpider) {
    if (this.state !== 'targeted') return;
    const hunterActive = Boolean(
      acidSpider &&
      !acidSpider.exitComplete &&
      acidSpider.state !== 'exiting' &&
      acidSpider.state !== 'brush_cleanup'
    );
    const hunterHuntingMe = Boolean(
      hunterActive &&
      acidSpider.preyMoth === this &&
      (acidSpider.state === 'hunt_moth' || acidSpider.state === 'wrap_cocoon')
    );
    if (!hunterHuntingMe) {
      this.state = 'flutter';
    }
  }

  isTangledWebStillActive(context = {}) {
    if (!this.tangledInWeb) return false;
    const raw = this.tangledInWeb;

    if (raw.active === false) return false;
    if (typeof raw.progress === 'number' && raw.progress <= 0) return false;

    const createdWebs = context.createdWebs;
    if (Array.isArray(createdWebs) && createdWebs.some((cw) => cw && (cw.ref === raw || cw === raw))) {
      return true;
    }

    const acidSpider = context.acidSpider;
    if (acidSpider && !acidSpider.exitComplete && Array.isArray(acidSpider.webs) && acidSpider.webs.includes(raw)) {
      return (raw.progress ?? 0) > 0;
    }

    const gentleSpider = context.gentleSpider;
    if (gentleSpider && !gentleSpider.exitComplete) {
      if (gentleSpider.customWeb === raw) {
        return Boolean(raw.active && (raw.progress ?? 0) > 0);
      }
      if (Array.isArray(gentleSpider.createdWebs) && gentleSpider.createdWebs.includes(raw)) {
        return (raw.progress ?? 1) > 0;
      }
    }

    return false;
  }

  findClosestWebThreadPoint(webEntry) {
    const raw = webEntry?.ref || webEntry;
    if (!raw) return { x: this.x, y: this.y };

    let best = null;
    const progress = typeof raw.progress === 'number' ? raw.progress : 1;

    if (Array.isArray(raw.segments)) {
      for (const seg of raw.segments) {
        if (!seg || progress <= (seg.appearAt ?? 0)) continue;
        const cand =
          seg.type === 'curve'
            ? closestPointOnQuadCurve(this.x, this.y, seg.x1, seg.y1, seg.cx, seg.cy, seg.x2, seg.y2)
            : closestPointOnSegment(this.x, this.y, seg.x1, seg.y1, seg.x2, seg.y2);
        if (!best || cand.dist < best.dist) {
          best = cand;
        }
      }
    } else if (Array.isArray(raw.threads)) {
      for (const th of raw.threads) {
        if (!th || progress <= (th.appearAt ?? 0)) continue;
        const cand = closestPointOnQuadCurve(this.x, this.y, th.x1, th.y1, th.cx, th.cy, th.x2, th.y2);
        if (!best || cand.dist < best.dist) {
          best = cand;
        }
      }
    }

    if (best) {
      return { x: best.x, y: best.y };
    }

    const cx = webEntry.x ?? raw.centerX ?? this.x;
    const cy = webEntry.y ?? raw.centerY ?? this.y;
    const fallbackR = webEntry.radius ?? raw.radius ?? (raw.active !== undefined ? GENTLE_CUSTOM_WEB_BASE_RADIUS * (raw.scale ?? 1) : 85);
    const r = Math.min(fallbackR, Math.max(18, Math.hypot(this.x - cx, this.y - cy)));
    const ang = Math.atan2(this.y - cy, this.x - cx);
    return {
      x: cx + Math.cos(ang) * r,
      y: cy + Math.sin(ang) * r
    };
  }

  checkCreatedWebsEntanglement(createdWebs, dt) {
    if (!Array.isArray(createdWebs) || createdWebs.length === 0) return false;
    if (this.tangledInWeb || this.state === 'targeted' || this.state === 'cocooned' || this.state === 'eliminated') {
      return false;
    }

    for (const w of createdWebs) {
      if (!w || w.isHomeCornerWeb) continue;
      const webRef = w.ref || w;
      if (webRef.active === false) continue;
      if (typeof webRef.progress === 'number' && webRef.progress <= 0.35) continue;

      const wx = w.x ?? webRef.centerX;
      const wy = w.y ?? webRef.centerY;
      const rad =
        w.radius ??
        webRef.radius ??
        (webRef.active !== undefined ? GENTLE_CUSTOM_WEB_BASE_RADIUS * (webRef.scale ?? 1) : 85);

      if (typeof wx !== 'number' || typeof wy !== 'number') continue;

      const d = Math.hypot(this.x - wx, this.y - wy);
      const chancePerSec = (w.owner === 'gentle_spider' ? 2.1 : 1.85) * (1 - (this.idleBlend || 0) * 0.55);
      if (d <= rad && Math.random() < dt * chancePerSec) {
        const threadPt = this.findClosestWebThreadPoint(w);
        this.tangledInWeb = webRef;
        this.tangleTimer = 3.8;
        this.tangleAnchorX = threadPt.x;
        this.tangleAnchorY = threadPt.y;
        this.x = threadPt.x;
        this.y = threadPt.y;
        return true;
      }
    }
    return false;
  }

  startCocoon(damageMarks = null) {
    this.state = 'cocooned';
    this.cocoonProgress = 0;
    this.fearTimer = 0;
    this.clearEntanglement();
    this.holesMade = 0;

    const pattern = this.buildCocoonPattern();
    this.cocoonPhase = pattern.phase;
    this.cocoonFreq = pattern.freq;
    this.cocoonTilt = pattern.tilt;
    this.cocoonBulge = pattern.bulge;
    this.cocoonStrands = pattern.strands;

    if (Array.isArray(damageMarks)) {
      this.clearOwnedMarks(damageMarks);
    }
  }

  clearOwnedMarks(damageMarks) {
    if (!Array.isArray(damageMarks)) return;
    for (let i = damageMarks.length - 1; i >= 0; i -= 1) {
      const m = damageMarks[i];
      if (m && (m.mothUid === this.uid || m.ownerId === this.uid) && !m.healing) {
        m.healing = true;
        m.healProgress = 0;
        m.healDelay = randomBetween(0, 0.35);
        m.healSpeed = randomBetween(0.65, 1.1);
      }
    }
  }

  createScreenMark() {
    const shapes = ['ragged_circle', 'slit'];
    const shape = shapes[Math.floor(Math.random() * shapes.length)];
    const r = this.size * randomBetween(0.58, 0.85);
    const points = [];
    const count = 8;

    for (let i = 0; i < count; i += 1) {
      const a = (Math.PI * 2 * i) / count;
      const radFactor = randomBetween(0.68, 1.18);
      points.push({
        x: Math.cos(a) * r * radFactor,
        y: Math.sin(a) * r * radFactor,
        healDelay: randomBetween(0, 0.25),
        healSpeed: randomBetween(0.85, 1.35)
      });
    }

    return {
      mothUid: this.uid,
      ownerId: this.uid,
      x: this.x,
      y: this.y,
      r,
      len: r * randomBetween(1.5, 2.2),
      angle: this.angle + randomBetween(-0.4, 0.4),
      shape,
      points,
      healing: false,
      healProgress: 0,
      healDelay: 0,
      healSpeed: 0.85
    };
  }

  avoidGentleCornerWeb(gentleSpider, boundsWidth, boundsHeight, dt) {
    const cw = gentleSpider?.cornerWeb;
    if (!gentleSpider || gentleSpider.exitComplete || !cw || (cw.progress ?? 0) <= 0.1) return;

    const growth = clamp(cw.progress ?? 1, 0, 1);
    const activeReach = (cw.reach ?? 215) * (0.2 + 0.8 * growth);
    const ox = cw.x ?? 0;
    const oy = cw.y ?? 0;
    const safeRadius = activeReach + 24;
    const dx = this.x - ox;
    const dy = this.y - oy;
    const dist = Math.hypot(dx, dy);

    if (dist < safeRadius) {
      const safeW = Math.max(this.margin + 10, (boundsWidth || 1280) - this.margin);
      const safeH = Math.max(this.margin + 10, (boundsHeight || 720) - this.margin);
      const nx = dist > 0.001 ? dx / dist : Math.cos(Math.PI * 0.25);
      const ny = dist > 0.001 ? dy / dist : Math.sin(Math.PI * 0.25);
      const awayAngle = Math.atan2(ny, nx);
      const pushStrength = clamp((safeRadius - dist) / 28, 0.25, 1.35);

      this.angle = awayAngle + Math.sin(this.wingPhase * 0.4) * 0.2;
      this.x = clamp(this.x + nx * Math.max(52, this.speed) * pushStrength * dt, this.margin, safeW);
      this.y = clamp(this.y + ny * Math.max(52, this.speed) * pushStrength * dt, this.margin, safeH);
    }
  }

  applyHunterThreatReaction(acidSpider) {
    if (!acidSpider || acidSpider.exitComplete) return;
    if (acidSpider.state === 'exiting' || acidSpider.state === 'brush_cleanup') return;
    if (typeof acidSpider.x !== 'number' || typeof acidSpider.y !== 'number') return;

    const isHuntingOrSurging =
      acidSpider.state === 'hunt_moth' ||
      (acidSpider.provocationSurgeTimer ?? 0) > 0 ||
      (acidSpider.impulseBurstTimer ?? 0) > 0;
    if (!isHuntingOrSurging) return;

    const distToHunter = Math.hypot(acidSpider.x - this.x, acidSpider.y - this.y);
    if (distToHunter <= this.hunterFearRadius) {
      this.fearTimer = Math.max(this.fearTimer, 0.58);
      const fleeAngle = Math.atan2(this.y - acidSpider.y, this.x - acidSpider.x);
      const diff = normalizeAngle(fleeAngle - this.angle);
      this.angle = normalizeAngle(this.angle + diff * 0.55 + Math.sin(this.wingPhase * 0.7) * 0.22);
    }
  }

  updateWatcherBehavior(dt, safeW, safeH, watcherEvent) {
    if (!watcherEvent || typeof watcherEvent.x !== 'number' || typeof watcherEvent.y !== 'number') {
      return false;
    }
    if (this.tangledInWeb || this.state === 'targeted' || this.state === 'cocooned' || this.state === 'eliminated') {
      return false;
    }

    if (watcherEvent.scarePulseId && watcherEvent.scarePulseId > this.lastWatcherScareId) {
      this.lastWatcherScareId = watcherEvent.scarePulseId;
      const distFromHole = Math.hypot(this.x - watcherEvent.x, this.y - watcherEvent.y);
      if (distFromHole <= 190) {
        this.state = 'flutter';
        this.wingFold = 0;
        this.fearTimer = Math.max(this.fearTimer, randomBetween(0.85, 1.35));
        const fleeAngle = Math.atan2(this.y - watcherEvent.y, this.x - watcherEvent.x);
        this.angle = normalizeAngle(fleeAngle + randomBetween(-0.55, 0.55));
        return false;
      }
    }

    if (watcherEvent.phase === 'gathering') {
      if (this.state === 'piercing') {
        this.state = 'flutter';
      }
      this.wingFold = Math.max(0, this.wingFold - dt * 6.0);
      this.watcherOrbitAngle = normalizeAngle(this.watcherOrbitAngle + this.watcherOrbitDir * dt * 0.65);

      const goalX = clamp(
        watcherEvent.x + Math.cos(this.watcherOrbitAngle) * this.watcherRadiusOffset,
        this.margin,
        safeW
      );
      const goalY = clamp(
        watcherEvent.y + Math.sin(this.watcherOrbitAngle) * this.watcherRadiusOffset,
        this.margin,
        safeH
      );

      const dx = goalX - this.x;
      const dy = goalY - this.y;
      const dist = Math.hypot(dx, dy);
      const desiredAngle = Math.atan2(dy, dx);
      const turnRate = dist > 60 ? 3.2 : 4.6;
      const wobble = Math.sin(this.wingPhase * 0.35 + this.uid) * 0.16;
      this.angle = normalizeAngle(
        this.angle + normalizeAngle(desiredAngle - this.angle) * Math.min(1, dt * turnRate) + wobble * dt
      );

      const targetSpeed = dist > 48
        ? this.baseSpeed * 1.18 * this.watcherSpeedFactor
        : this.baseSpeed * 0.62 * this.watcherSpeedFactor;
      this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 5.5);
      this.wingPhase += dt * (dist > 48 ? 24 : 18);

      const flutterOffset = Math.sin(this.wingPhase * 0.45) * 0.22;
      this.x = clamp(this.x + Math.cos(this.angle + flutterOffset) * this.speed * dt, this.margin, safeW);
      this.y = clamp(this.y + Math.sin(this.angle + flutterOffset) * this.speed * dt, this.margin, safeH);
      return true;
    }

    if (watcherEvent.phase === 'chewing') {
      if (this.state === 'piercing') {
        this.state = 'flutter';
      }
      this.watcherChewPhase += dt * (2.6 + (this.uid % 3) * 0.45);
      this.watcherOrbitAngle = normalizeAngle(this.watcherOrbitAngle + this.watcherOrbitDir * dt * 0.42);

      const holeR = 14 + (watcherEvent.openProgress ?? 0) * 34;
      const rimX = clamp(watcherEvent.x + Math.cos(this.watcherOrbitAngle) * holeR, this.margin, safeW);
      const rimY = clamp(watcherEvent.y + Math.sin(this.watcherOrbitAngle) * holeR, this.margin, safeH);

      const dx = rimX - this.x;
      const dy = rimY - this.y;
      const dist = Math.hypot(dx, dy);
      const faceCenter = Math.atan2(watcherEvent.y - this.y, watcherEvent.x - this.x);
      const moveAngle = dist > 10 ? Math.atan2(dy, dx) : faceCenter;

      this.angle = normalizeAngle(this.angle + normalizeAngle(moveAngle - this.angle) * Math.min(1, dt * 6.0));
      const chewSpeed = dist > 12 ? this.baseSpeed * 0.85 : 18;
      this.x = clamp(this.x + Math.cos(this.angle) * Math.min(dist, chewSpeed * dt), this.margin, safeW);
      this.y = clamp(this.y + Math.sin(this.angle) * Math.min(dist, chewSpeed * dt), this.margin, safeH);

      const isNibbling = Math.sin(this.watcherChewPhase) > -0.15;
      const targetFold = isNibbling ? 0.82 : 0.15;
      this.wingFold += (targetFold - this.wingFold) * Math.min(1, dt * 6.5);
      this.wingPhase += dt * (isNibbling ? 10 : 22);
      return true;
    }

    return false;
  }

  update(dt, cursorX, cursorY, boundsWidth = 1280, boundsHeight = 720, context = {}) {
    if (this.exitComplete) return;
    this.idleBlend = context.idleBlend || 0;
// Сценарий 2: Плавный перелив крылышек в хороводе светлячков
    const mEv = context && context.mothLightEvent;
    const inLightDance = Boolean(mEv && mEv.phase === 'orbiting' && mEv.targetMoth === this);
    if (inLightDance) {
      this.lightDanceBlend = Math.min(1, this.lightDanceBlend + dt * 2.2);
      this.lightDancePhase += dt * 4.6;
    } else if (this.lightDanceBlend > 0) {
      this.lightDanceBlend = Math.max(0, this.lightDanceBlend - dt * 1.8);
    }
// Сценарий 3: Рывок отлёта при испуге
    if (this.fleeBoostTimer > 0) {
      this.fleeBoostTimer = Math.max(0, this.fleeBoostTimer - dt);
      const speed = 155 * (0.4 + 0.6 * (this.fleeBoostTimer / 1.25));
      const maxX = Math.max(this.margin + 10, (boundsWidth || 1280) - this.margin);
      const maxY = Math.max(this.margin + 10, (boundsHeight || 720) - this.margin);
      this.x = clamp(this.x + Math.cos(this.fleeAngle) * speed * dt, this.margin, maxX);
      this.y = clamp(this.y + Math.sin(this.fleeAngle) * speed * dt, this.margin, maxY);
    }

    const activeDamageMarks = Array.isArray(context.damageMarks) ? context.damageMarks : null;
    const w = Math.max(220, boundsWidth || context.boundsWidth || 1280);
    const h = Math.max(220, boundsHeight || context.boundsHeight || 720);
    const safeW = Math.max(this.margin + 10, w - this.margin);
    const safeH = Math.max(this.margin + 10, h - this.margin);

    this.colorPhase += dt * 1.6;

    // Плавный уход за правую грань экрана
    if (this.isExiting) {
      const tx = this.exitTargetX ?? (w + 52);
      const ty = this.exitTargetY ?? this.y;
      const desired = Math.atan2(ty - this.y, tx - this.x);
      this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 6.5));
      this.wingFold = Math.max(0, this.wingFold - dt * 6.0);
      this.wingPhase += dt * 28;

      const exitSpeed = Math.max(92, this.baseSpeed * 1.75);
      const flutterOffset = Math.sin(this.wingPhase * 0.45) * 0.18;
      this.x += Math.cos(this.angle + flutterOffset) * exitSpeed * dt;
      this.y = clamp(this.y + Math.sin(this.angle + flutterOffset) * exitSpeed * dt, this.margin * 0.5, h - this.margin * 0.5);

      if (this.x > w + 32) {
        this.isExiting = false;
        this.exitComplete = true;
      }
      return;
    }

    // Плавный вылет с правой грани экрана
    if (this.isEntering) {
      const tx = this.enterTargetX ?? (w - 140);
      const ty = this.enterTargetY ?? this.y;
      const dx = tx - this.x;
      const dy = ty - this.y;
      const dist = Math.hypot(dx, dy);
      const desired = Math.atan2(dy, dx);
      this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 5.2));
      this.wingFold = 0;
      this.wingPhase += dt * 24;

      const enterSpeed = Math.max(76, this.baseSpeed * 1.4);
      const flutterOffset = Math.sin(this.wingPhase * 0.45) * 0.22;
      this.x += Math.cos(this.angle + flutterOffset) * enterSpeed * dt;
      this.y = clamp(this.y + Math.sin(this.angle + flutterOffset) * enterSpeed * dt, this.margin, safeH);

      if (this.x <= safeW - 20 || dist <= 18) {
        this.isEntering = false;
      }
      return;
    }

    if (this.state === 'eliminated') {
      if (activeDamageMarks) {
        this.clearOwnedMarks(activeDamageMarks);
      }
      this.enterFromEdge(w, h);
      return;
    }

    this.syncTargetedStateWithHunter(context.acidSpider);

    if (this.chewCooldown > 0) {
      this.chewCooldown = Math.max(0, this.chewCooldown - dt);
    }

    if (this.state === 'cocooned') {
      if (activeDamageMarks) {
        this.clearOwnedMarks(activeDamageMarks);
      }
      this.wingFold = Math.min(1, this.wingFold + dt * 3.5);
      this.wingPhase += dt * 4;
      this.cocoonPhase += dt * this.cocoonFreq;
      this.cocoonProgress = Math.min(1, this.cocoonProgress + dt * 1.4);
      return;
    }

    if (this.tangledInWeb) {
      const webStillHere = this.isTangledWebStillActive(context);
      const hunterStillHuntingThisMoth = Boolean(
        context.acidSpider &&
        !context.acidSpider.exitComplete &&
        context.acidSpider.preyMoth === this &&
        (context.acidSpider.state === 'hunt_moth' || context.acidSpider.state === 'wrap_cocoon')
      );

      this.tangleTimer = Math.max(0, this.tangleTimer - dt);
      this.wingPhase += dt * 34;
      this.wingFold = 0.22 + 0.16 * Math.sin(this.wingPhase);

      if (this.tangleAnchorX === null || this.tangleAnchorY === null) {
        this.tangleAnchorX = this.x;
        this.tangleAnchorY = this.y;
      }

      const jitterX = Math.sin(this.wingPhase * 2.1) * 2.1;
      const jitterY = Math.cos(this.wingPhase * 2.5) * 2.1;
      this.x = clamp(this.tangleAnchorX + jitterX, this.margin, safeW);
      this.y = clamp(this.tangleAnchorY + jitterY, this.margin, safeH);

      if (!webStillHere || (this.tangleTimer <= 0 && !hunterStillHuntingThisMoth)) {
        this.clearEntanglement();
        if (this.state === 'targeted') {
          this.state = 'flutter';
        }
        this.wingFold = 0;
        this.damageTimer = randomBetween(4.5, 7.2);
      }
      return;
    }

    if (this.updateWatcherBehavior(dt, safeW, safeH, context.watcherEvent)) {
      return;
    }

    if (this.state === 'piercing') {
      this.wingFold = Math.min(1, this.wingFold + dt * 5.5);
      this.pauseTimer -= dt;
      if (this.pauseTimer <= 0) {
        if (this.willChewOnLanding && this.canMakeHole() && this.chewCooldown <= 0 && activeDamageMarks) {
          activeDamageMarks.push(this.createScreenMark());
          this.holesMade += 1;
          this.chewCooldown = randomBetween(0.9, 1.8);
        }
        this.state = 'flutter';
        this.wingFold = 0;
        this.damageTimer = randomBetween(4.5, 7.2);
        this.angle = normalizeAngle(this.angle + randomBetween(-1.1, 1.1));
      }
      return;
    }

    this.wingFold = Math.max(0, this.wingFold - dt * 6.0);

    const hasValidCursor = cursorX > -5000 && cursorY > -5000;
    const distToCursor = hasValidCursor ? Math.hypot(cursorX - this.x, cursorY - this.y) : Infinity;

    if (hasValidCursor && distToCursor <= this.fearRadius && this.state === 'flutter') {
      this.fearTimer = 0.75;
      const fleeAngle = Math.atan2(this.y - cursorY, this.x - cursorX);
      this.angle = normalizeAngle(fleeAngle + Math.sin(this.wingPhase * 0.6) * 0.25);
    } else if (this.fearTimer > 0) {
      this.fearTimer = Math.max(0, this.fearTimer - dt);
    }

    if (this.state === 'flutter') {
      this.applyHunterThreatReaction(context.acidSpider);
    }

    const isFeared = this.fearTimer > 0;
    const speedFactor = this.canMakeHole() ? 1.0 : 0.78;
    const targetSpeed = (isFeared ? this.baseSpeed * 1.7 : this.baseSpeed) * speedFactor;
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 8);

    this.wingPhase += dt * (isFeared ? 31 : 20);

    if (this.state === 'flutter') {
      this.damageTimer -= dt * (isFeared ? 0.5 : 1.0) * (1 - (this.idleBlend || 0) * 0.65);
      if (this.damageTimer <= 0) {
        if (this.canMakeHole() && Math.random() < 0.72) {
          this.state = 'piercing';
          this.fearTimer = 0;
          this.willChewOnLanding = Math.random() < 0.55;
          this.pauseTimer = 1.0;
          return;
        }
        this.damageTimer = randomBetween(4.5, 7.2);
      }
    }

    this.turnTimer -= dt * (isFeared ? 1.5 : 1.0);
    if (this.turnTimer <= 0) {
      const turnSpread = isFeared ? 0.75 : 1.2;
      this.angle = normalizeAngle(this.angle + randomBetween(-turnSpread, turnSpread));
      this.turnTimer = randomBetween(0.22, isFeared ? 0.55 : 0.9);
    }

    const flutterOffset = Math.sin(this.wingPhase * 0.45) * (isFeared ? 0.25 : 0.42);
    this.x += Math.cos(this.angle + flutterOffset) * this.speed * dt;
    this.y += Math.sin(this.angle + flutterOffset) * this.speed * dt;

    this.avoidGentleCornerWeb(context.gentleSpider, w, h, dt);

    if (this.x < this.margin) {
      this.x = this.margin;
      this.angle = Math.atan2(Math.sin(this.angle), Math.abs(Math.cos(this.angle)));
    } else if (this.x > safeW) {
      this.x = safeW;
      this.angle = Math.atan2(Math.sin(this.angle), -Math.abs(Math.cos(this.angle)));
    }

    if (this.y < this.margin) {
      this.y = this.margin;
      this.angle = Math.atan2(Math.abs(Math.sin(this.angle)), Math.cos(this.angle));
    } else if (this.y > safeH) {
      this.y = safeH;
      this.angle = Math.atan2(-Math.abs(Math.sin(this.angle)), Math.cos(this.angle));
    }

    this.checkCreatedWebsEntanglement(context.createdWebs, dt);
  }

  draw(ctx, _options = {}) {
    if (this.exitComplete || this.opacity <= 0.01) return;

    const s = this.size;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.globalAlpha = this.opacity;

    const glowR = s * 1.55;
    const aura = ctx.createRadialGradient(0, 0, 1, 0, 0, glowR);
    aura.addColorStop(0, 'rgba(8, 8, 12, 0.2)');
    aura.addColorStop(0.65, 'rgba(8, 8, 12, 0.06)');
    aura.addColorStop(1, 'rgba(8, 8, 12, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();

    if (this.state === 'cocooned') {
      const rX = s * (0.52 + 0.14 * this.cocoonProgress) * this.cocoonBulge;
      const rY = s * (0.82 + 0.22 * this.cocoonProgress);

      ctx.save();
      ctx.rotate(this.cocoonTilt);

      ctx.fillStyle = 'rgba(225, 224, 232, 0.88)';
      ctx.strokeStyle = 'rgba(130, 124, 150, 0.78)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, rX, rY, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.lineCap = 'round';
      for (const st of this.cocoonStrands) {
        const py = st.offsetRatio * rY;
        const microSway = Math.sin(this.cocoonPhase * (st.freq / Math.max(0.5, this.cocoonFreq)) + st.phase) * st.amp;
        ctx.strokeStyle = `rgba(175, 166, 204, ${st.alpha})`;
        ctx.lineWidth = st.width;
        ctx.beginPath();
        ctx.moveTo(-rX * 0.85, py);
        ctx.quadraticCurveTo(microSway * 0.6, py + st.sag + microSway, rX * 0.85, py - microSway * 0.2);
        ctx.stroke();
      }

      ctx.restore();
      ctx.restore();
      return;
    }

    ctx.rotate(this.angle - Math.PI * 0.5);

    const openFlap = Math.abs(Math.cos(this.wingPhase));
    const foldedFactor = 1 - this.wingFold * 0.78;
    const flap = openFlap * foldedFactor;
    const upperSpan = s * (0.22 + (0.26 + 0.82 * flap) * foldedFactor);
    const lowerSpan = s * (0.16 + (0.18 + 0.6 * flap) * foldedFactor);

    const shiftA = 0.5 + 0.5 * Math.sin(this.colorPhase);
    const shiftB = 0.5 + 0.5 * Math.cos(this.colorPhase * 0.85 + 1.2);
    const dance = clamp(this.lightDanceBlend || 0, 0, 1);
    const shimmer = 0.5 + 0.5 * Math.sin(this.lightDancePhase || 0);

    const baseTopR = shiftA > 0.5 ? 116 : 42;
    const baseTopG = shiftA > 0.5 ? 58 : 74;
    const baseTopB = shiftA > 0.5 ? 185 : 196;
    const targetTopR = Math.round(255);
    const targetTopG = Math.round(188 + shimmer * 64);
    const targetTopB = Math.round(222 + shimmer * 33);
    const topR = Math.round(baseTopR + (targetTopR - baseTopR) * dance);
    const topG = Math.round(baseTopG + (targetTopG - baseTopG) * dance);
    const topB = Math.round(baseTopB + (targetTopB - baseTopB) * dance);

    const baseBotR = shiftB > 0.5 ? 26 : 78;
    const baseBotG = shiftB > 0.5 ? 28 : 42;
    const baseBotB = shiftB > 0.5 ? 48 : 138;
    const targetBotR = Math.round(244 + shimmer * 11);
    const targetBotG = Math.round(162 + shimmer * 80);
    const targetBotB = Math.round(205 + shimmer * 48);
    const botR = Math.round(baseBotR + (targetBotR - baseBotR) * dance);
    const botG = Math.round(baseBotG + (targetBotG - baseBotG) * dance);
    const botB = Math.round(baseBotB + (targetBotB - baseBotB) * dance);

    const wingTopColor = `rgba(${topR}, ${topG}, ${topB}, ${0.78 + 0.14 * shiftB + 0.08 * dance})`;
    const wingBotColor = `rgba(${botR}, ${botG}, ${botB}, ${0.86 + 0.08 * dance})`;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = 'rgba(185, 178, 220, 0.88)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-s * 0.1, s * 0.52);
    ctx.quadraticCurveTo(-s * 0.34, s * 0.92, -s * 0.45, s * 0.8);
    ctx.moveTo(s * 0.1, s * 0.52);
    ctx.quadraticCurveTo(s * 0.34, s * 0.92, s * 0.45, s * 0.8);
    ctx.stroke();

    for (const side of [-1, 1]) {
      ctx.fillStyle = wingBotColor;
      ctx.strokeStyle = 'rgba(14, 14, 24, 0.85)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(side * s * 0.12, -s * 0.12);
      ctx.quadraticCurveTo(
        side * (lowerSpan * 0.95 + s * 0.12 * foldedFactor),
        -s * (0.5 + 0.25 * this.wingFold),
        side * (lowerSpan * 0.55 + s * 0.08 * foldedFactor),
        -s * (0.9 + 0.15 * this.wingFold)
      );
      ctx.quadraticCurveTo(side * s * 0.16, -s * 0.78, side * s * 0.1, -s * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    for (const side of [-1, 1]) {
      ctx.fillStyle = wingTopColor;
      ctx.strokeStyle = 'rgba(12, 12, 20, 0.88)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(side * s * 0.14, s * 0.22);
      ctx.quadraticCurveTo(
        side * (upperSpan + s * 0.2 * foldedFactor),
        s * (0.52 - 0.35 * this.wingFold),
        side * (upperSpan * 0.9 + s * 0.12 * foldedFactor),
        -s * (0.05 + 0.3 * this.wingFold)
      );
      ctx.quadraticCurveTo(side * (lowerSpan * 0.72), -s * 0.28, side * s * 0.12, -s * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(195, 180, 255, 0.35)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(side * s * 0.16, s * 0.14);
      ctx.lineTo(side * (upperSpan * 0.7 + s * 0.1 * foldedFactor), s * (0.3 - 0.22 * this.wingFold));
      ctx.moveTo(side * s * 0.16, s * 0.04);
      ctx.lineTo(side * (upperSpan * 0.62 + s * 0.08 * foldedFactor), s * (0.02 - 0.12 * this.wingFold));
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(26, 24, 38, 0.95)';
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 0.19, s * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(145, 130, 195, 0.55)';
    ctx.lineWidth = 0.75;
    for (const py of [-s * 0.25, -s * 0.08, s * 0.1, s * 0.28]) {
      ctx.beginPath();
      ctx.moveTo(-s * 0.17, py);
      ctx.lineTo(-s * 0.3, py - 0.9);
      ctx.moveTo(s * 0.17, py);
      ctx.lineTo(s * 0.3, py - 0.9);
      ctx.stroke();
    }

    ctx.restore();
  }
}

module.exports = Moth;