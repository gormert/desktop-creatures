const path = require('path');
const { ipcRenderer } = require('electron');
const Spider = require(path.join(__dirname, '..', 'creatures', 'spider.js'));
const RealisticSpider = require(path.join(__dirname, '..', 'creatures', 'realistic_spider.js'));
const Firefly = require(path.join(__dirname, '..', 'creatures', 'firefly.js'));
const Moth = require(path.join(__dirname, '..', 'creatures', 'moth.js'));
const StickInsect = require(path.join(__dirname, '..', 'creatures', 'stick_insect.js'));
const LightCentipede = require(path.join(__dirname, '..', 'creatures', 'light_centipede.js'));
const StagBeetle = require(path.join(__dirname, '..', 'creatures', 'stag_beetle.js'));
const RegentMantis = require(path.join(__dirname, '..', 'creatures', 'mantis.js'));
const Dragonfly = require(path.join(__dirname, '..', 'creatures', 'dragonfly.js'));
const EchoMoth = require(path.join(__dirname, '..', 'creatures', 'echo_moth.js'));
const {
  lerp,
  getGlowSprite: getConstellationGlowSprite,
  updateWebDebris,
  drawWebDebris,
  hasWebDebris
} = require(path.join(__dirname, '..', 'creatures', 'utils.js'));

const MAX_MOTHS = 8;
const MAX_STICK_INSECTS = 3;
const MAX_CENTIPEDES = 5;
const MAX_STAG_BEETLES = 3;
const MIN_FIREFLIES = 1;
const MAX_FIREFLIES = 13;
const GENTLE_CUSTOM_WEB_BASE_RADIUS = 72;

const TARGET_FPS = 30;
const IDLE_FPS = 20;
const BATTERY_IDLE_FPS = 12;
const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;
const IDLE_FRAME_INTERVAL_MS = 1000 / IDLE_FPS;
const BATTERY_IDLE_FRAME_INTERVAL_MS = 1000 / BATTERY_IDLE_FPS;
const STATIC_MARKS_CACHE_THRESHOLD = 8;

const WATCHER_CONFIG = {
  checkIntervalSec: 4.0,
  triggerChance: 0.16,
  cooldownMin: 900,  // 15 минут
  cooldownMax: 1200, // 20 минут
  pendingMin: 8,
  pendingMax: 18,
  gatherTimeout: 11.0,
  chewDuration: 4.8,
  pauseBeforeEyesMin: 1.5,
  pauseBeforeEyesMax: 3.0,
  watchDurationMin: 26,
  watchDurationMax: 44,
  scareRadius: 138,
  scareReturnMin: 2.0,
  scareReturnMax: 4.5
};

const CONSTELLATION_CONFIG = {
  checkIntervalSec: 4.0,
  triggerChance: 0.16,
  cooldownMin: 900,  // 15 минут
  cooldownMax: 1200, // 20 минут
  pendingMin: 6,
  pendingMax: 14,
  gatherTimeout: 9.5,
  orbitDurationMin: 15,
  orbitDurationMax: 22,
  climaxDuration: 1.75,
  disperseDuration: 0.85,
  swapIntervalMin: 2.5,
  swapIntervalMax: 4.4
};

const SPIDER_EVENT_CONFIG = {
  checkIntervalSec: 5.0,
  dialogueChance: 0.14,
  dialogueCooldownMin: 420, // 7 минут
  dialogueCooldownMax: 600, // 10 минут
  threadChance: 0.08,
  threadCooldownMin: 1200, // 20 минут
  threadCooldownMax: 1800, // 30 минут
  danceChance: 0.06,
  danceCooldownMin: 1200, // 20 минут
  danceCooldownMax: 1800 // 30 минут
};

const CRYSTAL_HARMONY_CONFIG = {
  checkIntervalSec: 4.0,
  triggerChance: 0.28,
  initialCooldownSec: 35,
  cooldownMin: 180, // 3 минуты
  cooldownMax: 300, // 5 минут
  durationMin: 14,
  durationMax: 20,
  echoBouncesMin: 5,
  echoBouncesMax: 7,
  echoIntervalMin: 2.2,
  echoIntervalMax: 3.2
};

const COZY_SCENE_CONFIG = {
  checkIntervalMin: 2.0,
  checkIntervalMax: 3.2,
  initialCooldownSec: 6,
  cooldownMin: 16,
  cooldownMax: 28,
  batteryIntervalMul: 1.8,
  batteryCooldownMul: 1.55,
  batteryDurationMul: 0.75,
  formationWeight: 0.28,
  chaosWeight: 0.24,
  randomSettleDelaySec: 2.4,
  wakeGraceMinSec: 4.0,
  wakeGraceMaxSec: 6.0,
  idleSkipThreshold: 0.30
};
const FORMATION_SHAPES = ['star', 'cube', 'diamond', 'circle'];

const DIALOGUE_GESTURES = ['wave_left', 'wave_right', 'wave_both', 'sway', 'bow'];

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

const panelWrap = document.getElementById('panel-wrap');
const mainPanelDock = document.getElementById('main-panel-dock');
const btnTogglePanel = document.getElementById('btn-toggle-panel');
const spidersMenu = document.getElementById('spiders-menu');
const creaturesMenu = document.getElementById('creatures-menu');

const btnSpidersMenu = document.getElementById('btn-spiders-menu');
const btnCreaturesMenu = document.getElementById('btn-creatures-menu');
const btnLang = document.getElementById('btn-lang');
const btnClearWeb = document.getElementById('btn-clear-web');
const btnRandomCreatures = document.getElementById('btn-random-creatures');
const btnDismissAll = document.getElementById('btn-dismiss-all');
const btnQuit = document.getElementById('btn-quit');
let lastDismissedSnapshot = null;

const I18N = {
  uk: {
    spidersTitle: 'Оберіть павуків:',
    gentleSpider: 'Домовик',
    acidSpider: 'Мисливець',
    creaturesTitle: 'Оберіть створіння:',
    mantis: 'Регент',
    dragonfly: 'Німфа',
    nymphGreen: 'Зелена Німфа',
    nymphBlue: 'Блакитна Німфа',
    nymphYellow: 'Жовта Німфа',
    nymphRed: 'Червона Німфа',
    nymphBlack: 'Чорна Німфа',
    fireflies: 'Вогники',
    firefliesCountTitle: 'Кількість вогників (0–13)',
    moth: 'Міль',
    mothCountTitle: 'Кількість молі (0–8)',
    crystal: 'Кристал',
    crystalCountTitle: 'Кількість кристалів (0–3)',
    guide: 'Провідник',
    guideCountTitle: 'Кількість провідників (0–5)',
    liquidator: 'Ліквідатор',
    liquidatorCountTitle: 'Кількість ліквідаторів (0–3)',
    spidersBtn: 'Павуки',
    creaturesBtn: 'Створіння',
    quitBtn: 'Вихід',
    expandPanel: 'Розгорнути панель',
    collapsePanel: 'Згорнути панель',
    clearWebTitle: 'Зцілити екран (виклик Ліквідатора)',
    randomCreaturesTitle: 'Випадковий набір створінь',
    dismissAllTitle: 'Відпустити всіх створінь',
    restoreAllTitle: 'Повернути відпущених створінь',
    langBtnText: 'UA',
    langBtnTitle: 'Switch to English',
    rememberChoice: "Запам'ятати вибір",
    rememberChoiceTitle: 'Зберігати обраних створінь між запусками'
  },
  en: {
    spidersTitle: 'Choose spiders:',
    gentleSpider: 'House Spider',
    acidSpider: 'Hunter',
    creaturesTitle: 'Choose creatures:',
    mantis: 'Cantor',
    dragonfly: 'Nymph',
    nymphGreen: 'Green Nymph',
    nymphBlue: 'Blue Nymph',
    nymphYellow: 'Yellow Nymph',
    nymphRed: 'Red Nymph',
    nymphBlack: 'Black Nymph',
    fireflies: 'Fireflies',
    firefliesCountTitle: 'Fireflies count (0–13)',
    moth: 'Moth',
    mothCountTitle: 'Moth count (0–8)',
    crystal: 'Crystal',
    crystalCountTitle: 'Crystal count (0–3)',
    guide: 'Guide',
    guideCountTitle: 'Guide count (0–5)',
    liquidator: 'Liquidator',
    liquidatorCountTitle: 'Liquidator count (0–3)',
    spidersBtn: 'Spiders',
    creaturesBtn: 'Creatures',
    quitBtn: 'Quit',
    expandPanel: 'Expand panel',
    collapsePanel: 'Collapse panel',
    clearWebTitle: 'Heal screen (summon Liquidator)',
    randomCreaturesTitle: 'Random creature mix',
    dismissAllTitle: 'Dismiss all creatures',
    restoreAllTitle: 'Restore dismissed creatures',
    langBtnText: 'EN',
    langBtnTitle: 'Перемкнути на українську',
    rememberChoice: 'Remember choice',
    rememberChoiceTitle: 'Save selected creatures between launches'
  }
};

let currentLang = (() => {
  try {
    return localStorage.getItem('desktop-creatures-lang') === 'en' ? 'en' : 'uk';
  } catch (_e) {
    return 'uk';
  }
})();

function syncDismissAllButton() {
  if (!btnDismissAll) return;
  const dict = I18N[currentLang] || I18N.uk;
  const canRestore = Boolean(lastDismissedSnapshot);
  const title = canRestore ? dict.restoreAllTitle : dict.dismissAllTitle;
  btnDismissAll.classList.toggle('is-restore', canRestore);
  btnDismissAll.title = title;
  btnDismissAll.setAttribute('aria-label', title);
}

function applyLanguage() {
  const dict = I18N[currentLang] || I18N.uk;
  document.documentElement.lang = currentLang;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key && dict[key]) {
      el.textContent = dict[key];
    }
  });

  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (key && dict[key]) {
      el.title = dict[key];
      if (el.hasAttribute('aria-label')) {
        el.setAttribute('aria-label', dict[key]);
      }
    }
  });

  if (btnLang) {
    btnLang.textContent = dict.langBtnText;
    btnLang.title = dict.langBtnTitle;
    btnLang.setAttribute('aria-label', dict.langBtnTitle);
  }
  syncDismissAllButton();
}

const chkGentleSpider = document.getElementById('chk-gentle-spider');
const chkAcidSpider = document.getElementById('chk-acid-spider');
const chkMantis = document.getElementById('chk-mantis');
const chkDragonfly = document.getElementById('chk-dragonfly');
const nymphMorphButtons = Array.from(document.querySelectorAll('.nymph-diamond'));
const chkFirefly = document.getElementById('chk-firefly');
const btnFireflyMinus = document.getElementById('btn-firefly-minus');
const btnFireflyPlus = document.getElementById('btn-firefly-plus');
const fireflyCountLabel = document.getElementById('firefly-count-label');

const chkMoth = document.getElementById('chk-moth');
const btnMothMinus = document.getElementById('btn-moth-minus');
const btnMothPlus = document.getElementById('btn-moth-plus');
const mothCountLabel = document.getElementById('moth-count-label');
const chkStickInsect = document.getElementById('chk-stick-insect');
const btnStickMinus = document.getElementById('btn-stick-minus');
const btnStickPlus = document.getElementById('btn-stick-plus');
const stickCountLabel = document.getElementById('stick-count-label');
const chkCentipede = document.getElementById('chk-centipede');
const btnCentipedeMinus = document.getElementById('btn-centipede-minus');
const btnCentipedePlus = document.getElementById('btn-centipede-plus');
const centipedeCountLabel = document.getElementById('centipede-count-label');
const chkStagBeetle = document.getElementById('chk-stag-beetle');
const btnStagMinus = document.getElementById('btn-stag-minus');
const btnStagPlus = document.getElementById('btn-stag-plus');
const stagCountLabel = document.getElementById('stag-count-label');
const chkRememberCreatures = document.getElementById('chk-remember-creatures');
const STORAGE_REMEMBER_KEY = 'desktop-creatures-remember';
const STORAGE_STATE_KEY = 'desktop-creatures-saved-state';

function clampVal(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randBetween(min, max) {
  return min + Math.random() * (max - min);
}

function getViewportSize() {
  return {
    width: Math.max(200, window.innerWidth || 1280),
    height: Math.max(200, window.innerHeight || 720)
  };
}

// Спрайты свечения берутся из общего кэша creatures/utils.js (getConstellationGlowSprite)

const initialViewport = getViewportSize();
let viewportWidth = initialViewport.width;
let viewportHeight = initialViewport.height;
let currentDpr = 1;

const gentleSpider = new Spider();
const acidSpider = new RealisticSpider({
  boundsWidth: initialViewport.width,
  boundsHeight: initialViewport.height
});
const firefliesPool = [];
const mothsPool = [];
const STICK_SCALES = [1.1, 1.14, 1.20];
const stickInsectsPool = [];
const CENTIPEDE_ARCHETYPES = ['guardian', 'courser', 'drifter'];
const CENTIPEDE_INITIAL_HUES = [165, 210, 38, 282, 142];
const centipedesPool = [];
const stagBeetlesPool = [];

function ensureFirefliesPool(count) {
  const target = Math.min(MAX_FIREFLIES, Math.max(0, count));
  while (firefliesPool.length < target) {
    const idx = firefliesPool.length;
    const startHue = Math.round((360 / MAX_FIREFLIES) * idx);
    firefliesPool.push(new Firefly(viewportWidth, viewportHeight, { hue: startHue }));
  }
}

function ensureMothsPool(count) {
  const target = Math.min(MAX_MOTHS, Math.max(0, count));
  while (mothsPool.length < target) {
    const idx = mothsPool.length;
    mothsPool.push(new Moth(viewportWidth, viewportHeight, { morphIndex: idx }));
  }
}

function ensureStickInsectsPool(count) {
  const target = Math.min(MAX_STICK_INSECTS, Math.max(0, count));
  while (stickInsectsPool.length < target) {
    const idx = stickInsectsPool.length;
    stickInsectsPool.push(
      new StickInsect(viewportWidth, viewportHeight, {
        scale: STICK_SCALES[idx] ?? 1.0
      })
    );
  }
}

function ensureCentipedesPool(count) {
  const target = Math.min(MAX_CENTIPEDES, Math.max(0, count));
  while (centipedesPool.length < target) {
    const idx = centipedesPool.length;
    centipedesPool.push(
      new LightCentipede(viewportWidth, viewportHeight, {
        archetype: CENTIPEDE_ARCHETYPES[idx % CENTIPEDE_ARCHETYPES.length],
        initialHue: CENTIPEDE_INITIAL_HUES[idx % CENTIPEDE_INITIAL_HUES.length]
      })
    );
  }
}

function ensureStagBeetlesPool(count) {
  const target = Math.min(MAX_STAG_BEETLES, Math.max(0, count));
  while (stagBeetlesPool.length < target) {
    stagBeetlesPool.push(new StagBeetle(viewportWidth, viewportHeight));
  }
}

const regentMantis = new RegentMantis(initialViewport.width, initialViewport.height);
const nymphDragonfly = new Dragonfly(initialViewport.width, initialViewport.height);
const echoMoth = new EchoMoth(initialViewport.width, initialViewport.height);

let desiredFireflyCount = 8;
let desiredMothCount = 1;
let prevActiveFireflyCount = 0;
let prevActiveMothCount = 0;
let desiredStickCount = 1;
let prevActiveStickCount = 0;
let desiredCentipedeCount = 1;
let prevActiveCentipedeCount = 0;
let desiredStagCount = 1;
let prevActiveStagCount = 0;
let activeCreatures = [];
const frameFireflies = [];
const frameMoths = [];
const frameStickInsects = [];
const frameCentipedes = [];
const frameStagBeetles = [];
const frameCreatedWebs = [];
const frameTangledWebs = new Set();
const frameContext = {
  boundsWidth: 0,
  boundsHeight: 0,
  damageMarks: null,
  gentleSpider: null,
  acidSpider: null,
  mantis: null,
  dragonfly: null,
  fireflies: frameFireflies,
  moths: frameMoths,
  stickInsects: frameStickInsects,
  centipedes: frameCentipedes,
  stagBeetles: frameStagBeetles,
  createdWebs: frameCreatedWebs,
  ecosystemEvent: null,
  watcherEvent: null,
  constellationEvent: null,
  mothLightEvent: null,
  mothPairEvent: null,
  echoMoth: null,
  crystalHarmonyEvent: null,
  spiderEvent: null,
  cozyScene: null,
  sceneSlot: null,
  idleBlend: 0,
  isOnBattery: false,
  wakeCascadeId: 0,
  postClearCalmTimer: 0,
  webPulses: null,
  onYellowNymphKaleidoscope: null
};

const damageMarks = [];
let staticMarksCanvas = null;
let staticMarksCtx = null;
let staticMarksDirty = true;
let lastStaticMarksCount = 0;

let isInitialBoot = true;
let wasGentleSpiderChecked = chkGentleSpider.checked;
let wasAcidSpiderChecked = chkAcidSpider.checked;
let wasMantisChecked = Boolean(chkMantis && chkMantis.checked);
let wasDragonflyChecked = Boolean(chkDragonfly && chkDragonfly.checked);
const VALID_NYMPH_MORPHS = ['red', 'yellow', 'green', 'blue', 'black'];
let selectedDragonflyMorph = 'green';
let pendingDragonflyMorph = null;
let hasSavedDragonflyMorph = false;
let lastNymphBodyClickMs = -9999;

// «Регулятор цветовой атмосферы» (Німфа: кисть + глобальный замок 8–10 минут + плавный возврат)
const atmosphereColorLock = {
  phase: 'idle', // 'idle' | 'sweeping' | 'locked' | 'releasing'
  morphKey: 'green',
  hue: 150,
  sat: 80,
  lit: 56,
  glowHue: 150,
  isDark: false,
  isWhite: false,
  lockTimer: 0,
  lockDuration: 0,
  releaseTimer: 0,
  releaseDuration: 22,
  strength: 0,
  lateCheckTimer: 0,
  paintedSet: new WeakSet()
};
const _paintCandidates = [];
const _waveFireflies = [];

function syncNymphMorphDiamonds() {
  const isOn = Boolean(chkDragonfly && chkDragonfly.checked);
  const liveMorph = (nymphDragonfly && !nymphDragonfly.exitComplete)
    ? nymphDragonfly.morphKey
    : selectedDragonflyMorph;
  for (let i = 0; i < nymphMorphButtons.length; i += 1) {
    const btn = nymphMorphButtons[i];
    const key = btn.getAttribute('data-morph');
    btn.classList.toggle('is-active', isOn && key === liveMorph && !pendingDragonflyMorph);
    btn.classList.toggle('is-pending', Boolean(pendingDragonflyMorph) && key === pendingDragonflyMorph);
  }
}

function releaseAtmosphereColorLock(smooth = true) {
  if (atmosphereColorLock.phase === 'idle') return;
  if (nymphDragonfly && !smooth) {
    nymphDragonfly.brushActive = false;
    nymphDragonfly.paintIsInitialSweep = false;
    nymphDragonfly.paintTarget = null;
    nymphDragonfly._paintQueueCount = 0;
  }
  if (!smooth) {
    atmosphereColorLock.phase = 'idle';
    atmosphereColorLock.lockTimer = 0;
    atmosphereColorLock.lockDuration = 0;
    atmosphereColorLock.releaseTimer = 0;
    atmosphereColorLock.strength = 0;
    atmosphereColorLock.lateCheckTimer = 0;
    atmosphereColorLock.paintedSet = new WeakSet();
    for (let i = 0; i < stickInsectsPool.length; i += 1) {
      if (stickInsectsPool[i]) {
        stickInsectsPool[i]._colorLocked = false;
      }
    }
    return;
  }
  if (atmosphereColorLock.phase !== 'releasing') {
    atmosphereColorLock.phase = 'releasing';
    atmosphereColorLock.releaseDuration = randBetween(15, 30);
    atmosphereColorLock.releaseTimer = atmosphereColorLock.releaseDuration;
    if (nymphDragonfly) {
      nymphDragonfly.brushActive = false;
      nymphDragonfly.paintIsInitialSweep = false;
    }
  }
}

function collectUnpaintedCreatures(out) {
  out.length = 0;
  const seen = atmosphereColorLock.paintedSet;
  let bestFirefly = null;
  let bestFireflyDSq = Infinity;
  const nx = nymphDragonfly ? nymphDragonfly.x : 0;
  const ny = nymphDragonfly ? nymphDragonfly.y : 0;

  for (let i = 0; i < activeCreatures.length; i += 1) {
    const c = activeCreatures[i];
    if (!c || c === nymphDragonfly || c.exitComplete || c.isExiting) continue;
    // Пауки и моль не окрашиваются (моль не излучает цвет)
    if (c.id === 'spider' || c.id === 'realistic_spider' || c.id === 'moth') continue;
    if (c.id === 'firefly') {
      if (c.isConsumed || seen.has(c)) continue;
      const dx = c.x - nx;
      const dy = c.y - ny;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestFireflyDSq) {
        bestFireflyDSq = dSq;
        bestFirefly = c;
      }
      continue;
    }
    if (seen.has(c)) continue;
    out.push(c);
  }
  // Для светлячков добавляем только одного ближайшего представителя — остальные окрасятся волной
  if (bestFirefly) {
    out.push(bestFirefly);
  }
  return out.length;
}

function startAtmospherePaintSweep(shadeIdx) {
  if (!nymphDragonfly || nymphDragonfly.exitComplete || nymphDragonfly.isExiting) return false;
  const pal = nymphDragonfly.getMorphPalette();
  const sh = pal[shadeIdx];
  if (!sh) return false;

  // Снимаем конкурирующие некритичные цветовые сцены, чтобы не было наложений
  resetCozyScene(false);
  resetCrystalHarmonyEvent(false);

  atmosphereColorLock.phase = 'sweeping';
  atmosphereColorLock.morphKey = nymphDragonfly.morphKey;
  atmosphereColorLock.hue = sh.hue;
  atmosphereColorLock.sat = sh.sat;
  atmosphereColorLock.lit = sh.lit;
  atmosphereColorLock.glowHue = typeof sh.glowHue === 'number' ? sh.glowHue : sh.hue;
  atmosphereColorLock.isDark = Boolean(sh.isDark);
  atmosphereColorLock.isWhite = Boolean(sh.isWhite);
  atmosphereColorLock.lockTimer = 0;
  atmosphereColorLock.lockDuration = 0;
  atmosphereColorLock.releaseTimer = 0;
  atmosphereColorLock.strength = 1;
  atmosphereColorLock.lateCheckTimer = 1.2;
  atmosphereColorLock.paintedSet = new WeakSet();

  const count = collectUnpaintedCreatures(_paintCandidates);
  nymphDragonfly.startPaintingSweep(_paintCandidates, count, sh, true);
  if (!isSceneEmpty()) {
    startLoop();
  }
  return true;
}

function onNymphPaintTouch(target) {
  if (!target || atmosphereColorLock.phase === 'idle' || atmosphereColorLock.phase === 'releasing') return;
  const cl = atmosphereColorLock;

  if (target.id === 'firefly') {
    // Волновое окрашивание всех неокрашенных светлячков от точки касания (zero-alloc insertion sort)
    _waveFireflies.length = 0;
    _waveFireflies.push(target);
    const originX = target.x;
    const originY = target.y;
    for (let i = 0; i < frameFireflies.length; i += 1) {
      const f = frameFireflies[i];
      if (!f || f === target || f.exitComplete || f.isExiting || f.isConsumed) continue;
      if (cl.paintedSet.has(f)) continue;
      _waveFireflies.push(f);
    }
    for (let i = 2; i < _waveFireflies.length; i += 1) {
      const cur = _waveFireflies[i];
      const curDSq = (cur.x - originX) * (cur.x - originX) + (cur.y - originY) * (cur.y - originY);
      let j = i - 1;
      while (j >= 1) {
        const prev = _waveFireflies[j];
        const prevDSq = (prev.x - originX) * (prev.x - originX) + (prev.y - originY) * (prev.y - originY);
        if (prevDSq <= curDSq) break;
        _waveFireflies[j + 1] = prev;
        j -= 1;
      }
      _waveFireflies[j + 1] = cur;
    }
    for (let i = 0; i < _waveFireflies.length; i += 1) {
      const f = _waveFireflies[i];
      cl.paintedSet.add(f);
      if (typeof f.startColorLockWave === 'function') {
        f.startColorLockWave(cl.hue, cl.sat, cl.lit, cl.isWhite, i * 0.085);
      } else {
        f.hue = cl.hue;
        f.groupHue = cl.hue;
        f.blinkBurstTimer = 0.4;
      }
    }
    return;
  }

  cl.paintedSet.add(target);
  if (target.id === 'stick_insect' && typeof target.applyResonanceTone === 'function') {
    target.applyResonanceTone(cl.hue, cl.sat, cl.lit, 24, {
      mode: 'color_lock',
      source: 'color_lock',
      isWhite: cl.isWhite,
      maxGlow: cl.isWhite ? 0.72 : 0.68,
      spreadDeg: 0
    });
  } else if (target.id === 'stag_beetle' && typeof target.applyHornColorOverride === 'function') {
    target.applyHornColorOverride(cl.hue, 24, {
      source: 'color_lock',
      sat: cl.sat,
      lit: cl.lit,
      isDark: cl.isDark,
      isWhite: cl.isWhite
    });
  } else if (target.id === 'light_centipede') {
    target.carriedHue = cl.hue;
    target.carriedCharge = Math.max(target.carriedCharge || 0, 0.85);
  } else if (target.id === 'mantis') {
    target.absorbedSpotHue = cl.hue;
    target.absorbedSpotBlend = 0.95;
  }
}

function onNymphInitialSweepDone() {
  if (atmosphereColorLock.phase !== 'sweeping') return;
  atmosphereColorLock.phase = 'locked';
  atmosphereColorLock.lockDuration = randBetween(480, 600);
  atmosphereColorLock.lockTimer = atmosphereColorLock.lockDuration;
  atmosphereColorLock.strength = 1;
  atmosphereColorLock.lateCheckTimer = 1.2;
}

function updateAtmosphereColorLock(dt) {
  const cl = atmosphereColorLock;
  if (cl.phase === 'idle') return;

  if (cl.phase === 'sweeping') {
    if (!chkDragonfly || !chkDragonfly.checked || !nymphDragonfly || nymphDragonfly.exitComplete || nymphDragonfly.isExiting) {
      releaseAtmosphereColorLock(false);
    } else if (nymphDragonfly.state !== 'painting_sweep') {
      onNymphInitialSweepDone();
    }
  } else if (cl.phase === 'locked') {
    cl.lockTimer -= dt;
    if (cl.lockTimer <= 0) {
      releaseAtmosphereColorLock(true);
      return;
    }
    cl.lateCheckTimer -= dt;
    if (cl.lateCheckTimer <= 0) {
      cl.lateCheckTimer = 1.2;
      if (
        chkDragonfly &&
        chkDragonfly.checked &&
        nymphDragonfly &&
        !nymphDragonfly.exitComplete &&
        !nymphDragonfly.isExiting &&
        !nymphDragonfly.isEntering &&
        (nymphDragonfly.state === 'hover' ||
          nymphDragonfly.state === 'dart' ||
          nymphDragonfly.state === 'land' ||
          nymphDragonfly.state === 'crawl') &&
        !nymphDragonfly.canInterruptCriticalPhase(frameContext)
      ) {
        const count = collectUnpaintedCreatures(_paintCandidates);
        if (count > 0) {
          // Докрашивание новичков без сброса и продления lockTimer
          nymphDragonfly.startPaintingSweep(_paintCandidates, count, cl, false);
        }
      }
    }
  } else if (cl.phase === 'releasing') {
    cl.releaseTimer -= dt;
    cl.strength = clampVal(cl.releaseTimer / Math.max(0.1, cl.releaseDuration), 0, 1);
    if (cl.releaseTimer <= 0) {
      releaseAtmosphereColorLock(false);
    }
  }
}

let openMenu = null;
let isPanelCollapsed = true;
let isInteractiveZone = false;
let cursorX = -9999;
let cursorY = -9999;
let cursorMoved = false;
// Режим «дыхания» экрана (притихание при 5-7 мин бездействия курсора)
let lastUserActivityMs = performance.now();
let idleThresholdSec = randBetween(300, 420); // 5-7 минут
let idleBlend = 0; // 0 = обычно, 1 = сонный режим
let wasInDeepIdle = false;
let wakeCascadeId = 0;
let postClearCalmTimer = 0; // память экосистемы о недавней зачистке экрана (сек)

// Волны вибрации от нескольких быстрых взмахов курсором по паутине
const webPulses = [];
const webSwipeTracker = {
  lastX: -9999,
  lastY: -9999,
  lastMs: 0,
  lastDx: 0,
  lastDy: 0,
  targetRef: null,
  swipeCount: 0,
  lastSwipeMs: 0,
  lastPulseMs: 0
};

function findWebAtPoint(px, py) {
  if (chkGentleSpider.checked && !gentleSpider.exitComplete) {
    const cw = gentleSpider.customWeb;
    if (cw && cw.active && cw.progress > 0.35) {
      const r = typeof gentleSpider.getCustomWebRadius === 'function'
        ? gentleSpider.getCustomWebRadius()
        : (cw.baseRadius ?? GENTLE_CUSTOM_WEB_BASE_RADIUS) * (cw.scale ?? 1);
      if (Math.hypot(px - cw.centerX, py - cw.centerY) <= r) {
        return { owner: 'gentle_spider', ref: cw };
      }
    }
    const corner = gentleSpider.cornerWeb;
    if (corner && (corner.progress ?? 0) > 0.35) {
      const r = (corner.reach ?? 215) * (0.2 + 0.8 * corner.progress);
      if (Math.hypot(px - (corner.x ?? 0), py - (corner.y ?? 0)) <= r) {
        return { owner: 'gentle_spider', ref: corner };
      }
    }
  }

  if (chkAcidSpider.checked && !acidSpider.exitComplete && Array.isArray(acidSpider.webs)) {
    for (let i = acidSpider.webs.length - 1; i >= 0; i -= 1) {
      const w = acidSpider.webs[i];
      if (!w || (w.progress ?? 0) <= 0.35) continue;
      if (Math.hypot(px - w.centerX, py - w.centerY) <= (w.radius ?? 98)) {
        return { owner: 'realistic_spider', ref: w };
      }
    }
  }
  return null;
}

function trackWebSwipe(px, py, now) {
  const tr = webSwipeTracker;
  const hit = findWebAtPoint(px, py);

  if (!hit) {
    if (now - tr.lastSwipeMs > 650) {
      tr.swipeCount = 0;
      tr.targetRef = null;
    }
    tr.lastX = px;
    tr.lastY = py;
    tr.lastMs = now;
    return;
  }

  if (tr.targetRef !== hit.ref || now - tr.lastSwipeMs > 950) {
    tr.targetRef = hit.ref;
    tr.swipeCount = 0;
    tr.lastDx = 0;
    tr.lastDy = 0;
  }

  const dtSec = Math.max(0.008, (now - tr.lastMs) / 1000);
  const dx = px - tr.lastX;
  const dy = py - tr.lastY;
  const dist = Math.hypot(dx, dy);
  const speed = dist / dtSec;

  if (dist >= 14 && speed >= 280) {
    const nx = dx / dist;
    const ny = dy / dist;
    const dot = tr.lastDx * nx + tr.lastDy * ny;
    const isReversal = (tr.lastDx !== 0 || tr.lastDy !== 0) && dot < -0.25;
    const isNewPass = tr.swipeCount === 0 || (now - tr.lastSwipeMs > 160);

    if (isReversal || isNewPass) {
      tr.swipeCount += 1;
      tr.lastSwipeMs = now;
      tr.lastDx = nx;
      tr.lastDy = ny;

      // Срабатывает только после 3 быстрых взмахов/потряхиваний в паутине
      if (tr.swipeCount >= 3 && now - tr.lastPulseMs > 1800) {
        tr.swipeCount = 0;
        tr.lastPulseMs = now;
        webPulses.push({
          owner: hit.owner,
          webRef: hit.ref,
          x: px,
          y: py,
          age: 0,
          duration: 1.55,
          handledBySpider: false
        });
      }
    }
  }

  tr.lastX = px;
  tr.lastY = py;
  tr.lastMs = now;
}

function updateIdleAndPulses(dt, now) {
  const idleSec = (now - lastUserActivityMs) / 1000;
  const targetIdle = idleSec >= idleThresholdSec ? 1 : 0;
  if (idleBlend >= 0.45) {
    wasInDeepIdle = true;
  } else if (wasInDeepIdle && targetIdle === 0) {
    wasInDeepIdle = false;
    wakeCascadeId += 1;
  }
  const rate = targetIdle > idleBlend ? 0.08 : 2.2; // засыпаем плавно, просыпаемся быстро
  idleBlend += (targetIdle - idleBlend) * Math.min(1, dt * rate);
  if (idleBlend < 0.005 && targetIdle === 0) idleBlend = 0;

  if (postClearCalmTimer > 0) {
    postClearCalmTimer = Math.max(0, postClearCalmTimer - dt);
  }

  for (let i = webPulses.length - 1; i >= 0; i -= 1) {
    webPulses[i].age += dt;
    if (webPulses[i].age >= webPulses[i].duration) {
      webPulses.splice(i, 1);
    }
  }
}

let cachedPanelRects = [];
let rafId = null;
let frameTimerId = null;
let lastTimestamp = performance.now();
let lastRenderTimestamp = 0;
let lastLoopPassthroughMs = 0;

let nextEcosystemEventId = 1;
let lastEcosystemEventEmitMs = 0;
let activeEcosystemEvent = null;
let activeEcosystemEventExpiresMs = 0;
let seenTangledMothRefs = new WeakSet();
let lastKnownCocoonCount = 0;

// Состояние пасхалки «Наблюдатель»
const watcherEvent = {
  phase: 'idle',
  x: 0,
  y: 0,
  timer: 0,
  checkTimer: WATCHER_CONFIG.checkIntervalSec,
  cooldownTimer: 0,
  watchRemaining: 0,
  openProgress: 0,
  eyeReveal: 0,
  closeElapsed: 0,
  healElapsed: 0,
  scareReturnTimer: 0,
  scarePulseId: 0,
  holeMark: null,
  eyes: [],
  orbitMoths: []
};
const mothLightEvent = {
  phase: 'idle',
  timer: 0,
  cooldown: 45, // первый запуск чуть быстрее, дальше откат 2-3 мин
  targetMoth: null,
  participants: []
};

const _mothLightActiveMoths = [];
const _mothLightFreeFireflies = [];

function resetMothLightEvent(nextCooldown = null) {
  mothLightEvent.phase = 'idle';
  mothLightEvent.targetMoth = null;
  mothLightEvent.participants.length = 0;
  if (typeof nextCooldown === 'number') {
    mothLightEvent.cooldown = nextCooldown;
  }
}

function updateMothLightEvent(dt, activeMothsList, activeFirefliesList) {
  const noHunter = !chkAcidSpider.checked && acidSpider.exitComplete;
  const hasMothList = Array.isArray(activeMothsList) && activeMothsList.length > 0;
  const hasFireflyList = Array.isArray(activeFirefliesList) && activeFirefliesList.length >= 2;

  if (!noHunter || !hasMothList || !hasFireflyList) {
    if (mothLightEvent.phase !== 'idle' || mothLightEvent.participants.length > 0) {
      resetMothLightEvent();
    }
    return;
  }

  _mothLightActiveMoths.length = 0;
  for (let i = 0; i < activeMothsList.length; i += 1) {
    const m = activeMothsList[i];
    if (
      m &&
      !m.isHidden &&
      !m.isCaught &&
      !m.exitComplete &&
      !m.tangledInWeb &&
      !m.mantisConduct &&
      !m.dragonflyLead &&
      !m._sceneSlotLock &&
      m.state !== 'cocooned' &&
      m.state !== 'eliminated'
    ) {
      _mothLightActiveMoths.push(m);
    }
  }

  if (_mothLightActiveMoths.length === 0) {
    if (mothLightEvent.phase !== 'idle' || mothLightEvent.participants.length > 0) {
      resetMothLightEvent();
    }
    return;
  }

  _mothLightFreeFireflies.length = 0;
  for (let i = 0; i < activeFirefliesList.length; i += 1) {
    const f = activeFirefliesList[i];
    if (
      f &&
      !f.exitComplete &&
      !f.isHidden &&
      !f.isConsumed &&
      !f.isTangled &&
      !f.mantisConduct &&
      !f.dragonflyLead &&
      !f.hornBeaconTarget &&
      !f._sceneSlotLock &&
      (f.gratitudeTimer || 0) <= 0
    ) {
      _mothLightFreeFireflies.push(f);
    }
  }

  if (_mothLightFreeFireflies.length < 2) {
    if (mothLightEvent.phase !== 'idle' || mothLightEvent.participants.length > 0) {
      resetMothLightEvent();
    }
    return;
  }

  if (mothLightEvent.phase === 'idle') {
    if (activeSceneSlot.phase !== 'idle' || isAnyGlobalEventBusy()) return;
    mothLightEvent.cooldown = Math.max(0, mothLightEvent.cooldown - dt);
    if (mothLightEvent.cooldown <= 0) {
      const target = _mothLightActiveMoths[Math.floor(Math.random() * _mothLightActiveMoths.length)];
      _mothLightFreeFireflies.sort(
        (a, b) =>
          (a.x - target.x) * (a.x - target.x) + (a.y - target.y) * (a.y - target.y) -
          ((b.x - target.x) * (b.x - target.x) + (b.y - target.y) * (b.y - target.y))
      );
      const count = Math.min(_mothLightFreeFireflies.length, Math.random() < 0.5 ? 2 : 3);

      mothLightEvent.targetMoth = target;
      mothLightEvent.participants.length = 0;
      for (let idx = 0; idx < count; idx += 1) {
        mothLightEvent.participants.push({
          firefly: _mothLightFreeFireflies[idx],
          angle: (Math.PI * 2 * idx) / count,
          radius: 36 + idx * 7,
          speed: (idx % 2 === 0 ? 1 : -1) * (2.2 + Math.random() * 0.7),
          targetX: target.x,
          targetY: target.y
        });
      }
      mothLightEvent.phase = 'orbiting';
      mothLightEvent.timer = 5.5 + Math.random() * 1.8;
    }
    return;
  }

  if (mothLightEvent.phase === 'orbiting') {
    mothLightEvent.timer -= dt;
    const m = mothLightEvent.targetMoth;
    if (
      !m ||
      m.isHidden ||
      m.isCaught ||
      m.exitComplete ||
      m.tangledInWeb ||
      m.state === 'cocooned' ||
      m.state === 'eliminated' ||
      mothLightEvent.timer <= 0
    ) {
      resetMothLightEvent(120 + Math.random() * 60);
      return;
    }

    for (let i = 0; i < mothLightEvent.participants.length; i += 1) {
      const p = mothLightEvent.participants[i];
      p.angle += p.speed * dt;
      p.targetX = m.x + Math.cos(p.angle) * p.radius;
      p.targetY = m.y + Math.sin(p.angle) * (p.radius * 0.78);
    }
  }
}

// Состояние парного танца («маятник» / спираль) двух молей разных морф в верхнем/среднем ярусе
const mothPairEvent = {
  phase: 'idle', // 'idle' | 'active'
  mode: 'pendulum', // 'pendulum' | 'helix'
  timer: 0,
  cooldown: 40, // первый запуск чуть быстрее, далее раз в ~2 минуты
  phaseAngle: 0,
  centerX: 0,
  centerY: 0,
  driftVx: 0,
  driftVy: 0,
  ampX: 95,
  ampY: 42,
  mothA: null,
  mothB: null,
  targetAX: 0,
  targetAY: 0,
  targetBX: 0,
  targetBY: 0
};
const _mothPairCandidates = [];

