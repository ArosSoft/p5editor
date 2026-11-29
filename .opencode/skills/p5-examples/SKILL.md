# p5 Examples

Create and manage p5.js example sketches in `public/examples/`.

## Directory structure

```
public/examples/<id>/
├── meta.json        — id, title, description, theme, difficulty, tags, icon, color
├── sketch.js        — final runnable sketch
├── steps.json       — ordered list of { title, file }
└── step1.md ... stepN.md
```

## meta.json schema

```json
{
  "id": "NN-kebab-case",
  "title": "Название",
  "description": "Короткое описание",
  "theme": "Тема",
  "difficulty": "Лёгкая | Средняя | Сложная",
  "tags": ["тег1", "тег2"],
  "icon": "🎨",
  "color": "#hex"
}
```

## Creating a new example

1. Pick next numeric id (e.g. `14-my-sketch`).
2. Write `meta.json` with all required fields.
3. Write `sketch.js` — the complete working sketch using p5.js global mode.
4. Create step-by-step markdown files (see skill `edu-example-md` for step format).
5. Write `steps.json` listing step files in order.
6. Run `npm run generate-examples` to update `public/examples/index.json`.

## Validation

- Sketch must run in p5.js 2.x global mode (no module imports).
- `setup()` and `draw()` must be defined.
- All referenced images must exist in `public/images/` (referenced as `images/XXX.PNG`).
- Code blocks in step files use `js` language tag.
