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
let chain=Promise.resolve();
function logEv(event,user=me?.u||'-'){return chain=chain.then(async()=>{const all_=await rq(us('log').getAll()),prev=all_.at(-1)?.hash||'',e={at:new Date().toISOString(),user,event,prev};
e.hash=await sha([prev,e.at,user,event].join('|'));await rq(us('log','readwrite').add(e))})}
const weak=p=>p.length<8?'Password: at least 8 characters.':'';
async function setPw(x,pw){x.salt=hex(rand(16));x.hash=await hashPw(pw,x.salt);delete x.key}
const putU=x=>rq(us('users','readwrite').put(x));
const expired=()=>false;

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
function panel(title,fields,button,submit,extra='',links=[]){
 const g=$('gate');g.hidden=false;document.body.classList.add('gated');
 g.innerHTML=`<form><img class="glow" src="img/logo.png" alt="Auditing Chams"><h1>Auditing Chams</h1><h3>${title}</h3>${extra}${fields.map(([n,t,y='text'])=>`<label>${t}<input name="${n}" type="${y}" required></label>`).join('')}<p role="alert"></p><button class="p">${button}</button>${links.map(([t])=>`<a href="#">${t}</a>`).join('')}</form>`;
 const f=g.firstChild;f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button');b.disabled=true;
  try{const err=await submit(Object.fromEntries(new FormData(f)));if(err)f.querySelector('[role=alert]').textContent=err}catch(x){f.querySelector('[role=alert]').textContent='Error: '+x.message}b.disabled=false};
 f.querySelectorAll('a').forEach((a,i)=>a.onclick=e=>{e.preventDefault();links[i][1]()});
 f.querySelector('input')?.focus()}
const open2=()=>{$('gate').hidden=true;document.body.classList.remove('gated')};
const mail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const findUser=id=>rq(us('users').get(norm(id)));

function registerScreen(){panel('Create your account',[['name','Full name'],['u','Email','email'],['p','Password','password'],['p2','Repeat password','password']],'Create account',async v=>{
 const u=norm(v.u);if(!v.name.trim()||!mail(u))return'Enter your name and a valid email.';
 const w=weak(v.p);if(w)return w;if(v.p!==v.p2)return'Passwords do not match.';
 if(await findUser(u))return'This email already has an account. Sign in.';
 if(!Vault.ready){
  // Data saved by the earlier version is opened once with an old account.
  if((await rq(us('users').getAll())).some(x=>x.key)&&await Vault.hasData())return'First sign in once with your old username and password.';
  await Vault.create();await Vault.remember()}
 const x={u,name:v.name.trim(),role:'lead',stations:[],fails:0};await setPw(x,v.p);await putU(x);await logEv('Account created',u);await enter(x)},'',[['I already have an account',loginScreen]])}

async function fail(x){x.fails=(x.fails||0)+1;if(x.fails>=MAXFAIL){x.lockUntil=Date.now()+LOCKMS;x.fails=0;await logEv('Account locked for 15 minutes',x.u)}await putU(x);await logEv('Failed sign-in',x.u)}

function loginScreen(){panel(locked?'Locked. Enter your password to continue':'Sign in',locked?[['p','Password','password']]:[['u','Email'],['p','Password','password']],locked?'Unlock':'Sign in',async v=>{
 const x=await findUser(locked?me.u:v.u),bad='Wrong email or password.';
 if(!x){await hashPw(v.p,'x');return bad}
 if(x.lockUntil>Date.now())return'Too many attempts. Try again later.';
 if(await hashPw(v.p,x.salt)!==x.hash){await fail(x);return bad}
 if(!Vault.ready){
  if(x.key){await Vault.unlock(x.key,v.p)}else{if(await Vault.hasData())return'First sign in once with an old account.';await Vault.create()}
  await Vault.remember()}
 await enter(x)},'',locked?[]:[['Forgot password?',forgotScreen],['Create an account',registerScreen]])}

