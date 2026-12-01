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

const MAX_SOCIAL_FIREFLIES = 2;
const RESPAWN_DURATION_SEC = 60;
const CONSUME_FADE_DURATION_SEC = 1.15;

class Firefly {
  constructor(boundsWidth = 1280, boundsHeight = 720, options = {}) {
    this.id = 'firefly';
    this.margin = 55;
    this.hitRadius = 22;
    this.hueStep = options.hueStep ?? 45;
    this.respawnTimer = 0;
    this.reset(boundsWidth, boundsHeight, true, options.hue);
  }

  reset(boundsWidth, boundsHeight, randomPos = true, initialHue = null) {
    const w = Math.max(200, boundsWidth);
    const h = Math.max(200, boundsHeight);

    this.x = randomPos ? randomBetween(this.margin, w - this.margin) : w * 0.5;
    this.y = randomPos ? randomBetween(this.margin, h - this.margin) : h * 0.5;

    this.radius = randomBetween(3.0, 4.1);
    this.angle = randomBetween(0, Math.PI * 2);
    this.speed = randomBetween(24, 46);
    this.turnTimer = randomBetween(0.4, 1.25);

    this.pulsePhase = randomBetween(0, Math.PI * 2);
    this.pulseSpeed = randomBetween(2.3, 3.8);
    this.wingPhase = randomBetween(0, Math.PI * 2);
    this.hue = initialHue !== null ? initialHue % 360 : Math.floor(randomBetween(0, 360));

    this.socialState = 'drift'; // 'drift' | 'lantern_web' | 'blink_chat'
    this.socialTimer = randomBetween(3.5, 6.5);
    this.socialCooldown = randomBetween(2.0, 4.5);
    this.socialTarget = null;
    this.blinkBurstTimer = 0;
    this.nearSpiderBlend = 0;
    this.startleCooldown = 0;

    this.isTangled = false;
    this.tangledAge = 0;
    this.tangleGraceTimer = 0;

    this.isConsumed = false;
    this.consumeFadeTimer = 0;
    this.consumeFadeDuration = CONSUME_FADE_DURATION_SEC;
    this.respawnTimer = 0;

    this.sparks = [];
    this.sparkTimer = randomBetween(0.22, 0.42);
  }

  get isHidden() {
    return this.respawnTimer > 0;
  }

  resize(width, height) {
    this.x = clamp(this.x, this.margin, Math.max(this.margin + 10, width - this.margin));
    this.y = clamp(this.y, this.margin, Math.max(this.margin + 10, height - this.margin));
  }

  isPointNear(px, py) {
    if (this.isHidden || this.isConsumed) return false;
    return Math.hypot(px - this.x, py - this.y) <= this.hitRadius;
  }

  cycleColor() {
    if (this.isHidden || this.isConsumed) return;
    this.hue = (this.hue + this.hueStep) % 360;
    this.blinkBurstTimer = 0.65;
    this.angle = normalizeAngle(this.angle + randomBetween(-0.8, 0.8));

    for (let i = 0; i < 3; i += 1) {
      const a = randomBetween(0, Math.PI * 2);
      const spd = randomBetween(14, 28);
      this.sparks.push({
        x: this.x,
        y: this.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        swirlDir: Math.random() < 0.5 ? -1 : 1,
        swirlSpeed: randomBetween(3.2, 5.4),
        r: randomBetween(1.0, 1.6),
        life: 1,
        decay: randomBetween(1.4, 2.2),
        hue: this.hue
      });
    }
  }

  toggleClicked() {
    this.cycleColor();
  }

  entangleInWeb(webX, webY) {
    if (this.isHidden || this.isConsumed || this.isTangled || this.tangleGraceTimer > 0) return;
    this.isTangled = true;
    this.tangledAge = 0;
    this.socialState = 'drift';
    this.x = webX + randomBetween(-14, 14);
    this.y = webY + randomBetween(-14, 14);
    this.blinkBurstTimer = 0.45;
  }

