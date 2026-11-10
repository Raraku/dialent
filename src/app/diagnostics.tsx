import { useState } from 'react';
import { Alert } from 'react-native';
import type { ModelPurpose } from '@/domain/contracts';
import { usePreview } from '@/preview/store';
import { inferenceActivityLimit, type InferenceActivity } from '@/services/inference/activity';
import { modelErrorMessage } from '@/services/inference/openai-compatible';
import { AppText, Button, Card, Notice, Screen, Stack } from '@/ui/primitives';

const labels: Record<ModelPurpose, string> = {
  connection_test: 'Connection test',
  draft: 'Draft or edit',
  conversation: 'Practice reply',
  recap: 'Recap',
  memory: 'Memory',
};
const outcomes: Record<InferenceActivity['outcome'], string> = {
  completed: 'Reply received',
  cancelled: 'Cancelled',
  failed: 'Request failed',
};
const requestCount = (count: number) =>
  `${count.toLocaleString()} ${count === 1 ? 'request' : 'requests'}`;

function totalReported(
  records: readonly InferenceActivity[],
  field: 'input_tokens' | 'output_tokens',
) {
  let total = 0;
  let known = 0;
  for (const record of records) {
    const count = record[field];
    if (count === undefined) continue;
    total += count;
    known++;
  }
  return {
    total: known ? total.toLocaleString() : 'Unavailable',
    missing: records.length - known,
  };
}

export default function DiagnosticsScreen() {
  const { inferenceActivity, clearInferenceActivity, localStorage } = usePreview();
  const [visible, setVisible] = useState(10);
  const [error, setError] = useState('');
  const input = totalReported(inferenceActivity, 'input_tokens');
  const output = totalReported(inferenceActivity, 'output_tokens');
  function clear() {
    Alert.alert(
      'Clear AI request history?',
      'This clears the local usage and diagnostics shown here.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear history',
          style: 'destructive',
          onPress: () => {
            const result = clearInferenceActivity();
            setError(result.ok ? '' : result.error.message);
            if (result.ok) setVisible(10);
          },
        },
      ],
    );
  }
  return (
    <Screen>
      <Stack>
        <AppText kind="title">AI usage and diagnostics</AppText>
        <AppText muted>
          Repartee keeps metadata for the latest {inferenceActivityLimit} AI requests on this
          device. The counts below come from the endpoint’s replies.
        </AppText>
      </Stack>
      {localStorage && inferenceActivity.length > 0 ? (
        <>
          <Card>
            <AppText kind="heading">Reported usage</AppText>
            <AppText>{requestCount(inferenceActivity.length)} recorded</AppText>
            <AppText>Input tokens · {input.total}</AppText>
            {input.missing > 0 && (
              <AppText kind="caption" muted>
                Input count missing for {requestCount(input.missing)}
              </AppText>
            )}
            <AppText>Output tokens · {output.total}</AppText>
            {output.missing > 0 && (
              <AppText kind="caption" muted>
                Output count missing for {requestCount(output.missing)}
              </AppText>
            )}
            <AppText muted>
              Cost is unknown here. Check your provider’s usage page for billed charges.
            </AppText>
            <Button label="Clear request history" variant="secondary" onPress={clear} />
            {Boolean(error) && <AppText accessibilityRole="alert">{error}</AppText>}
          </Card>
          <Stack>
            <AppText kind="heading">Recent requests</AppText>
            {inferenceActivity.slice(0, visible).map((record, index) => (
              <Card key={`${record.started_at}:${index}`}>
                <AppText kind="subheading">{labels[record.purpose]}</AppText>
                <AppText>
                  {record.code === 'reply_token_limit'
                    ? 'Output limit reached'
                    : outcomes[record.outcome]}
                  {record.http_status ? ` · HTTP ${record.http_status}` : ''}
                </AppText>
                {record.code && <AppText muted>{modelErrorMessage(record.code)}</AppText>}
                <AppText kind="caption" muted>
                  {new Date(record.started_at).toLocaleString()} ·{' '}
                  {record.elapsed_ms.toLocaleString()} ms
                </AppText>
                <AppText kind="caption" muted>
                  Requested output limit · {record.output_limit.toLocaleString()} tokens
                </AppText>
                <AppText kind="caption" muted>
                  {record.input_tokens?.toLocaleString() ?? 'Unknown'} input ·{' '}
                  {record.output_tokens?.toLocaleString() ?? 'Unknown'} output
                  {record.transport
                    ? ` · ${record.transport === 'json' ? 'JSON' : 'Streaming'}`
                    : ''}
                </AppText>
              </Card>
            ))}
            {visible < inferenceActivity.length && (
              <Button
                label="Show more requests"
                variant="secondary"
                onPress={() => setVisible(visible + 10)}
              />
            )}
          </Stack>
        </>
      ) : (
        <Notice title="No requests recorded">
          AI requests made in the iPhone app will appear here.
        </Notice>
      )}
    </Screen>
  );
}
