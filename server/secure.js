// Step 11: the server database is encrypted with AES-256-GCM. The key is kept apart from the database.
const crypto=require('crypto'),fs=require('fs'),path=require('path');
const TABLES=[['users',['u']],['records',['id']],['stations',['id']],['plans',['id']],['log',['at','u','event']]];

function loadKey(exists){
 let hex=process.env.CHAMPS_KEY;
 if(!hex){const file=process.env.KEY_FILE||path.join(__dirname,'key','champs.key');
  if(!fs.existsSync(file)){
   // Never make a new key for data that another key has already encrypted.
   if(exists)throw new Error('The database is encrypted but its key is missing: '+file);
   fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
   fs.writeFileSync(file,crypto.randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});
   console.log(`New database key: ${file}\nKeep a copy of it somewhere else. Without it the data cannot be read.`)}
  hex=fs.readFileSync(file,'utf8')}
 hex=hex.trim();if(!/^[0-9a-f]{64}$/i.test(hex))throw new Error('The database key must be 64 hexadecimal characters.');
 return Buffer.from(hex,'hex')}

// Opens the vault of a database, encrypting data left in clear by earlier versions.
function vault(db){
 db.exec('CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT)');
 const canary=db.prepare("SELECT v FROM meta WHERE k='canary'").get(),key=loadKey(!!canary);
 const seal=(text,context)=>{const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv).setAAD(Buffer.from(context));
  const body=Buffer.concat([c.update(String(text),'utf8'),c.final()]);return'v1.'+Buffer.concat([iv,c.getAuthTag(),body]).toString('base64')};
 const open=(value,context)=>{if(!String(value).startsWith('v1.'))throw new Error('Unencrypted data in the database.');
  const b=Buffer.from(value.slice(3),'base64'),d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12),{authTagLength:16}).setAAD(Buffer.from(context)).setAuthTag(b.subarray(12,28));
  return Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8')};
 if(canary){try{open(canary.v,'canary')}catch{throw new Error('Wrong database key.')}}
 else{db.exec('PRAGMA secure_delete=ON;BEGIN IMMEDIATE');
  try{for(const[table,cols]of TABLES)for(const r of db.prepare(`SELECT rowid AS n,${cols},data FROM ${table}`).all())
    db.prepare(`UPDATE ${table} SET data=? WHERE rowid=?`).run(seal(r.data??'',[table,...cols.map(c=>r[c])].join('|')),r.n);
   db.prepare("INSERT INTO meta VALUES('canary',?)").run(seal('ok','canary'));db.exec('COMMIT')}
  catch(e){db.exec('ROLLBACK');throw e}
  // Removes the old clear text from free pages and from the write-ahead file.
  db.exec('VACUUM;PRAGMA wal_checkpoint(TRUNCATE)')}
 return{seal,open}}
module.exports={vault};
