// Called only from the disposable desktop profile in exports.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');

// Run inside Chromium. Check the text geometry after rotation, including the
// first/last group, and decode the actual exported bitmap independently.
async function inspectAxis(selector, source, png) {
  const host = document.createElement('div');
  let svg;
  if (source) {
    host.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden';
    document.body.appendChild(host);
    const root = host.attachShadow({mode:'open'});
    svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
    root.appendChild(svg);
  } else svg = document.querySelector(selector + ' > svg');
  try {
    const frame = svg.getBoundingClientRect();
    const bounds = node => {
      const r = node.getBoundingClientRect();
      return { x: r.left-frame.left, y: r.top-frame.top, w:r.width, h:r.height };
    };
    const nodes = [...svg.querySelectorAll('g')].filter(g => g.querySelector(':scope > text'));
    const counts = [...svg.querySelectorAll('text')].filter(t => t.textContent.startsWith('n = '));
    const boxes = nodes.map(g => {
      const runs = [...g.querySelectorAll('text')].map(bounds);
      const x = Math.min(...runs.map(t=>t.x)), y = Math.min(...runs.map(t=>t.y));
      return {x, y, w:Math.max(...runs.map(t=>t.x+t.w))-x, h:Math.max(...runs.map(t=>t.y+t.h))-y};
    }).concat(counts.map(bounds));
    const faults = [];
    const dots = [...svg.querySelectorAll('circle')];
    const expected = counts.reduce((n,t) => n + Number(t.textContent.slice(4)), 0);
    if (!expected || dots.length !== expected) faults.push('sample point count');
    if ([...svg.querySelectorAll('g rect, g line')].some(node =>
          node.localName === 'rect' || node.getAttribute('y1') !== node.getAttribute('y2'))) {
      faults.push('mean marker or error bar');
    }
    if (!source && /均值|平均值|±|SD/.test(svg.closest('.cond-card').innerText)) faults.push('mean legend');
    for (const [i,b] of boxes.entries()) {
      if (b.w <= 0 || b.h <= 0 || b.x < 0 || b.x+b.w > frame.width || b.y < 0 || b.y+b.h > frame.height) faults.push('clipped '+i);
      for (const a of boxes.slice(0,i)) {
        if (a.x < b.x+b.w && b.x < a.x+a.w && a.y < b.y+b.h && b.y < a.y+a.h) faults.push('overlap '+i);
      }
    }
    // Pixel checks include all groups even if only part of the chart was visible.
    if (png) {
      const img = new Image();
      img.src = 'data:image/png;base64,' + png;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width; canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img,0,0);
      if (canvas.width !== frame.width*3 || canvas.height !== frame.height*3) faults.push('PNG dimensions');
      function ink(x,y,w,h) {
        const pixels = ctx.getImageData(x,y,w,h).data;
        return pixels.some((v,i) => i%4 !== 3 && v < 220);
      }
      for (const dot of dots) {
        const x = dot.cx.baseVal.value * 3, y = dot.cy.baseVal.value * 3;
        if (!ink(x-2, y-2, 4, 4)) faults.push('missing raster sample');
      }
      for (const [i,b] of boxes.entries()) {
        if (!ink(b.x*3,b.y*3,b.w*3,b.h*3)) faults.push('missing raster label '+i);
      }
      if (ink(0,0,3,img.height) || ink(img.width-3,0,3,img.height) || ink(0,img.height-3,img.width,3)) faults.push('edge ink');
    }
    return { faults, width: frame.width, labels: nodes.map(n=>n.textContent), counts: counts.map(t=>t.textContent) };
  } finally { host.remove(); }
}

