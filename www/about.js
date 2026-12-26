// Help page: how to use the system.
window.aboutView = () => {
  const list = ['Sajili vituo, matanki na pampu (Fuel Stations).', 'Panga ukaguzi (Audit Plan).', 'Jaza pampu, matanki, GIMIS, token na picha; bonyeza Save audit.',
    'Saini, toa matokeo kwa meneja, kisha idhinisha ripoti.', 'Toa ripoti ya PDF.'];
  $('acct').innerHTML = `<article><img class="glow" src="img/logo.png" alt="Auditing Chams" style="width:260px;max-width:100%">
    <h2>Auditing Chams ${esc(window.CFG.version)}</h2></article>
    <article><h2>Mwongozo</h2><ol>${list.map((t) => `<li>${t}</li>`).join('')}</ol></article>`;
};
