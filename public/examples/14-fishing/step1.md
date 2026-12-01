# Урок 1: Небо, вода и волна

Начнём с самого главного — с моря. Мы создадим холст, нарисуем небо с солнцем и воду с живой волной.

## Что такое `drawingContext`?

p5 рисует через обычный canvas браузера. Объект `drawingContext` даёт доступ к его
возможностям, например к **градиентам**. Градиент плавно смешивает цвета — так небо и вода
выглядят объёмными.

## Пишем код

Замени шаблон в редакторе на этот код:

```javascript
const W = 960;
const H = 540;
const WATER_Y = 150;  // линия поверхности воды
let waveTime = 0;

function setup() {
  createCanvas(W, H);
  textFont('sans-serif');
}

function draw() {
  waveTime += 0.045;  // время для анимации волны
  drawSky();
  drawWater();
}

// Высота волны в точке x
function getWaveY(x) {
  return WATER_Y
    + sin(x * 0.015 + waveTime) * 5
    + cos(x * 0.032 - waveTime * 1.3) * 2.5;
}

function drawSky() {
  const ctx = drawingContext;
  const g = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  g.addColorStop(0, '#0369a1');
  g.addColorStop(0.55, '#38bdf8');
  g.addColorStop(1, '#e0f2fe');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, WATER_Y);

  // Солнце с мягким свечением
  const halo = ctx.createRadialGradient(W - 150, 78, 15, W - 150, 78, 95);
  halo.addColorStop(0, 'rgba(254,240,138,0.85)');
  halo.addColorStop(1, 'rgba(254,240,138,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(W - 150, 78, 95, 0, TWO_PI);
  ctx.fill();

  noStroke();
  fill('#fef08a');
  ellipse(W - 150, 78, 52, 52);
}

function drawWater() {
  const ctx = drawingContext;
  const g = ctx.createLinearGradient(0, WATER_Y, 0, H);
  g.addColorStop(0, 'rgba(14,165,233,0.92)');
  g.addColorStop(0.5, '#1e3a8a');
  g.addColorStop(1, '#020617');
  ctx.fillStyle = g;

  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W + 20; x += 20) {
    ctx.lineTo(x, getWaveY(x));
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  // Белая пена на гребне волны
  noFill();
  stroke(255, 255, 255, 165);
  strokeWeight(3);
  beginShape();
  for (let x = 0; x <= W + 20; x += 15) vertex(x, getWaveY(x));
  endShape();
  noStroke();
}
```

## Что мы узнали

- `createCanvas(W, H)` создаёт холст нужного размера.
- `drawingContext.createLinearGradient()` делает плавный переход цветов.
- Синус и косинус помогают нарисовать волну без готовых картинок.

### Задание для самопроверки

Попробуй изменить число `0.015` в функции `getWaveY()`. Что станет с волной: она станет
более частой или, наоборот, более плавной?
