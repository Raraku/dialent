import { router } from 'expo-router';
import { usePreview } from '@/preview/store';
import { AppText, Button, Card, Screen } from '@/ui/primitives';

export default function PrivacyScreen() {
  const { localStorage } = usePreview();
  return (
    <Screen>
      {!localStorage && (
        <AppText muted>
          The browser preview keeps sample data in memory. These details describe the iPhone app.
        </AppText>
      )}
      <Card>
        <AppText kind="heading">On your iPhone</AppText>
        <AppText>
          Repartee saves your agents, drafts, notes, practice history, recaps, and conversation
          memory on this iPhone. Your AI and Firecrawl keys stay in Keychain. Repartee has no cloud
          library or account.
        </AppText>
        <AppText>
          Spoken setup and practice process microphone audio on the iPhone during each turn.
        </AppText>
      </Card>
      <Card>
        <AppText kind="heading">Text you share with AI</AppText>
        <AppText>
          After you allow sharing, Repartee sends relevant text directly to your saved AI endpoint.
          Requests can include goals, briefs, selected notes, attachment excerpts, saved context,
          finalized speech, and recap summaries. Your provider controls how it uses and retains the
          text.
        </AppText>
        <AppText>
          Files are read on this phone. Repartee sends the reviewed text and filename for the
          conversation, then discards the attachment. The discussion may appear in transcripts or
          recaps.
        </AppText>
        <AppText>
          Notes you ask an agent to remember are kept in Conversation memory. You can remove them
          there.
        </AppText>
        <AppText>
          Use Stop sharing text in AI connection to turn off future sharing and keep your
          connection. The connection test uses a sample prompt.
        </AppText>
        <AppText>
          If you enable Firecrawl, it receives search queries your agent writes during practice.
          Queries can include words from the conversation. Search results go to your AI endpoint.
          You can turn off web search and remove the key in AI connection.
        </AppText>
        <AppText>
          If you enable OpenRouter web tools, OpenRouter can send search queries and public page
          URLs from practice to the services that run those tools. You can turn off OpenRouter web
          tools in AI connection.
        </AppText>
        {localStorage && (
          <Button
            label="Manage AI connection"
            variant="secondary"
            onPress={() => router.push('/connection')}
          />
        )}
      </Card>
      <Card>
        <AppText kind="heading">Transcripts and recaps</AppText>
        <AppText>
          Full transcript saving is off by default. An opted-in setup transcript lasts until its
          draft is activated, discarded, or expires after 30 days of inactivity. An opted-in
          practice transcript stays with its conversation until you delete it.
        </AppText>
        <AppText>
          With saving off, finalized practice text stays in memory for the conversation and for up
          to five minutes afterward so Repartee can make a recap. The recap and conversation history
          can stay saved.
        </AppText>
      </Card>
      <Card>
        <AppText kind="heading">Remove saved data</AppText>
        <AppText>
          Open a recap to delete its transcript or conversation. Delete an agent from its detail
          screen. You can view or clear request timings, status, and reported token counts in AI
          usage and diagnostics.
        </AppText>
        <AppText>
          Use Delete all local data in Settings to remove the library, saved connections and keys,
          diagnostics, and reminders from this iPhone. Ask your providers about deleting text they
          already received.
        </AppText>
      </Card>
    </Screen>
  );
}
