/* Local data maintenance and on-demand, same-site web updates. */
(function (P) {
  'use strict';
  const { ui, icon, esc, $ } = P;
  const desktop = window.optodeckDesktop?.isDesktop ? window.optodeckDesktop : null;
  const version = desktop?.localOptions?.version || document.querySelector('meta[name="optodeck-version"]').content;
  const label = desktop ? '备份与恢复' : '检查更新';
  const symbol = desktop ? 'shield' : 'reset';
  const semver = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;

  function newer(a, b) {
    const left = a.split('.').map(Number), right = b.split('.').map(Number);
    const i = left.findIndex((v, n) => v !== right[n]);
    return i >= 0 && left[i] > right[i];
  }

  function webUpdates(root) {
    root.innerHTML = `
      <div class="maint-title">${icon('reset')}<div><strong>OptoDeck 网页版</strong><small>当前版本 v${esc(version)}</small></div></div>
      <p role="status" data-status>只检查当前站点已发布的版本。实验记录和附件保留在此浏览器中。</p>
      <div class="maint-actions">
        <button class="gbtn plain sm" type="button" data-check>重新检查</button>
        <button class="gbtn tinted sm" type="button" data-apply hidden>更新至最新版</button>
      </div>`;
    const status = $('[data-status]', root), check = $('[data-check]', root), apply = $('[data-apply]', root);
    if (!['http:', 'https:'].includes(location.protocol)) {
      status.textContent = '当前打开的是离线文件。请在原网站地址检查更新，或手动更新整套网页文件。';
      check.hidden = true;
      return;
    }
    const index = new URL('index.html', location.href);
    let latest = null;
    check.onclick = async () => {
      latest = null;
      check.disabled = true;
      apply.hidden = true;
      status.textContent = '正在检查当前站点的版本…';
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const url = new URL(index);
        url.searchParams.set('check', Date.now());
        const response = await fetch(url, {
          mode: 'same-origin', credentials: 'omit', cache: 'no-store', redirect: 'error',
          referrerPolicy: 'no-referrer', signal: controller.signal,
        });
        if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw new Error();
        const html = await response.text();
        const found = html.match(/<meta name="optodeck-version" content="([^"]+)">/);
        if (!found || !semver.test(found[1]) || !html.includes('src="js/app.js?v=' + found[1] + '"')) throw new Error();
        if (newer(found[1], version)) {
          latest = found[1];
          status.textContent = '发现新版本 v' + latest + '。更新将重新加载当前页面，请先保存编辑和临时分析结果。';
          apply.hidden = false;
        } else {
          status.textContent = found[1] === version ? '已是此站点的最新版本。' : '当前版本较新，已保留当前页面。';
        }
      } catch {
        status.textContent = '暂时无法确认最新版本。请检查网络和站点部署后重试。当前页面可继续使用。';
      } finally {
        clearTimeout(timer);
        check.disabled = false;
      }
    };
    apply.onclick = async () => {
      if (!latest || P.store.busy) return;
      const target = latest;
      const reply = await ui.alert({
        title: '更新到 v' + target + '？',
        message: '已保存的本地数据会保留。未保存的编辑、Mapping 图像和临时分析会随页面重载丢失。',
        actions: [{ label: '稍后', primary: true }, { label: '更新并重载', value: 'update' }],
      });
      if (reply.value !== 'update' || latest !== target || P.store.busy) return;
      const url = new URL(index);
      url.searchParams.set('optodeck-update', target);
      url.hash = location.hash;
      location.replace(url.href);
    };
    check.click();
  }

  function desktopBackups(root) {
    root.innerHTML = `
      <div class="maint-title">${icon('shield')}<div><strong>本机实验资料库</strong><small>桌面版 v${esc(version)} · SHA-256 校验</small></div></div>
      <p>新版本首次打开旧库前会自动备份。手动备份包含已保存的个人记录和附件，不含示例及未保存的编辑。</p>
      <div class="maint-actions">
        <button class="gbtn tinted sm" type="button" data-create>${icon('plus','sm')}立即备份</button>
        <button class="gbtn plain sm" type="button" data-open>${icon('folder','sm')}打开备份目录</button>
      </div>
      <p role="status" data-status>恢复前会再次校验文件，并单独备份当前记录。请在本机妥善保管含实验信息的备份。</p>
      <div class="backup-list" data-history></div>`;
    const history = $('[data-history]', root), status = $('[data-status]', root);
    const types = { upgrade: '首次打开备份', update: '更新前备份', manual: '手动备份', recovery: '恢复前备份' };
    async function load() {
      const items = await desktop.listBackups();
      history.innerHTML = '';
      if (!items.length) history.innerHTML = '<p>当前资料库还没有备份。</p>';
      for (const item of items) {
        const blocked = item.damaged || item.invalid || item.missing || item.empty;
        const row = document.createElement('article');
        row.className = 'backup-item';
        const date = new Date(item.time).toLocaleString('zh-CN', { hour12: false });
        const summary = item.damaged ? '备份清单损坏' : item.invalid ? '原记录格式异常，仅保留副本'
          : item.missing ? '原库缺少 ' + item.missing + ' 个附件' : item.empty ? '没有可恢复的记录'
          : item.batches + ' 个批次 · ' + item.samples + ' 个样品 · ' + item.attachments + ' 个附件';
        const bytes = !item.bytes ? '' : item.bytes < 1048576
          ? ' · ' + Math.ceil(item.bytes / 1024) + ' KB' : ' · ' + (item.bytes / 1048576).toFixed(2) + ' MB';
        const from = item.previous ? ' · v' + item.previous : '';
        row.innerHTML = `<div class="backup-info">
          <strong>${esc((types[item.kind] || '无法读取') + from)}<small>${esc(date)}</small></strong>
          <small class="${blocked ? 'backup-warn' : ''}">${esc(summary + bytes)}</small>
        </div><div class="maint-actions">
          <button class="gbtn plain sm" type="button" data-verify ${item.damaged ? 'disabled' : ''}>校验</button>
          <button class="gbtn plain sm tint-text" type="button" data-restore ${blocked ? 'disabled' : ''}>恢复</button>
        </div>`;
        $('[data-verify]', row).onclick = () => act('正在逐文件校验…', async () => {
          await desktop.verifyBackup(item.id);
          return date + ' 的备份通过完整性校验。';
        });
        $('[data-restore]', row).onclick = () => act('正在检查备份，确认后将先备份当前资料库…', async () =>
          await desktop.restoreBackup(item.id) ? '已恢复，正在重新加载…' : '已取消恢复。');
        history.appendChild(row);
      }
    }

    async function act(message, work) {
      if (root.ariaBusy === 'true') return;
      root.ariaBusy = 'true';
      status.textContent = message;
      const buttons = [...root.querySelectorAll('button:not(:disabled)')];
      buttons.forEach(b => { b.disabled = true; });
      try {
        status.textContent = await work();
      } catch (error) {
        status.textContent = '操作未完成。' + error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
      } finally {
        root.ariaBusy = 'false';
        buttons.forEach(b => { b.disabled = false; });
      }
    }
    $('[data-create]', root).onclick = () => act('正在备份并逐文件校验…', async () => {
      await desktop.createBackup();
      await load();
      return '备份已保存，全部文件通过校验。';
    });
    $('[data-open]', root).onclick = () => act('正在打开…', async () => {
      await desktop.openBackups();
      return '已打开本机备份目录。';
    });
    load().catch(() => { status.textContent = '无法读取备份目录，请检查本机权限。'; });
  }

  function open() {
    if (P.store.busy) return ui.toast({ title: '请等待当前操作完成' });
    const root = document.createElement('div');
    root.className = 'maintenance';
    ui.sheet({ title: label, body: root, cls: desktop ? 'wide' : '' });
    if (desktop) desktopBackups(root);
    else webUpdates(root);
  }

  let updatePanel = null, checkStarted = false;
  const autoKey = P.storagePrefix + '.checkUpdates';
  function enabled() {
    try { return localStorage.getItem(autoKey) !== 'off'; } catch { return true; }
  }

  function markUpdate(offer) {
    const button = $('#desktopUpdates');
    const available = offer.state === 'available';
    button.classList.toggle('has-update', available);
    $('small', button).textContent = available ? 'v' + offer.version : '';
  }

  function openUpdates(initial) {
    if (updatePanel || P.store.busy) return;
    checkStarted = true;
    let installing = false, offer;
    const root = document.createElement('div');
    root.className = 'maintenance release-panel';
    root.innerHTML = `
      <div class="maint-title">${icon('reset')}<div><strong>OptoDeck 桌面版</strong>
        <small>当前版本 v${esc(version)} · GitHub Releases</small></div></div>
      <p role="status" data-update-status>正在检查最新版本…</p>
      <section class="release-notes" hidden><strong>更新日志</strong><pre></pre></section>
      <p data-update-help hidden>请先保存编辑和临时分析。下载并校验后会备份实验资料库，关闭并重启工作台。新版启动失败时会自动回退程序。</p>
      <progress aria-label="更新下载进度" max="100" hidden></progress>
      <div class="maint-actions">
        <button type="button" class="gbtn plain sm" data-update-check>重新检查</button>
        <button type="button" class="gbtn plain sm" data-update-later hidden>稍后</button>
        <button type="button" class="gbtn tinted sm" data-update-install hidden>备份并更新</button>
        <button type="button" class="gbtn plain sm" data-update-cancel hidden>取消下载</button>
      </div>
      <label class="update-pref"><input type="checkbox" data-autocheck> 启动时检查 GitHub Releases</label>`;
    const status = $('[data-update-status]', root), notes = $('.release-notes', root);
    const check = $('[data-update-check]', root), install = $('[data-update-install]', root);
    const later = $('[data-update-later]', root), auto = $('[data-autocheck]', root);
    const progress = $('progress', root), cancel = $('[data-update-cancel]', root);
    const sh = ui.sheet({ title: '检查更新', body: root, canClose: () => !installing,
      onClose: () => { updatePanel = null; } });
    updatePanel = sh;
    later.onclick = sh.close;
    auto.checked = enabled();
    auto.onchange = () => {
      try { localStorage.setItem(autoKey, auto.checked ? 'on' : 'off'); }
      catch { auto.checked = enabled(); ui.toast({ title: '无法保存设置', tone: 'error' }); }
    };

    function show(result) {
      if (updatePanel !== sh) return;
      offer = result;
      markUpdate(result);
      const found = result.state === 'available';
      check.disabled = false;
      notes.hidden = later.hidden = !found;
      install.hidden = $('[data-update-help]', root).hidden = !result.canInstall;
      if (found) {
        $('pre', notes).textContent = result.notes || '此版本没有附加更新说明。';
        const size = !result.size ? '' : result.size < 1048576
          ? ' · ' + Math.ceil(result.size / 1024) + ' KB' : ' · ' + (result.size / 1048576).toFixed(1) + ' MB';
        status.textContent = '发现新版本 v' + result.version + size + (result.reason ? '。' + result.reason : '');
      } else {
        status.textContent = result.state === 'current' ? '已是最新稳定版。'
          : result.state === 'none' ? '此仓库尚无可用的正式版本。'
          : result.reason || '暂时无法检查，请稍后重试。';
      }
    }
    check.onclick = async () => {
      check.disabled = true;
      notes.hidden = later.hidden = install.hidden = $('[data-update-help]', root).hidden = true;
      status.textContent = '正在检查最新版本…';
      try { show(await desktop.checkUpdates()); } catch { show({ state:'error' }); }
    };
    cancel.onclick = () => desktop.cancelUpdate();
    install.onclick = async () => {
      if (!offer?.canInstall || installing || P.store.busy) return;
      installing = true;
      const close = $('[data-x]', sh.node);
      close.disabled = check.disabled = later.disabled = install.disabled = auto.disabled = true;
      const unsubscribe = desktop.onUpdateProgress(({phase,percent}) => {
        progress.hidden = cancel.hidden = phase !== 'download';
        if (!progress.hidden) progress.value = percent;
        status.textContent = ({
          download: '正在下载 v' + offer.version + ' · ' + percent + '%',
          verify: '正在核对文件大小和 SHA-256…',
          backup: '正在备份并校验资料库和附件，请稍候…',
          restart: '正在准备重启。新版通过启动检查后将自动打开。',
        })[phase];
      });
      try {
        await desktop.installUpdate(offer.version);
      } catch (error) {
        installing = false;
        close.disabled = check.disabled = later.disabled = install.disabled = auto.disabled = false;
        progress.hidden = cancel.hidden = true;
        status.textContent = error.message;
      } finally { unsubscribe(); }
    };
    if (initial?.state) show(initial);
    else check.click();
  }

  async function ready() {
    if (!desktop) return;
    try {
      const action = await desktop.updatesReady();
      if (action === 'updated') {
        ui.toast({ title: '已更新至 v' + version, message: '原资料库与更新前的备份一致。', tone: 'success' });
      } else if (action === 'rollback') {
        ui.toast({ title: '更新未完成，已回退至 v' + version, message: '更新前备份已保留，可稍后重新检查。', duration: 8500 });
      } else if (action === 'check' && enabled() && !checkStarted) {
        const info = await desktop.checkUpdates();
        if (info.state !== 'available' || checkStarted) return;
        markUpdate(info);
        if (P.store.busy || $('.sheet, .alert, .lightbox') || location.hash === '#mapping') {
          ui.toast({ title: '发现新版 v' + info.version, message: '请在「检查更新」查看更新日志。' });
        } else openUpdates(info);
      }
    } catch { /* Offline checks must never interrupt local work. */ }
  }

  function setup() {
    const button = $('#maintenanceBtn');
    button.innerHTML = icon(symbol, 'sm') + '<span>' + label + '</span><small>v' + esc(version) + '</small>';
    button.onclick = open;
    if (desktop) {
      const update = document.createElement('button');
      update.id = 'desktopUpdates';
      update.className = 'maintenance-entry';
      update.type = 'button';
      update.setAttribute('aria-haspopup', 'dialog');
      update.innerHTML = icon('reset','sm') + '<span>检查更新</span><small></small>';
      update.onclick = () => openUpdates();
      button.after(update);
      if (desktop.localOptions?.backupNotice) ui.toast({
        title: '备份与恢复', message: desktop.localOptions.backupNotice, duration: 6500,
      });
      return;
    }
    const url = new URL(location.href);
    const expected = url.searchParams.get('optodeck-update');
    if (expected && semver.test(expected)) {
      url.searchParams.delete('optodeck-update');
      history.replaceState(history.state, '', url);
      ui.toast(newer(expected, version) ? { title: '站点仍在更新，请稍后重试', tone: 'error' }
        : { title: '已更新至 v' + version, tone: 'success' });
    }
  }
  P.maintenance = { setup, ready, menu: { label, icon: symbol, action: open },
    desktopMenus: desktop ? [{ label: '检查更新', icon: 'reset', action: () => openUpdates() }] : [] };
})(window.OptoDeck);
