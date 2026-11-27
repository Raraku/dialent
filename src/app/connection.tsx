import { Platform } from 'react-native';
import { EndpointPanel } from '@/features/connection/endpoint-panel';
import { FirecrawlPanel } from '@/features/connection/firecrawl-panel';
import { AppText, Screen } from '@/ui/primitives';
export default function ConnectionScreen() {
  return (
    <Screen>
      {Platform.OS === 'ios' ? (
        <>
          <EndpointPanel showOpenRouterWebTools />
          <FirecrawlPanel />
        </>
      ) : (
        <>
          <AppText kind="title">Connect AI</AppText>
          <AppText muted>
            Repartee uses your own API key. Set up your OpenAI-compatible connection in the iPhone
            app. Your key stays in Keychain.
          </AppText>
        </>
      )}
    </Screen>
  );
}
