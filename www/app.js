(() => {
  const G = window.GimisRules, $ = (id) => document.getElementById(id);
  const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const lab = (text, node) => h('label', {}, text, node);
  const say = (t) => { $('msg').textContent = t; };
  const fmt = (n) => (n == null ? '—' : n.toLocaleString('en', { maximumFractionDigits: 3 }));
  const native = window.Capacitor?.isNativePlatform() ? window.Capacitor : null;
  let token = null, me = null, bins = [], type = '', audit = null;

  async function call(name, variables = {}) {
    let res;
    if (window.desktop) res = await window.desktop.gimis(name, variables);
    else {
      const r = await native.Plugins.CapacitorHttp.post({ url: G.ENDPOINT, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, data: { query: G.QUERIES[name], variables } });
      res = { status: r.status, body: typeof r.data === 'string' ? JSON.parse(r.data) : r.data };
    }
    if (res.status === 401 || res.status === 403) throw new Error('Muda wa GIMIS umeisha. Bonyeza Toka, kisha ingia tena.');
    if (res.status !== 200 || res.body?.errors) throw new Error(res.body?.errors?.[0]?.message || `GIMIS imejibu ${res.status}.`);
    return Object.values(res.body.data)[0];
  }
  // Every page, or an error: a short list must never become a smaller total.
  async function everything(name, variables = {}) {
    const found = new Map();
    for (let page = 0; page < 200; page++) {
      const d = await call(name, { ...variables, pageableParam: { first: page, size: 100, sortBy: 'id', sortDirection: 'ASC' } });
      const before = found.size;
      d.content.forEach((x) => found.set(x.uuid, x));
      if (d.last || !d.content.length) { if (d.totalElements != null && found.size < d.totalElements) break; return [...found.values()]; }
      if (found.size === before) break;
    }
    throw new Error('GIMIS haikurudisha orodha kamili. Jaribu tena au punguza kipindi.');
  }

  const key = () => `audits:${me.id}`;
  const saved = () => { try { return JSON.parse(localStorage.getItem(key())) || []; } catch { return []; } };

  // ---------- Choosing what to audit ----------
  function choose(t) {
    type = t;
    document.querySelectorAll('[data-t]').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    const list = bins.filter((b) => G.isFuel(b.item.itemName) === (t === 'fuel'));
    $('items').replaceChildren(...(list.length ? list.map((b) => h('span', {}, h('label', {}, h('input', { type: 'checkbox', value: b.uuid }),
      `${b.item.itemName} (salio ${fmt(+b.currentStock)} ${b.item.unitOfMeasure || ''})`))) : [h('p', { textContent: 'Hakuna bidhaa za aina hii kwenye kituo chako.' })]));
  }
  document.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => choose(b.dataset.t); });

  $('fetch').onclick = async () => {
    const ids = [...document.querySelectorAll('#items input:checked')].map((i) => i.value);
    const from = $('from').value, to = $('to').value;
    if (!ids.length || !from || !to || to < from) return say('Chagua bidhaa, kisha tarehe ya kuanzia na ya mwisho.');
    $('fetch').disabled = true;
    try {
      const items = [];
      for (const b of bins.filter((x) => ids.includes(x.uuid))) {
        say(`Inasoma GIMIS: ${b.item.itemName}…`);
        const rows = await everything('sales', { itemId: b.item.id, startDate: from, endDate: to });
        items.push({ name: b.item.itemName, unit: b.item.unitOfMeasure || '', stock: +b.currentStock, groups: G.groupSales(rows), pumps: [{}], manual: {} });
      }
      audit = { id: Date.now(), type, from, to, store: bins[0].shopStore?.name || '', by: me.fullName, items };
      $('remarks').value = '';
      draw(); say('');
    } catch (e) { say(e.message); }
    $('fetch').disabled = false;
  };

  // ---------- Manual records against GIMIS ----------
  const verdict = (label, manual, gimis, unit) => {
    const c = G.compare(manual, gimis);
    if (!c) return h('div');
    const word = c.state === 'ok' ? 'zinalingana' : c.state === 'over' ? `zaidi ya GIMIS kwa ${fmt(c.diff)} ${unit}` : `pungufu ya GIMIS kwa ${fmt(-c.diff)} ${unit}`;
    return h('div', { className: `r ${c.state}`, textContent: `${label}: ${word}` });
  };
  function card(it) {
    const out = h('div'), total = h('p', { className: 'big' });
    const update = () => {
      const sold = G.counted(it.groups);
      total.textContent = `Mauzo ya GIMIS: ${fmt(sold)} ${it.unit}`;
      if (audit.type === 'fuel') {
        const m = G.meterSales(it.pumps);
        out.replaceChildren(h('p', { textContent: `Mauzo ya mita: ${m == null ? 'jaza usomaji sahihi wa mita zote' : fmt(m) + ' L'}` }), verdict('Mita', m, sold, 'L'));
      } else out.replaceChildren(
        verdict('Daftari la mhasibu', it.manual.ledger, sold, it.unit),
        verdict('Ripoti ya mauzo ya wagavi', it.manual.report, sold, it.unit),
        verdict('Hesabu ya stoo (dhidi ya salio la GIMIS la sasa)', it.manual.count, it.stock, it.unit));
    };
    const input = (obj, k, text) => lab(text, h('input', { type: 'number', min: 0, step: 'any', value: obj[k] ?? '', oninput: (e) => { obj[k] = e.target.value; update(); } }));
    const statuses = h('div', {}, ...it.groups.map((g) => h('label', {}, h('input', { type: 'checkbox', checked: g.on, onchange: (e) => { g.on = e.target.checked; update(); } }),
      `${g.status}: miamala ${g.n}, jumla ${fmt(g.qty)}`)));
    const pumps = h('div');
    const pumpRow = (p, i) => h('div', { className: 'row' }, h('b', { textContent: `Mita ${i + 1}` }), input(p, 'open', 'Usomaji wa mwanzo'), input(p, 'close', 'Usomaji wa mwisho'), input(p, 'test', 'Lita za majaribio'));
    const paint = () => pumps.replaceChildren(...it.pumps.map(pumpRow));
    let manual;
    if (audit.type === 'fuel') {
      paint();
      manual = h('div', {}, pumps, h('div', { className: 'row' },
        h('button', { type: 'button', textContent: '+ Ongeza mita', onclick: () => { it.pumps.push({}); paint(); update(); } }),
        h('button', { type: 'button', textContent: 'Ondoa mita ya mwisho', onclick: () => { if (it.pumps.length > 1) { it.pumps.pop(); paint(); update(); } } })));
    } else manual = h('div', { className: 'row' }, input(it.manual, 'ledger', 'Mauzo: daftari la mhasibu'), input(it.manual, 'report', 'Mauzo: ripoti ya wagavi'), input(it.manual, 'count', 'Kiasi kilichopo stoo sasa'));
    update();
    return h('div', { className: 'card' }, h('h3', { textContent: it.name }), total,
      h('details', { open: !it.groups.some((g) => g.on) && it.groups.length > 0 }, h('summary', { textContent: 'Miamala inayohesabiwa kama mauzo' }), statuses), manual, out);
  }
  function draw() {
    $('work').hidden = false;
    $('cards').replaceChildren(h('p', { textContent: `${audit.store} | ${audit.from} hadi ${audit.to} | Mkaguzi: ${audit.by}` }), ...audit.items.map(card));
  }

  function history() {
    const all = saved();
    $('hist').hidden = !all.length;
    $('saved').replaceChildren(...all.map((a) => h('button', { textContent: `${a.from} hadi ${a.to}: ${a.items.map((i) => i.name).join(', ')}`,
      onclick: () => { audit = structuredClone(a); $('remarks').value = a.remarks || ''; draw(); } })));
  }
  $('save').onclick = () => {
    audit.remarks = $('remarks').value;
    try { localStorage.setItem(key(), JSON.stringify([audit, ...saved().filter((a) => a.id !== audit.id)])); history(); say('Umehifadhiwa kwenye kifaa hiki.'); }
    catch { say('Haikuhifadhiwa: hifadhi ya kifaa imejaa.'); }
  };
  $('print').onclick = () => print();
  $('print').hidden = !!native;

  // ---------- Sign in is GIMIS's own page ----------
  async function start() {
    try {
      $('login').hidden = true;
      if (native) token = (await native.Plugins.GimisLogin.login()).token;
      else if (!window.desktop) throw new Error('Fungua mfumo huu kupitia app ya Windows au Android.');
      me = (await call('myDetails')).data;
      $('who').textContent = `${me.fullName} | ${me.institution?.name || ''}`;
      say('Inasoma bidhaa za kituo chako…');
      bins = await everything('bins');
      $('who').textContent = `${me.fullName} | ${bins[0]?.shopStore?.name || me.institution?.name || ''}`;
      $('pick').hidden = false; choose('fuel'); history();
      say(bins.length ? '' : 'Akaunti hii haina bin card za kituo kwenye GIMIS.');
    } catch (e) { say(e.message || 'Login haikukamilika.'); if (native) $('login').hidden = false; }
  }
  $('login').onclick = start;
  $('out').onclick = async () => {
    if (!confirm('Utoke? Kazi ambayo haijahifadhiwa itapotea.')) return;
    if (window.desktop) return window.desktop.logout();
    await native?.Plugins.GimisLogin.logout(); location.reload();
  };
  start();
})();
