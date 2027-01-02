import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type TextScale = 'normal' | 'large';

export const TEXT_SCALE_STORAGE_KEY = 'rs_text_scale';

type TextScaleContextValue = {
  textScale: TextScale;
  isLargeText: boolean;
  setTextScale: (scale: TextScale) => void;
  toggleTextScale: () => void;
};

const TextScaleContext = createContext<TextScaleContextValue | null>(null);

export function getStoredTextScale(): TextScale {
  try {
    if (typeof window === 'undefined') return 'normal';
    const stored = window.localStorage.getItem(TEXT_SCALE_STORAGE_KEY);
    return stored === 'large' ? 'large' : 'normal';
  } catch {
    return 'normal';
  }
}

function applyTextScale(scale: TextScale) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.textScale = scale;
}

export function TextScaleProvider({ children }: { children: React.ReactNode }) {
  const [textScale, setTextScaleState] = useState<TextScale>(() => {
    const initial = getStoredTextScale();
    applyTextScale(initial);
    return initial;
  });

  useEffect(() => {
    applyTextScale(textScale);
    try {
      window.localStorage.setItem(TEXT_SCALE_STORAGE_KEY, textScale);
    } catch {
      // Abaikan jika localStorage tidak tersedia.
    }
  }, [textScale]);

  const setTextScale = useCallback((scale: TextScale) => {
    setTextScaleState(scale === 'large' ? 'large' : 'normal');
  }, []);

  const toggleTextScale = useCallback(() => {
    setTextScaleState((current) => (current === 'large' ? 'normal' : 'large'));
  }, []);

  return (
    <TextScaleContext.Provider
      value={{
        textScale,
        isLargeText: textScale === 'large',
        setTextScale,
        toggleTextScale,
      }}
    >
      {children}
    </TextScaleContext.Provider>
  );
}

export function useTextScale() {
  const context = useContext(TextScaleContext);
  if (!context) {
    throw new Error('useTextScale harus digunakan di dalam <TextScaleProvider>.');
  }
  return context;
}
