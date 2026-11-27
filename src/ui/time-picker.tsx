import { createElement } from 'react';
import { useTheme } from './theme';
export function TimePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { colors } = useTheme();
  return createElement('input', {
    type: 'time',
    'aria-label': 'Revisit time',
    value,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange(event.target.value),
    style: {
      font: '15px Inter, sans-serif',
      padding: '10px 12px',
      color: colors.text,
      background: colors.soft,
      border: 0,
      borderRadius: 12,
      colorScheme: 'normal',
    },
  });
}
