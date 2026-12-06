import { Redirect, useLocalSearchParams } from 'expo-router';
import { SpeechProviderScreen } from '@/features/settings/speech-provider-screen';

export default function ProviderSettingsScreen() {
  const { speech, provider } = useLocalSearchParams();
  if (speech !== 'recognition' && speech !== 'voice') return <Redirect href="/settings" />;
  if (
    provider !== 'apple' &&
    provider !== 'personal' &&
    provider !== 'managed' &&
    provider !== 'openrouter'
  )
    return (
      <Redirect href={speech === 'recognition' ? '/settings/recognition' : '/settings/voice'} />
    );
  return <SpeechProviderScreen tab={speech} provider={provider} />;
}
