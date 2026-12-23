# S5 Implementation Report — Undo for Removed Lectures

## 1. Summary

**Status: COMPLETE**

Phase **S5 (Undo for Removed Lectures)** has been implemented locally on branch `feature/s5-undo-removed-lectures` (branched from `main` at `a318aba`).

- Removing a lecture now takes it out of the library immediately (selecting the next lecture — or previous at the end — paused, and updating `lastVideoId`) and shows an **Undo** bar for **10 seconds** (pausing the timer while hovered or focused).
- Pressing **Undo** restores the exact lecture at its original position with its progress, notes, bookmarks, captures, flashcards, study plan entries, and open/last-opened role without losing anything changed in the meantime. Multiple removals undo in last-in-first-out order (`+N more`).
- Local video copies in the Media Vault are kept during the 10-second undo window so the video plays immediately after Undo without reloading. Their IDs are persisted under `removed-media` in IndexedDB (`durability: 'strict'`) and deleted only after the undo window expires (or 3 seconds after media check on the next start if the app closed/crashed), never while a restore dialog is open, never by a waiting/stopped tab, and never for a lecture still present in the library.
- The row bin icon is hidden until hovered or keyboard-focused (remaining visible on touch screens), works with keyboard `Tab` → `Enter` (moving focus to **Undo**), blurs after a mouse click so `Space` continues controlling playback, and `CommandPalette` now guards against missing `video.folder`.

All 85 unit tests (72 existing + 13 new), TypeScript checks, production builds, and browser tests H1–H18 passed. Nothing was pushed, merged, or deployed.

---

## 2. Environment, Branch, Commits, and Remotes

- **Working folder:** `C:\Users\shali\Desktop\ssc mock test\smart-video-player-v2`
- **OS:** Windows (`Microsoft Windows NT 10.0.26300.0`)
- **Node.js:** `v26.7.0`
- **Browser tested:** Google Chrome `159.0.8154.113` (isolated temporary profiles in scratch, port `5199` only)
- **Branch:** `feature/s5-undo-removed-lectures` (base `main` at `a318aba`)
- **Commits on `feature/s5-undo-removed-lectures` (plus this report commit):**
  - `c69c1fb` — `Stage 1: Add removedLectures logic, removed-media IDB list, and 13 unit tests`
  - `e2a2a4e` — `Stage 2: Add UndoBar, keyboard/hover bin visibility, and deferred media cleanup`
  - `46ea4e2` — `Stage 3: Guard against missing video.folder in CommandPalette search`
- **Result of `git remote -v`:** *(empty — no remote configured)*

---

## 3. Changed Files (`git diff --numstat a318aba..HEAD`)

Before committing this report:

```text
84	38	src/App.tsx
206	0	src/__tests__/removedLectures.test.ts
1	1	src/components/CommandPalette.tsx
6	2	src/components/PlaylistSidebar.tsx
59	0	src/components/UndoBar.tsx
28	0	src/lib/idbStore.ts
161	0	src/lib/removedLectures.ts
16	0	src/styles/theme.css
```

Plus this new report file: `S5_IMPLEMENTATION_REPORT.md`.

All files listed under **Do not change** (`lib/backup.ts`, `lib/relink.ts`, `lib/fsHandles.ts`, `lib/mediaVault.ts`, `lib/liveProgress.ts`, `lib/storage.ts`, `lib/tabSync.ts`, `components/TabNotice.tsx`, `components/ErrorBoundary.tsx`, `components/BackupRestorePanel.tsx`, `components/ReconnectDialog.tsx`, `components/VideoPlayerStage.tsx`, `components/HomeView.tsx`, `components/ImportModal.tsx`, `types/player.ts`, `sw.js`, `package.json`, `vite.config.ts`, `deploy.yml`, and all 11 existing test files) are completely untouched (`git diff a318aba..HEAD` has zero entries for them).

---

## 4. Differences From the Master Prompt

- **Code differences:** None. Every file and diff in Sections 3.1–3.7 and Section 7 was applied verbatim, keeping existing CRLF line endings on modified files.
- **Test adaptations on Windows:**
  - Crash/kill tests (H10, H16, and G1/G3 in H18) terminated only the test Chrome process tree started by the script via `taskkill /PID <childPid> /T /F` (never `/IM chrome.exe`), using temporary `--user-data-dir` profiles under scratch.

