const {
  GENTLE_CUSTOM_WEB_BASE_RADIUS,
  clamp,
  randomBetween,
  lerp,
  normalizeAngle,
  closestPointOnSegment,
  closestPointOnQuadCurve
} = require('./utils.js');


let nextMothUid = 1;
const TWO_PI = Math.PI * 2;
const RESPAWN_MIN_SEC = 60;
const RESPAWN_MAX_SEC = 90;
const MOTH_SEG_Y_RATIOS = [-0.14, -0.34, -0.54, -0.74, -0.92];
const MOTH_SEG_W_RATIOS = [0.24, 0.25, 0.22, 0.17, 0.10];
const _mothFBase = [0, 0, 0];
const _mothHBase = [0, 0, 0];
const _mothDanceTop = [0, 0, 0];
const _mothDanceBot = [0, 0, 0];
const _mothFCol = [0, 0, 0];
const _mothHCol = [0, 0, 0];

function mixRgb3Out(out, a, b, t) {
  out[0] = Math.round(a[0] + (b[0] - a[0]) * t);
  out[1] = Math.round(a[1] + (b[1] - a[1]) * t);
  out[2] = Math.round(a[2] + (b[2] - a[2]) * t);
}

// 4 морфы бражника: фиолетово-синяя, серо-чёрная, тёмно-бордовая, тёмно-терракотовая
const MOTH_MORPHS = [
  {
    name: 'violet_blue',
    foreA: [92, 54, 152],
    foreB: [42, 68, 162],
    hindA: [48, 38, 108],
    hindB: [28, 44, 118],
    vein: 'rgba(170, 160, 228, 0.34)',
    body: 'rgba(30, 26, 48, 0.96)',
    thorax: 'rgba(40, 34, 62, 0.98)',
    band: 'rgba(116, 98, 168, 0.35)'
  },
  {
    name: 'gray_black',
    foreA: [64, 68, 76],
    foreB: [34, 36, 42],
    hindA: [46, 48, 54],
    hindB: [24, 26, 30],
    vein: 'rgba(150, 156, 168, 0.30)',
    body: 'rgba(22, 23, 27, 0.96)',
    thorax: 'rgba(34, 36, 42, 0.98)',
    band: 'rgba(118, 122, 132, 0.32)'
  },
  {
    name: 'dark_burgundy',
    foreA: [112, 28, 46],
    foreB: [74, 18, 34],
    hindA: [84, 22, 36],
    hindB: [52, 14, 24],
    vein: 'rgba(196, 112, 128, 0.30)',
    body: 'rgba(38, 18, 24, 0.96)',
    thorax: 'rgba(52, 22, 30, 0.98)',
    band: 'rgba(154, 66, 84, 0.34)'
  },
  {
    name: 'dark_terracotta',
    foreA: [132, 64, 40],
    foreB: [94, 44, 28],
    hindA: [104, 48, 30],
    hindB: [68, 32, 20],
    vein: 'rgba(206, 144, 112, 0.30)',
    body: 'rgba(42, 26, 20, 0.96)',
    thorax: 'rgba(58, 34, 24, 0.98)',
    band: 'rgba(166, 96, 66, 0.34)'
  }
];
const MOTH_MORPH_CRYSTAL_TONES = {
  violet_blue: { hue: 262, sat: 58, lit: 30 },
  gray_black: { hue: 224, sat: 22, lit: 22 },
  dark_burgundy: { hue: 344, sat: 64, lit: 28 },
  dark_terracotta: { hue: 18, sat: 60, lit: 32 }
};

