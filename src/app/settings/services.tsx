import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, AppState, Linking, Platform } from 'react-native';
import type { PurchasesStoreProduct } from 'react-native-purchases';
import { usePreview } from '@/preview/store';
import { foregroundBusyMessage, foregroundInUse } from '@/services/foreground';
import {
  ManagedServiceError,
  clearSession,
  deleteAccount,
  getManagedBaseURL,
  managedServicesConfigured,
  readBalance,
  readCatalog,
  readSession,
  signIn,
  signOut,
  startGuest,
  usesSandboxCredits,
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
import { ChoiceGroup, ToggleRow } from '@/ui/controls';
import { PolicyLinks } from '@/ui/policy-links';
import { AppText, Button, Card, Notice, Screen, Stack } from '@/ui/primitives';
import { TextLink } from '@/ui/repartee';

const sharingDetail =
  'Dialent sends your goal, brief, relevant notes, attachment excerpts and conversation text through OpenRouter to the selected model provider for drafts, replies and recaps. This does not enable cloud speech.';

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
  const navigation = useNavigation();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const setup = from === 'draft' || from === 'practice';
  const [choice, setChoice] = useState<string>();
  const [loading, setLoading] = useState(true);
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
  const balanceRequest = useRef(0);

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
      // Only an explicit retry may prompt StoreKit to refresh the app transaction.
      if (!signal) await getManagedBaseURL(true);
      const [preferences, account] = await Promise.all([readServices(), readSession()]);
      if (signal?.aborted) return;
      setSettings(preferences);
      setSession(account);
      setItems([]);
      setBalance(null);
      if (!managedServicesConfigured) return;
      const [options, credits] = await Promise.allSettled([
        readCatalog(signal),
        account ? readBalance(account, signal) : null,
      ]);
      if (signal?.aborted) return;
      if (credits.status === 'fulfilled') {
        setExpired(false);
        setBalance(credits.value);
      } else {
        setBalance(null);
        showError(credits.reason);
      }
      if (options.status === 'rejected') {
        setCatalog(null);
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
      setLoading(true);
      void refresh(controller.signal)
        .catch((cause) => {
          if (!controller.signal.aborted) showError(cause);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
      const listener = AppState.addEventListener('change', (state) => {
        if (state !== 'active' || operation.current) return;
        // A background check for the old guest can return 401 after linking.
        const request = ++balanceRequest.current;
        const isCurrent = () => !controller.signal.aborted && request === balanceRequest.current;
        void readSession()
          .then(async (account) => {
            if (!account || !isCurrent()) return;
            const balance = await readBalance(account, controller.signal);
            if (isCurrent()) {
              setExpired(false);
              setBalance(balance);
            }
          })
          .catch((cause) => {
            if (isCurrent()) showError(cause);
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
    balanceRequest.current++;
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

  function changeModel(model: ServicePreferences['model'], allow = Boolean(model)) {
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
      const next = { ...(await readServices()), model, managedTextSharingAllowed: allow };
      await saveServices(next);
      setSettings(next);
      if (setup && navigation.isFocused()) {
        if (router.canGoBack()) router.back();
        else router.replace('/');
      }
    });
  }

  const hasAccess = session && !expired;
  const creditText = (amount: number) => `${amount} ${amount === 1 ? 'credit' : 'credits'}`;
  const modelOptions = catalog?.models ?? [];
  const selected =
    modelOptions.find(({ id }) => id === (choice ?? settings?.model)) ??
    [...modelOptions].sort((a, b) => a.credits - b.credits)[0];
  const enough = selected && balance && balance.total >= selected.credits;
  const currentModel = modelOptions.some((item) => item.id === settings?.model)
    ? null
    : settings?.model;

  function connectApple() {
    void perform(async () => {
      try {
        const linked = await signIn();
        if (!linked) {
          setNotice(
            session?.guest
              ? 'Sign-in cancelled. Your guest credits are unchanged.'
              : 'Sign-in cancelled.',
          );
          return;
        }
        if (session?.guest) setNotice('Your guest balance is now linked to your Apple account.');
      } catch {
        setError(
          session?.guest
            ? 'Could not confirm the link. Try signing in again with the same Apple account.'
            : 'Could not sign in with Apple. Try again.',
        );
        return;
      }
      await refresh();
    });
  }

  async function buy(item: PurchasesStoreProduct, credits: number) {
    if (!session) return;
    const before = await readBalance(session);
    if (!(await purchaseCredits(session, item))) {
      setNotice('Purchase cancelled. Your balance has not changed.');
      return;
    }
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
    setNotice(
      account.guest
        ? 'Your guest account was deleted. Your library is still on this iPhone.'
        : 'Your Dialent account was deleted. Your library is still on this iPhone.',
    );
  }

  function confirmDeletion(account: ManagedSession) {
    Alert.alert(
      account.guest ? 'Delete your guest account?' : 'Delete your Dialent account?',
      'This permanently removes this account and unused credits. Your agents, conversations, and personal provider keys stay on this iPhone. Apple subscriptions can keep renewing until you cancel them in App Store settings.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Manage subscriptions',
          onPress: () => void perform(() => Linking.openURL(subscriptionsURL)),
        },
        {
          text: account.guest ? 'Delete guest account' : 'Delete with Apple',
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
      <AppText kind="title">{setup ? 'Use Dialent' : 'Credits & providers'}</AppText>
      {setup && (
        <Stack>
          <AppText muted>
            Each draft, reply and recap costs credits. A conversation uses several requests.
          </AppText>
          {selected && (!hasAccess || modelOptions.length === 1) && (
            <AppText kind="label">
              {selected.label} · {creditText(selected.credits)} per request
            </AppText>
          )}
          <TextLink
            label="Connect my own provider instead"
            onPress={() =>
              router.replace({ pathname: '/connection', params: { from, personal: '1' } })
            }
          />
        </Stack>
      )}
      {loading && (
        <AppText accessibilityLiveRegion="polite" muted>
          Checking Dialent services…
        </AppText>
      )}
      {error && <Notice title="Dialent services">{error}</Notice>}
      {notice && <Notice title="Dialent services">{notice}</Notice>}
      {managedServicesConfigured &&
        !loading &&
        ((setup && !selected) || (!setup && !session && !catalog)) && (
          <Stack>
            <AppText muted>Dialent models are unavailable right now.</AppText>
            <Button
              variant="secondary"
              label="Check again"
              busy={busy}
              onPress={() => void perform(() => refresh())}
            />
          </Stack>
        )}
      {managedServicesConfigured && !loading && (
        <Card>
          <Stack>
            <AppText kind="heading">
              {balance ? creditText(balance.total) + ' available' : 'Dialent credits'}
            </AppText>
            {usesSandboxCredits() && <AppText muted>Sandbox purchases use test credits.</AppText>}
            {balance ? (
              <AppText muted>
                {balance.subscription} subscription · {balance.refill} refill
                {balance.starter ? ` · ${balance.starter} starter` : ''}
              </AppText>
            ) : session && !deletedAccount ? (
              <AppText muted>
                {expired
                  ? 'Sign in again with the same Apple account to access your linked balance.'
                  : 'Refresh to check your balance.'}
              </AppText>
            ) : null}
            {!deletedAccount && (!session || session.guest || expired) && (
              <Stack>
                {!session && catalog?.guest_credits && (
                  <>
                    <AppText muted>
                      Buy and use credits on this iPhone without signing in. You can link them to an
                      Apple account later.
                    </AppText>
                    <Button
                      label="Continue as guest"
                      busy={busy}
                      onPress={() =>
                        void perform(async () => {
                          await startGuest();
                          await refresh();
                        })
                      }
                    />
                  </>
                )}
                {session?.guest && !expired && (
                  <AppText kind="caption" muted>
                    Guest credits are tied to this iPhone. Sign in to add them to your Apple-linked
                    balance and keep access if you reinstall or switch devices.
                  </AppText>
                )}
                <Button
                  label="Sign in with Apple"
                  variant={
                    expired || (!session && !catalog?.guest_credits) ? 'primary' : 'secondary'
                  }
                  disabled={busy}
                  onPress={connectApple}
                />
              </Stack>
            )}
            {deletedAccount ? (
              <Button
                label="Finish removing account settings"
                busy={busy}
                onPress={() => void perform(() => finishAccountDeletion(deletedAccount))}
              />
            ) : hasAccess && session ? (
              <>
                {setup && selected && (
                  <Stack>
                    {modelOptions.length > 1 && (
                      <ChoiceGroup
                        label="AI model"
                        value={selected.id}
                        disabled={busy}
                        options={modelOptions.map((item) => ({
                          value: item.id,
                          label: item.label,
                          description: creditText(item.credits) + ' per request',
                        }))}
                        onChange={setChoice}
                      />
                    )}
                    {balance && !enough && (
                      <AppText muted>
                        You need {creditText(selected.credits - balance.total)} more for one
                        request.{' '}
                        {items.length
                          ? 'Refill below or use your own provider.'
                          : 'You can refresh your balance or use your own provider.'}
                      </AppText>
                    )}
                    {enough && (
                      <>
                        <AppText muted>{sharingDetail}</AppText>
                        <Button
                          label="Allow text sharing and continue"
                          disabled={busy || !settings}
                          onPress={() => changeModel(selected.id)}
                        />
                        <AppText kind="caption" muted>
                          You can pause sharing in Credits & providers. Continuing won’t send a
                          request.
                        </AppText>
                      </>
                    )}
                  </Stack>
                )}
                {(!setup || (selected && balance && !enough)) && (
                  <>
                    {catalog?.products.map((product) => {
                      const item = items.find(({ identifier }) => identifier === product.id);
                      if (!item) return null;
                      if (product.kind === 'subscription') {
                        const period = periodLabel(item.subscriptionPeriod);
                        return (
                          <Stack key={product.id}>
                            <AppText kind="subheading">{item.title}</AppText>
                            {period && item.priceString ? (
                              <>
                                <AppText>
                                  {creditText(product.credits)} every {period} for{' '}
                                  {item.priceString}.
                                </AppText>
                                <AppText kind="caption" muted>
                                  Renews automatically unless canceled in your Apple Account
                                  subscriptions. Unused credits carry over.
                                </AppText>
                                <PolicyLinks />
                                <Button
                                  variant="secondary"
                                  disabled={busy}
                                  label={`Subscribe for ${item.priceString} / ${period}`}
                                  onPress={() => void perform(() => buy(item, product.credits))}
                                />
                              </>
                            ) : (
                              <AppText muted>
                                Subscription details are unavailable. Try refreshing.
                              </AppText>
                            )}
                          </Stack>
                        );
                      }
                      return (
                        <Button
                          key={product.id}
                          variant="secondary"
                          disabled={busy}
                          label={`${creditText(product.credits)} · ${item.priceString} one-time`}
                          onPress={() => void perform(() => buy(item, product.credits))}
                        />
                      );
                    })}
                    {(setup || Boolean(catalog?.products.length)) && items.length === 0 && (
                      <AppText kind="caption" muted>
                        App Store products are currently unavailable.
                      </AppText>
                    )}
                  </>
                )}
                <Button
                  variant="secondary"
                  label="Refresh balance"
                  disabled={busy}
                  onPress={() => void perform(() => refresh())}
                />
                {(!setup || !enough) &&
                  purchasesConfigured &&
                  Boolean(catalog?.products.length) && (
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
                              session.guest
                                ? 'Restore finished. To access a balance linked to Apple, sign in with that account. Restoring does not recreate spent credits.'
                                : 'App Store restore finished. Any newly confirmed credits may take a moment to appear.',
                            );
                          })
                        }
                      />
                      {!setup && (
                        <Button
                          variant="secondary"
                          label="Manage App Store subscriptions"
                          disabled={busy}
                          onPress={() => void perform(() => Linking.openURL(subscriptionsURL))}
                        />
                      )}
                    </>
                  )}
              </>
            ) : null}
            {(!setup || expired) && session && !session.guest && !deletedAccount && (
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
            )}
            {!setup && session && !deletedAccount && !sessionOpen && !busy && (
              <TextLink
                label={session.guest ? 'Delete guest account…' : 'Delete Dialent account…'}
                danger
                onPress={() => confirmDeletion(session)}
              />
            )}
          </Stack>
        </Card>
      )}
      {!setup && settings && (modelOptions.length > 0 || currentModel) && (
        <Stack>
          <AppText kind="heading">AI model</AppText>
          <AppText muted>
            {sharingDetail} Choose My AI connection to use your saved personal endpoint.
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
                disabled: !hasAccess,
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
            onChange={(value) => {
              if (value === personalModel) changeModel(null);
              else
                Alert.alert('Allow text sharing?', sharingDetail, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Allow and use model', onPress: () => changeModel(value) },
                ]);
            }}
          />
          {settings.model && (
            <ToggleRow
              label="Share text with Dialent and OpenRouter"
              detail={
                settings.managedTextSharingAllowed
                  ? 'Turn off to pause AI requests without losing your model selection.'
                  : 'Sharing is paused. Turn on to use this model.'
              }
              value={settings.managedTextSharingAllowed}
              disabled={busy || sessionOpen || (!settings.managedTextSharingAllowed && !hasAccess)}
              onChange={(allowed) => changeModel(settings.model, allowed)}
            />
          )}
        </Stack>
      )}
      {!loading && !settings && (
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
  const match = /^P([1-9]\d*)([DWMY])$/.exec(value ?? '');
  if (!match) return null;
  const unit = { D: 'day', W: 'week', M: 'month', Y: 'year' }[match[2] as 'D' | 'W' | 'M' | 'Y'];
  return match[1] === '1' ? unit : `${match[1]} ${unit}s`;
}
