function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

class Spider {
  constructor(options = {}) {
    this.id = 'spider';
    this.margin = options.margin ?? 60;
    this.scareEnterRadius = options.scareEnterRadius ?? 95;
    this.scareExitRadius = options.scareExitRadius ?? 135;
    this.hitRadius = options.hitRadius ?? 45;

    this.baseX = 300;
    this.baseY = 180;
    this.x = this.baseX;
    this.y = this.baseY;
    this.webCenterX = 300;
    this.webCenterY = 140;
    this.webRadius = 90;

    this.state = 'idle'; // 'idle' | 'scared'
    this.isClicked = false;
    this.time = 0;
  }

  resize(width, height) {
    this.webRadius = clamp(Math.min(width, height) * 0.12, 55, 120);
    this.webCenterX = clamp(width * 0.5, this.margin + this.webRadius, width - this.margin - this.webRadius);
    this.webCenterY = clamp(height * 0.22, this.margin + this.webRadius, height * 0.45);

    this.baseX = this.webCenterX;
    this.baseY = this.webCenterY + 25;
  }

  isPointNear(px, py) {
    return Math.hypot(px - this.x, py - this.y) <= this.hitRadius;
  }

  toggleClicked() {
    this.isClicked = !this.isClicked;
  }

  update(dt, cursorX, cursorY, boundsWidth, boundsHeight) {
    const distToCursor = Math.hypot(cursorX - this.x, cursorY - this.y);

    if (this.state === 'idle' && distToCursor <= this.scareEnterRadius) {
      this.state = 'scared';
    } else if (this.state === 'scared' && distToCursor >= this.scareExitRadius) {
      this.state = 'idle';
    }

    const speedFactor = this.state === 'scared' ? 3.2 : 1.0;
    this.time += dt * speedFactor;

    const maxOffset = Math.max(10, this.webRadius * (this.state === 'scared' ? 0.5 : 0.35));
    this.x = clamp(this.baseX + Math.sin(this.time * 1.4) * maxOffset, this.margin, boundsWidth - this.margin);
    this.y = clamp(this.baseY + Math.cos(this.time * 2.1) * (maxOffset * 0.5), this.margin, boundsHeight - this.margin);
  }

  drawWeb(ctx) {
    const spokes = 8;
    const rings = 3;

    ctx.save();
    ctx.strokeStyle = 'rgba(235, 235, 245, 0.45)';
    ctx.lineWidth = 1.1;

    for (let i = 0; i < spokes; i += 1) {
      const angle = (Math.PI * 2 * i) / spokes;
      const x2 = this.webCenterX + Math.cos(angle) * this.webRadius;
      const y2 = this.webCenterY + Math.sin(angle) * this.webRadius;

      ctx.beginPath();
      ctx.moveTo(this.webCenterX, this.webCenterY);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    for (let r = 1; r <= rings; r += 1) {
      const currentR = (this.webRadius / rings) * r;
      ctx.beginPath();
      for (let i = 0; i <= spokes; i += 1) {
        const angle = (Math.PI * 2 * i) / spokes;
        const px = this.webCenterX + Math.cos(angle) * currentR;
        const py = this.webCenterY + Math.sin(angle) * currentR;
        if (i === 0) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  draw(ctx) {
    this.drawWeb(ctx);

    let mainColor = '#1b1b20';
    let jointColor = '#2e2e38';

    if (this.state === 'scared') {
      mainColor = '#5e3424';
      jointColor = '#8c4d35';
    }
    if (this.isClicked) {
      mainColor = '#b83b3b';
      jointColor = '#d45555';
    }

    ctx.strokeStyle = 'rgba(235, 235, 245, 0.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(this.webCenterX, this.webCenterY);
    ctx.lineTo(this.x, this.y);
    ctx.stroke();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const legSpeed = this.state === 'scared' ? 11 : 4.5;

    for (let i = 0; i < 4; i += 1) {
      const spread = (i - 1.5) * 0.35;
      const swing = Math.sin(this.time * legSpeed + i * 1.1) * (this.state === 'scared' ? 0.24 : 0.14);

      const leftAngle1 = Math.PI + spread + swing;
      const leftKneeX = this.x + Math.cos(leftAngle1) * 18;
      const leftKneeY = this.y + Math.sin(leftAngle1) * 18 - 6;
      const leftTipX = leftKneeX + Math.cos(leftAngle1 + 0.45) * 16;
      const leftTipY = leftKneeY + Math.sin(leftAngle1 + 0.45) * 16 + 10;

      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(this.x - 6, this.y + (i - 1.5) * 3);
      ctx.lineTo(leftKneeX, leftKneeY);
      ctx.lineTo(leftTipX, leftTipY);
      ctx.stroke();

      const rightAngle1 = -spread - swing;
      const rightKneeX = this.x + Math.cos(rightAngle1) * 18;
      const rightKneeY = this.y + Math.sin(rightAngle1) * 18 - 6;
      const rightTipX = rightKneeX + Math.cos(rightAngle1 - 0.45) * 16;
      const rightTipY = rightKneeY + Math.sin(rightAngle1 - 0.45) * 16 + 10;

      ctx.beginPath();
      ctx.moveTo(this.x + 6, this.y + (i - 1.5) * 3);
      ctx.lineTo(rightKneeX, rightKneeY);
      ctx.lineTo(rightTipX, rightTipY);
      ctx.stroke();

      ctx.fillStyle = jointColor;
      ctx.beginPath();
      ctx.arc(leftKneeX, leftKneeY, 1.8, 0, Math.PI * 2);
      ctx.arc(rightKneeX, rightKneeY, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = mainColor;
    ctx.beginPath();
    ctx.ellipse(this.x, this.y - 7, 9, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(this.x, this.y + 5, 7, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f2f2f7';
    ctx.beginPath();
    ctx.arc(this.x - 3, this.y + 10, 1.7, 0, Math.PI * 2);
    ctx.arc(this.x + 3, this.y + 10, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

module.exports = Spider;