// Step 10: head-office dashboard and station map, for the audit team leader.
(() => {
  const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const svg = (tag, attrs, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };
  const filter = { from: '', to: '', region: '' };
  const FILL = { R: '#dc2626', Y: '#e8a100', G: '#12a150', '': '#8a94a6' };
  const WORD = { R: 'Red', Y: 'Yellow', G: 'Green', '': 'Not audited' };
  const TOWNS = [['Dar es Salaam', -6.82, 39.27], ['Dodoma', -6.17, 35.74], ['Mwanza', -2.52, 32.9], ['Arusha', -3.37, 36.68], ['Mbeya', -8.91, 33.46], ['Kigoma', -4.88, 29.63], ['Mtwara', -10.27, 40.18], ['Morogoro', -6.82, 37.66], ['Tabora', -5.02, 32.83], ['Songea', -10.68, 35.65]];
  const L = (v) => v.toLocaleString('en', { maximumFractionDigits: 0 });
  const button = h('button', { id: 'hqb', hidden: true, textContent: 'Head Office & Map' });
  $('syncb').before(button);

  const stationList = () => new Promise((ok, no) => {
    const o = indexedDB.open('champs_reg', 1);
    o.onsuccess = () => { const r = o.result.transaction('s').objectStore('s').getAll(); r.onsuccess = () => { Promise.all(r.result.map((x) => Vault.openRow('champs_reg', x))).then(ok, no); o.result.close(); }; r.onerror = () => no(r.error); };
    o.onerror = () => no(o.error);
  });
  const table = (head, rows) => h('table', {}, h('tr', {}, ...head.map((t) => h('th', { textContent: t }))), ...rows.map((r) => h('tr', {}, ...r.map((c) => (c instanceof Node ? h('td', {}, c) : h('td', { textContent: c }))))));
  const badge = (c) => h('span', { className: `badge ${c === 'G' ? 'ok' : c === 'Y' ? 'warn' : c === 'R' ? 'bad' : ''}`, textContent: WORD[c] });

  // An offline position plot: longitude 29..41 east, latitude 1..12 south.
  function map(stations, data, info) {
    const x = (lng) => (lng - 29) * 60, y = (lat) => (-1 - lat) * 60 + 10;
    const root = svg('svg', { viewBox: '0 0 730 690', class: 'map', role: 'img', 'aria-label': 'Station positions' });
    for (let lng = 30; lng <= 40; lng += 2) root.append(svg('line', { x1: x(lng), y1: 0, x2: x(lng), y2: 690, class: 'grid-line' }), svg('text', { x: x(lng) + 3, y: 685 }, `${lng}°E`));
    for (let lat = -2; lat >= -12; lat -= 2) root.append(svg('line', { x1: 0, y1: y(lat), x2: 730, y2: y(lat), class: 'grid-line' }), svg('text', { x: 3, y: y(lat) - 3 }, `${-lat}°S`));
    for (const [name, lat, lng] of TOWNS) root.append(svg('rect', { x: x(lng) - 2, y: y(lat) - 2, width: 4, height: 4, fill: '#64748b' }), svg('text', { x: x(lng) + 5, y: y(lat) + 12 }, name));
    for (const s of stations) {
      if (!s.lat) continue;
      const r = data.byStation.find((b) => b.name === s.name);
      const colour = r?.colour || '';
      const text = `${s.name} (${s.region}): ${r ? `${r.audits} audit(s), last ${r.lastDate}, ${WORD[colour] === 'Not audited' ? 'incomplete' : WORD[colour]}, open actions ${r.open}` : 'not audited in this period'}. GPS ${s.lat}, ${s.lng}`;
      const dot = svg('circle', { cx: x(+s.lng), cy: y(+s.lat), r: 8, fill: FILL[colour], tabindex: 0, class: 'dot' }, svg('title', {}, text));
      dot.onclick = dot.onfocus = () => { info.textContent = text; };
      root.append(dot);
    }
    return root;
  }

  async function view() {
    if (Auth.user?.role !== 'lead') return;
    const registered = await stationList();
    const data = ReportRules.summary(all, registered, filter, PlanRules.today());
    const stations = registered.filter((s) => s.active && (!filter.region || s.region === filter.region));
    $('dash').hidden = $('audit').hidden = true;
    $('acct').hidden = false;
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b === button));
    const input = (key, label) => h('label', {}, label, h('input', { type: 'date', value: filter[key], onchange: (e) => { filter[key] = e.target.value; view(); } }));
    const region = h('select', { onchange: (e) => { filter.region = e.target.value; view(); } }, new Option('All regions', ''), ...[...new Set(registered.map((s) => s.region))].sort().map((r) => new Option(r, r)));
    region.value = filter.region;
    const cards = [['Audits', data.audits, '#0a63e6'], ['Approved', data.approved, '#12a150'], ['Stations audited', `${data.registered - data.notAudited.length} of ${data.registered}`, '#0a63e6'], ['Red audits', data.red, '#dc2626'], ['Yellow audits', data.yellow, '#e8a100'],
      ['Unaccounted sales (L)', L(data.shortage), '#dc2626'], ['Tank shortage (L)', L(data.tankLoss), '#dc2626'], ['Overdue actions', `${data.overdue} of ${data.open} open`, '#e8a100']];
    const card = (title, ...kids) => h('article', {}, h('h2', { textContent: title }), ...kids);
    const info = h('p', { role: 'status', textContent: 'Select a station on the map.' });
    const csv = () => {
      // A leading = + - @ would be run as a formula by spreadsheet programs.
      const cell = (v) => `"${String(v).replace(/^[=+\-@\t]/, "'$&").replace(/"/g, '""')}"`;
      const lines = [['Station', 'Region', 'Last audit', 'Result', 'Audits', 'Approved', 'Unaccounted sales L', 'Tank shortage L', 'Open actions', 'Overdue'],
        ...data.byStation.map((s) => [s.name, s.region, s.lastDate, WORD[s.colour], s.audits, s.approved, s.shortage, s.tankLoss, s.open, s.overdue])];
      return new TextEncoder().encode(`\uFEFF${lines.map((l) => l.map(cell).join(',')).join('\r\n')}`);
    };
    const download = h('button', { type: 'button', textContent: 'Download station table (CSV)', hidden: !!window.Capacitor?.isNativePlatform(), onclick: () => {
      const url = URL.createObjectURL(new Blob([csv()], { type: 'text/csv' }));
      h('a', { href: url, download: 'gpsa-head-office.csv' }).click();
    } });
    $('acct').replaceChildren(
      card('Head Office Dashboard', h('div', { className: 'g' }, input('from', 'Period ending from'), input('to', 'Period ending to'), h('label', {}, 'Region', region)),
        h('p', { className: 'hint', textContent: 'Shows the audits on this device. Press Sync first for the latest. Totals include audits not yet approved.' }),
        h('div', { className: 'cards' }, ...cards.map(([t, v, c]) => { const e = h('div', { className: 'card' }, t, h('b', { textContent: v })); e.style.borderColor = c; return e; }))),
      card('Station Map', h('p', { className: 'hint', textContent: 'Position plot by GPS with main towns for guidance (not a road map). Colour shows the latest audit in the period.' }), map(stations, data, info), info,
        ...(stations.some((s) => !s.lat) ? [h('p', { className: 'hint', textContent: `No GPS recorded: ${stations.filter((s) => !s.lat).map((s) => s.name).join(', ')}` })] : [])),
      card('Stations by risk', table(['Station', 'Region', 'Last audit', 'Result', 'Unaccounted L', 'Tank short L', 'Open / overdue'], data.byStation.map((s) => [s.name, s.region, s.lastDate, badge(s.colour), L(s.shortage), L(s.tankLoss), `${s.open} / ${s.overdue}`])), download),
      card('By region', table(['Region', 'Audits', 'Red', 'Yellow', 'Unaccounted L', 'Tank short L', 'Open actions'], data.byRegion.map((r) => [r.name, r.audits, r.red, r.yellow, L(r.shortage), L(r.tankLoss), r.open]))),
      card(`Not audited in this period (${data.notAudited.length})`, h('p', { textContent: data.notAudited.join(', ') || 'Every registered station has an audit.' })));
  }
  button.onclick = view;
  // Shown only to the team leader, once signed in.
  const start = window.startApp;
  window.startApp = async () => { await start(); button.hidden = Auth.user?.role !== 'lead'; };
})();
