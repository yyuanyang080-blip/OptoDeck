const { app, BrowserWindow, ipcMain, protocol, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT_DIR = path.resolve(__dirname, '..');

const { selectDirectory, selectOrigin, localOptions } = require('./profile');
const { Updates, portable, trialLaunch, confirmStartup, helperName, version } = require('./updates');
let profile;
let appUrl;
let trial, trialAccepted = false;
const staticFiles = new Set(['index.html','css/styles.css','assets/hero.jpg','assets/icon.png','assets/icon.ico',
  'js/media.js','js/parsers.js','js/data.js','js/charts.js','js/ui.js','js/results.js','js/mapping.js','js/maintenance.js','js/app.js']);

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
  const dir = path.join(profile.dir, 'media');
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
let backupBusy = false;

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWin && (!trial || trialAccepted)) {
      if (mainWin.isMinimized()) mainWin.restore();
      mainWin.focus();
    }
  });
}

function stateFile() {
  return path.join(profile.dir, 'window-state.json');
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
      sandbox: true,
      session: profile.session,
    },
  });

  mainWin.once('ready-to-show', () => {
    if (trial && !trialAccepted) return;
    if (ws.maximized) mainWin.maximize();
    mainWin.show();
  });
  mainWin.webContents.on('before-input-event', (event, input) => {
    if (backupBusy && (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r'))) event.preventDefault();
  });
  if (trial) {
    const failed = () => { if (!trialAccepted) app.exit(1); };
    mainWin.webContents.once('render-process-gone', failed);
    mainWin.webContents.once('did-fail-load', failed);
  }

  mainWin.on('close', event => {
    if (backupBusy) return event.preventDefault();
    saveWindowState(mainWin);
  });
  mainWin.on('closed', () => {
    mainWin = null;
  });

  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const target = new URL(url);
      if (target.origin === 'https://doi.org' && !target.username && !target.password) {
        shell.openExternal(target.href).catch(() => {});
      }
    } catch { /* Ignore malformed links. */ }
    return { action: 'deny' };
  });
  mainWin.webContents.on('will-navigate', event => event.preventDefault());
  mainWin.webContents.on('will-attach-webview', event => event.preventDefault());

  mainWin.webContents.session.on('will-download', (_event, item) => {
    const filename = item.getFilename() || 'export.dat';
    item.setSaveDialogOptions({
      title: '保存导出文件',
      defaultPath: path.join(app.getPath('downloads'), filename),
    });
  });

  mainWin.loadURL(appUrl);
}

function trusted(event) {
  const frame = event.senderFrame;
  return !!frame && event.sender === mainWin?.webContents && frame === event.sender.mainFrame &&
    frame.url.split('#')[0] === appUrl;
}

function handle(channel, action) {
  ipcMain.handle(channel, (event, payload) => {
    if (!trusted(event)) throw new Error('请求来源无效');
    return action(event, payload);
  });
}

