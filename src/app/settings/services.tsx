import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, AppState, Linking, Platform } from 'react-native';
import type { PurchasesStoreProduct } from 'react-native-purchases';
import { usePreview } from '@/preview/store';
import { foregroundBusyMessage, foregroundInUse } from '@/services/foreground';
import {
  ManagedServiceError,
  clearSession,
  deleteAccount,
  managedBaseURL,
  readBalance,
  readCatalog,
  readSession,
  signIn,
  signOut,
  type CreditBalance,
  type CreditCatalog,
  type ManagedSession,
} from '@/services/managed/client';
import {
  disableManagedServices,
  readServices,
  saveServices,
  type ServicePreferences,
} from '@/services/managed/preferences';
import {
  leaveDeletedPurchaseAccount,
  purchaseCredits,
  purchasesConfigured,
  readStoreProducts,
  restorePurchases,
} from '@/services/managed/purchases';
import { ChoiceGroup } from '@/ui/controls';
import { AppText, Button, Card, Notice, Screen, Stack } from '@/ui/primitives';
import { TextLink } from '@/ui/repartee';

const personalModel = 'personal';
const subscriptionsURL = 'https://apps.apple.com/account/subscriptions';

export default function ServicesScreen() {
  const store = usePreview();
  if (Platform.OS !== 'ios' || !store.localStorage)
    return (
      <Screen>
        <AppText>Credits and provider settings are available in the iPhone app.</AppText>
      </Screen>
    );
  return <DeviceServices />;
}

