const {
  clamp,
  randomBetween,
  lerp,
  heightSafe,
  normalizeAngle,
  lerpHue,
  hslToString,
  solveJoint,
  getGlowSprite,
  spawnWebBreakDebris
} = require('./utils.js');

// Палитра мягкого свечения кристаллических рогов: зелёноватый, коричневый, серый, оранжевый
const HORN_PALETTES = [
  { hue: 122, sat: 30, lit: 36 }, // мягкий зелёноватый мох/нефрит
  { hue: 22, sat: 36, lit: 32 }, // глубокий коричневый
  { hue: 210, sat: 10, lit: 46 }, // дымчатый серый
  { hue: 28, sat: 50, lit: 44 } // тёплый оранжево-янтарный
];

const ELYTRA_SPIKES = [
  { x: 9.6, y: -3.2, dx: 2.0, dy: -0.5 },
  { x: 8.2, y: -9.8, dx: 1.9, dy: -1.1 },
  { x: 5.2, y: -15.8, dx: 1.5, dy: -1.3 }
];

const _stagLegPts = Array.from({ length: 6 }, () => ({
  hx: 0, hy: 0, jx: 0, jy: 0, ax: 0, ay: 0, fx: 0, fy: 0, ang: 0
}));

class StagBeetle {
  constructor(boundsWidth = 1280, boundsHeight = 720, options = {}) {
    this.id = 'stag_beetle';
    this.margin = options.margin ?? 42;
    this.hitRadius = options.hitRadius ?? 54;
    this.scale = options.scale ?? randomBetween(1.48, 1.74);

    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);

    // Любимая зона — нижняя грань, ближе к кнопке «Пуск» (левый нижний угол)
    this.startZoneMinX = 48;
    this.startZoneMaxX = Math.min(300, Math.max(150, w * 0.28));
    this.bottomBandY = Math.max(80, h - randomBetween(24, 44));

    this.x = options.x ?? randomBetween(this.startZoneMinX, this.startZoneMaxX);
    this.y = options.y ?? this.bottomBandY;
    this.heading = options.heading ?? randomBetween(-0.25, 0.25);
    this.turnRateActual = 0;

    // Жизненный цикл окна
    this.isEntering = false;
    this.isExiting = false;
    this.exitComplete = false;
    this.exitTargetX = null;
    this.exitTargetY = null;

    // Состояния: 'idle' | 'crawl_bottom' | 'passive_web_crawl' | 'wing_takeoff' | 'wing_rush' | 'return_bottom'
    this.state = 'idle';
    this.stateTimer = randomBetween(3.0, 6.5);
    this.passiveWebCooldown = randomBetween(45, 95);

   // Окрас, свечение и маскировка за нижней гранью экрана
    this.brightenBlend = 0; // 0 = тусклый зелёно-коричнево-чёрный, 1 = ярче при клике
    this.brightenTarget = 0;
    this.hornPulsePhase = randomBetween(0, Math.PI * 2);
    this.hornPulseStrength = 0; // пульсация рогов во время полёта
    this.hideBlend = 0;         // 0 = на экране, 1 = полностью в укрытии за гранью
    this.hidePulsePhase = randomBetween(0, Math.PI * 2);
    this.hornSwayPhase = randomBetween(0, Math.PI * 2);
    this.pendingFlightAfterHide = false;
    this.hideTargetX = this.x;
    this.beaconGlowStrength = 0; // мягкое свечение между рогами при подлёте светлячков
    this.beaconGlowHue = 55;

    // Сюжет «Запугивание паука»
    this.threatBlend = 0; // 0 = обычный цвет рогов, 1 = красно-бурый
    this.threatTargetSpider = null; // паук, которого жук сейчас пугает
    this.threatCooldown = randomBetween(2, 5);
    this.threatCheckTimer = 0.3;
    this.threatPhase = 0;           // фаза перекатов корпуса и щелчков рогами
    this.threatRollOffset = 0;      // наклон/перекат корпуса при угрозе

    // Крылья и полёт
    this.elytraOpenBlend = 0;  // 0 = надкрылья сомкнуты, 1 = разведены в стороны
    this.wingsOpenBlend = 0;   // 0 = перепончатые крылья сложены, 1 = широкий размах
    this.flightHeight = 0;     // 0 = на поверхности, 1 = в воздухе (для тени и подъёма)
    this.wingFlutterPhase = randomBetween(0, Math.PI * 2);
    this.flightTargetWeb = null; // { x, y, radius, type, ref, owner }
    this.flightWebQueue = [];    // маршрут из нескольких паутин за один вылет
    this.flightSpeed = 0; // текущая скорость в воздухе (для плавного разгона/торможения)
    this.flightBank = 0; // крен корпуса в вираже (-1..1)
    this.passThroughX = this.x;
    this.passThroughY = this.y;
    this.webClearedInFlight = false;
    this.cleanupSweepMode = false;
    this.exitAfterCleanup = false;

    this.targetX = this.x;
    this.targetY = this.y;
    this.time = randomBetween(0, 20);

   // Два кристаллических рога с плавными переходами между 4 природными оттенками
    const baseIdx = Math.floor(Math.random() * HORN_PALETTES.length);
    const nextIdx = (baseIdx + 1 + Math.floor(Math.random() * (HORN_PALETTES.length - 1))) % HORN_PALETTES.length;
    this.hornColorFlows = [
      {
        fromIdx: baseIdx,
        toIdx: nextIdx,
        blend: randomBetween(0, 0.35),
        speedFactor: randomBetween(0.92, 1.08)
      },
      {
        fromIdx: baseIdx,
        toIdx: nextIdx,
        blend: randomBetween(0.15, 0.5),
        speedFactor: randomBetween(0.92, 1.08)
      }
    ];

    // Небольшая индивидуальная разбежность рогов в группе жуков
    this.hornVariant = {
      spread: randomBetween(0.92, 1.08),
      length: randomBetween(0.94, 1.08),
      toothShift: randomBetween(-1.2, 1.4),
      tipInward: randomBetween(-0.8, 1.1)
    };
    this.antennaPhase = randomBetween(0, Math.PI * 2);

    // Покачивание и крен тяжёлого корпуса при шаге и развороте
    this.bodyPullOffset = 0;
    this.bodySwayOffset = 0;
    this.stepStaggerTimer = 0;

    // 6 лап с отдельной физикой:
    // bendDir: -1 = сустав смотрит назад (передняя пара), 1 = сустав смотрит вперёд (средняя и задняя пары)
    // tripodGroup: 0 или 1 — для синхронного шага только при ускоренной походке
    this.legConfigs = [
      { side: -1, hipX: -5.8, hipY: 6.6, forwardPull: 10.5, spreadOut: 9.6, seg1: 9.6, seg2: 10.0, stepThreshold: 8.8, stepRate: 4.1, phase: 0.0, bendDir: -1, tripodGroup: 0 },
      { side: 1, hipX: 5.8, hipY: 6.6, forwardPull: 10.5, spreadOut: 9.6, seg1: 9.6, seg2: 10.0, stepThreshold: 9.4, stepRate: 3.9, phase: 3.14, bendDir: -1, tripodGroup: 1 },
      { side: -1, hipX: -6.8, hipY: -2.2, forwardPull: -0.5, spreadOut: 10.4, seg1: 9.2, seg2: 9.8, stepThreshold: 8.6, stepRate: 4.1, phase: 3.14, bendDir: 1, tripodGroup: 1 },
      { side: 1, hipX: 6.8, hipY: -2.2, forwardPull: -0.5, spreadOut: 10.4, seg1: 9.2, seg2: 9.8, stepThreshold: 8.2, stepRate: 4.3, phase: 0.0, bendDir: 1, tripodGroup: 0 },
      { side: -1, hipX: -6.0, hipY: -10.2, forwardPull: -7.0, spreadOut: 9.4, seg1: 9.8, seg2: 10.4, stepThreshold: 9.0, stepRate: 4.0, phase: 0.4, bendDir: 1, tripodGroup: 0 },
      { side: 1, hipX: 6.0, hipY: -10.2, forwardPull: -7.0, spreadOut: 9.4, seg1: 9.8, seg2: 10.4, stepThreshold: 8.6, stepRate: 4.2, phase: 3.54, bendDir: 1, tripodGroup: 1 }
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
  }

  localToWorld(lx, ly, cx, cy, heading) {
    const rot = heading - Math.PI * 0.5;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const sx = lx * this.scale;
    const sy = ly * this.scale;
    return {
      x: cx + sx * cosR - sy * sinR,
      y: cy + sx * sinR + sy * cosR
    };
  }

  computeIdealFoot(cfg, cx, cy, heading, stridePush = 0) {
    const lx = cfg.hipX + cfg.side * cfg.spreadOut;
    const ly = cfg.hipY + cfg.forwardPull + stridePush;
    return this.localToWorld(lx, ly, cx, cy, heading);
  }

  snapLegs() {
    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const ideal = this.computeIdealFoot(this.legConfigs[i], this.x, this.y, this.heading, 0);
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
    this.startZoneMaxX = Math.min(300, Math.max(150, w * 0.28));
    this.bottomBandY = Math.max(80, h - randomBetween(24, 44));

    // Если жук сейчас уходит за край — плавно разворачиваем обратно без телепорта
    if (this.isExiting && !this.exitComplete) {
      this.isExiting = false;
      this.exitTargetX = null;
      this.exitTargetY = null;
      this.targetX = randomBetween(this.startZoneMinX, this.startZoneMaxX);
      this.targetY = this.bottomBandY;
      this.isEntering = this.x < this.margin;
      if (!this.isEntering) {
        this.state = 'crawl_bottom';
        this.stateTimer = randomBetween(3.0, 6.0);
      }
      return;
    }

    this.isEntering = true;
    this.isExiting = false;
    this.exitComplete = false;
    this.wingsOpenBlend = 0;
    this.brightenTarget = 0;
    this.flightTargetWeb = null;

    // Разносим точку входа по X и Y, чтобы группа жуков не шла «в куче»
    this.x = -56 - randomBetween(0, 95);
    this.y = Math.max(80, h - randomBetween(24, 64));
    this.targetX = randomBetween(this.startZoneMinX, Math.max(this.startZoneMaxX + 90, w * 0.36));
    this.targetY = this.bottomBandY;
    this.heading = 0;
    this.snapLegs();
  }

  beginExitToEdge(boundsWidth = 1280, boundsHeight = 720) {
    const h = Math.max(240, boundsHeight || 720);
    this.isEntering = false;
    this.isExiting = true;
    this.exitComplete = false;
    this.flightTargetWeb = null;
    this.exitTargetX = -68 - randomBetween(0, 45);
    this.exitTargetY = Math.max(80, h - randomBetween(24, 68));
    this.state = 'crawl_bottom';
  }

