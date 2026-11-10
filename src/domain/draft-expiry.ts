const inactiveDraftLifetimeMs = 30 * 24 * 60 * 60 * 1000;

export function draftExpiryCutoff(now: Date) {
  return new Date(now.getTime() - inactiveDraftLifetimeMs).toISOString();
}
