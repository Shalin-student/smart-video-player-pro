import React, { useMemo, useRef, useState } from 'react';
import { Captions, FolderOpen, Link2, ShieldCheck, Upload } from 'lucide-react';
import { addDirectoryHandle, pickPersistentLocalFolder, supportsFileSystemAccess } from '../lib/fsHandles';
import { pickPersistentLocalFiles, supportsFilePicker } from '../lib/mediaVault';
import { pickSubtitleFolderEntries, SubtitleFileEntry } from '../lib/subtitleMatcher';
import '../styles/windows.css';
import { Playlist, VideoItem } from '../types/player';
import { isSubtitleFile, normalizeExternalMediaUrl } from '../utils/format';
import { Select } from './Select';
import { Window } from './Window';

interface ImportModalProps {
  playlists: Playlist[];
  /** A playlist ID, or 'new' */
  initialTarget: string;
  onClose: () => void;
  onImportLocalFiles: (files: FileList | File[], target: string, name?: string, handles?: Map<File, FileSystemFileHandle>) => void;
  onImportPersistentFolder: (
    folderName: string,
    videos: VideoItem[],
    target: string,
    name: string | undefined,
    onReady: (playlistId: string) => void
  ) => void;
  onImportUrls: (items: { url: string; title: string; youtubeId?: string; thumbnailUrl?: string }[], target: string, name?: string) => void;
  onBulkImportSubtitles: (entries: SubtitleFileEntry[] | File[], target: string) => Promise<void>;
}

type Tab = 'videos' | 'captions' | 'links';
const TABS: [Tab, string, React.ReactNode][] = [
  ['videos', 'Videos', <FolderOpen key="v" size={16} />],
  ['links', 'YouTube / link', <Link2 key="l" size={16} />],
  ['captions', 'Captions', <Captions key="c" size={16} />],
];

/** All files of dropped folders and files. */
async function readDropped(data: DataTransfer): Promise<{ files: File[]; folder?: string }> {
  const entries = Array.from(data.items)
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => Boolean(entry));
  if (entries.length === 0) return { files: Array.from(data.files) };
  const files: File[] = [];
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File | null>((done) => (entry as FileSystemFileEntry).file(done, () => done(null)));
      if (file) files.push(file);
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // A folder is read in parts of at most 100 files
    for (;;) {
      const part = await new Promise<FileSystemEntry[]>((done) => reader.readEntries(done, () => done([])));
      if (part.length === 0) return;
      for (const child of part) await walk(child);
    }
  };
  for (const entry of entries) await walk(entry);
  return { files, folder: entries.find((entry) => entry.isDirectory)?.name };
}

