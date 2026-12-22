/* OptoDeck · UI kit: icons, glass menus, sheets, alerts, segmented, island toast */
(function (P) {
  'use strict';

  /* ---------- helpers ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const isMobile = () => window.matchMedia('(max-width: 899px)').matches;

  /* ---------- SF-Symbols-like icon set ---------- */
  const ICONS = {
    overview: '<path d="M3.5 3.5v17h17"/><path d="M7.5 15.5l3.8-4.2 3 2.8 5.2-6.1"/>',
    batches: '<path d="M12 3.2l8.8 4.4-8.8 4.4-8.8-4.4z"/><path d="M3.2 12l8.8 4.4 8.8-4.4"/><path d="M3.2 16.4l8.8 4.4 8.8-4.4"/>',
    archive: '<path d="M3 13.5h5l1.5 2.5h5l1.5-2.5h5"/><path d="M5.6 5h12.8L21 13.5V18.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-5z"/>',
    compare: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    literature: '<path d="M4 4h4v16H4zM10 4h4v16h-4z"/><path d="M15.6 5.4l3.7-1 3.2 14.7-3.7 1z"/>',
    export: '<path d="M12 3v12M8 7l4-4 4 4"/><path d="M8.5 10H6.5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chevR: '<path d="M9 5l7 7-7 7"/>',
    chevL: '<path d="M15 5l-7 7 7 7"/>',
    chevD: '<path d="M5 9l7 7 7-7"/>',
    updown: '<path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    xmark: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    sidebar: '<rect x="3" y="4.5" width="18" height="15" rx="3.2"/><path d="M9.5 4.5v15M5.5 8.5h1.5M5.5 11.5h1.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M2.5 12h2M19.5 12h2M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    moon: '<path d="M20 14.6A8 8 0 0 1 9.4 4a8 8 0 1 0 10.6 10.6z"/>',
    auto: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.2"/>',
    bolt: '<path d="M13 2.5L4.5 13.5H11l-1 8 8.5-11H12z"/>',
    sparkle: '<path d="M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    wave: '<path d="M2.5 12h3l2.2-6 3.3 12 3-9 2.2 6 1.8-3h3.5"/>',
    peaks: '<path d="M3 20h18"/><path d="M3.5 19h2.5l1.5-2 1.6-11 1.6 11 1.3-3 1.2 3h1.3l1.2-6 1.2 6h3.6"/>',
    giwaxs: '<path d="M4 20h16M4 20V4"/><path d="M4 13a7 7 0 0 1 7 7"/><path d="M4 8a12 12 0 0 1 12 12"/><circle cx="8.9" cy="15.1" r="1.2" fill="currentColor" stroke="none"/><circle cx="12.5" cy="11.5" r="1.2" fill="currentColor" stroke="none"/>',
    timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.6 2.2M9.5 2.5h5"/>',
    pulse: '<path d="M2.5 17c3.2 0 3.2-10 6.4-10s3.2 10 6.4 10 3.2-5.5 6.2-5.5"/>',
    eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h2l1.2-2h4.6l1.2 2h2A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5z"/><circle cx="12" cy="13" r="3.5"/>',
    insituPl: '<path d="M3 17.5c2.2 0 3.2-7.5 6-7.5s3.3 5 6 5c1.8 0 3-2.5 6-2.5"/><path d="M16.5 3.5l1 2.7 2.7 1-2.7 1-1 2.7-1-2.7-2.7-1 2.7-1z"/>',
    lsPl: '<circle cx="6.5" cy="6.5" r="2.2"/><path d="M6.5 2v1.3M6.5 9.7V11M2 6.5h1.3M9.7 6.5H11M3.4 3.4l.9.9M8.7 8.7l.9.9"/><path d="M3 19.5c4.5 0 6-2 8.5-7s4.5-6.5 9.5-6.5"/>',
    mountain: '<path d="M2.5 19.5l6-9.5 4 5.5 3-4 6 8z"/>',
    shield: '<path d="M12 3l7.5 3v5.6c0 4.4-3.2 8.2-7.5 9.4-4.3-1.2-7.5-5-7.5-9.4V6z"/><path d="M8.6 12.2l2.4 2.4 4.4-4.6"/>',
    flask: '<path d="M9 3h6M10 3v6L4.6 18.4A1.8 1.8 0 0 0 6.2 21h11.6a1.8 1.8 0 0 0 1.6-2.6L14 9V3"/><path d="M7.2 15h9.6"/>',
    cube: '<path d="M12 2.8l8.5 4.7v9L12 21.2l-8.5-4.7v-9z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9.2"/>',
    doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    table: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10"/>',
    download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><path d="M5 20h14"/>',
    tag: '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1 1 0 0 1 0 1.4l-7.3 7.3a1 1 0 0 1-1.4 0z"/><circle cx="8" cy="8" r="1.5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    ellipsis: '<circle cx="5.5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
    chart: '<path d="M3.5 3.5v17h17"/><path d="M6.5 16c3-8.5 5-8.5 7-4.5s4 3 7-6"/>',
    scatter: '<path d="M3.5 3.5v17h17"/><circle cx="8.5" cy="14.5" r="1.4"/><circle cx="12" cy="10.5" r="1.4"/><circle cx="16" cy="12.5" r="1.4"/><circle cx="18" cy="7" r="1.4"/>',
    arrowUR: '<path d="M7 17L17 7M8.5 7H17v8.5"/>',
    thermo: '<path d="M14 14.6V5a2 2 0 0 0-4 0v9.6a4 4 0 1 0 4 0z"/><path d="M12 10v6.5"/>',
    gauge: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l3.5-5"/>',
    folder: '<path d="M3 7.5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    tray: '<path d="M12 4v9M8.5 9.5L12 13l3.5-3.5"/><path d="M3.5 14h4.5l1.2 2.2h5.6L16 14h4.5v4a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    swap: '<path d="M7 4L3.5 7.5 7 11M3.5 7.5h13M17 13l3.5 3.5L17 20M20.5 16.5h-13"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    reset: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9"/>',
    upload: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5"/><path d="M4 15.5v2.5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M20.5 15.5l-4.5-4.5-5.5 5.5-2.5-2.5-4.5 4.5"/>',
    edit: '<path d="M12 20h8"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    zoomIn: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2M11 8v6M8 11h6"/>',
    zoomOut: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2M8 11h6"/>',
    external: '<path d="M14 4h6v6M10 14L20 4"/><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/>',
    fileText: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
    layers: '<path d="M12 3l8.5 4.5L12 12 3.5 7.5z"/><path d="M3.5 12L12 16.5l8.5-4.5"/><path d="M3.5 16.5L12 21l8.5-4.5"/>',
    mapping: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M3.5 9.5h17M3.5 15h17M9.5 3.5v17M15 3.5v17"/><circle cx="12.2" cy="12.2" r="1.4" fill="currentColor" stroke="none"/>',
    pdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8.5 14.5h2a1.3 1.3 0 0 0 0-2.6h-2v5.1M14 17v-5h1.5a2.2 2.2 0 0 1 0 5H14z"/>',
    crop: '<path d="M6.5 3v14.5H21"/><path d="M3 6.5h14.5V21"/>',
    heatmap: '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.2 4v16M14.8 4v16" opacity=".6"/><path d="M5.5 16.5c3-5 5-8 8.5-7.5 2 .3 3.2-1.5 4.5-3"/>',
  };
  function icon(name, cls) { return `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`; }

  /* ---------- glass highlight tracking ---------- */
  document.addEventListener('pointermove', (e) => {
    const b = e.target.closest && e.target.closest('.gbtn');
    if (!b) return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    b.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });

  /* ---------- menu ---------- */
  let openMenu = null;
  function closeMenu() {
    if (!openMenu) return;
    const { node, anchor } = openMenu;
    openMenu = null;
    if (anchor) { anchor.classList.remove('open'); anchor.setAttribute('aria-expanded', 'false'); }
    node.classList.add('closing');
    setTimeout(() => node.remove(), 200);
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onMenuKey, true);
    window.removeEventListener('resize', closeMenu);
    window.removeEventListener('scroll', closeMenu);
  }
  function onOutside(e) { if (openMenu && !openMenu.node.contains(e.target) && !(openMenu.anchor && openMenu.anchor.contains(e.target))) closeMenu(); }
  function onMenuKey(e) {
    if (!openMenu) return;
    const items = $$('.menu-item', openMenu.node);
    let idx = items.findIndex((i) => i.classList.contains('kbd'));
    if (e.key === 'Escape') { e.preventDefault(); const a = openMenu.anchor; closeMenu(); a && a.focus(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (idx >= 0) items[idx].classList.remove('kbd');
      idx = e.key === 'ArrowDown' ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length;
      items[idx].classList.add('kbd'); items[idx].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && idx >= 0) { e.preventDefault(); items[idx].click(); }
  }
  /**
   * items: [{ value, label, sub, icon, dot, selected, destructive, tint, action } | { sep: true } | { title }]
   */
  function menu(anchor, items, opts) {
    opts = opts || {};
    if (openMenu && openMenu.anchor === anchor) { closeMenu(); return; }
    closeMenu();
    const node = document.createElement('div');
    node.className = 'menu glass';
    node.setAttribute('role', 'menu');
    items.forEach((it) => {
      if (it.sep) { const s = document.createElement('div'); s.className = 'menu-sep'; node.appendChild(s); return; }
      if (it.title) { const t = document.createElement('div'); t.className = 'menu-title'; t.textContent = it.title; node.appendChild(t); return; }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'menu-item' + (it.selected ? ' selected' : '') + (it.destructive ? ' destructive' : '') + (it.tint ? ' tint' : '');
      b.setAttribute('role', 'menuitem');
      b.innerHTML = `<span class="chk">${icon('check', 'sm')}</span>${it.dot ? `<span class="menu-dot ${it.dot}"></span>` : ''}<span class="mi-label">${esc(it.label)}${it.sub ? `<span class="mi-sub">${esc(it.sub)}</span>` : ''}</span>${it.icon ? icon(it.icon, 'sm mi-icon') : ''}`;
      b.addEventListener('click', () => { closeMenu(); setTimeout(() => { if (it.action) it.action(); else if (opts.onSelect) opts.onSelect(it.value, it); }, 10); });
      node.appendChild(b);
    });
    document.body.appendChild(node);
    const r = anchor.getBoundingClientRect();
    if (opts.matchWidth !== false) node.style.minWidth = Math.max(220, r.width) + 'px';
    const nw = node.offsetWidth, nh = node.offsetHeight;
    let top = r.bottom + 8, fromTop = true;
    if (top + nh > innerHeight - 12 && r.top - 8 - nh > 12) { top = r.top - 8 - nh; fromTop = false; }
    top = clamp(top, 12, Math.max(12, innerHeight - nh - 12));
    let left = opts.align === 'end' ? r.right - nw : r.left;
    left = clamp(left, 12, innerWidth - nw - 12);
    node.style.top = top + 'px';
    node.style.left = left + 'px';
    node.style.transformOrigin = `${clamp(r.left + r.width / 2 - left, 0, nw)}px ${fromTop ? '0px' : nh + 'px'}`;
    const sel = $('.menu-item.selected', node);
    if (sel) sel.scrollIntoView({ block: 'nearest' });
    anchor.classList.add('open');
    anchor.setAttribute('aria-expanded', 'true');
    openMenu = { node, anchor };
    setTimeout(() => {
      document.addEventListener('pointerdown', onOutside, true);
      document.addEventListener('keydown', onMenuKey, true);
      window.addEventListener('resize', closeMenu);
      window.addEventListener('scroll', closeMenu, { passive: true });
    }, 0);
  }

  /** Pull-down button that opens a menu of options. options: [{value,label,sub,section,dot}] + extra items */
  function pull(cfg) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pull ' + (cfg.cls || '');
    b.setAttribute('aria-haspopup', 'menu');
    if (cfg.ariaLabel) b.setAttribute('aria-label', cfg.ariaLabel);
    let value = cfg.value;
    const render = () => {
      const o = cfg.options.find((x) => x.value === value);
      b.innerHTML = `${cfg.icon ? icon(cfg.icon, 'sm') : ''}${cfg.prefix ? `<span class="pp">${esc(cfg.prefix)}</span>` : ''}<span class="pv">${esc(o ? (o.short || o.label) : (cfg.placeholder || '—'))}</span>${icon('updown')}`;
      if (cfg.icon) b.firstElementChild.style.cssText = 'margin:0;color:inherit';
    };
    render();
    if (cfg.disabled) b.disabled = true;
    b.addEventListener('click', () => {
      const items = [];
      let section = null;
      cfg.options.forEach((o) => {
        if (o.section && o.section !== section) { if (section !== null || items.length) items.push({ sep: true }); items.push({ title: o.section }); section = o.section; }
        items.push(Object.assign({}, o, { selected: o.value === value }));
      });
      if (cfg.extra && cfg.extra.length) { items.push({ sep: true }); cfg.extra.forEach((x) => items.push(x)); }
      menu(b, items, { align: cfg.align, onSelect: (v) => { if (v !== value) { value = v; render(); cfg.onChange && cfg.onChange(v); } } });
    });
    b.setValue = (v) => { value = v; render(); };
    return b;
  }

  /* ---------- segmented control ---------- */
  function segmented(cfg) {
    const wrap = document.createElement('div');
    wrap.className = 'seg ' + (cfg.cls || '');
    wrap.setAttribute('role', 'tablist');
    const thumb = document.createElement('span');
    thumb.className = 'seg-thumb';
    wrap.appendChild(thumb);
    let value = cfg.value;
    cfg.options.forEach((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.dataset.value = o.value;
      b.innerHTML = esc(o.label) + (o.count != null ? `<span class="cnt">${o.count}</span>` : '');
      if (o.value === value) { b.classList.add('on'); b.setAttribute('aria-selected', 'true'); }
      b.addEventListener('click', () => {
        if (value === o.value) return;
        value = o.value;
        $$('button', wrap).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
        place();
        cfg.onChange && cfg.onChange(value);
      });
      wrap.appendChild(b);
    });
    function place(instant) {
      const b = $('button.on', wrap);
      if (!b || !b.offsetWidth) return;
      if (instant) thumb.style.transition = 'none';
      wrap.style.setProperty('--tx', b.offsetLeft + 'px');
      thumb.style.width = b.offsetWidth + 'px';
      thumb.style.transform = `translateX(${b.offsetLeft}px)`;
      if (instant) { thumb.offsetWidth; requestAnimationFrame(() => { thumb.style.transition = ''; }); }
    }
    wrap.addEventListener('pointerdown', () => wrap.classList.add('pressing'));
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => wrap.addEventListener(ev, () => wrap.classList.remove('pressing')));
    let first = true;
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { place(first); first = false; }).observe(wrap);
    else setTimeout(() => place(true), 0);
    return wrap;
  }

  /* ---------- switch ---------- */
  function switchHTML(id, checked, cls, label) {
    return `<span class="switch ${cls || ''}"><input type="checkbox" role="switch" ${id ? `id="${id}"` : ''} ${checked ? 'checked' : ''} aria-label="${esc(label || '')}"><span class="track"><span class="thumb"></span></span></span>`;
  }

  /* ---------- sheet ---------- */
  let sheetCount = 0;
  function sheet(cfg) {
    closeMenu();
    const bd = document.createElement('div');
    bd.className = 'backdrop';
    const sh = document.createElement('div');
    sh.className = 'sheet glass' + (cfg.cls ? ' ' + cfg.cls : '');
    sh.setAttribute('role', 'dialog');
    sh.setAttribute('aria-modal', 'true');
    sh.setAttribute('aria-label', cfg.title || '');
    sh.innerHTML = `<div class="sheet-grabber"></div>
      <div class="sheet-head">
        <button class="gbtn glass icon" type="button" data-x aria-label="关闭">${icon('xmark')}</button>
        <h2>${esc(cfg.title || '')}</h2>
        ${cfg.onDone ? `<button class="gbtn tinted icon" type="button" data-ok aria-label="${esc(cfg.doneLabel || '完成')}">${icon('check')}</button>` : '<span class="ph"></span>'}
      </div>
      <div class="sheet-body"></div>`;
    const body = $('.sheet-body', sh);
    if (typeof cfg.body === 'string') body.innerHTML = cfg.body; else if (cfg.body) body.appendChild(cfg.body);
    if (cfg.foot) { const f = document.createElement('div'); f.className = 'sheet-foot'; if (typeof cfg.foot === 'string') f.innerHTML = cfg.foot; else f.appendChild(cfg.foot); sh.appendChild(f); }
    document.body.appendChild(bd);
    document.body.appendChild(sh);
    sheetCount++;
    document.body.classList.add('sheet-open');
    let closed = false;
    let saving = false;
    const prevFocus = document.activeElement;
    function close() {
      if (closed || cfg.canClose?.() === false) return;
      closed = true;
      sh.classList.add('closing'); bd.classList.add('closing');
      sheetCount--;
      if (!sheetCount) document.body.classList.remove('sheet-open');
      document.removeEventListener('keydown', onKey);
      setTimeout(() => { sh.remove(); bd.remove(); }, 320);
      cfg.onClose && cfg.onClose();
      if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
    }
    function onKey(e) { if (e.key === 'Escape' && !$('.alert') && !$('.lightbox')) close(); }
    document.addEventListener('keydown', onKey);
    bd.addEventListener('click', close);
    $('[data-x]', sh).addEventListener('click', close);
    const ok = $('[data-ok]', sh);
    if (ok) {
      ok.addEventListener('click', async () => {
        if (saving || closed) return;
        saving = true;
        ok.disabled = true;
        try {
          const res = await cfg.onDone(api);
          if (res !== false) close();
        } catch (err) {
          toast({ tone: 'error', title: '操作失败', message: (err && err.message) || '请检查输入或文件格式' });
        } finally {
          saving = false;
          if (!closed) ok.disabled = false;
        }
      });
    }
    // drag to dismiss (mobile)
    const handle = [$('.sheet-grabber', sh), $('.sheet-head', sh)];
    let startY = null, dy = 0, t0 = 0;
    handle.forEach((h) => h.addEventListener('pointerdown', (e) => {
      if (cfg.canClose?.() === false || !isMobile() || e.target.closest('button')) return;
      startY = e.clientY; dy = 0; t0 = performance.now();
      sh.style.animation = 'none'; sh.style.transition = 'none';
      h.setPointerCapture(e.pointerId);
    }));
    handle.forEach((h) => h.addEventListener('pointermove', (e) => {
      if (startY == null) return;
      dy = e.clientY - startY;
      const d = dy > 0 ? dy : -Math.sqrt(-dy) * 3;
      sh.style.transform = `translateY(${d}px)`;
    }));
    handle.forEach((h) => h.addEventListener('pointerup', () => {
      if (startY == null) return;
      const v = dy / Math.max(1, performance.now() - t0);
      startY = null;
      if (dy > 120 || v > 0.6) { sh.style.transition = ''; close(); }
      else { sh.style.transition = 'transform .5s var(--spring-bouncy)'; sh.style.transform = 'translateY(0)'; }
    }));
    const api = { node: sh, body, close };
    setTimeout(() => { const f = $('input, textarea', body); if (f && !isMobile()) f.focus({ preventScroll: true }); }, 350);
    return api;
  }

  /* ---------- alert ---------- */
  function alert(cfg) {
    return new Promise((resolve) => {
      closeMenu();
      const bd = document.createElement('div');
      bd.className = 'backdrop';
      bd.style.zIndex = 165;
      const a = document.createElement('div');
      a.className = 'alert glass';
      a.setAttribute('role', 'alertdialog');
      const actions = cfg.actions || [{ label: '好', primary: true }];
      a.innerHTML = `<h3>${esc(cfg.title)}</h3>${cfg.message ? `<p>${esc(cfg.message)}</p>` : ''}${cfg.input ? `<input class="a-input" type="text" placeholder="${esc(cfg.input.placeholder || '')}" value="${esc(cfg.input.value || '')}">` : ''}<div class="a-actions"></div>`;
      const row = $('.a-actions', a);
      const inp = $('.a-input', a);
      const done = (val) => {
        a.classList.add('closing'); bd.classList.add('closing');
        setTimeout(() => { a.remove(); bd.remove(); }, 220);
        document.removeEventListener('keydown', onKey, true);
        resolve(val);
      };
      actions.forEach((ac, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'gbtn ' + (ac.primary ? 'tinted' : 'plain') + (ac.destructive ? ' destructive' : '');
        if (ac.destructive && ac.primary) { b.style.background = 'var(--red)'; b.style.color = '#fff'; b.style.boxShadow = 'none'; }
        b.textContent = ac.label;
        b.addEventListener('click', () => done({ index: i, value: ac.value, input: inp ? inp.value.trim() : null }));
        row.appendChild(b);
      });
      function onKey(e) {
        if (e.key === 'Escape') { e.stopPropagation(); done({ index: -1, cancelled: true }); }
        if (e.key === 'Enter') { const p = actions.findIndex((x) => x.primary); if (p >= 0) { e.preventDefault(); row.children[p].click(); } }
      }
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(bd);
      document.body.appendChild(a);
      if (inp) setTimeout(() => { inp.focus(); inp.select(); }, 60);
    });
  }

  /* ---------- Dynamic-Island toast ---------- */
  let island = null, tA = 0, tB = 0, pendingFill = 0;
  function toast(cfg) {
    if (!island) {
      island = document.createElement('div');
      island.className = 'island';
      island.setAttribute('role', 'status');
      island.setAttribute('aria-live', 'polite');
      document.body.appendChild(island);
      island.addEventListener('click', () => { clearTimeout(tA); clearTimeout(tB); island.classList.remove('expanded'); setTimeout(() => island.classList.remove('show'), 350); });
    }
    const host = document.querySelector('dialog.cond-zoom[open]') || document.body;
    if (island.parentNode !== host) host.appendChild(island);
    const tone = cfg.tone || 'info';
    const ic = cfg.icon || (tone === 'error' ? 'xmark' : tone === 'success' ? 'check' : 'info');
    clearTimeout(tA); clearTimeout(tB);
    clearTimeout(pendingFill);
    const wasOpen = island.classList.contains('expanded');
    const fill = () => {
      island.className = 'island show ' + tone;
      island.innerHTML = `<span class="is-icon">${icon(ic)}</span><span class="is-text"><b>${esc(cfg.title)}</b>${cfg.message ? `<span>${esc(cfg.message)}</span>` : ''}</span>`;
      if (cfg.action) {
        const button = document.createElement('button');
        button.className = 'is-action';
        button.type = 'button';
        button.textContent = cfg.action.label;
        button.onclick = (event) => {
          event.stopPropagation();
          island.classList.remove('expanded', 'show');
          cfg.action.run();
        };
        island.appendChild(button);
      }
      island.offsetWidth;
      requestAnimationFrame(() => island.classList.add('expanded'));
    };
    if (wasOpen) { island.classList.remove('expanded'); pendingFill = setTimeout(fill, 260); } else fill();
    tA = setTimeout(() => island.classList.remove('expanded'), cfg.duration || 2800);
    tB = setTimeout(() => island.classList.remove('show'), (cfg.duration || 2800) + 450);
  }

  /* ---------- number roll ---------- */
  function countUp(node, to, dec, dur) {
    if (to == null || !isFinite(to)) { node.textContent = '—'; return; }
    const t0 = performance.now();
    dur = dur || 900;
    const from = 0;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - p, 4);
      node.textContent = (from + (to - from) * e).toFixed(dec || 0);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ---------- files ---------- */
  function noExport(message = '当前筛选没有可导出的数据，请调整筛选条件') {
    toast({ tone: 'info', title: '暂无可导出内容', message });
  }

  async function saveDesktop(name, save) {
    toast({ title: '正在保存', message: name });
    try {
      const result = await save();
      if (result?.canceled) return toast({ title: '已取消保存', message: name });
      if (!result?.ok) throw new Error(result?.reason || '未能保存文件，请检查目标文件夹');
      toast({
        tone: 'success', title: '文件已保存', message: result.name, duration: 6000,
        action: { label: '打开文件夹', run: () => window.optodeckDesktop.revealExport(result.id) },
      });
    } catch (err) {
      const reason = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
      toast({
        tone: 'error', title: '保存失败', message: reason, duration: 9000,
        action: { label: '重新保存', run: () => saveDesktop(name, save) },
      });
    }
  }

  function download(name, data, type) {
    if (data == null) return noExport('文件生成失败，请重新导出');
    const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'text/plain;charset=utf-8' });
    if (!blob.size) return noExport();
    name = name.replace(/[<>:"/\\|?*]/g, '_');
    const desktop = window.optodeckDesktop;
    if (desktop?.saveExport && /\.(csv|svg|png|md)$/i.test(name)) {
      return saveDesktop(name, async () => desktop.saveExport({ name, bytes: new Uint8Array(await blob.arrayBuffer()) }));
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    toast({ title: '已请求浏览器下载', message: name });
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function downloadCsv(name, rows) {
    if (rows.length < 2) return noExport();
    return P.download(name, csv(rows), 'text/csv;charset=utf-8');
  }
  function csv(rows) {
    return '\ufeff' + rows.map((r) => r.map((c) => { const s = c == null ? '' : String(c); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
  }

  /* ---------- lightbox ---------- */
  function lightbox(items, startIndex) {
    const list = (items || []).filter(Boolean);
    if (!list.length) return;
    let idx = clamp(startIndex || 0, 0, list.length - 1);
    let zoomed = false;

    const lb = document.createElement('div');
    lb.className = 'lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', '图像查看器');
    lb.innerHTML = `
      <div class="lb-backdrop"></div>
      <div class="lb-panel glass">
        <div class="lb-bar">
          <div class="lb-title-wrap">
            <b class="lb-cap"></b>
            <small class="lb-meta"></small>
          </div>
          <div class="lb-actions">
            <button class="gbtn plain sm" type="button" data-lb-zoom>${icon('zoomIn', 'sm')}<span>放大 2×</span></button>
            <button class="gbtn plain sm" type="button" data-lb-dl>${icon('download', 'sm')}<span>下载原图</span></button>
            ${window.optodeckDesktop && window.optodeckDesktop.openMedia ? `<button class="gbtn plain sm" type="button" data-lb-open>${icon('external', 'sm')}<span>系统打开</span></button>` : ''}
            <button class="gbtn glass icon sm" type="button" data-lb-close aria-label="关闭">${icon('xmark', 'sm')}</button>
          </div>
        </div>
        <div class="lb-stage">
          ${list.length > 1 ? `<button class="gbtn glass icon lb-nav prev" type="button" data-lb-prev aria-label="上一张">${icon('chevL')}</button>` : ''}
          <div class="lb-img-wrap"><img alt="" class="lb-img"></div>
          ${list.length > 1 ? `<button class="gbtn glass icon lb-nav next" type="button" data-lb-next aria-label="下一张">${icon('chevR')}</button>` : ''}
        </div>
      </div>`;

    document.body.appendChild(lb);
    const imgEl = $('.lb-img', lb);
    const wrapEl = $('.lb-img-wrap', lb);
    const capEl = $('.lb-cap', lb);
    const metaEl = $('.lb-meta', lb);
    const zoomBtn = $('[data-lb-zoom]', lb);

    function syncZoom() {
      wrapEl.classList.toggle('zoomed', zoomed);
      zoomBtn.innerHTML = zoomed ? `${icon('zoomOut', 'sm')}<span>适应屏幕</span>` : `${icon('zoomIn', 'sm')}<span>放大 2×</span>`;
    }

    async function renderItem() {
      const it = list[idx];
      zoomed = false;
      syncZoom();
      capEl.textContent = it.caption || it.name || '图像预览';
      const idxText = list.length > 1 ? `${idx + 1} / ${list.length}` : '';
      metaEl.textContent = [idxText, it.meta, it.name].filter(Boolean).join(' · ');
      const viewKey = it.previewKey || it.storageKey;
      let url = it.url || (viewKey && P.media ? P.media.getUrlFast(viewKey) : '');
      if (!url && viewKey && P.media) url = await P.media.getBlobURL(viewKey, it.mime);
      if (url && lb.isConnected) imgEl.src = url;
    }

    function close() {
      lb.classList.add('closing');
      document.removeEventListener('keydown', onKey, true);
      setTimeout(() => lb.remove(), 220);
    }

    function onKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      else if (e.key === 'ArrowLeft' && list.length > 1) { idx = (idx - 1 + list.length) % list.length; renderItem(); }
      else if (e.key === 'ArrowRight' && list.length > 1) { idx = (idx + 1) % list.length; renderItem(); }
    }

    document.addEventListener('keydown', onKey, true);
    $('.lb-backdrop', lb).addEventListener('click', close);
    $('[data-lb-close]', lb).addEventListener('click', close);
    zoomBtn.addEventListener('click', () => { zoomed = !zoomed; syncZoom(); });
    imgEl.addEventListener('click', () => { zoomed = !zoomed; syncZoom(); });
    $('[data-lb-dl]', lb).addEventListener('click', () => {
      const it = list[idx];
      if (it.storageKey && P.media) P.media.downloadAsset(it.storageKey, it.name, it.mime);
      else if (it.url) P.download(it.name || 'image.png', it.url);
    });
    const openBtn = $('[data-lb-open]', lb);
    if (openBtn) {
      openBtn.addEventListener('click', () => {
        const it = list[idx];
        if (it.storageKey && P.media) P.media.openExternal(it.storageKey, it.name, it.mime);
      });
    }
    const prevBtn = $('[data-lb-prev]', lb);
    const nextBtn = $('[data-lb-next]', lb);
    if (prevBtn) prevBtn.addEventListener('click', () => { idx = (idx - 1 + list.length) % list.length; renderItem(); });
    if (nextBtn) nextBtn.addEventListener('click', () => { idx = (idx + 1) % list.length; renderItem(); });

    renderItem();
  }

  P.esc = esc; P.$ = $; P.$$ = $$; P.icon = icon; P.ICONS = ICONS; P.download = download; P.downloadCsv = downloadCsv; P.csv = csv; P.isMobile = isMobile;
  P.ui = { noExport, saveDesktop, menu, closeMenu, pull, segmented, switchHTML, sheet, alert, toast, countUp, lightbox };
})(window.OptoDeck = window.OptoDeck || {});
