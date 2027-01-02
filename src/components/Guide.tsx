import React, { useState } from 'react';
import {
  BookOpen,
  Clapperboard,
  Database,
  FolderOpen,
  Gauge,
  GraduationCap,
  Heart,
  Keyboard,
  MonitorSmartphone,
  Orbit,
  Pencil,
  Smartphone,
  Trophy,
  Users,
} from 'lucide-react';
import { WEBSITE } from '../app/routes';
import { FILM, playLight } from '../app/film';
import { isApp } from '../phone/bridge';
import { SHORTCUTS } from '../player/shortcutList';
import { supportsFileSystemAccess } from '../lib/fsHandles';
import '../styles/guide.css';
import { PageHead } from './PageHead';

interface GuideProps {
  onGoHome: () => void;
  onOpenQuickMenu: () => void;
  /** The film about the app starts: a lecture in the small player pauses. */
  onFilm: () => void;
}

const IN_THE_APP: React.ReactNode[] = [
  'Turn your phone on its side, and the video fills the screen.',
  <>
    Leave the app while a lecture plays, and it goes on in a small window. Or switch on <b>Sound goes on with the screen off</b> in the settings of
    the player, and only listen. YouTube does not allow both.
  </>,
  <>
    In the YouTube app, tap <b>Share</b> and choose Smart Player Pro. The video or the whole playlist comes here.
  </>,
  <>
    A daily reminder: tap your photo on the home page, then <b>Home & theme</b>.
  </>,
  'Keep a finger on the icon of the app to see your last three playlists.',
];

