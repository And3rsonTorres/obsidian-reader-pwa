<div align="center">
  <p>
    <a href="https://lunaris-reader.vercel.app">
      <img src="public/icons/lunaris-icon.svg" alt="Lunaris icon" width="72" height="72" />
    </a>
    &nbsp;&nbsp;&nbsp;&nbsp;
    <a href="https://solis-writer.vercel.app">
      <img src="public/icons/solis-icon.svg" alt="Solis icon" width="72" height="72" />
    </a>
  </p>

  <h1>Lunaris &amp; Solis</h1>

  <p>
    <strong>Twin local-first, Pure BYOK Progressive Web Apps for a calm reading-to-writing loop.</strong><br />
    Read EPUBs, PDFs, synced audiobooks, comics, and Markdown in <em>Lunaris</em> — highlight a passage and cross straight into <em>Solis</em> to reflect, connected by optional client-side AES-256-GCM encrypted Turso sync and serverless QR pairing.
  </p>

  <p>
    <a href="https://github.com/And3rsonTorres/obsidian-reader-pwa/releases/tag/v0.4.0">
      <img src="https://img.shields.io/badge/release-v0.4.0-8b5cf6?style=flat-square" alt="Release v0.4.0" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-22c55e?style=flat-square" alt="MIT License" />
    </a>
    <img src="https://img.shields.io/badge/Next.js-16.4-111119?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16.4" />
    <img src="https://img.shields.io/badge/React-19-087ea4?style=flat-square&logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/sync-Pure%20BYOK%20%C2%B7%20AES--256--GCM-06b6d4?style=flat-square" alt="Pure BYOK AES-256-GCM" />
  </p>

  <p>
    <a href="https://lunaris-reader.vercel.app"><strong>Launch Lunaris ☾</strong></a>
    &nbsp;·&nbsp;
    <a href="https://solis-writer.vercel.app"><strong>Launch Solis ☀</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/And3rsonTorres/obsidian-reader-pwa/releases/tag/v0.4.0">Release Notes</a>
    &nbsp;·&nbsp;
    <a href="SECURITY.md">Security Policy</a>
    &nbsp;·&nbsp;
    <a href="#-deploy-to-vercel">Deploy to Vercel</a>
  </p>
</div>

---

## Table of Contents