// Forgot password: a code is emailed and works for 10 minutes.
async function otp(body){
 if(!window.OTP_URL)throw new Error('The email service is not set up yet.');
 let d;try{d=await(await fetch(window.OTP_URL,{method:'POST',body:JSON.stringify(body),signal:AbortSignal.timeout(30000)})).json()}catch{throw new Error('No internet connection, or the email service did not answer.')}
 if(d.error)throw new Error(d.error)}
function forgotScreen(){panel('Forgot password',[['u','Your email','email']],'Send code',async v=>{
 const x=await findUser(v.u);if(!x||!mail(x.u))return'No account with this email on this device.';
 await otp({action:'send',email:x.u});resetScreen(x)},'',[['Back to sign in',loginScreen]])}
function resetScreen(x){let verified=false;panel('Enter the code sent to your email',[['c','6-digit code (valid 10 minutes)'],['p','New password','password'],['p2','Repeat password','password']],'Save and sign in',async v=>{
 const w=weak(v.p);if(w)return w;if(v.p!==v.p2)return'Passwords do not match.';
 if(!verified){await otp({action:'verify',email:x.u,otp:v.c.trim()});verified=true}
 if(!Vault.ready){if(await Vault.hasData())return'First sign in once with an old account.';await Vault.create();await Vault.remember()}
 await setPw(x,v.p);x.lockUntil=0;await logEv('Password reset by email',x.u);await enter(x)},'',[['Send a new code',forgotScreen],['Back to sign in',loginScreen]])}

// Every account on the device can use every part of the system.
async function enter(x){Object.assign(x,{fails:0,lockUntil:0,role:'lead',stations:x.stations||[]});for(const k of['totp','recovery','step','mustChange','off','until'])delete x[k];
 await putU(x);await Vault.migrate();const resume=locked;me=x;locked=false;seen=Date.now();await logEv(resume?'Unlocked':'Signed in');open2();if(resume)return;
 $('syncb').hidden=false;$('who').textContent=x.name;await startApp();go('dash')}

function view(v){if(!me)return;$('dash').hidden=$('audit').hidden=true;$('acct').hidden=false;
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.a===v));({me:mine,about:window.aboutView})[v]()}
const field=(n,t,y='text')=>`<label>${t}<input name="${n}" type="${y}" autocomplete="off"></label>`;

function mine(){$('acct').innerHTML=`<article><h2>My account</h2><p>${esc(me.name)} (${esc(me.u)})</p><form class="g">${field('old','Current password','password')}${field('p','New password','password')}<button class="p">Change password</button></form><p role="status"></p></article>`;
 const f=$('acct').querySelector('form');f.onsubmit=async e=>{e.preventDefault();const{old,p}=Object.fromEntries(new FormData(f)),s=$('acct').querySelector('[role=status]');
  if(await hashPw(old,me.salt)!==me.hash){await fail(me);if(me.lockUntil>Date.now())return location.reload();return s.textContent='Current password is wrong.'}
  const w=weak(p);if(w)return s.textContent=w;await setPw(me,p);await putU(me);await logEv('Password changed');f.reset();s.textContent='Password changed.'}}

document.querySelectorAll('nav button[data-a]').forEach(b=>b.onclick=()=>view(b.dataset.a));
$('aboutb').onclick=()=>{view('about');$('aboutb').classList.add('on')};
$('out_').onclick=async()=>{if(!confirm('Sign out? Unsaved work is lost.'))return;await logEv('Signed out');location.reload()};
for(const ev of['pointerdown','keydown','input','wheel','touchstart'])addEventListener(ev,()=>seen=Date.now(),{passive:true,capture:true});
async function watch(){if(!me||locked||Date.now()-seen<IDLE)return;locked=true;await logEv('Locked after inactivity');loginScreen()}
setInterval(watch,5000);

(async()=>{try{const o=indexedDB.open('champs_auth',1);o.onupgradeneeded=()=>{o.result.createObjectStore('users',{keyPath:'u'});o.result.createObjectStore('log',{autoIncrement:true})};
 udb=await rq(o);await Vault.restore();(await rq(us('users').count()))?loginScreen():registerScreen()}catch(e){$('gate').textContent='The account database could not be opened.'}})();
