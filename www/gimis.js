// Step 7: load GIMIS data from an Excel/CSV report or from the GIMIS API (read-only).
(() => {
  const G = window.GimisRules;
  const MAX_ROWS = 3000;
  const FILLED = ['issued', 'kabla', 'grn'];
  const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const lab = (text, node) => h('label', {}, text, node);
  const select = (options) => h('select', {}, ...options.map(([v, t]) => new Option(t, v)));
  const say = (t) => { note.textContent = t; };

  // The token stays in this input only: never saved, logged or synced.
  const token = h('input', { type: 'password', autocomplete: 'off' });
  const store = select([['', 'Load the list first']]);
  const kind = select([['out', 'Issued (sales) report'], ['in', 'Received report']]);
  const file = h('input', { type: 'file', accept: '.xlsx,.csv' });
  const note = h('p', { className: 'hint', role: 'status' });
  const work = h('div'), result = h('div');
  const stores = h('button', { type: 'button', textContent: 'Load GIMIS stations' });
  const fetchBtn = h('button', { type: 'button', className: 'p', textContent: 'Fetch transactions' });
  const tools = h('div', {},
    h('div', { className: 'g' }, lab('This file is a', kind), lab('Upload GIMIS report (.xlsx or .csv)', file)),
    h('details', {}, h('summary', { textContent: 'Or read directly from GIMIS (read-only)' }),
      h('div', { className: 'g' }, lab('GIMIS access token', token), lab('GIMIS station / shop', store)), stores, ' ', fetchBtn), work, note);
  $('gimis').before(tools, result);

  const context = () => {
    const a = read();
    if (!a.kituo || !a.kuanzia || !a.hadi || a.hadi < a.kuanzia) { say('First choose the station, and the From and To dates of the audit.'); return null; }
    return a;
  };

  // ---------- Saving into the audit ----------
  function put(data) {
    const a = read();
    if (data) {
      const s = G.summarise(data.rows, { fuel: a.mafuta, from: a.kuanzia, to: a.hadi });
      a.gimisData = data;
      // A figure is filled only when there are rows for it; otherwise the auditor types it.
      if (s.rows.some((r) => r.kind === 'out')) Object.assign(a, { issued: String(s.issued), kabla: String(s.kabla) });
      if (s.rows.some((r) => r.kind === 'in')) a.grn = String(s.grn);
    } else {
      delete a.gimisData;
      FILLED.forEach((k) => { a[k] = ''; });
    }
    window.open_(a);
    say(data ? 'GIMIS data added. Press Save audit.' : 'GIMIS data removed. Press Save audit.');
  }
  // Replaces rows of the same direction, so loading a report twice does not double the litres.
  function accept(rows, source) {
    const a = context();
    if (!a) return;
    const kinds = new Set(rows.map((r) => r.kind).filter(Boolean));
    const s = G.summarise(rows, { fuel: a.mafuta, from: a.kuanzia, to: a.hadi });
    if (!s.rows.length) return say(`Nothing to add: ${s.outside} outside the period, ${s.otherFuel} other fuel, ${s.bad} unreadable.`);
    if (s.bad && !confirm(`${s.bad} row(s) have an unreadable date or quantity and will NOT be counted. Continue?`)) return;
    const old = a.gimisData || { rows: [], sources: [] };
    const merged = [...old.rows.filter((r) => !kinds.has(r.kind)), ...s.rows];
    if (merged.length > MAX_ROWS) return say(`Too many rows (${merged.length}). Use a shorter audit period.`);
    work.textContent = '';
    put({ rows: merged, sources: [...old.sources, { ...source, at: new Date().toISOString(), by: Auth.user.name, used: s.rows.length, outside: s.outside, otherFuel: s.otherFuel, bad: s.bad }] });
  }

  // ---------- Excel / CSV ----------
  const COLUMNS = [['date', 'Date', /date|tarehe|created/i], ['qty', 'Litres', /qty|quantity|litre|volume|idadi/i], ['item', 'Item / fuel', /item|product|fuel|description/i], ['ref', 'Reference', /token|tracking|voucher|ref|order|note|no\b/i]];
  file.onchange = async () => {
    const f = file.files[0];
    file.value = '';
    if (!f || !context()) return;
    try {
      if (f.size > 5e6) throw new Error('The file is larger than 5 MB.');
      const buffer = await f.arrayBuffer();
      const table = /\.csv$/i.test(f.name) ? G.readCsv(new TextDecoder().decode(buffer)) : await G.readXlsx(buffer);
      // Report titles come first; the header is the first row that names both a date and a quantity.
      const top = table.findIndex((r) => r.some((c) => COLUMNS[0][2].test(c)) && r.some((c) => COLUMNS[1][2].test(c)));
      const head = top < 0 ? 0 : top;
      if (!table[head]) throw new Error('The file is empty.');
      const names = Array.from(table[head], (c, i) => [String(i), c || `Column ${i + 1}`]);
      const picks = COLUMNS.map(([key, label, test]) => {
        const s = select([['', 'Not in this file'], ...names]);
        s.value = names.find(([, n]) => test.test(n))?.[0] ?? '';
        return { key, label, s };
      });
      const sum = await sha(Array.from(new Uint8Array(buffer)).join(','));
      const add = h('button', { type: 'button', className: 'p', textContent: 'Add these rows' });
      add.onclick = () => {
        const at = Object.fromEntries(picks.map((p) => [p.key, p.s.value === '' ? -1 : +p.s.value]));
        if (at.date < 0 || at.qty < 0) return say('Choose the Date and Litres columns.');
        const rows = table.slice(head + 1)
          // Blank lines and "Total" lines are not transactions.
          .filter((r) => r.some(Boolean) && !(!G.date(r[at.date]) && r.some((c) => /\btotal\b|jumla/i.test(c))))
          .map((r) => ({ kind: kind.value, date: G.date(r[at.date]), qty: G.litres(r[at.qty]), item: String(r[at.item] ?? '').slice(0, 80), ref: String(r[at.ref] ?? '').slice(0, 60) }));
        accept(rows, { type: 'file', name: f.name, hash: sum });
      };
      work.replaceChildren(h('p', { textContent: `${f.name}: check the columns, then add.` }), h('div', { className: 'g' }, ...picks.map((p) => lab(p.label, p.s))), add);
      say('');
    } catch (e) { say(`File not read: ${e.message}`); }
  };

  // ---------- GIMIS API ----------
  async function call(name, variables) {
    const t = token.value.trim().replace(/^Bearer\s+/i, '');
    if (!t) throw new Error('Paste your GIMIS access token.');
    let res;
    if (window.desktop) res = await window.desktop.gimis(name, variables, t);
    else if (window.Capacitor?.isNativePlatform()) {
      const r = await window.Capacitor.Plugins.CapacitorHttp.post({ url: G.ENDPOINT, headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` }, data: { query: G.QUERIES[name], variables }, connectTimeout: 30000, readTimeout: 60000 });
      res = { status: r.status, body: typeof r.data === 'string' ? JSON.parse(r.data) : r.data };
    } else throw new Error('Direct reading works only in the installed Windows or Android app.');
    if (res.status === 401 || res.status === 403) throw new Error('GIMIS refused the token. Sign in to GIMIS again and copy a new one.');
    if (res.status !== 200 || res.body?.errors) throw new Error(res.body?.errors?.[0]?.message || `GIMIS answered ${res.status}.`);
    return res.body.data[name];
  }
  // Reads every page. An incomplete list is an error, never a smaller total.
  async function everything(name, variables) {
    const found = new Map();
    for (let page = 0; page < 60; page++) {
      const d = await call(name, { ...variables, pageableParam: { first: page, size: 100, sortBy: 'id', sortDirection: 'ASC' } });
      const before = found.size;
      for (const row of d.content) found.set(row.uuid, row);
      say(`Reading GIMIS: ${found.size} of ${d.totalElements ?? '?'}`);
      if (d.last || !d.content.length) {
        if (d.totalElements != null && found.size < d.totalElements) break;
        return [...found.values()];
      }
      if (found.size === before) break;
    }
    throw new Error('GIMIS did not return the complete list. Nothing was added.');
  }
  const busy = async (job) => {
    stores.disabled = fetchBtn.disabled = true;
    try { await job(); } catch (e) { say(e.message); }
    stores.disabled = fetchBtn.disabled = false;
  };
  stores.onclick = () => busy(async () => {
    const list = (await everything('shopStores', {})).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    store.replaceChildren(new Option('Choose...', ''), ...list.map((s) => new Option(s.name, s.uuid)));
    store.value = Stations.find($('kituo').value)?.gimisUuid || '';
    say(`${list.length} stations read.`);
  });
  fetchBtn.onclick = () => busy(async () => {
    const a = context();
    if (!a) return;
    if (!store.value) return say('Choose the GIMIS station.');
    const registered = Stations.find(a.kituo)?.gimisUuid;
    const shop = store.selectedOptions[0].text;
    if (registered && registered !== store.value && !confirm(`${shop} is not the GIMIS station registered for ${a.kituo}. Continue?`)) return;
    const list = await everything('binCardItemTransactionsByShopUuidAndItemId', { shopStoreUuid: store.value, startDate: a.kuanzia, endDate: a.hadi });
    token.value = '';
    if (!list.length) return say('GIMIS returned no transactions for these dates.');
    // GIMIS status names are confirmed by the auditor instead of being guessed.
    const groups = new Map();
    for (const t of list) groups.set(t.transactionStatus || 'No status', [...(groups.get(t.transactionStatus || 'No status') || []), t]);
    const picks = [...groups].map(([status, rows]) => {
      const s = select([['', 'Do not count'], ['out', 'Issued (sales)'], ['in', 'Received']]);
      const ins = rows.filter((r) => r.receiptVoucher).length, outs = rows.filter((r) => r.issueNoteItem).length;
      s.value = outs > rows.length / 2 ? 'out' : ins > rows.length / 2 ? 'in' : '';
      return { status, rows, s };
    });
    const add = h('button', { type: 'button', className: 'p', textContent: 'Add these transactions' });
    add.onclick = () => accept(picks.flatMap((p) => p.rows.map((t) => ({
      kind: p.s.value, date: G.date(t.createdAt), qty: G.litres(t.quantity), item: t.item?.itemName || '',
      ref: String(t.issueNoteItem?.requisitionRequest?.trackingNumber || t.receiptVoucher?.receiptVoucherNo || t.uuid),
    }))), { type: 'api', name: shop });
    work.replaceChildren(h('p', { textContent: 'Check what each GIMIS status means, then add.' }), h('div', { className: 'g' }, ...picks.map((p) => lab(`${p.status} (${p.rows.length})`, p.s))), add);
    say(`${list.length} transactions read.`);
  });

  // ---------- Showing what was loaded ----------
  function render(a) {
    const manager = Auth.user?.role === 'manager';
    tools.hidden = manager;
    result.textContent = '';
    FILLED.forEach((k) => { $(k).readOnly = false; });
    const data = a.gimisData;
    if (!data) return;
    const s = G.summarise(data.rows, { fuel: a.mafuta, from: a.kuanzia, to: a.hadi });
    if (s.rows.some((r) => r.kind === 'out')) $('issued').readOnly = $('kabla').readOnly = true;
    if (s.rows.some((r) => r.kind === 'in')) $('grn').readOnly = true;
    const stale = s.rows.length !== data.rows.length;
    const rows = s.rows.map((r) => {
      const box = h('input', { type: 'checkbox', checked: !!r.before, disabled: manager, ariaLabel: 'Dispensed before the period' });
      box.onchange = () => { r.before = box.checked; put(data); };
      return h('tr', {}, ...[r.date, r.kind === 'out' ? 'Issued' : 'Received', r.ref, r.item, r.qty.toLocaleString('en')].map((t) => h('td', { textContent: t })), h('td', {}, r.kind === 'out' ? box : ''));
    });
    const remove = h('button', { type: 'button', textContent: 'Remove GIMIS data', hidden: manager, onclick: () => { if (confirm('Remove the loaded GIMIS data and its figures?')) put(null); } });
    result.append(
      h('p', {}, h('b', { textContent: `Issued ${s.issued.toLocaleString('en')} L | dispensed before period ${s.kabla.toLocaleString('en')} L | received ${s.grn.toLocaleString('en')} L` })),
      ...data.sources.map((x) => h('p', { className: 'hint', textContent: `${x.type === 'api' ? 'GIMIS' : 'File'}: ${x.name}, ${x.used} rows by ${x.by}, ${new Date(x.at).toLocaleString('en-GB')}. Left out: ${x.outside} outside period, ${x.otherFuel} other fuel, ${x.bad} unreadable.` })),
      ...(stale ? [h('p', { className: 'r R', textContent: 'The fuel or dates changed after loading. Remove this data and load it again.' })] : []),
      ...(s.repeated ? [h('p', { className: 'r Y', textContent: `${s.repeated} row(s) look repeated (same date, litres and reference). Check the report.` })] : []),
      h('details', {}, h('summary', { textContent: `Show ${s.rows.length} rows (tick fuel dispensed before the period)` }),
        h('table', {}, h('tr', {}, ...['Date', 'Type', 'Reference', 'Item', 'Litres', 'Before period'].map((t) => h('th', { textContent: t }))), ...rows)),
      remove);
  }

  EXTRA.push('gimisData');
  const baseOpen = window.open_;
  let last = '';
  window.open_ = (a) => {
    if (a.id !== last) { work.textContent = ''; say(''); last = a.id; }
    baseOpen(a);
    render(a);
  };
  for (const id of ['mafuta', 'kuanzia', 'hadi']) $(id).addEventListener('change', () => { work.textContent = ''; render(read()); });
})();
