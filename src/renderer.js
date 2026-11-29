const { ipcRenderer } = require('electron');

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

const MARGIN = 60;
const SCARE_ENTER_RADIUS = 95;
const SCARE_EXIT_RADIUS = 135;

let baseX = 300;
let baseY = 180;
let spiderX = baseX;
let spiderY = baseY;
let webCenterX = 300;
let webCenterY = 140;
let webRadius = 90;

let isClicked = false;
let isMouseOverSpider = false;
let cursorX = -9999;
let cursorY = -9999;

// Состояния паука: 'idle' | 'scared'
let state = 'idle';
let time = 0;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  webRadius = clamp(Math.min(canvas.width, canvas.height) * 0.12, 55, 120);
  webCenterX = clamp(canvas.width * 0.5, MARGIN + webRadius, canvas.width - MARGIN - webRadius);
  webCenterY = clamp(canvas.height * 0.22, MARGIN + webRadius, canvas.height * 0.45);

  baseX = webCenterX;
  baseY = webCenterY + 25;
}

function drawWeb(cx, cy, radius) {
  const spokes = 8;
  const rings = 3;

  ctx.save();
  ctx.strokeStyle = 'rgba(235, 235, 245, 0.45)';
  ctx.lineWidth = 1.1;

  for (let i = 0; i < spokes; i += 1) {
    const angle = (Math.PI * 2 * i) / spokes;
    const x2 = cx + Math.cos(angle) * radius;
    const y2 = cy + Math.sin(angle) * radius;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  for (let r = 1; r <= rings; r += 1) {
    const currentR = (radius / rings) * r;
    ctx.beginPath();
    for (let i = 0; i <= spokes; i += 1) {
      const angle = (Math.PI * 2 * i) / spokes;
      const px = cx + Math.cos(angle) * currentR;
      const py = cy + Math.sin(angle) * currentR;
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

function updateState() {
  const distToCursor = Math.hypot(cursorX - spiderX, cursorY - spiderY);

  if (state === 'idle' && distToCursor <= SCARE_ENTER_RADIUS) {
    state = 'scared';
  } else if (state === 'scared' && distToCursor >= SCARE_EXIT_RADIUS) {
    state = 'idle';
  }
}

function updateSpider(dt) {
  updateState();

  const speedFactor = state === 'scared' ? 3.2 : 1.0;
  time += dt * speedFactor;

  const maxOffset = Math.max(10, webRadius * (state === 'scared' ? 0.5 : 0.35));
  spiderX = clamp(baseX + Math.sin(time * 1.4) * maxOffset, MARGIN, canvas.width - MARGIN);
  spiderY = clamp(baseY + Math.cos(time * 2.1) * (maxOffset * 0.5), MARGIN, canvas.height - MARGIN);
}

function drawSpider(x, y) {
  let mainColor = '#1b1b20';
  let jointColor = '#2e2e38';

  if (state === 'scared') {
    mainColor = '#5e3424';
    jointColor = '#8c4d35';
  }
  if (isClicked) {
    mainColor = '#b83b3b';
    jointColor = '#d45555';
  }

  ctx.strokeStyle = 'rgba(235, 235, 245, 0.8)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(webCenterX, webCenterY);
  ctx.lineTo(x, y);
  ctx.stroke();

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const legSpeed = state === 'scared' ? 11 : 4.5;

  for (let i = 0; i < 4; i += 1) {
    const spread = (i - 1.5) * 0.35;
    const swing = Math.sin(time * legSpeed + i * 1.1) * (state === 'scared' ? 0.24 : 0.14);

    const leftAngle1 = Math.PI + spread + swing;
    const leftKneeX = x + Math.cos(leftAngle1) * 18;
    const leftKneeY = y + Math.sin(leftAngle1) * 18 - 6;
    const leftTipX = leftKneeX + Math.cos(leftAngle1 + 0.45) * 16;
    const leftTipY = leftKneeY + Math.sin(leftAngle1 + 0.45) * 16 + 10;

    ctx.strokeStyle = mainColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x - 6, y + (i - 1.5) * 3);
    ctx.lineTo(leftKneeX, leftKneeY);
    ctx.lineTo(leftTipX, leftTipY);
    ctx.stroke();

    const rightAngle1 = -spread - swing;
    const rightKneeX = x + Math.cos(rightAngle1) * 18;
    const rightKneeY = y + Math.sin(rightAngle1) * 18 - 6;
    const rightTipX = rightKneeX + Math.cos(rightAngle1 - 0.45) * 16;
    const rightTipY = rightKneeY + Math.sin(rightAngle1 - 0.45) * 16 + 10;

    ctx.beginPath();
    ctx.moveTo(x + 6, y + (i - 1.5) * 3);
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
  ctx.ellipse(x, y - 7, 9, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(x, y + 5, 7, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f2f2f7';
  ctx.beginPath();
  ctx.arc(x - 3, y + 10, 1.7, 0, Math.PI * 2);
  ctx.arc(x + 3, y + 10, 1.7, 0, Math.PI * 2);
  ctx.fill();
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawWeb(webCenterX, webCenterY, webRadius);
  drawSpider(spiderX, spiderY);
}

let lastTimestamp = performance.now();

function loop(now) {
  const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
  lastTimestamp = now;

  updateSpider(dt);
  render();

  requestAnimationFrame(loop);
}

window.addEventListener('resize', resizeCanvas);

window.addEventListener('mousemove', (e) => {
  cursorX = e.clientX;
  cursorY = e.clientY;

  const dx = cursorX - spiderX;
  const dy = cursorY - spiderY;
  const distance = Math.hypot(dx, dy);

  const nearSpider = distance <= 45;
  if (nearSpider !== isMouseOverSpider) {
    isMouseOverSpider = nearSpider;
    ipcRenderer.send('set-ignore-mouse', !nearSpider);
  }
});

canvas.addEventListener('click', () => {
  if (!isMouseOverSpider) return;
  isClicked = !isClicked;
});

resizeCanvas();
requestAnimationFrame(loop);