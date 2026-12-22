// Each process is confined to a throwaway profile. No installed paths or external network.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const { version } = require('../package.json');
const { files, output } = require('./web.cjs');
const built = process.argv.includes('--built');
const root = path.resolve(__dirname, built ? '../dist/win-unpacked/resources/app.asar' : '..');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const previous = '1.1.0';

if (!process.versions.electron) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'optodeck-maintenance-'));
  const profile = path.join(tmp, 'roaming', 'OptoDeck');
  const marker = path.join(profile, '.optodeck-version');
  const run = mode => execFileSync(require('electron'), [
    __filename, tmp, mode, ...(built ? ['--built'] : []), ...(process.argv.includes('--preview') ? ['--preview'] : []),
  ], { stdio: 'inherit', windowsHide: true, timeout: 70000 });
  (async () => {
    try {
      await fileTests(tmp);
      run('seed');
      assert.equal(fs.readFileSync(marker, 'utf8'), version);
      fs.writeFileSync(marker, previous);
      run('upgrade');
      run('reopen');
      const saved = path.join(tmp, 'detached-profile');
      assert.equal(path.dirname(profile),path.join(tmp,'roaming'));
      fs.renameSync(profile, saved);
      run('missing');
      run('web');
    } finally {
      assert.equal(path.dirname(tmp), path.resolve(os.tmpdir()));
      assert(path.basename(tmp).startsWith('optodeck-maintenance-') && !fs.lstatSync(tmp).isSymbolicLink());
      fs.rmSync(tmp, { recursive:true, force:true, maxRetries:5, retryDelay:300 });
    }
  })().catch(e => { console.error(e); process.exitCode = 1; });
  return;
}

async function fileTests(tmp) {
  const { Backups } = require('../electron/backups');
  const base = path.join(tmp, 'files'), dir = path.join(base, 'OptoDeck');
  const media = path.join(dir, 'media'), curve = 'c_test.json', photo = 'm_photo.png';
  fs.mkdirSync(media, { recursive:true });
  const data = JSON.stringify({ batches:[], samples:[{id:'A', curves:{xrd:{ storageKey:curve }}, previewKey:photo }] });
  fs.writeFileSync(path.join(media,curve), '{"pts":[[1,3]]}');
  fs.writeFileSync(path.join(media,photo), 'fixture');
  fs.writeFileSync(path.join(base,'OptoDeck-local.json'), '{"fields":[]}');
  const options = { base, dir, library:'OptoDeck', version };
  const b = new Backups(options);
  await b.beforeOpen();
  assert(!fs.existsSync(b.marker));
  await b.afterProbe({ optodeck:data, 'pvsk-lab':data });
  const [first] = await b.list('optodeck');
  assert.equal(first.previous, null);
  assert.equal(first.kind, 'upgrade');
  assert.equal(first.attachments, 2);
  assert.equal((await b.list('pvsk-lab'))[0].id, first.id);
  const { payload } = await b.verify(first.id, 'optodeck');
  const hashFile = path.join(payload, 'media', photo);
  const manifest = path.join(payload, '..', 'manifest.json');
  const original = fs.readFileSync(manifest);
  await assert.rejects(b.verify('../data', 'optodeck'));
  fs.appendFileSync(manifest,' ');
  assert((await b.list('optodeck'))[0].damaged);
  await assert.rejects(b.verify(first.id, 'optodeck'));
  fs.writeFileSync(manifest,original);
  fs.writeFileSync(hashFile, 'changed');
  await assert.rejects(b.verify(first.id, 'optodeck'));
  fs.unlinkSync(hashFile);
  await assert.rejects(b.verify(first.id, 'optodeck'));
  fs.writeFileSync(hashFile,'fixture');
  const extra = path.join(payload, 'extra');
  fs.writeFileSync(extra, 'extra');
  await assert.rejects(b.verify(first.id, 'optodeck'));
  fs.unlinkSync(extra);
  await b.verify(first.id, 'optodeck');
  const bad = JSON.stringify({ samples:[{storageKey:'m_missing.png'}] });
  await assert.rejects(b.save('optodeck',bad), /缺失/);
  await assert.rejects(b.save('optodeck','broken'), /异常/);
  fs.writeFileSync(path.join(media,curve), '{"pts":[null]}');
  await assert.rejects(b.save('optodeck',data), /异常/);
  fs.writeFileSync(path.join(media,curve), '{"pts":[[1,3]]}');
  for (const item of (await b.list('optodeck')).filter(i=>i.invalid || i.missing)) {
    await assert.rejects(b.verify(item.id, 'optodeck'));
  }
  const callbacks = {confirm: async()=>true, current:async()=>data, commit:async()=>{throw new Error('interrupted')}};
  await assert.rejects(b.restore(first.id,'optodeck',callbacks),/interrupted/);
  assert((await b.list('optodeck')).some(i=>i.kind==='recovery'));
  const failure = new Backups({...options,version:'2.0.0'});
  await failure.beforeOpen();
  fs.writeFileSync(path.join(failure.cold.payload,'media',photo),'modified in transit');
  await assert.rejects(failure.afterProbe({optodeck:data}),/不一致/);
  assert.equal(fs.readFileSync(b.marker,'utf8'),version);
  const before = fs.readFileSync(path.join(media,photo),'utf8');
  let committed = false;
  const blocked = new Backups(options);
  blocked.save = async () => { throw new Error('no space'); };
  await assert.rejects(blocked.restore(first.id,'optodeck',{...callbacks,commit:async()=>{committed=true}}),/no space/);
  assert(!committed);
  assert.equal(fs.readFileSync(path.join(media,photo),'utf8'),before);
  fs.writeFileSync(path.join(media,photo),'other-library');
  let restored;
  await b.restore(first.id,'optodeck',{...callbacks,commit:async(old,next)=>{restored=JSON.parse(next)}});
  assert.equal(fs.readFileSync(path.join(media,photo),'utf8'),'other-library');
  assert.equal(fs.readFileSync(path.join(media,restored.samples[0].previewKey),'utf8'),'fixture');
  assert.equal(restored.samples[0].curves.xrd.storageKey,curve);
  console.log('PASS conflicting media preserved, restored references point at verified bytes');
  console.log('PASS sealed manifest, dual origins, missing/extra/modified data, malformed records, interrupted upgrade, failed recovery backup');
}

