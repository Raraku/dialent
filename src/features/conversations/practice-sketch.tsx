import rough from 'roughjs';
import Svg, { G, Path, Text as SvgText } from 'react-native-svg';
import type { PracticeVisual } from '@/domain/practice-visual';
import { useTheme } from '@/ui/theme';

const generator = rough.generator();
const height = 164;
const inset = 10;
const fontSize = 12;
const estimatedCharacterWidth = 7;
type Sketch = Extract<PracticeVisual, { kind: 'sketch' }>;
type Point = [number, number];

function labelLines(text: string, width: number, lines: number): string[] {
  const capacity = Math.max(3, Math.floor(width / estimatedCharacterWidth));
  const characters = Array.from(text.replace(/\s+/g, ' '));
  if (characters.length <= capacity) return [characters.join('')];
  if (lines === 1) return [characters.slice(0, capacity - 1).join('') + '…'];
  const boundary = characters.slice(0, capacity + 1).lastIndexOf(' ');
  const breakAt = boundary > 0 ? boundary : capacity;
  return [
    characters.slice(0, breakAt).join(''),
    ...labelLines(characters.slice(breakAt).join('').trimStart(), width, 1),
  ];
}

function arrowhead(points: Point[]): [Point, Point, Point] {
  const [x, y] = points.at(-1)!;
  const [previousX, previousY] = points.at(-2)!;
  const angle = Math.atan2(y - previousY, x - previousX);
  const size = 8;
  const wing = (offset: number): Point => [
    x - size * Math.cos(angle + offset),
    y - size * Math.sin(angle + offset),
  ];
  return [wing(0.54), [x, y], wing(-0.54)];
}

export function PracticeSketch({ visual, width }: { visual: Sketch; width: number }) {
  const { colors } = useTheme();
  const horizontal = (width - 2 * inset) / 100;
  const vertical = (height - 2 * inset) / 100;
  const position = ([x, y]: Point): Point => [inset + x * horizontal, inset + y * vertical];

  return (
    <Svg width={width} height={height}>
      {visual.shapes.map((shape, index) => {
        const options = {
          seed: index + 1,
          roughness: 0.85,
          stroke: shape.emphasis ? colors.accent : colors.secondary,
          strokeWidth: shape.emphasis ? 1.9 : 1.45,
        };
        const paths = [];
        let caption: { at: Point; lines: string[] } | undefined;
        if ('points' in shape) {
          const points = shape.points.map(position);
          paths.push(generator.linearPath(points, options));
          if (shape.type === 'arrow') paths.push(generator.linearPath(arrowhead(points), options));
        } else if (shape.type === 'label') {
          const [x, y] = position(shape.at);
          const lines = labelLines(shape.text, Math.min(140, width - 16), 2);
          const halfLabel =
            (Math.max(...lines.map((line) => Array.from(line).length)) * estimatedCharacterWidth) /
              2 +
            2;
          caption = {
            at: [
              Math.max(halfLabel, Math.min(width - halfLabel, x)),
              Math.max(17, Math.min(height - 16, y)),
            ],
            lines,
          };
        } else {
          const [x, y] = position(shape.at);
          const w = shape.width * horizontal;
          const h = shape.height * vertical;
          const fill = shape.emphasis ? colors.softAccent : colors.canvas;
          const outline = { ...options, fill, fillStyle: 'solid' };
          paths.push(
            shape.type === 'box'
              ? generator.rectangle(x - w / 2, y - h / 2, w, h, outline)
              : generator.ellipse(x, y, w, h, outline),
          );
          if (shape.label)
            caption = {
              at: [x, y],
              lines: labelLines(
                shape.label,
                w * (shape.type === 'box' ? 0.85 : 0.72),
                h >= 35 ? 2 : 1,
              ),
            };
        }
        return (
          <G key={index}>
            {paths
              .flatMap((path) => generator.toPaths(path))
              .map((path, pathIndex) => (
                <Path
                  key={pathIndex}
                  d={path.d}
                  fill={path.fill ?? 'none'}
                  stroke={path.stroke}
                  strokeWidth={path.strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            {caption?.lines.map((line, lineIndex) => (
              <SvgText
                key={lineIndex}
                x={caption.at[0]}
                y={caption.at[1] + 4 + (lineIndex - (caption.lines.length - 1) / 2) * 14}
                fill={shape.emphasis ? colors.accent : colors.text}
                fontSize={fontSize}
                textAnchor="middle"
              >
                {line}
              </SvgText>
            ))}
          </G>
        );
      })}
    </Svg>
  );
}
