import React, { MutableRefObject, RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Calculator as CalculatorIcon, Camera, Check, Crop, FileDown, Play, Sliders, StickyNote, Timer, X } from 'lucide-react';
import { Window } from '../../components/Window';
import { Calculator } from '../../draw/Calculator';
import { DrawStore, useDraw } from '../../draw/DrawStore';
import { useFingers } from '../../draw/fingers';
import { TextTools } from '../../draw/panels';
import { Ribbon, RibbonItem, RibbonRoom } from '../../draw/Ribbon';
import { imageOnPage, imagesIn, readImage } from '../../draw/images';
import { Sheet, SheetHooks } from '../../draw/Sheet';
import { useDrawClipboard, useDrawKeys } from '../../draw/useDrawKeys';
import { InkPoint, makeActionId, PaintAction } from '../../lib/pauseCanvas';
import '../../styles/studio.css';
import { PdfQueueItem, VideoFilters } from '../../types/player';
import { formatTime } from '../../utils/format';
import { PlaybackClock } from '../clock';
import type { Board } from '../../together/Board';
import type { StudyTab } from '../StudySidebar';
import { useFrame } from '../useFrame';
import { KeyOwner } from '../usePlayerShortcuts';
import { colorAt, FRAME_W, loadPoster, Scene, Shot, takeShot } from './shot';

type NewPage = Omit<PdfQueueItem, 'id' | 'videoId' | 'playlistId' | 'createdAt'>;

export interface StudioHandle extends KeyOwner {
  /** Plays on, or asks first when something is not saved. */
  resume: () => void;
  /** A friend plays on for everybody. What was drawn here goes into the PDF without a question. */
  keep: () => void;
}

interface PauseStudioProps {
  open: boolean;
  handle: MutableRefObject<StudioHandle | null>;
  /** Puts what was drawn into the PDF, also while the tools are closed. */
  keeper: MutableRefObject<(() => void) | null>;
  playing: boolean;
  /** Is the player in the fullscreen of the system? */
  isNative: boolean;
  video: RefObject<HTMLVideoElement | null>;
  picture: RefObject<HTMLElement | null>;
  youtubeId: string | undefined;
  filters: VideoFilters;
  clock: PlaybackClock;
  /** Pages of this lecture that wait for the PDF. */
  queued: number;
  notes: number;
  timerRunning: boolean;
  sidebar: StudyTab | null;
  onSidebar: (tab: StudyTab | null) => void;
  onQueue: (pages: NewPage[]) => void;
  onExportPdf: (pages?: NewPage[]) => void;
  /** Lets the student cut a part out of the picture, with everything that is drawn on it. It goes into the notebook. */
  onCut: (drawing: readonly (readonly PaintAction[])[]) => void;
  onResume: () => void;
  onLeave: () => void;
  onVolume: (step: number) => void;
  onBrightness: (step: number) => void;
  onSay: (text: string) => void;
  /** While the student draws, the picture makes room for the tools and the normal controls go away. */
  onRoom: (room: RibbonRoom | null) => void;
  /** Something is drawn or written here that is not saved yet. */
  onWork: (hasWork: boolean) => void;
  /** Friends who watch together see every line while it is drawn, and draw on the same picture. */
  board: Board | null;
}

const PAGE = 'picture';
const newDrawing = () => [{ id: PAGE, actions: [], updatedAt: '' }];
/** Without a tool, only these move. A click into a large shape or on the picture itself plays on. */
const GRABBED: PaintAction['kind'][] = ['pen', 'text', 'arrow', 'doubleArrow', 'dashedLine'];
const ZOOMS = [1, 1.5, 2, 3];

