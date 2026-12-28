# Smart Video Player Pro

A desktop-first, privacy-focused **web video learning studio** built with **React 19, TypeScript, Vite, Web Audio API, File System Access API, and IndexedDB** — engineered for self-learners studying large local course libraries, direct video streams, and YouTube lectures.

**Live Website:** [https://shalinchaudhary.me/smart-video-player-pro/](https://shalinchaudhary.me/smart-video-player-pro/)

> **No Backend · Zero Video Duplication · Desktop-First (`≥ 1024px`)**
> Link multi-hundred-GB local course folders directly from your PC or external SSD without copying videos into browser storage, annotate paused frames with an MS-Paint studio, write multi-page lecture notebooks with a draggable video PiP, and export clean offline Landscape A4 PDFs.

---

## Table of Contents

1. [Direct Local Folder Playback (Zero Duplication)](#1-direct-local-folder-playback-zero-duplication)
2. [Cinema Player, Smart Adaptive Pace & Audio DSP](#2-cinema-player-smart-adaptive-pace--audio-dsp)
3. [Closed Captions (CC), Bulk Subtitles & Concept Lookup](#3-closed-captions-cc-bulk-subtitles--concept-lookup)
4. [Fullscreen Pause MS-Paint Studio](#4-fullscreen-pause-ms-paint-studio)
5. [Fullscreen Whiteboard Notebook Mode](#5-fullscreen-whiteboard-notebook-mode)
6. [Offline Landscape A4 PDF Export](#6-offline-landscape-a4-pdf-export)
7. [Home Hub, Per-Playlist Analytics, Planner & Focus Timer](#7-home-hub-per-playlist-analytics-planner--focus-timer)
8. [Data Safety, Backup & Recovery](#8-data-safety-backup--recovery)
9. [4 Switchable Themes](#9-4-switchable-themes)
10. [Keyboard Shortcuts](#10-keyboard-shortcuts)
11. [Privacy Boundary & Honest Limitations](#11-privacy-boundary--honest-limitations)
12. [Project Structure](#12-project-structure)
13. [Local Development, Tests & Build](#13-local-development-tests--build)

---

## 1. Direct Local Folder Playback (Zero Duplication)

- **File System Access API (`showDirectoryPicker`, read-only)**: Link entire local course folders or external SSDs directly. Only lightweight directory/file handles and study metadata are stored in IndexedDB — **video files, blobs, and ArrayBuffers are never copied into IndexedDB, Cache Storage, or OPFS**.
- **On-Demand Streaming**: Plays local videos via `handle.getFile()` + `URL.createObjectURL()` and revokes unused object URLs automatically when switching lectures.
- **Safe Folder Reconnection**: Automatically checks folder permissions via `queryPermission()`. After a browser restart or drive reconnect, a single-click **Reconnect Folder** (`requestPermission()`) or **Choose Folder…** relink restores playback while preserving every playlist ID, resume timestamp, bookmark, subtitle track, and watch heatmap.
- **Honest Storage Breakdown**: `See My Progress → Storage` displays **Actual Browser Storage Used** separately from **Linked Original Videos on Disk**, plus a safe cleanup button for removing any legacy cached blobs without touching handles or study progress.
- **Additional Media Sources**: Also supports individual local video files (`.mp4`, `.webm`, `.mkv`), direct external video URLs (with automatic CORS-safe fallback), and YouTube video/playlist links (auto-normalizing `watch`, `youtu.be`, `shorts`, and `live` URLs).

---

## 2. Cinema Player, Smart Adaptive Pace & Audio DSP

- **Precision Playback Speed**: Smooth `0.25×` – `4.0×` playback for local/direct videos (up to `2.0×` on YouTube) with pitch preservation, quick speed buttons, fine-tune slider, right-click speed cycling, `<` / `>` keyboard shortcuts, and **Hold `Space` (`> 480 ms`)** for temporary `2.0×` speed.
- **Smart Adaptive Speech Pace (`1.0×` ↔ `2.0×`)**: Analyzes live pre-EQ speech audio via Web Audio alongside subtitle word density and next-cue lookahead. Automatically speeds up slow pauses or casual talk up to `2.0×`, applies an instant voice-onset brake back to `1.0×` during dense or fast technical explanations, and briefly holds `1.0×` after rewinding (**Focus Replay**).
- **Web Audio 5-Band EQ & 300% Volume Boost**: Built-in 5-band equalizer (`60 Hz`, `230 Hz`, `910 Hz`, `3.6 kHz`, `14 kHz`), 6 presets (`Flat`, `Voice / Lecture`, `Deep Bass`, `Treble Clarity`, `Late Night`, `Cinema`), **Mono Mix** (fixes single-ear lecture recordings), up to `300%` gain boost, and a live 16-bar frequency spectrum visualizer.
- **Waveform Seekbar & Rewatch Heatmap**: Decodes short local tracks (`≤ 30 min`, `≤ 45 MB`, abortable and cached in IndexedDB) into a 128-bar audio waveform paired with a 24-bucket personal rewatch intensity overlay, hover preview thumbnails, bookmark pins, chapter ticks, and `-10s` / `+10s` controls.
- **Video Filters, Transform & Gestures**:
  - Presets: `Standard`, `Cinema`, `Night Study`, `Whiteboard+`, `Dark Slides` (invert), plus Brightness, Contrast, Saturation, Zoom (`100%–200%`), `90°` Rotate, and Horizontal Flip.
  - Mouse wheel over video: **right half** adjusts Volume (`±5%`), **left half** adjusts Brightness (`±5%`), and **`Shift + Wheel`** seeks (`±5s`).
  - Live **Ambient Mode** glow, **Theater Mode**, Native Picture-in-Picture, and a **draggable 4-corner Mini-Player** that keeps video and audio running when navigating to Home, Analytics, Planner, or Guide.
- **A–B Segment Loop & `.webm` Clip Export**: Mark `A` (`[`) and `B` (`]`) to repeat a tricky explanation continuously, or export the exact A–B segment as a `.webm` video clip.
- **Flat Numbered Playlist Sidebar**: Keeps all imported lectures in one clean numbered list (`01, 02, ...`) with drag-and-drop reordering, accessible Move Up / Move Down buttons, OS Media Session hardware keys, Stats for Nerds (`D`), HD PNG frame snapshot (`Shift + S`), and **Undo Removed Lectures**.

---

## 3. Closed Captions (CC), Bulk Subtitles & Concept Lookup

- **Single & Bulk `.SRT` / `.VTT` Loading**: Load a subtitle file for the current video, or use **Pick Subtitle Folder / Pick Multiple `.SRT`/`.VTT` Files** to batch-match subtitles across every lecture in a playlist automatically.
- **Clean Caption Rendering**: Toggleable CC (`C`), YouTube karaoke timestamp stripping, timing sync offset, optional live audio-detected sound cues such as `[music]`, and optional browser `SpeechRecognition` live captions (`en-IN`, `hi-IN`, `gu-IN`, `en-US`) when no subtitle file is attached.
- **Instant Concept & Word Lookup**: Click any word directly inside the captions (or open Quick Lookup from the CC menu) to pause automatically and view definitions and translations in **English**, **हिन्दी**, or **ગુજરાતી**, listen to pronunciation, copy the explanation, or save the term directly to your lecture bookmarks. Uses a built-in offline study glossary first, with optional online dictionary/Wikipedia/translation fallback when connected.

---

## 4. Fullscreen Pause MS-Paint Studio

Pausing inside **Fullscreen** unlocks a full-featured, single-row MS-Paint annotation ribbon directly over the paused video frame — while automatically shutting off disruptive playback shortcuts (`F`, `T`, `M`, `B`, `J`, `L`, `0`–`9`) so typing or drawing never triggers accidental actions.

- **Authentic MS-Paint `Select` Tool**: Drag a rectangular marquee to select multiple strokes/shapes/text at once, `Shift + Click` to toggle items, resize using all **8 white square handles** (`NW`, `N`, `NE`, `E`, `SE`, `S`, `SW`, `W`), move groups, recolor live, copy/cut/paste/duplicate (`Ctrl+A/C/X/V/D`), delete (`Delete`/`Backspace`), nudge with Arrow keys, or **hold `Space` + drag** (Hand-Clone mode) to pull unlimited copies.
- **Tools & Brushes**: Pencil (with custom Paint pencil cursor), Fill Bucket, Text Box (`Tab` shortcut; click anywhere to place, `Enter` prints onto the canvas, `Shift + Enter` inserts a newline, rich formatting `px` / Bold / Italic / Underline / Strike / Align / Fill), Eraser, Eyedropper, Zoom, and 4 brush styles (`Pen`, `Highlighter`, `Calligraphy`, `Dashed`) with `2–16 px` stroke width (default `7 px`).
- **24 Vector Shapes**: Line, Dashed Line, Arrow, Double Arrow, Curved Arc, Rectangle, Rounded Rectangle, Oval, Triangle, Right Triangle, Diamond, Pentagon, Hexagon, Octagon, Parallelogram, Star, Cross, X–Y Axes, Curly Bracket, Callout, and 4 Block Arrows (Right, Left, Up, Down).
- **20-Color Swatch Palette + Custom Picker** and compact vertical **History** (`Undo`, `Redo`, `Clear`).
- **Studio Utilities & Split Sidebar**: Slide-in Studio Sidebar (`Notes & PDF Queue`, `FX / EQ`, `Focus Timer`), green **`✓` Save-to-PDF Queue** button, Full Screenshot, drag-to-select Area Crop, Quick Note Pad, Scientific Calculator, and 1-click **PDF** export.
- **Quick Bookmark Note (`B`)**: Press `B` during playback to pause, capture the current video frame thumbnail, write a timestamped note, save it to Studio Tools Notes, and resume.

---

## 5. Fullscreen Whiteboard Notebook Mode

Launch **Notebook Mode** right from the fullscreen controls to write structured multi-page lecture notes without leaving the player.

- **Full-Width Multi-Page Paper**: Up to **100 virtualized pages** per lecture with `Lined`, `Plain`, or `Grid` paper styles. Scrolling past the bottom of the last page automatically adds a fresh page.
- **Click-Anywhere Live Row Cursor**: Click anywhere on a page to place a blinking cursor directly inside that row and start typing immediately (`Enter` commits the text onto the line and moves to the next row; `Shift + Enter` adds a newline), with inline formatting (`A-` / `px` / `A+`, Bold, Italic, Underline, Strike, Align).
- **Full MS-Paint Drawing Ribbon**: Shares the same single-row ribbon (`Select` marquee/8-handle resize/clipboard/Hold-`Space` clone, Pencil, Fill Bucket, Highlighter, Eraser, Brushes, all **24 Shapes**, 20+ colors, vertical Undo/Redo, Paper Style selector, and Calculator), plus vertically stacked top-right in-page `Clear`/`Delete` controls and a clean bottom-right `Page N` label.
- **Draggable, Minimizable & Maximizable Corner Video PiP**: Keep watching or listening to the lecture in a movable floating corner window while writing. Minimize shrinks it to a compact `AUDIO` pill; closing it pauses playback; clicking **`Back to Video`** returns directly to Fullscreen and resumes playback automatically.
- **Auto-Hiding Footer & RAM-First Drafts**: The bottom bar auto-hides like a desktop taskbar while writing and slides back when you move the cursor to the bottom edge — offering **`Back to Video`**, instant **`Page 1`** jump, page selector, **`+ Add Page`**, and **`Save & PDF`**. Active drafts stay in RAM (zero disk writes while typing/drawing) and persist vector pages to IndexedDB when you export PDF.

---

## 6. Offline Landscape A4 PDF Export

- **100% Client-Side PDF 1.4 Generator**: Zero third-party PDF packages and zero internet connection required (`src/lib/pdfExport.ts` & `src/lib/whiteboardExport.ts`).
- **Clean Landscape A4 Output (`842 × 595 pt`)**: Exports both paused video study slides (with all vector drawings/text flattened over the frame) and multi-page whiteboard notebooks as full-bleed Landscape A4 sheets in natural page/creation order with a minimal single-line micro-footer.

---

## 7. Home Hub, Per-Playlist Analytics, Planner & Focus Timer

- **Home Hub**: Live digital clock, daily study streak & goal progress bar, instant search + `Ctrl + K` Command Palette, playlist filters (`All`, `Local`, `In Progress`, `Notes`), **`INSTALL APP`** button for installing as a standalone Desktop PWA (also accessible from the `☰` Quick Menu and `Ctrl + K`), custom playlist cover uploader (local image, URL, or studio gradient), **Customize Hub** modal, and an optional **Local Profile + 4–6 digit PIN Lock Screen**.
- **Per-Playlist & Global Analytics (`#analytics`)**: View stats across **All Playlists** or isolate any individual playlist. Includes adaptive **Monthly** and **365-Day Yearly** study heatmaps that track each playlist from its own **`START`** date (so courses added months later display accurate per-course progress and consistency), current/best streaks, **Course ETA Predictor**, and **Time Saved** from `>1×` playback.
- **Study Planner (`#planning`)**: Calendar scheduler with bulk multi-lesson scheduling, status tracking (`Scheduled`, `In Progress`, `Completed`, `Missed`), and automatic completion sync when you finish lectures.
- **Focus / Sleep Timer & Break Screen**: App-level wall-clock timer (keeps running even if the Studio Sidebar is closed) with presets + custom minute input and optional auto-pause at `0:00` that opens an animated full-screen break overlay (*Keep Break · Eat Food · Go to Walk* with Stay Paused, Resume, or `+15 min`).

---

## 8. Data Safety, Backup & Recovery

- **IndexedDB Primary + Compact Mirror**: Saves full library state in IndexedDB (`smart-video-player-pro-state`) with a lightweight `localStorage` fallback mirror and throttled **live playback progress** saves that persist resume timestamps without rewriting heavy playlists on every second.
- **Versioned SHA-256 JSON Backup & Restore**: Export your entire workspace (playlists, progress, notes, bookmarks, whiteboard pages, settings, planner, daily stats) to a checksum-verified `.json` file. Restoring previews counts beforehand, saves an automatic safety copy, verifies integrity across reload, and supports **1-click Undo last restore**.
- **Cross-Tab Protection & Undo Removed Lectures**: Detects simultaneous open tabs to prevent accidental overwrites (`TabNotice`), and shows an **Undo** bar after deleting lectures so accidental removals can be restored cleanly.
- **Installable Desktop PWA & Offline App Shell**: Subpath-scoped Web App Manifest (`manifest.webmanifest` with `192×192`, `512×512`, and maskable PNG icons) + Service Worker (`sw.js`, network-first HTML + media byte-range bypass). Click **`INSTALL APP`** on the Home Hub (or **`☰` Quick Menu → `INSTALL DESKTOP APP`**, or **`Ctrl + K` → `Install Desktop App`**) to install Smart Video Player Pro as a standalone desktop window that launches from your Start Menu / Desktop and works offline for local folders, Paint Studio, Notebook Mode, and PDF exports. Automatically hides once running in standalone app mode.

---

## 9. 4 Switchable Themes

Switch anytime from **Customize**, the **`☰` Quick Menu**, the **Local Sign-In Screen**, or **`Ctrl + K`**:

1. **Neobrutalism** *(Default)* — High-contrast cream drafting canvas, electric cobalt headers, yellow accent blocks, crisp black borders, and hard offset shadows.
2. **Studio Obsidian** — Dark graphite cinema workspace with indigo/amber hairline accents.
3. **Swiss Alabaster** — Clean daylight editorial light theme.
4. **Midnight OLED** — True `#000000` pure black theme for OLED displays.

---

## 10. Keyboard Shortcuts

### Playback, Audio & Global Navigation

| Shortcut | Action |
| --- | --- |
| `Space` (Tap / Hold) | Play / Pause on tap · Hold (`> 480 ms`) for temporary `2.0×` speed |
| `K` | Play / Pause |
| `←` / `→` | Seek `±5` seconds |
| `J` / `L` | Seek `±10` seconds |
| `,` / `.` | Step backward / forward 1 frame (when paused) |
| `0` – `9` | Jump to `0%` – `90%` of the video |
| `<` / `>` | Decrease / increase speed (`±0.25×`, up to `4.0×` local / `2.0×` YouTube) |
| `↑` / `↓` | Volume `±5%` |
| `Shift + ↑` / `↓` | Brightness `±5%` |
| `M` | Mute / Unmute |
| `[` / `]` / `\` | Set A–B Loop Start (`A`), End (`B`), or Clear loop |
| `B` | Pause & open Quick Bookmark Note (saves with frame thumbnail) |
| `Shift + S` | Save HD PNG Frame Snapshot |
| `C` | Toggle Closed Captions |
| `X` | Mark lesson Completed / Unwatched |
| `P` / `N` | Previous / Next lesson in playlist |
| `T` / `F` / `I` | Theater Mode / Fullscreen / Picture-in-Picture |
| `D` | Toggle Playback Telemetry (Stats for Nerds) |
| `Ctrl + K` | Open Global Command Palette (themes, speeds, lessons, bookmarks, views) |
| `Alt + 1..5` | Switch views (`1` Player, `2` Home, `3` Analytics, `4` Planner, `5` Guide) |
| `?` | Open Shortcuts & Guide |

### Fullscreen Pause Studio & Notebook Mode

| Shortcut | Action |
| --- | --- |
| `Tab` | Open / commit Text Box (Video Pause Studio) |
| `Enter` / `Shift + Enter` | Print text to canvas & advance row / Insert newline inside text box |
| `Space` (Tap / Hold) | Video Pause: tap to Resume · Hold (`≥ 260 ms`) + drag to **Hand-Clone** elements (works in both Pause Studio & Notebook) |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo (`Ctrl + Shift + Z` also Redoes) |
| `Ctrl + A` / `C` / `X` / `V` / `D` | Select All / Copy / Cut / Paste / Duplicate selected elements |
| `Delete` / `Backspace` | Delete selected elements |
| `Arrow Keys` (`Shift + Arrows`) | Nudge selected elements (`4 px` / `16 px`) |
| `Esc` | Cancel active text box, clear selection, or exit active tool |

---

## 11. Privacy Boundary & Honest Limitations

- **What stays strictly on your device**: Local video files, folder/file handles, playlists, resume timestamps, visual bookmarks, whiteboard notebook pages, cover images, daily study analytics, planner schedules, and JSON backups stay locally in your browser (IndexedDB + File System Access API) with **zero backend servers and zero tracking**.
- **When network requests occur**:
  - Playing YouTube embeds or external direct video URLs connects directly to those hosts.
  - Looking up a caption word that is not in the built-in offline study glossary optionally queries Free Dictionary API, Wikipedia REST Summary API, and MyMemory Translate (for Hindi/Gujarati).
  - Turning on optional browser `SpeechRecognition` live captions uses your browser's built-in speech service.
- **Platform & Browser Limits**:
  - **Desktop-only layout (`≥ 1024px`)**: Designed for laptop/PC screens; smaller viewports display a desktop notice.
  - **Persistent Direct Folder Playback**: Requires a Chromium browser with the File System Access API (Chrome / Edge / Brave). Other browsers fall back to session file input.
  - **YouTube Embeds**: Subject to YouTube's native player limits (max `2.0×` speed, standard YouTube embed branding, and uploader embed permissions).

---

## 12. Project Structure

```text
smart-video-player-v2/
├── .github/workflows/deploy.yml       # Automated Node 24 GitHub Pages deployment
├── public/
│   ├── cursors/                       # Custom pointer & theme cursor assets
│   ├── apple-touch-icon.png           # 180×180 touch icon
│   ├── icon-192.png                   # 192×192 PWA app icon
│   ├── icon-512.png                   # 512×512 PWA app icon
│   ├── icon-maskable-512.png          # 512×512 maskable PWA app icon
│   ├── logo.svg                       # Vector app icon
│   ├── manifest.webmanifest           # Subpath-safe Desktop PWA manifest
│   └── sw.js                          # Service worker (network-first HTML + Range/media bypass)
├── src/
│   ├── App.tsx                        # Root state, hash routing, IDB sync, backup, timer, modals
│   ├── main.tsx                       # React 19 mount, ErrorBoundary, Service Worker registration
│   ├── types/player.ts                # Core TypeScript domain types
│   ├── components/
│   │   ├── VideoPlayerStage.tsx       # Cinema player, waveform, shortcuts, A-B loop, mini-player
│   │   ├── PauseStudyOverlay.tsx      # Fullscreen Pause MS-Paint Studio ribbon & vector canvas
│   │   ├── FullscreenNotebookOverlay.tsx # Multi-page whiteboard notebook, live caret & draggable PiP
│   │   ├── PaintShapeGlyph.tsx        # Crisp SVG glyphs for all 24 Paint shapes
│   │   ├── CaptionOverlay.tsx         # Interactive CC overlay + Concept Lookup popup
│   │   ├── InspectorPanel.tsx         # Studio Tools drawer (Notes/PDF Queue, FX/EQ, Focus Timer)
│   │   ├── SleepBreakOverlay.tsx      # Full-screen Focus/Sleep timer break reveal
│   │   ├── PlaylistSidebar.tsx        # Flat numbered playlist + drag/button reordering
│   │   ├── HomeView.tsx               # Playlist Hub, live clock, streak, filters & search
│   │   ├── AnalyticsView.tsx          # Per-playlist & global heatmaps, ETA, Time Saved & Storage
│   │   ├── PlanningView.tsx           # Bulk calendar study scheduler
│   │   ├── BackupRestorePanel.tsx     # SHA-256 JSON Backup, Preview, Restore & Undo UI
│   │   ├── ReconnectDialog.tsx        # Safe folder relink / permission dialog
│   │   ├── ImportModal.tsx            # Direct folder, files, bulk subtitles & URL/YouTube importer
│   │   ├── CustomizeModal.tsx         # Hub title/theme/layout customizer & local profile/PIN
│   │   ├── PlaylistEditorModal.tsx    # Cover image uploader, gradients & playlist metadata editor
│   │   ├── LocalLoginScreen.tsx       # Optional local profile & PIN lock screen
│   │   ├── CommandPalette.tsx         # Ctrl+K global command & search modal
│   │   ├── PwaInstallModal.tsx        # Desktop PWA install dialog & browser fallback guide
│   │   ├── DocsAndShortcutsView.tsx   # In-app shortcuts reference & guide
│   │   ├── TabNotice.tsx              # Multi-tab write protection banner
│   │   ├── UndoBar.tsx                # Undo Removed Lectures recovery toast
│   │   └── ErrorBoundary.tsx          # Crash recovery screen with JSON backup export
│   ├── lib/
│   │   ├── adaptivePace.ts            # Smart Adaptive Speech Pace engine (1.0×–2.0×)
│   │   ├── audioEngine.ts             # Web Audio 5-band EQ, 300% boost, mono mix, pre-EQ VAD
│   │   ├── pauseCanvas.ts             # Vector drawing, 24 shapes, marquee select, resize & clone
│   │   ├── pdfExport.ts               # Offline client-side Landscape A4 PDF 1.4 builder
│   │   ├── whiteboardExport.ts        # Whiteboard page model, paper renderer & PDF exporter
│   │   ├── conceptLookup.ts           # Offline study glossary + EN/HI/GU lookup & pronunciation
│   │   ├── subtitleMatcher.ts         # Bulk playlist .srt/.vtt auto-matcher
│   │   ├── fsHandles.ts               # Persistent File System Access API directory handles
│   │   ├── mediaVault.ts              # File handles + safe legacy cached-blob cleanup
│   │   ├── relink.ts                  # Safe folder/file reconnection without progress loss
│   │   ├── idbStore.ts                # IndexedDB persistence & storage quota helper
│   │   ├── storage.ts                 # State defaults, sanitizer, streaks & compact LS mirror
│   │   ├── liveProgress.ts            # Throttled live playback progress persistence
│   │   ├── backup.ts                  # Versioned SHA-256 backup/restore & safety copies
│   │   ├── tabSync.ts                 # Cross-tab synchronization guard
│   │   ├── removedLectures.ts         # Soft-delete buffer for Undo Removed Lectures
│   │   ├── playlistAnalytics.ts       # Per-playlist adaptive start date & heatmap engine
│   │   ├── lectureIntelligence.ts     # Course ETA, Time Saved & rewatch heatmap helpers
│   │   ├── waveform.ts                # OOM-guarded 128-peak audio waveform extractor
│   │   ├── youtubeBridge.ts           # YouTube IFrame Player API bridge
│   │   ├── mediaSession.ts            # OS hardware media key integration
│   │   ├── pwaInstall.ts              # Early beforeinstallprompt capture & standalone hook
│   │   └── miniPlayer.ts              # 4-corner magnetic snapping & reorder helpers
│   ├── utils/
│   │   ├── format.ts                  # Time/bytes formatting, URL normalizer, image compression
│   │   └── subtitles.ts               # SRT/VTT parser, karaoke stripper & Markdown export
│   ├── styles/theme.css               # Design tokens, 4 themes, Paint ribbon, Notebook & layout CSS
│   └── __tests__/                     # 20 Vitest unit test suites (118 tests)
└── package.json
```

---

## 13. Local Development, Tests & Build

Requires **Node.js 20+** (deployed on GitHub Pages with Node 24).

```bash
# Install dependencies
npm install

# Start local dev server (http://localhost:5199)
npm run dev

# Run all 20 Vitest unit test suites (118 tests)
npm test

# Type-check & build production bundle
npm run build

# Preview production build on port 5199
npm run preview
```

For subpath hosting (such as GitHub Pages), set `VITE_BASE_PATH`:

```bash
VITE_BASE_PATH=/smart-video-player-pro/ npm run build
```
