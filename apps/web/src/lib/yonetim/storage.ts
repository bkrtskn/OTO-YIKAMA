/**
 * Kalıcı depolama: tarayıcının IndexedDB'si (localStorage'a göre çok daha büyük
 * kapasite). IndexedDB yoksa localStorage'a düşer.
 */
import type { YState } from './model';

const DB_NAME = 'kuzhan-yonetim';
const STORE = 'kv';
const KEY = 'state';
const LS_KEY = 'kuzhan-yonetim-state';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function hasIdb() {
  try {
    return typeof indexedDB !== 'undefined';
  } catch {
    return false;
  }
}

export async function loadState(): Promise<YState | null> {
  if (hasIdb()) {
    try {
      const db = await openDb();
      const value = await new Promise<YState | undefined>((resolve, reject) => {
        const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
        req.onsuccess = () => resolve(req.result as YState | undefined);
        req.onerror = () => reject(req.error);
      });
      db.close();
      return value ?? null;
    } catch {
      /* localStorage'a düş */
    }
  }
  const raw = localStorage.getItem(LS_KEY);
  return raw ? (JSON.parse(raw) as YState) : null;
}

export async function saveState(state: YState): Promise<void> {
  if (hasIdb()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(state, KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      db.close();
      return;
    } catch {
      /* localStorage'a düş */
    }
  }
  localStorage.setItem(LS_KEY, JSON.stringify(state));
}

/** Tarayıcıdan verinin kendiliğinden silinmemesini ister (destekleyen tarayıcılarda) */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
