// Step 5: secret audit planning. Only the team leader plans; a team sees its own plan from the reveal date.
// Station names and dates are never written to the activity log, because the administrator can read it.
(() => {
  const R = window.PlanRules;
  const isLead = () => Auth.user?.role === 'lead';
  const allowed = () => !!Auth.user && R.AUDITOR_ROLES.includes(Auth.user.role);

  const opened = new Promise((ok, no) => {
    const o = indexedDB.open('champs_plan', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('p', { keyPath: 'id' });
    o.onsuccess = () => ok(o.result);
    o.onerror = () => no(o.error);
  });
  const tx = async (mode, run) => {
    const db = await opened;
    return run(Vault.box('champs_plan', (m) => db.transaction('p', m).objectStore('p'))(mode));
  };
  const getAll = () => tx('readonly', (s) => s.getAll());
  const get = (id) => tx('readonly', (s) => s.get(id));
  const put = (v) => tx('readwrite', (s) => s.put(v));
  const del = (id) => tx('readwrite', (s) => s.delete(id));

  let cache = []; // plans the signed-in user may see

  async function refresh() {
    cache = !allowed() ? [] : (await getAll())
      .filter((p) => isLead() || R.isMember(p, Auth.user))
      .sort((a, b) => a.visitFrom.localeCompare(b.visitFrom));
  }

  // ---------- Helpers ----------
  const audits = () => (db ? req(store('readonly').getAll()) : Promise.resolve([]));
  const linked = (all_, p) => all_.filter((a) => a.planId === p.id);
  function state(p, done) {
    if (p.cancelled) return ['Cancelled', ''];
    const complete = p.fuels.every((f) => done.some((a) => a.mafuta === f && a.hali === 'Completed'));
    if (complete) return ['Completed', 'ok'];
    if (done.length) return ['In progress', 'warn'];
    if (p.visitTo < R.today()) return ['Overdue', 'bad'];
    return ['Planned', ''];
  }
  const screen_ = (html) => {
    $('dash').hidden = $('audit').hidden = true;
    $('acct').hidden = false;
    $('acct').innerHTML = html;
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.id === 'plb'));
    scrollTo(0, 0);
  };
  const field = (name, label, value, type = 'date', extra = '') =>
    `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const check = (name, value, label, on) =>
    `<label class="check"><input type="checkbox" name="${name}" value="${esc(value)}"${on ? ' checked' : ''}> ${esc(label)}</label>`;

  // Auditors who can be put on a team: accounts on this device plus those known to the server.
  async function auditors() {
    const found = new Map();
    for (const x of JSON.parse(localStorage.getItem('team') || '[]')) found.set(x.u, x);
    for (const x of await rq(us('users').getAll())) if (!x.off && !expired(x)) found.set(x.u, x);
    return [...found.values()].filter((x) => R.AUDITOR_ROLES.includes(x.role)).sort((a, b) => a.u.localeCompare(b.u));
  }

  // ---------- List ----------
  async function listView(note = '') {
    if (!allowed()) return;
    await refresh();
    const all_ = await audits();
    const rows = cache.map((p) => {
      const done = linked(all_, p);
      const [label, tone] = state(p, done);
      const start = p.cancelled ? '' : p.fuels.map((f) => {
        const a = done.find((x) => x.mafuta === f);
        return `<button data-run="${esc(p.id)}" data-fuel="${f}">${a ? 'Open' : 'Start'} ${f}</button>`;
      }).join(' ');
      return `<tr data-state="${label}">
        <td><b>${esc(p.station)}</b><br><small>${p.priority === 'Normal' ? '' : `<span class="badge bad">${p.priority}</span> `}${p.fuels.join(', ')}</small></td>
        <td>${p.visitFrom}<br><small>to ${p.visitTo}</small></td><td>${p.periodFrom}<br><small>to ${p.periodTo}</small></td>
        <td>${esc(p.team.join(', '))}${isLead() ? `<br><small>visible to team from ${p.revealFrom}</small>` : ''}</td>
        <td><span class="badge ${tone}">${label}</span>${p.dirty ? ' <small>not synced</small>' : ''}${p.notes ? `<br><small>${esc(p.notes)}</small>` : ''}</td>
        <td>${start}${isLead() ? ` <button data-edit="${esc(p.id)}">Edit</button>` : ''}</td></tr>`;
    }).join('');

    screen_(`<article><h2>${isLead() ? 'Secret Audit Plan' : 'My Assigned Audits'}</h2><p role="status">${esc(note)}</p>
      <div class="bar-row">${isLead() ? '<button class="p" id="padd">Plan an audit</button>' : ''}
      <select id="pf" aria-label="Filter by status"><option value="">All statuses</option>${['Planned', 'In progress', 'Overdue', 'Completed', 'Cancelled'].map((s) => `<option>${s}</option>`).join('')}</select></div>
      ${cache.length ? `<table><tr><th>Station</th><th>Visit</th><th>Audited period</th><th>Team</th><th>Status</th><th></th></tr>${rows}</table>` : '<p>No audits planned for you.</p>'}
      <p><small>Confidential. Do not share with station staff.</small></p></article>`);

    $('pf').onchange = (e) => $('acct').querySelectorAll('tr[data-state]').forEach((tr) => {
      tr.hidden = !!e.target.value && tr.dataset.state !== e.target.value;
    });
    if (isLead()) $('padd').onclick = () => editView({ id: crypto.randomUUID(), fuels: ['Diesel'], team: [] });
    $('acct').querySelectorAll('[data-edit]').forEach((b) => { b.onclick = async () => editView(await get(b.dataset.edit)); });
    $('acct').querySelectorAll('[data-run]').forEach((b) => { b.onclick = () => run(b.dataset.run, b.dataset.fuel); });
  }

  // ---------- Create / edit (team leader only) ----------
  async function editView(plan) {
    if (!isLead()) return;
    const p = { ...R.clean(plan), rev: plan.rev };
    const saved = !!plan.station;
    const stations = (await Stations.list()).filter((s) => s.active || s.name === p.station);
    const all_ = await audits();
    const last = (name) => all_.filter((a) => norm(a.kituo) === norm(name)).map((a) => a.hadi).sort().at(-1) || '';
    stations.sort((a, b) => last(a.name).localeCompare(last(b.name))); // never or longest ago first
    const team = await auditors();

    screen_(`<form id="pform" novalidate><article><h2>${saved ? 'Edit plan' : 'Plan an audit'}</h2><div class="g">
        <label>Station<select name="station"><option value="">Choose...</option>${stations.map((s) => `<option value="${esc(s.name)}"${s.name === p.station ? ' selected' : ''}>${esc(s.name)} (${last(s.name) ? `audited to ${last(s.name)}` : 'never audited'})</option>`).join('')}</select></label>
        <label>Priority<select name="priority">${['Normal', 'High', 'Urgent'].map((v) => `<option${v === p.priority ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        ${field('periodFrom', 'Audited period from', p.periodFrom)}${field('periodTo', 'Audited period to', p.periodTo)}
        ${field('visitFrom', 'Visit from', p.visitFrom)}${field('visitTo', 'Visit to', p.visitTo)}
        ${field('revealFrom', 'Team sees the plan from', p.revealFrom)}</div>
        <button type="button" id="rand">Pick a station at random</button></article>
      <article><h2>Fuel and team</h2><div class="g">${R.FUELS.map((f) => check('fuels', f, f, p.fuels.includes(f))).join('')}</div><hr>
        <div class="g">${team.map((x) => check('team', x.u, `${x.name || x.u} (${ROLES[x.role]})`, p.team.includes(x.u))).join('') || '<p>No auditor accounts yet. Create them under Users, or connect to the server and sync.</p>'}</div>
        <label>Instructions to the team<textarea name="notes" maxlength="1000">${esc(p.notes)}</textarea></label></article>
      ${saved ? `<article><h2>Cancel this plan</h2>${check('cancelled', 'yes', 'Cancelled', p.cancelled)}<label>Reason<input name="cancelReason" maxlength="200" value="${esc(p.cancelReason)}"></label></article>` : ''}
      <button class="p">Save plan</button> <button type="button" id="back">Back</button> <b role="alert"></b></form>`);

    const f = $('pform');
    const say = (m) => { f.querySelector('[role=alert]').textContent = m; };
    $('back').onclick = () => listView();
    $('rand').onclick = () => {
      const free = stations.filter((s) => s.active);
      if (!free.length) return say('Register a station first.');
      f.elements.station.value = free[crypto.getRandomValues(new Uint32Array(1))[0] % free.length].name;
    };
    // By default the team learns of a visit one day before it starts.
    f.elements.visitFrom.onchange = (e) => {
      if (!e.target.value) return;
      if (!f.elements.visitTo.value) f.elements.visitTo.value = e.target.value;
      const d = new Date(`${e.target.value}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 1);
      f.elements.revealFrom.value = d.toISOString().slice(0, 10);
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!isLead()) return say('Only the audit team leader can plan audits.');
      const data = new FormData(f);
      const next = R.clean({
        ...Object.fromEntries(data), id: p.id, fuels: data.getAll('fuels'), team: data.getAll('team'), cancelled: data.has('cancelled'),
      });
      const others = await getAll();
      const problem = R.validate(next, others);
      if (problem) return say(problem);
      if (!saved && next.visitTo < R.today()) return say('The visit dates are in the past.');
      const late = team.find((x) => next.team.includes(x.u) && x.role === 'external' && x.until < next.visitTo);
      if (late) return say(`Access for ${late.u} ends before the visit.`);
      const busy = next.cancelled ? [] : next.team.filter((u) => others.some((o) => o.id !== next.id && !o.cancelled && o.team.includes(u) && R.overlaps(o, next)));
      if (busy.length && !confirm(`Already booked on those days: ${busy.join(', ')}. Save anyway?`)) return;
      await put({ ...next, rev: p.rev || 0, dirty: Auth.user.u, edit: Date.now() });
      await logEv(`Saved audit plan ${next.id.slice(0, 8)}`);
      await listView('Plan saved.');
      dash();
      sync();
    };
  }

  // ---------- Start the audit from a plan ----------
  async function run(id, fuel) {
    await refresh();
    const p = cache.find((x) => x.id === id);
    if (!p || p.cancelled) return listView('This plan is no longer available.');
    const existing = linked(await audits(), p).find((a) => a.mafuta === fuel && Auth.canSee(a));
    go('audit', '0');
    if (existing) return open_(existing);
    open_({ id: Date.now() + '', planId: p.id, kituo: p.station, mafuta: fuel, kuanzia: p.periodFrom, hadi: p.periodTo });
    $('mafuta').dispatchEvent(new Event('change')); // fills the registered pumps
    $('msg').textContent = 'New audit from the plan. Enter the readings and press Save.';
  }

  // ---------- Synchronisation ----------
  async function push(c, p) {
    const d = await api(c, 'PUT', `/plan/${p.id}`, { plan: R.clean(p), baseRev: p.rev || 0 });
    const now = await get(p.id);
    if (d.conflict) await put({ ...now, conflict: { ...d.plan, rev: d.rev } });
    else if (now.edit === p.edit) await put({ ...d.plan, rev: d.rev });
    else await put({ ...now, rev: d.rev });
  }

  window.Plans = {
    member: (a) => cache.some((p) => p.id === a.planId && R.isMember(p, Auth.user)),
    allows: (a) => cache.some((p) => p.id === a.planId && p.station === a.kituo && R.isMember(p, Auth.user)),
    stations: () => cache.filter((p) => R.isMember(p, Auth.user)).map((p) => p.station),
    refresh,
    async sync(c) {
      const me = Auth.user;
      let refused = 0;
      if (!R.AUDITOR_ROLES.includes(me.role)) return refused;
      if (me.role === 'lead') localStorage.setItem('team', JSON.stringify((await api(c, 'GET', '/team').catch(() => ({ team: [] }))).team));
      for (const p of await getAll()) {
        if (p.dirty !== me.u || p.conflict) continue;
        try { await push(c, p); } catch (e) {
          if (![400, 403].includes(e.status)) throw e;
          refused++;
          await put({ ...await get(p.id), syncError: e.message });
        }
      }
      const { plans } = await api(c, 'GET', '/plans');
      const sent = new Set(plans.map((x) => x.plan.id));
      for (const { rev, plan } of plans) {
        const have = await get(plan.id);
        if (!have?.dirty && !(have?.rev >= rev)) await put({ ...plan, rev });
      }
      // Access that the server has withdrawn is removed from this device.
      for (const p of await getAll()) {
        if (me.role === 'lead' || p.dirty || !p.rev || sent.has(p.id) || !p.team.includes(me.u)) continue;
        const team = p.team.filter((u) => u !== me.u);
        await (team.length ? put({ ...p, team }) : del(p.id));
      }
      await refresh();
      await Stations.refresh();
      return refused;
    },
    async counts() {
      await refresh();
      return { waiting: cache.filter((p) => p.dirty).length, conflicts: cache.filter((p) => p.conflict).length };
    },
    async renderSync(container, redraw) {
      if (!isLead()) return;
      await refresh();
      const line = (p) => `${p.visitFrom} to ${p.visitTo}, ${p.team.join(', ')}${p.cancelled ? ', cancelled' : ''}`;
      const waiting = cache.filter((p) => p.dirty && !p.conflict).map((p) =>
        `<p><b>${esc(p.station)}</b> ${p.syncError ? `<span class="badge bad">${esc(p.syncError)}</span>` : ''}</p>`).join('');
      const conflicts = cache.filter((p) => p.conflict).map((p) => `<article><h2>Plan changed on two devices: ${esc(p.station)}</h2>
        <p>This device: ${esc(line(p))}<br>Server: ${esc(line(p.conflict))}</p>
        <button data-plan="${esc(p.id)}" data-keep="mine">Keep this device's version</button>
        <button data-plan="${esc(p.id)}" data-keep="server">Keep server version</button></article>`).join('');
      container.insertAdjacentHTML('beforeend', (waiting ? `<article><h2>Plans waiting to be sent</h2>${waiting}</article>` : '') + conflicts);
      container.querySelectorAll('[data-plan]').forEach((b) => {
        b.onclick = async () => {
          const p = await get(b.dataset.plan);
          if (!confirm('This cannot be undone. Continue?')) return;
          const { conflict, ...mine } = p;
          await put(b.dataset.keep === 'mine' ? { ...mine, rev: conflict.rev, dirty: Auth.user.u, edit: Date.now() } : conflict);
          await logEv(`Resolved plan conflict ${p.id.slice(0, 8)}`);
          await sync();
          redraw();
        };
      });
    },
  };

  // ---------- Wiring ----------
  $('plb').onclick = () => listView();
  const baseDash = dash;
  window.dash = () => {
    baseDash();
    if (!allowed()) return;
    const open = cache.filter((p) => !p.cancelled && p.visitTo >= R.today());
    $('cards').insertAdjacentHTML('beforeend', `<div class="card" style="border-color:#7c3aed">Upcoming Audits<b>${open.length}</b></div>`);
  };
  const baseStart = window.startApp;
  window.startApp = async () => { await refresh(); await baseStart(); };
})();
