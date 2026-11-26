import { requireNativeModule } from 'expo';
import { openDatabaseSync } from 'expo-sqlite';
import type { PreviewStore } from '@/preview/model';
import { openLocalLibrary } from './library';
import { createConnectionMetadata, createFirecrawlPermission } from './endpoint-metadata';
import type { ConnectionMetadataStore } from '@/services/inference/saved-connection';

let store: PreviewStore | undefined;
let connection: ConnectionMetadataStore | undefined;
let searchPermission: ReturnType<typeof createFirecrawlPermission> | undefined;

export function openDeviceStore(): PreviewStore {
  if (store) return store;
  const directory = requireNativeModule<{ databaseDirectory(): string }>(
    'ReparteeStorage',
  ).databaseDirectory();
  const name = __DEV__ ? 'repartee-development.sqlite' : 'repartee.sqlite';
  const db = openDatabaseSync(name, { useNewConnection: true }, directory);
  try {
    store = openLocalLibrary(db);
    connection = createConnectionMetadata(db);
    searchPermission = createFirecrawlPermission(db);
    return store;
  } catch (error) {
    db.closeSync();
    throw error;
  }
}

export function deviceConnectionMetadata(): ConnectionMetadataStore {
  openDeviceStore();
  if (!connection) throw new Error('Endpoint metadata storage is unavailable.');
  return connection;
}

export function deviceFirecrawlPermission(): ReturnType<typeof createFirecrawlPermission> {
  openDeviceStore();
  if (!searchPermission) throw new Error('Web search settings are unavailable.');
  return searchPermission;
}
