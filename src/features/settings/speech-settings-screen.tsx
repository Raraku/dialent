import { router, useFocusEffect } from 'expo-router';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { AppState, Linking, Pressable, View } from 'react-native';
import { createVoiceLab } from '@/experiments/voice/lab';
import { practiceIsOpen, useDraftDictation } from '@/features/agents/use-draft-dictation';
import { usePreview } from '@/preview/store';
import { foregroundBusyMessage, reserveForeground } from '@/services/foreground';
import { speechSettingsBridge } from '@/services/voice/native';
import { recognitionReadiness } from '@/services/voice/readiness';
import {
  voicePreviewText,
  voicePreference,
  voiceRefreshSummary,
  voicesForLanguage,
  type SpeechOptions,
  type SpeechPreferences,
  type SpeechSettingsBridge,
} from '@/services/voice/speech-settings';
import { ChoiceGroup } from '@/ui/controls';
import { AppText, Button, Field, Notice, Screen, Stack } from '@/ui/primitives';
import { BottomSheet, Group, ListRow, PageHeader, Symbol, TextLink } from '@/ui/repartee';
import { fonts, useTheme } from '@/ui/theme';

type Tab = 'recognition' | 'voice';
const engineName = {
  advanced: 'Apple Advanced',
  standard: 'Apple Standard',
  unavailable: 'Unavailable',
};

