import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { WebVideo } from '../components/import/LinkImport';
import type { ReconnectResult } from '../components/ReconnectDialog';
import { addDirectoryHandle, chooseFolder, FolderRead, getDirectoryHandles, readFolders, supportsFileSystemAccess } from '../lib/fsHandles';
import {
  acquireVideoObjectUrl,
  clearCachedVideoBlobsOnly,
  getSessionVideoFile,
  registerSessionVideoFile,
  rehydrateLocalVideoWithPermission,
  releaseUnusedVideoObjectUrls,
  revokeVideoObjectUrl,
  saveFileHandlesBatch,
  unregisterSessionVideoFiles,
} from '../lib/mediaVault';
import { FoundFile, planFolderRelink, planPickedRelink, RelinkPair } from '../lib/relink';
import { parseAndMatchSubtitleEntries, pickSubtitleFolderEntries, SubtitleFileEntry } from '../lib/subtitleMatcher';
import { isApp } from '../phone/bridge';
import { PlayerAppState, Playlist, SubtitleTrack, VideoItem } from '../types/player';
import {
  comparePaths,
  formatBytes,
  generateId,
  isSubtitleFile,
  isVideoFile,
  probeFileDurationsPooled,
  probeVideoDurationsPooled,
  sortLocalFilesSmart,
  stripExtension,
} from '../utils/format';
import { changeAllVideos, openLecture, patchPlaylist, patchVideo, setOpenFile } from './lectures';
import { captionKey, keepHandles } from './savedFiles';
import { Tone } from './toasts';
import type { UpdateLibrary } from './useLibrary';

