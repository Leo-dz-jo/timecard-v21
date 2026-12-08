/* Timecard — IndexedDB persistence layer (client-side database)
   Version 2 stores each table in its own object store (users, attendance,
   shifts, …) so data is browsable and queryable, while the `kv` store keeps a
   whole-workspace snapshot for backup, restore and older installs. */
import { TABLES } from './schema.js?v=50';

const DB_NAME = 'timecard_db';
const DB_VERSION = 2;
const SETTINGS_KEY = 'tc_settings_v4';
const META_KEY = 'tc_meta_v4';
let _dbPromise = null;

const TABLE_STORES = TABLES.map((t) => t.name);

export function openDB() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve) => {
    if (!('indexedDB' in window)) { resolve(null); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
      for (const name of TABLE_STORES) {
        if (db.objectStoreNames.contains(name)) continue;
        const store = db.createObjectStore(name, { keyPath: 'id' });
        /* Indexes the app actually filters by. */
        if (name === 'attendance') { store.createIndex('userId', 'userId'); store.createIndex('date', 'date'); }
        if (name === 'shifts') { store.createIndex('userId', 'userId'); store.createIndex('date', 'date'); }
        if (name === 'leave') { store.createIndex('userId', 'userId'); store.createIndex('status', 'status'); }
        if (name === 'notifications') { store.createIndex('userId', 'userId'); }
        if (name === 'users') { store.createIndex('username', 'username', { unique: false }); }
        if (name === 'audit') { store.createIndex('at', 'at'); }
      }
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = (e) => { console.warn('IndexedDB open failed', e); resolve(null); };
  });
  return _dbPromise;
}

/* ------------------------- structured table writes ----------------------- */
/* Mirrors every table into its own store. One transaction per table, so a
   failure in one table never leaves the rest half-written. */
export async function writeCollections(db) {
  const conn = await openDB();
  if (!conn || !db) return false;
  const names = TABLE_STORES.filter((name) => Array.isArray(db[name]));
  if (!names.length) return false;
  try {
    await new Promise((resolve) => {
      const tx = conn.transaction(names, 'readwrite');
      for (const name of names) {
        const store = tx.objectStore(name);
        store.clear();
        for (const row of db[name]) {
          if (row && row.id) store.put(row);
        }
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
    await dbSet(SETTINGS_KEY, db.settings || null);
    await dbSet(META_KEY, db.meta || null);
    return true;
  } catch (e) {
    return false;
  }
}

async function getAll(conn, storeName) {
  return new Promise((resolve) => {
    try {
      const tx = conn.transaction(storeName, 'readonly');
      const r = tx.objectStore(storeName).getAll();
      r.onsuccess = () => resolve(r.result || []);
      r.onerror = () => resolve([]);
    } catch (e) { resolve([]); }
  });
}

/* Returns a workspace rebuilt from the per-table stores, or null when they are
   empty (a fresh install, or an install written by an older version). */
export async function readCollections() {
  const conn = await openDB();
  if (!conn) return null;
  const out = {};
  let rows = 0;
  for (const name of TABLE_STORES) {
    out[name] = await getAll(conn, name);
    rows += out[name].length;
  }
  if (!rows) return null;
  out.settings = await dbGet(SETTINGS_KEY);
  out.meta = await dbGet(META_KEY);
  return out;
}

export async function clearCollections() {
  const conn = await openDB();
  if (!conn) return false;
  try {
    await new Promise((resolve) => {
      const tx = conn.transaction(TABLE_STORES, 'readwrite');
      TABLE_STORES.forEach((name) => tx.objectStore(name).clear());
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
    await dbDel(SETTINGS_KEY);
    await dbDel(META_KEY);
    return true;
  } catch (e) { return false; }
}

export async function dbGet(key) {
  const db = await openDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('kv', 'readonly');
      const r = tx.objectStore('kv').get(key);
      r.onsuccess = () => resolve(r.result ? r.result.value : null);
      r.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}

export async function dbSet(key, value) {
  const db = await openDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ key, value });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

export async function dbDel(key) {
  const db = await openDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

/* Attendance photos */
export async function photoGet(recordId) {
  const db = await openDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('photos', 'readonly');
      const r = tx.objectStore('photos').get(recordId);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}

export async function photoSet(recordId, data) {
  const db = await openDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('photos', 'readwrite');
      tx.objectStore('photos').put({ id: recordId, ...data });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

export async function photoAll() {
  const db = await openDB();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('photos', 'readonly');
      const r = tx.objectStore('photos').getAll();
      r.onsuccess = () => resolve(r.result || []);
      r.onerror = () => resolve([]);
    } catch (e) { resolve([]); }
  });
}