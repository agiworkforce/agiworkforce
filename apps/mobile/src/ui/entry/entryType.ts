import type { TextStyle } from 'react-native';

/** The website's text sizes for its sign-in card, in points. */
export const entryType = {
  heading: { fontSize: 28, lineHeight: 33, fontWeight: '600', letterSpacing: -0.8 },
  sheetHeading: { fontSize: 24, lineHeight: 29, fontWeight: '600', letterSpacing: -0.6 },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 24 },
  control: { fontSize: 16, lineHeight: 22, letterSpacing: -0.16 },
  label: { fontSize: 15, lineHeight: 22, fontWeight: '500' },
  note: { fontSize: 14, lineHeight: 21 },
} as const satisfies Record<string, TextStyle>;