---

## 5. Type Check, Unit Tests, and Build Output (Before and After)

### Before (Stage 0 baseline on `main` at `a318aba`)

- `npx tsc --noEmit`: exit code `0`
- `npm test` (`vitest run`):
  ```text
  Test Files  11 passed (11)
       Tests  72 passed (72)
    Duration  1.16s
  ```
- `npm run build` (`tsc --noEmit && vite build`):
  ```text
  ✓ 1667 modules transformed.
  dist/index.html                   1.00 kB │ gzip:   0.52 kB
  dist/assets/index-gYlGDkf6.css  166.72 kB │ gzip:  28.30 kB
  dist/assets/index-3snn1X0e.js   616.18 kB │ gzip: 180.15 kB
  ✓ built in 3.37s
  ```

### After (final `feature/s5-undo-removed-lectures` at `46ea4e2`)

- `npx tsc --noEmit`: exit code `0`
- `npm test` (`vitest run`):
  ```text
  ✓ src/__tests__/format.test.ts (6 tests) 21ms
  ✓ src/__tests__/spacedRepetition.test.ts (4 tests) 13ms
  ✓ src/__tests__/subtitles.test.ts (5 tests) 24ms
  ✓ src/__tests__/relink.test.ts (14 tests) 15ms
  ✓ src/__tests__/lectureIntelligence.test.ts (4 tests) 26ms
  ✓ src/__tests__/storage.test.ts (2 tests) 8ms
  ✓ src/__tests__/mediaAndPdf.test.ts (3 tests) 42ms
  ✓ src/__tests__/liveProgress.test.ts (11 tests) 38ms
  ✓ src/__tests__/restore.test.ts (9 tests) 105ms
  ✓ src/__tests__/backup.test.ts (12 tests) 147ms
  ✓ src/__tests__/removedLectures.test.ts (13 tests) 215ms
  ✓ src/__tests__/miniPlayer.test.ts (2 tests) 4ms

  Test Files  12 passed (12)
       Tests  85 passed (85)
    Duration  1.77s
  ```
- `npm run build` (`tsc --noEmit && vite build`):
  ```text
  ✓ 1669 modules transformed.
  dist/index.html                   1.00 kB │ gzip:   0.52 kB
  dist/assets/index-D4--CXad.css  167.41 kB │ gzip:  28.47 kB
  dist/assets/index-C3UsL1sr.js   620.07 kB │ gzip: 181.46 kB
  ✓ built in 4.58s
  ```

---

## 6. Browser Tests H1–H18 (Production Build on Port 5199, plus `npm run dev` for H17)

Tested on a 5-lecture course of local MP4 videos where Lecture 3 (`03 Core Formulas`) had `lastPosition: 15`, `watchTime: 15`, `notesMarkdown`, 2 bookmarks, 1 PDF capture, 1 flashcard, and 1 study plan entry.

