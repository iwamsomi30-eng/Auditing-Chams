const test=require('node:test'),assert=require('node:assert'),G=require('../www/gimis-rules.js');
test('mita: jumla, na usomaji unaorudi nyuma',()=>{
 assert.strictEqual(G.meterSales([{open:'100',close:'250',test:'5'},{open:'0',close:'10'}]),155);
 assert.strictEqual(G.meterSales([{open:'10',close:'5'}]),null);
 assert.strictEqual(G.meterSales([{open:'10',close:''}]),null);
});
test('mauzo ya GIMIS huhesabu issue note tu',()=>{
 const g=G.groupSales([{transactionStatus:'A',quantity:-20,issueNoteItem:{id:1}},{transactionStatus:'B',quantity:500}]);
 assert.strictEqual(G.counted(g),20);
});
test('ulinganisho',()=>{
 assert.deepStrictEqual(G.compare('90',100),{diff:-10,state:'under'});
 assert.strictEqual(G.compare('',100),null);
});
test('hakuna mutation',()=>{for(const q of Object.values(G.QUERIES))assert.match(q,/^query /)});
