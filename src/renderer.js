const path = require('path');
const { ipcRenderer } = require('electron');
const Spider = require(path.join(__dirname, '..', 'creatures', 'spider.js'));
const RealisticSpider = require(path.join(__dirname, '..', 'creatures', 'realistic_spider.js'));
const Firefly = require(path.join(__dirname, '..', 'creatures', 'firefly.js'));
const Moth = require(path.join(__dirname, '..', 'creatures', 'moth.js'));

const MAX_MOTHS = 3;
const MIN_FIREFLIES = 1;
const MAX_FIREFLIES = 10;
const GENTLE_CUSTOM_WEB_BASE_RADIUS = 72;

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

const panelWrap = document.getElementById('panel-wrap');
const mainPanelDock = document.getElementById('main-panel-dock');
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

function getViewportSize() {
  return {
    width: Math.max(200, window.innerWidth || 1280),
    height: Math.max(200, window.innerHeight || 720)
  };
}

const initialViewport = getViewportSize();
const gentleSpider = new Spider();
const acidSpider = new RealisticSpider({
  boundsWidth: initialViewport.width,
  boundsHeight: initialViewport.height
});
const firefliesPool = Array.from({ length: MAX_FIREFLIES }, (_, idx) => {
  const startHue = Math.round((360 / MAX_FIREFLIES) * idx);
  return new Firefly(initialViewport.width, initialViewport.height, { hue: startHue });
});
const mothsPool = Array.from({ length: MAX_MOTHS }, () => new Moth(initialViewport.width, initialViewport.height));

let viewportWidth = initialViewport.width;
let viewportHeight = initialViewport.height;
let currentDpr = 1;

let desiredFireflyCount = 8;
let desiredMothCount = 1;
let activeCreatures = [];
const damageMarks = [];

let isInitialBoot = true;
let wasGentleSpiderChecked = chkGentleSpider.checked;
let wasAcidSpiderChecked = chkAcidSpider.checked;
let openMenu = null;
let isPanelCollapsed = true;
let isPaused = false;
let isInteractiveZone = false;
let cursorX = -9999;
let cursorY = -9999;

let nextEcosystemEventId = 1;
let lastEcosystemEventEmitMs = 0;
let activeEcosystemEvent = null;
let activeEcosystemEventExpiresMs = 0;
const seenTangledMothRefs = new WeakSet();
let lastKnownCocoonCount = 0;

function isSpiderLeaving(spider, isChecked) {
  return Boolean(
    spider &&
    !isChecked &&
    !spider.exitComplete &&
    (spider.state === 'brush_cleanup' || spider.state === 'exiting')
  );
}

function isAcidSpiderLeaving() {
  return isSpiderLeaving(acidSpider, chkAcidSpider.checked);
}

function isGentleSpiderLeaving() {
  return isSpiderLeaving(gentleSpider, chkGentleSpider.checked);
}

function resetSingleMoth(moth, options = {}) {
  if (!moth) return;
  const { keepCocooned = false } = options;
  if (typeof moth.clearEntanglement === 'function') {
    moth.clearEntanglement();
  } else {
    moth.tangledInWeb = null;
    moth.tangleTimer = 0;
    moth.tangleAnchorX = null;
    moth.tangleAnchorY = null;
  }
  if (!keepCocooned) {
    moth.cocoonProgress = 0;
    moth.opacity = 1;
    if (moth.state === 'targeted' || moth.state === 'cocooned' || moth.state === 'eliminated') {
      moth.state = 'flutter';
    }
  } else if (moth.state === 'targeted') {
    moth.state = 'flutter';
  }
}

function resetSingleFirefly(firefly) {
  if (!firefly) return;
  if (typeof firefly.releaseFromWeb === 'function') {
    firefly.releaseFromWeb();
  } else if (typeof firefly.clearEntanglementState === 'function') {
    firefly.clearEntanglementState();
  } else {
    firefly.isTangled = false;
    firefly.tangledAge = 0;
    firefly.tangledWebType = null;
    firefly.tangledWebRef = null;
    firefly.tangleAnchorX = null;
    firefly.tangleAnchorY = null;
  }
  if (typeof firefly.calmAlertFlashes === 'function') {
    firefly.calmAlertFlashes();
  }
  firefly.isConsumed = false;
  firefly.consumeFadeTimer = 0;
}

