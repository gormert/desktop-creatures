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
    this.margin = options.margin ?? 105;
    this.scareEnterRadius = options.scareEnterRadius ?? 95;
    this.scareExitRadius = options.scareExitRadius ?? 135;
    this.hitRadius = options.hitRadius ?? 48;

    this.cornerWeb = {
      x: 0,
      y: 0,
      reach: 165,
      raysCount: 7,
      arcsCount: 4
    };

    this.homeX = 115;
    this.homeY = 115;

    this.x = this.homeX;
    this.y = this.homeY;
    this.targetX = this.x;
    this.targetY = this.y;
    this.heading = Math.PI * 0.25;
    this.turnRateActual = 0;

    // Длина лап и траектории остаются прежними
    this.legConfigs = [
      { side: -1, hipX: -3.2, hipY: 4.8, forwardPull: 24, spreadOut: 22, seg1: 22.5, seg2: 22.5, stepThreshold: 16.5, stepRate: 7.4, phase: 0.4, freq: 2.6 },
      { side: 1, hipX: 3.2, hipY: 4.8, forwardPull: 24, spreadOut: 22, seg1: 22.5, seg2: 22.5, stepThreshold: 19.2, stepRate: 6.7, phase: 2.3, freq: 2.3 },
      { side: -1, hipX: -3.5, hipY: 1.6, forwardPull: 12, spreadOut: 28, seg1: 21, seg2: 21, stepThreshold: 17.8, stepRate: 7.8, phase: 4.1, freq: 2.9 },
      { side: 1, hipX: 3.5, hipY: 1.6, forwardPull: 12, spreadOut: 28, seg1: 21, seg2: 21, stepThreshold: 15.8, stepRate: 8.2, phase: 1.2, freq: 2.5 },
      { side: -1, hipX: -3.3, hipY: -1.5, forwardPull: -1, spreadOut: 28, seg1: 20.5, seg2: 20.5, stepThreshold: 19.5, stepRate: 6.9, phase: 3.2, freq: 2.1 },
      { side: 1, hipX: 3.3, hipY: -1.5, forwardPull: -1, spreadOut: 28, seg1: 20.5, seg2: 20.5, stepThreshold: 17.2, stepRate: 7.6, phase: 5.0, freq: 2.8 },
      { side: -1, hipX: -2.8, hipY: -4.4, forwardPull: -17, spreadOut: 24, seg1: 23, seg2: 22, stepThreshold: 18.4, stepRate: 7.1, phase: 0.8, freq: 2.2 },
      { side: 1, hipX: 2.8, hipY: -4.4, forwardPull: -17, spreadOut: 24, seg1: 23, seg2: 22, stepThreshold: 20.0, stepRate: 6.5, phase: 2.7, freq: 2.4 }
    ];

    this.legs = this.legConfigs.map((cfg) => {
      const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, 0, 0);
      return {
        footX: ideal.x,
        footY: ideal.y,
        startX: ideal.x,
        startY: ideal.y,
        goalX: ideal.x,
        goalY: ideal.y,
        arcSide: randomBetween(-3.2, 3.2),
        stepping: false,
        stepProgress: 0,
        liftHeight: 0
      };
    });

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

  localToWorld(lx, ly, cx, cy, heading) {
    const rot = heading - Math.PI * 0.5;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    return {
      x: cx + lx * cosR - ly * sinR,
      y: cy + lx * sinR + ly * cosR
    };
  }

  computeIdealFoot(cfg, cx, cy, heading, stridePush = 0, individualOffset = 0) {
    const lx = cfg.hipX + cfg.side * cfg.spreadOut + individualOffset;
    const ly = cfg.hipY + cfg.forwardPull + stridePush + individualOffset * 0.6;
    return this.localToWorld(lx, ly, cx, cy, heading);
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
    const safeH = heightSafe(height, this.margin);
    const nextX = clamp(this.x, this.margin, Math.max(this.margin + 10, width - this.margin));
    const nextY = clamp(this.y, this.margin, safeH);
    const dx = nextX - this.x;
    const dy = nextY - this.y;

    this.homeX = clamp(115, 85, Math.max(85, width * 0.22));
    this.homeY = clamp(115, 85, Math.max(85, height * 0.22));

    this.x = nextX;
    this.y = nextY;
    this.targetX = clamp(this.targetX, this.margin, Math.max(this.margin + 10, width - this.margin));
    this.targetY = clamp(this.targetY, this.margin, safeH);

    if (dx !== 0 || dy !== 0) {
      for (const leg of this.legs) {
        leg.footX += dx;
        leg.footY += dy;
        leg.startX += dx;
        leg.startY += dy;
        leg.goalX += dx;
        leg.goalY += dy;
      }

      if (this.customWeb.active) {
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

  moveToward(destX, destY, speed, dt, boundsWidth, boundsHeight, turnSpeed = 6.8) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const dx = destX - this.x;
    const dy = destY - this.y;
    const dist = Math.hypot(dx, dy);
    const prevHeading = this.heading;

    if (dist > 1.5) {
      const desiredHeading = Math.atan2(dy, dx);
      const diff = normalizeAngle(desiredHeading - this.heading);
      this.heading = normalizeAngle(this.heading + diff * Math.min(1, turnSpeed * dt));

      const step = Math.min(dist, speed * dt);
      this.x = clamp(this.x + (dx / dist) * step, this.margin, boundsWidth - this.margin);
      this.y = clamp(this.y + (dy / dist) * step, this.margin, safeH);
    }

    const deltaAngle = Math.abs(normalizeAngle(this.heading - prevHeading));
    this.turnRateActual = dt > 0 ? deltaAngle / dt : 0;
    return dist;
  }

  updateLegPhysics(dt, speedMag) {
    const speedFactor = clamp(0.7 + speedMag / 130, 0.7, 1.4);
    let airborneCount = this.legs.filter((l) => l.stepping).length;

    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];

      const individualDrift =
        Math.sin(this.time * cfg.freq + cfg.phase) * (speedMag > 2.5 ? 3.8 : 1.9) +
        Math.cos(this.time * (cfg.freq * 0.65) + cfg.phase * 1.5) * 1.4;

      const stridePush = speedMag > 2.5 ? (cfg.forwardPull >= 0 ? 9.0 : -4.2) : 0;
      const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, stridePush, individualDrift);

      if (leg.stepping) {
        leg.stepProgress = Math.min(1, leg.stepProgress + dt * cfg.stepRate * speedFactor);
        const t = leg.stepProgress;
        const smooth = t * t * (3 - 2 * t);
        const curveArc = Math.sin(t * Math.PI) * leg.arcSide;
        const perpX = -Math.sin(this.heading) * curveArc;
        const perpY = Math.cos(this.heading) * curveArc;

        leg.footX = leg.startX + (leg.goalX - leg.startX) * smooth + perpX;
        leg.footY = leg.startY + (leg.goalY - leg.startY) * smooth + perpY;
        leg.liftHeight = Math.sin(t * Math.PI) * (this.state === 'scared' ? 5.8 : 3.6);

        if (leg.stepProgress >= 1) {
          leg.stepping = false;
          leg.stepProgress = 0;
          leg.liftHeight = 0;
          leg.footX = leg.goalX;
          leg.footY = leg.goalY;
          airborneCount = Math.max(0, airborneCount - 1);
        }
      } else {
        const drift = Math.hypot(ideal.x - leg.footX, ideal.y - leg.footY);
        const turnAdjustment = this.turnRateActual > 1.2 ? -2.4 : 0;
        const threshold = Math.max(12.5, cfg.stepThreshold + turnAdjustment);

        if (drift > threshold && airborneCount < 4) {
          leg.stepping = true;
          leg.stepProgress = 0;
          leg.startX = leg.footX;
          leg.startY = leg.footY;
          leg.goalX = ideal.x;
          leg.goalY = ideal.y;
          leg.arcSide = randomBetween(-3.2, 3.2);
          airborneCount += 1;
        }
      }
    }
  }

  update(dt, cursorX, cursorY, boundsWidth, boundsHeight) {
    const oldX = this.x;
    const oldY = this.y;
    const distToCursor = Math.hypot(cursorX - this.x, cursorY - this.y);

    if (this.state !== 'scared' && distToCursor <= this.scareEnterRadius) {
      this.enterState('scared', boundsWidth, boundsHeight);
    } else if (this.state === 'scared' && distToCursor >= this.scareExitRadius) {
      this.enterState(this.previousState || 'home', boundsWidth, boundsHeight);
    }

    const speedMultiplier =
      this.state === 'scared' ? 2.3 : this.state === 'explore' || this.state === 'return_home' ? 1.3 : 1.0;
    this.time += dt * speedMultiplier;
    this.turnRateActual = 0;

    if (this.state === 'home') {
      this.stateTimer -= dt;
      const orbitAngle = this.time * 0.65;
      const desiredX = this.homeX + Math.cos(orbitAngle) * 16;
      const desiredY = this.homeY + Math.sin(orbitAngle) * 16;
      this.moveToward(desiredX, desiredY, 32, dt, boundsWidth, boundsHeight, 6);

      if (this.stateTimer <= 0) {
        this.enterState('explore', boundsWidth, boundsHeight);
      }
    } else if (this.state === 'explore') {
      this.stateTimer -= dt;
      const dist = this.moveToward(this.targetX, this.targetY, 72, dt, boundsWidth, boundsHeight, 7.2);

      if (dist <= 5 || this.stateTimer <= 0) {
        this.enterState('weave', boundsWidth, boundsHeight);
      }
    } else if (this.state === 'weave') {
      this.customWeb.progress = Math.min(1, this.customWeb.progress + dt * 0.14);

      const wp = this.customWeb.waypoints[this.customWeb.waypointIndex];
      if (wp) {
        const dist = this.moveToward(wp.x, wp.y, 38, dt, boundsWidth, boundsHeight, 6.8);
        if (dist <= 6 && this.customWeb.waypointIndex < this.customWeb.waypoints.length - 1) {
          this.customWeb.waypointIndex += 1;
        }
      }

      if (this.customWeb.progress >= 1) {
        this.enterState('return_home', boundsWidth, boundsHeight);
      }
    } else if (this.state === 'return_home') {
      const dist = this.moveToward(this.homeX, this.homeY, 80, dt, boundsWidth, boundsHeight, 7.5);
      if (dist <= 8) {
        this.enterState('home', boundsWidth, boundsHeight);
      }
    } else if (this.state === 'scared') {
      const dist = this.moveToward(this.targetX, this.targetY, 200, dt, boundsWidth, boundsHeight, 12);
      if (dist <= 5) {
        this.pickNextTarget(boundsWidth, boundsHeight);
      }
    }

    const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
    this.updateLegPhysics(dt, speedMag);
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

  solveJoint(hipX, hipY, footX, footY, len1, len2, bendSign) {
    const dx = footX - hipX;
    const dy = footY - hipY;
    const dist = Math.max(4, Math.min(len1 + len2 - 1.5, Math.hypot(dx, dy)));
    const baseAng = Math.atan2(dy, dx);
    const cosA = clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
    const angOffset = Math.acos(cosA) * bendSign;

    return {
      jointX: hipX + Math.cos(baseAng + angOffset) * len1,
      jointY: hipY + Math.sin(baseAng + angOffset) * len1
    };
  }

  draw(ctx) {
    this.drawWeb(ctx);

    let bodyColor = '#1a1a22';
    let legColor = '#323242';
    let tipColor = '#4a4a61';
    let highlightColor = 'rgba(255, 255, 255, 0.22)';
    let eyeColor = '#f4f4fa';
    let softGlowRgb = '210, 214, 240';

    if (this.state === 'scared') {
      bodyColor = '#593122';
      legColor = '#7d442f';
      tipColor = '#9c5940';
      highlightColor = 'rgba(255, 195, 150, 0.26)';
      eyeColor = '#ffe5cc';
      softGlowRgb = '255, 185, 145';
    } else if (this.state === 'weave') {
      bodyColor = '#222f3f';
      legColor = '#344961';
      tipColor = '#4b688a';
      highlightColor = 'rgba(175, 215, 255, 0.26)';
      eyeColor = '#dceeff';
      softGlowRgb = '165, 210, 255';
    }
    if (this.isClicked) {
      bodyColor = '#a83434';
      legColor = '#c94949';
      tipColor = '#e06767';
      highlightColor = 'rgba(255, 180, 180, 0.3)';
      eyeColor = '#fff0f0';
      softGlowRgb = '255, 120, 120';
    }

    // Уменьшенная мягкая аура вокруг тельца без чёткого контура
    const auraR = 17;
    ctx.save();
    const auraGrad = ctx.createRadialGradient(this.x, this.y, 1.5, this.x, this.y, auraR);
    auraGrad.addColorStop(0, `rgba(${softGlowRgb}, 0.14)`);
    auraGrad.addColorStop(0.6, `rgba(${softGlowRgb}, 0.04)`);
    auraGrad.addColorStop(1, `rgba(${softGlowRgb}, 0)`);
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(this.x, this.y, auraR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 1. Длинные тонкие лапки (длина без изменений)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];
      const hipWorld = this.localToWorld(cfg.hipX, cfg.hipY, this.x, this.y, this.heading);
      const liftedFootX = leg.footX;
      const liftedFootY = leg.footY - leg.liftHeight;
      const bendSign = cfg.side === 1 ? -1 : 1;
      const joint = this.solveJoint(hipWorld.x, hipWorld.y, liftedFootX, liftedFootY, cfg.seg1, cfg.seg2, bendSign);

      ctx.strokeStyle = legColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(hipWorld.x, hipWorld.y);
      ctx.quadraticCurveTo(
        (hipWorld.x + joint.jointX) * 0.5,
        (hipWorld.y + joint.jointY) * 0.5 - 1.2,
        joint.jointX,
        joint.jointY
      );
      ctx.lineTo(liftedFootX, liftedFootY);
      ctx.stroke();

      const tipStartX = joint.jointX + (liftedFootX - joint.jointX) * 0.72;
      const tipStartY = joint.jointY + (liftedFootY - joint.jointY) * 0.72;
      ctx.strokeStyle = tipColor;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(tipStartX, tipStartY);
      ctx.lineTo(liftedFootX, liftedFootY);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Уменьшенное тельце Домовика
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.heading - Math.PI * 0.5);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = tipColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-1.4, 7.6);
    ctx.lineTo(-2.2, 10.0);
    ctx.moveTo(1.4, 7.6);
    ctx.lineTo(2.2, 10.0);
    ctx.stroke();

    const abdGrad = ctx.createRadialGradient(-1.1, -8.4, 1.0, 0, -7.0, 9.2);
    abdGrad.addColorStop(0, tipColor);
    abdGrad.addColorStop(0.55, bodyColor);
    abdGrad.addColorStop(1, '#111116');

    ctx.fillStyle = abdGrad;
    ctx.beginPath();
    ctx.ellipse(0, -7.0, 4.9, 8.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = highlightColor;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(-0.9, -7.8, 2.1, 4.4, -0.15, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -11.4);
    ctx.lineTo(0, -3.6);
    ctx.stroke();

    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, 3.6, 3.8, 4.7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.arc(-1.4, 7.2, 1.1, 0, Math.PI * 2);
    ctx.arc(1.4, 7.2, 1.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(-2.8, 6.0, 0.7, 0, Math.PI * 2);
    ctx.arc(2.8, 6.0, 0.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

module.exports = Spider;