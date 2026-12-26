// Step 9: manager response, signatures, approval and follow-up. Shared by the app and the server.
(function (root) {
  const recon = typeof module === 'object' ? require('./recon-rules.js') : root.ReconRules;
  const CONTENT = ['kituo', 'mkaguzi', 'mafuta', 'kuanzia', 'hadi', 'kij', 'nye', 'salio', 'pokea', 'hamisha', 'dip', 'issued', 'kabla', 'pending', 'dnote', 'grn',
    'pumps', 'tanks', 'store', 'assets', 'checks', 'survey', 'tokens', 'noTokens', 'explain', 'gimisData', 'maelezo'];
  const empty = (v) => v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && !v.length);
  const stable = (v) => (Array.isArray(v) ? `[${v.map(stable)}]` : v && typeof v === 'object'
    ? `{${Object.keys(v).filter((k) => !empty(v[k])).sort().map((k) => `${k}:${stable(v[k])}`)}}` : JSON.stringify(v));
  // Short fingerprint of the findings (change detection; the server also enforces the rules).
  function fingerprint(a, withResponse) {
    const s = stable(Object.fromEntries([...CONTENT, ...(withResponse ? ['majibu'] : [])].map((k) => [k, a[k]])));
    let x = 0xdeadbeef, y = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); x = Math.imul(x ^ c, 2654435761); y = Math.imul(y ^ c, 1597334677); }
    return (x >>> 0).toString(16).padStart(8, '0') + (y >>> 0).toString(16).padStart(8, '0');
  }
  // '' missing, 'valid', or 'changed' (content was edited after signing).
  const signed = (a, role) => { const s = a.signs?.[role]; return !s ? '' : s.fp === fingerprint(a, role === 'manager') ? 'valid' : 'changed'; };
  const needsAction = (a) => recon.statement(a).some((s) => s.colour === 'Y' || s.colour === 'R');

  // What still stands between this audit and approval.
  function blockers(a) {
    const list = [];
    if (!a.released) list.push('Release the findings to the station manager.');
    if (signed(a, 'auditor') !== 'valid') list.push('The auditor must sign the current findings.');
    if (signed(a, 'manager') !== 'valid' && !(a.noResponse?.fp === fingerprint(a))) list.push('The manager must respond and sign, or record why there is no response.');
    const open = recon.unexplained(a);
    if (open.length) list.push(`Explain the variances: ${open.join(', ')}.`);
    if (needsAction(a) && !(a.actions || []).length) list.push('Add at least one follow-up action for the variances.');
    return list;
  }
  const badAction = (x) => !x || !x.id || !String(x.text || '').trim() || !String(x.who || '').trim() || !/^\d{4}-\d\d-\d\d$/.test(x.due) || !['Open', 'Done', 'Verified'].includes(x.status);
  const overdue = (x, today) => x.status === 'Open' && x.due < today;

  // Server side: takes the merged audit and keeps only the sign-off changes this user may make. Returns a problem or ''.
  function guard(user, old, n) {
    const same = (p, q) => stable(p ?? null) === stable(q ?? null);
    const lead = user.role === 'lead', manager = user.role === 'manager';
    const was = old || {};
    if (was.approval && n.approval && (fingerprint(was, true) !== fingerprint(n, true))) return 'This audit is approved. The team leader must reopen it first.';
    for (const role of ['auditor', 'manager']) {
      const s = n.signs?.[role];
      if (same(s, was.signs?.[role])) continue;
      if (!s) return 'A signature cannot be removed.';
      if (s.by !== user.u || (role === 'manager') !== manager || s.fp !== fingerprint(n, manager)) return 'This signature was not accepted. Sync and sign again.';
      if (!/^data:image\/png;base64,/.test(s.image) || s.image.length > 200000) return 'Invalid signature image.';
    }
    if (!same(was.approval, n.approval)) {
      if (!lead) return 'Only the audit team leader approves or reopens reports.';
      if (n.approval && (n.approval.by !== user.u || n.approval.fp !== fingerprint(n, true) || blockers(n).length)) return 'The report is not ready for approval.';
    }
    if (!same(was.noResponse, n.noResponse) && !lead) return 'Only the team leader records a missing response.';
    if (!same(was.actions, n.actions)) {
      const next = n.actions || [];
      if (next.length > 100 || next.some(badAction)) return 'Every action needs a description, a responsible person and a due date.';
      if (!lead) {
        for (const p of was.actions || []) {
          const q = next.find((x) => x.id === p.id);
          if (!q) return 'Only the team leader removes actions.';
          if (same(p, q)) continue;
          const { status, note, doneBy, doneAt, ...rest } = q;
          const { status: s0, note: n0, doneBy: b0, doneAt: t0, ...before } = p;
          if (!same(rest, before) || s0 !== 'Open' || status !== 'Done') return 'You can only report an open action as done.';
        }
        const added = next.filter((x) => !(was.actions || []).some((p) => p.id === x.id));
        if (added.length && (manager || was.approval || added.some((x) => x.status !== 'Open'))) return 'You cannot add this action.';
      }
    }
    return '';
  }
  const rules = { fingerprint, signed, needsAction, blockers, badAction, overdue, guard };
  if (typeof module === 'object') module.exports = rules;
  else root.SignoffRules = rules;
})(this);
