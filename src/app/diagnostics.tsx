import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import type { ModelPurpose } from '@/domain/contracts';
import { usePreview } from '@/preview/store';
import { inferenceActivityLimit, type InferenceActivity } from '@/services/inference/activity';
import { modelErrorMessage } from '@/services/inference/openai-compatible';
import { AppText, Button, Notice, Screen, Stack } from '@/ui/primitives';
import { TextLink } from '@/ui/repartee';
import { fonts, useTheme } from '@/ui/theme';
const labels: Record<ModelPurpose, string> = {
  connection_test: 'Connection test',
  draft: 'Draft update',
  conversation: 'Conversation reply',
  recap: 'Recap',
  memory: 'Memory',
};
function total(records: readonly InferenceActivity[], field: 'input_tokens' | 'output_tokens') {
  const known = records.filter((item) => item[field] !== undefined);
  return known.length ? known.reduce((sum, item) => sum + item[field]!, 0).toLocaleString() : '—';
}
export default function DiagnosticsScreen() {
  const { inferenceActivity: records, clearInferenceActivity } = usePreview();
  const { colors } = useTheme();
  const [visible, setVisible] = useState(10);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [error, setError] = useState('');
  const missing = records.filter(
    (item) => item.input_tokens === undefined || item.output_tokens === undefined,
  ).length;
  const clear = () =>
    Alert.alert(
      'Clear request history?',
      'This clears the local usage records shown here. Conversations and your connection stay.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear history',
          style: 'destructive',
          onPress: () => {
            const result = clearInferenceActivity();
            setError(result.ok ? '' : result.error.message);
            if (result.ok) {
              setVisible(10);
              setExpanded(null);
            }
          },
        },
      ],
    );
  return (
    <Screen>
      <AppText kind="title">Usage</AppText>
      {records.length ? (
        <>
          <AppText muted>
            Last {inferenceActivityLimit} requests, as reported by your endpoint.
          </AppText>
          <View
            style={{
              flexDirection: 'row',
              gap: 12,
              justifyContent: 'space-between',
              paddingVertical: 10,
            }}
          >
            {[
              [records.length.toLocaleString(), 'requests'],
              [total(records, 'input_tokens'), 'tokens in'],
              [total(records, 'output_tokens'), 'tokens out'],
            ].map(([value, label]) => (
              <View key={label} style={{ flex: 1, gap: 6 }}>
                <AppText style={{ fontFamily: fonts.serifRegular, fontSize: 32, lineHeight: 40 }}>
                  {value}
                </AppText>
                <AppText kind="caption" muted>
                  {label}
                </AppText>
              </View>
            ))}
          </View>
          <AppText kind="caption" muted>
            {missing
              ? `${missing} ${missing === 1 ? 'request didn’t' : 'requests didn’t'} report counts. `
              : ''}
            Check your provider for cost.
          </AppText>
          <View>
            <AppText kind="caption" muted style={{ marginBottom: 12 }}>
              Recent
            </AppText>
            {records.slice(0, visible).map((record, index) => (
              <Pressable
                key={`${record.started_at}-${index}`}
                accessibilityRole="button"
                accessibilityLabel={`${labels[record.purpose]} request details`}
                accessibilityState={{ expanded: expanded === index }}
                onPress={() => setExpanded((value) => (value === index ? null : index))}
                style={{
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.border,
                  paddingVertical: 16,
                  gap: 6,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <AppText style={{ flex: 1 }}>{labels[record.purpose]}</AppText>
                  <AppText kind="caption" muted>
                    {record.outcome === 'completed'
                      ? 'OK'
                      : record.outcome === 'cancelled'
                        ? 'Cancelled'
                        : 'Failed'}{' '}
                    ·{' '}
                    {record.elapsed_ms < 1000
                      ? `${record.elapsed_ms} ms`
                      : `${(record.elapsed_ms / 1000).toFixed(1)} s`}
                  </AppText>
                </View>
                <AppText kind="caption" muted>
                  {new Date(record.started_at).toLocaleTimeString(undefined, {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}{' '}
                  ·{' '}
                  {record.input_tokens === undefined && record.output_tokens === undefined
                    ? 'counts not reported'
                    : `${record.input_tokens?.toLocaleString() ?? '—'} in · ${record.output_tokens?.toLocaleString() ?? '—'} out`}
                </AppText>
                {expanded === index && (
                  <Stack>
                    <AppText kind="caption" muted>
                      {new Date(record.started_at).toLocaleString()} ·{' '}
                      {record.transport ?? 'transport unavailable'}
                      {record.http_status ? ` · HTTP ${record.http_status}` : ''}
                    </AppText>
                    <AppText kind="caption" muted>
                      Requested output limit · {record.output_limit} tokens
                    </AppText>
                    {record.code && <AppText>{modelErrorMessage(record.code)}</AppText>}
                  </Stack>
                )}
              </Pressable>
            ))}
          </View>
          {visible < records.length && (
            <Button
              label="Show more requests"
              variant="secondary"
              onPress={() => setVisible((value) => value + 10)}
            />
          )}
          <TextLink label="Clear request history" danger onPress={clear} />
        </>
      ) : (
        <View style={{ paddingVertical: 100, gap: 16 }}>
          <AppText kind="heading">No requests yet.</AppText>
          <AppText muted>
            Token counts from your endpoint will appear here once you talk to an agent. Message
            content is never logged.
          </AppText>
        </View>
      )}
      {Boolean(error) && <Notice title="Could not clear usage">{error}</Notice>}
    </Screen>
  );
}
