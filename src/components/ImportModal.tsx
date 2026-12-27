import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Captions, CheckCircle2, FolderOpen, Globe, Link2, ShieldCheck, Upload, X, Youtube } from 'lucide-react';
import { Playlist, VideoItem } from '../types/player';
import { isSubtitleFile, normalizeExternalMediaUrl } from '../utils/format';
import { addDirectoryHandle, pickPersistentLocalFolder, supportsFileSystemAccess } from '../lib/fsHandles';
import { pickPersistentLocalFiles, supportsFilePicker } from '../lib/mediaVault';
import { pickSubtitleFolderEntries, SubtitleFileEntry } from '../lib/subtitleMatcher';
import { ProSelect } from './ProSelect';

interface ImportModalProps {
  playlists: Playlist[];
  /** A playlist ID, or 'new' */
  initialTarget: string;
  onClose: () => void;
  onImportLocalFiles: (
    files: FileList | File[],
    targetPlaylistId: string | 'new',
    newPlaylistName?: string,
    fileHandles?: Map<File, FileSystemFileHandle>
  ) => void;
  onImportPersistentFolder: (
    folderName: string,
    videos: VideoItem[],
    targetPlaylistId: string | 'new',
    newPlaylistName: string | undefined,
    onPlaylistReady: (playlistId: string) => void
  ) => void;
  onImportUrls: (
    items: { url: string; title: string; youtubeId?: string; thumbnailUrl?: string }[],
    targetPlaylistId: string | 'new',
    newPlaylistName?: string
  ) => void;
  onBulkImportSubtitles?: (
    entries: SubtitleFileEntry[] | FileList | File[],
    targetPlaylistId: string
  ) => Promise<void> | void;
}

interface WebkitEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (cb: (f: File) => void, err?: () => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: WebkitEntry[]) => void, err?: () => void) => void;
  };
}

// Recursively extracts all files from dropped folders and/or individual files
async function extractDroppedFilesAndFolderName(
  dataTransfer: DataTransfer
): Promise<{ files: File[]; folderName?: string }> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries: WebkitEntry[] = [];
  for (const item of items) {
    const getEntry = (item as DataTransferItem & { webkitGetAsEntry?: () => WebkitEntry | null }).webkitGetAsEntry;
    if (typeof getEntry === 'function') {
      const entry = getEntry.call(item);
      if (entry) entries.push(entry);
    }
  }

  if (entries.length === 0) {
    return { files: Array.from(dataTransfer.files ?? []) };
  }

  const collected: File[] = [];
  let firstFolderName: string | undefined;

  const walkEntry = async (entry: WebkitEntry): Promise<void> => {
    if (entry.isFile && entry.file) {
      await new Promise<void>((resolve) => {
        entry.file!(
          (file) => {
            collected.push(file);
            resolve();
          },
          () => resolve()
        );
      });
    } else if (entry.isDirectory && entry.createReader) {
      if (!firstFolderName) firstFolderName = entry.name;
      const reader = entry.createReader();
      const readBatch = (): Promise<WebkitEntry[]> =>
        new Promise((resolve) => {
          reader.readEntries(
            (batch) => resolve(batch),
            () => resolve([])
          );
        });
      while (true) {
        const batch = await readBatch();
        if (batch.length === 0) break;
        for (const child of batch) {
          await walkEntry(child);
        }
      }
    }
  };

  for (const entry of entries) {
    await walkEntry(entry);
  }

  return { files: collected, folderName: firstFolderName };
}

