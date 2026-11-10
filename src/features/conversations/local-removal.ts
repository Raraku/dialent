import type { PreviewStore } from '@/preview/model';
import { releasePracticeRuntime } from './practice-runtime';
import { recapJobs } from './recap-runtime';

type Removal = Extract<ReturnType<PreviewStore['deleteSession']>, { ok: true }>['value'];

export function finishLocalRemoval(
  store: Parameters<typeof recapJobs>[0],
  { stopped, clearedSources }: Removal,
) {
  if (stopped) void releasePracticeRuntime(stopped);
  const jobs = recapJobs(store);
  for (const id of clearedSources) jobs.forget(id);
}
