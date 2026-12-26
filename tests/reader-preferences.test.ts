import { describe, expect, it } from 'vitest';
import {
  DEFAULT_READER_PREFERENCES,
  clampFontSize,
  mapAppleThemeToFirestoreTheme,
  mergeReaderPreferences,
  resolveIsDarkAppearance,
} from '../src/client/services/reader-preferences-store.js';

describe('reader-preferences dark mode', () => {
  it('resolves light, dark, and system appearances accurately', () => {
    expect(resolveIsDarkAppearance('light', false)).toBe(false);
    expect(resolveIsDarkAppearance('light', true)).toBe(false);
    expect(resolveIsDarkAppearance('dark', false)).toBe(true);
    expect(resolveIsDarkAppearance('dark', true)).toBe(true);
    expect(resolveIsDarkAppearance('system', false)).toBe(false);
    expect(resolveIsDarkAppearance('system', true)).toBe(true);
  });

  it('syncs reader theme polarity when toggling global dark mode and remembers last theme per polarity', () => {
    const start = { ...DEFAULT_READER_PREFERENCES };
    expect(start.libraryAppearance).toBe('light');
    expect(start.readerTheme).toBe('original');

    // User picks Papel in light mode
    const withPaper = mergeReaderPreferences(start, { readerTheme: 'paper' }, false);
    expect(withPaper.readerTheme).toBe('paper');
    expect(withPaper.lastLightReaderTheme).toBe('paper');

    // User enables dark mode globally -> switches reader to default dark ('night')
    const switchedDark = mergeReaderPreferences(withPaper, { libraryAppearance: 'dark' }, false);
    expect(switchedDark.libraryAppearance).toBe('dark');
    expect(switchedDark.readerTheme).toBe('night');
    expect(switchedDark.lastLightReaderTheme).toBe('paper');

    // User picks Quiet inside reader
    const withQuiet = mergeReaderPreferences(switchedDark, { readerTheme: 'quiet' }, false);
    expect(withQuiet.readerTheme).toBe('quiet');
    expect(withQuiet.lastDarkReaderTheme).toBe('quiet');

    // User toggles back to light mode -> restores remembered 'paper'
    const backToLight = mergeReaderPreferences(withQuiet, { libraryAppearance: 'light' }, false);
    expect(backToLight.readerTheme).toBe('paper');
    expect(backToLight.lastDarkReaderTheme).toBe('quiet');

    // User switches to system when OS prefers dark -> restores remembered 'quiet'
    const systemDark = mergeReaderPreferences(backToLight, { libraryAppearance: 'system' }, true);
    expect(systemDark.libraryAppearance).toBe('system');
    expect(systemDark.readerTheme).toBe('quiet');
  });

  it('keeps explicit reader theme selection even when different from library polarity', () => {
    const darkState = mergeReaderPreferences(
      DEFAULT_READER_PREFERENCES,
      { libraryAppearance: 'dark' },
      false
    );
    const calmInDark = mergeReaderPreferences(darkState, { readerTheme: 'calm' }, false);
    expect(calmInDark.libraryAppearance).toBe('dark');
    expect(calmInDark.readerTheme).toBe('calm');
    expect(calmInDark.lastLightReaderTheme).toBe('calm');
  });

  it('maps Apple Books themes to Firestore themes and clamps font sizes', () => {
    expect(mapAppleThemeToFirestoreTheme('original')).toBe('paper');
    expect(mapAppleThemeToFirestoreTheme('calm')).toBe('sepia');
    expect(mapAppleThemeToFirestoreTheme('night')).toBe('ink');
    expect(mapAppleThemeToFirestoreTheme('quiet')).toBe('ink');
    expect(clampFontSize(10)).toBe(14);
    expect(clampFontSize(40)).toBe(28);
    expect(clampFontSize(Number.NaN)).toBe(20);
  });
});
