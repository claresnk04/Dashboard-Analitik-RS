import React from 'react';
import { useTextScale } from '../context/TextScaleContext';

type TextSizeToggleProps = {
  compact?: boolean;
  className?: string;
};

export function TextSizeToggle({ compact = false, className = '' }: TextSizeToggleProps) {
  const { textScale, setTextScale } = useTextScale();

  return (
    <div
      className={`text-size-toggle${compact ? ' is-compact' : ''}${className ? ` ${className}` : ''}`}
      role="group"
      aria-label="Ukuran teks tampilan"
    >
      <button
        type="button"
        className={`text-size-toggle-btn text-size-toggle-btn--normal${textScale === 'normal' ? ' is-active' : ''}`}
        aria-pressed={textScale === 'normal'}
        aria-label="Ukuran teks normal (A)"
        title="Ukuran teks normal"
        onClick={() => setTextScale('normal')}
      >
        A
      </button>
      <button
        type="button"
        className={`text-size-toggle-btn text-size-toggle-btn--large${textScale === 'large' ? ' is-active' : ''}`}
        aria-pressed={textScale === 'large'}
        aria-label="Ukuran teks besar (A+)"
        title="Ukuran teks besar"
        onClick={() => setTextScale('large')}
      >
        A+
      </button>
    </div>
  );
}
