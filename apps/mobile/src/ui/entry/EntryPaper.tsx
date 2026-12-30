import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Pattern, Rect, Stop } from 'react-native-svg';
import { useEntryColors } from './useEntryColors';

const SQUARE = 40;
// The site lets its squares run out over the lower part of the page.
const FADE_FROM = 0.55;

/** The website's squared paper. It is a ground, so it takes no touch and says nothing. */
export function EntryPaper() {
  const colors = useEntryColors();
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern
            id={`squares-${id}`}
            width={SQUARE}
            height={SQUARE}
            patternUnits="userSpaceOnUse"
          >
            <Path
              d={`M ${SQUARE} 0.5 H 0.5 V ${SQUARE}`}
              fill="none"
              stroke={colors.square}
              strokeWidth={1}
            />
          </Pattern>
          <LinearGradient id={`paper-${id}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={FADE_FROM} stopColor={colors.ground} stopOpacity={0} />
            <Stop offset={1} stopColor={colors.ground} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#squares-${id})`} />
        <Rect width="100%" height="100%" fill={`url(#paper-${id})`} />
      </Svg>
    </View>
  );
}
