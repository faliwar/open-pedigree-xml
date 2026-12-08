const { spawnSync } = require('node:child_process');
const path = require('node:path');

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 15)) {
  console.error(`OPX requires Node.js 22.15 or newer. Found ${process.version}.`);
  process.exit(1);
}

const expected = require('../package-lock.json').packages['node_modules/webpack'].version;
let installed;
try {
  require.resolve('../node_modules/webpack-cli/package.json');
  installed = require('../node_modules/webpack/package.json').version;
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}

if (installed !== expected) {
  const diagnosis = installed ? `found ${installed}` : 'local build dependencies are missing';
  console.error(`OPX requires local Webpack ${expected} (${diagnosis}). Run npm ci --include=dev, then npm run build.`);
  process.exit(1);
}

const webpack = require.resolve('../node_modules/webpack/bin/webpack.js');
const result = spawnSync(process.execPath, [webpack, '--mode=production', ...process.argv.slice(2)], {
  cwd: path.resolve(__dirname, '..'),
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
