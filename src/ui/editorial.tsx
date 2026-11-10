import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useRef, type ComponentProps, type ComponentRef, type PropsWithChildren } from 'react';
import {
  AccessibilityInfo,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from './primitives';
import { fonts, largeTextScale, useTheme } from './theme';

export type Glyph = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function Icon({ name, size = 18, color }: { name: Glyph; size?: number; color?: string }) {
  const { colors } = useTheme();
  return (
    <MaterialCommunityIcons
      name={name}
      size={size}
      color={color ?? colors.accent}
      accessible={false}
      aria-hidden
    />
  );
}

export function Masthead({
  title,
  onBack,
  home = false,
  settings = true,
  focusTitle = false,
}: {
  title: string;
  onBack?: () => void;
  home?: boolean;
  settings?: boolean;
  focusTitle?: boolean;
}) {
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const largeText = fontScale > largeTextScale;
  const focusOnNative = focusTitle && Platform.OS !== 'web';
  const heading = useRef<ComponentRef<typeof View>>(null);
  const focusedHeading = useRef<ComponentRef<typeof View>>(null);

  function focusHeading() {
    const target = heading.current;
    if (!target || focusedHeading.current === target) return;
    focusedHeading.current = target;
    void AccessibilityInfo.isScreenReaderEnabled()
      .then((enabled) => {
        if (!enabled) return;
        // Other elements on the review screen are still settling after layout.
        setTimeout(() => {
          if (heading.current === target) AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
        }, 160);
      })
      .catch(() => undefined);
  }
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ backgroundColor: colors.canvas }}>
      <View style={[styles.masthead, { borderColor: colors.border }]}>
        {onBack && <RoundAction icon="chevron-left" label="Go back" onPress={onBack} quiet />}
        {!largeText && (
          <Image
            source={require('../../assets/editorial/mark.png')}
            style={styles.mark}
            accessible={false}
          />
        )}
        {home && width >= 370 && !largeText && (
          <AppText numberOfLines={1} style={[styles.wordmark, { color: colors.accent }]}>
            Repartee
          </AppText>
        )}
        <View
          key={focusOnNative ? 'focus-heading' : 'title'}
          ref={focusOnNative ? heading : undefined}
          accessible={focusOnNative || undefined}
          accessibilityRole={focusOnNative ? 'header' : undefined}
          accessibilityLabel={focusOnNative ? title : undefined}
          onLayout={focusOnNative ? focusHeading : undefined}
          style={styles.mastheadTitleContainer}
        >
          <AppText
            accessibilityRole={focusTitle && !focusOnNative ? 'header' : undefined}
            accessibilityElementsHidden={focusOnNative || undefined}
            importantForAccessibility={focusOnNative ? 'no' : undefined}
            numberOfLines={largeText ? undefined : 1}
            style={[styles.mastheadTitle, largeText && styles.largeMastheadTitle]}
          >
            {title}
          </AppText>
        </View>
        {settings && (
          <RoundAction
            icon="account-outline"
            label="Open settings"
            onPress={() => router.navigate('/settings')}
            filled
            compact
          />
        )}
      </View>
    </SafeAreaView>
  );
}

