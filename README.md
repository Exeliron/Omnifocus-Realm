# Life Realm Atlas (`Omnifocus-Realm`)

A calm, visual, GTD-native **Tolkien ink-on-cream life map** built as a lightweight (~10 MB) native macOS desktop app (Tauri v2 + Rust) that syncs two-way with **OmniFocus 4 Pro**—designed to replace list overwhelm with clear spatial memory and zero-guilt loop closure.

- **100% Local & Private:** Talks directly to OmniFocus 4 Pro on your Mac via macOS Omni Automation (`osascript`). Zero cloud servers, zero accounts, zero telemetry.
- **Works With Your Existing OmniFocus Setup:** First-run Setup Wizard auto-detects your top-level OmniFocus folders (any language, including English & Hebrew) and lets you place them onto Middle-earth territories in one click.
- **Demo Mode Included:** Explore the full GTD cockpit and interactive map immediately even without OmniFocus installed.

---

## Download & Install (macOS)

1. Download the latest `.dmg` from **[GitHub Releases](https://github.com/Exeliron/Omnifocus-Realm/releases)**:
   - **Apple Silicon (M1 / M2 / M3 / M4):** `Life Realm Atlas_*_aarch64.dmg`
   - **Intel Mac:** `Life Realm Atlas_*_x64.dmg`
2. Open the `.dmg` and drag **Life Realm Atlas** into your **Applications** folder.
3. **First-launch Gatekeeper note (unsigned community build):**
   macOS Gatekeeper may display *"Life Realm Atlas is damaged / cannot be opened"* because this open-source release is not Apple-notarized. Clear the quarantine flag once in Terminal:
   ```bash
   xattr -cr "/Applications/Life Realm Atlas.app"
   ```
   *(Or go to **System Settings → Privacy & Security → Open Anyway**.)*
4. Open **OmniFocus 4 Pro**, launch **Life Realm Atlas**, and follow the 2-step Setup Wizard to grant macOS Automation permission and map your folders!

---

## Core Features

### 1. 10-Realm Tolkien Archival Continent Map
- **5 Core Realms** on Middle-earth territories (**The Shire**, **Bay of Belfalas**, **Fangorn Glade**, **Rhovanion**, **Eastern Keep**) + **Inbox** western gulf + **Someday / Maybe** southern archipelago.
- **5 Hidden Extra Realms:** Invisible at rest; click **`+ Add Area`** or `⌘K` to reveal open territories (`Forlindon`, `Enedwaith`, `Sea of Rhûn`, `South Gondor`, `Harlindon`)—extra OmniFocus folders claim open realms automatically with zero overlap.
- **Interactive Cartography:** Cursor-anchored wheel zoom, drag pan, crisp dash-dot borders, and **Smart Hover Previews** showing each region's top 3 immediate Next Actions.

### 2. Compact OmniFocus-Style Region Workspaces
- Clicking any Region opens a clean workspace with **Quick Next Actions** (native OmniFocus Single-Action Lists) above multi-step **Projects** (with GTD **"Done looks like:"** outcomes).
- Circular status checkboxes (red = overdue, amber = Today's Belt, dashed teal = Waiting, green = done), sequential connectors, hover-only actions, full RTL/LTR support (`dir="auto"`), inline editing, drag-to-reorder, and **Unstick This Loop** (3-step 5-minute micro-step splitter).

### 3. Complete GTD Cockpit
- **Always-On Rapid Capture (`N` or `/`):** Press `Enter` to dump to Inbox, or route in one line with optional **English & Hebrew shorthand**:
  - Region: `#<your-region-name>` (e.g. `#home #family #work` or `#בית #משפחה #עבודה`)
  - Context & Agendas: `@home @computer @phone @errands @agenda:Name` (or `@בית @מחשב @טלפון @סידורים`)
  - Time: `5m 15m 30m 1h` or `5ד 15ד 30ד 1ש` · Energy: `~low ~deep`
  - Due: `today / tomorrow / next week` or `היום / מחר / שבוע הבא`
  - Today's Belt: `!` · Waiting For: `waiting on Name` or `מחכה לשם`
- **Binary GTD Clarify + Verb Coach (`Clarify`):** Step-by-step *Is it actionable?* → bilingual **Verb Coach** → **2:00 Quick Strike timer** → Single Action / Waiting For / Multi-Step Project.
- **4-Criteria Engage + Do Now:** Filter by Context + Max Time (`≤5m / ≤15m / ≤30m`) + Energy (`Low / Med / Deep`).
- **Dynamic Waiting For & Agendas:** Automatically discovers every `Agenda: *` tag from your OmniFocus database, lets you add new agenda people inline, and groups Waiting For items by person with 1-click polite follow-up copy.
- **Daily Rituals, 7-Day Horizon & 3-Phase Weekly Review:** Morning Briefing (60s), Evening Shutdown Ritual, 3-hour Today's Belt budget, 7-day Due/Defer Forecast, and Mind Sweep triggers.

### 4. Optional Omni Automation Plug-ins
Downloadable directly inside **Settings**:
- `public/LifeRealmAtlas.omnijs` — Open Life Realm Atlas (`liferealmatlas://open`) directly from inside OmniFocus.
- `public/SyncForecastTag.omnifocusjs` — Sync arrived Defer dates with OmniFocus 4's native Forecast Tag across Mac, iPad, and iPhone.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `N` or `/` | Focus Rapid Capture bar |
| `1` – `5` | Open core Regions directly from the map |
| `⌘K` | Open Command Palette |
| `⌘Z` | Undo last action in Demo Mode (25-step stack) |
| `↑` / `↓` (or `j` / `k`) | Navigate tasks inside a Region Workspace |
| `Space` | Complete focused task |
| `E` / `F` / `D` | Inline Edit / Pin Today / Defer +1d on focused task |
| `Esc` | Close active modal or placement mode |

---

## Building from Source

Prerequisites: **macOS 12+**, **Node.js 20+**, and **Rust (`rustup`)**.

```bash
git clone https://github.com/Exeliron/Omnifocus-Realm.git
cd Omnifocus-Realm
npm install

# Run in development mode (Vite + native Tauri window)
npm run tauri dev

# Build production .app and .dmg
npm run tauri build

# Run unit tests (frontend Vitest + Rust cargo test)
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## License

MIT — see [LICENSE](LICENSE).
