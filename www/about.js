// Step 12: short training guide and ownership, for every signed-in user.
window.aboutView = () => {
  const guide = {
    admin: ['Fungua Users na uunde akaunti; mpe kila mtu nenosiri lake la muda.', 'Tengeneza admin wa pili, ili nenosiri likisahaulika data isipotee.', 'Kagua Activity log mara kwa mara.'],
    lead: ['Sajili vituo, matanki na pampu (Fuel Stations).', 'Panga ukaguzi (Audit Plan) kisha bonyeza Sync.', 'Kagua maelezo, toa matokeo kwa meneja, kisha idhinisha ripoti.'],
    inspector: ['Fungua Audit Plan na uanze ukaguzi uliopangiwa.', 'Jaza pampu, matanki, GIMIS, token na picha; bonyeza Save audit.', 'Saini, kisha bonyeza Sync ukiwa na mtandao.'],
    manager: ['Fungua ukaguzi uliotolewa kwako.', 'Andika majibu, bonyeza Save audit, kisha saini.', 'Ripoti hatua za ufuatiliaji zilizokamilika.'],
  };
  const list = guide[Auth.user.role === 'external' ? 'inspector' : Auth.user.role];
  $('acct').innerHTML = `<article><img class="glow" src="img/logo.png" alt="Auditing Chams" style="width:260px;max-width:100%">
    <h2>Auditing Chams ${esc(window.CFG.version)}</h2><p>Author and publisher: <b>John Chambala James</b><br>Copyright © 2026 John Chambala James</p></article>
    <article><h2>Mwongozo wako</h2><ol>${list.map((t) => `<li>${t}</li>`).join('')}</ol>
    <p>Masasisho: ujumbe wa toleo jipya ukitokea, hifadhi kazi yako kisha ukubali.</p></article>`;
};
