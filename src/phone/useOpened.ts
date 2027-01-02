import { useEffect, useRef, useState } from 'react';
import type { Playlist } from '../types/player';
import { stripExtension } from '../utils/format';
import { isApp } from './bridge';
import { PhoneFileHandle } from './files';
import { OPENED, takeOpened } from './start';

const NAME = 'Opened videos';

interface Doing {
  playlists: Playlist[];
  importFiles: (files: File[], target: string, name?: string, handles?: Map<File, FileSystemFileHandle>) => Promise<void>;
  open: (playlistId: string, videoId: string) => void;
}

/** The lecture of this file, if the student has it in a playlist already. */
function lectureOf(playlists: Playlist[], { name, size }: File) {
  for (const playlist of playlists) {
    const video = playlist.videos.find((one) => one.sourceType === 'local' && one.fileSize === size && one.title === stripExtension(name));
    if (video) return { playlist, video };
  }
  return null;
}

/** “Open with Smart Player Pro” in a file manager or a chat: the video plays at once, and waits in a playlist of its own. */
export function useOpened(isReady: boolean, doing: Doing): void {
  const latest = useRef(doing);
  latest.current = doing;
  const [wanted, setWanted] = useState<File | null>(null);

  useEffect(() => {
    if (!isApp || !isReady) return;
    const take = async () => {
      const files = new Map<File, FileSystemFileHandle>();
      for (const entry of takeOpened()) {
        const handle = new PhoneFileHandle(entry, true);
        files.set(await handle.getFile(), handle as unknown as FileSystemFileHandle);
      }
      const [first] = files.keys();
      if (!first) return;
      const { playlists, importFiles } = latest.current;
      const known = lectureOf(playlists, first);
      if (!known || known.video.isEphemeral) {
        const target = known?.playlist ?? playlists.find(({ name }) => name === NAME);
        await importFiles([...files.keys()], target?.id ?? 'new', NAME, files);
      }
      setWanted(first);
    };
    void take();
    window.addEventListener(OPENED, take);
    return () => window.removeEventListener(OPENED, take);
  }, [isReady]);

  const { playlists } = doing;
  useEffect(() => {
    const found = wanted && lectureOf(playlists, wanted);
    if (!found || found.video.isEphemeral) return;
    setWanted(null);
    latest.current.open(found.playlist.id, found.video.id);
  }, [wanted, playlists]);
}
