/* OptoDeck · unified media & curve storage (Electron disk + IndexedDB fallback + TIFF decoder) */
(function (P) {
  'use strict';

  const DB_NAME = 'optodeck-media-v1';
  const STORE_NAME = 'assets';
  const isDesktopMedia = () => Boolean(window.optodeckDesktop && typeof window.optodeckDesktop.saveMedia === 'function');

  const urlCache = new Map();
  const curveCache = new Map();
  let dbPromise = null;

  const MIME_BY_EXT = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    tif: 'image/tiff',
    tiff: 'image/tiff',
    json: 'application/json',
    csv: 'text/csv',
    txt: 'text/plain',
    xy: 'text/plain',
    dat: 'text/plain',
    asc: 'text/plain',
    xrdml: 'application/xml',
  };

  function extOf(name) {
    const m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return m ? m[1] : '';
  }

  function fileStem(name) {
    return String(name || '').replace(/\.[^.]+$/, '') || '未命名';
  }

  function inferMime(name, fallback) {
    if (fallback) return fallback;
    return MIME_BY_EXT[extOf(name)] || 'application/octet-stream';
  }

  function uid(prefix) {
    const p = String(prefix || 'asset').replace(/[^a-zA-Z0-9_-]/g, '');
    return `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  /* ---------- IndexedDB fallback ---------- */
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    });
    return dbPromise;
  }

  async function idbPut(record) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbGet(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDelete(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /* ---------- Pure-JS baseline TIFF -> PNG preview decoder ---------- */
  function unpackPackBits(src, expectedBytes) {
    const out = new Uint8Array(expectedBytes);
    let si = 0, di = 0;
    while (si < src.length && di < expectedBytes) {
      let n = src[si++];
      if (n > 127) n -= 256;
      if (n >= 0) {
        const count = n + 1;
        for (let k = 0; k < count && si < src.length && di < expectedBytes; k++) out[di++] = src[si++];
      } else if (n !== -128) {
        const count = -n + 1;
        const val = si < src.length ? src[si++] : 0;
        for (let k = 0; k < count && di < expectedBytes; k++) out[di++] = val;
      }
    }
    return out;
  }

  function parseTiffRaw(arrayBuffer) {
    if (!arrayBuffer || arrayBuffer.byteLength < 16) return null;
    const dv = new DataView(arrayBuffer);
    const byteOrder = dv.getUint16(0, false);
    if (byteOrder !== 0x4949 && byteOrder !== 0x4D4D) return null;
    const le = byteOrder === 0x4949;
    const magic = dv.getUint16(2, le);
    if (magic !== 42) return null;
    const ifdOffset = dv.getUint32(4, le);
    if (ifdOffset + 2 > dv.byteLength) return null;

    const entryCount = dv.getUint16(ifdOffset, le);
    const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 8: 2, 9: 4 };
    const tags = {};

    for (let i = 0; i < entryCount; i++) {
      const pos = ifdOffset + 2 + i * 12;
      if (pos + 12 > dv.byteLength) break;
      const tag = dv.getUint16(pos, le);
      const type = dv.getUint16(pos + 2, le);
      const count = dv.getUint32(pos + 4, le);
      const tsize = TYPE_SIZE[type] || 1;
      const total = count * tsize;
      const valOffset = total <= 4 ? pos + 8 : dv.getUint32(pos + 8, le);
      if (valOffset + total > dv.byteLength) continue;
      const vals = [];
      for (let k = 0; k < count; k++) {
        const p = valOffset + k * tsize;
        if (type === 3) vals.push(dv.getUint16(p, le));
        else if (type === 4) vals.push(dv.getUint32(p, le));
        else vals.push(dv.getUint8(p));
      }
      tags[tag] = vals;
    }

    const width = tags[256] && tags[256][0];
    const height = tags[257] && tags[257][0];
    if (!width || !height || width > 8192 || height > 8192) return null;

    const bpsArr = tags[258] || [8];
    const compression = (tags[259] && tags[259][0]) || 1;
    const photo = (tags[262] && tags[262][0]) != null ? tags[262][0] : 1;
    const stripOffsets = tags[273] || [];
    const spp = (tags[277] && tags[277][0]) || 1;
    const rowsPerStrip = (tags[278] && tags[278][0]) || height;
    const stripCounts = tags[279] || [];
    const sampleFormat = (tags[339] && tags[339][0]) || 1;

    if (compression !== 1 && compression !== 32773) return null;
    if (!stripOffsets.length) return null;
    const bps = bpsArr[0];
    if (bps !== 8 && bps !== 16 && !(bps === 32 && spp === 1)) return null;
    if (spp !== 1 && spp !== 3 && spp !== 4) return null;

    const bytesPerSample = bps === 32 ? 4 : bps === 16 ? 2 : 1;
    const bytesPerRow = width * spp * bytesPerSample;
    const raw = new Uint8Array(height * bytesPerRow);
    let rowCursor = 0;

    for (let s = 0; s < stripOffsets.length && rowCursor < height; s++) {
      const rowsInThisStrip = Math.min(rowsPerStrip, height - rowCursor);
      const expected = rowsInThisStrip * bytesPerRow;
      const off = stripOffsets[s];
      const len = stripCounts[s] != null ? stripCounts[s] : Math.min(expected, dv.byteLength - off);
      if (off < 0 || off >= dv.byteLength) return null;
      const slice = new Uint8Array(arrayBuffer, off, Math.min(len, dv.byteLength - off));
      const decoded = compression === 32773 ? unpackPackBits(slice, expected) : slice;
      const copyLen = Math.min(expected, decoded.length);
      raw.set(decoded.subarray(0, copyLen), rowCursor * bytesPerRow);
      rowCursor += rowsInThisStrip;
    }

    return { width, height, bps, spp, photo, le, sampleFormat, raw };
  }

  function decodeTiffToMatrix(arrayBuffer) {
    try {
      const parsed = parseTiffRaw(arrayBuffer);
      if (!parsed) return null;
      const { width, height, bps, spp, photo, le, sampleFormat, raw } = parsed;
      const totalPx = width * height;
      const data = new Float32Array(totalPx);
      const rawView = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      let min = Infinity, max = -Infinity;

      if (bps === 32 && spp === 1) {
        for (let i = 0; i < totalPx; i++) {
          let v;
          if (sampleFormat === 3) {
            v = rawView.getFloat32(i * 4, le);
            if (!isFinite(v)) v = 0;
          } else if (sampleFormat === 1) {
            v = rawView.getUint32(i * 4, le);
          } else {
            v = rawView.getInt32(i * 4, le);
            if (v < 0) v = 0;
          }
          data[i] = v;
          if (v < min) min = v;
          if (v > max) max = v;
        }
      } else if (bps === 16 && spp === 1) {
        for (let i = 0; i < totalPx; i++) {
          let v = rawView.getUint16(i * 2, le);
          if (photo === 0) v = 65535 - v;
          data[i] = v;
          if (v < min) min = v;
          if (v > max) max = v;
        }
      } else {
        const sampleAt = (idx) => (bps === 16 ? rawView.getUint16(idx * 2, le) : raw[idx]);
        const maxRange = bps === 16 ? 65535 : 255;
        for (let i = 0; i < totalPx; i++) {
          const base = i * spp;
          let v;
          if (spp === 1) {
            v = sampleAt(base);
            if (photo === 0) v = maxRange - v;
          } else {
            v = 0.299 * sampleAt(base) + 0.587 * sampleAt(base + 1) + 0.114 * sampleAt(base + 2);
          }
          data[i] = v;
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }

      if (!isFinite(min) || !isFinite(max)) { min = 0; max = 1; }
      return { width, height, data, min, max, bitDepth: bps };
    } catch (_err) {
      return null;
    }
  }

  async function decodeTiffToPngBlob(arrayBuffer) {
    try {
      if (typeof document === 'undefined') return null;
      const parsed = parseTiffRaw(arrayBuffer);
      if (!parsed) return null;
      const { width, height, bps, spp, photo, le, raw } = parsed;

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const imgData = ctx.createImageData(width, height);
      const rgba = imgData.data;

      if (bps === 32 && spp === 1) {
        const rawView = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
        const totalPx = width * height;
        const step = Math.max(1, Math.floor(totalPx / 25000));
        const sampleVals = [];
        for (let i = 0; i < totalPx; i += step) {
          const v = rawView.getInt32(i * 4, le);
          if (v >= 0 && v < 100000) sampleVals.push(v);
        }
        sampleVals.sort((a, b) => a - b);
        const p995 = sampleVals.length ? sampleVals[Math.min(sampleVals.length - 1, Math.floor(sampleVals.length * 0.995))] : 30;
        const vmax = Math.max(p995, 5);
        for (let i = 0; i < totalPx; i++) {
          const v = rawView.getInt32(i * 4, le);
          const o = i * 4;
          if (v < 0 || v >= 100000) {
            rgba[o] = 242; rgba[o + 1] = 242; rgba[o + 2] = 247; rgba[o + 3] = 255;
            continue;
          }
          const t = Math.max(0, Math.min(1, v / vmax));
          const r = Math.round(Math.max(0, Math.min(1, 1.5 - Math.abs(4 * t - 3))) * 255);
          const g = Math.round(Math.max(0, Math.min(1, 1.5 - Math.abs(4 * t - 2))) * 255);
          const b = Math.round(Math.max(0, Math.min(1, 1.5 - Math.abs(4 * t - 1))) * 255);
          rgba[o] = r; rgba[o + 1] = g; rgba[o + 2] = b; rgba[o + 3] = 255;
        }
      } else if (bps === 16 && spp === 1) {
        const rawView = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
        let mn = 65535, mx = 0;
        const totalPx = width * height;
        for (let i = 0; i < totalPx; i++) {
          const v = rawView.getUint16(i * 2, le);
          if (v < mn) mn = v;
          if (v > mx) mx = v;
        }
        const span = mx > mn ? (mx - mn) : 1;
        for (let i = 0; i < totalPx; i++) {
          let g = Math.round(((rawView.getUint16(i * 2, le) - mn) / span) * 255);
          if (photo === 0) g = 255 - g;
          const o = i * 4;
          rgba[o] = g; rgba[o + 1] = g; rgba[o + 2] = g; rgba[o + 3] = 255;
        }
      } else {
        const totalPx = width * height;
        const rawView = bps === 16 ? new DataView(raw.buffer, raw.byteOffset, raw.byteLength) : null;
        const sampleAt = (idx) => bps === 16 ? (rawView.getUint16(idx * 2, le) >> 8) : raw[idx];
        for (let i = 0; i < totalPx; i++) {
          const base = i * spp;
          const o = i * 4;
          if (spp === 1) {
            let g = sampleAt(base);
            if (photo === 0) g = 255 - g;
            rgba[o] = g; rgba[o + 1] = g; rgba[o + 2] = g; rgba[o + 3] = 255;
          } else if (spp === 3) {
            rgba[o] = sampleAt(base);
            rgba[o + 1] = sampleAt(base + 1);
            rgba[o + 2] = sampleAt(base + 2);
            rgba[o + 3] = 255;
          } else {
            rgba[o] = sampleAt(base);
            rgba[o + 1] = sampleAt(base + 1);
            rgba[o + 2] = sampleAt(base + 2);
            rgba[o + 3] = sampleAt(base + 3);
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
      return await new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob || null), 'image/png');
      });
    } catch (_err) {
      return null;
    }
  }

  /* ---------- Core persistence API ---------- */
  async function saveBlob(blob, ext) {
    const cleanExt = String(ext || 'bin').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
    const storageKey = `${uid('m')}.${cleanExt}`;
    const mime = blob.type || MIME_BY_EXT[cleanExt] || 'application/octet-stream';

    if (isDesktopMedia()) {
      const ab = await blob.arrayBuffer();
      const res = await window.optodeckDesktop.saveMedia({
        fileName: storageKey,
        data: new Uint8Array(ab),
        isText: false,
      });
      urlCache.set(storageKey, res.url);
      return { storageKey, url: res.url };
    }

    await idbPut({ key: storageKey, blob, mime });
    const url = URL.createObjectURL(blob);
    urlCache.set(storageKey, url);
    return { storageKey, url };
  }

  async function saveJSON(obj) {
    const storageKey = `${uid('c')}.json`;
    const text = JSON.stringify(obj);
    if (isDesktopMedia()) {
      await window.optodeckDesktop.saveMedia({ fileName: storageKey, data: text, isText: true });
    } else {
      await idbPut({ key: storageKey, text, mime: 'application/json' });
    }
    return { storageKey };
  }

  async function saveCurvePoints(pts, meta) {
    const cleanPts = (pts || []).map(([x, y]) => [Number(x), Number(y)]);
    const { storageKey } = await saveJSON({ pts: cleanPts });
    curveCache.set(storageKey, cleanPts);
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    cleanPts.forEach(([x, y]) => {
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    });
    return {
      storageKey,
      fileName: (meta && meta.fileName) || '导入数据',
      pointCount: cleanPts.length,
      xRange: cleanPts.length ? [xMin, xMax] : null,
      yRange: cleanPts.length ? [yMin, yMax] : null,
      importedAt: new Date().toISOString().slice(0, 10),
    };
  }

  async function saveImageFile(file, caption) {
    const ext = extOf(file.name) || 'png';
    const mime = inferMime(file.name, file.type);
    const saved = await saveBlob(file, ext);
    let previewKey = null;
    if (ext === 'tif' || ext === 'tiff' || mime === 'image/tiff') {
      const ab = await file.arrayBuffer();
      const pngBlob = await decodeTiffToPngBlob(ab);
      if (pngBlob) {
        const prev = await saveBlob(pngBlob, 'png');
        previewKey = prev.storageKey;
      }
    }
    return {
      id: uid('img'),
      storageKey: saved.storageKey,
      previewKey,
      name: file.name,
      mime,
      size: file.size || 0,
      kind: 'image',
      caption: caption != null ? caption : fileStem(file.name),
      addedAt: new Date().toISOString().slice(0, 10),
    };
  }

  async function saveRawFile(file, caption) {
    const ext = extOf(file.name) || 'dat';
    const mime = inferMime(file.name, file.type);
    const saved = await saveBlob(file, ext);
    return {
      id: uid('file'),
      storageKey: saved.storageKey,
      previewKey: null,
      name: file.name,
      mime,
      size: file.size || 0,
      kind: 'data',
      caption: caption != null ? caption : file.name,
      addedAt: new Date().toISOString().slice(0, 10),
    };
  }

  function getUrlFast(storageKey) {
    if (!storageKey) return '';
    if (urlCache.has(storageKey)) return urlCache.get(storageKey);
    if (isDesktopMedia()) {
      const url = `app://optodeck/__media__/${storageKey}`;
      urlCache.set(storageKey, url);
      return url;
    }
    return '';
  }

  async function getBlobURL(storageKey, mime) {
    if (!storageKey) return '';
    if (urlCache.has(storageKey)) return urlCache.get(storageKey);
    if (isDesktopMedia()) {
      const url = `app://optodeck/__media__/${storageKey}`;
      urlCache.set(storageKey, url);
      return url;
    }
    try {
      const rec = await idbGet(storageKey);
      if (!rec) return '';
      const blob = rec.blob instanceof Blob
        ? rec.blob
        : new Blob([rec.text || ''], { type: mime || rec.mime || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      urlCache.set(storageKey, url);
      return url;
    } catch (_err) {
      return '';
    }
  }

  function getCurveSync(storageKey) {
    if (!storageKey) return null;
    return curveCache.get(storageKey) || null;
  }

  async function getCurve(storageKey) {
    if (!storageKey) return null;
    if (curveCache.has(storageKey)) return curveCache.get(storageKey);
    try {
      let text = null;
      if (isDesktopMedia()) {
        text = await window.optodeckDesktop.readMediaText(storageKey);
      } else {
        const rec = await idbGet(storageKey);
        if (rec) {
          text = rec.text != null ? rec.text : (rec.blob ? await rec.blob.text() : null);
        }
      }
      if (!text) return null;
      const parsed = JSON.parse(text);
      const pts = Array.isArray(parsed && parsed.pts) ? parsed.pts : null;
      if (pts) curveCache.set(storageKey, pts);
      return pts;
    } catch (_err) {
      return null;
    }
  }

  async function hydrateCurves(samples) {
    const keys = [];
    (samples || []).forEach((s) => {
      if (!s || !s.curves) return;
      Object.values(s.curves).forEach((c) => {
        if (c && c.storageKey && !curveCache.has(c.storageKey)) keys.push(c.storageKey);
      });
    });
    if (!keys.length) return;
    await Promise.allSettled(keys.map((k) => getCurve(k)));
  }

  function hydrateImages(root) {
    if (!root) return;
    const imgs = root.querySelectorAll('img[data-media-key]');
    imgs.forEach((img) => {
      const key = img.getAttribute('data-media-key');
      if (!key) return;
      const fast = getUrlFast(key);
      if (fast) {
        if (img.getAttribute('src') !== fast) img.src = fast;
        return;
      }
      getBlobURL(key, img.getAttribute('data-media-mime') || '').then((url) => {
        if (url && img.isConnected) img.src = url;
      });
    });
  }

  async function downloadAsset(storageKey, fileName, mime) {
    if (!storageKey) return;
    if (isDesktopMedia()) {
      const bin = await window.optodeckDesktop.readMediaBinary(storageKey);
      if (bin) {
        P.download(fileName || storageKey, new Blob([bin], { type: mime || inferMime(fileName) }));
      }
      return;
    }
    const url = await getBlobURL(storageKey, mime);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || storageKey;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 500);
  }

  async function openExternal(storageKey, fileName, mime) {
    if (!storageKey) return;
    if (isDesktopMedia() && window.optodeckDesktop.openMedia) {
      try {
        await window.optodeckDesktop.openMedia(storageKey);
        return;
      } catch (_err) {
        // fallback to download
      }
    }
    await downloadAsset(storageKey, fileName, mime);
  }

  async function deleteAsset(storageKey) {
    if (!storageKey) return;
    const cachedUrl = urlCache.get(storageKey);
    if (cachedUrl && cachedUrl.startsWith('blob:')) {
      try { URL.revokeObjectURL(cachedUrl); } catch (_e) { /* ignore */ }
    }
    urlCache.delete(storageKey);
    curveCache.delete(storageKey);
    try {
      if (isDesktopMedia()) await window.optodeckDesktop.deleteMedia(storageKey);
      else await idbDelete(storageKey);
    } catch (_err) {
      // ignore cleanup failures
    }
  }

  async function deleteSampleAssets(sample) {
    if (!sample) return;
    const keys = [];
    if (sample.curves) {
      Object.values(sample.curves).forEach((c) => { if (c && c.storageKey) keys.push(c.storageKey); });
    }
    if (sample.files) {
      Object.values(sample.files).forEach((arr) => {
        if (!Array.isArray(arr)) return;
        arr.forEach((f) => {
          if (f && f.storageKey) keys.push(f.storageKey);
          if (f && f.previewKey) keys.push(f.previewKey);
        });
      });
    }
    await Promise.allSettled(keys.map((k) => deleteAsset(k)));
  }

  async function deleteBatchAssets(batch) {
    if (!batch) return;
    const keys = [];
    const collect = (arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((f) => {
        if (f && f.storageKey) keys.push(f.storageKey);
        if (f && f.previewKey) keys.push(f.previewKey);
      });
    };
    collect(batch.purposeImages);
    collect(batch.protocolImages);
    if (batch.results) {
      collect(batch.results.images);
      if (batch.results.analyses && typeof batch.results.analyses === 'object') {
        Object.values(batch.results.analyses).forEach((an) => {
          if (an) collect(an.images);
        });
      }
    }
    await Promise.allSettled(keys.map((k) => deleteAsset(k)));
  }

  P.media = {
    uid,
    isDesktopMedia,
    saveBlob,
    saveJSON,
    saveCurvePoints,
    saveImageFile,
    saveRawFile,
    getUrlFast,
    getBlobURL,
    getCurveSync,
    getCurve,
    hydrateCurves,
    hydrateImages,
    downloadAsset,
    openExternal,
    deleteAsset,
    deleteSampleAssets,
    deleteBatchAssets,
    decodeTiffToPngBlob,
    decodeTiffToMatrix,
  };
})(window.OptoDeck = window.OptoDeck || {});
