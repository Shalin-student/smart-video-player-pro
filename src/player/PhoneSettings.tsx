import React from 'react';
import { ArrowLeft, Captions, ChevronRight, Gauge, ListVideo, Repeat, Repeat1 } from 'lucide-react';
import { SwitchRow } from '../components/SwitchRow';
import { LoopMode } from '../types/player';
import { AdaptiveDriver } from './adaptive/AdaptiveDriver';
import { StageMenu } from './Controls';
import { SpeedController } from './speed/SpeedController';
import { formatSpeed, useSpeed } from './speed/useSpeed';
import { AdaptiveSwitch, PlayerToggle, SpeedPicker } from './SpeedMenu';

export interface PhoneAction {
  label: string;
  icon: React.ReactNode;
  run: () => void;
}

interface PhoneSettingsProps {
  page: StageMenu;
  speed: SpeedController;
  adaptive: AdaptiveDriver;
  adaptiveOn: boolean;
  isYouTube: boolean;
  captions: string;
  loopMode: LoopMode;
  autoPlay: PlayerToggle;
  toggles: PlayerToggle[];
  actions: PhoneAction[];
  captionMenu: React.ReactNode;
  monkSwitch: React.ReactNode;
  onPage: (page: StageMenu) => void;
  onPick: (rate: number) => void;
  onAdaptive: (on: boolean) => void;
  onLoop: () => void;
}

const REPEATS: Record<LoopMode, string> = { off: 'Off', single: 'This lecture', playlist: 'Playlist', ab: 'A to B' };

const Row: React.FC<{ icon: React.ReactNode; label: string; value: string; more?: boolean; onClick: () => void }> = ({
  icon,
  label,
  value,
  more,
  onClick,
}) => (
  <button type="button" className="sheet-row" onClick={onClick}>
    {icon}
    <span className="sheet-row-label">{label}</span>
    <span className="sheet-row-value">{value}</span>
    {more && <ChevronRight size={18} />}
  </button>
);

/** Settings of the player on a phone. They come up from the bottom edge: the most used ones first. */
export const PhoneSettings: React.FC<PhoneSettingsProps> = (p) => {
  const manual = useSpeed(p.speed, (s) => s.manual);
  if (p.page !== 'more') {
    return (
      <>
        <button type="button" className="btn is-small sheet-back-button" onClick={() => p.onPage('more')}>
          <ArrowLeft size={17} /> Settings
        </button>
        {p.page === 'captions' ? (
          p.captionMenu
        ) : (
          <SpeedPicker
            speed={p.speed}
            adaptive={p.adaptive}
            adaptiveOn={p.adaptiveOn}
            isYouTube={p.isYouTube}
            onPick={p.onPick}
            onAdaptive={p.onAdaptive}
          />
        )}
      </>
    );
  }
  return (
    <>
      <div className="popover-head">
        <span>Settings</span>
      </div>
      <div className="sheet-rows">
        <Row icon={<Gauge size={20} />} label="Speed" value={p.adaptiveOn ? 'Auto' : formatSpeed(manual)} more onClick={() => p.onPage('speed')} />
        <AdaptiveSwitch adaptive={p.adaptive} on={p.adaptiveOn} onChange={p.onAdaptive} />
        <Row icon={<Captions size={20} />} label="Captions" value={p.captions} more onClick={() => p.onPage('captions')} />
        <SwitchRow
          {...p.autoPlay}
          label={
            <>
              <ListVideo size={20} /> {p.autoPlay.label}
            </>
          }
        />
        <Row
          icon={p.loopMode === 'single' ? <Repeat1 size={20} /> : <Repeat size={20} />}
          label="Repeat"
          value={REPEATS[p.loopMode]}
          onClick={p.onLoop}
        />
      </div>
      <div className="more-grid">
        {p.actions.map(({ label, icon, run }) => (
          <button key={label} type="button" onClick={run}>
            {icon}
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="sheet-rows">
        {p.monkSwitch}
        {p.toggles.map((toggle) => (
          <SwitchRow key={toggle.label} {...toggle} />
        ))}
      </div>
    </>
  );
};
