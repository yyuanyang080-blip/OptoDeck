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
      const host = document.querySelector('dialog.cond-zoom[open]') || document.body;
      if (tipNode.parentNode !== host) host.appendChild(tipNode);
      tipNode.innerHTML = html;
      tipNode.classList.add('on');
      const w = tipNode.offsetWidth, h = tipNode.offsetHeight;
      let x = cx + 16, y = cy - h - 12;
      if (x + w > innerWidth - 10) x = cx - w - 16;
      if (y < 10) y = Math.min(cy + 18, innerHeight - h - 10);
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

  /* ---------- 1. condition comparison (individual samples) ---------- */
  // Use the SVG's actual font for both the live view and the detached export.
  function wrapCondition(label, limit, measure) {
    const lines = [];
    let current = '';
    const flush = () => {
      if (current.trim()) lines.push(current.trim());
      current = '';
    };
    // Keep concentrations and chemical formulae together at comma boundaries.
    for (const token of label.split(/(?<=[,，、;；])|\s+/u)) {
      if (!token) continue;
      const part = token.trim();
      if (!part) continue;
      const candidate = current ? current + ' ' + part : part;
      if (measure(candidate) <= limit) {
        current = candidate;
        continue;
      }
      flush();
      if (measure(part) <= limit) current = part;
      else {
        for (const ch of Array.from(part)) {
          if (current && measure(current + ch) > limit) flush();
          current += ch;
        }
      }
    }
    flush();
    return lines.length ? lines : ['—'];
  }

  function conditionLayout(container, svg, groups, opts, ticks) {
    const probe = text(svg, 0, 0, '', 'tick', { visibility: 'hidden' });
    const measure = value => {
      probe.textContent = value;
      return Math.ceil(probe.getComputedTextLength());
    };
    const left = Math.max(58, ...ticks.ticks.map(v => 36 + measure(fmtTick(v, ticks.dec))));
    probe.setAttribute('class', 'axis-label');
    const plotHeight = Math.max(opts.plotHeight || 232, measure(opts.yLabel || '') + 20);
    probe.setAttribute('class', 'xcat');
    const labels = groups.map(g => g.label || g.cond);
    const count = groups.length;
    const names = labels.map(label => wrapCondition(label, count <= 4 ? 172 : 118, measure));
    const widths = names.map(lines => lines.map(line => measure(line) + 6));
    probe.remove();

    const grid = container.closest('.cond-pair');
    let right = 16;
    const horizontal = Math.max(...widths.flat()) + 10;
    const available = grid ? (grid.clientWidth - 20) / 2 - 40 : container.clientWidth;
    const fits = horizontal * count + left + right <= available;
    const autoAngle = count <= 4 || fits ? 0 : count <= 8 ? 35 : 45;
    const angle = opts.angle == null || opts.angle === 'auto' ? autoAngle : Number(opts.angle);
    const sin = Math.sin(angle * Math.PI / 180), cos = Math.cos(angle * Math.PI / 180);
    // Project each line separately, so empty corners in a multi-line label
    // don't force an unnecessary scrollbar. Keep a 10 px gutter per group.
    const projected = widths.map(lines => {
      const spans = lines.map((w, row) => {
        const offset = (row - (lines.length - 1) / 2) * 19;
        const dx = (w * cos + 19 * sin) / 2;
        const dy = (w * sin + 19 * cos) / 2;
        return { left: offset * sin - dx, right: offset * sin + dx, top: offset * cos - dy, bottom: offset * cos + dy };
      });
      const x0 = Math.min(...spans.map(s => s.left)), x1 = Math.max(...spans.map(s => s.right));
      const y0 = Math.min(...spans.map(s => s.top)), y1 = Math.max(...spans.map(s => s.bottom));
      return { width: x1 - x0, height: y1 - y0, dx: -(x0+x1)/2, dy: -y0 };
    });
    const pitch = Math.ceil(Math.max(64, ...projected.map(b => b.width + 10)));
    const bottom = 43 + Math.ceil(Math.max(...projected.map(b => b.height)));
    const minimum = left + right + pitch * count;
    if (grid) grid.classList.toggle('cond-wide', minimum > available);
    const viewport = container.clientWidth;
    let width = Math.max(minimum, viewport);
    if (minimum > viewport && viewport > left + right + pitch) {
      // Fit whole groups in the initial viewport, leaving all remaining
      // groups accessible by horizontal scrolling and full-width export.
      const slots = Math.floor((viewport - left - right) / pitch);
      const step = (viewport - left - right) / slots;
      width = Math.ceil(left + step * count + right);
      right = width - left - step * count;
    }
    const height = 18 + plotHeight + bottom;
    svg.setAttribute('width', width);
    svg.setAttribute('height', height);
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.style.width = width + 'px';
    container.dataset.axisAngle = String(angle);
    container.classList.add('cond-scroll');
    container.tabIndex = width > container.clientWidth ? 0 : -1;
    const hint = container.closest('.cond-card')?.querySelector('[data-scroll-hint]');
    if (hint) hint.hidden = width <= container.clientWidth;
    return { svg, W: width, H: height, m: { t: 18, r: right, b: bottom, l: left },
      iw: width - left - right, ih: plotHeight, names, angle, projected };
  }

  function drawConditionLabel(f, group, i, cx, opts) {
    const x = cx + f.projected[i].dx;
    const y = f.m.t + f.ih + 12 + f.projected[i].dy;
    const label = el('g', { class: 'condition-label', transform: 'translate(' + x + ' ' + y + ') rotate(' + -f.angle + ')' }, f.svg);
    const lines = f.names[i];
    lines.forEach((line, row) => {
      text(label, 0, (row - (lines.length - 1) / 2) * 19 + 4, line, 'xcat', { 'text-anchor': 'middle' });
    });
    text(f.svg, cx, f.H - 11, 'n = ' + group.n, 'xcat-sub', { 'text-anchor': 'middle' });
    hover(label, () => '<div class="tt">' + esc(group.cond) + '</div><div class="tsub">' +
      esc(opts.metricLabel) + ' · n = ' + group.n + '</div>');
  }

  function renderCond(container, o) {
    const groups = (o.groups || []).filter((g) => g.points.length);
    if (!groups.length) return empty(container, o);
    const { svg } = frame(container, o, { t: 18, r: 16, b: 50, l: 58 });
    container.classList.add('no-anim');
    const all = groups.flatMap(g => g.points.map(p => p.v));
    if (o.ref != null) all.push(o.ref);
    let mn = Math.min(...all), mx = Math.max(...all);
    const pad = (mx - mn) * 0.12 || Math.abs(mx) * 0.05 || 1;
    const yt = niceTicks(mn - pad, mx + pad, 5);
    const f = conditionLayout(container, svg, groups, o, yt);
    const ys = linear(yt.lo, yt.hi, f.H - f.m.b, f.m.t);
    yAxis(f, ys, yt, o);
    if (o.ref != null && o.ref >= yt.lo && o.ref <= yt.hi) refLineY(f, ys, o.ref, `${o.ref} ${o.unit || ''}`);
    const bw = f.iw / groups.length;
    groups.forEach((g, i) => {
      const cx = f.m.l + bw * (i + 0.5);
      const colStyle = g.color ? `--c:${g.color}` : null;
      const gEl = el('g', { class: condCls(g.cond), style: colStyle }, f.svg);
      drawConditionLabel(f, g, i, cx, o);
      // Centre each group on its label, separating coincident samples horizontally.
      const spacing = Math.min(14, bw * 0.6 / Math.max(1, g.n - 1));
      g.points.forEach((p, j) => {
        const x = cx + (j - (g.n - 1) / 2) * spacing;
        const c = el('circle', { cx: x, cy: ys(p.v), r: 5, class: 'pt' }, gEl);
        hover(c, () => `<div class="tt">${esc(p.id)}</div><div class="tsub">${esc(g.cond)}</div><div class="tr ${condCls(g.cond)}" ${colStyle ? `style="${colStyle}"` : ''}><i></i>${esc(o.metricLabel || '')}<b>${P.fmt(p.v, o.dec)} ${esc(o.unit || '')}</b></div>${p.sub ? `<div class="tsub">${esc(p.sub)}</div>` : ''}`);
      });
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
  function chartSvg(container) {
    return container?.querySelector(':scope > svg[role="img"][width][height]');
  }

  function serializeChart(container) {
    const html = document.documentElement;
    const prevTheme = html.getAttribute('data-theme');
    const temp = document.createElement('div');
    temp.className = 'chart no-anim';
    temp.style.cssText = `position:fixed;left:-20000px;top:0;width:${Math.max(560, container.clientWidth)}px;`;
    document.body.appendChild(temp);
    try {
      html.setAttribute('data-theme', 'light');
      const { type, opts } = container._chart;
      const angle = container.dataset.axisAngle;
      RENDERERS[type](temp, type === 'cond' && angle ? { ...opts, angle } : opts);
      const svg = chartSvg(temp);
      if (!svg) return null;
      const clone = svg.cloneNode(true);
      const a = [svg, ...svg.querySelectorAll('*')], b = [clone, ...clone.querySelectorAll('*')];
      a.forEach((n, i) => {
        const cs = getComputedStyle(n);
        const st = PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';');
        b[i].setAttribute('style', st + (n.classList && n.classList.contains('draw') ? ';stroke-dasharray:none' : ''));
        b[i].removeAttribute('class');
        b[i].removeAttribute('pathLength');
      });
      const W = Number(clone.getAttribute('width')), H = Number(clone.getAttribute('height'));
      if (!(W > 0 && H > 0)) return null;
      const bg = document.createElementNS(NS, 'rect');
      bg.setAttribute('width', W); bg.setAttribute('height', H); bg.setAttribute('fill', '#ffffff');
      clone.insertBefore(bg, clone.firstChild);
      const src = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
      return { blob: new Blob([src], { type: 'image/svg+xml;charset=utf-8' }), W, H };
    } finally {
      if (prevTheme == null) html.removeAttribute('data-theme');
      else html.setAttribute('data-theme', prevTheme);
      temp.remove();
    }
  }

  async function exportChart(container, name, kind) {
    if (!container?._chart || !chartSvg(container)) return P.ui.noExport();
    try {
      const chart = serializeChart(container);
      if (!chart) return P.ui.noExport();
      const { blob, W, H } = chart;
      if (kind === 'svg') return P.download(name + '.svg', blob);
      const img = new Image();
      const url = URL.createObjectURL(blob);
      try {
        img.src = url;
        await img.decode();
        const cv = document.createElement('canvas');
        cv.width = W * 3;
        cv.height = H * 3;
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        const png = await new Promise(resolve => cv.toBlob(resolve, 'image/png'));
        if (!png?.size) throw new Error('PNG 编码失败，请重试或改用 SVG');
        return P.download(name + '.png', png);
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      P.ui.toast({ tone: 'error', title: '图表生成失败', message: error.message });
    }
  }

  P.charts = { chartSvg, render, rerenderAll, export: exportChart, tip, niceTicks, downsample };
})(window.OptoDeck = window.OptoDeck || {});
