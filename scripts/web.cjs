const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist/web');
const files = require('../package.json').build.files.filter(f =>
  /^(index\.html|assets\/[\w-]+\.(jpg|ico|png)|css\/[\w-]+\.css|js\/[\w-]+\.js)$/.test(f));

function checkWeb() {
  const { version } = require('../package.json');
  const html = fs.readFileSync(path.join(output, 'index.html'), 'utf8');
  assert(html.includes('<meta name="optodeck-version" content="' + version + '">'), 'Stale web version');
  for (const file of files.filter(f => /\.(css|js)$/.test(f))) {
    assert(html.includes('"' + file + '?v=' + version + '"'), 'Unversioned asset: ' + file);
  }
  const actual = [];
  for (const item of fs.readdirSync(output, { recursive: true, withFileTypes: true })) {
    assert(!item.isSymbolicLink(), 'Unexpected link in web output');
    if (item.isFile()) actual.push(path.relative(output, path.join(item.parentPath, item.name)).replaceAll('\\', '/'));
  }
  assert.deepEqual(actual.sort(), [...files].sort(), 'Unlisted or missing files in dist/web');
  for (const file of files) {
    assert(fs.readFileSync(path.join(root, file)).equals(fs.readFileSync(path.join(output, file))), file);
  }
}

if (require.main === module) {
  for (const file of files) {
    const src = path.join(root, file);
    const dest = path.join(output, file);
    for (const part of [src, path.dirname(src), path.dirname(output), output, path.dirname(dest), dest]) {
      assert(!fs.lstatSync(part, { throwIfNoEntry: false })?.isSymbolicLink(), 'Unexpected link: ' + part);
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
  checkWeb();
  console.log('Web output verified: ' + files.length + ' assets in dist/web');
}
module.exports = { files, checkWeb, output };
