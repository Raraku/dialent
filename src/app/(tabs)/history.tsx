import { SessionList } from '@/features/conversations/session-list';
import { usePreview } from '@/preview/store';
import { AppText, EmptyState, PreviewNotice, Screen, Stack } from '@/ui/primitives';

export default function HistoryScreen() {
  const { localStorage } = usePreview();
  return (
    <Screen>
      {!localStorage && <PreviewNotice />}
      <Stack>
        <AppText kind="title">Conversations to{`\n`}come back to.</AppText>
        <AppText muted>
          {localStorage
            ? 'Your practice history is saved on this device. Transcripts are optional.'
            : "Your recaps keep the useful ideas close, even when a full transcript isn't saved."}
        </AppText>
      </Stack>
      <SessionList
        emptyState={
          <EmptyState
            title="Your conversations will live here"
            detail="Start with an agent and a subject you'd like to explore."
          />
        }
      />
    </Screen>
  );
}
