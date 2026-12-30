import React from 'react';
import { ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  /** Small addition, for example a number of videos. */
  badge?: string;
}

interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  label: string;
  small?: boolean;
}

/** The browser's own list: on a phone that is the large wheel or sheet that people know. */
export const Select: React.FC<SelectProps> = ({ value, options, onChange, label, small }) => (
  <span className={`select ${small ? 'is-small' : ''}`}>
    <select value={value} aria-label={label} onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
          {option.badge ? ` (${option.badge})` : ''}
        </option>
      ))}
    </select>
    <ChevronDown size={17} aria-hidden="true" />
  </span>
);
