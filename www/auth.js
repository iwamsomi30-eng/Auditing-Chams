// Step 2: login, two-step verification, roles, activity log. Local to this device until step 3.
const ROLES={inspector:'Internal auditor',external:'External auditor',lead:'Audit team leader',manager:'Station manager',admin:'System administrator'};
const ITER=600000,MAXFAIL=5,LOCKMS=15*6e4,IDLE=10*6e4;
let udb,me=null,locked=false,seen=Date.now();
const rq=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const us=(s,m='readonly')=>udb.transaction(s,m).objectStore(s);
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const rand=n=>crypto.getRandomValues(new Uint8Array(n));
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
async function hashPw(pw,salt){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveBits']);
return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new TextEncoder().encode(salt),iterations:ITER},k,256))}
const B32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
async function totp(secret,step){let bits=[...secret].map(c=>B32.indexOf(c).toString(2).padStart(5,'0')).join('');
const key=new Uint8Array(bits.match(/.{8}/g).map(b=>parseInt(b,2))),msg=new DataView(new ArrayBuffer(8));msg.setUint32(4,step);
const k=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-1'},false,['sign']),h=new Uint8Array(await crypto.subtle.sign('HMAC',k,msg.buffer));
const o=h[19]&15;return String((new DataView(h.buffer).getUint32(o)&0x7fffffff)%1e6).padStart(6,'0')}
let chain=Promise.resolve();
function logEv(event,user=me?.u||'-'){return chain=chain.then(async()=>{const all_=await rq(us('log').getAll()),prev=all_.at(-1)?.hash||'',e={at:new Date().toISOString(),user,event,prev};
e.hash=await sha([prev,e.at,user,event].join('|'));await rq(us('log','readwrite').add(e))})}
const weak=(p,u)=>p.length<10||!/[a-z]/i.test(p)||!/\d/.test(p)||p.toLowerCase().includes(u)?'Password: at least 10 characters, with letters and numbers, without your username.':'';
// Every new password also locks a fresh copy of the data key for that user.
async function setPw(x,pw){x.salt=hex(rand(16));x.hash=await hashPw(pw,x.salt);if(Vault.ready)x.key=await Vault.wrap(pw)}
// Opens the data key at sign-in. Returns a message when this user cannot yet read the data.
async function unlockData(x,pw){if(x.key){await Vault.unlock(x.key,pw);return''}
 if((await rq(us('users').getAll())).some(u=>u.key))return'Ask the administrator to reset your password, then sign in with the temporary one.';
 if(x.role!=='admin')return'After this update the administrator must sign in first.';
 await Vault.create();x.key=await Vault.wrap(pw);await putU(x);await logEv('Data encryption enabled',x.u);return''}
const putU=x=>rq(us('users','readwrite').put(x));
const expired=x=>x.role==='external'&&(!x.until||new Date(x.until+'T23:59:59')<new Date());

// Permissions
const norm=s=>String(s||'').trim().toLowerCase();
const Auth=window.Auth={
 get user(){return me},
 canSee(a){if(!me)return false;if(me.role==='lead')return true;const mine=me.stations.some(s=>norm(s)===norm(a.kituo));
  if(me.role==='manager')return mine&&!!a.released;if(me.role==='admin')return false;return a.owner===me.u||mine||Plans.member(a)},
 saveError(a){if(!me||me.role==='admin')return'Your role cannot save audits.';
  if(me.role!=='lead'&&!me.stations.some(s=>norm(s)===norm(a.kituo))&&!Plans.allows(a))return'You are not assigned to this station.';return''},
 apply(a){if(!me)return;const m=me.role==='manager',lead=me.role==='lead';
  document.querySelectorAll('#form input,#form select,#form textarea').forEach(e=>e.disabled=m&&!['majibu','pic'].includes(e.id));
  for(const id of['kij','nye'])$(id).disabled=!lead;
  $('mkaguzi').readOnly=true;if(!a.mkaguzi&&!m)$('mkaguzi').value=me.name;
  $('addP').hidden=$('new').hidden=m;$('exp').hidden=$('bpwl').hidden=$('imp').parentElement.hidden=!lead;$('hist').hidden=m;
  $('rel').hidden=!lead||!a.log||!!a.released}
};
$('rel').onclick=async()=>{if(me?.role!=='lead')return;const a=all.find(x=>x.id===cur.id);if(!a)return;
 a.released=true;a.log=[...a.log,`${new Date().toLocaleString()} (${me.name}): Findings released to station manager`];
 await req(store('readwrite').put(stamp(a)));sync();await logEv('Released findings, audit '+a.id);await list();open_(a)};

