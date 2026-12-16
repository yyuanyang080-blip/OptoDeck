const { app, BrowserWindow, ipcMain, protocol, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT_DIR = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.xy': 'text/plain; charset=utf-8',
  '.dat': 'text/plain; charset=utf-8',
  '.asc': 'text/plain; charset=utf-8',
  '.xrdml': 'application/xml; charset=utf-8',
};

function mediaDir() {
  const dir = path.join(app.getPath('userData'), 'media');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function safeMediaName(name) {
  const s = String(name || '');
  if (!/^[a-zA-Z0-9._-]+$/.test(s) || s.includes('..') || s === '.') {
    throw new Error('Invalid media file name');
  }
  return s;
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

const gotLock = app.requestSingleInstanceLock();
let mainWin = null;

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWin) {
      if (mainWin.isMinimized()) mainWin.restore();
      mainWin.focus();
    }
  });
}

function stateFile() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(stateFile(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      width: Number(parsed.width) || 1380,
      height: Number(parsed.height) || 880,
      x: typeof parsed.x === 'number' ? parsed.x : undefined,
      y: typeof parsed.y === 'number' ? parsed.y : undefined,
      maximized: Boolean(parsed.maximized),
    };
  } catch (_err) {
    return { width: 1380, height: 880, maximized: false };
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const maximized = win.isMaximized();
    const bounds = maximized ? win.getNormalBounds() : win.getBounds();
    fs.writeFileSync(
      stateFile(),
      JSON.stringify({ ...bounds, maximized }, null, 2),
      'utf8'
    );
  } catch (_err) {
    // ignore persistence errors
  }
}

function createWindow() {
  const ws = loadWindowState();
  mainWin = new BrowserWindow({
    title: 'OptoDeck · 光电表征工作台',
    icon: path.join(ROOT_DIR, 'assets', 'icon.ico'),
    width: ws.width,
    height: ws.height,
    x: ws.x,
    y: ws.y,
    minWidth: 420,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#00000000',
      symbolColor: '#1C1C1E',
      height: 48,
    },
    backgroundColor: '#F2F2F7',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWin.once('ready-to-show', () => {
    if (ws.maximized) mainWin.maximize();
    mainWin.show();
  });

  mainWin.on('close', () => saveWindowState(mainWin));
  mainWin.on('closed', () => {
    mainWin = null;
  });

  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWin.webContents.on('will-navigate', (event, url) => {
    if (/^https?:\/\//i.test(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  mainWin.webContents.session.on('will-download', (_event, item) => {
    const filename = item.getFilename() || 'export.dat';
    item.setSaveDialogOptions({
      title: '保存导出文件',
      defaultPath: path.join(app.getPath('downloads'), filename),
    });
  });

  mainWin.loadURL('app://optodeck/index.html');
}

app.whenReady().then(() => {
  protocol.handle('app', async (req) => {
    try {
      const u = new URL(req.url);
      let rel = decodeURIComponent(u.pathname || '/').replace(/^\/+/, '');
      if (!rel) rel = 'index.html';
      if (rel.startsWith('__media__/')) {
        const fileName = safeMediaName(rel.slice('__media__/'.length));
        const mediaTarget = path.join(mediaDir(), fileName);
        const data = await fs.promises.readFile(mediaTarget);
        const ext = path.extname(mediaTarget).toLowerCase();
        return new Response(data, {
          status: 200,
          headers: {
            'content-type': MIME[ext] || 'application/octet-stream',
            'cache-control': 'no-cache',
          },
        });
      }
      const target = path.resolve(ROOT_DIR, rel);
      const relCheck = path.relative(ROOT_DIR, target);
      if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
        return new Response('Forbidden', { status: 403 });
      }
      const data = await fs.promises.readFile(target);
      const ext = path.extname(target).toLowerCase();
      return new Response(data, {
        status: 200,
        headers: {
          'content-type': MIME[ext] || 'application/octet-stream',
          'cache-control': 'no-cache',
        },
      });
    } catch (_err) {
      return new Response('Not Found', { status: 404 });
    }
  });

  ipcMain.on('desktop:set-theme', (_event, theme) => {
    if (!mainWin || mainWin.isDestroyed()) return;
    const isDark = theme === 'dark';
    mainWin.setBackgroundColor(isDark ? '#000000' : '#F2F2F7');
    try {
      mainWin.setTitleBarOverlay({
        color: '#00000000',
        symbolColor: isDark ? '#FFFFFF' : '#1C1C1E',
        height: 48,
      });
    } catch (_err) {
      // ignore if unsupported
    }
  });

  ipcMain.handle('media:save', async (_event, payload) => {
    const fileName = safeMediaName(payload && payload.fileName);
    const target = path.join(mediaDir(), fileName);
    const content = payload.isText ? String(payload.data || '') : Buffer.from(payload.data);
    await fs.promises.writeFile(target, content, payload.isText ? 'utf8' : undefined);
    return { ok: true, fileName, url: `app://optodeck/__media__/${fileName}` };
  });

  ipcMain.handle('media:readText', async (_event, fileName) => {
    try {
      const safe = safeMediaName(fileName);
      return await fs.promises.readFile(path.join(mediaDir(), safe), 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT') return null;
      throw err;
    }
  });

  ipcMain.handle('media:readBinary', async (_event, fileName) => {
    try {
      const safe = safeMediaName(fileName);
      const buf = await fs.promises.readFile(path.join(mediaDir(), safe));
      return new Uint8Array(buf);
    } catch (err) {
      if (err && err.code === 'ENOENT') return null;
      throw err;
    }
  });

  ipcMain.handle('media:delete', async (_event, fileName) => {
    try {
      const safe = safeMediaName(fileName);
      await fs.promises.unlink(path.join(mediaDir(), safe));
    } catch (err) {
      if (!err || err.code !== 'ENOENT') throw err;
    }
    return { ok: true };
  });

  ipcMain.handle('media:open', async (_event, fileName) => {
    const safe = safeMediaName(fileName);
    const target = path.join(mediaDir(), safe);
    const errMsg = await shell.openPath(target);
    if (errMsg) throw new Error(errMsg);
    return { ok: true };
  });

  ipcMain.handle('report:exportPdf', async (_event, payload) => {
    const html = String((payload && payload.html) || '');
    const defaultFileName = String((payload && payload.defaultFileName) || 'OptoDeck-Defect-Report.pdf');
    if (!html) throw new Error('Empty report HTML');

    const res = await dialog.showSaveDialog(mainWin || undefined, {
      title: '导出 PDF 检测报告',
      defaultPath: path.join(app.getPath('downloads'), defaultFileName),
      filters: [{ name: 'PDF 文档', extensions: ['pdf'] }],
    });
    if (res.canceled || !res.filePath) {
      return { ok: false, canceled: true };
    }

    const tmpFile = path.join(os.tmpdir(), `optodeck-report-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.html`);
    let printWin = null;
    try {
      await fs.promises.writeFile(tmpFile, html, 'utf8');
      printWin = new BrowserWindow({
        show: false,
        width: 1024,
        height: 1400,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      await printWin.loadFile(tmpFile);
      const pdfBuf = await printWin.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: { top: 0.35, bottom: 0.35, left: 0.35, right: 0.35 },
      });
      await fs.promises.writeFile(res.filePath, pdfBuf);
      return { ok: true, filePath: res.filePath };
    } finally {
      if (printWin && !printWin.isDestroyed()) printWin.close();
      fs.promises.unlink(tmpFile).catch(() => {});
    }
  });

  if (gotLock) createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && gotLock) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
