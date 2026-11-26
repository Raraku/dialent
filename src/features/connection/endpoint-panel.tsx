import { nativeFetch } from '@/services/inference/native-fetch';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, View } from 'react-native';
import { testConnection } from '@/services/inference/connection-test';
import { cancelForeground, foregroundBusyMessage, reserveForeground } from '@/services/foreground';
import { releasePracticeRuntime } from '@/features/conversations/practice-runtime';
import { usePreview } from '@/preview/store';
import { savedConnection } from '@/services/inference/connection-keychain';
import type { EndpointIdentity } from '@/services/inference/configured-provider';
import { openRouterBaseUrl } from '@/services/inference/openrouter-web';
import {
  createOpenAICompatibleProvider,
  defaultBaseUrl,
  testTokenLimit,
  validateConnection,
} from '@/services/inference/openai-compatible';
import { Disclosure, ToggleRow } from '@/ui/controls';
import { Action, Paper, Pill, editorialStyles as layout } from '@/ui/editorial';
import { AppText, Button, Field, Stack } from '@/ui/primitives';
const ignore = () => {};

function sharingStatus(allowed: boolean) {
  return allowed ? 'Text sharing is on.' : 'Text sharing is off.';
}

const initialDraft = {
  baseUrl: defaultBaseUrl,
  modelId: '',
  apiKey: '',
  streaming: true,
  legacyTokenLimit: false,
};

