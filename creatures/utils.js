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

const TWO_PI = Math.PI * 2;

function normalizeAngle(angle) {
  if (!Number.isFinite(angle)) return 0;
  let a = (angle + Math.PI) % TWO_PI;
  if (a < 0) a += TWO_PI;
  return a - Math.PI;
}

function lerpHue(h1, h2, t) {
  const a = ((h1 % 360) + 360) % 360;
  const b = ((h2 % 360) + 360) % 360;
  let diff = b - a;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return (((a + diff * t) % 360) + 360) % 360;
}

const _hslStringCache = new Map();
const MAX_HSL_CACHE_SIZE = 1024;

function hslToString(h, s, l, alpha = 1) {
  const hi = Math.round(((h % 360) + 360) % 360) % 360;
  const si = Math.round(clamp(s, 0, 100));
  const li = Math.round(clamp(l, 0, 100));
  const ai = alpha >= 0.995 ? 100 : Math.round(clamp(alpha, 0, 1) * 100);
  const key = (hi << 21) | (si << 14) | (li << 7) | ai;

  let str = _hslStringCache.get(key);
  if (str !== undefined) return str;

  str = ai === 100
    ? `hsl(${hi},${si}%,${li}%)`
    : `hsla(${hi},${si}%,${li}%,${ai / 100})`;

  if (_hslStringCache.size >= MAX_HSL_CACHE_SIZE) {
    const oldestKey = _hslStringCache.keys().next().value;
    if (oldestKey !== undefined) {
      _hslStringCache.delete(oldestKey);
    }
  }
  _hslStringCache.set(key, str);
  return str;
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

const _jointOut = { jointX: 0, jointY: 0 };

function solveJoint(hipX, hipY, footX, footY, len1, len2, bendSign) {
  const dx = footX - hipX;
  const dy = footY - hipY;
  const dist = Math.max(4, Math.min(len1 + len2 - 1.5, Math.hypot(dx, dy)));
  const baseAng = Math.atan2(dy, dx);
  const cosA = clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
  const angOffset = Math.acos(cosA) * bendSign;

  _jointOut.jointX = hipX + Math.cos(baseAng + angOffset) * len1;
  _jointOut.jointY = hipY + Math.sin(baseAng + angOffset) * len1;
  return _jointOut;
}

const _segOut = { x: 0, y: 0, dist: 0 };
const _quadOut = { x: 0, y: 0, dist: 0 };

function closestPointOnSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) {
    _segOut.x = x1;
    _segOut.y = y1;
    _segOut.dist = Math.hypot(px - x1, py - y1);
    return _segOut;
  }
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  _segOut.x = cx;
  _segOut.y = cy;
  _segOut.dist = Math.hypot(px - cx, py - cy);
  return _segOut;
}

function closestPointOnQuadCurve(px, py, x1, y1, cx, cy, x2, y2) {
  let bestX = x1;
  let bestY = y1;
  let bestDistSq = Infinity;
  const steps = 10;

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    const qx = inv * inv * x1 + 2 * inv * t * cx + t * t * x2;
    const qy = inv * inv * y1 + 2 * inv * t * cy + t * t * y2;
    const ddx = px - qx;
    const ddy = py - qy;
    const dSq = ddx * ddx + ddy * ddy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = qx;
      bestY = qy;
    }
  }

  _quadOut.x = bestX;
  _quadOut.y = bestY;
  _quadOut.dist = Math.sqrt(bestDistSq);
  return _quadOut;
}

const glowSpriteCache = new Map();

