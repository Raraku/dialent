import { router } from 'expo-router';
import { ErrorState, Screen } from '@/ui/primitives';

export default function NotFoundScreen() {
  return (
    <Screen>
      <ErrorState
        title="This page isn't available"
        detail="Return to your agents to continue."
        onRetry={() => router.replace('/')}
      />
    </Screen>
  );
}
