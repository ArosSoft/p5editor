// Рыбалка на плоту — p5.js версия игры
// Управление: A / D или ← / → — движение плота, ПРОБЕЛ или клик — заброс и вываживание,
// B — магазин улучшений, 1–4 — быстрая покупка, Esc — закрыть магазин.

const W = 960;
const H = 540;
const WATER_Y = 150;       // линия поверхности воды
const PPM = 14;            // пикселей на метр глубины
const SEA_FLOOR_DEPTH = 405;

const FISH_TYPES = [
  { id: 'roach',    name: 'Плотва',            minDepth: 6,   maxDepth: 55,  value: 10,  speed: 1.3, size: 17, bodyTop: '#64748b', bodyBot: '#e2e8f0', fin: '#f87171', stripe: false, rare: false },
  { id: 'perch',    name: 'Окунь',             minDepth: 15,  maxDepth: 75,  value: 18,  speed: 1.6, size: 20, bodyTop: '#15803d', bodyBot: '#bef264', fin: '#fb923c', stripe: true,  rare: false },
  { id: 'pike',     name: 'Щука',              minDepth: 50,  maxDepth: 130, value: 38,  speed: 2.2, size: 29, bodyTop: '#14532d', bodyBot: '#86efac', fin: '#a3e635', stripe: true,  rare: false, long: true },
  { id: 'tuna',     name: 'Тунец',             minDepth: 85,  maxDepth: 170, value: 65,  speed: 2.7, size: 33, bodyTop: '#1e3a8a', bodyBot: '#93c5fd', fin: '#facc15', stripe: false, rare: false },
  { id: 'sword',    name: 'Рыба-меч',          minDepth: 140, maxDepth: 240, value: 120, speed: 3.1, size: 36, bodyTop: '#0369a1', bodyBot: '#bae6fd', fin: '#38bdf8', stripe: false, rare: true, sword: true },
  { id: 'goldfish', name: 'Золотой карп',      minDepth: 110, maxDepth: 230, value: 180, speed: 2.0, size: 25, bodyTop: '#d97706', bodyBot: '#fef08a', fin: '#fbbf24', stripe: false, rare: true, glow: true },
  { id: 'angler',   name: 'Удильщик',          minDepth: 220, maxDepth: 340, value: 260, speed: 1.5, size: 31, bodyTop: '#3b0764', bodyBot: '#7e22ce', fin: '#c084fc', stripe: false, rare: true, angler: true, glow: true },
  { id: 'squid',    name: 'Гигантский кальмар', minDepth: 280, maxDepth: 400, value: 440, speed: 2.4, size: 42, bodyTop: '#9f1239', bodyBot: '#fb7185', fin: '#fda4af', stripe: false, rare: true, squid: true, glow: true }
];

const UPGRADE_CONFIG = [
  {
    key: 'lineLength', name: 'Длина лески',
    desc: 'Позволяет опускать крючок глубже к редкой рыбе (+35 м за уровень)',
    baseCost: 30, mult: 1.65, maxLvl: 10,
    getValue: function (lvl) { return 45 + (lvl - 1) * 35; }
  },
  {
    key: 'reelSpeed', name: 'Скорость катушки',
    desc: 'Быстрее опускает и вытягивает леску с уловом',
    baseCost: 35, mult: 1.6, maxLvl: 10,
    getValue: function (lvl) { return 2.6 + (lvl - 1) * 0.55; }
  },
  {
    key: 'raftSpeed', name: 'Весло и парус',
    desc: 'Увеличивает скорость перемещения плота по волнам',
    baseCost: 25, mult: 1.55, maxLvl: 8,
    getValue: function (lvl) { return 3.0 + (lvl - 1) * 0.65; }
  },
  {
    key: 'baitPower', name: 'Ароматная наживка',
    desc: 'Увеличивает радиус привлечения рыбы и бонус к цене (+15% за уровень)',
    baseCost: 50, mult: 1.75, maxLvl: 8,
    getValue: function (lvl) { return 1 + (lvl - 1) * 0.15; }
  }
];

let state, raft, hook;
let fishes = [], bubbles = [], particles = [], clouds = [], gulls = [], shoals = [], seaweeds = [];
let waveTime = 0;
let worldTime = 0.65;   // начинаем с красивого солнечного дня
let cameraY = 0;
let shopOpen = false;
let shopCards = [];
let closeShopRect = null;
let toastText = '';
let toastColor = '#fbbf24';
let toastLife = 0;

function defaultState() {
  return {
    coins: 0,
    totalCatch: 0,
    upgrades: { lineLength: 1, reelSpeed: 1, raftSpeed: 1, baitPower: 1 },
    quest: null
  };
}

