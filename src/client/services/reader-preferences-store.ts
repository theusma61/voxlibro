import type { ReaderTheme } from '../../shared/domain/settings';

export type AppleReaderTheme =
  | 'original'
  | 'quiet'
  | 'paper'
  | 'bold'
  | 'calm'
  | 'focus'
  | 'night';

export type ReaderFontFamily = 'newyork' | 'charter' | 'sans';
export type ReaderLeading = 'compact' | 'normal' | 'wide';
export type ReaderNotesMode = 'margin' | 'inline' | 'off';
export type ReaderHighlightMode = 'bg' | 'underline' | 'focus';
export type LibraryLayout = 'grid' | 'list';
export type LibraryAppearance = 'light' | 'dark';

export interface ReaderPreferences {
  readerTheme: AppleReaderTheme;
  fontFamily: ReaderFontFamily;
  fontSize: number;
  leading: ReaderLeading;
  notesMode: ReaderNotesMode;
  highlightMode: ReaderHighlightMode;
  libraryLayout: LibraryLayout;
  showTitlesBelowCover: boolean;
  libraryAppearance: LibraryAppearance;
}

export interface ReaderThemeMeta {
  id: AppleReaderTheme;
  name: string;
  bg: string;
  fg: string;
  muted: string;
  surface: string;
  dark: boolean;
  weight?: number;
}

export const READER_THEMES: Record<AppleReaderTheme, ReaderThemeMeta> = {
  original: {
    id: 'original',
    name: 'Original',
    bg: '#ffffff',
    fg: '#1d1d1f',
    muted: '#86868b',
    surface: '#ffffff',
    dark: false,
  },
  quiet: {
    id: 'quiet',
    name: 'Quiet',
    bg: '#48484c',
    fg: '#e4e4e7',
    muted: '#a9a9ae',
    surface: '#5a5a5f',
    dark: true,
  },
  paper: {
    id: 'paper',
    name: 'Papel',
    bg: '#f3f0e8',
    fg: '#2b2823',
    muted: '#8b857a',
    surface: '#fbf9f4',
    dark: false,
  },
  bold: {
    id: 'bold',
    name: 'Negrito',
    bg: '#ffffff',
    fg: '#000000',
    muted: '#6e6e73',
    surface: '#ffffff',
    dark: false,
    weight: 600,
  },
  calm: {
    id: 'calm',
    name: 'Calmo',
    bg: '#eee2c6',
    fg: '#3a2e20',
    muted: '#86715a',
    surface: '#f7eedb',
    dark: false,
  },
  focus: {
    id: 'focus',
    name: 'Foco',
    bg: '#fbf5e2',
    fg: '#1f1c15',
    muted: '#8e8770',
    surface: '#fffbef',
    dark: false,
  },
  night: {
    id: 'night',
    name: 'Noite',
    bg: '#121212',
    fg: '#d8d5cf',
    muted: '#9b9791',
    surface: '#222222',
    dark: true,
  },
};

export const READER_THEME_ORDER: readonly AppleReaderTheme[] = [
  'original',
  'quiet',
  'paper',
  'bold',
  'calm',
  'focus',
  'night',
];

export const FONT_STACKS: Record<ReaderFontFamily, string> = {
  newyork: "'New York', 'Newsreader', 'Iowan Old Style', Georgia, serif",
  charter: "'Charter', 'Bitstream Charter', 'Newsreader', Georgia, serif",
  sans: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Plus Jakarta Sans', system-ui, sans-serif",
};

export const FONT_LABELS: Record<ReaderFontFamily, string> = {
  newyork: 'New York',
  charter: 'Charter',
  sans: 'Sem serifa',
};

export const LEADING_VALUES: Record<ReaderLeading, number> = {
  compact: 1.5,
  normal: 1.7,
  wide: 1.92,
};

export const LEADING_LABELS: Record<ReaderLeading, string> = {
  compact: 'Compacta',
  normal: 'Normal',
  wide: 'Ampla',
};

export const DEFAULT_READER_PREFERENCES: ReaderPreferences = {
  readerTheme: 'original',
  fontFamily: 'newyork',
  fontSize: 20,
  leading: 'normal',
  notesMode: 'margin',
  highlightMode: 'bg',
  libraryLayout: 'grid',
  showTitlesBelowCover: false,
  libraryAppearance: 'light',
};

const STORAGE_KEY = 'voxlibro.reader.preferences.v1';

const VALID_READER_THEMES = new Set<string>(Object.keys(READER_THEMES));
const VALID_FONTS = new Set<string>(Object.keys(FONT_STACKS));
const VALID_LEADINGS = new Set<string>(Object.keys(LEADING_VALUES));
const VALID_NOTES_MODES = new Set<string>(['margin', 'inline', 'off']);
const VALID_HIGHLIGHT_MODES = new Set<string>(['bg', 'underline', 'focus']);
const VALID_LAYOUTS = new Set<string>(['grid', 'list']);
const VALID_APPEARANCES = new Set<string>(['light', 'dark']);

export function clampFontSize(size: number): number {
  if (!Number.isFinite(size)) return DEFAULT_READER_PREFERENCES.fontSize;
  return Math.min(28, Math.max(14, Math.round(size)));
}

