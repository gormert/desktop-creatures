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

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

function lerpHexColor(hexA, hexB, t) {
  const k = clamp(t, 0, 1);
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const r = Math.round(a.r + (b.r - a.r) * k);
  const g = Math.round(a.g + (b.g - a.g) * k);
  const bl = Math.round(a.b + (b.b - a.b) * k);
  return `rgb(${r}, ${g}, ${bl})`;
}

function lerpRgbColor(rgbA, rgbB, t) {
  const k = clamp(t, 0, 1);
  const parse = (str) => {
    if (str.startsWith('#')) {
      const { r, g, b } = hexToRgb(str);
      return [r, g, b];
    }
    return str.match(/\d+/g).map(Number);
  };
  const [r1, g1, b1] = parse(rgbA);
  const [r2, g2, b2] = parse(rgbB);
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const b = Math.round(b1 + (b2 - b1) * k);
  return `rgb(${r}, ${g}, ${b})`;
}

class RealisticSpider {
  constructor(options = {}) {
    this.id = 'realistic_spider';
    this.margin = options.margin ?? 105;
    this.aggroRadius = options.aggroRadius ?? 135;
    this.deaggroRadius = options.deaggroRadius ?? 190;
    this.standoffDistance = options.standoffDistance ?? 72;
    this.hitRadius = options.hitRadius ?? 50;

    this.x = 640;
    this.y = 340;
    this.targetX = this.x;
    this.targetY = this.y;
    this.heading = -Math.PI * 0.35;
    this.turnRateActual = 0;

    this.legConfigs = [
      { side: -1, hipX: -4.2, hipY: 7.5, forwardPull: 28, spreadOut: 16, seg1: 22, seg2: 21, stepThreshold: 14.5, stepRate: 8.8, phase: 0.2, freq: 3.1, isFront: true },
      { side: 1, hipX: 4.2, hipY: 7.5, forwardPull: 28, spreadOut: 16, seg1: 22, seg2: 21, stepThreshold: 17.5, stepRate: 7.6, phase: 2.1, freq: 2.7, isFront: true },
      { side: -1, hipX: -4.8, hipY: 3.5, forwardPull: 16, spreadOut: 24, seg1: 19, seg2: 18, stepThreshold: 16.0, stepRate: 8.2, phase: 4.3, freq: 3.5, isFront: true },
      { side: 1, hipX: 4.8, hipY: 3.5, forwardPull: 16, spreadOut: 24, seg1: 19, seg2: 18, stepThreshold: 13.8, stepRate: 9.2, phase: 1.1, freq: 2.9, isFront: true },
      { side: -1, hipX: -4.6, hipY: -1.5, forwardPull: 2, spreadOut: 25, seg1: 18, seg2: 17, stepThreshold: 18.2, stepRate: 7.4, phase: 3.4, freq: 2.4, isFront: false },
      { side: 1, hipX: 4.6, hipY: -1.5, forwardPull: 2, spreadOut: 25, seg1: 18, seg2: 17, stepThreshold: 15.2, stepRate: 8.5, phase: 5.2, freq: 3.3, isFront: false },
      { side: -1, hipX: -3.8, hipY: -5.8, forwardPull: -16, spreadOut: 22, seg1: 21, seg2: 19, stepThreshold: 16.8, stepRate: 7.9, phase: 0.9, freq: 2.6, isFront: false },
      { side: 1, hipX: 3.8, hipY: -5.8, forwardPull: -16, spreadOut: 22, seg1: 21, seg2: 19, stepThreshold: 19.0, stepRate: 7.1, phase: 2.8, freq: 3.0, isFront: false }
    ];

    this.legs = this.legConfigs.map((cfg) => {
      const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, 0, 0, 0);
      return {
        footX: ideal.x,
        footY: ideal.y,
        startX: ideal.x,
        startY: ideal.y,
        goalX: ideal.x,
        goalY: ideal.y,
        arcSide: randomBetween(-3.5, 3.5),
        stepping: false,
        stepProgress: 0,
        liftHeight: 0
      };
    });

    this.web = {
      active: false,
      centerX: this.x,
      centerY: this.y,
      progress: 0,
      threads: [],
      waypoints: [],
      waypointIndex: 0
    };

    this.preyMoth = null;
    this.activeCocoon = null;
    this.cocoons = [];
    this.lastDamageMarks = null;
    this.huntColorBlend = 0;

    this.state = 'prowl';
    this.previousState = 'prowl';
    this.stateTimer = 2.6;

    this.lockedSpotX = null;
    this.lockedSpotY = null;
    this.weightShift = 0;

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

