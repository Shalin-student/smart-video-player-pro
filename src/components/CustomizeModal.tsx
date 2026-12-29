import React, { useEffect, useRef, useState } from 'react';
import {
  Lock,
  LogOut,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sliders,
  User,
  X,
} from 'lucide-react';
import { PlayerSettings, ThemeMode } from '../types/player';
import { DEFAULT_HUB_CUSTOMIZATION } from '../lib/storage';
import { compressImageFileToDataUrl } from '../utils/format';
import { ProSelect } from './ProSelect';

interface CustomizeModalProps {
  initialTab?: 'hub' | 'profile';
  settings: PlayerSettings;
  hasStressDemos?: boolean;
  onUpdateSettings: (updater: (prev: PlayerSettings) => PlayerSettings) => void;
  onOpenSignInScreen: () => void;
  onLoadStress50Videos?: () => void;
  onLoadStress50Playlists?: () => void;
  onClearStressDemos?: () => void;
  onClose: () => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'info') => void;
}

const THEME_SWATCHES: { id: ThemeMode; label: string; desc: string; colors: [string, string, string] }[] = [
  { id: 'neobrutalism', label: 'Neobrutalism', desc: 'Default · Bold electric blocks', colors: ['#f5f0e4', '#4452ff', '#ffe033'] },
  { id: 'obsidian', label: 'Studio Obsidian', desc: 'Cinema dark glass', colors: ['#0c0d10', '#6366f1', '#f59e0b'] },
  { id: 'alabaster', label: 'Swiss Alabaster', desc: 'Crisp editorial light', colors: ['#f7f7f5', '#2563eb', '#0f172a'] },
  { id: 'oled', label: 'Midnight OLED', desc: 'Pure #000 black', colors: ['#000000', '#38bdf8', '#34d399'] },
];

