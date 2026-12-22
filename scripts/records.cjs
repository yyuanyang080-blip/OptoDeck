// Run via node. Each Electron invocation below uses a dedicated synthetic profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { once } = require('node:events');
const { execFileSync } = require('node:child_process');
const built = process.argv.includes('--built');
const root = path.resolve(__dirname, built ? '../dist/win-unpacked/resources/app.asar' : '..');

if (!process.versions.electron) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'optodeck-regression-'));
  const run = (mode, name) => execFileSync(require('electron'), [
    __filename, tmp, mode, name, ...(built ? ['--built'] : []),
  ], { stdio: 'inherit', windowsHide: true, timeout: 40000 });
  for (const name of ['public', 'legacy', 'dual', 'folders']) {
    run('seed', name);
    run('check', name);
  }
  return;
}

const { app, BrowserWindow, dialog, protocol, session } = require('electron');
const [tmp, mode, name] = process.argv.slice(2);
assert.equal(path.dirname(tmp), path.resolve(os.tmpdir()));
assert(path.basename(tmp).startsWith('optodeck-regression-'));
const base = path.join(tmp, name);
const primary = path.join(base, 'OptoDeck');
const legacy = path.join(base, 'pvsk-lab-workbench');
const target = ['legacy','folders'].includes(name) ? legacy : primary;
const origin = name === 'public' ? 'optodeck' : 'pvsk-lab';
const active = mode === 'seed' ? target : primary;
for (const [key, dir] of Object.entries({ appData:base, userData:active, sessionData:active,
  temp:path.join(base,'tmp'), downloads:path.join(base,'downloads') })) {
  fs.mkdirSync(dir, {recursive:true});
  app.setPath(key, dir);
}
app.disableHardwareAcceleration();
app.on('browser-window-created', (_, win) => {
  win.show = () => {};
  win.webContents.setBackgroundThrottling(false);
});
dialog.showErrorBox = (title, message) => { console.error(title, message); app.exit(1); };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function seed() {
  protocol.registerSchemesAsPrivileged([{scheme:'app', privileges:{standard:true,secure:true}}]);
  await app.whenReady();
  protocol.handle('app', () => new Response('<!doctype html><title>Test</title>',{headers:{'content-type':'text/html'}}));
  const w = new BrowserWindow({show:false,webPreferences:{sandbox:true}});
  const media = path.join(target,'media');
  fs.mkdirSync(media);
  if (name === 'folders') fs.mkdirSync(path.join(primary,'media'), {recursive:true});
  for (const host of name === 'dual' ? ['optodeck','pvsk-lab'] : [origin]) {
    await w.loadURL('app://' + host + '/index.html');
    fs.writeFileSync(path.join(media,'c_test.json'), JSON.stringify({pts:[[1,2],[2,7],[3,2]]}));
    await w.webContents.executeJavaScript('('+ (() => {
      const prefix = location.hostname;
      const record = { batches:[{id:'B',date:'2026-01-01'}], samples:[
        {id:'X',batch:'B',cond:prefix,m:{xrdPeak:14.1},curves:{xrd:{storageKey:'c_test.json'}}},
        {id:'Y',batch:'B',cond:'control',m:{}}
      ] };
      localStorage.setItem(prefix+'.user.v1',JSON.stringify(record));
      localStorage.setItem(prefix+'.demo','0');
    }).toString()+')()');
  }
  session.defaultSession.flushStorageData();
  await pause(250);
}

