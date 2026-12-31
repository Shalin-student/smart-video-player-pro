import React from 'react';
import { Maker } from '../src/components/maker/Maker';
import { ERAS, RANKS } from '../src/game/ranks';
import { ChapterId, CHAPTERS, clock } from './chapters';
import { CODE, QUESTIONS } from './facts';
import { HOUR } from './hour';
import { FILM } from './film';
import { Foot, Play, Shot, Top } from './parts';
import { Board, ClassRoom, HourStrip, Pair } from './scenes';

/*
 * The front page. It is a lecture itself: every part is a chapter with a time, and the bar at the bottom plays the page.
 * It is written into index.html when the app is built, so it is there before any script runs.
 */

const startOf = (id: ChapterId) =>
  CHAPTERS.slice(
    0,
    CHAPTERS.findIndex((chapter) => chapter.id === id)
  ).reduce((sum, { seconds }) => sum + seconds, 0);

const Chapter: React.FC<{ id: ChapterId; title: React.ReactNode; className?: string; children: React.ReactNode }> = ({
  id,
  title,
  className,
  children,
}) => (
  <section id={id} className={`w-chapter w-${id} ${className ?? ''}`}>
    <div className="w-in">
      <p className="w-time">
        <span>{clock(startOf(id))}</span> {CHAPTERS.find((chapter) => chapter.id === id)!.name}
      </p>
      <h2>{title}</h2>
      {children}
    </div>
  </section>
);

const minutes = (kind: (typeof HOUR)[number][0]) => HOUR.filter(([what]) => what === kind).reduce((sum, [, length]) => sum + length, 0);
const played = Math.round(HOUR.reduce((sum, [, length, speed]) => sum + length / speed, 0));

const SMALL_THINGS: [string, string][] = [
  ['Hold Space for 2×', 'Let go, and your own speed is back.'],
  ['0.25× to 4×', 'The voice stays natural, and the speed stays where you set it.'],
  ['Captions', 'SRT and VTT files find their lecture by themselves, in several languages.'],
  ['Flashcards', 'One click makes a card from a note. It comes back just before you would forget it.'],
  ['Study plan', 'Spreads a playlist over the days until your exam. Missed days move with one click.'],
  ['Repeat a part', 'From A to B, as often as you need. Save it as a clip.'],
  ['Clear board', 'Brightness, contrast, zoom and mirror for bad recordings.'],
  ['Louder teacher', 'Up to 300 % volume, an equalizer, and the same sound in both ears.'],
  ['Monk Mode', 'Hides everything but the lecture, and gives double points.'],
  ['Study timer', 'Stops the video when it is time for a break.'],
  ['PDF', 'Your drawings and notes as a file to print or to send.'],
  ['Backup', 'Everything in one file. A restore can be undone.'],
  ['Four looks', 'Loud colours, soft light, soft dark, or black for OLED screens.'],
  ['All by keyboard', 'More than thirty keys, and Ctrl + K finds every lecture, note and command.'],
];

/** On the road, all ranks from the first to the last. */
const Road: React.FC<{ badge: (id: string) => string }> = ({ badge }) => (
  <ol className="w-road" tabIndex={0} aria-label="The 21 ranks, from Jigyasu to GOD">
    {RANKS.map((rank, i) => (
      <li key={rank.id} style={{ '--rank': rank.color } as React.CSSProperties} className={i % 2 ? 'is-low' : ''}>
        <img src={badge(rank.id)} width="184" height="184" alt="" loading="lazy" decoding="async" />
        <b>{rank.name}</b>
        <span lang="hi">{rank.hindi}</span>
        <small>{rank.about}</small>
        {(i === 0 || RANKS[i - 1].era !== rank.era) && <em>{ERAS[rank.era].name}</em>}
      </li>
    ))}
  </ol>
);

