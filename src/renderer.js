const path = require('path');
const { ipcRenderer } = require('electron');
const Spider = require(path.join(__dirname, '..', 'creatures', 'spider.js'));

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

const activeCreature = new Spider();

let isMouseOverCreature = false;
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

let lastTimestamp = performance.now();

function loop(now) {
  if (!document.hidden) {
    const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
    activeCreature.update(dt, cursorX, cursorY, canvas.width, canvas.height);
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

  const near = activeCreature.isPointNear(cursorX, cursorY);
  if (near !== isMouseOverCreature) {
    isMouseOverCreature = near;
    ipcRenderer.send('set-ignore-mouse', !near);
  }
});

canvas.addEventListener('click', () => {
  if (!isMouseOverCreature) return;
  activeCreature.toggleClicked();
});

resizeCanvas();
requestAnimationFrame(loop);