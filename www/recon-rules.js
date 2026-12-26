// Step 8: pending tokens, credit fuel and the full reconciliation (pure functions).
(function (root) {
  const TYPES = ['Pending token', 'Credit'];
  const n = (v) => +v || 0;
  const round = (v) => +v.toFixed(2);
  const has = (...v) => v.every((x) => x !== '' && x != null);
  const ref = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const filled = (r) => ['ref', 'date', 'litres', 'party', 'vehicle'].some((k) => r[k]);

  // Decides which register rows count, and says why the others do not. `earlier` are other audits of the same station and fuel.
  function register(a, earlier = []) {
    const issued = new Set((a.gimisData?.rows || []).filter((r) => r.kind === 'out').map((r) => ref(r.ref)).filter(Boolean));
    const counted = new Set(earlier.flatMap((e) => (e.tokens || []).map((t) => ref(t.ref))).filter(Boolean));
    const seen = new Set();
    const out = { pending: 0, credit: 0, rows: [] };
    for (const r of (a.tokens || []).filter(filled)) {
      const key = ref(r.ref);
      let problem = '';
      if (!key) problem = 'Enter the token or credit note number.';
      else if (!(n(r.litres) > 0)) problem = 'Enter the litres.';
      else if (!r.date) problem = 'Enter the date the fuel was dispensed.';
      else if (!a.kuanzia || !a.hadi || r.date < a.kuanzia || r.date > a.hadi) problem = 'Dispensed outside the audit period.';
      else if (seen.has(key)) problem = 'Number entered twice.';
      else if (issued.has(key)) problem = 'Already issued in GIMIS, so it is in the issued litres.';
      else if (counted.has(key)) problem = 'Already counted in an earlier audit.';
      if (key) seen.add(key);
      if (!problem) out[r.type === 'Credit' ? 'credit' : 'pending'] += n(r.litres);
      out.rows.push({ ...r, problem, noProof: !String(r.proof || '').trim() });
    }
    out.pending = round(out.pending); out.credit = round(out.credit); out.total = round(out.pending + out.credit);
    return out;
  }

  // GIMIS rows issued now for fuel an earlier audit already counted as dispensed: they belong to "before period".
  function carried(a, earlier = []) {
    const counted = new Set(earlier.flatMap((e) => (e.tokens || []).map((t) => ref(t.ref))).filter(Boolean));
    return (a.gimisData?.rows || []).filter((r) => r.kind === 'out' && !r.before && counted.has(ref(r.ref)));
  }

  // The three comparisons, each with its working, what is missing, and its colour.
  function statement(a) {
    const P = a.pumps || [];
    const metersOk = P.length > 0 && P.every((p) => has(p.m1, p.m2) && +p.m2 - +p.m1 - n(p.test) >= 0);
    const M = metersOk ? round(P.reduce((s, p) => s + +p.m2 - +p.m1 - n(p.test), 0)) : null;
    const reg = register(a);
    const make = (key, title, lines, missing, diff, base) => {
      const ok = !missing.length;
      const x = ok ? Math.abs(diff) : 0;
      return { key, title, lines, missing, diff: ok ? round(diff) : null,
        percent: ok && base > 0 ? round((diff / base) * 100) : null,
        colour: !ok ? '' : x <= n(a.kij) + 0.001 ? 'G' : x > n(a.nye) ? 'R' : 'Y' };
    };
    const miss = (pairs) => pairs.filter(([v]) => !has(v)).map(([, t]) => t);
    const noMeters = M == null ? ['valid pump meters'] : [];
    const R = n(a.issued) - n(a.kabla) + n(a.pending);
    const expected = n(a.salio) + n(a.pokea) - n(a.hamisha) - n(M);
    return [
      make('sales', 'Sales: pumps against records (M − R)',
        [['Litres through pumps (M)', M], ['Issued in GIMIS', a.issued], ['Less: dispensed before period', a.kabla],
          ['Add: pending tokens and credit', a.pending], ...(reg.rows.length ? [['of which pending tokens', reg.pending], ['of which credit', reg.credit]] : []), ['Records for the period (R)', round(R)]],
        [...noMeters, ...miss([[a.issued, 'issued litres'], [a.kabla, 'before-period litres'], [a.pending, 'pending and credit litres']])], n(M) - R, n(M)),
      make('tank', 'Tank: actual dip against expected',
        [['Opening stock', a.salio], ['Add: received', a.pokea], ['Less: transferred out', a.hamisha], ['Less: through pumps (M)', M], ['Expected closing stock', round(expected)], ['Actual dip', a.dip]],
        [...noMeters, ...miss([[a.salio, 'opening stock'], [a.pokea, 'received'], [a.hamisha, 'transferred out'], [a.dip, 'closing dip']])], n(a.dip) - expected, n(M)),
      make('receipts', 'Receipts: GIMIS against delivery notes',
        [['Delivery note litres', a.dnote], ['Received in GIMIS', a.grn]],
        miss([[a.dnote, 'delivery note litres'], [a.grn, 'GIMIS received']]), n(a.grn) - n(a.dnote), n(a.dnote)),
    ];
  }
  const unexplained = (a) => statement(a).filter((s) => (s.colour === 'Y' || s.colour === 'R') && !String(a.explain?.[s.key] || '').trim()).map((s) => s.key);

  const rules = { TYPES, register, carried, statement, unexplained };
  if (typeof module === 'object') module.exports = rules;
  else root.ReconRules = rules;
})(this);
