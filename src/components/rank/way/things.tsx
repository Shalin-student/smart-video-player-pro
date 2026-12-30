import React from 'react';

/*
 * What stands in the seven lands. Everything is drawn around its foot: (0, 0) is the middle of its lower edge.
 * `k` is ink, `l` is only a line, `n` has no outline (see way.css). In a land that waits, all colours turn into paper.
 */

interface ThingProps {
  x: number;
  y: number;
  /** 1 is the usual size. A negative one looks to the other side. */
  s?: number;
}
const thing = (drawing: React.ReactNode): React.FC<ThingProps> =>
  function Thing({ x, y, s = 1 }) {
    return <g transform={`translate(${Math.round(x)} ${Math.round(y)}) scale(${s} ${Math.abs(s)})`}>{drawing}</g>;
  };
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const point = (angle: number, radius: number) => `${(Math.cos(angle) * radius).toFixed(1)} ${(Math.sin(angle) * radius).toFixed(1)}`;
/** A star or a sun: points on two circles in turn. */
const spikes = (count: number, long: number, short: number, turn = -Math.PI / 2) =>
  `M${range(count * 2)
    .map((i) => point(turn + (i * Math.PI) / count, i % 2 ? short : long))
    .join('L')}z`;

/* ---------- In the sky ---------- */

export const Sun = thing(
  <>
    <path d={spikes(16, 104, 72)} fill="#ff9f43" />
    <circle r="62" fill="#ffd23f" />
  </>
);
export const RedSun = thing(
  <>
    <circle r="96" fill="#ffc07a" className="n" />
    <circle r="68" fill="#ff5a3c" />
    <path className="l" d="M-62 26h124M-52 42h104M-34 57h68" />
  </>
);
export const Moon = thing(
  <>
    <circle r="78" fill="#4a2f94" className="n" />
    <circle r="50" fill="#fff1b8" />
    <circle cx="-16" cy="-12" r="9" fill="#ecd68a" className="n" />
    <circle cx="14" cy="14" r="13" fill="#ecd68a" className="n" />
    <circle cx="20" cy="-22" r="6" fill="#ecd68a" className="n" />
  </>
);
export const Cloud = thing(<path d="M-52 0a17 17 0 0 1 4 -33a26 26 0 0 1 47 -11a21 21 0 0 1 35 13a16 16 0 0 1 14 31z" fill="#ffffff" />);
export const Star = thing(<path d="M0 -13Q2 -2 13 0Q2 2 0 13Q-2 2 -13 0Q-2 -2 0 -13z" fill="#ffe98a" />);
export const Birds = thing(<path className="l" d="M-28 0q8 -11 14 0q6 -11 14 0M4 -18q7 -9 12 0q5 -9 12 0M26 6q6 -8 10 0q4 -8 10 0" />);
export const Kite = thing(
  <>
    <path className="l" d="M0 26q14 20 -4 38t2 44" />
    <path d="M0 -30L24 0L0 26L-24 0z" fill="#ff5c8a" />
    <path d="M0 -30L24 0H0z" fill="#ffd23f" />
    <path d="M0 26L-24 0H0z" fill="#38a3ff" />
    <path d="M-7 62l12 5l-13 7zM10 84l-13 4l12 8z" fill="#ffd23f" />
  </>
);
export const Balloon = thing(
  <>
    <path className="l" d="M-13 -26L-7 -10M13 -26L7 -10" />
    <path d="M-34 -62a34 34 0 0 1 68 0q-4 24 -22 38h-24q-18 -14 -22 -38z" fill="#ff5c8a" />
    <path d="M-12 -24q-14 -36 0 -70q12 -4 24 0q14 34 0 70z" fill="#ffd23f" />
    <path d="M-8 -11h16v11h-16z" fill="#b8743a" />
  </>
);
export const Firework = thing(
  <>
    {range(12).map((i) => (
      <path key={i} className="l is-bright" d={`M${point((i * Math.PI) / 6, 15)}L${point((i * Math.PI) / 6, i % 2 ? 30 : 42)}`} />
    ))}
    <circle r="5" fill="#ffe98a" />
  </>
);
export const Planet = thing(
  <>
    <circle r="36" fill="#ff8fb1" />
    <path d="M-33 -14q32 12 66 0l3 12q-36 14 -72 0z" fill="#ffd23f" />
    <path d="M-58 12q58 26 116 -18" className="l is-ring" />
    <path d="M-58 12q58 26 116 -18" className="l is-ring-light" />
  </>
);
/** The same planet, over a small shadow on the ground. */
export const Globe = thing(
  <>
    <ellipse cy="-2" rx="44" ry="7" className="n" fill="rgba(10,10,10,0.18)" />
    <g transform="translate(0 -66)">
      <circle r="42" fill="#8d63ef" />
      <path d="M-39 -15q38 14 78 0l3 13q-42 15 -84 0z" fill="#67e8f9" />
      <path d="M-66 14q66 28 132 -20" className="l is-ring" />
      <path d="M-66 14q66 28 132 -20" className="l is-ring-light" />
    </g>
  </>
);
export const Rocket = thing(
  <g transform="rotate(28)">
    <path d="M-9 0q-3 18 9 32q12 -14 9 -32z" fill="#ff9f43" />
    <path d="M-15 -12L-30 6L-13 2zM15 -12L30 6L13 2z" fill="#ff5a3c" />
    <path d="M-16 2q-8 -46 16 -78q24 32 16 78z" fill="#ffffff" />
    <path d="M-13 -46Q-8 -64 0 -76Q8 -64 13 -46z" fill="#ff5a3c" />
    <circle cy="-28" r="8" fill="#8fdcff" />
  </g>
);

