import DateTimePicker from '@react-native-community/datetimepicker';
import { useTheme } from './theme';
export function TimePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { isDark, colors } = useTheme();
  const [hours, minutes] = value.split(':').map(Number);
  const date = new Date();
  date.setHours(hours || 0, minutes || 0, 0, 0);
  return (
    <DateTimePicker
      accessibilityLabel="Revisit time"
      value={date}
      mode="time"
      display="compact"
      themeVariant={isDark ? 'dark' : 'light'}
      accentColor={colors.accent}
      onValueChange={(_, selected) =>
        onChange(
          `${String(selected.getHours()).padStart(2, '0')}:${String(selected.getMinutes()).padStart(2, '0')}`,
        )
      }
    />
  );
}
