import { Linking, View } from 'react-native';
import type { DraftSpeechField } from '@/services/voice/draft-dictation';
import { recognitionReadiness } from '@/services/voice/readiness';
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
}: {
  dictation: Dictation;
  target: DraftSpeechField;
  existingText: boolean;
  disabled: boolean;
  practiceOpen: boolean;
  onStart: () => void;
}) {
  const { state } = dictation;
  const active = state.target === target;
  const issue = state.capabilities === undefined ? null : recognitionReadiness(state.capabilities);
  const permissions = state.capabilities
    ? [state.capabilities.microphonePermission, state.capabilities.speechPermission]
    : [];
  const canAsk =
    state.capabilities?.localRecognition &&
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
              Checking local speech availability…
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
              {state.capabilities?.localRecognition && !denied && !canAsk && (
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
