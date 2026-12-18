const { clamp, randomBetween, heightSafe } = require('./utils.js');

function makeThread(x1, y1, x2, y2, cx, cy, appearAt, alpha, width) {
  const jitterX = randomBetween(-4.5, 4.5);
  const jitterY = randomBetween(-4.5, 4.5);
  return {
    x1: x1 + randomBetween(-2.2, 2.2),
    y1: y1 + randomBetween(-2.2, 2.2),
    cx: cx + jitterX,
    cy: cy + jitterY + randomBetween(1.5, 6.5),
    x2: x2 + randomBetween(-2.2, 2.2),
    y2: y2 + randomBetween(-2.2, 2.2),
    appearAt: clamp(appearAt + randomBetween(-0.03, 0.03), 0, 0.9),
    alpha: clamp(alpha * randomBetween(0.84, 1.16), 0.14, 0.6),
    width: clamp(width * randomBetween(0.88, 1.15), 0.55, 1.1),
    swayPhase: randomBetween(0, Math.PI * 2),
    swayFreq: randomBetween(1.1, 2.4),
    swayAmp: randomBetween(0.7, 2.1)
  };
}

function createPredatorWeb(originX, originY, margin, boundsWidth, boundsHeight, createdAt, existingWebs = []) {
  const safeH = heightSafe(boundsHeight, margin);
  const maxW = Math.max(margin + 20, boundsWidth - margin);
  const cx = clamp(originX + randomBetween(-8, 8), margin, maxW);
  const cy = clamp(originY + randomBetween(-8, 8), margin, safeH);

  const styles = [
    'predator_net',
    'tripwire_fang',
    'asym_web',
    'funnel_snare',
    'baffle_grid',
    'trip_corridor',
    'ragged_patch'
  ];
  const style = styles[Math.floor(Math.random() * styles.length)];
  const baseRot = randomBetween(0, Math.PI * 2);
  const scaleJitter = randomBetween(0.88, 1.14);

  const rotLocal = (lx, ly) => {
    const sx = lx * scaleJitter + randomBetween(-4, 4);
    const sy = ly * scaleJitter + randomBetween(-4, 4);
    const cosA = Math.cos(baseRot);
    const sinA = Math.sin(baseRot);
    return {
      x: clamp(cx + sx * cosA - sy * sinA, margin, maxW),
      y: clamp(cy + sx * sinA + sy * cosA, margin, safeH)
    };
  };

  const anchors = [];
  const threads = [];

  if (style === 'predator_net') {
    const anchorCount = 5 + Math.floor(Math.random() * 4);
    for (let i = 0; i < anchorCount; i += 1) {
      const angle = baseRot + (Math.PI * 2 * i) / anchorCount + randomBetween(-0.28, 0.28);
      const dist = randomBetween(58, 112) * scaleJitter;
      const ax = clamp(cx + Math.cos(angle) * dist, margin, maxW);
      const ay = clamp(cy + Math.sin(angle) * dist, margin, safeH);
      anchors.push({ x: ax, y: ay });

      threads.push(
        makeThread(cx, cy, ax, ay, (cx + ax) * 0.5, (cy + ay) * 0.5 + 3, (i / anchorCount) * 0.36, 0.45, 0.8)
      );
    }

    for (let i = 0; i < anchors.length; i += 1) {
      const a = anchors[i];
      const next = anchors[(i + 1) % anchors.length];
      if (Math.random() > 0.14) {
        threads.push(
          makeThread(a.x, a.y, next.x, next.y, (a.x + next.x) * 0.5, (a.y + next.y) * 0.5 + 5, 0.36 + (i / anchorCount) * 0.34, 0.36, 0.75)
        );
      }

      if (i % 2 === 0 || Math.random() < 0.35) {
        const across = anchors[(i + 2) % anchors.length];
        threads.push(
          makeThread(a.x, a.y, across.x, across.y, cx, cy, 0.55 + (i / anchorCount) * 0.35, 0.3, 0.7)
        );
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
      threads.push(
        makeThread(p1.x, p1.y, p2.x, p2.y, (p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5, (i / rawPoints.length) * 0.42, 0.44, 0.82)
      );
    }

    const snareHub = rotLocal(-12 + randomBetween(-8, 8), 6 + randomBetween(-8, 8));
    for (let i = 0; i < rawPoints.length; i += 1) {
      if (i % 2 === 1 && Math.random() < 0.55) continue;
      const pt = rawPoints[i];
      threads.push(
        makeThread(snareHub.x, snareHub.y, pt.x, pt.y, (snareHub.x + pt.x) * 0.5, (snareHub.y + pt.y) * 0.5, 0.35 + (i / rawPoints.length) * 0.4, 0.34, 0.72)
      );
    }

    const innerIdx = [0, 2, 4, 6];
    for (let j = 0; j < innerIdx.length; j += 1) {
      const a = rawPoints[innerIdx[j]];
      const b = rawPoints[innerIdx[(j + 1) % innerIdx.length]];
      threads.push(
        makeThread(a.x, a.y, b.x, b.y, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 0.55 + j * 0.1, 0.28, 0.68)
      );
    }
  } else if (style === 'asym_web') {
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
        threads.push(
          makeThread(spine[i].x, spine[i].y, spine[i + 1].x, spine[i + 1].y, (spine[i].x + spine[i + 1].x) * 0.5, (spine[i].y + spine[i + 1].y) * 0.5 - 5, i * 0.12, 0.44, 0.85),
          makeThread(lower[i].x, lower[i].y, lower[i + 1].x, lower[i + 1].y, (lower[i].x + lower[i + 1].x) * 0.5, (lower[i].y + lower[i + 1].y) * 0.5 + 7, 0.16 + i * 0.12, 0.36, 0.75)
        );
      }

      threads.push(
        makeThread(spine[i].x, spine[i].y, lower[i].x, lower[i].y, (spine[i].x + lower[i].x) * 0.5 + 4, (spine[i].y + lower[i].y) * 0.5, 0.34 + i * 0.11, 0.32, 0.72)
      );

      if (i < spine.length - 1 && Math.random() > 0.2) {
        threads.push(
          makeThread(spine[i].x, spine[i].y, lower[i + 1].x, lower[i + 1].y, (spine[i].x + lower[i + 1].x) * 0.5, (spine[i].y + lower[i + 1].y) * 0.5, 0.5 + i * 0.12, 0.25, 0.68)
        );
      }
    }
  } else if (style === 'funnel_snare') {
    const mouthTop = rotLocal(-96, -54 + randomBetween(-8, 8));
    const mouthMidTop = rotLocal(-84, -18 + randomBetween(-6, 6));
    const mouthMidBot = rotLocal(-82, 22 + randomBetween(-6, 6));
    const mouthBot = rotLocal(-92, 58 + randomBetween(-8, 8));

    const throatTop = rotLocal(26, -15 + randomBetween(-4, 4));
    const throatBot = rotLocal(28, 17 + randomBetween(-4, 4));
    const tunnelTip = rotLocal(86, 3 + randomBetween(-6, 6));

    const mouthPts = [mouthTop, mouthMidTop, mouthMidBot, mouthBot];
    anchors.push(mouthTop, throatTop, tunnelTip, throatBot, mouthBot);

    for (let i = 0; i < mouthPts.length - 1; i += 1) {
      const a = mouthPts[i];
      const b = mouthPts[i + 1];
      threads.push(
        makeThread(a.x, a.y, b.x, b.y, (a.x + b.x) * 0.5 - 5, (a.y + b.y) * 0.5, i * 0.1, 0.42, 0.8)
      );
    }

    threads.push(
      makeThread(mouthTop.x, mouthTop.y, throatTop.x, throatTop.y, (mouthTop.x + throatTop.x) * 0.5, (mouthTop.y + throatTop.y) * 0.5 + 8, 0.22, 0.46, 0.85),
      makeThread(mouthBot.x, mouthBot.y, throatBot.x, throatBot.y, (mouthBot.x + throatBot.x) * 0.5, (mouthBot.y + throatBot.y) * 0.5 + 9, 0.28, 0.46, 0.85),
      makeThread(throatTop.x, throatTop.y, tunnelTip.x, tunnelTip.y, (throatTop.x + tunnelTip.x) * 0.5, (throatTop.y + tunnelTip.y) * 0.5 + 4, 0.46, 0.4, 0.78),
      makeThread(throatBot.x, throatBot.y, tunnelTip.x, tunnelTip.y, (throatBot.x + tunnelTip.x) * 0.5, (throatBot.y + tunnelTip.y) * 0.5 + 5, 0.52, 0.4, 0.78)
    );

    for (let i = 0; i < mouthPts.length; i += 1) {
      if (Math.random() < 0.25) continue;
      const pt = mouthPts[i];
      const midTarget = i < 2 ? throatTop : throatBot;
      threads.push(
        makeThread(pt.x, pt.y, midTarget.x, midTarget.y, (pt.x + midTarget.x) * 0.5, (pt.y + midTarget.y) * 0.5 + 5, 0.58 + i * 0.09, 0.3, 0.7)
      );
    }
  } else if (style === 'trip_corridor') {
    const leftPts = [
      rotLocal(-108, -42),
      rotLocal(-96, 2),
      rotLocal(-104, 46)
    ];
    const rightPts = [
      rotLocal(104, -46),
      rotLocal(98, 4),
      rotLocal(108, 44)
    ];
    anchors.push(...leftPts, ...rightPts);

    for (let i = 0; i < 3; i += 1) {
      const l = leftPts[i];
      const r = rightPts[i];
      threads.push(
        makeThread(l.x, l.y, r.x, r.y, (l.x + r.x) * 0.5, (l.y + r.y) * 0.5 + 3, i * 0.14, 0.46, 0.86)
      );
      const rCross = rightPts[(i + 1) % 3];
      threads.push(
        makeThread(l.x, l.y, rCross.x, rCross.y, cx, cy, 0.42 + i * 0.14, 0.34, 0.72)
      );
    }
    threads.push(
      makeThread(leftPts[0].x, leftPts[0].y, leftPts[2].x, leftPts[2].y, leftPts[1].x - 6, leftPts[1].y, 0.28, 0.38, 0.76),
      makeThread(rightPts[0].x, rightPts[0].y, rightPts[2].x, rightPts[2].y, rightPts[1].x + 6, rightPts[1].y, 0.34, 0.38, 0.76)
    );
  } else if (style === 'ragged_patch') {
    const corePts = [];
    const coreCount = 7;
    for (let i = 0; i < coreCount; i += 1) {
      const a = (Math.PI * 2 * i) / coreCount + randomBetween(-0.25, 0.25);
      const r = randomBetween(24, 52);
      corePts.push(rotLocal(Math.cos(a) * r, Math.sin(a) * r));
    }
    const guyPts = [
      rotLocal(-102, -52),
      rotLocal(96, -48),
      rotLocal(88, 64),
      rotLocal(-92, 58)
    ];
    anchors.push(...guyPts, corePts[0], corePts[3]);

    for (let i = 0; i < coreCount; i += 1) {
      const a = corePts[i];
      const b = corePts[(i + 1) % coreCount];
      const c = corePts[(i + 2) % coreCount];
      threads.push(
        makeThread(a.x, a.y, b.x, b.y, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5 + 2, 0.08 + i * 0.07, 0.42, 0.8)
      );
      if (i % 2 === 0) {
        threads.push(
          makeThread(a.x, a.y, c.x, c.y, cx, cy, 0.45 + i * 0.06, 0.32, 0.7)
        );
      }
    }

    guyPts.forEach((g, idx) => {
      const target = corePts[(idx * 2) % coreCount];
      threads.push(
        makeThread(target.x, target.y, g.x, g.y, (target.x + g.x) * 0.5, (target.y + g.y) * 0.5 + 4, 0.58 + idx * 0.08, 0.45, 0.86)
      );
    });
  } else {
    const topRow = [
      rotLocal(-86, -34 + randomBetween(-6, 6)),
      rotLocal(-28, -42 + randomBetween(-6, 6)),
      rotLocal(34, -36 + randomBetween(-6, 6)),
      rotLocal(90, -28 + randomBetween(-6, 6))
    ];
    const botRow = [
      rotLocal(-80, 32 + randomBetween(-6, 6)),
      rotLocal(-22, 40 + randomBetween(-6, 6)),
      rotLocal(38, 34 + randomBetween(-6, 6)),
      rotLocal(86, 28 + randomBetween(-6, 6))
    ];
    const guyAnchors = [
      rotLocal(-54, -74),
      rotLocal(46, -72),
      rotLocal(-48, 74),
      rotLocal(52, 72)
    ];

    anchors.push(...topRow, ...botRow);

    for (let i = 0; i < topRow.length - 1; i += 1) {
      threads.push(
        makeThread(topRow[i].x, topRow[i].y, topRow[i + 1].x, topRow[i + 1].y, (topRow[i].x + topRow[i + 1].x) * 0.5, (topRow[i].y + topRow[i + 1].y) * 0.5 + 6, i * 0.1, 0.42, 0.8),
        makeThread(botRow[i].x, botRow[i].y, botRow[i + 1].x, botRow[i + 1].y, (botRow[i].x + botRow[i + 1].x) * 0.5, (botRow[i].y + botRow[i + 1].y) * 0.5 + 8, 0.14 + i * 0.1, 0.38, 0.76)
      );
    }

    for (let i = 0; i < topRow.length; i += 1) {
      threads.push(
        makeThread(topRow[i].x, topRow[i].y, botRow[i].x, botRow[i].y, (topRow[i].x + botRow[i].x) * 0.5, (topRow[i].y + botRow[i].y) * 0.5 + 4, 0.34 + i * 0.1, 0.34, 0.72)
      );

      if (i < topRow.length - 1 && Math.random() > 0.22) {
        threads.push(
          makeThread(topRow[i].x, topRow[i].y, botRow[i + 1].x, botRow[i + 1].y, (topRow[i].x + botRow[i + 1].x) * 0.5, (topRow[i].y + botRow[i + 1].y) * 0.5 + 3, 0.52 + i * 0.11, 0.27, 0.68)
        );
      }
    }

    const guyPairs = [
      [topRow[0], guyAnchors[0], -3],
      [topRow[2], guyAnchors[1], -3],
      [botRow[0], guyAnchors[2], 5],
      [botRow[2], guyAnchors[3], 5]
    ];
    guyPairs.forEach(([src, dst, yShift], idx) => {
      if (Math.random() < 0.2) return;
      threads.push(
        makeThread(src.x, src.y, dst.x, dst.y, (src.x + dst.x) * 0.5, (src.y + dst.y) * 0.5 + yShift, 0.62 + idx * 0.06, 0.3, 0.68)
      );
    });
  }
// Нити-связки со старыми слоями, если новая паутина ложится рядом или поверх
  if (Array.isArray(existingWebs) && existingWebs.length > 0 && anchors.length > 0) {
    let linksAdded = 0;
    for (const oldWeb of existingWebs) {
      if (!oldWeb || (oldWeb.progress ?? 0) < 0.3 || !Array.isArray(oldWeb.waypoints) || oldWeb.waypoints.length === 0) continue;
      const distCenters = Math.hypot(oldWeb.centerX - cx, oldWeb.centerY - cy);
      if (distCenters > 210) continue;

      const maxLinks = 3 - linksAdded;
      for (let k = 0; k < maxLinks; k += 1) {
        const src = anchors[Math.floor(Math.random() * anchors.length)];
        const dst = oldWeb.waypoints[Math.floor(Math.random() * oldWeb.waypoints.length)];
        if (!src || !dst) continue;
        const d = Math.hypot(src.x - dst.x, src.y - dst.y);
        if (d > 24 && d < 220) {
          threads.push(
            makeThread(src.x, src.y, dst.x, dst.y, (src.x + dst.x) * 0.5, (src.y + dst.y) * 0.5 + 5, 0.72 + k * 0.07, 0.34, 0.74)
          );
          linksAdded += 1;
        }
      }
      if (linksAdded >= 3) break;
    }
  }
  return {
    style,
    centerX: cx,
    centerY: cy,
    radius: 98,
    progress: 0,
    threads,
    waypoints: anchors,
    waypointIndex: 0,
    createdAt
  };
}

