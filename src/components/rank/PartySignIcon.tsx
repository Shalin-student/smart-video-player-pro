import React from 'react';
import { Crown, IndianRupee, Rocket, Send } from 'lucide-react';
import '../../styles/party.css';
import type { PartySign } from '../../game/parties';

const SIGNS: Record<PartySign, React.ReactNode> = {
  flower: '✿',
  star: '★',
  spark: '✦',
  dot: '●',
  plane: <Send size="1.25em" fill="currentColor" stroke="#0a0a0a" />,
  coin: (
    <span className="party-coin">
      <IndianRupee size="0.8em" strokeWidth={3.4} />
    </span>
  ),
  rocket: <Rocket size="1.4em" fill="currentColor" stroke="#0a0a0a" />,
  crown: <Crown size="1.3em" fill="currentColor" stroke="#0a0a0a" />,
};

/** One of the things that fly over the screen after a finished lecture. */
export const PartySignIcon: React.FC<{ sign: PartySign }> = ({ sign }) => <>{SIGNS[sign]}</>;