function removeCocoonsForMoths(targetMothsSet) {
  if (!Array.isArray(acidSpider.cocoons) || acidSpider.cocoons.length === 0) return;

  for (let i = acidSpider.cocoons.length - 1; i >= 0; i -= 1) {
    const c = acidSpider.cocoons[i];
    if (!c) {
      acidSpider.cocoons.splice(i, 1);
      continue;
    }
    if (!targetMothsSet || !c.moth || !targetMothsSet.has(c.moth)) {
      if (acidSpider.activeCocoon === c) {
        acidSpider.activeCocoon = null;
      }
      if (c.moth) {
        resetSingleMoth(c.moth, { keepCocooned: false });
      }
      acidSpider.cocoons.splice(i, 1);
    }
  }
}

function cleanupInactivePools() {
  const activeFirefliesSet = new Set(chkFirefly.checked ? firefliesPool.slice(0, desiredFireflyCount) : []);
  const activeMothsSet = new Set(chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : []);

  for (const f of firefliesPool) {
    if (!activeFirefliesSet.has(f)) {
      resetSingleFirefly(f);
    }
  }

  for (const m of mothsPool) {
    if (!activeMothsSet.has(m)) {
      resetSingleMoth(m, { keepCocooned: false });
    }
  }

  removeCocoonsForMoths(activeMothsSet);

  if (gentleSpider.tangledTargetFirefly && !activeFirefliesSet.has(gentleSpider.tangledTargetFirefly)) {
    if (typeof gentleSpider.clearFireflyTaskState === 'function') {
      gentleSpider.clearFireflyTaskState();
    } else {
      gentleSpider.tangledTargetFirefly = null;
      gentleSpider.releaseAnimTimer = 0;
      gentleSpider.consumeAnimTimer = 0;
    }
  }

  if (gentleSpider.observedCustomMoth && !activeMothsSet.has(gentleSpider.observedCustomMoth)) {
    gentleSpider.observedCustomMoth = null;
    gentleSpider.mothObserveTimer = 0;
  }

  if (acidSpider.preyMoth && !activeMothsSet.has(acidSpider.preyMoth)) {
    if (typeof acidSpider.clearPreyTarget === 'function') {
      acidSpider.clearPreyTarget();
    } else {
      acidSpider.preyMoth = null;
      acidSpider.huntWindupTimer = 0;
    }
    if (acidSpider.state === 'hunt_moth') {
      acidSpider.state = 'prowl';
    }
  }
}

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

  const cw = activeGentleSpider?.customWeb;
  if (cw && cw.active && cw.progress > 0.35 && typeof cw.centerX === 'number' && typeof cw.centerY === 'number') {
    const customRadius =
      typeof activeGentleSpider.getCustomWebRadius === 'function'
        ? activeGentleSpider.getCustomWebRadius()
        : (cw.baseRadius ?? GENTLE_CUSTOM_WEB_BASE_RADIUS) * (cw.scale ?? 1);
    createdWebs.push({
      x: cw.centerX,
      y: cw.centerY,
      radius: customRadius,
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
          radius: gw.radius ?? (gw.baseRadius ?? GENTLE_CUSTOM_WEB_BASE_RADIUS) * (gw.scale ?? 1),
          isHomeCornerWeb: false,
          owner: 'gentle_spider',
          ref: gw
        });
      }
    }
  }

  return createdWebs;
}

