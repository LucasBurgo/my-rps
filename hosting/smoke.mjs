// Opt-in checks against a real preview or published server. Creates two isolated
// release-check accounts; prints no passwords, cookies, tokens, or account IDs.
import assert from 'node:assert/strict';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173');
if (!['http:', 'https:'].includes(base.protocol) || base.pathname !== '/' || base.username || base.password) throw new Error('Pass an HTTP(S) origin.');
const makeClient = () => {
  const cookies = new Map(); let csrf;
  return async (path, data, expected = 200, extraHeaders = {}) => {
    const response = await fetch(new URL(path, base), {
      method: data === undefined ? 'GET' : 'POST', redirect: 'manual',
      headers: { Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
        ...(data === undefined ? {} : { 'Content-Type': 'application/json', Origin: base.origin, 'X-CSRF-Token': csrf ?? '' }), ...extraHeaders },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';'); const separator = pair.indexOf('=');
      if (/Max-Age=0(?:;|$)/.test(cookie)) cookies.delete(pair.slice(0, separator));
      else cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    assert.equal(response.status, expected, `${path}: expected ${expected}, received ${response.status}`);
    const body = response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.text();
    if (body.csrf_token) csrf = body.csrf_token;
    return { response, body };
  };
};

const first = makeClient(); const second = makeClient(); const outsider = makeClient();
const email = `release-${crypto.randomUUID()}@example.test`;
const password = crypto.randomUUID() + crypto.randomUUID();
const newPassword = crypto.randomUUID() + crypto.randomUUID();
assert.equal((await first('/api/session')).body.user, null);
assert.equal((await outsider('/dashboard', undefined, 302)).response.headers.get('location'), '/login');
await outsider('/api/results', undefined, 401);
const user = (await first('/api/signup', { email, display_name: 'Release check', password }, 201)).body.user;
assert.equal(user.email, email);
assert.match((await first('/dashboard')).body, /data-page="dashboard"/);
const result = { run_id: crypto.randomUUID(), round: 1, points: 660, kills: 1, duration_seconds: 45 };
await first('/api/results', result, 201);
assert.equal((await first('/api/results', { ...result, points: 999 })).body.result.points, 660);
assert.equal((await first('/api/results')).body.summary.runs, 1);
await first('/api/results', { ...result, user_id: 'spoofed' }, 400);
await first('/api/profile', { display_name: 'Release check updated' });
assert.equal((await first('/api/session')).body.user.display_name, 'Release check updated');
await first('/api/profile', { display_name: 'Rejected' }, 403, { Origin: 'https://foreign.example' });
await second('/api/session');
await second('/api/login', { email, password });
await first('/api/password', { current_password: password, new_password: newPassword });
assert.equal((await second('/api/session')).body.user, null);
await second('/api/results', undefined, 401);
await first('/api/logout', {});
await first('/api/login', { email, password }, 401);
await first('/api/login', { email, password: newPassword });
assert.equal((await first('/api/results')).body.results[0].points, 660);
await outsider('/api/session');
await outsider('/api/signup', { email: `release-${crypto.randomUUID()}@example.test`, display_name: 'Other release check', password }, 201);
assert.deepEqual((await outsider('/api/results')).body.results, []);
const release = (await first('/release.json')).body;
assert.equal(release.version, 5);
assert.equal(release.baseline_public_version, 3);
for (const path of ['/', '/play', '/static/survival/game.js', '/static/survival/results.js']) await first(path);
console.log(`PASS real server: signup, login/logout, private history, 660-point idempotency, profile, password rotation, session revocation, origin rejection, two-account isolation, FPS routes and v5 release metadata (${base.origin}).`);
