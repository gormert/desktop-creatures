const {
  clamp,
  randomBetween,
  lerp,
  heightSafe,
  normalizeAngle,
  lerpHue,
  hslToString,
  solveJoint
} = require('./utils.js');

const MANTIS_MORPHS = [
  {
    id: 'emerald_leaf',
    bodyHue: 132,
    bodySat: 28,
    bodyLit: 18,
    accentHue: 118,
    accentSat: 32,
    accentLit: 28,
    petalHue: 126,
    petalSat: 26,
    petalLit: 36,
    wingHue: 138,
    wingSat: 20,
    wingLit: 42,
    spotHue: 42,
    spotSat: 78,
    spotLit: 54,
    // Хранитель рощи: спокойный дирижёр, любит Кристаллов и походку «лист на ветру»
    temperament: {
      conductChance: 0.85,
      conductDurationMul: 1.25,
      huntChance: 0.45,
      huntRadius: 270,
      socialChance: 0.78,
      groomChance: 0.34,
      ambushChance: 0.22,
      ambushDurationMul: 1.0,
      hopChance: 0.28,
      walkWeights: [0.2, 0.35, 0.1, 0.25, 0.1] // business, leaf_sway, creep, regal_stride, zigzag_prowl
    }
  },
  {
    id: 'orchid_petal',
    bodyHue: 324,
    bodySat: 22,
    bodyLit: 22,
    accentHue: 316,
    accentSat: 28,
    accentLit: 32,
    petalHue: 332,
    petalSat: 30,
    petalLit: 46,
    wingHue: 322,
    wingSat: 22,
    wingLit: 50,
    spotHue: 292,
    spotSat: 72,
    spotLit: 56,
    // Аристократ-хищник: стремительный, любит перелёты, охоту и умывание
    temperament: {
      conductChance: 0.62,
      conductDurationMul: 0.95,
      huntChance: 0.88,
      huntRadius: 380,
      socialChance: 0.48,
      groomChance: 0.52,
      ambushChance: 0.14,
      ambushDurationMul: 0.8,
      hopChance: 0.62,
      walkWeights: [0.35, 0.12, 0.1, 0.23, 0.2] // business, leaf_sway, creep, regal_stride, zigzag_prowl
    }
  },
  {
    id: 'dusk_bark',
    bodyHue: 26,
    bodySat: 22,
    bodyLit: 15,
    accentHue: 30,
    accentSat: 30,
    accentLit: 25,
    petalHue: 24,
    petalSat: 18,
    petalLit: 32,
    wingHue: 28,
    wingSat: 16,
    wingLit: 40,
    spotHue: 184,
    spotSat: 70,
    spotLit: 52,
    // Тень коры: скрытный засадник, предпочитает крадущийся шаг и засаду в углу
    temperament: {
      conductChance: 0.52,
      conductDurationMul: 1.0,
      huntChance: 0.72,
      huntRadius: 320,
      socialChance: 0.36,
      groomChance: 0.28,
      ambushChance: 0.48,
      ambushDurationMul: 1.45,
      hopChance: 0.18,
      walkWeights: [0.15, 0.15, 0.32, 0.1, 0.28] // business, leaf_sway, creep, regal_stride, zigzag_prowl
    }
  }
];

const BARB_SPECS = [
  { t: 0.24, len: 1.35, back: 1.1 },
  { t: 0.39, len: 1.95, back: 1.55 },
  { t: 0.53, len: 1.45, back: 1.2 },
  { t: 0.68, len: 2.15, back: 1.75 },
  { t: 0.84, len: 2.85, back: 2.65 }
];
const TIBIA_OUTER_ZIGZAG = [
  { t: 0.14, peak: 0.0 },
  { t: 0.23, peak: 0.82 },
  { t: 0.32, peak: 0.08 },
  { t: 0.42, peak: 1.05 },
  { t: 0.52, peak: 0.05 },
  { t: 0.62, peak: 0.95 },
  { t: 0.72, peak: 0.08 },
  { t: 0.80, peak: 0.72 },
  { t: 0.88, peak: 0.0 }
];
const EMERALD_FEMUR_ZIGZAG = [
  [0.92, 0.45],
  [0.84, 1.75],
  [0.76, 1.05],
  [0.67, 2.15],
  [0.58, 1.20],
  [0.49, 2.35],
  [0.40, 1.20],
  [0.31, 2.10],
  [0.22, 1.00],
  [0.14, 1.55],
  [0.07, 0.55]
];
const ABD_SEG_YS = [-10, -17, -24, -31, -38, -44, -48];
const ABD_SEG_WS = [5.8, 6.7, 6.6, 5.7, 4.3, 2.7, 1.3];
const EMERALD_LEG_THORNS = [[0.32, 2.5, 1], [0.56, 3.1, 1], [0.76, 2.2, -1]];
const EMERALD_LEAF_VEINS = [-10, -18, -26, -34];
const EMERALD_KEEL_DROPS = [1.5, 7.5, 14.0];
const ORCHID_CROWN_TIPS = [
  [-1.4, -0.8, -3.2, -3.6],
  [0, -1.2, 0, -4.6],
  [1.4, -0.8, 3.2, -3.6]
];
const ORCHID_PETAL_LAYERS = [
  { rotMul: -0.16, lenMul: 0.94, wMul: 0.82, alpha: 0.38 },
  { rotMul: 0.14, lenMul: 1.04, wMul: 0.96, alpha: 0.46 }
];
const ORCHID_PETAL_VEIN_OFFSETS = [-0.28, 0, 0.28];
const TWO_PI = Math.PI * 2;
const TIME_WRAP = TWO_PI * 10000;
const MAX_DUST_PARTICLES = 28;
const _armStepL = { reach: 0, spread: 0, pull: 0 };
const _armStepR = { reach: 0, spread: 0, pull: 0 };
const _mantisPtA = { x: 0, y: 0 };
const _mantisPtB = { x: 0, y: 0 };

function calcArmStepOut(c, out) {
  if (c < 0.38) {
    const f = c / 0.38;
    out.reach = lerp(-0.12, 0.72, f);
    out.spread = lerp(-0.08, 0.26, f);
    out.pull = 0;
    return out;
  }
  if (c < 0.82) {
    const f = (c - 0.38) / 0.44;
    out.reach = lerp(0.72, -0.12, f);
    out.spread = lerp(0.26, -0.08, f);
    out.pull = Math.sin(f * Math.PI);
    return out;
  }
  out.reach = -0.12;
  out.spread = -0.08;
  out.pull = 0;
  return out;
}

let darkAuraSprite = null;