  resize(width, height) {
    if (this.isEntering || this.isExiting) return;
    const w = Math.max(240, width || 1280);
    const h = Math.max(240, height || 720);
    this.startZoneMaxX = Math.min(300, Math.max(150, w * 0.28));
    this.bottomBandY = Math.max(80, h - randomBetween(24, 44));

    const prevX = this.x;
    const prevY = this.y;
    this.x = clamp(this.x, this.margin, w - this.margin);
    this.targetX = clamp(this.targetX, this.margin, w - this.margin);

    // Если жук в засаде (или уходит/выходит из неё) — не выдёргиваем его обратно на экран
    const inHideCycle = this.state === 'edge_hide' || this.state === 'entering_hide' || this.state === 'exiting_hide';
    if (this.state === 'edge_hide') {
      this.y = h + 15 * this.scale;
    } else if (!inHideCycle) {
      this.y = clamp(this.y, this.margin, heightSafe(h, 20));
      this.targetY = clamp(this.targetY, this.margin, heightSafe(h, 20));
    }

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

  // Координаты центра рогов в мировых координатах (нужны для клика и для светлячков на Этапе 6)
  getHornWorldPos() {
    return this.localToWorld(0, 26, this.x, this.y, this.heading);
  }

  isPointNear(px, py) {
    if (this.isEntering || this.isExiting || this.exitComplete) return false;
    const distBody = Math.hypot(px - this.x, py - this.y);
    if (distBody <= this.hitRadius) return true;
    // В маскировке тело скрыто за гранью — проверяем клик прямо по торчащим рогам
    const hornPos = this.getHornWorldPos();
    return Math.hypot(px - hornPos.x, py - hornPos.y) <= this.hitRadius * 0.85;
  }

// Сбор всех активных паутин в экосистеме (кроме домашней угловой паутины Домовика и паутин внутри неё)
  collectActiveWebs(context = {}, options = {}) {
    const webs = [];
    const gs = context.gentleSpider;
    const includeHomeZone = Boolean(options.includeHomeCornerZone || this.cleanupSweepMode);
    const cornerSafeR = this.getCornerWebSafeRadius(gs);
    const cornerOx = gs?.cornerWeb?.x ?? 0;
    const cornerOy = gs?.cornerWeb?.y ?? 0;
    const isInHomeCorner = (wx, wy) => !includeHomeZone && cornerSafeR > 0 && Math.hypot(wx - cornerOx, wy - cornerOy) < cornerSafeR + 18;

    if (gs && !gs.exitComplete) {
      if (gs.customWeb && gs.customWeb.active && (gs.customWeb.progress ?? 0) > 0.12) {
        const w = gs.customWeb;
        const wx = w.centerX ?? w.x;
        const wy = w.centerY ?? w.y;
        if (!isInHomeCorner(wx, wy)) {
          webs.push({
            x: wx,
            y: wy,
            radius: w.radius ?? 85,
            type: 'custom',
            ref: w,
            owner: gs
          });
        }
      }
    }

    const as = context.acidSpider;
    if (as && !as.exitComplete && Array.isArray(as.webs)) {
      for (let i = 0; i < as.webs.length; i += 1) {
        const w = as.webs[i];
        if (w && (w.progress ?? 0) > 0.12) {
          const wx = w.centerX ?? w.x;
          const wy = w.centerY ?? w.y;
          if (!isInHomeCorner(wx, wy)) {
            webs.push({
              x: wx,
              y: wy,
              radius: w.radius ?? 90,
              type: 'hunter',
              ref: w,
              owner: as
            });
          }
        }
      }
    }

    if (Array.isArray(context.createdWebs)) {
      for (let i = 0; i < context.createdWebs.length; i += 1) {
        const w = context.createdWebs[i];
        if (!w || w.isHomeCornerWeb || typeof w.x !== 'number' || typeof w.y !== 'number') continue;
        if ((w.progress ?? 1) <= 0.12) continue;
        if (isInHomeCorner(w.x, w.y)) continue;
        const alreadyAdded = webs.some((item) => item.ref === w);
        if (!alreadyAdded) {
          webs.push({
            x: w.x,
            y: w.y,
            radius: w.radius ?? 85,
            type: 'generic',
            ref: w,
            owner: null
          });
        }
      }
    }

    return webs;
  }

  findNearestWeb(context = {}) {
    const webs = this.collectActiveWebs(context);
    if (webs.length === 0) return null;

    let best = null;
    let bestDist = Infinity;
    for (const web of webs) {
      const d = Math.hypot(web.x - this.x, web.y - this.y);
      if (d < bestDist) {
        bestDist = d;
        best = web;
      }
    }
    return best;
  }

  // Разрушение паутины и освобождение всех запутавшихся существ
  destroyWebAndFreeTrapped(web, context = {}) {
    if (!web || !web.ref || web.type === 'corner') return;

    // 0. Запускаем разлёт разорванных нитей от позиции жука
    spawnWebBreakDebris(web.ref, this.x, this.y);

    // 1. Разрушаем саму паутину
    if (web.type === 'custom') {
      web.ref.progress = 0;
      web.ref.active = false;
    } else if (web.type === 'hunter') {
      web.ref.progress = 0;
      if (web.owner && Array.isArray(web.owner.webs)) {
        const idx = web.owner.webs.indexOf(web.ref);
        if (idx !== -1) web.owner.webs.splice(idx, 1);
      }
    } else {
      web.ref.progress = 0;
    }

    if (Array.isArray(context.createdWebs)) {
      const idx = context.createdWebs.indexOf(web.ref);
      if (idx !== -1) context.createdWebs.splice(idx, 1);
    }

    // 2. Освобождаем всех запутавшихся светлячков и моль в зоне этой паутины
    const clearRadius = (web.radius ?? 90) + 55;
    const freeList = (list) => {
      if (!Array.isArray(list)) return;
      for (const creature of list) {
        if (!creature) continue;
        const isTrapped = Boolean(creature.isTangled || creature.tangledInWeb);
        if (!isTrapped) continue;
        const d = Math.hypot((creature.x ?? 0) - web.x, (creature.y ?? 0) - web.y);
        if (d <= clearRadius || creature.tangledWebRef === web.ref || creature.tangledInWeb === web.ref) {
          if (typeof creature.releaseFromWeb === 'function') {
            creature.releaseFromWeb();
          } else if (typeof creature.clearEntanglement === 'function') {
            creature.clearEntanglement();
          } else {
            creature.isTangled = false;
            creature.tangledWebRef = null;
            creature.tangledInWeb = null;
            creature.tangleGraceTimer = 3.6;
          }
        }
      }
    };

    freeList(context.fireflies);
    freeList(context.moths);
  }

  // Снос всех паутин, попадающих на путь жука (корпусом или рогами)
  clearWebsOnPath(context = {}, hitFactor = 0.82) {
    const liveWebs = this.collectActiveWebs(context, { includeHomeCornerZone: this.cleanupSweepMode });
    if (liveWebs.length === 0) return;

    const hornPos = this.getHornWorldPos();
    for (let i = 0; i < liveWebs.length; i += 1) {
      const web = liveWebs[i];
      const hitR = Math.max(42, (web.radius ?? 85) * hitFactor);
      const dBody = Math.hypot(this.x - web.x, this.y - web.y);
      const dHorn = Math.hypot(hornPos.x - web.x, hornPos.y - web.y);
      if (dBody <= hitR || dHorn <= hitR * 0.85) {
        this.destroyWebAndFreeTrapped(web, context);
        if (this.flightTargetWeb && this.flightTargetWeb.ref === web.ref) {
          this.webClearedInFlight = true;
        }
        if (Array.isArray(this.flightWebQueue) && this.flightWebQueue.length > 0) {
          this.flightWebQueue = this.flightWebQueue.filter((item) => item && item.ref !== web.ref);
        }
      }
    }
  }

  // Клик по жуку: раскрывает крылья, рога пульсируют, летит сквозь паутину и возвращается вниз
  toggleClicked(boundsWidth = 1280, boundsHeight = 720, context = {}) {
    if (this.isEntering || this.isExiting || this.exitComplete) return;
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);

    this.brightenTarget = 1.0;
    this.webClearedInFlight = false;
    this.flightWebQueue = [];

    // Собираем все активные паутины и строим цепочку «ближайшая -> следующая»
    const remaining = this.collectActiveWebs(context).slice();
    let curX = this.x;
    let curY = this.y;
    while (remaining.length > 0 && this.flightWebQueue.length < 4) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i += 1) {
        const d = Math.hypot(remaining[i].x - curX, remaining[i].y - curY);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const picked = remaining.splice(bestIdx, 1)[0];
      this.flightWebQueue.push(picked);
      curX = picked.x;
      curY = picked.y;
    }

    if (this.flightWebQueue.length > 0) {
      const firstWeb = this.flightWebQueue.shift();
      this.setFlightTargetWeb(firstWeb, w, h);
    } else {
      // Если паутин нет — плавный дуговой облёт по экрану и возврат к нижней грани
      this.flightTargetWeb = null;
      const sideDir = this.x < w * 0.5 ? 1 : -1;
      this.passThroughX = clamp(this.x + sideDir * randomBetween(180, 320), this.margin + 40, w - this.margin - 40);
      this.passThroughY = clamp(h * randomBetween(0.35, 0.62), this.margin + 40, h - 110);
    }

    // Если жук спрятан за гранью — сначала тяжело вылезает на экран, потом взлетает
    if (this.state === 'edge_hide' || this.state === 'entering_hide') {
      this.pendingFlightAfterHide = true;
      this.state = 'exiting_hide';
      this.targetX = clamp(this.x, this.margin, w - this.margin);
      this.targetY = Math.max(80, h - randomBetween(36, 52));
      this.stateTimer = 3.5;
      return;
    }

