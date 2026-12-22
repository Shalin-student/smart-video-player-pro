# Smart Video Player Pro — Complete Project Documentation & Architecture Dossier

> **Purpose:** Complete technical & product reference of **Smart Video Player Pro** (v2.0) — designed both as full developer documentation and as a self-contained brief you can feed directly to any AI/LLM for an unbiased code, UX, and product critique.

---

## 1. Product Vision & Core Principles

**Smart Video Player Pro** is a **100% local, privacy-first web-based video learning studio** built as a major upgrade over `selfplayer.vercel.app` and `selfplayerdocs.vercel.app`.

- **Zero accounts, zero telemetry, zero cloud uploads.** Every local video plays directly in-browser via Object URLs / File System Access API.
- **Calm, Distraction-Free 2-Column UX:**
  - Opens on a spacious **My Playlists Hub** (`#home`).
  - Clicking a playlist enters a clean **2-Column Player** (left collapsible playlist sidebar + large unobstructed video stage), with advanced tools hidden inside an on-demand slide-over **`STUDIO TOOLS`** drawer or an on-demand 50/50 **`NOTEBOOK`** split view.
  - Global navigation lives inside a single **`☰` Quick Actions Menu** (floating bottom-right on Hub & Player; top-right banner on Dashboard, Planner, and Guide to avoid overlapping content).
- **4 Switchable Designer Themes** (`Studio Obsidian` default, `Swiss Alabaster`, `Neobrutalism`, `Midnight OLED`).

---

## 2. Technology Stack & Dependencies

- **Framework:** React `19.1.0` + TypeScript `~5.8.3` + Vite `6.3.5`
- **Icons:** `lucide-react` `^0.511.0`
- **Offline OCR (Lazy-loaded):** `tesseract.js` `^7.0.0` (code-split into a separate chunk loaded only on demand)
- **Unit Testing:** `vitest` `^3.1.4` (`6` test files, `19` unit tests currently passing)
- **Browser APIs Used:**
  - HTML5 `<video>`, Canvas 2D (snapshots, hover previews, ambient glow, frame whiteboard annotator)
  - Web Audio API (`AudioContext`, `BiquadFilterNode` 5-band EQ, `GainNode` 300% boost, `AnalyserNode` live spectrum & RMS Silence Skipper, `decodeAudioData` 128-bar waveform)
  - File System Access API (`window.showDirectoryPicker`, `FileSystemDirectoryHandle` persisted in IndexedDB)
  - IndexedDB (two databases: `smart-video-player-pro-state` for 100 MB+ state & thumbnails, `smart-video-player-pro-fs` for directory handles)
  - `localStorage` fallback mirror
  - `navigator.mediaSession` (OS hardware media keys & lock-screen metadata)
  - `HTMLVideoElement.requestPictureInPicture()`
  - `HTMLVideoElement.captureStream()` + `MediaRecorder` (A–B `.webm` study clip export)
  - YouTube IFrame Player API (`https://www.youtube.com/iframe_api` with static `<iframe>` fallback)
  - Service Worker (`public/sw.js`) + `manifest.webmanifest` + `beforeinstallprompt`

---

## 3. Complete File Map & Size Metrics