function pollEcosystemEvent(now, activeMoths, activeAcidSpider) {
  if (activeEcosystemEvent && now >= activeEcosystemEventExpiresMs) {
    activeEcosystemEvent = null;
  }

  const cocoonsArr = Array.isArray(activeAcidSpider?.cocoons) ? activeAcidSpider.cocoons : [];
  if (cocoonsArr.length > lastKnownCocoonCount) {
    const newest = cocoonsArr[cocoonsArr.length - 1];
    if (newest && typeof newest.x === 'number' && typeof newest.y === 'number' && now - lastEcosystemEventEmitMs > 2800) {
      activeEcosystemEvent = {
        id: nextEcosystemEventId++,
        type: 'cocoon_created',
        x: newest.x,
        y: newest.y
      };
      activeEcosystemEventExpiresMs = now + 900;
      lastEcosystemEventEmitMs = now;
    }
  }
  lastKnownCocoonCount = cocoonsArr.length;

  for (const m of activeMoths) {
    if (!m) continue;
    if (m.tangledInWeb) {
      if (!seenTangledMothRefs.has(m) && now - lastEcosystemEventEmitMs > 2800) {
        seenTangledMothRefs.add(m);
        activeEcosystemEvent = {
          id: nextEcosystemEventId++,
          type: 'moth_entangled',
          x: m.x,
          y: m.y
        };
        activeEcosystemEventExpiresMs = now + 900;
        lastEcosystemEventEmitMs = now;
      }
    } else if (seenTangledMothRefs.has(m)) {
      seenTangledMothRefs.delete(m);
    }
  }

  return activeEcosystemEvent;
}

function buildActiveList() {
  const list = [];

  if (chkGentleSpider.checked || isGentleSpiderLeaving()) {
    list.push(gentleSpider);
  }
  if (chkAcidSpider.checked || isAcidSpiderLeaving()) {
    list.push(acidSpider);
  }
  if (chkFirefly.checked) {
    for (let i = 0; i < desiredFireflyCount; i += 1) {
      list.push(firefliesPool[i]);
    }
  }
  if (chkMoth.checked) {
    for (let i = 0; i < desiredMothCount; i += 1) {
      const m = mothsPool[i];
      if (m && (m.state === 'eliminated' || (m.state === 'cocooned' && !acidSpider.cocoons.some((c) => c && c.moth === m)))) {
        resetSingleMoth(m, { keepCocooned: false });
        if (typeof m.reset === 'function') {
          m.reset(viewportWidth, viewportHeight, true);
        }
      }
      list.push(m);
    }
  }

  return list;
}

function rebuildActiveCreatures() {
  const size = getViewportSize();
  viewportWidth = size.width;
  viewportHeight = size.height;

  cleanupInactivePools();

  if (isInitialBoot) {
    if (chkGentleSpider.checked && typeof gentleSpider.enterFromEdge === 'function') {
      gentleSpider.enterFromEdge(viewportWidth, viewportHeight, 'top-left', {
        moths: chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : [],
        fireflies: chkFirefly.checked ? firefliesPool.slice(0, desiredFireflyCount) : []
      });
    }
    if (chkAcidSpider.checked && typeof acidSpider.enterFromEdge === 'function') {
      acidSpider.enterFromEdge(viewportWidth, viewportHeight, 'bottom-right');
    }
    isInitialBoot = false;
  } else {
    if (chkGentleSpider.checked && !wasGentleSpiderChecked && typeof gentleSpider.enterFromEdge === 'function') {
      if (typeof gentleSpider.releaseGentleSpiderCreatures === 'function') {
        gentleSpider.releaseGentleSpiderCreatures(mothsPool, firefliesPool);
      }
      gentleSpider.exitComplete = false;
      gentleSpider.enterFromEdge(viewportWidth, viewportHeight, 'top-left', {
        moths: chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : [],
        fireflies: chkFirefly.checked ? firefliesPool.slice(0, desiredFireflyCount) : []
      });
    } else if (!chkGentleSpider.checked && wasGentleSpiderChecked && typeof gentleSpider.beginBrushCleanupAndExit === 'function') {
      gentleSpider.beginBrushCleanupAndExit(viewportWidth, viewportHeight, {
        acidSpider: chkAcidSpider.checked ? acidSpider : null,
        moths: chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : [],
        fireflies: chkFirefly.checked ? firefliesPool.slice(0, desiredFireflyCount) : []
      });
    }

    if (chkAcidSpider.checked && !wasAcidSpiderChecked && typeof acidSpider.respawnForSession === 'function') {
      if (typeof acidSpider.releaseTangledCreaturesFromWeb === 'function') {
        acidSpider.releaseTangledCreaturesFromWeb(null, mothsPool, firefliesPool);
      }
      acidSpider.respawnForSession(viewportWidth, viewportHeight, {
        gentleSpider: chkGentleSpider.checked ? gentleSpider : null,
        moths: chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : [],
        fireflies: chkFirefly.checked ? firefliesPool.slice(0, desiredFireflyCount) : []
      });
    } else if (!chkAcidSpider.checked && wasAcidSpiderChecked && typeof acidSpider.beginBrushCleanupAndExit === 'function') {
      acidSpider.beginBrushCleanupAndExit(viewportWidth, viewportHeight, {
        gentleSpider: chkGentleSpider.checked ? gentleSpider : null,
        moths: chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : [],
        fireflies: chkFirefly.checked ? firefliesPool.slice(0, desiredFireflyCount) : []
      });
    }
  }

  wasGentleSpiderChecked = chkGentleSpider.checked;
  wasAcidSpiderChecked = chkAcidSpider.checked;

  activeCreatures = buildActiveList();
  syncSteppers();
  resizeCanvas();
}