    this.pendingFlightAfterHide = false;
    this.state = 'wing_align';
    this.stateTimer = 1.6;
  }

  setFlightTargetWeb(web, boundsWidth, boundsHeight) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    this.flightTargetWeb = web;
    this.webClearedInFlight = false;

    const dx = web.x - this.x;
    const dy = web.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const overshoot = Math.max(60, (web.radius ?? 85) * 0.7);
    this.passThroughX = clamp(web.x + (dx / dist) * overshoot, this.margin + 24, w - this.margin - 24);
    this.passThroughY = clamp(web.y + (dy / dist) * overshoot, this.margin + 24, h - 64);
  }

  startCleanupSweep(boundsWidth = 1280, boundsHeight = 720, context = {}, options = {}) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const spawnFromEdge = Boolean(options.spawnFromEdge);
    const exitAfter = Boolean(options.exitAfter);

    this.cleanupSweepMode = true;
    this.exitAfterCleanup = exitAfter;
    this.brightenTarget = 1.0;
    this.webClearedInFlight = false;
    this.flightWebQueue = [];

    if (spawnFromEdge) {
      this.isEntering = false;
      this.isExiting = false;
      this.exitComplete = false;
      this.x = -56 - randomBetween(0, 36);
      this.y = Math.max(80, h - randomBetween(26, 56));
      this.elytraOpenBlend = 1.0;
      this.wingsOpenBlend = 1.0;
      this.flightHeight = 1.0;
      this.flightSpeed = 300;
      this.snapLegs();
    }

    const pool = Array.isArray(options.webs)
      ? options.webs.slice()
      : this.collectActiveWebs(context, { includeHomeCornerZone: true }).slice();

    let curX = this.x;
    let curY = this.y;
    while (pool.length > 0 && this.flightWebQueue.length < 8) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < pool.length; i += 1) {
        const d = Math.hypot(pool[i].x - curX, pool[i].y - curY);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const picked = pool.splice(bestIdx, 1)[0];
      this.flightWebQueue.push(picked);
      curX = picked.x;
      curY = picked.y;
    }

    if (this.flightWebQueue.length > 0) {
      const firstWeb = this.flightWebQueue.shift();
      this.setFlightTargetWeb(firstWeb, w, h);
    } else {
      this.flightTargetWeb = null;
      this.passThroughX = clamp(w * randomBetween(0.35, 0.7), this.margin + 40, w - this.margin - 40);
      this.passThroughY = clamp(h * randomBetween(0.3, 0.6), this.margin + 40, h - 110);
    }

    if (spawnFromEdge) {
      const aimX = this.flightTargetWeb ? this.flightTargetWeb.x : this.passThroughX;
      const aimY = this.flightTargetWeb ? this.flightTargetWeb.y : this.passThroughY;
      this.heading = Math.atan2(aimY - this.y, aimX - this.x);
      this.state = 'wing_rush';
      this.stateTimer = 10.0;
      return;
    }

    if (this.state === 'edge_hide' || this.state === 'entering_hide') {
      this.pendingFlightAfterHide = true;
      this.state = 'exiting_hide';
      this.targetX = clamp(this.x, this.margin, w - this.margin);
      this.targetY = Math.max(80, h - randomBetween(36, 52));
      this.stateTimer = 3.0;
      return;
    }

    this.pendingFlightAfterHide = false;
    this.takeoffArcOffset = 0;
    this.state = 'wing_align';
    this.stateTimer = 1.1;
  }

  pickBottomTarget(boundsWidth, boundsHeight) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    this.startZoneMaxX = Math.min(300, Math.max(150, w * 0.28));
    this.bottomBandY = Math.max(80, h - randomBetween(24, 44));

    // 70% времени держимся ближе к кнопке «Пуск», 30% — неспешный проход вдоль нижней грани
    if (Math.random() < 0.7) {
      this.targetX = randomBetween(this.startZoneMinX, this.startZoneMaxX);
    } else {
      this.targetX = randomBetween(this.startZoneMinX, Math.max(this.startZoneMaxX + 40, w * 0.62));
    }
    this.targetY = this.bottomBandY;
  }

  // Подбор свободной X-координаты у нижней грани, чтобы прячущиеся жуки не накладывались друг на друга
  pickFreeHideX(boundsWidth, context = {}) {
    const w = Math.max(240, boundsWidth || 1280);
    const minX = this.margin;
    const maxX = Math.max(minX + 40, w - this.margin);
    const minSpacing = Math.max(84, 58 * this.scale);

    const occupiedXs = [];
    if (Array.isArray(context.stagBeetles)) {
      for (let i = 0; i < context.stagBeetles.length; i += 1) {
        const other = context.stagBeetles[i];
        if (!other || other === this || other.exitComplete || other.isExiting) continue;
        if (other.state === 'edge_hide' || other.state === 'entering_hide') {
          const ox = other.state === 'entering_hide' && typeof other.hideTargetX === 'number'
            ? other.hideTargetX
            : other.x;
          occupiedXs.push(ox);
        }
      }
    }

    const isFree = (candX) => occupiedXs.every((ox) => Math.abs(candX - ox) >= minSpacing);

    // Пробуем сначала в любимой зоне (левая часть нижней грани), затем вдоль всей грани
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const candX = attempt < 8
        ? randomBetween(this.startZoneMinX, Math.max(this.startZoneMaxX, this.startZoneMinX + 40))
        : randomBetween(minX, maxX);
      if (isFree(candX)) {
        return clamp(candX, minX, maxX);
      }
    }

    // Если мест мало — выбираем точку с максимальным удалением от ближайшего спрятавшегося жука
    let bestX = clamp(this.targetX, minX, maxX);
    let bestMinDist = -1;
    for (let s = 0; s <= 12; s += 1) {
      const candX = lerp(minX, maxX, s / 12);
      const nearest = occupiedXs.length > 0
        ? Math.min(...occupiedXs.map((ox) => Math.abs(candX - ox)))
        : Infinity;
      if (nearest > bestMinDist) {
        bestMinDist = nearest;
        bestX = candX;
      }
    }
    return bestX;
  }

  chooseNextAutonomousState(boundsWidth, boundsHeight, context = {}) {
    // Очень редкий пассивный проход по паутине пешком
    if (this.passiveWebCooldown <= 0) {
      const web = this.findNearestWeb(context);
      if (web && Math.random() < 0.16) {
        this.flightTargetWeb = web;
        this.targetX = web.x;
        this.targetY = web.y;
        this.passiveWebCooldown = randomBetween(90, 160);
        this.state = 'passive_web_crawl';
        this.stateTimer = 14.0;
        return;
      }
      this.passiveWebCooldown = randomBetween(35, 70);
    }

    // Любимое занятие — маскировка за нижней гранью (50%), реже спокойный отдых (25%) или прогулка (25%)
    const roll = Math.random();
    if (roll < 0.5) {
      this.pickBottomTarget(boundsWidth, boundsHeight);
      this.hideTargetX = this.pickFreeHideX(boundsWidth, context);
      this.targetX = this.hideTargetX;
      this.state = 'entering_hide';
      this.stateTimer = 9.0;
    } else if (roll < 0.75) {
      this.state = 'idle';
      this.stateTimer = randomBetween(4.0, 8.5);
    } else {
      this.state = 'crawl_bottom';
      this.stateTimer = randomBetween(3.5, 7.5);
      this.pickBottomTarget(boundsWidth, boundsHeight);
    }
  }

  moveToward(destX, destY, speed, dt, boundsWidth, boundsHeight, turnSpeed = 3.2, allowEdge = false) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const minX = allowEdge ? -80 : this.margin;
    const minY = allowEdge ? -80 : this.margin;
    const maxX = allowEdge ? w + 80 : w - this.margin;
    const maxY = allowEdge ? h + 80 : heightSafe(h, 18);

    const dx = destX - this.x;
    const dy = destY - this.y;
    const dist = Math.hypot(dx, dy);
    const prevHeading = this.heading;

    if (dist > 1.5) {
      const desired = Math.atan2(dy, dx);
      const diff = normalizeAngle(desired - this.heading);
      this.heading = normalizeAngle(this.heading + diff * Math.min(1, turnSpeed * dt));

      const step = Math.min(dist, speed * dt);
      this.x = clamp(this.x + (dx / dist) * step, minX, maxX);
      this.y = clamp(this.y + (dy / dist) * step, minY, maxY);
    }

    const deltaAngle = Math.abs(normalizeAngle(this.heading - prevHeading));
    this.turnRateActual = dt > 0 ? deltaAngle / dt : 0;
    return dist;
  }

  // Полёт по дуге: жук всегда летит по направлению носа и плавно закладывает вираж
  flySteer(destX, destY, targetSpeed, dt, boundsWidth, boundsHeight, maxTurnRate = 2.3, allowEdge = false) {
    const w = Math.max(240, boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || 720);
    const dx = destX - this.x;
    const dy = destY - this.y;
    const dist = Math.hypot(dx, dy);

    const desired = Math.atan2(dy, dx);
    const diff = normalizeAngle(desired - this.heading);
    const maxStep = maxTurnRate * dt;
    const turnDelta = clamp(diff, -maxStep, maxStep);
    this.heading = normalizeAngle(this.heading + turnDelta);

    // Крен корпуса в сторону поворота
    const bankTarget = clamp(diff * 0.75, -1, 1);
    this.flightBank = lerp(this.flightBank, bankTarget, Math.min(1, dt * 5.0));

    // На крутом вираже скорость чуть снижается — ощущается масса тяжёлого жука
    const turnSlowdown = 1 - Math.min(0.32, Math.abs(diff) * 0.16);
    this.flightSpeed = lerp(this.flightSpeed, targetSpeed * turnSlowdown, Math.min(1, dt * 3.8));

    const minX = allowEdge ? -120 : this.margin;
    const maxX = allowEdge ? w + 120 : w - this.margin;
    const minY = allowEdge ? -80 : this.margin;
    const maxY = allowEdge ? h + 80 : heightSafe(h, 18);
    this.x = clamp(this.x + Math.cos(this.heading) * this.flightSpeed * dt, minX, maxX);
    this.y = clamp(this.y + Math.sin(this.heading) * this.flightSpeed * dt, minY, maxY);
    this.turnRateActual = dt > 0 ? Math.abs(turnDelta) / dt : 0;
    return dist;
  }

  updateLegPhysics(dt, speedMag, isFlying) {
    if (this.stepStaggerTimer > 0) {
      this.stepStaggerTimer = Math.max(0, this.stepStaggerTimer - dt);
    }

    // Ускоренная походка (вход/выход или быстрый шаг) — синхронный трипод; обычная — асинхронно по одной лапе
    const isAccelerated = speedMag >= 28;
    const maxAirborne = isAccelerated ? 3 : 1;

    let airborneCount = 0;
    let airborneGroup = null;
    const candidates = [];

    for (let i = 0; i < this.legConfigs.length; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];

      if (isFlying) {
        // В полёте: передние и средние лапы выдвинуты вперёд, задние плотно поджаты под корпус
        let flyX;
        let flyY;
        if (i < 2) {
          // Передняя пара — вытянута вперёд
          flyX = cfg.hipX + cfg.side * (cfg.spreadOut * 0.82);
          flyY = cfg.hipY + 17.5;
        } else if (i < 4) {
          // Средняя пара — также выдвинута вперёд-вбок
          flyX = cfg.hipX + cfg.side * (cfg.spreadOut * 0.88);
          flyY = cfg.hipY + 10.5;
        } else {
          // Задняя пара — поджата под брюшко
          flyX = cfg.hipX + cfg.side * (cfg.spreadOut * 0.32);
          flyY = cfg.hipY + cfg.forwardPull * 0.42;
        }

        const pose = this.localToWorld(flyX, flyY, this.x, this.y, this.heading);
        leg.footX = lerp(leg.footX, pose.x, Math.min(1, dt * 10));
        leg.footY = lerp(leg.footY, pose.y, Math.min(1, dt * 10));
        leg.stepping = false;
        leg.stepProgress = 0;
        leg.liftHeight = 0;
        continue;
      }

      // При ходьбе все лапы поджимаются вперёд по ходу движения, не отставая далеко назад
      const stridePush = speedMag > 1.2 ? (cfg.forwardPull >= 0 ? 5.2 : 4.2) : 0;
      const ideal = this.computeIdealFoot(cfg, this.x, this.y, this.heading, stridePush);
      const scaledThreshold = cfg.stepThreshold * this.scale;

      if (leg.stepping) {
        const speedBoost = isAccelerated ? 1.45 : (this.turnRateActual > 0.35 ? 1.2 : 1.0);
        leg.stepProgress = Math.min(1, leg.stepProgress + dt * cfg.stepRate * speedBoost);
        const p = leg.stepProgress;
        const smooth = p * p * (3 - 2 * p);
        leg.footX = lerp(leg.startX, leg.goalX, smooth);
        leg.footY = lerp(leg.startY, leg.goalY, smooth);
        leg.liftHeight = Math.sin(p * Math.PI) * 4.2 * this.scale;

        if (leg.stepProgress >= 1) {
          leg.stepping = false;
          leg.stepProgress = 0;
          leg.liftHeight = 0;
          leg.footX = leg.goalX;
          leg.footY = leg.goalY;
        } else {
          airborneCount += 1;
          airborneGroup = cfg.tripodGroup;
        }
      } else {
        const drift = Math.hypot(ideal.x - leg.footX, ideal.y - leg.footY);
        if (drift > scaledThreshold) {
          candidates.push({ index: i, cfg, leg, ideal, ratio: drift / scaledThreshold });
        }
      }
    }

    if (!isFlying && candidates.length > 0 && airborneCount < maxAirborne) {
      // Сначала двигаем самую «растянутую» лапу
      candidates.sort((a, b) => b.ratio - a.ratio);

      if (isAccelerated) {
        // Синхронный шаг тройкой (трипод): поднимаем лапы одной группы вместе
        const targetGroup = airborneGroup !== null ? airborneGroup : candidates[0].cfg.tripodGroup;
        for (const c of candidates) {
          if (airborneCount >= maxAirborne) break;
          if (c.cfg.tripodGroup !== targetGroup) continue;
          c.leg.stepping = true;
          c.leg.stepProgress = 0;
          c.leg.startX = c.leg.footX;
          c.leg.startY = c.leg.footY;
          c.leg.goalX = c.ideal.x;
          c.leg.goalY = c.ideal.y;
          airborneCount += 1;
        }
      } else if (this.stepStaggerTimer <= 0) {
        // Асинхронный шаг: строго по одной лапе с короткой паузой между стартами
        const best = candidates[0];
        best.leg.stepping = true;
        best.leg.stepProgress = 0;
        best.leg.startX = best.leg.footX;
        best.leg.startY = best.leg.footY;
        best.leg.goalX = best.ideal.x;
        best.leg.goalY = best.ideal.y;
        this.stepStaggerTimer = randomBetween(0.08, 0.16);
      }
    }

    // Лёгкий крен и подтягивание тяжёлого корпуса в такт шагам
    let swayTarget = 0;
    let pullTarget = 0;
    if (!isFlying && (speedMag > 1.0 || this.turnRateActual > 0.25)) {
      for (let i = 0; i < this.legs.length; i += 1) {
        if (this.legs[i].stepping) {
          const lift = Math.sin(this.legs[i].stepProgress * Math.PI);
          swayTarget -= this.legConfigs[i].side * lift * 1.1;
          pullTarget += lift * 0.7;
        }
      }
    }
    this.bodySwayOffset = lerp(this.bodySwayOffset, swayTarget, Math.min(1, dt * 8));
    this.bodyPullOffset = lerp(this.bodyPullOffset, pullTarget, Math.min(1, dt * 8));
  }

  getCornerWebSafeRadius(gentleSpider) {
    const cw = gentleSpider?.cornerWeb;
    if (!gentleSpider || gentleSpider.exitComplete || !cw || (cw.progress ?? 0) <= 0.1) {
      return 0;
    }
    const growth = clamp(cw.progress ?? 1, 0, 1);
    const activeReach = (cw.reach ?? 215) * (0.2 + 0.8 * growth);
    return activeReach + 30;
  }

  keepOutsideCornerWeb(gentleSpider, boundsWidth = 1280, boundsHeight = 720) {
    if (this.cleanupSweepMode) return;
    const safeRadius = this.getCornerWebSafeRadius(gentleSpider);
    if (safeRadius <= 0) return;

    const cw = gentleSpider.cornerWeb;
    const ox = cw.x ?? 0;
    const oy = cw.y ?? 0;
    const dx = this.x - ox;
    const dy = this.y - oy;
    const dist = Math.hypot(dx, dy);

    if (dist < safeRadius) {
      const w = Math.max(240, boundsWidth || 1280);
      const h = Math.max(240, boundsHeight || 720);
      const nx = dist > 0.001 ? dx / dist : Math.cos(Math.PI * 0.25);
      const ny = dist > 0.001 ? dy / dist : Math.sin(Math.PI * 0.25);
      this.x = clamp(ox + nx * safeRadius, this.margin, w - this.margin);
      this.y = clamp(oy + ny * safeRadius, this.margin, heightSafe(h, 18));
      this.heading = Math.atan2(ny, nx);

      // Если точка пролёта попала в домашнюю паутину — смещаем цель наружу
      if (Math.hypot(this.passThroughX - ox, this.passThroughY - oy) < safeRadius) {
        this.passThroughX = clamp(ox + nx * (safeRadius + 24), this.margin + 20, w - this.margin - 20);
        this.passThroughY = clamp(oy + ny * (safeRadius + 24), this.margin + 20, h - 60);
      }
    }
  }

  // Мягкое разведение жуков, чтобы они не толпились в куче при входе, выходе и прогулке
  applyPeerAvoidance(dt, w, h, context = {}, allowEdge = false) {
    const peers = context.stagBeetles;
    if (!Array.isArray(peers) || peers.length < 2) return;

    const minDist = 42 * this.scale;
    let pushX = 0;
    let pushY = 0;

    for (let i = 0; i < peers.length; i += 1) {
      const other = peers[i];
      if (!other || other === this || other.exitComplete) continue;
      if (other.state === 'wing_rush' || other.state === 'return_bottom') continue;

      const dx = this.x - other.x;
      const dy = this.y - other.y;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        const nx = dist > 0.01 ? dx / dist : (this.y >= other.y ? 0.5 : -0.5);
        const ny = dist > 0.01 ? dy / dist : (this.x >= other.x ? 0.85 : -0.85);
        const strength = (minDist - dist) / minDist;
        pushX += nx * strength;
        pushY += ny * strength;
      }
    }

    const mag = Math.hypot(pushX, pushY);
    if (mag > 0.01) {
      const speed = 28 * Math.min(1, mag);
      const minX = allowEdge ? -160 : this.margin;
      const maxX = allowEdge ? w + 120 : w - this.margin;
      const minY = this.margin;
      const maxY = heightSafe(h, 18);
      this.x = clamp(this.x + (pushX / mag) * speed * dt, minX, maxX);
      this.y = clamp(this.y + (pushY / mag) * speed * dt, minY, maxY);
    }
  }

  // Триггер: если паук подошёл близко, жук может начать его пугать
  tryTriggerSpiderThreat(dt, context = {}) {
    if (this.threatCooldown > 0) return false;
    const allowedStates =
      this.state === 'idle' ||
      this.state === 'crawl_bottom' ||
      this.state === 'exiting_hide' ||
      (this.state === 'entering_hide' && this.y < (context.boundsHeight || 720) - 10);
    if (!allowedStates) return false;

    this.threatCheckTimer -= dt;
    if (this.threatCheckTimer > 0) return false;
    this.threatCheckTimer = randomBetween(0.25, 0.45);

    const triggerRadius = 210;
    const candidates = [];
    const gs = context.gentleSpider;
    if (gs && !gs.exitComplete && gs.state !== 'exiting' && gs.state !== 'brush_cleanup' && gs.state !== 'scared') {
      const d = Math.hypot(gs.x - this.x, gs.y - this.y);
      if (d <= triggerRadius) candidates.push({ spider: gs, dist: d });
    }
    const as = context.acidSpider;
    if (as && !as.exitComplete && as.state !== 'exiting' && as.state !== 'brush_cleanup') {
      const d = Math.hypot(as.x - this.x, as.y - this.y);
      if (d <= triggerRadius) candidates.push({ spider: as, dist: d });
    }

    if (candidates.length === 0) return false;
    candidates.sort((a, b) => a.dist - b.dist);

    if (Math.random() < 0.55) {
      this.threatTargetSpider = candidates[0].spider;
      this.state = 'threat_display';
      this.stateTimer = randomBetween(2.8, 4.2);
      this.threatPhase = 0;
      this.threatCooldown = randomBetween(18, 32);
      return true;
    }

    this.threatCooldown = randomBetween(3.5, 6.0);
    return false;
  }

  update(dt, _cursorX, _cursorY, boundsWidth = 1280, boundsHeight = 720, context = {}) {
    if (this.exitComplete) return;

    const w = Math.max(240, boundsWidth || context.boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || context.boundsHeight || 720);
    const oldX = this.x;
    const oldY = this.y;

    this.time += dt;
    this.stateTimer -= dt;
    if (this.passiveWebCooldown > 0) {
      this.passiveWebCooldown = Math.max(0, this.passiveWebCooldown - dt);
    }
    if (this.threatCooldown > 0) {
      this.threatCooldown = Math.max(0, this.threatCooldown - dt);
    }

    const isThreatening = this.state === 'threat_display';
    this.threatBlend = lerp(this.threatBlend, isThreatening ? 1.0 : 0.0, Math.min(1, dt * (isThreatening ? 3.8 : 2.2)));
    if (isThreatening) {
      this.threatPhase += dt * 4.2;
    } else {
      this.threatRollOffset = lerp(this.threatRollOffset, 0, Math.min(1, dt * 6.0));
    }

    const isAirborne = this.state === 'wing_rush' || this.state === 'return_bottom' || this.state === 'cleanup_exit_fly';
    const isWingsActive = this.state === 'wing_open' || isAirborne;

    // Плавная пульсация яркости рогов при раскрытии крыльев и в полёте
    if (isWingsActive) {
      this.hornPulseStrength = lerp(this.hornPulseStrength, 1.0, Math.min(1, dt * 4.0));
      this.hornPulsePhase += dt * 4.4;
      this.wingFlutterPhase += dt * (isAirborne ? 38.0 : 24.0);
    } else {
      this.hornPulseStrength = lerp(this.hornPulseStrength, 0.0, Math.min(1, dt * 2.2));
      this.hornPulsePhase += dt * 1.1;
    }

    // Двухступенчатое раскрытие и складывание:
    // при взлёте сначала расходятся надкрылья, затем расправляются перепончатые крылья;
    // при посадке сначала прячутся перепончатые крылья, затем смыкаются надкрылья
    const elytraTarget = isWingsActive ? 1.0 : (this.wingsOpenBlend > 0.12 ? 0.85 : 0.0);
    this.elytraOpenBlend = lerp(this.elytraOpenBlend, elytraTarget, Math.min(1, dt * (isWingsActive ? 6.5 : 5.0)));

    const wingsTarget = (isWingsActive && this.elytraOpenBlend > 0.55) ? 1.0 : 0.0;
    this.wingsOpenBlend = lerp(this.wingsOpenBlend, wingsTarget, Math.min(1, dt * (isWingsActive ? 7.0 : 6.5)));

    this.flightHeight = lerp(this.flightHeight, isAirborne ? 1.0 : 0.0, Math.min(1, dt * (isAirborne ? 4.5 : 5.5)));
    if (!isAirborne) {
      this.flightBank = lerp(this.flightBank, 0, Math.min(1, dt * 6.0));
    }
    this.brightenBlend = lerp(this.brightenBlend, this.brightenTarget, Math.min(1, dt * (this.brightenTarget > this.brightenBlend ? 3.5 : 1.4)));

    const isHidden = this.state === 'edge_hide';
    this.hideBlend = lerp(this.hideBlend, isHidden ? 1.0 : 0.0, Math.min(1, dt * 1.8));
    // Медленное, плавно нарастающее и спадающее «дыхание» света в маскировке
    this.hidePulsePhase += dt * (isHidden ? 0.85 : 0.45);
    // В маскировке лёгкое шевеление рогов немного усиливается
    this.hornSwayPhase += dt * (isHidden ? 1.85 : 0.95);

    // Если жук в маскировке и рядом кружат светлячки — зажигаем мягкий огонёк между рогами в их цвет
    let beaconTargetStrength = 0;
    if (isHidden && Array.isArray(context.fireflies) && context.fireflies.length > 0) {
      const hornPos = this.getHornWorldPos();
      let sinSum = 0;
      let cosSum = 0;
      let nearCount = 0;
      for (let i = 0; i < context.fireflies.length; i += 1) {
        const f = context.fireflies[i];
        if (!f || f.isHidden || f.isConsumed || f.exitComplete) continue;
        const dist = Math.hypot((f.x ?? 0) - hornPos.x, (f.y ?? 0) - hornPos.y);
        if (f.hornBeaconTarget === this || dist <= 135) {
          const rad = ((f.hue ?? 55) * Math.PI) / 180;
          sinSum += Math.sin(rad);
          cosSum += Math.cos(rad);
          nearCount += 1;
        }
      }
      if (nearCount > 0) {
        beaconTargetStrength = clamp(0.45 + nearCount * 0.22, 0, 1);
        const avgHue = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
        this.beaconGlowHue = lerpHue(this.beaconGlowHue, avgHue, Math.min(1, dt * 3.0));
      }
    }
    this.beaconGlowStrength = lerp(
      this.beaconGlowStrength,
      beaconTargetStrength,
      Math.min(1, dt * (beaconTargetStrength > this.beaconGlowStrength ? 2.4 : 3.2))
    );

    // Плавные переходы цвета в рогах: при ходьбе быстрее, в покое медленнее
    const isWalking = this.isEntering || this.isExiting || this.state === 'crawl_bottom' || this.state === 'passive_web_crawl';
    const colorShiftRate = isWalking ? 0.36 : (isWingsActive ? 0.28 : 0.08);
    for (let i = 0; i < this.hornColorFlows.length; i += 1) {
      const flow = this.hornColorFlows[i];
      flow.blend += dt * colorShiftRate * flow.speedFactor;
      if (flow.blend >= 1) {
        flow.blend -= 1;
        flow.fromIdx = flow.toIdx;
        let pick = Math.floor(Math.random() * HORN_PALETTES.length);
        if (pick === flow.fromIdx) {
          pick = (pick + 1) % HORN_PALETTES.length;
        }
        flow.toIdx = pick;
      }
    }

    if (this.isEntering) {
      const dist = this.moveToward(this.targetX, this.targetY, 34, dt, w, h, 3.0, true);
      this.applyPeerAvoidance(dt, w, h, context, true);
      if (dist <= 10) {
        this.isEntering = false;
        this.state = 'idle';
        this.stateTimer = randomBetween(3.0, 6.0);
      }
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateLegPhysics(dt, speedMag, false);
      return;
    }

    if (this.isExiting) {
      const dist = this.moveToward(this.exitTargetX ?? -68, this.exitTargetY ?? h - 32, 42, dt, w, h, 3.5, true);
      this.applyPeerAvoidance(dt, w, h, context, true);
      const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
      this.updateLegPhysics(dt, speedMag, false);
      if (dist <= 10 || this.x < -54) {
        this.isExiting = false;
        this.exitComplete = true;
      }
      return;
    }

    if (this.state === 'wing_align') {
      // 1. Остановка и точный разворот лапами на намеченную паутину
      const prevHeading = this.heading;
      const aimX = this.flightTargetWeb ? this.flightTargetWeb.x : this.passThroughX;
      const aimY = this.flightTargetWeb ? this.flightTargetWeb.y : this.passThroughY;
      const targetAngle = Math.atan2(aimY - this.y, aimX - this.x);
      const diff = normalizeAngle(targetAngle - this.heading);
      this.heading = normalizeAngle(this.heading + diff * Math.min(1, dt * 5.0));
      this.turnRateActual = dt > 0 ? Math.abs(normalizeAngle(this.heading - prevHeading)) / dt : 0;

      if (Math.abs(diff) < 0.1 || this.stateTimer <= 0) {
        this.turnRateActual = 0;
        this.state = 'wing_open';
        this.stateTimer = 0.72;
      }
    } else if (this.state === 'wing_open') {
      // 2. Анимация раскрытия надкрылий и перепончатых крыльев перед отрывом
      this.turnRateActual = 0;
      if ((this.wingsOpenBlend >= 0.92 && this.stateTimer <= 0.25) || this.stateTimer <= 0) {
        this.flightSpeed = 105;
        this.state = 'wing_rush';
        this.stateTimer = 9.0;
      }
    } else if (this.state === 'wing_rush') {
      const aimX = this.flightTargetWeb && !this.webClearedInFlight ? this.flightTargetWeb.x : this.passThroughX;
      const aimY = this.flightTargetWeb && !this.webClearedInFlight ? this.flightTargetWeb.y : this.passThroughY;
      const rushSpeed = this.exitAfterCleanup ? 335 : 205;
      const rushTurn = this.exitAfterCleanup ? 3.5 : 2.15;
      const dist = this.flySteer(aimX, aimY, rushSpeed, dt, w, h, rushTurn);

      // Сносим все паутины, попадающие на путь жука
      this.clearWebsOnPath(context, 0.85);

      // Если текущая паутина снесена (или точка пролёта достигнута) — плавно переходим на следующую в очереди
      const finishedCurrent = this.flightTargetWeb
        ? (this.webClearedInFlight && dist <= 56) || dist <= 26
        : dist <= 34;

      if (finishedCurrent) {
        if (this.flightWebQueue.length > 0) {
          const nextWeb = this.flightWebQueue.shift();
          this.setFlightTargetWeb(nextWeb, w, h);
          this.stateTimer = Math.max(this.stateTimer, 5.5);
        } else if (this.exitAfterCleanup) {
          this.flightTargetWeb = null;
          this.exitTargetX = -90;
          this.exitTargetY = h + 45;
          this.state = 'cleanup_exit_fly';
          this.stateTimer = 8.0;
        } else {
          this.flightTargetWeb = null;
          this.pickBottomTarget(w, h);
          this.state = 'return_bottom';
          this.stateTimer = 8.0;
        }
      } else if (this.stateTimer <= 0) {
        this.flightWebQueue = [];
        this.flightTargetWeb = null;
        if (this.exitAfterCleanup) {
          this.exitTargetX = -90;
          this.exitTargetY = h + 45;
          this.state = 'cleanup_exit_fly';
          this.stateTimer = 8.0;
        } else {
          this.pickBottomTarget(w, h);
          this.state = 'return_bottom';
          this.stateTimer = 8.0;
        }
      }
    } else if (this.state === 'cleanup_exit_fly') {
      const dist = this.flySteer(this.exitTargetX ?? -90, this.exitTargetY ?? (h + 45), 365, dt, w, h, 6.5, true);
      this.clearWebsOnPath(context, 0.8);
      if (this.x < -54 || this.y > h + 54 || dist <= 16 || this.stateTimer <= 0) {
        this.cleanupSweepMode = false;
        this.exitAfterCleanup = false;
        this.isExiting = false;
        this.exitComplete = true;
      }
    } else if (this.state === 'return_bottom') {
      const distToLanding = Math.hypot(this.targetX - this.x, this.targetY - this.y);
      const approachSpeed = distToLanding < 120 ? lerp(95, 165, distToLanding / 120) : 165;
      const dist = this.flySteer(this.targetX, this.targetY, approachSpeed, dt, w, h, 2.5);

      // Сносим все паутины, попавшиеся и на обратном пути
      this.clearWebsOnPath(context, 0.8);

      if (dist <= 24 || this.stateTimer <= 0) {
        this.flightSpeed = 0;
        this.state = 'wing_fold';
        this.stateTimer = 0.75;
        this.snapLegs();
      }
    } else if (this.state === 'wing_fold') {
      // Плавное складывание крыльев и смыкание надкрылий после посадки
      this.turnRateActual = 0;
      if ((this.elytraOpenBlend <= 0.06 && this.wingsOpenBlend <= 0.06) || this.stateTimer <= 0) {
        this.cleanupSweepMode = false;
        this.exitAfterCleanup = false;
        this.brightenTarget = 0.0;
        this.state = 'idle';
        this.stateTimer = randomBetween(4.0, 8.0);
      }
    } else if (this.state === 'passive_web_crawl') {
      // Редкое медленное проползание по паутине пешком
      const dist = this.moveToward(this.targetX, this.targetY, 22, dt, w, h, 2.6, false);
      if (this.flightTargetWeb && dist <= Math.max(28, (this.flightTargetWeb.radius ?? 85) * 0.55)) {
        this.destroyWebAndFreeTrapped(this.flightTargetWeb, context);
        this.flightTargetWeb = null;
        this.pickBottomTarget(w, h);
        this.state = 'crawl_bottom';
        this.stateTimer = 8.0;
      } else if (this.stateTimer <= 0) {
        this.flightTargetWeb = null;
        this.pickBottomTarget(w, h);
        this.state = 'crawl_bottom';
        this.stateTimer = 6.0;
      }
    } else if (this.state === 'entering_hide') {
      if (this.tryTriggerSpiderThreat(dt, context)) {
        // Если паук подошёл, пока жук ещё на экране — прерываем заход в укрытие и пугаем его
      } else {
      // Подползаем к точке у нижней грани, разворачиваемся головой вверх и медленно пятимся задом под панель
      const hideY = h + 15 * this.scale;
      const distX = Math.abs(this.x - this.hideTargetX);
      if (distX > 14 && this.y < h - 18) {
        this.moveToward(this.hideTargetX, Math.max(80, h - 34), 20, dt, w, h, 2.6, false);
      } else {
        // 1. Сначала спокойно разворачиваемся головой строго вверх (-PI/2)
        const prevHeading = this.heading;
        const diff = normalizeAngle(-Math.PI * 0.5 - this.heading);
        this.heading = normalizeAngle(this.heading + diff * Math.min(1, dt * 3.2));
        this.turnRateActual = dt > 0 ? Math.abs(normalizeAngle(this.heading - prevHeading)) / dt : 0;

        // 2. Только после разворота начинаем равномерно пятиться задом, шаг за шагом
        if (Math.abs(diff) < 0.14) {
          const backSpeed = 15; // спокойная постоянная скорость — без рывка и телепорта
          this.y = Math.min(hideY, this.y + backSpeed * dt);
          if (this.y >= hideY - 0.5) {
            this.y = hideY;
            this.heading = -Math.PI * 0.5;
            this.turnRateActual = 0;
            this.state = 'edge_hide';
            this.stateTimer = randomBetween(180.0, 240.0); // 3–4 минуты в засаде
          }
        }
      }
      }
    } else if (this.state === 'edge_hide') {
      // Маскировка за гранью: наружу торчат только медленно пульсирующие рога
      this.turnRateActual = 0;
      this.heading = -Math.PI * 0.5;
      if (this.stateTimer <= 0) {
        this.pendingFlightAfterHide = false;
        this.targetX = clamp(this.x, this.margin, w - this.margin);
        this.targetY = Math.max(80, h - randomBetween(34, 48));
        this.state = 'exiting_hide';
        this.stateTimer = 4.0;
      }
    } else if (this.state === 'exiting_hide') {
      // Тяжело вылезаем обратно из-за нижней грани на экран
      const dist = this.moveToward(this.targetX, this.targetY, 24, dt, w, h, 3.0, true);
      if (dist <= 8 || this.stateTimer <= 0) {
        if (this.pendingFlightAfterHide) {
          this.pendingFlightAfterHide = false;
          this.state = 'wing_align';
          this.stateTimer = 1.6;
        } else {
          this.chooseNextAutonomousState(w, h, context);
        }
      }
    } else if (this.state === 'threat_display') {
      // Угрожающая стойка: разворот к пауку и перекаты корпуса с ноги на ногу
      const target = this.threatTargetSpider;
      const targetValid = Boolean(target && !target.exitComplete && Math.hypot(target.x - this.x, target.y - this.y) <= 260);
      if (targetValid) {
        const prevHeading = this.heading;
        const desired = Math.atan2(target.y - this.y, target.x - this.x);
        const diff = normalizeAngle(desired - this.heading);
        this.heading = normalizeAngle(this.heading + diff * Math.min(1, dt * 5.2));
        this.turnRateActual = dt > 0 ? Math.abs(normalizeAngle(this.heading - prevHeading)) / dt : 0;
      } else {
        this.turnRateActual = 0;
      }

      // Весомое перекатывание тела с одной стороны на другую (лапы упёрты в поверхность)
      const swayWave = Math.sin(this.threatPhase * 1.15);
      this.bodySwayOffset = lerp(this.bodySwayOffset, swayWave * 3.4, Math.min(1, dt * 10));
      this.bodyPullOffset = lerp(this.bodyPullOffset, Math.abs(swayWave) * -1.4 + 1.2, Math.min(1, dt * 10));
      this.threatRollOffset = lerp(this.threatRollOffset, swayWave * 0.14, Math.min(1, dt * 10));

      if (!targetValid || this.stateTimer <= 0) {
        this.threatTargetSpider = null;
        this.state = 'idle';
        this.stateTimer = randomBetween(2.5, 5.0);
      }
    } else if (this.state === 'crawl_bottom') {
      if (!this.tryTriggerSpiderThreat(dt, context)) {
        const dist = this.moveToward(this.targetX, this.targetY, 18, dt, w, h, 2.4, false);
        if (dist <= 10 || this.stateTimer <= 0) {
          this.chooseNextAutonomousState(w, h, context);
        }
      }
    } else {
      // 'idle' — спокойное ожидание у нижней грани
      this.turnRateActual = 0;
      if (!this.tryTriggerSpiderThreat(dt, context) && this.stateTimer <= 0) {
        this.chooseNextAutonomousState(w, h, context);
      }
    }

    if (!isAirborne && this.state !== 'edge_hide' && this.state !== 'entering_hide') {
      this.applyPeerAvoidance(dt, w, h, context, false);
    }
    if (this.state === 'crawl_bottom' || this.state === 'passive_web_crawl') {
      this.clearWebsOnPath(context, 0.7);
    }
    this.keepOutsideCornerWeb(context.gentleSpider, w, h);

    const speedMag = dt > 0 ? Math.hypot(this.x - oldX, this.y - oldY) / dt : 0;
    this.updateLegPhysics(dt, speedMag, isAirborne);
  }

  draw(ctx, _options = {}) {
    if (this.exitComplete) return;

    const br = clamp(this.brightenBlend, 0, 1);
    const eOpen = clamp(this.elytraOpenBlend, 0, 1);
    const wOpen = clamp(this.wingsOpenBlend, 0, 1);
    // Плавная пульсация яркости рогов: в полёте — бодрее, в маскировке — медленная, глубокая и насыщенная
    const pulseWave = 0.5 + 0.5 * Math.sin(this.hornPulsePhase);
    const hideWave = Math.pow(0.5 + 0.5 * Math.sin(this.hidePulsePhase), 1.6);
    const hideBoost = clamp(this.hideBlend, 0, 1) * hideWave;
    const hornBoost = Math.max(this.hornPulseStrength * pulseWave, hideBoost * 1.25);
    const hideSatBoost = hideBoost * 24;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. 6 лап с выраженным сгибанием в суставах (6 пакетных вызовов вместо 36)
    const legCount = this.legConfigs.length;
    for (let i = 0; i < legCount; i += 1) {
      const cfg = this.legConfigs[i];
      const leg = this.legs[i];
      const hip = this.localToWorld(cfg.hipX, cfg.hipY, this.x, this.y, this.heading);
      const fx = leg.footX;
      const fy = leg.footY - leg.liftHeight;

      const liftFlex = leg.stepping ? Math.sin(leg.stepProgress * Math.PI) : 0;
      const ankleX = lerp(fx, hip.x, 0.14 + liftFlex * 0.08);
      const ankleY = lerp(fy, hip.y, 0.14 + liftFlex * 0.08) - liftFlex * 2.2 * this.scale;

      const bendSign = cfg.side * cfg.bendDir;
      const joint = solveJoint(
        hip.x,
        hip.y,
        ankleX,
        ankleY,
        cfg.seg1 * this.scale,
        cfg.seg2 * 0.86 * this.scale,
        bendSign
      );

      const p = _stagLegPts[i];
      p.hx = hip.x;
      p.hy = hip.y;
      p.jx = joint.jointX;
      p.jy = joint.jointY;
      p.ax = ankleX;
      p.ay = ankleY;
      p.fx = fx;
      p.fy = fy;
      p.ang = Math.atan2(fy - ankleY, fx - ankleX);
    }

    // Бедро (все 6 лап)
    ctx.strokeStyle = hslToString(215, 8, lerp(5, 12, br));
    ctx.lineWidth = 2.3 * this.scale;
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _stagLegPts[i];
      ctx.moveTo(p.hx, p.hy);
      ctx.lineTo(p.jx, p.jy);
    }
    ctx.stroke();

    // Голень (все 6 лап)
    ctx.lineWidth = 1.55 * this.scale;
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _stagLegPts[i];
      ctx.moveTo(p.jx, p.jy);
      ctx.lineTo(p.ax, p.ay);
    }
    ctx.stroke();

    // Суставные узлы (все 6 лап)
    const jointR = 1.35 * this.scale;
    ctx.fillStyle = hslToString(215, 10, lerp(9, 17, br));
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _stagLegPts[i];
      ctx.moveTo(p.jx + jointR, p.jy);
      ctx.arc(p.jx, p.jy, jointR, 0, Math.PI * 2);
    }
    ctx.fill();

    // Тарзус (все 6 лап)
    ctx.strokeStyle = hslToString(215, 8, lerp(6, 13, br));
    ctx.lineWidth = 1.05 * this.scale;
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _stagLegPts[i];
      ctx.moveTo(p.ax, p.ay);
      ctx.lineTo(p.fx, p.fy);
    }
    ctx.stroke();

    // Рельеф по бедру и голени (все 6 лап)
    ctx.strokeStyle = hslToString(215, 9, lerp(13, 21, br));
    ctx.lineWidth = 0.72 * this.scale;
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _stagLegPts[i];
      ctx.moveTo(p.hx, p.hy);
      ctx.lineTo(p.jx, p.jy);
      ctx.lineTo(p.ax, p.ay);
    }
    ctx.stroke();

    // Коготки (все 6 лап)
    const clawLen = 2.1 * this.scale;
    ctx.strokeStyle = hslToString(215, 8, lerp(4, 10, br));
    ctx.lineWidth = 0.75 * this.scale;
    ctx.beginPath();
    for (let i = 0; i < legCount; i += 1) {
      const p = _stagLegPts[i];
      ctx.moveTo(p.fx, p.fy);
      ctx.lineTo(p.fx + Math.cos(p.ang - 0.48) * clawLen, p.fy + Math.sin(p.ang - 0.48) * clawLen);
      ctx.moveTo(p.fx, p.fy);
      ctx.lineTo(p.fx + Math.cos(p.ang + 0.48) * clawLen, p.fy + Math.sin(p.ang + 0.48) * clawLen);
    }
    ctx.stroke();

    // 2. Корпус, крылья и кристаллические рога в локальных координатах (+Y вперёд)
    const bankSquash = 1 - Math.abs(this.flightBank || 0) * 0.14;
    ctx.translate(this.x, this.y);
    ctx.rotate(this.heading - Math.PI * 0.5 + (this.threatRollOffset || 0));
    ctx.scale(this.scale * bankSquash, this.scale);
    ctx.translate(this.bodySwayOffset, this.bodyPullOffset);

    const brKey = Math.round(br * 25);
    if (this._brGradKey !== brKey || !this._bodyGrad) {
      const bodyGrad = ctx.createLinearGradient(0, -21, 0, 3);
      bodyGrad.addColorStop(0.0, hslToString(278, 56, lerp(26, 38, br)));
      bodyGrad.addColorStop(0.32, hslToString(196, 68, lerp(30, 44, br)));
      bodyGrad.addColorStop(0.65, hslToString(142, 58, lerp(28, 42, br)));
      bodyGrad.addColorStop(1.0, hslToString(36, 72, lerp(34, 48, br)));

      const makeElytraGrad = (side) => {
        const g = ctx.createLinearGradient(0, -22, side * 10, 1);
        g.addColorStop(0.0, hslToString(215, 8, lerp(3, 8, br)));
        g.addColorStop(0.45, hslToString(215, 9, lerp(7, 14, br)));
        g.addColorStop(0.85, hslToString(210, 10, lerp(10, 18, br)));
        g.addColorStop(1.0, hslToString(215, 8, lerp(4, 9, br)));
        return g;
      };

      const pronotumGrad = ctx.createLinearGradient(0, 1.5, 0, 10.5);
      pronotumGrad.addColorStop(0.0, hslToString(215, 8, lerp(3, 8, br)));
      pronotumGrad.addColorStop(0.55, hslToString(212, 10, lerp(9, 17, br)));
      pronotumGrad.addColorStop(1.0, hslToString(215, 8, lerp(4, 9, br)));

      const headGrad = ctx.createLinearGradient(0, 9, 0, 17);
      headGrad.addColorStop(0.0, hslToString(215, 8, lerp(4, 10, br)));
      headGrad.addColorStop(1.0, hslToString(212, 10, lerp(8, 16, br)));

      this._bodyGrad = bodyGrad;
      this._elytraGradL = makeElytraGrad(-1);
      this._elytraGradR = makeElytraGrad(1);
      this._pronotumGrad = pronotumGrad;
      this._headGrad = headGrad;
      this._brGradKey = brKey;
    }

    // 2.1. Разноцветная переливчатая спинка под крыльями (семечкообразная)
    ctx.fillStyle = this._bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, 2.4);
    ctx.bezierCurveTo(9.4, 2.0, 9.8, -6.2, 6.2, -14.2);
    ctx.quadraticCurveTo(3.0, -20.2, 0, -21.8);
    ctx.quadraticCurveTo(-3.0, -20.2, -6.2, -14.2);
    ctx.bezierCurveTo(-9.8, -6.2, -9.4, 2.0, 0, 2.4);
    ctx.closePath();
    ctx.fill();

    // Полосы сегментов разноцветной спинки (видны при раскрытии надкрылий)
    if (eOpen > 0.05) {
      const segYs = [-2.0, -5.8, -9.6, -13.4, -16.8];
      const segWs = [8.2, 7.6, 6.3, 4.6, 2.8];
      const segHues = [42, 148, 194, 245, 292];
      for (let s = 0; s < segYs.length; s += 1) {
        ctx.strokeStyle = `rgba(10, 12, 16, ${(0.55 * eOpen).toFixed(3)})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-segWs[s], segYs[s]);
        ctx.quadraticCurveTo(0, segYs[s] - 1.4, segWs[s], segYs[s]);
        ctx.stroke();

        ctx.strokeStyle = hslToString(segHues[s], 72, 62, 0.42 * eOpen);
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(-segWs[s] * 0.82, segYs[s] + 0.8);
        ctx.quadraticCurveTo(0, segYs[s] - 0.5, segWs[s] * 0.82, segYs[s] + 0.8);
        ctx.stroke();
      }
    }

    // 2.15. Внутренние перепончатые крылья: НАД спинкой и ПОД хитиновыми надкрыльями, в дымчато-графитовой палитре
    if (wOpen > 0.03) {
      const flutter = Math.sin(this.wingFlutterPhase) * 0.16 * wOpen;
      const span = lerp(0.28, 1.0, wOpen);
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 3.0, 1.2);
        ctx.rotate(side * (lerp(-1.15, 0.24, wOpen) + flutter));

        // Дымчато-графитовая мембрана с лёгким бирюзово-янтарным отливом в тон спинке и рогам
        const wingGrad = ctx.createLinearGradient(0, 0, side * 34 * span, -8 * span);
        wingGrad.addColorStop(0.0, `rgba(28, 34, 42, ${(0.52 * wOpen).toFixed(3)})`);
        wingGrad.addColorStop(0.55, `rgba(74, 96, 102, ${(0.36 * wOpen).toFixed(3)})`);
        wingGrad.addColorStop(1.0, `rgba(148, 134, 110, ${(0.24 * wOpen).toFixed(3)})`);

        ctx.fillStyle = wingGrad;
        ctx.strokeStyle = `rgba(34, 40, 48, ${(0.68 * wOpen).toFixed(3)})`;
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(side * 12 * span, 4.5 * span, side * 28 * span, 2.0 * span, side * 34 * span, -5.5 * span);
        ctx.bezierCurveTo(side * 31 * span, -12.0 * span, side * 18 * span, -14.5 * span, side * 7 * span, -9.5 * span);
        ctx.quadraticCurveTo(side * 2 * span, -5.0 * span, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Тёмные графитовые прожилки
        ctx.strokeStyle = `rgba(22, 26, 32, ${(0.58 * wOpen).toFixed(3)})`;
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(side * 1.5, -0.5);
        ctx.quadraticCurveTo(side * 16 * span, 1.8 * span, side * 31 * span, -5.2 * span);
        ctx.moveTo(side * 4 * span, -2.0 * span);
        ctx.quadraticCurveTo(side * 15 * span, -5.0 * span, side * 24 * span, -9.8 * span);
        ctx.moveTo(side * 5 * span, -4.5 * span);
        ctx.quadraticCurveTo(side * 11 * span, -9.2 * span, side * 16 * span, -11.6 * span);
        ctx.stroke();

        ctx.restore();
      }
    }

    // 2.2. Основное тело — парные семечкообразные хитиновые надкрылья (чёрно-тёмно-серые, шире раскрываются в полёте)
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * (0.6 + eOpen * 1.9), 2.4);
      ctx.rotate(side * (eOpen * 1.32));

      ctx.fillStyle = side < 0 ? this._elytraGradL : this._elytraGradR;
      ctx.strokeStyle = hslToString(215, 8, lerp(2, 7, br), 0.92);
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      // Широкие плечи у шеи и плавное семечкообразное сужение к заду
      ctx.bezierCurveTo(side * 8.8, 0.3, side * 11.4, -3.6, side * 8.4, -11.6);
      ctx.bezierCurveTo(side * 6.2, -17.4, side * 2.6, -21.2, 0, -22.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Фактура древесной коры: продольные чёрные бороздки
      ctx.strokeStyle = hslToString(215, 8, lerp(2, 5, br), 0.65);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(side * 2.4, -1.2);
      ctx.quadraticCurveTo(side * 3.2, -7.2, side * 1.4, -15.2);
      ctx.moveTo(side * 5.6, -2.0);
      ctx.quadraticCurveTo(side * 6.8, -8.2, side * 3.6, -17.2);
      ctx.moveTo(side * 8.2, -4.4);
      ctx.quadraticCurveTo(side * 8.2, -9.2, side * 5.2, -14.2);
      ctx.stroke();

      // Приглушённые тёмно-серые гребни коры
      ctx.strokeStyle = hslToString(210, 8, lerp(16, 26, br), 0.3);
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(side * 3.4, -1.8);
      ctx.quadraticCurveTo(side * 4.2, -7.8, side * 2.2, -16.0);
      ctx.moveTo(side * 6.6, -3.2);
      ctx.quadraticCurveTo(side * 7.2, -8.6, side * 4.2, -15.8);
      ctx.stroke();

      // Небольшие шипы по внешнему краю семечкообразного надкрылья
      ctx.fillStyle = hslToString(215, 8, lerp(4, 9, br));
      for (const sp of ELYTRA_SPIKES) {
        ctx.beginPath();
        ctx.moveTo(side * (sp.x - 0.5), sp.y + 1.0);
        ctx.lineTo(side * (sp.x + sp.dx), sp.y + sp.dy);
        ctx.lineTo(side * (sp.x - 0.4), sp.y - 1.1);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }

    // Маленький треугольный щиток (скутеллум) на стыке надкрылий
    ctx.fillStyle = hslToString(215, 8, lerp(4, 10, br));
    ctx.beginPath();
    ctx.moveTo(-2.1, 2.3);
    ctx.lineTo(2.1, 2.3);
    ctx.lineTo(0, -0.8);
    ctx.closePath();
    ctx.fill();

    // 2.3. Переходный хитиновый панцирь (переднеспинка): чёрно-тёмно-серый графит, кора и боковые шипы
    ctx.fillStyle = this._pronotumGrad;
    ctx.strokeStyle = hslToString(215, 8, lerp(2, 7, br), 0.92);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-6.8, 2.4);
    ctx.quadraticCurveTo(-8.8, 6.2, -7.4, 9.6);
    ctx.quadraticCurveTo(0, 10.6, 7.4, 9.6);
    ctx.quadraticCurveTo(8.8, 6.2, 6.8, 2.4);
    ctx.quadraticCurveTo(0, 1.5, -6.8, 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Бороздки коры на переднеспинке
    ctx.strokeStyle = hslToString(215, 8, lerp(2, 5, br), 0.6);
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(-3.4, 2.8);
    ctx.quadraticCurveTo(-4.0, 6.0, -3.1, 9.2);
    ctx.moveTo(0, 2.4);
    ctx.lineTo(0, 9.6);
    ctx.moveTo(3.4, 2.8);
    ctx.quadraticCurveTo(4.0, 6.0, 3.1, 9.2);
    ctx.stroke();

    // Небольшие боковые шипы на переднеспинке
    ctx.fillStyle = hslToString(215, 8, lerp(4, 9, br));
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 7.6, 4.4);
      ctx.lineTo(side * 10.1, 5.6);
      ctx.lineTo(side * 7.8, 6.8);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(side * 7.4, 7.4);
      ctx.lineTo(side * 9.5, 8.5);
      ctx.lineTo(side * 7.2, 9.2);
      ctx.closePath();
      ctx.fill();
    }

    // 2.4. Широкая трапециевидная голова с «щеками»
    ctx.fillStyle = this._headGrad;
    ctx.strokeStyle = hslToString(215, 8, lerp(2, 7, br), 0.9);
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-6.4, 9.5);
    ctx.quadraticCurveTo(-8.8, 12.2, -8.2, 15.6);
    ctx.quadraticCurveTo(-4.2, 16.8, 0, 16.0);
    ctx.quadraticCurveTo(4.2, 16.8, 8.2, 15.6);
    ctx.quadraticCurveTo(8.8, 12.2, 6.4, 9.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 2.5. Коленчатые усики с гребешками по внешним сторонам рогов
    const antSway = Math.sin(this.time * 1.8 + this.antennaPhase) * 0.9;
    ctx.strokeStyle = hslToString(215, 8, lerp(7, 15, br));
    ctx.lineWidth = 1.05;
    for (const side of [-1, 1]) {
      const baseX = side * 7.6;
      const baseY = 14.8;
      const kneeX = side * 12.4;
      const kneeY = 17.6 + antSway * 0.35;
      const tipX = side * 16.2;
      const tipY = 19.6 + antSway;

      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.lineTo(kneeX, kneeY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      // Гребешки на конце усика
      ctx.lineWidth = 0.75;
      for (let t = 0; t < 3; t += 1) {
        const f = 0.62 + t * 0.16;
        const gx = lerp(kneeX, tipX, f);
        const gy = lerp(kneeY, tipY, f);
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + side * 0.8, gy + 1.8);
        ctx.stroke();
      }
      ctx.lineWidth = 1.05;
    }

    // 2.6. Маленькая мордочка со щупиками строго между основаниями рогов
    ctx.fillStyle = hslToString(24, 18, lerp(11, 20, br));
    ctx.beginPath();
    ctx.ellipse(0, 16.5, 2.1, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = hslToString(26, 20, lerp(15, 25, br));
    ctx.lineWidth = 0.8;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 1.1, 17.1);
      ctx.quadraticCurveTo(side * 2.4, 19.2, side * 1.6, 21.2);
      ctx.stroke();
    }

    // 2.7. Увесистые гранёные кристаллические рога (жвалы)
    const hv = this.hornVariant;
    for (let i = 0; i < 2; i += 1) {
      const side = i === 0 ? -1 : 1;
      const flow = this.hornColorFlows[i];
      const fromPal = HORN_PALETTES[flow.fromIdx];
      const toPal = HORN_PALETTES[flow.toIdx];
      const t = flow.blend * flow.blend * (3 - 2 * flow.blend); // плавный smoothstep

      const thr = clamp(this.threatBlend, 0, 1);
      let baseHue = lerpHue(fromPal.hue, toPal.hue, t);
      let baseSat = lerp(fromPal.sat, toPal.sat, t);
      let baseLit = lerp(fromPal.lit, toPal.lit, t);

      // Кончик рога чуть опережает основание по переходу — создаёт живой перелив внутри кристалла
      const tipT = clamp(t * 0.65 + 0.35, 0, 1);
      let tipHue = lerpHue(fromPal.hue, toPal.hue, tipT);
      let tipSat = lerp(fromPal.sat, toPal.sat, tipT);
      let tipLit = lerp(fromPal.lit, toPal.lit, tipT);

      // При запугивании паука рога наливаются глубоким красно-бурым оттенком
      if (thr > 0.01) {
        baseHue = lerpHue(baseHue, 6, thr);
        baseSat = lerp(baseSat, 66, thr);
        baseLit = lerp(baseLit, 32, thr);
        tipHue = lerpHue(tipHue, 10, thr);
        tipSat = lerp(tipSat, 76, thr);
        tipLit = lerp(tipLit, 46, thr);
      }

      // Резкое щёлканье рогами: широкое разведение -> быстрый захлоп
      const snapCycle = (this.threatPhase * 1.1) % 1;
      const snapWave = snapCycle < 0.68
        ? lerp(-0.14, 0.24, snapCycle / 0.68)
        : lerp(0.24, -0.16, (snapCycle - 0.68) / 0.32);
      const snapFlash = thr > 0.1 && snapCycle > 0.68 ? 10 * thr : 0;

      const litMain = clamp(baseLit + br * 8 + hornBoost * 18 + snapFlash * 0.5, 22, 66);
      const litEdge = clamp(litMain - 24, 6, 26); // тёмный корень рога у головы
      const litTip = clamp(tipLit + br * 10 + hornBoost * 24 + 18 + snapFlash, 42, 86); // светлые концы
      const satMain = clamp(baseSat + hideSatBoost, 10, 84);
      const satTip = clamp(tipSat + hideSatBoost + 6, 12, 90);
      const alpha = clamp(0.76 + hornBoost * 0.22 + thr * 0.16, 0.7, 0.98);

      const sp = hv.spread;
      const ln = hv.length;
      const ts = hv.toothShift;
      const ti = hv.tipInward;

      // Лёгкое сведение/разведение рогов в покое/маскировке + резкие щелчки при угрозе
      const jawAmp = lerp(0.025, 0.11, clamp(this.hideBlend, 0, 1));
      const normalJaw = side * Math.sin(this.hornSwayPhase + i * 0.35) * jawAmp;
      const threatJaw = side * snapWave;
      const jawAngle = lerp(normalJaw, threatJaw, thr);

      ctx.save();
      ctx.translate(side * 4.6, 15.4);
      ctx.rotate(jawAngle);

      const hornKey = `${Math.round(baseHue / 3)}_${Math.round(tipHue / 3)}_${Math.round(satMain / 4)}_${Math.round(litMain / 3)}_${Math.round(litTip / 3)}_${Math.round(alpha * 25)}`;
      if (flow._hornKey !== hornKey || !flow._hornGrad) {
        const hornGrad = ctx.createLinearGradient(0, 0, side * 3 * sp, 25 * ln);
        hornGrad.addColorStop(0.0, hslToString(baseHue, clamp(satMain - 8, 8, 70), litEdge, alpha));
        hornGrad.addColorStop(0.48, hslToString(baseHue, satMain + 4, litMain, alpha));
        hornGrad.addColorStop(1.0, hslToString(tipHue, satTip, litTip, alpha));
        flow._hornGrad = hornGrad;
        flow._hornKey = hornKey;
      }

      ctx.fillStyle = flow._hornGrad;
      ctx.beginPath();
      ctx.moveTo(-side * 1.4, 0);
      // Внешняя массивная дуга с утолщением к верхней части и концам
      ctx.lineTo(side * 6.0 * sp, 4.4 * ln);
      ctx.lineTo(side * 9.6 * sp, 13.0 * ln);
      ctx.lineTo(side * 9.4 * sp, 21.8 * ln);
      // Острый хищный кончик массивного рога
      ctx.lineTo(side * (3.2 + ti) * sp, 28.4 * ln);
      // Внутренняя сторона с увесистыми зубцами
      ctx.lineTo(side * 4.6 * sp, 20.4 * ln);
      ctx.lineTo(side * 1.2 * sp, (17.6 + ts * 0.5) * ln); // массивный верхний зубец
      ctx.lineTo(side * 4.4 * sp, 14.8 * ln);
      ctx.lineTo(side * 0.6 * sp, (11.6 + ts) * ln);       // главный внутренний зубец
      ctx.lineTo(side * 3.4 * sp, 8.4 * ln);
      ctx.lineTo(side * 0.2, 3.2 * ln);
      ctx.closePath();
      ctx.fill();

      // Внутренняя тёмная грань кристалла (добавляет объём и глубину)
      ctx.fillStyle = hslToString(baseHue, clamp(satMain - 6, 8, 70), clamp(litEdge - 8, 6, 36), 0.44);
      ctx.beginPath();
      ctx.moveTo(-side * 1.2, 0.4);
      ctx.lineTo(side * 6.6 * sp, 13.2 * ln);
      ctx.lineTo(side * 4.4 * sp, 14.8 * ln);
      ctx.lineTo(side * 0.6 * sp, (11.6 + ts) * ln);
      ctx.lineTo(side * 3.4 * sp, 8.4 * ln);
      ctx.lineTo(side * 0.2, 3.2 * ln);
      ctx.closePath();
      ctx.fill();

      // Светлая нижне-боковая кристаллическая грань
      ctx.fillStyle = hslToString(tipHue, clamp(satTip + 8, 12, 88), clamp(litTip + 8, 34, 84), 0.34 + hornBoost * 0.22);
      ctx.beginPath();
      ctx.moveTo(side * 1.2, 1.8);
      ctx.lineTo(side * 6.0 * sp, 4.4 * ln);
      ctx.lineTo(side * 9.6 * sp, 13.0 * ln);
      ctx.lineTo(side * 6.8 * sp, 13.4 * ln);
      ctx.closePath();
      ctx.fill();

      // Широкая светлая верхняя грань к острому кончику рога
      ctx.fillStyle = hslToString(tipHue, clamp(satTip + 6, 12, 86), clamp(litTip + 14, 40, 88), 0.34 + hornBoost * 0.24);
      ctx.beginPath();
      ctx.moveTo(side * 6.8 * sp, 13.4 * ln);
      ctx.lineTo(side * 9.6 * sp, 13.0 * ln);
      ctx.lineTo(side * 9.4 * sp, 21.8 * ln);
      ctx.lineTo(side * (3.2 + ti) * sp, 28.4 * ln);
      ctx.lineTo(side * 5.8 * sp, 20.6 * ln);
      ctx.closePath();
      ctx.fill();

      // Главный хребет и боковые рёбра кристаллической фактуры
      ctx.strokeStyle = hslToString(tipHue, satTip, clamp(litMain + 18, 38, 84), 0.68 + hornBoost * 0.28);
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(side * 1.2, 1.6);
      ctx.lineTo(side * 6.8 * sp, 13.4 * ln);
      ctx.lineTo(side * 5.8 * sp, 20.6 * ln);
      ctx.lineTo(side * (3.2 + ti) * sp, 28.4 * ln);
      ctx.stroke();

      // Косые переломы граней к зубцам и острой вершине
      ctx.strokeStyle = hslToString(tipHue, satTip, clamp(litMain + 14, 34, 80), 0.48 + hornBoost * 0.2);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(side * 6.8 * sp, 13.4 * ln);
      ctx.lineTo(side * 9.6 * sp, 13.0 * ln);
      ctx.moveTo(side * 6.8 * sp, 13.4 * ln);
      ctx.lineTo(side * 0.6 * sp, (11.6 + ts) * ln);
      ctx.moveTo(side * 5.8 * sp, 20.6 * ln);
      ctx.lineTo(side * 1.2 * sp, (17.6 + ts * 0.5) * ln);
      ctx.moveTo(side * 5.8 * sp, 20.6 * ln);
      ctx.lineTo(side * 9.4 * sp, 21.8 * ln);
      ctx.stroke();

      // Чёткий тёмный контур рога для выразительности на любом фоне
      ctx.strokeStyle = hslToString(baseHue, clamp(satMain - 10, 6, 45), clamp(litEdge - 10, 4, 22), 0.72);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-side * 1.4, 0);
      ctx.lineTo(side * 6.0 * sp, 4.4 * ln);
      ctx.lineTo(side * 9.6 * sp, 13.0 * ln);
      ctx.lineTo(side * 9.4 * sp, 21.8 * ln);
      ctx.lineTo(side * (3.2 + ti) * sp, 28.4 * ln);
      ctx.stroke();

      ctx.restore();
    }

    // 2.8. Небольшое мягкое свечение между рогами в цвет подлетевших светлячков (в маскировке)
    if (this.beaconGlowStrength > 0.02) {
      const sprite = getGlowSprite(this.beaconGlowHue);
      if (sprite) {
        const pulse = 0.78 + 0.22 * Math.sin(this.hidePulsePhase);
        const glowR = (13.5 + 3.5 * pulse) * (0.65 + 0.35 * this.beaconGlowStrength);
        ctx.save();
        ctx.globalAlpha = clamp(this.beaconGlowStrength * (0.42 + 0.26 * pulse), 0, 0.72);
        ctx.drawImage(sprite, -glowR, 26.5 - glowR, glowR * 2, glowR * 2);
        ctx.restore();
      }
    }

    ctx.restore();
  }
}

module.exports = StagBeetle;