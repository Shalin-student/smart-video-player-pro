# Independent AI Peer Review & Triage Log — Smart Video Player Pro

> **Reviewer:** Fresh-context Principal Software Architect & Staff Product Designer (zero prior build history, direct inspection of `PROJECT_DOCUMENTATION.md` + all 36 source files).

---

## Staff-Engineer Triage Summary

| ID | Critic Finding | Priority | Decision | Action Taken |
|---|---|---|---|---|
| 1 | `FlashcardReviewModal` shrinks `dueCards` mid-session while incrementing `idx` (skips half deck) | **P0** | **ACCEPT & FIX** | Snapshot `sessionQueue` in state on open/toggle/restart + honest `0 due` empty state |
| 2 | Pomodoro/Sleep timer resets every ~250ms while video plays & dies on drawer close | **P0** | **ACCEPT & FIX** | Lift timestamp-based study timer to `App.tsx` + stabilize `onPauseVideo`/`onGetAudioBars` via refs |
| 3 | Global shortcuts fire behind open modals & block `Space` on focused buttons; `currentTime` in deps | **P0** | **ACCEPT & FIX** | Pass `shortcutsDisabled` when any modal/menu is open, guard `BUTTON`, drop `currentTime` from deps |
| 4 | Full-res base64 PNGs blow 5MB `localStorage` + serialize on every 1s tick & keystroke | **P0** | **ACCEPT & FIX** | Compress thumbnails to WebP/JPEG (`<=420px`), strip heavy data URLs from `localStorage` mirror, debounce persistence (`1.2s` + `visibilitychange`), cache singleton IDB connection |
| 5 | Phantom deps (`tesseract.js`, `vitest`, `"test"` script missing in `package.json`) | **P0** | **ACCEPT & FIX** | Declare both in `smart-video-player/package.json` + add `"test": "vitest run"` |
| 6 | Unvalidated JSON backup import + zero React Error Boundary | **P0** | **ACCEPT & FIX** | Add `ErrorBoundary` in `main.tsx` + sanitize/validate backup imports cleanly |
| 7 | `PlaylistSidebar` `.sort()` undoes drag-and-drop reorder visually | **P1** | **ACCEPT & FIX** | Preserve playlist array order when grouping by folder (remove forced alphabetical re-sort) |
| 8 | React 19 state-updater mutation bug in `handleConvertBookmarksToCards` & `handleAutoGenerateCardsFromTranscript` | **P1** | **ACCEPT & FIX** | Compute new cards purely from current `stateRef` before `setState` |
| 9 | Split Notebook snapshots ephemeral, bleed across videos, & broken multi-page print (`position: fixed` + white text) | **P1** | **ACCEPT & FIX** | Persist snapshots per video, reset on `video.id` change, fix `@media print` to `position: static` + forced black-on-white print inks, remove dead `'split'` union state |
| 10 | YouTube IFrame API stale closures, dead keyboard controls, unsynced speed/vol/mute | **P1** | **ACCEPT & FIX** | Ref-backed callbacks/settings, live sync effect for speed/vol/mute, route `togglePlay`/`seekRelative` to `ytPlayerRef` |
| 11 | Unconditional `crossOrigin="anonymous"` breaks non-CORS external MP4 URLs + zero `<video onError>` diagnostics + `exportAbClip` leak | **P1** | **ACCEPT & FIX** | Retry non-CORS streams cleanly on error + diagnostic banner + clean up `exportAbClip` interval/onerror on unmount |
| 12 | IDB hydration race clobbering early edits/hash routes + blind `setTimeout(220)` deep-link seek | **P1** | **ACCEPT & FIX** | Gate persistence until hydrated, preserve hash route, apply `pendingSeekRef` inside `onLoadedMetadata` / YT `onReady` |
| 13 | 8–10 re-renders/sec (`ambientGlow` state, `new VideoAudioEngine()` per render, `AnalyticsView` 1s `JSON.stringify`) | **P1** | **ACCEPT & FIX** | Mutate `glowRef.current.style.background` directly, lazy-init `VideoAudioEngine` + `dispose()`, throttle `liveTime` & compute Analytics sizes only when Storage accordion opens (including `flashcards`) |
| 14 | `public/sw.js` cache-first `index.html` stale deploy trap + only skips `.mp4` | **P1** | **ACCEPT & FIX** | Network-first for HTML navigations + bypass all video extensions (`.mp4/.webm/.mkv/.mov/.ogv/.ogg`) |
| 15 | Object URL leaks, unbounded `probeVideoDuration`, cascading delete cleanup, `deleteDirectoryHandle` order | **P1** | **ACCEPT & FIX** | Revoke Object URLs on delete/rehydrate, pool `probeVideoDuration` (concurrency 3), cascade clean orphans, confirm playlist delete |
| 16 | `waveform.ts` double `arrayBuffer.slice(0)` + no real IDB caching + heatmap hidden without waveform | **P1** | **ACCEPT & FIX** | Cache decoded waveform peaks in IndexedDB, remove double `.slice(0)`, render `heatmapBuckets` even when waveform is unavailable |
| 17 | `subtitles.ts` `<[^>]+>` eating math (`a < b && c > d`), overlap lookup, missing `notesMarkdown` in Obsidian export | **P1** | **ACCEPT & FIX** | Whitelist subtitle tags only, overlap-safe lookup, include `notesMarkdown` in Obsidian export |
| 18 | `AnalyticsView` danger confirm contrast + `spacedRepetition` Easy-on-new mastering + `PlanningView` completion sync | **P1** | **ACCEPT & FIX** | Fix danger contrast, keep `Easy` on rep 0 as `learning` until 2nd review, sync linked plan status on lesson completion |
| 19 | Dead legacy CSS (~30 unused classes & 5 `[data-theme='dark']` rules) + stale theme names in Tour/Docs/manifest | **P2** | **ACCEPT & FIX** | Prune dead CSS classes, sync `manifest.webmanifest`, `QuickStartTourModal`, `DocsAndShortcutsView`, remove duplicate controls & hardcoded `#ffe033` leaks |
| 20 | Drop Neobrutalism theme | **P2** | **MODIFY (KEEP)** | User explicitly requested Neobrutalism alongside Obsidian; keep all 4 themes cleanly isolated with zero leakage |
| 21 | Fabricated 45-day watch history seed | **P1** | **MODIFY (HONEST + OPT-IN)** | Start with honest empty `dailyStats: {}` + stop faking 60s on manual complete; add 1-click "Load Sample History" button on Analytics for demos |

