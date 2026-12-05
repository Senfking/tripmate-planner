// Receipt photos for expenses that are waiting to sync. The outbox itself
// lives in localStorage (small JSON); photos are too big for that, so they go
// to IndexedDB, keyed by the expense id. A copy is also kept in memory for the
// current session, so an expense can still upload its photo straight away if
// IndexedDB is unavailable (e.g. some private-browsing modes).

const DB_NAME = "junto-outbox";
const DB_VERSION = 1;
const STORE = "receipts";

const memory = new Map<string, Blob>();

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  const db = await openDB();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = run(t.objectStore(STORE));
      t.oncomplete = () => resolve(req ? (req.result as T) : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

/** Stores the photo. Returns false if it only made it into memory (it would
 *  be lost if the app is closed before the expense syncs). */
export async function putReceipt(id: string, blob: Blob): Promise<boolean> {
  memory.set(id, blob);
  try {
    await tx("readwrite", (s) => s.put(blob, id));
    return true;
  } catch {
    return false;
  }
}

export async function getReceipt(id: string): Promise<Blob | null> {
  const inMemory = memory.get(id);
  if (inMemory) return inMemory;
  try {
    return ((await tx<Blob>("readonly", (s) => s.get(id))) as Blob | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function deleteReceipt(id: string): Promise<void> {
  memory.delete(id);
  try {
    await tx("readwrite", (s) => s.delete(id));
  } catch {
    // Nothing to clean up, or storage unavailable.
  }
}
