import React, { useState } from 'react';
import { ArrowRight, Lock, ShieldCheck, Unlock } from 'lucide-react';
import { PlayerSettings, ThemeMode } from '../types/player';

interface LocalLoginScreenProps {
  settings: PlayerSettings;
  playlistCount: number;
  bookmarkCount: number;
  onSignIn: (displayName: string, studyGoal: string) => void;
  onSelectTheme: (theme: ThemeMode) => void;
  onResetLocalPin: () => void;
}

const THEMES: { id: ThemeMode; label: string }[] = [
  { id: 'obsidian', label: 'Obsidian' },
  { id: 'alabaster', label: 'Alabaster' },
  { id: 'neobrutalism', label: 'Neo' },
  { id: 'oled', label: 'OLED' },
];

export const LocalLoginScreen: React.FC<LocalLoginScreenProps> = ({
  settings,
  playlistCount,
  bookmarkCount,
  onSignIn,
  onSelectTheme,
  onResetLocalPin,
}) => {
  const [name, setName] = useState(settings.profile.displayName || '');
  const [goal, setGoal] = useState(settings.profile.studyGoal || '');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const requiresPin = Boolean(settings.profile.pinEnabled && settings.profile.pinCode);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (requiresPin && pinInput.trim() !== settings.profile.pinCode) {
      setPinError('Incorrect local PIN. Try again or reset local PIN below.');
      return;
    }
    setPinError(null);
    onSignIn(name.trim() || 'Learner', goal.trim() || 'Deep Focus Mode');
  };

  const initials = (name.trim() || settings.profile.displayName || 'L')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <div className="sp-login-screen">
      <div className="sp-login-card">
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 4 }}>
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTheme(t.id)}
                style={{
                  padding: '3px 7px',
                  fontSize: 10.5,
                  fontWeight: 700,
                  borderRadius: 6,
                  border: '1px solid',
                  borderColor: settings.theme === t.id ? 'var(--accent)' : 'var(--border-subtle)',
                  background: settings.theme === t.id ? 'var(--accent-soft)' : 'transparent',
                  color: settings.theme === t.id ? 'var(--accent-ink)' : 'var(--text-muted)',
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 4 }}>
          {settings.profile.avatarDataUrl ? (
            <img
              src={settings.profile.avatarDataUrl}
              alt={settings.profile.displayName}
              style={{ width: 58, height: 58, borderRadius: 999, objectFit: 'cover', border: '2px solid var(--accent)' }}
            />
          ) : (
            <div
              style={{
                width: 58,
                height: 58,
                borderRadius: 999,
                background: 'var(--accent)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 21,
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              {initials}
            </div>
          )}
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: 'var(--text-bright)' }}>
              {settings.hub.hubTitle || 'Smart Video Player Pro'}
            </h1>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              {playlistCount} playlist{playlistCount === 1 ? '' : 's'} · {bookmarkCount} saved note{bookmarkCount === 1 ? '' : 's'} on this device
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
            <span style={{ fontWeight: 700, color: 'var(--text-bright)' }}>Your Name</span>
            <input
              className="input-field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter your name"
              autoFocus={!requiresPin}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
            <span style={{ fontWeight: 700, color: 'var(--text-bright)' }}>Current Study Target</span>
            <input
              className="input-field"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="e.g. SSC CGL 2026, Full-Stack Mastery..."
            />
          </label>

          {requiresPin && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
              <span style={{ fontWeight: 700, color: 'var(--text-bright)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Lock size={13} color="var(--accent)" /> Enter Local PIN
              </span>
              <input
                className="input-field"
                type="password"
                inputMode="numeric"
                maxLength={6}
                style={{ fontFamily: 'monospace', letterSpacing: '0.28em', fontSize: 16 }}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setPinError(null);
                }}
                placeholder="••••"
                autoFocus
              />
            </label>
          )}

          {pinError && <div style={{ fontSize: 12, color: 'var(--danger)', fontWeight: 600 }}>{pinError}</div>}

          <button type="submit" className="btn-primary" style={{ height: 42, fontSize: 14, marginTop: 4 }}>
            {requiresPin ? <Unlock size={15} /> : <ArrowRight size={15} />}
            {requiresPin ? 'Unlock Local Studio' : 'Enter Studio'}
          </button>

          {requiresPin && (
            <button
              type="button"
              onClick={() => {
                onResetLocalPin();
                setPinInput('');
                setPinError(null);
              }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                fontSize: 11.5,
                textDecoration: 'underline',
                cursor: 'pointer',
              }}
            >
              Forgot local PIN? Remove PIN lock (keeps all courses &amp; notes)
            </button>
          )}
        </form>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 11.5,
            color: 'var(--text-muted)',
            paddingTop: 10,
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <ShieldCheck size={14} color="var(--success)" style={{ flexShrink: 0 }} />
          <span>100% on-device profile — no cloud registration or password servers required.</span>
        </div>
      </div>
    </div>
  );
};
