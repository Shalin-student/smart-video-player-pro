import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WebVideo } from '../components/import/LinkImport';
import type { Playlist, VideoItem } from '../types/player';
import { fitOf, findLecture, lectureOf, lengthGap, SAME_LENGTH_S } from './match';
import type { AnyRoom, GuestRoom, HostRoom } from './Room';
import { useRoomPart } from './useRoom';

/** What somebody has opened: a link with a code, or one with the whole invite in it. */
export type Invite = { code: string } | { letter: string };

const NAME = 'svpp-together-name';
/** Survives a reload of the page, but not the end of the tab. */
const SESSION = 'svpp-together';

function readInvite(hash = window.location.hash): Invite | null {
  const code = /^#\/?join=([\w-]+)/i.exec(hash)?.[1];
  if (code) return { code };
  const letter = /^#\/?invite=([\w-]+)/i.exec(hash)?.[1];
  return letter ? { letter } : null;
}

interface Session {
  isHost: boolean;
  code: string;
  name: string;
}
function readSession(): Session | null {
  try {
    const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const saved = JSON.parse(sessionStorage.getItem(SESSION) ?? 'null') as Partial<Session> | null;
    if (entry?.type !== 'reload' || typeof saved?.code !== 'string' || typeof saved.name !== 'string') return null;
    return { isHost: saved.isHost === true, code: saved.code, name: saved.name };
  } catch {
    return null;
  }
}
function writeSession(session: Session | null): void {
  try {
    if (session) sessionStorage.setItem(SESSION, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION);
  } catch {
    // only the way back after a reload is missing
  }
}
export function readName(profileName: string): string {
  try {
    const saved = localStorage.getItem(NAME);
    if (saved) return saved;
  } catch {
    // the name of the profile
  }
  return profileName === 'Learner' ? '' : profileName;
}

interface TogetherOptions {
  playlists: Playlist[];
  /** The lecture in the player. Null as long as the player was not used. */
  video: VideoItem | null;
  open: (playlistId: string, videoId: string) => void;
  addLink: (video: WebVideo) => void;
  addFiles: (files: File[], handles?: Map<File, FileSystemFileHandle>) => Promise<void>;
  notify: (text: string, tone?: 'default' | 'success' | 'info') => void;
}

/** Everything that a panel or the player can do with a room. */
export interface Together {
  room: AnyRoom | null;
  isOpen: boolean;
  invite: Invite | null;
  /** This device follows a friend, and the right lecture is open. */
  isLed: boolean;
  /** The others watch something that is not open here. */
  away: { title: string; go: (() => void) | null } | null;
  setOpen: (isOpen: boolean) => void;
  host: (name: string) => void;
  join: (name: string, code: string) => void;
  /** Returns a problem, or null. */
  takeInvite: (name: string, letter: string) => Promise<string | null>;
  leave: () => void;
  /** Puts the video of the room into the library: from its link, or from a file that the student has chosen. */
  addLink: () => void;
  addFiles: (files: File[], handles?: Map<File, FileSystemFileHandle>) => Promise<void>;
}

const loadRoom = () => import('./Room');

