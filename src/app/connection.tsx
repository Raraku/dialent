import { router } from 'expo-router';
import { Platform } from 'react-native';
import { EndpointPanel } from '@/features/connection/endpoint-panel';
import { FirecrawlPanel } from '@/features/connection/firecrawl-panel';
import { AppText, Screen } from '@/ui/primitives';
import { managedBaseURL } from '@/services/managed/client';
import { TextLink } from '@/ui/repartee';
export default function ConnectionScreen() {
  return (
    <Screen>
      {Platform.OS === 'ios' ? (
        <>
          {managedBaseURL && (
            <TextLink
              label="Choose a Dialent model"
              onPress={() => router.push('/settings/services')}
            />
          )}
          <EndpointPanel showOpenRouterWebTools />
          <FirecrawlPanel />
        </>
      ) : (
        <>
          <AppText kind="title">Connect AI</AppText>
          <AppText muted>
            Dialent uses your own API key. Set up your OpenAI-compatible connection in the iPhone
            app. Your key stays in Keychain.
          </AppText>
        </>
      )}
    </Screen>
  );
}
