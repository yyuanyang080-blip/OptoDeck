// Snapshots are local, immutable directories, outside the library and the build.
// Never copy Chromium's live database for manual backup or write into LevelDB.
const fs = process.versions.electron ? require('original-fs') : require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');

const hosts = ['optodeck', 'pvsk-lab'];
const types = ['upgrade', 'manual', 'recovery', 'update'];
const config = 'OptoDeck-local.json';
const libraries = ['OptoDeck','pvsk-lab-workbench','钙钛矿研究工作台'];
const idPattern = /^\d{13}-[a-f0-9]{64}$/;
const order = (a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
const sha = data => createHash('sha256').update(data).digest('hex');
const isRef = k => k === 'storageKey' || k === 'previewKey';

function ensure(ok, message = '备份不完整或校验失败') {
  if (!ok) throw new Error(message);
}

async function stat(file) {
  try {
    const item = await fsp.lstat(file);
    ensure(!item.isSymbolicLink() && (item.isDirectory() || item.isFile()), '备份路径不能包含链接或特殊文件');
    return item;
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

async function directory(dir) {
  if (!await stat(dir)) await fsp.mkdir(dir, { mode: 0o700 });
  ensure((await stat(dir)).isDirectory());
}

async function fingerprint(file) {
  const item = await stat(file);
  ensure(item?.isFile());
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return { bytes: item.size, sha256: hash.digest('hex') };
}

// Walk the actual tree. Paths supplied by a stored manifest are never opened.
async function inventory(dir, copyTo, prefix = '') {
  const files = [];
  ensure((await stat(dir))?.isDirectory());
  if (copyTo) await fsp.mkdir(copyTo, { mode: 0o700 });
  for (const name of (await fsp.readdir(dir)).sort()) {
    const file = path.join(dir, name);
    const rel = prefix + name;
    const dest = copyTo && path.join(copyTo, name);
    if ((await stat(file)).isDirectory()) {
      files.push({ path: rel + '/' }, ...await inventory(file, dest, rel + '/'));
    } else {
      const hash = await fingerprint(file);
      if (dest) await fsp.copyFile(file, dest, fs.constants.COPYFILE_EXCL);
      files.push({ path: rel, ...hash });
    }
  }
  return files;
}

function describe(raw, assets) {
  const refs = new Set();
  if (raw === null) return { empty: true, batches: 0, samples: 0, refs };
  try {
    ensure(typeof raw === 'string');
    const saved = JSON.parse(raw, (key, value) => {
      if (isRef(key) && value != null && value !== '') {
        ensure(typeof value === 'string' && /^[\w-][\w.-]*$/.test(value) && !value.includes('..'));
        refs.add(value);
      }
      return value;
    });
    ensure(saved && typeof saved === 'object' && !Array.isArray(saved));
    for (const key of ['samples','batches','archive','categories','literature']) {
      ensure(!Object.hasOwn(saved, key) || Array.isArray(saved[key]));
    }
    const missing = [...refs].filter(k => !assets.has(k)).length;
    return { batches: saved.batches?.length || 0, samples: saved.samples?.length || 0, refs, missing };
  } catch {
    return { invalid: true, refs };
  }
}

async function summaries(records, files, payload) {
  const assets = new Set(files.filter(f => f.sha256 && f.bytes && f.path.startsWith('media/')).map(f => f.path.slice(6)));
  const result = {};
  for (const [host, raw] of Object.entries(records)) {
    ensure(hosts.includes(host));
    const { refs, ...info } = describe(raw, assets);
    for (const key of refs) {
      if (!assets.has(key) || !/^c_[\w-]+\.json$/i.test(key)) continue;
      const content = await fsp.readFile(path.join(payload, 'media', key), 'utf8');
      try {
        const { pts } = JSON.parse(content);
        ensure(Array.isArray(pts) && pts.length && pts.every(p =>
          Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])));
      } catch { info.invalid = true; }
    }
    result[host] = { ...info, attachments: refs.size };
  }
  return result;
}

class Backups {
  static hasHistory(base, library) {
    ensure(libraries.includes(library));
    const parent = path.join(base, 'OptoDeck-Backups');
    const root = path.join(parent, library);
    for (const dir of [parent, root]) {
      const item = fs.lstatSync(dir, { throwIfNoEntry: false });
      if (!item?.isDirectory() || item.isSymbolicLink()) return false;
    }
    return fs.readdirSync(root).some(id => idPattern.test(id));
  }

  constructor({ base, dir, library, version }) {
    ensure(libraries.includes(library));
    this.base = base;
    this.dir = dir;
    this.library = library;
    this.version = version;
    this.parent = path.join(base, 'OptoDeck-Backups');
    this.root = path.join(this.parent, library);
    this.marker = path.join(dir, '.optodeck-version');
    this.notice = '';
  }

  async init() {
    await directory(this.base);
    await directory(this.dir);
    await directory(this.parent);
    await directory(this.root);
  }

  async capture(cold) {
    const temp = await fsp.mkdtemp(path.join(this.root, '.pending-'));
    const payload = path.join(temp, 'data');
    await fsp.mkdir(payload, { mode: 0o700 });
    const expected = [];
    for (const name of cold ? ['Local Storage','media'] : ['media']) {
      const src = path.join(this.dir, name);
      if (!await stat(src)) continue;
      const files = await inventory(src, path.join(payload, name), name + '/');
      ensure(isDeepStrictEqual(files, await inventory(path.join(payload, name), null, name + '/')), '副本与源文件不一致');
      expected.push({ path: name + '/' }, ...files);
    }
    const src = path.join(this.base, config);
    if (await stat(src)) {
      expected.push({ path: config, ...await fingerprint(src) });
      await fsp.copyFile(src, path.join(payload, config), fs.constants.COPYFILE_EXCL);
    }
    return { temp, payload, expected };
  }

  // Called after taking the single-instance lock and before opening a session.
  async beforeOpen(trial = false) {
    await this.init();
    this.trial = trial;
    let previous = null;
    if (await stat(this.marker)) previous = (await fsp.readFile(this.marker, 'utf8')).trim();
    if (!trial && previous === this.version) return;
    this.changed = true;
    this.previous = /^\d+\.\d+\.\d+$/.test(previous) ? previous : null;
    if (trial || await stat(path.join(this.dir, 'Local Storage')) || await stat(path.join(this.dir, 'media'))) {
      this.cold = await this.capture(true);
    }
  }

  async afterProbe(records) {
    if (!this.changed) return;
    if (this.cold || Object.keys(records).length) {
      const saved = await this.seal(this.cold || await this.capture(false), 'upgrade', records);
      this.openSnapshot = saved;
      const partial = Object.values(saved.origins).some(o => o.invalid || o.missing);
      this.notice = partial ? '已保留原始资料库副本，但原记录或附件有异常。请打开「备份与恢复」检查。'
        : '首次使用此版本，已自动备份并校验原资料库。';
    }
    // An unconfirmed version must not make rollback look like another upgrade.
    if (!this.trial) await this.markVersion();
  }

  async markVersion() {
    const pending = this.marker + '-' + randomUUID();
    await fsp.writeFile(pending, this.version, { flag: 'wx', flush: true });
    await fsp.rename(pending, this.marker);
  }

  async seal({ temp, payload, expected }, kind, records) {
    const data = Buffer.from(JSON.stringify(records));
    await fsp.writeFile(path.join(payload, 'records.json'), data, { flag: 'wx', flush: true });
    expected.push({ path: 'records.json', bytes: data.length, sha256: sha(data) });
    const files = expected.sort(order);
    const manifest = {
      format: 1, library: this.library, version: this.version, kind, time: Date.now(),
      previous: kind === 'upgrade' ? this.previous : undefined, files,
      origins: await summaries(records, files, payload),
    };
    const json = JSON.stringify(manifest);
    const id = manifest.time + '-' + sha(json);
    await fsp.writeFile(path.join(temp, 'manifest.json'), json, { flag: 'wx', flush: true });
    await this.validate(payload, manifest);
    await fsp.rename(temp, path.join(this.root, id));
    return (await this.read(id, false)).manifest;
  }

  async read(id, full) {
    ensure(typeof id === 'string' && idPattern.test(id), '无效的备份编号');
    const folder = path.join(this.root, id);
    for (const dir of [this.parent, this.root, folder]) ensure((await stat(dir))?.isDirectory());
    const meta = path.join(folder, 'manifest.json');
    ensure((await stat(meta))?.isFile());
    const json = await fsp.readFile(meta);
    ensure(sha(json) === id.slice(14), '备份清单已损坏');
    const manifest = JSON.parse(json);
    ensure(manifest.format === 1 && manifest.time === Number(id.slice(0,13)) &&
      manifest.library === this.library && types.includes(manifest.kind) && Array.isArray(manifest.files));
    if (!full) return { manifest };
    const payload = path.join(folder, 'data');
    const records = await this.validate(payload, manifest);
    return { manifest, records, payload };
  }

  async validate(payload, manifest) {
    const files = await inventory(payload);
    files.sort(order);
    ensure(isDeepStrictEqual(files, manifest.files), '文件与备份清单不一致');
    const records = JSON.parse(await fsp.readFile(path.join(payload, 'records.json'), 'utf8'));
    ensure(isDeepStrictEqual(await summaries(records, files, payload), manifest.origins));
    return records;
  }

  async historyHosts() {
    const saved = new Set();
    for (const id of await fsp.readdir(this.root)) {
      if (!idPattern.test(id)) continue;
      try {
        const { manifest } = await this.read(id, false);
        for (const host of hosts) {
          if (manifest.origins[host] && !manifest.origins[host].empty) saved.add(host);
        }
        if (saved.size === hosts.length) break;
      } catch { /* A damaged snapshot cannot identify a library. */ }
    }
    return [...saved];
  }

  async list(host) {
    await this.init();
    const entries = [];
    for (const id of (await fsp.readdir(this.root)).filter(s => idPattern.test(s)).sort().reverse()) {
      try {
        const { manifest: m } = await this.read(id, false);
        const info = m.origins[host];
        if (!info && Object.keys(m.origins).length) continue;
        entries.push({
          id, kind: m.kind, time: m.time, version: m.version, previous: m.previous,
          bytes: m.files.reduce((n, f) => n + (f.bytes || 0), 0),
          ...(info || { empty: true }),
        });
      } catch {
        entries.push({ id, time: Number(id.slice(0,13)), damaged: true });
      }
    }
    return entries;
  }

  async verify(id, host) {
    const snapshot = await this.read(id, true);
    const info = snapshot.manifest.origins[host];
    ensure(!info?.invalid, '备份时原记录已无法解析，仅保留原始副本');
    ensure(!info?.missing, '备份时原库已有缺失附件，无法完整恢复');
    return snapshot;
  }

  async save(host, raw, kind = 'manual') {
    ensure(hosts.includes(host) && ['manual','recovery'].includes(kind));
    await this.init();
    const manifest = await this.seal(await this.capture(false), kind, { [host]: raw });
    const info = manifest.origins[host];
    if (kind === 'manual') ensure(!info.invalid && !info.missing, '已保留原始副本，但存在异常记录或缺失附件');
    return manifest;
  }

  async saveForUpdate(records) {
    await this.init();
    const snapshot = await this.seal(await this.capture(false), 'update', records);
    ensure(!Object.values(snapshot.origins).some(o => o.invalid || o.missing),
      '原记录或附件存在异常，已保留副本并停止更新');
    return snapshot;
  }

  async restore(id, host, { confirm, current, commit }) {
    ensure(hosts.includes(host));
    const { manifest, records, payload } = await this.verify(id, host);
    const info = manifest.origins[host];
    ensure(info && !info.empty, '此备份没有当前资料库的记录');
    const mapping = manifest.files.find(f => f.path === config);
    const local = path.join(this.base, config);
    const differentMapping = !!mapping && (!await stat(local) || (await fingerprint(local)).sha256 !== mapping.sha256);
    if (!await confirm({ time: manifest.time, ...info, differentMapping })) return false;

    const before = await current();
    await this.save(host, before, 'recovery');
    const media = path.join(this.dir, 'media');
    await directory(media);
    const assets = new Map(manifest.files.filter(f => f.path.startsWith('media/') && f.sha256)
      .map(f => [f.path.slice(6), f]));
    const raw = records[host];
    const { refs } = describe(raw, assets);
    const replacements = new Map();
    // Publish verified files first, without replacing or removing any file that
    // another record (including the other origin) may still use.
    for (const name of refs) {
      let target = path.join(media, name);
      const expected = assets.get(name).sha256;
      if (await stat(target)) {
        if ((await fingerprint(target)).sha256 === expected) continue;
        const fresh = (name.startsWith('c_') ? 'c_' : 'm_') + randomUUID().replaceAll('-', '') + path.extname(name);
        replacements.set(name, fresh);
        target = path.join(media, fresh);
      }
      const source = path.join(payload, 'media', name);
      ensure((await stat(source))?.isFile());
      await fsp.copyFile(source, target, fs.constants.COPYFILE_EXCL);
      ensure((await fingerprint(target)).sha256 === expected, '恢复附件校验失败');
    }
    const next = replacements.size ? JSON.stringify(JSON.parse(raw),
      (key, val) => isRef(key) && replacements.has(val) ? replacements.get(val) : val) : raw;
    // The sole commit is one compare-and-set of the selected origin's record.
    // A failure before it leaves the old library and its attachments usable.
    await commit(before, next);
    return true;
  }
}

module.exports = { Backups };