const { app, BrowserWindow, dialog, shell } = require('electron');
const [tmp, mode] = process.argv.slice(2);
assert.equal(path.dirname(tmp), path.resolve(os.tmpdir()));
assert(path.basename(tmp).startsWith('optodeck-maintenance-'));
const base = path.join(tmp, mode==='web'?'web':'roaming'), dir = path.join(base, 'OptoDeck');
const media = path.join(dir, 'media'), archive = path.join(base, 'OptoDeck-Backups', 'OptoDeck');
for (const [key, folder] of Object.entries({appData:base,userData:dir,sessionData:dir,
    temp:path.join(tmp,'temp'),downloads:path.join(tmp,'downloads')})) {
  fs.mkdirSync(folder,{recursive:true});
  app.setPath(key,folder);
}
app.disableHardwareAcceleration();
let accept = false, confirms = 0, opened = false;
dialog.showMessageBox = async (_,opts) => {
  assert.equal(opts.defaultId, 0);
  assert.equal(opts.cancelId, 0);
  confirms++;
  return { response:accept ? 1 : 0 };
};
dialog.showErrorBox = (title,msg) => { console.error(title,msg); app.exit(1); };
shell.openPath = async file => { assert.equal(path.resolve(file),archive); opened=true; return ''; };
app.on('browser-window-created',(_,win)=>{
  win.show=()=>{};
  win.webContents.setBackgroundThrottling(false);
});
const limit = setTimeout(()=>{ console.error('timeout',mode);app.exit(1); },60000);
let win;
const run = async code=>{
  try { return await win.webContents.executeJavaScript(code); }
  catch(error) { throw new Error('Failed in '+mode+' at '+code.slice(0,100),{cause:error}); }
};
const q = selector=>'document.querySelector('+JSON.stringify(selector)+')';
const click = selector=>run(q(selector)+'.click()');
async function until(code) {
  for(let i=0;i<160;i++){
    if(await run(code))return;
    await wait(50);
  }
  throw new Error('Timed out: '+code);
}
async function ready() { await until('!!document.querySelector("#view .kpi")'); }
async function preview(name) {
  if (!process.argv.includes('--preview')) return;
  if (mode==='upgrade') {
    win.setSkipTaskbar(true);
    win.setOpacity(0);
    win.showInactive();
  }
  await run('document.getAnimations().forEach(a=>{if(Number.isFinite(a.effect.getTiming().iterations))a.finish()})');
  win.webContents.invalidate();
  await wait(550);
  fs.writeFileSync(path.resolve(__dirname,'../dist/'+name+'.png'), (await win.webContents.capturePage()).toPNG());
}

