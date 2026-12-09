const GENTLE_CUSTOM_WEB_BASE_RADIUS = 72;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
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

function lerpHue(h1, h2, t) {
  const a = ((h1 % 360) + 360) % 360;
  const b = ((h2 % 360) + 360) % 360;
  let diff = b - a;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return (((a + diff * t) % 360) + 360) % 360;
}

function hslToString(h, s, l, alpha = 1) {
  const hc = (((h % 360) + 360) % 360).toFixed(1);
  const sc = clamp(s, 0, 100).toFixed(1);
  const lc = clamp(l, 0, 100).toFixed(1);
  if (alpha >= 0.999) {
    return `hsl(${hc}, ${sc}%, ${lc}%)`;
  }
  return `hsla(${hc}, ${sc}%, ${lc}%, ${clamp(alpha, 0, 1).toFixed(3)})`;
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
    if (typeof str !== 'string' || !str) return [0, 0, 0];
    if (str.startsWith('#')) {
      const { r, g, b } = hexToRgb(str);
      return [r, g, b];
    }
    const matched = str.match(/\d+/g);
    if (!matched || matched.length < 3) return [0, 0, 0];
    return matched.slice(0, 3).map(Number);
  };
  const [r1, g1, b1] = parse(rgbA);
  const [r2, g2, b2] = parse(rgbB);
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const b = Math.round(b1 + (b2 - b1) * k);
  return `rgb(${r}, ${g}, ${b})`;
}

function solveJoint(hipX, hipY, footX, footY, len1, len2, bendSign) {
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

function closestPointOnSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) {
    return { x: x1, y: y1, dist: Math.hypot(px - x1, py - y1) };
  }
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return { x: cx, y: cy, dist: Math.hypot(px - cx, py - cy) };
}

function closestPointOnQuadCurve(px, py, x1, y1, cx, cy, x2, y2) {
  let bestX = x1;
  let bestY = y1;
  let bestDist = Infinity;
  const steps = 10;

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    const qx = inv * inv * x1 + 2 * inv * t * cx + t * t * x2;
    const qy = inv * inv * y1 + 2 * inv * t * cy + t * t * y2;
    const d = Math.hypot(px - qx, py - qy);
    if (d < bestDist) {
      bestDist = d;
      bestX = qx;
      bestY = qy;
    }
  }

  return { x: bestX, y: bestY, dist: bestDist };
}

module.exports = {
  GENTLE_CUSTOM_WEB_BASE_RADIUS,
  clamp,
  randomBetween,
  lerp,
  heightSafe,
  normalizeAngle,
  lerpHue,
  hslToString,
  hexToRgb,
  lerpHexColor,
  lerpRgbColor,
  solveJoint,
  closestPointOnSegment,
  closestPointOnQuadCurve
};