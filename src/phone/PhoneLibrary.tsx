import React, { useEffect, useState } from 'react';
import { ChevronDown, Film, Plus, Smartphone } from 'lucide-react';
import { count } from '../components/dates';
import '../styles/phone.css';
import { formatDurationHuman } from '../utils/format';
import { ask, tell } from './bridge';
import { PhoneEntry, PhoneFolder, pictureOf } from './files';
import { PhoneShelf, shelvesOf } from './library';

/** On newer phones, the student can also show only some of his videos to the app. */
type Access = 'all' | 'some' | 'none';
const FIRST = 12;

interface Choosing {
  busy: boolean;
  onChoose: (folder: PhoneFolder) => void;
}

const Shelf: React.FC<Choosing & { shelf: PhoneShelf }> = ({ shelf, busy, onChoose }) => {
  const { uri, name, place, videos, seconds, first, chapters } = shelf;
  const [isOpen, setIsOpen] = useState(false);
  const about = [chapters.length > 0 && count(chapters.length, 'chapter'), count(videos, 'video'), formatDurationHuman(seconds)];
  return (
    <>
      <div className="phone-shelf">
        <button type="button" className="phone-shelf-add" disabled={busy} onClick={() => onChoose(new PhoneFolder(uri, name))}>
          <span className="phone-shelf-picture">
            <Film size={22} />
            <img src={pictureOf(first)} alt="" loading="lazy" onError={(event) => event.currentTarget.remove()} />
          </span>
          <span className="phone-shelf-text">
            <b>{name}</b>
            <span>{about.filter(Boolean).join(' · ')}</span>
            {place && <small>{place}</small>}
          </span>
          {chapters.length === 0 && <Plus size={18} />}
        </button>
        {chapters.length > 0 && (
          <button
            type="button"
            className="phone-shelf-more"
            aria-expanded={isOpen}
            aria-label={`Chapters of ${name}`}
            onClick={() => setIsOpen(!isOpen)}
          >
            <ChevronDown size={20} />
          </button>
        )}
      </div>
      {isOpen && (
        <div className="phone-chapters">
          {chapters.map((chapter) => (
            <Shelf key={chapter.uri} shelf={chapter} busy={busy} onChoose={onChoose} />
          ))}
        </div>
      )}
    </>
  );
};

/** The folders with videos on this phone. One tap makes a playlist of a folder. */
export const PhoneLibrary: React.FC<Choosing> = ({ busy, onChoose }) => {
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
        <Shelf key={shelf.uri} shelf={shelf} busy={busy} onChoose={onChoose} />
      ))}
      {!all && shelves.length > FIRST && (
        <button type="button" className="btn" onClick={() => setAll(true)}>
          Show all {shelves.length} folders
        </button>
      )}
    </div>
  );
};