  computeIdealFoot(cfg, cx, cy, heading, stridePush = 0, shiftAmount = 0, individualOffset = 0) {
    const sideShift = cfg.side === 1 ? -shiftAmount * 3.2 : shiftAmount * 3.2;
    const lx = cfg.hipX + cfg.side * (cfg.spreadOut + sideShift) + individualOffset;
    const ly = cfg.hipY + cfg.forwardPull + stridePush + individualOffset * 0.65;
    return this.localToWorld(lx, ly, cx, cy, heading);
  }

  attackMoth(moth) {
    if (!moth || moth.state === 'cocooned') return;
    this.preyMoth = moth;
    if (typeof moth.markTargeted === 'function') {
      moth.markTargeted();
    }
    this.state = 'hunt_moth';
  }

  clearWebs() {
    this.web.active = false;
    this.web.progress = 0;
    this.web.threads = [];
    this.web.waypoints = [];
    this.web.waypointIndex = 0;

    for (const c of this.cocoons) {
      if (c.moth) {
        c.moth.state = 'eliminated';
        c.moth.opacity = 0;
        c.moth.cocoonProgress = 0;
      }
    }
    this.cocoons = [];
    this.activeCocoon = null;

    if (this.preyMoth) {
      if (this.preyMoth.state === 'cocooned') {
        this.preyMoth.state = 'eliminated';
        this.preyMoth.opacity = 0;
      } else if (this.preyMoth.state === 'targeted') {
        this.preyMoth.state = 'flutter';
      }
      this.preyMoth = null;
    }

    if (this.state === 'weave' || this.state === 'hunt_moth' || this.state === 'wrap_cocoon') {
      this.enterState('prowl', window.innerWidth, window.innerHeight);
    }
  }

  resize(width, height) {
    const safeH = heightSafe(height, this.margin);
    const nextX = clamp(this.x, this.margin, Math.max(this.margin + 10, width - this.margin));
    const nextY = clamp(this.y, this.margin, safeH);
    const dx = nextX - this.x;
    const dy = nextY - this.y;

    this.x = nextX;
    this.y = nextY;
    this.targetX = clamp(this.targetX, this.margin, Math.max(this.margin + 20, width - this.margin));
    this.targetY = clamp(this.targetY, this.margin, safeH);

    if (this.lockedSpotX !== null && this.lockedSpotY !== null) {
      this.lockedSpotX = clamp(this.lockedSpotX, this.margin, Math.max(this.margin + 20, width - this.margin));
      this.lockedSpotY = clamp(this.lockedSpotY, this.margin, safeH);
    }

    if (dx !== 0 || dy !== 0) {
      for (const leg of this.legs) {
        leg.footX += dx;
        leg.footY += dy;
        leg.startX += dx;
        leg.startY += dy;
        leg.goalX += dx;
        leg.goalY += dy;
      }

      if (this.web.active) {
        this.web.centerX += dx;
        this.web.centerY += dy;
        for (const th of this.web.threads) {
          th.x1 += dx;
          th.y1 += dy;
          th.x2 += dx;
          th.y2 += dy;
          if (th.cx !== undefined) {
            th.cx += dx;
            th.cy += dy;
          }
        }
        for (const wp of this.web.waypoints) {
          wp.x += dx;
          wp.y += dy;
        }
      }

      for (const c of this.cocoons) {
        c.x += dx;
        c.y += dy;
        if (c.moth) {
          c.moth.x = c.x;
          c.moth.y = c.y;
        }
      }
    }
  }

  isPointNear(px, py) {
    return Math.hypot(px - this.x, py - this.y) <= this.hitRadius;
  }

  toggleClicked() {
    this.isClicked = !this.isClicked;
    if (this.isClicked) {
      this.enterState('grab_stance', window.innerWidth, window.innerHeight);
    }
  }

  pickNextTarget(boundsWidth, boundsHeight) {
    const safeH = heightSafe(boundsHeight, this.margin);
    this.targetX = randomBetween(this.margin, Math.max(this.margin + 20, boundsWidth - this.margin));
    this.targetY = randomBetween(this.margin, safeH);
  }

  buildPredatorWeb(boundsWidth, boundsHeight) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const cx = clamp(this.x, this.margin, Math.max(this.margin + 20, boundsWidth - this.margin));
    const cy = clamp(this.y, this.margin, safeH);

    const styles = ['predator_net', 'tripwire_fang', 'asym_web'];
    const style = styles[Math.floor(Math.random() * styles.length)];
    const baseRot = randomBetween(0, Math.PI * 2);

    const rotLocal = (lx, ly) => {
      const cosA = Math.cos(baseRot);
      const sinA = Math.sin(baseRot);
      return {
        x: clamp(cx + lx * cosA - ly * sinA, this.margin, boundsWidth - this.margin),
        y: clamp(cy + lx * sinA + ly * cosA, this.margin, safeH)
      };
    };

    const anchors = [];
    const threads = [];

