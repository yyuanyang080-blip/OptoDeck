/* OptoDeck · data layer (demo dataset, definitions, curves, local store) */
(function (P) {
  'use strict';

  /* ---------- deterministic RNG ---------- */
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) {
    let a = seed >>> 0;
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /* ---------- definitions ---------- */
  const CONDS = [
    { id: 'Control', key: 'ctrl', prefix: 'CT' },
    { id: 'Annealed', key: 'ann', prefix: 'AN' },
    { id: 'Passivated', key: 'pas', prefix: 'PA' },
  ];
  const condKey = (id) => (CONDS.find((c) => c.id === id) || { key: 'custom' }).key;
  const COND_PALETTE = ['var(--indigo)', 'var(--teal)', 'var(--orange)', 'var(--pink)', 'var(--green)', 'var(--purple)', 'var(--blue)', 'var(--brown)'];

  function getConditions(samples, isDemo) {
    if (isDemo) return CONDS.map((c) => c.id);
    const set = new Set();
    (samples || []).forEach((s) => set.add((s && s.cond ? String(s.cond).trim() : '') || '未分组'));
    const arr = Array.from(set);
    const isCtrl = (s) => /^(control|ctrl|对照组|空白|0%|0\s*mol%|0)$/i.test(s);
    arr.sort((a, b) => {
      const ca = isCtrl(a), cb = isCtrl(b);
      if (ca !== cb) return ca ? -1 : 1;
      return a.localeCompare(b, 'zh-CN', { numeric: true });
    });
    return arr;
  }

  function condColor(condId, condList) {
    if (condId === 'Control') return 'var(--c-ctrl)';
    if (condId === 'Annealed') return 'var(--c-ann)';
    if (condId === 'Passivated') return 'var(--c-pas)';
    if (Array.isArray(condList) && condList.length) {
      const idx = condList.indexOf(condId);
      if (idx >= 0) return COND_PALETTE[idx % COND_PALETTE.length];
    }
    return COND_PALETTE[hash(String(condId || '')) % COND_PALETTE.length];
  }

  const METHOD_ORDER_UI = ['sem', 'xrd', 'giwaxs', 'jv', 'pl', 'afm', 'optical', 'abs', 'insituPl', 'lsPl', 'trpl', 'ta', 'stab'];

  const METHODS = [
    { id: 'jv', name: 'J–V', caliber: 'AM 1.5G · 100 mW/cm²', scan: true, keys: ['voc', 'jsc', 'ff'], tileKeys: ['voc', 'jsc', 'ff', 'pce', 'area'], file: '示例曲线', icon: 'bolt', color: '#FF9500', acceptData: '.csv,.txt,.dat,.xy,.tsv,.asc', axes: { x: '电压 (V)', y: '电流密度 (mA/cm²)' } },
    { id: 'pl', name: 'PL', caliber: '532 nm · 相同激发与积分', keys: ['plInt', 'plPeak', 'plFwhm'], file: '示例曲线', icon: 'sparkle', color: '#FF2D55', acceptData: '.csv,.txt,.dat,.xy,.tsv,.asc', axes: { x: '波长 (nm)', y: 'PL 强度 (a.u.)' } },
    { id: 'insituPl', name: '原位PL', caliber: '532 nm · 原位 PL 监测', keys: ['iplPeak', 'iplOnset', 'iplInt'], file: '示例曲线', icon: 'insituPl', color: '#FF5E3A', acceptData: '.csv,.txt,.dat,.xy,.tsv,.asc', axes: { x: '时间 (s)', y: 'PL 强度 (a.u.)' } },
    { id: 'lsPl', name: '光浸PL', caliber: '520 nm CW · 光稳定与峰移监测', keys: ['lsT50', 'lsTcross', 'lsInt0', 'lsPeak0', 'lsPeakEnd'], file: '示例曲线', icon: 'lsPl', color: '#E11D48', acceptData: '.csv,.txt,.dat,.xy,.tsv,.asc', axes: { x: '光浸时间 (s)', y: '相分离特征占比 (%)' } },
    { id: 'abs', name: '原位吸收', caliber: '640 nm · 原位吸收监测', keys: ['absEdge', 'onset', 'absorbance'], file: '示例曲线', icon: 'wave', color: '#007AFF', acceptData: '.csv,.txt,.dat,.xy,.tsv,.asc', axes: { x: '时间 (s)', y: '吸光度 (OD)' } },
    { id: 'xrd', name: 'XRD', caliber: 'Cu Kα · 相同扫描速率', keys: ['xrdPeak', 'xrdFwhm', 'xrdInt'], file: '示例曲线', icon: 'peaks', color: '#AF52DE', acceptData: '.txt,.xy,.dat,.csv,.tsv,.asc,.xrdml', axes: { x: '2θ (°)', y: '衍射强度 (a.u.)' } },
    { id: 'giwaxs', name: 'GIWAXS', caliber: '掠入射 1° · Cu Kα (1.5418 Å) · 2D qz–qxy', keys: ['giwaxsQ', 'giwaxsFwhm', 'giwaxsOopIp', 'giwaxsFh', 'giwaxsInt'], file: null, icon: 'giwaxs', color: '#C026D3', acceptData: '.csv,.txt,.dat,.xy,.tsv,.asc', axes: { x: 'q (Å⁻¹)', y: '散射强度 (a.u.)' } },
    { id: 'trpl', name: 'TRPL', caliber: '双指数 · 相同拟合窗口', keys: ['tau1', 'tau2', 'tauAvg'], file: '示例曲线', icon: 'timer', color: '#30B0C7', acceptData: '.csv,.txt,.dat,.xy,.tsv,.asc', axes: { x: '延迟时间 (ns)', y: 'PL 强度 (a.u.)', yLog: true } },
    { id: 'ta', name: 'TA', caliber: '640 nm · 双指数', keys: ['taTau1', 'taTau2', 'taProbe'], file: '示例曲线', icon: 'pulse', color: '#5856D6', acceptData: '.csv,.txt,.dat,.xy,.tsv,.asc', axes: { x: '延迟时间 (ps)', y: 'ΔA (OD)' } },
    { id: 'sem', name: 'SEM', caliber: '表面 / 截面形貌', keys: ['grain', 'thick'], file: null, icon: 'eye', color: '#8E8E93', noCurve: true, primaryImage: true },
    { id: 'afm', name: 'AFM', caliber: '5 × 5 μm²', keys: ['rq', 'ra'], file: null, icon: 'mountain', color: '#A2845E', noCurve: true, primaryImage: true },
    { id: 'optical', name: '光学图像', caliber: '光学显微 / 薄膜宏观形貌', keys: ['optCoverage', 'optDomain'], file: null, icon: 'camera', color: '#00C7BE', noCurve: true, primaryImage: true },
    { id: 'stab', name: '稳定性', caliber: 'ISOS-L-1 · MPP · 室温', keys: ['duration', 'retention', 't80'], file: '示例曲线', icon: 'shield', color: '#34C759', acceptData: '.csv,.txt,.dat,.xy,.tsv,.asc', axes: { x: '老化时间 (h)', y: 'PCE 保持率 (%)' } },
  ];
  const methodById = (id) => METHODS.find((m) => m.id === id);

  const METRICS = {
    eg: { label: '带隙 Eg', unit: 'eV', method: 'sample', dec: 2, group: '制备参数', hidden: true },
    voc: { label: 'Voc', unit: 'V', method: 'jv', dec: 3, group: 'J–V' },
    jsc: { label: 'Jsc', unit: 'mA/cm²', method: 'jv', dec: 2, group: 'J–V' },
    ff: { label: 'FF', unit: '%', method: 'jv', dec: 1, group: 'J–V' },
    pce: { label: 'PCE', unit: '%', method: 'jv', dec: 2, group: 'J–V' },
    area: { label: '有效面积', unit: 'cm²', method: 'jv', dec: 2, group: 'J–V' },
    plInt: { label: 'PL 强度', unit: 'a.u.', method: 'pl', dec: 0, group: 'PL' },
    plPeak: { label: 'PL 峰位', unit: 'nm', method: 'pl', dec: 0, group: 'PL' },
    plFwhm: { label: 'PL FWHM', unit: 'nm', method: 'pl', dec: 1, group: 'PL' },
    iplPeak: { label: '原位 PL 峰位', unit: 'nm', method: 'insituPl', dec: 1, group: '原位PL' },
    iplOnset: { label: 'PL 出现时间', unit: 's', method: 'insituPl', dec: 1, group: '原位PL' },
    iplInt: { label: '原位 PL 强度', unit: 'a.u.', method: 'insituPl', dec: 0, group: '原位PL' },
    lsT50: { label: '抗偏析 t₅₀%', unit: 's', method: 'lsPl', dec: 1, group: '光浸PL' },
    lsTcross: { label: '主副峰反转时间', unit: 's', method: 'lsPl', dec: 1, group: '光浸PL' },
    lsInt0: { label: '初始 PL 强度', unit: 'a.u.', method: 'lsPl', dec: 0, group: '光浸PL' },
    lsPeak0: { label: '初始峰位', unit: 'nm', method: 'lsPl', dec: 1, group: '光浸PL' },
    lsPeakEnd: { label: '终态特征峰', unit: 'nm', method: 'lsPl', dec: 1, group: '光浸PL' },
    absEdge: { label: '吸收边', unit: 'nm', method: 'abs', dec: 0, group: '原位吸收' },
    onset: { label: '出现时间', unit: 's', method: 'abs', dec: 1, group: '原位吸收' },
    absorbance: { label: '吸光度', unit: 'OD', method: 'abs', dec: 2, group: '原位吸收' },
    xrdPeak: { label: '主峰 2θ', unit: '°', method: 'xrd', dec: 2, group: 'XRD' },
    xrdFwhm: { label: 'XRD FWHM', unit: '°', method: 'xrd', dec: 3, group: 'XRD' },
    xrdInt: { label: '峰强度', unit: 'a.u.', method: 'xrd', dec: 0, group: 'XRD' },
    giwaxsQ: { label: '主峰 q', unit: 'Å⁻¹', method: 'giwaxs', dec: 3, group: 'GIWAXS' },
    giwaxsFwhm: { label: 'GIWAXS FWHM', unit: 'Å⁻¹', method: 'giwaxs', dec: 3, group: 'GIWAXS' },
    giwaxsOopIp: { label: 'OOP/IP 强度比', unit: '', method: 'giwaxs', dec: 2, group: 'GIWAXS' },
    giwaxsFh: { label: 'Herman f_H', unit: '', method: 'giwaxs', dec: 3, group: 'GIWAXS' },
    giwaxsInt: { label: '主峰强度', unit: 'a.u.', method: 'giwaxs', dec: 1, group: 'GIWAXS' },
    tau1: { label: 'TRPL τ₁', unit: 'ns', method: 'trpl', dec: 1, group: 'TRPL' },
    tau2: { label: 'TRPL τ₂', unit: 'ns', method: 'trpl', dec: 0, group: 'TRPL' },
    tauAvg: { label: 'TRPL 平均寿命', unit: 'ns', method: 'trpl', dec: 1, group: 'TRPL' },
    taTau1: { label: 'TA τ₁', unit: 'ps', method: 'ta', dec: 1, group: 'TA' },
    taTau2: { label: 'TA τ₂', unit: 'ps', method: 'ta', dec: 0, group: 'TA' },
    taProbe: { label: '探测波长', unit: 'nm', method: 'ta', dec: 0, group: 'TA' },
    grain: { label: '晶粒尺寸', unit: 'nm', method: 'sem', dec: 0, group: 'SEM' },
    thick: { label: '膜厚', unit: 'nm', method: 'sem', dec: 0, group: 'SEM' },
    rq: { label: 'RMS 粗糙度 Rq', unit: 'nm', method: 'afm', dec: 1, group: 'AFM' },
    ra: { label: '平均粗糙度 Ra', unit: 'nm', method: 'afm', dec: 1, group: 'AFM' },
    optCoverage: { label: '薄膜覆盖度', unit: '%', method: 'optical', dec: 1, group: '光学图像' },
    optDomain: { label: '光学畴尺寸', unit: 'μm', method: 'optical', dec: 1, group: '光学图像' },
    duration: { label: '测试时长', unit: 'h', method: 'stab', dec: 0, group: '稳定性', hidden: true },
    retention: { label: 'PCE 保持率', unit: '%', method: 'stab', dec: 1, group: '稳定性' },
    t80: { label: '实测 T80', unit: 'h', method: 'stab', dec: 0, group: '稳定性' },
  };

  // Optional desktop-only mappings live outside the repository and app package.
  const legacyFields = window.optodeckDesktop?.localOptions?.fields || [];

  function samplePrepParams(sample) {
    const out = [];
    const seen = new Set();
    if (sample && Array.isArray(sample.params)) {
      sample.params.forEach((p) => {
        if (!p || !p.name) return;
        const name = String(p.name).trim();
        if (!name) return;
        const rawVal = p.value == null ? '' : String(p.value).trim();
        const unit = p.unit ? String(p.unit).trim() : '';
        const num = rawVal !== '' && isFinite(Number(rawVal)) ? Number(rawVal) : null;
        out.push({ name, value: rawVal, unit, numValue: num });
        seen.add(name);
      });
    }
    for (const { key, name, unit } of legacyFields) {
      const value = sample?.[key];
      if (value == null || value === '' || seen.has(name)) continue;
      out.push({ name, value: String(value), unit, numValue: Number.isFinite(+value) ? +value : null });
      seen.add(name);
    }
    return out;
  }

  function dynamicPrepMetrics(samples) {
    const map = new Map();
    let hasEg = false;
    (samples || []).forEach((s) => {
      if (s && s.eg != null && s.eg !== '' && isFinite(Number(s.eg))) hasEg = true;
      samplePrepParams(s).forEach((p) => {
        if (p.numValue == null) return;
        const key = 'param:' + p.name;
        const rawStr = String(p.value || '');
        const dec = rawStr.includes('.') ? Math.min(4, rawStr.split('.')[1].length) : 0;
        const cur = map.get(key);
        if (!cur) {
          map.set(key, { key, label: p.name, unit: p.unit || '', method: 'sample', dec, group: '制备参数' });
        } else {
          if (!cur.unit && p.unit) cur.unit = p.unit;
          if (dec > cur.dec) cur.dec = dec;
        }
      });
    });
    const list = Array.from(map.values());
    if (hasEg) {
      list.push({ key: 'eg', label: '带隙 Eg', unit: 'eV', method: 'sample', dec: 2, group: '制备参数' });
    }
    return list;
  }

  function metricDef(key, samples) {
    if (!key) return null;
    if (METRICS[key]) return METRICS[key];
    if (key.startsWith('param:')) {
      const name = key.slice('param:'.length);
      const found = dynamicPrepMetrics(samples || []).find((d) => d.key === key);
      return found || { label: name, unit: '', method: 'sample', dec: 2, group: '制备参数' };
    }
    return null;
  }

  const metricCaliber = (key, samples) => {
    const m = metricDef(key, samples);
    if (!m) return '';
    if (m.method === 'sample') return '样品制备记录';
    const meth = methodById(m.method);
    return meth ? meth.caliber : '';
  };

  const metricFull = (key, samples) => {
    const m = metricDef(key, samples);
    if (!m) return key || '';
    return m.unit ? `${m.label} (${m.unit})` : m.label;
  };

  /* ---------- demo dataset (100% synthetic general optoelectronic thin-film data) ---------- */
  const DEMO_BATCHES = [
    {
      id: 'OPTO-2601', date: '2026-09-10', note: '基准薄膜工艺筛选（示例）', category: null, demo: true,
      purpose: '对比 Control（对照组）、Annealed（梯度退火）与 Passivated（界面钝化）三种工艺对 1.56 eV 薄膜光电吸光层形貌、结晶度及器件光电转换效率的影响。',
      protocol: '相同前驱体与基底结构制备三组平行工艺器件，同步开展 SEM、XRD、PL 与标准 AM 1.5G 反向 J–V 表征。',
      results: {
        status: 'verified',
        summary: 'Passivated 钝化组（PA-01）在结晶均匀性、非辐射复合抑制及器件 Voc / FF 上全面优于对照组，验证了界面缺陷调控策略的有效性。',
        nextStep: '在下一批次（OPTO-2602）重复验证钝化工艺的批间一致性，并结合 TRPL 追踪载流子复合寿命。',
        images: [],
        analyses: {
          sem: {
            conclusion: '钝化工艺使平均晶粒尺寸由 Control 组的 ~215 nm 提升至 ~360 nm，表面致密无明显针孔。',
            text: '• 晶粒尺寸变化：CT-01 → AN-01 → PA-01 晶粒依次增大（215 nm → 285 nm → 360 nm），晶界密度明显下降。\n• 表面致密性：PA-01 薄膜均匀致密，膜厚稳定在 ~490 nm。',
            images: [],
            updatedAt: '2026-09-12',
          },
          xrd: {
            conclusion: 'Passivated 样品主峰 FWHM 收窄至 0.14°，衍射峰强度提升 55%，结晶质量最佳。',
            text: '• FWHM 与结晶度：主峰半高宽由 0.24° (CT-01) 降至 0.14° (PA-01)，说明薄膜长程有序度显著提升。\n• 相纯度：三组样品主峰均稳定在 14.12° 附近，未观察到明显杂相峰。',
            images: [],
            updatedAt: '2026-09-12',
          },
          jv: {
            conclusion: 'PA-01 反向扫描 Voc 达到 1.168 V，FF 达 81.6%，PCE 较对照组提升明显。',
            text: '• 器件参数：Voc 由 1.052 V 提升至 1.168 V，FF 由 74.1% 提升至 81.6%，表明体相及界面非辐射复合得到有效抑制。',
            images: [],
            updatedAt: '2026-09-12',
          },
        },
      },
    },
    { id: 'OPTO-2602', date: '2026-10-12', note: '批间重复性验证（示例）', category: null, demo: true },
    {
      id: 'OPTO-2603', date: '2026-11-05', note: '界面钝化与发光优化（示例）', category: null, demo: true,
      purpose: '验证 Passivated 工艺在多次独立制备中的高 Voc 重现性，并关联 XRD 结晶度与 PL/TRPL 载流子动力学特性。',
      protocol: '每组条件制备 2 个平行样品（03 / 04），统一进行 SEM、XRD、PL、TRPL、AFM 及标准 AM 1.5G 反向 J–V 测试。',
      results: {
        status: 'verified',
        summary: '两批平行钝化样品（PA-03、PA-04）Voc 均稳定在 1.18 V 以上，XRD 半高宽窄化与 SEM 大晶粒、PL 强发射高度吻合。',
        nextStep: '开展 ISOS-L-1 持续光照 MPP 稳定性追踪，评估长期工作可靠性。',
        images: [],
        analyses: {
          sem: {
            conclusion: 'PA-03 / PA-04 晶粒尺寸达 365–378 nm，粗糙度显著降低，结晶均匀性良好。',
            text: '• 晶粒形貌：Passivated 组晶粒尺寸较 Control 组明显增大，晶界清晰平直，有助于降低界面缺陷密度。\n• 膜厚一致性：全组样品膜厚位于 485–496 nm，排除厚度差异对光吸收的干扰。',
            images: [],
            updatedAt: '2026-11-08',
          },
          xrd: {
            conclusion: 'Passivated 组主峰强度最高且 FWHM 最小（~0.145°），对应 Scherrer 相干晶畴尺寸最大。',
            text: '• 结晶度对比：Control (0.23°) → Annealed (0.18°) → Passivated (0.145°)，结晶质量单调提升。\n• 相纯度：10°–40° 范围内呈现典型立方相薄膜衍射特征，无明显杂质相残留。',
            images: [],
            updatedAt: '2026-11-08',
          },
        },
      },
    },
  ];
  const SAMPLE_BATCH = { '01': 'OPTO-2601', '02': 'OPTO-2602', '03': 'OPTO-2603', '04': 'OPTO-2603' };
  const PREP_PARAMS = {
    'CT-01': [100, 484], 'AN-01': [120, 488], 'PA-01': [115, 491],
    'CT-02': [100, 486], 'AN-02': [122, 490], 'PA-02': [115, 493],
    'CT-03': [102, 485], 'AN-03': [120, 491], 'PA-03': [116, 494],
    'CT-04': [99, 487],  'AN-04': [118, 489], 'PA-04': [114, 492],
  };
  const JV = {
    'CT-01': [1.052, 23.12, 74.1], 'CT-02': [1.058, 23.24, 74.5], 'CT-03': [1.066, 23.38, 74.9], 'CT-04': [1.062, 23.31, 74.7],
    'AN-01': [1.108, 23.72, 78.2], 'AN-02': [1.116, 23.85, 78.6], 'AN-03': [1.124, 24.02, 79.1], 'AN-04': [1.119, 23.94, 78.8],
    'PA-01': [1.168, 24.28, 81.6], 'PA-02': [1.175, 24.36, 82.0], 'PA-03': [1.186, 24.54, 82.5], 'PA-04': [1.181, 24.48, 82.3],
  };
  const BASE = {
    ctrl: { plInt: 780,  plPeak: 795, plFwhm: 38, absEdge: 790, onset: 4.4, absorbance: 0.72, xrdPeak: 14.12, xrdFwhm: 0.23, xrdInt: 2200, tau1: 11.2, tau2: 118, taTau1: 29, taTau2: 240, grain: 215, thick: 486, rq: 28.4, ra: 22.1, retention: 81.2, t80: 480, iplPeak: 795.4, iplOnset: 5.0, iplInt: 710 },
    ann:  { plInt: 1120, plPeak: 793, plFwhm: 33, absEdge: 792, onset: 2.2, absorbance: 0.78, xrdPeak: 14.14, xrdFwhm: 0.18, xrdInt: 2850, tau1: 15.8, tau2: 168, taTau1: 22, taTau2: 310, grain: 285, thick: 490, rq: 22.8, ra: 17.5, retention: 89.6, iplPeak: 793.2, iplOnset: 2.5, iplInt: 1020 },
    pas:  { plInt: 1540, plPeak: 791, plFwhm: 28, absEdge: 794, onset: 1.6, absorbance: 0.83, xrdPeak: 14.15, xrdFwhm: 0.145, xrdInt: 3420, tau1: 21.4, tau2: 235, taTau1: 17, taTau2: 390, grain: 365, thick: 493, rq: 17.6, ra: 13.4, retention: 95.4, iplPeak: 791.0, iplOnset: 1.8, iplInt: 1460 },
  };
  const SPREAD = { plInt: 52, plPeak: 1.0, plFwhm: 1.2, absEdge: 1, onset: 0.25, absorbance: 0.02, xrdPeak: 0.01, xrdFwhm: 0.008, xrdInt: 130, tau1: 0.9, tau2: 9, taTau1: 1.4, taTau2: 14, grain: 12, thick: 4, rq: 1.0, ra: 0.8, retention: 0.8, t80: 24, iplPeak: 0.8, iplOnset: 0.2, iplInt: 45 };
  const DELTA = { '01': -1, '02': -0.5, '03': 0, '04': 0.5 };
  const TAU_F = { ctrl: 0.56, ann: 0.60, pas: 0.65 };

  function round(v, d) { const f = Math.pow(10, d); return Math.round(v * f) / f; }

  function buildDemoSamples() {
    const out = [];
    ['01', '02', '03', '04'].forEach((n) => {
      CONDS.forEach((c) => {
        const id = `${c.prefix}-${n}`;
        const r = rng(hash(id));
        const d = DELTA[n];
        const m = {};
        const [voc, jsc, ff] = JV[id];
        Object.assign(m, { voc, jsc, ff, area: 0.09, pce: round(voc * jsc * ff / 100, 5) });
        const base = BASE[c.key];
        Object.keys(base).forEach((k) => {
          const noise = d === 0 ? 0 : (r() - 0.5) * 0.6;
          const dec = (METRICS[k] && METRICS[k].dec) + 2;
          m[k] = round(base[k] + (d + noise) * (SPREAD[k] || 0), dec);
        });
        m.taProbe = 790;
        m.duration = 500;
        m.tauAvg = round(m.tau1 + (m.tau2 - m.tau1) * TAU_F[c.key], 3);
        const [annealT, thickNm] = PREP_PARAMS[id];
        out.push({
          id,
          batch: SAMPLE_BATCH[n],
          cond: c.id,
          params: [
            { name: '退火温度', value: String(annealT), unit: '°C' },
            { name: '膜厚', value: String(thickNm), unit: 'nm' },
          ],
          eg: 1.56,
          note: '合成示例，用于演示工作台。',
          scan: '反向',
          m,
          demo: true,
        });
      });
    });
    return out;
  }

  /* ---------- literature (public peer-reviewed optoelectronic benchmarks) ---------- */
  const DEMO_LIT = [
    { id: 'L1', title: 'Surface reaction for efficient and stable inverted perovskite solar cells', authors: 'Jiang 等', journal: 'Nature 611, 278–283 (2022)', date: '2022-09-01', doi: '10.1038/s41586-022-05268-x', eg: 1.54, voc: 1.19, structure: 'p-i-n', stack: 'ITO / PTAA / Absorber / Surface Reaction / C₆₀ / BCP / Ag', conditions: '表面反应钝化调控界面能带与非辐射复合，认证 PCE > 25%。', evidence: '原文实测 · 单结器件 · 反向 J–V', verified: true },
    { id: 'L2', title: 'Inverted perovskite solar cells using dimethylacridine-based dopants', authors: 'Tan 等', journal: 'Nature 620, 545–551 (2023)', date: '2023-05-24', doi: '10.1038/s41586-023-06207-0', eg: 1.54, voc: 1.20, structure: 'p-i-n', stack: 'ITO / DMAcPA-doped Absorber / C₆₀ / BCP / Ag', conditions: '分子掺杂空穴选择接触并钝化晶界缺陷，显著降低电压损耗。', evidence: '原文实测 · 单结器件 · 主图 J–V 曲线', verified: true },
    { id: 'L3', title: 'Minimizing Interfacial Recombination in 1.8 eV Triple-Halide Perovskites for 27.5% Efficient All-Perovskite Tandems', authors: 'Yang 等', journal: 'Adv. Mater. 36, 2307743 (2024)', date: '2023-11-21', doi: '10.1002/adma.202307743', eg: 1.80, voc: 1.36, structure: 'p-i-n', stack: 'ITO / 2PACz / 1.8 eV Absorber / PI / C₆₀ / SnO₂ / Cu', conditions: '三卤素宽带隙吸光层结合 PI 后处理，单结 PCE 20.0%。', evidence: '原文实测 · 单结器件 · 正文 2.2 与补充图 S19d', verified: true },
    { id: 'L4', title: 'Surpassing 90% Shockley–Queisser VOC limit in 1.79 eV wide-bandgap perovskite solar cells using bromine-substituted self-assembled monolayers', authors: 'Wei 等', journal: 'Energy Environ. Sci. 18, 1847 (2025)', date: '2025-01-08', doi: '10.1039/d4ee04029e', eg: 1.79, voc: 1.37, structure: 'p-i-n', stack: 'DCB-Br-2 自组装单分子层空穴接触', conditions: 'Br 取代 SAM 界面的空穴选择性提取与能量对齐优化。', evidence: '原文实测 · 单结器件 · 图 3a 与补充图 S20', verified: true },
    { id: 'L5', title: 'Imprisoning 2H intermediate phases in blade-coated wide-bandgap perovskites for efficient all-perovskite tandem solar cells', authors: 'Wang 等', journal: 'Sci. Adv. 11, eady3621 (2025)', date: '2025-08-20', doi: '10.1126/sciadv.ady3621', eg: 1.77, voc: 1.35, structure: 'p-i-n', stack: 'ITO / NiOₓ / Meo-2PACZ / 1.77 eV Absorber / C₆₀ / BCP / Cu', conditions: '刮涂结晶动力学控制，单结器件 PCE 20.35%。', evidence: '原文实测 · 单结器件 · 摘要及正文 J–V 结果', verified: true },
    { id: 'L6', title: 'Single-junction organic solar cells with over 19% efficiency enabled by a refined double-fibril network morphology', authors: 'Zhu 等', journal: 'Nature Materials 21, 656–663 (2022)', date: '2022-05-02', doi: '10.1038/s41563-022-01244-y', eg: 1.40, voc: 0.896, structure: '其他', stack: 'ITO / PEDOT:PSS / PM6:D18:L8-BO / PNDIT-F3N / Ag', conditions: '三元有机光伏体异质结双纤维网络形貌优化，PCE 19.6%。', evidence: '原文实测 · 单结有机光伏器件 · 主文 J–V 表征', verified: true },
  ];
  const lossClass = (eg, voc) => {
    const dv = Number(eg) - Number(voc);
    if (!isFinite(dv)) return 'eq';
    return dv <= 0.38 ? 'hi' : dv <= 0.45 ? 'eq' : 'lo';
  };
  const VOC_CLASS_LABEL = { hi: 'ΔV ≤ 0.38 V', eq: '0.38–0.45 V', lo: 'ΔV > 0.45 V' };

  /* ---------- statistics & formatting ---------- */
  function stats(vals) {
    const v = vals.filter((x) => x != null && isFinite(x));
    const n = v.length;
    if (!n) return { n: 0, mean: null, sd: null, max: null, min: null };
    const mean = v.reduce((a, b) => a + b, 0) / n;
    const sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (n - 1)) : null;
    return { n, mean, sd, max: Math.max(...v), min: Math.min(...v) };
  }
  function fmt(v, dec) {
    if (v == null || !isFinite(v)) return '—';
    return Number(v).toFixed(dec == null ? 2 : dec);
  }
  function fmtSmart(v, dec) {
    if (v == null || !isFinite(v)) return '—';
    return String(parseFloat(Number(v).toFixed(dec == null ? 3 : dec)));
  }
  function metricValue(sample, key) {
    if (!sample || !key) return null;
    if (key === 'eg') return sample.eg != null && sample.eg !== '' ? Number(sample.eg) : null;
    if (key.startsWith('param:')) {
      const name = key.slice('param:'.length);
      const found = samplePrepParams(sample).find((p) => p.name === name);
      return found ? found.numValue : null;
    }
    const legacy = legacyFields.find(field => field.key === key);
    if (legacy) return samplePrepParams(sample).find(p => p.name === legacy.name)?.numValue ?? null;
    const m = sample.m || {};
    if (key === 'pce' && m.pce == null && m.voc != null && m.jsc != null && m.ff != null) return m.voc * m.jsc * m.ff / 100;
    const v = m[key];
    return v == null || v === '' ? null : Number(v);
  }

  /* ---------- curve generators ---------- */
  function jvShape(voc, ff) {
    // J = Jsc·(1 − (e^{V/a} − 1)/(e^{Voc/a} − 1)); pick a so the curve's FF matches.
    const ffOf = (a) => {
      let best = 0;
      for (let i = 1; i < 200; i++) { const V = voc * i / 200; const j = 1 - (Math.exp(V / a) - 1) / (Math.exp(voc / a) - 1); best = Math.max(best, V * j); }
      return best / voc;
    };
    let lo = 0.005, hi = 0.6;
    for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (ffOf(mid) > ff / 100) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  function hasRealCurve(sample, methodId) {
    return Boolean(sample && sample.curves && sample.curves[methodId] && sample.curves[methodId].storageKey);
  }

  function curve(sample, methodId, scan) {
    if (hasRealCurve(sample, methodId) && P.media && P.media.getCurveSync) {
      const cached = P.media.getCurveSync(sample.curves[methodId].storageKey);
      if (cached && cached.length) return cached;
    }
    const m = sample.m || {};
    const r = rng(hash(sample.id + methodId));
    const noise = (amp) => (r() - 0.5) * 2 * amp;
    const pts = [];
    switch (methodId) {
      case 'jv': {
        if (m.voc == null || m.jsc == null || m.ff == null) return null;
        const voc = +m.voc, jsc = +m.jsc, ff = +m.ff;
        const a = jvShape(voc, ff);
        const shift = scan === '正向' ? -0.012 : 0;
        for (let V = -0.1; V <= voc + 0.12; V += 0.01) {
          const j = jsc * (1 - (Math.exp((V - shift) / a) - 1) / (Math.exp(voc / a) - 1));
          pts.push([round(V, 3), round(j, 3)]);
        }
        return pts;
      }
      case 'pl': {
        if (m.plInt == null) return null;
        const peak = +m.plPeak || 793;
        const s = (+m.plFwhm || 28) / 2.3548;
        const startL = Math.max(300, Math.round(peak - 90));
        const endL = Math.min(1200, Math.round(peak + 90));
        for (let l = startL; l <= endL; l += 1) pts.push([l, round(+m.plInt * Math.exp(-((l - peak) ** 2) / (2 * s * s)) + 8 + noise(6), 2)]);
        return pts;
      }
      case 'insituPl': {
        if (m.iplInt == null) return null;
        const onset = m.iplOnset != null ? +m.iplOnset : 2.5;
        const amp = +m.iplInt;
        for (let t = -5; t <= 25; t += 0.15) {
          const rise = 1 / (1 + Math.exp(-(t - onset) / 0.6));
          const quench = t > onset + 2 ? 0.86 + 0.14 * Math.exp(-(t - onset - 2) / 9) : 1;
          pts.push([round(t, 2), round(12 + amp * rise * quench + noise(amp * 0.008), 2)]);
        }
        return pts;
      }
      case 'lsPl': {
        if (m.lsT50 == null) return null;
        const t50 = Math.max(0.2, +m.lsT50);
        for (let t = 0; t <= 60; t += 0.2) {
          const frac = 12 + 84 / (1 + Math.pow(t50 / Math.max(t, 0.05), 2.0));
          pts.push([round(t, 2), round(Math.min(99, Math.max(5, frac + noise(0.4))), 2)]);
        }
        return pts;
      }
      case 'abs': {
        if (m.absorbance == null) return null;
        for (let t = -5; t <= 20; t += 0.1) pts.push([round(t, 2), round(0.04 + (+m.absorbance - 0.04) / (1 + Math.exp(-(t - m.onset) / 0.55)) + noise(0.004), 4)]);
        return pts;
      }
      case 'xrd': {
        if (m.xrdInt == null) return null;
        const w = (+m.xrdFwhm || 0.2) / 2;
        const peaks = [[+m.xrdPeak, 1], [20.0, 0.22], [24.6, 0.1], [28.4, 0.52], [31.9, 0.18], [35.1, 0.12], [37.8, 0.06]];
        for (let t = 10; t <= 40; t += 0.04) {
          let y = 70 + noise(14);
          peaks.forEach(([p, f]) => { y += +m.xrdInt * f * (w * w) / ((t - p) ** 2 + w * w); });
          pts.push([round(t, 2), round(y, 1)]);
        }
        return pts;
      }
      case 'giwaxs': {
        if (m.giwaxsQ == null && m.giwaxsInt == null) return null;
        const q0 = m.giwaxsQ != null ? +m.giwaxsQ : 1.005;
        const amp = m.giwaxsInt != null ? +m.giwaxsInt : 45;
        const w = (+m.giwaxsFwhm || 0.066) / 2;
        // Thin-film cubic diffraction peaks: (100), (110), (111), (200), (210), (211)
        const peaks = [
          [q0, 1.0],
          [q0 * Math.SQRT2, 0.28],
          [q0 * Math.sqrt(3), 0.13],
          [q0 * 2.0, 0.44],
          [q0 * Math.sqrt(5), 0.34],
          [q0 * Math.sqrt(6), 0.11],
        ];
        for (let q = 0.2; q <= 2.6; q += 0.005) {
          let y = 1.6 + 2.2 * Math.exp(-q / 0.9) + noise(0.18);
          peaks.forEach(([p, f]) => { y += amp * f * (w * w) / ((q - p) ** 2 + w * w); });
          pts.push([round(q, 3), round(Math.max(0, y), 2)]);
        }
        return pts;
      }
      case 'trpl': {
        if (m.tau1 == null) return null;
        const f = (m.tauAvg - m.tau1) / (m.tau2 - m.tau1);
        for (let t = 0; t <= 600; t += 3) pts.push([t, Math.max(1, round(1000 * ((1 - f) * Math.exp(-t / m.tau1) + f * Math.exp(-t / m.tau2)) * (1 + noise(0.04)) + 1.2, 3))]);
        return pts;
      }
      case 'ta': {
        if (m.taTau1 == null) return null;
        for (let t = 0; t <= 1000; t += 5) pts.push([t, round(-0.012 * (0.45 * Math.exp(-t / m.taTau1) + 0.55 * Math.exp(-t / m.taTau2)) + noise(0.00012), 5)]);
        return pts;
      }
      case 'stab': {
        if (m.retention == null) return null;
        const R = +m.retention, T = +m.duration || 500;
        for (let t = 0; t <= T; t += 5) {
          const burn = (100 - R) * 0.35 * (1 - Math.exp(-t / 30));
          const lin = (100 - R) * 0.65 * Math.pow(t / T, 1.1);
          pts.push([t, round(100 - burn - lin + noise(0.25), 2)]);
        }
        return pts;
      }
      default: return null;
    }
  }

  /* ---------- local store ---------- */
  const LS_KEY = P.storagePrefix + '.user.v1';
  const collections = ['batches', 'samples', 'categories', 'literature', 'archive'];
  let baseline = null, unreadable = false, writing = false, backingUp = false;
  const failSave = (title, message) => {
    P.ui?.toast({ tone: 'error', title, message, duration: 8500 });
    return false;
  };

  function assetKeys(record) {
    const keys = new Set();
    JSON.stringify(record, (field, value) => {
      if ((field === 'storageKey' || field === 'previewKey') && typeof value === 'string' && value) keys.add(value);
      return value;
    });
    return keys;
  }

  function currentVersion() {
    if (backingUp) return failSave('备份或恢复中', '完成后再保存编辑。');
    if (unreadable) return failSave('原记录无法读取，已停止写入', '请先备份并检查本地存储。');
    if (localStorage.getItem(LS_KEY) !== baseline) {
      return failSave('其他页面已修改记录，未保存', '请先复制草稿，刷新页面后重试。');
    }
    return true;
  }

  const store = {
    get busy() { return writing || backingUp; },
    lockForBackup() {
      if (this.busy) return false;
      backingUp = true;
      return true;
    },
    unlockBackup() { backingUp = false; },
    get readOnly() { return unreadable; },
    user: Object.fromEntries(collections.map(key => [key, []])),
    load() {
      try {
        baseline = localStorage.getItem(LS_KEY);
        if (baseline === null) return;
        const saved = JSON.parse(baseline);
        if (!saved || typeof saved !== 'object' || Array.isArray(saved) ||
            collections.some(k => Object.hasOwn(saved, k) && !Array.isArray(saved[k]))) {
          throw new Error('Invalid collection');
        }
        this.user = { ...this.user, ...saved };
      } catch {
        unreadable = true;
        window.addEventListener('DOMContentLoaded', () => currentVersion(), { once: true });
      }
    },
    save(next = this.user) {
      try {
        if (!currentVersion()) return false;
        const raw = JSON.stringify(next);
        localStorage.setItem(LS_KEY, raw);
        baseline = raw;
        return true;
      } catch {
        return failSave('本地保存失败', '存储空间不足或写入受限。请保留草稿，检查后重试。');
      }
    },
    // Copy only the records being changed. Existing editors keep their object
    // references, and cannot see an unfinished or rejected mutation.
    async change(prepare) {
      if (this.busy) return failSave('上一项操作仍在进行', '请稍后重试。');
      writing = true;
      const staged = new Set();
      const previews = new Set();
      const media = {};
      for (const method of ['saveImageFile', 'saveRawFile', 'saveCurvePoints']) {
        media[method] = async (...args) => {
          const saved = await P.media[method](...args);
          if (saved.storageKey) staged.add(saved.storageKey);
          if (saved.previewKey) staged.add(saved.previewKey);
          return saved;
        };
      }
      media.releasePreview = url => { if (url?.startsWith('blob:')) previews.add(url); };
      const commit = async () => {
        if (!currentVersion()) return false;
        const next = { ...this.user };
        for (const key of collections) next[key] = this.user[key].slice();
        const copies = new Map();
        const edit = record => {
          if (copies.has(record)) return copies.get(record);
          for (const key of collections) {
            const index = next[key].indexOf(record);
            if (index < 0) continue;
            const copy = structuredClone(record);
            copies.set(record, copy);
            next[key][index] = copy;
            return copy;
          }
          throw new Error('该记录已变化，请刷新后重试。');
        };
        if (await prepare(next, edit, media) === false) return false;
        const old = assetKeys(this.user);
        const keep = assetKeys(next);
        if (!this.save(next)) return false;
        // A durable reference must never be cleaned up by the rollback path.
        for (const key of keep) staged.delete(key);
        for (const [record, copy] of copies) {
          for (const field of Object.keys(record)) if (!Object.hasOwn(copy, field)) delete record[field];
          Object.assign(record, copy);
          for (const key of collections) {
            const index = next[key].indexOf(copy);
            if (index !== -1) next[key][index] = record;
          }
        }
        this.user = next;
        for (const url of previews) URL.revokeObjectURL(url);
        for (const key of old) if (!keep.has(key)) staged.add(key);
        return true;
      };
      try {
        // Serialize cooperating tabs, then compare against the snapshot again at write time.
        return await (navigator.locks ? navigator.locks.request(LS_KEY, commit) : commit());
      } catch (e) {
        return failSave('本地保存失败', e.message || '请检查附件和可用空间后重试。');
      } finally {
        await Promise.allSettled([...staged].map(key => P.media.deleteAsset(key)));
        writing = false;
      }
    },
  };
  store.load();

  const DEMO_SAMPLES = buildDemoSamples();

  /** Data visible under the current mode/category. */
  function db(state) {
    const src = state.demo ? { batches: DEMO_BATCHES, samples: DEMO_SAMPLES } : { batches: store.user.batches, samples: store.user.samples };
    let batches = src.batches.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    if (state.category === 'none') batches = batches.filter((b) => !b.category);
    else if (state.category !== 'all') batches = batches.filter((b) => b.category === state.category);
    const ids = new Set(batches.map((b) => b.id));
    const samples = src.samples.filter((s) => ids.has(s.batch));
    return { batches, samples, batchById: (id) => src.batches.find((b) => b.id === id) };
  }
  function literature() { return DEMO_LIT.concat(store.user.literature || []); }

  /** Measurement records of a sample, derived from its metrics, curves, files & metadata. */
  function records(sample, batch) {
    const m = sample.m || {};
    const curves = sample.curves || {};
    const filesMap = sample.files || {};
    const metaMap = sample.methodMeta || {};

    return METHODS.filter((meth) => {
      const hasMetrics = meth.keys.some((k) => m[k] != null && m[k] !== '');
      const hasCurve = Boolean(curves[meth.id] && curves[meth.id].storageKey);
      const hasFiles = Array.isArray(filesMap[meth.id]) && filesMap[meth.id].length > 0;
      const hasMetaNote = Boolean(metaMap[meth.id] && metaMap[meth.id].note);
      return hasMetrics || hasCurve || hasFiles || hasMetaNote;
    }).map((meth) => {
      const curveMeta = curves[meth.id] || null;
      const files = Array.isArray(filesMap[meth.id]) ? filesMap[meth.id] : [];
      const images = files.filter((f) => f && f.kind === 'image');
      const rawFiles = files.filter((f) => f && f.kind !== 'image');
      const mMeta = metaMap[meth.id] || {};
      const caliber = mMeta.caliber || meth.caliber;
      const date = mMeta.date || (curveMeta && curveMeta.importedAt) || (batch ? batch.date : '');

      let fileLabel = null;
      if (sample.demo) {
        fileLabel = meth.file;
      } else if (curveMeta && curveMeta.fileName) {
        fileLabel = curveMeta.fileName;
      } else if (images.length) {
        fileLabel = images.length === 1 ? images[0].name : `${images.length} 张图像`;
      } else if (rawFiles.length) {
        fileLabel = rawFiles.length === 1 ? rawFiles[0].name : `${rawFiles.length} 个文件`;
      } else if (!meth.noCurve) {
        fileLabel = '手动录入';
      }

      return {
        method: meth,
        date,
        caliber,
        sub: meth.scan ? `${sample.scan || '反向'}扫描` : '',
        params: meth.keys.filter((k) => m[k] != null && m[k] !== '').map((k) => ({ key: k, label: METRICS[k].label, unit: METRICS[k].unit, value: m[k] })),
        file: fileLabel,
        hasRealCurve: Boolean(curveMeta && curveMeta.storageKey),
        curveMeta,
        files,
        images,
        rawFiles,
        imageCount: images.length,
        note: mMeta.note || '',
      };
    });
  }

  // Call only on a draft. Attachment lifetimes are managed by store.change.
  function removeMethod(sample, method) {
    if (!sample || !method) return;
    for (const key of [...(method.keys || []), ...(method.tileKeys || [])]) {
      if (sample.m) delete sample.m[key];
    }
    for (const key of ['curves', 'files', 'methodMeta']) {
      if (sample[key]) delete sample[key][method.id];
    }
  }

  Object.assign(P, {
    removeMethod,
    CONDS, COND_PALETTE, condKey, getConditions, condColor,
    METHOD_ORDER_UI, METHODS, methodById, METRICS,
    samplePrepParams, dynamicPrepMetrics, metricDef, metricCaliber, metricFull,
    legacyFields, DEMO_BATCHES, DEMO_SAMPLES, DEMO_LIT, lossClass, VOC_CLASS_LABEL,
    stats, fmt, fmtSmart, metricValue, curve, hasRealCurve,
    store, db, literature, records, hash, rng,
  });
})(window.OptoDeck = window.OptoDeck || {});