export function useTogether(options: TogetherOptions): Together {
  const { playlists, video } = options;
  const latest = useRef(options);
  latest.current = options;
  const [room, setRoom] = useState<AnyRoom | null>(null);
  const [invite, setInvite] = useState(() => readInvite());
  const [isOpen, setOpen] = useState(() => invite !== null);
  const now = useRef(room);
  now.current = room;

  // A link with an invite, opened while the app is there already
  useEffect(() => {
    // The app has put another address there already, so only the event knows it
    const look = ({ newURL }: HashChangeEvent) => {
      const found = readInvite(new URL(newURL).hash);
      if (!found) return;
      setInvite(found);
      setOpen(true);
    };
    window.addEventListener('hashchange', look);
    return () => window.removeEventListener('hashchange', look);
  }, []);

  /* ---------- Coming in and leaving ---------- */

  const enter = useCallback((next: AnyRoom) => {
    now.current?.leave();
    now.current = next;
    next.say = (text) => latest.current.notify(text, 'info');
    setRoom(next);
    setInvite(null);
  }, []);
  const host = useCallback(
    (name: string, code?: string) =>
      void loadRoom().then(({ HostRoom }) => {
        rememberName(name);
        enter(new HostRoom(name, code));
      }, failed),
    // `failed` only says that something could not be loaded
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enter]
  );
  const join = useCallback(
    (name: string, code: string) =>
      void loadRoom().then(({ GuestRoom }) => {
        rememberName(name);
        enter(new GuestRoom(name, code));
      }, failed),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enter]
  );
  const takeInvite = useCallback(
    async (name: string, letter: string): Promise<string | null> => {
      const { GuestRoom } = await loadRoom();
      rememberName(name);
      const next = new GuestRoom(name, null);
      const problem = await next.takeInvite(letter);
      if (problem) next.leave();
      else enter(next);
      return problem;
    },
    [enter]
  );
  const leave = useCallback(() => {
    now.current?.leave();
    now.current = null;
    setRoom(null);
    writeSession(null);
  }, []);
  function failed() {
    latest.current.notify('Watching together could not be loaded. Is the internet on?', 'info');
  }

  // After a reload of the page, the same people are together again
  const isBack = useRef(false);
  useEffect(() => {
    if (isBack.current) return;
    isBack.current = true;
    const session = readSession();
    if (!session) return;
    void loadRoom().then(({ HostRoom, GuestRoom }) =>
      enter(session.isHost ? new HostRoom(session.name, session.code) : new GuestRoom(session.name, session.code))
    );
  }, [enter]);
  useEffect(() => {
    const onHide = () => now.current?.pageCloses();
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, []);

  const phase = useRoomPart(room, (view) => view.phase);
  const code = useRoomPart(room, (view) => view.code);
  const why = useRoomPart(room, (view) => view.why);
  const lecture = useRoomPart(room, (view) => view.lecture);
  const taken = useRoomPart(room, (view) => view.taken);
  const isHost = room !== null && room.getView().isHost;
  useEffect(() => {
    if (!room || !code) return;
    writeSession(phase === 'over' ? null : { isHost, code, name: room.name });
  }, [room, phase, code, isHost]);
  // Somebody else has ended it: say why, and give the player back
  useEffect(() => {
    if (!room || phase !== 'over') return;
    if (why) latest.current.notify(why, 'info');
    now.current = null;
    setRoom(null);
    writeSession(null);
  }, [room, phase, why]);

  /* ---------- The same lecture on every device ---------- */

  useEffect(() => {
    if (room && isHost) (room as HostRoom).setLecture(video ? lectureOf(video) : null);
  }, [room, isHost, video]);

  const guest = room && !isHost ? (room as GuestRoom) : null;
  const videoId = video?.id;
  /** The student chooses a file for this lecture. The next one that opens is right, whatever its name is. */
  const before = useRef<string | null>(null);
  useEffect(() => {
    if (!guest || !videoId || before.current === null || before.current === videoId) return;
    before.current = null;
    guest.take(videoId);
  }, [guest, videoId]);
  const addFiles = useCallback(async (files: File[], handles?: Map<File, FileSystemFileHandle>) => {
    // Among several files, the name has to tell
    before.current = files.length === 1 ? (latest.current.video?.id ?? '') : null;
    await latest.current.addFiles(files, handles);
    window.setTimeout(() => (before.current = null), 1500);
  }, []);

  const fit = guest && lecture && video ? fitOf(video, lecture) : null;
  const isRight = fit === 'sure' || fit === 'length' || (taken !== null && taken === videoId);
  const isOther = isRight && lecture !== null && video !== null && Math.abs(lengthGap(video, lecture)) > SAME_LENGTH_S;
  useEffect(() => guest?.playback.setLecture(isRight, isOther), [guest, isRight, isOther]);
  useEffect(() => {
    if (isOther && lecture && video) {
      const gap = lengthGap(video, lecture);
      const seconds = Math.abs(gap) < 100 ? `${Math.round(Math.abs(gap))} seconds` : `${Math.round(Math.abs(gap) / 60)} minutes`;
      latest.current.notify(
        `Your video is ${seconds} ${gap > 0 ? 'longer' : 'shorter'} than the one of your friend. The pictures may not fit.`,
        'info'
      );
    }
    // Once for each lecture, and not again with every second that was watched
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOther, lecture, videoId]);

  // A new lecture of the room opens by itself, when it is in the library
  const opened = useRef('');
  const addsLinks = useRef(false);
  const addLink = useCallback(() => {
    const wanted = now.current?.getView().lecture;
    if (!wanted || wanted.kind === 'file') return;
    addsLinks.current = true;
    const { key, title, kind } = wanted;
    latest.current.addLink(
      kind === 'youtube'
        ? { url: `https://www.youtube.com/watch?v=${key}`, title, youtubeId: key, thumbnailUrl: `https://i.ytimg.com/vi/${key}/hqdefault.jpg` }
        : { url: key, title }
    );
  }, []);
  useEffect(() => {
    if (!guest || !lecture) {
      opened.current = '';
      return;
    }
    const id = `${lecture.kind} ${lecture.key} ${lecture.title}`;
    if (opened.current === id) return;
    const found = findLecture(playlists, lecture, videoId);
    if (found && found.fit !== 'guess') {
      opened.current = id;
      latest.current.open(found.playlistId, found.video.id);
    } else if (addsLinks.current && lecture.kind !== 'file') {
      opened.current = id;
      addLink();
    } else setOpen(true);
    // The lecture that is open now only matters at this moment
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guest, lecture, playlists, addLink]);

  const isAway = guest !== null && lecture !== null && !isRight;
  const found = useMemo(() => (isAway && lecture ? findLecture(playlists, lecture) : null), [isAway, playlists, lecture]);
  const foundId = found && found.fit !== 'guess' ? `${found.playlistId}\n${found.video.id}` : null;
  const away = useMemo(() => {
    if (!isAway || !lecture) return null;
    const [playlistId, id] = foundId?.split('\n') ?? [];
    return { title: lecture.title, go: id ? () => latest.current.open(playlistId, id) : null };
  }, [isAway, lecture, foundId]);

  const isLed = guest !== null && phase === 'open' && isRight;
  return useMemo(
    () => ({ room, isOpen, invite, isLed, away, setOpen, host, join, takeInvite, leave, addLink, addFiles }),
    [room, isOpen, invite, isLed, away, host, join, takeInvite, leave, addLink, addFiles]
  );
}

function rememberName(name: string): void {
  try {
    localStorage.setItem(NAME, name);
  } catch {
    // he writes it again the next time
  }
}
