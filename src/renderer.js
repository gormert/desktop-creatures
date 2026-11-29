const path = require('path');
const { ipcRenderer } = require('electron');
const Spider = require(path.join(__dirname, '..', 'creatures', 'spider.js'));
const RealisticSpider = require(path.join(__dirname, '..', 'creatures', 'realistic_spider.js'));

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

const controlsEl = document.getElementById('controls');
const btnCreatures = document.getElementById('btn-creatures');
const btnPause = document.getElementById('btn-pause');
const btnClearWeb = document.getElementById('btn-clear-web');
const btnQuit = document.getElementById('btn-quit');

const gentleSpider = new Spider();
const acidSpider = new RealisticSpider();

// Режимы: 0 = оба паука, 1 = только добрый паук, 2 = только кислотный паук
const modes = [
  { label: 'Существа: Оба', creatures: [gentleSpider, acidSpider] },
  { label: 'Существа: Добрый', creatures: [gentleSpider] },
  { label: 'Существа: Кислотный', creatures: [acidSpider] }
];

let modeIndex = 0;
let activeCreatures = modes[modeIndex].creatures;

let isPaused = false;
let isInteractiveZone = false;
let cursorX = -9999;
let cursorY = -9999;

function syncModeButton() {
  btnCreatures.textContent = modes[modeIndex].label;
}

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  for (const c of activeCreatures) {
    c.resize(canvas.width, canvas.height);
  }
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const c of activeCreatures) {
    c.draw(ctx);
  }
}

function isPointInControls(px, py) {
  if (!controlsEl) return false;
  const rect = controlsEl.getBoundingClientRect();
  return px >= rect.left && px <= rect.right && py >= rect.top && py <= rect.bottom;
}

function isAnyCreatureNear(px, py) {
  return activeCreatures.some((c) => typeof c.isPointNear === 'function' && c.isPointNear(px, py));
}

let lastTimestamp = performance.now();

function loop(now) {
  if (!document.hidden) {
    const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
    if (!isPaused) {
      for (const c of activeCreatures) {
        c.update(dt, cursorX, cursorY, canvas.width, canvas.height);
      }
    }
    render();
  }
  lastTimestamp = now;

  requestAnimationFrame(loop);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    lastTimestamp = performance.now();
  }
});

window.addEventListener('resize', resizeCanvas);

window.addEventListener('mousemove', (e) => {
  cursorX = e.clientX;
  cursorY = e.clientY;

  const interactive = isAnyCreatureNear(cursorX, cursorY) || isPointInControls(cursorX, cursorY);
  if (interactive !== isInteractiveZone) {
    isInteractiveZone = interactive;
    ipcRenderer.send('set-ignore-mouse', !interactive);
  }
});

canvas.addEventListener('click', () => {
  for (const c of activeCreatures) {
    if (typeof c.isPointNear === 'function' && c.isPointNear(cursorX, cursorY)) {
      if (typeof c.toggleClicked === 'function') {
        c.toggleClicked();
      }
    }
  }
});

btnCreatures.addEventListener('click', () => {
  modeIndex = (modeIndex + 1) % modes.length;
  activeCreatures = modes[modeIndex].creatures;
  syncModeButton();
  resizeCanvas();
});

btnPause.addEventListener('click', () => {
  isPaused = !isPaused;
  btnPause.textContent = isPaused ? 'Продолжить' : 'Пауза';
});

btnClearWeb.addEventListener('click', () => {
  for (const c of activeCreatures) {
    if (typeof c.clearWebs === 'function') {
      c.clearWebs();
    }
  }
});

btnQuit.addEventListener('click', () => {
  ipcRenderer.send('quit-app');
});

syncModeButton();
resizeCanvas();
requestAnimationFrame(loop);