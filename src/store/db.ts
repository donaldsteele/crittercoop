import { createStore } from 'idb-keyval';
import type { UseStore } from 'idb-keyval';

let store: UseStore | undefined;

/** The one IndexedDB store holding the save (database `crittercoop`, object store `save`). Throws if IndexedDB is unusable. */
export function saveStore(): UseStore {
  store ??= createStore('crittercoop', 'save');
  return store;
}

/** Drop the cached connection so the next call reopens it. Used by tests. */
export function resetSaveStore(): void {
  store = undefined;
}
