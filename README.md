# Lunaris & Solis — Twin Dark Moon Reader & Sunlit Writer PWAs ☾ ☀

Two local-first, offline-capable Progressive Web Apps designed as a calm reading-to-writing loop—connected by 1-tap passage reflection handoffs and an optional client-side encrypted Turso Edge Vault.

- **🌙 Lunaris — Dark Moon Reader & Obsidian Vault:** [https://lunaris-reader.vercel.app](https://lunaris-reader.vercel.app)  
  Obsidian-midnight (`lunaris-dark`) multi-format reader for **EPUB, PDF, multi-part Audiobooks with synced transcripts, Comics (CBZ/CBR), and Markdown notes**, with `[[wikilinks]]`, Reading Status & Favorites shelves, persistent sorting, and 1-tap reflection swaps into Solis.
- **☀️ Solis — Sunlit Atelier Writer Studio:** [https://solis-writer.vercel.app](https://solis-writer.vercel.app)  
  Warm sunlit ivory (`solis-light`) writing studio with **Sunlit Focus Mode**, warm encouragement & live word milestones, writing sprints, **Linked Lunaris Citations Drawer**, crash-safe multi-draft IndexedDB auto-save, 3-pillar stylometric coaching, and 1-click `.md` / `.html` / `Print PDF` export.

---

## 📸 Screenshots

### Lunaris — Library, Reading Status Shelves, Quote Recall & "Reflect in Solis"
![Lunaris Library Desktop](docs/screenshots/lunaris-library-desktop.png)

### Lunaris — EPUB Reader with 1-Tap Passage → Solis Selection Action
![Lunaris EPUB Reader Reflect in Solis](docs/screenshots/lunaris-reader-reflect.png)

### Solis — Sunlit Atelier Landing After Smart-Swap from Lunaris
![Solis Reflection Writing Studio](docs/screenshots/solis-reflect-studio.png)

### Mobile PWA Experience (Smart Same-Tab App Swap & Auto-Resume)
| Lunaris Mobile Reader (Auto-Resume) | Solis Mobile Studio (3-Tab PWA Nav) |
| :---: | :---: |
| ![Lunaris Mobile](docs/screenshots/lunaris-mobile.png) | ![Solis Mobile](docs/screenshots/solis-mobile.png) |

---

## ✨ Key Features

### ☾ ↔ ☀ 1. "Reflect in Solis" & Smart Companion Swap
- **Multi-Moment Reflection Prompts:** Natural nudges appear right on Lunaris Home (`ContinueReadingBanner`), inside the `BookDetailsDrawer` (overall or per saved highlight), and on the final chapter/page when you finish an EPUB or PDF.
- **1-Tap Passage → Solis:** Highlight any sentence in an EPUB, PDF, or Audiobook transcript and tap the amber **Solis** button to jump straight into writing about that passage.
- **Privacy-Safe `#reflect=` Handoff:** Book titles, locations, and quotes travel strictly inside the URL `#hash` fragment (scrubbed immediately on arrival, never sent to HTTP logs, and functional even without cloud sync).
- **Smart Swap Navigation:** Opens in the **same tab** on mobile viewports and installed standalone PWAs for a native app-switch feel, and in a **new tab** on desktop browsers so you can keep Lunaris and Solis side by side.
- **Non-Destructive Solis Landing:** Creates a fresh `Reflection on <Book>` WIP draft pre-seeded with the quote + `[[Book]]` wikilink, presents 3 one-tap starter prompt chips, includes a **Back to Lunaris** button, and never overwrites earlier unsaved WIP drafts.
- **Linked Reflections Tab & Markdown Export (`v0.3.0`):** `BookDetailsDrawer` includes a **Reflections** tab listing deduplicated Solis reflections and `[[wikilink]]` vault notes referencing the book—with inline expand/collapse, quick open in Vault or Solis, and 1-click **Export Highlights & Reflections (`.md`)** download.

### 📚 2. Smart Library Organization, Reading Status & Favorites
- **Reading Status Shelves:** Auto-derives `Want to Read` (`0%`), `Reading Now` (`1–95%`), and `Finished` (`≥96%`) from your reading progress, with 1-tap manual status override inside `BookDetailsDrawer` and swipeable scroll-snap filter pills (`All Books`, `Reading Now`, `Want to Read`, `Finished`, `★ Favorites`).
- **Favorites & Persistent Sorting:** Star favorite titles right on library cards and sort both the Library grid and Sidebar by **Recently Read**, **Title**, **Author**, **Progress**, **Recently Added**, or **Format** (ascending or descending), persisted across reloads.
- **Last-Opened Book Memory & Quote Recall:** Remembers your most recently opened book on return and greets you with a warm resume card plus a snippet from where you left off (and suggests the next volume in connected series).

### 📖 3. Multi-Format Local-First Readers (Lunaris)
- **EPUB Engine:** Reflowable chapters, customizable typography & margins, TOC navigation, non-destructive `TreeWalker` highlighting, and inline search.
- **PDF Engine:** Vector canvas rendering powered by `pdfjs-dist`, zoom & page navigation, real total-page persistence, highlight overlays, and touch-safe Home/Back teardown.
- **Audiobooks & Synced Transcripts:** Multi-part series auto-chaining, word-level seeking, 1-click quote extraction (`[[BookTitle#t=01:23]]`), pitch-preserving speed controls, sleep timer, AI transcription support, and MediaSession lockscreen controls.
- **Comics & Manga (CBZ/CBR):** Client-side archive extraction with single- and double-page spread modes.

### 📝 4. Obsidian-Compatible Markdown Vault
- **Focused Knowledge Workflow:** Clean, fast Markdown editor with split preview, dockable Reader + Notes split mode, `[[wikilinks]]` autocomplete, Obsidian callouts (`> [!NOTE]`, `> [!QUOTE]`), `#tags`, and backlinks—kept lightweight without a heavy graph canvas.
- **Literature Notes & Flashcards:** Generate structured Obsidian literature notes, daily reading logs (`Daily Reading Log - YYYY-MM-DD.md`), and spaced-repetition flashcards directly from your books and highlights.

### ☀️ 5. Solis — Sunlit Atelier Writer Studio
- **Warm Writing Encouragement:** Context-aware welcome-back cards, daily writing sparks, gentle 5-minute sprints, live celebratory word milestones (`25 / 100 / 250 / 500 words`), and post-save praise.
- **Sunlit Focus Mode & Sprint Timer:** Distraction-free serif canvas with a circular word-goal ring, 5/10/15/25/45-minute sprint timers, and 1-tap Sun/Moon theme toggle.
- **Stylometric Coaching & Critique Lens:** Real-time **Clarity**, **Cadence**, and **Voice** scoring, surgical rewrite hints, and non-mutating CSS Custom Highlight API overlays (`::highlight`) for passive voice, hedges, and crutch words.
- **Multi-Draft Auto-Save & Exports:** 600ms debounced IndexedDB WIP auto-save across multiple drafts, Linked Lunaris Citations Drawer, Daily Writing Quests, RPG craft leveling (`Lv.1`–`Lv.10`), and 1-click `.md`, `.html`, and `Print / PDF` export.

### 🔒 6. Pure BYOK Security, Encrypted `OBSYNC2_` QR Pairing & Controlled PWA Updates
- **Pure BYOK (Zero Shared Server Keys):** All cloud sync and optional Gemini AI features run strictly with your own personal Turso URL/token and Gemini API key entered in Settings—server-side fallback keys are disabled so no unauthenticated visitor can access a shared database or consume server AI quota.
- **Client-Side AES-256-GCM Encryption:** Notes, book metadata, chunked binary book files (512 KB chunks with per-chunk random IVs and AAD authentication), highlights, habit logs, and Solis writing state are encrypted in Web Workers using Web Crypto `AES-256-GCM` + `PBKDF2-SHA256` (`600,000` iterations for v2 payloads, backward-compatible with v1).
- **Serverless `OBSYNC2_` Encrypted QR & In-App Scanner (`v0.3.0`):** Cross-device pairing generates a self-contained, 10-minute expiring `OBSYNC2_` AES-256-GCM payload (`PBKDF2-HMAC-SHA256`, 600,000 iterations) with selectable unlock secrets (**Strong 16-Char Auto**, **Custom 12+ Chars**, or **6-Digit Quick PIN**) and an opt-in checkbox to include your BYOK Gemini API key and theme. The built-in scanner (`BarcodeDetector` with lazy `jsqr` fallback, camera toggle, and QR screenshot upload) keeps standalone mobile PWAs inside their own isolated IndexedDB storage; the legacy `/api/device-sync` relay is retired (`410 Gone`).
- **Sanitized Rendering & Controlled PWA Updates (`v0.3.0`):** Native Sanitizer API (`setHTML`) + lazy DOMPurify fallback for EPUB/Markdown rendering, ZIP-bomb guards, Fetch Metadata isolation, strict CSP/COOP/CORP/Permissions-Policy (`camera=(self)`) headers, and controlled Service Worker updates with an in-app **Update ready — Refresh** prompt and **What's New** dialog. See [SECURITY.md](SECURITY.md) for reporting vulnerabilities.

---

## 🛠️ Tech Stack & Architecture

| Layer | Technology |
| --- | --- |
| Framework | Next.js `16.4.6` (App Router, Turbopack, Cache Components) & React `19.3` |
| Styling | Tailwind CSS `4`, CSS custom properties (`lunaris-dark`, `solis-light`, and 6 additional themes) |
| Local Storage & Offline | IndexedDB (`idb-keyval`), Service Worker (`public/sw.js` — `lunaris-solis-v15`), Web App Manifests |
| Media & Document Engines | `pdfjs-dist` `6.5`, `JSZip`, `jsqr` (lazy fallback), HTML5 Audio + MediaSession API, `temporal-polyfill` |
| Security & Sanitization | Native Sanitizer API (`setHTML`) + lazy `dompurify`, strict CSP/COOP/CORP/Permissions-Policy, Fetch Metadata guards |
| Cloud Sync & Crypto | `@libsql/client/web` (BYOK Turso LibSQL), Web Crypto API (`AES-256-GCM` + `PBKDF2` 600k) in Web Workers |
| Optional AI Features | BYOK Google Gemini API (`/api/gemini`, `/api/gemini/tts`, `/api/gemini/transcribe` — user key required) |

### Twin-App Routing Model
Both PWAs are built from this single repository using `NEXT_PUBLIC_APP_MODE`:
- **Lunaris (Reader build):** `NEXT_PUBLIC_APP_MODE=reader` (default) — serves Lunaris at `/` and Solis locally at `/writer`.
- **Solis (Writer build):** `NEXT_PUBLIC_APP_MODE=writer` — serves Solis as the root PWA with `solis-light` theme, `Solis` icon, and `/writer-manifest.webmanifest`.

---

## 🎨 Themes Supported

- **Lunaris Dark Moon** (`lunaris-dark` — default for Lunaris)
- **Solis Sunlit Ivory** (`solis-light` — default for Solis)
- **Obsidian Dark** · **Obsidian OLED** (`#000000`) · **Nord Polar** · **Dracula** · **Warm Sepia** · **Obsidian Light**

---

## ⚡ Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAnd3rsonTorres%2Fobsidian-reader-pwa)

### Environment Variables

| Variable | Required | Purpose |
| --- | :---: | --- |
| `NEXT_PUBLIC_APP_MODE` | Optional | `'reader'` (default, Lunaris) or `'writer'` (Solis standalone PWA) |
| `NEXT_PUBLIC_READER_APP_URL` | Optional | Production URL of your Lunaris deployment (used for cross-app swaps) |
| `NEXT_PUBLIC_WRITER_APP_URL` | Optional | Production URL of your Solis deployment (used for cross-app swaps) |

> **Pure BYOK Architecture:** No database tokens or AI keys need to be placed in server environment variables. Configure your personal Turso LibSQL database, AES-256-GCM vault passphrase, and optional Google Gemini API key directly in **Settings** inside Lunaris or Solis.

---

## 🚀 Getting Started Locally

### Prerequisites
- Node.js `20+` (tested on Node `22 LTS`)
- `npm`

### Run Locally
```bash
# Clone the repository
git clone https://github.com/And3rsonTorres/obsidian-reader-pwa.git
cd obsidian-reader-pwa

# Install dependencies
npm install

# Run development server (Lunaris at / and Solis at /writer)
npm run dev

# Or build & run production bundle
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000) for **Lunaris** and [http://localhost:3000/writer](http://localhost:3000/writer) for **Solis** (local `#reflect=` swaps route automatically between `/` and `/writer`).

---

## ⌨️ Keyboard Shortcuts (Lunaris)

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + K` or `Ctrl/Cmd + P` | Open Command Palette / Quick Switcher |
| `Ctrl/Cmd + Shift + F` | Open Vault Spotlight Search |
| `Ctrl/Cmd + Shift + Z` | Toggle Immersive Zen Reading Mode (`Esc` to exit) |
| `Ctrl/Cmd + 1` | Open Book Library |
| `Ctrl/Cmd + 2` | Open Obsidian Markdown Notes |
| `Ctrl/Cmd + 3` | Open Habits & Reading Growth |
| `Ctrl/Cmd + 4` | Open Solis Writer Companion |
| `Ctrl/Cmd + N` | Create New Markdown Note |
| `Arrow Left / Right` | Previous / Next page or chapter |
| `Space` | Play / Pause Audiobook |

---

## 📄 Security & License

- **Security:** See [SECURITY.md](SECURITY.md) for the Pure BYOK threat model and private vulnerability reporting via GitHub Security Advisories.
- **License:** Released under the [MIT License](LICENSE).
