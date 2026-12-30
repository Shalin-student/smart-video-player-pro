import React from 'react';
import { ArrowLeft, Menu } from 'lucide-react';

interface PageHeadProps {
  title: string;
  about: string;
  onGoHome: () => void;
  onOpenQuickMenu: () => void;
}

export const PageHead: React.FC<PageHeadProps> = ({ title, about, onGoHome, onOpenQuickMenu }) => (
  <header className="page-head">
    <button type="button" className="btn is-icon" onClick={onGoHome} aria-label="Home" title="Home">
      <ArrowLeft size={19} strokeWidth={2.6} />
    </button>
    <div className="page-head-text">
      <h1>{title}</h1>
      <p>{about}</p>
    </div>
    <button type="button" className="btn is-icon" onClick={onOpenQuickMenu} aria-label="Open menu" title="Menu">
      <Menu size={19} strokeWidth={2.5} />
    </button>
  </header>
);
