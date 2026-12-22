import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface ProSelectOption {
  value: string;
  label: string;
  badge?: string;
  sublabel?: string;
  accent?: boolean;
}

interface ProSelectProps {
  value: string;
  options: ProSelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  size?: 'sm' | 'md';
  className?: string;
  disabled?: boolean;
}

export const ProSelect: React.FC<ProSelectProps> = ({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = 'Select an option...',
  size = 'md',
  className = '',
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      const idx = options.findIndex((o) => o.value === value);
      setHighlightIdx(idx >= 0 ? idx : 0);
    }
  }, [open, options, value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => (options.length > 0 ? (i + 1) % options.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => (options.length > 0 ? (i - 1 + options.length) % options.length : 0));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const target = options[highlightIdx];
      if (target) {
        onChange(target.value);
        setOpen(false);
      }
    }
  };

  return (
    <div
      ref={wrapRef}
      className={`pro-select-wrap size-${size} ${open ? 'is-open' : ''} ${disabled ? 'is-disabled' : ''} ${className}`}
    >
      <button
        type="button"
        className="pro-select-trigger"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((o) => !o)}
        onKeyDown={handleKeyDown}
      >
        <span className="pro-select-value">
          <span className="pro-select-label">{selected ? selected.label : placeholder}</span>
          {selected?.badge && <span className="pro-select-badge">{selected.badge}</span>}
        </span>
        <ChevronDown size={size === 'sm' ? 14 : 16} className={`pro-select-chevron ${open ? 'rotated' : ''}`} />
      </button>

      {open && (
        <div ref={listRef} className="pro-select-menu" role="listbox" aria-label={ariaLabel}>
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightIdx;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`pro-select-option ${isSelected ? 'is-selected' : ''} ${
                  isHighlighted ? 'is-highlighted' : ''
                } ${opt.accent ? 'is-accent' : ''}`}
                onMouseEnter={() => setHighlightIdx(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span className="pro-select-opt-main">
                  <span className="pro-select-opt-label">{opt.label}</span>
                  {opt.sublabel && <span className="pro-select-opt-sub">{opt.sublabel}</span>}
                </span>
                <span className="pro-select-opt-right">
                  {opt.badge && <span className="pro-select-opt-badge">{opt.badge}</span>}
                  {isSelected && <Check size={14} strokeWidth={2.8} className="pro-select-check" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
