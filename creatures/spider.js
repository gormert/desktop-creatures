function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function heightSafe(boundsHeight, margin) {
  return Math.max(margin + 10, boundsHeight - margin);
}

function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

class Spider {
  constructor(options = {}) {
    this.id = 'spider';
    this.margin = options.margin ?? 95;
    this.scareEnterRadius = options.scareEnterRadius ?? 95;
    this.scareExitRadius = options.scareExitRadius ?? 135;
    this.hitRadius = options.hitRadius ?? 45;

    this.cornerWeb = {
      x: 0,
      y: 0,
      reach: 165,
      raysCount: 7,
      arcsCount: 4
    };

    this.homeX = 105;
    this.homeY = 105;

    this.x = this.homeX;
    this.y = this.homeY;
    this.targetX = this.x;
    this.targetY = this.y;
    this.heading = Math.PI * 0.25;

    this.customWeb = {
      active: false,
      style: 'tangled_orb',
      centerX: 420,
      centerY: 220,
      scale: 1,
      rotation: 0,
      progress: 0,
      segments: [],
      waypoints: [],
      waypointIndex: 0
    };

    this.state = 'home';
    this.previousState = 'home';
    this.stateTimer = 2.2;

    this.isClicked = false;
    this.time = 0;
  }

  clearWebs() {
    this.customWeb.active = false;
    this.customWeb.progress = 0;
    this.customWeb.segments = [];
    this.customWeb.waypoints = [];
    this.customWeb.waypointIndex = 0;

    if (this.state === 'weave') {
      this.enterState('return_home', window.innerWidth, window.innerHeight);
    }
  }

  resize(width, height) {
    const dx = this.customWeb.active
      ? clamp(this.customWeb.centerX, this.margin, Math.max(this.margin + 10, width - this.margin)) -
        this.customWeb.centerX
      : 0;
    const dy = this.customWeb.active
      ? clamp(this.customWeb.centerY, this.margin, Math.max(this.margin + 10, heightSafe(height, this.margin))) -
        this.customWeb.centerY
      : 0;

    this.homeX = clamp(105, 85, Math.max(85, width * 0.22));
    this.homeY = clamp(105, 85, Math.max(85, height * 0.22));

    this.x = clamp(this.x, this.margin, Math.max(this.margin + 10, width - this.margin));
    this.y = clamp(this.y, this.margin, Math.max(this.margin + 10, heightSafe(height, this.margin)));
    this.targetX = clamp(this.targetX, this.margin, Math.max(this.margin + 10, width - this.margin));
    this.targetY = clamp(this.targetY, this.margin, Math.max(this.margin + 10, heightSafe(height, this.margin)));

    if (this.customWeb.active && (dx !== 0 || dy !== 0)) {
      this.customWeb.centerX += dx;
      this.customWeb.centerY += dy;
      for (const seg of this.customWeb.segments) {
        seg.x1 += dx;
        seg.y1 += dy;
        seg.x2 += dx;
        seg.y2 += dy;
        if (seg.cx !== undefined) {
          seg.cx += dx;
          seg.cy += dy;
        }
      }
      for (const wp of this.customWeb.waypoints) {
        wp.x += dx;
        wp.y += dy;
      }
    }
  }

  isPointNear(px, py) {
    return Math.hypot(px - this.x, py - this.y) <= this.hitRadius;
  }

  toggleClicked() {
    this.isClicked = !this.isClicked;
  }

  pickNextTarget(boundsWidth, boundsHeight) {
    const safeH = heightSafe(boundsHeight, this.margin);
    this.targetX = randomBetween(this.margin + 80, Math.max(this.margin + 100, boundsWidth - this.margin));
    this.targetY = randomBetween(this.margin + 60, Math.max(this.margin + 80, safeH));
  }

  rotPoint(ox, oy, lx, ly, cosA, sinA, scale) {
    const sx = lx * scale;
    const sy = ly * scale;
    return {
      x: ox + sx * cosA - sy * sinA,
      y: oy + sx * sinA + sy * cosA
    };
  }

