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
