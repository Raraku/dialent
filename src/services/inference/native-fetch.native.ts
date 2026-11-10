import { requireOptionalNativeModule } from 'expo';
import { fetch } from 'expo/fetch';
import { ProviderFailure, type FetchTransport } from './openai-compatible';

const privacy = requireOptionalNativeModule<{ privateTransportReady?: () => boolean }>(
  'ReparteeStorage',
);

export const nativeFetch: FetchTransport = (url, init) => {
  if (privacy?.privateTransportReady?.() !== true)
    throw new ProviderFailure('private_transport_unavailable');
  return fetch(url, init);
};
