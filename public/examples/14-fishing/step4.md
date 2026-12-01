# Урок 4: Заброс и вываживание

Самое интересное — поймать рыбу. Добавим крючок с тремя состояниями: `idle` (отдыхает),
`dropping` (опускается) и `reeling` (вытягивается). Если рыба проплывёт рядом, она клюёт.

## Как это работает

- Пробел или клик: `idle → dropping`, второй клик: `dropping → reeling`.
- Пока крючок в воде, рыбы рядом с ним притягиваются к наживке.
- Когда рыба касается крючка, мы убираем её из массива и «прицепляем» к леске.
- Дойдя до поверхности, крючок возвращает улов и начисляет монеты.

```javascript
const W = 960;
const H = 540;
const WATER_Y = 150;
const PPM = 14;

let raft = { x: W / 2, vx: 0 };
let hook = { state: 'idle', depth: 0, x: W / 2 + 56, caught: null };
let fishes = [];
let coins = 0;

function setup() {
  createCanvas(W, H);
  textFont('sans-serif');
  for (let i = 0; i < 12; i++) spawnFish();
}

function spawnFish() {
  fishes.push({
    x: random(W),
    depth: random(10, 120),
    dir: random() < 0.5 ? 1 : -1,
    speed: random(1, 2),
    size: random(15, 26)
  });
}

function draw() {
  update();
  background(2, 20, 40);
  noStroke();
  fill(14, 165, 233, 70);
  rect(0, 0, W, WATER_Y);

  // Метки глубины
  fill(255, 255, 255, 60);
  textSize(12);
  for (let m = 20; m <= 120; m += 20) {
    const y = WATER_Y + m * PPM;
    if (y < H) {
      rect(0, y, 40, 1);
      text(m + ' м', 46, y + 4);
    }
  }

  // Плот
  fill('#78350f');
  rect(raft.x - 62, WATER_Y - 6, 124, 15, 7);
  fill('#f97316');
  rect(raft.x - 8, WATER_Y - 32, 16, 26);
  fill('#fed7aa');
  ellipse(raft.x, WATER_Y - 40, 17, 17);

  // Рыбы
  fishes.forEach(function (f) {
    noStroke();
    fill('#86efac');
    ellipse(f.x, WATER_Y + f.depth * PPM, f.size * 2, f.size);
  });

  // Леска и крючок
  const hookY = WATER_Y + hook.depth * PPM;
  stroke(255, 255, 255, 220);
  line(raft.x + 58, WATER_Y - 46, hook.x, hookY);
  if (hook.caught) {
    noStroke();
    fill('#fde047');
    ellipse(hook.x, hookY + 12, 40, 18);
  }
  noFill();
  stroke('#cbd5e1');
  arc(hook.x - 3, hookY + 4, 9, 9, 0, PI);
  noStroke();

  // Счёт
  fill('#fbbf24');
  textSize(20);
  textAlign(LEFT, TOP);
  text('Монеты: ' + coins, 16, 16);
}

function update() {
  // Движение плота
  if (keyIsDown(65) || keyIsDown(LEFT_ARROW)) raft.vx = -3;
  else if (keyIsDown(68) || keyIsDown(RIGHT_ARROW)) raft.vx = 3;
  else raft.vx *= 0.85;
  raft.x = constrain(raft.x + raft.vx, 85, W - 85);
  hook.x += (raft.x + 58 - hook.x) * 0.22;

  // Состояния крючка
  if (hook.state === 'dropping') {
    hook.depth += 0.4;
    if (hook.depth >= 120) hook.state = 'reeling';
  } else if (hook.state === 'reeling') {
    hook.depth -= hook.caught ? 0.3 : 0.5;
    if (hook.depth <= 0) {
      hook.depth = 0;
      hook.state = 'idle';
      if (hook.caught) {
        coins += 10;
        hook.caught = null;
      }
    }
  }

  // Притяжение и клёв
  for (let i = fishes.length - 1; i >= 0; i--) {
    const f = fishes[i];
    f.x += f.speed * f.dir;
    const fy = WATER_Y + f.depth * PPM;
    const hy = WATER_Y + hook.depth * PPM;
    const d = dist(f.x, fy, hook.x, hy);

    if (hook.state !== 'idle' && !hook.caught && d < 60) {
      f.x += (hook.x - f.x) * 0.04;
      f.depth += (hook.depth - f.depth) * 0.04;
    }
    if (hook.state !== 'idle' && !hook.caught && d < 20) {
      hook.caught = f;
      hook.state = 'reeling';
      fishes.splice(i, 1);
      spawnFish();
      continue;
    }
    if ((f.dir === 1 && f.x > W + 60) || (f.dir === -1 && f.x < -60)) {
      fishes.splice(i, 1);
      spawnFish();
    }
  }
}

function toggleHook() {
  if (hook.state === 'idle') hook.state = 'dropping';
  else if (hook.state === 'dropping') hook.state = 'reeling';
}

function keyPressed() {
  if (keyCode === 32) {
    toggleHook();
    return false;
  }
}

function mousePressed() {
  toggleHook();
  return false;
}
```

## Что мы узнали

- Конечный автомат из трёх состояний удобно хранить в строке `hook.state`.
- `dist()` считает расстояние до крючка — по нему определяем клёв.
- `keyIsDown()` подходит для непрерывного движения, а `keyPressed()` — для одиночных действий.

### Задание для самопроверки

Что произойдёт, если убрать проверку `!hook.caught` перед клёвом? Попробуй и объясни результат.
