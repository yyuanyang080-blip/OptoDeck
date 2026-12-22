// Only synthetic data in an isolated Chromium profile. Run with Electron.
const { app, BrowserWindow } = require('electron');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const http = require('node:http');
const { files, output, checkWeb } = require('./web.cjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'optodeck-test-'));
const legacy = path.join(tmp, 'pvsk-lab-workbench');
fs.mkdirSync(path.join(legacy, 'media'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'OptoDeck-local.json'), JSON.stringify({
  fields: [{key:'testA',name:'Alpha',unit:'K'},{key:'testB',name:'Beta',unit:'K'}],
}));
app.setPath('appData', tmp);
app.setPath('userData', tmp);
app.setPath('sessionData', legacy);
app.disableHardwareAcceleration();
const errors = [];
app.on('browser-window-created', (_, win) => {
  win.show = () => {};
  win.webContents.on('console-message', details => {
    if (details.level === 'error') errors.push(details.message);
  });
});
const limit = setTimeout(() => { console.error('Test timeout'); app.exit(1); }, 45000);
const first = once(app, 'browser-window-created');
const root = process.argv.includes('--built')
  ? path.resolve(__dirname, '../dist/win-unpacked/resources/app.asar')
  : path.resolve(__dirname, '..');
require(path.join(root, 'electron/main.js'));
assert.equal(app.getPath('userData'), legacy);

async function test(win, prefix) {
  const wc = win.webContents;
  const run = script => wc.executeJavaScript(script);
  const key = prefix + '.user.v1';
  const other = prefix === 'pvsk-lab' ? 'optodeck.user.v1' : 'pvsk-lab.user.v1';
  assert.equal(await run('OptoDeck.storagePrefix'), prefix);
  assert.equal(await run('document.querySelectorAll("#sideNav [data-route=compare]").length > 0 || document.querySelector("#sideNav").innerText.includes("条件对比")'), true);
  assert.equal(await run('OptoDeck.store.user.samples.length'), 0);
  const curve = await run('(async () => (await OptoDeck.media.saveCurvePoints([[1,2],[3,4]])).storageKey)()');
  if (prefix === 'pvsk-lab') {
    assert(fs.existsSync(path.join(legacy, 'media', curve)));
    assert.equal(await run('OptoDeck.media.getUrlFast(' + JSON.stringify(curve) + ')'), 'app://pvsk-lab/__media__/' + curve);
  } else {
    assert(!fs.existsSync(path.join(legacy, 'media', curve)));
    assert(await run('indexedDB.databases().then(d => d.some(x => x.name === "optodeck-media-v1"))'));
  }
  const item = prefix === 'pvsk-lab' ? { id:'test', testA:0, testB:42 }
    : { id:'test', params:[{name:'Alpha', value:0}, {name:'Beta', value:42}] };
  await run('localStorage.setItem("'+key+'",JSON.stringify({samples:['+JSON.stringify(item)+']}));localStorage.setItem("'+prefix+'.demo","1")');
  const loaded = once(wc, 'did-finish-load');
  wc.reload();
  await loaded;
  assert.deepEqual(await run('OptoDeck.samplePrepParams(OptoDeck.store.user.samples[0]).map(p=>p.numValue)'), [0,42]);
  assert.deepEqual(await run('OptoDeck.media.getCurve(' + JSON.stringify(curve) + ')'), [[1,2],[3,4]]);
  assert(await run('OptoDeck.store.save()'));
  assert.equal(await run('localStorage.getItem("' + other + '")'), null);
  await run('new Promise(resolve=>{window.addEventListener("hashchange",()=>resolve(true),{once:true});location.hash="compare"})');
  assert(await run('document.querySelector("#view").innerText.includes("条件对比")'));
  console.log('PASS ' + prefix + ': storage, legacy fields, curve reload, comparison');
  // Drive the same batch UI with two synthetic sample records in both runtimes.
  await run(`(async () => {
    const P = OptoDeck;
    const file = new File([await new Promise(r => document.createElement('canvas').toBlob(r))], 'first.png', {type:'image/png'});
    const img = await P.media.saveImageFile(file);
    P.store.user.batches = [{id:'testbatch',date:'2026-01-01'}];
    P.store.user.samples = [
      {id:'A',batch:'testbatch',m:{},files:{sem:[img,{kind:'raw',name:'original.csv'}]}},
      {id:'B',batch:'testbatch',m:{},files:{}}
    ];
    P.store.save();
    localStorage.setItem(P.storagePrefix+'.demo','0');
    location.hash='batches';
  })()`);
  async function openGallery() {
    const loaded = once(wc, 'did-finish-load');
    wc.reload();
    await loaded;
    await run('document.querySelector("[data-br-tab=sem]").click()');
  }
  await openGallery();
  async function settled() {
    for (let i = 0; i < 150; i++) {
      if (!await run('OptoDeck.store.busy')) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error('Save did not finish');
  }
  const labels = () => run('Array.from(document.querySelectorAll(".br-img-cap span"), e => e.textContent)');
  assert.deepEqual(await labels(), ['first']);
  await run(`(async () => {
    const q = s => document.querySelector(s);
    q('[data-br-edit-meth]').click();
    q('#brMethText').value='draft';
    q('[data-br-add-img]').click();
    q('#brImgSample').value='1';
    const dt = new DataTransfer();
    const blob = await new Promise(r => document.createElement('canvas').toBlob(r));
    for(const name of ['second','third']) dt.items.add(new File([blob],name+'.png',{type:'image/png'}));
    q('#brImgFiles').files=dt.files;
    q('#brImgFiles').dispatchEvent(new Event('change'));
    await Promise.resolve();
    await q('[data-commit-images]').onclick();
  })()`);
  assert.deepEqual(await labels(), ['first','second','third']);
  await run(`document.querySelector('[data-img-cols="4"]').click()`);
  assert(await run('Array.from(document.querySelectorAll(".br-img-actions")).every(e => e.scrollWidth <= e.clientWidth)'));
  if (process.argv.includes('--preview') && prefix === 'optodeck') {
    wc.setBackgroundThrottling(false);
    await wc.insertCSS('* { animation:none!important;transition:none!important;scroll-behavior:auto!important }');
    await run('document.querySelector(".br-gallery").scrollIntoView({block:"center",behavior:"instant"})');
    await new Promise(resolve => setTimeout(resolve, 650));
    fs.writeFileSync(path.join(__dirname, '../dist/gallery-test.png'), (await wc.capturePage()).toPNG());
  }
  assert.equal(await run('document.querySelector("#brMethText").value'), 'draft');
  await run('document.querySelector("[data-br-save]").click()');
  await settled();
  await run(`document.querySelector('[data-move="1"]').click()`);
  await settled();
  assert.deepEqual(await labels(), ['second','first','third']);
  await run(`(() => {
    const cards=document.querySelectorAll('[data-br-lb]');
    const dt = new DataTransfer();
    cards[2].dispatchEvent(new DragEvent('dragstart',{dataTransfer:dt}));
    cards[0].dispatchEvent(new DragEvent('drop',{dataTransfer:dt}));
  })()`);
  await settled();
  await openGallery();
  assert.deepEqual(await labels(), ['third','second','first']);
  await run(`(async () => {
    const imgs = [...document.querySelectorAll('.br-img-thumb img')];
    for (let i=0; i<60 && imgs.some(img => !img.src); i++) await new Promise(r => setTimeout(r, 30));
    await Promise.all(imgs.map(img => img.decode()));
    imgs[0].parentElement.click();
  })()`);
  assert(await run('document.querySelector(".lightbox").innerText.includes("third")'));
  await run('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))');
  assert.equal(await run('OptoDeck.store.user.batches[0].results.analyses.sem.text'), 'draft');
  assert(await run(`(() => {
    const P = OptoDeck;
    const download = P.download;
    let md;
    P.download = (_,text) => { md=text; };
    P.results.exportBatchReport(P.store.user.batches[0],P.store.user.samples);
    P.download = download;
    return md.includes('1. B · third') && md.includes('3. A · first');
  })()`));
  const remove = (confirm, fail = false) => run(`(async () => {
    const P = OptoDeck;
    const save = P.store.save;
    if (${fail}) P.store.save = () => false;
    const done=document.querySelector('[data-remove-img]').onclick();
    document.querySelector('.alert:not(.closing) .a-actions').children[${Number(confirm)}].click();
    await done;
    P.store.save = save;
  })()`);
  await remove(false);
  await remove(true, true);
  assert.deepEqual(await labels(), ['third','second','first']);
  await remove(true);
  await openGallery();
  assert.deepEqual(await labels(), ['second','first']);
  await remove(true);
  await remove(true);
  await openGallery();
  assert.deepEqual(await labels(), []);
  assert(await run('!!document.querySelector("[data-br-add-img]")'));
  assert.equal(await run('OptoDeck.store.user.samples[0].files.sem[0].name'), 'original.csv');
  await run(`(async () => {
    document.querySelector('[data-br-add-img]').click();
    const sheet = document.querySelector('.sheet:not(.closing)');
    sheet.querySelector('select').value = '0';
    const dt = new DataTransfer();
    const blob = await new Promise(r => document.createElement('canvas').toBlob(r));
    dt.items.add(new File([blob], 'replacement.png', {type:'image/png'}));
    sheet.querySelector('#brImgDrop').dispatchEvent(new DragEvent('drop',{dataTransfer:dt}));
    await Promise.resolve();
    await sheet.querySelector('[data-commit-images]').onclick();
  })()`);
  await openGallery();
  assert.deepEqual(await labels(), ['replacement']);
  console.log('PASS ' + prefix + ': multi-add, draft retention, move, drag, reload, report, cancel, rollback, delete, empty gallery');
}

(async () => {
  const [, desktop] = await first;
  await once(desktop.webContents, 'did-finish-load');
  assert.equal(desktop.webContents.getURL(), 'app://pvsk-lab/index.html');
  await test(desktop, 'pvsk-lab');
  checkWeb();
  const server = http.createServer((req, res) => {
    const name = req.url.split('?')[0].slice(1);
    if (!files.includes(name)) return res.writeHead(404).end();
    const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
    res.setHeader('Content-Type', mime[path.extname(name)] || 'application/octet-stream');
    res.end(fs.readFileSync(path.join(output, name)));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const preview = process.argv.includes('--preview');
  const web = new BrowserWindow({ show:false, width:1400, height:900, webPreferences:{partition:'test-web', sandbox:true, offscreen:preview} });
  await web.loadURL('http://127.0.0.1:' + server.address().port + '/index.html');
  await test(web, 'optodeck');
  server.close();
  assert.deepEqual(errors, []);
  clearTimeout(limit);
  app.exit(0);
})().catch(err => { console.error(err); app.exit(1); });
