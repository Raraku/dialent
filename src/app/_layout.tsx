import { Stack, router, useRootNavigationState } from 'expo-router';
import { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';
import { PreviewProvider, usePreview } from '@/preview/store';
import { bindReminderNotifications } from '@/services/reminders/notifications';
import { Masthead } from '@/ui/editorial';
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
          header: ({ options, route, back }) => {
            const isSettingsDetail =
              route.name === 'privacy' || route.name === 'connection' || route.name === 'licenses';
            return (
              <Masthead
                title={options.title ?? 'Repartee'}
                onBack={() => (back ? router.back() : router.replace('/'))}
                focusTitle={isSettingsDetail}
                settings={!isSettingsDetail}
              />
            );
          },
          contentStyle: { backgroundColor: colors.canvas },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="create" options={{ headerShown: false }} />
        <Stack.Screen name="connection" options={{ title: 'AI connection' }} />
        <Stack.Screen name="diagnostics" options={{ title: 'AI usage and diagnostics' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy and data' }} />
        <Stack.Screen name="licenses" options={{ title: 'Open-source licenses' }} />
        <Stack.Protected guard={__DEV__ && Platform.OS === 'ios'}>
          <Stack.Screen name="voice-lab" options={{ title: 'Voice lab' }} />
        </Stack.Protected>
        <Stack.Screen
          name="agents/[agentId]/index"
          options={{ title: 'Agent Knowledge Dossier' }}
        />
        <Stack.Screen
          name="agents/[agentId]/setup"
          options={{ title: 'Active Voice Conversation' }}
        />
        <Stack.Screen name="agents/[agentId]/reminder" options={{ title: 'Revisit schedule' }} />
        <Stack.Screen
          name="sessions/[sessionId]/index"
          options={{ title: 'Active Voice Conversation', headerShown: false }}
        />
        <Stack.Screen
          name="sessions/[sessionId]/recap"
          options={{ title: 'Agent Knowledge Dossier' }}
        />
      </Stack>
    </PreviewProvider>
  );
}
