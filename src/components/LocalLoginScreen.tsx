import React, { useState } from 'react';
import { ArrowRight, Lock, Unlock } from 'lucide-react';
import '../styles/windows.css';
import { PlayerSettings } from '../types/player';

interface LocalLoginScreenProps {
  settings: PlayerSettings;
  onSignIn: (displayName: string, studyGoal: string) => void;
  onResetLocalPin: () => void;
}

/** The lock screen. It keeps other people of the same computer out of your notes; it is not encryption. */
export const LocalLoginScreen: React.FC<LocalLoginScreenProps> = ({ settings, onSignIn, onResetLocalPin }) => {
  const { profile, hub } = settings;
  const [name, setName] = useState(profile.displayName);
  const [goal, setGoal] = useState(profile.studyGoal);
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(false);
  const needsPin = Boolean(profile.pinEnabled && profile.pinCode);

  return (
    <main className="lock">
      <form
        className="card card-pad import"
        onSubmit={(event) => {
          event.preventDefault();
          if (needsPin && pin !== profile.pinCode) {
            setWrong(true);
            setPin('');
            return;
          }
          onSignIn(name.trim() || 'Student', goal.trim());
        }}
      >
        <div className="profile-row">
          <span className="profile-photo">
            {profile.avatarDataUrl ? <img src={profile.avatarDataUrl} alt="" /> : <span>{(profile.displayName || 'S')[0].toUpperCase()}</span>}
          </span>
          <h1>{hub.hubTitle || 'Smart Video Player Pro'}</h1>
        </div>
        {needsPin ? (
          <label className="field-label">
            <span>
              <Lock size={14} /> PIN
            </span>
            <input
              className="field num is-pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              maxLength={6}
              value={pin}
              onChange={(event) => {
                setPin(event.target.value.replace(/\D/g, ''));
                setWrong(false);
              }}
            />
          </label>
        ) : (
          <>
            <label className="field-label">
              Your name
              <input className="field" autoFocus value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="field-label">
              What are you studying for?
              <input className="field" value={goal} placeholder="SSC CGL 2027" onChange={(event) => setGoal(event.target.value)} />
            </label>
          </>
        )}
        {wrong && (
          <p className="problem" role="alert">
            This PIN is not right. Please try again.
          </p>
        )}
        <button type="submit" className="btn is-yellow">
          {needsPin ? <Unlock size={17} /> : <ArrowRight size={17} />} {needsPin ? 'Unlock' : 'Start studying'}
        </button>
        {needsPin && (
          <button type="button" className="btn is-flat is-small" onClick={onResetLocalPin}>
            Forgot the PIN? Remove it. Your playlists and notes stay.
          </button>
        )}
      </form>
    </main>
  );
};