const TOPICS: { title: string; icon: React.ReactNode; points: React.ReactNode[] }[] = [
  {
    title: 'Add your lectures',
    icon: <FolderOpen size={20} />,
    points: [
      <>
        Press <b>Add playlist</b> and pick a whole folder. The app only remembers where the videos are. It never copies or uploads them.
      </>,
      'Captions (.srt, .vtt) with the same name as the video are found by themselves.',
      'Did you move the folder or unplug the disk? Connect it again. Your progress and notes are still there.',
      <>
        <b>A whole YouTube playlist:</b> paste its link. When the teacher uploads new videos, press <b>Add</b> again: the app finds them.
      </>,
      <>
        YouTube plays in the best quality that the video has and your internet can carry. To save data, switch off <b>Best YouTube quality</b> in the
        settings of the player.
      </>,
    ],
  },
  {
    title: 'Speed',
    icon: <Gauge size={20} />,
    points: [
      'The speed stays where you set it: after a jump, after a pause, and in the next lecture.',
      <>
        <b>Smart Adaptive</b> looks and listens a little ahead. It is slower while the teacher writes, and faster when he looks at you or nobody
        speaks. Every change is soft.
      </>,
      'Hold Space, or keep a finger on the video, for 2×. Let go, and your speed is back.',
    ],
  },
  {
    title: 'Write on the video',
    icon: <Pencil size={20} />,
    points: [
      'Pause in fullscreen: the drawing tools come by themselves. On a phone, tap “Write on the video”.',
      'Hold Space and pull anything to make a copy of it. Tab writes text at the pointer.',
      'The green tick saves your picture for the PDF of this lecture and plays on.',
    ],
  },
  {
    title: 'Notebook',
    icon: <BookOpen size={20} />,
    points: [
      'Click anywhere and type. Enter goes to the next row. The video goes on in a small window.',
      <>
        Press <b>S</b>, pull a box over a part of the video, and press <b>Capture</b>. It waits in your notebook. Click its yellow time, and the video
        plays from there.
      </>,
      'Paste pictures with Ctrl + V, or drop them on the page. Scroll on at the end for a new page.',
      <>
        <b>Save & PDF</b> downloads the pages and saves them.{' '}
        {isApp
          ? 'Until then they are a draft, which is still there when you open the app again.'
          : 'Until then they are only a draft that is lost when you close the app.'}
      </>,
    ],
  },
  {
    title: 'Remember what you learn',
    icon: <GraduationCap size={20} />,
    points: [
      'Press B for a note at this second. A note can become a flashcard.',
      'Flashcards come back just before you forget them: after a day, then after more and more days.',
      'The planner spreads a playlist over the days until your exam.',
      'A day counts for your streak from 50 minutes of study.',
    ],
  },
  {
    title: 'Rank and quests',
    icon: <Trophy size={20} />,
    points: [
      <>
        Every lecture that you <b>really watch</b> raises your rating. From 80% on it counts. Jumping to the end or only ticking it off gives nothing.
      </>,
      <>
        Everybody starts at 0, and the first lectures bring the largest jumps. 21 ranks wait for you, from <b>Jigyasu</b> to <b>GOD</b>. They stand
        along one road through seven lands. A new rank fills its place with colours.
      </>,
      'Three quests every day, one boss every week. All quests open a surprise box, and a beaten boss gives a shield that saves your streak on a day off.',
      <>
        <b>Monk Mode:</b> no messages, no lists, only the lecture. A session without leaving gives double points.
      </>,
      'After 50 minutes in a row, all points count more: 1.5×, then 2×, then 3×.',
      'Spend your XP in the store. Send friends your code of the week, and compare. Your card of the week is a picture for your status.',
    ],
  },
  {
    title: 'Universe',
    icon: <Orbit size={20} />,
    points: [
      <>
        Press <b>Universe</b> on the home page. Every playlist is a constellation, and every lecture is a star with its number. Finished ones shine.
      </>,
      <>
        <b>Taara</b> sits on the star where you go on. After you finish lectures, she runs over the new stars the next time you look.
      </>,
      'The small moons are your notes, pictures and notebook pages. Click a star to open the lecture, or a moon to jump to that moment.',
    ],
  },
  {
    title: 'Watch together',
    icon: <Users size={20} />,
    points: [
      <>
        Press the button with the two people in the player, or <b>Watch together</b> in the menu. Open a room, and send the code to your friends.
      </>,
      'Each of you needs the same video: as a file, from YouTube, or from a link. Then Play, Pause, jumps and the speed work for all of you at the same second.',
      'Pause in fullscreen and draw: your friends see the line while it grows. In the end it is in the PDF of everybody.',
      <>
        First only you can press Play and Pause. Choose <b>Everybody</b> to share it. A guest can always stop alone, and comes back with Play.
      </>,
      'No helper can be reached, for example at school? Use “Invite with a text”.',
    ],
  },
  {
    title: 'Phone and tablet',
    icon: <Smartphone size={20} />,
    points: [
      ...(isApp ? IN_THE_APP : []),
      'Tap twice on the left or right side: 10 seconds back or forward.',
      'In fullscreen, move a finger up or down: brightness on the left, volume on the right.',
      'In the Notebook, one finger draws and two fingers move and zoom the page. After you use a pen, your hand on the screen does nothing.',
    ],
  },
  {
    title: 'Your data',
    icon: <Database size={20} />,
    points: [
      `Progress, notes, flashcards and plans are stored only in this ${isApp ? 'app' : 'browser'}. There is no account and no server.`,
      isApp
        ? 'Deleting the app deletes them too. So save a backup from time to time: Menu, then My progress.'
        : 'Deleting the website data of your browser deletes them too. So save a backup from time to time: Menu, then My progress.',
      isApp
        ? 'Did you use the website before? Save a backup there, send it to this phone, and open it here. Then choose your videos once more.'
        : 'A backup is also the way to a new computer or phone. The video files themselves are not in it.',
    ],
  },
];

