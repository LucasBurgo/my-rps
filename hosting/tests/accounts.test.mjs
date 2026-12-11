import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { accountRequest, passwordHash } from '../accounts.mjs';

// Execute real migrations and real SQL. This adapter only translates D1's async
// shape to Node's in-memory SQLite; it does not fake the auth or query results.
export function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys=ON');
  const directory = new URL('../../drizzle/', import.meta.url);
  for (const file of readdirSync(directory).sort()) sqlite.exec(readFileSync(new URL(file, directory), 'utf8'));
  const db = {
    sqlite,
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      function bound(values) {
        return {
          bind(...next) { return bound(next); },
          async first() { return statement.get(...values) ?? null; },
          async all() { return { results: statement.all(...values) }; },
          async run() { const result = statement.run(...values); return { meta: { changes: Number(result.changes) } }; },
        };
      }
      return bound([]);
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try { const values = []; for (const statement of statements) values.push(await statement.run()); sqlite.exec('COMMIT'); return values; }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  return db;
}

export function client(db, origin = 'https://last-post.test', address = crypto.randomUUID()) {
  const cookies = new Map();
  let csrf;
  return {
    cookies,
    async request(path, { method = 'GET', body, headers = {}, token = true, raw } = {}) {
      const requestHeaders = {
        Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
        'CF-Connecting-IP': address, ...headers,
      };
      if (method === 'POST') {
        requestHeaders['Content-Type'] ??= 'application/json';
        requestHeaders.Origin ??= origin;
        if (token) requestHeaders['X-CSRF-Token'] = csrf ?? '';
      }
      const request = new Request(`${origin}${path}`, { method, headers: requestHeaders,
        ...(method === 'POST' ? { body: raw ?? JSON.stringify(body ?? {}) } : {}),
      });
      const response = await accountRequest(request, { DB: db });
      for (const value of response.headers.getSetCookie()) {
        const [name, ...parts] = value.split(';')[0].split('=');
        if (/Max-Age=0(?:;|$)/.test(value)) cookies.delete(name);
        else cookies.set(name, parts.join('='));
      }
      const data = await response.json();
      if (data.csrf_token) csrf = data.csrf_token;
      return { response, data };
    },
    async signup(email = `${crypto.randomUUID()}@example.test`, name = 'Survivor') {
      await this.request('/api/session');
      const result = await this.request('/api/signup', { method: 'POST', body: { email, display_name: name, password: 'A proper test password 42!' } });
      assert.equal(result.response.status, 201, result.data.error);
      return result.data.user;
    },
  };
}

function pauseWrite(db, matches) {
  const prepare = db.prepare.bind(db);
  const batch = db.batch.bind(db);
  let armed = true;
  let entered;
  let release;
  const paused = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  async function wait(sql) {
    if (!armed || !matches(sql)) return;
    armed = false;
    entered();
    await gate;
  }
  db.prepare = sql => {
    const statement = prepare(sql);
    return { ...statement, bind(...values) {
      const bound = statement.bind(...values);
      return { ...bound, reviewSql: sql, async run() { await wait(sql); return bound.run(); } };
    } };
  };
  db.batch = async statements => {
    // Pause before BEGIN when the write is batched, so the other request can
    // really commit. Single-statement code is paused at run() instead.
    const pending = statements.find(statement => matches(statement.reviewSql ?? ''));
    if (pending) await wait(pending.reviewSql);
    return batch(statements);
  };
  return { paused, release };
}

test('native and portable PBKDF2 match Python-compatible known parameters', async () => {
  const salt = '00112233445566778899aabbccddeeff';
  const password = 'A proper test password 42!';
  const expected = `pbkdf2_sha256$600000$${salt}$${pbkdf2Sync(password, Buffer.from(salt, 'hex'), 600000, 32, 'sha256').toString('hex')}`;
  assert.equal(await passwordHash(password, salt), expected);
  assert.equal(await passwordHash(password, salt, true), expected);
});

