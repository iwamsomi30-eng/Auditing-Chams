// Android updater. Windows is handled by main.js.
(()=>{const c=window.Capacitor,{version,repo}=window.CFG;if(!c||!c.isNativePlatform()||!repo)return;
const newer=(a,b)=>a.localeCompare(b,undefined,{numeric:true})>0,box=document.getElementById('upd');
async function check(){try{const r=await(await fetch(`https://api.github.com/repos/${repo}/releases/latest`)).json();
const v=(r.tag_name||'').slice(1),apk=(r.assets||[]).find(a=>a.name.endsWith('.apk'));if(!apk||!newer(v,version))return;
box.hidden=false;box.firstChild.textContent=`Update ${v} is available. Save your work first.`;const b=box.querySelector('button');
b.onclick=async()=>{b.disabled=true;b.textContent='Downloading…';try{const{Filesystem,FileOpener}=c.Plugins;
const f=await Filesystem.downloadFile({url:apk.browser_download_url,path:'update.apk',directory:'CACHE'});
await FileOpener.open({filePath:f.path,contentType:'application/vnd.android.package-archive'});b.textContent='Update now'}
catch(e){b.textContent='Failed. Try again'}b.disabled=false}}catch(e){/* offline: try later */}}
check();setInterval(check,36e5)})();
