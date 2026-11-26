import { Platform } from 'react-native';
import { EndpointPanel } from '@/features/connection/endpoint-panel';
import { FirecrawlPanel } from '@/features/connection/firecrawl-panel';
import { AppText, Screen } from '@/ui/primitives';

export default function ConnectionScreen() {
  return (
    <Screen>
      <AppText muted>
        Repartee saves your endpoint settings on this iPhone and keeps the API key in Keychain. When
        you request AI help, the endpoint receives the text described on that screen.
      </AppText>
      {Platform.OS === 'ios' ? (
        <>
          <AppText muted>
            Disconnecting removes the saved connection and key from this iPhone. Manage the key’s
            validity with your provider.
          </AppText>
          <EndpointPanel showOpenRouterWebTools />
          <FirecrawlPanel />
        </>
      ) : (
        <AppText muted>Set up the connection in the iPhone app.</AppText>
      )}
    </Screen>
  );
}
