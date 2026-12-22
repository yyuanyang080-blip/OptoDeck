const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');

function compile(source, target, ...options) {
  const compiler = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  execFileSync(compiler, ['/nologo','/target:winexe','/optimize+','/platform:x64','/codepage:65001',
    '/out:' + target, ...options, source], { windowsHide:true, stdio:'inherit' });
}

function buildHelper() {
  const folder = path.join(root, 'build-logs');
  fs.mkdirSync(folder, { recursive:true });
  const target = path.join(folder, 'OptoDeck.Update.exe');
  if (fs.lstatSync(folder).isSymbolicLink() || fs.lstatSync(target,{throwIfNoEntry:false})?.isSymbolicLink()) {
    throw new Error('Unexpected link in helper build path');
  }
  compile(path.join(root, 'electron', 'Update.cs'), target);
  return target;
}
module.exports = { buildHelper, compile };
