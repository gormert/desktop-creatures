const { ipcRenderer } = require('electron');

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

const MARGIN = 60;
let baseX = 300;
let baseY = 180;
let spiderX = baseX;
let spiderY = baseY;
let isClicked = false;
let isMouseOverSpider = false;
let time = 0;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  baseX = clamp(canvas.width * 0.5, MARGIN, canvas.width - MARGIN);
  baseY = clamp(canvas.height * 0.25, MARGIN, canvas.height - MARGIN);
}

function updateSpider(dt) {
  time += dt;
  // Лёгкое покачивание в пределах габаритов экрана
  spiderX = clamp(baseX + Math.sin(time * 1.4) * 18, MARGIN, canvas.width - MARGIN);
  spiderY = clamp(baseY + Math.cos(time * 2.1) * 10, MARGIN, canvas.height - MARGIN);
}

function drawSpider(x, y) {
  const bodyColor = isClicked ? '#a63a3a' : '#1e1e24';

  // Нить от верхнего края рабочей области до паука
  ctx.strokeStyle = 'rgba(235, 235, 245, 0.75)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, y);
  ctx.stroke();

  // 8 лапок
  ctx.strokeStyle = bodyColor;
  ctx.lineWidth = 2.5;
  for (let i = -1.5; i <= 1.5; i += 1) {
    const legOffsetY = i * 6;
    const legSwing = Math.sin(time * 4 + i) * 2;

    ctx.beginPath();
    ctx.moveTo(x - 8, y + legOffsetY);
    ctx.lineTo(x - 24, y + legOffsetY - 6 + legSwing);
    ctx.lineTo(x - 32, y + legOffsetY + 8);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + 8, y + legOffsetY);
    ctx.lineTo(x + 24, y + legOffsetY - 6 - legSwing);
    ctx.lineTo(x + 32, y + legOffsetY + 8);
    ctx.stroke();
  }

  // Тельце паука
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.arc(x, y, 10, 0, Math.PI * 2);
  ctx.fill();
}

let lastTimestamp = performance.now();

function loop(now) {
  const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
  lastTimestamp = now;

  updateSpider(dt);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawSpider(spiderX, spiderY);

  requestAnimationFrame(loop);
}

window.addEventListener('resize', resizeCanvas);

window.addEventListener('mousemove', (e) => {
  const dx = e.clientX - spiderX;
  const dy = e.clientY - spiderY;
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