function VoiceRadio({
  label,
  detail,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  detail: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${label}, ${detail}`}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 72,
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderColor: colors.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View style={{ flex: 1, gap: 5 }}>
        <AppText style={{ fontFamily: fonts.medium }}>{label}</AppText>
        <AppText kind="caption" muted>
          {detail}
        </AppText>
      </View>
      <Symbol
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        color={selected ? colors.accent : colors.secondary}
      />
    </Pressable>
  );
}

function SpeechFrame({ tab, children }: { tab: Tab; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <>
      <PageHeader title="Speech settings" back={() => router.dismissTo('/settings')} />
      <View
        accessibilityRole="tablist"
        style={{
          flexDirection: 'row',
          marginHorizontal: 24,
          backgroundColor: colors.soft,
          borderRadius: 24,
          padding: 4,
        }}
      >
        {(['recognition', 'voice'] as const).map((item) => (
          <Pressable
            key={item}
            accessibilityRole="tab"
            accessibilityLabel={item === 'recognition' ? 'Recognition' : 'Voice'}
            accessibilityState={{ selected: tab === item }}
            aria-selected={tab === item}
            onPress={() => {
              if (tab !== item)
                router.replace(
                  item === 'recognition' ? '/settings/recognition' : '/settings/voice',
                );
            }}
            style={{
              flex: 1,
              minHeight: 44,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 22,
              backgroundColor: tab === item ? colors.surface : 'transparent',
            }}
          >
            <AppText style={{ fontFamily: fonts.semibold }}>
              {item === 'recognition' ? 'Recognition' : 'Voice'}
            </AppText>
          </Pressable>
        ))}
      </View>
      <Screen>{children}</Screen>
    </>
  );
}

export function SpeechSettingsScreen({ tab }: { tab: Tab }) {
  if (!speechSettingsBridge)
    return (
      <SpeechFrame tab={tab}>
        <AppText kind="title">
          {tab === 'recognition' ? 'How you’re heard' : 'How your partner sounds'}
        </AppText>
        <Notice title="Choose speech settings on your iPhone">
          Open the latest Repartee iPhone build to choose Apple recognition, download recognition
          models, and preview installed voices.
        </Notice>
        <AppText muted>
          Your choices stay on that device. No speech provider or API key is needed.
        </AppText>
      </SpeechFrame>
    );
  return <NativeSpeechSettings tab={tab} bridge={speechSettingsBridge} />;
}

function NativeSpeechSettings({ tab, bridge }: { tab: Tab; bridge: SpeechSettingsBridge }) {
  const { getSnapshot } = usePreview();
  const [options, setOptions] = useState<SpeechOptions | null>(null);
  const [busy, setBusy] = useState<'saving' | 'download' | null>(null);
  const [error, setError] = useState('');
  const [captured, setCaptured] = useState('');
  const [picker, setPicker] = useState<Tab | null>(null);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshSummary, setRefreshSummary] = useState('');
  const focused = useRef(false);
  const reading = useRef(0);
  const ownsDownload = useRef(false);
  const [preview] = useState(() =>
    createVoiceLab(
      bridge,
      undefined,
      () => AppState.currentState === 'active' && !practiceIsOpen(getSnapshot()),
      voicePreviewText,
    ),
  );
  const playback = useSyncExternalStore(preview.subscribe, preview.getSnapshot);
  const dictation = useDraftDictation(true, getSnapshot);
  const refresh = useCallback(
    async (announce = false) => {
      const revision = ++reading.current;
      setRefreshing(true);
      setRefreshSummary('');
      if (announce) setError('');
      try {
        const value = await bridge.speechOptions();
        if (focused.current && revision === reading.current) {
          setOptions(value);
          setRefreshSummary(
            announce ? voiceRefreshSummary(value.voices, value.preferences.voiceLocale) : '',
          );
        }
      } catch {
        if (focused.current && revision === reading.current)
          setError('Speech settings could not be read. Try refreshing.');
      } finally {
        if (focused.current && revision === reading.current) setRefreshing(false);
      }
    },
    [bridge],
  );

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      void refresh();
      const disconnect = preview.connect();
      const voiceChanges = bridge.addListener('onSpeechVoicesChanged', () => void refresh());
      const foreground = AppState.addEventListener('change', (state) => {
        if (state === 'active') void refresh();
        else {
          void preview.stop();
          if (ownsDownload.current) void bridge.cancelRecognitionDownload();
        }
      });
      return () => {
        focused.current = false;
        reading.current++;
        foreground.remove();
        voiceChanges.remove();
        disconnect();
        setCaptured('');
        if (ownsDownload.current) void bridge.cancelRecognitionDownload();
      };
    }, [bridge, preview, refresh]),
  );
  useEffect(() => {
    if (busy !== 'download') return;
    const timer = setInterval(() => void refresh(), 1000);
    return () => clearInterval(timer);
  }, [busy, refresh]);

  const inactive = busy !== null || playback.phase !== 'idle' || dictation.state.phase !== 'idle';
  const previewing = ['starting', 'speaking', 'stopping'].includes(playback.phase);
  const inPractice = practiceIsOpen(getSnapshot());
  async function save(change: Partial<SpeechPreferences>) {
    if (!options || inactive) return;
    if (practiceIsOpen(getSnapshot())) {
      setError('End your current conversation before changing speech settings.');
      return;
    }
    const release = reserveForeground();
    if (!release) {
      setError(foregroundBusyMessage);
      return;
    }
    setBusy('saving');
    setError('');
    const next = { ...options.preferences, ...change };
    try {
      await bridge.setSpeechPreferences(
        next.engine,
        next.recognitionLocale,
        next.voiceLocale,
        next.voiceIdentifier,
        next.rate,
      );
      await refresh();
      await dictation.refresh();
      setCaptured('');
    } catch (failure) {
      if (focused.current)
        setError(
          failure instanceof Error ? failure.message : 'The speech preference could not be saved.',
        );
    } finally {
      release();
      if (focused.current) setBusy(null);
    }
  }
  async function download() {
    if (inactive || practiceIsOpen(getSnapshot())) return;
    const release = reserveForeground(() => void bridge.cancelRecognitionDownload());
    if (!release) {
      setError(foregroundBusyMessage);
      return;
    }
    ownsDownload.current = true;
    setBusy('download');
    setError('');
    try {
      await bridge.installRecognitionModel();
      await refresh();
      await dictation.refresh();
    } catch (failure) {
      if (focused.current)
        setError(failure instanceof Error ? failure.message : 'The model could not be downloaded.');
    } finally {
      ownsDownload.current = false;
      release();
      if (focused.current) {
        setBusy(null);
        void refresh();
      }
    }
  }

  const preferences = options?.preferences;
  const recognition = options?.recognition;
  const voices =
    options && preferences ? voicesForLanguage(options.voices, preferences.voiceLocale) : [];
  const selectedVoice = options?.voices.find(
    (voice) => voice.id === options.selectedVoiceIdentifier,
  );
  const voiceLanguages = [
    ...new Map(
      options?.voices.map((voice) => [
        voice.language,
        { id: voice.language, name: voice.languageName },
      ]),
    ).values(),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const languageChoices =
    picker === 'recognition' ? (options?.recognitionLocales ?? []) : voiceLanguages;
  const visibleLanguages = languageChoices.filter((language) =>
    `${language.name} ${language.id}`.toLowerCase().includes(search.toLowerCase()),
  );
  const issue = recognitionReadiness(dictation.state.capabilities ?? null);
  function openPicker(next: Tab) {
    if (inactive || inPractice) return;
    setSearch('');
    setPicker(next);
  }
  return (
    <SpeechFrame tab={tab}>
      <AppText kind="title">
        {tab === 'recognition' ? 'How you’re heard' : 'How your partner sounds'}
      </AppText>
      {inPractice && (
        <Notice title="A conversation is open">
          End the conversation before changing speech settings or starting a test.
        </Notice>
      )}
      {!options && <AppText muted>Reading installed Apple speech options…</AppText>}
      {options &&
        preferences &&
        recognition &&
        (tab === 'recognition' ? (
          <>
            <AppText muted>
              Choose how your words become text. Recognition runs on this device; microphone audio
              is never sent to a provider.
            </AppText>
            <Group>
              <ListRow
                label="Recognition language"
                value={
                  options.recognitionLocales.find(
                    (language) => language.id === preferences.recognitionLocale,
                  )?.name ?? preferences.recognitionLocale
                }
                onPress={() => openPicker('recognition')}
                last
              />
            </Group>
            <ChoiceGroup
              label="Recognition engine"
              value={preferences.engine}
              disabled={inactive || inPractice}
              onChange={(engine) => void save({ engine })}
              options={[
                {
                  value: 'automatic',
                  label: 'Automatic',
                  description:
                    'Use Advanced when its model is installed; otherwise use on-device Standard.',
                },
                {
                  value: 'advanced',
                  label: 'Apple Advanced',
                  description: recognition.advancedSupported
                    ? 'Newer recognition for conversation. Requires a downloaded model.'
                    : 'Requires a supported device, language, and iOS 26 or later.',
                  disabled: !recognition.advancedSupported,
                },
                {
                  value: 'standard',
                  label: 'Apple Standard',
                  description: 'The existing on-device recognizer. Useful as a fallback.',
                  disabled: !recognition.standardSupported,
                },
              ]}
            />
            <Group>
              <ListRow label="Currently using" value={engineName[recognition.effectiveEngine]} />
              <ListRow
                label="Advanced model"
                value={
                  recognition.advancedInstalled
                    ? 'Installed'
                    : recognition.advancedSupported
                      ? 'Download needed'
                      : 'Not supported'
                }
                last
              />
            </Group>
            {recognition.advancedSupported && !recognition.advancedInstalled && (
              <>
                <AppText kind="caption" muted>
                  The language model downloads from Apple. This does not record or upload audio.
                  Download size and availability are managed by iOS.
                </AppText>
                <Button
                  label={
                    busy === 'download'
                      ? `Downloading model · ${Math.round(options.downloadProgress * 100)}%`
                      : 'Download Apple recognition model'
                  }
                  disabled={inactive || inPractice}
                  busy={busy === 'download'}
                  onPress={() => void download()}
                />
              </>
            )}
            {busy === 'download' && (
              <TextLink
                label="Cancel model download"
                onPress={() => void bridge.cancelRecognitionDownload()}
              />
            )}
            <Stack>
              <AppText kind="heading">Try recognition</AppText>
              <AppText kind="caption" muted>
                A short local test. These words are not saved or sent to the AI provider.
              </AppText>
              {dictation.state.capabilities &&
                (dictation.state.capabilities.microphonePermission !== 'granted' ||
                  dictation.state.capabilities.speechPermission !== 'granted') && (
                  <Button
                    label="Allow microphone & speech"
                    variant="secondary"
                    disabled={inactive || inPractice}
                    onPress={() => void dictation.authorize('goal')}
                  />
                )}
              {dictation.state.phase === 'listening' ? (
                <Button label="Finish recognition test" onPress={() => void dictation.finish()} />
              ) : (
                <Button
                  label={
                    dictation.state.phase === 'idle'
                      ? 'Start recognition test'
                      : 'Finishing recognition…'
                  }
                  disabled={inactive || inPractice || Boolean(issue)}
                  onPress={() => {
                    setCaptured('');
                    void dictation.start('goal', setCaptured);
                  }}
                />
              )}
              {dictation.state.phase !== 'idle' && (
                <TextLink label="Stop recognition test" onPress={() => void dictation.cancel()} />
              )}
              {issue && dictation.state.phase === 'idle' && (
                <AppText kind="caption" muted>
                  {issue}
                </AppText>
              )}
              {Boolean(captured || dictation.state.partial) && (
                <AppText accessibilityLiveRegion="polite">
                  {captured || dictation.state.partial}
                </AppText>
              )}
            </Stack>
          </>
        ) : (
          <>
            <AppText muted>
              Choose an Apple voice for your conversation partner. Playback is generated on this
              device.
            </AppText>
            <Group>
              <ListRow
                label="Voice language & accent"
                value={
                  voiceLanguages.find((language) => language.id === preferences.voiceLocale)
                    ?.name ?? preferences.voiceLocale
                }
                onPress={() => openPicker('voice')}
              />
              <ListRow
                label="Currently using"
                value={
                  selectedVoice ? `${selectedVoice.name} · ${selectedVoice.quality}` : 'Unavailable'
                }
                last
              />
            </Group>
            {preferences.voiceIdentifier &&
              preferences.voiceIdentifier !== options.selectedVoiceIdentifier && (
                <Notice title="Saved voice unavailable">
                  A downloaded voice may have been removed. Repartee is using the best available
                  voice for this language.
                </Notice>
              )}
            <AppText kind="caption" muted>
              All accents of this language are included. Choosing a voice also selects its accent.
            </AppText>
            <Button
              label={refreshing ? 'Checking installed voices…' : 'Refresh installed voices'}
              variant="secondary"
              busy={refreshing}
              disabled={refreshing}
              onPress={() => void refresh(true)}
            />
            {Boolean(refreshSummary) && (
              <AppText kind="caption" accessibilityLiveRegion="polite">
                {refreshSummary}
              </AppText>
            )}
            {voices.length === 0 && (
              <Notice title="No voices available for this language">
                Choose another voice language or download a voice in iPhone Settings, then refresh.
              </Notice>
            )}
            <View accessibilityRole="radiogroup" accessibilityLabel="Playback voice">
              <VoiceRadio
                label="Automatic · best available"
                detail="Prefer Premium, then Enhanced, for the selected language and accent."
                selected={preferences.voiceIdentifier === ''}
                disabled={inactive || inPractice}
                onPress={() => void save({ voiceIdentifier: '' })}
              />
              {voices.map((voice) => (
                <VoiceRadio
                  key={voice.id}
                  label={`${voice.name} · ${voice.quality[0]!.toUpperCase()}${voice.quality.slice(1)}`}
                  detail={voice.languageName}
                  selected={preferences.voiceIdentifier === voice.id}
                  disabled={inactive || inPractice}
                  onPress={() => void save(voicePreference(voice))}
                />
              ))}
            </View>
            <ChoiceGroup
              label="Speaking speed"
              compact
              disabled={inactive || inPractice}
              value={preferences.rate}
              options={[
                { label: 'Slower', value: 0.85 },
                { label: 'Normal', value: 1 },
                { label: 'Faster', value: 1.15 },
              ]}
              onChange={(rate) => void save({ rate })}
            />
            <Button
              label={previewing ? 'Stop voice preview' : 'Preview selected voice'}
              disabled={
                busy !== null || inPractice || dictation.state.phase !== 'idle' || !selectedVoice
              }
              onPress={() => void (previewing ? preview.stop() : preview.playSample())}
            />
            <AppText kind="caption" muted>
              To add Enhanced or Premium voices, open iPhone Settings → Accessibility → Read & Speak
              → Voices. On older iOS versions, look for Spoken Content. Download a voice, then
              return here.
            </AppText>
            <AppText kind="caption" muted>
              Only voices available to apps are listed. Siri’s voice is managed separately by iOS.
            </AppText>
          </>
        ))}
      {Boolean(error || dictation.state.error || playback.error) && (
        <Notice title="Speech settings update">
          {error || dictation.state.error || playback.error}
        </Notice>
      )}
      <TextLink
        label="Open iOS app permissions"
        onPress={() =>
          void Linking.openSettings().catch(() =>
            setError(
              'Open Repartee in iPhone Settings to manage microphone and speech permissions.',
            ),
          )
        }
      />
      {!options && <TextLink label="Refresh speech settings" onPress={() => void refresh()} />}
      <AppText kind="caption" muted>
        Changes save automatically on this device and apply to new speech turns.
      </AppText>
      <BottomSheet
        label="speech language"
        visible={picker !== null}
        onClose={() => setPicker(null)}
      >
        <AppText kind="heading">
          {picker === 'recognition' ? 'Recognition language' : 'Voice language'}
        </AppText>
        <Field
          label="Search languages"
          value={search}
          onChangeText={setSearch}
          autoCorrect={false}
          autoCapitalize="none"
        />
        <Group>
          {visibleLanguages.map((language) => (
            <ListRow
              key={language.id}
              label={language.name}
              value={language.id}
              onPress={() => {
                const next = picker;
                setPicker(null);
                if (next === 'recognition') void save({ recognitionLocale: language.id });
                else void save({ voiceLocale: language.id, voiceIdentifier: '' });
              }}
            />
          ))}
        </Group>
        {!visibleLanguages.length && <AppText muted>No matching languages.</AppText>}
      </BottomSheet>
    </SpeechFrame>
  );
}
