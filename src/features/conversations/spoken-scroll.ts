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
  lineTop,
  lineBottom,
  scrollY,
  viewportHeight,
  contentHeight,
}: {
  lineTop: number;
  lineBottom: number;
  scrollY: number;
  viewportHeight: number;
  contentHeight: number;
}) {
  if (viewportHeight <= 0) return null;
  const bottomMargin = Math.min(96, viewportHeight * 0.25);
  const maxScroll = Math.max(0, contentHeight - viewportHeight);
  if (lineTop < scrollY) {
    return Math.max(0, Math.min(lineTop - bottomMargin, maxScroll));
  }
  if (lineBottom - scrollY < viewportHeight - bottomMargin) return null;
  // Leave room for the next few lines instead of scrolling on every word.
  const target = Math.min(lineBottom - viewportHeight * 0.6, maxScroll);
  return target > scrollY + 1 ? target : null;
}
