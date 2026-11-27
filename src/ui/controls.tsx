import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps, type PropsWithChildren, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Row, Stack } from './primitives';
import { useReduceMotion, useTheme } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
export function IconButton({
  label,
  icon,
  onPress,
  disabled = false,
  selected = false,
}: {
  label: string;
  icon: IconName;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      aria-pressed={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        {
          backgroundColor: selected ? colors.softAccent : colors.surface,
          borderColor: colors.border,
          opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
        },
      ]}
    >
      <Ionicons accessible={false} aria-hidden={true} name={icon} size={22} color={colors.accent} />
    </Pressable>
  );
}
export function SectionHeader({
  title,
  detail,
  action,
}: {
  title: string;
  detail?: string;
  action?: { label: string; onPress: () => void };
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionHeader}>
      <View style={{ flex: 1, gap: 4 }}>
        <AppText kind="heading">{title}</AppText>
        {Boolean(detail) && (
          <AppText kind="caption" muted>
            {detail}
          </AppText>
        )}
      </View>
      {action && (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          style={styles.textAction}
        >
          <AppText kind="caption" style={{ color: colors.accent, fontWeight: '600' }}>
            {action.label}
          </AppText>
        </Pressable>
      )}
    </View>
  );
}
export type Choice<T extends string | number> = {
  value: T;
  label: string;
  description?: string;
  icon?: IconName;
  disabled?: boolean;
};
export function ChoiceGroup<T extends string | number>({
  label,
  value,
  options,
  onChange,
  compact = false,
  disabled = false,
}: {
  label: string;
  value: T;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
  compact?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.choices, compact && styles.compactChoices]}
    >
      {options.map((option) => {
        const checked = option.value === value;
        const inactive = disabled || option.disabled;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked, disabled: Boolean(inactive) }}
            disabled={inactive}
            aria-checked={checked}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [
              styles.choice,
              compact && styles.compactChoice,
              {
                borderColor: checked ? colors.accent : colors.border,
                backgroundColor: checked ? colors.softAccent : colors.surface,
                opacity: inactive ? 0.45 : pressed ? 0.8 : 1,
              },
            ]}
          >
            {option.icon && (
              <Ionicons
                accessible={false}
                aria-hidden={true}
                name={option.icon}
                size={21}
                color={checked ? colors.accent : colors.secondary}
              />
            )}
            <View style={{ flex: compact ? undefined : 1, gap: 3 }}>
              <AppText
                style={{
                  fontWeight: checked ? '700' : '500',
                  color: checked ? colors.accent : colors.text,
                }}
              >
                {option.label}
              </AppText>
              {Boolean(option.description) && (
                <AppText kind="caption" muted>
                  {option.description}
                </AppText>
              )}
            </View>
            {!compact && (
              <Ionicons
                accessible={false}
                aria-hidden={true}
                name={checked ? 'radio-button-on' : 'radio-button-off'}
                size={22}
                color={checked ? colors.accent : colors.secondary}
              />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
export function Disclosure({
  title,
  children,
  defaultOpen = false,
}: PropsWithChildren<{ title: string; defaultOpen?: boolean }>) {
  const [open, setOpen] = useState(defaultOpen);
  const { colors } = useTheme();
  return (
    <Stack>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={styles.disclosure}
      >
        <AppText style={{ fontWeight: '600', flex: 1 }}>{title}</AppText>
        <Ionicons
          accessible={false}
          aria-hidden={true}
          name={open ? 'chevron-up' : 'chevron-down'}
          color={colors.secondary}
          size={18}
        />
      </Pressable>
      {open && <View style={{ gap: 16 }}>{children}</View>}
    </Stack>
  );
}
export function ToggleRow({
  label,
  detail,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Row>
      <View style={{ flex: 1, minWidth: 180, gap: 4 }}>
        <AppText style={{ fontWeight: '600' }}>{label}</AppText>
        {Boolean(detail) && (
          <AppText kind="caption" muted>
            {detail}
          </AppText>
        )}
      </View>
      <Switch
        accessibilityLabel={label}
        disabled={disabled}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.accent }}
        thumbColor={value ? colors.onAccent : colors.surface}
      />
    </Row>
  );
}
export function EditorSheet({
  title,
  subtitle,
  children,
  footer,
  onClose,
}: PropsWithChildren<{
  title: string;
  subtitle?: string;
  footer: ReactNode;
  onClose: () => void;
}>) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  if (reduceMotion === null) return null;
  return (
    <Modal
      visible
      presentationStyle="fullScreen"
      animationType={reduceMotion ? 'none' : 'slide'}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={[styles.overlay, { backgroundColor: colors.canvas }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <SafeAreaView
          edges={['top', 'bottom']}
          style={[styles.sheet, { backgroundColor: colors.canvas }]}
          accessibilityViewIsModal
        >
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1, gap: 6 }}>
              <AppText kind="caption" muted>
                {title}
              </AppText>
              {Boolean(subtitle) && (
                <AppText kind="caption" muted>
                  {subtitle}
                </AppText>
              )}
            </View>
            <IconButton label="Close editor" icon="close" onPress={onClose} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.sheetBody}
          >
            {children}
          </ScrollView>
          <View style={[styles.sheetFooter, { borderTopColor: colors.border }]}>{footer}</View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  iconButton: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textAction: {
    minHeight: 48,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  choices: { gap: 10 },
  compactChoices: { flexDirection: 'row', flexWrap: 'wrap' },
  choice: {
    minHeight: 64,
    padding: 16,
    borderWidth: 1,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  compactChoice: { flex: 1, minWidth: 72, minHeight: 48, justifyContent: 'center', padding: 12 },
  disclosure: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    flex: 1,
    width: '100%',
    maxWidth: 720,

    overflow: 'hidden',
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20 },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 24, gap: 20 },
  sheetFooter: { padding: 20, gap: 10 },
});
