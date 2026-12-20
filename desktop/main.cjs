const { app, BrowserWindow, Menu, dialog, session, shell } = require("electron");
const { HOME, trusted, permitted } = require("./policy.cjs");
const mac = process.platform === "darwin";

if (mac) {
  const profile = app.getPath("userData");
  app.setName("한다련 캠프");
  app.setPath("userData", profile);
}

function createWindow(url = HOME) {
  const win = new BrowserWindow({
    width: 1360, height: 900, minWidth: 760, minHeight: 540,
    title: "한다련 캠프", backgroundColor: "#faf7ff", autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false, contextIsolation: true, sandbox: true,
      webSecurity: true, webviewTag: false, allowRunningInsecureContent: false,
    },
  });
  const page = win.webContents;
  function guard(event, target) {
    if (!trusted(target)) event.preventDefault();
  }
  page.on("will-navigate", guard);
  page.on("will-redirect", guard);
  page.setWindowOpenHandler(({url: target}) => {
    if (trusted(target)) setImmediate(() => createWindow(target));
    else if (/^https:\/\//i.test(target)) {
      dialog.showMessageBox(win, { type: "question", message: "외부 브라우저에서 열까요?",
        detail: target, buttons: ["취소", "열기"], cancelId: 0, defaultId: 0,
      }).then(({response}) => { if (response === 1) void shell.openExternal(target); });
    }
    return { action: "deny" };
  });
  const smoke = mac && app.commandLine.hasSwitch("camp-smoke-test");
  if (smoke) {
    setTimeout(() => app.exit(2), 30000);
    page.once("did-finish-load", async () => {
      if (!trusted(page.getURL())) return app.exit(3);
      // Check only the presence of the initial sign-in form in a fresh profile.
      for (let i = 0; i < 40; i++) {
        const ready = await page.executeJavaScript(`Boolean(document.querySelector("input[type=password]"))`);
        if (ready) {
          console.log("Camp login screen ready");
          return app.exit(0);
        }
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      app.exit(4);
    });
  }
  let prompting = false;
  async function retry(target) {
    if (smoke) return app.exit(5);
    if (prompting || win.isDestroyed()) return;
    prompting = true;
    const {response} = await dialog.showMessageBox(win, {
      type: "warning", message: "한다련 캠프를 열지 못했습니다.",
      detail: "인터넷 연결을 확인하고 다시 시도해 주세요.",
      buttons: ["다시 시도", "닫기"], cancelId: 1,
    });
    prompting = false;
    if (win.isDestroyed()) return;
    if (response === 0) void page.loadURL(trusted(target) ? target : HOME).catch(() => {});
    else win.close();
  }
  page.on("did-fail-load", (_, code, reason, target, main) => {
    if (main && code !== -3) void retry(target);
  });
  page.on("render-process-gone", () => void retry(HOME));
  void page.loadURL(url).catch(() => {});
}
app.whenReady().then(() => {
  const site = session.defaultSession;
  site.setPermissionCheckHandler((page, permission, origin, details) =>
    trusted(page?.getURL()) && permitted(permission, origin, [details.mediaType]));
  site.setPermissionRequestHandler((page, permission, done, details) => {
    if (!trusted(page?.getURL()) || !permitted(permission, details.requestingUrl, details.mediaTypes)) return done(false);
    if (permission !== "media") return done(true);
    dialog.showMessageBox({message: "QR 체크인을 위해 카메라 사용을 허용할까요?",
      buttons: ["취소","허용"], defaultId: 0, cancelId: 0}).then(({response}) => done(response === 1), () => done(false));
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{role:"appMenu",label:"한다련 캠프"}] : []),
    {label:"파일", submenu:[
      ...(mac ? [
        {label:"새 창", accelerator:"Cmd+N", click:()=>createWindow()},
        {label:"인쇄…", accelerator:"Cmd+P", click:(_,w)=>w?.webContents.print({silent:false})},
        {type:"separator"},
      ] : []),
      {role:"close", label:"창 닫기"}, ...(!mac ? [{role:"quit",label:"종료"}] : [])]},
    {role:"editMenu", label:"편집"},
    {label:"보기", submenu:[
      {label:"뒤로",accelerator:mac?"Cmd+[":"Alt+Left",click:(_,w)=>w?.webContents.navigationHistory.goBack()},
      {label:"앞으로",accelerator:mac?"Cmd+]":"Alt+Right",click:(_,w)=>w?.webContents.navigationHistory.goForward()},
      {role:"reload",label:"새로고침"}, {role:"resetZoom",label:"실제 크기"},
      {role:"zoomIn",label:"확대"}, {role:"zoomOut",label:"축소"}, {role:"togglefullscreen",label:"전체 화면"},
    ]},
  ]));
  createWindow();
  app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on("window-all-closed", () => { if (!mac) app.quit(); });
