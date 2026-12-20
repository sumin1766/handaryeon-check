// No credentials, mutations or persistent browser profile. Check the staff app's login gate.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {HOME} = require('./policy.cjs');
const shell = fs.readFileSync(path.join(__dirname,'../src/components/app-shell.tsx'),'utf8');
const routes = [...shell.matchAll(/\{ to: "(\/[^"]*)", label: "/g)].map(m=>m[1]);
assert.ok(routes.length >= 16);
app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'),'camp-gate-')));
setTimeout(()=>app.exit(2),120000);
app.whenReady().then(async()=>{
  const win = new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
  const page = win.webContents;
  for (const route of new Set(routes)) {
    await page.loadURL(new URL(route, HOME).href);
    const ok = await page.executeJavaScript(`new Promise(resolve=>{
      let tries=0;
      const timer=setInterval(()=>{
        const input=document.querySelector('input[type=password]');
        if(input || ++tries>60) {
          clearInterval(timer);
          resolve(Boolean(input && input.closest('form')?.querySelector('button:disabled')));
        }
      },100)
    })`);
    console.log(ok?'PASS':'FAIL',route);
    if(!ok) process.exitCode=1;
  }
  app.exit(process.exitCode||0);
}).catch(err=>{console.error(err.message);app.exit(1)});
