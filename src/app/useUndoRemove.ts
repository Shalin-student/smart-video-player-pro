import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { UndoItem } from '../components/UndoBar';
import { revokeVideoObjectUrl, unregisterSessionVideoFiles } from '../lib/mediaVault';
import { cleanRemovedMedia, lectureIds, markMediaRemoved, removeLecture, restoreLecture, unmarkMediaRemoved } from '../lib/removedLectures';
import { PlayerAppState } from '../types/player';
import type { Library } from './useLibrary';

interface UndoOptions extends Pick<
  Library,
  'state' | 'latest' | 'update' | 'mediaCheckDone' | 'isLocked' | 'isEmergency' | 'maySave' | 'savedState'
> {
  /** While the backup window is open, nothing is deleted for good. */
  backupOpen: boolean;
  /** The open lecture changed because it was removed or came back. */
  onReopened: () => void;
  notify: (text: string, tone: 'success') => void;
}

const isListed = (state: PlayerAppState, item: UndoItem) => state.playlists.some((pl) => pl.id === item.playlistId);

/** Removing a lecture with time for an undo. Its file link stays until that time is over. */
export function useUndoRemove(options: UndoOptions) {
  const { state, latest, update, mediaCheckDone, isLocked, isEmergency, maySave, savedState, backupOpen, onReopened, notify } = options;
  const [removed, setRemoved] = useState<UndoItem[]>([]);
  const removedRef: RefObject<UndoItem[]> = useRef(removed);
  removedRef.current = removed;

  const remove = useCallback(
    (videoId: string, byKeyboard: boolean) => {
      const result = removeLecture(latest.current, videoId);
      if (!result) return;
      if (result.removed.openedInstead !== null) onReopened();
      void markMediaRemoved(videoId);
      setRemoved((list) => [...list, { ...result.removed, byKeyboard }]);
      update(() => result.state);
    },
    [latest, update, onReopened]
  );

  const undo = useCallback(
    (item: UndoItem) => {
      if (isLocked()) return;
      void unmarkMediaRemoved(item.video.id);
      if (latest.current.activeVideoId === item.openedInstead) onReopened();
      setRemoved((list) => list.filter((other) => other !== item));
      update((current) => restoreLecture(current, item));
      notify(`"${item.video.title}" is back.`, 'success');
    },
    [isLocked, latest, update, onReopened, notify]
  );

  const timeOver = useCallback(() => {
    for (const { video } of removedRef.current) {
      revokeVideoObjectUrl(video.id);
      unregisterSessionVideoFiles([video.id]);
      if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
    }
    setRemoved([]);
    // During a restore or after a storage error, the next start decides
    if (backupOpen || isLocked() || isEmergency()) return;
    void cleanRemovedMedia(latest.current, lectureIds(savedState()));
  }, [backupOpen, isLocked, isEmergency, latest, savedState]);

  // The app was closed during the undo time: finish the work now
  useEffect(() => {
    if (!mediaCheckDone || backupOpen || isEmergency()) return;
    const timer = window.setTimeout(() => {
      if (maySave())
        void cleanRemovedMedia(
          latest.current,
          removedRef.current.map((item) => item.video.id)
        );
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [mediaCheckDone, backupOpen, isEmergency, maySave, latest]);

  // The last removed lecture comes back first. Without its playlist, a lecture cannot come back.
  const possible = removed.filter((item) => isListed(state, item));
  return { remove, undo, timeOver, item: possible[possible.length - 1] ?? null, more: possible.length - 1 };
}
