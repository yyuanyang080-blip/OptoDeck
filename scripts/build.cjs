// Share Electron's verified download cache between development and packaging.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { downloadArtifact } = require('@electron/get');
const { build, Platform, Arch } = require('electron-builder');
const { version } = require('electron/package.json');
const checksums = require('electron/checksums.json');

async function main() {
  require('./updater-build.cjs').buildHelper();
  const name = 'electron-v' + version + '-win32-x64.zip';
  const zip = await downloadArtifact({
    version, artifactName: 'electron', platform: 'win32', arch: 'x64', checksums,
    cacheRoot: process.env.electron_config_cache,
  });
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(zip)) hash.update(chunk);
  assert.equal(hash.digest('hex'), checksums[name], 'Unexpected Electron archive');
  await build({
    projectDir: path.resolve(__dirname, '..'),
    targets: Platform.WINDOWS.createTarget(['portable', 'dir'], Arch.x64),
    config: { electronDist: zip },
    publish: 'never',
  });
}

main().catch(error => { console.error(error); process.exitCode = 1; });
