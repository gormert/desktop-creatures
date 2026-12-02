const path = require('path');
const { ipcRenderer } = require('electron');
const Spider = require(path.join(__dirname, '..', 'creatures', 'spider.js'));
const RealisticSpider = require(path.join(__dirname, '..', 'creatures', 'realistic_spider.js'));
const Firefly = require(path.join(__dirname, '..', 'creatures', 'firefly.js'));
const Moth = require(path.join(__dirname, '..', 'creatures', 'moth.js'));

const MAX_MOTHS = 3;
const MIN_FIREFLIES = 1;
const MAX_FIREFLIES = 10;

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
const btnFireflyMinus = document.getElementById('btn-firefly-minus');
const btnFireflyPlus = document.getElementById('btn-firefly-plus');
const fireflyCountLabel = document.getElementById('firefly-count-label');

const chkMoth = document.getElementById('chk-moth');
const btnMothMinus = document.getElementById('btn-moth-minus');
const btnMothPlus = document.getElementById('btn-moth-plus');
const mothCountLabel = document.getElementById('moth-count-label');

const gentleSpider = new Spider();
const acidSpider = new RealisticSpider();
const firefliesPool = Array.from({ length: MAX_FIREFLIES }, (_, idx) => {
  const startHue = Math.round((360 / MAX_FIREFLIES) * idx);
  return new Firefly(window.innerWidth, window.innerHeight, { hue: startHue });
});
const mothsPool = Array.from({ length: MAX_MOTHS }, () => new Moth(window.innerWidth, window.innerHeight));

let desiredFireflyCount = 8;
let desiredMothCount = 1;
let activeCreatures = [];
const damageMarks = [];

let wasAcidSpiderChecked = chkAcidSpider.checked;
let openMenu = null;
let isPanelCollapsed = false;
let isPaused = false;
let isInteractiveZone = false;
let cursorX = -9999;
let cursorY = -9999;

function syncSteppers() {
  fireflyCountLabel.textContent = String(desiredFireflyCount);
  btnFireflyMinus.disabled = desiredFireflyCount <= MIN_FIREFLIES;
  btnFireflyPlus.disabled = desiredFireflyCount >= MAX_FIREFLIES;

  mothCountLabel.textContent = String(desiredMothCount);
  btnMothMinus.disabled = desiredMothCount <= 1;
  btnMothPlus.disabled = desiredMothCount >= MAX_MOTHS;
}

function collectCreatedWebs(activeGentleSpider, activeAcidSpider) {
  const createdWebs = [];

  if (activeAcidSpider && Array.isArray(activeAcidSpider.webs)) {
    for (const w of activeAcidSpider.webs) {
      if (w && w.progress > 0.35 && typeof w.centerX === 'number' && typeof w.centerY === 'number') {
        createdWebs.push({
          x: w.centerX,
          y: w.centerY,
          radius: w.radius ?? 98,
          isHomeCornerWeb: false,
          owner: 'realistic_spider',
          ref: w
        });
      }
    }
  }

  // Домашняя паутина Домовика (cornerWeb) для моли закрыта; учитываем созданную сеть Домовика (customWeb)
  const cw = activeGentleSpider?.customWeb;
  if (cw && cw.active && cw.progress > 0.35 && typeof cw.centerX === 'number' && typeof cw.centerY === 'number') {
    createdWebs.push({
      x: cw.centerX,
      y: cw.centerY,
      radius: 68 * (cw.scale ?? 1),
      isHomeCornerWeb: false,
      owner: 'gentle_spider',
      ref: cw
    });
  }

  if (activeGentleSpider && Array.isArray(activeGentleSpider.createdWebs)) {
    for (const gw of activeGentleSpider.createdWebs) {
      if (!gw || gw === activeGentleSpider.cornerWeb || gw === cw || gw.isHomeCornerWeb) continue;
      const wx = gw.x ?? gw.centerX;
      const wy = gw.y ?? gw.centerY;
      if (typeof wx === 'number' && typeof wy === 'number') {
        createdWebs.push({
          x: wx,
          y: wy,
          radius: gw.radius ?? gw.reach ?? 90,
          isHomeCornerWeb: false,
          owner: 'gentle_spider',
          ref: gw
        });
      }
    }
  }

  return createdWebs;
}

function rebuildActiveCreatures() {
  const list = [];
  if (chkGentleSpider.checked) list.push(gentleSpider);
  if (chkAcidSpider.checked) list.push(acidSpider);
  if (chkFirefly.checked) {
    for (let i = 0; i < desiredFireflyCount; i += 1) {
      list.push(firefliesPool[i]);
    }
  }
  if (chkMoth.checked) {
    for (let i = 0; i < desiredMothCount; i += 1) {
      list.push(mothsPool[i]);
    }
  }
  activeCreatures = list;
  syncSteppers();
  resizeCanvas();

  if (chkAcidSpider.checked && !wasAcidSpiderChecked && typeof acidSpider.respawnForSession === 'function') {
    acidSpider.respawnForSession(canvas.width, canvas.height, {
      gentleSpider: chkGentleSpider.checked ? gentleSpider : null
    });
  }
  wasAcidSpiderChecked = chkAcidSpider.checked;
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
  syncSteppers();
}

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  for (const c of activeCreatures) {
    c.resize(canvas.width, canvas.height);
  }
}