function setup() {
  createCanvas(W, H);
  textFont('sans-serif');
  loadGame();
  if (!state.quest) generateQuest();
  initWorld();
}

function initWorld() {
  raft = { x: W / 2, vx: 0, tilt: 0 };
  hook = { state: 'idle', depth: 0, x: raft.x + 56, caught: null, tick: 0 };
  cameraY = 0;
  waveTime = 0;

  clouds = [];
  for (let i = 0; i < 6; i++) {
    clouds.push({
      x: i * 220 + 40,
      y: 45 + random(75),
      speed: random(0.18, 0.4),
      scale: random(0.75, 1.3)
    });
  }

  gulls = [];
  for (let i = 0; i < 4; i++) {
    gulls.push({ x: random(W), y: random(55, 140), speed: random(1, 1.7), wingPhase: random(TWO_PI) });
  }

  shoals = [];
  for (let i = 0; i < 5; i++) {
    shoals.push({ x: random(W), depth: random(25, 165), dir: random() < 0.5 ? 1 : -1, speed: random(0.6, 1) });
  }

  seaweeds = [];
  for (let i = 0; i < floor(W / 65); i++) {
    seaweeds.push({
      x: i * 65 + random(30),
      height: random(70, 160),
      phase: random(TWO_PI),
      color: random() < 0.5 ? color(6, 95, 70) : color(15, 118, 110)
    });
  }

  bubbles = [];
  particles = [];
  fishes = [];
  for (let i = 0; i < 36; i++) {
    spawnFish();
    fishes[fishes.length - 1].x = random(W);
  }
}

function loadGame() {
  try {
    const raw = localStorage.getItem('p5FishingExampleV1');
    state = raw ? JSON.parse(raw) : defaultState();
    const base = defaultState();
    if (!state.upgrades) state.upgrades = base.upgrades;
    for (const key in base.upgrades) {
      if (!state.upgrades[key]) state.upgrades[key] = 1;
    }
    if (typeof state.coins !== 'number') state.coins = 0;
    if (typeof state.totalCatch !== 'number') state.totalCatch = 0;
  } catch (e) {
    state = defaultState();
  }
}

function saveGame() {
  try {
    localStorage.setItem('p5FishingExampleV1', JSON.stringify(state));
  } catch (e) {
    // В песочнице редактора localStorage может быть недоступен — просто продолжаем игру.
  }
}

function getUpgradeCost(cfg, lvl) {
  return floor(cfg.baseCost * Math.pow(cfg.mult, lvl - 1));
}

function generateQuest() {
  const maxDepth = UPGRADE_CONFIG[0].getValue(state.upgrades.lineLength);
  const available = FISH_TYPES.filter(function (f) { return f.minDepth <= maxDepth - 10; });
  const target = available[floor(random(available.length))] || FISH_TYPES[0];
  const count = target.rare ? floor(random(1, 3)) : floor(random(2, 4));
  const reward = round(target.value * count * 1.45);
  state.quest = { fishId: target.id, fishName: target.name, target: count, current: 0, reward: reward };
  saveGame();
  if (toastLife <= 0) showToast('Новый заказ: ' + target.name, '#38bdf8');
}

function showToast(text, col) {
  toastText = text;
  toastColor = col || '#fbbf24';
  toastLife = 130;
}

function spawnFish() {
  const depth = random(10, 395);
  const candidates = FISH_TYPES.filter(function (f) {
    return depth >= f.minDepth && depth <= f.maxDepth;
  });
  if (!candidates.length) return;
  const type = candidates[floor(random(candidates.length))];
  const dir = random() < 0.5 ? 1 : -1;
  const fish = Object.assign({}, type, {
    x: dir === 1 ? -70 : W + 70,
    depth: depth,
    dir: dir,
    swimPhase: random(TWO_PI),
    speedMod: random(0.85, 1.15)
  });
  fishes.push(fish);
}

function makeSplash(x, y, count, col) {
  for (let i = 0; i < count; i++) {
    particles.push({
      x: x, y: y,
      vx: random(-2.75, 2.75),
      vy: -random(1.2, 5.7),
      life: 1,
      size: random(2, 4.5),
      color: col
    });
  }
}

function getWaveY(x) {
  return WATER_Y
    + sin(x * 0.015 + waveTime) * 5
    + cos(x * 0.032 - waveTime * 1.3) * 2.5;
}

function isNight() {
  return (sin(worldTime) + 1) / 2 <= 0.35;
}

function draw() {
  update();
  drawScene();
  drawHud();
  if (shopOpen) drawShop();
  if (toastLife > 0) drawToast();
}

