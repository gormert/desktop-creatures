const path = require('path');
const { ipcRenderer } = require('electron');
const Spider = require(path.join(__dirname, '..', 'creatures', 'spider.js'));
const RealisticSpider = require(path.join(__dirname, '..', 'creatures', 'realistic_spider.js'));
const Firefly = require(path.join(__dirname, '..', 'creatures', 'firefly.js'));
const Moth = require(path.join(__dirname, '..', 'creatures', 'moth.js'));

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

const panelWrap = document.getElementById('panel-wrap');
const btnTogglePanel = document.getElementById('btn-toggle-panel');
const spidersMenu = document.getElementById('spiders-menu');
const creaturesMenu = document.getElementById('creatures-menu');

const btnSpidersMenu = document.getElementById('btn-spiders-menu');
const btnCreaturesMenu = document.getElementById('btn-creatures-menu');
const btnPause = document.getElementById('btn-pause');
const btnClearWeb = document.getElementById('btn-clear-web');
const btnQuit = document.getElementById('btn-quit');

const chkGentleSpider = document.getElementById('chk-gentle-spider');
const chkAcidSpider = document.getElementById('chk-acid-spider');
const chkFirefly = document.getElementById('chk-firefly');
const chkMoth = document.getElementById('chk-moth');

const gentleSpider = new Spider();
const acidSpider = new RealisticSpider();
const firefly = new Firefly(window.innerWidth, window.innerHeight);
const moth = new Moth(window.innerWidth, window.innerHeight);

let activeCreatures = [];
let openMenu = null; // null | 'spiders' | 'creatures'
let isPanelCollapsed = false;
let isPaused = false;
let isInteractiveZone = false;
let cursorX = -9999;
let cursorY = -9999;

function rebuildActiveCreatures() {
  const list = [];
  if (chkGentleSpider.checked) list.push(gentleSpider);
  if (chkAcidSpider.checked) list.push(acidSpider);
  if (chkFirefly.checked) list.push(firefly);
  if (chkMoth.checked) list.push(moth);
  activeCreatures = list;
  resizeCanvas();
}

function syncUI() {
  panelWrap.classList.toggle('collapsed', isPanelCollapsed);
  btnTogglePanel.textContent = isPanelCollapsed ? '‹' : '›';

  const showSpidersMenu = !isPanelCollapsed && openMenu === 'spiders';
  const showCreaturesMenu = !isPanelCollapsed && openMenu === 'creatures';

  spidersMenu.classList.toggle('open', showSpidersMenu);
  creaturesMenu.classList.toggle('open', showCreaturesMenu);
  btnSpidersMenu.classList.toggle('active-menu', showSpidersMenu);
  btnCreaturesMenu.classList.toggle('active-menu', showCreaturesMenu);
  btnPause.textContent = isPaused ? 'Продовжити' : 'Пауза';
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

function isPointInPanel(px, py) {
  if (!panelWrap) return false;
  const rect = panelWrap.getBoundingClientRect();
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

  const interactive = isAnyCreatureNear(cursorX, cursorY) || isPointInPanel(cursorX, cursorY);
  if (interactive !== isInteractiveZone) {
    isInteractiveZone = interactive;
    ipcRenderer.send('set-ignore-mouse', !interactive);
  }
});

canvas.addEventListener('click', () => {
  if (openMenu !== null) {
    openMenu = null;
    syncUI();
  }

  for (const c of activeCreatures) {
    if (typeof c.isPointNear === 'function' && c.isPointNear(cursorX, cursorY)) {
      if (typeof c.toggleClicked === 'function') {
        c.toggleClicked();
      }
    }
  }
});

btnTogglePanel.addEventListener('click', (e) => {
  e.stopPropagation();
  isPanelCollapsed = !isPanelCollapsed;
  if (isPanelCollapsed) {
    openMenu = null;
  }
  syncUI();
});

btnSpidersMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  if (isPanelCollapsed) return;
  openMenu = openMenu === 'spiders' ? null : 'spiders';
  syncUI();
});

btnCreaturesMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  if (isPanelCollapsed) return;
  openMenu = openMenu === 'creatures' ? null : 'creatures';
  syncUI();
});

chkGentleSpider.addEventListener('change', rebuildActiveCreatures);
chkAcidSpider.addEventListener('change', rebuildActiveCreatures);
chkFirefly.addEventListener('change', rebuildActiveCreatures);
chkMoth.addEventListener('change', rebuildActiveCreatures);

btnPause.addEventListener('click', () => {
  isPaused = !isPaused;
  syncUI();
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

rebuildActiveCreatures();
syncUI();
requestAnimationFrame(loop);