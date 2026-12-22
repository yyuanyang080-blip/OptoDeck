// Local synthetic GitHub responses and disposable portable launchers only.
// The launcher lets the real updater exit Electron, swap a locked Windows EXE,
// relaunch, and validate (or reject) the candidate in a second process.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: pause } = require('node:timers/promises');
const built = process.argv.includes('--built');
const root = path.resolve(__dirname, built ? '../dist/win-unpacked/resources/app.asar' : '..');
const current = require('../package.json').version;
const digest = data => createHash('sha256').update(data).digest('hex');
const owner = 'yyuanyang080-blip/OptoDeck';
const latest = 'https://api.github.com/repos/' + owner + '/releases/latest';
const launcherName = 'OptoDeck-Portable.exe';
const notes = '改进离线表征图导出\n- 保留图片和曲线\n<img src=x onerror=alert(1)>';
function fixture(bytes, next = current) {
  const name = 'OptoDeck-Portable-' + next + '.exe';
  const sum = Buffer.from(digest(bytes) + '  ' + name + '\n');
  const tag = 'v' + next;
  const make = (filename, data) => ({
    name:filename, browser_download_url:'https://github.com/' + owner + '/releases/download/' + tag + '/' + filename,
    state:'uploaded', size:data.length, digest:'sha256:' + digest(data),
  });
  const release = { tag_name:tag, body:notes, draft:false, prerelease:false,
    assets:[make(name,bytes),make(name+'.sha256',sum)] };
  const requests = [];
  async function server(url, options) {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert(!options.body && !options.headers.Authorization);
    requests.push(url);
    if (url === latest) return Response.json(release);
    if (url === release.assets[1]?.browser_download_url) return new Response(sum);
    if (url === release.assets[0]?.browser_download_url) return new Response(null,
      {status:302,headers:{Location:'https://release-assets.githubusercontent.com/fixture'}});
    assert.equal(url,'https://release-assets.githubusercontent.com/fixture');
    return new Response(bytes);
  }
  return { server, release, requests, sum };
}

async function logic(tmp) {
  const { Updates, releaseInfo, download } = require('../electron/updates');
  const bytes = Buffer.from('download fixture');
  const {server, release, requests} = fixture(bytes,'5.12.0');
  const offer = releaseInfo(release,'5.9.9');
  assert.equal(offer.version,'5.12.0');
  assert.equal(releaseInfo(release,'5.12.0').state,'current');
  assert.equal(releaseInfo(release,'6.0.0').state,'current');
  for(const flag of ['draft','prerelease']) assert.equal(releaseInfo({...release,[flag]:true}).state,'none');
  for(const tag_name of ['v1.2.3-beta','v1.2','../exe','v2.03.1','v3.0.2?x']) {
    assert.throws(()=>releaseInfo({...release,tag_name}));
  }
  const target = path.join(tmp,launcherName);
  fs.writeFileSync(target,'untouched');
  for (const [response,state] of [[404,'none'],[403,'error'],[503,'error'],[null,'error']]) {
    const updates=new Updates({target,fetcher:async()=>{
      if(!response)throw new Error('offline');
      return new Response('',{status:response});
    }});
    assert.equal((await updates.check()).state,state);
  }
  for(const change of [r=>r.assets.pop(), r=>r.assets.push(r.assets[0]),
    r=>r.assets[0].browser_download_url='https://example.org/file',r=>r.assets[0].size=Infinity,
    r=>r.assets[0].digest='invalid']) {
    const copy=structuredClone(release);
    change(copy);
    const state=await new Updates({target,fetcher:async()=>Response.json(copy)}).check();
    assert.equal(state.canInstall,false);
  }
  const updates=new Updates({target,fetcher:server});
  const [a,b]=await Promise.all([updates.check(),updates.check()]);
  assert.deepEqual(a,b);
  assert.equal(a.canInstall,true);
  assert.deepEqual(requests,[latest]);
  assert(!('exe' in a) && !('url' in a));
  await assert.rejects(updates.install('9.8.7'));
  assert.equal(await download(offer,path.join(tmp,'download.bin'),()=>{},server),digest(bytes));
  for(const [i,override] of [
    ()=>new Response(Buffer.alloc(offer.checksum.size)),
    url=>url===offer.exe.url?new Response(Buffer.alloc(bytes.length)):null,
    url=>url===offer.exe.url?new Response(bytes.slice(1)):null,
    url=>url===offer.exe.url?new Response(null,{status:302,headers:{Location:'https://example.org/test'}}):null,
    url=>url===offer.exe.url?new Response(null,{status:302,headers:{Location:'http://release-assets.githubusercontent.com/test'}}):null,
  ].entries()){
    await assert.rejects(download(offer,path.join(tmp,'fail-'+i),()=>{},
      async(url,opts)=>override(url)||server(url,opts)));
  }
  const cancel=new Updates({target,fetcher:server});
  await cancel.check();
  await assert.rejects(cancel.install(a.version,{},()=>null,()=>cancel.cancel()),/取消/);
  const profile={records:{},host:'optodeck',backups:{saveForUpdate:async()=>{throw new Error('disk full')}}};
  await assert.rejects(updates.install(a.version,profile,async()=>null,()=>{}),/备份失败/);
  assert.equal(fs.readFileSync(target,'utf8'),'untouched');
  console.log('PASS release selection, numeric versions, offline, rate limit, asset allowlist, SHA-256, redirects, cancellation, backup failure');
}

