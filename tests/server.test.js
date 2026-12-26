// Seva: usimbaji wa database, kuingia, na ruhusa za majukumu.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto');
const {execFileSync}=require('child_process'),{DatabaseSync}=require('node:sqlite');
const server=path.join(__dirname,'..','server','server.js');
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'champs-'));
const dir=tmp();process.env.DATA_DIR=dir;process.env.KEY_FILE=path.join(tmp(),'champs.key');
const cli=(...a)=>execFileSync(process.execPath,[server,...a],{env:process.env,encoding:'utf8'});
const B32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function code(secret){const bits=[...secret].map(c=>B32.indexOf(c).toString(2).padStart(5,'0')).join(''),msg=Buffer.alloc(8);
 msg.writeUInt32BE(Math.floor(Date.now()/3e4),4);const h=crypto.createHmac('sha1',Buffer.from(bits.match(/.{8}/g).map(b=>parseInt(b,2)))).update(msg).digest();
 return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1e6).padStart(6,'0')}
const raw=d=>Buffer.concat(fs.readdirSync(d).map(f=>fs.readFileSync(path.join(d,f))));

test('seva',async t=>{
 const account=(name,role,stations)=>{const out=cli('user',name,role,stations);return{u:name,p:out.match(/password: (\S+)/)[1],key:out.match(/setup key: (\S+)/)[1]}};
 const juma=account('juma','inspector','Mikumi'),boss=account('admin1','admin',''),mgr=account('meneja','manager','Mikumi');
 const srv=require(server).serve(0);await new Promise(r=>srv.once('listening',r));t.after(()=>srv.close());
 const call=async(method,url,body,token)=>{const r=await fetch(`http://127.0.0.1:${srv.address().port}${url}`,{method,headers:{authorization:'Bearer '+(token||'')},body:body&&JSON.stringify(body)});return{status:r.status,...await r.json()}};
 const login=async a=>(await call('POST','/login',{u:a.u,p:a.p,code:code(a.key)})).token;
 const tj=await login(juma),ta=await login(boss),tm=await login(mgr);
 const record={id:'r1',kituo:'Mikumi',maelezo:'SIRI-YA-UKAGUZI'};

 await t.test('mkaguzi anahifadhi na kusoma ukaguzi wake',async()=>{
  assert.strictEqual((await call('PUT','/record/r1',{record,baseRev:0},tj)).rev,1);
  assert.strictEqual((await call('GET','/record/r1',null,tj)).record.maelezo,'SIRI-YA-UKAGUZI');});
 await t.test('admin na meneja (kabla ya kutolewa) hawaoni ukaguzi',async()=>{
  assert.strictEqual((await call('GET','/record/r1',null,ta)).status,404);
  assert.strictEqual((await call('GET','/record/r1',null,tm)).status,404);});
 await t.test('bila token hakuna data',async()=>assert.strictEqual((await call('GET','/index')).status,401));
 await t.test('database haina maandishi wazi',()=>{
  const bytes=raw(dir);for(const secret of['SIRI-YA-UKAGUZI',juma.key,'"role"'])assert.ok(!bytes.includes(secret),secret+' inaonekana');});
 await t.test('rekodi iliyoandikwa wazi moja kwa moja kwenye database inakataliwa',async()=>{
  const db=new DatabaseSync(path.join(dir,'champs.db'));db.prepare("INSERT INTO records VALUES('x1',1,?)").run(JSON.stringify({id:'x1',kituo:'Mikumi',owner:'juma'}));db.close();
  assert.strictEqual((await call('GET','/record/x1',null,tj)).status,400);});
});

test('database ya zamani inasimbwa yenyewe, na key ikipotea seva inagoma',()=>{
 const d=tmp(),keyFile=path.join(tmp(),'champs.key'),env={...process.env,DATA_DIR:d,KEY_FILE:keyFile};
 const old=new DatabaseSync(path.join(d,'champs.db'));
 old.exec('PRAGMA journal_mode=WAL;CREATE TABLE users(u TEXT PRIMARY KEY,data TEXT)');
 old.prepare('INSERT INTO users VALUES(?,?)').run('asha',JSON.stringify({u:'asha',role:'lead',stations:['ZAMANI-WAZI']}));old.close();
 const run=()=>execFileSync(process.execPath,[server,'list'],{env,encoding:'utf8',stdio:'pipe'});
 assert.match(run(),/asha/);assert.ok(!raw(d).includes('ZAMANI-WAZI'));
 fs.unlinkSync(keyFile);assert.throws(run);assert.ok(!fs.existsSync(keyFile));
});
