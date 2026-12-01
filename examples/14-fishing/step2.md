# Урок 2: Плот и удочка

Теперь посадим на море рыбака. Нарисуем плот из брёвен, ящик со снастями, удочку и крючок
на леске.

## Что мы делаем в этом шаге

1. Храним положение плота в объекте `raft`.
2. Рисуем плот через `push()` / `translate()` / `rotate()` — так его удобно поворачивать.
3. Соединяем кончик удочки и крючок тонкой линией.

`push()` запоминает текущие настройки рисования, а `pop()` возвращает их обратно. Благодаря
этому поворот плота не «заразит» остальной рисунок.

## Пишем код

```javascript
const W = 960;
const H = 540;
const WATER_Y = 150;
let waveTime = 0;
let raft = { x: W / 2, tilt: 0 };
let hook = { x: W / 2 + 56, depth: 0 };

function setup() {
  createCanvas(W, H);
  textFont('sans-serif');
}

function draw() {
  waveTime += 0.045;
  drawSea();
  drawRaft();
  drawTackle();
}

function getWaveY(x) {
  return WATER_Y + sin(x * 0.015 + waveTime) * 5
               + cos(x * 0.032 - waveTime * 1.3) * 2.5;
}

function drawSea() {
  const ctx = drawingContext;
  const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  sky.addColorStop(0, '#0369a1');
  sky.addColorStop(1, '#e0f2fe');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, WATER_Y);

  const water = ctx.createLinearGradient(0, WATER_Y, 0, H);
  water.addColorStop(0, '#0ea5e9');
  water.addColorStop(1, '#020617');
  ctx.fillStyle = water;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W + 20; x += 20) ctx.lineTo(x, getWaveY(x));
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
}

function drawRaft() {
  const y = getWaveY(raft.x);
  push();
  translate(raft.x, y);
  rotate(raft.tilt);

  // Ящик со снастями
  noStroke();
  fill('#92400e');
  rect(-42, -22, 22, 16);

  // Брёвна
  fill('#78350f');
  rect(-62, -6, 124, 15, 7);
  for (let lx = -48; lx <= 48; lx += 24) {
    fill('#b45309');
    ellipse(lx, 1.5, 13, 13);
  }

  // Рыбак
  fill('#1d4ed8');
  rect(-8, -32, 16, 25);
  fill('#f97316');
  rect(-8, -30, 16, 14);
  fill('#fed7aa');
  ellipse(0, -40, 17, 17);
  fill('#facc15');
  ellipse(0, -45, 30, 7);

  // Удочка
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
  const tipX = raft.x + 58;
  const tipY = getWaveY(raft.x) - 46;
  const hookY = WATER_Y + hook.depth * 14;

  stroke(255, 255, 255, 225);
  strokeWeight(1.5);
  line(tipX, tipY, hook.x, hookY);

  noFill();
  stroke('#cbd5e1');
  strokeWeight(2.5);
  arc(hook.x - 3, hookY + 4, 9, 9, 0, PI);
  noStroke();
}
```

## Что мы узнали

- `translate()` переносит систему координат — можно рисовать плот вокруг точки `(0, 0)`.
- `rotate()` поворачивает всё, что рисуется после него.
- Леска — обычная `line()` от кончика удочки до крючка.

### Задание для самопроверки

Присвой `raft.tilt = 0.1` в функции `draw()` перед рисованием плота. Как изменится его
положение? А если `-0.1`?