// Screens
function panel(title,fields,button,submit,extra=''){
 const g=$('gate');g.hidden=false;document.body.classList.add('gated');
 g.innerHTML=`<form><img class="glow" src="img/logo.png" alt="Auditing Chams"><h1>Auditing Chams</h1><h3>${title}</h3>${extra}${fields.map(([n,t,y='text'])=>`<label>${t}<input name="${n}" type="${y}" required autocomplete="off"></label>`).join('')}<p role="alert"></p><button class="p">${button}</button><small>Author &amp; publisher: John Chambala James</small></form>`;
 const f=g.firstChild;f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button');b.disabled=true;
  try{const err=await submit(Object.fromEntries(new FormData(f)));if(err)f.querySelector('[role=alert]').textContent=err}catch(x){f.querySelector('[role=alert]').textContent='Error: '+x.message}b.disabled=false};
 f.querySelector('input')?.focus()}
const open2=()=>{$('gate').hidden=true;document.body.classList.remove('gated')};

function setupScreen(){panel('First use: create the system administrator',[['name','Full name'],['u','Username'],['p','Password','password'],['p2','Repeat password','password']],'Create account',async v=>{
 const u=norm(v.u),w=weak(v.p,u);if(w)return w;if(v.p!==v.p2)return'Passwords do not match.';
 const x={u,name:v.name.trim(),role:'admin',stations:[],fails:0};await Vault.create();await setPw(x,v.p);await putU(x);await logEv('Administrator created',u);loginScreen()})}

async function fail(x){x.fails=(x.fails||0)+1;if(x.fails>=MAXFAIL){x.lockUntil=Date.now()+LOCKMS;x.fails=0;await logEv('Account locked for 15 minutes',x.u)}await putU(x);await logEv('Failed sign-in',x.u)}

function loginScreen(){panel(locked?'Locked. Enter your password to continue':'Sign in',locked?[['p','Password','password']]:[['u','Username'],['p','Password','password']],locked?'Unlock':'Sign in',async v=>{
 const u=locked?me.u:norm(v.u),x=await rq(us('users').get(u)),bad='Wrong username or password.';
 if(!x){await hashPw(v.p,'x');await logEv('Failed sign-in (unknown user)',u.slice(0,30));return bad}
 if(x.lockUntil>Date.now())return'Too many attempts. Try again later.';
 if(await hashPw(v.p,x.salt)!==x.hash){await fail(x);return bad}
 if(x.off||expired(x))return'This account is not active. Contact the administrator.';
 const blocked=await unlockData(x,v.p);if(blocked)return blocked;
 x.mustChange?changeScreen(x):x.totp?codeScreen(x):enrolScreen(x)},locked?'<p><a href="">Sign in as someone else</a> (unsaved work is lost)</p>':'')}

function changeScreen(x){panel('Choose your own password',[['p','New password','password'],['p2','Repeat password','password']],'Save password',async v=>{
 const w=weak(v.p,x.u);if(w)return w;if(v.p!==v.p2)return'Passwords do not match.';
 if(await hashPw(v.p,x.salt)===x.hash)return'Choose a different password.';
 await setPw(x,v.p);x.mustChange=false;await putU(x);await logEv('Password changed',x.u);x.totp?codeScreen(x):enrolScreen(x)})}

async function checkCode(x,code,secret){const now=Math.floor(Date.now()/3e4);
 for(const s of[now-1,now,now+1])if(s>(x.step||0)&&await totp(secret,s)===code){x.step=s;return true}return false}

