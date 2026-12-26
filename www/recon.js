// Step 8: register of pending tokens and credit fuel, and the reconciliation statement.
(() => {
  const C = window.ReconRules;
  const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const COLS = [['type', 'Type', C.TYPES], ['ref', 'Token / credit note no.', 'text'], ['date', 'Date dispensed', 'date'], ['litres', 'Litres', 'number'],
    ['party', 'Institution / customer', 'text'], ['vehicle', 'Vehicle no.', 'text'], ['proof', 'Supporting document or photo', 'text']];
  const list = h('div'), summary = h('p', { role: 'status' }), carry = h('div'), sheet = h('div');
  const none = h('input', { type: 'checkbox' });
  const noneLabel = h('label', { className: 'check' }, none, 'I checked: there are no pending tokens or credit fuel');
  const add = h('button', { type: 'button', textContent: 'Add token or credit', onclick: () => { row({}); update(); } });
  $('out').closest('article').before(h('article', { className: 'x' }, h('h2', { textContent: 'Pending Tokens and Credit Fuel' }), list, add, noneLabel, summary, carry));
  $('out').after(sheet);

  function row(values) {
    const box = h('div', { className: 'g vrow trow' });
    for (const [key, label, type] of COLS) {
      const input = Array.isArray(type) ? h('select', {}, ...type.map((o) => new Option(o))) : h('input', { type, ...(type === 'number' && { min: 0, step: 'any' }) });
      input.dataset.t = key;
      input.value = values[key] ?? (Array.isArray(type) ? type[0] : '');
      box.append(h('label', {}, label, input));
    }
    box.append(h('button', { type: 'button', className: 'tdel', textContent: 'Remove', onclick: () => { if (confirm('Remove this entry?')) { box.remove(); update(); } } }), h('p', { className: 'hint' }));
    list.append(box);
  }
  const rows = () => [...list.children].map((b) => Object.fromEntries([...b.querySelectorAll('[data-t]')].map((i) => [i.dataset.t, i.value])))
    .filter((r) => COLS.some(([k]) => k !== 'type' && r[k]));
  const explanations = () => Object.fromEntries([...sheet.querySelectorAll('[data-why]')].map((i) => [i.dataset.why, i.value]));
  // Other audits of this station and fuel whose period ended before this one began.
  const earlier = (a) => all.filter((e) => e.id !== a.id && e.kituo === a.kituo && e.mafuta === a.mafuta && e.hadi && a.kuanzia && e.hadi < a.kuanzia);

  const baseRead = window.read;
  window.read = () => {
    const a = baseRead();
    const t = rows();
    if (t.length || cur.tokens) a.tokens = t;
    if (none.checked || cur.noTokens) a.noTokens = none.checked && !t.length;
    if (t.length) a.pending = String(C.register(a, earlier(a)).total);
    const why = explanations();
    if (Object.values(why).some(Boolean) || cur.explain) a.explain = { ...cur.explain, ...why };
    return a;
  };

  const show = (v) => (v === '' || v == null ? 'missing' : `${(+v).toLocaleString('en', { maximumFractionDigits: 2 })} L`);
  const WORDS = { G: 'Green: acceptable', Y: 'Yellow: needs explanation', R: 'Red: investigate', '': 'Incomplete' };

  function statement(a) {
    const typed = { ...a.explain, ...explanations() };
    const focus = document.activeElement?.dataset?.why;
    if (focus) return; // do not rebuild the box being typed in
    const manager = Auth.user?.role === 'manager';
    sheet.replaceChildren(...C.statement(a).map((s) => {
      const why = h('textarea', { value: typed[s.key] || '', disabled: manager });
      why.dataset.why = s.key;
      return h('section', {},
        h('h3', { textContent: s.title }),
        h('table', {}, ...s.lines.map(([t, v]) => h('tr', {}, h('td', { textContent: t }), h('td', { className: 'num', textContent: show(v) })))),
        h('p', { className: `r ${s.colour}`, textContent: s.diff == null ? `Incomplete. Still needed: ${s.missing.join(', ')}.` : `Variance ${show(s.diff)}${s.percent == null ? '' : ` (${s.percent}%)`}. ${WORDS[s.colour]}` }),
        ...(s.colour === 'Y' || s.colour === 'R' || typed[s.key] ? [h('label', {}, 'Auditor explanation and evidence', why)] : []));
    }));
  }

  function refresh() {
    const a = read();
    const reg = C.register(a, earlier(a));
    const t = rows();
    const manager = Auth.user?.role === 'manager';
    let n = 0;
    for (const box of list.children) {
      const filled = COLS.some(([k]) => k !== 'type' && box.querySelector(`[data-t=${k}]`).value);
      const r = filled ? reg.rows[n++] : null;
      box.querySelector('.hint').textContent = !r ? '' : r.problem ? `Not counted: ${r.problem}` : r.noProof ? 'Counted, but no supporting document is recorded.' : 'Counted.';
      box.querySelector('.hint').classList.toggle('bad', !!r && (!!r.problem || r.noProof));
    }
    noneLabel.hidden = t.length > 0;
    $('pending').readOnly = t.length > 0 || none.checked;
    summary.textContent = t.length ? `Counted: pending tokens ${show(reg.pending)}, credit ${show(reg.credit)}, total ${show(reg.total)}.` : '';
    const found = manager ? [] : C.carried(a, earlier(a));
    carry.replaceChildren(...(found.length ? [
      h('p', { className: 'r Y', textContent: `${found.length} GIMIS issue(s), ${show(found.reduce((s, r) => s + r.qty, 0))}, were counted as pending or credit in an earlier audit.` }),
      h('button', { type: 'button', textContent: 'Mark them as dispensed before this period', onclick: () => {
        const b = read();
        const s = b.gimisData;
        const refs = new Set(found.map((r) => r.ref));
        const rowsNow = s.rows.map((r) => (r.kind === 'out' && refs.has(r.ref) ? { ...r, before: true } : r));
        b.gimisData = { ...s, rows: rowsNow };
        b.kabla = String(GimisRules.summarise(rowsNow, { fuel: b.mafuta, from: b.kuanzia, to: b.hadi }).kabla);
        window.open_(b);
        $('msg').textContent = 'Updated. Press Save audit.';
      } })] : []));
    statement(read());
  }
  function update() {
    if (!rows().length && !none.checked && $('pending').readOnly) $('pending').value = '';
    const a = read();
    if (rows().length) $('pending').value = a.pending;
    window.show();
    refresh();
  }

  EXTRA.push('tokens', 'noTokens', 'explain');
  const baseOpen = window.open_;
  window.open_ = (a) => {
    list.textContent = ''; sheet.textContent = ''; none.checked = false;
    baseOpen(a);
    (a.tokens || []).forEach(row);
    none.checked = !!a.noTokens;
    const manager = Auth.user?.role === 'manager';
    list.querySelectorAll('input,select').forEach((i) => { i.disabled = manager; });
    list.querySelectorAll('.tdel').forEach((b) => { b.hidden = manager; });
    add.hidden = manager; none.disabled = manager;
    $('pending').readOnly = false;
    update();
  };
  none.onchange = () => { $('pending').value = none.checked ? '0' : ''; update(); };
  $('form').addEventListener('input', (e) => { if (e.target !== none) update(); });
  $('addP').addEventListener('click', update);
  $('form').addEventListener('focusout', (e) => { if (e.target.dataset.why) setTimeout(() => statement(read())); });

  // Findings cannot go to the manager while a yellow or red variance has no explanation.
  const release = $('rel').onclick;
  $('rel').onclick = async () => {
    const saved = all.find((x) => x.id === cur.id);
    const open = saved ? C.unexplained(saved) : [];
    if (open.length) return ($('msg').textContent = `Not released. Explain these variances and save first: ${open.join(', ')}.`);
    await release();
  };
})();