function resetMothPairEvent(nextCooldown = null) {
  mothPairEvent.phase = 'idle';
  mothPairEvent.timer = 0;
  mothPairEvent.mothA = null;
  mothPairEvent.mothB = null;
  if (typeof nextCooldown === 'number') {
    mothPairEvent.cooldown = nextCooldown;
  }
}

function isMothFreeForPairDance(m) {
  return Boolean(
    m &&
    !m.isHidden &&
    !m.isCaught &&
    !m.isEntering &&
    !m.isExiting &&
    !m.exitComplete &&
    !m.tangledInWeb &&
    !m.mantisConduct &&
    !m.dragonflyLead &&
    !m._sceneSlotLock &&
    !m.crystalPerch &&
    (m.fearTimer || 0) <= 0 &&
    (m.tumbleTimer || 0) <= 0 &&
    (m.gustTimer || 0) <= 0 &&
    (m.fleeBoostTimer || 0) <= 0 &&
    m.state !== 'targeted' &&
    m.state !== 'cocooned' &&
    m.state !== 'eliminated'
  );
}

function isPredatorNearPoint(px, py, activeAcidSpider, activeMantis, activeGentleSpider, radius = 165) {
  const rSq = radius * radius;
  if (activeAcidSpider && !activeAcidSpider.exitComplete) {
    const dx = activeAcidSpider.x - px;
    if (Math.abs(dx) <= radius) {
      const dy = activeAcidSpider.y - py;
      if (Math.abs(dy) <= radius && dx * dx + dy * dy <= rSq) return true;
    }
  }
  if (activeMantis && !activeMantis.exitComplete) {
    const dx = activeMantis.x - px;
    if (Math.abs(dx) <= radius) {
      const dy = activeMantis.y - py;
      if (Math.abs(dy) <= radius && dx * dx + dy * dy <= rSq) return true;
    }
  }
  if (activeGentleSpider && !activeGentleSpider.exitComplete && activeGentleSpider.predatorMode) {
    const dx = activeGentleSpider.x - px;
    if (Math.abs(dx) <= radius) {
      const dy = activeGentleSpider.y - py;
      if (Math.abs(dy) <= radius && dx * dx + dy * dy <= rSq) return true;
    }
  }
  return false;
}

function updateMothPairEvent(dt, activeMothsList, activeAcidSpider, activeMantis, activeGentleSpider) {
  const watcherBusy = watcherEvent.phase !== 'idle';
  if (watcherBusy || !Array.isArray(activeMothsList) || activeMothsList.length < 2) {
    if (mothPairEvent.phase !== 'idle') {
      resetMothPairEvent();
    }
    return;
  }

  const minX = 95;
  const maxX = Math.max(minX + 40, viewportWidth - 95);
  const minY = Math.max(68, viewportHeight * 0.14);
  const maxY = Math.max(minY + 40, viewportHeight * 0.56);

  if (mothPairEvent.phase === 'idle') {
    if (activeSceneSlot.phase !== 'idle' || isAnyGlobalEventBusy()) return;
    mothPairEvent.cooldown = Math.max(0, mothPairEvent.cooldown - dt);
    if (mothPairEvent.cooldown > 0) return;

    _mothPairCandidates.length = 0;
    for (let i = 0; i < activeMothsList.length; i += 1) {
      const m = activeMothsList[i];
      if (!isMothFreeForPairDance(m)) continue;
      if (mothLightEvent.phase === 'orbiting' && mothLightEvent.targetMoth === m) continue;
      if (isPredatorNearPoint(m.x, m.y, activeAcidSpider, activeMantis, activeGentleSpider, 185)) continue;
      _mothPairCandidates.push(m);
    }

    if (_mothPairCandidates.length < 2) {
      mothPairEvent.cooldown = 8;
      return;
    }

    let pickedA = null;
    let pickedB = null;
    const startIdx = Math.floor(Math.random() * _mothPairCandidates.length);
    for (let a = 0; a < _mothPairCandidates.length && !pickedB; a += 1) {
      const mA = _mothPairCandidates[(startIdx + a) % _mothPairCandidates.length];
      const morphA = mA.morph ? mA.morph.name : mA.morphIndex;
      for (let b = a + 1; b < _mothPairCandidates.length; b += 1) {
        const mB = _mothPairCandidates[(startIdx + b) % _mothPairCandidates.length];
        const morphB = mB.morph ? mB.morph.name : mB.morphIndex;
        if (morphA !== morphB) {
          pickedA = mA;
          pickedB = mB;
          break;
        }
      }
    }

    if (!pickedA || !pickedB) {
      mothPairEvent.cooldown = 20;
      return;
    }

    mothPairEvent.phase = 'active';
    mothPairEvent.mode = Math.random() < 0.52 ? 'pendulum' : 'helix';
    mothPairEvent.timer = randBetween(7.0, 10.0);
    mothPairEvent.phaseAngle = randBetween(0, Math.PI * 2);
    mothPairEvent.centerX = clampVal((pickedA.x + pickedB.x) * 0.5, minX + 40, maxX - 40);
    mothPairEvent.centerY = clampVal(Math.min((pickedA.y + pickedB.y) * 0.5, maxY), minY + 20, maxY - 20);
    mothPairEvent.driftVx = (Math.random() < 0.5 ? -1 : 1) * randBetween(26, 42);
    mothPairEvent.driftVy = randBetween(-10, 10);
    mothPairEvent.ampX = randBetween(78, 118);
    mothPairEvent.ampY = randBetween(34, 52);
    mothPairEvent.mothA = pickedA;
    mothPairEvent.mothB = pickedB;
    mothPairEvent.targetAX = pickedA.x;
    mothPairEvent.targetAY = pickedA.y;
    mothPairEvent.targetBX = pickedB.x;
    mothPairEvent.targetBY = pickedB.y;
    return;
  }

  // Активная фаза танца
  mothPairEvent.timer -= dt;
  const mA = mothPairEvent.mothA;
  const mB = mothPairEvent.mothB;
  const pairValid = Boolean(
    mA &&
    mB &&
    activeMothsList.includes(mA) &&
    activeMothsList.includes(mB) &&
    isMothFreeForPairDance(mA) &&
    isMothFreeForPairDance(mB) &&
    !(mothLightEvent.phase === 'orbiting' && (mothLightEvent.targetMoth === mA || mothLightEvent.targetMoth === mB)) &&
    !isPredatorNearPoint(mA.x, mA.y, activeAcidSpider, activeMantis, activeGentleSpider, 165) &&
    !isPredatorNearPoint(mB.x, mB.y, activeAcidSpider, activeMantis, activeGentleSpider, 165)
  );

  if (!pairValid || mothPairEvent.timer <= 0) {
    resetMothPairEvent(randBetween(110, 150));
    return;
  }

  mothPairEvent.centerX += mothPairEvent.driftVx * dt;
  mothPairEvent.centerY += mothPairEvent.driftVy * dt;

  if (mothPairEvent.centerX < minX + 45) {
    mothPairEvent.centerX = minX + 45;
    mothPairEvent.driftVx = Math.abs(mothPairEvent.driftVx);
  } else if (mothPairEvent.centerX > maxX - 45) {
    mothPairEvent.centerX = maxX - 45;
    mothPairEvent.driftVx = -Math.abs(mothPairEvent.driftVx);
  }
  if (mothPairEvent.centerY < minY + 25) {
    mothPairEvent.centerY = minY + 25;
    mothPairEvent.driftVy = Math.abs(mothPairEvent.driftVy);
  } else if (mothPairEvent.centerY > maxY - 25) {
    mothPairEvent.centerY = maxY - 25;
    mothPairEvent.driftVy = -Math.abs(mothPairEvent.driftVy);
  }

  const ph = mothPairEvent.phaseAngle;
  if (mothPairEvent.mode === 'pendulum') {
    mothPairEvent.phaseAngle += dt * 2.15;
    const waveX = Math.sin(ph) * mothPairEvent.ampX;
    const waveY = Math.sin(ph * 2.0) * (mothPairEvent.ampY * 0.72);
    const sepY = 24;
    mothPairEvent.targetAX = clampVal(mothPairEvent.centerX + waveX, minX, maxX);
    mothPairEvent.targetAY = clampVal(mothPairEvent.centerY + waveY - sepY, minY, maxY);
    mothPairEvent.targetBX = clampVal(mothPairEvent.centerX + waveX, minX, maxX);
    mothPairEvent.targetBY = clampVal(mothPairEvent.centerY + waveY + sepY, minY, maxY);
  } else {
    // 'helix' — переплетающаяся спираль вокруг дрейфующего центра
    mothPairEvent.phaseAngle += dt * 2.65;
    const rx = 44 + Math.sin(ph * 0.5) * 14;
    const ry = 28 + Math.cos(ph * 0.5) * 10;
    mothPairEvent.targetAX = clampVal(mothPairEvent.centerX + Math.cos(ph) * rx, minX, maxX);
    mothPairEvent.targetAY = clampVal(mothPairEvent.centerY + Math.sin(ph) * ry, minY, maxY);
    mothPairEvent.targetBX = clampVal(mothPairEvent.centerX + Math.cos(ph + Math.PI) * rx, minX, maxX);
    mothPairEvent.targetBY = clampVal(mothPairEvent.centerY + Math.sin(ph + Math.PI) * ry, minY, maxY);
  }
}

// Состояние редкой переклички 2–3 Кристалов («Гармонія друз» + режим эхо-вспышек в темноте)
const crystalHarmonyEvent = {
  phase: 'idle',
  mode: 'wave', // 'wave' | 'echo_flash'
  timer: 0,
  checkTimer: CRYSTAL_HARMONY_CONFIG.checkIntervalSec,
  cooldownTimer: CRYSTAL_HARMONY_CONFIG.initialCooldownSec,
  pulseId: 0,
  leader: null,
  activeTarget: null,
  originX: 0,
  originY: 0,
  baseHue: 154,
  swayPhase: 0,
  bounceIndex: 0,
  bounceDir: 1,
  bouncesLeft: 0,
  bounceTimer: 0
};
const _harmonyCandidates = [];
const _harmonyOrder = [];

function resetCrystalHarmonyEvent(withCooldown = false) {
  crystalHarmonyEvent.phase = 'idle';
  crystalHarmonyEvent.mode = 'wave';
  crystalHarmonyEvent.timer = 0;
  crystalHarmonyEvent.leader = null;
  crystalHarmonyEvent.activeTarget = null;
  crystalHarmonyEvent.swayPhase = 0;
  crystalHarmonyEvent.bounceIndex = 0;
  crystalHarmonyEvent.bounceDir = 1;
  crystalHarmonyEvent.bouncesLeft = 0;
  crystalHarmonyEvent.bounceTimer = 0;
  _harmonyOrder.length = 0;
  crystalHarmonyEvent.checkTimer = CRYSTAL_HARMONY_CONFIG.checkIntervalSec;
  if (withCooldown) {
    crystalHarmonyEvent.cooldownTimer = randBetween(
      CRYSTAL_HARMONY_CONFIG.cooldownMin,
      CRYSTAL_HARMONY_CONFIG.cooldownMax
    );
  }
}

function updateCrystalHarmonyEvent(dt, activeSticksList, activeFirefliesList, activeCentipedesList) {
  if (crystalHarmonyEvent.cooldownTimer > 0) {
    crystalHarmonyEvent.cooldownTimer = Math.max(0, crystalHarmonyEvent.cooldownTimer - dt);
  }

  const colorLockBusy = atmosphereColorLock.phase === 'sweeping' || atmosphereColorLock.phase === 'locked';
  const constellationBusy = constellationEvent.phase !== 'idle';
  if (colorLockBusy || constellationBusy || !Array.isArray(activeSticksList) || activeSticksList.length < 2) {
    if (crystalHarmonyEvent.phase !== 'idle') {
      resetCrystalHarmonyEvent(false);
    }
    crystalHarmonyEvent.checkTimer = CRYSTAL_HARMONY_CONFIG.checkIntervalSec;
    return;
  }

  if (crystalHarmonyEvent.phase === 'idle') {
    if (activeSceneSlot.phase !== 'idle' || isAnyGlobalEventBusy()) return;
    if (crystalHarmonyEvent.cooldownTimer > 0) {
      crystalHarmonyEvent.checkTimer = CRYSTAL_HARMONY_CONFIG.checkIntervalSec;
      return;
    }
    crystalHarmonyEvent.checkTimer -= dt;
    if (crystalHarmonyEvent.checkTimer > 0) return;
    crystalHarmonyEvent.checkTimer = CRYSTAL_HARMONY_CONFIG.checkIntervalSec;

    if (Math.random() >= CRYSTAL_HARMONY_CONFIG.triggerChance) return;

    _harmonyCandidates.length = 0;
    let coloredLeader = null;
    for (let i = 0; i < activeSticksList.length; i += 1) {
      const st = activeSticksList[i];
      if (!st || st.exitComplete || st.isEntering || st.isExiting || st.state === 'walk_fast') continue;
      // Не запускаем, если друза сейчас под дирижированием Регента
      let underMantis = false;
      let hasColor = false;
      if (Array.isArray(st.crystalCluster)) {
        for (let k = 0; k < st.crystalCluster.length; k += 1) {
          const cr = st.crystalCluster[k];
          if (!cr) continue;
          if (cr.ambientMode === 'mantis_conduct' && (cr.absorbHoldTimer || 0) > 1.0) {
            underMantis = true;
            break;
          }
          if ((cr.absorbBlend || 0) > 0.25) {
            hasColor = true;
          }
        }
      }
      if (underMantis) continue;
      _harmonyCandidates.push(st);
      if (hasColor && (!coloredLeader || Math.random() < 0.5)) {
        coloredLeader = st;
      }
    }

    if (_harmonyCandidates.length < 2) return;

    // Считаем видимые источники света (Вогники и Провідники) только в момент редкой проверки
    let lightSources = 0;
    if (Array.isArray(activeFirefliesList)) {
      for (let i = 0; i < activeFirefliesList.length; i += 1) {
        const f = activeFirefliesList[i];
        if (f && !f.isHidden && !f.isConsumed && !f.exitComplete && !f.isExiting) {
          lightSources += 1;
        }
      }
    }
    if (Array.isArray(activeCentipedesList)) {
      for (let i = 0; i < activeCentipedesList.length; i += 1) {
        const c = activeCentipedesList[i];
        if (c && !c.exitComplete && !c.isExiting) {
          lightSources += 1;
        }
      }
    }

    const echoChance = lightSources === 0 ? 0.8 : (lightSources <= 2 ? 0.55 : 0);
    const useEchoFlash = echoChance > 0 && Math.random() < echoChance;

    const leader = coloredLeader || _harmonyCandidates[Math.floor(Math.random() * _harmonyCandidates.length)];
    const center = typeof leader.getCrystalClusterWorldCenter === 'function'
      ? leader.getCrystalClusterWorldCenter()
      : { x: leader.x, y: leader.y };
    let hue = typeof leader.getDominantCrystalHue === 'function'
      ? leader.getDominantCrystalHue()
      : Math.floor(Math.random() * 360);
    if (!coloredLeader) {
      hue = (hue + randBetween(-40, 40) + 360) % 360;
    }

    crystalHarmonyEvent.leader = leader;
    crystalHarmonyEvent.originX = center.x;
    crystalHarmonyEvent.originY = center.y;
    crystalHarmonyEvent.baseHue = hue;
    crystalHarmonyEvent.swayPhase = 0;
    crystalHarmonyEvent.phase = 'active';

    if (useEchoFlash) {
      // Упорядочиваем Кристали слева направо, чтобы эхо наглядно перекатывалось и отбивалось назад
      _harmonyOrder.length = 0;
      for (let i = 0; i < _harmonyCandidates.length; i += 1) {
        _harmonyOrder.push(_harmonyCandidates[i]);
      }
      _harmonyOrder.sort((a, b) => (a.x || 0) - (b.x || 0));

      const startFromRight = Math.random() < 0.5;
      const startIdx = startFromRight ? _harmonyOrder.length - 1 : 0;
      const firstTarget = _harmonyOrder[startIdx];

      crystalHarmonyEvent.mode = 'echo_flash';
      crystalHarmonyEvent.bounceIndex = startIdx;
      crystalHarmonyEvent.bounceDir = startFromRight ? -1 : 1;
      crystalHarmonyEvent.bouncesLeft = Math.floor(
        randBetween(CRYSTAL_HARMONY_CONFIG.echoBouncesMin, CRYSTAL_HARMONY_CONFIG.echoBouncesMax + 0.99)
      );
      crystalHarmonyEvent.activeTarget = firstTarget;
      crystalHarmonyEvent.leader = firstTarget;
      crystalHarmonyEvent.pulseId += 1;
      crystalHarmonyEvent.bounceTimer = randBetween(
        CRYSTAL_HARMONY_CONFIG.echoIntervalMin,
        CRYSTAL_HARMONY_CONFIG.echoIntervalMax
      );
      crystalHarmonyEvent.timer = 26; // страховочный таймаут всей серии
    } else {
      crystalHarmonyEvent.mode = 'wave';
      crystalHarmonyEvent.activeTarget = null;
      crystalHarmonyEvent.pulseId += 1;
      crystalHarmonyEvent.timer = randBetween(
        CRYSTAL_HARMONY_CONFIG.durationMin,
        CRYSTAL_HARMONY_CONFIG.durationMax
      );
    }
    return;
  }

  // Активная фаза гармонии
  crystalHarmonyEvent.timer -= dt;
  crystalHarmonyEvent.swayPhase += dt * 1.65;
  if (crystalHarmonyEvent.swayPhase > Math.PI * 200) {
    crystalHarmonyEvent.swayPhase %= Math.PI * 2;
  }

  if (crystalHarmonyEvent.mode === 'echo_flash') {
    for (let i = _harmonyOrder.length - 1; i >= 0; i -= 1) {
      const st = _harmonyOrder[i];
      if (!st || !activeSticksList.includes(st) || st.exitComplete || st.isExiting) {
        _harmonyOrder.splice(i, 1);
      }
    }
    if (_harmonyOrder.length < 2 || crystalHarmonyEvent.timer <= 0) {
      resetCrystalHarmonyEvent(_harmonyOrder.length >= 2);
      return;
    }

    crystalHarmonyEvent.bounceTimer -= dt;
    if (crystalHarmonyEvent.bounceTimer <= 0) {
      crystalHarmonyEvent.bouncesLeft -= 1;
      if (crystalHarmonyEvent.bouncesLeft <= 0) {
        resetCrystalHarmonyEvent(true);
        return;
      }

      // Пинг-понг: отбиваемся от крайних Кристалов обратно
      let nextIdx = crystalHarmonyEvent.bounceIndex + crystalHarmonyEvent.bounceDir;
      if (nextIdx >= _harmonyOrder.length) {
        crystalHarmonyEvent.bounceDir = -1;
        nextIdx = Math.max(0, _harmonyOrder.length - 2);
      } else if (nextIdx < 0) {
        crystalHarmonyEvent.bounceDir = 1;
        nextIdx = Math.min(_harmonyOrder.length - 1, 1);
      }
      crystalHarmonyEvent.bounceIndex = nextIdx;

      const nextTarget = _harmonyOrder[nextIdx];
      const nextCenter = typeof nextTarget.getCrystalClusterWorldCenter === 'function'
        ? nextTarget.getCrystalClusterWorldCenter()
        : { x: nextTarget.x, y: nextTarget.y };

      crystalHarmonyEvent.activeTarget = nextTarget;
      crystalHarmonyEvent.leader = nextTarget;
      crystalHarmonyEvent.originX = nextCenter.x;
      crystalHarmonyEvent.originY = nextCenter.y;
      crystalHarmonyEvent.baseHue = (crystalHarmonyEvent.baseHue + randBetween(16, 28)) % 360;
      crystalHarmonyEvent.pulseId += 1;
      crystalHarmonyEvent.bounceTimer = randBetween(
        CRYSTAL_HARMONY_CONFIG.echoIntervalMin,
        CRYSTAL_HARMONY_CONFIG.echoIntervalMax
      );
    }
    return;
  }

  const leader = crystalHarmonyEvent.leader;
  const leaderOk = Boolean(
    leader &&
    activeSticksList.includes(leader) &&
    !leader.exitComplete &&
    !leader.isExiting
  );
  if (!leaderOk) {
    resetCrystalHarmonyEvent(false);
    return;
  }

  const center = typeof leader.getCrystalClusterWorldCenter === 'function'
    ? leader.getCrystalClusterWorldCenter()
    : { x: leader.x, y: leader.y };
  crystalHarmonyEvent.originX = center.x;
  crystalHarmonyEvent.originY = center.y;

  if (crystalHarmonyEvent.timer <= 0) {
    resetCrystalHarmonyEvent(true);
  }
}

// Состояние пасхалки «Живое созвездие»
const constellationEvent = {
  phase: 'idle',
  x: 0,
  y: 0,
  baseRadiusX: 74,
  baseRadiusY: 58,
  ringAngle: 0,
  rotDir: 1,
  time: 0,
  timer: 0,
  checkTimer: CONSTELLATION_CONFIG.checkIntervalSec,
  cooldownTimer: 0,
  swapTimer: 3.0,
  glowAlpha: 0,
  flashProgress: 0,
  cursorBoost: 0,
  overrideHue: null,
  climaxPulseId: 0,
  dispersePulseId: 0,
  participants: []
};

// Состояние совместных событий пауков («Диалог», «Общая нить», «Зеркальный танец»)
const spiderEvent = {
  type: null, // 'dialogue' | 'shared_thread' | 'dance'
  phase: 'idle',
  checkTimer: SPIDER_EVENT_CONFIG.checkIntervalSec,
  dialogueCooldown: 0,
  threadCooldown: 0,
  danceCooldown: 0,
  elapsed: 0,
  timer: 0,
  centerX: 0,
  centerY: 0,
  gentlePos: { x: 0, y: 0 },
  acidPos: { x: 0, y: 0 },
  gentleAnchor: { x: 0, y: 0 },
  acidAnchor: { x: 0, y: 0 },
  // Диалог
  speaker: 'gentle',
  activeGesture: null,
  gestureProgress: 0,
  gestureDuration: 1.15,
  dialogueQueue: [],
  dialoguePauseTimer: 0,
  // Общая нить
  threadProgress: 0,
  threadAlpha: 0,
  threadDangles: [],
  gentleThreadT: 0.12,
  acidThreadT: 0.88,
  gentleThreadTarget: null,
  acidThreadTarget: null,
  threadMoveTimer: 0,
  threadChatTimer: 0,
  // Зеркальный танец
  syncBlend: 0,
  syncPhase: 0,
  heartSpawnTimer: 0,
  hearts: []
};

// --- Оркестратор мирных мульти-сцен (максимум 1 активная сцена, без аллокаций в тике) ---
const _cozyFireflySlots = [
  { firefly: null, targetX: 0, targetY: 0, angle: 0, radius: 42, speed: 1.5, pulseOrder: 0 },
  { firefly: null, targetX: 0, targetY: 0, angle: 0, radius: 48, speed: 1.5, pulseOrder: 1 },
  { firefly: null, targetX: 0, targetY: 0, angle: 0, radius: 54, speed: 1.5, pulseOrder: 2 }
];
const _cozyFreeFireflies = [];
const _cozyCandidateTypes = [];
const _chaosCandidateTypes = [];
const _formationCandidateTypes = [];
const _formationSlots = Array.from({ length: 8 }, (_, idx) => ({
  role: null, // 'firefly' | 'moth' | 'centipede'
  ref: null,
  targetX: 0,
  targetY: 0,
  disperseVx: 0,
  disperseVy: 0,
  hue: 180,
  subGroup: idx % 2
}));

// Единый таймлайн-оркестратор экосистемы (Уровень 0 > Уровень 1 [фигуры/хаос] > Уровень 2 [мирные])
const activeSceneSlot = {
  phase: 'idle', // 'idle' | 'active' | 'disperse'
  priorityLevel: 2, // 1 = formation/chaos, 2 = cozy
  category: null, // 'cozy' | 'chaos' | 'formation'
  lastCategory: null,
  type: null,
  lastType: null,
  elapsed: 0,
  duration: 0,
  disperseTimer: 0,
  disperseDuration: 0.85,
  checkTimer: COZY_SCENE_CONFIG.checkIntervalMin,
  cooldownTimer: COZY_SCENE_CONFIG.initialCooldownSec,
  settleDelay: 0,
  lastWakeId: 0,
  // Участники (ссылки без создания новых объектов)
  gentleSpider: null,
  acidSpider: null,
  mantis: null,
  moth: null,
  stickInsect: null,
  centipede: null,
  stagBeetle: null,
  echoMoth: null,
  fireflySlots: _cozyFireflySlots,
  fireflyCount: 0,
  // Стайная 2D-геометрия (фиксированный буфер до 8 точек, zero-alloc)
  formationSlots: _formationSlots,
  formationCount: 0,
  formationShape: 'circle', // 'star' | 'cube' | 'diamond' | 'circle'
  lastShape: null,
  formationAngle: 0,
  formationDir: 1,
  formationRx: 78,
  formationRy: 62,
  formationLineAlpha: 0,
  formationPhaseFlag: false,
  // Общие координаты и параметры поведения
  focusX: 0,
  focusY: 0,
  gentleGesture: null,
  acidGesture: null,
  gestureProgress: 0,
  acidPassX: 0,
  acidPassY: 0,
  acidPeaceful: false,
  mothTargetX: 0,
  mothTargetY: 0,
  mothMode: 'perch', // 'perch' | 'loop'
  mantisSpotX: 0,
  mantisSpotY: 0,
  mantisMode: 'leaf_sway', // 'leaf_sway' | 'duet'
  centipedeTargetX: 0,
  centipedeTargetY: 0,
  centipedeMode: 'approach', // 'approach' | 'coil' | 'duet' | 'caravan'
  beetleTargetX: 0,
  beetleTargetY: 0,
  beetleDir: 1,
  // Параметры хаотичных цепных реакций
  duelWinner: 'mantis', // 'mantis' | 'beetle'
  duelResolved: false,
  relayStage: 0,
  ringDir: 1,
  ringSplit: false,
  echoRicochetX: 0,
  echoRicochetY: 0,
  accentHue: 52,
  accentAlpha: 0,
  accentRadius: 68,
  pulseEmitted: false,
  tintApplied: false
};
const activeCozyScene = activeSceneSlot;
const ecosystemDirector = activeSceneSlot;

function computeFormationPoint(shape, idx, total, cx, cy, rx, ry, angle, elapsed, outSlot) {
  const n = Math.max(1, total);
  const baseA = (Math.PI * 2 * idx) / n;
  let lx = 0;
  let ly = 0;

  if (shape === 'diamond') {
    const c = Math.cos(baseA);
    const s = Math.sin(baseA);
    const denom = Math.abs(c) + Math.abs(s) || 1;
    lx = (c / denom) * rx;
    ly = (s / denom) * ry;
  } else if (shape === 'star') {
    const radScale = idx % 2 === 0 ? 1.05 : 0.46;
    lx = Math.cos(baseA) * rx * radScale;
    ly = Math.sin(baseA) * ry * radScale;
  } else if (shape === 'cube') {
    // Два вложенных квадрата/ромба с лёгким 2D-параллаксом (без 3D-матриц)
    const half = Math.max(1, Math.ceil(n * 0.5));
    const isInner = idx >= half;
    const localIdx = isInner ? idx - half : idx;
    const localTotal = isInner ? Math.max(1, n - half) : half;
    const sqA = (Math.PI * 2 * localIdx) / localTotal + Math.PI * 0.25;
    const c = Math.cos(sqA);
    const s = Math.sin(sqA);
    const norm = Math.max(Math.abs(c), Math.abs(s)) || 1;
    const scale = isInner ? 0.56 : 1.0;
    const parX = isInner ? Math.cos(elapsed * 0.75) * 10 : -Math.cos(elapsed * 0.75) * 6;
    const parY = isInner ? Math.sin(elapsed * 0.75) * 8 : -Math.sin(elapsed * 0.75) * 5;
    lx = (c / norm) * rx * scale + parX;
    ly = (s / norm) * ry * scale + parY;
  } else {
    lx = Math.cos(baseA) * rx;
    ly = Math.sin(baseA) * ry;
  }

  const cosR = Math.cos(angle);
  const sinR = Math.sin(angle);
  outSlot.targetX = clampVal(cx + lx * cosR - ly * sinR, 48, Math.max(60, viewportWidth - 48));
  outSlot.targetY = clampVal(cy + lx * sinR + ly * cosR, 48, Math.max(60, viewportHeight - 48));
}

function addFormationMember(role, ref, hue, subGroup = 0) {
  const sc = activeSceneSlot;
  if (!ref || sc.formationCount >= _formationSlots.length) return false;
  const slot = _formationSlots[sc.formationCount];
  slot.role = role;
  slot.ref = ref;
  slot.targetX = ref.x;
  slot.targetY = ref.y;
  slot.disperseVx = 0;
  slot.disperseVy = 0;
  slot.hue = hue;
  slot.subGroup = subGroup;
  sc.formationCount += 1;
  return true;
}

function beginSceneDisperse(durationSec = 0.85, applyAfterglow = true) {
  const sc = activeSceneSlot;
  if (sc.phase !== 'active') {
    resetCozyScene(false);
    return;
  }
  if (sc.formationCount <= 0) {
    resetCozyScene(applyAfterglow, applyAfterglow);
    return;
  }

  // Передача эстафеты «послевкусия» (handoff) перед мягким рассеиванием
  if (applyAfterglow && !sc.tintApplied) {
    sc.tintApplied = true;
    const waveHue = sc.accentHue ?? 180;
    for (let i = 0; i < sc.formationCount; i += 1) {
      const sl = sc.formationSlots[i];
      if (!sl || !sl.ref) continue;
      if (sl.role === 'firefly' && typeof sl.ref.receiveClickWave === 'function') {
        sl.ref.receiveClickWave((waveHue + i * 18) % 360, i * 0.08, 3.6);
      } else if (sl.role === 'moth' && sc.type === 'moth_star_ram') {
        sl.ref.tumbleTimer = 0.42;
      } else if (sl.role === 'centipede') {
        sl.ref.carriedHue = waveHue;
        sl.ref.carriedCharge = Math.max(sl.ref.carriedCharge || 0, 0.72);
        if (typeof sl.ref.postCoilBoostTimer === 'number') {
          sl.ref.postCoilBoostTimer = Math.max(sl.ref.postCoilBoostTimer, 2.0);
        }
      }
      const dx = sl.ref.x - sc.focusX;
      const dy = sl.ref.y - sc.focusY;
      const d = Math.hypot(dx, dy) || 1;
      sl.disperseVx = (dx / d) * randBetween(65, 105);
      sl.disperseVy = (dy / d) * randBetween(65, 105);
    }
    if (sc.stickInsect && typeof sc.stickInsect.applyResonanceTone === 'function') {
      sc.stickInsect.applyResonanceTone(waveHue, 70, 64, 10.0, { mode: 'formation_handoff', maxGlow: 0.45 });
    }
  }

  sc.phase = 'disperse';
  sc.disperseDuration = Math.max(0.25, durationSec);
  sc.disperseTimer = sc.disperseDuration;
}

function isCozyGentleCalm(g) {
  return Boolean(
    g &&
    chkGentleSpider.checked &&
    !g.exitComplete &&
    !g.isEnteringFromEdge &&
    !g.predatorMode &&
    g.state !== 'scared' &&
    g.state !== 'exiting' &&
    g.state !== 'brush_cleanup'
  );
}

function isCozyAcidCalm(a, requireGentleArchetype = false) {
  if (
    !a ||
    !chkAcidSpider.checked ||
    a.exitComplete ||
    a.isEnteringFromEdge ||
    a.isClicked ||
    a.state === 'hunt_moth' ||
    a.state === 'wrap_cocoon' ||
    a.state === 'exiting' ||
    a.state === 'brush_cleanup' ||
    a.state === 'approach_cursor' ||
    a.state === 'grab_stance'
  ) {
    return false;
  }
  if (requireGentleArchetype) {
    return a.archetype === 'vigilant' || a.archetype === 'explorer';
  }
  return true;
}

function isCozyMantisCalm(m) {
  return Boolean(
    m &&
    chkMantis &&
    chkMantis.checked &&
    !m.exitComplete &&
    !m.isEntering &&
    !m.isExiting &&
    !m.caughtMoth &&
    (m.state === 'corner_watch' || m.state === 'patrol' || m.state === 'corner_ambush')
  );
}

function isCozyMothFree(m) {
  return Boolean(
    m &&
    !m.isHidden &&
    !m.isCaught &&
    !m.isEntering &&
    !m.isExiting &&
    !m.exitComplete &&
    !m.tangledInWeb &&
    !m.mantisConduct &&
    !m.dragonflyLead &&
    !m._sceneSlotLock &&
    (m.fearTimer || 0) <= 0 &&
    (m.fleeBoostTimer || 0) <= 0 &&
    m.state !== 'targeted' &&
    m.state !== 'cocooned' &&
    m.state !== 'eliminated'
  );
}

function isCozyFireflyFree(f) {
  return Boolean(
    f &&
    !f.exitComplete &&
    !f.isEntering &&
    !f.isExiting &&
    !f.isHidden &&
    !f.isConsumed &&
    !f.isTangled &&
    !f.mantisConduct &&
    !f.dragonflyLead &&
    !f.hornBeaconTarget &&
    !f._sceneSlotLock &&
    (f.gratitudeTimer || 0) <= 0
  );
}

function isCozyStickCalm(st) {
  return Boolean(
    st &&
    !st.exitComplete &&
    !st.isEntering &&
    !st.isExiting &&
    st.state !== 'walk_fast'
  );
}

function isCozyCentipedeCalm(c) {
  return Boolean(
    c &&
    !c.exitComplete &&
    !c.isEntering &&
    !c.isExiting &&
    !c.mantisConduct &&
    !c.dragonflyLead &&
    !c._sceneSlotLock &&
    c.state !== 'rescue_move' &&
    c.state !== 'freeing'
  );
}

function isCozyStagCalm(b) {
  return Boolean(
    b &&
    !b.exitComplete &&
    !b.isEntering &&
    !b.isExiting &&
    !b.cleanupSweepMode &&
    (b.flightHeight || 0) <= 0.08 &&
    b.y >= viewportHeight - 135 &&
    (b.state === 'idle' || b.state === 'crawl_bottom')
  );
}

const _cozyAnchorPt = { x: 0, y: 0 };

function getStickClusterAnchor(stick, out = _cozyAnchorPt) {
  if (stick && typeof stick.getCrystalClusterWorldCenter === 'function') {
    const pos = stick.getCrystalClusterWorldCenter();
    if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
      out.x = pos.x;
      out.y = pos.y;
      return out;
    }
  }
  out.x = stick ? stick.x : 0;
  out.y = stick ? stick.y : 0;
  return out;
}

function isGentleNearCornerWeb(gentle, extraMargin = 75) {
  if (!gentle || !gentle.cornerWeb) return false;
  const cw = gentle.cornerWeb;
  if ((cw.progress ?? 0) <= 0.2) return false;
  const ox = cw.x ?? 0;
  const oy = cw.y ?? 0;
  const maxR = (cw.reach ?? 215) + extraMargin;
  const dx = gentle.x - ox;
  const dy = gentle.y - oy;
  return dx * dx + dy * dy <= maxR * maxR;
}

