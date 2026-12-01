# Урок 3: Рисуем рыб

Море без рыб — не море. Создадим несколько видов с разными цветами и нарисуем каждого
из простых форм: эллипс тело, треугольники плавники, кружок глаз.

## Объект рыбы

Описание вида удобно хранить в объекте: цвета, размер, скорость, глубина обитания.
Когда рыба появляется, мы копируем описание и добавляем случайные координаты.

```javascript
const W = 960;
const H = 540;
const WATER_Y = 150;

const TYPES = [
  { name: 'Плотва', size: 17, top: '#64748b', bot: '#e2e8f0', fin: '#f87171', stripe: false },
  { name: 'Окунь',  size: 20, top: '#15803d', bot: '#bef264', fin: '#fb923c', stripe: true },
  { name: 'Щука',   size: 29, top: '#14532d', bot: '#86efac', fin: '#a3e635', stripe: true, long: true }
];

let fishes = [];

function setup() {
  createCanvas(W, H);
  textFont('sans-serif');
  for (let i = 0; i < 8; i++) {
    const type = TYPES[floor(random(TYPES.length))];
    fishes.push({
      type: type,
      x: random(W),
      y: random(WATER_Y + 40, H - 40),
      dir: random() < 0.5 ? 1 : -1,
      phase: random(TWO_PI)
    });
  }
}

function draw() {
  background(2, 20, 40);
  noStroke();
  fill(14, 165, 233, 60);
  rect(0, 0, W, WATER_Y);

  fishes.forEach(function (f) {
    f.x += 1.2 * f.dir;
    f.phase += 0.13;
    if (f.x > W + 60) f.x = -60;
    if (f.x < -60) f.x = W + 60;
    drawFish(f);
  });
}

function drawFish(f) {
  const t = f.type;
  push();
  translate(f.x, f.y);
  if (f.dir === -1) scale(-1, 1);

  const rx = t.long ? t.size * 1.25 : t.size;
  const ry = t.long ? t.size * 0.42 : t.size * 0.54;
  const wag = sin(f.phase) * 4.5;

  noStroke();
  fill(t.fin);

  // Верхний плавник
  triangle(-rx * 0.2, -ry * 0.85, rx * 0.15, -ry * 1.35, rx * 0.3, -ry * 0.8);

  // Хвост
  beginShape();
  vertex(-rx * 0.8, 0);
  vertex(-rx * 1.35, -ry * 0.85 + wag);
  vertex(-rx * 1.15, wag * 0.5);
  vertex(-rx * 1.35, ry * 0.85 + wag);
  endShape(CLOSE);

  // Тело с градиентом
  const ctx = drawingContext;
  const g = ctx.createLinearGradient(0, -ry, 0, ry);
  g.addColorStop(0, t.top);
  g.addColorStop(1, t.bot);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TWO_PI);
  ctx.fill();

  // Полоски на теле
  if (t.stripe) {
    noStroke();
    fill(15, 23, 42, 70);
    for (let s = -0.35; s <= 0.36; s += 0.25) {
      rect(rx * s - 1.5, -ry * 0.75, 3, ry * 1.5);
    }
  }

  // Глаз
  noStroke();
  fill(255);
  ellipse(rx * 0.52, -ry * 0.18, t.size * 0.32, t.size * 0.32);
  fill(15, 23, 42);
  ellipse(rx * 0.56, -ry * 0.18, t.size * 0.16, t.size * 0.16);

  pop();
}
```

## Что мы узнали

- `scale(-1, 1)` зеркально отражает рыбу, когда она плывёт влево.
- `sin(f.phase)` создаёт плавное покачивание хвоста.
- Градиент `createLinearGradient(0, -ry, 0, ry)` красит спинку и брюшко разными цветами.

### Задание для самопроверки

Добавь в объект типа новое поле `glow: true` и нарисуй вокруг такой рыбы круг с
полупрозрачной заливкой. Что получилось?
