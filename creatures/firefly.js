const {
  GENTLE_CUSTOM_WEB_BASE_RADIUS,
  clamp,
  randomBetween,
  lerp,
  normalizeAngle,
  lerpHue,
  hslToString,
  closestPointOnSegment,
  closestPointOnQuadCurve,
  getGlowSprite: getFireflyGlowSprite
} = require('./utils.js');

const FIREFLY_BODY_SOLID = 'rgba(24, 24, 30, 0.92)';
const FIREFLY_ANTENNA_SOLID = 'rgba(210, 215, 235, 0.65)';

const MAX_SOCIAL_FIREFLIES = 2;
const MAX_FLIGHT_SPARKS = 6;
const RESPAWN_DURATION_SEC = 60;
const CONSUME_FADE_DURATION_SEC = 1.15;
const GROUP_MIN_FIREFLIES = 5;
const CLUSTER_TALK_MIN_COUNT = 5;
const CLUSTER_TALK_RADIUS = 130;
const CLUSTER_TALK_RADIUS_SQ = CLUSTER_TALK_RADIUS * CLUSTER_TALK_RADIUS;
const EVENT_CURIOSITY_RADIUS = 270;
const TWO_PI = Math.PI * 2;
const _clickWavePeers = [];

class Firefly {
  constructor(boundsWidth = 1280, boundsHeight = 720, options = {}) {
    this.id = 'firefly';
    this.margin = options.margin ?? 42;
    this.hitRadius = 22;
    this.hueStep = options.hueStep ?? 45;
    this.respawnTimer = 0;
    this._clusterPeers = [];
    this.reset(boundsWidth, boundsHeight, true, options.hue);
  }

  reset(boundsWidth = 1280, boundsHeight = 720, randomPos = true, initialHue = null) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);

    this.x = randomPos ? randomBetween(this.margin, w - this.margin) : w * 0.5;
    this.y = randomPos ? randomBetween(this.margin, h - this.margin) : h * 0.5;

    this.radius = randomBetween(3.0, 4.1);
    this.angle = randomBetween(0, Math.PI * 2);
    this.speed = randomBetween(24, 46);
    this.turnTimer = randomBetween(0.4, 1.25);

    this.pulsePhase = randomBetween(0, Math.PI * 2);
    this.pulseSpeed = randomBetween(2.3, 3.8);
    this.wingPhase = randomBetween(0, Math.PI * 2);
    this.hue = initialHue !== null ? ((initialHue % 360) + 360) % 360 : Math.floor(randomBetween(0, 360));

    this.socialState = 'drift';
    this.socialTimer = randomBetween(3.5, 6.5);
    this.socialCooldown = randomBetween(2.0, 4.5);
    this.socialTarget = null;
    this.groupHue = null;
    this.groupPhaseOffset = 0;
    this.blinkBurstTimer = 0;
    this.nearSpiderBlend = 0;
    this.startleCooldown = 0;

    this.eventInspectTimer = 0;
    this.eventInspectTarget = null;
    this.eventInspectCooldown = 0;
    this.lastHandledEventId = null;

    this.clickWaveHue = null;
    this.clickWaveTimer = 0;
    this.clickWaveDelay = 0;

    this._clWaveDelay = 0;
    this._clWaveActive = false;
    this._clWhiteBlend = 0;
    this._colorLockActive = false;

    this.clusterTalkTimer = 0;
    this.clusterTalkCooldown = randomBetween(1.5, 3.5);
    this.clusterCheckTimer = randomBetween(0.15, 0.55);
    this.clusterTalkPhase = randomBetween(0, Math.PI * 2);
    this.clusterHueTimer = 0;
    this.clusterBaseHue = this.hue;

    // Состояния плавного вылета и ухода через верхнюю грань
    this.isEntering = false;
    this.isExiting = false;
    this.exitComplete = false;
    this.enterTargetX = null;
    this.enterTargetY = null;
    this.exitTargetX = null;
    this.exitTargetY = null;

    // Параметры участия в пасхалке «Живое созвездие»
    this.constellationGlowBoost = 0;
    this.lastConstellationClimaxId = 0;
    this.lastConstellationDisperseId = 0;

    // Дирижирование Регента (плавный сбор вокруг него и разлёт к Кристаллам)
    this.mantisConduct = null;

    // Притяжение к пульсирующим рогам жука-оленя в маскировке
    this.hornBeaconTarget = null;
    this.hornBeaconAngle = randomBetween(0, Math.PI * 2);
    this.hornBeaconDir = Math.random() < 0.5 ? 1 : -1;
    this.hornBeaconRadius = randomBetween(34, 62);

    this.crystalAckTimer = 0;
    this.crystalAckCooldown = randomBetween(8, 16);
    this.crystalAckCheckTimer = randomBetween(0.4, 0.65);

    this.isTangled = false;
