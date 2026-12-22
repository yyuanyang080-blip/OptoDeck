/* OptoDeck · PL/EL Defect Mapping, Interactive ROI / Auto-Crop & 2D Spectral Heatmap Module */
(function (P) {
  'use strict';

  const REPORT_LS = 'optodeck.mapping.reportMeta';
  const MAX_WORK_DIM = 1600;
  const MAX_SPECTRAL_DIM = 2400;
  const MAX_SPECTRAL_PX = 2560000;

  const esc = (s) => (P.esc
    ? P.esc(s)
    : String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  function fmtSmart(v, dec) {
    if (v == null || !isFinite(v)) return '—';
    if (P.fmtSmart) return P.fmtSmart(v, dec);
    const av = Math.abs(v);
    if (av > 0 && (av < 1e-3 || av >= 1e5)) return v.toExponential(2);
    return Number(v.toFixed(dec == null ? 2 : dec)).toString();
  }

  /* ---------- Scientific Perceptual Colormaps (256-entry RGB LUTs) ---------- */
  const CMAP_STOPS = {
    inferno: [
      [0.0, [0, 0, 4]], [0.13, [31, 12, 72]], [0.25, [85, 15, 109]],
      [0.38, [136, 34, 106]], [0.5, [186, 54, 85]], [0.63, [227, 89, 51]],
      [0.75, [249, 140, 10]], [0.88, [249, 201, 50]], [1.0, [252, 255, 164]],
    ],
    viridis: [
      [0.0, [68, 1, 84]], [0.14, [72, 40, 120]], [0.28, [62, 73, 137]],
      [0.42, [49, 104, 142]], [0.56, [38, 130, 142]], [0.7, [53, 183, 121]],
      [0.85, [144, 215, 67]], [1.0, [253, 231, 37]],
    ],
    plasma: [
      [0.0, [13, 8, 135]], [0.14, [75, 3, 161]], [0.28, [125, 3, 168]],
      [0.43, [168, 34, 150]], [0.57, [203, 70, 121]], [0.71, [229, 107, 93]],
      [0.86, [248, 148, 65]], [1.0, [240, 249, 33]],
    ],
    magma: [
      [0.0, [0, 0, 4]], [0.14, [28, 16, 68]], [0.28, [79, 18, 123]],
      [0.43, [129, 37, 129]], [0.57, [181, 54, 122]], [0.71, [229, 80, 100]],
      [0.86, [251, 135, 97]], [1.0, [252, 253, 191]],
    ],
    turbo: [
      [0.0, [48, 18, 59]], [0.14, [69, 91, 205]], [0.28, [40, 168, 236]],
      [0.43, [46, 223, 154]], [0.57, [148, 248, 70]], [0.71, [238, 208, 58]],
      [0.86, [246, 114, 31]], [1.0, [122, 4, 3]],
    ],
    rdbu: [
      [0.0, [5, 48, 97]], [0.14, [33, 102, 172]], [0.28, [67, 147, 195]],
      [0.42, [146, 197, 222]], [0.5, [247, 247, 247]], [0.58, [244, 165, 130]],
      [0.72, [214, 96, 77]], [0.86, [178, 24, 43]], [1.0, [103, 0, 31]],
    ],
    cividis: [
      [0.0, [0, 32, 76]], [0.2, [42, 63, 109]], [0.4, [87, 92, 109]],
      [0.6, [134, 126, 115]], [0.8, [189, 169, 112]], [1.0, [253, 234, 69]],
    ],
    gray: [
      [0.0, [0, 0, 0]], [1.0, [255, 255, 255]],
    ],
  };

  const CMAP_LABELS = {
    inferno: 'Inferno',
    viridis: 'Viridis',
    plasma: 'Plasma',
    magma: 'Magma',
    turbo: 'Turbo',
    rdbu: 'RdBu (±)',
    cividis: 'Cividis',
    gray: 'Gray',
  };

  const LUT_CACHE = new Map();
  function buildLut(name) {
    const key = CMAP_STOPS[name] ? name : 'inferno';
    if (LUT_CACHE.has(key)) return LUT_CACHE.get(key);
    const stops = CMAP_STOPS[key];
    const lut = new Uint8Array(256 * 3);
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let s0 = stops[0], s1 = stops[stops.length - 1];
      for (let k = 0; k < stops.length - 1; k++) {
        if (t >= stops[k][0] && t <= stops[k + 1][0]) {
          s0 = stops[k];
          s1 = stops[k + 1];
          break;
        }
      }
      const span = Math.max(1e-6, s1[0] - s0[0]);
      const f = Math.max(0, Math.min(1, (t - s0[0]) / span));
      lut[i * 3] = Math.round(s0[1][0] + (s1[1][0] - s0[1][0]) * f);
      lut[i * 3 + 1] = Math.round(s0[1][1] + (s1[1][1] - s0[1][1]) * f);
      lut[i * 3 + 2] = Math.round(s0[1][2] + (s1[1][2] - s0[1][2]) * f);
    }
    LUT_CACHE.set(key, lut);
    return lut;
  }

  /* ---------- Synthetic PL / EL Film & 2D Spectral Generators ---------- */
  function createRng(seed) {
    if (P.rng) return P.rng(seed);
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function defaultAxes(W, H) {
    const xAxis = new Float64Array(W);
    const yAxis = new Float64Array(H);
    for (let x = 0; x < W; x++) xAxis[x] = x;
    for (let y = 0; y < H; y++) yAxis[y] = y;
    return { xAxis, yAxis };
  }

  function generateSyntheticDemo(presetId) {
    const W = 640, H = 480;
    const total = W * H;
    const data = new Float32Array(total);
    const isUniform = presetId === 'uniform';
    const r = createRng(isUniform ? 90210 : 424202);

    for (let y = 0; y < H; y++) {
      const ny = (y - H * 0.5) / (H * 0.5);
      for (let x = 0; x < W; x++) {
        const nx = (x - W * 0.5) / (W * 0.5);
        const vig = 1 - (isUniform ? 0.05 : 0.11) * (nx * nx + ny * ny * 0.85);
        const ripple = (isUniform ? 1.5 : 3.2) * Math.sin(x * 0.025 + y * 0.015) + 2.0 * Math.cos(x * 0.012 - y * 0.031);
        const noise = (r() + r() - 1) * (isUniform ? 3.5 : 5.5);
        data[y * W + x] = Math.max(4, Math.min(255, (isUniform ? 196 : 188) * vig + ripple + noise));
      }
    }

    const paintDisk = (cx, cy, rad, depth) => {
      const x0 = Math.max(0, Math.floor(cx - rad * 1.4));
      const x1 = Math.min(W - 1, Math.ceil(cx + rad * 1.4));
      const y0 = Math.max(0, Math.floor(cy - rad * 1.4));
      const y1 = Math.min(H - 1, Math.ceil(cy + rad * 1.4));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dist = Math.hypot(x - cx, y - cy);
          if (dist <= rad * 1.35) {
            const prof = Math.exp(-Math.pow(dist / Math.max(1, rad), 2.4));
            data[y * W + x] = Math.max(2, data[y * W + x] * (1 - depth * prof));
          }
        }
      }
    };

    if (isUniform) {
      paintDisk(212, 164, 5.2, 0.72);
      paintDisk(446, 312, 4.6, 0.68);
    } else {
      const spots = [
        [118, 96, 8.5, 0.84], [192, 148, 6.2, 0.80], [268, 86, 7.0, 0.78],
        [356, 132, 9.5, 0.85], [492, 108, 6.5, 0.79], [540, 178, 7.2, 0.82],
        [96, 265, 6.8, 0.77], [218, 315, 10.5, 0.86], [308, 224, 5.8, 0.76],
        [412, 276, 8.0, 0.83], [520, 342, 7.5, 0.81], [156, 396, 9.0, 0.85],
        [292, 392, 6.0, 0.77], [448, 405, 8.2, 0.82],
      ];
      spots.forEach(([cx, cy, rad, dep]) => paintDisk(cx, cy, rad, dep));

      paintDisk(442, 198, 24, 0.72);
      paintDisk(460, 212, 17, 0.66);

      const paintCrack = (x0, y0, x1, y1, widthPx, depth, freq) => {
        const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5);
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const cx = x0 + (x1 - x0) * t + Math.sin(t * freq) * 6;
          const cy = y0 + (y1 - y0) * t + Math.cos(t * freq * 0.7) * 5;
          paintDisk(cx, cy, widthPx, depth);
        }
      };
      paintCrack(135, 175, 295, 295, 2.4, 0.78, 11);
      paintCrack(325, 318, 488, 378, 2.1, 0.74, 9);
    }

    let min = Infinity, max = -Infinity;
    for (let i = 0; i < total; i++) {
      if (data[i] < min) min = data[i];
      if (data[i] > max) max = data[i];
    }
    const axes = defaultAxes(W, H);

    return {
      width: W,
      height: H,
      data,
      min,
      max,
      xAxis: axes.xAxis,
      yAxis: axes.yAxis,
      xLabel: 'X (px)',
      yLabel: 'Y (px)',
      zLabel: '强度 (a.u.)',
      xUnit: 'px',
      yUnit: 'px',
      zUnit: 'a.u.',
      hasExplicitAxes: false,
      isDiverging: false,
      sourceName: isUniform ? 'Synthetic-Passivated-PL-Demo.raw' : 'Synthetic-Defect-PL-Demo.raw',
      sampleId: isUniform ? 'PA-PL-Demo' : 'CT-PL-Demo',
      sourceKind: '示例合成图像',
    };
  }

  /**
   * Generate deterministic synthetic 2D spectral maps (in-situ PL kinetics or TA dA map).
   */
  function generateSyntheticSpectralDemo(presetId) {
    const isTa = presetId === 'ta_map';
    const W = isTa ? 160 : 180;
    const H = isTa ? 180 : 200;
    const xAxis = new Float64Array(W);
    const yAxis = new Float64Array(H);
    const data = new Float32Array(W * H);
    const r = createRng(isTa ? 73019 : 51824);

    if (isTa) {
      for (let c = 0; c < W; c++) xAxis[c] = (c / (W - 1)) * 400; // 0 .. 400 ps
      for (let row = 0; row < H; row++) yAxis[row] = 500 + (row / (H - 1)) * 280; // 500 .. 780 nm
      for (let row = 0; row < H; row++) {
        const wl = yAxis[row];
        for (let c = 0; c < W; c++) {
          const t = xAxis[c];
          const irf = 0.5 * (1 + Math.tanh((t - 6) / 4));
          const cool = Math.exp(-t / 28);
          const gsbCenter = 686 - 11 * cool;
          const gsbSig = 15 + 6 * cool;
          const decayFast = 0.42 * Math.exp(-Math.max(0, t - 4) / 35);
          const decaySlow = 0.58 * Math.exp(-Math.max(0, t - 4) / 320);
          const env = irf * (decayFast + decaySlow);

          const gsb = -18.5 * env * Math.exp(-0.5 * Math.pow((wl - gsbCenter) / gsbSig, 2));
          const pia1 = 6.8 * irf * (0.55 * Math.exp(-t / 55) + 0.45 * Math.exp(-t / 420)) *
            Math.exp(-0.5 * Math.pow((wl - 580) / 22, 2));
          const pia2 = 4.4 * irf * Math.exp(-t / 240) * Math.exp(-0.5 * Math.pow((wl - 742) / 19, 2));
          const noise = (r() + r() - 1) * 0.24;
          data[row * W + c] = gsb + pia1 + pia2 + noise;
        }
      }
    } else {
      for (let c = 0; c < W; c++) xAxis[c] = (c / (W - 1)) * 180; // 0 .. 180 s
      for (let row = 0; row < H; row++) yAxis[row] = 580 + (row / (H - 1)) * 200; // 580 .. 780 nm
      for (let row = 0; row < H; row++) {
        const wl = yAxis[row];
        for (let c = 0; c < W; c++) {
          const t = xAxis[c];
          const nuc = 1 / (1 + Math.exp(-(t - 42) / 7.5));
          const pre = Math.exp(-Math.pow((t - 18) / 16, 2)) * (1 - 0.65 * nuc);
          const peakWl = 662 + 28 * nuc + 2.2 * Math.sin(t * 0.04) * nuc;
          const sigma = 18 - 6 * nuc; // FWHM narrows ~42 nm -> ~28 nm
          const amp = 140 + 2350 * nuc * (1 - 0.06 * Math.max(0, t - 110) / 70);
          const preBand = 380 * pre * Math.exp(-0.5 * Math.pow((wl - 640) / 21, 2));
          const mainBand = amp * Math.exp(-0.5 * Math.pow((wl - peakWl) / sigma, 2));
          const bg = 26 + 4 * Math.exp(-Math.pow((wl - 710) / 55, 2));
          const noise = (r() + r() - 1) * 18;
          data[row * W + c] = Math.max(0, bg + preBand + mainBand + noise);
        }
      }
    }

    let min = Infinity, max = -Infinity;
    for (let i = 0; i < data.length; i++) {
      if (data[i] < min) min = data[i];
      if (data[i] > max) max = data[i];
    }

    return {
      width: W,
      height: H,
      data,
      min,
      max,
      xAxis,
      yAxis,
      xLabel: isTa ? '延迟时间 (ps)' : '时间 (s)',
      yLabel: isTa ? '探测波长 (nm)' : '波长 (nm)',
      zLabel: isTa ? 'ΔA (mOD)' : 'PL 强度 (a.u.)',
      xUnit: isTa ? 'ps' : 's',
      yUnit: 'nm',
      zUnit: isTa ? 'mOD' : 'a.u.',
      hasExplicitAxes: true,
      isDiverging: isTa,
      sourceName: isTa ? 'Synthetic-TA-PumpProbe-2D.csv' : 'Synthetic-InSitu-PL-2D.csv',
      sampleId: isTa ? 'TA-PumpProbe-Demo' : 'InSitu-PL-Demo',
      sourceKind: isTa ? '2D 瞬态吸收示例' : '2D 原位光谱示例',
    };
  }

  /* ---------- 2D Numeric / Spectral Matrix Parser ---------- */
  const STRICT_NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

  function splitMatrixTokens(line) {
    const trimmed = line.trim();
    if (!trimmed) return [];
    if (trimmed.includes('\t')) return trimmed.split('\t').map((s) => s.trim());
    if (trimmed.includes(',')) return trimmed.split(',').map((s) => s.trim());
    if (trimmed.includes(';')) return trimmed.split(';').map((s) => s.trim());
    return trimmed.split(/\s+/);
  }

  function parseAxisToken(tok) {
    const s = String(tok || '').trim();
    if (!s) return null;
    if (STRICT_NUM.test(s)) return { value: Number(s), unit: '' };
    const m = s.match(/^(?:[a-zA-Z\u0370-\u03ff_]+\s*[=:]\s*)?([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(nm|um|μm|mm|cm-1|ev|mev|ps|fs|ns|ms|us|min|hr|h|s|k|c|°|deg|au|a\.u\.|mod|od)?$/i);
    if (!m) return null;
    const val = Number(m[1]);
    return isFinite(val) ? { value: val, unit: (m[2] || '').toLowerCase() } : null;
  }

  function isMonotonicStrict(arr) {
    if (!arr || arr.length < 4) return false;
    let inc = 0, dec = 0, eq = 0;
    for (let i = 1; i < arr.length; i++) {
      const a = arr[i - 1], b = arr[i];
      if (!isFinite(a) || !isFinite(b)) return false;
      const d = b - a;
      if (d > 1e-12) inc++;
      else if (d < -1e-12) dec++;
      else eq++;
    }
    const steps = arr.length - 1;
    const dominant = Math.max(inc, dec);
    return dominant >= Math.ceil(steps * 0.95) && eq <= 1 && Math.abs(arr[arr.length - 1] - arr[0]) > 1e-9;
  }

  function inferAxisLabelFromText(txt, axisVec, fallbackName) {
    const raw = String(txt || '').trim();
    const clean = raw.replace(/\s+/g, ' ');
    if (clean) {
      if (/wave|wl|λ|波长/i.test(clean)) return { label: clean.includes('(') ? clean : `${clean} (nm)`, unit: 'nm' };
      if (/delay|延迟/i.test(clean)) {
        const u = /fs/i.test(clean) ? 'fs' : /ns/i.test(clean) ? 'ns' : 'ps';
        return { label: clean.includes('(') ? clean : `${clean} (${u})`, unit: u };
      }
      if (/time|时间|sec|min|hr/i.test(clean)) {
        const u = /min/i.test(clean) ? 'min' : /ms/i.test(clean) ? 'ms' : /ps/i.test(clean) ? 'ps' : /ns/i.test(clean) ? 'ns' : 's';
        return { label: clean.includes('(') ? clean : `${clean} (${u})`, unit: u };
      }
      if (/energy|ev|能量/i.test(clean)) return { label: clean.includes('(') ? clean : `${clean} (eV)`, unit: 'eV' };
      if (/raman|wavenumber|cm-?1|波数/i.test(clean)) return { label: clean.includes('(') ? clean : `${clean} (cm⁻¹)`, unit: 'cm⁻¹' };
      if (/temp|温度|\bk\b/i.test(clean)) return { label: clean, unit: 'K' };
      if (/2theta|2θ|angle/i.test(clean)) return { label: clean.includes('(') ? clean : `${clean} (°)`, unit: '°' };
      if (/\bq\b|qxy|qz/i.test(clean)) return { label: clean.includes('(') ? clean : `${clean} (Å⁻¹)`, unit: 'Å⁻¹' };
      if (/^(x|y)$/i.test(clean) === false && clean.length <= 28) return { label: clean, unit: '' };
    }
    if (axisVec && axisVec.length >= 4) {
      const a0 = Math.min(axisVec[0], axisVec[axisVec.length - 1]);
      const a1 = Math.max(axisVec[0], axisVec[axisVec.length - 1]);
      if (a0 >= 220 && a1 <= 1500 && a1 - a0 >= 25) return { label: '波长 (nm)', unit: 'nm' };
      if (a0 >= 0.8 && a1 <= 4.5 && a1 - a0 >= 0.2) return { label: '能量 (eV)', unit: 'eV' };
    }
    return { label: fallbackName, unit: '' };
  }

  function inferSpectralMeta(xAxis, yAxis, data, cornerText, headerTokens, fileName) {
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < data.length; i++) {
      if (data[i] < min) min = data[i];
      if (data[i] > max) max = data[i];
    }
    const isDiverging = min < -0.15 * Math.max(1e-9, max) && max > 0;

    let xHint = '';
    if (headerTokens && headerTokens.length >= 2) {
      const parsedTail = headerTokens.slice(1).map((t) => parseAxisToken(t));
      const unitFound = parsedTail.find((p) => p && p.unit);
      if (unitFound) xHint = unitFound.unit === 's' ? '时间 (s)' : `X (${unitFound.unit})`;
      else if (parsedTail.every((p) => !p)) xHint = '光谱序列';
    }
    if (!xHint && /ta|pump|transient/i.test(fileName || '')) xHint = '延迟时间 (ps)';
    if (!xHint && /pl|insitu|time/i.test(fileName || '')) xHint = '时间 (s)';

    const xMeta = inferAxisLabelFromText(xHint, xAxis, 'X 轴');
    const yMeta = inferAxisLabelFromText(cornerText, yAxis, 'Y 轴');
    if (isDiverging) {
      const xSpan = Math.abs(xAxis[xAxis.length - 1] - xAxis[0]);
      const ySpan = Math.abs(yAxis[yAxis.length - 1] - yAxis[0]);
      const xMinV = Math.min(xAxis[0], xAxis[xAxis.length - 1]);
      const yMinV = Math.min(yAxis[0], yAxis[yAxis.length - 1]);
      if (yMeta.unit === 'nm' && xMeta.label === 'X 轴' && xSpan >= 20 && xMinV >= -500) {
        xMeta.label = '延迟时间 (ps)';
        xMeta.unit = 'ps';
      } else if (xMeta.unit === 'nm' && yMeta.label === 'Y 轴' && ySpan >= 20 && yMinV >= -500) {
        yMeta.label = '延迟时间 (ps)';
        yMeta.unit = 'ps';
      }
    }
    const zLabel = isDiverging ? 'ΔA (mOD)' : /abs|od/i.test(fileName || '') ? '吸光度 (OD)' : '强度 (a.u.)';
    const zUnit = isDiverging ? 'mOD' : /abs|od/i.test(fileName || '') ? 'OD' : 'a.u.';

    return {
      min,
      max,
      xLabel: xMeta.label,
      xUnit: xMeta.unit,
      yLabel: yMeta.label,
      yUnit: yMeta.unit,
      zLabel,
      zUnit,
      isDiverging,
    };
  }

  function parseMatrixText(text, fileName) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    if (!clean.trim()) throw new Error('矩阵文件内容为空');
    const lines = clean.split(/\r?\n/);
    const blocks = [];
    let current = null;
    let lastNonNumericTokens = null;

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i].trim();
      if (!rawLine || rawLine.startsWith('#') || rawLine.startsWith('//') || rawLine.startsWith('%') || rawLine.startsWith(';')) {
        continue;
      }

      const parts = splitMatrixTokens(rawLine);
      while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
      if (parts.length < 3) {
        if (current && current.rows.length) { blocks.push(current); current = null; }
        lastNonNumericTokens = null;
        continue;
      }

      const nums = [];
      let numCount = 0;
      let valid = true;
      for (let k = 0; k < parts.length; k++) {
        const tok = parts[k];
        if (STRICT_NUM.test(tok)) {
          nums.push(Number(tok));
          numCount++;
        } else if (/^(nan|na|null|--)$/i.test(tok)) {
          nums.push(NaN);
        } else {
          valid = false;
          break;
        }
      }

      if (valid && numCount >= 2 && nums.length >= 3) {
        if (!current) {
          current = { header: lastNonNumericTokens, rows: [] };
        }
        current.rows.push(nums);
        lastNonNumericTokens = null;
      } else {
        if (current && current.rows.length) {
          blocks.push(current);
          current = null;
        }
        lastNonNumericTokens = parts.length >= 3 ? parts : null;
      }
    }
    if (current && current.rows.length) blocks.push(current);

    if (!blocks.length) throw new Error('未检测到有效的二维强度矩阵（至少 4×4 数值网格或 3 列 XYZ 网格）');

    // Pick longest numeric block
    blocks.sort((a, b) => b.rows.length - a.rows.length);
    const best = blocks[0];
    const rows = best.rows;

    const lenCounts = new Map();
    rows.forEach((r) => lenCounts.set(r.length, (lenCounts.get(r.length) || 0) + 1));
    let width = rows[0].length, bestCnt = 0;
    lenCounts.forEach((cnt, len) => {
      if (cnt > bestCnt) { bestCnt = cnt; width = len; }
    });
    const gridRows = rows.filter((r) => r.length === width);

    // Format 1: 3-column XYZ triplet grid (X, Y, Z)
    if (width === 3) {
      if (gridRows.length < 16) throw new Error('有效矩阵行列尺寸不足（XYZ 三元组至少 16 行）');
      const xSet = new Set();
      const ySet = new Set();
      let zSum = 0, zCnt = 0;
      gridRows.forEach(([x, y, z]) => {
        if (isFinite(x) && isFinite(y)) {
          xSet.add(x);
          ySet.add(y);
          if (isFinite(z)) { zSum += z; zCnt++; }
        }
      });
      const ux = Array.from(xSet).sort((a, b) => a - b);
      const uy = Array.from(ySet).sort((a, b) => a - b);
      if (ux.length < 4 || uy.length < 4 || ux.length * uy.length > gridRows.length * 1.5) {
        throw new Error('3 列数据未能构成规整的二维 (X, Y, Z) 网格');
      }
      const xMap = new Map(ux.map((v, i) => [v, i]));
      const yMap = new Map(uy.map((v, i) => [v, i]));
      const W = ux.length, H = uy.length;
      const fallback = zCnt > 0 ? zSum / zCnt : 0;
      const data = new Float32Array(W * H);
      data.fill(fallback);
      gridRows.forEach(([x, y, z]) => {
        const xi = xMap.get(x);
        const yi = yMap.get(y);
        if (xi != null && yi != null && isFinite(z)) {
          data[yi * W + xi] = z;
        }
      });

      const hdr = best.header && best.header.length >= 3 ? best.header : [];
      const xMeta = inferAxisLabelFromText(hdr[0], ux, 'X 轴');
      const yMeta = inferAxisLabelFromText(hdr[1], uy, 'Y 轴');
      const zName = hdr[2] ? hdr[2].trim() : '';
      let min = Infinity, max = -Infinity;
      for (let i = 0; i < data.length; i++) {
        if (data[i] < min) min = data[i];
        if (data[i] > max) max = data[i];
      }
      const isDiverging = min < -0.15 * Math.max(1e-9, max) && max > 0;
      return {
        width: W,
        height: H,
        data,
        min,
        max,
        xAxis: Float64Array.from(ux),
        yAxis: Float64Array.from(uy),
        xLabel: xMeta.label,
        yLabel: yMeta.label,
        zLabel: zName || (isDiverging ? 'ΔA (mOD)' : '强度 (a.u.)'),
        xUnit: xMeta.unit,
        yUnit: yMeta.unit,
        zUnit: isDiverging ? 'mOD' : 'a.u.',
        hasExplicitAxes: true,
        isDiverging,
        sourceName: fileName || 'xyz-grid.csv',
        sampleId: (fileName || 'Sample').replace(/\.[^.]+$/, ''),
        sourceKind: '2D XYZ 光谱网格',
      };
    }

    if (width < 4 || gridRows.length < 4) throw new Error('有效矩阵行列尺寸不足（至少 4×4 数值网格）');

    // Format 2 & 3: Labeled 2D matrix (header row +/or monotonic Y column)
    let xAxisArr = null;
    let yAxisArr = null;
    let dataStartRow = 0;
    let dataStartCol = 0;
    let cornerText = '';
    let hasExplicitAxes = false;

    const hdr = best.header;
    const hdrMatchesWidth = hdr && (hdr.length === width || hdr.length === width - 1);
    const col0All = gridRows.map((r) => r[0]);
    const midColIdx = Math.max(1, Math.floor(width / 2));
    const midRowIdx = Math.max(1, Math.floor(gridRows.length / 2));

    if (hdrMatchesWidth && width >= 5 && gridRows.length >= 4) {
      const tailTokens = hdr.length === width ? hdr.slice(1) : hdr;
      cornerText = hdr.length === width ? hdr[0] : '';
      const parsedTail = tailTokens.map((t) => parseAxisToken(t));
      const allTailParsed = parsedTail.every((p) => p !== null);
      const tailVals = allTailParsed ? parsedTail.map((p) => p.value) : null;

      if (allTailParsed && isMonotonicStrict(tailVals) && isMonotonicStrict(col0All)) {
        xAxisArr = Float64Array.from(tailVals);
        yAxisArr = Float64Array.from(col0All);
        dataStartCol = 1;
        dataStartRow = 0;
        hasExplicitAxes = true;
      } else if (isMonotonicStrict(col0All)) {
        const midColAll = gridRows.map((r) => r[midColIdx]);
        if (!isMonotonicStrict(midColAll)) {
          xAxisArr = Float64Array.from({ length: width - 1 }, (_, idx) => idx);
          yAxisArr = Float64Array.from(col0All);
          dataStartCol = 1;
          dataStartRow = 0;
          hasExplicitAxes = true;
        }
      }
    } else if (width >= 5 && gridRows.length >= 5) {
      // Unlabeled numeric header row 0 + col 0
      const row0Tail = gridRows[0].slice(1);
      const col0Tail = gridRows.slice(1).map((r) => r[0]);
      const midRowTail = gridRows[midRowIdx].slice(1);
      const midColTail = gridRows.slice(1).map((r) => r[midColIdx]);
      if (isMonotonicStrict(row0Tail) && isMonotonicStrict(col0Tail) &&
          (!isMonotonicStrict(midRowTail) || !isMonotonicStrict(midColTail))) {
        xAxisArr = Float64Array.from(row0Tail);
        yAxisArr = Float64Array.from(col0Tail);
        dataStartRow = 1;
        dataStartCol = 1;
        hasExplicitAxes = true;
      }
    }

    const W = width - dataStartCol;
    const H = gridRows.length - dataStartRow;
    if (W < 4 || H < 4) throw new Error('有效数据主体行列尺寸不足');

    const data = new Float32Array(W * H);
    let sum = 0, cnt = 0;
    for (let y = 0; y < H; y++) {
      const srcRow = gridRows[y + dataStartRow];
      for (let x = 0; x < W; x++) {
        const v = srcRow[x + dataStartCol];
        if (isFinite(v)) { sum += v; cnt++; }
      }
    }
    const fallback = cnt > 0 ? sum / cnt : 0;
    for (let y = 0; y < H; y++) {
      const srcRow = gridRows[y + dataStartRow];
      const off = y * W;
      for (let x = 0; x < W; x++) {
        const raw = srcRow[x + dataStartCol];
        data[off + x] = isFinite(raw) ? raw : fallback;
      }
    }

    if (!xAxisArr || !yAxisArr) {
      const def = defaultAxes(W, H);
      xAxisArr = def.xAxis;
      yAxisArr = def.yAxis;
    }

    const meta = inferSpectralMeta(xAxisArr, yAxisArr, data, cornerText, hdr, fileName);

    return {
      width: W,
      height: H,
      data,
      min: meta.min,
      max: meta.max,
      xAxis: xAxisArr,
      yAxis: yAxisArr,
      xLabel: meta.xLabel,
      yLabel: meta.yLabel,
      zLabel: meta.zLabel,
      xUnit: meta.xUnit,
      yUnit: meta.yUnit,
      zUnit: meta.zUnit,
      hasExplicitAxes,
      isDiverging: meta.isDiverging,
      sourceName: fileName || 'matrix.csv',
      sampleId: (fileName || 'Sample').replace(/\.[^.]+$/, ''),
      sourceKind: hasExplicitAxes ? '2D 光谱矩阵 (含坐标轴)' : '2D 数值矩阵',
    };
  }

  /* ---------- Matrix Resampling & Transpose ---------- */
  function resampleAxis(axis, srcLen, dstLen) {
    if (!axis || axis.length !== srcLen) return Float64Array.from({ length: dstLen }, (_, i) => i);
    const out = new Float64Array(dstLen);
    const ratio = srcLen / dstLen;
    for (let i = 0; i < dstLen; i++) {
      const s0 = Math.floor(i * ratio);
      const s1 = Math.min(srcLen, Math.max(s0 + 1, Math.floor((i + 1) * ratio)));
      let sum = 0, c = 0;
      for (let s = s0; s < s1; s++) { sum += axis[s]; c++; }
      out[i] = c > 0 ? sum / c : axis[Math.min(srcLen - 1, s0)];
    }
    return out;
  }

  function downsampleMatrix(mat, maxDim) {
    const limit = maxDim || MAX_WORK_DIM;
    if (Math.max(mat.width, mat.height) <= limit) return mat;
    const scale = limit / Math.max(mat.width, mat.height);
    const nw = Math.max(16, Math.round(mat.width * scale));
    const nh = Math.max(16, Math.round(mat.height * scale));
    const out = new Float32Array(nw * nh);
    const rx = mat.width / nw;
    const ry = mat.height / nh;
    let min = Infinity, max = -Infinity;
    for (let y = 0; y < nh; y++) {
      const sy0 = Math.floor(y * ry);
      const sy1 = Math.min(mat.height, Math.max(sy0 + 1, Math.floor((y + 1) * ry)));
      for (let x = 0; x < nw; x++) {
        const sx0 = Math.floor(x * rx);
        const sx1 = Math.min(mat.width, Math.max(sx0 + 1, Math.floor((x + 1) * rx)));
        let sum = 0, c = 0;
        for (let yy = sy0; yy < sy1; yy++) {
          const rowOff = yy * mat.width;
          for (let xx = sx0; xx < sx1; xx++) {
            sum += mat.data[rowOff + xx];
            c++;
          }
        }
        const v = c > 0 ? sum / c : 0;
        out[y * nw + x] = v;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    return Object.assign({}, mat, {
      width: nw,
      height: nh,
      origWidth: mat.width,
      origHeight: mat.height,
      data: out,
      xAxis: resampleAxis(mat.xAxis, mat.width, nw),
      yAxis: resampleAxis(mat.yAxis, mat.height, nh),
      min,
      max,
    });
  }

  function transposeMatrix(mat) {
    const W = mat.width, H = mat.height;
    const out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      const off = y * W;
      for (let x = 0; x < W; x++) {
        out[x * H + y] = mat.data[off + x];
      }
    }
    const def = defaultAxes(W, H);
    return Object.assign({}, mat, {
      width: H,
      height: W,
      data: out,
      xAxis: mat.yAxis ? Float64Array.from(mat.yAxis) : def.yAxis,
      yAxis: mat.xAxis ? Float64Array.from(mat.xAxis) : def.xAxis,
      xLabel: mat.yLabel || 'X 轴',
      yLabel: mat.xLabel || 'Y 轴',
      xUnit: mat.yUnit || '',
      yUnit: mat.xUnit || '',
    });
  }

  /* ---------- ROI Clamping & Auto Black-Bar Removal ---------- */
  function clampRoi(W, H, box) {
    const minW = Math.min(W, 4), minH = Math.min(H, 4);
    let x0 = Math.round(Number(box.x0));
    let y0 = Math.round(Number(box.y0));
    let x1 = Math.round(Number(box.x1));
    let y1 = Math.round(Number(box.y1));
    if (!isFinite(x0) || !isFinite(y0) || !isFinite(x1) || !isFinite(y1)) {
      return { x0: 0, y0: 0, x1: W, y1: H };
    }
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (y0 > y1) [y0, y1] = [y1, y0];
    x0 = Math.max(0, Math.min(W - minW, x0));
    y0 = Math.max(0, Math.min(H - minH, y0));
    x1 = Math.max(x0 + minW, Math.min(W, x1));
    y1 = Math.max(y0 + minH, Math.min(H, y1));
    return { x0, y0, x1, y1 };
  }

  function sampleSortedRoi(data, width, height, roi) {
    const rw = roi.x1 - roi.x0;
    const rh = roi.y1 - roi.y0;
    const roiTotal = rw * rh;
    if (roiTotal <= 0) return [0];
    const targetSamples = Math.min(roiTotal, 65536);
    const step = Math.max(1, Math.floor(roiTotal / targetSamples));
    const arr = [];
    let idx = 0;
    for (let y = roi.y0; y < roi.y1; y++) {
      const off = y * width;
      for (let x = roi.x0; x < roi.x1; x++) {
        if (idx % step === 0) arr.push(data[off + x]);
        idx++;
      }
    }
    arr.sort((a, b) => a - b);
    return arr;
  }

  function quantileSorted(sorted, q) {
    if (!sorted.length) return 0;
    const pos = Math.max(0, Math.min(sorted.length - 1, (sorted.length - 1) * q));
    const lo = Math.floor(pos);
    const hi = Math.min(sorted.length - 1, lo + 1);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }

  /**
   * Automatically detect black borders / dark SEM & instrument info bars.
   */
  function detectBlackBarRoi(mat, opts) {
    opts = opts || {};
    if (!mat || !mat.data || mat.width < 16 || mat.height < 16) {
      const w = mat ? mat.width || 0 : 0;
      const h = mat ? mat.height || 0 : 0;
      return { x0: 0, y0: 0, x1: w, y1: h, top: 0, bottom: 0, left: 0, right: 0, trimmed: false, reason: '' };
    }
    const W = mat.width, H = mat.height, data = mat.data;
    const sorted = sampleSortedRoi(data, W, H, { x0: 0, y0: 0, x1: W, y1: H });
    const p02 = quantileSorted(sorted, 0.02);
    const p98 = quantileSorted(sorted, 0.98);
    const dyn = p98 - p02;
    if (!isFinite(dyn) || dyn < 1e-6) {
      return { x0: 0, y0: 0, x1: W, y1: H, top: 0, bottom: 0, left: 0, right: 0, trimmed: false, reason: '' };
    }

    const darkThresh = p02 + Math.min(0.14 * dyn, Math.max(0.06 * dyn, p98 > 100 ? 14 : 0.08 * dyn));
    const maxGap = 3;

    const evalLine = (samples) => {
      const n = samples.length;
      if (!n) return { darkFrac: 0, median: Infinity, std: Infinity };
      let darkCnt = 0, sum = 0;
      for (let i = 0; i < n; i++) {
        const v = samples[i];
        if (v <= darkThresh) darkCnt++;
        sum += v;
      }
      const mean = sum / n;
      let sq = 0;
      for (let i = 0; i < n; i++) {
        const d = samples[i] - mean;
        sq += d * d;
      }
      samples.sort((a, b) => a - b);
      return {
        darkFrac: darkCnt / n,
        median: samples[n >> 1],
        std: Math.sqrt(sq / n),
      };
    };

    const rowStep = Math.max(1, Math.floor(W / 256));
    const evalRow = (y) => {
      const arr = [];
      const off = y * W;
      for (let x = 0; x < W; x += rowStep) arr.push(data[off + x]);
      return evalLine(arr);
    };

    const scanEdge = (maxScan, idxAt, evalFn, minDarkFrac) => {
      let confirmedTrim = 0;
      let inGap = false;
      let gapLen = 0;
      let gapDividers = 0;
      let darkRunAfterGap = 0;

      for (let k = 0; k < maxScan; k++) {
        const st = evalFn(idxAt(k));
        const isBar = st.darkFrac >= minDarkFrac && st.median <= darkThresh;
        const isDiv = st.std < 0.08 * dyn;

        if (isBar) {
          if (!inGap) {
            confirmedTrim++;
          } else {
            darkRunAfterGap++;
            if (darkRunAfterGap >= 4) {
              confirmedTrim += gapLen + darkRunAfterGap;
              inGap = false;
              gapLen = 0;
              gapDividers = 0;
              darkRunAfterGap = 0;
            }
          }
        } else {
          if (confirmedTrim === 0) break;
          if (inGap && darkRunAfterGap > 0) break;
          if (!inGap) {
            inGap = true;
            gapLen = 1;
            gapDividers = isDiv ? 1 : 0;
          } else {
            gapLen++;
            if (gapDividers === gapLen - 1 && isDiv) gapDividers++;
          }
          if (gapLen > maxGap) break;
        }
      }

      if (confirmedTrim >= 6 && darkRunAfterGap === 0 && gapDividers > 0 && gapDividers <= 2) {
        confirmedTrim += gapDividers;
      }
      return confirmedTrim >= 3 ? confirmedTrim : 0;
    };

    const maxScanY = Math.floor(H * 0.40);
    let top = scanEdge(maxScanY, (k) => k, evalRow, 0.72);
    let bottom = scanEdge(maxScanY, (k) => H - 1 - k, evalRow, 0.72);

    const insetY = Math.min(2, Math.floor(H * 0.004));
    if (top >= 3) top += insetY;
    if (bottom >= 3) bottom += insetY;

    if (H - top - bottom < Math.max(16, Math.round(H * 0.25))) {
      top = 0;
      bottom = 0;
    }

    const yStart = top;
    const yEnd = H - bottom;
    const colSpan = Math.max(1, yEnd - yStart);
    const colStep = Math.max(1, Math.floor(colSpan / 256));
    const evalCol = (x) => {
      const arr = [];
      for (let y = yStart; y < yEnd; y += colStep) arr.push(data[y * W + x]);
      return evalLine(arr);
    };

    const maxScanX = Math.floor(W * 0.40);
    let left = scanEdge(maxScanX, (k) => k, evalCol, 0.80);
    let right = scanEdge(maxScanX, (k) => W - 1 - k, evalCol, 0.80);

    const insetX = Math.min(2, Math.floor(W * 0.004));
    if (left >= 3) left += insetX;
    if (right >= 3) right += insetX;

    if (W - left - right < Math.max(16, Math.round(W * 0.25))) {
      left = 0;
      right = 0;
    }

    const trimmed = top >= 3 || bottom >= 3 || left >= 3 || right >= 3;
    const parts = [];
    if (top >= 3) parts.push(`顶 ${top} px`);
    if (bottom >= 3) parts.push(`底 ${bottom} px`);
    if (left >= 3) parts.push(`左 ${left} px`);
    if (right >= 3) parts.push(`右 ${right} px`);

    return {
      x0: left,
      y0: top,
      x1: W - right,
      y1: H - bottom,
      top,
      bottom,
      left,
      right,
      trimmed,
      reason: parts.join(' · '),
    };
  }

  /* ---------- Defect Analysis Core ---------- */
  function computeOtsuThreshold(data, width, height, roi, dMin, dMax) {
    const span = Math.max(1e-9, dMax - dMin);
    const BINS = 256;
    const hist = new Int32Array(BINS);
    let total = 0;
    for (let y = roi.y0; y < roi.y1; y++) {
      const off = y * width;
      for (let x = roi.x0; x < roi.x1; x++) {
        const b = Math.max(0, Math.min(BINS - 1, Math.floor(((data[off + x] - dMin) / span) * (BINS - 1))));
        hist[b]++;
        total++;
      }
    }
    if (!total) return (dMin + dMax) * 0.5;
    let sum = 0;
    for (let i = 0; i < BINS; i++) sum += i * hist[i];
    let sumB = 0, wB = 0, maxVar = -1, bestBin = 127;
    for (let t = 0; t < BINS; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = total - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > maxVar) {
        maxVar = between;
        bestBin = t;
      }
    }
    return dMin + (bestBin / (BINS - 1)) * span;
  }

  function gradeResult(defectPct, uniformity) {
    if (defectPct < 1.0 && uniformity >= 85) return { grade: 'Grade A (PASS)', code: 'A', tone: 'pass' };
    if (defectPct < 3.0 && uniformity >= 75) return { grade: 'Grade B (PASS)', code: 'B', tone: 'pass' };
    if (defectPct < 8.0) return { grade: 'Grade C (WARN)', code: 'C', tone: 'warn' };
    return { grade: 'NG (需排查)', code: 'NG', tone: 'ng' };
  }

  function analyzeMatrix(mat, cfg) {
    cfg = cfg || {};
    const W = mat.width, H = mat.height, data = mat.data;
    const totalPx = W * H;

    let roi;
    let roiSource = 'margin';
    if (cfg.customRoi) {
      roi = clampRoi(W, H, cfg.customRoi);
      roiSource = cfg.roiSource || 'custom';
    } else {
      const marginPct = Math.max(0, Math.min(15, Number(cfg.roiMarginPct) || 0));
      const padX = Math.floor((W * marginPct) / 100);
      const padY = Math.floor((H * marginPct) / 100);
      roi = clampRoi(W, H, { x0: padX, y0: padY, x1: W - padX, y1: H - padY });
    }
    const roiWidth = roi.x1 - roi.x0;
    const roiHeight = roi.y1 - roi.y0;
    const roiPx = roiWidth * roiHeight;

    const sorted = sampleSortedRoi(data, W, H, roi);
    const pLowPct = Math.max(0, Math.min(45, cfg.pMin != null ? Number(cfg.pMin) : 1)) / 100;
    const pHighPct = Math.max(55, Math.min(100, cfg.pMax != null ? Number(cfg.pMax) : 99.5)) / 100;
    const vLow = quantileSorted(sorted, pLowPct);
    const vHigh = Math.max(vLow + 1e-6, quantileSorted(sorted, pHighPct));
    const p5 = quantileSorted(sorted, 0.05);
    const p50 = quantileSorted(sorted, 0.50);
    const p95 = quantileSorted(sorted, 0.95);

    let sum = 0, roiMin = Infinity, roiMax = -Infinity;
    for (let y = roi.y0; y < roi.y1; y++) {
      const off = y * W;
      for (let x = roi.x0; x < roi.x1; x++) {
        const v = data[off + x];
        sum += v;
        if (v < roiMin) roiMin = v;
        if (v > roiMax) roiMax = v;
      }
    }
    if (!isFinite(roiMin) || !isFinite(roiMax)) { roiMin = mat.min; roiMax = mat.max; }
    const roiSpan = Math.max(1e-6, roiMax - roiMin);
    const mean = sum / Math.max(1, roiPx);

    let sqSum = 0;
    for (let y = roi.y0; y < roi.y1; y++) {
      const off = y * W;
      for (let x = roi.x0; x < roi.x1; x++) {
        const d = data[off + x] - mean;
        sqSum += d * d;
      }
    }
    const std = Math.sqrt(sqSum / Math.max(1, roiPx));

    const polarity = cfg.polarity === 'bright' ? 'bright' : 'dark';
    const threshMode = cfg.threshMode || 'sigma';
    const kSigma = Math.max(0.3, Math.min(5.0, Number(cfg.kSigma) || 1.8));
    let threshold;
    if (threshMode === 'otsu') {
      threshold = computeOtsuThreshold(data, W, H, roi, roiMin, roiMax);
    } else if (threshMode === 'manual') {
      const normT = Math.max(0, Math.min(100, cfg.manualPct != null ? Number(cfg.manualPct) : 45)) / 100;
      threshold = roiMin + normT * roiSpan;
    } else {
      threshold = polarity === 'bright' ? (mean + kSigma * std) : (mean - kSigma * std);
      threshold = Math.max(roiMin, Math.min(roiMax, threshold));
    }

    const rawMask = new Uint8Array(totalPx);
    for (let y = roi.y0; y < roi.y1; y++) {
      const off = y * W;
      for (let x = roi.x0; x < roi.x1; x++) {
        const v = data[off + x];
        rawMask[off + x] = (polarity === 'bright' ? v >= threshold : v <= threshold) ? 1 : 0;
      }
    }

    const visited = new Uint8Array(totalPx);
    const labelMap = new Int32Array(totalPx);
    const queue = new Int32Array(totalPx);
    const minPixels = Math.max(1, Math.round(Number(cfg.minPixels) || 9));
    const dx = [-1, 0, 1, -1, 1, -1, 0, 1];
    const dy = [-1, -1, -1, 0, 0, 1, 1, 1];

    const rawComps = [];
    for (let y = roi.y0; y < roi.y1; y++) {
      for (let x = roi.x0; x < roi.x1; x++) {
        const startIdx = y * W + x;
        if (!rawMask[startIdx] || visited[startIdx]) continue;
        let head = 0, tail = 0;
        queue[tail++] = startIdx;
        visited[startIdx] = 1;

        let pixels = 0, sumX = 0, sumY = 0, sumVal = 0;
        let minX = x, maxX = x, minY = y, maxY = y;
        const compPixels = [];

        while (head < tail) {
          const cur = queue[head++];
          const cy = Math.floor(cur / W);
          const cx = cur - cy * W;
          pixels++;
          sumX += cx;
          sumY += cy;
          sumVal += data[cur];
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;
          compPixels.push(cur);

          for (let dir = 0; dir < 8; dir++) {
            const nx = cx + dx[dir];
            const ny = cy + dy[dir];
            if (nx < roi.x0 || nx >= roi.x1 || ny < roi.y0 || ny >= roi.y1) continue;
            const nIdx = ny * W + nx;
            if (rawMask[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1;
              queue[tail++] = nIdx;
            }
          }
        }

        if (pixels >= minPixels) {
          rawComps.push({
            pixels,
            cx: sumX / pixels,
            cy: sumY / pixels,
            bbox: [minX, minY, maxX, maxY],
            meanIntensity: sumVal / pixels,
            eqDiamPx: Math.sqrt((4 * pixels) / Math.PI),
            compPixels,
          });
        }
      }
    }

    rawComps.sort((a, b) => b.pixels - a.pixels);
    const physW = Number(cfg.physW), physH = Number(cfg.physH);
    const calibrated = physW >= 0.1 && physH >= 0.1 && Number.isFinite(physW * physH);
    const totalAreaMm2 = calibrated ? physW * physH : null;
    const pxAreaMm2 = calibrated ? totalAreaMm2 / Math.max(1, totalPx) : null;
    const roiAreaMm2 = calibrated ? roiPx * pxAreaMm2 : null;

    let defectPx = 0;
    const defects = rawComps.map((c, idx) => {
      const id = idx + 1;
      for (let i = 0; i < c.compPixels.length; i++) {
        labelMap[c.compPixels[i]] = id;
      }
      defectPx += c.pixels;
      const areaRatioPct = (c.pixels / Math.max(1, roiPx)) * 100;
      const areaMm2 = calibrated ? c.pixels * pxAreaMm2 : null;
      const eqDiamMm = calibrated ? Math.sqrt((4 * areaMm2) / Math.PI) : null;
      return {
        id,
        pixels: c.pixels,
        areaRatioPct,
        areaMm2,
        cx: c.cx,
        cy: c.cy,
        bbox: c.bbox,
        eqDiamPx: c.eqDiamPx,
        eqDiamMm,
        meanIntensity: c.meanIntensity,
      };
    });

    const defectRatio = defectPx / Math.max(1, roiPx);
    const defectPct = defectRatio * 100;
    const maxDefectPct = defects.length ? defects[0].areaRatioPct : 0;
    const maxDefectMm2 = defects.length ? defects[0].areaMm2 : 0;

    const denom = mean > 1e-6 && roiMin >= 0
      ? mean
      : Math.max(Math.abs(mean), (p95 - p5) * 0.5, 1e-6);
    const cv = std / denom;
    const cvPct = cv * 100;
    const uniformity = Math.max(0, Math.min(100, 100 * Math.max(0, 1 - cv) * Math.max(0, 1 - defectRatio)));
    const grade = gradeResult(defectPct, uniformity);

    const H_BINS = 48;
    const hist = new Array(H_BINS).fill(0);
    for (let y = roi.y0; y < roi.y1; y++) {
      const off = y * W;
      for (let x = roi.x0; x < roi.x1; x++) {
        const b = Math.max(0, Math.min(H_BINS - 1, Math.floor(((data[off + x] - roiMin) / roiSpan) * (H_BINS - 1))));
        hist[b]++;
      }
    }

    return {
      roi,
      roiSource,
      roiWidth,
      roiHeight,
      roiPx,
      roiMin,
      roiMax,
      calibrated, roiAreaMm2,
      totalPx,
      vLow,
      vHigh,
      p5,
      p50,
      p95,
      mean,
      std,
      cvPct,
      uniformity,
      threshold,
      thresholdNormPct: ((threshold - roiMin) / roiSpan) * 100,
      defectPx,
      defectPct,
      defectCount: defects.length,
      maxDefectPct,
      maxDefectMm2,
      pxAreaMm2,
      totalAreaMm2,
      grade,
      defects,
      labelMap,
      hist,
    };
  }

  /* ---------- 2D Spectral Heatmap Analysis Core ---------- */
  function estimateSliceFwhm(pts, peakIdx, baseline) {
    if (!pts || pts.length < 3 || peakIdx < 0 || peakIdx >= pts.length) return null;
    const peakY = pts[peakIdx][1];
    const half = baseline + (peakY - baseline) * 0.5;
    if (peakY <= baseline) return null;

    let leftX = null;
    for (let i = peakIdx; i > 0; i--) {
      if (pts[i - 1][1] <= half && pts[i][1] >= half) {
        const dy = pts[i][1] - pts[i - 1][1];
        const frac = Math.abs(dy) > 1e-12 ? (half - pts[i - 1][1]) / dy : 0;
        leftX = pts[i - 1][0] + frac * (pts[i][0] - pts[i - 1][0]);
        break;
      }
    }
    let rightX = null;
    for (let i = peakIdx; i < pts.length - 1; i++) {
      if (pts[i][1] >= half && pts[i + 1][1] <= half) {
        const dy = pts[i + 1][1] - pts[i][1];
        const frac = Math.abs(dy) > 1e-12 ? (half - pts[i][1]) / dy : 0;
        rightX = pts[i][0] + frac * (pts[i + 1][0] - pts[i][0]);
        break;
      }
    }
    return leftX != null && rightX != null ? Math.abs(rightX - leftX) : null;
  }

  function findIndexSpanForPhysicalRange(axis, minVal, maxVal) {
    const N = axis.length;
    if (N <= 1) return [0, N];
    const lo = Math.min(minVal, maxVal);
    const hi = Math.max(minVal, maxVal);
    let first = -1, last = -1;
    for (let i = 0; i < N; i++) {
      if (axis[i] >= lo - 1e-9 && axis[i] <= hi + 1e-9) {
        if (first === -1) first = i;
        last = i;
      }
    }
    if (first >= 0 && last - first >= 1) {
      return [first, last + 1];
    }
    const mid = (lo + hi) * 0.5;
    const fi = findFractionalIndex(axis, 0, N, mid);
    const minSpan = Math.min(N, 2);
    const start = Math.max(0, Math.min(N - minSpan, Math.floor(fi)));
    return [start, Math.min(N, start + minSpan)];
  }

  function analyzeSpectralMatrix(mat, cfg) {
    cfg = cfg || {};
    const W = mat.width, H = mat.height, data = mat.data;
    const xAxis = mat.xAxis && mat.xAxis.length === W ? mat.xAxis : defaultAxes(W, H).xAxis;
    const yAxis = mat.yAxis && mat.yAxis.length === H ? mat.yAxis : defaultAxes(W, H).yAxis;
    let roi = cfg.specRoi ? clampRoi(W, H, cfg.specRoi) : { x0: 0, y0: 0, x1: W, y1: H };

    const numOpt = (v) => (v !== '' && v != null && isFinite(Number(v)) ? Number(v) : null);
    const vx0 = numOpt(cfg.viewXMin);
    const vx1 = numOpt(cfg.viewXMax);
    const vy0 = numOpt(cfg.viewYMin);
    const vy1 = numOpt(cfg.viewYMax);
    const hasXView = vx0 !== null || vx1 !== null;
    const hasYView = vy0 !== null || vy1 !== null;

    const baseXMin = Math.min(xAxis[roi.x0], xAxis[roi.x1 - 1]);
    const baseXMax = Math.max(xAxis[roi.x0], xAxis[roi.x1 - 1]);
    const baseYMin = Math.min(yAxis[roi.y0], yAxis[roi.y1 - 1]);
    const baseYMax = Math.max(yAxis[roi.y0], yAxis[roi.y1 - 1]);

    let xPlotMin = vx0 !== null ? vx0 : baseXMin;
    let xPlotMax = vx1 !== null ? vx1 : baseXMax;
    if (xPlotMin > xPlotMax) [xPlotMin, xPlotMax] = [xPlotMax, xPlotMin];
    if (xPlotMax <= xPlotMin + 1e-9) xPlotMax = xPlotMin + 1e-6;

    let yPlotMin = vy0 !== null ? vy0 : baseYMin;
    let yPlotMax = vy1 !== null ? vy1 : baseYMax;
    if (yPlotMin > yPlotMax) [yPlotMin, yPlotMax] = [yPlotMax, yPlotMin];
    if (yPlotMax <= yPlotMin + 1e-9) yPlotMax = yPlotMin + 1e-6;

    if (hasXView) {
      const [sx0, sx1] = findIndexSpanForPhysicalRange(xAxis, xPlotMin, xPlotMax);
      roi.x0 = sx0;
      roi.x1 = sx1;
    }
    if (hasYView) {
      const [sy0, sy1] = findIndexSpanForPhysicalRange(yAxis, yPlotMin, yPlotMax);
      roi.y0 = sy0;
      roi.y1 = sy1;
    }
    roi = clampRoi(W, H, roi);
    const isCropped = hasXView || hasYView || Boolean(cfg.specRoi);

    let zMin = Infinity, zMax = -Infinity;
    let peakCol = roi.x0, peakRow = roi.y0, peakVal = -Infinity;
    let troughCol = roi.x0, troughRow = roi.y0, troughVal = Infinity;
    let posMin = Infinity;

    for (let r = roi.y0; r < roi.y1; r++) {
      const off = r * W;
      for (let c = roi.x0; c < roi.x1; c++) {
        const v = data[off + c];
        if (v < zMin) zMin = v;
        if (v > zMax) zMax = v;
        if (v > 0 && v < posMin) posMin = v;
        if (v > peakVal) { peakVal = v; peakCol = c; peakRow = r; }
        if (v < troughVal) { troughVal = v; troughCol = c; troughRow = r; }
      }
    }
    if (!isFinite(zMin) || !isFinite(zMax)) { zMin = 0; zMax = 1; }

    const sorted = sampleSortedRoi(data, W, H, roi);
    const pMinPct = Math.max(0, Math.min(40, cfg.pMin != null ? Number(cfg.pMin) : 0.5)) / 100;
    const pMaxPct = Math.max(60, Math.min(100, cfg.pMax != null ? Number(cfg.pMax) : 99.5)) / 100;
    let vLow = quantileSorted(sorted, pMinPct);
    let vHigh = Math.max(vLow + 1e-6, quantileSorted(sorted, pMaxPct));

    const symmetricZ = Boolean(cfg.symmetricZ);
    const zScale = !symmetricZ && cfg.zScale === 'log' ? 'log' : 'linear';
    let logFloor = null;
    if (zScale === 'log') {
      const maxAbs = Math.max(zMax, 1e-6);
      logFloor = isFinite(posMin) ? Math.max(posMin, maxAbs * 1e-4) : maxAbs * 1e-4;
      const posSorted = sorted.filter((v) => v > 0);
      if (posSorted.length) {
        vLow = Math.max(logFloor, quantileSorted(posSorted, pMinPct));
        vHigh = Math.max(vLow * 1.05, quantileSorted(posSorted, pMaxPct));
      } else {
        vLow = logFloor;
        vHigh = logFloor * 10;
      }
    } else {
      if (cfg.manualZMin != null && cfg.manualZMin !== '' && isFinite(Number(cfg.manualZMin))) {
        vLow = Number(cfg.manualZMin);
      }
      if (cfg.manualZMax != null && cfg.manualZMax !== '' && isFinite(Number(cfg.manualZMax))) {
        vHigh = Number(cfg.manualZMax);
      }
      if (vHigh <= vLow + 1e-9) vHigh = vLow + 1e-6;
      if (symmetricZ) {
        const absMax = Math.max(Math.abs(vLow), Math.abs(vHigh), 1e-6);
        vLow = -absMax;
        vHigh = absMax;
      }
    }

    const zeroAnchor = (Boolean(cfg.zeroAnchor) || symmetricZ) && zScale !== 'log' && vLow < 0 && vHigh > 0;

    // Track primary extremum (trough if negative GSB dominates in TA / diverging mode)
    const trackTrough = (symmetricZ || zeroAnchor || Boolean(mat.isDiverging)) && Math.abs(troughVal) > Math.abs(peakVal);
    const mainCol = trackTrough ? troughCol : peakCol;
    const mainRow = trackTrough ? troughRow : peakRow;
    const mainVal = trackTrough ? troughVal : peakVal;

    const pinCol = cfg.pin && isFinite(cfg.pin.col)
      ? Math.max(roi.x0, Math.min(roi.x1 - 1, Math.round(cfg.pin.col)))
      : mainCol;
    const pinRow = cfg.pin && isFinite(cfg.pin.row)
      ? Math.max(roi.y0, Math.min(roi.y1 - 1, Math.round(cfg.pin.row)))
      : mainRow;

    // Peak ridge trajectory across columns inside ROI
    const roiPeakMag = Math.max(Math.abs(peakVal), Math.abs(troughVal), 1e-9);
    const ridgeThresh = roiPeakMag * 0.10;
    const peakRidge = [];
    for (let c = roi.x0; c < roi.x1; c++) {
      let bestR = roi.y0;
      let bestScore = -Infinity;
      let bestVal = data[roi.y0 * W + c];
      for (let r = roi.y0; r < roi.y1; r++) {
        const v = data[r * W + c];
        const score = trackTrough ? -v : v;
        if (score > bestScore) {
          bestScore = score;
          bestR = r;
          bestVal = v;
        }
      }
      if (bestScore >= ridgeThresh) {
        let subY = yAxis[bestR];
        if (bestR > roi.y0 && bestR < roi.y1 - 1) {
          const y0v = trackTrough ? -data[(bestR - 1) * W + c] : data[(bestR - 1) * W + c];
          const y1v = bestScore;
          const y2v = trackTrough ? -data[(bestR + 1) * W + c] : data[(bestR + 1) * W + c];
          const denom = y0v - 2 * y1v + y2v;
          if (Math.abs(denom) > 1e-9) {
            const delta = Math.max(-0.5, Math.min(0.5, 0.5 * (y0v - y2v) / denom));
            const nextR = delta >= 0 ? bestR + 1 : bestR - 1;
            subY = yAxis[bestR] + Math.abs(delta) * (yAxis[nextR] - yAxis[bestR]);
          }
        }
        peakRidge.push({ col: c, row: bestR, xVal: xAxis[c], yVal: subY, zVal: bestVal });
      }
    }

    const startPeakY = peakRidge.length ? peakRidge[0].yVal : yAxis[mainRow];
    const endPeakY = peakRidge.length ? peakRidge[peakRidge.length - 1].yVal : yAxis[mainRow];
    const deltaPeakY = endPeakY - startPeakY;

    // 1D Vertical Slice (fixed X = xAxis[pinCol], sorted ascending along Y)
    const vertSlice = [];
    for (let r = roi.y0; r < roi.y1; r++) {
      vertSlice.push([yAxis[r], data[r * W + pinCol]]);
    }
    vertSlice.sort((a, b) => a[0] - b[0]);
    let vSlicePeakIdx = 0, vSliceMin = Infinity, vSliceMax = -Infinity;
    vertSlice.forEach((p, idx) => {
      if (p[1] < vSliceMin) vSliceMin = p[1];
      if (p[1] > vSliceMax) vSliceMax = p[1];
      const curBest = trackTrough ? -vertSlice[vSlicePeakIdx][1] : vertSlice[vSlicePeakIdx][1];
      const curVal = trackTrough ? -p[1] : p[1];
      if (curVal > curBest) vSlicePeakIdx = idx;
    });
    const vertBaseline = trackTrough ? vSliceMax : vSliceMin;
    const vertFwhm = estimateSliceFwhm(
      trackTrough ? vertSlice.map(([x, y]) => [x, -y]) : vertSlice,
      vSlicePeakIdx,
      trackTrough ? -vertBaseline : vertBaseline
    );

    // 1D Horizontal Slice (fixed Y = yAxis[pinRow], sorted ascending along X)
    const horizSlice = [];
    for (let c = roi.x0; c < roi.x1; c++) {
      horizSlice.push([xAxis[c], data[pinRow * W + c]]);
    }
    horizSlice.sort((a, b) => a[0] - b[0]);
    let hSliceMin = Infinity, hSliceMax = -Infinity;
    horizSlice.forEach(([, v]) => {
      if (v < hSliceMin) hSliceMin = v;
      if (v > hSliceMax) hSliceMax = v;
    });

    return {
      roi,
      isCropped,
      xPlotMin,
      xPlotMax,
      yPlotMin,
      yPlotMax,
      zMin,
      zMax,
      vLow,
      vHigh,
      zScale,
      symmetricZ,
      zeroAnchor,
      logFloor,
      trackTrough,
      peakCol,
      peakRow,
      peakVal,
      troughCol,
      troughRow,
      troughVal,
      mainCol,
      mainRow,
      mainVal,
      mainX: xAxis[mainCol],
      mainY: yAxis[mainRow],
      pinCol,
      pinRow,
      pinX: xAxis[pinCol],
      pinY: yAxis[pinRow],
      pinZ: data[pinRow * W + pinCol],
      peakRidge,
      startPeakY,
      endPeakY,
      deltaPeakY,
      vertSlice,
      vertPeakX: vertSlice.length ? vertSlice[vSlicePeakIdx][0] : yAxis[pinRow],
      vertPeakVal: vertSlice.length ? vertSlice[vSlicePeakIdx][1] : 0,
      vertFwhm,
      horizSlice,
      horizStartVal: horizSlice.length ? horizSlice[0][1] : 0,
      horizEndVal: horizSlice.length ? horizSlice[horizSlice.length - 1][1] : 0,
      horizMin: hSliceMin,
      horizMax: hSliceMax,
    };
  }

  /* ---------- Report Metadata Persistence ---------- */
  // A file owns its identity, dimensions and notes. Only reusable headings
  // survive a reload. Leave the legacy record intact for older installations.
  function loadReportMeta(mode) {
    const meta = {
      orgName: '', reportTitle: 'PL / EL 薄膜均匀性与缺陷检测报告',
      sampleId: '', deviceName: '', inspector: '', physW: '', physH: '', note: '',
    };
    try {
      const raw = localStorage.getItem(REPORT_LS + '.' + mode) || localStorage.getItem(REPORT_LS);
      const saved = JSON.parse(raw || '{}');
      if (saved.orgName && saved.orgName !== 'OptoDeck Optical Metrology Lab') meta.orgName = saved.orgName;
      if (saved.reportTitle) meta.reportTitle = saved.reportTitle;
    } catch (_e) { /* use defaults */ }
    return meta;
  }

  function saveReportHeading() {
    const { orgName, reportTitle } = state.meta;
    try {
      localStorage.setItem(REPORT_LS + '.' + state.workMode, JSON.stringify({ orgName, reportTitle }));
    } catch (_e) { /* private session */ }
  }

  function resetSampleMeta(matrix) {
    Object.assign(state.meta, { sampleId: matrix.sampleId, physW: '', physH: '', note: '', deviceName: '' });
  }

  const gradeRules = '按顺序判定：A级要求缺陷占比 < 1% 且均匀性 ≥ 85，B 级要求占比 < 3% 且均匀性 ≥ 75，C 级要求占比 < 8%，其余为 NG。仅供参考。';

  function areaCaption(ana) {
    return ana.calibrated
      ? `按输入尺寸 ${state.meta.physW}×${state.meta.physH} mm 换算`
      : '请在报告设置中填写宽度和高度，未填写时仅统计像素和占比';
  }

  /* ---------- State ---------- */
  const state = {
    workMode: 'defect', // 'defect' | 'spectral'
    defectMatrix: null,
    spectralMatrix: null,
    matrix: null,
    analysis: null,
    specAnalysis: null,

    // Defect Mode state
    demoPreset: 'defect',
    viewMode: 'triad', // 'triad' | 'overlay' | 'pseudo' | 'raw'
    colormap: 'inferno',
    pMin: 1,
    pMax: 99.5,
    polarity: 'dark',
    threshMode: 'sigma', // 'sigma' | 'otsu' | 'manual'
    kSigma: 1.8,
    manualPct: 45,
    minPixels: 9,
    roiMarginPct: 3,
    roiMode: 'margin', // 'margin' | 'auto' | 'custom'
    customRoi: null,
    autoStripOnLoad: true,
    lastAutoTrim: null,
    overlayBase: 'pseudo',
    showContours: true,
    showBoxes: true,

    // Spectral Mode state
    specDemoPreset: 'insitu_pl',
    specColormap: 'inferno',
    specPmin: 0.5,
    specPmax: 99.5,
    specZScale: 'linear', // 'linear' | 'log'
    specSymmetricZ: false,
    specZeroAnchor: false,
    specZMin: '',
    specZMax: '',
    specXScale: 'linear', // 'linear' | 'linlog' | 'log'
    specYScale: 'linear', // 'linear' | 'linlog' | 'log'
    specLinThresh: 2,
    specPubTheme: false,
    specCleanExport: true,
    specSmooth: true,
    specFlipY: false,
    specShowRidge: true,
    specShowGrid: true,
    specRoi: null,
    specViewXMin: '',
    specViewXMax: '',
    specViewYMin: '',
    specViewYMax: '',
    specPin: null,
    specAxesOpen: false,

    reports: { defect: loadReportMeta('defect'), spectral: loadReportMeta('spectral') },
    get meta() { return this.reports[this.workMode]; },
    reportOpen: false,
  };

  function applyTaPublicationPreset(mat, opts) {
    opts = opts || {};
    state.specColormap = 'rdbu';
    state.specZScale = 'linear';
    state.specShowRidge = false;
    state.specShowGrid = false;
    state.specSmooth = true;

    if (mat) {
      const absMin = Math.abs(mat.min || 0);
      const absMax = Math.abs(mat.max || 0);
      const ratio = absMax > 1e-9 ? absMin / absMax : 1;
      if (mat.isDiverging && (ratio > 2.2 || ratio < 0.45)) {
        state.specZeroAnchor = true;
        state.specSymmetricZ = false;
      } else {
        state.specSymmetricZ = true;
        state.specZeroAnchor = true;
      }

      const xAxis = mat.xAxis || defaultAxes(mat.width, mat.height).xAxis;
      const yAxis = mat.yAxis || defaultAxes(mat.width, mat.height).yAxis;
      const xSpan = Math.abs(xAxis[xAxis.length - 1] - xAxis[0]);
      const ySpan = Math.abs(yAxis[yAxis.length - 1] - yAxis[0]);
      const xIsTime = /delay|time|时间|延迟/i.test(mat.xLabel || '') || /^(ps|fs|ns|s)$/i.test(mat.xUnit || '');
      const yIsTime = /delay|time|时间|延迟/i.test(mat.yLabel || '') || /^(ps|fs|ns|s)$/i.test(mat.yUnit || '');

      if (xIsTime && xSpan >= 40) {
        state.specXScale = 'linlog';
        state.specYScale = 'linear';
      } else if (yIsTime && ySpan >= 40) {
        state.specXScale = 'linear';
        state.specYScale = 'linlog';
      } else if (xSpan >= 400 && !/wave|波长|nm/i.test(mat.xLabel || '')) {
        state.specXScale = 'linlog';
        state.specYScale = 'linear';
      } else {
        state.specXScale = 'linear';
        state.specYScale = 'linear';
      }
      state.specLinThresh = 2;
    }

    if (opts.pubWhite) {
      state.specPubTheme = true;
      state.specCleanExport = true;
    }
  }

  function ensureDataLoaded() {
    if (state.workMode === 'spectral') {
      if (!state.spectralMatrix) {
        state.spectralMatrix = generateSyntheticSpectralDemo(state.specDemoPreset);
        resetSampleMeta(state.spectralMatrix);
        if (state.spectralMatrix.isDiverging) {
          applyTaPublicationPreset(state.spectralMatrix, { pubWhite: false });
        }
      }
      state.matrix = state.spectralMatrix;
      state.specAnalysis = analyzeSpectralMatrix(state.spectralMatrix, {
        pMin: state.specPmin,
        pMax: state.specPmax,
        zScale: state.specZScale,
        symmetricZ: state.specSymmetricZ,
        zeroAnchor: state.specZeroAnchor,
        manualZMin: state.specZMin,
        manualZMax: state.specZMax,
        xScale: state.specXScale,
        yScale: state.specYScale,
        linThresh: state.specLinThresh,
        specRoi: state.specRoi,
        viewXMin: state.specViewXMin,
        viewXMax: state.specViewXMax,
        viewYMin: state.specViewYMin,
        viewYMax: state.specViewYMax,
        pin: state.specPin,
      });
      return;
    }

    if (!state.defectMatrix) {
      state.defectMatrix = generateSyntheticDemo(state.demoPreset);
      resetSampleMeta(state.defectMatrix);
    }
    state.matrix = state.defectMatrix;
    state.analysis = analyzeMatrix(state.defectMatrix, {
      pMin: state.pMin,
      pMax: state.pMax,
      polarity: state.polarity,
      threshMode: state.threshMode,
      kSigma: state.kSigma,
      manualPct: state.manualPct,
      minPixels: state.minPixels,
      roiMarginPct: state.roiMarginPct,
      customRoi: state.roiMode !== 'margin' ? state.customRoi : null,
      roiSource: state.roiMode,
      physW: state.meta.physW,
      physH: state.meta.physH,
    });
  }

  /* ---------- Defect Canvas Renderers ---------- */
  function renderMatrixToCanvas(canvas, mat, ana, mode, opts) {
    opts = opts || {};
    const W = mat.width, H = mat.height, data = mat.data;
    const includeBar = (mode === 'pseudo' || (mode === 'overlay' && state.overlayBase === 'pseudo')) && opts.colorbar !== false;
    const barW = includeBar ? Math.max(46, Math.round(W * 0.11)) : 0;
    canvas.width = W + barW;
    canvas.height = H;

    const ctx = canvas.getContext('2d');
    const imgData = ctx.createImageData(W, H);
    const px = imgData.data;
    const span = Math.max(1e-6, ana.vHigh - ana.vLow);
    const isPseudo = mode === 'pseudo' || (mode === 'overlay' && state.overlayBase === 'pseudo');
    const lut = isPseudo ? buildLut(state.colormap) : null;
    const labelMap = ana.labelMap;
    const isOverlay = mode === 'overlay';
    const showContours = isOverlay && state.showContours;
    const contourRGB = state.polarity === 'bright' ? [255, 59, 48] : (isPseudo ? [0, 245, 212] : [255, 59, 48]);
    const hasRoiCrop = ana.roi.x0 > 0 || ana.roi.y0 > 0 || ana.roi.x1 < W || ana.roi.y1 < H;
    const dimOutside = hasRoiCrop && opts.dimOutside !== false;

    for (let y = 0; y < H; y++) {
      const rowOff = y * W;
      const yOut = dimOutside && (y < ana.roi.y0 || y >= ana.roi.y1);
      for (let x = 0; x < W; x++) {
        const i = rowOff + x;
        const o = i * 4;
        const t = Math.max(0, Math.min(1, (data[i] - ana.vLow) / span));
        const idx = Math.round(t * 255);
        let r, g, b;
        if (isPseudo) {
          r = lut[idx * 3];
          g = lut[idx * 3 + 1];
          b = lut[idx * 3 + 2];
        } else {
          r = g = b = idx;
        }

        if (isOverlay && labelMap[i] > 0) {
          const id = labelMap[i];
          const isEdge = x === 0 || x === W - 1 || y === 0 || y === H - 1 ||
            labelMap[i - 1] !== id || labelMap[i + 1] !== id ||
            labelMap[i - W] !== id || labelMap[i + W] !== id;
          if (showContours && isEdge) {
            r = contourRGB[0];
            g = contourRGB[1];
            b = contourRGB[2];
          } else {
            r = Math.round(r * 0.62 + contourRGB[0] * 0.38);
            g = Math.round(g * 0.62 + contourRGB[1] * 0.38);
            b = Math.round(b * 0.62 + contourRGB[2] * 0.38);
          }
        } else if (yOut || (dimOutside && (x < ana.roi.x0 || x >= ana.roi.x1))) {
          r = Math.round(r * 0.40);
          g = Math.round(g * 0.40);
          b = Math.round(b * 0.40);
        }

        px[o] = r;
        px[o + 1] = g;
        px[o + 2] = b;
        px[o + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);

    // Draw ROI frame + corner L-brackets whenever cropped
    if (hasRoiCrop && opts.drawRoi !== false) {
      const rx = ana.roi.x0 + 0.5;
      const ry = ana.roi.y0 + 0.5;
      const rw = Math.max(2, ana.roi.x1 - ana.roi.x0 - 1);
      const rh = Math.max(2, ana.roi.y1 - ana.roi.y0 - 1);
      ctx.save();
      ctx.strokeStyle = ana.roiSource === 'custom' ? 'rgba(0, 245, 212, 0.90)' : 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = Math.max(1.2, W / 380);
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(rx, ry, rw, rh);

      // Corner brackets
      ctx.setLineDash([]);
      ctx.lineWidth = Math.max(2, W / 260);
      const tick = Math.min(18, Math.max(8, Math.round(Math.min(rw, rh) * 0.14)));
      ctx.beginPath();
      // TL
      ctx.moveTo(rx, ry + tick); ctx.lineTo(rx, ry); ctx.lineTo(rx + tick, ry);
      // TR
      ctx.moveTo(rx + rw - tick, ry); ctx.lineTo(rx + rw, ry); ctx.lineTo(rx + rw, ry + tick);
      // BL
      ctx.moveTo(rx, ry + rh - tick); ctx.lineTo(rx, ry + rh); ctx.lineTo(rx + tick, ry + rh);
      // BR
      ctx.moveTo(rx + rw - tick, ry + rh); ctx.lineTo(rx + rw, ry + rh); ctx.lineTo(rx + rw, ry + rh - tick);
      ctx.stroke();
      ctx.restore();
    }

    // Draw top-10 defect badges on overlay
    if (isOverlay && state.showBoxes && ana.defects.length) {
      ctx.save();
      const fontPx = Math.max(10, Math.round(W / 48));
      ctx.font = `700 ${fontPx}px ui-monospace, SFMono-Regular, Consolas, monospace`;
      const topList = ana.defects.slice(0, 10);
      topList.forEach((d) => {
        const [bx0, by0, bx1, by1] = d.bbox;
        ctx.strokeStyle = `rgba(${contourRGB[0]},${contourRGB[1]},${contourRGB[2]},0.9)`;
        ctx.lineWidth = Math.max(1, W / 500);
        ctx.strokeRect(bx0 - 1, by0 - 1, (bx1 - bx0) + 3, (by1 - by0) + 3);

        const tag = `#${d.id}`;
        const tw = ctx.measureText(tag).width + 6;
        const th = fontPx + 4;
        const tx = Math.max(2, Math.min(W - tw - 2, bx0));
        const ty = by0 - th - 2 >= 2 ? by0 - th - 2 : Math.min(H - th - 2, by1 + 3);
        ctx.fillStyle = 'rgba(15, 18, 28, 0.78)';
        ctx.fillRect(tx, ty, tw, th);
        ctx.fillStyle = `rgb(${contourRGB[0]},${contourRGB[1]},${contourRGB[2]})`;
        ctx.fillText(tag, tx + 3, ty + fontPx);
      });
      ctx.restore();
    }

    // Draw Colorbar strip
    if (includeBar) {
      ctx.fillStyle = opts.barBg || '#141418';
      ctx.fillRect(W, 0, barW, H);
      const gradW = Math.max(10, Math.round(barW * 0.28));
      const padT = Math.max(14, Math.round(H * 0.05));
      const gradH = Math.max(40, H - padT * 2);
      const barX = W + Math.round(barW * 0.16);
      const cmapLut = buildLut(state.colormap);

      for (let py = 0; py < gradH; py++) {
        const idx = Math.round((1 - py / Math.max(1, gradH - 1)) * 255);
        ctx.fillStyle = `rgb(${cmapLut[idx * 3]},${cmapLut[idx * 3 + 1]},${cmapLut[idx * 3 + 2]})`;
        ctx.fillRect(barX, padT + py, gradW, 1.5);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(barX, padT, gradW, gradH);

      const lblFont = Math.max(9, Math.round(barW * 0.21));
      ctx.font = `600 ${lblFont}px ui-monospace, Consolas, monospace`;
      ctx.fillStyle = opts.barText || '#F2F2F7';
      ctx.textAlign = 'left';
      const fmtTick = (v) => (Math.abs(v) >= 1000 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
      const midVal = (ana.vLow + ana.vHigh) * 0.5;
      ctx.fillText(fmtTick(ana.vHigh), barX + gradW + 4, padT + lblFont * 0.7);
      ctx.fillText(fmtTick(midVal), barX + gradW + 4, padT + gradH * 0.5 + lblFont * 0.35);
      ctx.fillText(fmtTick(ana.vLow), barX + gradW + 4, padT + gradH);
    }
  }

  function buildHistogramSVG(mat, ana) {
    const W = 320, H = 92, mL = 8, mR = 8, mT = 10, mB = 18;
    const iw = W - mL - mR, ih = H - mT - mB;
    const maxCount = Math.max(1, ...ana.hist);
    const bw = iw / ana.hist.length;
    const lut = buildLut(state.colormap);
    const dMin = ana.roiMin != null ? ana.roiMin : mat.min;
    const dMax = ana.roiMax != null ? ana.roiMax : mat.max;
    const span = Math.max(1e-6, dMax - dMin);

    const bars = ana.hist.map((cnt, i) => {
      const binCenter = dMin + ((i + 0.5) / ana.hist.length) * span;
      const tLut = Math.max(0, Math.min(1, (binCenter - ana.vLow) / Math.max(1e-6, ana.vHigh - ana.vLow)));
      const li = Math.round(tLut * 255);
      const col = `rgb(${lut[li * 3]},${lut[li * 3 + 1]},${lut[li * 3 + 2]})`;
      const bh = (cnt / maxCount) * ih;
      const x = mL + i * bw;
      const y = mT + ih - bh;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${bh.toFixed(1)}" rx="1.5" fill="${col}" opacity="0.88"/>`;
    }).join('');

    const tx = mL + Math.max(0, Math.min(1, (ana.threshold - dMin) / span)) * iw;
    return `
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="ROI 像素强度分布直方图">
        <line x1="${mL}" y1="${mT + ih}" x2="${W - mR}" y2="${mT + ih}" stroke="var(--sep-strong)" stroke-width="1"/>
        ${bars}
        <line x1="${tx.toFixed(1)}" y1="2" x2="${tx.toFixed(1)}" y2="${mT + ih}" stroke="#FF3B30" stroke-width="1.8" stroke-dasharray="4 3"/>
        <text x="${Math.min(W - 44, Math.max(mL + 2, tx + 4)).toFixed(1)}" y="11" font-size="9.5" font-weight="700" fill="#FF3B30" font-family="var(--font-mono)">T=${ana.threshold.toFixed(1)}</text>
        <text x="${mL}" y="${H - 3}" font-size="9.5" fill="var(--label2)" font-family="var(--font-mono)">${dMin.toFixed(1)}</text>
        <text x="${W - mR}" y="${H - 3}" font-size="9.5" text-anchor="end" fill="var(--label2)" font-family="var(--font-mono)">${dMax.toFixed(1)}</text>
      </svg>
    `;
  }

  /* ---------- 2D Spectral Heatmap Geometry & Canvas Renderer ---------- */
  function localNiceTicks(min, max, count) {
    if (P.charts && typeof P.charts.niceTicks === 'function') return P.charts.niceTicks(min, max, count);
    count = count || 5;
    if (!isFinite(min) || !isFinite(max)) { min = 0; max = 1; }
    if (min === max) { const d = Math.abs(min) * 0.1 || 1; min -= d; max += d; }
    const raw = (max - min) / count;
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
    return { lo, hi, step, ticks, dec: Math.min(dec, 5) };
  }

  function getSpecLayout(cw, ch) {
    const padL = Math.round(cw * 0.095);
    const padR = Math.round(cw * 0.12);
    const padT = Math.round(ch * 0.065);
    const padB = Math.round(ch * 0.13);
    const plotW = Math.max(80, cw - padL - padR);
    const plotH = Math.max(80, ch - padT - padB);
    return {
      cw,
      ch,
      padL,
      padR,
      padT,
      padB,
      plotRect: { x: padL, y: padT, w: plotW, h: plotH },
    };
  }

  function findFractionalIndex(axis, idx0, idx1, val) {
    const len = idx1 - idx0;
    if (len <= 1) return idx0;
    const asc = axis[idx1 - 1] >= axis[idx0];
    if ((asc && val <= axis[idx0]) || (!asc && val >= axis[idx0])) return idx0;
    if ((asc && val >= axis[idx1 - 1]) || (!asc && val <= axis[idx1 - 1])) return idx1 - 1;
    let lo = idx0, hi = idx1 - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (asc ? axis[mid] <= val : axis[mid] >= val) lo = mid;
      else hi = mid;
    }
    const span = axis[hi] - axis[lo];
    return Math.abs(span) > 1e-12 ? lo + (val - axis[lo]) / span : lo;
  }

  function findNearestIndex(axis, idx0, idx1, val) {
    const f = findFractionalIndex(axis, idx0, idx1, val);
    return Math.max(idx0, Math.min(idx1 - 1, Math.round(f)));
  }

  function fmtAxisTick(v) {
    if (Math.abs(v) < 1e-12) return '0';
    const av = Math.abs(v);
    if (av >= 1e5 || (av > 0 && av < 1e-3)) return v.toExponential(0);
    return Number(v.toFixed(4)).toString();
  }

  function makeAxisTransform(lo, hi, mode, linThresh, axisVals) {
    let a = Number(lo), b = Number(hi);
    if (!isFinite(a)) a = 0;
    if (!isFinite(b)) b = 1;
    if (a > b) [a, b] = [b, a];
    if (b <= a) b = a + 1e-6;

    const kind = mode === 'linlog' || mode === 'log' ? mode : 'linear';
    const T = Math.max(1e-6, Number(linThresh) || 2);

    if (kind === 'linlog') {
      const fwd = (v) => (Math.abs(v) <= T ? v / T : v > 0 ? 1 + Math.log10(v / T) : -1 - Math.log10(-v / T));
      const inv = (u) => (Math.abs(u) <= 1 ? u * T : u > 1 ? T * Math.pow(10, u - 1) : -T * Math.pow(10, -u - 1));
      return {
        mode: 'linlog',
        T,
        dMin: a,
        dMax: b,
        uMin: fwd(a),
        uMax: fwd(b),
        fwd,
        inv,
      };
    }

    if (kind === 'log' && b > 0) {
      let minPos = Infinity;
      if (axisVals && axisVals.length) {
        for (let i = 0; i < axisVals.length; i++) {
          const v = axisVals[i];
          if (v > 0 && v >= a && v <= b && v < minPos) minPos = v;
        }
      }
      const dMin = a > 0 ? a : (isFinite(minPos) ? Math.min(minPos, Math.max(1e-3, b * 0.1)) : Math.max(1e-3, Math.max(b, 1) * 1e-4));
      const dMax = Math.max(dMin * 10, b);
      const fwd = (v) => Math.log10(Math.max(dMin, v));
      const inv = (u) => Math.pow(10, u);
      return {
        mode: 'log',
        T,
        dMin,
        dMax,
        uMin: fwd(dMin),
        uMax: fwd(dMax),
        fwd,
        inv,
      };
    }

    return {
      mode: 'linear',
      T,
      dMin: a,
      dMax: b,
      uMin: a,
      uMax: b,
      fwd: (v) => v,
      inv: (u) => u,
    };
  }

  function pushUniqueSorted(arr, val) {
    const tol = 1e-9 * Math.max(1, Math.abs(val));
    if (!arr.some((x) => Math.abs(x - val) <= tol)) arr.push(val);
  }

  function buildAxisTicks(tr, count) {
    if (!tr || tr.mode === 'linear') {
      const nt = localNiceTicks(tr ? tr.dMin : 0, tr ? tr.dMax : 1, count || 5);
      return {
        major: nt.ticks.map((v) => ({ val: v, label: v.toFixed(nt.dec) })),
        minor: [],
      };
    }

    const majorVals = [];
    const minorVals = [];
    const eps = 1e-9;

    if (tr.mode === 'log') {
      const pLo = Math.floor(Math.log10(tr.dMin));
      const pHi = Math.ceil(Math.log10(tr.dMax));
      for (let p = pLo; p <= pHi; p++) {
        const base = Math.pow(10, p);
        if (base >= tr.dMin * (1 - eps) && base <= tr.dMax * (1 + eps)) pushUniqueSorted(majorVals, base);
      }
      if (majorVals.length < 4) {
        for (let p = pLo; p <= pHi; p++) {
          const base = Math.pow(10, p);
          [2 * base, 5 * base].forEach((v) => {
            if (v >= tr.dMin * (1 - eps) && v <= tr.dMax * (1 + eps)) pushUniqueSorted(majorVals, v);
          });
        }
      }
      for (let p = pLo; p <= pHi; p++) {
        const base = Math.pow(10, p);
        for (let k = 2; k <= 9; k++) {
          const v = k * base;
          if (v >= tr.dMin * (1 - eps) && v <= tr.dMax * (1 + eps) && !majorVals.some((m) => Math.abs(m - v) <= 1e-9 * Math.max(1, v))) {
            pushUniqueSorted(minorVals, v);
          }
        }
      }
    } else {
      // Lin-Log ticks
      const T = tr.T;
      if (tr.dMin <= eps && tr.dMax >= -eps) pushUniqueSorted(majorVals, 0);
      if (T >= tr.dMin - eps && T <= tr.dMax + eps) pushUniqueSorted(majorVals, T);
      if (-T >= tr.dMin - eps && -T <= tr.dMax + eps) pushUniqueSorted(majorVals, -T);

      if (tr.dMax > T) {
        const pLo = Math.floor(Math.log10(T));
        const pHi = Math.ceil(Math.log10(tr.dMax));
        for (let p = pLo; p <= pHi; p++) {
          const base = Math.pow(10, p);
          if (base > T * (1 + 1e-6) && base <= tr.dMax * (1 + eps)) pushUniqueSorted(majorVals, base);
          for (let k = 2; k <= 9; k++) {
            const v = k * base;
            if (v > T * (1 + 1e-6) && v <= tr.dMax * (1 + eps) && !majorVals.some((m) => Math.abs(m - v) <= 1e-9 * Math.max(1, v))) {
              pushUniqueSorted(minorVals, v);
            }
          }
        }
      }
      if (tr.dMin < -T) {
        const pLo = Math.floor(Math.log10(T));
        const pHi = Math.ceil(Math.log10(-tr.dMin));
        for (let p = pLo; p <= pHi; p++) {
          const base = Math.pow(10, p);
          if (-base < -T * (1 + 1e-6) && -base >= tr.dMin * (1 - eps)) pushUniqueSorted(majorVals, -base);
          for (let k = 2; k <= 9; k++) {
            const v = -k * base;
            if (v < -T * (1 + 1e-6) && v >= tr.dMin * (1 - eps) && !majorVals.some((m) => Math.abs(m - v) <= 1e-9 * Math.max(1, Math.abs(v)))) {
              pushUniqueSorted(minorVals, v);
            }
          }
        }
      }
    }

    majorVals.sort((a, b) => a - b);
    minorVals.sort((a, b) => a - b);
    return {
      major: majorVals.map((v) => ({ val: v, label: fmtAxisTick(v) })),
      minor: minorVals,
    };
  }

  function mapZToUnit(val, sa) {
    if (sa.zScale === 'log' && sa.logFloor != null) {
      const zLo = Math.log10(Math.max(1e-9, sa.vLow));
      const zHi = Math.log10(Math.max(1e-9, sa.vHigh));
      const mapped = Math.log10(Math.max(sa.logFloor, val));
      return Math.max(0, Math.min(1, (mapped - zLo) / Math.max(1e-9, zHi - zLo)));
    }
    if (sa.zeroAnchor && sa.vLow < 0 && sa.vHigh > 0) {
      if (val <= 0) {
        return Math.max(0, Math.min(0.5, 0.5 * (1 - Math.min(1, (-val) / Math.max(1e-9, -sa.vLow)))));
      }
      return Math.max(0.5, Math.min(1, 0.5 + 0.5 * Math.min(1, val / Math.max(1e-9, sa.vHigh))));
    }
    return Math.max(0, Math.min(1, (val - sa.vLow) / Math.max(1e-9, sa.vHigh - sa.vLow)));
  }

  function getSpecTransforms(mat, sa) {
    const xAxis = mat.xAxis || defaultAxes(mat.width, mat.height).xAxis;
    const yAxis = mat.yAxis || defaultAxes(mat.width, mat.height).yAxis;
    const xSlice = xAxis.subarray ? xAxis.subarray(sa.roi.x0, sa.roi.x1) : xAxis.slice(sa.roi.x0, sa.roi.x1);
    const ySlice = yAxis.subarray ? yAxis.subarray(sa.roi.y0, sa.roi.y1) : yAxis.slice(sa.roi.y0, sa.roi.y1);
    return {
      trX: makeAxisTransform(sa.xPlotMin, sa.xPlotMax, state.specXScale, state.specLinThresh, xSlice),
      trY: makeAxisTransform(sa.yPlotMin, sa.yPlotMax, state.specYScale, state.specLinThresh, ySlice),
    };
  }

  function specCoordToPlot(layout, trX, trY, xv, yv, flipY) {
    const pr = layout.plotRect;
    const uSpan = Math.max(1e-9, trX.uMax - trX.uMin);
    const vSpan = Math.max(1e-9, trY.uMax - trY.uMin);
    const ux = Math.max(0, Math.min(1, (trX.fwd(xv) - trX.uMin) / uSpan));
    const vy = Math.max(0, Math.min(1, (trY.fwd(yv) - trY.uMin) / vSpan));
    const px = pr.x + ux * pr.w;
    const py = flipY ? pr.y + vy * pr.h : pr.y + (1 - vy) * pr.h;
    return [px, py];
  }

  function plotToSpecCoord(layout, mat, sa, px, py, flipY, trX, trY) {
    const pr = layout.plotRect;
    if (px < pr.x || px > pr.x + pr.w || py < pr.y || py > pr.y + pr.h) return null;
    if (!trX || !trY) {
      const trs = getSpecTransforms(mat, sa);
      trX = trs.trX;
      trY = trs.trY;
    }
    const u = Math.max(0, Math.min(1, (px - pr.x) / Math.max(1, pr.w)));
    const v = Math.max(0, Math.min(1, (py - pr.y) / Math.max(1, pr.h)));
    const xv = trX.inv(trX.uMin + u * (trX.uMax - trX.uMin));
    const yv = flipY
      ? trY.inv(trY.uMin + v * (trY.uMax - trY.uMin))
      : trY.inv(trY.uMax - v * (trY.uMax - trY.uMin));
    const xAxis = mat.xAxis || defaultAxes(mat.width, mat.height).xAxis;
    const yAxis = mat.yAxis || defaultAxes(mat.width, mat.height).yAxis;
    const col = findNearestIndex(xAxis, 0, mat.width, xv);
    const row = findNearestIndex(yAxis, 0, mat.height, yv);
    return { col, row, xVal: xAxis[col], yVal: yAxis[row], zVal: mat.data[row * mat.width + col] };
  }

  function renderSpectralHeatmapCanvas(canvas, mat, sa, opts) {
    opts = opts || {};
    const cw = opts.width || 920;
    const ch = opts.height || 520;
    canvas.width = cw;
    canvas.height = ch;

    const layout = getSpecLayout(cw, ch);
    const pr = layout.plotRect;
    const ctx = canvas.getContext('2d');
    const pubLight = opts.pubLight != null ? Boolean(opts.pubLight) : Boolean(state.specPubTheme);
    const bgCol = pubLight ? '#FFFFFF' : '#10131C';
    const textCol = pubLight ? '#0F172A' : '#E5E7EB';
    const subTextCol = pubLight ? '#334155' : '#94A3B8';
    const borderCol = pubLight ? '#0F172A' : 'rgba(255,255,255,0.42)';

    ctx.fillStyle = bgCol;
    ctx.fillRect(0, 0, cw, ch);

    const { trX, trY } = getSpecTransforms(mat, sa);
    const uxSpan = Math.max(1e-9, trX.uMax - trX.uMin);
    const uySpan = Math.max(1e-9, trY.uMax - trY.uMin);

    // 1. Render 2D heatmap pixels into offscreen plot buffer
    const W = mat.width, H = mat.height, data = mat.data;
    const xAxis = mat.xAxis || defaultAxes(W, H).xAxis;
    const yAxis = mat.yAxis || defaultAxes(W, H).yAxis;
    const pw = Math.max(1, Math.round(pr.w));
    const ph = Math.max(1, Math.round(pr.h));
    const colLut = new Float32Array(pw);
    const rowLut = new Float32Array(ph);

    for (let px = 0; px < pw; px++) {
      const u = px / Math.max(1, pw - 1);
      const xv = trX.inv(trX.uMin + u * uxSpan);
      colLut[px] = findFractionalIndex(xAxis, 0, W, xv);
    }
    for (let py = 0; py < ph; py++) {
      const v = py / Math.max(1, ph - 1);
      const yv = state.specFlipY
        ? trY.inv(trY.uMin + v * uySpan)
        : trY.inv(trY.uMax - v * uySpan);
      rowLut[py] = findFractionalIndex(yAxis, 0, H, yv);
    }

    const offCv = document.createElement('canvas');
    offCv.width = pw;
    offCv.height = ph;
    const offCtx = offCv.getContext('2d');
    const imgData = offCtx.createImageData(pw, ph);
    const pxArr = imgData.data;
    const lut = buildLut(state.specColormap);
    const smooth = Boolean(state.specSmooth);

    for (let py = 0; py < ph; py++) {
      const fy = rowLut[py];
      const r0 = Math.max(0, Math.min(H - 1, Math.floor(fy)));
      const r1 = Math.max(0, Math.min(H - 1, r0 + 1));
      const wy = fy - r0;
      const rowOff0 = r0 * W;
      const rowOff1 = r1 * W;
      const outOff = py * pw * 4;

      for (let px = 0; px < pw; px++) {
        const fx = colLut[px];
        let val;
        if (smooth) {
          const c0 = Math.max(0, Math.min(W - 1, Math.floor(fx)));
          const c1 = Math.max(0, Math.min(W - 1, c0 + 1));
          const wx = fx - c0;
          const v00 = data[rowOff0 + c0];
          const v10 = data[rowOff0 + c1];
          const v01 = data[rowOff1 + c0];
          const v11 = data[rowOff1 + c1];
          val = (v00 * (1 - wx) + v10 * wx) * (1 - wy) + (v01 * (1 - wx) + v11 * wx) * wy;
        } else {
          const rc = Math.max(0, Math.min(H - 1, Math.round(fy)));
          const cc = Math.max(0, Math.min(W - 1, Math.round(fx)));
          val = data[rc * W + cc];
        }
        const t = mapZToUnit(val, sa);
        const li = Math.round(t * 255);
        const o = outOff + px * 4;
        pxArr[o] = lut[li * 3];
        pxArr[o + 1] = lut[li * 3 + 1];
        pxArr[o + 2] = lut[li * 3 + 2];
        pxArr[o + 3] = 255;
      }
    }
    offCtx.putImageData(imgData, 0, 0);
    ctx.drawImage(offCv, pr.x, pr.y, pr.w, pr.h);

    // 2. Axes ticks & optional subtle grid inside plot
    const xTicks = buildAxisTicks(trX, 6);
    const yTicks = buildAxisTicks(trY, 5);
    const tickFont = Math.max(10, Math.round(cw * 0.0125));
    const lblFont = Math.max(12, Math.round(cw * 0.0145));

    ctx.save();
    ctx.beginPath();
    ctx.rect(pr.x, pr.y, pr.w, pr.h);
    ctx.clip();

    if (state.specShowGrid) {
      ctx.strokeStyle = pubLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = Math.max(0.8, cw / 950);
      ctx.setLineDash([4, 4]);
      xTicks.major.forEach((tk) => {
        if (tk.val <= trX.dMin || tk.val >= trX.dMax) return;
        const [gx] = specCoordToPlot(layout, trX, trY, tk.val, trY.dMin, state.specFlipY);
        ctx.beginPath(); ctx.moveTo(gx, pr.y); ctx.lineTo(gx, pr.y + pr.h); ctx.stroke();
      });
      yTicks.major.forEach((tk) => {
        if (tk.val <= trY.dMin || tk.val >= trY.dMax) return;
        const [, gy] = specCoordToPlot(layout, trX, trY, trX.dMin, tk.val, state.specFlipY);
        ctx.beginPath(); ctx.moveTo(pr.x, gy); ctx.lineTo(pr.x + pr.w, gy); ctx.stroke();
      });
      ctx.setLineDash([]);
    }

    // Peak Ridge Trajectory
    if (state.specShowRidge && sa.peakRidge.length >= 2) {
      ctx.strokeStyle = state.specColormap === 'rdbu' || pubLight ? '#0F172A' : '#00F5D4';
      ctx.lineWidth = Math.max(1.8, cw / 460);
      ctx.beginPath();
      sa.peakRidge.forEach((pt, idx) => {
        const [rx, ry] = specCoordToPlot(layout, trX, trY, pt.xVal, pt.yVal, state.specFlipY);
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.stroke();
    }

    // Pinned Crosshair
    if (opts.drawCrosshair !== false) {
      const [cx, cy] = specCoordToPlot(layout, trX, trY, sa.pinX, sa.pinY, state.specFlipY);
      ctx.strokeStyle = pubLight ? 'rgba(15, 23, 42, 0.65)' : 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = Math.max(1.1, cw / 760);
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(cx, pr.y); ctx.lineTo(cx, pr.y + pr.h);
      ctx.moveTo(pr.x, cy); ctx.lineTo(pr.x + pr.w, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#FF3B30';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1.8, cw / 480);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(4.5, cw / 180), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // 3. Plot Frame & Major/Minor Ticks / Titles
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = Math.max(1.3, cw / 680);
    ctx.strokeRect(pr.x, pr.y, pr.w, pr.h);

    const majorTickLen = Math.max(5, Math.round(cw * 0.0055));
    const minorTickLen = Math.max(3, Math.round(cw * 0.0032));
    const minXGap = Math.max(38, cw * 0.044);
    const minYGap = Math.max(16, ch * 0.032);

    ctx.font = `500 ${tickFont}px ui-monospace, SFMono-Regular, Consolas, monospace`;
    ctx.fillStyle = subTextCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    xTicks.minor.forEach((mv) => {
      const [tx] = specCoordToPlot(layout, trX, trY, mv, trY.dMin, state.specFlipY);
      if (tx < pr.x - 1 || tx > pr.x + pr.w + 1) return;
      ctx.beginPath(); ctx.moveTo(tx, pr.y + pr.h); ctx.lineTo(tx, pr.y + pr.h + minorTickLen); ctx.stroke();
    });
    let lastLblX = -Infinity;
    xTicks.major.forEach((tk) => {
      const [tx] = specCoordToPlot(layout, trX, trY, tk.val, trY.dMin, state.specFlipY);
      if (tx < pr.x - 2 || tx > pr.x + pr.w + 2) return;
      ctx.beginPath(); ctx.moveTo(tx, pr.y + pr.h); ctx.lineTo(tx, pr.y + pr.h + majorTickLen); ctx.stroke();
      if (tx - lastLblX >= minXGap) {
        ctx.fillText(tk.label, tx, pr.y + pr.h + majorTickLen + 3);
        lastLblX = tx;
      }
    });

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    yTicks.minor.forEach((mv) => {
      const [, ty] = specCoordToPlot(layout, trX, trY, trX.dMin, mv, state.specFlipY);
      if (ty < pr.y - 1 || ty > pr.y + pr.h + 1) return;
      ctx.beginPath(); ctx.moveTo(pr.x - minorTickLen, ty); ctx.lineTo(pr.x, ty); ctx.stroke();
    });
    let lastLblY = Infinity;
    yTicks.major.forEach((tk) => {
      const [, ty] = specCoordToPlot(layout, trX, trY, trX.dMin, tk.val, state.specFlipY);
      if (ty < pr.y - 2 || ty > pr.y + pr.h + 2) return;
      ctx.beginPath(); ctx.moveTo(pr.x - majorTickLen, ty); ctx.lineTo(pr.x, ty); ctx.stroke();
      if (Math.abs(ty - lastLblY) >= minYGap) {
        ctx.fillText(tk.label, pr.x - majorTickLen - 4, ty);
        lastLblY = ty;
      }
    });

    // Axis Labels
    ctx.font = `600 ${lblFont}px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = textCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(mat.xLabel || 'X 轴', pr.x + pr.w / 2, ch - Math.max(8, ch * 0.02));

    ctx.save();
    ctx.translate(Math.max(16, cw * 0.02), pr.y + pr.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'top';
    ctx.fillText(mat.yLabel || 'Y 轴', 0, 0);
    ctx.restore();

    // 4. Colorbar on the right
    const barX = pr.x + pr.w + Math.max(12, Math.round(cw * 0.016));
    const barW = Math.max(12, Math.round(cw * 0.018));
    for (let py = 0; py < pr.h; py++) {
      const idx = Math.round((1 - py / Math.max(1, pr.h - 1)) * 255);
      ctx.fillStyle = `rgb(${lut[idx * 3]},${lut[idx * 3 + 1]},${lut[idx * 3 + 2]})`;
      ctx.fillRect(barX, pr.y + py, barW, 1.5);
    }
    ctx.strokeStyle = borderCol;
    ctx.strokeRect(barX, pr.y, barW, pr.h);

    ctx.font = `600 ${tickFont}px ui-monospace, Consolas, monospace`;
    ctx.fillStyle = subTextCol;
    ctx.textAlign = 'left';

    const drawBarTick = (fracFromTop, label, baseline) => {
      const ty = pr.y + pr.h * fracFromTop;
      ctx.beginPath();
      ctx.moveTo(barX + barW, ty);
      ctx.lineTo(barX + barW + 4, ty);
      ctx.stroke();
      ctx.textBaseline = baseline || 'middle';
      ctx.fillText(label, barX + barW + 7, ty);
    };

    if (sa.zeroAnchor && sa.vLow < 0 && sa.vHigh > 0) {
      drawBarTick(0.0, fmtSmart(sa.vHigh, 2), 'top');
      drawBarTick(0.25, fmtSmart(sa.vHigh * 0.5, 2), 'middle');
      drawBarTick(0.5, '0', 'middle');
      drawBarTick(0.75, fmtSmart(sa.vLow * 0.5, 2), 'middle');
      drawBarTick(1.0, fmtSmart(sa.vLow, 2), 'bottom');
    } else {
      const zMid = sa.zScale === 'log' && sa.logFloor != null
        ? Math.sqrt(Math.max(1e-9, sa.vLow * sa.vHigh))
        : (sa.vLow + sa.vHigh) * 0.5;
      drawBarTick(0.0, fmtSmart(sa.vHigh, 2), 'top');
      drawBarTick(0.5, fmtSmart(zMid, 2), 'middle');
      drawBarTick(1.0, fmtSmart(sa.vLow, 2), 'bottom');
    }

    ctx.save();
    ctx.translate(cw - Math.max(12, cw * 0.015), pr.y + pr.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.font = `600 ${Math.max(11, lblFont - 1)}px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = textCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(mat.zLabel || '强度', 0, 0);
    ctx.restore();
  }

  /* ---------- Synchronized 1D Cross-Section SVG Builder ---------- */
  function buildSpectralSliceSvg(pts, cfg) {
    cfg = cfg || {};
    const W = 460, H = 225, mL = 54, mR = 14, mT = 16, mB = 34;
    const iw = W - mL - mR, ih = H - mT - mB;
    if (!pts || pts.length < 2) {
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}"><text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="#888">暂无切片数据</text></svg>`;
    }
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    pts.forEach(([x, y]) => {
      if (x < xMin) xMin = x; if (x > xMax) xMax = x;
      if (y < yMin) yMin = y; if (y > yMax) yMax = y;
    });

    const xVals = pts.map((p) => p[0]);
    const trX = makeAxisTransform(xMin, xMax, cfg.xScale || 'linear', cfg.linThresh || 2, xVals);
    const workPts = trX.mode === 'log' ? pts.filter(([x]) => x >= trX.dMin) : pts;
    const drawPts = workPts.length >= 2 ? workPts : pts;

    const yPad = (yMax - yMin) * 0.08 || Math.abs(yMax) * 0.1 || 1;
    const yt = localNiceTicks(yMin - yPad, yMax + yPad, 4);
    const xTicks = buildAxisTicks(trX, 5);
    const uSpan = Math.max(1e-9, trX.uMax - trX.uMin);
    const sx = (x) => mL + Math.max(0, Math.min(1, (trX.fwd(x) - trX.uMin) / uSpan)) * iw;
    const sy = (y) => mT + ih - ((y - yt.lo) / Math.max(1e-9, yt.hi - yt.lo)) * ih;

    const forReport = Boolean(cfg.forReport);
    const gridCol = forReport ? '#E2E8F0' : 'var(--sep)';
    const txtCol = forReport ? '#475569' : 'var(--label2)';
    const lineCol = cfg.color || (forReport ? '#4F46E5' : 'var(--tint)');
    const zeroCol = forReport ? '#94A3B8' : 'var(--sep-strong)';

    const gridLines = [];
    yt.ticks.forEach((tv) => {
      const py = sy(tv);
      if (py < mT - 1 || py > mT + ih + 1) return;
      gridLines.push(`<line x1="${mL}" y1="${py.toFixed(1)}" x2="${W - mR}" y2="${py.toFixed(1)}" stroke="${tv === 0 ? zeroCol : gridCol}" stroke-width="${tv === 0 ? 1.2 : 0.8}" ${tv === 0 ? 'stroke-dasharray="3 3"' : ''}/>`);
      gridLines.push(`<text x="${mL - 6}" y="${(py + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="${txtCol}" font-family="var(--font-mono, monospace)">${fmtSmart(tv, yt.dec)}</text>`);
    });
    let lastSvgLblX = -Infinity;
    xTicks.major.forEach((tk) => {
      const px = sx(tk.val);
      if (px < mL - 1 || px > mL + iw + 1) return;
      gridLines.push(`<line x1="${px.toFixed(1)}" y1="${mT}" x2="${px.toFixed(1)}" y2="${mT + ih}" stroke="${gridCol}" stroke-width="0.7" opacity="0.6"/>`);
      if (px - lastSvgLblX >= 36) {
        gridLines.push(`<text x="${px.toFixed(1)}" y="${mT + ih + 13}" text-anchor="middle" font-size="10" fill="${txtCol}" font-family="var(--font-mono, monospace)">${esc(tk.label)}</text>`);
        lastSvgLblX = px;
      }
    });

    const step = Math.max(1, Math.floor(drawPts.length / 260));
    const sampled = [];
    for (let i = 0; i < drawPts.length; i += step) sampled.push(drawPts[i]);
    if (sampled[sampled.length - 1] !== drawPts[drawPts.length - 1]) sampled.push(drawPts[drawPts.length - 1]);
    const pathD = sampled.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join('');

    let pinMarkup = '';
    if (cfg.pinX != null && isFinite(cfg.pinX)) {
      const px = sx(cfg.pinX);
      const py = cfg.pinY != null && isFinite(cfg.pinY) ? sy(cfg.pinY) : null;
      pinMarkup = `<line x1="${px.toFixed(1)}" y1="${mT}" x2="${px.toFixed(1)}" y2="${mT + ih}" stroke="#FF3B30" stroke-width="1.3" stroke-dasharray="4 3"/>` +
        (py != null ? `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4" fill="#FF3B30" stroke="#fff" stroke-width="1.5"/>` : '');
    }

    return `
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${esc(cfg.title || '1D 光谱切片')}">
        ${gridLines.join('')}
        <rect x="${mL}" y="${mT}" width="${iw}" height="${ih}" fill="none" stroke="${zeroCol}" stroke-width="1"/>
        <path d="${pathD}" fill="none" stroke="${lineCol}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
        ${pinMarkup}
        <text x="${mL + iw / 2}" y="${H - 5}" text-anchor="middle" font-size="10.5" font-weight="600" fill="${txtCol}">${esc(cfg.xLabel || 'X')}</text>
      </svg>
    `;
  }

  /* ---------- Export Builders (Defect Mode + Spectral Mode) ---------- */
  function renderSnapshotDataUrl(mode, footerLines) {
    const mat = state.defectMatrix;
    const ana = state.analysis;
    const cv = document.createElement('canvas');
    renderMatrixToCanvas(cv, mat, ana, mode, {
      colorbar: mode !== 'raw',
      barBg: '#FFFFFF',
      barText: '#1C1C1E',
      drawRoi: true,
    });
    if (!footerLines || !footerLines.length) {
      return cv.toDataURL('image/png');
    }
    const footH = 44;
    const out = document.createElement('canvas');
    out.width = cv.width;
    out.height = cv.height + footH;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(cv, 0, 0);
    ctx.fillStyle = '#F5F5F7';
    ctx.fillRect(0, cv.height, out.width, footH);
    ctx.strokeStyle = '#E5E5EA';
    ctx.beginPath();
    ctx.moveTo(0, cv.height + 0.5);
    ctx.lineTo(out.width, cv.height + 0.5);
    ctx.stroke();

    ctx.fillStyle = '#1C1C1E';
    ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText(footerLines[0] || '', 12, cv.height + 18);
    if (footerLines[1]) {
      ctx.fillStyle = '#555560';
      ctx.font = '500 11.5px ui-monospace, Consolas, monospace';
      ctx.fillText(footerLines[1], 12, cv.height + 35);
    }
    return out.toDataURL('image/png');
  }

  function renderSpectralSnapshotDataUrl(footerLines, opts) {
    opts = opts || {};
    const mat = state.spectralMatrix;
    const sa = state.specAnalysis;
    const cv = document.createElement('canvas');
    renderSpectralHeatmapCanvas(cv, mat, sa, {
      width: opts.width || 1560,
      height: opts.height || 880,
      pubLight: true,
      drawCrosshair: opts.drawCrosshair !== false,
    });
    if (!footerLines || !footerLines.length) return cv.toDataURL('image/png');

    const footH = 54;
    const out = document.createElement('canvas');
    out.width = cv.width;
    out.height = cv.height + footH;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(cv, 0, 0);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, cv.height, out.width, footH);
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(0, cv.height + 0.5);
    ctx.lineTo(out.width, cv.height + 0.5);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 17px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText(footerLines[0] || '', 20, cv.height + 24);
    if (footerLines[1]) {
      ctx.fillStyle = '#475569';
      ctx.font = '500 14px ui-monospace, Consolas, monospace';
      ctx.fillText(footerLines[1], 20, cv.height + 44);
    }
    return out.toDataURL('image/png');
  }

  async function triggerDataUrlDownload(url, filename) {
    try {
      if (!url.startsWith('data:image/png;base64,')) throw new Error('PNG 编码失败，请缩小图像后重试');
      const blob = await (await fetch(url)).blob();
      return P.download(filename, blob);
    } catch (err) {
      P.ui.toast({ tone: 'error', title: '图像生成失败', message: err.message });
    }
  }

  function exportCanvasPng(mode) {
    const mat = state.defectMatrix;
    const ana = state.analysis;
    const sampleName = (state.meta.sampleId || mat.sampleId || 'OptoDeck').replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
    const url = renderSnapshotDataUrl(mode, [
      `${state.meta.orgName || 'OptoDeck'} · 样品 ${state.meta.sampleId || mat.sampleId} (${mode === 'overlay' ? '缺陷标定' : '伪彩 Mapping'} · ${state.colormap})`,
      `Defect Area: ${ana.defectPct.toFixed(2)}% | Uniformity: ${ana.uniformity.toFixed(1)}/100 | Count: ${ana.defectCount} | ${ana.grade.grade}`,
    ]);
    const fname = `${sampleName}-${mode === 'overlay' ? 'defect-overlay' : 'pseudocolor'}.png`;
    triggerDataUrlDownload(url, fname);
  }

  function exportSpectralPng() {
    const mat = state.spectralMatrix;
    const sa = state.specAnalysis;
    const sampleName = (state.meta.sampleId || mat.sampleId || 'OptoDeck').replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
    const clean = Boolean(state.specCleanExport);
    const url = clean
      ? renderSpectralSnapshotDataUrl(null, { width: 1800, height: 1100, drawCrosshair: false })
      : renderSpectralSnapshotDataUrl([
        `${state.meta.orgName || 'OptoDeck'} · ${mat.sourceName} (${state.specColormap} · ${sa.zScale})`,
        `Range: [${fmtSmart(sa.xPlotMin, 2)}, ${fmtSmart(sa.xPlotMax, 2)}] × [${fmtSmart(sa.yPlotMin, 2)}, ${fmtSmart(sa.yPlotMax, 2)}] | Peak: (${fmtSmart(sa.mainX, 2)}, ${fmtSmart(sa.mainY, 2)}) Z=${fmtSmart(sa.mainVal, 2)}`,
      ], { width: 1560, height: 880, drawCrosshair: true });
    const fname = clean ? `${sampleName}-TA-publication.png` : `${sampleName}-2D-spectral-heatmap.png`;
    triggerDataUrlDownload(url, fname);
  }

  function exportDefectsCsv() {
    const ana = state.analysis;
    const mat = state.defectMatrix;
    const sampleName = (state.meta.sampleId || mat.sampleId || 'OptoDeck').replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
    const header = ['#', '中心 X (px)', '中心 Y (px)', '面积 (px)', '面积 (mm²)', '面积占比 (%)', '等效直径 (px)', '等效直径 (mm)', '均值强度', '边界框 [x0,y0,x1,y1]'];
    const rows = ana.defects.map((d) => [
      d.id, d.cx.toFixed(1), d.cy.toFixed(1), d.pixels, d.areaMm2?.toFixed(4),
      d.areaRatioPct.toFixed(3), d.eqDiamPx.toFixed(1), d.eqDiamMm?.toFixed(3),
      d.meanIntensity.toFixed(2), `[${d.bbox.join(', ')}]`,
    ]);
    P.downloadCsv(`${sampleName}-defects.csv`, [header, ...rows]);
  }

  function exportSpectralSlicesCsv() {
    const mat = state.spectralMatrix;
    const sa = state.specAnalysis;
    const sampleName = (state.meta.sampleId || mat.sampleId || 'OptoDeck').replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
    const maxLen = Math.max(sa.vertSlice.length, sa.horizSlice.length, sa.peakRidge.length);
    const header = [
      `Y剖面(${mat.yLabel}) [固定 X=${fmtSmart(sa.pinX, 3)}]`,
      `Y剖面强度(${mat.zLabel})`,
      `X剖面(${mat.xLabel}) [固定 Y=${fmtSmart(sa.pinY, 3)}]`,
      `X剖面强度(${mat.zLabel})`,
      `峰位轨迹 X`,
      `峰位轨迹 Y`,
      `峰位轨迹强度`,
    ];
    const rows = [];
    for (let i = 0; i < maxLen; i++) {
      const vp = sa.vertSlice[i];
      const hp = sa.horizSlice[i];
      const rp = sa.peakRidge[i];
      rows.push([
        vp ? vp[0] : '', vp ? vp[1] : '',
        hp ? hp[0] : '', hp ? hp[1] : '',
        rp ? rp.xVal : '', rp ? rp.yVal : '', rp ? rp.zVal : '',
      ]);
    }
    P.downloadCsv(`${sampleName}-spectral-slices.csv`, [header, ...rows]);
  }

  function describeRoiLabel(ana) {
    if (ana.roiSource === 'auto') return `自动去黑栏 (${ana.roi.x0}..${ana.roi.x1}, ${ana.roi.y0}..${ana.roi.y1})`;
    if (ana.roiSource === 'custom') return `手动拉框 (${ana.roi.x0}..${ana.roi.x1}, ${ana.roi.y0}..${ana.roi.y1})`;
    return `对称去边 ${state.roiMarginPct}%`;
  }

  function buildDiagnosticText(ana) {
    const g = ana.grade;
    if (g.code === 'A') {
      return `薄膜发光/电致成像整体均匀性优异（Uniformity ${ana.uniformity.toFixed(1)}/100，强度变异系数 CV ${ana.cvPct.toFixed(1)}%），有效 ROI（${ana.roiWidth}×${ana.roiHeight} px）内仅检出 ${ana.defectCount} 处微小缺陷，累计缺陷面积占比 ${ana.defectPct.toFixed(2)}%。`;
    }
    if (g.code === 'B' && !ana.defectCount) return `均匀性 ${ana.uniformity.toFixed(1)}/100，当前阈值下未检出缺陷。`;
    if (g.code === 'B') {
      return `薄膜总体均匀性良好（Uniformity ${ana.uniformity.toFixed(1)}/100，CV ${ana.cvPct.toFixed(1)}%），共检出 ${ana.defectCount} 处局部异常区域（占比 ${ana.defectPct.toFixed(2)}%），建议关注最大单个缺陷区（#${ana.defects[0] ? ana.defects[0].id : 1}，占 ${ana.maxDefectPct.toFixed(2)}%）对应的局部成膜或清洗洁净度。`;
    }
    if (g.code === 'C') {
      return `检测到较明显的发光不均或离散缺陷（缺陷占比 ${ana.defectPct.toFixed(2)}%，共 ${ana.defectCount} 处，Uniformity ${ana.uniformity.toFixed(1)}/100），可能源自前驱体润湿不良、结晶针孔或局部微裂纹，建议排查旋涂/干燥温度场及基底表面处理。`;
    }
    return `缺陷面积占比偏高（${ana.defectPct.toFixed(2)}%，共 ${ana.defectCount} 处，Uniformity ${ana.uniformity.toFixed(1)}/100），存在大面积暗区或贯通型缺陷风险，不建议直接进入下游器件封装，需优先复核成膜工艺、前驱体过滤及界面接触状态。`;
  }

  function buildSpectralDiagText(mat, sa) {
    const shiftDir = Math.abs(sa.deltaPeakY) < 0.3 ? '基本稳定' : sa.deltaPeakY > 0 ? `红移/上移 +${fmtSmart(sa.deltaPeakY, 2)} ${mat.yUnit || ''}` : `蓝移/下移 ${fmtSmart(sa.deltaPeakY, 2)} ${mat.yUnit || ''}`;
    const extWord = sa.trackTrough ? '最强漂白谷' : '全局主峰';
    const fwhmPart = sa.vertFwhm != null ? `，当前切片半高宽 FWHM ≈ ${fmtSmart(sa.vertFwhm, 2)} ${mat.yUnit || ''}` : '';
    return `当前光谱矩阵视野覆盖 ${mat.xLabel} [${fmtSmart(sa.xPlotMin, 2)}, ${fmtSmart(sa.xPlotMax, 2)}] × ${mat.yLabel} [${fmtSmart(sa.yPlotMin, 2)}, ${fmtSmart(sa.yPlotMax, 2)}]。${extWord}位于 (${fmtSmart(sa.mainX, 2)}, ${fmtSmart(sa.mainY, 2)})，极值为 ${fmtSmart(sa.mainVal, 2)} ${mat.zUnit || ''}；沿 X 轴扫描主峰轨迹呈现${shiftDir}${fwhmPart}。`;
  }

  function buildPdfReportHtml() {
    const mat = state.defectMatrix;
    const ana = state.analysis;
    const meta = state.meta;
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });

    const rawUrl = renderSnapshotDataUrl('raw', null);
    const pseudoUrl = renderSnapshotDataUrl('pseudo', null);
    const overlayUrl = renderSnapshotDataUrl('overlay', null);

    const threshDesc = state.threshMode === 'otsu'
      ? `Otsu 自动 (${ana.threshold.toFixed(2)})`
      : state.threshMode === 'manual'
        ? `手动 ${state.manualPct}% (${ana.threshold.toFixed(2)})`
        : `均值 ${state.polarity === 'bright' ? '+' : '−'} ${state.kSigma.toFixed(1)}σ (${ana.threshold.toFixed(2)})`;

    const badgeCol = ana.grade.tone === 'pass' ? '#16A34A' : ana.grade.tone === 'warn' ? '#D97706' : '#DC2626';
    const badgeBg = ana.grade.tone === 'pass' ? '#DCFCE7' : ana.grade.tone === 'warn' ? '#FEF3C7' : '#FEE2E2';
    const topDefects = ana.defects.slice(0, 10);

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>${esc(meta.reportTitle || 'PL / EL 缺陷检测报告')} - ${esc(meta.sampleId || mat.sampleId)}</title>
  <style>
    @page { size: A4; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 14px 18px; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei UI", "Segoe UI", sans-serif; color: #111827; background: #fff; font-size: 11.5px; line-height: 1.45; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1E293B; padding-bottom: 10px; margin-bottom: 12px; }
    .hdr-org { font-size: 11px; font-weight: 700; letter-spacing: .04em; color: #4F46E5; text-transform: uppercase; }
    .hdr h1 { margin: 3px 0 2px; font-size: 19px; color: #0F172A; }
    .hdr-sub { font-size: 11px; color: #64748B; }
    .grade-pill { padding: 6px 12px; border-radius: 999px; font-weight: 800; font-size: 12.5px; color: ${badgeCol}; background: ${badgeBg}; border: 1px solid ${badgeCol}; white-space: nowrap; }
    .meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px 12px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 8px 10px; margin-bottom: 12px; font-size: 11px; }
    .meta-item small { display: block; color: #64748B; font-size: 10px; }
    .meta-item b { color: #0F172A; font-weight: 600; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 12px; }
    .kpi { border: 1px solid #E2E8F0; border-radius: 8px; padding: 8px 10px; background: #fff; }
    .kpi small { display: block; color: #64748B; font-size: 10.5px; font-weight: 600; }
    .kpi strong { display: block; font-size: 18px; color: #0F172A; margin: 2px 0; font-variant-numeric: tabular-nums; }
    .kpi span { font-size: 10px; color: #64748B; }
    .triad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 12px; }
    .fig { border: 1px solid #E2E8F0; border-radius: 8px; overflow: hidden; background: #F8FAFC; }
    .fig-cap { padding: 5px 8px; font-size: 10.5px; font-weight: 700; color: #334155; border-bottom: 1px solid #E2E8F0; background: #F1F5F9; }
    .fig img { display: block; width: 100%; height: 175px; object-fit: contain; background: #111; }
    .diag { border-left: 3.5px solid #4F46E5; background: #EEF2FF; padding: 8px 11px; border-radius: 0 8px 8px 0; margin-bottom: 12px; font-size: 11px; color: #1E1B4B; }
    .diag b { display: block; margin-bottom: 2px; font-size: 11.5px; }
    h2 { font-size: 12.5px; margin: 0 0 6px; color: #0F172A; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; margin-bottom: 10px; }
    th, td { border-bottom: 1px solid #E2E8F0; padding: 5px 6px; text-align: left; font-variant-numeric: tabular-nums; }
    th { background: #F8FAFC; color: #475569; font-weight: 700; }
    .r { text-align: right; }
    .foot { margin-top: 10px; padding-top: 8px; border-top: 1px solid #E2E8F0; display: flex; justify-content: space-between; font-size: 10px; color: #64748B; }
  </style>
</head>
<body>
  <header class="hdr">
    <div>
      <div class="hdr-org">${esc(meta.orgName || 'OptoDeck')}</div>
      <h1>${esc(meta.reportTitle || 'PL / EL 薄膜均匀性与缺陷检测报告')}</h1>
      <div class="hdr-sub">源文件：${esc(mat.sourceName)} · 生成时间：${esc(nowStr)}</div>
    </div>
    <div class="grade-pill">软件参考评级 · ${esc(ana.grade.grade)}</div>
  </header>

  <p>${esc(gradeRules)}</p>
  <section class="meta-grid">
    <div class="meta-item"><small>样品编号</small><b>${esc(meta.sampleId || mat.sampleId)}</b></div>
    <div class="meta-item"><small>检测设备 / 光源</small><b>${esc(meta.deviceName || '—')}</b></div>
    <div class="meta-item"><small>样品尺寸 / 分辨率</small><b>${ana.calibrated ? esc(meta.physW + '×' + meta.physH) + ' mm' : '未标定'} (${mat.width}×${mat.height} px)</b></div>
    <div class="meta-item"><small>检测口径与阈值</small><b>${esc(threshDesc)}</b></div>
    <div class="meta-item"><small>有效统计 ROI</small><b>${esc(describeRoiLabel(ana))} · ${ana.calibrated ? ana.roiAreaMm2.toFixed(1) + ' mm²' : ana.roiPx + ' px'}</b></div>
    <div class="meta-item"><small>分位数 P5 / P50 / P95</small><b>${ana.p5.toFixed(1)} / ${ana.p50.toFixed(1)} / ${ana.p95.toFixed(1)}</b></div>
    <div class="meta-item"><small>检测人员</small><b>${esc(meta.inspector || '—')}</b></div>
    <div class="meta-item"><small>备注说明</small><b>${esc(meta.note || '—')}</b></div>
  </section>

  <section class="kpi-grid">
    <div class="kpi"><small>缺陷面积占比</small><strong>${ana.defectPct.toFixed(2)}%</strong><span>${ana.defectPx.toLocaleString()} px${ana.calibrated ? ' · ' + (ana.defectPx * ana.pxAreaMm2).toFixed(2) + ' mm²' : ''}</span></div>
    <div class="kpi"><small>发光均匀性评分</small><strong>${ana.uniformity.toFixed(1)} / 100</strong><span>强度 CV = ${ana.cvPct.toFixed(1)}%</span></div>
    <div class="kpi"><small>检出缺陷数量</small><strong>${ana.defectCount} 处</strong><span>过滤阈值 ≥ ${state.minPixels} px</span></div>
    <div class="kpi"><small>最大单缺陷面积</small><strong>${ana.maxDefectPct.toFixed(2)}%</strong><span>${ana.calibrated ? ana.maxDefectMm2.toFixed(2) + ' mm²' : '尺寸未标定'}</span></div>
  </section>

  <section class="triad">
    <div class="fig"><div class="fig-cap">1. 原始灰度成像</div><img src="${rawUrl}" alt="Raw"></div>
    <div class="fig"><div class="fig-cap">2. 伪彩 Mapping (${esc(state.colormap)})</div><img src="${pseudoUrl}" alt="Pseudocolor"></div>
    <div class="fig"><div class="fig-cap">3. 缺陷轮廓与 Top 标定</div><img src="${overlayUrl}" alt="Overlay"></div>
  </section>

  <section class="diag">
    <b>自动计量学评估</b>
    <span>${esc(buildDiagnosticText(ana))}</span>
  </section>

  <h2>检出缺陷明细（Top ${topDefects.length} / 共 ${ana.defectCount} 处）</h2>
  <table>
    <thead>
      <tr>
        <th>编号</th>
        <th>质心坐标 (px)</th>
        <th class="r">像素面积 (px)</th>
        <th class="r">物理面积 (mm²)</th>
        <th class="r">面积占比 (%)</th>
        <th class="r">等效直径 (mm)</th>
        <th class="r">平均强度</th>
      </tr>
    </thead>
    <tbody>
      ${topDefects.length ? topDefects.map((d) => `
        <tr>
          <td><b>#${d.id}</b></td>
          <td>(${d.cx.toFixed(1)}, ${d.cy.toFixed(1)})</td>
          <td class="r">${d.pixels}</td>
          <td class="r">${d.areaMm2?.toFixed(3) ?? '—'}</td>
          <td class="r">${d.areaRatioPct.toFixed(3)}%</td>
          <td class="r">${d.eqDiamMm?.toFixed(3) ?? '—'}</td>
          <td class="r">${d.meanIntensity.toFixed(1)}</td>
        </tr>
      `).join('') : '<tr><td colspan="7" style="text-align:center;color:#64748B;padding:12px;">有效 ROI 区域内未检出超过最小面积阈值的缺陷</td></tr>'}
    </tbody>
  </table>

  <footer class="foot">
    <span>Generated by OptoDeck · Open-Source Optoelectronic Metrology Workbench</span>
    <span>Palette: ${esc(state.colormap)} · Stretch: P${state.pMin}–P${state.pMax}</span>
  </footer>
</body>
</html>`;
  }

  function buildSpectralPdfReportHtml() {
    const mat = state.spectralMatrix;
    const sa = state.specAnalysis;
    const meta = state.meta;
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    const heatmapUrl = renderSpectralSnapshotDataUrl(null, { width: 1560, height: 880, drawCrosshair: true });
    const vertSvg = buildSpectralSliceSvg(sa.vertSlice, {
      title: `Y 剖面 · 固定 X = ${fmtSmart(sa.pinX, 2)}`,
      xLabel: mat.yLabel,
      xScale: state.specYScale,
      linThresh: state.specLinThresh,
      pinX: sa.pinY,
      pinY: sa.pinZ,
      includeZero: sa.zeroAnchor || sa.symmetricZ,
      forReport: true,
    });
    const horizSvg = buildSpectralSliceSvg(sa.horizSlice, {
      title: `X 剖面 · 固定 Y = ${fmtSmart(sa.pinY, 2)}`,
      xLabel: mat.xLabel,
      xScale: state.specXScale,
      linThresh: state.specLinThresh,
      pinX: sa.pinX,
      pinY: sa.pinZ,
      includeZero: sa.zeroAnchor || sa.symmetricZ,
      color: '#0D9488',
      forReport: true,
    });

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>2D 光谱热图分析报告 - ${esc(meta.sampleId || mat.sampleId)}</title>
  <style>
    @page { size: A4; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 14px 18px; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei UI", "Segoe UI", sans-serif; color: #111827; background: #fff; font-size: 11.5px; line-height: 1.45; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1E293B; padding-bottom: 10px; margin-bottom: 12px; }
    .hdr-org { font-size: 11px; font-weight: 700; letter-spacing: .04em; color: #4F46E5; text-transform: uppercase; }
    .hdr h1 { margin: 3px 0 2px; font-size: 19px; color: #0F172A; }
    .hdr-sub { font-size: 11px; color: #64748B; }
    .pill { padding: 5px 12px; border-radius: 999px; font-weight: 700; font-size: 11.5px; color: #4F46E5; background: #EEF2FF; border: 1px solid #C7D2FE; white-space: nowrap; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 12px; }
    .kpi { border: 1px solid #E2E8F0; border-radius: 8px; padding: 8px 10px; }
    .kpi small { display: block; color: #64748B; font-size: 10.5px; font-weight: 600; }
    .kpi strong { display: block; font-size: 16px; color: #0F172A; margin: 2px 0; font-variant-numeric: tabular-nums; }
    .kpi span { font-size: 10px; color: #64748B; }
    .hero-fig { border: 1px solid #E2E8F0; border-radius: 8px; overflow: hidden; margin-bottom: 12px; background: #fff; }
    .hero-fig img { display: block; width: 100%; max-height: 360px; object-fit: contain; }
    .slices { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 12px; }
    .slice-card { border: 1px solid #E2E8F0; border-radius: 8px; padding: 8px; background: #F8FAFC; }
    .slice-card b { display: block; font-size: 11px; color: #334155; margin-bottom: 4px; }
    .diag { border-left: 3.5px solid #4F46E5; background: #EEF2FF; padding: 8px 11px; border-radius: 0 8px 8px 0; margin-bottom: 10px; font-size: 11px; color: #1E1B4B; }
    .foot { margin-top: 10px; padding-top: 8px; border-top: 1px solid #E2E8F0; display: flex; justify-content: space-between; font-size: 10px; color: #64748B; }
  </style>
</head>
<body>
  <header class="hdr">
    <div>
      <div class="hdr-org">${esc(meta.orgName || 'OptoDeck')}</div>
      <h1>2D 光谱热图与切片动力学分析报告</h1>
      <div class="hdr-sub">源文件：${esc(mat.sourceName)} · 样品：${esc(meta.sampleId || mat.sampleId)} · 生成时间：${esc(nowStr)}</div>
    </div>
    <div class="pill">${esc(mat.width)}×${esc(mat.height)} · ${esc(state.specColormap)}</div>
  </header>

  <section class="kpi-grid">
    <div class="kpi"><small>全局主峰坐标</small><strong>(${fmtSmart(sa.mainX, 2)}, ${fmtSmart(sa.mainY, 2)})</strong><span>${esc(mat.xLabel)} × ${esc(mat.yLabel)}</span></div>
    <div class="kpi"><small>强度极值范围</small><strong>${fmtSmart(sa.zMin, 2)} ~ ${fmtSmart(sa.zMax, 2)}</strong><span>主极值 ${fmtSmart(sa.mainVal, 2)} ${esc(mat.zUnit || '')}</span></div>
    <div class="kpi"><small>峰位漂移 ΔY</small><strong>${sa.deltaPeakY >= 0 ? '+' : ''}${fmtSmart(sa.deltaPeakY, 2)} ${esc(mat.yUnit || '')}</strong><span>${fmtSmart(sa.startPeakY, 1)} → ${fmtSmart(sa.endPeakY, 1)}</span></div>
    <div class="kpi"><small>当前准星切片</small><strong>(${fmtSmart(sa.pinX, 2)}, ${fmtSmart(sa.pinY, 2)})</strong><span>Z = ${fmtSmart(sa.pinZ, 2)}${sa.vertFwhm != null ? ` · FWHM ${fmtSmart(sa.vertFwhm, 1)}` : ''}</span></div>
  </section>

  <section class="hero-fig">
    <img src="${heatmapUrl}" alt="2D Spectral Heatmap">
  </section>

  <section class="slices">
    <div class="slice-card"><b>Y 剖面 · 固定 X = ${fmtSmart(sa.pinX, 2)} ${esc(mat.xUnit || '')}</b>${vertSvg}</div>
    <div class="slice-card"><b>X 剖面 · 固定 Y = ${fmtSmart(sa.pinY, 2)} ${esc(mat.yUnit || '')}</b>${horizSvg}</div>
  </section>

  <section class="diag">
    <b>自动光谱解析摘要</b>
    <div>${esc(buildSpectralDiagText(mat, sa))}</div>
  </section>

  <footer class="foot">
    <span>Generated by OptoDeck · 2D Spectral Heatmap & Cross-Section Workbench</span>
    <span>Scale: ${esc(sa.zScale)}${sa.symmetricZ ? ' (±Symmetric)' : ''} · Stretch: P${state.specPmin}–P${state.specPmax}</span>
  </footer>
</body>
</html>`;
  }

  async function exportPdfReport() {
    const isSpec = state.workMode === 'spectral';
    const html = isSpec ? buildSpectralPdfReportHtml() : buildPdfReportHtml();
    const mat = state.matrix;
    const sampleName = (state.meta.sampleId || mat.sampleId || 'OptoDeck').replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
    const defaultFileName = isSpec ? `${sampleName}-Spectral-Report.pdf` : `${sampleName}-Defect-Report.pdf`;

    if (window.optodeckDesktop && typeof window.optodeckDesktop.exportPdf === 'function') {
      return P.ui.saveDesktop(defaultFileName, () => window.optodeckDesktop.exportPdf({ html, defaultFileName }));
    }

    const win = window.open('', '_blank', 'width=960,height=1100');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => { try { win.print(); } catch (_e) { /* ignore */ } }, 350);
      P.ui.toast({ tone: 'info', title: '已生成 A4 打印报告视图', message: '在打印对话框选择「另存为 PDF」即可保存' });
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(iframe);
    iframe.contentDocument.open();
    iframe.contentDocument.write(html);
    iframe.contentDocument.close();
    setTimeout(() => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (_e) { /* ignore */ }
      setTimeout(() => iframe.remove(), 2000);
    }, 350);
  }

  /* ---------- File Ingestion ---------- */
  async function loadFile(file) {
    if (!file) return;
    const name = file.name || 'image';
    const ext = (name.toLowerCase().match(/\.([a-z0-9]+)$/) || ['', ''])[1];
    try {
      let mat = null;
      let isTextMatrix = false;
      if (ext === 'tif' || ext === 'tiff' || file.type === 'image/tiff') {
        if (!P.media || typeof P.media.decodeTiffToMatrix !== 'function') {
          throw new Error('TIFF 解码器尚未就绪');
        }
        const ab = await file.arrayBuffer();
        const decoded = P.media.decodeTiffToMatrix(ab);
        if (!decoded) throw new Error('不支持的 TIFF 压缩格式或位深（支持非压缩/PackBits 8/16/32-bit）');
        const axes = defaultAxes(decoded.width, decoded.height);
        mat = Object.assign(decoded, {
          xAxis: axes.xAxis,
          yAxis: axes.yAxis,
          xLabel: 'X (px)',
          yLabel: 'Y (px)',
          zLabel: '强度 (a.u.)',
          xUnit: 'px',
          yUnit: 'px',
          zUnit: 'a.u.',
          hasExplicitAxes: false,
          isDiverging: false,
          sourceName: name,
          sampleId: name.replace(/\.[^.]+$/, ''),
          sourceKind: `${decoded.bitDepth}-bit TIFF`,
        });
      } else if (['csv', 'tsv', 'txt', 'asc'].includes(ext)) {
        const text = await file.text();
        mat = parseMatrixText(text, name);
        isTextMatrix = true;
      } else {
        const url = URL.createObjectURL(file);
        try {
          const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('无法解码图片文件'));
            el.src = url;
          });
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          if (!w || !h) throw new Error('图片尺寸无效');
          const cv = document.createElement('canvas');
          cv.width = w;
          cv.height = h;
          const ctx = cv.getContext('2d');
          ctx.drawImage(img, 0, 0);
          const rgba = ctx.getImageData(0, 0, w, h).data;
          const data = new Float32Array(w * h);
          let min = Infinity, max = -Infinity;
          for (let i = 0; i < w * h; i++) {
            const o = i * 4;
            const lum = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
            data[i] = lum;
            if (lum < min) min = lum;
            if (lum > max) max = lum;
          }
          const axes = defaultAxes(w, h);
          mat = {
            width: w,
            height: h,
            data,
            min,
            max,
            xAxis: axes.xAxis,
            yAxis: axes.yAxis,
            xLabel: 'X (px)',
            yLabel: 'Y (px)',
            zLabel: '亮度 (0–255)',
            xUnit: 'px',
            yUnit: 'px',
            zUnit: 'a.u.',
            hasExplicitAxes: false,
            isDiverging: false,
            sourceName: name,
            sampleId: name.replace(/\.[^.]+$/, ''),
            sourceKind: '标准灰度/彩色图像',
          };
        } finally {
          URL.revokeObjectURL(url);
        }
      }

      const routeToSpectral = (isTextMatrix && (state.workMode === 'spectral' || mat.hasExplicitAxes));
      if (routeToSpectral) {
        const limit = mat.width * mat.height <= MAX_SPECTRAL_PX ? MAX_SPECTRAL_DIM : MAX_WORK_DIM;
        state.spectralMatrix = downsampleMatrix(mat, limit);
        state.workMode = 'spectral';
        state.specRoi = null;
        state.specViewXMin = '';
        state.specViewXMax = '';
        state.specViewYMin = '';
        state.specViewYMax = '';
        state.specPin = null;
        state.specZMin = '';
        state.specZMax = '';
        if (state.spectralMatrix.isDiverging) {
          applyTaPublicationPreset(state.spectralMatrix, { pubWhite: false });
        } else {
          if (state.specColormap === 'rdbu') state.specColormap = 'inferno';
          state.specSymmetricZ = false;
          state.specZeroAnchor = false;
          state.specXScale = 'linear';
          state.specYScale = 'linear';
          state.specShowRidge = true;
          state.specShowGrid = true;
        }
        resetSampleMeta(state.spectralMatrix);
        render(document.getElementById('view'));
        P.ui.toast({
          tone: 'success',
          title: '已载入 2D 光谱矩阵',
          message: `${state.spectralMatrix.sourceName} (${state.spectralMatrix.width}×${state.spectralMatrix.height})`,
        });
        return;
      }

      state.defectMatrix = downsampleMatrix(mat, MAX_WORK_DIM);
      state.workMode = 'defect';
      state.lastAutoTrim = null;

      let toastExtra = '';
      if (state.autoStripOnLoad) {
        const trim = detectBlackBarRoi(state.defectMatrix);
        if (trim.trimmed) {
          state.roiMode = 'auto';
          state.customRoi = { x0: trim.x0, y0: trim.y0, x1: trim.x1, y1: trim.y1 };
          state.lastAutoTrim = trim;
          toastExtra = ` · 已自动去黑栏 (${trim.reason})`;
        } else {
          state.roiMode = 'margin';
          state.customRoi = null;
        }
      } else {
        state.roiMode = 'margin';
        state.customRoi = null;
      }

      resetSampleMeta(state.defectMatrix);
      render(document.getElementById('view'));
      P.ui.toast({
        tone: 'success',
        title: '已载入成像数据',
        message: `${state.defectMatrix.sourceName} (${state.defectMatrix.width}×${state.defectMatrix.height})${toastExtra}`,
      });
    } catch (err) {
      P.ui.toast({ tone: 'error', title: '文件解析失败', message: String(err && err.message || err) });
    }
  }

  /* ---------- UI View Renderers (Defect Mode & Spectral Heatmap Mode) ---------- */
  function formatRoiBadgeText(mat, ana) {
    const pct = ((ana.roiPx / Math.max(1, ana.totalPx)) * 100).toFixed(1);
    if (ana.roiSource === 'auto') {
      const tag = state.lastAutoTrim && state.lastAutoTrim.reason ? state.lastAutoTrim.reason : `${ana.roiWidth}×${ana.roiHeight} px`;
      return `自动去黑栏 · ${tag} (保留 ${pct}%)`;
    }
    if (ana.roiSource === 'custom') {
      return `手动拉框 ROI · ${ana.roiWidth}×${ana.roiHeight} px (${pct}%)`;
    }
    return `对称去边 ${state.roiMarginPct}% · ${ana.roiWidth}×${ana.roiHeight} px (${pct}%)`;
  }

  function renderDefectModeBody(mat, ana) {
    const { icon } = P;
    const isTriad = state.viewMode === 'triad';
    const gradeCls = ana.grade.tone;

    return `
      <section class="card map-ingest-card">
        <div class="dropzone compact" id="mapDropzone">
          <input type="file" accept=".png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.csv,.tsv,.txt,.asc,image/*" hidden id="mapFileInput">
          ${icon('upload')}
          <div>
            <b>拖入或点击上传 PL / EL 原图或 2D 强度矩阵</b>
            <small>支持 PNG / JPG / BMP / 8·16·32-bit TIFF / CSV·TXT 矩阵 · 当前：${esc(mat.sourceName)} (${mat.width}×${mat.height} px · ${esc(mat.sourceKind)})</small>
          </div>
          <span class="map-grade-badge ${gradeCls}" id="mapGradeTop">参考 · ${esc(ana.grade.grade)}</span>
        </div>
        <details class="muted" style="margin-top:10px;font-size:13px">
          <summary style="cursor:pointer">软件参考评级依据</summary>
          <p>${esc(gradeRules)}</p>
        </details>
      </section>

      <section class="grid-4 mt" id="mapKpiGrid" aria-label="缺陷计量指标">
        <article class="card kpi">
          <div class="k-glow" style="background:var(--red)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#FF6961,#FF3B30)">${icon('mapping', 'sm')}</span><span>缺陷面积占比</span></div>
          <div class="k-val" id="mkDefectPct">${ana.defectPct.toFixed(2)}<small>%</small></div>
          <div class="k-foot" id="mkDefectPx">${ana.defectPx.toLocaleString()} px${ana.calibrated ? ' · ' + (ana.defectPx * ana.pxAreaMm2).toFixed(2) + ' mm²' : ''}</div>
        </article>
        <article class="card kpi">
          <div class="k-glow" style="background:var(--green)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#4CD964,#28A745)">${icon('gauge', 'sm')}</span><span>发光均匀性评分</span></div>
          <div class="k-val" id="mkUnif">${ana.uniformity.toFixed(1)}<small>/100</small></div>
          <div class="k-foot" id="mkCv">强度 CV ${ana.cvPct.toFixed(1)}% · P50 ${ana.p50.toFixed(1)}</div>
        </article>
        <article class="card kpi">
          <div class="k-glow" style="background:var(--orange)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#FFB340,#FF9500)">${icon('filter', 'sm')}</span><span>检出缺陷数量</span></div>
          <div class="k-val" id="mkCount">${ana.defectCount}<small>处</small></div>
          <div class="k-foot" id="mkMinPx">已过滤 &lt; ${state.minPixels} px 噪点</div>
        </article>
        <article class="card kpi">
          <div class="k-glow" style="background:var(--indigo)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#7A77FF,#5856D6)">${icon('zoomIn', 'sm')}</span><span>最大单缺陷面积</span></div>
          <div class="k-val" id="mkMaxArea">${ana.maxDefectPct.toFixed(2)}<small>%</small></div>
          <div class="k-foot" id="mkMaxMm">${ana.calibrated ? ana.maxDefectMm2.toFixed(2) + ' mm² · ' + areaCaption(ana) : '尺寸未标定'}</div>
        </article>
      </section>

      <div class="map-workspace mt">
        <aside class="card map-controls">
          <div class="card-head" style="margin-bottom:8px">
            <div><h3>成像与分割参数</h3><p>实时调参，直方图与统计同步刷新</p></div>
            <button class="gbtn plain sm" type="button" id="mapResetBtn">${icon('reset', 'sm')}<span>重置</span></button>
          </div>

          <div class="field">
            <label>伪彩配色 (LUT)</label>
            <div class="chips" style="gap:6px">
              ${['inferno', 'viridis', 'plasma', 'magma', 'turbo', 'gray'].map((cm) => `
                <button type="button" class="chip sm ${state.colormap === cm ? 'on' : ''}" data-cmap="${cm}">${CMAP_LABELS[cm]}</button>
              `).join('')}
            </div>
          </div>

          <div class="map-ctrl-row mt">
            <label><span>对比度下限 P<sub>min</sub></span> <b id="lblPmin">${state.pMin}%</b></label>
            <input type="range" min="0" max="20" step="0.5" value="${state.pMin}" id="rngPmin">
          </div>
          <div class="map-ctrl-row">
            <label><span>对比度上限 P<sub>max</sub></span> <b id="lblPmax">${state.pMax}%</b></label>
            <input type="range" min="80" max="100" step="0.5" value="${state.pMax}" id="rngPmax">
          </div>

          <div class="field mt">
            <label>缺陷极性与分割模式</label>
            <div id="mapPolaritySlot"></div>
            <div id="mapThreshSlot" style="margin-top:6px"></div>
          </div>

          <div class="map-ctrl-row ${state.threshMode === 'sigma' ? '' : 'hidden'}" id="ctrlSigmaWrap">
            <label>灵敏度系数 kσ <b id="lblKsigma">${state.kSigma.toFixed(1)}σ</b></label>
            <input type="range" min="0.5" max="4.0" step="0.1" value="${state.kSigma}" id="rngKsigma">
          </div>

          <div class="map-ctrl-row ${state.threshMode === 'manual' ? '' : 'hidden'}" id="ctrlManualWrap">
            <label>手动归一化阈值 <b id="lblManual">${state.manualPct}%</b></label>
            <input type="range" min="5" max="95" step="1" value="${state.manualPct}" id="rngManual">
          </div>

          <div class="map-ctrl-row">
            <label>最小缺陷面积 <b id="lblMinPx">${state.minPixels} px</b></label>
            <input type="range" min="1" max="200" step="1" value="${state.minPixels}" id="rngMinPx">
          </div>

          <div class="map-roi-box mt">
            <div class="map-roi-head">
              <span>${icon('crop', 'sm')} 有效 ROI 与自动去黑栏</span>
            </div>
            <div class="map-roi-actions">
              <button class="gbtn tinted sm" type="button" id="mapAutoBarBtn">${icon('sparkle', 'sm')}<span>自动去黑栏</span></button>
              <button class="gbtn plain sm" type="button" id="mapClearRoiBtn">${icon('reset', 'sm')}<span>重置全图</span></button>
            </div>
            <label class="map-roi-toggle">
              <input type="checkbox" id="mapAutoStripChk" ${state.autoStripOnLoad ? 'checked' : ''}>
              <span>导入图像时自动剔除黑栏 / 仪器信息条</span>
            </label>
            <div class="map-roi-badge" id="mapRoiBadge">${esc(formatRoiBadgeText(mat, ana))}</div>
            <div class="map-ctrl-row" style="margin-top:6px">
              <label>对称边缘裁切 <b id="lblRoi">${state.roiMarginPct}%</b></label>
              <input type="range" min="0" max="15" step="1" value="${state.roiMarginPct}" id="rngRoi">
            </div>
          </div>

          <div class="map-hist-box mt" id="mapHistBox"></div>

          <details class="disclosure mt ${state.reportOpen ? 'expanded' : ''}" ${state.reportOpen ? 'open' : ''} id="mapReportCfg">
            <summary>
              ${icon('doc', 'sm')}
              <span>PDF 报告抬头与样品物理尺寸</span>
              ${icon('chevR', 'chev')}
            </summary>
            <div class="d-body"><div>
              <div class="map-meta-form">
                <div class="field"><label>机构 / 厂商抬头</label><input class="input" id="rmOrg" value="${esc(state.meta.orgName)}"></div>
                <div class="field"><label>报告主标题</label><input class="input" id="rmTitle" value="${esc(state.meta.reportTitle)}"></div>
                <div class="field"><label>样品编号</label><input class="input" id="rmSample" value="${esc(state.meta.sampleId)}"></div>
                <div class="field"><label>设备 / 光源型号</label><input class="input" id="rmDevice" value="${esc(state.meta.deviceName)}"></div>
                <div class="map-dim-pair">
                  <div class="field"><label>样品宽度 (mm)</label><input class="input" id="rmW" type="number" min="0.1" step="any" placeholder="未标定" value="${esc(state.meta.physW)}"></div>
                  <div class="field"><label>样品高度 (mm)</label><input class="input" id="rmH" type="number" min="0.1" step="any" placeholder="未标定" value="${esc(state.meta.physH)}"></div>
                </div>
                <div class="field"><label>检测人员 / 备注</label><input class="input" id="rmNote" value="${esc(state.meta.note)}" placeholder="可选：检测员或工艺备注"></div>
              </div>
            </div></div>
          </details>
        </aside>

        <section class="card map-stage-card">
          <div class="card-head" style="flex-wrap:wrap;gap:10px">
            <div>
              <h3>实时成像与缺陷分析视图</h3>
              <p id="mapInspectText">移动鼠标读取强度 · 左键拖拽直接拉框设定 ROI · 双击画布还原视野</p>
            </div>
            <div class="tools" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <div id="mapViewModeSlot"></div>
              <button type="button" class="chip sm ${state.showBoxes ? 'on' : ''}" id="mapBoxToggle">Top-10 标定框</button>
            </div>
          </div>

          <div class="map-canvas-grid ${isTriad ? 'triad' : 'single'}" id="mapCanvasGrid">
            ${isTriad ? `
              <div class="map-panel">
                <div class="map-panel-head"><span>1. 原始灰度图像</span><small id="lblPanelRange">P${state.pMin}–P${state.pMax}</small></div>
                <div class="map-cv-wrap"><canvas id="cvRaw" data-map-cv="raw"></canvas><div class="map-roi-ghost hidden"></div></div>
              </div>
              <div class="map-panel">
                <div class="map-panel-head"><span>2. 伪彩 Mapping + 色标</span><small id="lblPanelCmap">${esc(state.colormap)}</small></div>
                <div class="map-cv-wrap"><canvas id="cvPseudo" data-map-cv="pseudo"></canvas><div class="map-roi-ghost hidden"></div></div>
              </div>
              <div class="map-panel">
                <div class="map-panel-head"><span>3. 缺陷轮廓与标定</span><small id="lblPanelDefect">${ana.defectCount} 处 · ${ana.defectPct.toFixed(2)}%</small></div>
                <div class="map-cv-wrap"><canvas id="cvOverlay" data-map-cv="overlay"></canvas><div class="map-roi-ghost hidden"></div></div>
              </div>
            ` : `
              <div class="map-panel single">
                <div class="map-panel-head">
                  <span>${state.viewMode === 'raw' ? '原始灰度图像' : state.viewMode === 'pseudo' ? `伪彩 Mapping (${esc(state.colormap)})` : '缺陷检测与轮廓叠加'}</span>
                  <small>${mat.width}×${mat.height} px</small>
                </div>
                <div class="map-cv-wrap"><canvas id="cvSingle" data-map-cv="${esc(state.viewMode)}"></canvas><div class="map-roi-ghost hidden"></div></div>
              </div>
            `}
          </div>

          <div class="callout mt" id="mapDiagCallout">
            ${icon('info')}
            <div id="mapDiagText">${esc(buildDiagnosticText(ana))}</div>
          </div>
        </section>
      </div>

      <section class="card mt">
        <div class="card-head">
          <div>
            <h3>检出缺陷统计表（按面积降序 Top 10）</h3>
            <p id="mapTblSub">共检出 ${ana.defectCount} 处缺陷，${areaCaption(ana)}</p>
          </div>
          <div class="tools">
            <button class="gbtn plain sm" type="button" data-map-exp="csv">${icon('download', 'sm')}<span>导出缺陷 CSV</span></button>
          </div>
        </div>
        <div class="tbl-wrap" id="mapDefectsTblWrap"></div>
      </section>
    `;
  }

  function renderSpectralModeBody(mat, sa) {
    const { icon } = P;
    const xAxis = mat.xAxis || defaultAxes(mat.width, mat.height).xAxis;
    const yAxis = mat.yAxis || defaultAxes(mat.width, mat.height).yAxis;
    const xFullMin = Math.min(xAxis[0], xAxis[mat.width - 1]);
    const xFullMax = Math.max(xAxis[0], xAxis[mat.width - 1]);
    const yFullMin = Math.min(yAxis[0], yAxis[mat.height - 1]);
    const yFullMax = Math.max(yAxis[0], yAxis[mat.height - 1]);

    return `
      <section class="card map-ingest-card">
        <div class="dropzone compact" id="mapDropzone">
          <input type="file" accept=".csv,.tsv,.txt,.asc,.png,.jpg,.jpeg,.tif,.tiff" hidden id="mapFileInput">
          ${icon('heatmap')}
          <div>
            <b>拖入或点击上传 2D 光谱矩阵（时间–波长 PL、TA ΔA、XYZ 网格）</b>
            <small>支持含首行首列坐标轴 CSV/TXT、3 列 XYZ 网格或纯二维数值矩阵 · 当前：${esc(mat.sourceName)} (${mat.width}×${mat.height} · ${esc(mat.sourceKind)})</small>
          </div>
          <span class="map-grade-badge pass" id="specZoomBadge">${sa.isCropped ? `裁剪视野 ${sa.roi.x1 - sa.roi.x0}×${sa.roi.y1 - sa.roi.y0}` : `全谱视野 ${mat.width}×${mat.height}`}</span>
        </div>
      </section>

      <section class="grid-4 mt" id="specKpiGrid" aria-label="2D 光谱关键指标">
        <article class="card kpi">
          <div class="k-glow" style="background:var(--indigo)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#7A77FF,#5856D6)">${icon('heatmap', 'sm')}</span><span>全局主峰坐标</span></div>
          <div class="k-val" id="skMainCoord">${fmtSmart(sa.mainX, 1)}<small> / ${fmtSmart(sa.mainY, 1)}</small></div>
          <div class="k-foot" id="skMainSub">${esc(mat.xLabel)} × ${esc(mat.yLabel)}</div>
        </article>
        <article class="card kpi">
          <div class="k-glow" style="background:var(--orange)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#FFB340,#FF9500)">${icon('bolt', 'sm')}</span><span>强度极值范围</span></div>
          <div class="k-val" id="skRange">${fmtSmart(sa.mainVal, 2)}<small>${esc(mat.zUnit || '')}</small></div>
          <div class="k-foot" id="skMinMax">Min ${fmtSmart(sa.zMin, 2)} · Max ${fmtSmart(sa.zMax, 2)}</div>
        </article>
        <article class="card kpi">
          <div class="k-glow" style="background:var(--teal)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#40C8E0,#007AFF)">${icon('wave', 'sm')}</span><span>峰位漂移 ΔY</span></div>
          <div class="k-val" id="skShift">${sa.deltaPeakY >= 0 ? '+' : ''}${fmtSmart(sa.deltaPeakY, 2)}<small>${esc(mat.yUnit || '')}</small></div>
          <div class="k-foot" id="skShiftSub">${fmtSmart(sa.startPeakY, 1)} → ${fmtSmart(sa.endPeakY, 1)}</div>
        </article>
        <article class="card kpi">
          <div class="k-glow" style="background:var(--pink)"></div>
          <div class="k-top"><span class="k-icon" style="background:linear-gradient(145deg,#FF5E7E,#FF2D55)">${icon('zoomIn', 'sm')}</span><span>准星切片强度</span></div>
          <div class="k-val" id="skPinZ">${fmtSmart(sa.pinZ, 2)}<small>${esc(mat.zUnit || '')}</small></div>
          <div class="k-foot" id="skPinSub">X=${fmtSmart(sa.pinX, 2)} · Y=${fmtSmart(sa.pinY, 2)}${sa.vertFwhm != null ? ` · FWHM ${fmtSmart(sa.vertFwhm, 1)}` : ''}</div>
        </article>
      </section>

      <div class="map-workspace mt">
        <aside class="card map-controls">
          <div class="card-head" style="margin-bottom:8px">
            <div><h3>热图渲染与坐标设置</h3><p>点击热图锁定剖面 · 拉框局部放大</p></div>
            <button class="gbtn plain sm" type="button" id="specResetBtn">${icon('reset', 'sm')}<span>重置</span></button>
          </div>

          <div class="field">
            <label>科学配色方案 (LUT)</label>
            <div class="chips" style="gap:6px">
              ${['inferno', 'viridis', 'plasma', 'magma', 'turbo', 'rdbu', 'cividis', 'gray'].map((cm) => `
                <button type="button" class="chip sm ${state.specColormap === cm ? 'on' : ''}" data-spec-cmap="${cm}">${CMAP_LABELS[cm]}</button>
              `).join('')}
            </div>
          </div>

          <div class="field mt">
            <label>强度映射尺度与零点锁定</label>
            <div id="specZScaleSlot"></div>
            <div class="map-chip-row mt-sm">
              <button type="button" class="chip sm ${state.specZeroAnchor ? 'on' : ''}" id="specZeroAnchorBtn">零点锁白 (±非对称)</button>
              <button type="button" class="chip sm ${state.specSymmetricZ ? 'on' : ''}" id="specSymZBtn">零点对称 ±Z</button>
              <button type="button" class="chip sm ${state.specSmooth ? 'on' : ''}" id="specSmoothBtn">双线性平滑</button>
            </div>
            <div class="map-z-pair mt-sm">
              <input class="input" id="spZMin" type="number" step="any" placeholder="Z min (自动)" value="${esc(state.specZMin)}">
              <input class="input" id="spZMax" type="number" step="any" placeholder="Z max (自动)" value="${esc(state.specZMax)}">
              <button type="button" class="gbtn plain sm" id="spZAutoBtn">自动</button>
            </div>
          </div>

          <div class="map-ctrl-row mt">
            <label><span>伪彩下限 P<sub>min</sub></span> <b id="lblSpecPmin">${state.specPmin}%</b></label>
            <input type="range" min="0" max="25" step="0.5" value="${state.specPmin}" id="rngSpecPmin">
          </div>
          <div class="map-ctrl-row">
            <label><span>伪彩上限 P<sub>max</sub></span> <b id="lblSpecPmax">${state.specPmax}%</b></label>
            <input type="range" min="75" max="100" step="0.5" value="${state.specPmax}" id="rngSpecPmax">
          </div>

          <div class="field mt">
            <label>坐标轴尺度（解决 0–6000 ps 压缩）</label>
            <div id="specXScaleSlot"></div>
            <div id="specYScaleSlot" style="margin-top:6px"></div>
            <div class="map-linlog-bar ${state.specXScale === 'linlog' || state.specYScale === 'linlog' ? '' : 'hidden'}" id="specLinThreshWrap">
              <span>Lin-Log 阈值 T</span>
              <div class="map-linlog-chips">
                ${[1, 2, 5, 10].map((tv) => `
                  <button type="button" class="chip sm ${Number(state.specLinThresh) === tv ? 'on' : ''}" data-lin-t="${tv}">${tv}</button>
                `).join('')}
                <input class="input" id="spLinThresh" type="number" min="0.01" step="any" value="${esc(state.specLinThresh)}">
              </div>
            </div>
          </div>

          <div class="field mt">
            <label>显示坐标轴范围（非破坏性裁剪）</label>
            <div class="map-range-row">
              <span>X 范围</span>
              <input class="input" id="spViewXMin" type="number" step="any" placeholder="${fmtSmart(xFullMin, 2)}" value="${esc(state.specViewXMin)}">
              <em>~</em>
              <input class="input" id="spViewXMax" type="number" step="any" placeholder="${fmtSmart(xFullMax, 2)}" value="${esc(state.specViewXMax)}">
            </div>
            <div class="map-range-row" style="margin-top:6px">
              <span>Y 范围</span>
              <input class="input" id="spViewYMin" type="number" step="any" placeholder="${fmtSmart(yFullMin, 2)}" value="${esc(state.specViewYMin)}">
              <em>~</em>
              <input class="input" id="spViewYMax" type="number" step="any" placeholder="${fmtSmart(yFullMax, 2)}" value="${esc(state.specViewYMax)}">
            </div>
            <div class="map-range-actions">
              <button type="button" class="gbtn tinted sm" id="spApplyViewBtn">应用显示范围</button>
              <button type="button" class="gbtn plain sm" id="spResetViewBtn">重置全谱</button>
            </div>
          </div>

          <div class="field mt">
            <label>矩阵方向与图层叠加</label>
            <div class="map-chip-row">
              <button type="button" class="chip sm" id="specTransposeBtn">${icon('swap', 'sm')} 转置 X↔Y</button>
              <button type="button" class="chip sm ${state.specFlipY ? 'on' : ''}" id="specFlipYBtn">翻转 Y 轴</button>
              <button type="button" class="chip sm ${state.specShowRidge ? 'on' : ''}" id="specRidgeBtn">峰位轨迹</button>
              <button type="button" class="chip sm ${state.specShowGrid ? 'on' : ''}" id="specGridBtn">网格线</button>
              <button type="button" class="chip sm ${sa.isCropped ? '' : 'hidden'}" id="specUnzoomBtn">还原全谱</button>
            </div>
            <label class="map-roi-toggle">
              <input type="checkbox" id="specCleanExpChk" ${state.specCleanExport ? 'checked' : ''}>
              <span>导出纯净论文 PNG（白底·无准星与页脚）</span>
            </label>
          </div>

          <details class="disclosure mt ${state.specAxesOpen ? 'expanded' : ''}" ${state.specAxesOpen ? 'open' : ''} id="specAxesCfg">
            <summary>
              ${icon('edit', 'sm')}
              <span>坐标轴标题 / 报告设置与校准</span>
              ${icon('chevR', 'chev')}
            </summary>
            <div class="d-body"><div>
              <div class="map-meta-form">
                <div class="field"><label>X 轴名称</label><input class="input" id="spXLabel" value="${esc(mat.xLabel)}"></div>
                <div class="field"><label>Y 轴名称</label><input class="input" id="spYLabel" value="${esc(mat.yLabel)}"></div>
                <div class="field"><label>Z 强度名称</label><input class="input" id="spZLabel" value="${esc(mat.zLabel)}"></div>
                <div class="field"><label>机构抬头</label><input class="input" id="rmOrg" value="${esc(state.meta.orgName)}"></div>
                <div class="field"><label>样品编号</label><input class="input" id="rmSample" value="${esc(state.meta.sampleId)}"></div>
                <div class="field"><label style="margin-top:4px">无坐标轴矩阵校准（覆盖原始刻度，TA 含轴数据无需修改）</label></div>
                <div class="map-dim-pair">
                  <div class="field"><label>校准 X 起点</label><input class="input" id="spX0" type="number" step="any" value="${xFullMin}"></div>
                  <div class="field"><label>校准 X 终点</label><input class="input" id="spX1" type="number" step="any" value="${xFullMax}"></div>
                </div>
                <div class="map-dim-pair">
                  <div class="field"><label>校准 Y 起点</label><input class="input" id="spY0" type="number" step="any" value="${yFullMin}"></div>
                  <div class="field"><label>校准 Y 终点</label><input class="input" id="spY1" type="number" step="any" value="${yFullMax}"></div>
                </div>
                <button type="button" class="gbtn plain sm" id="spApplyAxesBtn">覆盖底层物理刻度</button>
              </div>
            </div></div>
          </details>
        </aside>

        <section class="card map-stage-card">
          <div class="card-head" style="flex-wrap:wrap;gap:10px">
            <div>
              <h3>2D 光谱热图与实时十字准星切片</h3>
              <p id="specInspectText">单击热图锁定 1D 切片位置 · 拖拽拉框局部放大 · 双击恢复全谱</p>
            </div>
            <div class="tools" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <button class="gbtn tinted sm" type="button" id="specTaPresetBtn">${icon('pulse', 'sm')}<span>TA 论文预设</span></button>
              <button type="button" class="chip sm ${state.specPubTheme ? 'on' : ''}" id="specPubThemeBtn">白底预览</button>
              <button class="gbtn plain sm" type="button" id="specPinPeakBtn">${icon('sparkle', 'sm')}<span>对齐全局主峰</span></button>
              <button class="gbtn plain sm" type="button" data-map-exp="specCsv">${icon('download', 'sm')}<span>切片 CSV</span></button>
            </div>
          </div>

          <div class="map-spec-canvas-wrap ${state.specPubTheme ? 'pub-light' : ''}" id="specCanvasWrap">
            <canvas id="cvSpectral" width="920" height="520"></canvas>
            <div class="map-roi-ghost hidden" id="specRoiGhost"></div>
          </div>

          <div class="map-slice-grid mt" id="specSliceGrid">
            <div class="map-slice-card">
              <div class="map-panel-head">
                <span id="specSliceYTitle">Y 剖面 · 固定 X = ${fmtSmart(sa.pinX, 2)}</span>
                <small id="specSliceYMeta">峰位 ${fmtSmart(sa.vertPeakX, 1)}${sa.vertFwhm != null ? ` · FWHM ${fmtSmart(sa.vertFwhm, 1)}` : ''}</small>
              </div>
              <div class="map-slice-svg" id="specSliceYSvg"></div>
            </div>
            <div class="map-slice-card">
              <div class="map-panel-head">
                <span id="specSliceXTitle">X 剖面 · 固定 Y = ${fmtSmart(sa.pinY, 2)}</span>
                <small id="specSliceXMeta">范围 ${fmtSmart(sa.horizMin, 2)} ~ ${fmtSmart(sa.horizMax, 2)}</small>
              </div>
              <div class="map-slice-svg" id="specSliceXSvg"></div>
            </div>
          </div>

          <div class="callout mt" id="specDiagCallout">
            ${icon('info')}
            <div id="specDiagText">${esc(buildSpectralDiagText(mat, sa))}</div>
          </div>
        </section>
      </div>
    `;
  }

  function render(root) {
    if (!root) return;
    ensureDataLoaded();
    const { icon } = P;
    const isSpec = state.workMode === 'spectral';

    const headerActions = isSpec ? `
      <button class="gbtn plain sm" type="button" data-spec-demo="insitu_pl">${icon('sparkle', 'sm')}<span>原位 PL 示例</span></button>
      <button class="gbtn plain sm" type="button" data-spec-demo="ta_map">${icon('pulse', 'sm')}<span>瞬态吸收 TA 示例</span></button>
      <button class="gbtn glass sm" type="button" data-map-exp="specPng">${icon('image', 'sm')}<span>热图 PNG</span></button>
      <button class="gbtn glass sm" type="button" data-map-exp="specCsv">${icon('download', 'sm')}<span>切片 CSV</span></button>
      <button class="gbtn tinted" type="button" data-map-exp="pdf">${icon('pdf', 'sm')}<span>导出 PDF 报告</span></button>
    ` : `
      <button class="gbtn plain sm" type="button" data-map-demo="defect">${icon('sparkle', 'sm')}<span>缺陷薄膜示例</span></button>
      <button class="gbtn plain sm" type="button" data-map-demo="uniform">${icon('check', 'sm')}<span>高均匀示例</span></button>
      <button class="gbtn glass sm" type="button" data-map-exp="pseudo">${icon('image', 'sm')}<span>伪彩 PNG</span></button>
      <button class="gbtn glass sm" type="button" data-map-exp="overlay">${icon('download', 'sm')}<span>缺陷 PNG</span></button>
      <button class="gbtn tinted" type="button" data-map-exp="pdf">${icon('pdf', 'sm')}<span>导出 PDF 报告</span></button>
    `;

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="large-title">${isSpec ? '2D 光谱热图与动力学切片分析' : 'PL / EL 伪彩 Mapping 与缺陷统计'}</h1>
          <p class="page-sub">${isSpec
            ? '拖入时间–波长原位 PL、瞬态吸收 TA ΔA 或 XYZ 矩阵，实时交互生成 2D 热图、峰位追踪与 1D 剖面切片。'
            : '拖入黑白 PL/EL 图像、16-bit TIFF 或 2D 数值矩阵，支持自动去黑栏与鼠标拉框 ROI，生成伪彩与 A4 PDF 报告。'}</p>
        </div>
        <div class="page-actions">${headerActions}</div>
      </div>

      <div class="map-mode-bar">
        <div id="mapWorkModeSlot"></div>
      </div>

      ${isSpec
        ? renderSpectralModeBody(state.spectralMatrix, state.specAnalysis)
        : renderDefectModeBody(state.defectMatrix, state.analysis)}
    `;

    bindEvents(root);
    if (isSpec) {
      drawSpectralAll(root);
      refreshSpectralReadouts(root);
    } else {
      drawAllCanvases(root);
      refreshDynamicReadouts(root);
    }
  }

  function drawAllCanvases(root) {
    const mat = state.defectMatrix;
    const ana = state.analysis;
    if (state.viewMode === 'triad') {
      const r = root.querySelector('#cvRaw');
      const p = root.querySelector('#cvPseudo');
      const o = root.querySelector('#cvOverlay');
      if (r) renderMatrixToCanvas(r, mat, ana, 'raw', { colorbar: false, drawRoi: true });
      if (p) renderMatrixToCanvas(p, mat, ana, 'pseudo', { colorbar: true, drawRoi: true });
      if (o) renderMatrixToCanvas(o, mat, ana, 'overlay', { colorbar: false, drawRoi: true });
    } else {
      const s = root.querySelector('#cvSingle');
      if (s) renderMatrixToCanvas(s, mat, ana, state.viewMode, { colorbar: state.viewMode !== 'raw', drawRoi: true });
    }
  }

  function refreshDynamicReadouts(root) {
    const { $ } = P;
    const mat = state.defectMatrix;
    const ana = state.analysis;

    const topGrade = $('#mapGradeTop', root);
    if (topGrade) {
      topGrade.className = `map-grade-badge ${ana.grade.tone}`;
      topGrade.textContent = '参考 · ' + ana.grade.grade;
    }
    const setHtml = (id, html) => { const el = $(id, root); if (el) el.innerHTML = html; };
    const setText = (id, txt) => { const el = $(id, root); if (el) el.textContent = txt; };

    setHtml('#mkDefectPct', `${ana.defectPct.toFixed(2)}<small>%</small>`);
    setText('#mkDefectPx', `${ana.defectPx.toLocaleString()} px${ana.calibrated ? ' · ' + (ana.defectPx * ana.pxAreaMm2).toFixed(2) + ' mm²' : ''}`);
    setHtml('#mkUnif', `${ana.uniformity.toFixed(1)}<small>/100</small>`);
    setText('#mkCv', `强度 CV ${ana.cvPct.toFixed(1)}% · P50 ${ana.p50.toFixed(1)}`);
    setHtml('#mkCount', `${ana.defectCount}<small>处</small>`);
    setText('#mkMinPx', `已过滤 < ${state.minPixels} px 噪点`);
    setHtml('#mkMaxArea', `${ana.maxDefectPct.toFixed(2)}<small>%</small>`);
    setText('#mkMaxMm', `${ana.calibrated ? ana.maxDefectMm2.toFixed(2) + ' mm² · ' + areaCaption(ana) : '尺寸未标定'}`);
    setText('#lblPanelRange', `P${state.pMin}–P${state.pMax}`);
    setText('#lblPanelCmap', state.colormap);
    setText('#lblPanelDefect', `${ana.defectCount} 处 · ${ana.defectPct.toFixed(2)}%`);
    setText('#mapRoiBadge', formatRoiBadgeText(mat, ana));
    setText('#mapDiagText', buildDiagnosticText(ana));
    setText('#mapTblSub', `共检出 ${ana.defectCount} 处缺陷，${areaCaption(ana)}`);

    const histBox = $('#mapHistBox', root);
    if (histBox) histBox.innerHTML = buildHistogramSVG(mat, ana);

    const tblWrap = $('#mapDefectsTblWrap', root);
    if (tblWrap) {
      const top = ana.defects.slice(0, 10);
      if (!top.length) {
        tblWrap.innerHTML = `<div class="empty" style="padding:26px 16px"><p>有效 ROI 内未检出面积 ≥ ${state.minPixels} px 的缺陷。</p></div>`;
      } else {
        tblWrap.innerHTML = `<table class="tbl">
          <thead><tr>
            <th>#</th>
            <th>中心位置 (x, y)</th>
            <th class="r">像素面积 (px)</th>
            <th class="r">物理面积 (mm²)</th>
            <th class="r">面积占比 (%)</th>
            <th class="r">等效直径 (mm)</th>
            <th class="r">均值强度</th>
          </tr></thead>
          <tbody>
            ${top.map((d) => `<tr>
              <td class="id">#${d.id}</td>
              <td class="num">(${d.cx.toFixed(1)}, ${d.cy.toFixed(1)})</td>
              <td class="r num">${d.pixels}</td>
              <td class="r num">${d.areaMm2?.toFixed(3) ?? '—'}</td>
              <td class="r num"><b>${d.areaRatioPct.toFixed(3)}%</b></td>
              <td class="r num">${d.eqDiamMm?.toFixed(3) ?? '—'}</td>
              <td class="r num">${d.meanIntensity.toFixed(1)}</td>
            </tr>`).join('')}
          </tbody>
        </table>`;
      }
    }
  }

  function drawSpectralAll(root) {
    const wrap = root.querySelector('#specCanvasWrap');
    if (wrap) wrap.classList.toggle('pub-light', Boolean(state.specPubTheme));
    const cv = root.querySelector('#cvSpectral');
    if (cv) {
      renderSpectralHeatmapCanvas(cv, state.spectralMatrix, state.specAnalysis, {
        width: 920,
        height: 520,
        pubLight: Boolean(state.specPubTheme),
        drawCrosshair: true,
      });
    }
  }

  function refreshSpectralReadouts(root) {
    const { $ } = P;
    const mat = state.spectralMatrix;
    const sa = state.specAnalysis;
    const setHtml = (id, html) => { const el = $(id, root); if (el) el.innerHTML = html; };
    const setText = (id, txt) => { const el = $(id, root); if (el) el.textContent = txt; };

    setHtml('#skMainCoord', `${fmtSmart(sa.mainX, 1)}<small> / ${fmtSmart(sa.mainY, 1)}</small>`);
    setText('#skMainSub', `${mat.xLabel} × ${mat.yLabel}`);
    setHtml('#skRange', `${fmtSmart(sa.mainVal, 2)}<small>${esc(mat.zUnit || '')}</small>`);
    setText('#skMinMax', `Min ${fmtSmart(sa.zMin, 2)} · Max ${fmtSmart(sa.zMax, 2)}`);
    setHtml('#skShift', `${sa.deltaPeakY >= 0 ? '+' : ''}${fmtSmart(sa.deltaPeakY, 2)}<small>${esc(mat.yUnit || '')}</small>`);
    setText('#skShiftSub', `${fmtSmart(sa.startPeakY, 1)} → ${fmtSmart(sa.endPeakY, 1)}`);
    setHtml('#skPinZ', `${fmtSmart(sa.pinZ, 2)}<small>${esc(mat.zUnit || '')}</small>`);
    setText('#skPinSub', `X=${fmtSmart(sa.pinX, 2)} · Y=${fmtSmart(sa.pinY, 2)}${sa.vertFwhm != null ? ` · FWHM ${fmtSmart(sa.vertFwhm, 1)}` : ''}`);

    setText('#specZoomBadge', sa.isCropped ? `裁剪视野 ${sa.roi.x1 - sa.roi.x0}×${sa.roi.y1 - sa.roi.y0}` : `全谱视野 ${mat.width}×${mat.height}`);
    const unzoomBtn = $('#specUnzoomBtn', root);
    if (unzoomBtn) unzoomBtn.classList.toggle('hidden', !sa.isCropped);

    const syncInput = (id, val) => {
      const el = $(id, root);
      if (el && document.activeElement !== el) el.value = val;
    };
    syncInput('#spViewXMin', state.specViewXMin);
    syncInput('#spViewXMax', state.specViewXMax);
    syncInput('#spViewYMin', state.specViewYMin);
    syncInput('#spViewYMax', state.specViewYMax);

    const toggleOn = (id, on) => { const b = $(id, root); if (b) b.classList.toggle('on', Boolean(on)); };
    toggleOn('#specZeroAnchorBtn', state.specZeroAnchor);
    toggleOn('#specSymZBtn', state.specSymmetricZ);
    toggleOn('#specSmoothBtn', state.specSmooth);
    toggleOn('#specFlipYBtn', state.specFlipY);
    toggleOn('#specRidgeBtn', state.specShowRidge);
    toggleOn('#specGridBtn', state.specShowGrid);
    toggleOn('#specPubThemeBtn', state.specPubTheme);
    const ltWrap = $('#specLinThreshWrap', root);
    if (ltWrap) ltWrap.classList.toggle('hidden', state.specXScale !== 'linlog' && state.specYScale !== 'linlog');

    setText('#specSliceYTitle', `Y 剖面 · 固定 X = ${fmtSmart(sa.pinX, 2)} ${mat.xUnit || ''}`);
    setText('#specSliceYMeta', `峰位 ${fmtSmart(sa.vertPeakX, 1)}${sa.vertFwhm != null ? ` · FWHM ${fmtSmart(sa.vertFwhm, 1)}` : ''}`);
    setText('#specSliceXTitle', `X 剖面 · 固定 Y = ${fmtSmart(sa.pinY, 2)} ${mat.yUnit || ''}`);
    setText('#specSliceXMeta', `范围 ${fmtSmart(sa.horizMin, 2)} ~ ${fmtSmart(sa.horizMax, 2)}`);
    setText('#specDiagText', buildSpectralDiagText(mat, sa));

    const ySvg = $('#specSliceYSvg', root);
    if (ySvg) {
      ySvg.innerHTML = buildSpectralSliceSvg(sa.vertSlice, {
        title: `Y 剖面 · 固定 X = ${fmtSmart(sa.pinX, 2)}`,
        xLabel: mat.yLabel,
        xScale: state.specYScale,
        linThresh: state.specLinThresh,
        pinX: sa.pinY,
        pinY: sa.pinZ,
        includeZero: sa.zeroAnchor || sa.symmetricZ,
      });
    }
    const xSvg = $('#specSliceXSvg', root);
    if (xSvg) {
      xSvg.innerHTML = buildSpectralSliceSvg(sa.horizSlice, {
        title: `X 剖面 · 固定 Y = ${fmtSmart(sa.pinY, 2)}`,
        xLabel: mat.xLabel,
        xScale: state.specXScale,
        linThresh: state.specLinThresh,
        pinX: sa.pinX,
        pinY: sa.pinZ,
        includeZero: sa.zeroAnchor || sa.symmetricZ,
        color: '#30B0C7',
      });
    }
  }

  function updateAnalysisAndDraw(root) {
    ensureDataLoaded();
    if (state.workMode === 'spectral') {
      drawSpectralAll(root);
      refreshSpectralReadouts(root);
    } else {
      drawAllCanvases(root);
      refreshDynamicReadouts(root);
    }
  }

  /* ---------- Interactive Pointer & Event Binding ---------- */
  function bindDefectCanvasInteractions(root) {
    const { $, $$ } = P;
    const inspectEl = $('#mapInspectText', root);

    $$('canvas[data-map-cv]', root).forEach((cv) => {
      const wrap = cv.parentElement;
      const ghost = wrap ? wrap.querySelector('.map-roi-ghost') : null;
      let drag = null;

      const eventToImg = (e) => {
        const r = cv.getBoundingClientRect();
        const mat = state.defectMatrix;
        const scaleX = cv.width / Math.max(1, r.width);
        const scaleY = cv.height / Math.max(1, r.height);
        const ix = (e.clientX - r.left) * scaleX;
        const iy = (e.clientY - r.top) * scaleY;
        return {
          rect: r,
          ix: Math.max(0, Math.min(mat.width, ix)),
          iy: Math.max(0, Math.min(mat.height, iy)),
          inImage: ix >= 0 && iy >= 0 && ix < mat.width && iy < mat.height,
        };
      };

      const updateGhost = (sx, sy, ex, ey, rect) => {
        if (!ghost || !wrap) return;
        const wrapRect = wrap.getBoundingClientRect();
        const scaleX = rect.width / Math.max(1, cv.width);
        const scaleY = rect.height / Math.max(1, cv.height);
        const x0 = Math.min(sx, ex), x1 = Math.max(sx, ex);
        const y0 = Math.min(sy, ey), y1 = Math.max(sy, ey);
        const left = (rect.left - wrapRect.left) + x0 * scaleX;
        const top = (rect.top - wrapRect.top) + y0 * scaleY;
        const w = Math.max(2, (x1 - x0) * scaleX);
        const h = Math.max(2, (y1 - y0) * scaleY);
        ghost.style.left = `${left.toFixed(1)}px`;
        ghost.style.top = `${top.toFixed(1)}px`;
        ghost.style.width = `${w.toFixed(1)}px`;
        ghost.style.height = `${h.toFixed(1)}px`;
        ghost.innerHTML = `<span class="map-roi-ghost-tag">${Math.round(x1 - x0)}×${Math.round(y1 - y0)} px</span>`;
        ghost.classList.remove('hidden');
      };

      cv.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const pos = eventToImg(e);
        if (!pos.inImage) return;
        drag = { sx: pos.ix, sy: pos.iy, ex: pos.ix, ey: pos.iy };
        try { cv.setPointerCapture(e.pointerId); } catch (_e) { /* ignore */ }
        updateGhost(drag.sx, drag.sy, drag.ex, drag.ey, pos.rect);
      });

      cv.addEventListener('pointermove', (e) => {
        const pos = eventToImg(e);
        if (drag) {
          drag.ex = pos.ix;
          drag.ey = pos.iy;
          updateGhost(drag.sx, drag.sy, drag.ex, drag.ey, pos.rect);
          if (inspectEl) {
            const bx0 = Math.round(Math.min(drag.sx, drag.ex));
            const by0 = Math.round(Math.min(drag.sy, drag.ey));
            const bx1 = Math.round(Math.max(drag.sx, drag.ex));
            const by1 = Math.round(Math.max(drag.sy, drag.ey));
            inspectEl.textContent = `拉框选区 (${bx0}, ${by0}) → (${bx1}, ${by1}) · 尺寸 ${bx1 - bx0}×${by1 - by0} px`;
          }
          return;
        }
        if (!inspectEl) return;
        const mat = state.defectMatrix;
        const ana = state.analysis;
        if (!pos.inImage) {
          inspectEl.textContent = '色标尺度区域';
          return;
        }
        const px = Math.min(mat.width - 1, Math.floor(pos.ix));
        const py = Math.min(mat.height - 1, Math.floor(pos.iy));
        const idx = py * mat.width + px;
        const val = mat.data[idx];
        const inRoi = px >= ana.roi.x0 && px < ana.roi.x1 && py >= ana.roi.y0 && py < ana.roi.y1;
        const did = ana.labelMap[idx];
        const status = !inRoi ? 'ROI 外部（已剔除）' : (did > 0 ? `位于缺陷 #${did}` : '正常发光区域');
        inspectEl.textContent = `坐标 (${px}, ${py}) · 原始强度 ${val.toFixed(2)} · ${status}`;
      });

      const finishDrag = (e, canceled) => {
        if (!drag) return;
        const curDrag = drag;
        drag = null;
        if (ghost) ghost.classList.add('hidden');
        try { if (cv.hasPointerCapture(e.pointerId)) cv.releasePointerCapture(e.pointerId); } catch (_e) { /* ignore */ }
        if (canceled) return;

        const wPx = Math.abs(curDrag.ex - curDrag.sx);
        const hPx = Math.abs(curDrag.ey - curDrag.sy);
        if (wPx >= 8 && hPx >= 8) {
          const mat = state.defectMatrix;
          state.roiMode = 'custom';
          state.customRoi = clampRoi(mat.width, mat.height, {
            x0: curDrag.sx,
            y0: curDrag.sy,
            x1: curDrag.ex,
            y1: curDrag.ey,
          });
          updateAnalysisAndDraw(root);
          const rw = state.customRoi.x1 - state.customRoi.x0;
          const rh = state.customRoi.y1 - state.customRoi.y0;
          P.ui.toast({ tone: 'success', title: '已应用拉框 ROI', message: `${rw}×${rh} px · 已自动重算缺陷与直方图` });
        }
      };

      cv.addEventListener('pointerup', (e) => finishDrag(e, false));
      cv.addEventListener('pointercancel', (e) => finishDrag(e, true));
      cv.addEventListener('pointerleave', () => {
        if (!drag && inspectEl) {
          inspectEl.textContent = '移动鼠标读取强度 · 左键拖拽直接拉框设定 ROI · 双击画布还原视野';
        }
      });
      cv.addEventListener('dblclick', () => {
        if (state.roiMode !== 'margin' || state.roiMarginPct > 0) {
          state.roiMode = 'margin';
          state.customRoi = null;
          state.lastAutoTrim = null;
          state.roiMarginPct = 0;
          const rng = $('#rngRoi', root);
          const lbl = $('#lblRoi', root);
          if (rng) rng.value = '0';
          if (lbl) lbl.textContent = '0%';
          updateAnalysisAndDraw(root);
          P.ui.toast({ tone: 'info', title: '已还原全图视野', message: 'ROI 已重置为 100% 全尺寸' });
        }
      });
    });
  }

  function bindSpectralCanvasInteractions(root) {
    const { $ } = P;
    const cv = $('#cvSpectral', root);
    const ghost = $('#specRoiGhost', root);
    const inspectEl = $('#specInspectText', root);
    if (!cv) return;

    let drag = null;
    const getLayout = () => getSpecLayout(cv.width || 920, cv.height || 520);

    const toCanvasPt = (e) => {
      const r = cv.getBoundingClientRect();
      const cx = (e.clientX - r.left) * (cv.width / Math.max(1, r.width));
      const cy = (e.clientY - r.top) * (cv.height / Math.max(1, r.height));
      return { rect: r, cx, cy };
    };

    const clampToPlot = (cx, cy) => {
      const pr = getLayout().plotRect;
      return {
        cx: Math.max(pr.x, Math.min(pr.x + pr.w, cx)),
        cy: Math.max(pr.y, Math.min(pr.y + pr.h, cy)),
      };
    };

    const updateGhost = (sx, sy, ex, ey, rect) => {
      if (!ghost) return;
      const wrap = cv.parentElement;
      const wrapRect = wrap.getBoundingClientRect();
      const scaleX = rect.width / Math.max(1, cv.width);
      const scaleY = rect.height / Math.max(1, cv.height);
      const x0 = Math.min(sx, ex), x1 = Math.max(sx, ex);
      const y0 = Math.min(sy, ey), y1 = Math.max(sy, ey);
      ghost.style.left = `${((rect.left - wrapRect.left) + x0 * scaleX).toFixed(1)}px`;
      ghost.style.top = `${((rect.top - wrapRect.top) + y0 * scaleY).toFixed(1)}px`;
      ghost.style.width = `${Math.max(2, (x1 - x0) * scaleX).toFixed(1)}px`;
      ghost.style.height = `${Math.max(2, (y1 - y0) * scaleY).toFixed(1)}px`;
      ghost.innerHTML = `<span class="map-roi-ghost-tag">局部放大</span>`;
      ghost.classList.remove('hidden');
    };

    cv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const pt = toCanvasPt(e);
      const pr = getLayout().plotRect;
      if (pt.cx < pr.x || pt.cx > pr.x + pr.w || pt.cy < pr.y || pt.cy > pr.y + pr.h) return;
      drag = { sx: pt.cx, sy: pt.cy, ex: pt.cx, ey: pt.cy };
      try { cv.setPointerCapture(e.pointerId); } catch (_e) { /* ignore */ }
    });

    cv.addEventListener('pointermove', (e) => {
      const pt = toCanvasPt(e);
      const mat = state.spectralMatrix;
      const sa = state.specAnalysis;
      if (drag) {
        const cl = clampToPlot(pt.cx, pt.cy);
        drag.ex = cl.cx;
        drag.ey = cl.cy;
        if (Math.hypot(drag.ex - drag.sx, drag.ey - drag.sy) >= 7) {
          updateGhost(drag.sx, drag.sy, drag.ex, drag.ey, pt.rect);
          if (inspectEl) inspectEl.textContent = '松开鼠标将放大至所选光谱 ROI 区域';
        }
        return;
      }
      if (!inspectEl) return;
      const hit = plotToSpecCoord(getLayout(), mat, sa, pt.cx, pt.cy, state.specFlipY);
      if (!hit) {
        inspectEl.textContent = '坐标轴 / 色标区域（移入热图内部以读取数值）';
        return;
      }
      inspectEl.textContent = `${mat.xLabel}: ${fmtSmart(hit.xVal, 2)} · ${mat.yLabel}: ${fmtSmart(hit.yVal, 2)} · ${mat.zLabel}: ${fmtSmart(hit.zVal, 3)}`;
    });

    const finish = (e, canceled) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      if (ghost) ghost.classList.add('hidden');
      try { if (cv.hasPointerCapture(e.pointerId)) cv.releasePointerCapture(e.pointerId); } catch (_e) { /* ignore */ }
      if (canceled) return;

      const mat = state.spectralMatrix;
      const sa = state.specAnalysis;
      const layout = getLayout();
      const dx = Math.abs(d.ex - d.sx);
      const dy = Math.abs(d.ey - d.sy);
      if (dx < 7 && dy < 7) {
        const hit = plotToSpecCoord(layout, mat, sa, d.sx, d.sy, state.specFlipY);
        if (hit) {
          state.specPin = { col: hit.col, row: hit.row };
          updateAnalysisAndDraw(root);
        }
      } else if (dx >= 10 && dy >= 10) {
        const pr = layout.plotRect;
        const { trX, trY } = getSpecTransforms(mat, sa);
        const uxSpan = Math.max(1e-9, trX.uMax - trX.uMin);
        const uySpan = Math.max(1e-9, trY.uMax - trY.uMin);
        const u0 = Math.max(0, Math.min(1, (Math.min(d.sx, d.ex) - pr.x) / Math.max(1, pr.w)));
        const u1 = Math.max(0, Math.min(1, (Math.max(d.sx, d.ex) - pr.x) / Math.max(1, pr.w)));
        const v0 = Math.max(0, Math.min(1, (Math.min(d.sy, d.ey) - pr.y) / Math.max(1, pr.h)));
        const v1 = Math.max(0, Math.min(1, (Math.max(d.sy, d.ey) - pr.y) / Math.max(1, pr.h)));
        const xA = trX.inv(trX.uMin + u0 * uxSpan);
        const xB = trX.inv(trX.uMin + u1 * uxSpan);
        const yA = state.specFlipY ? trY.inv(trY.uMin + v0 * uySpan) : trY.inv(trY.uMax - v1 * uySpan);
        const yB = state.specFlipY ? trY.inv(trY.uMin + v1 * uySpan) : trY.inv(trY.uMax - v0 * uySpan);
        const fmtDrag = (val) => String(Number(val.toPrecision(6)));
        state.specViewXMin = fmtDrag(Math.min(xA, xB));
        state.specViewXMax = fmtDrag(Math.max(xA, xB));
        state.specViewYMin = fmtDrag(Math.min(yA, yB));
        state.specViewYMax = fmtDrag(Math.max(yA, yB));
        state.specRoi = null;
        updateAnalysisAndDraw(root);
        P.ui.toast({ tone: 'success', title: '已放大至所选坐标范围', message: '双击热图或点「重置全谱」可恢复' });
      }
    };

    cv.addEventListener('pointerup', (e) => finish(e, false));
    cv.addEventListener('pointercancel', (e) => finish(e, true));
    cv.addEventListener('pointerleave', () => {
      if (!drag && inspectEl) {
        inspectEl.textContent = '单击热图锁定 1D 切片位置 · 拖拽拉框局部放大 · 双击恢复全谱';
      }
    });
    cv.addEventListener('dblclick', () => {
      if (state.specRoi || state.specViewXMin !== '' || state.specViewXMax !== '' || state.specViewYMin !== '' || state.specViewYMax !== '') {
        state.specRoi = null;
        state.specViewXMin = '';
        state.specViewXMax = '';
        state.specViewYMin = '';
        state.specViewYMax = '';
        updateAnalysisAndDraw(root);
        P.ui.toast({ tone: 'info', title: '已还原全谱视野', message: `${state.spectralMatrix.width}×${state.spectralMatrix.height}` });
      }
    });
  }

  function bindEvents(root) {
    const { $, $$, ui } = P;

    // Top Work Mode Switcher
    const wmSlot = $('#mapWorkModeSlot', root);
    if (wmSlot) {
      wmSlot.appendChild(ui.segmented({
        value: state.workMode,
        options: [
          { value: 'defect', label: 'PL / EL 缺陷 Mapping' },
          { value: 'spectral', label: '2D 光谱热图模式' },
        ],
        onChange: (v) => {
          state.workMode = v;
          render(root);
        },
      }));
    }

    // Demo presets (defect & spectral)
    $$('[data-map-demo]', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        state.demoPreset = btn.dataset.mapDemo;
        state.defectMatrix = generateSyntheticDemo(state.demoPreset);
        state.roiMode = 'margin';
        state.customRoi = null;
        state.lastAutoTrim = null;
        resetSampleMeta(state.defectMatrix);
        render(root);
      });
    });

    $$('[data-spec-demo]', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        state.specDemoPreset = btn.dataset.specDemo;
        state.spectralMatrix = generateSyntheticSpectralDemo(state.specDemoPreset);
        state.specRoi = null;
        state.specViewXMin = '';
        state.specViewXMax = '';
        state.specViewYMin = '';
        state.specViewYMax = '';
        state.specPin = null;
        state.specZMin = '';
        state.specZMax = '';
        if (state.spectralMatrix.isDiverging) {
          applyTaPublicationPreset(state.spectralMatrix, { pubWhite: false });
        } else {
          state.specColormap = 'inferno';
          state.specSymmetricZ = false;
          state.specZeroAnchor = false;
          state.specXScale = 'linear';
          state.specYScale = 'linear';
          state.specShowRidge = true;
          state.specShowGrid = true;
        }
        resetSampleMeta(state.spectralMatrix);
        render(root);
      });
    });

    // Exports
    $$('[data-map-exp]', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.mapExp;
        if (k === 'pseudo') exportCanvasPng('pseudo');
        else if (k === 'overlay') exportCanvasPng('overlay');
        else if (k === 'csv') exportDefectsCsv();
        else if (k === 'specPng') exportSpectralPng();
        else if (k === 'specCsv') exportSpectralSlicesCsv();
        else if (k === 'pdf') exportPdfReport();
      });
    });

    // Dropzone
    const dz = $('#mapDropzone', root);
    const inp = $('#mapFileInput', root);
    if (dz && inp) {
      dz.addEventListener('click', () => inp.click());
      inp.addEventListener('change', () => {
        if (inp.files && inp.files[0]) loadFile(inp.files[0]);
        inp.value = '';
      });
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
          loadFile(e.dataTransfer.files[0]);
        }
      });
    }

    const bindRange = (id, lblId, key, fmtFn) => {
      const el = $(id, root);
      if (!el) return;
      el.addEventListener('input', () => {
        state[key] = Number(el.value);
        const lbl = $(lblId, root);
        if (lbl) lbl.textContent = fmtFn(state[key]);
        if (key === 'roiMarginPct') {
          state.roiMode = 'margin';
          state.customRoi = null;
          state.lastAutoTrim = null;
        }
        updateAnalysisAndDraw(root);
      });
    };

    if (state.workMode === 'spectral') {
      $$('[data-spec-cmap]', root).forEach((btn) => {
        btn.addEventListener('click', () => {
          state.specColormap = btn.dataset.specCmap;
          $$('[data-spec-cmap]', root).forEach((b) => b.classList.toggle('on', b === btn));
          updateAnalysisAndDraw(root);
        });
      });

      const zsSlot = $('#specZScaleSlot', root);
      if (zsSlot) {
        zsSlot.appendChild(ui.segmented({
          value: state.specZScale,
          options: [
            { value: 'linear', label: '线性 (Linear)' },
            { value: 'log', label: '对数 (Log10)' },
          ],
          onChange: (v) => {
            state.specZScale = v;
            if (v === 'log') {
              state.specSymmetricZ = false;
              state.specZeroAnchor = false;
            } else if (state.spectralMatrix && state.spectralMatrix.isDiverging && !state.specZeroAnchor && !state.specSymmetricZ) {
              state.specZeroAnchor = true;
            }
            updateAnalysisAndDraw(root);
          },
        }));
      }

      const xsSlot = $('#specXScaleSlot', root);
      if (xsSlot) {
        xsSlot.appendChild(ui.segmented({
          value: state.specXScale,
          options: [
            { value: 'linear', label: 'X: 线性' },
            { value: 'linlog', label: 'X: Lin-Log' },
            { value: 'log', label: 'X: Log10' },
          ],
          onChange: (v) => {
            state.specXScale = v;
            updateAnalysisAndDraw(root);
          },
        }));
      }

      const ysSlot = $('#specYScaleSlot', root);
      if (ysSlot) {
        ysSlot.appendChild(ui.segmented({
          value: state.specYScale,
          options: [
            { value: 'linear', label: 'Y: 线性' },
            { value: 'linlog', label: 'Y: Lin-Log' },
            { value: 'log', label: 'Y: Log10' },
          ],
          onChange: (v) => {
            state.specYScale = v;
            updateAnalysisAndDraw(root);
          },
        }));
      }

      $$('[data-lin-t]', root).forEach((btn) => {
        btn.addEventListener('click', () => {
          state.specLinThresh = Number(btn.dataset.linT) || 2;
          const inpT = $('#spLinThresh', root);
          if (inpT) inpT.value = String(state.specLinThresh);
          $$('[data-lin-t]', root).forEach((b) => b.classList.toggle('on', b === btn));
          updateAnalysisAndDraw(root);
        });
      });

      const inpLinT = $('#spLinThresh', root);
      if (inpLinT) {
        inpLinT.addEventListener('input', () => {
          const val = Number(inpLinT.value);
          if (isFinite(val) && val > 0) {
            state.specLinThresh = val;
            $$('[data-lin-t]', root).forEach((b) => b.classList.toggle('on', Number(b.dataset.linT) === val));
            updateAnalysisAndDraw(root);
          }
        });
      }

      const zeroBtn = $('#specZeroAnchorBtn', root);
      if (zeroBtn) {
        zeroBtn.addEventListener('click', () => {
          state.specZeroAnchor = !state.specZeroAnchor;
          if (!state.specZeroAnchor) {
            state.specSymmetricZ = false;
          } else {
            state.specSymmetricZ = false;
            if (state.specZScale === 'log') {
              state.specZScale = 'linear';
              render(root);
              return;
            }
          }
          updateAnalysisAndDraw(root);
        });
      }

      const symBtn = $('#specSymZBtn', root);
      if (symBtn) {
        symBtn.addEventListener('click', () => {
          state.specSymmetricZ = !state.specSymmetricZ;
          if (state.specSymmetricZ) {
            state.specZeroAnchor = true;
            if (state.specZScale === 'log') {
              state.specZScale = 'linear';
              render(root);
              return;
            }
          }
          updateAnalysisAndDraw(root);
        });
      }

      const bindZBound = (id, key) => {
        const el = $(id, root);
        if (!el) return;
        el.addEventListener('input', () => {
          state[key] = el.value.trim();
          if (state[key] !== '' && state.specSymmetricZ) {
            state.specSymmetricZ = false;
            if (state.spectralMatrix && state.spectralMatrix.isDiverging) state.specZeroAnchor = true;
          }
          updateAnalysisAndDraw(root);
        });
      };
      bindZBound('#spZMin', 'specZMin');
      bindZBound('#spZMax', 'specZMax');

      const zAutoBtn = $('#spZAutoBtn', root);
      if (zAutoBtn) {
        zAutoBtn.addEventListener('click', () => {
          state.specZMin = '';
          state.specZMax = '';
          const iMin = $('#spZMin', root);
          const iMax = $('#spZMax', root);
          if (iMin) iMin.value = '';
          if (iMax) iMax.value = '';
          updateAnalysisAndDraw(root);
        });
      }

      const toggleChip = (id, key) => {
        const b = $(id, root);
        if (!b) return;
        b.addEventListener('click', () => {
          state[key] = !state[key];
          b.classList.toggle('on', state[key]);
          updateAnalysisAndDraw(root);
        });
      };
      toggleChip('#specSmoothBtn', 'specSmooth');
      toggleChip('#specFlipYBtn', 'specFlipY');
      toggleChip('#specRidgeBtn', 'specShowRidge');
      toggleChip('#specGridBtn', 'specShowGrid');
      toggleChip('#specPubThemeBtn', 'specPubTheme');

      const cleanChk = $('#specCleanExpChk', root);
      if (cleanChk) {
        cleanChk.addEventListener('change', () => {
          state.specCleanExport = cleanChk.checked;
        });
      }

      const taPresetBtn = $('#specTaPresetBtn', root);
      if (taPresetBtn) {
        taPresetBtn.addEventListener('click', () => {
          state.specZMin = '';
          state.specZMax = '';
          applyTaPublicationPreset(state.spectralMatrix, { pubWhite: true });
          render(root);
          ui.toast({
            tone: 'success',
            title: '已应用 TA 论文级预设',
            message: 'RdBu 零点锁白 · Lin-Log 时间轴 · 纯白出版预览',
          });
        });
      }

      const clearViewRange = () => {
        state.specRoi = null;
        state.specViewXMin = '';
        state.specViewXMax = '';
        state.specViewYMin = '';
        state.specViewYMax = '';
        updateAnalysisAndDraw(root);
      };

      const applyViewRange = () => {
        const rx0 = ($('#spViewXMin', root) || {}).value || '';
        const rx1 = ($('#spViewXMax', root) || {}).value || '';
        const ry0 = ($('#spViewYMin', root) || {}).value || '';
        const ry1 = ($('#spViewYMax', root) || {}).value || '';
        const parseOpt = (s) => {
          const t = String(s).trim();
          if (!t) return '';
          const n = Number(t);
          return isFinite(n) ? String(n) : null;
        };
        const nx0 = parseOpt(rx0), nx1 = parseOpt(rx1), ny0 = parseOpt(ry0), ny1 = parseOpt(ry1);
        if (nx0 === null || nx1 === null || ny0 === null || ny1 === null) {
          ui.toast({ tone: 'error', title: '坐标范围格式无效', message: '请输入有效数字或留空表示全谱边界' });
          return;
        }
        state.specViewXMin = nx0;
        state.specViewXMax = nx1;
        state.specViewYMin = ny0;
        state.specViewYMax = ny1;
        state.specRoi = null;
        updateAnalysisAndDraw(root);
        ui.toast({ tone: 'success', title: '已更新显示坐标范围' });
      };

      const applyViewBtn = $('#spApplyViewBtn', root);
      if (applyViewBtn) applyViewBtn.addEventListener('click', applyViewRange);
      const resetViewBtn = $('#spResetViewBtn', root);
      if (resetViewBtn) resetViewBtn.addEventListener('click', clearViewRange);
      ['#spViewXMin', '#spViewXMax', '#spViewYMin', '#spViewYMax'].forEach((id) => {
        const el = $(id, root);
        if (el) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyViewRange(); } });
      });

      const trBtn = $('#specTransposeBtn', root);
      if (trBtn) {
        trBtn.addEventListener('click', () => {
          state.spectralMatrix = transposeMatrix(state.spectralMatrix);
          const tmpScale = state.specXScale;
          state.specXScale = state.specYScale;
          state.specYScale = tmpScale;
          const vx0 = state.specViewXMin, vx1 = state.specViewXMax;
          state.specViewXMin = state.specViewYMin;
          state.specViewXMax = state.specViewYMax;
          state.specViewYMin = vx0;
          state.specViewYMax = vx1;
          state.specRoi = null;
          state.specPin = null;
          render(root);
        });
      }

      const unzBtn = $('#specUnzoomBtn', root);
      if (unzBtn) {
        unzBtn.addEventListener('click', clearViewRange);
      }

      const pinPeakBtn = $('#specPinPeakBtn', root);
      if (pinPeakBtn) {
        pinPeakBtn.addEventListener('click', () => {
          state.specPin = null;
          updateAnalysisAndDraw(root);
        });
      }

      const specResetBtn = $('#specResetBtn', root);
      if (specResetBtn) {
        specResetBtn.addEventListener('click', () => {
          state.specPmin = 0.5;
          state.specPmax = 99.5;
          state.specZScale = 'linear';
          state.specZMin = '';
          state.specZMax = '';
          state.specViewXMin = '';
          state.specViewXMax = '';
          state.specViewYMin = '';
          state.specViewYMax = '';
          state.specPubTheme = false;
          state.specCleanExport = true;
          state.specSmooth = true;
          state.specFlipY = false;
          state.specRoi = null;
          state.specPin = null;
          if (state.spectralMatrix && state.spectralMatrix.isDiverging) {
            applyTaPublicationPreset(state.spectralMatrix, { pubWhite: false });
          } else {
            state.specColormap = 'inferno';
            state.specSymmetricZ = false;
            state.specZeroAnchor = false;
            state.specXScale = 'linear';
            state.specYScale = 'linear';
            state.specShowRidge = true;
            state.specShowGrid = true;
          }
          render(root);
        });
      }

      bindRange('#rngSpecPmin', '#lblSpecPmin', 'specPmin', (v) => `${v}%`);
      bindRange('#rngSpecPmax', '#lblSpecPmax', 'specPmax', (v) => `${v}%`);

      const axesDisc = $('#specAxesCfg', root);
      if (axesDisc) {
        const sum = $('summary', axesDisc);
        sum.addEventListener('click', (e) => {
          e.preventDefault();
          if (!axesDisc.open) {
            axesDisc.open = true;
            state.specAxesOpen = true;
            requestAnimationFrame(() => axesDisc.classList.add('expanded'));
          } else {
            axesDisc.classList.remove('expanded');
            state.specAxesOpen = false;
            setTimeout(() => { if (!state.specAxesOpen) axesDisc.open = false; }, 350);
          }
        });
      }

      const bindSpecLabel = (id, key) => {
        const el = $(id, root);
        if (!el) return;
        el.addEventListener('input', () => {
          state.spectralMatrix[key] = el.value || key;
          updateAnalysisAndDraw(root);
        });
      };
      bindSpecLabel('#spXLabel', 'xLabel');
      bindSpecLabel('#spYLabel', 'yLabel');
      bindSpecLabel('#spZLabel', 'zLabel');

      const applyAxesBtn = $('#spApplyAxesBtn', root);
      if (applyAxesBtn) {
        applyAxesBtn.addEventListener('click', () => {
          const x0 = Number($('#spX0', root).value);
          const x1 = Number($('#spX1', root).value);
          const y0 = Number($('#spY0', root).value);
          const y1 = Number($('#spY1', root).value);
          const mat = state.spectralMatrix;
          if (!isFinite(x0) || !isFinite(x1) || !isFinite(y0) || !isFinite(y1) || x0 === x1 || y0 === y1) {
            ui.toast({ tone: 'error', title: '坐标范围无效', message: '请确认起点与终点为不相等的有效数值' });
            return;
          }
          mat.xAxis = Float64Array.from({ length: mat.width }, (_, i) => x0 + (i / Math.max(1, mat.width - 1)) * (x1 - x0));
          mat.yAxis = Float64Array.from({ length: mat.height }, (_, i) => y0 + (i / Math.max(1, mat.height - 1)) * (y1 - y0));
          mat.hasExplicitAxes = true;
          updateAnalysisAndDraw(root);
          ui.toast({ tone: 'success', title: '已更新物理坐标轴范围' });
        });
      }

      const bindMetaSpec = (id, key) => {
        const el = $(id, root);
        if (!el) return;
        el.addEventListener('input', () => {
          state.meta[key] = el.value;
          if (key === 'orgName' || key === 'reportTitle') saveReportHeading();
        });
      };
      bindMetaSpec('#rmOrg', 'orgName');
      bindMetaSpec('#rmSample', 'sampleId');

      bindSpectralCanvasInteractions(root);
      return;
    }

    // Defect mode event bindings
    $$('[data-cmap]', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        state.colormap = btn.dataset.cmap;
        $$('[data-cmap]', root).forEach((b) => b.classList.toggle('on', b === btn));
        updateAnalysisAndDraw(root);
      });
    });

    const polSlot = $('#mapPolaritySlot', root);
    if (polSlot) {
      polSlot.appendChild(ui.segmented({
        value: state.polarity,
        options: [
          { value: 'dark', label: '暗区缺陷 (PL/EL)' },
          { value: 'bright', label: '亮区缺陷 (高亮)' },
        ],
        onChange: (v) => { state.polarity = v; updateAnalysisAndDraw(root); },
      }));
    }

    const thSlot = $('#mapThreshSlot', root);
    if (thSlot) {
      thSlot.appendChild(ui.segmented({
        value: state.threshMode,
        options: [
          { value: 'sigma', label: '智能 Mean±kσ' },
          { value: 'otsu', label: 'Otsu 自动' },
          { value: 'manual', label: '手动阈值' },
        ],
        onChange: (v) => {
          state.threshMode = v;
          $('#ctrlSigmaWrap', root).classList.toggle('hidden', v !== 'sigma');
          $('#ctrlManualWrap', root).classList.toggle('hidden', v !== 'manual');
          updateAnalysisAndDraw(root);
        },
      }));
    }

    const vmSlot = $('#mapViewModeSlot', root);
    if (vmSlot) {
      vmSlot.appendChild(ui.segmented({
        value: state.viewMode,
        options: [
          { value: 'triad', label: '三联对比' },
          { value: 'overlay', label: '缺陷叠加' },
          { value: 'pseudo', label: '伪彩大图' },
          { value: 'raw', label: '原图' },
        ],
        onChange: (v) => { state.viewMode = v; render(root); },
      }));
    }

    const boxBtn = $('#mapBoxToggle', root);
    if (boxBtn) {
      boxBtn.addEventListener('click', () => {
        state.showBoxes = !state.showBoxes;
        boxBtn.classList.toggle('on', state.showBoxes);
        updateAnalysisAndDraw(root);
      });
    }

    // ROI buttons & toggle
    const autoBarBtn = $('#mapAutoBarBtn', root);
    if (autoBarBtn) {
      autoBarBtn.addEventListener('click', () => {
        const trim = detectBlackBarRoi(state.defectMatrix);
        if (trim.trimmed) {
          state.roiMode = 'auto';
          state.customRoi = { x0: trim.x0, y0: trim.y0, x1: trim.x1, y1: trim.y1 };
          state.lastAutoTrim = trim;
          updateAnalysisAndDraw(root);
          ui.toast({ tone: 'success', title: '已自动去除黑栏', message: `${trim.reason} · 已重算统计与直方图` });
        } else {
          ui.toast({ tone: 'info', title: '未检测到黑栏或暗边', message: '保持当前有效视野，可在画布上直接拖拽拉框' });
        }
      });
    }

    const clearRoiBtn = $('#mapClearRoiBtn', root);
    if (clearRoiBtn) {
      clearRoiBtn.addEventListener('click', () => {
        state.roiMode = 'margin';
        state.customRoi = null;
        state.lastAutoTrim = null;
        state.roiMarginPct = 0;
        const rng = $('#rngRoi', root);
        const lbl = $('#lblRoi', root);
        if (rng) rng.value = '0';
        if (lbl) lbl.textContent = '0%';
        updateAnalysisAndDraw(root);
        ui.toast({ tone: 'info', title: '已重置为全图 ROI' });
      });
    }

    const autoStripChk = $('#mapAutoStripChk', root);
    if (autoStripChk) {
      autoStripChk.addEventListener('change', () => {
        state.autoStripOnLoad = autoStripChk.checked;
      });
    }

    bindRange('#rngPmin', '#lblPmin', 'pMin', (v) => `${v}%`);
    bindRange('#rngPmax', '#lblPmax', 'pMax', (v) => `${v}%`);
    bindRange('#rngKsigma', '#lblKsigma', 'kSigma', (v) => `${v.toFixed(1)}σ`);
    bindRange('#rngManual', '#lblManual', 'manualPct', (v) => `${v}%`);
    bindRange('#rngMinPx', '#lblMinPx', 'minPixels', (v) => `${v} px`);
    bindRange('#rngRoi', '#lblRoi', 'roiMarginPct', (v) => `${v}%`);

    const resetBtn = $('#mapResetBtn', root);
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        Object.assign(state, {
          colormap: 'inferno', pMin: 1, pMax: 99.5, polarity: 'dark',
          threshMode: 'sigma', kSigma: 1.8, manualPct: 45, minPixels: 9,
          roiMarginPct: 3, roiMode: 'margin', customRoi: null, lastAutoTrim: null, showBoxes: true,
        });
        render(root);
      });
    }

    const disc = $('#mapReportCfg', root);
    if (disc) {
      const sum = $('summary', disc);
      sum.addEventListener('click', (e) => {
        e.preventDefault();
        if (!disc.open) {
          disc.open = true;
          state.reportOpen = true;
          requestAnimationFrame(() => disc.classList.add('expanded'));
        } else {
          disc.classList.remove('expanded');
          state.reportOpen = false;
          setTimeout(() => { if (!state.reportOpen) disc.open = false; }, 350);
        }
      });
    }

    const bindMeta = (id, key, isNum) => {
      const el = $(id, root);
      if (!el) return;
      el.addEventListener('input', () => {
        state.meta[key] = isNum ? (el.validity.valid ? el.value : '') : el.value;
        if (key === 'orgName' || key === 'reportTitle') saveReportHeading();
        if (isNum) updateAnalysisAndDraw(root);
      });
    };
    bindMeta('#rmOrg', 'orgName');
    bindMeta('#rmTitle', 'reportTitle');
    bindMeta('#rmSample', 'sampleId');
    bindMeta('#rmDevice', 'deviceName');
    bindMeta('#rmW', 'physW', true);
    bindMeta('#rmH', 'physH', true);
    bindMeta('#rmNote', 'note');

    bindDefectCanvasInteractions(root);
  }

  P.mapping = {
    render,
    loadFile,
    exportPdfReport,
    core: {
      buildLut,
      generateSyntheticDemo,
      generateSyntheticSpectralDemo,
      parseMatrixText,
      downsampleMatrix,
      transposeMatrix,
      detectBlackBarRoi,
      clampRoi,
      computeOtsuThreshold,
      analyzeMatrix,
      analyzeSpectralMatrix,
      makeAxisTransform,
      buildAxisTicks,
      mapZToUnit,
      gradeResult,
    },
  };
})(window.OptoDeck = window.OptoDeck || {});
