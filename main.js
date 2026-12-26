const {app,BrowserWindow,dialog}=require('electron');
const {autoUpdater}=require('electron-updater');
let win;
if(!app.requestSingleInstanceLock())app.quit();
else app.whenReady().then(()=>{
  win=new BrowserWindow({width:1366,height:800,minWidth:360,autoHideMenuBar:true,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,devTools:!app.isPackaged}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(e,url)=>{if(url.split('?')[0]!==win.webContents.getURL().split('?')[0])e.preventDefault()});
  win.loadFile('www/index.html');
  if(!app.isPackaged)return;
  const check=()=>autoUpdater.checkForUpdates().catch(()=>{});
  autoUpdater.on('error',()=>{});
  autoUpdater.once('update-downloaded',async i=>{
    const r=await dialog.showMessageBox(win,{type:'info',title:'Update ready',message:`Auditing Champs ${i.version} is ready.`,detail:'Save your work, then restart. Otherwise it installs when you close the app.',buttons:['Restart now','Later'],defaultId:1,cancelId:1});
    if(r.response===0)autoUpdater.quitAndInstall(true,true);
  });
  check();setInterval(check,3600000);
});
app.on('second-instance',()=>{if(win){win.restore();win.focus()}});
app.on('window-all-closed',()=>app.quit());
