import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { IntentionSelector, SessionLengthPicker } from '@/features/agents/components';
import { ToggleRow } from '@/ui/controls';
import type { Intention } from '@/domain/contracts';
import { nextFocus } from '@/domain/continuity';
import { usePreview } from '@/preview/store';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  Field,
  Notice,
  PreviewNotice,
  Screen,
  Stack,
} from '@/ui/primitives';

export default function SetupScreen() {
  const { agentId } = useLocalSearchParams<{ agentId: string }>();
  const { agents, sessions, beginSession, transcriptDefault } = usePreview();
  const agent = agents.find((item) => item.id === agentId);
  const [saveTranscript, setSaveTranscript] = useState(transcriptDefault);
  const [error, setError] = useState('');
  const [intention, setIntention] = useState<Intention>(agent?.brief.default_intention ?? 'build');
  const [minutes, setMinutes] = useState<5 | 10 | 15>(10);
  const [focus, setFocus] = useState(agent ? nextFocus(agent, sessions).focus : '');
  const [situation, setSituation] = useState(agent?.brief.scenario?.situation ?? '');
  if (!agent)
    return (
      <Screen>
        <ErrorState
          title="Agent not found"
          detail="Return to Agents and choose an available agent."
          onRetry={() => router.replace('/')}
        />
      </Screen>
    );
  const needsSituation = intention === 'prepare' && !situation.trim();
  return (
    <Screen>
      <PreviewNotice />
      <AppText kind="eyebrow" muted>
        {agent.brief.name}
      </AppText>
      <AppText kind="title">What works{`\n`}for today?</AppText>
      <Stack>
        <AppText kind="heading">An approach</AppText>
        <IntentionSelector value={intention} onChange={setIntention} />
      </Stack>
      <Field
        label="Today's focus"
        value={focus}
        onChangeText={setFocus}
        multiline
        maxLength={500}
      />
      {intention === 'prepare' && (
        <Field
          label="The situation"
          value={situation}
          onChangeText={setSituation}
          placeholder="Explain an index proposal at a team meeting."
          multiline
          maxLength={1000}
          hint="This changes today's conversation, not the agent's lasting purpose."
        />
      )}
      <Stack>
        <AppText kind="heading">Time to talk</AppText>
        <SessionLengthPicker value={minutes} onChange={setMinutes} />
      </Stack>
      <Card>
        <ToggleRow
          label="Save full transcript"
          value={saveTranscript}
          onChange={setSaveTranscript}
          detail="Choose for this conversation. Recaps can provide continuity either way."
        />
        <AppText kind="caption" muted>
          In the finished app, recaps and compact memory can be saved without a full transcript.
        </AppText>
      </Card>
      <Notice title="This is a conversation preview">
        No microphone permission, recording, or AI request will start.
      </Notice>
      {Boolean(error) && <Notice title="Cannot start this preview">{error}</Notice>}
      <Button
        label="Open conversation preview"
        disabled={!focus.trim() || needsSituation}
        onPress={() => {
          const result = beginSession({
            agent,
            intention,
            focus: focus.trim(),
            minutes,
            situation: situation.trim(),
            saveTranscript,
          });
          if (!result.ok) setError(result.error.message);
          else
            router.push({ pathname: '/sessions/[sessionId]', params: { sessionId: result.value } });
        }}
      />
    </Screen>
  );
}
