import { Stack, router, useRootNavigationState } from 'expo-router';
import { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';
import { PreviewProvider, usePreview } from '@/preview/store';
import { bindReminderNotifications } from '@/services/reminders/notifications';
import { PageHeader } from '@/ui/repartee';
import { useReduceMotion, useTheme } from '@/ui/theme';

function ReminderNotifications() {
  const { getSnapshot, subscribe, localStorage } = usePreview();
  const navigationReady = Boolean(useRootNavigationState()?.key);
  useEffect(() => {
    if (!navigationReady || !localStorage) return;
    return bindReminderNotifications({ getSnapshot, subscribe, localStorage }, (agentId) => {
      if (agentId) router.navigate({ pathname: '/agents/[agentId]', params: { agentId } });
      else router.navigate('/');
    });
  }, [getSnapshot, subscribe, localStorage, navigationReady]);
  return null;
}

export default function RootLayout() {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const [fontsReady, fontError] = useFonts({
    Inter: require('../../assets/editorial/Inter.ttf'),
    InterMedium: require('../../assets/editorial/Inter-Medium.ttf'),
    InterSemibold: require('../../assets/editorial/Inter-Semibold.ttf'),
    Newsreader: require('../../assets/editorial/Newsreader.ttf'),
    NewsreaderRegular: require('../../assets/editorial/Newsreader-Regular.ttf'),
    NewsreaderItalic: require('../../assets/editorial/Newsreader-Italic.ttf'),
  });
  if (!fontsReady && !fontError) return null;

  return (
    <PreviewProvider>
      <ReminderNotifications />
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          animation: reduceMotion === false ? 'default' : 'none',
          header: ({ route, back }) => {
            const origin = (route.params as { from?: string } | undefined)?.from;
            const isSettingsDetail =
              route.name === 'privacy' ||
              route.name === 'connection' ||
              route.name === 'licenses' ||
              route.name === 'settings/services';
            return (
              <PageHeader
                title={
                  origin === 'draft'
                    ? 'New agent'
                    : origin === 'practice'
                      ? 'Conversation setup'
                      : isSettingsDetail ||
                          route.name === 'diagnostics' ||
                          route.name === 'archived' ||
                          route.name === 'voice-lab'
                        ? 'Settings'
                        : undefined
                }
                back={() => (back ? router.back() : router.replace('/'))}
              />
            );
          },
          contentStyle: { backgroundColor: colors.canvas },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="create" options={{ headerShown: false }} />
        <Stack.Screen name="connection" options={{ title: 'AI connection' }} />
        <Stack.Screen name="settings/recognition" options={{ headerShown: false }} />
        <Stack.Screen name="settings/[speech]/[provider]" options={{ headerShown: false }} />
        <Stack.Screen name="settings/services" options={{ title: 'Credits & providers' }} />
        <Stack.Screen name="settings/voice" options={{ headerShown: false }} />
        <Stack.Screen name="diagnostics" options={{ title: 'AI usage and diagnostics' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy and data' }} />
        <Stack.Screen name="licenses" options={{ title: 'Open-source licenses' }} />
        <Stack.Screen name="archived" options={{ title: 'Archived agents' }} />
        <Stack.Protected guard={__DEV__ && Platform.OS === 'ios'}>
          <Stack.Screen name="voice-lab" options={{ title: 'Voice lab' }} />
        </Stack.Protected>
        <Stack.Screen name="agents/[agentId]/index" options={{ headerShown: false }} />
        <Stack.Screen name="agents/[agentId]/build-path" options={{ headerShown: false }} />
        <Stack.Screen name="paths/[pathId]/index" options={{ headerShown: false }} />
        <Stack.Screen name="paths/[pathId]/change" options={{ headerShown: false }} />
        <Stack.Screen
          name="agents/[agentId]/setup"
          options={{
            headerShown: false,
            presentation: 'transparentModal',
            contentStyle: { backgroundColor: 'transparent' },
          }}
        />
        <Stack.Screen name="agents/[agentId]/conversations" options={{ title: 'Conversations' }} />
        <Stack.Screen name="agents/[agentId]/memory" options={{ title: 'What it remembers' }} />
        <Stack.Screen name="agents/[agentId]/brief" options={{ title: 'Brief & notes' }} />
        <Stack.Screen name="agents/[agentId]/reminder" options={{ title: 'Revisit schedule' }} />
        <Stack.Screen
          name="sessions/[sessionId]/index"
          options={{ title: 'Active Voice Conversation', headerShown: false }}
        />
        <Stack.Screen name="sessions/[sessionId]/recap" options={{ headerShown: false }} />
      </Stack>
    </PreviewProvider>
  );
}
