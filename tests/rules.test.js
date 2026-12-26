// Kanuni za hesabu, mipango na sahihi (hatua 4 hadi 10).
const test=require('node:test'),assert=require('node:assert');
const recon=require('../www/recon-rules.js'),signoff=require('../www/signoff-rules.js'),plans=require('../www/plan-rules.js'),stations=require('../www/station-rules.js'),gimis=require('../www/gimis-rules.js'),report=require('../www/report-rules.js');
const audit={kituo:'Mikumi',kuanzia:'2026-01-01',hadi:'2026-01-31',kij:'0',nye:'100',pumps:[{m1:'1000',m2:'2000',test:'20'}],issued:'900',kabla:'0',pending:'80',salio:'5000',pokea:'0',hamisha:'0',dip:'4000',dnote:'10',grn:'10'};

test('ulinganisho: mauzo na matanki',()=>{
 const[sales,tank,receipts]=recon.statement(audit);
 assert.deepStrictEqual([sales.diff,sales.colour],[0,'G']);
 assert.deepStrictEqual([tank.diff,tank.colour],[-20,'Y']);
 assert.strictEqual(receipts.colour,'G');
});
test('token iliyoshatolewa GIMIS haihesabiwi mara mbili',()=>{
 const reg=recon.register({...audit,gimisData:{rows:[{kind:'out',ref:'TK-1'}]},tokens:[{ref:'tk1',litres:'50',date:'2026-01-05'},{ref:'TK-2',litres:'30',date:'2026-01-06'}]});
 assert.strictEqual(reg.total,30);
});
test('sahihi inaacha kuwa halali data ikibadilishwa',()=>{
 const a={...audit};a.signs={auditor:{fp:signoff.fingerprint(a)}};
 assert.strictEqual(signoff.signed(a,'auditor'),'valid');a.dip='4020';assert.strictEqual(signoff.signed(a,'auditor'),'changed');
});
test('mpango wa siri hauonekani kabla ya tarehe',()=>{
 const p={team:['juma'],revealFrom:'2999-01-01'},u={u:'juma',role:'inspector'};
 assert.ok(!plans.isMember(p,u));assert.ok(plans.isMember({...p,revealFrom:'2000-01-01'},u));assert.ok(!plans.isMember({...p,revealFrom:'2000-01-01'},{u:'juma',role:'admin'}));
});
test('kituo nje ya Tanzania kinakataliwa',()=>{
 assert.match(stations.validate(stations.clean({id:'abcdefgh',name:'A',region:'B',lat:'51',lng:'0'})),/outside Tanzania/);
});
test('tarehe na lita za GIMIS',()=>{
 assert.strictEqual(gimis.date('31/01/2026'),'2026-01-31');assert.strictEqual(gimis.date('31/02/2026'),'');assert.strictEqual(gimis.litres('1,200 L'),1200);
});
test('PDF inaanza na kuishia ipasavyo',()=>{
 const s=Buffer.from(report.pdf([{jpeg:new Uint8Array([1,2]),width:1,height:1}])).toString('latin1');
 assert.ok(s.startsWith('%PDF-1.4')&&s.endsWith('%%EOF'));
});