export const ImportModal: React.FC<ImportModalProps> = (p) => {
  const { playlists, onClose } = p;
  const [tab, setTab] = useState<Tab>('videos');
  const [target, setTarget] = useState(() => (playlists.some((pl) => pl.id === p.initialTarget) ? p.initialTarget : 'new'));
  const [name, setName] = useState('');
  const [links, setLinks] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dropping, setDropping] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const folderInput = useRef<HTMLInputElement | null>(null);

  const captions = tab === 'captions';
  const captionTarget = target === 'new' ? playlists[0]?.id : target;
  const newName = name.trim() || undefined;
  const found = useMemo(
    () =>
      links
        .split(/\s*\n\s*/)
        .filter(Boolean)
        .map((line) => normalizeExternalMediaUrl(line, 'video'))
        .filter((link) => link !== null),
    [links]
  );

  /** Runs one step at a time. It returns a problem to show, or nothing when the window can close. */
  const run = async (step: () => Promise<string | null | void>) => {
    setError(null);
    setBusy(true);
    try {
      const problem = await step();
      if (problem === undefined) onClose();
      else setError(problem);
    } catch {
      setError('This could not be read. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const useFiles = async (files: File[], folder?: string): Promise<string | void> => {
    if (captions) {
      const own = files.filter(isSubtitleFile);
      if (own.length === 0) return 'No .srt or .vtt files were found there.';
      if (!captionTarget) return 'Add your videos first, then their captions.';
      await p.onBulkImportSubtitles(own, captionTarget);
      return;
    }
    if (files.length === 0) return 'No videos were found there.';
    p.onImportLocalFiles(files, target, newName ?? folder);
  };

  const pickFolder = () => {
    if (!supportsFileSystemAccess()) {
      folderInput.current?.click();
      return;
    }
    void run(async () => {
      if (captions) {
        const picked = await pickSubtitleFolderEntries();
        if (!picked) return null;
        if (picked.entries.length === 0) return 'No .srt or .vtt files were found in that folder.';
        if (!captionTarget) return 'Add your videos first, then their captions.';
        await p.onBulkImportSubtitles(picked.entries, captionTarget);
        return;
      }
      const picked = await pickPersistentLocalFolder();
      if (!picked) return null;
      if (picked.videos.length === 0) return 'No videos (.mp4, .webm, .mkv, .mov) were found in that folder.';
      p.onImportPersistentFolder(picked.folderName, picked.videos, target, newName, (id) => void addDirectoryHandle(id, picked.handle));
    });
  };

  const pickFiles = () => {
    if (captions || !supportsFilePicker()) {
      fileInput.current?.click();
      return;
    }
    void run(async () => {
      const picked = await pickPersistentLocalFiles();
      if (!picked) return null;
      if (picked.length === 0) return 'No videos were chosen.';
      p.onImportLocalFiles(
        picked.map((item) => item.file),
        target,
        newName,
        new Map(picked.map((item) => [item.file, item.handle]))
      );
    });
  };

  const addLinks = () => {
    if (found.length === 0) {
      setError('Paste a YouTube link, or a direct link to a video (.mp4, .webm, Google Drive, Dropbox).');
      return;
    }
    const own = title.trim();
    p.onImportUrls(
      found.map((link, i) => ({
        url: link.url,
        youtubeId: link.youtubeId,
        thumbnailUrl: link.thumbnailUrl,
        title: own ? (found.length > 1 ? `${own} ${i + 1}` : own) : link.suggestedTitle,
      })),
      target,
      newName
    );
    onClose();
  };

  const onInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length > 0) void run(() => useFiles(files));
  };

  return (
    <Window title="Add lectures" busy={busy} onClose={onClose}>
      <div className="import">
        <div className="segment is-full" role="tablist">
          {TABS.map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`import-tab-${id}`}
              onClick={() => {
                setTab(id);
                setError(null);
              }}
            >
              {icon} {label}
            </button>
          ))}
        </div>

        <div className="field-label">
          {captions ? 'For this playlist' : 'Add to'}
          <Select
            label="Playlist"
            value={captions ? (captionTarget ?? 'new') : target}
            onChange={setTarget}
            options={[
              ...(captions && playlists.length > 0 ? [] : [{ value: 'new', label: 'A new playlist' }]),
              ...playlists.map((pl) => ({ value: pl.id, label: pl.name, badge: `${pl.videos.length}` })),
            ]}
          />
          {target === 'new' && !captions && (
            <input
              className="field"
              placeholder="Name, for example SSC CGL Maths (optional)"
              aria-label="Name of the new playlist"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </div>

        {tab === 'links' ? (
          <form
            className="import"
            onSubmit={(event) => {
              event.preventDefault();
              addLinks();
            }}
          >
            <label className="field-label">
              Links, one in each line
              <textarea
                className="field"
                rows={3}
                data-autofocus
                placeholder="https://www.youtube.com/watch?v=…"
                value={links}
                onChange={(event) => {
                  setLinks(event.target.value);
                  setError(null);
                }}
              />
            </label>
            <label className="field-label">
              Title (optional)
              <input className="field" value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <button type="submit" className="btn is-yellow" disabled={found.length === 0}>
              {found.length > 1 ? `Add ${found.length} videos` : 'Add video'}
            </button>
          </form>
        ) : (
          <div
            className={`import-drop ${dropping ? 'is-target' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDropping(true);
            }}
            onDragLeave={() => setDropping(false)}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setDropping(false);
              const dropped = readDropped(event.dataTransfer);
              void run(async () => {
                const { files, folder } = await dropped;
                return useFiles(files, folder);
              });
            }}
          >
            {captions ? <Captions size={34} /> : <Upload size={34} />}
            <p>
              {captions
                ? 'Every .srt / .vtt file finds its lecture by number or name (01.srt, 01.hi.vtt, 01.gu.srt).'
                : 'Drop a folder or videos here, or choose them:'}
            </p>
            <div className="import-buttons">
              <button type="button" className="btn is-yellow" disabled={busy} onClick={pickFolder}>
                <FolderOpen size={17} /> {busy ? 'One moment…' : 'Pick folder'}
              </button>
              <button type="button" className="btn" disabled={busy} onClick={pickFiles}>
                <Upload size={17} /> Pick files
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="problem" role="alert">
            {error}
          </p>
        )}
        {tab !== 'links' && (
          <p className="import-safe">
            <ShieldCheck size={17} /> Your videos stay on your device. They are not uploaded and not copied.
          </p>
        )}
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={captions ? '.srt,.vtt,text/vtt,application/x-subrip' : 'video/*,.mp4,.webm,.mkv,.mov,.ogv,.srt,.vtt'}
          onChange={onInput}
        />
        <input ref={folderInput} type="file" multiple hidden webkitdirectory="" onChange={onInput} />
      </div>
    </Window>
  );
};