const COCOON_WAVE_WRAP = 10500;
const WEAVE_DASH_ACTIVE = [3, 2];
const WEAVE_DASH_CLEAR = [];

function drawHunterCocoons(ctx, cocoons) {
  if (!Array.isArray(cocoons) || cocoons.length === 0) return;
  const waveTime = (performance.now() * 0.001) % COCOON_WAVE_WRAP;

  for (let idx = 0; idx < cocoons.length; idx += 1) {
    const c = cocoons[idx];
    if (!c || c.alpha <= 0.01) continue;

    if (!c.pattern) {
      const spokesCount = 5 + Math.floor(Math.random() * 4);
      const baseAngle = randomBetween(0, Math.PI * 2);
      const tilt = randomBetween(-0.4, 0.4);
      const scaleX = randomBetween(0.64, 0.82);
      const scaleY = randomBetween(0.95, 1.16);
      const ringCount = Math.random() < 0.65 ? 2 : 1;
      const spokeSpecs = Array.from({ length: spokesCount }, (_, sIdx) => ({
        angle: baseAngle + (Math.PI * 2 * sIdx) / spokesCount + randomBetween(-0.14, 0.14),
        lenScale: randomBetween(0.82, 1.18),
        phase: randomBetween(0, Math.PI * 2),
        freq: randomBetween(1.2, 2.2),
        amp: randomBetween(1.1, 2.1),
        sag: randomBetween(0.6, 2.4)
      }));

      c.pattern = { spokesCount, tilt, scaleX, scaleY, ringCount, spokeSpecs };
    }

    const p = c.pattern;
    const netRadius = 48 * Math.max(0.2, c.weaveProgress);

    ctx.save();
    ctx.globalAlpha = c.alpha;
    ctx.lineCap = 'round';

    if (c.weaveProgress > 0.05) {
        ctx.strokeStyle = `rgba(242, 246, 252, ${(0.42 * c.weaveProgress).toFixed(3)})`;
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        for (let i = 0; i < p.spokeSpecs.length; i += 1) {
          const sp = p.spokeSpecs[i];
          const endX = c.x + Math.cos(sp.angle) * netRadius * sp.lenScale;
          const endY = c.y + Math.sin(sp.angle) * netRadius * sp.lenScale;
          const tremorX = Math.sin(waveTime * sp.freq + sp.phase) * sp.amp;
          const tremorY = Math.cos(waveTime * (sp.freq * 0.85) + sp.phase) * sp.amp + sp.sag;

          ctx.moveTo(c.x, c.y);
          ctx.quadraticCurveTo(
            (c.x + endX) * 0.5 + tremorX,
            (c.y + endY) * 0.5 + tremorY,
            endX,
            endY
          );
        }
        ctx.stroke();

      for (let ring = 1; ring <= p.ringCount; ring += 1) {
        const r = netRadius * (ring * (p.ringCount === 1 ? 0.56 : 0.46));
        ctx.strokeStyle = `rgba(235, 240, 250, ${0.32 * c.weaveProgress})`;
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        for (let i = 0; i <= p.spokesCount; i += 1) {
          const sp = p.spokeSpecs[i % p.spokesCount];
          const tremorX = Math.sin(waveTime * sp.freq + sp.phase + ring) * sp.amp;
          const tremorY = Math.cos(waveTime * sp.freq + sp.phase + ring) * sp.amp + 1.5 * ring;
          const px = c.x + Math.cos(sp.angle) * r + tremorX;
          const py = c.y + Math.sin(sp.angle) * r + tremorY;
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
    ctx.ellipse(c.x, c.y, c.radius * p.scaleX, c.radius * p.scaleY, p.tilt, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }
}

const _pulseOut = { x: 0, y: 0, glint: 0 };

const HUNTER_WEB_BUCKETS = [
  { max: 0.24, stroke: 'rgba(244, 247, 252, 0.20)', width: 0.66 },
  { max: 0.36, stroke: 'rgba(244, 247, 252, 0.31)', width: 0.74 },
  { max: 0.50, stroke: 'rgba(244, 247, 252, 0.43)', width: 0.82 },
  { max: 1.01, stroke: 'rgba(244, 247, 252, 0.64)', width: 0.90 }
];
const _hunterWebBatch = HUNTER_WEB_BUCKETS.map(() => []);

function clearHunterWebBatch() {
  for (let i = 0; i < _hunterWebBatch.length; i += 1) {
    _hunterWebBatch[i].length = 0;
  }
}

function pushHunterWebQuad(alpha, x1, y1, cx, cy, x2, y2) {
  if (alpha <= 0.01) return;
  let idx = HUNTER_WEB_BUCKETS.length - 1;
  for (let i = 0; i < HUNTER_WEB_BUCKETS.length - 1; i += 1) {
    if (alpha <= HUNTER_WEB_BUCKETS[i].max) {
      idx = i;
      break;
    }
  }
  _hunterWebBatch[idx].push(x1, y1, cx, cy, x2, y2);
}

function flushHunterWebBatch(ctx) {
  for (let i = 0; i < HUNTER_WEB_BUCKETS.length; i += 1) {
    const coords = _hunterWebBatch[i];
    if (coords.length === 0) continue;
    ctx.strokeStyle = HUNTER_WEB_BUCKETS[i].stroke;
    ctx.lineWidth = HUNTER_WEB_BUCKETS[i].width;
    ctx.beginPath();
    for (let j = 0; j < coords.length; j += 6) {
      ctx.moveTo(coords[j], coords[j + 1]);
      ctx.quadraticCurveTo(coords[j + 2], coords[j + 3], coords[j + 4], coords[j + 5]);
    }
    ctx.stroke();
  }
}

function getPulseWave(px, py, webRef, pulses) {
  _pulseOut.x = 0;
  _pulseOut.y = 0;
  _pulseOut.glint = 0;
  if (!Array.isArray(pulses) || pulses.length === 0) return _pulseOut;
  let wx = 0;
  let wy = 0;
  let glint = 0;

  for (let i = 0; i < pulses.length; i += 1) {
    const p = pulses[i];
    if (!p || p.webRef !== webRef) continue;
    const progress = clamp(p.age / Math.max(0.1, p.duration), 0, 1);
    const waveRadius = progress * 230;
    const dx = px - p.x;
    const dy = py - p.y;
    const dist = Math.hypot(dx, dy);
    const band = Math.abs(dist - waveRadius);

    if (band < 46) {
      const env = (1 - band / 46) * (1 - progress);
      const ripple = Math.sin(p.age * 32 - dist * 0.16);
      const nx = dist > 1 ? dx / dist : 0;
      const ny = dist > 1 ? dy / dist : 1;
      const amp = 7.0 * env * ripple;
      wx += nx * amp;
      wy += ny * amp;
      glint += env * 0.24;
    }
  }
  _pulseOut.x = wx;
  _pulseOut.y = wy;
  _pulseOut.glint = glint;
  return _pulseOut;
}

function drawHunterWebs(ctx, webs, state, activeWeb, spinnerPos, time, env = {}) {
  if (!Array.isArray(webs) || webs.length === 0) return;

  const cursorX = typeof env.cursorX === 'number' ? env.cursorX : -9999;
  const cursorY = typeof env.cursorY === 'number' ? env.cursorY : -9999;
  const hasCursor = cursorX > -5000 && cursorY > -5000;
  const tangledSet = env.tangledWebs instanceof Set ? env.tangledWebs : null;

  ctx.save();
  ctx.lineCap = 'round';
  clearHunterWebBatch();

  const totalWebs = webs.length;
  for (let wIdx = 0; wIdx < totalWebs; wIdx += 1) {
    const web = webs[wIdx];
    if (!web || web.progress <= 0) continue;

    // Глубина слоёв: старые паутины чуть тоньше и прозрачнее, новая поверх — ярче
    const ageFromTop = totalWebs - 1 - wIdx;
    const layerAlpha = ageFromTop === 0 ? 1.0 : ageFromTop === 1 ? 0.84 : 0.68;
    const layerWidth = ageFromTop === 0 ? 1.0 : ageFromTop === 1 ? 0.92 : 0.84;
    const isVibrating = Boolean(tangledSet && tangledSet.has(web));

    for (let tIdx = 0; tIdx < web.threads.length; tIdx += 1) {
      const th = web.threads[tIdx];
      if (web.progress <= th.appearAt) continue;
      const localT = clamp((web.progress - th.appearAt) / 0.24, 0, 1);
      
      const midX0 = (th.x1 + th.x2) * 0.5;
      const midY0 = (th.y1 + th.y2) * 0.5;

      // Упругий сквозняк (более натянутый, чем у Домовика)
      const breezePhase = midX0 * 0.014 + midY0 * 0.011 + time * 1.45;
      let swayX = Math.sin(breezePhase) * 1.4 + Math.sin(time * th.swayFreq + th.swayPhase) * th.swayAmp;
      let swayY = Math.cos(breezePhase * 0.9) * 1.2 + Math.cos(time * (th.swayFreq * 0.8) + th.swayPhase) * th.swayAmp;

      // Резкая дрожь струн, если в этом слое бьётся добыча
      if (isVibrating) {
        swayX += Math.sin(time * 42 + tIdx * 1.9) * 3.1;
        swayY += Math.cos(time * 38 + tIdx * 1.5) * 3.1;
      }

      // Лёгкий прогиб от близкого курсора
      if (hasCursor) {
        const dx = midX0 - cursorX;
        const dy = midY0 - cursorY;
        const dist = Math.hypot(dx, dy);
        if (dist > 1 && dist < 76) {
          const force = (1 - dist / 76) * 4.2;
          swayX += (dx / dist) * force;
          swayY += (dy / dist) * force;
        }
      }

      const pw = getPulseWave(midX0, midY0, web, env.webPulses);
      swayX += pw.x;
      swayY += pw.y;

      const finalAlpha = clamp(th.alpha * localT * layerAlpha + pw.glint * localT, 0, 0.9);
      const scx = th.cx + swayX * 2;
      const scy = th.cy + swayY * 2;
      if (localT >= 1) {
        pushHunterWebQuad(finalAlpha, th.x1, th.y1, scx, scy, th.x2, th.y2);
      } else {
        const q0x = th.x1 + (scx - th.x1) * localT;
        const q0y = th.y1 + (scy - th.y1) * localT;
        const q1x = scx + (th.x2 - scx) * localT;
        const q1y = scy + (th.y2 - scy) * localT;
        const ex = q0x + (q1x - q0x) * localT;
        const ey = q0y + (q1y - q0y) * localT;
        pushHunterWebQuad(finalAlpha, th.x1, th.y1, q0x, q0y, ex, ey);
      }
    }
  }

  flushHunterWebBatch(ctx);

  if (state === 'weave' && activeWeb && activeWeb.progress < 1 && spinnerPos) {
    const wp = activeWeb.waypoints[activeWeb.waypointIndex];
    const wpX = wp ? wp.x : activeWeb.centerX;
    const wpY = wp ? wp.y : activeWeb.centerY;
    ctx.strokeStyle = 'rgba(248, 250, 255, 0.78)';
    ctx.lineWidth = 0.75;
    ctx.setLineDash(WEAVE_DASH_ACTIVE);
    ctx.beginPath();
    ctx.moveTo(spinnerPos.x, spinnerPos.y);
    ctx.lineTo(wpX, wpY);
    ctx.stroke();
    ctx.setLineDash(WEAVE_DASH_CLEAR);
  }

  ctx.restore();
}

module.exports = {
  createPredatorWeb,
  drawHunterCocoons,
  drawHunterWebs
};