import type { PreviewStore } from '@/preview/model';
import type { ConnectionMetadataStore } from '@/services/inference/saved-connection';
import type { createFirecrawlPermission } from './endpoint-metadata';

export function openDeviceStore(): PreviewStore | null {
  return null;
}

export function deviceConnectionMetadata(): ConnectionMetadataStore {
  throw new Error('Endpoint metadata storage is unavailable.');
}

export function deviceFirecrawlPermission(): ReturnType<typeof createFirecrawlPermission> {
  throw new Error('Web search settings are unavailable.');
}