/* ---------- On the ground ---------- */

export const Hut = thing(
  <>
    <path d="M-34 0v-36h68v36z" fill="#f6c58f" />
    <path d="M-50 -30Q0 -100 50 -30Q0 -46 -50 -30z" fill="#c9803a" />
    <path className="l" d="M-24 -52l-7 12M0 -64v18M24 -52l7 12" />
    <path d="M-10 0v-18a10 10 0 0 1 20 0v18z" fill="#7a3e1d" />
  </>
);
export const Tree = thing(
  <>
    <path d="M-9 0q6 -28 1 -54h16q-5 26 1 54z" fill="#9a5b2e" />
    <path
      d="M-42 -48a25 25 0 0 1 -4 -44a30 30 0 0 1 40 -28a28 28 0 0 1 44 16a25 25 0 0 1 8 48a24 24 0 0 1 -34 12a30 30 0 0 1 -30 2a26 26 0 0 1 -24 -6z"
      fill="#2fa46a"
    />
    <path className="l" d="M-30 -84q4 -12 16 -14M14 -108q12 0 18 10M8 -74q12 2 20 -8M-16 -60q8 4 14 -2" />
  </>
);
export const Palm = thing(
  <>
    <path d="M-6 0q10 -44 4 -88h9q8 44 -1 88z" fill="#b8743a" />
    <path
      d="M2 -88q-32 -30 -52 2q26 -10 52 -2zM2 -88q32 -30 52 2q-26 -10 -52 -2zM2 -88q-34 -2 -38 34q14 -22 38 -34zM2 -88q34 -2 38 34q-14 -22 -38 -34zM2 -90q-14 -34 4 -46q10 22 -4 46z"
      fill="#2fa46a"
    />
  </>
);
export const Boat = thing(
  <>
    <ellipse cy="-2" rx="80" ry="15" fill="#8fdcff" />
    <path d="M-46 -20h92q-8 22 -26 22h-40q-18 0 -26 -22z" fill="#b8743a" />
    <path d="M2 -24v-66q38 22 34 60z" fill="#ffffff" />
    <path d="M-4 -24v-50q-24 18 -26 46z" fill="#ff9f43" />
    <path className="l" d="M-1 -20v-74M-70 2h22M46 4h22" />
  </>
);
export const Fire = thing(
  <>
    <path d="M-20 -30q-8 -22 10 -40q0 14 8 16q-2 -24 14 -40q-2 22 10 32q12 12 2 32z" fill="#ff9f43" />
    <path d="M-9 -30q-3 -14 9 -24q14 12 8 24z" fill="#ffe033" />
    <path d="M-34 -32h68l-9 16h-50zM-26 -16h52v8h-52zM-36 -8h72v8h-72z" fill="#c2410c" />
  </>
);
export const Target = thing(
  <>
    <path className="l is-thick" d="M-18 -34L-28 0M18 -34L28 0" />
    <circle cy="-58" r="36" fill="#ffffff" />
    <circle cy="-58" r="25" fill="#ff5a3c" />
    <circle cy="-58" r="14" fill="#ffffff" />
    <circle cy="-58" r="5" className="k" />
    <path className="l is-thick" d="M2 -60L42 -88" />
    <path d="M36 -92l14 -8l0 10l10 2l-15 9z" fill="#ffd23f" />
  </>
);
export const Lotus = thing(
  <>
    <ellipse cy="-4" rx="66" ry="13" fill="#8fdcff" />
    <path d="M0 -8Q-54 -10 -50 -42Q-22 -38 0 -8zM0 -8Q54 -10 50 -42Q22 -38 0 -8z" fill="#ff8fb1" />
    <path d="M0 -8Q-38 -30 -26 -62Q-4 -44 0 -8zM0 -8Q38 -30 26 -62Q4 -44 0 -8z" fill="#ffb8d0" />
    <path d="M0 -8Q-20 -40 0 -74Q20 -40 0 -8z" fill="#ffe3ec" />
  </>
);
export const Cactus = thing(
  <path
    d="M-9 0v-30h-9a13 13 0 0 1 -13 -13v-14a7 7 0 0 1 14 0v11h8v-34a9 9 0 0 1 18 0v48h7v-12a7 7 0 0 1 14 0v15a13 13 0 0 1 -13 13h-8v16z"
    fill="#3fbf7f"
  />
);
export const Pines = thing(
  <>
    <path d="M-34 0v-12h8v12zM20 0v-14h10v14z" fill="#9a5b2e" />
    <path d="M-30 -76L-8 -42h-10l14 28h-52l14 -28h-10z" fill="#1f8a70" />
    <path d="M25 -112L52 -68h-12l20 34h-12l16 24h-78l16 -24h-12l20 -34h-12z" fill="#27a383" />
    <path d="M25 -112l14 23l-9 -3l-5 6l-6 -6l-8 3zM-30 -76l11 17l-7 -2l-4 5l-4 -5l-7 2z" fill="#ffffff" />
  </>
);
export const Tent = thing(
  <>
    <path className="l is-thick" d="M0 -58v-38" />
    <path d="M2 -96l30 9l-30 10z" fill="#ff5c8a" />
    <path d="M-52 0L0 -64L52 0z" fill="#ffd23f" />
    <path d="M-16 0L0 -40L16 0z" className="k" />
    <path className="l" d="M-52 0l-12 6M52 0l12 6" />
  </>
);
export const Signs = thing(
  <>
    <path d="M-5 0v-94h10v94z" fill="#b8743a" />
    <path d="M-34 -86h56l14 11l-14 11h-56z" fill="#ffffff" />
    <path d="M34 -56h-54l-14 11l14 11h54z" fill="#ffd23f" />
    <path className="l" d="M-24 -75h34M24 -45h-34" />
  </>
);
export const Statue = thing(
  <>
    <path d="M-34 0v-14h68v14z" fill="#9db8d6" />
    <path d="M-24 -14l-4 -58l18 -26l28 4l12 30l-6 50z" fill="#ffffff" />
    <path className="l" d="M-10 -98l8 30l-20 14M-2 -68l24 6l-6 24M22 -62l8 -2M-6 -38l22 0" />
    <path d="M38 -52l22 -16l6 8l-22 16zM52 -80l22 16l-8 10l-22 -16z" fill="#ffd23f" />
  </>
);
export const Crystals = thing(
  <>
    <path d="M-44 0L-52 -34L-36 -58L-20 -36L-22 0z" fill="#8fdcff" />
    <path d="M20 0L16 -42L34 -70L52 -40L44 0z" fill="#ff9ff3" />
    <path d="M-24 0L-30 -62L-2 -104L26 -60L22 0z" fill="#c39bff" />
    <path className="l" d="M-30 -62L-8 -50L26 -60M-8 -50L-6 0M-52 -34l14 6l18 -8M-38 -28l2 28M16 -42l16 8l20 -6M32 -34l2 34" />
  </>
);
export const GoldTree = thing(
  <>
    <path d="M-8 0q-14 4 -26 2q20 -8 24 -26q2 -20 -4 -38h22q-6 20 -2 38q4 18 26 26q-14 2 -26 -2z" fill="#a8641f" />
    <path
      d="M-40 -52a24 24 0 0 1 -6 -42a30 30 0 0 1 36 -30a32 32 0 0 1 48 14a26 26 0 0 1 8 50a26 26 0 0 1 -36 12a28 28 0 0 1 -28 2a24 24 0 0 1 -22 -6z"
      fill="#ffd23f"
    />
    <path className="l" d="M-26 -46v16M-8 -42v10M16 -42v14M34 -48v12" />
    <path d="M-30 -30h8v9h-8zM12 -28h8v9h-8z" fill="#ff8fb1" />
    <path className="l" d="M-32 -86q4 -14 18 -16M12 -112q14 0 20 12M10 -76q14 2 22 -10M-16 -62q8 4 14 -2" />
  </>
);
export const Swan = thing(
  <>
    <ellipse cy="-3" rx="78" ry="15" fill="#8fdcff" />
    <path d="M-52 -34Q-40 -26 -24 -32Q-6 -54 24 -50Q56 -44 50 -20Q44 -4 6 -4Q-40 -4 -52 -34z" fill="#ffffff" />
    <path d="M44 -24Q58 -44 46 -62Q34 -78 44 -90Q58 -100 66 -86Q72 -90 80 -82L68 -76Q66 -64 70 -52Q74 -18 38 -8z" fill="#ffffff" />
    <path d="M66 -86Q74 -90 82 -81L68 -76z" fill="#ff9f43" />
    <circle cx="57" cy="-87" r="2.6" className="k n" />
    <path className="l" d="M-20 -26q16 12 38 4M-8 -36q14 10 32 4M-70 4h20M54 6h20" />
  </>
);
export const Observatory = thing(
  <>
    <path d="M-104 0a58 58 0 0 1 58 -58v14a44 44 0 0 0 -44 44zM104 0a58 58 0 0 0 -58 -58v14a44 44 0 0 1 44 44z" fill="#ffb8d0" />
    <path d="M-40 0L30 -118h12V0z" fill="#ff9f43" />
    <path className="l" d="M-26 -12h12v-14h9v-14h8v-14h8v-14h9v-14h8v-14h8M4 0v-22a10 10 0 0 1 20 0v22" />
    <path d="M26 -118h20v-12h-20zM24 -130q12 -22 24 0z" fill="#ffd23f" />
  </>
);
export const Chess = thing(
  <>
    <path d="M-74 0l14 -12h120l14 12z" fill="#ffffff" />
    <path d="M-46 0l5 -12h27v12zM14 0v-12h27l5 12z" className="k n" />
    <path d="M-50 -12v-9h7l5 -36h-8v-16h9v6h7v-6h10v6h7v-6h9v16h-8l5 36h7v9z" fill="#ffd23f" />
    <path d="M10 -12v-8h7q8 -14 6 -26h-7v-7h9a13 13 0 1 1 14 0h9v7h-7q-2 12 6 26h7v8z" fill="#ff5c8a" />
  </>
);
export const Scroll = thing(
  <>
    <path d="M-38 -6v-70h74v70z" fill="#fff1cf" />
    <path d="M-46 -84h88a8 8 0 0 1 0 16h-88a8 8 0 0 1 0 -16zM-44 -14h88a8 8 0 0 1 0 14h-88a7 7 0 0 1 0 -14z" fill="#f2c078" />
    <path className="l" d="M-24 -56h34M-24 -44h28M-24 -32h22" />
    <path d="M12 -22Q18 -76 58 -106Q74 -66 40 -42Q28 -32 12 -22z" fill="#1fb58f" />
    <ellipse cx="50" cy="-76" rx="8" ry="12" transform="rotate(28 50 -76)" fill="#38a3ff" />
    <path className="l" d="M10 -18Q24 -56 56 -96" />
  </>
);
export const Fountain = thing(
  <>
    <path className="l is-water" d="M-4 -74q-30 -26 -38 22M4 -74q30 -26 38 22M0 -76v-20" />
    <path d="M-6 -20v-54h12v54z" fill="#ffffff" />
    <path d="M-30 -62h60q-4 16 -22 16h-16q-18 0 -22 -16z" fill="#ff9dbd" />
    <path d="M-62 -26h124l-10 26h-104z" fill="#ff9dbd" />
    <path d="M-62 -26a62 9 0 0 1 124 0a62 9 0 0 1 -124 0z" fill="#8fdcff" />
  </>
);
export const Shield = thing(
  <>
    <path className="l is-thick" d="M-42 0L36 -106M42 0L-36 -106" />
    <path d="M36 -106l10 -20l-2 24zM-36 -106l-10 -20l2 24z" fill="#ffffff" />
    <circle cy="-54" r="40" fill="#1d4ed8" />
    <circle cy="-54" r="27" fill="#ffd23f" />
    <path d={spikes(8, 19, 9)} transform="translate(0 -54)" fill="#ff5a3c" />
  </>
);
export const Elephant = thing(
  <>
    <path d="M-52 0v-46q0 -34 36 -36h28q30 0 34 30v52h-20v-24h-34v24h-22v-24q-4 4 -4 24z" fill="#9aa6c4" />
    <path d="M30 -80q34 -12 42 18q6 18 4 40q0 12 9 12v10q-22 2 -21 -22q-2 -18 -10 -22q-20 6 -24 -12z" fill="#9aa6c4" />
    <path d="M18 -76q26 -6 24 22q-4 20 -20 14q-14 -8 -4 -36z" fill="#c3cbe0" />
    <path d="M-34 -84h42l8 34h-56z" fill="#ff5a3c" />
    <path d="M-36 -58h50l2 8h-54z" fill="#ffd23f" />
    <path d="M58 -34q10 8 20 2q-4 14 -20 8z" fill="#ffffff" />
    <circle cx="56" cy="-58" r="3" className="k n" />
    <path className="l" d="M-52 -46q-10 8 -8 22" />
  </>
);
export const Wheel = thing(
  <>
    <circle cy="-52" r="52" fill="#ffd23f" />
    <circle cy="-52" r="38" fill="#fff1cf" />
    {range(8).map((i) => (
      <path key={i} d="M-3.5 0L0 -37L3.5 0z" transform={`translate(0 -52) rotate(${i * 45})`} fill="#ff9f43" />
    ))}
    <circle cy="-52" r="11" fill="#ff5a3c" />
    {range(16).map((i) => (
      <circle key={i} cx={Math.cos((i * Math.PI) / 8) * 45} cy={-52 + Math.sin((i * Math.PI) / 8) * 45} r="2" className="k n" />
    ))}
  </>
);
export const Crown = thing(
  <>
    <path d={spikes(14, 78, 56)} transform="translate(0 -52)" fill="#ffe98a" />
    <path d="M-42 -14L-52 -66L-24 -44L0 -84L24 -44L52 -66L42 -14z" fill="#ffd23f" />
    <path d="M-44 -16h88v14h-88z" fill="#ff5a3c" />
    <circle cy="-88" r="6" fill="#ff5c8a" />
    <circle cx="-53" cy="-69" r="5" fill="#ff5c8a" />
    <circle cx="53" cy="-69" r="5" fill="#ff5c8a" />
    <circle cy="-34" r="6" fill="#38a3ff" />
  </>
);
export const Lamp = thing(
  <>
    <path d={spikes(18, 92, 66)} transform="translate(0 -62)" fill="#ffe98a" />
    <path d="M0 -118q26 32 14 52q-14 14 -28 0q-12 -20 14 -52z" fill="#ff9f43" />
    <path d="M0 -92q12 16 6 27q-6 6 -12 0q-6 -11 6 -27z" fill="#ffffff" />
    <path d="M-44 -54Q0 -38 44 -54Q38 -14 0 -12Q-38 -14 -44 -54z" fill="#ff8fb1" />
    <path d="M0 -14Q-48 -10 -58 -34Q-26 -40 0 -14zM0 -14Q48 -10 58 -34Q26 -40 0 -14z" fill="#ffb8d0" />
  </>
);

