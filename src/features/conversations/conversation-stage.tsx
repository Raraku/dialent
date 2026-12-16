import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PracticeTurn } from '@/domain/contracts';
import type { PracticeVisual } from '@/domain/practice-visual';
import { AppText, Button, Screen, Stack } from '@/ui/primitives';
import {
  BottomSheet,
  CircleButton,
  PageHeader,
  Symbol,
  TextLink,
  type SymbolName,
} from '@/ui/repartee';
import { fonts, useTheme } from '@/ui/theme';
import { PracticeVisualCard } from './practice-visual';
import { useSpokenScroll } from './use-spoken-scroll';
const textSizes = [
  { label: 'Small', fontSize: 18 },
  { label: 'Medium', fontSize: 22 },
  { label: 'Large', fontSize: 26 },
  { label: 'Extra large', fontSize: 30 },
] as const;

type LiveTurn = Pick<PracticeTurn, 'role' | 'text' | 'sequence'> & {
  spokenOffset?: number;
  visual?: PracticeVisual | undefined;
};

export type ConversationStageProps = {
  name: string;
  clock: string;
  status: string;
  speaking: boolean;
  paused: boolean;
  muted: boolean;
  liveTurn?: LiveTurn | undefined;
  emptyText?: string | undefined;
  turnVisuals?: Readonly<Partial<Record<number, PracticeVisual>>>;
  primaryLabel: string;
  primaryIcon: SymbolName;
  primaryDisabled: boolean;
  onPrimary: () => void;
  onMute: () => void;
  onPause: () => void;
  pauseDisabled?: boolean;
  onEnd: () => void;
  onAskEnd?: () => void;
  ending?: boolean;
  turns: readonly PracticeTurn[];
  hasUserSpeech: boolean;
  recovery?: { label: string; onPress: () => void } | undefined;
  children?: ReactNode;
};
export function ConversationStage(props: ConversationStageProps) {
  const { colors } = useTheme();
  const [confirm, setConfirm] = useState(false);
  const [sizeOpen, setSizeOpen] = useState(false);
  const [size, setSize] = useState(1);
  const { label: sizeLabel, fontSize } = textSizes[size]!;
  const lastTurn = props.turns.at(-1);
  const liveTurn =
    props.liveTurn && props.liveTurn.sequence > (lastTurn?.sequence ?? 0)
      ? props.liveTurn
      : undefined;
  const turns = liveTurn ? [...props.turns, liveTurn] : props.turns;
  const tail = liveTurn ?? lastTurn;
  const followTail = tail?.role === 'user' || (liveTurn?.role === 'assistant' && props.speaking);
  const { following, resumeFollowing, scrollRef, scrollViewProps, textRef, onTextLayout } =
    useSpokenScroll({
      sequence: tail?.sequence,
      text: tail?.text ?? '',
      offset: liveTurn?.spokenOffset ?? Math.max(0, (tail?.text.length ?? 0) - 1),
      fontSize,
      enabled: followTail && !props.paused && !props.ending && !confirm,
    });
  const control = (
    icon: SymbolName,
    label: string,
    onPress: () => void,
    primary = false,
    disabled = false,
  ) => (
    <View style={{ flex: 1, alignItems: 'center', gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => ({
          width: primary ? 84 : 56,
          height: primary ? 84 : 56,
          borderRadius: primary ? 42 : 28,
          backgroundColor: primary ? colors.accent : colors.surface,
          borderColor: colors.outline,
          borderWidth: primary ? 0 : 1,
          opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow:
            primary && !props.paused && props.primaryIcon === 'arrow-up'
              ? '0 0 0 10px rgba(37,93,75,.1)'
              : undefined,
        })}
      >
        <Symbol
          name={icon}
          size={primary ? 34 : 22}
          color={primary ? colors.onAccent : colors.text}
        />
      </Pressable>
      <AppText
        kind="caption"
        style={{ fontFamily: primary ? fonts.semibold : fonts.medium, textAlign: 'center' }}
      >
        {label}
      </AppText>
    </View>
  );
  const showFollow = !following && turns.length > 0 && !props.ending;
  const footer = (
    <SafeAreaView edges={['bottom']} style={{ backgroundColor: colors.canvas }}>
      <View
        style={{
          gap: 22,
          paddingHorizontal: 24,
          paddingTop: 14,
          paddingBottom: 28,
          maxWidth: 600,
          width: '100%',
          alignSelf: 'center',
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <View
            accessibilityLiveRegion="polite"
            style={{
              alignSelf: 'center',
              backgroundColor: props.speaking && !props.paused ? colors.accent : colors.surface,
              borderWidth: 1,
              borderColor: props.speaking ? colors.accent : colors.outline,
              borderRadius: 18,
              paddingHorizontal: 12,
              paddingVertical: 7,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 7,
            }}
          >
            <Symbol
              name={props.paused ? 'pause' : props.speaking ? 'volume-high' : 'ellipse'}
              size={props.paused || props.speaking ? 14 : 7}
              color={props.speaking && !props.paused ? colors.onAccent : colors.accent}
            />
            <AppText
              kind="caption"
              style={{
                fontFamily: fonts.semibold,
                color: props.speaking && !props.paused ? colors.onAccent : colors.accent,
              }}
            >
              {props.status}
            </AppText>
          </View>
          {showFollow && <TextLink label="Follow speech" onPress={resumeFollowing} />}
          {props.recovery && <TextLink {...props.recovery} />}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          {control(
            props.muted ? 'mic-off' : 'mic-off-outline',
            props.muted ? 'Unmute' : 'Mute',
            props.onMute,
            false,
            props.paused || props.ending,
          )}
          {control(
            props.primaryIcon,
            props.primaryLabel,
            props.onPrimary,
            true,
            props.primaryDisabled,
          )}
          {control(
            'pause',
            'Pause',
            props.onPause,
            false,
            props.paused || props.pauseDisabled || props.ending,
          )}
        </View>
      </View>
    </SafeAreaView>
  );
  return (
    <>
      <PageHeader
        leading={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={props.ending ? 'Ending conversation' : 'End conversation'}
            disabled={props.ending}
            onPress={() => {
              props.onAskEnd?.();
              setConfirm(true);
            }}
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.outline,
              borderWidth: 1,
              borderRadius: 22,
              minHeight: 44,
              paddingHorizontal: 16,
              justifyContent: 'center',
            }}
          >
            <AppText kind="caption" style={{ color: colors.error }}>
              {props.ending ? 'Ending…' : 'End'}
            </AppText>
          </Pressable>
        }
        title={undefined}
        trailing={
          <CircleButton
            icon="text-outline"
            label="Text size"
            expanded={sizeOpen}
            onPress={() => setSizeOpen(!sizeOpen)}
          />
        }
      />
      <View style={{ position: 'absolute', top: 0, left: 88, right: 78, pointerEvents: 'none' }}>
        <SafeAreaView edges={['top']}>
          <View style={{ minHeight: 60, justifyContent: 'center', alignItems: 'center' }}>
            <AppText kind="label" numberOfLines={1}>
              {props.name}
            </AppText>
            <AppText kind="caption" muted style={{ fontSize: 12 }}>
              {props.clock}
            </AppText>
          </View>
        </SafeAreaView>
      </View>
      {sizeOpen && (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            paddingHorizontal: 16,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
            backgroundColor: colors.canvas,
          }}
        >
          <Button
            label="Smaller text"
            variant="secondary"
            disabled={size === 0}
            onPress={() => setSize((value) => Math.max(0, value - 1))}
          />
          <AppText kind="caption" accessibilityLiveRegion="polite">
            {sizeLabel}
          </AppText>
          <Button
            label="Larger text"
            variant="secondary"
            disabled={size === textSizes.length - 1}
            onPress={() => setSize((value) => Math.min(textSizes.length - 1, value + 1))}
          />
        </View>
      )}
      <Screen footer={footer} scrollRef={scrollRef} scrollViewProps={scrollViewProps}>
        <Stack style={{ gap: 26, paddingHorizontal: 4 }}>
          {turns.map((turn) => {
            const current = turn === liveTurn ? liveTurn : undefined;
            const visual = current?.visual ?? props.turnVisuals?.[turn.sequence];
            const partner = turn.role === 'assistant';
            const offset = current?.spokenOffset ?? turn.text.length;
            const boundary =
              (turn.text.codePointAt(offset - 1) ?? 0) > 0xffff ? offset - 1 : offset;
            const isTail = turn === tail;
            return (
              <Stack key={turn.sequence} style={{ gap: 6 }}>
                <AppText
                  kind="caption"
                  style={{ color: partner ? colors.secondary : colors.accent }}
                >
                  {partner ? 'Partner' : 'You'}
                  {'delivery' in turn && turn.delivery === 'interrupted' ? ' · interrupted' : ''}
                </AppText>
                <View ref={isTail ? textRef : undefined} collapsable={false}>
                  <AppText
                    onTextLayout={isTail ? onTextLayout : undefined}
                    style={{
                      fontFamily: partner ? fonts.serifRegular : fonts.sans,
                      fontSize,
                      lineHeight: Math.ceil(fontSize * 1.4),
                    }}
                  >
                    {turn.text.slice(0, boundary)}
                    {boundary < turn.text.length && (
                      <Text style={{ color: colors.dim }}>{turn.text.slice(boundary)}</Text>
                    )}
                  </AppText>
                </View>
                {visual && <PracticeVisualCard visual={visual} />}
              </Stack>
            );
          })}
          {!turns.length && props.emptyText && <AppText muted>{props.emptyText}</AppText>}
        </Stack>
        {props.children}
      </Screen>
      <BottomSheet label="end conversation" visible={confirm} onClose={() => setConfirm(false)}>
        <AppText kind="heading">End this conversation?</AppText>
        <AppText muted>
          {props.hasUserSpeech
            ? 'Your recap will be saved on this phone. Audio is never kept.'
            : 'You haven’t spoken yet, so there won’t be a recap.'}
        </AppText>
        <Button
          label="End conversation"
          onPress={() => {
            setConfirm(false);
            props.onEnd();
          }}
        />
        <TextLink label="Keep conversation" onPress={() => setConfirm(false)} />
      </BottomSheet>
    </>
  );
}