const TellFriends: React.FC = () => {
  const [isCopied, setIsCopied] = useState(false);
  const share = async () => {
    if (typeof navigator.share === 'function') {
      await navigator.share({ title: 'Smart Video Player Pro', text: 'A free video player for students', url: WEBSITE }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(WEBSITE).then(
      () => setIsCopied(true),
      () => {}
    );
  };
  return (
    <section className="card card-pad guide-topic">
      <h2 className="card-title">
        <Heart size={20} /> Tell a friend
      </h2>
      <p>The front page shows with pictures what the app can do. It is free for everybody.</p>
      <div className="guide-buttons">
        <button type="button" className="btn is-yellow" onClick={() => void share()}>
          {isCopied ? 'Link copied' : 'Share the link'}
        </button>
        <a className="btn" href={`${isApp ? WEBSITE : import.meta.env.BASE_URL}?about`}>
          Front page
        </a>
      </div>
    </section>
  );
};

/** Chrome keeps a <video> and the whole page around it as long as there is something to load for it. */
const letGo = (film: HTMLVideoElement | null) => () => {
  film?.replaceChildren();
  film?.load();
};

/** It is loaded only when somebody presses play. Without internet there is nothing to show. */
const Film: React.FC<{ onPlay: () => void }> = ({ onPlay }) => {
  // The film is larger than the whole Android app, so it stays on the website
  const BASE_URL = isApp ? WEBSITE : import.meta.env.BASE_URL;
  const [isThere, setIsThere] = useState(() => navigator.onLine);
  if (!isThere) return null;
  return (
    <section className="card card-pad guide-film">
      <div className="guide-topic">
        <h2 className="card-title">
          <Clapperboard size={20} /> Every button in five minutes
        </h2>
        <p>You are the pilot. A play button with wings and Taara fly with you through the whole app, in 24 short missions.</p>
        <div className="guide-buttons">
          <a className="btn" href={BASE_URL + FILM.page} target="_blank" rel="noreferrer">
            All missions, with every word
          </a>
        </div>
      </div>
      {/* The keys belong to the film while it has the focus, not to the lecture */}
      <video
        ref={letGo}
        controls
        playsInline
        preload="none"
        width="1280"
        height="720"
        poster={`${BASE_URL}pictures/${FILM.picture}.webp`}
        aria-label="Film: every button in five minutes"
        onPlay={onPlay}
        onError={(event) => playLight(event.currentTarget, BASE_URL + FILM.file)}
        onKeyDown={(event) => event.stopPropagation()}
      >
        {FILM.sources.map((source, i) => (
          <source
            key={source.src}
            {...source}
            src={BASE_URL + source.src}
            onError={i === FILM.sources.length - 1 ? () => setIsThere(false) : undefined}
          />
        ))}
      </video>
    </section>
  );
};

/** What the app can do, in short, and every key. */
export const Guide: React.FC<GuideProps> = ({ onGoHome, onOpenQuickMenu, onFilm }) => (
  <>
    <PageHead title="Guide" about="How everything works, and all keys" onGoHome={onGoHome} onOpenQuickMenu={onOpenQuickMenu} />
    <div className="page-body">
      <Film onPlay={onFilm} />
      <div className="guide-topics">
        {TOPICS.map(({ title, icon, points }) => (
          <section key={title} className="card card-pad guide-topic">
            <h2 className="card-title">
              {icon} {title}
            </h2>
            <ul>
              {points.map((point, i) => (
                <li key={i}>{point}</li>
              ))}
            </ul>
          </section>
        ))}
        {!isApp && (
          <section className="card card-pad guide-topic is-browser">
            <h2 className="card-title">
              <MonitorSmartphone size={20} /> Which browser?
            </h2>
            {supportsFileSystemAccess() ? (
              <p>This browser can remember your folders. After a restart, one click is enough to connect them again.</p>
            ) : (
              <p>
                This browser cannot remember folders, so you choose the videos again after a restart. Your progress stays. Chrome, Edge and other
                Chromium browsers can remember them, on a computer and on newer Android phones.
              </p>
            )}
          </section>
        )}
        <TellFriends />
      </div>

      <section className="card card-pad">
        <h2 className="card-title">
          <Keyboard size={20} /> Keys
        </h2>
        <div className="guide-keys">
          {SHORTCUTS.map((group) => (
            <div key={group.title}>
              <h3>{group.title}</h3>
              <dl>
                {group.items.map((item) => (
                  <div key={item.keys.join() + item.does}>
                    <dt>
                      {item.keys.map((key, i) =>
                        key === '…' ? (
                          <span key={i}>…</span>
                        ) : (
                          <kbd key={i} className="kbd">
                            {key}
                          </kbd>
                        )
                      )}
                    </dt>
                    <dd>{item.does}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </section>
    </div>
  </>
);
