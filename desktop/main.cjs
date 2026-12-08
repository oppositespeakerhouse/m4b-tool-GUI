const { app, BrowserWindow, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

let httpServer = null;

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
    ? path.join(resourcesRoot, 'app', 'server.mjs')
    : path.join(__dirname, 'app', 'server.mjs');

  return {
    distDir,
    demoCoverPath,
    bundledFfmpeg: fs.existsSync(bundledFfmpeg) ? bundledFfmpeg : null,
    bundledFfprobe: fs.existsSync(bundledFfprobe) ? bundledFfprobe : null,
    serverEntry,
  };
}

async function createMainWindow() {
  const paths = resolvePackagedPaths();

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

  const serverMod = await import(pathToFileURL(paths.serverEntry).href);
  const started = await serverMod.startServer({
    port: 0,
    host: '127.0.0.1',
    staticDistDir: paths.distDir,
  });
  httpServer = started.server;

  const appUrl = `http://127.0.0.1:${started.port}`;

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'm4b-tool Studio',
    autoHideMenuBar: true,
    backgroundColor: '#f8fafc',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  await win.loadURL(appUrl);
}

app.whenReady().then(() => {
  createMainWindow().catch((err) => {
    console.error('Failed to launch m4b-tool Studio desktop:', err);
    app.quit();
  });
});

app.on('window-all-closed', () => {
  if (httpServer) {
    httpServer.close();
    httpServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