function update() {
  waveTime += 0.045;
  worldTime += 0.0006;

  const maxDepth = UPGRADE_CONFIG[0].getValue(state.upgrades.lineLength);
  const reelSpd = UPGRADE_CONFIG[1].getValue(state.upgrades.reelSpeed);
  const raftSpd = UPGRADE_CONFIG[2].getValue(state.upgrades.raftSpeed);
  const baitMult = UPGRADE_CONFIG[3].getValue(state.upgrades.baitPower);

  // Движение плота
  if (keyIsDown(65) || keyIsDown(LEFT_ARROW)) raft.vx = -raftSpd;
  else if (keyIsDown(68) || keyIsDown(RIGHT_ARROW)) raft.vx = raftSpd;
  else raft.vx *= 0.85;
  raft.x = constrain(raft.x + raft.vx, 85, W - 85);

  const leftWave = getWaveY(raft.x - 45);
  const rightWave = getWaveY(raft.x + 45);
  raft.tilt = atan2(rightWave - leftWave, 90) * 0.85;

  // Камера следует за крючком
  const hookWorldY = WATER_Y + hook.depth * PPM;
  const targetCameraY = max(0, hookWorldY - H * 0.55);
  cameraY += (targetCameraY - cameraY) * 0.1;
  hook.x += (raft.x + 58 - hook.x) * 0.22;

  // Заброс и вываживание
  if (hook.state === 'dropping') {
    hook.depth += reelSpd * 0.14;
    if (hook.depth >= maxDepth) {
      hook.depth = maxDepth;
      hook.state = 'reeling';
    }
  } else if (hook.state === 'reeling') {
    const load = hook.caught ? 0.82 : 1.15;
    hook.depth -= reelSpd * 0.18 * load;
    hook.tick++;
    if (hook.depth <= 0) {
      hook.depth = 0;
      hook.state = 'idle';
      if (hook.caught) {
        onFishLanded(hook.caught, baitMult);
        hook.caught = null;
      }
    }
  }

  // Окружающий мир
  clouds.forEach(function (c) {
    c.x += c.speed;
    if (c.x > W + 160) c.x = -160;
  });
  gulls.forEach(function (s) {
    s.x += s.speed;
    s.wingPhase += 0.13;
    if (s.x > W + 60) s.x = -60;
  });
  shoals.forEach(function (sh) {
    sh.x += sh.speed * sh.dir;
    if (sh.x > W + 120) sh.x = -120;
    if (sh.x < -120) sh.x = W + 120;
  });

  if (random() < 0.22) {
    bubbles.push({ x: random(W), depth: random(15, 395), r: random(1.5, 4.7), speed: random(0.25, 0.7) });
  }
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    b.depth -= b.speed;
    b.x += sin(b.depth * 0.2) * 0.45;
    if (b.depth <= 1) bubbles.splice(i, 1);
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.22;
    p.life -= 0.03;
    if (p.life <= 0) particles.splice(i, 1);
  }

  // Рыба приплывает на наживку и клюёт
  const attractRadius = 26 + (state.upgrades.baitPower - 1) * 7;
  for (let i = fishes.length - 1; i >= 0; i--) {
    const f = fishes[i];
    f.swimPhase += 0.13;
    const fScreenY = WATER_Y + f.depth * PPM;
    const hScreenY = WATER_Y + hook.depth * PPM;
    // dist() принимает 4 аргумента: (x1, y1, x2, y2), а не разности координат
    const d = dist(f.x, fScreenY, hook.x, hScreenY);

    if (hook.state !== 'idle' && !hook.caught && d < attractRadius * 2.2) {
      f.x += (hook.x - f.x) * 0.045;
      f.depth += (hook.depth - f.depth) * 0.045;
    } else {
      f.x += f.speed * f.speedMod * f.dir;
    }

    if (hook.state !== 'idle' && !hook.caught && d < attractRadius) {
      hook.caught = f;
      hook.state = 'reeling';
      makeSplash(hook.x, hScreenY, 10, '#fef08a');
      fishes.splice(i, 1);
      spawnFish();
      continue;
    }

    if ((f.dir === 1 && f.x > W + 100) || (f.dir === -1 && f.x < -100)) {
      fishes.splice(i, 1);
      spawnFish();
    }
  }

  if (toastLife > 0) toastLife--;
}

function toggleHook() {
  if (shopOpen) return;
  if (hook.state === 'idle') {
    hook.state = 'dropping';
    makeSplash(hook.x, getWaveY(hook.x), 16, '#e0f2fe');
  } else if (hook.state === 'dropping') {
    hook.state = 'reeling';
  }
}

