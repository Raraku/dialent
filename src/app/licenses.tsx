import Constants from 'expo-constants';
import { Disclosure } from '@/ui/controls';
import { AppText, Card, Notice, Screen } from '@/ui/primitives';

export default function LicensesScreen() {
  const notices: Record<string, string> = Constants.expoConfig?.extra?.licenseNotices ?? {};
  const entries = Object.entries(notices);
  return (
    <Screen>
      <AppText muted>Licenses for Repartee and its bundled typefaces and icon libraries.</AppText>
      {entries.length ? (
        <Card>
          {entries.map(([name, text]) => (
            <Disclosure key={name} title={name}>
              <AppText selectable>{text}</AppText>
            </Disclosure>
          ))}
        </Card>
      ) : (
        <Notice title="License texts unavailable">
          The source repository contains the license notices.
        </Notice>
      )}
    </Screen>
  );
}