function pickCozyFireflies(count, nearX, nearY) {
  let picked = 0;
  const maxPick = Math.min(count, _cozyFireflySlots.length, _cozyFreeFireflies.length);
  for (let p = 0; p < maxPick; p += 1) {
    let bestIdx = -1;
    let bestDistSq = Infinity;
    for (let i = 0; i < _cozyFreeFireflies.length; i += 1) {
      const f = _cozyFreeFireflies[i];
      if (!f) continue;
      let used = false;
      for (let u = 0; u < picked; u += 1) {
        if (_cozyFireflySlots[u].firefly === f) {
          used = true;
          break;
        }
      }
      if (used) continue;
      const dx = f.x - nearX;
      const dy = f.y - nearY;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    const slot = _cozyFireflySlots[picked];
    slot.firefly = _cozyFreeFireflies[bestIdx];
    slot.angle = (Math.PI * 2 * picked) / Math.max(1, maxPick);
    slot.radius = 40 + picked * 10;
    slot.speed = (picked % 2 === 0 ? 1 : -1) * randBetween(1.25, 1.85);
    slot.pulseOrder = picked;
    slot.targetX = slot.firefly.x;
    slot.targetY = slot.firefly.y;
    picked += 1;
  }
  for (let i = picked; i < _cozyFireflySlots.length; i += 1) {
    _cozyFireflySlots[i].firefly = null;
  }
  activeCozyScene.fireflyCount = picked;
  return picked;
}

function setSceneSlotLocks(locked) {
  const sc = activeSceneSlot;
  const val = Boolean(locked);
  if (sc.gentleSpider) sc.gentleSpider._sceneSlotLock = val;
  if (sc.acidSpider) sc.acidSpider._sceneSlotLock = val;
  if (sc.mantis) sc.mantis._sceneSlotLock = val;
  if (sc.moth) sc.moth._sceneSlotLock = val;
  if (sc.stickInsect) sc.stickInsect._sceneSlotLock = val;
  if (sc.centipede) sc.centipede._sceneSlotLock = val;
  if (sc.stagBeetle) sc.stagBeetle._sceneSlotLock = val;
  if (sc.echoMoth) sc.echoMoth._sceneSlotLock = val;
  for (let i = 0; i < sc.fireflyCount; i += 1) {
    const f = sc.fireflySlots[i] && sc.fireflySlots[i].firefly;
    if (f) f._sceneSlotLock = val;
  }
  for (let i = 0; i < sc.formationCount; i += 1) {
    const ref = sc.formationSlots[i] && sc.formationSlots[i].ref;
    if (ref) ref._sceneSlotLock = val;
  }
}

function isMantisConducting(m) {
  if (!m || m.exitComplete || m.isExiting) return false;
  const st = m.state;
  return (
    st === 'conduct_gather' ||
    st === 'conduct_dispatch' ||
    st === 'conduct_moths_gather' ||
    st === 'conduct_moths_dispatch' ||
    st === 'conduct_centipedes_gather' ||
    st === 'conduct_centipedes_dispatch' ||
    st === 'conduct_echo_gather' ||
    st === 'conduct_echo_dispatch' ||
    st === 'eating_moth'
  );
}

function isAnyLegacyEventBusy() {
  return (
    watcherEvent.phase !== 'idle' ||
    constellationEvent.phase !== 'idle' ||
    spiderEvent.phase !== 'idle' ||
    mothLightEvent.phase !== 'idle' ||
    mothPairEvent.phase !== 'idle' ||
    crystalHarmonyEvent.phase !== 'idle'
  );
}

function isAnyGlobalEventBusy() {
  const mantisBusy = isMantisConducting(regentMantis);
  const nymphBusy = Boolean(
    nymphDragonfly &&
    typeof nymphDragonfly.isBusyInTimeline === 'function' &&
    nymphDragonfly.isBusyInTimeline()
  );
  return isAnyLegacyEventBusy() || mantisBusy || nymphBusy;
}

function onYellowNymphKaleidoscope() {
  // Жёлтая Німфа («Калейдоскоп-дирижёр»): мягкий запуск фигуры Вогников в свободное окно
  if (activeSceneSlot.phase !== 'idle' || isAnyLegacyEventBusy() || isMantisConducting(regentMantis)) return;
  if (!chkFirefly.checked || frameFireflies.length < 3) return;
  _cozyFreeFireflies.length = 0;
  for (let i = 0; i < frameFireflies.length; i += 1) {
    const f = frameFireflies[i];
    if (isCozyFireflyFree(f)) _cozyFreeFireflies.push(f);
  }
  if (_cozyFreeFireflies.length < 3) return;
  startCozyScene(
    'firefly_geo_storm',
    null,
    null,
    null,
    frameMoths,
    frameStickInsects,
    frameCentipedes,
    frameStagBeetles,
    null
  );
  if (activeSceneSlot.phase === 'active') {
    setSceneSlotLocks(true);
  }
}

function resetCozyScene(applyCooldown = false, finishEffects = false) {
  const sc = activeCozyScene;
  setSceneSlotLocks(false);
  // Мягкий финальный оттенок после «Клубка снов» или мирный импульс после «Спирали на двоих»
  if (finishEffects && !sc.tintApplied) {
    if (sc.type === 'dream_coil') {
      sc.tintApplied = true;
      const leadFf = sc.fireflyCount > 0 ? sc.fireflySlots[0].firefly : null;
      const tintHue = leadFf && typeof leadFf.hue === 'number' ? leadFf.hue : 185;
      if (sc.stickInsect && typeof sc.stickInsect.applyResonanceTone === 'function') {
        sc.stickInsect.applyResonanceTone(tintHue, 74, 60, randBetween(9, 13), {
          mode: 'cozy_dream',
          maxGlow: 0.45
        });
      }
      for (let i = 0; i < sc.fireflyCount; i += 1) {
        const f = sc.fireflySlots[i].firefly;
        if (f && typeof f.receiveClickWave === 'function') {
          f.receiveClickWave((tintHue + i * 18) % 360, i * 0.14, 3.6);
        }
      }
    } else if (sc.type === 'spiral_for_two') {
      sc.tintApplied = true;
      if (sc.centipede && typeof sc.centipede.postCoilBoostTimer === 'number') {
        sc.centipede.postCoilBoostTimer = Math.max(sc.centipede.postCoilBoostTimer, 2.4);
      }
    }
  }

  if (sc.type) {
    sc.lastType = sc.type;
  }
  if (sc.category) {
    sc.lastCategory = sc.category;
  }
  sc.phase = 'idle';
  sc.priorityLevel = 2;
  sc.category = null;
  sc.type = null;
  sc.elapsed = 0;
  sc.duration = 0;
  sc.disperseTimer = 0;
  sc.formationCount = 0;
  sc.formationLineAlpha = 0;
  sc.formationPhaseFlag = false;
  for (let i = 0; i < _formationSlots.length; i += 1) {
    _formationSlots[i].ref = null;
    _formationSlots[i].role = null;
  }
  sc.duelResolved = false;
  sc.relayStage = 0;
  sc.ringDir = 1;
  sc.ringSplit = false;
  sc.gentleSpider = null;
  sc.acidSpider = null;
  sc.mantis = null;
  sc.moth = null;
  sc.stickInsect = null;
  sc.centipede = null;
  sc.stagBeetle = null;
  sc.echoMoth = null;
  sc.fireflyCount = 0;
  for (let i = 0; i < _cozyFireflySlots.length; i += 1) {
    _cozyFireflySlots[i].firefly = null;
  }
  sc.gentleGesture = null;
  sc.acidGesture = null;
  sc.gestureProgress = 0;
  sc.acidPeaceful = false;
  sc.accentAlpha = 0;
  sc.pulseEmitted = false;
  sc.tintApplied = false;
  const intervalMul = isOnBattery ? COZY_SCENE_CONFIG.batteryIntervalMul : 1.0;
  sc.checkTimer = randBetween(COZY_SCENE_CONFIG.checkIntervalMin, COZY_SCENE_CONFIG.checkIntervalMax) * intervalMul;

  if (applyCooldown) {
    const cdMul = isOnBattery ? COZY_SCENE_CONFIG.batteryCooldownMul : 1.0;
    sc.cooldownTimer = randBetween(COZY_SCENE_CONFIG.cooldownMin, COZY_SCENE_CONFIG.cooldownMax) * cdMul;
  }
}

function startCozyScene(type, gentle, acid, mantis, moths, sticks, centipedes, stags, activeEcho) {
  const sc = activeCozyScene;
  const w = viewportWidth;
  const h = viewportHeight;
  const pickOne = (arr, pred, preferPred = null) => {
    let fallback = null;
    let fallbackCount = 0;
    let pref = null;
    let prefCount = 0;
    for (let i = 0; i < arr.length; i += 1) {
      const item = arr[i];
      if (!pred(item)) continue;
      if (preferPred && preferPred(item)) {
        prefCount += 1;
        if (Math.random() < 1 / prefCount) pref = item;
      } else {
        fallbackCount += 1;
        if (Math.random() < 1 / fallbackCount) fallback = item;
      }
    }
    return pref || fallback;
  };

  const isFormationType = (
    type === 'firefly_geo_storm' ||
    type === 'moth_star_ram' ||
    type === 'centipede_cube_cage' ||
    type === 'pendulum_wedge' ||
    type === 'liquidator_crown' ||
    type === 'constellation_fracture'
  );
  const isChaosType = (
    type === 'beacon_light_duel' ||
    type === 'web_labyrinth_train' ||
    type === 'vortex_relay' ||
    type === 'constellation_commotion' ||
    type === 'dark_conductor_ricochet' ||
    type === 'wake_rebellion'
  );
  sc.phase = 'active';
  sc.category = isFormationType ? 'formation' : (isChaosType ? 'chaos' : 'cozy');
  sc.priorityLevel = (isFormationType || isChaosType) ? 1 : 2;
  sc.type = type;
  sc.elapsed = 0;
  sc.disperseTimer = 0;
  sc.formationCount = 0;
  sc.formationLineAlpha = 0;
  sc.formationPhaseFlag = false;
  sc.formationAngle = randBetween(0, Math.PI * 2);
  sc.formationDir = Math.random() < 0.5 ? 1 : -1;
  let nextShape = FORMATION_SHAPES[Math.floor(Math.random() * FORMATION_SHAPES.length)];
  if (nextShape === sc.lastShape) {
    nextShape = FORMATION_SHAPES[(FORMATION_SHAPES.indexOf(nextShape) + 1 + Math.floor(Math.random() * 3)) % FORMATION_SHAPES.length];
  }
  sc.formationShape = nextShape;
  sc.lastShape = nextShape;
  sc.pulseEmitted = false;
  sc.tintApplied = false;
  sc.duelResolved = false;
  sc.relayStage = 0;
  sc.ringDir = 1;
  sc.ringSplit = false;
  sc.accentAlpha = 0;
  sc.acidPeaceful = false;
  sc.gentleGesture = null;
  sc.acidGesture = null;
  const durMul = isOnBattery ? COZY_SCENE_CONFIG.batteryDurationMul : 1.0;

  if (type === 'lantern_for_gentle') {
    const nearCorner = isGentleNearCornerWeb(gentle, 80);
    const cw = gentle.cornerWeb;
    const fx = nearCorner ? (cw.x ?? 0) + (cw.reach ?? 160) * 0.58 : clampVal(gentle.x + 65, 90, w - 90);
    const fy = nearCorner ? (cw.y ?? 0) + (cw.reach ?? 160) * 0.52 : clampVal(gentle.y + 45, 90, h - 90);
    if (pickCozyFireflies(1, fx, fy) < 1) {
      resetCozyScene(false);
      return false;
    }
    sc.gentleSpider = gentle;
    sc.focusX = fx;
    sc.focusY = fy;
    sc.gentleGesture = DIALOGUE_GESTURES[Math.floor(Math.random() * DIALOGUE_GESTURES.length)];
    sc.duration = randBetween(7.0, 9.5);
    sc.accentHue = sc.fireflySlots[0].firefly.hue ?? 52;
    sc.accentRadius = 62;
    return true;
  }

  if (type === 'silk_post') {
    if (!isGentleNearCornerWeb(gentle, 85)) {
      resetCozyScene(false);
      return false;
    }
    const cent = pickOne(centipedes, isCozyCentipedeCalm, (c) => (c.carriedCharge || 0) > 0.15);
    if (!cent) {
      resetCozyScene(false);
      return false;
    }
    const cw = gentle.cornerWeb;
    const edgeX = clampVal((cw.x ?? 0) + (cw.reach ?? 170) * 0.85, 110, w - 110);
    const edgeY = clampVal((cw.y ?? 0) + (cw.reach ?? 170) * 0.72, 110, h - 110);
    if (pickCozyFireflies(1, cent.x, cent.y) < 1) {
      resetCozyScene(false);
      return false;
    }
    sc.gentleSpider = gentle;
    sc.centipede = cent;
    sc.focusX = edgeX;
    sc.focusY = edgeY;
    sc.centipedeTargetX = edgeX;
    sc.centipedeTargetY = edgeY;
    sc.centipedeMode = 'approach';
    sc.gentleGesture = 'wave_both';
    sc.duration = randBetween(8.0, 10.5);
    sc.accentHue = cent.carriedHue ?? sc.fireflySlots[0].firefly.hue ?? 175;
    sc.accentRadius = 56;
    return true;
  }

  if (type === 'camouflage_lesson') {
    const stick = pickOne(sticks, isCozyStickCalm, (st) => st.state === 'deep_hide' || st.x < 180 || st.x > w - 180);
    const moth = pickOne(moths, isCozyMothFree);
    if (!stick || !moth) {
      resetCozyScene(false);
      return false;
    }
    const cl = getStickClusterAnchor(stick);
    if (Math.hypot(acid.x - cl.x, acid.y - cl.y) > 520) {
      resetCozyScene(false);
      return false;
    }
    sc.stickInsect = stick;
    sc.moth = moth;
    sc.acidSpider = acid;
    sc.acidPeaceful = true;
    sc.focusX = cl.x;
    sc.focusY = cl.y;
    const side = cl.x > w * 0.5 ? -1 : 1;
    sc.mothTargetX = clampVal(cl.x + side * 24, 52, w - 52);
    sc.mothTargetY = clampVal(cl.y - 14, 52, h - 52);
    sc.mothMode = 'perch';
    const passDir = acid.x < cl.x ? 1 : -1;
    sc.acidPassX = clampVal(cl.x + passDir * 175, 70, w - 70);
    sc.acidPassY = clampVal(cl.y + (cl.y > h * 0.5 ? -105 : 105), 70, h - 70);
    sc.duration = randBetween(8.0, 10.5);
    sc.accentHue = 154;
    sc.accentRadius = 52;
    return true;
  }

  if (type === 'crowned_horn') {
    const beetle = pickOne(
      stags,
      isCozyStagCalm,
      (b) => Boolean(b.isAlbino || b.hornOverrideSource === 'beacon' || (b.beaconGlowStrength || 0) > 0.1)
    );
    if (!beetle) {
      resetCozyScene(false);
      return false;
    }
    const hp = typeof beetle.getHornWorldPos === 'function' ? beetle.getHornWorldPos() : { x: beetle.x, y: beetle.y - 24 };
    if (pickCozyFireflies(Math.min(2, _cozyFreeFireflies.length), hp.x, hp.y) < 1) {
      resetCozyScene(false);
      return false;
    }
    sc.stagBeetle = beetle;
    sc.mantis = mantis;
    sc.focusX = hp.x;
    sc.focusY = hp.y;
    const mSide = mantis.x >= beetle.x ? 1 : -1;
    sc.mantisSpotX = clampVal(beetle.x + mSide * 148, 72, w - 72);
    sc.mantisSpotY = clampVal(beetle.y - 86, 72, h - 82);
    sc.mantisMode = 'leaf_sway';
    sc.duration = randBetween(8.5, 11.0);
    sc.accentHue = beetle.beaconGlowHue ?? sc.fireflySlots[0].firefly.hue ?? 52;
    sc.accentRadius = 72;
    return true;
  }

  if (type === 'dream_coil') {
    const stick = pickOne(sticks, isCozyStickCalm);
    const cent = pickOne(centipedes, isCozyCentipedeCalm, (c) => c.state === 'coiled' || c.state === 'coiling');
    if (!stick || !cent) {
      resetCozyScene(false);
      return false;
    }
    const cx = cent.state === 'coiled' || cent.state === 'coiling'
      ? cent.x
      : clampVal(stick.x + (stick.x > w * 0.5 ? -68 : 68), 80, w - 80);
    const cy = cent.state === 'coiled' || cent.state === 'coiling'
      ? cent.y
      : clampVal(stick.y + 18, 80, h - 80);
    if (pickCozyFireflies(Math.min(3, _cozyFreeFireflies.length), cx, cy) < 2) {
      resetCozyScene(false);
      return false;
    }
    sc.centipede = cent;
    sc.stickInsect = stick;
    sc.focusX = cx;
    sc.focusY = cy;
    sc.centipedeTargetX = cx;
    sc.centipedeTargetY = cy;
    sc.centipedeMode = 'coil';
    sc.duration = randBetween(9.0, 11.5);
    sc.accentHue = sc.fireflySlots[0].firefly.hue ?? 190;
    sc.accentRadius = 76;
    return true;
  }

  if (type === 'silk_hammock') {
    const moth = pickOne(moths, isCozyMothFree);
    if (!moth) {
      resetCozyScene(false);
      return false;
    }
    sc.gentleSpider = gentle;
    sc.acidSpider = acid;
    sc.moth = moth;
    sc.acidPeaceful = true;
    sc.focusX = clampVal((gentle.x + acid.x) * 0.5, 110, w - 110);
    sc.focusY = clampVal((gentle.y + acid.y) * 0.5 - 32, 84, h - 110);
    sc.mothTargetX = sc.focusX;
    sc.mothTargetY = sc.focusY;
    sc.mothMode = 'loop';
    const sharedGesture = Math.random() < 0.5 ? 'bow' : 'sway';
    sc.gentleGesture = sharedGesture;
    sc.acidGesture = sharedGesture;
    sc.duration = randBetween(7.0, 9.0);
    sc.accentHue = 46;
    sc.accentRadius = 58;
    return true;
  }

  if (type === 'sync_duet') {
    const cent = pickOne(centipedes, isCozyCentipedeCalm);
    if (!cent) {
      resetCozyScene(false);
      return false;
    }
    if (pickCozyFireflies(Math.min(3, _cozyFreeFireflies.length), mantis.x, mantis.y) < 1) {
      resetCozyScene(false);
      return false;
    }
    sc.mantis = mantis;
    sc.centipede = cent;
    sc.focusX = clampVal(mantis.x, 100, w - 100);
    sc.focusY = clampVal(mantis.y, 90, h - 100);
    sc.mantisSpotX = sc.focusX;
    sc.mantisSpotY = sc.focusY;
    sc.mantisMode = 'duet';
    const side = mantis.x > w * 0.5 ? -1 : 1;
    sc.centipedeTargetX = clampVal(mantis.x + side * 95, 80, w - 80);
    sc.centipedeTargetY = clampVal(mantis.y + 42, 80, h - 80);
    sc.centipedeMode = 'duet';
    sc.duration = randBetween(7.5, 9.5);
    sc.accentHue = sc.fireflySlots[0].firefly.hue ?? 160;
    sc.accentRadius = 70;
    return true;
  }

  if (type === 'quiet_echo_guest') {
    const stick = pickOne(sticks, isCozyStickCalm);
    if (!stick || !activeEcho) {
      resetCozyScene(false);
      return false;
    }
    const cl = getStickClusterAnchor(stick);
    if (Math.hypot(activeEcho.x - cl.x, activeEcho.y - cl.y) > 460) {
      resetCozyScene(false);
      return false;
    }
    sc.echoMoth = activeEcho;
    sc.stickInsect = stick;
    sc.gentleSpider = gentle;
    sc.focusX = cl.x;
    sc.focusY = cl.y;
    sc.gentleGesture = Math.random() < 0.5 ? 'sway' : 'wave_left';
    sc.duration = randBetween(7.0, 9.0);
    sc.accentHue = 205;
    sc.accentRadius = 68;
    if (typeof stick.applyResonanceTone === 'function') {
      stick.applyResonanceTone(205, 44, 70, 9.0, { mode: 'echo_calm', maxGlow: 0.42 });
    }
    return true;
  }

  if (type === 'reading_room') {
    const stick = pickOne(sticks, isCozyStickCalm);
    const moth = pickOne(moths, isCozyMothFree);
    if (!stick || !moth) {
      resetCozyScene(false);
      return false;
    }
    const cl = getStickClusterAnchor(stick);
    sc.stickInsect = stick;
    sc.moth = moth;
    sc.mantis = mantis;
    sc.focusX = cl.x;
    sc.focusY = cl.y;
    const mSide = cl.x > w * 0.5 ? -1 : 1;
    sc.mothTargetX = clampVal(cl.x + mSide * 22, 54, w - 54);
    sc.mothTargetY = clampVal(cl.y - 18, 54, h - 54);
    sc.mothMode = 'perch';
    sc.mantisSpotX = clampVal(cl.x + (mantis.x >= cl.x ? 1 : -1) * 136, 72, w - 72);
    sc.mantisSpotY = clampVal(cl.y - 28, 72, h - 72);
    sc.mantisMode = 'leaf_sway';
    sc.duration = randBetween(8.5, 11.0);
    sc.accentHue = 158;
    sc.accentRadius = 60;
    return true;
  }

  if (type === 'evening_caravan') {
    const beetle = pickOne(stags, isCozyStagCalm);
    const cent = pickOne(centipedes, isCozyCentipedeCalm);
    if (!beetle || !cent) {
      resetCozyScene(false);
      return false;
    }
    if (pickCozyFireflies(Math.min(3, _cozyFreeFireflies.length), beetle.x, beetle.y - 45) < 1) {
      resetCozyScene(false);
      return false;
    }
    sc.stagBeetle = beetle;
    sc.centipede = cent;
    const dir = beetle.x > w * 0.55 ? -1 : 1;
    sc.beetleDir = dir;
    sc.beetleTargetX = clampVal(beetle.x + dir * 230, 95, w - 95);
    sc.beetleTargetY = clampVal(h - 46, 80, h - 34);
    sc.centipedeMode = 'caravan';
    sc.focusX = beetle.x;
    sc.focusY = sc.beetleTargetY - 24;
    sc.duration = randBetween(9.0, 11.5);
    sc.accentHue = sc.fireflySlots[0].firefly.hue ?? 42;
    sc.accentRadius = 74;
    return true;
  }

  // 1. «Нить через порог» (Домовик + Кристал + Провідник)
  if (type === 'thread_across_threshold') {
    if (!isGentleNearCornerWeb(gentle, 95)) {
      resetCozyScene(false);
      return false;
    }
    const stick = pickOne(sticks, isCozyStickCalm, (st) => st.state !== 'deep_hide');
    const cent = pickOne(centipedes, isCozyCentipedeCalm, (c) => (c.carriedCharge || 0) > 0.12);
    if (!stick || !cent) {
      resetCozyScene(false);
      return false;
    }
    const cw = gentle.cornerWeb;
    const edgeR = (cw.reach ?? 180) * 0.92;
    sc.gentleSpider = gentle;
    sc.stickInsect = stick;
    sc.centipede = cent;
    sc.focusX = clampVal((cw.x ?? 0) + edgeR * 0.78, 90, w - 90);
    sc.focusY = clampVal((cw.y ?? 0) + edgeR * 0.68, 90, h - 90);
    sc.centipedeTargetX = sc.focusX;
    sc.centipedeTargetY = sc.focusY;
    sc.centipedeMode = 'duet';
    sc.gentleGesture = DIALOGUE_GESTURES[Math.floor(Math.random() * DIALOGUE_GESTURES.length)];
    sc.duration = randBetween(8.0, 10.5);
    const toneHue = cent.carriedHue ?? 168;
    sc.accentHue = toneHue;
    sc.accentRadius = 60;
    if (typeof stick.applyResonanceTone === 'function') {
      stick.applyResonanceTone(toneHue, 58, 64, 9.0, { mode: 'cozy_threshold', maxGlow: 0.4 });
    }
    return true;
  }

  // 2. «Проводник у рогов» (Ліквідатор + Провідник + Вогник)
  if (type === 'guide_at_horns') {
    const beetle = pickOne(stags, isCozyStagCalm);
    const cent = pickOne(centipedes, isCozyCentipedeCalm, (c) => (c.carriedCharge || 0) > 0.12);
    if (!beetle || !cent) {
      resetCozyScene(false);
      return false;
    }
    const hp = typeof beetle.getHornWorldPos === 'function' ? beetle.getHornWorldPos() : { x: beetle.x, y: beetle.y - 24 };
    if (pickCozyFireflies(1, hp.x, hp.y) < 1) {
      resetCozyScene(false);
      return false;
    }
    sc.stagBeetle = beetle;
    sc.centipede = cent;
    sc.focusX = hp.x;
    sc.focusY = hp.y;
    const side = cent.x >= beetle.x ? 1 : -1;
    sc.centipedeTargetX = clampVal(beetle.x + side * 82, 70, w - 70);
    sc.centipedeTargetY = clampVal(beetle.y - 10, 70, h - 42);
    sc.centipedeMode = 'duet';
    sc.duration = randBetween(8.0, 10.5);
    const accentHue = cent.carriedHue ?? sc.fireflySlots[0].firefly.hue ?? 165;
    sc.accentHue = accentHue;
    sc.accentRadius = 64;
    if (typeof beetle.applyHornColorOverride === 'function') {
      beetle.applyHornColorOverride(accentHue, 14, { source: 'resonance', sat: 76, lit: 54 });
    }
    return true;
  }

  // 3. «Шёпот в пыльце» (Міль + Домовик + Ехо-міль)
  if (type === 'pollen_whisper') {
    if (!isGentleNearCornerWeb(gentle, 90)) {
      resetCozyScene(false);
      return false;
    }
    const moth = pickOne(moths, isCozyMothFree);
    if (!moth || !activeEcho) {
      resetCozyScene(false);
      return false;
    }
    const cw = gentle.cornerWeb;
    const fx = clampVal((cw.x ?? 0) + (cw.reach ?? 165) * 0.72, 90, w - 90);
    const fy = clampVal((cw.y ?? 0) + (cw.reach ?? 165) * 0.65, 90, h - 90);
    if (Math.hypot(activeEcho.x - fx, activeEcho.y - fy) > 460) {
      resetCozyScene(false);
      return false;
    }
    sc.gentleSpider = gentle;
    sc.moth = moth;
    sc.echoMoth = activeEcho;
    sc.focusX = fx;
    sc.focusY = fy;
    sc.mothTargetX = sc.focusX;
    sc.mothTargetY = sc.focusY;
    sc.mothMode = 'loop';
    sc.gentleGesture = 'wave_both';
    sc.duration = randBetween(7.0, 9.0);
    sc.accentHue = 225;
    sc.accentRadius = 60;
    return true;
  }

  // 4. «Часовой в тени» (Мисливець + Кристал + Вогники)
  if (type === 'sentry_in_shadow') {
    const stick = pickOne(sticks, isCozyStickCalm, (st) => st.state === 'deep_hide');
    if (!stick) {
      resetCozyScene(false);
      return false;
    }
    const cl = getStickClusterAnchor(stick);
    if (Math.hypot(acid.x - cl.x, acid.y - cl.y) > 460) {
      resetCozyScene(false);
      return false;
    }
    if (pickCozyFireflies(2, cl.x, cl.y) < 2) {
      resetCozyScene(false);
      return false;
    }
    sc.acidSpider = acid;
    sc.stickInsect = stick;
    sc.acidPeaceful = true;
    sc.acidGesture = 'sway';
    sc.focusX = cl.x;
    sc.focusY = cl.y;
    sc.duration = randBetween(8.0, 10.5);
    sc.accentHue = sc.fireflySlots[0].firefly.hue ?? 150;
    sc.accentRadius = 64;
    return true;
  }

  // 5. «Два берега» (Домовик + Ліквідатор + Міль)
  if (type === 'two_shores') {
    const beetle = pickOne(stags, isCozyStagCalm);
    const moth = pickOne(moths, isCozyMothFree);
    if (!beetle || !moth) {
      resetCozyScene(false);
      return false;
    }
    sc.gentleSpider = gentle;
    sc.stagBeetle = beetle;
    sc.moth = moth;
    sc.focusX = clampVal((gentle.x + beetle.x) * 0.5, 90, w - 90);
    sc.focusY = clampVal((gentle.y + beetle.y) * 0.5, 90, h - 90);
    sc.mothTargetX = sc.focusX;
    sc.mothTargetY = sc.focusY;
    sc.mothMode = 'loop';
    sc.gentleGesture = Math.random() < 0.5 ? 'wave_left' : 'bow';
    sc.duration = randBetween(7.5, 9.5);
    sc.accentHue = 48;
    sc.accentRadius = 56;
    return true;
  }

  // 6. «Спираль на двоих» (Провідник + Регент + Кристал)
  if (type === 'spiral_for_two') {
    const stick = pickOne(sticks, isCozyStickCalm);
    const cent = pickOne(centipedes, isCozyCentipedeCalm, (c) => c.state === 'coiled' || c.state === 'coiling');
    if (!stick || !cent) {
      resetCozyScene(false);
      return false;
    }
    const cx = cent.state === 'coiled' || cent.state === 'coiling'
      ? cent.x
      : clampVal(stick.x + (stick.x > w * 0.5 ? -66 : 66), 80, w - 80);
    const cy = cent.state === 'coiled' || cent.state === 'coiling'
      ? cent.y
      : clampVal(stick.y + 14, 80, h - 80);
    sc.centipede = cent;
    sc.mantis = mantis;
    sc.stickInsect = stick;
    sc.focusX = stick.x;
    sc.focusY = stick.y;
    sc.centipedeTargetX = cx;
    sc.centipedeTargetY = cy;
    sc.centipedeMode = 'coil';
    sc.mantisSpotX = clampVal(stick.x + (mantis.x >= stick.x ? 1 : -1) * 130, 74, w - 74);
    sc.mantisSpotY = clampVal(stick.y - 24, 74, h - 74);
    sc.mantisMode = 'duet';
    sc.duration = randBetween(8.5, 11.0);
    const toneHue = cent.carriedHue ?? 162;
    sc.accentHue = toneHue;
    sc.accentRadius = 66;
    if (typeof stick.applyResonanceTone === 'function') {
      stick.applyResonanceTone(toneHue, 64, 62, 11.5, { mode: 'cozy_spiral', maxGlow: 0.44 });
    }
    return true;
  }

  // --- Хаотичные сценарии (цепочки реакций и перехваты) ---

  // C1. «Световая дуэль у маяка» (Регент + Ліквідатор + Вогники)
  if (type === 'beacon_light_duel') {
    const beetle = pickOne(
      stags,
      isCozyStagCalm,
      (b) => Boolean(b.isAlbino || b.hornOverrideSource === 'beacon' || (b.beaconGlowStrength || 0) > 0.1)
    );
    if (!beetle) {
      resetCozyScene(false);
      return false;
    }
    const hp = typeof beetle.getHornWorldPos === 'function' ? beetle.getHornWorldPos() : { x: beetle.x, y: beetle.y - 24 };
    if (pickCozyFireflies(Math.min(2, _cozyFreeFireflies.length), (hp.x + mantis.x) * 0.5, (hp.y + mantis.y) * 0.5) < 1) {
      resetCozyScene(false);
      return false;
    }
    sc.stagBeetle = beetle;
    sc.mantis = mantis;
    sc.duelWinner = Math.random() < 0.5 ? 'mantis' : 'beetle';
    sc.mantisSpotX = clampVal(beetle.x + (mantis.x >= beetle.x ? 1 : -1) * 165, 76, w - 76);
    sc.mantisSpotY = clampVal(beetle.y - 110, 76, h - 90);
    sc.mantisMode = 'duet';
    sc.focusX = (hp.x + sc.mantisSpotX) * 0.5;
    sc.focusY = (hp.y + sc.mantisSpotY) * 0.5;
    sc.duration = randBetween(7.0, 9.0);
    sc.accentHue = sc.fireflySlots[0].firefly.hue ?? 48;
    sc.accentRadius = 74;
    return true;
  }

  // C2. «Паровозик в паутинном лабиринте» (Ехо-міль + Міль + Домовик + Мисливець)
  if (type === 'web_labyrinth_train') {
    if (!isGentleNearCornerWeb(gentle, 95)) {
      resetCozyScene(false);
      return false;
    }
    const moth = pickOne(moths, isCozyMothFree);
    if (!moth || !activeEcho) {
      resetCozyScene(false);
      return false;
    }
    const cw = gentle.cornerWeb;
    const fx = clampVal((cw.x ?? 0) + (cw.reach ?? 165) * 0.72, 95, w - 95);
    const fy = clampVal((cw.y ?? 0) + (cw.reach ?? 165) * 0.65, 95, h - 95);
    if (Math.hypot(acid.x - fx, acid.y - fy) > 520) {
      resetCozyScene(false);
      return false;
    }
    sc.echoMoth = activeEcho;
    sc.moth = moth;
    sc.gentleSpider = gentle;
    sc.acidSpider = acid;
    sc.acidPeaceful = true;
    sc.focusX = fx;
    sc.focusY = fy;
    sc.echoRicochetX = clampVal(w - sc.focusX, 95, w - 95);
    sc.echoRicochetY = clampVal(sc.focusY + randBetween(-90, 120), 85, h - 85);
    sc.mothTargetX = activeEcho.x;
    sc.mothTargetY = activeEcho.y;
    sc.mothMode = 'loop';
    sc.gentleGesture = 'wave_both';
    sc.acidPassX = clampVal(sc.focusX + 45, 75, w - 75);
    sc.acidPassY = clampVal(sc.focusY + 35, 75, h - 75);
    sc.duration = randBetween(6.5, 8.5);
    sc.accentHue = 250;
    sc.accentRadius = 62;
    return true;
  }

  // C3. «Эстафета вихря» (Ліквідатор + Міль + Кристал + Провідник)
  if (type === 'vortex_relay') {
    const beetle = pickOne(stags, isCozyStagCalm);
    const moth = pickOne(moths, isCozyMothFree);
    const stick = pickOne(sticks, isCozyStickCalm);
    const cent = pickOne(centipedes, isCozyCentipedeCalm);
    if (!beetle || !moth || !stick || !cent) {
      resetCozyScene(false);
      return false;
    }
    sc.stagBeetle = beetle;
    sc.moth = moth;
    sc.stickInsect = stick;
    sc.centipede = cent;
    sc.beetleDir = beetle.x > w * 0.55 ? -1 : 1;
    sc.beetleTargetX = clampVal(beetle.x + sc.beetleDir * 190, 90, w - 90);
    sc.beetleTargetY = clampVal(h - 46, 80, h - 34);
    sc.centipedeTargetX = clampVal((beetle.x + stick.x) * 0.5, 80, w - 80);
    sc.centipedeTargetY = clampVal((beetle.y + stick.y) * 0.5, 80, h - 80);
    sc.centipedeMode = 'approach';
    sc.mothMode = 'loop';
    sc.focusX = beetle.x;
    sc.focusY = beetle.y - 36;
    sc.duration = randBetween(7.0, 9.0);
    sc.accentHue = cent.carriedHue ?? 172;
    sc.accentRadius = 64;
    return true;
  }

  // C4. «Переполох в созвездии» (Вогники + Мисливець + Провідник)
  if (type === 'constellation_commotion') {
    const cent = pickOne(centipedes, isCozyCentipedeCalm);
    if (!cent) {
      resetCozyScene(false);
      return false;
    }
    // Якорим кольцо рядом с реальной позицией Мисливця, чтобы он прошёл через него без «бега в пустоту»
    const dirToCenter = acid.x < w * 0.5 ? 1 : -1;
    const cx = clampVal(acid.x + dirToCenter * randBetween(115, 165), 130, w - 130);
    const cy = clampVal(acid.y + randBetween(-65, 65), 110, h - 130);
    if (pickCozyFireflies(3, cx, cy) < 3) {
      resetCozyScene(false);
      return false;
    }
    sc.acidSpider = acid;
    sc.centipede = cent;
    sc.acidPeaceful = true;
    sc.focusX = cx;
    sc.focusY = cy;
    sc.acidPassX = clampVal(cx + dirToCenter * 115, 75, w - 75);
    sc.acidPassY = clampVal(cy + randBetween(-30, 30), 75, h - 75);
    sc.centipedeTargetX = clampVal(cent.x < w * 0.5 ? 110 : w - 110, 80, w - 80);
    sc.centipedeTargetY = clampVal(h - 72, 90, h - 55);
    sc.centipedeMode = 'approach';
    sc.ringDir = Math.random() < 0.5 ? 1 : -1;
    sc.duration = randBetween(7.5, 9.5);
    sc.accentHue = sc.fireflySlots[0].firefly.hue ?? 200;
    sc.accentRadius = 78;
    return true;
  }

  // C5. «Тёмный дирижёр в тупике» (Регент dusk_bark + Ехо-міль + Кристал)
  if (type === 'dark_conductor_ricochet') {
    const stick = pickOne(sticks, isCozyStickCalm);
    if (!stick || !activeEcho) {
      resetCozyScene(false);
      return false;
    }
    const cl = getStickClusterAnchor(stick);
    if (Math.hypot(mantis.x - activeEcho.x, mantis.y - activeEcho.y) > 540) {
      resetCozyScene(false);
      return false;
    }
    sc.mantis = mantis;
    sc.echoMoth = activeEcho;
    sc.stickInsect = stick;
    sc.mantisSpotX = clampVal(mantis.x, 76, w - 76);
    sc.mantisSpotY = clampVal(mantis.y, 76, h - 76);
    sc.mantisMode = 'duet';
    sc.focusX = cl.x;
    sc.focusY = cl.y;
    sc.echoRicochetX = clampVal(w - activeEcho.x, 90, w - 90);
    sc.echoRicochetY = clampVal(h - activeEcho.y, 90, h - 90);
    sc.duration = randBetween(6.5, 8.5);
    sc.accentHue = 198;
    sc.accentRadius = 70;
    if (typeof stick.applyResonanceTone === 'function') {
      stick.applyResonanceTone(198, 74, 72, 8.5, { mode: 'dark_spark', maxGlow: 0.48 });
    }
    return true;
  }

  // C6. «Сонный бунт после пробуждения» (4-секундный каскад при wakeCascadeId)
  if (type === 'wake_rebellion') {
    let participantsCount = 0;
    if (isCozyGentleCalm(gentle)) {
      sc.gentleSpider = gentle;
      sc.gentleGesture = 'wave_both';
      participantsCount += 1;
    }
    if (isCozyAcidCalm(acid, false)) {
      sc.acidSpider = acid;
      sc.acidPeaceful = true;
      sc.acidGesture = 'sway';
      participantsCount += 1;
    }
    const cent = pickOne(centipedes, isCozyCentipedeCalm);
    if (cent) {
      sc.centipede = cent;
      sc.centipedeMode = 'duet';
      sc.centipedeTargetX = cent.x;
      sc.centipedeTargetY = cent.y;
      if (typeof cent.postCoilBoostTimer === 'number') {
        cent.postCoilBoostTimer = Math.max(cent.postCoilBoostTimer, 2.6);
      }
      participantsCount += 1;
    }
    const beetle = pickOne(stags, isCozyStagCalm);
    if (beetle) {
      sc.stagBeetle = beetle;
      participantsCount += 1;
    }
    const ffPicked = pickCozyFireflies(Math.min(3, _cozyFreeFireflies.length), w * 0.5, h * 0.5);
    if (ffPicked > 0) {
      const waveHue = Math.floor(Math.random() * 360);
      for (let i = 0; i < ffPicked; i += 1) {
        const f = sc.fireflySlots[i].firefly;
        if (f && typeof f.receiveClickWave === 'function') {
          f.receiveClickWave((waveHue + i * 24) % 360, i * 0.22, 3.2);
        }
      }
      participantsCount += 1;
    }
    if (participantsCount < 2) {
      resetCozyScene(false);
      return false;
    }
    sc.focusX = w * 0.5;
    sc.focusY = h * 0.5;
    sc.duration = 4.0;
    sc.accentHue = 54;
    sc.accentRadius = 82;
    return true;
  }

  // --- Стайные геометрические фигуры (строго однородные: вид взаимодействует только со своим видом) ---

  // F1. «Геометрический танец Вогников» (только Вогники 3+)
  if (type === 'firefly_geo_storm') {
    if (_cozyFreeFireflies.length < 3) {
      resetCozyScene(false);
      return false;
    }
    const count = Math.min(8, _cozyFreeFireflies.length);
    const cx = clampVal(w * 0.5 + randBetween(-140, 140), 130, w - 130);
    const cy = clampVal(h * 0.45 + randBetween(-65, 65), 110, h - 120);
    for (let i = 0; i < count; i += 1) {
      addFormationMember('firefly', _cozyFreeFireflies[i], _cozyFreeFireflies[i].hue ?? 52, i % 2);
    }
    sc.focusX = cx;
    sc.focusY = cy;
    sc.formationRx = randBetween(72, 94);
    sc.formationRy = randBetween(56, 74);
    sc.duration = randBetween(8.0, 10.5) * durMul;
    sc.accentHue = _cozyFreeFireflies[0].hue ?? 50;
    sc.accentRadius = 86;
    return true;
  }

  // F2. «Звёздный танец Моли» (только Моли 2+)
  if (type === 'moth_star_ram') {
    let added = 0;
    for (let i = 0; i < moths.length && added < 5; i += 1) {
      if (isCozyMothFree(moths[i])) {
        addFormationMember('moth', moths[i], 42 + added * 35, added % 2);
        added += 1;
      }
    }
    if (added < 2) {
      resetCozyScene(false);
      return false;
    }
    if (added < 3) {
      sc.formationShape = 'circle';
    }
    sc.focusX = clampVal(w * 0.5 + randBetween(-140, 140), 130, w - 130);
    sc.focusY = clampVal(h * 0.42 + randBetween(-65, 65), 110, h - 110);
    sc.formationRx = 82;
    sc.formationRy = 66;
    sc.duration = randBetween(7.5, 9.5) * durMul;
    sc.accentHue = 46;
    sc.accentRadius = 78;
    return true;
  }

  // F3. «Куб-фигура Провідників» (только Провідники 2–5)
  if (type === 'centipede_cube_cage') {
    let added = 0;
    for (let i = 0; i < centipedes.length && added < 5; i += 1) {
      if (isCozyCentipedeCalm(centipedes[i])) {
        addFormationMember('centipede', centipedes[i], centipedes[i].carriedHue ?? 172, added % 2);
        added += 1;
      }
    }
    if (added < 2) {
      resetCozyScene(false);
      return false;
    }
    sc.focusX = clampVal(w * 0.5 + randBetween(-120, 120), 130, w - 130);
    sc.focusY = clampVal(h * 0.48 + randBetween(-70, 70), 110, h - 110);
    sc.formationRx = 92;
    sc.formationRy = 74;
    sc.duration = randBetween(8.0, 10.0) * durMul;
    sc.accentHue = sc.formationSlots[0].hue ?? 170;
    sc.accentRadius = 84;
    return true;
  }

  // F4. «Маятниковый клин» (строго один вид: либо только Вогники 4+, либо только Моли 3+)
  if (type === 'pendulum_wedge') {
    const canFireflies = _cozyFreeFireflies.length >= 4;
    let freeMothsCount = 0;
    for (let i = 0; i < moths.length; i += 1) {
      if (isCozyMothFree(moths[i])) freeMothsCount += 1;
    }
    const canMoths = freeMothsCount >= 3;
    if (!canFireflies && !canMoths) {
      resetCozyScene(false);
      return false;
    }
    const useFireflies = canFireflies && (!canMoths || Math.random() < 0.55);
    if (useFireflies) {
      const fAdded = Math.min(6, _cozyFreeFireflies.length);
      for (let i = 0; i < fAdded; i += 1) {
        addFormationMember('firefly', _cozyFreeFireflies[i], _cozyFreeFireflies[i].hue ?? 195, i % 2);
      }
      sc.accentHue = _cozyFreeFireflies[0].hue ?? 195;
    } else {
      let mAdded = 0;
      for (let i = 0; i < moths.length && mAdded < 5; i += 1) {
        if (isCozyMothFree(moths[i])) {
          addFormationMember('moth', moths[i], 55, mAdded % 2);
          mAdded += 1;
        }
      }
      sc.accentHue = 52;
    }
    sc.formationShape = Math.random() < 0.55 ? 'diamond' : 'circle';
    sc.focusX = clampVal(w * 0.5 + randBetween(-120, 120), 130, w - 130);
    sc.focusY = clampVal(h * 0.44 + randBetween(-70, 70), 110, h - 120);
    sc.formationRx = 88;
    sc.formationRy = 64;
    sc.duration = randBetween(7.5, 9.5) * durMul;
    sc.accentRadius = 80;
    return true;
  }

  // F5. «Разлом созвездия» (только Вогники 4+: круг -> звезда -> 2 мини-ромба)
  if (type === 'constellation_fracture') {
    if (_cozyFreeFireflies.length < 4) {
      resetCozyScene(false);
      return false;
    }
    const fCount = Math.min(8, _cozyFreeFireflies.length);
    for (let i = 0; i < fCount; i += 1) {
      addFormationMember('firefly', _cozyFreeFireflies[i], _cozyFreeFireflies[i].hue ?? 200, i < Math.ceil(fCount * 0.5) ? 0 : 1);
    }
    sc.formationShape = 'circle';
    sc.focusX = clampVal(w * 0.5 + randBetween(-100, 100), 140, w - 140);
    sc.focusY = clampVal(h * 0.45 + randBetween(-60, 60), 110, h - 120);
    sc.formationRx = 82;
    sc.formationRy = 64;
    sc.duration = randBetween(8.5, 10.5) * durMul;
    sc.accentHue = _cozyFreeFireflies[0].hue ?? 205;
    sc.accentRadius = 86;
    return true;
  }

  resetCozyScene(false);
  return false;
}

function updateCozyScene(dt, gentle, acid, mantis, fireflies, moths, sticks, centipedes, stags, activeEcho) {
  const sc = activeCozyScene;

  const bigEventBusy = isAnyGlobalEventBusy();

  // Уровень 0 (критичный, не прерывается): активное поедание/кокон/тёмная вспышка
  const level0Busy = Boolean(
    (mantis && mantis.state === 'eating_moth') ||
    (acid && acid.state === 'wrap_cocoon') ||
    (activeEcho && activeEcho.state === 'dark_flash')
  );

  // Фаза мягкого рассеивания (disperse / handoff) перед переходом в idle
  if (sc.phase === 'disperse') {
    sc.disperseTimer -= dt;
    const tFade = clampVal(sc.disperseTimer / Math.max(0.1, sc.disperseDuration), 0, 1);
    sc.accentAlpha = tFade * 0.10;
    sc.formationLineAlpha = tFade * 0.14;
    for (let i = 0; i < sc.formationCount; i += 1) {
      const sl = sc.formationSlots[i];
      if (!sl || !sl.ref) continue;
      sl.targetX = clampVal(sl.ref.x + sl.disperseVx * dt * 2.2, 46, viewportWidth - 46);
      sl.targetY = clampVal(sl.ref.y + sl.disperseVy * dt * 2.2, 46, viewportHeight - 46);
    }
    if (sc.disperseTimer <= 0) {
      resetCozyScene(true, false);
    }
    return;
  }

  // «Сонный бунт после пробуждения» при wakeCascadeId (единичный 4-секундный каскад без шторма)
  if (wakeCascadeId !== sc.lastWakeId) {
    sc.lastWakeId = wakeCascadeId;
    if (sc.phase === 'idle' && !bigEventBusy && sc.settleDelay <= 0) {
      _cozyFreeFireflies.length = 0;
      for (let i = 0; i < fireflies.length; i += 1) {
        if (isCozyFireflyFree(fireflies[i])) _cozyFreeFireflies.push(fireflies[i]);
      }
      if (startCozyScene('wake_rebellion', gentle, acid, mantis, moths, sticks, centipedes, stags, activeEcho)) {
        setSceneSlotLocks(true);
        return;
      }
    }
    sc.settleDelay = Math.max(
      sc.settleDelay,
      randBetween(COZY_SCENE_CONFIG.wakeGraceMinSec, COZY_SCENE_CONFIG.wakeGraceMaxSec)
    );
  }

  if (sc.settleDelay > 0) {
    sc.settleDelay = Math.max(0, sc.settleDelay - dt);
  }
  if (sc.cooldownTimer > 0) {
    sc.cooldownTimer = Math.max(0, sc.cooldownTimer - dt);
  }

  if (sc.phase === 'idle') {
    if (bigEventBusy || level0Busy || sc.settleDelay > 0 || sc.cooldownTimer > 0 || idleBlend >= COZY_SCENE_CONFIG.idleSkipThreshold) {
      return;
    }

    sc.checkTimer -= dt;
    if (sc.checkTimer > 0) return;
    const intervalMul = isOnBattery ? COZY_SCENE_CONFIG.batteryIntervalMul : 1.0;
    sc.checkTimer = randBetween(COZY_SCENE_CONFIG.checkIntervalMin, COZY_SCENE_CONFIG.checkIntervalMax) * intervalMul;

    // Собираем свободных светлячков без .filter()
    _cozyFreeFireflies.length = 0;
    for (let i = 0; i < fireflies.length; i += 1) {
      const f = fireflies[i];
      if (isCozyFireflyFree(f)) _cozyFreeFireflies.push(f);
    }

    const gOk = isCozyGentleCalm(gentle);
    const aOk = isCozyAcidCalm(acid, false);
    const aGentleOk = isCozyAcidCalm(acid, true);
    const manOk = isCozyMantisCalm(mantis);

    let hasMoth = false;
    for (let i = 0; i < moths.length; i += 1) {
      if (isCozyMothFree(moths[i])) { hasMoth = true; break; }
    }
    let hasStick = false;
    for (let i = 0; i < sticks.length; i += 1) {
      if (isCozyStickCalm(sticks[i])) { hasStick = true; break; }
    }
    let hasCent = false;
    for (let i = 0; i < centipedes.length; i += 1) {
      if (isCozyCentipedeCalm(centipedes[i])) { hasCent = true; break; }
    }
    let hasStag = false;
    for (let i = 0; i < stags.length; i += 1) {
      if (isCozyStagCalm(stags[i])) { hasStag = true; break; }
    }
    const echoOk = Boolean(activeEcho && activeEcho.isVisibleForFollowers() && activeEcho.state === 'roam');
    const ffCount = _cozyFreeFireflies.length;

    _cozyCandidateTypes.length = 0;
    _chaosCandidateTypes.length = 0;
    _formationCandidateTypes.length = 0;

    let freeMothCount = 0;
    for (let i = 0; i < moths.length; i += 1) {
      if (isCozyMothFree(moths[i])) freeMothCount += 1;
    }
    let freeCentCount = 0;
    for (let i = 0; i < centipedes.length; i += 1) {
      if (isCozyCentipedeCalm(centipedes[i])) freeCentCount += 1;
    }

    // Уровень 1А: однородные стайные геометрические фигуры (вид танцует только со своим видом)
    if (ffCount >= 3) _formationCandidateTypes.push('firefly_geo_storm');
    if (freeMothCount >= 2) _formationCandidateTypes.push('moth_star_ram');
    if (freeCentCount >= 2) _formationCandidateTypes.push('centipede_cube_cage');
    if (ffCount >= 4 || freeMothCount >= 3) _formationCandidateTypes.push('pendulum_wedge');
    if (ffCount >= 4) _formationCandidateTypes.push('constellation_fracture');

    // Мирные мульти-сцены
    if (gOk && hasCent && ffCount >= 1) _cozyCandidateTypes.push('silk_post', 'silk_post');
    if (hasStick && hasMoth && aGentleOk) _cozyCandidateTypes.push('camouflage_lesson', 'camouflage_lesson');
    if (hasStag && ffCount >= 1 && manOk) _cozyCandidateTypes.push('crowned_horn', 'crowned_horn');
    if (hasCent && hasStick && ffCount >= 2) _cozyCandidateTypes.push('dream_coil', 'dream_coil');
    if (gOk && aOk && hasMoth) _cozyCandidateTypes.push('silk_hammock', 'silk_hammock');
    if (manOk && hasCent && ffCount >= 1) _cozyCandidateTypes.push('sync_duet', 'sync_duet');
    if (echoOk && hasStick && gOk) {
      _cozyCandidateTypes.push('quiet_echo_guest', 'quiet_echo_guest');
      if (crystalHarmonyEvent.phase === 'active') {
        _cozyCandidateTypes.push('quiet_echo_guest');
      }
    }
    if (hasStick && hasMoth && manOk) _cozyCandidateTypes.push('reading_room', 'reading_room');
    if (hasStag && hasCent && ffCount >= 1) _cozyCandidateTypes.push('evening_caravan', 'evening_caravan');
    if (gOk && hasStick && hasCent) _cozyCandidateTypes.push('thread_across_threshold', 'thread_across_threshold');
    if (hasStag && hasCent && ffCount >= 1) _cozyCandidateTypes.push('guide_at_horns', 'guide_at_horns');
    if (echoOk && hasMoth && gOk) _cozyCandidateTypes.push('pollen_whisper', 'pollen_whisper');
    if (aGentleOk && hasStick && ffCount >= 2) _cozyCandidateTypes.push('sentry_in_shadow', 'sentry_in_shadow');
    if (gOk && hasStag && hasMoth) _cozyCandidateTypes.push('two_shores', 'two_shores');
    if (hasCent && manOk && hasStick) _cozyCandidateTypes.push('spiral_for_two', 'spiral_for_two');
    if (gOk && ffCount >= 1) _cozyCandidateTypes.push('lantern_for_gentle');

    // Хаотичные цепные сценарии (общий слот, вес chaosWeight = 0.38)
    if (manOk && hasStag && ffCount >= 1) _chaosCandidateTypes.push('beacon_light_duel');
    if (echoOk && hasMoth && gOk && aOk) {
      _chaosCandidateTypes.push('web_labyrinth_train');
      if (acid && acid.archetype === 'impulsive') _chaosCandidateTypes.push('web_labyrinth_train');
    }
    if (hasStag && hasMoth && hasStick && hasCent) _chaosCandidateTypes.push('vortex_relay');
    if (ffCount >= 3 && aGentleOk && hasCent) _chaosCandidateTypes.push('constellation_commotion');
    if (manOk && echoOk && hasStick) {
      _chaosCandidateTypes.push('dark_conductor_ricochet');
      if (mantis && mantis.morph && mantis.morph.id === 'dusk_bark') {
        _chaosCandidateTypes.push('dark_conductor_ricochet');
      }
    }

    const roll = Math.random();
    const allowFormation = _formationCandidateTypes.length > 0 && !(sc.lastCategory === 'formation' && _cozyCandidateTypes.length > 0);
    let pool = _cozyCandidateTypes;
    if (allowFormation && roll < COZY_SCENE_CONFIG.formationWeight) {
      pool = _formationCandidateTypes;
    } else if (_chaosCandidateTypes.length > 0 && roll < (allowFormation ? COZY_SCENE_CONFIG.formationWeight : 0) + COZY_SCENE_CONFIG.chaosWeight) {
      pool = _chaosCandidateTypes;
    } else if (_cozyCandidateTypes.length === 0) {
      pool = _formationCandidateTypes.length > 0 ? _formationCandidateTypes : _chaosCandidateTypes;
    }
    if (pool.length === 0) return;

    let chosenType = pool[Math.floor(Math.random() * pool.length)];
    if (chosenType === sc.lastType && pool.length > 1) {
      chosenType = pool[Math.floor(Math.random() * pool.length)];
    }
    if (startCozyScene(chosenType, gentle, acid, mantis, moths, sticks, centipedes, stags, activeEcho)) {
      setSceneSlotLocks(true);
    }
    return;
  }

  // Активная фаза: мгновенно уступаем Уровню 0 (выход, поедание, клик, агрессия, старое событие)
  if (isAnyLegacyEventBusy() || level0Busy || idleBlend > 0.78) {
    if (sc.formationCount > 0 && !level0Busy) beginSceneDisperse(0.5, false);
    else resetCozyScene(false);
    return;
  }
  if (sc.gentleSpider && !isCozyGentleCalm(sc.gentleSpider)) {
    resetCozyScene(false);
    return;
  }
  if (
    sc.acidSpider &&
    !isCozyAcidCalm(
      sc.acidSpider,
      sc.type === 'camouflage_lesson' || sc.type === 'sentry_in_shadow' || sc.type === 'constellation_commotion'
    )
  ) {
    resetCozyScene(false);
    return;
  }
  if (sc.mantis && !isCozyMantisCalm(sc.mantis)) {
    resetCozyScene(false);
    return;
  }
  if (sc.moth && (!moths.includes(sc.moth) || !isCozyMothFree(sc.moth))) {
    resetCozyScene(false);
    return;
  }
  if (sc.stickInsect && (!sticks.includes(sc.stickInsect) || !isCozyStickCalm(sc.stickInsect))) {
    resetCozyScene(false);
    return;
  }
  if (sc.centipede && (!centipedes.includes(sc.centipede) || !isCozyCentipedeCalm(sc.centipede))) {
    resetCozyScene(false);
    return;
  }
  if (sc.stagBeetle && (!stags.includes(sc.stagBeetle) || !isCozyStagCalm(sc.stagBeetle))) {
    resetCozyScene(false);
    return;
  }
  if (sc.echoMoth && (!activeEcho || sc.echoMoth !== activeEcho || !activeEcho.isVisibleForFollowers())) {
    resetCozyScene(false);
    return;
  }
  for (let i = 0; i < sc.fireflyCount; i += 1) {
    const f = sc.fireflySlots[i].firefly;
    if (!f || !fireflies.includes(f) || !isCozyFireflyFree(f)) {
      resetCozyScene(false);
      return;
    }
  }
  for (let i = 0; i < sc.formationCount; i += 1) {
    const sl = sc.formationSlots[i];
    if (!sl || !sl.ref) continue;
    const valid =
      (sl.role === 'firefly' && fireflies.includes(sl.ref) && isCozyFireflyFree(sl.ref)) ||
      (sl.role === 'moth' && moths.includes(sl.ref) && isCozyMothFree(sl.ref)) ||
      (sl.role === 'centipede' && centipedes.includes(sl.ref) && isCozyCentipedeCalm(sl.ref));
    if (!valid) {
      resetCozyScene(false);
      return;
    }
  }

  sc.elapsed += dt;
  const prog = clampVal(sc.elapsed / Math.max(0.5, sc.duration), 0, 1);
  sc.gestureProgress = (sc.elapsed * 0.65) % 1;
  sc.accentAlpha = Math.sin(prog * Math.PI) * 0.13;

  const w = viewportWidth;
  const h = viewportHeight;

  if (sc.type === 'lantern_for_gentle') {
    const arcAng = -0.15 + Math.sin(sc.elapsed * 0.85) * 0.85;
    const slot = sc.fireflySlots[0];
    slot.targetX = clampVal(sc.focusX + Math.cos(arcAng) * 58, 46, w - 46);
    slot.targetY = clampVal(sc.focusY + Math.sin(arcAng) * 44, 46, h - 46);
  } else if (sc.type === 'silk_post') {
    const head = sc.centipede.segments && sc.centipede.segments[0] ? sc.centipede.segments[0] : sc.centipede;
    const slot = sc.fireflySlots[0];
    slot.angle += dt * 2.4;
    slot.targetX = clampVal(head.x + Math.cos(slot.angle) * 34, 44, w - 44);
    slot.targetY = clampVal(head.y + Math.sin(slot.angle) * 26, 44, h - 44);
    if (!sc.pulseEmitted && prog > 0.35 && isGentleNearCornerWeb(sc.gentleSpider, 85)) {
      sc.pulseEmitted = true;
      webPulses.push({
        owner: 'gentle_spider',
        webRef: sc.gentleSpider.cornerWeb,
        x: sc.focusX,
        y: sc.focusY,
        age: 0,
        duration: 1.4,
        handledBySpider: true
      });
    }
  } else if (sc.type === 'camouflage_lesson' || sc.type === 'reading_room') {
    const cl = getStickClusterAnchor(sc.stickInsect);
    const side = cl.x > w * 0.5 ? -1 : 1;
    sc.focusX = cl.x;
    sc.focusY = cl.y;
    sc.mothTargetX = clampVal(cl.x + side * 24, 52, w - 52);
    sc.mothTargetY = clampVal(cl.y - 16, 52, h - 52);
  } else if (sc.type === 'crowned_horn') {
    const hp = typeof sc.stagBeetle.getHornWorldPos === 'function'
      ? sc.stagBeetle.getHornWorldPos()
      : { x: sc.stagBeetle.x, y: sc.stagBeetle.y - 24 };
    sc.focusX = hp.x;
    sc.focusY = hp.y;
    for (let i = 0; i < sc.fireflyCount; i += 1) {
      const slot = sc.fireflySlots[i];
      slot.angle += slot.speed * dt;
      slot.targetX = clampVal(hp.x + Math.cos(slot.angle) * (34 + i * 14), 44, w - 44);
      slot.targetY = clampVal(hp.y - 16 + Math.sin(slot.angle) * 18, 44, h - 44);
    }
  } else if (sc.type === 'dream_coil') {
    sc.focusX = sc.centipede.x;
    sc.focusY = sc.centipede.y;
    for (let i = 0; i < sc.fireflyCount; i += 1) {
      const slot = sc.fireflySlots[i];
      slot.angle += dt * 1.15;
      slot.targetX = clampVal(sc.centipede.x + Math.cos(slot.angle) * (44 + i * 7), 44, w - 44);
      slot.targetY = clampVal(sc.centipede.y + Math.sin(slot.angle) * (34 + i * 5), 44, h - 44);
    }
  } else if (sc.type === 'silk_hammock') {
    const loopA = sc.elapsed * 2.1;
    sc.mothTargetX = clampVal(sc.focusX + Math.sin(loopA) * 56, 60, w - 60);
    sc.mothTargetY = clampVal(sc.focusY + Math.sin(loopA * 2) * 24, 60, h - 60);
  } else if (sc.type === 'sync_duet') {
    sc.focusX = sc.mantis.x;
    sc.focusY = sc.mantis.y;
    for (let i = 0; i < sc.fireflyCount; i += 1) {
      const slot = sc.fireflySlots[i];
      slot.angle += dt * 1.55;
      slot.targetX = clampVal(sc.mantis.x + Math.cos(slot.angle) * (54 + i * 10), 46, w - 46);
      slot.targetY = clampVal(sc.mantis.y + Math.sin(slot.angle) * (40 + i * 8), 46, h - 46);
    }
  } else if (sc.type === 'quiet_echo_guest') {
    const cl = getStickClusterAnchor(sc.stickInsect);
    sc.focusX = cl.x;
    sc.focusY = cl.y;
  } else if (sc.type === 'evening_caravan') {
    sc.focusX = sc.stagBeetle.x;
    sc.focusY = sc.stagBeetle.y - 20;
    sc.centipedeTargetX = clampVal(sc.stagBeetle.x - sc.beetleDir * 92, 64, w - 64);
    sc.centipedeTargetY = clampVal(sc.stagBeetle.y - 6, 64, h - 38);
    for (let i = 0; i < sc.fireflyCount; i += 1) {
      const slot = sc.fireflySlots[i];
      slot.angle += dt * 1.7;
      const offsetX = -sc.beetleDir * (i * 36) + Math.cos(slot.angle) * 14;
      const offsetY = -44 - (i % 2) * 14 + Math.sin(slot.angle * 1.3) * 10;
      slot.targetX = clampVal(sc.stagBeetle.x + offsetX, 46, w - 46);
      slot.targetY = clampVal(sc.stagBeetle.y + offsetY, 46, h - 54);
    }
  } else if (sc.type === 'guide_at_horns') {
    const hp = typeof sc.stagBeetle.getHornWorldPos === 'function'
      ? sc.stagBeetle.getHornWorldPos()
      : { x: sc.stagBeetle.x, y: sc.stagBeetle.y - 24 };
    sc.focusX = hp.x;
    sc.focusY = hp.y;
    const slot = sc.fireflySlots[0];
    slot.angle += dt * 1.5;
    slot.targetX = clampVal(hp.x + Math.cos(slot.angle) * 28, 46, w - 46);
    slot.targetY = clampVal(hp.y - 20 + Math.sin(slot.angle * 1.4) * 10, 46, h - 46);
  } else if (sc.type === 'pollen_whisper') {
    const arc = sc.elapsed * 2.3;
    sc.mothTargetX = clampVal(sc.focusX + 46 + Math.cos(arc) * 44, 58, w - 58);
    sc.mothTargetY = clampVal(sc.focusY + Math.sin(arc * 1.6) * 32, 58, h - 58);
    if (!sc.pulseEmitted && prog > 0.3 && isGentleNearCornerWeb(sc.gentleSpider, 90)) {
      sc.pulseEmitted = true;
      webPulses.push({
        owner: 'gentle_spider',
        webRef: sc.gentleSpider.cornerWeb,
        x: sc.focusX,
        y: sc.focusY,
        age: 0,
        duration: 1.35,
        handledBySpider: true
      });
    }
  } else if (sc.type === 'sentry_in_shadow') {
    const cl = getStickClusterAnchor(sc.stickInsect);
    sc.focusX = cl.x;
    sc.focusY = cl.y;
    for (let i = 0; i < sc.fireflyCount; i += 1) {
      const slot = sc.fireflySlots[i];
      slot.angle += dt * (1.1 + i * 0.25);
      slot.targetX = clampVal(cl.x + Math.cos(slot.angle) * (46 + i * 10), 46, w - 46);
      slot.targetY = clampVal(cl.y - 12 + Math.sin(slot.angle) * 28, 46, h - 46);
    }
  } else if (sc.type === 'two_shores') {
    // Диагональный пролёт Моли между верхним углом Домовика и нижней полосой Ліквідатора
    const diagT = 0.5 - 0.5 * Math.cos(prog * Math.PI * 2);
    const gx = clampVal(sc.gentleSpider.x + 64, 70, w - 70);
    const gy = clampVal(sc.gentleSpider.y + 44, 70, h - 70);
    const bx = clampVal(sc.stagBeetle.x, 70, w - 70);
    const by = clampVal(sc.stagBeetle.y - 54, 70, h - 70);
    sc.mothTargetX = clampVal(gx + (bx - gx) * diagT + Math.sin(sc.elapsed * 2.4) * 24, 58, w - 58);
    sc.mothTargetY = clampVal(gy + (by - gy) * diagT, 58, h - 58);
    sc.focusX = sc.mothTargetX;
    sc.focusY = sc.mothTargetY;
  } else if (sc.type === 'spiral_for_two') {
    const cl = getStickClusterAnchor(sc.stickInsect);
    sc.focusX = cl.x;
    sc.focusY = cl.y;
  } else if (sc.type === 'beacon_light_duel') {
    const hp = typeof sc.stagBeetle.getHornWorldPos === 'function'
      ? sc.stagBeetle.getHornWorldPos()
      : { x: sc.stagBeetle.x, y: sc.stagBeetle.y - 24 };
    const mx = sc.mantis.x;
    const my = sc.mantis.y - 16;
    if (prog > 0.72 && !sc.duelResolved) {
      sc.duelResolved = true;
      const winHue = sc.duelWinner === 'beetle' ? (sc.stagBeetle.beaconGlowHue ?? 46) : 148;
      sc.accentHue = winHue;
      for (let i = 0; i < sc.fireflyCount; i += 1) {
        const f = sc.fireflySlots[i].firefly;
        if (f && typeof f.receiveClickWave === 'function') {
          f.receiveClickWave((winHue + i * 16) % 360, i * 0.1, 3.4);
        }
      }
      if (sc.duelWinner === 'beetle' && typeof sc.stagBeetle.applyHornColorOverride === 'function') {
        sc.stagBeetle.applyHornColorOverride(winHue, 14, { source: 'resonance', sat: 82, lit: 56 });
      }
    }
    const tugT = sc.duelResolved
      ? (sc.duelWinner === 'beetle' ? 0.12 : 0.88)
      : (0.5 + 0.44 * Math.sin(sc.elapsed * 2.7));
    for (let i = 0; i < sc.fireflyCount; i += 1) {
      const slot = sc.fireflySlots[i];
      slot.angle += dt * 2.6;
      const baseX = hp.x + (mx - hp.x) * tugT;
      const baseY = hp.y + (my - hp.y) * tugT;
      slot.targetX = clampVal(baseX + Math.cos(slot.angle + i * 2.1) * 24, 46, w - 46);
      slot.targetY = clampVal(baseY + Math.sin(slot.angle + i * 2.1) * 18, 46, h - 46);
    }
    sc.focusX = hp.x + (mx - hp.x) * tugT;
    sc.focusY = hp.y + (my - hp.y) * tugT;
  } else if (sc.type === 'web_labyrinth_train') {
    sc.mothTargetX = clampVal(sc.echoMoth.x - Math.cos(sc.echoMoth.angle) * 42, 54, w - 54);
    sc.mothTargetY = clampVal(sc.echoMoth.y - Math.sin(sc.echoMoth.angle) * 42, 54, h - 54);
    sc.acidPassX = clampVal(sc.moth.x - Math.cos(sc.moth.angle) * 58, 70, w - 70);
    sc.acidPassY = clampVal(sc.moth.y - Math.sin(sc.moth.angle) * 58, 70, h - 70);
    sc.focusX = sc.echoMoth.x;
    sc.focusY = sc.echoMoth.y;
    if (!sc.pulseEmitted && prog > 0.25 && isGentleNearCornerWeb(sc.gentleSpider, 95)) {
      sc.pulseEmitted = true;
      webPulses.push({
        owner: 'gentle_spider',
        webRef: sc.gentleSpider.cornerWeb,
        x: sc.focusX,
        y: sc.focusY,
        age: 0,
        duration: 1.5,
        handledBySpider: true
      });
    }
  } else if (sc.type === 'vortex_relay') {
    // 3-этапная эстафета: жук -> моль -> шлейф Провідника -> блик Кристала
    if (prog < 0.38) {
      sc.mothTargetX = clampVal(sc.stagBeetle.x + sc.beetleDir * 52, 56, w - 56);
      sc.mothTargetY = clampVal(sc.stagBeetle.y - 46, 56, h - 56);
      sc.focusX = sc.stagBeetle.x;
      sc.focusY = sc.stagBeetle.y - 34;
    } else if (prog < 0.72) {
      sc.mothTargetX = clampVal(sc.centipede.x, 56, w - 56);
      sc.mothTargetY = clampVal(sc.centipede.y - 24, 56, h - 56);
      sc.focusX = sc.centipede.x;
      sc.focusY = sc.centipede.y;
      if (sc.relayStage < 1) {
        sc.relayStage = 1;
        if (typeof sc.centipede.postCoilBoostTimer === 'number') {
          sc.centipede.postCoilBoostTimer = Math.max(sc.centipede.postCoilBoostTimer, 2.2);
        }
      }
    } else {
      sc.mothTargetX = clampVal(sc.stickInsect.x + 34, 56, w - 56);
      sc.mothTargetY = clampVal(sc.stickInsect.y - 34, 56, h - 56);
      sc.focusX = sc.stickInsect.x;
      sc.focusY = sc.stickInsect.y;
      if (sc.relayStage < 2) {
        sc.relayStage = 2;
        if (typeof sc.stickInsect.applyResonanceTone === 'function') {
          sc.stickInsect.applyResonanceTone(sc.accentHue, 74, 64, 9.0, { mode: 'vortex_relay', maxGlow: 0.46 });
        }
      }
    }
  } else if (sc.type === 'constellation_commotion') {
    if (prog > 0.35 && !sc.ringSplit) {
      sc.ringSplit = true;
      sc.ringDir = -sc.ringDir;
      const snatchedHue = sc.fireflySlots[0].firefly.hue ?? 195;
      sc.centipede.carriedHue = snatchedHue;
      sc.centipede.carriedCharge = Math.max(sc.centipede.carriedCharge || 0, 0.75);
    }
    const splitOffset = sc.ringSplit ? 74 : 0;
    for (let i = 0; i < sc.fireflyCount; i += 1) {
      const slot = sc.fireflySlots[i];
      slot.angle += dt * 1.9 * sc.ringDir;
      const groupShift = i < 2 ? -splitOffset : splitOffset;
      const r = sc.ringSplit ? 34 : 58;
      slot.targetX = clampVal(sc.focusX + groupShift + Math.cos(slot.angle) * r, 46, w - 46);
      slot.targetY = clampVal(sc.focusY + Math.sin(slot.angle) * (r * 0.75), 46, h - 46);
    }
  } else if (sc.type === 'dark_conductor_ricochet') {
    sc.focusX = sc.echoMoth.x;
    sc.focusY = sc.echoMoth.y;
  } else if (sc.type === 'wake_rebellion') {
    for (let i = 0; i < sc.fireflyCount; i += 1) {
      const slot = sc.fireflySlots[i];
      slot.angle += dt * 2.2;
      slot.targetX = clampVal(slot.firefly.x + Math.cos(slot.angle) * 28, 46, w - 46);
      slot.targetY = clampVal(slot.firefly.y + Math.sin(slot.angle) * 22, 46, h - 46);
    }
  } else if (sc.category === 'formation') {
    const breathe = 0.88 + 0.16 * Math.sin(sc.elapsed * 2.2);
    sc.formationAngle += dt * (0.72 + (sc.type === 'pendulum_wedge' ? 0.35 : 0)) * sc.formationDir;
    sc.formationLineAlpha = Math.sin(prog * Math.PI) * 0.22;

    if (sc.type === 'firefly_geo_storm') {
      for (let i = 0; i < sc.formationCount; i += 1) {
        computeFormationPoint(sc.formationShape, i, sc.formationCount, sc.focusX, sc.focusY, sc.formationRx * breathe, sc.formationRy * breathe, sc.formationAngle, sc.elapsed, sc.formationSlots[i]);
      }
    } else if (sc.type === 'moth_star_ram') {
      for (let i = 0; i < sc.formationCount; i += 1) {
        computeFormationPoint(sc.formationShape, i, sc.formationCount, sc.focusX, sc.focusY, sc.formationRx * breathe, sc.formationRy * breathe, sc.formationAngle, sc.elapsed, sc.formationSlots[i]);
      }
    } else if (sc.type === 'centipede_cube_cage') {
      for (let i = 0; i < sc.formationCount; i += 1) {
        computeFormationPoint(sc.formationShape, i, sc.formationCount, sc.focusX, sc.focusY, sc.formationRx * breathe, sc.formationRy * breathe, sc.formationAngle * 0.65, sc.elapsed, sc.formationSlots[i]);
      }
    } else if (sc.type === 'pendulum_wedge') {
      if (prog > 0.48 && !sc.formationPhaseFlag) {
        sc.formationPhaseFlag = true;
        sc.formationDir = -sc.formationDir;
      }
      const dive = Math.abs(prog - 0.5) < 0.14 ? 0.32 : 1.0;
      for (let i = 0; i < sc.formationCount; i += 1) {
        const sl = sc.formationSlots[i];
        const ang = sl.subGroup === 0 ? sc.formationAngle : -sc.formationAngle;
        computeFormationPoint(sc.formationShape, i, sc.formationCount, sc.focusX, sc.focusY, sc.formationRx * dive * breathe, sc.formationRy * dive * breathe, ang, sc.elapsed, sl);
      }
    } else if (sc.type === 'constellation_fracture') {
      // круг -> звезда -> распад на два мини-ромба (строго Вогники)
      if (prog < 0.34) {
        sc.formationShape = 'circle';
      } else if (prog < 0.66) {
        sc.formationShape = 'star';
      } else {
        sc.formationShape = 'diamond';
      }
      const isSplit = prog >= 0.66;
      const gAx = isSplit ? clampVal(sc.focusX - 115, 96, w - 96) : sc.focusX;
      const gAy = isSplit ? clampVal(sc.focusY - 18, 88, h - 96) : sc.focusY;
      const gBx = isSplit ? clampVal(sc.focusX + 115, 96, w - 96) : sc.focusX;
      const gBy = isSplit ? clampVal(sc.focusY + 18, 88, h - 96) : sc.focusY;
      const scale = isSplit ? 0.56 : breathe;
      for (let i = 0; i < sc.formationCount; i += 1) {
        const sl = sc.formationSlots[i];
        const cx = sl.subGroup === 0 ? gAx : gBx;
        const cy = sl.subGroup === 0 ? gAy : gBy;
        computeFormationPoint(sc.formationShape, i, sc.formationCount, cx, cy, sc.formationRx * scale, sc.formationRy * scale, sc.formationAngle, sc.elapsed, sl);
      }
    }
  }

  if (sc.elapsed >= sc.duration) {
    if (sc.formationCount > 0) {
      beginSceneDisperse(0.85, true);
    } else {
      resetCozyScene(true, true);
    }
  }
}

function drawCozySceneAccent() {
  const sc = activeSceneSlot;
  if (sc.phase === 'idle') return;

  if (sc.accentAlpha > 0.005) {
    const sprite = getConstellationGlowSprite(sc.accentHue);
    if (sprite) {
      const r = sc.accentRadius || 64;
      ctx.save();
      ctx.globalAlpha = clampVal(sc.accentAlpha, 0, 0.16);
      ctx.drawImage(sprite, sc.focusX - r, sc.focusY - r, r * 2, r * 2);
      ctx.restore();
    }
  }

  // Лёгкий контур стайной 2D-фигуры (1 батч beginPath/stroke, без градиентов)
  if (sc.formationCount >= 3 && sc.formationLineAlpha > 0.01) {
    ctx.save();
    ctx.strokeStyle = `hsla(${Math.round(sc.accentHue || 180)}, 90%, 78%, ${sc.formationLineAlpha.toFixed(3)})`;
    ctx.lineWidth = 0.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    let started = false;
    let firstX = 0;
    let firstY = 0;
    for (let i = 0; i < sc.formationCount; i += 1) {
      const ref = sc.formationSlots[i].ref;
      if (!ref) continue;
      if (!started) {
        firstX = ref.x;
        firstY = ref.y;
        ctx.moveTo(firstX, firstY);
        started = true;
      } else {
        ctx.lineTo(ref.x, ref.y);
      }
    }
    if (started) {
      ctx.lineTo(firstX, firstY);
      ctx.stroke();
    }
    ctx.restore();
  }
}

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

function isCreatureLeaving(creature) {
  return Boolean(creature && creature.isExiting && !creature.exitComplete);
}

function areOnlyMothsActive() {
  return Boolean(
    chkMoth.checked &&
    !chkGentleSpider.checked &&
    !chkAcidSpider.checked &&
    !chkFirefly.checked &&
    !chkStickInsect.checked &&
    !chkCentipede.checked &&
    !chkStagBeetle.checked &&
    (!chkMantis || !chkMantis.checked) &&
    (!chkDragonfly || !chkDragonfly.checked) &&
    !isGentleSpiderLeaving() &&
    !isAcidSpiderLeaving()
  );
}

function areOnlyFirefliesActive() {
  return Boolean(
    chkFirefly.checked &&
    desiredFireflyCount >= 3 &&
    !chkGentleSpider.checked &&
    !chkAcidSpider.checked &&
    !chkMoth.checked &&
    !chkStickInsect.checked &&
    !chkCentipede.checked &&
    !chkStagBeetle.checked &&
    (!chkMantis || !chkMantis.checked) &&
    (!chkDragonfly || !chkDragonfly.checked) &&
    !isGentleSpiderLeaving() &&
    !isAcidSpiderLeaving()
  );
}

function areOnlySpidersActive() {
  const anySmallLeaving = activeCreatures.some(
    (c) => c && (c.id === 'moth' || c.id === 'firefly' || c.id === 'stick_insect' || c.id === 'light_centipede' || c.id === 'stag_beetle' || c.id === 'mantis' || c.id === 'dragonfly') && isCreatureLeaving(c)
  );
  return Boolean(
    chkGentleSpider.checked &&
    chkAcidSpider.checked &&
    (!chkMantis || !chkMantis.checked) &&
    (!chkDragonfly || !chkDragonfly.checked) &&
    !chkMoth.checked &&
    !chkFirefly.checked &&
    !chkStickInsect.checked &&
    !chkCentipede.checked &&
    !chkStagBeetle.checked &&
    !anySmallLeaving &&
    !gentleSpider.exitComplete &&
    !acidSpider.exitComplete &&
    !gentleSpider.isEnteringFromEdge &&
    !acidSpider.isEnteringFromEdge &&
    !gentleSpider.predatorMode &&
    !acidSpider.isClicked
  );
}

// --- Логика совместных событий пауков ---

function resetSpiderEventToIdle(applyCooldown = false) {
  const finishedType = spiderEvent.type;
  spiderEvent.type = null;
  spiderEvent.phase = 'idle';
  spiderEvent.elapsed = 0;
  spiderEvent.timer = 0;
  spiderEvent.activeGesture = null;
  spiderEvent.gestureProgress = 0;
  spiderEvent.dialogueQueue = [];
  spiderEvent.dialoguePauseTimer = 0;
  spiderEvent.threadProgress = 0;
  spiderEvent.threadAlpha = 0;
  spiderEvent.threadDangles = [];
  spiderEvent.gentleThreadTarget = null;
  spiderEvent.acidThreadTarget = null;
  spiderEvent.threadMoveTimer = 0;
  spiderEvent.threadChatTimer = 0;
  spiderEvent.syncBlend = 0;
  spiderEvent.syncPhase = 0;
  spiderEvent.checkTimer = SPIDER_EVENT_CONFIG.checkIntervalSec;

  if (applyCooldown) {
    if (finishedType === 'dialogue') {
      spiderEvent.dialogueCooldown = randBetween(
        SPIDER_EVENT_CONFIG.dialogueCooldownMin,
        SPIDER_EVENT_CONFIG.dialogueCooldownMax
      );
    } else if (finishedType === 'shared_thread') {
      spiderEvent.threadCooldown = randBetween(
        SPIDER_EVENT_CONFIG.threadCooldownMin,
        SPIDER_EVENT_CONFIG.threadCooldownMax
      );
    } else if (finishedType === 'dance') {
      spiderEvent.danceCooldown = randBetween(
        SPIDER_EVENT_CONFIG.danceCooldownMin,
        SPIDER_EVENT_CONFIG.danceCooldownMax
      );
    }
  }
}

function cancelSpiderEvent(immediate = false) {
  if (spiderEvent.phase === 'idle') return;
  if (immediate) {
    spiderEvent.hearts.length = 0;
  }
  resetSpiderEventToIdle(false);
}

function startSpiderDialogue() {
  const turns = 3 + Math.floor(Math.random() * 2); // 3-4 пары жестов
  const queue = [];
  let firstSpeaker = Math.random() < 0.5 ? 'gentle' : 'acid';

  for (let i = 0; i < turns; i += 1) {
    const gesture = DIALOGUE_GESTURES[Math.floor(Math.random() * DIALOGUE_GESTURES.length)];
    const secondSpeaker = firstSpeaker === 'gentle' ? 'acid' : 'gentle';
    queue.push({ speaker: firstSpeaker, gesture, duration: randBetween(1.0, 1.35) });
    queue.push({ speaker: secondSpeaker, gesture, duration: randBetween(1.0, 1.35) });
    if (Math.random() < 0.45) {
      firstSpeaker = secondSpeaker;
    }
  }

  spiderEvent.type = 'dialogue';
  spiderEvent.phase = 'talking';
  spiderEvent.elapsed = 0;
  spiderEvent.dialogueQueue = queue;
  spiderEvent.dialoguePauseTimer = 0.25;
  spiderEvent.activeGesture = null;
  spiderEvent.gestureProgress = 0;
}

function getSharedThreadPoint(t) {
  const isWeaving = spiderEvent.phase === 'weaving';
  const x1 = isWeaving ? gentleSpider.x : spiderEvent.gentleAnchor.x;
  const y1 = isWeaving ? gentleSpider.y : spiderEvent.gentleAnchor.y;
  const x2 = isWeaving ? acidSpider.x : spiderEvent.acidAnchor.x;
  const y2 = isWeaving ? acidSpider.y : spiderEvent.acidAnchor.y;

  const inv = 1 - t;
  const baseSag = 16 + Math.sin(spiderEvent.elapsed * 1.4) * 2.5;
  const weightSag = spiderEvent.phase === 'hold' ? 7.5 : 2.5;
  const midX = (x1 + x2) * 0.5 + Math.sin(spiderEvent.elapsed * 0.9) * 2.0;
  const midY = (y1 + y2) * 0.5 + baseSag + weightSag;

  const px = inv * inv * x1 + 2 * inv * t * midX + t * t * x2;
  const py = inv * inv * y1 + 2 * inv * t * midY + t * t * y2;
  return { x: px, y: py };
}

function startSpiderSharedThread() {
  const padX = Math.min(180, viewportWidth * 0.24);
  const padY = Math.min(140, viewportHeight * 0.24);
  const cx = randBetween(padX, Math.max(padX + 20, viewportWidth - padX));
  const cy = randBetween(padY, Math.max(padY + 20, viewportHeight - padY));

  const dangleCount = 5 + Math.floor(Math.random() * 4);
  const dangles = [];
  for (let i = 0; i < dangleCount; i += 1) {
    dangles.push({
      t: clampVal(0.14 + (i / Math.max(1, dangleCount - 1)) * 0.72 + randBetween(-0.04, 0.04), 0.1, 0.9),
      len: randBetween(14, 34),
      phase: randBetween(0, Math.PI * 2),
      freq: randBetween(1.1, 2.2),
      amp: randBetween(2.2, 5.2),
      alpha: randBetween(0.2, 0.36)
    });
  }

  spiderEvent.type = 'shared_thread';
  spiderEvent.phase = 'approach';
  spiderEvent.elapsed = 0;
  spiderEvent.timer = 9.0;
  spiderEvent.centerX = cx;
  spiderEvent.centerY = cy;
  spiderEvent.gentlePos = { x: cx - 32, y: cy };
  spiderEvent.acidPos = { x: cx + 32, y: cy };
  spiderEvent.gentleAnchor = {
    x: clampVal(cx - randBetween(125, 175), 60, viewportWidth - 60),
    y: clampVal(cy - randBetween(35, 75), 60, viewportHeight - 60)
  };
  spiderEvent.acidAnchor = {
    x: clampVal(cx + randBetween(125, 175), 60, viewportWidth - 60),
    y: clampVal(cy + randBetween(35, 75), 60, viewportHeight - 60)
  };
  spiderEvent.threadProgress = 0;
  spiderEvent.threadAlpha = 0;
  spiderEvent.threadDangles = dangles;
  spiderEvent.gentleThreadT = 0.12;
  spiderEvent.acidThreadT = 0.88;
  spiderEvent.gentleThreadTarget = null;
  spiderEvent.acidThreadTarget = null;
  spiderEvent.threadMoveTimer = 0.8;
  spiderEvent.threadChatTimer = 1.6;
}

function startSpiderDance() {
  const padX = Math.min(170, viewportWidth * 0.22);
  const padY = Math.min(140, viewportHeight * 0.22);
  const cx = randBetween(padX, Math.max(padX + 20, viewportWidth - padX));
  const cy = randBetween(padY, Math.max(padY + 20, viewportHeight - padY));

  spiderEvent.type = 'dance';
  spiderEvent.phase = 'approach';
  spiderEvent.elapsed = 0;
  spiderEvent.timer = 10.0;
  spiderEvent.centerX = cx;
  spiderEvent.centerY = cy;
  spiderEvent.gentlePos = { x: cx - 44, y: cy };
  spiderEvent.acidPos = { x: cx + 44, y: cy };
  spiderEvent.syncBlend = 0;
  spiderEvent.syncPhase = 0;
  spiderEvent.heartSpawnTimer = 0.25;
}

function spawnDanceHeart() {
  if (spiderEvent.hearts.length >= 16) return;
  const mx = (gentleSpider.x + acidSpider.x) * 0.5;
  const my = (gentleSpider.y + acidSpider.y) * 0.5;
  spiderEvent.hearts.push({
    x: mx + randBetween(-46, 46),
    y: my + randBetween(-28, 16),
    vx: randBetween(-10, 10),
    vy: -randBetween(16, 28),
    swayPhase: randBetween(0, Math.PI * 2),
    swaySpeed: randBetween(2.2, 3.8),
    size: randBetween(4.2, 6.8),
    life: 1.0,
    decay: randBetween(0.32, 0.48),
    hue: randBetween(332, 352)
  });
}

function updateDanceHearts(dt) {
  for (let i = spiderEvent.hearts.length - 1; i >= 0; i -= 1) {
    const h = spiderEvent.hearts[i];
    h.swayPhase += dt * h.swaySpeed;
    h.x += (h.vx + Math.sin(h.swayPhase) * 12) * dt;
    h.y += h.vy * dt;
    h.life -= h.decay * dt;
    if (h.life <= 0) {
      spiderEvent.hearts.splice(i, 1);
    }
  }
}

function updateSpiderEvent(dt) {
  updateDanceHearts(dt);

  if (spiderEvent.dialogueCooldown > 0) {
    spiderEvent.dialogueCooldown = Math.max(0, spiderEvent.dialogueCooldown - dt);
  }
  if (spiderEvent.threadCooldown > 0) {
    spiderEvent.threadCooldown = Math.max(0, spiderEvent.threadCooldown - dt);
  }
  if (spiderEvent.danceCooldown > 0) {
    spiderEvent.danceCooldown = Math.max(0, spiderEvent.danceCooldown - dt);
  }

  const onlySpiders = areOnlySpidersActive();

  if (spiderEvent.phase === 'idle') {
    if (!onlySpiders || activeSceneSlot.phase !== 'idle' || isAnyGlobalEventBusy()) {
      spiderEvent.checkTimer = SPIDER_EVENT_CONFIG.checkIntervalSec;
      return;
    }
    spiderEvent.checkTimer -= dt;
    if (spiderEvent.checkTimer <= 0) {
      spiderEvent.checkTimer = SPIDER_EVENT_CONFIG.checkIntervalSec;

      if (
        acidSpider.archetype === 'explorer' &&
        spiderEvent.danceCooldown <= 0 &&
        Math.random() < SPIDER_EVENT_CONFIG.danceChance
      ) {
        startSpiderDance();
        return;
      }

      if (
        spiderEvent.threadCooldown <= 0 &&
        Math.random() < SPIDER_EVENT_CONFIG.threadChance
      ) {
        startSpiderSharedThread();
        return;
      }

      if (
        spiderEvent.dialogueCooldown <= 0 &&
        Math.random() < SPIDER_EVENT_CONFIG.dialogueChance
      ) {
        startSpiderDialogue();
      }
    }
    return;
  }

  if (!onlySpiders) {
    cancelSpiderEvent(false);
    return;
  }

  if (
    spiderEvent.type !== 'dance' &&
    (gentleSpider.state === 'scared' ||
      acidSpider.state === 'approach_cursor' ||
      acidSpider.state === 'grab_stance')
  ) {
    cancelSpiderEvent(false);
    return;
  }

  spiderEvent.elapsed += dt;

  if (spiderEvent.type === 'dialogue') {
    if (spiderEvent.dialoguePauseTimer > 0) {
      spiderEvent.dialoguePauseTimer -= dt;
      spiderEvent.activeGesture = null;
      spiderEvent.gestureProgress = 0;
      if (spiderEvent.dialoguePauseTimer <= 0) {
        const nextStep = spiderEvent.dialogueQueue.shift();
        if (!nextStep) {
          resetSpiderEventToIdle(true);
          return;
        }
        spiderEvent.speaker = nextStep.speaker;
        spiderEvent.activeGesture = nextStep.gesture;
        spiderEvent.gestureDuration = nextStep.duration;
        spiderEvent.gestureProgress = 0;
      }
      return;
    }

    spiderEvent.gestureProgress += dt / Math.max(0.2, spiderEvent.gestureDuration);
    if (spiderEvent.gestureProgress >= 1) {
      spiderEvent.activeGesture = null;
      spiderEvent.gestureProgress = 0;
      spiderEvent.dialoguePauseTimer = randBetween(0.32, 0.58);
    }
    return;
  }

  if (spiderEvent.type === 'shared_thread') {
    spiderEvent.timer -= dt;
    if (spiderEvent.phase === 'approach') {
      const dg = Math.hypot(gentleSpider.x - spiderEvent.gentlePos.x, gentleSpider.y - spiderEvent.gentlePos.y);
      const da = Math.hypot(acidSpider.x - spiderEvent.acidPos.x, acidSpider.y - spiderEvent.acidPos.y);
      if ((dg <= 24 && da <= 24) || spiderEvent.timer <= 0) {
        spiderEvent.phase = 'greet';
        spiderEvent.timer = 1.6;
      }
      return;
    }
    if (spiderEvent.phase === 'greet') {
      if (spiderEvent.timer <= 0) {
        spiderEvent.phase = 'weaving';
        spiderEvent.timer = 4.4;
      }
      return;
    }
    if (spiderEvent.phase === 'weaving') {
      spiderEvent.threadProgress = Math.min(1, spiderEvent.threadProgress + dt * 0.38);
      spiderEvent.threadAlpha = Math.min(0.42, spiderEvent.threadAlpha + dt * 0.24);
      const dg = Math.hypot(gentleSpider.x - spiderEvent.gentleAnchor.x, gentleSpider.y - spiderEvent.gentleAnchor.y);
      const da = Math.hypot(acidSpider.x - spiderEvent.acidAnchor.x, acidSpider.y - spiderEvent.acidAnchor.y);
      if ((dg <= 22 && da <= 22 && spiderEvent.threadProgress >= 1) || spiderEvent.timer <= 0) {
        spiderEvent.threadProgress = 1;
        spiderEvent.phase = 'hold';
        spiderEvent.timer = randBetween(20, 26);
        spiderEvent.gentleThreadT = 0.14;
        spiderEvent.acidThreadT = 0.86;
        spiderEvent.gentleThreadTarget = getSharedThreadPoint(spiderEvent.gentleThreadT);
        spiderEvent.acidThreadTarget = getSharedThreadPoint(spiderEvent.acidThreadT);
        spiderEvent.threadMoveTimer = randBetween(1.8, 3.2);
        spiderEvent.threadChatTimer = randBetween(1.2, 2.4);
      }
      return;
    }
    if (spiderEvent.phase === 'hold') {
      spiderEvent.threadMoveTimer -= dt;
      if (spiderEvent.threadMoveTimer <= 0) {
        spiderEvent.gentleThreadT = randBetween(0.08, 0.36);
        spiderEvent.acidThreadT = randBetween(0.64, 0.92);
        spiderEvent.threadMoveTimer = randBetween(2.8, 4.8);
      }
      spiderEvent.gentleThreadTarget = getSharedThreadPoint(spiderEvent.gentleThreadT);
      spiderEvent.acidThreadTarget = getSharedThreadPoint(spiderEvent.acidThreadT);

      if (spiderEvent.activeGesture) {
        spiderEvent.gestureProgress += dt / 1.1;
        if (spiderEvent.gestureProgress >= 1) {
          spiderEvent.activeGesture = null;
          spiderEvent.gestureProgress = 0;
          spiderEvent.threadChatTimer = randBetween(1.4, 2.8);
        }
      } else {
        spiderEvent.threadChatTimer -= dt;
        if (spiderEvent.threadChatTimer <= 0) {
          spiderEvent.speaker = spiderEvent.speaker === 'gentle' ? 'acid' : 'gentle';
          spiderEvent.activeGesture = DIALOGUE_GESTURES[Math.floor(Math.random() * DIALOGUE_GESTURES.length)];
          spiderEvent.gestureProgress = 0;
        }
      }

      if (spiderEvent.timer <= 2.4) {
        spiderEvent.threadAlpha = Math.max(0, spiderEvent.threadAlpha - dt * 0.2);
      }
      if (spiderEvent.timer <= 0) {
        resetSpiderEventToIdle(true);
      }
    }
    return;
  }

  if (spiderEvent.type === 'dance') {
    spiderEvent.timer -= dt;
    if (spiderEvent.phase === 'approach') {
      const dg = Math.hypot(gentleSpider.x - spiderEvent.gentlePos.x, gentleSpider.y - spiderEvent.gentlePos.y);
      const da = Math.hypot(acidSpider.x - spiderEvent.acidPos.x, acidSpider.y - spiderEvent.acidPos.y);
      if ((dg <= 20 && da <= 20) || spiderEvent.timer <= 0) {
        spiderEvent.phase = 'inspect';
        spiderEvent.timer = 2.1;
      }
      return;
    }
    if (spiderEvent.phase === 'inspect') {
      if (spiderEvent.timer <= 0) {
        spiderEvent.phase = 'async_dance';
        spiderEvent.timer = 3.4;
      }
      return;
    }
    if (spiderEvent.phase === 'async_dance') {
      if (spiderEvent.timer <= 0) {
        spiderEvent.phase = 'sync_dance';
        spiderEvent.timer = 5.4;
        spiderEvent.syncBlend = 0;
        spiderEvent.syncPhase = spiderEvent.elapsed * 3.6;
        spiderEvent.heartSpawnTimer = 0.2;
      }
      return;
    }
    if (spiderEvent.phase === 'sync_dance') {
      spiderEvent.syncBlend = Math.min(1, spiderEvent.syncBlend + dt * 1.4);
      spiderEvent.syncPhase += dt * 3.8;
      spiderEvent.heartSpawnTimer -= dt;
      if (spiderEvent.heartSpawnTimer <= 0) {
        spawnDanceHeart();
        spiderEvent.heartSpawnTimer = randBetween(0.32, 0.58);
      }
      if (spiderEvent.timer <= 0) {
        resetSpiderEventToIdle(true);
      }
    }
  }
}

function drawMiniHeart(ctx, x, y, size, alpha, hue) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = clampVal(alpha, 0, 1);
  ctx.fillStyle = `hsla(${hue}, 88%, 82%, 0.92)`;
  ctx.strokeStyle = `hsla(${hue}, 75%, 94%, 0.65)`;
  ctx.lineWidth = 0.7;

  const s = size;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.35);
  ctx.bezierCurveTo(-s * 0.55, -s * 0.35, -s * 1.1, s * 0.3, 0, s * 1.05);
  ctx.bezierCurveTo(s * 1.1, s * 0.3, s * 0.55, -s * 0.35, 0, s * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawSpiderSharedThread() {
  if (
    spiderEvent.type !== 'shared_thread' ||
    (spiderEvent.phase !== 'weaving' && spiderEvent.phase !== 'hold') ||
    spiderEvent.threadAlpha <= 0.008
  ) {
    return;
  }

  const alpha = spiderEvent.threadAlpha;
  const steps = 16;

  ctx.save();
  ctx.lineCap = 'round';

  // Основная живая нить (приглушённый натуральный цвет паутины)
  ctx.strokeStyle = `rgba(235, 238, 246, ${alpha})`;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const pt = getSharedThreadPoint(t);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();

  // Свисающие ниточки с маятниковой физикой
  if (spiderEvent.threadProgress > 0.35 && Array.isArray(spiderEvent.threadDangles)) {
    const dangleGrow = clampVal((spiderEvent.threadProgress - 0.35) / 0.65, 0, 1);
    for (const d of spiderEvent.threadDangles) {
      const top = getSharedThreadPoint(d.t);
      const len = d.len * dangleGrow;
      const sway = Math.sin(spiderEvent.elapsed * d.freq + d.phase) * d.amp;
      const midX = top.x + sway * 0.45;
      const midY = top.y + len * 0.55;
      const endX = top.x + sway;
      const endY = top.y + len;

      ctx.strokeStyle = `rgba(235, 238, 246, ${alpha * (d.alpha / 0.42)})`;
      ctx.lineWidth = 0.72;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.quadraticCurveTo(midX, midY, endX, endY);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawSpiderDanceHearts() {
  if (spiderEvent.hearts.length > 0) {
    for (const h of spiderEvent.hearts) {
      const fadeIn = clampVal((1 - h.life) * 5, 0, 1);
      const fadeOut = clampVal(h.life * 2.2, 0, 1);
      drawMiniHeart(ctx, h.x, h.y, h.size, fadeIn * fadeOut * 0.9, h.hue);
    }
  }
}

// --- Логика пасхалки «Наблюдатель» ---

function createWatcherEyes() {
  const baseSlots = [
    { ox: -21, oy: -12, rx: 9.2, ry: 6.1, tilt: -0.15 },
    { ox: 18, oy: -14, rx: 8.5, ry: 5.7, tilt: 0.13 },
    { ox: -15, oy: 12, rx: 7.7, ry: 5.3, tilt: 0.09 },
    { ox: 21, oy: 10, rx: 8.6, ry: 5.6, tilt: -0.11 }
  ];

  const closeOrder = [0, 1, 2, 3].sort(() => Math.random() - 0.5);

  return baseSlots.map((slot, idx) => {
    const orderRank = closeOrder.indexOf(idx);
    return {
      baseOx: slot.ox + randBetween(-3.0, 3.0),
      baseOy: slot.oy + randBetween(-2.4, 2.4),
      rx: slot.rx * randBetween(0.94, 1.08),
      ry: slot.ry * randBetween(0.94, 1.08),
      tilt: slot.tilt + randBetween(-0.08, 0.08),
      driftPhase: randBetween(0, Math.PI * 2),
      driftSpeed: randBetween(0.55, 1.15),
      driftAmpX: randBetween(1.4, 2.7),
      driftAmpY: randBetween(1.1, 2.2),
      lookX: 0,
      lookY: 0,
      trackSpeed: randBetween(3.2, 6.4),
      gazeOffsetX: randBetween(-0.18, 0.18),
      gazeOffsetY: randBetween(-0.14, 0.14),
      blinkTimer: randBetween(1.8, 5.4),
      blinkDuration: randBetween(0.14, 0.24),
      blinkElapsed: 0,
      blinking: false,
      distractTimer: 0,
      distractCooldown: randBetween(4.5, 11.0),
      distractX: 0,
      distractY: 0,
      hueShift: randBetween(-6, 7),
      appearDelay: randBetween(0, 0.28),
      closeDelay: orderRank * randBetween(0.32, 0.58) + randBetween(0, 0.18),
      closeSpeed: randBetween(1.15, 1.85),
      closeAmount: 0
    };
  });
}

function createWatcherHoleMark(x, y) {
  const count = 24;
  const baseRx = randBetween(56, 66);
  const baseRy = randBetween(43, 52);
  const points = [];

  for (let i = 0; i < count; i += 1) {
    const a = (Math.PI * 2 * i) / count;
    const spike = i % 2 === 0 ? randBetween(0.96, 1.24) : randBetween(0.68, 0.94);
    const wave = 1 + Math.sin(a * 3 + 0.6) * 0.11 + Math.cos(a * 5 - 0.3) * 0.08;
    const radialWaveDelay = (0.5 + 0.5 * Math.sin(a * 2 + 1.1)) * 0.42;
    points.push({
      x: Math.cos(a) * baseRx * wave * spike,
      y: Math.sin(a) * baseRy * wave * spike,
      healDelay: radialWaveDelay + randBetween(0, 0.32),
      healSpeed: randBetween(0.72, 1.18),
      healAmount: 0
    });
  }

  const tears = [];
  for (let i = 0; i < count; i += 3) {
    if (Math.random() < 0.65) {
      const p = points[i];
      const ang = Math.atan2(p.y, p.x) + randBetween(-0.22, 0.22);
      const len = randBetween(6, 15);
      tears.push({
        x1: p.x * 0.96,
        y1: p.y * 0.96,
        x2: p.x + Math.cos(ang) * len,
        y2: p.y + Math.sin(ang) * len,
        width: randBetween(0.9, 1.5)
      });
    }
  }

  return {
    shape: 'watcher_hole',
    isWatcherHole: true,
    x,
    y,
    angle: randBetween(-0.22, 0.22),
    baseRx,
    baseRy,
    points,
    tears,
    isHealing: false,
    healElapsed: 0,
    openProgress: 0,
    eyeReveal: 0,
    eyes: watcherEvent.eyes
  };
}

function removeWatcherHoleMark() {
  for (let i = damageMarks.length - 1; i >= 0; i -= 1) {
    if (damageMarks[i] && damageMarks[i].isWatcherHole) {
      damageMarks.splice(i, 1);
    }
  }
  watcherEvent.holeMark = null;
}

function resetWatcherToIdle(withCooldown = false) {
  removeWatcherHoleMark();
  watcherEvent.phase = 'idle';
  watcherEvent.timer = 0;
  watcherEvent.watchRemaining = 0;
  watcherEvent.openProgress = 0;
  watcherEvent.eyeReveal = 0;
  watcherEvent.closeElapsed = 0;
  watcherEvent.healElapsed = 0;
  watcherEvent.scareReturnTimer = 0;
  watcherEvent.eyes = [];
  watcherEvent.orbitMoths = [];
  watcherEvent.checkTimer = WATCHER_CONFIG.checkIntervalSec;
  if (withCooldown) {
    watcherEvent.cooldownTimer = randBetween(WATCHER_CONFIG.cooldownMin, WATCHER_CONFIG.cooldownMax);
  }
}

function cancelWatcherEvent(immediate = false) {
  if (watcherEvent.phase === 'idle') return;
  if (immediate || watcherEvent.phase === 'pending' || watcherEvent.phase === 'gathering') {
    resetWatcherToIdle(false);
    return;
  }
  if (watcherEvent.phase !== 'closing') {
    watcherEvent.phase = 'closing';
    watcherEvent.closeElapsed = 0;
    watcherEvent.healElapsed = 0;
  }
}

function updateWatcherEyes(dt, allowTracking) {
  const hasValidCursor = cursorX > -5000 && cursorY > -5000;
  const hx = watcherEvent.x;
  const hy = watcherEvent.y;

  for (const eye of watcherEvent.eyes) {
    eye.driftPhase += dt * eye.driftSpeed;

    if (eye.blinking) {
      eye.blinkElapsed += dt;
      if (eye.blinkElapsed >= eye.blinkDuration) {
        eye.blinking = false;
        eye.blinkElapsed = 0;
        eye.blinkTimer = randBetween(2.2, 6.8);
      }
    } else {
      eye.blinkTimer -= dt;
      if (eye.blinkTimer <= 0) {
        eye.blinking = true;
        eye.blinkElapsed = 0;
        eye.blinkDuration = randBetween(0.13, 0.24);
      }
    }

    if (eye.distractTimer > 0) {
      eye.distractTimer = Math.max(0, eye.distractTimer - dt);
    } else {
      eye.distractCooldown -= dt;
      if (eye.distractCooldown <= 0) {
        eye.distractTimer = randBetween(0.9, 2.3);
        eye.distractCooldown = randBetween(5.5, 13.0);
        const randAng = randBetween(0, Math.PI * 2);
        const randMag = randBetween(0.25, 0.85);
        eye.distractX = Math.cos(randAng) * randMag;
        eye.distractY = Math.sin(randAng) * randMag;
      }
    }

    let targetX = eye.distractX;
    let targetY = eye.distractY;

    if (allowTracking && hasValidCursor && eye.distractTimer <= 0) {
      const ex = hx + eye.baseOx;
      const ey = hy + eye.baseOy;
      const dx = cursorX - ex;
      const dy = cursorY - ey;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        const mag = clampVal(dist / 220, 0.15, 1.0);
        targetX = clampVal((dx / dist) * mag + eye.gazeOffsetX, -1, 1);
        targetY = clampVal((dy / dist) * mag + eye.gazeOffsetY, -1, 1);
      }
    }

    const blend = Math.min(1, dt * eye.trackSpeed);
    eye.lookX += (targetX - eye.lookX) * blend;
    eye.lookY += (targetY - eye.lookY) * blend;
  }
}

const _watcherVisibleMoths = [];

function updateWatcherEvent(dt, activeMoths) {
  _watcherVisibleMoths.length = 0;
  if (Array.isArray(activeMoths)) {
    for (let i = 0; i < activeMoths.length; i += 1) {
      const m = activeMoths[i];
      if (m && !m.isHidden && !m.exitComplete && !m.isExiting) {
        _watcherVisibleMoths.push(m);
      }
    }
  }
  const onlyMoths = areOnlyMothsActive() && _watcherVisibleMoths.length > 0;

  if (watcherEvent.cooldownTimer > 0) {
    watcherEvent.cooldownTimer = Math.max(0, watcherEvent.cooldownTimer - dt);
  }

  if (watcherEvent.phase === 'idle') {
    if (!onlyMoths || watcherEvent.cooldownTimer > 0 || activeSceneSlot.phase !== 'idle' || isAnyGlobalEventBusy()) {
      watcherEvent.checkTimer = WATCHER_CONFIG.checkIntervalSec;
      return;
    }
    watcherEvent.checkTimer -= dt;
    if (watcherEvent.checkTimer <= 0) {
      watcherEvent.checkTimer = WATCHER_CONFIG.checkIntervalSec;
      if (Math.random() < WATCHER_CONFIG.triggerChance) {
        watcherEvent.phase = 'pending';
        watcherEvent.timer = randBetween(WATCHER_CONFIG.pendingMin, WATCHER_CONFIG.pendingMax);
      }
    }
    return;
  }

  if (!onlyMoths && watcherEvent.phase !== 'closing') {
    cancelWatcherEvent(false);
  }

  if (watcherEvent.phase === 'pending') {
    watcherEvent.timer -= dt;
    if (watcherEvent.timer <= 0) {
      const padX = Math.min(150, viewportWidth * 0.22);
      const padY = Math.min(120, viewportHeight * 0.22);
      watcherEvent.x = randBetween(padX, Math.max(padX + 20, viewportWidth - padX - 40));
      watcherEvent.y = randBetween(padY, Math.max(padY + 20, viewportHeight - padY - 40));
      watcherEvent.timer = WATCHER_CONFIG.gatherTimeout;
      watcherEvent.openProgress = 0;
      watcherEvent.eyeReveal = 0;
      watcherEvent.closeElapsed = 0;
      watcherEvent.healElapsed = 0;
      watcherEvent.phase = 'gathering';
    }
    return;
  }

  if (watcherEvent.phase === 'gathering') {
    watcherEvent.timer -= dt;
    let gatheredCount = 0;
    for (let i = 0; i < _watcherVisibleMoths.length; i += 1) {
      const m = _watcherVisibleMoths[i];
      if (m && Math.hypot(m.x - watcherEvent.x, m.y - watcherEvent.y) <= 68) {
        gatheredCount += 1;
      }
    }
    if (gatheredCount >= _watcherVisibleMoths.length || watcherEvent.timer <= 0) {
      watcherEvent.eyes = createWatcherEyes();
      watcherEvent.holeMark = createWatcherHoleMark(watcherEvent.x, watcherEvent.y);
      damageMarks.push(watcherEvent.holeMark);
      watcherEvent.openProgress = 0.04;
      watcherEvent.timer = WATCHER_CONFIG.chewDuration;
      watcherEvent.phase = 'chewing';
    }
    return;
  }

  if (watcherEvent.phase === 'chewing') {
    watcherEvent.timer -= dt;
    watcherEvent.openProgress = clampVal(
      1 - watcherEvent.timer / Math.max(0.1, WATCHER_CONFIG.chewDuration),
      0.04,
      1
    );
    if (watcherEvent.holeMark) {
      watcherEvent.holeMark.openProgress = watcherEvent.openProgress;
    }
    if (watcherEvent.timer <= 0) {
      watcherEvent.openProgress = 1;
      if (watcherEvent.holeMark) watcherEvent.holeMark.openProgress = 1;
      watcherEvent.orbitMoths = _watcherVisibleMoths
        .slice()
        .sort((a, b) => Math.hypot(a.x - watcherEvent.x, a.y - watcherEvent.y) - Math.hypot(b.x - watcherEvent.x, b.y - watcherEvent.y))
        .slice(0, 3);
      watcherEvent.timer = randBetween(WATCHER_CONFIG.pauseBeforeEyesMin, WATCHER_CONFIG.pauseBeforeEyesMax);
      watcherEvent.phase = 'pause_before_eyes';
    }
    return;
  }

  if (watcherEvent.phase === 'pause_before_eyes') {
    watcherEvent.timer -= dt;
    if (watcherEvent.timer <= 0) {
      watcherEvent.watchRemaining = randBetween(WATCHER_CONFIG.watchDurationMin, WATCHER_CONFIG.watchDurationMax);
      watcherEvent.phase = 'watching';
    }
    return;
  }

  const hasValidCursor = cursorX > -5000 && cursorY > -5000;
  const distToHole = hasValidCursor ? Math.hypot(cursorX - watcherEvent.x, cursorY - watcherEvent.y) : Infinity;

  if (watcherEvent.phase === 'watching') {
    watcherEvent.watchRemaining -= dt;
    watcherEvent.eyeReveal = Math.min(1, watcherEvent.eyeReveal + dt * 0.95);
    updateWatcherEyes(dt, true);

    if (watcherEvent.holeMark) {
      watcherEvent.holeMark.eyeReveal = watcherEvent.eyeReveal;
    }

    if (hasValidCursor && distToHole <= WATCHER_CONFIG.scareRadius) {
      watcherEvent.phase = 'scared';
      watcherEvent.scareReturnTimer = randBetween(WATCHER_CONFIG.scareReturnMin, WATCHER_CONFIG.scareReturnMax);
      watcherEvent.scarePulseId += 1;
      return;
    }

    if (watcherEvent.watchRemaining <= 0) {
      watcherEvent.phase = 'closing';
      watcherEvent.closeElapsed = 0;
      watcherEvent.healElapsed = 0;
    }
    return;
  }

  if (watcherEvent.phase === 'scared') {
    watcherEvent.watchRemaining -= dt * 0.65;
    watcherEvent.eyeReveal = Math.max(0, watcherEvent.eyeReveal - dt * 4.8);
    updateWatcherEyes(dt, false);

    if (watcherEvent.holeMark) {
      watcherEvent.holeMark.eyeReveal = watcherEvent.eyeReveal;
    }

    if (watcherEvent.watchRemaining <= 0) {
      watcherEvent.phase = 'closing';
      watcherEvent.closeElapsed = 0;
      watcherEvent.healElapsed = 0;
      return;
    }

    if (!hasValidCursor || distToHole > WATCHER_CONFIG.scareRadius + 24) {
      watcherEvent.scareReturnTimer -= dt;
      if (watcherEvent.scareReturnTimer <= 0) {
        watcherEvent.phase = 'watching';
      }
    } else {
      watcherEvent.scareReturnTimer = randBetween(WATCHER_CONFIG.scareReturnMin, WATCHER_CONFIG.scareReturnMax);
    }
    return;
  }

  if (watcherEvent.phase === 'closing') {
    let anyEyeOpen = false;
    if (watcherEvent.eyeReveal > 0 && watcherEvent.eyes.length > 0) {
      watcherEvent.closeElapsed += dt;
      updateWatcherEyes(dt, false);
      for (const eye of watcherEvent.eyes) {
        if (watcherEvent.closeElapsed >= eye.closeDelay) {
          eye.closeAmount = Math.min(1, eye.closeAmount + dt * eye.closeSpeed);
        }
        if (eye.closeAmount < 1) {
          anyEyeOpen = true;
        }
      }
      if (!anyEyeOpen) {
        watcherEvent.eyeReveal = 0;
      }
    }

    const mark = watcherEvent.holeMark;
    if (!anyEyeOpen && mark && Array.isArray(mark.points)) {
      mark.isHealing = true;
      watcherEvent.healElapsed += dt;
      mark.healElapsed = watcherEvent.healElapsed;

      let anyVertexOpen = false;
      for (const pt of mark.points) {
        if (watcherEvent.healElapsed >= pt.healDelay) {
          pt.healAmount = Math.min(1, pt.healAmount + dt * pt.healSpeed);
        }
        if (pt.healAmount < 1) {
          anyVertexOpen = true;
        }
      }
      if (!anyVertexOpen) {
        resetWatcherToIdle(true);
        return;
      }
    } else if (!anyEyeOpen) {
      resetWatcherToIdle(true);
      return;
    }

    if (mark) {
      mark.eyeReveal = watcherEvent.eyeReveal;
    }
  }
}

function updateDamageMarks(dt) {
  const hunterAbsent = !chkAcidSpider.checked && acidSpider.exitComplete;

  // Мягкий лимит: если дыр больше 45 (например, при 8 молях), самые старые плавно затягиваются сами
  const MAX_ACTIVE_DAMAGE_MARKS = 45;
  if (damageMarks.length > MAX_ACTIVE_DAMAGE_MARKS) {
    let activeStaticCount = 0;
    for (let i = 0; i < damageMarks.length; i += 1) {
      const m = damageMarks[i];
      if (m && !m.isWatcherHole && !m.healing) {
        activeStaticCount += 1;
      }
    }
    if (activeStaticCount > MAX_ACTIVE_DAMAGE_MARKS) {
      let toHeal = activeStaticCount - MAX_ACTIVE_DAMAGE_MARKS;
      for (let i = 0; i < damageMarks.length && toHeal > 0; i += 1) {
        const m = damageMarks[i];
        if (!m || m.isWatcherHole || m.healing) continue;
        m.healing = true;
        m.healProgress = 0;
        m.healDelay = randBetween(0.2, 1.4);
        m.healSpeed = randBetween(1.15, 1.85);
        staticMarksDirty = true;
        toHeal -= 1;
      }
    }
  }

  for (let i = damageMarks.length - 1; i >= 0; i -= 1) {
    const mark = damageMarks[i];
    if (!mark || mark.isWatcherHole) continue;

    // Без Мисливця мелкие дыры начинают затягиваться сами — хаотично и быстрее
  if (hunterAbsent && !mark.healing) {
    mark.healing = true;
    mark.healProgress = 0;
    mark.healDelay = randBetween(120, 180);
    mark.healSpeed = randBetween(1.15, 2.25);
    staticMarksDirty = true;
  }

    if (!mark.healing) continue;

    if (mark.healDelay > 0) {
      mark.healDelay = Math.max(0, mark.healDelay - dt);
      continue;
    }

    const speedMult = hunterAbsent ? 1.45 : 1.0;
    mark.healProgress = (mark.healProgress || 0) + dt * (mark.healSpeed || 0.85) * speedMult;
    const doneLimit = mark.shape === 'slit' ? 1.0 : 1.35;
    if (mark.healProgress >= doneLimit) {
      const ownerUid = mark.mothUid ?? mark.ownerId;
      if (ownerUid !== undefined && Array.isArray(mothsPool)) {
        for (let mIdx = 0; mIdx < mothsPool.length; mIdx += 1) {
          const ownerMoth = mothsPool[mIdx];
          if (ownerMoth && ownerMoth.uid === ownerUid) {
            if (typeof ownerMoth.holesMade === 'number') {
              ownerMoth.holesMade = Math.max(0, ownerMoth.holesMade - 1);
            }
            break;
          }
        }
      }
      damageMarks.splice(i, 1);
    }
  }
}

// --- Логика пасхалки «Живое созвездие» ---

function resetConstellationToIdle(withCooldown = false) {
  constellationEvent.phase = 'idle';
  constellationEvent.timer = 0;
  constellationEvent.time = 0;
  constellationEvent.glowAlpha = 0;
  constellationEvent.flashProgress = 0;
  constellationEvent.cursorBoost = 0;
  constellationEvent.overrideHue = null;
  constellationEvent.participants = [];
  constellationEvent.checkTimer = CONSTELLATION_CONFIG.checkIntervalSec;
  if (withCooldown) {
    constellationEvent.cooldownTimer = randBetween(
      CONSTELLATION_CONFIG.cooldownMin,
      CONSTELLATION_CONFIG.cooldownMax
    );
  }
}

function cancelConstellationEvent(immediate = false) {
  if (constellationEvent.phase === 'idle') return;
  if (immediate || constellationEvent.phase === 'pending' || constellationEvent.phase === 'gathering') {
    resetConstellationToIdle(false);
    return;
  }
  if (constellationEvent.phase !== 'dispersing') {
    constellationEvent.phase = 'dispersing';
    constellationEvent.timer = CONSTELLATION_CONFIG.disperseDuration;
    constellationEvent.dispersePulseId += 1;
  }
}

function applyConstellationColorShift(newHue) {
  if (atmosphereColorLock.phase === 'sweeping' || atmosphereColorLock.phase === 'locked') {
    return;
  }
  if (
    constellationEvent.phase !== 'gathering' &&
    constellationEvent.phase !== 'orbiting' &&
    constellationEvent.phase !== 'climax'
  ) {
    return;
  }
  const cleanHue = ((newHue % 360) + 360) % 360;
  constellationEvent.overrideHue = cleanHue;
  for (let i = 0; i < constellationEvent.participants.length; i += 1) {
    const p = constellationEvent.participants[i];
    if (p && p.firefly && !p.firefly.isHidden && !p.firefly.isConsumed) {
      const slightSpread = ((i - (constellationEvent.participants.length - 1) * 0.5) * 14);
      const targetH = ((cleanHue + slightSpread) % 360 + 360) % 360;
      p.firefly.receiveClickWave(targetH, i * 0.09, 6.5);
    }
  }
}

const _constellationCandidates = [];

function selectConstellationParticipants(activeFireflies) {
  _constellationCandidates.length = 0;
  for (let i = 0; i < activeFireflies.length; i += 1) {
    const f = activeFireflies[i];
    if (
      f &&
      !f.isHidden &&
      !f.isConsumed &&
      !f.isTangled &&
      !f.isEntering &&
      !f.isExiting &&
      !f._sceneSlotLock &&
      !f.mantisConduct &&
      !f.dragonflyLead &&
      !f.hornBeaconTarget
    ) {
      _constellationCandidates.push(f);
    }
  }
  if (_constellationCandidates.length < 3) return [];

  const maxCount = Math.min(6, _constellationCandidates.length);
  const count = 3 + Math.floor(Math.random() * (maxCount - 2));
  const seed = _constellationCandidates[Math.floor(Math.random() * _constellationCandidates.length)];
  const sx = seed.x;
  const sy = seed.y;

  _constellationCandidates.sort(
    (a, b) =>
      (a.x - sx) * (a.x - sx) + (a.y - sy) * (a.y - sy) -
      ((b.x - sx) * (b.x - sx) + (b.y - sy) * (b.y - sy))
  );

  const result = [];
  for (let idx = 0; idx < count; idx += 1) {
    const f = _constellationCandidates[idx];
    const baseAngle = (Math.PI * 2 * idx) / count + randBetween(-0.22, 0.22);
    result.push({
      firefly: f,
      slotAngle: baseAngle,
      targetSlotAngle: baseAngle,
      radiusScale: randBetween(0.78, 1.24),
      targetRadiusScale: randBetween(0.82, 1.2),
      wobblePhase: randBetween(0, Math.PI * 2),
      wobbleSpeed: randBetween(1.1, 2.2),
      intensityPhase: randBetween(0, Math.PI * 2),
      intensitySpeed: randBetween(1.4, 2.6),
      intensity: 0.65,
      targetX: f.x,
      targetY: f.y
    });
  }
  return result;
}

function updateConstellationTargets(dt, radiusMul = 1.0) {
  const ev = constellationEvent;
  const rotSpeed = (0.58 + ev.cursorBoost * 0.52) * ev.rotDir;
  ev.ringAngle += dt * rotSpeed;

  for (const p of ev.participants) {
    let diff = p.targetSlotAngle - p.slotAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.slotAngle += diff * Math.min(1, dt * 2.4);
    p.radiusScale += (p.targetRadiusScale - p.radiusScale) * Math.min(1, dt * 2.2);

    p.wobblePhase += dt * p.wobbleSpeed;
    p.intensityPhase += dt * p.intensitySpeed;
    p.intensity = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(p.intensityPhase));

    const ang = ev.ringAngle + p.slotAngle + Math.sin(p.wobblePhase * 0.7) * 0.14;
    const radialJitter = 1 + Math.sin(p.wobblePhase) * 0.13;
    const rx = ev.baseRadiusX * p.radiusScale * radialJitter * radiusMul;
    const ry = ev.baseRadiusY * p.radiusScale * radialJitter * radiusMul;

    p.targetX = clampVal(ev.x + Math.cos(ang) * rx, 48, Math.max(60, viewportWidth - 48));
    p.targetY = clampVal(ev.y + Math.sin(ang) * ry, 48, Math.max(60, viewportHeight - 48));
  }
}

function updateConstellationEvent(dt, activeFireflies) {
  const ev = constellationEvent;
  const onlyFireflies = areOnlyFirefliesActive() && Array.isArray(activeFireflies) && activeFireflies.length >= 3;

  if (ev.cooldownTimer > 0) {
    ev.cooldownTimer = Math.max(0, ev.cooldownTimer - dt);
  }

  if (ev.phase === 'idle') {
    if (!onlyFireflies || ev.cooldownTimer > 0 || activeSceneSlot.phase !== 'idle' || isAnyGlobalEventBusy()) {
      ev.checkTimer = CONSTELLATION_CONFIG.checkIntervalSec;
      return;
    }
    ev.checkTimer -= dt;
    if (ev.checkTimer <= 0) {
      ev.checkTimer = CONSTELLATION_CONFIG.checkIntervalSec;
      if (Math.random() < CONSTELLATION_CONFIG.triggerChance) {
        ev.phase = 'pending';
        ev.timer = randBetween(CONSTELLATION_CONFIG.pendingMin, CONSTELLATION_CONFIG.pendingMax);
      }
    }
    return;
  }

  if (!onlyFireflies && ev.phase !== 'dispersing') {
    cancelConstellationEvent(false);
  }

  if (ev.phase !== 'pending' && ev.phase !== 'dispersing') {
    for (let i = ev.participants.length - 1; i >= 0; i -= 1) {
      const p = ev.participants[i];
      if (
        !p ||
        !p.firefly ||
        !activeFireflies.includes(p.firefly) ||
        p.firefly.isHidden ||
        p.firefly.isConsumed
      ) {
        ev.participants.splice(i, 1);
      }
    }
    if (ev.participants.length < 3) {
      cancelConstellationEvent(false);
    }
  }

  ev.time += dt;

  const hasValidCursor = cursorX > -5000 && cursorY > -5000;
  const ringCheckR = Math.max(ev.baseRadiusX, ev.baseRadiusY) * 1.15;
  const cursorInside = Boolean(
    hasValidCursor &&
    (ev.phase === 'orbiting' || ev.phase === 'climax') &&
    Math.hypot(cursorX - ev.x, cursorY - ev.y) <= ringCheckR
  );
  const targetBoost = cursorInside ? 1.0 : 0.0;
  ev.cursorBoost += (targetBoost - ev.cursorBoost) * Math.min(1, dt * 4.5);

  if (ev.phase === 'pending') {
    ev.timer -= dt;
    if (ev.timer <= 0) {
      if (
        activeSceneSlot.phase !== 'idle' ||
        watcherEvent.phase !== 'idle' ||
        spiderEvent.phase !== 'idle' ||
        mothLightEvent.phase !== 'idle' ||
        mothPairEvent.phase !== 'idle' ||
        crystalHarmonyEvent.phase !== 'idle' ||
        isMantisConducting(regentMantis) ||
        (nymphDragonfly && typeof nymphDragonfly.isBusyInTimeline === 'function' && nymphDragonfly.isBusyInTimeline())
      ) {
        resetConstellationToIdle(false);
        return;
      }
      const selected = selectConstellationParticipants(activeFireflies);
      if (selected.length < 3) {
        resetConstellationToIdle(false);
        return;
      }
      const padX = Math.min(170, viewportWidth * 0.22);
      const padY = Math.min(140, viewportHeight * 0.22);
      ev.x = randBetween(padX, Math.max(padX + 20, viewportWidth - padX - 40));
      ev.y = randBetween(padY, Math.max(padY + 20, viewportHeight - padY - 40));
      ev.baseRadiusX = randBetween(64, 86);
      ev.baseRadiusY = randBetween(48, 70);
      ev.rotDir = Math.random() < 0.5 ? -1 : 1;
      ev.ringAngle = randBetween(0, Math.PI * 2);
      ev.overrideHue = null;
      ev.glowAlpha = 0;
      ev.flashProgress = 0;
      ev.participants = selected;
      ev.timer = CONSTELLATION_CONFIG.gatherTimeout;
      ev.phase = 'gathering';
      updateConstellationTargets(0, 1.0);
    }
    return;
  }

  if (ev.phase === 'gathering') {
    ev.timer -= dt;
    updateConstellationTargets(dt, 1.0);
    ev.glowAlpha = Math.min(0.35, ev.glowAlpha + dt * 0.22);

    let arrived = 0;
    for (const p of ev.participants) {
      if (Math.hypot(p.firefly.x - p.targetX, p.firefly.y - p.targetY) <= 28) {
        arrived += 1;
      }
    }
    if (arrived >= ev.participants.length || ev.timer <= 0) {
      ev.timer = randBetween(CONSTELLATION_CONFIG.orbitDurationMin, CONSTELLATION_CONFIG.orbitDurationMax);
      ev.swapTimer = randBetween(CONSTELLATION_CONFIG.swapIntervalMin, CONSTELLATION_CONFIG.swapIntervalMax);
      ev.phase = 'orbiting';
    }
    return;
  }

  if (ev.phase === 'orbiting') {
    ev.timer -= dt;
    ev.swapTimer -= dt;
    ev.glowAlpha = Math.min(1.0, ev.glowAlpha + dt * 0.55);

    if (ev.swapTimer <= 0 && ev.participants.length >= 3) {
      ev.swapTimer = randBetween(CONSTELLATION_CONFIG.swapIntervalMin, CONSTELLATION_CONFIG.swapIntervalMax);
      const i = Math.floor(Math.random() * ev.participants.length);
      let j = Math.floor(Math.random() * ev.participants.length);
      if (j === i) j = (i + 1) % ev.participants.length;

      const tmpAngle = ev.participants[i].targetSlotAngle;
      ev.participants[i].targetSlotAngle = ev.participants[j].targetSlotAngle;
      ev.participants[j].targetSlotAngle = tmpAngle;

      for (const p of ev.participants) {
        p.targetRadiusScale = randBetween(0.76, 1.24);
      }
    }

    updateConstellationTargets(dt, 1.0);

    if (ev.timer <= 0) {
      let climaxHue = ev.overrideHue;
      if (climaxHue === null && ev.participants.length > 0) {
        let sinSum = 0;
        let cosSum = 0;
        for (const p of ev.participants) {
          const rad = ((p.firefly.hue ?? 0) * Math.PI) / 180;
          sinSum += Math.sin(rad);
          cosSum += Math.cos(rad);
        }
        climaxHue = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
      }
      ev.climaxHue = climaxHue ?? 180;
      ev.phase = 'climax';
      ev.timer = CONSTELLATION_CONFIG.climaxDuration;
      ev.flashProgress = 0;
      ev.climaxPulseId += 1;
    }
    return;
  }

  if (ev.phase === 'climax') {
    ev.timer -= dt;
    const progress = clampVal(1 - ev.timer / Math.max(0.1, CONSTELLATION_CONFIG.climaxDuration), 0, 1);
    ev.flashProgress = progress;

    const radiusMul = progress < 0.45
      ? 1.0 - (progress / 0.45) * 0.32
      : 0.68 + ((progress - 0.45) / 0.55) * 0.55;
    updateConstellationTargets(dt, radiusMul);

    if (ev.timer <= 0) {
      ev.phase = 'dispersing';
      ev.timer = CONSTELLATION_CONFIG.disperseDuration;
      ev.dispersePulseId += 1;
    }
    return;
  }

  if (ev.phase === 'dispersing') {
    ev.timer -= dt;
    ev.glowAlpha = Math.max(0, ev.glowAlpha - dt * 1.45);
    ev.flashProgress = Math.min(1, ev.flashProgress + dt * 1.2);
    if (ev.timer <= 0) {
      resetConstellationToIdle(true);
    }
  }
}

function drawConstellationGlow() {
  const ev = constellationEvent;
  if (ev.phase === 'idle' || ev.phase === 'pending') return;
  if (ev.glowAlpha <= 0.01 && ev.flashProgress <= 0.01) return;
  if (!Array.isArray(ev.participants) || ev.participants.length < 2) return;

  const alpha = clampVal(ev.glowAlpha, 0, 1);
  const boost = ev.cursorBoost || 0;
  const breathe = 0.82 + 0.18 * Math.sin(ev.time * 2.1);

  let leadHue = ev.overrideHue;
  if (leadHue === null) {
    let sinSum = 0;
    let cosSum = 0;
    for (const p of ev.participants) {
      const rad = (p.firefly.hue * Math.PI) / 180;
      sinSum += Math.sin(rad);
      cosSum += Math.cos(rad);
    }
    leadHue = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
  }

  ctx.save();

  const centerR = Math.max(ev.baseRadiusX, ev.baseRadiusY) * (1.25 + boost * 0.2);
  for (let i = 0; i < ev.participants.length; i += 1) {
    const p = ev.participants[i];
    const f = p.firefly;
    const hue = ev.overrideHue !== null ? ((ev.overrideHue + i * 16) % 360) : f.hue;
    const bx = ev.x + (f.x - ev.x) * 0.36;
    const by = ev.y + (f.y - ev.y) * 0.36;
    const blobR = centerR * (0.68 + 0.2 * p.intensity);
    const blobAlpha = (0.09 + 0.055 * p.intensity + boost * 0.055) * alpha * breathe;

    if (blobAlpha > 0.005) {
      const sprite = getConstellationGlowSprite(hue);
      ctx.globalAlpha = clampVal(blobAlpha, 0, 0.45);
      ctx.drawImage(sprite, bx - blobR, by - blobR, blobR * 2, blobR * 2);
    }
  }
  ctx.globalAlpha = 1;

  if (alpha > 0.08 && ev.phase !== 'dispersing') {
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.9 + boost * 0.45;
    const len = ev.participants.length;
    for (let i = 0; i < len; i += 1) {
      const a = ev.participants[i].firefly;
      const b = ev.participants[(i + 1) % len].firefly;
      const lineHue = ev.overrideHue !== null ? ev.overrideHue : ((a.hue + b.hue) * 0.5) % 360;
      const lineAlpha = (0.16 + 0.14 * breathe + boost * 0.16) * alpha;

      ctx.strokeStyle = `hsla(${lineHue}, 96%, 80%, ${lineAlpha})`;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  if (ev.phase === 'climax' || (ev.phase === 'dispersing' && ev.flashProgress < 1)) {
    const t = clampVal(ev.flashProgress, 0, 1);
    const peak = Math.sin(t * Math.PI);
    const boostMul = 1 + boost * 0.55;
    const flashR = centerR * (0.45 + t * 1.65) * (1 + boost * 0.18);
    const coreA = clampVal(0.45 * peak * boostMul, 0, 0.85);

    if (coreA > 0.01) {
      const flashSprite = getConstellationGlowSprite(leadHue);
      ctx.globalAlpha = coreA;
      ctx.drawImage(flashSprite, ev.x - flashR, ev.y - flashR, flashR * 2, flashR * 2);
      ctx.globalAlpha = 1;
    }

    if (peak > 0.08) {
      ctx.strokeStyle = `hsla(${leadHue}, 100%, 84%, ${clampVal(0.38 * peak * boostMul, 0, 0.78)})`;
      ctx.lineWidth = 1.6 + boost * 0.9;
      ctx.beginPath();
      ctx.arc(ev.x, ev.y, flashR * 0.72, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function resetSingleMoth(moth, options = {}) {
  if (!moth) return;
  const { keepCocooned = false } = options;
  moth.mantisConduct = null;
  moth.crystalPerch = null;
  if (typeof moth.clearEntanglement === 'function') {
    moth.clearEntanglement();
  } else {
    moth.tangledInWeb = null;
    moth.tangleTimer = 0;
    moth.tangleAnchorX = null;
    moth.tangleAnchorY = null;
  }
  seenTangledMothRefs.delete(moth);
  if (!keepCocooned) {
    moth.cocoonProgress = 0;
    moth.opacity = 1;
    if (moth.state === 'targeted' || moth.state === 'cocooned' || moth.state === 'eliminated') {
      moth.state = 'flutter';
    }
  } else if (moth.state === 'targeted') {
    moth.state = 'flutter';
  }
  moth.isEntering = false;
  moth.isExiting = false;
  moth.exitComplete = false;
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
  firefly.isEntering = false;
  firefly.isExiting = false;
  firefly.exitComplete = false;
}

function removeCocoonsForMoths(allowedMothsSet) {
  if (!Array.isArray(acidSpider.cocoons) || acidSpider.cocoons.length === 0) return;

  for (let i = acidSpider.cocoons.length - 1; i >= 0; i -= 1) {
    const c = acidSpider.cocoons[i];
    if (!c) {
      acidSpider.cocoons.splice(i, 1);
      continue;
    }
    const shouldRemove = !allowedMothsSet || !c.moth || !allowedMothsSet.has(c.moth);
    if (shouldRemove) {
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
  const activeSticksSet = new Set(chkStickInsect.checked ? stickInsectsPool.slice(0, desiredStickCount) : []);
  const activeCentipedesSet = new Set(chkCentipede.checked ? centipedesPool.slice(0, desiredCentipedeCount) : []);

  for (const f of firefliesPool) {
    if (!activeFirefliesSet.has(f) && !isCreatureLeaving(f)) {
      resetSingleFirefly(f);
    }
  }
  if (nymphDragonfly) {
    if (
      (!(chkDragonfly && chkDragonfly.checked) || nymphDragonfly.exitComplete) &&
      typeof nymphDragonfly.releaseFlock === 'function'
    ) {
      nymphDragonfly.releaseFlock();
    } else {
      if (nymphDragonfly.rescueTarget) {
        const rt = nymphDragonfly.rescueTarget;
        const stillActive =
          (nymphDragonfly.rescueRole === 'firefly' && activeFirefliesSet.has(rt)) ||
          (nymphDragonfly.rescueRole === 'moth' && activeMothsSet.has(rt));
        if (!stillActive) {
          if (typeof nymphDragonfly.releaseFlock === 'function') {
            nymphDragonfly.releaseFlock();
          }
          nymphDragonfly.rescueTarget = null;
          nymphDragonfly.rescueRole = '';
          if (nymphDragonfly.state === 'rescue_firefly' || nymphDragonfly.state === 'rescue_moth') {
            nymphDragonfly.state = 'hover';
            nymphDragonfly.stateTimer = 1.2;
          }
        }
      }
      if (Array.isArray(nymphDragonfly.flockSlots) && nymphDragonfly.flockCount > 0) {
        for (let i = 0; i < nymphDragonfly.flockCount; i += 1) {
          const slot = nymphDragonfly.flockSlots[i];
          if (!slot || !slot.ref) continue;
          const ok =
            (slot.role === 'firefly' && activeFirefliesSet.has(slot.ref)) ||
            (slot.role === 'moth' && activeMothsSet.has(slot.ref)) ||
            (slot.role === 'centipede' && activeCentipedesSet.has(slot.ref));
          if (!ok) {
            if (slot.ref.dragonflyLead && slot.ref.dragonflyLead.leader === nymphDragonfly) {
              slot.ref.dragonflyLead = null;
            }
            slot.ref = null;
            slot.role = '';
          }
        }
      }
    }
  }

  for (const m of mothsPool) {
    if (!activeMothsSet.has(m) && !isCreatureLeaving(m)) {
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

  // Защита от зависших ссылок при охоте и дирижировании Регента
  if (regentMantis.caughtMoth && !activeMothsSet.has(regentMantis.caughtMoth)) {
    if (typeof regentMantis.releaseCaughtMoth === 'function') {
      regentMantis.releaseCaughtMoth(false);
    } else {
      regentMantis.caughtMoth.isCaught = false;
      regentMantis.caughtMoth.eatProgress = 0;
      regentMantis.caughtMoth.opacity = 1;
      regentMantis.caughtMoth = null;
    }
    if (regentMantis.state === 'eating_moth') {
      regentMantis.wingSpreadTarget = 0;
      regentMantis.state = 'corner_watch';
      regentMantis.stateTimer = 2.2;
    }
  }

  if (regentMantis.targetMoth && !activeMothsSet.has(regentMantis.targetMoth)) {
    regentMantis.targetMoth = null;
    regentMantis.isHuntHop = false;
    if (
      regentMantis.state === 'stalk_moth' ||
      regentMantis.state === 'aim_moth' ||
      regentMantis.state === 'strike_moth'
    ) {
      regentMantis.wingSpreadTarget = 0;
      regentMantis.state = 'corner_watch';
      regentMantis.stateTimer = 2.2;
    }
  }

  if (Array.isArray(regentMantis.conductedFireflies) && regentMantis.conductedFireflies.length > 0) {
    for (let i = regentMantis.conductedFireflies.length - 1; i >= 0; i -= 1) {
      const cf = regentMantis.conductedFireflies[i];
      if (!cf || !activeFirefliesSet.has(cf)) {
        if (cf && cf.mantisConduct && cf.mantisConduct.mantis === regentMantis) {
          cf.mantisConduct = null;
        }
        regentMantis.conductedFireflies.splice(i, 1);
      }
    }
  }

  if (Array.isArray(regentMantis.pendingConductFireflies) && regentMantis.pendingConductFireflies.length > 0) {
    for (let i = regentMantis.pendingConductFireflies.length - 1; i >= 0; i -= 1) {
      const pf = regentMantis.pendingConductFireflies[i];
      if (!pf || !activeFirefliesSet.has(pf)) {
        regentMantis.pendingConductFireflies.splice(i, 1);
      }
    }
  }

  // Защита от зависших ссылок при дирижировании молью (выключение Мисливця, Регента или части моли)
  const hunterDisabled = !chkAcidSpider.checked || acidSpider.exitComplete || acidSpider.state === 'exiting' || acidSpider.state === 'brush_cleanup';
  const mantisDisabled = !(chkMantis && chkMantis.checked) || regentMantis.exitComplete || regentMantis.isExiting;

  if (Array.isArray(regentMantis.conductedMoths) && regentMantis.conductedMoths.length > 0) {
    for (let i = regentMantis.conductedMoths.length - 1; i >= 0; i -= 1) {
      const cm = regentMantis.conductedMoths[i];
      if (!cm || !activeMothsSet.has(cm)) {
        if (cm && cm.mantisConduct && cm.mantisConduct.mantis === regentMantis) {
          cm.mantisConduct = null;
        }
        regentMantis.conductedMoths.splice(i, 1);
      }
    }
  }

  if (hunterDisabled || mantisDisabled || activeMothsSet.size === 0) {
    for (let i = 0; i < mothsPool.length; i += 1) {
      const m = mothsPool[i];
      if (m && m.mantisConduct && (hunterDisabled || mantisDisabled || !activeMothsSet.has(m))) {
        m.mantisConduct = null;
      }
    }
    if (
      regentMantis.state === 'conduct_moths_gather' ||
      regentMantis.state === 'conduct_moths_dispatch'
    ) {
      if (typeof regentMantis.releaseConductedMoths === 'function') {
        regentMantis.releaseConductedMoths();
      }
      regentMantis.wingSpreadTarget = 0;
      if (!mantisDisabled) {
        regentMantis.state = 'corner_watch';
        regentMantis.stateTimer = 2.5;
      }
    }
  }

  // Защита от зависших ссылок при дирижировании Провідниками
  if (Array.isArray(regentMantis.conductedCentipedes) && regentMantis.conductedCentipedes.length > 0) {
    for (let i = regentMantis.conductedCentipedes.length - 1; i >= 0; i -= 1) {
      const cc = regentMantis.conductedCentipedes[i];
      if (!cc || !activeCentipedesSet.has(cc)) {
        if (cc && cc.mantisConduct && cc.mantisConduct.mantis === regentMantis) {
          cc.mantisConduct = null;
        }
        regentMantis.conductedCentipedes.splice(i, 1);
      }
    }
  }

  for (let i = 0; i < centipedesPool.length; i += 1) {
    const p = centipedesPool[i];
    if (p && p.mantisConduct && (mantisDisabled || !activeCentipedesSet.has(p))) {
      p.mantisConduct = null;
    }
  }

  if (
    (regentMantis.state === 'conduct_centipedes_gather' || regentMantis.state === 'conduct_centipedes_dispatch') &&
    (mantisDisabled || activeCentipedesSet.size === 0 || regentMantis.conductedCentipedes.length === 0)
  ) {
    if (typeof regentMantis.releaseConductedCentipedes === 'function') {
      regentMantis.releaseConductedCentipedes();
    }
    regentMantis.wingSpreadTarget = 0;
    if (!mantisDisabled) {
      regentMantis.state = 'corner_watch';
      regentMantis.stateTimer = 2.5;
    }
  }

  // Защита от зависшего партнёра Регента (Кристал или пауки)
  if (regentMantis.socialPartner) {
    const sp = regentMantis.socialPartner;
    const spInvalid =
      (sp.id === 'stick_insect' && !activeSticksSet.has(sp)) ||
      (sp.id === 'spider' && !chkGentleSpider.checked) ||
      (sp.id === 'realistic_spider' && !chkAcidSpider.checked);
    if (spInvalid) {
      regentMantis.socialPartner = null;
      if (regentMantis.state === 'social_crystal' || regentMantis.state === 'social_spider') {
        regentMantis.wingSpreadTarget = 0;
        regentMantis.state = 'corner_watch';
        regentMantis.stateTimer = 2.2;
      }
    }
  }

  // Сброс привала моли, если выбранный Кристал выключили
  for (let i = 0; i < mothsPool.length; i += 1) {
    const m = mothsPool[i];
    if (m && m.crystalPerch && m.crystalPerch.stick && !activeSticksSet.has(m.crystalPerch.stick)) {
      m.crystalPerch = null;
      m.wingFold = 0;
    }
  }
}

function syncSteppers() {
  fireflyCountLabel.textContent = String(chkFirefly.checked ? desiredFireflyCount : 0);
  btnFireflyMinus.disabled = !chkFirefly.checked;
  btnFireflyPlus.disabled = chkFirefly.checked && desiredFireflyCount >= MAX_FIREFLIES;

  mothCountLabel.textContent = String(chkMoth.checked ? desiredMothCount : 0);
  btnMothMinus.disabled = !chkMoth.checked;
  btnMothPlus.disabled = chkMoth.checked && desiredMothCount >= MAX_MOTHS;

  stickCountLabel.textContent = String(chkStickInsect.checked ? desiredStickCount : 0);
  btnStickMinus.disabled = !chkStickInsect.checked;
  btnStickPlus.disabled = chkStickInsect.checked && desiredStickCount >= MAX_STICK_INSECTS;

  centipedeCountLabel.textContent = String(chkCentipede.checked ? desiredCentipedeCount : 0);
  btnCentipedeMinus.disabled = !chkCentipede.checked;
  btnCentipedePlus.disabled = chkCentipede.checked && desiredCentipedeCount >= MAX_CENTIPEDES;

  stagCountLabel.textContent = String(chkStagBeetle.checked ? desiredStagCount : 0);
  btnStagMinus.disabled = !chkStagBeetle.checked;
  btnStagPlus.disabled = chkStagBeetle.checked && desiredStagCount >= MAX_STAG_BEETLES;
}

function syncMenuCountBadges() {
  const spidersCount = (chkGentleSpider.checked ? 1 : 0) + (chkAcidSpider.checked ? 1 : 0);
  const creaturesCount =
    (chkMantis && chkMantis.checked ? 1 : 0) +
    (chkDragonfly && chkDragonfly.checked ? 1 : 0) +
    (chkFirefly.checked ? 1 : 0) +
    (chkMoth.checked ? 1 : 0) +
    (chkStickInsect.checked ? 1 : 0) +
    (chkCentipede.checked ? 1 : 0) +
    (chkStagBeetle.checked ? 1 : 0);

  if (spidersCount > 0) btnSpidersMenu.setAttribute('data-count', String(spidersCount));
  else btnSpidersMenu.removeAttribute('data-count');

  if (creaturesCount > 0) btnCreaturesMenu.setAttribute('data-count', String(creaturesCount));
  else btnCreaturesMenu.removeAttribute('data-count');
}

const _createdWebSlotPool = [];

function pushCreatedWebSlot(out, count, x, y, radius, owner, ref) {
  let slot = _createdWebSlotPool[count];
  if (!slot) {
    slot = { x: 0, y: 0, radius: 0, isHomeCornerWeb: false, owner: '', ref: null };
    _createdWebSlotPool[count] = slot;
  }
  slot.x = x;
  slot.y = y;
  slot.radius = radius;
  slot.isHomeCornerWeb = false;
  slot.owner = owner;
  slot.ref = ref;
  out[count] = slot;
  return count + 1;
}

function collectCreatedWebs(activeGentleSpider, activeAcidSpider, out = frameCreatedWebs) {
  let count = 0;

  if (activeAcidSpider && Array.isArray(activeAcidSpider.webs)) {
    for (let i = 0; i < activeAcidSpider.webs.length; i += 1) {
      const w = activeAcidSpider.webs[i];
      if (w && w.progress > 0.35 && typeof w.centerX === 'number' && typeof w.centerY === 'number') {
        count = pushCreatedWebSlot(out, count, w.centerX, w.centerY, w.radius ?? 98, 'realistic_spider', w);
      }
    }
  }

  const cw = activeGentleSpider?.customWeb;
  if (cw && cw.active && cw.progress > 0.35 && typeof cw.centerX === 'number' && typeof cw.centerY === 'number') {
    const customRadius =
      typeof activeGentleSpider.getCustomWebRadius === 'function'
        ? activeGentleSpider.getCustomWebRadius()
        : (cw.baseRadius ?? GENTLE_CUSTOM_WEB_BASE_RADIUS) * (cw.scale ?? 1);
    count = pushCreatedWebSlot(out, count, cw.centerX, cw.centerY, customRadius, 'gentle_spider', cw);
  }

  if (activeGentleSpider && Array.isArray(activeGentleSpider.createdWebs)) {
    for (let i = 0; i < activeGentleSpider.createdWebs.length; i += 1) {
      const gw = activeGentleSpider.createdWebs[i];
      if (!gw || gw === activeGentleSpider.cornerWeb || gw === cw || gw.isHomeCornerWeb) continue;
      const wx = gw.x ?? gw.centerX;
      const wy = gw.y ?? gw.centerY;
      if (typeof wx === 'number' && typeof wy === 'number') {
        const r = gw.radius ?? (gw.baseRadius ?? GENTLE_CUSTOM_WEB_BASE_RADIUS) * (gw.scale ?? 1);
        count = pushCreatedWebSlot(out, count, wx, wy, r, 'gentle_spider', gw);
      }
    }
  }

  out.length = count;
  return out;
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
  if ((chkMantis && chkMantis.checked) || isCreatureLeaving(regentMantis)) {
    list.push(regentMantis);
  }
  if ((chkDragonfly && chkDragonfly.checked) || isCreatureLeaving(nymphDragonfly)) {
    list.push(nymphDragonfly);
  }
  const nextStickCount = chkStickInsect.checked ? desiredStickCount : 0;
  for (let i = 0; i < stickInsectsPool.length; i += 1) {
    const s = stickInsectsPool[i];
    if (i < nextStickCount || isCreatureLeaving(s)) {
      list.push(s);
    }
  }
  const nextCentipedeCount = chkCentipede.checked ? desiredCentipedeCount : 0;
  for (let i = 0; i < centipedesPool.length; i += 1) {
    const p = centipedesPool[i];
    if (i < nextCentipedeCount || isCreatureLeaving(p)) {
      list.push(p);
    }
  }
  const nextStagCount = chkStagBeetle.checked ? desiredStagCount : 0;
  for (let i = 0; i < stagBeetlesPool.length; i += 1) {
    const b = stagBeetlesPool[i];
    if (i < nextStagCount || isCreatureLeaving(b) || (b && b.cleanupSweepMode && !b.exitComplete)) {
      list.push(b);
    }
  }
  const nextFireflyCount = chkFirefly.checked ? desiredFireflyCount : 0;
  for (let i = 0; i < firefliesPool.length; i += 1) {
    const f = firefliesPool[i];
    if (i < nextFireflyCount || isCreatureLeaving(f)) {
      list.push(f);
    }
  }

  const nextMothCount = chkMoth.checked ? desiredMothCount : 0;
  for (let i = 0; i < mothsPool.length; i += 1) {
    const m = mothsPool[i];
    if (i < nextMothCount) {
      if (m && m.state === 'eliminated') {
        if (typeof m.beginRespawnHide === 'function') {
          m.beginRespawnHide(viewportWidth, viewportHeight, damageMarks);
        }
      } else if (m && m.state === 'cocooned' && !acidSpider.cocoons.some((c) => c && c.moth === m)) {
        resetSingleMoth(m, { keepCocooned: false });
        if (typeof m.enterFromEdge === 'function') {
          m.enterFromEdge(viewportWidth, viewportHeight);
        } else if (typeof m.reset === 'function') {
          m.reset(viewportWidth, viewportHeight, true);
        }
      }
      list.push(m);
    } else if (isCreatureLeaving(m)) {
      list.push(m);
    }
  }

  return list;
}

function rebuildActiveCreatures(options = {}) {
  const isFromDismiss = Boolean(options && options.fromDismissToggle === true);
  const isExitCleanup = Boolean(options && options.isExitCleanup === true);
  if (!isFromDismiss && !isExitCleanup && lastDismissedSnapshot) {
    lastDismissedSnapshot = null;
  }
  const size = getViewportSize();
  const sizeChanged = size.width !== viewportWidth || size.height !== viewportHeight;
  viewportWidth = size.width;
  viewportHeight = size.height;

  const nextFireflyCount = chkFirefly.checked ? desiredFireflyCount : 0;
  const nextMothCount = chkMoth.checked ? desiredMothCount : 0;
  const nextStickCount = chkStickInsect.checked ? desiredStickCount : 0;
  const nextCentipedeCount = chkCentipede.checked ? desiredCentipedeCount : 0;
  const nextStagCount = chkStagBeetle.checked ? desiredStagCount : 0;

  ensureFirefliesPool(nextFireflyCount);
  ensureMothsPool(nextMothCount);
  ensureStickInsectsPool(nextStickCount);
  ensureCentipedesPool(nextCentipedeCount);
  ensureStagBeetlesPool(nextStagCount);

  const activeGentleForSpawn = (chkGentleSpider.checked || isGentleSpiderLeaving()) && !gentleSpider.exitComplete
    ? gentleSpider
    : null;

  cleanupInactivePools();

  for (let i = 0; i < firefliesPool.length; i += 1) {
    const f = firefliesPool[i];
    if (!f) continue;
    if (i < nextFireflyCount) {
      if (i >= prevActiveFireflyCount || f.isExiting) {
        if (typeof f.enterFromEdge === 'function') {
          f.enterFromEdge(viewportWidth, viewportHeight, activeGentleForSpawn);
        }
      }
    } else if (i < prevActiveFireflyCount) {
      if (typeof f.beginExitToEdge === 'function') {
        f.beginExitToEdge(viewportWidth, viewportHeight);
      }
    }
  }

  for (let i = 0; i < mothsPool.length; i += 1) {
    const m = mothsPool[i];
    if (!m) continue;
    if (i < nextMothCount) {
      if (i >= prevActiveMothCount || m.isExiting) {
        if (typeof m.enterFromEdge === 'function') {
          m.enterFromEdge(viewportWidth, viewportHeight);
        }
      }
    } else if (i < prevActiveMothCount) {
      if (typeof m.beginExitToEdge === 'function') {
        m.beginExitToEdge(viewportWidth, viewportHeight, damageMarks);
      }
    }
  }

  for (let i = 0; i < stickInsectsPool.length; i += 1) {
    const s = stickInsectsPool[i];
    if (!s) continue;
    if (i < nextStickCount) {
      if (i >= prevActiveStickCount || s.isExiting) {
        if (typeof s.enterFromEdge === 'function') {
          s.enterFromEdge(viewportWidth, viewportHeight);
        }
      }
    } else if (i < prevActiveStickCount) {
      if (typeof s.beginExitToEdge === 'function') {
        s.beginExitToEdge(viewportWidth, viewportHeight);
      }
    }
  }
  
  for (let i = 0; i < centipedesPool.length; i += 1) {
    const p = centipedesPool[i];
    if (!p) continue;
    if (i < nextCentipedeCount) {
      if (p.isExiting && !p.exitComplete && typeof p.cancelExitAndResume === 'function') {
        p.cancelExitAndResume(viewportWidth, viewportHeight);
      } else if (i >= prevActiveCentipedeCount || p.exitComplete) {
        if (typeof p.enterFromEdge === 'function') {
          p.enterFromEdge(viewportWidth, viewportHeight, {
            slotIndex: i,
            isReenable: !isInitialBoot
          });
        }
      }
    } else if (i < prevActiveCentipedeCount) {
      if (typeof p.beginExitToEdge === 'function') {
        p.beginExitToEdge(viewportWidth, viewportHeight);
      }
    }
  }

  for (let i = 0; i < stagBeetlesPool.length; i += 1) {
    const b = stagBeetlesPool[i];
    if (!b) continue;
    if (i < nextStagCount) {
      if (i >= prevActiveStagCount || b.isExiting) {
        if (typeof b.enterFromEdge === 'function') {
          b.enterFromEdge(viewportWidth, viewportHeight);
        }
      }
    } else if (i < prevActiveStagCount) {
      if (typeof b.beginExitToEdge === 'function') {
        b.beginExitToEdge(viewportWidth, viewportHeight);
      }
    }
  }
  prevActiveFireflyCount = nextFireflyCount;
  prevActiveMothCount = nextMothCount;
  prevActiveStickCount = nextStickCount;
  prevActiveCentipedeCount = nextCentipedeCount;
  prevActiveStagCount = nextStagCount;

  if (isInitialBoot) {
    if (chkGentleSpider.checked) {
      if (typeof gentleSpider.enterFromEdge === 'function') {
        gentleSpider.enterFromEdge(viewportWidth, viewportHeight, 'top-left', {
          moths: chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : [],
          fireflies: chkFirefly.checked ? firefliesPool.slice(0, desiredFireflyCount) : []
        });
      }
    } else {
      gentleSpider.exitComplete = true;
    }

    if (chkAcidSpider.checked) {
      if (typeof acidSpider.enterFromEdge === 'function') {
        acidSpider.enterFromEdge(viewportWidth, viewportHeight, 'bottom-right');
      }
    } else {
      acidSpider.exitComplete = true;
    }

    if (chkMantis && chkMantis.checked) {
      if (typeof regentMantis.enterFromEdge === 'function') {
        regentMantis.enterFromEdge(viewportWidth, viewportHeight);
      }
    } else if (regentMantis) {
      regentMantis.exitComplete = true;
    }

    if (chkDragonfly && chkDragonfly.checked) {
      if (typeof nymphDragonfly.enterFromEdge === 'function') {
        nymphDragonfly.enterFromEdge(
          viewportWidth,
          viewportHeight,
          hasSavedDragonflyMorph ? { morphKey: selectedDragonflyMorph } : null
        );
        selectedDragonflyMorph = nymphDragonfly.morphKey;
      }
    } else if (nymphDragonfly) {
      nymphDragonfly.exitComplete = true;
    }
    isInitialBoot = false;
  } else {
    if (chkGentleSpider.checked && !wasGentleSpiderChecked) {
      const gentleWasLeaving =
        !gentleSpider.exitComplete &&
        (gentleSpider.state === 'brush_cleanup' || gentleSpider.state === 'exiting');
      if (gentleWasLeaving && typeof gentleSpider.cancelExitAndResume === 'function') {
        gentleSpider.cancelExitAndResume(viewportWidth, viewportHeight);
      } else if (typeof gentleSpider.enterFromEdge === 'function') {
        if (typeof gentleSpider.releaseGentleSpiderCreatures === 'function') {
          gentleSpider.releaseGentleSpiderCreatures(mothsPool, firefliesPool);
        }
        gentleSpider.exitComplete = false;
        gentleSpider.enterFromEdge(viewportWidth, viewportHeight, 'top-left', {
          moths: chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : [],
          fireflies: chkFirefly.checked ? firefliesPool.slice(0, desiredFireflyCount) : []
        });
      }
    } else if (!chkGentleSpider.checked && wasGentleSpiderChecked && typeof gentleSpider.beginBrushCleanupAndExit === 'function') {
      gentleSpider.beginBrushCleanupAndExit(viewportWidth, viewportHeight, {
        acidSpider: chkAcidSpider.checked ? acidSpider : null,
        moths: chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : [],
        fireflies: chkFirefly.checked ? firefliesPool.slice(0, desiredFireflyCount) : []
      });
    }

    if (chkAcidSpider.checked && !wasAcidSpiderChecked) {
      const acidWasLeaving =
        !acidSpider.exitComplete &&
        (acidSpider.state === 'brush_cleanup' || acidSpider.state === 'exiting');
      if (acidWasLeaving && typeof acidSpider.cancelExitAndResume === 'function') {
        acidSpider.cancelExitAndResume(viewportWidth, viewportHeight, {
          gentleSpider: chkGentleSpider.checked ? gentleSpider : null,
          moths: chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : [],
          fireflies: chkFirefly.checked ? firefliesPool.slice(0, desiredFireflyCount) : []
        });
      } else if (typeof acidSpider.respawnForSession === 'function') {
        if (typeof acidSpider.releaseTangledCreaturesFromWeb === 'function') {
          acidSpider.releaseTangledCreaturesFromWeb(null, mothsPool, firefliesPool);
        }
        acidSpider.respawnForSession(viewportWidth, viewportHeight, {
          gentleSpider: chkGentleSpider.checked ? gentleSpider : null,
          moths: chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : [],
          fireflies: chkFirefly.checked ? firefliesPool.slice(0, desiredFireflyCount) : []
        });
      }
    } else if (!chkAcidSpider.checked && wasAcidSpiderChecked && typeof acidSpider.beginBrushCleanupAndExit === 'function') {
      acidSpider.beginBrushCleanupAndExit(viewportWidth, viewportHeight, {
        gentleSpider: chkGentleSpider.checked ? gentleSpider : null,
        moths: chkMoth.checked ? mothsPool.slice(0, desiredMothCount) : [],
        fireflies: chkFirefly.checked ? firefliesPool.slice(0, desiredFireflyCount) : []
      });
    }

    const isMantisNow = Boolean(chkMantis && chkMantis.checked);
    if (isMantisNow && !wasMantisChecked && typeof regentMantis.enterFromEdge === 'function') {
      regentMantis.enterFromEdge(viewportWidth, viewportHeight);
    } else if (!isMantisNow && wasMantisChecked && typeof regentMantis.beginExitToEdge === 'function') {
      regentMantis.beginExitToEdge(viewportWidth, viewportHeight);
    }

    const isDragonflyNow = Boolean(chkDragonfly && chkDragonfly.checked);
    if (isDragonflyNow && !wasDragonflyChecked) {
      if (nymphDragonfly.isExiting && !nymphDragonfly.exitComplete && typeof nymphDragonfly.cancelExitAndResume === 'function') {
        nymphDragonfly.cancelExitAndResume(viewportWidth, viewportHeight);
        selectedDragonflyMorph = nymphDragonfly.morphKey;
      } else if (typeof nymphDragonfly.enterFromEdge === 'function') {
        const useMorph = pendingDragonflyMorph || (hasSavedDragonflyMorph ? selectedDragonflyMorph : null);
        pendingDragonflyMorph = null;
        nymphDragonfly.enterFromEdge(
          viewportWidth,
          viewportHeight,
          useMorph ? { morphKey: useMorph } : null
        );
        hasSavedDragonflyMorph = false;
        selectedDragonflyMorph = nymphDragonfly.morphKey;
      }
    } else if (!isDragonflyNow && wasDragonflyChecked && typeof nymphDragonfly.beginExitToEdge === 'function') {
      pendingDragonflyMorph = null;
      releaseAtmosphereColorLock(false);
      nymphDragonfly.beginExitToEdge(viewportWidth, viewportHeight);
    }
  }

  wasGentleSpiderChecked = chkGentleSpider.checked;
  wasAcidSpiderChecked = chkAcidSpider.checked;
  wasMantisChecked = Boolean(chkMantis && chkMantis.checked);
  wasDragonflyChecked = Boolean(chkDragonfly && chkDragonfly.checked);

  if (!areOnlyMothsActive()) {
    cancelWatcherEvent(false);
  }
  if (!areOnlyFirefliesActive()) {
    cancelConstellationEvent(false);
  }
  if (!chkStickInsect.checked || desiredStickCount < 2) {
    resetCrystalHarmonyEvent(false);
  }

  activeCreatures = buildActiveList();
  if (!areOnlySpidersActive()) {
    cancelSpiderEvent(false);
  }
  if (!isExitCleanup && activeCozyScene.phase !== 'idle') {
    resetCozyScene(false);
  }

  syncSteppers();
  syncMenuCountBadges();
  syncNymphMorphDiamonds();
  saveCreaturesState({ skipLocalStorage: isFromDismiss || isExitCleanup });
  syncDismissAllButton();
  const targetPixelW = Math.max(1, Math.round(viewportWidth * currentDpr));
  const targetPixelH = Math.max(1, Math.round(viewportHeight * currentDpr));
  if (sizeChanged || canvas.width !== targetPixelW || canvas.height !== targetPixelH) {
    resizeCanvas();
  }
  if (!isSceneEmpty()) {
    startLoop();
  }
}

function positionPopoverAboveButton(popoverEl, anchorBtn) {
  const dockEl = mainPanelDock || document.getElementById('main-panel-dock');
  if (!popoverEl || !anchorBtn || !dockEl) return;

  const dockRect = dockEl.getBoundingClientRect();
  const btnRect = anchorBtn.getBoundingClientRect();
  const popW = popoverEl.offsetWidth || 210;
  const btnCenterInDock = (btnRect.left - dockRect.left) + btnRect.width * 0.5;

  const minLeft = 8;
  const maxLeft = Math.max(minLeft, dockRect.width - popW - 8);
  const desiredLeft = btnCenterInDock - popW * 0.5;
  const clampedLeft = Math.max(minLeft, Math.min(maxLeft, desiredLeft));

  popoverEl.style.setProperty('--popover-left', `${Math.round(clampedLeft)}px`);
  const arrowLeft = Math.max(14, Math.min(popW - 16, btnCenterInDock - clampedLeft - 4));
  popoverEl.style.setProperty('--arrow-left', `${Math.round(arrowLeft)}px`);
}

function refreshPanelRectsCache() {
  const rects = [];
  const pushRect = (el) => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      rects.push(r);
    }
  };

  pushRect(panelWrap);
  if (!isPanelCollapsed && openMenu === 'spiders') {
    pushRect(spidersMenu);
  }
  if (!isPanelCollapsed && openMenu === 'creatures') {
    pushRect(creaturesMenu);
  }
  cachedPanelRects = rects;
}

function syncUI() {
  const dict = I18N[currentLang] || I18N.uk;
  const toggleLabel = isPanelCollapsed ? dict.expandPanel : dict.collapsePanel;
  panelWrap.classList.toggle('collapsed', isPanelCollapsed);
  btnTogglePanel.textContent = isPanelCollapsed ? '‹' : '›';
  btnTogglePanel.title = toggleLabel;
  btnTogglePanel.setAttribute('aria-label', toggleLabel);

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

  syncSteppers();
  syncMenuCountBadges();
  syncNymphMorphDiamonds();
  refreshPanelRectsCache();
}

function applyCanvasDprTransform() {
  ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
}

function resizeCanvas() {
  const size = getViewportSize();
  viewportWidth = size.width;
  viewportHeight = size.height;
  currentDpr = 1;

  const targetPixelW = Math.max(1, Math.round(viewportWidth * currentDpr));
  const targetPixelH = Math.max(1, Math.round(viewportHeight * currentDpr));
  if (canvas.width !== targetPixelW) canvas.width = targetPixelW;
  if (canvas.height !== targetPixelH) canvas.height = targetPixelH;
  staticMarksDirty = true;

  applyCanvasDprTransform();

  if (watcherEvent.phase !== 'idle') {
    const padX = Math.min(90, viewportWidth * 0.15);
    const padY = Math.min(80, viewportHeight * 0.15);
    watcherEvent.x = clampVal(watcherEvent.x, padX, Math.max(padX + 10, viewportWidth - padX));
    watcherEvent.y = clampVal(watcherEvent.y, padY, Math.max(padY + 10, viewportHeight - padY));
    if (watcherEvent.holeMark) {
      watcherEvent.holeMark.x = watcherEvent.x;
      watcherEvent.holeMark.y = watcherEvent.y;
    }
  }

  if (constellationEvent.phase !== 'idle') {
    const padX = Math.min(110, viewportWidth * 0.16);
    const padY = Math.min(100, viewportHeight * 0.16);
    constellationEvent.x = clampVal(constellationEvent.x, padX, Math.max(padX + 10, viewportWidth - padX));
    constellationEvent.y = clampVal(constellationEvent.y, padY, Math.max(padY + 10, viewportHeight - padY));
  }

  if (spiderEvent.phase !== 'idle') {
    const maxX = Math.max(70, viewportWidth - 60);
    const maxY = Math.max(70, viewportHeight - 60);
    spiderEvent.centerX = clampVal(spiderEvent.centerX, 60, maxX);
    spiderEvent.centerY = clampVal(spiderEvent.centerY, 60, maxY);
    if (spiderEvent.gentlePos) {
      spiderEvent.gentlePos.x = clampVal(spiderEvent.gentlePos.x, 60, maxX);
      spiderEvent.gentlePos.y = clampVal(spiderEvent.gentlePos.y, 60, maxY);
    }
    if (spiderEvent.acidPos) {
      spiderEvent.acidPos.x = clampVal(spiderEvent.acidPos.x, 60, maxX);
      spiderEvent.acidPos.y = clampVal(spiderEvent.acidPos.y, 60, maxY);
    }
    if (spiderEvent.gentleAnchor) {
      spiderEvent.gentleAnchor.x = clampVal(spiderEvent.gentleAnchor.x, 60, maxX);
      spiderEvent.gentleAnchor.y = clampVal(spiderEvent.gentleAnchor.y, 60, maxY);
    }
    if (spiderEvent.acidAnchor) {
      spiderEvent.acidAnchor.x = clampVal(spiderEvent.acidAnchor.x, 60, maxX);
      spiderEvent.acidAnchor.y = clampVal(spiderEvent.acidAnchor.y, 60, maxY);
    }
  }

  if (activeSceneSlot.phase === 'active') {
    const maxX = Math.max(70, viewportWidth - 56);
    const maxY = Math.max(70, viewportHeight - 56);
    activeSceneSlot.focusX = clampVal(activeSceneSlot.focusX, 56, maxX);
    activeSceneSlot.focusY = clampVal(activeSceneSlot.focusY, 56, maxY);
    activeSceneSlot.mothTargetX = clampVal(activeSceneSlot.mothTargetX, 56, maxX);
    activeSceneSlot.mothTargetY = clampVal(activeSceneSlot.mothTargetY, 56, maxY);
    activeSceneSlot.mantisSpotX = clampVal(activeSceneSlot.mantisSpotX, 70, Math.max(76, viewportWidth - 70));
    activeSceneSlot.mantisSpotY = clampVal(activeSceneSlot.mantisSpotY, 70, Math.max(76, viewportHeight - 70));
    activeSceneSlot.centipedeTargetX = clampVal(activeSceneSlot.centipedeTargetX, 64, maxX);
    activeSceneSlot.centipedeTargetY = clampVal(activeSceneSlot.centipedeTargetY, 64, maxY);
    activeSceneSlot.beetleTargetX = clampVal(activeSceneSlot.beetleTargetX, 75, Math.max(85, viewportWidth - 75));
    activeSceneSlot.beetleTargetY = clampVal(viewportHeight - 46, 80, Math.max(84, viewportHeight - 34));
    activeSceneSlot.acidPassX = clampVal(activeSceneSlot.acidPassX, 70, Math.max(76, viewportWidth - 70));
    activeSceneSlot.acidPassY = clampVal(activeSceneSlot.acidPassY, 70, Math.max(76, viewportHeight - 70));
    activeSceneSlot.echoRicochetX = clampVal(activeSceneSlot.echoRicochetX, 75, Math.max(85, viewportWidth - 75));
    activeSceneSlot.echoRicochetY = clampVal(activeSceneSlot.echoRicochetY, 75, Math.max(85, viewportHeight - 75));
  }

  for (const c of activeCreatures) {
    if (c && typeof c.resize === 'function') {
      c.resize(viewportWidth, viewportHeight);
    }
  }
  echoMoth.resize(viewportWidth, viewportHeight);
  refreshPanelRectsCache();
}

function traceWatcherJaggedPath(targetCtx, mark, scaleMul) {
  targetCtx.beginPath();
  const pts = mark.points;
  for (let idx = 0; idx < pts.length; idx += 1) {
    const pt = pts[idx];
    let vScale = scaleMul;
    if (mark.isHealing) {
      const h = clampVal(pt.healAmount ?? 0, 0, 1);
      const smoothH = h * h * (3 - 2 * h);
      vScale *= (1 - smoothH);
    }
    const px = pt.x * vScale;
    const py = pt.y * vScale;
    if (idx === 0) {
      targetCtx.moveTo(px, py);
    } else {
      targetCtx.lineTo(px, py);
    }
  }
  targetCtx.closePath();
}

function traceAlmondPath(targetCtx, rx, ry) {
  targetCtx.beginPath();
  targetCtx.moveTo(-rx, 0);
  targetCtx.quadraticCurveTo(0, -ry * 1.42, rx, 0);
  targetCtx.quadraticCurveTo(0, ry * 1.42, -rx, 0);
  targetCtx.closePath();
}

function drawWatcherHole(mark) {
  const open = clampVal(mark.openProgress ?? 0, 0, 1);
  if (open <= 0.01 || !Array.isArray(mark.points) || mark.points.length < 3) return;

  const smoothOpen = open * open * (3 - 2 * open);

  ctx.save();
  ctx.translate(mark.x, mark.y);
  ctx.rotate(mark.angle || 0);

  const tearFactor = mark.isHealing
    ? clampVal(1 - (mark.healElapsed || 0) * 2.4, 0, 1)
    : 1;
  if (Array.isArray(mark.tears) && smoothOpen > 0.3 && tearFactor > 0.02) {
    ctx.strokeStyle = `rgba(12, 12, 18, ${0.85 * tearFactor})`;
    for (let i = 0; i < mark.tears.length; i += 1) {
      const t = mark.tears[i];
      const tx2 = t.x1 + (t.x2 - t.x1) * tearFactor;
      const ty2 = t.y1 + (t.y2 - t.y1) * tearFactor;
      ctx.lineWidth = t.width;
      ctx.beginPath();
      ctx.moveTo(t.x1 * smoothOpen, t.y1 * smoothOpen);
      ctx.lineTo(tx2 * smoothOpen, ty2 * smoothOpen);
      ctx.stroke();
    }
  }

  traceWatcherJaggedPath(ctx, mark, smoothOpen);
  ctx.fillStyle = 'rgba(6, 6, 8, 0.96)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(28, 28, 36, 0.95)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const reveal = clampVal(mark.eyeReveal ?? 0, 0, 1);
  if (reveal > 0.01 && !mark.isHealing && Array.isArray(mark.eyes) && mark.eyes.length > 0) {
    ctx.save();
    traceWatcherJaggedPath(ctx, mark, smoothOpen * 0.95);
    ctx.clip();

    for (let eIdx = 0; eIdx < mark.eyes.length; eIdx += 1) {
      const eye = mark.eyes[eIdx];
      const localReveal = clampVal((reveal - eye.appearDelay) / Math.max(0.15, 1 - eye.appearDelay), 0, 1);
      const closeFactor = 1 - clampVal(eye.closeAmount ?? 0, 0, 1);
      const effectiveReveal = localReveal * closeFactor;
      if (effectiveReveal <= 0.01) continue;

      const smoothReveal = effectiveReveal * effectiveReveal * (3 - 2 * effectiveReveal);
      const driftX = Math.sin(eye.driftPhase) * eye.driftAmpX;
      const driftY = Math.cos(eye.driftPhase * 0.82) * eye.driftAmpY;
      const ex = (eye.baseOx + driftX) * smoothOpen;
      const ey = (eye.baseOy + driftY + (1 - smoothReveal) * 3.5) * smoothOpen;

      let blinkFactor = 1;
      if (eye.blinking) {
        const bT = clampVal(eye.blinkElapsed / Math.max(0.05, eye.blinkDuration), 0, 1);
        blinkFactor = 1 - Math.sin(bT * Math.PI);
      }

      const openness = clampVal(smoothReveal * blinkFactor, 0.02, 1);
      const rx = eye.rx * (0.86 + 0.14 * smoothReveal);
      const ry = eye.ry * openness;

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(eye.tilt);

      const glowR = rx * 2.55;
      const glowSprite = getConstellationGlowSprite(49 + eye.hueShift);
      if (glowSprite) {
        const prevAlpha = ctx.globalAlpha;
        ctx.globalAlpha = clampVal(0.38 * smoothReveal * openness, 0, 0.45);
        ctx.drawImage(glowSprite, -glowR, -glowR, glowR * 2, glowR * 2);
        ctx.globalAlpha = prevAlpha;
      }

      traceAlmondPath(ctx, rx, ry);
      const irisKey = `${Math.round(eye.lookX * 16)}_${Math.round(eye.lookY * 16)}_${Math.round(rx * 4)}_${Math.round(ry * 4)}_${Math.round(smoothReveal * 20)}`;
      if (eye._irisGradKey !== irisKey || !eye._irisGrad) {
        const irisGrad = ctx.createRadialGradient(
          eye.lookX * rx * 0.24,
          eye.lookY * ry * 0.22,
          0.8,
          0,
          0,
          rx * 1.06
        );
        irisGrad.addColorStop(0, `hsla(${56 + eye.hueShift}, 100%, 78%, ${0.99 * smoothReveal})`);
        irisGrad.addColorStop(0.52, `hsla(${48 + eye.hueShift}, 98%, 56%, ${0.98 * smoothReveal})`);
        irisGrad.addColorStop(0.86, `hsla(${37 + eye.hueShift}, 90%, 35%, ${0.95 * smoothReveal})`);
        irisGrad.addColorStop(1, `hsla(${28 + eye.hueShift}, 76%, 16%, ${0.94 * smoothReveal})`);
        eye._irisGrad = irisGrad;
        eye._irisGradKey = irisKey;
      }
      ctx.fillStyle = eye._irisGrad;
      ctx.fill();

      if (openness > 0.14) {
        ctx.save();
        traceAlmondPath(ctx, rx, ry);
        ctx.clip();

        const px = eye.lookX * rx * 0.42;
        const py = eye.lookY * ry * 0.34;
        const pupilRx = rx * 0.23;
        const pupilRy = Math.min(ry * 0.94, eye.ry * 0.82);

        ctx.strokeStyle = `hsla(${56 + eye.hueShift}, 100%, 86%, ${0.65 * smoothReveal})`;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.ellipse(px, py, pupilRx + 1.25, pupilRy + 0.9, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = `rgba(4, 3, 7, ${0.99 * smoothReveal})`;
        ctx.beginPath();
        ctx.ellipse(px, py, pupilRx, pupilRy, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(255, 254, 236, ${0.92 * smoothReveal * openness})`;
        ctx.beginPath();
        ctx.arc(px - pupilRx * 0.65, py - pupilRy * 0.35, 1.45, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(255, 248, 212, ${0.58 * smoothReveal * openness})`;
        ctx.beginPath();
        ctx.arc(px + pupilRx * 0.55, py + pupilRy * 0.38, 0.72, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      traceAlmondPath(ctx, rx, ry);
      ctx.strokeStyle = `rgba(6, 5, 10, ${0.96 * smoothReveal})`;
      ctx.lineWidth = 1.45;
      ctx.stroke();

      ctx.restore();
    }

    const depthR = Math.max(mark.baseRx, mark.baseRy) * smoothOpen;
    if (!mark._depthGrad || Math.abs((mark._depthGradR || 0) - depthR) > 1.5) {
      const depthGrad = ctx.createRadialGradient(0, 0, depthR * 0.42, 0, 0, depthR * 1.08);
      depthGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      depthGrad.addColorStop(0.78, 'rgba(3, 3, 6, 0.32)');
      depthGrad.addColorStop(1, 'rgba(3, 3, 6, 0.94)');
      mark._depthGrad = depthGrad;
      mark._depthGradR = depthR;
    }
    ctx.fillStyle = mark._depthGrad;
    ctx.beginPath();
    ctx.arc(0, 0, depthR * 1.12, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  ctx.restore();
}

function drawSingleDamageMark(targetCtx, mark) {
  const scale = 1.45;
  targetCtx.save();
  targetCtx.translate(mark.x, mark.y);
  targetCtx.rotate(mark.angle);
  targetCtx.scale(scale, scale);

  if (mark.shape === 'slit') {
    const h = mark.healing ? clampVal(mark.healProgress || 0, 0, 1) : 0;
    const smoothH = h * h * (3 - 2 * h);
    const lenScale = 1 - smoothH;
    const thickScale = 1 - clampVal(smoothH * 1.25, 0, 1);
    if (lenScale > 0.02) {
      const halfLen = mark.len * 0.52 * lenScale;
      const halfThick = Math.max(0.4, Math.max(2.6, mark.r * 0.34) * thickScale);

      targetCtx.fillStyle = 'rgba(6, 6, 8, 0.94)';
      targetCtx.strokeStyle = 'rgba(28, 28, 36, 0.95)';
      targetCtx.lineWidth = 1.2;
      targetCtx.beginPath();
      targetCtx.moveTo(-halfLen, 0);
      targetCtx.quadraticCurveTo(0, -halfThick, halfLen, 0);
      targetCtx.quadraticCurveTo(0, halfThick, -halfLen, 0);
      targetCtx.closePath();
      targetCtx.fill();
      targetCtx.stroke();
    }
  } else if (Array.isArray(mark.points) && mark.points.length > 0) {
    targetCtx.fillStyle = 'rgba(6, 6, 8, 0.94)';
    targetCtx.strokeStyle = 'rgba(28, 28, 36, 0.95)';
    targetCtx.lineWidth = 1.2;
    targetCtx.beginPath();
    const pts = mark.points;
    for (let idx = 0; idx < pts.length; idx += 1) {
      const pt = pts[idx];
      let vScale = 1;
      if (mark.healing) {
        const localH = clampVal(
          ((mark.healProgress || 0) - (pt.healDelay || 0)) * (pt.healSpeed || 1),
          0,
          1
        );
        const smoothH = localH * localH * (3 - 2 * localH);
        vScale = 1 - smoothH;
      }
      const px = pt.x * vScale;
      const py = pt.y * vScale;
      if (idx === 0) {
        targetCtx.moveTo(px, py);
      } else {
        targetCtx.lineTo(px, py);
      }
    }
    targetCtx.closePath();
    targetCtx.fill();
    targetCtx.stroke();
  }

  targetCtx.restore();
}

function drawDamageMarks() {
  if (damageMarks.length === 0) {
    lastStaticMarksCount = 0;
    staticMarksDirty = false;
    if (staticMarksCanvas && (staticMarksCanvas.width > 1 || staticMarksCanvas.height > 1)) {
      staticMarksCanvas.width = 1;
      staticMarksCanvas.height = 1;
    }
    return;
  }

  let staticCount = 0;
  let hasUncachedStatic = false;
  for (let i = 0; i < damageMarks.length; i += 1) {
    const m = damageMarks[i];
    if (m && m.shape !== 'watcher_hole' && !m.healing) {
      staticCount += 1;
      if (!m._cachedStatic) hasUncachedStatic = true;
    }
  }

  if (staticCount !== lastStaticMarksCount || hasUncachedStatic) {
    staticMarksDirty = true;
  }

  if (staticCount >= STATIC_MARKS_CACHE_THRESHOLD) {
    if (staticMarksDirty) {
      if (!staticMarksCanvas) {
        staticMarksCanvas = document.createElement('canvas');
        staticMarksCtx = staticMarksCanvas.getContext('2d');
      }
      if (staticMarksCanvas.width !== canvas.width) staticMarksCanvas.width = canvas.width;
      if (staticMarksCanvas.height !== canvas.height) staticMarksCanvas.height = canvas.height;

      staticMarksCtx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
      staticMarksCtx.clearRect(0, 0, viewportWidth, viewportHeight);
      staticMarksCtx.save();
      staticMarksCtx.lineCap = 'round';
      staticMarksCtx.lineJoin = 'round';
      for (let i = 0; i < damageMarks.length; i += 1) {
        const m = damageMarks[i];
        if (m && m.shape !== 'watcher_hole' && !m.healing) {
          drawSingleDamageMark(staticMarksCtx, m);
          m._cachedStatic = true;
        }
      }
      staticMarksCtx.restore();
      staticMarksDirty = false;
      lastStaticMarksCount = staticCount;
    }

    ctx.drawImage(staticMarksCanvas, 0, 0, viewportWidth, viewportHeight);
  } else {
    lastStaticMarksCount = staticCount;
    staticMarksDirty = false;
    if (staticMarksCanvas && (staticMarksCanvas.width > 1 || staticMarksCanvas.height > 1)) {
      staticMarksCanvas.width = 1;
      staticMarksCanvas.height = 1;
    }
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < damageMarks.length; i += 1) {
    const mark = damageMarks[i];
    if (!mark) continue;
    if (mark.shape === 'watcher_hole') {
      drawWatcherHole(mark);
    } else if (mark.healing || staticCount < STATIC_MARKS_CACHE_THRESHOLD) {
      drawSingleDamageMark(ctx, mark);
    }
  }
  ctx.restore();
}

const DRAW_BODY_ONLY_OPTS = { skipWebs: true, skipCocoons: true };
const _gentleWebEnv = { cursorX: -9999, cursorY: -9999, vibration: 0, webPulses };
const _acidWebEnv = { cursorX: -9999, cursorY: -9999, tangledWebs: frameTangledWebs, webPulses };
const _layerBuckets = Array.from({ length: 11 }, () => []);

function drawCreatureBodyOnly(creature) {
  if (!creature || typeof creature.draw !== 'function') return;
  ctx.save();
  creature.draw(ctx, DRAW_BODY_ONLY_OPTS);
  ctx.restore();
}

function getCreatureRenderLayer(c) {
  if (!c) return -1;
  if (c.id === 'stag_beetle') {
    const isFlying =
      (c.flightHeight || 0) > 0.12 ||
      c.state === 'wing_rush' ||
      c.state === 'return_bottom' ||
      c.state === 'cleanup_exit_fly';
    return isFlying ? 8 : 0;
  }
  if (c.id === 'dragonfly') {
    // При приземлении/ползании — сразу после Ліквідатора (1); в полёте — над всеми (9)
    return typeof c.isGroundedLayer === 'function' && c.isGroundedLayer() ? 1 : 9;
  }
  if (c.id === 'spider' || c.id === 'realistic_spider') return 2;
  if (c.id === 'stick_insect') {
    const isDeepHidden =
      (c.state === 'deep_hide' && !c.deepHideAligning) ||
      (c.deepHideBlend || 0) > 0.35;
    return isDeepHidden ? -1 : 3;
  }
  if (c.id === 'mantis') return 4;
  if (c.id === 'light_centipede') {
    const isCoiled =
      c.state === 'coiling' ||
      c.state === 'coiled' ||
      (c.coilBlend || 0) > 0.35;
    return isCoiled ? -1 : 5;
  }
  if (c.id === 'moth') {
    if (c.isCaught) return 3;
    if (c.state === 'cocooned' || c.tangledInWeb) {
      return -1;
    }
    if (c.crystalPerch) {
      return c.crystalPerch.phase === 'perch' ? 4 : 6;
    }
    if (c.state === 'piercing' || (c.wingFold || 0) > 0.55) {
      return -1;
    }
    return 6;
  }
  if (c.id === 'firefly') {
    return c.isTangled ? -1 : 7;
  }
  return 2;
}

function render() {
  applyCanvasDprTransform();
  ctx.clearRect(0, 0, viewportWidth, viewportHeight);
  drawDamageMarks();

  const showGentle = chkGentleSpider.checked || isGentleSpiderLeaving();
  const showAcid = chkAcidSpider.checked || isAcidSpiderLeaving();

  const tangledWebs = frameTangledWebs;
  tangledWebs.clear();
  for (let i = 0; i < activeCreatures.length; i += 1) {
    const c = activeCreatures[i];
    if (!c) continue;
    if (c.id === 'moth' && c.tangledInWeb) {
      tangledWebs.add(c.tangledInWeb);
    } else if (c.id === 'firefly' && c.isTangled && c.tangledWebRef) {
      tangledWebs.add(c.tangledWebRef);
    }
  }

  if (showGentle && typeof gentleSpider.drawWeb === 'function') {
    _gentleWebEnv.cursorX = cursorX;
    _gentleWebEnv.cursorY = cursorY;
    _gentleWebEnv.vibration = tangledWebs.has(gentleSpider.customWeb) ? 1 : 0;
    gentleSpider.drawWeb(ctx, _gentleWebEnv);
  }
  if (showAcid) {
    if (typeof acidSpider.drawWeb === 'function') {
      _acidWebEnv.cursorX = cursorX;
      _acidWebEnv.cursorY = cursorY;
      acidSpider.drawWeb(ctx, _acidWebEnv);
    }
    if (typeof acidSpider.drawCocoonsAndWebs === 'function') {
      acidSpider.drawCocoonsAndWebs(ctx);
    }
  }

  drawSpiderSharedThread();
  drawWebDebris(ctx);

  for (let b = 0; b < _layerBuckets.length; b += 1) {
    _layerBuckets[b].length = 0;
  }
  for (let i = 0; i < activeCreatures.length; i += 1) {
    const c = activeCreatures[i];
    if (!c) continue;
    const layerIdx = clampVal(getCreatureRenderLayer(c) + 1, 0, 10);
    _layerBuckets[layerIdx].push(c);
  }

  for (let layer = -1; layer <= 9; layer += 1) {
    if (layer === 7) {
      drawCozySceneAccent();
      drawConstellationGlow();
    }
    const bucket = _layerBuckets[layer + 1];
    for (let i = 0; i < bucket.length; i += 1) {
      drawCreatureBodyOnly(bucket[i]);
    }
    if (layer === 6 && (echoMoth.isActive() || echoMoth.pollen.length > 0)) {
      echoMoth.draw(ctx);
    }
    if (layer === 2) {
      drawSpiderDanceHearts();
    }
  }
  if (nymphDragonfly && !nymphDragonfly.exitComplete && nymphDragonfly.paletteBlend > 0.02) {
    nymphDragonfly.drawPaletteRing(ctx);
  }
}

function isPointInPanel(px, py) {
  for (let i = 0; i < cachedPanelRects.length; i += 1) {
    const r = cachedPanelRects[i];
    if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) {
      return true;
    }
  }
  return false;
}

function isAnyCreatureNear(px, py) {
  if (echoMoth && typeof echoMoth.isPointNear === 'function' && echoMoth.isPointNear(px, py)) {
    return true;
  }
  for (let i = 0; i < activeCreatures.length; i += 1) {
    const c = activeCreatures[i];
    if (c && typeof c.isPointNear === 'function' && c.isPointNear(px, py)) {
      return true;
    }
  }
  return false;
}

let ignoreMouseTimeout = null;
let enterCreatureMouseTimeout = null;

function setInteractiveZone(active) {
  if (isInteractiveZone === active) return;
  isInteractiveZone = active;
  ipcRenderer.send('set-ignore-mouse', !active);
}

function updateMousePassthrough(px, py) {
  const onPanel = isPointInPanel(px, py);
  const nymphPaletteOpen = Boolean(
    chkDragonfly &&
    chkDragonfly.checked &&
    nymphDragonfly &&
    !nymphDragonfly.exitComplete &&
    nymphDragonfly.paletteOpen
  );
  const canHitCreatures = !isLoopPaused() && (activeCreatures.length > 0 || echoMoth.isActive());
  const onCreature = !onPanel && !nymphPaletteOpen && canHitCreatures && isAnyCreatureNear(px, py);

  if (onPanel || nymphPaletteOpen) {
    if (ignoreMouseTimeout !== null) {
      clearTimeout(ignoreMouseTimeout);
      ignoreMouseTimeout = null;
    }
    if (enterCreatureMouseTimeout !== null) {
      clearTimeout(enterCreatureMouseTimeout);
      enterCreatureMouseTimeout = null;
    }
    setInteractiveZone(true);
    return;
  }

  if (onCreature) {
    if (ignoreMouseTimeout !== null) {
      clearTimeout(ignoreMouseTimeout);
      ignoreMouseTimeout = null;
    }
    if (!isInteractiveZone && enterCreatureMouseTimeout === null) {
      enterCreatureMouseTimeout = setTimeout(() => {
        enterCreatureMouseTimeout = null;
        setInteractiveZone(true);
      }, 110);
    }
    return;
  }

  if (enterCreatureMouseTimeout !== null) {
    clearTimeout(enterCreatureMouseTimeout);
    enterCreatureMouseTimeout = null;
  }

  if (isInteractiveZone && ignoreMouseTimeout === null) {
    ignoreMouseTimeout = setTimeout(() => {
      ignoreMouseTimeout = null;
      setInteractiveZone(false);
    }, 450);
  }
}

function clearCursorPosition() {
  cursorX = -9999;
  cursorY = -9999;
  updateMousePassthrough(cursorX, cursorY);
}

let isPowerPaused = false;
let isUserPaused = false;
let isOnBattery = false;
let isInLoopTick = false;

function isLoopPaused() {
  return isPowerPaused || isUserPaused;
}

function isLoopRunning() {
  return rafId !== null || frameTimerId !== null;
}

function getCurrentFrameIntervalMs() {
  const idleInterval = isOnBattery ? BATTERY_IDLE_FRAME_INTERVAL_MS : IDLE_FRAME_INTERVAL_MS;
  return FRAME_INTERVAL_MS + (idleInterval - FRAME_INTERVAL_MS) * idleBlend;
}

function scheduleNextTick(currentIntervalMs, now) {
  if (isLoopRunning() || document.hidden || isLoopPaused() || isSceneEmpty()) {
    return;
  }
  const nextDueMs = lastRenderTimestamp === 0 ? now : lastRenderTimestamp + currentIntervalMs;
  const remainingMs = nextDueMs - now;
  // На Windows системный таймер имеет шаг ~15.6 мс, поэтому используем setTimeout-сон
  // только при большом остатке времени (idle/батарея) с запасом 22 мс, чтобы не пропускать VSync на 30 FPS
  if (remainingMs > 28) {
    const sleepMs = Math.max(1, Math.floor(remainingMs - 22));
    frameTimerId = setTimeout(() => {
      frameTimerId = null;
      if (!document.hidden && !isLoopPaused() && !isSceneEmpty() && rafId === null) {
        rafId = requestAnimationFrame(loop);
      }
    }, sleepMs);
  } else {
    rafId = requestAnimationFrame(loop);
  }
}

function forceIgnoreMouse() {
  if (ignoreMouseTimeout !== null) {
    clearTimeout(ignoreMouseTimeout);
    ignoreMouseTimeout = null;
  }
  if (enterCreatureMouseTimeout !== null) {
    clearTimeout(enterCreatureMouseTimeout);
    enterCreatureMouseTimeout = null;
  }
  if (isInteractiveZone) {
    isInteractiveZone = false;
    ipcRenderer.send('set-ignore-mouse', true);
  }
}

function isSceneEmpty() {
  return (
    activeCreatures.length === 0 &&
    !echoMoth.isActive() &&
    echoMoth.pollen.length === 0 &&
    damageMarks.length === 0 &&
    !hasWebDebris() &&
    webPulses.length === 0 &&
    spiderEvent.hearts.length === 0 &&
    constellationEvent.phase === 'idle' &&
    watcherEvent.phase === 'idle' &&
    crystalHarmonyEvent.phase === 'idle' &&
    activeSceneSlot.phase === 'idle' &&
    mothLightEvent.phase === 'idle' &&
    mothPairEvent.phase === 'idle'
  );
}

function startLoop() {
  if (isInLoopTick || isLoopRunning() || document.hidden || isLoopPaused() || isSceneEmpty()) return;
  lastTimestamp = performance.now();
  lastRenderTimestamp = 0;
  rafId = requestAnimationFrame(loop);
}

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (frameTimerId !== null) {
    clearTimeout(frameTimerId);
    frameTimerId = null;
  }
}

function loop(now) {
  rafId = null;
  if (document.hidden || isLoopPaused()) return;

  const currentIntervalMs = getCurrentFrameIntervalMs();
  if (lastRenderTimestamp !== 0 && now - lastRenderTimestamp < currentIntervalMs - 1.5) {
    scheduleNextTick(currentIntervalMs, now);
    return;
  }
  const elapsed = now - lastRenderTimestamp;
  lastRenderTimestamp = (lastRenderTimestamp === 0 || elapsed > currentIntervalMs * 4)
    ? now
    : now - (elapsed % currentIntervalMs);

  const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
  lastTimestamp = now;
  isInLoopTick = true;
  try {

  if (cursorMoved) {
    cursorMoved = false;
    trackWebSwipe(cursorX, cursorY, now);
  }

  frameFireflies.length = 0;
  if (chkFirefly.checked) {
    const limit = Math.min(desiredFireflyCount, firefliesPool.length);
    for (let i = 0; i < limit; i += 1) {
      frameFireflies.push(firefliesPool[i]);
    }
  }
  frameMoths.length = 0;
  if (chkMoth.checked) {
    const limit = Math.min(desiredMothCount, mothsPool.length);
    for (let i = 0; i < limit; i += 1) {
      frameMoths.push(mothsPool[i]);
    }
  }
  frameStickInsects.length = 0;
  if (chkStickInsect.checked) {
    const limit = Math.min(desiredStickCount, stickInsectsPool.length);
    for (let i = 0; i < limit; i += 1) {
      const s = stickInsectsPool[i];
      if (s && !s.exitComplete && !s.isEntering && !s.isExiting) {
        frameStickInsects.push(s);
      }
    }
  }
  frameCentipedes.length = 0;
  if (chkCentipede.checked) {
    const limit = Math.min(desiredCentipedeCount, centipedesPool.length);
    for (let i = 0; i < limit; i += 1) {
      const p = centipedesPool[i];
      if (p && !p.exitComplete && !p.isExiting) {
        frameCentipedes.push(p);
      }
    }
  }
  frameStagBeetles.length = 0;
  if (chkStagBeetle.checked) {
    const limit = Math.min(desiredStagCount, stagBeetlesPool.length);
    for (let i = 0; i < limit; i += 1) {
      const b = stagBeetlesPool[i];
      if (b && !b.exitComplete && !b.isExiting) {
        frameStagBeetles.push(b);
      }
    }
  }

  const activeGentleSpider = (chkGentleSpider.checked || isGentleSpiderLeaving()) && !gentleSpider.exitComplete
    ? gentleSpider
    : null;
  const activeAcidSpider = (chkAcidSpider.checked || isAcidSpiderLeaving()) && !acidSpider.exitComplete
    ? acidSpider
    : null;
  collectCreatedWebs(
    chkGentleSpider.checked ? gentleSpider : null,
    chkAcidSpider.checked ? acidSpider : null,
    frameCreatedWebs
  );
  const ecosystemEvent = pollEcosystemEvent(now, frameMoths, activeAcidSpider);

  updateWatcherEvent(dt, frameMoths);
  updateDamageMarks(dt);
  updateConstellationEvent(dt, frameFireflies);
  const activeMantisForFrame = ((chkMantis && chkMantis.checked) || isCreatureLeaving(regentMantis)) && !regentMantis.exitComplete
    ? regentMantis
    : null;
  updateMothLightEvent(dt, frameMoths, frameFireflies);
  updateMothPairEvent(dt, frameMoths, activeAcidSpider, activeMantisForFrame, activeGentleSpider);
  updateCrystalHarmonyEvent(dt, frameStickInsects, frameFireflies, frameCentipedes);
  updateSpiderEvent(dt);
  updateIdleAndPulses(dt, now);
  updateAtmosphereColorLock(dt);
  updateCozyScene(
    dt,
    activeGentleSpider,
    activeAcidSpider,
    activeMantisForFrame,
    frameFireflies,
    frameMoths,
    frameStickInsects,
    frameCentipedes,
    frameStagBeetles,
    echoMoth.isActive() ? echoMoth : null
  );
  updateWebDebris(dt);

  frameContext.boundsWidth = viewportWidth;
  frameContext.boundsHeight = viewportHeight;
  frameContext.damageMarks = damageMarks;
  frameContext.gentleSpider = activeGentleSpider;
  frameContext.acidSpider = activeAcidSpider;
  frameContext.mantis = activeMantisForFrame;
  frameContext.dragonfly = ((chkDragonfly && chkDragonfly.checked) || isCreatureLeaving(nymphDragonfly)) && !nymphDragonfly.exitComplete
    ? nymphDragonfly
    : null;
  frameContext.ecosystemEvent = ecosystemEvent;
  frameContext.watcherEvent = watcherEvent.phase !== 'idle' ? watcherEvent : null;
  frameContext.constellationEvent = constellationEvent.phase !== 'idle' ? constellationEvent : null;
  frameContext.mothLightEvent = mothLightEvent;
  frameContext.mothPairEvent = mothPairEvent.phase !== 'idle' ? mothPairEvent : null;
  frameContext.echoMoth = echoMoth.isActive() ? echoMoth : null;
  frameContext.crystalHarmonyEvent = crystalHarmonyEvent.phase !== 'idle' ? crystalHarmonyEvent : null;
  frameContext.spiderEvent = spiderEvent.phase !== 'idle' ? spiderEvent : null;
  frameContext.cozyScene = activeSceneSlot.phase !== 'idle' ? activeSceneSlot : null;
  frameContext.sceneSlot = frameContext.cozyScene;
  frameContext.idleBlend = idleBlend;
  frameContext.isOnBattery = isOnBattery;
  frameContext.wakeCascadeId = wakeCascadeId;
  frameContext.postClearCalmTimer = postClearCalmTimer;
  frameContext.webPulses = webPulses;
  frameContext.onYellowNymphKaleidoscope = onYellowNymphKaleidoscope;
  frameContext.colorLock = atmosphereColorLock;
  frameContext.onNymphPaintTouch = onNymphPaintTouch;
  frameContext.onNymphInitialSweepDone = onNymphInitialSweepDone;

  for (let i = 0; i < activeCreatures.length; i += 1) {
    const c = activeCreatures[i];
    if (!c || typeof c.update !== 'function') continue;
    c.update(dt, cursorX, cursorY, viewportWidth, viewportHeight, frameContext);
  }
  echoMoth.update(dt, viewportWidth, viewportHeight, frameContext);

  let needsExitCleanup =
    (!chkGentleSpider.checked && gentleSpider.exitComplete && activeCreatures.includes(gentleSpider)) ||
    (!chkAcidSpider.checked && acidSpider.exitComplete && activeCreatures.includes(acidSpider));
  if (!needsExitCleanup) {
    for (let i = 0; i < activeCreatures.length; i += 1) {
      const c = activeCreatures[i];
      if (
        c &&
        c.exitComplete &&
        (c.id === 'moth' ||
          c.id === 'firefly' ||
          c.id === 'stick_insect' ||
          c.id === 'light_centipede' ||
          c.id === 'stag_beetle' ||
          c.id === 'mantis' ||
          c.id === 'dragonfly')
      ) {
        needsExitCleanup = true;
        break;
      }
    }
  }
  if (needsExitCleanup) {
    rebuildActiveCreatures({ isExitCleanup: true });
  }
  if (pendingDragonflyMorph && chkDragonfly && chkDragonfly.checked && nymphDragonfly && nymphDragonfly.exitComplete) {
    const nextMorph = pendingDragonflyMorph;
    pendingDragonflyMorph = null;
    nymphDragonfly.enterFromEdge(viewportWidth, viewportHeight, { morphKey: nextMorph, forceNewMorph: true });
    selectedDragonflyMorph = nextMorph;
    rebuildActiveCreatures();
    syncNymphMorphDiamonds();
  }

  render();
  if (
    cursorX > -5000 &&
    cursorY > -5000 &&
    (activeCreatures.length > 0 || echoMoth.isActive() || !isPanelCollapsed) &&
    now - lastLoopPassthroughMs >= 120
  ) {
    lastLoopPassthroughMs = now;
    updateMousePassthrough(cursorX, cursorY);
  }
  } finally {
    isInLoopTick = false;
  }
  if (isSceneEmpty()) {
    stopLoop();
    return;
  }
  scheduleNextTick(getCurrentFrameIntervalMs(), performance.now());
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopLoop();
    forceIgnoreMouse();
  } else {
    if (ignoreMouseTimeout !== null) {
      clearTimeout(ignoreMouseTimeout);
      ignoreMouseTimeout = null;
    }
    isInteractiveZone = false;
    requestAnimationFrame(() => {
      refreshPanelRectsCache();
      if (cursorX > -5000 && cursorY > -5000) {
        updateMousePassthrough(cursorX, cursorY);
      }
    });
    if (!isLoopPaused()) {
      startLoop();
    }
  }
});

ipcRenderer.on('app-power-pause', (_event, paused) => {
  isPowerPaused = Boolean(paused);
  if (isPowerPaused) {
    stopLoop();
    forceIgnoreMouse();
  } else {
    if (ignoreMouseTimeout !== null) {
      clearTimeout(ignoreMouseTimeout);
      ignoreMouseTimeout = null;
    }
    isInteractiveZone = false;
    lastUserActivityMs = performance.now();
    refreshPanelRectsCache();
    if (!document.hidden && !isUserPaused) {
      startLoop();
      if (cursorX > -5000 && cursorY > -5000) {
        updateMousePassthrough(cursorX, cursorY);
      }
    }
  }
});

ipcRenderer.on('app-user-pause', (_event, paused) => {
  isUserPaused = Boolean(paused);
  if (isUserPaused) {
    stopLoop();
    forceIgnoreMouse();
  } else {
    if (ignoreMouseTimeout !== null) {
      clearTimeout(ignoreMouseTimeout);
      ignoreMouseTimeout = null;
    }
    isInteractiveZone = false;
    lastUserActivityMs = performance.now();
    refreshPanelRectsCache();
    requestAnimationFrame(() => {
      refreshPanelRectsCache();
      if (cursorX > -5000 && cursorY > -5000) {
        updateMousePassthrough(cursorX, cursorY);
      }
    });
    if (!document.hidden && !isPowerPaused) {
      startLoop();
    }
  }
});

ipcRenderer.on('app-power-battery', (_event, onBattery) => {
  isOnBattery = Boolean(onBattery);
});

ipcRenderer.on('tray-clear-web', () => {
  if (btnClearWeb && !isLoopPaused()) {
    btnClearWeb.click();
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

panelWrap.addEventListener('transitionend', refreshPanelRectsCache);

let lastMouseHitTestMs = 0;

window.addEventListener('mousemove', (e) => {
  const now = performance.now();
  cursorX = e.clientX;
  cursorY = e.clientY;
  if (!isLoopPaused()) {
    lastUserActivityMs = now;
    cursorMoved = true;
  }
  if (isPowerPaused && !isUserPaused && !document.hidden) {
    isPowerPaused = false;
    startLoop();
  }
  const hitTestInterval = isLoopPaused() ? 90 : 45;
  if ((!isInteractiveZone || !isLoopRunning()) && now - lastMouseHitTestMs >= hitTestInterval) {
    lastMouseHitTestMs = now;
    updateMousePassthrough(cursorX, cursorY);
  }
});

function fillPoolSlice(pool, enabled, count, out) {
  out.length = 0;
  if (!enabled) return out;
  const limit = Math.min(count, pool.length);
  for (let i = 0; i < limit; i += 1) {
    out.push(pool[i]);
  }
  return out;
}

const _clickContext = {
  fireflies: frameFireflies,
  moths: frameMoths,
  stickInsects: frameStickInsects,
  centipedes: frameCentipedes,
  gentleSpider: null,
  acidSpider: null,
  createdWebs: frameCreatedWebs
};

const _cleanupContext = {
  gentleSpider: null,
  acidSpider: null,
  createdWebs: frameCreatedWebs,
  fireflies: frameFireflies,
  moths: frameMoths
};

const _conductCentipedesCtx = { centipedes: frameCentipedes };
const _cleanupBuckets = Array.from({ length: MAX_STAG_BEETLES }, () => []);

canvas.addEventListener('click', (e) => {
  const clickX = typeof e.clientX === 'number' ? e.clientX : cursorX;
  const clickY = typeof e.clientY === 'number' ? e.clientY : cursorY;
  cursorX = clickX;
  cursorY = clickY;
  lastUserActivityMs = performance.now();
  updateMousePassthrough(clickX, clickY);

  if (openMenu !== null) {
    openMenu = null;
    syncUI();
  }

  // Кольцо 5 кристалликов оттенков Німфы
  if (
    chkDragonfly &&
    chkDragonfly.checked &&
    nymphDragonfly &&
    !nymphDragonfly.exitComplete &&
    nymphDragonfly.paletteOpen
  ) {
    const shadeIdx = nymphDragonfly.hitTestPaletteCrystal(clickX, clickY);
    if (shadeIdx >= 0) {
      lastNymphBodyClickMs = -9999;
      startAtmospherePaintSweep(shadeIdx);
      updateMousePassthrough(clickX, clickY);
      return;
    }
    if (
      typeof nymphDragonfly.isPointNearBody === 'function' &&
      nymphDragonfly.isPointNearBody(clickX, clickY)
    ) {
      const clickNow = performance.now();
      if (clickNow - lastNymphBodyClickMs <= 380) {
        lastNymphBodyClickMs = -9999;
        if (typeof nymphDragonfly.togglePinnedStay === 'function') {
          nymphDragonfly.togglePinnedStay(viewportWidth, viewportHeight);
        }
        updateMousePassthrough(clickX, clickY);
        return;
      }
      // Повторный одиночный клик по Німфе снимает меню оттенков (и запоминает время для возможного двойного клика)
      lastNymphBodyClickMs = clickNow;
      nymphDragonfly.closePaletteAndResume();
      updateMousePassthrough(clickX, clickY);
      return;
    }
    // Клик вне Німфы — закрываем меню оттенков и пропускаем клик дальше к другим существам
    lastNymphBodyClickMs = -9999;
    nymphDragonfly.closePaletteAndResume();
    updateMousePassthrough(clickX, clickY);
  }

  if (echoMoth && typeof echoMoth.isPointNear === 'function' && echoMoth.isPointNear(clickX, clickY)) {
    const mantisActive = Boolean(
      chkMantis &&
      chkMantis.checked &&
      !regentMantis.exitComplete &&
      !regentMantis.isExiting &&
      typeof regentMantis.tryStartEchoConducting === 'function'
    );
    if (mantisActive) {
      regentMantis.tryStartEchoConducting({ echoMoth }, { force: true });
    } else if (typeof echoMoth.onClickedWithoutMantis === 'function') {
      echoMoth.onClickedWithoutMantis();
    }
    return;
  }

  const activeMoths = fillPoolSlice(mothsPool, chkMoth.checked, desiredMothCount, frameMoths);
  let nearestCreature = null;
  let nearestDist = Infinity;

  for (const c of activeCreatures) {
    if (!c || typeof c.isPointNear !== 'function') continue;
    let near = false;
    try {
      near = Boolean(c.isPointNear(clickX, clickY));
    } catch (_err) {
      near = false;
    }
    if (!near) continue;

    let d = typeof c.x === 'number' && typeof c.y === 'number'
      ? Math.hypot(clickX - c.x, clickY - c.y)
      : 0;
    if (c.id === 'stag_beetle' && typeof c.getHornWorldPos === 'function') {
      const hp = c.getHornWorldPos();
      d = Math.min(d, Math.hypot(clickX - hp.x, clickY - hp.y));
    }
    if (d < nearestDist) {
      nearestDist = d;
      nearestCreature = c;
    }
  }

  if (!nearestCreature) return;

  if (nearestCreature.id === 'moth') {
    if (typeof nearestCreature.toggleClicked === 'function') {
      nearestCreature.toggleClicked();
    }
    if (chkAcidSpider.checked && typeof acidSpider.attackMoth === 'function') {
      acidSpider.attackMoth(nearestCreature, true, activeMoths);
    } else if (
      !chkAcidSpider.checked &&
      acidSpider.exitComplete &&
      chkMantis &&
      chkMantis.checked &&
      !regentMantis.exitComplete &&
      typeof regentMantis.attackMoth === 'function'
    ) {
      regentMantis.attackMoth(nearestCreature);
    }
    return;
  }

  if (nearestCreature.id === 'firefly' && typeof nearestCreature.toggleClicked === 'function') {
    const isDancing = constellationEvent.participants.some((p) => p && p.firefly === nearestCreature);
    fillPoolSlice(firefliesPool, chkFirefly.checked, desiredFireflyCount, frameFireflies);
    nearestCreature.toggleClicked(frameFireflies);
    if (!isDancing && constellationEvent.phase !== 'idle') {
      const nextHue = nearestCreature.clickWaveHue ?? nearestCreature.hue;
      applyConstellationColorShift(nextHue);
    }
    return;
  }

  if (nearestCreature === nymphDragonfly && typeof nymphDragonfly.togglePinnedStay === 'function') {
    const clickNow = performance.now();
    if (clickNow - lastNymphBodyClickMs <= 380) {
      lastNymphBodyClickMs = -9999;
      nymphDragonfly.togglePinnedStay(viewportWidth, viewportHeight);
      updateMousePassthrough(clickX, clickY);
      return;
    }
    lastNymphBodyClickMs = clickNow;
  }

  if (typeof nearestCreature.toggleClicked === 'function') {
    const gSpider = chkGentleSpider.checked ? gentleSpider : null;
    const aSpider = chkAcidSpider.checked ? acidSpider : null;
    fillPoolSlice(firefliesPool, chkFirefly.checked, desiredFireflyCount, frameFireflies);
    fillPoolSlice(stickInsectsPool, chkStickInsect.checked, desiredStickCount, frameStickInsects);
    fillPoolSlice(centipedesPool, chkCentipede.checked, desiredCentipedeCount, frameCentipedes);
    collectCreatedWebs(gSpider, aSpider, frameCreatedWebs);
    _clickContext.gentleSpider = gSpider;
    _clickContext.acidSpider = aSpider;

    nearestCreature.toggleClicked(viewportWidth, viewportHeight, _clickContext);
    if (nearestCreature === nymphDragonfly) {
      updateMousePassthrough(clickX, clickY);
    }
    if (gentleSpider.predatorMode || acidSpider.isClicked) {
      cancelSpiderEvent(false);
      resetCozyScene(false);
    }
  }
});

function closeNymphPaletteIfOpen() {
  if (nymphDragonfly && nymphDragonfly.paletteOpen) {
    nymphDragonfly.closePaletteAndResume();
    lastNymphBodyClickMs = -9999;
    return true;
  }
  return false;
}

// Любой клик по элементам интерфейса вне холста (кнопки панели, чекбоксы и т.д.) снимает меню оттенков Німфы
document.addEventListener('mousedown', (e) => {
  if (e && e.target !== canvas && closeNymphPaletteIfOpen()) {
    updateMousePassthrough(cursorX, cursorY);
  }
}, true);

// Правый клик в пустоту при открытом меню оттенков также закрывает его
canvas.addEventListener('contextmenu', (e) => {
  if (closeNymphPaletteIfOpen()) {
    e.preventDefault();
    if (!isPointInPanel(cursorX, cursorY) && !isAnyCreatureNear(cursorX, cursorY)) {
      setInteractiveZone(false);
    }
  }
});

window.addEventListener('blur', () => {
  if (closeNymphPaletteIfOpen()) {
    forceIgnoreMouse();
  }
});

btnTogglePanel.addEventListener('click', (e) => {
  e.stopPropagation();
  closeNymphPaletteIfOpen();
  isPanelCollapsed = !isPanelCollapsed;
  if (isPanelCollapsed) {
    openMenu = null;
  }
  syncUI();
});

btnSpidersMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  if (isPanelCollapsed) return;
  closeNymphPaletteIfOpen();
  openMenu = openMenu === 'spiders' ? null : 'spiders';
  syncUI();
});

btnCreaturesMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  if (isPanelCollapsed) return;
  closeNymphPaletteIfOpen();
  openMenu = openMenu === 'creatures' ? null : 'creatures';
  syncUI();
});

chkGentleSpider.addEventListener('change', rebuildActiveCreatures);
chkAcidSpider.addEventListener('change', rebuildActiveCreatures);
if (chkMantis) {
  chkMantis.addEventListener('change', rebuildActiveCreatures);
}
if (chkDragonfly) {
  chkDragonfly.addEventListener('change', rebuildActiveCreatures);
}
for (let i = 0; i < nymphMorphButtons.length; i += 1) {
  const btn = nymphMorphButtons[i];
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const key = btn.getAttribute('data-morph');
    if (!key || VALID_NYMPH_MORPHS.indexOf(key) < 0) return;

    if (!chkDragonfly || !chkDragonfly.checked) {
      selectedDragonflyMorph = key;
      hasSavedDragonflyMorph = true;
      pendingDragonflyMorph = null;
      if (chkDragonfly) chkDragonfly.checked = true;
      rebuildActiveCreatures();
      syncNymphMorphDiamonds();
      return;
    }

    if (nymphDragonfly && !nymphDragonfly.exitComplete && !nymphDragonfly.isExiting && nymphDragonfly.morphKey === key && !pendingDragonflyMorph) {
      // Уже активна эта морфа — мягкий отклик, без случайного выключения
      nymphDragonfly.crystalFlash = 0.9;
      btn.classList.add('is-pulse');
      setTimeout(() => btn.classList.remove('is-pulse'), 320);
      return;
    }

    // Смена морфы: текущая плавно улетает, новая прилетает следом
    selectedDragonflyMorph = key;
    pendingDragonflyMorph = key;
    releaseAtmosphereColorLock(false);
    if (nymphDragonfly && !nymphDragonfly.exitComplete && !nymphDragonfly.isExiting) {
      nymphDragonfly.beginExitToEdge(viewportWidth, viewportHeight);
    }
    syncNymphMorphDiamonds();
    saveCreaturesState();
  });
}
chkFirefly.addEventListener('change', rebuildActiveCreatures);
chkMoth.addEventListener('change', rebuildActiveCreatures);
chkStickInsect.addEventListener('change', rebuildActiveCreatures);

btnFireflyMinus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (desiredFireflyCount > MIN_FIREFLIES) {
    desiredFireflyCount -= 1;
    rebuildActiveCreatures();
  } else if (chkFirefly.checked) {
    chkFirefly.checked = false;
    rebuildActiveCreatures();
  }
});

btnFireflyPlus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!chkFirefly.checked) {
    chkFirefly.checked = true;
    desiredFireflyCount = MIN_FIREFLIES;
    rebuildActiveCreatures();
  } else if (desiredFireflyCount < MAX_FIREFLIES) {
    desiredFireflyCount += 1;
    rebuildActiveCreatures();
  }
});

btnMothMinus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (desiredMothCount > 1) {
    desiredMothCount -= 1;
    rebuildActiveCreatures();
  } else if (chkMoth.checked) {
    chkMoth.checked = false;
    rebuildActiveCreatures();
  }
});

btnMothPlus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!chkMoth.checked) {
    chkMoth.checked = true;
    desiredMothCount = 1;
    rebuildActiveCreatures();
  } else if (desiredMothCount < MAX_MOTHS) {
    desiredMothCount += 1;
    rebuildActiveCreatures();
  }
});