/** Everything that can be done with the paused picture: draw, write, take a part of it, collect pages for the PDF. */
const PauseStudio: React.FC<PauseStudioProps> = (p) => {
  const { open, handle, picture } = p;
  const [store] = useState(
    () =>
      new DrawStore(newDrawing(), {
        text: { fontSize: 40, bold: true, italic: false, underline: false, strikethrough: false, align: 'left', bgFill: true },
      })
  );
  store.say = p.onSay;
  const frame = useFrame(picture, p.video, open);
  const frameHeight = Math.round(FRAME_W / (frame?.aspect ?? 16 / 9));
  const page = useDraw(store, (s) => s.pages[0]);
  const showText = useDraw(
    store,
    (s) => s.tool === 'text' || s.typing !== null || page.actions.some((a) => a.kind === 'text' && s.selected.includes(a.id))
  );
  const busy = useDraw(store, (s) => s.tool !== 'none' || s.typing !== null || s.selected.length > 0);

  const [shots, setShots] = useState<(Shot & { id: string; label: string })[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const noteText = useRef('');
  const [calculator, setCalculator] = useState(false);
  const [asking, setAsking] = useState(false);
  /** The drawing as it was on the last full picture. */
  const pictured = useRef<PaintAction[] | null>(null);

  const poster = useRef<HTMLImageElement | null>(null);
  const { youtubeId } = p;
  useEffect(() => {
    poster.current = youtubeId ? loadPoster(youtubeId) : null;
  }, [youtubeId]);
  const time = () => formatTime(p.clock.time);
  const scene = (): Scene => ({ video: p.video.current, poster: poster.current, filters: p.filters, frameHeight, time: time() });

  // On a small screen, lines and letters start thicker, otherwise nobody can read them
  const isSmallPicture = frame !== null && frame.width < 900;
  const sized = useRef(false);
  useEffect(() => {
    if (sized.current || !isSmallPicture) return;
    sized.current = true;
    store.set({ size: 14, text: { ...store.get().text, fontSize: 72 } });
  }, [isSmallPicture, store]);

  /* ---------- Zoom ---------- */

  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const [settled, setSettled] = useState(1);
  const layer = useRef<HTMLDivElement | null>(null);
  const moveView = useCallback(
    (change: (old: { k: number; x: number; y: number }) => { k: number; x: number; y: number }) =>
      setView((old) => {
        const area = picture.current;
        const next = change(old);
        if (!area || next.k <= 1.01) return { k: 1, x: 0, y: 0 };
        // The picture always covers its place
        return {
          k: next.k,
          x: Math.min(0, Math.max(area.clientWidth * (1 - next.k), next.x)),
          y: Math.min(0, Math.max(area.clientHeight * (1 - next.k), next.y)),
        };
      }),
    [picture]
  );
  const zoomTo = useCallback(
    (wanted: (k: number) => number, clientX: number, clientY: number) => {
      const area = picture.current;
      const stage = area?.offsetParent?.getBoundingClientRect();
      if (!area || !stage) return;
      // The point under the finger stays where it is
      const px = clientX - stage.left - area.offsetLeft;
      const py = clientY - stage.top - area.offsetTop;
      moveView(({ k, x, y }) => {
        const next = Math.max(1, Math.min(4, wanted(k)));
        return { k: next, x: px - ((px - x) / k) * next, y: py - ((py - y) / k) * next };
      });
    },
    [picture, moveView]
  );
  useLayoutEffect(() => {
    const area = picture.current;
    if (!area) return;
    const transform = open && view.k > 1 ? `translate(${view.x}px, ${view.y}px) scale(${view.k})` : '';
    area.style.transform = transform;
    if (layer.current) layer.current.style.transform = transform;
    return () => {
      area.style.transform = '';
    };
  }, [open, view, picture, frame]);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(view.k), 160);
    return () => window.clearTimeout(timer);
  }, [view.k]);

  useFingers(layer, open && frame !== null, store, {
    oneFinger: () => !store.get().fingerDraws,
    move: (dx, dy) => moveView((v) => ({ ...v, x: v.x + dx, y: v.y + dy })),
    zoom: (factor, x, y) => zoomTo((k) => k * factor, x, y),
  });

  /* ---------- Pages for the PDF ---------- */

  const hasWork = page.actions.length > 0 || shots.length > 0 || Boolean(note?.trim());
  const pageOf = (shot: Shot, label: string, text: string | undefined): NewPage => ({
    timestamp: p.clock.time,
    timestampLabel: time(),
    label,
    note: text,
    jpegDataUrl: shot.jpeg,
    width: shot.width,
    height: shot.height,
  });
  const layers = () => [...(p.board?.layers() ?? []), store.page().actions];
  /** What was done in this pause, as pages. Drawings that are on no picture yet get one. */
  const collect = (): NewPage[] => {
    const text = noteText.current.trim() || undefined;
    const pages = shots.map((shot, i) => pageOf(shot, shot.label, i === 0 ? text : undefined));
    const { actions } = store.page();
    const isTogether = layers().length > 1;
    if ((actions.length > 0 && actions !== pictured.current) || (pages.length === 0 && (text || isTogether))) {
      const shot = takeShot(scene(), layers(), 1280 / FRAME_W);
      const label = isTogether ? 'Drawn together' : actions.length > 0 ? 'Drawing on the video' : 'Note';
      if (shot) pages.push(pageOf(shot, label, pages.length === 0 ? text : undefined));
    }
    return pages;
  };

  const start = useCallback(() => {
    store.reset(newDrawing());
    setShots([]);
    setNote(null);
    noteText.current = '';
    pictured.current = null;
    setCalculator(false);
    setAsking(false);
    setView({ k: 1, x: 0, y: 0 });
  }, [store]);
  const resume = (pages: NewPage[] = []) => {
    if (pages.length > 0) {
      p.onQueue(pages);
      p.onSay(`${pages.length === 1 ? 'Page' : `${pages.length} pages`} saved for the PDF`);
    }
    start();
    p.onResume();
  };
  const askOrResume = () => {
    store.finishTyping();
    if (store.page().actions.length > 0 || hasWork) setAsking(true);
    else resume(collect());
  };
  const keep = () => {
    store.finishTyping();
    const pages = collect();
    if (pages.length > 0) {
      p.onQueue(pages);
      p.onSay('Your drawing is saved for the PDF');
    }
    start();
  };
  /** The same, but only when the student did something here. In a room, a friend alone may have drawn. */
  const save = () => {
    store.finishTyping();
    if (hasWork || store.page().actions.length > 0) keep();
  };
  const exportNow = () => {
    const pages = collect();
    if (pages.length > 0) p.onQueue(pages);
    p.onExportPdf(pages);
    start();
  };

  const addShot = (shot: Shot | null, label: string, said: string) => {
    if (!shot) {
      p.onSay('This picture cannot be saved');
      return;
    }
    setShots((old) => [...old, { ...shot, id: makeActionId(), label }]);
    p.onSay(said);
  };
  const shootAll = () => {
    store.finishTyping();
    const { actions } = store.page();
    pictured.current = actions;
    addShot(takeShot(scene(), layers(), 1280 / FRAME_W), 'Picture of the lecture', 'Picture added to the PDF');
  };

  /* ---------- Drawing ---------- */

  const pointer = useRef<InkPoint>({ x: FRAME_W * 0.3, y: 400 });
  const write = (at: InkPoint) => {
    const { fontSize } = store.get().text;
    const x = Math.max(0, Math.min(FRAME_W - 200, at.x - 10));
    store.startTyping({
      pageId: PAGE,
      x,
      y: Math.max(0, Math.min(frameHeight - fontSize * 1.6, at.y - fontSize * 0.7 - 6)),
      maxWidth: FRAME_W - x - 24,
    });
  };
  const cut = () => {
    store.finishTyping();
    p.onCut(layers());
  };
  const doing = { write, askOrResume, scene, zoomTo, cut, keep, save };
  const latest = useRef({ p, asking, doing });
  latest.current = { p, asking, doing };

  const hooks = useMemo<SheetHooks>(() => {
    const now = () => latest.current.doing;
    return {
      canGrab: (action) => GRABBED.includes(action.kind),
      tapEndsTyping: true,
      onPlaceText: (point, hit) => {
        if (hit?.kind === 'text') store.editText(PAGE, hit, FRAME_W - hit.x - 24);
        else now().write(point);
      },
      onPickColor: (point) => {
        const color = colorAt(now().scene(), store.page().actions, point.x, point.y);
        if (!color) {
          store.say('Colours of web videos cannot be read');
          return;
        }
        store.setColor(color);
        store.say(`Colour ${color.toUpperCase()}`);
      },
      onZoom: (x, y) => now().zoomTo((k) => ZOOMS.find((step) => step > k + 0.05) ?? 1, x, y),
      onPointer: (point) => {
        pointer.current = point;
        latest.current.p.board?.shareCursor(point);
      },
      onLive: (actions) => latest.current.p.board?.shareLive(actions),
      textWidth: (x) => FRAME_W - x - 24,
      onTypingKey: (event) => {
        if (event.type !== 'keydown') return;
        // Escape keeps the text too, like in the notebook. Only the button with the cross throws it away
        if ((event.key !== 'Enter' || event.shiftKey) && event.key !== 'Tab' && event.key !== 'Escape') return;
        store.finishTyping();
        event.preventDefault();
      },
    };
  }, [store]);

  const keys = useDrawKeys(store, {
    onTab: () => latest.current.doing.write(pointer.current),
    onSpaceTap: () => latest.current.doing.askOrResume(),
    onKey: (event) => {
      const { p: props } = latest.current;
      const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
      if (event.key === 'Escape') {
        if (store.get().tool !== 'none') store.setTool('none');
        else if (props.sidebar) props.onSidebar(null);
        else props.onLeave();
        return true;
      }
      if (!plain) return false;
      if (event.key.toLowerCase() === 'k' && store.get().tool === 'none') latest.current.doing.askOrResume();
      else if (event.key.toLowerCase() === 's') latest.current.doing.cut();
      else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        const up = event.key === 'ArrowUp' ? 1 : -1;
        if (event.shiftKey) props.onBrightness(up * 5);
        else props.onVolume(up * 0.05);
      } else return false;
      return true;
    },
  });
  useEffect(() => {
    if (!open) return;
    handle.current = {
      keyDown: (event) => !latest.current.asking && keys.keyDown(event),
      keyUp: keys.keyUp,
      release: keys.release,
      resume: () => latest.current.doing.askOrResume(),
      keep: () => latest.current.doing.keep(),
    };
    return () => {
      keys.release();
      handle.current = null;
    };
  }, [open, handle, keys]);

  /* ---------- Nothing gets lost ---------- */

  const hasText = useDraw(store, (s) => Boolean(s.typing?.value.trim()));
  const { keeper, playing, isNative, onWork } = p;
  const isKept = open && (hasWork || hasText);
  useEffect(() => {
    onWork(isKept);
    return () => onWork(false);
  }, [isKept, onWork]);

  // The question comes only from the Play buttons here. A pause can also end with a key of the headphones or after a note
  useEffect(() => {
    if (playing) latest.current.doing.save();
  }, [playing]);

  // The tools go away with the fullscreen, and when another page opens
  useLayoutEffect(() => {
    const now = () => latest.current.doing.save();
    keeper.current = now;
    return () => {
      now();
      keeper.current = null;
    };
  }, [keeper]);

  // In fullscreen, Esc belongs to the browser: it ends the fullscreen, and the page does not hear of the key.
  // With a drawing on the picture, the player goes on filling the window, and here Esc did what it always does.
  const wasNative = useRef(isNative);
  useEffect(() => {
    const isOver = wasNative.current && !isNative;
    wasNative.current = isNative;
    if (!isOver || !latest.current.p.open) return;
    if (latest.current.asking) {
      setAsking(false);
      return;
    }
    store.finishTyping();
    store.setTool('none');
    const hasKeys = !window.matchMedia('(pointer: coarse)').matches;
    latest.current.p.onSay(`Your drawing is still here${hasKeys ? ' · Esc again saves it' : ''}`);
  }, [isNative, store]);

  const { board } = p;
  useEffect(() => {
    if (!board || !open) return;
    const share = () => board.share(store.page().actions);
    share();
    const stop = store.subscribe(share);
    return () => {
      stop();
      board.share([]);
    };
  }, [board, open, store]);

  useDrawClipboard(store, open && !asking, (data) => {
    const images = imagesIn(data);
    images.forEach(async (file) => {
      const image = await readImage(file);
      if (!image) return p.onSay('This picture cannot be read');
      const action = imageOnPage(image, store.area, null);
      store.setTool('select');
      store.add(PAGE, [action], { selected: [action.id] });
    });
    const text = data.getData('text/plain').trim();
    if (images.length > 0 || !text || store.get().typing) return images.length > 0;
    write(pointer.current);
    store.type(text);
    return true;
  });

  useEffect(() => {
    if (!open) store.setTool('none');
  }, [open, store]);

  /* ---------- Tools ---------- */

  const { onRoom } = p;
  const [room, setRoom] = useState<RibbonRoom>('full');
  const small = room === 'bars' || room === 'columns';
  const makeRoom = open && (busy || small);
  useLayoutEffect(() => {
    onRoom(makeRoom ? room : null);
    return () => onRoom(null);
  }, [makeRoom, room, onRoom]);

  if (!open) return null;

  const waiting = p.queued + (hasWork ? Math.max(1, shots.length + (page.actions.length > 0 && page.actions !== pictured.current ? 1 : 0)) : 0);
  const tab = (id: StudyTab, label: string, icon: React.ReactNode, rank: number, badge?: RibbonItem['badge']): RibbonItem => ({
    id,
    label,
    icon,
    rank,
    badge,
    active: p.sidebar === id,
    run: () => p.onSidebar(p.sidebar === id ? null : id),
  });
  const actions: RibbonItem[] = [
    tab('notes', 'Notes and bookmarks', <Bookmark size={19} />, 4, p.notes),
    tab('fx', 'Picture and sound', <Sliders size={19} />, 6),
    tab('timer', 'Study timer', <Timer size={19} />, 6, p.timerRunning ? 'dot' : undefined),
    { id: 'cut', label: 'Cut a part for the notebook', hint: 'S', icon: <Crop size={19} />, rank: 3, run: cut },
    { id: 'camera', label: 'Add the whole picture to the PDF', icon: <Camera size={19} />, rank: 4, run: shootAll },
    {
      id: 'note',
      label: 'Write a note',
      icon: <StickyNote size={19} />,
      rank: 5,
      active: note !== null,
      run: () => setNote(note === null ? noteText.current : null),
    },
    { id: 'calculator', label: 'Calculator', icon: <CalculatorIcon size={19} />, rank: 5, active: calculator, run: () => setCalculator(!calculator) },
    ...(hasWork
      ? [
          {
            id: 'save',
            label: 'Save for the PDF and play',
            icon: <Check size={20} strokeWidth={3} />,
            rank: 2,
            strong: true,
            run: () => (store.finishTyping(), resume(collect())),
          },
        ]
      : []),
    ...(small ? [{ id: 'close', label: 'Close these tools', icon: <X size={20} />, rank: 6, run: p.onLeave }] : []),
    {
      id: 'pdf',
      label: waiting > 0 ? 'Download the PDF' : 'The PDF is empty',
      icon: <FileDown size={19} />,
      rank: 5,
      text: 'PDF',
      badge: waiting,
      disabled: waiting === 0,
      run: exportNow,
    },
  ];

  return (
    <>
      {frame && (
        <div ref={layer} className="studio-view" data-testid="studio">
          <div className="studio-frame" style={{ left: frame.left, top: frame.top, width: frame.width, height: frame.height }}>
            <Sheet
              store={store}
              page={page}
              width={FRAME_W}
              height={frameHeight}
              onPaper={false}
              under={picture}
              zoom={settled}
              hooks={hooks}
              label="Drawing on the video"
            />
          </div>
        </div>
      )}
      <div className="studio" data-room={room}>
        <Ribbon
          store={store}
          label="Drawing tools"
          on="video"
          lead={{ label: 'Play on (Space)', text: 'Play', icon: <Play size={17} fill="currentColor" />, run: askOrResume }}
          actions={actions}
          onRoom={setRoom}
        />
        {showText && (
          <div className="studio-text" onMouseDown={(event) => !(event.target as Element).closest('select') && event.preventDefault()}>
            <TextTools store={store} />
          </div>
        )}
        {view.k > 1 && (
          <button type="button" className="btn is-small studio-zoom" onClick={() => setView({ k: 1, x: 0, y: 0 })}>
            <span className="num">{Math.round(view.k * 100)}%</span> <X size={15} />
          </button>
        )}
        {note !== null && (
          <NoteBox
            time={time()}
            text={note}
            shots={shots}
            onText={(text) => {
              noteText.current = text;
              setNote(text);
            }}
            onRemove={(id) => setShots((old) => old.filter((shot) => shot.id !== id))}
            onClose={() => setNote(null)}
          />
        )}
        {calculator && <Calculator onClose={() => setCalculator(false)} />}
      </div>
      {asking && (
        <Window
          title="Keep what you did here?"
          onClose={() => setAsking(false)}
          testId="studio-save"
          footer={
            <>
              <button type="button" className="btn is-danger" onClick={() => resume()}>
                Throw away
              </button>
              <button type="button" className="btn is-yellow" data-autofocus onClick={() => resume(collect())}>
                <Check size={17} /> Save and play
              </button>
            </>
          }
        >
          <p>Saving puts a picture of the video with your drawing and your note into the PDF of this lecture.</p>
          {waiting > 0 && (
            <button type="button" className="btn is-small studio-export" onClick={exportNow}>
              <FileDown size={16} /> Download the PDF now ({waiting} {waiting === 1 ? 'page' : 'pages'})
            </button>
          )}
        </Window>
      )}
    </>
  );
};

