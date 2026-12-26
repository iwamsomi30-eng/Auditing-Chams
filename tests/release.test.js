// Hatua ya 12: jina la mchapishaji, nembo na faili za setup.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs');
const p=require('../package.json');
test('author na publisher ni John Chambala James',()=>{
 assert.strictEqual(p.author.name,'John Chambala James');
 assert.match(p.build.copyright,/John Chambala James/);assert.match(fs.readFileSync('build/license.txt','utf8'),/John Chambala James/);
});
test('kila faili la setup na nembo lipo',()=>{
 for(const f of[p.build.win.icon,p.build.nsis.license,p.build.nsis.installerSidebar,'build/icon.png','www/img/logo.png','build/android/drawable/splash.png'])assert.ok(fs.existsSync(f),f);
});
test('kila script ya index.html ipo',()=>{
 for(const[,s]of fs.readFileSync('www/index.html','utf8').matchAll(/<script src="([^"]+)"/g))assert.ok(fs.existsSync('www/'+s),s);
});
