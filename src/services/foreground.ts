let owner: { cancel?: () => void; done: Promise<void> } | undefined;

export const foregroundInUse = () => owner !== undefined;
export const foregroundBusyMessage = 'Wait for the current audio or AI task to finish.';

export function reserveForeground(cancel?: () => void): (() => void) | null {
  if (owner) return null;
  let finish!: () => void;
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const reservation = { ...(cancel ? { cancel } : {}), done };
  owner = reservation;
  return () => {
    if (owner === reservation) owner = undefined;
    finish();
  };
}

export async function cancelForeground() {
  const active = owner;
  active?.cancel?.();
  await active?.done;
}
