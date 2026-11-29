function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

class Spider {
  constructor(options = {}) {
    this.id = 'spider';
    this.margin = options.margin ?? 70;
    this.scareEnterRadius = options.scareEnterRadius ?? 95;
    this.scareExitRadius = options.scareExitRadius ?? 135;
    this.hitRadius = options.hitRadius ?? 45;

    this.x = 300;
    this.y = 180;
    this.targetX = this.x;
    this.targetY = this.y;

    this.anchorX = 300;
    this.anchorY = 80;
    this.silkThreads = [];

    this.state = 'idle'; // 'idle' | 'explore' | 'weave' | 'scared'
    this.previousState = 'idle';
    this.stateTimer = 2.0;
    this.weaveStep = 0;

    this.isClicked = false;
    this.time = 0;
  }

  resize(width, height) {
    this.anchorX = clamp(width * 0.5, this.margin, width - this.margin);
    this.anchorY = clamp(height * 0.12, 20, height * 0.25);

    this.x = clamp(this.x, this.margin, width - this.margin);
    this.y = clamp(this.y, this.margin, height - this.margin);
    this.targetX = clamp(this.targetX, this.margin, width - this.margin);
    this.targetY = clamp(this.targetY, this.margin, height - this.margin);
  }

  isPointNear(px, py) {
    return Math.hypot(px - this.x, py - this.y) <= this.hitRadius;
  }

  toggleClicked() {
    this.isClicked = !this.isClicked;
  }

  pickNextTarget(boundsWidth, boundsHeight) {
    this.targetX = randomBetween(this.margin, Math.max(this.margin + 10, boundsWidth - this.margin));
    this.targetY = randomBetween(this.margin, Math.max(this.margin + 10, boundsHeight - this.margin));
  }

  enterState(nextState, boundsWidth, boundsHeight) {
    if (nextState !== 'scared') {
      this.previousState = nextState;
    }
    this.state = nextState;

    if (nextState === 'idle') {
      this.stateTimer = randomBetween(1.5, 3.2);
    } else if (nextState === 'explore') {
      this.pickNextTarget(boundsWidth, boundsHeight);
      this.stateTimer = randomBetween(3.0, 5.5);
    } else if (nextState === 'weave') {
      this.weaveStep = 0;
      this.stateTimer = 2.4;
    } else if (nextState === 'scared') {
      this.pickNextTarget(boundsWidth, boundsHeight);
    }
  }

  addSilkSegment(x1, y1, x2, y2) {
    // Ограничиваем число нитей, чтобы не росла нагрузка на память и отрисовку
    if (this.silkThreads.length >= 60) {
      this.silkThreads.shift();
    }
    this.silkThreads.push({ x1, y1, x2, y2 });
  }

  update(dt, cursorX, cursorY, boundsWidth, boundsHeight) {
    const distToCursor = Math.hypot(cursorX - this.x, cursorY - this.y);

    if (this.state !== 'scared' && distToCursor <= this.scareEnterRadius) {
      this.enterState('scared', boundsWidth, boundsHeight);
    } else if (this.state === 'scared' && distToCursor >= this.scareExitRadius) {
      this.enterState(this.previousState || 'idle', boundsWidth, boundsHeight);
    }

    const speedMultiplier = this.state === 'scared' ? 2.6 : this.state === 'explore' ? 1.5 : 1.0;
    this.time += dt * speedMultiplier;

    if (this.state === 'idle') {
      this.stateTimer -= dt;
      this.x = clamp(this.x + Math.sin(this.time * 1.3) * 0.35, this.margin, boundsWidth - this.margin);
      this.y = clamp(this.y + Math.cos(this.time * 1.9) * 0.25, this.margin, boundsHeight - this.margin);

      if (this.stateTimer <= 0) {
        const next = Math.random() < 0.65 ? 'explore' : 'weave';
        this.enterState(next, boundsWidth, boundsHeight);
      }
    } else if (this.state === 'explore' || this.state === 'scared') {
      this.stateTimer -= dt;
      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const dist = Math.hypot(dx, dy);
      const moveSpeed = this.state === 'scared' ? 210 : 85;

      if (dist > 4) {
        const step = Math.min(dist, moveSpeed * dt);
        this.x = clamp(this.x + (dx / dist) * step, this.margin, boundsWidth - this.margin);
        this.y = clamp(this.y + (dy / dist) * step, this.margin, boundsHeight - this.margin);
      } else if (this.state === 'explore') {
        this.enterState('idle', boundsWidth, boundsHeight);
      } else {
        this.pickNextTarget(boundsWidth, boundsHeight);
      }

      if (this.state === 'explore' && this.stateTimer <= 0) {
        this.enterState('idle', boundsWidth, boundsHeight);
      }
    } else if (this.state === 'weave') {
      this.stateTimer -= dt;
      const angle = this.weaveStep * 1.05;
      const radius = 26 + (this.weaveStep % 3) * 14;
      const nextX = clamp(this.x + Math.cos(angle) * radius * 0.35, this.margin, boundsWidth - this.margin);
      const nextY = clamp(this.y + Math.sin(angle) * radius * 0.35, this.margin, boundsHeight - this.margin);

      this.addSilkSegment(this.x, this.y, nextX, nextY);
      this.x = nextX;
      this.y = nextY;
      this.weaveStep += 1;

      if (this.stateTimer <= 0) {
        this.enterState('idle', boundsWidth, boundsHeight);
      }
    }
  }

  drawWeb(ctx) {
    ctx.save();

    // Основная нить от верхней точки крепления до паука
    ctx.strokeStyle = 'rgba(235, 235, 245, 0.45)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(this.anchorX, this.anchorY);
    ctx.lineTo(this.x, this.y);
    ctx.stroke();

    // Сплетённые пауком сегменты шёлка
    ctx.strokeStyle = 'rgba(235, 235, 245, 0.55)';
    ctx.lineWidth = 1.0;
    for (const seg of this.silkThreads) {
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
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
    } else if (this.state === 'weave') {
      mainColor = '#253242';
      jointColor = '#3e546e';
    }
    if (this.isClicked) {
      mainColor = '#b83b3b';
      jointColor = '#d45555';
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const legSpeed = this.state === 'scared' ? 12 : this.state === 'explore' ? 8 : 4.5;

    for (let i = 0; i < 4; i += 1) {
      const spread = (i - 1.5) * 0.35;
      const swing = Math.sin(this.time * legSpeed + i * 1.1) * (this.state === 'scared' ? 0.25 : 0.16);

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