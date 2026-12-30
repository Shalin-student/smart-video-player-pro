import React, { useEffect, useRef } from 'react';
import photo from '../../assets/maker/shalin.webp';
import '../../styles/maker.css';
import { Maker } from './Maker';
import { playStory } from './playStory';

export const MakerCard: React.FC = () => {
  const place = useRef<HTMLDivElement | null>(null);
  useEffect(() => playStory(place.current!.querySelector<HTMLElement>('.maker')!), []);
  return (
    <div ref={place}>
      <Maker photo={photo} />
    </div>
  );
};