interface NoteBoxProps {
  time: string;
  text: string;
  shots: (Shot & { id: string; label: string })[];
  onText: (text: string) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

const NoteBox: React.FC<NoteBoxProps> = ({ time, text, shots, onText, onRemove, onClose }) => (
  <div className="studio-note" role="dialog" aria-label="Note" data-own-scroll>
    <div className="studio-note-head">
      <strong>Note at {time}</strong>
      <button type="button" className="btn is-small" onClick={() => onText(`${text}${text ? '\n' : ''}[${time}] `)}>
        + Time
      </button>
      <button type="button" className="btn is-icon is-small" onClick={onClose} aria-label="Close the note">
        <X size={17} />
      </button>
    </div>
    <textarea
      className="field"
      autoFocus
      value={text}
      placeholder="Formulas, key points, your own words. They are printed next to the picture in the PDF."
      onChange={(event) => onText(event.target.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose();
      }}
    />
    {shots.length > 0 && (
      <div className="studio-shots">
        {shots.map((shot) => (
          <span key={shot.id}>
            <img src={shot.jpeg} alt={shot.label} />
            <button type="button" onClick={() => onRemove(shot.id)} aria-label="Remove this picture">
              <X size={13} />
            </button>
          </span>
        ))}
      </div>
    )}
  </div>
);

export default PauseStudio;