export function EndpointPanel({
  ready = true,
  showOpenRouterWebTools = false,
  onConnection = ignore,
  onTesting = ignore,
}: {
  ready?: boolean;
  showOpenRouterWebTools?: boolean;
  onConnection?: (connection: EndpointIdentity | null) => void;
  onTesting?: (testing: boolean) => void;
}) {
  const { getSnapshot, interruptPractice } = usePreview();
  const [draft, setDraft] = useState(initialDraft);
  const [saved, setSaved] = useState(false);
  const [verified, setVerified] = useState(false);
  const [textSharingAllowed, setTextSharingAllowed] = useState(false);
  const [openRouterWebToolsAllowed, setOpenRouterWebToolsAllowed] = useState(false);
  const [activity, setActivity] = useState<
    'idle' | 'loading' | 'saving' | 'testing' | 'clearing' | 'sharing' | 'web_tools'
  >('idle');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [needsReplacementKey, setNeedsReplacementKey] = useState(false);
  const active = useRef<AbortController | null>(null);
  const probe = useRef<AbortController | null>(null);
  const preview = validateConnection(draft);
  const canEdit = ready && activity === 'idle';
  const canSubmit = canEdit && preview.ok && (!needsReplacementKey || Boolean(draft.apiKey.trim()));
  const canChangeSharing = canEdit && preview.ok && (textSharingAllowed || (canSubmit && saved));
  const hasSavedOpenRouter =
    showOpenRouterWebTools && saved && draft.baseUrl === openRouterBaseUrl && Boolean(draft.apiKey);

  const start = useCallback(
    (kind: Exclude<typeof activity, 'idle'>) => {
      if (active.current) return null;
      const controller = new AbortController();
      active.current = controller;
      setActivity(kind);
      onTesting(true);
      return controller;
    },
    [onTesting],
  );

  const finish = useCallback(
    (controller: AbortController) => {
      if (active.current !== controller) return;
      active.current = null;
      if (probe.current === controller) probe.current = null;
      setActivity('idle');
      onTesting(false);
    },
    [onTesting],
  );

  const cancelActive = useCallback(() => {
    const controller = active.current;
    if (!controller) return;
    controller.abort();
    finish(controller);
  }, [finish]);

  const restore = useCallback(async () => {
    const controller = start('loading');
    if (!controller) return;
    setError('');
    setLoadFailed(false);
    setNeedsReplacementKey(false);
    const result = await savedConnection.load();
    if (active.current !== controller) return;
    if (!result.ok) {
      const recovery = await savedConnection.readSettingsForRecovery();
      if (active.current !== controller) return;
      onConnection(null);
      setVerified(false);
      setSaved(false);
      setTextSharingAllowed(recovery?.textSharingAllowed === true);
      setOpenRouterWebToolsAllowed(false);
      setNotice('');
      setDraft(recovery ? { ...recovery.settings, apiKey: '' } : initialDraft);
      setNeedsReplacementKey(recovery?.needsKey === true);
      setLoadFailed(true);
      setError(result.error.message);
    } else if (result.value) {
      const { settings, tested, textSharingAllowed, openRouterWebToolsAllowed } = result.value;
      setDraft(settings);
      setSaved(true);
      setVerified(tested);
      setTextSharingAllowed(textSharingAllowed);
      setOpenRouterWebToolsAllowed(openRouterWebToolsAllowed);
      setNotice(
        tested
          ? 'Saved connection restored.'
          : 'Saved details restored. Test the connection when ready.',
      );
      const connection = validateConnection(settings);
      if (tested && textSharingAllowed && connection.ok)
        onConnection({ destination: connection.value.url, modelId: connection.value.modelId });
    }
    finish(controller);
  }, [finish, onConnection, start]);

  useFocusEffect(
    useCallback(() => {
      void restore();
      const subscription = AppState.addEventListener('change', (state) => {
        // Cancel a probe before leaving the foreground. Pending Keychain
        // writes can finish; the next restore is serialized behind them.
        if (state === 'background' && probe.current) cancelActive();
      });
      return () => {
        subscription.remove();
        cancelActive();
        onConnection(null);
        setDraft(initialDraft);
        setSaved(false);
        setVerified(false);
        setTextSharingAllowed(false);
        setOpenRouterWebToolsAllowed(false);
        setLoadFailed(false);
        setNeedsReplacementKey(false);
        setNotice('');
        setError('');
      };
    }, [cancelActive, onConnection, restore]),
  );

  function edit<K extends keyof typeof draft>(field: K, value: (typeof draft)[K]) {
    if (!canEdit || active.current) return;
    onConnection(null);
    setSaved(false);
    setVerified(false);
    setTextSharingAllowed(false);
    setNotice('');
    setError('');
    setDraft((current) => ({
      ...current,
      [field]: value,
      ...(field === 'baseUrl' ? { apiKey: '' } : {}),
    }));
  }

  async function persistDraft(controller: AbortController) {
    const session = getSnapshot().activeSession;
    if (session?.status === 'created' || session?.status === 'active') {
      setError('Pause the current conversation before changing the AI connection.');
      return null;
    }
    const result = await savedConnection.save(draft, false);
    if (active.current !== controller) return null;
    if (!result.ok) {
      setError(result.error.message);
      return null;
    }
    onConnection(null);
    setVerified(false);
    setSaved(true);
    setTextSharingAllowed(result.value.textSharingAllowed);
    setOpenRouterWebToolsAllowed(result.value.openRouterWebToolsAllowed);
    setLoadFailed(false);
    setNeedsReplacementKey(false);
    setDraft(result.value.settings);
    return result.value.settings;
  }

  async function save() {
    if (!canSubmit || saved) return;
    const controller = start('saving');
    if (!controller) return;
    const release = reserveForeground();
    if (!release) {
      finish(controller);
      setError(foregroundBusyMessage);
      return;
    }
    setError('');
    setNotice('');
    try {
      if (await persistDraft(controller)) setNotice('Saved on this iPhone. No request was sent.');
    } finally {
      release();
      finish(controller);
    }
  }

  async function runTest() {
    if (!canSubmit) return;
    const controller = start('saving');
    if (!controller) return;
    const release = reserveForeground(cancelActive);
    if (!release) {
      finish(controller);
      setError(foregroundBusyMessage);
      return;
    }
    setNotice('');
    setError('');
    try {
      const settings = await persistDraft(controller);
      if (!settings || active.current !== controller) return;
      const test = createOpenAICompatibleProvider(settings, nativeFetch, {
        maxTokens: testTokenLimit,
      });
      if (!test.ok) {
        setError(test.error.message);
        return;
      }
      if (AppState.currentState !== 'active') {
        setNotice('Details saved. Run the connection test while Repartee is open.');
        return;
      }
      probe.current = controller;
      setActivity('testing');
      const result = await testConnection(test.value.provider, controller.signal);
      if (active.current !== controller) return;
      probe.current = null;
      if (!result.ok) {
        if (result.error.code === 'invalid_response' || result.error.code === 'reply_token_limit')
          setNotice(`${result.error.message} Your connection details are saved.`);
        else setError(result.error.message);
        return;
      }
      setActivity('saving');
      const stored = await savedConnection.save(settings, true);
      if (active.current !== controller) return;
      if (!stored.ok) {
        setError(
          'The test worked, but its result could not be saved. Your connection details are still saved.',
        );
        return;
      }
      const { input_tokens, output_tokens, transport, reachedOutputLimit } = result.value;
      const mode =
        transport === 'streaming'
          ? ' in a streaming reply'
          : transport === 'json'
            ? ' in a JSON reply'
            : '';
      const counts = [
        ...(input_tokens === undefined ? [] : [`${input_tokens} input`]),
        ...(output_tokens === undefined ? [] : [`${output_tokens} output`]),
      ];
      setNotice(
        `Connected and saved. Received assistant text${mode}.` +
          (reachedOutputLimit ? ' The model reached the test’s output limit.' : '') +
          (counts.length ? ` The endpoint reported ${counts.join(' and ')} tokens.` : ''),
      );
      setVerified(true);
      if (stored.value.textSharingAllowed)
        onConnection({ destination: test.value.destination, modelId: test.value.modelId });
    } catch {
      if (active.current === controller) setError('Could not complete the connection test.');
    } finally {
      release();
      finish(controller);
    }
  }

  async function changePermission(kind: 'sharing' | 'web_tools', allowed: boolean) {
    const isWebTools = kind === 'web_tools';
    if (isWebTools ? !canEdit || !hasSavedOpenRouter : !canChangeSharing) return;
    const controller = start(kind);
    if (!controller) return;
    setError('');
    setNotice('');
    let release: (() => void) | null = null;
    try {
      if (!allowed) await cancelForeground();
      release = reserveForeground();
      if (!release) {
        if (active.current === controller) setError(foregroundBusyMessage);
        return;
      }
      const result = isWebTools
        ? await savedConnection.setOpenRouterWebTools(allowed)
        : await savedConnection.setTextSharing(draft.baseUrl, allowed);
      if (active.current !== controller) return;
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      if (isWebTools) {
        setOpenRouterWebToolsAllowed(allowed);
        return;
      }
      setTextSharingAllowed(allowed);
      onConnection(
        allowed && verified && preview.ok
          ? { destination: preview.value.url, modelId: preview.value.modelId }
          : null,
      );
      const status = sharingStatus(allowed);
      if (!saved) setNotice(status);
      if (Platform.OS === 'ios')
        AccessibilityInfo.announceForAccessibilityWithOptions(status, { queue: true });
    } finally {
      release?.();
      finish(controller);
    }
  }

  async function clear() {
    if (!canEdit) return;
    const controller = start('clearing');
    if (!controller) return;
    setError('');
    setNotice('');
    const interrupted = interruptPractice();
    if (!interrupted.ok) {
      setError(interrupted.error.message);
      finish(controller);
      return;
    }
    onConnection(null);
    setVerified(false);
    const stopped = interrupted.value ? releasePracticeRuntime(interrupted.value) : undefined;
    let release: (() => void) | null = null;
    try {
      await Promise.all([stopped, cancelForeground()]);
      release = reserveForeground();
      if (!release) {
        if (active.current === controller) setError(foregroundBusyMessage);
        return;
      }
      const result = await savedConnection.clear();
      if (active.current !== controller) return;
      if (!result.ok) {
        setLoadFailed(true);
        setError(result.error.message);
        return;
      }
      setDraft(initialDraft);
      setSaved(false);
      setTextSharingAllowed(false);
      setOpenRouterWebToolsAllowed(false);
      setLoadFailed(false);
      setNeedsReplacementKey(false);
      setNotice(
        'Connection and key removed from this iPhone. Your saved agents and history are still here.',
      );
    } finally {
      release?.();
      finish(controller);
    }
  }

  return (
    <Paper>
      <View style={layout.spread}>
        <AppText kind="subheading">Test an AI endpoint</AppText>
        {verified ? <Pill label="Tested" tone="mint" /> : saved ? <Pill label="Saved" /> : null}
      </View>
      <Disclosure title="Connection details">
        <Stack>
          <Field
            label="Model ID"
            value={draft.modelId}
            onChangeText={(value) => edit('modelId', value)}
            placeholder="Enter your endpoint’s model ID"
            autoCapitalize="none"
            autoCorrect={false}
            editable={canEdit}
            maxLength={200}
          />
          <Field
            label="API key (optional)"
            value={draft.apiKey}
            onChangeText={(value) => edit('apiKey', value)}
            hint={
              needsReplacementKey
                ? 'Enter a replacement for the saved key.'
                : 'Repartee saves this key in your iPhone’s Keychain.'
            }
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            editable={canEdit}
            maxLength={2048}
          />
          <Disclosure title="Advanced endpoint settings">
            <Field
              label="HTTPS base URL"
              value={draft.baseUrl}
              onChangeText={(value) => edit('baseUrl', value)}
              hint="Changing this URL clears the key from the form. Enter a key for the new destination."
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              editable={canEdit}
              maxLength={2048}
            />
            <ToggleRow
              label="Stream replies"
              value={draft.streaming}
              onChange={(value) => edit('streaming', value)}
              disabled={!canEdit}
              detail="Turn off if your endpoint only returns a complete JSON reply."
            />
            <ToggleRow
              label="Use legacy token limit"
              value={draft.legacyTokenLimit}
              onChange={(value) => edit('legacyTokenLimit', value)}
              disabled={!canEdit}
              detail="Use max_tokens if your endpoint rejects max_completion_tokens."
            />
          </Disclosure>
          <AppText kind="caption" muted>
            {preview.ok
              ? `Destination: ${preview.value.url}\nModel: ${preview.value.modelId}`
              : 'Enter the endpoint and model before testing.'}
          </AppText>
          <AppText kind="caption" muted>
            You can save without sending a request. The connection test sends one sample prompt to
            check whether your endpoint responds and returns readable assistant text. It requests up
            to {testTokenLimit} output tokens. Your provider may charge for the test.
          </AppText>
          {activity === 'loading' && (
            <AppText kind="caption" muted>
              Loading saved connection…
            </AppText>
          )}
          {loadFailed && (
            <Action
              label="Retry loading saved connection"
              variant="soft"
              disabled={!canEdit}
              onPress={() => void restore()}
            />
          )}
          <Button
            label="Save connection"
            variant="secondary"
            disabled={!canSubmit || saved}
            busy={activity === 'saving'}
            onPress={() => void save()}
          />
          <Button
            label="Run connection test"
            busy={activity === 'testing'}
            disabled={!canSubmit}
            onPress={() => void runTest()}
          />
          {activity === 'testing' ? (
            <Action
              label="Cancel connection test"
              variant="soft"
              onPress={() => {
                cancelActive();
                setNotice('Connection test cancelled. Your details are saved.');
              }}
            />
          ) : (
            <Action
              label="Disconnect AI endpoint"
              variant="soft"
              disabled={!canEdit}
              onPress={() => void clear()}
            />
          )}
        </Stack>
      </Disclosure>
      {(saved || textSharingAllowed) && preview.ok && (
        <Stack>
          <AppText kind="subheading">Share text with your AI provider</AppText>
          <AppText accessibilityLiveRegion="polite">{sharingStatus(textSharingAllowed)}</AppText>
          <AppText kind="caption" muted selectable>
            {preview.value.url}
          </AppText>
          <AppText muted>
            Draft help, practice replies, and recaps send relevant text directly to this endpoint.
            This can include goals, briefs, selected notes, finalized speech, and conversation
            memory. Your provider controls how it uses and retains the text.
          </AppText>
          <Button
            label={textSharingAllowed ? 'Stop sharing text' : 'Allow sending my text'}
            variant="secondary"
            disabled={!canChangeSharing}
            busy={activity === 'sharing'}
            onPress={() => void changePermission('sharing', !textSharingAllowed)}
          />
        </Stack>
      )}
      {hasSavedOpenRouter && (
        <ToggleRow
          label="OpenRouter web search and fetch"
          value={openRouterWebToolsAllowed}
          disabled={!canEdit}
          onChange={(allowed) => void changePermission('web_tools', allowed)}
          detail="Lets a tool-capable model search and read public pages during practice using your saved OpenRouter key. This takes priority over Firecrawl while enabled. OpenRouter may charge for tool use."
        />
      )}
      {Boolean(notice) && <AppText accessibilityLiveRegion="polite">{notice}</AppText>}
      {Boolean(error) && <AppText accessibilityRole="alert">{error}</AppText>}
    </Paper>
  );
}
