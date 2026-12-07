import { scaleBand, scaleLinear } from 'd3-scale';
import Svg, { Circle, G, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import type { PracticeVisual } from '@/domain/practice-visual';
import { useTheme } from '@/ui/theme';

type Chart = Extract<PracticeVisual, { kind: 'bar' | 'line' }>;
type Colors = ReturnType<typeof useTheme>['colors'];
const fontSize = 11;
const decimal = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 });
const scientific = new Intl.NumberFormat(undefined, {
  maximumSignificantDigits: 3,
  notation: 'scientific',
});
function formatValue(value: number) {
  const magnitude = Math.abs(value);
  return magnitude >= 10_000 || (magnitude !== 0 && magnitude < 0.01)
    ? scientific.format(value)
    : decimal.format(value);
}

function fitLabel(text: string, width: number) {
  const characters = Array.from(text.replace(/\s+/g, ' '));
  const limit = Math.max(3, Math.floor(width / 6.4));
  return characters.length <= limit
    ? characters.join('')
    : characters.slice(0, limit - 1).join('') + '…';
}

function numericScale(values: number[], range: [number, number], ticks: number) {
  const lower = Math.min(...values);
  const upper = Math.max(...values);
  const spread = lower === upper ? Math.abs(lower) * 0.05 || 1 : 0;
  return scaleLinear([lower - spread, upper + spread], range).nice(ticks);
}

function Bars({
  visual,
  width,
  colors,
}: {
  visual: Extract<Chart, { kind: 'bar' }>;
  width: number;
  colors: Colors;
}) {
  const left = Math.min(130, Math.round(width * 0.38));
  const right = width - 49;
  const top = 22;
  const bottom = top + visual.bars.length * 29;
  const tickCount = width < 340 ? 3 : 4;
  const x = numericScale([0, ...visual.bars.map(({ value }) => value)], [left, right], tickCount);
  const y = scaleBand(
    visual.bars.map(({ label }) => label),
    [top, bottom],
  ).padding(0.35);
  const baseline = x(0);
  return (
    <Svg width={width} height={bottom + 39}>
      <SvgText x={0} y={11} fill={colors.secondary} fontSize={fontSize}>
        {fitLabel(visual.yLabel, width)}
      </SvgText>
      {x.ticks(tickCount).map((tick) => (
        <G key={tick}>
          <Line
            x1={x(tick)}
            y1={top}
            x2={x(tick)}
            y2={bottom}
            stroke={tick === 0 ? colors.secondary : colors.outline}
          />
          <SvgText
            x={x(tick)}
            y={bottom + 14}
            textAnchor="middle"
            fill={colors.secondary}
            fontSize={fontSize}
          >
            {formatValue(tick)}
          </SvgText>
        </G>
      ))}
      {visual.bars.map(({ label, value, emphasis }) => {
        const row = y(label)!;
        const labelY = row + y.bandwidth() / 2 + 4;
        const edge = x(value);
        return (
          <G key={label}>
            <SvgText
              x={left - 9}
              y={labelY}
              textAnchor="end"
              fill={colors.text}
              fontSize={fontSize}
              fontWeight={emphasis ? 'bold' : 'normal'}
            >
              {fitLabel(label, left - 9)}
            </SvgText>
            <Rect
              x={Math.min(baseline, edge)}
              y={row}
              width={Math.abs(edge - baseline)}
              height={y.bandwidth()}
              fill={emphasis ? colors.text : colors.accent}
              rx={2}
            />
            <SvgText
              x={width - 1}
              y={labelY}
              textAnchor="end"
              fill={colors.text}
              fontSize={fontSize}
            >
              {formatValue(value)}
            </SvgText>
          </G>
        );
      })}
      <SvgText
        x={(left + right) / 2}
        y={bottom + 32}
        textAnchor="middle"
        fill={colors.secondary}
        fontSize={fontSize}
      >
        {fitLabel(visual.xLabel, 2 * Math.min((left + right) / 2, width - (left + right) / 2))}
      </SvgText>
    </Svg>
  );
}

function Lines({
  visual,
  width,
  colors,
}: {
  visual: Extract<Chart, { kind: 'line' }>;
  width: number;
  colors: Colors;
}) {
  const left = 53;
  const right = width - 24;
  const top = 26;
  const bottom = 136;
  const xTickCount = width < 340 ? 3 : 5;
  const x = numericScale(
    visual.points.map((point) => point.x),
    [left, right],
    xTickCount,
  );
  const y = numericScale(
    visual.points.map((point) => point.y),
    [bottom, top],
    4,
  );
  return (
    <Svg width={width} height={173}>
      <SvgText x={0} y={11} fill={colors.secondary} fontSize={fontSize}>
        {fitLabel(visual.yLabel, width)}
      </SvgText>
      {y.ticks(4).map((tick) => (
        <G key={tick}>
          <Line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke={colors.outline} />
          <SvgText
            x={left - 8}
            y={y(tick) + 4}
            fill={colors.secondary}
            fontSize={fontSize}
            textAnchor="end"
          >
            {formatValue(tick)}
          </SvgText>
        </G>
      ))}
      <Line x1={left} x2={left} y1={top} y2={bottom} stroke={colors.outline} />
      <Line x1={left} x2={right} y1={bottom} y2={bottom} stroke={colors.outline} />
      {x.ticks(xTickCount).map((tick) => (
        <SvgText
          key={tick}
          x={x(tick)}
          y={bottom + 14}
          fill={colors.secondary}
          fontSize={fontSize}
          textAnchor={x(tick) === right ? 'end' : 'middle'}
        >
          {formatValue(tick)}
        </SvgText>
      ))}
      <Polyline
        points={visual.points.map((point) => `${x(point.x)},${y(point.y)}`).join(' ')}
        fill="none"
        stroke={colors.accent}
        strokeWidth={2.25}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {visual.points.map((point) => (
        <Circle
          key={point.x}
          cx={x(point.x)}
          cy={y(point.y)}
          r={point.emphasis ? 5 : 2.7}
          fill={point.emphasis ? colors.text : colors.accent}
        />
      ))}
      <SvgText
        x={width / 2}
        y={bottom + 32}
        textAnchor="middle"
        fill={colors.secondary}
        fontSize={fontSize}
      >
        {fitLabel(visual.xLabel, width)}
      </SvgText>
    </Svg>
  );
}

export function PracticeChart({ visual, width }: { visual: Chart; width: number }) {
  const { colors } = useTheme();
  return visual.kind === 'bar' ? (
    <Bars visual={visual} width={width} colors={colors} />
  ) : (
    <Lines visual={visual} width={width} colors={colors} />
  );
}
