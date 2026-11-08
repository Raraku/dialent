import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react';
import { createPreviewStore, type PreviewStore } from './model';

const PreviewContext = createContext<PreviewStore | null>(null);
export function PreviewProvider({ children }: PropsWithChildren) {
  const [store] = useState(createPreviewStore);
  return <PreviewContext.Provider value={store}>{children}</PreviewContext.Provider>;
}
export function usePreview() {
  const store = useContext(PreviewContext);
  if (!store) throw new Error('PreviewProvider is required.');
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return { ...snapshot, ...store };
}