```text
smart-video-player/
├── index.html                           # Space Grotesk, Plus Jakarta Sans, JetBrains Mono + PWA manifest
├── package.json
├── vite.config.ts
├── tsconfig.json
├── public/
│   ├── logo.svg
│   ├── manifest.webmanifest
│   ├── sw.js                            # Offline Cache-First / SWR Service Worker (skips .mp4 byte-range)
│   └── demos/                           # 3 bundled 720p30 H.264/AAC MP4 lessons (FFmpeg-generated)
│       ├── lesson-01-architecture.mp4   # 24s, frame counter + deliberate silent gap (0:09–0:13)
│       ├── lesson-02-audio-mastering.mp4# 20s, multi-band 80Hz–3.2kHz harmonic test audio
│       └── lesson-03-study-workflow.mp4 # 18s, rhythmic chord intervals for A–B loop & snapshots
└── src/
    ├── main.tsx                         # React root + production Service Worker registration
    ├── vite-env.d.ts
    ├── App.tsx                          (1,540 lines · 58.6 KB) Central state, URL hash router, modals, Mini-Player host
    ├── types/
    │   └── player.ts                    (156 lines · 4.2 KB) All TypeScript interfaces
    ├── styles/
    │   └── theme.css                    (3,551 lines · 85.5 KB) Base layout + 4 themes + animations + print sheet
    ├── lib/
    │   ├── storage.ts                   (488 lines · 15.7 KB) Default demo course, localStorage load/save, streak math
    │   ├── fsHandles.ts                 (220 lines · 7.5 KB) File System Access API + IndexedDB directory handles
    │   ├── lectureIntelligence.ts       (183 lines · 6.3 KB) Offline TF-IDF summarizer, auto-flashcards, heatmap, ETA
    │   ├── audioEngine.ts               (110 lines · 4.4 KB) Web Audio 5-Band EQ, 300% gain, mono mix, RMS, spectrum
    │   ├── mediaSession.ts              (88 lines · 2.7 KB) OS Media Session API bindings
    │   ├── idbStore.ts                  (75 lines · 2.4 KB) 100MB+ IndexedDB state store + storage.estimate()
    │   ├── spacedRepetition.ts          (64 lines · 2.3 KB) SM-2 algorithm (Again/Hard/Good/Easy, EF floor 1.3)
    │   ├── youtubeBridge.ts             (63 lines · 2.1 KB) YouTube IFrame Player API loader & types
    │   ├── waveform.ts                  (59 lines · 2.3 KB) AudioContext.decodeAudioData 128-bar waveform extractor
    │   ├── miniPlayer.ts                (29 lines · 0.8 KB) 4-corner magnetic snap + immutable array reorder
    │   └── frameOcr.ts                  (23 lines · 0.9 KB) Dynamic lazy import of tesseract.js for offline OCR
    ├── utils/
    │   ├── subtitles.ts                 (182 lines · 5.9 KB) SRT/VTT parser, binary search cue lookup, MD/Obsidian export
    │   └── format.ts                    (108 lines · 4.1 KB) Timecodes, natural sort, YouTube URL parser, duration probe
    ├── components/
    │   ├── VideoPlayerStage.tsx         (2,122 lines · 84.1 KB) Main video stage, waveform scrub, EQ, PiP, Quiz, Mini-Player
    │   ├── InspectorPanel.tsx           (1,653 lines · 72.7 KB) Slide-over 5-tab Studio Drawer
    │   ├── AnalyticsView.tsx            (485 lines · 21.1 KB) KPIs, Course ETA, 365-day heatmap, 14-day chart, Storage
    │   ├── PlanningView.tsx             (413 lines · 17.9 KB) Monthly calendar, bulk multi-video scheduler, 1-click status
    │   ├── FrameAnnotatorModal.tsx      (378 lines · 15.1 KB) Canvas whiteboard (Pen/Highlight/Box) + Offline Frame OCR
    │   ├── PlaylistSidebar.tsx          (272 lines · 10.8 KB) Nested folders, DnD track reorder, NOW PLAYING card
    │   ├── CommandPalette.tsx           (255 lines · 10.8 KB) Ctrl+K fuzzy search + `>` power commands + ↑/↓/↵ nav
    │   ├── SplitNotebookPanel.tsx       (255 lines · 10.2 KB) 50/50 Markdown notebook, [mm:ss] chips, snapshots, PDF print
    │   ├── ImportModal.tsx              (254 lines · 9.8 KB) Persistent folder, local files, YouTube URL, direct URL
    │   ├── QuickStartTourModal.tsx      (215 lines · 8.2 KB) 4-step beginner onboarding tour
    │   ├── FlashcardReviewModal.tsx     (210 lines · 9.3 KB) Full-screen SM-2 active-recall review (Space, 1–4)
    │   ├── HomeView.tsx                 (202 lines · 8.7 KB) My Playlists Hub with progress bars & real video cover art
    │   └── DocsAndShortcutsView.tsx     (148 lines · 7.8 KB) Conflict-free shortcuts table & comparison guide
    └── __tests__/                       (6 Vitest suites · 19 passing tests)
```