| # | Status | What Was Observed |
|---|---|---|
| **H1** | **PASS** | With mouse away from list: all 5 bin buttons had computed opacity `['0','0','0','0','0']`. After moving mouse to row 2: computed opacities became `['0','1','0','0','0']` (only row 2 visible). |
| **H2** | **PASS** | Played Lecture 3 (`!paused`) and clicked its bin: Undo bar showed `"Removed: 03 Core Formulas"` with **Undo**; Lecture 4 (`04 Practice`) opened paused (`paused: true`); saved `activeVideoId` and `lastVideoId` both equaled Lecture 4's ID. |
| **H3** | **PASS** | Clicked **Undo** within 10s and saved: saved library was strictly identical to before removal (same 5 lectures/order, Lecture 3 open at `15s`, `notesMarkdown`, 2 bookmarks, 1 capture, 1 flashcard, 1 plan entry, and `lastVideoId`). |
| **H4** | **PASS** | Removed 3 lectures (`02 Basics`, `04 Practice`, `01 Intro`): bar showed `"Removed: 01 Intro"` and `"+2 more"`. Pressed **Undo** 3 times: restored in exact LIFO order (`01 Intro` → `04 Practice` → `02 Basics`); saved library identical. |
| **H5** | **PASS** | Removed local Lecture 3, clicked **Undo**, played immediately without reload (`paused: false`, time advanced `15.00s → 15.86s`). Reloaded: Lecture 3 stayed connected (`isEphemeral: false`) with all `5` blobs intact in Media Vault. |
| **H6** | **PASS** | Removed a local lecture and waited `11.2s`: Undo bar disappeared, removed lecture's blob was deleted from Media Vault (`4 → 3` blobs), and all other copies remained. |
| **H7** | **PASS** | Keyboard: focused row 2, pressed `Tab` → bin focused (`opacity: '1'`, `aria-label="Remove Basics"`); pressed `Enter` → lecture removed (`4` rows) and focus moved to **Undo** button; pressed `Enter` again → lecture restored (`5` rows). |
| **H8** | **PASS** | Pressed `Space` after mouse removal → video started playing (`playingAfterRemoveSpace: true`). Clicked **Undo** with mouse (blurred button) and pressed `Space` → video paused (`pausedAfterUndoSpace: true`). |
| **H9** | **PASS** | Hovered mouse over Undo bar for `12s` → bar stayed visible. Moved mouse away: still visible at `7s`, disappeared by `11s` (after the 10s timeout). |
| **H10** | **PASS** | • **Kill after 3.5s:** Reopened and waited `6s` → lecture stayed removed, its blob copy was deleted (`blobCount: 4`), and `removed-media` key was cleared (`null`).<br>• **Kill after 0.3s (before save):** Reopened and waited `6s` → lecture remained in library, its blob stayed intact (`blobCount: 4`), and lecture stayed connected (`isEphemeral: false`). |
| **H11** | **PASS** | • Removed a lecture, navigated to `#home`, pressed **Undo** → lecture restored (`5` videos) and stayed on `#home`.<br>• Removed another lecture, navigated to `#home`, deleted playlist → Undo bar disappeared immediately; after reload and `6s` wait, `0` blobs remained in Media Vault. |
| **H12** | **PASS** | Downloaded backup of 5-lecture course, removed Lecture 3, opened Restore dialog with backup and waited `11.2s` → blob copy was NOT deleted while dialog was open. Restored → all `5` lectures present and connected (`5` blobs). Clicked **Undo Restore** → Lecture 3 removed again (`4` lectures). |
| **H13** | **PASS** | Removed Lecture 2 in Tab 1; opened Tab 2 (`"The app is already open in another tab"`) and waited `5s` → waiting Tab 2 deleted nothing. Clicked **Use This Tab** → Tab 1 stopped (`"You are using the app in another tab"`), Tab 2 reloaded and deleted the removed copy (`4` blobs); waiting another `5s` confirmed Tab 1 deleted nothing further. |
| **H14** | **PASS** | Checked Undo bar with long Hindi title (`"गणित अध्याय 12 — त्रिकोणमिति एवं ज्यामिति के महत्वपूर्ण प्रश्न (भाग 2)"`) and `"+1 more"` across all 4 themes (`obsidian`, `alabaster`, `neobrutalism`, `oled`) at both `1440×900` and `1024×768` (`8/8` checks): `barW: 340px`, fits inside viewport with zero overflow, readable contrast, and both **MARK DONE** and **+ ADD** remained unobstructed and clickable via `elementFromPoint`. |
| **H15** | **PASS** | Seeded a lecture omitting the `folder` property, pressed `Ctrl+K`, typed `zzz`: `hasCrash: false`, CommandPalette cleanly showed `"No matching commands, lessons, bookmarks, or transcript cues."`. |
| **H16** | **PASS** | Left `removed-media` on disk (killed 3.5s after removal), checked out `a318aba` and opened the same profile → `a318aba` opened cleanly with `4` lectures and zero crash (ignoring `removed-media`, leaving `5` blobs). Switched back to `feature/s5-undo-removed-lectures`, reopened and waited `6s` → S5 deleted the stale copy (`4` blobs, `removed-media` cleared). |
| **H17** | **PASS** | Ran H3, H4, and H6 against `npm run dev` (React StrictMode on port `5199`): H3 identical after Undo, H4 identical after 3x LIFO Undo, H6 removed bar and deleted blob after 11s (`5 → 4` blobs). |
| **H18** | **PASS** | Repeated all requested S1–S4 regressions on the final S5 production build:<br>• **S1:** `M1` PASS, `M12` PASS, `M15` PASS.<br>• **S2:** `F1` PASS, `F2` PASS, `F5` PASS, `F14` PASS.<br>• **S3:** `G1` PASS (played `27.96s`, kept `24.39s`, loss `3.57s`), `G3` PASS, `G8` PASS, `G9` PASS, `G10` PASS.<br>• **S4:** `G13` PASS (all 5 triggers exact; `G14` also PASS). |