  releaseFromWeb() {
    this.isTangled = false;
    this.tangledAge = 0;
    this.tangleGraceTimer = 4.5;
    this.socialState = 'drift';
    this.socialCooldown = 3.5;
    this.angle = normalizeAngle(this.angle + Math.PI * 0.65 + randomBetween(-0.4, 0.4));
    this.blinkBurstTimer = 0.85;

    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI * 2 * i) / 6;
      const spd = randomBetween(18, 34);
      this.sparks.push({
        x: this.x,
        y: this.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        swirlDir: i % 2 === 0 ? 1 : -1,
        swirlSpeed: 4.0,
        r: randomBetween(1.1, 1.7),
        life: 1,
        decay: 1.5,
        hue: this.hue
      });
    }
  }

  // Плавное угасание при «выпивании» светлячка пауком перед уходом на 60 секунд
  beginConsumeFade(boundsWidth, boundsHeight) {
    if (this.isHidden || this.isConsumed) return;
    this.isTangled = false;
    this.tangledAge = 0;
    this.socialState = 'drift';
    this.isConsumed = true;
    this.consumeFadeTimer = this.consumeFadeDuration;
    this._pendingBoundsW = boundsWidth;
    this._pendingBoundsH = boundsHeight;
  }

  finalizeConsumedHide() {
    this.isConsumed = false;
    this.consumeFadeTimer = 0;
    this.sparks = [];
    this.respawnTimer = RESPAWN_DURATION_SEC;
    this.x = -9999;
    this.y = -9999;
  }

  checkWebEntanglement(gentleSpider) {
    if (this.isHidden || this.isConsumed || this.isTangled || this.tangleGraceTimer > 0) return;
    const cw = gentleSpider?.customWeb;
    if (!cw || !cw.active || cw.progress < 0.35) return;

    const webRadius = 64 * (cw.scale ?? 1);
    const dist = Math.hypot(this.x - cw.centerX, this.y - cw.centerY);
    if (dist <= webRadius) {
      const chancePerSec = gentleSpider.predatorMode ? 0.65 : 0.42;
      if (Math.random() < chancePerSec * 0.05) {
        this.entangleInWeb(cw.centerX, cw.centerY);
      }
    }
  }

  spawnTrailSpark() {
    const backAngle = this.angle + Math.PI + randomBetween(-0.7, 0.7);
    const driftSpeed = randomBetween(8, 18);
    this.sparks.push({
      x: this.x - Math.cos(this.angle) * (this.radius * 1.4),
      y: this.y - Math.sin(this.angle) * (this.radius * 1.4),
      vx: Math.cos(backAngle) * driftSpeed,
      vy: Math.sin(backAngle) * driftSpeed,
      swirlDir: Math.random() < 0.5 ? -1 : 1,
      swirlSpeed: randomBetween(2.8, 4.8),
      r: randomBetween(0.95, 1.55),
      life: 1,
      decay: randomBetween(1.2, 1.9),
      hue: this.hue
    });
  }

  updateSparks(dt) {
    for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
      const sp = this.sparks[i];
      const rotStep = sp.swirlDir * sp.swirlSpeed * dt;
      const cosR = Math.cos(rotStep);
      const sinR = Math.sin(rotStep);
      const nvx = sp.vx * cosR - sp.vy * sinR;
      const nvy = sp.vx * sinR + sp.vy * cosR;
      sp.vx = nvx * Math.pow(0.55, dt);
      sp.vy = nvy * Math.pow(0.55, dt);

      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.life -= sp.decay * dt;

      if (sp.life <= 0) {
        this.sparks.splice(i, 1);
      }
    }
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

  pickSocialRole(gentleSpider, fireflies) {
    this.socialState = 'drift';
    this.socialTimer = randomBetween(3.5, 6.5);
    this.socialTarget = null;

    if (!gentleSpider || gentleSpider.state === 'scared' || this.socialCooldown > 0) {
      return;
    }

    if (gentleSpider.predatorMode) {
      this.socialCooldown = randomBetween(2.0, 4.0);
      return;
    }

    if (this.countActiveSocialFireflies(fireflies) >= MAX_SOCIAL_FIREFLIES) {
      this.socialCooldown = randomBetween(2.5, 4.5);
      return;
    }

    if (Math.random() < 0.62) {
      this.socialCooldown = randomBetween(2.0, 4.0);
      return;
    }

    const safeCornerR = gentleSpider.cornerWeb ? gentleSpider.cornerWeb.reach + 32 : 245;

    if (gentleSpider.customWeb && gentleSpider.customWeb.active && Math.random() < 0.45) {
      const a = randomBetween(0, Math.PI * 2);
      const dist = randomBetween(24, 54);
      const tx = gentleSpider.customWeb.centerX + Math.cos(a) * dist;
      const ty = gentleSpider.customWeb.centerY + Math.sin(a) * dist;
      if (Math.hypot(tx - (gentleSpider.cornerWeb?.x ?? 0), ty - (gentleSpider.cornerWeb?.y ?? 0)) >= safeCornerR) {
        this.socialState = 'lantern_web';
        this.socialTimer = randomBetween(2.8, 4.6);
        this.socialTarget = { x: tx, y: ty };
        return;
      }
    }

    const a = randomBetween(0, Math.PI * 2);
    const dist = randomBetween(42, 78);
    const tx = gentleSpider.x + Math.cos(a) * dist;
    const ty = gentleSpider.y + Math.sin(a) * dist;
    if (Math.hypot(tx - (gentleSpider.cornerWeb?.x ?? 0), ty - (gentleSpider.cornerWeb?.y ?? 0)) >= safeCornerR) {
      this.socialState = 'blink_chat';
      this.socialTimer = randomBetween(2.4, 4.0);
      this.socialTarget = { x: tx, y: ty };
    }
  }

  keepOutsideCornerWeb(gentleSpider) {
    if (!gentleSpider || !gentleSpider.cornerWeb) return;
    const cw = gentleSpider.cornerWeb;
    const ox = cw.x ?? 0;
    const oy = cw.y ?? 0;
    const safeRadius = (cw.reach ?? 215) + 28;
    const dx = this.x - ox;
    const dy = this.y - oy;
    const dist = Math.hypot(dx, dy);

    if (dist < safeRadius) {
      const nx = dist > 0.001 ? dx / dist : Math.cos(Math.PI * 0.25);
      const ny = dist > 0.001 ? dy / dist : Math.sin(Math.PI * 0.25);
      this.x = ox + nx * safeRadius;
      this.y = oy + ny * safeRadius;
      const pushAngle = Math.atan2(ny, nx);
      this.angle = normalizeAngle(pushAngle + randomBetween(-0.35, 0.35));
      if (this.socialState !== 'drift') {
        this.socialState = 'drift';
        this.socialCooldown = randomBetween(3.0, 5.5);
      }
    }
  }

  update(dt, _cursorX, _cursorY, boundsWidth, boundsHeight, context = {}) {
    if (this.respawnTimer > 0) {
      this.respawnTimer = Math.max(0, this.respawnTimer - dt);
      if (this.respawnTimer <= 0) {
        const w = this._pendingBoundsW || boundsWidth;
        const h = this._pendingBoundsH || boundsHeight;
        this.reset(w, h, true, this.hue);
        this.keepOutsideCornerWeb(context.gentleSpider || null);
      }
      return;
    }

    const gentleSpider = context.gentleSpider || null;
    const fireflies = context.fireflies || null;

    if (this.isConsumed) {
      this.consumeFadeTimer = Math.max(0, this.consumeFadeTimer - dt);
      this.pulsePhase += dt * (this.pulseSpeed * 0.75);
      this.wingPhase += dt * 18;

      if (gentleSpider) {
        const mouthOffset = 9.5;
        const mouthX = gentleSpider.x + Math.cos(gentleSpider.heading) * mouthOffset;
        const mouthY = gentleSpider.y + Math.sin(gentleSpider.heading) * mouthOffset;
        this.x += (mouthX - this.x) * Math.min(1, dt * 11);
        this.y += (mouthY - this.y) * Math.min(1, dt * 11);
        this.angle = normalizeAngle(gentleSpider.heading + Math.PI);
      }

      if (Math.random() < dt * 1.4) {
        this.spawnTrailSpark();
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

    if (this.isTangled) {
      this.tangledAge += dt;
      this.pulsePhase += dt * (this.pulseSpeed * 2.6);
      this.wingPhase += dt * 76;
      const cw = gentleSpider?.customWeb;
      if (cw && cw.active) {
        this.x += (cw.centerX - this.x) * Math.min(1, dt * 1.5);
        this.y += (cw.centerY - this.y) * Math.min(1, dt * 1.5);
      }
      this.x += Math.sin(this.tangledAge * 19) * 14 * dt;
      this.y += Math.cos(this.tangledAge * 23) * 14 * dt;
      this.angle = normalizeAngle(this.angle + Math.sin(this.tangledAge * 12) * 3.5 * dt);

      if (Math.random() < dt * 3.5) {
        this.spawnTrailSpark();
      }
      this.updateSparks(dt);
      return;
    }

    let targetNearBlend = 0;
    let moveSpeed = this.speed;

    if (gentleSpider) {
      const distToSpider = Math.hypot(gentleSpider.x - this.x, gentleSpider.y - this.y);

      if (gentleSpider.predatorMode) {
        this.socialState = 'drift';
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
    }
    this.nearSpiderBlend += (targetNearBlend - this.nearSpiderBlend) * Math.min(1, dt * 6);

    const pulseRate = this.blinkBurstTimer > 0
      ? this.pulseSpeed * 2.3
      : this.nearSpiderBlend > 0.1
        ? this.pulseSpeed * (1.25 + 0.45 * this.nearSpiderBlend)
        : this.pulseSpeed;

    this.pulsePhase += dt * pulseRate;
    this.wingPhase += dt * (this.socialState === 'lantern_web' ? 38 : 58);

    this.socialTimer -= dt;
    if (this.socialTimer <= 0) {
      this.pickSocialRole(gentleSpider, fireflies);
    }

    if (gentleSpider && !gentleSpider.predatorMode && gentleSpider.state !== 'scared') {
      if (this.socialState === 'lantern_web' && gentleSpider.customWeb && gentleSpider.customWeb.active) {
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
          this.turnTimer = randomBetween(0.4, 1.2);
        }
      }
    } else if (!gentleSpider || !gentleSpider.predatorMode || Math.hypot(gentleSpider.x - this.x, gentleSpider.y - this.y) >= 155) {
      this.turnTimer -= dt;
      if (this.turnTimer <= 0) {
        this.angle = normalizeAngle(this.angle + randomBetween(-1.05, 1.05));
        this.turnTimer = randomBetween(0.4, 1.2);
      }
    }

    const wave = Math.sin(this.pulsePhase * 0.65) * 0.28;
    this.x += Math.cos(this.angle + wave) * moveSpeed * dt;
    this.y += Math.sin(this.angle + wave) * moveSpeed * dt;

    this.keepOutsideCornerWeb(gentleSpider);

    if (this.x < this.margin) {
      this.x = this.margin;
      this.angle = Math.atan2(Math.sin(this.angle), Math.abs(Math.cos(this.angle)));
    } else if (this.x > boundsWidth - this.margin) {
      this.x = boundsWidth - this.margin;
      this.angle = Math.atan2(Math.sin(this.angle), -Math.abs(Math.cos(this.angle)));
    }

    if (this.y < this.margin) {
      this.y = this.margin;
      this.angle = Math.atan2(Math.abs(Math.sin(this.angle)), Math.cos(this.angle));
    } else if (this.y > boundsHeight - this.margin) {
      this.y = boundsHeight - this.margin;
      this.angle = Math.atan2(-Math.abs(Math.sin(this.angle)), Math.cos(this.angle));
    }

    this.keepOutsideCornerWeb(gentleSpider);
    this.checkWebEntanglement(gentleSpider);

    this.sparkTimer -= dt;
    if (this.sparkTimer <= 0) {
      this.spawnTrailSpark();
      this.sparkTimer = randomBetween(0.22, 0.44);
    }

    this.updateSparks(dt);
  }

  draw(ctx) {
    if (this.isHidden) return;

    const fadeRatio = this.isConsumed
      ? clamp(this.consumeFadeTimer / Math.max(0.01, this.consumeFadeDuration), 0, 1)
      : 1;
    const smoothFade = fadeRatio * fadeRatio * (3 - 2 * fadeRatio);

    const rawPulse = 0.5 + 0.5 * Math.sin(this.pulsePhase);
    const pulseAmp = 1 + this.nearSpiderBlend * 0.45 + (this.isTangled ? 0.5 : 0);
    const pulse = clamp((rawPulse - 0.5) * pulseAmp + 0.5, 0, 1) * smoothFade;
    const glowScale = (0.72 + (0.42 + 0.18 * this.nearSpiderBlend) * pulse) * (0.35 + 0.65 * smoothFade);

    ctx.save();

    for (const sp of this.sparks) {
      const alpha = clamp(sp.life, 0, 1) * smoothFade;
      if (alpha <= 0.01) continue;
      ctx.fillStyle = `hsla(${sp.hue}, 95%, 74%, ${alpha * 0.72})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }

    if (smoothFade <= 0.01) {
      ctx.restore();
      return;
    }

    const glowRadius = this.radius * 6.4 * glowScale;
    const glow = ctx.createRadialGradient(this.x, this.y, 0.4, this.x, this.y, glowRadius);
    const coreAlpha = (0.24 + (0.28 + 0.12 * this.nearSpiderBlend) * pulse) * smoothFade;
    const midAlpha = (0.09 + (0.11 + 0.05 * this.nearSpiderBlend) * pulse) * smoothFade;
    glow.addColorStop(0, `hsla(${this.hue}, 98%, 74%, ${coreAlpha})`);
    glow.addColorStop(0.38, `hsla(${this.hue}, 94%, 62%, ${midAlpha})`);
    glow.addColorStop(0.72, `hsla(${this.hue}, 88%, 54%, ${0.04 * pulse * smoothFade})`);
    glow.addColorStop(1, `hsla(${this.hue}, 88%, 50%, 0)`);

    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(this.x, this.y, glowRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle - Math.PI * 0.5);
    ctx.scale(0.55 + 0.45 * smoothFade, 0.55 + 0.45 * smoothFade);

    const flutter = Math.sin(this.wingPhase);
    const wingSpread = 0.35 + 0.65 * Math.abs(flutter);
    const wingTilt = 0.28 + flutter * 0.22;
    const wingAlpha = (0.34 + 0.26 * Math.abs(flutter)) * smoothFade;

    ctx.fillStyle = `hsla(${this.hue}, 85%, 88%, ${wingAlpha})`;
    ctx.strokeStyle = `rgba(245, 248, 255, ${wingAlpha * 0.85})`;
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

    ctx.fillStyle = `rgba(24, 24, 30, ${0.92 * smoothFade})`;
    ctx.beginPath();
    ctx.ellipse(0, this.radius * 0.15, this.radius * 0.46, this.radius * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(210, 215, 235, ${0.65 * smoothFade})`;
    ctx.lineWidth = 0.75;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-this.radius * 0.18, this.radius * 0.75);
    ctx.quadraticCurveTo(-this.radius * 0.55, this.radius * 1.25, -this.radius * 0.72, this.radius * 1.15);
    ctx.moveTo(this.radius * 0.18, this.radius * 0.75);
    ctx.quadraticCurveTo(this.radius * 0.55, this.radius * 1.25, this.radius * 0.72, this.radius * 1.15);
    ctx.stroke();

    const lanternR = this.radius * (0.56 + (0.22 + 0.08 * this.nearSpiderBlend) * pulse) * (0.35 + 0.65 * smoothFade);
    ctx.fillStyle = `hsla(${this.hue}, 100%, ${74 + 12 * pulse}%, ${(0.76 + 0.24 * pulse) * smoothFade})`;
    ctx.beginPath();
    ctx.ellipse(0, -this.radius * 0.68, lanternR * 0.85, lanternR * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

module.exports = Firefly;