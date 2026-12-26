// Step 10: draws the audit report on A4 pages and saves it as a PDF. Works offline on Windows and Android.
(() => {
  const W = 1240, H = 1754, M = 80, BLUE = '#06235c';
  const loadImage = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

  function document_(draft) {
    const pages = [];
    let g, y;
    const page = () => {
      const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
      g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      if (draft) { g.save(); g.translate(W / 2, H / 2); g.rotate(-Math.PI / 4); g.fillStyle = 'rgba(220,38,38,.09)'; g.font = 'bold 170px sans-serif'; g.textAlign = 'center'; g.fillText('NOT APPROVED', 0, 0); g.restore(); }
      pages.push(c); y = M;
    };
    const room = (h) => { if (y + h > H - 110) page(); };
    const font = (size, bold) => { g.font = `${bold ? 'bold ' : ''}${size}px sans-serif`; };
    const wrap = (value, width) => {
      const out = [];
      for (const part of String(value ?? '').split('\n')) {
        let line = '';
        for (let word of part.split(' ')) {
          while (g.measureText(word).width > width) { // a very long word is cut
            let n = word.length;
            while (n > 1 && g.measureText(word.slice(0, n)).width > width) n--;
            if (line) { out.push(line); line = ''; }
            out.push(word.slice(0, n)); word = word.slice(n);
          }
          const next = line ? `${line} ${word}` : word;
          if (g.measureText(next).width > width) { out.push(line); line = word; } else line = next;
        }
        out.push(line);
      }
      return out;
    };
    page();
    return {
      pages,
      get y() { return y; },
      gap: (h = 14) => { y += h; },
      text(value, { size = 22, bold = false, color = '#111' } = {}) {
        font(size, bold);
        for (const line of wrap(value, W - 2 * M)) { room(size * 1.4); font(size, bold); g.fillStyle = color; g.fillText(line, M, y + size); y += size * 1.4; }
      },
      heading(value) { room(130); y += 16; g.fillStyle = BLUE; g.fillRect(M, y, W - 2 * M, 44); g.fillStyle = '#fff'; font(24, true); g.fillText(value, M + 12, y + 31); y += 58; },
      // widths are fractions of the line; every cell wraps and long rows continue on the next page
      table(widths, rows, header) {
        const full = W - 2 * M;
        const draw = (cells, bold) => {
          font(19, bold);
          const lines = cells.map((c, i) => wrap(c, widths[i] * full - 14));
          const total = Math.max(...lines.map((l) => l.length));
          for (let from = 0; from < total;) {
            if (y + 40 > H - 110) { page(); if (header && !bold) draw(header, true); }
            font(19, bold);
            const fit = Math.min(total - from, Math.max(1, Math.floor((H - 122 - y) / 25)));
            let x = M;
            if (bold) { g.fillStyle = '#e8eefb'; g.fillRect(M, y, full, fit * 25 + 10); }
            g.fillStyle = '#111';
            lines.forEach((l, i) => { l.slice(from, from + fit).forEach((t, n) => g.fillText(t, x + 7, y + 24 + n * 25)); x += widths[i] * full; });
            y += fit * 25 + 10; from += fit;
            g.strokeStyle = '#cdd9ee'; g.beginPath(); g.moveTo(M, y); g.lineTo(W - M, y); g.stroke();
          }
        };
        if (header) { room(100); draw(header, true); }
        rows.forEach((r) => draw(r, false));
      },
      // items: [{ image, caption }], drawn side by side
      pictures(items, perRow, height) {
        const width = (W - 2 * M - (perRow - 1) * 20) / perRow;
        for (let i = 0; i < items.length; i += perRow) {
          room(height + 110);
          const top = y;
          items.slice(i, i + perRow).forEach(({ image, caption }, n) => {
            const x = M + n * (width + 20);
            if (image) { const s = Math.min(width / image.width, height / image.height); g.drawImage(image, x, top, image.width * s, image.height * s); }
            font(17); g.fillStyle = '#333';
            wrap(caption, width).slice(0, 5).forEach((t, k) => g.fillText(t, x, top + height + 20 + k * 20));
          });
          y = top + height + 125;
        }
      },
      finish(reference) {
        pages.forEach((c, i) => { g = c.getContext('2d'); g.fillStyle = '#555'; font(16); g.fillText(`${reference}  |  Page ${i + 1} of ${pages.length}`, M, H - 50); });
        return pages;
      },
    };
  }

  const n = (v) => (v === '' || v == null ? '-' : Number.isFinite(+v) ? (+v).toLocaleString('en', { maximumFractionDigits: 2 }) : String(v));
  const when = (iso) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', dateStyle: 'medium', timeStyle: 'short' });
  const COLOUR = { G: ['#0b6b32', 'GREEN: acceptable'], Y: ['#7a5300', 'YELLOW: needs explanation'], R: ['#a31515', 'RED: investigate'], '': ['#444', 'INCOMPLETE'] };

  async function build(a) {
    const s = Stations.find(a.kituo);
    const doc = document_(!a.approval);
    const marks = (await Promise.all([window.CREST, window.LOGO].map(loadImage))).filter(Boolean);
    if (marks.length) doc.pictures(marks.map((image) => ({ image, caption: '' })), 5, 140);
    doc.text('GOVERNMENT PROCUREMENT SERVICES AGENCY (GPSA)', { size: 26, bold: true, color: BLUE });
    doc.text('Fuel Station Audit Report', { size: 38, bold: true, color: BLUE });
    doc.gap();
    doc.table([0.3, 0.7], [['Station', a.kituo], ['Code / region / district', s ? [s.code, s.region, s.district].filter(Boolean).join(' / ') : '-'], ['Station manager', s?.manager || '-'],
      ['Fuel', a.mafuta], ['Audited period', `${a.kuanzia} to ${a.hadi}`], ['Auditor', a.mkaguzi],
      ['Status', a.approval ? `Approved by ${a.approval.name}, ${when(a.approval.at)}` : 'Not approved']]);

    const statement = ReconRules.statement(a);
    doc.heading('1. Summary');
    doc.table([0.55, 0.2, 0.25], statement.map((x) => [x.title, x.diff == null ? '-' : `${n(x.diff)} L`, COLOUR[x.colour][1]]), ['Comparison', 'Variance', 'Result']);
    doc.heading('2. Reconciliation');
    for (const x of statement) {
      doc.text(x.title, { bold: true });
      doc.table([0.7, 0.3], x.lines.map(([t, v]) => [t, (x.diff == null && /^(Records|Expected)/.test(t)) || n(v) === '-' ? '-' : `${n(v)} L`]));
      doc.text(x.diff == null ? `Incomplete: ${x.missing.join(', ')}` : `Variance ${n(x.diff)} L. ${COLOUR[x.colour][1]}`, { bold: true, color: COLOUR[x.colour][0] });
      if (a.explain?.[x.key]) doc.text(`Explanation: ${a.explain[x.key]}`);
      doc.gap();
    }
    doc.heading('3. Readings');
    doc.table([0.24, 0.19, 0.19, 0.14, 0.24], (a.pumps || []).map((p) => [p.jina, n(p.m1), n(p.m2), n(p.test), [p.seal, p.note].filter(Boolean).join('. ')]), ['Pump', 'Opening', 'Closing', 'Test L', 'Seal and remarks']);
    if (a.tanks?.length) { doc.gap(); doc.table([0.2, 0.16, 0.16, 0.16, 0.16, 0.16], a.tanks.map((t) => [t.name, n(t.salio), n(t.pokea), n(t.hamisha), n(t.dip), n(t.water)]), ['Tank', 'Opening L', 'Received L', 'Out L', 'Dip L', 'Water cm']); }
    if (a.tokens?.length) {
      doc.heading('4. Pending tokens and credit fuel');
      doc.table([0.13, 0.17, 0.13, 0.11, 0.24, 0.22], a.tokens.map((t) => [t.type, t.ref, t.date, n(t.litres), [t.party, t.vehicle].filter(Boolean).join(', '), t.proof || 'No document']), ['Type', 'Number', 'Date', 'Litres', 'Customer, vehicle', 'Document']);
    }
    const findings = [
      ...(a.store || []).filter((i) => i.book !== '' && i.count !== '' && +i.book !== +i.count).map((i) => ['Store', `${i.item}: recorded ${n(i.book)}, counted ${n(i.count)} ${i.unit}`]),
      ...(a.assets || []).filter((i) => i.condition && i.condition !== 'Good').map((i) => ['Asset', `${i.name}: ${i.condition}. ${i.note}`]),
      ...(a.checks || []).filter((i) => i.answer === 'No').map((i) => ['Office and safety', `Not met: ${i.q}. ${i.note}`]),
    ];
    doc.heading('5. Findings, remarks and response');
    if (findings.length) doc.table([0.22, 0.78], findings);
    else doc.text('No store, asset or safety exceptions recorded.');
    const scores = (a.survey || []).flatMap((r) => [r.service, r.accuracy, r.time]).filter(Boolean).map(Number);
    if (scores.length) doc.text(`Customer satisfaction: ${(scores.reduce((t, v) => t + v, 0) / scores.length).toFixed(1)} of 5.`);
    doc.text(`Auditor remarks: ${a.maelezo || '-'}`);
    doc.text(`Station manager response: ${a.majibu || (a.noResponse ? `No response: ${a.noResponse.reason}` : '-')}`);
    doc.heading('6. Follow-up actions');
    if (a.actions?.length) doc.table([0.42, 0.22, 0.16, 0.2], a.actions.map((x) => [x.text, x.who, x.due, x.note ? `${x.status}: ${x.note}` : x.status]), ['Action', 'Responsible', 'Due', 'Status']);
    else doc.text('No follow-up actions.');
    doc.heading('7. Signatures');
    const signs = [];
    for (const [role, label] of [['auditor', 'Auditor'], ['manager', 'Station manager']]) {
      const x = a.signs?.[role];
      const state = SignoffRules.signed(a, role);
      signs.push({ image: x && (await loadImage(x.image)), caption: x ? `${label}: ${x.name}, ${when(x.at)}${state === 'valid' ? '' : ' (report changed after signing)'}` : `${label}: not signed` });
    }
    doc.pictures(signs, 2, 140);
    if (a.pics?.length) {
      doc.heading('8. Photo evidence');
      const photos = [];
      for (const src of a.pics) {
        const hash = await sha(src);
        const i = (a.photoInfo || []).find((p) => p.h === hash);
        photos.push({ image: await loadImage(src), caption: i ? `${i.type}${i.caption ? `: ${i.caption}` : ''}. ${i.source === 'camera' ? 'Taken' : 'Uploaded'} ${when(i.at)}. ${i.lat != null ? `GPS ${i.lat}, ${i.lng}` : 'No GPS'}` : 'No time or GPS recorded' });
      }
      doc.pictures(photos, 2, 330);
    }
    const pages = doc.finish(`GPSA audit ${a.id} | ref ${SignoffRules.fingerprint(a, true)} | printed ${when(new Date().toISOString())} by ${Auth.user.name}`);
    return ReportRules.pdf(pages.map((c) => ({ width: W, height: H, jpeg: Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.86).split(',')[1]), (ch) => ch.charCodeAt(0)) })));
  }

  async function deliver(bytes, name) {
    const cap = window.Capacitor;
    if (cap?.isNativePlatform()) {
      let data = '';
      for (let i = 0; i < bytes.length; i += 0x8000) data += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const { Filesystem, Share } = cap.Plugins;
      const f = await Filesystem.writeFile({ path: name, data: btoa(data), directory: 'CACHE' });
      return Share.share({ files: [f.uri] });
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  const button = $('print');
  button.textContent = 'PDF report';
  button.onclick = async () => {
    const saved = all.find((x) => x.id === cur.id);
    if (!saved) return ($('msg').textContent = 'Press Save audit first. The report uses the saved audit.');
    button.disabled = true;
    $('msg').textContent = 'Preparing the report...';
    try {
      const safe = `${saved.kituo}-${saved.mafuta}-${saved.hadi}`.replace(/[^\w-]+/g, '_');
      await deliver(await build(saved), `GPSA-audit-${safe}.pdf`);
      await logEv(`PDF report, audit ${saved.id}`);
      $('msg').textContent = 'Report created from the saved audit.';
    } catch (e) { $('msg').textContent = `Report not created: ${e.message}`; }
    button.disabled = false;
  };
})();
