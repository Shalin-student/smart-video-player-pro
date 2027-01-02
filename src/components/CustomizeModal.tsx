import React, { useRef, useState } from 'react';
import { Camera, Lock, Palette, ShieldCheck, Trash2, User } from 'lucide-react';
import { THEMES } from '../app/QuickMenu';
import { DEFAULT_HUB_CUSTOMIZATION } from '../lib/storage';
import '../styles/windows.css';
import { HubCustomization, PlayerSettings, StudioProfile } from '../types/player';
import { compressImageFileToDataUrl } from '../utils/format';
import { isApp } from '../phone/bridge';
import { DailyReminder } from '../phone/DailyReminder';
import { SwitchRow } from './SwitchRow';
import { Window } from './Window';

interface CustomizeModalProps {
  initialTab: 'hub' | 'profile';
  settings: PlayerSettings;
  /** Demo playlists that an older version added. */
  hasDemos: boolean;
  onUpdateSettings: (updater: (prev: PlayerSettings) => PlayerSettings) => void;
  onOpenSignInScreen: () => void;
  onClearDemos: () => void;
  onClose: () => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'info') => void;
}

const ABOUT: Record<string, string> = { neobrutalism: 'Bold blocks', obsidian: 'Dark', alabaster: 'Light and calm', oled: 'Pure black' };