function getGlowSprite(hue) {
  if (typeof document === 'undefined') return null;
  const isWhite = hue === 'white';
  const bucket = isWhite ? 'white' : ((Math.round(hue / 15) * 15) % 360 + 360) % 360;
  let sprite = glowSpriteCache.get(bucket);
  if (sprite) return sprite;

  const size = 64;
  const half = size * 0.5;
  sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const sctx = sprite.getContext('2d');

  const r = half - 4;
  const grad = sctx.createRadialGradient(half, half, 1, half, half, r);
  if (isWhite) {
    grad.addColorStop(0, 'hsla(48, 18%, 96%, 1)');
    grad.addColorStop(0.35, 'hsla(48, 12%, 92%, 0.42)');
    grad.addColorStop(0.68, 'hsla(48, 10%, 88%, 0.08)');
    grad.addColorStop(0.88, 'hsla(48, 8%, 85%, 0.01)');
    grad.addColorStop(1, 'hsla(48, 8%, 85%, 0)');
  } else {
    grad.addColorStop(0, `hsla(${bucket}, 98%, 74%, 1)`);
    grad.addColorStop(0.35, `hsla(${bucket}, 94%, 62%, 0.4)`);
    grad.addColorStop(0.68, `hsla(${bucket}, 88%, 54%, 0.08)`);
    grad.addColorStop(0.88, `hsla(${bucket}, 88%, 50%, 0.01)`);
    grad.addColorStop(1, `hsla(${bucket}, 88%, 50%, 0)`);
  }

  sctx.fillStyle = grad;
  sctx.beginPath();
  sctx.arc(half, half, r, 0, Math.PI * 2);
  sctx.fill();

  glowSpriteCache.set(bucket, sprite);
  return sprite;
}

const MAX_WEB_DEBRIS = 140;
const webDebrisList = [];

function pushWebDebrisSegment(x1, y1, x2, y2, alpha = 0.45, width = 0.85, originX = null, originY = null) {
  if (webDebrisList.length >= MAX_WEB_DEBRIS) {
    webDebrisList.shift();
  }
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(6, Math.hypot(dx, dy));
  const ang = Math.atan2(dy, dx);

  let pushVx = randomBetween(-22, 22);
  let pushVy = randomBetween(-14, 18);
  if (typeof originX === 'number' && typeof originY === 'number') {
    const ox = mx - originX;
    const oy = my - originY;
    const od = Math.hypot(ox, oy) || 1;
    pushVx += (ox / od) * randomBetween(10, 32);
    pushVy += (oy / od) * randomBetween(4, 18);
  }

  webDebrisList.push({
    x: mx,
    y: my,
    halfLen: Math.min(len * 0.46, 36),
    angle: ang,
    vAngle: randomBetween(-2.2, 2.2),
    vx: pushVx,
    vy: pushVy,
    gravity: randomBetween(55, 105),
    swayPhase: randomBetween(0, Math.PI * 2),
    swayFreq: randomBetween(2.2, 4.2),
    swayAmp: randomBetween(14, 30),
    bend: randomBetween(-6, 6),
    alpha: clamp(alpha, 0.16, 0.85),
    width: clamp(width, 0.55, 1.15),
    life: 1.0,
    decay: randomBetween(0.55, 0.95)
  });
}

function spawnWebBreakDebris(web, originX = null, originY = null) {
  if (!web) return;
  const progress = typeof web.progress === 'number' ? web.progress : 1;
  if (progress <= 0.04) return;

  const list = Array.isArray(web.segments)
    ? web.segments
    : Array.isArray(web.threads)
      ? web.threads
      : null;

  if (list && list.length > 0) {
    const cx = originX ?? web.centerX ?? null;
    const cy = originY ?? web.centerY ?? null;
    // Если нитей очень много, берём с шагом, чтобы не переполнять пул
    const step = list.length > 48 ? 2 : 1;
    for (let i = 0; i < list.length; i += step) {
      const seg = list[i];
      if (!seg || progress <= (seg.appearAt ?? 0)) continue;
      // Разрываем длинную нить на 2 обрывка
      const mx = (seg.x1 + seg.x2) * 0.5 + randomBetween(-3, 3);
      const my = (seg.y1 + seg.y2) * 0.5 + randomBetween(-3, 3);
      pushWebDebrisSegment(seg.x1, seg.y1, mx, my, seg.alpha ?? 0.42, seg.width ?? 0.85, cx, cy);
      if (Math.random() < 0.72) {
        pushWebDebrisSegment(mx, my, seg.x2, seg.y2, (seg.alpha ?? 0.42) * 0.9, seg.width ?? 0.8, cx, cy);
      }
    }
    return;
  }

  // Для угловой паутины Домовика (cornerWeb)
  if (typeof web.raysCount === 'number' && typeof web.reach === 'number') {
    const ox = web.x ?? 0;
    const oy = web.y ?? 0;
    const effReach = web.reach * (0.2 + 0.8 * clamp(progress, 0, 1));
    for (let i = 0; i < web.raysCount; i += 1) {
      const t = i / Math.max(1, web.raysCount - 1);
      const ang = t * (Math.PI * 0.5);
      const x1 = ox + Math.cos(ang) * (effReach * 0.25);
      const y1 = oy + Math.sin(ang) * (effReach * 0.25);
      const x2 = ox + Math.cos(ang) * effReach;
      const y2 = oy + Math.sin(ang) * effReach;
      pushWebDebrisSegment(x1, y1, x2, y2, 0.4, 0.85, ox, oy);
    }
  }
}

