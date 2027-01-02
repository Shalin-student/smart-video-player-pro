import React, { memo, MutableRefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  ArrowLeft,
  ArrowUpToLine,
  Calculator as CalculatorIcon,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crop,
  Eraser,
  FileDown,
  Grid3x3,
  ImagePlus,
  Minus,
  PictureInPicture2,
  Plus,
  Rows3,
  Square,
  Trash2,
} from 'lucide-react';
import { ownTouch } from '../app/ownTouch';
import { hasFingers } from '../app/useMedia';
import { Calculator } from '../draw/Calculator';
import { DrawStore, useDraw } from '../draw/DrawStore';
import { useFingers } from '../draw/fingers';
import { imageOnPage, imagesIn, readImage } from '../draw/images';
import { Ribbon, RibbonItem, RibbonRoom } from '../draw/Ribbon';
import { Sheet, SheetHooks } from '../draw/Sheet';
import { loadInkFonts } from '../draw/text';
import { useDrawClipboard, useDrawKeys } from '../draw/useDrawKeys';
import { InkPoint, Moment, PaintAction, preloadActionImages } from '../lib/pauseCanvas';
import {
  exportWhiteboardPagesToPdf,
  isWhiteboardPageNonEmpty,
  MAX_WHITEBOARD_PAGES,
  WHITEBOARD_LOGICAL_H as PAGE_H,
  WHITEBOARD_LOGICAL_W as PAGE_W,
} from '../lib/whiteboardExport';
import { isApp } from '../phone/bridge';
import { isTyping } from '../player/keys';
import { useFlash } from '../player/useFlash';
import '../styles/notebook.css';
import { WhiteboardPage, WhiteboardPaperStyle } from '../types/player';
import {
  addPage,
  deletePage,
  firstPlace,
  markSaved,
  mayGrow,
  nextPlace,
  openDraft,
  Place,
  placeAt,
  placeBelow,
  RULE_STEP,
  setPaper,
  textNear,
  textRoom,
  textWidth,
} from './pages';
import { Paper } from './Paper';
import type { Placed } from './pictures';
import { TimePills } from './TimePills';
import { useKeyboardRoom } from './useKeyboardRoom';

interface NotebookProps {
  videoId: string;
  videoTitle: string;
  playlistName: string;
  savedPages?: WhiteboardPage[];
  /** The page that shows first. Null: where the student was. */
  startAt?: number | null;
  /** The small video over the pages. */
  pipOpen: boolean;
  onShowPip: () => void;
  onBackToVideo: () => void;
  /** Lets the student cut a part out of the video, and puts it on the page. Null when he did not. */
  onCut: () => Promise<Placed | null>;
  /** Plays the video from the second of a picture. */
  onJump: (moment: Moment) => void;
  /** The window of the system for files is closed again. */
  onFilesChosen: () => void;
  onSave: (videoId: string, pages: WhiteboardPage[]) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'info') => void;
}

const MAX_ZOOM = 4;
const BAR_MS = 2600;
const PAPERS: { id: WhiteboardPaperStyle; label: string; icon: React.ReactNode }[] = [
  { id: 'lined', label: 'Lined paper', icon: <Rows3 size={19} /> },
  { id: 'plain', label: 'Plain paper', icon: <Square size={19} /> },
  { id: 'grid', label: 'Dotted paper', icon: <Grid3x3 size={19} /> },
];

/** What a page can ask the notebook to do. */
interface Desk {
  tap: (pageId: string, point: InkPoint, hit: PaintAction | null) => void;
  typingKey: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  jump: (moment: Moment) => void;
  dropImages: (pageId: string, files: File[], at: { x: number; y: number }) => void;
}

/** At the start, letters are large enough to read them also on a phone. */
const readableZoom = () => Math.min(2, Math.max(1, PAGE_W / (2 * window.innerWidth)));

