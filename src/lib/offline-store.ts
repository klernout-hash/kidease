/**
 * Small key-value store for the offline queue and last-seen copies
 * (FEATURE_OFFLINE_QUEUE). Native shell: Capacitor Preferences. Web:
 * IndexedDB, with localStorage as a fallback when IndexedDB is blocked.
 * Browser only; every call is a no-op on the server.
 */
import { isNative } from "./native.ts";

const DB = "kidease-offline";
const STORE = "kv";

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") {
        resolve(null);
        return;
      }
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => {
        if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE);
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => resolve(null);
      open.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  if (!db) throw new Error("IndexedDB unavailable");
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function offlineGet(key: string): Promise<string | null> {
  if (typeof window === "undefined") return null;
  try {
    if (isNative()) {
      const { Preferences } = await import("@capacitor/preferences");
      return (await Preferences.get({ key })).value ?? null;
    }
    const value = await withStore<unknown>("readonly", (store) => store.get(key));
    return typeof value === "string" ? value : null;
  } catch {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
}

export async function offlineSet(key: string, value: string): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if (isNative()) {
      const { Preferences } = await import("@capacitor/preferences");
      await Preferences.set({ key, value });
      return;
    }
    await withStore("readwrite", (store) => store.put(value, key));
  } catch {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* storage blocked: the write is sent live or not at all */
    }
  }
}
