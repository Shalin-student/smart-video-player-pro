import React from 'react';
import { merlons } from './things';

/** Seven gates. Each one is about 170 wide and stands with its feet at (0, 0). */

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Light comes out of an open gate. A closed one has two wings, and a lock. */
const Opening: React.FC<{ d: string; isOpen: boolean; lockAt: number; id: string }> = ({ d, isOpen, lockAt, id }) => (
  <>
    <path d={d} fill={isOpen ? '#fffbe0' : '#a9672f'} />
    {!isOpen && (
      <>
        <clipPath id={id}>
          <path d={d} />
        </clipPath>
        <path className="l" clipPath={`url(#${id})`} d="M0 0v-140M-90 -24h180M-90 -58h180M-90 -92h180" />
        <path className="l is-thick" d={`M-8 ${lockAt - 8}v-7a8 8 0 0 1 16 0v7`} />
        <path d={`M-13 ${lockAt - 9}h26v21h-26z`} fill="#ffd23f" />
        <circle cy={lockAt + 1} r="3" className="k n" />
      </>
    )}
  </>
);

const Flowers: React.FC<{ from: number; to: number; y: number; hang: number; count: number }> = ({ from, to, y, hang, count }) => (
  <>
    {range(count).map((i) => {
      const t = i / (count - 1);
      return (
        <circle
          key={i}
          cx={from + (to - from) * t}
          cy={y + hang * 4 * t * (1 - t)}
          r="6.4"
          fill={i % 2 ? '#ffd23f' : '#ff7a1f'}
          className="is-thin"
        />
      );
    })}
  </>
);

