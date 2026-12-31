import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Bookmark as BookmarkIcon,
  BookOpen,
  Captions,
  Crop,
  ImageDown,
  MoreHorizontal,
  Pencil,
  PictureInPicture2,
  RectangleHorizontal,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Settings,
  Users,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { endOf, useFolds } from '../app/useFolds';
import { LoopMode } from '../types/player';
import { PlaybackClock } from './clock';
import { FullscreenIcon, LeaveFullscreenIcon, NextIcon, PauseIcon, PlayIcon, PreviousIcon } from './icons';
import { Popover } from './Popover';
import { SpeedController } from './speed/SpeedController';
import { formatSpeed, useSpeed } from './speed/useSpeed';
import { TimeLabel } from './StageParts';

export type StageMenu = 'speed' | 'captions' | 'more';

interface ControlsProps {
  clock: PlaybackClock;
  speed: SpeedController;
  visible: boolean;
  playing: boolean;
  volume: number;
  muted: boolean;
  /** iPhone and iPad: only the buttons on the device change the volume. */
  volumeLocked: boolean;
  boost: number;
  adaptiveOn: boolean;
  captionsOn: boolean;
  loopMode: LoopMode;
  theater: boolean;
  fullscreen: boolean;
  menu: StageMenu | null;
  onMenu: (menu: StageMenu | null) => void;
  speedMenu: React.ReactNode;
  captionMenu: React.ReactNode;
  timeline: React.ReactNode;
  onTogglePlay: () => void;
  onSeekBy: (seconds: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  onVolume: (volume: number) => void;
  onToggleMute: () => void;
  onCycleSpeed: () => void;
  onToggleCaptions: () => void;
  onNotebook: () => void;
  onWrite: () => void;
  onQuickNote: () => void;
  onCut: () => void;
  onSnapshot: () => void;
  onLoop: () => void;
  onPip: () => void;
  onTheater: () => void;
  onFullscreen: () => void;
  isTogether: boolean;
  onTogether: () => void;
}

const LOOP_NAMES: Record<LoopMode, string> = { off: 'off', single: 'this lecture', playlist: 'playlist', ab: 'A to B' };

/**
 * When the player gets smaller, more and more buttons move into the More menu, until all others have their place.
 * The number is the step at which a button goes. At `slider`, the loudspeaker keeps its slider for itself.
 */
const GOES = { rare: 1, slider: 2, social: 3, note: 4, notebook: 5, jumps: 6 };
/** With the mouse on the loudspeaker, its slider comes out and pushes the time to the right. */
const SLIDER = 76;

const BarButton: React.FC<
  { label: string; hint?: string; active?: boolean; testId?: string } & Pick<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    'onClick' | 'onContextMenu' | 'onDoubleClick' | 'children' | 'aria-expanded' | 'aria-pressed'
  >
> = ({ label, hint, active, testId, ...button }) => (
  <button
    type="button"
    className={`bar-btn ${active ? 'is-active' : ''}`}
    title={hint ? `${label} (${hint})` : label}
    aria-label={label}
    data-testid={testId}
    {...button}
  />
);

export const Controls: React.FC<ControlsProps> = (p) => {
  const badge = useSpeed(p.speed, (s) => (p.adaptiveOn ? 'AUTO' : formatSpeed(s.manual)));
  const silent = p.muted || p.volume === 0;
  const VolumeIcon = silent ? VolumeX : p.volume < 0.5 ? Volume1 : Volume2;
  const LoopIcon = p.loopMode === 'single' ? Repeat1 : Repeat;

  // A click anywhere else closes an open menu
  const { menu, onMenu } = p;
  const close = useCallback(() => onMenu(null), [onMenu]);
  useEffect(() => {
    if (!menu) return;
    const onDown = (event: PointerEvent) => {
      if (!(event.target as Element).closest?.('[data-stage-menu]')) close();
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [menu, close]);

  const row = useRef<HTMLDivElement | null>(null);
  const [sizes, setSizes] = useState('');
  useLayoutEffect(() => {
    const el = row.current!;
    const time = el.querySelector('.time')!;
    const measure = () => setSizes(`${el.clientWidth} ${Math.round(time.getBoundingClientRect().width)}`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(time);
    return () => observer.disconnect();
  }, []);
  const folds = useFolds(
    () => {
      const [left, right] = [...row.current!.children].map((group) => group.getBoundingClientRect());
      const slider = row.current!.querySelector<HTMLElement>('.volume input');
      return right.right > endOf(row.current!) + 0.5 || right.left - left.right < (slider?.offsetWidth === 0 ? SLIDER : 0);
    },
    `${sizes} ${badge} ${p.boost} ${p.volumeLocked}`,
    GOES.jumps
  );

  const extras: { label: string; hint: string; icon: React.ReactNode; run: () => void; goes: number; active?: boolean; testId?: string }[] = [
    {
      label: 'Notebook',
      hint: 'endless pages',
      icon: <BookOpen size={19} />,
      run: p.onNotebook,
      goes: GOES.notebook,
      testId: 'enter-notebook-mode-btn',
    },
    {
      label: 'Write on the video',
      hint: 'pause in fullscreen',
      icon: <Pencil size={18} />,
      run: p.onWrite,
      goes: GOES.rare,
      testId: 'write-on-video',
    },
    { label: 'Write a note', hint: 'B', icon: <BookmarkIcon size={19} />, run: p.onQuickNote, goes: GOES.note },
    { label: 'Cut for the notebook', hint: 'S', icon: <Crop size={19} />, run: p.onCut, goes: GOES.notebook, testId: 'cut-button' },
    {
      label: `Repeat: ${LOOP_NAMES[p.loopMode]}`,
      hint: 'off, lecture, playlist',
      icon: <LoopIcon size={19} />,
      run: p.onLoop,
      goes: GOES.rare,
      active: p.loopMode === 'single',
    },
    {
      label: 'Watch together',
      hint: 'with friends',
      icon: <Users size={19} />,
      run: p.onTogether,
      goes: GOES.social,
      active: p.isTogether,
      testId: 'together-button',
    },
    { label: 'Picture in picture', hint: 'I', icon: <PictureInPicture2 size={19} />, run: p.onPip, goes: GOES.rare },
    {
      label: p.theater ? 'Default view' : 'Theater view',
      hint: 'T',
      icon: <RectangleHorizontal size={20} />,
      run: p.onTheater,
      goes: GOES.rare,
      active: p.theater && !p.fullscreen,
    },
  ];
  const more = [
    { label: 'Previous lecture', icon: <PreviousIcon size={19} />, run: p.onPrevious },
    { label: 'Next lecture', icon: <NextIcon size={19} />, run: p.onNext },
    ...(p.volumeLocked ? [] : [{ label: silent ? 'Sound on' : 'Mute', icon: <VolumeIcon size={19} />, run: p.onToggleMute }]),
    ...extras,
    { label: 'Save picture as a file', icon: <ImageDown size={19} />, run: p.onSnapshot },
  ];

  return (
    <div className={`controls ${p.visible ? '' : 'is-hidden'} ${folds >= GOES.note ? 'is-tight' : ''}`} data-testid="player-controls">
      {p.timeline}
      <div ref={row} className="controls-row">
        <div className="controls-group">
          <BarButton label={p.playing ? 'Pause' : 'Play'} hint="Space" onClick={p.onTogglePlay} testId="play-button">
            {p.playing ? <PauseIcon size={24} /> : <PlayIcon size={24} />}
          </BarButton>
          {folds < GOES.jumps && (
            <>
              <BarButton label="Back 10 seconds" hint="J" onClick={() => p.onSeekBy(-10)}>
                <RotateCcw size={20} />
                <span className="bar-ten">10</span>
              </BarButton>
              <BarButton label="Forward 10 seconds" hint="L" onClick={() => p.onSeekBy(10)}>
                <RotateCw size={20} />
                <span className="bar-ten">10</span>
              </BarButton>
              {folds < GOES.social && (
                <BarButton label="Previous lecture" hint="P" onClick={p.onPrevious}>
                  <PreviousIcon size={20} />
                </BarButton>
              )}
              <BarButton label="Next lecture" hint="N" onClick={p.onNext} testId="next-button">
                <NextIcon size={20} />
              </BarButton>
            </>
          )}
          {!p.volumeLocked && folds < GOES.note && (
            <div className="volume">
              <BarButton label={silent ? 'Sound on' : 'Mute'} hint="M" onClick={p.onToggleMute}>
                <VolumeIcon size={20} />
              </BarButton>
              {folds < GOES.slider && (
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={p.muted ? 0 : p.volume}
                  onChange={(event) => p.onVolume(Number(event.target.value))}
                  aria-label="Volume"
                  style={{ '--fill': `${(p.muted ? 0 : p.volume) * 100}%` } as React.CSSProperties}
                />
              )}
              {p.boost > 100 && <span className="bar-badge num">{p.boost}%</span>}
            </div>
          )}
          <TimeLabel clock={p.clock} asleep={!p.visible} />
        </div>

        <div className="controls-group">
          <div className="menu-anchor" data-stage-menu>
            <BarButton
              label="Captions"
              hint="C"
              active={p.captionsOn}
              aria-pressed={p.captionsOn}
              aria-expanded={menu === 'captions'}
              onClick={() => onMenu(menu === 'captions' ? null : 'captions')}
              onDoubleClick={p.onToggleCaptions}
            >
              <Captions size={20} />
            </BarButton>
            {menu === 'captions' && (
              <Popover label="Captions" onClose={close}>
                {p.captionMenu}
              </Popover>
            )}
          </div>
          {extras
            .filter(({ goes }) => folds < goes)
            .map(({ label, hint, icon, run, active, testId }) => (
              <BarButton key={hint} label={label} hint={hint} active={active} onClick={run} testId={testId}>
                {icon}
              </BarButton>
            ))}
          <div className="menu-anchor" data-stage-menu>
            <BarButton
              label="Speed and settings"
              hint="< and >, right-click for the next speed"
              testId="speed-button"
              active={menu === 'speed'}
              aria-expanded={menu === 'speed'}
              onClick={() => onMenu(menu === 'speed' ? null : 'speed')}
              onContextMenu={(event) => {
                event.preventDefault();
                p.onCycleSpeed();
              }}
            >
              <Settings size={19} />
              <span className={`bar-badge num ${badge === '1×' ? 'is-quiet' : ''}`} data-testid="speed-badge">
                {badge}
              </span>
            </BarButton>
            {menu === 'speed' && (
              <Popover label="Speed and settings" onClose={close}>
                {p.speedMenu}
              </Popover>
            )}
          </div>
          {folds >= GOES.rare && (
            <div className="menu-anchor" data-stage-menu>
              <BarButton
                label="More"
                testId="more-button"
                active={menu === 'more'}
                aria-expanded={menu === 'more'}
                onClick={() => onMenu(menu === 'more' ? null : 'more')}
              >
                <MoreHorizontal size={21} />
              </BarButton>
              {menu === 'more' && (
                <Popover label="More" onClose={close}>
                  <div className="more-grid">
                    {more.map(({ label, icon, run }) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          close();
                          run();
                        }}
                      >
                        {icon}
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </Popover>
              )}
            </div>
          )}
          <BarButton
            label={p.fullscreen ? 'Leave fullscreen' : 'Fullscreen'}
            hint="F, pause there to draw"
            onClick={p.onFullscreen}
            testId="fullscreen-button"
          >
            {p.fullscreen ? <LeaveFullscreenIcon size={24} /> : <FullscreenIcon size={24} />}
          </BarButton>
        </div>
      </div>
    </div>
  );
};