async function desktop() {
  const first = once(app,'browser-window-created');
  require(path.join(root,'electron/main.js'));
  [,win] = await first;
  await once(win.webContents,'did-finish-load');
  await ready();
  const list=()=>run('optodeckDesktop.listBackups()');
  const read=()=>run('localStorage.getItem("optodeck.user.v1")');
  const expected=path.join(tmp,'expected.json');
  if(mode==='seed'){
    assert.deepEqual(await list(),[]);
    assert(await run('(async()=>{' +
      'const P=OptoDeck;const c=await P.media.saveCurvePoints([[1,4],[2,5]]);' +
      'const canvas=document.createElement("canvas");canvas.width=7;canvas.height=13;' +
      'const blob=await new Promise(r=>canvas.toBlob(r));' +
      'const pic=await P.media.saveImageFile(new File([blob],"img.png",{type:"image/png"}));' +
      'P.store.user.batches.push({id:"A",date:"2026-01-01"});' +
      'P.store.user.samples.push({id:"item",batch:"A",m:{},curves:{xrd:c},files:{sem:[pic]}});' +
      'localStorage.setItem("optodeck.demo","0");return P.store.save()})()'));
    fs.writeFileSync(expected,await read());
    win.webContents.session.flushStorageData();
    await wait(400);
    console.log('PASS new installation skips empty backup');
    return;
  }
  const raw = fs.readFileSync(expected,'utf8');
  const sample = JSON.parse(raw).samples[0];
  const img = sample.files.sem[0].storageKey;
  const key = sample.curves.xrd.storageKey;
  const history = await list();
  assert.equal(history.filter(i=>i.kind==='upgrade').length,1);
  const auto=history.find(i=>i.kind==='upgrade');
  assert.equal(auto.previous,previous);
  assert.equal(auto.version,version);
  assert.equal(auto.attachments,2);
  assert(fs.existsSync(path.join(archive,auto.id,'data','Local Storage','leveldb')));
  if(mode==='missing'){
    assert.equal(await read(),null);
    accept=true;
    const loaded=once(win.webContents,'did-finish-load');
    await run('optodeckDesktop.restoreBackup('+JSON.stringify(auto.id)+')').catch(()=>{});
    await loaded;
    await ready();
    assert.equal(await read(),raw);
    assert(fs.existsSync(path.join(media,img)));
    console.log('PASS recovering a detached library from an independent snapshot');
    return;
  }
  assert.equal(await read(),raw);
  if(mode==='reopen') {
    assert.equal(history.filter(i=>i.kind==='recovery').length,1);
    assert.equal(history.filter(i=>i.kind==='manual').length,1);
    assert.deepEqual(await run('OptoDeck.media.getCurve(OptoDeck.store.user.samples[0].curves.xrd.storageKey)'), [[1,4],[2,5]]);
    console.log('PASS restart preserves restored records and does not duplicate automatic backups');
    return;
  }
  const update='OptoDeck.store.change((u,edit)=>{edit(u.samples[0]).note="newer"})';
  assert(await run(update));
  const changed = await read();
  await click('#maintenanceBtn');
  await until('!!document.querySelector("[data-restore]")');
  await click('[data-open]');
  await until('document.querySelector("[data-status]").innerText.includes("已打开")');
  assert(opened);
  await click('[data-create]');
  await until('document.querySelectorAll("[data-restore]").length===2 && !document.querySelector("[data-create]").disabled');
  await click('[data-verify]');
  await until('document.querySelector("[data-status]").innerText.includes("通过")');
  await preview('backup-manager');
  const target = path.join(archive,auto.id,'data','media',img);
  const png=fs.readFileSync(target);
  fs.writeFileSync(target,Buffer.alloc(png.length));
  const restore='optodeckDesktop.restoreBackup('+JSON.stringify(auto.id)+')';
  await assert.rejects(run(restore));
  assert.equal(confirms,0);
  assert.equal(await read(),changed);
  fs.writeFileSync(target,png);
  assert.equal(await run(restore),false);
  assert.equal(confirms,1);
  assert.equal(await read(),changed);
  assert.equal((await list()).length,2);
  fs.unlinkSync(path.join(media,img));
  fs.unlinkSync(path.join(media,key));
  accept=true;
  const loaded=once(win.webContents,'did-finish-load');
  await click('.backup-item:last-child [data-restore]');
  await loaded;
  await ready();
  assert.equal(confirms,2);
  assert.equal(await read(),raw);
  assert.deepEqual(fs.readFileSync(path.join(media,img)),png);
  assert.deepEqual(await run('OptoDeck.media.getCurve(OptoDeck.store.user.samples[0].curves.xrd.storageKey)'),[[1,4],[2,5]]);
  assert(await run('(async()=>{const i=new Image();i.src=OptoDeck.media.getUrlFast(OptoDeck.store.user.samples[0].files.sem[0].storageKey);await i.decode();return i.naturalWidth===7&&i.naturalHeight===13})()'));
  const guard=(await list()).find(i=>i.kind==='recovery');
  assert.equal(JSON.parse(fs.readFileSync(path.join(archive,guard.id,'data','records.json'))).optodeck,changed);
  console.log('PASS per-version backup, manual backup, native cancel, corrupt restore refused, safety copy, actual record/curve/image recovery');
}

