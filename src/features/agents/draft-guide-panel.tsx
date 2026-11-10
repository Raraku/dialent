import { draftQuestion, type DraftDetails, type GoalOption } from '@/domain/draft-guidance';
import type { ReactNode } from 'react';
import type { EndpointIdentity } from '@/services/inference/configured-provider';
import { draftTokenLimit } from '@/services/drafting/draft-guide';
import { ToggleRow } from '@/ui/controls';
import { Action, Paper } from '@/ui/editorial';
import { AppText, Field, Notice } from '@/ui/primitives';

export function DraftGuidePanel({
  details,
  endpoint,
  pending,
  error,
  answer,
  onAnswer,
  includeNotes,
  hasNotes,
  onIncludeNotes,
  onConnect,
  onRequest,
  onChoose,
  onCancel,
  captureBusy,
  practiceOpen,
  answerVoice,
}: {
  details: DraftDetails;
  endpoint: EndpointIdentity | null | undefined;
  pending: boolean;
  error: string;
  answer: string;
  onAnswer: (value: string) => void;
  includeNotes: boolean;
  hasNotes: boolean;
  onIncludeNotes: (value: boolean) => void;
  onConnect: () => void;
  onRequest: () => void;
  onChoose: (option: GoalOption) => void;
  onCancel: () => void;
  captureBusy: boolean;
  practiceOpen: boolean;
  answerVoice?: ReactNode;
}) {
  const question = draftQuestion(details.guidance);
  const options = details.guidance?.goal_options ?? [];
  const locked = pending || captureBusy;
  return (
    <Paper>
      <AppText kind="subheading">Draft with AI</AppText>
      {endpoint ? (
        <>
          <AppText kind="caption" muted>
            {endpoint.destination}
            {'\n'}
            {endpoint.modelId}
          </AppText>
          {practiceOpen && (
            <AppText kind="caption" muted>
              End the current practice session before requesting draft help.
            </AppText>
          )}
          <AppText kind="caption" muted>
            Each request sends your goal, current draft and any answer to this endpoint. Your
            provider may charge for it. The output limit is {draftTokenLimit} tokens.
          </AppText>
          {hasNotes && (
            <ToggleRow
              label="Include reference notes in this request"
              value={includeNotes}
              onChange={onIncludeNotes}
              disabled={locked}
              detail="Up to 4,000 characters. Your full notes remain attached to the local draft."
            />
          )}
          {options.length ? (
            <>
              <AppText kind="label">{question}</AppText>
              {options.map((option) => {
                const selected =
                  details.selectedGoal?.knowledge_area === option.knowledge_area &&
                  details.selectedGoal.primary_objective === option.primary_objective;
                return (
                  <Action
                    key={JSON.stringify(option)}
                    label={`${selected ? 'Selected · ' : ''}${option.knowledge_area} · ${option.primary_objective}`}
                    variant="soft"
                    disabled={locked}
                    onPress={() => onChoose(option)}
                  />
                );
              })}
              <Action
                label={pending ? 'Drafting…' : 'Send selected goal'}
                disabled={locked || practiceOpen || !details.selectedGoal}
                onPress={onRequest}
              />
            </>
          ) : (
            <>
              {question && (
                <Field
                  label={question}
                  value={answer}
                  onChangeText={onAnswer}
                  editable={!locked}
                  multiline
                  maxLength={2000}
                />
              )}
              {question ? answerVoice : null}
              <Action
                label={
                  pending
                    ? 'Drafting…'
                    : question
                      ? 'Send answer'
                      : details.guidance
                        ? 'Refine with AI'
                        : 'Suggest a brief'
                }
                disabled={locked || practiceOpen || Boolean(question && !answer.trim())}
                onPress={onRequest}
              />
            </>
          )}
          {pending && <Action label="Cancel request" variant="soft" onPress={onCancel} />}
        </>
      ) : endpoint === null ? (
        <>
          <AppText muted>
            Set up or review your endpoint for suggestions, or fill in the brief yourself.
          </AppText>
          <Action
            label="Set up AI connection"
            variant="soft"
            disabled={captureBusy}
            onPress={onConnect}
          />
        </>
      ) : (
        <AppText kind="caption" muted>
          Checking saved connection…
        </AppText>
      )}
      {Boolean(error) && <Notice title="Could not get draft help">{error}</Notice>}
    </Paper>
  );
}
