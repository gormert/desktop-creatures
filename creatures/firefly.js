function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

class Firefly {
  constructor(boundsWidth = 1280, boundsHeight = 720) {
    this.id = 'firefly';
    this.margin = 50;
    this.hitRadius = 18;
    this.reset(boundsWidth, boundsHeight, true);
  }

  reset(boundsWidth, boundsHeight, randomPos = true) {
    const w = Math.max(200, boundsWidth);
    const h = Math.max(200, boundsHeight);
    this.x = randomPos ? randomBetween(this.margin, w - this.margin) : randomBetween(this.margin, w - this.margin);
    this.y = randomPos ? randomBetween(this.margin, h - this.margin) : randomBetween(this.margin, h - this.margin);
    this.radius = randomBetween(2.2, 4.2);
    this.angle = randomBetween(0, Math.PI * 2);
    this.speed = randomBetween(24, 52);
    this.turnTimer = randomBetween(0.35, 1.25);
    this.pulsePhase = randomBetween(0, Math.PI * 2);
    this.pulseSpeed = randomBetween(2.8, 5.2);
    this.opacity = 1;
  }

  resize(width, height) {
    this.x = clamp(this.x, this.margin, Math.max(this.margin + 10, width - this.margin));
    this.y = clamp(this.y, this.margin, Math.max(this.margin + 10, height - this.margin));
  }

  isPointNear(px, py) {
    return Math.hypot(px - this.x, py - this.y) <= this.hitRadius;
  }

  toggleClicked() {
    this.angle += Math.PI * 0.7;
  }

  update(dt, _cursorX, _cursorY, boundsWidth, boundsHeight) {
    this.pulsePhase += dt * this.pulseSpeed;
    this.turnTimer -= dt;

    if (this.turnTimer <= 0) {
      this.angle += randomBetween(-1.4, 1.4);
      this.turnTimer = randomBetween(0.3, 1.15);
    }

    const driftWave = Math.sin(this.pulsePhase * 0.65) * 0.55;
    this.x += Math.cos(this.angle + driftWave) * this.speed * dt;
    this.y += Math.sin(this.angle + driftWave) * this.speed * dt;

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
    const pulse = 0.7 + 0.3 * Math.sin(this.pulsePhase);
    const outerR = this.radius * 3.2;

    ctx.save();
    const grad = ctx.createRadialGradient(this.x, this.y, 0.2, this.x, this.y, outerR);
    grad.addColorStop(0, `rgba(255, 252, 180, ${pulse})`);
    grad.addColorStop(0.45, `rgba(190, 255, 105, ${pulse * 0.45})`);
    grad.addColorStop(1, 'rgba(190, 255, 105, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(this.x, this.y, outerR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(255, 255, 230, ${Math.min(1, pulse * 1.15)})`;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

module.exports = Firefly;