const stub = `using System;
using System.IO;
using System.Diagnostics;
class TestPortable {
    static int Main() {
        string exe=System.Reflection.Assembly.GetExecutingAssembly().Location;
        string dir=Path.GetDirectoryName(exe);
        var env = Environment.GetEnvironmentVariable("OPTODECK_TRIAL");
        #if NEW
        if (String.IsNullOrEmpty(env)) return 8;
        if (Path.GetFileName(dir)=="crash") return 9;
        if (Path.GetFileName(dir)=="timeout") System.Threading.Thread.Sleep(20000);
        if (Path.GetFileName(dir)=="mismatch") Environment.SetEnvironmentVariable("OPTODECK_DATA",new string('0',64));
        #else
        if (!String.IsNullOrEmpty(env)) return 10;
        #endif
        Environment.SetEnvironmentVariable("PORTABLE_EXECUTABLE_FILE", exe);
        Environment.SetEnvironmentVariable("PORTABLE_EXECUTABLE_DIR", dir);
        var info=new ProcessStartInfo(Environment.GetEnvironmentVariable("OPTODECK_TEST_RUNTIME"),
            Environment.GetEnvironmentVariable("OPTODECK_TEST_ARGS"));
        info.UseShellExecute=false;
        info.CreateNoWindow=true;
        using(var p=Process.Start(info)) {
            p.WaitForExit();
            if (Path.GetFileName(dir)=="late-corruption" && String.IsNullOrEmpty(Environment.GetEnvironmentVariable("OPTODECK_ROLLBACK"))) {
                var stages=Directory.GetDirectories(dir,".optodeck-update-*");
                if(stages.Length!=1)return 11;
                File.AppendAllText(Path.Combine(stages[0],"pending.exe"),"damaged");
            }
            return p.ExitCode;
        }
    }
}`;

async function integration(tmp, name, helper) {
  const dir=path.join(tmp,name);
  fs.mkdirSync(dir);
  const target=path.join(dir,launcherName);
  fs.copyFileSync(path.join(tmp,'old.exe'),target);
  fs.copyFileSync(helper,path.join(dir,'OptoDeck.Update.exe'));
  const args='"'+__filename+'" "'+dir+'"'+(built?' --built':'')+(process.argv.includes('--preview')?' --preview':'');
  const env={...process.env, OPTODECK_TEST_RUNTIME:require('electron'),OPTODECK_TEST_ARGS:args};
  for(const k of ['OPTODECK_ROLLBACK','OPTODECK_TRIAL','ELECTRON_RUN_AS_NODE'])delete env[k];
  const initial=spawn(target,[],{env,cwd:dir,windowsHide:true,stdio:'inherit'});
  const [status]=await once(initial,'exit');
  const trace=()=>fs.existsSync(path.join(dir,'trace'))?fs.readFileSync(path.join(dir,'trace'),'utf8'):'no trace';
  assert.equal(status,0,trace());
  const success=name==='success';
  for(let i=0;i<500;i++){
    if(fs.existsSync(path.join(dir,'done')))break;
    if(fs.existsSync(path.join(dir,'failure')))throw new Error(trace());
    await pause(100);
  }
  assert(fs.existsSync(path.join(dir,'done')),trace());
  const stage=path.join(dir,fs.readdirSync(dir).find(f=>f.startsWith('.optodeck-update-')));
  assert.equal(fs.readFileSync(path.join(dir,'roaming','pvsk-lab-workbench','.optodeck-version'),'utf8'),success?current:'1.2.0');
  assert(fs.existsSync(path.join(stage,success?'accepted':'rolled-back')),trace());
  assert(fs.readFileSync(target).equals(fs.readFileSync(path.join(tmp,success?'new.exe':'old.exe'))));
  if(success) assert(fs.readFileSync(path.join(stage,'previous.exe')).equals(fs.readFileSync(path.join(tmp,'old.exe'))));
  assert(fs.readFileSync(path.join(dir,'done'),'utf8')===(success?'updated':'rollback'));
  console.log('PASS portable '+name+': real Windows replacement, backup, startup check, '+(success?'new version accepted':'old EXE and data reopened'));
}

