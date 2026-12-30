import React from 'react';
import { HOUR } from './hour';

/* The drawings of the front page. Thick ink, flat colours, and only a few hundred bytes each. */

const INK = '#0a0a0a';
const SKIN = '#c98a5a';
const HAIR = '#1b1412';
const KURTA = '#4452ff';
const line = { stroke: INK, strokeWidth: 5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

/** An arm: a sleeve, a hand, and one dark line around both. */
const Arm: React.FC<{ d: string; hand: [number, number]; from?: string }> = ({ d, hand: [x, y], from }) => (
  <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} stroke={INK} strokeWidth="36" />
    <circle cx={x} cy={y} r="16" fill={SKIN} stroke={INK} strokeWidth="5" />
    <path d={from ?? d} stroke={KURTA} strokeWidth="26" />
  </g>
);
const Body = () => (
  <>
    <path d="M-66 8C-70-104-60-162-34-184H34C60-162 70-104 66 8z" fill={KURTA} {...line} />
    <path d="M-13-198h26v18L0-164l-13-16z" fill={SKIN} {...line} />
  </>
);
const Face: React.FC<{ eyes: React.ReactNode; mouth?: React.ReactNode }> = ({ eyes, mouth }) => (
  <>
    <circle cx="-42" cy="-234" r="9" fill={SKIN} {...line} />
    <circle cx="42" cy="-234" r="9" fill={SKIN} {...line} />
    <path d="M-41-246C-41-300 41-300 41-246V-226C41-178-41-178-41-226z" fill={SKIN} {...line} />
    <path d="M-44-240C-54-304 54-304 44-240 38-262 16-268-8-264-28-261-38-254-44-240z" fill={HAIR} {...line} />
    {mouth}
    <path d="M-23-212C-13-224-4-221 0-215 4-221 13-224 23-212 13-205 4-207 0-210-4-207-13-205-23-212z" fill={HAIR} />
    <g fill="#fff" stroke={INK} strokeWidth="4">
      <rect x="-32" y="-248" width="26" height="21" rx="8" />
      <rect x="6" y="-248" width="26" height="21" rx="8" />
      <path d="M-6-239H6" />
    </g>
    {eyes}
  </>
);
const Chai: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <g transform={`translate(${x} ${y})`}>
    <g className="w-steam" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round">
      <path d="M-6-32c-8-9 7-13 0-24" />
      <path d="M8-32c-8-9 7-13 0-24" />
    </g>
    <path d="M-14-20h28l-4 38h-20z" fill="#fff" {...line} />
    <path d="M-12.500-8h25l-2.500 24h-20z" fill="#c26a2c" />
  </g>
);

/** Somebody in the first row, seen from behind. */
const Student: React.FC<{ x: number; shirt: string; braids?: boolean; hand?: boolean }> = ({ x, shirt, braids, hand }) => (
  <g transform={`translate(${x} 450)`}>
    {hand && (
      <g className="w-b">
        <path d="M46 10V-92" stroke={INK} strokeWidth="26" strokeLinecap="round" />
        <path d="M46 10V-92" stroke={SKIN} strokeWidth="16" strokeLinecap="round" />
      </g>
    )}
    <path d="M-58 20C-58-30 58-30 58 20z" fill={shirt} {...line} />
    <circle cy="-46" r="34" fill={HAIR} {...line} />
    {braids && <path d="M-32-34c-14 16-6 30-12 44M32-34c14 16 6 30 12 44" fill="none" stroke={INK} strokeWidth="13" strokeLinecap="round" />}
  </g>
);

