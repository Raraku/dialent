import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import type { Agent } from '@/domain/contracts';
import { pathForAgent, type PathPlan } from '@/domain/paths';
import { useDraftRequest } from '@/features/agents/use-draft-guide';
import { PathReview } from '@/features/paths/path-review';
import { previewAgentPath } from '@/fixtures/paths';
import { usePreview } from '@/preview/store';
import { generateAgentPath } from '@/services/drafting/agent-path';
import { AppText, Button, Notice, Screen, Stack } from '@/ui/primitives';
import { MissingRecord, PageHeader, TextLink } from '@/ui/repartee';

type Review = {
  source: Pick<Agent, 'id' | 'revision'>;
  plan: PathPlan;
  model?: string;
};

export default function BuildPathScreen() {
  const { agentId } = useLocalSearchParams<{ agentId: string }>();
  const store = usePreview();
  const agent = store.agents.find(({ id }) => id === agentId);
  const guide = useDraftRequest(store.localStorage);
  const [review, setReview] = useState<Review>();
  const [error, setError] = useState('');
  const back = () => router.dismissTo({ pathname: '/agents/[agentId]', params: { agentId } });

  if (!agent || agent.archived || pathForAgent(store.paths, agent.id))
    return (
      <>
        <PageHeader back={back} />
        <Screen>
          <MissingRecord />
        </Screen>
      </>
    );

  const suggest = () => {
    const source = { id: agent.id, revision: agent.revision };
    const openReview = (plan: PathPlan, model?: string) =>
      setReview({ source, plan, ...(model ? { model } : {}) });
    if (store.localStorage)
      void guide.run(
        { kind: 'agent-path', agent: source },
        (provider, signal) => generateAgentPath(provider, agent.brief, signal),
        openReview,
      );
    else {
      const plan = previewAgentPath(agent.brief);
      if (plan) openReview(plan);
    }
  };
  const backToBuilder = () => {
    setError('');
    setReview(undefined);
  };

  return (
    <>
      <PageHeader
        title={review ? 'Review path' : 'Build a path'}
        back={review ? backToBuilder : back}
      />
      {review ? (
        <Screen key="review" contentStyle={{ gap: 20 }}>
          <PathReview
            plan={review.plan}
            notes={false}
            hasAttachments={false}
            error={error}
            startsWithExistingAgent
            refineLabel="Back to path builder"
            onRefine={backToBuilder}
            onChange={(plan) => {
              setError('');
              setReview({ ...review, plan });
              return true;
            }}
            onCreate={() => {
              const result = store.createPathFromAgent(
                review.source,
                review.plan.modules.slice(1),
                review.model,
              );
              if (result.ok)
                router.dismissTo({
                  pathname: '/paths/[pathId]',
                  params: { pathId: result.value.id },
                });
              else setError(result.error.message);
            }}
          />
        </Screen>
      ) : (
        <Screen key="builder">
          <Stack>
            <AppText kind="title">{agent.brief.name}</AppText>
            <AppText muted>
              This agent becomes the first module and keeps its history and notes.
            </AppText>
          </Stack>
          {Boolean(guide.error) && <Notice title="Could not suggest modules">{guide.error}</Notice>}
          {store.localStorage && !guide.endpoint ? (
            guide.endpoint === null ? (
              <Button label="Connect AI" onPress={() => router.push('/connection')} />
            ) : (
              <AppText kind="caption" muted>
                Checking your AI connection…
              </AppText>
            )
          ) : (
            <Stack>
              <Button label="Suggest modules" onPress={suggest} busy={guide.pending} />
              {guide.pending && <TextLink label="Cancel request" onPress={guide.cancel} />}
            </Stack>
          )}
        </Screen>
      )}
    </>
  );
}
