# Changelog — CampusUrja OS

## [2.0.0] — 2026-12-07

### Added

- **Security Hardening:** 16 KB body limit (`413`), sliding-window per-IP rate limiting (`429`), strict CORS allowlist (`403`), `SECURITY.md`, and STRIDE `docs/threat-model.md`.
- **Testing & CI:** `tests/storage.test.mjs` (offline queue dedupe/retry/sync), `tests/e2e.mjs` (Playwright + `axe-core` WCAG 2.2 AA audit), `--test-coverage-lines=85` gate, and `.github/workflows/ci.yml` with Lighthouse CI.
- **Accessibility:** Dynamic `<html lang>` (`en`/`hi`/`mr`), `>= 44px` touch targets, high-contrast Indigo/Saffron tokens, collapsible HTML data tables under both SVG charts, and `docs/accessibility-report.md`.
- **Efficiency:** `esbuild` production pipeline (`scripts/build.mjs`) with content-hashed `.min.js`/`.min.css`, immutable cache headers, `offline.html` fallback, debounced inputs, and `IntersectionObserver` lazy chart rendering.
- **Problem Alignment:** 30-second Before/After judge demo toggle, worked formula example (`₹` & `kg CO2`), clickable dated BEE/CEA/AICTE citations, and 4-week campus pilot plan.
- **Repo Polish:** `eslint.config.mjs`, `.prettierrc`, `.editorconfig`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, and Mermaid architecture diagram.

## [1.0.0] — 2026-12-07

- Initial release with zero-hardware campus optimizer, trilingual UI, offline PWA shell, Netlify Function, and unit tests.
