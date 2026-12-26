// PDF and Excel files made on the device, without libraries. Input: title and rows (arrays of cells).
window.Exporter = (() => {
  const enc = new TextEncoder();
  const clean = (v) => String(v ?? '').replace(/[^\x20-\x7e\xa0-\xff]/g, '-');
  function pdf(title, rows) {
    const esc = (s) => clean(s).replace(/[\\()]/g, '\\$&'), pages = [];
    const lines = [[title], [], ...rows];
    for (let i = 0; i < lines.length; i += 36) pages.push(lines.slice(i, i + 36).map((r, n) => {
      const w = 780 / Math.max(r.length, 1);
      return r.map((c, k) => `BT /F1 9 Tf ${31 + k * w} ${560 - n * 15} Td (${esc(r.length > 1 ? String(c ?? '').slice(0, Math.floor(w / 5)) : c)}) Tj ET`).join('\n');
    }).join('\n'));
    const objs = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((p, i) => `${4 + i * 2} 0 R`).join(' ')}]>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'];
    pages.forEach((p, i) => objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 842 595]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`, `<</Length ${p.length}>>stream\n${p}\nendstream`));
    let out = '%PDF-1.4\n'; const at = [];
    objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const x = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((a) => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
    return Uint8Array.from(out, (c) => c.charCodeAt(0) & 255);
  }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (u) => (u.reduce((c, b) => crcT[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
  const le = (...f) => f.flatMap(([v, n]) => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 255));
  function zip(files) {
    const body = [], dir = []; let off = 0;
    for (const [name, text] of files) {
      const n = enc.encode(name), d = enc.encode(text), c = crc(d);
      const head = [[20, 2], [0, 2], [0, 2], [0, 2], [33, 2], [c, 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
      body.push(new Uint8Array(le([0x04034b50, 4], ...head)), n, d);
      dir.push(new Uint8Array(le([0x02014b50, 4], [20, 2], ...head, [0, 2], [0, 2], [0, 2], [0, 4], [off, 4])), n);
      off += 30 + n.length + d.length;
    }
    const size = dir.reduce((s, p) => s + p.length, 0);
    const parts = [...body, ...dir, new Uint8Array(le([0x06054b50, 4], [0, 4], [files.length, 2], [files.length, 2], [size, 4], [off, 4], [0, 2]))];
    const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let p = 0;
    for (const x of parts) { all.set(x, p); p += x.length; }
    return all;
  }
  function xlsx(title, rows) {
    const x = (v) => clean(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const sheet = [[title], [], ...rows].map((r) => '<row>' + r.map((v) => (typeof v === 'number' ? `<c><v>${v}</v></c>` : `<c t="inlineStr"><is><t>${x(v)}</t></is></c>`)).join('') + '</row>').join('');
    const NS = 'http://schemas.openxmlformats.org', R = `${NS}/officeDocument/2006/relationships`, T = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    const rel = (type, target) => `<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${R}/${type}" Target="${target}"/></Relationships>`;
    return zip([
      ['[Content_Types].xml', `<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${T}.worksheet+xml"/></Types>`],
      ['_rels/.rels', rel('officeDocument', 'xl/workbook.xml')],
      ['xl/workbook.xml', `<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${R}"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', rel('worksheet', 'worksheets/sheet1.xml')],
      ['xl/worksheets/sheet1.xml', `<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetData>${sheet}</sheetData></worksheet>`],
    ]);
  }
  async function save(name, bytes) {
    const c = window.Capacitor;
    if (c?.isNativePlatform()) {
      let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const f = await c.Plugins.Filesystem.writeFile({ path: name, data: btoa(s), directory: 'CACHE' });
      return c.Plugins.Share.share({ title: name, url: f.uri });
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes])); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  }
  return { pdf, xlsx, save };
})();
