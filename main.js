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
  waiting=true;view.setVisible(false);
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
async function showLogin(){
  token=null;waiting=false;clearTimeout(timer);
  view.setVisible(false);
  await win.loadFile('www/wait.html');
  await gimisSession.clearStorageData({origin:'https://gimis.gpsa.go.tz'});
  view.setVisible(true);view.webContents.focus();
  await view.webContents.loadURL(LOGIN).catch(()=>{if(!token)dialog.showErrorBox('GIMIS','GIMIS cannot be reached. Check the internet and reopen the app.')});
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
  win=new BrowserWindow({width:1366,height:800,minWidth:360,autoHideMenuBar:true,title:'Auditing Chams',webPreferences:{...safe,preload:path.join(__dirname,'preload.js')}});
  view=new WebContentsView({webPreferences:{...safe,backgroundThrottling:false}});
  win.contentView.addChildView(view);fit();win.on('resize',fit);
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