function positionPopoverAboveButton(popoverEl, anchorBtn) {
  const dockEl = mainPanelDock || document.getElementById('main-panel-dock');
  if (!popoverEl || !anchorBtn || !dockEl) return;

  const dockRect = dockEl.getBoundingClientRect();
  const btnRect = anchorBtn.getBoundingClientRect();
  const popW = popoverEl.offsetWidth || 184;
  const btnCenterInDock = (btnRect.left - dockRect.left) + btnRect.width * 0.5;

  const minLeft = 8;
  const maxLeft = Math.max(minLeft, dockRect.width - popW - 8);
  const desiredLeft = btnCenterInDock - popW * 0.5;
  const clampedLeft = Math.max(minLeft, Math.min(maxLeft, desiredLeft));

  popoverEl.style.setProperty('--popover-left', `${Math.round(clampedLeft)}px`);
  const arrowLeft = Math.max(14, Math.min(popW - 18, btnCenterInDock - clampedLeft - 4.5));
  popoverEl.style.setProperty('--arrow-left', `${Math.round(arrowLeft)}px`);
}

function syncUI() {
  panelWrap.classList.toggle('collapsed', isPanelCollapsed);
  btnTogglePanel.textContent = isPanelCollapsed ? '‹' : '›';
  btnTogglePanel.title = isPanelCollapsed ? 'Розгорнути панель' : 'Згорнути панель';
  btnTogglePanel.setAttribute('aria-label', isPanelCollapsed ? 'Розгорнути панель' : 'Згорнути панель');

  const showSpidersMenu = !isPanelCollapsed && openMenu === 'spiders';
  const showCreaturesMenu = !isPanelCollapsed && openMenu === 'creatures';

  if (showSpidersMenu) {
    positionPopoverAboveButton(spidersMenu, btnSpidersMenu);
  }
  if (showCreaturesMenu) {
    positionPopoverAboveButton(creaturesMenu, btnCreaturesMenu);
  }

  spidersMenu.classList.toggle('open', showSpidersMenu);
  creaturesMenu.classList.toggle('open', showCreaturesMenu);
  btnSpidersMenu.classList.toggle('active-menu', showSpidersMenu);
  btnCreaturesMenu.classList.toggle('active-menu', showCreaturesMenu);

  btnPause.textContent = isPaused ? '▶' : '⏸';
  btnPause.classList.toggle('is-paused', isPaused);
  btnPause.title = isPaused ? 'Пуск' : 'Пауза';
  btnPause.setAttribute('aria-label', isPaused ? 'Пуск' : 'Пауза');
  syncSteppers();
}

function applyCanvasDprTransform() {
  ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
}

