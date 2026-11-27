import { useCallback, useLayoutEffect, useRef, type ComponentRef } from 'react';
import { ScrollView, View, type ScrollViewProps, type TextLayoutEvent } from 'react-native';
import { createScrollIdleGuard, lineAtSpokenOffset, spokenScrollTarget } from './spoken-scroll';

export function useSpokenScroll({
  text,
  offset,
  enabled,
}: {
  text: string;
  offset: number | undefined;
  enabled: boolean;
}) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const textRef = useRef<ComponentRef<typeof View>>(null);
  const layout = useRef<{ text: string; lines: TextLayoutEvent['nativeEvent']['lines'] }>(null);
  const scrollY = useRef(0);
  const contentHeight = useRef(0);
  const measurement = useRef(0);
  const lastTarget = useRef<number | null>(null);
  const latest = useRef({ text, offset, enabled });
  const guard = useRef<ReturnType<typeof createScrollIdleGuard>>(null);

  const follow = useCallback(() => {
    const current = latest.current;
    const request = ++measurement.current;
    if (
      !current.enabled ||
      current.offset === undefined ||
      !guard.current?.canFollow() ||
      layout.current?.text !== current.text
    )
      return;
    const line = lineAtSpokenOffset(layout.current.lines, current.offset);
    if (!line) return;
    scrollRef.current?.measureInWindow((_x, viewportY, _width, viewportHeight) => {
      textRef.current?.measureInWindow((_textX, textY) => {
        if (
          request !== measurement.current ||
          !latest.current.enabled ||
          !guard.current?.canFollow()
        )
          return;
        const target = spokenScrollTarget({
          lineBottom: textY - viewportY + scrollY.current + line.y + line.height,
          scrollY: scrollY.current,
          viewportHeight,
          contentHeight: contentHeight.current,
        });
        if (
          target === null ||
          (lastTarget.current !== null && Math.abs(target - lastTarget.current) < 2)
        )
          return;
        lastTarget.current = target;
        scrollRef.current?.scrollTo({ y: target, animated: true });
      });
    });
  }, []);
  useLayoutEffect(() => {
    const idleGuard = createScrollIdleGuard(follow);
    const pendingMeasurement = measurement;
    guard.current = idleGuard;
    return () => {
      idleGuard.dispose();
      pendingMeasurement.current++;
    };
  }, [follow]);
  useLayoutEffect(() => {
    latest.current = { text, offset, enabled };
    follow();
  }, [enabled, text, offset, follow]);

  const begin = (gesture: 'touch' | 'drag') => {
    guard.current?.begin(gesture);
    measurement.current++;
    lastTarget.current = null;
  };
  const scrollViewProps: ScrollViewProps = {
    scrollEventThrottle: 16,
    onLayout: follow,
    onContentSizeChange: (_width, height) => {
      contentHeight.current = height;
      follow();
    },
    onScroll: (event) => {
      scrollY.current = event.nativeEvent.contentOffset.y;
      guard.current?.scrolled();
    },
    onTouchStart: () => begin('touch'),
    onTouchEnd: () => guard.current?.end('touch'),
    onTouchCancel: () => guard.current?.end('touch'),
    onScrollBeginDrag: () => begin('drag'),
    onScrollEndDrag: () => guard.current?.end('drag'),
    onMomentumScrollEnd: () => guard.current?.scrolled(),
  };
  return {
    scrollRef,
    scrollViewProps,
    textRef,
    onTextLayout: (event: TextLayoutEvent) => {
      layout.current = { text, lines: event.nativeEvent.lines };
      follow();
    },
  };
}
