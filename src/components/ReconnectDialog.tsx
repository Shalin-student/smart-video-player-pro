import React from 'react';
import { FolderKey, FolderOpen, Plus } from 'lucide-react';
import { FolderRead } from '../lib/fsHandles';
import { FoundFile } from '../lib/relink';
import '../styles/windows.css';
import { VideoItem } from '../types/player';
import { count } from './dates';
import { Window } from './Window';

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

const Names: React.FC<{ names: string[] }> = ({ names }) => (
  <ul>
    {names.slice(0, MAX_NAMES).map((name, i) => (
      <li key={i}>{name}</li>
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
  const { connected, notFound, unclear, newFiles, locked, gone, noFolder } = result;
  const missing = notFound.length > 0;
  return (
    <Window
      title={connected > 0 ? `${count(connected, 'lecture')} reconnected` : 'No lectures were reconnected'}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          {canChooseFolder && (missing || noFolder) && (
            <button type="button" className="btn" disabled={busy} onClick={onChooseFolder}>
              <FolderOpen size={16} /> Choose folder
            </button>
          )}
          <button type="button" className="btn is-yellow" data-autofocus disabled={busy} onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      <div className="import">
        <p>Your order, progress and notes did not change.</p>
        {noFolder && <p>No folder is saved for this playlist. Choose the folder with these videos.</p>}
        {missing && locked > 0 && (
          <section className="found">
            <h3>{count(locked, 'saved folder needs', 'saved folders need')} your permission</h3>
            <button type="button" className="btn is-yellow" disabled={busy} onClick={onUnlockNext}>
              <FolderKey size={16} /> Unlock folder
            </button>
          </section>
        )}
        {missing && gone.length > 0 && (
          <section className="found">
            <h3>{gone.length === 1 ? 'This folder was not found' : 'These folders were not found'}</h3>
            <Names names={gone} />
            <p>Is the drive connected? The folder may also have a new name or place.</p>
          </section>
        )}
        {missing && (
          <section className="found">
            <h3>{count(notFound.length, 'lecture still needs its video', 'lectures still need their videos')}</h3>
            <Names names={notFound.map((id) => videos.find((v) => v.id === id)?.title ?? 'Lecture')} />
          </section>
        )}
        {unclear.length > 0 && (
          <section className="found">
            <h3>{count(unclear.length, 'file')} skipped</h3>
            <Names names={unclear.map((file) => (file.folder ? `${file.folder}/${file.file.name}` : file.file.name))} />
            <p>
              The name fits, but the folder or size does not, so it may be another video. If it is right, open that lecture and add only this file.
            </p>
          </section>
        )}
        {newFiles.length > 0 && (
          <section className="found">
            <h3>{count(newFiles.length, 'new video')} in this folder</h3>
            <Names names={newFiles.map((file) => file.file.name)} />
            <button type="button" className="btn" disabled={busy} onClick={onAddNew}>
              <Plus size={16} /> Add {newFiles.length === 1 ? 'it' : `all ${newFiles.length}`}
            </button>
          </section>
        )}
      </div>
    </Window>
  );
};