function drawDamageMarks() {
  if (damageMarks.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const mark of damageMarks) {
    const scale = 1.45;
    ctx.save();
    ctx.translate(mark.x, mark.y);
    ctx.rotate(mark.angle);
    ctx.scale(scale, scale);

    if (mark.shape === 'slit') {
      const halfLen = mark.len * 0.52;
      const halfThick = Math.max(2.6, mark.r * 0.34);

      ctx.fillStyle = 'rgba(6, 6, 8, 0.94)';
      ctx.strokeStyle = 'rgba(28, 28, 36, 0.95)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-halfLen, 0);
      ctx.quadraticCurveTo(0, -halfThick, halfLen, 0);
      ctx.quadraticCurveTo(0, halfThick, -halfLen, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(6, 6, 8, 0.94)';
      ctx.strokeStyle = 'rgba(28, 28, 36, 0.95)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      mark.points.forEach((pt, idx) => {
        if (idx === 0) {
          ctx.moveTo(pt.x, pt.y);
        } else {
          ctx.lineTo(pt.x, pt.y);
        }
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  ctx.restore();
}

function drawCreatureWithoutWebs(creature) {
  const origDrawWeb = typeof creature.drawWeb === 'function' ? creature.drawWeb : null;
  const origDrawCocoons = typeof creature.drawCocoonsAndWebs === 'function' ? creature.drawCocoonsAndWebs : null;

  if (origDrawWeb) creature.drawWeb = () => {};
  if (origDrawCocoons) creature.drawCocoonsAndWebs = () => {};

  try {
    creature.draw(ctx);
  } finally {
    if (origDrawWeb) creature.drawWeb = origDrawWeb;
    if (origDrawCocoons) creature.drawCocoonsAndWebs = origDrawCocoons;
  }
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawDamageMarks();

  if (chkGentleSpider.checked && typeof gentleSpider.drawWeb === 'function') {
    gentleSpider.drawWeb(ctx);
  }
  if (chkAcidSpider.checked) {
    if (typeof acidSpider.drawWeb === 'function') {
      acidSpider.drawWeb(ctx);
    }
    if (typeof acidSpider.drawCocoonsAndWebs === 'function') {
      acidSpider.drawCocoonsAndWebs(ctx);
    }
  }

  // 1. Мотыльки (включая кокон) — под пауками
  for (const c of activeCreatures) {
    if (c.id === 'moth') {
      drawCreatureWithoutWebs(c);
    }
  }

  // 2. Пауки — поверх мотыльков/коконов и паутин
  for (const c of activeCreatures) {
    if (c.id === 'spider' || c.id === 'realistic_spider') {
      drawCreatureWithoutWebs(c);
    }
  }

  // 3. Светлячки — поверх пауков
  for (const c of activeCreatures) {
    if (c.id === 'firefly') {
      drawCreatureWithoutWebs(c);
    }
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
      const activeFireflies = chkFirefly.checked
        ? firefliesPool.slice(0, desiredFireflyCount)
        : [];
      const activeMoths = chkMoth.checked
        ? mothsPool.slice(0, desiredMothCount)
        : [];
      const activeGentleSpider = chkGentleSpider.checked ? gentleSpider : null;
      const activeAcidSpider = chkAcidSpider.checked ? acidSpider : null;
      const createdWebs = collectCreatedWebs(activeGentleSpider, activeAcidSpider);

      for (const c of activeCreatures) {
        c.update(dt, cursorX, cursorY, canvas.width, canvas.height, {
          damageMarks,
          gentleSpider: activeGentleSpider,
          acidSpider: activeAcidSpider,
          fireflies: activeFireflies,
          moths: activeMoths,
          createdWebs
        });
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
      if (c.id === 'moth' && chkAcidSpider.checked && typeof acidSpider.attackMoth === 'function') {
        acidSpider.attackMoth(c, true);
        break;
      } else if (typeof c.toggleClicked === 'function') {
        c.toggleClicked();
        if (c.id === 'spider' || c.id === 'realistic_spider') {
          break;
        }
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

btnFireflyMinus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (desiredFireflyCount > MIN_FIREFLIES) {
    desiredFireflyCount -= 1;
    rebuildActiveCreatures();
  }
});

btnFireflyPlus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (desiredFireflyCount < MAX_FIREFLIES) {
    desiredFireflyCount += 1;
    if (!chkFirefly.checked) {
      chkFirefly.checked = true;
    }
    rebuildActiveCreatures();
  }
});

btnMothMinus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (desiredMothCount > 1) {
    desiredMothCount -= 1;
    rebuildActiveCreatures();
  }
});

btnMothPlus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (desiredMothCount < MAX_MOTHS) {
    desiredMothCount += 1;
    if (!chkMoth.checked) {
      chkMoth.checked = true;
    }
    rebuildActiveCreatures();
  }
});

btnPause.addEventListener('click', () => {
  isPaused = !isPaused;
  syncUI();
});

btnClearWeb.addEventListener('click', () => {
  damageMarks.length = 0;
  for (const c of activeCreatures) {
    if (typeof c.clearWebs === 'function') {
      c.clearWebs();
    }
  }
  acidSpider.cursorReaction = 'threat';
  acidSpider.cursorReactionTimer = 0;
  acidSpider.provocationSurgeTimer = 0;
  acidSpider.irritationPulse = 0;
  acidSpider.threatDisplayTimer = 0;

  for (const f of firefliesPool) {
    f.isTangled = false;
    f.tangledAge = 0;
    f.isConsumed = false;
    f.consumeFadeTimer = 0;
  }
});

btnQuit.addEventListener('click', () => {
  ipcRenderer.send('quit-app');
});

rebuildActiveCreatures();
syncUI();
requestAnimationFrame(loop);