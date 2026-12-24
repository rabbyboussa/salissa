import type { TodayResponse } from './intakes-api';
import type { PublicUser } from '@/features/auth/auth-api';
import type { QueuedEvent } from './local-apply';

/**
 * Stockage local minimal (IndexedDB) : l'écran du jour (aujourd'hui et demain) et la file des actions
 * pas encore envoyées. Rien d'autre : ni historique, ni coordonnées, ni compte.
 * LIMITE : IndexedDB n'est pas chiffrée. Quiconque a accès au téléphone déverrouillé peut lire ces données ;
 * elles sont effacées à la déconnexion.
 */
const DB_NAME = 'salissa-offline';
const DB_VERSION = 1;
const CACHE = 'cache';
const QUEUE = 'queue';

/** Ce qu'il faut pour rouvrir l'application sans réseau : prénom et rôles, rien de plus. */
export type SessionHint = Pick<PublicUser, 'id' | 'firstName' | 'roles'>;

interface Backend {
  getSession(): Promise<SessionHint | undefined>;
  putSession(value: SessionHint): Promise<void>;
  getToday(): Promise<TodayResponse | undefined>;
  putToday(value: TodayResponse): Promise<void>;
  allQueue(): Promise<QueuedEvent[]>;
  addQueue(entry: QueuedEvent): Promise<void>;
  removeQueue(eventIds: string[]): Promise<void>;
  clear(): Promise<void>;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('indexeddb'));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('indexeddb'));
    tx.onabort = () => reject(tx.error ?? new Error('indexeddb'));
  });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      db.createObjectStore(CACHE);
      db.createObjectStore(QUEUE, { keyPath: 'event.eventId', autoIncrement: false });
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error('indexeddb'));
  });
}

function indexedDbBackend(): Backend {
  let db: Promise<IDBDatabase> | undefined;
  const get = () => (db ??= openDb());
  return {
    async getSession() {
      const tx = (await get()).transaction(CACHE, 'readonly');
      return (await request(tx.objectStore(CACHE).get('session'))) as SessionHint | undefined;
    },
    async putSession(value) {
      const tx = (await get()).transaction(CACHE, 'readwrite');
      tx.objectStore(CACHE).put(value, 'session');
      await done(tx);
    },
    async getToday() {
      const tx = (await get()).transaction(CACHE, 'readonly');
      return (await request(tx.objectStore(CACHE).get('today'))) as TodayResponse | undefined;
    },
    async putToday(value) {
      const tx = (await get()).transaction(CACHE, 'readwrite');
      tx.objectStore(CACHE).put(value, 'today');
      await done(tx);
    },
    async allQueue() {
      const tx = (await get()).transaction(QUEUE, 'readonly');
      const rows = (await request(tx.objectStore(QUEUE).getAll())) as (QueuedEvent & {
        queuedAt: number;
      })[];
      return rows.sort((a, b) => a.queuedAt - b.queuedAt);
    },
    async addQueue(entry) {
      const tx = (await get()).transaction(QUEUE, 'readwrite');
      tx.objectStore(QUEUE).put({ ...entry, queuedAt: Date.now() });
      await done(tx);
    },
    async removeQueue(eventIds) {
      const tx = (await get()).transaction(QUEUE, 'readwrite');
      for (const id of eventIds) tx.objectStore(QUEUE).delete(id);
      await done(tx);
    },
    async clear() {
      const tx = (await get()).transaction([CACHE, QUEUE], 'readwrite');
      tx.objectStore(CACHE).clear();
      tx.objectStore(QUEUE).clear();
      await done(tx);
    },
  };
}

/** Repli en mémoire si IndexedDB est indisponible (navigation privée de certains navigateurs). */
function memoryBackend(): Backend {
  let today: TodayResponse | undefined;
  let session: SessionHint | undefined;
  let queue: QueuedEvent[] = [];
  return {
    getSession: () => Promise.resolve(session),
    putSession: (value) => {
      session = value;
      return Promise.resolve();
    },
    getToday: () => Promise.resolve(today),
    putToday: (value) => {
      today = value;
      return Promise.resolve();
    },
    allQueue: () => Promise.resolve([...queue]),
    addQueue: (entry) => {
      queue.push(entry);
      return Promise.resolve();
    },
    removeQueue: (ids) => {
      queue = queue.filter((entry) => !ids.includes(entry.event.eventId));
      return Promise.resolve();
    },
    clear: () => {
      today = undefined;
      session = undefined;
      queue = [];
      return Promise.resolve();
    },
  };
}

let backend: Backend | undefined;
function current(): Backend {
  backend ??= typeof indexedDB === 'undefined' ? memoryBackend() : indexedDbBackend();
  return backend;
}

/** Les erreurs de stockage local ne doivent jamais empêcher d'utiliser l'application. */
async function safe<T>(action: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await action();
  } catch {
    return fallback;
  }
}

export const offlineStore = {
  getSession: () => safe(() => current().getSession(), undefined),
  putSession: (value: SessionHint) => safe(() => current().putSession(value), undefined),
  getToday: () => safe(() => current().getToday(), undefined),
  putToday: (value: TodayResponse) => safe(() => current().putToday(value), undefined),
  queue: () => safe(() => current().allQueue(), []),
  enqueue: (entry: QueuedEvent) => current().addQueue(entry),
  dequeue: (eventIds: string[]) => safe(() => current().removeQueue(eventIds), undefined),
  /** À la déconnexion : plus aucune donnée de santé ne reste sur l'appareil. */
  clear: () => safe(() => current().clear(), undefined),
};
