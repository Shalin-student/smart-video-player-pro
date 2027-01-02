import React from 'react';
import '../styles/windows.css';
import { isApp } from '../phone/bridge';
import type { PlayerAppState } from '../types/player';
import { count } from './dates';
import { Window } from './Window';

interface DeletePlaylistProps {
  state: PlayerAppState;
  playlistId: string;
  onDelete: () => void;
  onClose: () => void;
}

/** Asks first, and says exactly what would be gone. Cancel has the focus, so Enter deletes nothing. */
export const DeletePlaylist: React.FC<DeletePlaylistProps> = ({ state, playlistId, onDelete, onClose }) => {
  const playlist = state.playlists.find((p) => p.id === playlistId);
  if (!playlist) return null;
  const size = (list: { playlistId: string }[]) => list.filter((item) => item.playlistId === playlistId).length;
  const written = [
    [size(state.bookmarks), 'note'],
    [size(state.pdfQueue), 'PDF page'],
    [size(state.flashcards), 'flashcard'],
  ] as const;
  const lost = [count(playlist.videos.length, 'lecture'), ...written.filter(([n]) => n > 0).map(([n, what]) => count(n, what))];
  return (
    <Window
      title="Delete this playlist?"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" data-autofocus onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn is-danger"
            onClick={() => {
              onDelete();
              onClose();
            }}
          >
            Delete playlist
          </button>
        </>
      }
    >
      <div className="import">
        <p>
          <strong>{playlist.name}</strong>
        </p>
        <p>
          This removes {lost.length > 1 ? `${lost.slice(0, -1).join(', ')} and ${lost[lost.length - 1]}` : lost[0]} from the app. You cannot undo it.
        </p>
        <p>Your video files stay {isApp ? 'on your phone' : 'on your disk'}.</p>
      </div>
    </Window>
  );
};
