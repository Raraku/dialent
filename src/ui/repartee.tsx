import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from './primitives';
import { fonts, useTheme } from './theme';

export type SymbolName = ComponentProps<typeof Ionicons>['name'];
export function Symbol({
  name,
  size = 20,
  color,
}: {
  name: SymbolName;
  size?: number;
  color?: string;
}) {
  const { colors } = useTheme();
  return (
    <Ionicons
      name={name}
      size={size}
      color={color ?? colors.accent}
      accessible={false}
      aria-hidden
    />
  );
}
export function CircleButton({
  icon,
  label,
  expanded,
  onPress,
}: {
  icon: SymbolName;
  label: string;
  expanded?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-expanded={expanded}
      onPress={onPress}
      style={({ pressed }) => [styles.circleTarget, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View
        style={[styles.circle, { backgroundColor: colors.surface, borderColor: colors.outline }]}
      >
        <Symbol name={icon} color={colors.text} />
      </View>
    </Pressable>
  );
}
export function PageHeader({
  title,
  back,
  leading,
  trailing,
  brand = false,
}: {
  title?: string | undefined;
  back?: () => void;
  leading?: ReactNode;
  trailing?: ReactNode;
  brand?: boolean;
}) {
  const { colors, isDark } = useTheme();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ backgroundColor: colors.canvas }}>
      <View style={styles.header}>
        {leading ??
          (back ? (
            <CircleButton icon="chevron-back" label="Go back" onPress={back} />
          ) : (
            <View style={{ width: 48 }} />
          ))}
        {brand ? (
          <View style={[styles.inline, { flex: 1 }]}>
            <Image
              source={
                isDark
                  ? require('../../assets/branding/launch-dark.png')
                  : require('../../assets/branding/launch-light.png')
              }
              style={{ width: 26, height: 26 }}
              accessible={false}
            />
            <AppText style={{ fontFamily: fonts.serif, fontSize: 21, color: colors.accent }}>
              Dialent
            </AppText>
          </View>
        ) : (
          <AppText kind="caption" muted style={{ flex: 1, textAlign: 'center' }}>
            {title}
          </AppText>
        )}
        {trailing ?? <View style={{ width: 48 }} />}
      </View>
    </SafeAreaView>
  );
}
export function HomeHeader() {
  return (
    <PageHeader
      brand
      leading={<View />}
      trailing={
        <CircleButton
          icon="person-outline"
          label="Open settings"
          onPress={() => router.push('/settings')}
        />
      }
    />
  );
}
export function TextLink({
  label,
  onPress,
  danger = false,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <AppText style={{ color: danger ? colors.error : colors.accent, fontFamily: fonts.semibold }}>
        {label}
      </AppText>
    </Pressable>
  );
}
export function Group({ children }: PropsWithChildren) {
  const { colors } = useTheme();
  return (
    <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {children}
    </View>
  );
}
export function ListRow({
  label,
  value,
  icon,
  onPress,
  children,
  expanded,
  last = false,
  danger = false,
}: PropsWithChildren<{
  label: string;
  value?: string;
  icon?: SymbolName;
  onPress?: () => void;
  expanded?: boolean;
  last?: boolean;
  danger?: boolean;
}>) {
  const { colors } = useTheme();
  const content = (
    <>
      {icon && <Symbol name={icon} color={danger ? colors.error : colors.accent} />}
      <AppText
        style={{ flex: 1, fontFamily: fonts.medium, color: danger ? colors.error : colors.text }}
      >
        {label}
      </AppText>
      {value !== undefined && (
        <AppText kind="caption" muted style={{ maxWidth: '44%', textAlign: 'right' }}>
          {value}
        </AppText>
      )}
      {children}
      {onPress && (
        <Symbol
          name={
            expanded === undefined ? 'chevron-forward' : expanded ? 'chevron-up' : 'chevron-down'
          }
          color={colors.secondary}
          size={16}
        />
      )}
    </>
  );
  const style = [
    styles.listRow,
    { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth },
  ];
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      aria-expanded={expanded}
      onPress={onPress}
      style={({ pressed }) => [...style, { opacity: pressed ? 0.6 : 1 }]}
    >
      {content}
    </Pressable>
  ) : (
    <View style={style}>{content}</View>
  );
}
export function BottomSheet({
  children,
  visible,
  onClose,
  label,
}: PropsWithChildren<{ visible: boolean; onClose: () => void; label: string }>) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.overlay, { backgroundColor: colors.scrim }]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${label} backdrop`}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              paddingBottom: Math.max(insets.bottom, 20),
              maxHeight: '90%',
            },
          ]}
        >
          <View style={{ height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={[styles.handle, { backgroundColor: colors.outline }]} />
            <View style={{ position: 'absolute', right: 16, top: -4 }}>
              <CircleButton icon="close" label={`Close ${label}`} onPress={onClose} />
            </View>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 18, paddingHorizontal: 24, paddingTop: 8 }}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function MissingRecord() {
  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: 18, paddingVertical: 60 }}>
      <AppText kind="title">This isn’t here anymore.</AppText>
      <AppText muted>
        The agent, draft or conversation you opened may have been deleted. The rest of your library
        is fine.
      </AppText>
      <TextLink label="Back to your agents" onPress={() => router.replace('/')} />
    </View>
  );
}
export function NextConversation({
  focus,
  label = 'Next conversation',
  intention,
  minutes = 10,
  onStart,
  onConfigure,
  strong = true,
  onOpen,
  onOpenLabel,
  name,
}: {
  focus: string;
  label?: string;
  intention: string;
  minutes?: number;
  onStart: () => void;
  onConfigure: () => void;
  strong?: boolean;
  onOpen?: () => void;
  onOpenLabel?: () => void;
  name?: string;
}) {
  const { colors } = useTheme();
  const caption = (
    <AppText kind="caption" style={{ color: strong ? colors.heroLabel : colors.accent }}>
      {!strong && label === 'Due for a revisit' ? '●  ' : ''}
      {label}
    </AppText>
  );
  return (
    <View
      style={[
        styles.hero,
        {
          backgroundColor: strong ? colors.hero : colors.surface,
          borderColor: strong ? colors.hero : colors.border,
          ...(strong && name ? { gap: 8 } : {}),
        },
      ]}
    >
      {onOpenLabel ? (
        <Pressable
          accessibilityRole="button"
          onPress={onOpenLabel}
          style={{ alignSelf: 'flex-start', minHeight: 34, justifyContent: 'center' }}
        >
          {caption}
        </Pressable>
      ) : (
        caption
      )}
      {name && (
        <Pressable accessibilityRole="button" onPress={onOpen} accessibilityLabel={`Open ${name}`}>
          <AppText
            kind="heading"
            style={{
              color: strong ? colors.heroText : colors.text,
              fontSize: strong ? 26 : 30,
              lineHeight: strong ? 31 : 36,
            }}
          >
            {name}
          </AppText>
        </Pressable>
      )}
      <AppText
        style={{
          color: strong ? colors.heroText : colors.secondary,
          fontFamily: strong && !name ? fonts.serifRegular : fonts.sans,
          fontSize: strong ? (name ? 15 : 25) : 16,
          lineHeight: strong ? (name ? 21 : 31) : 24,
        }}
      >
        {focus}
      </AppText>
      <View
        style={[styles.inline, { gap: 10, marginTop: strong && name ? 6 : 8, flexWrap: 'wrap' }]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Start conversation"
          onPress={onStart}
          style={[styles.start, { backgroundColor: strong ? colors.heroButton : colors.accent }]}
        >
          <AppText
            style={{
              fontFamily: fonts.semibold,
              color: strong ? colors.heroButtonText : colors.onAccent,
            }}
          >
            Start
          </AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Configure conversation"
          onPress={onConfigure}
          style={[styles.chip, { borderColor: strong ? colors.heroLabel + '66' : 'transparent' }]}
        >
          <AppText kind="caption" style={{ color: strong ? colors.heroText : colors.secondary }}>
            {intention} · {minutes} min
          </AppText>
          <Symbol
            name="chevron-down"
            size={14}
            color={strong ? colors.heroText : colors.secondary}
          />
        </Pressable>
      </View>
    </View>
  );
}
export const pageStyles = StyleSheet.create({
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  section: { gap: 10 },
  dividerSection: { gap: 8, paddingVertical: 18, borderTopWidth: StyleSheet.hairlineWidth },
});
const styles = StyleSheet.create({
  header: {
    minHeight: 60,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  circleTarget: { width: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  circle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  group: { borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  listRow: {
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingTop: 10 },
  handle: { width: 38, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 8 },
  hero: { borderRadius: 24, padding: 22, borderWidth: 1, gap: 12 },
  start: {
    borderRadius: 26,
    minHeight: 48,
    minWidth: 104,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  chip: {
    borderRadius: 24,
    borderWidth: 1,
    minHeight: 48,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
});
