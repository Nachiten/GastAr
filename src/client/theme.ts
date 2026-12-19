export type AccentColor = 'violet' | 'emerald' | 'indigo' | 'teal' | 'rose';

export interface AccentOption {
  id: AccentColor;
  label: string;
  swatch: string;
}

export const ACCENT_OPTIONS: AccentOption[] = [
  { id: 'violet', label: 'Violeta', swatch: '#7c3aed' },
  { id: 'emerald', label: 'Esmeralda', swatch: '#047857' },
  { id: 'indigo', label: 'Índigo', swatch: '#4f46e5' },
  { id: 'teal', label: 'Teal', swatch: '#0f766e' },
  { id: 'rose', label: 'Rosa', swatch: '#be123c' },
];

const STORAGE_KEY = 'gastar-accent';

export function readSavedAccent(): AccentColor {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (ACCENT_OPTIONS.some((opt) => opt.id === saved)) {
      return saved as AccentColor;
    }
  } catch {
    // ignore storage errors
  }
  return 'violet';
}

export function applyAccent(accent: AccentColor): void {
  document.documentElement.dataset.accent = accent;
  try {
    window.localStorage.setItem(STORAGE_KEY, accent);
  } catch {
    // ignore storage errors
  }
}
