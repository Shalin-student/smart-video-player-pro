import React from 'react';
import { BarChart3, BookOpen, Calendar, Download, Home, Layers, Orbit, Search, Sliders, Trophy, Users } from 'lucide-react';
import { Window } from '../components/Window';
import { AppView, ThemeMode } from '../types/player';

export const THEMES: { id: ThemeMode; label: string; swatches: [string, string, string]; bar: string }[] = [
  { id: 'neobrutalism', label: 'Neo', swatches: ['#f5f0e4', '#4452ff', '#ffe033'], bar: '#4452ff' },
  { id: 'obsidian', label: 'Obsidian', swatches: ['#0c0d12', '#5b5ded', '#fbbf24'], bar: '#0c0d10' },
  { id: 'alabaster', label: 'Alabaster', swatches: ['#f7f7f5', '#2563eb', '#0f172a'], bar: '#f7f7f5' },
  { id: 'oled', label: 'OLED', swatches: ['#000000', '#38bdf8', '#34d399'], bar: '#000000' },
];

interface QuickMenuProps {
  theme: ThemeMode;
  canInstall: boolean;
  onClose: () => void;
  onNavigate: (view: AppView) => void;
  onInstall: () => void;
  onCustomize: () => void;
  onSearch: () => void;
  onCards: () => void;
  onTogether: () => void;
  onTheme: (theme: ThemeMode) => void;
}

export const QuickMenu: React.FC<QuickMenuProps> = ({
  theme,
  canInstall,
  onClose,
  onNavigate,
  onInstall,
  onCustomize,
  onSearch,
  onCards,
  onTogether,
  onTheme,
}) => {
  const items: { label: string; color: string; icon: React.ReactNode; run: () => void }[] = [
    { label: 'My playlists', color: 'is-blue', icon: <Home size={18} />, run: () => onNavigate('home') },
    { label: 'Universe', color: 'is-ink', icon: <Orbit size={18} />, run: () => onNavigate('universe') },
    { label: 'My progress', color: 'is-mint', icon: <BarChart3 size={18} />, run: () => onNavigate('analytics') },
    { label: 'Rank and quests', color: 'is-pink', icon: <Trophy size={18} />, run: () => onNavigate('rank') },
    { label: 'Study plan', color: 'is-lavender', icon: <Calendar size={18} />, run: () => onNavigate('planning') },
    { label: 'Flashcards', color: 'is-yellow', icon: <Layers size={18} />, run: onCards },
    { label: 'Watch together', color: 'is-orange', icon: <Users size={18} />, run: onTogether },
    { label: 'Search', color: '', icon: <Search size={18} />, run: onSearch },
    { label: 'Customize', color: '', icon: <Sliders size={18} />, run: onCustomize },
    { label: 'Guide', color: '', icon: <BookOpen size={18} />, run: () => onNavigate('docs') },
    ...(canInstall ? [{ label: 'Install app', color: '', icon: <Download size={18} />, run: onInstall }] : []),
  ];
  return (
    <Window title="Menu" onClose={onClose}>
      <div className="menu-grid">
        {items.map(({ label, color, icon, run }) => (
          <button
            key={label}
            type="button"
            className={`btn ${color}`}
            onClick={() => {
              onClose();
              run();
            }}
          >
            {icon} {label}
          </button>
        ))}
      </div>
      <div className="menu-themes" role="group" aria-label="Theme">
        {THEMES.map(({ id, label, swatches }) => (
          <button key={id} type="button" className="chip" aria-pressed={theme === id} onClick={() => onTheme(id)}>
            <span className="swatches">
              {swatches.map((color) => (
                <span key={color} style={{ background: color }} />
              ))}
            </span>
            {label}
          </button>
        ))}
      </div>
    </Window>
  );
};
