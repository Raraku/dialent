import { Children, type ComponentProps, type PropsWithChildren } from 'react';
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
import { useTheme } from './theme';

type TextKind = 'title' | 'heading' | 'body' | 'caption' | 'eyebrow';
export function AppText({
  children,
  kind = 'body',
  muted = false,
  ...props
}: ComponentProps<typeof Text> & { kind?: TextKind; muted?: boolean }) {
  const { colors } = useTheme();
  const role =
    props.accessibilityRole ?? (kind === 'title' || kind === 'heading' ? 'header' : undefined);
  return (
    <Text
      {...props}
      accessibilityRole={role}
      aria-level={role === 'header' ? (kind === 'title' ? 1 : 2) : undefined}
      style={[textStyles[kind], { color: muted ? colors.secondary : colors.text }, props.style]}
    >
      {children}
    </Text>
  );
}
export function Screen({ children }: PropsWithChildren) {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }} edges={['left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.screen}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <View style={styles.column}>{children}</View>
      </ScrollView>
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
        style={{ fontWeight: '600', color: variant === 'primary' ? colors.onAccent : colors.text }}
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
      <AppText kind="caption" style={{ color: colors.accent, fontWeight: '600' }}>
        {label}
      </AppText>
    </View>
  );
}
export function Field({
  label,
  hint,
  error,
  ...props
}: ComponentProps<typeof TextInput> & { label: string; hint?: string; error?: string }) {
  const { colors } = useTheme();
  return (
    <Stack style={{ gap: 8 }}>
      <AppText style={{ fontWeight: '600' }}>{label}</AppText>
      <TextInput
        {...props}
        accessibilityLabel={label}
        placeholderTextColor={colors.secondary}
        style={[
          styles.input,
          {
            backgroundColor: colors.surface,
            borderColor: error ? colors.error : colors.border,
            color: colors.text,
          },
          props.multiline && { minHeight: 124, textAlignVertical: 'top' },
          props.style,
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
      <AppText kind="caption" style={{ fontWeight: '700', color: colors.accent }}>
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
  screen: { padding: 20, paddingBottom: 40, flexGrow: 1 },
  column: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 24 },
  stack: { gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  card: { padding: 20, borderWidth: 1, borderRadius: 12, gap: 12 },
  button: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  input: { minHeight: 48, padding: 14, borderWidth: 1, borderRadius: 12, fontSize: 17 },
  chip: { alignSelf: 'flex-start', paddingVertical: 5, paddingHorizontal: 10, borderRadius: 20 },
  notice: { gap: 4, padding: 14, borderRadius: 12 },
});
const textStyles = StyleSheet.create({
  title: { fontSize: 32, fontWeight: '700', letterSpacing: -0.8 },
  heading: { fontSize: 21, fontWeight: '600', letterSpacing: -0.3 },
  body: { fontSize: 17, lineHeight: 25 },
  caption: { fontSize: 14, lineHeight: 21 },
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 1.5, textTransform: 'uppercase' },
});