function onFishLanded(fish, baitMult) {
  const earned = round(fish.value * baitMult);
  state.coins += earned;
  state.totalCatch++;

  makeSplash(raft.x + 40, getWaveY(raft.x + 40), 16, '#fde047');
  showToast('Поймано: ' + fish.name + ' (+' + earned + ' монет)', fish.rare ? '#38bdf8' : '#fbbf24');

  if (state.quest && state.quest.fishId === fish.id) {
    state.quest.current++;
    if (state.quest.current >= state.quest.target) {
      state.coins += state.quest.reward;
      showToast('Заказ выполнен! Бонус: +' + state.quest.reward + ' монет', '#4ade80');
      generateQuest();
    }
  }
  saveGame();
}

function buyUpgrade(index) {
  const cfg = UPGRADE_CONFIG[index];
  const lvl = state.upgrades[cfg.key];
  if (lvl >= cfg.maxLvl) return;
  const cost = getUpgradeCost(cfg, lvl);
  if (state.coins < cost) {
    showToast('Не хватает монет!', '#ef4444');
    return;
  }
  state.coins -= cost;
  state.upgrades[cfg.key]++;
  saveGame();
  showToast(cfg.name + ': уровень ' + state.upgrades[cfg.key], '#4ade80');
}

/* -------------------------- Отрисовка мира -------------------------- */

function drawScene() {
  const night = isNight();
  drawSky(night);
  drawWater(night);
  drawSeaFloor();
  drawBubbles();
  drawFishes();
  drawRaft(night);
  drawTackle();
  drawParticles();
}

