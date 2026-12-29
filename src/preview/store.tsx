import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react';
import { AppState } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { openDeviceStore } from '@/services/storage/device-store';
import { bindRecapForeground, recapJobs } from '@/features/conversations/recap-runtime';
import { releasePracticeRuntime } from '@/features/conversations/practice-runtime';
import { cancelForeground } from '@/services/foreground';
import { savedConnection } from '@/services/inference/connection-keychain';
import { bindInferenceActivity } from '@/services/inference/activity';
import { resetLocalSessions } from '@/services/managed/client';
import { clearServices } from '@/services/managed/preferences';
import { clearReminderNotifications } from '@/services/reminders/notifications';
import { savedFirecrawl } from '@/services/search/firecrawl-keychain';
import { resumeLocalReset } from '@/services/storage/reset';
import { AppText, Button, Notice, Screen } from '@/ui/primitives';
import { useTheme } from '@/ui/theme';
import { TextLink } from '@/ui/repartee';
import { copyDiagnostics } from '@/services/storage/copy-diagnostics';
import { speechSettingsBridge } from '@/services/voice/native';
import { createPreviewStore, type PreviewStore } from './model';

const PreviewContext = createContext<PreviewStore | null>(null);

function StartupScreen({ children }: PropsWithChildren) {
  const { colors } = useTheme();
  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <Screen>{children}</Screen>
    </SafeAreaView>
  );
}

function ResetRecovery({ store }: { store: PreviewStore }) {
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let mounted = true;
    const clearConnection = async () => {
      recapJobs(store).purge();
      await Promise.all([releasePracticeRuntime(), cancelForeground()]);
      await speechSettingsBridge?.resetSpeechPreferences();
      const [endpoint, search] = await Promise.all([
        savedConnection.clear(),
        savedFirecrawl.clear(),
        clearServices(),
        resetLocalSessions(),
      ]);
      return endpoint.ok ? search : endpoint;
    };
    void resumeLocalReset(store, clearConnection, clearReminderNotifications).then((result) => {
      if (mounted && !result.ok) setError(result.error.message);
    });
    return () => {
      mounted = false;
    };
  }, [attempt, store]);
  return (
    <StartupScreen>
      <Notice title={error ? 'Local reset needs attention' : 'Clearing local data'}>
        {error || 'Dialent is removing saved credentials and device alerts.'}
      </Notice>
      {Boolean(error) && (
        <Button
          label="Retry local reset"
          onPress={() => {
            setError('');
            setAttempt(attempt + 1);
          }}
        />
      )}
    </StartupScreen>
  );
}

function OpenStore({ store, children }: PropsWithChildren<{ store: PreviewStore }>) {
  const pending = useSyncExternalStore(
    store.subscribe,
    () => store.getSnapshot().resetPending,
    () => store.getSnapshot().resetPending,
  );
  if (pending) return <ResetRecovery store={store} />;
  return <PreviewContext.Provider value={store}>{children}</PreviewContext.Provider>;
}

export function PreviewProvider({ children }: PropsWithChildren) {
  const [copied, setCopied] = useState('');
  const [store, setStore] = useState<PreviewStore | null>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let mounted = true;
    void Promise.resolve().then(() => {
      if (!mounted) return;
      try {
        setStore(openDeviceStore() ?? createPreviewStore());
      } catch {
        setStore(null);
      }
    });
    return () => {
      mounted = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (store) return bindRecapForeground(store);
  }, [store]);
  useEffect(() => {
    if (!store?.localStorage) return;
    if (!store.getSnapshot().resetPending) void savedConnection.load();
    return bindInferenceActivity(store.captureInferenceActivity);
  }, [store]);
  useEffect(() => {
    if (!store?.localStorage) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') store.expireDrafts();
    });
    return () => subscription.remove();
  }, [store]);

  if (!store)
    return (
      <StartupScreen>
        {store === null ? (
          <>
            <AppText kind="title">Your library couldn’t be opened.</AppText>
            <AppText muted>
              Nothing has been deleted. Try again, or restart Dialent. Freeing up storage on your
              iPhone can help.
            </AppText>
            <Button
              label="Try again"
              onPress={() => {
                setStore(undefined);
                setAttempt((value) => value + 1);
              }}
            />
            <TextLink
              label="Copy error details"
              onPress={() => {
                void copyDiagnostics(
                  'Dialent 0.1.0\nError: local_library_open_failed\nNo library contents or credentials included.',
                ).then((ok) =>
                  setCopied(ok ? 'Error details copied.' : 'Could not copy error details.'),
                );
              }}
            />
            {Boolean(copied) && <AppText accessibilityLiveRegion="polite">{copied}</AppText>}
          </>
        ) : (
          <AppText accessibilityLiveRegion="polite">Opening Dialent…</AppText>
        )}
      </StartupScreen>
    );
  return <OpenStore store={store}>{children}</OpenStore>;
}
export function usePreview() {
  const store = useContext(PreviewContext);
  if (!store) throw new Error('PreviewProvider is required.');
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return { ...snapshot, ...store };
}
