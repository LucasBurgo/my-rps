import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../../dist/server/index.js', import.meta.url), 'utf8');
const { default: worker } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const get = (path, env = {}, method = 'GET') => worker.fetch(new Request(`https://last-post.test${path}`, { method }), env);

test('packaged Worker serves native Start, the actual FPS modules and account screens', async () => {
  assert.match(source, /Copyright \(c\) 2022 Paul Miller/);
  const start = await get('/');
  assert.equal(start.status, 200);
  assert.match(await start.text(), /action="\/play"/);
  const play = await get('/play/');
  assert.equal(play.status, 200);
  assert.match(await play.text(), /id="game-canvas"/);
  for (const path of ['/static/survival/game.js', '/static/survival/hands.js', '/static/survival/results.js', '/static/vendor/three/three.module.js']) {
    const response = await get(path, { DB: {} });
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), /javascript/);
    assert.ok((await response.text()).length > 100, path);
  }
  const login = await get('/login');
  assert.match(await login.text(), /data-page="login"/);
  const signup = await get('/signup');
  assert.match(await signup.text(), /data-page="signup"/);
});

test('packaged private pages redirect guests and do not expose cached account content', async () => {
  for (const path of ['/dashboard', '/account']) {
    const response = await get(path, { DB: {} });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/login');
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  const response = await get('/login');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal((await get('/dashboard')).status, 503);
});

test('packaged routes reject legacy RPS, wrong methods, missing assets and development refresh', async () => {
  for (const path of ['/play-round', '/static/style.css', '/static/dev-refresh.js', '/missing']) assert.equal((await get(path)).status, 404, path);
  const response = await worker.fetch(new Request('https://last-post.test/', { method: 'POST' }), {});
  assert.equal(response.status, 405);
  const head = await get('/play', {}, 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await get('/survival')).headers.get('location'), '/');
});

test('packaged release metadata identifies the selected baseline and the account build', async () => {
  const response = await get('/release.json');
  assert.equal(response.status, 200);
  const release = await response.json();
  assert.equal(release.version, 5);
  assert.equal(release.baseline_public_version, 3);
});

test('database migrations use the hosting discovery paths in source and artifact', async () => {
  const expected = ['0001_users.sql', '0002_sessions.sql', '0003_results.sql', '0004_rate_limits.sql', '0005_results_owner_created.sql'];
  assert.deepEqual((await readdir(new URL('../../drizzle/', import.meta.url))).sort(), expected);
  assert.deepEqual((await readdir(new URL('../../dist/.openai/drizzle/', import.meta.url))).sort(), expected);
});
