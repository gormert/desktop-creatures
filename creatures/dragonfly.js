const {
  clamp,
  randomBetween,
  lerp,
  normalizeAngle,
  lerpHue,
  hslToString,
  solveJoint,
  getGlowSprite
} = require('./utils');

const MORPH_KEYS = ['red', 'yellow', 'green', 'blue', 'black'];

// 5 оттенков-кристалликов для каждой морфы («Регулятор цветовой атмосферы»)
const MORPH_SHADE_PALETTES = {
  red: [
    { key: 'rose', hue: 332, sat: 90, lit: 62, glowHue: 332, isDark: false, isWhite: false },
    { key: 'crimson', hue: 352, sat: 92, lit: 52, glowHue: 352, isDark: false, isWhite: false },
    { key: 'scarlet', hue: 6, sat: 94, lit: 50, glowHue: 6, isDark: false, isWhite: false },
    { key: 'coral', hue: 16, sat: 92, lit: 66, glowHue: 16, isDark: false, isWhite: false },
    { key: 'garnet', hue: 344, sat: 78, lit: 30, glowHue: 344, isDark: false, isWhite: false }
  ],
  yellow: [
    { key: 'white', hue: 48, sat: 8, lit: 95, glowHue: 48, isDark: false, isWhite: true },
    { key: 'lemon', hue: 64, sat: 94, lit: 66, glowHue: 64, isDark: false, isWhite: false },
    { key: 'sun', hue: 50, sat: 96, lit: 56, glowHue: 50, isDark: false, isWhite: false },
    { key: 'gold', hue: 40, sat: 94, lit: 50, glowHue: 40, isDark: false, isWhite: false },
    { key: 'honey', hue: 30, sat: 86, lit: 42, glowHue: 30, isDark: false, isWhite: false }
  ],
  green: [
    { key: 'lime', hue: 94, sat: 88, lit: 58, glowHue: 94, isDark: false, isWhite: false },
    { key: 'apple', hue: 126, sat: 82, lit: 50, glowHue: 126, isDark: false, isWhite: false },
    { key: 'emerald', hue: 152, sat: 84, lit: 46, glowHue: 152, isDark: false, isWhite: false },
    { key: 'mint', hue: 174, sat: 86, lit: 58, glowHue: 174, isDark: false, isWhite: false },
    { key: 'pine', hue: 146, sat: 64, lit: 28, glowHue: 146, isDark: false, isWhite: false }
  ],
  blue: [
    { key: 'ice', hue: 184, sat: 92, lit: 70, glowHue: 184, isDark: false, isWhite: false },
    { key: 'aqua', hue: 196, sat: 92, lit: 56, glowHue: 196, isDark: false, isWhite: false },
    { key: 'sky', hue: 210, sat: 90, lit: 54, glowHue: 210, isDark: false, isWhite: false },
    { key: 'cobalt', hue: 228, sat: 86, lit: 50, glowHue: 228, isDark: false, isWhite: false },
    { key: 'indigo', hue: 248, sat: 76, lit: 42, glowHue: 248, isDark: false, isWhite: false }
  ],
  black: [
    { key: 'obsidian', hue: 260, sat: 24, lit: 12, glowHue: 268, isDark: true, isWhite: false },
    { key: 'amethyst', hue: 280, sat: 72, lit: 34, glowHue: 280, isDark: true, isWhite: false },
    { key: 'sapphire', hue: 230, sat: 68, lit: 26, glowHue: 230, isDark: true, isWhite: false },
    { key: 'plum', hue: 320, sat: 68, lit: 30, glowHue: 320, isDark: true, isWhite: false },
    { key: 'jade_shadow', hue: 175, sat: 58, lit: 22, glowHue: 175, isDark: true, isWhite: false }
  ]
};

const PALETTE_SLOT_COUNT = 5;
const PALETTE_RING_RADIUS = 52;
const PAINT_QUEUE_MAX = 48;

// Таблица художественных силуэтов, толщин и оттенков для 5 морф Німфи (без дублирования классов)
const MORPH_VISUAL_SPECS = {
  green: {
    wingStyle: 'fern_leaf',
    thoraxStyle: 'petal_collar',
    crystalStyle: 'drop',
    foreLen: 46.5,
    foreW: 8.6,
    hindLen: 42.0,
    hindW: 12.6,
    veinWidth: 0.58,
    outlineWidth: 0.9,
    accentLight: '#a6ffd4',
    accentDark: '#0f3d28',
    ringColor: '#6ef5b2'
  },
  blue: {
    wingStyle: 'ice_blade',
    thoraxStyle: 'keel_shield',
    crystalStyle: 'prism',
    foreLen: 48.0,
    foreW: 7.2,
    hindLen: 41.5,
    hindW: 10.6,
    veinWidth: 0.58,
    outlineWidth: 0.95,
    accentLight: '#ccf0ff',
    accentDark: '#0d2a4d',
    stigmaDiag: 'rgba(130, 224, 255, 0.85)'
  },
  yellow: {
    wingStyle: 'peacock_fan',
    thoraxStyle: 'epaulettes',
    crystalStyle: 'crown_rays',
    foreLen: 45.5,
    foreW: 9.0,
    hindLen: 41.5,
    hindW: 13.2,
    veinWidth: 0.54,
    outlineWidth: 0.9,
    accentLight: '#fff3a8',
    accentDark: '#4d3206',
    eyeRing: 'rgba(58, 36, 12, 0.84)',
    eyeHalo: 'rgba(255, 226, 92, 0.92)',
    eyePupil: '#241842'
  },
  red: {
    wingStyle: 'saw_blade',
    thoraxStyle: 'hook_spikes',
    crystalStyle: 'shard',
    foreLen: 48.5,
    foreW: 7.6,
    hindLen: 41.0,
    hindW: 12.2,
    veinWidth: 0.62,
    outlineWidth: 0.98,
    accentLight: '#ff96a4',
    accentDark: '#3b0912',
    claspColor: '#24070d'
  },
  black: {
    wingStyle: 'stained_glass',
    thoraxStyle: 'crown_hood',
    crystalStyle: 'eyelet',
    foreLen: 47.0,
    foreW: 7.8,
    hindLen: 41.5,
    hindW: 11.8,
    veinWidth: 0.72,
    outlineWidth: 1.15,
    accentLight: '#b99cff',
    accentDark: '#06040a',
    glassLead: '#050408',
    glassAmethyst: 'rgba(118, 52, 218, 0.48)',
    glassTeal: 'rgba(30, 134, 196, 0.42)',
    glassPlum: 'rgba(176, 36, 122, 0.42)',
    glassGlint: 'rgba(214, 196, 255, 0.46)'
  }
};

const SEG_LENGTHS = [3.8, 4.4, 5.2, 5.2, 5.0, 4.8, 4.5, 4.2, 3.8];
const SEG_RADII = [2.6, 1.9, 1.38, 1.32, 1.30, 1.34, 1.46, 1.85, 1.62];

const DRAGONFLY_MORPHS = {
  green: {
    key: 'green',
    bodyDark: '#0a2b1c',
    bodyMid: '#156b46',
    bodyLight: '#5ee8a4',
    thoraxSheen: '#22a36b',
    thoraxGrad0: '#072216',
    thoraxGrad1: '#146e48',
    thoraxGrad2: '#37c482',
    eyeMain: '#0e4730',
    eyeGlint: '#9effcf',
    wingTint: 'rgba(34, 158, 102, 0.28)',
    wingGrad0: 'rgba(10, 64, 42, 0.52)',
    wingGrad1: 'rgba(28, 152, 98, 0.34)',
    wingGrad2: 'rgba(116, 245, 184, 0.22)',
    wingVein: 'rgba(92, 218, 160, 0.46)',
    stigma: 'rgba(10, 56, 36, 0.82)',
    legDark: '#0a2419',
    legLight: '#225e44',
    crystalHue: 150,
    crystalCore: '#c4ffe0'
  },
  blue: {
    key: 'blue',
    bodyDark: '#091f42',
    bodyMid: '#1854a8',
    bodyLight: '#6cc8ff',
    thoraxSheen: '#2882d9',
    thoraxGrad0: '#071836',
    thoraxGrad1: '#1652a8',
    thoraxGrad2: '#3fa8f5',
    eyeMain: '#0d3166',
    eyeGlint: '#bceaff',
    wingTint: 'rgba(38, 124, 218, 0.28)',
    wingGrad0: 'rgba(10, 42, 96, 0.54)',
    wingGrad1: 'rgba(32, 118, 214, 0.34)',
    wingGrad2: 'rgba(130, 216, 255, 0.24)',
    wingVein: 'rgba(108, 198, 252, 0.48)',
    stigma: 'rgba(12, 42, 94, 0.84)',
    legDark: '#091933',
    legLight: '#235287',
    crystalHue: 204,
    crystalCore: '#d4f3ff'
  },
  yellow: {
    key: 'yellow',
    bodyDark: '#3d2404',
    bodyMid: '#a86e0c',
    bodyLight: '#ffd859',
    thoraxSheen: '#db9c18',
    thoraxGrad0: '#331c03',
    thoraxGrad1: '#9e620a',
    thoraxGrad2: '#f2be35',
    eyeMain: '#4f3006',
    eyeGlint: '#fff0a6',
    wingTint: 'rgba(218, 158, 28, 0.28)',
    wingGrad0: 'rgba(92, 50, 6, 0.52)',
    wingGrad1: 'rgba(208, 144, 20, 0.36)',
    wingGrad2: 'rgba(255, 224, 108, 0.24)',
    wingVein: 'rgba(232, 184, 72, 0.48)',
    stigma: 'rgba(72, 42, 6, 0.84)',
    legDark: '#2b1903',
    legLight: '#754e0e',
    crystalHue: 44,
    crystalCore: '#fff3ba'
  },
  red: {
    key: 'red',
    bodyDark: '#360710',
    bodyMid: '#941428',
    bodyLight: '#ff5c72',
    thoraxSheen: '#c92038',
    thoraxGrad0: '#29040b',
    thoraxGrad1: '#8c1024',
    thoraxGrad2: '#e3344c',
    eyeMain: '#4d0a16',
    eyeGlint: '#ffb8c2',
    wingTint: 'rgba(186, 28, 50, 0.30)',
    wingGrad0: 'rgba(76, 8, 20, 0.58)',
    wingGrad1: 'rgba(176, 24, 48, 0.36)',
    wingGrad2: 'rgba(255, 110, 128, 0.24)',
    wingVein: 'rgba(228, 92, 110, 0.48)',
    stigma: 'rgba(66, 8, 18, 0.86)',
    legDark: '#26050b',
    legLight: '#6b1826',
    crystalHue: 352,
    crystalCore: '#ffd4db'
  },
  black: {
    key: 'black',
    bodyDark: '#07050c',
    bodyMid: '#181226',
    bodyLight: '#9d7dff',
    thoraxSheen: '#362659',
    thoraxGrad0: '#040308',
    thoraxGrad1: '#150f24',
    thoraxGrad2: '#3f296b',
    eyeMain: '#120c21',
    eyeGlint: '#cdb8ff',
    wingTint: 'rgba(10, 7, 18, 0.86)',
    wingGrad0: 'rgba(5, 4, 10, 0.94)',
    wingGrad1: 'rgba(16, 11, 28, 0.88)',
    wingGrad2: 'rgba(8, 6, 16, 0.92)',
    wingVein: 'rgba(92, 68, 148, 0.55)',
    stigma: 'rgba(6, 4, 12, 0.92)',
    legDark: '#06050a',
    legLight: '#33284d',
    crystalHue: 274,
    crystalCore: '#e2d4ff'
  }
};

// 4 пары реалистичных сочленённых лапок (8 лапок) при приземлении и ползании
const LEG_SPECS = [
  { side: -1, pair: 0, hipX: 8.8, hipY: -2.8, restX: 18.6, restY: -11.4, len1: 8.2, len2: 8.8, bend: -1 },
  { side: 1, pair: 0, hipX: 8.8, hipY: 2.8, restX: 18.6, restY: 11.4, len1: 8.2, len2: 8.8, bend: 1 },
  { side: -1, pair: 1, hipX: 5.6, hipY: -3.4, restX: 12.4, restY: -15.4, len1: 7.4, len2: 8.0, bend: -1 },
  { side: 1, pair: 1, hipX: 5.6, hipY: 3.4, restX: 12.4, restY: 15.4, len1: 7.4, len2: 8.0, bend: 1 },
  { side: -1, pair: 2, hipX: -0.6, hipY: -3.4, restX: -7.4, restY: -15.6, len1: 7.6, len2: 8.2, bend: 1 },
  { side: 1, pair: 2, hipX: -0.6, hipY: 3.4, restX: -7.4, restY: 15.6, len1: 7.6, len2: 8.2, bend: -1 },
  { side: -1, pair: 3, hipX: -4.2, hipY: -2.6, restX: -14.4, restY: -12.0, len1: 8.4, len2: 9.2, bend: 1 },
  { side: 1, pair: 3, hipX: -4.2, hipY: 2.6, restX: -14.4, restY: 12.0, len1: 8.4, len2: 9.2, bend: -1 }
];

const MAX_FLOCK_SLOTS = 4;
const TRAIL_BUFFER_SIZE = 16;
const MAX_SPARKS = 10;

