// Step 7: GIMIS data rules (pure functions) and the ONLY queries this app may send. Read-only: no mutations.
(function (root) {
  const ENDPOINT = 'https://gimis.gpsa.go.tz/api/graphql';
  const PAGE = 'totalElements last';
  const QUERIES = {
    shopStores: `query shopStores($pageableParam: PageableParamInput) { shopStores(pageableParam: $pageableParam) { content { uuid name active } ${PAGE} } }`,
    binCardItemTransactionsByShopUuidAndItemId: `query binCardItemTransactionsByShopUuidAndItemId($pageableParam: PageableParamInput, $startDate: String, $endDate: String, $shopStoreUuid: String) {
      binCardItemTransactionsByShopUuidAndItemId(pageableParam: $pageableParam, startDate: $startDate, endDate: $endDate, shopStoreUuid: $shopStoreUuid) {
        content { uuid createdAt quantity transactionStatus item { itemName } receiptVoucher { receiptVoucherNo } issueNoteItem { requisitionRequest { trackingNumber } } } ${PAGE} } }`,
  };

  // Returns YYYY-MM-DD, or '' when the value is not a real date. Text dates are day first.
  function date(v) {
    const s = String(v ?? '').trim();
    let m, y, mo, d;
    if (/^\d{5}(\.\d+)?$/.test(s)) return new Date((Math.floor(+s) - 25569) * 864e5).toISOString().slice(0, 10); // Excel serial
    if (/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:?\d\d)$/.test(s) && !Number.isNaN(Date.parse(s))) return new Date(Date.parse(s) + 3 * 36e5).toISOString().slice(0, 10); // East Africa Time
    if ((m = s.match(/^(\d{4})-(\d\d?)-(\d\d?)/))) [, y, mo, d] = m;
    else if ((m = s.match(/^(\d\d?)[/.-](\d\d?)[/.-](\d{4})/))) [, d, mo, y] = m;
    else return '';
    const t = new Date(Date.UTC(+y, mo - 1, +d));
    return t.getUTCMonth() === mo - 1 ? t.toISOString().slice(0, 10) : '';
  }
  // Litres as a positive number, or null when unreadable.
  function litres(v) {
    const s = String(v ?? '').replace(/[,\s]|litres?|ltrs?|L$/gi, '');
    return s !== '' && Number.isFinite(+s) ? Math.abs(+s) : null;
  }
  const fuelOf = (name) => (/diesel|dizeli|\bago\b|gas ?oil/i.test(name) ? 'Diesel' : /petrol|petroli|\bpms\b|\bmsp\b|gasoline/i.test(name) ? 'Petrol' : '');

  // Keeps rows of this fuel and period, and reports everything left out.
  function summarise(rows, { fuel, from, to }) {
    const out = { rows: [], issued: 0, kabla: 0, grn: 0, outside: 0, otherFuel: 0, bad: 0, repeated: 0 };
    const seen = new Set();
    for (const r of rows) {
      if (r.kind !== 'out' && r.kind !== 'in') continue;
      const f = fuelOf(r.item);
      if (f && f !== fuel) { out.otherFuel++; continue; }
      if (!r.date || r.qty == null) { out.bad++; continue; }
      if (r.date < from || r.date > to) { out.outside++; continue; }
      const same = [r.kind, r.date, r.qty, r.ref].join('|');
      if (seen.has(same)) out.repeated++;
      seen.add(same);
      out.rows.push(r);
      if (r.kind === 'in') out.grn += r.qty;
      else { out.issued += r.qty; if (r.before) out.kabla += r.qty; }
    }
    for (const k of ['issued', 'kabla', 'grn']) out[k] = +out[k].toFixed(2);
    return out;
  }

  const xml = (s) => s.replace(/&(lt|gt|quot|apos|amp|#(\d+)|#x([0-9a-f]+));/gi, (m, n, d, h) => (d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16)) : { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[n.toLowerCase()]));
  const textOf = (s) => [...s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => xml(m[1])).join('');

  // Reads the first sheet of an .xlsx file into rows of text, without any library.
  async function readXlsx(buffer) {
    const b = new Uint8Array(buffer), v = new DataView(b.buffer);
    let end = b.length - 22;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error('This is not an .xlsx file. Save old .xls files as .xlsx first.');
    const files = {};
    for (let p = v.getUint32(end + 16, true), n = v.getUint16(end + 10, true); n > 0; n--) {
      const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + v.getUint16(p + 28, true)));
      const local = v.getUint32(p + 42, true);
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      files[name] = { method: v.getUint16(p + 10, true), data: b.subarray(start, start + v.getUint32(p + 20, true)) };
      p += 46 + v.getUint16(p + 28, true) + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    const open = async (name) => {
      const f = files[name];
      if (!f) return '';
      return new Response(f.method ? new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw')) : f.data).text();
    };
    const shared = [...(await open('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
    const first = Object.keys(files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, c) => a.localeCompare(c, undefined, { numeric: true }))[0];
    if (!first) throw new Error('No worksheet found in this file.');
    return [...(await open(first)).matchAll(/<row[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map((row) => {
      const cells = [];
      for (const c of (row[1] || '').matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const col = [...(c[1].match(/r="([A-Z]+)/)?.[1] || '')].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;
        const type = c[1].match(/t="(\w+)"/)?.[1];
        const raw = c[2]?.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        cells[col < 0 ? cells.length : col] = type === 's' ? shared[+raw] ?? '' : type === 'inlineStr' ? textOf(c[2] || '') : xml(raw ?? '');
      }
      return Array.from(cells, (x) => x ?? '');
    });
  }
  function readCsv(text) {
    const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    const rows = [[]];
    for (const m of text.replace(/^\uFEFF/, '').replace(/\r/g, '').matchAll(new RegExp(`("(?:[^"]|"")*"|[^${sep}\n]*)(${sep}|\n|$)`, 'g'))) {
      rows.at(-1).push(m[1].startsWith('"') ? m[1].slice(1, -1).replace(/""/g, '"') : m[1]);
      if (m[2] === '\n') rows.push([]);
      else if (!m[2]) break;
    }
    return rows;
  }

  const rules = { ENDPOINT, QUERIES, date, litres, fuelOf, summarise, readXlsx, readCsv };
  if (typeof module === 'object') module.exports = rules;
  else root.GimisRules = rules;
})(this);