module.exports = async ({win, wc, run, click, nav, save, files, delay, folder}) => {
  const select = async (s,v) => {
    await run('(()=>{const el=document.querySelector('+JSON.stringify(s)+');el.value='+JSON.stringify(v)+';el.dispatchEvent(new Event("change",{bubbles:true}))})()');
    await delay(80);
  };
  const normalize = v => v.replace(/\s/g,'');
  const inspect = async (selector, labels, source, png) => {
    const data = await run('('+inspectAxis.toString()+')(...'+JSON.stringify([selector,source,png])+')');
    assert.deepEqual(data.faults, []);
    assert.deepEqual(data.labels.map(normalize).sort(), labels.map(normalize).sort());
    assert.equal(data.counts.length, labels.length);
    return data.width;
  };
  const checkFiles = async (selector, labels) => {
    const tools = '[data-target="' + selector + '"]';
    const svg = await save(tools+'[data-exp=svg]', '.svg');
    await save(tools+'[data-exp=png]', '.png');
    const png = fs.readFileSync(files.at(-1)).toString('base64');
    return inspect(selector, labels, svg, png);
  };
  const cmp = '#cmpChartCond', exp = '#expChartCond', zoom = '#zoomChartCond';
  for (const count of [3,6,10,18,32]) {
    win.setContentSize(count === 10 ? 1920 : count === 18 ? 820 : 1380, 880);
    const samples = Array.from({length:count}, (_,i) => ({
      id: 'TEST-'+String(i+1).padStart(2,'0'), batch:'TEST',
      cond: count === 3 ? 'G'+i : '12%Ax, 8%By, '+(i/3).toFixed(1)+'%Test, '+(i%2 ? '条件甲':'条件乙'),
      m: { xrdPeak:14.2+i/100 },
    }));
    if (count===18) samples[0].cond='无分隔符长名称'+ 'LongName0123456789'.repeat(3);
    const labels = samples.map(s=>s.cond);
    if (count===6) samples.push({...samples[0],id:'Extra',m:{xrdPeak:14.99}});
    const fixture = JSON.stringify({batches:[{id:'TEST',date:'2026-01-01'}],samples});
    const key = await run('OptoDeck.storagePrefix') + '.user.v1';
    await run('localStorage.setItem(OptoDeck.storagePrefix+".demo","0");localStorage.setItem("'+key+'",'+JSON.stringify(fixture)+')');
    const loaded = once(wc,'did-finish-load');
    wc.reload();
    await loaded;
    await nav('compare');
    await delay(400);
    const width = await inspect(cmp, labels);
    const angle = await run('document.querySelector("#cmpChartCond").dataset.axisAngle');
    if (count===3) assert.equal(angle,'0');
    if (count===6) assert.equal(angle,'35');
    if (count===10) {
      assert.equal(angle,'45');
      assert(await run('document.querySelector("#cmpChartCond").scrollWidth <= document.querySelector("#cmpChartCond").clientWidth'));
    }
    if (count>=18) {
      assert(await run('document.querySelector("#cmpChartCond").clientWidth') < width);
      await run('document.querySelector("#cmpChartCond").scrollLeft = 240');
    }
    if (count===10 || count===18) {
      await checkFiles(cmp, labels);
      await click('[data-zoom]');
      await inspect(zoom, labels);
      assert(await run(`(() => {
        const el = document.querySelector('#zoomChartCond .condition-label');
        el.dispatchEvent(new PointerEvent('pointerenter', { clientX: 400, clientY: 300 }));
        const detail = document.querySelector('.cond-zoom .chart-tip').innerText;
        el.dispatchEvent(new PointerEvent('pointerleave'));
        return detail.includes('12%Ax') && detail.trim().endsWith('主峰 2θ · n = 1');
      })()`));
      for (const angle of ['0','30','45','60','90','auto']) {
        await select('.cond-zoom [data-label-angle]',angle);
        await inspect(zoom, labels);
        if (count===10 && angle==='90') await checkFiles(zoom, labels);
      }
      await checkFiles(zoom, labels);
      await click('.cond-zoom [data-close]');
    }
    if (count===6 || count===10) {
      await select('[data-label-mode]', 'ids');
      const ids = samples.slice(0,count).map(s=>s.id);
      if (count===6) ids[0] += ', Extra';
      await inspect(cmp, ids);
      if (count===6) await checkFiles(cmp,ids);
      await select('[data-label-mode]', 'short');
      assert(await run('document.querySelector(".condition-label").textContent.includes("Test")'));
      await select('[data-label-mode]', 'custom');
      await run('document.querySelectorAll(".cond-fields input").forEach(el=>el.value="duplicate")');
      await click('.cond-editor [type=submit]');
      assert(await run('!!document.querySelector(".cond-editor [role=alert]").textContent'));
      await run('document.querySelectorAll(".cond-fields input").forEach((el,i)=>el.value="R"+i)');
      await click('.cond-editor [type=submit]');
      await nav('export');
      const aliases = labels.map((_,i)=>'R'+i);
      await inspect(exp, aliases);
      if (count===10) await checkFiles(exp, aliases);
      await select('[data-label-mode]', 'full');
    } else await nav('export');
    await delay(220);
    await inspect(exp,labels);
    if (count>=10) await checkFiles(exp, labels);
    if (count===10 || count===18) {
      await click('[data-zoom]');
      await select('.cond-zoom [data-label-angle]','60');
      await inspect(zoom,labels);
      assert.equal(await run('document.querySelector("#zoomChartCond").dataset.axisAngle'),'60');
      await click('.cond-zoom [data-close]');
      assert.equal(await run('document.querySelector("#expChartCond").dataset.axisAngle'),'60');
      await select('[data-label-angle]','auto');
      await run('document.querySelector(".cond-card").scrollIntoView({block:"center",behavior:"instant"})');
      await run('document.querySelector(".island")?.click()');
      await delay(650);
      await wc.capturePage();
      await delay(1200);
      await wc.capturePage();
      await delay(650);
      fs.writeFileSync(path.join(path.dirname(folder),'axis-'+count+'.png'), (await wc.capturePage()).toPNG());
    }
    assert.equal(await run('localStorage.getItem("'+key+'")'), fixture);
    console.log('PASS axis: '+count+' groups, auto '+angle+' degrees, '+width+' px');
  }
};