/** Endless pages to write and draw on, over the whole screen. The video goes on in a small window. */
const Notebook: React.FC<NotebookProps> = ({
  videoId,
  videoTitle,
  playlistName,
  savedPages,
  startAt = null,
  pipOpen,
  onShowPip,
  onBackToVideo,
  onCut,
  onJump,
  onFilesChosen,
  onSave,
  onNotify,
}) => {
  const [draft] = useState(() => {
    const opened = openDraft(videoId, savedPages);
    if (startAt !== null) opened.top = startAt;
    return opened;
  });
  const { store } = draft;
  /** Pictures that came from the video while the notebook was closed. */
  const [arrived] = useState(() => draft.fresh);
  store.say = (text) => onNotify(text, 'info');
  const pages = useDraw(store, (s) => s.pages);
  const tool = useDraw(store, (s) => s.tool);
  const desk = useRef<HTMLDivElement | null>(null);
  const files = useRef<HTMLInputElement | null>(null);
  const [room, setRoom] = useState<RibbonRoom>('full');
  const small = room === 'bars' || room === 'columns';
  const [zoom, setZoom] = useState(() => (draft.zoom ||= readableZoom()));
  const [at, setAt] = useState(0);
  const [calculator, setCalculator] = useState(false);
  const [busy, setBusy] = useState(false);
  useKeyboardRoom();

  /* ---------- Bar at the bottom edge ---------- */

  const [bar, setBar] = useState(true);
  const barTimer = useRef(0);
  const onBar = useRef(false);
  const showBar = useCallback(() => {
    setBar(true);
    window.clearTimeout(barTimer.current);
    barTimer.current = window.setTimeout(() => !onBar.current && setBar(false), BAR_MS);
  }, []);
  useEffect(() => {
    showBar();
    return () => window.clearTimeout(barTimer.current);
  }, [showBar]);

  /* ---------- Pages and scrolling ---------- */

  const pageEl = (index: number) => desk.current?.querySelectorAll<HTMLElement>('.page')[index];
  const [near, setNear] = useState({ first: 0, last: 1 });
  const look = useCallback(() => {
    const el = desk.current;
    const first = el?.querySelector<HTMLElement>('.page');
    if (!el || !first || first.offsetHeight === 0) return;
    const second = first.nextElementSibling as HTMLElement | null;
    const step = second?.classList.contains('page') ? second.offsetTop - first.offsetTop : first.offsetHeight;
    const from = el.scrollTop - first.offsetTop;
    const top = Math.floor(from / step);
    const bottom = Math.floor((from + el.clientHeight) / step);
    setNear((old) => (old.first === top - 1 && old.last === bottom + 1 ? old : { first: top - 1, last: bottom + 1 }));
    const count = store.get().pages.length;
    const now = Math.max(0, Math.min(count - 1, Math.floor((from + el.clientHeight * 0.42) / step)));
    setAt(now);
    draft.top = from / step;
    const { typing, selected, pageId, pages: all } = store.get();
    if (!typing && selected.length === 0 && pageId !== all[now].id) store.set({ pageId: all[now].id });
  }, [draft, store]);
  useLayoutEffect(look, [look, pages.length, zoom, room]);

  const goTo = useCallback((index: number, smooth = true) => {
    const el = desk.current;
    const target = el?.querySelectorAll<HTMLElement>('.page')[index];
    if (el && target) el.scrollTo({ top: index === 0 ? 0 : target.offsetTop - 6, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  /** Room for text on the right. On an enlarged page the lines end where the screen ends. */
  const roomFor = useCallback(
    (pageId: string, place: { x: number; y: number }) => {
      const index = store.get().pages.findIndex((page) => page.id === pageId);
      const room = textRoom(store.get().pages[index], place);
      const box = desk.current?.querySelectorAll('.page')[index]?.getBoundingClientRect();
      if (!box || draft.zoom < 1.05) return room;
      const end = ((desk.current!.getBoundingClientRect().right - box.left) / box.width) * PAGE_W;
      return Math.min(room, Math.max(220, end - place.x - 30));
    },
    [store, draft]
  );
  /** Shows the cursor without opening the keyboard of a phone. */
  const showCursor = useCallback(
    (page: WhiteboardPage, place: Place | null) => {
      if (place) store.startTyping({ ...place, pageId: page.id, maxWidth: roomFor(page.id, place), quiet: hasFingers() });
    },
    [store, roomFor]
  );

  const grow = useCallback(() => {
    const page = addPage(store);
    if (!page) {
      onNotify(`${MAX_WHITEBOARD_PAGES} pages are the most for one lecture.`, 'info');
      return;
    }
    if (store.get().tool === 'none') showCursor(page, firstPlace(page, store.get().text));
    window.setTimeout(() => goTo(store.get().pages.length - 1), 30);
  }, [store, goTo, showCursor, onNotify]);

  // First look: the same place as last time
  useLayoutEffect(() => {
    const el = desk.current!;
    const { top } = draft;
    const later = window.setTimeout(() => {
      const first = pageEl(0);
      if (first && top > 0) el.scrollTop = first.offsetTop + top * ((pageEl(1)?.offsetTop ?? first.offsetHeight) - first.offsetTop);
      const { typing, text, selected, pages: all } = store.get();
      const page = all[Math.max(0, Math.min(all.length - 1, Math.floor(top + 0.42)))];
      if (typing) store.focusTyping();
      else if (selected.length === 0) showCursor(page, nextPlace(page, text));
    }, 0);
    // A single one is selected, like a picture that the student has just added himself
    const page = arrived.length === 1 && store.get().pages.find(({ actions }) => actions.some((action) => action.id === arrived[0]));
    if (page) store.choose(page.id, arrived);
    else store.set({ tool: 'none', selected: [] });
    return () => {
      window.clearTimeout(later);
      store.finishTyping();
      store.set({ selected: [], copying: false });
    };
    // once, when the notebook opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomTo = useCallback(
    (wanted: number, clientX?: number, clientY?: number) => {
      const el = desk.current;
      if (!el) return;
      const next = Math.max(1, Math.min(MAX_ZOOM, wanted));
      const box = el.getBoundingClientRect();
      const px = (clientX ?? box.left + box.width / 2) - box.left;
      const py = (clientY ?? box.top + box.height / 2) - box.top;
      const factor = next / draft.zoom;
      const x = (el.scrollLeft + px) * factor - px;
      const y = (el.scrollTop + py) * factor - py;
      draft.zoom = next;
      flushSync(() => setZoom(next));
      el.scrollLeft = x;
      el.scrollTop = y;
    },
    [draft]
  );

  // A phone turns to its side while the notebook opens. Then there is more room, as long as the student has not zoomed himself
  useEffect(() => {
    let own = readableZoom();
    const onTurn = () => {
      const next = readableZoom();
      if (next === own) return;
      const isUntouched = draft.zoom === own;
      own = next;
      if (!isUntouched) return;
      zoomTo(next);
      const { typing } = store.get();
      if (typing && !typing.value) store.set({ typing: { ...typing, maxWidth: roomFor(typing.pageId, typing) } });
    };
    window.addEventListener('resize', onTurn);
    return () => window.removeEventListener('resize', onTurn);
  }, [draft, store, zoomTo, roomFor]);

  /** How far the student pulled on after the end of the last page. One swing adds one page at most. */
  const pull = useRef({ by: 0, done: false });
  const pullEnd = useCallback(
    (by: number) => {
      const el = desk.current!;
      const now = pull.current;
      if (now.done) return;
      now.by = by > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 40 ? now.by + by : 0;
      if (now.by < 100) return;
      now.done = true;
      if (mayGrow(store.get().pages)) grow();
    },
    [store, grow]
  );
  useFingers(desk, true, store, {
    oneFinger: () => store.get().tool === 'none' || !store.get().fingerDraws,
    move: (dx, dy) => {
      const el = desk.current!;
      el.scrollLeft -= dx;
      el.scrollTop -= dy;
      pullEnd(-dy);
      showBar();
    },
    zoom: (factor, x, y) => zoomTo(draft.zoom * factor, x, y),
    end: () => {
      pull.current = { by: 0, done: false };
    },
  });
  useEffect(() => {
    const el = desk.current!;
    let last = 0;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        zoomTo(draft.zoom * Math.exp(-event.deltaY / 380), event.clientX, event.clientY);
        return;
      }
      if (event.timeStamp - last > 350) pull.current = { by: 0, done: false };
      last = event.timeStamp;
      pullEnd(event.deltaY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [draft, zoomTo, pullEnd]);
  useEffect(() => ownTouch(desk.current), []);

  /* ---------- Typing ---------- */

  const pageOf = (id: string) => store.page(id);
  const typeAt = (page: WhiteboardPage, place: Place) => store.startTyping({ ...place, pageId: page.id, maxWidth: roomFor(page.id, place) });

  const typingKey = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const { typing } = store.get();
    const field = event.currentTarget;
    if (!typing) return;
    const command = event.ctrlKey || event.metaKey;
    const isEmpty = typing.value === '';
    // Holding Space without any text yet pulls copies, as everywhere else
    if (event.key === ' ' && (store.get().copying || isEmpty)) {
      if (event.type === 'keydown' && pageOf(typing.pageId).actions.length > 0) keys.keyDown(event.nativeEvent);
      else if (event.type === 'keyup') keys.keyUp(event.nativeEvent);
      return;
    }
    if (event.type !== 'keydown') return;

    const goUpDown = (direction: 1 | -1) => {
      const { text } = store.get();
      const from = { ...typing };
      store.finishTyping();
      const page = pageOf(from.pageId);
      const other = textNear(page, from, direction);
      if (other) {
        store.editText(page.id, other, roomFor(page.id, other));
        return;
      }
      const step = from.lineStep ? RULE_STEP : text.fontSize * 1.32;
      const y = from.y + direction * step;
      if (y > 0 && y < PAGE_H - 50) typeAt(page, { x: from.x, y, lineStep: from.lineStep });
      else typeAt(page, from);
    };

    if (event.key === 'Enter' && !event.shiftKey) {
      const { text } = store.get();
      const written = store.finishTyping();
      const page = pageOf(written?.pageId ?? typing.pageId);
      const next = placeBelow(page, written?.text ?? typing, written?.text.text.split('\n').length ?? 1, text);
      if (next) typeAt(page, next);
      else {
        const index = store.get().pages.findIndex((other) => other.id === page.id);
        const below = store.get().pages[index + 1] ?? addPage(store);
        if (below) {
          typeAt(below, firstPlace(below, text));
          window.setTimeout(() => goTo(index + 1), 30);
        }
      }
    } else if (event.key === 'Escape') {
      store.finishTyping();
    } else if (event.key === 'Tab') {
      field.setRangeText('    ', field.selectionStart, field.selectionEnd, 'end');
      store.type(field.value);
    } else if (event.key === 'Backspace' && isEmpty && !event.repeat) {
      goUpDown(-1);
    } else if (event.key === 'ArrowUp' && !event.shiftKey && !field.value.slice(0, field.selectionStart).includes('\n')) {
      goUpDown(-1);
    } else if (event.key === 'ArrowDown' && !event.shiftKey && !field.value.slice(field.selectionEnd).includes('\n')) {
      goUpDown(1);
    } else if (command && event.key.toLowerCase() === 'z' && isEmpty) {
      store.undo();
    } else if (command && event.key.toLowerCase() === 'a' && isEmpty) {
      store.selectAll();
    } else if (command && event.key === 'Home') {
      firstPage();
    } else return;
    event.preventDefault();
  };

  const firstPage = () => {
    goTo(0, false);
    const { pages: all, text } = store.get();
    if (store.get().tool === 'none') showCursor(all[0], nextPlace(all[0], text));
  };

  /* ---------- Pictures and the clipboard ---------- */

  const addImages = async (list: File[], pageId = store.get().pages[at].id, point?: { x: number; y: number }) => {
    const { typing } = store.get();
    let place = point ?? (typing?.pageId === pageId ? { x: typing.x, y: typing.y } : null);
    store.finishTyping();
    for (const file of list) {
      const image = await readImage(file);
      if (!image) {
        onNotify(`"${file.name}" is no picture that can be read.`, 'info');
        continue;
      }
      const action = imageOnPage(image, store.area, place);
      store.add(pageId, [action], { tool: 'none', pageId, selected: [action.id] });
      place = { x: action.x + 40, y: action.y + 40 };
    }
  };
  /** Pictures that just arrived are shown for a moment. */
  const [fresh, setFresh] = useFlash<string[]>(2400);
  const showFresh = useCallback(
    (ids: string[], behavior: ScrollBehavior) => {
      setFresh(ids);
      const block = ids.length > 1 ? 'nearest' : 'center'; // one alone comes to the middle, away from the small video
      window.setTimeout(() => desk.current?.querySelector('.page-fresh')?.scrollIntoView({ block, inline: 'nearest', behavior }), 30);
    },
    [setFresh]
  );
  useEffect(() => {
    if (arrived.length > 0) showFresh(arrived, 'auto');
    draft.fresh = [];
  }, [draft, arrived, showFresh]);
  const cut = async () => {
    const placed = await onCut();
    if (placed) showFresh([placed.id], 'smooth');
  };
  useDrawClipboard(store, true, (data) => {
    const images = imagesIn(data);
    if (images.length > 0) {
      void addImages(images);
      return true;
    }
    const text = data.getData('text/plain');
    if (!text.trim() || store.get().typing) return false;
    const page = store.get().pages[at];
    showCursor(page, nextPlace(page, store.get().text) ?? firstPlace(page, store.get().text));
    store.type(text);
    return true;
  });

  /* ---------- Keys ---------- */

  const keys = useDrawKeys(store, {
    onTab: () => {
      const page = store.get().pages[at];
      const place = nextPlace(page, store.get().text);
      if (place) typeAt(page, place);
    },
    onKey: (event) => {
      const el = desk.current!;
      if (event.key === 'Escape') {
        // In the Android app this is the Back button, and without a tool it leaves the notebook
        if (isApp && store.get().tool === 'none') return false;
        store.setTool('none');
      } else if ((event.ctrlKey || event.metaKey) && event.key === 'Home') firstPage();
      else if (event.ctrlKey || event.metaKey || event.altKey) return false;
      else if (event.key === 'PageDown') el.scrollBy({ top: el.clientHeight * 0.9, behavior: 'smooth' });
      else if (event.key === 'PageUp') el.scrollBy({ top: -el.clientHeight * 0.9, behavior: 'smooth' });
      else if (event.key === 'ArrowDown') el.scrollBy({ top: 90 });
      else if (event.key === 'ArrowUp') el.scrollBy({ top: -90 });
      else if (event.key.length === 1 && store.get().tool === 'none') {
        // Whoever types while a picture is selected goes on with the text
        const page = store.get().pages[at];
        const place = nextPlace(page, store.get().text);
        if (!place) return false;
        typeAt(page, place);
        store.type(event.key);
      } else return false;
      return true;
    },
  });
  useEffect(() => {
    const down = (event: KeyboardEvent) => !isTyping(event) && keys.keyDown(event);
    const up = (event: KeyboardEvent) => keys.keyUp(event);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', keys.release);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', keys.release);
    };
  }, [keys]);

  /* ---------- PDF ---------- */

  const written = pages.filter(isWhiteboardPageNonEmpty).length;
  const exportPdf = async () => {
    store.finishTyping();
    const all = store.get().pages;
    setBusy(true);
    try {
      await Promise.all([preloadActionImages(all.flatMap((page) => page.actions)), loadInkFonts()]);
      const done = await exportWhiteboardPagesToPdf({ pages: all, videoTitle, playlistName });
      if (!done) {
        onNotify('Write or draw something first.', 'info');
        return;
      }
      onSave(videoId, done.exportedPages);
      markSaved(videoId);
      onNotify(
        // In the Android app, the next message tells where the file is
        isApp
          ? 'The notebook is saved.'
          : `PDF with ${done.exportedPages.length} ${done.exportedPages.length === 1 ? 'page' : 'pages'} downloaded. The notebook is saved too.`,
        'success'
      );
    } finally {
      setBusy(false);
    }
  };

  /* ---------- What the pages can call ---------- */

  const act = useRef<Desk>(null!);
  act.current = {
    tap: (pageId, point, hit) => {
      if (hit?.kind === 'text') {
        store.editText(pageId, hit, roomFor(pageId, hit));
        return;
      }
      store.finishTyping();
      const page = pageOf(pageId);
      typeAt(page, placeAt(page, point.x, point.y, store.get().text));
    },
    typingKey,
    jump: onJump,
    dropImages: (pageId, list, point) => void addImages(list, pageId, point),
  };

  /* ---------- Layout ---------- */

  const now = Math.min(at, pages.length - 1);
  const paper = PAPERS.findIndex((p) => p.id === (pages[now].paperStyle ?? 'lined'));
  const pageButtons = (
    <PageButtons
      at={now}
      count={pages.length}
      zoom={zoom}
      onGo={(index) => goTo(index, Math.abs(index - now) < 3)}
      onFirst={firstPage}
      onAdd={grow}
      onZoom={zoomTo}
    >
      {small && (
        <>
          <button
            type="button"
            className="btn is-small"
            disabled={!isWhiteboardPageNonEmpty(pages[now])}
            onClick={() => store.clearPage(pages[now].id)}
          >
            <Eraser size={16} /> Clear page {now + 1}
          </button>
          <button type="button" className="btn is-small is-danger" disabled={pages.length < 2} onClick={() => deletePage(store, pages[now].id)}>
            <Trash2 size={16} /> Delete page {now + 1}
          </button>
        </>
      )}
    </PageButtons>
  );
  const actions: RibbonItem[] = [
    {
      id: 'cut',
      label: 'Cut a part out of the video',
      icon: <Crop size={19} />,
      rank: 1,
      text: 'Cut from video',
      strong: true,
      run: () => void cut(),
    },
    { id: 'image', label: 'Add image', icon: <ImagePlus size={19} />, rank: 2, text: 'Add image', run: () => files.current?.click() },
    {
      id: 'paper',
      label: `${PAPERS[paper].label}: change`,
      icon: PAPERS[paper].icon,
      rank: 6,
      run: () => setPaper(store, pages[now].id, PAPERS[(paper + 1) % PAPERS.length].id),
    },
    { id: 'calculator', label: 'Calculator', icon: <CalculatorIcon size={19} />, rank: 5, active: calculator, run: () => setCalculator(!calculator) },
    ...(small
      ? [
          { id: 'pages', label: 'Pages and zoom', icon: <b className="num notebook-at">{now + 1}</b>, rank: 3, panel: () => pageButtons },
          { id: 'export', label: 'Save and PDF', icon: <FileDown size={19} />, rank: 4, badge: written, disabled: busy, run: () => void exportPdf() },
          ...(pipOpen ? [] : [{ id: 'pip', label: 'Show the video', icon: <PictureInPicture2 size={19} />, rank: 5, run: onShowPip }]),
        ]
      : []),
  ];

  return (
    <div
      className="notebook"
      data-room={room}
      data-own-scroll
      data-testid="notebook"
      onPointerMove={(event) => {
        if (event.pointerType === 'mouse' && event.clientY > event.currentTarget.getBoundingClientRect().bottom - 34) showBar();
      }}
    >
      <div ref={desk} className="desk" onScroll={look} data-testid="desk">
        <div className="desk-pages" style={{ '--zoom': zoom } as React.CSSProperties}>
          {pages.map((page, index) => (
            <NotebookPage
              key={page.id}
              store={store}
              page={page}
              index={index}
              count={pages.length}
              live={index >= near.first && index <= near.last}
              fresh={fresh && page.actions.some((action) => fresh.includes(action.id)) ? fresh : null}
              act={act}
            />
          ))}
          <button type="button" className="btn desk-add" onClick={grow}>
            <Plus size={18} /> Page {pages.length + 1}
          </button>
        </div>
      </div>

      <Ribbon
        store={store}
        label="Notebook tools"
        on="paper"
        lead={{ label: 'Back to the video', text: 'Video', icon: <ArrowLeft size={18} strokeWidth={2.8} />, run: onBackToVideo }}
        actions={actions}
        onRoom={setRoom}
      />
      <input
        ref={files}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="image-files"
        onChange={(event) => {
          const list = [...(event.target.files ?? [])];
          event.target.value = '';
          onFilesChosen();
          void addImages(list);
        }}
      />

      {now > 0 && !(bar && !small) && (
        <button type="button" className="btn is-small is-yellow notebook-first" onClick={firstPage}>
          <ArrowUpToLine size={16} /> Page 1
        </button>
      )}
      {!small && (
        <div
          className={`notebook-bar ${bar || (tool === 'none' && hasFingers()) ? '' : 'is-hidden'}`}
          onPointerEnter={() => {
            onBar.current = true;
            showBar();
          }}
          onPointerLeave={() => {
            onBar.current = false;
            showBar();
          }}
        >
          <button type="button" className="notebook-tab" onClick={showBar} aria-label="Show the page buttons">
            <ChevronUp size={15} /> <span className="num">{now + 1}</span> of <span className="num">{pages.length}</span>
          </button>
          <div className="notebook-side">
            {!pipOpen && (
              <button type="button" className="btn is-small" onClick={onShowPip}>
                <PictureInPicture2 size={16} /> Show video
              </button>
            )}
          </div>
          {pageButtons}
          <div className="notebook-side is-right">
            <button type="button" className="btn is-small is-yellow" disabled={busy} onClick={() => void exportPdf()} data-testid="export-notebook">
              <FileDown size={16} /> {busy ? 'Making the PDF…' : `Save & PDF${written > 0 ? ` (${written})` : ''}`}
            </button>
          </div>
        </div>
      )}
      {calculator && <Calculator onClose={() => setCalculator(false)} />}
    </div>
  );
};

interface PageButtonsProps {
  at: number;
  count: number;
  zoom: number;
  onGo: (index: number) => void;
  onFirst: () => void;
  onAdd: () => void;
  onZoom: (zoom: number) => void;
  children?: React.ReactNode;
}

const PageButtons: React.FC<PageButtonsProps> = ({ at, count, zoom, onGo, onFirst, onAdd, onZoom, children }) => (
  <div className="page-buttons">
    <button type="button" className="btn is-small" disabled={at === 0} onClick={onFirst}>
      <ArrowUpToLine size={16} /> Page 1
    </button>
    <div className="page-group">
      <button type="button" className="btn is-icon is-small" disabled={at === 0} onClick={() => onGo(at - 1)} aria-label="Page before">
        <ChevronLeft size={18} />
      </button>
      <span className="select is-small">
        <select value={at} aria-label="Go to a page" onChange={(event) => onGo(Number(event.target.value))}>
          {Array.from({ length: count }, (_, i) => (
            <option key={i} value={i}>
              {i + 1} of {count}
            </option>
          ))}
        </select>
      </span>
      <button type="button" className="btn is-icon is-small" disabled={at === count - 1} onClick={() => onGo(at + 1)} aria-label="Next page">
        <ChevronRight size={18} />
      </button>
    </div>
    <button type="button" className="btn is-small" onClick={onAdd} data-testid="add-page">
      <Plus size={16} /> Page
    </button>
    <div className="page-group">
      <button type="button" className="btn is-icon is-small" disabled={zoom <= 1} onClick={() => onZoom(zoom / 1.25)} aria-label="Smaller">
        <Minus size={16} />
      </button>
      <button type="button" className="btn is-small num" onClick={() => onZoom(1)} title="Whole width">
        {Math.round(zoom * 100)}%
      </button>
      <button type="button" className="btn is-icon is-small" disabled={zoom >= MAX_ZOOM} onClick={() => onZoom(zoom * 1.25)} aria-label="Larger">
        <Plus size={16} />
      </button>
    </div>
    {children}
  </div>
);

interface NotebookPageProps {
  store: DrawStore;
  page: WhiteboardPage;
  index: number;
  count: number;
  live: boolean;
  /** Pictures that just arrived. */
  fresh: string[] | null;
  act: MutableRefObject<Desk>;
}

const NotebookPage: React.FC<NotebookPageProps> = memo(({ store, page, index, count, live, fresh, act }) => {
  const { id } = page;
  // With a pen in the hand, everything on the page is there to draw on
  const pills = useDraw(store, (s) => (s.tool === 'none' || s.tool === 'select') && !s.copying);
  const arrived = fresh ? page.actions.filter((action) => action.kind === 'image' && fresh.includes(action.id)) : [];
  const hooks = useMemo<SheetHooks>(
    () => ({
      onTap: (point, hit) => act.current.tap(id, point, hit),
      canGrab: (action) => action.kind === 'image',
      onTypingKey: (event) => act.current.typingKey(event),
      textWidth,
    }),
    [act, id]
  );
  return (
    <section
      className="page"
      data-testid={`page-${index + 1}`}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDrop={(event) => {
        const list = imagesIn(event.dataTransfer);
        if (list.length === 0) return;
        event.preventDefault();
        event.stopPropagation();
        const box = event.currentTarget.getBoundingClientRect();
        act.current.dropImages(id, list, {
          x: ((event.clientX - box.left) / box.width) * PAGE_W,
          y: ((event.clientY - box.top) / box.height) * PAGE_H,
        });
      }}
    >
      <Sheet store={store} page={page} width={PAGE_W} height={PAGE_H} onPaper live={live} hooks={hooks} label={`Page ${index + 1}`}>
        {live && <Paper kind={page.paperStyle ?? 'lined'} />}
      </Sheet>
      {live && pills && <TimePills page={page} onJump={(moment) => act.current.jump(moment)} />}
      {arrived.map(
        (picture, i) =>
          picture.kind === 'image' && (
            <div
              key={picture.id}
              className="page-fresh"
              style={{
                left: `${(picture.x / PAGE_W) * 100}%`,
                top: `${(picture.y / PAGE_H) * 100}%`,
                width: `${(picture.w / PAGE_W) * 100}%`,
                height: `${(picture.h / PAGE_H) * 100}%`,
                animationDelay: `${i * 160}ms`,
              }}
            />
          )
      )}
      <div className="page-tools">
        <button
          type="button"
          disabled={!isWhiteboardPageNonEmpty(page)}
          onClick={() => store.clearPage(id)}
          title="Clear this page"
          aria-label={`Clear page ${index + 1}`}
        >
          <Eraser size={16} />
        </button>
        {count > 1 && (
          <button type="button" onClick={() => deletePage(store, id)} title="Delete this page" aria-label={`Delete page ${index + 1}`}>
            <Trash2 size={16} />
          </button>
        )}
      </div>
      <span className="page-number num">{index + 1}</span>
    </section>
  );
});

export default Notebook;
