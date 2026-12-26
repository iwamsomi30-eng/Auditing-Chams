// Step 3: audits are saved on the device first, then exchanged with the shared server.
let syncing=false,syncNote='Not connected.';
// The server token is kept encrypted. An older clear one is dropped, so the user connects again.
const cfg=async()=>{try{const u=Auth.user.u;return await Vault.open(JSON.parse(localStorage.getItem('sync:'+u),(k,v)=>k==='iv'||k==='ct'?Uint8Array.from(v):v),'sync/'+u)}catch{return null}};
async function saveCfg(c){const u=Auth.user.u,{iv,ct}=await Vault.seal(c,'sync/'+u);localStorage.setItem('sync:'+u,JSON.stringify({iv:[...iv],ct:[...new Uint8Array(ct)]}))}
async function api(c,method,url,body){
 const r=await fetch(c.url+url,{method,headers:{'content-type':'application/json',...(c.token&&{authorization:'Bearer '+c.token})},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(60000)});
 const d=await r.json();if(!r.ok)throw Object.assign(new Error(d.error),{status:r.status});return d}
const getA=id=>req(store('readonly').get(id)),putA=a=>req(store('readwrite').put(a));
function stamp(a){a.dirty=Auth.user.u;a.edit=Date.now();delete a.syncError;return a}

async function push(c,a){const sent=a.edit,d=await api(c,'PUT','/record/'+encodeURIComponent(a.id),{record:a,baseRev:a.rev||0});
 const now=await getA(a.id);
 if(d.conflict){const{rev,dirty,conflict,...mine}=now;await putA({...d.record,rev:d.rev,conflict:{by:Auth.user.u,mine}});return}
 const next=now.edit===sent?{...d.record,rev:d.rev}:{...now,rev:d.rev};await putA(next);
 if(cur?.id===a.id){cur.rev=next.rev;cur.log=next.log}}

async function sync(){const me_=Auth.user;if(!me_||syncing||locked)return;syncing=true;const c=await cfg();if(!c){syncing=false;return}let failed=0;
 try{const idx=await api(c,'GET','/index');if(Auth.user!==me_)return;
  // The server's role and stations replace the local ones
  Object.assign(me_,{role:idx.user.role,stations:idx.user.stations,until:idx.user.until});await putU(me_);
  failed+=await Stations.sync(c);failed+=await Plans.sync(c);
  // The administrator manages the station register but never receives audits
  if(me_.role!=='admin'){
  for(const a of await req(store('readonly').getAll())){
   const mine=a.dirty===me_.u||(!a.rev&&!a.dirty&&(a.owner===me_.u||(!a.owner&&me_.role==='lead')));
   if(!mine||a.conflict)continue;
   try{await push(c,a)}catch(e){if(![400,403].includes(e.status))throw e;failed++;await putA({...await getA(a.id),syncError:e.message})}}
  for(const{id,rev}of idx.records){const have=await getA(id);if(have&&(have.dirty||have.conflict||have.rev>=rev))continue;
   const d=await api(c,'GET','/record/'+encodeURIComponent(id));const late=await getA(id);
   if(!late?.dirty)await putA({...d.record,rev:d.rev})}
  await list()}
  syncNote=(failed?`${failed} record(s) refused by the server. `:'')+'Last sync '+new Date().toLocaleTimeString();
 }catch(e){syncNote=e.status?e.message:'Offline or server unreachable. Work is saved on this device.'}
 finally{syncing=false;status_()}}

const myAudits=async()=>db&&Auth.user.role!=='admin'?(await req(store('readonly').getAll())).filter(Auth.canSee):[];
async function status_(){if(!Auth.user)return;const L=await myAudits(),s=await Stations.counts(),n=await Plans.counts(),p=L.filter(a=>a.dirty).length+s.waiting+n.waiting,k=L.filter(a=>a.conflict).length+s.conflicts+n.conflicts;
 $('syncb').textContent='Sync'+(k?` (${k} conflict)`:p?` (${p} waiting)`:'')}

async function syncView(){$('dash').hidden=$('audit').hidden=true;$('acct').hidden=false;
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.id==='syncb'));
 const c=await cfg(),L=await myAudits();
 const row=a=>`<b>${esc(a.kituo)}</b>, ${esc(a.mafuta)}, ${esc(a.kuanzia)} to ${esc(a.hadi)}`;
 const diff=a=>[...keys,'pumps',...EXTRA].filter(k=>JSON.stringify(a[k])!==JSON.stringify(a.conflict.mine[k])).map(k=>`<tr><td>${k}</td><td>${esc(JSON.stringify(a.conflict.mine[k]))}</td><td>${esc(JSON.stringify(a[k]))}</td></tr>`).join('');
 $('acct').innerHTML=`<article><h2>Shared database</h2><p role="status">${esc(syncNote)}</p>${c?`<p>Server: ${esc(c.url)}</p><button class="p" id="now">Sync now</button> <button id="off">Disconnect</button>`:`<form class="g"><label>Server address<input name="url" required placeholder="https://..."></label><label>Server password<input name="p" type="password" required></label><label>6-digit server code<input name="code" required></label><button class="p">Connect as ${esc(Auth.user.u)}</button></form>`}</article>
 <article><h2>Waiting to be sent</h2>${L.filter(a=>a.dirty).map(a=>`<p>${row(a)} ${a.syncError?'<span class="r R">'+esc(a.syncError)+'</span>':''}</p>`).join('')||'Nothing waiting.'}</article>
 ${L.filter(a=>a.conflict).map(a=>`<article><h2>Conflict: changed on two devices</h2><p>${row(a)}</p><table><tr><th>Field</th><th>This device</th><th>Server</th></tr>${diff(a)}</table><button data-id="${esc(a.id)}" data-k="mine">Keep this device's version</button> <button data-id="${esc(a.id)}" data-k="server">Keep server version</button></article>`).join('')}`;
 await Stations.renderSync($('acct'),syncView);await Plans.renderSync($('acct'),syncView);
 const f=$('acct').querySelector('form');
 if(f)f.onsubmit=async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(f)),url=v.url.trim().replace(/\/+$/,'');
  // Plain http is accepted only on this computer or a private test network
  if(!/^(https:\/\/|http:\/\/(localhost|127\.|10\.|192\.168\.))/.test(url)){syncNote='Use an https:// address.';return syncView()}
  try{const d=await api({url},'POST','/login',{u:Auth.user.u,p:v.p,code:v.code.trim()});await saveCfg({url,token:d.token});await logEv('Connected to server');await sync()}
  catch(x){syncNote=x.status?x.message:'Server unreachable.'}syncView()};
 if(c){$('now').onclick=async()=>{await sync();syncView()};$('off').onclick=async()=>{localStorage.removeItem('sync:'+Auth.user.u);syncNote='Not connected.';await logEv('Disconnected from server');syncView()}}
 $('acct').querySelectorAll('[data-k]').forEach(b=>b.onclick=async()=>{const a=await getA(b.dataset.id);if(!confirm('This cannot be undone. Continue?'))return;
  const{conflict,...server}=a;await putA(b.dataset.k==='mine'?stamp({...conflict.mine,rev:a.rev,log:server.log}):server);await logEv('Resolved conflict, audit '+a.id);await list();await sync();syncView()})}

$('syncb').onclick=syncView;
const startLocal=window.startApp;window.startApp=async()=>{await startLocal();await status_();sync()};
addEventListener('online',sync);setInterval(sync,60000);
