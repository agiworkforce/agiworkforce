import { agiMobileEntryColors } from '@agiworkforce/design-tokens';
import { useTheme } from '@/src/ui/theme';

export type EntryColors = { [K in keyof typeof agiMobileEntryColors.light]: string };

export function entryColors(isDark: boolean, isHighContrast = false): EntryColors {
  const paper: EntryColors = isDark ? agiMobileEntryColors.dark : agiMobileEntryColors.light;
  if (!isHighContrast) return paper;
  return {
    ...paper,
    cardEdge: paper.ink,
    line: paper.ink,
    lineStrong: paper.ink,
    control: paper.ink,
    text: paper.ink,
  };
}

/** The website's paper in the theme the person's device or settings ask for. */
export function useEntryColors(): EntryColors {
  const { isDark, isHighContrast } = useTheme();
  return entryColors(isDark, isHighContrast);
}
