import React from 'react';
import { Download } from 'lucide-react';
import '../styles/windows.css';
import { Window } from './Window';

interface PwaInstallModalProps {
  canPrompt: boolean;
  isInstalled: boolean;
  onTriggerNativeInstall: () => void;
  onClose: () => void;
}

export const PwaInstallModal: React.FC<PwaInstallModalProps> = ({ canPrompt, isInstalled, onTriggerNativeInstall, onClose }) => (
  <Window title="Install the app" onClose={onClose}>
    <div className="import">
      {isInstalled ? (
        <p>The app is already installed. You are using it now.</p>
      ) : (
        <>
          <p>The app gets its own window and icon, and it opens without internet. Your playlists and progress stay the same.</p>
          {canPrompt ? (
            <button type="button" className="btn is-yellow" data-autofocus onClick={onTriggerNativeInstall}>
              <Download size={17} /> Install now
            </button>
          ) : (
            <dl className="steps">
              <dt>Computer: Chrome or Edge</dt>
              <dd>Click the install icon at the right end of the address bar.</dd>
              <dt>Android: Chrome</dt>
              <dd>Open the menu ⋮ and choose “Add to home screen”, then “Install”.</dd>
              <dt>iPhone and iPad: Safari</dt>
              <dd>Tap the Share button and choose “Add to Home Screen”.</dd>
            </dl>
          )}
        </>
      )}
    </div>
  </Window>
);
