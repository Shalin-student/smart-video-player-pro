# Smart Video Player Pro

A calm, desktop-first, privacy-first **web video learning studio** built with **React 19, TypeScript, Vite, Web Audio API, and IndexedDB** — engineered for self-learners watching local course folders, direct video streams, and YouTube lectures.

> **Privacy Boundary:** Local videos, visual bookmarks, study notes, playlists, cover images, and flashcards stay strictly on your device (IndexedDB + File System Access API). Online sources (YouTube embeds or direct URLs) connect directly to their hosts, and optional in-browser Frame OCR downloads its Tesseract language pack on first use.

---

## Table of Contents
1. [Highlights & What Was Built](#highlights--what-was-built)
2. [Home Hub, Customization, Cover Images & Local Sign-In](#home-hub-customization-cover-images--local-sign-in)
3. [Cinema Video Player & Audio Engine](#cinema-video-player--audio-engine)
4. [Active-Recall Study Studio & Notebook](#active-recall-study-studio--notebook)
5. [Analytics, Study Planner & Storage](#analytics-study-planner--storage)
6. [4 Switchable Studio Themes](#4-switchable-studio-themes)
7. [Complete Keyboard Shortcuts](#complete-keyboard-shortcuts)
8. [Architecture & File Map](#architecture--file-map)
9. [AI Peer Review & Hardening Changelog](#ai-peer-review--hardening-changelog)
10. [Quick Start, Build & Tests](#quick-start-build--tests)

---

## Highlights & What Was Built

- **Calm 2-Column Workspace**: Starts completely clean (zero fake demo playlists or fake planning entries), opens on a full-width desktop **Playlist Hub**, and transitions into a calm 2-column player (left flat numbered playlist sidebar + large unobstructed video stage + single-row topbar with Streak, Chapters, and **`STUDIO TOOLS`**).
- **Pause-Screen Interactive Study Studio**: Pause any video (via mouse click or `Space`) and immediately unlock a live transparent **Paint Canvas** (Pen, Highlighter, Text, Arrow, Rectangle, Circle, Line, Eraser, 7 colors, brush size, Undo/Redo), floating **Quick Write Note Pad**, pause-only **Study Calculator**, **Full Screenshot**, and drag-to-select **Area Crop Screenshot**. When you resume (`Space`, `Backspace`, or mouse click), a permission prompt asks **Save as PDF & Resume** (downloads a real local `.pdf` to your computer) or **Discard & Resume** — then clears all edits and hides every tool cleanly!
- **Flat Undivided Playlists**: Uploading 30 videos keeps all 30 videos together in one clean numbered list (`01..30`) — never divided into folder parts.
- **Smart External Video & Image Link Extraction**: Paste YouTube (`watch`, `youtu.be`, `shorts`, `live`), Google Drive share links, Dropbox share links, GitHub links, or direct `.mp4`/`.webm`/image URLs — auto-normalizes links, auto-extracts titles, loads external images with `referrerPolicy="no-referrer"`, and plays external streams immediately without CORS blocking.
- **Full Desktop Width Layout & Upgraded Cards**: Edge-to-edge desktop grid (`max-width: 1720px`) with 16:9 hover-zoom cover cards, progress pills, **`Add Image` / `Edit Cover`** uploader, **`CUSTOMIZE`** modal, and **Local Profile & Optional PIN Lock / Sign-In Screen**.

---

## Home Hub, Customization, Cover Images & Local Sign-In

| Feature | How to Use |
| --- | --- |
| **Customize Home Title & Layout** | Click **`CUSTOMIZE`** on the Home Hub (or **`☰ Quick Menu → Customize & Profile`**) to edit the Top Badge, Home Heading (`MY PLAYLISTS` → anything you want), Subtitle, Studio Theme, Desktop Grid Density, Default Speed, Daily Goal, and Continue Watching strip. |
| **Add / Edit Playlist Cover Image** | Click **`Add Image` / `Edit Cover`** on the top-left of any playlist card cover to upload a local `.png`/`.jpg`/`.webp` image (auto-compressed cleanly for IndexedDB), paste an image URL, pick from 6 studio gradients, or edit the playlist title & description. You can also capture a live video frame via **`STUDIO TOOLS → Notes → Set Current Frame as Course Cover`**. |
| **Local Profile & Sign-In Screen** | Click your **Profile Pill** (top-right of Home Hub) to set your Display Name, Study Goal / Exam Target, Avatar Photo, and optional **4–6 digit Local PIN Lock**. Click the Sign-Out icon next to your profile to open the **Local Studio Sign-In / Lock Screen** anytime (includes a safe local PIN reset that preserves all courses and notes). |

---

## Cinema Video Player & Audio Engine

- **128-Bar Audio Waveform Seekbar & Personal Rewatch Heatmap**: Asynchronously decodes short local/demo tracks (`≤ 30 min`, `≤ 45 MB`, abortable on track switch, cached in IndexedDB) into 128 RMS peaks paired with a 24-bucket personal rewatch intensity overlay.
- **Pointer Drag-to-Scrub & Live Hover Thumbnails**: Smooth pointer-captured timeline scrubbing with live video frame preview thumbnails, chapter markers, bookmark pins, A–B range highlights, and WCAG 2.2 `role="slider"` keyboard seeking.
- **Web Audio 5-Band EQ & 300% Volume Boost**: Lazy-initialized Web Audio graph (`60 Hz, 230 Hz, 910 Hz, 3.6 kHz, 14 kHz`), presets (`Flat`, `Voice / Lecture`, `Bass Boost`, `Crisp Treble`, `Late Night`), **Mono Mix** (fixes single-ear lectures), real-time 16-bar spectrum visualizer, and clean `AudioContext` teardown.
- **Smart Silence Skipper & Speed Precedence**: Real RMS silence acceleration (`1.5×–3.5×`) with explicit precedence rules — manual speed selection cancels Hold-Space `2×`, Hold-Space clears on `window.blur`, and silence skipping automatically pauses during Hold-Space, A–B looping, clip export, or CORS fallback.
- **Cross-Origin Safe Fallback & Codec Diagnostics**: External direct video URLs that block CORS automatically remount on a fresh unconnected `<video>` element (preventing the Web Audio cross-origin silence trap) and surface helpful codec/FFmpeg remux guidance if decoding fails.
- **YouTube IFrame API Bridge**: Full live time sync, playback rate/volume/mute sync, keyboard shortcuts (`Space`, `J`/`L`, `←`/`→`), resume position, and 95% auto-complete (with clean fallback if offline).
- **Video Filters & Transform**: Brightness, Contrast, Saturation, Night Study Warmth, Whiteboard+, Dark Slides Invert, Zoom (`100–200%`), `90°` Rotate, Mirror, Live Ambilight Glow (direct DOM mutation, zero React re-renders), and wheel gestures (left half = brightness, right half = volume, `Shift+Scroll` = seek).
- **Precision A–B Loop & `.webm` Clip Exporter**: Set `[` and `]` to loop tricky explanations continuously, or click **`Export Clip (.webm)`** to record and download the exact video + audio segment.
- **Draggable 4-Corner Magnetic Mini-Player**: Keeps video & Web Audio EQ running seamlessly when navigating to Analytics, Planner, Hub, or Guide; drag to snap to any corner, toggle Compact/Medium size, and scrub directly.
- **OS Media Session Integration**: Binds hardware Play/Pause/Prev/Next/Seek keys and OS lock-screen metadata.
- **Accessible Playlist Sorting**: Reorder lessons via drag-and-drop OR accessible **Move Up / Move Down** buttons in the left sidebar.

---

## Active-Recall Study Studio & Notebook

- **Pause-Screen Paint, Notes, Calculator & PDF Export (`PauseStudyOverlay.tsx` + `pdfExport.ts`)**: Appears automatically when you pause and vanishes cleanly when you resume (`Space`, `Backspace`, or click). Draw directly over the paused frame, write quick notes, compute formulas on the pause-only Calculator, take **Full** or drag-selected **Area Crop** screenshots, and choose **Save as PDF & Resume** (downloads a local `.pdf`) or **Discard & Resume**.
- **Visual Bookmarks (`B`)**: Captures timestamped notes with compressed WebP/JPEG frame thumbnails, tag filters (`Concept`, `Important`, `Question`, `Review`), inline edit, bookmark-to-bookmark A–B looping, and 1-click Obsidian/Markdown export.
- **SM-2 Spaced-Repetition Flashcards (`Cards` & Full-Screen Review)**:
  - Real SuperMemo-2 scheduling (`Again / Hard / Good / Easy` with live `10m / 1d / 4d / 6d` next-interval previews and `easeFactor` floor `1.3`).
  - Snapshotted review queue (zero skipped cards), modal shortcut isolation, honest `"All Caught Up!"` state, and **`Replay Explanation (-8s/+12s)`** to immediately loop the 20-second clip around a card's timestamp.
  - **1-Click Auto-Gen** from transcripts (offline TF-IDF scoring) and **In-Video Quiz Mode** auto-pausing at flashcard timestamps.
- **Dual Bilingual Subtitles & Click-a-Word Capture**: Auto-pairs `.srt`/`.vtt` files (preserving math expressions like `a < b && c > d` and overlapping cues), supports simultaneous secondary language captions, timing sync offset (`-5s` to `+5s`), floating in-video caption search (`/`), and clicking any spoken word to create a flashcard.
- **Offline Frame OCR (`O`) & Whiteboard Annotator (`Shift+A`)**: Lazy-loaded `tesseract.js` text/code extraction from paused frames, plus Pen / Highlighter / Box drawing saved directly to bookmarks, flashcards, or HD PNG downloads.
- **Wall-Clock Study / Sleep Timer (`Focus`)**: Lifted to app root so it counts down reliably while playing and keeps running even when the Studio Drawer is closed, with optional auto-pause at `0:00`.
- **Global Command Palette (`Ctrl+K`)**: Instant search across playlists, lessons, bookmarks, and spoken subtitle cues, plus `>` power actions (`> notebook`, `> speed 1.5`, `> theme obsidian`, `> review`, `> quiz`).

---

## Analytics, Study Planner & Storage

- **Honest Day-1 Learning Analytics (`#analytics`)**: Starts with clean `0m` metrics on a fresh workspace (plus a 1-click **`Load Sample 45-Day History`** button for demoing charts), featuring a 365-day study heatmap, current/best streak tracker, **Course ETA Predictor**, and **Effective Time Saved** from `>1×` speeds.
- **Bulk Study Planner (`#planning`)**: Calendar scheduler supporting multi-lesson batch scheduling, status tracking (`Scheduled`, `In Progress`, `Completed`, `Missed`), and automatic completion sync when lessons finish.
- **100 MB+ IndexedDB Storage & Backup (`See My Progress → Storage`)**: Debounced persistence (`1500ms` + immediate flush on tab hide/unload), real `navigator.storage.estimate()` quota telemetry, versioned SHA-256 JSON Backup & Restore with preview, automatic safety copies, reload verification, Undo last restore, cross-tab protection, and PWA offline shell (`public/sw.js`) with network-first HTML + `Range`/media stream bypass.

---

## 4 Switchable Studio Themes

Switch anytime from **`CUSTOMIZE`**, the **`☰` Quick Menu**, the **Sign-In Screen**, or **`Ctrl+K → > theme`**:

1. **Studio Obsidian** *(Default)* — Cinema dark graphite with indigo/amber hairline glass accents.
2. **Swiss Alabaster** — Crisp daylight editorial light theme.
3. **Neobrutalism** — High-contrast cream drafting grid, electric cobalt headers, yellow accent blocks, thick black borders, and zero-blur hard drop shadows.
4. **Midnight OLED** — True `#000000` pure black for OLED displays.

---

## Complete Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` (Tap / Hold) | Play / Pause on tap · Hold (`>220ms`) for temporary `2.0×` speed |
| `K` | Play / Pause |
| `←` / `→` | Seek ±5 seconds (`Home` / `End` on timeline slider) |
| `J` / `L` | Seek ±10 seconds |
| `,` / `.` | Step backward / forward 1 exact frame (when paused) |
| `0` – `9` | Jump to 0% – 90% of the video |
| `<` / `>` | Decrease / increase speed (`0.25×` – `4.0×`) |
| `↑` / `↓` | Volume ±5% |
| `M` | Mute / Unmute |
| `[` / `]` / `\` | Set A-B Loop Start (`A`), End (`B`), or Clear loop |
| `B` | Capture Visual Bookmark (with thumbnail) |
| `O` | Offline Frame OCR (extract text/code from frame) |
| `Shift + A` | Open Frame Whiteboard Annotator |
| `Shift + S` | Download HD PNG Snapshot (with active subtitles burned in) |
| `/` | Floating In-Video Subtitle Search |
| `C` | Toggle Subtitles |
| `X` | Mark Lesson Completed / Unwatched |
| `P` / `N` | Previous / Next Lesson |
| `T` / `F` / `I` | Theater Mode / Fullscreen / Picture-in-Picture |
| `D` | Playback Telemetry (Stats for Nerds) |
| `Ctrl + K` | Global Command Palette & Power Actions |
| `Alt + 1..5` | Switch views (Player, Hub, Analytics, Planner, Guide) |
| `?` | Open Shortcuts & Guide |

---

## Architecture & File Map

```text
smart-video-player/
├── public/
│   ├── demos/                     # 3 bundled HD demo MP4s (with silent gap & frame counter)
│   ├── manifest.webmanifest       # PWA manifest (Studio Obsidian palette)
│   └── sw.js                      # Network-first HTML + Range/video bypass Service Worker
├── src/
│   ├── App.tsx                    # Root router, debounced IDB persistence, lifted study timer, modals
│   ├── main.tsx                   # React 19 entry + ErrorBoundary + SW registration
│   ├── types/player.ts            # Core TypeScript domain interfaces (playlists, profile, hub, SM-2)
│   ├── lib/
│   │   ├── storage.ts             # Defaults, state sanitizer, compact localStorage mirror, streaks
│   │   ├── idbStore.ts            # Singleton IndexedDB v2 store (app state + cached waveforms)
│   │   ├── fsHandles.ts           # Persistent File System Access API folder handles
│   │   ├── audioEngine.ts         # Lazy Web Audio 5-band EQ, 300% gain, mono mix, RMS, spectrum
│   │   ├── waveform.ts            # OOM-guarded, abortable 128-peak waveform extractor + IDB cache
│   │   ├── spacedRepetition.ts    # Pure SM-2 scheduler & interval formatter
│   │   ├── lectureIntelligence.ts # Offline TF-IDF summarizer, auto-cards, heatmap, Course ETA
│   │   ├── frameOcr.ts            # Lazy-loaded tesseract.js OCR wrapper
│   │   ├── youtubeBridge.ts       # YouTube IFrame Player API loader & controller
│   │   ├── mediaSession.ts        # OS hardware media key integration
│   │   └── miniPlayer.ts          # 4-corner magnetic snapping & pure array reorder helpers
│   ├── utils/
│   │   ├── format.ts              # Time/duration formatting, pooled duration probe, image compression
│   │   └── subtitles.ts           # SRT/VTT parser, overlap-safe lookup, Markdown & Obsidian exporters
│   ├── components/
│   │   ├── HomeView.tsx           # Full-width desktop Hub, Profile Pill, Continue Bar, Cover triggers
│   │   ├── CustomizeModal.tsx     # Hub heading/badge/theme/density customizer + Local Profile/PIN
│   │   ├── PlaylistEditorModal.tsx# Local cover image uploader, URL cover, gradients, title editor
│   │   ├── LocalLoginScreen.tsx   # Privacy-first Local Studio Sign-In & optional PIN Lock Screen
│   │   ├── VideoPlayerStage.tsx   # Cinema player, waveform timeline, shortcuts, quiz, mini-player
│   │   ├── PlaylistSidebar.tsx    # Drag-and-drop + keyboard Move Up/Down sidebar
│   │   ├── InspectorPanel.tsx     # Slide-over Studio Tools drawer (Notes, Cards, CC, FX/EQ, Focus)
│   │   ├── SplitNotebookPanel.tsx # 50/50 Markdown Notebook + persistent snapshots + PDF print sheet
│   │   ├── FlashcardReviewModal.tsx# Full-screen SM-2 review + Replay Explanation (-8s/+12s)
│   │   ├── FrameAnnotatorModal.tsx# Frame Whiteboard drawing + Offline OCR studio
│   │   ├── ImportModal.tsx        # Persistent folder, local files, YouTube & direct URL importer
│   │   ├── CommandPalette.tsx     # Ctrl+K global search & power commands
│   │   ├── AnalyticsView.tsx      # 365-day heatmap, Course ETA, Time Saved, Storage & Backup
│   │   ├── PlanningView.tsx       # Bulk calendar study scheduler
│   │   ├── DocsAndShortcutsView.tsx# Shortcuts reference, comparison matrix, privacy boundary
│   │   ├── QuickStartTourModal.tsx# 4-step beginner onboarding tour
│   │   └── ErrorBoundary.tsx      # Crash recovery boundary with 1-click JSON export
│   ├── styles/theme.css           # Design tokens, 4 themes, desktop layout, print & mobile rules
│   └── __tests__/                 # 6 Vitest unit test suites (21 tests)
├── PROJECT_DOCUMENTATION.md       # Deep technical dossier + external AI audit prompt
├── AI_PEER_REVIEW.md              # Full triage log of internal & external AI architecture reviews
└── README.md                      # This file
```

---

## AI Peer Review & Hardening Changelog

Every core subsystem underwent two independent AI architecture reviews (internal line-by-line source inspection + external architecture dossier review). Full triage details live in [`AI_PEER_REVIEW.md`](./AI_PEER_REVIEW.md):

- **Storage & Stability**: Added React `ErrorBoundary`, strict `sanitizeAppState` backup validation, hydration-gated debounced persistence (`1500ms` + `visibilitychange`/`beforeunload`), compressed WebP/JPEG thumbnails, and stripped heavy data URLs from the `localStorage` mirror.
- **Playback Safety**: Guarded `waveform.ts` against multi-hour PCM OOM (`≤ 30 min`, `≤ 45 MB`, `AbortController`, IndexedDB peak caching), isolated non-CORS fallback `<video>` elements from Web Audio, enforced Hold-Space / Silence-Skip / A–B loop precedence, fixed YouTube IFrame stale closures, and updated `sw.js` for network-first HTML + `Range`/media bypass.
- **Study Workflows & UX**: Lifted wall-clock Study Timer to `App.tsx`, fixed SM-2 mid-session queue skipping, added **`Replay Explanation (-8s/+12s)`**, fixed drag-and-drop sidebar sorting + added keyboard Move Up/Down buttons, persisted per-lesson Notebook snapshots, fixed multi-page `@media print`, preserved math `< >` symbols in subtitles, widened the desktop layout, and added full Home Hub customization, Playlist Cover image upload, and Local Profile / PIN Sign-In.

---

## Quick Start, Build & Tests

From the `smart-video-player` directory:

```bash
# Start development server
npm run dev

# Run unit test suite (Vitest)
npm test

# Type-check & build production bundle
npm run build

# Preview production build
npm run preview
```
