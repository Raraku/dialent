import { describe, expect, it } from 'vitest';
import { lineAtSpokenOffset, spokenScrollTarget } from '@/features/conversations/spoken-scroll';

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

  it('leaves the viewport in place while the spoken line is visible', () => {
    const viewport = { scrollY: 200, viewportHeight: 500, contentHeight: 1600 };
    expect(spokenScrollTarget({ ...viewport, lineTop: 460, lineBottom: 500 })).toBeNull();
  });

  it('moves the spoken line above the bottom edge with room for upcoming lines', () => {
    expect(
      spokenScrollTarget({
        lineTop: 590,
        lineBottom: 630,
        scrollY: 200,
        viewportHeight: 500,
        contentHeight: 1600,
      }),
    ).toBe(330);
  });

  it('can bring the current line back after explicit resumption from farther down', () => {
    expect(
      spokenScrollTarget({
        lineTop: 440,
        lineBottom: 480,
        scrollY: 850,
        viewportHeight: 500,
        contentHeight: 1600,
      }),
    ).toBe(344);
  });

  it('clamps scrolling at the end and handles a short viewport', () => {
    expect(
      spokenScrollTarget({
        lineTop: 910,
        lineBottom: 950,
        scrollY: 400,
        viewportHeight: 500,
        contentHeight: 1000,
      }),
    ).toBe(500);
    expect(
      spokenScrollTarget({
        lineTop: 130,
        lineBottom: 170,
        scrollY: 0,
        viewportHeight: 200,
        contentHeight: 600,
      }),
    ).toBe(50);
    expect(
      spokenScrollTarget({
        lineTop: 130,
        lineBottom: 170,
        scrollY: 0,
        viewportHeight: 200,
        contentHeight: 190,
      }),
    ).toBeNull();
    expect(
      spokenScrollTarget({
        lineTop: 130,
        lineBottom: 170,
        scrollY: 0,
        viewportHeight: 0,
        contentHeight: 600,
      }),
    ).toBeNull();
  });
});
