import { router, useLocalSearchParams } from 'expo-router';
import { Platform } from 'react-native';
import { EndpointPanel } from '@/features/connection/endpoint-panel';
import { FirecrawlPanel } from '@/features/connection/firecrawl-panel';
import { AppText, Button, Screen, Stack } from '@/ui/primitives';
import { managedServicesConfigured } from '@/services/managed/client';
import { TextLink } from '@/ui/repartee';

export default function ConnectionScreen() {
  const { from, personal } = useLocalSearchParams<{ from?: string; personal?: string }>();
  const setup = from === 'draft' || from === 'practice';
  const managed = () => router.replace({ pathname: '/settings/services', params: { from } });
  if (Platform.OS !== 'ios')
    return (
      <Screen>
        <AppText kind="title">Connect AI</AppText>
        <AppText muted>
          Choose an AI provider in the iPhone app. You can keep editing your draft here.
        </AppText>
      </Screen>
    );
  if (setup && managedServicesConfigured && !personal)
    return (
      <Screen contentStyle={{ gap: 32 }}>
        <Stack>
          <AppText kind="title">Who should power your conversations?</AppText>
          <AppText muted>
            {from === 'draft'
              ? 'Your draft is saved on this iPhone.'
              : 'Your conversation setup will stay here.'}{' '}
            Choose how to get AI help with briefs, replies and recaps. You can switch later in
            Settings.
          </AppText>
        </Stack>
        <Stack>
          <AppText kind="heading">Dialent credits</AppText>
          <AppText muted>
            Sign in with Apple. Check your balance and the cost per request before you start. If you
            need credits, you can buy them in the app.
          </AppText>
          <Button label="Use Dialent" onPress={managed} />
        </Stack>
        <Stack>
          <AppText kind="heading">Your own provider</AppText>
          <AppText muted>
            Bring an OpenAI-compatible connection. Your provider bills you directly. No Dialent
            account needed.
          </AppText>
          <Button
            label="Connect my own provider"
            variant="secondary"
            onPress={() => router.setParams({ personal: '1' })}
          />
        </Stack>
        <TextLink
          label={from === 'draft' ? 'Back to my draft' : 'Back to setup'}
          onPress={() => router.back()}
        />
      </Screen>
    );
  return (
    <Screen key="personal">
      <EndpointPanel setup={setup} showOpenRouterWebTools={!setup} />
      {managedServicesConfigured && (
        <TextLink
          label={setup ? 'Use Dialent instead' : 'Choose a Dialent model'}
          onPress={setup ? managed : () => router.push('/settings/services')}
        />
      )}
      {!setup && <FirecrawlPanel />}
    </Screen>
  );
}
