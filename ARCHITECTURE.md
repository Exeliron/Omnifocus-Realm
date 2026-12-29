# Architecture & Design Decisions — Life Realm Atlas

This document captures the core product philosophy, design decisions, and technical architecture of **Life Realm Atlas** (`Omnifocus-Realm`).

## Core Design Philosophy

1. **Visual Spatial Memory over Endless Lists:** Combats list overwhelm and unclosed open loops. The main view is a calm, uncluttered **Tolkien ink-on-cream archival map** showing *only* high-level territories (zero project clutter on the continent). Clicking a territory opens all of its projects and compact OmniFocus-style tasks.
2. **Strictly Real Labels + High-Legibility UI:** Fantasy lives purely in the archival cartography (`public/tolkien-map.jpg` has zero baked-in text). All labels come directly from the user's real OmniFocus folders (or generic starter realms in Demo Mode: **Home**, **Family**, **Hobbies**, **Career**, **Work**, plus up to 5 hidden Middle-earth territories revealed on demand). UI typography uses clean `Inter` sans-serif for maximum readability, reserving `Lora` serif strictly for map region names.
3. **Calm, Zero-Guilt Closure:** No streaks, no XP pressure, no punitive decay. Drifting fog signals a gentle Weekly Review reminder; every open loop supports fast **Complete / Defer / Someday / Release** actions, **Undo (`⌘Z`)**, and a **Traveler's Chronicle** showing closed-loop momentum.
4. **OmniFocus-Light Density & Bilingual RTL/LTR:** Task rows stay ~36–40px tall with circular status checkboxes, minimal inline metadata, hover-only action buttons, and `dir="auto"` everywhere so Hebrew/RTL and English mix seamlessly.

## Technical Stack & Directory Layout

- `shared/types.ts` — Shared TypeScript contract between the React frontend and Rust Tauri commands (`RealmState`, `Region`, `Landmark`, `Quest`, `EngageFilter`, `RealmSettings`).
- `src-tauri/` — Native macOS desktop shell & Rust backend (Tauri v2):
  - `tauri.conf.json` & `Info.plist` — macOS bundle configuration, `liferealmatlas://` deep link scheme, and `NSAppleEventsUsageDescription` for macOS Automation permission.
  - `src/types.rs` — 1:1 `serde` camelCase models matching `shared/types.ts`.
  - `src/omnifocus.rs` — macOS **OmniFocus 4 Pro** two-way bridge via `osascript -l JavaScript` (`app.evaluateJavascript`), serialized write queue, fast ~250ms single-item mutations with in-memory snapshot patching, native Single-Action Lists (`containsSingletonActions`), `Tag.forecastTag` sync, and custom folder-to-territory mapping.
  - `src/store.rs` & `src/seed.rs` — Persistent local JSON store (`~/Library/Application Support/com.liferealmatlas.app/realm-state.json`) and sidecar UI metadata (`map-meta.json`) with a 25-step undo stack, reorder, unstick micro-step splitter, and daily shutdown state.
  - `src/commands.rs` — Tauri `#[tauri::command]` IPC handlers invoked by `src/lib/api.ts`.
- `src/`
  - `App.tsx` — Optimistic UI layer, global hotkeys (`N`, `/`, `1`–`5`, `⌘K`, `⌘Z`, `Esc`), live 15s + window-focus OmniFocus sync, and First-Run Setup Wizard trigger.
  - `lib/api.ts` — Typed `@tauri-apps/api/core` `invoke()` transport.
  - `lib/gtd.ts` — Pure GTD engine: dynamic EN/HE shorthand parser, dynamic `Agenda: *` discovery, bilingual Verb Coach, 4-Criteria Engage scorer, Clarity 4-pillar trust meter, Unstick micro-step generator, Belt time budget, and 7-day Forecast grouper.
  - `lib/sound.ts` — Zero-dependency opt-in Web Audio tactile cues (default Off).
  - `components/OnboardingWizardModal.tsx` — 2-step first-run OmniFocus detection, Automation permission helper, and folder-to-territory mapper.
  - `components/ParchmentMap.tsx`, `RegionWorkspaceModal.tsx`, `CaptureAndEngageBar.tsx`, `ClearMistModal.tsx`, `GtdCockpitModals.tsx`, `PowerModals.tsx`, `RitualsAndHorizonModals.tsx`, `WalkRealmModal.tsx`, `ChronicleAndSettingsModals.tsx`.
- `public/` — Bespoke blank 10-realm Tolkien map (`tolkien-map.jpg`) and installable Omni Automation plug-ins (`LifeRealmAtlas.omnijs`, `SyncForecastTag.omnifocusjs`).
- `tests/gtd.test.ts` — Vitest unit test suite covering core GTD logic.
- `.github/workflows/` — Automated CI (`ci.yml`) and Apple Silicon + Intel `.dmg` release pipeline (`release.yml`).