---

## 4. Complete Feature Inventory

### A. Playback & Media Engine
- **Sources:** Local files, recursive local folders (via persistent `FileSystemDirectoryHandle` in IndexedDB with 1-click Re-Grant after reload + fallback `webkitdirectory`), direct MP4/WebM URLs, YouTube URLs (via YouTube IFrame API), and 3 bundled 720p HD demo lessons.
- **Scrubber & Timeline:** Continuous pointer drag-to-scrub, 128-bar real decoded Audio Waveform layer, Personal Difficulty/Rewatch Heatmap (24 buckets highlighted in amber), live hover thumbnail previews (`168×94` offscreen `<video>` + `<canvas>`), clickable bookmark markers, chapter ticks, and A–B loop highlight.
- **Speed & Ergonomics:** `0.25x–4.0x` fine slider, **Tap `Space`** play/pause + **Hold `Space` (>220ms)** temporary `2.0×` speed, **Smart Silence Skipper** (real Web Audio RMS detection auto-accelerating silent pauses), frame-by-frame stepping (`,` / `.`), wheel gestures (left half = Brightness, right half = Volume, `Shift+Wheel` = ±5s), debounced single-click vs double-click (±10s left/right, Fullscreen center).
- **Audio & Video FX:** 5-band Web Audio Graphic EQ (`60Hz–14kHz`) with 6 presets + live spectrum visualizer, **300% Volume Boost**, **Mono Mix** (fixes 1-ear lectures), Brightness/Contrast/Saturation/Sepia/Invert, Zoom (`100–200%`), `90°` Rotate, Mirror, Ambient Glow (edge-sampled radial halo).
- **Export & Clips:** HD PNG Frame Snapshot with optional subtitle burn-in (`Shift+S`), **1-Click A–B Study Clip Recorder** (`.webm` via `captureStream()` + `MediaRecorder`), **Set Current Frame as Course Cover Art**.
- **Intro/Outro Auto-Skip & Custom Chapters:** Per-playlist intro/outro skip seconds + add/delete custom chapters at any timestamp.
- **Viewport & Continuity:** Native PiP (`I`), Theater Mode (`T`), Fullscreen (`F`), OS MediaSession hardware keys, **Draggable 4-Corner Magnetic Mini-Player** (persists uninterrupted audio/video across Dashboard/Planner/Hub with Compact/Medium sizing & mini scrub bar), URL Hash routing (`#home`, `#player/:pl/:vid`, `#analytics`, `#planning`, `#docs`).

### B. Study, Notes & Active Recall
- **Subtitles & Transcript:** Custom `.srt`/`.vtt` parser, auto-pairing on local folder import, **Dual Bilingual Subtitles** (primary + secondary track), **Click-a-Word** pause & 1-click Save-to-Flashcard popover, font size / opacity / ±5.0s timing sync offset, Floating In-Video Subtitle Search (`/`), full searchable transcript drawer, and **Offline TF-IDF Lecture Cheat-Sheet**.
- **Visual Bookmarks & Frame Studio:** Auto-captured frame thumbnail per bookmark, tags (`Concept`/`Important`/`Question`/`Review`), inline editing, Auto-Pause While Typing, `[mm:ss]` timestamp injector, bookmark-to-bookmark segment looping, **Frame Whiteboard Annotator** (`Shift+A` — Pen, Highlighter, Box), **Offline Frame OCR** (`O` via lazy `tesseract.js`), Markdown & **Obsidian Vault** course export.
- **SM-2 Spaced Repetition & Quiz Mode:** 3D flip flashcards in the `Cards` tab, full-screen SM-2 review modal (`Space`, `1–4` grading with live next-interval previews), 1-click **Sync Bookmarks** & **Auto-Gen from Transcript**, **In-Video Knowledge Check (`Quiz Mode`)** auto-pausing at card timestamps, and Anki `.csv` export.
- **50/50 Split-Screen Markdown Study Notebook:** Live Write/Preview split pane with clickable `[mm:ss]` jump chips, 1-click Auto-Summary & Frame Snapshot insertion, `.md` download, and `@media print` PDF Study Sheet export.

