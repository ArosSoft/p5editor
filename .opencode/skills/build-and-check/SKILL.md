# Build & Check

Build and validate the p5editor project.

## Commands

```bash
# Full build (generates examples index, type-checks, bundles)
npm run build

# Type-check only (vue-tsc)
npm run type-check

# Generate examples index.json from public/examples/*/meta.json
npm run generate-examples

# Format source with prettier
npm run format

# Dev server (Vite with HMR)
npm run dev

# Preview production build
npm run preview

# Deploy to GitHub Pages
npm run deploy
```

## Workflow

1. After any change to `public/examples/` — run `npm run generate-examples` so `index.json` stays in sync.
2. Before considering work done — run `npm run type-check` and fix any errors.
3. Run `npm run build` to verify production bundle succeeds.
4. Run `npm run format` on modified `src/` files before committing.
