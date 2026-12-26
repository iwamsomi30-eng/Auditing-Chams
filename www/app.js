(() => {
  const G = window.GimisRules, $ = (id) => document.getElementById(id);
  const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; };
  const say = (t) => { $('msg').textContent = t; };
  const fmt = (n) => (n == null || n === '' ? '-' : (+n).toLocaleString('en', { maximumFractionDigits: 3 }));
  const native = window.Capacitor?.isNativePlatform() ? window.Capacitor : null;
  const PAGES = ['Dashboard', 'Audit Plan', 'Audit Form', 'Fuel Stations & Depots', 'Pump Readings', 'Tank Measurements', 'GIMIS Records', 'Reconciliation', 'Evidence & Follow-ups', 'Reports'];
  let token, me, depots = [], mine = '', bins = [], every, audit, item = '', page = 'Dashboard';
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { say('Device storage is full. Remove old photos or audits.'); return false; } };

  async function call(name, variables = {}) {
    let res;
    if (window.desktop) res = await window.desktop.gimis(name, variables);
    else {
      const r = await native.Plugins.CapacitorHttp.post({ url: `${G.ENDPOINT}?access_token=${encodeURIComponent(token)}`, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, data: { query: G.QUERIES[name], variables } });
      res = { status: r.status, body: typeof r.data === 'string' ? JSON.parse(r.data) : r.data };
    }
    if (res.status === 401 || res.status === 403) throw new Error('Your GIMIS session has ended. Sign out, then sign in again.');
    if (res.status !== 200 || res.body?.errors) throw new Error(res.body?.errors?.[0]?.message || `GIMIS answered ${res.status}.`);
    return Object.values(res.body.data)[0];
  }
  const pageable = (n, size = 200) => ({ first: n, size, sortBy: 'id', sortDirection: 'DESC', searchFields: [] });
  // All pages, six at a time. A short list is an error, never a smaller total.
  async function everything(name, variables = {}, label) {
    const get = (n) => call(name, { ...variables, pageableParam: pageable(n) });
    const first = await get(0), found = new Map(first.content.map((x) => [x.uuid, x]));
    const pages = first.totalPages ?? 1;
    for (let n = 1; n < pages; n += 6) {
      const some = await Promise.all(Array.from({ length: Math.min(6, pages - n) }, (_, i) => get(n + i)));
      some.forEach((d) => d.content.forEach((x) => found.set(x.uuid, x)));
      if (label) say(`${label} ${Math.min(n + 6, pages)} of ${pages} pages…`);
    }
    if (first.totalElements != null && found.size < first.totalElements) throw new Error('GIMIS did not return the complete list. Try again.');
    return [...found.values()];
  }

  // ---------- Depot of the user's GIMIS role, and its products ----------
  async function ownBins() {
    const found = new Map(), errors = [];
    const add = async (v) => { try { (await everything('bins', v)).forEach((b) => found.set(b.uuid, b)); } catch (e) { errors.push(e.message); } };
    await add({});
    // Some accounts only get one item type unless each type is asked for.
    const types = [...new Set((await everything('groups').catch(() => [])).map((g) => g.itemGroupType).filter(Boolean))];
    await Promise.all(types.map((t) => add({ itemGroupType: t })));
    if (!found.size && errors.length) throw new Error(errors[0]);
    return [...found.values()];
  }
  const products = () => {
    const m = new Map();
    bins.forEach((b) => m.set(String(b.item.id), { id: String(b.item.id), name: b.item.itemName, unit: b.item.unitOfMeasure || '', stock: +b.currentStock || 0, fuel: G.isFuel(b.item.itemName) }));
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  const depotName = () => depots.find((d) => d.uuid === $('depot').value)?.name || '';
  function fillProducts() {
    const list = products();
    if (!list.some((p) => p.id === item)) item = list[0]?.id || '';
    $('product').replaceChildren(...list.map((p) => new Option(p.name, p.id)));
    $('product').value = item;
  }
  async function useDepot() {
    const id = $('depot').value, cache = `bins:${me.id}:${id}`;
    bins = read(cache, []); audit = read(`draft:${me.id}:${id}`, null); fillProducts(); restoreDates(); draw();
    if (!id) return say('Choose a depot.');
    say(bins.length ? 'Updating products from GIMIS…' : 'Reading products from GIMIS…');
    try {
      let fresh;
      if (id === mine) fresh = await ownBins();
      else {
        every = every || await everything('allBins', {}, 'Reading other depots (first time only):');
        fresh = every.filter((b) => b.shopStoreUuid === id);
      }
      if ($('depot').value !== id) return;
      bins = fresh; write(cache, bins); fillProducts(); draw();
      say(bins.length ? '' : 'GIMIS has no bin cards for this depot on your account.');
    } catch (e) { say(e.message); }
  }
  function restoreDates() {
    const day = new Date().toLocaleDateString('en-CA');
    $('from').value = audit?.from || day.slice(0, 8) + '01'; $('to').value = audit?.to || day;
  }

  // ---------- The audit being worked on ----------
  function current() {
    audit = audit || { id: Date.now(), depot: $('depot').value, depotName: depotName(), from: $('from').value, to: $('to').value, auditor: me.fullName, plan: {}, items: {} };
    return audit;
  }
  function record() {
    const p = products().find((x) => x.id === item) || current().items[item];
    if (!p) return null;
    const r = current().items[item] = current().items[item] || { id: p.id, name: p.name, unit: p.unit, fuel: p.fuel, pumps: [{}], tank: {}, goods: {}, notes: {}, photos: [] };
    r.stock = p.stock;
    return r;
  }
  const keep = () => write(`draft:${me.id}:${audit.depot}`, audit);

  // ---------- Figures ----------
  const sold = (r) => (r?.groups ? G.counted(r.groups) : null);
  const received = (r) => (r?.tx ? r.tx.filter((t) => t.receipt).reduce((s, t) => s + t.qty, 0) : null);
  const recorded = (r) => (r.fuel ? G.meterSales(r.pumps) : G.num(r.goods.ledger ?? r.goods.report));
  function results(r) {
    const rows = [];
    const add = (check, manual, gimis) => { const c = G.compare(manual, gimis); if (c) rows.push([check, +manual, gimis, c.diff, c.state === 'ok' ? 'Balanced' : c.state === 'over' ? 'Excess' : 'Shortage']); };
    if (r.fuel) {
      add('Pump meter sales', G.meterSales(r.pumps), sold(r));
      const t = r.tank, n = G.num;
      if (n(t.opening) != null && n(t.closing) != null && G.meterSales(r.pumps) != null) add('Tank closing dip (expected)', t.closing, n(t.opening) + (n(t.received) ?? received(r) ?? 0) - (n(t.transferred) || 0) - G.meterSales(r.pumps));
    } else {
      add('Accountant ledger sales', r.goods.ledger, sold(r));
      add('Storekeeper sales report', r.goods.report, sold(r));
      add('Physical stock count (current)', r.goods.count, r.stock);
    }
    return rows;
  }

  async function pull() {
    const from = $('from').value, to = $('to').value, depot = $('depot').value;
    if (!depot || !item || !from || !to || to < from) return say('Choose depot, product and a valid period.');
    $('pull').disabled = true; say('Pulling records from GIMIS…');
    try {
      const a = current(), r = record(), q = { itemId: +r.id, startDate: from, endDate: to };
      const rows = await everything(depot === mine ? 'sales' : 'depotSales', depot === mine ? q : { ...q, shopStoreUuid: depot });
      a.from = from; a.to = to;
      r.groups = G.groupSales(rows);
      r.tx = rows.map((t) => ({ date: String(t.createdAt).slice(0, 10), ref: t.issueNoteItem?.requisitionRequest?.trackingNumber || t.receiptVoucher?.receiptVoucherNo || '', status: t.transactionStatus || '', qty: Math.abs(+t.quantity || 0), receipt: !!t.receiptVoucher && !t.issueNoteItem }));
      keep(); draw(); say(`${rows.length} GIMIS records loaded.`);
    } catch (e) { say(e.message); }
    $('pull').disabled = false;
  }

  // ---------- Pages ----------
  const box = (title, ...kids) => h('article', {}, h('h2', { textContent: title }), ...kids);
  const table = (rows) => h('table', {}, ...rows.map((r, i) => h('tr', {}, ...r.map((c) => h(i ? 'td' : 'th', { textContent: typeof c === 'number' ? fmt(c) : c ?? '' })))));
  function field(obj, key, label, type = 'number') {
    const el = h(type === 'area' ? 'textarea' : type === 'select' ? 'select' : 'input');
    if (type === 'select') ['Draft', 'Approved', 'In progress', 'Completed'].forEach((v) => el.add(new Option(v)));
    else if (type !== 'area') el.type = type;
    el.value = obj[key] ?? (type === 'select' ? 'Draft' : '');
    el.dataset.key = key;
    el.oninput = () => { if (el.value === '') delete obj[key]; else obj[key] = el.value; el.classList.remove('bad'); keep(); live(); };
    return h('label', {}, label, el);
  }
  let live = () => {};
  const clock = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const plans = () => read(`plans:${me.id}`, []);
  const reports = () => read(`audits:${me.id}`, []);
  function saveReport() {
    const a = current();
    if (!write(`audits:${me.id}`, [{ ...structuredClone(a), savedAt: new Date().toLocaleString('en-GB') }, ...reports().filter((x) => x.id !== a.id)])) return false;
    say(`Saved at ${clock()}. You can find it under Reports.`); return true;
  }
  function savePlan() {
    const p = current().plan;
    const missing = ['title', 'objective', 'team', 'start', 'end'].filter((k) => !String(p[k] || '').trim());
    $('view').querySelectorAll('[data-key]').forEach((el) => el.classList.toggle('bad', missing.includes(el.dataset.key)));
    if (missing.length) return say('Not saved: fill in the fields marked in red.');
    if (p.end < p.start) return say('Not saved: the planned end date is before the start date.');
    const all = plans(), year = new Date().getFullYear();
    if (!p.id) { p.id = Date.now(); p.ref = `AP-${year}-${String(all.reduce((m, x) => Math.max(m, +x.ref.split('-')[2] || 0), 0) + 1).padStart(3, '0')}`; }
    const entry = { ...p, status: p.status || 'Draft', depot: audit.depot, depotName: audit.depotName || depotName(), product: record()?.name || '', savedAt: new Date().toLocaleString('en-GB') };
    if (!write(`plans:${me.id}`, [entry, ...all.filter((x) => x.id !== p.id)])) return;
    keep(); saveReport(); draw(); say(`Audit plan ${p.ref} saved at ${clock()}. It is listed below under "Saved audit plans".`);
  }
  // Two clicks to delete (system dialogs can freeze typing on Windows).
  const del = (fn) => { const b = h('button', { textContent: 'Delete' }); b.onclick = () => { if (b.textContent === 'Delete') b.textContent = 'Confirm delete'; else { fn(); draw(); } }; return b; };
  async function openPlan(p) {
    if (p.depot !== $('depot').value) { $('depot').value = p.depot; await useDepot(); }
    current().plan = { ...p }; keep(); draw(); say(`Audit plan ${p.ref} opened.`);
  }

  // Each page: what to show, and the rows that PDF and Excel export.
  const views = {
    Dashboard() {
      const rs = Object.values(audit?.items || {}), rows = [['Product', 'GIMIS sales', 'Recorded sales', 'Difference']];
      rs.forEach((r) => rows.push([r.name, sold(r) ?? '-', recorded(r) ?? '-', G.compare(recorded(r), sold(r))?.diff ?? '-']));
      const max = Math.max(1, ...rs.flatMap((r) => [sold(r) || 0, recorded(r) || 0]));
      const stat = (label, value) => h('article', { className: 'card' }, label, h('b', { textContent: value }));
      return { rows, nodes: [h('div', { className: 'g' }, stat('Products in depot', products().length), stat('Products audited', rs.length), stat('Checks with differences', rs.flatMap(results).filter((x) => x[3] !== 0).length), stat('Saved reports', read(`audits:${me.id}`, []).length)),
        box('GIMIS (blue) against your records (gold)', ...rs.flatMap((r) => [h('div', { textContent: r.name }), h('div', { className: 'bar', style: `width:${(100 * (sold(r) || 0)) / max}%` }), h('div', { className: 'bar m', style: `width:${(100 * (recorded(r) || 0)) / max}%` })])),
        box('Audit summary', table(rows)), box('Stock in this depot', table([['Product', 'Current stock', 'Unit'], ...products().map((p) => [p.name, p.stock, p.unit])]))] };
    },
    'Audit Plan'() {
      const p = current().plan, all = plans();
      const head = [['Reference', 'Title', 'Depot', 'Product', 'Team', 'Start', 'End', 'Status', 'Last saved']];
      const rows = [['Reference', p.ref], ['Title', p.title], ['Objective', p.objective], ['Team', p.team], ['Start', p.start], ['End', p.end], ['Status', p.status || 'Draft'], ['Scope', p.scope], ['Audit procedures', p.procedures], ['Key risks', p.risks], ['Product', record()?.name], [], ['Saved audit plans'],
        ...head, ...all.map((x) => [x.ref, x.title, x.depotName, x.product, x.team, x.start, x.end, x.status, x.savedAt])];
      const list = h('table', {}, h('tr', {}, ...['Reference', 'Title', 'Depot', 'Period', 'Status', 'Last saved', 'Actions'].map((t) => h('th', { textContent: t }))),
        ...all.map((x) => h('tr', {}, ...[x.ref, x.title, x.depotName, `${x.start} to ${x.end}`, x.status, x.savedAt].map((t) => h('td', { textContent: t })),
          h('td', {}, h('button', { textContent: 'Open', onclick: () => openPlan(x) }), ' ', del(() => { write(`plans:${me.id}`, plans().filter((y) => y.id !== x.id)); if (p.id === x.id) { current().plan = {}; keep(); } })))));
      return { rows, nodes: [box(p.ref ? `Audit Plan ${p.ref}` : 'New Audit Plan', h('div', { className: 'g' }, field(p, 'title', 'Plan title *', 'text'), field(p, 'team', 'Audit team *', 'text'), field(p, 'start', 'Planned start *', 'date'), field(p, 'end', 'Planned end *', 'date'), field(p, 'status', 'Status', 'select'), field(p, 'objective', 'Objective *', 'area'), field(p, 'scope', 'Scope', 'area'), field(p, 'procedures', 'Audit procedures', 'area'), field(p, 'risks', 'Key risks', 'area')),
        h('p', {}, h('button', { className: 'p', textContent: 'Save audit plan', onclick: savePlan }), ' ', h('button', { textContent: 'New plan', onclick: () => { current().plan = {}; keep(); draw(); } }))),
        box('Saved audit plans', all.length ? list : h('p', { textContent: 'No saved plans yet.' }))] };
    },
    'Audit Form'() {
      const r = record(), rows = [['Depot', depotName()], ['Auditor', me.fullName], ['Product', r?.name], ['Period', `${$('from').value} to ${$('to').value}`], ['Current GIMIS stock', r?.stock], ['GIMIS sales', sold(r) ?? 'Pull from GIMIS'], ['GIMIS receipts', received(r) ?? 'Pull from GIMIS']];
      return { rows, nodes: [box('Audit Form', table([['Item', 'Value'], ...rows]))] };
    },
    'Fuel Stations & Depots'() {
      const find = h('input', { placeholder: 'Search depot…' }), list = h('div');
      const paint = () => list.replaceChildren(h('table', {}, ...depots.filter((d) => d.name.toLowerCase().includes(find.value.toLowerCase())).map((d) => h('tr', {}, h('td', { textContent: d.name + (d.uuid === mine ? ' (your role depot)' : '') }), h('td', {}, h('button', { textContent: d.uuid === $('depot').value ? 'Selected' : 'Open', onclick: () => { $('depot').value = d.uuid; useDepot(); } }))))));
      find.oninput = paint; paint();
      return { nodes: [box('Fuel Stations & Depots', find, list)], rows: [['Depot'], ...depots.map((d) => [d.name])] };
    },
    'Pump Readings'() {
      const r = record();
      if (!r.fuel) return { nodes: [box('Sales records (this product has no pump meters)', h('div', { className: 'g' }, field(r.goods, 'ledger', 'Accountant ledger sales'), field(r.goods, 'report', 'Storekeeper sales report')))], rows: [['Ledger sales', r.goods.ledger], ['Sales report', r.goods.report]] };
      const meter = h('p'); live = () => { meter.textContent = `Meter sales: ${fmt(G.meterSales(r.pumps))} L`; }; live();
      return { nodes: [box('Pump Readings (litres)', ...r.pumps.map((p, i) => h('div', { className: 'g' }, field(p, 'open', `Pump ${i + 1} opening meter`), field(p, 'close', 'Closing meter'), field(p, 'test', 'Test litres'))),
        h('button', { textContent: 'Add pump', onclick: () => { r.pumps.push({}); keep(); draw(); } }), ' ', h('button', { textContent: 'Remove last pump', onclick: () => { if (r.pumps.length > 1) r.pumps.pop(); keep(); draw(); } }),
        meter)], rows: [['Pump', 'Opening', 'Closing', 'Test'], ...r.pumps.map((p, i) => [i + 1, p.open, p.close, p.test])] };
    },
    'Tank Measurements'() {
      const r = record();
      if (!r.fuel) return { nodes: [box('Store stock count', h('p', { textContent: `Current GIMIS stock: ${fmt(r.stock)} ${r.unit}` }), field(r.goods, 'count', 'Physical count in store'))], rows: [['GIMIS stock', r.stock], ['Physical count', r.goods.count]] };
      return { nodes: [box('Tank Measurements (litres)', h('div', { className: 'g' }, field(r.tank, 'opening', 'Opening dip'), field(r.tank, 'received', `Received (GIMIS: ${fmt(received(r))})`), field(r.tank, 'transferred', 'Transferred out'), field(r.tank, 'closing', 'Closing dip')))], rows: [['Opening', r.tank.opening], ['Received', r.tank.received ?? received(r)], ['Transferred', r.tank.transferred], ['Closing', r.tank.closing]] };
    },
    'GIMIS Records'() {
      const r = record(), rows = [['Date', 'Reference', 'Status', 'Quantity', 'Type'], ...(r.tx || []).map((t) => [t.date, t.ref, t.status, t.qty, t.receipt ? 'Receipt' : 'Issue'])];
      const picks = (r.groups || []).map((g) => h('label', {}, h('input', { type: 'checkbox', checked: g.on, style: 'width:auto', onchange: (e) => { g.on = e.target.checked; keep(); draw(); } }), ` ${g.status}: ${g.n} records, ${fmt(g.qty)} `));
      return { rows, nodes: [box('Counted as sales', ...(picks.length ? picks : [h('p', { textContent: 'Press "Pull from GIMIS".' })])), box(`GIMIS Records: sales ${fmt(sold(r))}`, table(rows))] };
    },
    Reconciliation() {
      const r = record(), rows = [['Check', 'Your record', 'GIMIS / expected', 'Difference', 'Result'], ...results(r)];
      return { rows, nodes: [box(`Reconciliation: ${r.name}`, table(rows), rows.length === 1 ? h('p', { textContent: 'Pull GIMIS records and enter your readings to compare.' }) : null)] };
    },
    'Evidence & Follow-ups'() {
      const r = record(), n = r.notes;
      const pic = h('input', { type: 'file', accept: 'image/*', multiple: true });
      pic.onchange = async () => {
        for (const f of pic.files) { const b = await createImageBitmap(f), s = Math.min(1, 800 / b.width), c = h('canvas', { width: b.width * s, height: b.height * s }); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); r.photos.push(c.toDataURL('image/jpeg', 0.6)); }
        keep(); draw();
      };
      return { nodes: [box('Evidence & Follow-ups', h('div', { className: 'g' }, field(n, 'remarks', 'Auditor remarks', 'area'), field(n, 'response', 'Management response', 'area'), field(n, 'action', 'Action required', 'area'), field(n, 'owner', 'Responsible person', 'text'), field(n, 'due', 'Due date', 'date')), pic, h('div', {}, ...r.photos.map((src) => h('img', { src, className: 'ev', alt: 'Evidence' }))))],
        rows: [['Remarks', n.remarks], ['Response', n.response], ['Action', n.action], ['Responsible', n.owner], ['Due', n.due], ['Photos', r.photos.length]] };
    },
    Reports() {
      const all = reports();
      const save = h('button', { className: 'p', textContent: 'Save current audit as report', onclick: () => { if (saveReport()) draw(); } });
      const list = all.map((a) => h('tr', {}, h('td', { textContent: `${a.depotName}: ${a.from} to ${a.to} (${Object.values(a.items).map((i) => i.name).join(', ')})` }),
        h('td', {}, h('button', { textContent: 'PDF', onclick: () => send('pdf', 'Audit report', report(a)) }), ' ', h('button', { textContent: 'Excel', onclick: () => send('xlsx', 'Audit report', report(a)) }), ' ',
          h('button', { textContent: 'New audit from here', onclick: () => { audit = { ...structuredClone(a), id: Date.now() }; keep(); restoreDates(); draw(); say('Audit opened.'); } }), ' ', del(() => write(`audits:${me.id}`, reports().filter((x) => x.id !== a.id))))));
      return { nodes: [box('Reports', save, ' ', h('button', { textContent: 'Start new audit', onclick: () => { audit = null; current(); keep(); draw(); } }), h('table', {}, ...list)), box('Current audit', table(report(audit)))], rows: report(audit) };
    },
  };
  function report(a) {
    if (!a) return [['No audit yet']];
    return [['Depot', a.depotName], ['Auditor', a.auditor], ['Period', `${a.from} to ${a.to}`], ['Plan', `${a.plan.ref || ''} ${a.plan.title || ''}`], ['Objective', a.plan.objective || ''], ...Object.values(a.items).flatMap((r) => [[r.name, '', '', '', ''], ['Check', 'Record', 'GIMIS', 'Difference', 'Result'], ...results(r), ['Remarks', r.notes.remarks || ''], ['Action', r.notes.action || '']])];
  }
  const send = (type, title, rows) => window.Exporter.save(`${title.replace(/\W+/g, '-')}-${$('to').value}.${type}`, window.Exporter[type](`Auditing Chams - ${title} - ${depotName()}`, rows.map((r) => r.map((c) => c ?? '')))).catch((e) => say(e.message));

  let shown;
  function draw() {
    if (!me) return;
    [...$('menu').children].forEach((b) => b.classList.toggle('on', b.textContent === page));
    const needsProduct = !['Dashboard', 'Fuel Stations & Depots', 'Reports'].includes(page);
    live = () => {};
    shown = needsProduct && !item ? { nodes: [box(page, h('p', { textContent: 'No products loaded for this depot yet.' }))], rows: [] } : views[page]();
    const entry = item && ['Audit Form', 'Pump Readings', 'Tank Measurements', 'GIMIS Records', 'Reconciliation', 'Evidence & Follow-ups'].includes(page);
    const bar = entry ? h('div', { id: 'savebar' }, h('span', { textContent: 'Entries are kept as a draft on this computer while you type. Press Save to file them under Reports.' }), h('button', { className: 'p', textContent: 'Save audit', onclick: saveReport })) : null;
    $('view').replaceChildren(...shown.nodes, ...(bar ? [bar] : []));
  }
  $('menu').replaceChildren(...PAGES.map((p) => h('button', { textContent: p, onclick: () => { page = p; draw(); } })));
  $('product').onchange = () => { item = $('product').value; draw(); };
  $('depot').onchange = useDepot;
  $('pull').onclick = pull;
  // Rows are read again at export time so they hold what was just typed; the page on screen is not redrawn.
  function exportRows() {
    if (!shown.rows.length) return shown.rows;
    const shownLive = live, rows = views[page]().rows;
    live = shownLive;
    return rows;
  }
  $('pdf').onclick = () => send('pdf', page, exportRows());
  $('xls').onclick = () => send('xlsx', page, exportRows());

  // The depot tied to the user's role. Each source is tried until one answers.
  async function roleDepot() {
    let error = '';
    for (const [name, size] of [['bins', 1], ['myVouchers', 1]]) {
      try { const id = (await call(name, { pageableParam: pageable(0, size) })).content[0]?.shopStoreUuid; if (id) return { id }; } catch (e) { error = e.message; }
    }
    return { id: '', error };
  }
  function showDepots() {
    $('depot').replaceChildren(new Option('Choose depot…', ''), ...depots.map((d) => new Option(d.name, d.uuid)));
    $('depot').value = mine;
  }
  async function start() {
    try {
      $('login').hidden = true;
      if (native) {
        $('splash').hidden = false;
        await new Promise((ok) => setTimeout(ok, 3500));
        token = (await native.Plugins.GimisLogin.login()).token;
        $('splash').hidden = true;
      }
      else if (!window.desktop) throw new Error('Open this system in the Windows or Android app.');
      me = await call('myDetails').then((r) => r.data).catch(() => null) || { id: 'gimis', fullName: 'GIMIS user' };
      $('who').textContent = `${me.fullName} | ${me.institution?.name || ''}`;
      // Saved copy first, so the dashboard opens at once.
      ({ depots = [], mine = '' } = read(`depots:${me.id}`, {}));
      showDepots(); await useDepot(); draw();
    } catch (e) { say(e.message); if (native) { $('splash').hidden = true; $('login').hidden = false; } return; }
  }
  async function refreshDepots() {
    if (!me) return;
    const before = mine;
    try {
      const role = await roleDepot();
      const list = (await everything('stores')).sort((a, b) => String(a.name).localeCompare(String(b.name)));
      depots = list; mine = role.id || mine;
      write(`depots:${me.id}`, { depots, mine });
      const chosen = $('depot').value;
      showDepots();
      if (chosen && chosen !== before) $('depot').value = chosen;
      if ($('depot').value !== chosen) await useDepot(); else draw();
      if (!mine) say(`GIMIS did not report a depot for your role${role.error ? ': ' + role.error : ''}. Choose it at the top.`);
    } catch (e) { say(e.message); }
  }
  const boot = () => start().then(refreshDepots);
  $('login').onclick = boot;
  $('out').onclick = async () => {
    if (!confirm('Sign out?')) return;
    if (window.desktop) return window.desktop.logout();
    await native?.Plugins.GimisLogin.logout(); location.reload();
  };
  boot();
})();
