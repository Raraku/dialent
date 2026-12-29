import { useState } from 'react';
import { router } from 'expo-router';
import { Alert, View } from 'react-native';
import { usePreview } from '@/preview/store';
import { cancelForeground } from '@/services/foreground';
import { recapJobs } from '@/features/conversations/recap-runtime';
import { releasePracticeRuntime } from '@/features/conversations/practice-runtime';
import { finishLocalRemoval } from '@/features/conversations/local-removal';
import { managedServicesConfigured } from '@/services/managed/client';
import { PolicyLinks } from '@/ui/policy-links';
import { AppText, Button, Notice, Screen } from '@/ui/primitives';
import { BottomSheet, Group, ListRow, Symbol, TextLink } from '@/ui/repartee';
export default function PrivacyScreen() {
  const store = usePreview();
  const [deleting, setDeleting] = useState(false);
  const [scope, setScope] = useState<'transcripts' | 'drafts' | 'all'>('all');
  const [error, setError] = useState('');
  function remove() {
    const labels = {
      transcripts: 'saved transcripts',
      drafts: 'unfinished drafts',
      all: 'everything',
    };
    Alert.alert(
      `Delete ${labels[scope]}?`,
      scope === 'all'
        ? 'All agents, notes, history, memory, your provider keys, usage records and reminders will be deleted from this phone. This can’t be undone. Guest credits stay accessible on this iPhone. Sign in again for a linked balance.'
        : scope === 'transcripts'
          ? 'Saved setup and conversation transcripts will be deleted. Recaps stay with source links and copied passages removed. The current conversation will end.'
          : 'All unfinished agents and saved brief edit drafts will be deleted. Accepted agents and conversations stay.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Delete ${labels[scope]}`,
          style: 'destructive',
          onPress: () => {
            if (scope === 'transcripts') {
              const result = store.deleteSavedTranscripts();
              if (!result.ok) {
                setError(result.error.message);
                return;
              }
              finishLocalRemoval(store, result.value);
            } else if (scope === 'drafts') {
              const result = store.deleteUnfinishedDrafts();
              if (!result.ok) {
                setError(result.error.message);
                return;
              }
              void cancelForeground();
            } else {
              const active = store.getSnapshot().activeSession;
              const result = store.reset();
              if (!result.ok) {
                setError(result.error.message);
                return;
              }
              void cancelForeground();
              if (active) void releasePracticeRuntime(active.id);
              recapJobs(store).purge();
            }
            setDeleting(false);
          },
        },
      ],
    );
  }
  const explanations = [
    [
      'phone-portrait-outline',
      'Stays on this phone',
      'Agents, paths, drafts, notes, saved attachments, recaps, memory and history. Your provider keys are in Keychain. There is no cloud copy.',
    ],
    [
      'paper-plane-outline',
      'Sent to your AI provider',
      'Your goal, brief, relevant notes, saved context, attachment excerpts and finished speech can be sent for a reply. Your provider decides how long to keep them.',
    ],
    [
      'mic-off-outline',
      'Speech audio',
      'Apple recognition processes speech on this phone. If you choose cloud recognition, your speaking turns go to OpenRouter or Soniox. The microphone can stay active when your iPhone is locked. Use Mute, Pause, or End to turn it off.',
    ],
  ] as const;
  return (
    <>
      <Screen>
        <AppText kind="title">Privacy & data</AppText>
        <PolicyLinks />
        {explanations.map(([icon, title, text]) => (
          <View key={title} style={{ gap: 10 }}>
            <Symbol name={icon} size={24} />
            <AppText kind="subheading">{title}</AppText>
            <AppText muted>{text}</AppText>
          </View>
        ))}
        <AppText kind="caption" muted>
          Files are read on this phone. Saved attachments stay with their agent. Your AI provider
          can see filenames during practice and receive excerpts when you ask about a file, when it
          looks up a passage, or when you turn on Use attachments to draft. Files added in
          conversation setup are cleared when that conversation ends. The discussion may appear in
          transcripts or recaps.
        </AppText>
        <AppText kind="caption" muted>
          Full transcript saving is optional. With saving off, finished conversation text stays in
          memory for the conversation and up to five minutes afterward for its recap. Saved setup
          transcripts expire with an unfinished draft after 30 days of inactivity.
        </AppText>
        <AppText kind="caption" muted>
          Notes you ask an agent to remember are kept in What it remembers. You can remove them
          there.
        </AppText>
        <AppText kind="caption" muted>
          A path can send points and open questions from earlier modules’ recaps to your AI provider
          to help the next conversation pick up where you left off.
        </AppText>
        <AppText kind="caption" muted>
          Optional web tools use practice queries. Firecrawl receives the query, and your AI
          endpoint receives the results. With OpenRouter web tools enabled, OpenRouter can share
          queries and public URLs with its search and fetch services. If you ask to save results,
          selected excerpts and links stay in the agent’s memory even when transcripts are off.
        </AppText>
        <AppText kind="caption" muted>
          Cloud voice sends your partner’s reply text to OpenRouter or ElevenLabs. Dialent credits
          use OpenRouter for AI chat, recognition, and voice. Dialent keeps account, purchase, and
          credit records. Apple and RevenueCat process App Store purchases. A guest account uses a
          random ID and a key stored on this iPhone. Link or delete it in Credits &amp; providers.
        </AppText>
        {managedServicesConfigured && (
          <AppText kind="caption" muted>
            Dialent Cloud uses Apple App Attest to verify this app. After sign-in, Dialent links a
            verification key for this installation to your account.
          </AppText>
        )}
        <TextLink label="Manage AI connection" onPress={() => router.push('/connection')} />
        {managedServicesConfigured && (
          <TextLink
            label="Manage Dialent account"
            onPress={() => router.push('/settings/services')}
          />
        )}
        <TextLink label="Delete data…" danger onPress={() => setDeleting(true)} />
        {Boolean(error) && <Notice title="Could not delete data">{error}</Notice>}
      </Screen>
      <BottomSheet label="delete data" visible={deleting} onClose={() => setDeleting(false)}>
        <AppText kind="heading">Delete data</AppText>
        <Group>
          {(['transcripts', 'drafts', 'all'] as const).map((item, index) => (
            <ListRow
              key={item}
              label={
                item === 'transcripts'
                  ? 'Saved transcripts only'
                  : item === 'drafts'
                    ? 'Unfinished drafts'
                    : 'Everything'
              }
              last={index === 2}
              onPress={() => setScope(item)}
            >
              {scope === item && <Symbol name="checkmark-circle" />}
            </ListRow>
          ))}
        </Group>
        <AppText muted>
          {scope === 'transcripts'
            ? 'Recaps stay, marked as transcript removed.'
            : scope === 'drafts'
              ? `${store.drafts.length + Object.keys(store.agentEdits).length} drafts. Accepted agents stay.`
              : 'All agents, history, memory, your provider keys and reminders.'}
        </AppText>
        <AppText kind="caption" muted>
          This can’t be undone, and there’s no backup. Your AI provider may keep its own records.
        </AppText>
        <Button
          label={
            scope === 'all'
              ? 'Delete everything'
              : scope === 'drafts'
                ? 'Delete unfinished drafts'
                : 'Delete saved transcripts'
          }
          onPress={remove}
        />
        <TextLink label="Cancel" onPress={() => setDeleting(false)} />
      </BottomSheet>
    </>
  );
}
