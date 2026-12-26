import { Link } from 'expo-router';
import { Pressable } from 'react-native';
import { AppText } from './primitives';
import { useTheme } from './theme';

const policyLinks = [
  { label: 'Privacy Policy', href: 'https://dialent.app/privacy' },
  {
    label: 'Terms of Use',
    href: 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/',
  },
] as const;

export function PolicyLinks() {
  const { colors } = useTheme();
  return policyLinks.map(({ href, label }) => (
    <Link key={href} href={href} asChild>
      <Pressable
        accessibilityRole="link"
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: 'center',
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <AppText style={{ color: colors.accent }}>{label}</AppText>
      </Pressable>
    </Link>
  ));
}
