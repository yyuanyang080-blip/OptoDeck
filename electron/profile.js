const { app, dialog, session, WebContentsView } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { Backups } = require('./backups');
const { version } = require('../package.json');

const base = app.getPath('appData');
const current = app.getPath('userData');
const legacy = ['pvsk-lab-workbench', '钙钛矿研究工作台'].map(name => path.join(base, name));
const libraryName = dir => dir === current ? 'OptoDeck' : path.basename(dir);
const present = [current, ...legacy].filter(dir =>
  ['Local Storage', 'media'].some(name => fs.existsSync(path.join(dir, name))) ||
  Backups.hasHistory(base, libraryName(dir)));
const initial = present.length === 1 ? present[0] : current;
// Set both before ready. A profile consists of its media folder and the
// Chromium session containing the corresponding origin's localStorage.
if (initial !== current) {
  app.setPath('userData', initial);
  app.setPath('sessionData', initial);
}

async function choose(title, choices) {
  if (choices.length === 1) return choices[0];
  const { response } = await dialog.showMessageBox({
    title: 'OptoDeck · 选择本地资料库', message: title,
    detail: '仅打开所选资料库，不合并、不搬移文件。下次启动可重新选择。',
    buttons: [...choices, '退出'], defaultId: 0, cancelId: choices.length, noLink: true,
  });
  return choices[response];
}

async function selectDirectory(trial) {
  const dir = trial ? [current, ...legacy].find(d => libraryName(d) === trial.library)
    : present.length > 1 ? await choose('检测到多个本地目录', present) : initial;
  if (!dir) return null;
  const backups = new Backups({ base, dir, library: libraryName(dir), version });
  await backups.beforeOpen(!!trial);
  return { dir, backups, trial, session: dir === initial ? session.defaultSession : session.fromPath(dir) };
}

async function selectOrigin(profile) {
  const fallback = profile.dir === current ? 'optodeck' : 'pvsk-lab';
  const records = {};
  async function finish() {
    await profile.backups.afterProbe(records);
    const matches = Object.keys(records);
    profile.records = records;
    // Keep the restore UI reachable if a profile or just one origin was lost.
    const choices = [...new Set([...matches, ...await profile.backups.historyHosts()])];
    profile.sharedMedia = choices.length > 1;
    if (profile.trial) return profile.trial.host;
    if (choices.length < 2) return choices[0] || fallback;
    const labels = choices.map(host => matches.includes(host) ? host : host + '（仅有备份）');
    return choices[labels.indexOf(await choose('同一目录下有两套历史记录', labels))];
  }
  if (!fs.existsSync(path.join(profile.dir, 'Local Storage'))) {
    return finish();
  }
  // A previous desktop release also used the legacy origin in the default
  // folder. Probe both in the selected session, without a preload or a write.
  const view = new WebContentsView({ webPreferences: {
    session: profile.session, sandbox: true, contextIsolation: true, nodeIntegration: false,
  } });
  const wc = view.webContents;
  try {
    for (const host of ['optodeck', 'pvsk-lab']) {
      await wc.loadURL('app://' + host + '/__storage-check__');
      const raw = await wc.executeJavaScript('localStorage.getItem(location.hostname + ".user.v1")');
      if (raw !== null) records[host] = raw;
    }
  } finally {
    wc.close();
  }
  return finish();
}

// Optional, declarative, local-only labels. Never load executable extensions.
function localOptions() {
  const file = path.join(base, 'OptoDeck-local.json');
  if (!fs.existsSync(file)) return { fields: [], aliases: {} };
  const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const fields = (data.fields || []).map(({ key, name, unit }) => {
    if (!/^[A-Za-z][\w]{0,63}$/.test(key) ||
        ['id','batch','cond','params','note','m','curves','files','methodMeta','scan','demo','eg','constructor'].includes(key) ||
        typeof name !== 'string' || !name.trim()) throw new Error('无效的本机字段映射');
    return { key, name: name.trim(), unit: String(unit || '') };
  });
  const aliases = Object.fromEntries(Object.entries(data.aliases || {}).filter(([key, value]) =>
    key && typeof value === 'string' && value.trim()));
  return { fields, aliases };
}

module.exports = { selectDirectory, selectOrigin, localOptions };