async function tests() {
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'optodeck-release-'));
  try {
    await logic(tmp);
    if(process.platform!=='win32')return;
    const build=require('./updater-build.cjs');
    const helper=built?path.resolve(__dirname,'../dist/win-unpacked/resources/OptoDeck.Update.exe'):path.join(tmp,'helper.exe');
    if(!built)build.compile(path.resolve(__dirname,'../electron/Update.cs'),helper);
    fs.writeFileSync(path.join(tmp,'launcher.cs'),stub);
    build.compile(path.join(tmp,'launcher.cs'),path.join(tmp,'old.exe'));
    build.compile(path.join(tmp,'launcher.cs'),path.join(tmp,'new.exe'),'/define:NEW');
    for(const mode of ['success','crash','mismatch','late-corruption'])await integration(tmp,mode,helper);
    // Exercise the same watchdog with a shorter wait in a disposable build.
    const source=fs.readFileSync(path.join(__dirname,'../electron/Update.cs'),'utf8');
    const short=source.replace('timer.ElapsedMilliseconds < 300000','timer.ElapsedMilliseconds < 1800');
    assert.notEqual(source,short);
    const watchdog=path.join(tmp,'watchdog.exe');
    fs.writeFileSync(path.join(tmp,'watchdog.cs'),short);
    build.compile(path.join(tmp,'watchdog.cs'),watchdog);
    await integration(tmp,'timeout',watchdog);
  } finally {
    assert.equal(path.dirname(tmp),path.resolve(os.tmpdir()));
    assert(path.basename(tmp).startsWith('optodeck-release-') && !fs.lstatSync(tmp).isSymbolicLink());
    fs.rmSync(tmp,{recursive:true,force:true,maxRetries:10,retryDelay:350});
  }
}