btnStickMinus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (desiredStickCount > 1) {
    desiredStickCount -= 1;
    rebuildActiveCreatures();
  } else if (chkStickInsect.checked) {
    chkStickInsect.checked = false;
    rebuildActiveCreatures();
  }
});

btnStickPlus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!chkStickInsect.checked) {
    chkStickInsect.checked = true;
    desiredStickCount = 1;
    rebuildActiveCreatures();
  } else if (desiredStickCount < MAX_STICK_INSECTS) {
    desiredStickCount += 1;
    rebuildActiveCreatures();
  }
});

chkCentipede.addEventListener('change', rebuildActiveCreatures);

btnCentipedeMinus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (desiredCentipedeCount > 1) {
    desiredCentipedeCount -= 1;
    rebuildActiveCreatures();
  } else if (chkCentipede.checked) {
    chkCentipede.checked = false;
    rebuildActiveCreatures();
  }
});

btnCentipedePlus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!chkCentipede.checked) {
    chkCentipede.checked = true;
    desiredCentipedeCount = 1;
    rebuildActiveCreatures();
  } else if (desiredCentipedeCount < MAX_CENTIPEDES) {
    desiredCentipedeCount += 1;
    rebuildActiveCreatures();
  }
});

chkStagBeetle.addEventListener('change', rebuildActiveCreatures);

