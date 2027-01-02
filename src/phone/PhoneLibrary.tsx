import React, { useEffect, useState } from 'react';
import { ChevronRight, Smartphone } from 'lucide-react';
import '../styles/phone.css';
import { formatDurationHuman } from '../utils/format';
import { ask, tell } from './bridge';
import { PhoneEntry, PhoneFolder, pictureOf } from './files';
import { PhoneShelf, shelvesOf } from './library';

/** On newer phones, the student can also show only some of his videos to the app. */
type Access = 'all' | 'some' | 'none';
const FIRST = 12;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The folders with videos on this phone. One tap makes a playlist of a folder. */
export const PhoneLibrary: React.FC<{ busy: boolean; onChoose: (folder: PhoneFolder) => void }> = ({ busy, onChoose }) => {
  const [shelves, setShelves] = useState<PhoneShelf[] | null>(null);
  const [state, setState] = useState<'asking' | 'locked' | 'denied' | 'reading' | 'ready' | 'broken'>('asking');
  const [all, setAll] = useState(false);
  const [isPart, setIsPart] = useState(false);

  const read = async (access: Access) => {
    setIsPart(access === 'some');
    setState('reading');
    try {
      setShelves(shelvesOf(await ask<PhoneEntry[]>('library')));
      setState('ready');
    } catch {
      setState('broken');
    }
  };
  const look = () => void ask<Access>('access').then((access) => (access === 'none' ? setState('locked') : read(access)));
  useEffect(look, []);
  const unlock = async () => {
    const access = await ask<Access>('askForLibrary');
    if (access === 'none') setState('denied');
    else await read(access);
  };

  if (state === 'asking') return null;
  if (state !== 'ready' || !shelves) {
    return (
      <div className="phone-ask">
        <Smartphone size={30} />
        <p>
          {state === 'denied'
            ? 'Android did not allow it. Open the settings of this app, tap Permissions, and allow your videos.'
            : state === 'broken'
              ? 'Your videos could not be read. Please try again.'
              : 'See all folders with videos on this phone. The videos stay where they are.'}
        </p>
        <button
          type="button"
          className="btn is-yellow"
          disabled={busy || state === 'reading'}
          onClick={() => (state === 'denied' ? tell('settings') : state === 'broken' ? look() : void unlock())}
        >
          {state === 'reading' ? 'Looking…' : state === 'denied' ? 'Open settings' : state === 'broken' ? 'Try again' : 'Show my videos'}
        </button>
      </div>
    );
  }
  return (
    <div className="phone-shelves">
      {isPart && (
        <p className="phone-part">
          You see only the videos that you have allowed.
          <button type="button" className="btn is-small" onClick={() => void unlock()}>
            Allow more
          </button>
        </p>
      )}
      {!isPart && shelves.length === 0 && <p className="phone-part">There are no videos on this phone yet.</p>}
      {shelves.slice(0, all ? undefined : FIRST).map((shelf) => (
        <button
          key={shelf.uri}
          type="button"
          className="phone-shelf"
          disabled={busy}
          onClick={() => onChoose(new PhoneFolder(shelf.uri, shelf.name))}
        >
          <img src={pictureOf(shelf.first)} alt="" loading="lazy" onError={(event) => (event.currentTarget.style.visibility = 'hidden')} />
          <span className="phone-shelf-text">
            <b>{shelf.name}</b>
            <span>
              {[shelf.chapters > 1 && count(shelf.chapters, 'chapter'), count(shelf.videos, 'video'), formatDurationHuman(shelf.seconds)]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {shelf.place && <small>{shelf.place}</small>}
          </span>
          <ChevronRight size={18} />
        </button>
      ))}
      {!all && shelves.length > FIRST && (
        <button type="button" className="btn" onClick={() => setAll(true)}>
          Show all {shelves.length} folders
        </button>
      )}
    </div>
  );
};