  generateWebSegments(style, ox, oy, scale, rotation) {
    const segments = [];
    const cosA = Math.cos(rotation);
    const sinA = Math.sin(rotation);

    const addLine = (x1, y1, x2, y2, appearAt, alpha = 0.42, width = 0.9) => {
      const p1 = this.rotPoint(ox, oy, x1, y1, cosA, sinA, scale);
      const p2 = this.rotPoint(ox, oy, x2, y2, cosA, sinA, scale);
      segments.push({ type: 'line', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, appearAt, alpha, width });
    };

    const addCurve = (x1, y1, cx, cy, x2, y2, appearAt, alpha = 0.36, width = 0.85) => {
      const p1 = this.rotPoint(ox, oy, x1, y1, cosA, sinA, scale);
      const c = this.rotPoint(ox, oy, cx, cy, cosA, sinA, scale);
      const p2 = this.rotPoint(ox, oy, x2, y2, cosA, sinA, scale);
      segments.push({
        type: 'curve',
        x1: p1.x,
        y1: p1.y,
        cx: c.x,
        cy: c.y,
        x2: p2.x,
        y2: p2.y,
        appearAt,
        alpha,
        width
      });
    };

    if (style === 'corner_fan') {
      const anchorA = { x: -78, y: -38 };
      const anchorB = { x: 84, y: -22 };
      const anchorC = { x: -12, y: 76 };
      const hub = { x: -6, y: -4 };

      addLine(anchorA.x, anchorA.y, anchorB.x, anchorB.y, 0.05, 0.46, 0.95);
      addLine(anchorB.x, anchorB.y, anchorC.x, anchorC.y, 0.12, 0.44, 0.95);
      addLine(anchorC.x, anchorC.y, anchorA.x, anchorA.y, 0.18, 0.44, 0.95);

      const corners = [anchorA, anchorB, anchorC];
      corners.forEach((pt, idx) => {
        addLine(hub.x, hub.y, pt.x, pt.y, 0.22 + idx * 0.08, 0.4, 0.85);
        addLine(pt.x, pt.y, pt.x * 1.16, pt.y * 1.16 + 10, 0.3 + idx * 0.06, 0.28, 0.75);
      });

      for (let i = 1; i <= 5; i += 1) {
        const t = i / 6;
        const pABx = anchorA.x + (anchorB.x - anchorA.x) * t;
        const pABy = anchorA.y + (anchorB.y - anchorA.y) * t;
        const pACx = anchorA.x + (anchorC.x - anchorA.x) * t;
        const pACy = anchorA.y + (anchorC.y - anchorA.y) * t;
        const pBCx = anchorB.x + (anchorC.x - anchorB.x) * t;
        const pBCy = anchorB.y + (anchorC.y - anchorB.y) * t;

        addCurve(pABx, pABy, (pABx + pACx) * 0.5 - 6, (pABy + pACy) * 0.5 + 9, pACx, pACy, 0.35 + t * 0.35, 0.32, 0.8);
        addCurve(pABx, pABy, (pABx + pBCx) * 0.5 + 5, (pABy + pBCy) * 0.5 + 10, pBCx, pBCy, 0.4 + t * 0.35, 0.3, 0.8);

        if (i === 2 || i === 4) {
          addLine(pBCx, pBCy, pBCx + 4, pBCy + randomBetween(14, 26), 0.65 + t * 0.2, 0.26, 0.7);
        }
      }
    } else if (style === 'stretched_hammock') {
      const leftTip = { x: -96, y: -18 };
      const rightTip = { x: 98, y: 12 };
      const spineSteps = 7;

      addCurve(leftTip.x, leftTip.y, 0, -28, rightTip.x, rightTip.y, 0.05, 0.48, 0.95);
      addCurve(leftTip.x, leftTip.y, -10, 26, rightTip.x, rightTip.y, 0.14, 0.4, 0.85);

      for (let i = 0; i <= spineSteps; i += 1) {
        const t = i / spineSteps;
        const x = leftTip.x + (rightTip.x - leftTip.x) * t;
        const topY = -18 + Math.sin(t * Math.PI) * -14 + 30 * t;
        const botY = topY + randomBetween(18, 36) * Math.sin(Math.max(0.25, t * Math.PI));

        addLine(x, topY, x + randomBetween(-8, 8), botY, 0.22 + t * 0.45, 0.32, 0.8);

        if (i < spineSteps) {
          const nextT = (i + 1) / spineSteps;
          const nx = leftTip.x + (rightTip.x - leftTip.x) * nextT;
          const nTopY = -18 + Math.sin(nextT * Math.PI) * -14 + 30 * nextT;
          addCurve(x, (topY + botY) * 0.5, (x + nx) * 0.5, (topY + botY) * 0.5 + 8, nx, nTopY + 12, 0.4 + t * 0.4, 0.28, 0.75);
        }

        if (i % 2 === 1) {
          addLine(x, botY, x - 3, botY + randomBetween(10, 24), 0.65 + t * 0.25, 0.24, 0.7);
        }
      }
    } else {
      const rays = 8;
      const rings = 4;
      const rayLengths = [];

      for (let r = 0; r < rays; r += 1) {
        const angle = (Math.PI * 2 * r) / rays + randomBetween(-0.14, 0.14);
        const len = randomBetween(54, 88);
        rayLengths.push({ angle, len });
        const ex = Math.cos(angle) * len;
        const ey = Math.sin(angle) * len;
        addLine(0, 0, ex, ey, 0.06 + (r / rays) * 0.28, 0.42, 0.88);
      }

      for (let ring = 1; ring <= rings; ring += 1) {
        const frac = ring / rings;
        for (let r = 0; r < rays; r += 1) {
          const nextR = (r + 1) % rays;
          const a1 = rayLengths[r].angle;
          const a2 = rayLengths[nextR].angle;
          const d1 = rayLengths[r].len * frac * randomBetween(0.88, 1.08);
          const d2 = rayLengths[nextR].len * frac * randomBetween(0.88, 1.08);

          const isGap = (ring === 2 && (r === 1 || r === 5)) || (ring === 3 && r === 3);
          if (isGap) continue;

          const x1 = Math.cos(a1) * d1;
          const y1 = Math.sin(a1) * d1;
          const x2 = Math.cos(a2) * d2;
          const y2 = Math.sin(a2) * d2;
          const midA = (a1 + a2) * 0.5;
          const midD = ((d1 + d2) * 0.5) * 1.05;
          const cx = Math.cos(midA) * midD;
          const cy = Math.sin(midA) * midD + 4 * frac;

          addCurve(x1, y1, cx, cy, x2, y2, 0.32 + frac * 0.5 + (r / rays) * 0.12, 0.34, 0.8);
        }
      }
    }

    return segments;
  }

