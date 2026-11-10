import type { PreviewStore } from '@/preview/model';
import type { ConnectionMetadataStore } from '@/services/inference/saved-connection';

export function openDeviceStore(): PreviewStore | null {
  return null;
}

export function deviceConnectionMetadata(): ConnectionMetadataStore {
  throw new Error('Endpoint metadata storage is unavailable.');
}
