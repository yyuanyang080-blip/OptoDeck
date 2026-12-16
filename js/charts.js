/* OptoDeck · SVG chart engine (Swift Charts look) */
(function (P) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function text(parent, x, y, str, cls, attrs) {
    const t = el('text', Object.assign({ x, y, class: cls }, attrs || {}), parent);
    t.textContent = str;
    return t;
  }

  /* ---------- scales ---------- */
  function niceTicks(min, max, count) {
    count = count || 5;
    if (!isFinite(min) || !isFinite(max)) { min = 0; max = 1; }
    if (min === max) { const d = Math.abs(min) * 0.1 || 1; min -= d; max += d; }
    const span = max - min;
    const raw = span / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const r = raw / mag;
    const mult = r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10;
    const step = mult * mag;
    const lo = Math.floor(min / step + 1e-9) * step;
    const hi = Math.ceil(max / step - 1e-9) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step * 1e-6; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    let dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
    if (mult === 2.5 && step < 10) dec += 1;
    return { lo, hi, step, ticks, dec: Math.min(dec, 6) };
  }
  function logTicks(min, max) {
    const lo = Math.floor(Math.log10(Math.max(min, 1e-9)));
    const hi = Math.ceil(Math.log10(max));
    const ticks = [];
    for (let p = lo; p <= hi; p++) ticks.push(Math.pow(10, p));
    return { lo: Math.pow(10, lo), hi: Math.pow(10, hi), ticks };
  }
  function linear(d0, d1, r0, r1) { const k = (r1 - r0) / ((d1 - d0) || 1); return (v) => r0 + (v - d0) * k; }
  function logScale(d0, d1, r0, r1) { const a = Math.log10(d0), b = Math.log10(d1); return (v) => r0 + (Math.log10(Math.max(v, d0)) - a) * (r1 - r0) / ((b - a) || 1); }
  function fmtTick(v, dec) { return Number(v).toFixed(dec); }
  function smoothPath(pts) {
    if (pts.length < 2) return '';
    if (pts.length === 2) return `M${pts[0][0]},${pts[0][1]}L${pts[1][0]},${pts[1][1]}`;
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      const t = 0.18;
      const c1 = [p1[0] + (p2[0] - p0[0]) * t, p1[1] + (p2[1] - p0[1]) * t];
      const c2 = [p2[0] - (p3[0] - p1[0]) * t, p2[1] - (p3[1] - p1[1]) * t];
      d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return d;
  }
  function linePath(pts) { return pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(''); }

  /* ---------- tooltip ---------- */
  let tipNode = null;
  const tip = {
    show(html, cx, cy) {
      if (!tipNode) { tipNode = document.createElement('div'); tipNode.className = 'chart-tip glass'; document.body.appendChild(tipNode); }
      tipNode.innerHTML = html;
      tipNode.classList.add('on');
      const w = tipNode.offsetWidth, h = tipNode.offsetHeight;
      let x = cx + 16, y = cy - h - 12;
      if (x + w > innerWidth - 10) x = cx - w - 16;
      if (y < 10) y = cy + 18;
      tipNode.style.left = Math.max(10, x) + 'px';
      tipNode.style.top = y + 'px';
    },
    hide() { if (tipNode) tipNode.classList.remove('on'); },
  };
  const condCls = (id) => 'c-' + P.condKey(id);

  /* ---------- frame ---------- */
  function frame(container, opts, m) {
    container.innerHTML = '';
    container.classList.add('chart');
    const W = Math.max(280, Math.round(container.clientWidth || 600));
    const H = opts.height || (W < 480 ? 260 : 300);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': opts.title || '图表', xmlns: NS }, container);
    return { svg, W, H, m, iw: W - m.l - m.r, ih: H - m.t - m.b };
  }
  function yAxis(f, ys, yt, opts) {
    const g = el('g', { class: 'grid' }, f.svg);
    yt.ticks.forEach((t) => {
      const y = ys(t);
      el('line', { x1: f.m.l, x2: f.W - f.m.r, y1: y, y2: y, class: t === 0 ? 'zero' : null }, g);
      text(f.svg, f.m.l - 8, y + 3.5, opts.yLog ? (t >= 1000 ? (t / 1000) + 'k' : String(t)) : fmtTick(t, yt.dec), 'tick', { 'text-anchor': 'end' });
    });
    if (opts.yLabel) text(f.svg, 0, 0, opts.yLabel, 'axis-label', { transform: `translate(13 ${f.m.t + f.ih / 2}) rotate(-90)`, 'text-anchor': 'middle' });
  }
  function xAxisNumeric(f, xs, xt, opts) {
    const g = el('g', { class: 'grid' }, f.svg);
    xt.ticks.forEach((t) => {
      const x = xs(t);
      el('line', { x1: x, x2: x, y1: f.m.t, y2: f.H - f.m.b, class: t === 0 ? 'zero' : null, opacity: t === 0 ? 1 : .55 }, g);
      text(f.svg, x, f.H - f.m.b + 17, fmtTick(t, xt.dec), 'tick', { 'text-anchor': 'middle' });
    });
    if (opts.xLabel) text(f.svg, f.m.l + f.iw / 2, f.H - 6, opts.xLabel, 'axis-label', { 'text-anchor': 'middle' });
  }
  function refLineY(f, ys, v, label) {
    const y = ys(v);
    el('line', { x1: f.m.l, x2: f.W - f.m.r, y1: y, y2: y, class: 'ref' }, f.svg);
    if (label) text(f.svg, f.m.l + 6, y - 5, label, 'ref-label', { 'text-anchor': 'start' });
  }
  function refLineX(f, xs, v, label) {
    const x = xs(v);
    el('line', { x1: x, x2: x, y1: f.m.t, y2: f.H - f.m.b, class: 'ref' }, f.svg);
    if (label) text(f.svg, x + 5, f.m.t + 10, label, 'ref-label');
  }
  function empty(container, opts) {
    container.innerHTML = '';
    container.classList.add('chart');
    const e = opts.empty || {};
    const d = document.createElement('div');
    d.className = 'chart-empty';
    d.innerHTML = `${P.icon ? P.icon('chart', 'lg') : ''}<b>${esc(e.title || '当前筛选暂无数据')}</b><span>${esc(e.text || '录入测量后，图表会随筛选条件更新。')}</span>${e.action ? `<button class="gbtn tinted sm" type="button">${P.icon('plus', 'sm')}${esc(e.action)}</button>` : ''}`;
    if (e.action && e.onAction) d.querySelector('button').onclick = e.onAction;
    container.appendChild(d);
  }

  /* ---------- 1. condition comparison (points + mean ± SD) ---------- */
  function renderCond(container, o) {
    const groups = (o.groups || []).filter((g) => g.points.length);
    if (!groups.length) return empty(container, o);
    const f = frame(container, o, { t: 18, r: 14, b: 50, l: 58 });
    const all = [];
    groups.forEach((g) => { g.points.forEach((p) => all.push(p.v)); if (g.sd != null) { all.push(g.mean - g.sd, g.mean + g.sd); } });
    if (o.ref != null) all.push(o.ref);
    let mn = Math.min(...all), mx = Math.max(...all);
    const pad = (mx - mn) * 0.12 || Math.abs(mx) * 0.05 || 1;
    const yt = niceTicks(mn - pad, mx + pad, 5);
    const ys = linear(yt.lo, yt.hi, f.H - f.m.b, f.m.t);
    yAxis(f, ys, yt, o);
    if (o.ref != null && o.ref >= yt.lo && o.ref <= yt.hi) refLineY(f, ys, o.ref, `${o.ref} ${o.unit || ''}`);
    const bw = f.iw / groups.length;
    groups.forEach((g, i) => {
      const cx = f.m.l + bw * (i + 0.5);
      const colStyle = g.color ? `--c:${g.color}` : null;
      const gEl = el('g', { class: condCls(g.cond), style: colStyle }, f.svg);
      text(f.svg, cx, f.H - f.m.b + 19, g.cond, 'xcat', { 'text-anchor': 'middle' });
      text(f.svg, cx, f.H - f.m.b + 34, `n = ${g.n}`, 'xcat-sub', { 'text-anchor': 'middle' });
      const px = cx - Math.min(bw * 0.15, 34);
      const spread = Math.min(bw * 0.2, 30);
      g.points.forEach((p, j) => {
        const jit = ((P.hash(p.id) % 1000) / 1000 - 0.5) * spread;
        const c = el('circle', { cx: px + jit, cy: ys(p.v), r: 5, class: 'pt', style: `--d:${(i * 0.1 + j * 0.05).toFixed(2)}s` }, gEl);
        hover(c, () => `<div class="tt">${esc(p.id)}</div><div class="tr ${condCls(g.cond)}" ${colStyle ? `style="${colStyle}"` : ''}><i></i>${esc(o.metricLabel || '')}<b>${P.fmt(p.v, o.dec)} ${esc(o.unit || '')}</b></div>${p.sub ? `<div class="tsub">${esc(p.sub)}</div>` : ''}`);
      });
      const mxp = cx + Math.min(bw * 0.17, 38);
      const d = (i * 0.1 + 0.25).toFixed(2);
      if (g.sd != null) {
        const y1 = ys(g.mean - g.sd), y2 = ys(g.mean + g.sd);
        el('line', { x1: mxp, x2: mxp, y1, y2, class: 'err', style: `--d:${d}s` }, gEl);
        el('line', { x1: mxp - 7, x2: mxp + 7, y1, y2: y1, class: 'err', style: `--d:${d}s` }, gEl);
        el('line', { x1: mxp - 7, x2: mxp + 7, y1: y2, y2, class: 'err', style: `--d:${d}s` }, gEl);
      }
      const sq = el('rect', { x: mxp - 6, y: ys(g.mean) - 6, width: 12, height: 12, rx: 3.5, class: 'mean', style: `--d:${d}s` }, gEl);
      hover(sq, () => `<div class="tt">${esc(g.cond)} 均值</div><div class="tr ${condCls(g.cond)}" ${colStyle ? `style="${colStyle}"` : ''}><i></i>${esc(o.metricLabel || '')}<b>${P.fmt(g.mean, o.dec)}${g.sd != null ? ' ± ' + P.fmt(g.sd, o.dec) : ''} ${esc(o.unit || '')}</b></div><div class="tsub">n = ${g.n}${g.n === 1 ? ' · 仅显示单值' : ''}</div>`);
    });
  }

  /* ---------- 2. category trend (lines across batches) ---------- */
  function renderTrend(container, o) {
    const cats = o.categories || [];
    const series = (o.series || []).filter((s) => s.values.some((v) => v != null));
    if (!cats.length || !series.length) return empty(container, o);
    const f = frame(container, o, { t: 18, r: 18, b: 44, l: 58 });
    const all = [];
    series.forEach((s) => s.values.forEach((v) => v != null && all.push(v)));
    if (o.ref != null) all.push(o.ref);
    const mn = Math.min(...all), mx = Math.max(...all);
    const pad = (mx - mn) * 0.14 || Math.abs(mx) * 0.05 || 1;
    const yt = niceTicks(mn - pad, mx + pad, 5);
    const ys = linear(yt.lo, yt.hi, f.H - f.m.b, f.m.t);
    yAxis(f, ys, yt, o);
    if (o.ref != null && o.ref >= yt.lo && o.ref <= yt.hi) refLineY(f, ys, o.ref, `${o.ref} ${o.unit || ''}`);
    const inset = Math.min(46, f.iw * 0.08);
    const xs = (i) => (cats.length === 1 ? f.m.l + f.iw / 2 : f.m.l + inset + (f.iw - inset * 2) * i / (cats.length - 1));
    cats.forEach((c, i) => text(f.svg, xs(i), f.H - f.m.b + 19, c.label, 'tick', { 'text-anchor': 'middle' }));
    if (o.xLabel) text(f.svg, f.m.l + f.iw / 2, f.H - 6, o.xLabel, 'axis-label', { 'text-anchor': 'middle' });
    const rule = el('line', { x1: 0, x2: 0, y1: f.m.t, y2: f.H - f.m.b, class: 'rule' }, f.svg);
    const dots = [];
    series.forEach((s, si) => {
      const colStyle = s.color ? `--c:${s.color}` : null;
      const g = el('g', { class: condCls(s.cond), style: colStyle }, f.svg);
      const pts = [];
      s.values.forEach((v, i) => { if (v != null) pts.push([xs(i), ys(v)]); });
      if (pts.length > 1) el('path', { d: smoothPath(pts), class: 'line draw', pathLength: 1, style: `--d:${si * 0.12}s` }, g);
      s.values.forEach((v, i) => { if (v != null) el('circle', { cx: xs(i), cy: ys(v), r: 4.5, class: 'pt', style: `--d:${(0.3 + si * 0.12 + i * 0.08).toFixed(2)}s`, 'pointer-events': 'none' }, g); });
      dots.push(el('circle', { r: 6.5, class: 'hover-dot ' + condCls(s.cond), style: colStyle }, f.svg));
    });
    const ov = el('rect', { x: f.m.l, y: f.m.t, width: f.iw, height: f.ih, fill: 'transparent' }, f.svg);
    const move = (e) => {
      const r = f.svg.getBoundingClientRect();
      const x = (e.clientX - r.left) * (f.W / r.width);
      let best = 0, bd = Infinity;
      cats.forEach((c, i) => { const d = Math.abs(xs(i) - x); if (d < bd) { bd = d; best = i; } });
      const X = xs(best);
      rule.setAttribute('x1', X); rule.setAttribute('x2', X); rule.classList.add('on');
      let rows = '';
      series.forEach((s, si) => {
        const v = s.values[best];
        const dot = dots[si];
        const colStyle = s.color ? `style="--c:${s.color}"` : '';
        if (v != null) { dot.setAttribute('cx', X); dot.setAttribute('cy', ys(v)); dot.classList.add('on'); rows += `<div class="tr ${condCls(s.cond)}" ${colStyle}><i></i>${esc(s.cond)}<b>${P.fmt(v, o.dec)} ${esc(o.unit || '')}</b></div>`; }
        else dot.classList.remove('on');
      });
      tip.show(`<div class="tt">${esc(cats[best].title || cats[best].label)}</div>${rows || '<div class="tsub">无数据</div>'}${cats[best].sub ? `<div class="tsub">${esc(cats[best].sub)}</div>` : ''}`, e.clientX, e.clientY);
    };
    ov.addEventListener('pointermove', move);
    ov.addEventListener('pointerdown', move);
    ov.addEventListener('pointerleave', () => { rule.classList.remove('on'); dots.forEach((d) => d.classList.remove('on')); tip.hide(); });
  }

  /* ---------- 3. numeric scatter ---------- */
  function renderScatter(container, o) {
    const pts = (o.points || []).filter((p) => p.x != null && p.y != null && isFinite(p.x) && isFinite(p.y));
    if (!pts.length) return empty(container, o);
    const f = frame(container, o, { t: 20, r: 18, b: 44, l: 58 });
    const xsv = pts.map((p) => p.x), ysv = pts.map((p) => p.y);
    if (o.refX != null) xsv.push(o.refX);
    if (o.ref != null) ysv.push(o.ref);
    if (o.xDomain) xsv.push(...o.xDomain);
    if (o.yDomain) ysv.push(...o.yDomain);
    const xr = Math.max(...xsv) - Math.min(...xsv), yr = Math.max(...ysv) - Math.min(...ysv);
    const xt = niceTicks(Math.min(...xsv) - (xr * 0.08 || 1), Math.max(...xsv) + (xr * 0.08 || 1), 5);
    const yt = niceTicks(Math.min(...ysv) - (yr * 0.12 || 0.05), Math.max(...ysv) + (yr * 0.12 || 0.05), 5);
    const xs = linear(xt.lo, xt.hi, f.m.l, f.W - f.m.r);
    const ys = linear(yt.lo, yt.hi, f.H - f.m.b, f.m.t);
    yAxis(f, ys, yt, o);
    xAxisNumeric(f, xs, xt, o);
    if (o.ref != null) refLineY(f, ys, o.ref, `${o.ref} V`);
    if (o.refX != null) refLineX(f, xs, o.refX, `${o.refX} eV`);
    const placedLabels = [];
    pts.forEach((p, i) => {
      const px = xs(p.x), py = ys(p.y);
      const colStyle = p.color ? `--c:${p.color}` : null;
      const g = el('g', { class: p.cls || (p.cond ? condCls(p.cond) : ''), style: colStyle }, f.svg);
      const c = el('circle', { cx: px, cy: py, r: o.r || 6, class: 'pt' + (p.hollow ? ' hollow' : ''), style: `--d:${(i * 0.05).toFixed(2)}s` }, g);
      if (p.label && o.labels) {
        const alignEnd = px > f.W - f.m.r - 110;
        const lx = alignEnd ? px - 9 : px + 9;
        let ly = py + 3.5;
        for (let pass = 0; pass < 4; pass++) {
          for (const prev of placedLabels) {
            if (Math.abs(prev.x - lx) < 105 && Math.abs(prev.y - ly) < 13) {
              ly = ly >= prev.y ? prev.y + 13 : prev.y - 13;
            }
          }
        }
        ly = Math.max(f.m.t + 10, Math.min(f.H - f.m.b - 6, ly));
        placedLabels.push({ x: lx, y: ly });
        text(f.svg, lx, ly, p.label, 'pt-label', alignEnd ? { 'text-anchor': 'end' } : null);
      }
      hover(c, () => p.tip || `<div class="tt">${esc(p.id || '')}</div><div class="tr ${p.cond ? condCls(p.cond) : ''}" ${colStyle ? `style="${colStyle}"` : ''}><i></i>${esc(o.xName || 'x')}<b>${P.fmt(p.x, o.xDec)}</b></div><div class="tr ${p.cond ? condCls(p.cond) : ''}" ${colStyle ? `style="${colStyle}"` : ''}><i></i>${esc(o.yName || 'y')}<b>${P.fmt(p.y, o.dec)} ${esc(o.unit || '')}</b></div>`);
    });
  }

  /* ---------- 4. raw curve overlay (peak-preserving Min-Max downsample + norm/stack/xRange) ---------- */
  function downsample(pts, max) {
    if (!pts || pts.length <= max || max < 4) return pts;
    const n = pts.length;
    const buckets = Math.max(1, Math.floor((max - 2) / 2));
    const step = (n - 2) / buckets;
    const out = [pts[0]];
    for (let b = 0; b < buckets; b++) {
      const start = 1 + Math.floor(b * step);
      const end = Math.min(n - 1, 1 + Math.floor((b + 1) * step));
      if (start >= end) continue;
      let minIdx = start, maxIdx = start;
      for (let i = start + 1; i < end; i++) {
        if (pts[i][1] < pts[minIdx][1]) minIdx = i;
        if (pts[i][1] > pts[maxIdx][1]) maxIdx = i;
      }
      if (minIdx === maxIdx) {
        out.push(pts[minIdx]);
      } else if (minIdx < maxIdx) {
        out.push(pts[minIdx], pts[maxIdx]);
      } else {
        out.push(pts[maxIdx], pts[minIdx]);
      }
    }
    out.push(pts[n - 1]);
    return out;
  }

  function renderCurves(container, o) {
    const rawSeries = (o.series || []).filter((s) => s.pts && s.pts.length);
    if (!rawSeries.length) return empty(container, o);

    const xFilter = Array.isArray(o.xRange) ? o.xRange : null;
    const mode = o.curveMode || 'raw';
    const isStack = mode === 'stack';
    const isNorm = mode === 'norm' || isStack;

    const prepared = rawSeries.map((s, si) => {
      let pts = s.pts;
      if (xFilter) {
        const xLo = xFilter[0], xHi = xFilter[1];
        pts = pts.filter(([x]) => (xLo == null || x >= xLo) && (xHi == null || x <= xHi));
      }
      if (!pts.length) return null;
      let minY = Infinity, maxY = -Infinity;
      pts.forEach(([, y]) => { if (y < minY) minY = y; if (y > maxY) maxY = y; });
      const span = maxY > minY ? (maxY - minY) : 1;
      const offset = isStack ? (rawSeries.length - 1 - si) * 1.15 : 0;
      const plotPts = pts.map(([x, y]) => {
        const py = isNorm ? ((y - minY) / span) + offset : y;
        return [x, py, y];
      });
      return Object.assign({}, s, { plotPts, offset });
    }).filter(Boolean);

    if (!prepared.length) return empty(container, o);

    const margin = { t: 18, r: 18, b: 44, l: isStack ? 28 : 62 };
    const f = frame(container, Object.assign({ height: o.height || 340 }, o), margin);
    let xmn = Infinity, xmx = -Infinity, ymn = Infinity, ymx = -Infinity;
    prepared.forEach((s) => s.plotPts.forEach(([x, y]) => {
      if (x < xmn) xmn = x; if (x > xmx) xmx = x;
      if (y < ymn) ymn = y; if (y > ymx) ymx = y;
    }));
    const xt = niceTicks(xmn, xmx, 6);
    const xs = linear(xt.lo, xt.hi, f.m.l, f.W - f.m.r);
    let ys, yt;
    if (!isNorm && o.yLog) {
      yt = logTicks(Math.max(ymn, 1), ymx);
      ys = logScale(yt.lo, yt.hi, f.H - f.m.b, f.m.t);
    } else if (isStack) {
      const hi = Math.max(1.15, (prepared.length - 1) * 1.15 + 1.08);
      yt = { lo: -0.05, hi, ticks: [], dec: 2 };
      ys = linear(yt.lo, yt.hi, f.H - f.m.b, f.m.t);
    } else {
      const pad = (ymx - ymn) * 0.06 || 0.05;
      yt = niceTicks(ymn - pad, ymx + pad, 5);
      ys = linear(yt.lo, yt.hi, f.H - f.m.b, f.m.t);
    }

    if (isStack) {
      const g = el('g', { class: 'grid' }, f.svg);
      prepared.forEach((s) => {
        const y0 = ys(s.offset);
        el('line', { x1: f.m.l, x2: f.W - f.m.r, y1: y0, y2: y0, opacity: .45 }, g);
        text(f.svg, f.m.l + 4, y0 - 6, s.label, 'pt-label', { fill: s.color });
      });
      if (o.yLabel) text(f.svg, 0, 0, `${o.yLabel} (归一化堆叠)`, 'axis-label', { transform: `translate(13 ${f.m.t + f.ih / 2}) rotate(-90)`, 'text-anchor': 'middle' });
    } else {
      yAxis(f, ys, yt, Object.assign({}, o, { yLabel: isNorm ? `${o.yLabel || '强度'} (归一化)` : o.yLabel }));
    }
    xAxisNumeric(f, xs, xt, o);

    const clip = 'clip' + Math.random().toString(36).slice(2, 8);
    const defs = el('defs', null, f.svg);
    const cp = el('clipPath', { id: clip }, defs);
    el('rect', { x: f.m.l, y: f.m.t - 4, width: f.iw, height: f.ih + 8 }, cp);
    const rule = el('line', { x1: 0, x2: 0, y1: f.m.t, y2: f.H - f.m.b, class: 'rule' }, f.svg);
    const ds = prepared.map((s) => downsample(s.plotPts, 440));
    const dots = [];
    prepared.forEach((s, si) => {
      const g = el('g', { style: `--c:${s.color}`, 'clip-path': `url(#${clip})` }, f.svg);
      el('path', { d: linePath(ds[si].map(([x, y]) => [xs(x), ys(y)])), class: 'line thin draw', pathLength: 1, style: `--d:${si * 0.1}s` }, g);
      dots.push(el('circle', { r: 5.5, class: 'hover-dot', style: `--c:${s.color}` }, f.svg));
    });
    const ov = el('rect', { x: f.m.l, y: f.m.t, width: f.iw, height: f.ih, fill: 'transparent' }, f.svg);
    const move = (e) => {
      const r = f.svg.getBoundingClientRect();
      const X = (e.clientX - r.left) * (f.W / r.width);
      const xv = xt.lo + (X - f.m.l) / f.iw * (xt.hi - xt.lo);
      rule.setAttribute('x1', X); rule.setAttribute('x2', X); rule.classList.add('on');
      let rows = '';
      prepared.forEach((s, si) => {
        const arr = s.plotPts;
        let p;
        if (arr.length === 1) {
          p = arr[0];
        } else {
          let lo = 0, hi = arr.length - 1;
          while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (arr[mid][0] < xv) lo = mid; else hi = mid; }
          p = Math.abs(arr[lo][0] - xv) < Math.abs(arr[hi][0] - xv) ? arr[lo] : arr[hi];
        }
        dots[si].setAttribute('cx', xs(p[0])); dots[si].setAttribute('cy', ys(p[1])); dots[si].classList.add('on');
        const dispVal = p[2] != null ? p[2] : p[1];
        rows += `<div class="tr" style="--c:${s.color}"><i></i>${esc(s.label)}<b>${P.fmtSmart(dispVal, o.yDec != null ? o.yDec : 4)}</b></div>`;
      });
      tip.show(`<div class="tt">${esc(o.xName || 'x')} = ${P.fmtSmart(xv, o.xDec != null ? o.xDec : 2)}</div>${rows}`, e.clientX, e.clientY);
    };
    ov.addEventListener('pointermove', move);
    ov.addEventListener('pointerdown', move);
    ov.addEventListener('pointerleave', () => { rule.classList.remove('on'); dots.forEach((d) => d.classList.remove('on')); tip.hide(); });
  }

  function hover(node, html) {
    node.addEventListener('pointerenter', (e) => { node.classList.add('hl'); tip.show(html(), e.clientX, e.clientY); });
    node.addEventListener('pointermove', (e) => tip.show(html(), e.clientX, e.clientY));
    node.addEventListener('pointerleave', () => { node.classList.remove('hl'); tip.hide(); });
  }

  const RENDERERS = { cond: renderCond, trend: renderTrend, scatter: renderScatter, curves: renderCurves };

  /* ---------- registry + resize ---------- */
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver((entries) => {
    entries.forEach((en) => {
      const c = en.target;
      if (!c._chart || !c.isConnected) return;
      const w = Math.round(en.contentRect.width);
      if (Math.abs(w - (c._w || 0)) < 6) return;
      c._w = w;
      clearTimeout(c._rt);
      c._rt = setTimeout(() => { c.classList.add('no-anim'); RENDERERS[c._chart.type](c, c._chart.opts); }, 60);
    });
  }) : null;

  function render(container, type, opts) {
    if (!container) return;
    container._chart = { type, opts };
    container.classList.remove('no-anim');
    RENDERERS[type](container, opts);
    container._w = Math.round(container.clientWidth);
    if (ro && !container._observed) { ro.observe(container); container._observed = true; }
  }
  function rerenderAll() {
    document.querySelectorAll('.chart').forEach((c) => { if (c._chart) { c.classList.add('no-anim'); RENDERERS[c._chart.type](c, c._chart.opts); } });
  }

  /* ---------- export (always light-themed, publication friendly) ---------- */
  const PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'font-size', 'font-weight', 'font-family', 'font-variant-numeric'];
  function exportChart(container, name, kind) {
    if (!container || !container._chart) return false;
    const html = document.documentElement;
    const prevTheme = html.getAttribute('data-theme');
    const temp = document.createElement('div');
    temp.className = 'chart no-anim';
    temp.style.cssText = `position:fixed;left:-20000px;top:0;width:${Math.max(560, container.clientWidth)}px;`;
    document.body.appendChild(temp);
    html.setAttribute('data-theme', 'light');
    RENDERERS[container._chart.type](temp, container._chart.opts);
    const svg = temp.querySelector('svg');
    if (!svg) { html.setAttribute('data-theme', prevTheme); temp.remove(); return false; }
    const clone = svg.cloneNode(true);
    const a = [svg, ...svg.querySelectorAll('*')], b = [clone, ...clone.querySelectorAll('*')];
    a.forEach((n, i) => {
      const cs = getComputedStyle(n);
      const st = PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';');
      b[i].setAttribute('style', st + (n.classList && n.classList.contains('draw') ? ';stroke-dasharray:none' : ''));
      b[i].removeAttribute('class');
      b[i].removeAttribute('pathLength');
    });
    html.setAttribute('data-theme', prevTheme);
    temp.remove();
    const W = +clone.getAttribute('width'), H = +clone.getAttribute('height');
    const bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('width', W); bg.setAttribute('height', H); bg.setAttribute('fill', '#ffffff');
    clone.insertBefore(bg, clone.firstChild);
    clone.setAttribute('xmlns', NS);
    const src = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
    if (kind === 'svg') { P.download(`${name}.svg`, new Blob([src], { type: 'image/svg+xml;charset=utf-8' })); return true; }
    const img = new Image();
    const url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = () => {
      const scale = 3;
      const cv = document.createElement('canvas');
      cv.width = W * scale; cv.height = H * scale;
      const ctx = cv.getContext('2d');
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, W, H);
      URL.revokeObjectURL(url);
      cv.toBlob((blob) => P.download(`${name}.png`, blob), 'image/png');
    };
    img.src = url;
    return true;
  }

  P.charts = { render, rerenderAll, export: exportChart, tip, niceTicks, downsample };
})(window.OptoDeck = window.OptoDeck || {});
