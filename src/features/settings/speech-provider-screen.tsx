import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { practiceIsOpen } from '@/features/agents/use-draft-dictation';
import { usePreview } from '@/preview/store';
import { foregroundBusyMessage, reserveForeground } from '@/services/foreground';
import {
  ManagedServiceError,
  managedServicesConfigured,
  readBalance,
  readCatalog,
  readSession,
} from '@/services/managed/client';
import {
  readServices,
  saveServices,
  type ServicePreferences,
} from '@/services/managed/preferences';
import { AppText, Button, Field, Notice, Screen } from '@/ui/primitives';
import { Group, ListRow, PageHeader } from '@/ui/repartee';
import { AppleSpeechSettings } from './speech-settings-screen';
import { OpenRouterSpeechSettings } from './openrouter-speech-settings';

const speech = {
  recognition: {
    title: 'Recognition',
    setting: 'recognition',
    path: '/settings/recognition',
    vendor: 'Soniox',
    data: 'Soniox receives audio from your speaking turns for transcription.',
    managedData: 'Dialent sends audio from your speaking turns to OpenRouter for transcription.',
  },
  voice: {
    title: 'Voice',
    setting: 'synthesis',
    path: '/settings/voice',
    vendor: 'ElevenLabs',
    data: 'ElevenLabs receives your partner’s reply text to generate audio.',
    managedData: 'Dialent sends your partner’s reply text to OpenRouter to generate audio.',
  },
} as const;

type SpeechTab = keyof typeof speech;
type Provider = ServicePreferences['recognition'];
type ManagedAvailability = { rate: number; unit: string; signedIn: boolean };