  startWeavingWeb(boundsWidth, boundsHeight) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const styles = ['corner_fan', 'stretched_hammock', 'tangled_orb'];
    const chosenStyle = styles[Math.floor(Math.random() * styles.length)];

    const centerX = clamp(this.x, this.margin, Math.max(this.margin + 10, boundsWidth - this.margin));
    const centerY = clamp(this.y, this.margin, safeH);
    const scale = randomBetween(0.82, 1.12);
    const rotation = randomBetween(-0.45, 0.45);

    this.customWeb.active = true;
    this.customWeb.style = chosenStyle;
    this.customWeb.centerX = centerX;
    this.customWeb.centerY = centerY;
    this.customWeb.scale = scale;
    this.customWeb.rotation = rotation;
    this.customWeb.progress = 0;
    this.customWeb.segments = this.generateWebSegments(chosenStyle, centerX, centerY, scale, rotation);

    const wps = [];
    for (let i = 0; i < 6; i += 1) {
      const a = rotation + (Math.PI * 2 * i) / 6;
      const rad = 42 * scale;
      wps.push({
        x: clamp(centerX + Math.cos(a) * rad, this.margin, boundsWidth - this.margin),
        y: clamp(centerY + Math.sin(a) * rad, this.margin, safeH)
      });
    }
    this.customWeb.waypoints = wps;
    this.customWeb.waypointIndex = 0;
  }

  enterState(nextState, boundsWidth, boundsHeight) {
    if (nextState !== 'scared') {
      this.previousState = nextState;
    }
    this.state = nextState;

    if (nextState === 'home') {
      this.stateTimer = randomBetween(2.0, 3.4);
    } else if (nextState === 'explore') {
      this.pickNextTarget(boundsWidth, boundsHeight);
      this.stateTimer = randomBetween(3.0, 5.0);
    } else if (nextState === 'weave') {
      this.startWeavingWeb(boundsWidth, boundsHeight);
    } else if (nextState === 'return_home') {
      this.targetX = this.homeX;
      this.targetY = this.homeY;
    } else if (nextState === 'scared') {
      this.pickNextTarget(boundsWidth, boundsHeight);
    }
  }

  moveToward(destX, destY, speed, dt, boundsWidth, boundsHeight) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const dx = destX - this.x;
    const dy = destY - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 1.5) {
      const desiredHeading = Math.atan2(dy, dx);
      const diff = normalizeAngle(desiredHeading - this.heading);
      const turnRate = this.state === 'scared' ? 12 : 6.5;
      this.heading = normalizeAngle(this.heading + diff * Math.min(1, turnRate * dt));

      const step = Math.min(dist, speed * dt);
      this.x = clamp(this.x + (dx / dist) * step, this.margin, boundsWidth - this.margin);
      this.y = clamp(this.y + (dy / dist) * step, this.margin, safeH);
    }
    return dist;
  }

  update(dt, cursorX, cursorY, boundsWidth, boundsHeight) {
    const distToCursor = Math.hypot(cursorX - this.x, cursorY - this.y);

    if (this.state !== 'scared' && distToCursor <= this.scareEnterRadius) {
      this.enterState('scared', boundsWidth, boundsHeight);
    } else if (this.state === 'scared' && distToCursor >= this.scareExitRadius) {
      this.enterState(this.previousState || 'home', boundsWidth, boundsHeight);
    }

    const speedMultiplier =
      this.state === 'scared' ? 2.4 : this.state === 'explore' || this.state === 'return_home' ? 1.35 : 1.0;
    this.time += dt * speedMultiplier;

    if (this.state === 'home') {
      this.stateTimer -= dt;
      const orbitAngle = this.time * 0.65;
      const desiredX = this.homeX + Math.cos(orbitAngle) * 16;
      const desiredY = this.homeY + Math.sin(orbitAngle) * 16;
      this.moveToward(desiredX, desiredY, 30, dt, boundsWidth, boundsHeight);

      if (this.stateTimer <= 0) {
        this.enterState('explore', boundsWidth, boundsHeight);
      }
    } else if (this.state === 'explore') {
      this.stateTimer -= dt;
      const dist = this.moveToward(this.targetX, this.targetY, 72, dt, boundsWidth, boundsHeight);

      if (dist <= 5 || this.stateTimer <= 0) {
        this.enterState('weave', boundsWidth, boundsHeight);
      }
    } else if (this.state === 'weave') {
      this.customWeb.progress = Math.min(1, this.customWeb.progress + dt * 0.14);

      const wp = this.customWeb.waypoints[this.customWeb.waypointIndex];
      if (wp) {
        const dist = this.moveToward(wp.x, wp.y, 38, dt, boundsWidth, boundsHeight);
        if (dist <= 6 && this.customWeb.waypointIndex < this.customWeb.waypoints.length - 1) {
          this.customWeb.waypointIndex += 1;
        }
      }

      if (this.customWeb.progress >= 1) {
        this.enterState('return_home', boundsWidth, boundsHeight);
      }
    } else if (this.state === 'return_home') {
      const dist = this.moveToward(this.homeX, this.homeY, 80, dt, boundsWidth, boundsHeight);
      if (dist <= 8) {
        this.enterState('home', boundsWidth, boundsHeight);
      }
    } else if (this.state === 'scared') {
      const dist = this.moveToward(this.targetX, this.targetY, 205, dt, boundsWidth, boundsHeight);
      if (dist <= 5) {
        this.pickNextTarget(boundsWidth, boundsHeight);
      }
    }
  }

  drawCornerWeb(ctx) {
    const { x: ox, y: oy, reach, raysCount, arcsCount } = this.cornerWeb;

    ctx.save();
    ctx.strokeStyle = 'rgba(235, 235, 245, 0.34)';
    ctx.lineWidth = 0.85;

    for (let i = 0; i < raysCount; i += 1) {
      const t = i / Math.max(1, raysCount - 1);
      const angle = t * (Math.PI * 0.5);
      const rx = ox + Math.cos(angle) * reach;
      const ry = oy + Math.sin(angle) * reach;

      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(rx, ry);
      ctx.stroke();
    }

    for (let a = 1; a <= arcsCount; a += 1) {
      const dist = (reach / (arcsCount + 0.4)) * a;
      ctx.strokeStyle = `rgba(235, 235, 245, ${0.18 + 0.04 * a})`;
      ctx.beginPath();

      for (let i = 0; i < raysCount; i += 1) {
        const t = i / Math.max(1, raysCount - 1);
        const angle = t * (Math.PI * 0.5);
        const px = ox + Math.cos(angle) * dist;
        const py = oy + Math.sin(angle) * dist + 4 * (a / arcsCount);

        if (i === 0) {
          ctx.moveTo(px, py);
        } else {
          const prevAngle = ((i - 1) / Math.max(1, raysCount - 1)) * (Math.PI * 0.5);
          const midAngle = (prevAngle + angle) * 0.5;
          const ctrlX = ox + Math.cos(midAngle) * (dist * 1.04);
          const ctrlY = oy + Math.sin(midAngle) * (dist * 1.04) + 7 * (a / arcsCount);
          ctx.quadraticCurveTo(ctrlX, ctrlY, px, py);
        }
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  drawCustomWeb(ctx) {
    const w = this.customWeb;
    if (!w.active || w.progress <= 0) return;

    ctx.save();
    ctx.lineCap = 'round';

    for (const seg of w.segments) {
      if (w.progress <= seg.appearAt) continue;
      const localT = clamp((w.progress - seg.appearAt) / 0.22, 0, 1);

      ctx.strokeStyle = `rgba(235, 235, 245, ${seg.alpha * localT})`;
      ctx.lineWidth = seg.width;

      if (seg.type === 'line') {
        const ex = seg.x1 + (seg.x2 - seg.x1) * localT;
        const ey = seg.y1 + (seg.y2 - seg.y1) * localT;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      } else if (seg.type === 'curve') {
        const steps = 12;
        const maxStep = Math.max(1, Math.floor(steps * localT));
        ctx.beginPath();
        for (let s = 0; s <= maxStep; s += 1) {
          const t = s / steps;
          const inv = 1 - t;
          const px = inv * inv * seg.x1 + 2 * inv * t * seg.cx + t * t * seg.x2;
          const py = inv * inv * seg.y1 + 2 * inv * t * seg.cy + t * t * seg.y2;
          if (s === 0) {
            ctx.moveTo(px, py);
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  drawWeb(ctx) {
    this.drawCornerWeb(ctx);
    this.drawCustomWeb(ctx);
  }

  draw(ctx) {
    this.drawWeb(ctx);

    let bodyColor = '#18181e';
    let legColor = '#282834';
    let highlightColor = 'rgba(255, 255, 255, 0.18)';
    let eyeColor = '#f2f2f7';

    if (this.state === 'scared') {
      bodyColor = '#593122';
      legColor = '#7d442f';
      highlightColor = 'rgba(255, 195, 150, 0.24)';
      eyeColor = '#ffe5cc';
    } else if (this.state === 'weave') {
      bodyColor = '#222f3f';
      legColor = '#344961';
      highlightColor = 'rgba(175, 215, 255, 0.24)';
      eyeColor = '#dceeff';
    }
    if (this.isClicked) {
      bodyColor = '#a83434';
      legColor = '#c94949';
      highlightColor = 'rgba(255, 180, 180, 0.28)';
      eyeColor = '#fff0f0';
    }

    ctx.save();
    ctx.translate(this.x, this.y);

    if (this.isClicked) {
      const pulse = 22 + Math.sin(this.time * 6) * 2.5;
      ctx.strokeStyle = 'rgba(212, 85, 85, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.rotate(this.heading - Math.PI * 0.5);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const legSpeed = this.state === 'scared' ? 12 : this.state === 'explore' || this.state === 'return_home' ? 8 : 4.2;
    const legAngles = [-0.82, -0.28, 0.28, 0.82];

    for (let i = 0; i < legAngles.length; i += 1) {
      const baseAngle = legAngles[i];
      const phase = this.time * legSpeed + i * 1.15;
      const swing = Math.sin(phase) * (this.state === 'scared' ? 0.22 : 0.12);
      const lift = Math.max(0, Math.cos(phase)) * (this.state === 'scared' ? 4.8 : 2.2);

      // Левая лапка: плавный сустав и тонкий заострённый кончик
      const lAngle = Math.PI + baseAngle + swing;
      const lKneeX = -3.2 + Math.cos(lAngle) * 16.5;
      const lKneeY = (i - 1.5) * 2.1 + Math.sin(lAngle) * 16.5 - 5.5 - lift;
      const lTipX = lKneeX + Math.cos(lAngle + 0.62) * 19;
      const lTipY = lKneeY + Math.sin(lAngle + 0.62) * 19 + 9.5;

      ctx.strokeStyle = legColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-3.2, (i - 1.5) * 2.1);
      ctx.quadraticCurveTo(( -3.2 + lKneeX) * 0.5, ((i - 1.5) * 2.1 + lKneeY) * 0.5 - 1.2, lKneeX, lKneeY);
      ctx.lineTo(lTipX, lTipY);
      ctx.stroke();

      // Правая лапка
      const rAngle = -baseAngle - swing;
      const rKneeX = 3.2 + Math.cos(rAngle) * 16.5;
      const rKneeY = (i - 1.5) * 2.1 + Math.sin(rAngle) * 16.5 - 5.5 - lift;
      const rTipX = rKneeX + Math.cos(rAngle - 0.62) * 19;
      const rTipY = rKneeY + Math.sin(rAngle - 0.62) * 19 + 9.5;

      ctx.beginPath();
      ctx.moveTo(3.2, (i - 1.5) * 2.1);
      ctx.quadraticCurveTo((3.2 + rKneeX) * 0.5, ((i - 1.5) * 2.1 + rKneeY) * 0.5 - 1.2, rKneeX, rKneeY);
      ctx.lineTo(rTipX, rTipY);
      ctx.stroke();
    }

    // Небольшие хелицеры впереди головогруди
    ctx.strokeStyle = legColor;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-1.8, 9.5);
    ctx.lineTo(-2.6, 12.2);
    ctx.moveTo(1.8, 9.5);
    ctx.lineTo(2.6, 12.2);
    ctx.stroke();

    // Брюшко (сзади, при y < 0)
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, -8.8, 6.2, 10.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Тонкий рисунок-полоска и блик на брюшке
    ctx.strokeStyle = highlightColor;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(-1.2, -9.8, 2.8, 5.8, -0.15, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -14.5);
    ctx.lineTo(0, -4.5);
    ctx.stroke();

    // Головогрудь (впереди, при y > 0)
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, 4.5, 4.8, 6.0, 0, 0, Math.PI * 2);
    ctx.fill();

    // Глазки: два главных по центру и два маленьких боковых
    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.arc(-1.8, 9.0, 1.35, 0, Math.PI * 2);
    ctx.arc(1.8, 9.0, 1.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(-3.6, 7.6, 0.8, 0, Math.PI * 2);
    ctx.arc(3.6, 7.6, 0.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

module.exports = Spider;