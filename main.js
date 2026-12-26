const {app,BrowserWindow,WebContentsView,dialog,ipcMain,net,session}=require('electron');
const path=require('path'),fs=require('fs'),gimis=require('./www/gimis-rules.js');
const {autoUpdater}=require('electron-updater');
const LOGIN='https://gimis.gpsa.go.tz/login';
const appData=app.getPath('appData');
const home=['auditing-champs','Auditing Champs'].map(n=>path.join(appData,n)).find(d=>fs.existsSync(path.join(d,'IndexedDB')));
app.setPath('userData',home||path.join(appData,'auditing-champs'));
let win,view,gimisSession,token=null,checking=false,waiting=false,timer;
const APP_PAGE=/^\/(home|inventory|store|pe|settings|reports|billing|vehicles|property-mgt|profile)(\/|$)/;

// The token stays in this process. It is never written to disk or given to the page.
async function query(name,variables,t){
  const r=await gimisSession.fetch(gimis.ENDPOINT+'?access_token='+encodeURIComponent(t),{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/plain, */*',authorization:'Bearer '+t},body:JSON.stringify({query:gimis.QUERIES[name],variables}),signal:AbortSignal.timeout(60000)});
  return{status:r.status,body:await r.json().catch(()=>null)};
}
const fit=()=>{const[width,height]=win.getContentSize();view.setBounds({x:0,y:0,width,height})};
// The password was accepted: GIMIS's own dashboard is never shown, ours takes its place.
async function cover(){
  if(token||waiting)return;
  waiting=true;view.setVisible(false);splash('Connecting to GIMIS…');
  timer=setTimeout(()=>win.webContents.executeJavaScript("document.getElementById('slow').hidden=false").catch(()=>{}),25000);
}
const watch=url=>{try{const u=new URL(url);if(u.host==='gimis.gpsa.go.tz'&&APP_PAGE.test(u.pathname))cover()}catch{}};
async function captured(t){
  if(token){token=t;return} // GIMIS renewed it
  if(checking)return;
  checking=true;
  try{const r=await query('check',{},t);
    if(r.status===200&&r.body?.data&&!r.body.errors){
      token=t;clearTimeout(timer);view.setVisible(false);
      await win.loadFile('www/index.html');win.webContents.focus();
    }
  }catch{}finally{checking=false}
}
const SPLASH_MS=3500,LOAD_LIMIT_MS=8000,pause=ms=>new Promise(r=>setTimeout(r,ms));
const splash=(text,retry)=>win.webContents.executeJavaScript(`document.getElementById('note').textContent=${JSON.stringify(text)};document.getElementById('slow').hidden=${!retry}`).catch(()=>{});
let attempt=0;
// The logo stays on screen while GIMIS's sign-in page loads behind it; nothing flashes.
async function showLogin(){
  const mine=++attempt;
  token=null;waiting=false;clearTimeout(timer);
  view.setVisible(false);
  await win.loadFile('www/wait.html');
  await gimisSession.clearStorageData({origin:'https://gimis.gpsa.go.tz'});
  // A redirect on GIMIS's side reports ERR_ABORTED although the page still opens.
  const loaded=view.webContents.loadURL(LOGIN).then(()=>true,e=>e?.code==='ERR_ABORTED');
  // Never hold the sign-in page back for long because one file on it is slow.
  await Promise.all([Promise.race([loaded,pause(LOAD_LIMIT_MS)]),pause(SPLASH_MS)]);
  const stale=()=>win.isDestroyed()||mine!==attempt||token||waiting;
  if(stale())return;
  const failed=()=>{view.setVisible(false);splash('GIMIS cannot be reached. Check the internet connection.',true)};
  view.setVisible(true);view.webContents.focus();
  loaded.then(ok=>{if(!ok&&!stale())failed()});
}
const local=e=>e.senderFrame.url.startsWith('file:');
ipcMain.handle('gimis',(e,name,variables)=>{
  if(!local(e)||!token||!Object.hasOwn(gimis.QUERIES,name))throw new Error('Not allowed.');
  return query(name,variables,token);
});
ipcMain.handle('logout',e=>{if(local(e))return showLogin()});

if(!app.requestSingleInstanceLock())app.quit();
else app.whenReady().then(()=>{
  gimisSession=session.fromPartition('persist:gimis');
  gimisSession.webRequest.onBeforeSendHeaders({urls:['https://gimis.gpsa.go.tz/*']},(d,done)=>{
    done({requestHeaders:d.requestHeaders});
    if(d.webContentsId!==view?.webContents.id)return;
    const h=Object.entries(d.requestHeaders).find(([k])=>k.toLowerCase()==='authorization');
    const t=/^Bearer\s+(\S+)/i.exec(h?.[1]||'')?.[1]||new URL(d.url).searchParams.get('access_token');
    if(t)captured(t);
  });
  const safe={session:gimisSession,contextIsolation:true,nodeIntegration:false,sandbox:true,devTools:!app.isPackaged};
  win=new BrowserWindow({width:1366,height:800,minWidth:360,autoHideMenuBar:true,title:'Auditing Chams',show:false,backgroundColor:'#06235c',webPreferences:{...safe,preload:path.join(__dirname,'preload.js')}});
  view=new WebContentsView({webPreferences:{...safe,backgroundThrottling:false}});
  win.once('ready-to-show',()=>win.show());
  win.contentView.addChildView(view);view.setVisible(false);fit();win.on('resize',fit);
  for(const w of[win.webContents,view.webContents]){
    w.setWindowOpenHandler(()=>({action:'deny'}));
    w.on('will-navigate',(e,url)=>{if(!url.startsWith('https://gimis.gpsa.go.tz/'))e.preventDefault()});
  }
  view.webContents.on('did-navigate',(e,url)=>watch(url));
  view.webContents.on('did-navigate-in-page',(e,url)=>watch(url));
  showLogin();
  if(!app.isPackaged)return;
  const check=()=>autoUpdater.checkForUpdates().catch(()=>{});
  autoUpdater.on('error',()=>{});
  autoUpdater.once('update-downloaded',async i=>{
    const r=await dialog.showMessageBox(win,{type:'info',title:'Update ready',message:`Auditing Chams ${i.version} is ready.`,buttons:['Restart now','Later'],defaultId:1,cancelId:1});
    if(r.response===0)autoUpdater.quitAndInstall(true,true);
  });
  check();setInterval(check,3600000);
});
app.on('second-instance',()=>{if(win){win.restore();win.focus()}});
app.on('window-all-closed',()=>app.quit());
