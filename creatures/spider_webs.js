const { clamp, randomBetween } = require('./utils.js');

const WEB_STYLES = [
  'trapezoid_snare',
  'pentagon_star',
  'narrow_sheaf',
  'corner_pocket',
  'tattered_web',
  'orb_spiral',
  'lace_hammock',
  'silk_fan'
];

function rotPoint(ox, oy, lx, ly, cosA, sinA, scale) {
  const sx = lx * scale;
  const sy = ly * scale;
  return {
    x: ox + sx * cosA - sy * sinA,
    y: oy + sx * sinA + sy * cosA
  };
}

function generateWebSegments(style, ox, oy, scale, rotation) {
  const segments = [];
  const cosA = Math.cos(rotation);
  const sinA = Math.sin(rotation);
  const jx = () => randomBetween(-6.5, 6.5);
  const jy = () => randomBetween(-6.5, 6.5);

  const addLine = (x1, y1, x2, y2, appearAt, alpha = 0.44, width = 0.92, isDangle = false) => {
    const p1 = rotPoint(ox, oy, x1 + jx() * 0.45, y1 + jy() * 0.45, cosA, sinA, scale);
    const p2 = rotPoint(ox, oy, x2 + jx() * 0.45, y2 + jy() * 0.45, cosA, sinA, scale);
    segments.push({
      type: 'line',
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      isDangle,
      appearAt: clamp(appearAt + randomBetween(-0.025, 0.025), 0, 0.92),
      alpha: clamp(alpha * randomBetween(0.85, 1.15), 0.16, 0.6),
      width: clamp(width * randomBetween(0.88, 1.16), 0.55, 1.08),
      swayPhase: randomBetween(0, Math.PI * 2),
      swayFreq: randomBetween(0.9, 1.9),
      swayAmp: randomBetween(0.45, 1.25)
    });
  };

  const addCurve = (x1, y1, cx, cy, x2, y2, appearAt, alpha = 0.38, width = 0.85, isDangle = false) => {
    const p1 = rotPoint(ox, oy, x1 + jx() * 0.4, y1 + jy() * 0.4, cosA, sinA, scale);
    const c = rotPoint(ox, oy, cx + jx(), cy + jy(), cosA, sinA, scale);
    const p2 = rotPoint(ox, oy, x2 + jx() * 0.4, y2 + jy() * 0.4, cosA, sinA, scale);
    segments.push({
      type: 'curve',
      x1: p1.x,
      y1: p1.y,
      cx: c.x,
      cy: c.y,
      x2: p2.x,
      y2: p2.y,
      isDangle,
      appearAt: clamp(appearAt + randomBetween(-0.025, 0.025), 0, 0.92),
      alpha: clamp(alpha * randomBetween(0.85, 1.15), 0.16, 0.6),
      width: clamp(width * randomBetween(0.88, 1.16), 0.55, 1.08),
      swayPhase: randomBetween(0, Math.PI * 2),
      swayFreq: randomBetween(0.9, 1.9),
      swayAmp: randomBetween(0.5, 1.35)
    });
  };

  if (style === 'trapezoid_snare') {
    const tl = { x: -84 + jx(), y: -44 + jy() };
    const tr = { x: 96 + jx() * 1.4, y: -34 + jy() };
    const br = { x: 34 + jx(), y: 58 + jy() };
    const bl = { x: -72 + jx(), y: 66 + jy() };
    const hub = { x: -34 + jx() * 0.6, y: -6 + jy() * 0.6 };

    addLine(tl.x, tl.y, tr.x, tr.y, 0.04, 0.48, 0.95);
    addLine(tr.x, tr.y, br.x, br.y, 0.12, 0.44, 0.9);
    addLine(br.x, br.y, bl.x, bl.y, 0.18, 0.45, 0.92);
    addLine(bl.x, bl.y, tl.x, tl.y, 0.24, 0.46, 0.92);

    const perimeter = [tl, tr, br, bl];
    perimeter.forEach((pt, idx) => {
      addLine(hub.x, hub.y, pt.x, pt.y, 0.28 + idx * 0.07, 0.4, 0.85);
    });

    const steps = 6;
    for (let i = 1; i < steps; i += 1) {
      const f = i / steps;
      const topX = tl.x + (tr.x - tl.x) * f;
      const topY = tl.y + (tr.y - tl.y) * f;
      const botX = bl.x + (br.x - bl.x) * f;
      const botY = bl.y + (br.y - bl.y) * f;
      addCurve(topX, topY, (topX + botX) * 0.5 + randomBetween(-6, 6), (topY + botY) * 0.5 + 8, botX, botY, 0.38 + f * 0.36, 0.32, 0.78);

      const leftX = tl.x + (bl.x - tl.x) * f;
      const leftY = tl.y + (bl.y - tl.y) * f;
      const rightX = tr.x + (br.x - tr.x) * f;
      const rightY = tr.y + (br.y - tr.y) * f;
      addCurve(leftX, leftY, (leftX + rightX) * 0.5, (leftY + rightY) * 0.5 + 9, rightX, rightY, 0.44 + f * 0.36, 0.3, 0.78);

      if (i % 2 === 1) {
        addLine(botX, botY, botX + randomBetween(-5, 5), botY + randomBetween(14, 30), 0.72 + f * 0.18, 0.28, 0.72);
      }
    }
    addLine(bl.x, bl.y, bl.x - 10, bl.y + randomBetween(20, 36), 0.82, 0.26, 0.7);
  } else if (style === 'pentagon_star') {
    const count = 5;
    const verts = [];
    for (let i = 0; i < count; i += 1) {
      const a = -Math.PI * 0.5 + (Math.PI * 2 * i) / count + randomBetween(-0.18, 0.18);
      const r = randomBetween(76, 104);
      verts.push({
        x: Math.cos(a) * r + jx(),
        y: Math.sin(a) * r + jy()
      });
    }

    const center = { x: jx() * 0.5, y: jy() * 0.5 };
    for (let i = 0; i < count; i += 1) {
      const v1 = verts[i];
      const v2 = verts[(i + 1) % count];
      const midX = (v1.x + v2.x) * 0.5;
      const midY = (v1.y + v2.y) * 0.5;
      const pullIn = 0.82;
      const ctrlX = center.x + (midX - center.x) * pullIn;
      const ctrlY = center.y + (midY - center.y) * pullIn + 4;

      addCurve(v1.x, v1.y, ctrlX, ctrlY, v2.x, v2.y, 0.06 + i * 0.06, 0.46, 0.92);
      addLine(center.x, center.y, v1.x, v1.y, 0.24 + i * 0.06, 0.42, 0.86);
      addLine(center.x, center.y, midX, midY, 0.36 + i * 0.05, 0.32, 0.76);

      if (i >= 1 && i <= 3) {
        addLine(v1.x, v1.y, v1.x + randomBetween(-6, 6), v1.y + randomBetween(14, 28), 0.72 + i * 0.06, 0.26, 0.72);
      }
    }

    const rings = 4;
    for (let r = 1; r <= rings; r += 1) {
      const frac = r / (rings + 0.4);
      for (let i = 0; i < count; i += 1) {
        const a1 = verts[i];
        const a2 = verts[(i + 1) % count];
        const x1 = center.x + (a1.x - center.x) * frac;
        const y1 = center.y + (a1.y - center.y) * frac;
        const x2 = center.x + (a2.x - center.x) * frac;
        const y2 = center.y + (a2.y - center.y) * frac;
        const cx = center.x + ((x1 + x2) * 0.5 - center.x) * 0.92;
        const cy = center.y + ((y1 + y2) * 0.5 - center.y) * 0.92 + 3;
        addCurve(x1, y1, cx, cy, x2, y2, 0.42 + frac * 0.45, 0.34, 0.78);
      }
    }
  } else if (style === 'narrow_sheaf') {
    const hub = { x: -16 + jx() * 0.5, y: -12 + jy() * 0.5 };
    const tips = [
      { x: -12 + jx(), y: -92 + jy() },
      { x: 18 + jx(), y: -88 + jy() },
      { x: 56 + jx(), y: -44 + jy() },
      { x: 88 + jx(), y: 54 + jy() },
      { x: 24 + jx(), y: 78 + jy() },
      { x: -64 + jx(), y: 36 + jy() },
      { x: -46 + jx(), y: -38 + jy() }
    ];

    tips.forEach((pt, idx) => {
      addLine(hub.x, hub.y, pt.x, pt.y, 0.05 + idx * 0.07, 0.44, 0.88);
    });

    for (let i = 0; i < tips.length - 1; i += 1) {
      const p1 = tips[i];
      const p2 = tips[i + 1];
      addCurve(p1.x, p1.y, (p1.x + p2.x) * 0.5 - 5, (p1.y + p2.y) * 0.5 + 6, p2.x, p2.y, 0.36 + i * 0.07, 0.35, 0.8);
    }

    for (let ring = 1; ring <= 4; ring += 1) {
      const f = ring / 4.6;
      for (let i = 0; i < tips.length - 1; i += 1) {
        const p1 = { x: hub.x + (tips[i].x - hub.x) * f, y: hub.y + (tips[i].y - hub.y) * f };
        const p2 = { x: hub.x + (tips[i + 1].x - hub.x) * f, y: hub.y + (tips[i + 1].y - hub.y) * f };
        addCurve(p1.x, p1.y, (p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5 + 5, p2.x, p2.y, 0.45 + f * 0.4, 0.32, 0.76);
      }
    }

    addCurve(tips[5].x, tips[5].y, tips[5].x - 4, tips[5].y + 18, tips[5].x + 2, tips[5].y + 34, 0.75, 0.28, 0.72);
  } else if (style === 'corner_pocket') {
    const apex = { x: 14 + jx(), y: -38 + jy() };
    const leftBeam = { x: -94 + jx(), y: 38 + jy() };
    const rightBeam = { x: 92 + jx(), y: 42 + jy() };
    const botTip = { x: -6 + jx(), y: 84 + jy() };

    addLine(apex.x, apex.y, leftBeam.x, leftBeam.y, 0.05, 0.46, 0.92);
    addLine(apex.x, apex.y, rightBeam.x, rightBeam.y, 0.1, 0.46, 0.92);
    addLine(apex.x, apex.y, botTip.x, botTip.y, 0.16, 0.44, 0.9);
    addCurve(leftBeam.x, leftBeam.y, -10 + jx(), 56 + jy(), botTip.x, botTip.y, 0.22, 0.38, 0.82);
    addCurve(botTip.x, botTip.y, 44 + jx(), 58 + jy(), rightBeam.x, rightBeam.y, 0.28, 0.38, 0.82);

    const cols = 7;
    for (let i = 1; i < cols; i += 1) {
      const f = i / cols;
      const lx = apex.x + (leftBeam.x - apex.x) * f;
      const ly = apex.y + (leftBeam.y - apex.y) * f;
      const bx = apex.x + (botTip.x - apex.x) * f;
      const by = apex.y + (botTip.y - apex.y) * f;
      const rx = apex.x + (rightBeam.x - apex.x) * f;
      const ry = apex.y + (rightBeam.y - apex.y) * f;

      addCurve(lx, ly, (lx + bx) * 0.5, (ly + by) * 0.5 + 7, bx, by, 0.35 + f * 0.42, 0.32, 0.76);
      addCurve(bx, by, (bx + rx) * 0.5, (by + ry) * 0.5 + 7, rx, ry, 0.4 + f * 0.42, 0.32, 0.76);

      if (i === 2 || i === 5) {
        addCurve(bx, by, bx + randomBetween(-5, 5), by + 16, bx + randomBetween(-4, 4), by + 32, 0.74 + f * 0.15, 0.26, 0.7);
      }
    }
} else if (style === 'orb_spiral') {
    const spokes = 9;
    const hub = { x: jx() * 0.4, y: jy() * 0.4 };
    const outer = [];
    const skipSector = Math.floor(Math.random() * spokes);

    for (let i = 0; i < spokes; i += 1) {
      const a = (Math.PI * 2 * i) / spokes + randomBetween(-0.1, 0.1);
      const r = randomBetween(74, 96);
      const pt = { x: Math.cos(a) * r + jx() * 0.5, y: Math.sin(a) * r + jy() * 0.5 };
      outer.push(pt);
      addLine(hub.x, hub.y, pt.x, pt.y, 0.04 + (i / spokes) * 0.28, 0.44, 0.88);
    }

    const rings = 5;
    for (let r = 1; r <= rings; r += 1) {
      const frac = r / (rings + 0.35);
      for (let i = 0; i < spokes; i += 1) {
        if (i === skipSector && r >= 3) continue;
        const a1 = outer[i];
        const a2 = outer[(i + 1) % spokes];
        const f1 = clamp(frac + (i / spokes) * 0.04, 0.15, 0.98);
        const f2 = clamp(frac + ((i + 1) / spokes) * 0.04, 0.15, 0.98);
        const x1 = hub.x + (a1.x - hub.x) * f1;
        const y1 = hub.y + (a1.y - hub.y) * f1;
        const x2 = hub.x + (a2.x - hub.x) * f2;
        const y2 = hub.y + (a2.y - hub.y) * f2;
        const cx = hub.x + ((x1 + x2) * 0.5 - hub.x) * 0.92;
        const cy = hub.y + ((y1 + y2) * 0.5 - hub.y) * 0.92 + 3.5;
        addCurve(x1, y1, cx, cy, x2, y2, 0.34 + frac * 0.48, 0.34, 0.76);
      }
    }

    // Свисающие маятники снизу
    for (const pt of outer) {
      if (pt.y > 22 && Math.random() < 0.6) {
        addCurve(pt.x, pt.y, pt.x + randomBetween(-4, 4), pt.y + 16, pt.x + randomBetween(-5, 5), pt.y + randomBetween(24, 38), 0.78, 0.28, 0.7, true);
      }
    }
  } else if (style === 'lace_hammock') {
    const leftTop = { x: -94 + jx(), y: -38 + jy() };
    const rightTop = { x: 94 + jx(), y: -34 + jy() };
    const midDip = { x: jx(), y: 46 + jy() };

    addCurve(leftTop.x, leftTop.y, midDip.x, -12 + jy(), rightTop.x, rightTop.y, 0.05, 0.48, 0.94);
    addCurve(leftTop.x, leftTop.y, midDip.x, midDip.y + 18, rightTop.x, rightTop.y, 0.14, 0.46, 0.9);

    const rows = 5;
    for (let r = 1; r <= rows; r += 1) {
      const f = r / (rows + 1);
      const sag = -10 + f * 66;
      addCurve(leftTop.x, leftTop.y, midDip.x + randomBetween(-8, 8), sag, rightTop.x, rightTop.y, 0.22 + f * 0.36, 0.34, 0.78);
    }

    const ribs = 7;
    for (let i = 1; i < ribs; i += 1) {
      const f = i / ribs;
      const topX = leftTop.x + (rightTop.x - leftTop.x) * f;
      const topY = leftTop.y + (rightTop.y - leftTop.y) * f + Math.sin(f * Math.PI) * 14;
      const botY = topY + Math.sin(f * Math.PI) * 52 + 8;
      addCurve(topX, topY, topX + randomBetween(-5, 5), (topY + botY) * 0.5, topX, botY, 0.42 + f * 0.32, 0.3, 0.74);

      if (i % 2 === 1) {
        addCurve(topX, botY, topX + randomBetween(-4, 4), botY + 14, topX + randomBetween(-5, 5), botY + randomBetween(24, 38), 0.74 + f * 0.14, 0.27, 0.7, true);
      }
    }
  } else if (style === 'silk_fan') {
    const pivot = { x: -72 + jx() * 0.5, y: -48 + jy() * 0.5 };
    const rays = 7;
    const tips = [];

    for (let i = 0; i < rays; i += 1) {
      const t = i / (rays - 1);
      const a = -0.18 + t * (Math.PI * 0.58) + randomBetween(-0.04, 0.04);
      const r = randomBetween(118, 152);
      const pt = { x: pivot.x + Math.cos(a) * r, y: pivot.y + Math.sin(a) * r };
      tips.push(pt);
      addLine(pivot.x, pivot.y, pt.x, pt.y, 0.04 + t * 0.28, 0.45, 0.88);
    }

    const arcs = 5;
    for (let aIdx = 1; aIdx <= arcs; aIdx += 1) {
      const f = aIdx / arcs;
      for (let i = 0; i < rays - 1; i += 1) {
        const p1 = { x: pivot.x + (tips[i].x - pivot.x) * f, y: pivot.y + (tips[i].y - pivot.y) * f };
        const p2 = { x: pivot.x + (tips[i + 1].x - pivot.x) * f, y: pivot.y + (tips[i + 1].y - pivot.y) * f };
        const cx = (p1.x + p2.x) * 0.5 + (aIdx === arcs ? 4 : -2);
        const cy = (p1.y + p2.y) * 0.5 + 4;
        addCurve(p1.x, p1.y, cx, cy, p2.x, p2.y, 0.34 + f * 0.46, aIdx === arcs ? 0.42 : 0.31, aIdx === arcs ? 0.84 : 0.74);
      }
    }

    for (let i = 1; i < rays; i += 2) {
      const pt = tips[i];
      addCurve(pt.x, pt.y, pt.x + randomBetween(-4, 4), pt.y + 16, pt.x + randomBetween(-5, 5), pt.y + randomBetween(24, 36), 0.78, 0.26, 0.7, true);
    }
  } else {
    const nodes = [];
    const count = 9;
    for (let i = 0; i < count; i += 1) {
      const a = (Math.PI * 2 * i) / count + randomBetween(-0.28, 0.28);
      const r = randomBetween(36, 92);
      nodes.push({
        x: Math.cos(a) * r + jx(),
        y: Math.sin(a) * r + jy()
      });
    }

    const hub = { x: jx() * 0.7, y: jy() * 0.7 };
    for (let i = 0; i < count; i += 1) {
      const cur = nodes[i];
      const nxt = nodes[(i + 1) % count];
      addLine(hub.x, hub.y, cur.x, cur.y, 0.05 + i * 0.06, 0.4, 0.84);
      addCurve(cur.x, cur.y, (cur.x + nxt.x) * 0.5 + randomBetween(-8, 8), (cur.y + nxt.y) * 0.5 + 8, nxt.x, nxt.y, 0.25 + i * 0.06, 0.38, 0.82);

      if (i % 2 === 0) {
        const opp = nodes[(i + 3) % count];
        addLine(cur.x, cur.y, opp.x, opp.y, 0.5 + i * 0.05, 0.26, 0.72);
      }
      if (i % 3 === 1) {
        addCurve(cur.x, cur.y, cur.x + randomBetween(-5, 5), cur.y + 15, cur.x + randomBetween(-4, 4), cur.y + 30, 0.72 + i * 0.04, 0.25, 0.7);
      }
    }
  }

  return segments;
}

const _pulseOut = { x: 0, y: 0, glint: 0 };
const _breezeOut = { x: 0, y: 0 };
const _cornerRayTips = [];
const WEB_SHIMMER_PERIOD = 32.0;   // пауза между переливами (сек)
const WEB_SHIMMER_DURATION = 1.0;  // длительность прохода блика (сек)
const WEB_SHIMMER_GLINT = 0.15;    // мягкая яркость блика (без резкого мигания)
const WEB_WAVE_WRAP = WEB_SHIMMER_PERIOD * 330; // кратно периоду для бесшовного переноса

const WEB_BUCKETS = [
  { max: 0.28, stroke: 'rgba(238, 240, 250, 0.24)', width: 0.72 },
  { max: 0.42, stroke: 'rgba(238, 240, 250, 0.36)', width: 0.84 },
  { max: 0.62, stroke: 'rgba(238, 240, 250, 0.52)', width: 0.96 },
  { max: 1.01, stroke: 'rgba(238, 240, 250, 0.74)', width: 1.08 }
];
const _webBatch = WEB_BUCKETS.map(() => []);

function clearWebBatch() {
  for (let i = 0; i < _webBatch.length; i += 1) {
    _webBatch[i].length = 0;
  }
}

function pushWebQuad(alpha, x1, y1, cx, cy, x2, y2) {
  if (alpha <= 0.01) return;
  let idx = WEB_BUCKETS.length - 1;
  for (let i = 0; i < WEB_BUCKETS.length - 1; i += 1) {
    if (alpha <= WEB_BUCKETS[i].max) {
      idx = i;
      break;
    }
  }
  _webBatch[idx].push(x1, y1, cx, cy, x2, y2);
}

function flushWebBatch(ctx) {
  for (let i = 0; i < WEB_BUCKETS.length; i += 1) {
    const coords = _webBatch[i];
    if (coords.length === 0) continue;
    ctx.strokeStyle = WEB_BUCKETS[i].stroke;
    ctx.lineWidth = WEB_BUCKETS[i].width;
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
    const waveRadius = progress * 240;
    const dx = px - p.x;
    const dy = py - p.y;
    const dist = Math.hypot(dx, dy);
    const band = Math.abs(dist - waveRadius);

    if (band < 48) {
      const env = (1 - band / 48) * (1 - progress);
      const ripple = Math.sin(p.age * 28 - dist * 0.14);
      const nx = dist > 1 ? dx / dist : 0;
      const ny = dist > 1 ? dy / dist : 1;
      const amp = 7.5 * env * ripple;
      wx += nx * amp;
      wy += ny * amp;
      glint += env * 0.28;
    }
  }
  _pulseOut.x = wx;
  _pulseOut.y = wy;
  _pulseOut.glint = glint;
  return _pulseOut;
}

function computeCornerGlint(mx, my, ox, oy, shimmerActive, shimmerLine) {
  if (!shimmerActive) return 0;
  const proj = (mx - ox) * 0.75 + (my - oy) * 0.65;
  const dShimmer = Math.abs(proj - shimmerLine);
  return dShimmer < 38 ? (1 - dShimmer / 38) * WEB_SHIMMER_GLINT : 0;
}

function computeCornerBreezeAndPush(px, py, waveTime, growth, hasCursor, cursorX, cursorY, cornerWeb, pulses) {
  const breezePhase = px * 0.015 + py * 0.012 + waveTime * 1.15;
  let bx = Math.sin(breezePhase) * 2.1 * growth;
  let by = Math.cos(breezePhase * 0.85) * 1.6 * growth;

  if (hasCursor) {
    const dx = px - cursorX;
    const dy = py - cursorY;
    const dist = Math.hypot(dx, dy);
    if (dist > 1 && dist < 82) {
      const force = (1 - dist / 82) * 4.5 * growth;
      bx += (dx / dist) * force;
      by += (dy / dist) * force;
    }
  }
  const pw = getPulseWave(px, py, cornerWeb, pulses);
  _breezeOut.x = bx + pw.x * growth;
  _breezeOut.y = by + pw.y * growth;
  return _breezeOut;
}

function drawCornerWeb(ctx, cornerWeb, env = {}) {
  if (!cornerWeb) return;
  const growth = clamp(cornerWeb.progress ?? 1, 0, 1);
  if (growth <= 0.005) return;

  const { x: ox, y: oy, reach, raysCount, ringsCount, rayMotion } = cornerWeb;
  const effectiveReach = reach * (0.2 + 0.8 * growth);
  const waveTime = (performance.now() * 0.001) % WEB_WAVE_WRAP;
  const cursorX = typeof env.cursorX === 'number' ? env.cursorX : -9999;
  const cursorY = typeof env.cursorY === 'number' ? env.cursorY : -9999;
  const hasCursor = cursorX > -5000 && cursorY > -5000;

  // Фирменный скользящий шёлковый блик (в одном ритме с кастомной паутиной)
  const shimmerCycle = (waveTime % WEB_SHIMMER_PERIOD) / WEB_SHIMMER_DURATION;
  const shimmerActive = shimmerCycle < 1;
  const shimmerLine = shimmerActive ? -40 + shimmerCycle * (effectiveReach * 1.65) : -9999;
  const pulses = env.webPulses;

  _cornerRayTips.length = 0;

  ctx.save();
  ctx.globalAlpha = growth;
  ctx.lineCap = 'round';
  clearWebBatch();

  for (let i = 0; i < raysCount; i += 1) {
    const t = i / Math.max(1, raysCount - 1);
    const mot = rayMotion && rayMotion[i];
    const motPhase = mot ? mot.phase : i * 0.7;
    const motFreq = mot ? mot.freq : 0.95;
    const motAmp = mot ? mot.amp : 0.6;
    const angle = t * (Math.PI * 0.5) + Math.sin(t * Math.PI) * 0.05;
    const lenMod = 0.84 + Math.sin(i * 1.9 + 0.4) * 0.16 + (i === 0 || i === raysCount - 1 ? 0.12 : 0);
    const len = effectiveReach * lenMod;

    const baseEx = ox + Math.cos(angle) * len;
    const baseEy = oy + Math.sin(angle) * len;
    const bp = computeCornerBreezeAndPush(baseEx, baseEy, waveTime, growth, hasCursor, cursorX, cursorY, cornerWeb, pulses);

    const swayX = Math.sin(waveTime * motFreq + motPhase) * motAmp * growth + bp.x;
    const swayY = Math.cos(waveTime * (motFreq * 0.82) + motPhase) * motAmp * growth + bp.y;

    const ex = baseEx + swayX;
    const ey = baseEy + swayY;
    const cx = (ox + ex) * 0.5 - Math.sin(angle) * 3 + swayX * 0.55;
    const cy = (oy + ey) * 0.5 + 5 + swayY * 0.55;

    _cornerRayTips.push(ex, ey);

    const glint = computeCornerGlint(cx, cy, ox, oy, shimmerActive, shimmerLine);
    pushWebQuad(clamp(0.36 + glint, 0, 0.82), ox, oy, cx, cy, ex, ey);

    if ((i === 1 || i === 3) && growth > 0.25) {
      const topX = clamp(ex * 0.72, 18 * growth, effectiveReach * 0.9);
      const anchorGlint = computeCornerGlint((ex * 0.55 + topX) * 0.5, ey * 0.28, ox, oy, shimmerActive, shimmerLine);
      pushWebQuad(
        clamp(0.24 + anchorGlint * 0.8, 0, 0.7),
        ex * 0.55, ey * 0.55, (ex + topX) * 0.5, 6 + swayY * 0.4, topX, 0
      );
    }
    if ((i === 5 || i === 7) && growth > 0.25) {
      const leftY = clamp(ey * 0.72, 18 * growth, effectiveReach * 0.9);
      const anchorGlint = computeCornerGlint(ex * 0.28, (ey * 0.55 + leftY) * 0.5, ox, oy, shimmerActive, shimmerLine);
      pushWebQuad(
        clamp(0.24 + anchorGlint * 0.8, 0, 0.7),
        ex * 0.55, ey * 0.55, 6 + swayX * 0.4, (ey + leftY) * 0.5, 0, leftY
      );
    }
  }

  const visibleRings = Math.max(0, Math.round(ringsCount * growth));
  for (let r = 1; r <= visibleRings; r += 1) {
    const frac = r / (ringsCount + 0.35);
    const baseRingAlpha = 0.18 + 0.045 * r;

    for (let i = 0; i < raysCount - 1; i += 1) {
      const t1x = _cornerRayTips[i * 2];
      const t1y = _cornerRayTips[i * 2 + 1];
      const t2x = _cornerRayTips[(i + 1) * 2];
      const t2y = _cornerRayTips[(i + 1) * 2 + 1];
      const w1 = 1 + Math.sin(waveTime * 0.85 + r * 1.6 + i) * 0.032;
      const w2 = 1 + Math.sin(waveTime * 0.85 + r * 1.6 + i + 1) * 0.032;

      const x1 = ox + (t1x - ox) * frac * w1;
      const y1 = oy + (t1y - oy) * frac * w1;
      const x2 = ox + (t2x - ox) * frac * w2;
      const y2 = oy + (t2y - oy) * frac * w2;

      const midX = (x1 + x2) * 0.5;
      const midY = (y1 + y2) * 0.5;
      const bp = computeCornerBreezeAndPush(midX, midY, waveTime, growth, hasCursor, cursorX, cursorY, cornerWeb, pulses);
      const inwardPull = r === ringsCount ? -0.12 : 0.07;
      const cx = midX + (midX - ox) * inwardPull + Math.sin(waveTime * 0.9 + r + i) * 0.55 + bp.x * 0.7;
      const cy = midY + (midY - oy) * inwardPull + 3.5 + r * 0.7 + Math.cos(waveTime * 0.8 + r + i) * 0.55 + bp.y * 0.7;

      const glint = computeCornerGlint(midX, midY, ox, oy, shimmerActive, shimmerLine);
      pushWebQuad(clamp(baseRingAlpha + glint, 0, 0.85), x1, y1, cx, cy, x2, y2);

      if (r >= 3 && i >= 3 && i <= 8 && (r + i) % 2 === 0 && growth > 0.45) {
        const dropLen = (15 + ((r * 5 + i * 4) % 22)) * growth;
        const dropBp = computeCornerBreezeAndPush(x1, y1 + dropLen * 0.5, waveTime, growth, hasCursor, cursorX, cursorY, cornerWeb, pulses);
        const swayDrop = Math.sin(waveTime * (1.2 + i * 0.18) + r) * 3.2 + dropBp.x;
        pushWebQuad(
          clamp(0.27 + glint * 0.8, 0, 0.75),
          x1, y1, x1 + swayDrop * 0.45, y1 + dropLen * 0.55, x1 + swayDrop, y1 + dropLen
        );
      }
    }
  }

  flushWebBatch(ctx);
  ctx.restore();
}

function drawCustomWeb(ctx, customWeb, env = {}) {
  if (!customWeb || !customWeb.active || customWeb.progress <= 0) return;

  const waveTime = (performance.now() * 0.001) % WEB_WAVE_WRAP;
  const cursorX = typeof env.cursorX === 'number' ? env.cursorX : -9999;
  const cursorY = typeof env.cursorY === 'number' ? env.cursorY : -9999;
  const hasCursor = cursorX > -5000 && cursorY > -5000;
  const targetVib = clamp(env.vibration || 0, 0, 1);
  customWeb._vibLevel = (customWeb._vibLevel || 0) + (targetVib - (customWeb._vibLevel || 0)) * 0.14;
  const vibration = customWeb._vibLevel < 0.005 ? 0 : customWeb._vibLevel;

  // Редкий мягкий скользящий шёлковый блик
  const shimmerCycle = (waveTime % WEB_SHIMMER_PERIOD) / WEB_SHIMMER_DURATION;
  const shimmerActive = shimmerCycle < 1;
  const shimmerLine = shimmerActive ? -140 + shimmerCycle * 280 : -9999;

  ctx.save();
  ctx.lineCap = 'round';
  clearWebBatch();

  for (let idx = 0; idx < customWeb.segments.length; idx += 1) {
    const seg = customWeb.segments[idx];
    if (customWeb.progress <= seg.appearAt) continue;
    const localT = clamp((customWeb.progress - seg.appearAt) / 0.22, 0, 1);

    const midX0 = (seg.x1 + seg.x2) * 0.5;
    const midY0 = (seg.y1 + seg.y2) * 0.5;

    // Единая волна сквозняка по всей паутине
    const breezePhase = midX0 * 0.015 + midY0 * 0.012 + waveTime * 1.15;
    const breezeX = Math.sin(breezePhase) * 2.1 + Math.sin(waveTime * (seg.swayFreq ?? 1.2) + (seg.swayPhase ?? idx)) * (seg.swayAmp ?? 0.8);
    const breezeY = Math.cos(breezePhase * 0.85) * 1.6 + Math.cos(waveTime * ((seg.swayFreq ?? 1.2) * 0.8) + (seg.swayPhase ?? idx)) * (seg.swayAmp ?? 0.7);

    // Мелкая дрожь, если в паутине бьётся добыча
    const vibX = vibration > 0.01 ? Math.sin(waveTime * 34 + idx * 1.7) * 2.6 * vibration : 0;
    const vibY = vibration > 0.01 ? Math.cos(waveTime * 31 + idx * 1.3) * 2.6 * vibration : 0;

    // Лёгкий прогиб от близкого курсора
    let pushX = 0;
    let pushY = 0;
    if (hasCursor) {
      const dx = midX0 - cursorX;
      const dy = midY0 - cursorY;
      const dist = Math.hypot(dx, dy);
      if (dist > 1 && dist < 82) {
        const force = (1 - dist / 82) * 5.2;
        pushX = (dx / dist) * force;
        pushY = (dy / dist) * force;
      }
    }

    const pw = getPulseWave(midX0, midY0, customWeb, env.webPulses);
    const swayX = breezeX + vibX + pushX + pw.x;
    const swayY = breezeY + vibY + pushY + pw.y;

    // Шёлковый блик
    let glint = 0;
    if (shimmerActive) {
      const proj = (midX0 - customWeb.centerX) * 0.75 + (midY0 - customWeb.centerY) * 0.65;
      const dShimmer = Math.abs(proj - shimmerLine);
      if (dShimmer < 36) {
        glint = (1 - dShimmer / 36) * WEB_SHIMMER_GLINT;
      }
    }

    const finalAlpha = clamp(seg.alpha * localT + (glint + pw.glint) * localT, 0, 0.88);

    if (seg.isDangle) {
      // Настоящий маятник: верх закреплён, низ свободно качается
      const swing = Math.sin(waveTime * (1.35 + (idx % 3) * 0.25) + (seg.swayPhase ?? idx)) * 5.5 + pushX * 0.9 + vibX;
      const ex = seg.x1 + (seg.x2 - seg.x1) * localT + swing * localT;
      const ey = seg.y1 + (seg.y2 - seg.y1) * localT + Math.abs(swing) * 0.12 * localT;
      const mx = (seg.x1 + ex) * 0.5 + swing * 0.35;
      const my = (seg.y1 + ey) * 0.5;
      pushWebQuad(finalAlpha, seg.x1, seg.y1, mx, my, ex, ey);
    } else if (seg.type === 'line') {
      const ex = seg.x1 + (seg.x2 - seg.x1) * localT;
      const ey = seg.y1 + (seg.y2 - seg.y1) * localT;
      const mx = (seg.x1 + ex) * 0.5 + swayX;
      const my = (seg.y1 + ey) * 0.5 + swayY;
      pushWebQuad(finalAlpha, seg.x1, seg.y1, mx, my, ex, ey);
    } else if (seg.type === 'curve') {
      const scx = seg.cx + swayX * 2;
      const scy = seg.cy + swayY * 2;
      if (localT >= 1) {
        pushWebQuad(finalAlpha, seg.x1, seg.y1, scx, scy, seg.x2, seg.y2);
      } else {
        // Разбиение квадратичной кривой Безье на текущем прогрессе роста (де Кастельжо)
        const q0x = seg.x1 + (scx - seg.x1) * localT;
        const q0y = seg.y1 + (scy - seg.y1) * localT;
        const q1x = scx + (seg.x2 - scx) * localT;
        const q1y = scy + (seg.y2 - scy) * localT;
        const ex = q0x + (q1x - q0x) * localT;
        const ey = q0y + (q1y - q0y) * localT;
        pushWebQuad(finalAlpha, seg.x1, seg.y1, q0x, q0y, ex, ey);
      }
    }
  }

  flushWebBatch(ctx);
  ctx.restore();
}

module.exports = {
  WEB_STYLES,
  generateWebSegments,
  drawCornerWeb,
  drawCustomWeb
};