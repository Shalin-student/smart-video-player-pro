import React from 'react';

/** The player's own icons: full, simple shapes that everybody knows from video apps. */
const Icon: React.FC<{ size?: number; children: React.ReactNode }> = ({ size = 24, children }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {children}
  </svg>
);
type IconProps = { size?: number };
const TRIANGLE = 'M6 4.3v15.4c0 .9 1 1.4 1.7.9l12-7.7a1.1 1.1 0 0 0 0-1.8l-12-7.7C7 2.9 6 3.4 6 4.3z';
const SKIP = 'M4.5 5v14c0 .8.9 1.3 1.6.8l10.3-7a1 1 0 0 0 0-1.6l-10.3-7c-.7-.5-1.6 0-1.6.8z';

export const PlayIcon: React.FC<IconProps> = ({ size }) => (
  <Icon size={size}>
    <path d={TRIANGLE} />
  </Icon>
);
export const PauseIcon: React.FC<IconProps> = ({ size }) => (
  <Icon size={size}>
    <rect x="5" y="3.5" width="5" height="17" rx="1.3" />
    <rect x="14" y="3.5" width="5" height="17" rx="1.3" />
  </Icon>
);
export const NextIcon: React.FC<IconProps> = ({ size }) => (
  <Icon size={size}>
    <path d={SKIP} />
    <rect x="17.5" y="4.2" width="2.6" height="15.6" rx=".9" />
  </Icon>
);
export const PreviousIcon: React.FC<IconProps> = ({ size }) => (
  <Icon size={size}>
    <g transform="matrix(-1 0 0 1 24 0)">
      <path d={SKIP} />
      <rect x="17.5" y="4.2" width="2.6" height="15.6" rx=".9" />
    </g>
  </Icon>
);

const Lines: React.FC<{ size?: number; d: string }> = ({ size = 24, d }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
    <path d={d} />
  </svg>
);
/** Fullscreen on a computer: four corners. */
export const FullscreenIcon: React.FC<IconProps> = ({ size }) => (
  <Lines size={size} d="M4.3 9.5V4.3h5.2M14.5 4.3h5.2v5.2M19.7 14.5v5.2h-5.2M9.5 19.7H4.3v-5.2" />
);
export const LeaveFullscreenIcon: React.FC<IconProps> = ({ size }) => (
  <Lines size={size} d="M9.2 4v5.2H4M20 9.2h-5.2V4M14.8 20v-5.2H20M4 14.8h5.2V20" />
);
/** Fullscreen on a phone: two arrows. */
export const ExpandIcon: React.FC<IconProps> = ({ size }) => (
  <Lines size={size} d="M10.6 10.6 4.8 4.8M4.3 11V4.3H11M13.4 13.4l5.8 5.8M19.7 13v6.7H13" />
);
export const ShrinkIcon: React.FC<IconProps> = ({ size }) => (
  <Lines size={size} d="M3.8 3.8l5.8 5.8M10.1 3.4v6.7H3.4M20.2 20.2l-5.8-5.8M13.9 20.6v-6.7h6.7" />
);
