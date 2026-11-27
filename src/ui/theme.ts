import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, useColorScheme } from 'react-native';

const light = {
  canvas: '#F7F6F2',
  surface: '#FFFFFF',
  text: '#1F2933',
  secondary: '#52606D',
  accent: '#255D4B',
  accentTone: '#255D4B',
  onAccent: '#FFFFFF',
  softAccent: '#E4EDE7',
  soft: '#EFEDE7',
  inset: '#EDEBE5',
  insetStrong: '#E5E9E6',
  tag: '#EDEBE5',
  border: '#E5E9E6',
  outline: '#D8DFDB',
  dim: '#AEB6BD',
  hero: '#255D4B',
  heroText: '#FFFFFF',
  heroLabel: '#B5EFD7',
  heroButton: '#FFFFFF',
  heroButtonText: '#054535',
  scrim: 'rgba(18,25,23,.38)',
  errorSoft: '#FFDBD7',
  error: '#9C2F2F',
};
const dark = {
  canvas: '#121917',
  surface: '#1C2722',
  text: '#F2F5F3',
  secondary: '#B5C2BA',
  accent: '#99D1BA',
  accentTone: '#9BD5BC',
  onAccent: '#14241D',
  softAccent: '#253C31',
  soft: '#26332D',
  inset: '#26332D',
  insetStrong: '#2C3A34',
  tag: '#26332D',
  border: '#2C3A34',
  outline: '#3A4A43',
  dim: '#5E6E66',
  hero: '#1F3A30',
  heroText: '#F2F5F3',
  heroLabel: '#99D1BA',
  heroButton: '#99D1BA',
  heroButtonText: '#14241D',
  scrim: 'rgba(0,0,0,.55)',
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
