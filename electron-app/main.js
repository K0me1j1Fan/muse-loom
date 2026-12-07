const { app, BrowserWindow, shell, Menu, ipcMain } = require('electron');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { rename } = require('node:fs/promises');
const { downloadAndVerify, validateUpdateRequest } = require('./update');

let updateInstalling = false;

function updateContext() {
  const appImagePath = process.platform === 'linux' ? process.env.APPIMAGE || '' : '';
  return {
    platform: process.platform,
    appImagePath,
    installKind: process.platform === 'win32' ? 'exe' : appImagePath ? 'appimage' : 'deb',
  };
}

async function installDownloadedUpdate(request) {
  if (updateInstalling) throw new Error('更新正在安装');
  updateInstalling = true;
  try {
    const checked = validateUpdateRequest(request, process.platform);
    const destination = checked.kind === 'appimage' && process.env.APPIMAGE
      ? path.dirname(process.env.APPIMAGE)
      : undefined;
    const downloaded = await downloadAndVerify(checked, process.platform, fetch, destination);
    if (checked.kind === 'appimage') {
      const current = process.env.APPIMAGE;
      if (!current) throw new Error('当前不是 AppImage 运行，无法自动替换');
      await rename(downloaded.file, current);
      const child = spawn(current, process.argv.slice(1), { detached: true, stdio: 'ignore' });
      child.unref();
      app.quit();
      return { ok: true };
    }
    if (checked.kind === 'deb') {
      const child = spawn('/usr/bin/pkexec', ['/usr/bin/apt-get', 'install', '-y', downloaded.file], {
        stdio: 'ignore',
      });
      const code = await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('exit', resolve);
      });
      if (code !== 0) throw new Error('管理员授权已取消或安装失败');
      app.relaunch();
      app.quit();
      return { ok: true };
    }
    if (checked.kind === 'exe') {
      const child = spawn(downloaded.file, ['/S'], { detached: true, stdio: 'ignore' });
      child.unref();
      setTimeout(() => app.quit(), 500);
      return { ok: true };
    }
    throw new Error('未知更新包类型');
  } finally {
    updateInstalling = false;
  }
}

ipcMain.handle('muse-loom:update-context', () => updateContext());
ipcMain.handle('muse-loom:install-update', (_event, request) => installDownloadedUpdate(request));

function createWindow() {
  const window = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 720,
    minHeight: 520,
    backgroundColor: '#14161a',
    autoHideMenuBar: true,
    title: '织灵 MuseLoom',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });
  window.loadFile(path.join(__dirname, 'app.html'));
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });
  return window;
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
