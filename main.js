const {app,BrowserWindow,dialog,ipcMain,net}=require('electron');
const path=require('path'),gimis=require('./www/gimis-rules.js');
// Only the fixed read-only queries can be sent; the page chooses a name, never the query text.
ipcMain.handle('gimis',async(e,name,variables,token)=>{
  if(!e.senderFrame.url.startsWith('file:')||!Object.hasOwn(gimis.QUERIES,name))throw new Error('Not allowed.');
  const r=await net.fetch(gimis.ENDPOINT,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({query:gimis.QUERIES[name],variables}),signal:AbortSignal.timeout(60000)});
  return{status:r.status,body:await r.json().catch(()=>null)};
});
const {autoUpdater}=require('electron-updater');
// Keep using the data folder of earlier versions, so no audit is left behind after the rename.
const fs=require('fs'),appData=app.getPath('appData');
const home=['auditing-champs','Auditing Champs'].map(n=>path.join(appData,n)).find(d=>fs.existsSync(path.join(d,'IndexedDB')));
app.setPath('userData',home||path.join(appData,'auditing-champs'));
let win;
if(!app.requestSingleInstanceLock())app.quit();
else app.whenReady().then(()=>{
  win=new BrowserWindow({width:1366,height:800,minWidth:360,autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,devTools:!app.isPackaged}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(e,url)=>{if(url.split('?')[0]!==win.webContents.getURL().split('?')[0])e.preventDefault()});
  win.loadFile('www/index.html');
  if(!app.isPackaged)return;
  const check=()=>autoUpdater.checkForUpdates().catch(()=>{});
  autoUpdater.on('error',()=>{});
  autoUpdater.once('update-downloaded',async i=>{
    const r=await dialog.showMessageBox(win,{type:'info',title:'Update ready',message:`Auditing Chams ${i.version} is ready.`,detail:'Save your work, then restart. Otherwise it installs when you close the app.',buttons:['Restart now','Later'],defaultId:1,cancelId:1});
    if(r.response===0)autoUpdater.quitAndInstall(true,true);
  });
  check();setInterval(check,3600000);
});
app.on('second-instance',()=>{if(win){win.restore();win.focus()}});
app.on('window-all-closed',()=>app.quit());