export const CustomizeModal: React.FC<CustomizeModalProps> = ({
  initialTab = 'hub',
  settings,
  hasStressDemos = false,
  onUpdateSettings,
  onOpenSignInScreen,
  onLoadStress50Videos,
  onLoadStress50Playlists,
  onClearStressDemos,
  onClose,
  onNotify,
}) => {
  const [tab, setTab] = useState<'hub' | 'profile'>(initialTab);
  const [pinDraft, setPinDraft] = useState(settings.profile.pinCode ?? '');
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const dataUrl = await compressImageFileToDataUrl(file, 220, 0.84);
    if (!dataUrl) {
      onNotify('Could not read avatar image', 'info');
      return;
    }
    onUpdateSettings((prev) => ({
      ...prev,
      profile: { ...prev.profile, avatarDataUrl: dataUrl },
    }));
    onNotify('Updated profile photo!', 'success');
  };

  const initials = (settings.profile.displayName || 'L')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 620, padding: 22 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Customize Studio & Local Profile"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Sliders size={18} color="var(--accent)" />
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--text-bright)' }}>
              Customize Studio &amp; Profile
            </h2>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>

        {/* Clean 2-Tab Switcher */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
          <button
            className={tab === 'hub' ? 'btn-primary' : 'btn-secondary'}
            style={{ flex: 1, height: 36, fontSize: 12.5 }}
            onClick={() => setTab('hub')}
          >
            <Palette size={14} /> Home Hub &amp; Theme
          </button>
          <button
            className={tab === 'profile' ? 'btn-primary' : 'btn-secondary'}
            style={{ flex: 1, height: 36, fontSize: 12.5 }}
            onClick={() => setTab('profile')}
          >
            <User size={14} /> Local Profile &amp; Sign-In
          </button>
        </div>

        {tab === 'hub' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
              <span style={{ fontWeight: 800, color: 'var(--text-bright)' }}>Home Heading</span>
              <input
                className="input-field"
                value={settings.hub.hubTitle}
                onChange={(e) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    hub: { ...prev.hub, hubTitle: e.target.value },
                  }))
                }
                placeholder="MY PLAYLISTS"
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 800, color: 'var(--text-bright)' }}>Home Subtitle</span>
                <button
                  type="button"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent)',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                  onClick={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      hub: {
                        ...prev.hub,
                        hubTitle: DEFAULT_HUB_CUSTOMIZATION.hubTitle,
                        hubSubtitle: DEFAULT_HUB_CUSTOMIZATION.hubSubtitle,
                      },
                    }))
                  }
                >
                  Reset default text
                </button>
              </div>
              <textarea
                className="input-field"
                rows={2}
                style={{ minHeight: 54, padding: '8px 10px', resize: 'vertical', lineHeight: 1.45 }}
                value={settings.hub.hubSubtitle}
                onChange={(e) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    hub: { ...prev.hub, hubSubtitle: e.target.value },
                  }))
                }
                placeholder={DEFAULT_HUB_CUSTOMIZATION.hubSubtitle}
              />
            </label>

            {/* Theme Picker */}
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text-bright)', marginBottom: 8 }}>
                Theme
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                {THEME_SWATCHES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`theme-swatch-btn ${settings.theme === t.id ? 'active' : ''}`}
                    style={{ justifyContent: 'space-between', padding: '10px 12px' }}
                    onClick={() => {
                      onUpdateSettings((prev) => ({ ...prev, theme: t.id }));
                      onNotify(`Switched theme to ${t.label}`, 'info');
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                      <span className="theme-swatch-dots">
                        {t.colors.map((c, i) => (
                          <span key={i} style={{ background: c }} />
                        ))}
                      </span>
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700 }}>{t.label}</div>
                        <div style={{ fontSize: 10.5, opacity: 0.72, fontWeight: 500 }}>{t.desc}</div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Simple Card Size & Daily Goal */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
                <span style={{ fontWeight: 800, color: 'var(--text-bright)' }}>Card Layout</span>
                <ProSelect
                  value={settings.hub.cardDensity}
                  onChange={(v) =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      hub: { ...prev.hub, cardDensity: v as 'comfortable' | 'compact' },
                    }))
                  }
                  ariaLabel="Card Layout"
                  options={[
                    { value: 'comfortable', label: 'Standard', badge: '3–4 cards' },
                    { value: 'compact', label: 'Compact', badge: '4–5 cards' },
                  ]}
                />
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
                <span style={{ fontWeight: 800, color: 'var(--text-bright)' }}>Daily Goal (minutes — custom)</span>
                <input
                  type="number"
                  min={5}
                  max={1440}
                  className="input-field"
                  value={settings.dailyGoalMinutes}
                  onChange={(e) => {
                    const raw = Number(e.target.value);
                    if (Number.isFinite(raw)) {
                      onUpdateSettings((prev) => ({
                        ...prev,
                        dailyGoalMinutes: Math.max(5, Math.min(1440, Math.round(raw))),
                      }));
                    }
                  }}
                />
              </label>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={settings.hub.showContinueBanner}
                onChange={(e) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    hub: { ...prev.hub, showContinueBanner: e.target.checked },
                  }))
                }
              />
              Show Continue Studying bar at top
            </label>

            {/* 1-Click 50-Video & 50-Playlist No-Copyright Stress Test Loader */}
            {(onLoadStress50Videos || onLoadStress50Playlists) && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 11,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-bright)' }}>
                  Library Stress Test (Copyright-Free Local Demos)
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {onLoadStress50Videos && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ height: 32, fontSize: 12 }}
                      onClick={() => {
                        onLoadStress50Videos();
                        onClose();
                      }}
                    >
                      + Add 50-Video Playlist
                    </button>
                  )}
                  {onLoadStress50Playlists && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ height: 32, fontSize: 12 }}
                      onClick={() => {
                        onLoadStress50Playlists();
                        onClose();
                      }}
                    >
                      + Add 50 Demo Playlists
                    </button>
                  )}
                  {hasStressDemos && onClearStressDemos && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ height: 32, fontSize: 12, color: 'var(--danger)', borderColor: 'var(--danger)' }}
                      onClick={() => {
                        onClearStressDemos();
                        onClose();
                      }}
                    >
                      Remove Stress Demos
                    </button>
                  )}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6 }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ height: 34, fontSize: 12 }}
                onClick={() => {
                  onUpdateSettings((prev) => ({ ...prev, hub: DEFAULT_HUB_CUSTOMIZATION }));
                  onNotify('Restored default Home Hub titles & layout', 'info');
                }}
              >
                <RotateCcw size={13} /> Reset Hub Defaults
              </button>
              <button type="button" className="btn-primary" style={{ height: 34 }} onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Clickable Photo Avatar + Name (click photo directly to upload!) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 14, background: 'var(--bg-subtle)', borderRadius: 12, border: '1px solid var(--border-subtle)' }}>
              <button
                type="button"
                className="sp-avatar-upload-trigger"
                onClick={() => avatarInputRef.current?.click()}
                title="Click photo to change profile picture"
                aria-label="Click to upload profile photo"
              >
                {settings.profile.avatarDataUrl ? (
                  <img
                    src={settings.profile.avatarDataUrl}
                    alt={settings.profile.displayName}
                    style={{ width: '100%', height: '100%', borderRadius: 999, objectFit: 'cover' }}
                  />
                ) : (
                  <span style={{ fontSize: 24, fontWeight: 900, color: '#fff' }}>{initials}</span>
                )}
                <span className="sp-avatar-upload-hint">EDIT</span>
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: 'none' }}
                onChange={(e) => {
                  handleAvatarUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                  <span style={{ fontWeight: 800, color: 'var(--text-bright)' }}>Your Name</span>
                  <input
                    className="input-field"
                    value={settings.profile.displayName}
                    onChange={(e) =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        profile: { ...prev.profile, displayName: e.target.value },
                      }))
                    }
                    placeholder="e.g. Shalin"
                  />
                </label>
                {settings.profile.avatarDataUrl && (
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 26, fontSize: 11, alignSelf: 'flex-start' }}
                    onClick={() =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        profile: { ...prev.profile, avatarDataUrl: undefined },
                      }))
                    }
                  >
                    Remove Photo
                  </button>
                )}
              </div>
            </div>

            {/* Optional Local 4-Digit PIN Lock Screen */}
            <div style={{ padding: 12, borderRadius: 11, background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 9 }}>
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Lock size={14} color="var(--accent)" /> Local PIN Lock Screen on Shared Devices
                </span>
                <input
                  type="checkbox"
                  checked={settings.profile.pinEnabled}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    onUpdateSettings((prev) => ({
                      ...prev,
                      profile: {
                        ...prev.profile,
                        pinEnabled: enabled,
                        pinCode: enabled ? pinDraft || prev.profile.pinCode || '1234' : prev.profile.pinCode,
                      },
                    }));
                    if (enabled && !pinDraft && !settings.profile.pinCode) {
                      setPinDraft('1234');
                    }
                  }}
                />
              </label>
              {settings.profile.pinEnabled && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    className="input-field"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    style={{ maxWidth: 160, fontFamily: 'monospace', letterSpacing: '0.25em' }}
                    value={pinDraft}
                    onChange={(e) => {
                      const clean = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setPinDraft(clean);
                      if (clean.length >= 4) {
                        onUpdateSettings((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, pinCode: clean },
                        }));
                      }
                    }}
                    placeholder="4-digit PIN"
                  />
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    4–6 digits (saved locally on this device)
                  </span>
                </div>
              )}
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={13} color="var(--success)" />
                Local on-device profile — zero cloud accounts or remote servers. Download a backup anytime in See My Progress → Storage. Your PIN and photo are never included.
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingTop: 4 }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ height: 34, fontSize: 12 }}
                onClick={() => {
                  onClose();
                  onOpenSignInScreen();
                }}
              >
                <LogOut size={13} /> Open Sign-In / Lock Screen
              </button>
              <button type="button" className="btn-primary" style={{ height: 34 }} onClick={onClose}>
                Save Profile
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
