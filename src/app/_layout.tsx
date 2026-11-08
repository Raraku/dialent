import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { PreviewProvider } from '@/preview/store';
import { useTheme } from '@/ui/theme';

export default function RootLayout() {
  const { colors, isDark } = useTheme();
  return (
    <PreviewProvider>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.canvas },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.canvas },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="create" options={{ title: 'Create an agent' }} />
        <Stack.Screen name="agents/[agentId]/index" options={{ title: 'Your agent' }} />
        <Stack.Screen name="agents/[agentId]/setup" options={{ title: 'Conversation setup' }} />
        <Stack.Screen
          name="sessions/[sessionId]/index"
          options={{ title: 'Conversation preview' }}
        />
        <Stack.Screen name="sessions/[sessionId]/recap" options={{ title: 'Conversation recap' }} />
      </Stack>
    </PreviewProvider>
  );
}