function getDarkAuraSprite() {
  if (darkAuraSprite || typeof document === 'undefined') return darkAuraSprite;
  const size = 96;
  const half = size * 0.5;
  const r = half - 4;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const sctx = canvas.getContext('2d');
  const grad = sctx.createRadialGradient(half, half, 4, half, half, r);
  grad.addColorStop(0.0, 'rgba(3, 3, 7, 0.56)');
  grad.addColorStop(0.42, 'rgba(6, 5, 11, 0.28)');
  grad.addColorStop(0.75, 'rgba(10, 9, 16, 0.09)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  sctx.fillStyle = grad;
  sctx.beginPath();
  sctx.arc(half, half, r, 0, Math.PI * 2);
  sctx.fill();
  darkAuraSprite = canvas;
  return darkAuraSprite;
}

class RegentMantis {
  constructor(boundsWidth = 1280, boundsHeight = 720, options = {}) {
    this.id = 'mantis';
    this.scale = options.scale ?? 1.52;
    this.margin = options.margin ?? 58;
    this.hitRadius = options.hitRadius ?? 54;

    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);

    // Домашняя зона — правый верхний угол
    this.homeCornerX = options.homeCornerX ?? Math.max(this.margin + 40, w - 115);
    this.homeCornerY = options.homeCornerY ?? 108;

    this.x = options.x ?? clamp(this.homeCornerX - randomBetween(-15, 55), this.margin, w - this.margin);
    this.y = options.y ?? clamp(this.homeCornerY + randomBetween(-15, 55), this.margin, h - this.margin);
    this.heading = options.heading ?? Math.PI * 0.72;
    this.turnRateActual = 0;
    this.turnSignedRate = 0;
    this.bodyBend = 0; // изгиб брюшка на стыке со спинкой
    this.bodyRoll = 0; // лёгкий боковой наклон корпуса
    this.stepSurge = 0; // микро-толчок корпуса при шаге
    this.walkPhase = randomBetween(0, Math.PI * 2);
    this.armPullSurge = 0;

    // 3 морфы: смена окраса при каждом новом входе
    this.morphIndex = Math.floor(Math.random() * MANTIS_MORPHS.length);
    this.morph = MANTIS_MORPHS[this.morphIndex];

    // Жизненный цикл окна
    this.isEntering = false;
    this.isExiting = false;
    this.exitComplete = false;
    this.exitTargetX = null;
    this.exitTargetY = null;

    // Состояния:
    // 'corner_watch' | 'patrol' | 'conduct_gather' | 'conduct_dispatch' |
    // 'stalk_moth' | 'strike_moth' | 'eating_moth' | 'groom' |
    // 'social_spider' | 'social_crystal'
    this.state = 'corner_watch';
    this.stateTimer = randomBetween(3.0, 6.0);
    this.time = randomBetween(0, 30);

    // Микромимика головы, усиков, тела и крыльев
    this.headRelAngle = 0;
    this.headTargetRel = 0;
    this.headScanTimer = randomBetween(0.8, 2.2);
    this.attentionCheckTimer = randomBetween(0.4, 0.6);
    this.attentionPeer = null;
    this.swayPhase = randomBetween(0, Math.PI * 2);
    this.swayAmount = 0;
    this.wingSpreadTarget = 0;
    this.tegminaOpenBlend = 0;   // 0..1 — разведение плотных хитиновых надкрылий
    this.hindWingOpenBlend = 0;  // 0..1 — выход длинных перепончатых крыльев
    this.antennaPhase = randomBetween(0, Math.PI * 2);
    this.crystalGlow = 0; // 0..1 — мягкий кристаллический отклик лезвий
    this.gesturePhase = 0;
    this.lastClickMs = 0;
    this.forcedMoveTimer = 0;

    // Положение передних хватательных лап (-1..1 по раскрытию, вылету и ритму)
    this.leftArmSpread = 0;
    this.rightArmSpread = 0;
    this.leftArmReach = 0;
    this.rightArmReach = 0;
    this.armRhythmSeed = randomBetween(0, 10);

    // Дирижирование светлячками
    this.conductCooldown = randomBetween(6, 12);
    this.conductedFireflies = [];
    this.pendingConductFireflies = [];
    this.conductWavePhase = 0;
    this.dispatchPointX = w * 0.5;
    this.dispatchPointY = h * 0.5;

    // Редкое дирижирование Провідниками (раз в 3–5 минут или по кнопке с листиком)
    this.centipedeConductCooldown = randomBetween(180, 300);
    this.conductedCentipedes = [];
    this.centipedeSessionHue = 180;
    this.centipedeConductElapsed = 0;
    this.centipedeConductDuration = 22;

    // Редкое дирижирование молью с отправкой в сеть Мисливця (кулдаун 420–480 сек / 7–8 мин)
    this.mothConductCooldown = randomBetween(420, 480);
    this.mothConductCheckTimer = randomBetween(3.0, 5.0);
    this.conductedMoths = [];
    this.mothConductTargetWeb = null;
    this.mothConductElapsed = 0;
    this.mothConductDuration = 10;
    this.darkConductBlend = 0; // 0..1 плавный переход к угольно-чёрному свечению
    this.conductedEchoMoth = null;
    this.echoConductCheckTimer = randomBetween(1.5, 3.0);
    this.echoConductElapsed = 0;
    this.echoConductDuration = 7.0;
    this._readyHunterWebs = [];
    this._freeMothsBuf = [];

    // Охота и поедание моли
    this.huntCooldown = randomBetween(14, 24);
    this.targetMoth = null;
    this.caughtMoth = null;
    this.eatProgress = 0; // 0..1
    this.chewPhase = 0;
    this.dustParticles = [];

    // Общение с пауками и кристаллами + осмотр дыр на экране
    this.socialCooldown = randomBetween(6, 12);
    this.socialPartner = null;
    this.socialGesture = 'salute';
    this.inspectHoleTarget = null;

    // Умывание (чистка передних лап-кос и подтягивание опорных средних лап к мордочке)
    this.groomCooldown = randomBetween(8, 16);
    this.groomMode = 'arm'; // 'arm' | 'walking_leg'
    this.groomSide = -1; // -1 левая, 1 правая
    this.groomLegIndex = -1; // 0 (средняя левая) | 1 (средняя правая)
    this.groomLegBlend = 0; // 0..1 плавность подтягивания/возврата опорной лапки
    this.watchShiftTimer = randomBetween(1.4, 2.8);
    this.watchTargetHeading = this.heading;

    // Разнообразие походок и короткий перелёт-прыжок
    this.walkStyle = 'business'; // 'business' | 'leaf_sway' | 'creep'
    this.leafBurstTimer = randomBetween(0.8, 1.5);
    this.leafPauseTimer = 0;
    this.hopCooldown = randomBetween(28, 52);
    this.huntHopCooldown = 0;
    this.isHuntHop = false;
    this.hopProgress = 0;
    this.hopStartX = this.x;
    this.hopStartY = this.y;
    this.hopGoalX = this.x;
    this.hopGoalY = this.y;
    this.flightHeight = 0; // 0..1 подъём корпуса при перелёте

    // Засада в углу, стойка угрозы, разминка крыльев и любопытство к курсору
    this.ambushCooldown = randomBetween(35, 65);
    this.ambushBlend = 0;
    this.threatCooldown = randomBetween(8, 16);
    this.threatTarget = null;
    this.threatPhase = 0;
    this.wingStretchTimer = randomBetween(7, 15);
    this.wingStretchActive = 0;
    this.wingSoloSide = 0; // -1 только левое, 1 только правое, 0 оба
    this.warmupPhase = 0;
    this.cursorStillTimer = 0;
    this.lastCursorX = null;
    this.lastCursorY = null;
    this.cursorCuriousCooldown = randomBetween(12, 22);
    this.soloActionCooldown = randomBetween(9, 18);
    this.lastSoloAction = null;
    this.stationaryStreak = 0;
    this.scanStepTimer = 0;

    // Впитывание цвета светлячков, обход паутин и магические эффекты морф
    this.absorbedSpotHue = this.morph.spotHue;
    this.absorbedSpotBlend = 0;
    this.avoidWebDir = 0;
    this.yieldPauseTimer = 0;
    this.yieldCheckTimer = randomBetween(0.35, 0.55);
    this.yieldCooldown = 0;
    this._vortexOut = { x: 0, y: 0 };
    this._webZones = [];
    this._webZonePool = [];
    this.magicParticles = []; // золотистые споры, сиреневый шлейф, лунные искры
    this.manifestBlend = 1.0; // 0..1 плавное проявление корпуса при входе на экран
    this.eyeGlintBlend = 0;   // 0..1 цветной отблеск в глазах при слежении за целью

    this.targetX = this.x;
    this.targetY = this.y;

    // 4 тонкие угловатые ходильные лапы (2 средние + 2 длинные задние)
    this.legConfigs = [
      { side: -1, hipX: -3.2, hipY: -3.5, forwardPull: 4, spreadOut: 26, seg1: 19, seg2: 21, stepThreshold: 18, stepRate: 5.0 },
      { side: 1, hipX: 3.2, hipY: -3.5, forwardPull: 4, spreadOut: 26, seg1: 19, seg2: 21, stepThreshold: 18, stepRate: 5.0 },
      { side: -1, hipX: -3.6, hipY: -10.5, forwardPull: -20, spreadOut: 28, seg1: 24, seg2: 27, stepThreshold: 25, stepRate: 4.3 },
      { side: 1, hipX: 3.6, hipY: -10.5, forwardPull: -20, spreadOut: 28, seg1: 24, seg2: 27, stepThreshold: 25, stepRate: 4.3 }
    ];

    this.legs = this.legConfigs.map((cfg) => {
      const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, 0);
      return {
        footX: ideal.x,
        footY: ideal.y,
        startX: ideal.x,
        startY: ideal.y,
        goalX: ideal.x,
        goalY: ideal.y,
        stepping: false,
        stepProgress: 0,
        liftHeight: 0
      };
    });

    this.rebuildMorphGeometry();
  }

  rebuildMorphGeometry() {
    this.pronotumRidges = this.buildPronotumRidges();
    this.pronotumSpines = this.buildPronotumSpines();
    this._gradCacheMorphId = null;
    this._duskBladeKeyL = null;
    this._duskBladeKeyR = null;
    this._duskCrestKey = null;
    this._orchidWingKey = null;
    this._hindWingKey = null;
  }

  ensureStaticGradients(ctx) {
    const m = this.morph;
    if (this._gradCacheMorphId === m.id && this._proGrad) return;

    const proGrad = ctx.createLinearGradient(0, -3.5, 0, 21.5);
    proGrad.addColorStop(0.0, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 2, 10, 42)));
    proGrad.addColorStop(0.42, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 4, 14, 48)));
    proGrad.addColorStop(0.78, hslToString(m.accentHue, m.accentSat, clamp(m.accentLit + 2, 16, 54)));
    proGrad.addColorStop(1.0, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 1, 12, 46)));
    this._proGrad = proGrad;

    const headGrad = ctx.createLinearGradient(0, -1.8, 0, 3.2);
    headGrad.addColorStop(0, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 2, 12, 44)));
    headGrad.addColorStop(1, hslToString(m.accentHue, m.accentSat, clamp(m.accentLit + 5, 18, 56)));
    this._headGrad = headGrad;

    const makeTegminaGrad = (side) => {
      if (m.id === 'orchid_petal') {
        const g = ctx.createLinearGradient(0, -45, side * 8, 0);
        g.addColorStop(0.0, hslToString(m.petalHue, clamp(m.petalSat + 6, 28, 66), clamp(m.petalLit + 8, 34, 68), 0.92));
        g.addColorStop(0.52, hslToString(m.accentHue, m.accentSat, clamp(m.accentLit + 6, 22, 58), 0.94));
        g.addColorStop(1.0, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 4, 14, 48), 0.96));
        return g;
      }
      if (m.id === 'emerald_leaf') {
        const g = ctx.createLinearGradient(0, -44, side * 6, 0);
        g.addColorStop(0.0, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 2, 10, 40), 0.95));
        g.addColorStop(0.5, hslToString(m.accentHue, m.accentSat, clamp(m.accentLit + 3, 18, 52), 0.96));
        g.addColorStop(1.0, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 2, 12, 46), 0.97));
        return g;
      }
      const g = ctx.createLinearGradient(0, -44, side * 6, 0);
      g.addColorStop(0.0, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 3, 9, 40), 0.94));
      g.addColorStop(0.5, hslToString(m.accentHue, m.accentSat, clamp(m.accentLit + 2, 16, 52), 0.95));
      g.addColorStop(1.0, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 2, 12, 46), 0.96));
      return g;
    };

    this._tegminaGradL = makeTegminaGrad(-1);
    this._tegminaGradR = makeTegminaGrad(1);

    this._legFill = hslToString(m.accentHue, m.accentSat, clamp(m.accentLit - 2, 14, 52));

    const abdGrad = ctx.createLinearGradient(0, -53, 0, -2);
    abdGrad.addColorStop(0.0, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 5, 6, 32)));
    abdGrad.addColorStop(0.42, hslToString(m.bodyHue, clamp(m.bodySat + 4, 14, 52), clamp(m.bodyLit + 4, 12, 46)));
    abdGrad.addColorStop(0.78, hslToString(m.accentHue, clamp(m.accentSat + 4, 18, 56), clamp(m.accentLit + 2, 16, 54)));
    abdGrad.addColorStop(1.0, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 2, 10, 40)));
    this._abdGrad = abdGrad;

    const makeBladeGrad = (side) => {
      const g = ctx.createLinearGradient(0, 0, side * 5.0, 24);
      g.addColorStop(0.0, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 2, 12, 44)));
      g.addColorStop(0.55, hslToString(m.accentHue, m.accentSat, clamp(m.accentLit + 3, 18, 54)));
      g.addColorStop(1.0, hslToString(m.petalHue, m.petalSat, clamp(m.petalLit + 4, 22, 62)));
      return g;
    };
    this._bladeGradL = makeBladeGrad(-1);
    this._bladeGradR = makeBladeGrad(1);

    this._gradCacheMorphId = m.id;
  }

  buildPronotumRidges() {
    const morphId = this.morph ? this.morph.id : 'emerald_leaf';
    const count = morphId === 'emerald_leaf' ? 14 : (morphId === 'orchid_petal' ? 4 : 10);
    const ridges = [];
    for (let i = 0; i < count; i += 1) {
      const y1 = randomBetween(-2.2, 14.5);
      const len = morphId === 'emerald_leaf' ? randomBetween(5.0, 10.5) : randomBetween(4.0, 9.0);
      const x1 = randomBetween(-1.9, 1.9);
      ridges.push({
        x1,
        y1,
        cx: x1 + randomBetween(-0.75, 0.75),
        cy: y1 + len * 0.5,
        x2: x1 + randomBetween(-0.55, 0.55),
        y2: Math.min(20.5, y1 + len),
        isLight: Math.random() < (morphId === 'orchid_petal' ? 0.75 : 0.45),
        alpha: morphId === 'orchid_petal' ? randomBetween(0.18, 0.34) : randomBetween(0.32, 0.58)
      });
    }
    return ridges;
  }

  buildPronotumSpines() {
    const morphId = this.morph ? this.morph.id : 'emerald_leaf';
    if (morphId === 'orchid_petal') return [];

    const count = morphId === 'emerald_leaf' ? 18 : 10;
    const spines = [];
    for (let i = 0; i < count; i += 1) {
      const t = i / Math.max(1, count - 1);
      const ly = lerp(-1.8, 19.6, t);
      const side = i % 2 === 0 ? -1 : 1;
      const waistPinch = Math.sin(t * Math.PI);
      const halfW = lerp(2.3, 1.45, waistPinch) + (t > 0.72 ? (t - 0.72) * 5.2 : 0);
      const isWoody = morphId === 'emerald_leaf';
      spines.push({
        side,
        baseX: side * (halfW - 0.2),
        baseY: ly,
        len: isWoody ? randomBetween(1.6, 3.1) : randomBetween(1.1, 2.0),
        width: isWoody ? randomBetween(0.95, 1.55) : randomBetween(0.8, 1.3),
        tilt: randomBetween(-0.5, -0.15)
      });
    }
    return spines;
  }

  pickNextMorph() {
    this.morphIndex = (this.morphIndex + 1) % MANTIS_MORPHS.length;
    this.morph = MANTIS_MORPHS[this.morphIndex];
    this.absorbedSpotHue = this.morph.spotHue;
    this.absorbedSpotBlend = 0;
    this.rebuildMorphGeometry();
  }

  localToWorld(lx, ly, cx, cy, heading, out = null) {
    const rot = heading - Math.PI * 0.5;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const sx = lx * this.scale;
    const sy = ly * this.scale;
    const x = cx + sx * cosR - sy * sinR;
    const y = cy + sx * sinR + sy * cosR;
    if (out) {
      out.x = x;
      out.y = y;
      return out;
    }
    return { x, y };
  }

  computeIdealFoot(cfg, cx, cy, heading, stridePush = 0, out = null) {
    const lx = cfg.hipX + cfg.side * cfg.spreadOut;
    const ly = cfg.hipY + cfg.forwardPull + stridePush;
    return this.localToWorld(lx, ly, cx, cy, heading, out);
  }

  snapLegs() {
    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const ideal = this.computeIdealFoot(this.legConfigs[i], this.x, this.y, this.heading, 0, _mantisPtA);
      const leg = this.legs[i];
      leg.footX = ideal.x;
      leg.footY = ideal.y;
      leg.startX = ideal.x;
      leg.startY = ideal.y;
      leg.goalX = ideal.x;
      leg.goalY = ideal.y;
      leg.stepping = false;
      leg.stepProgress = 0;
      leg.liftHeight = 0;
    }
  }

  enterFromEdge(boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    this.homeCornerX = Math.max(this.margin + 40, w - 115);

    // Если ещё на экране и в процессе выхода — оставляем морфу и разворачиваем обратно
    if (this.isExiting && !this.exitComplete) {
      this.isExiting = false;
      this.exitTargetX = null;
      this.exitTargetY = null;
      this.targetX = clamp(this.homeCornerX - randomBetween(10, 85), this.margin, w - this.margin);
      this.targetY = clamp(this.homeCornerY + randomBetween(0, 75), this.margin, h - this.margin);
      this.isEntering = this.x > w - this.margin;
      if (!this.isEntering) {
        this.state = 'patrol';
        this.stateTimer = randomBetween(3.0, 5.5);
      }
      return;
    }

    // Новый вход после полного ухода — меняем морфу
    this.pickNextMorph();

    this.isEntering = true;
    this.isExiting = false;
    this.exitComplete = false;
    this.wingSpreadTarget = 0;
    this.wingSoloSide = 0;
    this.tegminaOpenBlend = 0;
    this.hindWingOpenBlend = 0;
    this.manifestBlend = 0.0;
    this.crystalGlow = 0;
    this.eyeGlintBlend = 0;
    this.ambushBlend = 0;
    this.groomLegIndex = -1;
    this.groomLegBlend = 0;
    this.socialPartner = null;
    this.threatTarget = null;
    this.inspectHoleTarget = null;
    this.wingStretchActive = 0;
    this.magicParticles.length = 0;
    this.dustParticles.length = 0;
    this.absorbedSpotHue = this.morph.spotHue;
    this.absorbedSpotBlend = 0;
    this.caughtMoth = null;
    this.targetMoth = null;
    this.isHuntHop = false;
    this.huntHopCooldown = 0;
    this.conductedFireflies.length = 0;
    this.pendingConductFireflies.length = 0;
    this.releaseConductedCentipedes();
    this.releaseConductedMoths();
    this.releaseConductedEchoMoth();
    this.darkConductBlend = 0;
    this.mothConductCheckTimer = randomBetween(3.0, 5.0);

    // Вход из правого верхнего угла
    this.x = w + 48;
    this.y = clamp(randomBetween(36, 95), 24, h * 0.35);
    this.targetX = clamp(this.homeCornerX - randomBetween(10, 85), this.margin, w - this.margin);
    this.targetY = clamp(this.homeCornerY + randomBetween(0, 75), this.margin, h - this.margin);
    this.heading = Math.atan2(this.targetY - this.y, this.targetX - this.x);
    this.snapLegs();
  }

  beginExitToEdge(boundsWidth = 1280, boundsHeight = 720) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    this.isEntering = false;
    this.isExiting = true;
    this.exitComplete = false;
    this.wingSpreadTarget = 0;
    this.wingSoloSide = 0;
    this.socialPartner = null;
    this.threatTarget = null;
    this.groomLegIndex = -1;
    this.inspectHoleTarget = null;
    this.targetMoth = null;
    this.isHuntHop = false;
    this.releaseCaughtMoth(false);
    for (const f of this.conductedFireflies) {
      if (f && f.mantisConduct && f.mantisConduct.mantis === this) {
        f.mantisConduct = null;
      }
    }
    this.conductedFireflies.length = 0;
    this.pendingConductFireflies.length = 0;
    this.releaseConductedCentipedes();
    this.releaseConductedMoths();
    this.releaseConductedEchoMoth();
    const exitSpeedMul = this.morph?.id === 'orchid_petal' ? 1.15 : (this.morph?.id === 'emerald_leaf' ? 0.9 : 1.0);
    this.exitSpeed = 62 * exitSpeedMul;
    this.exitTargetX = w + 145;
    this.exitTargetY = clamp(this.y < h * 0.35 ? this.y : 48, 24, h * 0.35);
    this.state = 'patrol';
  }

  resize(width, height) {
    const w = Math.max(240, width || 1280);
    const h = Math.max(240, height || 720);
    this.homeCornerX = Math.max(this.margin + 40, w - 115);
    if (this.isExiting) {
      this.exitTargetX = w + 145;
      this.exitTargetY = clamp(48, 24, h * 0.3);
      return;
    }
    if (this.isEntering) return;
    const prevX = this.x;
    const prevY = this.y;

    this.x = clamp(this.x, this.margin, w - this.margin);
    this.y = clamp(this.y, this.margin, heightSafe(h, this.margin));
    this.targetX = clamp(this.targetX, this.margin, w - this.margin);
    this.targetY = clamp(this.targetY, this.margin, heightSafe(h, this.margin));

    const dx = this.x - prevX;
    const dy = this.y - prevY;
    if (dx !== 0 || dy !== 0) {
      for (const leg of this.legs) {
        leg.footX += dx;
        leg.footY += dy;
        leg.startX += dx;
        leg.startY += dy;
        leg.goalX += dx;
        leg.goalY += dy;
      }
    }
  }

  isPointNear(px, py) {
    if (this.isEntering || this.isExiting || this.exitComplete) return false;
    const dx = px - this.x;
    if (Math.abs(dx) > this.hitRadius) return false;
    const dy = py - this.y;
    if (Math.abs(dy) > this.hitRadius) return false;
    return dx * dx + dy * dy <= this.hitRadius * this.hitRadius;
  }

  releaseConductedFireflies() {
    for (const f of this.conductedFireflies) {
      if (f && f.mantisConduct && f.mantisConduct.mantis === this) {
        f.mantisConduct = null;
      }
    }
    this.conductedFireflies.length = 0;
    this.pendingConductFireflies.length = 0;
  }

  releaseConductedCentipedes() {
    for (let i = 0; i < this.conductedCentipedes.length; i += 1) {
      const c = this.conductedCentipedes[i];
      if (c && c.mantisConduct && c.mantisConduct.mantis === this) {
        c.mantisConduct = null;
      }
    }
    this.conductedCentipedes.length = 0;
  }

  releaseConductedMoths() {
    for (let i = 0; i < this.conductedMoths.length; i += 1) {
      const m = this.conductedMoths[i];
      if (m && m.mantisConduct && m.mantisConduct.mantis === this) {
        m.mantisConduct = null;
      }
    }
    this.conductedMoths.length = 0;
    this.mothConductTargetWeb = null;
  }

  releaseConductedEchoMoth(targetHole = null) {
    const em = this.conductedEchoMoth;
    if (em && typeof em.releaseFromMantisConduct === 'function') {
      em.releaseFromMantisConduct(targetHole);
    }
    this.conductedEchoMoth = null;
  }

  tryStartEchoConducting(context = {}, options = {}) {
    if (this.isEntering || this.isExiting || this.exitComplete) return false;
    const em = context.echoMoth;
    const force = Boolean(options && options.force);
    if (!em) return false;
    if (!force && em._sceneSlotLock) return false;
    if (!force && em.state !== 'roam') return false;
    if (force && !em.isVisibleForFollowers()) return false;
    if (!force && Math.hypot(em.x - this.x, em.y - this.y) > 420) return false;

    // Главный кандидат — коричневая морфа (dusk_bark); по клику — запускаем гарантированно
    if (!force) {
      const chance = this.morph && this.morph.id === 'dusk_bark' ? 0.85 : 0.22;
      if (Math.random() >= chance) return false;
    }

    if (this.caughtMoth) {
      this.releaseCaughtMoth(this.eatProgress >= 0.65);
    }
    this.releaseConductedFireflies();
    this.releaseConductedCentipedes();
    this.releaseConductedMoths();
    this.socialPartner = null;
    this.inspectHoleTarget = null;
    this.threatTarget = null;
    this.groomLegIndex = -1;
    this.wingStretchActive = 0;
    this.wingSoloSide = 0;
    this.flightHeight = 0;

    this.echoConductElapsed = 0;
    this.echoConductDuration = randomBetween(6.2, 8.5);
    if (!em.startConductedByMantis(this, this.echoConductDuration)) return false;

    this.conductedEchoMoth = em;
    this.conductWavePhase = 0;
    this.armRhythmSeed = randomBetween(0, 10);
    this.wingSpreadTarget = 0.42;
    this.state = 'conduct_echo_gather';
    this.stateTimer = this.echoConductDuration;
    return true;
  }

  isHunting() {
    return (
      this.state === 'stalk_moth' ||
      this.state === 'aim_moth' ||
      this.state === 'strike_moth' ||
      this.state === 'eating_moth' ||
      (this.state === 'wing_hop' && this.isHuntHop)
    );
  }

  moveAwayFromCurrentSpot(boundsWidth = 1280, boundsHeight = 720, context = {}) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const maxW = Math.max(this.margin + 20, w - this.margin);
    const safeH = heightSafe(h, this.margin);

    this.releaseCaughtMoth(false);
    this.releaseConductedFireflies();
    this.releaseConductedCentipedes();
    this.releaseConductedMoths();
    this.releaseConductedEchoMoth();
    this.targetMoth = null;
    this.isHuntHop = false;
    this.socialPartner = null;
    this.inspectHoleTarget = null;
    this.threatTarget = null;
    this.groomLegIndex = -1;
    this.groomLegBlend = 0;
    this.yieldPauseTimer = 0;
    this.leafPauseTimer = 0;
    this.stationaryStreak = 0;
    this.wingStretchActive = 0;
    this.wingSoloSide = 0;
    this.wingSpreadTarget = 0;
    this.flightHeight = 0;
    this.forcedMoveTimer = 3.0;
    this.threatCooldown = Math.max(this.threatCooldown, 3.0);

    let bestX = this.x;
    let bestY = this.y;
    let bestDist = -1;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const ang = randomBetween(0, TWO_PI);
      const dist = randomBetween(190, 320);
      const cx = clamp(this.x + Math.cos(ang) * dist, this.margin, maxW);
      const cy = clamp(this.y + Math.sin(ang) * dist, this.margin, safeH);
      const actualDist = Math.hypot(cx - this.x, cy - this.y);
      if (actualDist >= 130 && !this.isTooCloseToCrystal(cx, cy, context.stickInsects, 115)) {
        bestX = cx;
        bestY = cy;
        break;
      }
      if (actualDist > bestDist) {
        bestDist = actualDist;
        bestX = cx;
        bestY = cy;
      }
    }

    this.targetX = bestX;
    this.targetY = bestY;
    this.walkStyle = 'business';
    this.state = 'patrol';
    this.stateTimer = randomBetween(4.0, 6.5);
  }

  attackMoth(moth) {
    if (this.isEntering || this.isExiting || this.exitComplete) return false;
    if (this.state === 'eating_moth' || this.state === 'strike_moth') return false;
    if (this.targetMoth === moth && this.isHunting()) return true;
    if (!moth || moth.isHidden || moth.isConsumed || moth.isCaught || moth.isEntering || moth.isExiting || moth.exitComplete) {
      return false;
    }
    if (moth.state === 'targeted' || moth.state === 'cocooned' || moth.state === 'eliminated' || moth.tangledInWeb) {
      return false;
    }

    this.releaseConductedFireflies();
    this.releaseConductedCentipedes();
    this.releaseConductedMoths();
    this.releaseConductedEchoMoth();
    this.socialPartner = null;
    this.inspectHoleTarget = null;
    this.threatTarget = null;
    this.groomLegIndex = -1;
    this.wingStretchActive = 0;
    this.wingSoloSide = 0;
    this.wingSpreadTarget = 0;
    this.isHuntHop = false;
    this.flightHeight = 0;
    this.targetMoth = moth;

    const dist = Math.hypot(moth.x - this.x, moth.y - this.y);
    if (dist <= 85) {
      this.state = 'aim_moth';
      this.stateTimer = 0.28;
    } else {
      this.state = 'stalk_moth';
      this.stateTimer = 7.5;
    }
    return true;
  }

  // Клик по Регенту: 1 клик — дирижирование/жест; 2 клика подряд — отойти с текущего места
  toggleClicked(boundsWidth = 1280, boundsHeight = 720, context = {}) {
    if (this.isEntering || this.isExiting || this.exitComplete) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - (this.lastClickMs || 0) <= 480) {
      this.lastClickMs = 0;
      this.moveAwayFromCurrentSpot(boundsWidth, boundsHeight, context);
      return;
    }
    this.lastClickMs = nowMs;

    if (
      this.state === 'eating_moth' ||
      this.isHunting() ||
      this.state === 'conduct_centipedes_gather' ||
      this.state === 'conduct_centipedes_dispatch' ||
      this.state === 'conduct_moths_gather' ||
      this.state === 'conduct_moths_dispatch' ||
      this.state === 'conduct_echo_gather' ||
      this.state === 'conduct_echo_dispatch'
    ) {
      return;
    }

    const freeFireflies = this.findFreeFireflies(context.fireflies, 980);
    if (freeFireflies.length > 0) {
      this.startConducting(freeFireflies, boundsWidth, boundsHeight);
      return;
    }

    if (this.tryStartMothConducting(context, boundsWidth, boundsHeight, { force: true })) {
      return;
    }

    // Жест-приветствие с раскрытием крыльев и передних лап
    this.wingStretchActive = 0;
    this.wingSpreadTarget = 0.9;
    this.state = 'corner_watch';
    this.stateTimer = 2.4;
    this.gesturePhase = 0;
  }

  findFreeFireflies(fireflies, maxDist = 420) {
    if (!Array.isArray(fireflies) || fireflies.length === 0) return [];
    const list = [];
    for (const f of fireflies) {
      if (!f || f._sceneSlotLock || f.isHidden || f.isConsumed || f.isTangled || f.isEntering || f.isExiting) continue;
      if (typeof f.x !== 'number' || typeof f.y !== 'number') continue;
      const d = Math.hypot(f.x - this.x, f.y - this.y);
      if (d <= maxDist) list.push(f);
    }
    return list;
  }

  findHuntableMoth(moths, maxDist = 230, acidSpider = null) {
    if (!Array.isArray(moths) || moths.length === 0) return null;
    let best = null;
    let bestD = maxDist;
    for (const m of moths) {
      if (!m || m._sceneSlotLock || m.isHidden || m.isConsumed || m.isCaught || m.isEntering || m.isExiting || m.exitComplete) continue;
      if (m.state === 'targeted' || m.state === 'cocooned' || m.state === 'eliminated' || m.tangledInWeb) continue;
      if (acidSpider && !acidSpider.exitComplete && acidSpider.preyMoth === m) continue;
      if (typeof m.x !== 'number' || typeof m.y !== 'number') continue;
      const d = Math.hypot(m.x - this.x, m.y - this.y);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    return best;
  }

  findNearbySpider(context = {}, maxDist = 200) {
    for (let i = 0; i < 2; i += 1) {
      const s = i === 0 ? context.gentleSpider : context.acidSpider;
      if (
        s &&
        !s.exitComplete &&
        !s.isEnteringFromEdge &&
        s.state !== 'exiting' &&
        s.state !== 'brush_cleanup' &&
        typeof s.x === 'number' &&
        Math.hypot(s.x - this.x, s.y - this.y) <= maxDist
      ) {
        return s;
      }
    }
    return null;
  }

  findNearbyCrystal(stickInsects, maxDist = 220) {
    if (!Array.isArray(stickInsects)) return null;
    for (const st of stickInsects) {
      if (!st || st.exitComplete || st.isEntering || st.isExiting) continue;
      if (Math.hypot(st.x - this.x, st.y - this.y) <= maxDist) return st;
    }
    return null;
  }

  startConducting(fireflies, boundsWidth, boundsHeight) {
    this.releaseConductedMoths();
    this.releaseConductedEchoMoth();
    this.conductedFireflies = fireflies.slice(0, 8);
    this.conductWavePhase = 0;
    this.armRhythmSeed = randomBetween(0, 10);
    this.wingSpreadTarget = 0.45;
    const temp = this.morph.temperament || {};
    const durMul = temp.conductDurationMul ?? 1.0;
    this.state = 'conduct_gather';
    this.stateTimer = randomBetween(5.0, 7.2) * durMul;
    this.dispatchPointX = clamp(boundsWidth * randomBetween(0.32, 0.78), this.margin, boundsWidth - this.margin);
    this.dispatchPointY = clamp(boundsHeight * randomBetween(0.25, 0.75), this.margin, boundsHeight - this.margin);

    const count = this.conductedFireflies.length;
    for (let i = 0; i < count; i += 1) {
      const f = this.conductedFireflies[i];
      if (!f) continue;
      // Равномерно распределяем светлячков по кругу вокруг Регента
      const baseAngle = (Math.PI * 2 * i) / Math.max(1, count) + randomBetween(-0.2, 0.2);
      f.mantisConduct = {
        mantis: this,
        phase: 'gather',
        slotIndex: i,
        orbitAngle: baseAngle,
        orbitRadius: randomBetween(64, 88),
        orbitSpeed: randomBetween(1.25, 1.65) * (i % 2 === 0 ? 1 : -1),
        goalX: null,
        goalY: null,
        dispatchTimer: 0
      };
    }
  }

  beginConductRitual(fireflies) {
    this.pendingConductFireflies = Array.isArray(fireflies) ? fireflies.slice(0, 8) : [];
    this.conductWavePhase = 0;
    this.armRhythmSeed = randomBetween(0, 10);
    this.wingSpreadTarget = 0.25;
    this.state = 'conduct_ritual';
    this.stateTimer = randomBetween(1.45, 2.15);
  }

  dispatchFirefliesToTargets(context = {}) {
    const em = context.echoMoth;
    if (
      this.conductedFireflies.length > 6 &&
      em &&
      typeof em.isActive === 'function' &&
      em.isActive() &&
      em.state !== 'dark_flash'
    ) {
      for (let i = 0; i < this.conductedFireflies.length; i += 1) {
        const f = this.conductedFireflies[i];
        if (!f || f.isHidden || f.isConsumed || f.isTangled) continue;
        f.mantisConduct = {
          mantis: this,
          phase: 'dispatch',
          targetStick: null,
          targetEchoMoth: em,
          offsetX: randomBetween(-14, 14),
          offsetY: randomBetween(-14, 14),
          goalX: em.x,
          goalY: em.y,
          dispatchTimer: 6.5
        };
      }
      this.conductedFireflies.length = 0;
      this.conductCooldown = randomBetween(14, 24);
      return;
    }

    const activeSticks = Array.isArray(context.stickInsects)
      ? context.stickInsects.filter((s) => s && !s.exitComplete && !s.isExiting)
      : [];

    for (let i = 0; i < this.conductedFireflies.length; i += 1) {
      const f = this.conductedFireflies[i];
      if (!f || f.isHidden || f.isConsumed || f.isTangled) continue;

      let goalX = this.dispatchPointX + randomBetween(-48, 48);
      let goalY = this.dispatchPointY + randomBetween(-48, 48);
      let targetStick = null;
      let offsetX = 0;
      let offsetY = 0;

      // Если есть Кристаллы (палочники) — отправляем светлячков прямо к ним с отслеживанием цели
      if (activeSticks.length > 0) {
        targetStick = activeSticks[i % activeSticks.length];
        offsetX = randomBetween(-34, 34);
        offsetY = randomBetween(-34, 34);
        goalX = targetStick.x + offsetX;
        goalY = targetStick.y + offsetY;
      }

      const distToGoal = Math.hypot(goalX - f.x, goalY - f.y);
      const travelTime = clamp(distToGoal / 95 + 3.2, 6.5, 16.0);

      f.mantisConduct = {
        mantis: this,
        phase: 'dispatch',
        targetStick,
        offsetX,
        offsetY,
        goalX,
        goalY,
        dispatchTimer: travelTime
      };
    }

    this.conductedFireflies.length = 0;
    this.conductCooldown = randomBetween(14, 24);
  }

  findActiveCentipedes(centipedes) {
    if (!Array.isArray(centipedes) || centipedes.length === 0) return [];
    const list = [];
    for (let i = 0; i < centipedes.length; i += 1) {
      const c = centipedes[i];
      if (!c || c.exitComplete || c.isEntering || c.isExiting) continue;
      if (typeof c.x !== 'number' || typeof c.y !== 'number') continue;
      list.push(c);
    }
    return list;
  }

  tryStartCentipedeConducting(context = {}, boundsWidth = 1280, boundsHeight = 720, options = {}) {
    const force = Boolean(options && options.force === true);
    if (!force && context.cozyScene) return false;
    if (this.isEntering || this.isExiting || this.exitComplete) return false;
    if (this.isHunting() || this.state === 'threat_display') return false;
    if (this.state === 'conduct_centipedes_gather' || this.state === 'conduct_centipedes_dispatch') return false;
    if (
      !force &&
      (this.centipedeConductCooldown > 0 ||
        this.state === 'wing_hop' ||
        this.state === 'conduct_moths_gather' ||
        this.state === 'conduct_moths_dispatch')
    ) {
      return false;
    }

    const activeCentipedes = this.findActiveCentipedes(context.centipedes);
    if (activeCentipedes.length === 0) return false;

    this.releaseConductedFireflies();
    this.releaseConductedCentipedes();
    this.releaseConductedMoths();
    this.releaseConductedEchoMoth();
    this.socialPartner = null;
    this.inspectHoleTarget = null;
    this.threatTarget = null;
    this.groomLegIndex = -1;
    this.wingStretchActive = 0;
    this.wingSoloSide = 0;
    this.flightHeight = 0;

    this.conductedCentipedes = activeCentipedes.slice();
    this.centipedeSessionHue = Math.floor(randomBetween(0, 360));
    this.centipedeConductElapsed = 0;
    this.centipedeConductDuration = randomBetween(21.0, 25.0);
    this.conductWavePhase = 0;
    this.armRhythmSeed = randomBetween(0, 10);
    this.wingSpreadTarget = 0.52;
    this.state = 'conduct_centipedes_gather';
    this.stateTimer = this.centipedeConductDuration;

    const patterns = ['figure8', 'spiral', 'curl'];
    const count = this.conductedCentipedes.length;
    for (let i = 0; i < count; i += 1) {
      const c = this.conductedCentipedes[i];
      const basePhase = (TWO_PI * i) / Math.max(1, count) + randomBetween(-0.25, 0.25);
      c.targetFirefly = null;
      c.targetStickInsect = null;
      c.targetCrystal = null;
      c.targetCrystalsQueue = [];
      c.mantisConduct = {
        mantis: this,
        phase: 'gather',
        sessionHue: this.centipedeSessionHue,
        pattern: patterns[i % patterns.length],
        orbitPhase: basePhase,
        orbitRadius: randomBetween(66, 98),
        orbitSpeed: randomBetween(1.85, 2.45),
        orbitDir: i % 2 === 0 ? 1 : -1,
        tiltAngle: randomBetween(-0.45, 0.45) + (i * Math.PI) / Math.max(2, count),
        timeout: this.centipedeConductDuration + 8.0
      };
    }

    return true;
  }

  dispatchCentipedesToTargets(context = {}) {
    const activeSticks = Array.isArray(context.stickInsects)
      ? context.stickInsects.filter((s) => s && !s.exitComplete && !s.isEntering && !s.isExiting)
      : [];
    const activeCentipedes = this.conductedCentipedes.filter(
      (c) => c && !c.exitComplete && !c.isExiting && c.mantisConduct && c.mantisConduct.mantis === this
    );

    if (activeSticks.length === 0) {
      // Кристалов нет — отпускаем Провідників по своим делам с накопленным sessionHue
      for (let i = 0; i < activeCentipedes.length; i += 1) {
        const c = activeCentipedes[i];
        c.carriedHue = this.centipedeSessionHue;
        c.carriedCharge = 1.0;
        c.lastColorSource = 'mantis_conduct';
        c.mantisConduct = null;
      }
    } else {
      // Каждому Провіднику собираем очередь Кристалов:
      // если Кристалов больше — лишние дописываются в очередь, чтобы один Провідник дозарядил остальные;
      // если Провідників больше — лишние распределяются по кругу и заряжают Кристал вместе с другими.
      const queues = activeCentipedes.map(() => []);
      if (activeCentipedes.length >= activeSticks.length) {
        for (let i = 0; i < activeCentipedes.length; i += 1) {
          queues[i].push(activeSticks[i % activeSticks.length]);
        }
      } else {
        for (let s = 0; s < activeSticks.length; s += 1) {
          queues[s % activeCentipedes.length].push(activeSticks[s]);
        }
      }

      for (let i = 0; i < activeCentipedes.length; i += 1) {
        const c = activeCentipedes[i];
        c.carriedHue = this.centipedeSessionHue;
        c.carriedCharge = 1.0;
        c.lastColorSource = 'mantis_conduct';
        c.mantisConduct = {
          mantis: this,
          phase: 'dispatch_crystal',
          sessionHue: this.centipedeSessionHue,
          targetSticksQueue: queues[i],
          transferring: false,
          transferTimer: 0,
          travelTimer: 14.0,
          timeout: 18.0 * Math.max(1, queues[i].length)
        };
      }
    }

    this.conductedCentipedes.length = 0;
    this.centipedeConductCooldown = randomBetween(180, 300);
  }

  isHunterInAmbushMood(acidSpider) {
    if (
      !acidSpider ||
      acidSpider.exitComplete ||
      acidSpider.isEnteringFromEdge ||
      acidSpider.state === 'exiting' ||
      acidSpider.state === 'brush_cleanup'
    ) {
      return false;
    }
    return Boolean(
      acidSpider.archetype === 'ambush' ||
      (acidSpider.temperament && acidSpider.temperament.ambush >= 0.55) ||
      (acidSpider.ambushStillTimer || 0) > 0 ||
      (acidSpider.webAmbushTimer || 0) > 0
    );
  }

  collectReadyHunterWebs(acidSpider) {
    const out = this._readyHunterWebs;
    out.length = 0;
    if (!acidSpider || !Array.isArray(acidSpider.webs)) return out;
    for (let i = 0; i < acidSpider.webs.length; i += 1) {
      const w = acidSpider.webs[i];
      if (
        w &&
        typeof w.progress === 'number' &&
        w.progress > 0.35 &&
        typeof w.centerX === 'number' &&
        typeof w.centerY === 'number'
      ) {
        out.push(w);
      }
    }
    return out;
  }

  pickPriorityHunterWeb(acidSpider) {
    const ready = this.collectReadyHunterWebs(acidSpider);
    if (ready.length === 0) return null;

    // Приоритет — сеть, на которой Мисливець сидит в засаде
    if (acidSpider.webAmbushWeb && ready.includes(acidSpider.webAmbushWeb)) {
      return acidSpider.webAmbushWeb;
    }

    // Иначе — ближайшая к Мисливцю готовая сеть
    let best = ready[0];
    let bestD = Math.hypot(best.centerX - acidSpider.x, best.centerY - acidSpider.y);
    for (let i = 1; i < ready.length; i += 1) {
      const w = ready[i];
      const d = Math.hypot(w.centerX - acidSpider.x, w.centerY - acidSpider.y);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best;
  }

  findFreeMothsForConduct(moths) {
    const out = this._freeMothsBuf;
    out.length = 0;
    if (!Array.isArray(moths) || moths.length === 0) return out;
    for (let i = 0; i < moths.length; i += 1) {
      const m = moths[i];
      if (
        !m ||
        m.isHidden ||
        m.isConsumed ||
        m.isCaught ||
        m.isEntering ||
        m.isExiting ||
        m.exitComplete ||
        m.tangledInWeb ||
        m.state === 'targeted' ||
        m.state === 'cocooned' ||
        m.state === 'eliminated' ||
        typeof m.x !== 'number' ||
        typeof m.y !== 'number'
      ) {
        continue;
      }
      out.push(m);
    }
    return out;
  }

  getMothConductOrbitCenter(out = this._vortexOut) {
    // Центр круга прямо перед передними хватательными лапами Регента
    return this.localToWorld(0, 56, this.x, this.y, this.heading, out);
  }

  tryStartMothConducting(context = {}, _boundsWidth = 1280, _boundsHeight = 720, options = {}) {
    const force = Boolean(options && options.force === true);
    if (!force && context.cozyScene) return false;
    if (this.isEntering || this.isExiting || this.exitComplete) return false;
    if (this.isHunting() || this.state === 'threat_display') return false;
    if (
      this.state === 'conduct_moths_gather' ||
      this.state === 'conduct_moths_dispatch' ||
      this.state === 'conduct_centipedes_gather' ||
      this.state === 'conduct_centipedes_dispatch'
    ) {
      return false;
    }

    if (!force) {
      if (this.mothConductCooldown > 0) return false;
      const isFreeState =
        this.state === 'corner_watch' ||
        this.state === 'patrol' ||
        this.state === 'corner_ambush';
      if (!isFreeState) return false;
    }

    const hunter = context.acidSpider;
    if (
      !hunter ||
      hunter.exitComplete ||
      hunter.isEnteringFromEdge ||
      hunter.state === 'exiting' ||
      hunter.state === 'brush_cleanup'
    ) {
      return false;
    }
    if (!force) {
      if (!this.isHunterInAmbushMood(hunter)) return false;
      // Не запускаем авто-сценарий, если Мисливець находится рядом с Регентом
      if (Math.hypot(hunter.x - this.x, hunter.y - this.y) < 240) return false;
    }

    const targetWeb = this.pickPriorityHunterWeb(hunter);
    if (!targetWeb) return false;

    const freeMoths = this.findFreeMothsForConduct(context.moths);
    if (freeMoths.length === 0) return false;

    this.releaseConductedFireflies();
    this.releaseConductedCentipedes();
    this.releaseConductedMoths();
    this.releaseConductedEchoMoth();
    this.socialPartner = null;
    this.inspectHoleTarget = null;
    this.threatTarget = null;
    this.groomLegIndex = -1;
    this.wingStretchActive = 0;
    this.wingSoloSide = 0;
    this.flightHeight = 0;

    this.mothConductTargetWeb = targetWeb;
    this.mothConductElapsed = 0;
    this.mothConductDuration = randomBetween(8.0, 12.0);
    this.conductWavePhase = 0;
    this.armRhythmSeed = randomBetween(0, 10);
    this.wingSpreadTarget = 0.36;
    this.state = 'conduct_moths_gather';
    this.stateTimer = this.mothConductDuration;

    const count = freeMoths.length;
    for (let i = 0; i < count; i += 1) {
      const m = freeMoths[i];
      this.conductedMoths.push(m);
      if (m.state === 'piercing') {
        m.state = 'flutter';
        m.pauseTimer = 0;
        m.wingFold = 0;
      }
      m.mantisConduct = {
        mantis: this,
        phase: 'gather',
        orbitAngle: (TWO_PI * i) / Math.max(1, count) + randomBetween(-0.22, 0.22),
        orbitRadius: randomBetween(34, 52),
        orbitSpeed: randomBetween(2.0, 2.65),
        orbitDir: i % 2 === 0 ? 1 : -1,
        pollenTimer: randomBetween(0.35, 0.95),
        targetWeb: null,
        goalX: null,
        goalY: null,
        timeout: this.mothConductDuration + 4.0
      };
    }

    return true;
  }

  dispatchMothsToHunterWeb(context = {}) {
    const hunter = context.acidSpider;
    const hunterActive = Boolean(
      hunter &&
      !hunter.exitComplete &&
      !hunter.isEnteringFromEdge &&
      hunter.state !== 'exiting' &&
      hunter.state !== 'brush_cleanup'
    );

    let targetWeb = null;
    if (hunterActive && Array.isArray(hunter.webs)) {
      if (
        this.mothConductTargetWeb &&
        hunter.webs.includes(this.mothConductTargetWeb) &&
        (this.mothConductTargetWeb.progress ?? 0) > 0.35
      ) {
        targetWeb = this.mothConductTargetWeb;
      } else {
        targetWeb = this.pickPriorityHunterWeb(hunter);
      }
    }

    if (!targetWeb) {
      this.releaseConductedMoths();
      this.mothConductCooldown = randomBetween(420, 480);
      return;
    }

    const webR = Math.min(28, (targetWeb.radius ?? 98) * 0.32);
    for (let i = 0; i < this.conductedMoths.length; i += 1) {
      const m = this.conductedMoths[i];
      if (
        !m ||
        m.isHidden ||
        m.isConsumed ||
        m.isCaught ||
        m.isExiting ||
        m.exitComplete ||
        m.tangledInWeb ||
        m.state === 'targeted' ||
        m.state === 'cocooned' ||
        m.state === 'eliminated' ||
        !m.mantisConduct ||
        m.mantisConduct.mantis !== this
      ) {
        continue;
      }
      const ang = randomBetween(0, TWO_PI);
      const dist = randomBetween(0, webR);
      m.mantisConduct = {
        mantis: this,
        phase: 'dispatch',
        targetWeb,
        goalX: targetWeb.centerX + Math.cos(ang) * dist,
        goalY: targetWeb.centerY + Math.sin(ang) * dist,
        timeout: randomBetween(5.0, 7.0)
      };
    }

    this.conductedMoths.length = 0;
    this.mothConductTargetWeb = null;
    this.mothConductCooldown = randomBetween(420, 480);
  }

  releaseCaughtMoth(consumed = false) {
    const m = this.caughtMoth;
    if (!m) return;
    m.isCaught = false;
    m.eatProgress = 0;
    if (consumed) {
      m.state = 'eliminated';
      m.opacity = 1;
    } else {
      m.opacity = 1;
    }
    this.caughtMoth = null;
  }

  spawnMothDust(x, y, count = 4) {
    for (let i = 0; i < count; i += 1) {
      if (this.dustParticles.length >= MAX_DUST_PARTICLES) {
        this.dustParticles.shift();
      }
      this.dustParticles.push({
        x: x + randomBetween(-5, 5),
        y: y + randomBetween(-5, 5),
        vx: randomBetween(-18, 18),
        vy: randomBetween(8, 28),
        size: randomBetween(1.1, 2.2),
        life: 1.0,
        hue: randomBetween(245, 295)
      });
    }
  }

  spawnMagicParticle(x, y, kind = 'spore', hue = null) {
    if (this.magicParticles.length >= 24) {
      this.magicParticles.shift();
    }
    const activeHue = hue ?? lerpHue(
      this.morph.spotHue,
      this.absorbedSpotHue ?? this.morph.spotHue,
      clamp(this.absorbedSpotBlend || 0, 0, 1)
    );
    if (kind === 'slash') {
      this.magicParticles.push({
        kind: 'slash',
        x: x + randomBetween(-4, 4),
        y: y + randomBetween(-4, 4),
        vx: randomBetween(-14, 14),
        vy: randomBetween(-14, 14),
        size: randomBetween(2.0, 3.6),
        life: 1.0,
        decay: randomBetween(2.2, 3.0),
        hue: activeHue
      });
    } else if (kind === 'dark_mote') {
      // Угольно-чёрные частицы при дирижировании молью (в пределах общего лимита 24 шт.)
      this.magicParticles.push({
        kind: 'dark_mote',
        x: x + randomBetween(-8, 8),
        y: y + randomBetween(-8, 8),
        vx: randomBetween(-12, 12),
        vy: randomBetween(-14, 6),
        size: randomBetween(1.4, 2.8),
        life: 1.0,
        decay: randomBetween(0.85, 1.35),
        hue: 0
      });
    } else if (kind === 'lunar') {
      this.magicParticles.push({
        kind: 'lunar',
        x: x + randomBetween(-8, 8),
        y: y + randomBetween(-8, 8),
        vx: randomBetween(-10, 10),
        vy: randomBetween(-18, -5),
        size: randomBetween(1.2, 2.3),
        life: 1.0,
        decay: randomBetween(0.9, 1.4),
        hue: activeHue
      });
    } else {
      // 'spore' — медленно оседающие золотистые споры для emerald_leaf
      this.magicParticles.push({
        kind: 'spore',
        x: x + randomBetween(-10, 10),
        y: y + randomBetween(-6, 6),
        vx: randomBetween(-9, 9),
        vy: randomBetween(6, 18),
        size: randomBetween(1.3, 2.5),
        life: 1.0,
        decay: randomBetween(0.65, 1.05),
        hue: activeHue
      });
    }
  }

  getAccentHsl(hue, sat, lit, alpha = 1, darkLit = 7, darkHue = null, darkSat = 6) {
    const dark = clamp(this.darkConductBlend || 0, 0, 1);
    if (dark <= 0.005) {
      return hslToString(hue, sat, lit, alpha);
    }
    const h = darkHue === null ? hue : lerpHue(hue, darkHue, dark);
    const s = lerp(sat, darkSat, dark);
    const l = lerp(lit, darkLit, dark);
    return hslToString(h, s, l, alpha);
  }

  isTooCloseToCrystal(px, py, stickInsects, minDist = 115) {
    if (!Array.isArray(stickInsects)) return false;
    for (let i = 0; i < stickInsects.length; i += 1) {
      const st = stickInsects[i];
      if (!st || st.exitComplete || st.isEntering || st.isExiting) continue;
      if (Math.hypot(st.x - px, st.y - py) < minDist) return true;
    }
    return false;
  }

  pickCornerPatrolTarget(boundsWidth, boundsHeight, context = {}) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const maxW = Math.max(this.margin + 30, w - this.margin);
    const safeH = heightSafe(h, this.margin);

    this.homeCornerX = Math.max(this.margin + 40, w - 115);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      let candX;
      let candY;
      // 72% времени держимся в правом верхнем углу и окрестностях
      if (Math.random() < 0.72) {
        candX = clamp(this.homeCornerX - randomBetween(-45, 220), this.margin, maxW);
        candY = clamp(this.homeCornerY + randomBetween(-45, 190), this.margin, safeH);
      } else {
        candX = clamp(w * randomBetween(0.42, 0.82), this.margin, maxW);
        candY = clamp(h * randomBetween(0.16, 0.62), this.margin, safeH);
      }
      this.targetX = candX;
      this.targetY = candY;
      if (!this.isTooCloseToCrystal(candX, candY, context.stickInsects, 115)) break;
    }
  }

  startGrooming(forceMode = null) {
    this.state = 'groom';
    this.gesturePhase = 0;
    this.groomMode = forceMode || (Math.random() < 0.58 ? 'walking_leg' : 'arm');
    this.groomSide = Math.random() < 0.5 ? -1 : 1;
    this.groomLegIndex = this.groomMode === 'walking_leg' ? (this.groomSide < 0 ? 0 : 1) : -1;
    this.stateTimer = this.groomMode === 'walking_leg' ? randomBetween(3.2, 4.8) : randomBetween(2.2, 3.6);
    this.groomCooldown = randomBetween(12, 22);
  }

  startSoloAction(boundsWidth, boundsHeight, context = {}) {
    const id = this.morph ? this.morph.id : 'emerald_leaf';
    const weights = id === 'emerald_leaf'
      ? { wing_bask: 1, blade_sharpen: 1, deep_scan: 4, shadow_strike: 1, edge_patrol: 4, warmup_stretch: 2 }
      : (id === 'orchid_petal'
        ? { wing_bask: 1, blade_sharpen: 4, deep_scan: 1, shadow_strike: 1.5, edge_patrol: 1, warmup_stretch: 2 }
        : { wing_bask: 4, blade_sharpen: 1, deep_scan: 1, shadow_strike: 4, edge_patrol: 1, warmup_stretch: 2 });

    const keys = Object.keys(weights).filter((k) => k !== this.lastSoloAction);
    const total = keys.reduce((sum, k) => sum + weights[k], 0);
    let roll = Math.random() * total;
    let picked = keys[0];
    for (const k of keys) {
      roll -= weights[k];
      if (roll <= 0) {
        picked = k;
        break;
      }
    }

    this.lastSoloAction = picked;
    this.gesturePhase = 0;
    this.soloActionCooldown = randomBetween(14, 24);

    if (picked === 'wing_bask') {
      this.state = 'wing_bask';
      this.stateTimer = randomBetween(3.6, 5.4);
      this.wingStretchActive = 0;
      this.wingSpreadTarget = 0.72;
    } else if (picked === 'blade_sharpen') {
      this.state = 'blade_sharpen';
      this.stateTimer = randomBetween(2.8, 4.4);
    } else if (picked === 'deep_scan') {
      this.state = 'deep_scan';
      this.stateTimer = randomBetween(3.2, 4.8);
      this.scanStepTimer = 0;
    } else if (picked === 'shadow_strike') {
      this.state = 'shadow_strike';
      this.stateTimer = 1.15;
    } else if (picked === 'warmup_stretch') {
      this.state = 'warmup_stretch';
      this.stateTimer = 5.2;
      this.warmupPhase = 0;
      this.wingSoloSide = 0;
      this.wingStretchActive = 0;
      this.wingSpreadTarget = 0;
    } else {
      const w = Math.max(240, boundsWidth || 1280);
      const h = Math.max(240, boundsHeight || 720);
      const alongTop = Math.random() < 0.5;
      this.targetX = alongTop
        ? clamp(w * randomBetween(0.45, 0.88), this.margin, w - this.margin)
        : clamp(w - this.margin - randomBetween(4, 18), this.margin, w - this.margin);
      this.targetY = alongTop
        ? clamp(this.margin + randomBetween(4, 18), this.margin, heightSafe(h, this.margin))
        : clamp(h * randomBetween(0.14, 0.52), this.margin, heightSafe(h, this.margin));
      this.state = 'edge_patrol';
      this.stateTimer = randomBetween(4.5, 7.5);
    }
  }

  tryTriggerThreat(context = {}, cursorX, cursorY) {
    if (this.threatCooldown > 0) return false;
    const allowed =
      this.state === 'corner_watch' ||
      this.state === 'patrol' ||
      this.state === 'groom' ||
      this.state === 'corner_ambush' ||
      this.state === 'warmup_stretch' ||
      this.state === 'wing_bask' ||
      this.state === 'blade_sharpen' ||
      this.state === 'deep_scan' ||
      this.state === 'edge_patrol';
    if (!allowed) return false;

    let threat = null;
    // 1. Близкий Мисливець
    const hunter = context.acidSpider;
    if (hunter && !hunter.exitComplete && !hunter.isEnteringFromEdge && hunter.state !== 'exiting') {
      if (Math.hypot(hunter.x - this.x, hunter.y - this.y) <= 135) {
        threat = hunter;
      }
    }
    // 2. Близкий Ликвидатор
    if (!threat && Array.isArray(context.stagBeetles)) {
      for (let i = 0; i < context.stagBeetles.length; i += 1) {
        const b = context.stagBeetles[i];
        const isBeetleBusy =
          b &&
          (b.state === 'edge_hide' ||
            b.state === 'entering_hide' ||
            b.state === 'wing_rush' ||
            b.state === 'return_bottom' ||
            b.state === 'cleanup_exit_fly');
        if (b && !b.exitComplete && !b.isEntering && !b.isExiting && !isBeetleBusy) {
          if (Math.hypot(b.x - this.x, b.y - this.y) <= 130) {
            threat = b;
            break;
          }
        }
      }
    }
    // 3. Резкий тычок курсором прямо в Регента
    if (!threat && typeof cursorX === 'number' && typeof cursorY === 'number') {
      const distC = Math.hypot(cursorX - this.x, cursorY - this.y);
      const speedC = (this.lastCursorX !== null && this.lastCursorY !== null)
        ? Math.hypot(cursorX - this.lastCursorX, cursorY - this.lastCursorY)
        : 0;
      if (distC <= 68 && speedC >= 16) {
        threat = { x: cursorX, y: cursorY };
      }
    }

    if (!threat) return false;

    this.threatTarget = threat;
    this.threatPhase = 0;
    this.state = 'threat_display';
    this.stateTimer = randomBetween(2.2, 3.3);
    this.wingSoloSide = 0;
    this.wingSpreadTarget = 0.96;
    this.threatCooldown = randomBetween(18, 32);
    this.groomLegIndex = -1;
    return true;
  }

  startPatrolOrHop(boundsWidth, boundsHeight, context = {}) {
    const temp = this.morph.temperament || {};
    this.pickCornerPatrolTarget(boundsWidth, boundsHeight, context);
    const distToTarget = Math.hypot(this.targetX - this.x, this.targetY - this.y);
    if (
      this.hopCooldown <= 0 &&
      distToTarget >= 155 &&
      !this.isTooCloseToCrystal(this.targetX, this.targetY, context.stickInsects, 115) &&
      Math.random() < (temp.hopChance ?? 0.38)
    ) {
      this.startWingHop(this.targetX, this.targetY, boundsWidth, boundsHeight);
      return;
    }

    const weights = Array.isArray(temp.walkWeights) && temp.walkWeights.length >= 5
      ? temp.walkWeights
      : [0.25, 0.2, 0.15, 0.2, 0.2];
    const styleRoll = Math.random();
    const w0 = weights[0];
    const w1 = w0 + weights[1];
    const w2 = w1 + weights[2];
    const w3 = w2 + weights[3];
    this.walkStyle = styleRoll < w0
      ? 'business'
      : (styleRoll < w1
        ? 'leaf_sway'
        : (styleRoll < w2
          ? 'creep'
          : (styleRoll < w3 ? 'regal_stride' : 'zigzag_prowl')));
    this.leafBurstTimer = randomBetween(0.75, 1.45);
    this.leafPauseTimer = 0;
    this.state = 'patrol';
    this.stateTimer = randomBetween(3.8, 6.8);
  }

  chooseNextState(boundsWidth, boundsHeight, context = {}) {
    this.wingSpreadTarget = 0;
    this.wingSoloSide = 0;
    this.socialPartner = null;
    this.groomLegIndex = -1;
    const temp = this.morph.temperament || {};
    const wasStationary =
      this.state === 'corner_watch' ||
      this.state === 'groom' ||
      this.state === 'corner_ambush' ||
      this.state === 'warmup_stretch' ||
      this.state === 'wing_bask' ||
      this.state === 'blade_sharpen' ||
      this.state === 'deep_scan' ||
      this.state === 'shadow_strike';
    this.stationaryStreak = wasStationary ? this.stationaryStreak + 1 : 0;

    // 1. Охота на близкую моль (высший приоритет)
    if (this.huntCooldown <= 0) {
      const moth = this.findHuntableMoth(context.moths, temp.huntRadius ?? 340, context.acidSpider);
      if (moth && Math.random() < (temp.huntChance ?? 0.72)) {
        this.targetMoth = moth;
        this.state = 'stalk_moth';
        this.stateTimer = 6.5;
        return;
      }
    }

    // 2. Дирижирование светлячками (в авторежиме — с плавным ритуалом-паузой перед сбором)
    if (this.conductCooldown <= 0) {
      const freeFireflies = this.findFreeFireflies(context.fireflies, 920);
      if (freeFireflies.length >= 2 && Math.random() < (temp.conductChance ?? 0.65)) {
        this.beginConductRitual(freeFireflies);
        return;
      }
    }

    // 3. Общение с Кристаллом (танец-покачивание) или с пауком (жесты)
    if (this.socialCooldown <= 0) {
      const socialCh = temp.socialChance ?? 0.55;
      const crystal = this.findNearbyCrystal(context.stickInsects, 220);
      if (crystal && Math.random() < socialCh) {
        this.socialPartner = crystal;
        this.socialGesture = Math.random() < 0.35 ? 'bow' : 'sway_dance';
        this.gesturePhase = 0;
        this.state = 'social_crystal';
        this.stateTimer = randomBetween(3.8, 6.2);
        this.socialCooldown = randomBetween(12, 20);
        return;
      }

      const spider = this.findNearbySpider(context, 240);
      if (spider && Math.random() < socialCh) {
        this.socialPartner = spider;
        this.gesturePhase = 0;
        const isHunter = spider.id === 'realistic_spider';
        const pool = isHunter
          ? ['probe', 'half_flare', 'salute']
          : (this.morph?.id === 'dusk_bark' ? ['probe', 'bow', 'salute'] : ['bow', 'salute', 'probe']);
        this.socialGesture = pool[Math.floor(Math.random() * pool.length)];
        this.wingSpreadTarget =
          this.socialGesture === 'half_flare' ? 0.58 : (this.socialGesture === 'salute' ? 0.32 : 0);
        this.state = 'social_spider';
        this.stateTimer = randomBetween(3.0, 5.0);
        this.socialCooldown = randomBetween(12, 20);
        return;
      }
    }

    // Защита от залипания: после 2 стоячих действий подряд обязательно переходим в движение
    if (this.stationaryStreak >= 2) {
      this.stationaryStreak = 0;
      this.startPatrolOrHop(boundsWidth, boundsHeight, context);
      return;
    }

    // 4.1. Умывание: чистка передних кос или опорных лап (средних и задних)
    if (this.groomCooldown <= 0 && Math.random() < (temp.groomChance ?? 0.38)) {
      this.startGrooming();
      return;
    }

    // 4.2. Новые сольные действия (у всех морф, но с приоритетами по характеру)
    if (this.soloActionCooldown <= 0 && Math.random() < 0.42) {
      this.startSoloAction(boundsWidth, boundsHeight, context);
      return;
    }

    // 4.5. Любопытство к дырам на экране (особенно у dusk_bark и orchid_petal)
    const holeChance = this.morph?.id === 'dusk_bark' ? 0.34 : (this.morph?.id === 'orchid_petal' ? 0.24 : 0.12);
    if (Array.isArray(context.damageMarks) && context.damageMarks.length > 0 && Math.random() < holeChance) {
      let nearMark = null;
      let bestD = 320;
      for (let i = 0; i < context.damageMarks.length; i += 1) {
        const mk = context.damageMarks[i];
        if (!mk || mk.isWatcherHole || mk.healing || typeof mk.x !== 'number' || typeof mk.y !== 'number') continue;
        const d = Math.hypot(mk.x - this.x, mk.y - this.y);
        if (d < bestD) {
          bestD = d;
          nearMark = mk;
        }
      }
      if (nearMark) {
        this.inspectHoleTarget = nearMark;
        this.state = 'inspect_hole';
        this.stateTimer = randomBetween(3.2, 5.2);
        return;
      }
    }

    // 5. Засада в правом верхнем углу («Поза ветки»)
    const idleMul = 1 + clamp(context.idleBlend || 0, 0, 1) * 0.45;
    if (this.ambushCooldown <= 0 && Math.random() < (temp.ambushChance ?? 0.24) * idleMul) {
      this.state = 'corner_ambush';
      this.stateTimer = randomBetween(10.0, 18.0) * (temp.ambushDurationMul ?? 1.0) * idleMul;
      this.ambushCooldown = randomBetween(45, 85);
      return;
    }

    // 6. Активный осмотр территории или переход (с выбором стиля походки / редким перелётом)
    if (Math.random() < 0.46) {
      this.state = 'corner_watch';
      this.stateTimer = randomBetween(3.0, 5.8);
      this.watchShiftTimer = randomBetween(1.1, 2.2);
      this.watchTargetHeading = normalizeAngle(this.heading + randomBetween(-0.55, 0.55));
    } else {
      this.startPatrolOrHop(boundsWidth, boundsHeight, context);
    }
  }

  pushWebZoneSlot(zones, count, x, y, radius) {
    let slot = this._webZonePool[count];
    if (!slot) {
      slot = { x: 0, y: 0, radius: 0 };
      this._webZonePool[count] = slot;
    }
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    zones[count] = slot;
    return count + 1;
  }

  collectWebZones(context = {}) {
    const zones = this._webZones;
    let count = 0;
    const gs = context.gentleSpider;
    if (gs && !gs.exitComplete && gs.cornerWeb && (gs.cornerWeb.progress ?? 0) > 0.15) {
      const cw = gs.cornerWeb;
      const activeReach = (cw.reach ?? 215) * (0.2 + 0.8 * clamp(cw.progress ?? 1, 0, 1));
      count = this.pushWebZoneSlot(zones, count, cw.x ?? 0, cw.y ?? 0, activeReach);
    }
    if (Array.isArray(context.createdWebs)) {
      for (let i = 0; i < context.createdWebs.length; i += 1) {
        const w = context.createdWebs[i];
        if (w && typeof w.x === 'number' && typeof w.y === 'number') {
          count = this.pushWebZoneSlot(zones, count, w.x, w.y, w.radius ?? 90);
        }
      }
    }
    if (Array.isArray(context.stickInsects)) {
      for (let i = 0; i < context.stickInsects.length; i += 1) {
        const st = context.stickInsects[i];
        if (!st || st.exitComplete || st.isEntering || st.isExiting) continue;
        if (typeof st.x === 'number' && typeof st.y === 'number') {
          count = this.pushWebZoneSlot(zones, count, st.x, st.y, 75);
        }
      }
    }
    zones.length = count;
    return zones;
  }

  startWingHop(destX, destY, boundsWidth, boundsHeight, options = {}) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const isHunt = Boolean(options.isHunt);
    const dx = destX - this.x;
    const dy = destY - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const desiredDist = isHunt ? Math.max(140, dist - 60) : dist;
    const hopDist = clamp(desiredDist, 140, isHunt ? 340 : 260);

    this.hopStartX = this.x;
    this.hopStartY = this.y;
    this.hopGoalX = clamp(this.x + (dx / dist) * hopDist, this.margin, w - this.margin);
    this.hopGoalY = clamp(this.y + (dy / dist) * hopDist, this.margin, heightSafe(h, this.margin));
    this.hopProgress = 0;
    this.isHuntHop = isHunt;
    this.state = 'wing_hop';
    this.stateTimer = 1.45;
    this.wingSpreadTarget = 0.95;
    if (isHunt) {
      this.huntHopCooldown = randomBetween(2.2, 3.6);
    } else {
      this.hopCooldown = randomBetween(48, 85);
    }
  }

  moveToward(destX, destY, speed, dt, boundsWidth, boundsHeight, turnSpeed = 3.6, allowEdge = false, webZones = null) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const minX = allowEdge ? -120 : this.margin;
    const minY = allowEdge ? -120 : this.margin;
    const maxX = allowEdge ? w + 210 : w - this.margin;
    const maxY = allowEdge ? h + 120 : heightSafe(h, this.margin);

    let steerX = destX - this.x;
    let steerY = destY - this.y;
    const dist = Math.hypot(steerX, steerY);
    const prevHeading = this.heading;
    let blocked = false;

    // Мягкий обход паутин и Кристалов (суммируем перекрытия без резких переключений)
    if (!allowEdge && Array.isArray(webZones) && webZones.length > 0 && dist > 2) {
      const dirX = steerX / dist;
      const dirY = steerY / dist;
      let avoidX = 0;
      let avoidY = 0;
      for (let i = 0; i < webZones.length; i += 1) {
        const z = webZones[i];
        const dxZ = this.x - z.x;
        const dyZ = this.y - z.y;
        const distZ = Math.hypot(dxZ, dyZ) || 1;
        const safeR = z.radius + 36;
        const softR = safeR + 36;
        if (distZ < softR) {
          blocked = true;
          const nx = dxZ / distZ;
          const ny = dyZ / distZ;
          if (this.avoidWebDir === 0) {
            this.avoidWebDir = (nx * dirY - ny * dirX) >= 0 ? 1 : -1;
          }
          const tx = -ny * this.avoidWebDir;
          const ty = nx * this.avoidWebDir;
          const strength = clamp((softR - distZ) / (softR - safeR + 18), 0, 1.3);
          avoidX += (tx * 1.1 + nx * 0.85) * strength;
          avoidY += (ty * 1.1 + ny * 0.85) * strength;
        }
      }
      if (blocked) {
        steerX = dirX + avoidX;
        steerY = dirY + avoidY;
      }
    }
    if (!blocked) this.avoidWebDir = 0;

    if (dist > 1.5) {
      const desired = Math.atan2(steerY, steerX);
      const diff = normalizeAngle(desired - this.heading);
      this.heading = normalizeAngle(this.heading + diff * Math.min(1, turnSpeed * dt));

      const step = Math.min(dist, speed * dt);
      this.x = clamp(this.x + Math.cos(this.heading) * step, minX, maxX);
      this.y = clamp(this.y + Math.sin(this.heading) * step, minY, maxY);
    }

    const signedDelta = normalizeAngle(this.heading - prevHeading);
    this.turnRateActual = dt > 0 ? Math.abs(signedDelta) / dt : 0;
    this.turnSignedRate = dt > 0 ? signedDelta / dt : 0;
    return dist;
  }

  updateLegs(dt, speedMag, planted = false) {
    let airborne = 0;
    for (let i = 0; i < this.legs.length; i += 1) {
      if (this.legs[i].stepping) airborne += 1;
    }
    const isTurning = this.turnRateActual > 0.35;
    const speedBoost = clamp(1.0 + speedMag / 55 + this.turnRateActual * 0.45, 1.0, 2.35);
    const bodyRot = this.heading - Math.PI * 0.5;
    const cosR = Math.cos(bodyRot);
    const sinR = Math.sin(bodyRot);
    let leanTarget = 0;
    let surgeTarget = 0;

    const isCleaningLeg = this.state === 'groom' && this.groomMode === 'walking_leg' && this.groomLegIndex >= 0;
    const groomTargetBlend = isCleaningLeg && this.stateTimer > 0.45 ? 1 : 0;
    this.groomLegBlend = lerp(this.groomLegBlend, groomTargetBlend, Math.min(1, dt * 5.2));

    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];
      const stridePush = speedMag > 1.5 && !planted ? (cfg.forwardPull >= 0 ? 11.0 : 13.5) : 0;
      const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, stridePush, _mantisPtA);

      // Если эту среднюю опорную лапку сейчас чистит — плавно подтягиваем её прямо к челюстям
      if (i === this.groomLegIndex && this.groomLegBlend > 0.02) {
        const nibbleX = Math.sin(this.gesturePhase * 2.2) * 0.9;
        const nibbleY = Math.cos(this.gesturePhase * 2.6) * 1.1;
        const mouthPt = this.localToWorld(cfg.side * 1.3 + nibbleX, 25.2 + nibbleY, this.x, this.y, this.heading, _mantisPtB);
        leg.stepping = false;
        leg.stepProgress = 0;
        leg.footX = lerp(ideal.x, mouthPt.x, this.groomLegBlend);
        leg.footY = lerp(ideal.y, mouthPt.y, this.groomLegBlend);
        leg.liftHeight = 0;
        leanTarget += cfg.side * this.groomLegBlend * 0.10;
        continue;
      }

      const hip = this.localToWorld(cfg.hipX, cfg.hipY, this.x, this.y, this.heading, _mantisPtB);
      const maxReach = (cfg.seg1 + cfg.seg2) * 0.94 * this.scale;

      if (leg.stepping) {
        leg.stepProgress = Math.min(1, leg.stepProgress + dt * cfg.stepRate * speedBoost);
        const p = leg.stepProgress;
        const smooth = p * p * (3 - 2 * p);
        const arc = Math.sin(p * Math.PI) * (cfg.side * 4.2 * this.scale);
        const perpX = -Math.sin(this.heading) * arc;
        const perpY = Math.cos(this.heading) * arc;
        // Плавно подтягиваем цель шага к актуальной идеальной точке при быстром ходе/повороте
        const goalTrackRate = isTurning ? 12.5 : 8.0;
        leg.goalX = lerp(leg.goalX, ideal.x, Math.min(1, dt * goalTrackRate));
        leg.goalY = lerp(leg.goalY, ideal.y, Math.min(1, dt * goalTrackRate));
        leg.footX = lerp(leg.startX, leg.goalX, smooth) + perpX;
        leg.footY = lerp(leg.startY, leg.goalY, smooth) + perpY;
        leg.liftHeight = Math.sin(p * Math.PI) * 5.6 * this.scale;

        leanTarget -= cfg.side * Math.sin(p * Math.PI) * 0.085;
        surgeTarget += Math.sin(p * Math.PI) * 1.2;

        if (leg.stepProgress >= 1) {
          leg.stepping = false;
          leg.stepProgress = 0;
          leg.liftHeight = 0;
          leg.footX = leg.goalX;
          leg.footY = leg.goalY;
          airborne = Math.max(0, airborne - 1);
        }
      } else {
        const drift = Math.hypot(ideal.x - leg.footX, ideal.y - leg.footY);
        const hipDist = Math.hypot(leg.footX - hip.x, leg.footY - hip.y);
        const turnAdj = isTurning ? Math.min(12, this.turnRateActual * 4.5) * this.scale : 0;
        const baseThreshMul = planted && !isTurning ? 1.35 : 0.96;
        const threshold = Math.max(10, cfg.stepThreshold * baseThreshMul * this.scale - turnAdj);
        const localFootX = (leg.footX - this.x) * cosR + (leg.footY - this.y) * sinR;
        const crossedBody = localFootX * cfg.side < 10 * this.scale;
        const overStretched = hipDist > maxReach * 0.96;
        if ((drift > threshold && airborne < 2) || overStretched || crossedBody) {
          leg.stepping = true;
          leg.stepProgress = 0;
          leg.startX = leg.footX;
          leg.startY = leg.footY;
          leg.goalX = ideal.x;
          leg.goalY = ideal.y;
          airborne += 1;
        }
      }

      // Жёсткий физический лимит: стопа не может уйти от сустава бедра дальше длины сегментов
      const dxH = leg.footX - hip.x;
      const dyH = leg.footY - hip.y;
      const distH = Math.hypot(dxH, dyH);
      if (distH > maxReach && distH > 0.001) {
        const k = maxReach / distH;
        leg.footX = hip.x + dxH * k;
        leg.footY = hip.y + dyH * k;
      }
    }

    // Подвижный изгиб в стыке спинки и брюшка (реагирует на повороты и ритм ходьбы)
    const walkFlex = speedMag > 2 ? Math.sin(this.walkPhase) * 0.11 : 0;
    const bendTarget = clamp(-this.turnSignedRate * 0.30 + walkFlex, -0.46, 0.46);
    const rollTarget = clamp(leanTarget + this.turnSignedRate * 0.11, -0.24, 0.24);
    this.bodyBend = lerp(this.bodyBend, bendTarget, Math.min(1, dt * 7.0));
    this.bodyRoll = lerp(this.bodyRoll, rollTarget, Math.min(1, dt * 7.5));
    this.stepSurge = lerp(this.stepSurge, surgeTarget + this.armPullSurge, Math.min(1, dt * 8.5));
  }

  updateMicroMimicry(dt, cursorX, cursorY, context = {}) {
    this.headScanTimer -= dt;

    // Двухступенчатое раскрытие: сначала расходятся плотные надкрылья, затем выходят длинные перепончатые крылья
    const targetOpen = clamp(this.wingSpreadTarget, 0, 1);
    const tegminaGoal = targetOpen > 0.05 ? targetOpen : (this.hindWingOpenBlend > 0.12 ? 0.65 : 0);
    this.tegminaOpenBlend = lerp(this.tegminaOpenBlend, tegminaGoal, Math.min(1, dt * (targetOpen > 0.05 ? 6.2 : 4.8)));

    const hindGoal = (targetOpen > 0.05 && this.tegminaOpenBlend > targetOpen * 0.48) ? targetOpen : 0;
    this.hindWingOpenBlend = lerp(this.hindWingOpenBlend, hindGoal, Math.min(1, dt * (targetOpen > 0.05 ? 6.8 : 6.2)));

    const isMothConduct =
      this.state === 'conduct_moths_gather' ||
      this.state === 'conduct_moths_dispatch' ||
      this.state === 'conduct_echo_gather' ||
      this.state === 'conduct_echo_dispatch';

    // Живое шевеление усиков (быстрее при охоте, угрозе и дирижировании)
    const antRate = (this.state === 'stalk_moth' || this.state === 'aim_moth' || this.state === 'strike_moth') ? 8.2
      : (this.state === 'threat_display') ? 6.8
      : (this.state === 'conduct_gather' || this.state === 'conduct_dispatch' || this.state === 'conduct_centipedes_gather' || this.state === 'conduct_centipedes_dispatch' || isMothConduct) ? 5.2
      : (this.state === 'corner_ambush') ? 0.9 : 2.1;
    this.antennaPhase += dt * antRate;

    // Мягкий кристаллический отклик лезвий при дирижировании, угрозе, атаке и жестах
    const glowGoal = (this.state === 'threat_display') ? 1.0
      : (this.state === 'conduct_gather' || this.state === 'conduct_dispatch' || this.state === 'conduct_centipedes_gather' || this.state === 'conduct_centipedes_dispatch' || isMothConduct) ? 0.95
      : (this.state === 'conduct_ritual' || this.state === 'blade_sharpen' || this.state === 'wing_bask') ? 0.55
      : (this.state === 'aim_moth' || this.state === 'strike_moth' || this.state === 'stalk_moth' || this.state === 'shadow_strike') ? 0.78
      : (this.state === 'social_spider' || this.state === 'social_crystal') ? 0.45
      : (this.state === 'corner_ambush') ? 0.02 : 0.08;
    this.crystalGlow = lerp(this.crystalGlow, glowGoal, Math.min(1, dt * 4.0));

    // Плавный переход свечения в угольно-чёрный и обратно
    const darkRate = isMothConduct ? 2.6 : 1.15;
    this.darkConductBlend = lerp(this.darkConductBlend || 0, isMothConduct ? 1 : 0, Math.min(1, dt * darkRate));
    if (!isMothConduct && this.darkConductBlend < 0.004) this.darkConductBlend = 0;

    // Плавный переход в режим засады и проявление корпуса при входе
    this.ambushBlend = lerp(this.ambushBlend, this.state === 'corner_ambush' ? 1 : 0, Math.min(1, dt * 2.2));
    this.manifestBlend = lerp(this.manifestBlend, 1.0, Math.min(1, dt * 1.45));

    // Определяем, куда смотрит независимая треугольная голова
    let lookTarget = null;
    if (this.state === 'stalk_moth' || this.state === 'aim_moth' || this.state === 'strike_moth') {
      lookTarget = this.targetMoth;
    } else if (this.state === 'conduct_moths_dispatch' && this.mothConductTargetWeb && typeof this.mothConductTargetWeb.centerX === 'number') {
      lookTarget = { x: this.mothConductTargetWeb.centerX, y: this.mothConductTargetWeb.centerY };
    } else if (this.state === 'conduct_moths_gather') {
      this.headTargetRel = Math.sin(this.conductWavePhase * 0.9) * 0.24;
    } else if (this.state === 'threat_display') {
      lookTarget = this.threatTarget;
    } else if (this.state === 'social_spider' || this.state === 'social_crystal') {
      lookTarget = this.socialPartner;
    } else if (this.state === 'inspect_hole') {
      lookTarget = this.inspectHoleTarget;
    } else if (this.state === 'eating_moth') {
      this.headTargetRel = Math.sin(this.chewPhase * 2.2) * 0.16;
    } else if (this.state === 'groom') {
      this.headTargetRel = this.groomSide * 0.34 + Math.sin(this.gesturePhase * 2.4) * 0.12;
    } else if (this.state === 'deep_scan') {
      // Угол головы задаётся рывками в update()
    } else if (typeof cursorX === 'number' && typeof cursorY === 'number' && Math.hypot(cursorX - this.x, cursorY - this.y) < 185) {
      lookTarget = { x: cursorX, y: cursorY };
    } else if (this.headScanTimer <= 0) {
      this.headScanTimer = this.state === 'corner_watch' ? randomBetween(0.65, 1.55) : randomBetween(1.1, 2.4);
      this.headTargetRel = randomBetween(-0.62, 0.62);
    }

    // Лёгкий сдвиг внимания на близкий Кристал (редким тиком, без смены state)
    if (lookTarget === null && (this.state === 'corner_watch' || this.state === 'patrol')) {
      this.attentionCheckTimer -= dt;
      if (this.attentionCheckTimer <= 0) {
        this.attentionCheckTimer = randomBetween(0.42, 0.62);
        this.attentionPeer = this.findNearbyCrystal(context.stickInsects, 240);
      }
      const peer = this.attentionPeer;
      if (peer && !peer.exitComplete && !peer.isExiting && Math.hypot(peer.x - this.x, peer.y - this.y) <= 260) {
        lookTarget = peer;
        if (typeof peer.time === 'number') {
          const phaseDiff = normalizeAngle(peer.time * 1.4 - this.swayPhase);
          this.swayPhase += phaseDiff * Math.min(1, dt * 0.75);
        }
      } else {
        this.attentionPeer = null;
      }
    }

    if (lookTarget && typeof lookTarget.x === 'number') {
      const angToTarget = Math.atan2(lookTarget.y - this.y, lookTarget.x - this.x);
      this.headTargetRel = clamp(normalizeAngle(angToTarget - this.heading), -0.68, 0.68);
    }

    this.headRelAngle = lerp(this.headRelAngle, this.headTargetRel, Math.min(1, dt * 6.5));

    // Отблеск в глазах при фокусе на цели, дирижировании или угрозе
    const glintGoal = (
      lookTarget !== null ||
      this.state === 'conduct_gather' ||
      this.state === 'conduct_dispatch' ||
      this.state === 'conduct_centipedes_gather' ||
      this.state === 'conduct_centipedes_dispatch' ||
      isMothConduct ||
      this.state === 'constellation_conduct' ||
      this.state === 'threat_display'
    ) ? 1.0 : 0.0;
    this.eyeGlintBlend = lerp(this.eyeGlintBlend, glintGoal, Math.min(1, dt * 4.5));

    // Раскачивание корпуса: резкий параллакс в aim_moth, танец с Кристаллом, лёгкий ветер в паузах
    const isLeafPause = this.state === 'patrol' && this.walkStyle === 'leaf_sway' && this.leafPauseTimer > 0;
    const targetSway = this.state === 'aim_moth' ? 4.8
      : this.state === 'social_crystal' ? 5.2
      : isLeafPause ? 2.6
      : this.state === 'corner_watch' ? 1.4
      : this.state === 'corner_ambush' ? 0.25 : 0.4;
    const swayRate = this.state === 'aim_moth' ? 6.8 : this.state === 'social_crystal' ? 3.2 : 1.8;
    this.swayAmount = lerp(this.swayAmount, targetSway, Math.min(1, dt * 4.5));
    this.swayPhase += dt * swayRate;

    // Генерация магических частиц под текущую морфу
    const morphId = this.morph.id;
    const isMagicAction =
      this.state === 'conduct_gather' ||
      this.state === 'conduct_dispatch' ||
      this.state === 'conduct_centipedes_gather' ||
      this.state === 'conduct_centipedes_dispatch' ||
      this.state === 'constellation_conduct' ||
      this.state === 'wing_hop' ||
      this.state === 'wing_bask' ||
      this.state === 'threat_display';

    if (isMothConduct) {
      const isEchoConduct =
        this.state === 'conduct_echo_gather' ||
        this.state === 'conduct_echo_dispatch';
      const isDarkDispatch =
        this.state === 'conduct_moths_dispatch' ||
        this.state === 'conduct_echo_dispatch';
      const darkRateSpawn = isDarkDispatch ? 15.0 : (isEchoConduct ? 6.5 : 7.5);
      if (Math.random() < dt * darkRateSpawn) {
        let originX = this.x;
        let originY = this.y;
        if (!isEchoConduct) {
          const vortex = this.getMothConductOrbitCenter();
          originX = vortex.x;
          originY = vortex.y;
        }
        const ang = randomBetween(0, TWO_PI);
        const rad = isEchoConduct
          ? randomBetween(18, 46)
          : (isDarkDispatch ? randomBetween(8, 28) : randomBetween(30, 62));
        const px = originX + Math.cos(ang) * rad;
        const py = originY + Math.sin(ang) * rad;
        this.spawnMagicParticle(px, py, 'dark_mote');
        const lastP = this.magicParticles[this.magicParticles.length - 1];
        if (lastP && lastP.kind === 'dark_mote') {
          if (isDarkDispatch) {
            // В момент отправки тёмная дымка летит вперёд по направлению жеста
            lastP.vx = Math.cos(this.heading) * randomBetween(36, 72) + randomBetween(-14, 14);
            lastP.vy = Math.sin(this.heading) * randomBetween(36, 72) + randomBetween(-14, 14);
          } else if (isEchoConduct) {
            // Вокруг корпуса Регента — мягкое кружение дымки
            const swirl = randomBetween(10, 20);
            lastP.vx = -Math.sin(ang) * swirl + randomBetween(-6, 6);
            lastP.vy = Math.cos(ang) * swirl + randomBetween(-6, 6);
          } else {
            // При сборе обычной моли — плавно затягивается по спирали в центр воронки
            const pull = randomBetween(16, 30);
            const swirl = randomBetween(10, 20);
            lastP.vx = -Math.cos(ang) * pull - Math.sin(ang) * swirl;
            lastP.vy = -Math.sin(ang) * pull + Math.cos(ang) * swirl;
          }
        }
      }
    } else if (morphId === 'emerald_leaf') {
      const rate = (isMagicAction || this.state === 'social_crystal' || this.wingStretchActive > 0) ? 5.5 : 0;
      if (rate > 0 && Math.random() < dt * rate) {
        const pt = this.localToWorld(randomBetween(-6, 6), randomBetween(-14, 14), this.x, this.y, this.heading, _mantisPtA);
        this.spawnMagicParticle(pt.x, pt.y, 'spore');
      }
    } else if (morphId === 'orchid_petal') {
      const rate = this.state === 'strike_moth' ? 28.0 : (isMagicAction ? 9.5 : 0);
      if (rate > 0 && Math.random() < dt * rate) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const pt = this.localToWorld(side * randomBetween(8, 16), randomBetween(18, 32), this.x, this.y, this.heading, _mantisPtA);
        this.spawnMagicParticle(pt.x, pt.y, 'slash');
      }
    } else if (morphId === 'dusk_bark') {
      const rate = (isMagicAction || this.state === 'aim_moth') ? 5.0 : 0;
      if (rate > 0 && Math.random() < dt * rate) {
        const pt = this.localToWorld(randomBetween(-7, 7), randomBetween(-8, 20), this.x, this.y, this.heading, _mantisPtA);
        this.spawnMagicParticle(pt.x, pt.y, 'lunar');
      }
    }

    // Обновление магических частиц
    for (let i = this.magicParticles.length - 1; i >= 0; i -= 1) {
      const p = this.magicParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'spore') {
        p.x += Math.sin(this.time * 3.0 + i) * 7.5 * dt;
      }
      p.life -= p.decay * dt;
      if (p.life <= 0) this.magicParticles.splice(i, 1);
    }

    // Пыльца при поедании моли
    for (let i = this.dustParticles.length - 1; i >= 0; i -= 1) {
      const p = this.dustParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt * 0.95;
      if (p.life <= 0) this.dustParticles.splice(i, 1);
    }
  }

  update(dt, cursorX, cursorY, boundsWidth = 1280, boundsHeight = 720, context = {}) {
    if (this.exitComplete) return;

    const w = Math.max(240, boundsWidth || context.boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || context.boundsHeight || 720);
    const oldX = this.x;
    const oldY = this.y;
    const oldHeading = this.heading;

    this.time = (this.time + dt) % TIME_WRAP;
    if (this.walkPhase > TWO_PI * 100) this.walkPhase %= TWO_PI;
    if (this.swayPhase > TWO_PI * 100) this.swayPhase %= TWO_PI;
    if (this.antennaPhase > TWO_PI * 100) this.antennaPhase %= TWO_PI;
    if (this.conductWavePhase > TWO_PI * 100) this.conductWavePhase %= TWO_PI;
    this.stateTimer -= dt;
    if (this.conductCooldown > 0) this.conductCooldown = Math.max(0, this.conductCooldown - dt);
    if (this.centipedeConductCooldown > 0) this.centipedeConductCooldown = Math.max(0, this.centipedeConductCooldown - dt);
    if (this.mothConductCooldown > 0) this.mothConductCooldown = Math.max(0, this.mothConductCooldown - dt);
    if (this.huntCooldown > 0) this.huntCooldown = Math.max(0, this.huntCooldown - dt);
    if (this.socialCooldown > 0) this.socialCooldown = Math.max(0, this.socialCooldown - dt);
    if (this.groomCooldown > 0) this.groomCooldown = Math.max(0, this.groomCooldown - dt);
    if (this.hopCooldown > 0) this.hopCooldown = Math.max(0, this.hopCooldown - dt);
    if (this.huntHopCooldown > 0) this.huntHopCooldown = Math.max(0, this.huntHopCooldown - dt);
    if (this.ambushCooldown > 0) this.ambushCooldown = Math.max(0, this.ambushCooldown - dt);
    if (this.threatCooldown > 0) this.threatCooldown = Math.max(0, this.threatCooldown - dt);
    if (this.cursorCuriousCooldown > 0) this.cursorCuriousCooldown = Math.max(0, this.cursorCuriousCooldown - dt);
    if (this.soloActionCooldown > 0) this.soloActionCooldown = Math.max(0, this.soloActionCooldown - dt);
    if (this.yieldCooldown > 0) this.yieldCooldown = Math.max(0, this.yieldCooldown - dt);
    if (this.yieldPauseTimer > 0) this.yieldPauseTimer = Math.max(0, this.yieldPauseTimer - dt);
    if (this.forcedMoveTimer > 0) this.forcedMoveTimer = Math.max(0, this.forcedMoveTimer - dt);

    if (this.isEntering) {
      const dist = this.moveToward(this.targetX, this.targetY, 52, dt, w, h, 3.6, true);
      if (dist <= 12) {
        this.isEntering = false;
        this.state = 'corner_watch';
        this.stateTimer = randomBetween(2.5, 4.5);
      }
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      const headingDelta = normalizeAngle(this.heading - oldHeading);
      this.turnRateActual = dt > 0 ? Math.abs(headingDelta) / dt : 0;
      this.turnSignedRate = dt > 0 ? headingDelta / dt : 0;
      this.updateLegs(dt, speedMag, false);
      this.updateMicroMimicry(dt, cursorX, cursorY, context);
      return;
    }

    if (this.isExiting) {
      const tx = this.exitTargetX ?? (w + 145);
      const ty = this.exitTargetY ?? 48;
      const spd = this.exitSpeed ?? 62;
      this.moveToward(tx, ty, spd, dt, w, h, 3.2, true);
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateLegs(dt, speedMag, false);
      if (this.x >= w + 125) {
        this.isExiting = false;
        this.exitComplete = true;
      }
      return;
    }

    let plantedFourLegs = false;
    let targetLeftSpread = 0;
    let targetRightSpread = 0;
    let targetLeftReach = 0;
    let targetRightReach = 0;

    // Мирная мульти-сцена: спокойный leaf_sway («Коронованный рог» / «Читальный зал») или мягкий «Дуэт в такт»
    const cozy = context.cozyScene;
    if (
      cozy &&
      cozy.mantis === this &&
      this.forcedMoveTimer <= 0 &&
      (this.state === 'corner_watch' || this.state === 'patrol' || this.state === 'corner_ambush')
    ) {
      this.walkStyle = 'leaf_sway';
      const dx = cozy.mantisSpotX - this.x;
      const dy = cozy.mantisSpotY - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 18) {
        this.moveToward(cozy.mantisSpotX, cozy.mantisSpotY, 44, dt, w, h, 4.2);
      } else {
        const ang = Math.atan2(cozy.focusY - this.y, cozy.focusX - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 4.5));
      }
      this.wingSpreadTarget = cozy.mantisMode === 'duet'
        ? 0.24 + 0.16 * (0.5 + 0.5 * Math.sin(cozy.elapsed * 3.1))
        : 0;
      this.swayPhase += dt * (cozy.mantisMode === 'duet' ? 3.1 : 1.9);
      this.tegminaOpenBlend += (this.wingSpreadTarget - this.tegminaOpenBlend) * Math.min(1, dt * 5.0);
      this.hindWingOpenBlend += (this.wingSpreadTarget * 0.72 - this.hindWingOpenBlend) * Math.min(1, dt * 4.5);
      this.updateLegs(dt, dist > 18 ? 44 : 0, dist <= 18);
      return;
    }

    // Реакция на «Живое созвездие»: разворот к центру и плавное дирижирование
    const constEv = context.constellationEvent;
    const isConstellationActive = Boolean(
      constEv && (constEv.phase === 'orbiting' || constEv.phase === 'climax') && typeof constEv.x === 'number'
    );
    if (
      this.forcedMoveTimer <= 0 &&
      isConstellationActive &&
      (this.state === 'corner_watch' || this.state === 'patrol' || this.state === 'corner_ambush')
    ) {
      this.state = 'constellation_conduct';
      this.stateTimer = 4.0;
      this.wingSpreadTarget = 0.55;
    }

    if (
      this.forcedMoveTimer <= 0 &&
      this.centipedeConductCooldown <= 0 &&
      (this.state === 'corner_watch' || this.state === 'patrol' || this.state === 'corner_ambush')
    ) {
      if (this.tryStartCentipedeConducting(context, w, h)) {
        // Запущен редкий сеанс дирижирования Провідниками
      }
    }

    if (
      this.forcedMoveTimer <= 0 &&
      context.echoMoth &&
      context.echoMoth.state === 'roam' &&
      (this.state === 'corner_watch' || this.state === 'patrol' || this.state === 'corner_ambush')
    ) {
      this.echoConductCheckTimer -= dt;
      if (this.echoConductCheckTimer <= 0) {
        this.echoConductCheckTimer = randomBetween(2.2, 3.8);
        this.tryStartEchoConducting(context);
      }
    }

    if (
      this.forcedMoveTimer <= 0 &&
      this.mothConductCooldown <= 0 &&
      (this.state === 'corner_watch' || this.state === 'patrol' || this.state === 'corner_ambush')
    ) {
      this.mothConductCheckTimer -= dt;
      if (this.mothConductCheckTimer <= 0) {
        this.mothConductCheckTimer = randomBetween(3.2, 4.8);
        this.tryStartMothConducting(context, w, h);
      }
    }

    if (this.state === 'constellation_conduct') {
      plantedFourLegs = true;
      this.conductWavePhase += dt * 3.6;
      if (isConstellationActive) {
        const ang = Math.atan2(constEv.y - this.y, constEv.x - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 3.2));
        if (typeof constEv.climaxHue === 'number') {
          this.absorbedSpotHue = lerpHue(this.absorbedSpotHue, constEv.climaxHue, Math.min(1, dt * 3.0));
          this.absorbedSpotBlend = lerp(this.absorbedSpotBlend, 0.9, Math.min(1, dt * 2.5));
        }
        this.stateTimer = 1.2;
      }
      targetLeftSpread = 0.5 + Math.sin(this.conductWavePhase) * 0.35;
      targetRightSpread = 0.5 + Math.cos(this.conductWavePhase) * 0.35;
      targetLeftReach = 0.38 + Math.sin(this.conductWavePhase * 1.4) * 0.25;
      targetRightReach = 0.38 + Math.cos(this.conductWavePhase * 1.4) * 0.25;
      if (!isConstellationActive || this.stateTimer <= 0) {
        this.wingSpreadTarget = 0;
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'conduct_ritual') {
      // Плавная пауза-настройка перед дирижированием: корпус спокоен, лапы мягко приподнимаются
      plantedFourLegs = true;
      this.conductWavePhase += dt * 2.1;
      const breath = Math.sin(this.conductWavePhase);

      targetLeftSpread = 0.16 + breath * 0.06;
      targetRightSpread = 0.16 - breath * 0.06;
      targetLeftReach = 0.18 + Math.sin(this.conductWavePhase * 0.85) * 0.08;
      targetRightReach = 0.18 - Math.sin(this.conductWavePhase * 0.85) * 0.08;

      if (this.stateTimer <= 0) {
        const freshList = this.findFreeFireflies(context.fireflies, 950);
        const pool = freshList.length >= 2 ? freshList : this.pendingConductFireflies;
        this.pendingConductFireflies = [];
        if (Array.isArray(pool) && pool.length >= 2) {
          this.startConducting(pool, w, h);
        } else {
          this.wingSpreadTarget = 0;
          this.chooseNextState(w, h, context);
        }
      }
    } else if (this.state === 'conduct_gather') {
      // Уверенно стоит на 4 лапах, передние лапы делают плавные волнообразные дирижёрские движения
      plantedFourLegs = true;
      this.conductWavePhase += dt * 3.1;

      // Впитывание среднего цвета светлячков в кристаллические лезвия и глазки крыльев
      let sinH = 0;
      let cosH = 0;
      let cntH = 0;
      for (let i = 0; i < this.conductedFireflies.length; i += 1) {
        const f = this.conductedFireflies[i];
        if (f && typeof f.hue === 'number') {
          const rad = (f.hue * Math.PI) / 180;
          sinH += Math.sin(rad);
          cosH += Math.cos(rad);
          cntH += 1;
        }
      }
      if (cntH > 0) {
        const avgHue = ((Math.atan2(sinH, cosH) * 180) / Math.PI + 360) % 360;
        this.absorbedSpotHue = lerpHue(this.absorbedSpotHue, avgHue, Math.min(1, dt * 3.2));
        this.absorbedSpotBlend = lerp(this.absorbedSpotBlend, 1.0, Math.min(1, dt * 2.6));
      }
      const t = this.conductWavePhase + this.armRhythmSeed;

      targetLeftSpread = 0.40 + Math.sin(t * 0.95) * 0.34 + Math.cos(t * 1.7) * 0.08;
      targetRightSpread = 0.40 + Math.cos(t * 0.85) * 0.34 + Math.sin(t * 1.55) * 0.08;
      targetLeftReach = 0.32 + Math.sin(t * 1.35 + 0.6) * 0.24;
      targetRightReach = 0.32 + Math.cos(t * 1.2) * 0.24;

      if (this.stateTimer <= 0) {
        this.state = 'conduct_dispatch';
        this.stateTimer = 0.65;
        this.wingSpreadTarget = 0.85;
      }
    } else if (this.state === 'conduct_dispatch') {
      plantedFourLegs = true;
      targetLeftSpread = 0.95;
      targetRightSpread = 0.95;
      targetLeftReach = 0.9;
      targetRightReach = 0.9;

      if (this.stateTimer <= 0) {
        this.dispatchFirefliesToTargets(context);
        this.wingSpreadTarget = 0;
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'conduct_centipedes_gather') {
      // 3-фазная хореография (21–25 сек):
      // 1) круговые движения левой лапой -> 2) круговые правой -> 3) плавный синхрон обеими
      plantedFourLegs = true;
      this.centipedeConductElapsed += dt;
      this.conductWavePhase += dt * 2.15;

      // Проверяем, что хотя бы один Провідник ещё в сеансе
      let aliveCount = 0;
      for (let i = this.conductedCentipedes.length - 1; i >= 0; i -= 1) {
        const c = this.conductedCentipedes[i];
        if (!c || c.exitComplete || c.isExiting || !c.mantisConduct || c.mantisConduct.mantis !== this) {
          this.conductedCentipedes.splice(i, 1);
        } else {
          aliveCount += 1;
        }
      }

      if (aliveCount === 0) {
        this.wingSpreadTarget = 0;
        this.centipedeConductCooldown = randomBetween(180, 300);
        this.chooseNextState(w, h, context);
      } else {
        this.absorbedSpotHue = lerpHue(this.absorbedSpotHue, this.centipedeSessionHue, Math.min(1, dt * 2.4));
        this.absorbedSpotBlend = lerp(this.absorbedSpotBlend, 1.0, Math.min(1, dt * 2.2));

        const frac = clamp(this.centipedeConductElapsed / Math.max(1, this.centipedeConductDuration), 0, 1);
        const ph = this.conductWavePhase;

        if (frac < 0.34) {
          // Фаза 1: плавный круг левой лапой, правая спокойно приоткрыта
          targetLeftSpread = 0.48 + Math.cos(ph) * 0.36;
          targetLeftReach = 0.36 + Math.sin(ph) * 0.34;
          targetRightSpread = 0.08 + Math.sin(ph * 0.5) * 0.06;
          targetRightReach = 0.12 + Math.cos(ph * 0.5) * 0.05;
        } else if (frac < 0.68) {
          // Фаза 2: плавный круг правой лапой, левая мягко удерживает ритм
          targetRightSpread = 0.48 + Math.cos(ph) * 0.36;
          targetRightReach = 0.36 + Math.sin(ph) * 0.34;
          targetLeftSpread = 0.08 + Math.sin(ph * 0.5) * 0.06;
          targetLeftReach = 0.12 + Math.cos(ph * 0.5) * 0.05;
        } else {
          // Фаза 3: плавный синхрон обеими лапами с нарастающей амплитудой
          const syncPh = ph * 1.15;
          targetLeftSpread = 0.56 + Math.cos(syncPh) * 0.34;
          targetRightSpread = 0.56 + Math.cos(syncPh) * 0.34;
          targetLeftReach = 0.42 + Math.sin(syncPh) * 0.36;
          targetRightReach = 0.42 + Math.sin(syncPh) * 0.36;
        }

        if (this.stateTimer <= 0) {
          this.state = 'conduct_centipedes_dispatch';
          this.stateTimer = 0.75;
          this.wingSpreadTarget = 0.92;
        }
      }
    } else if (this.state === 'conduct_centipedes_dispatch') {
      plantedFourLegs = true;
      targetLeftSpread = 0.98;
      targetRightSpread = 0.98;
      targetLeftReach = 0.94;
      targetRightReach = 0.94;

      if (this.stateTimer <= 0) {
        this.dispatchCentipedesToTargets(context);
        this.wingSpreadTarget = 0;
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'conduct_moths_gather') {
      // Стоит на 4 лапах, плавно ведёт передними лапами в противофазе, зазывая молей в круг
      plantedFourLegs = true;
      this.mothConductElapsed += dt;
      this.conductWavePhase += dt * 2.45;

      const hunter = context.acidSpider;
      const hunterOk = Boolean(
        hunter &&
        !hunter.exitComplete &&
        !hunter.isEnteringFromEdge &&
        hunter.state !== 'exiting' &&
        hunter.state !== 'brush_cleanup'
      );

      let targetWeb = this.mothConductTargetWeb;
      if (
        !hunterOk ||
        !targetWeb ||
        !Array.isArray(hunter.webs) ||
        !hunter.webs.includes(targetWeb) ||
        (targetWeb.progress ?? 0) <= 0.35
      ) {
        targetWeb = hunterOk ? this.pickPriorityHunterWeb(hunter) : null;
        this.mothConductTargetWeb = targetWeb;
      }

      let aliveCount = 0;
      for (let i = this.conductedMoths.length - 1; i >= 0; i -= 1) {
        const m = this.conductedMoths[i];
        const valid = Boolean(
          m &&
          !m.isHidden &&
          !m.isConsumed &&
          !m.isCaught &&
          !m.isExiting &&
          !m.exitComplete &&
          !m.tangledInWeb &&
          m.state !== 'targeted' &&
          m.state !== 'cocooned' &&
          m.state !== 'eliminated' &&
          m.mantisConduct &&
          m.mantisConduct.mantis === this
        );
        if (!valid) {
          if (m && m.mantisConduct && m.mantisConduct.mantis === this) {
            m.mantisConduct = null;
          }
          this.conductedMoths.splice(i, 1);
        } else {
          aliveCount += 1;
        }
      }

      if (!hunterOk || !targetWeb || aliveCount === 0) {
        this.releaseConductedMoths();
        this.wingSpreadTarget = 0;
        this.mothConductCooldown = randomBetween(420, 480);
        this.chooseNextState(w, h, context);
      } else {
        // Ближе к финалу сбора мягко разворачивается в сторону целевой сети охотника
        const frac = clamp(this.mothConductElapsed / Math.max(1, this.mothConductDuration), 0, 1);
        if (frac > 0.65) {
          const angToWeb = Math.atan2(targetWeb.centerY - this.y, targetWeb.centerX - this.x);
          this.heading = normalizeAngle(this.heading + normalizeAngle(angToWeb - this.heading) * Math.min(1, dt * 1.9));
        }

        const ph = this.conductWavePhase;
        targetLeftSpread = 0.44 + Math.cos(ph) * 0.30;
        targetRightSpread = 0.44 - Math.cos(ph) * 0.30;
        targetLeftReach = 0.34 + Math.sin(ph) * 0.28;
        targetRightReach = 0.34 - Math.sin(ph) * 0.28;

        if (this.stateTimer <= 0) {
          this.state = 'conduct_moths_dispatch';
          this.stateTimer = 0.75;
          this.wingSpreadTarget = 0.78;
        }
      }
    } else if (this.state === 'conduct_moths_dispatch') {
      plantedFourLegs = true;
      if (this.mothConductTargetWeb && typeof this.mothConductTargetWeb.centerX === 'number') {
        const angToWeb = Math.atan2(this.mothConductTargetWeb.centerY - this.y, this.mothConductTargetWeb.centerX - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(angToWeb - this.heading) * Math.min(1, dt * 4.5));
      }
      targetLeftSpread = 0.88;
      targetRightSpread = 0.88;
      targetLeftReach = 0.96;
      targetRightReach = 0.96;

      if (this.stateTimer <= 0) {
        this.dispatchMothsToHunterWeb(context);
        this.wingSpreadTarget = 0;
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'conduct_echo_gather') {
      plantedFourLegs = true;
      this.echoConductElapsed += dt;
      this.conductWavePhase += dt * 2.55;
      const em = this.conductedEchoMoth;
      if (!em || em.state !== 'conducted' || !em.mantisConduct || em.mantisConduct.mantis !== this) {
        this.conductedEchoMoth = null;
        this.wingSpreadTarget = 0;
        this.chooseNextState(w, h, context);
      } else {
        const ph = this.conductWavePhase;
        targetLeftSpread = 0.46 + Math.cos(ph) * 0.32;
        targetRightSpread = 0.46 - Math.cos(ph) * 0.32;
        targetLeftReach = 0.36 + Math.sin(ph) * 0.28;
        targetRightReach = 0.36 - Math.sin(ph) * 0.28;
        if (this.stateTimer <= 0) {
          this.state = 'conduct_echo_dispatch';
          this.stateTimer = 0.7;
          this.wingSpreadTarget = 0.82;
        }
      }
    } else if (this.state === 'conduct_echo_dispatch') {
      plantedFourLegs = true;
      targetLeftSpread = 0.9;
      targetRightSpread = 0.9;
      targetLeftReach = 0.96;
      targetRightReach = 0.96;
      if (this.stateTimer <= 0) {
        const em = this.conductedEchoMoth;
        const targetHole = em && typeof em.pickRandomHole === 'function'
          ? em.pickRandomHole(context.damageMarks)
          : null;
        this.releaseConductedEchoMoth(targetHole);
        this.wingSpreadTarget = 0;
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'stalk_moth') {
      const m = this.targetMoth;
      if (!m || m.isHidden || m.isConsumed || m.isCaught || m.isExiting || m.exitComplete || m.state === 'targeted' || m.state === 'cocooned' || m.state === 'eliminated' || (context.acidSpider && context.acidSpider.preyMoth === m)) {
        this.targetMoth = null;
        this.chooseNextState(w, h, context);
      } else {
        // Уверенный подход быстрее средней скорости моли
        const dist = this.moveToward(m.x, m.y, 74, dt, w, h, 5.8, false, this.collectWebZones(context));
        targetLeftSpread = 0.24;
        targetRightSpread = 0.24;
        targetLeftReach = 0.22;
        targetRightReach = 0.22;
        if (dist <= 82) {
          this.state = 'aim_moth';
          this.stateTimer = randomBetween(0.32, 0.52);
        } else if (dist >= 210 && this.huntHopCooldown <= 0) {
          this.startWingHop(m.x, m.y, w, h, { isHunt: true });
        } else if (this.stateTimer <= 0) {
          this.targetMoth = null;
          this.chooseNextState(w, h, context);
        }
      }
    } else if (this.state === 'aim_moth') {
      // Короткая раскачка и «натяжение» корпуса назад перед молниеносным выпадом
      plantedFourLegs = true;
      const m = this.targetMoth;
      if (!m || m.isHidden || m.isConsumed || m.isCaught || m.isExiting || m.exitComplete || m.state === 'targeted' || m.state === 'cocooned' || m.state === 'eliminated' || (context.acidSpider && context.acidSpider.preyMoth === m)) {
        this.targetMoth = null;
        this.chooseNextState(w, h, context);
      } else {
        const ang = Math.atan2(m.y - this.y, m.x - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 8.5));
        this.armPullSurge = lerp(this.armPullSurge, -2.6, Math.min(1, dt * 9.0));
        targetLeftSpread = 0.48;
        targetRightSpread = 0.48;
        targetLeftReach = -0.26;
        targetRightReach = -0.26;

        const dist = Math.hypot(m.x - this.x, m.y - this.y);
        if (dist > 130) {
          this.state = 'stalk_moth';
          this.stateTimer = 3.5;
        } else if (this.stateTimer <= 0) {
          this.state = 'strike_moth';
          this.stateTimer = 0.34;
          this.wingSpreadTarget = 0.35;
        }
      }
    } else if (this.state === 'strike_moth') {
      // Резкий выпад вперёд: сначала раскрытые клешни на вылете, затем захлопывание на цели
      plantedFourLegs = false;
      const snapPhase = this.stateTimer < 0.14;
      targetLeftReach = snapPhase ? 0.65 : 1.15;
      targetRightReach = snapPhase ? 0.65 : 1.15;
      targetLeftSpread = snapPhase ? -0.14 : 0.54;
      targetRightSpread = snapPhase ? -0.14 : 0.54;

      const m = this.targetMoth;
      if (m && !m.isHidden && !m.isConsumed && !m.isCaught && !m.isExiting && !m.exitComplete && m.state !== 'targeted' && m.state !== 'cocooned' && m.state !== 'eliminated' && !(context.acidSpider && context.acidSpider.preyMoth === m)) {
        const dist = this.moveToward(m.x, m.y, 220, dt, w, h, 10.0, false);
        this.armPullSurge = 6.2;
        if (dist <= 78) {
          this.caughtMoth = m;
          m.isCaught = true;
          this.targetMoth = null;
          this.eatProgress = 0;
          this.chewPhase = 0;
          // Мгновенный захват: клешни резко смыкаются вокруг моли
          this.leftArmSpread = -0.16;
          this.rightArmSpread = -0.16;
          this.leftArmReach = 0.42;
          this.rightArmReach = 0.42;
          this.wingSpreadTarget = 0;
          this.state = 'eating_moth';
          this.stateTimer = randomBetween(3.4, 4.8);
          this.spawnMothDust(m.x, m.y, 8);
        }
      }
      if (this.state === 'strike_moth' && this.stateTimer <= 0) {
        this.targetMoth = null;
        this.wingSpreadTarget = 0;
        this.huntCooldown = randomBetween(8, 14);
        this.startGrooming('arm');
      }
    } else if (this.state === 'eating_moth') {
      // Держит тельце моли в передних лапах перед мордочкой и недолго грызёт
      plantedFourLegs = true;
      this.chewPhase += dt * 7.5;
      this.eatProgress = clamp(this.eatProgress + dt * 0.25, 0, 1);

      targetLeftSpread = -0.06 + Math.sin(this.chewPhase) * 0.07;
      targetRightSpread = -0.06 - Math.sin(this.chewPhase) * 0.07;
      targetLeftReach = 0.24 + Math.cos(this.chewPhase) * 0.07;
      targetRightReach = 0.24 + Math.cos(this.chewPhase) * 0.07;

      const chewBob = Math.sin(this.chewPhase) * 1.1;
      const mouthPos = this.localToWorld(0, 30.5 + chewBob, this.x, this.y, this.heading, _mantisPtA);
      if (this.caughtMoth) {
        this.caughtMoth.x = mouthPos.x;
        this.caughtMoth.y = mouthPos.y;
        this.caughtMoth.angle = normalizeAngle(this.heading + Math.PI * 0.5 + Math.sin(this.chewPhase) * 0.14);
        this.caughtMoth.eatProgress = this.eatProgress;
        if (Math.random() < dt * 2.5) {
          this.spawnMothDust(mouthPos.x, mouthPos.y, 2);
        }
      }

      if (this.stateTimer <= 0 || this.eatProgress >= 1) {
        this.releaseCaughtMoth(true);
        this.huntCooldown = randomBetween(24, 40);
        this.startGrooming('arm');
      }
    } else if (this.state === 'groom') {
      plantedFourLegs = true;
      this.gesturePhase += dt * 6.2;
      const rub = Math.sin(this.gesturePhase) * 0.22;
      if (this.groomMode === 'walking_leg') {
        // Передняя лапа со стороны очищаемой опорной слегка помогает удерживать её у рта
        if (this.groomSide < 0) {
          targetLeftSpread = -0.20 + rub * 0.35;
          targetLeftReach = 0.24 + rub * 0.5;
          targetRightSpread = 0.12;
          targetRightReach = 0.04;
        } else {
          targetRightSpread = -0.20 + rub * 0.35;
          targetRightReach = 0.24 + rub * 0.5;
          targetLeftSpread = 0.12;
          targetLeftReach = 0.04;
        }
      } else {
        // Чистка одной из передних лап-кос у мордочки
        if (this.groomSide < 0) {
          targetLeftSpread = -0.28 + rub * 0.3;
          targetLeftReach = 0.20 + rub;
          targetRightSpread = 0.08;
          targetRightReach = 0.02;
        } else {
          targetRightSpread = -0.28 + rub * 0.3;
          targetRightReach = 0.20 + rub;
          targetLeftSpread = 0.08;
          targetLeftReach = 0.02;
        }
      }
      if (this.stateTimer <= 0) {
        this.groomLegIndex = -1;
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'social_spider') {
      // Общение с пауками жестами передних лап
      plantedFourLegs = true;
      this.gesturePhase += dt * 4.2;
      if (this.socialPartner && typeof this.socialPartner.x === 'number') {
        const ang = Math.atan2(this.socialPartner.y - this.y, this.socialPartner.x - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 3.5));
      }
      if (this.socialGesture === 'bow') {
        // Спокойный поклон: косы мягко сведены к груди, плавное дыхание
        const wave = Math.sin(this.gesturePhase * 0.65);
        targetLeftSpread = -0.14 + wave * 0.08;
        targetRightSpread = -0.14 + wave * 0.08;
        targetLeftReach = 0.08 + wave * 0.12;
        targetRightReach = 0.08 + wave * 0.12;
      } else if (this.socialGesture === 'probe') {
        // Настороженное прощупывание: косы вытянуты вперёд и поочерёдно смещаются
        const wave = Math.sin(this.gesturePhase * 0.85);
        targetLeftSpread = 0.14 + wave * 0.12;
        targetRightSpread = 0.14 - wave * 0.12;
        targetLeftReach = 0.36 + wave * 0.16;
        targetRightReach = 0.36 - wave * 0.16;
      } else if (this.socialGesture === 'half_flare') {
        // Предупреждающий полу-раскрыв: широкие косы и короткое напряжение
        const pulse = Math.sin(this.gesturePhase * 1.1);
        targetLeftSpread = 0.72 + pulse * 0.14;
        targetRightSpread = 0.72 - pulse * 0.14;
        targetLeftReach = 0.42 + Math.cos(this.gesturePhase) * 0.12;
        targetRightReach = 0.42 - Math.cos(this.gesturePhase) * 0.12;
      } else {
        // 'salute' — дирижёрский салют
        targetLeftSpread = 0.55 + Math.sin(this.gesturePhase) * 0.35;
        targetRightSpread = 0.55 - Math.sin(this.gesturePhase) * 0.35;
        targetLeftReach = 0.35 + Math.max(0, Math.sin(this.gesturePhase)) * 0.3;
        targetRightReach = 0.35 + Math.max(0, -Math.sin(this.gesturePhase)) * 0.3;
      }

      const partnerOk = Boolean(
        this.socialPartner &&
        !this.socialPartner.exitComplete &&
        this.socialPartner.state !== 'exiting' &&
        Math.hypot(this.socialPartner.x - this.x, this.socialPartner.y - this.y) <= 300
      );
      if (!partnerOk || this.stateTimer <= 0) {
        this.wingSpreadTarget = 0;
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'social_crystal') {
      // Танец-покачивание с Кристаллом
      plantedFourLegs = true;
      if (this.socialPartner && typeof this.socialPartner.x === 'number') {
        const ang = Math.atan2(this.socialPartner.y - this.y, this.socialPartner.x - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 2.5));
      }
      this.gesturePhase += dt * 3.0;
      if (this.socialGesture === 'bow') {
        const wave = Math.sin(this.gesturePhase * 0.7);
        targetLeftSpread = -0.12 + wave * 0.08;
        targetRightSpread = -0.12 + wave * 0.08;
        targetLeftReach = 0.12 + wave * 0.1;
        targetRightReach = 0.12 + wave * 0.1;
      } else {
        targetLeftSpread = 0.22 + Math.sin(this.swayPhase) * 0.14;
        targetRightSpread = 0.22 - Math.sin(this.swayPhase) * 0.14;
      }
      const partnerOk = Boolean(
        this.socialPartner &&
        !this.socialPartner.exitComplete &&
        !this.socialPartner.isExiting &&
        Math.hypot(this.socialPartner.x - this.x, this.socialPartner.y - this.y) <= 280
      );
      if (!partnerOk || this.stateTimer <= 0) {
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'threat_display') {
      // Дейматическая стойка угрозы: широко разведённые косы, раскрытые крылья, покачивание
      plantedFourLegs = true;
      this.threatPhase += dt * 4.6;
      if (this.threatTarget && typeof this.threatTarget.x === 'number') {
        const ang = Math.atan2(this.threatTarget.y - this.y, this.threatTarget.x - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 5.5));
      }
      const sway = Math.sin(this.threatPhase);
      this.armPullSurge = lerp(this.armPullSurge, sway * 2.2, Math.min(1, dt * 8));
      targetLeftSpread = 0.88 + sway * 0.14;
      targetRightSpread = 0.88 - sway * 0.14;
      targetLeftReach = 0.52 + Math.cos(this.threatPhase) * 0.15;
      targetRightReach = 0.52 - Math.cos(this.threatPhase) * 0.15;

      const targetOk = Boolean(
        this.threatTarget &&
        !this.threatTarget.exitComplete &&
        Math.hypot(this.threatTarget.x - this.x, this.threatTarget.y - this.y) <= 230
      );
      if (!targetOk || this.stateTimer <= 0) {
        this.threatTarget = null;
        this.wingSpreadTarget = 0;
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'corner_ambush') {
      // Засада в правом верхнем углу («Поза ветки»): замирает, но следит глазами и бьёт близкую моль
      const distToCorner = Math.hypot(this.homeCornerX - this.x, this.homeCornerY - this.y);
      const cornerBlocked =
        distToCorner <= 165 &&
        this.isTooCloseToCrystal(this.homeCornerX, this.homeCornerY, context.stickInsects, 105);
      if (distToCorner > 22 && !cornerBlocked) {
        this.moveToward(this.homeCornerX, this.homeCornerY, 34, dt, w, h, 3.6, false, this.collectWebZones(context));
        targetLeftSpread = -0.16;
        targetRightSpread = -0.16;
        targetLeftReach = 0.0;
        targetRightReach = 0.0;
      } else {
        plantedFourLegs = true;
        const cornerHeading = Math.PI * 0.74;
        this.heading = normalizeAngle(this.heading + normalizeAngle(cornerHeading - this.heading) * Math.min(1, dt * 2.4));
        targetLeftSpread = -0.22;
        targetRightSpread = -0.22;
        targetLeftReach = -0.06;
        targetRightReach = -0.06;

        // Мгновенный срыв в атаку, если моль подлетела слишком близко
        const closeMoth = this.findHuntableMoth(context.moths, 105, context.acidSpider);
        if (closeMoth) {
          this.targetMoth = closeMoth;
          this.state = 'aim_moth';
          this.stateTimer = 0.55;
        }
      }
      if (this.state === 'corner_ambush' && !this.tryTriggerThreat(context, cursorX, cursorY) && this.stateTimer <= 0) {
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'wing_hop') {
      // Короткий планирующий перелёт-прыжок с полным раскрытием крыльев
      plantedFourLegs = false;
      this.hopProgress = clamp(this.hopProgress + dt * (this.isHuntHop ? 1.3 : 1.05), 0, 1);
      const p = this.hopProgress;
      const smooth = p * p * (3 - 2 * p);
      this.flightHeight = Math.sin(p * Math.PI);

      const dx = this.hopGoalX - this.hopStartX;
      const dy = this.hopGoalY - this.hopStartY;
      const desired = Math.atan2(dy, dx);
      this.heading = normalizeAngle(this.heading + normalizeAngle(desired - this.heading) * Math.min(1, dt * 6.5));

      this.x = lerp(this.hopStartX, this.hopGoalX, smooth);
      this.y = lerp(this.hopStartY, this.hopGoalY, smooth);
      this.snapLegs();

      targetLeftSpread = 0.42;
      targetRightSpread = 0.42;
      targetLeftReach = 0.48;
      targetRightReach = 0.48;

      if (p >= 1 || this.stateTimer <= 0) {
        this.flightHeight = 0;
        this.wingSpreadTarget = 0;
        const wasHuntHop = this.isHuntHop;
        this.isHuntHop = false;
        const m = this.targetMoth;
        const mothStillValid = Boolean(
          wasHuntHop &&
          m &&
          !m.isHidden &&
          !m.isConsumed &&
          !m.isCaught &&
          !m.isExiting &&
          !m.exitComplete &&
          m.state !== 'targeted' &&
          m.state !== 'cocooned' &&
          m.state !== 'eliminated' &&
          !(context.acidSpider && context.acidSpider.preyMoth === m)
        );
        if (mothStillValid) {
          const distToMoth = Math.hypot(m.x - this.x, m.y - this.y);
          if (distToMoth <= 95) {
            this.state = 'aim_moth';
            this.stateTimer = 0.28;
          } else {
            this.state = 'stalk_moth';
            this.stateTimer = 6.5;
          }
        } else {
          if (wasHuntHop) this.targetMoth = null;
          this.state = 'corner_watch';
          this.stateTimer = randomBetween(1.8, 3.2);
        }
      }
    } else if (this.state === 'patrol') {
      const webZones = this.collectWebZones(context);
      let dist = 999;

      // Вежливая очередь в правом верхнем углу с Кристалами
      if (this.yieldPauseTimer <= 0 && this.yieldCooldown <= 0 && this.x >= w - 340 && this.y <= 300) {
        this.yieldCheckTimer -= dt;
        if (this.yieldCheckTimer <= 0) {
          this.yieldCheckTimer = randomBetween(0.35, 0.55);
          if (this.isTooCloseToCrystal(this.x, this.y, context.stickInsects, 145)) {
            this.yieldPauseTimer = randomBetween(0.6, 1.2);
            this.yieldCooldown = randomBetween(3.2, 5.2);
          }
        }
      }

      if (this.yieldPauseTimer > 0) {
        plantedFourLegs = true;
        this.armPullSurge = lerp(this.armPullSurge, 0, Math.min(1, dt * 8));
        dist = Math.hypot(this.targetX - this.x, this.targetY - this.y);
        targetLeftSpread = -0.14;
        targetRightSpread = -0.14;
        targetLeftReach = 0.04;
        targetRightReach = 0.04;
      } else if (this.walkStyle === 'leaf_sway') {
        // Походка «Лист на ветру»: короткие рывки с паузами и покачиванием, лапы прижаты
        if (this.leafPauseTimer > 0) {
          this.leafPauseTimer -= dt;
          plantedFourLegs = true;
          this.armPullSurge = lerp(this.armPullSurge, 0, Math.min(1, dt * 8));
          dist = Math.hypot(this.targetX - this.x, this.targetY - this.y);
          targetLeftSpread = -0.18 + Math.sin(this.swayPhase) * 0.05;
          targetRightSpread = -0.18 - Math.sin(this.swayPhase) * 0.05;
          targetLeftReach = -0.02;
          targetRightReach = -0.02;
          if (this.leafPauseTimer <= 0) {
            this.leafBurstTimer = randomBetween(0.75, 1.45);
          }
        } else {
          this.leafBurstTimer -= dt;
          this.walkPhase += dt * 5.2;
          dist = this.moveToward(this.targetX, this.targetY, 36, dt, w, h, 3.8, false, webZones);
          targetLeftSpread = -0.12 + Math.sin(this.walkPhase) * 0.09;
          targetRightSpread = -0.12 - Math.sin(this.walkPhase) * 0.09;
          targetLeftReach = 0.06;
          targetRightReach = 0.06;
          if (this.leafBurstTimer <= 0) {
            this.leafPauseTimer = randomBetween(0.55, 1.15);
          }
        }
      } else if (this.walkStyle === 'creep') {
        // Крадущийся шаг: очень медленно, косы чуть разведены и нацелены вперёд
        this.walkPhase += dt * 2.8;
        this.armPullSurge = lerp(this.armPullSurge, 0, Math.min(1, dt * 8));
        dist = this.moveToward(this.targetX, this.targetY, 21, dt, w, h, 3.0, false, webZones);
        targetLeftSpread = 0.16 + Math.sin(this.walkPhase) * 0.06;
        targetRightSpread = 0.16 - Math.sin(this.walkPhase) * 0.06;
        targetLeftReach = 0.28 + Math.cos(this.walkPhase) * 0.06;
        targetRightReach = 0.28 - Math.cos(this.walkPhase) * 0.06;
      } else if (this.walkStyle === 'regal_stride') {
        // Размеренный царственный шаг: плавный ход с приподнятыми и слегка разведёнными косами
        this.walkPhase += dt * 3.4;
        const swayWave = Math.sin(this.walkPhase);
        this.armPullSurge = lerp(this.armPullSurge, Math.max(0, swayWave) * 1.1, Math.min(1, dt * 7));
        dist = this.moveToward(this.targetX, this.targetY, 31, dt, w, h, 3.4, false, webZones);
        targetLeftSpread = 0.26 + swayWave * 0.14;
        targetRightSpread = 0.26 - swayWave * 0.14;
        targetLeftReach = 0.18 + Math.cos(this.walkPhase) * 0.1;
        targetRightReach = 0.18 - Math.cos(this.walkPhase) * 0.1;
      } else if (this.walkStyle === 'zigzag_prowl') {
        // Разведывательный шаг галсами: мягкая змейка с активным осмотром по сторонам
        this.walkPhase += dt * 4.2;
        this.armPullSurge = lerp(this.armPullSurge, 0.6, Math.min(1, dt * 7));
        const toX = this.targetX - this.x;
        const toY = this.targetY - this.y;
        const rawDist = Math.hypot(toX, toY) || 1;
        const zigAmt = Math.min(48, rawDist * 0.35) * Math.sin(this.walkPhase * 0.55);
        const zigDestX = this.targetX + (-toY / rawDist) * zigAmt;
        const zigDestY = this.targetY + (toX / rawDist) * zigAmt;
        this.moveToward(zigDestX, zigDestY, 35, dt, w, h, 4.4, false, webZones);
        dist = rawDist;
        targetLeftSpread = 0.08 + Math.sin(this.walkPhase) * 0.12;
        targetRightSpread = 0.08 - Math.sin(this.walkPhase) * 0.12;
        targetLeftReach = 0.22 + Math.cos(this.walkPhase * 1.1) * 0.12;
        targetRightReach = 0.22 - Math.cos(this.walkPhase * 1.1) * 0.12;
      } else {
        // Деловой шаг с опорой на передние лапы: вынос -> зацеп -> подтягивание
        this.walkPhase += dt * 4.6;
        const leftCycle = (this.walkPhase / (Math.PI * 2)) % 1;
        const rightCycle = ((this.walkPhase + Math.PI) / (Math.PI * 2)) % 1;

        const leftStep = calcArmStepOut(leftCycle, _armStepL);
        const rightStep = calcArmStepOut(rightCycle, _armStepR);
        const stepPullPower = Math.max(leftStep.pull, rightStep.pull);

        this.armPullSurge = lerp(this.armPullSurge, stepPullPower * 2.4, Math.min(1, dt * 10));
        dist = this.moveToward(this.targetX, this.targetY, 40 + stepPullPower * 18, dt, w, h, 4.2, false, webZones);

        targetLeftSpread = leftStep.spread;
        targetRightSpread = rightStep.spread;
        targetLeftReach = leftStep.reach;
        targetRightReach = rightStep.reach;
      }

      const targetBlocked =
        dist < 145 &&
        this.isTooCloseToCrystal(this.targetX, this.targetY, context.stickInsects, 105);
      if (!this.tryTriggerThreat(context, cursorX, cursorY) && (dist <= 16 || targetBlocked || this.stateTimer <= 0)) {
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'curious_cursor') {
      // Любопытство к неподвижному курсору: 1–2 осторожных шага и изучение усиками
      const hasCursor = typeof cursorX === 'number' && typeof cursorY === 'number';
      const distC = hasCursor ? Math.hypot(cursorX - this.x, cursorY - this.y) : 999;
      if (!hasCursor || distC > 220 || this.cursorStillTimer < 0.2) {
        this.chooseNextState(w, h, context);
      } else if (distC > 92) {
        this.moveToward(cursorX, cursorY, 20, dt, w, h, 3.4, false, this.collectWebZones(context));
        targetLeftSpread = 0.08;
        targetRightSpread = 0.08;
        targetLeftReach = 0.22;
        targetRightReach = 0.22;
      } else {
        plantedFourLegs = true;
        const ang = Math.atan2(cursorY - this.y, cursorX - this.x);
        this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 3.8));
        targetLeftSpread = -0.06 + Math.sin(this.time * 2.6) * 0.08;
        targetRightSpread = -0.06 - Math.sin(this.time * 2.6) * 0.08;
        targetLeftReach = 0.14;
        targetRightReach = 0.14;
      }
      if (this.state === 'curious_cursor' && !this.tryTriggerThreat(context, cursorX, cursorY) && this.stateTimer <= 0) {
        this.chooseNextState(w, h, context);
      }
      } else if (this.state === 'inspect_hole') {
      const hole = this.inspectHoleTarget;
      const idleSpeedMul = 1 - clamp(context.idleBlend || 0, 0, 1) * 0.25;
      const holeValid = Boolean(
        hole &&
        !hole.healing &&
        Array.isArray(context.damageMarks) &&
        context.damageMarks.includes(hole)
      );
      if (!holeValid) {
        this.inspectHoleTarget = null;
        this.chooseNextState(w, h, context);
      } else {
        const distH = Math.hypot(hole.x - this.x, hole.y - this.y);
        if (distH > 68) {
          this.moveToward(hole.x, hole.y, 26 * idleSpeedMul, dt, w, h, 3.4, false, this.collectWebZones(context));
          targetLeftSpread = 0.06;
          targetRightSpread = 0.06;
          targetLeftReach = 0.24;
          targetRightReach = 0.24;
        } else {
          plantedFourLegs = true;
          const ang = Math.atan2(hole.y - this.y, hole.x - this.x);
          this.heading = normalizeAngle(this.heading + normalizeAngle(ang - this.heading) * Math.min(1, dt * 3.0));
          targetLeftSpread = -0.04 + Math.sin(this.time * 2.2) * 0.08;
          targetRightSpread = -0.04 - Math.sin(this.time * 2.2) * 0.08;
          targetLeftReach = 0.16;
          targetRightReach = 0.16;
        }
        if (this.stateTimer <= 0) {
          this.inspectHoleTarget = null;
          this.chooseNextState(w, h, context);
        }
      }
      } else if (this.state === 'wing_bask') {
      // 1. Раскрытие веера: плавная поза с приоткрытыми крыльями и мягким покачиванием
      plantedFourLegs = true;
      this.gesturePhase += dt * 2.2;
      targetLeftSpread = 0.24 + Math.sin(this.gesturePhase) * 0.1;
      targetRightSpread = 0.24 - Math.sin(this.gesturePhase) * 0.1;
      targetLeftReach = 0.16;
      targetRightReach = 0.16;
      if (this.stateTimer < 0.65) this.wingSpreadTarget = 0;
      if (!this.tryTriggerThreat(context, cursorX, cursorY) && this.stateTimer <= 0) {
        this.wingSpreadTarget = 0;
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'blade_sharpen') {
      // 2. Заточка кос: ритмичное потирание передних лезвий друг о друга перед грудью
      plantedFourLegs = true;
      this.gesturePhase += dt * 7.2;
      const rub = Math.sin(this.gesturePhase);
      targetLeftSpread = -0.22 + rub * 0.08;
      targetRightSpread = -0.22 - rub * 0.08;
      targetLeftReach = 0.26 + rub * 0.16;
      targetRightReach = 0.26 - rub * 0.16;
      if (!this.tryTriggerThreat(context, cursorX, cursorY) && this.stateTimer <= 0) {
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'deep_scan') {
      // 3. Сканирование территории: корпус неподвижен, голова делает резкие повороты
      plantedFourLegs = true;
      this.scanStepTimer -= dt;
      if (this.scanStepTimer <= 0) {
        this.scanStepTimer = randomBetween(0.75, 1.25);
        this.headTargetRel = randomBetween(-0.66, 0.66);
      }
      targetLeftSpread = 0.06;
      targetRightSpread = 0.06;
      targetLeftReach = 0.18;
      targetRightReach = 0.18;
      if (!this.tryTriggerThreat(context, cursorX, cursorY) && this.stateTimer <= 0) {
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'shadow_strike') {
      // 4. Тренировка выпада: короткий замах -> быстрый хлёсткий удар в пустоту
      plantedFourLegs = true;
      if (this.stateTimer > 0.45) {
        this.armPullSurge = lerp(this.armPullSurge, -2.0, Math.min(1, dt * 8));
        targetLeftSpread = 0.42;
        targetRightSpread = 0.42;
        targetLeftReach = -0.22;
        targetRightReach = -0.22;
      } else if (this.stateTimer > 0.18) {
        this.armPullSurge = 4.2;
        targetLeftSpread = 0.5;
        targetRightSpread = 0.5;
        targetLeftReach = 1.05;
        targetRightReach = 1.05;
      } else {
        this.armPullSurge = lerp(this.armPullSurge, 0, Math.min(1, dt * 10));
        targetLeftSpread = -0.1;
        targetRightSpread = -0.1;
        targetLeftReach = 0.12;
        targetRightReach = 0.12;
      }
      if (this.stateTimer <= 0) {
        this.chooseNextState(w, h, context);
      }
      } else if (this.state === 'warmup_stretch') {
      // Разминка: левая лапа -> правая лапа -> левое крыло -> правое крыло -> стряхивание
      plantedFourLegs = true;
      this.warmupPhase += dt;
      const t = this.warmupPhase;

      if (t < 0.95) {
        // 1. Вытягивание левой передней лапы
        const p = Math.sin((t / 0.95) * Math.PI);
        targetLeftReach = lerp(0.05, 0.96, p);
        targetLeftSpread = lerp(-0.08, 0.34, p);
        targetRightReach = 0.04;
        targetRightSpread = -0.12;
      } else if (t < 1.9) {
        // 2. Вытягивание правой передней лапы
        const p = Math.sin(((t - 0.95) / 0.95) * Math.PI);
        targetRightReach = lerp(0.05, 0.96, p);
        targetRightSpread = lerp(-0.08, 0.34, p);
        targetLeftReach = 0.04;
        targetLeftSpread = -0.12;
      } else if (t < 3.15) {
        // 3. Раскрытие только левого крыла (с перепончатым) и плавное складывание
        this.wingSoloSide = -1;
        this.wingSpreadTarget = t < 2.65 ? 0.88 : 0;
        targetLeftSpread = 0.14;
        targetRightSpread = -0.12;
        targetLeftReach = 0.14;
        targetRightReach = 0.06;
      } else if (t < 4.4) {
        // 4. Раскрытие только правого крыла (с перепончатым) и плавное складывание
        this.wingSoloSide = 1;
        this.wingSpreadTarget = t < 3.9 ? 0.88 : 0;
        targetLeftSpread = -0.12;
        targetRightSpread = 0.14;
        targetLeftReach = 0.06;
        targetRightReach = 0.14;
      } else {
        // 5. Короткое стряхивание обоими крылышками
        this.wingSoloSide = 0;
        this.wingSpreadTarget = t < 4.88 ? 0.26 : 0;
        targetLeftSpread = -0.06;
        targetRightSpread = -0.06;
        targetLeftReach = 0.08;
        targetRightReach = 0.08;
      }

      if (!this.tryTriggerThreat(context, cursorX, cursorY) && this.stateTimer <= 0) {
        this.wingSoloSide = 0;
        this.wingSpreadTarget = 0;
        this.chooseNextState(w, h, context);
      }
    } else if (this.state === 'edge_patrol') {
      // 5. Обход кромки экрана: спокойный шаг вдоль верхней или правой границы
      this.walkPhase += dt * 3.6;
      const dist = this.moveToward(this.targetX, this.targetY, 30, dt, w, h, 3.4, false, this.collectWebZones(context));
      targetLeftSpread = 0.04 + Math.sin(this.walkPhase) * 0.08;
      targetRightSpread = 0.04 - Math.sin(this.walkPhase) * 0.08;
      targetLeftReach = 0.16;
      targetRightReach = 0.16;
      const targetBlocked =
        dist < 145 &&
        this.isTooCloseToCrystal(this.targetX, this.targetY, context.stickInsects, 105);
      if (!this.tryTriggerThreat(context, cursorX, cursorY) && (dist <= 16 || targetBlocked || this.stateTimer <= 0)) {
        this.chooseNextState(w, h, context);
      }
    } else {
      // 'corner_watch' — активный осмотр территории с плавными доворотами и разминкой крыльев
      this.armPullSurge = lerp(this.armPullSurge, 0, Math.min(1, dt * 6));
      this.watchShiftTimer -= dt;
      if (this.watchShiftTimer <= 0) {
        this.watchShiftTimer = randomBetween(1.3, 2.5);
        this.watchTargetHeading = normalizeAngle(this.heading + randomBetween(-0.65, 0.65));
      }
      const prevH = this.heading;
      const hDiff = normalizeAngle(this.watchTargetHeading - this.heading);
      this.heading = normalizeAngle(this.heading + hDiff * Math.min(1, dt * 2.2));
      const dH = normalizeAngle(this.heading - prevH);
      this.turnRateActual = dt > 0 ? Math.abs(dH) / dt : 0;
      this.turnSignedRate = dt > 0 ? dH / dt : 0;

      // Поправление крылышек в покое: поочерёдное (левое/правое) или парное приоткрытие и укладка
      if (this.wingStretchActive > 0) {
        this.wingStretchActive -= dt;
        this.wingSpreadTarget = this.wingStretchActive > 0.35 ? (this.wingSoloSide !== 0 ? 0.38 : 0.3) : 0;
        if (this.wingStretchActive <= 0) {
          this.wingSoloSide = 0;
        }
      } else if (this.wingSpreadTarget <= 0.05) {
        this.wingStretchTimer -= dt;
        if (this.wingStretchTimer <= 0) {
          const sideRoll = Math.random();
          this.wingSoloSide = sideRoll < 0.36 ? -1 : (sideRoll < 0.72 ? 1 : 0);
          this.wingStretchActive = this.wingSoloSide !== 0 ? 1.25 : 1.05;
          this.wingStretchTimer = randomBetween(7, 14);
        }
      }

      targetLeftSpread = -0.14 + Math.sin(this.time * 2.1) * 0.11;
      targetRightSpread = -0.14 + Math.cos(this.time * 1.85) * 0.11;
      targetLeftReach = 0.04 + Math.sin(this.time * 1.7 + 0.8) * 0.09;
      targetRightReach = 0.04 + Math.cos(this.time * 1.55) * 0.09;
      plantedFourLegs = true;

      if (this.wingSpreadTarget > 0 && this.wingStretchActive <= 0 && this.stateTimer < 0.8) {
        this.wingSpreadTarget = 0;
      }

      // Любопытство к неподвижному курсору неподалёку
      if (
        this.cursorCuriousCooldown <= 0 &&
        this.cursorStillTimer >= 2.2 &&
        typeof cursorX === 'number' &&
        typeof cursorY === 'number'
      ) {
        const distC = Math.hypot(cursorX - this.x, cursorY - this.y);
        if (distC >= 95 && distC <= 190) {
          this.state = 'curious_cursor';
          this.stateTimer = randomBetween(2.8, 4.4);
          this.cursorCuriousCooldown = randomBetween(22, 38);
        }
      }

      // Если моль пролетает близко во время осмотра — сразу переходим к охоте
      if (this.state === 'corner_watch' && this.huntCooldown <= 0) {
        const nearMoth = this.findHuntableMoth(context.moths, 155, context.acidSpider);
        if (nearMoth) {
          this.targetMoth = nearMoth;
          this.state = Math.hypot(nearMoth.x - this.x, nearMoth.y - this.y) <= 85 ? 'aim_moth' : 'stalk_moth';
          this.stateTimer = this.state === 'aim_moth' ? 0.38 : 4.5;
        }
      }

      if (this.state === 'corner_watch' && this.isTooCloseToCrystal(this.x, this.y, context.stickInsects, 92)) {
        this.pickCornerPatrolTarget(w, h, context);
        this.walkStyle = 'business';
        this.state = 'patrol';
        this.stateTimer = randomBetween(2.2, 3.8);
      } else if (this.state === 'corner_watch' && !this.tryTriggerThreat(context, cursorX, cursorY) && this.stateTimer <= 0) {
        this.chooseNextState(w, h, context);
      }
    }

    const armSpreadRate = this.state === 'strike_moth' ? 22.0 : 8.5;
    const armReachRate = this.state === 'strike_moth' ? 24.0 : 9.5;
    this.leftArmSpread = lerp(this.leftArmSpread, targetLeftSpread, Math.min(1, dt * armSpreadRate));
    this.rightArmSpread = lerp(this.rightArmSpread, targetRightSpread, Math.min(1, dt * armSpreadRate));
    this.leftArmReach = lerp(this.leftArmReach, targetLeftReach, Math.min(1, dt * armReachRate));
    this.rightArmReach = lerp(this.rightArmReach, targetRightReach, Math.min(1, dt * armReachRate));

    // Отслеживаем неподвижность курсора для любопытства и резких движений
    if (typeof cursorX === 'number' && typeof cursorY === 'number') {
      const moved = (this.lastCursorX !== null && this.lastCursorY !== null)
        ? Math.hypot(cursorX - this.lastCursorX, cursorY - this.lastCursorY)
        : 99;
      this.cursorStillTimer = moved < 2.5 ? this.cursorStillTimer + dt : 0;
      this.lastCursorX = cursorX;
      this.lastCursorY = cursorY;
    } else {
      this.cursorStillTimer = 0;
    }

    // Плавное возвращение впитанного цвета лезвий к родному spotHue вне дирижирования
    const clMantis = context.colorLock;
    const mantisLocked = Boolean(clMantis && clMantis.phase !== 'idle' && clMantis.paintedSet && clMantis.paintedSet.has(this));
    if (mantisLocked && (clMantis.phase === 'sweeping' || clMantis.phase === 'locked')) {
      this.absorbedSpotHue = lerpHue(this.absorbedSpotHue ?? this.morph.spotHue, clMantis.hue, Math.min(1, dt * 6.0));
      this.absorbedSpotBlend = lerp(this.absorbedSpotBlend, 0.95, Math.min(1, dt * 5.0));
    } else if (mantisLocked && clMantis.phase === 'releasing') {
      this.absorbedSpotBlend = Math.min(this.absorbedSpotBlend, 0.95 * clamp(clMantis.strength || 0, 0, 1));
    } else if (
      this.state !== 'conduct_gather' &&
      this.state !== 'conduct_dispatch' &&
      this.state !== 'conduct_centipedes_gather' &&
      this.state !== 'conduct_centipedes_dispatch' &&
      this.state !== 'constellation_conduct'
    ) {
      this.absorbedSpotBlend = lerp(this.absorbedSpotBlend, 0, Math.min(1, dt * 0.45));
    }

    const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
    const headingDelta = normalizeAngle(this.heading - oldHeading);
    this.turnRateActual = dt > 0 ? Math.abs(headingDelta) / dt : 0;
    this.turnSignedRate = dt > 0 ? headingDelta / dt : 0;
    this.updateLegs(dt, speedMag, plantedFourLegs);
    this.updateMicroMimicry(dt, cursorX, cursorY, context);
  }

  drawRaptorialArm(ctx, side, spread, reach) {
    const m = this.morph;
    const glow = clamp(this.crystalGlow || 0, 0, 1);
    const activeSpotHue = lerpHue(
      m.spotHue,
      this.absorbedSpotHue ?? m.spotHue,
      clamp(this.absorbedSpotBlend || 0, 0, 1)
    );

    // В покое локти максимально прижаты к корпусу, а при ходьбе/жестах раскрываются
    const openSpread = clamp((spread + 0.18) / 1.18, 0, 1.25);
    const coxaX = side * (3.2 + openSpread * 12.8);
    const coxaY = -4.6 + reach * 8.2;
    const femurAngle = -side * (0.02 + spread * 0.54 - reach * 0.18);
    const femurLen = 22.8 + reach * 6.4;
    const tibiaLen = 15.8 + reach * 4.4;

    ctx.save();
    ctx.translate(side * 3.0, 16.6);

    // 1. Бедро-лезвие (femur) и голень-крюк (tibia) — рисуем сначала, под верхним сегментом лапы
    ctx.save();
    ctx.translate(coxaX, coxaY);
    ctx.rotate(femurAngle);

    if (m.id === 'dusk_bark') {
      // В покое — дымчатый тёмный кристалл; мягкий голубой появляется только при использовании (если нет впитанного цвета)
      const bladeUse = clamp((glow - 0.12) / 0.65, 0, 1);
      const absorb = clamp(this.absorbedSpotBlend || 0, 0, 1);
      const activeMix = Math.max(bladeUse, absorb);
      const bladeSat = lerp(lerp(10, 40, bladeUse), 68, absorb);
      const edgeSat = lerp(lerp(14, 48, bladeUse), 78, absorb);

      const duskKey = `${Math.round(activeSpotHue / 4)}_${Math.round(activeMix * 20)}_${Math.round(bladeSat / 4)}_${Math.round((this.darkConductBlend || 0) * 20)}_${Math.round(femurLen)}`;
      let crystGrad = side < 0 ? this._duskBladeGradL : this._duskBladeGradR;
      const prevDuskKey = side < 0 ? this._duskBladeKeyL : this._duskBladeKeyR;
      if (prevDuskKey !== duskKey || !crystGrad) {
        crystGrad = ctx.createLinearGradient(side * 4.2, 0, -side * 3.6, femurLen);
        crystGrad.addColorStop(0.0, hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 2, 10, 36), 0.96));
        crystGrad.addColorStop(0.4, this.getAccentHsl(activeSpotHue, bladeSat, lerp(28, 48, activeMix), 0.88));
        crystGrad.addColorStop(1.0, this.getAccentHsl(activeSpotHue, clamp(bladeSat + 6, 10, 76), lerp(42, 64, activeMix), 0.94));
        if (side < 0) {
          this._duskBladeGradL = crystGrad;
          this._duskBladeKeyL = duskKey;
        } else {
          this._duskBladeGradR = crystGrad;
          this._duskBladeKeyR = duskKey;
        }
      }

      ctx.fillStyle = crystGrad;
      ctx.strokeStyle = this.getAccentHsl(activeSpotHue, edgeSat, lerp(48, 72, activeMix), 0.62 + activeMix * 0.32);
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      // Внешний край (+side) с крупными кристаллическими зубцами — часть единого контура бедра
      ctx.moveTo(0, 0);
      ctx.lineTo(side * 1.0, femurLen * 0.13);
      ctx.lineTo(side * 3.8, femurLen * 0.25);
      ctx.lineTo(side * 1.45, femurLen * 0.36);
      ctx.lineTo(side * 4.7, femurLen * 0.53);
      ctx.lineTo(side * 1.4, femurLen * 0.66);
      ctx.lineTo(side * 3.7, femurLen * 0.80);
      ctx.lineTo(side * 0.9, femurLen * 0.92);
      ctx.lineTo(-side * 0.75, femurLen * 1.04);
      // Внутренняя режущая кромка (-side) с острыми хищными зазубринами к локтю
      ctx.lineTo(-side * 2.1, femurLen * 0.88);
      ctx.lineTo(-side * 3.6, femurLen * 0.78);
      ctx.lineTo(-side * 1.85, femurLen * 0.76);
      ctx.lineTo(-side * 4.1, femurLen * 0.62);
      ctx.lineTo(-side * 1.9, femurLen * 0.59);
      ctx.lineTo(-side * 3.8, femurLen * 0.44);
      ctx.lineTo(-side * 1.75, femurLen * 0.42);
      ctx.lineTo(-side * 3.1, femurLen * 0.28);
      ctx.lineTo(-side * 1.25, femurLen * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Тонкая световая грань вдоль внутреннего лезвия
      ctx.fillStyle = this.getAccentHsl(activeSpotHue, edgeSat, lerp(58, 78, activeMix), 0.22 + activeMix * 0.36);
      ctx.beginPath();
      ctx.moveTo(-side * 0.15, femurLen * 0.08);
      ctx.lineTo(-side * 1.55, femurLen * 0.46);
      ctx.lineTo(-side * 0.75, femurLen * 1.02);
      ctx.lineTo(-side * 0.1, femurLen * 0.54);
      ctx.closePath();
      ctx.fill();

      // Центральное ребро и рёбра огранки внешних кристаллических зубцов
      ctx.strokeStyle = this.getAccentHsl(activeSpotHue, edgeSat, lerp(62, 82, activeMix), 0.38 + activeMix * 0.4);
      ctx.lineWidth = 0.48;
      ctx.beginPath();
      ctx.moveTo(0, 0.5);
      ctx.lineTo(-side * 0.45, femurLen * 0.55);
      ctx.lineTo(-side * 0.75, femurLen * 1.03);
      ctx.moveTo(side * 0.3, femurLen * 0.25);
      ctx.lineTo(side * 3.7, femurLen * 0.25);
      ctx.moveTo(side * 0.05, femurLen * 0.52);
      ctx.lineTo(side * 4.6, femurLen * 0.53);
      ctx.moveTo(-side * 0.2, femurLen * 0.79);
      ctx.lineTo(side * 3.6, femurLen * 0.80);
      ctx.stroke();
    } else {
      const isOrchid = m.id === 'orchid_petal';
      ctx.fillStyle = side < 0 ? this._bladeGradR : this._bladeGradL;
      ctx.strokeStyle = isOrchid
        ? hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 8, 6, 30), 0.72)
        : hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 12, 4, 26), 0.94);
      ctx.lineWidth = isOrchid ? 0.5 : 0.95;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      // Внутренняя кромка (-side)
      ctx.quadraticCurveTo(-side * 5.6, femurLen * 0.46, -side * 1.2, femurLen);
      // Внешняя кромка (+side): лепестковая волна у orchid_petal или мелкий зигзаг у emerald_leaf
      if (m.id === 'orchid_petal') {
        ctx.quadraticCurveTo(side * 3.2, femurLen * 0.90, side * 1.25, femurLen * 0.72);
        ctx.quadraticCurveTo(side * 5.0, femurLen * 0.54, side * 1.45, femurLen * 0.36);
        ctx.quadraticCurveTo(side * 3.8, femurLen * 0.16, 0, 0);
      } else {
        for (let z = 0; z < EMERALD_FEMUR_ZIGZAG.length; z += 1) {
          const pt = EMERALD_FEMUR_ZIGZAG[z];
          ctx.lineTo(side * pt[1], femurLen * pt[0]);
        }
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Полупрозрачная кристаллическая грань по внутреннему краю лезвия (откликается на crystalGlow)
      const crystAlpha = 0.24 + glow * 0.44;
      ctx.fillStyle = this.getAccentHsl(activeSpotHue, clamp(m.spotSat * (0.45 + glow * 0.55), 24, 88), clamp(m.spotLit + glow * 14, 42, 76), crystAlpha);
      ctx.beginPath();
      ctx.moveTo(-side * 0.6, femurLen * 0.14);
      ctx.quadraticCurveTo(-side * 4.8, femurLen * 0.48, -side * 1.2, femurLen * 0.96);
      ctx.quadraticCurveTo(-side * 1.8, femurLen * 0.52, -side * 0.6, femurLen * 0.14);
      ctx.closePath();
      ctx.fill();

      // Острые зубцы вдоль внутреннего режущего края бедра, заострённые к локтю
      ctx.fillStyle = this.getAccentHsl(activeSpotHue, clamp(m.spotSat * (0.35 + glow * 0.65), 20, 88), clamp(m.spotLit + 8, 38, 76), 0.8 + glow * 0.18);
      ctx.strokeStyle = isOrchid
        ? hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 8, 6, 30), 0.68)
        : hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 12, 4, 24), 0.85);
      ctx.lineWidth = isOrchid ? 0.3 : 0.45;
      for (let s = 1; s <= 5; s += 1) {
        const sy = femurLen * (0.24 + s * 0.13);
        const spLen = s === 3 ? 3.6 : 2.8;
        ctx.beginPath();
        ctx.moveTo(-side * 2.2, sy + 0.9);
        ctx.lineTo(-side * (2.2 + spLen), sy - 1.9);
        ctx.lineTo(-side * 2.1, sy - 0.7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // 3. Голень-крюк (tibia) — в покое плотно прижата к шипастой части бедра, при выносе раскрывается
    ctx.translate(-side * 1.0, femurLen);
    const reachOpen = clamp(reach, 0, 1);
    const tibiaRot = side * lerp(2.86, 1.52, reachOpen);
    ctx.rotate(tibiaRot);

    // Неровный зигзагообразный край по внешней стороне голени (+side)
    const zigAmp = m.id === 'dusk_bark' ? 1.95 : (m.id === 'orchid_petal' ? 1.75 : 0.75);
    ctx.fillStyle = m.id === 'orchid_petal'
      ? hslToString(m.petalHue, clamp(m.petalSat + 6, 24, 62), clamp(m.petalLit + 2, 26, 58), 0.94)
      : (m.id === 'dusk_bark'
        ? hslToString(m.accentHue, m.accentSat, clamp(m.accentLit - 2, 12, 36), 0.95)
        : hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 4, 12, 42), 0.94));
    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 10, 4, 28), 0.92);
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    let zigStartX = 0;
    let zigStartY = 0;
    for (let z = 0; z < TIBIA_OUTER_ZIGZAG.length; z += 1) {
      const pt = TIBIA_OUTER_ZIGZAG[z];
      const u = 1 - pt.t;
      const cx = 2 * u * pt.t * (side * 1.6) + pt.t * pt.t * (-side * 1.2);
      const cy = 2 * u * pt.t * (tibiaLen * 0.52) + pt.t * pt.t * tibiaLen;
      const ox = cx + side * (0.5 + pt.peak * zigAmp);
      if (z === 0) {
        zigStartX = cx;
        zigStartY = cy;
        ctx.moveTo(ox, cy);
      } else {
        ctx.lineTo(ox, cy);
      }
    }
    ctx.quadraticCurveTo(side * 0.9, tibiaLen * 0.52, zigStartX, zigStartY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 10, 4, 28), 0.92);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(side * 1.6, tibiaLen * 0.52, -side * 1.2, tibiaLen);
    ctx.stroke();

    ctx.strokeStyle = this.getAccentHsl(activeSpotHue, clamp(m.spotSat * (0.35 + glow * 0.65), 20, 88), clamp(m.spotLit + 6, 36, 74), 0.62 + glow * 0.34);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0.5);
    ctx.quadraticCurveTo(side * 1.3, tibiaLen * 0.52, -side * 1.2, tibiaLen);
    ctx.stroke();

    // Мелкие разноразмерные зазубринки вдоль внутренней кромки лезвия + обратный зубец-гарпун у кончика
    ctx.fillStyle = this.getAccentHsl(activeSpotHue, clamp(m.spotSat * (0.45 + glow * 0.55), 24, 90), clamp(m.spotLit + 10, 42, 80), 0.88 + glow * 0.12);
    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 12, 4, 24), 0.85);
    ctx.lineWidth = 0.4;
    for (let b = 0; b < BARB_SPECS.length; b += 1) {
      const sp = BARB_SPECS[b];
      const u = 1 - sp.t;
      // Точка на квадратичной кривой голени
      const bx = 2 * u * sp.t * (side * 1.4) + sp.t * sp.t * (-side * 1.2);
      const by = 2 * u * sp.t * (tibiaLen * 0.52) + sp.t * sp.t * tibiaLen;
      ctx.beginPath();
      ctx.moveTo(bx, by + 0.55);
      ctx.lineTo(bx - side * sp.len, by - sp.back);
      ctx.lineTo(bx, by - 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Тонкая лапка-коготок, вытянутая наружу
    ctx.fillStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 4, 6, 34), 0.94);
    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 12, 4, 24), 0.9);
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(-side * 0.4, 0.8);
    ctx.lineTo(-side * 3.0, -1.8);
    ctx.lineTo(side * 0.5, -0.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    // 3. Тазик (coxa) и сустав «локтя» — поверх основания шипастого бедра (логика вида сверху)
    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 10, 4, 28), 0.94);
    ctx.lineWidth = 3.1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(coxaX, coxaY);
    ctx.stroke();

    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 4, 14, 48));
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(coxaX, coxaY);
    ctx.stroke();

    // Сустав «локтя»
    ctx.fillStyle = hslToString(m.accentHue, m.accentSat, clamp(m.accentLit + 4, 16, 52));
    ctx.beginPath();
    ctx.arc(coxaX, coxaY, 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  draw(ctx, _options = {}) {
    if (this.exitComplete) return;
    this.ensureStaticGradients(ctx);

    const m = this.morph;
    const swayOffset = Math.sin(this.swayPhase) * this.swayAmount;
    const bodyX = this.x - Math.sin(this.heading) * swayOffset;
    const bodyY = this.y + Math.cos(this.heading) * swayOffset;
    const tOpen = clamp(this.tegminaOpenBlend, 0, 1);
    const hOpen = clamp(this.hindWingOpenBlend, 0, 1);
    const activeSpotHue = lerpHue(
      m.spotHue,
      this.absorbedSpotHue ?? m.spotHue,
      clamp(this.absorbedSpotBlend || 0, 0, 1)
    );
    const hopScale = 1 + clamp(this.flightHeight || 0, 0, 1) * 0.14;

    const ambushAlpha = m.id === 'dusk_bark' ? 0.48 : 0.72;
    const manifestAlpha = clamp(this.manifestBlend ?? 1.0, 0.12, 1.0);

    ctx.save();
    ctx.globalAlpha = lerp(1.0, ambushAlpha, clamp(this.ambushBlend || 0, 0, 1)) * manifestAlpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 0. Тёмная аура под корпусом; при дирижировании обычной молью — ещё и чёрный круг/воронка перед лапами
    const darkAmt = clamp(this.darkConductBlend || 0, 0, 1);
    if (darkAmt > 0.02) {
      const isRegularMothConduct =
        this.state === 'conduct_moths_gather' ||
        this.state === 'conduct_moths_dispatch';
      const auraSpr = getDarkAuraSprite();
      const pulse = 0.88 + 0.12 * Math.sin(this.conductWavePhase * 1.6);
      const vortex = isRegularMothConduct ? this.getMothConductOrbitCenter() : null;

      if (auraSpr) {
        const prevA = ctx.globalAlpha;
        const bodyAuraR = (isRegularMothConduct ? 54 : 48) * this.scale * (0.85 + 0.15 * darkAmt) * pulse;
        ctx.globalAlpha = prevA * clamp(darkAmt * (isRegularMothConduct ? 0.82 : 0.48), 0, 0.85);
        ctx.drawImage(auraSpr, bodyX - bodyAuraR, bodyY - bodyAuraR, bodyAuraR * 2, bodyAuraR * 2);

        if (vortex) {
          const vortexR = (46 + 10 * pulse) * darkAmt;
          ctx.globalAlpha = prevA * clamp(darkAmt * 0.72, 0, 0.76);
          ctx.drawImage(auraSpr, vortex.x - vortexR, vortex.y - vortexR, vortexR * 2, vortexR * 2);
        }
        ctx.globalAlpha = prevA;
      }

      if (vortex) {
        const ringR = 34 + 6 * pulse;
        const rot = this.conductWavePhase * 0.7;
        ctx.strokeStyle = `rgba(10, 10, 16, ${(0.44 * darkAmt).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let k = 0; k < 3; k += 1) {
          const a0 = rot + (TWO_PI * k) / 3;
          ctx.moveTo(vortex.x + Math.cos(a0) * ringR, vortex.y + Math.sin(a0) * ringR);
          ctx.arc(vortex.x, vortex.y, ringR, a0, a0 + 1.15);
        }
        ctx.stroke();

        ctx.strokeStyle = `rgba(8, 8, 14, ${(0.52 * darkAmt).toFixed(3)})`;
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        for (let side = -1; side <= 1; side += 2) {
          const sp = side < 0 ? this.leftArmSpread : this.rightArmSpread;
          const rc = side < 0 ? this.leftArmReach : this.rightArmReach;
          const tip = this.localToWorld(side * (14 + sp * 13), 36 + rc * 11, bodyX, bodyY, this.heading, _mantisPtA);
          const ctrl = this.localToWorld(side * (22 + sp * 10), 48 + Math.sin(this.conductWavePhase * 2 + side) * 6, bodyX, bodyY, this.heading, _mantisPtB);
          ctx.moveTo(tip.x, tip.y);
          ctx.quadraticCurveTo(ctrl.x, ctrl.y, vortex.x, vortex.y);
        }
        ctx.stroke();
      }
    }

    // 1. 4 несущие ходильные лапы: утолщённое бедро, сужающаяся голень, тарзус, суставы, шипы и коготки
    const sc = this.scale;
    const darkOutline = hslToString(m.bodyHue, clamp(m.bodySat - 4, 8, 45), clamp(m.bodyLit - 9, 4, 24), 0.78);
    const reliefColor = hslToString(m.accentHue, m.accentSat, clamp(m.accentLit + 12, 22, 62), 0.56);

    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];
      const hip = this.localToWorld(cfg.hipX, cfg.hipY, bodyX, bodyY, this.heading, _mantisPtA);
      const fx = leg.footX;
      const fy = leg.footY - leg.liftHeight;

      // Щиколотка (фиксированная длина тарзуса, чтобы лапка не растягивалась при шаге)
      const liftFlex = leg.stepping ? Math.sin(leg.stepProgress * Math.PI) : 0;
      const footDx = fx - hip.x;
      const footDy = fy - hip.y;
      const footDist = Math.hypot(footDx, footDy) || 1;
      const tarsusLen = Math.min(footDist * 0.22, (cfg.seg2 * 0.16 + liftFlex * 1.4) * sc);
      const invFootDist = 1 / footDist;
      const ankleX = fx - footDx * invFootDist * tarsusLen;
      const ankleY = fy - footDy * invFootDist * tarsusLen - liftFlex * 2.2 * sc;

      const bendSign = cfg.side === 1 ? -1 : 1;
      const joint = solveJoint(
        hip.x,
        hip.y,
        ankleX,
        ankleY,
        cfg.seg1 * sc,
        cfg.seg2 * 0.88 * sc,
        bendSign
      );

      const legGrad = this._legFill;

      // Бедро: выраженное утолщение в средней части и сужение к колену
      const femDx = joint.jointX - hip.x;
      const femDy = joint.jointY - hip.y;
      const femLen = Math.hypot(femDx, femDy) || 1;
      const femNx = -femDy / femLen;
      const femNy = femDx / femLen;
      const femMidX = lerp(hip.x, joint.jointX, 0.42);
      const femMidY = lerp(hip.y, joint.jointY, 0.42);
      const isRear = cfg.forwardPull < 0;
      const femBulge = (isRear ? 2.15 : 1.8) * sc;

      ctx.fillStyle = darkOutline;
      ctx.beginPath();
      ctx.moveTo(hip.x + femNx * 1.15 * sc, hip.y + femNy * 1.15 * sc);
      ctx.quadraticCurveTo(femMidX + femNx * (femBulge + 0.4 * sc), femMidY + femNy * (femBulge + 0.4 * sc), joint.jointX + femNx * 0.9 * sc, joint.jointY + femNy * 0.9 * sc);
      ctx.lineTo(joint.jointX - femNx * 0.9 * sc, joint.jointY - femNy * 0.9 * sc);
      ctx.quadraticCurveTo(femMidX - femNx * (femBulge + 0.4 * sc), femMidY - femNy * (femBulge + 0.4 * sc), hip.x - femNx * 1.15 * sc, hip.y - femNy * 1.15 * sc);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = legGrad;
      ctx.beginPath();
      ctx.moveTo(hip.x + femNx * 0.85 * sc, hip.y + femNy * 0.85 * sc);
      ctx.quadraticCurveTo(femMidX + femNx * femBulge, femMidY + femNy * femBulge, joint.jointX + femNx * 0.65 * sc, joint.jointY + femNy * 0.65 * sc);
      ctx.lineTo(joint.jointX - femNx * 0.65 * sc, joint.jointY - femNy * 0.65 * sc);
      ctx.quadraticCurveTo(femMidX - femNx * femBulge, femMidY - femNy * femBulge, hip.x - femNx * 0.85 * sc, hip.y - femNy * 0.85 * sc);
      ctx.closePath();
      ctx.fill();

      // Голень: плавное сужение от колена к щиколотке
      const tibDx = ankleX - joint.jointX;
      const tibDy = ankleY - joint.jointY;
      const tibLen = Math.hypot(tibDx, tibDy) || 1;
      const tibNx = -tibDy / tibLen;
      const tibNy = tibDx / tibLen;

      ctx.fillStyle = darkOutline;
      ctx.beginPath();
      ctx.moveTo(joint.jointX + tibNx * 0.95 * sc, joint.jointY + tibNy * 0.95 * sc);
      ctx.lineTo(ankleX + tibNx * 0.55 * sc, ankleY + tibNy * 0.55 * sc);
      ctx.lineTo(ankleX - tibNx * 0.55 * sc, ankleY - tibNy * 0.55 * sc);
      ctx.lineTo(joint.jointX - tibNx * 0.95 * sc, joint.jointY - tibNy * 0.95 * sc);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = legGrad;
      ctx.beginPath();
      ctx.moveTo(joint.jointX + tibNx * 0.7 * sc, joint.jointY + tibNy * 0.7 * sc);
      ctx.lineTo(ankleX + tibNx * 0.36 * sc, ankleY + tibNy * 0.36 * sc);
      ctx.lineTo(ankleX - tibNx * 0.36 * sc, ankleY - tibNy * 0.36 * sc);
      ctx.lineTo(joint.jointX - tibNx * 0.7 * sc, joint.jointY - tibNy * 0.7 * sc);
      ctx.closePath();
      ctx.fill();

      // Тарзус (тонкая гибкая лапка от щиколотки до опоры)
      ctx.strokeStyle = darkOutline;
      ctx.lineWidth = 1.15 * sc;
      ctx.beginPath();
      ctx.moveTo(ankleX, ankleY);
      ctx.lineTo(fx, fy);
      ctx.stroke();

      ctx.strokeStyle = legGrad;
      ctx.lineWidth = 0.72 * sc;
      ctx.beginPath();
      ctx.moveTo(ankleX, ankleY);
      ctx.lineTo(fx, fy);
      ctx.stroke();

      // Хитиновый рельеф по центру бедра и голени
      ctx.strokeStyle = reliefColor;
      ctx.lineWidth = 0.52 * sc;
      ctx.beginPath();
      ctx.moveTo(hip.x, hip.y);
      ctx.lineTo(joint.jointX, joint.jointY);
      ctx.lineTo(ankleX, ankleY);
      ctx.stroke();

      // Детали на лапах под морфу: лепестковые манжеты (orchid), тройные шипы (emerald) или одиночный шип (dusk)
      const thornDir = cfg.side;
      if (m.id === 'orchid_petal') {
        // Округлый лепестковый вырост-манжета на бедре (как у орхидейного богомола)
        const lobeStartX = lerp(hip.x, joint.jointX, 0.22);
        const lobeStartY = lerp(hip.y, joint.jointY, 0.22);
        const lobeMidX = lerp(hip.x, joint.jointX, 0.52);
        const lobeMidY = lerp(hip.y, joint.jointY, 0.52);
        const lobeEndX = lerp(hip.x, joint.jointX, 0.84);
        const lobeEndY = lerp(hip.y, joint.jointY, 0.84);
        const lobeW = (isRear ? 4.6 : 3.8) * sc;

        ctx.fillStyle = hslToString(m.petalHue, clamp(m.petalSat + 8, 26, 62), clamp(m.petalLit + 6, 30, 66), 0.84);
        ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 6, 8, 32), 0.65);
        ctx.lineWidth = 0.65 * sc;
        ctx.beginPath();
        ctx.moveTo(lobeStartX, lobeStartY);
        ctx.quadraticCurveTo(
          lobeMidX + femNx * thornDir * lobeW,
          lobeMidY + femNy * thornDir * lobeW,
          lobeEndX,
          lobeEndY
        );
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (m.id === 'emerald_leaf') {
        // Три острых древесных шипа на бедре + шип на голени
        ctx.fillStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 4, 14, 46), 0.92);
        for (const [frac, hMul, dirSign] of EMERALD_LEG_THORNS) {
          const tx = lerp(hip.x, joint.jointX, frac);
          const ty = lerp(hip.y, joint.jointY, frac);
          const d = thornDir * dirSign;
          ctx.beginPath();
          ctx.moveTo(tx - (femDx / femLen) * 1.15 * sc, ty - (femDy / femLen) * 1.15 * sc);
          ctx.lineTo(tx + femNx * d * hMul * sc + (femDx / femLen) * 1.0 * sc, ty + femNy * d * hMul * sc + (femDy / femLen) * 1.0 * sc);
          ctx.lineTo(tx + (femDx / femLen) * 1.15 * sc, ty + (femDy / femLen) * 1.15 * sc);
          ctx.closePath();
          ctx.fill();
        }
        const tibTx = lerp(joint.jointX, ankleX, 0.46);
        const tibTy = lerp(joint.jointY, ankleY, 0.46);
        ctx.beginPath();
        ctx.moveTo(tibTx - (tibDx / tibLen) * 0.9 * sc, tibTy - (tibDy / tibLen) * 0.9 * sc);
        ctx.lineTo(tibTx + tibNx * thornDir * 2.0 * sc + (tibDx / tibLen) * 0.8 * sc, tibTy + tibNy * thornDir * 2.0 * sc + (tibDy / tibLen) * 0.8 * sc);
        ctx.lineTo(tibTx + (tibDx / tibLen) * 0.9 * sc, tibTy + (tibDy / tibLen) * 0.9 * sc);
        ctx.closePath();
        ctx.fill();
      } else {
        const thornX = lerp(hip.x, joint.jointX, 0.54);
        const thornY = lerp(hip.y, joint.jointY, 0.54);
        ctx.fillStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 4, 14, 46), 0.9);
        ctx.beginPath();
        ctx.moveTo(thornX - (femDx / femLen) * 1.1 * sc, thornY - (femDy / femLen) * 1.1 * sc);
        ctx.lineTo(thornX + femNx * thornDir * 2.4 * sc + (femDx / femLen) * 0.9 * sc, thornY + femNy * thornDir * 2.4 * sc + (femDy / femLen) * 0.9 * sc);
        ctx.lineTo(thornX + (femDx / femLen) * 1.1 * sc, thornY + (femDy / femLen) * 1.1 * sc);
        ctx.closePath();
        ctx.fill();
      }

      // Суставные узлы (колено и щиколотка)
      ctx.fillStyle = darkOutline;
      ctx.beginPath();
      ctx.arc(joint.jointX, joint.jointY, 1.35 * sc, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = hslToString(m.accentHue, m.accentSat, clamp(m.accentLit + 6, 18, 56));
      ctx.beginPath();
      ctx.arc(joint.jointX, joint.jointY, 0.95 * sc, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = hslToString(m.petalHue, m.petalSat, clamp(m.petalLit - 4, 16, 52));
      ctx.beginPath();
      ctx.arc(ankleX, ankleY, 0.72 * sc, 0, Math.PI * 2);
      ctx.fill();

      // Пара острых коготков на кончике лапки
      const footAng = Math.atan2(fy - ankleY, fx - ankleX);
      const clawLen = 2.2 * sc;
      ctx.strokeStyle = darkOutline;
      ctx.lineWidth = 0.75 * sc;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.cos(footAng - 0.5) * clawLen, fy + Math.sin(footAng - 0.5) * clawLen);
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.cos(footAng + 0.5) * clawLen, fy + Math.sin(footAng + 0.5) * clawLen);
      ctx.stroke();
    }

    // 2. Корпус, крылья и голова в локальных координатах (+Y вперёд, -Y назад)
    ctx.translate(bodyX + Math.cos(this.heading) * this.stepSurge * this.scale, bodyY + Math.sin(this.heading) * this.stepSurge * this.scale);
    ctx.rotate(this.heading - Math.PI * 0.5 + this.bodyRoll);
    ctx.scale(this.scale * hopScale, this.scale * hopScale);

    // 2.1. Подвижный стык брюшка и крыльев со спинкой (шарнир в y = -3)
    ctx.save();
    ctx.translate(0, -3.0);
    ctx.rotate(this.bodyBend);
    ctx.translate(0, 3.0);

    // Более длинное и полное брюшко с кэшированным градиентом текущей морфы
    ctx.fillStyle = this._abdGrad;
    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 12, 4, 28), 0.9);
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-3.0, -2.5);
    ctx.bezierCurveTo(-8.2, -13.0, -8.6, -31.5, -4.0, -43.5);
    ctx.quadraticCurveTo(-1.6, -49.5, 0, -52.5);
    ctx.quadraticCurveTo(1.6, -49.5, 4.0, -43.5);
    ctx.bezierCurveTo(8.6, -31.5, 8.2, -13.0, 3.0, -2.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Поперечные сегменты брюшка в тон морфы (2 общих вызова вместо 14)
    const segVis = lerp(0.55, 1.0, tOpen);
    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 10, 4, 24), 0.62 * segVis);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let s = 0; s < ABD_SEG_YS.length; s += 1) {
      const sy = ABD_SEG_YS[s];
      const sw = ABD_SEG_WS[s];
      ctx.moveTo(-sw, sy);
      ctx.quadraticCurveTo(0, sy - 1.3, sw, sy);
    }
    ctx.stroke();

    ctx.strokeStyle = hslToString(m.petalHue, m.petalSat, clamp(m.petalLit + 6, 22, 62), 0.34 * segVis);
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    for (let s = 0; s < ABD_SEG_YS.length; s += 1) {
      const sy = ABD_SEG_YS[s];
      const sw = ABD_SEG_WS[s];
      ctx.moveTo(-sw * 0.82, sy + 0.75);
      ctx.quadraticCurveTo(0, sy - 0.35, sw * 0.82, sy + 0.75);
    }
    ctx.stroke();

    // Два острых церка на заострённом кончике брюшка
    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 8, 6, 32), 0.92);
    ctx.lineWidth = 0.85;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 0.9, -51.2);
      ctx.lineTo(side * 3.0, -56.0);
      ctx.stroke();
    }

    // 2.1.5. Гранёный кристалл-гребень на брюшке у dusk_bark (прячется под надкрыльями, открывается при их раскрытии)
    if (m.id === 'dusk_bark' && tOpen > 0.04) {
      const glow = clamp(this.crystalGlow || 0, 0, 1);
      const breathe = 0.75 + 0.25 * Math.sin(this.time * 2.2);
      const openVis = Math.max(clamp(tOpen * 1.15, 0, 1), darkAmt * clamp(tOpen * 2.6, 0, 1));
      const vis = openVis * clamp(0.7 + glow * 0.3, 0.7, 1.0) * breathe;

      // Два боковых малых осколка кристалла
      for (const side of [-1, 1]) {
        ctx.fillStyle = this.getAccentHsl(activeSpotHue, clamp(m.spotSat * 0.85, 42, 88), clamp(m.spotLit - 4 + glow * 14, 34, 72), 0.9 * vis, 26, 276, 68);
        ctx.strokeStyle = this.getAccentHsl(activeSpotHue, 90, 78, 0.74 * vis, 46, 278, 76);
        ctx.lineWidth = 0.55;
        ctx.beginPath();
        ctx.moveTo(side * 1.2, -26.5);
        ctx.lineTo(side * 4.4, -33.0);
        ctx.lineTo(side * 2.6, -40.5);
        ctx.lineTo(side * 0.9, -35.0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Центральная вытянутая кристаллическая призма (с кэшированием градиента)
      const crestKey = `${Math.round(activeSpotHue / 4)}_${Math.round(glow * 16)}_${Math.round(vis * 16)}_${Math.round(darkAmt * 20)}`;
      if (this._duskCrestKey !== crestKey || !this._duskCrestGrad) {
        const crestGrad = ctx.createLinearGradient(0, -20, 0, -47);
        crestGrad.addColorStop(0.0, this.getAccentHsl(m.bodyHue, m.bodySat, clamp(m.bodyLit + 4, 14, 38), 0.95 * vis, 18, 274, 54));
        crestGrad.addColorStop(0.42, this.getAccentHsl(activeSpotHue, clamp(m.spotSat, 48, 92), clamp(m.spotLit + glow * 12, 40, 74), 0.95 * vis, 28, 276, 72));
        crestGrad.addColorStop(1.0, this.getAccentHsl(activeSpotHue, 94, clamp(m.spotLit + 20 + glow * 10, 58, 88), 0.98 * vis, 40, 278, 78));
        this._duskCrestGrad = crestGrad;
        this._duskCrestKey = crestKey;
      }

      ctx.fillStyle = this._duskCrestGrad;
      ctx.strokeStyle = this.getAccentHsl(activeSpotHue, 92, 82, 0.84 * vis, 52, 280, 78);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(0, -20.5);
      ctx.lineTo(2.7, -29.0);
      ctx.lineTo(2.1, -39.5);
      ctx.lineTo(0, -46.5);
      ctx.lineTo(-2.1, -39.5);
      ctx.lineTo(-2.7, -29.0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Светлая грань и центральное ребро огранки
      ctx.fillStyle = this.getAccentHsl(activeSpotHue, 96, 86, 0.45 * vis, 50, 280, 82);
      ctx.beginPath();
      ctx.moveTo(0, -21.5);
      ctx.lineTo(2.3, -29.2);
      ctx.lineTo(0, -45.5);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = this.getAccentHsl(activeSpotHue, 98, 90, 0.68 * vis, 58, 282, 84);
      ctx.lineWidth = 0.45;
      ctx.beginPath();
      ctx.moveTo(0, -20.5);
      ctx.lineTo(0, -46.5);
      ctx.moveTo(-2.7, -29.0);
      ctx.lineTo(0, -33.5);
      ctx.lineTo(2.7, -29.0);
      ctx.stroke();
    }

    // 2.2. Нижние длинные перепончатые веерные крылья (у orchid_petal — цветочный двухлепестковый веер)
    if (hOpen > 0.03) {
      const isHopping = this.state === 'wing_hop' || (this.flightHeight || 0) > 0.05;
      const isWingShake = this.state === 'warmup_stretch' && this.warmupPhase >= 4.4;
      const fanLen = 49 * lerp(0.35, 1.0, hOpen);
      const fanW = 27 * lerp(0.28, 1.0, hOpen);
      const hindKey = `${m.id}_${Math.round(activeSpotHue / 4)}_${Math.round(hOpen * 16)}`;

      if (m.id === 'orchid_petal') {
        if (this._orchidWingKey !== hindKey || !this._orchidWingGrads) {
          const grads = this._orchidWingGrads || [null, null, null, null];
          for (let sIdx = 0; sIdx < 2; sIdx += 1) {
            const s = sIdx === 0 ? -1 : 1;
            for (let lIdx = 0; lIdx < ORCHID_PETAL_LAYERS.length; lIdx += 1) {
              const pl = ORCHID_PETAL_LAYERS[lIdx];
              const pLen = fanLen * pl.lenMul;
              const pW = fanW * pl.wMul;
              const pGrad = ctx.createLinearGradient(0, 0, s * pW * 0.25, -pLen);
              pGrad.addColorStop(0.0, hslToString(m.petalHue, clamp(m.petalSat + 8, 28, 68), clamp(m.petalLit + 4, 34, 68), pl.alpha * hOpen));
              pGrad.addColorStop(0.55, hslToString(m.wingHue, clamp(m.wingSat + 12, 26, 70), clamp(m.wingLit + 12, 46, 78), (pl.alpha + 0.08) * hOpen));
              pGrad.addColorStop(1.0, hslToString(activeSpotHue, clamp(m.spotSat, 40, 88), clamp(m.spotLit + 14, 52, 84), 0.34 * hOpen));
              grads[sIdx * 2 + lIdx] = pGrad;
            }
          }
          this._orchidWingGrads = grads;
          this._orchidWingKey = hindKey;
        }
      } else if (this._hindWingKey !== hindKey || !this._hindWingGradL || !this._hindWingGradR) {
        for (let sIdx = 0; sIdx < 2; sIdx += 1) {
          const s = sIdx === 0 ? -1 : 1;
          const hindGrad = ctx.createLinearGradient(0, 0, s * fanW * 0.35, -fanLen);
          hindGrad.addColorStop(0.0, hslToString(m.wingHue, m.wingSat, clamp(m.wingLit - 12, 16, 48), 0.44 * hOpen));
          hindGrad.addColorStop(0.55, hslToString(m.wingHue, m.wingSat + 6, clamp(m.wingLit + 4, 24, 62), 0.32 * hOpen));
          hindGrad.addColorStop(1.0, hslToString(activeSpotHue, m.spotSat, m.spotLit, 0.24 * hOpen));
          if (s < 0) this._hindWingGradL = hindGrad;
          else this._hindWingGradR = hindGrad;
        }
        this._hindWingKey = hindKey;
      }

      for (let sIdx = 0; sIdx < 2; sIdx += 1) {
        const side = sIdx === 0 ? -1 : 1;
        if (this.wingSoloSide !== 0 && this.wingSoloSide !== side) continue;
        const flutter = isHopping
          ? Math.sin(this.time * 78 + side * 0.8) * 0.14 * hOpen
          : (isWingShake ? Math.sin(this.time * 68 + side) * 0.12 * hOpen : Math.sin(this.time * 18) * 0.03 * hOpen);
        const buzzScale = isHopping ? (1 + Math.sin(this.time * 96 + side) * 0.05) : 1;

        ctx.save();
        ctx.translate(side * 2.5, -4.2);
        ctx.rotate(side * (0.22 + hOpen * 0.98 + flutter));
        if (isHopping) ctx.scale(buzzScale, 1);

        if (m.id === 'orchid_petal') {
          // Два перекрывающихся полупрозрачных цветочных лепестка
          for (let lIdx = 0; lIdx < ORCHID_PETAL_LAYERS.length; lIdx += 1) {
            const pl = ORCHID_PETAL_LAYERS[lIdx];
            const pLen = fanLen * pl.lenMul;
            const pW = fanW * pl.wMul;
            ctx.save();
            ctx.rotate(side * pl.rotMul);

            ctx.fillStyle = this._orchidWingGrads[sIdx * 2 + lIdx];
            ctx.strokeStyle = hslToString(m.petalHue, m.petalSat, clamp(m.petalLit + 18, 44, 82), 0.52 * hOpen);
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.bezierCurveTo(side * pW * 0.62, -pLen * 0.26, side * pW * 0.68, -pLen * 0.72, side * pW * 0.24, -pLen * 0.94);
            ctx.quadraticCurveTo(0, -pLen * 1.06, -side * pW * 0.24, -pLen * 0.90);
            ctx.bezierCurveTo(-side * pW * 0.56, -pLen * 0.66, -side * pW * 0.50, -pLen * 0.24, 0, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Тонкие изогнутые прожилки лепестка
            ctx.strokeStyle = hslToString(m.petalHue, clamp(m.petalSat + 10, 30, 72), clamp(m.petalLit + 22, 50, 86), 0.34 * hOpen);
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            for (let v = 0; v < ORCHID_PETAL_VEIN_OFFSETS.length; v += 1) {
              const offset = ORCHID_PETAL_VEIN_OFFSETS[v];
              ctx.moveTo(0, 0);
              ctx.quadraticCurveTo(side * pW * offset * 1.4, -pLen * 0.48, side * pW * offset * 0.8, -pLen * 0.88);
            }
            ctx.stroke();
            ctx.restore();
          }

          // Мягкий глазковый блик в сердцевине цветочного веера
          const spotX = side * fanW * 0.06;
          const spotY = -fanLen * 0.58;
          ctx.fillStyle = this.getAccentHsl(activeSpotHue, m.spotSat, clamp(m.spotLit + 10, 48, 80), 0.44 * hOpen);
          ctx.beginPath();
          ctx.ellipse(spotX, spotY, fanW * 0.14, fanLen * 0.09, side * 0.18, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = side < 0 ? this._hindWingGradL : this._hindWingGradR;
          ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 4, 10, 38), 0.56 * hOpen);
          ctx.lineWidth = 0.72;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(side * fanW * 0.52, -fanLen * 0.28, side * fanW * 0.48, -fanLen * 0.76, side * fanW * 0.14, -fanLen);
          ctx.bezierCurveTo(-side * fanW * 0.36, -fanLen * 0.96, -side * fanW * 0.62, -fanLen * 0.62, -side * fanW * 0.48, -fanLen * 0.22);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Кристаллический глазковый акцент внутри веера
          const spotX = side * fanW * 0.04;
          const spotY = -fanLen * 0.62;
          ctx.fillStyle = this.getAccentHsl(activeSpotHue, m.spotSat, m.spotLit, 0.42 * hOpen);
          ctx.beginPath();
          ctx.ellipse(spotX, spotY, fanW * 0.16, fanLen * 0.11, side * 0.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = this.getAccentHsl(activeSpotHue, clamp(m.spotSat + 12, 40, 96), clamp(m.spotLit + 18, 52, 84), 0.5 * hOpen);
          ctx.beginPath();
          ctx.ellipse(spotX, spotY, fanW * 0.07, fanLen * 0.05, side * 0.2, 0, Math.PI * 2);
          ctx.fill();

          // Радиальные жилки веера (1 общий path вместо 6 stroke)
          ctx.strokeStyle = hslToString(m.petalHue, m.petalSat, clamp(m.petalLit + 14, 30, 74), 0.38 * hOpen);
          ctx.lineWidth = 0.55;
          ctx.beginPath();
          for (let r = 0; r < 6; r += 1) {
            const frac = r / 5;
            const rx = lerp(side * fanW * 0.14, -side * fanW * 0.44, frac);
            const ry = lerp(-fanLen * 0.96, -fanLen * 0.34, frac);
            ctx.moveTo(0, 0);
            ctx.lineTo(rx, ry);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 2.3. Верхние надкрылья (tegmina): цветочные лепестки (orchid), листовой край (emerald) или кора (dusk)
    const isTegminaShake = this.state === 'warmup_stretch' && this.warmupPhase >= 4.4;
    for (const side of [-1, 1]) {
      const tSide = (this.wingSoloSide === 0 || this.wingSoloSide === side) ? tOpen : 0;
      const shakeRot = isTegminaShake ? Math.sin(this.time * 64 + side) * 0.09 : 0;
      ctx.save();
      ctx.translate(side * (1.3 + tSide * 1.1), -3.2);
      ctx.rotate(side * (tSide * 1.28) + shakeRot);

      if (m.id === 'orchid_petal') {
        // Широкие фигурные цветочные надкрылья с мягкой волной по краю
        
        ctx.fillStyle = side < 0 ? this._tegminaGradL : this._tegminaGradR;
        ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 8, 8, 34), 0.82);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(side * 9.2, -7.5, side * 10.2, -19.0, side * 7.8, -28.0);
        ctx.quadraticCurveTo(side * 9.4, -36.5, side * 4.4, -43.2);
        ctx.quadraticCurveTo(side * 1.0, -46.8, -side * 1.2, -41.8);
        ctx.bezierCurveTo(-side * 3.2, -29.5, -side * 2.2, -9.0, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Нежные веерные прожилки цветочного лепестка
        ctx.strokeStyle = hslToString(m.petalHue, clamp(m.petalSat + 8, 28, 72), clamp(m.petalLit + 18, 44, 82), 0.44);
        ctx.lineWidth = 0.55;
        ctx.beginPath();
        ctx.moveTo(side * 0.8, -2.5);
        ctx.quadraticCurveTo(side * 4.2, -21.0, side * 1.6, -42.0);
        ctx.moveTo(side * 1.8, -6.0);
        ctx.quadraticCurveTo(side * 6.8, -19.5, side * 6.0, -34.5);
        ctx.moveTo(side * 2.4, -14.0);
        ctx.quadraticCurveTo(side * 7.6, -24.0, side * 7.4, -29.5);
        ctx.stroke();
      } else if (m.id === 'emerald_leaf') {
        // Листовое надкрылье со слегка зазубренным краем и жилками листа
        
        ctx.fillStyle = side < 0 ? this._tegminaGradL : this._tegminaGradR;
        ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 12, 4, 28), 0.9);
        ctx.lineWidth = 0.82;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(side * 6.4, -9.5);
        ctx.lineTo(side * 5.2, -13.0);
        ctx.lineTo(side * 7.8, -21.5);
        ctx.lineTo(side * 6.0, -25.5);
        ctx.lineTo(side * 6.8, -34.0);
        ctx.lineTo(side * 3.8, -41.2);
        ctx.quadraticCurveTo(side * 1.2, -45.2, -side * 0.9, -41.6);
        ctx.bezierCurveTo(-side * 2.8, -30.0, -side * 2.0, -9.0, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Центральная и боковые жилки листа
        ctx.strokeStyle = hslToString(m.petalHue, m.petalSat, clamp(m.petalLit + 10, 26, 68), 0.48);
        ctx.lineWidth = 0.62;
        ctx.beginPath();
        ctx.moveTo(side * 0.8, -2.2);
        ctx.quadraticCurveTo(side * 3.0, -20.5, side * 1.2, -40.2);
        for (const vy of EMERALD_LEAF_VEINS) {
          ctx.moveTo(side * 2.2, vy);
          ctx.lineTo(side * 5.4, vy - 3.2);
        }
        ctx.stroke();
      } else {

        ctx.fillStyle = side < 0 ? this._tegminaGradL : this._tegminaGradR;
        ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 12, 4, 28), 0.88);
        ctx.lineWidth = 0.82;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(side * 7.4, -8.0, side * 7.8, -29.5, side * 3.8, -40.8);
        ctx.quadraticCurveTo(side * 1.2, -44.8, -side * 0.9, -41.4);
        ctx.bezierCurveTo(-side * 2.8, -30.0, -side * 2.0, -9.0, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Продольные бороздки коры на плотном надкрылье
        ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 10, 4, 26), 0.46);
        ctx.lineWidth = 0.62;
        ctx.beginPath();
        ctx.moveTo(side * 1.8, -3.0);
        ctx.quadraticCurveTo(side * 4.2, -20.5, side * 2.0, -38.8);
        ctx.moveTo(side * 3.8, -6.5);
        ctx.quadraticCurveTo(side * 5.6, -21.5, side * 3.2, -36.5);
        ctx.stroke();

        // Светлая рельефная жилка вдоль надкрылья
        ctx.strokeStyle = hslToString(m.petalHue, m.petalSat, clamp(m.petalLit + 10, 26, 68), 0.45);
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(side * 0.7, -2.2);
        ctx.quadraticCurveTo(side * 3.0, -20.5, side * 1.0, -39.6);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();

    // 2.3.9. Передние хватательные лапы-косы (под плоскостью и хребтом переднеспинки)
    this.drawRaptorialArm(ctx, -1, this.leftArmSpread, this.leftArmReach);
    this.drawRaptorialArm(ctx, 1, this.rightArmSpread, this.rightArmReach);

    // 2.4. Удлинённая переднеспинка («шея») с сужением посередине и фактурой коры как у Палочника

    ctx.fillStyle = this._proGrad;
    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 12, 4, 28), 0.9);
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-2.6, -3.4);
    // Плавное сужение к середине («талия») и расширение к плечам
    ctx.bezierCurveTo(-2.4, 2.0, -1.35, 6.2, -1.55, 10.6);
    ctx.bezierCurveTo(-1.85, 13.8, -3.85, 15.8, -3.55, 18.4);
    ctx.quadraticCurveTo(-2.8, 20.6, 0, 21.4);
    ctx.quadraticCurveTo(2.8, 20.6, 3.55, 18.4);
    ctx.bezierCurveTo(3.85, 15.8, 1.85, 13.8, 1.55, 10.6);
    ctx.bezierCurveTo(1.35, 6.2, 2.4, 2.0, 2.6, -3.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Продольные волокна и трещинки коры на спинке (2 общих вызова вместо 14)
    if (Array.isArray(this.pronotumRidges) && this.pronotumRidges.length > 0) {
      const isOrchid = m.id === 'orchid_petal';
      ctx.strokeStyle = hslToString(m.petalHue, m.petalSat, clamp(m.petalLit + 8, 24, 66), isOrchid ? 0.2 : 0.32);
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      for (let i = 0; i < this.pronotumRidges.length; i += 1) {
        const r = this.pronotumRidges[i];
        if (!r.isLight) continue;
        ctx.moveTo(r.x1, r.y1);
        ctx.quadraticCurveTo(r.cx, r.cy, r.x2, r.y2);
      }
      ctx.stroke();

      ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 10, 4, 24), isOrchid ? 0.22 : 0.38);
      ctx.lineWidth = 0.68;
      ctx.beginPath();
      for (let i = 0; i < this.pronotumRidges.length; i += 1) {
        const r = this.pronotumRidges[i];
        if (r.isLight) continue;
        ctx.moveTo(r.x1, r.y1);
        ctx.quadraticCurveTo(r.cx, r.cy, r.x2, r.y2);
      }
      ctx.stroke();
    }

    // Мелкие боковые хитиновые шипы-зазубрины вдоль кромки переднеспинки (1 общий вызов вместо 18)
    if (Array.isArray(this.pronotumSpines) && this.pronotumSpines.length > 0) {
      ctx.fillStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit + 2, 10, 40), 0.92);
      ctx.beginPath();
      for (let i = 0; i < this.pronotumSpines.length; i += 1) {
        const sp = this.pronotumSpines[i];
        const tipX = sp.baseX + sp.side * sp.len;
        const tipY = sp.baseY + sp.tilt * sp.len;
        ctx.moveTo(sp.baseX, sp.baseY + sp.width * 0.5);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(sp.baseX, sp.baseY - sp.width * 0.5);
        ctx.closePath();
      }
      ctx.fill();
    }

    // Рельефный центральный киль вдоль всей спинки (тёмная бороздка + светлый гребень)
    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 10, 4, 26), 0.65);
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(0, -2.2);
    ctx.lineTo(0, 20.2);
    ctx.stroke();

    ctx.strokeStyle = hslToString(m.accentHue, m.accentSat, clamp(m.accentLit + 12, 24, 64), 0.52);
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(0.25, -1.6);
    ctx.lineTo(0.25, 19.8);
    ctx.stroke();

    // Уникальные магические акценты спинки под каждую морфу
    const magicPulse = 0.6 + 0.4 * Math.sin(this.time * 2.4);
    const glowAmt = clamp(this.crystalGlow || 0, 0, 1);

    if (m.id === 'emerald_leaf') {
      // Янтарные (или угольные) капли-блики вдоль киля
      const dropAlpha = (0.34 + glowAmt * 0.45) * magicPulse;
      ctx.fillStyle = this.getAccentHsl(activeSpotHue, 86, 62, dropAlpha);
      for (const dy of EMERALD_KEEL_DROPS) {
        ctx.beginPath();
        ctx.ellipse(0, dy, 0.65, 1.15, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (m.id === 'dusk_bark' && Array.isArray(this.pronotumRidges)) {
      // Лунно-бирюзовый (или угольный) отблеск, пробивающийся сквозь трещинки коры
      const crackAlpha = (0.16 + glowAmt * 0.42 + (this.ambushBlend || 0) * 0.14) * magicPulse;
      ctx.strokeStyle = this.getAccentHsl(activeSpotHue, 82, 64, crackAlpha);
      ctx.lineWidth = 0.52;
      for (let i = 0; i < Math.min(4, this.pronotumRidges.length); i += 1) {
        const r = this.pronotumRidges[i];
        ctx.beginPath();
        ctx.moveTo(r.x1, r.y1);
        ctx.quadraticCurveTo(r.cx, r.cy, r.x2, r.y2);
        ctx.stroke();
      }
    }


    // 2.6. Органичная треугольная голова с подвижным псевдозрачком и живыми усиками
    ctx.save();
    ctx.translate(0, 21.8);
    ctx.rotate(this.headRelAngle);

    // Анимированные тонкие усики
    const antWaveL = Math.sin(this.antennaPhase) * 2.2;
    const antWaveR = Math.cos(this.antennaPhase * 0.92 + 0.7) * 2.2;
    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 6, 8, 36), 0.86);
    ctx.lineWidth = 0.72;
    for (const side of [-1, 1]) {
      const wave = side < 0 ? antWaveL : antWaveR;
      ctx.beginPath();
      ctx.moveTo(side * 1.1, 2.2);
      ctx.quadraticCurveTo(side * 6.8 + wave * 0.5, 11.2, side * 15.2 + wave, 17.6);
      ctx.stroke();
    }

    // Скруглённый треугольник головы

    ctx.fillStyle = this._headGrad;
    ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 12, 4, 26), 0.9);
    ctx.lineWidth = 0.82;
    ctx.beginPath();
    ctx.moveTo(0, -1.8);
    ctx.quadraticCurveTo(-3.2, -0.2, -5.0, 2.2);
    ctx.quadraticCurveTo(0, 3.4, 5.0, 2.2);
    ctx.quadraticCurveTo(3.2, -0.2, 0, -1.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Кристаллический венец на темени у Ночной орхидеи (orchid_petal)
    if (m.id === 'orchid_petal') {
      const crownA = 0.55 + glowAmt * 0.38;
      ctx.fillStyle = this.getAccentHsl(activeSpotHue, 74, 66, crownA);
      ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 10, 4, 24), 0.75);
      ctx.lineWidth = 0.45;
      for (const [cx, cy, tipX, tipY] of ORCHID_CROWN_TIPS) {
        ctx.beginPath();
        ctx.moveTo(cx - 0.65, cy);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(cx + 0.65, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Ромбовидный «третий глаз» на лбу (вспыхивает при дирижировании, Созвездии и угрозе)
    const gemAlpha = clamp(0.18 + glowAmt * 0.78, 0.15, 0.96);
    const darkBlend = clamp(this.darkConductBlend || 0, 0, 1);
    ctx.fillStyle = this.getAccentHsl(activeSpotHue, 84, clamp(54 + glowAmt * 22, 48, 82), gemAlpha);
    ctx.beginPath();
    ctx.moveTo(0, 0.2);
    ctx.lineTo(-0.85, 1.25);
    ctx.lineTo(0, 2.3);
    ctx.lineTo(0.85, 1.25);
    ctx.closePath();
    ctx.fill();
    if (darkBlend > 0.2) {
      ctx.strokeStyle = `rgba(54, 54, 62, ${(0.45 * darkBlend).toFixed(3)})`;
      ctx.lineWidth = 0.35;
      ctx.stroke();
    }

    // Крупные выпуклые глаза с подвижным псевдозрачком и почернением при управлении тьмой
    const gazeShiftX = clamp(this.headRelAngle * 0.75, -0.55, 0.55);
    const glint = clamp(this.eyeGlintBlend || 0, 0, 1);
    for (let side = -1; side <= 1; side += 2) {
      ctx.fillStyle = this.getAccentHsl(m.accentHue, clamp(m.accentSat + 6, 20, 62), clamp(m.accentLit + 8, 22, 60));
      ctx.strokeStyle = hslToString(m.bodyHue, m.bodySat, clamp(m.bodyLit - 12, 4, 26), 0.85);
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.ellipse(side * 4.5, 1.8, 2.2, 1.65, side * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Псевдозрачок (при управлении тьмой слегка расширяется)
      ctx.fillStyle = 'rgba(6, 6, 10, 0.96)';
      ctx.beginPath();
      ctx.arc(side * 4.65 + gazeShiftX, 2.15, 0.72 + darkBlend * 0.42, 0, Math.PI * 2);
      ctx.fill();

      // Магический отблеск в глазу (при тёмном режиме — холодная пепельная точка)
      if (glint > 0.05) {
        ctx.fillStyle = darkBlend > 0.35
          ? `rgba(72, 74, 88, ${(0.48 * glint * darkBlend).toFixed(3)})`
          : this.getAccentHsl(activeSpotHue, 90, 72, 0.55 * glint);
        ctx.beginPath();
        ctx.arc(side * 4.5 + gazeShiftX * 0.6, 1.85, 0.55, 0, Math.PI * 2);
        ctx.fill();
      }

      // Крошечный живой блик на глазу гаснет во время управления тьмой
      if (darkBlend < 0.85) {
        ctx.fillStyle = `rgba(235, 245, 240, ${(0.45 * (1 - darkBlend)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(side * 4.2, 1.35, 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
    ctx.restore();

    // 3. Искры у кончиков передних лап при дирижировании (в мировых координатах)
    const isConductingSparks =
      this.state === 'conduct_gather' ||
      this.state === 'conduct_dispatch' ||
      this.state === 'conduct_centipedes_gather' ||
      this.state === 'conduct_centipedes_dispatch' ||
      this.state === 'conduct_moths_gather' ||
      this.state === 'conduct_moths_dispatch' ||
      this.state === 'conduct_echo_gather' ||
      this.state === 'conduct_echo_dispatch' ||
      this.state === 'constellation_conduct';
    if (isConductingSparks) {
      ctx.save();
      const darkSpark = clamp(this.darkConductBlend || 0, 0, 1);
      const isDispatchState =
        this.state === 'conduct_dispatch' ||
        this.state === 'conduct_centipedes_dispatch' ||
        this.state === 'conduct_moths_dispatch' ||
        this.state === 'conduct_echo_dispatch';
      const sparkAlpha = isDispatchState ? (0.72 + darkSpark * 0.16) : (0.5 + darkSpark * 0.24);
      const pulse = 0.5 + 0.5 * Math.sin(this.conductWavePhase * 2.2);

      for (const side of [-1, 1]) {
        const sp = side < 0 ? this.leftArmSpread : this.rightArmSpread;
        const rc = side < 0 ? this.leftArmReach : this.rightArmReach;
        const sparkPos = this.localToWorld(
          side * (14 + sp * 13),
          36 + rc * 11 + Math.cos(this.conductWavePhase * 2.1 + side) * 3,
          bodyX,
          bodyY,
          this.heading,
          _mantisPtA
        );
        const sparkR = (1.2 + 0.35 * pulse + darkSpark * 0.35) * this.scale;

        ctx.fillStyle = this.getAccentHsl(activeSpotHue, 94, 82, sparkAlpha * (0.65 + 0.35 * pulse));
        ctx.beginPath();
        ctx.arc(sparkPos.x, sparkPos.y, sparkR, 0, Math.PI * 2);
        ctx.fill();
        if (darkSpark > 0.2) {
          ctx.strokeStyle = `rgba(48, 48, 56, ${(0.38 * darkSpark * (0.65 + 0.35 * pulse)).toFixed(3)})`;
          ctx.lineWidth = 0.65;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 4. Магические частицы морф и угольные искры тёмного дирижирования
    if (this.magicParticles.length > 0) {
      ctx.save();
      for (let i = 0; i < this.magicParticles.length; i += 1) {
        const p = this.magicParticles[i];
        const a = clamp(p.life, 0, 1);
        if (a <= 0.02) continue;

        if (p.kind === 'dark_mote') {
          const r = p.size * (0.45 + 0.55 * a);
          ctx.fillStyle = `rgba(10, 10, 14, ${(a * 0.78).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = `rgba(46, 46, 54, ${(a * 0.32).toFixed(3)})`;
          ctx.lineWidth = 0.55;
          ctx.stroke();
        } else if (p.kind === 'slash') {
          ctx.fillStyle = hslToString(p.hue, 84, 72, a * 0.55);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * a), 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === 'lunar') {
          ctx.fillStyle = hslToString(p.hue, 88, 76, a * 0.68);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * a), 0, Math.PI * 2);
          ctx.fill();
        } else {
          // 'spore' — мягкое янтарное свечение
          ctx.fillStyle = hslToString(p.hue, 90, 68, a * 0.62);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.55 + 0.45 * a), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 5. Осыпающаяся пыльца при поедании моли (в мировых координатах)
    if (this.dustParticles.length > 0) {
      ctx.save();
      for (const p of this.dustParticles) {
        ctx.fillStyle = hslToString(p.hue, 32, 72, clamp(p.life * 0.7, 0, 0.7));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

module.exports = RegentMantis;