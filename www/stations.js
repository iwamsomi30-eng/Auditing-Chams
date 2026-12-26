// Step 4: register of fuel stations, tanks and pumps. Saved on the device first, then shared through the server.
(() => {
  const R = window.StationRules;
  const refreshResults = window.show;   // the reconciliation refresh from app.js
  const uid = () => crypto.randomUUID();
  const canEdit = () => ['lead', 'admin'].includes(Auth.user?.role);
  const canSee = (s) => canEdit() || [...Auth.user.stations, ...Plans.stations()].some((n) => R.key(n) === R.key(s.name));

  // Local database (separate from audits, so existing audit data is untouched).
  const opened = new Promise((ok, no) => {
    const o = indexedDB.open('champs_reg', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('s', { keyPath: 'id' });
    o.onsuccess = () => ok(o.result);
    o.onerror = () => no(o.error);
  });
  const tx = async (mode, run) => {
    const db = await opened;
    return run(Vault.box('champs_reg', (m) => db.transaction('s', m).objectStore('s'))(mode));
  };
  const getAll = () => tx('readonly', (s) => s.getAll());
  const get = (id) => tx('readonly', (s) => s.get(id));
  const put = (v) => tx('readwrite', (s) => s.put(v));
  const visible = async () => (await getAll()).filter(canSee).sort((a, b) => a.name.localeCompare(b.name));

  let cache = [];   // visible stations, used by the audit form and the dashboard

  async function refresh() {
    cache = await visible();
    $('stationNames').replaceChildren(...cache.filter((s) => s.active).map((s) => new Option(s.name)));
  }

  // ---------- Screens ----------
  const expired = (p) => p.wmaExpiry && p.wmaExpiry < new Date().toISOString().slice(0, 10);
  const input = (name, label, value = '', type = 'text', extra = '') =>
    `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" autocomplete="off" ${extra}></label>`;
  const screen_ = (html) => {
    $('dash').hidden = $('audit').hidden = true;
    $('acct').hidden = false;
    $('acct').innerHTML = html;
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.id === 'stb'));
    scrollTo(0, 0);
  };

  async function listView(note = '') {
    if (!Auth.user) return;
    await refresh();
    const count = (rows) => rows.filter((r) => r.active).length;
    const rows = cache.map((s) => {
      const late = s.pumps.filter((p) => p.active && expired(p)).length;
      return `<tr data-find="${esc(R.key(`${s.name} ${s.code} ${s.region} ${s.district}`))}">
        <td><b>${esc(s.name)}</b><br><small>${esc(s.code)}</small></td>
        <td>${esc(s.region)}<br><small>${esc(s.district)}</small></td>
        <td>${count(s.tanks)}</td><td>${count(s.pumps)}${late ? ` <span class="badge bad">${late} WMA expired</span>` : ''}</td>
        <td><span class="badge ${s.active ? 'ok' : ''}">${s.active ? 'Active' : 'Inactive'}</span>${s.dirty ? ' <small>not synced</small>' : ''}</td>
        <td><button data-id="${esc(s.id)}">${canEdit() ? 'Edit' : 'View'}</button></td></tr>`;
    }).join('');

    screen_(`<article><h2>Fuel Stations (${cache.length})</h2><p role="status">${esc(note)}</p>
      <div class="bar-row"><input id="sq" type="search" placeholder="Search name, code or region">${canEdit() ? '<button class="p" id="sadd">Register station</button>' : ''}</div>
      ${cache.length ? `<table><tr><th>Station</th><th>Region</th><th>Tanks</th><th>Pumps</th><th>Status</th><th></th></tr>${rows}</table>` : '<p>No stations registered yet.</p>'}</article>`);

    $('sq').oninput = (e) => {
      const q = R.key(e.target.value);
      $('acct').querySelectorAll('tr[data-find]').forEach((tr) => { tr.hidden = !tr.dataset.find.includes(q); });
    };
    if (canEdit()) $('sadd').onclick = () => editView({ id: uid(), active: true, tanks: [], pumps: [] });
    $('acct').querySelectorAll('[data-id]').forEach((b) => { b.onclick = async () => editView(await get(b.dataset.id)); });
  }

  function tankRow(t) {
    return `<fieldset class="g row tank" data-id="${esc(t.id)}">
      ${input('name', 'Tank name', t.name, 'text', 'maxlength="30"')}
      <label>Fuel<select name="fuel">${R.FUELS.map((f) => `<option${f === t.fuel ? ' selected' : ''}>${f}</option>`).join('')}</select></label>
      ${input('capacity', 'Capacity (litres)', t.capacity, 'number', 'min="1" step="any"')}
      <label class="check"><input name="active" type="checkbox"${t.active ? ' checked' : ''}> In use</label></fieldset>`;
  }

  function pumpRowHtml(p, tanks) {
    const options = tanks.map((t) => `<option value="${esc(t.id)}"${t.id === p.tankId ? ' selected' : ''}>${esc(t.name || 'Unnamed tank')} (${esc(t.fuel)})</option>`).join('');
    return `<fieldset class="g row pumpreg" data-id="${esc(p.id)}">
      ${input('name', 'Pump / nozzle', p.name, 'text', 'maxlength="30"')}
      <label>Fed by tank<select name="tankId"><option value="">Choose...</option>${options}</select></label>
      ${input('serial', 'Meter serial number', p.serial)}
      ${input('wmaExpiry', 'WMA verification expires', p.wmaExpiry, 'date')}
      <label class="check"><input name="active" type="checkbox"${p.active ? ' checked' : ''}> In use</label></fieldset>`;
  }

  const rowValues = (row) => {
    const v = { id: row.dataset.id };
    row.querySelectorAll('input,select').forEach((e) => { v[e.name] = e.type === 'checkbox' ? e.checked : e.value; });
    return v;
  };

  function editView(station) {
    const s = { ...R.clean(station), rev: station.rev };
    const saved = !!station.name;
    const editable = canEdit() && !station.conflict;
    screen_(`<form id="sf" novalidate><article><h2>${saved ? esc(s.name) : 'Register station'}</h2><div class="g">
        ${input('name', 'Station name', s.name, 'text', saved ? 'readonly title="Audits and user assignments use this name"' : 'maxlength="80"')}
        ${input('code', 'Depot code', s.code)}${input('region', 'Region', s.region)}${input('district', 'District', s.district)}
        ${input('manager', 'Station manager', s.manager)}${input('phone', 'Phone', s.phone, 'tel')}
        ${input('lat', 'Latitude', s.lat, 'number', 'step="any"')}${input('lng', 'Longitude', s.lng, 'number', 'step="any"')}
        ${input('gimisUuid', 'GIMIS store UUID (optional)', s.gimisUuid)}
        <label class="check"><input name="active" type="checkbox"${s.active ? ' checked' : ''}> Station is operating</label></div>
        ${editable ? '<button type="button" id="gps">Use my current location</button>' : ''}</article>
      <article><h2>Tanks</h2><div id="tanks">${s.tanks.map(tankRow).join('')}</div>${editable ? '<button type="button" id="addT">Add tank</button>' : ''}</article>
      <article><h2>Pumps</h2><div id="regPumps">${s.pumps.map((p) => pumpRowHtml(p, s.tanks)).join('')}</div>${editable ? '<button type="button" id="addN">Add pump</button>' : ''}</article>
      ${editable ? '<button class="p">Save station</button>' : ''} <button type="button" id="back">Back to list</button> <b role="alert"></b></form>`);

    const f = $('sf');
    const say = (m) => { f.querySelector('[role=alert]').textContent = m; };
    const tanks = () => [...f.querySelectorAll('.tank')].map(rowValues);
    $('back').onclick = () => listView();
    if (!editable) {
      f.querySelectorAll('input,select').forEach((e) => { e.disabled = true; });
      f.onsubmit = (e) => e.preventDefault();
      return;
    }

    $('addT').onclick = () => $('tanks').insertAdjacentHTML('beforeend', tankRow({ id: uid(), name: `Tank ${tanks().length + 1}`, active: true }));
    $('addN').onclick = () => {
      if (!tanks().length) return say('Add a tank first: every pump draws from a tank.');
      const n = f.querySelectorAll('.pumpreg').length + 1;
      $('regPumps').insertAdjacentHTML('beforeend', pumpRowHtml({ id: uid(), name: `Pump ${n}`, active: true }, tanks()));
    };
    // Keep the tank choices of every pump up to date while tanks are being typed.
    $('tanks').oninput = () => f.querySelectorAll('.pumpreg').forEach((row) => {
      row.outerHTML = pumpRowHtml(rowValues(row), tanks());
    });
    $('gps').onclick = () => navigator.geolocation.getCurrentPosition(
      ({ coords }) => { f.elements.lat.value = coords.latitude.toFixed(6); f.elements.lng.value = coords.longitude.toFixed(6); },
      () => say('Location is not available. Type the coordinates instead.'),
      { enableHighAccuracy: true, timeout: 15000 });

    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!canEdit()) return say('Your role cannot edit stations.');
      const own = (n) => f.querySelector(`article:first-child [name="${n}"]`);
      const next = R.clean({
        id: s.id,
        ...Object.fromEntries(['name', 'code', 'region', 'district', 'manager', 'phone', 'lat', 'lng', 'gimisUuid'].map((n) => [n, own(n).value])),
        active: own('active').checked,
        tanks: tanks(),
        pumps: [...f.querySelectorAll('.pumpreg')].map(rowValues),
      });
      if ((own('lat').validity.badInput || own('lng').validity.badInput)) return say('Coordinates must be numbers.');
      const problem = R.validate(next, await getAll());
      if (problem) return say(problem);
      await put({ ...next, rev: s.rev || 0, dirty: Auth.user.u, edit: Date.now() });
      await logEv(`${saved ? 'Updated' : 'Registered'} station ${next.name}`);
      await listView(`${next.name} saved.`);
      dash();
      sync();
    };
  }

  // ---------- Audit form ----------
  // Choosing a registered station and fuel fills in the pumps, without overwriting typed readings.
  function fillPumps() {
    const station = cache.find((s) => R.key(s.name) === R.key($('kituo').value));
    cur.stationId = station?.id;
    if (!station || Auth.user.role === 'manager') return;
    const known = new Set(station.pumps.map((p) => p.name));
    const rows = read().pumps;
    if (rows.some((p) => p.m1 || p.m2 || p.test || (p.jina && !known.has(p.jina)))) return;
    const tankFuel = Object.fromEntries(station.tanks.map((t) => [t.id, t.fuel]));
    const pumps = station.pumps.filter((p) => p.active && tankFuel[p.tankId] === $('mafuta').value);
    if (pumps.length && pumps.map((p) => p.name).join() === rows.map((p) => p.jina).join()) return;
    $('pumps').textContent = '';
    (pumps.length ? pumps.map((p) => ({ jina: p.name })) : [{}]).forEach(pumpRow);
    refreshResults();
  }

  // ---------- Synchronisation ----------
  async function push(c, s) {
    const d = await api(c, 'PUT', `/station/${s.id}`, { station: R.clean(s), baseRev: s.rev || 0 });
    const now = await get(s.id);
    if (d.conflict) await put({ ...d.station, rev: d.rev, conflict: { mine: now } });
    else if (now.edit === s.edit) await put({ ...d.station, rev: d.rev });
    else await put({ ...now, rev: d.rev });
  }

  window.Stations = {
    refresh,
    find: (name) => cache.find((s) => R.key(s.name) === R.key(name)),
    list: async () => (await getAll()).filter(canSee),
    async sync(c) {
      const me = Auth.user;
      let refused = 0;
      for (const s of await getAll()) {
        if (s.dirty !== me.u || s.conflict) continue;
        try { await push(c, s); } catch (e) {
          if (![400, 403].includes(e.status)) throw e;
          refused++;
          await put({ ...await get(s.id), syncError: e.message });
        }
      }
      for (const { rev, station } of (await api(c, 'GET', '/stations')).stations) {
        const have = await get(station.id);
        if (!have?.dirty && !have?.conflict && !(have?.rev >= rev)) await put({ ...station, rev });
      }
      await refresh();
      return refused;
    },
    async counts() {
      const rows = await visible();
      return { waiting: rows.filter((s) => s.dirty).length, conflicts: rows.filter((s) => s.conflict).length };
    },
    // Station part of the Sync screen.
    async renderSync(container, redraw) {
      const rows = await visible();
      const summary = (s) => `${s.tanks.filter((t) => t.active).length} tanks, ${s.pumps.filter((p) => p.active).length} pumps, ${s.region}${s.active ? '' : ', inactive'}`;
      const waiting = rows.filter((s) => s.dirty).map((s) =>
        `<p><b>${esc(s.name)}</b> ${s.syncError ? `<span class="badge bad">${esc(s.syncError)}</span>` : ''}</p>`).join('');
      const conflicts = rows.filter((s) => s.conflict).map((s) => `<article><h2>Station changed on two devices: ${esc(s.name)}</h2>
        <p>This device: ${esc(summary(s.conflict.mine))}<br>Server: ${esc(summary(s))}</p>
        <button data-station="${esc(s.id)}" data-keep="mine">Keep this device's version</button>
        <button data-station="${esc(s.id)}" data-keep="server">Keep server version</button></article>`).join('');
      container.insertAdjacentHTML('beforeend', (waiting ? `<article><h2>Stations waiting to be sent</h2>${waiting}</article>` : '') + conflicts);
      container.querySelectorAll('[data-station]').forEach((b) => {
        b.onclick = async () => {
          const s = await get(b.dataset.station);
          if (!confirm('This cannot be undone. Continue?')) return;
          const { conflict, ...server } = s;
          await put(b.dataset.keep === 'mine' ? { ...R.clean(conflict.mine), rev: s.rev, dirty: Auth.user.u, edit: Date.now() } : server);
          await logEv(`Resolved station conflict: ${s.name}`);
          await sync();
          redraw();
        };
      });
    },
  };

  // ---------- Wiring ----------
  $('stb').onclick = () => listView();
  for (const id of ['kituo', 'mafuta']) $(id).addEventListener('change', fillPumps);

  const baseDash = dash;
  window.dash = () => {
    baseDash();
    $('cards').insertAdjacentHTML('afterbegin', `<div class="card" style="border-color:#0a63e6">Registered Stations<b>${cache.filter((s) => s.active).length}</b></div>`);
  };
  const baseStart = window.startApp;
  window.startApp = async () => { await refresh(); await baseStart(); };
})();
