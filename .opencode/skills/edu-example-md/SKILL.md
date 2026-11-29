# Edu Example Markdown

Create step-by-step educational examples in markdown for p5editor.

## When to use

When asked to create a new educational example (урок/пример) with step-by-step explanations and screenshots/images.

## Image conventions

- Screenshots and illustrations live in `public/images/` as PNG files.
- Reference images in markdown with relative path: `![Описание](images/NNN.PNG)`
- Caption below image: `*Подпись к рисунку.*`
- Image numbering: `101.PNG`, `102.PNG` for step 1, `201.PNG` for step 2, etc. (or sequential `NNN.PNG`).
- Generate or place images in `public/images/` BEFORE writing markdown that references them.

## Step file format (`stepN.md`)

```markdown
# Шаг N: Заголовок шага

Объяснение что делаем на этом шаге. Используйте **жирный** для терминов,
`code` для кода в тексте, и списки для перечислений.

**Что мы делаем в этом шаге?**

1. Первый пункт
2. Второй пункт

---

![Описание рисунка](images/101.PNG)
*Подпись: что показано на рисунке.*

```js
// Код этого шага — копируемый, рабочий
// Комментарии на русском, краткие
function setup() {
  createCanvas(400, 400);
}
```
```

## Rules

- One concept per step, keep steps short (5–10 min).
- Code blocks must be valid p5.js code (global mode, no imports).
- Each step's code should be runnable as a complete program (cumulative — include previous steps' code).
- Use Russian for all prose and code comments.
- Keep tone friendly and encouraging ("мы", "давайте", "попробуйте").
- End each step with a small challenge or question ("А что будет, если поменять X?").
- Final step shows the complete working sketch.

## Full example checklist

1. `meta.json` with all fields
2. `sketch.js` — complete final sketch
3. `step1.md` … `stepN.md` with images and code
4. `steps.json` — ordered list
5. Run `npm run generate-examples`
6. Verify build: `npm run build`