function drawSky(night) {
  const skyBottom = max(0, WATER_Y - cameraY);
  if (skyBottom <= 0) return;
  const ctx = drawingContext;

  const skyGrad = ctx.createLinearGradient(0, -cameraY, 0, WATER_Y - cameraY);
  if (night) {
    skyGrad.addColorStop(0, '#020617');
    skyGrad.addColorStop(0.6, '#0f172a');
    skyGrad.addColorStop(1, '#1e293b');
  } else {
    skyGrad.addColorStop(0, '#0369a1');
    skyGrad.addColorStop(0.55, '#38bdf8');
    skyGrad.addColorStop(1, '#e0f2fe');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, skyBottom);

  if (night) {
    noStroke();
    fill(255, 255, 255, 165);
    for (let s = 0; s < 35; s++) {
      const sx = (s * 197) % W;
      const sy = ((s * 83) % 180) - cameraY;
      if (sy > 0 && sy < skyBottom) rect(sx, sy, 2, 2);
    }
  }

  // Солнце или луна с мягким свечением
  const sunX = W - 150;
  const sunY = 78 - cameraY;
  if (sunY > -80) {
    const halo = ctx.createRadialGradient(sunX, sunY, 15, sunX, sunY, 95);
    halo.addColorStop(0, night ? 'rgba(241,245,249,0.5)' : 'rgba(254,240,138,0.85)');
    halo.addColorStop(1, 'rgba(254,240,138,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 95, 0, TWO_PI);
    ctx.fill();
    noStroke();
    fill(night ? '#f8fafc' : '#fef08a');
    ellipse(sunX, sunY, 52, 52);
  }

  // Облака
  noStroke();
  clouds.forEach(function (c) {
    const cy = c.y - cameraY;
    if (cy < -60 || cy > skyBottom) return;
    if (night) fill(100, 116, 139, 60);
    else fill(255, 255, 255, 220);
    const s = c.scale;
    ellipse(c.x, cy, 44 * s, 44 * s);
    ellipse(c.x + 22 * s, cy - 8 * s, 56 * s, 56 * s);
    ellipse(c.x + 48 * s, cy - 2 * s, 44 * s, 44 * s);
    ellipse(c.x + 24 * s, cy + 6 * s, 40 * s, 40 * s);
  });

  // Чайки
  noFill();
  stroke(night ? '#94a3b8' : '#1e293b');
  strokeWeight(2);
  gulls.forEach(function (s) {
    const sy = s.y - cameraY;
    if (sy < 0 || sy > skyBottom) return;
    const flap = sin(s.wingPhase) * 6;
    beginShape();
    vertex(s.x - 10, sy + flap);
    quadraticVertex(s.x - 5, sy - 6, s.x, sy);
    quadraticVertex(s.x + 5, sy - 6, s.x + 10, sy + flap);
    endShape();
  });
  noStroke();
}

function drawWater(night) {
  const ctx = drawingContext;
  const top = WATER_Y - cameraY;
  const bottom = WATER_Y + SEA_FLOOR_DEPTH * PPM - cameraY;

  const waterGrad = ctx.createLinearGradient(0, top, 0, bottom);
  waterGrad.addColorStop(0, 'rgba(14, 165, 233, 0.92)');
  waterGrad.addColorStop(0.18, '#0284c7');
  waterGrad.addColorStop(0.45, '#1e3a8a');
  waterGrad.addColorStop(0.8, '#0f172a');
  waterGrad.addColorStop(1, '#020617');
  ctx.fillStyle = waterGrad;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W + 20; x += 20) ctx.lineTo(x, getWaveY(x) - cameraY);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  // Подводные солнечные лучи
  if (!night) {
    for (let r = 0; r < 6; r++) {
      const rx = (r * 180 + waveTime * 18) % (W + 260) - 130;
      const botY = top + 420;
      if (botY > 0 && top < H) {
        const ray = ctx.createLinearGradient(rx, top, rx + 90, botY);
        ray.addColorStop(0, 'rgba(224, 242, 254, 0.16)');
        ray.addColorStop(1, 'rgba(224, 242, 254, 0)');
        ctx.fillStyle = ray;
        ctx.beginPath();
        ctx.moveTo(rx, top);
        ctx.lineTo(rx + 65, top);
        ctx.lineTo(rx + 170, botY);
        ctx.lineTo(rx + 40, botY);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // Белая пена на гребне волны
  noFill();
  stroke(255, 255, 255, 165);
  strokeWeight(3);
  beginShape();
  for (let x = 0; x <= W + 20; x += 15) vertex(x, getWaveY(x) - cameraY);
  endShape();
  noStroke();

  // Фоновые стайки мелкой рыбы
  fill(186, 230, 253, 40);
  shoals.forEach(function (sh) {
    const sy = WATER_Y + sh.depth * PPM - cameraY;
    if (sy < -40 || sy > H + 40) return;
    for (let k = 0; k < 6; k++) {
      const ox = (k % 3) * 18 * sh.dir;
      const oy = (k - 2.5) * 7 + sin(waveTime + k) * 3;
      ellipse(sh.x + ox, sy + oy, 12, 5);
    }
  });

  // Метки глубины
  fill(255, 255, 255, 65);
  textSize(12);
  textAlign(LEFT, CENTER);
  for (let m = 50; m <= 400; m += 50) {
    const my = WATER_Y + m * PPM - cameraY;
    if (my > 0 && my < H) {
      rect(0, my, 42, 1);
      text(m + ' м', 50, my);
    }
  }
}

function drawSeaFloor() {
  const fy = WATER_Y + SEA_FLOOR_DEPTH * PPM - cameraY;
  if (fy >= H + 120) return;

  noStroke();
  fill(15, 23, 42);
  rect(0, fy, W, H - fy + 120);

  noFill();
  strokeWeight(5);
  seaweeds.forEach(function (sw) {
    stroke(sw.color);
    const sway = sin(waveTime * 0.7 + sw.phase) * 18;
    bezier(
      sw.x, fy + 5,
      sw.x + sway, fy - sw.height * 0.5,
      sw.x - sway * 0.5, fy - sw.height * 0.7,
      sw.x - sway * 0.5, fy - sw.height
    );
  });
  noStroke();
}

function drawBubbles() {
  noFill();
  stroke(255, 255, 255, 90);
  strokeWeight(1);
  bubbles.forEach(function (b) {
    const by = WATER_Y + b.depth * PPM - cameraY;
    if (by > WATER_Y - cameraY && by < H) ellipse(b.x, by, b.r * 2, b.r * 2);
  });
  noStroke();
}

function drawFishes() {
  fishes.forEach(function (f) {
    const fy = WATER_Y + f.depth * PPM - cameraY;
    if (fy < -60 || fy > H + 60) return;
    drawDetailedFish(f, f.x, fy, f.dir, false);
  });
}

function drawParticles() {
  particles.forEach(function (p) {
    const c = color(p.color);
    c.setAlpha(p.life * 255);
    noStroke();
    fill(c);
    ellipse(p.x, p.y - cameraY, p.size * 2, p.size * 2);
  });
}

function drawRaft(night) {
  const y = getWaveY(raft.x) - cameraY;
  if (y < -140 || y > H + 140) return;

  push();
  translate(raft.x, y);
  rotate(raft.tilt);

  // Мачта и парус появляются после улучшения вёсел
  if (state.upgrades.raftSpeed >= 2) {
    noStroke();
    fill('#5c2d16');
    rect(-26, -78, 5, 74);
    fill('#fef3c7');
    beginShape();
    vertex(-21, -74);
    quadraticVertex(10, -52, -21, -24);
    endShape(CLOSE);
    noFill();
    stroke('#d97706');
    strokeWeight(1.5);
    beginShape();
    vertex(-21, -74);
    quadraticVertex(10, -52, -21, -24);
    endShape();
  }

  // Ящик со снастями
  noStroke();
  fill('#92400e');
  rect(-42, -22, 22, 16);
  stroke('#451a03');
  strokeWeight(1.5);
  noFill();
  rect(-42, -22, 22, 16);

  // Брёвна плота
  noStroke();
  fill('#78350f');
  rect(-62, -6, 124, 15, 7);
  stroke('#451a03');
  strokeWeight(2);
  noFill();
  rect(-62, -6, 124, 15, 7);
  noStroke();
  for (let lx = -48; lx <= 48; lx += 24) {
    fill('#b45309');
    ellipse(lx, 1.5, 13, 13);
    stroke('#451a03');
    strokeWeight(1.5);
    noFill();
    ellipse(lx, 1.5, 13, 13);
    noStroke();
  }

  // Фонарь на носу плота
  fill('#334155');
  rect(-54, -28, 4, 22);
  if (night) {
    const glow = drawingContext.createRadialGradient(-52, -30, 2, -52, -30, 65);
    glow.addColorStop(0, 'rgba(253, 224, 71, 0.85)');
    glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
    drawingContext.fillStyle = glow;
    drawingContext.beginPath();
    drawingContext.arc(-52, -30, 65, 0, TWO_PI);
    drawingContext.fill();
  }
  noStroke();
  fill(night ? '#fef08a' : '#94a3b8');
  ellipse(-52, -30, 10, 10);

  // Рыбак в жилете и соломенной шляпе
  fill('#1d4ed8');
  rect(-8, -32, 16, 25);
  fill('#f97316');
  rect(-8, -30, 16, 14);
  fill('#fed7aa');
  ellipse(0, -40, 17, 17);
  fill('#facc15');
  ellipse(0, -45, 30, 7);
  rect(-7, -51, 14, 6);

  // Удочка с изгибом
  noFill();
  stroke('#d97706');
  strokeWeight(3);
  beginShape();
  vertex(6, -22);
  quadraticVertex(32, -36, 58, -46);
  endShape();

  pop();
  noStroke();
}

function drawTackle() {
  const raftWaveY = getWaveY(raft.x) - cameraY;
  const rodTipX = raft.x + 58;
  const rodTipY = raftWaveY - 46;
  const hookScreenY = WATER_Y + hook.depth * PPM - cameraY;

  stroke(255, 255, 255, 225);
  strokeWeight(1.5);
  line(rodTipX, rodTipY, hook.x, hookScreenY);

  // Поплавок на поверхности при забросе
  if (hook.depth > 1) {
    const bobberY = getWaveY(hook.x) - cameraY;
    noStroke();
    fill('#ef4444');
    arc(hook.x, bobberY - 3, 10, 10, PI, TWO_PI, CHORD);
    fill('#ffffff');
    arc(hook.x, bobberY - 3, 10, 10, 0, PI, CHORD);
  }

  // Крючок
  noFill();
  stroke('#cbd5e1');
  strokeWeight(2.5);
  arc(hook.x - 3, hookScreenY + 4, 9, 9, 0, PI);
  noStroke();

  if (hook.caught) drawDetailedFish(hook.caught, hook.x, hookScreenY + 14, 1, true);
}

function drawDetailedFish(f, x, y, dir, hooked) {
  push();
  translate(x, y);
  if (hooked) rotate(-HALF_PI);
  else if (dir === -1) scale(-1, 1);

  const tailWag = sin(f.swimPhase) * 4.5;
  const rx = f.long ? f.size * 1.25 : f.size;
  const ry = f.long ? f.size * 0.42 : f.size * 0.54;
  const ctx = drawingContext;

  // Свечение редких глубоководных видов
  if (f.glow) {
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, f.size * 1.6);
    g.addColorStop(0, 'rgba(250, 204, 21, 0.35)');
    g.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, f.size * 1.6, 0, TWO_PI);
    ctx.fill();
  }

  if (f.squid) {
    // Гигантский кальмар: щупальца и треугольное тело
    noFill();
    stroke(f.fin);
    strokeWeight(3);
    for (let t = -2; t <= 2; t++) {
      beginShape();
      vertex(-rx * 0.4, t * 4);
      quadraticVertex(-rx * 0.9, t * 6 + tailWag, -rx * 1.35, t * 5 - tailWag);
      endShape();
    }
    noStroke();
    fill(f.bodyTop);
    triangle(rx * 1.1, 0, -rx * 0.4, -ry * 0.9, -rx * 0.4, ry * 0.9);
  } else {
    noStroke();
    fill(f.fin);
    // Верхний плавник
    triangle(-rx * 0.2, -ry * 0.85, rx * 0.15, -ry * 1.35, rx * 0.3, -ry * 0.8);
    // Хвостовой плавник
    beginShape();
    vertex(-rx * 0.8, 0);
    vertex(-rx * 1.35, -ry * 0.85 + tailWag);
    vertex(-rx * 1.15, tailWag * 0.5);
    vertex(-rx * 1.35, ry * 0.85 + tailWag);
    endShape(CLOSE);

    // Тело с двухцветным градиентом
    const bodyGrad = ctx.createLinearGradient(0, -ry, 0, ry);
    bodyGrad.addColorStop(0, f.bodyTop);
    bodyGrad.addColorStop(1, f.bodyBot);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TWO_PI);
    ctx.fill();

    noStroke();
    if (f.stripe) {
      fill(15, 23, 42, 70);
      for (let st = -0.35; st <= 0.36; st += 0.25) {
        rect(rx * st - 1.5, -ry * 0.75, 3, ry * 1.5);
      }
    }

    if (f.sword) {
      fill('#bae6fd');
      triangle(rx * 0.9, -3, rx * 1.75, 0, rx * 0.9, 3);
    }

    if (f.angler) {
      noFill();
      stroke('#e9d5ff');
      strokeWeight(2);
      beginShape();
      vertex(rx * 0.4, -ry * 0.7);
      quadraticVertex(rx * 0.9, -ry * 1.4, rx * 1.15, -ry * 0.6);
      endShape();
      noStroke();
      fill('#fef08a');
      ellipse(rx * 1.15, -ry * 0.6, 9, 9);
    }

    // Жаберная дуга
    noFill();
    stroke(15, 23, 42, 90);
    strokeWeight(1.5);
    arc(rx * 0.32, 0, ry * 1.1, ry * 1.1, -0.4 * PI, 0.4 * PI);
    noStroke();
  }

  // Живой глаз с бликом
  noStroke();
  fill(255);
  ellipse(rx * 0.52, -ry * 0.18, f.size * 0.32, f.size * 0.32);
  fill(15, 23, 42);
  ellipse(rx * 0.56, -ry * 0.18, f.size * 0.16, f.size * 0.16);

  pop();
}

