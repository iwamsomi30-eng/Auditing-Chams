// Usimbaji wa data kwenye kifaa (www/vault.js).
const test=require('node:test'),assert=require('node:assert');
const V=require('../www/vault.js');

test('rekodi iliyosimbwa haionyeshi maandishi na inafunguka tena',async()=>{
 V.lock();await V.create();
 const row=await V.sealRow('champs',{id:'1',kituo:'Mikumi',litres:500});
 assert.deepStrictEqual(Object.keys(row).sort(),['_e','ct','id','iv']);
 assert.ok(!Buffer.from(row.ct).includes('Mikumi'));
 assert.deepStrictEqual(await V.openRow('champs',row),{id:'1',kituo:'Mikumi',litres:500});
});
test('rekodi haiwezi kuhamishiwa id au database nyingine, wala kuchezewa',async()=>{
 V.lock();await V.create();
 const row=await V.sealRow('champs',{id:'1',kituo:'A'});
 await assert.rejects(V.openRow('champs',{...row,id:'2'}));
 await assert.rejects(V.openRow('champs_plan',row));
 const ct=new Uint8Array(row.ct.slice(0));ct[0]^=1;
 await assert.rejects(V.openRow('champs',{...row,ct:ct.buffer}));
});
test('nenosiri sahihi pekee linafungua key',async()=>{
 V.lock();await V.create();const row=await V.sealRow('champs',{id:'1',x:1}),wrapped=await V.wrap('Siri-ndefu-123');
 V.lock();await assert.rejects(V.openRow('champs',row));
 await assert.rejects(V.unlock(wrapped,'Siri-mbaya-123'));assert.strictEqual(V.ready,false);
 await V.unlock(wrapped,'Siri-ndefu-123');assert.strictEqual((await V.openRow('champs',row)).x,1);
});
test('rekodi za zamani ambazo hazijasimbwa bado zinasomeka',async()=>{
 assert.deepStrictEqual(await V.openRow('champs',{id:'9',kituo:'B'}),{id:'9',kituo:'B'});
});
test('backup inalindwa kwa nenosiri lake',async()=>{
 const file=await V.sealBackup([{id:'1',kituo:'Kilosa'}],'Backup-nenosiri-1');
 assert.ok(!file.includes('Kilosa'));
 assert.deepStrictEqual(await V.openBackup(file,'Backup-nenosiri-1'),[{id:'1',kituo:'Kilosa'}]);
 await assert.rejects(V.openBackup(file,'nyingine-kabisa-1'));
});
