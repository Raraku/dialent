import { memo, useState } from 'react';
import { View } from 'react-native';
import type { PracticeVisual } from '@/domain/practice-visual';
import { AppText } from '@/ui/primitives';
import { useTheme } from '@/ui/theme';
import { PracticeChart } from './practice-chart';
import { PracticeSketch } from './practice-sketch';

function visualDescription(visual: PracticeVisual) {
  if (visual.kind === 'sketch') return visual.description;
  const values =
    visual.kind === 'bar'
      ? visual.bars.map(
          ({ label, value, emphasis }) => `${label}, ${value}${emphasis ? ', highlighted' : ''}`,
        )
      : visual.points.map(({ x, y, emphasis }) => `${x}, ${y}${emphasis ? ', highlighted' : ''}`);
  return `${visual.description} ${visual.xLabel}. ${visual.yLabel}. ${values.join('. ')}`;
}

export const PracticeVisualCard = memo(function PracticeVisualCard({
  visual,
}: {
  visual: PracticeVisual;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: colors.outline,
        paddingTop: 12,
        gap: 9,
      }}
    >
      <AppText kind="subheading">{visual.title}</AppText>
      <View
        accessibilityRole="image"
        accessibilityLabel={visualDescription(visual)}
        accessible
        testID={`practice-visual-${visual.kind}`}
        onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}
      >
        {width >= 150 &&
          (visual.kind === 'sketch' ? (
            <PracticeSketch visual={visual} width={width} />
          ) : (
            <PracticeChart visual={visual} width={width} />
          ))}
      </View>
      {visual.kind !== 'sketch' && visual.illustrative && (
        <AppText kind="caption" muted>
          Illustrative data
        </AppText>
      )}
    </View>
  );
});
