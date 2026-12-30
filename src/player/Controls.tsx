import React, { useCallback, useEffect } from 'react';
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

/** `room` is the order in which buttons move into the More menu when the player gets smaller. */
type Room = 'always' | 'small' | 'medium' | 'large' | 'narrow-only';

const BarButton: React.FC<
  { label: string; hint?: string; active?: boolean; room?: Room; testId?: string } & Pick<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    'onClick' | 'onContextMenu' | 'onDoubleClick' | 'children' | 'aria-expanded' | 'aria-pressed'
  >
> = ({ label, hint, active, room = 'always', testId, ...button }) => (
  <button
    type="button"
    className={`bar-btn room-${room} ${active ? 'is-active' : ''}`}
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

  const extras: { label: string; hint: string; icon: React.ReactNode; run: () => void; room: Room; active?: boolean; testId?: string }[] = [
    { label: 'Notebook', hint: 'endless pages', icon: <BookOpen size={19} />, run: p.onNotebook, room: 'medium', testId: 'enter-notebook-mode-btn' },
    { label: 'Write on the video', hint: 'pause in fullscreen', icon: <Pencil size={18} />, run: p.onWrite, room: 'large', testId: 'write-on-video' },
    { label: 'Write a note', hint: 'B', icon: <BookmarkIcon size={19} />, run: p.onQuickNote, room: 'medium' },
    { label: 'Cut for the notebook', hint: 'S', icon: <Crop size={19} />, run: p.onCut, room: 'medium', testId: 'cut-button' },
    {
      label: `Repeat: ${LOOP_NAMES[p.loopMode]}`,
      hint: 'off, lecture, playlist',
      icon: <LoopIcon size={19} />,
      run: p.onLoop,
      room: 'large',
      active: p.loopMode === 'single',
    },
    {
      label: 'Watch together',
      hint: 'with friends',
      icon: <Users size={19} />,
      run: p.onTogether,
      room: 'medium',
      active: p.isTogether,
      testId: 'together-button',
    },
    { label: 'Picture in picture', hint: 'I', icon: <PictureInPicture2 size={19} />, run: p.onPip, room: 'large' },
    {
      label: p.theater ? 'Default view' : 'Theater view',
      hint: 'T',
      icon: <RectangleHorizontal size={20} />,
      run: p.onTheater,
      room: 'large',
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
    <div className={`controls ${p.visible ? '' : 'is-hidden'}`} data-testid="player-controls">
      {p.timeline}
      <div className="controls-row">
        <div className="controls-group">
          <BarButton label={p.playing ? 'Pause' : 'Play'} hint="Space" onClick={p.onTogglePlay} testId="play-button">
            {p.playing ? <PauseIcon size={24} /> : <PlayIcon size={24} />}
          </BarButton>
          <BarButton label="Back 10 seconds" hint="J" room="small" onClick={() => p.onSeekBy(-10)}>
            <RotateCcw size={20} />
            <span className="bar-ten">10</span>
          </BarButton>
          <BarButton label="Forward 10 seconds" hint="L" room="small" onClick={() => p.onSeekBy(10)}>
            <RotateCw size={20} />
            <span className="bar-ten">10</span>
          </BarButton>
          <BarButton label="Previous lecture" hint="P" room="medium" onClick={p.onPrevious}>
            <PreviousIcon size={20} />
          </BarButton>
          <BarButton label="Next lecture" hint="N" room="small" onClick={p.onNext} testId="next-button">
            <NextIcon size={20} />
          </BarButton>
          {!p.volumeLocked && (
            <div className="volume room-medium">
              <BarButton label={silent ? 'Sound on' : 'Mute'} hint="M" onClick={p.onToggleMute}>
                <VolumeIcon size={20} />
              </BarButton>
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
          {extras.map(({ label, hint, icon, run, room, active, testId }) => (
            <BarButton key={hint} label={label} hint={hint} active={active} room={room} onClick={run} testId={testId}>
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
          <div className="menu-anchor room-narrow-only" data-stage-menu>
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
