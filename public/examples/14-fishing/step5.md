# Урок 5: Монеты, заказы и магазин

Чтобы было к чему стремиться, добавим прогрессию. Улов даёт монеты, заказ морьяка просит
поймать определённую рыбу, а в магазине можно купить четыре улучшения.

## Данные прогрессии

Хранить состояние удобно одним объектом: монеты, общее число уловов, уровни улучшений и
текущий заказ. Функции `upgradeCost()` и `buyUpgrade()` отделяют логику от рисования.

```javascript
const W = 960;
const H = 540;

const UPGRADES = [
  { key: 'line', name: 'Длина лески', base: 30, mult: 1.65, max: 10 },
  { key: 'reel', name: 'Катушка',     base: 35, mult: 1.6,  max: 10 },
  { key: 'raft', name: 'Весло',       base: 25, mult: 1.55, max: 8 },
  { key: 'bait', name: 'Наживка',     base: 50, mult: 1.75, max: 8 }
];

let state = {
  coins: 120,
  totalCatch: 0,
  upgrades: { line: 1, reel: 1, raft: 1, bait: 1 },
  quest: { name: 'Плотва', current: 0, target: 3, reward: 50 }
};

let shopOpen = false;
let cards = [];

function setup() {
  createCanvas(W, H);
  textFont('sans-serif');
}

function draw() {
  background(7, 19, 34);
  drawHud();
  if (shopOpen) drawShop();
}

function upgradeCost(cfg, lvl) {
  return floor(cfg.base * pow(cfg.mult, lvl - 1));
}

function buyUpgrade(index) {
  const cfg = UPGRADES[index];
  const lvl = state.upgrades[cfg.key];
  if (lvl >= cfg.max) return;
  const cost = upgradeCost(cfg, lvl);
  if (state.coins < cost) return;
  state.coins -= cost;
  state.upgrades[cfg.key]++;
}

function catchFish(name, price) {
  state.coins += price;
  state.totalCatch++;
  if (state.quest.name === name) {
    state.quest.current++;
    if (state.quest.current >= state.quest.target) {
      state.coins += state.quest.reward;
      state.quest = { name: 'Окунь', current: 0, target: 3, reward: 80 };
    }
  }
}

function drawHud() {
  noStroke();
  fill(11, 24, 42, 210);
  rect(16, 16, 140, 56, 14);
  fill(148, 163, 184);
  textSize(11);
  text('МОНЕТЫ', 30, 25);
  fill('#fbbf24');
  textSize(21);
  text(state.coins, 30, 42);

  fill(226, 232, 240);
  textSize(14);
  textAlign(LEFT, TOP);
  text('Заказ: ' + state.quest.name + ' (' + state.quest.current + ' / ' + state.quest.target + ')', 16, 90);
  text('B — открыть магазин   |   1–4 — купить улучшение', 16, 116);
}

function drawShop() {
  noStroke();
  fill(4, 10, 20, 215);
  rect(0, 0, W, H);
  fill(30, 41, 59);
  rect(W / 2 - 330, 66, 660, 410, 18);

  cards = [];
  for (let i = 0; i < UPGRADES.length; i++) {
    const cfg = UPGRADES[i];
    const lvl = state.upgrades[cfg.key];
    const x = W / 2 - 306 + (i % 2) * 306;
    const y = 142 + floor(i / 2) * 150;
    cards.push({ x: x, y: y, w: 294, h: 132, index: i });

    fill(15, 23, 42, 235);
    rect(x, y, 294, 132, 14);
    fill(248, 250, 252);
    textSize(16);
    text(cfg.name, x + 14, y + 12);
    fill(56, 189, 248);
    text('Ур. ' + lvl + ' / ' + cfg.max, x + 14, y + 94);
  }
}

function keyPressed() {
  if (keyCode === 66) shopOpen = !shopOpen;
  if (keyCode === 27) shopOpen = false;
  if (shopOpen && key >= '1' && key <= '4') buyUpgrade(parseInt(key, 10) - 1);
}

function mousePressed() {
  if (!shopOpen) return;
  for (const c of cards) {
    if (mouseX >= c.x && mouseX <= c.x + c.w &&
        mouseY >= c.y && mouseY <= c.y + c.h) {
      buyUpgrade(c.index);
      return false;
    }
  }
}
```

## Что мы узнали

- Стоимость растёт по формуле `base * mult^(level - 1)` — это стандартный игровой баланс.
- Отдельная функция `buyUpgrade()` проверяет деньги и уровень, не трогая интерфейс.
- Массив `cards` запоминает прямоугольники: по ним `mousePressed()` понимает, куда кликнули.

### Задание для самопроверки

Вызови `catchFish('Плотва', 10)` три раза из `draw()`. Что случится с заказом и монетами?
