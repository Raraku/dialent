import { Stack, router } from 'expo-router';
import { HomeHeader, PageHeader } from '@/ui/repartee';
import { useTheme } from '@/ui/theme';
export default function MainLayout() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={{ contentStyle: { backgroundColor: colors.canvas } }}>
      <Stack.Screen name="index" options={{ header: () => <HomeHeader /> }} />
      <Stack.Screen
        name="settings"
        options={{
          header: () => (
            <PageHeader back={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
          ),
        }}
      />
      <Stack.Screen name="history" options={{ headerShown: false }} />
    </Stack>
  );
}