export const CustomizeModal: React.FC<CustomizeModalProps> = (p) => {
  const { settings, onUpdateSettings, onNotify, onClose } = p;
  const { hub, profile } = settings;
  const [tab, setTab] = useState(p.initialTab);
  const [pin, setPin] = useState(profile.pinCode ?? '');
  const [goal, setGoal] = useState(String(settings.dailyGoalMinutes));
  const photo = useRef<HTMLInputElement | null>(null);
  const setHub = (patch: Partial<HubCustomization>) => onUpdateSettings((s) => ({ ...s, hub: { ...s.hub, ...patch } }));
  const setProfile = (patch: Partial<StudioProfile>) => onUpdateSettings((s) => ({ ...s, profile: { ...s.profile, ...patch } }));

  const usePhoto = async (file: File | undefined) => {
    const avatarDataUrl = file?.type.startsWith('image/') ? await compressImageFileToDataUrl(file, 220, 0.84) : null;
    if (avatarDataUrl) setProfile({ avatarDataUrl });
    else if (file) onNotify('This picture could not be opened. Try a JPG or PNG.', 'info');
  };

  return (
    <Window title="Customize" onClose={onClose}>
      <div className="import">
        <div className="segment is-full" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'hub'} onClick={() => setTab('hub')}>
            <Palette size={16} /> Home &amp; theme
          </button>
          <button type="button" role="tab" aria-selected={tab === 'profile'} onClick={() => setTab('profile')}>
            <User size={16} /> Profile
          </button>
        </div>

        {tab === 'hub' && (
          <>
            <div className="field-label">
              Theme
              <div className="theme-grid">
                {THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    aria-pressed={settings.theme === theme.id}
                    onClick={() => onUpdateSettings((s) => ({ ...s, theme: theme.id }))}
                  >
                    <span className="swatches">
                      {theme.swatches.map((color) => (
                        <span key={color} style={{ background: color }} />
                      ))}
                    </span>
                    <span>
                      <b>{theme.label}</b>
                      <small>{ABOUT[theme.id]}</small>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <label className="field-label">
              Title of the Home screen
              <input
                className="field"
                value={hub.hubTitle}
                placeholder={DEFAULT_HUB_CUSTOMIZATION.hubTitle}
                onChange={(event) => setHub({ hubTitle: event.target.value })}
              />
            </label>
            <label className="field-label">
              Text below the title
              <input
                className="field"
                value={hub.hubSubtitle}
                placeholder={DEFAULT_HUB_CUSTOMIZATION.hubSubtitle}
                onChange={(event) => setHub({ hubSubtitle: event.target.value })}
              />
            </label>
            <div className="import-two">
              <label className="field-label">
                Daily goal (minutes)
                <input
                  className="field"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={goal}
                  onChange={(event) => {
                    setGoal(event.target.value);
                    const minutes = Math.round(Number(event.target.value));
                    if (minutes >= 1) onUpdateSettings((s) => ({ ...s, dailyGoalMinutes: minutes }));
                  }}
                />
              </label>
              <div className="field-label">
                Playlist cards
                <div className="segment is-full">
                  <button type="button" aria-pressed={hub.cardDensity === 'comfortable'} onClick={() => setHub({ cardDensity: 'comfortable' })}>
                    Large
                  </button>
                  <button type="button" aria-pressed={hub.cardDensity === 'compact'} onClick={() => setHub({ cardDensity: 'compact' })}>
                    Small
                  </button>
                </div>
              </div>
            </div>
            {isApp && <DailyReminder onNotify={onNotify} />}
            <SwitchRow
              label="Show “Continue” on the Home screen"
              on={hub.showContinueBanner}
              onChange={(showContinueBanner) => setHub({ showContinueBanner })}
            />
            <div className="btn-row">
              <button type="button" className="btn is-small" onClick={() => onUpdateSettings((s) => ({ ...s, hub: DEFAULT_HUB_CUSTOMIZATION }))}>
                Use the standard texts
              </button>
              {p.hasDemos && (
                <button
                  type="button"
                  className="btn is-small"
                  onClick={() => {
                    p.onClearDemos();
                    onClose();
                  }}
                >
                  Remove the demo playlists
                </button>
              )}
            </div>
          </>
        )}

        {tab === 'profile' && (
          <>
            <div className="profile-row">
              <button type="button" className="profile-photo" onClick={() => photo.current?.click()} aria-label="Choose a photo">
                {profile.avatarDataUrl ? <img src={profile.avatarDataUrl} alt="" /> : <span>{(profile.displayName || 'L')[0].toUpperCase()}</span>}
                <Camera size={16} />
              </button>
              <input
                ref={photo}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                  void usePhoto(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              <label className="field-label">
                Your name
                <input className="field" value={profile.displayName} onChange={(event) => setProfile({ displayName: event.target.value })} />
              </label>
              {profile.avatarDataUrl && (
                <button type="button" className="btn is-icon" aria-label="Remove the photo" onClick={() => setProfile({ avatarDataUrl: undefined })}>
                  <Trash2 size={16} />
                </button>
              )}
            </div>
            <label className="field-label">
              What are you studying for?
              <input
                className="field"
                value={profile.studyGoal}
                placeholder="SSC CGL 2027"
                onChange={(event) => setProfile({ studyGoal: event.target.value })}
              />
            </label>
            <SwitchRow
              label={
                <>
                  <Lock size={16} /> Ask for a PIN when the app opens
                </>
              }
              on={profile.pinEnabled}
              onChange={(on) => setProfile({ pinEnabled: on && pin.length >= 4, pinCode: pin || undefined })}
            />
            <label className="field-label">
              PIN (4 to 6 digits)
              <input
                className="field num"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                value={pin}
                onChange={(event) => {
                  const next = event.target.value.replace(/\D/g, '');
                  setPin(next);
                  // Too short: no lock, so nobody is locked out by half a PIN
                  setProfile({ pinCode: next || undefined, pinEnabled: profile.pinEnabled && next.length >= 4 });
                }}
              />
            </label>
            <p className="import-safe">
              <ShieldCheck size={17} /> Everything stays on this device. The PIN only stops curious eyes, it does not encrypt your data.
            </p>
            {profile.pinEnabled && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onClose();
                  p.onOpenSignInScreen();
                }}
              >
                <Lock size={16} /> Lock now
              </button>
            )}
          </>
        )}
      </div>
    </Window>
  );
};
