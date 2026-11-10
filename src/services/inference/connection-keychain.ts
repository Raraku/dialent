import { deviceConnectionMetadata } from '@/services/storage/device-store';
import { createSavedConnectionStore } from './saved-connection';

const item = 'repartee.connection.v1';
const keychainService = 'app.repartee.endpoint';

function entry(slot: 'legacy' | 'a' | 'b') {
  return slot === 'legacy' ? item : `repartee.connection.key.${slot}`;
}

export const savedConnection = createSavedConnectionStore(
  {
    async read(slot) {
      const store = await import('expo-secure-store');
      return store.getItemAsync(entry(slot), { keychainService });
    },
    async write(slot, value) {
      const store = await import('expo-secure-store');
      await store.setItemAsync(entry(slot), value, {
        keychainService,
        keychainAccessible: store.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    },
    async clear(slot) {
      const store = await import('expo-secure-store');
      await store.deleteItemAsync(entry(slot), { keychainService });
    },
  },
  {
    read: () => deviceConnectionMetadata().read(),
    write: (value) => deviceConnectionMetadata().write(value),
  },
);