async function check() {
  const first = once(app, 'browser-window-created');
  let selections = 0;
  dialog.showMessageBox = async options => {
    selections++;
    const response = options.buttons.indexOf(name === 'folders' ? target : origin);
    assert(response >= 0);
    return { response };
  };
  require(path.join(root,'electron/main.js'));
  const [, w] = await first;
  const wc = w.webContents;
  await once(wc,'did-finish-load');
  const run = code => wc.executeJavaScript(code);
  const execute = fn => run('('+fn.toString()+')()');
  const reload = async () => {
    const loaded = once(wc,'did-finish-load');
    wc.reload();
    await loaded;
    await pause(350);
  };
  assert.equal(selections, ['dual','folders'].includes(name) ? 1 : 0);
  assert.equal(wc.getURL(), 'app://'+origin+'/index.html');
  assert.equal(await run('OptoDeck.store.user.samples[0].cond'), origin);
  assert.deepEqual(await run('OptoDeck.media.getCurve("c_test.json")'),[[1,2],[2,7],[3,2]]);
  assert.equal(wc.getLastWebPreferences().sandbox, true);
  console.log('PASS profile:',name,'origin, metadata, attachment, sandbox');
  if (name !== 'public') return;
  const snapshot = await run('localStorage.getItem("optodeck.user.v1")');
  const snapshotCheck = async () => {
    assert.equal(await run('localStorage.getItem("optodeck.user.v1")'),snapshot);
    assert.deepEqual(await run('OptoDeck.store.user.samples.map(s=>s.id)'),['X','Y']);
    assert.equal(await run('OptoDeck.store.user.samples[0].m.xrdPeak'),14.1);
    assert.deepEqual(fs.readdirSync(path.join(target,'media')),['c_test.json']);
  };
  const busy = async () => {
    for (let n=0;n<100;n++) {
      if (await run('!OptoDeck.store.busy')) break;
      await pause(50);
    }
    await pause(380);
  };
  const click = async selector => { await run('document.querySelector('+JSON.stringify(selector)+').click()'); await busy(); };
  const open = async () => {
    await click('tr[data-sample="X"]');
    await click('[data-action="edit-sample"]');
  };
  const submit = () => click('.sheet:not(.closing) [data-ok]');
  await run('location.hash="batches"');
  await pause(400);
  await click('#addSampleTopBtn');
  await run('document.querySelector("#fId").value="X"');
  await submit();
  assert(await run('!!document.querySelector(".sheet:not(.closing)")'));
  await snapshotCheck();
  await click('.sheet [data-x]');
  await open();
  await run('document.querySelector("#fId").value="Y"');
  await submit();
  await snapshotCheck();
  assert(await run('!!document.querySelector(".sheet:not(.closing)")'));
  await run('document.querySelector("#fId").value="X"');
  await click('[data-pick-meth="xrd"]');
  await execute(()=>{
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if (key==='optodeck.user.v1') throw new DOMException('synthetic quota','QuotaExceededError');
      return write.call(this,key,value);
    };
  });
  await submit();
  assert(await run('!!document.querySelector(".sheet:not(.closing)")'));
  assert.match(await run('document.querySelector(".island").textContent'),/本地保存失败/);
  await snapshotCheck();
  assert.equal(await execute(()=>OptoDeck.store.change(async (user, edit, media)=>{
    const draft=edit(user.samples[0]);
    draft.curves.xrd=await media.saveCurvePoints([[1,1],[2,1]]);
  })),false);
  await snapshotCheck();
  assert.equal(await execute(()=>OptoDeck.store.change(async (user, edit, media)=>{
    await media.saveRawFile(new File(['test'],'test.csv'));
    throw new Error('simulated second attachment failure');
  })),false);
  await snapshotCheck();
  await reload();
  assert.deepEqual(await run('OptoDeck.media.getCurve("c_test.json")'),[[1,2],[2,7],[3,2]]);
  await click('#addSampleTopBtn');
  await run('document.querySelector("#fId").value="X";document.querySelector("#fBatch").value="C"');
  await submit();
  assert.equal(await run('OptoDeck.store.user.samples.filter(s=>s.id==="X").length'),2);
  assert(await execute(()=>OptoDeck.store.change((user,edit)=>{
    edit(user.samples[1]).curves=structuredClone(user.samples[0].curves);
  })));
  for (const index of [0,1]) {
    assert(await run('OptoDeck.store.change((user,edit)=>OptoDeck.removeMethod(edit(user.samples['+index+']),OptoDeck.methodById("xrd")))'));
    assert.equal(fs.existsSync(path.join(target,'media','c_test.json')),index===0);
  }
  console.log('PASS duplicate add, rename, cross-batch, rollback, staged cleanup and shared references');
  await tabs();
}

async function tabs() {
  const {files, output}=require('./web.cjs');
  const server=require('node:http').createServer((req,res)=>{
    const name=req.url.split('?')[0].slice('/OptoDeck/'.length)||'index.html';
    if (!files.includes(name)) return res.writeHead(404).end();
    const types={'.js':'text/javascript','.css':'text/css','.html':'text/html'};
    res.setHeader('Content-Type',types[path.extname(name)]||'application/octet-stream');
    res.end(fs.readFileSync(path.join(output,name)));
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+'/OptoDeck/';
  const page=async()=>{
    const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,partition:'tabs'}});
    await win.loadURL(url);
    return code=>win.webContents.executeJavaScript(code);
  };
  const a=await page(), b=await page();
  const insert=id=>'OptoDeck.store.change(user=>user.samples.push({id:"'+id+'"}))';
  assert.equal(await a(insert('A')),true);
  assert.equal(await b(insert('B')),false);
  assert.deepEqual(await b('OptoDeck.store.user.samples'),[]);
  assert.deepEqual(await b('JSON.parse(localStorage.getItem("optodeck.user.v1")).samples'),[{id:'A'}]);
  const c=await page(),d=await page();
  assert.deepEqual((await Promise.all([c(insert('C')),d(insert('D'))])).sort(),[false,true]);
  assert.equal(await a('JSON.parse(localStorage.getItem("optodeck.user.v1")).samples.length'),2);
  await a('localStorage.setItem("optodeck.user.v1","incomplete")');
  const e=await page();
  assert.equal(await e(insert('E')),false);
  assert.equal(await e('localStorage.getItem("optodeck.user.v1")'),'incomplete');
  server.close();
  console.log('PASS stale and concurrent tabs, unreadable storage protected');
}

(mode === 'seed' ? seed() : check()).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1)});
