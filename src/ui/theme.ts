import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, useColorScheme } from 'react-native';

const light = {
  canvas: '#F4F7FD',
  surface: '#FFFFFF',
  text: '#121D26',
  secondary: '#52606D',
  accent: '#054535',
  accentTone: '#255D4B',
  onAccent: '#FFFFFF',
  softAccent: '#B5EFD7',
  soft: '#EBF2FD',
  inset: '#E3EEFD',
  insetStrong: '#DCE6F5',
  tag: '#D4E3F3',
  border: '#DEE7F1',
  errorSoft: '#FFDBD7',
  error: '#9C2F2F',
};
const dark = {
  canvas: '#121A23',
  surface: '#1B2631',
  text: '#F2F5F3',
  secondary: '#BAC8D6',
  accent: '#99D1BA',
  accentTone: '#9BD5BC',
  onAccent: '#14241D',
  softAccent: '#253C31',
  soft: '#222F3F',
  inset: '#27364A',
  insetStrong: '#304158',
  tag: '#34465C',
  border: '#354558',
  errorSoft: '#4E292B',
  error: '#F2A8A5',
};
export function useTheme() {
  const isDark = useColorScheme() === 'dark';
  return { colors: isDark ? dark : light, isDark };
}
export const largeTextScale = 1.4;

export function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(
    Platform.OS === 'web' ? false : null,
  );
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let mounted = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      changed = true;
      setReduceMotion(enabled);
    });
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted && !changed) setReduceMotion(enabled);
      })
      .catch(() => {
        if (mounted && !changed) setReduceMotion(true);
      });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  return reduceMotion;
}
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, gutter: 20, xl: 24, xxl: 32 };
export const fonts = {
  sans: 'Inter',
  medium: 'InterMedium',
  semibold: 'InterSemibold',
  serif: 'Newsreader',
  serifRegular: 'NewsreaderRegular',
  italic: 'NewsreaderItalic',
};