if (chkRememberCreatures) {
  chkRememberCreatures.addEventListener('change', () => {
    const enabled = Boolean(chkRememberCreatures.checked);
    try {
      localStorage.setItem(STORAGE_REMEMBER_KEY, enabled ? '1' : '0');
      if (!enabled) {
        localStorage.removeItem(STORAGE_STATE_KEY);
      }
    } catch (_e) {
      // ignore storage errors
    }
    if (enabled) {
      saveCreaturesState();
    }
  });
}

btnStagMinus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (desiredStagCount > 1) {
    desiredStagCount -= 1;
    rebuildActiveCreatures();
  } else if (chkStagBeetle.checked) {
    chkStagBeetle.checked = false;
    rebuildActiveCreatures();
  }
});

btnStagPlus.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!chkStagBeetle.checked) {
    chkStagBeetle.checked = true;
    desiredStagCount = 1;
    rebuildActiveCreatures();
  } else if (desiredStagCount < MAX_STAG_BEETLES) {
    desiredStagCount += 1;
    rebuildActiveCreatures();
  }
});

btnLang.addEventListener('click', (e) => {
  e.stopPropagation();
  currentLang = currentLang === 'uk' ? 'en' : 'uk';
  try {
    localStorage.setItem('desktop-creatures-lang', currentLang);
  } catch (_e) {
    // ignore storage errors
  }
  applyLanguage();
  syncUI();
});

