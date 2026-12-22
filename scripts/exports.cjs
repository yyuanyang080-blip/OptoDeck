// Run with Electron. Exercise the actual desktop UI, preload and disk writes.
// Only the native file picker and Explorer are substituted.
const { app, dialog, shell, nativeImage } = require('electron');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'optodeck-exports-'));
for (const key of ['appData', 'userData', 'sessionData', 'downloads', 'temp']) {
  const dir = path.join(tmp, key);
  fs.mkdirSync(dir);
  app.setPath(key, dir);
}
app.disableHardwareAcceleration();
const folder = app.getPath('downloads');
console.log('Isolated exports:', folder);
const errors = [], files = [];
let reveal, next = 'save';
shell.showItemInFolder = file => { reveal = file; };
dialog.showSaveDialog = async (_, opts) => {
  assert.equal(path.dirname(opts.defaultPath), folder);
  const mode = next;
  next = 'save';
  if (mode === 'cancel') return { canceled: true };
  const parent = mode === 'fail' ? path.join(folder, 'missing') : folder;
  const filePath = path.join(parent, (files.length + 1) + '_' + path.basename(opts.defaultPath));
  if (mode === 'save') files.push(filePath);
  return { canceled: false, filePath };
};
app.on('browser-window-created', (_, win) => {
  win.show = () => {};
  win.webContents.setBackgroundThrottling(false);
  win.webContents.on('console-message', e => {
    if (e.level === 'error') errors.push(e.message);
  });
});
const first = once(app, 'browser-window-created');
const root = process.argv.includes('--built') ? '../dist/win-unpacked/resources/app.asar' : '..';
require(path.resolve(__dirname, root, 'electron/main.js'));
for (const key of ['appData', 'userData', 'sessionData', 'downloads', 'temp']) {
  assert.equal(app.getPath(key), path.join(tmp, key));
}

