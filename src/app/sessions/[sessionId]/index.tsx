import { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { indexDialogue } from '@/fixtures/data';
import { LivePractice } from '@/features/conversations/live-practice';
import { usePreview } from '@/preview/store';
import {
  Action,
  Dot,
  Icon,
  Masthead,
  Paper,
  Pill,
  Rule,
  editorialStyles as layout,
  type Glyph,
} from '@/ui/editorial';
import { AppText, ErrorState, Screen, Stack } from '@/ui/primitives';
import { fonts, useTheme } from '@/ui/theme';

const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;

export default function ConversationScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const { localStorage } = usePreview();
  return localStorage ? (
    <LivePractice sessionId={sessionId} />
  ) : (
    <PreviewConversation sessionId={sessionId} />
  );
}

function PreviewConversation({ sessionId }: { sessionId: string }) {
  const { activeSession, activeSince, agents, pauseSession, endSession } = usePreview();
  const { colors } = useTheme();
  const [muted, setMuted] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [now, setNow] = useState(Date.now);
  const session = activeSession?.id === sessionId ? activeSession : null;
  const agent = agents.find((item) => item.id === session?.agent_id);
  const id = session?.id;
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      const subscription = AppState.addEventListener('change', (state) => {
        if (state !== 'active') pauseSession(id, true);
      });
      return () => {
        subscription.remove();
        pauseSession(id, true);
      };
    }, [id, pauseSession]),
  );
  useEffect(() => {
    if (activeSince === null) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [activeSince]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (!session || !agent || session.status === 'completed')
    return (
      <>
        <Masthead title="Active Voice Conversation" onBack={back} />
        <Screen>
          <ErrorState
            title="Preview session unavailable"
            detail="Start another preview from the agent."
            onRetry={() => router.replace('/')}
          />
        </Screen>
      </>
    );

  const paused = session.status === 'paused';
  const seconds =
    session.active_seconds +
    (activeSince === null ? 0 : Math.max(0, Math.floor((now - activeSince) / 1000)));
  const example =
    agent.id === 'agent-indexes' && agent.memory_epoch === 0 && session.intention === 'prepare';
  const partner = example ? indexDialogue.partner : agent.brief.first_conversation.opening_question;
  const status = paused ? 'Paused' : interrupted ? 'Your turn' : 'Example reply';

  const footer = (
    <SafeAreaView edges={['bottom']} style={{ backgroundColor: colors.canvas }}>
      <View style={styles.dock}>
        <Paper style={styles.controls}>
          <Control
            icon={muted ? 'microphone-off' : 'microphone-outline'}
            label={muted ? 'Unmute mic' : 'Mute mic'}
            onPress={() => setMuted((value) => !value)}
          />
          <Control
            icon="account-voice"
            label={interrupted ? 'Example reply' : 'Interrupt & speak'}
            prominent
            disabled={paused}
            onPress={() => setInterrupted((value) => !value)}
          />
          <Control
            icon={paused ? 'play-outline' : 'pause'}
            label={paused ? 'Resume' : 'Pause'}
            onPress={() => {
              setNow(Date.now());
              pauseSession(session.id, !paused);
            }}
          />
          <Stack style={styles.end}>
            <Action
              label="End"
              icon="phone-hangup-outline"
              small
              pill
              variant="danger"
              style={{ paddingHorizontal: 9 }}
              onPress={() => {
                endSession(session.id);
                router.replace({
                  pathname: '/sessions/[sessionId]/recap',
                  params: { sessionId: session.id },
                });
              }}
            />
            <AppText kind="caption" muted>
              Finish
            </AppText>
          </Stack>
        </Paper>
        <View style={layout.inline}>
          <Icon name="shield-check-outline" color={colors.secondary} />
          <AppText kind="caption" muted style={styles.grow}>
            Transcript choice: {session.save_transcript ? 'On' : 'Off'} · No audio recorded
          </AppText>
        </View>
      </View>
    </SafeAreaView>
  );
  return (
    <>
      <Masthead title="Active Voice Conversation" onBack={back} />
      <Screen contentStyle={{ gap: 18 }} footer={footer}>
        <View style={[layout.spread, styles.wrap]}>
          <View style={[layout.inline, styles.grow]}>
            <Dot />
            <AppText
              kind="caption"
              muted
              numberOfLines={1}
              style={{ flexShrink: 1, fontFamily: fonts.semibold }}
            >
              {agent.brief.name}
            </AppText>
            <Dot color={colors.tag} size={5} />
            <AppText kind="caption" style={{ textTransform: 'capitalize' }}>
              {session.intention}
            </AppText>
          </View>
          <Pill
            label={`${formatTime(seconds)} / ${formatTime(session.target_minutes * 60)}`}
            tone="soft"
            dot
          />
        </View>
        <View style={styles.hero}>
          <View style={[styles.outer, { backgroundColor: colors.soft }]}>
            <View style={[styles.middle, { backgroundColor: colors.tag }]}>
              <View style={[styles.inner, { backgroundColor: colors.inset }]}>
                <View
                  style={[
                    styles.core,
                    { backgroundColor: paused || interrupted ? colors.surface : colors.accentTone },
                  ]}
                >
                  {paused || interrupted ? (
                    <Icon name={paused ? 'pause' : 'microphone-off'} size={34} />
                  ) : (
                    [16, 27, 32, 20, 12].map((height, index) => (
                      <View
                        key={index}
                        style={{
                          width: 4,
                          height,
                          borderRadius: 4,
                          backgroundColor: colors.onAccent,
                        }}
                      />
                    ))
                  )}
                </View>
              </View>
            </View>
          </View>
          <Pill
            label={status.toUpperCase()}
            tone={paused || interrupted ? 'neutral' : 'green'}
            center
            dot
          />
          <AppText kind="caption" muted style={styles.center} accessibilityLiveRegion="polite">
            {paused
              ? 'Paused · Audio off'
              : muted
                ? 'Microphone muted · Preview'
                : interrupted
                  ? 'Your turn · Preview only'
                  : 'Preview only · Microphone off'}
          </AppText>
        </View>
        <Paper style={[styles.dialogue, { borderTopColor: colors.softAccent }]}>
          {example && (
            <>
              <View style={layout.spread}>
                <AppText kind="eyebrow" muted>
                  You · Example
                </AppText>
                <AppText kind="caption" muted>
                  Sample turn
                </AppText>
              </View>
              <AppText muted style={{ fontStyle: 'italic' }}>
                “{indexDialogue.user}”
              </AppText>
              <Rule />
            </>
          )}
          <View style={layout.spread}>
            <View style={layout.inline}>
              <AppText kind="eyebrow" style={{ color: colors.accent }}>
                Repartee partner
              </AppText>
              <Icon name="creation-outline" size={14} />
            </View>
            <AppText kind="caption" muted>
              Sample
            </AppText>
          </View>
          <AppText
            kind="heading"
            style={{ fontFamily: fonts.serifRegular, fontSize: 22, lineHeight: 32 }}
          >
            “{partner}”
          </AppText>
          <View style={layout.inline}>
            <Icon name={interrupted ? 'hand-back-right-outline' : 'message-text-outline'} />
            <AppText kind="caption" muted>
              {interrupted ? 'Example interrupted' : 'Illustrative dialogue'}
            </AppText>
          </View>
        </Paper>
      </Screen>
    </>
  );
}

function Control({
  icon,
  label,
  onPress,
  prominent = false,
  disabled = false,
}: {
  icon: Glyph;
  label: string;
  onPress: () => void;
  prominent?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.control,
        { flex: prominent ? 1.35 : 1, opacity: disabled ? 0.55 : pressed ? 0.72 : 1 },
      ]}
    >
      <View
        style={[
          styles.controlIcon,
          {
            backgroundColor: prominent ? colors.accent : colors.soft,
            width: prominent ? 56 : 44,
            height: prominent ? 56 : 44,
          },
        ]}
      >
        <Icon
          name={icon}
          size={prominent ? 27 : 22}
          color={prominent ? colors.onAccent : colors.text}
        />
      </View>
      <AppText
        kind="caption"
        style={{ ...styles.center, fontFamily: fonts.semibold, fontSize: 11 }}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 10 },
  outer: {
    width: 200,
    height: 200,
    borderRadius: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  middle: {
    width: 160,
    height: 160,
    borderRadius: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    width: 128,
    height: 128,
    borderRadius: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  core: {
    width: 96,
    height: 96,
    borderRadius: 48,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 4px 10px rgba(31, 41, 51, 0.12)',
  },
  center: { textAlign: 'center' },
  grow: { flex: 1, minWidth: 0 },
  wrap: { flexWrap: 'wrap' },
  dialogue: { borderTopWidth: 4, gap: 10 },
  dock: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 12,
    gap: 5,
  },
  control: { alignItems: 'center', justifyContent: 'center', gap: 5 },
  controlIcon: { alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  end: { alignItems: 'center', gap: 5 },
});
