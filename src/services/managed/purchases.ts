import type { PurchasesStoreProduct } from 'react-native-purchases';
import type { CreditProduct, ManagedSession } from './client';

const publicKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY?.trim();
export const purchasesConfigured = Boolean(publicKey);
let configuredAccount: string | undefined;

async function purchases(session: ManagedSession) {
  if (!publicKey) throw new Error('App Store purchases are unavailable in this build.');
  const { default: sdk } = await import('react-native-purchases');
  if (!(await sdk.isConfigured())) {
    sdk.configure({ apiKey: publicKey, appUserID: session.account_id });
    configuredAccount = session.account_id;
  } else if (configuredAccount !== session.account_id) {
    await sdk.logIn(session.account_id);
    configuredAccount = session.account_id;
  }
  return sdk;
}

export async function readStoreProducts(session: ManagedSession, products: CreditProduct[]) {
  if (!purchasesConfigured || products.length === 0) return [];
  const sdk = await purchases(session);
  const subscriptions = products.filter((p) => p.kind === 'subscription').map((p) => p.id);
  const refills = products.filter((p) => p.kind === 'refill').map((p) => p.id);
  const results = await Promise.all([
    subscriptions.length ? sdk.getProducts(subscriptions, sdk.PRODUCT_CATEGORY.SUBSCRIPTION) : [],
    refills.length ? sdk.getProducts(refills, sdk.PRODUCT_CATEGORY.NON_SUBSCRIPTION) : [],
  ]);
  return results.flat();
}

export async function purchaseCredits(session: ManagedSession, product: PurchasesStoreProduct) {
  const sdk = await purchases(session);
  try {
    await sdk.purchaseStoreProduct(product);
    return true;
  } catch (error) {
    if (error && typeof error === 'object' && 'userCancelled' in error && error.userCancelled)
      return false;
    throw error;
  }
}

export async function restorePurchases(session: ManagedSession) {
  const sdk = await purchases(session);
  await sdk.restorePurchases();
}

export async function leaveDeletedPurchaseAccount(session: ManagedSession) {
  if (configuredAccount !== session.account_id) return;
  const { default: sdk } = await import('react-native-purchases');
  await sdk.logOut();
  configuredAccount = undefined;
}
