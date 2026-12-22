/* OptoDeck · application controller & views (iOS 26 Liquid Glass) */
(function (P) {
  'use strict';

  const { esc, $, $$, icon, ui, charts } = P;

  const NAV = [
    { id: 'overview', label: '实验总览', short: '总览', icon: 'overview' },
    { id: 'mapping', label: '图像 Mapping', short: 'Mapping', icon: 'mapping' },
    { id: 'batches', label: '实验批次', short: '批次', icon: 'batches', badge: 'batches' },
    { id: 'compare', label: '条件对比', short: '对比', icon: 'compare' },
    { id: 'archive', label: '待匹配数据', short: '待匹配', icon: 'archive', badge: 'archive' },
    { id: 'literature', label: '文献基准', short: '文献', icon: 'literature', badge: 'lit' },
    { id: 'export', label: '数据导出', short: '导出', icon: 'export' },
  ];

  const CURVE_PALETTE = ['#5856D6', '#30B0C7', '#FF9500', '#FF2D55', '#34C759', '#AF52DE'];
  const VOC_CLS = { hi: 'v-hi', eq: 'v-eq', lo: 'v-lo' };
  const THEME_LS = P.storagePrefix + '.theme';
  const DEMO_LS = P.storagePrefix + '.demo';

  function readPreference(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function saveTheme(value) {
    try { localStorage.setItem(THEME_LS, value); } catch { /* keep this session's theme */ }
  }
  function initialDemoState() {
    const saved = readPreference(DEMO_LS);
    if (saved === '0') return false;
    if (saved === '1') return true;
    return (P.store.user.batches || []).length === 0;
  }

  /* ---------- state ---------- */
  const state = {
    route: 'overview',
    demo: initialDemoState(),
    category: 'all',
    theme: readPreference(THEME_LS) || 'auto',
    sideCollapsed: false,
    selectedBatch: null,
    selectedSample: null,
    sampleNavDir: null,
    sampleMethodFilter: 'all',
    compareTab: 'metrics',
    compareBatch: 'all',
    compareMetric: 'voc',
    compareMetricUserPicked: false,
    compareScan: '反向',
    compareXAxis: 'batch',
    compareHiddenConds: new Set(),
    curveBatch: 'all',
    curveMethod: 'jv',
    curveMethodUserPicked: false,
    curveScan: '反向',
    curveSamples: ['CT-01', 'AN-01', 'PA-01'],
    curveMode: 'raw',
    curveXMin: '',
    curveXMax: '',
    imgCmpBatch: 'all',
    imgCmpMethod: 'all',
    imgCmpHiddenConds: new Set(),
    litTab: 'verified',
    litQuery: '',
    litStruct: 'all',
    litVocThresh: 'all',
    litSort: 'vloss',
    litAdvOpen: false,
    litMinEg: '',
    litMaxEg: '',
    litMinVoc: '',
    litMaxVoc: '',
    litDateFrom: '',
    litDateTo: '',
    litCondQuery: '',
    litExpanded: new Set(),
  };

  /* ---------- theme ---------- */
  const mqDark = window.matchMedia('(prefers-color-scheme: dark)');
  function resolvedTheme() {
    if (state.theme === 'dark') return 'dark';
    if (state.theme === 'light') return 'light';
    return mqDark.matches ? 'dark' : 'light';
  }
  function applyTheme(rerender) {
    const t = resolvedTheme();
    document.documentElement.setAttribute('data-theme', t);
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#000000' : '#F2F2F7');
    const tb = $('#themeBtn');
    if (tb) {
      const ic = state.theme === 'auto' ? 'auto' : state.theme === 'dark' ? 'moon' : 'sun';
      tb.innerHTML = icon(ic, 'sm');
      tb.title = `外观：${state.theme === 'auto' ? '跟随系统' : state.theme === 'dark' ? '深色' : '浅色'}`;
    }
    if (window.optodeckDesktop && window.optodeckDesktop.setTheme) window.optodeckDesktop.setTheme(t);
    if (rerender) charts.rerenderAll();
  }
  mqDark.addEventListener('change', () => { if (state.theme === 'auto') applyTheme(true); });

  /* ---------- helpers ---------- */
  const condCls = (c) => 'c-' + P.condKey(c);
  const condBadge = (c, condList) => {
    const col = P.condColor(c, condList);
    return `<span class="cbadge ${condCls(c)}" style="--c:${col}">${esc(c || '未分组')}</span>`;
  };
  const routeMeta = (id) => NAV.find((n) => n.id === id) || NAV[0];

  function activeCondsFor(samples, hiddenSet) {
    const all = P.getConditions(samples, state.demo);
    if (!hiddenSet || !hiddenSet.size) return all;
    const vis = all.filter((c) => !hiddenSet.has(c));
    return vis.length ? vis : all;
  }

  function availableMetricsFor(samples) {
    const keys = [];
    Object.keys(P.METRICS).forEach((k) => {
      if (!P.METRICS[k].hidden) keys.push(k);
    });
    P.dynamicPrepMetrics(samples).forEach((dm) => {
      if (!keys.includes(dm.key)) {
        keys.push(dm.key);
      }
    });
    return keys;
  }

  function pickDefaultMetric(samples, preferred) {
    const hasData = (k) => samples.some((s) => P.metricValue(s, k) != null);
    if (preferred && preferred !== 'auto' && hasData(preferred)) return preferred;
    const priority = ['voc', 'pce', 'xrdPeak', 'xrdFwhm', 'xrdInt', 'giwaxsQ', 'giwaxsOopIp', 'giwaxsFh', 'giwaxsFwhm', 'grain', 'thick', 'lsT50', 'lsInt0', 'plInt', 'plPeak', 'iplInt', 'rq', 'optCoverage'];
    for (const k of priority) {
      if (hasData(k)) return k;
    }
    const all = availableMetricsFor(samples);
    const found = all.find((k) => hasData(k));
    return found || 'voc';
  }

  function parseHash() {
    const h = (location.hash || '#overview').replace(/^#/, '').split('/')[0];
    return NAV.some((n) => n.id === h) ? h : 'overview';
  }
  function go(route, opts) {
    opts = opts || {};
    if (!NAV.some((n) => n.id === route)) route = 'overview';
    if (opts.compareTab) state.compareTab = opts.compareTab;
    if (opts.curveMethod) state.curveMethod = opts.curveMethod;
    if (opts.curveSamples) state.curveSamples = opts.curveSamples.slice(0, 6);
    if (opts.curveScan) state.curveScan = opts.curveScan;
    if (location.hash !== '#' + route) {
      location.hash = '#' + route;
      if (state.route === route) renderRoute(true);
    } else {
      state.route = route;
      renderRoute(true);
    }
  }

  function demoPillHTML() {
    if (!state.demo) return '';
    return `<button class="demo-pill" type="button" data-action="toggle-demo">
      <span class="dot" aria-hidden="true"></span>
      <span>当前查看合成示例</span>
      <b>切换到我的数据 ${icon('chevR', 'xs')}</b>
    </button>`;
  }

  function batchOptions(batches) {
    return [{ value: 'all', label: '全部批次', short: '全部批次' }].concat(
      batches.map((b) => ({ value: b.id, label: b.id, sub: b.date }))
    );
  }

  function categoryOptions() {
    const cats = P.store.user.categories || [];
    return [
      { value: 'all', label: '全部分类' },
      { value: 'none', label: '未分类' },
      ...cats.map((c) => ({ value: c, label: c })),
    ];
  }

  function computeCondSummary(samples, scan, condList) {
    const filtered = samples.filter((s) => !scan || (s.scan || '反向') === scan);
    const list = condList && condList.length ? condList : P.getConditions(filtered, state.demo);
    return list.map((cid) => {
      const grp = filtered.filter((s) => (s.cond || '未分组') === cid &&
        ['voc', 'jsc', 'ff', 'pce'].some((key) => Number.isFinite(P.metricValue(s, key))));
      if (!grp.length) return null;
      const voc = P.stats(grp.map((s) => P.metricValue(s, 'voc')));
      const jsc = P.stats(grp.map((s) => P.metricValue(s, 'jsc')));
      const ff = P.stats(grp.map((s) => P.metricValue(s, 'ff')));
      const pce = P.stats(grp.map((s) => P.metricValue(s, 'pce')));
      if (!voc.n && !jsc.n && !ff.n && !pce.n) return null;
      return { cond: cid, batches: [...new Set(grp.map((s) => s.batch))].join(' / '), n: grp.length, voc, jsc, ff, pce, color: P.condColor(cid, list) };
    }).filter(Boolean);
  }

  function buildCondChartOpts(samples, metricKey, conds, scan, batchesMap) {
    const m = P.metricDef(metricKey, samples) || P.METRICS.voc;
    const isJv = m.method === 'jv';
    const allConds = P.getConditions(samples, state.demo);
    const activeConds = conds && conds.length ? conds : allConds;
    const groups = activeConds.map((cid) => {
      const pts = [];
      samples.forEach((s) => {
        if ((s.cond || '未分组') !== cid) return;
        if (isJv && scan && (s.scan || '反向') !== scan) return;
        const v = P.metricValue(s, metricKey);
        if (v == null || !isFinite(v)) return;
        const b = batchesMap ? batchesMap(s.batch) : null;
        pts.push({ id: s.id, v, sub: `${s.batch}${b ? ' · ' + b.date : ''}` });
      });
      return { cond: cid, color: P.condColor(cid, allConds), points: pts, n: pts.length };
    }).filter((g) => g.points.length);

    return {
      title: '实验条件对比',
      groups,
      ref: null,
      unit: m.unit,
      dec: m.dec,
      metricLabel: m.label,
      yLabel: P.metricFull(metricKey, samples),
      empty: {
        title: '当前筛选暂无数据',
        text: '录入测量或导入曲线/图像后，图表会随筛选条件更新。',
        action: '添加样品',
        onAction: () => openAddSampleSheet(),
      },
    };
  }

  function buildTrendChartOpts(batches, samples, metricKey, conds, scan) {
    const m = P.metricDef(metricKey, samples) || P.METRICS.voc;
    const isJv = m.method === 'jv';
    const allConds = P.getConditions(samples, state.demo);
    const activeConds = conds && conds.length ? conds : allConds;
    const sortedBatches = batches.slice().sort((a, b) => (a.date > b.date ? 1 : -1));
    const usedBatches = sortedBatches.filter((b) =>
      samples.some((s) => s.batch === b.id && activeConds.includes(s.cond || '未分组') && (!isJv || !scan || (s.scan || '反向') === scan) && P.metricValue(s, metricKey) != null)
    );
    const categories = usedBatches.map((b) => ({
      label: b.date.slice(5),
      title: `${b.id} (${b.date})`,
      sub: b.note || '',
    }));
    const series = activeConds.map((cid) => ({
      cond: cid,
      color: P.condColor(cid, allConds),
      values: usedBatches.map((b) => {
        const vals = samples
          .filter((s) => s.batch === b.id && (s.cond || '未分组') === cid && (!isJv || !scan || (s.scan || '反向') === scan))
          .map((s) => P.metricValue(s, metricKey));
        const st = P.stats(vals);
        return st.mean;
      }),
    }));
    return {
      title: `${m.label} 批次趋势`,
      categories,
      series,
      ref: null,
      unit: m.unit,
      dec: m.dec,
      yLabel: P.metricFull(metricKey, samples),
      xLabel: '批次日期',
      empty: {
        title: '当前筛选暂无趋势数据',
        text: '录入测量后，图表会随筛选条件更新。',
        action: '添加样品',
        onAction: () => openAddSampleSheet(),
      },
    };
  }

  function buildParamScatterOpts(samples, metricKey, xKey, conds, scan, batchesMap) {
    const m = P.metricDef(metricKey, samples) || P.METRICS.voc;
    const xm = P.metricDef(xKey, samples) || { label: '制备参数', unit: '', dec: 2 };
    const isJv = m.method === 'jv';
    const allConds = P.getConditions(samples, state.demo);
    const activeConds = conds && conds.length ? conds : allConds;
    const points = [];
    samples.forEach((s) => {
      const c = s.cond || '未分组';
      if (!activeConds.includes(c)) return;
      if (isJv && scan && (s.scan || '反向') !== scan) return;
      const x = P.metricValue(s, xKey);
      const y = P.metricValue(s, metricKey);
      if (x == null || y == null || !isFinite(x) || !isFinite(y)) return;
      const b = batchesMap ? batchesMap(s.batch) : null;
      const col = P.condColor(c, allConds);
      points.push({
        x, y, id: s.id, cond: c, color: col, label: s.id,
        tip: `<div class="tt">${esc(s.id)} · ${esc(c)}</div>
              <div class="tr ${condCls(c)}" style="--c:${col}"><i></i>${esc(xm.label)}<b>${P.fmtSmart(x, xm.dec + 2)} ${esc(xm.unit || '')}</b></div>
              <div class="tr ${condCls(c)}" style="--c:${col}"><i></i>${esc(m.label)}<b>${P.fmt(y, m.dec)} ${esc(m.unit || '')}</b></div>
              <div class="tsub">${esc(s.batch)}${b ? ' · ' + esc(b.date) : ''}</div>`,
      });
    });
    return {
      title: `${m.label} 与 ${xm.label} 的关系`,
      points,
      ref: null,
      xDomain: null,
      xName: xm.label,
      yName: m.label,
      xLabel: P.metricFull(xKey, samples),
      yLabel: P.metricFull(metricKey, samples),
      xDec: xm.dec,
      dec: m.dec,
      unit: m.unit,
      labels: true,
      empty: {
        title: '暂无可绘制的参数关联数据',
        text: `仅绘制同时具备「${m.label}」与数值型「${xm.label}」的样品。`,
        action: '添加样品',
        onAction: () => openAddSampleSheet(),
      },
    };
  }

  function renderSummaryTableHTML(rows, condList) {
    if (!rows.length) {
      return `<div class="empty">${icon('table') ? `<div class="e-icon">${icon('table')}</div>` : ''}<h3>暂无器件性能汇总</h3><p>当前筛选下没有包含 J–V 数据的样品（如仅录入 SEM/XRD 数据，可在上方切换指标查看）。</p></div>`;
    }
    const maxPce = Math.max(...rows.map((r) => r.pce.mean || 0), 1);
    const statCell = (st, dec) => st.n
      ? `<td class="stat"><b>${P.fmt(st.mean, dec)}${st.sd != null ? ` ± ${P.fmt(st.sd, dec)}` : ''}</b><small>n = ${st.n}</small></td>`
      : '<td class="muted">—</td>';
    return `<div class="tbl-wrap"><table class="tbl">
      <thead><tr>
        <th>实验条件</th>
        <th>Voc (V)</th>
        <th>Jsc (mA/cm²)</th>
        <th>FF (%)</th>
        <th>PCE (%)</th>
        <th class="r">最高样品 Voc (V)</th>
      </tr></thead>
      <tbody>
        ${rows.map((r) => {
          const pct = Math.min(100, Math.round(((r.pce.mean || 0) / Math.max(maxPce * 1.05, 18)) * 100));
          const col = r.color || P.condColor(r.cond, condList);
          return `<tr>
            <td>${condBadge(r.cond, condList)}</td>
            ${statCell(r.voc, 3)}
            ${statCell(r.jsc, 2)}
            ${statCell(r.ff, 1)}
            <td class="stat"><div class="bar-cell ${condCls(r.cond)}" style="--c:${col}"><div class="mini-bar"><i style="width:${pct}%"></i></div><div><b>${P.fmt(r.pce.mean, 2)}${r.pce.sd != null ? ` ± ${P.fmt(r.pce.sd, 2)}` : ''}</b><small>n = ${r.pce.n}</small></div></div></td>
            <td class="r num"><b>${P.fmt(r.voc.max, 3)}</b></td>
          </tr>`;
        }).join('')}
      </tbody>
    </table></div>`;
  }

  function exportSummaryCSV(rows, scan) {
    const header = ['实验条件', 'n', 'Voc 均值 (V)', 'Voc SD (V)', '最高 Voc (V)', 'Jsc 均值 (mA/cm²)', 'Jsc SD', 'FF 均值 (%)', 'FF SD', 'PCE 均值 (%)', 'PCE SD', '数据来源', '批次', '扫描方向', '测量口径', 'Voc n', 'Jsc n', 'FF n', 'PCE n'];
    const src = state.demo ? '合成示例' : '我的数据';
    const body = rows.map((r) => [
      r.cond, r.n,
      P.fmt(r.voc.mean, 4), r.voc.sd != null ? P.fmt(r.voc.sd, 4) : '', P.fmt(r.voc.max, 4),
      P.fmt(r.jsc.mean, 3), r.jsc.sd != null ? P.fmt(r.jsc.sd, 3) : '',
      P.fmt(r.ff.mean, 2), r.ff.sd != null ? P.fmt(r.ff.sd, 2) : '',
      P.fmt(r.pce.mean, 3), r.pce.sd != null ? P.fmt(r.pce.sd, 3) : '',
      src, r.batches, scan, P.metricCaliber('voc'), r.voc.n, r.jsc.n, r.ff.n, r.pce.n,
    ]);
    P.downloadCsv('器件性能汇总.csv', [header, ...body]);
  }

  function bindSummaryExport(btn, rows, scan) {
    btn.disabled = !rows.length;
    if (btn.disabled) btn.title = '当前范围没有 J–V 数据';
    btn.addEventListener('click', () => exportSummaryCSV(rows, scan));
  }

  // Display choices are session-only. Never rewrite sample IDs or grouping keys.
  const axis = { mode: 'full', angle: 'auto', aliases: new Map() };

  function compactCondition(name) {
    const aliases = window.optodeckDesktop?.localOptions?.aliases || {};
    const short = [];
    for (const token of name.split(/[,，]/).map(s => s.trim())) {
      const m = token.match(/^(\+?)(\d+(?:\.\d+)?)%\s*([\p{L}\p{N}()_-]+)$/u);
      if (m) {
        const label = Object.hasOwn(aliases, m[3]) ? aliases[m[3]] : m[3];
        short.push(m[1] + label + m[2]);
      } else if (/^[\p{L}\p{N}_-]{1,12}$/u.test(token)) short.push(token);
      else return name;
    }
    return short.join('-');
  }

  function axisLabels(groups, mode, aliases) {
    const labels = groups.map(g => {
      if (mode === 'ids') return g.points.map(p => p.id).join(', ');
      if (mode === 'short') return compactCondition(g.cond);
      if (mode === 'custom') return aliases.get(g.cond) || g.cond;
      return g.cond;
    });
    // A collision can also involve a literal full name. Revert the entire set
    // rather than silently giving two different conditions the same label.
    if (new Set(labels).size !== labels.length) return null;
    return labels;
  }

  function conditionCard(id, count, zoom = false) {
    return '<article class="card cond-card">' +
      '<div class="card-head"><div><h3>实验条件对比</h3><p>' + count + ' 个样品 · 每个圆点代表一个样品</p></div>' +
      '<div class="tools">' +
      (zoom ? '' : '<button class="gbtn plain sm" type="button" data-zoom>放大</button>') +
      ['svg','png'].map(kind => '<button class="gbtn plain sm" type="button" data-exp="' + kind +
        '" data-target="#' + id + '" data-suffix="-条件对比">' + kind.toUpperCase() + '</button>').join('') +
      (zoom ? '<button class="gbtn tinted sm" type="button" data-close>关闭</button>' : '') +
      '</div></div>' +
      '<div class="cond-toolbar"><label>横轴<select data-label-mode aria-label="横轴显示方式">' +
        '<option value="full">完整条件</option><option value="ids">样品编号</option>' +
        '<option value="short">自动简写</option><option value="custom">自定义简称</option></select></label>' +
        '<button class="gbtn plain sm" type="button" data-edit-labels hidden>编辑简称</button>' +
        '<label>角度<select data-label-angle aria-label="横轴标签角度"><option value="auto">自动</option>' +
        [0,30,35,45,60,90].map(a => '<option value="' + a + '">' + a + '°</option>').join('') +
        '</select></label><span data-scroll-hint hidden>左右滚动查看全部</span></div>' +
      '<p class="cond-notice" hidden></p><div class="chart" id="' + id + '" aria-label="实验条件对比图"></div></article>';
  }

  function editConditionNames(groups, onApply) {
    const dialog = document.createElement('dialog');
    dialog.className = 'cond-editor';
    dialog.setAttribute('aria-label', '编辑横轴简称');
    dialog.innerHTML = '<form><h3>编辑横轴简称</h3><p>仅用于本次打开期间的图表和图片导出，留空显示完整条件。</p>' +
      '<div class="cond-fields">' + groups.map(g => '<label><span>' + esc(g.cond) +
        '</span><input class="input" placeholder="完整条件" value="' + esc(axis.aliases.get(g.cond) || '') + '"></label>').join('') +
      '</div><p role="alert"></p><footer><button type="button" class="gbtn plain" data-cancel>取消</button>' +
      '<button class="gbtn tinted" type="submit">应用简称</button></footer></form>';
    document.body.appendChild(dialog);
    $('[data-cancel]', dialog).onclick = () => dialog.close();
    dialog.onclose = () => { dialog.remove(); onApply(); };
    $('form', dialog).onsubmit = (e) => {
      e.preventDefault();
      const draft = new Map(axis.aliases);
      $$('input', dialog).forEach((input, i) => draft.set(groups[i].cond, input.value.trim()));
      if (!axisLabels(groups, 'custom', draft)) {
        $('[role=alert]', dialog).textContent = '显示名称有重复，请为不同条件填写不同的简称。';
        return;
      }
      axis.aliases = draft;
      axis.mode = 'custom';
      dialog.close();
    };
    dialog.showModal();
  }

  function mountConditions(target, opts, baseName, syncParent = null) {
    const zoom = Boolean(syncParent);
    const card = target.closest('.cond-card');
    const mode = $('[data-label-mode]', card);
    const rotation = $('[data-label-angle]', card);
    const edit = $('[data-edit-labels]', card);
    const notice = $('.cond-notice', card);
    const groups = opts.groups;
    const redraw = () => {
      const names = axisLabels(groups, axis.mode, axis.aliases);
      mode.value = axis.mode;
      rotation.value = axis.angle;
      edit.hidden = axis.mode !== 'custom';
      notice.textContent = !names ? '显示名称重复，当前使用完整条件。' :
        axis.mode === 'ids' ? '同一条件的样品编号合并显示，统计分组保持不变。' :
        axis.mode === 'short' ? '按百分比和名称生成简称，数字保留原百分数。' : '';
      notice.hidden = !notice.textContent || !groups.length;
      charts.render(target, 'cond', {
        ...opts, angle: axis.angle, plotHeight: zoom ? Math.max(300, Math.round(innerHeight * 0.46)) : 232,
        groups: groups.map((g, i) => ({ ...g, label: names ? names[i] : g.cond })),
      });
    };
    const refresh = () => {
      redraw();
      if (syncParent) syncParent();
    };
    mode.onchange = () => {
      if (mode.value === 'custom') return editConditionNames(groups, refresh);
      axis.mode = mode.value;
      refresh();
    };
    rotation.onchange = () => { axis.angle = rotation.value; refresh(); };
    edit.onclick = () => editConditionNames(groups, refresh);
    $('.cond-toolbar', card).hidden = !groups.length;
    redraw();
    if (zoom) return;
    const expand = $('[data-zoom]', card);
    expand.disabled = !groups.length;
    expand.onclick = () => {
      const dialog = document.createElement('dialog');
      dialog.className = 'cond-zoom';
      dialog.setAttribute('aria-label', '放大实验条件对比');
      dialog.innerHTML = conditionCard('zoomChartCond', groups.reduce((total,g) => total + g.n, 0), true);
      document.body.appendChild(dialog);
      const close = () => {
        dialog.close();
        charts.tip.hide();
        const island = $('.island', dialog);
        if (island) document.body.appendChild(island);
        dialog.remove();
      };
      $('[data-close]', dialog).onclick = close;
      dialog.oncancel = event => { event.preventDefault(); close(); };
      dialog.showModal();
      mountConditions($('#zoomChartCond', dialog), opts, baseName, redraw);
      bindChartExports(dialog, baseName);
    };
  }

  function bindChartExports(container, baseName) {
    $$('[data-exp]', container).forEach((btn) => {
      btn.disabled = !charts.chartSvg($(btn.dataset.target, container));
      if (btn.disabled) btn.title = '请先选择有数据的范围';
      btn.addEventListener('click', () => {
        const target = $(btn.dataset.target, container);
        const kind = btn.dataset.exp;
        charts.export(target, baseName + (btn.dataset.suffix || ''), kind);
      });
    });
  }

  /* ---------- Chrome: Sidebar, Topbar, Mobile Tabbar ---------- */
  function buildSidebar() {
    const nav = $('#sideNav');
    nav.innerHTML = '<div class="side-pill" id="sidePill"></div>' + NAV.map((n) => `
      <a class="side-link" href="#${n.id}" data-route="${n.id}">
        ${icon(n.icon)}
        <span>${esc(n.label)}</span>
        ${n.badge ? `<span class="count num" data-badge="${n.badge}"></span>` : ''}
      </a>`).join('');

    $('#sideToggle').innerHTML = icon('sidebar');
    $('#sideToggle').addEventListener('click', () => {
      state.sideCollapsed = !state.sideCollapsed;
      $('#app').classList.toggle('side-collapsed', state.sideCollapsed);
      setTimeout(() => charts.rerenderAll(), 350);
    });
  }

  function buildMobileTabbar() {
    const inner = $('#tabInner');
    const mainTabs = NAV.filter((n) => ['overview', 'mapping', 'batches', 'compare'].includes(n.id));
    inner.innerHTML = '<span class="tab-blob" id="tabBlob"></span>' + mainTabs.map((n) => `
      <a class="tab" href="#${n.id}" data-route="${n.id}">
        ${icon(n.icon)}
        <span>${esc(n.short)}</span>
      </a>`).join('');

    inner.addEventListener('click', (e) => {
      const a = e.target.closest('.tab');
      if (!a) return;
      if ($('#tabbar').classList.contains('mini') && a.classList.contains('active')) {
        e.preventDefault();
        $('#tabbar').classList.remove('mini');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    const more = $('#tabMore');
    more.innerHTML = icon('ellipsis');
    more.addEventListener('click', () => {
      ui.menu(more, [
        { title: '更多页面' },
        { value: 'literature', label: '文献基准', icon: 'literature', selected: state.route === 'literature', action: () => go('literature') },
        { value: 'archive', label: '待匹配数据', icon: 'archive', selected: state.route === 'archive', action: () => go('archive') },
        { value: 'export', label: '数据导出', icon: 'export', selected: state.route === 'export', action: () => go('export') },
        P.maintenance.menu,
        ...P.maintenance.desktopMenus,
        { sep: true },
        { title: '实验分类' },
        ...categoryOptions().map((o) => ({
          value: o.value, label: o.label, selected: state.category === o.value,
          action: () => { state.category = o.value; state.selectedBatch = null; state.selectedSample = null; renderRoute(); },
        })),
        { value: '_newcat', label: '新建分类', icon: 'plus', tint: true, action: openAddCategoryAlert },
        { sep: true },
        { title: '外观主题' },
        { value: 'auto', label: '跟随系统', icon: 'auto', selected: state.theme === 'auto', action: () => { state.theme = 'auto'; saveTheme('auto'); applyTheme(true); } },
        { value: 'light', label: '浅色模式', icon: 'sun', selected: state.theme === 'light', action: () => { state.theme = 'light'; saveTheme('light'); applyTheme(true); } },
        { value: 'dark', label: '深色模式', icon: 'moon', selected: state.theme === 'dark', action: () => { state.theme = 'dark'; saveTheme('dark'); applyTheme(true); } },
      ], { align: 'end', matchWidth: false });
    });
  }

  function updateCategoryCluster() {
    const wrap = $('#catControlWrap');
    const div = $('#catDivider');
    const hide = state.route === 'literature' || state.route === 'mapping';
    wrap.style.display = hide ? 'none' : 'contents';
    div.style.display = hide ? 'none' : '';
    if (hide) return;

    wrap.innerHTML = '';
    const pullBtn = ui.pull({
      cls: 'capsule cat-pull',
      icon: 'folder',
      value: state.category,
      options: categoryOptions(),
      extra: [{ value: '_newcat', label: '新建分类', icon: 'plus', tint: true, action: openAddCategoryAlert }],
      ariaLabel: '实验分类',
      onChange: (v) => {
        state.category = v;
        state.selectedBatch = null;
        state.selectedSample = null;
        renderRoute();
      },
    });
    const iconBtn = document.createElement('button');
    iconBtn.type = 'button';
    iconBtn.className = 'gbtn icon cat-icon';
    iconBtn.setAttribute('aria-label', '实验分类');
    iconBtn.innerHTML = icon('folder', 'sm');
    iconBtn.addEventListener('click', () => {
      ui.menu(iconBtn, [
        { title: '实验分类' },
        ...categoryOptions().map((o) => ({ value: o.value, label: o.label, selected: state.category === o.value })),
        { sep: true },
        { value: '_newcat', label: '新建分类', icon: 'plus', tint: true, action: openAddCategoryAlert },
      ], {
        align: 'end',
        onSelect: (v) => { state.category = v; state.selectedBatch = null; state.selectedSample = null; renderRoute(); },
      });
    });
    wrap.appendChild(pullBtn);
    wrap.appendChild(iconBtn);
  }

  function updateChrome() {
    const meta = routeMeta(state.route);
    $('#crumb').innerHTML = `<span>OptoDeck</span>${icon('chevR', 'xs')}<span>${esc(meta.label)}</span>`;
    $('#compactTitle').textContent = meta.label;
    $('#spaceSub').textContent = P.store.readOnly ? '读取失败 · 已禁止写入' : state.demo
      ? '示例预览 · 本地同步'
      : (window.optodeckDesktop && window.optodeckDesktop.isDesktop ? '桌面端 · 本地持久存储' : '本地存储 · 已就绪');
    $('#demoToggle').checked = state.demo;

    const d = P.db(state);
    const litCount = P.literature().filter((l) => l.verified).length;
    const archCount = (P.store.user.archive || []).length;
    const badgeMap = { batches: d.batches.length, archive: archCount, lit: litCount };
    $$('[data-badge]').forEach((b) => {
      const k = b.dataset.badge;
      b.textContent = badgeMap[k] > 0 ? badgeMap[k] : '';
    });

    // Sidebar pill position
    const links = $$('.side-link', $('#sideNav'));
    links.forEach((a) => a.classList.toggle('active', a.dataset.route === state.route));
    const activeLink = $('.side-link.active', $('#sideNav'));
    const pill = $('#sidePill');
    if (pill && activeLink) {
      pill.style.opacity = '1';
      pill.style.height = activeLink.offsetHeight + 'px';
      pill.style.transform = `translateY(${activeLink.offsetTop}px)`;
    }

    // Mobile tabbar blob
    const tabs = $$('.tab', $('#tabInner'));
    tabs.forEach((t) => t.classList.toggle('active', t.dataset.route === state.route));
    const activeTab = $('.tab.active', $('#tabInner'));
    const blob = $('#tabBlob');
    if (blob) {
      if (activeTab && activeTab.offsetWidth) {
        blob.style.opacity = '1';
        blob.style.width = activeTab.offsetWidth + 'px';
        blob.style.transform = `translateX(${activeTab.offsetLeft}px)`;
        $('#tabInner').style.setProperty('--tx', activeTab.offsetLeft + 'px');
      } else {
        blob.style.opacity = '0';
      }
    }
    $('#tabMore').classList.toggle('active', state.route === 'archive' || state.route === 'export' || state.route === 'literature');
    updateCategoryCluster();
  }

  function setDemoMode(val) {
    state.demo = Boolean(val);
    try { localStorage.setItem(DEMO_LS, state.demo ? '1' : '0'); } catch (_e) { /* ignore */ }
  }

  function bindGlobalTopbar() {
    $('#demoToggle').addEventListener('change', (e) => {
      setDemoMode(e.target.checked);
      state.selectedBatch = null;
      state.selectedSample = null;
      state.compareBatch = 'all';
      state.compareMetricUserPicked = false;
      state.compareHiddenConds = new Set();
      state.compareXAxis = 'batch';
      state.curveBatch = 'all';
      state.curveMethodUserPicked = false;
      state.imgCmpBatch = 'all';
      state.imgCmpHiddenConds = new Set();
      renderRoute();
      ui.toast({
        tone: 'info',
        icon: 'swap',
        title: state.demo ? '已切换至示例数据' : '已切换至我的数据',
        message: state.demo ? '展示 3 个合成制备批次与 12 个样品' : `当前共 ${P.store.user.batches.length} 个个人批次`,
      });
    });

    $('#themeBtn').addEventListener('click', () => {
      const tb = $('#themeBtn');
      ui.menu(tb, [
        { title: '外观模式' },
        { value: 'auto', label: '跟随系统', icon: 'auto', selected: state.theme === 'auto' },
        { value: 'light', label: '浅色模式', icon: 'sun', selected: state.theme === 'light' },
        { value: 'dark', label: '深色模式', icon: 'moon', selected: state.theme === 'dark' },
      ], {
        align: 'end',
        matchWidth: false,
        onSelect: (v) => {
          state.theme = v;
          saveTheme(v);
          applyTheme(true);
        },
      });
    });

    $('#addSampleTopBtn').addEventListener('click', () => openAddSampleSheet());

    let lastY = window.scrollY;
    window.addEventListener('scroll', () => {
      const y = window.scrollY;
      $('#topbar').classList.toggle('scrolled', y > 8);
      $('#topbar').classList.toggle('titled', y > 56);
      if (P.isMobile()) {
        if (y > 90 && y > lastY + 8) $('#tabbar').classList.add('mini');
        else if (y < lastY - 8 || y < 50) $('#tabbar').classList.remove('mini');
      }
      lastY = y;
    }, { passive: true });

    window.addEventListener('resize', () => {
      const activeTab = $('.tab.active', $('#tabInner'));
      const blob = $('#tabBlob');
      if (blob && activeTab && activeTab.offsetWidth) {
        blob.style.width = activeTab.offsetWidth + 'px';
        blob.style.transform = `translateX(${activeTab.offsetLeft}px)`;
      }
      if (!P.isMobile()) $('#tabbar').classList.remove('mini');
    });
  }

  /* ---------- View 1: 实验总览 (#overview) ---------- */
  function renderOverview(root, animate) {
    const d = P.db(state);
    const activeSamples = d.samples;
    const latestDate = d.batches.length ? d.batches[0].date : null;
    const allConds = P.getConditions(activeSamples, state.demo);

    let bestSample = null;
    activeSamples.forEach((s) => {
      const v = P.metricValue(s, 'voc');
      if (v != null && (!bestSample || v > P.metricValue(bestSample, 'voc'))) bestSample = s;
    });
    const bestVoc = bestSample ? P.metricValue(bestSample, 'voc') : null;

    let totalRecs = 0;
    const methodNames = new Set();
    activeSamples.forEach((s) => {
      const recs = P.records(s, d.batchById(s.batch));
      totalRecs += recs.length;
      recs.forEach((r) => methodNames.add(r.method.name));
    });

    const litVerified = P.literature().filter((l) => l.verified);
    const lowLossCount = litVerified.filter((l) => P.lossClass(l.eg, l.voc) === 'hi').length;

    const showRecKpi = !state.demo && bestVoc == null && totalRecs > 0;
    const kpi3HTML = showRecKpi
      ? `<article class="card kpi">
          <div class="k-glow" style="background:var(--orange)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#FFB340,#FF9500)">${icon('peaks', 'sm')}</span><span>表征记录</span></div>
          <div class="k-val"><span data-count="${totalRecs}" data-dec="0">${totalRecs}</span><small>项</small></div>
          <div class="k-foot">${esc(Array.from(methodNames).slice(0, 4).join(' · ') || '已录入表征')}</div>
        </article>`
      : `<article class="card kpi">
          <div class="k-glow" style="background:var(--orange)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#FFB340,#FF9500)">${icon('bolt', 'sm')}</span><span>${state.demo ? '示例最高 Voc' : '最高实测 Voc'}</span></div>
          <div class="k-val">${bestVoc != null ? `<span data-count="${bestVoc}" data-dec="3">${P.fmt(bestVoc, 3)}</span><small>V</small>` : '—<small>V</small>'}</div>
          <div class="k-foot">${bestSample ? `${esc(bestSample.id)} · ${esc(bestSample.cond || '未分组')}` : '等待 J–V 或其他表征'}</div>
        </article>`;

    root.innerHTML = `
      <section class="hero">
        <span class="eyebrow">OPTODECK · OPTOELECTRONIC CHARACTERIZATION WORKBENCH</span>
        <h2>OptoDeck 光电表征工作台</h2>
        <p>面向光电器件与薄膜材料实验室的开源表征工作台。支持 PL/EL 缺陷 Mapping（拉框 ROI / 自动去黑栏）与 2D 光谱热图分析、多模态曲线解析（J–V / PL / XRD / GIWAXS / TRPL）与实验条件对比。</p>
        <div class="hero-actions">
          <button class="gbtn tinted" type="button" data-action="add-sample">${icon('plus', 'sm')}<span>添加样品</span></button>
          <button class="gbtn glass" type="button" data-action="go-mapping">${icon('mapping', 'sm')}<span>PL/EL 缺陷 Mapping</span></button>
          <button class="gbtn glass" type="button" data-action="go-compare">${icon('compare', 'sm')}<span>条件对比</span></button>
        </div>
      </section>

      ${demoPillHTML()}

      <section class="grid-4 mt" aria-label="关键指标">
        <article class="card kpi">
          <div class="k-glow" style="background:var(--indigo)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#7A77FF,#5856D6)">${icon('batches', 'sm')}</span><span>实验批次</span></div>
          <div class="k-val" data-count="${d.batches.length}" data-dec="0">${d.batches.length}</div>
          <div class="k-foot">${latestDate ? `最近批次 · ${esc(latestDate)}` : '添加批次以开始记录'}</div>
        </article>
        <article class="card kpi">
          <div class="k-glow" style="background:var(--teal)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#40C8E0,#007AFF)">${icon('cube', 'sm')}</span><span>样品数量</span></div>
          <div class="k-val" data-count="${activeSamples.length}" data-dec="0">${activeSamples.length}</div>
          <div class="k-foot">${allConds.length} 种实验条件</div>
        </article>
        ${kpi3HTML}
        <article class="card kpi">
          <div class="k-glow" style="background:var(--green)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#4CD964,#28A745)">${icon('literature', 'sm')}</span><span>已核验文献</span></div>
          <div class="k-val"><span data-count="${litVerified.length}" data-dec="0">${litVerified.length}</span><small>篇</small></div>
          <div class="k-foot">${lowLossCount} 篇低电压损耗 (ΔV ≤ 0.38 V)</div>
        </article>
      </section>

      <div class="sec-head">
        <h2>器件性能汇总</h2>
        <span class="sec-sub">AM 1.5G · 100 mW/cm² · 反向扫描 · 样品均值 ± SD</span>
        <div class="tools">
          <button class="gbtn plain sm" type="button" data-action="export-ov-csv">${icon('download', 'sm')}<span>CSV</span></button>
        </div>
      </div>
      <section class="card flush" id="ovSummaryCard"></section>
    `;

    // Count up KPIs on fresh entry
    if (animate) {
      $$('[data-count]', root).forEach((el) => ui.countUp(el, parseFloat(el.dataset.count), parseInt(el.dataset.dec || '0', 10), 800));
    }

    const summaryRows = computeCondSummary(activeSamples, '反向', allConds);
    $('#ovSummaryCard', root).innerHTML = renderSummaryTableHTML(summaryRows, allConds);

    // Actions
    $('[data-action="add-sample"]', root).addEventListener('click', () => openAddSampleSheet());
    $('[data-action="go-mapping"]', root).addEventListener('click', () => go('mapping'));
    $('[data-action="go-compare"]', root).addEventListener('click', () => go('compare'));
    const td = $('[data-action="toggle-demo"]', root);
    if (td) td.addEventListener('click', () => { $('#demoToggle').click(); });
    bindSummaryExport($('[data-action="export-ov-csv"]', root), summaryRows, '反向');
  }

  /* ---------- Delete Helpers (Batches, Samples, Measurements) ---------- */
  function demoReadonlyToast(kind) {
    ui.toast({
      tone: 'info',
      title: `示例${kind}仅供预览，不可删除`,
      message: '关闭顶部「示例数据」开关后，可管理并删除个人实验记录',
    });
  }

  async function deleteBatchWithConfirm(batch) {
    if (!batch) return false;
    if (batch.demo || state.demo) { demoReadonlyToast('批次'); return false; }
    const samplesInBatch = P.store.user.samples.filter((s) => s.batch === batch.id);
    const res = await ui.alert({
      title: `删除批次 ${batch.id}？`,
      message: samplesInBatch.length
        ? `将永久删除该批次及其中 ${samplesInBatch.length} 个样品的所有表征数据与图像文件。`
        : '将从「我的数据」中永久删除该实验批次。',
      actions: [{ label: '取消' }, { label: '删除批次', primary: true, destructive: true }],
    });
    if (res.index !== 1) return false;
    if (!await P.store.change(user => {
      user.samples = user.samples.filter(s => s.batch !== batch.id);
      user.batches = user.batches.filter(b => b !== batch);
    })) return false;
    if (state.selectedBatch === batch.id) {
      state.selectedBatch = null;
      state.selectedSample = null;
    }
    renderRoute();
    ui.toast({ tone: 'info', title: `已删除批次 ${batch.id}` });
    return true;
  }

  function batchCatOptions() {
    const cats = P.store.user.categories || [];
    return [{ value: '__none__', label: '未分类' }].concat(
      cats.map((c) => ({ value: c, label: c }))
    );
  }

  async function moveBatchCategory(batch, newCatVal) {
    if (!batch) return;
    if (batch.demo || state.demo) { demoReadonlyToast('批次'); return; }
    const cat = (!newCatVal || newCatVal === '__none__') ? null : newCatVal;
    if (!await P.store.change((user, edit) => {
      if (cat && !user.categories.includes(cat)) user.categories.push(cat);
      edit(batch).category = cat;
    })) return;
    if (state.category !== 'all') {
      state.category = cat || 'none';
    }
    state.selectedBatch = batch.id;
    renderRoute();
    ui.toast({
      tone: 'success',
      title: cat ? `已移至分类「${cat}」` : '已移至「未分类」',
      message: `批次 ${batch.id}`,
    });
  }

  async function createCategoryAndMoveBatch(batch) {
    if (!batch || batch.demo || state.demo) { demoReadonlyToast('批次'); return; }
    const res = await ui.alert({
      title: '新建实验分类并移入',
      message: `为批次 ${batch.id} 创建并归属到新的课题分类。`,
      input: { placeholder: '如：界面钝化工艺优化' },
      actions: [{ label: '取消' }, { label: '创建并移入', primary: true }],
    });
    if (res.index === 1 && res.input) {
      await moveBatchCategory(batch, res.input);
    }
  }

  async function deleteSampleWithConfirm(sample) {
    if (!sample) return false;
    if (sample.demo || state.demo) { demoReadonlyToast('样品'); return false; }
    const res = await ui.alert({
      title: `删除样品 ${sample.id}？`,
      message: '将同时清理该样品的所有表征参数、图像与原始曲线文件。',
      actions: [{ label: '取消' }, { label: '删除样品', primary: true, destructive: true }],
    });
    if (res.index !== 1) return false;
    if (!await P.store.change(user => {
      user.samples = user.samples.filter(s => s !== sample);
    })) return false;
    if (state.selectedSample === sample.id) state.selectedSample = null;
    renderRoute();
    ui.toast({ tone: 'info', title: `已删除样品 ${sample.id}` });
    return true;
  }

  async function deleteMeasurementWithConfirm(sample, methId) {
    if (!sample) return false;
    if (sample.demo || state.demo) { demoReadonlyToast('表征数据'); return false; }
    const meth = P.methodById(methId);
    if (!meth) return false;
    const res = await ui.alert({
      title: `删除 ${sample.id} 的 ${meth.name} 数据？`,
      message: '将移除该项表征的参数、已导入原始曲线及关联图像，不影响该样品的其他表征记录。',
      actions: [{ label: '取消' }, { label: '删除数据', primary: true, destructive: true }],
    });
    if (res.index !== 1) return false;

    if (!await P.store.change((user, edit) => P.removeMethod(edit(sample), meth))) return false;
    if (state.sampleMethodFilter === methId) state.sampleMethodFilter = 'all';

    renderRoute();
    ui.toast({ tone: 'info', title: `已删除 ${meth.name} 数据`, message: `样品 ${sample.id}` });
    return true;
  }

  /* ---------- View 2: 实验批次 (#batches) ---------- */
  function renderBatches(root) {
    const d = P.db(state);
    if (!d.batches.length) {
      root.innerHTML = `
        <div class="page-head">
          <div>
            <h1 class="large-title">实验批次</h1>
            <p class="page-sub">按批次管理样品编号、制备条件、表征参数及原始数据与电镜图像。</p>
            ${demoPillHTML()}
          </div>
          <div class="page-actions">
            <button class="gbtn tinted" type="button" data-action="new-batch">${icon('plus', 'sm')}<span>新建批次</span></button>
          </div>
        </div>
        <div class="card"><div class="empty">
          <div class="e-icon">${icon('batches')}</div>
          <h3>暂无实验批次</h3>
          <p>点击右上角新建批次，或直接点击顶部「添加样品」录入样品与 SEM / XRD / J–V 数据。</p>
          <button class="gbtn tinted" type="button" data-action="new-batch-empty">${icon('plus', 'sm')}<span>新建批次</span></button>
        </div></div>`;
      $$('[data-action^="new-batch"]', root).forEach((b) => b.addEventListener('click', openAddBatchSheet));
      const td = $('[data-action="toggle-demo"]', root);
      if (td) td.addEventListener('click', () => { $('#demoToggle').click(); });
      return;
    }

    if (!state.selectedBatch || !d.batches.some((b) => b.id === state.selectedBatch)) {
      state.selectedBatch = d.batches[0].id;
      state.selectedSample = null;
    }
    const curBatch = d.batchById(state.selectedBatch) || d.batches[0];
    const batchSamples = d.samples.filter((s) => s.batch === curBatch.id);
    const batchConds = P.getConditions(d.samples, state.demo);
    const curSample = state.selectedSample ? batchSamples.find((s) => s.id === state.selectedSample) : null;
    if (state.selectedSample && !curSample) state.selectedSample = null;

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="large-title">实验批次</h1>
          <p class="page-sub">按批次管理样品编号、制备条件、表征参数及原始数据与电镜图像。</p>
          ${demoPillHTML()}
        </div>
        <div class="page-actions">
          <button class="gbtn tinted" type="button" data-action="new-batch">${icon('plus', 'sm')}<span>新建批次</span></button>
        </div>
      </div>

      <div class="split">
        <aside class="card batch-list" aria-label="批次列表">
          <div class="list-head"><span>批次列表</span><span class="num">${d.batches.length}</span></div>
          <div class="list">
            ${d.batches.map((b) => {
              const cnt = d.samples.filter((s) => s.batch === b.id).length;
              const parts = (b.date || '').split('-');
              const mo = parts[1] ? `${parseInt(parts[1], 10)}月` : '—';
              const day = parts[2] || '—';
              const sel = b.id === curBatch.id;
              const catText = !b.demo && state.category === 'all' ? ` · ${b.category || '未分类'}` : '';
              return `<div class="row clickable-row ${sel ? 'selected' : ''}" role="button" tabindex="0" data-batch="${esc(b.id)}" aria-pressed="${sel}">
                <span class="bdate"><small>${esc(mo)}</small><b>${esc(day)}</b></span>
                <span class="r-main">
                  <span class="r-title">${esc(b.id)}</span>
                  <span class="r-sub">${esc(b.date)} · ${cnt} 个样品${esc(catText)}</span>
                </span>
                <span class="r-trail">
                  <button class="row-del-btn ${b.demo ? 'readonly' : ''}" type="button" data-del-batch="${esc(b.id)}" title="${b.demo ? '示例数据不可删除' : '删除批次 ' + esc(b.id)}" aria-label="删除批次 ${esc(b.id)}">${icon('trash', 'sm')}</button>
                  ${icon('chevR')}
                </span>
              </div>`;
            }).join('')}
          </div>
        </aside>

        <section class="card nav-stack" id="batchDetailPane"></section>
      </div>
    `;

    const td = $('[data-action="toggle-demo"]', root);
    if (td) td.addEventListener('click', () => { $('#demoToggle').click(); });
    $('[data-action="new-batch"]', root).addEventListener('click', openAddBatchSheet);
    $$('[data-del-batch]', root).forEach((delBtn) => {
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const b = d.batchById(delBtn.dataset.delBatch);
        if (b) deleteBatchWithConfirm(b);
      });
    });
    $$('[data-batch]', root).forEach((row) => {
      const selectIt = () => {
        state.selectedBatch = row.dataset.batch;
        state.selectedSample = null;
        state.sampleNavDir = null;
        state.sampleMethodFilter = 'all';
        renderBatches(root);
      };
      row.addEventListener('click', (e) => {
        if (e.target.closest('[data-del-batch]')) return;
        selectIt();
      });
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectIt(); }
      });
    });

    const pane = $('#batchDetailPane', root);
    const animCls = state.sampleNavDir === 'push' ? 'push' : state.sampleNavDir === 'pop' ? 'pop' : '';
    state.sampleNavDir = null;

    if (!curSample) {
      const pImgs = Array.isArray(curBatch.purposeImages) ? curBatch.purposeImages : [];
      const protoImgs = Array.isArray(curBatch.protocolImages) ? curBatch.protocolImages : [];
      const hasPlan = Boolean((curBatch.purpose && curBatch.purpose.trim()) || (curBatch.protocol && curBatch.protocol.trim()) || pImgs.length || protoImgs.length);
      const allPlanLightboxItems = [
        ...pImgs.map((im) => ({ storageKey: im.storageKey, previewKey: im.previewKey, name: im.name, caption: im.caption, mime: im.mime, meta: `${curBatch.id} · 实验目的` })),
        ...protoImgs.map((im) => ({ storageKey: im.storageKey, previewKey: im.previewKey, name: im.name, caption: im.caption, mime: im.mime, meta: `${curBatch.id} · 实验方案` })),
      ];

      pane.innerHTML = `<div class="nav-page ${animCls}">
        <div class="detail-head">
          <div>
            <h2>${esc(curBatch.id)}</h2>
            <p>${esc(curBatch.date)}${curBatch.topic ? ' · ' + esc(curBatch.topic) : ''}${curBatch.note ? ' · ' + esc(curBatch.note) : ''}</p>
            <div class="batch-meta-bar">
              <div id="batchCatPullSlot"></div>
              <button class="gbtn plain sm br-jump-pill" type="button" data-action="jump-results">${icon('flask', 'sm')}<span>实验结果与表征分析</span></button>
            </div>
          </div>
          <div class="tools">
            ${!curBatch.demo ? `<button class="gbtn plain sm" type="button" data-action="edit-batch">${icon('edit', 'sm')}<span>编辑方案/批次</span></button>` : ''}
            <button class="gbtn plain sm" type="button" data-action="add-to-batch">${icon('plus', 'sm')}<span>添加样品</span></button>
            <button class="gbtn plain sm destructive ${curBatch.demo ? 'readonly' : ''}" type="button" data-action="del-batch" title="${curBatch.demo ? '示例数据不可删除' : '删除该批次'}">${icon('trash', 'sm')}<span>删除批次</span></button>
          </div>
        </div>

        ${hasPlan ? `
          <div class="batch-plan-card" id="batchPlanCard">
            <div class="bp-head">
              <div class="bp-title">${icon('doc', 'sm')}<span>实验目的与方案</span></div>
              <div class="tools">
                ${!curBatch.demo ? `<button class="gbtn plain sm" type="button" data-action="edit-batch-plan">${icon('edit', 'sm')}<span>编辑</span></button>` : ''}
                <button class="gbtn plain sm" type="button" data-action="toggle-plan" aria-expanded="true">收起</button>
              </div>
            </div>
            <div class="bp-grid">
              <div class="bp-sec">
                <div class="bp-label">实验目的</div>
                ${curBatch.purpose && curBatch.purpose.trim() ? `<div class="bp-text">${esc(curBatch.purpose)}</div>` : (!pImgs.length ? '<div class="bp-empty">未填写实验目的</div>' : '')}
                ${pImgs.length ? `<div class="plan-thumbs">
                  ${pImgs.map((im, ii) => {
                    const key = im.previewKey || im.storageKey;
                    return `<button type="button" class="plan-thumb" data-plan-lb="${ii}" title="${esc(im.caption || im.name)}">
                      <img data-media-key="${esc(key)}" data-media-mime="${esc(im.mime || '')}" alt="${esc(im.caption || im.name)}">
                      ${im.caption ? `<span>${esc(im.caption)}</span>` : ''}
                    </button>`;
                  }).join('')}
                </div>` : ''}
              </div>
              <div class="bp-sec">
                <div class="bp-label">实验方案</div>
                ${curBatch.protocol && curBatch.protocol.trim() ? `<div class="bp-text">${esc(curBatch.protocol)}</div>` : (!protoImgs.length ? '<div class="bp-empty">未填写实验方案</div>' : '')}
                ${protoImgs.length ? `<div class="plan-thumbs">
                  ${protoImgs.map((im, ii) => {
                    const key = im.previewKey || im.storageKey;
                    const lbIdx = pImgs.length + ii;
                    return `<button type="button" class="plan-thumb" data-plan-lb="${lbIdx}" title="${esc(im.caption || im.name)}">
                      <img data-media-key="${esc(key)}" data-media-mime="${esc(im.mime || '')}" alt="${esc(im.caption || im.name)}">
                      ${im.caption ? `<span>${esc(im.caption)}</span>` : ''}
                    </button>`;
                  }).join('')}
                </div>` : ''}
              </div>
            </div>
          </div>
        ` : (!curBatch.demo ? `
          <div class="batch-plan-empty">
            <div>${icon('doc', 'sm')}<span>尚未记录本批次的实验目的与实验方案（支持文字和图片导入）</span></div>
            <button class="gbtn plain sm" type="button" data-action="edit-batch-plan">${icon('plus', 'sm')}<span>记录目的与方案</span></button>
          </div>
        ` : '')}

        ${batchSamples.length ? `<div class="tbl-wrap batch-samples-tbl"><table class="tbl" aria-label="批次样品">
          <thead><tr>
            <th>样品编号</th>
            <th>实验条件</th>
            <th>关键制备参数</th>
            <th>表征记录</th>
            <th class="r">测量</th>
            <th class="act"></th>
            <th class="chev"></th>
          </tr></thead>
          <tbody>
            ${batchSamples.map((s) => {
              const recs = P.records(s, curBatch);
              const prep = P.samplePrepParams(s);
              const prepText = prep.slice(0, 3).map((p) => `${p.name}: ${p.value}${p.unit ? ' ' + p.unit : ''}`).join(' · ');
              const mtags = recs.map((r) => {
                const suffix = r.imageCount ? ` 图×${r.imageCount}` : r.hasRealCurve ? ' 曲线' : '';
                return `<span class="mtag" style="--c:${r.method.color}">${esc(r.method.name + suffix)}</span>`;
              }).join('');
              return `<tr class="clickable" data-sample="${esc(s.id)}">
                <td class="id">${esc(s.id)}</td>
                <td>${condBadge(s.cond, batchConds)}</td>
                <td class="muted">${esc(prepText || (s.eg != null ? `Eg ${s.eg} eV` : '—'))}</td>
                <td><div class="mtag-row">${mtags || '<span class="muted">待导入</span>'}</div></td>
                <td class="r num"><span class="meas">${recs.length}</span></td>
                <td class="act"><button class="row-del-btn ${s.demo ? 'readonly' : ''}" type="button" data-del-row-sample="${esc(s.id)}" title="${s.demo ? '示例数据不可删除' : '删除样品 ' + esc(s.id)}" aria-label="删除样品 ${esc(s.id)}">${icon('trash', 'sm')}</button></td>
                <td class="chev">${icon('chevR')}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table></div>` : `<div class="empty">
          <div class="e-icon">${icon('cube')}</div>
          <h3>该批次暂无样品</h3>
          <p>点击右上角为 ${esc(curBatch.id)} 录入第一个样品，支持 SEM / XRD / J–V 等任意表征组合。</p>
          <button class="gbtn tinted sm" type="button" data-action="add-to-batch-empty">${icon('plus', 'sm')}<span>添加样品</span></button>
        </div>`}

        <div id="batchResultsSlot" class="batch-results-slot"></div>
      </div>`;

      if (P.results) {
        P.results.renderBatchResultsSection($('#batchResultsSlot', pane), curBatch, batchSamples, {
          condList: batchConds,
          onOpenMeasurement: (sample, methId) => openAddMeasurementSheet(sample, curBatch, methId),
          onDataChanged: (deletedMethId) => {
            if (deletedMethId && state.sampleMethodFilter === deletedMethId) state.sampleMethodFilter = 'all';
            renderRoute(false);
          },
        });
      }

      const jumpResBtn = $('[data-action="jump-results"]', pane);
      if (jumpResBtn) {
        jumpResBtn.addEventListener('click', () => {
          const targetEl = $('#batchResultsSlot', pane);
          if (targetEl) targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }

      if (P.media) P.media.hydrateImages(pane);

      const catSlot = $('#batchCatPullSlot', pane);
      if (catSlot) {
        catSlot.appendChild(ui.pull({
          cls: 'capsule',
          icon: 'folder',
          prefix: '分类',
          value: curBatch.demo ? '__none__' : (curBatch.category || '__none__'),
          options: curBatch.demo ? [{ value: '__none__', label: '示例预设' }] : batchCatOptions(),
          extra: curBatch.demo ? [] : [{ value: '_new_and_move', label: '新建分类并移入', icon: 'plus', tint: true, action: () => createCategoryAndMoveBatch(curBatch) }],
          disabled: Boolean(curBatch.demo),
          ariaLabel: '移动批次分类',
          onChange: (v) => moveBatchCategory(curBatch, v),
        }));
      }

      $$('[data-action="edit-batch"], [data-action="edit-batch-plan"]', pane).forEach((b) => {
        b.addEventListener('click', () => openAddBatchSheet(curBatch));
      });
      const tpBtn = $('[data-action="toggle-plan"]', pane);
      const planCard = $('#batchPlanCard', pane);
      if (tpBtn && planCard) {
        tpBtn.addEventListener('click', () => {
          const collapsed = planCard.classList.toggle('collapsed');
          tpBtn.textContent = collapsed ? '展开' : '收起';
          tpBtn.setAttribute('aria-expanded', String(!collapsed));
        });
      }
      $$('[data-plan-lb]', pane).forEach((btn) => {
        btn.addEventListener('click', () => {
          ui.lightbox(allPlanLightboxItems, parseInt(btn.dataset.planLb || '0', 10));
        });
      });

      $$('[data-action^="add-to-batch"]', pane).forEach((b) => b.addEventListener('click', () => openAddSampleSheet(curBatch.id)));
      const delBatchBtn = $('[data-action="del-batch"]', pane);
      if (delBatchBtn) delBatchBtn.addEventListener('click', () => deleteBatchWithConfirm(curBatch));
      $$('[data-del-row-sample]', pane).forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const s = batchSamples.find((x) => x.id === btn.dataset.delRowSample);
          if (s) deleteSampleWithConfirm(s);
        });
      });
      $$('tr[data-sample]', pane).forEach((tr) => {
        tr.addEventListener('click', (e) => {
          if (e.target.closest('[data-del-row-sample]')) return;
          state.selectedSample = tr.dataset.sample;
          state.sampleNavDir = 'push';
          state.sampleMethodFilter = 'all';
          renderBatches(root);
        });
      });
    } else {
      // Sample Detail view
      const recs = P.records(curSample, curBatch);
      const visibleRecs = state.sampleMethodFilter === 'all'
        ? recs
        : recs.filter((r) => r.method.id === state.sampleMethodFilter);
      const hasAnyCurve = recs.some((r) => !r.method.noCurve && (r.hasRealCurve || curSample.demo || r.params.length));
      const prepList = P.samplePrepParams(curSample);
      const hasJv = recs.some((r) => r.method.id === 'jv');

      pane.innerHTML = `<div class="nav-page ${animCls}">
        <button class="back-btn" type="button" data-action="back-batch">
          ${icon('chevL')}<span>${esc(curBatch.id)}</span>
        </button>

        <div class="detail-head">
          <div>
            <h2>样品 ${esc(curSample.id)}</h2>
            <p>${esc(curSample.note || '实验样品记录')}</p>
          </div>
          <div class="tools">
            ${!curSample.demo ? `<button class="gbtn tinted sm" type="button" data-action="add-meas">${icon('plus', 'sm')}<span>导入/添加表征</span></button>` : ''}
            ${hasAnyCurve ? `<button class="gbtn plain sm" type="button" data-action="view-sample-curves">${icon('chart', 'sm')}<span>查看曲线</span></button>` : ''}
            ${!curSample.demo ? `<button class="gbtn plain sm" type="button" data-action="edit-sample">${icon('edit', 'sm')}<span>编辑</span></button>` : ''}
            <button class="gbtn plain sm destructive ${curSample.demo ? 'readonly' : ''}" type="button" data-action="del-sample" title="${curSample.demo ? '示例数据不可删除' : '删除样品'}">${icon('trash', 'sm')}<span>删除样品</span></button>
          </div>
        </div>

        <div class="meta-row">
          ${condBadge(curSample.cond, batchConds)}
          ${prepList.map((p) => `<span class="meta">${icon('tag')}<span>${esc(p.name)}</span><b>${esc(p.value)}${p.unit ? ' ' + esc(p.unit) : ''}</b></span>`).join('')}
          ${curSample.eg != null && curSample.eg !== '' ? `<span class="meta">${icon('sparkle')}<span>Eg</span><b>${esc(curSample.eg)} eV</b></span>` : ''}
          ${hasJv ? `<span class="meta"><span>扫描</span><b>${esc(curSample.scan || '反向')}</b></span>` : ''}
        </div>

        ${recs.length ? `
          <div class="chips" role="group" aria-label="表征方法筛选">
            <button class="chip ${state.sampleMethodFilter === 'all' ? 'on' : ''}" type="button" data-mfilter="all">
              <span>全部</span><span class="ccount">${recs.length}</span>
            </button>
            ${recs.map((r) => `
              <button class="chip ${state.sampleMethodFilter === r.method.id ? 'on' : ''}" type="button" data-mfilter="${r.method.id}" style="--c:${r.method.color}">
                <span class="cdot"></span><span>${esc(r.method.name)}</span><span class="ccount">1</span>
              </button>`).join('')}
          </div>

          <div class="list mt" aria-label="表征记录">
            ${visibleRecs.map((r) => `
              <div class="row rec-row clickable-row" role="button" tabindex="0" data-rec="${r.method.id}">
                <span class="sq" style="background:${r.method.color}">${icon(r.method.icon)}</span>
                <span class="r-main">
                  <span class="r-title">
                    <span>${esc(r.method.name)}</span>
                    <span class="muted" style="font-weight:500;font-size:13px">${esc(r.date)}</span>
                    ${r.file ? `<span class="file-tag">${icon(r.imageCount && !r.hasRealCurve ? 'image' : 'chart', 'xs')}${esc(r.file)}</span>` : '<span class="file-tag">—</span>'}
                  </span>
                  <span class="r-sub">${esc(r.caliber)}${r.sub ? ' · ' + esc(r.sub) : ''}${r.note ? ' · ' + esc(r.note) : ''}</span>
                  ${r.params.length ? `<span class="r-params">
                    ${r.params.map((p) => `<span>${esc(p.label)} <b>${P.fmtSmart(p.value, 4)}${p.unit ? ' ' + esc(p.unit) : ''}</b></span>`).join('')}
                  </span>` : ''}
                  ${r.images && r.images.length ? `<div class="rec-thumbs">
                    ${r.images.slice(0, 4).map((img, ii) => {
                      const key = img.previewKey || img.storageKey;
                      return `<button class="rec-thumb" type="button" data-thumb-meth="${r.method.id}" data-thumb-idx="${ii}" title="${esc(img.caption || img.name)}">
                        <img data-media-key="${esc(key)}" data-media-mime="${esc(img.mime || '')}" alt="${esc(img.caption || img.name)}">
                      </button>`;
                    }).join('')}
                    ${r.images.length > 4 ? `<span class="rec-thumb-more">+${r.images.length - 4}</span>` : ''}
                  </div>` : ''}
                </span>
                <span class="r-trail">
                  <button class="row-del-btn ${curSample.demo ? 'readonly' : ''}" type="button" data-del-rec="${r.method.id}" title="${curSample.demo ? '示例数据不可删除' : '删除 ' + esc(r.method.name) + ' 数据'}" aria-label="删除 ${esc(r.method.name)} 数据">${icon('trash', 'sm')}</button>
                  ${icon('chevR')}
                </span>
              </div>`).join('')}
          </div>
        ` : `<div class="empty">
          <div class="e-icon">${icon('image')}</div>
          <h3>暂无表征记录</h3>
          <p>该样品尚未导入测量数据或电镜图片。</p>
          ${!curSample.demo ? `<button class="gbtn tinted sm" type="button" data-action="add-meas-empty">${icon('upload', 'sm')}<span>导入 SEM / XRD / J–V 数据与图</span></button>` : ''}
        </div>`}
      </div>`;

      if (P.media) P.media.hydrateImages(pane);

      $('[data-action="back-batch"]', pane).addEventListener('click', () => {
        state.selectedSample = null;
        state.sampleNavDir = 'pop';
        renderBatches(root);
      });
      const vsc = $('[data-action="view-sample-curves"]', pane);
      if (vsc) vsc.addEventListener('click', () => {
        const firstCurveRec = recs.find((r) => !r.method.noCurve && (r.hasRealCurve || curSample.demo || r.params.length));
        state.curveMethodUserPicked = true;
        go('compare', {
          compareTab: 'curves',
          curveMethod: firstCurveRec ? firstCurveRec.method.id : 'xrd',
          curveSamples: [curSample.id],
          curveScan: curSample.scan || '反向',
        });
      });
      $$('[data-action^="add-meas"]', pane).forEach((b) => b.addEventListener('click', () => openAddMeasurementSheet(curSample, curBatch)));
      const edBtn = $('[data-action="edit-sample"]', pane);
      if (edBtn) edBtn.addEventListener('click', () => openAddSampleSheet(curBatch.id, curSample));
      const delBtn = $('[data-action="del-sample"]', pane);
      if (delBtn) delBtn.addEventListener('click', () => deleteSampleWithConfirm(curSample));
      $$('[data-del-rec]', pane).forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteMeasurementWithConfirm(curSample, btn.dataset.delRec);
        });
      });
      $$('[data-mfilter]', pane).forEach((btn) => {
        btn.addEventListener('click', () => {
          const mid = btn.dataset.mfilter;
          state.sampleMethodFilter = (state.sampleMethodFilter === mid && mid !== 'all') ? 'all' : mid;
          renderBatches(root);
        });
      });
      $$('[data-thumb-meth]', pane).forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const rec = recs.find((r) => r.method.id === btn.dataset.thumbMeth);
          if (!rec || !rec.images.length) return;
          const idx = parseInt(btn.dataset.thumbIdx || '0', 10);
          ui.lightbox(rec.images.map((im) => ({
            storageKey: im.storageKey,
            previewKey: im.previewKey,
            name: im.name,
            caption: im.caption,
            mime: im.mime,
            meta: `${curSample.id} · ${rec.method.name}`,
          })), idx);
        });
      });
      $$('[data-rec]', pane).forEach((row) => {
        const openIt = () => {
          const rec = recs.find((r) => r.method.id === row.dataset.rec);
          if (rec) openMeasurementSheet(curSample, curBatch, rec);
        };
        row.addEventListener('click', (e) => {
          if (e.target.closest('[data-del-rec]')) return;
          openIt();
        });
        row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openIt(); } });
      });
    }
  }

  /* ---------- View 3: 待匹配数据 (#archive) ---------- */
  function renderArchive(root) {
    const items = P.store.user.archive || [];
    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="large-title">待匹配数据</h1>
          <p class="page-sub">集中暂存尚未归属到实验批次/样品的测量文件、SEM/XRD 图件与历史参数。</p>
        </div>
        <div class="page-actions">
          <button class="gbtn tinted" type="button" data-action="import-archive">${icon('tray', 'sm')}<span>导入数据</span></button>
        </div>
      </div>

      <div class="callout">
        ${icon('info')}
        <div>核对出处和原标识后，点击「匹配」关联或合并到已有实验批次和样品（支持 SEM、XRD、J–V 等多种表征）。</div>
      </div>

      <div class="mt" id="archiveBody"></div>
    `;

    const body = $('#archiveBody', root);
    if (!items.length) {
      body.innerHTML = `<div class="card"><div class="empty">
        <div class="e-icon">${icon('archive')}</div>
        <h3>暂无待匹配资料</h3>
        <p>导入待核对批次和样品编号的历史测试文件、图像或数值。</p>
        <button class="gbtn tinted" type="button" data-action="import-archive-empty">${icon('tray', 'sm')}<span>导入数据</span></button>
      </div></div>`;
    } else {
      body.innerHTML = `<div class="stack">${items.map((it) => `
        <article class="card">
          <div class="card-head">
            <div>
              <h3>${esc(it.label || it.id)}</h3>
              <p>${esc(it.source || '导入资料')} · ${esc(it.methodName || (P.methodById(it.methodId) && P.methodById(it.methodId).name) || 'J–V')} · ${esc(it.date || '待核对日期')}</p>
            </div>
            <div class="tools">
              ${it.cond ? condBadge(it.cond) : ''}
              <button class="gbtn tinted sm" type="button" data-match="${esc(it.id)}">匹配</button>
              <button class="gbtn plain sm destructive" type="button" data-del-arch="${esc(it.id)}" aria-label="删除">${icon('trash', 'sm')}</button>
            </div>
          </div>
          <div class="meta-row" style="margin-bottom:0">
            ${it.voc != null ? `<span class="meta"><span>Voc</span><b>${esc(it.voc)} V</b></span>` : ''}
            ${it.jsc != null ? `<span class="meta"><span>Jsc</span><b>${esc(it.jsc)} mA/cm²</b></span>` : ''}
            ${it.ff != null ? `<span class="meta"><span>FF</span><b>${esc(it.ff)} %</b></span>` : ''}
            ${it.xrdPeak != null ? `<span class="meta"><span>主峰 2θ</span><b>${esc(it.xrdPeak)} °</b></span>` : ''}
            ${it.xrdFwhm != null ? `<span class="meta"><span>FWHM</span><b>${esc(it.xrdFwhm)} °</b></span>` : ''}
            ${it.giwaxsQ != null ? `<span class="meta"><span>主峰 q</span><b>${esc(it.giwaxsQ)} Å⁻¹</b></span>` : ''}
            ${it.giwaxsOopIp != null ? `<span class="meta"><span>OOP/IP</span><b>${esc(it.giwaxsOopIp)}</b></span>` : ''}
            ${it.giwaxsFh != null ? `<span class="meta"><span>Herman f_H</span><b>${esc(it.giwaxsFh)}</b></span>` : ''}
            ${it.grain != null ? `<span class="meta"><span>晶粒尺寸</span><b>${esc(it.grain)} nm</b></span>` : ''}
            ${it.curveMeta ? `<span class="meta">${icon('chart', 'xs')}<span>曲线 ${it.curveMeta.pointCount} 点</span></span>` : ''}
            ${it.files && it.files.length ? `<span class="meta">${icon('image', 'xs')}<span>附件 ${it.files.length} 个</span></span>` : ''}
            ${it.note ? `<span class="meta"><span>备注</span><b>${esc(it.note)}</b></span>` : ''}
          </div>
        </article>`).join('')}</div>`;

      $$('[data-match]', body).forEach((b) => {
        b.addEventListener('click', () => {
          const item = items.find((x) => x.id === b.dataset.match);
          if (item) openMatchArchiveSheet(item);
        });
      });
      $$('[data-del-arch]', body).forEach((b) => {
        b.addEventListener('click', async () => {
          const item = items.find((x) => x.id === b.dataset.delArch);
          const res = await ui.alert({
            title: '删除待匹配资料？',
            message: '此操作将从待匹配列表中移除该条导入记录及其关联附件。',
            actions: [{ label: '取消' }, { label: '删除', primary: true, destructive: true }],
          });
          if (res.index === 1) {
            if (!item || !await P.store.change(user => {
              user.archive = user.archive.filter(x => x !== item);
            })) return;
            renderArchive(root);
            updateChrome();
          }
        });
      });
    }

    $$('[data-action^="import-archive"]', root).forEach((b) => b.addEventListener('click', openImportArchiveSheet));
  }

  /* ---------- View 4: 条件对比 (#compare) ---------- */
  function renderCompare(root) {
    const d = P.db(state);
    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="large-title">条件对比</h1>
          <p class="page-sub">选择批次、实验条件和表征口径，比较指标分布、原始光谱/衍射曲线与电镜图像。</p>
          ${demoPillHTML()}
        </div>
        <div class="page-actions" id="cmpSegWrap"></div>
      </div>
      <div id="cmpBody"></div>
    `;

    const td = $('[data-action="toggle-demo"]', root);
    if (td) td.addEventListener('click', () => { $('#demoToggle').click(); });

    const seg = ui.segmented({
      value: state.compareTab,
      options: [
        { value: 'metrics', label: '指标比较' },
        { value: 'curves', label: '原始曲线' },
        { value: 'images', label: '图像对比' },
      ],
      onChange: (v) => {
        state.compareTab = v;
        charts.tip.hide();
        renderCompareBody($('#cmpBody', root), d);
      },
    });
    $('#cmpSegWrap', root).appendChild(seg);
    renderCompareBody($('#cmpBody', root), d);
  }

  function comparisonScope(d) {
    const batches = state.compareBatch === 'all' ? d.batches : d.batches.filter((b) => b.id === state.compareBatch);
    const batchIds = new Set(batches.map((b) => b.id));
    const scopedSamples = d.samples.filter((s) => batchIds.has(s.batch));
    const allConds = P.getConditions(scopedSamples, state.demo);
    const activeConds = activeCondsFor(scopedSamples, state.compareHiddenConds);

    if (!state.compareMetricUserPicked) {
      state.compareMetric = pickDefaultMetric(scopedSamples, 'auto');
    } else if (!P.metricDef(state.compareMetric, scopedSamples)) {
      state.compareMetric = pickDefaultMetric(scopedSamples, 'auto');
    }

    const m = P.metricDef(state.compareMetric, scopedSamples) || P.METRICS.voc;
    const isJv = m.method === 'jv';
    const samples = scopedSamples.filter((s) => activeConds.includes(s.cond || '未分组'));
    const validSamples = samples.filter((s) => (!isJv || (s.scan || '反向') === state.compareScan) && Number.isFinite(P.metricValue(s, state.compareMetric)));

    const dynPrep = P.dynamicPrepMetrics(scopedSamples);
    const axisOpts = [{ value: 'batch', label: '批次' }];
    dynPrep.forEach((dm) => {
      axisOpts.push({ value: dm.key, label: dm.unit ? `${dm.label} (${dm.unit})` : dm.label });
    });
    if (!axisOpts.some((o) => o.value === state.compareXAxis)) {
      state.compareXAxis = 'batch';
    }

    const sumRows = computeCondSummary(samples, state.compareScan, activeConds);
    return { batches, scopedSamples, allConds, activeConds, m, isJv, samples, validSamples, axisOpts, sumRows };
  }

  function renderCompareBody(container, d) {
    if (state.compareTab === 'metrics') {
      const { batches, scopedSamples, allConds, activeConds, m, isJv, samples, validSamples, axisOpts, sumRows } = comparisonScope(d);
      const isParamAxis = state.compareXAxis !== 'batch';
      const xAxisDef = isParamAxis ? P.metricDef(state.compareXAxis, scopedSamples) : null;
      const rightTitle = isParamAxis
        ? `${m.label} 与 ${xAxisDef ? xAxisDef.label : '制备参数'} 的关系`
        : `${m.label} 批次趋势`;
      const rightSub = isParamAxis
        ? '仅绘制同时具备指标与数值型制备参数的样品'
        : '按批次日期排序 · 同条件样品均值';

      container.innerHTML = `
        <section class="card filter-card" id="cmpFilters">
          <div class="field"><label>实验批次</label><div id="cmpBatchSlot"></div></div>
          <div class="field"><label>分析指标</label><div id="cmpMetricSlot"></div></div>
          <div class="field"><label>测量口径</label><div id="cmpCalSlot"></div></div>
          <div class="field ${isJv ? '' : 'hidden'}"><label>J–V 扫描方向</label><div id="cmpScanSlot"></div></div>
          <div class="field"><label>趋势横轴</label><div id="cmpAxisSlot"></div></div>
        </section>

        <div class="toolbar-row">
          <div class="chips" role="group" aria-label="实验条件筛选">
            ${allConds.map((cid) => {
              const on = activeConds.includes(cid);
              const col = P.condColor(cid, allConds);
              return `<button class="chip ${condCls(cid)} ${on ? 'on' : ''}" type="button" data-cond="${esc(cid)}" style="--c:${col}" aria-pressed="${on}">
                <span class="cdot"></span><span>${esc(cid)}</span>
              </button>`;
            }).join('')}
          </div>
          <span class="count"><b>${validSamples.length}</b> 个样品参与统计</span>
        </div>

        <section class="grid-2 cond-pair">
          ${conditionCard('cmpChartCond', validSamples.length)}

          <article class="card">
            <div class="card-head">
              <div>
                <h3>${esc(rightTitle)}</h3>
                <p>${esc(rightSub)}</p>
              </div>
              <div class="tools">
                <button class="gbtn plain sm" type="button" data-exp="svg" data-target="#cmpChartTrend" data-suffix="-${isParamAxis ? '参数关联' : '批次趋势'}">SVG</button>
                <button class="gbtn plain sm" type="button" data-exp="png" data-target="#cmpChartTrend" data-suffix="-${isParamAxis ? '参数关联' : '批次趋势'}">PNG</button>
              </div>
            </div>
            <div class="chart" id="cmpChartTrend"></div>
          </article>
        </section>

        <p class="footnote mt">
          ${icon('info')}
          <span>n 表示该条件下参与对比的样品数。悬停在圆点上可查看样品编号、测量值和批次。</span>
        </p>

        <div class="sec-head">
          <h2>器件性能汇总</h2>
          <span class="sec-sub">AM 1.5G · 100 mW/cm² · ${esc(state.compareScan)}扫描 · 样品均值 ± SD</span>
          <div class="tools">
            <button class="gbtn plain sm" type="button" data-action="export-cmp-csv">${icon('download', 'sm')}<span>CSV</span></button>
          </div>
        </div>
        <section class="card flush" id="cmpSummaryCard"></section>
      `;

      const metricKeys = availableMetricsFor(scopedSamples);
      const metricOpts = metricKeys.map((k) => ({
        value: k,
        label: P.metricFull(k, scopedSamples),
        section: P.metricDef(k, scopedSamples).group,
      }));

      $('#cmpBatchSlot', container).appendChild(ui.pull({
        value: state.compareBatch,
        options: batchOptions(d.batches),
        onChange: (v) => { state.compareBatch = v; renderCompareBody(container, d); },
      }));
      $('#cmpMetricSlot', container).appendChild(ui.pull({
        value: state.compareMetric,
        options: metricOpts,
        onChange: (v) => { state.compareMetric = v; state.compareMetricUserPicked = true; renderCompareBody(container, d); },
      }));
      $('#cmpCalSlot', container).appendChild(ui.pull({
        value: 'cal',
        options: [{ value: 'cal', label: P.metricCaliber(state.compareMetric, scopedSamples) }],
        disabled: true,
      }));
      $('#cmpScanSlot', container).appendChild(ui.pull({
        value: state.compareScan,
        options: [{ value: '反向', label: '反向' }, { value: '正向', label: '正向' }, { value: '其他', label: '其他' }],
        onChange: (v) => { state.compareScan = v; renderCompareBody(container, d); },
      }));
      $('#cmpAxisSlot', container).appendChild(ui.pull({
        value: state.compareXAxis,
        options: axisOpts,
        onChange: (v) => { state.compareXAxis = v; renderCompareBody(container, d); },
      }));

      $$('[data-cond]', container).forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = btn.dataset.cond;
          const visible = activeConds.slice();
          if (visible.includes(cid)) {
            if (visible.length <= 1) {
              btn.classList.remove('shake'); btn.offsetWidth; btn.classList.add('shake');
              ui.toast({ tone: 'info', title: '至少保留一个条件', message: '无法取消全部实验条件' });
              return;
            }
            state.compareHiddenConds.add(cid);
          } else {
            state.compareHiddenConds.delete(cid);
          }
          renderCompareBody(container, d);
        });
      });

      const condOpts = buildCondChartOpts(samples, state.compareMetric, activeConds, state.compareScan, d.batchById);
      mountConditions($('#cmpChartCond', container), condOpts, `对比-${m.label}`);

      if (isParamAxis) {
        charts.render($('#cmpChartTrend', container), 'scatter', buildParamScatterOpts(samples, state.compareMetric, state.compareXAxis, activeConds, state.compareScan, d.batchById));
      } else {
        charts.render($('#cmpChartTrend', container), 'trend', buildTrendChartOpts(batches, samples, state.compareMetric, activeConds, state.compareScan));
      }

      $('#cmpSummaryCard', container).innerHTML = renderSummaryTableHTML(sumRows, activeConds);
      bindSummaryExport($('[data-action="export-cmp-csv"]', container), sumRows, state.compareScan);
      bindChartExports(container, `对比-${m.label}`);
    } else if (state.compareTab === 'curves') {
      // Tab B: 原始曲线
      const curveMethods = P.METHODS.filter((m) => !m.noCurve);
      const batches = state.curveBatch === 'all' ? d.batches : d.batches.filter((b) => b.id === state.curveBatch);
      const batchIds = new Set(batches.map((b) => b.id));
      const scopedSamples = d.samples.filter((s) => batchIds.has(s.batch));

      if (!state.curveMethodUserPicked && !state.demo) {
        const preferredOrder = ['xrd', 'giwaxs', 'jv', 'pl', 'insituPl', 'lsPl', 'abs', 'trpl', 'ta', 'stab'];
        const firstAvail = preferredOrder.find((mid) => scopedSamples.some((s) => P.hasRealCurve(s, mid) || P.curve(s, mid, state.curveScan) != null));
        if (firstAvail) state.curveMethod = firstAvail;
      }

      const meth = P.methodById(state.curveMethod) || curveMethods[0];
      const availSamples = scopedSamples.filter((s) => P.curve(s, meth.id, state.curveScan) != null);
      availSamples.sort((a, b) => (P.hasRealCurve(b, meth.id) ? 1 : 0) - (P.hasRealCurve(a, meth.id) ? 1 : 0));

      const availIds = new Set(availSamples.map((s) => s.id));
      state.curveSamples = state.curveSamples.filter((id) => availIds.has(id));
      if (!state.curveSamples.length && availSamples.length) {
        state.curveSamples = availSamples.slice(0, 4).map((s) => s.id);
      }

      const selectedSeries = state.curveSamples.map((id, i) => {
        const s = availSamples.find((x) => x.id === id);
        if (!s) return null;
        return {
          id: s.id,
          cond: s.cond || '未分组',
          label: `${s.id} (${s.cond || '未分组'})`,
          color: CURVE_PALETTE[i % CURVE_PALETTE.length],
          pts: P.curve(s, meth.id, state.curveScan),
        };
      }).filter(Boolean);

      const xMinNum = state.curveXMin !== '' && isFinite(Number(state.curveXMin)) ? Number(state.curveXMin) : null;
      const xMaxNum = state.curveXMax !== '' && isFinite(Number(state.curveXMax)) ? Number(state.curveXMax) : null;
      const xRange = (xMinNum != null || xMaxNum != null) ? [xMinNum, xMaxNum] : null;

      container.innerHTML = `
        <section class="card filter-card">
          <div class="field"><label>实验批次</label><div id="curvBatchSlot"></div></div>
          <div class="field"><label>表征方法</label><div id="curvMethSlot"></div></div>
          <div class="field"><label>测量口径</label><div id="curvCalSlot"></div></div>
          <div class="field ${meth.scan ? '' : 'hidden'}"><label>J–V 扫描方向</label><div id="curvScanSlot"></div></div>
        </section>

        <div class="curve-layout mt">
          <section class="card curve-pick">
            <div class="card-head">
              <div>
                <h3>选择曲线</h3>
                <p>最多同时叠加 6 条曲线，优先显示实测导入文件。</p>
              </div>
              <span class="counter ${state.curveSamples.length >= 6 ? 'full' : ''}" id="curveCounter">${state.curveSamples.length}/6</span>
            </div>
            ${availSamples.length ? `<div class="list" role="group" aria-label="曲线样品选择">
              ${availSamples.map((s) => {
                const idx = state.curveSamples.indexOf(s.id);
                const on = idx >= 0;
                const b = d.batchById(s.batch);
                const isReal = P.hasRealCurve(s, meth.id);
                const col = on ? CURVE_PALETTE[idx % CURVE_PALETTE.length] : 'var(--tint)';
                return `<button class="row pick-row ${on ? 'on' : ''}" type="button" data-pick="${esc(s.id)}" style="--c:${col}" aria-pressed="${on}">
                  <span class="check">${icon('check')}</span>
                  <span class="r-main">
                    <span class="r-title"><span>${esc(s.id)}</span>${condBadge(s.cond)}</span>
                    <span class="r-sub">${esc(s.batch)}${b ? ' · ' + esc(b.date) : ''} · <span class="src-badge ${isReal ? 'real' : ''}">${isReal ? '实测文件' : (s.demo ? '示例曲线' : '参数拟合')}</span></span>
                  </span>
                </button>`;
              }).join('')}
            </div>` : `<div class="empty"><div class="e-icon">${icon('chart')}</div><h3>暂无可用曲线</h3><p>当前筛选条件下没有 ${esc(meth.name)} 曲线数据，可在添加样品时直接导入原始数据文件。</p></div>`}
          </section>

          <section class="card">
            <div class="card-head">
              <div>
                <h3>${esc(meth.name)} 曲线叠加</h3>
                <p>${esc(meth.caliber)}${meth.scan ? ' · ' + esc(state.curveScan) + '扫描' : ''}</p>
              </div>
              <div class="tools">
                <button class="gbtn plain sm" type="button" data-exp="svg" data-target="#curvChart">SVG</button>
                <button class="gbtn plain sm" type="button" data-exp="png" data-target="#curvChart">PNG</button>
              </div>
            </div>
            <div class="curve-tools">
              <div id="curvModeSlot"></div>
              <div class="xrange-box">
                <span>X 轴范围</span>
                <input type="number" step="any" placeholder="Min" id="curvXMin" value="${esc(state.curveXMin)}">
                <span>–</span>
                <input type="number" step="any" placeholder="Max" id="curvXMax" value="${esc(state.curveXMax)}">
                ${(state.curveXMin !== '' || state.curveXMax !== '') ? `<button class="gbtn plain sm" type="button" id="curvXReset">重置</button>` : ''}
              </div>
            </div>
            <div class="chart" id="curvChart"></div>
            ${selectedSeries.length ? `<div class="chart-legend">${selectedSeries.map((s) => `<span style="--c:${s.color}"><i></i>${esc(s.label)}</span>`).join('')}</div>` : ''}
          </section>
        </div>
      `;

      $('#curvBatchSlot', container).appendChild(ui.pull({
        value: state.curveBatch,
        options: batchOptions(d.batches),
        onChange: (v) => { state.curveBatch = v; renderCompareBody(container, d); },
      }));
      $('#curvMethSlot', container).appendChild(ui.pull({
        value: meth.id,
        options: curveMethods.map((cm) => ({ value: cm.id, label: cm.name })),
        onChange: (v) => { state.curveMethod = v; state.curveMethodUserPicked = true; state.curveXMin = ''; state.curveXMax = ''; renderCompareBody(container, d); },
      }));
      $('#curvCalSlot', container).appendChild(ui.pull({
        value: 'cal',
        options: [{ value: 'cal', label: meth.caliber }],
        disabled: true,
      }));
      $('#curvScanSlot', container).appendChild(ui.pull({
        value: state.curveScan,
        options: [{ value: '反向', label: '反向' }, { value: '正向', label: '正向' }, { value: '其他', label: '其他' }],
        onChange: (v) => { state.curveScan = v; renderCompareBody(container, d); },
      }));
      $('#curvModeSlot', container).appendChild(ui.segmented({
        value: state.curveMode,
        options: [
          { value: 'raw', label: '原始' },
          { value: 'norm', label: '归一化' },
          { value: 'stack', label: '堆叠偏移' },
        ],
        onChange: (v) => { state.curveMode = v; renderCompareBody(container, d); },
      }));

      const applyXRange = () => {
        state.curveXMin = $('#curvXMin', container).value.trim();
        state.curveXMax = $('#curvXMax', container).value.trim();
        renderCompareBody(container, d);
      };
      $('#curvXMin', container).addEventListener('change', applyXRange);
      $('#curvXMax', container).addEventListener('change', applyXRange);
      const xrBtn = $('#curvXReset', container);
      if (xrBtn) xrBtn.addEventListener('click', () => { state.curveXMin = ''; state.curveXMax = ''; renderCompareBody(container, d); });

      charts.render($('#curvChart', container), 'curves', {
        title: `${meth.name} 曲线叠加`,
        series: selectedSeries,
        curveMode: state.curveMode,
        xRange,
        xName: meth.axes.x,
        xLabel: meth.axes.x,
        yLabel: meth.axes.y,
        yLog: !!meth.axes.yLog,
        xDec: meth.id === 'giwaxs' ? 3 : meth.id === 'jv' || meth.id === 'xrd' ? 2 : (meth.id === 'abs' || meth.id === 'insituPl' || meth.id === 'lsPl') ? 1 : 0,
        yDec: meth.id === 'ta' ? 5 : 2,
        height: 360,
        empty: { title: '请选择至少一条曲线', text: '从左侧列表中勾选样品即可叠加对比。' },
      });

      $$('[data-pick]', container).forEach((btn) => {
        btn.addEventListener('click', () => {
          const sid = btn.dataset.pick;
          const idx = state.curveSamples.indexOf(sid);
          if (idx >= 0) {
            state.curveSamples.splice(idx, 1);
          } else {
            if (state.curveSamples.length >= 6) {
              const cnt = $('#curveCounter', container);
              cnt.classList.remove('shake'); cnt.offsetWidth; cnt.classList.add('shake');
              ui.toast({ tone: 'info', title: '最多显示 6 条曲线', message: '同一测量口径请取消一条后再勾选' });
              return;
            }
            state.curveSamples.push(sid);
          }
          renderCompareBody(container, d);
        });
      });

      bindChartExports(container, `${meth.name}-曲线叠加`);
    } else {
      // Tab C: 图像对比 (SEM / AFM / XRD / PL 图件并排对比)
      const batches = state.imgCmpBatch === 'all' ? d.batches : d.batches.filter((b) => b.id === state.imgCmpBatch);
      const batchIds = new Set(batches.map((b) => b.id));
      const scopedSamples = d.samples.filter((s) => batchIds.has(s.batch));
      const allConds = P.getConditions(scopedSamples, state.demo);
      const activeConds = activeCondsFor(scopedSamples, state.imgCmpHiddenConds);

      const cards = [];
      scopedSamples.forEach((s) => {
        const cond = s.cond || '未分组';
        if (!activeConds.includes(cond)) return;
        const filesMap = s.files || {};
        Object.keys(filesMap).forEach((mid) => {
          if (state.imgCmpMethod !== 'all' && mid !== state.imgCmpMethod) return;
          const meth = P.methodById(mid);
          const imgs = (filesMap[mid] || []).filter((f) => f && f.kind === 'image');
          imgs.forEach((im) => {
            const keyParams = (meth ? meth.keys : []).filter((k) => s.m && s.m[k] != null).map((k) => `${P.METRICS[k].label}: ${P.fmtSmart(s.m[k], 3)} ${P.METRICS[k].unit || ''}`);
            const prep = P.samplePrepParams(s).slice(0, 2).map((p) => `${p.name}: ${p.value}${p.unit || ''}`);
            cards.push({
              sample: s,
              method: meth || { id: mid, name: mid.toUpperCase(), color: 'var(--tint)' },
              img: im,
              cond,
              condColor: P.condColor(cond, allConds),
              metaLine: [...prep, ...keyParams].slice(0, 3).join(' · '),
            });
          });
        });
      });

      const methodFilterOpts = [{ value: 'all', label: '全部表征图像' }].concat(
        P.METHOD_ORDER_UI.map((id) => P.methodById(id)).filter(Boolean).map((m) => ({ value: m.id, label: `${m.name} 图像` }))
      );

      container.innerHTML = `
        <section class="card filter-card">
          <div class="field"><label>实验批次</label><div id="imgCmpBatchSlot"></div></div>
          <div class="field"><label>表征类型</label><div id="imgCmpMethSlot"></div></div>
        </section>

        <div class="toolbar-row">
          <div class="chips" role="group" aria-label="实验条件筛选">
            ${allConds.map((cid) => {
              const on = activeConds.includes(cid);
              const col = P.condColor(cid, allConds);
              return `<button class="chip ${condCls(cid)} ${on ? 'on' : ''}" type="button" data-img-cond="${esc(cid)}" style="--c:${col}" aria-pressed="${on}">
                <span class="cdot"></span><span>${esc(cid)}</span>
              </button>`;
            }).join('')}
          </div>
          <span class="count"><b>${cards.length}</b> 张可对比图像</span>
        </div>

        ${cards.length ? `<div class="img-cmp-grid">
          ${cards.map((c, idx) => {
            const key = c.img.previewKey || c.img.storageKey;
            return `<article class="card img-cmp-card" data-lb-idx="${idx}">
              <div class="img-cmp-head">
                <b>${esc(c.sample.id)}</b>
                ${condBadge(c.cond, allConds)}
                <span class="mtag" style="--c:${c.method.color}">${esc(c.method.name)}</span>
              </div>
              <div class="img-cmp-thumb" role="button" tabindex="0" aria-label="放大查看 ${esc(c.img.caption || c.img.name)}">
                <img data-media-key="${esc(key)}" data-media-mime="${esc(c.img.mime || '')}" alt="${esc(c.img.caption || c.img.name)}">
              </div>
              <div class="img-cmp-foot">
                <div class="cap">${esc(c.img.caption || c.img.name)}</div>
                ${c.metaLine ? `<div class="sub">${esc(c.metaLine)}</div>` : ''}
              </div>
            </article>`;
          }).join('')}
        </div>` : `<div class="card"><div class="empty">
          <div class="e-icon">${icon('image')}</div>
          <h3>暂无可对比的图像</h3>
          <p>${state.demo ? '合成示例不含真实电镜图，请切换至「我的数据」并导入 SEM / XRD / AFM 图像后在此并排对比。' : '在添加样品或样品详情中上传 SEM、AFM 或谱图截图后，即可在此按条件并排对比。'}</p>
          <button class="gbtn tinted sm" type="button" data-action="img-add-sample">${icon('plus', 'sm')}<span>添加样品并导入图像</span></button>
        </div></div>`}
      `;

      if (P.media) P.media.hydrateImages(container);

      $('#imgCmpBatchSlot', container).appendChild(ui.pull({
        value: state.imgCmpBatch,
        options: batchOptions(d.batches),
        onChange: (v) => { state.imgCmpBatch = v; renderCompareBody(container, d); },
      }));
      $('#imgCmpMethSlot', container).appendChild(ui.pull({
        value: state.imgCmpMethod,
        options: methodFilterOpts,
        onChange: (v) => { state.imgCmpMethod = v; renderCompareBody(container, d); },
      }));

      $$('[data-img-cond]', container).forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = btn.dataset.imgCond;
          const visible = activeConds.slice();
          if (visible.includes(cid)) {
            if (visible.length <= 1) {
              btn.classList.remove('shake'); btn.offsetWidth; btn.classList.add('shake');
              ui.toast({ tone: 'info', title: '至少保留一个条件' });
              return;
            }
            state.imgCmpHiddenConds.add(cid);
          } else {
            state.imgCmpHiddenConds.delete(cid);
          }
          renderCompareBody(container, d);
        });
      });

      const lbItems = cards.map((c) => ({
        storageKey: c.img.storageKey,
        previewKey: c.img.previewKey,
        name: c.img.name,
        caption: `${c.sample.id} (${c.cond}) · ${c.img.caption || c.img.name}`,
        mime: c.img.mime,
        meta: [c.method.name, c.metaLine].filter(Boolean).join(' · '),
      }));
      $$('[data-lb-idx]', container).forEach((card) => {
        const idx = parseInt(card.dataset.lbIdx || '0', 10);
        const openLb = () => ui.lightbox(lbItems, idx);
        $('.img-cmp-thumb', card).addEventListener('click', openLb);
      });
      const addBtn = $('[data-action="img-add-sample"]', container);
      if (addBtn) addBtn.addEventListener('click', () => openAddSampleSheet());
    }
  }

  /* ---------- View 5: 文献数据库 (#literature) ---------- */
  function filterLiterature() {
    const all = P.literature();
    const verifiedFlag = state.litTab === 'verified';
    let list = all.filter((l) => Boolean(l.verified) === verifiedFlag);

    const q = state.litQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((l) =>
        (l.title || '').toLowerCase().includes(q) ||
        (l.journal || '').toLowerCase().includes(q) ||
        (l.authors || '').toLowerCase().includes(q) ||
        (l.doi || '').toLowerCase().includes(q)
      );
    }
    if (state.litStruct !== 'all') list = list.filter((l) => l.structure === state.litStruct);
    if (state.litVocThresh !== 'all') list = list.filter((l) => P.lossClass(l.eg, l.voc) === state.litVocThresh);
    if (state.litMinEg !== '') list = list.filter((l) => l.eg >= Number(state.litMinEg));
    if (state.litMaxEg !== '') list = list.filter((l) => l.eg <= Number(state.litMaxEg));
    if (state.litMinVoc !== '') list = list.filter((l) => l.voc >= Number(state.litMinVoc));
    if (state.litMaxVoc !== '') list = list.filter((l) => l.voc <= Number(state.litMaxVoc));
    if (state.litDateFrom) list = list.filter((l) => (l.date || '') >= state.litDateFrom);
    if (state.litDateTo) list = list.filter((l) => (l.date || '') <= state.litDateTo);
    const cq = state.litCondQuery.trim().toLowerCase();
    if (cq) {
      list = list.filter((l) =>
        (l.conditions || '').toLowerCase().includes(cq) ||
        (l.stack || '').toLowerCase().includes(cq) ||
        (l.evidence || '').toLowerCase().includes(cq)
      );
    }

    list.sort((a, b) => {
      if (state.litSort === 'date') return (b.date || '').localeCompare(a.date || '');
      if (state.litSort === 'voc') return b.voc - a.voc;
      return (a.eg - a.voc) - (b.eg - b.voc);
    });
    return list;
  }

  function renderLiterature(root) {
    const all = P.literature();
    const verCount = all.filter((l) => l.verified).length;
    const penCount = all.length - verCount;

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="large-title">光电器件文献基准库</h1>
          <p class="page-sub">收录不同带隙光电器件实测 Voc 与电压损失（Eg/q − Voc），支持跨体系对标。</p>
        </div>
        <div class="page-actions">
          <div id="litSegSlot"></div>
          <button class="gbtn tinted" type="button" data-action="add-lit">${icon('plus', 'sm')}<span>添加文献</span></button>
        </div>
      </div>

      <div class="callout">
        ${icon('info')}
        <div>Voc 随吸收层带隙变化，跨材料体系对比请重点关注电压损失（ΔV = Eg/q − Voc），并核对带隙提取方法、器件结构、光照条件及扫描口径。</div>
      </div>

      <section class="card mt">
        <div class="lit-controls">
          <div class="search ${state.litQuery ? 'has' : ''}" id="litSearchBox">
            ${icon('search')}
            <input type="search" id="litSearchInput" placeholder="搜索论文、期刊或 DOI" value="${esc(state.litQuery)}" aria-label="题名、期刊或 DOI">
            <button class="clear" type="button" id="litSearchClear" aria-label="清空搜索">${icon('xmark')}</button>
          </div>
          <div class="field"><label>器件结构</label><div id="litStructSlot"></div></div>
          <div class="field"><label>电压损失 ΔV</label><div id="litVocSlot"></div></div>
          <div class="field"><label>排序</label><div id="litSortSlot"></div></div>
          <button class="gbtn plain reset" type="button" data-action="lit-reset">${icon('reset', 'sm')}<span>重置</span></button>
        </div>

        <details class="disclosure mt ${state.litAdvOpen ? 'expanded' : ''}" ${state.litAdvOpen ? 'open' : ''} id="litAdv">
          <summary>
            ${icon('filter', 'sm')}
            <span>带隙、Voc 范围、实验条件及发表日期</span>
            ${icon('chevR', 'chev')}
          </summary>
          <div class="d-body"><div>
            <div class="adv-grid">
              <div class="field"><label>最低 Eg (eV)</label><input type="number" step="0.01" placeholder="1.30" data-ladv="litMinEg" value="${esc(state.litMinEg)}"></div>
              <div class="field"><label>最高 Eg (eV)</label><input type="number" step="0.01" placeholder="2.10" data-ladv="litMaxEg" value="${esc(state.litMaxEg)}"></div>
              <div class="field"><label>最低 Voc (V)</label><input type="number" step="0.01" placeholder="0.80" data-ladv="litMinVoc" value="${esc(state.litMinVoc)}"></div>
              <div class="field"><label>最高 Voc (V)</label><input type="number" step="0.01" placeholder="1.60" data-ladv="litMaxVoc" value="${esc(state.litMaxVoc)}"></div>
              <div class="field"><label>发表起始日期</label><input type="date" data-ladv="litDateFrom" value="${esc(state.litDateFrom)}"></div>
              <div class="field"><label>发表截止日期</label><input type="date" data-ladv="litDateTo" value="${esc(state.litDateTo)}"></div>
              <div class="field" style="grid-column: 1 / -1"><label>实验条件 / 器件层叠</label><input type="search" placeholder="如 SAM、钝化、AM 1.5" data-ladv="litCondQuery" value="${esc(state.litCondQuery)}"></div>
            </div>
          </div></div>
        </details>
      </section>

      <section class="card mt" id="litListCard"></section>

      <section class="card mt">
        <div class="card-head">
          <div>
            <h3>带隙与 Voc 散点图</h3>
            <p>横轴为吸收层带隙 Eg · 纵轴为实测 Voc · 按电压损失 ΔV 分级着色</p>
          </div>
          <div class="tools">
            <div class="legend" style="margin-right:8px">
              <span style="--c:var(--green)"><i></i>ΔV ≤ 0.38 V</span>
              <span style="--c:var(--purple)"><i></i>0.38–0.45 V</span>
              <span style="--c:var(--brown)"><i></i>ΔV &gt; 0.45 V</span>
            </div>
            <button class="gbtn plain sm" type="button" data-exp="svg" data-target="#litScatter">SVG</button>
            <button class="gbtn plain sm" type="button" data-exp="png" data-target="#litScatter">PNG</button>
          </div>
        </div>
        <div class="chart" id="litScatter"></div>
      </section>
    `;

    $('#litSegSlot', root).appendChild(ui.segmented({
      value: state.litTab,
      options: [
        { value: 'verified', label: '已核验', count: verCount },
        { value: 'pending', label: '待核验', count: penCount },
      ],
      onChange: (v) => { state.litTab = v; updateLitResults(root); },
    }));

    $('#litStructSlot', root).appendChild(ui.pull({
      value: state.litStruct,
      options: [
        { value: 'all', label: '全部结构' },
        { value: 'p-i-n', label: 'p-i-n' },
        { value: 'n-i-p', label: 'n-i-p' },
        { value: '其他', label: '其他' },
      ],
      onChange: (v) => { state.litStruct = v; updateLitResults(root); },
    }));

    $('#litVocSlot', root).appendChild(ui.pull({
      value: state.litVocThresh,
      options: [
        { value: 'all', label: '全部' },
        { value: 'hi', label: 'ΔV ≤ 0.38 V' },
        { value: 'eq', label: '0.38–0.45 V' },
        { value: 'lo', label: 'ΔV > 0.45 V' },
      ],
      onChange: (v) => { state.litVocThresh = v; updateLitResults(root); },
    }));

    $('#litSortSlot', root).appendChild(ui.pull({
      value: state.litSort,
      options: [
        { value: 'vloss', label: '电压损失最小' },
        { value: 'date', label: '发表日期' },
        { value: 'voc', label: 'Voc 从高到低' },
      ],
      onChange: (v) => { state.litSort = v; updateLitResults(root); },
    }));

    // Search input
    const sbox = $('#litSearchBox', root);
    const sinp = $('#litSearchInput', root);
    sinp.addEventListener('input', () => {
      state.litQuery = sinp.value;
      sbox.classList.toggle('has', !!sinp.value);
      updateLitResults(root);
    });
    $('#litSearchClear', root).addEventListener('click', () => {
      sinp.value = '';
      state.litQuery = '';
      sbox.classList.remove('has');
      updateLitResults(root);
      sinp.focus();
    });

    // Smooth <details class="disclosure"> toggle
    const disc = $('#litAdv', root);
    const sum = $('summary', disc);
    sum.addEventListener('click', (e) => {
      e.preventDefault();
      if (!disc.open) {
        disc.open = true;
        state.litAdvOpen = true;
        requestAnimationFrame(() => disc.classList.add('expanded'));
      } else {
        disc.classList.remove('expanded');
        state.litAdvOpen = false;
        setTimeout(() => { if (!state.litAdvOpen) disc.open = false; }, 450);
      }
    });

    $$('[data-ladv]', root).forEach((inp) => {
      inp.addEventListener('input', () => {
        state[inp.dataset.ladv] = inp.value;
        updateLitResults(root);
      });
    });

    $('[data-action="lit-reset"]', root).addEventListener('click', () => {
      Object.assign(state, {
        litQuery: '', litStruct: 'all', litVocThresh: 'all', litSort: 'vloss',
        litMinEg: '', litMaxEg: '', litMinVoc: '', litMaxVoc: '', litDateFrom: '', litDateTo: '', litCondQuery: '',
      });
      renderLiterature(root);
    });
    $('[data-action="add-lit"]', root).addEventListener('click', openAddLitSheet);

    updateLitResults(root);
    bindChartExports(root, '文献基准-Eg-Voc散点图');
  }

  function updateLitResults(root) {
    const list = filterLiterature();
    const card = $('#litListCard', root);
    const isPending = state.litTab === 'pending';

    if (!list.length) {
      card.innerHTML = `
        <div class="card-head">
          <div>
            <h3>${isPending ? '待核验记录' : '实测器件文献'}</h3>
            <p>${list.length} 篇符合筛选${isPending ? ' · 补全原文证据后可纳入比较。' : ' · 日期按首次在线发表。'}</p>
          </div>
        </div>
        <div class="empty">
          <div class="e-icon">${icon('literature')}</div>
          <h3>${isPending ? '没有符合筛选的待核验记录' : '没有符合筛选的文献记录'}</h3>
          <p>可调整筛选条件或添加文献。</p>
          <button class="gbtn plain" type="button" data-action="lit-empty-reset">${icon('reset', 'sm')}<span>重置筛选</span></button>
        </div>`;
      $('[data-action="lit-empty-reset"]', card).addEventListener('click', () => $('[data-action="lit-reset"]', root).click());
    } else {
      card.innerHTML = `
        <div class="card-head">
          <div>
            <h3>${isPending ? '待核验记录' : '实测器件文献'}</h3>
            <p>${list.length} 篇符合筛选 · 日期按首次在线发表。</p>
          </div>
          <div class="tools">
            <button class="gbtn plain sm" type="button" data-action="export-lit-csv">${icon('download', 'sm')}<span>导出 CSV</span></button>
          </div>
        </div>
        <div class="lit-head">
          <span>文献 / DOI</span>
          <span>Eg (eV)</span>
          <span>Voc (V)</span>
          <span>Eg/q − Voc</span>
          <span>器件结构</span>
          <span></span>
        </div>
        <div class="lit-list">
          ${list.map((l) => {
            const vc = P.lossClass(l.eg, l.voc);
            const vloss = l.eg - l.voc;
            const open = state.litExpanded.has(l.id);
            return `<div class="lit-row ${open ? 'open' : ''}" data-lid="${esc(l.id)}">
              <div class="lit-row-main" role="button" tabindex="0" aria-expanded="${open}">
                <div class="lit-info">
                  <div class="lit-title">${esc(l.title)}${!l.verified ? '<span class="pending-tag">待核验</span>' : ''}</div>
                  <div class="lit-meta">
                    ${l.authors ? esc(l.authors) + ' · ' : ''}${esc(l.journal)}${l.date ? ' · ' + esc(l.date) : ''}
                    ${l.doi ? ` · <a href="https://doi.org/${esc(l.doi)}" target="_blank" rel="noopener">${esc(l.doi)}</a>` : ''}
                  </div>
                </div>
                <div class="lit-cells">
                  <span class="lit-num">${P.fmtSmart(l.eg, 2)}</span>
                  <span class="lit-voc">
                    <span class="lit-num">${P.fmtSmart(l.voc, 3)}</span>
                    <span class="vbadge ${VOC_CLS[vc]}">${esc(P.VOC_CLASS_LABEL[vc])}</span>
                  </span>
                  <span class="lit-num">${P.fmtSmart(vloss, 3)}</span>
                  <span class="struct">${esc(l.structure)}<small title="${esc(l.stack)}">${esc(l.stack || '—')}</small></span>
                </div>
                <span class="lit-chev">${icon('chevR')}</span>
              </div>
              <div class="lit-detail"><div>
                <div class="ld-inner">
                  <div class="ld-box"><small>实验条件</small><div>${esc(l.conditions || '—')}</div></div>
                  <div class="ld-box"><small>原文证据位置</small><div>${esc(l.evidence || '—')}</div></div>
                  <div class="ld-box"><small>器件层叠</small><div>${esc(l.stack || '—')}</div></div>
                </div>
              </div></div>
            </div>`;
          }).join('')}
        </div>`;

      $$('.lit-row-main', card).forEach((rowMain) => {
        const toggle = () => {
          const wrap = rowMain.closest('.lit-row');
          const id = wrap.dataset.lid;
          const nowOpen = !wrap.classList.contains('open');
          wrap.classList.toggle('open', nowOpen);
          rowMain.setAttribute('aria-expanded', String(nowOpen));
          if (nowOpen) state.litExpanded.add(id); else state.litExpanded.delete(id);
        };
        rowMain.addEventListener('click', e => { if (!e.target.closest('a')) toggle(); });
        rowMain.addEventListener('keydown', (e) => { if (e.target.closest('a')) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      });

      $('[data-action="export-lit-csv"]', card).addEventListener('click', () => exportLitCSV(list));
    }

    // Scatter plot reflects filtered list
    const colorMap = { hi: '--green', eq: '--purple', lo: '--brown' };
    charts.render($('#litScatter', root), 'scatter', {
      title: '带隙与 Voc 散点图',
      points: list.map((l) => {
        const vc = P.lossClass(l.eg, l.voc);
        const shortAuth = l.authors ? l.authors.split(/\s+/)[0] : l.journal.split(/\s+/)[0];
        return {
          x: l.eg, y: l.voc, id: l.id,
          cls: VOC_CLS[vc],
          hollow: !l.verified,
          label: `${shortAuth} (${P.fmtSmart(l.voc, 3)})`,
          tip: `<div class="tt">${esc(l.title)}</div>
                <div class="tr" style="--c:var(${colorMap[vc]})"><i></i>Eg<b>${P.fmtSmart(l.eg, 2)} eV</b></div>
                <div class="tr" style="--c:var(${colorMap[vc]})"><i></i>Voc<b>${P.fmtSmart(l.voc, 3)} V</b></div>
                <div class="tr" style="--c:var(${colorMap[vc]})"><i></i>Eg/q − Voc<b>${P.fmtSmart(l.eg - l.voc, 3)} V</b></div>
                <div class="tsub">${esc(l.journal)} · ${esc(l.structure)}</div>`,
        };
      }),
      ref: null,
      refX: null,
      xDomain: null,
      yDomain: null,
      xName: '带隙 Eg (eV)',
      yName: '实测 Voc (V)',
      xLabel: '带隙 Eg (eV)',
      yLabel: '实测 Voc (V)',
      xDec: 2,
      dec: 3,
      unit: 'V',
      labels: true,
      r: 6.5,
      empty: { title: '暂无可绘制的文献点', text: '请放宽筛选条件以查看散点分布。' },
    });
  }

  function exportLitCSV(list) {
    const header = ['标题', '作者', '期刊', '发表日期', 'DOI', 'Eg (eV)', 'Voc (V)', 'Eg/q - Voc (V)', '电压损失分级', '器件结构', '器件层叠', '实验条件', '原文证据', '状态'];
    const rows = list.map((l) => [
      l.title, l.authors, l.journal, l.date, l.doi,
      l.eg, l.voc, P.fmtSmart(l.eg - l.voc, 3), P.VOC_CLASS_LABEL[P.lossClass(l.eg, l.voc)],
      l.structure, l.stack, l.conditions, l.evidence, l.verified ? '已核验' : '待核验',
    ]);
    P.downloadCsv('光电器件文献对照表.csv', [header, ...rows]);
  }

  /* ---------- View 6: 数据导出 (#export) ---------- */
  function renderExport(root) {
    const d = P.db(state);
    const lit = filterLiterature();
    const { batches: cmpBatches, scopedSamples, activeConds, m: cmpM, isJv, samples: cmpSamples, validSamples, sumRows } = comparisonScope(d);
    const batchLabel = state.compareBatch === 'all' ? '全部批次' : state.compareBatch;
    const isParamAxis = state.compareXAxis !== 'batch';
    const xAxisDef = isParamAxis ? P.metricDef(state.compareXAxis, scopedSamples) : null;

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="large-title">数据导出</h1>
          <p class="page-sub">下载论文制图用表和组会图件。CSV 以 UTF-8 编码保存。</p>
        </div>
      </div>

      ${state.demo ? `<div class="callout warn">
        ${icon('info')}
        <div>当前为合成示例。实验导出文件会标明示例来源；切换到「我的数据」可导出真实录入数据。</div>
      </div>` : ''}

      <section class="exp-grid mt">
        <article class="card exp-card">
          <span class="sq" style="background:linear-gradient(145deg,#7A77FF,#5856D6)">${icon('table')}</span>
          <h3>样品清单</h3>
          <p>批次、样品编号、实验条件、自定义制备参数与备注。</p>
          <div class="exp-meta">当前分类全部批次 · ${d.samples.length} 条样品记录</div>
          <button class="gbtn plain sm" type="button" data-csv="samples" ${d.samples.length ? '' : 'disabled title="暂无样品"'}>${icon('download', 'sm')}<span>下载 CSV</span></button>
        </article>

        <article class="card exp-card">
          <span class="sq" style="background:linear-gradient(145deg,#40C8E0,#007AFF)">${icon('pulse')}</span>
          <h3>表征参数</h3>
          <p>各类测量的数值、单位、测量口径、原始文件与图像数量。</p>
          <div class="exp-meta">当前分类全部批次 · ${P.METHODS.length} 类表征方法</div>
          <button class="gbtn plain sm" type="button" data-csv="params">${icon('download', 'sm')}<span>下载 CSV</span></button>
        </article>

        <article class="card exp-card">
          <span class="sq" style="background:linear-gradient(145deg,#FFB340,#FF9500)">${icon('bolt')}</span>
          <h3>器件性能汇总</h3>
          <p>各条件的 Voc、Jsc、FF、PCE、n、均值与 SD。</p>
          <div class="exp-meta">${esc(batchLabel)} · AM 1.5G · ${esc(state.compareScan)}扫描</div>
          <button class="gbtn plain sm" type="button" data-csv="summary" ${sumRows.length ? '' : 'disabled title="当前范围没有 J–V 数据"'}>${icon('download', 'sm')}<span>下载 CSV</span></button>
        </article>

        <article class="card exp-card">
          <span class="sq" style="background:linear-gradient(145deg,#4CD964,#28A745)">${icon('compare')}</span>
          <h3>指标数据与统计</h3>
          <p>当前指标的样品值、组均值、SD 和筛选口径。</p>
          <div class="exp-meta">${esc(batchLabel)} · ${esc(P.metricFull(state.compareMetric, scopedSamples))} · ${validSamples.length} 条</div>
          <button class="gbtn plain sm" type="button" data-csv="metric" ${validSamples.length ? '' : 'disabled title="当前指标无有效数据"'}>${icon('download', 'sm')}<span>下载 CSV</span></button>
        </article>

        <article class="card exp-card">
          <span class="sq" style="background:linear-gradient(145deg,#BF5AF2,#AF52DE)">${icon('literature')}</span>
          <h3>文献对照表</h3>
          <p>沿用文献页筛选，包含 DOI、证据位置和电压亏损。</p>
          <div class="exp-meta">${lit.length} 篇筛选文献</div>
          <button class="gbtn plain sm" type="button" data-csv="lit" ${lit.length ? '' : 'disabled title="暂无匹配文献"'}>${icon('download', 'sm')}<span>下载 CSV</span></button>
        </article>

        <article class="card exp-card">
          <span class="sq" style="background:linear-gradient(145deg,#FF6B4A,#FF2D55)">${icon('pdf')}</span>
          <h3>PL / EL 缺陷与 2D 光谱热图报告</h3>
          <p>伪彩 Mapping、拉框 ROI 与自动去黑栏、2D 光谱热图切片与 A4 PDF 检测报告导出。</p>
          <div class="exp-meta">支持图像与 2D 光谱矩阵</div>
          <a class="gbtn tinted sm" href="#mapping">${icon('mapping', 'sm')}<span>打开 Mapping</span></a>
        </article>
      </section>

      <div class="sec-head">
        <h2>当前筛选的图件</h2>
        <span class="sec-sub">SVG 矢量图适用于排版，PNG 以 3 倍分辨率导出。</span>
        <div class="tools"><a class="link-btn" href="#compare">调整筛选 ${icon('chevR', 'xs')}</a></div>
      </div>

      <section class="grid-2 cond-pair">
        ${conditionCard('expChartCond', validSamples.length)}

        <article class="card">
          <div class="card-head">
            <div>
              <h3>${esc(isParamAxis ? `${cmpM.label} 与 ${xAxisDef ? xAxisDef.label : '参数'} 的关系` : `${cmpM.label} 批次趋势`)}</h3>
              <p>${esc(isParamAxis ? '仅绘制同时具备指标与数值型制备参数的样品' : '按批次日期排序 · 同条件样品均值')}</p>
            </div>
            <div class="tools">
              <button class="gbtn plain sm" type="button" data-exp="svg" data-target="#expChartTrend" data-suffix="-趋势">SVG</button>
              <button class="gbtn plain sm" type="button" data-exp="png" data-target="#expChartTrend" data-suffix="-趋势">PNG</button>
            </div>
          </div>
          <div class="chart" id="expChartTrend"></div>
        </article>
      </section>

      <div class="sec-head">
        <h2>曲线与文献图</h2>
        <span class="sec-sub">可在对应图表右上方直接下载。</span>
      </div>
      <section class="card" style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">
        <div>
          <h3 style="margin:0;font-size:17px">跳转至专题图表</h3>
          <p class="muted" style="margin:2px 0 0;font-size:13.5px">叠加 ${P.METHODS.filter((m) => !m.noCurve).length} 类表征原始曲线、并排对比 SEM/AFM/光学图像，或导出文献基准 Eg–Voc 散点图。</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="gbtn plain" type="button" data-action="go-curves">${icon('pulse', 'sm')}<span>原始曲线</span></button>
          <a class="gbtn plain" href="#literature">${icon('scatter', 'sm')}<span>文献散点图</span></a>
        </div>
      </section>
    `;

    mountConditions($('#expChartCond', root), buildCondChartOpts(cmpSamples, state.compareMetric, activeConds, state.compareScan, d.batchById), `导出-${cmpM.label}`);
    if (isParamAxis) {
      charts.render($('#expChartTrend', root), 'scatter', buildParamScatterOpts(cmpSamples, state.compareMetric, state.compareXAxis, activeConds, state.compareScan, d.batchById));
    } else {
      charts.render($('#expChartTrend', root), 'trend', buildTrendChartOpts(cmpBatches, cmpSamples, state.compareMetric, activeConds, state.compareScan));
    }

    bindChartExports(root, `导出-${cmpM.label}`);
    $('[data-action="go-curves"]', root).addEventListener('click', () => go('compare', { compareTab: 'curves' }));

    $$('[data-csv]', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.csv;
        const srcTag = state.demo ? '合成示例' : '我的数据';
        if (type === 'samples') {
          const paramCols = [];
          const seenCols = new Set();
          d.samples.forEach((s) => {
            P.samplePrepParams(s).forEach((p) => {
              const col = p.unit ? `${p.name} (${p.unit})` : p.name;
              if (!seenCols.has(p.name)) {
                seenCols.add(p.name);
                paramCols.push({ name: p.name, header: col });
              }
            });
          });
          const rows = [['批次', '所属分类', '批次日期', '样品编号', '实验条件', ...paramCols.map((c) => c.header), 'Eg (eV)', '扫描方向', '备注', '数据来源']];
          d.samples.forEach((s) => {
            const b = d.batchById(s.batch);
            const prep = P.samplePrepParams(s);
            const vals = paramCols.map((c) => {
              const found = prep.find((p) => p.name === c.name);
              return found ? found.value : '';
            });
            rows.push([s.batch, b ? (b.category || '未分类') : '', b ? b.date : '', s.id, s.cond || '', ...vals, s.eg != null ? s.eg : '', s.scan || '反向', s.note || '', srcTag]);
          });
          P.downloadCsv('样品清单.csv', rows);
        } else if (type === 'params') {
          const rows = [['批次', '样品编号', '实验条件', '表征方法', '日期', '测量口径', '参数', '数值', '单位', '原始数据文件', '图像数量', '数据来源']];
          d.samples.forEach((s) => {
            const b = d.batchById(s.batch);
            P.records(s, b).forEach((r) => {
              if (r.params.length) {
                r.params.forEach((p) => {
                  rows.push([s.batch, s.id, s.cond || '', r.method.name, r.date, r.caliber + (r.sub ? ' · ' + r.sub : ''), p.label, p.value, p.unit, r.file || '—', r.imageCount || 0, srcTag]);
                });
              } else {
                rows.push([s.batch, s.id, s.cond || '', r.method.name, r.date, r.caliber + (r.sub ? ' · ' + r.sub : ''), '图件/文件记录', '—', '', r.file || '—', r.imageCount || 0, srcTag]);
              }
            });
          });
          P.downloadCsv('表征参数.csv', rows);
        } else if (type === 'summary') {
          exportSummaryCSV(sumRows, state.compareScan);
        } else if (type === 'metric') {
          const rows = [['批次', '样品编号', '实验条件', '指标', '数值', '单位', '组均值', '组 SD', '测量口径', '数据来源', '扫描方向']];
          const condGroups = Object.create(null);
          validSamples.forEach((s) => {
            const v = P.metricValue(s, state.compareMetric);
            const c = s.cond || '未分组';
            (condGroups[c] = condGroups[c] || []).push(v);
          });
          validSamples.forEach((s) => {
            const v = P.metricValue(s, state.compareMetric);
            const c = s.cond || '未分组';
            const st = P.stats(condGroups[c] || []);
            rows.push([s.batch, s.id, c, cmpM.label, v, cmpM.unit, P.fmt(st.mean, cmpM.dec + 1), st.sd != null ? P.fmt(st.sd, cmpM.dec + 1) : '', P.metricCaliber(state.compareMetric, scopedSamples), srcTag, isJv ? state.compareScan : '']);
          });
          P.downloadCsv(`指标统计-${cmpM.label}.csv`, rows);
        } else if (type === 'lit') {
          exportLitCSV(lit);
        }
      });
    });
  }

  /* ---------- Sheets & Modals ---------- */
  function openMeasurementSheet(sample, batch, rec) {
    const meth = rec.method;
    const keys = meth.tileKeys || meth.keys;
    const m = sample.m || {};
    const hasCurve = !meth.noCurve && (rec.hasRealCurve || sample.demo || rec.params.length > 0);
    const curvePts = hasCurve ? P.curve(sample, meth.id, sample.scan) : null;
    const images = rec.images || [];
    const rawFiles = rec.rawFiles || [];

    const body = document.createElement('div');
    body.innerHTML = `
      <div class="meta-row">
        ${condBadge(sample.cond)}
        <span class="meta">${icon('calendar')}<span>${esc(rec.date || '—')}</span></span>
        ${rec.file ? `<span class="meta">${icon(rec.imageCount && !rec.hasRealCurve ? 'image' : 'chart')}<span>${esc(rec.file)}</span></span>` : ''}
        ${rec.curveMeta && rec.curveMeta.pointCount ? `<span class="meta"><span>${rec.curveMeta.pointCount} 数据点</span></span>` : ''}
      </div>

      <div class="callout">
        ${icon(meth.icon)}
        <div>${esc(rec.caliber)}${rec.sub ? ' · ' + esc(rec.sub) : ''}${rec.note ? ' · ' + esc(rec.note) : ''}</div>
      </div>

      ${keys.some((k) => m[k] != null && m[k] !== '') ? `<div class="tiles mt">
        ${keys.map((k, i) => {
          const def = P.METRICS[k];
          const val = m[k];
          if (val == null || val === '') return '';
          return `<div class="tile" style="--d:${(i * 0.04).toFixed(2)}s">
            <small>${esc(def.label)}</small>
            <b>${P.fmtSmart(val, 5)}${def.unit ? `<em>${esc(def.unit)}</em>` : ''}</b>
          </div>`;
        }).join('')}
      </div>` : ''}

      ${curvePts && curvePts.length ? `
        <div class="form-title" style="display:flex;align-items:center;justify-content:space-between;margin-left:0">
          <span>${esc(meth.name)} 谱图 / 曲线</span>
          <span class="tools" style="display:flex;gap:6px">
            <button class="gbtn plain sm" type="button" data-ms-exp="svg">SVG</button>
            <button class="gbtn plain sm" type="button" data-ms-exp="png">PNG</button>
            <button class="gbtn plain sm" type="button" data-ms-csv>导出 XY</button>
          </span>
        </div>
        <div class="card" style="padding:12px 14px">
          <div class="chart" id="msCurveChart"></div>
        </div>
      ` : ''}

      ${images.length ? `
        <div class="form-title" style="margin-left:0">关联图像 (${images.length}) · 点击放大查看</div>
        <div class="img-grid">
          ${images.map((im, ii) => {
            const key = im.previewKey || im.storageKey;
            return `<button class="img-card clickable" type="button" data-ms-img="${ii}">
              <div class="img-thumb"><img data-media-key="${esc(key)}" data-media-mime="${esc(im.mime || '')}" alt="${esc(im.caption || im.name)}"></div>
              <div class="img-card-meta">
                <b>${esc(im.caption || im.name)}</b>
                <small>${esc(im.name)}${im.size ? ' · ' + P.parsers.formatBytes(im.size) : ''}</small>
              </div>
            </button>`;
          }).join('')}
        </div>
      ` : ''}

      ${rawFiles.length ? `
        <div class="form-title" style="margin-left:0">原始附件 (${rawFiles.length})</div>
        <div class="form-group">
          ${rawFiles.map((rf, ri) => `
            <div class="form-row">
              ${icon('fileText', 'sm')}
              <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(rf.name)}</span>
              <span class="unit">${rf.size ? P.parsers.formatBytes(rf.size) : ''}</span>
              <button class="gbtn plain sm" type="button" data-ms-raw="${ri}">${icon('download', 'sm')}<span>下载</span></button>
            </div>
          `).join('')}
        </div>
      ` : ''}

      ${sample.note ? `<p class="muted mt" style="font-size:13.5px">${esc(sample.note)}</p>` : ''}
    `;

    const foot = document.createElement('div');
    foot.style.cssText = 'display:contents';
    foot.innerHTML = `
      <button class="gbtn plain destructive ${sample.demo ? 'readonly' : ''}" type="button" data-ms-del title="${sample.demo ? '示例数据不可删除' : '删除该项表征数据'}">${icon('trash', 'sm')}<span>删除该项数据</span></button>
      ${!sample.demo ? `<button class="gbtn plain" type="button" data-ms-edit>${icon('edit', 'sm')}<span>编辑 / 补充数据与图</span></button>` : ''}
      ${curvePts && curvePts.length ? `<button class="gbtn tinted" type="button" data-go-curve>${icon('chart', 'sm')}<span>曲线叠加对比</span></button>` : ''}
      <button class="gbtn plain" type="button" data-close-sh>关闭</button>
    `;

    const sh = ui.sheet({
      title: `${sample.id} · ${meth.name}`,
      cls: 'wide',
      body,
      foot,
    });

    if (P.media) P.media.hydrateImages(body);

    if (curvePts && curvePts.length) {
      const chartEl = $('#msCurveChart', body);
      charts.render(chartEl, 'curves', {
        title: `${sample.id} ${meth.name}`,
        series: [{ label: `${sample.id} (${sample.cond || '未分组'})`, color: meth.color, pts: curvePts }],
        xName: meth.axes.x,
        xLabel: meth.axes.x,
        yLabel: meth.axes.y,
        yLog: !!meth.axes.yLog,
        xDec: meth.id === 'giwaxs' ? 3 : meth.id === 'jv' || meth.id === 'xrd' ? 2 : (meth.id === 'abs' || meth.id === 'insituPl' || meth.id === 'lsPl') ? 1 : 0,
        yDec: meth.id === 'ta' ? 5 : 2,
        height: 240,
      });
      $$('[data-ms-exp]', body).forEach((b) => {
        b.addEventListener('click', () => {
          const kind = b.dataset.msExp;
          charts.export(chartEl, `${sample.id}-${meth.name}`, kind);
        });
      });
      const csvBtn = $('[data-ms-csv]', body);
      if (csvBtn) {
        csvBtn.addEventListener('click', () => {
          const rows = [[meth.axes.x, meth.axes.y], ...curvePts];
          P.downloadCsv(`${sample.id}-${meth.name}.csv`, rows);
        });
      }
    }

    $$('[data-ms-img]', body).forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.msImg || '0', 10);
        ui.lightbox(images.map((im) => ({
          storageKey: im.storageKey,
          previewKey: im.previewKey,
          name: im.name,
          caption: im.caption,
          mime: im.mime,
          meta: `${sample.id} · ${meth.name}`,
        })), idx);
      });
    });

    $$('[data-ms-raw]', body).forEach((btn) => {
      btn.addEventListener('click', () => {
        const rf = rawFiles[parseInt(btn.dataset.msRaw || '0', 10)];
        if (rf && P.media) P.media.downloadAsset(rf.storageKey, rf.name, rf.mime);
      });
    });

    const msDelBtn = $('[data-ms-del]', sh.node);
    if (msDelBtn) {
      msDelBtn.addEventListener('click', async () => {
        if (await deleteMeasurementWithConfirm(sample, meth.id)) sh.close();
      });
    }
    const editBtn = $('[data-ms-edit]', sh.node);
    if (editBtn) {
      editBtn.addEventListener('click', () => {
        sh.close();
        setTimeout(() => openAddMeasurementSheet(sample, batch, meth.id), 180);
      });
    }
    const gc = $('[data-go-curve]', sh.node);
    if (gc) gc.addEventListener('click', () => {
      sh.close();
      state.curveMethodUserPicked = true;
      go('compare', { compareTab: 'curves', curveMethod: meth.id, curveSamples: [sample.id], curveScan: sample.scan || '反向' });
    });
    $('[data-close-sh]', sh.node).addEventListener('click', () => sh.close());
  }

  /* ---------- Reusable Characterization Editor Card ---------- */
  function createMethodDraft(methId, existingSample) {
    const meth = P.methodById(methId);
    const m = (existingSample && existingSample.m) || {};
    const existingCurve = (existingSample && existingSample.curves && existingSample.curves[methId]) || null;
    const existingFiles = (existingSample && existingSample.files && Array.isArray(existingSample.files[methId])) ? existingSample.files[methId] : [];
    const existingMeta = (existingSample && existingSample.methodMeta && existingSample.methodMeta[methId]) || {};
    const metrics = {};
    const allKeys = meth ? Array.from(new Set([...(meth.keys || []), ...(meth.tileKeys || [])])) : [];
    allKeys.forEach((k) => {
      if (k === 'pce') return;
      if (m[k] != null && m[k] !== '') metrics[k] = String(m[k]);
    });
    if (methId === 'jv' && metrics.area == null) metrics.area = '0.09';

    return {
      id: methId,
      caliber: existingMeta.caliber || (meth ? meth.caliber : ''),
      date: existingMeta.date || '',
      note: existingMeta.note || '',
      scan: (existingSample && existingSample.scan) || '反向',
      xrdWindow: 'auto',
      giwaxsWindow: 'auto',
      metrics,
      curveDraft: null,
      existingCurve: existingCurve ? Object.assign({}, existingCurve) : null,
      removeCurve: false,
      images: existingFiles.filter((f) => f && f.kind === 'image').map((f) => Object.assign({}, f)),
      rawFiles: existingFiles.filter((f) => f && f.kind !== 'image').map((f) => Object.assign({}, f)),
    };
  }

  function renderMethodEditorCard(methId, draft, opts) {
    opts = opts || {};
    const meth = P.methodById(methId);
    const card = document.createElement('div');
    card.className = 'method-card';

    const paramKeys = methId === 'jv' ? ['voc', 'jsc', 'ff', 'area'] : (meth.keys || []);
    const isPrimaryImage = Boolean(meth.primaryImage);
    const hasCurveCap = !meth.noCurve;

    function getActiveCurvePts() {
      if (draft.curveDraft && draft.curveDraft.pts) return draft.curveDraft.pts;
      if (!draft.removeCurve && draft.existingCurve && draft.existingCurve.storageKey && P.media) {
        return P.media.getCurveSync(draft.existingCurve.storageKey);
      }
      return null;
    }

    async function handleCurveFiles(fileList) {
      const file = fileList && fileList[0];
      if (!file) return;
      const text = await file.text();
      const parsed = P.parsers.parseXYText(text, file.name, methId);
      let pts = parsed.pts;
      const extracted = P.parsers.extractMetrics(methId, pts, {
        window: methId === 'giwaxs' ? (draft.giwaxsWindow || 'auto') : (draft.xrdWindow || 'auto'),
      });
      if (methId === 'jv' && extracted.normalizedPts) {
        pts = extracted.normalizedPts;
      }
      if (parsed.detectedScan && methId === 'jv') {
        draft.scan = parsed.detectedScan;
      }
      let autoMsg = [];
      Object.keys(extracted).forEach((k) => {
        if (k === 'normalizedPts' || k === 'flipped' || k === 'usedWindow' || k === 'pce') return;
        if (extracted[k] != null && paramKeys.includes(k)) {
          draft.metrics[k] = String(extracted[k]);
          const def = P.METRICS[k];
          if (def) autoMsg.push(`${def.label} ${extracted[k]}${def.unit || ''}`);
        }
      });
      if (draft.existingCurve && draft.existingCurve.storageKey) {
        draft.existingCurve = null;
      }
      draft.removeCurve = false;
      draft.curveDraft = {
        pts,
        fileName: file.name,
        pointCount: pts.length,
        xRange: [pts[0][0], pts[pts.length - 1][0]],
        yRange: parsed.yRange,
        importedAt: new Date().toISOString().slice(0, 10),
      };
      renderInner();
      opts.onChange && opts.onChange();
      ui.toast({
        tone: 'success',
        title: `已解析 ${file.name} (${pts.length} 点)`,
        message: autoMsg.length ? '已提取: ' + autoMsg.slice(0, 3).join(' · ') : '已生成预览曲线',
      });
    }

    async function handleImageFiles(fileList) {
      const files = Array.from(fileList || []).filter(Boolean);
      if (!files.length) return;
      for (const file of files) {
        const isImg = /^image\//i.test(file.type) || /\.(png|jpe?g|webp|gif|bmp|svg|tif|tiff)$/i.test(file.name);
        if (!isImg) {
          ui.toast({ tone: 'error', title: '文件格式不支持作为图像', message: `${file.name} 请使用数据文件入口或常见图像格式` });
          continue;
        }
        let previewUrl = '';
        const isTiff = /\.tiff?$/i.test(file.name) || file.type === 'image/tiff';
        if (isTiff && P.media) {
          const ab = await file.arrayBuffer();
          const pngBlob = await P.media.decodeTiffToPngBlob(ab);
          if (pngBlob) previewUrl = URL.createObjectURL(pngBlob);
        } else {
          previewUrl = URL.createObjectURL(file);
        }
        draft.images.push({
          id: P.media ? P.media.uid('img') : 'img_' + Date.now(),
          file,
          previewUrl,
          name: file.name,
          mime: file.type,
          size: file.size || 0,
          kind: 'image',
          caption: file.name.replace(/\.[^.]+$/, ''),
        });
      }
      renderInner();
      opts.onChange && opts.onChange();
    }

    async function handleRawAttachments(fileList) {
      const files = Array.from(fileList || []).filter(Boolean);
      files.forEach((file) => {
        draft.rawFiles.push({
          id: P.media ? P.media.uid('file') : 'file_' + Date.now(),
          file,
          name: file.name,
          mime: file.type,
          size: file.size || 0,
          kind: 'data',
          caption: file.name,
        });
      });
      renderInner();
      opts.onChange && opts.onChange();
    }

    function bindDropzone(el, inputEl, onFiles) {
      if (!el || !inputEl) return;
      el.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        inputEl.click();
      });
      inputEl.addEventListener('change', async () => {
        try {
          if (inputEl.files && inputEl.files.length) await onFiles(inputEl.files);
        } catch (err) {
          ui.toast({ tone: 'error', title: '文件导入失败', message: (err && err.message) || '请检查文件格式' });
        } finally {
          inputEl.value = '';
        }
      });
      el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('dragover'); });
      el.addEventListener('dragleave', () => el.classList.remove('dragover'));
      el.addEventListener('drop', async (e) => {
        e.preventDefault();
        el.classList.remove('dragover');
        try {
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
            await onFiles(e.dataTransfer.files);
          }
        } catch (err) {
          ui.toast({ tone: 'error', title: '文件导入失败', message: (err && err.message) || '请检查文件格式' });
        }
      });
    }

    function renderInner() {
      const activeCurveInfo = draft.curveDraft || (!draft.removeCurve ? draft.existingCurve : null);
      const curvePts = getActiveCurvePts();

      card.innerHTML = `
        <div class="method-card-head">
          <span class="sq" style="background:${meth.color}">${icon(meth.icon)}</span>
          <div class="mc-title">
            <b>${esc(meth.name)}</b>
            <input class="mc-cal-input" type="text" data-mc-cal value="${esc(draft.caliber)}" placeholder="输入测试口径 / 条件，如 ${esc(meth.caliber)}">
          </div>
          ${opts.onRemove ? `<button class="gbtn plain sm" type="button" data-mc-remove aria-label="移除 ${esc(meth.name)}">${icon('xmark', 'sm')}</button>` : ''}
        </div>

        ${isPrimaryImage ? `
          <div class="dropzone" data-dz-img>
            <input type="file" accept=".png,.jpg,.jpeg,.webp,.bmp,.svg,.tif,.tiff,image/*" multiple hidden data-inp-img>
            ${icon('image')}
            <div>
              <b>拖拽或点击上传 ${esc(meth.name)} 图片</b>
              <small>支持 PNG / JPG / WebP / TIF / TIFF（支持多张上传，${methId === 'optical' ? '可填写“20× 明场 / 暗场 / 宏观照片”等图注' : '可填写“表面 50k× / 截面”等图注'}）</small>
            </div>
          </div>
        ` : ''}

        ${hasCurveCap ? `
          <div class="dropzone ${activeCurveInfo ? 'compact' : ''}" data-dz-curve>
            <input type="file" accept="${esc(meth.acceptData || '.txt,.csv,.xy,.dat,.tsv,.asc')}" hidden data-inp-curve>
            ${icon('upload')}
            <div>
              <b>${activeCurveInfo ? `重新导入 ${esc(meth.name)} 原始数据文件` : `拖拽或点击导入 ${esc(meth.name)} 原始数据`}</b>
              <small>支持 ${esc((meth.acceptData || '.txt,.csv,.xy,.dat').replace(/\./g, '').toUpperCase().replace(/,/g, ' / '))} 两列数值文件，自动绘图并提取特征参数</small>
            </div>
          </div>
        ` : ''}

        ${activeCurveInfo ? `
          <div class="file-pill">
            ${icon('chart', 'sm')}
            <span><b>${esc(activeCurveInfo.fileName)}</b> · ${activeCurveInfo.pointCount || (curvePts ? curvePts.length : 0)} 点${activeCurveInfo.xRange ? ` · ${P.fmtSmart(activeCurveInfo.xRange[0], 2)}–${P.fmtSmart(activeCurveInfo.xRange[1], 2)}` : ''}</span>
            <button class="gbtn plain sm destructive" type="button" data-del-curve aria-label="移除曲线">${icon('trash', 'sm')}</button>
          </div>
          ${methId === 'xrd' && curvePts ? `
            <div class="xrd-win-row">
              <span>自动寻峰范围：</span>
              ${[['auto', '自动 (优先 13–15.5°)'], ['13-15.5', '13–15.5°'], ['27-30', '27–30°'], ['global', '全局最高峰']].map(([w, lbl]) => `
                <button type="button" class="chip sm ${draft.xrdWindow === w ? 'on' : ''}" data-xrd-win="${w}">${lbl}</button>
              `).join('')}
            </div>
          ` : ''}
          ${methId === 'giwaxs' && curvePts ? `
            <div class="xrd-win-row">
              <span>自动寻峰范围：</span>
              ${[['auto', '自动 (优先 0.85–1.15 Å⁻¹)'], ['0.85-1.15', '(100) 0.85–1.15'], ['1.8-2.2', '(200) 1.8–2.2'], ['lowq', '低 q 0.2–0.92'], ['global', '全局最高峰']].map(([w, lbl]) => `
                <button type="button" class="chip sm ${draft.giwaxsWindow === w ? 'on' : ''}" data-giwaxs-win="${w}">${lbl}</button>
              `).join('')}
            </div>
          ` : ''}
          ${curvePts ? `<div class="mini-chart"><div class="chart" data-mini-chart></div></div>` : ''}
        ` : ''}

        ${draft.images.length ? `
          <div class="img-grid">
            ${draft.images.map((im, idx) => {
              const mediaKey = im.previewKey || im.storageKey || '';
              return `<div class="img-card">
                <div class="img-thumb" data-prev-img="${idx}" role="button" tabindex="0" title="点击放大预览">
                  ${im.previewUrl
                    ? `<img src="${esc(im.previewUrl)}" alt="${esc(im.caption || im.name)}">`
                    : mediaKey
                      ? `<img data-media-key="${esc(mediaKey)}" data-media-mime="${esc(im.mime || '')}" alt="${esc(im.caption || im.name)}">`
                      : `<div class="img-fallback">${icon('image')}<span>${esc(im.name)}</span></div>`}
                  <button class="img-del" type="button" data-del-img="${idx}" aria-label="删除图片">${icon('xmark', 'xs')}</button>
                </div>
                <input class="img-cap-input" type="text" data-img-cap="${idx}" value="${esc(im.caption || '')}" placeholder="${methId === 'optical' ? '输入图注，如 20× 明场 / 宏观照' : methId === 'giwaxs' ? '输入图注，如 2D qz–qxy 图 / 低 q 放大 / 差分图 / (100) 极图' : '输入图注，如 表面 50k×'}">
              </div>`;
            }).join('')}
          </div>
        ` : ''}

        ${!isPrimaryImage ? `
          <div class="mc-sub-upload">
            <input type="file" accept=".png,.jpg,.jpeg,.webp,.bmp,.svg,.tif,.tiff,image/*" multiple hidden data-inp-img>
            <button class="gbtn plain sm" type="button" data-btn-img>${icon('image', 'sm')}<span>${methId === 'giwaxs' ? '+ 上传 2D qz–qxy 衍射图 / 极图 / 差分图 (支持 32-bit TIFF)' : `+ 上传 ${esc(meth.name)} 谱图 / 截图`}</span></button>
          </div>
        ` : `
          <div class="mc-sub-upload">
            <input type="file" accept=".txt,.csv,.dat,.xy,.tsv,.asc,.pdf,.json" multiple hidden data-inp-raw>
            <button class="gbtn plain sm" type="button" data-btn-raw>${icon('fileText', 'sm')}<span>+ 附带原始数据文件</span></button>
            ${draft.rawFiles.map((rf, ri) => `<span class="file-tag">${esc(rf.name)} <button type="button" data-del-raw="${ri}" style="color:var(--red);font-weight:700">×</button></span>`).join('')}
          </div>
        `}

        <div class="form-group mc-metrics">
          ${methId === 'jv' ? `<div class="form-row"><label>扫描方向</label><div data-mc-scan style="margin-left:auto"></div></div>` : ''}
          ${paramKeys.map((k) => {
            const def = P.METRICS[k];
            if (!def) return '';
            return `<div class="form-row">
              <label>${esc(def.label)}</label>
              <input class="input" type="number" step="any" data-mc-key="${k}" value="${esc(draft.metrics[k] != null ? draft.metrics[k] : '')}" placeholder="可选">
              <span class="unit">${esc(def.unit || '')}</span>
            </div>`;
          }).join('')}
          <div class="form-row">
            <label>测试备注</label>
            <input class="input" type="text" data-mc-note value="${esc(draft.note)}" placeholder="可选，如扫描步长、倍率或异常说明">
          </div>
        </div>
      `;

      if (P.media) P.media.hydrateImages(card);

      // Bind inputs
      const calInput = $('[data-mc-cal]', card);
      if (calInput) calInput.addEventListener('input', () => { draft.caliber = calInput.value; });
      const noteInput = $('[data-mc-note]', card);
      if (noteInput) noteInput.addEventListener('input', () => { draft.note = noteInput.value; });

      $$('[data-mc-key]', card).forEach((inp) => {
        inp.addEventListener('input', () => { draft.metrics[inp.dataset.mcKey] = inp.value; });
      });

      const scanSlot = $('[data-mc-scan]', card);
      if (scanSlot) {
        scanSlot.appendChild(ui.segmented({
          value: draft.scan || '反向',
          options: [{ value: '反向', label: '反向' }, { value: '正向', label: '正向' }, { value: '其他', label: '其他' }],
          onChange: (v) => { draft.scan = v; },
        }));
      }

      const rmBtn = $('[data-mc-remove]', card);
      if (rmBtn && opts.onRemove) rmBtn.addEventListener('click', () => opts.onRemove());

      if (isPrimaryImage) {
        bindDropzone($('[data-dz-img]', card), $('[data-inp-img]', card), handleImageFiles);
        const btnRaw = $('[data-btn-raw]', card);
        const inpRaw = $('[data-inp-raw]', card);
        if (btnRaw && inpRaw) {
          btnRaw.addEventListener('click', () => inpRaw.click());
          inpRaw.addEventListener('change', async () => {
            if (inpRaw.files && inpRaw.files.length) await handleRawAttachments(inpRaw.files);
            inpRaw.value = '';
          });
        }
        $$('[data-del-raw]', card).forEach((b) => {
          b.addEventListener('click', () => {
            const idx = parseInt(b.dataset.delRaw, 10);
            draft.rawFiles.splice(idx, 1);
            renderInner();
          });
        });
      } else {
        bindDropzone($('[data-dz-curve]', card), $('[data-inp-curve]', card), handleCurveFiles);
        const btnImg = $('[data-btn-img]', card);
        const inpImg = $('[data-inp-img]', card);
        if (btnImg && inpImg) {
          btnImg.addEventListener('click', () => inpImg.click());
          inpImg.addEventListener('change', async () => {
            if (inpImg.files && inpImg.files.length) await handleImageFiles(inpImg.files);
            inpImg.value = '';
          });
        }
      }

      const delCurveBtn = $('[data-del-curve]', card);
      if (delCurveBtn) {
        delCurveBtn.addEventListener('click', () => {
          if (draft.existingCurve && draft.existingCurve.storageKey) {
            draft.existingCurve = null;
          }
          draft.curveDraft = null;
          draft.removeCurve = true;
          renderInner();
          opts.onChange && opts.onChange();
        });
      }

      $$('[data-xrd-win]', card).forEach((b) => {
        b.addEventListener('click', () => {
          draft.xrdWindow = b.dataset.xrdWin;
          if (curvePts) {
            const ext = P.parsers.extractMetrics('xrd', curvePts, { window: draft.xrdWindow });
            ['xrdPeak', 'xrdFwhm', 'xrdInt'].forEach((k) => {
              if (ext[k] != null) draft.metrics[k] = String(ext[k]);
            });
          }
          renderInner();
        });
      });

      $$('[data-giwaxs-win]', card).forEach((b) => {
        b.addEventListener('click', () => {
          draft.giwaxsWindow = b.dataset.giwaxsWin;
          if (curvePts) {
            const ext = P.parsers.extractMetrics('giwaxs', curvePts, { window: draft.giwaxsWindow });
            ['giwaxsQ', 'giwaxsFwhm', 'giwaxsInt'].forEach((k) => {
              if (ext[k] != null) draft.metrics[k] = String(ext[k]);
            });
          }
          renderInner();
        });
      });

      $$('[data-img-cap]', card).forEach((inp) => {
        inp.addEventListener('input', () => {
          const idx = parseInt(inp.dataset.imgCap, 10);
          if (draft.images[idx]) draft.images[idx].caption = inp.value;
        });
      });

      $$('[data-del-img]', card).forEach((b) => {
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = parseInt(b.dataset.delImg, 10);
          const im = draft.images[idx];
          if (im) {
            if (im.previewUrl && im.previewUrl.startsWith('blob:')) {
              try { URL.revokeObjectURL(im.previewUrl); } catch (_e) { /* ignore */ }
            }
          }
          draft.images.splice(idx, 1);
          renderInner();
          opts.onChange && opts.onChange();
        });
      });

      $$('[data-prev-img]', card).forEach((el) => {
        el.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          const idx = parseInt(el.dataset.prevImg, 10);
          ui.lightbox(draft.images.map((im) => ({
            url: im.previewUrl || '',
            storageKey: im.storageKey,
            previewKey: im.previewKey,
            name: im.name,
            caption: im.caption,
            mime: im.mime,
            meta: meth.name,
          })), idx);
        });
      });

      const miniEl = $('[data-mini-chart]', card);
      if (miniEl && curvePts && curvePts.length) {
        charts.render(miniEl, 'curves', {
          title: `${meth.name} 预览`,
          series: [{ label: activeCurveInfo.fileName || meth.name, color: meth.color, pts: curvePts }],
          xName: meth.axes.x,
          xLabel: meth.axes.x,
          yLabel: meth.axes.y,
          yLog: !!meth.axes.yLog,
          xDec: methId === 'giwaxs' ? 3 : methId === 'jv' || methId === 'xrd' ? 2 : (methId === 'abs' || methId === 'insituPl' || methId === 'lsPl') ? 1 : 0,
          yDec: methId === 'ta' ? 5 : 2,
          height: 155,
        });
      }
    }

    renderInner();
    return card;
  }

  async function commitMethodDrafts(draftMap, targetSample, media) {
    targetSample.m = targetSample.m || {};
    targetSample.curves = targetSample.curves || {};
    targetSample.files = targetSample.files || {};
    targetSample.methodMeta = targetSample.methodMeta || {};

    for (const [mid, draft] of draftMap.entries()) {
      const meth = P.methodById(mid);
      if (!meth) continue;

      // Metrics
      const keys = meth.id === 'jv' ? ['voc', 'jsc', 'ff', 'area'] : (meth.keys || []);
      keys.forEach((k) => {
        const raw = draft.metrics[k] != null ? String(draft.metrics[k]).trim() : '';
        if (raw === '' || !isFinite(Number(raw))) delete targetSample.m[k];
        else targetSample.m[k] = Number(raw);
      });
      if (mid === 'jv') {
        targetSample.scan = draft.scan || '反向';
        if (targetSample.m.voc != null && targetSample.m.jsc != null && targetSample.m.ff != null) {
          targetSample.m.pce = Math.round(targetSample.m.voc * targetSample.m.jsc * targetSample.m.ff * 1000) / 100000;
        } else {
          delete targetSample.m.pce;
        }
      }

      // Curve
      if (draft.removeCurve && !draft.curveDraft) {
        delete targetSample.curves[mid];
      } else if (draft.curveDraft && P.media) {
        const savedCurve = await media.saveCurvePoints(draft.curveDraft.pts, draft.curveDraft);
        targetSample.curves[mid] = savedCurve;
      } else if (draft.existingCurve) {
        targetSample.curves[mid] = draft.existingCurve;
      }

      // Images & raw files
      const savedFiles = [];
      for (const im of draft.images) {
        if (im.file && P.media) {
          const savedImg = await media.saveImageFile(im.file, im.caption);
          media.releasePreview(im.previewUrl);
          savedFiles.push(savedImg);
        } else if (im.storageKey) {
          savedFiles.push({
            id: im.id,
            storageKey: im.storageKey,
            previewKey: im.previewKey || null,
            name: im.name,
            mime: im.mime || '',
            size: im.size || 0,
            kind: 'image',
            caption: im.caption || '',
            addedAt: im.addedAt || new Date().toISOString().slice(0, 10),
          });
        }
      }
      for (const rf of draft.rawFiles) {
        if (rf.file && P.media) {
          savedFiles.push(await media.saveRawFile(rf.file, rf.caption));
        } else if (rf.storageKey) {
          savedFiles.push(rf);
        }
      }
      if (savedFiles.length) targetSample.files[mid] = savedFiles;
      else delete targetSample.files[mid];

      // Meta
      const hasCustomCal = draft.caliber && draft.caliber.trim() && draft.caliber.trim() !== meth.caliber;
      const hasNote = draft.note && draft.note.trim();
      if (hasCustomCal || hasNote) {
        targetSample.methodMeta[mid] = {
          caliber: draft.caliber ? draft.caliber.trim() : '',
          note: draft.note ? draft.note.trim() : '',
          date: draft.date || new Date().toISOString().slice(0, 10),
        };
      } else {
        delete targetSample.methodMeta[mid];
      }
    }
  }

  function openAddSampleSheet(prefillBatch, editSample) {
    const isEdit = Boolean(editSample);
    const today = new Date().toISOString().slice(0, 10);
    const batches = P.store.user.batches;
    const defaultBatch = (editSample && editSample.batch) || prefillBatch || (batches[0] && batches[0].id) || `EXP-${today.replace(/-/g, '').slice(2)}`;

    const userSamples = P.store.user.samples || [];
    const sameBatchSamples = userSamples.filter((s) => s.batch === defaultBatch);
    const existingConds = P.getConditions(sameBatchSamples.length ? sameBatchSamples : userSamples, false);
    const condSuggestions = existingConds.length ? existingConds : ['Control', 'Passivated'];

    // Initial preparation params
    let paramRows = [];
    if (isEdit) {
      paramRows = P.samplePrepParams(editSample).map((p) => ({ name: p.name, value: p.value, unit: p.unit }));
    } else if (sameBatchSamples.length) {
      const templateSample = sameBatchSamples[sameBatchSamples.length - 1];
      paramRows = P.samplePrepParams(templateSample).map((p) => ({ name: p.name, value: '', unit: p.unit }));
    } else {
      paramRows = [
        { name: '退火温度', value: '', unit: '°C' },
        { name: '膜厚', value: '', unit: 'nm' },
      ];
    }

    // Active characterization methods
    const activeMethods = new Set();
    const methodDrafts = new Map();
    if (isEdit) {
      const curBatch = P.store.user.batches.find((b) => b.id === editSample.batch);
      P.records(editSample, curBatch).forEach((r) => {
        activeMethods.add(r.method.id);
        methodDrafts.set(r.method.id, createMethodDraft(r.method.id, editSample));
      });
    }

    const body = document.createElement('div');
    body.innerHTML = `
      <div class="form-title">基本信息</div>
      <div class="form-group">
        <div class="form-row"><label>所属批次</label><input class="input" id="fBatch" value="${esc(defaultBatch)}" placeholder="如 OPTO-2604"></div>
        <div class="form-row"><label>样品编号</label><input class="input" id="fId" value="${esc(editSample ? editSample.id : '')}" placeholder="如 CT-01、PA-01"></div>
        <div class="form-row" style="flex-wrap:wrap;gap:8px">
          <label>实验条件 / 分组</label>
          <input class="input" id="fCond" value="${esc(editSample ? (editSample.cond || '') : '')}" placeholder="如 Control、Passivated">
          <div class="cond-suggest" id="fCondSuggest">
            ${condSuggestions.map((c) => `<button type="button" class="chip sm" data-cond-pick="${esc(c)}">${esc(c)}</button>`).join('')}
          </div>
        </div>
        <div class="form-row"><label>带隙 Eg</label><input class="input" id="fEg" type="number" step="0.01" value="${esc(editSample && editSample.eg != null ? editSample.eg : '')}" placeholder="可选，如 1.56"><span class="unit">eV</span></div>
      </div>

      <div class="form-title" style="display:flex;align-items:center;justify-content:space-between;padding-right:4px">
        <span>制备参数（按课题自定义，留空不保存）</span>
      </div>
      <div class="preset-pills" id="fParamPresets">
        <button type="button" class="chip sm" data-preset="anneal">+ 退火温度</button>
        <button type="button" class="chip sm" data-preset="thick">+ 膜厚</button>
        <button type="button" class="chip sm" data-preset="conc">+ 浓度</button>
        <button type="button" class="chip sm" data-preset="spin">+ 转速</button>
        <button type="button" class="chip sm" data-preset="custom">+ 自定义参数</button>
      </div>
      <div class="form-group" id="fParamsBox"></div>

      <div class="form-title">表征记录与数据/图件导入（按需勾选，均可选）</div>
      <div class="method-picker" id="fMethPicker"></div>
      <div class="stack mt" id="fMethEditors" style="gap:12px"></div>

      <div class="form-title">制备备注</div>
      <div class="form-group">
        <div class="form-row"><textarea class="input" id="fNote" placeholder="记录前驱体配方、后处理工艺、环境湿度或异常现象">${esc(editSample && editSample.note ? editSample.note : '')}</textarea></div>
      </div>
      <p class="form-foot">保存后将自动写入「我的数据」，图片与原始曲线文件将本地持久保存。</p>
    `;

    // Condition quick-pick chips
    $$('[data-cond-pick]', body).forEach((btn) => {
      btn.addEventListener('click', () => {
        $('#fCond', body).value = btn.dataset.condPick;
      });
    });

    // Dynamic prep parameter rows
    const paramsBox = $('#fParamsBox', body);
    function renderParamRows() {
      if (!paramRows.length) {
        paramsBox.innerHTML = `<div class="form-row"><span class="muted" style="font-size:13.5px">暂无自定义参数，可点击上方快捷标签添加。</span></div>`;
        return;
      }
      paramsBox.innerHTML = paramRows.map((p, idx) => `
        <div class="form-row param-row" data-pidx="${idx}">
          <input class="input left p-name" type="text" value="${esc(p.name)}" placeholder="参数名 (如 退火温度)">
          <input class="input p-val" type="text" value="${esc(p.value)}" placeholder="数值或说明 (如 2)">
          <input class="input p-unit" type="text" value="${esc(p.unit)}" placeholder="单位">
          <button type="button" class="gbtn plain sm" data-pdel="${idx}" aria-label="删除参数">${icon('xmark', 'sm')}</button>
        </div>
      `).join('');
      $$('.param-row', paramsBox).forEach((row) => {
        const idx = parseInt(row.dataset.pidx, 10);
        $('.p-name', row).addEventListener('input', (e) => { paramRows[idx].name = e.target.value; });
        $('.p-val', row).addEventListener('input', (e) => { paramRows[idx].value = e.target.value; });
        $('.p-unit', row).addEventListener('input', (e) => { paramRows[idx].unit = e.target.value; });
      });
      $$('[data-pdel]', paramsBox).forEach((btn) => {
        btn.addEventListener('click', () => {
          paramRows.splice(parseInt(btn.dataset.pdel, 10), 1);
          renderParamRows();
        });
      });
    }
    renderParamRows();

    $$('[data-preset]', body).forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.preset;
        if (p === 'anneal') paramRows.push({ name: '退火温度', value: '', unit: '°C' });
        else if (p === 'thick') paramRows.push({ name: '膜厚', value: '', unit: 'nm' });
        else if (p === 'conc') paramRows.push({ name: '前驱体浓度', value: '', unit: 'M' });
        else if (p === 'spin') paramRows.push({ name: '旋涂转速', value: '', unit: 'rpm' });
        else paramRows.push({ name: '', value: '', unit: '' });
        renderParamRows();
      });
    });

    // Method picker & editors
    const pickerEl = $('#fMethPicker', body);
    const editorsEl = $('#fMethEditors', body);

    function renderMethodSection() {
      pickerEl.innerHTML = P.METHOD_ORDER_UI.map((mid) => {
        const meth = P.methodById(mid);
        const on = activeMethods.has(mid);
        const dr = methodDrafts.get(mid);
        let badge = '';
        if (dr) {
          const cnt = dr.images.length + (dr.curveDraft || (!dr.removeCurve && dr.existingCurve) ? 1 : 0);
          if (cnt > 0) badge = `<span class="ccount">${cnt}</span>`;
        }
        return `<button type="button" class="chip ${on ? 'on' : ''}" data-pick-meth="${mid}" style="--c:${meth.color}" aria-pressed="${on}">
          <span class="cdot"></span><span>${esc(meth.name)}</span>${badge}
        </button>`;
      }).join('');

      $$('[data-pick-meth]', pickerEl).forEach((btn) => {
        btn.addEventListener('click', () => {
          const mid = btn.dataset.pickMeth;
          if (activeMethods.has(mid)) {
            activeMethods.delete(mid);
          } else {
            activeMethods.add(mid);
            if (!methodDrafts.has(mid)) methodDrafts.set(mid, createMethodDraft(mid, editSample));
          }
          renderMethodSection();
        });
      });

      editorsEl.innerHTML = '';
      P.METHOD_ORDER_UI.forEach((mid) => {
        if (!activeMethods.has(mid)) return;
        const dr = methodDrafts.get(mid) || createMethodDraft(mid, editSample);
        methodDrafts.set(mid, dr);
        editorsEl.appendChild(renderMethodEditorCard(mid, dr, {
          onChange: () => {
            // refresh counts in picker chips without destroying editors
            const chip = $(`[data-pick-meth="${mid}"]`, pickerEl);
            if (chip) {
              const cnt = dr.images.length + (dr.curveDraft || (!dr.removeCurve && dr.existingCurve) ? 1 : 0);
              let cc = $('.ccount', chip);
              if (cnt > 0) {
                if (!cc) { cc = document.createElement('span'); cc.className = 'ccount'; chip.appendChild(cc); }
                cc.textContent = cnt;
              } else if (cc) {
                cc.remove();
              }
            }
          },
          onRemove: () => {
            activeMethods.delete(mid);
            renderMethodSection();
          },
        }));
      });
    }
    renderMethodSection();

    ui.sheet({
      title: isEdit ? `编辑样品 ${editSample.id}` : '添加样品',
      cls: 'wide',
      body,
      doneLabel: '保存样品',
      onDone: async () => {
        const batchId = $('#fBatch', body).value.trim();
        const sid = $('#fId', body).value.trim();
        if (!batchId || !sid) {
          ui.toast({ tone: 'error', title: '请填写批次与样品编号', message: '批次号和样品编号不能为空' });
          return false;
        }
        const cond = $('#fCond', body).value.trim() || '未分组';
        if (P.store.user.samples.some(s => s !== editSample && s.batch === batchId && s.id === sid)) {
          ui.toast({ tone: 'error', title: '该批次已有相同样品编号', message: '请更换编号，或从原样品的“编辑”入口修改。' });
          $('#fId', body).focus();
          return false;
        }

        const egRaw = $('#fEg', body).value.trim();
        const eg = egRaw !== '' && isFinite(Number(egRaw)) ? Number(egRaw) : null;
        const cleanParams = paramRows
          .map((p) => ({ name: p.name.trim(), value: String(p.value || '').trim(), unit: String(p.unit || '').trim() }))
          .filter((p) => p.name && p.value !== '');

        const sampleObj = isEdit ? structuredClone(editSample) : { m: {}, curves: {}, files: {}, methodMeta: {}, demo: false };
        sampleObj.id = sid;
        sampleObj.batch = batchId;
        sampleObj.cond = cond;
        sampleObj.eg = eg;
        sampleObj.params = cleanParams;
        // Preserve unknown properties and migrate only fields displayed by the local adapter.
        for (const { key, name } of P.legacyFields) {
          if (editSample && !editSample.params?.some(p => p?.name === name)) delete sampleObj[key];
        }
        sampleObj.note = $('#fNote', body).value.trim();
        sampleObj.demo = false;

        // Remove data for unchecked methods if edited
        const activeDrafts = new Map();
        for (const mid of activeMethods) {
          if (methodDrafts.has(mid)) activeDrafts.set(mid, methodDrafts.get(mid));
        }
        if (isEdit) {
          for (const mid of methodDrafts.keys()) {
            if (!activeMethods.has(mid)) P.removeMethod(sampleObj, P.methodById(mid));
          }
        }

        if (!await P.store.change(async (user, edit, media) => {
          if (!user.batches.some(b => b.id === batchId)) {
            user.batches.unshift({
              id: batchId, date: today, note: '个人实验批次',
              category: state.category === 'all' || state.category === 'none' ? null : state.category,
            });
          }
          await commitMethodDrafts(activeDrafts, sampleObj, media);
          if (isEdit) {
            const index = user.samples.indexOf(editSample);
            if (index < 0) throw new Error('样品已变化，请重新打开。');
            user.samples[index] = sampleObj;
          } else user.samples.push(sampleObj);
        })) return false;
        setDemoMode(false);
        state.selectedBatch = batchId;
        state.selectedSample = sid;
        renderRoute();
        ui.toast({ tone: 'success', title: `已保存样品 ${sid}`, message: `批次 ${batchId} · ${cond}` });
      },
    });
  }

  function openAddMeasurementSheet(sample, batch, preselectMethodId) {
    let selMethod = preselectMethodId || 'sem';
    const drafts = new Map();
    drafts.set(selMethod, createMethodDraft(selMethod, sample));

    const body = document.createElement('div');
    body.innerHTML = `
      <div class="callout">
        ${icon('upload')}
        <div>为样品 <b>${esc(sample.id)}</b> (${esc(sample.cond || '未分组')}) 导入表征数据、原始曲线或电镜图像。</div>
      </div>
      <div class="form-title">选择表征方法</div>
      <div class="method-picker" id="amPicker"></div>
      <div class="mt" id="amEditor"></div>
    `;

    const picker = $('#amPicker', body);
    const editorWrap = $('#amEditor', body);

    function render() {
      picker.innerHTML = P.METHOD_ORDER_UI.map((mid) => {
        const meth = P.methodById(mid);
        const on = selMethod === mid;
        return `<button type="button" class="chip ${on ? 'on' : ''}" data-am-pick="${mid}" style="--c:${meth.color}">${'<span class="cdot"></span>'}<span>${esc(meth.name)}</span></button>`;
      }).join('');
      $$('[data-am-pick]', picker).forEach((b) => {
        b.addEventListener('click', () => {
          selMethod = b.dataset.amPick;
          if (!drafts.has(selMethod)) drafts.set(selMethod, createMethodDraft(selMethod, sample));
          render();
        });
      });
      editorWrap.innerHTML = '';
      editorWrap.appendChild(renderMethodEditorCard(selMethod, drafts.get(selMethod), {}));
    }
    render();

    ui.sheet({
      title: `导入/编辑表征 · ${sample.id}`,
      cls: 'wide',
      body,
      doneLabel: '保存表征',
      onDone: async () => {
        if (!await P.store.change((user, edit, media) => commitMethodDrafts(drafts, edit(sample), media))) return false;
        renderRoute();
        ui.toast({ tone: 'success', title: `已更新 ${sample.id} 表征数据`, message: P.methodById(selMethod).name });
      },
    });
  }

  function openAddBatchSheet(editBatch) {
    const isEdit = Boolean(editBatch && editBatch.id);
    const today = new Date().toISOString().slice(0, 10);
    let selCat = isEdit
      ? (editBatch.category || '__none__')
      : (state.category === 'all' || state.category === 'none' ? '__none__' : state.category);

    const purposeImgs = isEdit && Array.isArray(editBatch.purposeImages)
      ? editBatch.purposeImages.map((f) => Object.assign({}, f))
      : [];
    const protocolImgs = isEdit && Array.isArray(editBatch.protocolImages)
      ? editBatch.protocolImages.map((f) => Object.assign({}, f))
      : [];

    const body = document.createElement('div');
    body.innerHTML = `
      <div class="form-title">批次基本信息</div>
      <div class="form-group">
        <div class="form-row"><label>批次编号</label><input class="input" id="bId" value="${esc(isEdit ? editBatch.id : `EXP-${today.replace(/-/g, '').slice(2)}`)}"></div>
        <div class="form-row"><label>制备日期</label><input class="input" id="bDate" type="date" value="${esc(isEdit ? (editBatch.date || today) : today)}"></div>
        <div class="form-row"><label>所属分类</label><div id="bCatSlot" style="margin-left:auto"></div></div>
        <div class="form-row"><label>实验体系 / 变量</label><input class="input" id="bTopic" value="${esc(isEdit ? (editBatch.topic || '') : '')}" placeholder="如 界面钝化浓度梯度调控（可选）"></div>
        <div class="form-row"><label>批次备注</label><input class="input" id="bNote" value="${esc(isEdit ? (editBatch.note || '') : '')}" placeholder="如 前驱体调控实验"></div>
      </div>

      <div class="form-title">实验目的（文字与配图，可选）</div>
      <div class="form-group">
        <div class="form-row"><textarea class="input tall" id="bPurpose" rows="3" placeholder="记录本批次实验要验证的科学问题、对照变量或预期目标">${esc(isEdit ? (editBatch.purpose || '') : '')}</textarea></div>
      </div>
      <div class="mt" style="margin-top:10px">
        <div class="dropzone compact" id="bpPurposeDz">
          <input type="file" accept=".png,.jpg,.jpeg,.webp,.bmp,.svg,.tif,.tiff,image/*" multiple hidden id="bpPurposeInp">
          ${icon('image')}
          <div>
            <b>上传实验目的配图（可选，支持多选 / Ctrl+V 粘贴）</b>
            <small>可导入实验设计示意图、参考文献对照图或表征目标图</small>
          </div>
        </div>
        <div class="img-grid mt" id="bpPurposeGrid" style="margin-top:10px"></div>
      </div>

      <div class="form-title">实验方案（文字与流程图/配图，可选）</div>
      <div class="form-group">
        <div class="form-row"><textarea class="input tall" id="bProtocol" rows="5" placeholder="记录前驱体配方、各条件添加比例、旋涂/退火步骤及测试计划（支持直接 Ctrl+V 粘贴截图）">${esc(isEdit ? (editBatch.protocol || '') : '')}</textarea></div>
      </div>
      <div class="mt" style="margin-top:10px">
        <div class="dropzone compact" id="bpProtoDz">
          <input type="file" accept=".png,.jpg,.jpeg,.webp,.bmp,.svg,.tif,.tiff,image/*" multiple hidden id="bpProtoInp">
          ${icon('image')}
          <div>
            <b>拖拽、点击上传实验方案图片或流程图</b>
            <small>支持 PNG / JPG / WebP / TIF / TIFF，也可直接在弹窗内 Ctrl+V 粘贴截图</small>
          </div>
        </div>
        <div class="img-grid mt" id="bpProtoGrid" style="margin-top:10px"></div>
      </div>

      <p class="form-foot">保存后将自动写入「我的数据」，图片将持久化存储在本地。</p>
    `;

    // Category pull-down inside batch modal
    const bCatSlot = $('#bCatSlot', body);
    function renderCatPull() {
      bCatSlot.innerHTML = '';
      const pBtn = ui.pull({
        value: selCat,
        options: batchCatOptions(),
        extra: [{
          value: '_newcat_batch',
          label: '新建分类',
          icon: 'plus',
          tint: true,
          action: async () => {
            const res = await ui.alert({
              title: '新建实验分类',
              message: '输入新分类名称后将自动选中该分类。',
              input: { placeholder: '如：界面钝化工艺优化' },
              actions: [{ label: '取消' }, { label: '创建', primary: true }],
            });
            if (res.index === 1 && res.input) {
              if (!P.store.user.categories.includes(res.input)) {
                if (!await P.store.change(user => user.categories.push(res.input))) return;
              }
              selCat = res.input;
              renderCatPull();
            }
          },
        }],
        onChange: (v) => { selCat = v; },
      });
      bCatSlot.appendChild(pBtn);
    }
    renderCatPull();

    async function addImagesTo(arr, fileList, gridRenderer) {
      const files = Array.from(fileList || []).filter(Boolean);
      if (!files.length) return;
      for (const file of files) {
        const isImg = /^image\//i.test(file.type) || /\.(png|jpe?g|webp|gif|bmp|svg|tif|tiff)$/i.test(file.name);
        if (!isImg) {
          ui.toast({ tone: 'error', title: '仅支持图片文件', message: file.name });
          continue;
        }
        let previewUrl = '';
        const isTiff = /\.tiff?$/i.test(file.name) || file.type === 'image/tiff';
        if (isTiff && P.media) {
          const ab = await file.arrayBuffer();
          const pngBlob = await P.media.decodeTiffToPngBlob(ab);
          if (pngBlob) previewUrl = URL.createObjectURL(pngBlob);
        } else {
          previewUrl = URL.createObjectURL(file);
        }
        arr.push({
          id: P.media ? P.media.uid('img') : 'img_' + Date.now(),
          file,
          previewUrl,
          name: file.name || `paste_${Date.now()}.png`,
          mime: file.type || 'image/png',
          size: file.size || 0,
          kind: 'image',
          caption: (file.name || '').replace(/\.[^.]+$/, '') || '实验配图',
        });
      }
      gridRenderer();
    }

    function setupImgSection(dzId, inpId, gridId, arr, metaLabel) {
      const dz = $(dzId, body);
      const inp = $(inpId, body);
      const grid = $(gridId, body);

      function renderGrid() {
        if (!arr.length) {
          grid.style.display = 'none';
          grid.innerHTML = '';
          return;
        }
        grid.style.display = 'grid';
        grid.innerHTML = arr.map((im, idx) => {
          const mediaKey = im.previewKey || im.storageKey || '';
          return `<div class="img-card">
            <div class="img-thumb" data-bp-prev="${idx}" role="button" tabindex="0" title="点击放大预览">
              ${im.previewUrl
                ? `<img src="${esc(im.previewUrl)}" alt="${esc(im.caption || im.name)}">`
                : mediaKey
                  ? `<img data-media-key="${esc(mediaKey)}" data-media-mime="${esc(im.mime || '')}" alt="${esc(im.caption || im.name)}">`
                  : `<div class="img-fallback">${icon('image')}<span>${esc(im.name)}</span></div>`}
              <button class="img-del" type="button" data-bp-del="${idx}" aria-label="删除图片">${icon('xmark', 'xs')}</button>
            </div>
            <input class="img-cap-input" type="text" data-bp-cap="${idx}" value="${esc(im.caption || '')}" placeholder="输入图注">
          </div>`;
        }).join('');
        if (P.media) P.media.hydrateImages(grid);

        $$('[data-bp-cap]', grid).forEach((el) => {
          el.addEventListener('input', () => {
            const idx = parseInt(el.dataset.bpCap, 10);
            if (arr[idx]) arr[idx].caption = el.value;
          });
        });
        $$('[data-bp-del]', grid).forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = parseInt(btn.dataset.bpDel, 10);
            const im = arr[idx];
            if (im) {
              if (im.previewUrl && im.previewUrl.startsWith('blob:')) {
                try { URL.revokeObjectURL(im.previewUrl); } catch (_e) { /* ignore */ }
              }
            }
            arr.splice(idx, 1);
            renderGrid();
          });
        });
        $$('[data-bp-prev]', grid).forEach((el) => {
          el.addEventListener('click', (e) => {
            if (e.target.closest('button')) return;
            const idx = parseInt(el.dataset.bpPrev, 10);
            ui.lightbox(arr.map((im) => ({
              url: im.previewUrl || '',
              storageKey: im.storageKey,
              previewKey: im.previewKey,
              name: im.name,
              caption: im.caption,
              mime: im.mime,
              meta: metaLabel,
            })), idx);
          });
        });
      }

      dz.addEventListener('click', () => inp.click());
      inp.addEventListener('change', async () => {
        if (inp.files && inp.files.length) await addImagesTo(arr, inp.files, renderGrid);
        inp.value = '';
      });
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', async (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
          await addImagesTo(arr, e.dataTransfer.files, renderGrid);
        }
      });

      renderGrid();
      return renderGrid;
    }

    const refreshPurposeGrid = setupImgSection('#bpPurposeDz', '#bpPurposeInp', '#bpPurposeGrid', purposeImgs, '实验目的');
    const refreshProtoGrid = setupImgSection('#bpProtoDz', '#bpProtoInp', '#bpProtoGrid', protocolImgs, '实验方案');

    // Clipboard screenshot paste support
    const onPaste = async (e) => {
      if (!e.clipboardData || !e.clipboardData.items) return;
      const imgFiles = [];
      for (const item of e.clipboardData.items) {
        if (item.type && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imgFiles.push(f);
        }
      }
      if (!imgFiles.length) return;
      e.preventDefault();
      const targetPurpose = document.activeElement === $('#bPurpose', body);
      if (targetPurpose) {
        await addImagesTo(purposeImgs, imgFiles, refreshPurposeGrid);
        ui.toast({ tone: 'success', title: '已从剪贴板粘贴图片', message: '已加入「实验目的」配图' });
      } else {
        await addImagesTo(protocolImgs, imgFiles, refreshProtoGrid);
        ui.toast({ tone: 'success', title: '已从剪贴板粘贴图片', message: '已加入「实验方案」配图' });
      }
    };
    body.addEventListener('paste', onPaste);

    async function persistImgArray(arr, media) {
      const out = [];
      for (const im of arr) {
        if (im.file && P.media) {
          const saved = await media.saveImageFile(im.file, im.caption);
          media.releasePreview(im.previewUrl);
          out.push(saved);
        } else if (im.storageKey) {
          out.push({
            id: im.id,
            storageKey: im.storageKey,
            previewKey: im.previewKey || null,
            name: im.name,
            mime: im.mime || '',
            size: im.size || 0,
            kind: 'image',
            caption: im.caption || '',
            addedAt: im.addedAt || today,
          });
        }
      }
      return out;
    }

    ui.sheet({
      title: isEdit ? `编辑批次 · ${editBatch.id}` : '新建批次',
      cls: 'wide',
      body,
      doneLabel: isEdit ? '保存批次' : '创建批次',
      onClose: () => {
        body.removeEventListener('paste', onPaste);
      },
      onDone: async () => {
        const id = $('#bId', body).value.trim();
        const date = $('#bDate', body).value || today;
        if (!id) { ui.toast({ tone: 'error', title: '请输入批次编号' }); return false; }
        const conflict = P.store.user.batches.some((b) => b.id === id && (!isEdit || b.id !== editBatch.id));
        if (conflict) {
          ui.toast({ tone: 'error', title: '批次已存在', message: id });
          return false;
        }

        const cat = (!selCat || selCat === '__none__') ? null : selCat;

        const nextBatch = {
          id,
          date,
          topic: $('#bTopic', body).value.trim(),
          note: $('#bNote', body).value.trim(),
          category: cat,
          purpose: $('#bPurpose', body).value.trim(),
          protocol: $('#bProtocol', body).value.trim(),
        };
        if (!await P.store.change(async (user, edit, media) => {
          nextBatch.purposeImages = await persistImgArray(purposeImgs, media);
          nextBatch.protocolImages = await persistImgArray(protocolImgs, media);
          if (isEdit) {
            const origId = editBatch.id;
            Object.assign(edit(editBatch), nextBatch);
            if (origId !== id) {
              for (const sample of user.samples) if (sample.batch === origId) edit(sample).batch = id;
            }
          } else user.batches.unshift(nextBatch);
        })) return false;
        setDemoMode(false);
        if (state.category !== 'all') state.category = cat || 'none';
        state.selectedBatch = id;
        if (!isEdit) state.selectedSample = null;
        renderRoute();
        ui.toast({ tone: 'success', title: isEdit ? `已保存批次 ${id}` : `已创建批次 ${id}`, message: cat ? `分类：${cat}` : '未分类' });
      },
    });
  }

  async function openAddCategoryAlert() {
    const res = await ui.alert({
      title: '新建实验分类',
      message: '为制备批次建立课题标签，便于按研究方向筛选。',
      input: { placeholder: '如：界面钝化工艺优化' },
      actions: [{ label: '取消' }, { label: '创建', primary: true }],
    });
    if (res.index === 1 && res.input) {
      if (!P.store.user.categories.includes(res.input)) {
        if (!await P.store.change(user => user.categories.push(res.input))) return;
      }
      state.category = res.input;
      renderRoute();
      ui.toast({ tone: 'success', title: '已添加分类', message: res.input });
    }
  }

  function openAddLitSheet() {
    let selStruct = 'p-i-n';
    let selVer = 'verified';
    const body = document.createElement('div');
    body.innerHTML = `
      <div class="form-title">文献信息</div>
      <div class="form-group">
        <div class="form-row"><label>论文题名</label><input class="input" id="lTitle" placeholder="输入论文标题"></div>
        <div class="form-row"><label>作者与期刊</label><input class="input" id="lJournal" placeholder="如 Zhang 等 · Joule (2026)"></div>
        <div class="form-row"><label>发表日期</label><input class="input" id="lDate" type="date" value="${new Date().toISOString().slice(0, 10)}"></div>
        <div class="form-row"><label>DOI</label><input class="input" id="lDoi" placeholder="10.1038/..."></div>
      </div>

      <div class="form-title">器件指标与证据</div>
      <div class="form-group">
        <div class="form-row"><label>带隙 Eg</label><input class="input" id="lEg" type="number" step="0.01" placeholder="1.56"><span class="unit">eV</span></div>
        <div class="form-row"><label>实测 Voc</label><input class="input" id="lVoc" type="number" step="0.001" placeholder="1.180"><span class="unit">V</span></div>
        <div class="form-row"><label>器件结构</label><div id="lStructSlot" style="margin-left:auto"></div></div>
        <div class="form-row"><label>核验状态</label><div id="lVerSlot" style="margin-left:auto"></div></div>
        <div class="form-row"><label>器件层叠</label><input class="input" id="lStack" placeholder="ITO / HTL / Absorber / ETL / Ag"></div>
        <div class="form-row"><label>实验条件</label><input class="input" id="lCond" placeholder="制备工艺与测试口径"></div>
        <div class="form-row"><label>证据位置</label><input class="input" id="lEvid" placeholder="如 正文 Fig. 3b · 反向 J–V"></div>
      </div>
    `;
    $('#lStructSlot', body).appendChild(ui.segmented({
      value: selStruct,
      options: [{ value: 'p-i-n', label: 'p-i-n' }, { value: 'n-i-p', label: 'n-i-p' }, { value: '其他', label: '其他' }],
      onChange: (v) => { selStruct = v; },
    }));
    $('#lVerSlot', body).appendChild(ui.segmented({
      value: selVer,
      options: [{ value: 'verified', label: '已核验' }, { value: 'pending', label: '待核验' }],
      onChange: (v) => { selVer = v; },
    }));

    ui.sheet({
      title: '添加文献',
      body,
      onDone: async () => {
        const title = $('#lTitle', body).value.trim();
        const eg = parseFloat($('#lEg', body).value);
        const voc = parseFloat($('#lVoc', body).value);
        if (!title || !isFinite(eg) || !isFinite(voc)) {
          ui.toast({ tone: 'error', title: '请填写题名、Eg 和 Voc' });
          return false;
        }
        const item = {
          id: 'U' + Date.now().toString(36),
          title,
          authors: '',
          journal: $('#lJournal', body).value.trim() || '自定义文献',
          date: $('#lDate', body).value,
          doi: $('#lDoi', body).value.trim(),
          eg, voc,
          structure: selStruct,
          stack: $('#lStack', body).value.trim(),
          conditions: $('#lCond', body).value.trim(),
          evidence: $('#lEvid', body).value.trim(),
          verified: selVer === 'verified',
        };
        if (!await P.store.change(user => user.literature.unshift(item))) return false;
        state.litTab = selVer;
        renderRoute();
        ui.toast({ tone: 'success', title: '已添加文献记录', message: `${eg} eV · ${voc} V` });
      },
    });
  }

  function openImportArchiveSheet() {
    let selMethod = 'xrd';
    const drafts = new Map();
    drafts.set(selMethod, createMethodDraft(selMethod, null));

    const body = document.createElement('div');
    body.innerHTML = `
      <div class="form-title">待匹配资料信息</div>
      <div class="form-group">
        <div class="form-row"><label>原标识名</label><input class="input" id="aLabel" placeholder="如 Passivated - SEM / XRD #3"></div>
        <div class="form-row"><label>实验条件</label><input class="input" id="aCond" placeholder="如 Control、Passivated"></div>
        <div class="form-row"><label>来源说明</label><input class="input" id="aSource" placeholder="如 XRD_20261127.xy / 桌面电镜文件夹"></div>
        <div class="form-row"><label>备注</label><input class="input" id="aNote" placeholder="待核对批次编号"></div>
      </div>

      <div class="form-title">表征类型与数据/图像导入</div>
      <div class="method-picker" id="arMethPicker"></div>
      <div class="mt" id="arMethEditor"></div>
      <p class="form-foot">导入后将在「待匹配数据」中列出，核对后可一键合并到实验批次与样品。</p>
    `;

    const picker = $('#arMethPicker', body);
    const editor = $('#arMethEditor', body);
    function renderMeth() {
      picker.innerHTML = P.METHOD_ORDER_UI.map((mid) => {
        const meth = P.methodById(mid);
        const on = selMethod === mid;
        return `<button type="button" class="chip ${on ? 'on' : ''}" data-ar-meth="${mid}" style="--c:${meth.color}"><span class="cdot"></span><span>${esc(meth.name)}</span></button>`;
      }).join('');
      $$('[data-ar-meth]', picker).forEach((b) => {
        b.addEventListener('click', () => {
          selMethod = b.dataset.arMeth;
          if (!drafts.has(selMethod)) drafts.set(selMethod, createMethodDraft(selMethod, null));
          renderMeth();
        });
      });
      editor.innerHTML = '';
      editor.appendChild(renderMethodEditorCard(selMethod, drafts.get(selMethod), {}));
    }
    renderMeth();

    ui.sheet({
      title: '导入待匹配数据',
      cls: 'wide',
      body,
      onDone: async () => {
        const label = $('#aLabel', body).value.trim();
        if (!label) { ui.toast({ tone: 'error', title: '请输入原标识名' }); return false; }
        if (!await P.store.change(async (user, edit, media) => {
          const tmpSample = { m: {}, curves: {}, files: {}, methodMeta: {} };
          const onlyActive = new Map([[selMethod, drafts.get(selMethod)]]);
          await commitMethodDrafts(onlyActive, tmpSample, media);
          const meth = P.methodById(selMethod);
          user.archive.unshift({
            id: 'AR' + Date.now().toString(36),
            label,
            source: $('#aSource', body).value.trim() || '手动导入',
            date: new Date().toISOString().slice(0, 10),
            methodId: selMethod,
            methodName: meth.name,
            cond: $('#aCond', body).value.trim(),
            voc: tmpSample.m.voc != null ? tmpSample.m.voc : null,
            jsc: tmpSample.m.jsc != null ? tmpSample.m.jsc : null,
            ff: tmpSample.m.ff != null ? tmpSample.m.ff : null,
            xrdPeak: tmpSample.m.xrdPeak != null ? tmpSample.m.xrdPeak : null,
            xrdFwhm: tmpSample.m.xrdFwhm != null ? tmpSample.m.xrdFwhm : null,
            giwaxsQ: tmpSample.m.giwaxsQ != null ? tmpSample.m.giwaxsQ : null,
            giwaxsFwhm: tmpSample.m.giwaxsFwhm != null ? tmpSample.m.giwaxsFwhm : null,
            giwaxsOopIp: tmpSample.m.giwaxsOopIp != null ? tmpSample.m.giwaxsOopIp : null,
            giwaxsFh: tmpSample.m.giwaxsFh != null ? tmpSample.m.giwaxsFh : null,
            grain: tmpSample.m.grain != null ? tmpSample.m.grain : null,
            m: tmpSample.m,
            curveMeta: tmpSample.curves[selMethod] || null,
            files: tmpSample.files[selMethod] || [],
            methodMeta: tmpSample.methodMeta[selMethod] || null,
            note: $('#aNote', body).value.trim(),
          });
        })) return false;
        renderRoute();
        ui.toast({ tone: 'success', title: '已导入待匹配数据', message: label });
      },
    });
  }

  function openMatchArchiveSheet(item) {
    const today = new Date().toISOString().slice(0, 10);
    const defaultBatch = (P.store.user.batches[0] && P.store.user.batches[0].id) || `EXP-${today.replace(/-/g, '').slice(2)}`;
    const body = document.createElement('div');
    body.innerHTML = `
      <div class="callout">
        ${icon('link')}
        <div>将「${esc(item.label)}」(${esc(item.methodName || '表征')}) 匹配或合并到我的实验批次样品。若目标样品已存在，将自动合并该表征记录而不覆盖其他表征。</div>
      </div>
      <div class="form-title">目标批次与样品</div>
      <div class="form-group">
        <div class="form-row"><label>目标批次</label><input class="input" id="mBatch" value="${esc(defaultBatch)}"></div>
        <div class="form-row"><label>样品编号</label><input class="input" id="mSample" value="${esc(item.label)}"></div>
      </div>
    `;
    ui.sheet({
      title: '匹配到实验样品',
      body,
      onDone: async () => {
        const batchId = $('#mBatch', body).value.trim();
        const sid = $('#mSample', body).value.trim();
        if (!batchId || !sid) { ui.toast({ tone: 'error', title: '请填写批次和样品编号' }); return false; }
        if (!await P.store.change((user, edit) => {
          if (!user.batches.some((b) => b.id === batchId)) {
            user.batches.unshift({ id: batchId, date: item.date || today, note: '由待匹配数据关联创建', category: null });
          }
          const mid = item.methodId || 'jv';
          let target = user.samples.find((s) => s.id === sid && s.batch === batchId);
          if (target) {
            if (P.records(target).some(r => r.method.id === mid)) {
              ui.toast({ tone: 'error', title: '该样品已有同类表征', message: '请更换编号或编辑原样品，待匹配资料已保留。' });
              return false;
            }
            target = edit(target);
          } else {
            target = {
              id: sid, batch: batchId, cond: item.cond || '未分组',
              params: [], eg: null,
              scan: '反向', note: `关联自 ${item.source}${item.note ? ' · ' + item.note : ''}`,
              m: {}, curves: {}, files: {}, methodMeta: {}, demo: false,
            };
            user.samples.push(target);
          }
          target.m = target.m || {};
          target.curves = target.curves || {};
          target.files = target.files || {};
          target.methodMeta = target.methodMeta || {};

          if (item.m) Object.assign(target.m, item.m);
          if (item.voc != null) target.m.voc = item.voc;
          if (item.jsc != null) target.m.jsc = item.jsc;
          if (item.ff != null) target.m.ff = item.ff;
          if (target.m.voc != null && target.m.jsc != null && target.m.ff != null) {
            target.m.pce = Math.round(target.m.voc * target.m.jsc * target.m.ff * 1000) / 100000;
          }
          if (item.curveMeta) target.curves[mid] = item.curveMeta;
          if (Array.isArray(item.files) && item.files.length) {
            target.files[mid] = (target.files[mid] || []).concat(item.files);
          }
          if (item.methodMeta) target.methodMeta[mid] = item.methodMeta;

          user.archive = user.archive.filter((x) => x.id !== item.id);
        })) return false;
        setDemoMode(false);
        state.selectedBatch = batchId;
        state.selectedSample = sid;
        go('batches');
        ui.toast({ tone: 'success', title: '匹配成功', message: `${sid} 已合并至 ${batchId}` });
      },
    });
  }

  /* ---------- Router ---------- */
  function renderRoute(animate) {
    ui.closeMenu();
    charts.tip.hide();
    state.route = parseHash();
    updateChrome();

    const view = $('#view');
    if (animate !== false) {
      view.classList.remove('enter');
      view.offsetWidth;
      view.classList.add('enter');
    }

    switch (state.route) {
      case 'overview': renderOverview(view, animate !== false); break;
      case 'mapping': if (P.mapping && P.mapping.render) P.mapping.render(view); break;
      case 'batches': renderBatches(view); break;
      case 'archive': renderArchive(view); break;
      case 'compare': renderCompare(view); break;
      case 'literature': renderLiterature(view); break;
      case 'export': renderExport(view); break;
      default: renderOverview(view, animate !== false);
    }
  }

  /* ---------- Init ---------- */
  async function init() {
    if (window.optodeckDesktop && window.optodeckDesktop.isDesktop) {
      document.documentElement.classList.add('is-desktop');
    }
    buildSidebar();
    buildMobileTabbar();
    bindGlobalTopbar();
    P.maintenance.setup();
    applyTheme(false);
    if (P.media && P.media.hydrateCurves) {
      await P.media.hydrateCurves(P.store.user.samples);
    }
    window.addEventListener('hashchange', () => {
      window.scrollTo({ top: 0 });
      renderRoute(true);
    });
    renderRoute(true);
    P.maintenance.ready();
  }

  init();
})(window.OptoDeck);
