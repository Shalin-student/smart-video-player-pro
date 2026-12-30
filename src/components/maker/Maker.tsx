import React from 'react';
import { formatTime } from '../../utils/format';
import { NAME, PARTS, type Part, SECONDS } from './story';

/*
 * The maker of the app is the teacher here, in a small player of its own: his story writes itself on the board.
 * There is no state in it, so the front page can have it as plain HTML. `playStory` makes it play.
 */

/** Drawn with chalk, one for every part of the story. */
const DOODLES: Record<Part, React.ReactNode> = {
  // A lecture on a laptop, and a pile of books
  hello: (
    <>
      <path pathLength="1" d="M14 15h40v27H14zM8 50h52l-5-8H13z" />
      <path pathLength="1" d="M29 22v13l11-6.500z" />
    </>
  ),
  // Back, and back again
  back: (
    <>
      <path pathLength="1" d="M34 12A22 22 0 1 1 13 27" />
      <path pathLength="1" d="M10 13l3 14 14-3" />
      <path pathLength="1" d="M27 28v13M27 28l-4 3M35 28h7v13h-7z" />
    </>
  ),
  // What he wrote then
  own: (
    <>
      <path pathLength="1" d="M20 18L6 33l14 15M48 18l14 15-14 15" />
      <path pathLength="1" d="M39 12L29 54" />
    </>
  ),
  // For everybody
  yours: (
    <>
      <path pathLength="1" d="M34 55C8 38 6 27 10 19c5-9 18-8 24 2 6-10 19-11 24-2 4 8 2 19-24 36z" />
      <path pathLength="1" d="M28 26v15l13-7.500z" />
    </>
  ),
};

const PLAY = 'M5 2.500v15L17.500 10z';

export const Maker: React.FC<{ photo: string }> = ({ photo }) => (
  <div className="maker" data-maker>
    <div className="maker-stage">
      <div className="maker-board">
        {PARTS.map(({ id, words }) => (
          <div key={id} className="maker-part" data-part>
            <svg viewBox="0 0 68 62" aria-hidden="true">
              {DOODLES[id]}
            </svg>
            <p>
              {words.map(({ text, isYellow }, i) => (
                <React.Fragment key={i}>
                  <i className={isYellow ? 'is-yellow' : undefined}>{text}</i>{' '}
                </React.Fragment>
              ))}
            </p>
          </div>
        ))}
        <span className="maker-chalk" data-chalk />
      </div>
      <svg className="maker-voice" viewBox="0 0 200 200" aria-hidden="true">
        {[...Array(16).keys()].map((i) => (
          <path key={i} d={i % 2 ? 'M100 14v16' : 'M100 4v24'} transform={`rotate(${i * 22.5} 100 100)`} />
        ))}
      </svg>
      <button type="button" className="maker-me" data-hello aria-label={`Say hello to ${NAME}`}>
        <img src={photo} width="437" height="543" alt={NAME} loading="lazy" decoding="async" />
      </button>
      <span className="maker-says" data-says aria-live="polite" hidden />
      <div className="maker-desk">
        <svg className="maker-books" viewBox="0 0 200 62" aria-hidden="true">
          <path d="M8 42h176v18H8z" fill="#ffa8c5" />
          <path d="M22 23h168v19H22z" fill="#6ee7b7" />
          <path d="M14 4h150v19H14z" fill="#c4b5fd" />
          <path d="M34 4v19M42 23v19M28 42v18" />
          <text x="50" y="18">
            Reasoning
          </text>
          <text x="58" y="37">
            Maths
          </text>
          <text x="44" y="56">
            English
          </text>
        </svg>
        <svg className="maker-chai" viewBox="0 0 60 92" aria-hidden="true">
          <path className="maker-steam" d="M23 30c-9-9 8-13 0-25M37 30c-9-9 8-13 0-25" />
          <path d="M12 38h36l-6 50H18z" fill="#fff" />
          <path d="M15.500 52h29L41 84H19z" fill="#c26a2c" stroke="none" />
        </svg>
        <b className="maker-name">{NAME}</b>
      </div>
    </div>
    <div className="maker-bar">
      <button type="button" data-play aria-label="Play the story">
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <path d={PLAY} fill="currentColor" />
        </svg>
      </button>
      <span className="maker-time">
        <span data-clock>{formatTime(SECONDS)}</span> / {formatTime(SECONDS)}
      </span>
      <div className="maker-track" data-track>
        {PARTS.map(({ id, name, start, end }) => (
          <button key={id} type="button" data-to={start.toFixed(2)} style={{ flexGrow: Math.round((end - start) * 100) }} aria-label={name}>
            <i />
          </button>
        ))}
        <canvas aria-hidden="true" />
      </div>
      <button type="button" className="maker-rate" data-rate aria-label="Speed 1×">
        1×
      </button>
    </div>
  </div>
);