export function Paper({
  children,
  tone = 'surface',
  style,
}: PropsWithChildren<{
  tone?: 'surface' | 'soft' | 'inset' | 'insetStrong';
  style?: StyleProp<ViewStyle>;
}>) {
  const { colors, isDark } = useTheme();
  return (
    <View
      style={[
        styles.paper,
        !isDark && tone === 'surface' && styles.paperShadow,
        { backgroundColor: colors[tone], borderColor: colors.border },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Pill({
  label,
  tone = 'neutral',
  dot = false,
  icon,
  center = false,
}: {
  label: string;
  tone?: 'neutral' | 'mint' | 'green' | 'soft';
  dot?: boolean;
  icon?: Glyph;
  center?: boolean;
}) {
  const { colors } = useTheme();
  const color =
    tone === 'green' ? colors.onAccent : tone === 'mint' ? colors.accent : colors.secondary;
  const backgroundColor =
    tone === 'green'
      ? colors.accent
      : tone === 'mint'
        ? colors.softAccent
        : tone === 'soft'
          ? colors.soft
          : colors.tag;
  return (
    <View style={[styles.pill, { backgroundColor }, center && { alignSelf: 'center' }]}>
      {dot && <Dot color={tone === 'green' ? colors.onAccent : colors.accent} size={6} />}
      {icon && <Icon name={icon} size={14} color={color} />}
      <AppText
        kind="caption"
        style={{
          color,
          fontFamily: fonts.semibold,
          fontSize: 11,
          lineHeight: 15,
          letterSpacing: 0.35,
          flexShrink: 1,
        }}
      >
        {label}
      </AppText>
    </View>
  );
}

export function Dot({ color, size = 7 }: { color?: string; size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color ?? colors.accent,
      }}
    />
  );
}

export function CaptionRow({
  title,
  detail,
  dot = false,
}: {
  title: string;
  detail?: string | undefined;
  dot?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.captionRow}>
      <View style={[styles.inline, styles.captionLabel]}>
        {dot && <Dot color={colors.error} />}
        <AppText kind="eyebrow" muted style={styles.shrink}>
          {title}
        </AppText>
      </View>
      {Boolean(detail) && (
        <AppText kind="caption" muted style={styles.meta}>
          {detail}
        </AppText>
      )}
    </View>
  );
}

export function TextAction({
  label,
  icon,
  onPress,
  muted = false,
}: {
  label: string;
  icon?: Glyph;
  onPress: () => void;
  muted?: boolean;
}) {
  const { colors } = useTheme();
  const color = muted ? colors.secondary : colors.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.textAction, { opacity: pressed ? 0.6 : 1 }]}
    >
      {icon && <Icon name={icon} color={color} size={20} />}
      <AppText style={{ color, fontFamily: fonts.medium, fontSize: 13, flexShrink: 1 }}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function Action({
  label,
  accessibilityLabel = label,
  icon,
  trailing,
  onPress,
  variant = 'primary',
  disabled = false,
  pill = false,
  small = false,
  maxFontSizeMultiplier,
  style,
}: {
  label: string;
  accessibilityLabel?: string;
  icon?: Glyph;
  trailing?: React.ReactNode;
  onPress: () => void;
  variant?: 'primary' | 'soft' | 'white' | 'danger';
  disabled?: boolean;
  pill?: boolean;
  small?: boolean;
  maxFontSizeMultiplier?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const color =
    variant === 'primary' ? colors.onAccent : variant === 'danger' ? colors.error : colors.text;
  const backgroundColor =
    variant === 'primary'
      ? colors.accent
      : variant === 'soft'
        ? colors.soft
        : variant === 'danger'
          ? colors.errorSoft
          : colors.surface;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        {
          backgroundColor,
          borderRadius: pill ? 999 : 12,
          minHeight: 48,
          opacity: disabled ? 0.55 : pressed ? 0.82 : 1,
        },
        style,
      ]}
    >
      {icon && <Icon name={icon} color={color} size={small ? 17 : 20} />}
      <AppText
        kind="label"
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        style={{ color, flexShrink: 1, textAlign: 'center', fontSize: small ? 13 : 15 }}
      >
        {label}
      </AppText>
      {trailing}
    </Pressable>
  );
}

export function RoundAction({
  icon,
  label,
  onPress,
  filled = false,
  quiet = false,
  compact = false,
}: {
  icon: Glyph;
  label: string;
  onPress: () => void;
  filled?: boolean;
  quiet?: boolean;
  compact?: boolean;
}) {
  const { colors } = useTheme();
  const size = compact ? 32 : 42;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.roundTarget, { opacity: pressed ? 0.75 : 1 }]}
    >
      <View
        style={[
          styles.round,
          {
            width: size,
            height: size,
            backgroundColor: quiet ? 'transparent' : filled ? colors.accent : colors.soft,
          },
        ]}
      >
        <Icon
          name={icon}
          size={quiet ? 29 : 21}
          color={filled ? colors.onAccent : quiet ? colors.text : colors.accent}
        />
      </View>
    </Pressable>
  );
}

export function Rule() {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />;
}

export const editorialStyles = StyleSheet.create({
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  section: { gap: 8 },
  micro: { gap: 4 },
});

const styles = StyleSheet.create({
  masthead: {
    minHeight: 64,
    paddingVertical: 8,
    paddingHorizontal: 20,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  mark: { width: 32, height: 32 },
  wordmark: { fontFamily: fonts.serif, fontSize: 20, lineHeight: 25, letterSpacing: -0.5 },
  mastheadTitleContainer: { flex: 1, minWidth: 0 },
  mastheadTitle: {
    textAlign: 'center',
    fontFamily: fonts.serifRegular,
    fontSize: 20,
    lineHeight: 25,
  },
  largeMastheadTitle: { fontSize: 16, lineHeight: 20 },
  paper: { padding: 20, gap: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  paperShadow: { boxShadow: '0px 2px 4px rgba(31, 41, 51, 0.05)' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    gap: 5,
  },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  captionRow: {
    minHeight: 22,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 3,
  },
  captionLabel: { flexShrink: 1, maxWidth: '100%' },
  shrink: { flexShrink: 1 },
  meta: { fontFamily: fonts.semibold, letterSpacing: 0.3, fontSize: 11 },
  textAction: {
    minHeight: 48,
    minWidth: 48,
    maxWidth: '100%',
    flexShrink: 1,
    justifyContent: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 8,
  },
  roundTarget: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  round: { alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
});
