import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { FolderKey, FolderOpen, Plus, X } from 'lucide-react';
import { FolderRead } from '../lib/fsHandles';
import { FoundFile } from '../lib/relink';
import { VideoItem } from '../types/player';
import { useDialogAccessibility } from './BackupRestorePanel';

export interface ReconnectResult {
  playlistId: string;
  connected: number;
  notFound: string[];
  unclear: FoundFile[];
  newFiles: FoundFile[];
  locked: number;
  gone: string[];
  noFolder: boolean;
  chosen: FileSystemDirectoryHandle | null;
  read: FolderRead;
}

interface ReconnectDialogProps {
  result: ReconnectResult;
  videos: VideoItem[];
  busy: boolean;
  canChooseFolder: boolean;
  onAddNew: () => void;
  onUnlockNext: () => void;
  onChooseFolder: () => void;
  onClose: () => void;
}

const MAX_NAMES = 10;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const NameList: React.FC<{ names: string[] }> = ({ names }) => (
  <ul className="s2-name-list">
    {names.slice(0, MAX_NAMES).map((n, i) => (
      <li key={`${i}-${n}`}>{n}</li>
    ))}
    {names.length > MAX_NAMES && <li>and {names.length - MAX_NAMES} more</li>}
  </ul>
);

export const ReconnectDialog: React.FC<ReconnectDialogProps> = ({
  result,
  videos,
  busy,
  canChooseFolder,
  onAddNew,
  onUnlockNext,
  onChooseFolder,
  onClose,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const returnRef = useRef<HTMLElement | null>(null);
  useDialogAccessibility(true, busy, onClose, cardRef, closeRef, returnRef);
  const title = (id: string) => videos.find((v) => v.id === id)?.title ?? 'Lecture';
  const { connected, notFound, unclear, newFiles, locked, gone, noFolder } = result;

  return createPortal(
    <div className="modal-backdrop s1-modal-backdrop" onClick={() => !busy && onClose()}>
      <div
        ref={cardRef}
        className="modal-card s1-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="s2-title"
        aria-describedby="s2-summary"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="s1-modal-header">
          <h2 id="s2-title" className="s1-modal-title">
            {connected > 0
              ? `${count(connected, 'lecture', 'lectures')} reconnected`
              : 'No lectures were reconnected'}
          </h2>
          <button
            type="button"
            className="sp-sidebar-icon-btn s1-focusable"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <p id="s2-summary" className="s1-modal-body-text">
          Nothing was removed. Your order, progress, notes and bookmarks did not change.
        </p>
        {noFolder && (
          <p className="s1-modal-body-text">
            No folder is saved for this playlist. Choose the folder that has these videos.
          </p>
        )}
        {notFound.length > 0 && locked > 0 && (
          <section className="s2-block">
            <h3>{count(locked, 'saved folder needs', 'saved folders need')} your permission</h3>
            <button type="button" className="btn-primary s1-focusable" disabled={busy} onClick={onUnlockNext}>
              <FolderKey size={14} aria-hidden="true" /> Unlock Folder
            </button>
          </section>
        )}
        {notFound.length > 0 && gone.length > 0 && (
          <section className="s2-block">
            <h3>{gone.length === 1 ? 'This folder was not found' : 'These folders were not found'}</h3>
            <NameList names={gone} />
            <p>It may be renamed or moved, or its drive is not connected.</p>
          </section>
        )}
        {notFound.length > 0 && (
          <section className="s2-block">
            <h3>
              {count(notFound.length, 'lecture still needs its video', 'lectures still need their videos')}
            </h3>
            <NameList names={notFound.map(title)} />
          </section>
        )}
        {unclear.length > 0 && (
          <section className="s2-block">
            <h3>{count(unclear.length, 'file was', 'files were')} skipped</h3>
            <NameList names={unclear.map((f) => `${f.folder ? `${f.folder}/` : ''}${f.file.name}`)} />
            <p>
              The name fits a lecture, but the folder or the size does not, so it may be another video. If it
              is the right one, open that lecture and add only this file with + ADD → Pick Video Files.
            </p>
          </section>
        )}
        {newFiles.length > 0 && (
          <section className="s2-block">
            <h3>{count(newFiles.length, 'new video', 'new videos')} in this folder</h3>
            <NameList names={newFiles.map((f) => f.file.name)} />
            <button type="button" className="btn-secondary s1-focusable" disabled={busy} onClick={onAddNew}>
              <Plus size={14} aria-hidden="true" />{' '}
              {newFiles.length === 1 ? 'Add 1 New Video' : `Add ${newFiles.length} New Videos`}
            </button>
          </section>
        )}
        <div className="s1-modal-actions">
          {canChooseFolder && (notFound.length > 0 || noFolder) && (
            <button
              type="button"
              className="btn-secondary s1-focusable"
              disabled={busy}
              onClick={onChooseFolder}
            >
              <FolderOpen size={14} aria-hidden="true" /> Choose Folder…
            </button>
          )}
          <button
            ref={closeRef}
            type="button"
            className="btn-primary s1-focusable"
            disabled={busy}
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