const VillageGate: React.FC<GateProps> = ({ isOpen, id }) => (
  <>
    <Opening d="M-50 0v-108h100v108z" isOpen={isOpen} lockAt={-50} id={id} />
    <path d="M-66 0v-122h17v122zM49 0v-122h17v122z" fill="#b8743a" />
    <path d="M-86 -122Q0 -160 86 -122v17Q0 -143 -86 -105z" fill="#d98e4a" />
    <Flowers from={-49} to={0} y={-116} hang={22} count={7} />
    <Flowers from={0} to={49} y={-124} hang={22} count={7} />
    {[-57, 57].map((x) =>
      range(4).map((i) => <circle key={`${x}${i}`} cx={x} cy={-96 + i * 12} r="6.4" fill={i % 2 ? '#ffd23f' : '#ff7a1f'} className="is-thin" />)
    )}
    <path d="M-15 -148q-6 -22 15 -24q21 2 15 24q-15 9 -30 0z" fill="#ff7a45" />
    <path d="M0 -172q-22 -12 -14 -24q14 6 14 24zM0 -172q22 -12 14 -24q-14 6 -14 24z" fill="#2fa46a" />
  </>
);
const TempleGate: React.FC<GateProps> = ({ isOpen, id }) => (
  <>
    <path d="M-58 -110Q-50 -160 0 -190Q50 -160 58 -110z" fill="#ff6b4a" />
    <path className="l" d="M-52 -128h104M-41 -146h82M-26 -164h52" />
    <ellipse cy="-191" rx="15" ry="6" fill="#ffd23f" />
    <path className="l is-thick" d="M0 -197v-34" />
    <path d="M2 -231l34 10l-34 11z" fill="#ffd23f" />
    <path d="M-78 -112h156v18h-156z" fill="#ffd0a8" />
    <Opening d="M-44 0v-60Q-40 -88 0 -94Q40 -88 44 -60v60z" isOpen={isOpen} lockAt={-42} id={id} />
    <path d="M-70 0v-94h25v94zM45 0v-94h25v94z" fill="#ff9a5c" />
    <path className="l" d="M-70 -78h25M-70 -16h25M45 -78h25M45 -16h25" />
    <circle cx="-34" cy="-80" r="6" fill="#ffd23f" />
    <circle cx="34" cy="-80" r="6" fill="#ffd23f" />
  </>
);
const StoneGate: React.FC<GateProps> = ({ isOpen, id }) => (
  <>
    <path className="l" d="M-92 -150Q-150 -120 -196 -58" />
    {['#38a3ff', '#ffffff', '#ff5c5c', '#3fcf8e', '#ffd23f'].map((color, i) => (
      <path
        key={color}
        d="M-9 0h18l-3 20h-12z"
        transform={`translate(${-112 - i * 20} ${-140 + i * 13 + i * i * 1.7}) rotate(${-24 - i * 5})`}
        fill={color}
        className="is-thin"
      />
    ))}
    <Opening d="M-44 0v-112h88v112z" isOpen={isOpen} lockAt={-50} id={id} />
    <path d="M-66 0v-172h22v172zM44 0v-172h22v172z" fill="#cfdcec" />
    {[-116, -144, -172].map((y) => (
      <React.Fragment key={y}>
        <path d={`M-94 ${y}Q0 ${y - 16} 94 ${y}v13Q0 ${y - 3} -94 ${y + 13}z`} fill="#eef4fb" />
        <circle cx="-96" cy={y + 6} r="9" fill="#cfdcec" />
        <circle cx="96" cy={y + 6} r="9" fill="#cfdcec" />
      </React.Fragment>
    ))}
    <circle cy="-196" r="15" fill="#ffd23f" />
    <path className="l" d="M0 -211v30M-15 -196h30M-10.6 -206.6l21.2 21.2M10.6 -206.6l-21.2 21.2" />
  </>
);
const MoonGate: React.FC<GateProps> = ({ isOpen, id }) => (
  <>
    <path d="M-90 0v-126q0 -14 14 -14h152q14 0 14 14V0z" fill="#c9b0ff" />
    <path d={`M-98 -140${'a14 12 0 0 1 28 0'.repeat(7)}v12h-196z`} fill="#ffd23f" />
    <circle cy="-64" r="60" fill="#8d63ef" />
    <Opening d="M-30 0v-20A50 50 0 1 1 30 -20V0z" isOpen={isOpen} lockAt={-56} id={id} />
    <path d="M10 -196a27 27 0 1 0 14 34a22 22 0 1 1 -14 -34z" fill="#fff1b8" />
  </>
);
const PalaceGate: React.FC<GateProps> = ({ isOpen, id }) => (
  <>
    <path d="M-34 -146Q-36 -190 0 -204Q36 -190 34 -146z" fill="#ff5c8a" />
    <path className="l is-thick" d="M0 -204v-22" />
    <circle cy="-229" r="5" fill="#ffd23f" />
    {[-66, 66].map((x) => (
      <g key={x} transform={`translate(${x} -146)`}>
        <path d="M-19 0v-20h38V0z" fill="#fff1f5" />
        <path d="M-24 -20Q-22 -46 0 -50Q22 -46 24 -20z" fill="#ffd23f" />
        <path className="l" d="M0 -50v-13M-7 0v-20M7 0v-20" />
      </g>
    ))}
    <path d="M-90 0v-132h180V0z" fill="#ff9dbd" />
    <path d="M-98 -148h196v17h-196z" fill="#ffd0df" />
    <Opening d="M-40 0v-62q-7 -13 5 -19q0 -14 14 -14q5 -14 21 -16q16 2 21 16q14 0 14 14q12 6 5 19V0z" isOpen={isOpen} lockAt={-46} id={id} />
    {[-66, 66].map((x) => (
      <path key={x} d={`M${x - 11} -20v-24a11 12 0 0 1 22 0v24zM${x - 11} -76v-22a11 12 0 0 1 22 0v22z`} fill="#fff1f5" />
    ))}
  </>
);
const FortGate: React.FC<GateProps> = ({ isOpen, id }) => (
  <>
    <path d={`M-58 0v-112${merlons(5, 23.2, 22)}V0z`} fill="#ffe08a" />
    <Opening d="M-34 0v-48Q-30 -78 0 -92Q30 -78 34 -48V0z" isOpen={isOpen} lockAt={-42} id={id} />
    {[-78, 78].map((x) => (
      <g key={x} transform={`translate(${x} 0)`}>
        <path d={`M-24 0l3 -132h-7v-13${merlons(3, 18.7, 20)}v13h-7l3 132z`} fill="#ffc53d" />
        <path className="l" d="M-21 -132h42M0 -165v-34" />
        <path d="M1 -199l32 10l-32 11z" fill="#ff5a3c" />
        <path d="M-6 -58v-22a6 7 0 0 1 12 0v22z" className="k" />
      </g>
    ))}
  </>
);
const StarGate: React.FC<GateProps> = ({ isOpen, id }) => (
  <>
    <circle cy="-88" r="84" fill="#7c5cff" />
    {range(12).map((i) => (
      <circle
        key={i}
        cx={Math.cos((i * Math.PI) / 6) * 71}
        cy={-88 + Math.sin((i * Math.PI) / 6) * 71}
        r="6"
        fill={['#ffd23f', '#8fdcff', '#ff8fb1'][i % 3]}
        className="is-thin"
      />
    ))}
    <Opening d="M-34 0v-40A58 58 0 1 1 34 -40V0z" isOpen={isOpen} lockAt={-80} id={id} />
    <path d="M0 6Q-70 6 -92 -30Q-46 -34 -30 0zM0 6Q70 6 92 -30Q46 -34 30 0z" fill="#ff8fb1" />
    <path d="M-20 -186q-13 13 -13 0t13 0q10 13 20 0t20 0t0 0q13 13 13 0t-13 0q-10 -13 -20 0t-20 0z" className="n" fill="none" />
    <path d="M0 -206l9 19l21 3l-15 14l4 21l-19 -10l-19 10l4 -21l-15 -14l21 -3z" fill="#ffd23f" />
  </>
);

interface GateProps {
  isOpen: boolean;
  id: string;
}
const GATES = [VillageGate, TempleGate, StoneGate, MoonGate, PalaceGate, FortGate, StarGate];

export const Gate: React.FC<GateProps & { era: number }> = ({ era, ...props }) => {
  const Drawing = GATES[era];
  return <Drawing {...props} />;
};
