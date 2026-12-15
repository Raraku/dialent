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
export type ConversationStageProps = {
  name: string;
  clock: string;
  status: string;
  speaking: boolean;
  paused: boolean;
  muted: boolean;
  previous?: { label: string; text: string } | undefined;
  mainLabel: string;
  mainText: string;
  spokenOffset?: number | undefined;
  visual?: PracticeVisual | null;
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
  children?: ReactNode;
};
export function ConversationStage(props: ConversationStageProps) {
  const { colors } = useTheme();
  const [transcript, setTranscript] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const { following, resumeFollowing, scrollRef, scrollViewProps, textRef, onTextLayout } =
    useSpokenScroll({
      text: props.mainText,
      offset: props.spokenOffset,
      enabled: props.speaking && !props.paused && !props.ending && !transcript && !confirm,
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
  const showFollow = !following && props.spokenOffset !== undefined && !props.ending;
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
  const offset = props.spokenOffset ?? props.mainText.length;
  const textBoundary = (props.mainText.codePointAt(offset - 1) ?? 0) > 0xffff ? offset - 1 : offset;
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
            icon="reader-outline"
            label="Open conversation transcript"
            onPress={() => setTranscript(true)}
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
      <Screen
        contentStyle={{ gap: 24, justifyContent: 'center' }}
        footer={footer}
        scrollRef={scrollRef}
        scrollViewProps={scrollViewProps}
      >
        <View style={{ gap: 28, opacity: props.paused ? 0.35 : 1, paddingHorizontal: 4 }}>
          {props.previous && (
            <Stack style={{ gap: 6 }}>
              <AppText kind="caption" muted>
                {props.previous.label}
              </AppText>
              <AppText
                style={{
                  fontFamily: props.previous.label.startsWith('Partner')
                    ? fonts.serifRegular
                    : fonts.sans,
                  fontSize: props.previous.label.startsWith('Partner') ? 18 : 16,
                  lineHeight: 25,
                  color: colors.secondary,
                }}
              >
                {props.previous.text}
              </AppText>
            </Stack>
          )}
          <Stack style={{ gap: 6 }}>
            {Boolean(props.mainLabel) && (
              <AppText
                kind="caption"
                style={{ color: props.mainLabel === 'You' ? colors.accent : colors.secondary }}
              >
                {props.mainLabel}
              </AppText>
            )}
            <View ref={textRef} collapsable={false}>
              <AppText
                onTextLayout={onTextLayout}
                style={{
                  fontFamily: fonts.serifRegular,
                  fontSize: 32,
                  lineHeight: 40,
                  letterSpacing: -0.4,
                }}
              >
                {props.mainText.slice(0, textBoundary)}
                <Text style={{ color: colors.dim }}>{props.mainText.slice(textBoundary)}</Text>
              </AppText>
            </View>
          </Stack>
          {props.visual && <PracticeVisualCard visual={props.visual} />}
        </View>
        {props.children}
      </Screen>
      <BottomSheet
        label="conversation transcript"
        visible={transcript}
        onClose={() => setTranscript(false)}
      >
        <AppText kind="heading">This conversation</AppText>
        {props.turns.length ? (
          props.turns.map((turn) => (
            <Stack key={turn.sequence}>
              <AppText kind="caption" muted>
                {turn.role === 'user' ? 'You' : 'Partner'}
                {turn.delivery === 'interrupted' ? ' · interrupted' : ''}
              </AppText>
              <AppText
                style={{
                  fontFamily: turn.role === 'assistant' ? fonts.serifRegular : fonts.sans,
                  fontSize: turn.role === 'assistant' ? 20 : 16,
                  lineHeight: 26,
                }}
              >
                {turn.text}
              </AppText>
            </Stack>
          ))
        ) : (
          <AppText muted>Your finished words will appear here. Audio is never kept.</AppText>
        )}
        <TextLink label="Close transcript" onPress={() => setTranscript(false)} />
      </BottomSheet>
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
