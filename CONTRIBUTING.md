# Contributing to CampusUrja OS

Thank you for helping improve CampusUrja OS!

## Development Workflow

1. Fork and clone the repository (`main` branch only for Hack2skill submissions).
2. Install dev tooling:
   ```bash
   npm install
   ```
3. Make focused, single-purpose changes keeping data (`src/data/`), pure logic (`src/js/engine.mjs`), validation (`src/js/validators.mjs`), and UI (`src/js/app.mjs`, `src/js/ui.mjs`) cleanly separated.
4. Run all quality gates before committing:
   ```bash
   npm run lint
   npm run format:check
   npm test
   npm run build
   npm run test:e2e
   ```

## Standards

- Never commit secrets, `.env` files, `node_modules/`, or `dist/`.
- Never use `innerHTML` with dynamic data; use `textContent` and `escapeHtml()`.
- Keep every interactive control at least `44x44px` and WCAG 2.2 AA compliant.