this.gratitudeTarget = null;
    this.gratitudeTimer = 0;
    this.gratitudeAngle = 0;
    this.gratitudeDir = 1;
    this.gratitudeFlashPhase = 0;
    this.gratitudeRadius = 40;
    this.tangledAge = 0;
    this.tangleGraceTimer = 0;
    this.tangleAnchorX = null;
    this.tangleAnchorY = null;
    this.tangledWebType = null;
    this.tangledWebRef = null;

    this.isConsumed = false;
    this.consumeFadeTimer = 0;
    this.consumeFadeDuration = CONSUME_FADE_DURATION_SEC;
    this.respawnTimer = 0;
    this._pendingBoundsW = w;
    this._pendingBoundsH = h;

    if (!this.sparks || this.sparks.length !== MAX_FLIGHT_SPARKS) {
      this.sparks = [];
      for (let i = 0; i < MAX_FLIGHT_SPARKS; i += 1) {
        this.sparks.push({
          active: false,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          swirlDir: 1,
          swirlSpeed: 2,
          r: 1,
          life: 0,
          decay: 1.5,
          hue: 0
        });
      }
    } else {
      for (let i = 0; i < MAX_FLIGHT_SPARKS; i += 1) {
        this.sparks[i].active = false;
      }
    }
    this.sparkTimer = randomBetween(0.65, 1.15);
  }

  enterFromEdge(boundsWidth = 1280, boundsHeight = 720, gentleSpider = null) {
    const w = Math.max(200, boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || 720);
    const safeW = Math.max(this.margin + 20, w - this.margin);
    const safeH = Math.max(this.margin + 20, h - this.margin);

    // Исключаем зону домашней паутины Домовика в верхнем левом углу
    const cornerSafeR = this.getCornerWebSafeRadius(gentleSpider);
    const minEnterX = Math.min(
      Math.max(this.margin + 18, cornerSafeR > 0 ? cornerSafeR + 28 : this.margin + 18),
      Math.max(this.margin + 18, safeW - 24)
    );

    // Если светлячок сейчас улетал — просто разворачиваем его обратно на экран
    if (this.isExiting && !this.exitComplete) {
      this.isExiting = false;
      this.exitComplete = false;
      this.exitTargetX = null;
      this.exitTargetY = null;
      this.enterTargetX = clamp(this.x + randomBetween(-70, 70), minEnterX, safeW);
      this.enterTargetY = clamp(randomBetween(85, 200), this.margin + 16, safeH);
      this.isEntering = this.y < this.margin;
      if (!this.isEntering) {
        this.angle = Math.atan2(this.enterTargetY - this.y, this.enterTargetX - this.x);
      }
      return;
    }

    const savedHue = this.hue;
    this.reset(w, h, false, savedHue);
    this.x = randomBetween(minEnterX, Math.max(minEnterX + 12, safeW - 18));
    this.y = -randomBetween(24, 58);
    this.enterTargetX = clamp(this.x + randomBetween(-85, 85), minEnterX, safeW);
    this.enterTargetY = clamp(randomBetween(85, 210), this.margin + 16, safeH);
    this.angle = Math.atan2(this.enterTargetY - this.y, this.enterTargetX - this.x);
    this.isEntering = true;
    this.isExiting = false;
    this.exitComplete = false;
  }

  beginExitToEdge(boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(200, boundsWidth || 1280);
    const safeW = Math.max(this.margin + 20, w - this.margin);

    this.clearEntanglementState();
    this.calmAlertFlashes();

    // Если светлячок уже скрыт после съедения — сразу завершаем выход
    if (this.isHidden || this.isConsumed) {
      this.isConsumed = false;
      this.consumeFadeTimer = 0;
      this.respawnTimer = 0;
      this.isEntering = false;
      this.isExiting = false;
      this.exitComplete = true;
      return;
    }

    this.isEntering = false;
    this.isExiting = true;
    this.exitComplete = false;
    this.exitTargetX = clamp(this.x + randomBetween(-75, 75), this.margin, safeW);
    this.exitTargetY = -52;
  }

  get isHidden() {
    return this.respawnTimer > 0;
  }

  resize(width, height) {
    const w = Math.max(200, width || 1280);
    const h = Math.max(200, height || 720);
    const safeW = Math.max(this.margin + 10, w - this.margin);
    const safeH = Math.max(this.margin + 10, h - this.margin);
    this._pendingBoundsW = w;
    this._pendingBoundsH = h;

    if (this.isExiting) {
      this.exitTargetX = clamp(this.exitTargetX ?? this.x, this.margin, safeW);
      this.exitTargetY = -52;
      return;
    }
    if (this.isEntering) {
      this.enterTargetX = clamp(this.enterTargetX ?? this.x, this.margin, safeW);
      this.enterTargetY = clamp(this.enterTargetY ?? 140, this.margin + 10, safeH);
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
    if (this.eventInspectTarget) {
      this.eventInspectTarget.x = clamp(this.eventInspectTarget.x, this.margin, safeW);
      this.eventInspectTarget.y = clamp(this.eventInspectTarget.y, this.margin, safeH);
    }
  }

  isPointNear(px, py) {
    if (this.isHidden || this.isConsumed || this.isEntering || this.isExiting || this.exitComplete) return false;
    const dx = px - this.x;
    const dy = py - this.y;
    return dx * dx + dy * dy <= this.hitRadius * this.hitRadius;
  }

  clearEntanglementState() {
    this.isTangled = false;
    this.tangledAge = 0;
    this.tangledWebType = null;
    this.tangledWebRef = null;
    this.tangleAnchorX = null;
    this.tangleAnchorY = null;
    this.socialState = 'drift';
    this.groupHue = null;
    this.clusterTalkTimer = 0;
  }

  calmAlertFlashes() {
    this.blinkBurstTimer = 0;
    this.nearSpiderBlend = 0;
    this.clusterTalkTimer = 0;
    this.eventInspectTimer = 0;
    this.eventInspectTarget = null;
    this.constellationGlowBoost = 0;
    this.hornBeaconTarget = null;
    this.crystalAckTimer = 0;
    this.mantisConduct = null;
    this.dragonflyLead = null;
    this.gratitudeTarget = null;
    this.gratitudeTimer = 0;
    this.socialTarget = null;
  }

  spawnFlightSpark() {
    let slot = null;
    for (let i = 0; i < this.sparks.length; i += 1) {
      if (!this.sparks[i].active) {
        slot = this.sparks[i];
        break;
      }
    }
    if (!slot) return;
    const backAngle = this.angle + Math.PI + randomBetween(-0.55, 0.55);
    const driftSpeed = randomBetween(8, 16);
    slot.active = true;
    slot.x = this.x - Math.cos(this.angle) * (this.radius * 1.4);
    slot.y = this.y - Math.sin(this.angle) * (this.radius * 1.4);
    slot.vx = Math.cos(backAngle) * driftSpeed;
    slot.vy = Math.sin(backAngle) * driftSpeed;
    slot.swirlDir = Math.random() < 0.5 ? -1 : 1;
    slot.swirlSpeed = randomBetween(1.8, 3.1);
    slot.r = randomBetween(0.85, 1.3);
    slot.life = 1;
    slot.decay = randomBetween(1.3, 1.9);
    slot.hue = this.hue;
  }

  updateSparks(dt) {
    const drag = Math.pow(0.62, dt);
    for (let i = 0; i < this.sparks.length; i += 1) {
      const sp = this.sparks[i];
      if (!sp.active) continue;
      const rotStep = sp.swirlDir * sp.swirlSpeed * dt;
      const cosR = Math.cos(rotStep);
      const sinR = Math.sin(rotStep);
      const nvx = sp.vx * cosR - sp.vy * sinR;
      const nvy = sp.vx * sinR + sp.vy * cosR;
      sp.vx = nvx * drag;
      sp.vy = nvy * drag;

      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.life -= sp.decay * dt;

      if (sp.life <= 0) {
        sp.active = false;
      }
    }
  }

  startColorLockWave(_hue, _sat, _lit, _isWhite, delay = 0) {
    if (this.isHidden || this.isConsumed) return;
    this._clWaveDelay = Math.max(0, delay);
    this._clWaveActive = this._clWaveDelay <= 0;
    if (this._clWaveActive) {
      this.clickWaveTimer = 0;
      this.clickWaveHue = null;
      this.clickWaveDelay = 0;
      this.clusterTalkTimer = 0;
      this.blinkBurstTimer = Math.max(this.blinkBurstTimer, 0.55);
    }
  }

  receiveClickWave(targetHue, delay = 0, duration = 4.6) {
    if (this.isHidden || this.isConsumed || this._colorLockActive) return;
    this.clickWaveHue = ((targetHue % 360) + 360) % 360;
    this.clickWaveTimer = duration;
    this.clickWaveDelay = Math.max(0, delay);
    if (this.clickWaveDelay === 0) {
      this.applyClickWaveNow();
    }
  }

  applyClickWaveNow() {
    if (this.clickWaveHue === null) return;
    this.hue = this.clickWaveHue;
    this.groupHue = this.clickWaveHue;
    this.blinkBurstTimer = 0.65;
    this.angle = normalizeAngle(this.angle + randomBetween(-0.45, 0.45));
  }

  cycleColor(fireflies = null) {
    if (this.isHidden || this.isConsumed) return;
    const baseHue = this.clickWaveTimer > 0 && this.clickWaveHue !== null ? this.clickWaveHue : this.hue;
    const nextHue = (baseHue + this.hueStep) % 360;

    this.receiveClickWave(nextHue, 0, 4.6);

    if (Array.isArray(fireflies)) {
      _clickWavePeers.length = 0;
      const cx = this.x;
      const cy = this.y;
      for (let i = 0; i < fireflies.length; i += 1) {
        const f = fireflies[i];
        if (f && f !== this && !f.isHidden && !f.isConsumed) {
          _clickWavePeers.push(f);
        }
      }
      _clickWavePeers.sort(
        (a, b) =>
          (a.x - cx) * (a.x - cx) + (a.y - cy) * (a.y - cy) -
          ((b.x - cx) * (b.x - cx) + (b.y - cy) * (b.y - cy))
      );

      for (let idx = 0; idx < _clickWavePeers.length; idx += 1) {
        const other = _clickWavePeers[idx];
        const dist = Math.hypot(other.x - cx, other.y - cy);
        const stepDelay = clamp(0.12 + idx * 0.13 + dist * 0.00045, 0.12, 1.35);
        other.receiveClickWave(nextHue, stepDelay, 4.6);
      }
    }
  }

  toggleClicked(fireflies = null) {
    this.cycleColor(fireflies);
  }

  findNearestThreadPointOnSpiderWeb(web, isHunterWeb = false) {
    if (!web) return null;
    let bestDist = Infinity;
    let bestX = this.x;
    let bestY = this.y;
    const progress = typeof web.progress === 'number' ? web.progress : 1;

    if (!isHunterWeb && Array.isArray(web.segments)) {
      for (let i = 0; i < web.segments.length; i += 1) {
        const seg = web.segments[i];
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
    } else if (isHunterWeb && Array.isArray(web.threads)) {
      for (let i = 0; i < web.threads.length; i += 1) {
        const th = web.threads[i];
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

    const cx = web.centerX ?? this.x;
    const cy = web.centerY ?? this.y;
    const rimR = (isHunterWeb ? (web.radius ?? 98) : GENTLE_CUSTOM_WEB_BASE_RADIUS * (web.scale ?? 1)) * 0.65;
    const ang = Math.atan2(this.y - cy, this.x - cx);
    const fx = cx + Math.cos(ang) * rimR;
    const fy = cy + Math.sin(ang) * rimR;
    return {
      x: fx,
      y: fy,
      dist: Math.hypot(this.x - fx, this.y - fy)
    };
  }

  entangleInWeb(anchorX, anchorY, webType = 'spider', webRef = null) {
    if (this.isHidden || this.isConsumed || this.isTangled || this.tangleGraceTimer > 0) return;
    if (!webRef) return;
    this.clearEntanglementState();
    this.eventInspectTimer = 0;
    this.eventInspectTarget = null;
    this.isTangled = true;
    this.tangledAge = 0;
    this.tangledWebType = webType;
    this.tangledWebRef = webRef;

    const pt = anchorX !== undefined && anchorY !== undefined
      ? { x: anchorX, y: anchorY }
      : { x: this.x, y: this.y };
    this.tangleAnchorX = pt.x;
    this.tangleAnchorY = pt.y;
    this.x = pt.x;
    this.y = pt.y;
    this.blinkBurstTimer = 0.75;
  }

  releaseFromWeb() {
    this.clearEntanglementState();
    this.tangleGraceTimer = 3.6;
    this.socialCooldown = 3.0;
    this.angle = normalizeAngle(this.angle + Math.PI * 0.65 + randomBetween(-0.4, 0.4));
    this.blinkBurstTimer = 0.85;
  }
startGratitudeOrbit(spider) {
    if (!spider || this.isHidden || this.isConsumed || this.isExiting) return;
    this.gratitudeTarget = spider;
    this.gratitudeTimer = 3.2 + Math.random() * 1.2;
    this.gratitudeAngle = Math.atan2(this.y - spider.y, this.x - spider.x);
    this.gratitudeDir = Math.random() < 0.5 ? 1 : -1;
    this.gratitudeFlashPhase = 0;
    this.gratitudeRadius = 36 + Math.random() * 10;
  }
  isTangledWebStillActive(gentleSpider, acidSpider, createdWebs = null) {
    if (!this.tangledWebRef) return false;
    const ref = this.tangledWebRef;
    if (ref.active === false) return false;
    if (typeof ref.progress === 'number' && ref.progress <= 0) return false;

    if (Array.isArray(createdWebs) && createdWebs.some((cw) => cw && (cw.ref === ref || cw === ref))) {
      return true;
    }
    if (this.tangledWebType === 'hunter') {
      return Boolean(
        acidSpider &&
        !acidSpider.exitComplete &&
        Array.isArray(acidSpider.webs) &&
        acidSpider.webs.includes(ref) &&
        (ref.progress ?? 0) > 0
      );
    }
    if (this.tangledWebType === 'spider') {
      const cw = gentleSpider?.customWeb;
      if (cw && ref === cw) {
        return Boolean(!gentleSpider.exitComplete && cw.active && (cw.progress ?? 0) > 0);
      }
      return Boolean(
        gentleSpider &&
        !gentleSpider.exitComplete &&
        Array.isArray(gentleSpider.createdWebs) &&
        gentleSpider.createdWebs.includes(ref) &&
        (ref.progress ?? 1) > 0
      );
    }
    return false;
  }

  beginConsumeFade(boundsWidth = 1280, boundsHeight = 720) {
    if (this.isHidden || this.isConsumed) return;
    this.clearEntanglementState();
    this.calmAlertFlashes();
    this.isConsumed = true;
    this.consumeFadeTimer = this.consumeFadeDuration;
    this._pendingBoundsW = Math.max(200, boundsWidth || 1280);
    this._pendingBoundsH = Math.max(200, boundsHeight || 720);
  }

  finalizeConsumedHide() {
    this.isConsumed = false;
    this.consumeFadeTimer = 0;
    for (let i = 0; i < this.sparks.length; i += 1) {
      this.sparks[i].active = false;
    }
    this.respawnTimer = RESPAWN_DURATION_SEC;
    this.x = -9999;
    this.y = -9999;
  }

  checkWebEntanglement(gentleSpider, acidSpider = null, createdWebs = null, dt = 0.033) {
    if (this.isHidden || this.isConsumed || this.isTangled || this.tangleGraceTimer > 0) return;
    if ((this.idleBlend || 0) > 0.05 && Math.random() < this.idleBlend * 0.55) return;

    if (Array.isArray(createdWebs)) {
      for (const cwEntry of createdWebs) {
        if (!cwEntry || cwEntry.isHomeCornerWeb) continue;
        const ref = cwEntry.ref || cwEntry;
        if (ref.active === false) continue;
        if (typeof ref.progress === 'number' && ref.progress < 0.35) continue;
        const wx = cwEntry.x ?? ref.centerX;
        const wy = cwEntry.y ?? ref.centerY;
        const rad = cwEntry.radius ?? ref.radius ?? (ref.active !== undefined ? GENTLE_CUSTOM_WEB_BASE_RADIUS * (ref.scale ?? 1) : 98);
        if (typeof wx !== 'number' || typeof wy !== 'number') continue;
        const dxW = this.x - wx;
        const dyW = this.y - wy;
        if (dxW * dxW + dyW * dyW <= rad * rad) {
          const isHunter = cwEntry.owner === 'realistic_spider' || Array.isArray(ref.threads);
          const chancePerSec = isHunter ? 0.55 : (gentleSpider?.predatorMode ? 0.65 : 0.45);
          if (Math.random() < chancePerSec * dt) {
            const threadPt = this.findNearestThreadPointOnSpiderWeb(ref, isHunter);
            if (!threadPt || threadPt.dist > 24) continue;
            this.entangleInWeb(
              threadPt.x,
              threadPt.y,
              isHunter ? 'hunter' : 'spider',
              ref
            );
            return;
          }
        }
      }
      return;
    }

    const cw = gentleSpider?.customWeb;
    if (gentleSpider && !gentleSpider.exitComplete && cw && cw.active && cw.progress >= 0.35) {
      const webRadius = GENTLE_CUSTOM_WEB_BASE_RADIUS * (cw.scale ?? 1);
      const dist = Math.hypot(this.x - cw.centerX, this.y - cw.centerY);
      if (dist <= webRadius) {
        const chancePerSec = gentleSpider.predatorMode ? 0.65 : 0.45;
        if (Math.random() < chancePerSec * dt) {
          const threadPt = this.findNearestThreadPointOnSpiderWeb(cw, false);
          if (threadPt && threadPt.dist <= 24) {
            this.entangleInWeb(threadPt.x, threadPt.y, 'spider', cw);
            return;
          }
        }
      }
    }

    const hunterWebs = acidSpider?.webs;
    if (acidSpider && !acidSpider.exitComplete && Array.isArray(hunterWebs) && hunterWebs.length > 0) {
      for (const hw of hunterWebs) {
        if (!hw || (hw.progress ?? 0) < 0.35) continue;
        const hRadius = hw.radius ?? 98;
        const dist = Math.hypot(this.x - hw.centerX, this.y - hw.centerY);
        if (dist <= hRadius) {
          if (Math.random() < 0.55 * dt) {
            const threadPt = this.findNearestThreadPointOnSpiderWeb(hw, true);
            if (!threadPt || threadPt.dist > 24) continue;
            this.entangleInWeb(threadPt.x, threadPt.y, 'hunter', hw);
            return;
          }
        }
      }
    }
  }

  countActiveFireflies(fireflies) {
    if (!Array.isArray(fireflies)) return 0;
    let count = 0;
    for (const f of fireflies) {
      if (f && !f.isHidden && !f.isConsumed) {
        count += 1;
      }
    }
    return count;
  }

  countActiveSocialFireflies(fireflies) {
    if (!Array.isArray(fireflies)) return 0;
    let count = 0;
    for (const f of fireflies) {
      if (f && f !== this && !f.isHidden && !f.isConsumed && !f.isTangled && f.socialState && f.socialState !== 'drift') {
        count += 1;
      }
    }
    return count;
  }

  getNearbyClusterPeers(fireflies) {
    const peers = this._clusterPeers;
    peers.length = 0;
    if (!Array.isArray(fireflies)) return peers;
    for (let i = 0; i < fireflies.length; i += 1) {
      const f = fireflies[i];
      if (!f || f.isHidden || f.isConsumed || f.isTangled) continue;
      const dx = f.x - this.x;
      const dy = f.y - this.y;
      if (dx * dx + dy * dy <= CLUSTER_TALK_RADIUS_SQ) {
        peers.push(f);
      }
    }
    return peers;
  }

  updateEcosystemCuriosity(dt, fireflies, gentleSpider, boundsWidth, boundsHeight, context = {}) {
    if (this.eventInspectCooldown > 0) {
      this.eventInspectCooldown = Math.max(0, this.eventInspectCooldown - dt);
    }

    if (this.eventInspectTimer > 0) {
      this.eventInspectTimer = Math.max(0, this.eventInspectTimer - dt);
      if (this.eventInspectTimer <= 0) {
        this.eventInspectTarget = null;
        this.eventInspectCooldown = randomBetween(5.5, 8.5);
      }
    }

    const ev = context.ecosystemEvent;
    if (
      !ev ||
      ev.id === undefined ||
      ev.id === this.lastHandledEventId ||
      this.eventInspectCooldown > 0 ||
      this.isTangled ||
      this.isConsumed ||
      this.isHidden
    ) {
      return;
    }

    if (gentleSpider && !gentleSpider.exitComplete && gentleSpider.predatorMode) {
      return;
    }

    if (!Array.isArray(fireflies) || fireflies.length < 2) return;

    const ex = ev.x;
    const ey = ev.y;
    if (typeof ex !== 'number' || typeof ey !== 'number') return;

    // Помечаем событие обработанным сразу, чтобы невыбранные Вогники не перебирали массив каждый кадр
    this.lastHandledEventId = ev.id;

    let best1 = null;
    let best1Dist = Infinity;
    let best2 = null;
    let best2Dist = Infinity;

    for (let i = 0; i < fireflies.length; i += 1) {
      const f = fireflies[i];
      if (!f || f.isHidden || f.isConsumed || f.isTangled || f.eventInspectCooldown > 0) continue;
      const d = Math.hypot(f.x - ex, f.y - ey);
      if (d > EVENT_CURIOSITY_RADIUS) continue;
      if (d < best1Dist) {
        best2 = best1;
        best2Dist = best1Dist;
        best1 = f;
        best1Dist = d;
      } else if (d < best2Dist) {
        best2 = f;
        best2Dist = d;
      }
    }

    if (!best2 || (best1 !== this && best2 !== this)) return;

    const safeW = Math.max(this.margin + 10, (boundsWidth || 1280) - this.margin);
    const safeH = Math.max(this.margin + 10, (boundsHeight || 720) - this.margin);
    const orbitAng = randomBetween(0, Math.PI * 2);
    const offsetDist = randomBetween(46, 74);

    this.eventInspectTimer = randomBetween(1.65, 2.3);
    this.eventInspectTarget = {
      x: clamp(ex + Math.cos(orbitAng) * offsetDist, this.margin, safeW),
      y: clamp(ey + Math.sin(orbitAng) * offsetDist, this.margin, safeH),
      phaseOffset: best1 === this ? 0 : Math.PI * 0.65
    };
    this.blinkBurstTimer = Math.max(this.blinkBurstTimer, 0.55);
  }

  tickClickWave(dt) {
    if (this._colorLockActive) {
      this.clickWaveTimer = 0;
      this.clickWaveHue = null;
      this.clickWaveDelay = 0;
      return false;
    }
    if (this.clickWaveTimer <= 0) return false;
    this.clickWaveTimer = Math.max(0, this.clickWaveTimer - dt);
    if (this.clickWaveDelay > 0) {
      this.clickWaveDelay = Math.max(0, this.clickWaveDelay - dt);
      if (this.clickWaveDelay <= 0) {
        this.applyClickWaveNow();
      }
    } else if (this.clickWaveHue !== null) {
      this.hue = this.clickWaveHue;
    }

    if (this.clickWaveTimer <= 0) {
      this.clickWaveHue = null;
      this.clickWaveDelay = 0;
    }
    return true;
  }

  updateClusterCommunication(dt, fireflies) {
    if (this.clusterTalkCooldown > 0) {
      this.clusterTalkCooldown = Math.max(0, this.clusterTalkCooldown - dt);
    }

    if (this.clusterTalkTimer > 0) {
      this.clusterTalkTimer = Math.max(0, this.clusterTalkTimer - dt);
      this.clusterTalkPhase += dt * 9.5;
      this.clusterHueTimer -= dt;

      if (this.clusterHueTimer <= 0) {
        this.clusterHueTimer = randomBetween(0.24, 0.45);
        this.clusterBaseHue = (this.clusterBaseHue + randomBetween(45, 135)) % 360;
      }

      if (this.clusterTalkTimer <= 0) {
        this.clusterTalkCooldown = randomBetween(6.0, 9.5);
        if (!this._colorLockActive) {
          this.hue = this.clusterBaseHue;
        }
      }
    } else if (this.clusterTalkCooldown <= 0 && !this.isTangled) {
      this.clusterCheckTimer -= dt;
      if (this.clusterCheckTimer <= 0) {
        this.clusterCheckTimer = randomBetween(0.35, 0.55) * (this.idleBlend > 0.3 ? 1.6 : 1.0);
        const cluster = this.getNearbyClusterPeers(fireflies);
        if (cluster.length >= CLUSTER_TALK_MIN_COUNT) {
          const talkDuration = randomBetween(2.6, 3.8);
          const cooldown = randomBetween(6.5, 9.5);
          for (let idx = 0; idx < cluster.length; idx += 1) {
            const peer = cluster[idx];
            if (peer.clusterTalkTimer <= 0) {
              peer.clusterTalkTimer = talkDuration;
              peer.clusterTalkCooldown = cooldown;
              peer.clusterTalkPhase = idx * 1.15;
              peer.clusterHueTimer = randomBetween(0.2, 0.42);
              peer.clusterBaseHue = (peer.hue + idx * 60) % 360;
            }
          }
        }
      }
    }

    if (this.clickWaveTimer > 0) {
      return;
    }

    if (this.clusterTalkTimer > 0 && !this._colorLockActive) {
      const blinkWave = 0.5 + 0.5 * Math.sin(this.clusterTalkPhase);
      if (blinkWave > 0.65) {
        this.hue = (this.clusterBaseHue + Math.floor(blinkWave * 50)) % 360;
      }
    }
  }

  getCornerWebSafeRadius(gentleSpider) {
    const cw = gentleSpider?.cornerWeb;
    if (!gentleSpider || gentleSpider.exitComplete || !cw || (cw.progress ?? 0) <= 0.1) {
      return 0;
    }
    const growth = clamp(cw.progress ?? 1, 0, 1);
    const activeReach = (cw.reach ?? 215) * (0.2 + 0.8 * growth);
    return activeReach + 24;
  }

  pickSocialRole(gentleSpider, fireflies, boundsWidth = 1280, boundsHeight = 720, postClearCalmTimer = 0) {
    const calmAfterClear = postClearCalmTimer > 0;
    this.socialState = 'drift';
    this.socialTimer = calmAfterClear ? randomBetween(5.5, 9.5) : randomBetween(3.5, 6.5);
    this.socialTarget = null;
    this.groupHue = null;

    if (!gentleSpider || gentleSpider.exitComplete || gentleSpider.state === 'scared' || gentleSpider.state === 'exiting' || gentleSpider.state === 'brush_cleanup' || this.socialCooldown > 0) {
      return;
    }

    if (gentleSpider.predatorMode) {
      this.socialCooldown = randomBetween(2.0, 4.0);
      return;
    }

    const minX = this.margin;
    const minY = this.margin;
    const maxX = Math.max(minX + 20, (boundsWidth || 1280) - this.margin);
    const maxY = Math.max(minY + 20, (boundsHeight || 720) - this.margin);
    const totalActive = this.countActiveFireflies(fireflies);
    const safeCornerR = this.getCornerWebSafeRadius(gentleSpider);
    const ox = gentleSpider.cornerWeb?.x ?? 0;
    const oy = gentleSpider.cornerWeb?.y ?? 0;

    if (totalActive > GROUP_MIN_FIREFLIES && Array.isArray(fireflies) && Math.random() < 0.42) {
      let peerCount = 0;
      let firstPeer = null;
      for (let i = 0; i < fireflies.length; i += 1) {
        const other = fireflies[i];
        if (
          other &&
          other !== this &&
          !other.isHidden &&
          !other.isConsumed &&
          !other.isTangled &&
          other.socialState === 'flock_blink'
        ) {
          if (firstPeer === null) firstPeer = other;
          peerCount += 1;
        }
      }
      const sharedHue = firstPeer && firstPeer.groupHue !== null
        ? firstPeer.groupHue
        : Math.floor(randomBetween(0, 360));
      const anchorX = firstPeer && firstPeer.socialTarget
        ? firstPeer.socialTarget.x
        : clamp(this.x + randomBetween(-55, 55), minX, maxX);
      const anchorY = firstPeer && firstPeer.socialTarget
        ? firstPeer.socialTarget.y
        : clamp(this.y + randomBetween(-55, 55), minY, maxY);

      if (safeCornerR <= 0 || Math.hypot(anchorX - ox, anchorY - oy) >= safeCornerR) {
        this.socialState = 'flock_blink';
        this.socialTimer = randomBetween(3.0, 5.2);
        this.groupHue = sharedHue;
        if (this.clickWaveTimer <= 0) {
          this.hue = sharedHue;
        }
        this.groupPhaseOffset = peerCount * 0.95;
        this.socialTarget = {
          x: clamp(anchorX + randomBetween(-32, 32), minX, maxX),
          y: clamp(anchorY + randomBetween(-32, 32), minY, maxY)
        };
        return;
      }
    }

    if (this.countActiveSocialFireflies(fireflies) >= MAX_SOCIAL_FIREFLIES) {
      this.socialCooldown = randomBetween(2.5, 4.5);
      return;
    }

    if (Math.random() < (calmAfterClear ? 0.84 : 0.62)) {
      this.socialCooldown = calmAfterClear ? randomBetween(3.5, 6.0) : randomBetween(2.0, 4.0);
      return;
    }

    if (gentleSpider.customWeb && gentleSpider.customWeb.active && Math.random() < 0.45) {
      const a = randomBetween(0, Math.PI * 2);
      const dist = randomBetween(24, 54);
      const tx = clamp(gentleSpider.customWeb.centerX + Math.cos(a) * dist, minX, maxX);
      const ty = clamp(gentleSpider.customWeb.centerY + Math.sin(a) * dist, minY, maxY);
      if (safeCornerR <= 0 || Math.hypot(tx - ox, ty - oy) >= safeCornerR) {
        this.socialState = 'lantern_web';
        this.socialTimer = randomBetween(2.8, 4.6);
        this.socialTarget = { x: tx, y: ty };
        return;
      }
    }

    const a = randomBetween(0, Math.PI * 2);
    const dist = randomBetween(42, 78);
    const tx = clamp(gentleSpider.x + Math.cos(a) * dist, minX, maxX);
    const ty = clamp(gentleSpider.y + Math.sin(a) * dist, minY, maxY);
    if (safeCornerR <= 0 || Math.hypot(tx - ox, ty - oy) >= safeCornerR) {
      this.socialState = 'blink_chat';
      this.socialTimer = randomBetween(2.4, 4.0);
      this.socialTarget = { x: tx, y: ty };
    }
  }

  keepOutsideCornerWeb(gentleSpider, boundsWidth = 1280, boundsHeight = 720) {
    const safeRadius = this.getCornerWebSafeRadius(gentleSpider);
    if (safeRadius <= 0) return;

    const cw = gentleSpider.cornerWeb;
    const ox = cw.x ?? 0;
    const oy = cw.y ?? 0;
    const dx = this.x - ox;
    const dy = this.y - oy;
    const dist = Math.hypot(dx, dy);

    if (dist < safeRadius) {
      const safeW = Math.max(this.margin + 10, (boundsWidth || 1280) - this.margin);
      const safeH = Math.max(this.margin + 10, (boundsHeight || 720) - this.margin);
      const nx = dist > 0.001 ? dx / dist : Math.cos(Math.PI * 0.25);
      const ny = dist > 0.001 ? dy / dist : Math.sin(Math.PI * 0.25);
      this.x = clamp(ox + nx * safeRadius, this.margin, safeW);
      this.y = clamp(oy + ny * safeRadius, this.margin, safeH);
      const pushAngle = Math.atan2(ny, nx);
      this.angle = normalizeAngle(pushAngle + randomBetween(-0.35, 0.35));
      if (this.socialState !== 'drift') {
        this.socialState = 'drift';
        this.groupHue = null;
        this.socialCooldown = randomBetween(3.0, 5.5);
      }
    }
  }

  updateConstellationBehavior(dt, w, h, constellationEvent) {
    if (!constellationEvent || !Array.isArray(constellationEvent.participants)) {
      this.constellationGlowBoost = Math.max(0, this.constellationGlowBoost - dt * 2.4);
      return false;
    }

    let slot = null;
    const parts = constellationEvent.participants;
    for (let i = 0; i < parts.length; i += 1) {
      if (parts[i] && parts[i].firefly === this) {
        slot = parts[i];
        break;
      }
    }
    if (!slot) {
      this.constellationGlowBoost = Math.max(0, this.constellationGlowBoost - dt * 2.4);
      return false;
    }

    if (constellationEvent.phase === 'dispersing') {
      if (constellationEvent.dispersePulseId > this.lastConstellationDisperseId) {
        this.lastConstellationDisperseId = constellationEvent.dispersePulseId;
        const outAngle = Math.atan2(this.y - constellationEvent.y, this.x - constellationEvent.x);
        this.angle = normalizeAngle(outAngle + randomBetween(-0.45, 0.45));
        this.blinkBurstTimer = Math.max(this.blinkBurstTimer, 0.75);
      }
      this.constellationGlowBoost = Math.max(0, this.constellationGlowBoost - dt * 2.2);
      return false;
    }

    if (
      constellationEvent.phase !== 'gathering' &&
      constellationEvent.phase !== 'orbiting' &&
      constellationEvent.phase !== 'climax'
    ) {
      this.constellationGlowBoost = Math.max(0, this.constellationGlowBoost - dt * 2.4);
      return false;
    }

    this.socialState = 'drift';
    this.clusterTalkTimer = 0;
    this.eventInspectTimer = 0;
    this.eventInspectTarget = null;

    if (
      constellationEvent.phase === 'climax' &&
      constellationEvent.climaxPulseId > this.lastConstellationClimaxId
    ) {
      this.lastConstellationClimaxId = constellationEvent.climaxPulseId;
      this.blinkBurstTimer = Math.max(this.blinkBurstTimer, 1.15);
      for (let i = 0; i < 3; i += 1) {
        this.spawnFlightSpark();
      }
    }

    const dx = slot.targetX - this.x;
    const dy = slot.targetY - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 1.5) {
      const desired = Math.atan2(dy, dx);
      const turnRate = constellationEvent.phase === 'gathering' ? 4.4 : 6.8;
      this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * turnRate));
    }

    const cursorBoost = constellationEvent.cursorBoost ?? 0;
    const maxMoveSpeed = constellationEvent.phase === 'gathering'
      ? Math.max(58, this.speed * 1.95)
      : constellationEvent.phase === 'climax'
      ? 110
      : 82 + cursorBoost * 28;
    const step = Math.min(dist, maxMoveSpeed * dt);

    if (dist > 0.5) {
      this.x = clamp(this.x + (dx / dist) * step, this.margin, w - this.margin);
      this.y = clamp(this.y + (dy / dist) * step, this.margin, h - this.margin);
    }

    const targetBoost = constellationEvent.phase === 'climax'
      ? 1.15 + cursorBoost * 0.45
      : constellationEvent.phase === 'orbiting'
      ? (slot.intensity ?? 0.6) * 0.65 + cursorBoost * 0.45
      : 0.25;
    this.constellationGlowBoost += (targetBoost - this.constellationGlowBoost) * Math.min(1, dt * 5.0);

    const pulseMult = constellationEvent.phase === 'climax'
      ? 3.1
      : 1.5 + (slot.intensity ?? 0.5) * 0.9 + cursorBoost * 0.9;
    this.pulsePhase += dt * this.pulseSpeed * pulseMult;
    this.wingPhase += dt * (constellationEvent.phase === 'climax' ? 78 : 62 + cursorBoost * 16);

    this.sparkTimer -= dt * (constellationEvent.phase === 'orbiting' ? 1.5 + cursorBoost : 1.0);
    if (this.sparkTimer <= 0) {
      this.spawnFlightSpark();
      this.sparkTimer = randomBetween(0.45, 0.95);
    }
    this.updateSparks(dt);
    return true;
  }

  updateStagHornBeacon(dt, w, h, stagBeetles, fireflies) {
    // 1. Если светлячок уже кружит у рогов — проверяем, не вышел ли жук из маскировки
    if (this.hornBeaconTarget) {
      const b = this.hornBeaconTarget;
      const stillHiding = Boolean(
        b &&
        !b.exitComplete &&
        !b.isExiting &&
        b.state === 'edge_hide'
      );

      if (!stillHiding) {
        // Жук вылезает или взлетает — мягко рассыпаемся вверх, освобождая место
        this.hornBeaconTarget = null;
        this.angle = normalizeAngle(-Math.PI * 0.5 + randomBetween(-0.85, 0.85));
        this.turnTimer = randomBetween(0.6, 1.2);
        return false;
      }

      const hornPos = typeof b.getHornWorldPos === 'function'
        ? b.getHornWorldPos()
        : { x: b.x, y: b.y - 36 };

      this.hornBeaconAngle += dt * 1.15 * this.hornBeaconDir;
      const safeW = Math.max(this.margin + 10, w - this.margin);
      const safeH = Math.max(this.margin + 10, h - 18);

      // Кружим мягкой дугой над торчащими рогами, не уходя под нижнюю грань
      const hoverX = clamp(
        hornPos.x + Math.cos(this.hornBeaconAngle) * this.hornBeaconRadius,
        this.margin,
        safeW
      );
      const hoverY = clamp(
        hornPos.y - 10 - Math.abs(Math.sin(this.hornBeaconAngle)) * (this.hornBeaconRadius * 0.65),
        this.margin,
        safeH
      );

      const dx = hoverX - this.x;
      const dy = hoverY - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 1.5) {
        const desired = Math.atan2(dy, dx);
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 3.8));
        const moveSpd = dist > 90 ? Math.max(52, this.speed * 1.45) : Math.max(24, this.speed * 0.78);
        const step = Math.min(dist, moveSpd * dt);
        this.x = clamp(this.x + (dx / dist) * step, this.margin, safeW);
        this.y = clamp(this.y + (dy / dist) * step, this.margin, safeH);
      }

      // Если маяк заряжен Провідником — кружащие Вогники плавно перенимают его цвет (не перебивая клик игрока)
      if (
        this.clickWaveTimer <= 0 &&
        b.hornOverrideSource === 'beacon' &&
        (b.hornOverrideTimer || 0) > 0 &&
        typeof b.hornOverrideHue === 'number'
      ) {
        this.hue = lerpHue(this.hue, b.hornOverrideHue, Math.min(1, dt * 1.65));
      }

      // Подстраиваем ритм мерцания под медленное дыхание рогов жука
      if (typeof b.hidePulsePhase === 'number') {
        const diffP = normalizeAngle(b.hidePulsePhase - this.pulsePhase);
        this.pulsePhase += diffP * Math.min(1, dt * 1.6);
      } else {
        this.pulsePhase += dt * this.pulseSpeed * 0.65;
      }
      this.wingPhase += dt * 44;

      this.sparkTimer -= dt * 0.75;
      if (this.sparkTimer <= 0) {
        this.spawnFlightSpark();
        this.sparkTimer = randomBetween(0.85, 1.45);
      }
      this.updateSparks(dt);
      return true;
    }

    // 2. Ищем жука-оленя в маскировке, к которому можно подлететь (до 3 светлячков на жука)
    if (!Array.isArray(stagBeetles) || stagBeetles.length === 0) return false;
    if (this.isTangled || this.isConsumed || this.isHidden || this.gratitudeTimer > 0) return false;

    const maxPerBeetle = 3;
    const attractRadius = 380;

    for (let i = 0; i < stagBeetles.length; i += 1) {
      const b = stagBeetles[i];
      if (!b || b.exitComplete || b.isExiting || b.state !== 'edge_hide' || (b.hideBlend ?? 0) < 0.35) {
        continue;
      }

      const hornPos = typeof b.getHornWorldPos === 'function'
        ? b.getHornWorldPos()
        : { x: b.x, y: b.y - 36 };
      const dxH = this.x - hornPos.x;
      const dyH = this.y - hornPos.y;
      const effectiveRadius = b.hornOverrideSource === 'beacon' && (b.hornOverrideTimer || 0) > 0
        ? 460
        : attractRadius;
      if (dxH * dxH + dyH * dyH > effectiveRadius * effectiveRadius) continue;

      let assignedCount = 0;
      if (Array.isArray(fireflies)) {
        for (let j = 0; j < fireflies.length; j += 1) {
          const other = fireflies[j];
          if (other && !other.isHidden && !other.isConsumed && other.hornBeaconTarget === b) {
            assignedCount += 1;
          }
        }
      }

      if (assignedCount < maxPerBeetle) {
        this.hornBeaconTarget = b;
        this.hornBeaconAngle = randomBetween(0, Math.PI * 2);
        this.hornBeaconDir = Math.random() < 0.5 ? 1 : -1;
        this.hornBeaconRadius = randomBetween(34, 62);
        this.socialState = 'drift';
        return true;
      }
    }

    return false;
  }

  updateMantisConduct(dt, w, h) {
    const mc = this.mantisConduct;
    if (!mc) return false;

    const safeW = Math.max(this.margin + 10, w - this.margin);
    const safeH = Math.max(this.margin + 10, h - this.margin);

    if (mc.phase === 'gather') {
      const mantis = mc.mantis;
      const stillConducting = Boolean(
        mantis &&
        !mantis.exitComplete &&
        !mantis.isExiting &&
        (mantis.state === 'conduct_gather' || mantis.state === 'conduct_dispatch')
      );
      if (!stillConducting) {
        this.mantisConduct = null;
        return false;
      }

      // Плавное кружение вокруг Регента по заданному радиусу
      mc.orbitAngle = normalizeAngle((mc.orbitAngle ?? 0) + dt * (mc.orbitSpeed ?? 1.45));
      const waveR = (mc.orbitRadius ?? 74) + Math.sin((mantis.conductWavePhase || 0) * 1.3 + (mc.slotIndex || 0) * 0.9) * 14;
      const gx = clamp(mantis.x + Math.cos(mc.orbitAngle) * waveR, this.margin, safeW);
      const gy = clamp(mantis.y + Math.sin(mc.orbitAngle) * waveR, this.margin, safeH);

      const dx = gx - this.x;
      const dy = gy - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.5) {
        const desired = Math.atan2(dy, dx);
        const turnRate = dist > 70 ? 5.2 : 6.4;
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * turnRate));
        const moveSpd = dist > 220 ? 132 : (dist > 80 ? Math.max(88, this.speed * 2.2) : Math.max(38, this.speed * 1.2));
        const step = Math.min(dist, moveSpd * dt);
        this.x = clamp(this.x + Math.cos(this.angle) * step, this.margin, safeW);
        this.y = clamp(this.y + Math.sin(this.angle) * step, this.margin, safeH);
      }

      this.pulsePhase += dt * this.pulseSpeed * 1.75;
      this.wingPhase += dt * 62;
      this.sparkTimer -= dt * 1.25;
      if (this.sparkTimer <= 0) {
        this.spawnFlightSpark();
        this.sparkTimer = randomBetween(0.45, 0.9);
      }
      this.updateSparks(dt);
      return true;
    }

    if (mc.phase === 'dispatch') {
      mc.dispatchTimer = (mc.dispatchTimer ?? 8.0) - dt;
      const em = mc.targetEchoMoth;
      if (em) {
        if (!em.isActive() || em.state === 'dark_flash' || em.state === 'in_hole') {
          this.mantisConduct = null;
          return false;
        }
        mc.goalX = em.x + (mc.offsetX || 0);
        mc.goalY = em.y + (mc.offsetY || 0);
      } else {
        const stick = mc.targetStick;
        if (stick && !stick.exitComplete && !stick.isExiting) {
          mc.goalX = stick.x + (mc.offsetX || 0);
          mc.goalY = stick.y + (mc.offsetY || 0);
        }
      }

      const gx = clamp(mc.goalX ?? this.x, this.margin, safeW);
      const gy = clamp(mc.goalY ?? this.y, this.margin, safeH);
      const dx = gx - this.x;
      const dy = gy - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 26 && mc.dispatchTimer > 0) {
        const desired = Math.atan2(dy, dx);
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 6.2));
        const moveSpd = em
          ? (dist > 160 ? 168 : (dist > 80 ? 132 : 92))
          : (dist > 160 ? 138 : (dist > 80 ? 108 : 68));
        const step = Math.min(dist, moveSpd * dt);
        this.x = clamp(this.x + Math.cos(this.angle) * step, this.margin, safeW);
        this.y = clamp(this.y + Math.sin(this.angle) * step, this.margin, safeH);

        this.pulsePhase += dt * this.pulseSpeed * 1.9;
        this.wingPhase += dt * 68;
        this.sparkTimer -= dt * 1.4;
        if (this.sparkTimer <= 0) {
          this.spawnFlightSpark();
          this.sparkTimer = randomBetween(0.4, 0.8);
        }
        this.updateSparks(dt);
        return true;
      }

      // Если долетел до Эхо-моли — запускаем её уход «Вспышкой тьмы»
      if (em && em.isActive() && em.state !== 'dark_flash' && typeof em.startDarkFlash === 'function') {
        em.startDarkFlash(w, h);
        this.blinkBurstTimer = Math.max(this.blinkBurstTimer, 0.85);
      }

      // Долетел до Кристалла / цели — отпускаем в свободный полёт рядом с ней
      this.mantisConduct = null;
      return false;
    }

    this.mantisConduct = null;
    return false;
  }

  update(dt, _cursorX, _cursorY, boundsWidth = 1280, boundsHeight = 720, context = {}) {
    if (this.exitComplete) return;
    if (this.pulsePhase > TWO_PI * 100) this.pulsePhase %= TWO_PI;
    if (this.wingPhase > TWO_PI * 100) this.wingPhase %= TWO_PI;
    if (this.hornBeaconAngle > TWO_PI * 100 || this.hornBeaconAngle < -TWO_PI * 100) this.hornBeaconAngle %= TWO_PI;
    if (this.gratitudeAngle > TWO_PI * 100 || this.gratitudeAngle < -TWO_PI * 100) this.gratitudeAngle %= TWO_PI;
    if (this.gratitudeFlashPhase > TWO_PI * 100) this.gratitudeFlashPhase %= TWO_PI;
    this.idleBlend = context.idleBlend || 0;
    const clHead = context.colorLock;
    const inLockSet = Boolean(
      clHead &&
      (clHead.phase === 'sweeping' || clHead.phase === 'locked') &&
      clHead.paintedSet &&
      clHead.paintedSet.has(this)
    );
    if (inLockSet) {
      if (this._clWaveDelay > 0) {
        this._clWaveDelay = Math.max(0, this._clWaveDelay - dt);
        if (this._clWaveDelay <= 0) {
          this._clWaveActive = true;
          this.clickWaveTimer = 0;
          this.clickWaveHue = null;
          this.clickWaveDelay = 0;
          this.clusterTalkTimer = 0;
          this.blinkBurstTimer = Math.max(this.blinkBurstTimer, 0.55);
        }
      }
      if (this._clWaveActive) {
        this._colorLockActive = true;
        this.hue = lerpHue(this.hue, clHead.hue, Math.min(1, dt * 8.5));
        this.groupHue = this.hue;
        this._clWhiteBlend = lerp(this._clWhiteBlend, clHead.isWhite ? 1 : 0, Math.min(1, dt * 6.5));
      } else {
        this._colorLockActive = false;
      }
    } else if (clHead && clHead.phase === 'releasing' && clHead.paintedSet && clHead.paintedSet.has(this)) {
      this._colorLockActive = false;
      this._clWhiteBlend = Math.min(this._clWhiteBlend, clamp(clHead.strength || 0, 0, 1));
    } else {
      this._colorLockActive = false;
      this._clWaveActive = false;
      this._clWaveDelay = 0;
      this._clWhiteBlend = lerp(this._clWhiteBlend, 0, Math.min(1, dt * 2.0));
    }

    const w = Math.max(200, boundsWidth || context.boundsWidth || 1280);
    const h = Math.max(200, boundsHeight || context.boundsHeight || 720);
    const safeW = Math.max(this.margin + 10, w - this.margin);

    // Плавный уход за верхнюю грань экрана
    if (this.isExiting) {
      const tx = this.exitTargetX ?? this.x;
      const ty = this.exitTargetY ?? -52;
      const desired = Math.atan2(ty - this.y, tx - this.x);
      this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 5.8));
      this.pulsePhase += dt * this.pulseSpeed * 1.3;
      this.wingPhase += dt * 66;

      const exitSpeed = Math.max(74, this.speed * 1.9);
      const wave = Math.sin(this.pulsePhase * 0.65) * 0.2;
      this.x = clamp(this.x + Math.cos(this.angle + wave) * exitSpeed * dt, this.margin * 0.5, w - this.margin * 0.5);
      this.y += Math.sin(this.angle + wave) * exitSpeed * dt;

      this.sparkTimer -= dt;
      if (this.sparkTimer <= 0) {
        this.spawnFlightSpark();
        this.sparkTimer = randomBetween(0.55, 1.0);
      }
      this.updateSparks(dt);

      if (this.y < -32) {
        this.isExiting = false;
        this.exitComplete = true;
      }
      return;
    }

    // Плавный вылет с верхней грани экрана
    if (this.isEntering) {
      const tx = this.enterTargetX ?? this.x;
      const ty = this.enterTargetY ?? 140;
      const dx = tx - this.x;
      const dy = ty - this.y;
      const dist = Math.hypot(dx, dy);
      const desired = Math.atan2(dy, dx);
      this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 4.8));
      this.pulsePhase += dt * this.pulseSpeed * 1.15;
      this.wingPhase += dt * 60;

      const enterSpeed = Math.max(62, this.speed * 1.55);
      const wave = Math.sin(this.pulsePhase * 0.65) * 0.22;
      this.x = clamp(this.x + Math.cos(this.angle + wave) * enterSpeed * dt, this.margin, safeW);
      this.y += Math.sin(this.angle + wave) * enterSpeed * dt;

      this.sparkTimer -= dt;
      if (this.sparkTimer <= 0) {
        this.spawnFlightSpark();
        this.sparkTimer = randomBetween(0.65, 1.1);
      }
      this.updateSparks(dt);

      if (this.y >= this.margin + 18 || dist <= 18) {
        this.isEntering = false;
      }
      return;
    }

    if (this.respawnTimer > 0) {
      this.respawnTimer = Math.max(0, this.respawnTimer - dt);
      if (this.respawnTimer <= 0) {
        const rw = this._pendingBoundsW || w;
        const rh = this._pendingBoundsH || h;
        this.enterFromEdge(rw, rh, context.gentleSpider || null);
      }
      return;
    }

    const gentleSpider = context.gentleSpider || null;
    const acidSpider = context.acidSpider || null;
    const fireflies = context.fireflies || null;

    if (this.isConsumed) {
      this.consumeFadeTimer = Math.max(0, this.consumeFadeTimer - dt);
      this.pulsePhase += dt * (this.pulseSpeed * 0.75);
      this.wingPhase += dt * 18;

      if (gentleSpider && !gentleSpider.exitComplete) {
        const mouthOffset = 9.5;
        const mouthX = gentleSpider.x + Math.cos(gentleSpider.heading) * mouthOffset;
        const mouthY = gentleSpider.y + Math.sin(gentleSpider.heading) * mouthOffset;
        this.x += (mouthX - this.x) * Math.min(1, dt * 11);
        this.y += (mouthY - this.y) * Math.min(1, dt * 11);
        this.angle = normalizeAngle(gentleSpider.heading + Math.PI);
      }

      this.updateSparks(dt);

      if (this.consumeFadeTimer <= 0) {
        this.finalizeConsumedHide();
      }
      return;
    }

    if (this.blinkBurstTimer > 0) {
      this.blinkBurstTimer = Math.max(0, this.blinkBurstTimer - dt);
    }
    if (this.startleCooldown > 0) {
      this.startleCooldown = Math.max(0, this.startleCooldown - dt);
    }
    if (this.socialCooldown > 0) {
      this.socialCooldown = Math.max(0, this.socialCooldown - dt);
    }
    if (this.tangleGraceTimer > 0) {
      this.tangleGraceTimer = Math.max(0, this.tangleGraceTimer - dt);
    }
    if (this.crystalAckCooldown > 0) {
      this.crystalAckCooldown = Math.max(0, this.crystalAckCooldown - dt);
    }
    if (this.crystalAckTimer > 0) {
      this.crystalAckTimer = Math.max(0, this.crystalAckTimer - dt);
    }

    this.tickClickWave(dt);

    if (this.isTangled) {
      if (!this.isTangledWebStillActive(gentleSpider, acidSpider, context.createdWebs || null)) {
        this.releaseFromWeb();
      } else {
        this.tangledAge += dt;
        this.pulsePhase += dt * (this.pulseSpeed * 2.1);
        this.wingPhase += dt * 76;
        if (this.tangleAnchorX === null || this.tangleAnchorY === null) {
          this.tangleAnchorX = this.x;
          this.tangleAnchorY = this.y;
        }
        this.x = clamp(this.tangleAnchorX + Math.sin(this.tangledAge * 18) * 1.6, this.margin, w - this.margin);
        this.y = clamp(this.tangleAnchorY + Math.cos(this.tangledAge * 21) * 1.6, this.margin, h - this.margin);
        this.angle = normalizeAngle(this.angle + Math.sin(this.tangledAge * 11) * 2.6 * dt);
        this.updateSparks(dt);
        return;
      }
    }
