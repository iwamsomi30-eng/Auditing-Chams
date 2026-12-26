// Step 10: head-office summary and a small PDF writer (one JPEG picture per A4 page). Pure functions.
(function (root) {
  const recon = typeof module === 'object' ? require('./recon-rules.js') : root.ReconRules;
  const signoff = typeof module === 'object' ? require('./signoff-rules.js') : root.SignoffRules;
  const RANK = { R: 3, Y: 2, G: 1, '': 0 };

  function assess(a, today) {
    const s = recon.statement(a);
    const colour = s.reduce((c, x) => (RANK[x.colour] > RANK[c] ? x.colour : c), '');
    const open = (a.actions || []).filter((x) => x.status !== 'Verified');
    return { a, colour, sales: s[0].diff, tank: s[1].diff, approved: !!a.approval, open: open.length, overdue: open.filter((x) => signoff.overdue(x, today)).length };
  }
  // `filter`: { from, to, region } ; an audit belongs to the period in which its audited dates end.
  function summary(audits, stations, filter, today) {
    const region = (name) => stations.find((s) => s.name === name)?.region || 'Not registered';
    const rows = audits.map((a) => ({ ...assess(a, today), region: region(a.kituo) }))
      .filter((r) => (!filter.from || r.a.hadi >= filter.from) && (!filter.to || r.a.hadi <= filter.to) && (!filter.region || r.region === filter.region));
    const sum = (list, f) => +list.reduce((t, r) => t + (f(r) || 0), 0).toFixed(2);
    const totals = (list) => ({ audits: list.length, approved: sum(list, (r) => +r.approved), red: sum(list, (r) => +(r.colour === 'R')), yellow: sum(list, (r) => +(r.colour === 'Y')),
      shortage: sum(list, (r) => (r.sales > 0 ? r.sales : 0)), tankLoss: sum(list, (r) => (r.tank < 0 ? -r.tank : 0)), open: sum(list, (r) => r.open), overdue: sum(list, (r) => r.overdue) });
    const group = (key) => [...new Set(rows.map(key))].map((name) => ({ name, rows: rows.filter((r) => key(r) === name) }));
    const byStation = group((r) => r.a.kituo).map((g) => {
      const latest = [...g.rows].sort((x, y) => String(y.a.hadi).localeCompare(String(x.a.hadi)));
      const last = latest.filter((r) => r.a.hadi === latest[0].a.hadi).reduce((c, r) => (RANK[r.colour] > RANK[c] ? r.colour : c), '');
      return { name: g.name, region: g.rows[0].region, colour: last, lastDate: latest[0].a.hadi, ...totals(g.rows) };
    }).sort((x, y) => RANK[y.colour] - RANK[x.colour] || y.shortage + y.tankLoss - x.shortage - x.tankLoss);
    const inScope = stations.filter((s) => s.active && (!filter.region || s.region === filter.region));
    return { rows, ...totals(rows), byStation, byRegion: group((r) => r.region).map((g) => ({ name: g.name, ...totals(g.rows) })),
      registered: inScope.length, notAudited: inScope.filter((s) => !rows.some((r) => r.a.kituo === s.name)).map((s) => s.name) };
  }

  // pages: [{ jpeg: Uint8Array, width, height }] in pixels
  function pdf(pages) {
    const text = (s) => new TextEncoder().encode(s);
    const parts = [text('%PDF-1.4\n')], offsets = [];
    let size = parts[0].length;
    const write = (b) => { parts.push(b); size += b.length; };
    const object = (n, head, stream) => {
      offsets[n] = size;
      write(text(`${n} 0 obj\n${head}\n`));
      if (stream) { write(text('stream\n')); write(stream); write(text('\nendstream\n')); }
      write(text('endobj\n'));
    };
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((p, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
    pages.forEach((p, i) => {
      const n = 3 + i * 3, draw = text('q 595 0 0 842 0 0 cm /P Do Q');
      object(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /P ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
      object(n + 1, `<< /Length ${draw.length} >>`, draw);
      object(n + 2, `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg);
    });
    const count = 3 + pages.length * 3, xref = size;
    write(text(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`));
    const out = new Uint8Array(size);
    let at = 0;
    for (const b of parts) { out.set(b, at); at += b.length; }
    return out;
  }
  const rules = { assess, summary, pdf };
  if (typeof module === 'object') module.exports = rules;
  else root.ReportRules = rules;
})(this);
