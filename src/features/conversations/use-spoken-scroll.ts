import { useCallback, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, View, type ScrollViewProps, type TextLayoutEvent } from 'react-native';
import { lineAtSpokenOffset, spokenScrollTarget } from './spoken-scroll';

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
  const viewport = useRef({ scrollY: 0, viewportHeight: 0, contentHeight: 0 });
  const measurement = useRef(0);
  const latest = useRef({ text, offset, enabled });
  const manual = useRef(false);
  const [following, setFollowing] = useState(true);

  const follow = useCallback(() => {
    const request = ++measurement.current;
    const current = latest.current;
    if (
      manual.current ||
      !current.enabled ||
      current.offset === undefined ||
      current.offset >= current.text.length ||
      layout.current?.text !== current.text
    )
      return;
    const line = lineAtSpokenOffset(layout.current.lines, current.offset);
    const container = scrollRef.current?.getInnerViewRef();
    if (!line || !container) return;
    textRef.current?.measureLayout(container, (_x, textY) => {
      if (request !== measurement.current || manual.current) return;
      const lineTop = textY + line.y;
      const target = spokenScrollTarget({
        ...viewport.current,
        lineTop,
        lineBottom: lineTop + line.height,
      });
      if (target === null) return;
      viewport.current.scrollY = target;
      // A native scroll animation could keep moving after the user starts a drag.
      scrollRef.current?.scrollTo({ y: target, animated: false });
    });
  }, []);

  useLayoutEffect(() => {
    latest.current = { text, offset, enabled };
    follow();
    const pending = measurement;
    return () => {
      pending.current++;
    };
  }, [enabled, text, offset, follow]);

  const stopFollowing = () => {
    if (manual.current) return;
    manual.current = true;
    measurement.current++;
    setFollowing(false);
  };
  const resumeFollowing = () => {
    manual.current = false;
    setFollowing(true);
    follow();
  };
  const scrollViewProps: ScrollViewProps = {
    scrollEventThrottle: 16,
    onLayout: (event) => {
      viewport.current.viewportHeight = event.nativeEvent.layout.height;
      follow();
    },
    onContentSizeChange: (_width, height) => {
      viewport.current.contentHeight = height;
      follow();
    },
    onScroll: (event) => {
      viewport.current.scrollY = event.nativeEvent.contentOffset.y;
    },
    onTouchMove: stopFollowing,
    onScrollBeginDrag: stopFollowing,
    onMomentumScrollBegin: stopFollowing,
  };
  return {
    following,
    resumeFollowing,
    scrollRef,
    scrollViewProps,
    textRef,
    onTextLayout: (event: TextLayoutEvent) => {
      layout.current = { text, lines: event.nativeEvent.lines };
      follow();
    },
  };
}
