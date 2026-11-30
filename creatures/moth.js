function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

class Moth {
  constructor(boundsWidth = 1280, boundsHeight = 720) {
    this.id = 'moth';
    this.margin = 55;
    this.hitRadius = 20;
    this.reset(boundsWidth, boundsHeight, true);
  }

  reset(boundsWidth, boundsHeight, randomPos = true) {
    const w = Math.max(200, boundsWidth);
    const h = Math.max(200, boundsHeight);
    this.x = randomPos ? randomBetween(this.margin, w - this.margin) : randomBetween(this.margin, w - this.margin);
    this.y = randomPos ? randomBetween(this.margin, h - this.margin) : randomBetween(this.margin, h - this.margin);
    this.size = randomBetween(6.0, 8.8);
    this.angle = randomBetween(0, Math.PI * 2);
    this.speed = randomBetween(36, 66);
    this.turnTimer = randomBetween(0.3, 0.95);
    this.wingPhase = randomBetween(0, Math.PI * 2);
  }

  resize(width, height) {
    this.x = clamp(this.x, this.margin, Math.max(this.margin + 10, width - this.margin));
    this.y = clamp(this.y, this.margin, Math.max(this.margin + 10, height - this.margin));
  }

  isPointNear(px, py) {
    return Math.hypot(px - this.x, py - this.y) <= this.hitRadius;
  }

  toggleClicked() {
    this.angle += Math.PI * 0.55;
  }

  update(dt, _cursorX, _cursorY, boundsWidth, boundsHeight) {
    this.wingPhase += dt * 20;
    this.turnTimer -= dt;

    if (this.turnTimer <= 0) {
      this.angle += randomBetween(-1.25, 1.25);
      this.turnTimer = randomBetween(0.25, 0.9);
    }

    const flutter = Math.sin(this.wingPhase * 0.45) * 0.45;
    this.x += Math.cos(this.angle + flutter) * this.speed * dt;
    this.y += Math.sin(this.angle + flutter) * this.speed * dt;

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
    const flap = Math.abs(Math.cos(this.wingPhase));
    const wingSpan = this.size * (0.45 + 0.65 * flap);

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle + Math.PI * 0.5);

    ctx.fillStyle = 'rgba(228, 224, 214, 0.8)';
    ctx.strokeStyle = 'rgba(120, 115, 108, 0.7)';
    ctx.lineWidth = 0.85;

    ctx.beginPath();
    ctx.ellipse(-wingSpan * 0.65, -0.5, wingSpan, this.size * 0.55, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(wingSpan * 0.65, -0.5, wingSpan, this.size * 0.55, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(70, 64, 58, 0.92)';
    ctx.beginPath();
    ctx.ellipse(0, 0.5, this.size * 0.24, this.size * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

module.exports = Moth;