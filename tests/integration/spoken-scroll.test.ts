import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createScrollIdleGuard,
  lineAtSpokenOffset,
  scrollResumeDelay,
  spokenScrollTarget,
} from '@/features/conversations/spoken-scroll';

afterEach(() => vi.useRealTimers());

describe('following spoken replies', () => {
  it('finds the current wrapped line using native UTF-16 speech offsets', () => {
    const lines = [
      { text: 'First 🌿 line.\n', y: 0, height: 40 },
      { text: '\n', y: 40, height: 40 },
      { text: 'Next line ', y: 80, height: 40 },
      { text: 'wraps here.', y: 120, height: 40 },
    ];
    expect(lineAtSpokenOffset(lines, 0)).toBe(lines[0]);
    expect(lineAtSpokenOffset(lines, 'First 🌿 line.\n\n'.length)).toBe(lines[2]);
    expect(lineAtSpokenOffset(lines, 'First 🌿 line.\n\nNext line '.length)).toBe(lines[3]);
    expect(lineAtSpokenOffset(lines, 999)).toBe(lines[3]);
    expect(lineAtSpokenOffset([], 0)).toBeUndefined();
  });

  it('leaves already-visible speech and manually scrolled-ahead content alone', () => {
    const viewport = { scrollY: 200, viewportHeight: 500, contentHeight: 1600 };
    expect(spokenScrollTarget({ ...viewport, lineBottom: 500 })).toBeNull();
    expect(spokenScrollTarget({ ...viewport, lineBottom: 120 })).toBeNull();
  });

  it('moves the spoken line above the bottom edge with room for upcoming lines', () => {
    expect(
      spokenScrollTarget({
        lineBottom: 630,
        scrollY: 200,
        viewportHeight: 500,
        contentHeight: 1600,
      }),
    ).toBe(330);
  });

  it('clamps scrolling at the end and handles a short viewport', () => {
    expect(
      spokenScrollTarget({
        lineBottom: 950,
        scrollY: 400,
        viewportHeight: 500,
        contentHeight: 1000,
      }),
    ).toBe(500);
    expect(
      spokenScrollTarget({ lineBottom: 170, scrollY: 0, viewportHeight: 200, contentHeight: 600 }),
    ).toBe(50);
    expect(
      spokenScrollTarget({ lineBottom: 170, scrollY: 0, viewportHeight: 200, contentHeight: 190 }),
    ).toBeNull();
    expect(
      spokenScrollTarget({ lineBottom: 170, scrollY: 0, viewportHeight: 0, contentHeight: 600 }),
    ).toBeNull();
  });

  it('waits for both the finger and the drag to finish before following again', () => {
    vi.useFakeTimers();
    const resume = vi.fn();
    const guard = createScrollIdleGuard(resume);
    guard.begin('touch');
    guard.begin('drag');
    guard.end('touch');
    vi.advanceTimersByTime(scrollResumeDelay * 2);
    expect(guard.canFollow()).toBe(false);
    expect(resume).not.toHaveBeenCalled();
    guard.end('drag');
    vi.advanceTimersByTime(scrollResumeDelay - 1);
    expect(guard.canFollow()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(guard.canFollow()).toBe(true);
    expect(resume).toHaveBeenCalledOnce();
  });

  it('waits until momentum has settled, even if speech progress stops arriving', () => {
    vi.useFakeTimers();
    const resume = vi.fn();
    const guard = createScrollIdleGuard(resume);
    guard.begin('drag');
    guard.end('drag');
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(300);
      guard.scrolled();
      expect(guard.canFollow()).toBe(false);
    }
    vi.advanceTimersByTime(scrollResumeDelay);
    expect(resume).toHaveBeenCalledOnce();
  });

  it('cancels pending resumption on another touch and on unmount', () => {
    vi.useFakeTimers();
    const resume = vi.fn();
    const guard = createScrollIdleGuard(resume);
    guard.begin('touch');
    guard.end('touch');
    vi.advanceTimersByTime(900);
    guard.begin('touch');
    vi.advanceTimersByTime(2000);
    expect(resume).not.toHaveBeenCalled();
    guard.end('touch');
    guard.dispose();
    vi.advanceTimersByTime(2000);
    expect(resume).not.toHaveBeenCalled();
  });

  it('does not treat automatic scrolling as a user gesture or create a follow loop', () => {
    vi.useFakeTimers();
    const resume = vi.fn();
    const guard = createScrollIdleGuard(resume);
    guard.scrolled();
    vi.advanceTimersByTime(2000);
    expect(guard.canFollow()).toBe(true);
    expect(resume).not.toHaveBeenCalled();
  });
});
