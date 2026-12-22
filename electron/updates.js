// Main process only. The renderer supplies a displayed version, never a URL,
// executable path, release asset name, checksum or command.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { version } = require('../package.json');

const repository = 'yyuanyang080-blip/OptoDeck';
const latest = 'https://api.github.com/repos/' + repository + '/releases/latest';
const cdns = new Set(['release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com']);
const helperName = 'OptoDeck.Update.exe';
const portableName = /^OptoDeck(?:-Portable)?(?:-\d+\.\d+\.\d+)?(?: \(\d+\))?\.exe$/i;
const sha256 = data => createHash('sha256').update(data).digest('hex');
const hashPattern = /^[a-f0-9]{64}$/i;

class UpdateError extends Error {}
function need(ok, reason = '更新信息不完整，请稍后重试') {
  if (!ok) throw new UpdateError(reason);
}

function parseTag(tag) {
  if (typeof tag !== 'string' || !/^v?(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/.test(tag)) return null;
  return tag.replace(/^v/, '');
}
function newer(next, old) {
  const a = next.split('.').map(Number), b = old.split('.').map(Number);
  const i = a.findIndex((v,n) => v !== b[n]);
  return i >= 0 && a[i] > b[i];
}

function asset(release, name, limit) {
  const list = (release.assets || []).filter(a => a?.name === name);
  const url = 'https://github.com/' + repository + '/releases/download/' + release.tag_name + '/' + name;
  const item = list[0];
  if (list.length !== 1 || item.state !== 'uploaded' || item.browser_download_url !== url ||
      !Number.isSafeInteger(item.size) || item.size <= 0 || item.size > limit) return null;
  const digest = item.digest == null ? null : /^sha256:([a-f0-9]{64})$/i.exec(item.digest)?.[1]?.toLowerCase();
  if (digest === undefined) return null;
  return { url, name, size:item.size, digest };
}

function releaseInfo(release, current = version) {
  if (release?.draft || release?.prerelease) return { state:'none' };
  const next = parseTag(release?.tag_name);
  need(next, '无法识别稳定版版本号');
  if (!newer(next, current)) return { state:'current' };
  const name = 'OptoDeck-Portable-' + next + '.exe';
  const exe = asset(release, name, 512 * 1024 * 1024);
  const checksum = asset(release, name + '.sha256', 1024);
  const notes = typeof release.body === 'string' ? release.body.trim().slice(0, 16000) : '';
  return { state:'available', version:next, notes, exe, checksum };
}

// Limit the body even for compressed/chunked responses. No cookies, credentials,
// client identifiers, profile names or local paths are included.
async function request(fetcher, url, { limit, signal, sink, api = false }) {
  for (let n = 0; n < 4; n++) {
    const response = await fetcher(url, {
      redirect:'manual', credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store', signal,
      headers:{ Accept: api ? 'application/vnd.github+json' : 'application/octet-stream', 'User-Agent':'OptoDeck-Updater' },
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      if (api && response.status === 404) return null;
      if ([403,429].includes(response.status)) throw new UpdateError('GitHub 暂时限制了请求，请稍后再试');
      need(!api && [301,302,303,307,308].includes(response.status), 'GitHub 暂时无法提供更新，请稍后重试');
      const to = new URL(response.headers.get('location'));
      need(to.protocol === 'https:' && !to.port && !to.username && !to.password && cdns.has(to.hostname),
        '更新下载地址不受信任，已停止');
      url = to.href;
      continue;
    }
    need(response.body && Number(response.headers.get('content-length') || 0) <= limit, '更新文件大小异常');
    let count = 0;
    const chunks = [];
    for await (const chunk of response.body) {
      count += chunk.length;
      need(count <= limit, '更新文件超出预期大小');
      if (sink) await sink(chunk, count);
      else chunks.push(chunk);
    }
    return sink ? count : Buffer.concat(chunks);
  }
  throw new UpdateError('下载重定向次数过多');
}

async function fileHash(file) {
  const entry = await fsp.lstat(file);
  need(entry.isFile() && !entry.isSymbolicLink(), '更新文件路径无效');
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function download(release, file, progress, fetcher = fetch, signal = new AbortController().signal) {
  const { exe, checksum } = release;
  need(exe && checksum, '发布包或校验文件缺失，无法安装');
  const bad = '更新文件的 SHA-256 校验失败，已停止安装';
  const text = await request(fetcher, checksum.url, { limit:checksum.size, signal:AbortSignal.any([signal,AbortSignal.timeout(20000)]) });
  need(text.length === checksum.size && (!checksum.digest || sha256(text) === checksum.digest), bad);
  const match = /^([a-f0-9]{64})[ \t]+\*?([^\s]+)\r?\n?$/i.exec(text.toString('utf8'));
  need(match && match[2] === exe.name, bad);
  const expected = match[1].toLowerCase();
  need(!exe.digest || exe.digest === expected, bad);
  const out = await fsp.open(file, 'wx', 0o600);
  try {
    let percent = -1;
    const count = await request(fetcher, exe.url, {
      limit:exe.size, signal:AbortSignal.any([signal,AbortSignal.timeout(600000)]),
      sink: async (chunk, received) => {
        await out.writeFile(chunk);
        const next = Math.floor(100 * received / exe.size);
        if (next !== percent) progress('download', percent = next);
      },
    });
    need(count === exe.size, '下载不完整，已停止安装');
    await out.sync();
  } finally { await out.close(); }
  progress('verify');
  need(await fileHash(file) === expected, bad);
  return expected;
}

function fingerprint(manifest, records) {
  need(manifest && !Object.values(manifest.origins).some(o => o.invalid || o.missing),
    '原记录或附件异常，已停止更新');
  // Chromium rewrites its internal files on close. Compare the records and
  // every attachment and optional field mapping instead of the LevelDB logs.
  const files = manifest.files.filter(f => f.sha256 && (f.path.startsWith('media/') || f.path === 'OptoDeck-local.json'));
  const entries = Object.keys(records).sort().filter(k => records[k] !== null).map(k => [k, records[k]]);
  return sha256(JSON.stringify([entries, files]));
}

function portable(env = process.env) {
  const file = env.PORTABLE_EXECUTABLE_FILE;
  if (process.platform !== 'win32' || process.arch !== 'x64' || !file || !path.isAbsolute(file) ||
      !portableName.test(path.basename(file)) || path.dirname(file) !== env.PORTABLE_EXECUTABLE_DIR) return null;
  return file;
}

function trialLaunch(target, env = process.env) {
  const id = env.OPTODECK_TRIAL;
  if (!id) return null;
  need(target && /^[a-f0-9]{32}$/.test(id) && env.OPTODECK_EXPECTED === version &&
    ['OptoDeck','pvsk-lab-workbench','钙钛矿研究工作台'].includes(env.OPTODECK_LIBRARY) &&
    ['optodeck','pvsk-lab'].includes(env.OPTODECK_ORIGIN) && hashPattern.test(env.OPTODECK_DATA || ''),
    '更新启动参数无效');
  const dir = path.join(path.dirname(target), '.optodeck-update-' + id);
  const item = fs.lstatSync(dir);
  need(item.isDirectory() && !item.isSymbolicLink());
  return { dir, id, library:env.OPTODECK_LIBRARY, host:env.OPTODECK_ORIGIN, data:env.OPTODECK_DATA };
}

async function confirmStartup(trial, profile, current) {
  const records = { ...profile.records, [profile.host]:current };
  need(trial.host === profile.host && trial.library === profile.backups.library &&
    fingerprint(profile.backups.openSnapshot, records) === trial.data, '更新后资料库与备份不一致');
  await fsp.writeFile(path.join(trial.dir,'healthy'), trial.id, { flag:'wx', flush:true });
  for (let i=0; i<600; i++) {
    if (fs.existsSync(path.join(trial.dir,'accepted'))) return;
    await delay(100);
  }
  throw new UpdateError('未收到安装确认');
}

// The NSIS launcher (the Electron main process's parent) holds the portable
// executable open until Electron quits. Hand off to a separate local helper.
async function handoff({ target, stage, id, helper, oldHash, newHash, next, data, library, host,
                         parent = process.ppid, editor = process.pid }) {
  const staged = path.join(stage, helperName);
  await fsp.copyFile(helper, staged, fs.constants.COPYFILE_EXCL);
  need(await fileHash(helper) === await fileHash(staged), '更新助手校验失败');
  const child = spawn(staged, [path.basename(target), id, String(parent), String(editor),
    oldHash, newHash, next, data, library, host], {
    cwd:stage, stdio:'ignore', detached:true, windowsHide:true, shell:false,
  });
  let failed = false;
  child.once('error', () => { failed = true; });
  child.unref();
  for (let i=0; i<400; i++) {
    if (failed || child.exitCode !== null) break;
    if (fs.existsSync(path.join(stage,'waiting'))) {
      await fsp.writeFile(path.join(stage,'install'), id, { flag:'wx', flush:true });
      return;
    }
    await delay(100);
  }
  throw new UpdateError('无法启动更新助手。请检查程序目录权限或手动更新。');
}

class Updates {
  constructor({ target, helper, fetcher = fetch }) {
    this.target = target;
    this.helper = helper;
    this.fetcher = fetcher;
  }

  async check() {
    if (this.installing) return { state:'busy' };
    if (this.checking) return this.checking;
    this.offer = null;
    this.checking = this.lookup();
    try { return await this.checking; } finally { this.checking = null; }
  }

  async lookup() {
    try {
      const json = await request(this.fetcher, latest,
        { limit:1024 * 1024, signal:AbortSignal.timeout(12000), api:true });
      if (!json) return { state:'none' };
      const offer = releaseInfo(JSON.parse(json.toString('utf8')));
      if (offer.state !== 'available') return offer;
      this.offer = offer;
      return { state:offer.state, version:offer.version, notes:offer.notes, size:offer.exe?.size,
        canInstall:!!(this.target && offer.exe && offer.checksum),
        reason: !this.target ? '一键更新需要从 Windows x64 便携版 EXE 启动。'
          : !offer.exe || !offer.checksum ? '此版本缺少匹配的便携包或 SHA-256 文件，暂不能更新。' : '' };
    } catch (e) {
      return { state:'error', reason: e instanceof UpdateError ? e.message : '无法连接 GitHub 或读取发布信息，请稍后重试。' };
    }
  }

  cancel() { this.downloadController?.abort(); }

  async install(requested, profile, current, progress) {
    const release = this.offer;
    need(!this.installing && this.target && release?.exe && release.checksum && requested === release.version,
      '请先重新检查更新');
    this.installing = true;
    const id = randomBytes(16).toString('hex');
    const stage = path.join(path.dirname(this.target), '.optodeck-update-' + id);
    let created = false;
    try {
      await fsp.mkdir(stage, { mode:0o700 });
      created = true;
      const oldHash = await fileHash(this.target);
      this.downloadController = new AbortController();
      progress('download', 0);
      const newHash = await download(release, path.join(stage,'pending.exe'), progress, this.fetcher, this.downloadController.signal);
      this.downloadController.signal.throwIfAborted();
      this.downloadController = null;
      need(newHash !== oldHash, '新旧程序内容相同，已停止更新');
      progress('backup');
      const raw = await current();
      const records = { ...profile.records, [profile.host]:raw };
      const snapshot = await profile.backups.saveForUpdate(records);
      const data = fingerprint(snapshot, records);
      need(await current() === raw, '记录已发生变化，请重试');
      profile.session.flushStorageData();
      progress('restart');
      await handoff({ target:this.target, helper:this.helper, stage, id, oldHash, newHash, next:release.version,
        data, library:profile.backups.library, host:profile.host });
      return true;
    } catch (error) {
      const canceled = this.downloadController?.signal.aborted;
      this.downloadController = null;
      this.installing = false;
      if (created) {
        // Never remove a directory or a rollback copy. These two files were
        // produced by this invocation and have not been approved for install.
        if (!fs.existsSync(path.join(stage, 'install'))) {
          for (const file of ['pending.exe', helperName]) await fsp.unlink(path.join(stage,file)).catch(() => {});
          await fsp.rmdir(stage).catch(() => {});
        }
      }
      if (canceled) throw new UpdateError('已取消下载，原程序未更改。');
      if (error instanceof UpdateError || ['ENOSPC','EBUSY','EACCES','EPERM'].includes(error.code)) throw error;
      throw new UpdateError('下载、文件校验或备份失败，原程序已保留。请检查网络、磁盘空间和原库附件。');
    }
  }
}

module.exports = { Updates, portable, trialLaunch, confirmStartup, releaseInfo, fingerprint,
  download, fileHash, handoff, helperName, latest, version };