btnClearWeb.addEventListener('click', () => {
  const size = getViewportSize();
  viewportWidth = size.width;
  viewportHeight = size.height;
  postClearCalmTimer = 35;

  // 1. Дыра «Наблюдателя» плавно закрывается, нырнувшая Эхо-моль перехватывается, а обычные дыры заживают
  cancelWatcherEvent(false);
  resetCozyScene(false);
  releaseAtmosphereColorLock(false);
  if (nymphDragonfly && typeof nymphDragonfly.resetForRandomOrClear === 'function') {
    nymphDragonfly.resetForRandomOrClear();
  }
  echoMoth.onLeafClearPressed();
  let marksChanged = false;
  for (let i = 0; i < damageMarks.length; i += 1) {
    const m = damageMarks[i];
    if (!m || m.isWatcherHole) continue;
    m.healing = true;
    m.healProgress = m.healProgress || 0;
    m.healDelay = randBetween(0, 0.85);
    m.healSpeed = randBetween(1.4, 2.5);
    marksChanged = true;
  }
  if (marksChanged) {
    staticMarksDirty = true;
  }

  // 1.5. Активируем градиентное свечение кристаллов у всех активных Кристалов
  if (chkStickInsect.checked) {
    const sharedCrystalHue = Math.floor(Math.random() * 360);
    const stickLimit = Math.min(desiredStickCount, stickInsectsPool.length);
    for (let i = 0; i < stickLimit; i += 1) {
      const stick = stickInsectsPool[i];
      if (stick && !stick.exitComplete && typeof stick.triggerCrystalGradient === 'function') {
        stick.triggerCrystalGradient((sharedCrystalHue + i * 28) % 360);
      }
    }
  }

  webPulses.length = 0;

  // 2. Собираем все кастомные и охотничьи паутины (включая зону домашней паутины Домовика)
  const activeGentle = (chkGentleSpider.checked || isGentleSpiderLeaving()) && !gentleSpider.exitComplete
    ? gentleSpider
    : null;
  const activeAcid = (chkAcidSpider.checked || isAcidSpiderLeaving()) && !acidSpider.exitComplete
    ? acidSpider
    : null;
  collectCreatedWebs(activeGentle, activeAcid, frameCreatedWebs);
  fillPoolSlice(firefliesPool, chkFirefly.checked, desiredFireflyCount, frameFireflies);
  fillPoolSlice(mothsPool, chkMoth.checked, desiredMothCount, frameMoths);
  _cleanupContext.gentleSpider = activeGentle;
  _cleanupContext.acidSpider = activeAcid;

  ensureStagBeetlesPool(1);
  const probeBeetle = stagBeetlesPool[0];
  const targetWebs = probeBeetle && typeof probeBeetle.collectActiveWebs === 'function'
    ? probeBeetle.collectActiveWebs(_cleanupContext, { includeHomeCornerZone: true })
    : [];

  // 2.5. Если паутин нет — запускаем редкое дирижирование Провідниками (повторный клик в процессе запустит полёт активного Ліквідатора)
  if (targetWebs.length === 0) {
    const canConductCentipedes = Boolean(
      chkMantis &&
      chkMantis.checked &&
      !regentMantis.exitComplete &&
      typeof regentMantis.tryStartCentipedeConducting === 'function' &&
      chkCentipede.checked
    );
    if (canConductCentipedes) {
      fillPoolSlice(centipedesPool, true, desiredCentipedeCount, frameCentipedes);
      const startedConduct = regentMantis.tryStartCentipedeConducting(
        _conductCentipedesCtx,
        viewportWidth,
        viewportHeight,
        { force: true }
      );
      if (startedConduct) {
        if (!isSceneEmpty()) {
          startLoop();
        }
        return;
      }
    }
  }

  // Если паутин нет и Ліквідатор выключен — незачем его поднимать
  if (targetWebs.length === 0 && !chkStagBeetle.checked) {
    return;
  }

  // 3. Определяем, какие Ліквідаторы летят на зачистку
  const useActiveBeetles = chkStagBeetle.checked;
  const sweepCount = useActiveBeetles
    ? desiredStagCount
    : Math.min(MAX_STAG_BEETLES, Math.max(1, Math.ceil(targetWebs.length / 2)));
  if (sweepCount <= 0) return;
  ensureStagBeetlesPool(sweepCount);

  for (let i = 0; i < sweepCount; i += 1) {
    _cleanupBuckets[i].length = 0;
  }
  for (let i = 0; i < targetWebs.length; i += 1) {
    _cleanupBuckets[i % sweepCount].push(targetWebs[i]);
  }

  for (let i = 0; i < sweepCount; i += 1) {
    const beetle = stagBeetlesPool[i];
    if (!beetle || typeof beetle.startCleanupSweep !== 'function') continue;
    if (!useActiveBeetles && _cleanupBuckets[i].length === 0) continue;
    const alreadyOnScreen = !beetle.exitComplete && (beetle.isExiting || beetle.cleanupSweepMode);
    beetle.startCleanupSweep(viewportWidth, viewportHeight, _cleanupContext, {
      webs: _cleanupBuckets[i],
      spawnFromEdge: !useActiveBeetles && !alreadyOnScreen,
      exitAfter: !useActiveBeetles
    });
  }

  if (!useActiveBeetles) {
    activeCreatures = buildActiveList();
    if (!isSceneEmpty()) {
      startLoop();
    }
  }
});