// Сценарий 1: Благодарный облёт вокруг Домовика
    if (this.gratitudeTimer > 0 && this.gratitudeTarget && !this.gratitudeTarget.exitComplete) {
      this.gratitudeTimer = Math.max(0, this.gratitudeTimer - dt);
      this.gratitudeFlashPhase += dt * 11.5;
      this.gratitudeAngle += dt * 3.1 * this.gratitudeDir;
      this.pulsePhase += dt * this.pulseSpeed * 2.0;
      this.wingPhase += dt * 68;

      const sp = this.gratitudeTarget;
      const m = this.margin || 34;
      const targetX = clamp(sp.x + Math.cos(this.gratitudeAngle) * this.gratitudeRadius, m, w - m);
      const targetY = clamp(sp.y + Math.sin(this.gratitudeAngle) * (this.gratitudeRadius * 0.85), m, h - m);

      const dx = targetX - this.x;
      const dy = targetY - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.5) {
        const desired = Math.atan2(dy, dx);
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 6.5));
        const step = Math.min(dist, Math.max(85, this.speed * 2.3) * dt);
        this.x = clamp(this.x + (dx / dist) * step, m, w - m);
        this.y = clamp(this.y + (dy / dist) * step, m, h - m);
      }

      if (this.gratitudeTimer <= 0) {
        this.gratitudeTarget = null;
      }
      this.updateSparks(dt);
      return;
    } else if (this.gratitudeTimer > 0) {
      this.gratitudeTimer = 0;
      this.gratitudeTarget = null;
    }

    // Мирная/хаотичная/геометрическая сцена: единый слот activeSceneSlot (приоритет выше хороводов и маяков)
    const cozy = context.cozyScene;
    if (cozy) {
      let cSlot = null;
      if (cozy.fireflyCount > 0 && Array.isArray(cozy.fireflySlots)) {
        for (let i = 0; i < cozy.fireflyCount; i += 1) {
          if (cozy.fireflySlots[i] && cozy.fireflySlots[i].firefly === this) {
            cSlot = cozy.fireflySlots[i];
            break;
          }
        }
      }
      if (!cSlot && cozy.formationCount > 0 && Array.isArray(cozy.formationSlots)) {
        for (let i = 0; i < cozy.formationCount; i += 1) {
          const fs = cozy.formationSlots[i];
          if (fs && fs.role === 'firefly' && fs.ref === this) {
            cSlot = fs;
            break;
          }
        }
      }
      if (cSlot) {
        const dx = cSlot.targetX - this.x;
        const dy = cSlot.targetY - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1.5) {
          const desired = Math.atan2(dy, dx);
          const turnRate = lerp(4.2, 6.2, clamp(1 - dist / 140, 0, 1));
          this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * turnRate));
          const maxMoveSpeed = dist > 110
            ? Math.min(92, Math.max(66, this.speed * 1.65))
            : lerp(26, 68, clamp(dist / 110, 0, 1));
          const step = Math.min(dist, maxMoveSpeed * dt);
          this.x = clamp(this.x + (dx / dist) * step, this.margin, w - this.margin);
          this.y = clamp(this.y + (dy / dist) * step, this.margin, h - this.margin);
        }
        if (cozy.type === 'dream_coil') {
          const targetP = cozy.elapsed * 2.2 - cSlot.pulseOrder * 1.1;
          this.pulsePhase += normalizeAngle(targetP - this.pulsePhase) * Math.min(1, dt * 4.5);
        } else if (cozy.type === 'sync_duet') {
          const targetP = cozy.elapsed * 3.1;
          this.pulsePhase += normalizeAngle(targetP - this.pulsePhase) * Math.min(1, dt * 5.0);
        } else {
          this.pulsePhase += dt * this.pulseSpeed * 1.45;
        }
        this.wingPhase += dt * 56;
        this.sparkTimer -= dt * 1.15;
        if (this.sparkTimer <= 0) {
          this.spawnFlightSpark();
          this.sparkTimer = randomBetween(0.55, 1.05);
        }
        this.updateSparks(dt);
        return;
      }
    }

    // Магия ведения / эскорт спасения Німфи (шлейф за стрекозой)
    if (this.dragonflyLead && this.dragonflyLead.leader && this.dragonflyLead.slot) {
      const dl = this.dragonflyLead;
      const leaderActive =
        !dl.leader.exitComplete &&
        !dl.leader.isExiting &&
        (dl.leader.state === 'lead_flock' ||
          ((dl.leader.state === 'rescue_firefly' || dl.leader.state === 'rescue_moth') && dl.leader.rescuePhase === 'escort'));
      if (!leaderActive) {
        this.dragonflyLead = null;
      } else {
        const dx = dl.slot.targetX - this.x;
        const dy = dl.slot.targetY - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 2) {
          const desired = Math.atan2(dy, dx);
          this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 5.6));
          const maxSpd = lerp(34, 86, clamp(dist / 120, 0, 1));
          const step = Math.min(dist, maxSpd * dt);
          this.x = clamp(this.x + (dx / dist) * step, this.margin, w - this.margin);
          this.y = clamp(this.y + (dy / dist) * step, this.margin, h - this.margin);
        }
        this.pulsePhase += dt * this.pulseSpeed * 1.5;
        this.wingPhase += dt * 54;
        this.updateSparks(dt);
        return;
      }
    }

    // Сценарий 2: Плавный подлёт и хоровод светлячков вокруг моли
    const mEv = context.mothLightEvent;
    if (mEv && mEv.phase === 'orbiting' && Array.isArray(mEv.participants)) {
      let mPart = null;
      for (let i = 0; i < mEv.participants.length; i += 1) {
        if (mEv.participants[i] && mEv.participants[i].firefly === this) {
          mPart = mEv.participants[i];
          break;
        }
      }
      if (mPart) {
        const dx = mPart.targetX - this.x;
        const dy = mPart.targetY - this.y;
        const dist = Math.hypot(dx, dy);

        if (dist > 1.5) {
          const desired = Math.atan2(dy, dx);
          const turnRate = dist > 60 ? 4.8 : 7.0;
          this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * turnRate));
          const maxMoveSpeed = dist > 60 ? Math.max(76, this.speed * 2.1) : 105;
          const step = Math.min(dist, maxMoveSpeed * dt);
          this.x = clamp(this.x + (dx / dist) * step, this.margin, w - this.margin);
          this.y = clamp(this.y + (dy / dist) * step, this.margin, h - this.margin);
        }

        this.pulsePhase += dt * this.pulseSpeed * 1.9;
        this.wingPhase += dt * 66;
        this.sparkTimer -= dt * 1.4;
        if (this.sparkTimer <= 0) {
          this.spawnFlightSpark();
          this.sparkTimer = randomBetween(0.45, 0.9);
        }
        this.updateSparks(dt);
        return;
      }
    }

    if (this.updateConstellationBehavior(dt, w, h, context.constellationEvent)) {
      return;
    }

    if (this.updateMantisConduct(dt, w, h)) {
      return;
    }

    if (this.updateStagHornBeacon(dt, w, h, context.stagBeetles, fireflies)) {
      return;
    }

    this.updateEcosystemCuriosity(dt, fireflies, gentleSpider, w, h, context);
    this.updateClusterCommunication(dt, fireflies);

    let targetNearBlend = 0;
    let moveSpeed = this.speed;
    const spiderActiveForSocial = Boolean(
      gentleSpider &&
      !gentleSpider.exitComplete &&
      gentleSpider.state !== 'exiting' &&
      gentleSpider.state !== 'brush_cleanup'
    );

    if (spiderActiveForSocial) {
      const distToSpider = Math.hypot(gentleSpider.x - this.x, gentleSpider.y - this.y);

      if (gentleSpider.predatorMode) {
        this.socialState = 'drift';
        this.groupHue = null;
        this.eventInspectTimer = 0;
        this.eventInspectTarget = null;
        const fearRadius = 155;
        if (distToSpider < fearRadius) {
          const awayAngle = Math.atan2(this.y - gentleSpider.y, this.x - gentleSpider.x);
          const diff = normalizeAngle(awayAngle - this.angle);
          this.angle = normalizeAngle(this.angle + diff * Math.min(1, dt * 7.5));
          moveSpeed = this.speed * 2.15;
          this.blinkBurstTimer = Math.max(this.blinkBurstTimer, 0.25);
        }
      } else if (gentleSpider.state === 'scared') {
        this.socialState = 'drift';
        this.groupHue = null;
        this.socialCooldown = Math.max(this.socialCooldown, 3.0);
        if (distToSpider < 120 && this.startleCooldown <= 0) {
          const awayAngle = Math.atan2(this.y - gentleSpider.y, this.x - gentleSpider.x);
          const diff = normalizeAngle(awayAngle - this.angle);
          this.angle = normalizeAngle(this.angle + diff * Math.min(1, dt * 5.0));
          this.blinkBurstTimer = Math.max(this.blinkBurstTimer, 0.25);
          this.startleCooldown = 0.8;
          moveSpeed = this.speed * 1.25;
        }
      } else if (distToSpider < 95) {
        targetNearBlend = clamp((1 - distToSpider / 95) * 0.9, 0.25, 0.9);
      }
    } else if (this.socialState !== 'drift') {
      this.socialState = 'drift';
      this.groupHue = null;
      this.socialTarget = null;
    }
    this.nearSpiderBlend += (targetNearBlend - this.nearSpiderBlend) * Math.min(1, dt * 6);

    const pulseRate = this.blinkBurstTimer > 0
      ? this.pulseSpeed * 2.4
      : this.eventInspectTimer > 0
      ? this.pulseSpeed * 1.85
      : this.clusterTalkTimer > 0
      ? this.pulseSpeed * 2.35
      : this.socialState === 'flock_blink'
      ? this.pulseSpeed * 2.1
      : this.nearSpiderBlend > 0.1
      ? this.pulseSpeed * (1.25 + 0.45 * this.nearSpiderBlend)
      : this.pulseSpeed;

    this.pulsePhase += dt * pulseRate;
    this.wingPhase += dt * (this.socialState === 'lantern_web' ? 38 : 58);

    const postClearCalmTimer = context.postClearCalmTimer || 0;
    this.socialTimer -= dt;
    if (this.socialTimer <= 0) {
      this.pickSocialRole(spiderActiveForSocial ? gentleSpider : null, fireflies, w, h, postClearCalmTimer);
    }

    if (this.socialState === 'flock_blink' && this.countActiveFireflies(fireflies) <= GROUP_MIN_FIREFLIES) {
      this.socialState = 'drift';
      this.groupHue = null;
      this.socialCooldown = randomBetween(2.0, 3.5);
    }

    if (this.eventInspectTimer > 0 && this.eventInspectTarget) {
      const swayPhase = this.pulsePhase * 0.65 + (this.eventInspectTarget.phaseOffset ?? 0);
      const goalX = this.eventInspectTarget.x + Math.cos(swayPhase) * 14;
      const goalY = this.eventInspectTarget.y + Math.sin(swayPhase) * 14;
      const desired = Math.atan2(goalY - this.y, goalX - this.x);
      this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 2.8));
      moveSpeed = this.speed * 0.65;
    } else if (spiderActiveForSocial && !gentleSpider.predatorMode && gentleSpider.state !== 'scared') {
      if (this.socialState === 'flock_blink' && this.socialTarget) {
        if (this.groupHue !== null && this.clickWaveTimer <= 0 && !this._colorLockActive) {
          this.hue = this.groupHue;
        }
        const orbitX = this.socialTarget.x + Math.cos(this.pulsePhase * 0.7 + this.groupPhaseOffset) * 20;
        const orbitY = this.socialTarget.y + Math.sin(this.pulsePhase * 0.7 + this.groupPhaseOffset) * 20;
        const desired = Math.atan2(orbitY - this.y, orbitX - this.x);
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 3.4));
        moveSpeed = this.speed * 0.58;
      } else if (this.socialState === 'lantern_web' && gentleSpider.customWeb && gentleSpider.customWeb.active) {
        const hoverX = gentleSpider.customWeb.centerX + Math.cos(this.pulsePhase * 0.45 + this.hue) * 32;
        const hoverY = gentleSpider.customWeb.centerY + Math.sin(this.pulsePhase * 0.45 + this.hue) * 26;
        const desired = Math.atan2(hoverY - this.y, hoverX - this.x);
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 3.0));
        moveSpeed = this.speed * 0.52;
      } else if (this.socialState === 'blink_chat') {
        const chatAngle = this.pulsePhase * 0.5 + (this.hue * Math.PI) / 180;
        const goalX = gentleSpider.x + Math.cos(chatAngle) * 54;
        const goalY = gentleSpider.y + Math.sin(chatAngle) * 54;
        const desired = Math.atan2(goalY - this.y, goalX - this.x);
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 3.0));
        moveSpeed = this.speed * 0.72;
      } else {
        this.turnTimer -= dt;
        if (this.turnTimer <= 0) {
          this.angle = normalizeAngle(this.angle + randomBetween(-1.05, 1.05));
          this.turnTimer = postClearCalmTimer > 0 ? randomBetween(0.75, 1.75) : randomBetween(0.4, 1.2);
        }
      }
    } else if (!spiderActiveForSocial || !gentleSpider.predatorMode || Math.hypot(gentleSpider.x - this.x, gentleSpider.y - this.y) >= 155) {
      this.turnTimer -= dt;
      if (this.turnTimer <= 0) {
        this.angle = normalizeAngle(this.angle + randomBetween(-1.05, 1.05));
        this.turnTimer = postClearCalmTimer > 0 ? randomBetween(0.75, 1.75) : randomBetween(0.4, 1.2);
      }
    }

    // Редкий отклик на замаскированный Кристал: короткая вспышка и мягкий пролёт по касательной без залипания
    if (this.crystalAckTimer > 0) {
      moveSpeed = Math.min(moveSpeed, this.speed * 0.72);
    } else if (
      this.crystalAckCooldown <= 0 &&
      this.socialState === 'drift' &&
      this.eventInspectTimer <= 0 &&
      Array.isArray(context.stickInsects) &&
      context.stickInsects.length > 0
    ) {
      this.crystalAckCheckTimer -= dt;
      if (this.crystalAckCheckTimer <= 0) {
        this.crystalAckCheckTimer = randomBetween(0.4, 0.65);
        for (let i = 0; i < context.stickInsects.length; i += 1) {
          const st = context.stickInsects[i];
          if (!st || st.exitComplete || st.isEntering || st.isExiting || st.state !== 'deep_hide' || st.deepHideAligning) continue;
          const clPos = typeof st.getCrystalClusterWorldCenter === 'function'
            ? st.getCrystalClusterWorldCenter()
            : { x: st.x, y: st.y };
          const dx = this.x - clPos.x;
          const dy = this.y - clPos.y;
          if (dx * dx + dy * dy < 95 * 95) {
            if (Math.random() < 0.35) {
              this.crystalAckTimer = randomBetween(0.9, 1.3);
              this.crystalAckCooldown = randomBetween(28, 48);
              this.blinkBurstTimer = Math.max(this.blinkBurstTimer, 0.75);
              const tangSign = (Math.cos(this.angle) * (-dy) + Math.sin(this.angle) * dx) >= 0 ? 1 : -1;
              const tangAng = Math.atan2(dx * tangSign, -dy * tangSign);
              this.angle = normalizeAngle(this.angle + normalizeAngle(tangAng - this.angle) * 0.35);
            } else {
              this.crystalAckCooldown = randomBetween(6, 10);
            }
            break;
          }
        }
      }
    }

    const wave = Math.sin(this.pulsePhase * 0.65) * 0.28;
    this.x += Math.cos(this.angle + wave) * moveSpeed * dt;
    this.y += Math.sin(this.angle + wave) * moveSpeed * dt;

    this.keepOutsideCornerWeb(gentleSpider, w, h);

    if (this.x < this.margin) {
      this.x = this.margin;
      this.angle = Math.atan2(Math.sin(this.angle), Math.abs(Math.cos(this.angle)));
    } else if (this.x > w - this.margin) {
      this.x = w - this.margin;
      this.angle = Math.atan2(Math.sin(this.angle), -Math.abs(Math.cos(this.angle)));
    }

    if (this.y < this.margin) {
      this.y = this.margin;
      this.angle = Math.atan2(Math.abs(Math.sin(this.angle)), Math.cos(this.angle));
    } else if (this.y > h - this.margin) {
      this.y = h - this.margin;
      this.angle = Math.atan2(-Math.abs(Math.sin(this.angle)), Math.cos(this.angle));
    }

    this.keepOutsideCornerWeb(gentleSpider, w, h);
    this.checkWebEntanglement(gentleSpider, acidSpider, context.createdWebs || null, dt);
    if (this._colorLockActive && context.colorLock) {
      this.hue = lerpHue(this.hue, context.colorLock.hue, Math.min(1, dt * 8.5));
      this.groupHue = this.hue;
    }

    this.sparkTimer -= dt;
    if (this.sparkTimer <= 0) {
      this.spawnFlightSpark();
      this.sparkTimer = randomBetween(0.65, 1.15);
    }

    this.updateSparks(dt);
  }

  draw(ctx, _options = {}) {
    if (this.isHidden || this.exitComplete) return;

    const fadeRatio = this.isConsumed
      ? clamp(this.consumeFadeTimer / Math.max(0.01, this.consumeFadeDuration), 0, 1)
      : 1;
    const smoothFade = fadeRatio * fadeRatio * (3 - 2 * fadeRatio);

    const effectivePulsePhase = this.clusterTalkTimer > 0
      ? this.clusterTalkPhase
      : this.socialState === 'flock_blink'
      ? this.pulsePhase + this.groupPhaseOffset
      : this.pulsePhase;
    const rawPulse = 0.5 + 0.5 * Math.sin(effectivePulsePhase);
    const blinkSharp = this.clusterTalkTimer > 0 || this.socialState === 'flock_blink'
      ? Math.pow(rawPulse, 0.55)
      : rawPulse;
    const eventSoftBoost = this.eventInspectTimer > 0 ? 0.22 * (0.5 + 0.5 * Math.sin(this.pulsePhase * 1.4)) : 0;
    const cBoost = this.constellationGlowBoost || 0;
    const pulseAmp = 1 + this.nearSpiderBlend * 0.45 + (this.clusterTalkTimer > 0 ? 0.35 : 0) + (this.isTangled ? 0.15 : 0) + eventSoftBoost + cBoost * 0.45;
    const pulse = clamp((blinkSharp - 0.5) * pulseAmp + 0.5 + cBoost * 0.18, 0, 1) * smoothFade;
    const glowScale = (0.72 + (0.42 + 0.18 * this.nearSpiderBlend + cBoost * 0.32) * pulse) * (0.35 + 0.65 * smoothFade);

    ctx.save();

    for (let i = 0; i < this.sparks.length; i += 1) {
      const sp = this.sparks[i];
      if (!sp.active) continue;
      const alpha = clamp(sp.life, 0, 1) * smoothFade;
      if (alpha <= 0.01) continue;
      ctx.fillStyle = hslToString(sp.hue, 96, 74, alpha * 0.65);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * (0.45 + 0.55 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }

    const wb = clamp(this._clWhiteBlend || 0, 0, 1);
    const glowSprite = getFireflyGlowSprite(wb > 0.5 ? 'white' : this.hue);

    if (this.isTangled && smoothFade > 0.01) {
      const spotX = this.tangleAnchorX ?? this.x;
      const spotY = this.tangleAnchorY ?? this.y;
      const webLocalRadius = 22 + 5 * pulse;
      if (glowSprite) {
        ctx.globalAlpha = clamp((0.24 + 0.14 * pulse) * smoothFade, 0, 0.5);
        ctx.drawImage(glowSprite, spotX - webLocalRadius, spotY - webLocalRadius, webLocalRadius * 2, webLocalRadius * 2);
        ctx.globalAlpha = 1;
      }
    }

    if (smoothFade <= 0.01) {
      ctx.restore();
      return;
    }

    const glowRadius = this.radius * 6.4 * glowScale;
    const coreAlpha = clamp((0.24 + (0.28 + 0.12 * this.nearSpiderBlend + cBoost * 0.16) * pulse) * smoothFade, 0, 0.95);
    if (glowSprite && coreAlpha > 0.01) {
      ctx.globalAlpha = coreAlpha;
      ctx.drawImage(glowSprite, this.x - glowRadius, this.y - glowRadius, glowRadius * 2, glowRadius * 2);
      ctx.globalAlpha = 1;
    }
    // Сценарий 1: Зелёно-белое благодарное мигание (подавляем при цветовом замке)
    if (this.gratitudeTimer > 0 && smoothFade > 0.01 && !this._colorLockActive) {
      const flash = 0.5 + 0.5 * Math.sin(this.gratitudeFlashPhase);
      const r = (this.radius || 3) * (6.2 + flash * 2.2);
      const gratSprite = getFireflyGlowSprite(135);
      if (gratSprite) {
        ctx.globalAlpha = clamp((0.55 + flash * 0.4) * smoothFade, 0, 0.95);
        ctx.drawImage(gratSprite, this.x - r, this.y - r, r * 2, r * 2);
        ctx.globalAlpha = 1;
      }
    }
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle - Math.PI * 0.5);
    ctx.scale(0.55 + 0.45 * smoothFade, 0.55 + 0.45 * smoothFade);

    const flutter = Math.sin(this.wingPhase);
    const wingSpread = 0.35 + 0.65 * Math.abs(flutter);
    const wingTilt = 0.28 + flutter * 0.22;
    const wingAlpha = (0.34 + 0.26 * Math.abs(flutter)) * smoothFade;

    ctx.fillStyle = hslToString(this.hue, lerp(85, 10, wb), lerp(88, 97, wb), wingAlpha);
    ctx.strokeStyle = hslToString(222, 100, 98, wingAlpha * 0.85);
    ctx.lineWidth = 0.6;

    ctx.beginPath();
    ctx.ellipse(
      -this.radius * (0.55 + 0.62 * wingSpread),
      this.radius * (0.08 + 0.12 * flutter),
      this.radius * (0.85 + 0.25 * wingSpread),
      this.radius * 0.34,
      wingTilt,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(
      this.radius * (0.55 + 0.62 * wingSpread),
      this.radius * (0.08 - 0.12 * flutter),
      this.radius * (0.85 + 0.25 * wingSpread),
      this.radius * 0.34,
      -wingTilt,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = smoothFade >= 0.995 ? FIREFLY_BODY_SOLID : hslToString(240, 11, 11, 0.92 * smoothFade);
    ctx.beginPath();
    ctx.ellipse(0, this.radius * 0.15, this.radius * 0.46, this.radius * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = smoothFade >= 0.995 ? FIREFLY_ANTENNA_SOLID : hslToString(228, 38, 87, 0.65 * smoothFade);
    ctx.lineWidth = 0.75;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-this.radius * 0.18, this.radius * 0.75);
    ctx.quadraticCurveTo(-this.radius * 0.55, this.radius * 1.25, -this.radius * 0.72, this.radius * 1.15);
    ctx.moveTo(this.radius * 0.18, this.radius * 0.75);
    ctx.quadraticCurveTo(this.radius * 0.55, this.radius * 1.25, this.radius * 0.72, this.radius * 1.15);
    ctx.stroke();

    const lanternR = this.radius * (0.56 + (0.22 + 0.08 * this.nearSpiderBlend + cBoost * 0.12) * pulse) * (0.35 + 0.65 * smoothFade);
    ctx.fillStyle = hslToString(this.hue, 100, 74 + 12 * pulse, (0.76 + 0.24 * pulse) * smoothFade);
    ctx.beginPath();
    ctx.ellipse(0, -this.radius * 0.68, lanternR * 0.85, lanternR * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

module.exports = Firefly;