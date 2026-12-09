const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');

let httpServer = null;
let mainWindow = null;

function resolvePackagedPaths() {
  const isPackaged = app.isPackaged;
  const resourcesRoot = isPackaged
    ? process.resourcesPath
    : path.resolve(__dirname, '..');

  const distDir = isPackaged
    ? path.join(resourcesRoot, 'dist')
    : path.resolve(__dirname, '..', 'dist');

  const demoCoverPath = path.join(
    distDir,
    'src',
    'assets',
    'images',
    'demo_audiobook_cover_1796691764326.jpg'
  );

  const binDir = isPackaged
    ? path.join(resourcesRoot, 'bin')
    : path.join(__dirname, 'bin');

  const exeSuffix = process.platform === 'win32' ? '.exe' : '';
  const bundledFfmpeg = path.join(binDir, `ffmpeg${exeSuffix}`);
  const bundledFfprobe = path.join(binDir, `ffprobe${exeSuffix}`);

  const serverEntry = isPackaged
    ? path.join(resourcesRoot, 'app', 'server.cjs')
    : path.join(__dirname, 'app', 'server.cjs');

  return {
    distDir,
    demoCoverPath,
    bundledFfmpeg: fs.existsSync(bundledFfmpeg) ? bundledFfmpeg : null,
    bundledFfprobe: fs.existsSync(bundledFfprobe) ? bundledFfprobe : null,
    serverEntry,
  };
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

async function createMainWindow() {
  const paths = resolvePackagedPaths();

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: true,
    title: 'm4b-tool Studio',
    autoHideMenuBar: true,
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow = win;

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  await win.loadURL(
    'data:text/html;charset=utf-8,' +
      encodeURIComponent(
        '<!doctype html><html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#f8fafc;color:#0f172a;font-family:system-ui,sans-serif;font-size:14px;">Starting m4b-tool Studio...</body></html>'
      )
  );

  if (!fs.existsSync(paths.serverEntry)) {
    throw new Error(`Missing bundled server at ${paths.serverEntry}`);
  }

  process.env.NODE_ENV = 'production';
  process.env.NO_AUTO_START = '1';
  process.env.STATIC_DIST_DIR = paths.distDir;
  if (fs.existsSync(paths.demoCoverPath)) {
    process.env.DEMO_COVER_PATH = paths.demoCoverPath;
  }
  if (paths.bundledFfmpeg) {
    process.env.FFMPEG_PATH = paths.bundledFfmpeg;
  }
  if (paths.bundledFfprobe) {
    process.env.FFPROBE_PATH = paths.bundledFfprobe;
  }

  const serverMod = require(paths.serverEntry);
  const started = await serverMod.startServer({
    port: 0,
    host: '127.0.0.1',
    staticDistDir: paths.distDir,
  });
  httpServer = started.server;

  await win.loadURL(`http://127.0.0.1:${started.port}`);
  win.show();
  win.focus();
}

ipcMain.handle('desktop:pick-directory', async () => {
  const result = await dialog.showOpenDialog(mainWindow || undefined, {
    title: 'Select Master Audiobook Output Folder',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
    return null;
  }
  return result.filePaths[0];
});

ipcMain.handle('desktop:reveal-path', async (_event, targetPath) => {
  if (!targetPath || typeof targetPath !== 'string') return false;
  const resolved = path.resolve(targetPath);
  if (!fs.existsSync(resolved)) return false;
  shell.showItemInFolder(resolved);
  return true;
});

app.whenReady().then(() => {
  if (!gotLock) return;
  createMainWindow().catch((err) => {
    const message = err && (err.stack || err.message) ? String(err.stack || err.message) : String(err);
    dialog.showErrorBox('m4b-tool Studio Failed to Start', message);
    app.exit(1);
  });
});

app.on('window-all-closed', () => {
  if (httpServer) {
    try {
      httpServer.close();
    } catch {
      // ignore close errors
    }
    httpServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
    setTimeout(() => app.exit(0), 400).unref();
  }
});