---

## Full Raw Critic Report Summary

### Key Bugs Verified on Disk
1. `FlashcardReviewModal.tsx:27-38` — live mutation of `dueCards` while incrementing `idx` skips cards and ends early.
2. `App.tsx:1144-1147, 1183` + `InspectorPanel.tsx:190-203` — unstable inline `onPauseVideo` callback + `setLiveTime` ~4×/sec tore down the `1000ms` timer interval every ~250ms; unmounting the drawer destroyed the timer.
3. `PlaylistSidebar.tsx:72` — alphabetical `.sort()` overrode drag-and-drop reordering visually.
4. `VideoPlayerStage.tsx:800-1060` — global shortcuts fired behind open modals, blocked `Space` on focused buttons, and re-bound listeners ~4×/sec via `currentTime` dependency.
5. `FrameAnnotatorModal.tsx` & `VideoPlayerStage.tsx` — raw full-res base64 PNGs inside `state` silently overflowed `localStorage` (~5 MB) and serialized megabytes on every tick/keystroke.
6. `smart-video-player/package.json` — missing `tesseract.js`, `vitest`, and `"test"` script (relying on parent hoisting).
7. `SplitNotebookPanel.tsx:51` — local `snapshots` state lost on close/reload and bled across lessons; `@media print` clipped multi-page prints via `position: fixed` and printed white headings on white paper.
8. `VideoPlayerStage.tsx:278-347, 563, 598` — YouTube IFrame API stale closures, dead keyboard shortcuts, unsynced speed/volume/mute.
9. `App.tsx:638-659, 729-756` — reading closure counts mutated inside React 19 `setState` updaters.
10. `public/sw.js:31-45` — cache-first `index.html` stale deploy risk + only bypassed `.mp4`.
11. `VideoPlayerStage.tsx:1527` — unconditional `crossOrigin="anonymous"` broke non-CORS external streams with no `onError` UI.
12. `App.tsx:149-169, 246-252, 323-331` — IDB hydration write race & blind `setTimeout(220)` seek race.
13. `VideoPlayerStage.tsx:176, 488-506` — `new VideoAudioEngine()` allocated every render; `ambientGlow` re-rendered 2,247-line stage 4.5×/sec; `AnalyticsView` ran `JSON.stringify` every second.
14. `subtitles.ts:51` — `<[^>]+>` stripped math comparisons (`a < b && c > d`) and Obsidian export omitted `notesMarkdown`.
15. `theme.css` — ~30 dead legacy CSS classes and 5 dead `[data-theme='dark']` rules from earlier layout iterations.