function DeviceServices() {
  const { activeSession, getSnapshot } = usePreview();
  const sessionOpen = activeSession?.status === 'active' || activeSession?.status === 'paused';
  const [settings, setSettings] = useState<ServicePreferences | null>(null);
  const [session, setSession] = useState<ManagedSession | null>(null);
  const [expired, setExpired] = useState(false);
  const [catalog, setCatalog] = useState<CreditCatalog | null>(null);
  const [balance, setBalance] = useState<CreditBalance | null>(null);
  const [items, setItems] = useState<PurchasesStoreProduct[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deletedAccount, setDeletedAccount] = useState<ManagedSession | null>(null);
  const operation = useRef(false);

  const showError = useCallback((cause: unknown) => {
    if (cause instanceof ManagedServiceError && cause.status === 401) {
      setExpired(true);
      setBalance(null);
    }
    setError(
      cause instanceof ManagedServiceError
        ? cause.message
        : 'Could not complete this action. Try again.',
    );
  }, []);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const [preferences, account] = await Promise.all([readServices(), readSession()]);
      if (signal?.aborted) return;
      setSettings(preferences);
      setSession(account);
      if (!managedBaseURL) return;
      const [options, credits] = await Promise.allSettled([
        readCatalog(signal),
        account ? readBalance(account, signal) : null,
      ]);
      if (signal?.aborted) return;
      if (credits.status === 'fulfilled') {
        setExpired(false);
        setBalance(credits.value);
      } else {
        showError(credits.reason);
      }
      if (options.status === 'rejected') {
        showError(options.reason);
        return;
      }
      setCatalog(options.value);
      if (account && credits.status === 'fulfilled') {
        try {
          const products = await readStoreProducts(account, options.value.products);
          if (!signal?.aborted) setItems(products);
        } catch {
          if (!signal?.aborted) setError('Could not load App Store products. Try refreshing.');
        }
      } else {
        setItems([]);
      }
    },
    [showError],
  );

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      void refresh(controller.signal).catch((cause) => {
        if (!controller.signal.aborted) showError(cause);
      });
      const listener = AppState.addEventListener('change', (state) => {
        if (state !== 'active' || operation.current) return;
        void readSession()
          .then(async (account) => {
            if (!account || controller.signal.aborted) return;
            const balance = await readBalance(account, controller.signal);
            if (!controller.signal.aborted && !operation.current) {
              setExpired(false);
              setBalance(balance);
            }
          })
          .catch((cause) => {
            if (!controller.signal.aborted) showError(cause);
          });
      });
      return () => {
        controller.abort();
        listener.remove();
      };
    }, [refresh, showError]),
  );

  async function perform(action: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      showError(cause);
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  function changeModel(model: ServicePreferences['model']) {
    if (!settings) return;
    const active = getSnapshot().activeSession;
    if (active?.status === 'active' || active?.status === 'paused' || foregroundInUse()) {
      setError(
        active?.status === 'active' || active?.status === 'paused'
          ? 'End the current conversation before changing providers.'
          : foregroundBusyMessage,
      );
      return;
    }
    void perform(async () => {
      const next = { ...(await readServices()), model };
      await saveServices(next);
      setSettings(next);
    });
  }

  const signedIn = session && !expired;
  const creditText = (amount: number) => `${amount} ${amount === 1 ? 'credit' : 'credits'}`;
  const modelOptions = catalog?.models ?? [];
  const currentModel = modelOptions.some((item) => item.id === settings?.model)
    ? null
    : settings?.model;

  async function buy(item: PurchasesStoreProduct, credits: number) {
    if (!session) return;
    const before = await readBalance(session);
    if (!(await purchaseCredits(session, item))) return;
    setNotice('Purchase received. Credits appear after App Store confirmation.');
    for (let attempt = 0; attempt < 4; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const latest = await readBalance(session);
      setBalance(latest);
      if (latest.total >= before.total + credits) {
        setNotice('Your credits are available.');
        break;
      }
    }
  }

  async function finishAccountDeletion(account: ManagedSession) {
    const results = await Promise.allSettled([
      clearSession(),
      disableManagedServices(),
      leaveDeletedPurchaseAccount(account),
    ]);
    setSession(null);
    setBalance(null);
    setItems([]);
    if (results.some((result) => result.status === 'rejected')) {
      setNotice('Your account was deleted. Finish removing its settings from this iPhone.');
      return;
    }
    setDeletedAccount(null);
    setSettings(await readServices());
    setNotice('Your Dialent account was deleted. Your library is still on this iPhone.');
  }

  function confirmDeletion(account: ManagedSession) {
    Alert.alert(
      'Delete your Dialent account?',
      'This permanently removes your Dialent account and unused credits. Your agents, conversations, and personal provider keys stay on this iPhone. Apple subscriptions can keep renewing until you cancel them in App Store settings.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Manage subscriptions',
          onPress: () => void perform(() => Linking.openURL(subscriptionsURL)),
        },
        {
          text: 'Delete with Apple',
          style: 'destructive',
          onPress: () =>
            void perform(async () => {
              const current = getSnapshot().activeSession;
              if (
                current?.status === 'active' ||
                current?.status === 'paused' ||
                foregroundInUse()
              ) {
                setError(
                  'End the current conversation or finish your current AI request before deleting your account.',
                );
                return;
              }
              try {
                if (!(await deleteAccount(account))) return;
              } catch (cause) {
                setError(
                  cause instanceof Error ? cause.message : 'Could not confirm account deletion.',
                );
                return;
              }
              setDeletedAccount(account);
              await finishAccountDeletion(account);
            }),
        },
      ],
    );
  }

  return (
    <Screen>
      <AppText kind="title">Credits & providers</AppText>
      {error && <Notice title="Dialent services">{error}</Notice>}
      {notice && <Notice title="Dialent services">{notice}</Notice>}
      {managedBaseURL && (
        <Card>
          <Stack>
            <AppText kind="heading">
              {balance ? creditText(balance.total) + ' available' : 'Dialent credits'}
            </AppText>
            {balance ? (
              <AppText muted>
                {balance.subscription} subscription · {balance.refill} refill
                {balance.starter ? ` · ${balance.starter} starter` : ''}
              </AppText>
            ) : (
              <AppText muted>Sign in to buy credits and use Dialent’s AI and cloud speech.</AppText>
            )}
            {deletedAccount ? (
              <Button
                label="Finish removing account settings"
                busy={busy}
                onPress={() => void perform(() => finishAccountDeletion(deletedAccount))}
              />
            ) : signedIn && session ? (
              <>
                {catalog?.products.map((product) => {
                  const item = items.find(({ identifier }) => identifier === product.id);
                  if (!item) return null;
                  return (
                    <Button
                      key={product.id}
                      variant="secondary"
                      disabled={busy}
                      label={`${creditText(product.credits)} · ${item.priceString}${product.kind === 'subscription' ? ` / ${periodLabel(item.subscriptionPeriod)}` : ' one-time'}`}
                      onPress={() => void perform(() => buy(item, product.credits))}
                    />
                  );
                })}
                {catalog?.products.length ? (
                  <AppText kind="caption" muted>
                    Subscriptions add credits each billing period. Unused credits carry over.
                  </AppText>
                ) : null}
                {Boolean(catalog?.products.length) && items.length === 0 && (
                  <AppText kind="caption" muted>
                    App Store products are currently unavailable.
                  </AppText>
                )}
                <Button
                  variant="secondary"
                  label="Refresh balance"
                  disabled={busy}
                  onPress={() => void perform(() => refresh())}
                />
                {purchasesConfigured && Boolean(catalog?.products.length) && (
                  <>
                    <Button
                      variant="secondary"
                      label="Restore purchases"
                      disabled={busy}
                      onPress={() =>
                        void perform(async () => {
                          await restorePurchases(session);
                          setBalance(await readBalance(session));
                          setNotice(
                            'App Store restore finished. Any newly confirmed credits may take a moment to appear.',
                          );
                        })
                      }
                    />
                    <Button
                      variant="secondary"
                      label="Manage App Store subscriptions"
                      disabled={busy}
                      onPress={() => void perform(() => Linking.openURL(subscriptionsURL))}
                    />
                  </>
                )}
                <Button
                  variant="secondary"
                  label="Sign out"
                  disabled={busy || sessionOpen}
                  onPress={() =>
                    void perform(async () => {
                      try {
                        await signOut();
                      } finally {
                        await refresh();
                      }
                    })
                  }
                />
              </>
            ) : (
              <Button
                label="Sign in with Apple"
                busy={busy}
                onPress={() =>
                  void perform(async () => {
                    if (await signIn()) await refresh();
                  })
                }
              />
            )}
            {session && !deletedAccount && !sessionOpen && !busy && (
              <TextLink
                label="Delete Dialent account…"
                danger
                onPress={() => confirmDeletion(session)}
              />
            )}
          </Stack>
        </Card>
      )}
      {settings && (modelOptions.length > 0 || currentModel) && (
        <Stack>
          <AppText kind="heading">AI model</AppText>
          <AppText muted>
            Dialent models send your conversation text to OpenRouter. Choose your own connection to
            use the endpoint saved under AI connection.
          </AppText>
          <ChoiceGroup
            label="AI model"
            value={settings.model ?? personalModel}
            disabled={busy}
            options={[
              { value: personalModel, label: 'My AI connection' },
              ...modelOptions.map((item) => ({
                value: item.id,
                label: item.label,
                description: `${creditText(item.credits)} per model request`,
                disabled: !signedIn,
              })),
              ...(currentModel
                ? [
                    {
                      value: currentModel,
                      label: currentModel,
                      description: 'Currently unavailable',
                      disabled: true,
                    },
                  ]
                : []),
            ]}
            onChange={(value) => changeModel(value === personalModel ? null : value)}
          />
        </Stack>
      )}
      {!settings && (
        <Button
          variant="secondary"
          label="Load provider settings"
          busy={busy}
          onPress={() => void perform(() => refresh())}
        />
      )}
    </Screen>
  );
}

function periodLabel(value: string | null) {
  const match = /^P(\d+)([DWMY])$/.exec(value ?? '');
  if (!match) return 'billing period';
  const unit = { D: 'day', W: 'week', M: 'month', Y: 'year' }[match[2] as 'D' | 'W' | 'M' | 'Y'];
  return match[1] === '1' ? unit : `${match[1]} ${unit}s`;
}