async function web(){
  const requests=[];
  const latest='1.10.0';
  let scenario='current';
  const server=http.createServer((req,res)=>{
    const url = new URL(req.url,'http://localhost');
    const file = url.pathname.slice('/OptoDeck/'.length) || 'index.html';
    if (!files.includes(file)) return res.writeHead(404).end();
    const check=url.searchParams.has('check');
    if(check){
      requests.push([req.method, [...url.searchParams.keys()],req.headers.referer,req.headers.cookie]);
      if(scenario==='offline')return res.writeHead(503).end();
    }
    const types={'.js':'text/javascript','.css':'text/css','.html':'text/html'};
    res.setHeader('content-type',types[path.extname(file)] || 'image/jpeg');
    res.setHeader('cache-control','max-age=3600');
    let data=fs.readFileSync(path.join(output,file));
    if(file==='index.html'){
      if(check && scenario==='invalid')return res.end('<html>maintenance</html>');
      if(scenario==='update')data=data.toString().replaceAll(version,latest);
      if(scenario==='older')data=data.toString().replaceAll(version,previous);
    }
    res.end(data);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  await app.whenReady();
  const address='http://127.0.0.1:'+server.address().port+'/OptoDeck/';
  win=new BrowserWindow({show:false,width:1300,height:850,webPreferences:{sandbox:true,partition:'isolated-web',offscreen:process.argv.includes('--preview')}});
  await win.loadURL(address+'?private=test#overview');
  await ready();
  const seed=await run('(async()=>{const curve=await OptoDeck.media.saveCurvePoints([[1,5],[2,8]]);'+
    'OptoDeck.store.user.batches.push({id:"test",date:"2026-01-01"});'+
    'OptoDeck.store.user.samples.push({batch:"test",id:"demo1",m:{},curves:{xrd:curve}});'+
    'OptoDeck.store.save();document.cookie="synthetic=1";return localStorage.getItem("optodeck.user.v1")})()');
  assert(await run('document.querySelector("#maintenanceBtn").innerText.includes("检查更新")'));
  await click('#maintenanceBtn');
  const status=text=>until(q('[data-status]')+'?.innerText.includes('+JSON.stringify(text)+')');
  await status('已是');
  for(const [state,expect] of [['offline','无法确认'],['invalid','无法确认'],['older','保留当前'],['update',latest]]){
    scenario=state;
    await click('[data-check]');
    await status(expect);
    assert.equal(await run(q('[data-apply]')+'.hidden'),scenario!=='update');
  }
  assert.equal(requests.length,5);
  for(const item of requests)assert.deepEqual(item,['GET',['check'],undefined,undefined]);
  await preview('web-update');
  await click('[data-apply]');
  await click('.alert:not(.closing) .a-actions button:first-child');
  await wait(300);
  assert.equal(await run('localStorage.getItem("optodeck.user.v1")'),seed);
  assert.equal(win.webContents.getURL(),address+'?private=test#overview');
  await click('[data-apply]');
  const loaded=once(win.webContents,'did-finish-load');
  await click('.alert:not(.closing) .a-actions button:last-child');
  await loaded;
  await ready();
  assert.equal(win.webContents.getURL(),address+'index.html#overview');
  assert.equal(await run('document.querySelector("meta[name=optodeck-version]").content'),latest);
  assert.equal(await run('localStorage.getItem("optodeck.user.v1")'),seed);
  assert.deepEqual(await run('OptoDeck.media.getCurve(OptoDeck.store.user.samples[0].curves.xrd.storageKey)'),[[1,5],[2,8]]);
  win.setSize(420,820);
  await wait(300);
  await click('#tabMore');
  await run('[...document.querySelectorAll(".menu-item")].find(b=>b.textContent.includes("检查更新")).click()');
  await status('已是');
  assert(await run('document.querySelector(".sheet").getBoundingClientRect().width<=innerWidth'));
  await preview('web-update-mobile');
  server.close();
  console.log('PASS web current/older/newer/invalid/unavailable, cancel and same-site update, no cookies or referrer, mobile menu and localStorage/IndexedDB retention');
}

(mode==='web'?web():desktop()).then(()=>{
  clearTimeout(limit);
  app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
