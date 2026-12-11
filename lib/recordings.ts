/* Practice recordings stay on this device.

   The therapist wants to hear how the voice is changing, so a finished practice
   turn keeps its audio: the last dozen clips, in this browser's own database.
   Nothing is uploaded, sent, or shared with anyone. The Therapist view hides the
   whole section unless the recordings toggle is on, and that toggle starts off.

   IndexedDB rather than localStorage because these are audio blobs; the store is
   capped so a long session cannot fill the device. */

export type Clip = { id: string; ts: number; src: string; ms: number; blob: Blob };

const DB = "toto-voice";
const STORE = "clips";
const MAX_CLIPS = 12;
const MAX_BYTES = 8 * 1024 * 1024;

function openDb(): Promise<IDBDatabase> {
  const open = (version?: number) => new Promise<IDBDatabase>((res, rej) => {
    const r = version ? indexedDB.open(DB, version) : indexedDB.open(DB);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: "id" });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  /* A database that already exists at this version without the store would never
     fire the upgrade path again, so bump the version once if it is missing. */
  return open().then((db) => {
    if (db.objectStoreNames.contains(STORE)) return db;
    const v = db.version;
    db.close();
    return open(v + 1);
  });
}

function all(db: IDBDatabase): Promise<Clip[]> {
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    t.onsuccess = () => res((t.result as Clip[]) || []);
    t.onerror = () => rej(t.error);
  });
}

/** Newest first. Empty when the browser has no database or nothing saved yet. */
export async function listClips(): Promise<Clip[]> {
  if (typeof indexedDB === "undefined") return [];
  try {
    const db = await openDb();
    const rows = await all(db);
    db.close();
    return rows.sort((a, b) => b.ts - a.ts);
  } catch { return []; }
}

/** Keep one finished practice turn, then trim to the newest clips. */
export async function keepClip(src: string, rec: { blob: Blob; durMs: number }): Promise<void> {
  if (typeof indexedDB === "undefined" || !rec || !rec.blob || !rec.blob.size) return;
  if (rec.blob.size > MAX_BYTES) return;
  try {
    const db = await openDb();
    const clip: Clip = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, ts: Date.now(), src, ms: rec.durMs || 0, blob: rec.blob };
    await new Promise<void>((res, rej) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(clip);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    const rows = (await all(db)).sort((a, b) => b.ts - a.ts);
    const extra = rows.slice(MAX_CLIPS);
    if (extra.length) {
      await new Promise<void>((res) => {
        const tx = db.transaction(STORE, "readwrite");
        const st = tx.objectStore(STORE);
        extra.forEach((c) => st.delete(c.id));
        tx.oncomplete = () => res();
        tx.onerror = () => res();
      });
    }
    db.close();
  } catch { /* a device that refuses storage keeps the session working */ }
}

export async function deleteAllClips(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openDb();
    await new Promise<void>((res) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => res();
      tx.onerror = () => res();
    });
    db.close();
  } catch { /* nothing to delete */ }
}