/* ---------- Far away ---------- */

export const Temple = thing(
  <>
    <path d="M-46 0v-12h92v12zM-38 -12v-38h76v38z" fill="#ffb37a" />
    <path d="M-34 -50Q-28 -104 0 -128Q28 -104 34 -50z" fill="#ff8152" />
    <path className="l" d="M-30 -68h60M-24 -86h48M-15 -104h30M0 -132v-28" />
    <path d="M1 -160l28 9l-28 9z" fill="#ffd23f" />
    <ellipse cy="-130" rx="11" ry="5" fill="#ffd23f" />
    <path d="M-12 -12v-16a12 12 0 0 1 24 0v16z" className="k" />
  </>
);
export const Mountain = thing(
  <>
    <path d="M-120 0L-20 -132L14 -92L40 -112L130 0z" fill="#7fb2ec" />
    <path d="M-20 -132L14 -92L40 -112L62 -84L46 -76L36 -88L18 -66L2 -82L-16 -58L-30 -84L-48 -74L-56 -84z" fill="#ffffff" />
    <path className="l" d="M-34 -46l-26 34M26 -44l20 30" />
  </>
);
export const WindPalace = thing(
  <>
    <path d="M-112 0v-58h20v-32h22v-30h22v-26h26q22 -30 44 0h26v26h22v30h22v32h20V0z" fill="#ff8fb1" />
    {[0, 1, 2, 3].map((row) =>
      range(9 - row * 2).map((i) => (
        <path
          key={`${row}-${i}`}
          d="M-6 0v-10a6 7 0 0 1 12 0v10z"
          transform={`translate(${(i - (8 - row * 2) / 2) * 23} ${-32 - row * 30})`}
          fill="#fff1f5"
        />
      ))
    )}
    <path d="M-12 0v-16a12 12 0 0 1 24 0v16z" className="k" />
    <path className="l" d="M-112 -26h224M-92 -58h184M-70 -90h140M-48 -120h96M0 -161v-16" />
  </>
);
export const Pavilion = thing(
  <>
    <path d="M-34 0v-10h68v10zM-28 -10v-38h8v38zM20 -10v-38h8v38zM-34 -48h68v9h-68z" fill="#ffd0df" />
    <path d="M-28 -48Q-28 -82 0 -88Q28 -82 28 -48z" fill="#ff5c8a" />
    <path className="l" d="M0 -88v-16M-14 -50q0 -24 14 -36q14 12 14 36" />
  </>
);
/** The pointed stones on the walls of an old fort. */
export const merlons = (count: number, wide: number, high: number) =>
  range(count)
    .map(
      () =>
        `v${-high * 0.55}q${wide * 0.12} ${-high * 0.45} ${wide * 0.4} ${-high * 0.45}q${wide * 0.28} 0 ${wide * 0.4} ${high * 0.45}v${high * 0.55}h${wide * 0.2}`
    )
    .join('');
export const Tower = thing(
  <>
    <path d={`M-32 0v-92h-6v-12${merlons(4, 19, 18)}v12h-6V0z`} fill="#ffcf57" />
    <path className="l" d="M-32 -92h64M0 -122v-32" />
    <path d="M1 -154l30 9l-30 10z" fill="#ff5a3c" />
    <path d="M-7 -40v-18a7 8 0 0 1 14 0v18z" className="k" />
  </>
);
