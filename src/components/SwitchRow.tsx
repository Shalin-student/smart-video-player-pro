import React from 'react';

interface SwitchRowProps {
  label: React.ReactNode;
  note?: React.ReactNode;
  on: boolean;
  testId?: string;
  onChange: (on: boolean) => void;
}

/** A line with an on/off switch. */
export const SwitchRow: React.FC<SwitchRowProps> = ({ label, note, on, testId, onChange }) => (
  <button type="button" role="switch" aria-checked={on} className="switch-row" data-testid={testId} onClick={() => onChange(!on)}>
    <span className="switch-row-text">
      <span>{label}</span>
      {note}
    </span>
    <span className={`switch ${on ? 'is-on' : ''}`} aria-hidden="true" />
  </button>
);
