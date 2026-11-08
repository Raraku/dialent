import { ToggleRow } from '@/ui/controls';
import { router } from 'expo-router';
import { usePreview } from '@/preview/store';
import { AppText, Button, Card, Chip, PreviewNotice, Screen } from '@/ui/primitives';

export default function SettingsScreen() {
  const { reset, transcriptDefault, setTranscriptDefault } = usePreview();
  return (
    <Screen>
      <PreviewNotice />
      <AppText kind="title">On your terms.</AppText>
      <Card>
        <Chip label="One AI connection" />
        <AppText kind="heading">OpenAI endpoint</AppText>
        <AppText muted>
          API key and model setup will be available with the inference integration. This preview
          doesn&apos;t accept credentials.
        </AppText>
        <AppText kind="caption">https://api.openai.com/v1</AppText>
        <Button label="Connection setup coming next" disabled />
      </Card>
      <Card>
        <AppText kind="heading">Keep what is useful</AppText>
        <ToggleRow
          label="Save full transcripts by default"
          value={transcriptDefault}
          onChange={setTranscriptDefault}
          detail="Applies to future conversation previews. A session keeps the choice it started with."
        />
        <AppText muted>
          The app will save agents, notes, recaps, and compact memory on this device. Full
          transcripts will be optional.
        </AppText>
        <AppText kind="caption" muted>
          Local persistence and data controls are planned for Phase 5. Preview content is in memory
          only.
        </AppText>
      </Card>
      <Card>
        <AppText kind="heading">Preview controls</AppText>
        <Button
          label="Reset sample data"
          variant="secondary"
          onPress={() => {
            reset();
            router.replace('/');
          }}
        />
      </Card>
    </Screen>
  );
}
