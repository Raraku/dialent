type SpokenLine = { text: string; y: number; height: number };

// Native speech offsets and JavaScript string lengths both use UTF-16 positions.
export function lineAtSpokenOffset(lines: readonly SpokenLine[], offset: number) {
  let end = 0;
  for (const line of lines) {
    end += line.text.length;
    if (offset < end) return line;
  }
  return lines.at(-1);
}

export function spokenScrollTarget({
  lineBottom,
  scrollY,
  viewportHeight,
  contentHeight,
}: {
  lineBottom: number;
  scrollY: number;
  viewportHeight: number;
  contentHeight: number;
}) {
  if (viewportHeight <= 0) return null;
  const bottomMargin = Math.min(96, viewportHeight * 0.25);
  if (lineBottom - scrollY < viewportHeight - bottomMargin) return null;
  // Leave room for the next few lines instead of scrolling on every word.
  const target = Math.min(
    lineBottom - viewportHeight * 0.6,
    Math.max(0, contentHeight - viewportHeight),
  );
  return target > scrollY + 1 ? target : null;
}

export const scrollResumeDelay = 1000;

export function createScrollIdleGuard(onIdle: () => void) {
  const gestures = new Set<'touch' | 'drag'>();
  let blocked = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const settle = () => {
    cancel();
    if (!blocked || gestures.size) return;
    timer = setTimeout(() => {
      timer = undefined;
      blocked = false;
      onIdle();
    }, scrollResumeDelay);
  };
  return {
    canFollow: () => !blocked,
    begin(gesture: 'touch' | 'drag') {
      blocked = true;
      gestures.add(gesture);
      cancel();
    },
    end(gesture: 'touch' | 'drag') {
      gestures.delete(gesture);
      settle();
    },
    // Drag momentum keeps extending the idle delay. Automatic scroll events
    // never block following or schedule a new follow operation.
    scrolled: settle,
    dispose: cancel,
  };
}