- [Twin Apps at a Glance](#--twin-apps-at-a-glance)
- [How the Reading-to-Writing Loop Works](#-how-the-reading-to-writing-loop-works)
- [Screenshots](#-screenshots)
- [What's New in v0.4.0](#-whats-new-in-v040)
- [Key Features](#-key-features)
- [Security & Privacy Model](#-security--privacy-model)
- [Tech Stack & Project Structure](#-tech-stack--project-structure)
- [Deploy to Vercel](#-deploy-to-vercel)
- [Local Development](#-local-development)
- [Keyboard Shortcuts](#-keyboard-shortcuts-lunaris)
- [Creator, Acknowledgments & License](#-creator-acknowledgments--license)

---

## ☾ ☀ Twin Apps at a Glance

Both installable PWAs are built from this single repository via `NEXT_PUBLIC_APP_MODE` (`reader` or `writer`):

| App | Mode & Default Theme | Purpose | Offline Manifest | Live App |
| --- | --- | --- | --- | --- |
| **☾ Lunaris** | `reader` · `lunaris-dark` (midnight obsidian) | Multi-format reader (**EPUB, PDF, Audiobooks, CBZ/CBR, Markdown**), `[[wikilink]]` vault, **Commonplace Highlights Hub**, **AI Book Wisdom**, Reading Status & Favorites shelves, flashcards, and linked book reflections | `/manifest.webmanifest` | [lunaris-reader.vercel.app](https://lunaris-reader.vercel.app) |
| **☀ Solis** | `writer` · `solis-light` (sunlit ivory) | Calm distraction-free writing studio with **Sunlit Focus Mode**, sprint timers, live word milestones, stylometric coaching, Linked Lunaris Citations, gentle reminders, and `.md` / `.html` / PDF export | `/writer-manifest.webmanifest` | [solis-writer.vercel.app](https://solis-writer.vercel.app) |

Six additional built-in themes work across both apps: **Obsidian Classic**, **Obsidian OLED** (`#000000`), **Nord Polar**, **Dracula**, **Warm Sepia**, and **Clean Light**.

---

## 🔁 How the Reading-to-Writing Loop Works

```mermaid
flowchart LR
  L["☾ Lunaris Reader<br/>(EPUB · PDF · Audio · Vault)"]
  H["#reflect= URL Hash<br/>(client-only · scrubbed on arrival)"]
  S["☀ Solis Studio<br/>(Focus Mode · Milestones · Coaching)"]
  R["Book Details → Reflections &<br/>Vault → Commonplace Highlights"]
  T[("Optional BYOK Turso DB<br/>AES-256-GCM Ciphertext")]
  Q["OBSYNC2_ Encrypted QR<br/>(In-app camera / image scanner)"]

  L -- "1-tap passage or book reflect" --> H --> S
  S -- "Saved reflection linked via [[Book]]" --> R
  L <--> T
  S <--> T
  L -. "Pair phone / tablet" .-> Q -. "Unlock locally" .-> S
```

No account or cloud server is required to read, write, or hand off passages between Lunaris and Solis.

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

## 🆕 What's New in v0.4.0

> Full details live in the [v0.4.0 Release Notes](https://github.com/And3rsonTorres/obsidian-reader-pwa/releases/tag/v0.4.0) and inside the in-app **Settings → What's New** dialog.

- **Commonplace Highlights Hub (`Vault → Highlights`) & Daily Quote Resurface:** Browse, search, and filter highlights across every book by title, color, or `#tag`; edit margin notes & recolor inline; jump directly back to the book/page; turn any quote into an SM-2 flashcard or Solis reflection; bulk-export grouped Markdown; and revisit 3 deterministic daily quotes right on Library Home (with Shuffle & Dismiss).
- **AI Automatic Wisdom from Books Read + Permanent Deletion (`Growth → Wisdom`):** Automatically synthesizes 1–2 personal Wisdom cards once per book once you've read `≥10%`, highlighted a passage, or finished it—using a 3-tier Pure BYOK cascade (**BYOK Gemini Flash → Chrome on-device AI → offline book synthesis**), plus on-demand **Generate More** per book. Delete any AI or starter Wisdom card with an **Undo** toast; deletions persist via tombstones across encrypted Turso sync, and built-in starter cards auto-yield once personal Wisdoms exist (with **Show/Restore Starters** anytime).
- **100% Local-First Notification Center & `.ics` Calendar Reminders (Lunaris & Solis):** Viewport-aware Bell inbox with unread badge and opt-in Service Worker OS alerts (`notificationclick` deep-linking, zero push server or VAPID secrets). Independently toggle **Daily Highlight & AI Wisdom Digest**, **Reading & Writing Streak Nudge**, **Flashcards Due**, and **Live Solis Sprint / Audiobook Sleep Timers**, backed by **Quiet Hours**, a **Test Notification** button, and 1-click recurring **`.ics` calendar export** for guaranteed closed-app lock-screen alerts on iOS/Android.
- **Controlled PWA Cache (`lunaris-solis-v16`):** Non-disruptive **Update ready — Refresh** toast and updated **What's New** sheet across both Lunaris and Solis.

---

## ✨ Key Features

### ☾ ↔ ☀ 1. "Reflect in Solis" & Smart Companion Swap
- **Multi-Moment Reflection Prompts:** Appears on Lunaris Home (`ContinueReadingBanner`), inside `BookDetailsDrawer` (per book or per highlight), and on the final chapter/page when finishing an EPUB or PDF.
- **1-Tap Passage Handoff:** Highlight any text in an EPUB, PDF, or Audiobook transcript and tap **Solis** to open a fresh `Reflection on <Book>` draft pre-seeded with the quote, location, `[[Book]]` wikilink, and 3 starter prompt chips—never overwriting earlier unsaved WIPs.
- **Privacy-Safe `#reflect=` Transport:** Passage metadata travels solely inside the URL `#hash` fragment (scrubbed immediately on arrival and never logged in HTTP requests).
- **Smart Swap Navigation:** Switches in the **same tab** on mobile viewports and standalone installed PWAs, and opens in a **new tab** on desktop browsers for side-by-side reading and writing.
- **Closed-Loop Reflections Tab:** Revisit every Solis reflection and `[[wikilink]]` vault note right inside each book's drawer and export highlights + reflections together as clean Markdown with YAML frontmatter.

### 📚 2. Library Shelves, Reading Status & Resume Memory
- **Reading Status Shelves:** Auto-derives `Want to Read` (`0%`), `Reading Now` (`1–95%`), and `Finished` (`≥96%`) from reading progress, with 1-tap manual override inside `BookDetailsDrawer` and scroll-snap filter pills (`All Books`, `Reading Now`, `Want to Read`, `Finished`, `★ Favorites`).
- **Favorites & Persistent Sorting:** Star titles on library cards and sort both the grid and sidebar by **Recently Read**, **Title**, **Author**, **Progress**, **Recently Added**, or **Format** (ascending/descending), persisted across reloads.
- **Auto-Resume & Quote Recall:** Remembers your last-opened book on return, surfaces a warm resume card with a quote from where you left off, and suggests the next volume in connected series.

### 📖 3. Multi-Format Local-First Readers (Lunaris)
- **EPUB:** Reflowable chapters, typography & margin controls, TOC navigation, non-destructive `TreeWalker` highlighting, and inline search.
- **PDF:** Vector canvas rendering powered by `pdfjs-dist`, zoom & page navigation, persisted total-page counts, highlight overlays, and touch-safe Home/Back teardown.
- **Audiobooks & Synced Transcripts:** Multi-part series auto-chaining, word-level seeking, 1-click quote extraction (`[[BookTitle#t=01:23]]`), pitch-preserving speed control, sleep timer, optional AI transcription, and MediaSession lockscreen controls.
- **Comics & Manga (CBZ/CBR):** Client-side archive extraction with single- and double-page spread modes.

### 📝 4. Obsidian-Compatible Markdown Vault
- **Fast, Focused PKM:** Split preview Markdown editor, dockable Reader + Notes split mode, `[[wikilinks]]` autocomplete, Obsidian callouts (`> [!NOTE]`, `> [!QUOTE]`), `#tags`, and backlinks—kept lightweight with no heavy graph canvas.
- **Knowledge Exports:** Generate Obsidian literature notes, daily reading logs (`Daily Reading Log - YYYY-MM-DD.md`), combined highlights & reflections `.md` files, spaced-repetition flashcards, or full vault `.zip` backups.

### ☀️ 5. Solis — Sunlit Atelier Writer Studio
- **Gentle Daily Encouragement:** Context-aware welcome-back cards, daily writing sparks, 5-minute warm-up sprints, live word milestones (`25 / 100 / 250 / 500 words`), and post-save praise.
- **Sunlit Focus Mode & Sprint Timer:** Distraction-free serif canvas with circular word-goal ring, 5/10/15/25/45-minute timers, and instant Sun/Moon toggle.
- **Stylometric Coaching & Critique Lens:** Live **Clarity**, **Cadence**, and **Voice** scoring, concise rewrite hints, and non-mutating CSS Custom Highlight API (`::highlight`) overlays for passive voice, hedges, and crutch words.
- **Crash-Safe Auto-Save & Exports:** 600ms debounced multi-draft IndexedDB WIP saving, Linked Lunaris Citations Drawer, Daily Writing Quests, craft leveling (`Lv.1`–`Lv.10`), and 1-click `.md`, `.html`, and `Print / PDF` export.

---

## 🔒 Security & Privacy Model

Lunaris & Solis run in strict **Pure BYOK (Bring Your Own Key)** mode with zero shared server database or AI credentials.

| Layer | Implementation |
| --- | --- |
| **Local Storage** | All books, notes, highlights, habits, and drafts live locally in IndexedDB (`idb-keyval`). |
| **Cloud Vault Sync (Optional)** | Direct browser connection to your own Turso libSQL database; `/api/vault-sync` returns `403` for mutations. |
| **Client-Side E2EE** | Web Crypto `AES-256-GCM` + `PBKDF2-HMAC-SHA256` (`600,000` iterations on v2, backward-compatible with v1) executed in Web Workers; binary books split into 512 KB chunks with per-chunk IVs and AAD. |
| **Cross-Device Pairing** | Self-contained 10-minute expiring `OBSYNC2_` encrypted QR codes & `#sync=` hash links with in-app scanning (keeps standalone PWAs in isolated storage); legacy `/api/device-sync` returns `410 Gone`. |
| **Optional Gemini AI** | `/api/gemini`, `/api/gemini/tts`, and `/api/gemini/transcribe` require the user's own Gemini API key (`401` without `userApiKey`); on-device `window.ai` and offline synthesis work with no key. |
| **XSS & Archive Defense** | Native browser Sanitizer API (`setHTML()`) with lazy `DOMPurify` fallback, parse-time DOM pruning, and ZIP-bomb entry/size guards. |
| **HTTP Isolation** | Strict `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `COOP: same-origin-allow-popups`, `CORP: same-origin`, `Permissions-Policy: camera=(self), geolocation=(), microphone=(), payment=()`, and Fetch Metadata (`Sec-Fetch-Site`) API checks. |

To report a security issue privately, see [SECURITY.md](SECURITY.md).

---

## 🛠️ Tech Stack & Project Structure

| Layer | Technology |
| --- | --- |
| Framework | Next.js `16.4.6` (App Router, Turbopack, Cache Components) & React `19.3` |
| Styling | Tailwind CSS `4`, CSS custom properties, `@starting-style`, `::details-content`, Popover API, CSS Anchor Positioning |
| Offline & Storage | IndexedDB (`idb-keyval`), Service Worker ([`public/sw.js`](public/sw.js) — `lunaris-solis-v16`), Web App Manifests |
| Document & QR Engines | `pdfjs-dist` `6.5`, `JSZip`, `qrcode`, `jsqr` (lazy fallback), HTML5 Audio + MediaSession API |
| Cloud Sync & Crypto | `@libsql/client/web` (BYOK Turso), Web Crypto API (`AES-256-GCM` / `PBKDF2` 600k) in Web Workers |
| Sanitization & Polyfills | Native `setHTML()` + lazy `dompurify`, `@oddbird/popover-polyfill`, `invokers-polyfill`, `input-switch-polyfill`, `temporal-polyfill` |
| Icons | `lucide-react` + custom Lunaris & Solis SVG brand marks |

<details>
<summary><strong>Browse repository layout</strong></summary>

```text
.
├── docs/screenshots/        # Desktop & mobile screenshots embedded in this README
├── public/
│   ├── icons/               # Lunaris & Solis SVG PWA icons
│   ├── manifest.webmanifest # Lunaris PWA manifest
│   ├── writer-manifest.webmanifest # Solis standalone PWA manifest
│   └── sw.js                # Controlled-update & notificationclick Service Worker (lunaris-solis-v16)
├── src/
│   ├── app/
│   │   ├── api/             # BYOK Gemini endpoints, locked vault-sync, retired device-sync (410)
│   │   ├── writer/          # Embedded /writer route for Solis when running Lunaris locally
│   │   ├── globals.css      # Theme tokens & modern web primitive styles (.mwg-*)
│   │   └── page.tsx         # Lunaris workspace root (switches to Solis when APP_MODE=writer)
│   ├── components/          # Modular UI (readers, writing, notes, notifications, modals, pwa, habits, ai, layout)
│   ├── lib/                 # Storage, crypto worker bridge, Turso client, AI wisdom, notifications, parsers, export, security
│   ├── types/               # Shared TypeScript models (book, vault, writing, sync, habit, workspace)
│   └── workers/             # Dedicated Web Worker for AES-256-GCM encryption/decryption
├── LICENSE                  # MIT License
└── SECURITY.md              # Threat model & private vulnerability reporting guide
```

</details>

---

## ⚡ Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAnd3rsonTorres%2Fobsidian-reader-pwa)

Create one deployment for **Lunaris** (`NEXT_PUBLIC_APP_MODE=reader`) and, optionally, a second project pointing to the same repo for **Solis** (`NEXT_PUBLIC_APP_MODE=writer`).

| Variable | Required | Purpose |
| --- | :---: | --- |
| `NEXT_PUBLIC_APP_MODE` | Optional | `'reader'` (default, Lunaris) or `'writer'` (Solis standalone PWA) |
| `NEXT_PUBLIC_READER_APP_URL` | Optional | Production origin of your Lunaris deployment (defaults to `https://lunaris-reader.vercel.app`) |
| `NEXT_PUBLIC_WRITER_APP_URL` | Optional | Production origin of your Solis deployment (defaults to `https://solis-writer.vercel.app`) |

> **No backend secrets needed:** Do not put database tokens or Gemini keys into server environment variables. Configure your personal Turso URL/token, AES-256-GCM passphrase, and optional Gemini API key inside **Settings** in either PWA.

---

## 🚀 Local Development

### Prerequisites
- Node.js `20+` (tested on Node `22 LTS`)
- `npm`

### Commands
```bash
git clone https://github.com/And3rsonTorres/obsidian-reader-pwa.git
cd obsidian-reader-pwa
cp .env.example .env.local   # optional — defaults work out of the box
npm install
npm run dev
```

Open `http://localhost:3000` for **Lunaris** and `http://localhost:3000/writer` for **Solis** (local `#reflect=` swaps route automatically between `/` and `/writer`).

| Script | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Build the optimized production bundle (Turbopack) |
| `npm start` | Serve the compiled production build |
| `npm run lint` | Run ESLint across the repository |

---

## ⌨️ Keyboard Shortcuts (Lunaris)

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + K` or `Ctrl/Cmd + P` | Open Command Palette / Quick Switcher |
| `Ctrl/Cmd + Shift + F` | Open Vault Spotlight Search |
| `Ctrl/Cmd + Shift + Z` | Toggle Immersive Zen Reading Mode (`Esc` to exit) |
| `Ctrl/Cmd + 1` – `4` | Switch between Library (`1`), Vault Notes (`2`), Habits (`3`), and Solis (`4`) |
| `Ctrl/Cmd + N` | Create a new Markdown note |
| `Arrow Left / Right` | Previous / next page or chapter |
| `Space` | Play / pause audiobook |

---

## 💜 Creator, Acknowledgments & License

Created and maintained by **[Anderson Torres (`@And3rsonTorres`)](https://github.com/And3rsonTorres)** — also credited inside **Settings → Creator & Acknowledgments** in both Lunaris and Solis.

### Acknowledgments
- Inspired by **[Obsidian](https://obsidian.md)** and the broader local-first, plain-text `[[wikilink]]` knowledge community.
- Built on top of outstanding open-source projects: **[Next.js](https://nextjs.org)**, **[React](https://react.dev)**, **[Tailwind CSS](https://tailwindcss.com)**, **[Mozilla PDF.js](https://mozilla.github.io/pdf.js/)**, **[Turso / libSQL](https://turso.tech)**, **[JSZip](https://stuk.github.io/jszip/)**, **[DOMPurify](https://github.com/cure53/DOMPurify)**, **[idb-keyval](https://github.com/jakearchibald/idb-keyval)**, **[node-qrcode](https://github.com/soldair/node-qrcode)**, **[jsQR](https://github.com/cozmo/jsQR)**, **[Lucide](https://lucide.dev)**, **[OddBird Popover Polyfill](https://github.com/oddbird/popover-polyfill)**, **[Invokers Polyfill](https://github.com/keithamus/invokers-polyfill)**, **[input-switch-polyfill](https://github.com/nicolo-ribaudo/input-switch-polyfill)**, and **[temporal-polyfill](https://github.com/fullcalendar/temporal-polyfill)**.
- Optional book cover & synopsis enrichment via Open Library and the iTunes Search API.

### License
Released under the **[MIT License](LICENSE)** © 2026 Anderson Torres.
