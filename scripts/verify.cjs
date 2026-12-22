const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const asar = require('@electron/asar');
const { files, checkWeb, output } = require('./web.cjs');
const pkg = require('../package.json');
const archive = path.join(__dirname, '../dist/win-unpacked/resources/app.asar');
checkWeb();
assert(fs.readFileSync(path.join(__dirname, '../dist/win-unpacked/resources/OptoDeck.Update.exe')).equals(
  fs.readFileSync(path.join(__dirname, '../build-logs/OptoDeck.Update.exe'))), 'Updater must match the local build');
assert(fs.readFileSync(path.join(__dirname, '../dist/win-unpacked/LICENSE.OptoDeck.txt')).equals(
  fs.readFileSync(path.join(__dirname, '../LICENSE'))), 'License must accompany the Windows distribution');
const entries = asar.listPackage(archive).map(name => name.replaceAll('\\', '/').replace(/^\//, ''));
const included = entries.filter(name => !asar.statFile(archive, name).files);
assert.deepEqual(included.sort(), [...pkg.build.files].sort(), 'Unexpected desktop archive contents');
for (const name of included) {
  if (name === 'package.json') {
    const packaged = JSON.parse(asar.extractFile(archive, name).toString('utf8'));
    assert.equal(packaged.version, pkg.version);
    assert.equal(packaged.main, pkg.main);
    continue;
  }
  const base = files.includes(name) ? output : path.resolve(__dirname, '..');
  assert(asar.extractFile(archive, name).equals(fs.readFileSync(path.join(base, name))), name);
}
const exe = path.join(__dirname, '../dist/OptoDeck-Portable-' + pkg.version + '.exe');
assert(fs.statSync(exe).size > 0);
const hash = require('node:crypto').createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
fs.writeFileSync(exe + '.sha256', hash + '  ' + path.basename(exe) + '\n');
console.log('Windows SHA-256:', hash);
console.log('Desktop package verified. All ' + files.length + ' shared files match dist/web byte for byte.');