---

## 7. Acceptance Criteria (AC1–AC14)

- [x] **AC1.** Undo gives back exactly the same library — Verified in H3, H4, H17, and `removedLectures.test.ts` (`gives back exactly the same library for every lecture`, `gives back several lectures, the last one first`).
- [x] **AC2.** Changes during the undo time stay — Verified in `removedLectures.test.ts` (`keeps everything that changed in the meantime`, `does not take the student away from another lecture`).
- [x] **AC3.** Local videos play directly after Undo and stay connected — Verified in H5 (`15.00s → 15.86s` without reload, connected after reload with all 5 blobs).
- [x] **AC4.** Copies are deleted only after the undo time, and never for a lecture in the library — Verified in H6, H10 (0.3s kill keeps copy), H12 (kept while restore dialog open & after restore), and `removedLectures.test.ts`.
- [x] **AC5.** A closed or killed app leaves no unused copy behind — Verified in H10 (3.5s kill cleans up on next start), H11 (`0` blobs after playlist delete & restart), and H16.
- [x] **AC6.** The next lecture opens, and `lastVideoId` is always valid — Verified in H2 and `removedLectures.test.ts`.
- [x] **AC7.** The bin is visible only when it is needed, and works with the keyboard — Verified in H1 and H7.
- [x] **AC8.** The space bar controls the video as before — Verified in H8 (both after mouse removal and after mouse Undo).
- [x] **AC9.** Works with restore, playlist delete, and two tabs — Verified in H11, H12, and H13.
- [x] **AC10.** The message is readable in all themes; search does not crash — Verified in H14 (4 themes × 2 viewports) and H15.
- [x] **AC11.** The earlier version can open the data; `npm run dev` works — Verified in H16 (`a318aba` → S5) and H17 (`npm run dev`).
- [x] **AC12.** S1–S4 still work — Verified in H18 (`M1`, `M12`, `M15`, `F1`, `F2`, `F5`, `F14`, `G1`, `G3`, `G8–G10`, `G13`).
- [x] **AC13.** Type check and build are clean; all 85 tests pass; existing tests unchanged; no new package; files under "Do not change" untouched — Verified (`tsc` exit `0`, `85/85` tests, build `4.58s`, `git diff --numstat a318aba..HEAD` contains only the 8 allowed files).
- [x] **AC14.** `git remote -v` is empty; nothing was pushed, merged, or deployed — Verified (`git remote -v` empty; work remains only on local branch `feature/s5-undo-removed-lectures`).

---

## 8. Other Problems Noticed (Not Fixed — Out of Scope)

1. **Empty-library hard-crash persistence:** When deleting the very last playlist (leaving `playlists: []`), `resolveStartupDecision` falls back to `localStorage` mirror because `hasFullPlaylists` is `false` and `recordEpoch === mirrorEpoch`; if Chrome is killed abruptly within ~1s before Chromium flushes `localStorage` to disk, the deleted last playlist could reappear until a normal close/flush (normal close/reload persists cleanly as verified in H11). Left untouched as out of scope for S5.
2. **Pre-existing Vite chunk size warning:** `dist/assets/index-*.js` is `620.07 kB` (`> 500 kB` Vite warning), pre-existing from baseline (`616.18 kB`). Left untouched as out of scope.

---

## 9. Manual Check (Section 10) — **To Be Done by Shalin**

The following 3-minute check from Section 10 is **to be done by Shalin** using a test playlist with 3 short copied videos (not a real course):

1. Open the playlist and mark the second lecture DONE. Move the mouse over the list. The bin appears only on one row at a time.
2. Remove the second lecture and press **Undo**. It should be back in the same place, still DONE, and it should play.
3. Remove it again and wait until the message is gone. Reload the page. It should stay removed, and the other two should still play.
4. Delete the test playlist.
