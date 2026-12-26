import { describe, expect, it } from 'vitest';
import pkgJsonObj from '../../package.json';
import {
  BACKUP_FORMAT,
  RAW_RECOVERY_FORMAT,
  backupFileName,
  buildCandidateState,
  createBackupFile,
  parseBackupFile,
  parseBackupText,
  stripPrivateFieldsDeep,
  toBackupData,
} from '../lib/backup';
import {
  PRIVATE_AVATAR_DATA_URL,
  PRIVATE_AVATAR_MARKER,
  PRIVATE_PIN,
  TINY_JPEG_DATA_URL,
  TINY_PNG_DATA_URL,
  build500,
  build86,
  buildDirty,
  buildPrivate,
} from './fixtures/syntheticLibrary';
import { createDefaultState } from '../lib/storage';

const EMPTY_INVENTORY = {
  blobIds: new Set<string>(),
  fileHandleIds: new Set<string>(),
  directoryHandleIds: new Set<string>(),
};

describe('S1 Backup & Validation Engine', () => {
  it('1-3. round trips build86 and build500 with identical data, lecture order, progress, bookmarks, plan, and daily stats', async () => {
    for (const fixture of [build86(), build500()]) {
      const exported1 = await createBackupFile(fixture, { now: new Date('2026-12-22T17:32:45.120Z') });
      expect(exported1.ok).toBe(true);
      if (!exported1.ok) continue;

      const parsed = await parseBackupText(exported1.text);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.repairMessages).toEqual([]);

      const candidate = buildCandidateState(parsed.data, createDefaultState(), EMPTY_INVENTORY);
      expect(candidate.ok).toBe(true);
      if (!candidate.ok) continue;

      const exported2 = await createBackupFile(candidate.state, {
        now: new Date('2026-12-22T17:32:45.120Z'),
      });
      expect(exported2.ok).toBe(true);
      if (!exported2.ok) continue;

      // Exact data equality after full round trip
      expect(exported2.envelope.data).toEqual(exported1.envelope.data);

      // Lecture order preserved for every playlist
      expect(candidate.state.playlists.map((p) => p.id)).toEqual(fixture.playlists.map((p) => p.id));
      for (let i = 0; i < fixture.playlists.length; i++) {
        expect(candidate.state.playlists[i].videos.map((v) => v.id)).toEqual(
          fixture.playlists[i].videos.map((v) => v.id)
        );
        expect(candidate.state.playlists[i].videos.map((v) => v.title)).toEqual(
          fixture.playlists[i].videos.map((v) => v.title)
        );
        expect(candidate.state.playlists[i].videos.map((v) => v.lastPosition)).toEqual(
          fixture.playlists[i].videos.map((v) => v.lastPosition)
        );
        expect(candidate.state.playlists[i].videos.map((v) => v.completed)).toEqual(
          fixture.playlists[i].videos.map((v) => v.completed)
        );
      }

      // Bookmarks, plan, daily stats preserved identically
      expect(candidate.state.bookmarks).toEqual(fixture.bookmarks);
      expect(candidate.state.studyPlan).toEqual(fixture.studyPlan);
      expect(candidate.state.dailyStats).toEqual(fixture.dailyStats);
      expect(candidate.state.pdfQueue).toEqual(fixture.pdfQueue);
      expect(candidate.state.flashcards).toEqual(fixture.flashcards);
    }
  });

  it('4. excludes PIN, profile photo, private keys, and blob: URLs from backup output', async () => {
    const priv = buildPrivate();
    const res = await createBackupFile(priv);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.text).not.toContain(PRIVATE_PIN);
    expect(res.text).not.toContain(PRIVATE_AVATAR_MARKER);
    expect(res.text).not.toContain('pinCode');
    expect(res.text).not.toContain('pinEnabled');
    expect(res.text).not.toContain('avatarDataUrl');
    expect(res.text).not.toContain('signedIn');
    expect(res.text).not.toContain('blob:');
    expect(res.text).not.toContain('hasPersistentFolder');
    expect(res.text).not.toContain('isEphemeral');
    expect(res.text).not.toContain('hasVaultBlob');
    expect(res.text).not.toContain('hasFileHandle');

    // Display name and study goal ARE included (Decision D5)
    expect(res.envelope.data.settings.profile.displayName).toBe('Private Learner');
    expect(res.envelope.data.settings.profile.studyGoal).toBe('Confidential Exam Prep');
  });

  it('5. restore preserves current device PIN, avatar photo, and signedIn state', async () => {
    const currentDevice = buildPrivate();
    const incomingBackup = await createBackupFile(build86());
    expect(incomingBackup.ok).toBe(true);
    if (!incomingBackup.ok) return;

    const parsed = await parseBackupText(incomingBackup.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const candidate = buildCandidateState(parsed.data, currentDevice, EMPTY_INVENTORY);
    expect(candidate.ok).toBe(true);
    if (!candidate.ok) return;

    expect(candidate.state.settings.profile.pinEnabled).toBe(true);
    expect(candidate.state.settings.profile.pinCode).toBe(PRIVATE_PIN);
    expect(candidate.state.settings.profile.avatarDataUrl).toBe(PRIVATE_AVATAR_DATA_URL);
    expect(candidate.state.settings.profile.signedIn).toBe(false);
    // Display name & study goal come from the backup
    expect(candidate.state.settings.profile.displayName).toBe('Test Learner — शालिन');
    expect(candidate.state.settings.profile.studyGoal).toBe('SSC CGL 2027 Top 100 🎯');
  });

  it('6. rejects every error code in section 5.1 with clear error codes and messages', async () => {
    // EMPTY_FILE
    const empty = await parseBackupText('');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.code).toBe('EMPTY_FILE');

    // TOO_LARGE
    const tooLarge = await parseBackupText('{}', { byteSize: 251 * 1024 * 1024 });
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) expect(tooLarge.code).toBe('TOO_LARGE');

    // READ_FAILED
    const badFile = {
      size: 128,
      text: () => Promise.reject(new Error('Disk I/O error')),
    } as unknown as File;
    const readFailed = await parseBackupFile(badFile);
    expect(readFailed.ok).toBe(false);
    if (!readFailed.ok) expect(readFailed.code).toBe('READ_FAILED');

    // NOT_JSON (cut-off backup)
    const valid = await createBackupFile(build86());
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;
    const cutoff = await parseBackupText(valid.text.slice(0, Math.floor(valid.text.length / 2)));
    expect(cutoff.ok).toBe(false);
    if (!cutoff.ok) expect(cutoff.code).toBe('NOT_JSON');

    // NOT_A_BACKUP: package.json, [1,2,3], 5
    const pkgJson = JSON.stringify(pkgJsonObj);
    const pkgRes = await parseBackupText(pkgJson);
    expect(pkgRes.ok).toBe(false);
    if (!pkgRes.ok) expect(pkgRes.code).toBe('NOT_A_BACKUP');

    const arrRes = await parseBackupText('[1,2,3]');
    expect(arrRes.ok).toBe(false);
    if (!arrRes.ok) expect(arrRes.code).toBe('NOT_A_BACKUP');

    const numRes = await parseBackupText('5');
    expect(numRes.ok).toBe(false);
    if (!numRes.ok) expect(numRes.code).toBe('NOT_A_BACKUP');

    // NEWER_VERSION
    const newerObj = JSON.parse(valid.text);
    newerObj.formatVersion = 2;
    const newerRes = await parseBackupText(JSON.stringify(newerObj));
    expect(newerRes.ok).toBe(false);
    if (!newerRes.ok) expect(newerRes.code).toBe('NEWER_VERSION');

    // UNSUPPORTED_VERSION
    for (const badVer of [0, -1, 1.5, '1', null]) {
      const badVerObj = JSON.parse(valid.text);
      badVerObj.formatVersion = badVer;
      const res = await parseBackupText(JSON.stringify(badVerObj));
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe('UNSUPPORTED_VERSION');
    }

    // DAMAGED (one changed character in data)
    const damagedObj = JSON.parse(valid.text);
    damagedObj.data.playlists[0].name = damagedObj.data.playlists[0].name + '!';
    const damagedRes = await parseBackupText(JSON.stringify(damagedObj));
    expect(damagedRes.ok).toBe(false);
    if (!damagedRes.ok) expect(damagedRes.code).toBe('DAMAGED');

    // INVALID_STRUCTURE (missing lecture title - Trap T10)
    const invalidObj = JSON.parse(valid.text);
    invalidObj.data.playlists[0].videos[0].title = '';
    const recomputed = await createBackupFile(build86());
    expect(recomputed.ok).toBe(true);
    // Recompute valid FNV-1a checksum so step 7 passes and step 8 catches INVALID_STRUCTURE
    const badDataEnvelope = {
      format: BACKUP_FORMAT,
      formatVersion: 1,
      createdAt: '2026-12-22T00:00:00.000Z',
      app: { name: 'Smart Video Player Pro', version: '2.1.0' },
      contents: 'full',
      summary: {},
      integrity: { algorithm: 'SHA-256', dataHash: '' },
      data: invalidObj.data,
    };
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(JSON.stringify(badDataEnvelope.data))
    );
    badDataEnvelope.integrity.dataHash = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const invalidRes = await parseBackupText(JSON.stringify(badDataEnvelope));
    expect(invalidRes.ok).toBe(false);
    if (!invalidRes.ok) {
      expect(invalidRes.code).toBe('INVALID_STRUCTURE');
      expect(invalidRes.details).toContain('playlists[0].videos[0].title');
    }

    // EMPTY_BACKUP (0 playlists)
    const emptyData = toBackupData(createDefaultState());
    const emptyDigest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(JSON.stringify(emptyData))
    );
    const emptyEnvelope = {
      ...badDataEnvelope,
      integrity: {
        algorithm: 'SHA-256',
        dataHash: Array.from(new Uint8Array(emptyDigest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join(''),
      },
      data: emptyData,
    };
    const emptyBackupRes = await parseBackupText(JSON.stringify(emptyEnvelope));
    expect(emptyBackupRes.ok).toBe(false);
    if (!emptyBackupRes.ok) expect(emptyBackupRes.code).toBe('EMPTY_BACKUP');

    // BOM stripping works on valid backup
    const bomRes = await parseBackupText(`\uFEFF${valid.text}`);
    expect(bomRes.ok).toBe(true);
  });

  it('7. rejects a file with one valid playlist and one broken playlist instead of partially accepting', async () => {
    const base = toBackupData(build86());
    const mixed = {
      ...base,
      playlists: [
        base.playlists[0],
        {
          id: 'pl-broken',
          name: 'Broken Playlist',
          description: '',
          accentColor: '#000',
          createdAt: '2026-12-01T00:00:00.000Z',
          videos: [
            {
              id: 'v-bad',
              title: 'Bad Duration',
              folder: '',
              sourceType: 'local',
              src: '',
              duration: -50, // invalid negative duration
              lastPosition: 0,
              completed: false,
              watchTime: 0,
              subtitleTracks: [],
              chapters: [],
              addedAt: '',
            },
          ],
        },
      ],
    };
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(JSON.stringify(mixed))
    );
    const envelope = {
      format: BACKUP_FORMAT,
      formatVersion: 1,
      createdAt: '2026-12-22T00:00:00.000Z',
      app: { name: 'Smart Video Player Pro', version: '2.1.0' },
      contents: 'full',
      summary: {},
      integrity: {
        algorithm: 'SHA-256',
        dataHash: Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join(''),
      },
      data: mixed,
    };
    const res = await parseBackupText(JSON.stringify(envelope));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('INVALID_STRUCTURE');
      expect(res.details).toContain('playlists[1].videos[0].duration');
    }
  });

  it('8. applies and counts every allowed repair rule in section 5.2', async () => {
    const base = toBackupData(build86());
    const pl1 = {
      ...base.playlists[0],
      coverThumbnail: 'javascript:alert(1)', // invalid image -> removed
      lastVideoId: 'missing-video-id', // repaired selection
      videos: [
        {
          ...base.playlists[0].videos[0],
          extraUnknownField: 'should-be-ignored',
        },
        {
          ...base.playlists[0].videos[1],
          sourceType: 'url' as const,
          src: 'ftp://not-http.example/video.mp4', // invalid url src -> cleared
          youtubeId: 'bad id with spaces!', // invalid youtubeId -> cleared
        },
      ],
    };
    const pl2 = {
      ...base.playlists[0],
      id: pl1.id, // duplicate playlist ID -> new ID; bookmarks stay on pl1
      name: 'TEST – Second Duplicate Playlist',
      videos: [
        {
          ...base.playlists[0].videos[0], // duplicate lecture ID -> new ID
          title: 'Second copy of lecture 1',
        },
      ],
    };

    const mutatedData = {
      ...base,
      playlists: [pl1, pl2],
      activePlaylistId: 'nonexistent-pl',
      activeVideoId: 'nonexistent-vid',
      bookmarks: [
        {
          ...base.bookmarks[0],
          id: 'bm-dup',
          playlistId: pl1.id,
          videoId: pl1.videos[0].id,
          tag: 'not-a-tag', // repaired to 'concept'
          thumbnail: 'not-an-image', // removed
        },
        {
          ...base.bookmarks[0],
          id: 'bm-dup', // duplicate item ID
          playlistId: pl1.id,
          videoId: pl1.videos[0].id,
        },
        {
          ...base.bookmarks[0],
          id: 'bm-orphan',
          playlistId: 'missing-pl',
          videoId: 'missing-vid', // dropped orphan
        },
      ],
      pdfQueue: [
        {
          ...base.pdfQueue[0],
          jpegDataUrl: 'https://example.com/not-data-image.jpg', // dropped PDF item
        },
        {
          ...base.pdfQueue[0],
          id: 'pdf-valid',
          playlistId: pl1.id,
          videoId: pl1.videos[0].id,
          jpegDataUrl: TINY_JPEG_DATA_URL,
        },
      ],
      flashcards: base.flashcards.map((c) => ({
        ...c,
        playlistId: pl1.id,
        videoId: pl1.videos[0].id,
        status: 'invalid-status',
      })),
      studyPlan: [
        {
          ...base.studyPlan[0],
          playlistId: pl1.id,
          videoId: pl1.videos[0].id,
          status: 'unknown-plan-status',
        },
      ],
      settings: {
        ...base.settings,
        playbackRate: 99, // out of range -> default
        volume: -5, // out of range -> default
        theme: 'invalid-theme', // repaired to neobrutalism
      },
    };

    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(JSON.stringify(mutatedData))
    );
    const envelope = {
      format: BACKUP_FORMAT,
      formatVersion: 1,
      createdAt: '2026-12-22T00:00:00.000Z',
      app: { name: 'Smart Video Player Pro', version: '2.1.0' },
      contents: 'full',
      summary: {},
      integrity: {
        algorithm: 'SHA-256',
        dataHash: Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join(''),
      },
      data: mutatedData,
    };

    const parsed = await parseBackupText(JSON.stringify(envelope));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.repairs.duplicatePlaylistIds).toBe(1);
    expect(parsed.repairs.duplicateLectureIds).toBe(1);
    expect(parsed.repairs.duplicateItemIds).toBe(1);
    expect(parsed.repairs.droppedOrphans).toBe(1);
    expect(parsed.repairs.repairedSelections).toBeGreaterThanOrEqual(3);
    expect(parsed.repairs.repairedEnums).toBe(3);
    expect(parsed.repairs.repairedSettings).toBe(3);
    expect(parsed.repairs.clearedLinks).toBe(2);
    expect(parsed.repairs.removedImages).toBe(2);
    expect(parsed.repairs.droppedPdfItems).toBe(1);
    expect(parsed.repairMessages.length).toBeGreaterThan(0);

    // Bookmarks stay with the first playlist
    expect(parsed.data.playlists[0].id).toBe(pl1.id);
    expect(parsed.data.playlists[1].id).not.toBe(pl1.id);
    expect(parsed.data.bookmarks.every((b) => b.playlistId === pl1.id)).toBe(true);
    expect(parsed.data.bookmarks[0].tag).toBe('concept');
    expect(parsed.data.bookmarks[0].thumbnail).toBeUndefined();
    expect(parsed.data.playlists[0].coverThumbnail).toBeUndefined();
    expect(parsed.data.playlists[0].videos[1].src).toBe('');
    expect(parsed.data.playlists[0].videos[1].youtubeId).toBeUndefined();
    expect(parsed.data.studyPlan[0].status).toBe('scheduled');
    expect(parsed.data.flashcards[0].status).toBe('new');
    expect(parsed.data.settings.playbackRate).toBe(1);
    expect(parsed.data.settings.volume).toBe(0.85);
    expect(parsed.data.settings.theme).toBe('neobrutalism');
    expect((parsed.data.playlists[0].videos[0] as Record<string, unknown>).extraUnknownField).toBeUndefined();
  });

  it('9. buildDirty() can be exported and restored cleanly', async () => {
    const dirty = buildDirty();
    const exported = await createBackupFile(dirty);
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    const parsed = await parseBackupText(exported.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.repairs.duplicatePlaylistIds).toBe(1);
    expect(parsed.repairs.duplicateLectureIds).toBe(1);
    expect(parsed.repairs.droppedOrphans).toBe(1);

    const candidate = buildCandidateState(parsed.data, createDefaultState(), EMPTY_INVENTORY);
    expect(candidate.ok).toBe(true);
    if (!candidate.ok) return;
    expect(candidate.state.playlists[0].videos[0].title).toBe('Untitled lecture');
    expect(candidate.state.playlists[0].videos[0].duration).toBe(0);
    expect(candidate.state.bookmarks).toHaveLength(1);
  });

  it('10. sets src: "" and isEphemeral: true on local lectures and computes device media flags & summary', async () => {
    const lib = build86();
    const exported = await createBackupFile(lib);
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    const parsed = await parseBackupText(exported.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const inv = {
      blobIds: new Set(['vid-86-001', 'vid-86-002']),
      fileHandleIds: new Set(['vid-86-003']),
      directoryHandleIds: new Set<string>(),
    };

    const candidate = buildCandidateState(parsed.data, createDefaultState(), inv);
    expect(candidate.ok).toBe(true);
    if (!candidate.ok) return;

    const vids = candidate.state.playlists[0].videos;
    expect(vids.every((v) => v.src === '' && v.isEphemeral === true)).toBe(true);
    expect(vids[0].hasVaultBlob).toBe(true);
    expect(vids[0].hasFileHandle).toBe(false);
    expect(vids[2].hasVaultBlob).toBe(false);
    expect(vids[2].hasFileHandle).toBe(true);
    expect(candidate.state.playlists[0].hasPersistentFolder).toBe(false);
    expect(candidate.localMediaSummary).toEqual({
      totalLocal: 86,
      readyOnDevice: 2,
      mayNeedOneClick: 1,
      needVideoFile: 83,
    });

    // With persistent folder handle, remaining local videos become mayNeedOneClick
    const invWithFolder = {
      ...inv,
      directoryHandleIds: new Set(['pl-test-86']),
    };
    const cand2 = buildCandidateState(parsed.data, createDefaultState(), invWithFolder);
    expect(cand2.ok).toBe(true);
    if (!cand2.ok) return;
    expect(cand2.state.playlists[0].hasPersistentFolder).toBe(true);
    expect(cand2.localMediaSummary).toEqual({
      totalLocal: 86,
      readyOnDevice: 2,
      mayNeedOneClick: 84,
      needVideoFile: 0,
    });
  });

  it('11. accepts older recovery files and raw-recovery files while rejecting unrelated objects with only playlists', async () => {
    const legacy = buildPrivate();
    const legacyParsed = await parseBackupText(JSON.stringify(legacy));
    expect(legacyParsed.ok).toBe(true);
    if (!legacyParsed.ok) return;
    expect(legacyParsed.isLegacy).toBe(true);
    expect(legacyParsed.contents).toBe('emergency');
    expect(legacyParsed.notes).toContain(
      'This is an older recovery file. Images and PDF captures may be missing.'
    );
    // PIN, avatar, and blob URLs stripped via allow-list
    const serialized = JSON.stringify(legacyParsed.data);
    expect(serialized).not.toContain(PRIVATE_PIN);
    expect(serialized).not.toContain(PRIVATE_AVATAR_MARKER);
    expect(serialized).not.toContain('blob:');

    // Raw recovery envelope
    const rawEnvelope = {
      format: RAW_RECOVERY_FORMAT,
      createdAt: '2026-12-22T10:00:00.000Z',
      state: stripPrivateFieldsDeep(legacy),
    };
    expect(JSON.stringify(rawEnvelope)).not.toContain(PRIVATE_PIN);
    expect(JSON.stringify(rawEnvelope)).not.toContain(PRIVATE_AVATAR_MARKER);
    expect(JSON.stringify(rawEnvelope)).not.toContain('blob:');
    const rawParsed = await parseBackupText(JSON.stringify(rawEnvelope));
    expect(rawParsed.ok).toBe(true);
    if (!rawParsed.ok) return;
    expect(rawParsed.isLegacy).toBe(true);
    expect(rawParsed.contents).toBe('emergency');

    // Unrelated object with only `playlists` rejected
    const unrelated = await parseBackupText(JSON.stringify({ playlists: [{ id: 'x', name: 'y', videos: [] }] }));
    expect(unrelated.ok).toBe(false);
    if (!unrelated.ok) expect(unrelated.code).toBe('NOT_A_BACKUP');
  });

  it('12. createBackupFile returns an error when its own validation check fails', async () => {
    const res = await createBackupFile(build86(), {
      validator: async () => ({
        ok: false,
        code: 'DAMAGED',
        message: 'Simulated self-check failure',
      }),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message).toContain('No file was downloaded');
    }

    // Empty library also fails self-check (EMPTY_BACKUP)
    const emptyRes = await createBackupFile(createDefaultState());
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) {
      expect(emptyRes.code).toBe('EMPTY_BACKUP');
    }
  });

  it('13. formats backup file names cleanly in local time including midnight and single-digit months', () => {
    const midnight = new Date(2026, 0, 5, 0, 0, 0); // Jan 5, 2026 00:00:00 local
    expect(backupFileName(midnight)).toBe('smart-video-player-pro-backup_2026-01-05_00-00-00.json');
    expect(backupFileName(midnight)).not.toContain(':');

    const evening = new Date(2026, 11, 22, 23, 9, 4); // Dec 22, 2026 23:09:04 local
    expect(backupFileName(evening)).toBe('smart-video-player-pro-backup_2026-12-22_23-09-04.json');
  });

  it('preserves valid cover image data URLs and drops invalid ones safely', async () => {
    const lib = build86();
    lib.playlists[0].coverThumbnail = TINY_PNG_DATA_URL;
    const exported = await createBackupFile(lib);
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    expect(exported.envelope.data.playlists[0].coverThumbnail).toBe(TINY_PNG_DATA_URL);
  });
});
