const {
  clamp,
  randomBetween,
  lerp,
  normalizeAngle
} = require('./utils.js');

const TWO_PI = Math.PI * 2;
const FIRST_SPAWN_MIN = 45;     // первое появление после старта (45–75 сек)
const FIRST_SPAWN_MAX = 75;
const SPAWN_COOLDOWN_MIN = 180; // повторный спавн (3–4 минуты)
const SPAWN_COOLDOWN_MAX = 240;
const MAX_BLACK_POLLEN = 28;

let echoAuraSprite = null;

function getEchoAuraSprite() {
  if (echoAuraSprite || typeof document === 'undefined') return echoAuraSprite;
  const size = 64;
  const half = size * 0.5;
  const r = half - 4;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const sctx = canvas.getContext('2d');
  const grad = sctx.createRadialGradient(half, half, 2, half, half, r);
  grad.addColorStop(0.0, 'rgba(6, 6, 12, 0.52)');
  grad.addColorStop(0.48, 'rgba(10, 10, 18, 0.22)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  sctx.fillStyle = grad;
  sctx.beginPath();
  sctx.arc(half, half, r, 0, TWO_PI);
  sctx.fill();
  echoAuraSprite = canvas;
  return echoAuraSprite;
}

class EchoMoth {
  constructor(boundsWidth = 1280, boundsHeight = 720) {
    this.id = 'echo_moth';
    this.margin = 44;
    this.size = 15.2; // немного крупнее обычной моли (9.8–12.2)
    this.hitRadius = 30;

    this.x = -9999;
    this.y = -9999;
    this.angle = 0;
    this.baseSpeed = 54;
    this.speed = this.baseSpeed;
    this.wingPhase = randomBetween(0, TWO_PI);
    this.wingFold = 0;
    this.emergeProgress = 0;
    this.turnTimer = randomBetween(0.5, 1.3);

    // 'cooldown' | 'entering' | 'roam' | 'diving' | 'in_hole' | 'emerging' | 'conducted' | 'dark_flash' | 'exiting'
    this.state = 'cooldown';
    this.spawnCooldown = randomBetween(FIRST_SPAWN_MIN, FIRST_SPAWN_MAX);
    this.lifeTimer = 0;
    this.opacity = 0;
    this.scaleAnim = 1;
    this.exitTargetX = null;
    this.exitTargetY = null;

    // Ныряние в дыры
    this.holeCooldown = randomBetween(6, 11);
    this.targetHole = null;
    this.holeTimer = 0;

    // Раздражение паутин и пролётное окрашивание друз
    this.webPulseCooldown = 0;
    this.crystalTintCooldown = 0;

    // Чёрная пыльца (фиксированный лимит MAX_BLACK_POLLEN)
    this.pollen = [];
    this.pollenTimer = 0;

    // Внешние хуки для Регента (Шаг 3) и финала (Шаг 4)
    this.mantisConduct = null;
    this.darkFlashTimer = 0;
    this.darkFlashCenterX = boundsWidth * 0.5;
    this.darkFlashCenterY = boundsHeight * 0.5;
    this.darkFlashRadius = 0;
    this.darkFlashTriggered = false;
  }

  isActive() {
    return this.state !== 'cooldown';
  }

  isVisibleForFollowers() {
    return (
      this.state === 'entering' ||
      this.state === 'roam' ||
      this.state === 'diving' ||
      this.state === 'emerging' ||
      this.state === 'conducted'
    );
  }

  isPointNear(px, py) {
    if (!this.isVisibleForFollowers() || this.opacity <= 0.12) return false;
    const dx = px - this.x;
    if (Math.abs(dx) > this.hitRadius) return false;
    const dy = py - this.y;
    if (Math.abs(dy) > this.hitRadius) return false;
    return dx * dx + dy * dy <= this.hitRadius * this.hitRadius;
  }

  onClickedWithoutMantis() {
    if (!this.isVisibleForFollowers()) return;
    this.spawnBlackPollen(12, 1.35);
    this.angle = normalizeAngle(this.angle + randomBetween(-0.9, 0.9));
  }

  tintNearbyCrystals(dt, stickInsects) {
    if (this.crystalTintCooldown > 0) {
      this.crystalTintCooldown = Math.max(0, this.crystalTintCooldown - dt);
      return;
    }
    if (!Array.isArray(stickInsects) || stickInsects.length === 0) return;

    const maxR = 135;
    const maxRSq = maxR * maxR;
    for (let i = 0; i < stickInsects.length; i += 1) {
      const st = stickInsects[i];
      if (!st || st.exitComplete || st.isEntering || st.isExiting) continue;
      let cx = st.x;
      let cy = st.y;
      if (typeof st.getCrystalClusterWorldCenter === 'function') {
        const clPos = st.getCrystalClusterWorldCenter();
        if (clPos) {
          cx = clPos.x;
          cy = clPos.y;
        }
      }
      const dx = this.x - cx;
      if (Math.abs(dx) > maxR) continue;
      const dy = this.y - cy;
      if (Math.abs(dy) > maxR) continue;
      if (dx * dx + dy * dy <= maxRSq) {
        if (typeof st.applyResonanceTone === 'function') {
          st.applyResonanceTone(255, 14, 10, randomBetween(8, 13), {
            mode: 'echo_pass',
            maxGlow: 0.34,
            spreadDeg: 4,
            partialCount: 2
          });
        }
        this.crystalTintCooldown = 2.2;
        break;
      }
    }
  }

  finishCycle(nextCooldown = null) {
    this.state = 'cooldown';
    this.spawnCooldown = typeof nextCooldown === 'number'
      ? nextCooldown
      : randomBetween(SPAWN_COOLDOWN_MIN, SPAWN_COOLDOWN_MAX);
    this.lifeTimer = 0;
    this.opacity = 0;
    this.scaleAnim = 1;
    this.wingFold = 0;
    this.emergeProgress = 0;
    this.targetHole = null;
    this.holeTimer = 0;
    this.mantisConduct = null;
    this.exitTargetX = null;
    this.exitTargetY = null;
    this.darkFlashRadius = 0;
    this.darkFlashTriggered = false;
    this.x = -9999;
    this.y = -9999;
  }

  // Плавный уход за правую грань экрана (как у обычной моли)
  beginExitToEdge(boundsWidth = 1280, boundsHeight = 720) {
    if (!this.isActive() || this.state === 'exiting') return;
    if (this.state === 'in_hole' || this.opacity <= 0.02 || (this.state === 'dark_flash' && this.darkFlashTriggered)) {
      this.finishCycle();
      return;
    }

    const w = Math.max(220, boundsWidth || 1280);
    const h = Math.max(220, boundsHeight || 720);
    const safeH = Math.max(this.margin + 20, h - this.margin);

    this.targetHole = null;
    this.holeTimer = 0;
    this.mantisConduct = null;
    this.darkFlashRadius = 0;
    this.darkFlashTriggered = false;
    this.state = 'exiting';
    this.opacity = Math.max(this.opacity, 0.35);
    this.exitTargetX = w + 52;
    this.exitTargetY = clamp(this.y + randomBetween(-65, 65), this.margin, safeH);
  }

  // Перехват кнопкой «Листик» в момент нырка
  onLeafClearPressed() {
    if (this.state === 'diving' || this.state === 'in_hole') {
      this.finishCycle();
      return true;
    }
    return false;
  }

  // Захват Эхо-моли на тёмное дирижирование Регентом (кольца вокруг него)
  startConductedByMantis(mantis, duration = 7.0) {
    if (!mantis || !this.isActive() || this.state === 'in_hole' || this.state === 'dark_flash') {
      return false;
    }
    this.targetHole = null;
    this.scaleAnim = 1;
    this.opacity = Math.max(this.opacity, 0.72);
    this.state = 'conducted';
    this.mantisConduct = {
      mantis,
      orbitAngle: Math.atan2(this.y - mantis.y, this.x - mantis.x),
      orbitRadius: randomBetween(48, 66),
      orbitSpeed: randomBetween(2.3, 2.9),
      orbitDir: Math.random() < 0.5 ? 1 : -1,
      timeout: duration + 2.5
    };
    return true;
  }

  // Освобождение после дирижирования: отправка в случайную дыру или в свободный полёт
  releaseFromMantisConduct(targetHole = null) {
    this.mantisConduct = null;
    if (this.state !== 'conducted') return;
    if (targetHole && !targetHole.healing) {
      this.targetHole = targetHole;
      this.state = 'diving';
    } else {
      this.targetHole = null;
      this.holeCooldown = randomBetween(6, 12);
      this.state = 'roam';
    }
  }

  // Ликвидация светлой магией Регента (> 6 светлячков) или Живым созвездием
  liquidateByLight() {
    if (!this.isActive()) return;
    this.spawnBlackPollen(12, 1.45);
    this.finishCycle();
  }

  // Финал «Вспышка тьмы»: спираль к центру, сгусток тьмы и окрашивание друз в чёрный
  startDarkFlash(w, h) {
    this.targetHole = null;
    this.mantisConduct = null;
    this.wingFold = 0;
    this.state = 'dark_flash';
    this.darkFlashTimer = 2.4;
    const minX = this.margin + 40;
    const maxX = Math.max(minX + 20, w - this.margin - 40);
    const minY = this.margin + 40;
    const maxY = Math.max(minY + 20, h - this.margin - 40);
    const centerDir = this.angle + Math.PI * 0.5;
    this.darkFlashCenterX = clamp(this.x + Math.cos(centerDir) * 58, minX, maxX);
    this.darkFlashCenterY = clamp(this.y + Math.sin(centerDir) * 58, minY, maxY);
    this.darkFlashStartRadius = Math.max(12, Math.hypot(this.x - this.darkFlashCenterX, this.y - this.darkFlashCenterY));
    this.darkFlashAngle = Math.atan2(this.y - this.darkFlashCenterY, this.x - this.darkFlashCenterX);
    this.darkFlashRadius = 0;
    this.darkFlashTriggered = false;
  }

  tintCrystalsDark(stickInsects) {
    if (!Array.isArray(stickInsects) || stickInsects.length === 0) return;
    for (let i = 0; i < stickInsects.length; i += 1) {
      const st = stickInsects[i];
      if (!st || st.exitComplete || st.isEntering || st.isExiting) continue;
      if (typeof st.applyResonanceTone === 'function') {
        st.applyResonanceTone(255, 14, 10, randomBetween(14, 20), {
          mode: 'dark_flash',
          maxGlow: 0.38,
          spreadDeg: 4
        });
      }
    }
  }

  tintStagHornsDark(stagBeetles) {
    if (!Array.isArray(stagBeetles) || stagBeetles.length === 0) return;
    for (let i = 0; i < stagBeetles.length; i += 1) {
      const b = stagBeetles[i];
      if (!b || b.exitComplete || b.isEntering || b.isExiting) continue;
      if (typeof b.applyHornColorOverride === 'function') {
        b.applyHornColorOverride(276, randomBetween(14, 20), {
          source: 'dark_flash',
          sat: 26,
          lit: 8
        });
      }
    }
  }

  spawnFromHole(hole, w, h) {
    const safeW = Math.max(this.margin + 20, w - this.margin);
    const safeH = Math.max(this.margin + 20, h - this.margin);
    this.x = clamp(hole.x, this.margin, safeW);
    this.y = clamp(hole.y, this.margin, safeH);
    this.angle = randomBetween(0, TWO_PI);
    this.speed = this.baseSpeed;
    this.state = 'emerging';
    this.lifeTimer = randomBetween(46, 64);
    this.holeCooldown = randomBetween(8, 14);
    this.targetHole = null;
    this.mantisConduct = null;
    this.scaleAnim = 0.24;
    this.opacity = 0.12;
    this.wingFold = 1;
    this.emergeProgress = 0;
    this.spawnBlackPollen(5, 1.1);
  }

  spawnBlackPollen(count = 2, speedMul = 1.0) {
    const pollen = this.pollen;
    for (let i = 0; i < count; i += 1) {
      const ang = randomBetween(0, TWO_PI);
      const spd = randomBetween(10, 28) * speedMul;
      const px = this.x + randomBetween(-6, 6);
      const py = this.y + randomBetween(-6, 6);
      const vx = Math.cos(ang) * spd;
      const vy = Math.sin(ang) * spd + randomBetween(2, 10);
      const r = randomBetween(1.4, 2.8);
      const decay = randomBetween(0.42, 0.72);

      if (pollen.length >= MAX_BLACK_POLLEN) {
        // Перезаписываем самую «угасшую» частицу на месте — без shift() и новой аллокации
        let oldestIdx = 0;
        let minLife = pollen[0].life;
        for (let k = 1; k < pollen.length; k += 1) {
          if (pollen[k].life < minLife) {
            minLife = pollen[k].life;
            oldestIdx = k;
          }
        }
        const slot = pollen[oldestIdx];
        slot.x = px;
        slot.y = py;
        slot.vx = vx;
        slot.vy = vy;
        slot.r = r;
        slot.life = 1.0;
        slot.decay = decay;
      } else {
        pollen.push({
          x: px,
          y: py,
          vx,
          vy,
          r,
          life: 1.0,
          decay
        });
      }
    }
  }

  updatePollen(dt) {
    const pollen = this.pollen;
    if (pollen.length === 0) return;
    const drag = Math.pow(0.45, dt);
    for (let i = pollen.length - 1; i >= 0; i -= 1) {
      const p = pollen[i];
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= p.decay * dt;
      if (p.life <= 0) {
        const lastIdx = pollen.length - 1;
        if (i !== lastIdx) {
          pollen[i] = pollen[lastIdx];
        }
        pollen.pop();
      }
    }
  }

  pickRandomHole(damageMarks, excludeHole = null) {
    if (!Array.isArray(damageMarks) || damageMarks.length === 0) return null;
    let picked = null;
    let count = 0;
    for (let i = 0; i < damageMarks.length; i += 1) {
      const m = damageMarks[i];
      if (!m || m.isWatcherHole || m.healing || m === excludeHole) continue;
      if (typeof m.x !== 'number' || typeof m.y !== 'number') continue;
      count += 1;
      if (Math.random() < 1 / count) {
        picked = m;
      }
    }
    return picked;
  }

  stirWebsOnPath(dt, context = {}) {
    if (this.webPulseCooldown > 0) {
      this.webPulseCooldown = Math.max(0, this.webPulseCooldown - dt);
      return;
    }
    const webs = context.createdWebs;
    const pulses = context.webPulses;
    if (!Array.isArray(webs) || !Array.isArray(pulses) || webs.length === 0) return;

    for (let i = 0; i < webs.length; i += 1) {
      const w = webs[i];
      if (!w || typeof w.x !== 'number' || typeof w.y !== 'number') continue;
      const r = w.radius || 90;
      const dx = this.x - w.x;
      if (Math.abs(dx) > r) continue;
      const dy = this.y - w.y;
      if (Math.abs(dy) > r) continue;
      if (dx * dx + dy * dy <= r * r) {
        this.webPulseCooldown = 1.9;
        pulses.push({
          owner: w.owner || 'realistic_spider',
          webRef: w.ref || w,
          x: this.x,
          y: this.y,
          age: 0,
          duration: 1.45,
          handledBySpider: false
        });
        this.spawnBlackPollen(3, 1.15);
        break;
      }
    }
  }

  resize(width, height) {
    if (!this.isActive()) return;
    const w = Math.max(240, width || 1280);
    const h = Math.max(240, height || 720);
    if (this.state === 'exiting') {
      this.exitTargetX = w + 52;
      this.exitTargetY = clamp(this.exitTargetY ?? this.y, this.margin, h - this.margin);
      return;
    }
    if (this.state === 'dark_flash') {
      const minX = this.margin + 40;
      const maxX = Math.max(minX + 20, w - this.margin - 40);
      const minY = this.margin + 40;
      const maxY = Math.max(minY + 20, h - this.margin - 40);
      this.darkFlashCenterX = clamp(this.darkFlashCenterX, minX, maxX);
      this.darkFlashCenterY = clamp(this.darkFlashCenterY, minY, maxY);
    }
    if (this.state !== 'entering' && this.state !== 'in_hole') {
      this.x = clamp(this.x, this.margin, w - this.margin);
      this.y = clamp(this.y, this.margin, h - this.margin);
    }
  }

  update(dt, boundsWidth = 1280, boundsHeight = 720, context = {}) {
    this.updatePollen(dt);

    const w = Math.max(240, boundsWidth || context.boundsWidth || 1280);
    const h = Math.max(240, boundsHeight || context.boundsHeight || 720);
    const safeW = Math.max(this.margin + 20, w - this.margin);
    const safeH = Math.max(this.margin + 20, h - this.margin);

    if (this.state === 'cooldown') {
      const hasMoths = Array.isArray(context.moths) && context.moths.length > 0;
      if (!hasMoths) return;
      this.spawnCooldown = Math.max(0, this.spawnCooldown - dt);
      if (this.spawnCooldown <= 0) {
        const entryHole = this.pickRandomHole(context.damageMarks);
        if (entryHole) {
          this.spawnFromHole(entryHole, w, h);
        }
      }
      return;
    }

    this.wingPhase = (this.wingPhase + dt * 20) % (TWO_PI * 100);

    // Плавный уход за правую грань экрана (как у обычной моли)
    if (this.state === 'exiting') {
      const tx = this.exitTargetX ?? (w + 52);
      const ty = this.exitTargetY ?? this.y;
      const desired = Math.atan2(ty - this.y, tx - this.x);
      this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 6.5));
      this.wingFold = Math.max(0, this.wingFold - dt * 6.0);
      this.scaleAnim = lerp(this.scaleAnim, 1, Math.min(1, dt * 6));
      this.opacity = lerp(this.opacity, 0.76, Math.min(1, dt * 5));
      this.wingPhase = (this.wingPhase + dt * 8) % (TWO_PI * 100);

      const exitSpeed = Math.max(92, this.baseSpeed * 1.75);
      const flutterOffset = Math.sin(this.wingPhase * 0.45) * 0.18;
      this.x += Math.cos(this.angle + flutterOffset) * exitSpeed * dt;
      this.y = clamp(
        this.y + Math.sin(this.angle + flutterOffset) * exitSpeed * dt,
        this.margin * 0.5,
        h - this.margin * 0.5
      );

      this.pollenTimer -= dt;
      if (this.pollenTimer <= 0 && this.x < w + 8) {
        this.pollenTimer = randomBetween(0.2, 0.35);
        this.spawnBlackPollen(1, 0.8);
      }

      if (this.x > w + 36) {
        this.finishCycle();
      }
      return;
    }

    // «Живое созвездие» сжигает Эхо-моль только на финальной вспышке (climax), если она на экране
    const constEv = context.constellationEvent;
    if (constEv && constEv.phase === 'climax' && this.isVisibleForFollowers()) {
      this.liquidateByLight();
      return;
    }

    // Финал «Вспышка тьмы»: спираль к центру -> сгусток тьмы -> тёмная вспышка
    if (this.state === 'dark_flash') {
      this.darkFlashTimer -= dt;
      const progress = clamp(1 - this.darkFlashTimer / 2.4, 0, 1);

      if (progress < 0.62) {
        const spT = progress / 0.62;
        const r = lerp(this.darkFlashStartRadius || 58, 2, spT);
        this.darkFlashAngle = normalizeAngle((this.darkFlashAngle || 0) + dt * (5.2 + spT * 4.5));
        this.x = clamp(this.darkFlashCenterX + Math.cos(this.darkFlashAngle) * r, this.margin, safeW);
        this.y = clamp(this.darkFlashCenterY + Math.sin(this.darkFlashAngle) * r, this.margin, safeH);
        this.angle = normalizeAngle(this.darkFlashAngle + Math.PI * 0.5);
        this.scaleAnim = lerp(1.0, 0.22, spT);
        this.opacity = lerp(0.82, 0.35, spT);
        this.darkFlashRadius = lerp(12, 34, spT);
        if (Math.random() < dt * 16) {
          this.spawnBlackPollen(1, 0.7);
        }
      } else {
        const flashT = (progress - 0.62) / 0.38;
        this.x = this.darkFlashCenterX;
        this.y = this.darkFlashCenterY;
        this.opacity = 0;
        this.darkFlashRadius = lerp(34, 155, flashT);
        if (!this.darkFlashTriggered) {
          this.darkFlashTriggered = true;
          this.spawnBlackPollen(20, 1.75);
          this.tintCrystalsDark(context.stickInsects);
          this.tintStagHornsDark(context.stagBeetles);
        }
      }

      if (this.darkFlashTimer <= 0) {
        this.finishCycle();
      }
      return;
    }

    // Тёмное дирижирование Регентом: описывает кольца вокруг него, сохраняя шлейф чёрной пыльцы
    if (this.state === 'conducted') {
      const mc = this.mantisConduct;
      const mantis = mc ? mc.mantis : null;
      const mantisOk = Boolean(
        mantis &&
        !mantis.exitComplete &&
        !mantis.isEntering &&
        !mantis.isExiting &&
        (mantis.state === 'conduct_echo_gather' || mantis.state === 'conduct_echo_dispatch')
      );
      if (!mc || !mantisOk || (mc.timeout -= dt) <= 0) {
        this.releaseFromMantisConduct(null);
      } else {
        mc.orbitAngle = normalizeAngle(mc.orbitAngle + mc.orbitDir * mc.orbitSpeed * dt);
        const rMul = mantis.state === 'conduct_echo_dispatch' ? 0.78 : 1.0;
        const r = mc.orbitRadius * rMul;
        const gx = clamp(mantis.x + Math.cos(mc.orbitAngle) * r, this.margin, safeW);
        const gy = clamp(mantis.y + Math.sin(mc.orbitAngle) * r, this.margin, safeH);
        const dx = gx - this.x;
        const dy = gy - this.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 1.5) {
          const desired = Math.atan2(dy, dx);
          this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 6.8));
        }
        const spd = dist > 55 ? this.baseSpeed * 1.9 : this.baseSpeed * 1.3;
        this.x = clamp(this.x + Math.cos(this.angle) * spd * dt, this.margin, safeW);
        this.y = clamp(this.y + Math.sin(this.angle) * spd * dt, this.margin, safeH);
        this.opacity = lerp(this.opacity, 0.82, Math.min(1, dt * 4));
        this.scaleAnim = lerp(this.scaleAnim, 1, Math.min(1, dt * 5));
        this.wingFold = Math.max(0, this.wingFold - dt * 6.5);
        this.tintNearbyCrystals(dt, context.stickInsects);

        this.pollenTimer -= dt;
        if (this.pollenTimer <= 0) {
          this.pollenTimer = 0.14;
          this.spawnBlackPollen(2, 0.95);
        }
        return;
      }
    }

    // Общий таймер цикла -> финал «Вспышка тьмы»
    this.lifeTimer -= dt;
    if (this.lifeTimer <= 0 && this.state === 'roam') {
      this.startDarkFlash(w, h);
      return;
    }

    // Подлёт, посадка и уползание в дыру со сложенными крыльями
    if (this.state === 'diving') {
      const hole = this.targetHole;
      const holeValid = Boolean(
        hole &&
        !hole.healing &&
        Array.isArray(context.damageMarks) &&
        context.damageMarks.includes(hole)
      );
      if (!holeValid) {
        this.targetHole = null;
        this.state = 'roam';
        this.scaleAnim = 1;
        this.wingFold = 0;
        this.opacity = 0.76;
        return;
      }

      const dx = hole.x - this.x;
      const dy = hole.y - this.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const desired = Math.atan2(dy, dx);
      this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 6.5));

      const isCrawlingIn = dist < 44;
      if (isCrawlingIn) {
        this.wingFold = Math.min(1, this.wingFold + dt * 4.8);
      } else {
        this.wingFold = Math.max(0, this.wingFold - dt * 5.0);
      }

      const moveSpd = isCrawlingIn ? this.baseSpeed * 0.42 : this.baseSpeed * 1.35;
      this.x += Math.cos(this.angle) * Math.min(dist, moveSpd * dt);
      this.y += Math.sin(this.angle) * Math.min(dist, moveSpd * dt);
      if (!isCrawlingIn) {
        this.tintNearbyCrystals(dt, context.stickInsects);
      }

      if (dist < 22) {
        const k = clamp(dist / 22, 0.16, 1);
        this.scaleAnim = k;
        this.opacity = 0.76 * k;
      }
      if (dist <= 7) {
        this.state = 'in_hole';
        this.holeTimer = randomBetween(1.2, 2.2);
        this.opacity = 0;
        this.spawnBlackPollen(4, 0.9);
      }
      return;
    }

    // Внутри дыры: ждём и выползаем из другой дыры
    if (this.state === 'in_hole') {
      this.holeTimer -= dt;
      if (this.holeTimer <= 0) {
        const exitHole = this.pickRandomHole(context.damageMarks, this.targetHole) || this.targetHole;
        if (exitHole && !exitHole.healing && Array.isArray(context.damageMarks) && context.damageMarks.includes(exitHole)) {
          this.x = clamp(exitHole.x, this.margin, safeW);
          this.y = clamp(exitHole.y, this.margin, safeH);
        } else {
          // Если все дыры затянулись, пока Эхо-моль была внутри — не выныриваем из «пустого воздуха»
          this.finishCycle();
          return;
        }
        this.targetHole = null;
        this.angle = randomBetween(0, TWO_PI);
        this.scaleAnim = 0.24;
        this.opacity = 0.12;
        this.wingFold = 1;
        this.emergeProgress = 0;
        this.state = 'emerging';
        this.spawnBlackPollen(5, 1.1);
      }
      return;
    }

    // Выползание из дыры со сложенными крыльями -> раскрытие крыльев и взлёт
    if (this.state === 'emerging') {
      this.emergeProgress = Math.min(1, (this.emergeProgress || 0) + dt * 0.95);
      const crawlingOut = this.emergeProgress < 0.58;
      if (crawlingOut) {
        const cT = this.emergeProgress / 0.58;
        this.scaleAnim = lerp(0.24, 1.0, cT);
        this.opacity = lerp(0.12, 0.76, cT);
        this.wingFold = 1;
      } else {
        this.scaleAnim = 1;
        this.opacity = 0.76;
        this.wingFold = Math.max(0, this.wingFold - dt * 3.6);
      }
      const emergeSpd = crawlingOut ? this.baseSpeed * 0.38 : lerp(this.baseSpeed * 0.45, this.baseSpeed, (this.emergeProgress - 0.58) / 0.42);
      this.x = clamp(this.x + Math.cos(this.angle) * emergeSpd * dt, this.margin, safeW);
      this.y = clamp(this.y + Math.sin(this.angle) * emergeSpd * dt, this.margin, safeH);
      if (this.emergeProgress >= 1) {
        this.wingFold = 0;
        this.holeCooldown = randomBetween(9, 16);
        this.state = 'roam';
      }
      return;
    }

    // Свободный полёт ('roam')
    this.scaleAnim = lerp(this.scaleAnim, 1, Math.min(1, dt * 6));
    this.opacity = lerp(this.opacity, 0.76, Math.min(1, dt * 4));
    this.wingFold = Math.max(0, this.wingFold - dt * 5.5);

    // Мирная/хаотичная сцена для Эхо-моли
    const cozy = context.cozyScene;
    if (cozy && cozy.echoMoth === this) {
      if (cozy.type === 'quiet_echo_guest' || cozy.type === 'pollen_whisper') {
        const targetX = clamp(cozy.focusX + Math.cos(cozy.elapsed * 0.9) * 58, this.margin, safeW);
        const targetY = clamp(cozy.focusY - 26 + Math.sin(cozy.elapsed * 0.9) * 32, this.margin, safeH);
        const desired = Math.atan2(targetY - this.y, targetX - this.x);
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 3.4));
        const calmSpd = this.baseSpeed * 0.55;
        this.x = clamp(this.x + Math.cos(this.angle) * calmSpd * dt, this.margin, safeW);
        this.y = clamp(this.y + Math.sin(this.angle) * calmSpd * dt, this.margin, safeH);
        this.holeCooldown = Math.max(this.holeCooldown, 4.0);
        this.pollenTimer -= dt;
        if (this.pollenTimer <= 0) {
          this.pollenTimer = randomBetween(0.35, 0.55);
          this.spawnBlackPollen(1, 0.5);
        }
        return;
      }
      if (cozy.type === 'dark_conductor_ricochet' || cozy.type === 'web_labyrinth_train') {
        const tx = clamp(cozy.echoRicochetX, this.margin, safeW);
        const ty = clamp(cozy.echoRicochetY, this.margin, safeH);
        const dx = tx - this.x;
        const dy = ty - this.y;
        if (dx * dx + dy * dy < 900) {
          cozy.echoRicochetX = clamp(w - tx, this.margin + 30, safeW - 30);
          cozy.echoRicochetY = clamp(h - ty, this.margin + 30, safeH - 30);
        }
        const desired = Math.atan2(dy, dx);
        this.angle = normalizeAngle(this.angle + normalizeAngle(desired - this.angle) * Math.min(1, dt * 4.8));
        const fastSpd = cozy.type === 'dark_conductor_ricochet' ? this.baseSpeed * 1.5 : this.baseSpeed * 1.25;
        this.x = clamp(this.x + Math.cos(this.angle) * fastSpd * dt, this.margin, safeW);
        this.y = clamp(this.y + Math.sin(this.angle) * fastSpd * dt, this.margin, safeH);
        this.holeCooldown = Math.max(this.holeCooldown, 4.0);
        this.pollenTimer -= dt;
        if (this.pollenTimer <= 0) {
          this.pollenTimer = cozy.type === 'dark_conductor_ricochet' ? 0.09 : 0.14;
          this.spawnBlackPollen(cozy.type === 'dark_conductor_ricochet' ? 2 : 1, 1.3);
        }
        return;
      }
    }

    this.turnTimer -= dt;
    if (this.turnTimer <= 0) {
      this.angle = normalizeAngle(this.angle + randomBetween(-0.95, 0.95));
      this.turnTimer = randomBetween(0.45, 1.25);
    }

    const flutter = Math.sin(this.wingPhase * 0.4) * 0.26;
    this.x += Math.cos(this.angle + flutter) * this.baseSpeed * dt;
    this.y += Math.sin(this.angle + flutter) * this.baseSpeed * dt;

    if (this.x < this.margin) {
      this.x = this.margin;
      this.angle = Math.atan2(Math.sin(this.angle), Math.abs(Math.cos(this.angle)));
    } else if (this.x > safeW) {
      this.x = safeW;
      this.angle = Math.atan2(Math.sin(this.angle), -Math.abs(Math.cos(this.angle)));
    }
    if (this.y < this.margin) {
      this.y = this.margin;
      this.angle = Math.atan2(Math.abs(Math.sin(this.angle)), Math.cos(this.angle));
    } else if (this.y > safeH) {
      this.y = safeH;
      this.angle = Math.atan2(-Math.abs(Math.sin(this.angle)), Math.cos(this.angle));
    }

    // Шевелит паутины и раздражает пауков, а при пролёте рядом с друзами — окрашивает их в чёрный
    this.stirWebsOnPath(dt, context);
    this.tintNearbyCrystals(dt, context.stickInsects);

    // Чёрная пыльца в полёте
    this.pollenTimer -= dt;
    if (this.pollenTimer <= 0) {
      this.pollenTimer = randomBetween(0.18, 0.34);
      this.spawnBlackPollen(1, 0.85);
    }

    // Периодически ныряет в дыры
    this.holeCooldown -= dt;
    if (this.holeCooldown <= 0) {
      const hole = this.pickRandomHole(context.damageMarks);
      if (hole) {
        this.targetHole = hole;
        this.state = 'diving';
      } else {
        this.holeCooldown = randomBetween(5, 9);
      }
    }
  }

  draw(ctx) {
    // 1. Чёрная пыльца (в мировых координатах, даже если сама Эхо-моль уже в дыре)
    if (this.pollen.length > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(10, 10, 16, 0.88)';
      ctx.strokeStyle = 'rgba(54, 54, 68, 0.38)';
      ctx.lineWidth = 0.55;
      for (let i = 0; i < this.pollen.length; i += 1) {
        const p = this.pollen[i];
        const a = clamp(p.life, 0, 1);
        if (a <= 0.02) continue;
        ctx.globalAlpha = a * 0.82;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.45 + 0.55 * a), 0, TWO_PI);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Отрисовка свечения тьмы и финальной тёмной вспышки
    if (this.state === 'dark_flash' && this.darkFlashRadius > 1) {
      const progress = clamp(1 - this.darkFlashTimer / 2.4, 0, 1);
      const aura = getEchoAuraSprite();
      const flashAlpha = progress < 0.62
        ? clamp(progress / 0.62, 0, 1) * 0.85
        : Math.sin(((progress - 0.62) / 0.38) * Math.PI);
      ctx.save();
      if (aura && flashAlpha > 0.01) {
        const r = this.darkFlashRadius;
        ctx.globalAlpha = clamp(flashAlpha, 0, 1);
        ctx.drawImage(aura, this.darkFlashCenterX - r, this.darkFlashCenterY - r, r * 2, r * 2);
        // Плотный центр вспышки тьмы
        const coreR = r * 0.56;
        ctx.globalAlpha = clamp(flashAlpha * 0.95, 0, 1);
        ctx.drawImage(aura, this.darkFlashCenterX - coreR, this.darkFlashCenterY - coreR, coreR * 2, coreR * 2);
      }
      if (progress >= 0.62 && flashAlpha > 0.04) {
        ctx.strokeStyle = `rgba(12, 12, 22, ${(flashAlpha * 0.92).toFixed(3)})`;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(this.darkFlashCenterX, this.darkFlashCenterY, this.darkFlashRadius * 0.78, 0, TWO_PI);
        ctx.stroke();

        ctx.strokeStyle = `rgba(124, 118, 154, ${(flashAlpha * 0.58).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(this.darkFlashCenterX, this.darkFlashCenterY, this.darkFlashRadius * 0.96, 0, TWO_PI);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (!this.isActive() || this.opacity <= 0.01) return;

    const s = this.size * this.scaleAnim;
    const aura = getEchoAuraSprite();

    ctx.save();
    if (aura) {
      const auraR = s * 2.2;
      ctx.globalAlpha = this.opacity * 0.65;
      ctx.drawImage(aura, this.x - auraR, this.y - auraR, auraR * 2, auraR * 2);
    }

    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle - Math.PI * 0.5);
    ctx.globalAlpha = this.opacity;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const fold = clamp(this.wingFold || 0, 0, 1);
    const buzz = Math.sin(this.wingPhase * 2.8) * (1 - fold * 0.95);
    const buzzHind = Math.sin(this.wingPhase * 2.8 + 0.5) * (1 - fold * 0.95);

    // Полупрозрачные тёмные рваные крылья с призрачным контуром
    const fillDark = 'rgba(12, 12, 20, 0.54)';
    const strokeGhost = 'rgba(130, 134, 156, 0.42)';

    // Задние рваные крылья
    const hindSweep = 0.08 + fold * 1.04 + buzzHind * 0.18;
    const hindScaleX = 1 - fold * 0.46;
    for (let side = -1; side <= 1; side += 2) {
      ctx.save();
      ctx.translate(side * s * (0.14 * (1 - fold * 0.65)), s * 0.05);
      ctx.rotate(-side * hindSweep);
      ctx.scale(hindScaleX, 1);
      const hSpan = s * 1.22;
      ctx.fillStyle = fillDark;
      ctx.strokeStyle = strokeGhost;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.04);
      ctx.quadraticCurveTo(side * hSpan * 0.58, s * 0.02, side * hSpan, -s * 0.16);
      // Рваный внешний край заднего крыла
      ctx.lineTo(side * hSpan * 0.82, -s * 0.30);
      ctx.lineTo(side * hSpan * 0.94, -s * 0.46);
      ctx.lineTo(side * hSpan * 0.66, -s * 0.52);
      ctx.lineTo(side * hSpan * 0.72, -s * 0.68);
      ctx.lineTo(side * hSpan * 0.36, -s * 0.60);
      ctx.lineTo(side * hSpan * 0.14, -s * 0.66);
      ctx.lineTo(0, -s * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Передние рваные крылья
    const foreSweep = -0.08 + fold * 1.16 + buzz * 0.21;
    const foreSpanScale = 1 - fold * 0.18;
    for (let side = -1; side <= 1; side += 2) {
      ctx.save();
      ctx.translate(side * s * (0.15 * (1 - fold * 0.8)), s * 0.24);
      ctx.rotate(-side * foreSweep);
      const span = s * 1.96 * foreSpanScale;
      ctx.fillStyle = fillDark;
      ctx.strokeStyle = strokeGhost;
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.10);
      ctx.bezierCurveTo(side * span * 0.42, s * 0.34, side * span * 0.86, s * 0.38, side * span, s * 0.16);
      // Рваный внешний край переднего крыла (глубокие вырезы)
      ctx.lineTo(side * span * 0.84, s * 0.02);
      ctx.lineTo(side * span * 0.96, -s * 0.10);
      ctx.lineTo(side * span * 0.72, -s * 0.18);
      ctx.lineTo(side * span * 0.78, -s * 0.32);
      ctx.lineTo(side * span * 0.46, -s * 0.28);
      ctx.lineTo(side * span * 0.32, -s * 0.40);
      ctx.lineTo(0, -s * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Каплевидное тельце (округлая грудь спереди, плавное сужение к острому кончику брюшка)
    ctx.fillStyle = 'rgba(8, 8, 14, 0.80)';
    ctx.strokeStyle = strokeGhost;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.56);
    ctx.bezierCurveTo(-s * 0.34, s * 0.52, -s * 0.32, -s * 0.18, 0, -s * 1.12);
    ctx.bezierCurveTo(s * 0.32, -s * 0.18, s * 0.34, s * 0.52, 0, s * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Усики
    ctx.strokeStyle = 'rgba(120, 124, 146, 0.46)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-s * 0.08, s * 0.52);
    ctx.quadraticCurveTo(-s * 0.34, s * 0.82, -s * 0.66, s * 1.02);
    ctx.moveTo(s * 0.08, s * 0.52);
    ctx.quadraticCurveTo(s * 0.34, s * 0.82, s * 0.66, s * 1.02);
    ctx.stroke();

    ctx.restore();
  }
}

module.exports = EchoMoth;