function randIntBetween(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function generateRandomCreatureMix() {
  const MIN_TOTAL_CREATURES = 6;
  const MAX_TARGET_CREATURES = 14;
  const current = {
    gentleSpider: chkGentleSpider.checked ? 1 : 0,
    acidSpider: chkAcidSpider.checked ? 1 : 0,
    mantis: chkMantis && chkMantis.checked ? 1 : 0,
    dragonfly: chkDragonfly && chkDragonfly.checked ? 1 : 0,
    firefly: chkFirefly.checked ? desiredFireflyCount : 0,
    moth: chkMoth.checked ? desiredMothCount : 0,
    stickInsect: chkStickInsect.checked ? desiredStickCount : 0,
    centipede: chkCentipede.checked ? desiredCentipedeCount : 0,
    stagBeetle: chkStagBeetle.checked ? desiredStagCount : 0
  };

  const speciesSpecs = [
    { key: 'gentleSpider', min: 1, max: 1, prefMin: 1, prefMax: 1 },
    { key: 'acidSpider', min: 1, max: 1, prefMin: 1, prefMax: 1 },
    { key: 'mantis', min: 1, max: 1, prefMin: 1, prefMax: 1 },
    { key: 'dragonfly', min: 1, max: 1, prefMin: 1, prefMax: 1 },
    { key: 'firefly', min: 1, max: MAX_FIREFLIES, prefMin: 2, prefMax: 8 },
    { key: 'moth', min: 1, max: MAX_MOTHS, prefMin: 1, prefMax: 4 },
    { key: 'stickInsect', min: 1, max: MAX_STICK_INSECTS, prefMin: 1, prefMax: 3 },
    { key: 'centipede', min: 1, max: MAX_CENTIPEDES, prefMin: 1, prefMax: 3 },
    { key: 'stagBeetle', min: 1, max: MAX_STAG_BEETLES, prefMin: 1, prefMax: 2 }
  ];

  let bestCandidate = null;
  let bestScore = -1;

  for (let attempt = 0; attempt < 16; attempt += 1) {
    const shuffled = speciesSpecs.slice();
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }

    const pickSpeciesCount = randIntBetween(3, 6);
    const chosen = {
      gentleSpider: 0,
      acidSpider: 0,
      mantis: 0,
      dragonfly: 0,
      firefly: 0,
      moth: 0,
      stickInsect: 0,
      centipede: 0,
      stagBeetle: 0
    };

    let total = 0;
    for (let i = 0; i < pickSpeciesCount; i += 1) {
      const sp = shuffled[i];
      const count = sp.max === 1 ? 1 : randIntBetween(sp.prefMin, sp.prefMax);
      chosen[sp.key] = count;
      total += count;
    }

    // Если случайно получилось меньше 6 существ — добираем существующими или добавляем ещё вид
    let guard = 0;
    while (total < MIN_TOTAL_CREATURES && guard < 30) {
      guard += 1;
      const expandable = speciesSpecs.filter((sp) => chosen[sp.key] > 0 && chosen[sp.key] < sp.max);
      if (expandable.length > 0 && Math.random() < 0.72) {
        const sp = expandable[Math.floor(Math.random() * expandable.length)];
        chosen[sp.key] += 1;
        total += 1;
      } else {
        const unused = speciesSpecs.filter((sp) => chosen[sp.key] === 0);
        if (unused.length === 0) break;
        const sp = unused[Math.floor(Math.random() * unused.length)];
        const addCount = sp.max === 1 ? 1 : randIntBetween(1, Math.min(sp.prefMax, MIN_TOTAL_CREATURES - total + 1));
        chosen[sp.key] = addCount;
        total += addCount;
      }
    }

    // Мягко ограничиваем верхнюю планку, чтобы набор оставался сбалансированным
    while (total > MAX_TARGET_CREATURES) {
      const reducible = speciesSpecs.filter((sp) => chosen[sp.key] > 1);
      if (reducible.length === 0) break;
      const sp = reducible[Math.floor(Math.random() * reducible.length)];
      chosen[sp.key] -= 1;
      total -= 1;
    }

    let toggledSpecies = 0;
    let countDelta = 0;
    for (let i = 0; i < speciesSpecs.length; i += 1) {
      const k = speciesSpecs[i].key;
      const prevOn = current[k] > 0;
      const nextOn = chosen[k] > 0;
      if (prevOn !== nextOn) toggledSpecies += 1;
      countDelta += Math.abs(chosen[k] - current[k]);
    }

    if (countDelta === 0) continue;

    const score = toggledSpecies * 3 + countDelta;
    if (score > bestScore) {
      bestScore = score;
      bestCandidate = chosen;
    }
    if (toggledSpecies >= 2 && countDelta >= 3) {
      break;
    }
  }

  return bestCandidate;
}