    if (style === 'predator_net') {
      const anchorCount = 6 + Math.floor(Math.random() * 3);
      for (let i = 0; i < anchorCount; i += 1) {
        const angle = baseRot + (Math.PI * 2 * i) / anchorCount + randomBetween(-0.2, 0.2);
        const dist = randomBetween(64, 106);
        const ax = clamp(cx + Math.cos(angle) * dist, this.margin, boundsWidth - this.margin);
        const ay = clamp(cy + Math.sin(angle) * dist, this.margin, safeH);
        anchors.push({ x: ax, y: ay });

        threads.push({
          x1: cx,
          y1: cy,
          cx: (cx + ax) * 0.5 + randomBetween(-6, 6),
          cy: (cy + ay) * 0.5 + 3,
          x2: ax,
          y2: ay,
          appearAt: (i / anchorCount) * 0.36,
          alpha: 0.45,
          width: 0.8
        });
      }

      for (let i = 0; i < anchors.length; i += 1) {
        const a = anchors[i];
        const next = anchors[(i + 1) % anchors.length];
        if (!(i === 2 && anchors.length >= 7)) {
          threads.push({
            x1: a.x,
            y1: a.y,
            cx: (a.x + next.x) * 0.5,
            cy: (a.y + next.y) * 0.5 + 5,
            x2: next.x,
            y2: next.y,
            appearAt: 0.36 + (i / anchorCount) * 0.34,
            alpha: 0.36,
            width: 0.75
          });
        }

        if (i % 2 === 0) {
          const across = anchors[(i + 2) % anchors.length];
          threads.push({
            x1: a.x,
            y1: a.y,
            cx: cx + randomBetween(-8, 8),
            cy: cy + randomBetween(-4, 8),
            x2: across.x,
            y2: across.y,
            appearAt: 0.55 + (i / anchorCount) * 0.35,
            alpha: 0.3,
            width: 0.7
          });
        }
      }
    } else if (style === 'tripwire_fang') {
      const rawPoints = [
        rotLocal(-88, -32),
        rotLocal(-34, -68),
        rotLocal(28, -48),
        rotLocal(92, -16),
        rotLocal(54, 46),
        rotLocal(-6, 76),
        rotLocal(-68, 42)
      ];

      for (let i = 0; i < rawPoints.length; i += 1) {
        anchors.push(rawPoints[i]);
        const p1 = rawPoints[i];
        const p2 = rawPoints[(i + 1) % rawPoints.length];
        threads.push({
          x1: p1.x,
          y1: p1.y,
          cx: (p1.x + p2.x) * 0.5,
          cy: (p1.y + p2.y) * 0.5,
          x2: p2.x,
          y2: p2.y,
          appearAt: (i / rawPoints.length) * 0.42,
          alpha: 0.44,
          width: 0.82
        });
      }

      const snareHub = rotLocal(-12, 6);
      for (let i = 0; i < rawPoints.length; i += 2) {
        const pt = rawPoints[i];
        threads.push({
          x1: snareHub.x,
          y1: snareHub.y,
          cx: (snareHub.x + pt.x) * 0.5,
          cy: (snareHub.y + pt.y) * 0.5,
          x2: pt.x,
          y2: pt.y,
          appearAt: 0.35 + (i / rawPoints.length) * 0.4,
          alpha: 0.34,
          width: 0.72
        });
      }

      const innerIdx = [0, 2, 4, 6];
      for (let j = 0; j < innerIdx.length; j += 1) {
        const a = rawPoints[innerIdx[j]];
        const b = rawPoints[innerIdx[(j + 1) % innerIdx.length]];
        threads.push({
          x1: a.x,
          y1: a.y,
          cx: (a.x + b.x) * 0.5,
          cy: (a.y + b.y) * 0.5,
          x2: b.x,
          y2: b.y,
          appearAt: 0.55 + j * 0.1,
          alpha: 0.28,
          width: 0.68
        });
      }
    } else {
      const spine = [
        rotLocal(-104, -24),
        rotLocal(-42, -38),
        rotLocal(22, -26),
        rotLocal(98, 14)
      ];
      const lower = [
        rotLocal(-78, 36),
        rotLocal(-18, 56),
        rotLocal(48, 48),
        rotLocal(84, 34)
      ];

      for (let i = 0; i < spine.length; i += 1) {
        anchors.push(spine[i], lower[i]);

        if (i < spine.length - 1) {
          threads.push({
            x1: spine[i].x,
            y1: spine[i].y,
            cx: (spine[i].x + spine[i + 1].x) * 0.5,
            cy: (spine[i].y + spine[i + 1].y) * 0.5 - 5,
            x2: spine[i + 1].x,
            y2: spine[i + 1].y,
            appearAt: i * 0.12,
            alpha: 0.44,
            width: 0.85
          });

          threads.push({
            x1: lower[i].x,
            y1: lower[i].y,
            cx: (lower[i].x + lower[i + 1].x) * 0.5,
            cy: (lower[i].y + lower[i + 1].y) * 0.5 + 7,
            x2: lower[i + 1].x,
            y2: lower[i + 1].y,
            appearAt: 0.16 + i * 0.12,
            alpha: 0.36,
            width: 0.75
          });
        }

        threads.push({
          x1: spine[i].x,
          y1: spine[i].y,
          cx: (spine[i].x + lower[i].x) * 0.5 + 4,
          cy: (spine[i].y + lower[i].y) * 0.5,
          x2: lower[i].x,
          y2: lower[i].y,
          appearAt: 0.34 + i * 0.11,
          alpha: 0.32,
          width: 0.72
        });

        if (i < spine.length - 1) {
          threads.push({
            x1: spine[i].x,
            y1: spine[i].y,
            cx: (spine[i].x + lower[i + 1].x) * 0.5,
            cy: (spine[i].y + lower[i + 1].y) * 0.5,
            x2: lower[i + 1].x,
            y2: lower[i + 1].y,
            appearAt: 0.5 + i * 0.12,
            alpha: 0.25,
            width: 0.68
          });
        }
      }
    }