function bindBackups({ backups, host, session }, updates) {
  handle('backup:list', () => backups.list(host));
  handle('backup:open', async () => {
    await backups.init();
    if (await shell.openPath(backups.root)) throw new Error('无法打开备份目录');
  });

  function exclusive(channel, action) {
    handle(channel, async (event, id) => {
      if (backupBusy) return { ok: false, reason: '已有备份操作正在执行' };
      backupBusy = true;
      const wc = event.sender;
      let locked = false, restored = false, installing = false;
      try {
        locked = await wc.executeJavaScript('OptoDeck.store.lockForBackup()');
        if (!locked) throw new Error('请等待当前记录保存完成');
        const current = () => wc.executeJavaScript('localStorage.getItem(location.hostname + ".user.v1")');
        const result = await action(id, current, wc);
        restored = channel === 'backup:restore' && result;
        installing = channel === 'update:install' && result;
        return { ok: true, value: result };
      } catch (error) {
        const errors = {
          ENOSPC: '磁盘空间不足，请清理空间后重试', EACCES: '无法访问备份，请检查目录权限',
          EBUSY: '文件正在使用，请稍后重试', EPERM: '文件被占用或目录不可写',
        };
        const reason = errors[error.code] || (error.code ? '备份读写失败，请检查文件和目录' : error.message);
        return { ok: false, reason };
      } finally {
        try {
          if (installing) {
            setImmediate(() => app.quit());
          } else if (locked && !wc.isDestroyed()) {
            if (restored) {
              backups.notice = '已恢复所选备份。恢复前的记录已单独保留。';
              try { session.flushStorageData(); } finally { wc.reload(); }
            } else {
              await wc.executeJavaScript('OptoDeck.store.unlockBackup()').catch(() => {});
            }
          }
        } finally {
          backupBusy = false;
        }
      }
    });
  }

  handle('update:check', () => updates.check());
  handle('update:cancel', () => updates.cancel());
  let readyReported = false;
  handle('update:ready', async event => {
    if (readyReported) return 'idle';
    readyReported = true;
    if (trial && !trialAccepted) {
      try {
        const state = await event.sender.executeJavaScript(
          '(!OptoDeck.store.readOnly && document.querySelector("#view .kpi")) ? ' +
          '[localStorage.getItem(location.hostname + ".user.v1")] : null');
        if (!state) throw new Error('新版本未能载入记录');
        await confirmStartup(trial, profile, state[0]);
        trialAccepted = true;
        // A failed marker write only causes another backup at the next launch.
        await backups.markVersion().catch(() => {});
        if (loadWindowState().maximized) mainWin.maximize();
        mainWin.show();
        return 'updated';
      } catch { app.exit(1); return 'failed'; }
    }
    if (process.env.OPTODECK_ROLLBACK === '1') {
      delete process.env.OPTODECK_ROLLBACK;
      return 'rollback';
    }
    return app.isPackaged && !trial ? 'check' : 'idle';
  });
  exclusive('update:install', (version, current, wc) =>
    updates.install(version, profile, current, (phase, percent) => {
      if (wc.isDestroyed()) throw new Error('工作台已关闭');
      wc.send('update:progress', { phase, percent });
    }));

  exclusive('backup:create', async (_, current) => {
    const raw = await current();
    if (raw === null) throw new Error('暂无已保存的实验记录');
    await backups.save(host, raw);
    return true;
  });
  exclusive('backup:verify', async id => {
    await backups.verify(id, host);
    return true;
  });
  exclusive('backup:restore', (id, current, wc) => backups.restore(id, host, {
    current,
    async confirm(info) {
      const { response } = await dialog.showMessageBox(mainWin, {
        type: 'warning', title: 'OptoDeck · 恢复资料库',
        message: '恢复到 ' + new Date(info.time).toLocaleString('zh-CN') + ' 的记录？',
        detail: '将从备份恢复 ' + info.batches + ' 个批次、' + info.samples + ' 个样品和 ' +
          info.attachments + ' 个附件。当前记录会先单独备份。确认后工作台将重新加载，未保存的编辑会丢失。' +
          (info.differentMapping ? '\n本机字段配置已变化。保留现有配置，原配置可在备份目录中找到。' : ''),
        buttons: ['取消', '备份当前记录并恢复'], cancelId: 0, defaultId: 0, noLink: true,
      });
      return response === 1;
    },
    async commit(before, next) {
      const swap = (oldValue, newValue) => {
        const key = location.hostname + '.user.v1';
        if (localStorage.getItem(key) !== oldValue) return false;
        localStorage.setItem(key, newValue);
        if (localStorage.getItem(key) !== newValue) {
          if (oldValue === null) localStorage.removeItem(key);
          else localStorage.setItem(key, oldValue);
          return false;
        }
        try { localStorage.setItem(location.hostname + '.demo', '0'); } catch {}
        return true;
      };
      if (wc.isDestroyed() || wc.getURL().split('#')[0] !== appUrl ||
          !await wc.executeJavaScript('(' + swap.toString() + ')(' + JSON.stringify(before) + ',' + JSON.stringify(next) + ')')) {
        throw new Error('当前记录已变化或写入校验失败，恢复已停止');
      }
    },
  }));
}

