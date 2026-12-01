import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import {
  pathChanges,
  pathVersion,
  rewordModule,
  type PathChange,
  type PathVersion,
} from '@/domain/paths';
import { DraftDictationControls } from '@/features/agents/draft-dictation-controls';
import { useDraftRequest } from '@/features/agents/use-draft-guide';
import { practiceIsOpen, useDraftDictation } from '@/features/agents/use-draft-dictation';
import { previewPathChanges } from '@/fixtures/paths';
import { describeBriefChanges } from '@/preview/edits';
import { usePreview } from '@/preview/store';
import { generatePathRevision } from '@/services/drafting/path-revision';
import { AppText, Button, Field, Notice, Screen, Stack } from '@/ui/primitives';
import { MissingRecord, PageHeader, TextLink } from '@/ui/repartee';
import { useTheme } from '@/ui/theme';

type Proposal = {
  version: PathVersion;
  changes: PathChange[];
  model?: string;
};

export default function ChangePathScreen() {
  const { pathId } = useLocalSearchParams<{ pathId: string }>();
  const store = usePreview();
  const path = store.paths.find(({ id }) => id === pathId);
  const guide = useDraftRequest(store.localStorage);
  const dictation = useDraftDictation(store.localStorage, store.getSnapshot);
  const practiceOpen = practiceIsOpen(store);
  const speaking = dictation.state.phase !== 'idle';
  const [change, setChange] = useState('');
  const [proposal, setProposal] = useState<Proposal>();
  const [error, setError] = useState('');
  const { colors } = useTheme();
  const back = () => router.dismissTo({ pathname: '/paths/[pathId]', params: { pathId } });

  if (!path)
    return (
      <>
        <PageHeader back={() => router.replace('/')} />
        <Screen>
          <MissingRecord />
        </Screen>
      </>
    );
  const ask = () => {
    if (practiceOpen || guide.isRunning() || dictation.isBusy() || !change.trim()) return;
    setError('');
    const version = pathVersion(path, store.agents);
    const review = (changes: PathChange[], model?: string) => {
      if (changes.length) setProposal({ version, changes, ...(model ? { model } : {}) });
      else
        setError(
          store.localStorage
            ? 'There were no changes to review. Try being more specific.'
            : 'The browser preview can show a sample change about audio EQ.',
        );
    };
    if (store.localStorage) {
      void guide.run(
        { kind: 'path', path: version },
        (provider, signal) => generatePathRevision(provider, path, store.agents, change, signal),
        review,
      );
    } else {
      review(pathChanges(previewPathChanges(path, store.agents, change), path, store.agents) ?? []);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <PageHeader title="Change the path" back={back} />
      <Screen contentStyle={{ gap: 20 }}>
        {proposal ? (
          <>
            <View
              style={{
                alignSelf: 'flex-end',
                maxWidth: '90%',
                padding: 16,
                borderRadius: 18,
                backgroundColor: colors.inset,
              }}
            >
              <AppText>{change}</AppText>
            </View>
            <AppText kind="heading">Here’s what I’d change.</AppText>
            <View>
              {proposal.changes.map((proposed, index) => {
                const agent =
                  'agentId' in proposed
                    ? store.agents.find(({ id }) => id === proposed.agentId)
                    : undefined;
                const number = agent
                  ? path.modules.findIndex(({ agentId }) => agentId === agent.id) + 1
                  : path.modules.length +
                    proposal.changes.slice(0, index + 1).filter(({ kind }) => kind === 'add')
                      .length;
                return (
                  <View key={index} style={[styles.change, { borderColor: colors.border }]}>
                    <AppText kind="caption" style={{ color: colors.accent }}>
                      {proposed.kind === 'add'
                        ? `New · module ${number}`
                        : `Module ${number} · ${proposed.kind === 'reword' ? 'reworded' : proposed.status === 'skipped' ? 'optional' : 'restored'}`}
                    </AppText>
                    {proposed.kind === 'add' ? (
                      <>
                        <AppText kind="subheading">{proposed.module.name}</AppText>
                        <AppText muted>
                          {proposed.module.intention[0]!.toUpperCase() +
                            proposed.module.intention.slice(1)}{' '}
                          · {proposed.module.situation ?? proposed.module.objective}
                        </AppText>
                      </>
                    ) : agent && proposed.kind === 'status' ? (
                      <>
                        <AppText kind="subheading">{agent.brief.name}</AppText>
                        <AppText muted>
                          {proposed.status === 'skipped'
                            ? 'Kept in the list, skipped by default'
                            : 'Back in the path’s upcoming modules'}
                        </AppText>
                      </>
                    ) : agent && proposed.kind === 'reword' ? (
                      describeBriefChanges(agent.brief, rewordModule(agent.brief, proposed)).map(
                        (item) => (
                          <View key={item.label} style={{ gap: 4 }}>
                            <AppText kind="caption" muted>
                              {item.label}
                            </AppText>
                            <AppText muted style={{ textDecorationLine: 'line-through' }}>
                              {item.before}
                            </AppText>
                            <AppText>{item.after}</AppText>
                          </View>
                        ),
                      )
                    ) : (
                      <AppText muted>This module has changed.</AppText>
                    )}
                  </View>
                );
              })}
            </View>
            {Boolean(error) && <Notice title="Could not apply changes">{error}</Notice>}
            <Button
              label="Apply changes"
              onPress={() => {
                const result = store.applyPathChanges(
                  proposal.version,
                  proposal.changes,
                  proposal.model,
                );
                if (result.ok) back();
                else setError(result.error.message);
              }}
            />
            <Button
              label="Keep talking"
              variant="secondary"
              onPress={() => {
                setError('');
                setProposal(undefined);
              }}
            />
          </>
        ) : (
          <>
            <AppText kind="title">Change the path</AppText>
            <AppText muted>What would you change about {path.name}?</AppText>
            <Field
              label="What’s different?"
              value={change}
              onChangeText={setChange}
              maxLength={2000}
              multiline
              editable={!speaking && !guide.pending}
            />
            {store.localStorage && (
              <DraftDictationControls
                dictation={dictation}
                target="answer"
                existingText={Boolean(change.trim())}
                disabled={guide.pending}
                practiceOpen={practiceOpen}
                onStart={() => void dictation.start('answer', setChange)}
              />
            )}
            {Boolean(error || guide.error) && (
              <Notice title="Could not update the path">{error || guide.error}</Notice>
            )}
            {store.localStorage && !guide.endpoint ? (
              guide.endpoint === null ? (
                <Button
                  label="Connect AI"
                  onPress={() => router.push('/connection')}
                  disabled={speaking}
                />
              ) : (
                <AppText kind="caption" muted>
                  Checking your AI connection…
                </AppText>
              )
            ) : (
              <Stack>
                <Button
                  label="Review changes"
                  onPress={ask}
                  busy={guide.pending}
                  disabled={!change.trim() || practiceOpen || speaking}
                />
                {guide.pending && <TextLink label="Cancel request" onPress={guide.cancel} />}
              </Stack>
            )}
          </>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  change: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 14, gap: 6 },
});