export const ImportModal: React.FC<ImportModalProps> = ({
  playlists,
  initialTarget,
  onClose,
  onImportLocalFiles,
  onImportPersistentFolder,
  onImportUrls,
  onBulkImportSubtitles,
}) => {
  const [tab, setTab] = useState<'local' | 'subtitles' | 'url'>('local');
  const [targetPlaylistId, setTargetPlaylistId] = useState<string>(() =>
    playlists.some((p) => p.id === initialTarget) ? initialTarget : 'new'
  );
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const filesRef = useRef<HTMLInputElement | null>(null);
  const folderRef = useRef<HTMLInputElement | null>(null);
  const subFilesRef = useRef<HTMLInputElement | null>(null);
  const subFolderRef = useRef<HTMLInputElement | null>(null);
  const canPersistFs = supportsFileSystemAccess();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const parsedUrls = useMemo(() => {
    const lines = urlInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return lines
      .map((line) => normalizeExternalMediaUrl(line, 'video'))
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [urlInput]);

  // Unified "Pick Folder" button: uses persistent File System Access API when supported, else classic webkitdirectory
  const handlePickFolder = async () => {
    setError(null);
    if (!canPersistFs) {
      folderRef.current?.click();
      return;
    }
    setScanning(true);
    try {
      const result = await pickPersistentLocalFolder();
      if (!result) {
        setScanning(false);
        return;
      }
      if (result.videos.length === 0) {
        // Check if the user actually picked a pure subtitle folder (.srt / .vtt) from the Videos tab!
        setError('No supported video files (.mp4, .webm, .mkv, .mov) found in that folder. For .SRT/.VTT folders, use the Bulk .SRT / .VTT tab.');
        setScanning(false);
        return;
      }
      onImportPersistentFolder(
        result.folderName,
        result.videos,
        targetPlaylistId,
        newPlaylistName.trim() || undefined,
        (finalPlaylistId) => {
          addDirectoryHandle(finalPlaylistId, result.handle).catch(() => {});
        }
      );
      onClose();
    } catch {
      // Fallback gracefully to classic folder picker if FSA throws
      folderRef.current?.click();
    } finally {
      setScanning(false);
    }
  };

  const handleLocalChange = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onImportLocalFiles(files, targetPlaylistId, newPlaylistName.trim() || undefined);
    onClose();
  };

  // Uses File System Access API picker when available so we save BOTH IndexedDB blobs AND persistent FileHandles
  const handlePickFiles = async () => {
    setError(null);
    if (supportsFilePicker()) {
      setScanning(true);
      try {
        const picked = await pickPersistentLocalFiles();
        if (!picked) {
          setScanning(false);
          return;
        }
        if (picked.length === 0) {
          setError('No supported video files selected.');
          setScanning(false);
          return;
        }
        const handleMap = new Map<File, FileSystemFileHandle>();
        const files: File[] = [];
        picked.forEach((p) => {
          files.push(p.file);
          handleMap.set(p.file, p.handle);
        });
        onImportLocalFiles(files, targetPlaylistId, newPlaylistName.trim() || undefined, handleMap);
        onClose();
        return;
      } catch {
        // Fall through to standard file input
      } finally {
        setScanning(false);
      }
    }
    filesRef.current?.click();
  };

  const handleDropZoneDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    setError(null);
    setScanning(true);
    try {
      const { files, folderName } = await extractDroppedFilesAndFolderName(e.dataTransfer);
      if (files.length === 0) {
        setError('No video or subtitle files found in dropped item.');
        setScanning(false);
        return;
      }
      if (tab === 'subtitles') {
        const subOnly = files.filter(isSubtitleFile);
        const resolvedPlId =
          targetPlaylistId !== 'new' && playlists.some((p) => p.id === targetPlaylistId)
            ? targetPlaylistId
            : playlists[0]?.id;
        if (!resolvedPlId) {
          setError('Create or load a video playlist first before attaching bulk subtitles.');
          setScanning(false);
          return;
        }
        if (subOnly.length === 0) {
          setError('No .SRT or .VTT subtitle files found in dropped folder/files.');
          setScanning(false);
          return;
        }
        await onBulkImportSubtitles?.(subOnly, resolvedPlId);
        onClose();
        return;
      }
      onImportLocalFiles(files, targetPlaylistId, newPlaylistName.trim() || folderName || undefined);
      onClose();
    } catch {
      setError('Could not read dropped files/folder.');
    } finally {
      setScanning(false);
    }
  };

  const handlePickSubtitleFolder = async () => {
    setError(null);
    const resolvedPlId =
      targetPlaylistId !== 'new' && playlists.some((p) => p.id === targetPlaylistId)
        ? targetPlaylistId
        : playlists[0]?.id;
    if (!resolvedPlId) {
      setError('Add a video playlist first so subtitles have videos to attach to.');
      return;
    }
    if (!canPersistFs) {
      subFolderRef.current?.click();
      return;
    }
    setScanning(true);
    try {
      const picked = await pickSubtitleFolderEntries();
      if (!picked) {
        setScanning(false);
        return;
      }
      if (picked.entries.length === 0) {
        setError('No .SRT or .VTT subtitle files found in that folder.');
        setScanning(false);
        return;
      }
      await onBulkImportSubtitles?.(picked.entries, resolvedPlId);
      onClose();
    } catch {
      subFolderRef.current?.click();
    } finally {
      setScanning(false);
    }
  };

  const handleBulkSubFilesInput = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    const resolvedPlId =
      targetPlaylistId !== 'new' && playlists.some((p) => p.id === targetPlaylistId)
        ? targetPlaylistId
        : playlists[0]?.id;
    if (!resolvedPlId) {
      setError('Add a video playlist first so subtitles have videos to attach to.');
      return;
    }
    const subOnly = Array.from(files).filter(isSubtitleFile);
    if (subOnly.length === 0) {
      setError('Please choose .SRT or .VTT subtitle files.');
      return;
    }
    setScanning(true);
    try {
      await onBulkImportSubtitles?.(subOnly, resolvedPlId);
      onClose();
    } finally {
      setScanning(false);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (parsedUrls.length === 0) {
      setError('Paste a valid YouTube, Google Drive, Dropbox, or direct video URL (.mp4 / .webm).');
      return;
    }

    const items = parsedUrls.map((p, idx) => ({
      url: p.url,
      youtubeId: p.youtubeId,
      thumbnailUrl: p.thumbnailUrl,
      title:
        parsedUrls.length === 1 && titleInput.trim()
          ? titleInput.trim()
          : titleInput.trim()
          ? `${titleInput.trim()} #${idx + 1}`
          : p.suggestedTitle,
    }));

    const resolvedTarget =
      targetPlaylistId === 'new' || !playlists.some((p) => p.id === targetPlaylistId)
        ? 'new'
        : targetPlaylistId;

    onImportUrls(items, resolvedTarget, newPlaylistName.trim() || undefined);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 580, padding: 22 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--text-bright)' }}>
            Add Videos or Create Playlist
          </h2>
          <button className="icon-btn" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>

        {/* Target Playlist Selector — Upgraded ProSelect with Hover & Spring Animation */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
          <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>Target Playlist</label>
          <ProSelect
            value={targetPlaylistId}
            onChange={setTargetPlaylistId}
            ariaLabel="Target Playlist"
            options={[
              ...playlists.map((pl) => ({
                value: pl.id,
                label: pl.name,
                badge: `${pl.videos.length} ${pl.videos.length === 1 ? 'video' : 'videos'}`,
              })),
              ...(tab !== 'subtitles'
                ? [
                    {
                      value: 'new',
                      label: '+ Create New Playlist...',
                      accent: true,
                    },
                  ]
                : []),
            ]}
          />
          {targetPlaylistId === 'new' && tab !== 'subtitles' && (
            <input
              className="input-field"
              placeholder="Playlist name (e.g. SSC CGL Quant — 30 Lectures)"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
            />
          )}
        </div>

        {/* Clean 3-Tab Source Switcher: Local Videos | Bulk .SRT/.VTT | External Link */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 7, marginBottom: 16 }}>
          <button
            type="button"
            className={tab === 'local' ? 'btn-primary' : 'btn-secondary'}
            style={{ height: 36, fontSize: 12, padding: '0 10px' }}
            onClick={() => {
              setTab('local');
              setError(null);
            }}
          >
            <FolderOpen size={14} /> Videos / Folder
          </button>
          <button
            type="button"
            className={tab === 'subtitles' ? 'btn-primary' : 'btn-secondary'}
            style={{ height: 36, fontSize: 12, padding: '0 10px' }}
            data-testid="import-tab-subtitles"
            onClick={() => {
              setTab('subtitles');
              setError(null);
              if (targetPlaylistId === 'new' && playlists.length > 0) {
                setTargetPlaylistId(playlists[0].id);
              }
            }}
          >
            <Captions size={14} /> Bulk .SRT / .VTT
          </button>
          <button
            type="button"
            className={tab === 'url' ? 'btn-primary' : 'btn-secondary'}
            style={{ height: 36, fontSize: 12, padding: '0 10px' }}
            onClick={() => {
              setTab('url');
              setError(null);
            }}
          >
            <Link2 size={14} /> YouTube / URL
          </button>
        </div>

        {tab === 'local' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDropZoneDrop}
              style={{
                padding: 26,
                borderRadius: 12,
                border: isDragOver ? '2px dashed var(--accent)' : '1.5px dashed var(--border-strong)',
                background: isDragOver ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                textAlign: 'center',
                transition: 'background 0.14s ease, border-color 0.14s ease',
              }}
            >
              <Upload size={30} color="var(--accent)" style={{ marginBottom: 8 }} />
              <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text-bright)', marginBottom: 5 }}>
                {isDragOver ? 'Drop Folder or Videos Here!' : 'Drag & Drop a Folder or Video Files Here'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 18 }}>
                Or choose below — all videos stay together in one unified numbered playlist (no splitting into parts).
              </div>

              {/* Strictly TWO Clean Buttons: Pick Folder + Pick Video Files */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, maxWidth: 400, margin: '0 auto' }}>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ height: 40 }}
                  onClick={handlePickFolder}
                  disabled={scanning}
                >
                  <FolderOpen size={15} /> {scanning ? 'Scanning...' : 'Pick Folder'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 40 }}
                  onClick={handlePickFiles}
                  disabled={scanning}
                >
                  <Upload size={15} /> Pick Video Files
                </button>
              </div>

              <div
                style={{
                  marginTop: 14,
                  fontSize: 11.5,
                  color: 'var(--success)',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <ShieldCheck size={14} /> Direct Folder Playback (Read-Only) — streams straight from your disk/SSD with 0 GB duplicate browser copies!
              </div>

              {error && <div style={{ color: 'var(--danger)', fontSize: 12.5, marginTop: 12, fontWeight: 600 }}>{error}</div>}
              <input
                ref={filesRef}
                type="file"
                multiple
                accept="video/*,.mp4,.webm,.mkv,.mov,.ogv,.srt,.vtt"
                style={{ display: 'none' }}
                onChange={(e) => handleLocalChange(e.target.files)}
              />
              <input
                ref={folderRef}
                type="file"
                multiple
                webkitdirectory=""
                style={{ display: 'none' }}
                onChange={(e) => handleLocalChange(e.target.files)}
              />
            </div>
          </div>
        )}

        {tab === 'subtitles' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDropZoneDrop}
              style={{
                padding: 26,
                borderRadius: 12,
                border: isDragOver ? '2px dashed var(--accent)' : '1.5px dashed var(--border-strong)',
                background: isDragOver ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                textAlign: 'center',
                transition: 'background 0.14s ease, border-color 0.14s ease',
              }}
            >
              <Captions size={30} color="var(--accent)" style={{ marginBottom: 8 }} />
              <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text-bright)', marginBottom: 5 }}>
                {isDragOver
                  ? 'Drop Subtitle Folder or .SRT / .VTT Files Here!'
                  : 'Attach All .SRT / .VTT Captions to Entire Playlist in One Click'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 18, lineHeight: 1.48 }}>
                Pick your subtitle folder or select all <strong>.vtt / .srt</strong> files at once — auto-pairs across every video by title, lecture number (<code>001</code>, <code>01</code>), or language tag (<code>.en.vtt</code>, <code>.hi.srt</code>, <code>.gu.vtt</code>).
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, maxWidth: 420, margin: '0 auto' }}>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ height: 40 }}
                  data-testid="pick-subtitle-folder-btn"
                  onClick={handlePickSubtitleFolder}
                  disabled={scanning || playlists.length === 0}
                >
                  <FolderOpen size={15} /> {scanning ? 'Matching...' : 'Pick Subtitle Folder'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 40 }}
                  data-testid="pick-subtitle-files-btn"
                  onClick={() => subFilesRef.current?.click()}
                  disabled={scanning || playlists.length === 0}
                >
                  <Captions size={15} /> Pick .SRT / .VTT Files
                </button>
              </div>

              {playlists.length === 0 && (
                <div style={{ color: 'var(--warning, #f59e0b)', fontSize: 12, marginTop: 12, fontWeight: 700 }}>
                  Load your video folder first (note: if your video folder already contains .SRT/.VTT files, Pick Folder pairs both automatically!).
                </div>
              )}

              {error && <div style={{ color: 'var(--danger)', fontSize: 12.5, marginTop: 12, fontWeight: 600 }}>{error}</div>}
              <input
                ref={subFilesRef}
                type="file"
                multiple
                accept=".srt,.vtt,text/vtt,application/x-subrip"
                style={{ display: 'none' }}
                onChange={(e) => {
                  void handleBulkSubFilesInput(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={subFolderRef}
                type="file"
                multiple
                webkitdirectory=""
                style={{ display: 'none' }}
                onChange={(e) => {
                  void handleBulkSubFilesInput(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
        )}

        {tab === 'url' && (
          <form onSubmit={handleUrlSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Paste any <strong>YouTube</strong>, <strong>direct .mp4 / .webm</strong>, <strong>Google Drive</strong>, or <strong>Dropbox</strong> video link. Paste multiple links (one per line) to add them all at once!
            </div>
            <textarea
              className="input-field"
              rows={3}
              placeholder={'https://www.youtube.com/watch?v=...\nhttps://example.com/lecture-01.mp4'}
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setError(null);
              }}
              autoFocus
            />

            {parsedUrls.length > 0 && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--accent)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 12,
                }}
              >
                {parsedUrls[0].kind === 'youtube' ? (
                  <Youtube size={16} color="#ef4444" style={{ flexShrink: 0 }} />
                ) : (
                  <Globe size={16} color="var(--accent)" style={{ flexShrink: 0 }} />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, color: 'var(--text-bright)' }}>
                    <CheckCircle2 size={12} color="var(--success)" style={{ verticalAlign: 'middle', marginRight: 5 }} />
                    Detected {parsedUrls.length} {parsedUrls.length === 1 ? 'video link' : 'video links'} (
                    {parsedUrls[0].provider.toUpperCase()})
                  </div>
                  <div style={{ color: 'var(--text-muted)', fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {parsedUrls[0].suggestedTitle}
                  </div>
                </div>
              </div>
            )}

            <input
              className="input-field"
              placeholder="Custom lesson title (optional — auto-extracted if left blank)"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
            />
            {error && <div style={{ color: 'var(--danger)', fontSize: 12.5, fontWeight: 600 }}>{error}</div>}
            <button type="submit" className="btn-primary" style={{ height: 38 }}>
              {parsedUrls.length > 1 ? `Add ${parsedUrls.length} Videos to Playlist` : 'Add Video & Start Watching'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
