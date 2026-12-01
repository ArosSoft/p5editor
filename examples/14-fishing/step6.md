# Урок 6: Живой океан и финальные штрихи

Осталось оживить картинку: добавить смену дня и ночи, пузырьки, брызги и камеру, которая
следует за крючком. Полный код игрушки лежит в файле `sketch.js` — открой его в редакторе,
чтобы увидеть все детали сразу.

## День и ночь

Одна переменная `worldTime` управляет освещением. Синус плавно меняется от `-1` до `1`,
поэтому ночь сменяется днём и снова ночью.

```javascript
let worldTime = 0.65;

function isNight() {
  return (sin(worldTime) + 1) / 2 <= 0.35;
}

function draw() {
  worldTime += 0.0006;

  if (isNight()) {
    background(2, 6, 23);
    fill(255, 255, 255, 165);
    for (let s = 0; s < 35; s++) rect((s * 197) % width, (s * 83) % 180, 2, 2);
  } else {
    background(56, 189, 248);
  }
}
```

## Пузырьки и брызги

Массивы частиц обновляются каждый кадр. Когда частица стареет, мы удаляем её из массива
через `splice()`.

```javascript
let bubbles = [];
let particles = [];

function addSplash(x, y) {
  for (let i = 0; i < 14; i++) {
    particles.push({
      x: x, y: y,
      vx: random(-2.75, 2.75),
      vy: -random(1.2, 5.7),
      life: 1,
      size: random(2, 4.5)
    });
  }
}

function updateEffects() {
  if (random() < 0.22) {
    bubbles.push({ x: random(width), depth: random(15, 395), r: random(1.5, 4.7) });
  }
  for (let i = bubbles.length - 1; i >= 0; i--) {
    bubbles[i].depth -= 0.4;
    if (bubbles[i].depth <= 1) bubbles.splice(i, 1);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.22;
    p.life -= 0.03;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function drawEffects() {
  noFill();
  stroke(255, 255, 255, 90);
  bubbles.forEach(function (b) {
    ellipse(b.x, 150 + b.depth * 14, b.r * 2, b.r * 2);
  });
  noStroke();
  particles.forEach(function (p) {
    fill(255, 255, 255, p.life * 255);
    ellipse(p.x, p.y, p.size * 2, p.size * 2);
  });
}
```

## Камера

Когда крючок уходит глубоко, мир сдвигается вверх. Мы плавно приближаем `cameraY` к цели —
это называется **интерполяцией**.

```javascript
const hookWorldY = WATER_Y + hook.depth * PPM;
const targetCameraY = max(0, hookWorldY - height * 0.55);
cameraY += (targetCameraY - cameraY) * 0.1;

// Все подводные объекты рисуем со сдвигом:
const yOnScreen = WATER_Y + fish.depth * PPM - cameraY;
```

## Что мы узнали

- `sin(worldTime)` — простой способ сделать циклическую анимацию.
- Частицы удобно удалять с конца массива, чтобы индексы не «съезжали».
- Интерполяция `cameraY += (цель - cameraY) * 0.1` даёт мягкое движение камеры.

### Финальное задание

Попробуй поменять число `0.1` в формуле камеры. Что будет при `0.02` и при `0.5`?
Какое значение кажется тебе наиболее приятным?