app.whenReady().then(async () => {
  if (!gotLock) return;
  const target = app.isPackaged ? portable() : null;
  trial = app.isPackaged ? trialLaunch(target) : null;
  profile = await selectDirectory(trial);
  if (!profile) return app.quit();
  const options = localOptions();
  profile.session.setPermissionRequestHandler((_wc, _permission, reply) => reply(false));
  profile.session.protocol.handle('app', async (req) => {
    try {
      const u = new URL(req.url);
      if (!profile.host && ['optodeck', 'pvsk-lab'].includes(u.host) && u.pathname === '/__storage-check__') {
        return new Response('<!doctype html><title>OptoDeck</title>', { headers: {
          'content-type': 'text/html', 'content-security-policy': "default-src 'none'",
        } });
      }
      if (u.host !== profile.host || u.username || u.password || req.method !== 'GET') {
        return new Response('Forbidden', { status: 403 });
      }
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
            'cache-control': 'no-store',
            'content-security-policy': "default-src 'none'; sandbox",
            'x-content-type-options': 'nosniff',
          },
        });
      }
      if (!staticFiles.has(rel)) return new Response('Not Found', { status: 404 });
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

  profile.host = await selectOrigin(profile);
  if (!profile.host) return app.quit();
  appUrl = 'app://' + profile.host + '/index.html';
  bindBackups(profile, new Updates({ target, helper:path.join(process.resourcesPath, helperName) }));
  ipcMain.on('desktop:options', event => {
    if (!trusted(event)) { event.returnValue = null; return; }
    event.returnValue = { ...options, version, backupNotice: profile.backups.notice };
    profile.backups.notice = '';
  });
  ipcMain.on('desktop:set-theme', (event, theme) => {
    if (!trusted(event)) return;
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

  handle('media:save', async (_event, payload) => {
    if (backupBusy) throw new Error('正在备份或恢复，请稍后重试');
    const fileName = safeMediaName(payload && payload.fileName);
    const target = path.join(mediaDir(), fileName);
    const content = payload.isText ? String(payload.data || '') : Buffer.from(payload.data);
    if (!/^(?:m|c)_[a-z0-9_]+\.[a-z0-9]{1,16}$/i.test(fileName)) throw new Error('附件名称无效');
    await fs.promises.writeFile(target, content, { flag: 'wx' });
    return { ok: true, fileName, url: `app://${profile.host}/__media__/${fileName}` };
  });

  handle('media:readText', async (_event, fileName) => {
    try {
      const safe = safeMediaName(fileName);
      return await fs.promises.readFile(path.join(mediaDir(), safe), 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT') return null;
      throw err;
    }
  });

  handle('media:readBinary', async (_event, fileName) => {
    try {
      const safe = safeMediaName(fileName);
      const buf = await fs.promises.readFile(path.join(mediaDir(), safe));
      return new Uint8Array(buf);
    } catch (err) {
      if (err && err.code === 'ENOENT') return null;
      throw err;
    }
  });

  handle('media:delete', async (_event, fileName) => {
    if (backupBusy) throw new Error('正在备份或恢复，请稍后重试');
    // Another origin in the same folder may still reference this file.
    if (profile.sharedMedia) return { ok: true, retained: true };
    try {
      const safe = safeMediaName(fileName);
      await fs.promises.unlink(path.join(mediaDir(), safe));
    } catch (err) {
      if (!err || err.code !== 'ENOENT') throw err;
    }
    return { ok: true };
  });

  handle('media:open', async (_event, fileName) => {
    const safe = safeMediaName(fileName);
    const target = path.join(mediaDir(), safe);
    if (!/\.(png|jpe?g|webp|gif|bmp|tiff?)$/i.test(safe)) throw new Error('请先下载此类附件');
    const errMsg = await shell.openPath(target);
    if (errMsg) throw new Error(errMsg);
    return { ok: true };
  });

  // Only reveal files saved by this window. Never accept a renderer-supplied path.
  const savedExports = new Map();
  async function saveExport(filePath, bytes) {
    if (!bytes.length) throw new Error('导出内容为空');
    try {
      await fs.promises.writeFile(filePath, bytes);
    } catch (error) {
      const reasons = {
        EACCES: '没有写入权限，请更换文件夹', EPERM: '文件被占用或无写入权限',
        EBUSY: '文件已打开，请先关闭文件', ENOSPC: '剩余磁盘空间不足',
        ENOENT: '目标目录不存在，请重新选择',
      };
      return { ok: false, reason: reasons[error.code] || error.message };
    }
    const id = require('node:crypto').randomUUID();
    savedExports.set(id, filePath);
    if (savedExports.size > 20) savedExports.delete(savedExports.keys().next().value);
    return { ok: true, id, name: path.basename(filePath) };
  }

  handle('export:reveal', (event, id) => {
    if (event.sender !== mainWin?.webContents || !savedExports.has(id)) return;
    shell.showItemInFolder(savedExports.get(id));
  });

  handle('export:save', async (event, { name, bytes }) => {
    if (event.sender !== mainWin?.webContents || !(bytes instanceof Uint8Array)) throw new Error('无效的导出请求');
    const ext = path.extname(name).slice(1).toLowerCase();
    if (!['csv', 'svg', 'png', 'md'].includes(ext)) throw new Error('不支持的导出格式');
    const res = await dialog.showSaveDialog(mainWin, {
      title: '保存导出文件',
      defaultPath: path.join(app.getPath('downloads'), path.basename(name)),
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    if (path.extname(res.filePath).toLowerCase() !== '.' + ext) throw new Error('请选择 .' + ext + ' 文件名');
    return saveExport(res.filePath, bytes);
  });

  handle('report:exportPdf', async (_event, payload) => {
    const html = String((payload && payload.html) || '');
    const defaultFileName = String((payload && payload.defaultFileName) || 'OptoDeck-Defect-Report.pdf');
    if (!html) throw new Error('Empty report HTML');
    if (defaultFileName !== path.basename(defaultFileName) || path.extname(defaultFileName).toLowerCase() !== '.pdf') {
      throw new Error('无效的报告文件名');
    }

    const res = await dialog.showSaveDialog(mainWin || undefined, {
      title: '导出 PDF 检测报告',
      defaultPath: path.join(app.getPath('downloads'), defaultFileName),
      filters: [{ name: 'PDF 文档', extensions: ['pdf'] }],
    });
    if (res.canceled || !res.filePath) {
      return { ok: false, canceled: true };
    }

    if (path.extname(res.filePath).toLowerCase() !== '.pdf') throw new Error('请选择 PDF 文件名');
    const tmpFile = path.join(os.tmpdir(), `optodeck-report-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.html`);
    let printWin = null;
    try {
      const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`;
      await fs.promises.writeFile(tmpFile, '<!doctype html>' + policy + html, { flag: 'wx' });
      printWin = new BrowserWindow({
        show: false,
        width: 1024,
        height: 1400,
        webPreferences: {
          sandbox: true,
          javascript: false,
          partition: 'print-preview',
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      printWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      printWin.webContents.on('will-navigate', event => event.preventDefault());
      await printWin.loadFile(tmpFile);
      const pdfBuf = await printWin.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: { top: 0.35, bottom: 0.35, left: 0.35, right: 0.35 },
      });
      return await saveExport(res.filePath, pdfBuf);
    } finally {
      if (printWin && !printWin.isDestroyed()) printWin.close();
      fs.promises.unlink(tmpFile).catch(() => {});
    }
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && gotLock) createWindow();
  });
}).catch(error => {
  if (process.env.OPTODECK_TRIAL) return app.exit(1);
  dialog.showErrorBox('OptoDeck 无法打开本地资料库', '备份或打开失败。请检查磁盘空间、本机配置和目录权限。未重置已有记录。\n' + error.message);
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
