// Step 9: screen for response, signatures, approval and follow-up.
(() => {
  const S = window.SignoffRules;
  const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const card = h('article', { className: 'x', id: 'signoff' });
  $('save').before(card);
  let unsaved = false;
  const today = () => window.PlanRules.today();
  const say = (t) => { $('msg').textContent = t; };
  const when = (iso) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', dateStyle: 'medium', timeStyle: 'short' });

  // Every sign-off step works on the saved audit, never on unsaved typing.
  async function change(event, edit) {
    const saved = await req(store('readonly').get(cur.id));
    if (!saved || unsaved) return say('Press Save audit first, then continue.');
    if (saved.conflict) return say('Resolve the conflict in Sync first.');
    if (!Auth.canSee(saved)) return say('Not permitted.');
    const problem = edit(saved);
    if (problem) return say(problem);
    saved.log = [...(saved.log || []), `${new Date().toLocaleString()} (${Auth.user.name}): ${event}`];
    await req(store('readwrite').put(stamp(saved)));
    await logEv(`${event}, audit ${saved.id}`);
    await list();
    window.open_(saved);
    say(`${event}. Saved.`);
    sync();
  }

  function pad() {
    const c = h('canvas', { width: 400, height: 120, className: 'sigpad' });
    const g = c.getContext('2d');
    g.lineWidth = 2; g.lineCap = 'round'; g.strokeStyle = '#06235c';
    let down = false, length = 0, last;
    const at = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
    c.onpointerdown = (e) => { down = true; last = at(e); c.setPointerCapture(e.pointerId); };
    c.onpointermove = (e) => {
      if (!down) return;
      const p = at(e);
      g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke();
      length += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p;
    };
    c.onpointerup = c.onpointercancel = () => { down = false; };
    return { canvas: c, used: () => length > 60, image: () => c.toDataURL('image/png'), clear: () => { g.clearRect(0, 0, c.width, c.height); length = 0; } };
  }

  function signature(a, role, label, allowed) {
    const state = S.signed(a, role);
    const s = a.signs?.[role];
    const box = h('div', { className: 'sign' }, h('h3', { textContent: label }));
    if (s) box.append(h('img', { src: s.image, alt: `${label} signature` }),
      h('p', { textContent: `${s.name}, ${when(s.at)}` }),
      h('p', { className: `r ${state === 'valid' ? 'G' : 'R'}`, textContent: state === 'valid' ? 'Signature matches the report.' : 'The report changed after this signature. Sign again.' }));
    if (!allowed || state === 'valid' || a.approval) { if (!s) box.append(h('p', { className: 'hint', textContent: 'Not signed yet.' })); return box; }
    const p = pad();
    const password = h('input', { type: 'password', autocomplete: 'off' });
    box.append(p.canvas, h('button', { type: 'button', textContent: 'Clear', onclick: p.clear }),
      h('label', {}, 'Your app password (confirms it is you)', password),
      h('button', { type: 'button', className: 'p', textContent: 'Sign', onclick: async () => {
        if (!p.used()) return say('Draw your signature first.');
        const me = Auth.user;
        if (me.lockUntil > Date.now()) return say('Too many attempts. Try again later.');
        if (await hashPw(password.value, me.salt) !== me.hash) { await fail(me); password.value = ''; return say('Wrong password.'); }
        change(`${label} signed`, (x) => {
          x.signs = { ...x.signs, [role]: { by: me.u, name: me.name, at: new Date().toISOString(), image: p.image(), fp: S.fingerprint(x, role === 'manager') } };
        });
      } }));
    return box;
  }

  function actions(a, who) {
    const rows = (a.actions || []).map((x) => {
      const cell = h('td', {}, h('b', { textContent: S.overdue(x, today()) ? 'Overdue' : x.status }), x.note ? h('p', { textContent: x.note }) : '');
      if (x.status === 'Open' && (who.manager || who.lead)) {
        const note = h('input', { placeholder: 'What was done', maxLength: 300 });
        cell.append(note, h('button', { type: 'button', textContent: 'Report done', onclick: () => {
          if (!note.value.trim()) return say('Write what was done.');
          change('Action reported done', (s) => { s.actions = s.actions.map((y) => (y.id === x.id ? { ...y, status: 'Done', note: note.value.trim(), doneBy: Auth.user.name, doneAt: new Date().toISOString() } : y)); });
        } }));
      }
      if (x.status === 'Done' && who.lead) cell.append(
        h('button', { type: 'button', textContent: 'Verify', onclick: () => change('Action verified', (s) => { s.actions = s.actions.map((y) => (y.id === x.id ? { ...y, status: 'Verified' } : y)); }) }),
        h('button', { type: 'button', textContent: 'Return', onclick: () => change('Action returned', (s) => { s.actions = s.actions.map((y) => (y.id === x.id ? { ...y, status: 'Open' } : y)); }) }));
      return h('tr', {}, h('td', { textContent: x.text }), h('td', { textContent: x.who }), h('td', { textContent: x.due }), cell);
    });
    const box = h('div', {}, h('h3', { textContent: 'Follow-up actions' }),
      rows.length ? h('table', {}, h('tr', {}, ...['Action', 'Responsible', 'Due', 'Status'].map((t) => h('th', { textContent: t }))), ...rows) : h('p', { className: 'hint', textContent: 'No actions yet.' }));
    if (who.lead || (who.auditor && !a.approval)) {
      // Older audits kept one action in the notes fields; offer it as the first entry.
      const first = !rows.length;
      const text = h('input', { maxLength: 300, value: first ? a.hatua || '' : '' });
      const person = h('input', { maxLength: 80, value: first ? a.mhusika || '' : '' });
      const due = h('input', { type: 'date', value: first ? a.mwisho || '' : '' });
      box.append(h('div', { className: 'g' }, h('label', {}, 'New action', text), h('label', {}, 'Responsible person', person), h('label', {}, 'Due date', due)),
        h('button', { type: 'button', textContent: 'Add action', onclick: () => {
          const x = { id: crypto.randomUUID(), text: text.value.trim(), who: person.value.trim(), due: due.value, status: 'Open' };
          if (S.badAction(x)) return say('Enter the action, the responsible person and the due date.');
          change('Follow-up action added', (s) => { s.actions = [...(s.actions || []), x]; });
        } }));
    }
    return box;
  }

  function render(a) {
    const role = Auth.user?.role;
    const who = { lead: role === 'lead', manager: role === 'manager', auditor: ['lead', 'inspector', 'external'].includes(role) };
    card.replaceChildren(h('h2', { textContent: 'Response, Signatures and Approval' }));
    if (!a.log) return card.append(h('p', { textContent: 'Save the audit first.' }));
    const state = a.approval ? 'Approved' : S.signed(a, 'manager') === 'valid' ? 'Manager has responded' : a.released ? 'Released to manager' : 'Draft';
    card.append(h('p', {}, h('b', { textContent: `Status: ${state}` })),
      h('div', { className: 'g' }, signature(a, 'auditor', 'Auditor', who.auditor), signature(a, 'manager', 'Station manager', !!a.released && a.signs?.auditor?.by !== Auth.user.u)));
    if (who.manager && !a.approval) card.append(h('p', { className: 'hint', textContent: 'Write your response under Evidence & Follow-ups, press Save audit, then sign.' }));
    if (a.noResponse) card.append(h('p', { className: 'r Y', textContent: `No manager response: ${a.noResponse.reason}` }));
    else if (who.lead && a.released && !a.approval && S.signed(a, 'manager') !== 'valid') {
      const reason = h('input', { maxLength: 300 });
      card.append(h('label', {}, 'No response? Record the reason', reason), h('button', { type: 'button', textContent: 'Record no response', onclick: () => {
        if (reason.value.trim().length < 10) return say('Give a reason of at least 10 characters.');
        change('No manager response recorded', (s) => { s.noResponse = { reason: reason.value.trim(), by: Auth.user.u, at: new Date().toISOString(), fp: S.fingerprint(s) }; });
      } }));
    }
    card.append(actions(a, who));
    if (a.approval) card.append(h('p', { className: 'r G', textContent: `Approved by ${a.approval.name}, ${when(a.approval.at)}. Findings are locked.` }));
    else if (who.lead) {
      const list_ = S.blockers(a);
      card.append(list_.length ? h('ul', {}, ...list_.map((t) => h('li', { textContent: t }))) : h('p', { textContent: 'Ready for approval.' }),
        h('button', { type: 'button', className: 'p', textContent: 'Approve report', disabled: list_.length > 0, onclick: () => {
          if (!confirm('Approve this report? The findings will be locked.')) return;
          change('Report approved', (s) => (S.blockers(s).length ? 'The report is not ready for approval.' : void (s.approval = { by: Auth.user.u, name: Auth.user.name, at: new Date().toISOString(), fp: S.fingerprint(s, true) })));
        } }));
    }
    if (a.approval && who.lead) {
      const reason = h('input', { maxLength: 300 });
      card.append(h('label', {}, 'Reason for reopening', reason), h('button', { type: 'button', textContent: 'Reopen report', onclick: () => {
        if (reason.value.trim().length < 10) return say('Give a reason of at least 10 characters.');
        change(`Report reopened (${reason.value.trim()})`, (s) => { delete s.approval; });
      } }));
    }
  }

  EXTRA.push('signs', 'approval', 'actions', 'noResponse');
  const baseOpen = window.open_;
  window.open_ = (a) => {
    // Re-opening the form to add photos or GIMIS rows keeps it unsaved.
    unsaved = a.id === cur?.id && unsaved && !a.dirty;
    $('save').hidden = false;
    baseOpen(a);
    if (a.approval) {
      document.querySelectorAll('#form input, #form select, #form textarea, #form button').forEach((e) => { if (!card.contains(e) && e.id !== 'print') e.disabled = true; });
      $('save').hidden = true;
    } else { $('save').disabled = false; $('addP').disabled = false; document.querySelectorAll('.vadd').forEach((b) => { b.disabled = false; }); }
    render(a);
  };
  for (const type of ['input', 'change']) $('form').addEventListener(type, (e) => { if (!card.contains(e.target)) unsaved = true; });
  $('form').addEventListener('click', (e) => { if (!card.contains(e.target) && /Add|Remove|Mark/.test(e.target.textContent) && e.target.tagName === 'BUTTON') unsaved = true; });
  const save = $('save').onclick;
  $('save').onclick = async () => {
    const was = unsaved;
    unsaved = false;
    await save();
    if ($('msg').textContent !== 'Saved.') unsaved = was;
  };
})();
