import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { cancelForeground, foregroundBusyMessage, reserveForeground } from '@/services/foreground';
import { savedFirecrawl } from '@/services/search/firecrawl-keychain';
import { AppText, Button, Card, Field } from '@/ui/primitives';

export function FirecrawlPanel() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [key, setKey] = useState('');
  const [activity, setActivity] = useState<'loading' | 'saving' | 'clearing' | 'idle'>('loading');
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let focused = true;
      setActivity('loading');
      setError('');
      void savedFirecrawl.load().then((result) => {
        if (!focused) return;
        setEnabled(result.ok ? Boolean(result.value) : null);
        setError(result.ok ? '' : result.error.message);
        setActivity('idle');
      });
      return () => {
        focused = false;
        setKey('');
      };
    }, []),
  );

  async function update(next: 'saving' | 'clearing') {
    if (activity !== 'idle') return;
    setActivity(next);
    setError('');
    let release: (() => void) | null = null;
    try {
      if (next === 'clearing') await cancelForeground();
      release = reserveForeground();
      if (!release) {
        setError(foregroundBusyMessage);
        return;
      }
      const result =
        next === 'saving' ? await savedFirecrawl.save(key) : await savedFirecrawl.clear();
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setKey('');
      setEnabled(next === 'saving');
    } finally {
      release?.();
      setActivity('idle');
    }
  }

  return (
    <Card>
      <AppText kind="heading">Firecrawl web search</AppText>
      <AppText muted>
        During practice, your agent can send a search query based on the conversation to Firecrawl.
        Search results go to your AI endpoint. Firecrawl may charge for searches.
      </AppText>
      <AppText muted>
        Requires a model with Chat Completions function calling. Repartee saves the Firecrawl API
        key in this iPhone’s Keychain.
      </AppText>
      <AppText accessibilityLiveRegion="polite">
        {activity === 'loading'
          ? 'Checking Firecrawl settings…'
          : enabled === null
            ? 'Could not check whether web search is on.'
            : enabled
              ? 'Firecrawl web search is on.'
              : 'Firecrawl web search is off.'}
      </AppText>
      <Field
        label="Firecrawl API key"
        value={key}
        onChangeText={setKey}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        editable={activity === 'idle'}
        maxLength={2048}
      />
      <Button
        label={enabled ? 'Replace Firecrawl key' : 'Enable Firecrawl'}
        variant="secondary"
        disabled={activity !== 'idle' || !key.trim()}
        busy={activity === 'saving'}
        onPress={() => void update('saving')}
      />
      {enabled !== false && activity !== 'loading' && (
        <Button
          label="Turn off web search and remove key"
          variant="secondary"
          disabled={activity !== 'idle'}
          busy={activity === 'clearing'}
          onPress={() => void update('clearing')}
        />
      )}
      {Boolean(error) && <AppText accessibilityRole="alert">{error}</AppText>}
    </Card>
  );
}