function resizeCanvas() {
  const size = getViewportSize();
  viewportWidth = size.width;
  viewportHeight = size.height;
  currentDpr = Math.max(1, window.devicePixelRatio || 1);

  const targetPixelW = Math.max(1, Math.round(viewportWidth * currentDpr));
  const targetPixelH = Math.max(1, Math.round(viewportHeight * currentDpr));
  if (canvas.width !== targetPixelW) canvas.width = targetPixelW;
  if (canvas.height !== targetPixelH) canvas.height = targetPixelH;

  applyCanvasDprTransform();

  for (const c of activeCreatures) {
    if (c && typeof c.resize === 'function') {
      c.resize(viewportWidth, viewportHeight);
    }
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
    } else if (Array.isArray(mark.points) && mark.points.length > 0) {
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

function drawCreatureBodyOnly(creature) {
  if (!creature || typeof creature.draw !== 'function') return;
  creature.draw(ctx, { skipWebs: true, skipCocoons: true });
}

function render() {
  applyCanvasDprTransform();
  ctx.clearRect(0, 0, viewportWidth, viewportHeight);
  drawDamageMarks();

  const showGentle = chkGentleSpider.checked || isGentleSpiderLeaving();
  const showAcid = chkAcidSpider.checked || isAcidSpiderLeaving();

  if (showGentle && typeof gentleSpider.drawWeb === 'function') {
    gentleSpider.drawWeb(ctx);
  }
  if (showAcid) {
    if (typeof acidSpider.drawWeb === 'function') {
      acidSpider.drawWeb(ctx);
    }
    if (typeof acidSpider.drawCocoonsAndWebs === 'function') {
      acidSpider.drawCocoonsAndWebs(ctx);
    }
  }

  // 1. Мотыльки (включая кокон) — под пауками
  for (const c of activeCreatures) {
    if (c && c.id === 'moth') {
      drawCreatureBodyOnly(c);
    }
  }

  // 2. Пауки — поверх мотыльков/коконов и паутин
  for (const c of activeCreatures) {
    if (c && (c.id === 'spider' || c.id === 'realistic_spider')) {
      drawCreatureBodyOnly(c);
    }
  }

  // 3. Светлячки — поверх пауков
  for (const c of activeCreatures) {
    if (c && c.id === 'firefly') {
      drawCreatureBodyOnly(c);
    }
  }
}

function isRectContainingPoint(el, px, py) {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  return px >= rect.left && px <= rect.right && py >= rect.top && py <= rect.bottom;
}

function isPointInPanel(px, py) {
  if (isRectContainingPoint(panelWrap, px, py)) return true;
  if (openMenu === 'spiders' && isRectContainingPoint(spidersMenu, px, py)) return true;
  if (openMenu === 'creatures' && isRectContainingPoint(creaturesMenu, px, py)) return true;
  return false;
}

function isAnyCreatureNear(px, py) {
  return activeCreatures.some((c) => c && typeof c.isPointNear === 'function' && c.isPointNear(px, py));
}

function updateMousePassthrough(px, py) {
  const interactive = isAnyCreatureNear(px, py) || isPointInPanel(px, py);
  if (interactive !== isInteractiveZone) {
    isInteractiveZone = interactive;
    ipcRenderer.send('set-ignore-mouse', !interactive);
  }
}

function clearCursorPosition() {
  cursorX = -9999;
  cursorY = -9999;
  updateMousePassthrough(cursorX, cursorY);
}

let lastTimestamp = performance.now();

function loop(now) {
  if (!document.hidden) {
    const size = getViewportSize();
    const nextDpr = Math.max(1, window.devicePixelRatio || 1);
    if (size.width !== viewportWidth || size.height !== viewportHeight || nextDpr !== currentDpr) {
      resizeCanvas();
    }

    const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
    if (!isPaused) {
      const activeFireflies = chkFirefly.checked
        ? firefliesPool.slice(0, desiredFireflyCount)
        : [];
      const activeMoths = chkMoth.checked
        ? mothsPool.slice(0, desiredMothCount)
        : [];
      const activeGentleSpider = (chkGentleSpider.checked || isGentleSpiderLeaving()) && !gentleSpider.exitComplete
        ? gentleSpider
        : null;
      const activeAcidSpider = (chkAcidSpider.checked || isAcidSpiderLeaving()) && !acidSpider.exitComplete
        ? acidSpider
        : null;
      const createdWebs = collectCreatedWebs(
        chkGentleSpider.checked ? gentleSpider : null,
        chkAcidSpider.checked ? acidSpider : null
      );
      const ecosystemEvent = pollEcosystemEvent(now, activeMoths, activeAcidSpider);

      for (const c of activeCreatures) {
        if (!c || typeof c.update !== 'function') continue;
        c.update(dt, cursorX, cursorY, viewportWidth, viewportHeight, {
          boundsWidth: viewportWidth,
          boundsHeight: viewportHeight,
          damageMarks,
          gentleSpider: activeGentleSpider,
          acidSpider: activeAcidSpider,
          fireflies: activeFireflies,
          moths: activeMoths,
          createdWebs,
          ecosystemEvent
        });
      }

      const exitingFinished =
        (!chkGentleSpider.checked && gentleSpider.exitComplete) ||
        (!chkAcidSpider.checked && acidSpider.exitComplete);
      if (exitingFinished) {
        rebuildActiveCreatures();
      }
    }
    render();
    if (cursorX > -5000 && cursorY > -5000) {
      updateMousePassthrough(cursorX, cursorY);
    }
  }
  lastTimestamp = now;

  requestAnimationFrame(loop);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    lastTimestamp = performance.now();
  }
});

