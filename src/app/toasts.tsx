import React, { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles } from 'lucide-react';
import { useTopLayer } from './BreakMessage';

export type Tone = 'default' | 'success' | 'info';
interface Toast {
  id: number;
  text: string;
  tone: Tone;
  button?: { label: string; run: () => void };
}

const SHOWN_MS = 3200;

/** Short messages. They live outside of the app's own state, so a message never redraws the app. */
export class ToastStore {
  private toasts: Toast[] = [];
  private nextId = 1;
  private readonly listeners = new Set<() => void>();

  show = (text: string, tone: Tone = 'default', button?: Toast['button']): void => {
    const id = this.nextId++;
    this.set([...this.toasts.slice(-2), { id, text, tone, button }]);
    window.setTimeout(() => this.set(this.toasts.filter((toast) => toast.id !== id)), (button ? 2 : 1) * SHOWN_MS + text.length * 25);
  };

  get = (): Toast[] => this.toasts;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(toasts: Toast[]): void {
    this.toasts = toasts;
    this.listeners.forEach((listener) => listener());
  }
}

/** The box is always there, so that screen readers announce new messages. */
export const ToastStack: React.FC<{ store: ToastStore; children?: React.ReactNode }> = ({ store, children }) => {
  const toasts = useSyncExternalStore(store.subscribe, store.get);
  const host = useTopLayer();
  return createPortal(
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast-item ${toast.tone}`}>
          <Sparkles size={14} />
          <span>{toast.text}</span>
          {toast.button && (
            <button type="button" className="btn is-small" onClick={toast.button.run}>
              {toast.button.label}
            </button>
          )}
        </div>
      ))}
      {children}
    </div>,
    host
  );
};

const PIECES = Array.from({ length: 14 }, (_, i) => ({
  background: ['#ffe033', '#ff6b9d', '#4ade80', '#1e4ee8', '#c4b5fd'][i % 5],
  '--dx': `${((i * 53) % 230) - 115}px`,
  '--dy': `${45 + ((i * 37) % 100)}px`,
  '--rot': `${((i * 97) % 420) - 210}deg`,
}));

/** Coloured paper for a finished lecture. `burst` changes for every new one. */
export const Confetti: React.FC<{ burst: number }> = ({ burst }) =>
  burst === 0 ? null : (
    <div key={burst} className="confetti-layer" aria-hidden="true">
      {PIECES.map((style, i) => (
        <span key={i} className="confetti-piece" style={style as React.CSSProperties} />
      ))}
    </div>
  );