/** A lecture as the player sees it: the teacher writes, explains, and drinks his chai. The speed follows him. */
export const ClassRoom: React.FC = () => (
  <svg
    className="w-class"
    viewBox="0 0 720 450"
    role="img"
    aria-label="A drawn lecture. The teacher writes at 1.1×, explains at 1.5×, and during his chai break the player runs at 1.8×."
  >
    <path fill="#ffdf9e" d="M0 0h720v450H0z" />
    <path fill="#e8a765" d="M0 372h720v78H0z" />
    <path d="M0 372h720" {...line} />
    <g className="w-fan" fill="#fff" {...line}>
      <path d="M612 0v26" />
      <ellipse className="w-blades" cx="612" cy="32" rx="78" ry="8" />
      <circle cx="612" cy="32" r="11" fill="#ffa8c5" />
    </g>
    <path d="M34 38h424v264H34z" fill="#a5642f" {...line} />
    <path d="M52 56h388v228H52z" fill="#1f5a45" stroke={INK} strokeWidth="4" />
    <g className="w-chalk" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
      <path className="w-line" pathLength="1" d="M92 238V112l126 126z" />
      <path className="w-line is-late" pathLength="1" d="M92 218h20v20" />
    </g>
    <g fill="#fff" fontWeight="800" fontSize="24">
      <text x="66" y="184">
        a
      </text>
      <text x="146" y="268">
        b
      </text>
      <text x="166" y="168">
        c
      </text>
      <text className="w-formula" x="236" y="150" fontSize="34" fill="#ffe033">
        a² + b² = c²
      </text>
      <text className="w-formula is-late" x="250" y="204" fontSize="26" fill="#8ff0c4">
        3² + 4² = 5²
      </text>
    </g>

    <g className="w-a" transform="translate(538 440)">
      <Body />
      <circle cx="-42" cy="-234" r="9" fill={SKIN} {...line} />
      <circle cx="42" cy="-234" r="9" fill={SKIN} {...line} />
      <path d="M-43-230C-52-304 52-304 43-230 40-186-40-186-43-230z" fill={HAIR} {...line} />
      <g className="w-writes">
        <Arm d="M-44-164L-86-190-116-236" hand={[-122, -246]} from="M-44-164L-86-190-108-224" />
        <path d="M-128-250l-16-12" stroke={INK} strokeWidth="13" strokeLinecap="round" />
        <path d="M-128-250l-16-12" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      </g>
    </g>
    <g className="w-b" transform="translate(588 440)">
      <Body />
      <Arm d="M-46-162L-92-118-112-158" hand={[-116, -170]} from="M-46-162L-92-118-107-148" />
      <Arm d="M46-162L88-112 74-84" hand={[70, -74]} from="M46-162L88-112 78-92" />
      <Face
        eyes={
          <g fill={INK}>
            <circle cx="-19" cy="-237" r="4.500" />
            <circle cx="19" cy="-237" r="4.500" />
          </g>
        }
        mouth={<ellipse cx="0" cy="-201" rx="10" ry="7" fill="#7a1f1f" stroke={INK} strokeWidth="4" />}
      />
    </g>
    <g className="w-b">
      <path d="M470 78h112v52h-22l10 20-32-20h-68z" fill="#fff" {...line} />
      <text x="526" y="112" textAnchor="middle" fontWeight="800" fontSize="22">
        Why?
      </text>
    </g>
    <g className="w-c" transform="translate(588 440)">
      <Body />
      <Arm d="M-46-162L-86-104-50-92" hand={[-40, -90]} from="M-46-162L-86-104-62-96" />
      <Face eyes={<path d="M-25-236q6 6 12 0M13-236q6 6 12 0" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />} />
      <Chai x={34} y={-186} />
      <Arm d="M46-162L88-118 52-172" hand={[46, -180]} from="M46-162L88-118 60-160" />
    </g>

    <Student x={86} shirt="#ffa8c5" braids />
    <Student x={226} shirt="#6ee7b7" hand />
    <Student x={366} shirt="#ffe033" />

    <g className="w-hud">
      <path d="M22 20h132v58H22z" fill="#ffe033" {...line} />
      <g fontWeight="800" fontSize="36" className="w-digits">
        <text className="w-a" x="36" y="62">
          1.1×
        </text>
        <text className="w-b" x="36" y="62">
          1.5×
        </text>
        <text className="w-c" x="36" y="62">
          1.8×
        </text>
      </g>
      <path d="M22 424h676" stroke={INK} strokeWidth="20" strokeLinecap="square" />
      <path d="M22 424h676" stroke="#fff" strokeWidth="9" strokeLinecap="square" />
      <path className="w-played" pathLength="1" d="M22 424h676" stroke="#ffe033" strokeWidth="9" />
    </g>
  </svg>
);

