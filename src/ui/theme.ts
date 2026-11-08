import { useColorScheme } from 'react-native';

const light = {
  canvas: '#F7F6F2',
  surface: '#FFFFFF',
  text: '#1F2933',
  secondary: '#52606D',
  accent: '#255D4B',
  onAccent: '#FFFFFF',
  softAccent: '#E6EFE8',
  border: '#D9DEDC',
  error: '#9C2F2F',
};
const dark = {
  canvas: '#121917',
  surface: '#1C2722',
  text: '#F2F5F3',
  secondary: '#B5C2BA',
  accent: '#99D1BA',
  onAccent: '#14241D',
  softAccent: '#253C31',
  border: '#42534A',
  error: '#F2A8A5',
};
export function useTheme() {
  const isDark = useColorScheme() === 'dark';
  return { colors: isDark ? dark : light, isDark };
}
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, gutter: 20, xl: 24, xxl: 32 };
