import { useState } from 'react';
import Constants from 'expo-constants';
import { AppText, Notice, Screen } from '@/ui/primitives';
import { BottomSheet, Group, ListRow } from '@/ui/repartee';
const licenseNames: Record<string, string> = {
  Repartee: 'MIT License',
  Inter: 'SIL Open Font License 1.1',
  Newsreader: 'SIL Open Font License 1.1',
  Ionicons: 'MIT License',
  'Material Design Icons': 'Apache License 2.0',
  'Apache License 2.0': 'Full license text',
  'Expo vector icons': 'MIT License',
  'Native date and time picker': 'MIT License',
  fflate: 'MIT License',
  saxes: 'ISC License',
  xmlchars: 'MIT License',
};
export default function LicensesScreen() {
  const notices: Record<string, string> = Constants.expoConfig?.extra?.licenseNotices ?? {};
  const entries = Object.entries(notices);
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <>
      <Screen>
        <AppText kind="title">Open-source licenses</AppText>
        {entries.length ? (
          <Group>
            {entries.map(([name], index) => (
              <ListRow
                key={name}
                label={name}
                value={licenseNames[name] ?? ''}
                last={index === entries.length - 1}
                onPress={() => setSelected(name)}
              />
            ))}
          </Group>
        ) : (
          <Notice title="License texts unavailable">
            The source repository contains the license notices.
          </Notice>
        )}
      </Screen>
      <BottomSheet label="license" visible={selected !== null} onClose={() => setSelected(null)}>
        <AppText kind="heading">{selected}</AppText>
        <AppText selectable>{selected ? notices[selected] : ''}</AppText>
      </BottomSheet>
    </>
  );
}