export function loadReaderPreferences(): ReaderPreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_READER_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_READER_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<ReaderPreferences>;
    return {
      readerTheme:
        parsed.readerTheme && VALID_READER_THEMES.has(parsed.readerTheme)
          ? parsed.readerTheme
          : DEFAULT_READER_PREFERENCES.readerTheme,
      fontFamily:
        parsed.fontFamily && VALID_FONTS.has(parsed.fontFamily)
          ? parsed.fontFamily
          : DEFAULT_READER_PREFERENCES.fontFamily,
      fontSize:
        typeof parsed.fontSize === 'number'
          ? clampFontSize(parsed.fontSize)
          : DEFAULT_READER_PREFERENCES.fontSize,
      leading:
        parsed.leading && VALID_LEADINGS.has(parsed.leading)
          ? parsed.leading
          : DEFAULT_READER_PREFERENCES.leading,
      notesMode:
        parsed.notesMode && VALID_NOTES_MODES.has(parsed.notesMode)
          ? parsed.notesMode
          : DEFAULT_READER_PREFERENCES.notesMode,
      highlightMode:
        parsed.highlightMode && VALID_HIGHLIGHT_MODES.has(parsed.highlightMode)
          ? parsed.highlightMode
          : DEFAULT_READER_PREFERENCES.highlightMode,
      libraryLayout:
        parsed.libraryLayout && VALID_LAYOUTS.has(parsed.libraryLayout)
          ? parsed.libraryLayout
          : DEFAULT_READER_PREFERENCES.libraryLayout,
      showTitlesBelowCover:
        typeof parsed.showTitlesBelowCover === 'boolean'
          ? parsed.showTitlesBelowCover
          : DEFAULT_READER_PREFERENCES.showTitlesBelowCover,
      libraryAppearance:
        parsed.libraryAppearance && VALID_APPEARANCES.has(parsed.libraryAppearance)
          ? parsed.libraryAppearance
          : DEFAULT_READER_PREFERENCES.libraryAppearance,
    };
  } catch {
    return { ...DEFAULT_READER_PREFERENCES };
  }
}

export function saveReaderPreferences(prefs: ReaderPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors in restricted private browsing modes
  }
}

export function mapAppleThemeToFirestoreTheme(theme: AppleReaderTheme): ReaderTheme {
  if (theme === 'calm') return 'sepia';
  if (theme === 'quiet' || theme === 'night') return 'ink';
  return 'paper';
}

/**
 * Sets semantic palette variables directly on document.documentElement so Radix portals
 * (mounted on document.body) always inherit the active Library or Reader theme.
 */
export function applyRootPalette(mode: 'library' | 'reader', prefs: ReaderPreferences): void {
  if (typeof document === 'undefined') return;

  let dark: boolean;
  let bg: string;
  let fg: string;
  let muted: string;
  let surface: string;

  if (mode === 'reader') {
    const theme = READER_THEMES[prefs.readerTheme];
    dark = theme.dark;
    bg = theme.bg;
    fg = theme.fg;
    muted = theme.muted;
    surface = theme.surface;
  } else {
    dark = prefs.libraryAppearance === 'dark';
    bg = dark ? '#000000' : '#ffffff';
    fg = dark ? '#f5f5f7' : '#1d1d1f';
    muted = dark ? '#98989d' : '#6e6e73';
    surface = dark ? '#1c1c1e' : '#ffffff';
  }

  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.setAttribute('data-theme', mode === 'reader' ? mapAppleThemeToFirestoreTheme(prefs.readerTheme) : dark ? 'ink' : 'paper');

  root.style.setProperty('--bg', bg);
  root.style.setProperty('--fg', fg);
  root.style.setProperty('--muted', muted);
  root.style.setProperty('--surface', surface);
  root.style.setProperty('--line', dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.1)');
  root.style.setProperty('--line-strong', dark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(0, 0, 0, 0.22)');
  root.style.setProperty('--fill', dark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(0, 0, 0, 0.05)');
  root.style.setProperty('--fill-strong', dark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.09)');
  root.style.setProperty('--accent', dark ? '#e39465' : '#b8502c');
  root.style.setProperty('--accent-hover', dark ? '#eaa67d' : '#9e4122');
  root.style.setProperty('--accent-fg', dark ? '#171310' : '#ffffff');
  root.style.setProperty('--danger', dark ? '#ff6961' : '#c9342b');
  root.style.setProperty('--danger-soft', dark ? 'rgba(255, 105, 97, 0.16)' : 'rgba(201, 52, 43, 0.11)');
  root.style.setProperty('--success', dark ? '#5ab683' : '#256b48');
  root.style.setProperty('--success-soft', dark ? 'rgba(90, 182, 131, 0.16)' : 'rgba(37, 107, 72, 0.11)');
  root.style.setProperty('--warning', dark ? '#e3a74f' : '#9a5b10');
  root.style.setProperty('--warning-soft', dark ? 'rgba(227, 167, 79, 0.16)' : 'rgba(154, 91, 16, 0.11)');
  root.style.setProperty('--seg-active', dark ? 'rgba(255, 255, 255, 0.2)' : surface);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', bg);
  }
}