const delay = ms => new Promise(r => setTimeout(r, ms));
const limit = setTimeout(() => { console.error('Export tests timed out'); app.exit(1); }, 90000);
(async () => {
  const [, win] = await first;
  const wc = win.webContents;
  await once(wc, 'did-finish-load');
  const run = code => wc.executeJavaScript(code);
  const q = s => 'document.querySelector(' + JSON.stringify(s) + ')';
  const click = async s => { await run(q(s) + '.click()'); await delay(100); };
  const nav = route => click('#sideNav [data-route=' + route + ']');
  const read = s => run(q(s) + '.innerText');
  const set = (s, val) => run('(()=>{const el=' + q(s) + ';el.value=' + JSON.stringify(val) + ';el.dispatchEvent(new Event("input",{bubbles:true}))})()');
  const pick = async (field, label) => {
    await run(q(field + ' button') + '.click();[...document.querySelectorAll(".menu-item")].find(b=>b.textContent.trim().startsWith(' + JSON.stringify(label) + ')).click()');
    await delay(160);
  };
  const waitFor = async (test, label) => {
    for (let i = 0; i < 150; i++) {
      if (await test()) return;
      await delay(50);
    }
    throw new Error(label + ': ' + await read('body').then(t => t.slice(-200)));
  };
  const save = async (selector, suffix) => {
    const n = files.length;
    await click(selector);
    await waitFor(() => files[n] && fs.existsSync(files[n]) && fs.statSync(files[n]).size > 4, suffix);
    const file = files[n];
    assert(file.endsWith(suffix), file);
    await waitFor(async () => (await read('.island')).includes(path.basename(file)), 'save feedback');
    const bytes = fs.readFileSync(file);
    if (suffix.endsWith('.png')) assert(!nativeImage.createFromBuffer(bytes).isEmpty());
    if (suffix.endsWith('.pdf')) assert.equal(bytes.toString('ascii', 0, 5), '%PDF-');
    if (suffix.endsWith('.csv')) assert(bytes.toString('utf8').trim().split('\n').length > 1);
    return bytes.toString('utf8');
  };
  const noRecords = () => run('OptoDeck.store.user.samples.length === 0 && OptoDeck.store.user.batches.length === 0');
  assert(await noRecords());
  const legacy = JSON.stringify({sampleId: 'STALE', physW: 20, physH: 20, deviceName: 'legacy'});
  const key = 'optodeck.mapping.reportMeta';
  await run('localStorage.setItem("' + key + '",' + JSON.stringify(legacy) + ')');
  const loaded = once(wc, 'did-finish-load');
  wc.reload();
  await loaded;

  const summary = '[data-action=export-cmp-csv]';
  const svg = '[data-target="#cmpChartCond"][data-exp=svg]';
  const png = '[data-target="#cmpChartCond"][data-exp=png]';
  const csv = '器件性能汇总.csv';
  await nav('compare');
  await pick('#cmpBatchSlot', 'OPTO-2603');
  await click('[data-cond=Annealed]');
  assert.match(await read('#cmpBody'), /4\s*个样品参与统计/);
  const table = await save(summary, csv);
  assert.match(table, /Control,2,1\.0640,/);
  assert.match(table, /Passivated,2,1\.1835,/);
  assert(!table.includes('Annealed'));
  assert.match(table, /合成示例,OPTO-2603,反向,AM 1\.5G/);
  assert.match(await save(svg, '.svg'), /n = 2/);
  await save(png, '.png');
  await nav('export');
  assert.equal(await save('[data-csv=summary]', csv), table);
  const detail = await save('[data-csv=metric]', '.csv');
  assert.equal(detail.trim().split('\n').length, 5);
  assert.equal(detail.split('OPTO-2603').length, 5);
  await nav('compare');
  await pick('#cmpBatchSlot', '全部批次');
  const all = await save(summary, csv);
  assert.match(all, /Control,4,1\.0595,/);
  await nav('export');
  assert.equal(await save('[data-csv=summary]', csv), all);
  console.log('PASS 1: filtered and all-batch summaries, metric detail, chart and provenance');

  await nav('compare');
  await pick('#cmpBatchSlot', 'OPTO-2603');
  await pick('#cmpScanSlot', '正向');
  const n = files.length;
  assert.match(await read('#cmpBody'), /0\s*个样品参与统计/);
  for (const s of [summary, png, svg]) {
    assert(await run(q(s) + '.disabled'));
    await click(s);
  }
  await run('OptoDeck.charts.export(document.querySelector("#cmpChartCond"),"empty","png")');
  await run('OptoDeck.downloadCsv("empty.csv",[["title"]])');
  await nav('export');
  for (const s of ['[data-csv=summary]', '[data-csv=metric]', '[data-exp=svg]', '[data-exp=png]']) {
    assert(await run(q(s) + '.disabled'));
  }
  assert.match(await read('#view'), /0\s*个样品/);
  await nav('compare');
  await pick('#cmpScanSlot', '反向');
  next = 'cancel';
  await click(summary);
  await waitFor(async () => (await read('.island')).includes('已取消保存'), 'cancel');
  next = 'fail';
  await click(summary);
  await waitFor(async () => (await read('.island')).includes('重新保存'), 'failure');
  assert.match(await read('.island'), /目标目录不存在/);
  assert.equal(n, files.length);
  assert.equal(await save('.is-action', csv), table);
  await click('.is-action');
  assert.equal(reveal, files.at(-1));
  console.log('PASS 3: empty charts/CSV blocked, valid PNG/SVG, canceled, failed, retry, reveal');

  await nav('mapping');
  const loadImage = name => run('(' + (async name => {
    const c = document.createElement('canvas');
    c.width = 320; c.height = 240;
    const g = c.getContext('2d');
    g.fillStyle = '#888'; g.fillRect(0, 0, 320, 240);
    g.fillStyle = '#222'; g.fillRect(175, 90, 32, 40);
    const blob = await new Promise(r => c.toBlob(r));
    await OptoDeck.mapping.loadFile(new File([blob], name, {type:'image/png'}));
  }).toString() + ')(' + JSON.stringify(name) + ')');
  const sample = () => run(q('#rmSample') + '.value');
  await loadImage('QA-A.png');
  assert.equal(await sample(), 'QA-A');
  assert.match(await read('#mkMaxMm'), /未标定/);
  await click('#view details summary');
  assert.match(await read('#view details'), /A级/);
  const matrix = Array.from({length:16}, (_,i) => Array.from({length:22}, (_,j) => Math.round(99*Math.exp(-((i-6)**2+(j-8)**2)/14))+1).join(',')).join('\n');
  const mode = name => click('#mapWorkModeSlot [data-value=' + name + ']');
  const exp = k => '[data-map-exp=' + k + ']';
  await mode('spectral');
  await run('OptoDeck.mapping.loadFile(new File([' + JSON.stringify(matrix) + '],"QA-B.csv",{type:"text/csv"}))');
  assert.equal(await sample(), 'QA-B');
  await mode('defect');
  assert.equal(await sample(), 'QA-A');
  assert.match(await save(exp('csv'), 'QA-A-defects.csv'), /,1280,,/);
  await save(exp('pseudo'), 'QA-A-pseudocolor.png');
  await save(exp('pdf'), 'QA-A-Defect-Report.pdf');
  await set('#rmSample', 'Manual-A');
  await set('#rmW', '20');
  assert.match(await read('#mkMaxMm'), /未标定/);
  await set('#rmH', '20');
  await waitFor(async () => (await read('#mkMaxMm')).includes('6.67'), 'manual calibration');
  await mode('spectral');
  assert.equal(await sample(), 'QA-B');
  await save(exp('pdf'), 'QA-B-Spectral-Report.pdf');
  await save(exp('specCsv'), 'QA-B-spectral-slices.csv');
  await save(exp('specPng'), '.png');
  assert.match(path.basename(files.at(-1)), /_QA-B-/);
  await set('#rmSample', 'Manual-B');
  for (let i = 0; i < 2; i++) {
    await mode('defect');
    assert.equal(await sample(), 'Manual-A');
    await mode('spectral');
    assert.equal(await sample(), 'Manual-B');
  }
  await mode('defect');
  assert.match(await save(exp('csv'), 'Manual-A-defects.csv'), /,1280,6\.6667,/);
  await save(exp('pdf'), 'Manual-A-Defect-Report.pdf');
  await loadImage('QA-C.png');
  assert.equal(await sample(), 'QA-C');
  assert.match(await read('#mkMaxMm'), /未标定/);
  assert.equal(await run('localStorage.getItem("' + key + '")'), legacy);
  assert(await noRecords());
  assert.deepEqual(errors, []);
  console.log('PASS 2: A/B files, independent manual IDs, PNG/CSV/PDF, calibration, legacy record preserved');
  await require('./condition-axis.cjs')({win, wc, run, click, nav, save, files, delay, folder});
  assert.deepEqual(errors, []);
  clearTimeout(limit);
  app.exit(0);
})().catch(err => { console.error(err, errors); app.exit(1); });