test('signup normalizes identity, hashes secrets, and issues HTTPS cookies', async t => {
  const db = database(); t.after(() => db.sqlite.close());
  const visitor = client(db);
  const user = await visitor.signup('  Soldier@Example.test ', ' Lucas ');
  assert.equal(user.email, 'soldier@example.test');
  assert.equal(user.display_name, 'Lucas');
  assert.deepEqual(Object.keys(user).sort(), ['display_name', 'email', 'id']);
  const stored = db.sqlite.prepare('SELECT password_hash FROM users').get();
  assert.match(stored.password_hash, /^pbkdf2_sha256\$600000\$/);
  assert.ok(!stored.password_hash.includes('A proper test password'));
  const sessions = db.sqlite.prepare('SELECT token_hash FROM sessions').all();
  assert.equal(sessions.length, 1);
  assert.notEqual(sessions[0].token_hash, visitor.cookies.get('lp_session'));
  const { response } = await visitor.request('/api/session');
  assert.match(response.headers.get('set-cookie'), /HttpOnly/);
  assert.match(response.headers.get('set-cookie'), /Secure/);
  assert.match(response.headers.get('set-cookie'), /SameSite=Lax/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('results belong to the signed-in account; retry of the 660-point run is idempotent', async t => {
  const db = database(); t.after(() => db.sqlite.close());
  const first = client(db); const second = client(db);
  await first.signup(); await second.signup();
  const body = { run_id: '11111111-1111-4111-8111-111111111111', round: 1, points: 660, kills: 1, duration_seconds: 45 };
  assert.equal((await first.request('/api/results', { method: 'POST', body })).response.status, 201);
  const duplicate = await first.request('/api/results', { method: 'POST', body: { ...body, points: 999 } });
  assert.equal(duplicate.response.status, 200);
  assert.equal(duplicate.data.result.points, 660);
  const history = await first.request('/api/results');
  assert.equal(history.data.results.length, 1);
  assert.equal(history.data.results[0].points, 660);
  assert.deepEqual(history.data.summary, { runs: 1, best_round: 1, best_points: 660 });
  assert.deepEqual((await second.request('/api/results')).data.results, []);
  assert.equal((await second.request('/api/results', { method: 'POST', body: { ...body, user_id: 'someone-else' } })).response.status, 400);
  assert.equal((await client(db).request('/api/results')).response.status, 401);
});

test('password changes require current proof and revoke another browser session', async t => {
  const db = database(); t.after(() => db.sqlite.close());
  const primary = client(db); const other = client(db);
  const user = await primary.signup(); await other.request('/api/session');
  assert.equal((await other.request('/api/login', { method: 'POST', body: { email: user.email, password: 'A proper test password 42!' } })).response.status, 200);
  assert.equal((await primary.request('/api/password', { method: 'POST', body: { current_password: 'Incorrect password 42!', new_password: 'New proper test password 42!' } })).response.status, 401);
  assert.equal((await primary.request('/api/password', { method: 'POST', body: { current_password: 'A proper test password 42!', new_password: 'New proper test password 42!' } })).response.status, 200);
  assert.equal((await other.request('/api/session')).data.user, null);
  assert.equal((await primary.request('/api/session')).data.user.id, user.id);
  await primary.request('/api/logout', { method: 'POST' });
  assert.equal((await primary.request('/api/login', { method: 'POST', body: { email: user.email, password: 'A proper test password 42!' } })).response.status, 401);
  assert.equal((await primary.request('/api/login', { method: 'POST', body: { email: user.email, password: 'New proper test password 42!' } })).response.status, 200);
});

test('profile persists and logout invalidates the original cookie', async t => {
  const db = database(); t.after(() => db.sqlite.close());
  const visitor = client(db); await visitor.signup();
  const original = visitor.cookies.get('lp_session');
  const profile = await visitor.request('/api/profile', { method: 'POST', body: { display_name: '<Lucas>' } });
  assert.equal(profile.data.user.display_name, '<Lucas>');
  assert.equal((await visitor.request('/api/session')).data.user.display_name, '<Lucas>');
  await visitor.request('/api/logout', { method: 'POST' });
  visitor.cookies.set('lp_session', original);
  assert.equal((await visitor.request('/api/session')).data.user, null);
});

test('missing, cross-origin, and another session’s CSRF tokens cannot mutate an account', async t => {
  const db = database(); t.after(() => db.sqlite.close());
  const visitor = client(db); await visitor.signup();
  const body = { display_name: 'Changed' };
  assert.equal((await visitor.request('/api/profile', { method: 'POST', body, token: false })).response.status, 403);
  assert.equal((await visitor.request('/api/profile', { method: 'POST', body, headers: { Origin: 'https://evil.test' } })).response.status, 403);
  const stranger = client(db); await stranger.request('/api/session');
  visitor.cookies.set('lp_csrf', stranger.cookies.get('lp_csrf'));
  assert.equal((await visitor.request('/api/profile', { method: 'POST', body })).response.status, 403);
});

test('bad result values and spoofed owners are rejected', async t => {
  const db = database(); t.after(() => db.sqlite.close());
  const visitor = client(db); await visitor.signup();
  const body = { run_id: crypto.randomUUID(), round: 1, points: 660, kills: 1, duration_seconds: 45 };
  for (const invalid of [
    { ...body, round: 0 }, { ...body, points: -1 }, { ...body, kills: true },
    { ...body, duration_seconds: 604801 }, { ...body, run_id: 'not-a-uuid' }, { ...body, user_id: 'victim' },
  ]) assert.equal((await visitor.request('/api/results', { method: 'POST', body: invalid })).response.status, 400);
  assert.equal((await visitor.request('/api/results')).data.results.length, 0);
});

test('invalid Unicode and duplicate emails cannot create ambiguous identities', async t => {
  const db = database(); t.after(() => db.sqlite.close());
  const visitor = client(db); const user = await visitor.signup('same@example.test');
  assert.ok(user.id);
  const signup = { email: 'valid@example.test', display_name: 'Valid', password: 'A proper test password 42!' };
  for (const invalid of [
    { ...signup, email: 'bad\u0000@example.test' }, { ...signup, display_name: 'bad\ud800' },
    { ...signup, password: 'A proper test password\ud800' }, { ...signup, password: 'short' },
  ]) assert.equal((await visitor.request('/api/signup', { method: 'POST', body: invalid })).response.status, 400);
  assert.equal((await visitor.request('/api/signup', { method: 'POST', body: { ...signup, email: 'SAME@example.test' } })).response.status, 409);
});

test('login attempts are bounded, including malformed credentials', async t => {
  const db = database(); t.after(() => db.sqlite.close());
  const visitor = client(db); await visitor.request('/api/session');
  for (let index = 0; index < 10; index += 1) {
    assert.equal((await visitor.request('/api/login', { method: 'POST', body: { email: 'bad', password: '' } })).response.status, 401);
  }
  const blocked = await visitor.request('/api/login', { method: 'POST', body: { email: 'bad', password: '' } });
  assert.equal(blocked.response.status, 429);
  assert.equal(blocked.response.headers.get('retry-after'), '900');
});

test('newest result wins timestamp ties and result listing does not expose owner columns', async t => {
  const db = database(); t.after(() => db.sqlite.close());
  const visitor = client(db); await visitor.signup();
  const body = { round: 1, points: 500, kills: 0, duration_seconds: 20 };
  const first = crypto.randomUUID(); const second = crypto.randomUUID();
  await visitor.request('/api/results', { method: 'POST', body: { ...body, run_id: first } });
  await visitor.request('/api/results', { method: 'POST', body: { ...body, run_id: second } });
  db.sqlite.prepare('UPDATE results SET created_at=1234').run();
  const history = (await visitor.request('/api/results')).data.results;
  assert.deepEqual(history.map(result => result.run_id), [second, first]);
  assert.ok(!Object.hasOwn(history[0], 'user_id'));
});

test('large streamed bodies and missing databases fail in a controlled response', async t => {
  const db = database(); t.after(() => db.sqlite.close());
  const visitor = client(db); await visitor.request('/api/session');
  assert.equal((await visitor.request('/api/login', { method: 'POST', raw: JSON.stringify({ huge: 'x'.repeat(17000) }) })).response.status, 413);
  assert.equal((await accountRequest(new Request('https://last-post.test/api/session'), {})).status, 503);
});

test('an in-flight old-password login cannot create a session after a password change', { timeout: 10000 }, async t => {
  const db = database(); t.after(() => db.sqlite.close());
  const owner = client(db); const user = await owner.signup();
  const parallel = client(db); await parallel.request('/api/session');
  const barrier = pauseWrite(db, sql => sql.startsWith('INSERT INTO sessions'));
  const oldLogin = parallel.request('/api/login', { method: 'POST', body: {
    email: user.email, password: 'A proper test password 42!',
  } });
  await barrier.paused;
  try {
    const changed = await owner.request('/api/password', { method: 'POST', body: {
      current_password: 'A proper test password 42!', new_password: 'A changed test password 42!',
    } });
    assert.equal(changed.response.status, 200);
  } finally { barrier.release(); }
  assert.equal((await oldLogin).response.status, 401);
  assert.equal((await parallel.request('/api/session')).data.user, null);
  assert.equal((await owner.request('/api/session')).data.user.id, user.id);
});

test('a concurrent password change with stale proof cannot overwrite the first new password', { timeout: 10000 }, async t => {
  const db = database(); t.after(() => db.sqlite.close());
  const owner = client(db); const user = await owner.signup();
  const parallel = client(db); await parallel.request('/api/session');
  assert.equal((await parallel.request('/api/login', { method: 'POST', body: {
    email: user.email, password: 'A proper test password 42!',
  } })).response.status, 200);
  const barrier = pauseWrite(db, sql => sql.startsWith('UPDATE users SET password_hash'));
  const staleChange = parallel.request('/api/password', { method: 'POST', body: {
    current_password: 'A proper test password 42!', new_password: 'A stale replacement password 42!',
  } });
  await barrier.paused;
  try {
    const changed = await owner.request('/api/password', { method: 'POST', body: {
      current_password: 'A proper test password 42!', new_password: 'The first replacement password 42!',
    } });
    assert.equal(changed.response.status, 200);
  } finally { barrier.release(); }
  assert.equal((await staleChange).response.status, 401);
  assert.equal((await owner.request('/api/session')).data.user.id, user.id);
  const fresh = client(db); await fresh.request('/api/session');
  assert.equal((await fresh.request('/api/login', { method: 'POST', body: {
    email: user.email, password: 'The first replacement password 42!',
  } })).response.status, 200);
  assert.equal((await fresh.request('/api/login', { method: 'POST', body: {
    email: user.email, password: 'A stale replacement password 42!',
  } })).response.status, 401);
});
