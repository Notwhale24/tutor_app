import { normalizeGarden, initializeGarden } from './gardenProgress.js';

const tables = ['students', 'lessons', 'homework', 'payments'];
const union = (a, b) => [...new Set([...a, ...b])];
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

// Rewards and purchases are permanent. A preference is changed only by the
// browser that actually edited it relative to its last displayed version.
export function mergeGarden(base, local, cloud) {
  const a = normalizeGarden(local);
  if (!cloud) return a;
  const b = normalizeGarden(cloud);
  const hidden = new Set(b.hidden);
  for (const id of union(base.hidden, a.hidden)) {
    if (base.hidden.includes(id) === a.hidden.includes(id)) continue;
    if (a.hidden.includes(id)) hidden.add(id);
    else hidden.delete(id);
  }
  const plantedAt = { ...b.plantedAt };
  for (const id of a.owned) if (!b.owned.includes(id)) plantedAt[id] = a.plantedAt[id];
  const station = {
    delivered: a.station.delivered || b.station.delivered,
    read: a.station.read || b.station.read,
    visited: a.station.visited || b.station.visited,
    name: a.station.name !== base.station.name ? a.station.name : b.station.name || a.station.name,
    purchases: { ...a.station.purchases, ...b.station.purchases },
    buns: [a.station.buns, b.station.buns].includes('veranda') ? 'veranda' : b.station.buns || a.station.buns,
  };
  return normalizeGarden({
    ...b, version: 2, station, plantedAt, hidden: [...hidden],
    owned: union(b.owned, a.owned), celebrated: union(b.celebrated, a.celebrated),
    rewarded: union(b.rewarded, a.rewarded), rewards: { ...a.rewards, ...b.rewards },
  });
}

export function prepareSnapshot(data, legacy) {
  const remote = initializeGarden(data.garden, data.lessons);
  const garden = legacy?.version === 2
    ? mergeGarden(legacy, legacy, data.garden?.version === 2 ? remote : null)
    : remote;
  return { ...data, garden, taxRate: String(data.taxRate ?? 0) };
}

export function changesBetween(before, after) {
  const changes = [];
  if (!same(before.garden, after.garden)) {
    changes.push({ lane: 'garden', base: before.garden, garden: after.garden });
  }
  if (before.taxRate !== after.taxRate) changes.push({ lane: 'tax', taxRate: after.taxRate });
  const records = { lane: 'records', rows: {}, deleted: {} };
  const files = { lane: 'files', added: [], removed: [] };
  for (const table of tables) {
    if (before[table] === after[table]) continue;
    const previous = new Map(before[table].map(row => [row.id, row]));
    for (const row of after[table]) {
      const old = previous.get(row.id);
      previous.delete(row.id);
      if (same(row, old)) continue;
      const fields = Object.keys(row).filter(key => !same(row[key], old?.[key]));
      (records.rows[table] ??= []).push({ row, old, fields, create: !old });
      if (table === 'homework' && fields.includes('attachments')) {
        const next = row.attachments || [];
        const prior = old?.attachments || [];
        for (const file of prior) {
          if (file.path && !next.some(a => a.path === file.path)) files.removed.push(file.path);
        }
        for (const file of next) {
          if (!prior.some(a => a.path && a.path === file.path)) files.added.push({ id: row.id, file });
        }
      }
    }
    if (previous.size) records.deleted[table] = [...previous.keys()];
    if (table === 'homework') {
      for (const h of previous.values()) for (const file of h.attachments || []) {
        if (file.path) files.removed.push(file.path);
      }
    }
  }
  if (Object.keys(records.rows).length || Object.keys(records.deleted).length) changes.push(records);
  if (files.added.length || files.removed.length) changes.push(files);
  return changes;
}

export function applyChange(data, change) {
  if (change.lane === 'tax') return { ...data, taxRate: change.taxRate };
  if (change.lane === 'garden') return { ...data, garden: mergeGarden(change.base, change.garden, data.garden) };
  if (change.lane === 'files') {
    // Metadata may have synced just before an interrupted upload.
    const homework = data.homework.map(task => {
      const files = new Map((task.attachments || []).map(file => [file.path, file]));
      for (const path of change.removed) files.delete(path);
      for (const { id, file } of change.added) {
        if (id === task.id && !files.has(file.path)) files.set(file.path, file);
      }
      return { ...task, attachments: [...files.values()] };
    });
    return { ...data, homework };
  }
  const next = { ...data };
  for (const table of tables) {
    if (!change.rows[table] && !change.deleted[table]) continue;
    const rows = new Map(data[table].map(row => [row.id, row]));
    for (const id of change.deleted[table] || []) rows.delete(id);
    for (const { row, fields, create } of change.rows[table] || []) {
      const old = rows.get(row.id);
      if (create || !old) rows.set(row.id, row);
      else rows.set(row.id, { ...old, ...Object.fromEntries(fields.map(key => [key, row[key]])) });
    }
    next[table] = [...rows.values()];
  }
  return next;
}

