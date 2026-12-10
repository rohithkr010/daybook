// Thin IndexedDB wrapper. All writes go through `write`, which applies a list
// of operations in a single transaction so related changes are atomic.

const DB_NAME = 'daybook';
const DB_VERSION = 1;
export const STORES = ['expenses', 'categories', 'habits', 'habitLogs', 'workouts', 'todos', 'meta'];

export function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('This browser doesn’t support IndexedDB storage.'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) {
        if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: s === 'meta' ? 'key' : 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Storage is locked by another open Daybook tab. Close it and reload.'));
  });
}

export function getAll(db, store) {
  return new Promise((resolve, reject) => {
    const r = db.transaction(store).objectStore(store).getAll();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** ops: [{ store, clear?: true, put?: object[], del?: key[] }] */
export function write(db, ops) {
  return new Promise((resolve, reject) => {
    const stores = [...new Set(ops.map((o) => o.store))];
    const t = db.transaction(stores, 'readwrite');
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('The save was interrupted.'));
    for (const o of ops) {
      const os = t.objectStore(o.store);
      if (o.clear) os.clear();
      for (const r of o.put || []) os.put(r);
      for (const k of o.del || []) os.delete(k);
    }
  });
}