/* ------------------------------ Интерфейс ------------------------------ */

function drawPanel(x, y, w, h) {
  noStroke();
  fill(11, 24, 42, 200);
  stroke(255, 255, 255, 45);
  strokeWeight(1);
  rect(x, y, w, h, 14);
  noStroke();
}

function drawStat(x, y, w, label, value, gold) {
  drawPanel(x, y, w, 56);
  fill(148, 163, 184);
  textSize(11);
  textAlign(LEFT, TOP);
  text(label, x + 14, y + 9);
  fill(gold ? '#fbbf24' : '#f8fafc');
  textSize(21);
  textStyle(BOLD);
  text(value, x + 14, y + 25);
  textStyle(NORMAL);
}

function drawHud() {
  const maxDepth = UPGRADE_CONFIG[0].getValue(state.upgrades.lineLength);
  drawStat(16, 16, 120, 'МОНЕТЫ', state.coins, true);
  drawStat(144, 16, 110, 'УЛОВ', state.totalCatch, false);
  drawStat(262, 16, 170, 'ГЛУБИНА ЛЕСКИ', floor(hook.depth) + ' / ' + maxDepth + ' м', false);

  const q = state.quest;
  if (q) {
    drawPanel(W - 344, 16, 328, 82);
    fill(56, 189, 248);
    textSize(11);
    textStyle(BOLD);
    textAlign(LEFT, TOP);
    text('ЗАКАЗ МОРЯКА', W - 330, 25);
    textAlign(RIGHT, TOP);
    text('+' + q.reward + ' монет', W - 30, 25);
    textStyle(NORMAL);
    fill(241, 245, 249);
    textSize(14);
    textAlign(LEFT, TOP);
    text('Поймать: ' + q.fishName + ' (' + q.current + ' / ' + q.target + ')', W - 330, 44);
    noStroke();
    fill(255, 255, 255, 30);
    rect(W - 330, 70, 300, 8, 99);
    fill(14, 165, 233);
    rect(W - 330, 70, 300 * min(1, q.current / q.target), 8, 99);
  }

  drawPanel(W / 2 - 300, H - 42, 600, 30);
  fill(226, 232, 240);
  textSize(13);
  textAlign(CENTER, CENTER);
  text('A / D или ← → — плот  |  ПРОБЕЛ или клик — заброс и вываживание  |  B — магазин', W / 2, H - 27);
}