    this.web.active = true;
    this.web.centerX = cx;
    this.web.centerY = cy;
    this.web.progress = 0;
    this.web.threads = threads;
    this.web.waypoints = anchors;
    this.web.waypointIndex = 0;
  }

  lockSpotNearCursor(cursorX, cursorY, boundsWidth, boundsHeight) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const cx = clamp(cursorX, this.margin, Math.max(this.margin + 20, boundsWidth - this.margin));
    const cy = clamp(cursorY, this.margin, safeH);
    const awayAngle = Math.atan2(this.y - cy, this.x - cx);
    this.lockedSpotX = clamp(
      cx + Math.cos(awayAngle) * this.standoffDistance,
      this.margin,
      Math.max(this.margin + 20, boundsWidth - this.margin)
    );
    this.lockedSpotY = clamp(cy + Math.sin(awayAngle) * this.standoffDistance, this.margin, safeH);
  }

  enterState(nextState, boundsWidth, boundsHeight, cursorX = null, cursorY = null) {
    if (
      nextState !== 'approach_cursor' &&
      nextState !== 'grab_stance' &&
      nextState !== 'hunt_moth' &&
      nextState !== 'wrap_cocoon'
    ) {
      this.previousState = nextState;
      this.lockedSpotX = null;
      this.lockedSpotY = null;
    }
    this.state = nextState;

    if (nextState === 'prowl') {
      this.pickNextTarget(boundsWidth, boundsHeight);
      this.stateTimer = randomBetween(2.4, 4.2);
    } else if (nextState === 'weave') {
      this.buildPredatorWeb(boundsWidth, boundsHeight);
    } else if (nextState === 'approach_cursor') {
      if (cursorX !== null && cursorY !== null) {
        this.lockSpotNearCursor(cursorX, cursorY, boundsWidth, boundsHeight);
      }
    } else if (nextState === 'grab_stance') {
      if (this.lockedSpotX === null || this.lockedSpotY === null) {
        if (cursorX !== null && cursorY !== null) {
          this.lockSpotNearCursor(cursorX, cursorY, boundsWidth, boundsHeight);
        } else {
          this.lockedSpotX = this.x;
          this.lockedSpotY = this.y;
        }
      }
    }
  }

  turnTowardAngle(desiredHeading, turnSpeed, dt) {
    const prevHeading = this.heading;
    const diff = normalizeAngle(desiredHeading - this.heading);
    this.heading = normalizeAngle(this.heading + diff * Math.min(1, turnSpeed * dt));
    const deltaAngle = Math.abs(normalizeAngle(this.heading - prevHeading));
    this.turnRateActual = dt > 0 ? deltaAngle / dt : 0;
  }

  moveToward(destX, destY, speed, dt, boundsWidth, boundsHeight, turnSpeed = 9.0) {
    const safeH = heightSafe(boundsHeight, this.margin);
    const dx = destX - this.x;
    const dy = destY - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 1.5) {
      const desiredHeading = Math.atan2(dy, dx);
      this.turnTowardAngle(desiredHeading, turnSpeed, dt);

      const step = Math.min(dist, speed * dt);
      this.x = clamp(this.x + (dx / dist) * step, this.margin, boundsWidth - this.margin);
      this.y = clamp(this.y + (dy / dist) * step, this.margin, safeH);
    } else {
      this.turnRateActual = 0;
    }

    return dist;
  }

  updateLegPhysics(dt, speedMag, isGrabStance = false) {
    const speedFactor = isGrabStance ? 0.85 : clamp(0.75 + speedMag / 140, 0.75, 1.45);
    let airborneCount = this.legs.filter((l) => l.stepping).length;

    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];

      const individualDrift =
        Math.sin(this.time * cfg.freq + cfg.phase) * (speedMag > 3 ? 4.2 : 2.1) +
        Math.cos(this.time * (cfg.freq * 0.63) + cfg.phase * 1.7) * 1.6;

      const stridePush = speedMag > 3 ? (cfg.isFront ? 9.5 : -4.5) : 0;
      const ideal = this.computeIdealFoot(
        cfg,
        this.x,
        this.y,
        this.heading,
        stridePush,
        this.weightShift,
        individualDrift
      );

      if (leg.stepping) {
        leg.stepProgress = Math.min(1, leg.stepProgress + dt * cfg.stepRate * speedFactor);
        const t = leg.stepProgress;
        const smooth = t * t * (3 - 2 * t);
        const curveArc = Math.sin(t * Math.PI) * leg.arcSide;
        const perpX = -Math.sin(this.heading) * curveArc;
        const perpY = Math.cos(this.heading) * curveArc;

        leg.footX = leg.startX + (leg.goalX - leg.startX) * smooth + perpX;
        leg.footY = leg.startY + (leg.goalY - leg.startY) * smooth + perpY;
        leg.liftHeight = Math.sin(t * Math.PI) * (isGrabStance && cfg.isFront ? 6.5 : 4.6);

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
        const turnAdjustment = this.turnRateActual > 1.3 ? -2.5 : 0;
        const threshold = Math.max(10.5, cfg.stepThreshold + turnAdjustment);

        if (drift > threshold && airborneCount < 4) {
          leg.stepping = true;
          leg.stepProgress = 0;
          leg.startX = leg.footX;
          leg.startY = leg.footY;
          leg.goalX = ideal.x;
          leg.goalY = ideal.y;
          leg.arcSide = randomBetween(-3.8, 3.8) * (cfg.isFront ? 1.2 : 0.85);
          airborneCount += 1;
        }
      }
    }
  }

  updateCocoons(dt, boundsWidth, boundsHeight) {
    for (let i = this.cocoons.length - 1; i >= 0; i -= 1) {
      const c = this.cocoons[i];

      if (c.wrapping) {
        c.weaveProgress = Math.min(1, c.weaveProgress + dt * 0.45);
        if (c.moth) {
          c.moth.x = c.x;
          c.moth.y = c.y;
          c.moth.cocoonProgress = c.weaveProgress;
        }
        if (c.weaveProgress >= 1) {
          c.wrapping = false;
          c.fading = true;
          if (this.activeCocoon === c) {
            this.activeCocoon = null;
          }
          if (this.state === 'wrap_cocoon') {
            this.enterState('prowl', boundsWidth, boundsHeight);
          }
        }
        continue;
      }

      if (c.fading) {
        c.holdTimer = Math.max(0, c.holdTimer - dt);
        if (c.holdTimer <= 0) {
          c.alpha = Math.max(0, c.alpha - dt * 0.16);
          if (c.moth) {
            c.moth.x = c.x;
            c.moth.y = c.y;
            c.moth.opacity = c.alpha;
          }
          if (c.alpha <= 0.01) {
            if (c.moth) {
              c.moth.opacity = 1;
              c.moth.state = 'flutter';
              c.moth.cocoonProgress = 0;
              c.moth.reset(boundsWidth, boundsHeight, true);
            }
            this.cocoons.splice(i, 1);
          }
        }
      }
    }
  }

  update(dt, cursorX, cursorY, boundsWidth, boundsHeight, context = {}) {
    if (Array.isArray(context.damageMarks)) {
      this.lastDamageMarks = context.damageMarks;
    }

    const oldX = this.x;
    const oldY = this.y;
    const hasValidCursor = cursorX > -5000 && cursorY > -5000;
    const distToCursor = hasValidCursor ? Math.hypot(cursorX - this.x, cursorY - this.y) : Infinity;

    if (
      (this.state === 'prowl' || this.state === 'weave') &&
      hasValidCursor &&
      distToCursor <= this.aggroRadius
    ) {
      this.enterState('approach_cursor', boundsWidth, boundsHeight, cursorX, cursorY);
    } else if (
      (this.state === 'approach_cursor' || this.state === 'grab_stance') &&
      !this.isClicked &&
      (!hasValidCursor || distToCursor >= this.deaggroRadius)
    ) {
      this.enterState(this.previousState || 'prowl', boundsWidth, boundsHeight);
    }

    const targetHuntBlend = this.state === 'hunt_moth' ? 1 : 0;
    this.huntColorBlend += (targetHuntBlend - this.huntColorBlend) * Math.min(1, dt * 6.5);

    const speedMult =
      this.state === 'hunt_moth' ? 2.0 : this.state === 'approach_cursor' ? 1.8 : this.state === 'grab_stance' ? 1.5 : 1.35;
    this.time += dt * speedMult;
    this.turnRateActual = 0;

    let isGrabStance = false;

    if (this.state === 'hunt_moth') {
      if (!this.preyMoth || this.preyMoth.state === 'cocooned') {
        this.preyMoth = null;
        this.enterState('prowl', boundsWidth, boundsHeight);
      } else {
        const distToMoth = this.moveToward(this.preyMoth.x, this.preyMoth.y, 195, dt, boundsWidth, boundsHeight, 14);
        this.weightShift = Math.sin(this.time * 6) * 0.25;
        if (distToMoth <= 24) {
          const frontSpot = this.localToWorld(0, 18, this.x, this.y, this.heading);
          this.preyMoth.startCocoon(this.lastDamageMarks);
          const newCocoon = {
            x: clamp(frontSpot.x, this.margin * 0.5, boundsWidth - this.margin * 0.5),
            y: clamp(frontSpot.y, this.margin * 0.5, heightSafe(boundsHeight, this.margin * 0.5)),
            radius: 12,
            alpha: 0.95,
            weaveProgress: 0,
            wrapping: true,
            fading: false,
            holdTimer: 2.2,
            moth: this.preyMoth
          };
          newCocoon.moth.x = newCocoon.x;
          newCocoon.moth.y = newCocoon.y;
          this.cocoons.push(newCocoon);
          this.activeCocoon = newCocoon;
          this.preyMoth = null;
          this.state = 'wrap_cocoon';
        }
      }
    } else if (this.state === 'wrap_cocoon') {
      isGrabStance = true;
      this.weightShift = Math.sin(this.time * 5.5) * 0.45;
      if (this.activeCocoon && this.activeCocoon.wrapping) {
        const frontSpot = this.localToWorld(0, 18, this.x, this.y, this.heading);
        this.activeCocoon.x = frontSpot.x;
        this.activeCocoon.y = frontSpot.y;
        this.turnTowardAngle(
          Math.atan2(this.activeCocoon.y - this.y, this.activeCocoon.x - this.x),
          10,
          dt
        );
      } else {
        this.enterState('prowl', boundsWidth, boundsHeight);
      }
    } else if (this.state === 'approach_cursor') {
      const spotX = this.lockedSpotX ?? this.x;
      const spotY = this.lockedSpotY ?? this.y;
      const distToSpot = this.moveToward(spotX, spotY, 175, dt, boundsWidth, boundsHeight, 14);
      this.weightShift = Math.sin(this.time * 5) * 0.35;

      if (distToSpot <= 5) {
        this.x = spotX;
        this.y = spotY;
        this.enterState('grab_stance', boundsWidth, boundsHeight, cursorX, cursorY);
      }
    } else if (this.state === 'grab_stance') {
      isGrabStance = true;
      if (this.lockedSpotX !== null && this.lockedSpotY !== null) {
        this.x = this.lockedSpotX;
        this.y = this.lockedSpotY;
      }

      this.weightShift = Math.sin(this.time * 3.8);

      if (hasValidCursor) {
        const angleToCursor = Math.atan2(cursorY - this.y, cursorX - this.x);
        this.turnTowardAngle(angleToCursor + this.weightShift * 0.14, 12, dt);
      }
    } else if (this.state === 'prowl') {
      this.weightShift = Math.sin(this.time * 2.5) * 0.2;
      this.stateTimer -= dt;
      const dist = this.moveToward(this.targetX, this.targetY, 102, dt, boundsWidth, boundsHeight, 9.5);

      if (dist <= 7 || this.stateTimer <= 0) {
        this.enterState(Math.random() < 0.45 ? 'weave' : 'prowl', boundsWidth, boundsHeight);
        if (this.state === 'prowl') {
          this.pickNextTarget(boundsWidth, boundsHeight);
          this.stateTimer = randomBetween(2.2, 3.8);
        }
      }
    } else if (this.state === 'weave') {
      this.weightShift = Math.sin(this.time * 2.2) * 0.15;
      this.web.progress = Math.min(1, this.web.progress + dt * 0.14);
      const wp = this.web.waypoints[this.web.waypointIndex];
      if (wp) {
        const dist = this.moveToward(wp.x, wp.y, 44, dt, boundsWidth, boundsHeight, 8.5);
        if (dist <= 6 && this.web.waypointIndex < this.web.waypoints.length - 1) {
          this.web.waypointIndex += 1;
        }
      }

      if (this.web.progress >= 1) {
        this.enterState('prowl', boundsWidth, boundsHeight);
      }
    }

    this.updateCocoons(dt, boundsWidth, boundsHeight);

    const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
    this.updateLegPhysics(dt, speedMag, isGrabStance);
  }

  drawCocoonsAndWebs(ctx) {
    for (const c of this.cocoons) {
      if (!c || c.alpha <= 0.01) continue;
      const netRadius = 48 * Math.max(0.2, c.weaveProgress);

      ctx.save();
      ctx.globalAlpha = c.alpha;

      if (c.weaveProgress > 0.05) {
        const spokes = 7;
        ctx.strokeStyle = `rgba(242, 246, 252, ${0.42 * c.weaveProgress})`;
        ctx.lineWidth = 0.85;
        for (let i = 0; i < spokes; i += 1) {
          const a = (Math.PI * 2 * i) / spokes + 0.25;
          ctx.beginPath();
          ctx.moveTo(c.x, c.y);
          ctx.lineTo(c.x + Math.cos(a) * netRadius, c.y + Math.sin(a) * netRadius);
          ctx.stroke();
        }

        for (let ring = 1; ring <= 2; ring += 1) {
          const r = netRadius * (ring * 0.48);
          ctx.strokeStyle = `rgba(235, 240, 250, ${0.32 * c.weaveProgress})`;
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          for (let i = 0; i <= spokes; i += 1) {
            const a = (Math.PI * 2 * (i % spokes)) / spokes + 0.25;
            const px = c.x + Math.cos(a) * r;
            const py = c.y + Math.sin(a) * r + 2 * ring;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      }

      ctx.fillStyle = 'rgba(226, 224, 234, 0.9)';
      ctx.strokeStyle = 'rgba(128, 122, 148, 0.8)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.radius * 0.72, c.radius * 1.05, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  drawWeb(ctx) {
    if (!this.web.active || this.web.progress <= 0) return;

    ctx.save();
    ctx.lineCap = 'round';

    for (const th of this.web.threads) {
      if (this.web.progress <= th.appearAt) continue;
      const localT = clamp((this.web.progress - th.appearAt) / 0.24, 0, 1);
      const steps = 10;
      const maxStep = Math.max(1, Math.floor(steps * localT));

      ctx.strokeStyle = `rgba(244, 247, 252, ${th.alpha * localT})`;
      ctx.lineWidth = th.width;
      ctx.beginPath();

      for (let s = 0; s <= maxStep; s += 1) {
        const t = s / steps;
        const inv = 1 - t;
        const px = inv * inv * th.x1 + 2 * inv * t * th.cx + t * t * th.x2;
        const py = inv * inv * th.y1 + 2 * inv * t * th.cy + t * t * th.y2;
        if (s === 0) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
    }

    if (this.state === 'weave' && this.web.progress < 1) {
      const spinnerPos = this.localToWorld(0, -14, this.x, this.y, this.heading);
      const wp = this.web.waypoints[this.web.waypointIndex] || { x: this.web.centerX, y: this.web.centerY };

      ctx.strokeStyle = 'rgba(248, 250, 255, 0.78)';
      ctx.lineWidth = 0.75;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(spinnerPos.x, spinnerPos.y);
      ctx.lineTo(wp.x, wp.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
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
    this.drawCocoonsAndWebs(ctx);

    const isGrab = this.state === 'grab_stance' || this.state === 'wrap_cocoon' || this.isClicked;
    const colorBlend = 0.5 + 0.5 * Math.sin(this.time * 1.35);
    const naturalPrimary = lerpHexColor('#d9ff1a', '#2bff66', colorBlend);
    const naturalSecondary = lerpHexColor('#a6eb0c', '#12d652', colorBlend);
    const huntPrimary = lerpHexColor('#ffae2b', '#ff6200', colorBlend);
    const huntSecondary = lerpHexColor('#eb7609', '#c73e00', colorBlend);
    const acidPrimary = lerpRgbColor(naturalPrimary, huntPrimary, this.huntColorBlend);
    const acidSecondary = lerpRgbColor(naturalSecondary, huntSecondary, this.huntColorBlend);
    const veinBlack = '#08090a';
    const bodyBase = '#111412';

    const auraCenter = this.localToWorld(this.weightShift * 4, -2, this.x, this.y, this.heading);
    const auraRadius = 26;
    ctx.save();
    const auraGrad = ctx.createRadialGradient(
      auraCenter.x,
      auraCenter.y,
      2,
      auraCenter.x,
      auraCenter.y,
      auraRadius
    );
    auraGrad.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
    auraGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.09)');
    auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(auraCenter.x, auraCenter.y, auraRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];
      const hipWorld = this.localToWorld(cfg.hipX, cfg.hipY, this.x, this.y, this.heading);

      let targetFootX = leg.footX;
      let targetFootY = leg.footY - leg.liftHeight;

      if (isGrab && cfg.isFront) {
        const reachPulse = Math.sin(this.time * 7.5 + cfg.phase);
        const grabForward = this.localToWorld(
          cfg.side * (cfg.spreadOut + 2 + reachPulse * 4),
          cfg.forwardPull + 7 + reachPulse * 5,
          this.x,
          this.y,
          this.heading
        );
        const grabLift = Math.max(0, Math.cos(this.time * 7.5 + cfg.phase)) * 6.5;
        targetFootX = grabForward.x;
        targetFootY = grabForward.y - grabLift;
      }

      const bendSign = cfg.side === 1 ? -1 : 1;
      const joint = this.solveJoint(
        hipWorld.x,
        hipWorld.y,
        targetFootX,
        targetFootY,
        cfg.seg1,
        cfg.seg2,
        bendSign
      );

      ctx.strokeStyle = veinBlack;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(hipWorld.x, hipWorld.y);
      ctx.lineTo(joint.jointX, joint.jointY);
      ctx.lineTo(targetFootX, targetFootY);
      ctx.stroke();

      ctx.strokeStyle = acidPrimary;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(hipWorld.x, hipWorld.y);
      ctx.lineTo(joint.jointX, joint.jointY);
      ctx.stroke();

      ctx.strokeStyle = veinBlack;
      ctx.lineWidth = 0.9;
      const mid1X = (hipWorld.x + joint.jointX) * 0.5;
      const mid1Y = (hipWorld.y + joint.jointY) * 0.5;
      ctx.beginPath();
      ctx.moveTo(mid1X - 1.5, mid1Y - 1.5);
      ctx.lineTo(mid1X + 1.5, mid1Y + 1.5);
      ctx.stroke();

      ctx.strokeStyle = acidSecondary;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(joint.jointX, joint.jointY);
      ctx.lineTo(targetFootX, targetFootY);
      ctx.stroke();

      ctx.fillStyle = acidPrimary;
      ctx.beginPath();
      ctx.arc(joint.jointX, joint.jointY, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    const swayBody = this.localToWorld(this.weightShift * 3.2, 0, this.x, this.y, this.heading);
    ctx.translate(swayBody.x, swayBody.y);
    ctx.rotate(this.heading - Math.PI * 0.5 + this.weightShift * 0.12);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const clawSpread = isGrab ? 0.35 : 0.14;
    ctx.strokeStyle = acidPrimary;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-2.2, 9.2);
    ctx.lineTo(-4.8 - clawSpread * 7, 14.5);
    ctx.moveTo(2.2, 9.2);
    ctx.lineTo(4.8 + clawSpread * 7, 14.5);
    ctx.stroke();

    const abdGrad = ctx.createRadialGradient(-2.0, -13, 1.5, 0, -11, 13);
    abdGrad.addColorStop(0, acidPrimary);
    abdGrad.addColorStop(0.62, acidSecondary);
    abdGrad.addColorStop(1, bodyBase);

    ctx.fillStyle = abdGrad;
    ctx.beginPath();
    ctx.ellipse(0, -11.2, 6.8, 11.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = veinBlack;
    ctx.lineWidth = 1.3;
    const veinRows = [-15.5, -12.5, -9.5, -6.8];
    for (let r = 0; r < veinRows.length; r += 1) {
      const vy = veinRows[r];
      const hw = 4.2 - Math.abs(r - 1.5) * 0.8;
      ctx.beginPath();
      ctx.moveTo(-hw, vy - 1.2);
      ctx.quadraticCurveTo(-1.5, vy + 1.5, 0, vy - 0.4);
      ctx.quadraticCurveTo(1.8, vy + 1.6, hw, vy - 1.1);
      ctx.stroke();
    }

    const cepGrad = ctx.createRadialGradient(-1.5, 3, 1, 0, 4.2, 8);
    cepGrad.addColorStop(0, acidPrimary);
    cepGrad.addColorStop(0.7, acidSecondary);
    cepGrad.addColorStop(1, bodyBase);

    ctx.fillStyle = cepGrad;
    ctx.beginPath();
    ctx.ellipse(0, 4.2, 5.2, 6.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = veinBlack;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0.2);
    ctx.lineTo(0, 7.6);
    ctx.stroke();

    ctx.fillStyle = isGrab ? '#ff384c' : '#e11d38';
    const sixRedEyes = [
      [-1.4, 9.8, 1.25],
      [1.4, 9.8, 1.25],
      [-3.1, 8.8, 1.0],
      [3.1, 8.8, 1.0],
      [-4.2, 7.2, 0.85],
      [4.2, 7.2, 0.85]
    ];
    for (const [ex, ey, er] of sixRedEyes) {
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

module.exports = RealisticSpider;