/** The same board, for drawing and cutting. */
export const Board: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 720 405" aria-hidden="true">
    <path fill="#a5642f" d="M0 0h720v405H0z" />
    <path d="M18 18h684v369H18z" fill="#1f5a45" stroke={INK} strokeWidth="4" />
    <g fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M86 312V122l206 190zM86 288h24v24" />
    </g>
    <g fill="#fff" fontWeight="800">
      <text x="50" y="226" fontSize="30">
        3
      </text>
      <text x="176" y="352" fontSize="30">
        4
      </text>
      <text x="208" y="206" fontSize="34" fill="#ffe033">
        ?
      </text>
      <text x="50" y="80" fontSize="34" fill="#ffe033">
        Pythagoras
      </text>
      <text x="382" y="160" fontSize="38">
        a² + b² = c²
      </text>
      <text x="382" y="222" fontSize="34" fill="#8ff0c4">
        9 + 16 = 25
      </text>
    </g>
  </svg>
);

/** Two friends in two cities. The ring that one of them draws grows on both screens, at the same second. */
export const Pair: React.FC = () => (
  <figure className="w-pair" aria-hidden="true">
    {(
      [
        ['Asha', 'at home', 'is-laptop'],
        ['Ravi', 'in the hostel', 'is-phone'],
      ] as const
    ).map(([name, place, kind]) => (
      <div key={name} className={kind}>
        <div className="w-screen">
          <Board />
          <svg viewBox="0 0 720 405" fill="none" strokeLinecap="round">
            <path
              className="w-ring"
              pathLength="1"
              d="M252 156C196 146 172 196 194 222 218 250 268 236 270 196 271 170 250 150 214 154"
              stroke="#ff6b81"
              strokeWidth="9"
            />
            <path d="M34 374H686" stroke="#ffffff66" strokeWidth="9" />
            <path className="w-both" pathLength="1" d="M34 374H686" stroke="#ffe033" strokeWidth="9" />
          </svg>
          <b className="w-friend">Asha</b>
        </div>
        <p>
          <b>{name}</b> {place}
        </p>
      </div>
    ))}
  </figure>
);

const COLOURS = { write: '#c4b5fd', talk: '#6ee7b7', quiet: '#ffb366' };
const W = 1200;
const heightAt = (speed: number) => 158 - ((speed - 1) / 0.8) * 118;

/** The hour as a strip, with the line of the speed above it. */
export const HourStrip: React.FC = () => {
  let x = 0;
  const blocks = HOUR.map(([what, minutes, speed]) => {
    const block = { what, x, width: (minutes / 60) * W, y: heightAt(speed) };
    x += block.width;
    return block;
  });
  // From one speed to the next it goes softly
  const curve = blocks.map((block, i) => {
    const next = blocks[i + 1];
    const end = block.x + block.width;
    if (!next) return `H${end}`;
    return `H${(end - 13).toFixed(1)}C${end.toFixed(1)} ${block.y.toFixed(1)} ${end.toFixed(1)} ${next.y.toFixed(1)} ${(end + 13).toFixed(1)} ${next.y.toFixed(1)}`;
  });
  return (
    <svg className="w-strip" viewBox={`-4 0 ${W + 8} 256`} aria-hidden="true">
      <g stroke={INK} strokeWidth="2" strokeDasharray="2 9" strokeLinecap="round" opacity="0.5">
        {[1, 1.4, 1.8].map((speed) => (
          <path key={speed} d={`M0 ${heightAt(speed)}H${W}`} />
        ))}
      </g>
      {blocks.map(({ what, x: at, width }) => (
        <path key={at} d={`M${at.toFixed(1)} 182h${width.toFixed(1)}v70h-${width.toFixed(1)}z`} fill={COLOURS[what]} {...line} strokeWidth="4" />
      ))}
      <path d={`M0 ${blocks[0].y.toFixed(1)}${curve.join('')}`} fill="none" stroke={INK} strokeWidth="13" />
      <path d={`M0 ${blocks[0].y.toFixed(1)}${curve.join('')}`} fill="none" stroke="#ffe033" strokeWidth="6" />
    </svg>
  );
};
