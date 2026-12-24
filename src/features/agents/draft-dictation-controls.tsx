import { Linking, Pressable, View } from 'react-native';
import { Symbol } from '@/ui/repartee';
import { useTheme } from '@/ui/theme';
import type { DraftSpeechField } from '@/services/voice/draft-dictation';
import { recognitionPermissions, recognitionReadiness } from '@/services/voice/readiness';
import { Action, Pill, TextAction, editorialStyles as layout } from '@/ui/editorial';
import { AppText, Notice, Stack } from '@/ui/primitives';
import type { useDraftDictation } from './use-draft-dictation';

type Dictation = ReturnType<typeof useDraftDictation>;

export function DraftDictationControls({
  dictation,
  target,
  existingText,
  disabled,
  practiceOpen,
  onStart,
  prominent = false,
}: {
  dictation: Dictation;
  target: DraftSpeechField;
  existingText: boolean;
  disabled: boolean;
  practiceOpen: boolean;
  onStart: () => void;
  prominent?: boolean;
}) {
  const { colors } = useTheme();
  const { state } = dictation;
  const active = state.target === target;
  const issue = state.capabilities === undefined ? null : recognitionReadiness(state.capabilities);
  const permissions = state.capabilities ? recognitionPermissions(state.capabilities) : [];
  const canAsk =
    (state.capabilities?.localRecognition || state.capabilities?.recognitionSource === 'cloud') &&
    permissions.includes('undetermined') &&
    !permissions.some((status) => status === 'denied' || status === 'restricted');
  const denied = permissions.some((status) => status === 'denied' || status === 'restricted');
  const caption = {
    idle: 'Microphone off',
    authorizing: 'Checking permissions',
    starting: 'Starting microphone',
    listening: 'Listening',
    finishing: 'Finishing speech',
    stopping: 'Stopping microphone',
  }[state.phase];

  if (!active && state.target) return null;
  if (prominent && !practiceOpen && !state.exhausted && (!issue || canAsk || active)) {
    const recording = active && state.phase === 'listening';
    const disabledNow = disabled || (active && !recording) || state.capabilities === undefined;
    return (
      <Stack style={{ alignItems: 'center', gap: 16 }}>
        {active && Boolean(state.partial) && (
          <AppText kind="heading" style={{ textAlign: 'center' }}>
            {state.partial}
          </AppText>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            recording
              ? 'Finish speaking'
              : canAsk
                ? 'Allow voice permissions'
                : existingText
                  ? 'Replace goal by speaking'
                  : 'Speak your goal'
          }
          disabled={disabledNow}
          accessibilityState={{ disabled: disabledNow }}
          onPress={() => {
            if (recording) void dictation.finish();
            else if (canAsk) void dictation.authorize(target);
            else onStart();
          }}
          style={{
            width: 84,
            height: 84,
            borderRadius: 42,
            backgroundColor: colors.accent,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: disabledNow ? 0.4 : 1,
            boxShadow: '0 0 0 10px rgba(37,93,75,.1)',
          }}
        >
          <Symbol name={recording ? 'stop' : 'mic'} color={colors.onAccent} size={34} />
        </Pressable>
        <AppText>
          {recording
            ? 'Listening · tap when done'
            : canAsk
              ? 'Allow voice permissions'
              : existingText
                ? 'Tap to replace your goal'
                : 'Tap to speak'}
        </AppText>
        {!recording && (
          <AppText kind="caption" muted style={{ textAlign: 'center' }}>
            {state.capabilities?.recognitionSource === 'cloud'
              ? 'Your cloud recognition provider receives your audio for transcription.'
              : 'Apple transcribes your speech on this iPhone.'}{' '}
            Review the words before sending them to AI.
          </AppText>
        )}
        {Boolean(state.error) && <Notice title="Speech update">{state.error}</Notice>}
      </Stack>
    );
  }
  return (
    <Stack style={{ gap: 8 }}>
      {active && (
        <>
          <View style={layout.inline}>
            <Pill label={caption} dot tone={state.phase === 'listening' ? 'mint' : 'neutral'} />
          </View>
          {Boolean(state.partial) && <AppText muted>{state.partial}</AppText>}
          {state.phase === 'listening' && (
            <Action label="Finish speaking" small onPress={() => void dictation.finish()} />
          )}
          {state.phase !== 'stopping' && state.phase !== 'authorizing' && (
            <TextAction
              label="Pause speech"
              muted
              onPress={() => void dictation.cancel('Speech paused. Tap Speak when you’re ready.')}
            />
          )}
        </>
      )}
      {!active && (
        <>
          {practiceOpen ? (
            <AppText kind="caption" muted>
              End the current practice session before speaking here.
            </AppText>
          ) : state.exhausted ? (
            <AppText kind="caption" muted>
              Voice time is up for this setup. Continue by typing or review your draft.
            </AppText>
          ) : state.capabilities === undefined ? (
            <AppText kind="caption" muted>
              Checking speech availability…
            </AppText>
          ) : issue ? (
            <>
              <AppText kind="caption" muted>
                {issue} You can type instead.
              </AppText>
              {canAsk && (
                <Action
                  label={state.phase === 'authorizing' ? caption : 'Allow voice permissions'}
                  small
                  variant="soft"
                  disabled={disabled || state.phase !== 'idle'}
                  onPress={() => void dictation.authorize(target)}
                />
              )}
              {denied && (
                <TextAction
                  label="Open iOS Settings"
                  muted
                  onPress={() => void Linking.openSettings().catch(() => undefined)}
                />
              )}
              {(state.capabilities?.localRecognition ||
                state.capabilities?.recognitionSource === 'cloud') &&
                !denied &&
                !canAsk && (
                  <TextAction
                    label="Check voice again"
                    muted
                    onPress={() => void dictation.refresh()}
                  />
                )}
            </>
          ) : (
            <Action
              label={
                existingText
                  ? `Replace ${target} by speaking`
                  : target === 'goal'
                    ? 'Speak your goal'
                    : 'Speak your answer'
              }
              icon="microphone-outline"
              small
              variant="soft"
              disabled={disabled || state.phase !== 'idle'}
              onPress={onStart}
            />
          )}
        </>
      )}
      {state.feedbackTarget === target && Boolean(state.error) && (
        <Notice title="Speech update">{state.error}</Notice>
      )}
      {state.feedbackTarget === target && Boolean(state.notice) && (
        <AppText kind="caption" muted accessibilityLiveRegion="polite">
          {state.notice}
        </AppText>
      )}
    </Stack>
  );
}