function enrolScreen(x){const secret=[...rand(32)].map(b=>B32[b%32]).join('');
 panel('Set up two-step verification',[['c','6-digit code from the app']],'Confirm',async v=>{
  if(!await checkCode(x,v.c.trim(),secret))return'Wrong code. Check that the phone and computer clocks are correct.';
  const codes=Array.from({length:8},()=>hex(rand(5)));x.totp=await Vault.seal(secret,'totp/'+x.u);x.recovery=await Promise.all(codes.map(sha));await putU(x);await logEv('Two-step verification enabled',x.u);
  panel('Write these recovery codes on paper',[],'I have saved them',()=>enter(x),`<p>Each works once if you lose your phone.</p><pre>${codes.join('\n')}</pre>`)},
  `<p>In Google Authenticator (or similar), choose <b>Enter a setup key</b>, time based, and type:</p><pre>${secret.match(/.{4}/g).join(' ')}</pre>`)}

// Older accounts kept the setup key in clear; it is encrypted at the next sign-in.
async function totpOf(x){if(typeof x.totp!=='string')return Vault.open(x.totp,'totp/'+x.u);const s=x.totp;x.totp=await Vault.seal(s,'totp/'+x.u);return s}

function codeScreen(x){panel('Two-step verification',[['c','6-digit code, or a recovery code']],'Verify',async v=>{
 if(x.lockUntil>Date.now())return'Too many attempts. Try again later.';
 const c=v.c.trim().toLowerCase().replace(/\s/g,''),h=await sha(c),i=(x.recovery||[]).indexOf(h);
 if(i>=0){x.recovery.splice(i,1);await logEv('Recovery code used',x.u)}else if(!await checkCode(x,c,await totpOf(x))){await fail(x);return'Wrong code.'}
 await enter(x)})}

async function enter(x){x.fails=0;x.lockUntil=0;await putU(x);await Vault.migrate();const resume=locked;me=x;locked=false;seen=Date.now();await logEv(resume?'Unlocked':'Signed in');open2();if(resume)return;
 const adm=x.role==='admin';
 document.querySelectorAll('nav button[data-v]').forEach(b=>b.hidden=adm||(x.role==='manager'&&b.dataset.s==='0'));
 document.querySelectorAll('nav button[data-a=users],nav button[data-a=log]').forEach(b=>b.hidden=!adm);
 $('q').hidden=adm;$('syncb').hidden=false;$('plb').hidden=!['inspector','external','lead'].includes(x.role);$('who').textContent=`${x.name}, ${ROLES[x.role]}`;
 if(adm)view('users');else{await startApp();go('dash')}}

// Account views (administrator: accounts and log, never audit results)
function view(v){if(!me||(!['me','about'].includes(v)&&me.role!=='admin'))return;$('dash').hidden=$('audit').hidden=true;$('acct').hidden=false;
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.a===v));({users,log:logView,me:mine,about:window.aboutView})[v]()}
const field=(n,t,y='text')=>`<label>${t}<input name="${n}" type="${y}" autocomplete="off"></label>`;
const temp=()=>'Tmp-'+hex(rand(6))+'-7';

async function users(note=''){const list_=await rq(us('users').getAll());
 $('acct').innerHTML=`<article><h2>Users</h2><p role="status">${esc(note)}</p><table><tr><th>User</th><th>Role</th><th>Stations</th><th>Status</th><th>Actions</th></tr>${list_.map(x=>`<tr><td>${esc(x.name)}<br><small>${esc(x.u)}</small></td><td>${ROLES[x.role]}</td><td>${esc(x.stations.join(', '))}</td><td>${x.off?'Disabled':expired(x)?'Expired':'Active'}</td><td>${x.u===me.u?'(you)':['Edit',x.off?'Enable':'Disable','Reset password','Reset 2-step'].map(n=>`<button data-u="${esc(x.u)}">${n}</button>`).join(' ')}</td></tr>`).join('')}</table></article>
 <article><h2>Add or edit user</h2><form class="g">${field('name','Full name')}${field('u','Username')}<label>Role<select name="role">${Object.entries(ROLES).map(([k,t])=>`<option value="${k}">${t}</option>`).join('')}</select></label>${field('stations','Assigned stations (comma separated)')}${field('until','Access ends (external only)','date')}<button class="p">Save user</button></form></article>`;
 const f=$('acct').querySelector('form'),E=f.elements;let editing='';
 f.onsubmit=async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(f)),u=editing||norm(v.u),old=await rq(us('users').get(u));
  if(!u||!v.name.trim())return users('Enter a name and username.');if(!editing&&old)return users('That username already exists.');
  if(v.role==='external'&&!v.until)return users('External auditors need an end date.');
  const x={...old,u,name:v.name.trim(),role:v.role,until:v.until,stations:v.stations.split(',').map(s=>s.trim()).filter(Boolean)};let msg='Saved.';
  if(!old){const t=temp();await setPw(x,t);x.mustChange=true;msg=`Temporary password for ${u}: ${t} (shown once)`}
  await putU(x);await logEv(`${old?'Edited':'Created'} user ${u} as ${x.role}; stations: ${x.stations.join(', ')||'none'}`);users(msg)};
 $('acct').querySelectorAll('td button').forEach(b=>b.onclick=async()=>{const x=await rq(us('users').get(b.dataset.u)),n=b.textContent;
  if(n==='Edit'){editing=x.u;for(const k of['name','u','role','until'])E[k].value=x[k]||'';E.stations.value=x.stations.join(', ');E.u.disabled=true;return E.name.focus()}
  if(!confirm(`${n} for ${x.u}?`))return;let msg='Done.';
  if(n==='Reset password'){const t=temp();await setPw(x,t);x.mustChange=true;x.lockUntil=0;msg=`Temporary password for ${x.u}: ${t} (shown once)`}
  else if(n==='Reset 2-step'){delete x.totp;x.recovery=[];x.step=0}else x.off=n==='Disable';
  await putU(x);await logEv(`${n}: ${x.u}`);users(msg)})}

