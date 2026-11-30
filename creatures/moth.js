function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

let nextMothUid = 1;

class Moth {
  constructor(boundsWidth = 1280, boundsHeight = 720) {
    this.id = 'moth';
    this.uid = nextMothUid++;
    this.margin = 65;
    this.hitRadius = 24;
    this.fearRadius = 95;
    this.reset(boundsWidth, boundsHeight, true);
  }

  reset(boundsWidth, boundsHeight, randomPos = true) {
    const w = Math.max(220, boundsWidth);
    const h = Math.max(220, boundsHeight);
    this.x = randomPos ? randomBetween(this.margin, w - this.margin) : randomBetween(this.margin, w - this.margin);
    this.y = randomPos ? randomBetween(this.margin, h - this.margin) : randomBetween(this.margin, h - this.margin);

    this.size = randomBetween(9.8, 12.2);
    this.angle = randomBetween(0, Math.PI * 2);
    this.baseSpeed = randomBetween(36, 62);
    this.speed = this.baseSpeed;
    this.turnTimer = randomBetween(0.35, 1.05);
    this.wingPhase = randomBetween(0, Math.PI * 2);
    this.wingFold = 0;
    this.colorPhase = randomBetween(0, Math.PI * 2);

    this.fearTimer = 0;
    this.damageTimer = randomBetween(4.2, 7.0);
    this.pauseTimer = 0;

    // 'flutter' | 'piercing' | 'targeted' | 'cocooned' | 'eliminated'
    this.state = 'flutter';
    this.opacity = 1;
    this.cocoonProgress = 0;
  }

  resize(width, height) {
    this.x = clamp(this.x, this.margin, Math.max(this.margin + 10, width - this.margin));
    this.y = clamp(this.y, this.margin, Math.max(this.margin + 10, height - this.margin));
  }

  isPointNear(px, py) {
    return Math.hypot(px - this.x, py - this.y) <= this.hitRadius;
  }

  toggleClicked() {
    this.angle += Math.PI * 0.5;
  }

  markTargeted() {
    if (this.state !== 'cocooned' && this.state !== 'eliminated') {
      this.state = 'targeted';
      this.pauseTimer = 0;
      this.fearTimer = 0;
    }
  }

  startCocoon(damageMarks = null) {
    this.state = 'cocooned';
    this.cocoonProgress = 0;
    this.fearTimer = 0;
    if (Array.isArray(damageMarks)) {
      this.clearOwnedMarks(damageMarks);
    }
  }

  clearOwnedMarks(damageMarks) {
    if (!Array.isArray(damageMarks)) return;
    for (let i = damageMarks.length - 1; i >= 0; i -= 1) {
      if (damageMarks[i].ownerId === this.uid) {
        damageMarks.splice(i, 1);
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
        y: Math.sin(a) * r * radFactor
      });
    }

    return {
      ownerId: this.uid,
      x: this.x,
      y: this.y,
      r,
      len: r * randomBetween(1.5, 2.2),
      angle: this.angle + randomBetween(-0.4, 0.4),
      shape,
      points
    };
  }

  update(dt, cursorX, cursorY, boundsWidth, boundsHeight, context = {}) {
    if (this.state === 'eliminated') {
      this.reset(boundsWidth, boundsHeight, true);
      return;
    }

    this.colorPhase += dt * 1.6;
    const activeDamageMarks = Array.isArray(context.damageMarks) ? context.damageMarks : null;

    if (this.state === 'cocooned') {
      if (activeDamageMarks) {
        this.clearOwnedMarks(activeDamageMarks);
      }
      this.wingFold = Math.min(1, this.wingFold + dt * 3.5);
      this.wingPhase += dt * 4;
      this.cocoonProgress = Math.min(1, this.cocoonProgress + dt * 1.4);
      return;
    }

    if (this.state === 'piercing') {
      this.wingFold = Math.min(1, this.wingFold + dt * 5.5);
      this.pauseTimer -= dt;
      if (this.pauseTimer <= 0) {
        if (activeDamageMarks) {
          activeDamageMarks.push(this.createScreenMark());
        }
        this.state = 'flutter';
        this.wingFold = 0;
        this.damageTimer = randomBetween(4.5, 7.2);
        this.angle += randomBetween(-1.1, 1.1);
      }
      return;
    }

    this.wingFold = Math.max(0, this.wingFold - dt * 6.0);

    const hasValidCursor = cursorX > -5000 && cursorY > -5000;
    const distToCursor = hasValidCursor ? Math.hypot(cursorX - this.x, cursorY - this.y) : Infinity;

    if (hasValidCursor && distToCursor <= this.fearRadius && this.state === 'flutter') {
      this.fearTimer = 0.75;
      const fleeAngle = Math.atan2(this.y - cursorY, this.x - cursorX);
      this.angle = fleeAngle + Math.sin(this.wingPhase * 0.6) * 0.25;
    } else if (this.fearTimer > 0) {
      this.fearTimer = Math.max(0, this.fearTimer - dt);
    }

    const isFeared = this.fearTimer > 0;
    const targetSpeed = isFeared ? this.baseSpeed * 1.7 : this.baseSpeed;
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 8);

    this.wingPhase += dt * (isFeared ? 31 : 20);

    if (this.state === 'flutter') {
      this.damageTimer -= dt * (isFeared ? 0.5 : 1.0);
      if (this.damageTimer <= 0) {
        this.state = 'piercing';
        this.fearTimer = 0;
        this.pauseTimer = 1.0;
        return;
      }
    }

    this.turnTimer -= dt * (isFeared ? 1.5 : 1.0);
    if (this.turnTimer <= 0) {
      const turnSpread = isFeared ? 0.75 : 1.2;
      this.angle += randomBetween(-turnSpread, turnSpread);
      this.turnTimer = randomBetween(0.22, isFeared ? 0.55 : 0.9);
    }

    const flutterOffset = Math.sin(this.wingPhase * 0.45) * (isFeared ? 0.25 : 0.42);
    this.x += Math.cos(this.angle + flutterOffset) * this.speed * dt;
    this.y += Math.sin(this.angle + flutterOffset) * this.speed * dt;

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
  }

  draw(ctx) {
    if (this.opacity <= 0.01) return;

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
      const rX = s * (0.52 + 0.14 * this.cocoonProgress);
      const rY = s * (0.82 + 0.22 * this.cocoonProgress);
      ctx.fillStyle = 'rgba(225, 224, 232, 0.86)';
      ctx.strokeStyle = 'rgba(130, 124, 150, 0.75)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, rX, rY, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(155, 145, 180, 0.5)';
      ctx.lineWidth = 0.8;
      for (let k = -2; k <= 2; k += 1) {
        ctx.beginPath();
        ctx.moveTo(-rX * 0.8, k * (rY * 0.28));
        ctx.quadraticCurveTo(0, k * (rY * 0.28) + 2, rX * 0.8, k * (rY * 0.28));
        ctx.stroke();
      }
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
    const wingTopColor =
      shiftA > 0.5
        ? `rgba(116, 58, 185, ${0.78 + 0.14 * shiftB})`
        : `rgba(42, 74, 196, ${0.78 + 0.14 * shiftB})`;
    const wingBotColor =
      shiftB > 0.5
        ? 'rgba(26, 28, 48, 0.88)'
        : 'rgba(78, 42, 138, 0.86)';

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