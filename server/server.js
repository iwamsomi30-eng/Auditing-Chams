// Shared database for Auditing Champs. No packages needed: Node 22.13 or newer.
const http=require('http'),crypto=require('crypto'),fs=require('fs'),path=require('path'),{DatabaseSync}=require('node:sqlite');
const rules=require('../www/station-rules.js'),plans=require('../www/plan-rules.js'),signoff=require('../www/signoff-rules.js'),{vault}=require('./secure.js');
const dir=process.env.DATA_DIR||path.join(__dirname,'data');fs.mkdirSync(dir,{recursive:true});
const db=new DatabaseSync(path.join(dir,'champs.db'));
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(u TEXT PRIMARY KEY,data TEXT);
CREATE TABLE IF NOT EXISTS sessions(t TEXT PRIMARY KEY,u TEXT,exp INTEGER);
CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,rev INTEGER,data TEXT);
CREATE TABLE IF NOT EXISTS stations(id TEXT PRIMARY KEY,rev INTEGER,data TEXT);
CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY,rev INTEGER,data TEXT);
CREATE TABLE IF NOT EXISTS log(at TEXT,u TEXT,event TEXT,data TEXT);`);
const{seal,open}=vault(db);
// Every data column is bound to its table and row, so rows cannot be swapped.
const enc=(table,id,v)=>seal(JSON.stringify(v),table+'|'+id),dec=(table,id,v)=>JSON.parse(open(v,table+'|'+id));
const q=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a),all=s=>db.prepare(s).all();
const rows=table=>all(`SELECT id,rev,data FROM ${table}`).map(r=>({rev:r.rev,value:dec(table,r.id,r.data)}));
const row=(table,id)=>{const r=q(`SELECT rev,data FROM ${table} WHERE id=?`,id);return r&&{rev:r.rev,value:dec(table,id,r.data)}};
const users=()=>all('SELECT u,data FROM users').map(r=>dec('users',r.u,r.data));
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const scrypt=(p,s)=>crypto.scryptSync(p,s,32).toString('hex');
const B32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function totp(secret,step){const bits=[...secret].map(c=>B32.indexOf(c).toString(2).padStart(5,'0')).join('');
 const msg=Buffer.alloc(8);msg.writeUInt32BE(step,4);const h=crypto.createHmac('sha1',Buffer.from(bits.match(/.{8}/g).map(b=>parseInt(b,2)))).update(msg).digest();
 return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1e6).padStart(6,'0')}
const getU=u=>{const r=q('SELECT data FROM users WHERE u=?',u);return r&&dec('users',u,r.data)};
const putU=x=>run('INSERT OR REPLACE INTO users VALUES(?,?)',x.u,enc('users',x.u,x));
const active=x=>x&&!x.off&&!(x.role==='external'&&!(new Date(x.until+'T23:59:59')>=new Date()));
const norm=s=>String(s||'').trim().toLowerCase();
const assigned=(x,a)=>x.stations.some(s=>norm(s)===norm(a.kituo));
const planRows=()=>rows('plans').map(r=>({rev:r.rev,plan:r.value}));
const planOf=a=>a.planId?row('plans',String(a.planId))?.value:undefined;
// A plan gives its team access to that audit and its station, only while the plan is active and revealed.
const onPlan=(x,a)=>{const p=planOf(a);return plans.isMember(p,x)&&p.station===a.kituo};
const planned=(x,name)=>planRows().some(r=>r.plan.station===name&&plans.isMember(r.plan,x));
const canSee=(x,a)=>x.role==='lead'||(x.role!=='admin'&&(x.role==='manager'?assigned(x,a)&&!!a.released:a.owner===x.u||assigned(x,a)||plans.isMember(planOf(a),x)));
const audit=(u,event,data='')=>{const at=new Date().toISOString();run('INSERT INTO log VALUES(?,?,?,?)',at,u,event,seal(data,['log',at,u,event].join('|')))};
class Fail extends Error{constructor(code,msg){super(msg);this.code=code}}

// Saved evidence cannot be removed or rewritten: new photos are added to what is already there.
const list=v=>Array.isArray(v)?v:[];
function evidence(old,a){
 const pics=[...new Set([...list(old?.pics),...list(a.pics).filter(p=>typeof p==='string'&&p.startsWith('data:image/'))])];
 const info=new Map();
 for(const i of[...list(old?.photoInfo),...list(a.photoInfo)])if(i&&typeof i.h==='string'&&!info.has(i.h))info.set(i.h,i);
 if(pics.length>60)throw new Fail(400,'Too many photos in one audit.');
 return{pics,photoInfo:[...info.values()]}}

// The server decides what each role may change; the app is not trusted.
function merge(x,old,a){
 if(x.role==='admin')throw new Fail(403,'Your role cannot save audits.');
 if(old&&!canSee(x,old))throw new Fail(403,'Not permitted for this audit.');
 const log=[...new Set([...(old?.log||[]),...(Array.isArray(a.log)?a.log:[])])];
 if(x.role==='manager'){if(!old)throw new Fail(403,'Managers cannot create audits.');return checked(x,old,{...old,majibu:a.majibu,signs:{...old.signs,...(a.signs?.manager&&{manager:a.signs.manager})},actions:a.actions||old.actions,...evidence(old,a),log})}
 const mayWrite=v=>assigned(x,v)||onPlan(x,v);
 if(x.role!=='lead'&&!(mayWrite(a)&&(!old||mayWrite(old))))throw new Fail(403,'You are not assigned to this station.');
 const n={...a,...evidence(old,a),log,owner:old?old.owner:x.role==='lead'?a.owner||x.u:x.u};
 if(x.role!=='lead'){n.kij=old?old.kij:'0';n.nye=old?old.nye:'100';n.released=old?.released}
 return checked(x,old,n)}
function checked(x,old,n){const problem=signoff.guard(x,old,n);if(problem)throw new Fail(403,problem);return n}

// Station register: team leader and administrator edit; others only read their assigned stations.
const stationRows=()=>rows('stations').map(r=>({rev:r.rev,station:r.value}));
const editsStations=x=>x.role==='lead'||x.role==='admin';

function saveStation(x,id,{station,baseRev}){
 if(!editsStations(x))throw new Fail(403,'Your role cannot edit stations.');
 const next=rules.clean(station),rows=stationRows(),old=rows.find(r=>r.station.id===id);
 if(next.id!==id)throw new Fail(400,'Invalid station record.');
 if(old&&old.rev!==baseRev)return{conflict:true,rev:old.rev,station:old.station};
 if(old&&old.station.name!==next.name)throw new Fail(400,'A registered station cannot be renamed.');
 const problem=rules.validate(next,rows.map(r=>r.station));
 if(problem)throw new Fail(400,problem);
 const rev=(old?.rev||0)+1;
 run('INSERT OR REPLACE INTO stations VALUES(?,?,?)',id,rev,enc('stations',id,next));
 audit(x.u,`Saved station ${next.name} rev ${rev}`,JSON.stringify(next));
 return{rev,station:next}}

// Audit plans are secret: only the team leader writes them, and only the team reads its own.
function savePlan(x,id,{plan,baseRev}){
 if(x.role!=='lead')throw new Fail(403,'Only the audit team leader can plan audits.');
 const next=plans.clean(plan),rows=planRows(),old=rows.find(r=>r.plan.id===id);
 if(next.id!==id)throw new Fail(400,'Invalid plan.');
 if(old&&old.rev!==baseRev)return{conflict:true,rev:old.rev,plan:old.plan};
 const problem=plans.validate(next,rows.map(r=>r.plan));
 if(problem)throw new Fail(400,problem);
 if(!stationRows().some(r=>r.station.name===next.station))throw new Fail(400,'That station is not registered on the server.');
 for(const u of next.cancelled?[]:next.team){const m=getU(u);
  if(!active(m)||!plans.AUDITOR_ROLES.includes(m.role))throw new Fail(400,`${u} has no active auditor account on the server.`);
  if(m.role==='external'&&m.until<next.visitTo)throw new Fail(400,`Access for ${u} ends before the visit.`)}
 const rev=(old?.rev||0)+1;
 run('INSERT OR REPLACE INTO plans VALUES(?,?,?)',id,rev,enc('plans',id,next));
 audit(x.u,`Saved plan ${id} rev ${rev}`,JSON.stringify(next));
 return{rev,plan:next}}

function login({u,p,code}){u=norm(u);const x=getU(u),bad=new Fail(401,'Wrong username, password or code.');
 if(!x){scrypt(String(p),'x');throw bad}
 if(x.lockUntil>Date.now())throw new Fail(429,'Too many attempts. Try again in 15 minutes.');
 const now=Math.floor(Date.now()/3e4),step=[now-1,now,now+1].find(s=>s>(x.step||0)&&totp(x.totp,s)===code);
 if(scrypt(String(p),x.salt)!==x.hash||!step){x.fails=(x.fails||0)+1;if(x.fails>=5){x.fails=0;x.lockUntil=Date.now()+9e5}putU(x);audit(u,'Failed sign-in');throw bad}
 if(!active(x))throw new Fail(403,'This account is not active.');
 Object.assign(x,{fails:0,step});putU(x);const t=crypto.randomBytes(32).toString('hex');
 run('DELETE FROM sessions WHERE exp<?',Date.now());run('INSERT INTO sessions VALUES(?,?,?)',sha(t),u,Date.now()+30*864e5);audit(u,'Signed in');return{token:t}}

function route(method,url,token,body){
 if(method==='POST'&&url==='/login')return login(body);
 const s=q('SELECT u FROM sessions WHERE t=? AND exp>?',sha(token),Date.now()),x=s&&getU(s.u);
 if(!active(x))throw new Fail(401,'Sign in to the server again.');
 if(method==='GET'&&url==='/stations')return{stations:stationRows().filter(r=>editsStations(x)||assigned(x,{kituo:r.station.name})||planned(x,r.station.name))};
 if(method==='GET'&&url==='/plans')return{plans:planRows().filter(r=>x.role==='lead'||plans.isMember(r.plan,x))};
 if(method==='PUT'&&url.startsWith('/plan/'))return savePlan(x,decodeURIComponent(url.slice(6)),body);
 if(method==='GET'&&url==='/team'){if(x.role!=='lead')throw new Fail(403,'Not permitted.');
  return{team:users().filter(m=>active(m)&&plans.AUDITOR_ROLES.includes(m.role)).map(m=>({u:m.u,role:m.role,until:m.until}))}}
 if(method==='PUT'&&url.startsWith('/station/'))return saveStation(x,decodeURIComponent(url.slice(9)),body);
 if(method==='GET'&&url==='/index')return{user:{u:x.u,role:x.role,stations:x.stations,until:x.until},
  records:rows('records').map(r=>({rev:r.rev,a:r.value})).filter(r=>canSee(x,r.a)).map(r=>({id:r.a.id,rev:r.rev}))};
 const id=decodeURIComponent(url.split('/')[2]||''),r=id&&row('records',id),old=r&&r.value;
 if(url.startsWith('/record/')&&method==='GET'){if(!r||!canSee(x,old))throw new Fail(404,'Not found.');return{rev:r.rev,record:old}}
 if(url.startsWith('/record/')&&method==='PUT'){const a=body.record;
  if(!a||a.id!==id||typeof a.kituo!=='string'||!a.kituo.trim())throw new Fail(400,'Invalid audit.');
  if(r&&r.rev!==body.baseRev){if(!canSee(x,old))throw new Fail(403,'Not permitted for this audit.');return{conflict:true,rev:r.rev,record:old}}
  const n=merge(x,old,a),rev=(r?.rev||0)+1;delete n.dirty;delete n.conflict;delete n.rev;delete n.edit;delete n.syncError;
  run('INSERT OR REPLACE INTO records VALUES(?,?,?)',id,rev,enc('records',id,n));audit(x.u,`Saved audit ${id} rev ${rev}`,JSON.stringify(n));return{rev,record:n}}
 throw new Fail(404,'Unknown address.')}

function serve(port){return http.createServer((req,res)=>{
 const send=(c,o)=>{res.writeHead(c,{'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,PUT'});res.end(JSON.stringify(o))};
 if(req.method==='OPTIONS')return send(204,{});
 const chunks=[];let size=0;req.on('data',c=>{size+=c.length;if(size>2e7)req.destroy();else chunks.push(c)});
 req.on('end',()=>{try{send(200,route(req.method,req.url,(req.headers.authorization||'').slice(7),size?JSON.parse(Buffer.concat(chunks)):{}))}
  catch(e){if(!e.code||typeof e.code!=='number')console.error(e);send(typeof e.code==='number'?e.code:400,{error:typeof e.code==='number'?e.message:'Bad request.'})}})}).listen(port)}

// Account commands
function cli([cmd,u,role,stations='',until='']){u=norm(u);
 if(cmd==='list')return console.table(users().map(x=>{return{user:x.u,role:x.role,stations:x.stations.join(', '),until:x.until,off:!!x.off}}));
 let x=getU(u);
 if(cmd==='disable'||cmd==='enable'){if(!x)return console.log('No such user.');x.off=cmd==='disable';putU(x);run('DELETE FROM sessions WHERE u=?',u);audit('console',cmd+' '+u);return console.log('Done.')}
 if(cmd!=='user'||!u||!['inspector','external','lead','manager','admin'].includes(role)||(role==='external'&&!/^\d{4}-\d\d-\d\d$/.test(until)))
  return console.log('node server.js user NAME inspector|external|lead|manager|admin "Station A,Station B" [YYYY-MM-DD]\nnode server.js disable|enable NAME\nnode server.js list');
 // Creates the user, or updates role and stations. A new password and key are issued only for new users or with RESET=1.
 const fresh=!x||process.env.RESET;x={...x,u,role,until,stations:stations.split(',').map(s=>s.trim()).filter(Boolean)};
 if(fresh){const p=crypto.randomBytes(9).toString('base64url'),salt=crypto.randomBytes(16).toString('hex');
  Object.assign(x,{salt,hash:scrypt(p,salt),totp:[...crypto.randomBytes(32)].map(b=>B32[b%32]).join(''),step:0,fails:0,lockUntil:0});
  run('DELETE FROM sessions WHERE u=?',u);console.log(`Server password: ${p}\nAuthenticator setup key: ${x.totp}\nShown once. Give them to ${u} privately.`)}
 putU(x);audit('console',`user ${u} ${role}`);console.log('Saved.')}
module.exports={serve};
if(require.main===module){const a=process.argv.slice(2);if(a.length)cli(a);else{const port=process.env.PORT||8787;serve(port);console.log('Auditing Champs server on port '+port)}}
