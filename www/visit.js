// Step 6: complete station visit forms (tanks, store, assets, office, customers) and photos with time and GPS.
(() => {
  const CONDITIONS = ['', 'Good', 'Needs repair', 'Not working', 'Missing'];
  const ANSWERS = ['', 'Yes', 'No', 'Not applicable'];
  const SCORES = ['', '5', '4', '3', '2', '1'];
  const PHOTO_TYPES = ['Pump meter', 'Tank dip', 'Store', 'Station asset', 'Office and safety', 'Delivery note', 'Pending token or credit note', 'Other'];
  const MAX_PHOTOS = 40;
  const FAR_METRES = 500;

  // A column is [key, label, type]. Type is 'text', 'number', 'fixed' or a list of choices.
  const SECTIONS = {
    tanks: { id: 'tank', cols: [['name', 'Tank', 'text'], ['salio', 'Opening stock (L)', 'number'], ['pokea', 'Received (L)', 'number'], ['hamisha', 'Transferred out (L)', 'number'],
      ['dipcm', 'Dip reading (cm)', 'number'], ['dip', 'Dip volume (L)', 'number'], ['water', 'Water dip (cm)', 'number']], add: 'Add tank' },
    store: { id: 'store', title: 'Store (items other than fuel)', cols: [['item', 'Item', 'text'], ['unit', 'Unit', 'text'], ['book', 'Quantity on record', 'number'], ['count', 'Quantity counted', 'number'], ['note', 'Remarks', 'text']], add: 'Add item' },
    assets: { id: 'assets', title: 'Station Assets', cols: [['name', 'Asset', 'text'], ['condition', 'Condition', CONDITIONS], ['note', 'Remarks', 'text']], add: 'Add asset',
      defaults: ['Fuel pumps', 'Fuel tanks and pipes', 'Generator', 'Fire extinguishers', 'Canopy and lighting', 'Office computer and printer', 'Dip sticks'].map((name) => ({ name })) },
    checks: { id: 'checks', title: 'Office and Safety Environment', cols: [['q', 'Check', 'fixed'], ['answer', 'Answer', ANSWERS], ['note', 'Remarks', 'text']],
      defaults: ['Fire extinguishers are within service date', 'No smoking and switch off engine signs are displayed', 'Sand buckets are available', 'Forecourt is clean with no fuel spills',
        'Office is tidy and records are filed', 'Daily dip and stock records are up to date', 'Staff wear protective clothing', 'Water and toilets are available'].map((q) => ({ q })) },
    survey: { id: 'survey', title: 'Customer Satisfaction (1 = poor, 5 = excellent; no names)', cols: [['service', 'Service', SCORES], ['accuracy', 'Correct quantity', SCORES], ['time', 'Waiting time', SCORES], ['note', 'Comment', 'text']], add: 'Add customer' },
  };
  const identity = { tanks: 'name', assets: 'name', checks: 'q' };
  const filled = (key, row) => SECTIONS[key].cols.some(([c]) => c !== identity[key] && row[c] !== '' && row[c] != null);
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };
  const station = () => Stations.find($('kituo').value);

  // ---------- Page layout ----------
  function section(key) {
    const s = SECTIONS[key];
    const box = el('div', { id: `v-${s.id}` });
    const parts = [box];
    if (s.add) parts.push(el('button', { type: 'button', className: 'vadd', textContent: s.add, onclick: () => { addRow(key, {}); update(); } }));
    return parts;
  }
  const tankCard = $('tank').closest('article');
  $('tank').before(...section('tanks'), el('p', { id: 'tankNote', className: 'hint' }));
  let after = tankCard;
  for (const key of ['store', 'assets', 'checks', 'survey']) {
    const card = el('article', { className: 'x' }, el('h2', { textContent: SECTIONS[key].title }), ...section(key));
    after.after(card);
    after = card;
  }
  $('out').closest('article').after(el('article', { className: 'x' }, el('h2', { textContent: 'Visit Progress and Findings' }), el('div', { id: 'findings' })));

  const picLabel = $('pic').parentElement;
  picLabel.firstChild.textContent = 'Attach existing photos';
  picLabel.before(el('div', { className: 'g' },
    el('label', {}, 'Photo of', el('select', { id: 'picType' }, ...PHOTO_TYPES.map((t) => new Option(t)))),
    el('label', {}, 'Caption', el('input', { id: 'picNote', maxLength: 120 })),
    el('label', {}, 'Take photo now (records time and GPS)', el('input', { id: 'cam', type: 'file', accept: 'image/*', capture: 'environment' }))));

  // ---------- Rows ----------
  function addRow(key, values) {
    const row = el('div', { className: 'g vrow' });
    for (const [col, label, type] of SECTIONS[key].cols) {
      let input;
      if (Array.isArray(type)) input = el('select', {}, ...type.map((o) => new Option(o || 'Choose...', o)));
      else if (type === 'fixed') input = el('input', { readOnly: true });
      else input = el('input', { type, ...(type === 'number' && { min: 0, step: 'any' }) });
      input.dataset.c = col;
      input.value = values[col] ?? '';
      row.append(el('label', {}, label, input));
    }
    $(`v-${SECTIONS[key].id}`).append(row);
  }
  const rowsOf = (key) => [...$(`v-${SECTIONS[key].id}`).children].map((row) =>
    Object.fromEntries([...row.querySelectorAll('[data-c]')].map((i) => [i.dataset.c, i.value])));

  function fill(key, saved = []) {
    $(`v-${SECTIONS[key].id}`).textContent = '';
    let base = SECTIONS[key].defaults || [];
    if (key === 'tanks') base = (station()?.tanks || []).filter((t) => t.active && t.fuel === $('mafuta').value).map((t) => ({ name: t.name }));
    const id = identity[key];
    const rows = id ? [...base.map((b) => saved.find((r) => r[id] === b[id]) || b), ...saved.filter((r) => !base.some((b) => b[id] === r[id]))] : saved;
    rows.forEach((r) => addRow(key, r));
  }

  // ---------- Totals and findings ----------
  const TOTALS = ['salio', 'pokea', 'hamisha', 'dip'];
  function totals() {
    const rows = rowsOf('tanks');
    const used = rows.some((r) => filled('tanks', r));
    for (const k of TOTALS) {
      const input = $(k);
      if (used) input.value = rows.every((r) => r[k] !== '') ? +rows.reduce((sum, r) => sum + +r[k], 0).toFixed(2) : '';
      else if (input.readOnly) input.value = '';
      input.readOnly = used;
    }
    $('tankNote').textContent = used ? 'The totals below are added up from the tanks. A total stays empty until every tank has that figure (type 0 if none).' : '';
  }

  const distance = (aLat, aLng, bLat, bLng) => {
    const rad = Math.PI / 180;
    const h = Math.sin((bLat - aLat) * rad / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin((bLng - aLng) * rad / 2) ** 2;
    return Math.round(12742000 * Math.asin(Math.sqrt(h)));
  };
  const metresAway = (info) => {
    const s = station();
    return s?.lat && info.lat != null ? distance(+s.lat, +s.lng, info.lat, info.lng) : null;
  };

  function findings(a) {
    const list = [];
    const registered = station();
    for (const p of a.pumps || []) {
      if (p.seal === 'Broken' || p.seal === 'Missing') list.push(`${p.jina || 'Pump'}: meter seal ${p.seal.toLowerCase()}.`);
      if (p.note) list.push(`${p.jina || 'Pump'}: ${p.note}`);
    }
    for (const t of rowsOf('tanks')) {
      const capacity = +registered?.tanks.find((x) => x.name === t.name)?.capacity || 0;
      if (+t.water > 0) list.push(`${t.name || 'Tank'}: water found, ${t.water} cm.`);
      if (capacity && +t.dip > capacity) list.push(`${t.name}: dip volume is above the tank capacity of ${capacity} L. Check the reading.`);
    }
    for (const i of rowsOf('store')) {
      if (i.book !== '' && i.count !== '' && +i.book !== +i.count) list.push(`Store, ${i.item || 'unnamed item'}: difference ${+(i.count - i.book).toFixed(2)} ${i.unit}.`);
    }
    for (const x of rowsOf('assets')) if (x.condition && x.condition !== 'Good') list.push(`${x.name}: ${x.condition.toLowerCase()}. ${x.note}`);
    for (const c of rowsOf('checks')) if (c.answer === 'No') list.push(`Not met: ${c.q}. ${c.note}`);
    const far = (a.photoInfo || []).filter((i) => metresAway(i) > FAR_METRES).length;
    if (far) list.push(`${far} photo(s) taken more than ${FAR_METRES} m from the registered station.`);
    return list;
  }

  function progress(a) {
    const all = (rows, test) => rows.length > 0 && rows.every(test);
    const scores = rowsOf('survey').flatMap((r) => [r.service, r.accuracy, r.time]).filter(Boolean).map(Number);
    return [
      ['Pump meters', all(a.pumps || [], (p) => p.m1 !== '' && p.m2 !== '' && p.seal)],
      ['Tank figures', TOTALS.every((k) => a[k] !== '')],
      ['Station assets', all(rowsOf('assets'), (r) => r.condition)],
      ['Office and safety', all(rowsOf('checks'), (r) => r.answer)],
      [scores.length ? `Customers (average ${(scores.reduce((s, n) => s + n, 0) / scores.length).toFixed(1)} of 5)` : 'Customer satisfaction', scores.length > 0],
      ['Photo with GPS', (a.photoInfo || []).some((i) => i.source === 'camera' && i.lat != null)],
    ];
  }

  function update() {
    totals();
    window.show();
    const a = read();
    const issues = findings(a);
    $('findings').replaceChildren(
      el('p', {}, ...progress(a).map(([label, done]) => el('span', { className: `badge ${done ? 'ok' : 'warn'}`, textContent: `${done ? '✔' : '…'} ${label}` }))),
      issues.length ? el('ul', {}, ...issues.map((t) => el('li', { textContent: t }))) : el('p', { textContent: 'No issues recorded in the forms.' }));
  }

  // ---------- Photos ----------
  const position = () => new Promise((ok) => navigator.geolocation.getCurrentPosition(
    ({ coords }) => ok({ lat: +coords.latitude.toFixed(6), lng: +coords.longitude.toFixed(6), acc: Math.round(coords.accuracy) }),
    () => ok({}), { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }));
  const when = (iso) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', dateStyle: 'medium', timeStyle: 'medium' });
  const place = (i) => (i.lat != null ? `${i.lat}, ${i.lng} (±${i.acc} m)` : 'no GPS');

  // Reduces the picture and writes the facts onto it, so they stay with the image wherever it goes.
  async function stampImage(file, info) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = el('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    const g = canvas.getContext('2d');
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const size = Math.max(11, Math.round(canvas.width / 52));
    const lines = [`${info.source === 'camera' ? 'Taken' : 'Attached (file dated'} ${when(info.at)}${info.source === 'camera' ? '' : ')'}`,
      `${info.station} | ${info.source === 'camera' ? place(info) : 'location not verified'}`];
    g.fillStyle = 'rgba(0,0,0,.6)';
    g.fillRect(0, canvas.height - size * 3, canvas.width, size * 3);
    g.fillStyle = '#fff';
    g.font = `${size}px sans-serif`;
    lines.forEach((t, n) => g.fillText(t, size / 2, canvas.height - size * (1.7 - n * 1.25), canvas.width - size));
    return canvas.toDataURL('image/jpeg', 0.72);
  }

  async function addPhotos(input, fromCamera) {
    const files = [...input.files];
    input.value = '';
    if (!files.length) return;
    const a = read();
    if ((a.pics || []).length + files.length > MAX_PHOTOS) { $('msg').textContent = `An audit can hold ${MAX_PHOTOS} photos.`; return; }
    $('msg').textContent = fromCamera ? 'Getting location...' : 'Adding photos...';
    try {
      const pics = [...(a.pics || [])];
      const info = [...(a.photoInfo || [])];
      for (const file of files) {
        // A picture only counts as taken now if the camera has just written it.
        const live = fromCamera && Date.now() - file.lastModified < 5 * 60000;
        const entry = {
          type: $('picType').value, caption: $('picNote').value.trim(), station: a.kituo, by: Auth.user.name,
          source: live ? 'camera' : 'upload', at: new Date(live ? Date.now() : file.lastModified).toISOString(), added: new Date().toISOString(),
          ...(live ? await position() : {}),
        };
        const data = await stampImage(file, entry);
        pics.push(data);
        info.push({ ...entry, h: await sha(data) });
      }
      if (cur.id !== a.id) return; // another audit was opened meanwhile
      window.open_({ ...read(), pics, photoInfo: info });
      $('msg').textContent = 'Photos added. Press Save.';
    } catch (e) {
      $('msg').textContent = `Photo not added: ${e.message}`;
    }
  }
  $('cam').onchange = (e) => addPhotos(e.target, true);
  $('pic').onchange = (e) => addPhotos(e.target, false);

  async function renderPhotos(a) {
    const hashes = await Promise.all((a.pics || []).map(sha));
    if (cur !== a) return;
    $('pics').replaceChildren(...(a.pics || []).map((src, n) => {
      const i = (a.photoInfo || []).find((x) => x.h === hashes[n]);
      const away = i && metresAway(i);
      const text = i
        ? [`${i.type}${i.caption ? `: ${i.caption}` : ''}`, `${i.source === 'camera' ? 'Taken' : 'Uploaded, file dated'} ${when(i.at)}`,
          i.source === 'camera' ? place(i) : 'Location not verified', away != null ? `${away} m from station` : '', `By ${i.by}`].filter(Boolean)
        : ['Added before time and GPS were recorded'];
      return el('figure', {}, el('img', { src, alt: i?.type || 'Evidence' }), el('figcaption', { innerText: text.join('\n'), className: away > FAR_METRES ? 'far' : '' }));
    }));
  }

  // ---------- Connect to the existing form ----------
  const baseRead = window.read;
  window.read = () => {
    const a = baseRead();
    for (const key in SECTIONS) {
      const rows = rowsOf(key).filter((r) => filled(key, r));
      if (rows.length || cur[key]) a[key] = rows;
    }
    return a;
  };
  const baseOpen = window.open_;
  window.open_ = (a) => {
    TOTALS.forEach((k) => { $(k).readOnly = false; });
    for (const key in SECTIONS) $(`v-${SECTIONS[key].id}`).textContent = '';
    baseOpen(a);
    for (const key in SECTIONS) fill(key, a[key]);
    const manager = Auth.user?.role === 'manager';
    document.querySelectorAll('.vrow input, .vrow select').forEach((i) => { i.disabled = manager; });
    document.querySelectorAll('.vadd').forEach((b) => { b.hidden = manager; });
    for (const id of ['cam', 'picType', 'picNote']) $(id).disabled = false;
    update();
    renderPhotos(a);
  };
  for (const id of ['kituo', 'mafuta']) {
    $(id).addEventListener('change', () => {
      // Rebuild only when the registered tanks differ, so a field the user has just clicked is not replaced.
      const rows = rowsOf('tanks');
      const wanted = (station()?.tanks || []).filter((t) => t.active && t.fuel === $('mafuta').value).map((t) => t.name);
      if (!rows.some((r) => filled('tanks', r)) && wanted.join() !== rows.map((r) => r.name).join()) fill('tanks');
      update();
    });
  }
  $('form').addEventListener('input', update);
  $('addP').addEventListener('click', update);
})();
