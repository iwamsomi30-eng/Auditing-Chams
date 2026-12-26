// Step 11: encryption of data kept on the device (AES-256-GCM). One random data key, locked by each user's password.
(function (root) {
  const subtle = crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
  const STORES = [['champs', 'a'], ['champs_reg', 's'], ['champs_plan', 'p']];
  const random = (n) => crypto.getRandomValues(new Uint8Array(n));
  let raw = null, key = null; // the data key stays in memory only

  async function use(bytes) {
    key = await subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    raw = bytes;
  }
  async function derive(password, salt) {
    const base = await subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  // `context` ties the data to its place, so it cannot be copied over another record.
  async function lockWith(k, bytes, context) {
    const iv = random(12);
    return { iv, ct: await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(context) }, k, bytes) };
  }
  const openWith = async (k, box, context) => new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: box.iv, additionalData: enc.encode(context) }, k, box.ct));
  const need = () => { if (!key) throw new Error('The data is locked. Sign in again.'); return key; };

  const seal = (value, context) => lockWith(need(), enc.encode(JSON.stringify(value)), context);
  const open = async (box, context) => JSON.parse(dec.decode(await openWith(need(), box, context)));
  const sealRow = async (db, row) => ({ id: row.id, _e: 1, ...await seal(row, `${db}/${row.id}`) });
  const openRow = async (db, row) => (row?._e ? open(row, `${db}/${row.id}`) : row);

  // An object store that encrypts on the way in and decrypts on the way out. `raw_` returns the real store.
  const request = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const box = (db, raw_) => (mode) => ({
    get: async (id) => openRow(db, await request(raw_(mode).get(id))),
    getAll: async () => Promise.all((await request(raw_(mode).getAll())).map((row) => openRow(db, row))),
    put: async (row) => { const sealed = await sealRow(db, row); return request(raw_(mode).put(sealed)); },
    delete: (id) => request(raw_(mode).delete(id)),
  });

  // Encrypts rows saved by earlier versions of the app.
  async function migrate() {
    for (const [name, store] of STORES) {
      const o = indexedDB.open(name, 1);
      o.onupgradeneeded = () => o.result.createObjectStore(store, { keyPath: 'id' });
      const db = await request(o);
      const s = (mode) => db.transaction(store, mode).objectStore(store);
      for (const row of await request(s('readonly').getAll())) {
        if (row._e) continue;
        const sealed = await sealRow(name, row);
        await request(s('readwrite').put(sealed));
      }
      db.close();
    }
  }

  const b64 = (bytes) => { let s = ''; const b = new Uint8Array(bytes); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  // The device keeps its own copy of the key (not exportable), so a forgotten password never loses data.
  async function keyStore(mode) {
    const o = indexedDB.open('champs_key', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('k');
    return (await request(o)).transaction('k', mode).objectStore('k');
  }
  const remember = async () => { const k = need(); await request((await keyStore('readwrite')).put(k, 'data')); };
  const restore = async () => { const k = await request((await keyStore('readonly')).get('data')); if (k) key = k; return !!k; };
  async function hasData() {
    for (const [name, store] of STORES) {
      const o = indexedDB.open(name, 1);
      o.onupgradeneeded = () => o.result.createObjectStore(store, { keyPath: 'id' });
      const db = await request(o);
      const n = await request(db.transaction(store).objectStore(store).count());
      db.close();
      if (n) return true;
    }
    return false;
  }

  const Vault = {
    remember, restore, hasData,
    get ready() { return !!key; },
    create: () => use(random(32)),
    lock() { raw = key = null; },
    // The data key, locked with a password. Stored with the user account.
    async wrap(password) {
      need();
      const salt = random(16);
      return { salt, ...await lockWith(await derive(password, salt), raw, 'data-key') };
    },
    async unlock(wrapped, password) { await use(await openWith(await derive(password, wrapped.salt), wrapped, 'data-key')); },
    seal, open, sealRow, openRow, box, migrate,
    async sealBackup(value, password) {
      const salt = random(16);
      const { iv, ct } = await lockWith(await derive(password, salt), enc.encode(JSON.stringify(value)), 'backup');
      return JSON.stringify({ champs: 1, salt: b64(salt), iv: b64(iv), ct: b64(ct) });
    },
    async openBackup(text, password) {
      const f = JSON.parse(text);
      return JSON.parse(dec.decode(await openWith(await derive(password, unb64(f.salt)), { iv: unb64(f.iv), ct: unb64(f.ct) }, 'backup')));
    },
  };
  if (typeof module === 'object') module.exports = Vault;
  else root.Vault = Vault;
})(this);