function drawToast() {
  const c = color(toastColor);
  c.setAlpha(map(toastLife, 0, 130, 0, 255));
  drawPanel(W / 2 - 190, 108, 380, 38);
  noStroke();
  fill(c);
  textSize(14);
  textStyle(BOLD);
  textAlign(CENTER, CENTER);
  text(toastText, W / 2, 127);
  textStyle(NORMAL);
}

function drawShop() {
  noStroke();
  fill(4, 10, 20, 215);
  rect(0, 0, W, H);

  const px = W / 2 - 330;
  const py = 66;
  const pw = 660;
  const ph = 410;
  fill(30, 41, 59);
  stroke(255, 255, 255, 45);
  strokeWeight(1);
  rect(px, py, pw, ph, 18);
  noStroke();

  fill(248, 250, 252);
  textSize(24);
  textStyle(BOLD);
  textAlign(LEFT, TOP);
  text('Магазин улучшений', px + 24, py + 20);
  textStyle(NORMAL);
  fill(251, 191, 36);
  textSize(18);
  textAlign(RIGHT, TOP);
  text('Монеты: ' + state.coins, px + pw - 24, py + 24);

  shopCards = [];
  for (let i = 0; i < UPGRADE_CONFIG.length; i++) {
    const cfg = UPGRADE_CONFIG[i];
    const lvl = state.upgrades[cfg.key];
    const isMax = lvl >= cfg.maxLvl;
    const cost = getUpgradeCost(cfg, lvl);
    const cx = px + 24 + (i % 2) * 306;
    const cy = py + 76 + floor(i / 2) * 150;
    const cw = 294;
    const ch = 132;
    shopCards.push({ x: cx, y: cy, w: cw, h: ch, index: i });

    fill(15, 23, 42, 235);
    stroke(255, 255, 255, 25);
    rect(cx, cy, cw, ch, 14);
    noStroke();

    fill(248, 250, 252);
    textSize(16);
    textStyle(BOLD);
    textAlign(LEFT, TOP);
    text(cfg.name, cx + 14, cy + 12);
    textStyle(NORMAL);

    fill(148, 163, 184);
    textSize(12);
    text(cfg.desc, cx + 14, cy + 38, cw - 28, 48);

    fill(56, 189, 248);
    textSize(12);
    textStyle(BOLD);
    text('Ур. ' + lvl + ' / ' + cfg.maxLvl, cx + 14, cy + 94);
    textStyle(NORMAL);

    const canBuy = !isMax && state.coins >= cost;
    fill(canBuy ? '#3b82f6' : '#334155');
    rect(cx + cw - 112, cy + 88, 98, 32, 10);
    fill(255);
    textSize(13);
    textAlign(CENTER, CENTER);
    text(isMax ? 'МАКС.' : cost + ' монет', cx + cw - 63, cy + 104);
    textAlign(LEFT, TOP);
  }

  closeShopRect = { x: px + pw - 160, y: py + ph - 52, w: 136, h: 34 };
  fill('#1e293b');
  stroke(255, 255, 255, 40);
  rect(closeShopRect.x, closeShopRect.y, closeShopRect.w, closeShopRect.h, 10);
  noStroke();
  fill(226, 232, 240);
  textAlign(CENTER, CENTER);
  text('Закрыть (Esc)', closeShopRect.x + closeShopRect.w / 2, closeShopRect.y + closeShopRect.h / 2);
}

/* ------------------------------ Управление ------------------------------ */

function keyPressed() {
  if (keyCode === 32) {
    toggleHook();
    return false;   // не прокручивать страницу пробелом
  }
  if (keyCode === 66) {
    shopOpen = !shopOpen;
    return false;
  }
  if (keyCode === 27) {
    shopOpen = false;
    return false;
  }
  if (shopOpen && key >= '1' && key <= '4') {
    buyUpgrade(parseInt(key, 10) - 1);
    return false;
  }
}

function mousePressed() {
  if (shopOpen) {
    if (closeShopRect &&
        mouseX >= closeShopRect.x && mouseX <= closeShopRect.x + closeShopRect.w &&
        mouseY >= closeShopRect.y && mouseY <= closeShopRect.y + closeShopRect.h) {
      shopOpen = false;
      return false;
    }
    for (let i = 0; i < shopCards.length; i++) {
      const c = shopCards[i];
      if (mouseX >= c.x && mouseX <= c.x + c.w && mouseY >= c.y && mouseY <= c.y + c.h) {
        buyUpgrade(c.index);
        return false;
      }
    }
    return false;
  }
  toggleHook();
  return false;
}