export function SpeechProviderScreen({ tab, provider }: { tab: SpeechTab; provider?: Provider }) {
  const { localStorage, getSnapshot } = usePreview();
  const { title, setting, path, vendor, managedData } = speech[tab];
  const cloud = Platform.OS === 'ios' && localStorage;
  const [preferences, setPreferences] = useState<ServicePreferences | null>(null);
  const [managed, setManaged] = useState<ManagedAvailability | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const active = preferences?.[setting];
  const inPractice = practiceIsOpen(getSnapshot());

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      const { signal } = controller;
      async function load() {
        try {
          const settings = await readServices();
          if (signal.aborted) return;
          setPreferences(settings);
          if (provider !== 'managed' || !cloud || !managedServicesConfigured) return;
          setManaged(null);
          const [catalog, account] = await Promise.all([readCatalog(signal), readSession()]);
          if (signal.aborted) return;
          const rate = tab === 'recognition' ? catalog.stt_credits : catalog.tts_credits;
          let signedIn = Boolean(account);
          if (rate && account) {
            try {
              await readBalance(account, signal);
            } catch (cause) {
              if (!(cause instanceof ManagedServiceError && cause.status === 401)) throw cause;
              signedIn = false;
            }
          }
          if (!signal.aborted)
            setManaged({
              rate,
              signedIn,
              unit:
                tab === 'recognition'
                  ? 'spoken turn up to 45 seconds'
                  : `${catalog.tts_characters} characters`,
            });
        } catch {
          if (!signal.aborted) setError('Could not load provider settings. Go back and try again.');
        }
      }
      setError('');
      setSaved(false);
      void load();
      return () => controller.abort();
    }, [cloud, provider, tab]),
  );

  async function save(patch: Partial<ServicePreferences>) {
    const next = patch[setting];
    if (next && next !== 'apple' && next !== active) {
      const recognition = tab === 'recognition';
      const recipient =
        next === 'managed'
          ? 'Dialent and OpenRouter'
          : next === 'openrouter'
            ? 'OpenRouter'
            : vendor;
      const content = recognition
        ? 'your microphone audio for dictation and conversation transcription'
        : 'your partner’s reply text to generate speech';
      Alert.alert(
        recognition ? 'Share your speech audio?' : 'Share your partner’s replies?',
        `${recipient} will receive ${content}. Switch back to Apple in ${title} settings to stop sharing.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Allow sharing', onPress: () => void persist(patch) },
        ],
      );
      return;
    }
    await persist(patch);
  }

  async function persist(patch: Partial<ServicePreferences>) {
    if (!preferences || !cloud) return;
    if (practiceIsOpen(getSnapshot())) {
      setError('End the current conversation before changing providers.');
      return;
    }
    const release = reserveForeground();
    if (!release) {
      setError(foregroundBusyMessage);
      return;
    }
    setBusy(true);
    setSaved(false);
    setError('');
    try {
      const next = { ...(await readServices()), ...patch };
      await saveServices(next);
      setPreferences(next);
      setSaved(true);
    } catch {
      setError('Could not save provider settings. Try again.');
    } finally {
      release();
      setBusy(false);
    }
  }

  function open(next: Provider) {
    router.push({
      pathname: '/settings/[speech]/[provider]',
      params: { speech: tab, provider: next },
    });
  }

  const showManaged = cloud && Boolean(managedServicesConfigured || active === 'managed');
  const providerNames = {
    apple: 'Apple',
    managed: 'Dialent',
    personal: vendor,
    openrouter: 'OpenRouter',
  };

  if (!provider)
    return (
      <>
        <PageHeader
          title="Settings"
          back={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
        />
        <Screen>
          <AppText kind="title">{title} provider</AppText>
          <Group>
            <ListRow
              label="Apple"
              value={active === 'apple' ? 'On-device · In use' : 'On-device'}
              onPress={() => open('apple')}
              last={!cloud}
            />
            {showManaged && (
              <ListRow
                label="Dialent"
                value={active === 'managed' ? 'In use' : 'Credits'}
                onPress={() => open('managed')}
              />
            )}
            {cloud && (
              <>
                <ListRow
                  label="OpenRouter"
                  value={active === 'openrouter' ? 'In use' : 'API key'}
                  onPress={() => open('openrouter')}
                />
                <ListRow
                  label={`My ${vendor} key`}
                  value={active === 'personal' ? 'In use' : 'API key'}
                  onPress={() => open('personal')}
                  last
                />
              </>
            )}
          </Group>
          {error && <Notice title="Provider settings">{error}</Notice>}
        </Screen>
      </>
    );

  return (
    <>
      <PageHeader title={`${title} provider`} back={() => router.dismissTo(path)} />
      <Screen>
        <AppText kind="title">
          {providerNames[provider]} {title.toLowerCase()}
        </AppText>
        {active === provider && <AppText muted>Currently in use</AppText>}
        {inPractice && provider !== 'apple' && (
          <Notice title="A conversation is open">
            End the conversation before changing speech providers.
          </Notice>
        )}
        {provider === 'apple' ? (
          <>
            {cloud && preferences && active !== 'apple' && (
              <Button
                label="Use Apple"
                busy={busy}
                disabled={busy || inPractice}
                onPress={() => void save({ [setting]: 'apple' })}
              />
            )}
            <AppleSpeechSettings tab={tab} />
          </>
        ) : !cloud ? (
          <Notice title="Available on iPhone">
            Configure this provider in the Dialent iPhone app.
          </Notice>
        ) : provider === 'managed' ? (
          <>
            <AppText muted>{managedData} Dialent uses credits from your balance.</AppText>
            {managed?.rate ? (
              <>
                <AppText muted>
                  {managed.rate} {managed.rate === 1 ? 'credit' : 'credits'} per {managed.unit}.
                </AppText>
                {managed.signedIn ? (
                  active !== 'managed' && (
                    <Button
                      label="Use Dialent credits"
                      busy={busy}
                      disabled={!preferences || busy || inPractice}
                      onPress={() => void save({ [setting]: 'managed' })}
                    />
                  )
                ) : (
                  <Button
                    label="Sign in under Credits & providers"
                    onPress={() => router.push('/settings/services')}
                  />
                )}
              </>
            ) : (
              <AppText muted>
                {!managedServicesConfigured || managed
                  ? 'This provider is currently unavailable in Dialent.'
                  : error
                    ? 'Availability could not be checked.'
                    : 'Checking Dialent availability…'}
              </AppText>
            )}
          </>
        ) : preferences && provider === 'openrouter' ? (
          <OpenRouterSpeechSettings
            recognition={tab === 'recognition'}
            active={active === 'openrouter'}
            preferences={preferences}
            disabled={busy || inPractice}
            save={save}
          />
        ) : preferences ? (
          <PersonalSpeechSettings
            tab={tab}
            active={active === 'personal'}
            preferences={preferences}
            disabled={busy || inPractice}
            save={save}
          />
        ) : null}
        {error && <Notice title="Provider settings">{error}</Notice>}
        {saved && <AppText accessibilityLiveRegion="polite">Provider settings saved.</AppText>}
      </Screen>
    </>
  );
}

function PersonalSpeechSettings({
  tab,
  active,
  preferences,
  disabled,
  save,
}: {
  tab: SpeechTab;
  active: boolean;
  preferences: ServicePreferences;
  disabled: boolean;
  save: (patch: Partial<ServicePreferences>) => Promise<void>;
}) {
  const { vendor, data } = speech[tab];
  const recognition = tab === 'recognition';
  const [apiKey, setApiKey] = useState(
    recognition ? preferences.sonioxKey : preferences.elevenLabsKey,
  );
  const [voiceId, setVoiceId] = useState(preferences.elevenLabsVoice);
  const key = apiKey.trim();
  const voice = voiceId.trim();
  const validKey = /^[!-~]*$/.test(key) && (active || key.length > 0);
  const validVoice = recognition || /^[A-Za-z0-9_-]{1,64}$/.test(voice);

  return (
    <>
      <AppText muted>
        {data} Usage is billed through your {vendor} account.
      </AppText>
      <Field
        label={`${vendor} API key`}
        value={apiKey}
        onChangeText={setApiKey}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={512}
      />
      {!recognition && (
        <Field
          label="ElevenLabs voice ID"
          value={voiceId}
          onChangeText={setVoiceId}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={64}
        />
      )}
      <Button
        label={active ? `Save ${vendor} settings` : `Save and use ${vendor}`}
        disabled={disabled || !validKey || !validVoice}
        onPress={() =>
          void save(
            recognition
              ? { recognition: 'personal', sonioxKey: key }
              : { synthesis: 'personal', elevenLabsKey: key, elevenLabsVoice: voice },
          )
        }
      />
    </>
  );
}
