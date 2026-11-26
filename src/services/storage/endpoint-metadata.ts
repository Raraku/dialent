import {
  endpointMetadataSchema,
  type ConnectionMetadataStore,
} from '@/services/inference/saved-connection';
import type { LocalDatabase } from './database';

export function createConnectionMetadata(db: LocalDatabase): ConnectionMetadataStore {
  return {
    read() {
      const row = db.getFirstSync<{ legacy_pending: number; record: string | null }>(
        'SELECT legacy_pending, record FROM endpoint_config WHERE id = 1',
      );
      if (!row) throw new Error('Endpoint metadata was missing.');
      if (row.legacy_pending === 1) return 'legacy';
      return row.record === null ? null : endpointMetadataSchema.parse(JSON.parse(row.record));
    },
    write(value) {
      if (
        value !== null &&
        db.getFirstSync<{ reset_pending: number }>(
          'SELECT reset_pending FROM settings WHERE id = 1',
        )?.reset_pending !== 0
      )
        throw new Error('Local reset is pending.');
      const record = value === null ? null : JSON.stringify(endpointMetadataSchema.parse(value));
      db.runSync('UPDATE endpoint_config SET legacy_pending = 0, record = ? WHERE id = 1', record);
    },
  };
}

export function createFirecrawlPermission(db: LocalDatabase) {
  function readSettings() {
    const row = db.getFirstSync<{ reset_pending: number; firecrawl_enabled: number }>(
      'SELECT reset_pending, firecrawl_enabled FROM settings WHERE id = 1',
    );
    if (!row) throw new Error('Web search settings were missing.');
    return row;
  }

  return {
    read() {
      const row = readSettings();
      return row.reset_pending === 0 && row.firecrawl_enabled === 1;
    },
    write(enabled: boolean) {
      if (enabled && readSettings().reset_pending !== 0) throw new Error('Local reset is pending.');
      db.runSync('UPDATE settings SET firecrawl_enabled = ? WHERE id = 1', Number(enabled));
    },
  };
}