document.addEventListener('mouseleave', clearCursorPosition);
window.addEventListener('blur', clearCursorPosition);

window.addEventListener('resize', () => {
  resizeCanvas();
  if (openMenu !== null) {
    syncUI();
  }
});

window.addEventListener('mousemove', (e) => {
  cursorX = e.clientX;
  cursorY = e.clientY;
  updateMousePassthrough(cursorX, cursorY);
});

canvas.addEventListener('click', (e) => {
  const clickX = typeof e.clientX === 'number' ? e.clientX : cursorX;
  const clickY = typeof e.clientY === 'number' ? e.clientY : cursorY;
  cursorX = clickX;
  cursorY = clickY;

  if (openMenu !== null) {
    openMenu = null;
    syncUI();
  }

  const activeMoths = chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : [];
  let nearestCreature = null;
  let nearestDist = Infinity;

  for (const c of activeCreatures) {
    if (!c || typeof c.isPointNear !== 'function' || !c.isPointNear(clickX, clickY)) continue;
    const d = typeof c.x === 'number' && typeof c.y === 'number'
      ? Math.hypot(clickX - c.x, clickY - c.y)
      : 0;
    if (d < nearestDist) {
      nearestDist = d;
      nearestCreature = c;
    }
  }

  if (nearestCreature) {
    if (nearestCreature.id === 'moth' && chkAcidSpider.checked && typeof acidSpider.attackMoth === 'function') {
      acidSpider.attackMoth(nearestCreature, true, activeMoths);
    } else if (nearestCreature.id === 'firefly' && typeof nearestCreature.toggleClicked === 'function') {
      nearestCreature.toggleClicked(firefliesPool);
    } else if (typeof nearestCreature.toggleClicked === 'function') {
      nearestCreature.toggleClicked(viewportWidth, viewportHeight);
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
  if (!isPaused) {
    lastTimestamp = performance.now();
  }
  syncUI();
});

btnClearWeb.addEventListener('click', () => {
  const size = getViewportSize();
  viewportWidth = size.width;
  viewportHeight = size.height;

  activeEcosystemEvent = null;
  activeEcosystemEventExpiresMs = 0;
  lastKnownCocoonCount = 0;

  damageMarks.length = 0;
  for (const c of activeCreatures) {
    if (c && typeof c.clearWebs === 'function') {
      c.clearWebs(mothsPool, firefliesPool, viewportWidth, viewportHeight);
    }
  }
  if (typeof gentleSpider.clearWebs === 'function') {
    gentleSpider.clearWebs(mothsPool, firefliesPool, viewportWidth, viewportHeight);
  }
  if (typeof acidSpider.clearWebs === 'function') {
    acidSpider.clearWebs(mothsPool, firefliesPool, viewportWidth, viewportHeight);
  }
  removeCocoonsForMoths(null);
  if (typeof acidSpider.clearPreyTarget === 'function') {
    acidSpider.clearPreyTarget();
  }
  acidSpider.cursorReaction = 'threat';
  acidSpider.cursorReactionTimer = 0;
  acidSpider.provocationSurgeTimer = 0;
  acidSpider.irritationPulse = 0;
  acidSpider.threatDisplayTimer = 0;

  for (const f of firefliesPool) {
    resetSingleFirefly(f);
  }
});

btnQuit.addEventListener('click', () => {
  ipcRenderer.send('quit-app');
});

rebuildActiveCreatures();
syncUI();
requestAnimationFrame(loop);