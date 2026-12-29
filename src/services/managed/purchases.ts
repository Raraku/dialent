import type { PurchasesStoreProduct } from 'react-native-purchases';
import { readSession, type CreditProduct, type ManagedSession } from './client';

const publicKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY?.trim();
export const purchasesConfigured = Boolean(publicKey);
// RevenueCat has a single active identity. Don't let a returning screen switch
// it while StoreKit is processing another screen's purchase or restore.
let billingQueue = Promise.resolve();

function withBilling<T>(action: () => Promise<T>) {
  const operation = billingQueue.then(action);
  billingQueue = operation.then(
    () => undefined,
    () => undefined,
  );
  return operation;
}

async function purchases(session: ManagedSession) {
  if (!publicKey) throw new Error('App Store purchases are unavailable in this build.');
  const { default: sdk } = await import('react-native-purchases');
  if ((await readSession())?.token !== session.token)
    throw new Error('Your credit account changed. Refresh and try again.');
  if (!(await sdk.isConfigured())) {
    sdk.configure({ apiKey: publicKey, appUserID: session.account_id });
  } else if ((await sdk.getAppUserID()) !== session.account_id) {
    await sdk.logIn(session.account_id);
  }
  if ((await sdk.getAppUserID()) !== session.account_id)
    throw new Error('Could not connect this credit account.');
  return sdk;
}

export async function readStoreProducts(session: ManagedSession, products: CreditProduct[]) {
  if (!purchasesConfigured || products.length === 0) return [];
  const sdk = await withBilling(() => purchases(session));
  const subscriptions = products.filter((p) => p.kind === 'subscription').map((p) => p.id);
  const refills = products.filter((p) => p.kind === 'refill').map((p) => p.id);
  const results = await Promise.all([
    subscriptions.length ? sdk.getProducts(subscriptions, sdk.PRODUCT_CATEGORY.SUBSCRIPTION) : [],
    refills.length ? sdk.getProducts(refills, sdk.PRODUCT_CATEGORY.NON_SUBSCRIPTION) : [],
  ]);
  return results.flat();
}

export async function purchaseCredits(session: ManagedSession, product: PurchasesStoreProduct) {
  try {
    await withBilling(async () => (await purchases(session)).purchaseStoreProduct(product));
    return true;
  } catch (error) {
    if (error && typeof error === 'object' && 'userCancelled' in error && error.userCancelled)
      return false;
    throw error;
  }
}

export async function restorePurchases(session: ManagedSession) {
  await withBilling(async () => (await purchases(session)).restorePurchases());
}

export async function leaveDeletedPurchaseAccount(session: ManagedSession) {
  if (!publicKey) return;
  await withBilling(async () => {
    const { default: sdk } = await import('react-native-purchases');
    if ((await sdk.isConfigured()) && (await sdk.getAppUserID()) === session.account_id)
      await sdk.logOut();
  });
}
