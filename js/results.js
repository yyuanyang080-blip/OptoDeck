/* OptoDeck · batch experimental results & characterization analysis module */
(function (P) {
  'use strict';

  const CURVE_PALETTE = ['#5856D6', '#30B0C7', '#FF9500', '#FF2D55', '#34C759', '#AF52DE', '#007AFF', '#A2845E'];

  const RESULT_STATUSES = [
    { value: 'pending', label: '待总结', color: 'var(--label2)' },
    { value: 'verified', label: '符合预期', color: 'var(--green)' },
    { value: 'partial', label: '部分符合', color: 'var(--orange)' },
    { value: 'adjust', label: '需调整方案', color: 'var(--red)' },
  ];

  const ANALYSIS_TEMPLATES = {
    sem: [
      { label: '晶粒尺寸变化', text: '• 晶粒尺寸变化：对比各条件样品平均晶粒尺寸与分布均匀性，' },
      { label: '表面致密性/孔洞', text: '• 表面致密性与孔洞：观察薄膜覆盖度、是否存在针孔或微裂纹，' },
      { label: '晶界与二次相', text: '• 晶界与二次相：观察晶界清晰度及表面高亮二次相或析出物分布情况，' },
      { label: '截面膜厚/柱状晶', text: '• 截面形貌与膜厚：观察晶粒贯通性、柱状晶生长情况及底界面接触，' },
    ],
    xrd: [
      { label: '主峰 2θ 偏移', text: '• 主峰 2θ 偏移与晶格应变：对比主晶面衍射峰位偏移方向，评估晶格膨胀/收缩及组分掺入，' },
      { label: 'FWHM 与结晶度', text: '• FWHM 与结晶度：对比主峰半高宽收窄程度与衍射强度变化，评估结晶质量与相干晶畴尺寸，' },
      { label: '低角度杂相峰', text: '• 低角度杂相与二次相分析：观察低角度区是否出现前驱体残留或杂相衍射峰，' },
      { label: '择优取向', text: '• 择优取向变化：对比主晶面与次级晶面的相对强度比值变化，' },
    ],
    giwaxs: [
      { label: '2D 图与低 q 衍射', text: '• 2D qz–qxy 衍射图与低 q 特征：检查低 q 区（< 0.8 Å⁻¹ 及离轴斑点）是否残留中间相或溶剂加合物，评估工艺对结晶转化的促进效果，' },
      { label: '表面与离轴杂相', text: '• 表面杂相与非面外衍射解析：结合掠入射表面敏感特征与倾斜方位角（χ = 15°–35°）分布，排查常规 1D XRD 易遗漏的非面外取向杂相，' },
      { label: '主峰 q / 晶格与应力', text: '• 主峰 q 位置、晶格常数与宏观应力：对比 (100)/(200) 峰位及 d = 2π/q，核对 XRD–GIWAXS 距离锚定与面外/面内 q 偏差，评估体相化学计量比及残余应力，' },
      { label: 'FWHM 与相干晶畴 Lc', text: '• 结晶度与相干晶畴 Lc：对比 (100) 环径向 FWHM_q 与相干长度 Lc = 2π/FWHM_q 变化，评估薄膜长程有序度，' },
      { label: '极图 I(χ) 与晶体织构', text: '• 晶体取向与极图 I(χ) 织构指认：结合 (100)/(110)/(200) 方位角极图特征峰（如 (110) 0°+60° 与 (100) 45° 对应 (110) 面外主导织构，或 0°/90° 对应 (100) 面外织构），分析三维织构演化，' },
      { label: 'Herman f_H 与 OOP/IP', text: '• 定量取向指标（Herman f_H 与 OOP/IP 比值）：对比 sin|χ| 加权 Herman 取向因子 f_H 及面外 (0–25°) / 面内 (65–85°) 强度比变化，量化择优取向调控幅度，' },
    ],
    jv: [
      { label: 'Voc 与非辐射复合', text: '• Voc 变化与非辐射复合：对比各条件 Voc 及电压亏损变化，' },
      { label: 'FF 与传输/电阻', text: '• FF 与串并联电阻：分析填充因子变化对应的体相及界面载流子提取效率，' },
      { label: 'Jsc 与光吸收', text: '• Jsc 变化：结合膜厚与光吸收评估短路电流密度差异，' },
      { label: '迟滞与重复性', text: '• 迟滞效应与重复性：评估正反扫差异及同条件样品统计离散度，' },
    ],
    pl: [
      { label: 'PL 强度与钝化', text: '• PL 强度对比：评估体相及界面缺陷态非辐射复合抑制程度，' },
      { label: '峰位偏移', text: '• PL 峰位蓝移/红移：结合带隙变化或浅能级缺陷钝化解释峰位移动，' },
      { label: 'FWHM 均匀性', text: '• PL FWHM 变化：评估组分均匀性及卤素相分离抑制情况，' },
    ],
    afm: [
      { label: '粗糙度 Rq/Ra', text: '• 表面粗糙度对比：对比各条件 Rq / Ra 变化及其对上层传输层保形覆盖的影响，' },
      { label: '形貌均匀性', text: '• 高度起伏与平整度：观察局部突起、谷底深度及晶粒排列一致性，' },
    ],
    optical: [
      { label: '薄膜均匀性/色泽', text: '• 薄膜均匀性与色泽：观察薄膜宏观色泽一致性、透光表现及有无发雾/边缘效应，' },
      { label: '覆盖度与缺陷', text: '• 覆盖度与针孔/裂纹：观察微米级孔洞、微裂纹或润湿不良区域分布，' },
      { label: '光学畴/球晶形貌', text: '• 光学畴与晶界形貌：对比各条件微米级畴尺寸、球晶/枝晶生长及分布均匀性，' },
    ],
    trpl: [
      { label: '快/慢寿命 τ₁/τ₂', text: '• 双指数寿命分量：对比 τ₁ (界面提取/陷阱俘获) 与 τ₂ (体相辐射复合) 演化，' },
      { label: '平均载流子寿命', text: '• 平均载流子寿命：综合评估薄膜缺陷态密度降低幅度，' },
    ],
    abs: [
      { label: '成核起始时间', text: '• 成核起始时间 onset：对比调控工艺对薄膜成核诱导期的影响，' },
      { label: '结晶动力学', text: '• 吸光度增长速率：评估晶核生长速率及最终光吸收强度，' },
    ],
    insituPl: [
      { label: '成核与 PL 出现时间', text: '• 成核与 PL 出现时间：对比旋涂/反溶剂或退火过程中 PL 信号起始出现时间与增长速率，' },
      { label: '原位峰位演化/相分离', text: '• 原位 PL 峰位演化：分析结晶或光照过程中的红移/蓝移行为及宽带隙卤素相分离抑制情况，' },
      { label: 'PL 淬灭与稳态平台', text: '• 峰值强度与淬灭过程：评估高温退火/溶剂挥发阶段 PL 强度达峰后的衰减或稳态平台特征，' },
    ],
    lsPl: [
      { label: '抗相分离特征时间', text: '• 抗偏析动力学：对比各组富碘占比达 50% 时间 t₅₀% 与主副峰反转时间 t(I₂=I₁)，评估光致卤素相分离抑制倍数，' },
      { label: '初始本征发光特征', text: '• 初始未偏析态：对比开光瞬间主峰波长与初始本征发光亮度 I₁(0)，关联体相缺陷钝化水平，' },
      { label: '终态富碘峰演化', text: '• 长期光浸终态：分析 30 min 终点富碘峰位红移深度及与晶粒/杂相的跨表征关联，' },
    ],
    ta: [
      { label: '载流子动力学', text: '• 瞬态吸收衰减动力学：对比 τ₁ / τ₂ 弛豫过程及热载流子冷却行为，' },
      { label: '基态漂白峰', text: '• GSB 峰位与展宽：分析带边态分布与相组成均匀性，' },
    ],
    stab: [
      { label: '保持率与 T80', text: '• 老化保持率与 T80：对比不同条件在连续光照/热老化下的效率衰减速率，' },
      { label: '衰减阶段分析', text: '• 初始衰减 (burn-in) 与线性阶段：区分初期界面演化与长期体相退化机制，' },
    ],
  };

  const XRD_PRESETS = [
    { id: 'all', label: '全谱', min: '', max: '' },
    { id: 'main', label: '主峰 13–16°', min: '13', max: '16' },
    { id: 'imp', label: '低角度杂相 10–14°', min: '10', max: '14' },
    { id: '28', label: '27–30°', min: '27', max: '30' },
  ];

  const GIWAXS_PRESETS = [
    { id: 'all', label: '全谱', min: '', max: '' },
    { id: 'lowq', label: '低 q 杂相 0.2–1.15', min: '0.2', max: '1.15' },
    { id: 'main100', label: '(100) 主峰 0.85–1.2', min: '0.85', max: '1.2' },
    { id: 'cubic', label: '(100)–(220) 0.8–2.6', min: '0.8', max: '2.6' },
  ];

  /* ---------- Module UI state ---------- */
  const uiState = {
    batchId: null,
    activeTab: 'summary',
    collapsed: false,
    editingKey: null, // null | 'summary' | methodId
    extraMethodsByBatch: new Map(), // batchId -> Set(methodId)
    imgCols: null,
    curveModeByMethod: new Map(),
    curveXRangeByMethod: new Map(),
    hiddenSamplesByMethod: new Map(),
  };

  let deletingMethod = false;

  function statusMeta(val) {
    return RESULT_STATUSES.find((s) => s.value === val) || RESULT_STATUSES[0];
  }

  function ensureBatchResults(batch) {
    if (!batch.results || typeof batch.results !== 'object') {
      batch.results = { status: 'pending', summary: '', nextStep: '', images: [], analyses: {} };
    }
    if (!batch.results.status) batch.results.status = 'pending';
    if (!Array.isArray(batch.results.images)) batch.results.images = [];
    if (!batch.results.analyses || typeof batch.results.analyses !== 'object') batch.results.analyses = {};
    return batch.results;
  }

  function readResults(batch) {
    const r = (batch && batch.results) || {};
    return {
      status: r.status || 'pending',
      summary: r.summary || '',
      nextStep: r.nextStep || '',
      images: Array.isArray(r.images) ? r.images : [],
      analyses: (r.analyses && typeof r.analyses === 'object') ? r.analyses : {},
    };
  }

  function hasMethodAnalysis(res, methId) {
    const an = res.analyses && res.analyses[methId];
    if (!an) return false;
    return Boolean((an.conclusion && an.conclusion.trim()) || (an.text && an.text.trim()) || (Array.isArray(an.images) && an.images.length));
  }

  function hasAnySummaryContent(res) {
    return Boolean(
      (res.summary && res.summary.trim()) ||
      (res.nextStep && res.nextStep.trim()) ||
      (res.images && res.images.length) ||
      (res.status && res.status !== 'pending')
    );
  }

  /* ---------- Scientific calculations ---------- */
  /** Scherrer crystallite size estimate (nm) using Cu Kα (λ = 0.15406 nm, K = 0.9) */
  function scherrerNm(twoThetaDeg, fwhmDeg) {
    if (twoThetaDeg == null || fwhmDeg == null || !isFinite(twoThetaDeg) || !isFinite(fwhmDeg) || fwhmDeg <= 0.001) return null;
    const thetaRad = (Number(twoThetaDeg) / 2) * (Math.PI / 180);
    const betaRad = Number(fwhmDeg) * (Math.PI / 180);
    const cosT = Math.cos(thetaRad);
    if (cosT <= 0.05) return null;
    const d = (0.9 * 0.15406) / (betaRad * cosT);
    return isFinite(d) && d > 0 && d < 5000 ? d : null;
  }

  function percentile(vals, p) {
    if (!vals.length) return 0;
    const s = vals.slice().sort((a, b) => a - b);
    const idx = Math.min(s.length - 1, Math.max(0, Math.floor((s.length - 1) * p)));
    return s[idx];
  }

  /** Detect low-angle secondary phase prominence relative to primary diffraction peak */
  function detectXrdImpurity(pts) {
    if (!Array.isArray(pts) || pts.length < 15) return null;
    const xMin = pts[0][0], xMax = pts[pts.length - 1][0];
    if (xMin > 12.4 || xMax < 15.0) return null;
    const base = percentile(pts.map((p) => p[1]), 0.15);
    const maxIn = (lo, hi) => {
      let mx = null, at = null;
      for (let i = 0; i < pts.length; i++) {
        if (pts[i][0] >= lo && pts[i][0] <= hi) {
          if (mx == null || pts[i][1] > mx) { mx = pts[i][1]; at = pts[i][0]; }
        }
      }
      return mx == null ? null : { y: mx, x: at, prom: Math.max(0, mx - base) };
    };
    const main = maxIn(13.3, 15.5);
    if (!main || main.prom <= 0) return null;
    const pbi2 = maxIn(12.4, 13.0);
    const delta = maxIn(11.3, 12.1);
    return {
      pbi2Ratio: pbi2 ? pbi2.prom / main.prom : null,
      deltaRatio: delta ? delta.prom / main.prom : null,
    };
  }

  /** GIWAXS reciprocal-space calculations: d = 2π/q (Å), Lc = 2π/(10·FWHM_q) (nm), Cu Kα 2θ (°) */
  function giwaxsDspacing(qVal) {
    if (qVal == null || !isFinite(qVal) || Number(qVal) <= 0.01) return null;
    return (2 * Math.PI) / Number(qVal);
  }

  function giwaxsCoherenceNm(fwhmQ) {
    if (fwhmQ == null || !isFinite(fwhmQ) || Number(fwhmQ) <= 0.001) return null;
    const lc = (2 * Math.PI) / (10 * Number(fwhmQ));
    return isFinite(lc) && lc > 0 && lc < 2000 ? lc : null;
  }

  function giwaxsQTo2Theta(qVal, wl) {
    if (qVal == null || !isFinite(qVal) || Number(qVal) <= 0) return null;
    const s = (Number(qVal) * (wl || 1.5418)) / (4 * Math.PI);
    if (s <= 0 || s >= 1) return null;
    return (2 * Math.asin(s) * 180) / Math.PI;
  }

  /** Detect low-q feature and off-axis surface impurity relative to primary scattering peak */
  function detectGiwaxsImpurity(pts) {
    if (!Array.isArray(pts) || pts.length < 15) return null;
    const xMin = pts[0][0], xMax = pts[pts.length - 1][0];
    if (xMin > 0.80 || xMax < 1.05) return null;
    const base = percentile(pts.map((p) => p[1]), 0.15);
    const maxIn = (lo, hi) => {
      let mx = null, at = null;
      for (let i = 0; i < pts.length; i++) {
        if (pts[i][0] >= lo && pts[i][0] <= hi) {
          if (mx == null || pts[i][1] > mx) { mx = pts[i][1]; at = pts[i][0]; }
        }
      }
      return mx == null ? null : { y: mx, x: at, prom: Math.max(0, mx - base) };
    };
    const main = maxIn(0.92, 1.12);
    if (!main || main.prom <= 0) return null;
    const lowQ = xMin <= 0.50 ? maxIn(0.48, 0.60) : null;
    const imp083 = maxIn(0.79, 0.87);
    const pbi2 = maxIn(0.88, 0.92);
    return {
      lowQRatio: lowQ ? lowQ.prom / main.prom : null,
      imp083Ratio: imp083 ? imp083.prom / main.prom : null,
      pbi2Ratio: pbi2 ? pbi2.prom / main.prom : null,
    };
  }

  /* ---------- Batch method aggregation ---------- */
  function collectMethodData(batch, batchSamples, methId) {
    const meth = P.methodById(methId);
    const images = [];
    const curves = [];
    const sampleRows = [];

    (batchSamples || []).forEach((s, si) => {
      const m = s.m || {};
      const filesMap = s.files || {};
      const methodFiles = Array.isArray(filesMap[methId]) ? filesMap[methId] : [];
      const sImgs = methodFiles.filter((f) => f && f.kind === 'image');
      const sPts = (!meth.noCurve) ? P.curve(s, methId, s.scan || '反向') : null;
      const isRealCurve = P.hasRealCurve(s, methId);
      const metricKeys = methId === 'jv' ? ['voc', 'jsc', 'ff', 'pce'] : (meth.keys || []);
      const hasMetrics = metricKeys.some((k) => P.metricValue(s, k) != null);
      const mMeta = (s.methodMeta && s.methodMeta[methId]) || {};
      const hasRecord = sImgs.length > 0 || Boolean(sPts && sPts.length) || hasMetrics || Boolean(mMeta.note);

      sImgs.forEach((im) => {
        images.push({
          sample: s,
          img: im,
          color: CURVE_PALETTE[si % CURVE_PALETTE.length],
        });
      });

      if (sPts && sPts.length) {
        curves.push({
          sample: s,
          id: s.id,
          cond: s.cond || '未分组',
          label: `${s.id} (${s.cond || '未分组'})`,
          color: CURVE_PALETTE[si % CURVE_PALETTE.length],
          pts: sPts,
          isReal: isRealCurve,
        });
      }

      sampleRows.push({
        sample: s,
        hasRecord,
        hasMetrics,
        imageCount: sImgs.length,
        hasCurve: Boolean(sPts && sPts.length),
        isRealCurve,
        pts: sPts,
        note: mMeta.note || '',
      });
    });

    const order = batch.results?.imageOrder?.[methId];
    if (Array.isArray(order)) {
      const rank = new Map(order.map((id, i) => [id, i]));
      const position = item => rank.get(imageId(item)) ?? order.length;
      images.sort((a, b) => position(a) - position(b));
    }
    return { meth, images, curves, sampleRows };
  }

  function getActiveBatchMethods(batch, batchSamples) {
    const res = readResults(batch);
    const present = new Set();
    // Removing the last photo should leave a tab where a replacement can be added.
    Object.keys(batch.results?.imageOrder || {}).forEach(mid => present.add(mid));

    (batchSamples || []).forEach((s) => {
      P.records(s, batch).forEach((r) => present.add(r.method.id));
    });
    Object.keys(res.analyses || {}).forEach((mid) => {
      if (hasMethodAnalysis(res, mid) && P.methodById(mid)) present.add(mid);
    });
    const extra = uiState.extraMethodsByBatch.get(batch.id);
    if (extra) extra.forEach((mid) => { if (P.methodById(mid)) present.add(mid); });

    return P.METHOD_ORDER_UI.filter((mid) => present.has(mid));
  }

  /* ---------- Auto-generate objective numerical summary ---------- */
  function generateMethodAutoSummary(methId, batch, batchSamples) {
    const data = collectMethodData(batch, batchSamples, methId);
    const meth = data.meth;
    const rows = data.sampleRows.filter((r) => r.hasRecord);
    if (!rows.length) {
      return `本批次尚未导入 ${meth.name} 样品数据，请先在对应样品中上传 ${meth.name} 图像或原始数据。`;
    }

    const lines = [];
    const first = rows[0];
    const fmtS = (s) => `${s.id}(${s.cond || '未分组'})`;

    if (methId === 'xrd') {
      const withPeak = rows.filter((r) => P.metricValue(r.sample, 'xrdPeak') != null);
      const withFwhm = rows.filter((r) => P.metricValue(r.sample, 'xrdFwhm') != null);
      const withInt = rows.filter((r) => P.metricValue(r.sample, 'xrdInt') != null);

      if (withPeak.length) {
        const basePeak = P.metricValue(withPeak[0].sample, 'xrdPeak');
        const parts = withPeak.map((r, idx) => {
          const v = P.metricValue(r.sample, 'xrdPeak');
          const d = idx > 0 ? v - basePeak : 0;
          const dStr = idx > 0 && Math.abs(d) >= 0.005 ? ` (Δ2θ ${d > 0 ? '+' : ''}${P.fmt(d, 2)}°)` : '';
          return `${fmtS(r.sample)} ${P.fmt(v, 2)}°${dStr}`;
        });
        lines.push(`• 主峰 2θ 位置：${parts.join(' → ')}。`);
      }
      if (withFwhm.length) {
        const best = withFwhm.reduce((a, b) => P.metricValue(a.sample, 'xrdFwhm') <= P.metricValue(b.sample, 'xrdFwhm') ? a : b);
        const parts = withFwhm.map((r) => {
          const fwhm = P.metricValue(r.sample, 'xrdFwhm');
          const pk = P.metricValue(r.sample, 'xrdPeak') || 14.3;
          const dNm = scherrerNm(pk, fwhm);
          return `${fmtS(r.sample)} ${P.fmt(fwhm, 3)}°${dNm ? ` (D≈${P.fmt(dNm, 0)} nm)` : ''}`;
        });
        lines.push(`• 半高宽 (FWHM) 与结晶度：${parts.join('；')}；其中 ${fmtS(best.sample)} 半高宽最窄，结晶度最优。`);
      }
      if (withInt.length >= 2) {
        const baseI = P.metricValue(withInt[0].sample, 'xrdInt');
        const bestI = withInt.reduce((a, b) => P.metricValue(a.sample, 'xrdInt') >= P.metricValue(b.sample, 'xrdInt') ? a : b);
        const ratio = baseI > 0 ? P.metricValue(bestI.sample, 'xrdInt') / baseI : null;
        lines.push(`• 衍射峰强度：${fmtS(bestI.sample)} 峰强最高 (${P.fmt(P.metricValue(bestI.sample, 'xrdInt'), 0)} a.u.${ratio && bestI !== withInt[0] ? `，为 ${withInt[0].sample.id} 的 ${P.fmt(ratio, 2)}×` : ''})。`);
      }
      const impRows = rows.map((r) => ({ r, imp: detectXrdImpurity(r.pts) })).filter((x) => x.imp && x.imp.pbi2Ratio != null);
      if (impRows.length) {
        const pParts = impRows.map((x) => `${x.r.sample.id}: ${(x.imp.pbi2Ratio * 100).toFixed(1)}%`);
        lines.push(`• 杂相峰检查 (低角度杂相/主峰强度比)：${pParts.join('，')}。`);
      }
      if (!lines.length && data.images.length) {
        lines.push(`• 已收录 ${rows.map((r) => fmtS(r.sample)).join('、')} 共 ${data.images.length} 张 XRD 谱图，可结合上方并排图件对比主峰位置、半高宽及低角度杂相峰变化。`);
      }
    } else if (methId === 'giwaxs') {
      const withQ = rows.filter((r) => P.metricValue(r.sample, 'giwaxsQ') != null);
      const withFwhm = rows.filter((r) => P.metricValue(r.sample, 'giwaxsFwhm') != null);
      const withRatio = rows.filter((r) => P.metricValue(r.sample, 'giwaxsOopIp') != null);
      const withFh = rows.filter((r) => P.metricValue(r.sample, 'giwaxsFh') != null);

      if (withQ.length) {
        const baseQ = P.metricValue(withQ[0].sample, 'giwaxsQ');
        const parts = withQ.map((r, idx) => {
          const qv = P.metricValue(r.sample, 'giwaxsQ');
          const dA = giwaxsDspacing(qv);
          const tt = giwaxsQTo2Theta(qv);
          const dq = idx > 0 ? qv - baseQ : 0;
          const dqStr = idx > 0 && Math.abs(dq) >= 0.002 ? `, Δq ${dq > 0 ? '+' : ''}${P.fmt(dq, 3)}` : '';
          return `${fmtS(r.sample)} ${P.fmt(qv, 3)} Å⁻¹ (d=${P.fmt(dA, 2)} Å, 2θ≈${P.fmt(tt, 2)}°${dqStr})`;
        });
        lines.push(`• 主峰 q 与晶面间距：${parts.join(' → ')}。`);
      }
      if (withFwhm.length) {
        const best = withFwhm.reduce((a, b) => P.metricValue(a.sample, 'giwaxsFwhm') <= P.metricValue(b.sample, 'giwaxsFwhm') ? a : b);
        const parts = withFwhm.map((r) => {
          const fw = P.metricValue(r.sample, 'giwaxsFwhm');
          const lc = giwaxsCoherenceNm(fw);
          return `${fmtS(r.sample)} ${P.fmt(fw, 3)} Å⁻¹${lc ? ` (Lc≈${P.fmt(lc, 1)} nm)` : ''}`;
        });
        lines.push(`• 径向 FWHM_q 与相干晶畴：${parts.join('；')}；其中 ${fmtS(best.sample)} 峰形最锐利，相干长度最大。`);
      }
      if (withRatio.length) {
        const baseR = P.metricValue(withRatio[0].sample, 'giwaxsOopIp');
        const parts = withRatio.map((r, idx) => {
          const rv = P.metricValue(r.sample, 'giwaxsOopIp');
          const pct = idx > 0 && baseR > 0 ? ((rv - baseR) / baseR) * 100 : null;
          return `${fmtS(r.sample)} ${P.fmt(rv, 2)}${pct != null ? ` (${pct >= 0 ? '+' : ''}${P.fmt(pct, 1)}%)` : ''}`;
        });
        lines.push(`• 面外/面内强度比 (OOP/IP)：${parts.join(' → ')}。`);
      }
      if (withFh.length) {
        const parts = withFh.map((r) => {
          const fh = P.metricValue(r.sample, 'giwaxsFh');
          return `${fmtS(r.sample)} ${fh >= 0 ? '+' : ''}${P.fmt(fh, 3)}`;
        });
        lines.push(`• Herman 取向因子 f_H (sin|χ| 加权)：${parts.join('；')}（f_H > 0 倾向面外取向，0 为各向同性）。`);
      }
      const impRows = rows.map((r) => ({ r, imp: detectGiwaxsImpurity(r.pts) })).filter((x) => x.imp && (x.imp.lowQRatio != null || x.imp.imp083Ratio != null));
      if (impRows.length) {
        const pParts = impRows.map((x) => {
          const segs = [];
          if (x.imp.lowQRatio != null) segs.push(`低q特征: ${(x.imp.lowQRatio * 100).toFixed(1)}%`);
          if (x.imp.imp083Ratio != null) segs.push(`表面杂相: ${(x.imp.imp083Ratio * 100).toFixed(1)}%`);
          return `${x.r.sample.id} (${segs.join(', ')})`;
        });
        lines.push(`• 低 q 特征与表面杂相峰强比（相对主峰）：${pParts.join('；')}。`);
      }
      if (data.images.length) {
        lines.push(`• 2D 散射图与极图覆盖：${rows.filter((r) => r.imageCount > 0).map((r) => `${fmtS(r.sample)} ${r.imageCount} 张`).join('、')}，请结合并排 2D qz–qxy 图、差分图与 I(χ) 极图补充低 q 斑点与织构分析。`);
      }
    } else if (methId === 'sem') {
      const withGrain = rows.filter((r) => P.metricValue(r.sample, 'grain') != null);
      const withThick = rows.filter((r) => P.metricValue(r.sample, 'thick') != null);
      if (withGrain.length) {
        const baseG = P.metricValue(withGrain[0].sample, 'grain');
        const parts = withGrain.map((r, idx) => {
          const g = P.metricValue(r.sample, 'grain');
          const pct = idx > 0 && baseG > 0 ? ((g - baseG) / baseG) * 100 : null;
          return `${fmtS(r.sample)} ${P.fmt(g, 0)} nm${pct != null ? ` (${pct >= 0 ? '+' : ''}${P.fmt(pct, 1)}%)` : ''}`;
        });
        lines.push(`• 晶粒尺寸对比：${parts.join(' → ')}。`);
      }
      if (withThick.length) {
        const vals = withThick.map((r) => P.metricValue(r.sample, 'thick'));
        lines.push(`• 膜厚范围：${P.fmt(Math.min(...vals), 0)}–${P.fmt(Math.max(...vals), 0)} nm（共 ${withThick.length} 个样品）。`);
      }
      if (data.images.length) {
        lines.push(`• 形貌图像覆盖：${rows.filter((r) => r.imageCount > 0).map((r) => `${fmtS(r.sample)} ${r.imageCount} 张`).join('、')}，请结合并排对比图补充晶界、针孔及二次相观察。`);
      }
    } else if (methId === 'jv') {
      const withPce = rows.filter((r) => P.metricValue(r.sample, 'pce') != null || P.metricValue(r.sample, 'voc') != null);
      if (withPce.length) {
        const parts = withPce.map((r) => {
          const v = P.metricValue(r.sample, 'voc');
          const j = P.metricValue(r.sample, 'jsc');
          const ff = P.metricValue(r.sample, 'ff');
          const pce = P.metricValue(r.sample, 'pce');
          return `${fmtS(r.sample)}: Voc ${P.fmt(v, 3)} V, Jsc ${P.fmt(j, 2)} mA/cm², FF ${P.fmt(ff, 1)}%, PCE ${P.fmt(pce, 2)}%`;
        });
        lines.push(`• 器件光伏性能：\n  - ${parts.join('\n  - ')}`);
      }
    } else if (methId === 'pl') {
      const withPl = rows.filter((r) => P.metricValue(r.sample, 'plInt') != null || P.metricValue(r.sample, 'plPeak') != null);
      if (withPl.length) {
        const baseInt = P.metricValue(withPl[0].sample, 'plInt');
        const parts = withPl.map((r, idx) => {
          const pk = P.metricValue(r.sample, 'plPeak');
          const it = P.metricValue(r.sample, 'plInt');
          const fw = P.metricValue(r.sample, 'plFwhm');
          const ratio = idx > 0 && baseInt > 0 && it != null ? ` (${P.fmt(it / baseInt, 2)}×)` : '';
          return `${fmtS(r.sample)}: 峰位 ${P.fmt(pk, 1)} nm, 强度 ${P.fmt(it, 0)}${ratio}${fw != null ? `, FWHM ${P.fmt(fw, 1)} nm` : ''}`;
        });
        lines.push(`• PL 发射特征：${parts.join('；')}。`);
      }
    } else if (methId === 'insituPl') {
      const withIpl = rows.filter((r) => P.metricValue(r.sample, 'iplInt') != null || P.metricValue(r.sample, 'iplOnset') != null || P.metricValue(r.sample, 'iplPeak') != null);
      if (withIpl.length) {
        const baseInt = P.metricValue(withIpl[0].sample, 'iplInt');
        const parts = withIpl.map((r, idx) => {
          const pk = P.metricValue(r.sample, 'iplPeak');
          const on = P.metricValue(r.sample, 'iplOnset');
          const it = P.metricValue(r.sample, 'iplInt');
          const ratio = idx > 0 && baseInt > 0 && it != null ? ` (${P.fmt(it / baseInt, 2)}×)` : '';
          const segs = [];
          if (pk != null) segs.push(`峰位 ${P.fmt(pk, 1)} nm`);
          if (on != null) segs.push(`出现时间 ${P.fmt(on, 1)} s`);
          if (it != null) segs.push(`强度 ${P.fmt(it, 0)}${ratio}`);
          return `${fmtS(r.sample)}: ${segs.join(', ')}`;
        });
        lines.push(`• 原位 PL 演化特征：${parts.join('；')}。`);
      }
      if (data.images.length) {
        lines.push(`• 已收录 ${rows.filter((r) => r.imageCount > 0).map((r) => `${fmtS(r.sample)} ${r.imageCount} 张`).join('、')} 原位 PL 谱图/热图，可结合并排对比分析结晶与峰位演化过程。`);
      }
    } else if (methId === 'lsPl') {
      const withLs = rows.filter((r) => P.metricValue(r.sample, 'lsT50') != null || P.metricValue(r.sample, 'lsTcross') != null || P.metricValue(r.sample, 'lsInt0') != null);
      if (withLs.length) {
        const baseT50 = P.metricValue(withLs[0].sample, 'lsT50');
        const parts = withLs.map((r, idx) => {
          const t50 = P.metricValue(r.sample, 'lsT50');
          const tc = P.metricValue(r.sample, 'lsTcross');
          const i0 = P.metricValue(r.sample, 'lsInt0');
          const pkEnd = P.metricValue(r.sample, 'lsPeakEnd');
          const ratio = idx > 0 && baseT50 > 0 && t50 != null ? ` (${P.fmt(t50 / baseT50, 1)}×)` : '';
          const segs = [];
          if (t50 != null) segs.push(`t₅₀% ${P.fmt(t50, 1)} s${ratio}`);
          if (tc != null) segs.push(`反转 ${P.fmt(tc, 1)} s`);
          if (i0 != null) segs.push(`初始亮度 ${P.fmt(i0, 0)}`);
          if (pkEnd != null) segs.push(`终态 ${P.fmt(pkEnd, 1)} nm`);
          return `${fmtS(r.sample)}: ${segs.join(', ')}`;
        });
        lines.push(`• 光浸抗相分离对比：${parts.join('；')}。`);
      }
      if (data.images.length) {
        lines.push(`• 已收录 ${rows.filter((r) => r.imageCount > 0).map((r) => `${fmtS(r.sample)} ${r.imageCount} 张`).join('、')} 光浸 PL 独立谱图，可直接并排对照相分离动力学。`);
      }
    } else if (methId === 'optical') {
      const withCov = rows.filter((r) => P.metricValue(r.sample, 'optCoverage') != null);
      const withDom = rows.filter((r) => P.metricValue(r.sample, 'optDomain') != null);
      if (withCov.length) {
        const parts = withCov.map((r) => `${fmtS(r.sample)} ${P.fmt(P.metricValue(r.sample, 'optCoverage'), 1)}%`);
        lines.push(`• 薄膜覆盖度对比：${parts.join(' → ')}。`);
      }
      if (withDom.length) {
        const parts = withDom.map((r) => `${fmtS(r.sample)} ${P.fmt(P.metricValue(r.sample, 'optDomain'), 1)} μm`);
        lines.push(`• 光学畴尺寸对比：${parts.join(' → ')}。`);
      }
      if (data.images.length) {
        lines.push(`• 光学图像覆盖：${rows.filter((r) => r.imageCount > 0).map((r) => `${fmtS(r.sample)} ${r.imageCount} 张`).join('、')}，请结合并排对比图补充薄膜色泽均匀性、孔洞及畴形貌观察。`);
      }
    } else {
      const keys = meth.keys || [];
      const parts = rows.map((r) => {
        const kvs = keys.filter((k) => P.metricValue(r.sample, k) != null).map((k) => {
          const def = P.METRICS[k];
          return `${def.label} ${P.fmtSmart(P.metricValue(r.sample, k), 3)}${def.unit ? ' ' + def.unit : ''}`;
        });
        return kvs.length ? `${fmtS(r.sample)}: ${kvs.join(', ')}` : null;
      }).filter(Boolean);
      if (parts.length) lines.push(`• ${meth.name} 数据对比：${parts.join('；')}。`);
    }

    if (!lines.length) {
      lines.push(`• 本批次共有 ${rows.length} 个样品包含 ${meth.name} 记录（${rows.map((r) => fmtS(r.sample)).join('、')}），基准样品为 ${fmtS(first.sample)}。`);
    }
    return lines.join('\n');
  }

  /* ---------- Markdown Batch Report Export ---------- */
  function exportBatchReport(batch, batchSamples) {
    const res = readResults(batch);
    const st = statusMeta(res.status);
    const activeMethods = getActiveBatchMethods(batch, batchSamples);
    const lines = [
      `# 实验批次报告 · ${batch.id}`,
      '',
      `- **制备日期**：${batch.date || '—'}`,
      `- **所属分类**：${batch.category || (batch.demo ? '示例预设' : '未分类')}`,
      batch.topic ? `- **实验体系 / 变量**：${batch.topic}` : null,
      batch.note ? `- **批次备注**：${batch.note}` : null,
      `- **结论状态**：${st.label}`,
      '',
      '## 1. 实验目的与方案',
      '',
      '### 实验目的',
      (batch.purpose && batch.purpose.trim()) ? batch.purpose.trim() : '（未填写）',
      '',
      '### 实验方案',
      (batch.protocol && batch.protocol.trim()) ? batch.protocol.trim() : '（未填写）',
      '',
      `## 2. 本批次样品 (${batchSamples.length})`,
      '',
    ].filter((x) => x !== null);

    if (batchSamples.length) {
      lines.push('| 样品编号 | 实验条件 | 关键制备参数 | 表征记录 |');
      lines.push('| --- | --- | --- | --- |');
      batchSamples.forEach((s) => {
        const prep = P.samplePrepParams(s).map((p) => `${p.name}: ${p.value}${p.unit || ''}`).join('; ') || (s.eg != null ? `Eg ${s.eg} eV` : '—');
        const recs = P.records(s, batch).map((r) => r.method.name).join(', ') || '—';
        lines.push(`| ${s.id} | ${s.cond || '未分组'} | ${prep} | ${recs} |`);
      });
      lines.push('');
    } else {
      lines.push('暂无样品记录。', '');
    }

    lines.push('## 3. 实验结果与表征分析', '');
    lines.push('### 综合结论');
    lines.push((res.summary && res.summary.trim()) ? res.summary.trim() : '（待补充）', '');
    if (res.nextStep && res.nextStep.trim()) {
      lines.push('### 下一步计划');
      lines.push(res.nextStep.trim(), '');
    }

    activeMethods.forEach((mid) => {
      const meth = P.methodById(mid);
      const data = collectMethodData(batch, batchSamples, mid);
      const an = (res.analyses && res.analyses[mid]) || {};
      lines.push(`### ${meth.name} 表征分析`, '');
      const metricKeys = mid === 'jv' ? ['voc', 'jsc', 'ff', 'pce'] : (meth.keys || []);
      const rowsWithVal = data.sampleRows.filter((r) => r.hasMetrics);
      if (rowsWithVal.length && metricKeys.length) {
        const headers = ['样品', '条件', ...metricKeys.map((k) => P.metricFull(k, batchSamples))];
        if (mid === 'xrd') headers.push('Scherrer D (nm)');
        if (mid === 'giwaxs') headers.push('d (Å)', '相干晶畴 Lc (nm)');
        lines.push(`| ${headers.join(' | ')} |`);
        lines.push(`| ${headers.map(() => '---').join(' | ')} |`);
        rowsWithVal.forEach((r) => {
          const vals = metricKeys.map((k) => {
            const v = P.metricValue(r.sample, k);
            return v != null ? P.fmtSmart(v, 4) : '—';
          });
          if (mid === 'xrd') {
            const dNm = scherrerNm(P.metricValue(r.sample, 'xrdPeak'), P.metricValue(r.sample, 'xrdFwhm'));
            vals.push(dNm != null ? P.fmt(dNm, 1) : '—');
          }
          if (mid === 'giwaxs') {
            const dA = giwaxsDspacing(P.metricValue(r.sample, 'giwaxsQ'));
            const lcNm = giwaxsCoherenceNm(P.metricValue(r.sample, 'giwaxsFwhm'));
            vals.push(dA != null ? P.fmt(dA, 3) : '—', lcNm != null ? P.fmt(lcNm, 1) : '—');
          }
          lines.push(`| ${r.sample.id} | ${r.sample.cond || '未分组'} | ${vals.join(' | ')} |`);
        });
        lines.push('');
      }
      if (data.images.length) {
        lines.push('#### 对比图顺序', '');
        data.images.forEach(({ sample, img }, i) => {
          const label = [sample.id, img.caption || img.name].join(' · ').replace(/[\r\n]+/g, ' ');
          lines.push((i + 1) + '. ' + label);
        });
        lines.push('');
      }
      if (an.conclusion && an.conclusion.trim()) {
        lines.push(`> **核心结论**：${an.conclusion.trim()}`, '');
      }
      if (an.text && an.text.trim()) {
        lines.push(an.text.trim(), '');
      } else if (!an.conclusion) {
        lines.push('（尚未填写文字分析）', '');
      }
    });

    const fname = `${batch.id}-实验结果分析报告.md`;
    P.download(fname, lines.join('\n'), 'text/markdown;charset=utf-8');
  }

  /* ---------- Image upload / persistence helpers for inline editor ---------- */
  async function addImageFilesToDraft(arr, fileList, onUpdated) {
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) return;
    for (const file of files) {
      const isImg = /^image\//i.test(file.type) || /\.(png|jpe?g|webp|gif|bmp|svg|tif|tiff)$/i.test(file.name);
      if (!isImg) {
        P.ui.toast({ tone: 'error', title: '仅支持图片文件', message: file.name });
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
        name: file.name || `result_${Date.now()}.png`,
        mime: file.type || 'image/png',
        size: file.size || 0,
        kind: 'image',
        caption: (file.name || '').replace(/\.[^.]+$/, '') || '分析结果图',
      });
    }
    onUpdated();
  }

  async function persistImageDrafts(arr, media) {
    const today = new Date().toISOString().slice(0, 10);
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

  /** Confirm and delete a characterization tab (sample data, batch analysis, and extra tab state) for a batch. */
  async function deleteBatchMethodWithConfirm(slot, batch, batchSamples, methId, opts) {
    if (!batch || !methId || deletingMethod) return false;
    const meth = P.methodById(methId);
    if (!meth) return false;

    const isDemo = Boolean(batch.demo);
    const res = readResults(batch);
    const hasAn = hasMethodAnalysis(res, methId);
    const affectedSamples = (batchSamples || []).filter((s) => P.records(s, batch).some((r) => r.method.id === methId));
    const isTempExtraOnly = isDemo && affectedSamples.length === 0 && !hasAn;

    if (isDemo && !isTempExtraOnly) {
      P.ui.toast({
        tone: 'info',
        title: '示例表征仅供预览，不可删除',
        message: '关闭顶部「示例数据」开关后，可管理并删除个人实验记录',
      });
      return false;
    }

    const ids = affectedSamples.map((s) => s.id);
    const samplePreview = ids.length <= 4 ? ids.join('、') : `${ids.slice(0, 4).join('、')} 等 ${ids.length} 个样品`;
    const title = isTempExtraOnly ? `移除 ${meth.name} 标签？` : `删除 ${meth.name} 表征？`;
    let message;
    if (isTempExtraOnly) {
      message = `将从当前预览的表征分析栏中移除 ${meth.name}。`;
    } else if (affectedSamples.length > 0 && hasAn) {
      message = `将永久删除${affectedSamples.length === 1 ? `样品 ${samplePreview}` : `本批次 ${affectedSamples.length} 个样品（${samplePreview}）`}的 ${meth.name} 数据（含参数、曲线与图像）及本批次已撰写的 ${meth.name} 分析记录，此操作不可恢复。`;
    } else if (affectedSamples.length > 0) {
      message = `将永久删除${affectedSamples.length === 1 ? `样品 ${samplePreview}` : `本批次 ${affectedSamples.length} 个样品（${samplePreview}）`}的 ${meth.name} 数据（含参数、曲线与图像），此操作不可恢复。`;
    } else if (hasAn) {
      message = `将永久删除本批次已撰写的 ${meth.name} 表征分析与汇总配图，此操作不可恢复。`;
    } else {
      message = `确认从本批次的表征分析中移除 ${meth.name}？`;
    }
    const confirmLabel = (affectedSamples.length > 0 || hasAn) ? '删除表征' : '移除';

    deletingMethod = true;
    try {
      const ans = await P.ui.alert({
        title,
        message,
        actions: [
          { label: '取消' },
          { label: confirmLabel, primary: true, destructive: true },
        ],
      });
      if (!ans || ans.index !== 1) return false;

      if (!isDemo && !await P.store.change((user, edit) => {
        const result = edit(batch).results;
        if (result?.imageOrder) delete result.imageOrder[methId];
        for (const sample of affectedSamples) P.removeMethod(edit(sample), meth);
        if (result?.analyses) delete result.analyses[methId];
      })) return false;

      const extra = uiState.extraMethodsByBatch.get(batch.id);
      if (extra) extra.delete(methId);
      uiState.curveModeByMethod.delete(methId);
      uiState.curveXRangeByMethod.delete(methId);
      uiState.hiddenSamplesByMethod.delete(methId);

      if (uiState.activeTab === methId) {
        uiState.activeTab = 'summary';
        uiState.editingKey = null;
      } else if (uiState.editingKey === methId) {
        uiState.editingKey = null;
      }

      if (opts && typeof opts.onDataChanged === 'function') {
        opts.onDataChanged(methId);
      } else {
        renderBatchResultsSection(slot, batch, batchSamples, opts);
      }

      P.ui.toast({
        tone: 'info',
        title: isTempExtraOnly ? `已移除 ${meth.name}` : `已删除 ${meth.name} 表征`,
        message: `批次 ${batch.id}`,
      });
      return true;
    } finally {
      deletingMethod = false;
    }
  }

  /* ---------- Main Renderer: Experimental Results & Characterization Analysis ---------- */
  function renderBatchResultsSection(slot, batch, batchSamples, opts) {
    if (!slot || !batch) return;
    opts = opts || {};
    const { esc, $, $$, icon, ui, charts } = P;
    const isDemo = Boolean(batch.demo);
    const condList = opts.condList || P.getConditions(batchSamples, isDemo);

    const condBadge = (c) => {
      const col = P.condColor(c, condList);
      return `<span class="cbadge c-${P.condKey(c)}" style="--c:${col}">${esc(c || '未分组')}</span>`;
    };

    if (uiState.batchId !== batch.id) {
      uiState.batchId = batch.id;
      uiState.activeTab = 'summary';
      uiState.editingKey = null;
    }

    const res = readResults(batch);
    const activeMethods = getActiveBatchMethods(batch, batchSamples);
    if (uiState.activeTab !== 'summary' && !activeMethods.includes(uiState.activeTab)) {
      uiState.activeTab = 'summary';
      uiState.editingKey = null;
    }

    const remainingMethods = P.METHOD_ORDER_UI.filter((mid) => !activeMethods.includes(mid));
    const st = statusMeta(res.status);
    const writtenCount = activeMethods.filter((mid) => hasMethodAnalysis(res, mid)).length + (hasAnySummaryContent(res) ? 1 : 0);

    // Count summary badges for each tab
    const tabMetaMap = {};
    activeMethods.forEach((mid) => {
      const d = collectMethodData(batch, batchSamples, mid);
      const cntImgs = d.images.length;
      const cntCurves = d.curves.length;
      const cntRecs = d.sampleRows.filter((r) => r.hasRecord).length;
      let countLabel = '';
      if (cntImgs && cntCurves) countLabel = `${cntCurves}曲·${cntImgs}图`;
      else if (cntImgs) countLabel = `${cntImgs}图`;
      else if (cntCurves) countLabel = `${cntCurves}曲`;
      else if (cntRecs) countLabel = `${cntRecs}样`;
      tabMetaMap[mid] = { data: d, countLabel, written: hasMethodAnalysis(res, mid) };
    });

    slot.innerHTML = `
      <div class="batch-results-card ${uiState.collapsed ? 'collapsed' : ''}" id="batchResultsCard">
        <div class="bp-head br-head">
          <div class="bp-title">
            ${icon('flask', 'sm')}
            <span>实验结果与表征分析</span>
            <span class="br-status" style="--c:${st.color}"><i></i>${esc(st.label)}</span>
            ${writtenCount > 0 ? `<span class="br-count-pill">已分析 ${writtenCount} 项</span>` : ''}
          </div>
          <div class="tools">
            <button class="gbtn plain sm" type="button" data-br-action="export-md" title="导出本批次 Markdown 实验报告">${icon('download', 'sm')}<span>导出报告</span></button>
            <button class="gbtn plain sm" type="button" data-br-action="toggle-collapse" aria-expanded="${!uiState.collapsed}">${uiState.collapsed ? '展开' : '收起'}</button>
          </div>
        </div>

        <div class="br-body">
          <div class="br-tabs-bar">
            <div class="chips" role="tablist" aria-label="表征分析维度">
              <button class="chip ${uiState.activeTab === 'summary' ? 'on' : ''}" type="button" role="tab" aria-selected="${uiState.activeTab === 'summary'}" data-br-tab="summary">
                ${icon('doc', 'sm')}
                <span>综合总结</span>
                ${hasAnySummaryContent(res) ? '<span class="br-done-dot" title="已记录总结"></span>' : ''}
              </button>
              ${activeMethods.map((mid) => {
                const meth = P.methodById(mid);
                const tm = tabMetaMap[mid];
                const on = uiState.activeTab === mid;
                const hasSampleRecs = tm.data.sampleRows.some((r) => r.hasRecord);
                const delReadonly = isDemo && (hasSampleRecs || tm.written);
                return `<span class="br-tab-item" role="presentation">
                  <button class="chip ${on ? 'on' : ''}" type="button" role="tab" aria-selected="${on}" data-br-tab="${mid}" style="--c:${meth.color}">
                    <span class="cdot"></span>
                    <span>${esc(meth.name)}</span>
                    ${tm.countLabel ? `<span class="ccount">${esc(tm.countLabel)}</span>` : ''}
                    ${tm.written ? '<span class="br-done-dot" title="已撰写分析"></span>' : ''}
                  </button>
                  <button class="br-tab-del ${delReadonly ? 'readonly' : ''}" type="button" data-br-del-meth="${mid}" title="${delReadonly ? '示例数据不可删除' : `删除 ${esc(meth.name)} 表征`}" aria-label="删除 ${esc(meth.name)} 表征">
                    ${icon('xmark', 'xs')}
                  </button>
                </span>`;
              }).join('')}
            </div>
            ${remainingMethods.length ? `<button class="gbtn plain sm br-add-meth" type="button" data-br-action="add-method">${icon('plus', 'sm')}<span>添加表征分析</span></button>` : ''}
          </div>

          <div class="br-panel" id="brPanelBody"></div>
        </div>
      </div>
    `;

    // Bind header & tab actions
    $('[data-br-action="toggle-collapse"]', slot).addEventListener('click', () => {
      uiState.collapsed = !uiState.collapsed;
      renderBatchResultsSection(slot, batch, batchSamples, opts);
    });
    $('[data-br-action="export-md"]', slot).addEventListener('click', () => {
      exportBatchReport(batch, batchSamples);
    });
    const addMethBtn = $('[data-br-action="add-method"]', slot);
    if (addMethBtn) {
      addMethBtn.addEventListener('click', () => {
        ui.menu(addMethBtn, [
          { title: '选择要分析的表征类型' },
          ...remainingMethods.map((mid) => {
            const meth = P.methodById(mid);
            return {
              value: mid,
              label: meth.name,
              sub: meth.caliber,
              icon: meth.icon,
              action: () => {
                let set = uiState.extraMethodsByBatch.get(batch.id);
                if (!set) { set = new Set(); uiState.extraMethodsByBatch.set(batch.id, set); }
                set.add(mid);
                uiState.activeTab = mid;
                uiState.editingKey = isDemo ? null : mid;
                renderBatchResultsSection(slot, batch, batchSamples, opts);
              },
            };
          }),
        ], { align: 'end', matchWidth: false });
      });
    }

    $$('[data-br-tab]', slot).forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.brTab;
        if (nextTab === uiState.activeTab) return;
        uiState.activeTab = nextTab;
        uiState.editingKey = null;
        renderBatchResultsSection(slot, batch, batchSamples, opts);
      });
    });

    $$('[data-br-del-meth]', slot).forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteBatchMethodWithConfirm(slot, batch, batchSamples, btn.dataset.brDelMeth, opts);
      });
    });

    if (uiState.collapsed) return;

    const panel = $('#brPanelBody', slot);
    if (uiState.activeTab === 'summary') {
      renderSummaryTab(panel, slot, batch, batchSamples, activeMethods, tabMetaMap, opts);
    } else {
      renderMethodTab(panel, slot, batch, batchSamples, uiState.activeTab, tabMetaMap[uiState.activeTab].data, condBadge, opts);
    }
  }

  /* ---------- Tab 1: 综合总结 ---------- */
  function renderSummaryTab(panel, slot, batch, batchSamples, activeMethods, tabMetaMap, opts) {
    const { esc, $, $$, icon, ui } = P;
    const isDemo = Boolean(batch.demo);
    const res = readResults(batch);
    const isEditing = !isDemo && uiState.editingKey === 'summary';

    const summaryCardsHTML = activeMethods.length ? `
      <div class="br-subhead">
        <span>各表征分析概览</span>
        <small>点击进入对应表征进行图像/曲线对比与分析</small>
      </div>
      <div class="br-overview-grid">
        ${activeMethods.map((mid) => {
          const meth = P.methodById(mid);
          const tm = tabMetaMap[mid];
          const an = (res.analyses && res.analyses[mid]) || {};
          const snippet = (an.conclusion && an.conclusion.trim())
            || (an.text && an.text.trim().split('\n')[0])
            || '';
          return `<button type="button" class="br-ov-card" data-jump-meth="${mid}" style="--c:${meth.color}">
            <div class="br-ov-top">
              <span class="br-ov-badge">${icon(meth.icon, 'xs')}<span>${esc(meth.name)}</span></span>
              <span class="br-ov-meta">${esc(tm.countLabel || '待录入数据')}</span>
            </div>
            <div class="br-ov-text ${snippet ? '' : 'empty'}">${esc(snippet || `点击查看本批次 ${meth.name} 对比并撰写分析`)}</div>
            <div class="br-ov-foot">
              <span class="${tm.written ? 'done' : ''}">${tm.written ? '已分析' : '待分析'}</span>
              ${icon('chevR', 'xs')}
            </div>
          </button>`;
        }).join('')}
      </div>
    ` : `<div class="br-hint-box">
      ${icon('info', 'sm')}
      <span>本批次样品尚未关联表征数据。你可以先在样品中导入 SEM / XRD / J–V 数据，或点击右上角「添加表征分析」直接开始记录。</span>
    </div>`;

    if (!isEditing) {
      const imgs = res.images || [];
      panel.innerHTML = `
        <div class="br-summary-box">
          <div class="br-box-head">
            <div class="bp-label" style="margin:0">批次实验结论与总结</div>
            <div class="tools">
              ${!isDemo ? `<button class="gbtn plain sm" type="button" data-br-edit-sum>${icon('edit', 'sm')}<span>${hasAnySummaryContent(res) ? '编辑结论' : '填写实验结论'}</span></button>` : '<span class="muted" style="font-size:12px">示例只读</span>'}
            </div>
          </div>
          ${hasAnySummaryContent(res) ? `
            <div class="br-sum-cols">
              <div class="br-sum-col">
                <small>综合实验结论</small>
                <div class="bp-text">${res.summary && res.summary.trim() ? esc(res.summary) : '<span class="bp-empty">暂未填写综合结论</span>'}</div>
              </div>
              <div class="br-sum-col">
                <small>下一步计划 / 改进方向</small>
                <div class="bp-text">${res.nextStep && res.nextStep.trim() ? esc(res.nextStep) : '<span class="bp-empty">暂未填写下一步计划</span>'}</div>
              </div>
            </div>
            ${imgs.length ? `<div class="plan-thumbs" style="margin-top:12px">
              ${imgs.map((im, ii) => {
                const key = im.previewKey || im.storageKey;
                return `<button type="button" class="plan-thumb" data-sum-lb="${ii}" title="${esc(im.caption || im.name)}">
                  <img data-media-key="${esc(key)}" data-media-mime="${esc(im.mime || '')}" alt="${esc(im.caption || im.name)}">
                  ${im.caption ? `<span>${esc(im.caption)}</span>` : ''}
                </button>`;
              }).join('')}
            </div>` : ''}
          ` : `
            <div class="br-empty-inline">
              <span>结合「实验目的」汇总本批次各项表征结果，记录假设是否验证及下一步实验计划。</span>
              ${!isDemo ? `<button class="gbtn tinted sm" type="button" data-br-edit-sum-cta>${icon('plus', 'sm')}<span>记录实验结论</span></button>` : ''}
            </div>
          `}
        </div>

        ${summaryCardsHTML}
      `;

      if (P.media) P.media.hydrateImages(panel);

      $$('[data-br-edit-sum], [data-br-edit-sum-cta]', panel).forEach((b) => {
        b.addEventListener('click', () => {
          uiState.editingKey = 'summary';
          renderBatchResultsSection(slot, batch, batchSamples, opts);
        });
      });
      $$('[data-sum-lb]', panel).forEach((btn) => {
        btn.addEventListener('click', () => {
          ui.lightbox(imgs.map((im) => ({
            storageKey: im.storageKey, previewKey: im.previewKey, name: im.name, caption: im.caption, mime: im.mime,
            meta: `${batch.id} · 实验结论配图`,
          })), parseInt(btn.dataset.sumLb || '0', 10));
        });
      });
      $$('[data-jump-meth]', panel).forEach((btn) => {
        btn.addEventListener('click', () => {
          uiState.activeTab = btn.dataset.jumpMeth;
          uiState.editingKey = null;
          renderBatchResultsSection(slot, batch, batchSamples, opts);
        });
      });
      return;
    }

    // Inline editor for Summary tab
    let draftStatus = res.status || 'pending';
    const draftImgs = (res.images || []).map((f) => Object.assign({}, f));

    panel.innerHTML = `
      <div class="br-editor" id="brSumEditor">
        <div class="br-box-head">
          <div class="bp-label" style="margin:0">编辑批次实验结论</div>
          <div class="tools">
            <button class="gbtn plain sm" type="button" data-br-cancel>取消</button>
            <button class="gbtn tinted sm" type="button" data-br-save>${icon('check', 'sm')}<span>保存结论</span></button>
          </div>
        </div>

        <div class="br-field-row">
          <label>实验结论状态</label>
          <div class="chips" id="brStatusChips">
            ${RESULT_STATUSES.map((s) => `
              <button type="button" class="chip sm ${draftStatus === s.value ? 'on' : ''}" data-st="${s.value}" style="--c:${s.color}">
                <span class="cdot"></span><span>${esc(s.label)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="br-editor-grid">
          <div class="br-field">
            <label for="brSumText">综合实验结论</label>
            <textarea id="brSumText" rows="4" placeholder="对照实验目的总结本批次的核心发现（如：钝化组显著提升结晶度与晶粒尺寸，降低界面非辐射复合…）">${esc(res.summary || '')}</textarea>
          </div>
          <div class="br-field">
            <label for="brNextText">下一步计划 / 改进方向</label>
            <textarea id="brNextText" rows="4" placeholder="记录下一批次拟调整的参数范围、待补测的表征（如 PL / TRPL / J–V）或重复性验证计划">${esc(res.nextStep || '')}</textarea>
          </div>
        </div>

        <div class="br-field">
          <label>综合结果配图（支持拖拽、点击或 Ctrl+V 粘贴截图）</label>
          <div class="dropzone compact" id="brSumDz">
            <input type="file" accept=".png,.jpg,.jpeg,.webp,.bmp,.svg,.tif,.tiff,image/*" multiple hidden id="brSumInp">
            ${icon('image')}
            <div>
              <b>上传综合结果图 / 组会总结图</b>
              <small>支持 PNG / JPG / WebP / TIF / TIFF，也可直接 Ctrl+V 粘贴</small>
            </div>
          </div>
          <div class="img-grid mt" id="brSumImgGrid" style="margin-top:10px"></div>
        </div>
      </div>

      ${summaryCardsHTML}
    `;

    $$('[data-st]', panel).forEach((b) => {
      b.addEventListener('click', () => {
        draftStatus = b.dataset.st;
        $$('[data-st]', panel).forEach((x) => x.classList.toggle('on', x === b));
      });
    });

    const editorEl = $('#brSumEditor', panel);
    bindEditorImageDropzone(editorEl, '#brSumDz', '#brSumInp', '#brSumImgGrid', draftImgs, `${batch.id} · 综合结果`);

    $('[data-br-cancel]', panel).addEventListener('click', () => {
      uiState.editingKey = null;
      renderBatchResultsSection(slot, batch, batchSamples, opts);
    });

    $('[data-br-save]', panel).addEventListener('click', async () => {
      if (!await P.store.change(async (user, edit, media) => {
        const savedImgs = await persistImageDrafts(draftImgs, media);
        const target = ensureBatchResults(edit(batch));
        target.status = draftStatus;
        target.summary = $('#brSumText', panel).value.trim();
        target.nextStep = $('#brNextText', panel).value.trim();
        target.images = savedImgs;
      })) return;
      uiState.editingKey = null;
      renderBatchResultsSection(slot, batch, batchSamples, opts);
      ui.toast({ tone: 'success', title: '已保存实验结论', message: `批次 ${batch.id}` });
    });

    $$('[data-jump-meth]', panel).forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.activeTab = btn.dataset.jumpMeth;
        uiState.editingKey = null;
        renderBatchResultsSection(slot, batch, batchSamples, opts);
      });
    });
  }

  /* ---------- Tab 2..N: Specific Characterization Analysis (SEM / XRD / J–V / PL / ...) ---------- */
  function imageId({ sample, img }) {
    return JSON.stringify([sample.id, img.id || img.storageKey || img.previewKey || img.name]);
  }

  function bindGallery(panel, slot, batch, samples, mid, data, opts) {
    const { $, $$, esc, ui, icon } = P;
    const { images, meth } = data;
    const cards = $$('[data-br-lb]', panel);
    const gallery = $('.br-gallery', panel);
    let dragging = null;

    function applyGallery(edit, next, sample, files) {
      if (!panel.isConnected) throw new Error('当前批次已切换，请重新操作');
      const result = ensureBatchResults(edit(batch));
      result.imageOrder = { ...result.imageOrder, [mid]: next.map(imageId) };
      if (sample) edit(sample).files = { ...sample.files, [mid]: files };
    }

    function refresh(index, filesChanged) {
      // Keep the live editor, including pending attachments and their listeners.
      const editor = $('#brMethEditor', panel);
      const top = gallery.getBoundingClientRect().top;
      let target = slot;
      if (filesChanged && opts.onDataChanged) {
        opts.onDataChanged();
        target = $('#batchResultsSlot') || slot;
      } else {
        renderBatchResultsSection(slot, batch, samples, opts);
      }
      if (editor) $('#brMethEditor', target).replaceWith(editor);
      const updated = $('.br-gallery', target);
      if (!updated) return;
      window.scrollBy(0, updated.getBoundingClientRect().top - top);
      const card = $('[data-br-lb="' + index + '"]', updated);
      if (card) {
        $('.br-img-thumb', card).focus({ preventScroll: true });
        card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }

    async function move(from, to) {
      if (from === to || to < 0 || to >= images.length) return;
      const next = images.slice();
      next.splice(to, 0, next.splice(from, 1)[0]);
      if (await P.store.change((user, edit) => applyGallery(edit, next))) refresh(to, false);
    }

    cards.forEach((card, i) => {
      $$('[data-move]', card).forEach(btn => {
        btn.onclick = () => move(i, i + Number(btn.dataset.move));
      });
      card.ondragstart = e => {
        dragging = i;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(i + 1));
        card.classList.add('is-dragging');
      };
      card.ondragover = e => {
        if (dragging === null) return;
        e.preventDefault();
        if (i !== dragging) card.classList.add('is-target');
      };
      card.ondragleave = e => {
        if (!card.contains(e.relatedTarget)) card.classList.remove('is-target');
      };
      card.ondragend = () => {
        dragging = null;
        cards.forEach(c => c.classList.remove('is-target', 'is-dragging'));
      };
      card.ondrop = e => {
        if (dragging === null) return;
        e.preventDefault();
        move(dragging, i);
      };
      $('[data-remove-img]', card).onclick = async () => {
        const { sample, img } = images[i];
        const answer = await ui.alert({
          title: '删除这张图片？',
          message: `将从样品 ${sample.id} 的 ${meth.name} 记录和并排对比中删除「${img.caption || img.name}」。保留其他图片、曲线、参数和分析笔记。此操作无法撤销。`,
          actions: [{ label: '取消' }, { label: '删除图片', destructive: true, primary: true }],
        });
        if (answer?.index !== 1 || !panel.isConnected) return;
        const files = sample.files[mid].slice();
        const at = files.indexOf(img);
        if (at < 0) return;
        files.splice(at, 1);
        const next = images.filter((_, idx) => idx !== i);
        if (!await P.store.change((user, edit) => applyGallery(edit, next, sample, files))) return;
        refresh(Math.min(i, next.length - 1), true);
        ui.toast({ tone: 'success', title: '已删除图片', message: sample.id + ' · ' + meth.name });
      };
    });

    $('[data-br-add-img]', panel).onclick = () => {
      const drafts = [];
      const sheet = ui.sheet({
        title: meth.name + ' · 添加图片',
        body: `<div class="br-field">
          <label for="brImgSample">所属样品</label>
          <select class="br-text-input" id="brImgSample">
            ${samples.length > 1 ? '<option value="">请选择样品</option>' : ''}
            ${samples.map((s, i) => `<option value="${i}">${esc(s.id)} · ${esc(s.cond || '未分组')}</option>`).join('')}
          </select>
          <div class="dropzone compact" id="brImgDrop">
            <input id="brImgFiles" type="file" multiple hidden accept="image/*,.tif,.tiff">
            ${icon('image')}<div><b>选择或拖入图片</b><small>可多选，也可按 Ctrl+V 粘贴。确认后追加到对比图末尾。</small></div>
          </div>
          <div class="img-grid" id="brImgDrafts"></div>
        </div>`,
        foot: '<button type="button" class="gbtn tinted" data-commit-images>添加图片</button>',
        onClose: () => drafts.forEach(im => { if (im.previewUrl) URL.revokeObjectURL(im.previewUrl); }),
      });
      const add = $('[data-commit-images]', sheet.node);
      bindEditorImageDropzone(sheet.body, '#brImgDrop', '#brImgFiles', '#brImgDrafts', drafts, meth.name, add);
      add.onclick = async () => {
        const sample = samples[$('#brImgSample', sheet.body).value];
        if (!sample || !drafts.length) {
          ui.toast({ tone: 'error', title: !sample ? '请先选择所属样品' : '请先选择图片' });
          return;
        }
        add.disabled = true;
        sheet.body.inert = true;
        const saved = [];
        try {
          if (!await P.store.change(async (user, edit, media) => {
            for (const draft of drafts) saved.push(await media.saveImageFile(draft.file, draft.caption));
            if (sheet.node.classList.contains('closing')) return false;
            const next = images.concat(saved.map(img => ({ sample, img })));
            applyGallery(edit, next, sample, [...(sample.files?.[mid] || []), ...saved]);
          })) return;
        } finally {
          add.disabled = false;
          sheet.body.inert = false;
        }
        sheet.close();
        refresh(images.length, true);
        ui.toast({ tone: 'success', title: '已添加 ' + saved.length + ' 张图片', message: sample.id + ' · ' + meth.name });
      };
    };
  }

  function renderMethodTab(panel, slot, batch, batchSamples, methId, data, condBadge, opts) {
    const { esc, $, $$, icon, ui, charts } = P;
    const meth = data.meth;
    const isDemo = Boolean(batch.demo);
    const res = readResults(batch);
    const an = (res.analyses && res.analyses[methId]) || { conclusion: '', text: '', images: [], updatedAt: '' };
    const isEditing = !isDemo && uiState.editingKey === methId;

    const hasImages = data.images.length > 0;
    const hasCurves = data.curves.length > 0;
    const metricKeys = methId === 'jv' ? ['voc', 'jsc', 'ff', 'pce'] : (meth.keys || []);
    const hasMetricsTable = data.sampleRows.some((r) => r.hasRecord) && (metricKeys.length > 0 || methId === 'sem' || methId === 'xrd' || methId === 'giwaxs');

    // Determine curve display settings
    if (!uiState.curveModeByMethod.has(methId)) {
      uiState.curveModeByMethod.set(methId, (methId === 'xrd' && data.curves.length >= 2) ? 'stack' : 'raw');
    }
    const curveMode = uiState.curveModeByMethod.get(methId);
    const xRangeObj = uiState.curveXRangeByMethod.get(methId) || { min: '', max: '' };
    let hiddenSet = uiState.hiddenSamplesByMethod.get(methId);
    if (!hiddenSet) { hiddenSet = new Set(); uiState.hiddenSamplesByMethod.set(methId, hiddenSet); }
    const visibleSeries = data.curves.filter((c) => !hiddenSet.has(c.id));

    // Side-by-side image strip HTML (works for SEM, AFM, AND uploaded XRD/PL/JV images!)
    const cols = Math.min(4, Math.max(2, uiState.imgCols || (data.images.length === 2 ? 2 : 3)));
    const canManage = !isDemo && batchSamples.length > 0;
    const imgStripHTML = hasImages || canManage ? `
      <div class="br-evidence-block br-gallery">
        <div class="br-subhead">
          <span>${esc(meth.name)} 图像并排对比 (${data.images.length} 张)</span>
          <div class="br-gallery-tools">
          ${canManage ? `<button type="button" class="gbtn tinted sm" data-br-add-img>${icon('plus', 'sm')}添加图片</button>` : ''}
          <div class="br-col-switch" role="group" aria-label="每行列数" ${hasImages ? '' : 'style="display:none"'}>
            ${[2, 3, 4].map((n) => `<button type="button" class="br-col-btn ${cols === n ? 'on' : ''}" data-img-cols="${n}">${n}列</button>`).join('')}
          </div>
          </div>
        </div>
        <div class="br-img-strip cols-${cols}">
          ${data.images.map((item, idx) => {
            const key = item.img.previewKey || item.img.storageKey;
            const s = item.sample;
            const kvs = metricKeys.filter((k) => P.metricValue(s, k) != null).slice(0, 2).map((k) => {
              const def = P.METRICS[k];
              return `${def.label} ${P.fmtSmart(P.metricValue(s, k), 3)}${def.unit ? ' ' + def.unit : ''}`;
            }).join(' · ');
            return `<div class="br-img-card" data-br-lb="${idx}" draggable="${canManage && data.images.length > 1}">
              <div class="br-img-card-head">
                <b>${esc(s.id)}</b>
                ${condBadge(s.cond)}
              </div>
              <div class="br-img-thumb" role="button" tabindex="0" title="点击放大对比">
                <img draggable="false" data-media-key="${esc(key)}" data-media-mime="${esc(item.img.mime || '')}" alt="${esc(item.img.caption || item.img.name)}">
              </div>
              <div class="br-img-cap">
                <span>${esc(item.img.caption || item.img.name)}</span>
                ${kvs ? `<small>${esc(kvs)}</small>` : ''}
              </div>
              ${canManage ? `<div class="br-img-actions">
                <span title="拖动图片调整顺序">${idx + 1}</span>
                <button type="button" data-move="-1" aria-label="前移第 ${idx + 1} 张图片" title="前移" ${idx ? '' : 'disabled'}>${icon('chevL','sm')}</button>
                <button type="button" data-move="1" aria-label="后移第 ${idx + 1} 张图片" title="后移" ${idx + 1 === data.images.length ? 'disabled' : ''}>${icon('chevR','sm')}</button>
                <button type="button" data-remove-img aria-label="删除第 ${idx + 1} 张图片" title="删除图片">${icon('trash','sm')}</button>
              </div>` : ''}
            </div>`;
          }).join('')}
        </div>
      </div>
    ` : '';

    // Curve overlay HTML (works for XRD, J-V, PL, TRPL, TA, abs, stab when curves exist!)
    const curveBlockHTML = hasCurves ? `
      <div class="br-evidence-block">
        <div class="br-subhead">
          <span>${esc(meth.name)} 本批次曲线叠加对比 (${data.curves.length} 条)</span>
          <div class="tools" style="display:flex;gap:6px;align-items:center">
            <button class="gbtn plain sm" type="button" data-br-exp="svg">SVG</button>
            <button class="gbtn plain sm" type="button" data-br-exp="png">PNG</button>
          </div>
        </div>
        <div class="br-curve-bar">
          <div id="brCurveModeSlot"></div>
          ${methId === 'xrd' ? `<div class="chips" style="gap:5px">
            ${XRD_PRESETS.map((pr) => {
              const on = xRangeObj.min === pr.min && xRangeObj.max === pr.max;
              return `<button type="button" class="chip sm ${on ? 'on' : ''}" data-xrd-preset="${pr.id}">${esc(pr.label)}</button>`;
            }).join('')}
          </div>` : ''}
          ${methId === 'giwaxs' ? `<div class="chips" style="gap:5px">
            ${GIWAXS_PRESETS.map((pr) => {
              const on = xRangeObj.min === pr.min && xRangeObj.max === pr.max;
              return `<button type="button" class="chip sm ${on ? 'on' : ''}" data-giwaxs-preset="${pr.id}">${esc(pr.label)}</button>`;
            }).join('')}
          </div>` : ''}
          <div class="xrange-box">
            <span>X 范围</span>
            <input type="number" step="any" placeholder="Min" id="brXMin" value="${esc(xRangeObj.min)}">
            <span>–</span>
            <input type="number" step="any" placeholder="Max" id="brXMax" value="${esc(xRangeObj.max)}">
          </div>
        </div>
        <div class="chips" style="margin-bottom:8px;gap:6px">
          ${data.curves.map((c) => {
            const on = !hiddenSet.has(c.id);
            return `<button type="button" class="chip sm ${on ? 'on' : ''}" data-br-ctog="${esc(c.id)}" style="--c:${c.color}">
              <span class="cdot"></span><span>${esc(c.label)}</span>
              <span class="ccount">${c.isReal ? '实测' : (c.sample.demo ? '示例' : '拟合')}</span>
            </button>`;
          }).join('')}
        </div>
        <div class="br-chart-wrap"><div class="chart" id="brCurveChart"></div></div>
      </div>
    ` : '';

    // Quantitative metrics & derived calculations table
    const tableHTML = hasMetricsTable ? buildQuantitativeTableHTML(methId, meth, metricKeys, data, condBadge, isDemo) : '';

    // Empty evidence notice if neither images nor curves nor metrics exist yet
    const noEvidenceHTML = (!hasImages && !hasCurves && !hasMetricsTable) ? `
      <div class="br-hint-box">
        ${icon(meth.icon, 'sm')}
        <span>本批次样品尚未导入 ${esc(meth.name)} 数据或图像。你仍可先在下方记录分析笔记，或点击样品导入 ${esc(meth.name)} 原始数据与图件。</span>
      </div>
    ` : '';

    // Analysis block (display vs inline editor)
    const anImgs = Array.isArray(an.images) ? an.images : [];
    const hasAnContent = hasMethodAnalysis(res, methId);

    const analysisSectionHTML = !isEditing ? `
      <div class="br-analysis-box">
        <div class="br-box-head">
          <div class="bp-label" style="margin:0">${esc(meth.name)} 分析结论与记录${an.updatedAt ? ` <small class="muted" style="font-weight:500">· 更新于 ${esc(an.updatedAt)}</small>` : ''}</div>
          <div class="tools">
            ${!isDemo ? `<button class="gbtn plain sm" type="button" data-br-edit-meth>${icon('edit', 'sm')}<span>${hasAnContent ? '编辑分析' : `撰写 ${esc(meth.name)} 分析`}</span></button>` : '<span class="muted" style="font-size:12px">示例只读</span>'}
          </div>
        </div>
        ${hasAnContent ? `
          ${an.conclusion && an.conclusion.trim() ? `<div class="br-takeaway" style="--c:${meth.color}"><b>核心结论</b><span>${esc(an.conclusion)}</span></div>` : ''}
          ${an.text && an.text.trim() ? `<div class="bp-text" style="margin-top:8px">${esc(an.text)}</div>` : ''}
          ${anImgs.length ? `<div class="plan-thumbs" style="margin-top:10px">
            ${anImgs.map((im, ii) => {
              const key = im.previewKey || im.storageKey;
              return `<button type="button" class="plan-thumb" data-an-lb="${ii}" title="${esc(im.caption || im.name)}">
                <img data-media-key="${esc(key)}" data-media-mime="${esc(im.mime || '')}" alt="${esc(im.caption || im.name)}">
                ${im.caption ? `<span>${esc(im.caption)}</span>` : ''}
              </button>`;
            }).join('')}
          </div>` : ''}
        ` : `
          <div class="br-empty-inline">
            <span>对照上方本批次 ${esc(meth.name)} ${hasImages ? '图像' : ''}${hasImages && hasCurves ? '与' : ''}${hasCurves ? '曲线' : ''}${!hasImages && !hasCurves ? '数据' : ''}，记录形貌/结构变化规律与机理解释。</span>
            ${!isDemo ? `<button class="gbtn tinted sm" type="button" data-br-edit-meth-cta>${icon('edit', 'sm')}<span>开始分析</span></button>` : ''}
          </div>
        `}
      </div>
    ` : `
      <div class="br-editor" id="brMethEditor">
        <div class="br-box-head">
          <div class="bp-label" style="margin:0">编辑 ${esc(meth.name)} 表征分析</div>
          <div class="tools">
            <button class="gbtn plain sm" type="button" data-br-auto-fill title="根据本批次已有数值自动生成客观对比草稿">${icon('sparkle', 'sm')}<span>自动生成数据摘要</span></button>
            <button class="gbtn plain sm" type="button" data-br-cancel>取消</button>
            <button class="gbtn tinted sm" type="button" data-br-save>${icon('check', 'sm')}<span>保存分析</span></button>
          </div>
        </div>

        <div class="br-field">
          <label for="brMethConc">核心结论（一句话要点，将同步显示在综合总结中）</label>
          <input class="br-text-input" id="brMethConc" type="text" value="${esc(an.conclusion || '')}" placeholder="例如：${methId === 'sem' ? '钝化处理显著增大晶粒尺寸并消除表面针孔，薄膜致密均匀' : methId === 'xrd' ? '优化工艺后主峰半高宽明显收窄，结晶度提升且无明显杂相峰残留' : methId === 'giwaxs' ? '优化组有效抑制低 q 中间相残留，晶体面外择优取向显著增强' : `概括本批次 ${esc(meth.name)} 的核心发现`}">
        </div>

        <div class="br-field">
          <div class="br-field-head">
            <label for="brMethText">详细表征分析</label>
            <div class="br-tpl-row">
              <span>快捷插入维度：</span>
              ${(ANALYSIS_TEMPLATES[methId] || []).map((tpl, ti) => `
                <button type="button" class="br-tpl-btn" data-tpl-idx="${ti}">+ ${esc(tpl.label)}</button>
              `).join('')}
            </div>
          </div>
          <textarea id="brMethText" rows="5" placeholder="结合上方并排对比的图像/曲线与参数表，记录本批次 ${esc(meth.name)} 的详细现象分析与机理讨论…">${esc(an.text || '')}</textarea>
        </div>

        <div class="br-field">
          <label>分析汇总配图（如 Origin 对比图、标尺/晶粒统计图，支持拖拽或 Ctrl+V 粘贴）</label>
          <div class="dropzone compact" id="brMethDz">
            <input type="file" accept=".png,.jpg,.jpeg,.webp,.bmp,.svg,.tif,.tiff,image/*" multiple hidden id="brMethInp">
            ${icon('image')}
            <div>
              <b>上传 ${esc(meth.name)} 分析汇总图 / 标注图</b>
              <small>支持 PNG / JPG / WebP / TIF / TIFF，也可直接在此处 Ctrl+V 粘贴截图</small>
            </div>
          </div>
          <div class="img-grid mt" id="brMethImgGrid" style="margin-top:10px"></div>
        </div>
      </div>
    `;

    panel.innerHTML = `
      ${imgStripHTML}
      ${curveBlockHTML}
      ${tableHTML}
      ${noEvidenceHTML}
      ${analysisSectionHTML}
    `;

    if (P.media) P.media.hydrateImages(panel);

    // Bind image comparison controls & lightbox
    if (canManage) bindGallery(panel, slot, batch, batchSamples, methId, data, opts);
    $$('[data-img-cols]', panel).forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.imgCols = parseInt(btn.dataset.imgCols, 10) || 3;
        $('.br-img-strip', panel).className = 'br-img-strip cols-' + uiState.imgCols;
        $$('[data-img-cols]', panel).forEach(b => b.classList.toggle('on', b === btn));
      });
    });
    if (hasImages) {
      const lbItems = data.images.map((item) => ({
        storageKey: item.img.storageKey,
        previewKey: item.img.previewKey,
        name: item.img.name,
        caption: `${item.sample.id} (${item.sample.cond || '未分组'}) · ${item.img.caption || item.img.name}`,
        mime: item.img.mime,
        meta: `${batch.id} · ${meth.name}`,
      }));
      $$('[data-br-lb]', panel).forEach((card) => {
        const idx = parseInt(card.dataset.brLb || '0', 10);
        const thumb = $('.br-img-thumb', card);
        if (thumb) {
          thumb.addEventListener('click', () => ui.lightbox(lbItems, idx));
          thumb.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ui.lightbox(lbItems, idx); } });
        }
      });
    }

    // Bind inline curve overlay chart & controls
    if (hasCurves) {
      const modeSlot = $('#brCurveModeSlot', panel);
      if (modeSlot) {
        modeSlot.appendChild(ui.segmented({
          value: curveMode,
          options: [
            { value: 'raw', label: '原始' },
            { value: 'norm', label: '归一化' },
            { value: 'stack', label: '堆叠偏移' },
          ],
          onChange: (v) => {
            uiState.curveModeByMethod.set(methId, v);
            renderBatchResultsSection(slot, batch, batchSamples, opts);
          },
        }));
      }

      $$('[data-xrd-preset]', panel).forEach((btn) => {
        btn.addEventListener('click', () => {
          const pr = XRD_PRESETS.find((x) => x.id === btn.dataset.xrdPreset);
          if (!pr) return;
          uiState.curveXRangeByMethod.set(methId, { min: pr.min, max: pr.max });
          renderBatchResultsSection(slot, batch, batchSamples, opts);
        });
      });

      $$('[data-giwaxs-preset]', panel).forEach((btn) => {
        btn.addEventListener('click', () => {
          const pr = GIWAXS_PRESETS.find((x) => x.id === btn.dataset.giwaxsPreset);
          if (!pr) return;
          uiState.curveXRangeByMethod.set(methId, { min: pr.min, max: pr.max });
          renderBatchResultsSection(slot, batch, batchSamples, opts);
        });
      });

      const applyX = () => {
        const min = $('#brXMin', panel).value.trim();
        const max = $('#brXMax', panel).value.trim();
        uiState.curveXRangeByMethod.set(methId, { min, max });
        renderBatchResultsSection(slot, batch, batchSamples, opts);
      };
      const xMinEl = $('#brXMin', panel), xMaxEl = $('#brXMax', panel);
      if (xMinEl) xMinEl.addEventListener('change', applyX);
      if (xMaxEl) xMaxEl.addEventListener('change', applyX);

      $$('[data-br-ctog]', panel).forEach((btn) => {
        btn.addEventListener('click', () => {
          const sid = btn.dataset.brCtog;
          if (hiddenSet.has(sid)) hiddenSet.delete(sid);
          else {
            if (visibleSeries.length <= 1) {
              ui.toast({ tone: 'info', title: '至少保留一条曲线' });
              return;
            }
            hiddenSet.add(sid);
          }
          renderBatchResultsSection(slot, batch, batchSamples, opts);
        });
      });

      const xMinNum = xRangeObj.min !== '' && isFinite(Number(xRangeObj.min)) ? Number(xRangeObj.min) : null;
      const xMaxNum = xRangeObj.max !== '' && isFinite(Number(xRangeObj.max)) ? Number(xRangeObj.max) : null;
      const xRange = (xMinNum != null || xMaxNum != null) ? [xMinNum, xMaxNum] : null;
      const chartEl = $('#brCurveChart', panel);
      charts.render(chartEl, 'curves', {
        title: `${batch.id} ${meth.name} 曲线对比`,
        series: visibleSeries,
        curveMode,
        xRange,
        xName: meth.axes.x,
        xLabel: meth.axes.x,
        yLabel: meth.axes.y,
        yLog: !!meth.axes.yLog,
        xDec: methId === 'giwaxs' ? 3 : methId === 'jv' || methId === 'xrd' ? 2 : (methId === 'abs' || methId === 'insituPl' || methId === 'lsPl') ? 1 : 0,
        yDec: methId === 'ta' ? 5 : 2,
        height: 290,
        empty: { title: '所选范围内暂无曲线点', text: '请调整 X 轴范围或勾选样品曲线。' },
      });

      $$('[data-br-exp]', panel).forEach((btn) => {
        btn.addEventListener('click', () => {
          const kind = btn.dataset.brExp;
          charts.export(chartEl, `${batch.id}-${meth.name}-对比`, kind);
        });
      });
    }

    // Bind quick parameter entry buttons in quantitative table
    $$('[data-br-edit-sample-meas]', panel).forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.brEditSampleMeas;
        const sample = batchSamples.find((s) => s.id === sid);
        if (sample && opts.onOpenMeasurement) opts.onOpenMeasurement(sample, methId);
      });
    });

    // Bind analysis display vs inline editor
    if (!isEditing) {
      $$('[data-br-edit-meth], [data-br-edit-meth-cta]', panel).forEach((btn) => {
        btn.addEventListener('click', () => {
          uiState.editingKey = methId;
          renderBatchResultsSection(slot, batch, batchSamples, opts);
        });
      });
      $$('[data-an-lb]', panel).forEach((btn) => {
        btn.addEventListener('click', () => {
          ui.lightbox(anImgs.map((im) => ({
            storageKey: im.storageKey, previewKey: im.previewKey, name: im.name, caption: im.caption, mime: im.mime,
            meta: `${batch.id} · ${meth.name} 分析配图`,
          })), parseInt(btn.dataset.anLb || '0', 10));
        });
      });
    } else {
      const draftImgs = anImgs.map((f) => Object.assign({}, f));
      const editorEl = $('#brMethEditor', panel);
      const textEl = $('#brMethText', panel);

      bindEditorImageDropzone(editorEl, '#brMethDz', '#brMethInp', '#brMethImgGrid', draftImgs, `${batch.id} · ${meth.name} 分析`);

      $$('[data-tpl-idx]', panel).forEach((btn) => {
        btn.addEventListener('click', () => {
          const tpl = (ANALYSIS_TEMPLATES[methId] || [])[parseInt(btn.dataset.tplIdx, 10)];
          if (!tpl || !textEl) return;
          const cur = textEl.value;
          textEl.value = cur ? (cur.endsWith('\n') ? cur + tpl.text : cur + '\n' + tpl.text) : tpl.text;
          textEl.focus();
          textEl.setSelectionRange(textEl.value.length, textEl.value.length);
        });
      });

      const autoBtn = $('[data-br-auto-fill]', panel);
      if (autoBtn) {
        autoBtn.addEventListener('click', () => {
          const draft = generateMethodAutoSummary(methId, batch, batchSamples);
          const cur = textEl.value.trim();
          textEl.value = cur ? `${cur}\n${draft}` : draft;
          textEl.focus();
          ui.toast({ tone: 'info', icon: 'sparkle', title: '已生成数据对比摘要', message: '可在下方继续修改补充机理解释' });
        });
      }

      $('[data-br-cancel]', panel).addEventListener('click', () => {
        uiState.editingKey = null;
        renderBatchResultsSection(editorEl.closest('#batchResultsSlot') || slot, batch, batchSamples, opts);
      });

      $('[data-br-save]', panel).addEventListener('click', async () => {
        if (!await P.store.change(async (user, edit, media) => {
          const savedImgs = await persistImageDrafts(draftImgs, media);
          const target = ensureBatchResults(edit(batch));
          const conc = $('#brMethConc', editorEl).value.trim();
          const txt = textEl.value.trim();
          if (!conc && !txt && !savedImgs.length) {
            delete target.analyses[methId];
          } else {
            target.analyses[methId] = {
              conclusion: conc,
              text: txt,
              images: savedImgs,
              updatedAt: new Date().toISOString().slice(0, 10),
            };
          }
        })) return;
        uiState.editingKey = null;
        renderBatchResultsSection(editorEl.closest('#batchResultsSlot') || slot, batch, batchSamples, opts);
        ui.toast({ tone: 'success', title: `已保存 ${meth.name} 分析`, message: `批次 ${batch.id}` });
      });
    }
  }

  /* ---------- Quantitative comparison table builder ---------- */
  function buildQuantitativeTableHTML(methId, meth, metricKeys, data, condBadge, isDemo) {
    const { esc, icon } = P;
    const rows = data.sampleRows.filter((r) => r.hasRecord);
    if (!rows.length) return '';

    const baseRow = rows.find((r) => r.hasMetrics) || rows[0];
    const baseSample = baseRow ? baseRow.sample : null;

    if (methId === 'xrd') {
      const basePeak = baseSample ? P.metricValue(baseSample, 'xrdPeak') : null;
      const hasImpurity = rows.some((r) => { const imp = detectXrdImpurity(r.pts); return imp && imp.pbi2Ratio != null; });
      return `
        <div class="br-evidence-block">
          <div class="br-subhead">
            <span>XRD 定量参数与晶畴衍算</span>
            <small>Scherrer D 按 Cu Kα (λ=0.15406 nm, K=0.9) 估算，Δ2θ 相对首个有值样品</small>
          </div>
          <div class="br-tbl-box">
            <table class="tbl br-tbl">
              <thead><tr>
                <th>样品</th>
                <th>条件</th>
                <th class="r">主峰 2θ (°)</th>
                <th class="r">Δ2θ (°)</th>
                <th class="r">FWHM (°)</th>
                <th class="r">Scherrer D (nm)</th>
                <th class="r">峰强度</th>
                ${hasImpurity ? '<th class="r">杂相/主峰</th>' : ''}
                ${!isDemo ? '<th class="r">操作</th>' : ''}
              </tr></thead>
              <tbody>
                ${rows.map((r) => {
                  const pk = P.metricValue(r.sample, 'xrdPeak');
                  const fwhm = P.metricValue(r.sample, 'xrdFwhm');
                  const inten = P.metricValue(r.sample, 'xrdInt');
                  const delta = (pk != null && basePeak != null && r.sample !== baseSample) ? (pk - basePeak) : null;
                  const dNm = scherrerNm(pk != null ? pk : 14.3, fwhm);
                  const imp = hasImpurity ? detectXrdImpurity(r.pts) : null;
                  const impPct = imp && imp.pbi2Ratio != null ? imp.pbi2Ratio * 100 : null;
                  return `<tr>
                    <td class="id">${esc(r.sample.id)}</td>
                    <td>${condBadge(r.sample.cond)}</td>
                    <td class="r num">${pk != null ? P.fmt(pk, 2) : '<span class="muted">—</span>'}</td>
                    <td class="r num">${delta != null ? `<span class="br-delta ${Math.abs(delta) >= 0.02 ? (delta > 0 ? 'up' : 'dn') : ''}">${delta >= 0 ? '+' : ''}${P.fmt(delta, 2)}</span>` : (pk != null && r.sample === baseSample ? '<span class="muted">基准</span>' : '<span class="muted">—</span>')}</td>
                    <td class="r num">${fwhm != null ? P.fmt(fwhm, 3) : '<span class="muted">—</span>'}</td>
                    <td class="r num">${dNm != null ? `<b>${P.fmt(dNm, 1)}</b>` : '<span class="muted">—</span>'}</td>
                    <td class="r num">${inten != null ? P.fmt(inten, 0) : '<span class="muted">—</span>'}</td>
                    ${hasImpurity ? `<td class="r num">${impPct != null ? `<span class="br-delta ${impPct >= 8 ? 'dn' : 'up'}">${P.fmt(impPct, 1)}%</span>` : '<span class="muted">—</span>'}</td>` : ''}
                    ${!isDemo ? `<td class="r"><button type="button" class="link-btn br-inline-act" data-br-edit-sample-meas="${esc(r.sample.id)}">${r.hasMetrics ? '编辑参数' : '补充参数'}</button></td>` : ''}
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    if (methId === 'giwaxs') {
      const baseQ = baseSample ? P.metricValue(baseSample, 'giwaxsQ') : null;
      const baseRatio = baseSample ? P.metricValue(baseSample, 'giwaxsOopIp') : null;
      const hasImp = rows.some((r) => {
        const imp = detectGiwaxsImpurity(r.pts);
        return imp && (imp.lowQRatio != null || imp.imp083Ratio != null);
      });
      return `
        <div class="br-evidence-block">
          <div class="br-subhead">
            <span>GIWAXS 定量参数与取向衍算</span>
            <small>d = 2π/q，等效 2θ 按 Cu Kα (1.5418 Å) 换算，相干晶畴 Lc = 2π/FWHM_q；Δq 与 OOP/IP 变化相对首个有值样品</small>
          </div>
          <div class="br-tbl-box">
            <table class="tbl br-tbl">
              <thead><tr>
                <th>样品</th>
                <th>条件</th>
                <th class="r">主峰 q (Å⁻¹)</th>
                <th class="r">d (Å) / 2θ</th>
                <th class="r">FWHM_q (Å⁻¹)</th>
                <th class="r">Lc (nm)</th>
                <th class="r">OOP/IP 比</th>
                <th class="r">Herman f_H</th>
                ${hasImp ? '<th class="r">低 q / 表面杂相</th>' : ''}
                ${!isDemo ? '<th class="r">操作</th>' : ''}
              </tr></thead>
              <tbody>
                ${rows.map((r) => {
                  const qv = P.metricValue(r.sample, 'giwaxsQ');
                  const fw = P.metricValue(r.sample, 'giwaxsFwhm');
                  const ratio = P.metricValue(r.sample, 'giwaxsOopIp');
                  const fh = P.metricValue(r.sample, 'giwaxsFh');
                  const dq = (qv != null && baseQ != null && r.sample !== baseSample) ? (qv - baseQ) : null;
                  const dA = giwaxsDspacing(qv);
                  const tt = giwaxsQTo2Theta(qv);
                  const lcNm = giwaxsCoherenceNm(fw);
                  const rPct = (ratio != null && baseRatio != null && baseRatio > 0 && r.sample !== baseSample) ? ((ratio - baseRatio) / baseRatio) * 100 : null;
                  const imp = hasImp ? detectGiwaxsImpurity(r.pts) : null;
                  const impLabel = imp && (imp.lowQRatio != null || imp.imp083Ratio != null)
                    ? `${imp.lowQRatio != null ? P.fmt(imp.lowQRatio * 100, 1) + '%' : '—'} / ${imp.imp083Ratio != null ? P.fmt(imp.imp083Ratio * 100, 1) + '%' : '—'}`
                    : null;
                  return `<tr>
                    <td class="id">${esc(r.sample.id)}</td>
                    <td>${condBadge(r.sample.cond)}</td>
                    <td class="r num">${qv != null ? `<b>${P.fmt(qv, 3)}</b>${dq != null && Math.abs(dq) >= 0.002 ? ` <span class="br-delta ${dq > 0 ? 'up' : 'dn'}">(${dq > 0 ? '+' : ''}${P.fmt(dq, 3)})</span>` : (r.sample === baseSample ? ' <span class="muted">基准</span>' : '')}` : '<span class="muted">—</span>'}</td>
                    <td class="r num">${dA != null ? `${P.fmt(dA, 2)} Å<small class="muted" style="display:block;font-size:11px">${tt != null ? `2θ ${P.fmt(tt, 2)}°` : ''}</small>` : '<span class="muted">—</span>'}</td>
                    <td class="r num">${fw != null ? P.fmt(fw, 3) : '<span class="muted">—</span>'}</td>
                    <td class="r num">${lcNm != null ? `<b>${P.fmt(lcNm, 1)}</b>` : '<span class="muted">—</span>'}</td>
                    <td class="r num">${ratio != null ? `<b>${P.fmt(ratio, 2)}</b>${rPct != null && Math.abs(rPct) >= 0.5 ? ` <span class="br-delta ${rPct >= 0 ? 'up' : 'dn'}">(${rPct >= 0 ? '+' : ''}${P.fmt(rPct, 1)}%)</span>` : ''}` : '<span class="muted">—</span>'}</td>
                    <td class="r num">${fh != null ? `${fh >= 0 ? '+' : ''}${P.fmt(fh, 3)}` : '<span class="muted">—</span>'}</td>
                    ${hasImp ? `<td class="r num">${impLabel ? esc(impLabel) : '<span class="muted">—</span>'}</td>` : ''}
                    ${!isDemo ? `<td class="r"><button type="button" class="link-btn br-inline-act" data-br-edit-sample-meas="${esc(r.sample.id)}">${r.hasMetrics ? '编辑参数' : '补充参数'}</button></td>` : ''}
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    if (methId === 'sem') {
      const baseGrain = baseSample ? P.metricValue(baseSample, 'grain') : null;
      return `
        <div class="br-evidence-block">
          <div class="br-subhead">
            <span>SEM 形貌定量参数对比</span>
            <small>晶粒尺寸变化率相对首个有值样品计算</small>
          </div>
          <div class="br-tbl-box">
            <table class="tbl br-tbl">
              <thead><tr>
                <th>样品</th>
                <th>条件</th>
                <th class="r">晶粒尺寸 (nm)</th>
                <th class="r">相对变化</th>
                <th class="r">膜厚 (nm)</th>
                <th class="r">图像数</th>
                ${!isDemo ? '<th class="r">操作</th>' : ''}
              </tr></thead>
              <tbody>
                ${rows.map((r) => {
                  const g = P.metricValue(r.sample, 'grain');
                  const th = P.metricValue(r.sample, 'thick');
                  const pct = (g != null && baseGrain != null && baseGrain > 0 && r.sample !== baseSample) ? ((g - baseGrain) / baseGrain) * 100 : null;
                  return `<tr>
                    <td class="id">${esc(r.sample.id)}</td>
                    <td>${condBadge(r.sample.cond)}</td>
                    <td class="r num">${g != null ? `<b>${P.fmt(g, 0)}</b>` : '<span class="muted">—</span>'}</td>
                    <td class="r num">${pct != null ? `<span class="br-delta ${pct >= 0 ? 'up' : 'dn'}">${pct >= 0 ? '+' : ''}${P.fmt(pct, 1)}%</span>` : (g != null && r.sample === baseSample ? '<span class="muted">基准</span>' : '<span class="muted">—</span>')}</td>
                    <td class="r num">${th != null ? P.fmt(th, 0) : '<span class="muted">—</span>'}</td>
                    <td class="r num">${r.imageCount}</td>
                    ${!isDemo ? `<td class="r"><button type="button" class="link-btn br-inline-act" data-br-edit-sample-meas="${esc(r.sample.id)}">${r.hasMetrics ? '编辑参数' : '补充参数'}</button></td>` : ''}
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // General method quantitative table (J-V, PL, AFM, TRPL, abs, TA, stab)
    const primaryKey = metricKeys[0];
    const baseVal = (primaryKey && baseSample) ? P.metricValue(baseSample, primaryKey) : null;
    return `
      <div class="br-evidence-block">
        <div class="br-subhead">
          <span>${esc(meth.name)} 定量参数对比</span>
          <small>${esc(meth.caliber)}</small>
        </div>
        <div class="br-tbl-box">
          <table class="tbl br-tbl">
            <thead><tr>
              <th>样品</th>
              <th>条件</th>
              ${metricKeys.map((k) => `<th class="r">${esc(P.metricFull(k, data.sampleRows.map((x) => x.sample)))}</th>`).join('')}
              ${!isDemo ? '<th class="r">操作</th>' : ''}
            </tr></thead>
            <tbody>
              ${rows.map((r) => `<tr>
                <td class="id">${esc(r.sample.id)}</td>
                <td>${condBadge(r.sample.cond)}</td>
                ${metricKeys.map((k) => {
                  const v = P.metricValue(r.sample, k);
                  const def = P.METRICS[k];
                  let extra = '';
                  if (k === primaryKey && v != null && baseVal != null && r.sample !== baseSample) {
                    const diff = v - baseVal;
                    if (Math.abs(diff) > 1e-6) {
                      extra = ` <span class="br-delta ${diff > 0 ? 'up' : 'dn'}">(${diff > 0 ? '+' : ''}${P.fmt(diff, def ? def.dec : 2)})</span>`;
                    }
                  }
                  return `<td class="r num">${v != null ? `<b>${P.fmt(v, def ? def.dec : 2)}</b>${extra}` : '<span class="muted">—</span>'}</td>`;
                }).join('')}
                ${!isDemo ? `<td class="r"><button type="button" class="link-btn br-inline-act" data-br-edit-sample-meas="${esc(r.sample.id)}">${r.hasMetrics ? '编辑参数' : '补充参数'}</button></td>` : ''}
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ---------- Reusable inline dropzone + paste binder ---------- */
  function bindEditorImageDropzone(editorEl, dzSel, inpSel, gridSel, arr, metaLabel, submit) {
    const { esc, $, $$, icon, ui } = P;
    const dz = $(dzSel, editorEl);
    const inp = $(inpSel, editorEl);
    const grid = $(gridSel, editorEl);
    if (!dz || !inp || !grid) return;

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
          <div class="img-thumb" data-ed-prev="${idx}" role="button" tabindex="0" title="点击放大预览">
            ${im.previewUrl
              ? `<img src="${esc(im.previewUrl)}" alt="${esc(im.caption || im.name)}">`
              : mediaKey
                ? `<img data-media-key="${esc(mediaKey)}" data-media-mime="${esc(im.mime || '')}" alt="${esc(im.caption || im.name)}">`
                : `<div class="img-fallback">${icon('image')}<span>${esc(im.name)}</span></div>`}
            <button class="img-del" type="button" data-ed-del="${idx}" aria-label="删除图片">${icon('xmark', 'xs')}</button>
          </div>
          <input class="img-cap-input" type="text" data-ed-cap="${idx}" value="${esc(im.caption || '')}" placeholder="输入图注">
        </div>`;
      }).join('');
      if (P.media) P.media.hydrateImages(grid);

      $$('[data-ed-cap]', grid).forEach((el) => {
        el.addEventListener('input', () => {
          const idx = parseInt(el.dataset.edCap, 10);
          if (arr[idx]) arr[idx].caption = el.value;
        });
      });
      $$('[data-ed-del]', grid).forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = parseInt(btn.dataset.edDel, 10);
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
      $$('[data-ed-prev]', grid).forEach((el) => {
        el.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          const idx = parseInt(el.dataset.edPrev, 10);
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

    async function importFiles(files) {
      if (submit?.disabled) return;
      if (submit) submit.disabled = true;
      try {
        await addImageFilesToDraft(arr, files, renderGrid);
      } catch (err) {
        renderGrid();
        ui.toast({ tone: 'error', title: '读取图片失败', message: err.message });
      } finally {
        if (submit) submit.disabled = false;
      }
    }
    dz.addEventListener('click', e => { if (e.target !== inp) inp.click(); });
    inp.addEventListener('change', async () => {
      if (inp.files && inp.files.length) await importFiles(inp.files);
      inp.value = '';
    });
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', async (e) => {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        await importFiles(e.dataTransfer.files);
      }
    });
    editorEl.addEventListener('paste', async (e) => {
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
      await importFiles(imgFiles);
      ui.toast({ tone: 'success', title: '已从剪贴板粘贴图片', message: `已加入「${metaLabel}」` });
    });

    renderGrid();
  }

  P.results = {
    RESULT_STATUSES,
    ANALYSIS_TEMPLATES,
    scherrerNm,
    detectXrdImpurity,
    giwaxsDspacing,
    giwaxsCoherenceNm,
    giwaxsQTo2Theta,
    detectGiwaxsImpurity,
    renderBatchResultsSection,
    deleteBatchMethodWithConfirm,
    exportBatchReport,
  };
})(window.OptoDeck = window.OptoDeck || {});
