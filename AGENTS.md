# Project Guidelines (`operations-hub`)

## 1. Git & Delivery Rules (STRICT)
- **NEVER run `git commit` or `git push` without explicit user authorization.**
- Keep changes scoped, clean, and verifiable with `pnpm run lint`, `pnpm run test`, and `pnpm run build`.

## 2. Scalable Multi-Simulator Architecture ("Plug & Play")
This repository powers **AI Engineering Operations Hub** (`https://aiengoperations.vercel.app`), a production suite of interactive 3D AI simulators.
- **Single Source of Truth (`src/data/labs.ts`)**: All labs (`live`, `next`, `upcoming`) are defined as typed data entries (`id`, `order`, `route`, `status`, ES/EN copy, tags, and simulated metrics).
- **Lazy Registry (`src/labs/registry.ts`)**: Live simulator pages are registered via `React.lazy(() => import(...))` so `/` (the Hub) never downloads Three.js/R3F bundles until a user launches a lab.
- **Shared Lab Shell (`src/components/LabViewportShell.tsx`)**: Every simulator route should be wrapped in `LabViewportShell` so viewport locking, route title, GA4 `page_view`, and discreet `← Hub` navigation stay uniform across labs.
- **Adding a new Lab**:
  1. Create `src/pages/<LabName>Page.tsx` wrapped in `LabViewportShell`.
  2. Set `status: 'live'` and its `route` in `src/data/labs.ts`.
  3. Register its lazy loader in `src/labs/registry.ts`.

## 3. CSS, Viewport & WebGL Lifecycle
- **Do NOT put `overflow: hidden` or `select-none` globally** on `html`, `body`, or `#root` (`index.html` / `src/index.css`). Keep `/` scrollable; isolate `h-screen w-screen overflow-hidden select-none` to active 3D lab viewports.
- **Clean WebGL unmount**: Any Three.js / R3F scene must dispose custom geometries, `PMREMGenerator` targets, and DOM event listeners (`webglcontextlost`, `webglcontextrestored`) on unmount.

## 4. i18n & Ecosystem Bridge
- **Shared Context (`src/i18n/I18nContext.tsx` + `src/i18n/useI18n.ts`)**: All pages and components must consume `useI18n()` from the shared provider (`acl_locale_v1` in `localStorage`).
- Keep `es` and `en` dictionaries in `src/i18n/translations.ts` strictly in sync.
- **Ecosystem Links**: Maintain clean, discreet links to `https://aienglab.vercel.app/` (course/newsletter) and `https://nival.is-a.dev/` (portfolio) without cluttering 3D viewports.

## 5. Analytics (`src/utils/analytics.ts`)
- GA4 is optional and controlled by `VITE_GA_MEASUREMENT_ID` (never sends hits on `localhost`).
- Track route `page_view` and key product events (`launch_lab`, `preview_upcoming_lab`, `language_change`, `outbound_ecosystem_click`).