interface LandingProps {
  /** Where the app is on its website. */
  base: string;
  files: string;
  badge: (id: string) => string;
  photo: string;
  portrait: string;
  /** The other public pages. */
  pages: [address: string, name: string][];
}
export const Landing: React.FC<LandingProps> = ({ base, files, badge, photo, portrait, pages }) => {
  const total = CHAPTERS.reduce((sum, { seconds }) => sum + seconds, 0);
  return (
    <div id="welcome" className="w">
      <a className="w-skip" href="#main">
        Skip to the text
      </a>
      <Top
        base={base}
        files={files}
        label="This page"
        appAddress="#home"
        links={[
          ['#speed', 'Smart speed'],
          ['#draw', 'Draw'],
          ['#way', 'Ranks'],
          ['#questions', 'Questions'],
          [`${base}guide/`, 'Guide'],
        ]}
      />

      <main id="main">
        <section id="start" className="w-chapter w-start">
          <div className="w-in">
            <div className="w-hello">
              <p className="w-tag">Free · Private · Works offline</p>
              <h1>
                The video player that <mark>studies</mark> with you
              </h1>
              <p className="w-lead">
                Open your own lecture files or a whole YouTube playlist. It slows down when your teacher writes, speeds up when nothing happens, and
                keeps your drawings, notes and flashcards at the right second.
              </p>
              <div className="w-go">
                <a className="w-btn is-yellow is-big" href="#home" data-open>
                  <Play /> Open the app
                </a>
                <button type="button" className="w-btn is-big" data-play hidden>
                  Play this page <span className="w-mono">{clock(total)}</span>
                </button>
                <noscript>
                  <style>{'.w-go [data-play]{display:none!important}'}</style>
                </noscript>
              </div>
              <p className="w-no">
                No account, no upload, nothing to install. <a href={`${base}film/`}>Watch the film ({clock(FILM.seconds)})</a>
              </p>
            </div>
            <figure className="w-stage">
              <ClassRoom />
              <figcaption>
                <span className="w-a">He writes</span>
                <span className="w-b">He explains</span>
                <span className="w-c">Chai break</span>
              </figcaption>
            </figure>
          </div>
        </section>

        <Chapter id="speed" title="It listens to your teacher.">
          <p>
            One speed for a whole lecture is always wrong: too fast while he writes, too slow while he looks for his chalk. <b>Smart Adaptive</b>{' '}
            looks and listens ahead in the file, so the right speed is there before the next word begins. It changes so softly that you never notice.
          </p>
          <div className="w-hour" data-hour>
            <p className="w-now" aria-hidden="true">
              <b data-hour-speed>1.5×</b> <span data-hour-what>He explains</span>
            </p>
            <HourStrip />
            <i data-hour-head />
          </div>
          <ul className="w-keys">
            <li className="is-write">
              <b>1.0 to 1.2×</b> while he writes on the board
            </li>
            <li className="is-talk">
              <b>1.25 to 1.75×</b> while he looks at you and explains
            </li>
            <li className="is-quiet">
              <b>up to 1.8×</b> in silence and slow talk
            </li>
          </ul>
          <p className="w-sum">
            An hour like this one, with {minutes('write')} minutes of writing, {minutes('talk')} of explaining and {minutes('quiet')} of silence,
            takes you <mark>{played} minutes</mark>.
          </p>
          <p>
            Do you want to decide yourself? Set any speed from 0.25× to 4×, or hold Space for 2×.{' '}
            <a href={`${base}smart-speed/`}>How smart speed works</a>
          </p>
        </Chapter>

        <Chapter id="draw" title="Pause. Now the picture is your paper.">
          <div className="w-two">
            <div>
              <p>
                Pens, brushes, arrows, shapes and text, right on the frozen picture. On a tablet, the pressure of your pen changes the line, and the
                hand on the screen draws nothing.
              </p>
              <p>What you draw becomes a page in the PDF of this lecture, or a picture in your notebook.</p>
              <p>
                <a href={`${base}draw-on-video/`}>Everything about drawing and notes</a>
              </p>
            </div>
            <figure className="w-try" data-try>
              <Board />
              <canvas aria-label="Draw here with your finger, pen or mouse" />
              <figcaption>
                <span className="w-hand">Try it: draw on the board!</span>
                <span className="w-pens" role="group" aria-label="Colour" hidden>
                  <button type="button" data-pen="#ffe033" aria-pressed="true" aria-label="Yellow" />
                  <button type="button" data-pen="#ff6b81" aria-pressed="false" aria-label="Red" />
                  <button type="button" data-pen="#ffffff" aria-pressed="false" aria-label="White" />
                  <button type="button" data-wipe>
                    Wipe
                  </button>
                </span>
              </figcaption>
            </figure>
          </div>
        </Chapter>

        <Chapter id="cut" title="Cut the board. Keep the second.">
          <div className="w-two is-turned">
            <figure className="w-cutting" aria-hidden="true">
              <div className="w-source">
                <Board />
                <i />
              </div>
              <div className="w-paper">
                <span className="w-ink">Right angle: add the squares!</span>
                <span className="w-piece">
                  <Board />
                </span>
                <span className="w-pill">
                  <Play /> 12:41
                </span>
              </div>
            </figure>
            <div>
              <p>
                Pull a box around the part that matters. It lands in your notebook as a picture that you can move, enlarge and draw on. Nothing pops
                up, and the lecture plays on.
              </p>
              <p>
                Every piece knows its second. Click the yellow time, and the video is back at exactly that moment. So your notes never lose their
                teacher.
              </p>
            </div>
          </div>
        </Chapter>

        <Chapter id="sky" title="Your library is a sky.">
          <p>
            Every playlist is a star sign, every lecture a star. Finish one, and it lights up. <b>Taara</b>, the little star traveller, runs over all
            new ones and waits at the next. Zoom in, click a star, and the lecture opens.
          </p>
          <Shot files={files} name="universe" alt="A playlist as a star sign with numbered stars. Taara sits at the next lecture." />
        </Chapter>

        <Chapter id="way" title="From Jigyasu to GOD.">
          <p>
            21 Indian ranks stand on one long road. Every lecture that you really watch moves you on. Jumping to the end or ticking it off gives
            nothing, because the app knows which seconds you have seen.
          </p>
          <Road badge={badge} />
          <ul className="w-facts">
            <li>
              <b>3</b> new quests every day, made from your own lectures
            </li>
            <li>
              <b>1</b> boss a week. Every honest minute hits him
            </li>
            <li>
              <b>2×</b> points in Monk Mode, where only the lecture is left
            </li>
            <li>
              <b>0</b> messages while a lecture plays
            </li>
          </ul>
        </Chapter>

        <Chapter id="youtube" title="YouTube, without YouTube.">
          <p>
            Paste the link of a playlist, and all its lectures are there in the right order, each one with your place, your notes and your progress.{' '}
            <a href={`${base}youtube-playlist/`}>How to study a YouTube playlist</a>
          </p>
          <div className="w-versus">
            <figure className="is-there">
              <div>
                <i className="w-video" />
                <i className="w-bait is-1">You won't believe…</i>
                <i className="w-bait is-2">Live: IND v AUS</i>
                <i className="w-bait is-3">Shorts</i>
                <i className="w-bait is-4">1,204 comments</i>
                <i className="w-bait is-5">Up next in 5</i>
              </div>
              <figcaption>There</figcaption>
            </figure>
            <figure className="is-here">
              <div>
                <i className="w-video" />
                <i className="w-list" />
              </div>
              <figcaption>Here</figcaption>
            </figure>
          </div>
        </Chapter>

        <Chapter id="together" title="Your friend sits next to you. In another city.">
          <div className="w-two">
            <div>
              <p>
                Open a room and send the code. Now one Play button works for all of you, <b>at the same second</b>. Every device plays its own file in
                full quality: only Play, Pause and your drawings travel, never the video.
              </p>
              <p>
                Somebody does not see where the 5 comes from? Pause, and draw a ring around it. The line grows on every screen while you draw. And
                there is a small chat for everything else.
              </p>
              <p>
                <a href={`${base}watch-together/`}>How to watch together</a>
              </p>
            </div>
            <Pair />
          </div>
        </Chapter>

        <Chapter id="looks" title="No drawings now. This is the app.">
          <div className="w-film" tabIndex={0} role="group" aria-label="Pictures of the app">
            <figure>
              <a href={`${base}film/`} aria-label={`Watch the film, ${clock(FILM.seconds)}`}>
                <Shot
                  files={files}
                  name={FILM.picture}
                  alt="Taara flies on a play button with wings above the clouds"
                  sizes="(max-width: 760px) 86vw, 900px"
                />
                <span className="w-btn is-yellow is-big">
                  <Play /> <span className="w-mono">{clock(FILM.seconds)}</span>
                </span>
              </a>
              <figcaption>The film: every button in five minutes.</figcaption>
            </figure>
            {(
              [
                ['player', 'The player with the list of lectures', 'The player. Your lectures on the left, everything else out of the way.'],
                ['studio', 'Writing and arrows on the paused video', 'Pause Studio: write on the picture.'],
                ['notebook', 'A lined notebook page next to the small video', 'The notebook, with the lecture in the corner.'],
                ['progress', 'Study time, streak and charts', 'My progress: honest numbers.'],
                ['way', 'The road through the drawn lands with the ranks', 'The way of a student.'],
              ] as const
            ).map(([name, alt, text]) => (
              <figure key={name}>
                <Shot files={files} name={name} alt={alt} sizes="(max-width: 760px) 86vw, 900px" />
                <figcaption>{text}</figcaption>
              </figure>
            ))}
          </div>
        </Chapter>

        <Chapter id="more" title="And all the small things.">
          <dl className="w-more-list">
            {SMALL_THINGS.map(([name, text]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </Chapter>

        <Chapter id="yours" title="Nobody watches you study.">
          <ul className="w-zeros">
            <li>
              <b>0</b> uploads
            </li>
            <li>
              <b>0</b> accounts
            </li>
            <li>
              <b>0</b> ads
            </li>
            <li>
              <b>₹0</b> to pay
            </li>
          </ul>
          <p>
            There is no server behind this app. A course of 200 GB stays on your disk, and your notes stay in your browser. After the first visit it
            even starts without internet. <a href={`${base}offline-lectures/`}>Studying offline</a>
          </p>
          <p>
            It is made for everybody who learns from lectures: SSC, UPSC, Banking, Railway, JEE, NEET, GATE, school and college. The code is{' '}
            <a href={CODE}>open on GitHub</a>.
          </p>
        </Chapter>

        <Chapter id="maker" title="One student was tired of pressing back.">
          <Maker photo={photo} />
        </Chapter>

        <Chapter id="questions" title="Questions from the last row.">
          <div className="w-faq">
            {QUESTIONS.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  <h3>{question}</h3>
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </Chapter>
      </main>

      <section className="w-end" aria-label="Start">
        <p>Up next</p>
        <h2>Your first lecture</h2>
        <a className="w-btn is-yellow is-big" href="#home" data-open>
          <Play /> Open the app
        </a>
      </section>
      <Foot links={pages} portrait={portrait} story="#maker" />

      <div className="w-bar" role="group" aria-label="Play this page" hidden>
        <button type="button" data-play aria-label="Play this page">
          <Play />
        </button>
        <span className="w-mono" data-clock>
          0:00
        </span>
        <div className="w-track">
          {CHAPTERS.map(({ id, seconds }) => (
            <i key={id} style={{ flexGrow: seconds }} />
          ))}
          <input type="range" min="0" max={total} step="1" defaultValue="0" aria-label="Place on this page" aria-valuetext="0:00, Start" />
          <canvas aria-hidden="true" />
        </div>
        <span className="w-mono">{clock(total)}</span>
        <button type="button" data-rate aria-label="Speed 1×">
          1×
        </button>
      </div>
    </div>
  );
};