function spawnCocoonWebDebris(cocoon) {
  if (!cocoon || !cocoon.pattern || (cocoon.weaveProgress ?? 0) <= 0.05) return;
  const p = cocoon.pattern;
  const netRadius = 48 * Math.max(0.2, cocoon.weaveProgress);
  const cx = cocoon.x;
  const cy = cocoon.y;

  if (Array.isArray(p.spokeSpecs)) {
    for (let i = 0; i < p.spokeSpecs.length; i += 1) {
      const sp = p.spokeSpecs[i];
      const endX = cx + Math.cos(sp.angle) * netRadius * sp.lenScale;
      const endY = cy + Math.sin(sp.angle) * netRadius * sp.lenScale;
      pushWebDebrisSegment(cx, cy, endX, endY, 0.42 * cocoon.weaveProgress, 0.85, cx, cy);
    }
    for (let ring = 1; ring <= (p.ringCount || 1); ring += 1) {
      const r = netRadius * (ring * (p.ringCount === 1 ? 0.56 : 0.46));
      for (let i = 0; i < p.spokeSpecs.length; i += 1) {
        const sp1 = p.spokeSpecs[i];
        const sp2 = p.spokeSpecs[(i + 1) % p.spokeSpecs.length];
        const x1 = cx + Math.cos(sp1.angle) * r;
        const y1 = cy + Math.sin(sp1.angle) * r;
        const x2 = cx + Math.cos(sp2.angle) * r;
        const y2 = cy + Math.sin(sp2.angle) * r;
        pushWebDebrisSegment(x1, y1, x2, y2, 0.34 * cocoon.weaveProgress, 0.75, cx, cy);
      }
    }
  }
}

function updateWebDebris(dt) {
  if (webDebrisList.length === 0) return;
  const drag = Math.pow(0.45, dt);
  for (let i = webDebrisList.length - 1; i >= 0; i -= 1) {
    const d = webDebrisList[i];
    d.life -= d.decay * dt;
    if (d.life <= 0) {
      webDebrisList.splice(i, 1);
      continue;
    }
    d.swayPhase += dt * d.swayFreq;
    d.vx *= drag;
    d.vy = Math.min(135, d.vy + d.gravity * dt);
    d.x += (d.vx + Math.sin(d.swayPhase) * d.swayAmp) * dt;
    d.y += d.vy * dt;
    d.angle += d.vAngle * dt;
  }
}

function drawWebDebris(ctx) {
  if (webDebrisList.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgb(240, 244, 252)';
  for (let i = 0; i < webDebrisList.length; i += 1) {
    const d = webDebrisList[i];
    const a = clamp(d.alpha * d.life * d.life, 0, 0.9);
    if (a <= 0.01) continue;
    const cosA = Math.cos(d.angle);
    const sinA = Math.sin(d.angle);
    const x1 = d.x - cosA * d.halfLen;
    const y1 = d.y - sinA * d.halfLen;
    const x2 = d.x + cosA * d.halfLen;
    const y2 = d.y + sinA * d.halfLen;
    const bendOffset = d.bend + Math.sin(d.swayPhase * 1.3) * 2.5;
    const cx = d.x - sinA * bendOffset;
    const cy = d.y + cosA * bendOffset;

    ctx.globalAlpha = a;
    ctx.lineWidth = d.width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy, x2, y2);
    ctx.stroke();
  }
  ctx.restore();
}

function hasWebDebris() {
  return webDebrisList.length > 0;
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
  closestPointOnQuadCurve,
  getGlowSprite,
  spawnWebBreakDebris,
  spawnCocoonWebDebris,
  updateWebDebris,
  drawWebDebris,
  hasWebDebris
};