class Moth {
  constructor(boundsWidth = 1280, boundsHeight = 720, options = {}) {
    this.id = 'moth';
    this.uid = options.uid ?? nextMothUid++;
    this.morphIndex = typeof options.morphIndex === 'number' ? options.morphIndex : (this.uid - 1);
    this.morph = MOTH_MORPHS[Math.abs(this.morphIndex) % MOTH_MORPHS.length];
    this.margin = options.margin ?? 36;
    this.hitRadius = options.hitRadius ?? 24;
    this.fearRadius = 95;
    this.hunterFearRadius = 112;
    this.reset(boundsWidth, boundsHeight, true);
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

    // Кувырок по клику, освобождение из сети, пыльца и вихрь от Ліквідатора
    this.tangleClickCount = 0;
    this.tangleGraceTimer = 0;
    this.tumbleTimer = 0;
    this.tumbleDir = 1;
    this.tumbleAngle = 0;
    this.gustTimer = 0;
    this.gustVx = 0;
    this.gustVy = 0;
    this.pollen = [];
    this.mantisConduct = null;

    // Сценарий 2: Перелив крыльев в хороводе светлячков
    this.lightDanceBlend = 0;
    this.lightDancePhase = 0;

    // Сценарий 3: Короткий импульс испуга от Домовика-имитатора
    this.fleeBoostTimer = 0;
    this.fleeAngle = 0;

    // Сценарий 4: «Тихий привал у друзи» (посадка на друзу Кристала)
    this.crystalPerch = null;
    this.crystalPerchCheckTimer = randomBetween(3.5, 5.0);
    this.crystalPerchCooldown = randomBetween(22, 42);

    // Таймер ожидания возвращения на экран после ликвидации (60–90 сек)
    this.respawnTimer = 0;
    this._pendingBoundsW = w;
    this._pendingBoundsH = h;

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

    this.mantisConduct = null;
    this.crystalPerch = null;
    this.clearEntanglement();
    if (Array.isArray(damageMarks)) {
      this.clearOwnedMarks(damageMarks);
    }

    // Если моль уже скрыта в ожидании респавна — завершаем выход сразу
    if (this.isHidden || this.state === 'eliminated') {
      this.respawnTimer = 0;
      this.state = 'flutter';
      this.cocoonProgress = 0;
      this.opacity = 1;
      this.wingFold = 0;
      this.fearTimer = 0;
      this.pauseTimer = 0;
      this.pollen.length = 0;
      this.isEntering = false;
      this.isExiting = false;
      this.exitComplete = true;
      return;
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

  get isHidden() {
    return this.respawnTimer > 0;
  }

  beginRespawnHide(boundsWidth = 1280, boundsHeight = 720, damageMarks = null) {
    if (this.isHidden || this.isExiting || this.exitComplete) return;
    const w = Math.max(220, boundsWidth || this._pendingBoundsW || 1280);
    const h = Math.max(220, boundsHeight || this._pendingBoundsH || 720);

    this.mantisConduct = null;
    this.crystalPerch = null;
    this.clearEntanglement();
    if (Array.isArray(damageMarks)) {
      this.clearOwnedMarks(damageMarks);
    }

    this.isCaught = false;
    this.eatProgress = 0;
    this.isEntering = false;
    this.isExiting = false;
    this.exitComplete = false;
    this.state = 'flutter';
    this.cocoonProgress = 0;
    this.opacity = 1;
    this.wingFold = 0;
    this.fearTimer = 0;
    this.pauseTimer = 0;
    this.tumbleTimer = 0;
    this.gustTimer = 0;
    this.fleeBoostTimer = 0;
    this.pollen.length = 0;

    this._pendingBoundsW = w;
    this._pendingBoundsH = h;
    this.respawnTimer = randomBetween(RESPAWN_MIN_SEC, RESPAWN_MAX_SEC);
    this.x = -9999;
    this.y = -9999;
  }

  clearEntanglement() {
    this.tangledInWeb = null;
    this.tangleTimer = 0;
    this.tangleAnchorX = null;
    this.tangleAnchorY = null;
    this.tangleClickCount = 0;
  }

  canMakeHole() {
    return this.holesMade < this.maxHoles;
  }

  resize(width, height) {
    const w = Math.max(220, width || 1280);
    const h = Math.max(220, height || 720);
    const safeW = Math.max(this.margin + 10, w - this.margin);
    const safeH = Math.max(this.margin + 10, h - this.margin);
    this._pendingBoundsW = w;
    this._pendingBoundsH = h;

    if (this.isHidden) return;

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
    this.mantisConduct = null;
    this.crystalPerch = null;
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
    if (this.isHidden || this.isEntering || this.isExiting || this.exitComplete || this.isCaught) return false;
    if (this.state === 'cocooned' || this.state === 'eliminated') return false;
    const dx = px - this.x;
    const dy = py - this.y;
    return dx * dx + dy * dy <= this.hitRadius * this.hitRadius;
  }

  spawnPollenCloud(count = 7, speedMul = 1.0) {
    const morph = this.morph || MOTH_MORPHS[0];
    const baseCol = morph.foreA || [120, 90, 160];
    const pollenFill = `rgb(${Math.min(255, baseCol[0] + 55)}, ${Math.min(255, baseCol[1] + 55)}, ${Math.min(255, baseCol[2] + 55)})`;
    for (let i = 0; i < count; i += 1) {
      if (this.pollen.length >= 24) this.pollen.shift();
      const ang = randomBetween(0, Math.PI * 2);
      const spd = randomBetween(16, 46) * speedMul;
      this.pollen.push({
        x: this.x + randomBetween(-5, 5),
        y: this.y + randomBetween(-5, 5),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - randomBetween(4, 14),
        r: randomBetween(1.1, 2.3),
        life: 1.0,
        decay: randomBetween(1.1, 1.8),
        color: pollenFill
      });
    }
  }

  updatePollen(dt) {
    if (this.pollen.length === 0) return;
    const drag = Math.pow(0.28, dt);
    for (let i = this.pollen.length - 1; i >= 0; i -= 1) {
      const p = this.pollen[i];
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= p.decay * dt;
      if (p.life <= 0) {
        this.pollen.splice(i, 1);
      }
    }
  }

  applyStagVortex(dt, stagBeetles) {
    if (!Array.isArray(stagBeetles) || stagBeetles.length === 0) return;
    if (this.tangledInWeb || this.state === 'cocooned' || this.state === 'eliminated') return;

    const vortexRadius = 155;
    for (let i = 0; i < stagBeetles.length; i += 1) {
      const b = stagBeetles[i];
      if (!b || b.exitComplete) continue;
      const isRushing = b.state === 'wing_rush' || b.state === 'cleanup_exit_fly';
      if (!isRushing) continue;

      const dx = this.x - b.x;
      const dy = this.y - b.y;
      const dist = Math.hypot(dx, dy);
      if (dist > vortexRadius || dist < 0.01) continue;

      const strength = 1 - dist / vortexRadius;
      const nx = dx / dist;
      const ny = dy / dist;
      const bCos = Math.cos(b.heading || 0);
      const bSin = Math.sin(b.heading || 0);
      // Поток отбрасывает в сторону и чуть вперёд по следу жука
      const pushSpeed = (135 + 150 * strength);
      this.gustVx = (nx * 0.78 + bCos * 0.22) * pushSpeed;
      this.gustVy = (ny * 0.78 + bSin * 0.22) * pushSpeed;
      this.gustTimer = Math.max(this.gustTimer, 0.45 + 0.35 * strength);
      this.crystalPerch = null;
      this.fearTimer = Math.max(this.fearTimer, 0.7);
      if (this.state === 'piercing') {
        this.state = 'flutter';
        this.pauseTimer = 0;
        this.wingFold = 0;
      }
      if (Math.random() < dt * 14) {
        this.spawnPollenCloud(2, 1.15);
      }
      break;
    }
  }

  toggleClicked() {
    if (this.isHidden || this.isEntering || this.isExiting || this.exitComplete) return;
    if (this.state === 'cocooned' || this.state === 'eliminated') return;
    this.mantisConduct = null;
    this.crystalPerch = null;

    // Если моль запуталась в паутине — 2 клика помогают ей вырваться самой
    if (this.tangledInWeb) {
      this.tangleClickCount = (this.tangleClickCount || 0) + 1;
      this.spawnPollenCloud(6, 0.9);
      this.wingPhase += 2.2;
      if (this.tangleClickCount >= 2) {
        this.clearEntanglement();
        this.tangleGraceTimer = 2.6;
        if (this.state === 'targeted') {
          this.state = 'flutter';
        }
        this.wingFold = 0;
        this.tumbleDir = Math.random() < 0.5 ? -1 : 1;
        this.tumbleTimer = 0.48;
        this.tumbleAngle = randomBetween(0, Math.PI * 2);
        this.angle = this.tumbleAngle;
        this.spawnPollenCloud(9, 1.25);
      }
      return;
    }

    // Обычный клик: короткий кувырок и рывок в сторону со сбросом пыльцы
    if (this.state === 'piercing') {
      this.state = 'flutter';
      this.pauseTimer = 0;
      this.wingFold = 0;
    }
    this.tumbleDir = Math.random() < 0.5 ? -1 : 1;
    this.tumbleTimer = 0.46;
    this.tumbleAngle = normalizeAngle(this.angle + this.tumbleDir * randomBetween(1.15, 2.25));
    this.angle = this.tumbleAngle;
    this.fearTimer = Math.max(this.fearTimer, 0.55);
    this.spawnPollenCloud(8, 1.0);
  }

  markTargeted() {
    if (this.isHidden || this.isEntering || this.isExiting || this.exitComplete) return;
    if (this.state !== 'cocooned' && this.state !== 'eliminated') {
      this.mantisConduct = null;
      this.crystalPerch = null;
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
    if (!raw) return { x: this.x, y: this.y, dist: Infinity };

    let bestDist = Infinity;
    let bestX = this.x;
    let bestY = this.y;
    const progress = typeof raw.progress === 'number' ? raw.progress : 1;

    if (Array.isArray(raw.segments)) {
      for (let i = 0; i < raw.segments.length; i += 1) {
        const seg = raw.segments[i];
        if (!seg || progress <= (seg.appearAt ?? 0) + 0.02) continue;
        const cand =
          seg.type === 'curve'
            ? closestPointOnQuadCurve(this.x, this.y, seg.x1, seg.y1, seg.cx, seg.cy, seg.x2, seg.y2)
            : closestPointOnSegment(this.x, this.y, seg.x1, seg.y1, seg.x2, seg.y2);
        if (cand.dist < bestDist) {
          bestDist = cand.dist;
          bestX = cand.x;
          bestY = cand.y;
        }
      }
    } else if (Array.isArray(raw.threads)) {
      for (let i = 0; i < raw.threads.length; i += 1) {
        const th = raw.threads[i];
        if (!th || progress <= (th.appearAt ?? 0) + 0.02) continue;
        const cand = closestPointOnQuadCurve(this.x, this.y, th.x1, th.y1, th.cx, th.cy, th.x2, th.y2);
        if (cand.dist < bestDist) {
          bestDist = cand.dist;
          bestX = cand.x;
          bestY = cand.y;
        }
      }
    }

    if (bestDist < Infinity) {
      return { x: bestX, y: bestY, dist: bestDist };
    }

    const cx = webEntry.x ?? raw.centerX ?? this.x;
    const cy = webEntry.y ?? raw.centerY ?? this.y;
    const fallbackR = webEntry.radius ?? raw.radius ?? (raw.active !== undefined ? GENTLE_CUSTOM_WEB_BASE_RADIUS * (raw.scale ?? 1) : 85);
    const r = Math.min(fallbackR, Math.max(18, Math.hypot(this.x - cx, this.y - cy)));
    const ang = Math.atan2(this.y - cy, this.x - cx);
    const fx = cx + Math.cos(ang) * r;
    const fy = cy + Math.sin(ang) * r;
    return {
      x: fx,
      y: fy,
      dist: Math.hypot(this.x - fx, this.y - fy)
    };
  }

  checkCreatedWebsEntanglement(createdWebs, dt) {
    if (!Array.isArray(createdWebs) || createdWebs.length === 0) return false;
    if (this.tangleGraceTimer > 0 || this.tangledInWeb || this.state === 'targeted' || this.state === 'cocooned' || this.state === 'eliminated') {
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
        if (!threadPt || threadPt.dist > 26) continue;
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
    this.mantisConduct = null;
    this.crystalPerch = null;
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
      if (m && (m.mothUid === this.uid || m.ownerId === this.uid)) {
        if (!m.healing || (m.healDelay || 0) > 0.45) {
          m.healing = true;
          m.healProgress = m.healProgress || 0;
          m.healDelay = randomBetween(0, 0.35);
          m.healSpeed = randomBetween(0.65, 1.1);
        }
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
      const isOrbiter = Array.isArray(watcherEvent.orbitMoths) && watcherEvent.orbitMoths.includes(this);
      const distFromHole = Math.hypot(this.x - watcherEvent.x, this.y - watcherEvent.y);
      if (isOrbiter || distFromHole <= 190) {
        this.state = 'flutter';
        this.wingFold = 0;
        this.fearTimer = Math.max(this.fearTimer, randomBetween(1.1, 1.6));
        const fleeAngle = Math.atan2(this.y - watcherEvent.y, this.x - watcherEvent.x);
        this.fleeAngle = normalizeAngle(fleeAngle + randomBetween(-0.45, 0.45));
        this.fleeBoostTimer = Math.max(this.fleeBoostTimer || 0, 1.15);
        this.angle = this.fleeAngle;
        if (typeof this.spawnPollenCloud === 'function') {
          this.spawnPollenCloud(5, 1.1);
        }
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

    if (
      (watcherEvent.phase === 'pause_before_eyes' || watcherEvent.phase === 'watching') &&
      Array.isArray(watcherEvent.orbitMoths) &&
      watcherEvent.orbitMoths.includes(this)
    ) {
      if (this.state === 'piercing') {
        this.state = 'flutter';
      }
      this.wingFold = Math.max(0, this.wingFold - dt * 6.0);
      this.watcherOrbitAngle = normalizeAngle(
        this.watcherOrbitAngle + this.watcherOrbitDir * dt * (1.05 * this.watcherSpeedFactor)
      );

      const orbitR = 54 + this.watcherRadiusOffset * 0.9;
      const goalX = clamp(watcherEvent.x + Math.cos(this.watcherOrbitAngle) * orbitR, this.margin, safeW);
      const goalY = clamp(watcherEvent.y + Math.sin(this.watcherOrbitAngle) * (orbitR * 0.82), this.margin, safeH);

      const dx = goalX - this.x;
      const dy = goalY - this.y;
      const dist = Math.hypot(dx, dy);
      const desiredAngle = Math.atan2(dy, dx);
      this.angle = normalizeAngle(
        this.angle + normalizeAngle(desiredAngle - this.angle) * Math.min(1, dt * 5.2)
      );

      const orbitSpeed = dist > 42 ? this.baseSpeed * 1.45 : this.baseSpeed * 1.05;
      this.speed += (orbitSpeed - this.speed) * Math.min(1, dt * 6.0);
      this.wingPhase += dt * 26;

      const flutterOffset = Math.sin(this.wingPhase * 0.45) * 0.16;
      this.x = clamp(this.x + Math.cos(this.angle + flutterOffset) * this.speed * dt, this.margin, safeW);
      this.y = clamp(this.y + Math.sin(this.angle + flutterOffset) * this.speed * dt, this.margin, safeH);
      return true;
    }

    return false;
  }

  updateMantisConductBehavior(dt, safeW, safeH, context = {}) {
    const mc = this.mantisConduct;
    if (!mc) return false;

    if (
      this.isCaught ||
      this.tangledInWeb ||
      this.state === 'targeted' ||
      this.state === 'cocooned' ||
      this.state === 'eliminated' ||
      this.isEntering ||
      this.isExiting ||
      this.exitComplete
    ) {
      this.mantisConduct = null;
      return false;
    }

    mc.timeout = (mc.timeout ?? 0) - dt;
    if (mc.timeout <= 0) {
      this.mantisConduct = null;
      return false;
    }

    if (this.state === 'piercing') {
      this.state = 'flutter';
      this.pauseTimer = 0;
    }
    this.wingFold = Math.max(0, this.wingFold - dt * 6.0);
    this.fearTimer = 0;

    if (mc.phase === 'gather') {
      const mantis = mc.mantis;
      const mantisActive = Boolean(
        mantis &&
        context.mantis === mantis &&
        !mantis.exitComplete &&
        !mantis.isEntering &&
        !mantis.isExiting &&
        (mantis.state === 'conduct_moths_gather' || mantis.state === 'conduct_moths_dispatch')
      );
      if (!mantisActive) {
        this.mantisConduct = null;
        return false;
      }

      const center = typeof mantis.getMothConductOrbitCenter === 'function'
        ? mantis.getMothConductOrbitCenter()
        : { x: mantis.x, y: mantis.y };
      const rMul = mantis.state === 'conduct_moths_dispatch' ? 0.72 : 1.0;
      const orbitR = (mc.orbitRadius || 42) * rMul;
      mc.orbitAngle = normalizeAngle((mc.orbitAngle || 0) + (mc.orbitDir || 1) * (mc.orbitSpeed || 2.2) * dt);

      const goalX = clamp(center.x + Math.cos(mc.orbitAngle) * orbitR, this.margin, safeW);
      const goalY = clamp(center.y + Math.sin(mc.orbitAngle) * orbitR, this.margin, safeH);

      const dx = goalX - this.x;
      const dy = goalY - this.y;
      const dist = Math.hypot(dx, dy);
      const desiredAngle = Math.atan2(dy, dx);
      const turnRate = dist > 55 ? 4.8 : 6.8;
      this.angle = normalizeAngle(
        this.angle + normalizeAngle(desiredAngle - this.angle) * Math.min(1, dt * turnRate)
      );

      const targetSpeed = dist > 60 ? this.baseSpeed * 1.95 : this.baseSpeed * 1.25;
      this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 6.5);
      this.wingPhase += dt * (dist > 60 ? 28 : 24);

      const flutterOffset = Math.sin(this.wingPhase * 0.45) * 0.14;
      this.x = clamp(this.x + Math.cos(this.angle + flutterOffset) * this.speed * dt, this.margin, safeW);
      this.y = clamp(this.y + Math.sin(this.angle + flutterOffset) * this.speed * dt, this.margin, safeH);

      mc.pollenTimer = (mc.pollenTimer ?? 0.6) - dt;
      if (mc.pollenTimer <= 0) {
        mc.pollenTimer = randomBetween(0.55, 1.15);
        this.spawnPollenCloud(3, 0.85);
      }
      return true;
    }

    if (mc.phase === 'dispatch') {
      const hunter = context.acidSpider;
      const web = mc.targetWeb;
      const webOk = Boolean(
        hunter &&
        !hunter.exitComplete &&
        hunter.state !== 'exiting' &&
        hunter.state !== 'brush_cleanup' &&
        web &&
        Array.isArray(hunter.webs) &&
        hunter.webs.includes(web) &&
        (web.progress ?? 0) > 0.35 &&
        typeof web.centerX === 'number' &&
        typeof web.centerY === 'number'
      );
      if (!webOk) {
        this.mantisConduct = null;
        return false;
      }

      const webR = web.radius ?? 98;
      let tx = typeof mc.goalX === 'number' ? mc.goalX : web.centerX;
      let ty = typeof mc.goalY === 'number' ? mc.goalY : web.centerY;
      // Если окно изменило размер и сеть сместилась — подтягиваем точку к новому центру сети
      if (Math.hypot(tx - web.centerX, ty - web.centerY) > webR) {
        tx = web.centerX;
        ty = web.centerY;
        mc.goalX = tx;
        mc.goalY = ty;
      }
      tx = clamp(tx, this.margin, safeW);
      ty = clamp(ty, this.margin, safeH);

      const dx = tx - this.x;
      const dy = ty - this.y;
      const dist = Math.hypot(dx, dy);
      const desiredAngle = Math.atan2(dy, dx);
      this.angle = normalizeAngle(
        this.angle + normalizeAngle(desiredAngle - this.angle) * Math.min(1, dt * 6.2)
      );

      const dispatchSpeed = this.baseSpeed * 1.85;
      this.speed += (dispatchSpeed - this.speed) * Math.min(1, dt * 7.0);
      this.wingPhase += dt * 30;

      const flutterOffset = Math.sin(this.wingPhase * 0.45) * 0.12;
      this.x = clamp(this.x + Math.cos(this.angle + flutterOffset) * this.speed * dt, this.margin, safeW);
      this.y = clamp(this.y + Math.sin(this.angle + flutterOffset) * this.speed * dt, this.margin, safeH);

      if (this.checkCreatedWebsEntanglement(context.createdWebs, dt)) {
        this.mantisConduct = null;
        return true;
      }

      if (dist <= 20) {
        this.mantisConduct = null;
        this.damageTimer = randomBetween(4.5, 7.2);
        this.spawnPollenCloud(4, 0.9);
      }
      return true;
    }

    this.mantisConduct = null;
    return false;
  }

  getCrystalMorphTone() {
    const morphName = this.morph && this.morph.name ? this.morph.name : 'violet_blue';
    return MOTH_MORPH_CRYSTAL_TONES[morphName] || MOTH_MORPH_CRYSTAL_TONES.violet_blue;
  }

  abortCrystalPerch(scared = false, withPollen = true, awayFromX = null, awayFromY = null) {
    const wasPerched = Boolean(this.crystalPerch && this.crystalPerch.phase === 'perch');
    this.crystalPerch = null;
    this.crystalPerchCooldown = randomBetween(90, 160);
    this.wingFold = 0;
    this.damageTimer = Math.max(this.damageTimer || 0, randomBetween(5.2, 8.0));

    if (withPollen && (wasPerched || scared)) {
      this.spawnPollenCloud(scared ? 7 : 6, scared ? 1.1 : 0.85);
    }
    if (scared) {
      this.fearTimer = Math.max(this.fearTimer, 0.75);
      if (typeof awayFromX === 'number' && typeof awayFromY === 'number') {
        this.angle = normalizeAngle(Math.atan2(this.y - awayFromY, this.x - awayFromX) + randomBetween(-0.3, 0.3));
      } else {
        this.angle = normalizeAngle(this.angle + randomBetween(-1.2, 1.2));
      }
    } else if (wasPerched) {
      this.angle = normalizeAngle(this.angle + randomBetween(-1.0, 1.0));
    }
  }

  updateCrystalPerchBehavior(dt, cursorX, cursorY, safeW, safeH, context = {}) {
    if (this.crystalPerchCooldown > 0) {
      this.crystalPerchCooldown = Math.max(0, this.crystalPerchCooldown - dt);
    }

    const watcherBusy = Boolean(context.watcherEvent && context.watcherEvent.phase !== 'idle');
    const mEv = context.mothLightEvent;
    const inLightDance = Boolean(mEv && mEv.phase === 'orbiting' && mEv.targetMoth === this);
    const hunter = context.acidSpider;
    const hunterActive = Boolean(
      hunter &&
      !hunter.exitComplete &&
      hunter.state !== 'exiting' &&
      hunter.state !== 'brush_cleanup' &&
      typeof hunter.x === 'number' &&
      typeof hunter.y === 'number'
    );

    if (this.crystalPerch) {
      const cp = this.crystalPerch;
      const st = cp.stick;

      // Прерывания от приоритетных событий или потери Кристала
      if (
        this.isCaught ||
        this.tangledInWeb ||
        this.state !== 'flutter' ||
        this.isEntering ||
        this.isExiting ||
        this.exitComplete ||
        this.mantisConduct ||
        watcherBusy ||
        inLightDance ||
        !st ||
        st.exitComplete ||
        st.isEntering ||
        st.isExiting ||
        (Array.isArray(context.stickInsects) && !context.stickInsects.includes(st))
      ) {
        this.abortCrystalPerch(false, false);
        return false;
      }

      // Прерывание при движении Кристала
      const stickCalm = st.state === 'idle' || (st.state === 'deep_hide' && !st.deepHideAligning);
      if (!stickCalm) {
        const spooked = st.state === 'walk_fast';
        this.abortCrystalPerch(spooked, true, st.x, st.y);
        return false;
      }

      // Прерывание от курсора
      const hasValidCursor = cursorX > -5000 && cursorY > -5000;
      if (hasValidCursor && Math.hypot(cursorX - this.x, cursorY - this.y) <= this.fearRadius) {
        this.abortCrystalPerch(true, true, cursorX, cursorY);
        return false;
      }

      // Прерывание при приближении Мисливця
      if (hunterActive && Math.hypot(hunter.x - this.x, hunter.y - this.y) <= 260) {
        this.abortCrystalPerch(true, true, hunter.x, hunter.y);
        return false;
      }

      cp.timeout -= dt;
      if (cp.timeout <= 0) {
        this.abortCrystalPerch(false, true);
        return false;
      }

      const clPos = typeof st.getCrystalClusterWorldCenter === 'function'
        ? st.getCrystalClusterWorldCenter()
        : { x: st.x, y: st.y };

      if (cp.phase === 'orbit') {
        cp.timer -= dt;
        cp.orbitAngle = normalizeAngle(cp.orbitAngle + cp.orbitDir * cp.orbitSpeed * dt);
        const prog = clamp(1 - cp.timer / Math.max(0.5, cp.orbitDuration), 0, 1);
        const orbitR = lerp(cp.orbitRadius, 12, prog);

        const goalX = clamp(clPos.x + Math.cos(cp.orbitAngle) * orbitR, this.margin, safeW);
        const goalY = clamp(clPos.y + Math.sin(cp.orbitAngle) * orbitR, this.margin, safeH);
        const dx = goalX - this.x;
        const dy = goalY - this.y;
        const dist = Math.hypot(dx, dy);
        const desiredAngle = Math.atan2(dy, dx);
        this.angle = normalizeAngle(
          this.angle + normalizeAngle(desiredAngle - this.angle) * Math.min(1, dt * (dist > 50 ? 4.2 : 5.8))
        );

        const targetSpeed = dist > 55 ? this.baseSpeed * 1.15 : this.baseSpeed * 0.72;
        this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 5.5);
        this.wingFold = Math.max(0, this.wingFold - dt * 6.0);
        this.wingPhase += dt * (dist > 55 ? 24 : 18);

        const flutterOffset = Math.sin(this.wingPhase * 0.45) * 0.18;
        this.x = clamp(this.x + Math.cos(this.angle + flutterOffset) * this.speed * dt, this.margin, safeW);
        this.y = clamp(this.y + Math.sin(this.angle + flutterOffset) * this.speed * dt, this.margin, safeH);

        if (cp.timer <= 0 && Math.hypot(clPos.x - this.x, clPos.y - this.y) <= 56) {
          cp.phase = 'perch';
          cp.timer = randomBetween(4.0, 6.0);
          cp.offX = randomBetween(-12, 12);
          cp.offY = randomBetween(-11, 10);
          cp.perchAngle = normalizeAngle(Math.atan2(clPos.y - this.y, clPos.x - this.x));
          cp.tinted = false;
        }
        return true;
      }

      // Фаза 'perch': спокойный привал на друзе со сложенными крыльями
      cp.timer -= dt;
      const perchX = clamp(clPos.x + cp.offX, this.margin, safeW);
      const perchY = clamp(clPos.y + cp.offY, this.margin, safeH);
      const dx = perchX - this.x;
      const dy = perchY - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 2.2) {
        const step = Math.min(dist, 44 * dt);
        this.x += (dx / dist) * step;
        this.y += (dy / dist) * step;
        this.angle = normalizeAngle(this.angle + normalizeAngle(Math.atan2(dy, dx) - this.angle) * Math.min(1, dt * 5.5));
        this.wingFold = Math.min(1, this.wingFold + dt * 3.8);
        this.wingPhase += dt * 14;
      } else {
        this.x = perchX;
        this.y = perchY;
        this.angle = normalizeAngle(this.angle + normalizeAngle(cp.perchAngle - this.angle) * Math.min(1, dt * 4.0));
        this.wingFold = Math.min(1, this.wingFold + dt * 5.4);
        this.wingPhase += dt * 4;
      }

      if (dist <= 10 && !cp.tinted) {
        cp.tinted = true;
        if (typeof st.applyResonanceTone === 'function') {
          const tone = this.getCrystalMorphTone();
          st.applyResonanceTone(tone.hue, tone.sat, tone.lit, randomBetween(10, 15), {
            mode: 'moth_perch',
            maxGlow: 0.48,
            spreadDeg: 10,
            partialCount: 2
          });
        }
      }

      if (cp.timer <= 0) {
        this.abortCrystalPerch(false, true);
        return false;
      }
      return true;
    }

    // Проверка запуска нового привала (по редкому таймеру)
    if (
      this.crystalPerchCooldown > 0 ||
      this.state !== 'flutter' ||
      this.fearTimer > 0 ||
      this.tumbleTimer > 0 ||
      this.gustTimer > 0 ||
      this.fleeBoostTimer > 0 ||
      this.isCaught ||
      this.tangledInWeb ||
      this.mantisConduct ||
      watcherBusy ||
      inLightDance
    ) {
      return false;
    }

    this.crystalPerchCheckTimer -= dt;
    if (this.crystalPerchCheckTimer > 0) return false;
    this.crystalPerchCheckTimer = randomBetween(4.0, 5.2);

    if (Math.random() >= 0.42) return false;

    const sticks = context.stickInsects;
    if (!Array.isArray(sticks) || sticks.length === 0) return false;

    if (hunterActive && Math.hypot(hunter.x - this.x, hunter.y - this.y) <= 260) {
      return false;
    }

    const moths = context.moths;
    let bestStick = null;
    let bestDist = 520;
    let bestPosX = 0;
    let bestPosY = 0;

    for (let i = 0; i < sticks.length; i += 1) {
      const st = sticks[i];
      if (!st || st.exitComplete || st.isEntering || st.isExiting) continue;
      const stickCalm = st.state === 'idle' || (st.state === 'deep_hide' && !st.deepHideAligning);
      if (!stickCalm) continue;

      // Не больше 1 моли на один Кристал
      let occupied = false;
      if (Array.isArray(moths)) {
        for (let j = 0; j < moths.length; j += 1) {
          const other = moths[j];
          if (other && other !== this && other.crystalPerch && other.crystalPerch.stick === st) {
            occupied = true;
            break;
          }
        }
      }
      if (occupied) continue;

      const clPos = typeof st.getCrystalClusterWorldCenter === 'function'
        ? st.getCrystalClusterWorldCenter()
        : { x: st.x, y: st.y };
      if (hunterActive && Math.hypot(hunter.x - clPos.x, hunter.y - clPos.y) <= 260) continue;

      const d = Math.hypot(clPos.x - this.x, clPos.y - this.y);
      if (d <= bestDist) {
        bestDist = d;
        bestStick = st;
        bestPosX = clPos.x;
        bestPosY = clPos.y;
      }
    }

    if (!bestStick) return false;

    const orbitDur = randomBetween(2.5, 4.0);
    this.crystalPerch = {
      stick: bestStick,
      phase: 'orbit',
      timer: orbitDur,
      orbitDuration: orbitDur,
      timeout: 14.0,
      orbitAngle: Math.atan2(this.y - bestPosY, this.x - bestPosX),
      orbitDir: Math.random() < 0.5 ? -1 : 1,
      orbitRadius: randomBetween(28, 38),
      orbitSpeed: randomBetween(1.45, 2.05),
      offX: 0,
      offY: 0,
      perchAngle: this.angle,
      tinted: false
    };
    return true;
  }

  updateEchoMothFollowBehavior(dt, cursorX, cursorY, safeW, safeH, w, h, context = {}) {
    const em = context.echoMoth;
    if (!em || typeof em.isVisibleForFollowers !== 'function' || !em.isVisibleForFollowers()) {
      return false;
    }

    if (
      this.isCaught ||
      this.tangledInWeb ||
      this.mantisConduct ||
      this.state === 'targeted' ||
      this.state === 'cocooned' ||
      this.state === 'eliminated' ||
      this.fearTimer > 0 ||
      this.tumbleTimer > 0 ||
      this.gustTimer > 0 ||
      this.fleeBoostTimer > 0
    ) {
      return false;
    }

    // Не перебиваем парный танец и хоровод со светлячками
    const mp = context.mothPairEvent;
    if (mp && mp.phase === 'active' && (mp.mothA === this || mp.mothB === this)) {
      return false;
    }
    const mEv = context.mothLightEvent;
    if (mEv && mEv.phase === 'orbiting' && mEv.targetMoth === this) {
      return false;
    }

    // Безопасный выход при появлении курсора или близкого Мисливця
    const hasValidCursor = cursorX > -5000 && cursorY > -5000;
    if (hasValidCursor) {
      const curDx = cursorX - this.x;
      const curDy = cursorY - this.y;
      if (curDx * curDx + curDy * curDy <= this.fearRadius * this.fearRadius) {
        this.fearTimer = 0.75;
        this.angle = normalizeAngle(Math.atan2(-curDy, -curDx));
        return false;
      }
    }
    const hunter = context.acidSpider;
    if (
      hunter &&
      !hunter.exitComplete &&
      hunter.state !== 'exiting' &&
      hunter.state !== 'brush_cleanup'
    ) {
      const hunterFearR = this.hunterFearRadius + 24;
      const hDx = hunter.x - this.x;
      const hDy = hunter.y - this.y;
      if (hDx * hDx + hDy * hDy <= hunterFearR * hunterFearR) {
        return false;
      }
    }

    // Проверяем притяжение: близко к самой Эхо-моли или к её чёрной пыльце
    const eDx = em.x - this.x;
    const eDy = em.y - this.y;
    let attracted = eDx * eDx + eDy * eDy <= 240 * 240;
    if (!attracted && Array.isArray(em.pollen) && em.pollen.length > 0) {
      const pollenR = 95;
      const pollenRSq = pollenR * pollenR;
      const pollenList = em.pollen;
      for (let i = 0; i < pollenList.length; i += 1) {
        const p = pollenList[i];
        if (!p || p.life <= 0.15) continue;
        const pDx = p.x - this.x;
        if (Math.abs(pDx) > pollenR) continue;
        const pDy = p.y - this.y;
        if (Math.abs(pDy) > pollenR) continue;
        if (pDx * pDx + pDy * pDy <= pollenRSq) {
          attracted = true;
          break;
        }
      }
    }
    if (!attracted) return false;

    // Выстраиваемся «паровозиком»: каждая следующая моль держится за хвостом предыдущей
    let leader = em;
    let trainPos = 0;
    const moths = context.moths;
    if (Array.isArray(moths)) {
      const trainR = 260;
      const trainRSq = trainR * trainR;
      for (let i = 0; i < moths.length; i += 1) {
        const other = moths[i];
        if (other === this) break;
        if (
          !other ||
          other.isHidden ||
          other.isCaught ||
          other.tangledInWeb ||
          other.exitComplete ||
          other.state === 'targeted' ||
          other.state === 'cocooned' ||
          other.state === 'eliminated'
        ) {
          continue;
        }
        const oDx = other.x - em.x;
        if (Math.abs(oDx) > trainR) continue;
        const oDy = other.y - em.y;
        if (Math.abs(oDy) > trainR) continue;
        if (oDx * oDx + oDy * oDy <= trainRSq) {
          leader = other;
          trainPos += 1;
          if (trainPos >= 5) return false;
        }
      }
    }

    if (this.state === 'piercing') {
      this.state = 'flutter';
      this.pauseTimer = 0;
    }
    this.crystalPerch = null;
    this.wingFold = Math.max(0, this.wingFold - dt * 6.0);

    const followGap = leader === em ? 32 : 26;
    const leaderAng = typeof leader.angle === 'number' ? leader.angle : 0;
    const tx = clamp(leader.x - Math.cos(leaderAng) * followGap, this.margin, safeW);
    const ty = clamp(leader.y - Math.sin(leaderAng) * followGap, this.margin, safeH);

    const dx = tx - this.x;
    const dy = ty - this.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > 2) {
      const desired = Math.atan2(dy, dx);
      const turnRate = dist > 50 ? 4.8 : 6.4;
      this.angle = normalizeAngle(
        this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * turnRate)
      );
    }

    const targetSpeed = dist > 55 ? this.baseSpeed * 1.45 : this.baseSpeed * 1.05;
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 6.0);
    this.wingPhase += dt * (dist > 55 ? 25 : 21);

    const flutterOffset = Math.sin(this.wingPhase * 0.45) * 0.16;
    this.x = clamp(this.x + Math.cos(this.angle + flutterOffset) * this.speed * dt, this.margin, safeW);
    this.y = clamp(this.y + Math.sin(this.angle + flutterOffset) * this.speed * dt, this.margin, safeH);

    this.avoidGentleCornerWeb(context.gentleSpider, w, h, dt);
    this.checkCreatedWebsEntanglement(context.createdWebs, dt);
    return true;
  }

