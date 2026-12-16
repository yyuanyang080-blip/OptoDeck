/* OptoDeck · scientific XY data parsers & auto metric extractors */
(function (P) {
  'use strict';

  const STRICT_NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const MISSING_TOK = /^(\s*|nan|na|null|--)$/i;

  const COL_RULES = {
    xrd: {
      x: /2\s*theta|2θ|theta|angle|pos|degree/i,
      y: /int|count|cps|yobs|intensity/i,
    },
    giwaxs: {
      x: /^q(\b|_|\s|\()|q_a|q\s*\(|scat.*vec|^chi(\b|_|\s|\()|χ/i,
      y: /full|oop|ip|diag|int|count|norm|i\(q\)|i_q|intensity|net|raw/i,
      skipY: /2\s*theta|2θ|theta/i,
    },
    jv: {
      x: /^v$|volt|bias|potential/i,
      y: /^j$|curr|density|ma\/cm|i\b/i,
    },
    pl: {
      x: /wave|nm|wl|energy|ev/i,
      y: /int|pl|count|cts|photolum/i,
    },
    insituPl: {
      x: /time|sec|s\b|wave|nm/i,
      y: /int|pl|count|cts|photolum/i,
    },
    lsPl: {
      x: /time|sec|s\b|min/i,
      y: /frac|ratio|irich|pct|%|int|pl|cent/i,
    },
    abs: {
      x: /time|sec|s\b|wave|nm/i,
      y: /abs|od|absorb|trans/i,
    },
    trpl: {
      x: /time|delay|ns|ps/i,
      y: /int|pl|count|decay/i,
    },
    ta: {
      x: /time|delay|ps|fs/i,
      y: /da|delta|od|abs/i,
    },
    stab: {
      x: /time|hour|hr|h\b|age/i,
      y: /ret|pce|norm|eff|pct/i,
    },
  };

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function parseXrdml(text, fileName) {
    if (typeof DOMParser === 'undefined') {
      throw new Error('当前环境不支持解析 .xrdml 文件');
    }
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('XRDML 文件格式损坏或无法解析');
    }
    const posNodes = Array.from(doc.getElementsByTagName('positions'));
    const twoThetaNode = posNodes.find((n) => /2theta/i.test(n.getAttribute('axis') || '')) || posNodes[0];
    if (!twoThetaNode) throw new Error('XRDML 中未找到 2Theta 角度轴');

    const startEl = twoThetaNode.getElementsByTagName('startPosition')[0];
    const endEl = twoThetaNode.getElementsByTagName('endPosition')[0];
    const start = startEl ? parseFloat(startEl.textContent) : NaN;
    const end = endEl ? parseFloat(endEl.textContent) : NaN;

    const intNode = doc.getElementsByTagName('intensities')[0] || doc.getElementsByTagName('counts')[0];
    if (!intNode) throw new Error('XRDML 中未找到衍射强度序列');

    const yVals = intNode.textContent.trim().split(/\s+/).map(Number).filter((v) => isFinite(v));
    if (yVals.length < 2 || !isFinite(start) || !isFinite(end)) {
      throw new Error('XRDML 数据点数不足或角度范围无效');
    }

    const pts = yVals.map((y, i) => [start + (end - start) * (i / (yVals.length - 1)), y]);
    return finalizePoints(pts, fileName, null);
  }

  function splitRowTokens(line) {
    const trimmed = line.trim();
    if (!trimmed) return [];
    if (trimmed.includes('\t')) return trimmed.split('\t').map((s) => s.trim());
    if (trimmed.includes(',')) {
      const commaParts = trimmed.split(',').map((s) => s.trim());
      if (commaParts.length >= 2) return commaParts;
    }
    if (trimmed.includes(';')) {
      const semiParts = trimmed.split(';').map((s) => s.trim());
      if (semiParts.length >= 2) return semiParts;
    }
    return trimmed.split(/\s+/);
  }

  function pickColumns(headerTokens, methodId) {
    if (!headerTokens || !headerTokens.length) return [0, 1];
    const rule = COL_RULES[methodId] || {};
    let xCol = -1, yCol = -1;
    headerTokens.forEach((tok, idx) => {
      if (xCol < 0 && rule.x && rule.x.test(tok)) xCol = idx;
      else if (yCol < 0 && rule.y && rule.y.test(tok)) yCol = idx;
    });
    if (xCol < 0) xCol = 0;
    if (yCol < 0 || yCol === xCol) {
      for (let idx = 0; idx < headerTokens.length; idx++) {
        if (idx === xCol) continue;
        if (rule.skipY && rule.skipY.test(headerTokens[idx])) continue;
        yCol = idx;
        break;
      }
      if (yCol < 0 || yCol === xCol) yCol = xCol === 0 ? 1 : 0;
    }
    return [xCol, yCol];
  }

  function finalizePoints(rawPts, fileName, detectedScan) {
    const valid = rawPts.filter(([x, y]) => isFinite(x) && isFinite(y));
    if (valid.length < 2) throw new Error('未能识别出有效的两列数值数据');
    const sorted = valid.slice().sort((a, b) => a[0] - b[0]);
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    sorted.forEach(([x, y]) => {
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    });
    return {
      pts: sorted,
      pointCount: sorted.length,
      xRange: [xMin, xMax],
      yRange: [yMin, yMax],
      detectedScan: detectedScan || null,
      fileName: fileName || '',
    };
  }

  function parseXYText(text, fileName, methodId) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    if (!clean.trim()) throw new Error('文件内容为空');

    if (/\.xrdml$/i.test(fileName || '') || /<xrdMeasurements\b/i.test(clean)) {
      return parseXrdml(clean, fileName);
    }

    const lines = clean.split(/\r?\n/);
    const blocks = [];
    let current = null;
    let lastNonNumericTokens = null;

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i].trim();
      if (!rawLine || rawLine.startsWith('#') || rawLine.startsWith('//') || rawLine.startsWith(';')) {
        if (current && current.rows.length) {
          blocks.push(current);
          current = null;
        }
        continue;
      }

      const tokens = splitRowTokens(rawLine);
      let numCount = 0;
      let allNumOrMissing = tokens.length >= 2;
      for (let ti = 0; ti < tokens.length; ti++) {
        if (STRICT_NUM.test(tokens[ti])) numCount++;
        else if (!MISSING_TOK.test(tokens[ti])) { allNumOrMissing = false; break; }
      }
      const isNumericRow = allNumOrMissing && (numCount === tokens.length || (tokens.length > 2 && numCount >= 2));

      if (isNumericRow) {
        if (!current) {
          current = { header: lastNonNumericTokens, rows: [] };
        }
        current.rows.push(tokens.map((t) => (STRICT_NUM.test(t) ? Number(t) : NaN)));
        lastNonNumericTokens = null;
      } else {
        if (current && current.rows.length) {
          blocks.push(current);
          current = null;
        }
        lastNonNumericTokens = tokens.length >= 2 ? tokens : null;
      }
    }
    if (current && current.rows.length) blocks.push(current);

    if (!blocks.length) {
      throw new Error('未检测到两列纯数值扫描数据，请检查文件格式');
    }

    // Pick the longest contiguous numeric block (ignores short header numeric lines)
    blocks.sort((a, b) => b.rows.length - a.rows.length);
    const best = blocks[0];
    const [xCol, yCol] = pickColumns(best.header, methodId);

    const pts = [];
    for (let i = 0; i < best.rows.length; i++) {
      const row = best.rows[i];
      if (row.length > Math.max(xCol, yCol)) {
        pts.push([row[xCol], row[yCol]]);
      }
    }

    let detectedScan = null;
    if (methodId === 'jv' && pts.length >= 2) {
      detectedScan = pts[0][0] > pts[pts.length - 1][0] ? '反向' : '正向';
    }

    return finalizePoints(pts, fileName, detectedScan);
  }

  function percentile(values, p) {
    if (!values.length) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
    return sorted[idx];
  }

  function findPeakAndFwhm(pts, xMin, xMax, baseline) {
    const sub = [];
    for (let i = 0; i < pts.length; i++) {
      if (pts[i][0] >= xMin && pts[i][0] <= xMax) sub.push(pts[i]);
    }
    if (!sub.length) return null;

    let bestIdx = 0;
    for (let i = 1; i < sub.length; i++) {
      if (sub[i][1] > sub[bestIdx][1]) bestIdx = i;
    }
    const peakX = sub[bestIdx][0];
    const peakY = sub[bestIdx][1];
    const halfY = baseline + (peakY - baseline) / 2;

    let leftX = null;
    for (let i = bestIdx; i > 0; i--) {
      if (sub[i - 1][1] <= halfY && sub[i][1] >= halfY) {
        const dy = sub[i][1] - sub[i - 1][1];
        const frac = dy !== 0 ? (halfY - sub[i - 1][1]) / dy : 0;
        leftX = sub[i - 1][0] + frac * (sub[i][0] - sub[i - 1][0]);
        break;
      }
    }

    let rightX = null;
    for (let i = bestIdx; i < sub.length - 1; i++) {
      if (sub[i][1] >= halfY && sub[i + 1][1] <= halfY) {
        const dy = sub[i + 1][1] - sub[i][1];
        const frac = dy !== 0 ? (halfY - sub[i][1]) / dy : 0;
        rightX = sub[i][0] + frac * (sub[i + 1][0] - sub[i][0]);
        break;
      }
    }

    const fwhm = (leftX != null && rightX != null && rightX > leftX) ? (rightX - leftX) : null;
    return { peakX, peakY, fwhm };
  }

  function roundVal(v, d) {
    if (v == null || !isFinite(v)) return null;
    const f = Math.pow(10, d);
    return Math.round(v * f) / f;
  }

  function extractMetrics(methodId, pts, opts) {
    opts = opts || {};
    if (!Array.isArray(pts) || pts.length < 3) return {};

    if (methodId === 'xrd') {
      const yAll = pts.map((p) => p[1]);
      const globalMinX = pts[0][0];
      const globalMaxX = pts[pts.length - 1][0];
      const globalBaseline = percentile(yAll, 0.15);
      const globalPeak = findPeakAndFwhm(pts, globalMinX, globalMaxX, globalBaseline);
      if (!globalPeak) return {};

      const win = opts.window || 'auto';
      let chosen = null;
      let usedWindow = win;

      if (win === '13-15.5') {
        chosen = findPeakAndFwhm(pts, 13.0, 15.5, globalBaseline);
      } else if (win === '27-30') {
        chosen = findPeakAndFwhm(pts, 27.0, 30.0, globalBaseline);
      } else if (win === 'global') {
        chosen = globalPeak;
      } else {
        // auto: prefer primary thin-film diffraction peak near 13-15.5 deg if prominent (>=15% of global prominence)
        const mainRegion = findPeakAndFwhm(pts, 13.0, 15.5, globalBaseline);
        const globalProm = globalPeak.peakY - globalBaseline;
        if (mainRegion && globalProm > 0 && (mainRegion.peakY - globalBaseline) >= 0.15 * globalProm) {
          chosen = mainRegion;
          usedWindow = '13-15.5';
        } else {
          chosen = globalPeak;
          usedWindow = 'global';
        }
      }

      if (!chosen) {
        chosen = globalPeak;
        usedWindow = 'global';
      }

      const out = {
        xrdPeak: roundVal(chosen.peakX, 2),
        xrdInt: roundVal(chosen.peakY, 0),
        usedWindow,
      };
      if (chosen.fwhm != null && chosen.fwhm > 0 && chosen.fwhm < 5) {
        out.xrdFwhm = roundVal(chosen.fwhm, 3);
      }
      return out;
    }

    if (methodId === 'giwaxs') {
      const yAll = pts.map((p) => p[1]);
      const globalMinX = pts[0][0];
      const globalMaxX = pts[pts.length - 1][0];
      const globalBaseline = percentile(yAll, 0.15);
      const globalPeak = findPeakAndFwhm(pts, globalMinX, globalMaxX, globalBaseline);
      if (!globalPeak) return {};

      const win = opts.window || 'auto';
      let chosen = null;
      let usedWindow = win;

      if (win === '0.85-1.15') {
        chosen = findPeakAndFwhm(pts, 0.85, 1.15, globalBaseline);
      } else if (win === '1.8-2.2') {
        chosen = findPeakAndFwhm(pts, 1.80, 2.20, globalBaseline);
      } else if (win === 'lowq') {
        chosen = findPeakAndFwhm(pts, 0.20, 0.92, globalBaseline);
      } else if (win === 'global') {
        chosen = globalPeak;
      } else {
        // auto: prefer primary scattering peak near q = 0.85-1.15 A^-1 if prominent
        const mainRegion = findPeakAndFwhm(pts, 0.85, 1.15, globalBaseline);
        const globalProm = globalPeak.peakY - globalBaseline;
        if (mainRegion && globalProm > 0 && (mainRegion.peakY - globalBaseline) >= 0.15 * globalProm) {
          chosen = mainRegion;
          usedWindow = '0.85-1.15';
        } else {
          chosen = globalPeak;
          usedWindow = 'global';
        }
      }

      if (!chosen) {
        chosen = globalPeak;
        usedWindow = 'global';
      }

      const out = {
        giwaxsQ: roundVal(chosen.peakX, 3),
        giwaxsInt: roundVal(chosen.peakY, 1),
        usedWindow,
      };
      if (chosen.fwhm != null && chosen.fwhm > 0 && chosen.fwhm < 0.5) {
        out.giwaxsFwhm = roundVal(chosen.fwhm, 3);
      }
      return out;
    }

    if (methodId === 'pl') {
      const baseline = percentile(pts.map((p) => p[1]), 0.1);
      const peak = findPeakAndFwhm(pts, pts[0][0], pts[pts.length - 1][0], baseline);
      if (!peak) return {};
      const out = {
        plPeak: roundVal(peak.peakX, 1),
        plInt: roundVal(peak.peakY, 0),
      };
      if (peak.fwhm != null && peak.fwhm > 0 && peak.fwhm < 200) {
        out.plFwhm = roundVal(peak.fwhm, 1);
      }
      return out;
    }

    if (methodId === 'insituPl') {
      const yVals = pts.map((p) => p[1]);
      const baseline = percentile(yVals, 0.1);
      const xMin = pts[0][0], xMax = pts[pts.length - 1][0];
      const peak = findPeakAndFwhm(pts, xMin, xMax, baseline);
      if (!peak) return {};
      const out = {
        iplInt: roundVal(peak.peakY, 0),
      };
      // If X axis is wavelength-like (e.g. 300-1200 nm), extract peak wavelength; otherwise extract onset time
      if (xMin >= 250 && xMax <= 1400 && peak.peakX >= 400 && peak.peakX <= 1100) {
        out.iplPeak = roundVal(peak.peakX, 1);
      } else {
        const thresh = baseline + (peak.peakY - baseline) * 0.1;
        for (let i = 0; i < pts.length; i++) {
          if (pts[i][1] >= thresh) {
            out.iplOnset = roundVal(pts[i][0], 1);
            break;
          }
        }
      }
      return out;
    }

    if (methodId === 'lsPl') {
      const out = {};
      for (let i = 0; i < pts.length; i++) {
        if (pts[i][1] >= 50) {
          out.lsT50 = roundVal(pts[i][0], 1);
          break;
        }
      }
      return out;
    }

    if (methodId === 'jv') {
      let work = pts;
      let flipped = false;
      // Find J near V = 0
      let zeroIdx = 0;
      let bestAbsV = Infinity;
      for (let i = 0; i < pts.length; i++) {
        if (Math.abs(pts[i][0]) < bestAbsV) { bestAbsV = Math.abs(pts[i][0]); zeroIdx = i; }
      }
      const maxV = pts[pts.length - 1][0];
      if (pts[zeroIdx][1] < -0.2 && maxV > 0.25) {
        work = pts.map(([v, j]) => [v, -j]);
        flipped = true;
      }

      // Interpolate Jsc at V = 0
      let jsc = null;
      for (let i = 0; i < work.length - 1; i++) {
        const [v1, j1] = work[i], [v2, j2] = work[i + 1];
        if ((v1 <= 0 && v2 >= 0) || (v1 >= 0 && v2 <= 0)) {
          const dv = v2 - v1;
          jsc = dv !== 0 ? j1 + ((0 - v1) / dv) * (j2 - j1) : j1;
          break;
        }
      }
      if (jsc == null && Math.abs(work[zeroIdx][0]) <= 0.05) jsc = work[zeroIdx][1];

      // Interpolate Voc at first positive zero crossing J = 0
      let voc = null;
      for (let i = 0; i < work.length - 1; i++) {
        const [v1, j1] = work[i], [v2, j2] = work[i + 1];
        if (v2 > 0.05 && j1 >= 0 && j2 <= 0 && j1 !== j2) {
          voc = v1 + ((0 - j1) / (j2 - j1)) * (v2 - v1);
          break;
        }
      }

      const out = { normalizedPts: work, flipped };
      if (voc != null && voc > 0.05 && voc < 3.0 && jsc != null && jsc > 0.1 && jsc < 60) {
        let pmax = 0;
        for (let i = 0; i < work.length; i++) {
          const [v, j] = work[i];
          if (v >= 0 && v <= voc && j > 0) {
            if (v * j > pmax) pmax = v * j;
          }
        }
        const ff = (pmax / (voc * jsc)) * 100;
        if (ff > 5 && ff <= 100) {
          out.voc = roundVal(voc, 3);
          out.jsc = roundVal(jsc, 2);
          out.ff = roundVal(ff, 1);
          out.pce = roundVal(pmax, 2);
        }
      }
      return out;
    }

    if (methodId === 'stab') {
      const duration = pts[pts.length - 1][0];
      const retention = pts[pts.length - 1][1];
      return {
        duration: roundVal(duration, 0),
        retention: roundVal(retention, 1),
      };
    }

    return {};
  }

  P.parsers = {
    parseXYText,
    extractMetrics,
    formatBytes,
  };
})(window.OptoDeck = window.OptoDeck || {});
