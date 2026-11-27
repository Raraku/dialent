import {
  Children,
  useState,
  type ComponentProps,
  type ComponentRef,
  type PropsWithChildren,
  type Ref,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fonts, useTheme } from './theme';

type TextKind =
  'title' | 'heading' | 'subheading' | 'quote' | 'body' | 'caption' | 'label' | 'eyebrow';
export function AppText({
  children,
  kind = 'body',
  muted = false,
  ...props
}: ComponentProps<typeof Text> & { kind?: TextKind; muted?: boolean }) {
  const { colors } = useTheme();
  const role =
    props.accessibilityRole ??
    (kind === 'title' || kind === 'heading' || kind === 'subheading' ? 'header' : undefined);
  return (
    <Text
      {...props}
      accessibilityRole={role}
      aria-level={role === 'header' ? (kind === 'title' ? 1 : 2) : undefined}
      style={[
        textStyles[kind],
        { color: muted ? colors.secondary : colors.text, fontWeight: '400' },
        props.style,
      ]}
    >
      {children}
    </Text>
  );
}
export function Screen({
  children,
  contentStyle,
  footer,
  scrollRef,
  scrollViewProps,
}: PropsWithChildren<{
  contentStyle?: StyleProp<ViewStyle>;
  footer?: React.ReactNode;
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
  scrollViewProps?: Omit<ComponentProps<typeof ScrollView>, 'children' | 'ref'>;
}>) {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }} edges={['left', 'right']}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.screen}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        {...scrollViewProps}
      >
        <View style={[styles.column, contentStyle]}>{children}</View>
      </ScrollView>
      {footer}
    </SafeAreaView>
  );
}
export function Stack({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return <View style={[styles.stack, style]}>{children}</View>;
}
export function Row({ children }: PropsWithChildren) {
  return <View style={styles.row}>{children}</View>;
}
export function Card({
  children,
  onPress,
  label,
}: PropsWithChildren<{
  onPress?: () => void;
  label?: string;
}>) {
  const { colors } = useTheme();
  const style = { ...styles.card, backgroundColor: colors.surface, borderColor: colors.border };
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [style, { opacity: pressed ? 0.8 : 1 }]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={style}>{children}</View>;
}
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  busy = false,
  testID,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const inactive = disabled || busy;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy }}
      aria-disabled={inactive}
      aria-busy={busy}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: variant === 'primary' ? colors.accent : colors.surface,
          borderColor: variant === 'primary' ? colors.accent : colors.border,
          opacity: inactive ? 0.55 : pressed ? 0.8 : 1,
        },
      ]}
    >
      {busy && (
        <ActivityIndicator color={variant === 'primary' ? colors.onAccent : colors.accent} />
      )}
      <AppText
        kind="label"
        style={{ color: variant === 'primary' ? colors.onAccent : colors.text, flexShrink: 1 }}
      >
        {label}
      </AppText>
    </Pressable>
  );
}
export function Chip({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.chip, { backgroundColor: colors.softAccent }]}>
      <AppText kind="caption" style={{ color: colors.accent, fontFamily: fonts.semibold }}>
        {label}
      </AppText>
    </View>
  );
}
export function Field({
  label,
  hint,
  error,
  hideLabel = false,
  onFocus,
  onBlur,
  ...props
}: ComponentProps<typeof TextInput> & {
  label: string;
  hint?: string;
  error?: string;
  hideLabel?: boolean;
}) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <Stack style={{ gap: 8 }}>
      {!hideLabel && <AppText kind="label">{label}</AppText>}
      <TextInput
        {...props}
        accessibilityLabel={label}
        accessibilityHint={props.accessibilityHint ?? (error || hint)}
        placeholderTextColor={colors.secondary}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[
          styles.input,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            color: colors.text,
          },
          props.multiline && { minHeight: 124, textAlignVertical: 'top' },
          props.style,
          error || focused ? { borderColor: error ? colors.error : colors.accent } : undefined,
        ]}
      />
      {Boolean(hint) && (
        <AppText kind="caption" muted>
          {hint}
        </AppText>
      )}
      {Boolean(error) && (
        <AppText accessibilityRole="alert" style={{ color: colors.error }}>
          {error}
        </AppText>
      )}
    </Stack>
  );
}
export function Notice({ title, children }: PropsWithChildren<{ title: string }>) {
  const { colors } = useTheme();
  return (
    <View style={[styles.notice, { backgroundColor: colors.softAccent }]}>
      <AppText kind="caption" style={{ fontFamily: fonts.semibold, color: colors.accent }}>
        {title}
      </AppText>
      {Children.map(children, (child) =>
        typeof child === 'string' || typeof child === 'number' ? (
          <AppText kind="caption">{child}</AppText>
        ) : (
          child
        ),
      )}
    </View>
  );
}
export function PreviewNotice() {
  return (
    <Notice title="Foundation preview">
      Sample data · Changes reset on reload · No recording or AI requests
    </Notice>
  );
}
export function EmptyState({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <Card>
      <AppText kind="heading">{title}</AppText>
      <AppText muted>{detail}</AppText>
      {action && <Button {...action} variant="secondary" />}
    </Card>
  );
}
export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  const { colors } = useTheme();
  return (
    <Row>
      <ActivityIndicator color={colors.accent} />
      <AppText accessibilityLiveRegion="polite">{label}</AppText>
    </Row>
  );
}
export function ErrorState({
  title,
  detail,
  onRetry,
}: {
  title: string;
  detail: string;
  onRetry?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Card>
      <AppText kind="heading" accessibilityRole="alert" style={{ color: colors.error }}>
        {title}
      </AppText>
      <AppText muted>{detail}</AppText>
      {onRetry && <Button label="Try again" onPress={onRetry} variant="secondary" />}
    </Card>
  );
}
const styles = StyleSheet.create({
  screen: { paddingHorizontal: 24, paddingTop: 22, paddingBottom: 36, flexGrow: 1 },
  column: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 24, flexGrow: 1 },
  stack: { gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  card: { padding: 20, borderWidth: 1, borderRadius: 12, gap: 12 },
  button: {
    minHeight: 48,
    borderRadius: 28,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    minHeight: 48,
    padding: 14,
    borderWidth: 1,
    borderRadius: 12,
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fonts.sans,
  },
  chip: { alignSelf: 'flex-start', paddingVertical: 5, paddingHorizontal: 10, borderRadius: 20 },
  notice: { gap: 4, padding: 14, borderRadius: 12 },
});
const textStyles = StyleSheet.create({
  title: { fontFamily: fonts.serifRegular, fontSize: 36, lineHeight: 41, letterSpacing: -0.7 },
  heading: { fontFamily: fonts.serifRegular, fontSize: 25, lineHeight: 32, letterSpacing: -0.25 },
  subheading: { fontFamily: fonts.serifRegular, fontSize: 21, lineHeight: 27 },
  quote: { fontFamily: fonts.italic, fontSize: 21, lineHeight: 30 },
  body: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 22 },
  caption: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  eyebrow: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 0.55,
    textTransform: 'uppercase',
  },
});
