const path = require('path');
const { ipcRenderer } = require('electron');
const RealisticSpider = require(path.join(__dirname, '..', 'creatures', 'realistic_spider.js'));

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

const controlsEl = document.getElementById('controls');
const btnPause = document.getElementById('btn-pause');
const btnClearWeb = document.getElementById('btn-clear-web');
const btnQuit = document.getElementById('btn-quit');

const activeCreature = new RealisticSpider();

let isPaused = false;
let isInteractiveZone = false;
let cursorX = -9999;
let cursorY = -9999;

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  activeCreature.resize(canvas.width, canvas.height);
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  activeCreature.draw(ctx);
}

function isPointInControls(px, py) {
  if (!controlsEl) return false;
  const rect = controlsEl.getBoundingClientRect();
  return px >= rect.left && px <= rect.right && py >= rect.top && py <= rect.bottom;
}

let lastTimestamp = performance.now();

function loop(now) {
  if (!document.hidden) {
    const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
    if (!isPaused) {
      activeCreature.update(dt, cursorX, cursorY, canvas.width, canvas.height);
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

  const interactive = activeCreature.isPointNear(cursorX, cursorY) || isPointInControls(cursorX, cursorY);
  if (interactive !== isInteractiveZone) {
    isInteractiveZone = interactive;
    ipcRenderer.send('set-ignore-mouse', !interactive);
  }
});

canvas.addEventListener('click', () => {
  if (!activeCreature.isPointNear(cursorX, cursorY)) return;
  activeCreature.toggleClicked();
});

btnPause.addEventListener('click', () => {
  isPaused = !isPaused;
  btnPause.textContent = isPaused ? 'Продолжить' : 'Пауза';
});

btnClearWeb.addEventListener('click', () => {
  if (typeof activeCreature.clearWebs === 'function') {
    activeCreature.clearWebs();
  }
});

btnQuit.addEventListener('click', () => {
  ipcRenderer.send('quit-app');
});

resizeCanvas();
requestAnimationFrame(loop);