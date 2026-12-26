// Back and forward buttons. Each step is a menu button, plus the item opened inside that screen.
(() => {
  const past = [], next = [];
  let now = { nav: '[data-v="dash"]' }, replaying = false;
  const back = $('back_'), fwd = $('fwd_');
  const paint = () => { back.disabled = !past.length; fwd.disabled = !next.length; };
  const q = (v) => CSS.escape(v);
  const menu = (b) => (b.id ? `#${b.id}` : b.dataset.a ? `[data-a="${q(b.dataset.a)}"]` : `[data-v="${q(b.dataset.v)}"]${b.dataset.s ? `[data-s="${q(b.dataset.s)}"]` : ''}`);
  const inner = (b) => {
    if (['sadd', 'padd', 'new'].includes(b.id)) return `#${b.id}`;
    for (const k of ['id', 'edit']) if (b.dataset[k]) return `#acct [data-${k}="${q(b.dataset[k])}"]`;
    if (b.dataset.run) return `[data-run="${q(b.dataset.run)}"][data-fuel="${q(b.dataset.fuel)}"]`;
    if (b.parentElement.id === 'list') return `#list button:nth-child(${[...b.parentElement.children].indexOf(b) + 1})`;
    return '';
  };
  function visit(step) {
    if (JSON.stringify(step) === JSON.stringify(now)) return;
    past.push(now); now = step; next.length = 0; paint();
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || replaying || b.id === 'out_') return;
    if (b.closest('nav')) return visit({ nav: menu(b) });
    if (b.id === 'back') return visit({ nav: now.nav });
    const item = inner(b);
    if (item) visit({ nav: now.nav, item });
  }, true);
  async function show(step) {
    replaying = true;
    document.querySelector(`nav ${step.nav}`)?.click();
    for (let i = 0; step.item && i < 40; i++) {
      const b = document.querySelector(step.item);
      if (b) { b.click(); break; }
      await new Promise((ok) => setTimeout(ok, 50));
    }
    replaying = false;
  }
  const move = (from, to) => { if (replaying || !from.length || document.body.classList.contains('gated')) return; to.push(now); now = from.pop(); paint(); show(now); };
  back.onclick = () => move(past, next);
  fwd.onclick = () => move(next, past);
  addEventListener('keydown', (e) => { if (e.altKey && e.key === 'ArrowLeft') back.click(); if (e.altKey && e.key === 'ArrowRight') fwd.click(); });
  paint();
})();