class Dragonfly {
  constructor(boundsWidth = 1280, boundsHeight = 720) {
    this.id = 'dragonfly';
    this.margin = 54;
    this.scale = 1.22;

    this.x = boundsWidth * 0.82;
    this.y = -52;
    this.angle = Math.PI * 0.72;
    this.speed = 0;

    this._morphCycleIndex = Math.floor(Math.random() * MORPH_KEYS.length);
    this.morphKey = 'green';
    this.morph = DRAGONFLY_MORPHS.green;

    this.state = 'hover'; // 'entering' | 'hover' | 'dart' | 'land' | 'crawl' | 'rescue_moth' | 'rescue_firefly' | 'lead_flock' | 'morph_ritual' | 'exiting'
    this.stateTimer = 0;
    this.isEntering = false;
    this.isExiting = false;
    this.exitComplete = true;

    this.flightHeight = 1; // 1 = в полёте, 0 = на поверхности
    this.legDeploy = 0;    // 0 = поджаты, 1 = полностью раскрыты 8 лапок

    this.wingPhase = randomBetween(0, Math.PI * 2);
    this.hoverBobPhase = randomBetween(0, Math.PI * 2);
    this.tailCurve = 0;

    // Параметры дугового рывка (dart) и ползания (crawl)
    this.targetX = boundsWidth * 0.65;
    this.targetY = boundsHeight * 0.32;
    this.arcControlX = this.targetX;
    this.arcControlY = this.targetY;
    this.arcStartX = this.x;
    this.arcStartY = this.y;
    this.arcProgress = 0;
    this.arcDuration = 1.6;

    // Индикатор-кристаллик на кончике хвоста
    this.crystalHue = this.morph.crystalHue;
    this.crystalPulsePhase = randomBetween(0, Math.PI * 2);
    this.crystalFlash = 0;
    this.alertBlend = 0;

    // Таймеры проверок и кулдаунов (без тяжёлых проверок каждый кадр)
    this.rescueScanTimer = randomBetween(0.6, 1.1);
    this.rescueCooldown = 0;
    this.leadCooldown = randomBetween(16, 26);
    this.ritualCooldown = randomBetween(24, 42);
    this.ritualCharges = 1;
    this.clickCooldown = 0;
    this.settleDelay = 0;

    // Цель спасательного перехвата (3 такта: approach -> escort -> gratitude) и анти-петля
    this.rescueTarget = null;
    this.rescueRole = '';
    this.rescuePhase = 'approach';
    this.rescueTimer = 0;
    this.rescueBlinkCount = 0;
    this._lastRescuedRef = null;
    this._lastRescuedCooldown = 0;
    this._mantisDuelCooldown = 0;
    this._corridorEchoDone = false;

    // Особые ритуалы 5 морф
    this.ritualTimer = 0;
    this.ritualPhase = 0;
    this.ritualTargetX = boundsWidth * 0.5;
    this.ritualTargetY = boundsHeight * 0.45;
    this.ritualTriggered = false;

    // Магия ведения стайки (lead_flock) — фиксированные буферы без аллокаций
    this.flockSlots = [];
    for (let i = 0; i < MAX_FLOCK_SLOTS; i += 1) {
      this.flockSlots.push({
        ref: null,
        role: '',
        targetX: 0,
        targetY: 0,
        lateralOffset: (i % 2 === 0 ? -1 : 1) * (14 + Math.floor(i / 2) * 10),
        trailIndex: 3 + i * 3
      });
    }
    this.flockCount = 0;
    this.leadTimer = 0;
    this.leadWaypointTimer = 0;
    this.leadPhase = 0;
    this.leadAnchorX = boundsWidth * 0.5;
    this.leadAnchorY = boundsHeight * 0.45;

    // Кольцевой буфер шлейфа для плавного ведения стайки
    this.trailX = new Float32Array(TRAIL_BUFFER_SIZE);
    this.trailY = new Float32Array(TRAIL_BUFFER_SIZE);
    this.trailHead = 0;
    this.trailSampleTimer = 0;

    // Предвыделенный пул лёгких искр хвоста
    this.sparks = [];
    for (let i = 0; i < MAX_SPARKS; i += 1) {
      this.sparks.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.6,
        hue: 150,
        size: 2.2,
        isWhite: false
      });
    }
    this.sparkTimer = 0;

    // 8 сочленённых лапок (мировые координаты и шаги)
    this.legs = [];
    for (let i = 0; i < LEG_SPECS.length; i += 1) {
      this.legs.push({
        footX: this.x,
        footY: this.y,
        startX: this.x,
        startY: this.y,
        targetX: this.x,
        targetY: this.y,
        stepping: false,
        stepProgress: 1,
        lift: 0
      });
    }
    this.stepGroup = 0;
    this.gaitCooldown = 0;
    this._lastWakeId = 0;
    this._lastIdleBlend = 0;
    this._lastIsOnBattery = false;
    this._gradCtx = null;
    this._gradMorph = '';
    this._thoraxGrad = null;
    this._wingGrad = null;

    // Регулятор цветовой атмосферы: кольцо из 5 кристалликов и очередь облёта (zero-alloc)
    this.paletteOpen = false;
    this.paletteBlend = 0;
    this.paletteHoveredIndex = -1;
    this.paletteSlots = [];
    for (let i = 0; i < PALETTE_SLOT_COUNT; i += 1) {
      this.paletteSlots.push({
        index: i,
        x: this.x,
        y: this.y,
        hue: 150,
        sat: 80,
        lit: 56,
        glowHue: 150,
        isDark: false,
        isWhite: false
      });
    }
    this._paintQueue = new Array(PAINT_QUEUE_MAX);
    this._paintQueueCount = 0;
    this.paintTarget = null;
    this.paintStrokeTimer = 0;
    this.paintApproachTimer = 0;
    this.paintIsInitialSweep = false;
    this.paintSubPhase = 'approach';
    this.paintSweepProgress = 0;
    this.paintSweepSide = 1;
    this.paintSweepTouched = false;
    this.paintSweepHornX = 0;
    this.paintSweepHornY = 0;
    this._paintPointOut = { x: 0, y: 0 };
    this.brushHue = this.morph.crystalHue;
    this.brushActive = false;
    this.brushIsDark = false;
    this.brushIsWhite = false;
    this._tailWhiteBlend = 0;

    // Режим «Стоп на месте» по двойному клику с живой микро-мимикой
    this.pinnedStay = false;
    this.pinX = this.x;
    this.pinY = this.y;
    this.pinSubState = 'sit'; // 'sit' | 'look' | 'wing_shake' | 'mini_hover' | 'mini_land' | 'return_to_pin'
    this.pinActionTimer = 0;
    this.pinLookTargetAngle = this.angle;
    this.pinLookGlancesLeft = 0;
    this.pinWingShakeTimer = 0;
    this.pinHoverPhase = 0;
  }

  ensureMorphGradients(ctx) {
    if (this._gradCtx === ctx && this._gradMorph === this.morphKey && this._thoraxGrad && this._wingGrad) {
      return;
    }
    const s = this.scale;
    const m = this.morph;
    const tg = ctx.createLinearGradient(-7 * s, 0, 13 * s, 0);
    tg.addColorStop(0, m.thoraxGrad0);
    tg.addColorStop(0.55, m.thoraxGrad1);
    tg.addColorStop(1, m.thoraxGrad2);

    const wg = ctx.createLinearGradient(0, 0, 48 * s, 0);
    wg.addColorStop(0, m.wingGrad0);
    wg.addColorStop(0.48, m.wingGrad1);
    wg.addColorStop(1, m.wingGrad2);

    this._gradCtx = ctx;
    this._gradMorph = this.morphKey;
    this._thoraxGrad = tg;
    this._wingGrad = wg;
  }

  pickNextMorph() {
    const key = MORPH_KEYS[this._morphCycleIndex % MORPH_KEYS.length];
    this._morphCycleIndex = (this._morphCycleIndex + 1) % MORPH_KEYS.length;
    this.morphKey = key;
    this.morph = DRAGONFLY_MORPHS[key] || DRAGONFLY_MORPHS.green;
    this.crystalHue = this.morph.crystalHue;
  }

  pickRandomMorph() {
    this.pickNextMorph();
  }

  isGroundedLayer() {
    return this.state === 'land' || this.state === 'crawl' || this.state === 'perch_palette' || this.flightHeight < 0.35;
  }

  isBusyInTimeline() {
    if (this.exitComplete || this.isExiting) return false;
    return (
      this.state === 'rescue_firefly' ||
      this.state === 'rescue_moth' ||
      this.state === 'lead_flock' ||
      this.state === 'morph_ritual' ||
      this.state === 'perch_palette' ||
      this.state === 'painting_sweep'
    );
  }

  pushNymphWebPulse(context, x, y, owner, webRef, duration = 1.45) {
    if (!webRef || !Array.isArray(context.webPulses) || context.webPulses.length >= 18) return;
    context.webPulses.push({
      owner,
      webRef,
      x,
      y,
      age: 0,
      duration,
      handledBySpider: true
    });
  }

  resetForRandomOrClear() {
    this.releaseFlock();
    this.rescueTarget = null;
    this.rescueRole = '';
    this.rescuePhase = 'approach';
    this.ritualTriggered = false;
    this.paletteOpen = false;
    this.paletteHoveredIndex = -1;
    if (this.state === 'painting_sweep') {
      this._paintQueueCount = 0;
      this.paintTarget = null;
      this.paintStrokeTimer = 0;
      this.paintApproachTimer = 0;
      this.paintIsInitialSweep = false;
      this.brushActive = false;
    }
    this.settleDelay = 3.0;
    if (
      !this.exitComplete &&
      !this.isExiting &&
      !this.pinnedStay &&
      (this.state === 'lead_flock' ||
        this.state === 'morph_ritual' ||
        this.state === 'rescue_firefly' ||
        this.state === 'rescue_moth' ||
        this.state === 'perch_palette' ||
        this.state === 'painting_sweep')
    ) {
      this.state = 'hover';
      this.stateTimer = randomBetween(1.4, 2.2);
    } else if (this.pinnedStay && !this.exitComplete && !this.isExiting && this.state !== 'painting_sweep') {
      this.state = 'pinned_stay';
      this.pinSubState = 'sit';
    }
  }

  cancelExitAndResume(boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(240, boundsWidth);
    const h = Math.max(240, boundsHeight);
    this.isExiting = false;
    this.exitComplete = false;
    this.rescueTarget = null;
    this.rescueRole = '';
    this.settleDelay = 0.8;
    this.crystalFlash = 0.45;
    const outsideSafe =
      this.y < this.margin + 4 ||
      this.x < this.margin + 4 ||
      this.x > w - this.margin - 4 ||
      this.y > h - this.margin - 4;
    if (outsideSafe) {
      this.targetX = clamp(this.x + randomBetween(-70, 70), this.margin + 24, w - this.margin - 24);
      this.targetY = clamp(randomBetween(this.margin + 40, Math.min(h * 0.48, h - this.margin - 24)), this.margin + 40, h - this.margin - 24);
      this.state = 'entering';
      this.isEntering = true;
      this.speed = Math.max(this.speed || 0, 55);
    } else {
      this.isEntering = false;
      this.state = 'hover';
      this.stateTimer = randomBetween(1.0, 2.0);
    }
    this.resetTrailBuffer();
    this.snapLegsToBody();
  }

  setMorphByKey(key) {
    const idx = MORPH_KEYS.indexOf(key);
    if (idx < 0) {
      this.pickNextMorph();
      return;
    }
    this.morphKey = key;
    this.morph = DRAGONFLY_MORPHS[key] || DRAGONFLY_MORPHS.green;
    this.crystalHue = this.morph.crystalHue;
    this._morphCycleIndex = (idx + 1) % MORPH_KEYS.length;
  }

  enterFromEdge(boundsWidth = 1280, boundsHeight = 720, options = null) {
    if (this.isExiting && !this.exitComplete) {
      if (!options || !options.forceNewMorph) {
        this.cancelExitAndResume(boundsWidth, boundsHeight);
        return;
      }
    }
    const w = Math.max(240, boundsWidth);
    const h = Math.max(240, boundsHeight);
    this.releaseFlock();
    if (options && typeof options.morphKey === 'string' && MORPH_KEYS.indexOf(options.morphKey) >= 0) {
      this.setMorphByKey(options.morphKey);
    } else {
      this.pickNextMorph();
    }

    // Сброс палитры и кисти при новом входе
    this.paletteOpen = false;
    this.paletteBlend = 0;
    this.paletteHoveredIndex = -1;
    this._paintQueueCount = 0;
    this.paintTarget = null;
    this.paintStrokeTimer = 0;
    this.paintApproachTimer = 0;
    this.paintIsInitialSweep = false;
    this.brushActive = false;
    this.brushIsDark = false;
    this.pinnedStay = false;
    this.pinWingShakeTimer = 0;

    // Спавн строго с верхней грани ближе к правому углу
    this.x = clamp(w * randomBetween(0.73, 0.90), w * 0.62, w - 42);
    this.y = -46;
    this.targetX = clamp(w * randomBetween(0.56, 0.78), this.margin + 20, w - this.margin - 20);
    this.targetY = clamp(h * randomBetween(0.22, 0.42), this.margin + 20, h - this.margin - 20);
    this.angle = Math.atan2(this.targetY - this.y, this.targetX - this.x);
    this.speed = 110;

    this.state = 'entering';
    this.stateTimer = 0;
    this.isEntering = true;
    this.isExiting = false;
    this.exitComplete = false;
    this.flightHeight = 1;
    this.legDeploy = 0;
    this.crystalFlash = 0.65;
    this.alertBlend = 0;
    this.rescueTarget = null;
    this.rescueRole = '';
    this.rescueCooldown = 3.5;
    this.leadCooldown = randomBetween(16, 26);
    this.ritualCharges = 1;
    this.ritualCooldown = randomBetween(22, 38);
    this.settleDelay = 1.5;
    this._lastRescuedRef = null;
    this._lastRescuedCooldown = 0;

    this.resetTrailBuffer();
    this.snapLegsToBody();
  }

  beginExitToEdge(boundsWidth = 1280, boundsHeight = 720) {
    if (this.exitComplete) return;
    const w = Math.max(240, boundsWidth);
    this.releaseFlock();
    this.rescueTarget = null;
    this.paletteOpen = false;
    this.paletteHoveredIndex = -1;
    this._paintQueueCount = 0;
    this.paintTarget = null;
    this.paintStrokeTimer = 0;
    this.paintApproachTimer = 0;
    this.paintIsInitialSweep = false;
    this.brushActive = false;
    this.pinnedStay = false;
    this.pinWingShakeTimer = 0;
    this.state = 'exiting';
    this.isEntering = false;
    this.isExiting = true;
    this.targetX = clamp(w * randomBetween(0.74, 0.92), w * 0.62, w - 36);
    this.targetY = -68;
  }

  resize(width, height) {
    const w = Math.max(240, width || 1280);
    const h = Math.max(240, height || 720);
    const safeW = Math.max(this.margin + 10, w - this.margin);
    const safeH = Math.max(this.margin + 10, h - this.margin);

    if (this.isExiting) {
      this.targetX = clamp(this.targetX, w * 0.62, Math.max(w * 0.62 + 10, w - 36));
      this.targetY = -68;
      return;
    }

    this.x = clamp(this.x, this.margin, safeW);
    if (!this.isEntering) {
      this.y = clamp(this.y, this.margin, safeH);
    }
    this.targetX = clamp(this.targetX, this.margin, safeW);
    this.targetY = clamp(this.targetY, this.margin, safeH);
    this.arcStartX = clamp(this.arcStartX, this.margin, safeW);
    this.arcStartY = clamp(this.arcStartY, this.margin, safeH);
    this.arcControlX = clamp(this.arcControlX, this.margin, safeW);
    this.arcControlY = clamp(this.arcControlY, this.margin, safeH);
    this.leadAnchorX = clamp(this.leadAnchorX, this.margin, safeW);
    this.leadAnchorY = clamp(this.leadAnchorY, this.margin, safeH);
    this.ritualTargetX = clamp(this.ritualTargetX, this.margin, safeW);
    this.ritualTargetY = clamp(this.ritualTargetY, this.margin, safeH);
    this.pinX = clamp(this.pinX, this.margin, safeW);
    this.pinY = clamp(this.pinY, this.margin, safeH);

    for (let i = 0; i < TRAIL_BUFFER_SIZE; i += 1) {
      this.trailX[i] = clamp(this.trailX[i], this.margin, safeW);
      this.trailY[i] = clamp(this.trailY[i], this.margin, safeH);
    }
    this.snapLegsToBody();
  }

  resetTrailBuffer() {
    this.trailHead = 0;
    for (let i = 0; i < TRAIL_BUFFER_SIZE; i += 1) {
      this.trailX[i] = this.x;
      this.trailY[i] = this.y;
    }
  }

  recordTrailPoint() {
    this.trailHead = (this.trailHead + 1) % TRAIL_BUFFER_SIZE;
    this.trailX[this.trailHead] = this.x;
    this.trailY[this.trailHead] = this.y;
  }

  snapLegsToBody() {
    const cosA = Math.cos(this.angle);
    const sinA = Math.sin(this.angle);
    for (let i = 0; i < LEG_SPECS.length; i += 1) {
      const sp = LEG_SPECS[i];
      const rx = sp.restX * this.scale;
      const ry = sp.restY * this.scale;
      const wx = this.x + rx * cosA - ry * sinA;
      const wy = this.y + rx * sinA + ry * cosA;
      const leg = this.legs[i];
      leg.footX = wx;
      leg.footY = wy;
      leg.startX = wx;
      leg.startY = wy;
      leg.targetX = wx;
      leg.targetY = wy;
      leg.stepping = false;
      leg.stepProgress = 1;
      leg.lift = 0;
    }
  }

  releaseFlock() {
    for (let i = 0; i < this.flockCount; i += 1) {
      const slot = this.flockSlots[i];
      if (slot && slot.ref) {
        if (slot.ref.dragonflyLead && slot.ref.dragonflyLead.leader === this) {
          slot.ref.dragonflyLead = null;
        }
      }
      slot.ref = null;
      slot.role = '';
    }
    this.flockCount = 0;
  }

  isPointNearBody(px, py) {
    if (this.exitComplete) return false;
    const dx = px - this.x;
    const dy = py - this.y;
    return dx * dx + dy * dy <= 44 * 44;
  }

  isPointNear(px, py) {
    if (this.exitComplete) return false;
    const dx = px - this.x;
    const dy = py - this.y;
    const r = (this.paletteOpen || this.paletteBlend > 0.25) ? 74 : 44;
    return dx * dx + dy * dy <= r * r;
  }

  getMorphPalette() {
    return MORPH_SHADE_PALETTES[this.morphKey] || MORPH_SHADE_PALETTES.green;
  }

  openPalettePerch(boundsWidth = 1280, boundsHeight = 720) {
    if (this.exitComplete || this.isExiting) return;
    const w = Math.max(240, boundsWidth);
    const h = Math.max(240, boundsHeight);
    this.releaseFlock();
    this.rescueTarget = null;
    this.rescueRole = '';
    this.state = 'perch_palette';
    this.isEntering = false;
    this.paletteOpen = true;
    this.paletteHoveredIndex = -1;
    this.crystalFlash = 0.7;
    const safePad = Math.max(this.margin + 18, PALETTE_RING_RADIUS + 26);
    this.targetX = clamp(this.x, safePad, Math.max(safePad + 10, w - safePad));
    this.targetY = clamp(this.y, safePad, Math.max(safePad + 10, h - safePad));
    this.snapLegsToBody();
    this.updatePaletteSlotPositions(w, h);
  }

  closePaletteAndResume() {
    this.paletteOpen = false;
    this.paletteHoveredIndex = -1;
    if (this.state === 'perch_palette') {
      if (this.pinnedStay) {
        this.state = 'pinned_stay';
        this.pinSubState = this.flightHeight > 0.15 ? 'mini_land' : 'sit';
        this.pinActionTimer = randomBetween(1.4, 2.8);
      } else {
        this.state = 'hover';
        this.stateTimer = randomBetween(1.4, 2.4);
      }
    }
  }

  togglePinnedStay(boundsWidth = 1280, boundsHeight = 720) {
    if (this.exitComplete || this.isExiting || this.state === 'painting_sweep') return;
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);

    // Всегда сворачиваем палитру при двойном клике
    this.paletteOpen = false;
    this.paletteBlend = 0;
    this.paletteHoveredIndex = -1;

    if (!this.pinnedStay) {
      this.releaseFlock();
      this.rescueTarget = null;
      this.rescueRole = '';
      this.pinnedStay = true;
      this.pinX = clamp(this.x, this.margin, Math.max(this.margin + 10, w - this.margin));
      this.pinY = clamp(this.y, this.margin, Math.max(this.margin + 10, h - this.margin));
      this.state = 'pinned_stay';
      this.pinSubState = this.flightHeight > 0.15 ? 'mini_land' : 'sit';
      this.pinActionTimer = randomBetween(1.4, 2.6);
      this.pinWingShakeTimer = 0;
      this.crystalFlash = 0.9;
      this.snapLegsToBody();
    } else {
      this.pinnedStay = false;
      this.pinWingShakeTimer = 0;
      this.state = 'hover';
      this.stateTimer = randomBetween(0.9, 1.6);
      this.crystalFlash = 0.85;
    }
  }

  updatePaletteSlotPositions(w, h) {
    const pal = this.getMorphPalette();
    const r = PALETTE_RING_RADIUS * clamp(this.paletteBlend, 0.25, 1.0);
    const cx = clamp(this.x, 76, Math.max(86, w - 76));
    const cy = clamp(this.y, 76, Math.max(86, h - 76));
    const baseAngle = -Math.PI * 0.5;
    for (let i = 0; i < PALETTE_SLOT_COUNT; i += 1) {
      const slot = this.paletteSlots[i];
      const sh = pal[i] || pal[0];
      const ang = baseAngle + (Math.PI * 2 * i) / PALETTE_SLOT_COUNT;
      slot.x = cx + Math.cos(ang) * r;
      slot.y = cy + Math.sin(ang) * r;
      slot.hue = sh.hue;
      slot.sat = sh.sat;
      slot.lit = sh.lit;
      slot.glowHue = sh.glowHue;
      slot.isDark = Boolean(sh.isDark);
      slot.isWhite = Boolean(sh.isWhite);
    }
  }

  hitTestPaletteCrystal(px, py) {
    if (this.paletteBlend < 0.55) return -1;
    const hitR2 = 20 * 20;
    for (let i = 0; i < PALETTE_SLOT_COUNT; i += 1) {
      const slot = this.paletteSlots[i];
      const dx = px - slot.x;
      const dy = py - slot.y;
      if (dx * dx + dy * dy <= hitR2) {
        return i;
      }
    }
    return -1;
  }

  startPaintingSweep(targets, count, shade, isInitialSweep = false) {
    if (this.exitComplete || this.isExiting || !shade) return false;
    this.releaseFlock();
    this.rescueTarget = null;
    this.rescueRole = '';
    this.paletteOpen = false;
    this.paletteHoveredIndex = -1;

    const n = Math.min(count, PAINT_QUEUE_MAX);
    this._paintQueueCount = 0;
    for (let i = 0; i < n; i += 1) {
      const t = targets[i];
      if (!t || t === this || t.exitComplete || t.isExiting) continue;
      this._paintQueue[this._paintQueueCount] = t;
      this._paintQueueCount += 1;
    }

    this.paintTarget = null;
    this.paintStrokeTimer = 0;
    this.paintApproachTimer = 0;
    this.paintSubPhase = 'approach';
    this.paintSweepProgress = 0;
    this.paintSweepTouched = false;
    this.paintIsInitialSweep = Boolean(isInitialSweep);
    this.brushHue = typeof shade.glowHue === 'number' ? shade.glowHue : shade.hue;
    this.brushIsDark = Boolean(shade.isDark);
    this.brushIsWhite = Boolean(shade.isWhite);
    this.brushActive = true;
    this.crystalHue = this.brushHue;
    this._tailWhiteBlend = this.brushIsWhite ? 1 : 0;
    this.crystalFlash = 0.9;
    this.flightHeight = Math.max(this.flightHeight, 0.25);
    this.state = 'painting_sweep';
    return true;
  }

  _getPaintTargetPoint(t, out) {
    if (t.id === 'stick_insect' && typeof t.getCrystalClusterWorldCenter === 'function') {
      const c = t.getCrystalClusterWorldCenter();
      if (c) { out.x = c.x; out.y = c.y; return out; }
    }
    if (t.id === 'stag_beetle' && typeof t.getHornWorldPos === 'function') {
      const hp = t.getHornWorldPos();
      if (hp) { out.x = hp.x; out.y = hp.y; return out; }
    }
    out.x = t.x;
    out.y = t.y;
    return out;
  }

  _isValidPaintTarget(t) {
    if (!t || t === this || t.exitComplete || t.isExiting) return false;
    if (t.id === 'firefly' && t.isConsumed) return false;
    if (t.id === 'moth') return false;
    return true;
  }

  _pickNextPaintTarget() {
    let bestIdx = -1;
    let bestDSq = Infinity;
    let i = 0;
    while (i < this._paintQueueCount) {
      const t = this._paintQueue[i];
      if (!this._isValidPaintTarget(t)) {
        this._paintQueueCount -= 1;
        this._paintQueue[i] = this._paintQueue[this._paintQueueCount];
        this._paintQueue[this._paintQueueCount] = null;
        continue;
      }
      const pt = this._getPaintTargetPoint(t, this._paintPointOut);
      const dx = pt.x - this.x;
      const dy = pt.y - this.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDSq) {
        bestDSq = dSq;
        bestIdx = i;
      }
      i += 1;
    }
    if (bestIdx < 0) return null;
    const chosen = this._paintQueue[bestIdx];
    this._paintQueueCount -= 1;
    this._paintQueue[bestIdx] = this._paintQueue[this._paintQueueCount];
    this._paintQueue[this._paintQueueCount] = null;
    return chosen;
  }

  drawPaletteRing(ctx) {
    if (this.exitComplete || this.paletteBlend <= 0.02) return;
    const a = clamp(this.paletteBlend, 0, 1);
    const lowPower = this._lastIsOnBattery && this._lastIdleBlend > 0.3;

    ctx.save();
    for (let i = 0; i < PALETTE_SLOT_COUNT; i += 1) {
      const slot = this.paletteSlots[i];
      const hovered = this.paletteHoveredIndex === i;
      const size = (hovered ? 12.2 : 9.4) * (0.6 + 0.4 * a);

      // Мягкое свечение только через кэшированный спрайт (без createRadialGradient)
      if (!lowPower) {
        const sprite = getGlowSprite(slot.isWhite ? 'white' : slot.glowHue);
        if (sprite) {
          const gSize = size * (hovered ? 3.8 : 2.9);
          ctx.globalAlpha = a * (hovered ? 0.72 : 0.44);
          ctx.drawImage(sprite, slot.x - gSize * 0.5, slot.y - gSize * 0.5, gSize, gSize);
        }
      }

      // Ромбик-кристаллик
      ctx.globalAlpha = a * (hovered ? 1.0 : 0.92);
      ctx.save();
      ctx.translate(slot.x, slot.y);
      ctx.fillStyle = hslToString(slot.hue, slot.sat, slot.lit, 0.96);
      ctx.strokeStyle = slot.isDark
        ? hslToString(slot.glowHue, 86, 76, 0.95)
        : hovered ? '#ffffff' : hslToString(slot.hue, 90, 84, 0.85);
      ctx.lineWidth = hovered ? 1.9 : 1.15;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.74, 0);
      ctx.lineTo(0, size);
      ctx.lineTo(-size * 0.74, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Внутренний блик
      ctx.fillStyle = slot.isDark
        ? hslToString(slot.glowHue, 92, 72, 0.65)
        : 'rgba(255, 255, 255, 0.62)';
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.62);
      ctx.lineTo(size * 0.34, 0);
      ctx.lineTo(0, size * 0.22);
      ctx.lineTo(-size * 0.34, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  toggleClicked(boundsWidth = 1280, boundsHeight = 720) {
    this.onClick(boundsWidth, boundsHeight);
  }

  onClick(boundsWidth = 1280, boundsHeight = 720) {
    if (this.exitComplete || this.isExiting || this.clickCooldown > 0) return;
    if (this.state === 'painting_sweep') return;
    this.clickCooldown = 0.08;
    if (this.paletteOpen || this.state === 'perch_palette') {
      this.closePaletteAndResume();
      return;
    }
    this.openPalettePerch(boundsWidth, boundsHeight);
  }

  spawnTailSpark(hue, size = 2.4) {
    const cosA = Math.cos(this.angle);
    const sinA = Math.sin(this.angle);
    const tailDist = 48 * this.scale;
    const tx = this.x - cosA * tailDist;
    const ty = this.y - sinA * tailDist;

    for (let i = 0; i < MAX_SPARKS; i += 1) {
      const sp = this.sparks[i];
      if (!sp.active) {
        sp.active = true;
        sp.x = tx + randomBetween(-2, 2);
        sp.y = ty + randomBetween(-2, 2);
        sp.vx = -cosA * randomBetween(8, 22) + randomBetween(-10, 10);
        sp.vy = -sinA * randomBetween(8, 22) + randomBetween(-10, 10);
        sp.maxLife = randomBetween(0.45, 0.85);
        sp.life = sp.maxLife;
        sp.hue = hue;
        sp.size = size;
        sp.isWhite = Boolean(this.brushIsWhite && (this.state === 'painting_sweep' || this.brushActive));
        return;
      }
    }
  }

  updateSparks(dt) {
    const drag = Math.pow(0.25, dt);
    for (let i = 0; i < MAX_SPARKS; i += 1) {
      const sp = this.sparks[i];
      if (!sp.active) continue;
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.active = false;
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= drag;
      sp.vy *= drag;
    }
  }

  startDartToPoint(tx, ty, w, h, fast = false) {
    const m = this.margin;
    const clampedX = clamp(tx, m, Math.max(m + 20, w - m));
    const clampedY = clamp(ty, m, Math.max(m + 20, h - m));

    this.arcStartX = this.x;
    this.arcStartY = this.y;
    this.targetX = clampedX;
    this.targetY = clampedY;

    const dx = clampedX - this.x;
    const dy = clampedY - this.y;
    const dist = Math.max(40, Math.hypot(dx, dy));
    const perpX = -dy / dist;
    const perpY = dx / dist;
    const bendSign = Math.random() < 0.5 ? -1 : 1;
    const bendMul = this.morphKey === 'yellow' ? 0.34 : this.morphKey === 'red' ? 0.16 : 0.24;
    const bendMag = clamp(dist * bendMul, 26, 130);

    this.arcControlX = clamp((this.x + clampedX) * 0.5 + perpX * bendSign * bendMag, m, Math.max(m + 20, w - m));
    this.arcControlY = clamp((this.y + clampedY) * 0.5 + perpY * bendSign * bendMag, m, Math.max(m + 20, h - m));
    this.arcProgress = 0;

    const baseSpd = fast ? 260 : this.morphKey === 'red' ? 215 : this.morphKey === 'blue' ? 195 : 175;
    this.arcDuration = clamp(dist / baseSpd, 0.75, 2.5);
    this.state = 'dart';
  }

  startDartToRandom(w, h, fast = false, context = null) {
    const m = this.margin + 12;
    let tx = randomBetween(m, Math.max(m + 20, w - m));
    let ty = randomBetween(m, Math.max(m + 20, h - m));

    // Учёт морфы при выборе случайной точки маршрута
    if (context) {
      if (this.morphKey === 'green' && Array.isArray(context.stickInsects) && context.stickInsects.length > 0 && Math.random() < 0.45) {
        const st = context.stickInsects[Math.floor(Math.random() * context.stickInsects.length)];
        if (st && typeof st.getCrystalClusterWorldCenter === 'function') {
          const c = st.getCrystalClusterWorldCenter();
          if (c) {
            tx = c.x + randomBetween(-85, 85);
            ty = c.y + randomBetween(-75, 75);
          }
        }
      } else if (this.morphKey === 'yellow' && Array.isArray(context.stagBeetles) && context.stagBeetles.length > 0 && Math.random() < 0.4) {
        const b = context.stagBeetles[0];
        if (b && !b.exitComplete) {
          tx = b.x + randomBetween(-95, 95);
          ty = clamp(b.y - randomBetween(55, 135), m, h - m);
        }
      } else if (this.morphKey === 'red' && context.acidSpider && !context.acidSpider.exitComplete && Math.random() < 0.35) {
        const sp = context.acidSpider;
        const safeAng = randomBetween(0, Math.PI * 2);
        tx = sp.x + Math.cos(safeAng) * randomBetween(105, 155);
        ty = sp.y + Math.sin(safeAng) * randomBetween(95, 145);
      } else if (this.morphKey === 'black') {
        if (context.echoMoth && context.echoMoth.isVisibleForFollowers && context.echoMoth.isVisibleForFollowers() && Math.random() < 0.5) {
          tx = context.echoMoth.x + randomBetween(-75, 75);
          ty = context.echoMoth.y + randomBetween(-75, 75);
        } else if (Array.isArray(context.damageMarks) && context.damageMarks.length > 0 && Math.random() < 0.45) {
          const dm = context.damageMarks[Math.floor(Math.random() * context.damageMarks.length)];
          if (dm && !dm.healing) {
            tx = dm.x + randomBetween(-60, 60);
            ty = dm.y + randomBetween(-60, 60);
          }
        }
      }
    }

    // Синяя морфа мягко обходит сети и хищников
    if (this.morphKey === 'blue' && context) {
      const webs = context.createdWebs;
      if (Array.isArray(webs)) {
        for (let i = 0; i < webs.length; i += 1) {
          const wb = webs[i];
          if (!wb) continue;
          const d = Math.hypot(tx - wb.x, ty - wb.y);
          if (d < (wb.radius || 90) + 55) {
            const away = Math.atan2(ty - wb.y, tx - wb.x);
            tx = wb.x + Math.cos(away) * ((wb.radius || 90) + 75);
            ty = wb.y + Math.sin(away) * ((wb.radius || 90) + 75);
          }
        }
      }
    }

    this.startDartToPoint(tx, ty, w, h, fast);
  }

  canInterruptCriticalPhase(context) {
    const acid = context.acidSpider;
    if (acid && !acid.exitComplete) {
      if (acid.state === 'wrap_cocoon' || acid.state === 'eating_moth' || acid.state === 'brush_cleanup') {
        return true;
      }
    }
    const mantis = context.mantis;
    if (mantis && !mantis.exitComplete && mantis.state === 'eating_moth') {
      return true;
    }
    const em = context.echoMoth;
    if (em && em.state === 'dark_flash') {
      return true;
    }
    return false;
  }

  scanForRescueOrLead(w, h, context, isOnBattery, idleBlend) {
    if (this.pinnedStay || this.isEntering || this.isExiting || this.exitComplete || this.settleDelay > 0) return;
    if (this.isBusyInTimeline()) return;

    // 1. Спасательные перехваты (проверяем, если кулдаун прошёл и не в критичной фазе)
    if (this.rescueCooldown <= 0 && !this.canInterruptCriticalPhase(context)) {
      const acid = context.acidSpider;
      const gentle = context.gentleSpider;

      // 1a. «Нить отпущена»: спасение светлячка из паутины или зоны красного Домовика
      const fireflies = context.fireflies;
      if (Array.isArray(fireflies)) {
        for (let i = 0; i < fireflies.length; i += 1) {
          const f = fireflies[i];
          if (!f || f.exitComplete || f.isExiting || f.isConsumed || f._sceneSlotLock) continue;
          if (f === this._lastRescuedRef && this._lastRescuedCooldown > 0) continue;
          const inDangerGentle = Boolean(
            gentle &&
            !gentle.exitComplete &&
            gentle.predatorMode &&
            gentle.state !== 'brush_cleanup' &&
            Math.hypot(f.x - gentle.x, f.y - gentle.y) < 115
          );
          if (f.isTangled || inDangerGentle) {
            this.rescueTarget = f;
            this.rescueRole = 'firefly';
            this.rescuePhase = 'approach';
            this.rescueTimer = 1.3;
            this.state = 'rescue_firefly';
            this.crystalFlash = 0.85;
            return;
          }
        }
      }

      // 1b. «Выхват из сумерек»: спасение моли от преследования Мисливця
      if (
        acid &&
        !acid.exitComplete &&
        acid.state !== 'eating_moth' &&
        acid.state !== 'wrap_cocoon' &&
        acid.state !== 'brush_cleanup' &&
        acid.preyMoth &&
        !acid.preyMoth.exitComplete &&
        !acid.preyMoth.isExiting &&
        !acid.preyMoth._sceneSlotLock &&
        acid.preyMoth.state !== 'cocooned' &&
        acid.preyMoth.state !== 'eliminated' &&
        !(acid.preyMoth === this._lastRescuedRef && this._lastRescuedCooldown > 0)
      ) {
        const prey = acid.preyMoth;
        const dSp = Math.hypot(acid.x - prey.x, acid.y - prey.y);
        if (dSp < 260) {
          this.rescueTarget = prey;
          this.rescueRole = 'moth';
          this.rescuePhase = 'approach';
          this.rescueTimer = 1.4;
          this.state = 'rescue_moth';
          this.crystalFlash = 0.9;
          return;
        }
      }
    }

    // 2. Уважение к единому оркестратору экосистемы: ведение и ритуалы — только в свободных окнах
    const mn = context.mantis;
    const mantisConducting = Boolean(
      mn &&
      !mn.exitComplete &&
      !mn.isExiting &&
      (mn.state === 'conduct_gather' ||
        mn.state === 'conduct_dispatch' ||
        mn.state === 'conduct_moths_gather' ||
        mn.state === 'conduct_moths_dispatch' ||
        mn.state === 'conduct_centipedes_gather' ||
        mn.state === 'conduct_centipedes_dispatch' ||
        mn.state === 'conduct_echo_gather' ||
        mn.state === 'conduct_echo_dispatch')
    );
    const anySceneBusy = Boolean(
      context.cozyScene ||
      context.constellationEvent ||
      (context.mothLightEvent && context.mothLightEvent.phase !== 'idle') ||
      context.mothPairEvent ||
      context.watcherEvent ||
      context.spiderEvent ||
      context.crystalHarmonyEvent ||
      mantisConducting
    );
    if (anySceneBusy || this.canInterruptCriticalPhase(context) || idleBlend >= 0.35) {
      return;
    }

    // 2a. Особое действие 5 морф (1 заряд за вылет / кулдаун 45–90 сек)
    if (
      this.ritualCharges > 0 &&
      this.ritualCooldown <= 0 &&
      (this.state === 'hover' || this.state === 'dart')
    ) {
      if (this.tryStartMorphRitual(w, h, context, isOnBattery)) {
        return;
      }
    }

    // 2b. Магия ведения стайки (lead_flock)
    if (this.leadCooldown <= 0 && (this.state === 'hover' || this.state === 'dart')) {
      if (this.tryStartLeadFlock(w, h, context, isOnBattery)) {
        return;
      }
    }
  }

  tryStartMorphRitual(w, h, context, isOnBattery) {
    const m = this.margin + 28;
    let tx = w * 0.5;
    let ty = h * 0.42;
    let valid = false;

    if (this.morphKey === 'green') {
      // «Сад на стекле»: к друзе Кристала или ближайшей сети
      if (Array.isArray(context.stickInsects) && context.stickInsects.length > 0) {
        const st = context.stickInsects[0];
        if (st && typeof st.getCrystalClusterWorldCenter === 'function') {
          const c = st.getCrystalClusterWorldCenter();
          if (c) {
            tx = clamp(c.x, m, w - m);
            ty = clamp(c.y - 36, m, h - m);
            valid = true;
          }
        }
      }
      if (!valid && Array.isArray(context.createdWebs) && context.createdWebs.length > 0) {
        const wb = context.createdWebs[0];
        if (wb) {
          tx = clamp(wb.x, m, w - m);
          ty = clamp(wb.y, m, h - m);
          valid = true;
        }
      }
    } else if (this.morphKey === 'blue') {
      // «Водяной перископ»: высокая точка обзора над сектором Мисливця или Провідника
      if (context.acidSpider && !context.acidSpider.exitComplete) {
        const sp = context.acidSpider;
        tx = clamp(sp.x + (sp.x > w * 0.5 ? -155 : 155), m, w - m);
        ty = clamp(Math.min(sp.y - 110, h * 0.34), m, h - m);
        valid = true;
      } else if (Array.isArray(context.centipedes) && context.centipedes.length > 0) {
        const cp = context.centipedes[0];
        tx = clamp(cp.x, m, w - m);
        ty = clamp(cp.y - 80, m, h - m);
        valid = true;
      }
    } else if (this.morphKey === 'yellow') {
      // «Калейдоскоп-дирижёр»: при активных Вогниках или Ліквідаторе
      if (Array.isArray(context.fireflies) && context.fireflies.length >= 3) {
        tx = clamp(w * randomBetween(0.32, 0.68), m, w - m);
        ty = clamp(h * randomBetween(0.28, 0.56), m, h - m);
        valid = true;
      } else if (Array.isArray(context.stagBeetles) && context.stagBeetles.length > 0) {
        const b = context.stagBeetles[0];
        tx = clamp(b.x, m, w - m);
        ty = clamp(b.y - 105, m, h - m);
        valid = true;
      }
    } else if (this.morphKey === 'red') {
      // «Алый рикошет»: дразнит Мисливця / сеть Домовика / редкая дуэль взглядов с Регентом
      if (context.acidSpider && !context.acidSpider.exitComplete && (context.acidSpider.state === 'patrol' || context.acidSpider.state === 'prowl')) {
        const sp = context.acidSpider;
        tx = clamp(sp.x + (sp.x > w * 0.5 ? -110 : 110), m, w - m);
        ty = clamp(sp.y - 75, m, h - m);
        valid = true;
      } else if (
        context.mantis &&
        !context.mantis.exitComplete &&
        !context.mantis.isExiting &&
        this._mantisDuelCooldown <= 0 &&
        (context.mantis.state === 'corner_watch' || context.mantis.state === 'patrol')
      ) {
        const mn = context.mantis;
        tx = clamp(mn.x + (mn.x > w * 0.5 ? -125 : 125), m, w - m);
        ty = clamp(mn.y - 45, m, h - m);
        valid = true;
      } else if (context.gentleSpider && !context.gentleSpider.exitComplete && context.gentleSpider.customWeb && context.gentleSpider.customWeb.active) {
        tx = clamp(context.gentleSpider.customWeb.centerX, m, w - m);
        ty = clamp(context.gentleSpider.customWeb.centerY, m, h - m);
        valid = true;
      }
    } else if (this.morphKey === 'black') {
      // «Зеркало пустоты» / «Эхо у края»: у дыр или Эхо-моли
      if (context.echoMoth && context.echoMoth.isVisibleForFollowers && context.echoMoth.isVisibleForFollowers() && context.echoMoth.state === 'roam') {
        tx = clamp(context.echoMoth.x, m, w - m);
        ty = clamp(context.echoMoth.y, m, h - m);
        valid = true;
      } else if (Array.isArray(context.damageMarks) && context.damageMarks.length > 0) {
        const dm = context.damageMarks[0];
        if (dm && !dm.healing) {
          tx = clamp(dm.x, m, w - m);
          ty = clamp(dm.y, m, h - m);
          valid = true;
        }
      }
    }

    if (!valid) return false;

    this.ritualCharges = 0;
    this.ritualTargetX = tx;
    this.ritualTargetY = ty;
    this.ritualTimer = isOnBattery ? randomBetween(2.6, 3.4) : randomBetween(3.6, 4.8);
    this.ritualPhase = 0;
    this.ritualTriggered = false;
    this.state = 'morph_ritual';
    this.crystalFlash = 0.85;
    return true;
  }

  triggerMorphRitualEffect(w, h, context) {
    this.ritualTriggered = true;
    this.crystalFlash = 1.0;
    this.spawnTailSpark(this.crystalHue, 3.2);

    const colorLockBusy = Boolean(context.colorLock && (context.colorLock.phase === 'sweeping' || context.colorLock.phase === 'locked'));
    if (this.morphKey === 'green') {
      // «Сад на стекле»: мягкая волна на сетях, тёплый тон друз, leaf_sway у emerald_leaf Регента
      const gSp = context.gentleSpider;
      const gWebRef =
        (gSp && gSp.customWeb && gSp.customWeb.active && gSp.customWeb) ||
        (gSp && gSp.cornerWeb && gSp.cornerWeb) ||
        (Array.isArray(context.createdWebs) && context.createdWebs[0] && context.createdWebs[0].ref) ||
        null;
      const gOwner = (gSp && (gSp.customWeb === gWebRef || gSp.cornerWeb === gWebRef)) ? 'gentle_spider' : 'realistic_spider';
      this.pushNymphWebPulse(context, this.x, this.y, gOwner, gWebRef, 1.55);
      if (!colorLockBusy && Array.isArray(context.stickInsects)) {
        for (let i = 0; i < context.stickInsects.length; i += 1) {
          const st = context.stickInsects[i];
          if (st && typeof st.applyResonanceTone === 'function') {
            st.applyResonanceTone(146, 72, 58, 7.5, { mode: 'nymph_garden', maxGlow: 0.42 });
          }
        }
      }
      const mn = context.mantis;
      if (mn && !mn.exitComplete && mn.morphKey === 'emerald_leaf' && (mn.state === 'corner_watch' || mn.state === 'patrol')) {
        mn.walkStyle = 'leaf_sway';
      }
    } else if (this.morphKey === 'blue') {
      // «Водяной перископ»: смена маршрута Провідника в обход зоны Мисливця
      const acid = context.acidSpider;
      if (Array.isArray(context.centipedes)) {
        for (let i = 0; i < context.centipedes.length; i += 1) {
          const cp = context.centipedes[i];
          if (!cp || cp.exitComplete || cp._sceneSlotLock || cp.state === 'coiled' || cp.state === 'coiling') continue;
          const awayAng = acid && !acid.exitComplete
            ? Math.atan2(cp.y - acid.y, cp.x - acid.x)
            : Math.atan2(this.y - cp.y, this.x - cp.x);
          cp.heading = normalizeAngle(awayAng);
          if (!colorLockBusy) {
            cp.hue = lerpHue(cp.hue || 200, 204, 0.4);
          }
        }
      }
    } else if (this.morphKey === 'yellow') {
      // «Калейдоскоп-дирижёр»: пульс рогов Ліквідатора + запрос на фигуру Вогников
      if (!colorLockBusy && Array.isArray(context.stagBeetles)) {
        for (let i = 0; i < context.stagBeetles.length; i += 1) {
          const b = context.stagBeetles[i];
          if (b && !b.exitComplete && !b.cleanupSweepMode && typeof b.applyHornColorOverride === 'function') {
            b.applyHornColorOverride(44, 14, { source: 'resonance', sat: 82, lit: 56 });
          }
        }
      }
      if (!colorLockBusy && typeof context.onYellowNymphKaleidoscope === 'function') {
        context.onYellowNymphKaleidoscope();
      }
    } else if (this.morphKey === 'red') {
      // «Алый рикошет»: ложный рывок Мисливця / перетяжка нити Домовиком / дуэль взглядов с Регентом
      const acid = context.acidSpider;
      if (acid && !acid.exitComplete && (acid.state === 'patrol' || acid.state === 'prowl')) {
        const dxA = acid.x - this.x;
        const dyA = acid.y - this.y;
        if (dxA * dxA + dyA * dyA < 220 * 220) {
          acid.heading = Math.atan2(-dyA, -dxA);
          acid.stateTimer = Math.min(acid.stateTimer || 1.2, 0.9);
        }
      }
      const gSp = context.gentleSpider;
      const rWebRef =
        (gSp && gSp.customWeb && gSp.customWeb.active && gSp.customWeb) ||
        (gSp && gSp.cornerWeb && gSp.cornerWeb) ||
        null;
      this.pushNymphWebPulse(context, this.x, this.y, 'gentle_spider', rWebRef, 1.35);
      const mn = context.mantis;
      if (mn && !mn.exitComplete && (mn.state === 'corner_watch' || mn.state === 'patrol')) {
        const dxM = mn.x - this.x;
        const dyM = mn.y - this.y;
        if (dxM * dxM + dyM * dyM < 230 * 230) {
          mn.heading = Math.atan2(-dyM, -dxM);
          this._mantisDuelCooldown = 55;
        }
      }
    } else if (this.morphKey === 'black') {
      // «Зеркало пустоты» + «Эхо у края»: инверсия приманок для Моли, оттенок Провіднику, мягкий пролёт Ехо-моли
      if (Array.isArray(context.moths)) {
        for (let i = 0; i < context.moths.length; i += 1) {
          const mt = context.moths[i];
          if (!mt || mt.exitComplete || mt.isCaught || mt.tangledInWeb || mt._sceneSlotLock) continue;
          const dxMt = mt.x - this.x;
          const dyMt = mt.y - this.y;
          if (dxMt * dxMt + dyMt * dyMt < 230 * 230) {
            mt.angle = normalizeAngle(mt.angle + Math.PI * 0.72);
          }
        }
      }
      if (Array.isArray(context.centipedes)) {
        for (let i = 0; i < context.centipedes.length; i += 1) {
          const cp = context.centipedes[i];
          if (cp && !cp.exitComplete && !cp._sceneSlotLock) {
            cp.hue = lerpHue(cp.hue || 260, 274, 0.5);
          }
        }
      }
      const em = context.echoMoth;
      if (em && em.state === 'roam' && !em.isExiting && em.state !== 'dark_flash') {
        em.angle = normalizeAngle(Math.atan2(this.y - em.y, this.x - em.x) + 0.45);
      }
    }
  }

  triggerRescueGratitudeEcho(target, role, context) {
    // 3-й такт спасения: благодарность спасённого + тихий блик Кристала + выравнивание Провідника
    if (role === 'firefly' && target && !target.exitComplete) {
      if (typeof target.receiveClickWave === 'function') {
        target.receiveClickWave(this.morph.crystalHue, 0, 2.4);
      }
      target.pulsePhase += 1.6;
    } else if (role === 'moth' && target && !target.exitComplete) {
      target.wingFold = 0;
      target.fearTimer = 0;
      target.angle = normalizeAngle(target.angle + 1.35);
      target.wingPhase += 2.2;
    }

    // Ближайший Кристал даёт тихий блик
    if (Array.isArray(context.stickInsects)) {
      let nearestSt = null;
      let bestDSq = 340 * 340;
      for (let i = 0; i < context.stickInsects.length; i += 1) {
        const st = context.stickInsects[i];
        if (!st || st.exitComplete || typeof st.applyResonanceTone !== 'function') continue;
        const dx = st.x - this.x;
        const dy = st.y - this.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDSq) {
          bestDSq = dSq;
          nearestSt = st;
        }
      }
      if (nearestSt) {
        nearestSt.applyResonanceTone(this.morph.crystalHue, 68, 56, 4.5, {
          mode: 'nymph_echo',
          maxGlow: 0.36
        });
      }
    }

    // Ближайший Провідник выравнивает курс
    if (Array.isArray(context.centipedes)) {
      let nearestCp = null;
      let bestDSq = 360 * 360;
      for (let i = 0; i < context.centipedes.length; i += 1) {
        const cp = context.centipedes[i];
        if (!cp || cp.exitComplete || cp._sceneSlotLock || cp.state === 'coiled' || cp.state === 'coiling') continue;
        const dx = cp.x - this.x;
        const dy = cp.y - this.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDSq) {
          bestDSq = dSq;
          nearestCp = cp;
        }
      }
      if (nearestCp) {
        nearestCp.heading = normalizeAngle(Math.atan2(this.y - nearestCp.y, this.x - nearestCp.x));
        nearestCp.hue = lerpHue(nearestCp.hue || 180, this.morph.crystalHue, 0.35);
      }
    }
  }

  tryStartLeadFlock(w, h, context, isOnBattery) {
    this.releaseFlock();
    let count = 0;

    // Собираем до 4 свободных участников (Вогники, Моль, при возможности 1 Провідник)
    const fireflies = context.fireflies;
    if (Array.isArray(fireflies)) {
      for (let i = 0; i < fireflies.length && count < 2; i += 1) {
        const f = fireflies[i];
        if (!f || f.exitComplete || f.isExiting || f.isEntering || f.isTangled || f.isConsumed || f._sceneSlotLock || f.mantisConduct) {
          continue;
        }
        const slot = this.flockSlots[count];
        slot.ref = f;
        slot.role = 'firefly';
        slot.targetX = this.x;
        slot.targetY = this.y;
        f.dragonflyLead = { leader: this, slot };
        count += 1;
      }
    }

    const moths = context.moths;
    if (Array.isArray(moths)) {
      for (let i = 0; i < moths.length && count < 3; i += 1) {
        const m = moths[i];
        if (
          !m ||
          m.exitComplete ||
          m.isExiting ||
          m.isEntering ||
          m.isCaught ||
          m.tangledInWeb ||
          m._sceneSlotLock ||
          m.mantisConduct ||
          m.state === 'targeted' ||
          m.state === 'cocooned' ||
          m.state === 'eliminated'
        ) {
          continue;
        }
        const slot = this.flockSlots[count];
        slot.ref = m;
        slot.role = 'moth';
        slot.targetX = this.x;
        slot.targetY = this.y;
        m.dragonflyLead = { leader: this, slot };
        count += 1;
      }
    }

    const centipedes = context.centipedes;
    if (Array.isArray(centipedes) && count < MAX_FLOCK_SLOTS) {
      for (let i = 0; i < centipedes.length; i += 1) {
        const c = centipedes[i];
        if (
          !c ||
          c.exitComplete ||
          c.isExiting ||
          c.isEntering ||
          c._sceneSlotLock ||
          c.mantisConduct ||
          c.state === 'coiled' ||
          c.state === 'coiling' ||
          c.state === 'rescue_move' ||
          c.state === 'freeing' ||
          c.state === 'transfer_light'
        ) {
          continue;
        }
        const slot = this.flockSlots[count];
        slot.ref = c;
        slot.role = 'centipede';
        slot.targetX = this.x;
        slot.targetY = this.y;
        c.dragonflyLead = { leader: this, slot };
        count += 1;
        break;
      }
    }

    // Добираем светлячком/молью, если ещё < 2
    if (count < 2 && Array.isArray(fireflies)) {
      for (let i = 0; i < fireflies.length && count < 2; i += 1) {
        const f = fireflies[i];
        if (!f || f.dragonflyLead || f.exitComplete || f.isExiting || f.isTangled || f.isConsumed || f._sceneSlotLock || f.mantisConduct) {
          continue;
        }
        const slot = this.flockSlots[count];
        slot.ref = f;
        slot.role = 'firefly';
        slot.targetX = this.x;
        slot.targetY = this.y;
        f.dragonflyLead = { leader: this, slot };
        count += 1;
      }
    }

    if (count < 2) {
      this.releaseFlock();
      return false;
    }

    this.flockCount = count;
    this.state = 'lead_flock';
    this.leadTimer = isOnBattery ? randomBetween(5.0, 7.0) : randomBetween(7.5, 10.5);
    this.leadWaypointTimer = 0;
    this.leadPhase = 0;
    this._corridorEchoDone = false;
    this.crystalFlash = 0.75;
    this.resetTrailBuffer();
    this.pickLeadDestination(w, h, context);
    return true;
  }

  pickLeadDestination(w, h, context) {
    const m = this.margin + 36;
    let ax = clamp(w * randomBetween(0.24, 0.76), m, Math.max(m + 20, w - m));
    let ay = clamp(h * randomBetween(0.22, 0.72), m, Math.max(m + 20, h - m));

    if (this.morphKey === 'green' && Array.isArray(context.stickInsects) && context.stickInsects.length > 0) {
      const st = context.stickInsects[0];
      if (st && typeof st.getCrystalClusterWorldCenter === 'function') {
        const c = st.getCrystalClusterWorldCenter();
        if (c) {
          ax = clamp(c.x, m, w - m);
          ay = clamp(c.y - 24, m, h - m);
        }
      }
    } else if (this.morphKey === 'yellow' && Array.isArray(context.stagBeetles) && context.stagBeetles.length > 0) {
      const b = context.stagBeetles[0];
      if (b && !b.exitComplete) {
        ax = clamp(b.x, m, w - m);
        ay = clamp(b.y - 110, m, h - m);
      }
    } else if (this.morphKey === 'red' && context.acidSpider && !context.acidSpider.exitComplete) {
      const sp = context.acidSpider;
      ax = clamp(sp.x + (sp.x > w * 0.5 ? -135 : 135), m, w - m);
      ay = clamp(sp.y + (sp.y > h * 0.5 ? -105 : 105), m, h - m);
    } else if (this.morphKey === 'black') {
      if (context.echoMoth && context.echoMoth.isVisibleForFollowers && context.echoMoth.isVisibleForFollowers()) {
        ax = clamp(context.echoMoth.x, m, w - m);
        ay = clamp(context.echoMoth.y, m, h - m);
      } else if (Array.isArray(context.damageMarks) && context.damageMarks.length > 0) {
        const dm = context.damageMarks[Math.floor(Math.random() * context.damageMarks.length)];
        if (dm && !dm.healing) {
          ax = clamp(dm.x, m, w - m);
          ay = clamp(dm.y, m, h - m);
        }
      }
    }

    this.leadAnchorX = ax;
    this.leadAnchorY = ay;
  }

  updateFlockTrailTargets(w, h) {
    const m = 34;
    for (let i = 0; i < this.flockCount; i += 1) {
      const slot = this.flockSlots[i];
      const ref = slot.ref;
      if (
        !ref ||
        ref.exitComplete ||
        ref.isExiting ||
        ref._sceneSlotLock ||
        ref.mantisConduct ||
        (slot.role === 'firefly' && (ref.isTangled || ref.isConsumed)) ||
        (slot.role === 'moth' && (ref.isCaught || ref.tangledInWeb || ref.state === 'targeted' || ref.state === 'cocooned'))
      ) {
        if (ref && ref.dragonflyLead && ref.dragonflyLead.leader === this) {
          ref.dragonflyLead = null;
        }
        slot.ref = null;
        slot.role = '';
        continue;
      }

      const idx = (this.trailHead - slot.trailIndex + TRAIL_BUFFER_SIZE * 2) % TRAIL_BUFFER_SIZE;
      const baseX = this.trailX[idx];
      const baseY = this.trailY[idx];
      const perpX = -Math.sin(this.angle);
      const perpY = Math.cos(this.angle);
      const sway = Math.sin(this.leadPhase * 2.4 + i * 1.3) * 8;

      slot.targetX = clamp(baseX + perpX * (slot.lateralOffset + sway), m, Math.max(m + 10, w - m));
      slot.targetY = clamp(baseY + perpY * (slot.lateralOffset + sway), m, Math.max(m + 10, h - m));
    }
  }

  updateLegsGait(dt, isMoving) {
    if (this.legDeploy <= 0.05) return;
    const cosA = Math.cos(this.angle);
    const sinA = Math.sin(this.angle);

    if (this.gaitCooldown > 0) this.gaitCooldown -= dt;

    let anyStepping = false;
    for (let i = 0; i < LEG_SPECS.length; i += 1) {
      const leg = this.legs[i];
      if (leg.stepping) {
        anyStepping = true;
        leg.stepProgress = Math.min(1, leg.stepProgress + dt * 6.8);
        const t = leg.stepProgress;
        const smooth = t * t * (3 - 2 * t);
        leg.footX = lerp(leg.startX, leg.targetX, smooth);
        leg.footY = lerp(leg.startY, leg.targetY, smooth);
        leg.lift = Math.sin(t * Math.PI) * 3.8;
        if (leg.stepProgress >= 1) {
          leg.stepping = false;
          leg.lift = 0;
        }
      }
    }

    if (!isMoving) {
      // Мягко подравниваем лапки при посадке
      for (let i = 0; i < LEG_SPECS.length; i += 1) {
        const sp = LEG_SPECS[i];
        const leg = this.legs[i];
        const rx = sp.restX * this.scale;
        const ry = sp.restY * this.scale;
        const idealX = this.x + rx * cosA - ry * sinA;
        const idealY = this.y + rx * sinA + ry * cosA;
        leg.footX = lerp(leg.footX, idealX, Math.min(1, dt * 8));
        leg.footY = lerp(leg.footY, idealY, Math.min(1, dt * 8));
        leg.lift = 0;
      }
      return;
    }

    // Шахматная походка для 4 пар (8 лапок): чередуем группы (pair + side)
    if (!anyStepping && this.gaitCooldown <= 0) {
      let triggered = false;
      for (let i = 0; i < LEG_SPECS.length; i += 1) {
        const sp = LEG_SPECS[i];
        const group = (sp.pair + (sp.side > 0 ? 1 : 0)) % 2;
        if (group !== this.stepGroup) continue;

        const leg = this.legs[i];
        const rx = (sp.restX + 2.6) * this.scale;
        const ry = sp.restY * this.scale;
        const idealX = this.x + rx * cosA - ry * sinA;
        const idealY = this.y + rx * sinA + ry * cosA;
        const d = Math.hypot(idealX - leg.footX, idealY - leg.footY);
        if (d > 3.4) {
          leg.startX = leg.footX;
          leg.startY = leg.footY;
          leg.targetX = idealX;
          leg.targetY = idealY;
          leg.stepping = true;
          leg.stepProgress = 0;
          triggered = true;
        }
      }
      if (triggered) {
        this.stepGroup = 1 - this.stepGroup;
        this.gaitCooldown = 0.08;
      }
    }
  }

  update(dt, cursorX, cursorY, boundsWidth, boundsHeight, context = {}) {
    if (this.exitComplete) return;
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const idleBlend = typeof context.idleBlend === 'number' ? context.idleBlend : 0;
    const isOnBattery = Boolean(context.isOnBattery);
    this._lastIdleBlend = idleBlend;
    this._lastIsOnBattery = isOnBattery;

    if (this.clickCooldown > 0) this.clickCooldown = Math.max(0, this.clickCooldown - dt);
    if (this.rescueCooldown > 0) this.rescueCooldown = Math.max(0, this.rescueCooldown - dt);
    if (this.leadCooldown > 0) this.leadCooldown = Math.max(0, this.leadCooldown - dt);
    if (this.ritualCooldown > 0) this.ritualCooldown = Math.max(0, this.ritualCooldown - dt);
    if (this._lastRescuedCooldown > 0) this._lastRescuedCooldown = Math.max(0, this._lastRescuedCooldown - dt);
    if (this._mantisDuelCooldown > 0) this._mantisDuelCooldown = Math.max(0, this._mantisDuelCooldown - dt);
    if (this.settleDelay > 0) this.settleDelay = Math.max(0, this.settleDelay - dt);
    if (this.crystalFlash > 0) this.crystalFlash = Math.max(0, this.crystalFlash - dt * 1.45);

    // Пробуждение после глубокого сна — мягкий рывок без шторма (не сбиваем ручную фиксацию на месте)
    if (context.wakeCascadeId && context.wakeCascadeId !== this._lastWakeId) {
      this._lastWakeId = context.wakeCascadeId;
      if (!this.pinnedStay && (this.state === 'crawl' || this.state === 'land')) {
        this.state = 'hover';
        this.stateTimer = randomBetween(1.4, 2.4);
      }
    }

    // Расчёт уровня тревоги (рядом сеть или хищник) для кристаллика
    let targetAlert = 0;
    const acid = context.acidSpider;
    if (acid && !acid.exitComplete) {
      const dxA = acid.x - this.x;
      const dyA = acid.y - this.y;
      if (dxA * dxA + dyA * dyA < 145 * 145) {
        targetAlert = Math.max(targetAlert, 0.75);
      }
    }
    const gentle = context.gentleSpider;
    if (gentle && !gentle.exitComplete && gentle.predatorMode) {
      const dxG = gentle.x - this.x;
      const dyG = gentle.y - this.y;
      if (dxG * dxG + dyG * dyG < 150 * 150) {
        targetAlert = Math.max(targetAlert, 0.9);
      }
    }
    this.alertBlend += (targetAlert - this.alertBlend) * Math.min(1, dt * 4.5);

    // Целевой тон кристаллика (учитываем режим «кисти», белый оттенок и глобальный цветовой замок)
    const cl = context.colorLock;
    let targetHue = this.morph.crystalHue;
    let targetWhite = 0;
    if (this.state === 'painting_sweep' || (this.brushActive && cl && (cl.phase === 'sweeping' || cl.phase === 'locked'))) {
      targetHue = this.brushHue;
      targetWhite = this.brushIsWhite ? 1 : 0;
    } else if (cl && cl.phase === 'locked') {
      targetHue = cl.glowHue;
      targetWhite = cl.isWhite ? 1 : 0;
    } else if (cl && cl.phase === 'releasing') {
      targetHue = lerpHue(this.morph.crystalHue, cl.glowHue, clamp(cl.strength || 0, 0, 1));
      targetWhite = cl.isWhite ? clamp(cl.strength || 0, 0, 1) : 0;
    } else if (this.state === 'rescue_moth' || this.state === 'rescue_firefly') {
      targetHue = 186;
    } else if (this.state === 'lead_flock') {
      targetHue = (this.morph.crystalHue + Math.sin(this.leadPhase * 2.2) * 24 + 360) % 360;
    } else if (this.alertBlend > 0.35) {
      targetHue = 18;
    }
    this.crystalHue = lerpHue(this.crystalHue, targetHue, Math.min(1, dt * 5.8));
    this._tailWhiteBlend += (targetWhite - this._tailWhiteBlend) * Math.min(1, dt * 5.8);
    this.crystalPulsePhase += dt * (
      this.state === 'painting_sweep'
        ? 7.2
        : this.state === 'lead_flock'
          ? 5.2
          : this.state === 'rescue_moth' || this.state === 'rescue_firefly'
            ? 8.5
            : 2.6
    );

    // Плавное раскрытие/сворачивание кольца 5 кристалликов
    const palTarget = this.paletteOpen ? 1 : 0;
    const palRate = this.paletteOpen ? 7.5 : 8.5;
    this.paletteBlend += (palTarget - this.paletteBlend) * Math.min(1, dt * palRate);
    if (!this.paletteOpen && this.paletteBlend < 0.01) {
      this.paletteBlend = 0;
    }
    if (this.paletteBlend > 0.01) {
      this.updatePaletteSlotPositions(w, h);
    }

    // Запись шлейфа раз в 0.08 сек
    this.trailSampleTimer -= dt;
    if (this.trailSampleTimer <= 0) {
      this.trailSampleTimer = 0.08;
      this.recordTrailPoint();
    }

    // Периодическая проверка триггеров спасения, ритуалов и ведения (раз в 0.6–1.2 сек, реже на батарее/во сне)
    this.rescueScanTimer -= dt;
    if (this.rescueScanTimer <= 0) {
      const scanMul = (isOnBattery ? 1.55 : 1.0) * (idleBlend > 0.3 ? 1.7 : 1.0);
      this.rescueScanTimer = randomBetween(0.62, 1.15) * scanMul;
      this.scanForRescueOrLead(w, h, context, isOnBattery, idleBlend);
    }

    // Мягкая реакция на близкий курсор (отключена в закреплённом режиме)
    const hasCursor = cursorX > -5000 && cursorY > -5000;
    if (hasCursor && !this.pinnedStay && !this.isEntering && !this.isExiting && this.state !== 'rescue_moth' && this.state !== 'rescue_firefly' && this.state !== 'perch_palette' && this.state !== 'painting_sweep') {
      const cdx = this.x - cursorX;
      const cdy = this.y - cursorY;
      const cdist = Math.hypot(cdx, cdy);
      const fearR = this.morphKey === 'blue' ? 92 : this.morphKey === 'red' ? 48 : 66;
      if (cdist < fearR && cdist > 1) {
        if (this.state === 'crawl' || this.state === 'land') {
          const awayAng = Math.atan2(cdy, cdx);
          this.startDartToPoint(this.x + Math.cos(awayAng) * 165, this.y + Math.sin(awayAng) * 145, w, h, true);
        }
      }
    }

    const oldAngle = this.angle;
    let isCrawlingMove = false;

    if (this.state === 'entering') {
      this.flightHeight = Math.min(1, this.flightHeight + dt * 4);
      this.legDeploy = Math.max(0, this.legDeploy - dt * 5);
      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 22 && this.y >= this.margin) {
        this.isEntering = false;
        this.state = 'hover';
        this.stateTimer = randomBetween(1.6, 3.0);
      } else {
        const desired = Math.atan2(dy, dx);
        const angDiff = normalizeAngle(desired - this.angle);
        this.angle = normalizeAngle(this.angle + angDiff * Math.min(1, dt * 5.2));
        const align = clamp(0.28 + 0.72 * Math.max(0, Math.cos(angDiff)), 0.28, 1);
        const targetSpd = lerp(55, 165, clamp(dist / 160, 0, 1)) * align;
        this.speed += (targetSpd - this.speed) * Math.min(1, dt * 5.5);
        this.x += Math.cos(this.angle) * this.speed * dt;
        this.y += Math.sin(this.angle) * this.speed * dt;
      }
    } else if (this.state === 'exiting') {
      this.flightHeight = Math.min(1, this.flightHeight + dt * 4.5);
      this.legDeploy = Math.max(0, this.legDeploy - dt * 6.0);
      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const dist = Math.hypot(dx, dy);
      const desired = Math.atan2(dy, dx);
      const angDiff = normalizeAngle(desired - this.angle);
      this.angle = normalizeAngle(this.angle + angDiff * Math.min(1, dt * 5.6));
      const align = clamp(0.32 + 0.68 * Math.max(0, Math.cos(angDiff)), 0.32, 1);
      const targetSpd = 205 * align;
      this.speed += (targetSpd - this.speed) * Math.min(1, dt * 5.0);
      this.x += Math.cos(this.angle) * this.speed * dt;
      this.y += Math.sin(this.angle) * this.speed * dt;
      if (this.y < -56 || dist < 14) {
        this.exitComplete = true;
        this.isExiting = false;
      }
    } else if (this.state === 'perch_palette') {
      // Посадка с раскрытым кольцом 5 кристалликов оттенков (слой сразу после Ліквідатора)
      this.flightHeight = Math.max(0, this.flightHeight - dt * 3.8);
      this.legDeploy = Math.min(1, this.legDeploy + dt * 4.2);
      this.x = lerp(this.x, this.targetX, Math.min(1, dt * 7.0));
      this.y = lerp(this.y, this.targetY, Math.min(1, dt * 7.0));
      if (hasCursor) {
        this.paletteHoveredIndex = this.hitTestPaletteCrystal(cursorX, cursorY);
      } else {
        this.paletteHoveredIndex = -1;
      }
      if (!this.paletteOpen && this.paletteBlend <= 0.02) {
        if (this.pinnedStay) {
          this.state = 'pinned_stay';
          this.pinSubState = this.flightHeight > 0.15 ? 'mini_land' : 'sit';
          this.pinActionTimer = randomBetween(1.4, 2.8);
        } else {
          this.state = 'hover';
          this.stateTimer = randomBetween(1.4, 2.2);
        }
      }
    } else if (this.state === 'pinned_stay') {
      // Режим «Стоп на месте» (двойной клик): мелкая мимика на одной точке до повторного двойного клика
      if (this.pinWingShakeTimer > 0) {
        this.pinWingShakeTimer = Math.max(0, this.pinWingShakeTimer - dt);
      }
      const idleSlowMul = (isOnBattery ? 1.35 : 1.0) * (idleBlend > 0.3 ? 1.45 : 1.0);

      if (this.pinSubState === 'return_to_pin') {
        this.flightHeight = Math.min(1, this.flightHeight + dt * 4.5);
        this.legDeploy = Math.max(0, this.legDeploy - dt * 5.5);
        const dx = this.pinX - this.x;
        const dy = this.pinY - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 18) {
          this.pinSubState = 'mini_land';
        } else {
          const desired = Math.atan2(dy, dx);
          const angDiff = normalizeAngle(desired - this.angle);
          this.angle = normalizeAngle(this.angle + angDiff * Math.min(1, dt * 8.5));
          const align = clamp(0.35 + 0.65 * Math.max(0, Math.cos(angDiff)), 0.35, 1);
          const spd = clamp(dist * 2.8, 95, 240) * align;
          this.x = clamp(this.x + Math.cos(this.angle) * spd * dt, 22, w - 22);
          this.y = clamp(this.y + Math.sin(this.angle) * spd * dt, 22, h - 22);
        }
      } else if (this.pinSubState === 'mini_land') {
        this.x = lerp(this.x, this.pinX, Math.min(1, dt * 5.5));
        this.y = lerp(this.y, this.pinY, Math.min(1, dt * 5.5));
        this.flightHeight = Math.max(0, this.flightHeight - dt * 2.6);
        this.legDeploy = Math.min(1, this.legDeploy + dt * 3.0);
        if (this.flightHeight <= 0.02 && Math.hypot(this.pinX - this.x, this.pinY - this.y) <= 3.5) {
          this.x = this.pinX;
          this.y = this.pinY;
          this.flightHeight = 0;
          this.legDeploy = 1;
          this.snapLegsToBody();
          this.pinSubState = 'sit';
          this.pinActionTimer = randomBetween(1.8, 3.6) * idleSlowMul;
        }
      } else if (this.pinSubState === 'sit') {
        this.x = lerp(this.x, this.pinX, Math.min(1, dt * 8.0));
        this.y = lerp(this.y, this.pinY, Math.min(1, dt * 8.0));
        this.flightHeight = 0;
        this.legDeploy = 1;
        this.pinActionTimer -= dt;
        if (this.pinActionTimer <= 0) {
          const r = Math.random();
          if (r < 0.36) {
            this.pinSubState = 'look';
            if (hasCursor && Math.hypot(cursorX - this.x, cursorY - this.y) < 260) {
              this.pinLookTargetAngle = Math.atan2(cursorY - this.y, cursorX - this.x);
            } else {
              const turnDir = Math.random() < 0.5 ? -1 : 1;
              this.pinLookTargetAngle = normalizeAngle(this.angle + turnDir * randomBetween(0.45, 1.3));
            }
            this.pinLookGlancesLeft = Math.random() < 0.45 ? 1 : 0;
            this.pinActionTimer = randomBetween(1.2, 2.2);
          } else if (r < 0.66) {
            this.pinSubState = 'wing_shake';
            this.pinWingShakeTimer = randomBetween(0.48, 0.78);
            this.pinActionTimer = this.pinWingShakeTimer + randomBetween(0.4, 0.8);
          } else if (r < 0.90) {
            this.pinSubState = 'mini_hover';
            this.pinHoverPhase = 0;
            this.pinActionTimer = randomBetween(2.2, 4.0) * (isOnBattery ? 0.75 : 1.0);
          } else {
            this.pinActionTimer = randomBetween(1.6, 3.2) * idleSlowMul;
          }
        }
      } else if (this.pinSubState === 'look') {
        this.x = lerp(this.x, this.pinX, Math.min(1, dt * 8.0));
        this.y = lerp(this.y, this.pinY, Math.min(1, dt * 8.0));
        this.flightHeight = 0;
        this.legDeploy = 1;
        const diff = normalizeAngle(this.pinLookTargetAngle - this.angle);
        this.angle = normalizeAngle(this.angle + diff * Math.min(1, dt * 3.8));
        if (Math.abs(diff) > 0.08) {
          isCrawlingMove = true;
        }
        this.pinActionTimer -= dt;
        if (this.pinActionTimer <= 0) {
          if (this.pinLookGlancesLeft > 0) {
            this.pinLookGlancesLeft -= 1;
            const oppDir = diff >= 0 ? -1 : 1;
            this.pinLookTargetAngle = normalizeAngle(this.angle + oppDir * randomBetween(0.5, 1.1));
            this.pinActionTimer = randomBetween(1.0, 1.8);
          } else {
            this.pinSubState = 'sit';
            this.pinActionTimer = randomBetween(1.8, 3.6) * idleSlowMul;
          }
        }
      } else if (this.pinSubState === 'wing_shake') {
        this.x = lerp(this.x, this.pinX, Math.min(1, dt * 8.0));
        this.y = lerp(this.y, this.pinY, Math.min(1, dt * 8.0));
        this.flightHeight = 0;
        this.legDeploy = 1;
        this.pinActionTimer -= dt;
        if (this.pinActionTimer <= 0) {
          this.pinWingShakeTimer = 0;
          this.pinSubState = 'sit';
          this.pinActionTimer = randomBetween(1.8, 3.4) * idleSlowMul;
        }
      } else if (this.pinSubState === 'mini_hover') {
        this.flightHeight = Math.min(1, this.flightHeight + dt * 3.8);
        this.legDeploy = Math.max(0, this.legDeploy - dt * 5.2);
        this.pinHoverPhase += dt;
        const hx = this.pinX + Math.sin(this.pinHoverPhase * 1.9) * 11;
        const hy = this.pinY + Math.sin(this.pinHoverPhase * 3.8) * 6 - 3;
        this.x = lerp(this.x, clamp(hx, this.margin, w - this.margin), Math.min(1, dt * 5.5));
        this.y = lerp(this.y, clamp(hy, this.margin, h - this.margin), Math.min(1, dt * 5.5));
        this.angle = normalizeAngle(this.angle + Math.sin(this.pinHoverPhase * 1.4) * 0.65 * dt);
        this.pinActionTimer -= dt;
        if (this.pinActionTimer <= 0) {
          this.pinSubState = 'mini_land';
        }
      }
    } else if (this.state === 'painting_sweep') {
      // Полёт-«кисть» для точного контактного окрашивания существ (включая плавный провод хвостом по рогам Ліквідатора в засаде)
      this.flightHeight = Math.min(1, this.flightHeight + dt * 5.0);
      this.legDeploy = Math.max(0, this.legDeploy - dt * 6.0);
      const edgePad = 22;

      if (this.paintStrokeTimer > 0) {
        this.paintStrokeTimer = Math.max(0, this.paintStrokeTimer - dt);
        this.hoverBobPhase += dt * 5.5;
        this.x = clamp(this.x + Math.cos(this.hoverBobPhase) * 14 * dt, edgePad, w - edgePad);
        this.y = clamp(this.y + Math.sin(this.hoverBobPhase * 1.2) * 14 * dt, edgePad, h - edgePad);
        if (this.paintStrokeTimer <= 0) {
          this.paintTarget = null;
          this.paintApproachTimer = 0;
          this.paintSubPhase = 'approach';
        }
      } else {
        if (!this._isValidPaintTarget(this.paintTarget)) {
          this.paintTarget = this._pickNextPaintTarget();
          this.paintApproachTimer = 0;
          this.paintSubPhase = 'approach';
          this.paintSweepProgress = 0;
          this.paintSweepTouched = false;
        }

        if (!this.paintTarget) {
          if (this.paintIsInitialSweep && typeof context.onNymphInitialSweepDone === 'function') {
            context.onNymphInitialSweepDone();
          }
          this.paintIsInitialSweep = false;
          if (this.pinnedStay) {
            this.state = 'pinned_stay';
            this.pinSubState = 'return_to_pin';
          } else {
            this.state = 'hover';
            this.stateTimer = randomBetween(1.4, 2.4);
          }
        } else {
          const pt = this._getPaintTargetPoint(this.paintTarget, this._paintPointOut);
          const isStagTarget = this.paintTarget.id === 'stag_beetle';
          const isAmbushStag = isStagTarget && (
            this.paintTarget.state === 'edge_hide' ||
            this.paintTarget.state === 'entering_hide' ||
            this.paintTarget.state === 'exiting_hide' ||
            pt.y > h - 82
          );

          if (this.paintSubPhase === 'horn_sweep') {
            // Плавный дуговой провод кристалликом хвоста по актуальным координатам рогов жука в засаде
            this.paintSweepProgress = Math.min(1, this.paintSweepProgress + dt / 1.0);
            const t = this.paintSweepProgress;
            const ease = t < 0.5 ? 2 * t * t : 1 - (1 - t) * (1 - t) * 2;
            this.paintSweepHornX = lerp(this.paintSweepHornX, clamp(pt.x, 36, w - 36), Math.min(1, dt * 6));
            this.paintSweepHornY = lerp(this.paintSweepHornY, clamp(pt.y, 56, h - 20), Math.min(1, dt * 6));
            const hx = this.paintSweepHornX;
            const hy = this.paintSweepHornY;
            const side = this.paintSweepSide;

            const bx = clamp(lerp(hx + side * 42, hx - side * 42, ease), 22, w - 22);
            const by = clamp(hy - 52 + Math.sin(ease * Math.PI) * 6, 22, h - 30);
            this.x = lerp(this.x, bx, Math.min(1, dt * 7.5));
            this.y = lerp(this.y, by, Math.min(1, dt * 7.5));

            // Корпус смотрит вверх-от-рогов, чтобы хвостовой кристаллик (~58px сзади) точно прошёлся по рогам
            const desiredAngle = Math.atan2(this.y - hy, this.x - hx);
            this.angle = normalizeAngle(this.angle + normalizeAngle(desiredAngle - this.angle) * Math.min(1, dt * 7.5));

            if (this.paintSweepProgress >= 0.45 && !this.paintSweepTouched) {
              this.paintSweepTouched = true;
              if (typeof context.onNymphPaintTouch === 'function') {
                context.onNymphPaintTouch(this.paintTarget);
              }
              this.crystalFlash = 1.0;
              if (!isOnBattery || idleBlend <= 0.3) {
                for (let sIdx = 0; sIdx < 3; sIdx += 1) {
                  this.spawnTailSpark(this.brushHue, 3.0);
                }
              }
            } else {
              this.sparkTimer -= dt;
              if (this.sparkTimer <= 0 && (!isOnBattery || idleBlend <= 0.3)) {
                this.sparkTimer = 0.14;
                this.spawnTailSpark(this.brushHue, 2.3);
              }
            }

            if (this.paintSweepProgress >= 1) {
              this.paintTarget = null;
              this.paintSubPhase = 'approach';
              this.paintApproachTimer = 0;
              this.paintSweepProgress = 0;
              this.paintSweepTouched = false;
            }
          } else if (isAmbushStag) {
            // Подлёт к точке входа над рогами в засаде (только при реальном подлёте, без покраски издалека)
            const side = this.x >= pt.x ? 1 : -1;
            const safeHornX = clamp(pt.x, 36, w - 36);
            const safeHornY = clamp(pt.y, 56, h - 20);
            const entryX = clamp(safeHornX + side * 44, 24, w - 24);
            const entryY = clamp(safeHornY - 48, 24, h - 38);
            const dx = entryX - this.x;
            const dy = entryY - this.y;
            const dist = Math.hypot(dx, dy);
            this.paintApproachTimer += dt;

            if (dist <= 26) {
              this.paintSubPhase = 'horn_sweep';
              this.paintSweepProgress = 0;
              this.paintSweepTouched = false;
              this.paintSweepSide = side;
              this.paintSweepHornX = safeHornX;
              this.paintSweepHornY = safeHornY;
              this.paintApproachTimer = 0;
            } else if (this.paintApproachTimer >= 10.0) {
              // Защита от застревания: пропускаем недостижимую цель вместо покраски с расстояния
              this.paintTarget = null;
              this.paintApproachTimer = 0;
            } else {
              const desired = Math.atan2(dy, dx);
              const angDiff = normalizeAngle(desired - this.angle);
              this.angle = normalizeAngle(this.angle + angDiff * Math.min(1, dt * 12));
              const align = clamp(0.35 + 0.65 * Math.max(0, Math.cos(angDiff)), 0.35, 1);
              const spd = clamp(dist * 3.6, 175, 420) * align;
              this.x = clamp(this.x + Math.cos(this.angle) * spd * dt, edgePad, w - edgePad);
              this.y = clamp(this.y + Math.sin(this.angle) * spd * dt, edgePad, h - edgePad);

              this.sparkTimer -= dt;
              if (this.sparkTimer <= 0 && (!isOnBattery || idleBlend <= 0.3)) {
                this.sparkTimer = 0.16;
                this.spawnTailSpark(this.brushHue, 2.3);
              }
            }
          } else {
            const dx = pt.x - this.x;
            const dy = pt.y - this.y;
            const dist = Math.hypot(dx, dy);
            const tailDistOffset = 48 * this.scale;
            const tailX = this.x - Math.cos(this.angle) * tailDistOffset;
            const tailY = this.y - Math.sin(this.angle) * tailDistOffset;
            const tailDist = Math.hypot(pt.x - tailX, pt.y - tailY);
            this.paintApproachTimer += dt;
            const touchR = isStagTarget ? 30 : 26;

            if (Math.min(dist, tailDist) <= touchR) {
              if (typeof context.onNymphPaintTouch === 'function') {
                context.onNymphPaintTouch(this.paintTarget);
              }
              this.crystalFlash = 1.0;
              this.paintStrokeTimer = 0.26;
              if (!isOnBattery || idleBlend <= 0.3) {
                for (let sIdx = 0; sIdx < 3; sIdx += 1) {
                  this.spawnTailSpark(this.brushHue, 3.0);
                }
              }
            } else if (this.paintApproachTimer >= 12.0) {
              // Защита от застревания: пропускаем цель, не окрашивая издалека
              this.paintTarget = null;
              this.paintApproachTimer = 0;
            } else {
              const desired = Math.atan2(dy, dx);
              const angDiff = normalizeAngle(desired - this.angle);
              this.angle = normalizeAngle(this.angle + angDiff * Math.min(1, dt * 12));
              const align = clamp(0.35 + 0.65 * Math.max(0, Math.cos(angDiff)), 0.35, 1);
              const spd = clamp(dist * 3.6, 175, 420) * align;
              this.x = clamp(this.x + Math.cos(this.angle) * spd * dt, edgePad, w - edgePad);
              this.y = clamp(this.y + Math.sin(this.angle) * spd * dt, edgePad, h - edgePad);

              this.sparkTimer -= dt;
              if (this.sparkTimer <= 0 && (!isOnBattery || idleBlend <= 0.3)) {
                this.sparkTimer = 0.16;
                this.spawnTailSpark(this.brushHue, 2.3);
              }
            }
          }
        }
      }
    } else if (this.state === 'hover') {
      this.flightHeight = Math.min(1, this.flightHeight + dt * 3.5);
      this.legDeploy = Math.max(0, this.legDeploy - dt * 5.0);
      this.hoverBobPhase += dt * 3.6;
      this.x = clamp(this.x + Math.cos(this.hoverBobPhase * 0.7) * 8 * dt, this.margin, w - this.margin);
      this.y = clamp(this.y + Math.sin(this.hoverBobPhase) * 11 * dt, this.margin, h - this.margin);
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        const landChance = idleBlend > 0.35 ? 0.42 : 0.28;
        if (Math.random() < landChance) {
          this.state = 'land';
          this.stateTimer = randomBetween(0.55, 0.85);
          this.snapLegsToBody();
        } else {
          this.startDartToRandom(w, h, false, context);
        }
      }
    } else if (this.state === 'dart') {
      this.flightHeight = Math.min(1, this.flightHeight + dt * 4.0);
      this.legDeploy = Math.max(0, this.legDeploy - dt * 6.0);
      this.arcProgress = Math.min(1, this.arcProgress + dt / Math.max(0.2, this.arcDuration));
      const t = this.arcProgress;
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) * 0.5;
      const inv = 1 - ease;
      const nx = inv * inv * this.arcStartX + 2 * inv * ease * this.arcControlX + ease * ease * this.targetX;
      const ny = inv * inv * this.arcStartY + 2 * inv * ease * this.arcControlY + ease * ease * this.targetY;
      const vx = nx - this.x;
      const vy = ny - this.y;
      if (vx * vx + vy * vy > 0.04) {
        const desired = Math.atan2(vy, vx);
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 10));
      }
      this.x = clamp(nx, this.margin, w - this.margin);
      this.y = clamp(ny, this.margin, h - this.margin);

      if (this.arcProgress >= 1) {
        if (Math.random() < 0.32) {
          this.state = 'land';
          this.stateTimer = randomBetween(0.55, 0.8);
          this.snapLegsToBody();
        } else {
          this.state = 'hover';
          this.stateTimer = randomBetween(1.4, 3.2) * (1 + idleBlend * 0.6);
        }
      }
    } else if (this.state === 'land') {
      this.flightHeight = Math.max(0, this.flightHeight - dt * 2.4);
      this.legDeploy = Math.min(1, this.legDeploy + dt * 2.8);
      this.stateTimer -= dt;
      if (this.stateTimer <= 0 && this.flightHeight <= 0.02) {
        this.flightHeight = 0;
        this.legDeploy = 1;
        this.state = 'crawl';
        this.stateTimer = randomBetween(2.4, 4.6) * (1 + idleBlend * 0.5);
        const crawlAng = this.angle + randomBetween(-0.6, 0.6);
        const crawlDist = randomBetween(48, 115);
        this.targetX = clamp(this.x + Math.cos(crawlAng) * crawlDist, this.margin + 10, w - this.margin - 10);
        this.targetY = clamp(this.y + Math.sin(crawlAng) * crawlDist, this.margin + 10, h - this.margin - 10);
      }
    } else if (this.state === 'crawl') {
      this.flightHeight = 0;
      this.legDeploy = 1;
      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        const desired = Math.atan2(dy, dx);
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 4.5));
        const crawlSpd = 28;
        this.x = clamp(this.x + Math.cos(this.angle) * crawlSpd * dt, this.margin, w - this.margin);
        this.y = clamp(this.y + Math.sin(this.angle) * crawlSpd * dt, this.margin, h - this.margin);
        isCrawlingMove = true;
      }
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state = 'hover';
        this.stateTimer = randomBetween(1.0, 2.0);
      }
    } else if (this.state === 'rescue_firefly' || this.state === 'rescue_moth') {
      // 3-тактная анимация спасения (3–5 сек): approach -> escort -> gratitude
      this.flightHeight = Math.min(1, this.flightHeight + dt * 5.0);
      this.legDeploy = Math.max(0, this.legDeploy - dt * 6.0);
      this.rescueTimer -= dt;
      const target = this.rescueTarget;
      const invalidTarget =
        !target ||
        target.exitComplete ||
        target.isExiting ||
        (this.rescueRole === 'firefly' && target.isConsumed) ||
        (this.rescueRole === 'moth' && (target.state === 'cocooned' || target.state === 'eliminated')) ||
        this.canInterruptCriticalPhase(context);

      if (invalidTarget) {
        this.releaseFlock();
        this.rescueTarget = null;
        this.rescueRole = '';
        this.rescueCooldown = randomBetween(15, 24) * (isOnBattery ? 1.45 : 1.0);
        this.state = 'hover';
        this.stateTimer = 1.4;
      } else if (this.rescuePhase === 'approach') {
        // Такт 1 (0.4–0.9 сек): дуговой подлёт и «разрез»
        const dx = target.x - this.x;
        const dy = target.y - this.y;
        const dist = Math.hypot(dx, dy);
        const desired = Math.atan2(dy, dx);
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 11));
        const spd = clamp(dist * 3.0, 140, 300);
        if (dist > 26 && this.rescueTimer > 0) {
          this.x = clamp(this.x + (dx / dist) * spd * dt, this.margin, w - this.margin);
          this.y = clamp(this.y + (dy / dist) * spd * dt, this.margin, h - this.margin);
        } else {
          // Освобождение + импульс на нитях + пауза хищнику
          if (this.rescueRole === 'firefly') {
            const savedWebRef = target.tangledWebRef || null;
            const savedWebOwner = target.tangledWebType === 'hunter' ? 'realistic_spider' : 'gentle_spider';
            if (target.isTangled) {
              if (typeof target.releaseFromWeb === 'function') {
                target.releaseFromWeb();
              } else {
                target.isTangled = false;
                target.tangledWebRef = null;
                target.tangleTimer = 0;
                target.tangleGraceTimer = 3.6;
              }
            }
            this.pushNymphWebPulse(context, target.x, target.y, savedWebOwner, savedWebRef, 1.4);
            if (gentle && !gentle.exitComplete && gentle.state !== 'brush_cleanup' && !gentle.predatorMode && typeof gentle.triggerDialogueGesture === 'function') {
              gentle.triggerDialogueGesture('wave_both', 1.2);
            }
          } else {
            if (acid && acid.preyMoth === target && acid.state !== 'wrap_cocoon' && acid.state !== 'eating_moth') {
              acid.preyMoth = null;
              if (acid.state === 'stalk_moth' || acid.state === 'chase_moth') {
                acid.state = 'patrol';
                acid.stateTimer = 2.6;
              }
            }
            if (target.state === 'targeted') {
              target.state = 'flutter';
            }
            target.fearTimer = 0;
          }

          // Подхват «прицепом» за хвостом Німфы (переиспользуем flockSlots[0] без аллокаций)
          this.releaseFlock();
          const slot0 = this.flockSlots[0];
          slot0.ref = target;
          slot0.role = this.rescueRole;
          slot0.targetX = this.x;
          slot0.targetY = this.y;
          target.dragonflyLead = { leader: this, slot: slot0 };
          this.flockCount = 1;
          this.resetTrailBuffer();

          // Выбираем безопасную точку увода на 1–2 дуги от опасности
          const dangerX = this.rescueRole === 'moth' && acid ? acid.x : gentle ? gentle.x : w * 0.5;
          const dangerY = this.rescueRole === 'moth' && acid ? acid.y : gentle ? gentle.y : h * 0.5;
          const awayAng = Math.atan2(target.y - dangerY, target.x - dangerX) + randomBetween(-0.4, 0.4);
          this.targetX = clamp(target.x + Math.cos(awayAng) * 195, this.margin + 24, w - this.margin - 24);
          this.targetY = clamp(target.y + Math.sin(awayAng) * 155, this.margin + 24, h - this.margin - 24);

          this.crystalFlash = 1.0;
          this.spawnTailSpark(this.crystalHue, 3.2);
          this.rescuePhase = 'escort';
          this.rescueTimer = isOnBattery ? randomBetween(1.1, 1.5) : randomBetween(1.4, 2.1);
        }
      } else if (this.rescuePhase === 'escort') {
        // Такт 2 (1.2–2.2 сек): плавный увод «прицепом» от опасности
        const dx = this.targetX - this.x;
        const dy = this.targetY - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 14 && this.rescueTimer > 0) {
          const desired = Math.atan2(dy, dx);
          this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 6.5));
          const spd = lerp(85, 165, clamp(dist / 150, 0, 1));
          this.x = clamp(this.x + Math.cos(this.angle) * spd * dt, this.margin, w - this.margin);
          this.y = clamp(this.y + Math.sin(this.angle) * spd * dt, this.margin, h - this.margin);
          this.updateFlockTrailTargets(w, h);
          this.sparkTimer -= dt;
          if (this.sparkTimer <= 0) {
            this.sparkTimer = 0.22;
            this.spawnTailSpark(this.crystalHue, 2.5);
          }
        } else {
          // Переход к такту 3: благодарность и эхо экосистемы
          this.releaseFlock();
          this.triggerRescueGratitudeEcho(target, this.rescueRole, context);
          this.rescuePhase = 'gratitude';
          this.rescueTimer = isOnBattery ? randomBetween(0.9, 1.2) : randomBetween(1.1, 1.7);
          this.crystalFlash = 0.7;
        }
      } else {
        // Такт 3 (1.0–1.8 сек): короткое зависание благодарности
        this.hoverBobPhase += dt * 4.4;
        this.x = clamp(this.x + Math.cos(this.hoverBobPhase * 0.8) * 10 * dt, this.margin, w - this.margin);
        this.y = clamp(this.y + Math.sin(this.hoverBobPhase) * 12 * dt, this.margin, h - this.margin);
        if (this.rescueTimer <= 0) {
          this._lastRescuedRef = target;
          this._lastRescuedCooldown = randomBetween(24, 34);
          this.rescueTarget = null;
          this.rescueRole = '';
          this.rescueCooldown = randomBetween(16, 25) * (isOnBattery ? 1.45 : 1.0);
          this.state = 'hover';
          this.stateTimer = randomBetween(1.2, 2.2);
        }
      }
    } else if (this.state === 'morph_ritual') {
      // Особое действие текущей морфы (3–5 сек)
      this.flightHeight = Math.min(1, this.flightHeight + dt * 4.5);
      this.legDeploy = Math.max(0, this.legDeploy - dt * 6.0);
      this.ritualTimer -= dt;
      this.ritualPhase += dt;

      const isOwnKaleidoscope =
        this.morphKey === 'yellow' &&
        this.ritualTriggered &&
        context.cozyScene &&
        context.cozyScene.type === 'firefly_geo_storm';
      if (this.ritualTimer <= 0 || (context.cozyScene && !isOwnKaleidoscope) || this.canInterruptCriticalPhase(context)) {
        this.ritualCooldown = randomBetween(45, 90) * (isOnBattery ? 1.4 : 1.0);
        this.ritualCharges = 1;
        this.state = 'hover';
        this.stateTimer = randomBetween(1.4, 2.4);
      } else {
        const orbitR = this.morphKey === 'red' ? 72 : 58;
        const tx = clamp(this.ritualTargetX + Math.cos(this.ritualPhase * 1.9) * orbitR, this.margin + 18, w - this.margin - 18);
        const ty = clamp(this.ritualTargetY + Math.sin(this.ritualPhase * 1.9) * (orbitR * 0.65), this.margin + 18, h - this.margin - 18);
        const dx = tx - this.x;
        const dy = ty - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 4) {
          const desired = Math.atan2(dy, dx);
          this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 6.5));
          const spd = lerp(75, 165, clamp(dist / 130, 0, 1));
          this.x = clamp(this.x + Math.cos(this.angle) * spd * dt, this.margin, w - this.margin);
          this.y = clamp(this.y + Math.sin(this.angle) * spd * dt, this.margin, h - this.margin);
        }
        if (!this.ritualTriggered && (dist < 62 || this.ritualPhase > 1.3)) {
          this.triggerMorphRitualEffect(w, h, context);
        }
        this.sparkTimer -= dt;
        if (this.sparkTimer <= 0) {
          this.sparkTimer = isOnBattery ? 0.36 : 0.20;
          this.spawnTailSpark(this.crystalHue, 2.4);
        }
      }
    } else if (this.state === 'lead_flock') {
      this.flightHeight = Math.min(1, this.flightHeight + dt * 4.5);
      this.legDeploy = Math.max(0, this.legDeploy - dt * 6.0);
      this.leadTimer -= dt;
      this.leadPhase += dt;

      // Если включилась глобальная сцена или критичная фаза — мягко отпускаем стайку
      if (this.leadTimer <= 0 || context.cozyScene || this.canInterruptCriticalPhase(context)) {
        this.releaseFlock();
        this.leadCooldown = randomBetween(28, 44) * (isOnBattery ? 1.5 : 1.0);
        this.state = 'hover';
        this.stateTimer = randomBetween(1.5, 2.6);
      } else {
        // Плавная дуга/восьмёрка вокруг целевого якоря архетипа
        const orbitR = this.morphKey === 'yellow' ? 115 : 88;
        const tX = clamp(
          this.leadAnchorX + Math.cos(this.leadPhase * 1.15) * orbitR,
          this.margin + 24,
          w - this.margin - 24
        );
        const tY = clamp(
          this.leadAnchorY + Math.sin(this.leadPhase * (this.morphKey === 'yellow' ? 2.3 : 1.15)) * (orbitR * 0.62),
          this.margin + 24,
          h - this.margin - 24
        );
        const dx = tX - this.x;
        const dy = tY - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 4) {
          const desired = Math.atan2(dy, dx);
          this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 5.2));
          const spd = lerp(68, 128, clamp(dist / 130, 0, 1));
          this.x = clamp(this.x + Math.cos(this.angle) * spd * dt, this.margin, w - this.margin);
          this.y = clamp(this.y + Math.sin(this.angle) * spd * dt, this.margin, h - this.margin);
        }

        // Контактная связка «Тёплый коридор»: мягкий блик Кристала при пролёте стайки мимо друзы
        if (!this._corridorEchoDone && Array.isArray(context.stickInsects)) {
          for (let i = 0; i < context.stickInsects.length; i += 1) {
            const st = context.stickInsects[i];
            if (st && !st.exitComplete && typeof st.applyResonanceTone === 'function' && Math.hypot(st.x - this.x, st.y - this.y) < 190) {
              st.applyResonanceTone(this.morph.crystalHue, 70, 58, 5.5, { mode: 'nymph_corridor', maxGlow: 0.4 });
              this._corridorEchoDone = true;
              break;
            }
          }
        }

        this.updateFlockTrailTargets(w, h);

        this.sparkTimer -= dt;
        if (this.sparkTimer <= 0) {
          this.sparkTimer = isOnBattery ? 0.34 : 0.19;
          this.spawnTailSpark(this.crystalHue, 2.2);
        }
      }
    }

    // Изгиб хвоста при поворотах и выразительный трепет 4 крыльев (без алиасинга на 30 FPS)
    const angDelta = normalizeAngle(this.angle - oldAngle);
    const targetCurve = clamp(angDelta * 8.5, -0.28, 0.28);
    this.tailCurve += (targetCurve - this.tailCurve) * Math.min(1, dt * 8.0);

    const wingFreq = this.pinWingShakeTimer > 0
      ? 34
      : (this.flightHeight > 0.12
        ? lerp(14, 27.5, this.flightHeight)
        : 2.6);
    this.wingPhase += dt * wingFreq;

    this.updateLegsGait(dt, isCrawlingMove);
    this.updateSparks(dt);
  }

  drawLegs(ctx) {
    if (this.legDeploy <= 0.04) return;
    const cosA = Math.cos(this.angle);
    const sinA = Math.sin(this.angle);
    const deploy = this.legDeploy;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = clamp(deploy * 1.15, 0, 1);

    for (let i = 0; i < LEG_SPECS.length; i += 1) {
      const sp = LEG_SPECS[i];
      const leg = this.legs[i];
      const hipX = this.x + (sp.hipX * cosA - sp.hipY * sinA) * this.scale;
      const hipY = this.y + (sp.hipX * sinA + sp.hipY * cosA) * this.scale;

      // При складывании лапок плавно тянем стопу к груди
      const tuckedX = hipX + (sp.hipX * 0.2 * cosA - sp.side * 4.5 * sinA) * this.scale;
      const tuckedY = hipY + (sp.hipX * 0.2 * sinA + sp.side * 4.5 * cosA) * this.scale;
      const footX = lerp(tuckedX, leg.footX, deploy);
      const footY = lerp(tuckedY, leg.footY - leg.lift, deploy);

      const j = solveJoint(hipX, hipY, footX, footY, sp.len1 * this.scale, sp.len2 * this.scale, sp.bend);
      const jx = j.jointX;
      const jy = j.jointY;

      // Бедро (femur)
      ctx.strokeStyle = this.morph.legDark;
      ctx.lineWidth = 1.65 * this.scale;
      ctx.beginPath();
      ctx.moveTo(hipX, hipY);
      ctx.lineTo(jx, jy);
      ctx.stroke();

      // Голень + лапка (tibia + tarsus)
      ctx.strokeStyle = this.morph.legLight;
      ctx.lineWidth = 1.15 * this.scale;
      ctx.beginPath();
      ctx.moveTo(jx, jy);
      ctx.lineTo(footX, footY);
      ctx.stroke();

      // Суставчик
      ctx.fillStyle = this.morph.bodyLight;
      ctx.beginPath();
      ctx.arc(jx, jy, 1.05 * this.scale, 0, Math.PI * 2);
      ctx.fill();

      // Парные коготки на кончике лапки
      const tipAng = Math.atan2(footY - jy, footX - jx);
      const clawLen = 2.4 * this.scale;
      ctx.strokeStyle = this.morph.legDark;
      ctx.lineWidth = 0.75 * this.scale;
      ctx.beginPath();
      ctx.moveTo(footX, footY);
      ctx.lineTo(footX + Math.cos(tipAng - 0.42) * clawLen, footY + Math.sin(tipAng - 0.42) * clawLen);
      ctx.moveTo(footX, footY);
      ctx.lineTo(footX + Math.cos(tipAng + 0.42) * clawLen, footY + Math.sin(tipAng + 0.42) * clawLen);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawSingleWing(ctx, side, isHind, flutterScale, sweepAngle, ghostAlpha = 1) {
    const s = this.scale;
    const spec = MORPH_VISUAL_SPECS[this.morphKey] || MORPH_VISUAL_SPECS.green;
    const len = (isHind ? spec.hindLen : spec.foreLen) * s;
    const maxW = (isHind ? spec.hindW : spec.foreW) * s;
    const baseX = (isHind ? 1.2 : 6.4) * s;
    const baseY = side * 2.5 * s;
    const style = spec.wingStyle;

    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.rotate(side * sweepAngle);
    ctx.scale(1, Math.max(0.22, flutterScale));
    if (ghostAlpha < 0.99) {
      ctx.globalAlpha *= ghostAlpha;
    }

    // 1. Силуэтный контур крыла по морфе
    ctx.beginPath();
    ctx.moveTo(0, 0);

    if (style === 'saw_blade') {
      // Красная: более широкое, но острое на кончике переднее крыло + заднее крыло с острыми зубцами, загнутыми к телу
      ctx.bezierCurveTo(len * 0.24, -side * maxW * 0.42, len * 0.72, -side * maxW * 0.48, len, -side * maxW * 0.14);
      if (isHind) {
        // 4 острых крючковидных зубца, загнутых назад-внутрь к корпусу
        ctx.quadraticCurveTo(len * 0.96, side * maxW * 0.24, len * 0.78, side * maxW * 0.56);
        ctx.lineTo(len * 0.76, side * maxW * 0.22);
        ctx.quadraticCurveTo(len * 0.72, side * maxW * 0.62, len * 0.54, side * maxW * 0.92);
        ctx.lineTo(len * 0.54, side * maxW * 0.46);
        ctx.quadraticCurveTo(len * 0.48, side * maxW * 0.82, len * 0.30, side * maxW * 1.06);
        ctx.lineTo(len * 0.32, side * maxW * 0.58);
        ctx.quadraticCurveTo(len * 0.24, side * maxW * 0.82, len * 0.10, side * maxW * 0.86);
        ctx.lineTo(0, side * maxW * 0.16);
      } else {
        ctx.lineTo(len * 0.86, side * maxW * 0.38);
        ctx.bezierCurveTo(len * 0.62, side * maxW * 0.72, len * 0.26, side * maxW * 0.68, 0, side * maxW * 0.14);
      }
    } else if (style === 'fern_leaf') {
      // Зелёная: широкие листья папоротника с мягким волнистым краем
      ctx.bezierCurveTo(len * 0.28, -side * maxW * 0.54, len * 0.74, -side * maxW * 0.52, len, -side * maxW * 0.04);
      ctx.quadraticCurveTo(len * 0.90, side * maxW * 0.52, len * 0.76, side * maxW * 0.50);
      ctx.quadraticCurveTo(len * 0.66, side * maxW * 0.88, len * 0.50, side * maxW * 0.72);
      ctx.quadraticCurveTo(len * 0.36, side * maxW * (isHind ? 1.08 : 0.86), len * 0.22, side * maxW * (isHind ? 0.82 : 0.58));
      ctx.quadraticCurveTo(len * 0.10, side * maxW * (isHind ? 0.86 : 0.48), 0, side * maxW * 0.14);
    } else if (style === 'ice_blade') {
      // Синяя: скошенные наружу гранёные крылья-лезвия ледокола
      ctx.lineTo(len * 0.48, -side * maxW * 0.46);
      ctx.lineTo(len * 0.86, -side * maxW * 0.40);
      ctx.lineTo(len, -side * maxW * 0.06);
      ctx.lineTo(len * 0.80, side * maxW * (isHind ? 0.74 : 0.52));
      ctx.lineTo(len * 0.34, side * maxW * (isHind ? 0.94 : 0.60));
      ctx.lineTo(len * 0.10, side * maxW * (isHind ? 0.66 : 0.36));
      ctx.lineTo(0, side * maxW * 0.12);
    } else if (style === 'peacock_fan') {
      // Жёлтая: широкие округлые веерные крылья
      ctx.bezierCurveTo(len * 0.22, -side * maxW * 0.56, len * 0.82, -side * maxW * 0.56, len, -side * maxW * 0.02);
      ctx.bezierCurveTo(len * 0.98, side * maxW * (isHind ? 0.82 : 0.62), len * 0.56, side * maxW * (isHind ? 1.06 : 0.78), len * 0.18, side * maxW * (isHind ? 0.92 : 0.54));
      ctx.quadraticCurveTo(len * 0.06, side * maxW * 0.58, 0, side * maxW * 0.14);
    } else {
      // Чёрная: витражный контур с гранёными сколами
      ctx.bezierCurveTo(len * 0.20, -side * maxW * 0.38, len * 0.46, -side * maxW * 0.48, len * 0.54, -side * maxW * 0.36);
      ctx.bezierCurveTo(len * 0.72, -side * maxW * 0.46, len * 0.94, -side * maxW * 0.34, len, -side * maxW * 0.06);
      if (isHind) {
        ctx.bezierCurveTo(len * 0.92, side * maxW * 0.54, len * 0.62, side * maxW * 0.88, len * 0.32, side * maxW * 0.96);
        ctx.bezierCurveTo(len * 0.14, side * maxW * 0.90, len * 0.06, side * maxW * 0.62, 0, side * maxW * 0.14);
      } else {
        ctx.bezierCurveTo(len * 0.92, side * maxW * 0.46, len * 0.62, side * maxW * 0.68, len * 0.30, side * maxW * 0.58);
        ctx.quadraticCurveTo(len * 0.10, side * maxW * 0.42, 0, side * maxW * 0.12);
      }
    }
    ctx.closePath();

    ctx.fillStyle = this._wingGrad || this.morph.wingTint;
    ctx.fill();
    ctx.strokeStyle = style === 'stained_glass' ? spec.glassLead : this.morph.wingVein;
    ctx.lineWidth = spec.outlineWidth * s;
    ctx.stroke();

    // 2. Внутренние детали крыла (пропускаем у шлейф-двойника для экономии CPU)
    if (ghostAlpha > 0.6) {
      if (style === 'stained_glass') {
        // Чёрная: глубокое обсидиановое крыло с мозаикой тёмного готического витража
        // (аметист, полночный сапфир, слива + тонкие свинцовые перегородки, минимум белого)
        ctx.save();
        // Аметистовый витражный сегмент (центр-верх)
        ctx.fillStyle = spec.glassAmethyst;
        ctx.beginPath();
        ctx.moveTo(len * 0.22, -side * maxW * 0.10);
        ctx.lineTo(len * 0.44, -side * maxW * 0.28);
        ctx.lineTo(len * 0.48, side * maxW * 0.14);
        ctx.lineTo(len * 0.20, side * maxW * 0.22);
        ctx.closePath();
        ctx.fill();

        // Полночно-бирюзовый сегмент (внешняя доля)
        ctx.fillStyle = spec.glassTeal;
        ctx.beginPath();
        ctx.moveTo(len * 0.54, -side * maxW * 0.24);
        ctx.lineTo(len * 0.78, -side * maxW * 0.16);
        ctx.lineTo(len * 0.72, side * maxW * (isHind ? 0.34 : 0.22));
        ctx.lineTo(len * 0.52, side * maxW * 0.16);
        ctx.closePath();
        ctx.fill();

        // Рубиново-сливовый витражный клин (задняя лопасть)
        ctx.fillStyle = spec.glassPlum;
        ctx.beginPath();
        ctx.moveTo(len * 0.26, side * maxW * 0.28);
        ctx.lineTo(len * 0.52, side * maxW * (isHind ? 0.66 : 0.44));
        ctx.lineTo(len * 0.22, side * maxW * (isHind ? 0.74 : 0.46));
        ctx.closePath();
        ctx.fill();

        // Крошечный перламутровый блик-прорезь у внешнего края (только тонкий штрих, не белое пятно)
        ctx.strokeStyle = spec.glassGlint;
        ctx.lineWidth = 0.72 * s;
        ctx.beginPath();
        ctx.moveTo(len * 0.40, -side * maxW * 0.22);
        ctx.lineTo(len * 0.56, -side * maxW * 0.18);
        ctx.moveTo(len * 0.64, side * maxW * 0.08);
        ctx.lineTo(len * 0.80, side * maxW * 0.04);
        ctx.stroke();

        // Чёткие чёрные «свинцовые» перегородки витража
        ctx.strokeStyle = spec.glassLead;
        ctx.lineWidth = 1.05 * s;
        ctx.beginPath();
        ctx.moveTo(len * 0.04, 0);
        ctx.lineTo(len * 0.48, -side * maxW * 0.04);
        ctx.lineTo(len * 0.94, -side * maxW * 0.06);
        ctx.moveTo(len * 0.22, -side * maxW * 0.24);
        ctx.lineTo(len * 0.20, side * maxW * (isHind ? 0.78 : 0.48));
        ctx.moveTo(len * 0.48, -side * maxW * 0.34);
        ctx.lineTo(len * 0.52, side * maxW * (isHind ? 0.72 : 0.48));
        ctx.moveTo(len * 0.72, -side * maxW * 0.26);
        ctx.lineTo(len * 0.68, side * maxW * (isHind ? 0.46 : 0.32));
        ctx.stroke();
        ctx.restore();
      } else if (style === 'fern_leaf') {
        // Зелёная: одна центральная дуга-черешок и мягкие боковые жилки листа
        ctx.beginPath();
        ctx.moveTo(0, side * maxW * 0.04);
        ctx.quadraticCurveTo(len * 0.48, -side * maxW * 0.10, len * 0.94, -side * maxW * 0.02);
        ctx.moveTo(len * 0.24, -side * maxW * 0.02);
        ctx.lineTo(len * 0.32, side * maxW * (isHind ? 0.72 : 0.52));
        ctx.moveTo(len * 0.48, -side * maxW * 0.06);
        ctx.lineTo(len * 0.56, side * maxW * (isHind ? 0.68 : 0.50));
        ctx.moveTo(len * 0.70, -side * maxW * 0.06);
        ctx.lineTo(len * 0.76, side * maxW * 0.42);
        ctx.strokeStyle = this.morph.wingVein;
        ctx.lineWidth = spec.veinWidth * s;
        ctx.stroke();
      } else if (style === 'peacock_fan') {
        // Жёлтая: солнечные лучи-жилки + крупное контрастное «око» на задней паре
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len * 0.92, -side * maxW * 0.14);
        ctx.moveTo(0, side * maxW * 0.04);
        ctx.lineTo(len * 0.94, side * maxW * 0.10);
        ctx.moveTo(len * 0.06, side * maxW * 0.08);
        ctx.lineTo(len * 0.76, side * maxW * (isHind ? 0.56 : 0.44));
        ctx.moveTo(len * 0.06, side * maxW * 0.12);
        ctx.lineTo(len * 0.46, side * maxW * (isHind ? 0.82 : 0.56));
        ctx.strokeStyle = this.morph.wingVein;
        ctx.lineWidth = spec.veinWidth * s;
        ctx.stroke();

        if (isHind) {
          const ex = len * 0.56;
          const ey = side * maxW * 0.34;
          ctx.fillStyle = spec.eyeRing;
          ctx.beginPath();
          ctx.ellipse(ex, ey, 6.2 * s, 4.4 * s, side * 0.14, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = spec.eyeHalo;
          ctx.beginPath();
          ctx.ellipse(ex + 0.4 * s, ey, 4.0 * s, 2.7 * s, side * 0.14, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = spec.eyePupil;
          ctx.beginPath();
          ctx.ellipse(ex + 0.8 * s, ey, 1.9 * s, 1.4 * s, side * 0.14, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Красная (saw_blade) и Синяя (ice_blade): чёткие структурные жилки
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len * 0.94, -side * maxW * 0.14);
        ctx.moveTo(len * 0.04, side * maxW * 0.05);
        ctx.lineTo(len * 0.88, side * maxW * 0.12);
        ctx.moveTo(len * 0.10, side * maxW * 0.12);
        ctx.lineTo(len * 0.62, side * maxW * (isHind ? 0.58 : 0.44));
        ctx.moveTo(len * 0.44, -side * maxW * 0.34);
        ctx.lineTo(len * 0.38, side * maxW * (isHind ? 0.66 : 0.46));
        ctx.moveTo(len * 0.68, -side * maxW * 0.30);
        ctx.lineTo(len * 0.62, side * maxW * (isHind ? 0.50 : 0.36));
        ctx.strokeStyle = this.morph.wingVein;
        ctx.lineWidth = spec.veinWidth * s;
        ctx.stroke();

        // Жёсткая диагональная стигма (особенно выражена у Синей)
        ctx.fillStyle = style === 'ice_blade' ? spec.stigmaDiag : this.morph.stigma;
        ctx.beginPath();
        if (style === 'ice_blade') {
          ctx.moveTo(len * 0.70, -side * maxW * 0.34);
          ctx.lineTo(len * 0.86, -side * maxW * 0.30);
          ctx.lineTo(len * 0.78, -side * maxW * 0.06);
          ctx.lineTo(len * 0.64, -side * maxW * 0.12);
          ctx.closePath();
        } else {
          ctx.ellipse(len * 0.82, -side * maxW * 0.22, 4.0 * s, 0.95 * s, side * 0.08, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    }

    ctx.restore();
  }

  drawMorphThoraxAccent(ctx, s, spec) {
    const style = spec.thoraxStyle;
    if (style === 'hook_spikes') {
      // Красная: 2 резких шипа-крюка на плечах груди
      ctx.fillStyle = spec.accentDark;
      ctx.strokeStyle = spec.accentLight;
      ctx.lineWidth = 0.65 * s;
      for (let side = -1; side <= 1; side += 2) {
        ctx.beginPath();
        ctx.moveTo(7.4 * s, side * 3.0 * s);
        ctx.quadraticCurveTo(5.6 * s, side * 7.6 * s, 1.4 * s, side * 8.2 * s);
        ctx.quadraticCurveTo(3.6 * s, side * 5.2 * s, 3.2 * s, side * 3.6 * s);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (style === 'crown_hood') {
      // Чёрная: грудь-«капюшон» с острым 3-зубцовым воротником-короной
      ctx.fillStyle = spec.accentDark;
      ctx.strokeStyle = spec.accentLight;
      ctx.lineWidth = 0.7 * s;
      ctx.beginPath();
      ctx.moveTo(10.8 * s, 0);
      ctx.lineTo(8.4 * s, -5.2 * s);
      ctx.lineTo(5.8 * s, -3.4 * s);
      ctx.lineTo(3.4 * s, -5.4 * s);
      ctx.lineTo(1.2 * s, -3.4 * s);
      ctx.lineTo(1.2 * s, 3.4 * s);
      ctx.lineTo(3.4 * s, 5.4 * s);
      ctx.lineTo(5.8 * s, 3.4 * s);
      ctx.lineTo(8.4 * s, 5.2 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (style === 'petal_collar') {
      // Зелёная: мягкий воротник-лепесток
      ctx.fillStyle = this.morph.thoraxSheen;
      ctx.strokeStyle = spec.accentLight;
      ctx.lineWidth = 0.6 * s;
      for (let side = -1; side <= 1; side += 2) {
        ctx.beginPath();
        ctx.moveTo(9.8 * s, side * 1.4 * s);
        ctx.bezierCurveTo(8.2 * s, side * 5.8 * s, 3.4 * s, side * 6.0 * s, 1.8 * s, side * 3.4 * s);
        ctx.quadraticCurveTo(5.8 * s, side * 3.2 * s, 9.8 * s, side * 1.4 * s);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (style === 'keel_shield') {
      // Синяя: узкий гранёный щиток-киль по центру груди
      ctx.fillStyle = spec.accentDark;
      ctx.strokeStyle = spec.accentLight;
      ctx.lineWidth = 0.75 * s;
      ctx.beginPath();
      ctx.moveTo(11.2 * s, 0);
      ctx.lineTo(5.2 * s, -2.6 * s);
      ctx.lineTo(-4.8 * s, -1.4 * s);
      ctx.lineTo(-6.6 * s, 0);
      ctx.lineTo(-4.8 * s, 1.4 * s);
      ctx.lineTo(5.2 * s, 2.6 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(10.0 * s, 0);
      ctx.lineTo(-5.4 * s, 0);
      ctx.stroke();
    } else if (style === 'epaulettes') {
      // Жёлтая: декоративные «эполеты»-дуги на плечах
      ctx.strokeStyle = spec.accentLight;
      ctx.lineWidth = 1.45 * s;
      ctx.lineCap = 'round';
      for (let side = -1; side <= 1; side += 2) {
        ctx.beginPath();
        ctx.arc(4.8 * s, side * 2.2 * s, 4.2 * s, side > 0 ? 0.15 : -Math.PI + 0.15, side > 0 ? Math.PI - 0.35 : -0.35);
        ctx.stroke();
      }
    }
  }

  drawMorphTailCrystal(ctx, segX, segY, tailEndBend, s, spec, pulse) {
    ctx.save();
    ctx.translate(segX, segY);
    ctx.rotate(-tailEndBend);

    const wb = clamp(this._tailWhiteBlend || 0, 0, 1);
    const glowIntensity = clamp(0.45 + pulse * 0.35 + this.crystalFlash * 0.7, 0.25, 1.2);
    const glowSprite = getGlowSprite(wb > 0.5 ? 'white' : this.crystalHue);
    if (glowSprite) {
      const gSize = (20 + pulse * 6 + this.crystalFlash * 17) * s;
      ctx.save();
      ctx.globalAlpha = clamp(glowIntensity * 0.68, 0.15, 0.92);
      ctx.drawImage(glowSprite, -gSize * 0.5, -gSize * 0.5, gSize, gSize);
      ctx.restore();
    }

    const style = spec.crystalStyle;
    const cLen = (6.0 + this.crystalFlash * 1.5) * s;
    const cWid = (2.6 + this.crystalFlash * 0.7) * s;
    const mainFill = hslToString(this.crystalHue, lerp(94, 10, wb), lerp(62 + pulse * 14, 96, wb), 0.96);

    if (style === 'shard') {
      // Красная: тёмная цапфа + рубиновый кристаллик-осколок
      ctx.fillStyle = spec.claspColor;
      ctx.beginPath();
      ctx.moveTo(1.8 * s, -1.9 * s);
      ctx.lineTo(-2.6 * s, -2.4 * s);
      ctx.lineTo(-1.2 * s, 0);
      ctx.lineTo(-2.6 * s, 2.4 * s);
      ctx.lineTo(1.8 * s, 1.9 * s);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = mainFill;
      ctx.beginPath();
      ctx.moveTo(0.4 * s, 0);
      ctx.lineTo(-cLen * 0.35, -cWid * 1.05);
      ctx.lineTo(-cLen * 1.28, -cWid * 0.12);
      ctx.lineTo(-cLen * 0.55, cWid * 0.82);
      ctx.closePath();
      ctx.fill();
    } else if (style === 'eyelet') {
      // Чёрная: кристаллик-«глазок» со светлым ядром внутри тёмного кольца
      ctx.fillStyle = spec.accentDark;
      ctx.strokeStyle = spec.accentLight;
      ctx.lineWidth = 0.85 * s;
      ctx.beginPath();
      ctx.ellipse(-cLen * 0.46, 0, cLen * 0.56, cWid * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = mainFill;
      ctx.beginPath();
      ctx.ellipse(-cLen * 0.46, 0, cLen * 0.30, cWid * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = this.morph.crystalCore;
      ctx.beginPath();
      ctx.arc(-cLen * 0.46, 0, 1.1 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 'drop') {
      // Зелёная: плавный кристаллик-капля
      ctx.fillStyle = mainFill;
      ctx.beginPath();
      ctx.moveTo(0.8 * s, 0);
      ctx.bezierCurveTo(-cLen * 0.15, -cWid * 1.15, -cLen * 0.95, -cWid * 0.95, -cLen * 1.05, 0);
      ctx.bezierCurveTo(-cLen * 0.95, cWid * 0.95, -cLen * 0.15, cWid * 1.15, 0.8 * s, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = this.morph.crystalCore;
      ctx.beginPath();
      ctx.ellipse(-cLen * 0.48, -cWid * 0.18, cLen * 0.24, cWid * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 'prism') {
      // Синяя: ледяной ободок + кристаллик-призма
      ctx.strokeStyle = spec.accentLight;
      ctx.lineWidth = 1.1 * s;
      ctx.beginPath();
      ctx.moveTo(0.6 * s, -2.1 * s);
      ctx.lineTo(0.6 * s, 2.1 * s);
      ctx.stroke();

      ctx.fillStyle = mainFill;
      ctx.beginPath();
      ctx.moveTo(0.4 * s, 0);
      ctx.lineTo(-cLen * 0.28, -cWid);
      ctx.lineTo(-cLen * 0.86, -cWid * 0.72);
      ctx.lineTo(-cLen * 1.12, 0);
      ctx.lineTo(-cLen * 0.86, cWid * 0.72);
      ctx.lineTo(-cLen * 0.28, cWid);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = this.morph.crystalCore;
      ctx.lineWidth = 0.65 * s;
      ctx.beginPath();
      ctx.moveTo(-cLen * 0.28, -cWid);
      ctx.lineTo(-cLen * 0.86, cWid * 0.72);
      ctx.stroke();
    } else {
      // Жёлтая: кристаллик-корона с 3 солнечными лучами
      ctx.strokeStyle = spec.accentLight;
      ctx.lineWidth = 0.95 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-cLen * 0.55, 0);
      ctx.lineTo(-cLen * 1.45, 0);
      ctx.moveTo(-cLen * 0.45, -cWid * 0.4);
      ctx.lineTo(-cLen * 1.25, -cWid * 1.35);
      ctx.moveTo(-cLen * 0.45, cWid * 0.4);
      ctx.lineTo(-cLen * 1.25, cWid * 1.35);
      ctx.stroke();

      ctx.fillStyle = mainFill;
      ctx.beginPath();
      ctx.moveTo(1.0 * s, 0);
      ctx.lineTo(-cLen * 0.45, -cWid * 0.95);
      ctx.lineTo(-cLen * 0.92, 0);
      ctx.lineTo(-cLen * 0.45, cWid * 0.95);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = this.morph.crystalCore;
      ctx.beginPath();
      ctx.arc(-cLen * 0.45, 0, 1.25 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  draw(ctx) {
    if (this.exitComplete) return;
    const s = this.scale;
    const spec = MORPH_VISUAL_SPECS[this.morphKey] || MORPH_VISUAL_SPECS.green;
    this.ensureMorphGradients(ctx);

    // 1. Искры шлейфа (в мировых координатах, без градиентов)
    for (let i = 0; i < MAX_SPARKS; i += 1) {
      const sp = this.sparks[i];
      if (!sp.active) continue;
      const alpha = clamp(sp.life / sp.maxLife, 0, 1);
      ctx.fillStyle = sp.isWhite
        ? hslToString(sp.hue, 10, 96, alpha * 0.88)
        : hslToString(sp.hue, 92, 74, alpha * 0.8);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. 8 сочленённых лапок (под телом при приземлении/ползании)
    this.drawLegs(ctx);

    // 3. Основное тело стрекозы в локальных координатах (без тени, zero-alloc)
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);

    // Удлинённое стройное сегментированное брюшко (9 звеньев)
    let segX = -5.2 * s;
    let segY = 0;
    for (let i = 0; i < SEG_LENGTHS.length; i += 1) {
      const segLen = SEG_LENGTHS[i] * s;
      const segRad = SEG_RADII[i] * s;
      const bend = this.tailCurve * (i + 1) * 0.34;
      const nx = segX - Math.cos(bend) * segLen;
      const ny = segY + Math.sin(bend) * segLen;
      const mx = (segX + nx) * 0.5;
      const my = (segY + ny) * 0.5;

      ctx.fillStyle = i % 2 === 0 ? this.morph.bodyDark : this.morph.bodyMid;
      ctx.beginPath();
      ctx.ellipse(mx, my, segLen * 0.62, segRad, -bend, 0, Math.PI * 2);
      ctx.fill();

      // У зелёной морфы — 2 ярких колечка на хвосте (7-8 сегменты)
      if (this.morphKey === 'green' && (i === 6 || i === 7)) {
        ctx.strokeStyle = spec.ringColor;
        ctx.lineWidth = 1.05 * s;
        ctx.beginPath();
        ctx.moveTo(mx, my - segRad * 1.12);
        ctx.lineTo(mx, my + segRad * 1.12);
        ctx.stroke();
      } else {
        ctx.fillStyle = this.morph.bodyLight;
        ctx.globalAlpha = i >= 7 ? 0.62 : 0.46;
        ctx.beginPath();
        ctx.ellipse(mx + segLen * 0.10, my, segLen * 0.24, segRad * 0.52, -bend, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      segX = nx;
      segY = ny;
    }

    // Хвостовой кристаллик-индикатор повторяет изгиб последнего сегмента хвоста
    const tailEndBend = this.tailCurve * SEG_LENGTHS.length * 0.34;
    const pulse = 0.5 + 0.5 * Math.sin(this.crystalPulsePhase);
    this.drawMorphTailCrystal(ctx, segX, segY, tailEndBend, s, spec, pulse);

    // Обтекаемый корпус (грудь с глубоким кэшированным градиентом + плавный переход через шейку в голову)
    ctx.fillStyle = this._thoraxGrad || this.morph.bodyDark;
    ctx.beginPath();
    ctx.moveTo(12.2 * s, 0);
    ctx.bezierCurveTo(10.8 * s, -2.0 * s, 7.6 * s, -4.3 * s, 2.8 * s, -4.1 * s);
    ctx.bezierCurveTo(-1.4 * s, -3.9 * s, -4.2 * s, -2.5 * s, -6.4 * s, -1.9 * s);
    ctx.lineTo(-6.4 * s, 1.9 * s);
    ctx.bezierCurveTo(-4.2 * s, 2.5 * s, -1.4 * s, 3.9 * s, 2.8 * s, 4.1 * s);
    ctx.bezierCurveTo(7.6 * s, 4.3 * s, 10.8 * s, 2.0 * s, 12.2 * s, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = this.morph.thoraxSheen;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.ellipse(3.6 * s, 0, 5.4 * s, 2.1 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Силуэтный акцент груди по морфе (шипы-крюки / капюшон / лепесток / киль / эполеты)
    this.drawMorphThoraxAccent(ctx, s, spec);

    // Компактная плавная шейка + аэродинамическая голова (без лишнего вытягивания шеи)
    ctx.fillStyle = this.morph.bodyMid;
    ctx.beginPath();
    ctx.moveTo(8.6 * s, -2.5 * s);
    ctx.bezierCurveTo(10.0 * s, -2.3 * s, 11.2 * s, -3.1 * s, 13.1 * s, -2.8 * s);
    ctx.bezierCurveTo(15.0 * s, -2.4 * s, 16.3 * s, -1.0 * s, 16.5 * s, 0);
    ctx.bezierCurveTo(16.3 * s, 1.0 * s, 15.0 * s, 2.4 * s, 13.1 * s, 2.8 * s);
    ctx.bezierCurveTo(11.2 * s, 3.1 * s, 10.0 * s, 2.3 * s, 8.6 * s, 2.5 * s);
    ctx.closePath();
    ctx.fill();

    // Тёмный обтекаемый гребень лба для глубины объёма
    ctx.fillStyle = this.morph.bodyDark;
    ctx.beginPath();
    ctx.ellipse(13.1 * s, 0, 2.9 * s, 1.75 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Небольшие тонкие усики на голове
    ctx.strokeStyle = this.morph.bodyLight;
    ctx.lineWidth = 0.72 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(15.6 * s, -0.8 * s);
    ctx.quadraticCurveTo(17.7 * s, -1.9 * s, 19.4 * s, -2.7 * s);
    ctx.moveTo(15.6 * s, 0.8 * s);
    ctx.quadraticCurveTo(17.7 * s, 1.9 * s, 19.4 * s, 2.7 * s);
    ctx.stroke();

    // Обтекаемые фасеточные глаза, повторяющие контур головы
    ctx.fillStyle = this.morph.eyeMain;
    ctx.beginPath();
    ctx.ellipse(13.2 * s, -2.0 * s, 2.45 * s, 1.3 * s, 0.22, 0, Math.PI * 2);
    ctx.ellipse(13.2 * s, 2.0 * s, 2.45 * s, 1.3 * s, -0.22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = this.morph.eyeGlint;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.ellipse(13.9 * s, -2.15 * s, 1.0 * s, 0.4 * s, 0.22, 0, Math.PI * 2);
    ctx.ellipse(13.9 * s, 2.15 * s, 1.0 * s, 0.4 * s, -0.22, 0, Math.PI * 2);
    ctx.ellipse(14.8 * s, 0, 0.95 * s, 0.52 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 4 больших крыла: выразительное дребезжание в полёте + стряхивание на месте + плотное складывание на посадке
    const fly = this.flightHeight;
    const shake = this.pinWingShakeTimer > 0 ? clamp(this.pinWingShakeTimer / 0.18, 0, 1) : 0;
    const foreSin = Math.sin(this.wingPhase);
    const hindSin = Math.sin(this.wingPhase - 0.72);
    const foreFlutter = fly > 0.12
      ? lerp(0.86, 0.34 + 0.68 * Math.abs(foreSin), fly)
      : (0.86 + 0.03 * foreSin + (shake > 0 ? 0.24 * shake * Math.abs(foreSin) : 0));
    const hindFlutter = fly > 0.12
      ? lerp(0.84, 0.34 + 0.68 * Math.abs(hindSin), fly)
      : (0.82 + 0.03 * hindSin + (shake > 0 ? 0.24 * shake * Math.abs(hindSin) : 0));

    const foreJitter = fly > 0.12 ? foreSin * 0.12 * fly : (shake > 0 ? foreSin * 0.16 * shake : 0);
    const hindJitter = fly > 0.12 ? hindSin * 0.12 * fly : (shake > 0 ? hindSin * 0.16 * shake : 0);
    const foreSweep = (fly > 0.12 ? lerp(2.38, 1.44, fly) : lerp(2.38, 1.92, shake * 0.75)) + foreJitter;
    const hindSweep = (fly > 0.12 ? lerp(2.56, 1.72, fly) : lerp(2.56, 2.12, shake * 0.75)) + hindJitter;

    // Шлейф-двойник крыльев отключаем на батарее и в режиме сна (idleBlend > 0.35)
    if (fly > 0.35 && !this._lastIsOnBattery && this._lastIdleBlend <= 0.35) {
      const ghostA = 0.32 * fly;
      this.drawSingleWing(ctx, -1, true, 0.52 + 0.44 * Math.abs(Math.cos(this.wingPhase - 0.72)), hindSweep - 0.11 * fly, ghostA);
      this.drawSingleWing(ctx, 1, true, 0.52 + 0.44 * Math.abs(Math.cos(this.wingPhase - 0.72)), hindSweep - 0.11 * fly, ghostA);
      this.drawSingleWing(ctx, -1, false, 0.52 + 0.44 * Math.abs(Math.cos(this.wingPhase)), foreSweep + 0.11 * fly, ghostA);
      this.drawSingleWing(ctx, 1, false, 0.52 + 0.44 * Math.abs(Math.cos(this.wingPhase)), foreSweep + 0.11 * fly, ghostA);
    }

    this.drawSingleWing(ctx, -1, true, hindFlutter, hindSweep, 1);
    this.drawSingleWing(ctx, 1, true, hindFlutter, hindSweep, 1);
    this.drawSingleWing(ctx, -1, false, foreFlutter, foreSweep, 1);
    this.drawSingleWing(ctx, 1, false, foreFlutter, foreSweep, 1);

    ctx.restore();
  }
}

module.exports = Dragonfly;