async function logView(){const L=await rq(us('log').getAll());let prev='',ok=true;
 for(const e of L){if(e.prev!==prev||e.hash!==await sha([prev,e.at,e.user,e.event].join('|')))ok=false;prev=e.hash}
 $('acct').innerHTML=`<article><h2>Activity log</h2><p class="r ${ok?'G':'R'}">${ok?'Log chain is consistent.':'Warning: the log has been altered.'}</p><table><tr><th>Time</th><th>User</th><th>Event</th></tr>${L.slice(-300).reverse().map(e=>`<tr><td>${esc(new Date(e.at).toLocaleString())}</td><td>${esc(e.user)}</td><td>${esc(e.event)}</td></tr>`).join('')}</table></article>`}

function mine(){$('acct').innerHTML=`<article><h2>My account</h2><p>${esc(me.name)} (${esc(me.u)}), ${ROLES[me.role]}</p><form class="g">${field('old','Current password','password')}${field('p','New password','password')}<button class="p">Change password</button></form><p role="status"></p></article>`;
 const f=$('acct').querySelector('form');f.onsubmit=async e=>{e.preventDefault();const{old,p}=Object.fromEntries(new FormData(f)),s=$('acct').querySelector('[role=status]');
  if(await hashPw(old,me.salt)!==me.hash){await fail(me);if(me.lockUntil>Date.now())return location.reload();return s.textContent='Current password is wrong.'}
  const w=weak(p,me.u);if(w)return s.textContent=w;await setPw(me,p);await putU(me);await logEv('Password changed');f.reset();s.textContent='Password changed.'}}

document.querySelectorAll('nav button[data-a]').forEach(b=>b.onclick=()=>view(b.dataset.a));
$('aboutb').onclick=()=>{view('about');$('aboutb').classList.add('on')};
$('out_').onclick=async()=>{if(!confirm('Sign out? Unsaved work is lost.'))return;await logEv('Signed out');location.reload()};
for(const ev of['pointerdown','keydown','input','wheel','touchstart'])addEventListener(ev,()=>seen=Date.now(),{passive:true,capture:true});
async function watch(){if(!me||locked||Date.now()-seen<IDLE)return;locked=true;await logEv('Locked after inactivity');loginScreen()}
setInterval(watch,5000);
// Re-check the account so that disabling or expiry takes effect in an open session
setInterval(async()=>{if(!me)return;const x=await rq(us('users').get(me.u));if(x.off||expired(x))location.reload()},3e4);

(async()=>{try{const o=indexedDB.open('champs_auth',1);o.onupgradeneeded=()=>{o.result.createObjectStore('users',{keyPath:'u'});o.result.createObjectStore('log',{autoIncrement:true})};
 udb=await rq(o);(await rq(us('users').count()))?loginScreen():setupScreen()}catch(e){$('gate').textContent='The account database could not be opened.'}})();
