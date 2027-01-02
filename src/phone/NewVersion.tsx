import React, { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { closeNewer, newerThan, Newest } from './newer';
import { phoneStarted } from './start';

/** Nobody else tells the student that there is a newer app, unless it comes from the Play Store. */
export const NewVersion: React.FC = () => {
  const [newest, setNewest] = useState<Newest | null>(null);
  useEffect(() => {
    let isHere = true;
    void phoneStarted.then(async ({ code, fromStore }) => {
      const found = fromStore ? null : await newerThan(code);
      if (isHere) setNewest(found);
    });
    return () => {
      isHere = false;
    };
  }, []);
  if (!newest) return null;
  return (
    <div className="card phone-newer" role="status">
      <Sparkles size={20} />
      <p>
        <b>Version {newest.version} is ready.</b> Your playlists and notes stay.
      </p>
      <a className="btn is-small is-yellow" href={newest.address}>
        Get it
      </a>
      <button
        type="button"
        className="btn is-icon is-small"
        aria-label="Not now"
        onClick={() => {
          closeNewer(newest);
          setNewest(null);
        }}
      >
        <X size={16} />
      </button>
    </div>
  );
};

/** For a student who asks for help: which version is this? */
export const OwnVersion: React.FC = () => {
  const [version, setVersion] = useState('');
  useEffect(() => void phoneStarted.then((phone) => setVersion(phone.version)), []);
  return <>{version}</>;
};
