# Lunaris & Solis — Twin Dark Moon Reader & Sunlit Writer PWAs ☾ ☀

Two seamlessly linked, local-first Progressive Web Apps powered by a shared zero-knowledge encrypted Turso Edge Vault:

- 🌙 **Lunaris (Dark Moon Reader & Obsidian Vault):** [https://obsidian-reader-pwa.vercel.app](https://obsidian-reader-pwa.vercel.app)  
  Deep Obsidian Midnight (`lunaris-dark`) reader for **EPUB, PDF, multi-part Audiobooks with synchronized transcripts, Comics (CBZ/CBR), and Markdown**, with bi-directional `[[wikilinks]]` and an interactive 2D Force-Directed Knowledge Graph.
- ☀️ **Solis (Sunlit Atelier Writer Studio):** [https://obsidian-writer-pwa.vercel.app](https://obsidian-writer-pwa.vercel.app)  
  Warm Sunlit Ivory (`solis-light`) writing studio with **Sunlit Focus Mode**, circular word-goal progress ring, writing sprint timer, **Linked Lunaris Highlights & Citation Drawer**, crash-safe multi-draft IndexedDB auto-save, 1-click `.md`/`.html`/`Print PDF` export, RPG craft leveling, and 1-tap Sun/Moon theme switching.

---

## ✨ Key Features

### 🔒 1. Turso Edge Database & Zero-Knowledge Encryption
- **Turso (LibSQL) Cloud Sync:** Edge-distributed SQLite synchronization over HTTP/WebSockets via `@libsql/client/web` and a strictly allowlisted managed proxy (`/api/vault-sync`).
- **Client-Side AES-256-GCM Encryption:** All notes, book records, encrypted book chunks, highlights, habit logs, and Solis writing drafts are encrypted in the browser using Web Crypto (`AES-256-GCM` + `PBKDF2` with 100,000 iterations).
- **Zero-Knowledge Architecture:** The remote Turso database stores only encrypted ciphertext, IVs, and salts. Only the client with the master passphrase can decrypt the data.
- **Bi-Directional Push & Pull:** One-click sync across Lunaris & Solis with automatic highlight syncing so Lunaris quotes appear directly inside Solis's Citations Drawer.

### 📲 2. Cross-Device Vault Sync (QR, Magic `#sync=` Link, Code & `.vaultsync`)
- **Zero-Friction Device Linking:** Sync your personal library, highlights, and drafts between phone, tablet, and desktop without typing database credentials.
- **Temporary 15-Minute Link Code & QR Pairing:** Generate a pairing code (e.g. `VLT-8K2P`), scan a scannable QR code, or open a `#sync=` / `#handoff=` magic link where the passphrase stays strictly in the URL hash fragment (never sent to servers).
- **Offline `.vaultsync` Backup:** Export or import an encrypted `.vaultsync` bundle even without internet access.

### 🔥 3. Reading & Writing Habit Meter & Streak Tracker
- **Daily Target Milestone:** Configurable daily goals with circular progress rings.
- **Unified Reading + Writing Heatmap:** Reading and writing sessions combine into a single 30-day color-coded heatmap (Read / Write / Both) and unified streak tracker.
- **One-Click Daily Note Export:** Automatically generates an Obsidian daily note (`Daily Reading Log - YYYY-MM-DD.md`) containing reading summaries, streak achievements, and quotes.

### 📖 4. Comprehensive Multi-Format Readers (Lunaris)
- **Zero-Freeze Chunked Uploads & Connected Series:** Multi-part audiobooks and book series automatically connect in sequence with seamless auto-play-next.
- **EPUB Engine:** Reflowable chapters with customizable typography, chapter TOC, and highlighting.
- **PDF Engine:** Vector canvas rendering, zoom controls, page navigation, and highlight overlays.
- **Audiobook & Synced Transcripts:** Word-level seeking, 1-click quote extraction (`[[BookTitle#t=01:23]]`), pitch-preserving speed controls, sleep timers, and MediaSession lockscreen controls.
- **Comics & Manga (CBZ/CBR):** ZIP image sequence extraction with single/double-page spread modes.

### 🧠 5. Obsidian PKM & Knowledge Graph
- **Dockable Split Workspace:** Read on the left pane while capturing literature notes on the right (`Ctrl+3`).
- **Bi-Directional Linking:** Full support for `[[wikilinks]]`, callouts (`> [!NOTE]`, `> [!QUOTE]`), and `#tags`.
- **Interactive 2D Force-Directed Knowledge Graph:** Visualizes Books, Notes, Solis Drafts, Tags, and Quotes.

### ☀️ 6. Solis — Sunlit Atelier Writer Studio
- **Sunlit Focus Mode & Writing Sprint Timer:** Fullscreen distraction-free serif writing canvas with an accessible circular word-goal progress ring, 10/15/25/45m writing sprint timer, and 1-tap Sun/Moon theme switcher.
- **Linked Lunaris Citations Drawer:** Browse synced Lunaris highlights, books, and vault notes side-by-side and insert formatted Markdown citations (`> "quote"\n— [[Book]]`) in 1 tap.
- **Crash-Safe Multi-Draft Workspace & Export:** 600ms debounced IndexedDB auto-save across multiple WIP drafts plus 1-click `.md`, `.html`, and `Print / PDF` export.
- **Daily Quest Board, Writing Oracle & RPG Leveling:** Climb from *Novice Scribe* (Lv.1) to *Grand Laureate* (Lv.10) across **Clarity**, **Cadence**, **Voice**, and **Volume**, powered by the `Temporal` API.

---

## 🎨 Themes Supported

- **Lunaris Dark Moon** (`lunaris-dark` — Default for Lunaris Reader: obsidian midnight & lunar violet)
- **Solis Sunlit Ivory** (`solis-light` — Default for Solis Writer: warm sunlit paper & solar gold)
- **Obsidian Dark** (Classic graphite & purple `#7c3aed`)
- **Obsidian OLED** (Pure pitch black `#000000`)
- **Nord Polar** (Arctic slate `#2e3440` & frost blue `#88c0d0`)
- **Dracula** (Vampire dark `#282a36` & pink `#ff79c6`)
- **Warm Sepia** (Paper & ink reading mode)
- **Obsidian Light** (Clean daytime light theme)

---

## ⚡ Deploy to Vercel (1-Click)

Deploy your own personal instance of Obsidian Reader PWA to Vercel with zero configuration:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAnd3rsonTorres%2Fobsidian-reader-pwa&env=NEXT_PUBLIC_TURSO_DATABASE_URL,NEXT_PUBLIC_TURSO_AUTH_TOKEN&envDescription=Optional%20Turso%20Database%20URL%20and%20Auth%20Token%20for%20encrypted%20cloud%20sync)

### Automatic GitHub Integration:
1. Click the **Deploy with Vercel** button above or go to [vercel.com/new](https://vercel.com/new).
2. Select or import your GitHub repository: `And3rsonTorres/obsidian-reader-pwa`.
3. *(Optional)* Provide Environment Variables:
   - `NEXT_PUBLIC_TURSO_DATABASE_URL`: Your Turso LibSQL URL (`libsql://...`).
   - `NEXT_PUBLIC_TURSO_AUTH_TOKEN`: Your Turso database authentication token.
   *(Note: You can also configure or leave these blank and enter them directly in the app's settings at any time).*
4. Click **Deploy**. Vercel will build the Next.js app, configure the PWA service worker with optimal cache headers, and provide your live HTTPS URL.

---

## 🚀 Getting Started Locally

### Prerequisites
- Node.js 18+ or 20+ (Node 24 LTS tested)
- npm or pnpm

### Installation
```bash
# Clone the repository
git clone https://github.com/And3rsonTorres/obsidian-reader-pwa.git
cd obsidian-reader-pwa

# Install dependencies
npm install

# Run dev server
npm run dev

# Or build static export PWA
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+P` / `Ctrl+K` | Open Command Palette / Quick Switcher |
| `Ctrl+G` | Open Knowledge Graph View |
| `Ctrl+1` | Open Book Library |
| `Ctrl+2` | Open Markdown Notes |
| `Ctrl+3` | Toggle Split View (Reader + Notes) |
| `Ctrl+N` | Create New Obsidian Note |
| `Arrow Left / Right` | Next / Previous page or chapter |
| `Space` | Play / Pause Audio or Page Down |