if (btnRandomCreatures) {
  btnRandomCreatures.addEventListener('click', (e) => {
    e.stopPropagation();
    const mix = generateRandomCreatureMix();
    if (!mix) return;

    chkGentleSpider.checked = mix.gentleSpider > 0;
    chkAcidSpider.checked = mix.acidSpider > 0;
    if (chkMantis) {
      chkMantis.checked = mix.mantis > 0;
    }
    if (chkDragonfly) {
      chkDragonfly.checked = mix.dragonfly > 0;
    }

    chkFirefly.checked = mix.firefly > 0;
    if (mix.firefly > 0) {
      desiredFireflyCount = clampVal(mix.firefly, MIN_FIREFLIES, MAX_FIREFLIES);
    }

    chkMoth.checked = mix.moth > 0;
    if (mix.moth > 0) {
      desiredMothCount = clampVal(mix.moth, 1, MAX_MOTHS);
    }

    chkStickInsect.checked = mix.stickInsect > 0;
    if (mix.stickInsect > 0) {
      desiredStickCount = clampVal(mix.stickInsect, 1, MAX_STICK_INSECTS);
    }

    chkCentipede.checked = mix.centipede > 0;
    if (mix.centipede > 0) {
      desiredCentipedeCount = clampVal(mix.centipede, 1, MAX_CENTIPEDES);
    }

    chkStagBeetle.checked = mix.stagBeetle > 0;
    if (mix.stagBeetle > 0) {
      desiredStagCount = clampVal(mix.stagBeetle, 1, MAX_STAG_BEETLES);
    }

    if (echoMoth && echoMoth.isActive()) {
      echoMoth.beginExitToEdge(viewportWidth, viewportHeight);
    }

    resetCozyScene(false);
    if (!chkDragonfly || !chkDragonfly.checked) {
      pendingDragonflyMorph = null;
      releaseAtmosphereColorLock(false);
    }
    if (nymphDragonfly && typeof nymphDragonfly.resetForRandomOrClear === 'function') {
      nymphDragonfly.resetForRandomOrClear();
    }
    activeCozyScene.settleDelay = COZY_SCENE_CONFIG.randomSettleDelaySec;
    activeCozyScene.cooldownTimer = randBetween(4.0, 8.0);

    rebuildActiveCreatures();
  });
}

if (btnDismissAll) {
  btnDismissAll.addEventListener('click', (e) => {
    e.stopPropagation();
    const creatureCheckboxes = [
      chkGentleSpider,
      chkAcidSpider,
      chkMantis,
      chkDragonfly,
      chkFirefly,
      chkMoth,
      chkStickInsect,
      chkCentipede,
      chkStagBeetle
    ];

    const hasAnyActive = creatureCheckboxes.some((chk) => Boolean(chk && chk.checked));

    if (hasAnyActive) {
      lastDismissedSnapshot = creatureCheckboxes.map((chk) => Boolean(chk && chk.checked));
      for (let i = 0; i < creatureCheckboxes.length; i += 1) {
        if (creatureCheckboxes[i]) {
          creatureCheckboxes[i].checked = false;
        }
      }
      if (echoMoth && echoMoth.isActive()) {
        echoMoth.beginExitToEdge(viewportWidth, viewportHeight);
      }
      pendingDragonflyMorph = null;
      releaseAtmosphereColorLock(false);
    } else if (Array.isArray(lastDismissedSnapshot)) {
      for (let i = 0; i < creatureCheckboxes.length; i += 1) {
        if (creatureCheckboxes[i]) {
          creatureCheckboxes[i].checked = Boolean(lastDismissedSnapshot[i]);
        }
      }
      lastDismissedSnapshot = null;
    } else if (echoMoth && echoMoth.isActive()) {
      echoMoth.beginExitToEdge(viewportWidth, viewportHeight);
      return;
    } else {
      return;
    }

    if (openMenu !== null) {
      openMenu = null;
      syncUI();
    }
    rebuildActiveCreatures({ fromDismissToggle: true });
  });
}

btnQuit.addEventListener('click', () => {
  ipcRenderer.send('quit-app');
});

function saveCreaturesState(options = {}) {
  const skipLocalStorage = Boolean(options && options.skipLocalStorage === true);
  const state = {
    gentleSpider: Boolean(chkGentleSpider.checked),
    acidSpider: Boolean(chkAcidSpider.checked),
    mantis: Boolean(chkMantis && chkMantis.checked),
    dragonfly: Boolean(chkDragonfly && chkDragonfly.checked),
    dragonflyMorph: selectedDragonflyMorph,
    firefly: Boolean(chkFirefly.checked),
    moth: Boolean(chkMoth.checked),
    stickInsect: Boolean(chkStickInsect.checked),
    centipede: Boolean(chkCentipede.checked),
    stagBeetle: Boolean(chkStagBeetle.checked),
    desiredFireflyCount,
    desiredMothCount,
    desiredStickCount,
    desiredCentipedeCount,
    desiredStagCount
  };
  ipcRenderer.send('save-creatures-state', state);

  if (!skipLocalStorage && chkRememberCreatures && chkRememberCreatures.checked) {
    try {
      localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(state));
    } catch (_e) {
      // ignore storage errors
    }
  }
}

function restoreCreaturesState() {
  let rememberEnabled = false;
  try {
    rememberEnabled = localStorage.getItem(STORAGE_REMEMBER_KEY) === '1';
  } catch (_e) {
    rememberEnabled = false;
  }
  if (chkRememberCreatures) {
    chkRememberCreatures.checked = rememberEnabled;
  }

  let saved = ipcRenderer.sendSync('get-creatures-state');
  if ((!saved || typeof saved !== 'object') && rememberEnabled) {
    try {
      const raw = localStorage.getItem(STORAGE_STATE_KEY);
      if (raw) {
        saved = JSON.parse(raw);
      }
    } catch (_e) {
      saved = null;
    }
  }
  if (!saved || typeof saved !== 'object') return;

  if (typeof saved.gentleSpider === 'boolean') chkGentleSpider.checked = saved.gentleSpider;
  if (typeof saved.acidSpider === 'boolean') chkAcidSpider.checked = saved.acidSpider;
  if (chkMantis && typeof saved.mantis === 'boolean') chkMantis.checked = saved.mantis;
  if (chkDragonfly && typeof saved.dragonfly === 'boolean') chkDragonfly.checked = saved.dragonfly;
  if (typeof saved.dragonflyMorph === 'string' && VALID_NYMPH_MORPHS.indexOf(saved.dragonflyMorph) >= 0) {
    selectedDragonflyMorph = saved.dragonflyMorph;
    hasSavedDragonflyMorph = true;
  }
  if (typeof saved.firefly === 'boolean') chkFirefly.checked = saved.firefly;
  if (typeof saved.moth === 'boolean') chkMoth.checked = saved.moth;
  if (typeof saved.stickInsect === 'boolean') chkStickInsect.checked = saved.stickInsect;
  if (typeof saved.centipede === 'boolean') chkCentipede.checked = saved.centipede;
  if (typeof saved.stagBeetle === 'boolean') chkStagBeetle.checked = saved.stagBeetle;

  if (typeof saved.desiredFireflyCount === 'number') {
    desiredFireflyCount = clampVal(Math.round(saved.desiredFireflyCount), MIN_FIREFLIES, MAX_FIREFLIES);
  }
  if (typeof saved.desiredMothCount === 'number') {
    desiredMothCount = clampVal(Math.round(saved.desiredMothCount), 1, MAX_MOTHS);
  }
  if (typeof saved.desiredStickCount === 'number') {
    desiredStickCount = clampVal(Math.round(saved.desiredStickCount), 1, MAX_STICK_INSECTS);
  }
  if (typeof saved.desiredCentipedeCount === 'number') {
    desiredCentipedeCount = clampVal(Math.round(saved.desiredCentipedeCount), 1, MAX_CENTIPEDES);
  }
  if (typeof saved.desiredStagCount === 'number') {
    desiredStagCount = clampVal(Math.round(saved.desiredStagCount), 1, MAX_STAG_BEETLES);
  }
}

applyLanguage();
restoreCreaturesState();
rebuildActiveCreatures();
syncUI();
startLoop();