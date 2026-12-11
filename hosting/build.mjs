import { build } from 'esbuild';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'dist');
if (relative(root, output) !== 'dist') throw new Error('Build output must be this project’s dist directory.');
const endpoints = { index: '/', play: '/play', login: '/login', signup: '/signup', dashboard: '/dashboard', account: '/account' };

async function render(name, page = '') {
  let html = await readFile(join(root, 'templates', name), 'utf8');
  html = html.replace(/\{% if dev_refresh_revision is defined %\}[\s\S]*?\{% endif %\}/g, '')
    .replace(/\{\{\s*url_for\('static',\s*filename='([^']+)'\)\s*\}\}/g, (_, path) => `/static/${path}`)
    .replace(/\{\{\s*url_for\('([^']+)'\)\s*\}\}/g, (_, name) => {
      if (!Object.hasOwn(endpoints, name)) throw new Error(`Unknown template endpoint: ${name}`);
      return endpoints[name];
    }).replace(/\{\{\s*page\s*\}\}/g, page);
  if (/\{[%{]|dev-refresh/.test(html)) throw new Error(`Unrendered template: ${name}`);
  return html;
}

const assets = {};
for (const [route, template, page] of [
  ['/', 'start.html', ''], ['/play', 'survival.html', ''],
  ...['signup', 'login', 'dashboard', 'account'].map(page => [`/${page}`, 'accounts.html', page]),
]) assets[route] = { type: 'text/html; charset=utf-8', body: await render(template, page) };

async function addAssets(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await addAssets(path);
    else {
      const name = relative(root, path).replaceAll('\\', '/');
      const type = name.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : name.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/plain; charset=utf-8';
      let body = await readFile(path, 'utf8');
      if (name === 'static/survival/start.js') body = body.replace('Check that the local server is running, then reload.',
        'Check your internet connection and browser graphics settings, then reload.');
      assets[`/${name}`] = { type, body };
    }
  }
}
await addAssets(join(root, 'static', 'survival'));
await addAssets(join(root, 'static', 'vendor', 'three'));
let release;
try { release = JSON.parse(await readFile(join(root, 'RELEASE.json'), 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; release = { version: 5, baseline_public_version: 3 }; }

// Only the verified dist child above is replaced. Source and runtime data stay intact.
await rm(output, { recursive: true, force: true });
await mkdir(join(output, 'server'), { recursive: true });
await mkdir(join(output, '.openai'), { recursive: true });
const passwordLibraryLicense = await readFile(join(root, 'node_modules', '@noble', 'hashes', 'LICENSE'), 'utf8');
await build({
  entryPoints: [join(root, 'hosting', 'worker.mjs')], outfile: join(output, 'server', 'index.js'),
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022', legalComments: 'eof',
  banner: { js: `/* Bundled dependency: @noble/hashes 2.5.0\n${passwordLibraryLicense}\n*/` },
  plugins: [{ name: 'last-post-assets', setup(builder) {
    builder.onResolve({ filter: /^last-post-assets$/ }, () => ({ path: 'assets', namespace: 'game' }));
    builder.onLoad({ filter: /.*/, namespace: 'game' }, () => ({
      contents: `export const assets=${JSON.stringify(assets)};export const release=${JSON.stringify(release)};`, loader: 'js',
    }));
  } }],
});
const manifest = JSON.parse(await readFile(join(root, 'hosting', 'hosting.json'), 'utf8'));
if (!manifest.project_id || manifest.d1 !== 'DB' || manifest.static) throw new Error('Expected the retained Worker Site with DB binding.');
await writeFile(join(output, '.openai', 'hosting.json'), `${JSON.stringify(manifest, null, 2)}\n`);
await cp(join(root, 'drizzle'), join(output, '.openai', 'drizzle'), { recursive: true });
const worker = await import(`data:text/javascript;base64,${Buffer.from(await readFile(join(output, 'server', 'index.js'))).toString('base64')}`);
if (typeof worker.default.fetch !== 'function') throw new Error('Worker must export default.fetch');
console.log(`Built ${Object.keys(assets).length} embedded routes, Worker, and ordered database migrations in ${output}`);
