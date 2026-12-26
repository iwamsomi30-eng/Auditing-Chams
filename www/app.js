
const $=id=>document.getElementById(id);
const F={plan:[['kituo','Station'],['mkaguzi','Auditor'],['mafuta','Fuel type','Diesel|Petrol'],['kuanzia','From','date'],['hadi','To','date'],['kij','Green: variance up to (L)','number'],['nye','Red: above (L)','number']],
tank:[['salio','Opening stock','number'],['pokea','Received','number'],['hamisha','Transferred out','number'],['dip','Closing dip (actual)','number']],
gimis:[['issued','Issued in GIMIS during period','number'],['kabla','Of those, dispensed before period','number'],['pending','Dispensed but not yet issued (incl. credit)','number'],['dnote','Delivery note litres','number'],['grn','Litres received in GIMIS','number']],
notes:[['maelezo','Auditor remarks','area'],['majibu','Station manager response','area'],['hatua','Action required','area'],['mhusika','Responsible person'],['mwisho','Due date','date'],['hali','Status','Open|In progress|Completed']]};
for(const k in F)for(const[n,t,y='text']of F[k]){const l=document.createElement('label');l.textContent=t;const e=document.createElement(y==='area'?'textarea':y.includes('|')?'select':'input');e.id=n;
if(y.includes('|'))y.split('|').forEach(o=>e.add(new Option(o)));else if(y!=='area')e.type=y;if(y==='number'){e.min=0;e.step='any'}if(n==='kituo')e.setAttribute('list','stationNames');l.append(e);$(k).append(l)}
const keys=Object.values(F).flat().map(f=>f[0]);
const EXTRA=['tanks','store','assets','checks','survey'];
let db,cur,all=[];
// Encrypted stores already return promises.
const req=r=>r instanceof Promise?r:new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const store=Vault.box('champs',m=>db.transaction('a',m).objectStore('a'));
function pumpRow(p={}){const d=document.createElement('div');d.className='g pump';
for(const[n,t]of[['jina','Pump'],['m1','Opening meter'],['m2','Closing meter'],['test','Test litres returned']]){const l=document.createElement('label');l.textContent=t;const i=document.createElement('input');i.dataset.n=n;i.type=n==='jina'?'text':'number';i.step='any';i.value=p[n]??'';l.append(i);d.append(l)}
for(const[n,t,o]of[['seal','Meter seal',['','Intact','Broken','Missing','Not fitted']],['note','Pump remarks']]){const l=document.createElement('label');l.textContent=t;const i=document.createElement(o?'select':'input');i.dataset.n=n;if(o)o.forEach(v=>i.add(new Option(v||'Choose...',v)));i.value=p[n]??'';l.append(i);d.append(l)}$('pumps').append(d)}
function read(){const a={...cur};keys.forEach(k=>a[k]=$(k).value);a.pumps=[...document.querySelectorAll('.pump')].map(d=>Object.fromEntries([...d.querySelectorAll('[data-n]')].map(i=>[i.dataset.n,i.value])));return a}
function calc(a){const has=(...v)=>v.every(x=>x!==''&&x!=null),N=x=>+x||0,res=[];
const P=a.pumps||[],bad=P.some(p=>has(p.m1,p.m2)&&(+p.m2-+p.m1-N(p.test))<0);
const full=P.length&&P.every(p=>has(p.m1,p.m2))&&!bad,M=P.reduce((s,p)=>s+N(p.m2)-N(p.m1)-N(p.test),0);
const add=(t,d,info)=>{const x=Math.abs(d),c=x<=N(a.kij)+.001?'G':x>N(a.nye)?'R':'Y';res.push({c,t:`${t}: variance L ${d.toLocaleString('en',{maximumFractionDigits:2})} (${info})`})};
if(full&&has(a.issued,a.kabla,a.pending)){const R=N(a.issued)-N(a.kabla)+N(a.pending);add('Sales (M − R)',M-R,`M=${M}, R=${R}`)}
if(full&&has(a.salio,a.pokea,a.hamisha,a.dip)){const E=N(a.salio)+N(a.pokea)-N(a.hamisha)-M;add('Tank (actual − expected)',N(a.dip)-E,`expected=${E}`)}
if(has(a.dnote,a.grn))add('Receipts (GIMIS − delivery note)',N(a.grn)-N(a.dnote),`GIMIS=${a.grn}`);
return{res,bad}}
function show(){const{res,bad}=calc(read()),o=$('out');o.textContent=bad?'Error: closing meter (less test litres) is below opening meter. Correct it before saving.':res.length?'':'Enter readings to see variances.';
const W={G:'Green: acceptable',Y:'Yellow: needs explanation',R:'Red: investigate'};for(const r of res){const d=document.createElement('div');d.className='r '+r.c;d.textContent=r.t+'. '+W[r.c];o.append(d)}}
function open_(a){cur=a;keys.forEach(k=>{const e=$(k);e.value=a[k]??(e.tagName==='SELECT'?e.options[0].value:k==='kij'?0:k==='nye'?100:'')});$('pumps').textContent='';(a.pumps||[{}]).forEach(pumpRow);
$('pics').textContent='';(a.pics||[]).forEach(s=>{const i=new Image();i.src=s;i.alt='Evidence';$('pics').append(i)});
$('hist').textContent='';(a.log||[]).forEach(h=>{const d=document.createElement('div');d.textContent=h;$('hist').append(d)});$('msg').textContent='';show();Auth.apply(a)}
async function list(){all=(await req(store('readonly').getAll())).filter(Auth.canSee);const L=$('list');L.textContent=all.length?'':'Nothing yet. Fill in the form and save.';
for(const a of all){const b=document.createElement('button'),c=calc(a).res.map(r=>r.c);b.className=c.includes('R')?'R':c.includes('Y')?'Y':c.length?'G':'';b.textContent=`${a.kituo}, ${a.mafuta}, ${a.kuanzia||'?'} to ${a.hadi||'?'}`;b.onclick=()=>open_(a);L.append(b)}}
$('form').addEventListener('input',show);$('addP').onclick=()=>pumpRow();$('new').onclick=()=>open_({id:Date.now()+''});$('print').onclick=()=>print();
$('pic').onchange=async e=>{const a=read();a.pics=[...(a.pics||[])];for(const f of e.target.files){const b=await createImageBitmap(f),s=Math.min(1,1000/b.width),c=document.createElement('canvas');c.width=b.width*s;c.height=b.height*s;c.getContext('2d').drawImage(b,0,0,c.width,c.height);a.pics.push(c.toDataURL('image/jpeg',.7))}open_(a);e.target.value='';$('msg').textContent='Photos added. Press Save.'};
$('save').onclick=async()=>{let a=read();const found=await req(store('readonly').get(a.id));
if(found&&!Auth.canSee(found))return $('msg').textContent='Not permitted.';
if(found?.conflict)return $('msg').textContent='Resolve the conflict in Sync first.';
if(Auth.user.role==='manager'){if(!found)return;a={...found,majibu:a.majibu,pics:a.pics,photoInfo:a.photoInfo}}
const denied=Auth.saveError(a);if(denied)return $('msg').textContent=denied;a.owner=found?found.owner:Auth.user.u;if(!a.kituo.trim()||!a.mkaguzi.trim())return $('msg').textContent='Enter station and auditor.';if(calc(a).bad)return $('msg').textContent='Correct the meter readings.';
const old=found,ch=old?[...keys,'pumps','pics',...EXTRA].filter(k=>JSON.stringify(old[k])!==JSON.stringify(a[k])).map(k=>k==='pics'?'photos updated':EXTRA.includes(k)?`${k} updated`:`${k}: ${JSON.stringify(old[k])} → ${JSON.stringify(a[k])}`):['Audit created'];
if(ch.length)a.log=[...(a.log||[]),`${new Date().toLocaleString()} (${Auth.user.name}): ${ch.join('; ')}`];
try{stamp(a);await req(store('readwrite').put(a));await logEv('Saved audit '+a.id);await list();open_(a);$('msg').textContent='Saved.';sync()}catch(e){$('msg').textContent='Not saved: '+e.message}};
// Backups leave the app only in encrypted form.
async function backup(){const p=$('bpw').value;if(p.length<10){$('msg').textContent='Type a backup password of at least 10 characters.';$('bpw').focus();return null}
 const data=await Vault.sealBackup(all,p);$('bpw').value='';return data}
$('exp').onclick=async()=>{const data=await backup();if(!data)return;const l=document.createElement('a');l.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));l.download='champs-backup.json';l.click()};
$('imp').onchange=async e=>{try{const text=await e.target.files[0].text();let d=JSON.parse(text);if(d.champs)d=await Vault.openBackup(text,$('bpw').value);$('bpw').value='';let n=0;for(const a of d)if(a.id&&Auth.user.role==='lead'&&!await req(store('readonly').get(a.id))){await req(store('readwrite').put(stamp({...a,rev:0})));n++}await list();alert(`${n} audits added.`)}catch{alert('Backup not opened. Check the file and type its backup password first.')}e.target.value=''};
window.startApp=async()=>{try{const o=indexedDB.open('champs',1);o.onupgradeneeded=()=>o.result.createObjectStore('a',{keyPath:'id'});db=await req(o);open_({id:Date.now()+''});await list()}catch(e){$('msg').textContent='The database could not be opened.'}};