// The cached snapshot and the outbox share a transaction. Reloading during
// an upload can only leave an idempotent retry, never a missing change.
export async function openJournal(uid) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('tm-sync-' + uid, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('snapshot');
      request.result.createObjectStore('pending', { autoIncrement: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const write = run => new Promise((resolve, reject) => {
    const transaction = db.transaction(['snapshot', 'pending'], 'readwrite');
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
    run(transaction.objectStore('snapshot'), transaction.objectStore('pending'));
  });
  const read = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return {
    load: async () => {
      const transaction = db.transaction(['snapshot', 'pending']);
      const store = transaction.objectStore('pending');
      const [cache, keys, values] = await Promise.all([
        read(transaction.objectStore('snapshot').get('data')), read(store.getAllKeys()), read(store.getAll()),
      ]);
      return { cache, pending: values.map((value, i) => ({ ...value, key: keys[i] })) };
    },
    cache: data => write(store => store.put(data, 'data')),
    append: changes => write((_, store) => {
      for (const change of changes) {
        const request = store.add(change);
        request.onsuccess = () => { change.key = request.result; };
      }
    }),
    confirm: change => write((store, pending) => {
      const request = store.get('data');
      request.onsuccess = () => {
        if (request.result) store.put(applyChange(request.result, change), 'data');
        pending.delete(change.key);
      };
    }),
    close: () => db.close(),
  };
}

export async function connectSync(uid, fetchData, sendChange) {
  let journal;
  let cache;
  let pending = [];
  let offline = false;
  try {
    journal = await openJournal(uid);
    ({ cache, pending } = await journal.load());
  } catch {
    journal = null;
  }

  let state;
  try {
    if (cache && navigator.onLine === false) throw new Error('Offline');
    const remote = await fetchData(uid);
    let legacy;
    if (!cache) {
      try { legacy = JSON.parse(localStorage.getItem('tm_garden_' + uid)); } catch {}
    }
    const original = prepareSnapshot(remote);
    state = prepareSnapshot(remote, legacy);
    if (journal) {
      // Only replace the confirmed cache. Local changes are replayed below.
      try { await journal.cache(original); } catch { journal = null; }
    }
    if (!same(original.garden, state.garden) && !pending.some(item => item.lane === 'garden')) {
      pending.push({ lane: 'garden', base: original.garden, garden: state.garden });
    }
  } catch (error) {
    if (!cache) { journal?.close(); throw error; }
    state = cache;
    offline = true;
  }
  state = pending.reduce(applyChange, state);
  let stopped = false;
  let running = false;
  let requested = false;
  let retryTimer;
  let retryDelay = 2000;
  let update = () => {};
  let status = () => {};
  let saving = Promise.resolve();
  let generation = 0;
  let failed = new Set();
  let needsRefresh = offline || pending.length > 0;
  function report() {
    if (stopped) return;
    if ((!journal && pending.length) || pending.some(change => change.storageError)) status('storage');
    else if (!pending.length) status(offline || navigator.onLine === false ? 'offline' : 'saved');
    else if (offline || navigator.onLine === false) status('pending');
    else if (failed.size) status(failed.size === 1 && failed.has('files') ? 'files' : 'pending');
    else status('saving');
  }

  function persist(changes) {
    if (!journal || !changes.length) return;
    saving = journal.append(changes).catch(() => {
      for (const change of changes) change.storageError = true;
      report();
    });
  }
  persist(pending.filter(item => !item.key));

  async function run(refresh = false) {
    if (stopped) return;
    if (running) { requested ||= refresh; return; }
    clearTimeout(retryTimer);
    running = true;
    failed = new Set();
    if (pending.length) report();
    try {
      // A broken upload must not block a payment, a lesson or the garden.
      for (const change of [...pending]) {
        if (stopped) return;
        if (failed.has(change.lane)) continue;
        if (change.lane === 'files' && failed.has('records')) continue;
        await saving;
        if (stopped) return;
        try {
          await sendChange(uid, change);
          if (journal && change.key) await journal.confirm(change);
          pending = pending.filter(item => item !== change);
          if (change.lane === 'garden' || change.lane === 'files') needsRefresh = true;
        } catch (error) {
          failed.add(change.lane);
          console.warn('Cloud sync', change.lane, error.code || error.name);
        }
      }
      if (refresh || needsRefresh) {
        const started = generation;
        const remote = prepareSnapshot(await fetchData(uid));
        if (stopped || generation !== started) return;
        if (journal) {
          try { await journal.cache(remote); } catch { journal = null; }
        }
        if (stopped || generation !== started) return;
        offline = false;
        needsRefresh = false;
        const combined = pending.reduce(applyChange, remote);
        if (!same(combined, state)) {
          state = combined;
          update(state);
        }
      }
    } catch (error) {
      offline = true;
      needsRefresh = true;
      console.warn('Cloud refresh', error.code || error.name);
    } finally {
      running = false;
      if (!stopped) {
        report();
        const retry = failed.size || offline;
        const delay = requested ? 0 : retry ? retryDelay : pending.length ? 0 : 60000;
        requested = false;
        retryTimer = setTimeout(() => run(true), delay);
        retryDelay = retry ? Math.min(30000, retryDelay * 2) : 2000;
      }
    }
  }
  function retry() { void run(true); }
  function visible() { if (document.visibilityState === 'visible') retry(); }
  return {
    initial: state, retry,
    capture(next) {
      const changes = changesBetween(state, next);
      if (!changes.length) return;
      generation++;
      state = next;
      pending.push(...changes);
      persist(changes);
      report();
      if (!running) {
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => run(), 180);
      }
    },
    subscribe(listener, notify) {
      stopped = false;
      update = listener;
      status = notify;
      report();
      window.addEventListener('offline', report);
      window.addEventListener('online', retry);
      window.addEventListener('focus', retry);
      document.addEventListener('visibilitychange', visible);
      retryTimer = setTimeout(() => run(true), pending.length || offline ? 0 : 60000);
      return () => {
        stopped = true;
        clearTimeout(retryTimer);
        window.removeEventListener('offline', report);
        window.removeEventListener('online', retry);
        window.removeEventListener('focus', retry);
        document.removeEventListener('visibilitychange', visible);
        journal?.close();
      };
    },
  };
}
