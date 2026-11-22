# Obsidian Reader PWA ◈

An advanced, local-first Progressive Web App (PWA) reader for **EPUB, PDF, Audiobooks with synchronized transcripts, Comics (CBZ/CBR), and Markdown**, featuring an authentic **Obsidian-like dark workspace**, split-pane layout, bi-directional `[[wikilinks]]`, an interactive **2D Force-Directed Knowledge Graph**, and **Turso Edge Database synchronization with Zero-Knowledge Client-Side Encryption (AES-GCM-256)**.

🌐 **Live Reader PWA:** [https://obsidian-reader-pwa.vercel.app](https://obsidian-reader-pwa.vercel.app)  
✍️ **Live Atelier Writer PWA (Linked):** [https://obsidian-writer-pwa.vercel.app](https://obsidian-writer-pwa.vercel.app)

---

## ✨ Key Features

### 🔒 1. Turso Edge Database & Zero-Knowledge Encryption
- **Turso (LibSQL) Cloud Sync:** Edge-distributed SQLite synchronization over HTTP/WebSockets via `@libsql/client/web`.
- **Client-Side AES-256-GCM Encryption:** All notes, book records, highlights, and habit logs are encrypted in the browser using Web Crypto (`AES-256-GCM` + `PBKDF2` with 100,000 iterations).
- **Zero-Knowledge Architecture:** The remote Turso database stores only encrypted ciphertext, IVs, and salts. Only the client with the master passphrase can decrypt the data.
- **Bi-Directional Push & Pull:** One-click "Encrypt & Push to Turso" and "Pull & Decrypt from Turso" with real-time status badges in the Obsidian status bar.

### 📲 2. Cross-Device Vault Sync (Pair with 6-Character Code)
- **Zero-Friction Device Linking:** Get your personal library and notes on your phone, tablet, or another laptop without re-typing long database URLs or JWT tokens.
- **Temporary 15-Minute Link Code:** Generate a human-friendly pairing code (e.g. `VLT-8K2P`) on your primary computer.
- **Instant Cloud Pull:** Open the app on your second device, click **"Device Sync"** or enter the code in the clean slate view to instantly download your encrypted books, literature notes, and reading streaks.
- **Auto-Sync URL Links:** Supports 1-click shareable URLs (`https://your-domain.vercel.app/?sync=VLT-8K2P`) for instant pairing.

### 🔥 3. Reading Habit Meter & Streak Tracker
- **Daily Target Milestone:** Configurable reading goals (e.g. 20 min/day or 15 pages/day) with an animated circular progress ring.
- **Streak & Volume Counters:** Real-time current streak (days in a row), all-time longest streak, and total hours read.
- **Obsidian 30-Day Heatmap:** Visual activity calendar grid showing reading density and goal milestones.
- **Deep Reading Sprint Timer:** Built-in focus timer (Pomodoro / reading sprint) that automatically logs session minutes to your daily habit record.
- **One-Click Daily Note Export:** Automatically generates an Obsidian daily note (`Daily Reading Log - YYYY-MM-DD.md`) containing reading summaries, streak achievements, and quotes!

### 📖 3. Comprehensive Multi-Format Readers
- **EPUB Engine:** Reflowable chapters with customizable typography (Serif, Sans, Monospace), font sizing, line height, margins, chapter table of contents, and dark mode reading.
- **PDF Engine:** Vector canvas rendering, text selection, zoom controls (50%–200%), page thumbnail navigation, and highlight overlays.
- **Audiobook & Synced Transcripts:**
  - Interactive transcript viewer with word-by-word timing and seeking.
  - Click any sentence or word in the transcript to jump playback to that exact second.
  - **1-Click Quote Extraction:** Highlight any spoken quote to export it into an Obsidian markdown note with a backlink like `[[BookTitle#t=01:23]]`.
  - Built-in Speech Synthesis (TTS) reading aloud for any EPUB or PDF with live word follow-along.
  - Pitch-preserving variable speed (0.5x, 0.75x, 1x, 1.25x, 1.5x, 2.0x), sleep timers (15m, 30m, 45m, 60m), and MediaSession lockscreen controls.
  - Supports `.vtt`, `.srt`, and `.lrc` sidecar transcript files.
- **Comics & Manga (CBZ/CBR):** ZIP image sequence extraction with natural page sorting, single-page and double-page spread modes, and keyboard navigation.
- **Markdown & Text:** Instant rendering of `.md`, `.txt`, and `.fb2` files with task lists, callouts, and math.

### 🧠 4. Obsidian PKM & Knowledge Graph
- **Dockable Split Workspace:** Read on the left pane while capturing literature notes in the right markdown editor side-by-side (`Ctrl+3`).
- **Bi-Directional Linking:** Full support for `[[wikilinks]]` with live autocomplete.
- **Obsidian Callouts & Tags:** Support for `> [!NOTE]`, `> [!QUOTE]`, `> [!TIP]`, and `#tags`.
- **Interactive 2D Force-Directed Knowledge Graph:**
  - Visualizes connections between Books (sky blue), Notes (purple), Tags (emerald), and Quotes.
  - Physics simulation with repulsion, spring tension, and gravity.
  - Node dragging, zoom, pan, hover neighbor highlights, and direct click-to-open.
- **Command Palette (`Ctrl+P` / `Ctrl+K`):** Fast keyboard switcher for commands, books, notes, and the habit meter.

### 💾 5. Hybrid Local-First & PWA Architecture
- **File System Access API (Desktop):** Link a real directory or existing Obsidian vault on your computer to read and save `.md` notes straight to your disk.
- **IndexedDB & OPFS Fallback:** Seamless offline persistence on mobile devices with zero file permission prompts.
- **100% Offline PWA:** Service Worker caching and Web App Manifest conforming to the modern Web Install API (`navigator.install()` with `beforeinstallprompt` fallback).
- **Interactive Guided Onboarding Tour:** Tethered persistent tour overlay walking through every reader format and PKM feature.
### ✍️ 6. Atelier Writing Studio, RPG Levels & Time-Aware Quests
- **Dedicated 4th Primary Hub (`Ctrl+4`):** Full offline-first writing coach and stylometric rater integrated alongside your Obsidian Reader & Vault.
- **Hybrid Daily Quest Board & Interactive Writing Oracle:** Generates 3 daily quests (Vault/Highlight Synthesis, Targeted Weakest-Pillar Craft Drill, and Time-of-Day/Weekday Reflection) plus a 2-click **Ask Oracle** `<dialog>` wizard (Mood + Format) anchored to your books and notes.
- **Combined RPG Leveling & 4 Pillar Masteries:** Climb from *Novice Scribe* (Lv.1) to *Grand Laureate* (Lv.10) while leveling **Clarity**, **Cadence**, **Voice**, and **Volume** individually and unlocking 8 craft badges.
- **Full Obsidian Vault & Knowledge Graph Integration:** Rated drafts automatically save as Markdown files with YAML frontmatter (scores, XP, timezone, quest), appear in the 2D Knowledge Graph via `[[wikilinks]]`, and sync via Turso AES-256-GCM encryption.
- **Temporal Time & Date Awareness:** Powered by the `Temporal` API (`temporal-polyfill` fallback), `Temporal.PlainDate`, `Temporal.ZonedDateTime`, and `Intl.DurationFormat` — eliminating UTC midnight drift on streaks, showing live local clock & daily quest reset countdowns, and exporting DST-safe RFC 5545 `.ics` device calendar schedules with explicit IANA `TZID`.
- **Unified Reading + Writing Habits:** Reading and writing sessions combine into a single 30-day color-coded heatmap (Read / Write / Both) and unified streak tracker.

---

## 🎨 Themes Supported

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
