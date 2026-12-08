/* Timecard — optional Convex cloud database client.
   Convex is used when a deployment URL is configured (Settings → Data & storage,
   or window.__CONVEX_URL__ / localStorage "tc_convex_url"). Otherwise the app
   falls back to IndexedDB + localStorage. */
import { TABLE_NAMES } from './schema.js?v=50';
import { CONVEX_URL } from './config.js?v=50';

function getConvexUrl() {
  const clean = (url) => String(url || '').trim().replace(/\/+$/, '');
  try {
    if (window.__CONVEX_URL__) return clean(window.__CONVEX_URL__);
    const saved = clean(localStorage.getItem('tc_convex_url'));
    if (saved) return saved;
  } catch (e) { /* ignore */ }
  /* A build can ship already connected: set CONVEX_URL in js/config.js. */
  return clean(CONVEX_URL);
}

/* --------------------------- Built-in workspace ----------------------------
   A hosted copy of the app (this site) shares one workspace through the
   /api/workspace endpoint, so a team is connected without creating a Convex
   account. Local dev servers do not have that endpoint, so they stay local
   unless the flag below is set for a test. */
function nativeEndpoint() {
  try {
    if (typeof location === 'undefined' || typeof localStorage === 'undefined') return '';
    if (localStorage.getItem('tc_cloud_off') === '1') return '';
    if (location.protocol === 'file:') return '';
    const host = location.hostname;
    const local = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '';
    if (local && localStorage.getItem('tc_builtin_cloud') !== '1') return '';
    return '/api/workspace';
  } catch (e) { return ''; }
}

async function nativeGet() {
  const url = nativeEndpoint();
  if (!url) return null;
  try {
    const res = await fetch(url, { cache: 'no-store', headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.db || null;
  } catch (e) { return null; }
}

async function nativeSet(workspace) {
  const url = nativeEndpoint();
  if (!url) return false;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ db: workspace }),
    });
    return res.ok;
  } catch (e) { return false; }
}

const CONVEX_CDN = 'https://unpkg.com/convex@latest/dist/browser.bundle.js';

/* The Convex browser bundle is loaded in the background by index.html so it can
   never block first paint. Wait for it here, with a short timeout. */
async function ensureConvexSdk() {
  if (window.convex && window.convex.ConvexHttpClient) return true;
  if (typeof window.__loadCdn === 'function') {
    await window.__loadCdn('convex', CONVEX_CDN, 8000);
  }
  return !!(window.convex && window.convex.ConvexHttpClient);
}

async function getClient() {
  const url = getConvexUrl();
  if (!url) return null;
  if (!(await ensureConvexSdk())) return null;
  const C = window.convex;
  try { return new C.ConvexHttpClient(url); } catch (e) { console.warn('Convex client init failed', e); return null; }
}

export function convexEnabled() {
  return (!!getConvexUrl() && !!(window.convex && window.convex.ConvexHttpClient)) || !!nativeEndpoint();
}

/* A URL is configured, whether or not the browser bundle has finished
   loading yet — early boot uses this to wait for the cloud copy. */
export function convexConfigured() {
  return !!getConvexUrl() || !!nativeEndpoint();
}

/* 'convex' when the team pointed the app at its own deployment, 'builtin' when
   this site's own workspace service is doing the sharing, 'none' offline-only. */
export function cloudProvider() {
  if (getConvexUrl()) return 'convex';
  return nativeEndpoint() ? 'builtin' : 'none';
}

export async function convexGet() {
  const client = await getClient();
  if (!client) return nativeGet();
  try {
    /* The deployment keeps one table per entity; this assembles them back into
       the workspace object the app works with. */
    const val = await client.query('workspace:get', {});
    return val && Array.isArray(val.users) ? val : null;
  } catch (e) {
    console.warn('Convex get failed', e);
    return null;
  }
}

/* ----------------------------- Row bookkeeping ---------------------------- */
/* A hash per row of what the cloud already has. The next save then sends only
   what changed instead of the whole workspace. */
const SNAPSHOT_KEY = 'tc_convex_snapshot';

function rowHash(row) {
  const json = JSON.stringify(row);
  let h = 5381;
  for (let i = 0; i < json.length; i += 1) h = ((h * 33) ^ json.charCodeAt(i)) >>> 0;
  return `${json.length}:${h.toString(36)}`;
}

function readSnapshot() {
  try { return JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || 'null'); } catch (e) { return null; }
}

/* Records what the cloud now holds, so the next diff starts from here. */
export function convexMarkSynced(db) {
  const snap = { meta: JSON.stringify(db?.meta ?? null), tables: {} };
  for (const name of TABLE_NAMES) {
    snap.tables[name] = {};
    for (const row of db?.[name] || []) if (row?.id) snap.tables[name][row.id] = rowHash(row);
  }
  try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snap)); } catch (e) { /* quota */ }
}

export function convexResetSnapshot() {
  try { localStorage.removeItem(SNAPSHOT_KEY); } catch (e) { /* ignore */ }
}

export async function convexSet(db) {
  const client = await getClient();
  if (!client) return nativeSet(db);
  if (!db) return false;
  try {
    const snap = readSnapshot();
    /* No snapshot means this device has never written here: send everything
       once (a new device joining, or a restore). */
    if (!snap) {
      const tables = {};
      for (const name of TABLE_NAMES) tables[name] = Array.isArray(db[name]) ? db[name] : [];
      await client.mutation('workspace:replace', {
        meta: db.meta ?? null,
        settings: db.settings ?? null,
        tables,
      });
      convexMarkSynced(db);
      return true;
    }

    const upserts = [];
    const deletes = [];
    for (const name of TABLE_NAMES) {
      const prev = snap.tables?.[name] || {};
      const seen = new Set();
      for (const row of db[name] || []) {
        if (!row?.id) continue;
        seen.add(row.id);
        if (prev[row.id] !== rowHash(row)) upserts.push({ table: name, id: row.id, doc: row });
      }
      for (const id of Object.keys(prev)) if (!seen.has(id)) deletes.push({ table: name, id });
    }
    const metaJson = JSON.stringify(db.meta ?? null);
    if (!upserts.length && !deletes.length && metaJson === snap.meta) return true;

    /* One call carries a batch, so a big offline queue goes up in pieces. */
    const BATCH = 100;
    const rounds = Math.max(1, Math.ceil(Math.max(upserts.length, deletes.length) / BATCH));
    for (let i = 0; i < rounds; i += 1) {
      await client.mutation('workspace:apply', {
        ...(i === 0 ? { meta: db.meta ?? null, settings: db.settings ?? null } : {}),
        upserts: upserts.slice(i * BATCH, (i + 1) * BATCH),
        deletes: deletes.slice(i * BATCH, (i + 1) * BATCH),
      });
    }
    convexMarkSynced(db);
    return true;
  } catch (e) {
    console.warn('Convex set failed', e);
    return false;
  }
}

export function setConvexUrl(url) {
  try {
    if (url && url.trim()) localStorage.setItem('tc_convex_url', url.trim());
    else localStorage.removeItem('tc_convex_url');
    /* A different deployment holds different rows: start from a clean slate. */
    convexResetSnapshot();
  } catch (e) { /* ignore */ }
}

export function getConvexUrlValue() {
  return getConvexUrl();
}