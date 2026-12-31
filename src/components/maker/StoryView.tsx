import React, { useEffect, useRef } from 'react';
import photo from '../../assets/maker/shalin.webp';
import '../../styles/maker.css';
import { PageHead } from '../PageHead';
import { Maker } from './Maker';
import { playStory } from './playStory';

interface StoryViewProps {
  onGoHome: () => void;
  onOpenQuickMenu: () => void;
}

/** Who made this. It has a page of its own, so it never stands between a student and his playlists. The footer leads here. */
export const StoryView: React.FC<StoryViewProps> = ({ onGoHome, onOpenQuickMenu }) => {
  const place = useRef<HTMLDivElement | null>(null);
  useEffect(() => playStory(place.current!.querySelector<HTMLElement>('.maker')!), []);
  return (
    <>
      <PageHead title="Shalin’s story" about="One student was tired of pressing back" onGoHome={onGoHome} onOpenQuickMenu={onOpenQuickMenu} />
      <div className="page-body">
        <div ref={place} className="maker-place">
          <Maker photo={photo} />
        </div>
      </div>
    </>
  );
};