---

## External LLM Review Triage (`Smart-Video-Player-Pro-v2-Review.md`)

In addition to the source-code audit above, we reviewed the external AI architecture review supplied by the user (`Smart-Video-Player-Pro-v2-Review.md`) and triaged every recommendation:

| External Finding | Decision | Action Taken / Status |
|---|---|---|
| **Whole-library write storm** (1s watch ticks re-serializing Base64 images to `localStorage` + IndexedDB) | **ACCEPT & FIX** | Debounced persistence (`1500ms` + immediate flush on `visibilitychange`/`beforeunload`), gated writes on `isHydrated`, compressed thumbnails to WebP/JPEG, stripped heavy data URLs from the `localStorage` mirror (full images stay in IndexedDB). *(Per-record normalized IDB tables + multi-tab revision locks logged for v3.0 roadmap.)* |
| **Waveform OOM on 2-hour videos** (`decodeAudioData` expanding to ~2.57 GiB PCM) | **ACCEPT & FIX** | Added strict **30-minute duration guard (`MAX_DECODE_DURATION_SEC = 1800`)**, **45 MB byte limit**, `AbortController` cancellation on track switch, and IndexedDB peak caching in `src/lib/waveform.ts`. |
| **Playback speed & pause precedence rules** (Hold-Space vs Silence Skip vs User Speed vs A-B Loop vs Intro Skip) | **ACCEPT & FIX** | Added `window.blur` cleanup for Hold-Space, explicit speed selection cancels Hold-Space, suppressed Silence Skipper during Hold-Space / A-B loop / clip export / CORS bypass, and gave explicit A-B loops precedence over intro/outro auto-skip. |
| **Web Audio cross-origin silence trap** (reusing a `<video>` routed through `createMediaElementSource` on a non-CORS URL outputs silence) | **ACCEPT & FIX** | Keyed `<video key="${video.id}-${corsBypass ? 'nocors' : 'cors'}">` so CORS fallback mounts a fresh unconnected `<video>` element outside Web Audio, and bypassed Web Audio / canvas / waveform when `corsBypass` is active. |
| **Honest privacy wording** (distinguishing local disk files vs YouTube/online URLs vs first-use OCR language pack) | **ACCEPT & FIX** | Updated copy across `DocsAndShortcutsView.tsx` and `QuickStartTourModal.tsx` to state clearly that local videos/notes stay on-device while online URLs connect to their hosts and OCR downloads its language pack on first use. |
| **Service Worker `Range` & audio/video destination bypass** | **ACCEPT & FIX** | Updated `public/sw.js` to bypass all `Range` header requests and `req.destination === 'video' || req.destination === 'audio'` in addition to media extensions, plus network-first HTML navigation. |
| **WCAG 2.2 keyboard-accessible timeline slider & drag-sort alternatives** | **ACCEPT & FIX** | Added `role="slider"`, `tabIndex={0}`, `aria-valuemin/max/now/valuetext`, Arrow/Home/End keys on `.timeline-wrap`, plus accessible **Move Up / Move Down** buttons alongside drag-and-drop in `PlaylistSidebar.tsx`. |
| **"Replay explanation (-8s → +12s)" on flashcards** | **ACCEPT & ADD** | Added a 1-click **`Replay Explanation (-8s/+12s)`** button on the answer face of `FlashcardReviewModal.tsx` that jumps to `max(0, t - 8)` and sets an active A-B loop `[t-8, t+12]` so learners can immediately re-watch the exact explanation without scrubbing. |
| **Larger v3.0 architectural refactors** (per-record normalized IDB schema with binary Blob attachments, multi-tab optimistic locking, stripping 5 Studio tabs down to 3) | **DEFER TO v3.0** | Kept the existing single-state IDB store + 5 compact Studio Tools tabs for v2.1 stability and zero data-migration risk; tracked as v3.0 architecture tickets. |
