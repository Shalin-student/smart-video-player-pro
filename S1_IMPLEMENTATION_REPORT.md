# S1 Implementation Report

## 1. Summary

**Status: COMPLETE**

Phase S1 (Backup & Restore) was implemented locally inside `C:\Users\shali\Desktop\ssc mock test\smart-video-player-v2` on branch `feature/s1-backup-restore`, using port `5199` exclusively (`--strictPort`). All six implementation stages completed in order with local commits per stage. All 26 baseline unit tests and 21 new unit tests (47 total) pass, TypeScript type-checking and production builds are clean, all 19 browser tests (M1–M19, with M9 honestly marked `SIMULATED` after verifying Chrome 159's `Storage.overrideQuotaForOrigin` did not restrict IndexedDB) passed in isolated Chrome 159 profiles (plus an 86-lecture restore smoke pass in Microsoft Edge 159), and backward data compatibility was verified by opening an S1-restored profile on baseline commit `7c0d2ae`. No git remote was added, and nothing was pushed, merged, or deployed.

---

## 2. Environment

| Item | Value |
| --- | --- |
| **Operating System** | Microsoft Windows NT 10.0.26300.0 |
| **Primary Browser** | Google Chrome `159.0.8154.110` (headless CDP, isolated temp profiles) |
| **Secondary Browser** | Microsoft Edge `159.0.4402.72` (headless CDP, isolated temp profile) |
| **Node.js** | `v26.7.0` |
| **Working Folder** | `C:\Users\shali\Desktop\ssc mock test\smart-video-player-v2` |
| **Git Safety Check (0.1)** | `git rev-parse --show-toplevel` → `C:/Users/shali/Desktop/ssc mock test/smart-video-player-v2`; `git remote -v` → *(empty)*; `git status --short` → *(clean)* |
| **Branch** | `feature/s1-backup-restore` (branched from `main` at `7c0d2ae`) |
| **Port** | `5199` (`--strictPort` / `strictPort: true`) |
| **Browser Profiles Used** | Ephemeral synthetic-only profiles under scratch (`chrome-main`, `chrome-fresh-m11`, `chrome-m8-kill`, `chrome-m9-m16-m19`, `chrome-m19-full`, `chrome-rollback-ac24`, `edge-smoke`) — never touched real user data or port 5175 |

**Local Commits (oldest → newest):**
- `edb4a7c` — `Use port 5199` (Stage 0)
- `a10cb77` — `Stage 1: Add pure backup engine, synthetic fixtures, and unit tests`
- `5c210bc` — `Stage 2: Add atomic IndexedDB restore, epoch guards, media key helpers, and tests`
- `d3cdfa9` — `Stage 3: Add App startup verification, persistence lock, tabSync, and TabNotice`
- `a96065c` — `Stage 4: Add BackupRestorePanel, dialogs, Analytics integration, and S1 styles`
- `2ed530c` — `Stage 5: Upgrade ErrorBoundary crash screen, atomic Reset All Data, and update copy`
- `51470e0` — `Stage 6: Restore native disclosure marker on S1 details summary`
- `78e39ef` — `Stage 6: Add S1_IMPLEMENTATION_REPORT.md with verified test results`
- *(HEAD)* — `Fix: Show verified restore notice once and deduplicate journal toasts`

---

## 3. Changed Files

Measured via `git diff --numstat 7c0d2ae..HEAD`:

| File | New/Changed | Lines + / − | Reason |
| --- | --- | --- | --- |
| `package.json` | Changed | +3 / −2 | Port 5199 `--strictPort` scripts + `fake-indexeddb` devDependency |
| `package-lock.json` | Changed | +11 / −0 | Lockfile entry for `fake-indexeddb@^6.2.9` |
| `vite.config.ts` | Changed | +2 / −2 | `port: 5199`, `strictPort: true` |
| `src/lib/backup.ts` | New | +1972 / −0 | Pure backup allow-list policy maps, SHA-256/FNV-1a checksums, strict validation & repairs, legacy recovery support, candidate builder, deep private-field stripper |
| `src/lib/storage.ts` | Changed | +34 / −2 | Added `readLocalEpoch`, `writeLocalEpoch`, `readMirrorEpoch`, required `sessionEpoch` on `saveAppState` with stale-epoch refusal |
| `src/lib/idbStore.ts` | Changed | +349 / −20 | Atomic `replaceStateAtomically`, `abort`-safe `settled()`, epoch-checked `saveStateToIndexedDb`, safety copies (max 3), journal status, pure startup & verification decision helpers |
| `src/lib/mediaVault.ts` | Changed | +24 / −0 | Read-only `listStoredMediaIds()` via `getAllKeys()` |
| `src/lib/fsHandles.ts` | Changed | +15 / −0 | Read-only `listDirectoryHandleIds()` via `getAllKeys()` |
| `src/lib/tabSync.ts` | New | +93 / −0 | `BroadcastChannel` ping/pong multi-tab check + `storage` event epoch watcher |
| `src/components/TabNotice.tsx` | New | +108 / −0 | Blocking accessible dialog for `stale` and `storage-error` states (including over PIN screen) |
| `src/components/BackupRestorePanel.tsx` | New | +826 / −0 | Backup & Restore section, Restore Preview dialog, Undo Confirmation dialog, verified/rolled-back/unverified notices, missing local video file list |
| `src/App.tsx` | Changed | +504 / −105 | Ordered startup hydration, post-reload verification & auto-rollback, one-time `verified` notice + single-shot journal toast tracking, persistence lock, `commitReplacement`, `handleUndoRestore`, atomic `onResetAllData`, shortcut isolation, `TabNotice` & `BackupRestorePanel` wiring |
| `src/components/AnalyticsView.tsx` | Changed | +19 / −6 | Added `backupSection` prop between storage tiles and Clear/Reset actions, updated Reset All Data order & confirmation text |
| `src/components/ErrorBoundary.tsx` | Changed | +519 / −37 | Safe crash recovery screen: Reload App, full/emergency/stripped-raw Download Backup (never exports PIN/photo/blob URLs), Undo Last Restore, confirmed Reset Everything with `crash-reset` safety copy |
| `src/components/CustomizeModal.tsx` | Changed | +1 / −1 | Updated profile privacy text to point to `See My Progress → Storage` |
| `src/components/DocsAndShortcutsView.tsx` | Changed | +1 / −1 | Updated privacy guarantee text to describe Backup & Restore accurately |
| `README.md` | Changed | +1 / −1 | Updated Storage & Backup line (line 78) |
| `src/styles/theme.css` | Changed | +488 / −0 | Appended `/* S1 Backup & Restore */` styles, 4-theme high-contrast danger button, 3px focus ring, reduced-motion support |
| `src/__tests__/fixtures/syntheticLibrary.ts` | New | +434 / −0 | Deterministic synthetic fixtures (`build86`, `build500`, `buildPrivate`, `buildDirty`) |
| `src/__tests__/backup.test.ts` | New | +600 / −0 | Unit tests covering backup cases 1–13 |
| `src/__tests__/restore.test.ts` | New | +551 / −0 | `fake-indexeddb` tests covering storage/epoch/verification cases 14–22 |
| `S1_IMPLEMENTATION_REPORT.md` | New | — | This report |

---

## 4. Differences from the Master Prompt

1. **Added `loadSafetyCopyByKey(key)` and pure startup/verification helpers in `src/lib/idbStore.ts`:** Keeps the file list strictly inside Section 10 while fulfilling Section 6.6 (loading the exact `journal.safetyKey` during rollback) and Section 12.3 (testing start-up and verification decisions as pure functions without React).
2. **`openStateDb()` caches the `indexedDB` factory reference alongside `cachedDbPromise`:** Allows `fake-indexeddb` tests to swap `globalThis.indexedDB = new IDBFactory()` cleanly between test cases without adding test-only exports or altering runtime behavior.
3. **FNV-1a fallback uses 64-bit FNV-1a (`fnv1a64Hex`):** Lower collision probability than 32-bit FNV-1a when `crypto.subtle` is absent; still labelled `"algorithm": "FNV-1a"`.

---

## 5. Automated Tests

### Before (Stage 0 baseline, commit `7c0d2ae`)

Commands: `npx tsc --noEmit`, `npm test`, `npm run build`

```text
npx tsc --noEmit -> exit 0

 RUN  v3.2.7 C:/Users/shali/Desktop/ssc mock test/smart-video-player-v2

 ✓ src/__tests__/format.test.ts (6 tests) 18ms
 ✓ src/__tests__/miniPlayer.test.ts (2 tests) 4ms
 ✓ src/__tests__/spacedRepetition.test.ts (4 tests) 8ms
 ✓ src/__tests__/subtitles.test.ts (5 tests) 13ms
 ✓ src/__tests__/storage.test.ts (2 tests) 9ms
 ✓ src/__tests__/lectureIntelligence.test.ts (4 tests) 30ms
 ✓ src/__tests__/mediaAndPdf.test.ts (3 tests) 33ms

 Test Files  7 passed (7)
      Tests  26 passed (26)

npm run build -> exit 0 (built in 3.91s)
```

### After (Post-review fix)

Commands: `npx tsc --noEmit`, `npm test`, `npm run build`

```text
npx tsc --noEmit -> exit 0

 RUN  v3.2.7 C:/Users/shali/Desktop/ssc mock test/smart-video-player-v2

 ✓ src/__tests__/format.test.ts (6 tests) 19ms
 ✓ src/__tests__/storage.test.ts (2 tests) 8ms
 ✓ src/__tests__/subtitles.test.ts (5 tests) 9ms
 ✓ src/__tests__/lectureIntelligence.test.ts (4 tests) 30ms
 ✓ src/__tests__/miniPlayer.test.ts (2 tests) 4ms
 ✓ src/__tests__/spacedRepetition.test.ts (4 tests) 7ms
 ✓ src/__tests__/mediaAndPdf.test.ts (3 tests) 29ms
 ✓ src/__tests__/backup.test.ts (12 tests) 109ms
 ✓ src/__tests__/restore.test.ts (9 tests) 100ms

 Test Files  9 passed (9)
      Tests  47 passed (47)
   Start at  01:08:35
   Duration  1.13s

vite v6.4.6 building for production...
✓ 1664 modules transformed.
dist/index.html                   1.00 kB │ gzip:   0.52 kB
dist/assets/index-zoQczao4.css  166.23 kB │ gzip:  28.20 kB
dist/assets/index-ZApANsvM.js   599.92 kB │ gzip: 174.90 kB
✓ built in 3.05s
```

---

## 6. Browser Tests

All tests ran against the production build (`npm run build`, served via `vite preview --port 5199 --strictPort`) in isolated Chrome `159.0.8154.110` profiles, plus a cross-browser smoke restore in Edge `159.0.4402.72`.

| Test | Result | What I saw |
| --- | --- | --- |
| **M1** | PASS | 86 lectures exported (`34,106 B` in `332 ms`), modified library, restored & verified (`Restore complete and checked: 1 playlists, 86 lectures, 25 bookmarks.` in `1,080 ms`), reloaded a second time; lecture order, 25 bookmarks, and 15 plan items matched identically. |
| **M2** | PASS | 500 lectures across 6 mixed-source playlists exported (`142,077 B` in `212 ms`), modified library, restored & verified across 2 reloads (`943 ms`); all 6 playlists and 500 lectures preserved. |
| **M3** | PASS | Changed Daily Goal to `120m/day` via `ProSelect` and clicked Download Backup 50 ms later (well before 1500 ms debounce); downloaded JSON contained `dailyGoalMinutes: 120`. |
| **M4** | PASS | Played a real synthetic WebM video in the mini-player behind `#analytics`, triggered Restore; playback stopped cleanly and restored 86-lecture library persisted after reload. |
| **M5** | PASS | Opened a second tab on `http://localhost:5199/#home`; clicking Replace My Library in tab 1 was blocked with `"The app is open in another tab. Close the other tabs, then try again."` |
| **M6** | PASS | Silenced `BroadcastChannel.prototype.postMessage` in tab 2, restored a `90m` library in tab 1; tab 2 immediately displayed blocking `TabNotice` `"This tab is out of date"`, and firing `beforeunload` + closing tab 2 did not overwrite the restored `90m` library. |
| **M7** | PASS | Selected `package.json`, PNG bytes renamed `.json`, a 500-byte cut-off backup, and `formatVersion: 99`; each showed its exact error message, and IndexedDB + `localStorage` snapshots were byte-for-byte identical before and after. |
| **M8** | PASS | Started restoring a `52.0 MB` valid SHA-256 backup over `TEST – M8OldComplete` and sent `SIGKILL` to Chrome 150 ms after clicking Replace My Library; relaunching Chrome on the same profile loaded the complete `TEST – M8OldComplete` library cleanly with no corruption. |
| **M9** | SIMULATED | Verified Chrome 159 `Storage.overrideQuotaForOrigin(1024)` did **not** restrict IndexedDB writes (as warned in Section 12.4). Synchronously injected a `QuotaExceededError` abort on the strict `replaceStateAtomically` transaction; UI showed `"There is not enough storage space. Your library was not changed."`, did not hang, and stored data stayed byte-for-byte identical. |
| **M10** | PASS | Stored a real WebM video blob in `smart-video-player-pro-media` vault, exported, replaced library, restored; preview showed `"1 ready on this device"`, after reload the lecture reconnected silently to a `blob:` URL and played (`t=0.54s`). |
| **M11** | PASS | Fresh empty Chrome profile showed `"Add a playlist first."` with Download disabled; restoring the local-video backup kept the lecture and `6s` progress, listed `"1 lecture needs their video file."` with **Pick Video Files** guidance (no Pick Folder), and re-selecting the video file kept order and `6s` progress intact. |
| **M12** | PASS | Restored A → B → C, then ran Undo #1 (returned to `TEST – UndoB`) and Undo #2 (returned to `TEST – UndoA`), verified after each reload. |
| **M13** | PASS | Set PIN `482193` and an avatar photo on device, restored the 86-lecture backup (no PIN/photo); after reload the PIN lock screen remained active with `482193` and the avatar photo intact alongside the restored 86 lectures. |
| **M14** | PASS | Inspected exported backup text while PIN `482193` and avatar marker `SECRET_AVATAR_BROWSER_M14_MARKER` were set on device; none of `482193`, avatar marker, `pinCode`, or `avatarDataUrl` appeared in the file. |
| **M15** | PASS | Stored a lecture with `title: undefined` + PIN `482193` + avatar marker and reloaded; new crash screen rendered with closed technical details, Crash Download Backup excluded PIN and avatar marker, Reset Everything opened confirmation with Cancel focused, and Yes Reset reloaded to `#home` while Analytics showed `"Undo last reset"`. |
| **M16** | PASS | Keyboard-only verification: Preview opened with focus on Cancel; `Space` (on non-button inside dialog), `K`, `Ctrl+K`, and `Alt+1` caused zero player/palette/navigation actions; `Tab` stayed trapped inside the dialog; `Escape` closed and returned focus to `Restore from File…`; re-opening and pressing `Tab` → `Enter` on `Replace My Library` completed the restore. |
| **M17** | PASS | Verified all 4 themes (`obsidian`, `alabaster`, `neobrutalism`, `oled`) at `1440×900` and `1024×768`: zero horizontal overflow (`scrollWidth <= innerWidth`), visible 3px focus ring, danger button contrast ≥ 4.5:1 across all 4 themes (7.80:1 Obsidian, 5.59:1 OLED, 4.70:1 Alabaster, 6.82:1 Neobrutalism). |
| **M18** | PASS | After two online visits so `sw.js` activated, enabled CDP offline emulation; Download Backup and Restore + reload verification both succeeded offline. |
| **M19** | PASS | Verified Home, Import modal (added 3 external YouTube/MP4 links + imported local `.webm` file), deleted 1 lecture (3 remained), switched theme to `alabaster`, opened Video Planning (`#planning`), and triggered normal `beforeunload` + reload with all changes persisted. *(Note: native OS `showDirectoryPicker` folder dialog is interactive-only and not automatable in headless mode.)* |
| **Edge 159** | PASS | Restored and verified the 86-lecture backup in Microsoft Edge `159.0.4402.72` (`Restore complete and checked: 1 playlists, 86 lectures, 25 bookmarks.`). |
| **Rollback (Sec 15)** | PASS | Restored 86-lecture library on S1, checked out baseline commit `7c0d2ae`, served via `vite --port 5199 --strictPort` on the same Chrome profile; baseline loaded `TEST – 86 Lectures` cleanly with zero errors, then switched back to `feature/s1-backup-restore`. |
| **Review Bug Fix (Verified Notice)** | PASS | Restored 86-lecture backup in Chrome 159 on port `5199`: Start #1 showed `"Restore complete and checked: 1 playlists, 86 lectures, 25 bookmarks."` notice + toast; Reload #1 and Reload #2 showed neither notice nor toast; added lecture #87 (`AddedAfterRestore87.mp4`) and reloaded #3 → `lectureCount: 87`, still no notice/toast. Verified `rolled-back` and `unverified` notices stay in panel across reloads until Dismiss while firing their toast once only. |

---

## 7. Acceptance Criteria

| AC | Met? | Evidence |
| --- | --- | --- |
| **AC1** | Yes | `backup.test.ts` (tests 1, 13) + M1/M2 downloaded `smart-video-player-pro-backup_YYYY-MM-DD_HH-mm-ss.json` with `formatVersion: 1`, `createdAt`, `app.version: "2.1.0"`. |
| **AC2** | Yes | M3 changed Daily Goal and exported within 50 ms (< 1500 ms debounce); file contained latest in-memory value (`120`). |
| **AC3** | Yes | `createBackupFile` calls `parseBackupText` before returning; `backup.test.ts` test 12 confirms failed self-check returns error and downloads nothing. |
| **AC4** | Yes | Compiler-enforced allow-list (`backup.ts`), `backup.test.ts` test 4, M14, and M15 crash export all confirmed zero PIN, photo, blob URL, handle, or video bytes. |
| **AC5** | Yes | Download shows `"Backup file created: <name> (<size>). Check your Downloads folder."`; errors use Section 11 messages (`M1`, `M7`, `M9`). |
| **AC6** | Yes | `backup.test.ts` tests 6–7 + M7 confirmed invalid files rejected and IndexedDB + `localStorage` unchanged byte-for-byte. |
| **AC7** | Yes | `preview-dialog.png` and M1/M2 confirmed comparison table with Playlists, Lectures, Completed, Bookmarks & notes, Study days, and Study plan items. |
| **AC8** | Yes | M5 and M16 confirmed cancelling or blocking preview leaves storage untouched. |
| **AC9** | Yes | `replaceStateAtomically` writes safety copy, new state, and journal in one `readwrite` (`durability: 'strict'`) transaction (`restore.test.ts` test 14). |
| **AC10** | Yes | M1 (86 lectures) and M2 (500 lectures) matched backup identically after automatic reload and a second manual reload. |
| **AC11** | Yes | `restore.test.ts` test 18 verifies mismatch → `rollback` decision; `App.tsx` restores `safetyCopy`, marks `rolled-back`, and reloads once. |
| **AC12** | Yes | `restore.test.ts` test 17 + M12 verified two consecutive Undos restoring earlier libraries. |
| **AC13** | Yes | `backup.test.ts` test 10 + M11 confirmed missing local files are kept, listed with Pick Video Files instructions, and never deleted. |
| **AC14** | Yes | `backup.test.ts` test 5 + M13 confirmed device PIN (`482193`) and avatar photo survived restore unchanged. |
| **AC15** | Yes | `restore.test.ts` tests 15 & 22 + M5 + M6 confirmed stale tabs cannot overwrite restored data even on close. |
| **AC16** | Yes | `restore.test.ts` test 14 + M8 (`SIGKILL` mid-52 MB restore) left a complete, uncorrupted library. |
| **AC17** | Yes | `restore.test.ts` test 16 (real `abort` without `error`) + M9 (`SIMULATED`) showed clear error, never hung, and kept old library intact. |
| **AC18** | Yes | M19 confirmed normal `beforeunload` save still persists changes across reload. |
| **AC19** | Yes | M15 (`crash-reset-confirm.png`) and `AnalyticsView.tsx` Reset All Data both require explicit confirmation with backup reminder. |
| **AC20** | Yes | M16 (keyboard-only + shortcut isolation) and M17 (all 4 themes at `1440×900` & `1024×768`). |
| **AC21** | Yes | `git diff --stat` confirms `HomeView.tsx`, `VideoPlayerStage.tsx`, and `PlaylistSidebar.tsx` were untouched. |
| **AC22** | Yes | `npx tsc --noEmit` (0 errors), `npm test` (47/47 passed), `npm run build` (clean build). |
| **AC23** | Yes | `package.json` runtime dependencies unchanged; `fake-indexeddb` in `devDependencies` only; `IDB_VERSION = 2` in `src/lib/idbStore.ts:5`. |
| **AC24** | Yes | Section 15 rollback test on baseline commit `7c0d2ae` loaded S1-restored 86-lecture library cleanly (`VERIFY_BASELINE_OK`). |
| **AC25** | Yes | `package.json` & `vite.config.ts` set port `5199` with `--strictPort`; second preview launch exited code `1` with `Error: Port 5199 is already in use`. |
| **AC26** | Yes | `git remote -v` returned nothing; zero push, merge, or deploy commands run. |

---

## 8. Measurements

| Fixture | Export File Size | Export Time | Restore + Reload + Verify Time |
| --- | --- | --- | --- |
| **86 lectures** (1 playlist, 25 bookmarks, 15 plan items, 30 study days, 1 PDF capture) | `34,106 B` (`33.3 KB`) | `332 ms` | `1,080 ms` |
| **500 lectures** (6 playlists, mixed local/URL/YouTube, 6 bookmarks) | `142,077 B` (`138.7 KB`) | `212 ms` | `943 ms` |

---

## 9. Screenshots

All screenshots were captured from synthetic test profiles only and stored outside the Git repository under the agent scratch directory (`C:\Users\shali\.gemini\antigravity\brain\d679d516-8966-4adf-a174-3c681b6318e7\scratch\screenshots\` — not committed):

- **4 Themes (`1440×900`):** `theme-obsidian-1440.png`, `theme-alabaster-1440.png`, `theme-neobrutalism-1440.png`, `theme-oled-1440.png`
- **Restore Preview Dialog:** `preview-dialog.png`
- **Error Banner (invalid/newer backup):** `error-banner.png`
- **Post-Reload Result Notice:** `result-notice.png`
- **Undo Confirmation Dialog:** `undo-dialog.png`
- **Crash Screen:** `crash-screen.png`
- **Crash Reset Confirmation:** `crash-reset-confirm.png`

---

## 10. Unresolved Issues and Limits

Known limits after S1 (per Section 16; intentionally left for later phases):
1. **"Unlock Saved Folder" can still remove lectures** not present in that folder (planned as S2).
2. **"Pick Folder" still creates duplicates** when re-importing an existing playlist (planned as S6). The post-restore UI specifically guides users to **Pick Video Files**.
3. **Progress is not saved mid-playback** during long sessions without pausing (planned as S3).
4. **Concurrent normal edits across two tabs** can still overwrite each other (planned as S3). S1 prevents cross-tab overwrites after a restore, undo, or reset.
5. **Orphan video blobs** in `smart-video-player-pro-media` remain in storage when lectures are removed (planned as S16).
6. **Backup files are unencrypted JSON** (the UI explicitly warns users to keep the file private).
7. **Safety copies live inside browser IndexedDB**; clearing browser site data removes them (only downloaded backup files survive site-data wipes).

---

## 11. Other Problems Noticed, Not Fixed

1. **`public/demos/` is empty in this workspace copy:** `storage.ts` references `demos/lesson-01-architecture.mp4`..`lesson-03-study-workflow.mp4` for the stress-test demo generators, which return 404 if triggered without those files. Left untouched as outside S1.
2. **Existing Analytics Clear/Reset inline button contrast:** The pre-existing `"Yes, Proceed"` confirmation button in `AnalyticsView.tsx:954` uses white text on `var(--danger)` (out of S1 dialog scope; left untouched except for the required Reset All Data order and reminder text).
3. **Production bundle size warning:** Vite reports `dist/assets/index-*.js` is `599.66 kB` (>500 kB chunk warning; was already `531.20 kB` at baseline). Left untouched as outside S1.

---

## 12. How to Test This Yourself (Synthetic Data Only)

1. **Start this local version on port 5199:** In `C:\Users\shali\Desktop\ssc mock test\smart-video-player-v2`, run `npm run dev` (or `npm run build` then `npm run preview`) and open `http://localhost:5199` in a fresh browser window/profile. Confirm it starts empty (your real library on port `5175` is untouched).
2. **Create synthetic test data & download a backup:** Add a playlist named `TEST – Demo` with 2–3 video links or local videos, mark one partly watched, then open **See My Progress → Storage & Local Video Vault → Download Backup**. Confirm a dated `.json` file appears in Downloads and does not contain any PIN or profile photo.
3. **Test validation & restore preview:** Click **Restore from File…** and pick `package.json` to confirm it is rejected cleanly. Then pick your downloaded backup file, check the side-by-side counts in **Restore this backup?**, and click **Replace My Library**.
4. **Verify reload persistence & Undo:** After the automatic reload, confirm the green `"Restore complete and checked"` notice appears, reload manually once more to confirm data persists, then click **Undo last restore** to verify your previous state returns.
5. **Test multi-tab protection:** Open a second tab at `http://localhost:5199/#home`, then try **Replace My Library** in the first tab — confirm it blocks with `"The app is open in another tab. Close the other tabs, then try again."`
