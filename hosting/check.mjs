import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const major = Number(process.versions.node.split('.')[0]);
if (major < 24) throw new Error('Last Post hosting checks require Node 24 or later.');
function run(args) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
for (const file of readdirSync('static/survival').filter(name => name.endsWith('.js'))) run(['--check', `static/survival/${file}`]);
run(['hosting/build.mjs']);
run(['--test', ...readdirSync('hosting/tests').filter(name => name.endsWith('.test.mjs')).map(name => `hosting/tests/${name}`)]);
