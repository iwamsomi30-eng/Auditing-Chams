const {app,BrowserWindow,dialog,ipcMain,net,session}=require('electron');
const path=require('path'),fs=require('fs'),gimis=require('./www/gimis-rules.js');
const {autoUpdater}=require('electron-updater');
const LOGIN='https://gimis.gpsa.go.tz/login';
const appData=app.getPath('appData');
const home=['auditing-champs','Auditing Champs'].map(n=>path.join(appData,n)).find(d=>fs.existsSync(path.join(d,'IndexedDB')));
app.setPath('userData',home||path.join(appData,'auditing-champs'));
let win,gimisSession,token=null,checking=false;

// The token stays in this process. It is never written to disk or given to the page.
async function query(name,variables,t){
  const r=await net.fetch(gimis.ENDPOINT,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+t},body:JSON.stringify({query:gimis.QUERIES[name],variables}),signal:AbortSignal.timeout(60000)});
  return{status:r.status,body:await r.json().catch(()=>null)};
}
// GIMIS's own login page: we only wait until GIMIS has signed the person in.
async function captured(t){
  if(token||checking||!win.webContents.getURL().startsWith('https://gimis.gpsa.go.tz/'))return;
  checking=true;
  try{const r=await query('myDetails',{},t);
    if(r.body?.data?.myDetails?.data){token=t;await win.loadFile('www/index.html')}
  }catch{}finally{checking=false}
}
async function showLogin(){
  token=null;
  await gimisSession.clearStorageData({origin:'https://gimis.gpsa.go.tz'});
  await win.loadURL(LOGIN).catch(()=>dialog.showErrorBox('GIMIS','GIMIS haipatikani. Angalia internet kisha fungua mfumo tena.'));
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
    if(token)return;
    const h=Object.entries(d.requestHeaders).find(([k])=>k.toLowerCase()==='authorization');
    const t=/^Bearer\s+(\S+)/i.exec(h?.[1]||'')?.[1]||new URL(d.url).searchParams.get('access_token');
    if(t)captured(t);
  });
  win=new BrowserWindow({width:1366,height:800,minWidth:360,autoHideMenuBar:true,title:'Auditing Chams',webPreferences:{session:gimisSession,preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,devTools:!app.isPackaged}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith('https://gimis.gpsa.go.tz/'))e.preventDefault()});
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