async function exerciseApp() {
  const { app, dialog } = require('electron');
  const dir=process.argv[2], tmp=path.dirname(dir);
  assert.equal(path.dirname(tmp),path.resolve(os.tmpdir()));
  assert(path.basename(tmp).startsWith('optodeck-release-'));
  assert.equal(process.env.PORTABLE_EXECUTABLE_FILE,path.join(dir,launcherName));
  const next=!!process.env.OPTODECK_TRIAL, rollback=process.env.OPTODECK_ROLLBACK==='1';
  const trace=s=>fs.appendFileSync(path.join(dir,'trace'),s+'\n');
  const failure=e=>{
    trace(String(e?.stack||e));
    fs.writeFileSync(path.join(dir,'failure'),'failed');
    app.exit(1);
  };
  trace(next?'trial':rollback?'rollback':'launcher');
  const timeout=setTimeout(()=>failure('timeout'),40000);
  try {
    const base=path.join(dir,'roaming');
    const profile=path.join(base,'pvsk-lab-workbench');
    for (const [key,sub] of Object.entries({appData:base,userData:path.join(base,'OptoDeck'),sessionData:profile,
          temp:path.join(dir,'tmp'),downloads:path.join(dir,'downloads')})){
      fs.mkdirSync(sub,{recursive:true});
      app.setPath(key,sub);
    }
    fs.mkdirSync(path.join(profile,'media'),{recursive:true});
    app.disableHardwareAcceleration();
    Object.defineProperty(app,'isPackaged',{value:true});
    Object.defineProperty(process,'resourcesPath',{value:dir});
    const api=fixture(fs.readFileSync(path.join(tmp,'new.exe')));
    global.fetch=api.server;
    if(!next)require(path.join(root,'package.json')).version='1.2.0';
    dialog.showErrorBox=(title,msg)=>failure(title+msg);
    dialog.showMessageBox=async()=>{throw new Error('unexpected profile prompt')};
    app.on('browser-window-created',(_,win)=>{
      win.show=()=>{};
      win.webContents.setBackgroundThrottling(false);
      win.webContents.on('console-message',d=>{if(d.level==='error')trace(d.message)});
    });
    const first=once(app,'browser-window-created');
    require(path.join(root,'electron/main.js'));
    assert.equal(app.getPath('userData'),profile);
    const [,win]=await first;
    const wc=win.webContents;
    await once(wc,'did-finish-load');
    const run=code=>wc.executeJavaScript(code);
    const until=async code=>{
      for(let i=0;i<300;i++){
        if(await run(code))return;
        await pause(50);
      }
      throw new Error('timeout: '+code);
    };
    await until('!!document.querySelector("#view .kpi")');
    const read=()=>run('localStorage.getItem("pvsk-lab.user.v1")');
    const baseline=path.join(dir,'expected');
    if(next||rollback){
      if(next && path.basename(dir)==='mismatch')return; // updater must reject this trial
      await until(next?'document.body.innerText.includes("已更新至")':'document.body.innerText.includes("已回退至")');
      assert.deepEqual(api.requests,[]);
      assert.equal(await read(),fs.readFileSync(baseline,'utf8'));
      assert.deepEqual(await run('OptoDeck.media.getCurve(OptoDeck.store.user.samples[0].curves.xrd.storageKey)'),[[1,6],[2,7]]);
      const copies=await run('optodeckDesktop.listBackups()');
      const update=copies.find(b=>b.kind==='update');
      assert(update && update.attachments===1);
      assert(await run('optodeckDesktop.verifyBackup('+JSON.stringify(update.id)+')'));
      fs.writeFileSync(path.join(dir,'done'),next?'updated':'rollback');
      clearTimeout(timeout);
      return app.exit(0);
    }
    await until('!!document.querySelector(".release-notes pre")');
    assert.deepEqual(api.requests,[latest]);
    assert.equal(await run('document.querySelector(".release-notes pre").textContent'),notes);
    assert(!await run('!!document.querySelector(".release-notes img")'));
    if(process.argv.includes('--preview')&&path.basename(dir)==='success'){
      await run('document.querySelector(".release-notes pre").textContent="模拟发布 · 更新流程演示\\n- 增加启动检查、更新前自动备份与失败回退\\n- 校验实验记录和附件的完整性"');
      win.setSkipTaskbar(true);win.setOpacity(0);win.showInactive();
      await pause(800);
      fs.writeFileSync(path.resolve(__dirname,'../dist/desktop-update.png'),(await wc.capturePage()).toPNG());
    }
    await run('document.querySelector("[data-update-later]").click()');
    await pause(380);
    assert.equal(api.requests.length,1);
    await run('document.querySelector("#desktopUpdates").click()');
    await until('!!document.querySelector("[data-update-install]:not([hidden])")');
    assert.deepEqual(api.requests,[latest,latest]);
    const saved=await run('(async()=>{const P=OptoDeck,c=await P.media.saveCurvePoints([[1,6],[2,7]]);'+
      'P.store.user.batches.push({id:"Batch",date:"2026-01-01"});'+
      'P.store.user.samples.push({id:"S",batch:"Batch",m:{},curves:{xrd:c}});'+
      'localStorage.setItem("pvsk-lab.demo","0");return P.store.save()})()');
    assert(saved);
    fs.writeFileSync(baseline,await read());
    // The renderer is destroyed on a successful handoff. Watch for a failure
    // in the page instead of polling a frame that is about to disappear.
    trace('requested');
    let quitting=false;
    app.once('before-quit',()=>{quitting=true;clearTimeout(timeout)});
    try {
      const problem=await run('new Promise(resolve=>{'+
        'const b=document.querySelector("[data-update-install]");b.click();'+
        'new MutationObserver(()=>{if(!b.disabled)resolve(document.querySelector("[data-update-status]").innerText)})'+
        '.observe(b,{attributes:true,attributeFilter:["disabled"]})})');
      if (!quitting) failure(problem);
    } catch(error) { if(!quitting)throw error; }
  } catch(e){failure(e)}
}

if(process.versions.electron) exerciseApp().catch(e=>{console.error(e);require('electron').app.exit(1)});
else tests().catch(e=>{console.error(e);process.exitCode=1});
