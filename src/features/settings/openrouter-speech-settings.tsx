import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  defaultOpenRouterTTS,
  openRouterModelId,
  openRouterVoiceId,
  type ServicePreferences,
} from '@/services/managed/preferences';
import {
  loadOpenRouterSpeechModels,
  openRouterPlaybackFormat,
  type OpenRouterSpeechModel,
} from '@/services/voice/openrouter-catalog';
import { AppText, Button, Field, Notice } from '@/ui/primitives';
import { Group, ListRow } from '@/ui/repartee';

export function OpenRouterSpeechSettings({
  recognition,
  active,
  preferences,
  disabled,
  save,
}: {
  recognition: boolean;
  active: boolean;
  preferences: ServicePreferences;
  disabled: boolean;
  save: (patch: Partial<ServicePreferences>) => Promise<void>;
}) {
  const initialModel = recognition ? preferences.openRouterSTT : preferences.openRouterTTS;
  const [apiKeyDraft, setApiKeyDraft] = useState<string>();
  const [modelId, setModelId] = useState(initialModel);
  const [voiceId, setVoiceId] = useState(preferences.openRouterVoice);
  const [models, setModels] = useState<OpenRouterSpeechModel[] | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [picker, setPicker] = useState<'model' | 'voice' | null>(null);
  const [query, setQuery] = useState('');

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      setCatalogError(false);
      loadOpenRouterSpeechModels(recognition, controller.signal)
        .then((catalog) => {
          if (!controller.signal.aborted) setModels(catalog);
        })
        .catch(() => {
          if (!controller.signal.aborted) setCatalogError(true);
        });
      return () => controller.abort();
    }, [recognition]),
  );

  const apiKey = apiKeyDraft ?? preferences.openRouterSpeechKey;
  const key = apiKey.trim();
  const model = modelId.trim();
  const voice = voiceId.trim();
  const selected = models?.find(({ id }) => id === model);
  const voices = selected?.voices ?? [];
  const format =
    selected?.format ??
    (model === initialModel ? preferences.openRouterFormat : openRouterPlaybackFormat(model)) ??
    'mp3';
  const valid =
    /^[!-~]{1,512}$/.test(key) &&
    openRouterModelId.safeParse(model).success &&
    (recognition || openRouterVoiceId.safeParse(voice).success);
  const result = query.trim().toLowerCase();
  const matchingModels = models?.filter(({ id, name }) =>
    `${id} ${name}`.toLowerCase().includes(result),
  );
  const matchingVoices = voices.filter((id) => id.toLowerCase().includes(result));

  function toggle(next: 'model' | 'voice') {
    setPicker(picker === next ? null : next);
    setQuery('');
  }

  return (
    <>
      <AppText muted>
        {recognition
          ? 'OpenRouter receives the audio from your speaking turns.'
          : 'OpenRouter receives your partner’s reply text to generate audio.'}{' '}
        Recognition and voice share this key. Usage is billed to your OpenRouter account.
      </AppText>
      <Field
        label="OpenRouter API key"
        value={apiKey}
        onChangeText={setApiKeyDraft}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={512}
      />
      <Field
        label={recognition ? 'Recognition model ID' : 'Voice model ID'}
        value={modelId}
        onChangeText={(value) => {
          if (!recognition && value.trim() !== modelId.trim()) setVoiceId('');
          setModelId(value);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={200}
      />
      {catalogError && (
        <Notice title="OpenRouter catalog unavailable">You can still enter a model ID.</Notice>
      )}
      {!models && !catalogError && <AppText muted>Loading OpenRouter models…</AppText>}
      {!!models?.length && (
        <Button
          label={picker === 'model' ? 'Close models' : 'Browse models'}
          variant="secondary"
          onPress={() => toggle('model')}
        />
      )}
      {picker === 'model' && (
        <>
          <Field label="Search models" value={query} onChangeText={setQuery} />
          {matchingModels?.length ? (
            <Group>
              {matchingModels.map((entry, index) => (
                <ListRow
                  key={entry.id}
                  label={entry.name}
                  {...(entry.id === model ? { value: 'Selected' } : {})}
                  last={index === matchingModels.length - 1}
                  onPress={() => {
                    if (!recognition && entry.id !== model) {
                      setVoiceId(
                        entry.id === defaultOpenRouterTTS ? 'af_alloy' : (entry.voices[0] ?? ''),
                      );
                    }
                    setModelId(entry.id);
                    setPicker(null);
                  }}
                />
              ))}
            </Group>
          ) : (
            <AppText muted>No matching models.</AppText>
          )}
        </>
      )}
      {!recognition && (
        <>
          <Field
            label="Voice ID"
            value={voiceId}
            onChangeText={setVoiceId}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={200}
          />
          {!!voices.length && (
            <Button
              label={picker === 'voice' ? 'Close voices' : 'Browse voices'}
              variant="secondary"
              onPress={() => toggle('voice')}
            />
          )}
          {picker === 'voice' && (
            <>
              <Field label="Search voices" value={query} onChangeText={setQuery} />
              {matchingVoices.length ? (
                <Group>
                  {matchingVoices.map((id, index) => (
                    <ListRow
                      key={id}
                      label={id}
                      {...(id === voice ? { value: 'Selected' } : {})}
                      last={index === matchingVoices.length - 1}
                      onPress={() => {
                        setVoiceId(id);
                        setPicker(null);
                      }}
                    />
                  ))}
                </Group>
              ) : (
                <AppText muted>No matching voices.</AppText>
              )}
            </>
          )}
        </>
      )}
      <Button
        label={active ? 'Save OpenRouter settings' : 'Save and use OpenRouter'}
        disabled={disabled || !valid}
        onPress={() =>
          void save({
            openRouterSpeechKey: key,
            ...(recognition
              ? { recognition: 'openrouter', openRouterSTT: model }
              : {
                  synthesis: 'openrouter',
                  openRouterTTS: model,
                  openRouterVoice: voice,
                  openRouterFormat: format,
                }),
          })
        }
      />
    </>
  );
}
