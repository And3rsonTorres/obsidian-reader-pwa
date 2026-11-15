# Obsidian Reader PWA ◈

An advanced, local-first Progressive Web App (PWA) reader for **EPUB, PDF, Audiobooks with synchronized transcripts, Comics (CBZ/CBR), and Markdown**, featuring an authentic **Obsidian-like dark workspace**, split-pane layout, bi-directional `[[wikilinks]]`, and an interactive **2D Force-Directed Knowledge Graph**.

---

## ✨ Key Features

### 📖 1. Comprehensive Multi-Format Readers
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

### 🧠 2. Obsidian PKM & Knowledge Graph
- **Dockable Split Workspace:** Read on the left pane while capturing literature notes in the right markdown editor side-by-side (`Ctrl+3`).
- **Bi-Directional Linking:** Full support for `[[wikilinks]]` with live autocomplete.
- **Obsidian Callouts & Tags:** Support for `> [!NOTE]`, `> [!QUOTE]`, `> [!TIP]`, and `#tags`.
- **Interactive 2D Force-Directed Knowledge Graph:**
  - Visualizes connections between Books (sky blue), Notes (purple), Tags (emerald), and Quotes.
  - Physics simulation with repulsion, spring tension, and gravity.
  - Node dragging, zoom, pan, hover neighbor highlights, and direct click-to-open.
- **Command Palette (`Ctrl+P` / `Ctrl+K`):** Fast keyboard switcher for commands, books, and notes.

### 💾 3. Hybrid Local-First & PWA Architecture
- **File System Access API (Desktop):** Link a real directory or existing Obsidian vault on your computer to read and save `.md` notes straight to your disk.
- **IndexedDB & OPFS Fallback:** Seamless offline persistence on mobile devices with zero file permission prompts.
- **100% Offline PWA:** Service Worker caching and Web App Manifest conforming to the modern Web Install API (`navigator.install()` with `beforeinstallprompt` fallback).
- **Interactive Guided Onboarding Tour:** Tethered persistent tour overlay walking through every reader format and PKM feature.
- **Clean Slate + 1-Click Demo Suite:** Starts clean for your own books, with an instant toggle to load rich sample books, audiobooks with synced transcripts, comics, and pre-linked notes.

---

## 🎨 Themes Supported

- **Obsidian Dark** (Classic graphite & purple `#7c3aed`)
- **Obsidian OLED** (Pure pitch black `#000000`)
- **Nord Polar** (Arctic slate `#2e3440` & frost blue `#88c0d0`)
- **Dracula** (Vampire dark `#282a36` & pink `#ff79c6`)
- **Warm Sepia** (Paper & ink reading mode)
- **Obsidian Light** (Clean daytime light theme)

---

## 🚀 Getting Started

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
