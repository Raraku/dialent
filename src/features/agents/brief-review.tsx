import { useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { AgentBrief } from '@/domain/contracts';
import { fieldOrigin, type DraftDetails } from '@/domain/draft-guidance';
import {
  Action,
  CaptionRow,
  Icon,
  Paper,
  Pill,
  Rule,
  TextAction,
  editorialStyles as layout,
} from '@/ui/editorial';
import { AppText, Notice, Stack } from '@/ui/primitives';
import { fonts, largeTextScale, useTheme } from '@/ui/theme';

export function BriefReview({
  brief,
  draftDetails,
  notes,
  error,
  saved,
  localStorage,
  onRefine,
  onSave,
  onCreate,
}: {
  brief: AgentBrief;
  draftDetails: DraftDetails | undefined;
  notes: string;
  error: string;
  saved: boolean;
  localStorage: boolean;
  onRefine: () => void;
  onSave: () => void;
  onCreate: () => void;
}) {
  const { colors } = useTheme();
  const largeText = useWindowDimensions().fontScale > largeTextScale;
  const [showScope, setShowScope] = useState(true);
  const suggestedLabel = (path: string, value: string) =>
    fieldOrigin(draftDetails, path, '') === 'Suggested' ? `${value} · Suggested` : value;
  const actions = () => (
    <Stack style={{ gap: 8 }}>
      <Action label="Create agent" icon="robot-outline" onPress={onCreate} />
      <Action
        label="Refine by typing"
        icon="text-box-edit-outline"
        variant="soft"
        onPress={onRefine}
      />
    </Stack>
  );
  return (
    <>
      <View style={[layout.spread, styles.reviewBar]}>
        <TextAction label="Refine" icon="chevron-left" onPress={onRefine} />
        {!largeText && (
          <AppText kind="subheading" numberOfLines={1} style={styles.reviewTitle}>
            {brief.name}
          </AppText>
        )}
        <TextAction label="Save draft" muted onPress={onSave} />
      </View>
      {saved && (
        <Notice title="Draft saved">
          {localStorage
            ? 'You can resume it from Agents on this device.'
            : 'You can resume it from Agents in this preview.'}
        </Notice>
      )}
      {Boolean(error) && <Notice title="Could not create this agent">{error}</Notice>}
      {actions()}
      <Paper tone="inset" style={largeText ? undefined : layout.spread}>
        <View style={largeText ? undefined : styles.grow}>
          <AppText kind="eyebrow" muted>
            {localStorage ? 'Agent brief' : 'Preview brief'}
          </AppText>
          <AppText kind="subheading">{brief.name}</AppText>
        </View>
        <Pill label="Draft ready to create" tone="mint" center />
      </Paper>
      <Paper style={styles.brief}>
        <View style={styles.section}>
          <CaptionRow
            title="Your purpose"
            detail={fieldOrigin(draftDetails, 'primary_objective', 'From your input')}
          />
          <AppText
            kind="heading"
            style={{ fontFamily: fonts.serifRegular, fontSize: 25, lineHeight: 32 }}
          >
            “{brief.primary_objective}”
          </AppText>
        </View>
        <Rule />
        <View style={styles.section}>
          <CaptionRow
            title="How we’ll talk"
            detail={fieldOrigin(draftDetails, 'approach', 'Conversation approach')}
          />
          <AppText>{brief.approach.preferences.join(' ')}</AppText>
          <View style={styles.tags}>
            <Pill label="Conversational" icon="message-text-outline" />
            <Pill label="Ungraded" icon="timer-off-outline" />
            <Pill label="Real examples" icon="console" />
          </View>
        </View>
        {brief.scenario && (
          <>
            <Rule />
            <View style={styles.section}>
              <CaptionRow
                title="Preparation scenario"
                detail={brief.scenario.event_date ?? undefined}
              />
              <AppText>{brief.scenario.situation}</AppText>
              {brief.scenario.audience && (
                <AppText muted>Audience · {brief.scenario.audience}</AppText>
              )}
              {brief.scenario.ai_role && (
                <AppText muted>
                  Partner’s role · {suggestedLabel('scenario.ai_role', brief.scenario.ai_role)}
                </AppText>
              )}
              {brief.scenario.position && (
                <AppText muted>Position · {brief.scenario.position}</AppText>
              )}
            </View>
          </>
        )}
        <Rule />
        <View style={[styles.section, { backgroundColor: colors.soft }]}>
          <View style={[layout.spread, styles.reviewBar]}>
            <Pill label="First conversation" tone="green" icon="play-circle-outline" />
            <AppText kind="caption" style={{ color: colors.accent }}>
              Session 1
            </AppText>
          </View>
          <AppText kind="subheading">{brief.first_conversation.focus}</AppText>
          <CaptionRow
            title="Default intention"
            detail={fieldOrigin(draftDetails, 'default_intention', 'Suggested')}
          />
          <AppText kind="label" style={{ textTransform: 'capitalize' }}>
            {brief.default_intention}
          </AppText>
          <Paper style={{ padding: 12, gap: 4 }}>
            <AppText kind="eyebrow" muted>
              Sample opening
            </AppText>
            <AppText kind="quote" style={{ color: colors.accent }}>
              “{brief.first_conversation.opening_question}”
            </AppText>
          </Paper>
        </View>
        <Rule />
        <View style={[styles.section, { backgroundColor: colors.canvas }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scope, boundaries & notes"
            accessibilityState={{ expanded: showScope }}
            aria-expanded={showScope}
            onPress={() => setShowScope((open) => !open)}
            style={[layout.spread, { minHeight: 48 }]}
          >
            <Icon name="tune" color={colors.secondary} />
            <AppText kind="subheading" style={styles.grow}>
              Scope, boundaries &amp; notes
            </AppText>
            <Icon name={showScope ? 'chevron-up' : 'chevron-down'} color={colors.secondary} />
          </Pressable>
          {showScope && (
            <>
              <AppText kind="eyebrow" muted>
                {fieldOrigin(draftDetails, 'knowledge_area', 'Topic')}
              </AppText>
              <View style={layout.inline}>
                <Icon name="database-outline" />
                <AppText style={styles.grow}>{brief.knowledge_area}</AppText>
              </View>
              {brief.starting_point && (
                <>
                  <CaptionRow
                    title="Starting point"
                    detail={fieldOrigin(draftDetails, 'starting_point', 'From your input')}
                  />
                  <AppText>{brief.starting_point}</AppText>
                </>
              )}
              <AppText kind="eyebrow" muted>
                In scope
              </AppText>
              {brief.scope.include.length ? (
                <View style={styles.tags}>
                  {brief.scope.include.map((item, index) => (
                    <Pill
                      key={index}
                      label={suggestedLabel(`scope.include.${index}`, item)}
                      dot
                      tone="soft"
                    />
                  ))}
                </View>
              ) : (
                <AppText kind="caption" muted>
                  Start from your purpose and refine the scope as needed.
                </AppText>
              )}
              <AppText kind="eyebrow" muted>
                Out of scope
              </AppText>
              {brief.scope.exclude.length ? (
                <View style={styles.tags}>
                  {brief.scope.exclude.map((item, index) => (
                    <Pill
                      key={index}
                      label={suggestedLabel(`scope.exclude.${index}`, item)}
                      icon="close"
                    />
                  ))}
                </View>
              ) : (
                <AppText kind="caption" muted>
                  No extra boundaries added.
                </AppText>
              )}
              <AppText kind="eyebrow" muted>
                Reference notes
              </AppText>
              {notes.trim() ? (
                <Paper style={{ padding: 12 }}>
                  <View style={layout.inline}>
                    <Icon name="file-document-outline" />
                    <AppText style={styles.grow}>{notes}</AppText>
                  </View>
                </Paper>
              ) : (
                <AppText kind="caption" muted>
                  No notes added.
                </AppText>
              )}
            </>
          )}
        </View>
      </Paper>
      <View style={layout.inline}>
        <Icon name="shield-check-outline" />
        <AppText kind="caption" muted style={styles.grow}>
          {localStorage
            ? 'Repartee saves this reviewed brief on this device. Conversations are ungraded.'
            : 'This preview uses your reviewed brief during this run. Conversations are ungraded.'}
        </AppText>
      </View>
      {actions()}
    </>
  );
}

const styles = StyleSheet.create({
  reviewBar: { flexWrap: 'wrap' },
  reviewTitle: { flex: 1, textAlign: 'center' },
  grow: { flex: 1, minWidth: 0 },
  brief: { overflow: 'hidden', padding: 0, gap: 0 },
  section: { padding: 20, gap: 10 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
});