### C. Analytics, Planning & Data Sovereignty
- **Dashboard:** Total Watch Time + **Time Saved from `>1×` speed**, **Course ETA Predictor** (14-day rolling pace), Completion Rate, Current/Best Streaks, Daily Goal selector, **365-Day Activity Heatmap**, 14-Day Bar Chart, Milestones & Badges, and collapsible **IndexedDB Storage Management** (`navigator.storage.estimate()`, JSON backup/restore, CSV export, Clear Bookmarks/History, Reset Demo).
- **Study Planner:** Monthly calendar with status dots, accurate Success/Missed/Upcoming KPIs, **Multi-Video Bulk Scheduler**, and 1-click status cycling.
- **Global `Ctrl+K` Command Palette v2:** Full `↑`/`↓`/`↵` keyboard navigation across `>` quick commands, lessons, bookmarks, and spoken transcript cues.

---

## 5. Known Architectural Trade-Offs & Honest Self-Audit

To help any reviewer dig straight to the highest-impact issues, here are known hotspots in the current codebase:

1. **4 Large Monolithic Files:** `theme.css` (`3,551` lines — contains legacy `.topbar`/`.nav-pills`/`.player-workspace` rules from an earlier layout iteration), `VideoPlayerStage.tsx` (`2,122` lines), `InspectorPanel.tsx` (`1,653` lines), and `App.tsx` (`1,540` lines).
2. **State Persistence Coupling:** Every state update (including every 1-second watch tick!) triggers `saveAppState(state)` (`JSON.stringify` into `localStorage`) AND `saveStateToIndexedDb(state)` (full snapshot write). Base64 PNG bookmark thumbnails stored inside `state.bookmarks` can quickly bloat `localStorage` (~5 MB limit) and serialize megabytes every second during playback!
3. **Object URL Lifecycle:** `URL.createObjectURL(file)` is called during local file/folder import, but revoked URLs are not explicitly cleaned up when videos/playlists are deleted or re-hydrated.
4. **Feature Surface Area vs. Focus:** While the main 2-column canvas is calm, the Studio Drawer (`5` tabs + `~25` controls), Split Notebook, Quiz Mode, Annotator, OCR, Clip Recorder, and 4 themes represent a massive feature surface—some features may be redundant, fragile across browsers, or worth simplifying/tightening.
5. **YouTube & Mobile Ergonomics:** `YouTube IFrame API` cannot use Web Audio EQ, Waveform decoding, Frame OCR, or Screenshots (due to cross-origin iframe isolation), and touch/mobile ergonomics could be tighter.

---

## 6. Copy-Paste Prompt for Any AI / LLM Critique

> Paste this entire file (`PROJECT_DOCUMENTATION.md`) into any AI / LLM along with the prompt below:

```text
You are a ruthless, world-class Principal Software Architect and Staff Product Designer (Linear / Apple / Figma caliber).
Review the Smart Video Player Pro documentation above with brutal honesty. Do NOT flatter me.

Answer these 6 exact questions with concrete, actionable engineering & UX recommendations:
1. MY BIGGEST MISTAKES: What architectural, performance, storage, state-management, or UX mistakes do you see?
2. MUST FIX IMMEDIATELY (P0/P1): What bugs, memory leaks, quota bombs, race conditions, or edge cases will break real users?
3. WHAT TO IMPROVE: How do I make existing core workflows (playback, study notes, storage, speed, mobile/a11y) 5x cleaner and faster?
4. WHAT TO REMOVE OR SIMPLIFY: Which features, CSS rules, or UI controls are redundant, fragile, or bloated and should be cut or consolidated?
5. WHAT TO ADD (ONLY IF TRULY HIGH-LEVERAGE): Is there 1–2 missing capabilities that would genuinely make this unbeatable?
6. PRIORITIZED ACTION PLAN: Give me a ranked checklist (P0 -> P1 -> P2) of exact changes I should execute first.
```