  updateMothPairBehavior(dt, cursorX, cursorY, safeW, safeH, w, h, context = {}) {
    const mp = context.mothPairEvent;
    if (!mp || mp.phase !== 'active') return false;
    const isA = mp.mothA === this;
    const isB = mp.mothB === this;
    if (!isA && !isB) return false;

    if (
      this.isCaught ||
      this.tangledInWeb ||
      this.mantisConduct ||
      this.state === 'targeted' ||
      this.state === 'cocooned' ||
      this.state === 'eliminated'
    ) {
      return false;
    }

    // Если курсор подошёл вплотную — срываем танец и улетаем
    const hasValidCursor = cursorX > -5000 && cursorY > -5000;
    if (hasValidCursor) {
      const curDx = cursorX - this.x;
      const curDy = cursorY - this.y;
      if (curDx * curDx + curDy * curDy <= this.fearRadius * this.fearRadius) {
        this.fearTimer = 0.75;
        this.angle = normalizeAngle(Math.atan2(-curDy, -curDx));
        return false;
      }
    }

    if (this.state === 'piercing') {
      this.state = 'flutter';
      this.pauseTimer = 0;
    }
    this.crystalPerch = null;
    this.wingFold = Math.max(0, this.wingFold - dt * 6.0);

    const tx = clamp(isA ? mp.targetAX : mp.targetBX, this.margin, safeW);
    const ty = clamp(isA ? mp.targetAY : mp.targetBY, this.margin, safeH);
    const dx = tx - this.x;
    const dy = ty - this.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > 2) {
      const desired = Math.atan2(dy, dx);
      const turnRate = dist > 55 ? 5.2 : 7.0;
      this.angle = normalizeAngle(
        this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * turnRate)
      );
    }

    const targetSpeed = dist > 65 ? this.baseSpeed * 1.65 : this.baseSpeed * 1.15;
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 6.5);
    this.wingPhase += dt * (dist > 65 ? 26 : 22);

    const flutterOffset = Math.sin(this.wingPhase * 0.45) * 0.14;
    this.x = clamp(this.x + Math.cos(this.angle + flutterOffset) * this.speed * dt, this.margin, safeW);
    this.y = clamp(this.y + Math.sin(this.angle + flutterOffset) * this.speed * dt, this.margin, safeH);

    this.avoidGentleCornerWeb(context.gentleSpider, w, h, dt);
    this.checkCreatedWebsEntanglement(context.createdWebs, dt);

    if (Math.random() < dt * 0.85) {
      this.spawnPollenCloud(2, 0.75);
    }
    return true;
  }

  update(dt, cursorX, cursorY, boundsWidth = 1280, boundsHeight = 720, context = {}) {
    if (this.exitComplete) return;
    if (this.respawnTimer > 0) {
      this._pendingBoundsW = Math.max(220, boundsWidth || context.boundsWidth || this._pendingBoundsW || 1280);
      this._pendingBoundsH = Math.max(220, boundsHeight || context.boundsHeight || this._pendingBoundsH || 720);
      this.respawnTimer = Math.max(0, this.respawnTimer - dt);
      if (this.respawnTimer <= 0) {
        this.enterFromEdge(this._pendingBoundsW, this._pendingBoundsH);
      }
      return;
    }
    this.idleBlend = context.idleBlend || 0;
// Сценарий 2: Плавный перелив крылышек в хороводе светлячков
    const mEv = context && context.mothLightEvent;
    const inLightDance = Boolean(mEv && mEv.phase === 'orbiting' && mEv.targetMoth === this);
  if (inLightDance) {
    this.crystalPerch = null;
    this.lightDanceBlend = Math.min(1, this.lightDanceBlend + dt * 2.2);
      this.lightDancePhase += dt * 4.6;
    } else if (this.lightDanceBlend > 0) {
      this.lightDanceBlend = Math.max(0, this.lightDanceBlend - dt * 1.8);
    }
this.updatePollen(dt);
    if (this.tangleGraceTimer > 0) {
      this.tangleGraceTimer = Math.max(0, this.tangleGraceTimer - dt);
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

    // Кувырок и рывок в сторону после клика
    if (this.tumbleTimer > 0) {
      this.tumbleTimer = Math.max(0, this.tumbleTimer - dt);
      const k = this.tumbleTimer / 0.46;
      const dashSpeed = 165 * (0.35 + 0.65 * k);
      const maxX = Math.max(this.margin + 10, (boundsWidth || 1280) - this.margin);
      const maxY = Math.max(this.margin + 10, (boundsHeight || 720) - this.margin);
      this.x = clamp(this.x + Math.cos(this.tumbleAngle) * dashSpeed * dt, this.margin, maxX);
      this.y = clamp(this.y + Math.sin(this.tumbleAngle) * dashSpeed * dt, this.margin, maxY);
      this.wingPhase += dt * 36;
    }

    // Снос воздушным вихрем от пролетающего Ліквідатора
    this.applyStagVortex(dt, context.stagBeetles);
    if (this.gustTimer > 0) {
      this.gustTimer = Math.max(0, this.gustTimer - dt);
      const decay = Math.pow(0.18, dt);
      this.gustVx *= decay;
      this.gustVy *= decay;
      const maxX = Math.max(this.margin + 10, (boundsWidth || 1280) - this.margin);
      const maxY = Math.max(this.margin + 10, (boundsHeight || 720) - this.margin);
      this.x = clamp(this.x + this.gustVx * dt, this.margin, maxX);
      this.y = clamp(this.y + this.gustVy * dt, this.margin, maxY);
      this.wingPhase += dt * 42;
    }

    const activeDamageMarks = Array.isArray(context.damageMarks) ? context.damageMarks : null;
    const w = Math.max(220, boundsWidth || context.boundsWidth || 1280);
    const h = Math.max(220, boundsHeight || context.boundsHeight || 720);
    const safeW = Math.max(this.margin + 10, w - this.margin);
    const safeH = Math.max(this.margin + 10, h - this.margin);

    this.colorPhase = (this.colorPhase + dt * 1.6) % TWO_PI;
    if (this.wingPhase > TWO_PI * 100) this.wingPhase %= TWO_PI;
    if (this.lightDancePhase > TWO_PI * 100) this.lightDancePhase %= TWO_PI;
    if (this.cocoonPhase > TWO_PI * 100) this.cocoonPhase %= TWO_PI;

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
      this.beginRespawnHide(w, h, activeDamageMarks);
      return;
    }

    // Поймана Регентом: слабое трепетание, плавное уменьшение и исчезновение в лапах
    if (this.isCaught) {
      const mantisHoldingMe = Boolean(
        context.mantis &&
        !context.mantis.exitComplete &&
        context.mantis.state === 'eating_moth' &&
        context.mantis.caughtMoth === this
      );
      if (!mantisHoldingMe) {
        const wasNearlyEaten = (this.eatProgress || 0) >= 0.65;
        this.isCaught = false;
        this.eatProgress = 0;
        if (wasNearlyEaten) {
          this.beginRespawnHide(w, h, activeDamageMarks);
          return;
        }
        this.opacity = 1;
        this.wingFold = 0;
      } else {
        this.mantisConduct = null;
        this.crystalPerch = null;
        const prog = clamp(this.eatProgress || 0, 0, 1);
        this.wingPhase += dt * lerp(26, 8, prog);
        this.wingFold = lerp(0.25, 0.85, prog);
        this.opacity = clamp(1 - Math.pow(prog, 1.5), 0, 1);
        if (Math.random() < dt * 3.5) {
          this.spawnPollenCloud(1, 0.55);
        }
        return;
      }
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
      this.crystalPerch = null;
      return;
    }

    if (this.updateMantisConductBehavior(dt, safeW, safeH, context)) {
      this.crystalPerch = null;
      return;
    }

    // Приоритет 1: единый слот activeSceneSlot (фигуры и сцены не перехватываются парным танцем/привалом)
    const cozy = context.cozyScene;
    let formSlot = null;
    if (cozy && cozy.formationCount > 0 && Array.isArray(cozy.formationSlots)) {
      for (let i = 0; i < cozy.formationCount; i += 1) {
        const fs = cozy.formationSlots[i];
        if (fs && fs.role === 'moth' && fs.ref === this) {
          formSlot = fs;
          break;
        }
      }
    }
    if (cozy && (cozy.moth === this || formSlot) && !this.isCaught && !this.tangledInWeb) {
      if (this.state === 'piercing') {
        this.state = 'flutter';
        this.pauseTimer = 0;
      }
      this.crystalPerch = null;
      const rawTx = formSlot ? formSlot.targetX : cozy.mothTargetX;
      const rawTy = formSlot ? formSlot.targetY : cozy.mothTargetY;
      const tx = clamp(rawTx, this.margin, safeW);
      const ty = clamp(rawTy, this.margin, safeH);
      const dx = tx - this.x;
      const dy = ty - this.y;
      const dist = Math.hypot(dx, dy);
      const isLoopMode = Boolean(formSlot) || cozy.mothMode === 'loop';
      if (dist > 3) {
        const desired = Math.atan2(dy, dx);
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 5.2));
        const spd = isLoopMode
          ? lerp(this.baseSpeed * 0.72, this.baseSpeed * 1.38, clamp(dist / 95, 0, 1))
          : lerp(this.baseSpeed * 0.45, this.baseSpeed * 1.15, clamp(dist / 85, 0, 1));
        const step = Math.min(dist, spd * dt);
        this.x = clamp(this.x + Math.cos(this.angle) * step, this.margin, safeW);
        this.y = clamp(this.y + Math.sin(this.angle) * step, this.margin, safeH);
        this.wingFold = Math.max(0, this.wingFold - dt * 5.0);
        this.wingPhase += dt * (isLoopMode ? 22 : 17);
      } else if (!isLoopMode) {
        this.wingFold = Math.min(0.88, this.wingFold + dt * 3.8);
        this.wingPhase += dt * 4.5;
      } else {
        this.wingFold = Math.max(0, this.wingFold - dt * 5.0);
        this.wingPhase += dt * 22;
      }
      return;
    }

    // Магия ведения Німфи (шлейф за стрекозой)
    if (
      this.dragonflyLead &&
      this.dragonflyLead.leader &&
      this.dragonflyLead.slot &&
      !this.isCaught &&
      !this.tangledInWeb &&
      !this.mantisConduct &&
      this.state !== 'targeted' &&
      this.state !== 'cocooned' &&
      this.state !== 'eliminated'
    ) {
      const dl = this.dragonflyLead;
      const leaderActive =
        !dl.leader.exitComplete &&
        !dl.leader.isExiting &&
        (dl.leader.state === 'lead_flock' ||
          ((dl.leader.state === 'rescue_firefly' || dl.leader.state === 'rescue_moth') && dl.leader.rescuePhase === 'escort'));
      if (!leaderActive) {
        this.dragonflyLead = null;
      } else {
        if (this.state === 'piercing') {
          this.state = 'flutter';
          this.pauseTimer = 0;
        }
        this.crystalPerch = null;
        this.wingFold = Math.max(0, this.wingFold - dt * 5.5);
        const dx = dl.slot.targetX - this.x;
        const dy = dl.slot.targetY - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 2) {
          const desired = Math.atan2(dy, dx);
          this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 5.2));
        }
        const targetSpd = dist > 55 ? this.baseSpeed * 1.4 : this.baseSpeed * 1.05;
        this.speed += (targetSpd - this.speed) * Math.min(1, dt * 5.5);
        this.wingPhase += dt * (dist > 55 ? 25 : 21);
        this.x = clamp(this.x + Math.cos(this.angle) * this.speed * dt, this.margin, safeW);
        this.y = clamp(this.y + Math.sin(this.angle) * this.speed * dt, this.margin, safeH);
        this.avoidGentleCornerWeb(context.gentleSpider, w, h, dt);
        this.checkCreatedWebsEntanglement(context.createdWebs, dt);
        return;
      }
    }

    if (this.updateMothPairBehavior(dt, cursorX, cursorY, safeW, safeH, w, h, context)) {
      return;
    }

    if (this.updateEchoMothFollowBehavior(dt, cursorX, cursorY, safeW, safeH, w, h, context)) {
      return;
    }

    if (this.updateCrystalPerchBehavior(dt, cursorX, cursorY, safeW, safeH, context)) {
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
      const calmAfterClear = (context.postClearCalmTimer || 0) > 0;
      const calmFactor = calmAfterClear ? 0.5 : 1.0;
      this.damageTimer -= dt * (isFeared ? 0.5 : 1.0) * (1 - (this.idleBlend || 0) * 0.65) * calmFactor;
      if (this.damageTimer <= 0) {
        const landChance = calmAfterClear ? 0.35 : 0.72;
        if (this.canMakeHole() && Math.random() < landChance) {
          this.state = 'piercing';
          this.fearTimer = 0;
          this.willChewOnLanding = Math.random() < (calmAfterClear ? 0.28 : 0.55);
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
    if (this.isHidden || this.exitComplete || this.opacity <= 0.01) return;

    // Облачко пыльцы (в мировых координатах)
    if (this.pollen && this.pollen.length > 0) {
      ctx.save();
      let lastColor = '';
      for (let i = 0; i < this.pollen.length; i += 1) {
        const p = this.pollen[i];
        const a = clamp(p.life, 0, 1) * 0.72 * this.opacity;
        if (a <= 0.01) continue;
        if (p.color !== lastColor) {
          ctx.fillStyle = p.color;
          lastColor = p.color;
        }
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.5 + 0.5 * p.life), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    const s = this.size;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.globalAlpha = this.opacity;

    // Без свечения и ореолов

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

    const tumbleSpin = this.tumbleTimer > 0
      ? this.tumbleDir * (1 - this.tumbleTimer / 0.46) * Math.PI * 2
      : 0;
    ctx.rotate(this.angle - Math.PI * 0.5 + tumbleSpin);

    if (this.isCaught) {
      const shrink = clamp(1 - (this.eatProgress || 0) * 0.82, 0.16, 1);
      ctx.scale(shrink, shrink);
    }

    const morph = this.morph || MOTH_MORPHS[0];
    const fold = clamp(this.wingFold || 0, 0, 1);
    const eyeOpen = clamp(1 - fold * 1.15, 0, 1);

    // В полёте крылья раскрыты и быстро дребезжат; при посадке складываются в треугольник
    const buzz = Math.sin(this.wingPhase * 3.4) * (1 - fold * 0.95);
    const buzzHind = Math.sin(this.wingPhase * 3.4 + 0.55) * (1 - fold * 0.95);

    const shiftA = 0.5 + 0.5 * Math.sin(this.colorPhase);
    const shiftB = 0.5 + 0.5 * Math.cos(this.colorPhase * 0.85 + 1.2);
    const dance = clamp(this.lightDanceBlend || 0, 0, 1);
    const shimmer = 0.5 + 0.5 * Math.sin(this.lightDancePhase || 0);

    mixRgb3Out(_mothFBase, morph.foreA, morph.foreB, shiftA);
    mixRgb3Out(_mothHBase, morph.hindA, morph.hindB, shiftB);

    if (dance > 0.001) {
      _mothDanceTop[0] = 255;
      _mothDanceTop[1] = Math.round(188 + shimmer * 64);
      _mothDanceTop[2] = Math.round(222 + shimmer * 33);
      _mothDanceBot[0] = Math.round(244 + shimmer * 11);
      _mothDanceBot[1] = Math.round(162 + shimmer * 80);
      _mothDanceBot[2] = Math.round(205 + shimmer * 48);
      mixRgb3Out(_mothFCol, _mothFBase, _mothDanceTop, dance);
      mixRgb3Out(_mothHCol, _mothHBase, _mothDanceBot, dance);
    } else {
      _mothFCol[0] = _mothFBase[0]; _mothFCol[1] = _mothFBase[1]; _mothFCol[2] = _mothFBase[2];
      _mothHCol[0] = _mothHBase[0]; _mothHCol[1] = _mothHBase[1]; _mothHCol[2] = _mothHBase[2];
    }

    const foreColor = `rgba(${_mothFCol[0]}, ${_mothFCol[1]}, ${_mothFCol[2]}, 0.94)`;
    const hindColor = `rgba(${_mothHCol[0]}, ${_mothHCol[1]}, ${_mothHCol[2]}, 0.92)`;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Плотное веретенообразное брюшко бражника (под крыльями, чтобы при посадке накрывалось ими)
    ctx.fillStyle = morph.body;
    ctx.strokeStyle = 'rgba(8, 8, 12, 0.92)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-s * 0.24, s * 0.08);
    ctx.bezierCurveTo(-s * 0.29, -s * 0.34, -s * 0.22, -s * 0.84, 0, -s * 1.18);
    ctx.bezierCurveTo(s * 0.22, -s * 0.84, s * 0.29, -s * 0.34, s * 0.24, s * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Поперечные полосы брюшка
    ctx.strokeStyle = morph.band;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let i = 0; i < MOTH_SEG_Y_RATIOS.length; i += 1) {
      const sy = s * MOTH_SEG_Y_RATIOS[i];
      const sw = s * MOTH_SEG_W_RATIOS[i];
      ctx.moveTo(-sw, sy);
      ctx.quadraticCurveTo(0, sy - s * 0.04, sw, sy);
    }
    ctx.stroke();

    // 2. Задние (широкие округлые) крылья — в полёте под передними, при посадке прячутся под них
    const hindSweep = 0.04 + fold * 1.06 + buzzHind * 0.19;
    const hindScaleX = 1 - fold * 0.48;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * s * (0.14 * (1 - fold * 0.65)), s * 0.06);
      ctx.rotate(-side * hindSweep);
      ctx.scale(hindScaleX, 1);

      const hSpan = s * 1.18;
      ctx.fillStyle = hindColor;
      ctx.strokeStyle = 'rgba(10, 10, 16, 0.88)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.04);
      ctx.quadraticCurveTo(side * hSpan * 0.62, s * 0.02, side * hSpan, -s * 0.18);
      ctx.bezierCurveTo(side * hSpan * 0.96, -s * 0.56, side * hSpan * 0.50, -s * 0.74, side * hSpan * 0.14, -s * 0.58);
      ctx.lineTo(0, -s * 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    // 3. Передние (мощные вытянутые, с мягко закруглённой вершиной) крылья бражника
    const foreSweep = -0.10 + fold * 1.18 + buzz * 0.20;
    const foreSpanScale = 1 - fold * 0.18;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * s * (0.15 * (1 - fold * 0.82)), s * 0.26);
      ctx.rotate(-side * foreSweep);

      const span = s * 1.88 * foreSpanScale;
      ctx.fillStyle = foreColor;
      ctx.strokeStyle = 'rgba(10, 10, 16, 0.92)';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.10);
      // Передний край с лёгким подъёмом и широкой закруглённой вершиной
      ctx.bezierCurveTo(side * span * 0.42, s * 0.34, side * span * 0.88, s * 0.38, side * span, s * 0.14);
      // Плавный выпуклый внешний край к заднему углу
      ctx.bezierCurveTo(side * span * 1.02, -s * 0.14, side * span * 0.68, -s * 0.38, side * span * 0.24, -s * 0.38);
      ctx.lineTo(0, -s * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Прожилки переднего крыла
      ctx.strokeStyle = morph.vein;
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(side * s * 0.08, s * 0.06);
      ctx.quadraticCurveTo(side * span * 0.48, s * 0.18, side * span * 0.88, s * 0.12);
      ctx.moveTo(side * s * 0.08, -s * 0.06);
      ctx.quadraticCurveTo(side * span * 0.44, -s * 0.06, side * span * 0.72, -s * 0.18);
      ctx.stroke();

      ctx.restore();
    }

    // 4. Массивная овальная грудь (спинка)
    ctx.fillStyle = morph.thorax;
    ctx.strokeStyle = 'rgba(8, 8, 12, 0.92)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(0, s * 0.22, s * 0.31, s * 0.33, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 5. Жёлтый глаз на спинке (без свечения; чётко виден в полёте, закрывается при посадке)
    const eyeY = s * 0.22;
    const eyeRx = s * 0.25;
    const eyeRy = s * 0.17 * eyeOpen;

    if (eyeOpen > 0.1) {
      ctx.fillStyle = '#f2cc38';
      ctx.strokeStyle = 'rgba(10, 9, 12, 0.92)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(-eyeRx, eyeY);
      ctx.quadraticCurveTo(0, eyeY - eyeRy * 1.45, eyeRx, eyeY);
      ctx.quadraticCurveTo(0, eyeY + eyeRy * 1.45, -eyeRx, eyeY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Вертикальный тёмный зрачок
      ctx.fillStyle = 'rgba(10, 8, 12, 0.96)';
      ctx.beginPath();
      ctx.ellipse(0, eyeY, Math.max(0.85, eyeRx * 0.25), Math.max(0.7, eyeRy * 0.82), 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Закрытый глаз — тонкая тёмная щель на спинке
      ctx.strokeStyle = 'rgba(12, 10, 14, 0.92)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-eyeRx * 0.88, eyeY);
      ctx.quadraticCurveTo(0, eyeY + s * 0.03, eyeRx * 0.88, eyeY);
      ctx.stroke();
    }

    // 6. Компактная голова и V-образные усики бражника
    ctx.fillStyle = morph.body;
    ctx.strokeStyle = 'rgba(8, 8, 12, 0.92)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(0, s * 0.56, s * 0.16, s * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(182, 174, 194, 0.85)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(-s * 0.08, s * 0.62);
    ctx.quadraticCurveTo(-s * 0.34, s * 0.86, -s * 0.64, s * 1.04);
    ctx.moveTo(s * 0.08, s * 0.62);
    ctx.quadraticCurveTo(s * 0.34, s * 0.86, s * 0.64, s * 1.04);
    ctx.stroke();

    ctx.restore();
  }
}

module.exports = Moth;