interface LocalFilesOptions {
  latest: RefObject<PlayerAppState>;
  update: UpdateLibrary;
  isHydrated: boolean;
  isLocked: () => boolean;
  openVideo: VideoItem | null;
  notify: (text: string, tone?: Tone) => void;
  /** Shows the player, for example after an import. */
  showPlayer: () => void;
  openImport: (target: string) => void;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function newLecture(patch: Partial<VideoItem> & Pick<VideoItem, 'title' | 'folder' | 'sourceType'>): VideoItem {
  return {
    id: generateId('vid'),
    src: '',
    duration: 0,
    lastPosition: 0,
    completed: false,
    watchTime: 0,
    subtitleTracks: [],
    chapters: [],
    addedAt: new Date().toISOString(),
    ...patch,
  };
}

function newPlaylist(patch: Partial<Playlist> & Pick<Playlist, 'name' | 'videos'>): Playlist {
  const now = new Date().toISOString();
  return {
    id: generateId('pl'),
    description: '',
    accentColor: '#4452ff',
    createdAt: now,
    lastWatchedAt: now,
    lastVideoId: patch.videos[0]?.id,
    ...patch,
  };
}

const withCaptions = (captions: SubtitleTrack[] | undefined, activeId?: string) =>
  captions?.length ? { subtitleTracks: captions, activeSubtitleId: activeId ?? captions[0].id } : {};

/** Videos and captions on the student's own disk: opening, connecting again and adding. */
export function useLocalFiles({ latest, update, isHydrated, isLocked, openVideo, notify, showPlayer, openImport }: LocalFilesOptions) {
  const [reconnecting, setReconnecting] = useState(false);
  const reconnectingRef = useRef(false);
  const [reconnectResult, setReconnectResult] = useState<ReconnectResult | null>(null);

  /* ---------- Opening the file of the current lecture ---------- */

  const isLocal = openVideo?.sourceType === 'local';
  const openId = isLocal ? openVideo.id : null;
  const waiting = isLocal && !openVideo.isEphemeral && !openVideo.src;
  useEffect(() => {
    if (!isHydrated) return;
    releaseUnusedVideoObjectUrls(openId ? [openId] : []);
    // Addresses of other lectures were just given back to the browser
    update((state) => changeAllVideos(state, (v) => (v.sourceType === 'local' && v.src && v.id !== openId ? { ...v, src: '' } : v)));
    if (!openId || !waiting) return;
    let cancelled = false;
    void acquireVideoObjectUrl(openId).then((file) => {
      if (cancelled) return;
      update((state) => setOpenFile(state, openId, file ? { url: file.url, size: file.fileSize } : null));
    });
    return () => {
      cancelled = true;
    };
  }, [isHydrated, openId, waiting, update]);

  /** The drive was unplugged, the file was moved, or the permission is gone. Nothing of the lecture is lost. */
  const handleLost = useCallback(
    async (videoId: string) => {
      revokeVideoObjectUrl(videoId);
      unregisterSessionVideoFiles([videoId]);
      const file = await acquireVideoObjectUrl(videoId);
      update((state) =>
        file && state.activeVideoId === videoId
          ? setOpenFile(state, videoId, { url: file.url, size: file.fileSize })
          : patchVideo(state, videoId, { src: '', isEphemeral: !file })
      );
      if (!file) notify('The folder or drive is not connected any more. Your progress is safe: connect it and go on.', 'info');
    },
    [notify, update]
  );

  const unlockFile = useCallback(
    async (videoId: string) => {
      const url = await rehydrateLocalVideoWithPermission(videoId);
      if (!url) {
        notify('This file could not be opened. Check that the drive is connected, or choose the folder.', 'info');
        return;
      }
      releaseUnusedVideoObjectUrls([videoId]);
      update((state) => setOpenFile(state, videoId, { url, hasHandle: true }));
    },
    [notify, update]
  );

  /* ---------- Lengths ---------- */

  const measure = useCallback(
    (videos: VideoItem[]) => {
      const files: { id: string; file: File }[] = [];
      const links: { id: string; src: string }[] = [];
      const withHandle: string[] = [];
      for (const v of videos) {
        if (v.sourceType !== 'local' || v.duration > 0) continue;
        const file = getSessionVideoFile(v.id);
        if (file) {
          files.push({ id: v.id, file });
          if (v.hasFileHandle) withHandle.push(v.id);
        } else if (v.src) links.push({ id: v.id, src: v.src });
      }
      const found = (videoId: string, duration: number) => {
        if (duration > 0) update((state) => patchVideo(state, videoId, (v) => (v.duration > 0 ? v : { ...v, duration })));
      };
      if (files.length > 0)
        void probeFileDurationsPooled(files, found, 3)
          .catch(() => {})
          .finally(() => withHandle.length > 0 && unregisterSessionVideoFiles(withHandle));
      if (links.length > 0) void probeVideoDurationsPooled(links, found, 3).catch(() => {});
    },
    [update]
  );

  /* ---------- Connecting lectures again ---------- */

  const connect = useCallback(
    (playlistId: string, pairs: RelinkPair[], read?: FolderRead): number => {
      const videos = latest.current.playlists.find((p) => p.id === playlistId)?.videos ?? [];
      const missing = new Set(videos.filter((v) => v.sourceType === 'local' && v.isEphemeral).map((v) => v.id));
      const useful = new Map(pairs.filter((pair) => missing.has(pair.videoId)).map((pair) => [pair.videoId, pair.found]));
      if (useful.size === 0) return 0;
      void keepHandles([...useful].map(([videoId, found]) => ({ videoId, found })));
      update((state) =>
        changeAllVideos(state, (v) => {
          const file = useful.get(v.id);
          if (!file || !v.isEphemeral) return v;
          const captions = v.subtitleTracks.length === 0 ? read?.subtitles.get(captionKey(file.folder, file.file.name)) : undefined;
          return {
            ...v,
            src: '',
            fileSize: file.file.size,
            isEphemeral: false,
            hasFileHandle: Boolean(file.handle) || Boolean(v.hasFileHandle),
            ...withCaptions(captions, v.activeSubtitleId),
          };
        })
      );
      measure(videos.filter((v) => useful.has(v.id)));
      return useful.size;
    },
    [latest, update, measure]
  );

  const rememberFolder = useCallback(
    (playlistId: string, handle: FileSystemDirectoryHandle) => {
      void addDirectoryHandle(playlistId, handle);
      update((state) => patchPlaylist(state, playlistId, { hasPersistentFolder: true }));
    },
    [update]
  );

  const reconnect = useCallback(
    async (playlistId: string, mode: 'saved' | 'choose') => {
      if (reconnectingRef.current) return;
      reconnectingRef.current = true;
      try {
        const chosen = mode === 'choose' ? await chooseFolder() : null;
        if (mode === 'choose' && !chosen) return;
        setReconnecting(true);
        const handles = chosen ? [chosen] : await getDirectoryHandles(playlistId);
        const read = await readFolders(handles, true);
        // Read the newest library now, not the one from before the scan
        const playlist = latest.current.playlists.find((p) => p.id === playlistId);
        if (!playlist || isLocked()) return;
        const plan = planFolderRelink(playlist.videos, read.files);
        const connected = connect(playlistId, plan.links, read);
        if (chosen && connected > 0) rememberFolder(playlistId, chosen);
        // A chosen folder without any known lecture is probably the wrong folder: do not offer its videos
        const newFiles = mode === 'saved' || plan.recognized > 0 ? plan.newFiles : [];
        if (connected > 0 && plan.notFound.length === 0 && newFiles.length === 0) {
          setReconnectResult(null);
          notify(`Reconnected ${count(connected, 'lecture')}. Your order and progress did not change.`, 'success');
          return;
        }
        setReconnectResult({
          playlistId,
          connected,
          notFound: plan.notFound,
          unclear: plan.unclear,
          newFiles,
          locked: read.locked,
          gone: read.gone,
          noFolder: handles.length === 0,
          chosen,
          read,
        });
      } finally {
        reconnectingRef.current = false;
        setReconnecting(false);
      }
    },
    [latest, isLocked, connect, notify, rememberFolder]
  );

  // Must be stable: the dialog moves the focus again when this function changes
  const closeReconnect = useCallback(() => setReconnectResult(null), []);

  const addNewFiles = useCallback(
    (playlistId: string, files: FoundFile[], read: FolderRead) => {
      const added = files.map((found) => {
        const captions = read.subtitles.get(captionKey(found.folder, found.file.name));
        const video = newLecture({
          title: stripExtension(found.file.name),
          folder: found.folder ?? 'Local Imports',
          sourceType: 'local',
          fileSize: found.file.size,
          isEphemeral: false,
          hasFileHandle: Boolean(found.handle),
          ...withCaptions(captions),
        });
        return { videoId: video.id, video, found };
      });
      void keepHandles(added);
      update((state) => patchPlaylist(state, playlistId, (pl) => ({ ...pl, videos: [...pl.videos, ...added.map((a) => a.video)] })));
      measure(added.map((a) => a.video));
      notify(`Added ${count(added.length, 'new lecture')} at the end.`, 'success');
    },
    [notify, measure, update]
  );

  const acceptNewFiles = useCallback(() => {
    if (!reconnectResult) return;
    const { playlistId, newFiles, read, chosen } = reconnectResult;
    addNewFiles(playlistId, newFiles, read);
    if (chosen) rememberFolder(playlistId, chosen);
    setReconnectResult({ ...reconnectResult, newFiles: [] });
  }, [reconnectResult, addNewFiles, rememberFolder]);

  /* ---------- Captions ---------- */

  const importCaptions = useCallback(
    async (files: SubtitleFileEntry[] | FileList | File[], playlistId?: string) => {
      const { playlists, activePlaylistId } = latest.current;
      const target = playlists.find((p) => p.id === playlistId) ?? playlists.find((p) => p.id === activePlaylistId) ?? playlists[0];
      if (!target || target.videos.length === 0) {
        notify('Add lectures first, then their captions.', 'info');
        return;
      }
      const entries: SubtitleFileEntry[] = [];
      for (const item of Array.from(files as ArrayLike<SubtitleFileEntry | File>)) {
        if ('file' in item) entries.push(item);
        else if (isSubtitleFile(item)) entries.push({ file: item });
      }
      if (entries.length === 0) {
        notify('No .srt or .vtt caption files were found.', 'info');
        return;
      }
      const result = await parseAndMatchSubtitleEntries(target.videos, entries);
      if (result.matchedTracksCount === 0) {
        notify(`These caption files do not match the lectures in "${target.name}". Check their numbers or names.`, 'info');
        return;
      }
      const matched = new Map(result.updatedVideos.map((v) => [v.id, v]));
      update((state) =>
        patchPlaylist(state, target.id, (pl) => ({
          ...pl,
          videos: pl.videos.map((v) => {
            const hit = matched.get(v.id);
            return hit ? { ...v, subtitleTracks: hit.subtitleTracks, activeSubtitleId: hit.activeSubtitleId } : v;
          }),
        }))
      );
      const missed = result.unmatchedFileNames.length;
      notify(
        `Captions added to ${result.matchedVideosCount} of ${count(target.videos.length, 'lecture')}${missed > 0 ? `. ${count(missed, 'file')} did not match` : ''}.`,
        'success'
      );
    },
    [latest, notify, update]
  );

  const importCaptionFolder = useCallback(
    async (playlistId?: string) => {
      if (!supportsFileSystemAccess()) {
        openImport(playlistId ?? (latest.current.activePlaylistId || 'new'));
        return;
      }
      const picked = await pickSubtitleFolderEntries();
      if (!picked) return;
      if (picked.entries.length === 0) notify(`No .srt or .vtt files were found in "${picked.folderName}".`, 'info');
      else await importCaptions(picked.entries, playlistId);
    },
    [latest, importCaptions, notify, openImport]
  );

  /* ---------- Adding lectures ---------- */

  /** Adds lectures to a playlist, or to a new one, and opens the first of them. */
  const addLectures = useCallback(
    (videos: VideoItem[], target: string, makeNew: () => Playlist, change: (pl: Playlist) => Partial<Playlist> = () => ({})) => {
      const exists = target !== 'new' && latest.current.playlists.some((p) => p.id === target);
      const created = exists ? null : makeNew();
      const playlistId = created?.id ?? target;
      update((state) => {
        const next = created
          ? { ...state, playlists: [created, ...state.playlists] }
          : patchPlaylist(state, target, (pl) => ({ ...pl, videos: [...pl.videos, ...videos], ...change(pl) }));
        const playlist = next.playlists.find((p) => p.id === playlistId);
        const first = videos[0]?.id ?? playlist?.lastVideoId ?? playlist?.videos[0]?.id;
        return first ? openLecture(next, playlistId, first) : next;
      });
      return playlistId;
    },
    [latest, update]
  );

  const importFolder = useCallback(
    (folderName: string, videos: VideoItem[], target: string, name: string | undefined, onReady: (playlistId: string) => void) => {
      onReady(
        addLectures(
          videos,
          target,
          () => newPlaylist({ name: name || folderName, videos, accentColor: '#1e4ee8', hasPersistentFolder: true }),
          () => ({ hasPersistentFolder: true })
        )
      );
      measure(videos);
      showPlayer();
    },
    [addLectures, measure, showPlayer]
  );

  const importFiles = useCallback(
    async (picked: FileList | File[], target: string, name?: string, handles?: Map<File, FileSystemFileHandle>) => {
      const files = Array.from(picked);
      const captionFiles = files.filter(isSubtitleFile);
      const chosen = files.filter(isVideoFile);
      const videoFiles = chosen.some((file) => file.webkitRelativePath)
        ? chosen.sort((a, b) => comparePaths(a.webkitRelativePath || a.name, b.webkitRelativePath || b.name))
        : sortLocalFilesSmart(chosen);
      if (videoFiles.length === 0) {
        if (captionFiles.length > 0) await importCaptions(captionFiles, target === 'new' ? undefined : target);
        return;
      }
      const existing = target === 'new' ? undefined : latest.current.playlists.find((p) => p.id === target);
      const pathOf = (file: File) => (file.webkitRelativePath || '').split('/').filter(Boolean);
      const folderOf = (file: File) => {
        const path = pathOf(file);
        return path.length > 2 ? path.slice(1, -1).join(' / ') : path.length === 2 ? path[0] : null;
      };

      // Connect missing lectures first. Only files that belong to no missing lecture are new.
      const plan = planPickedRelink(
        existing?.videos ?? [],
        videoFiles.map((file) => ({ file, folder: folderOf(file) })),
        latest.current.activeVideoId
      );
      const unclear =
        plan.unclear.length > 0
          ? `${count(plan.unclear.length, 'file was', 'files were')} not added: more than one lecture has this name. Use Choose folder.`
          : null;
      if (plan.links.length === 0 && plan.newFiles.length === 0) {
        if (unclear) notify(unclear, 'info');
        return;
      }
      let added = plan.newFiles.map(({ file, folder }) => ({
        file,
        video: newLecture({
          title: stripExtension(file.name),
          folder: folder ?? 'Local Imports',
          sourceType: 'local',
          fileSize: file.size,
          isEphemeral: false,
          hasFileHandle: Boolean(handles?.get(file)),
        }),
      }));

      const captions = new Map<string, VideoItem>();
      if (captionFiles.length > 0) {
        const pool = [...(existing?.videos ?? []), ...added.map((a) => a.video)];
        const result = await parseAndMatchSubtitleEntries(
          pool,
          captionFiles.map((file) => ({ file }))
        );
        result.updatedVideos.forEach((v, i) => v.subtitleTracks !== pool[i]?.subtitleTracks && captions.set(v.id, v));
        added = added.map((a) => ({ ...a, video: captions.get(a.video.id) ?? a.video }));
      }

      const linked = new Map(plan.links.map((link) => [link.videoId, link.found.file]));
      const saved: { videoId: string; handle: FileSystemFileHandle }[] = [];
      for (const [videoId, file] of [...linked, ...added.map((a) => [a.video.id, a.file] as const)]) {
        const handle = handles?.get(file);
        if (handle) saved.push({ videoId, handle });
        else registerSessionVideoFile(videoId, file);
      }
      if (saved.length > 0) void saveFileHandlesBatch(saved);

      const videos = added.map((a) => a.video);
      if (existing) {
        update((state) =>
          changeAllVideos(state, (v, pl) => {
            if (pl.id !== existing.id) return v;
            const file = linked.get(v.id);
            const hit = captions.get(v.id);
            if (!file && !hit) return v;
            return {
              ...v,
              ...(file
                ? { src: '', fileSize: file.size, isEphemeral: false, hasFileHandle: Boolean(handles?.get(file)) || Boolean(v.hasFileHandle) }
                : {}),
              ...(hit ? { subtitleTracks: hit.subtitleTracks, activeSubtitleId: hit.activeSubtitleId } : {}),
            };
          })
        );
      }
      addLectures(videos, target, () => newPlaylist({ name: name || pathOf(videoFiles[0])[0] || `My lectures (${videos.length})`, videos }));
      measure([...(existing?.videos ?? []).filter((v) => linked.has(v.id)), ...videos]);
      notify(
        videos.length === 0
          ? `Reconnected ${count(linked.size, 'lecture')}.`
          : `Added ${count(videos.length, 'lecture')}. The videos stay ${isApp ? 'where they are' : 'on your disk'}.`,
        'success'
      );
      if (unclear) notify(unclear, 'info');
      showPlayer();
    },
    [latest, update, notify, measure, addLectures, importCaptions, showPlayer]
  );

  const importLinks = useCallback(
    (items: WebVideo[], target: string, name?: string, youtubeList?: string) => {
      if (items.length === 0) return;
      const videos = items.map((item) =>
        newLecture({
          title: item.title,
          folder: 'Videos',
          sourceType: item.youtubeId ? 'youtube' : 'url',
          src: item.url,
          youtubeId: item.youtubeId,
        })
      );
      const cover = items.find((item) => item.thumbnailUrl)?.thumbnailUrl;
      const fromYouTube = items.some((item) => item.youtubeId);
      addLectures(
        videos,
        target,
        () =>
          newPlaylist({
            name: name || (videos.length === 1 ? videos[0].title : `Web playlist (${videos.length} videos)`),
            accentColor: fromYouTube ? '#e11d48' : '#8b68cc',
            coverThumbnail: cover,
            videos,
            ...(youtubeList ? { youtubeList } : {}),
          }),
        (pl) => ({ coverThumbnail: pl.coverThumbnail || cover, ...(youtubeList ? { youtubeList } : {}) })
      );
      notify(videos.length === 1 ? `Added "${videos[0].title}"` : `Added ${videos.length} videos`, 'success');
      showPlayer();
    },
    [addLectures, notify, showPlayer]
  );

  /* ---------- Old copies ---------- */

  /** Older versions could keep whole videos inside the browser. This removes only those copies. */
  const clearCopies = useCallback(async () => {
    const { clearedCount, freedBytes } = await clearCachedVideoBlobsOnly();
    update((state) =>
      changeAllVideos(state, (v, pl) => {
        if (v.sourceType !== 'local' || !v.hasVaultBlob) return v;
        const stillThere = Boolean(v.hasFileHandle || pl.hasPersistentFolder || getSessionVideoFile(v.id));
        if (!stillThere) revokeVideoObjectUrl(v.id);
        return { ...v, hasVaultBlob: false, ...(stillThere ? {} : { src: '', isEphemeral: true }) };
      })
    );
    notify(
      clearedCount > 0
        ? `Freed ${formatBytes(freedBytes) || '0 B'}: ${count(clearedCount, 'old video copy', 'old video copies')} removed. Your progress is unchanged.`
        : 'There are no video copies in the browser. Your videos play from your disk.',
      'success'
    );
  }, [notify, update]);

  return {
    reconnecting,
    reconnect,
    reconnectResult,
    closeReconnect,
    acceptNewFiles,
    unlockFile,
    handleLost,
    importCaptions,
    importCaptionFolder,
    importFolder,
    importFiles,
    importLinks,
    clearCopies,
  };
}
